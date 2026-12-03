import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isDevTool, orphansToClose } from "../src/rules/orphans.mjs";
import { decideDesktop, isDockerBusy, projectsToStop } from "../src/rules/docker.mjs";
import { isFinished, parseWorktrees } from "../src/rules/worktrees.mjs";
import { oldEntries } from "../src/rules/temp.mjs";
import { resolveConfig, scheduleArgs } from "../src/engine.mjs";
import { authorized, tailLog } from "../src/ui/server.mjs";

const MIN = 60_000;
const proc = (pid, ppid, name, cmd, started = 1000) => ({ pid, ppid, name, cmd, started });

test("only known dev tools count, never the editor, a game or a plain node script", () => {
  assert.ok(isDevTool(proc(1, 0, "node.exe", "node C:/app/node_modules/vite/bin/vite.js")));
  assert.ok(isDevTool(proc(1, 0, "node.exe", "node next dev -p 3000")));
  assert.ok(isDevTool(proc(1, 0, "python.exe", "python -m uvicorn app:main --reload")));
  assert.ok(!isDevTool(proc(1, 0, "node.exe", "node C:/tools/backup.js")));
  assert.ok(!isDevTool(proc(1, 0, "Code.exe", "Code.exe --type=renderer vite")));
  assert.ok(!isDevTool(proc(1, 0, "chrome.exe", "chrome.exe --headless --remote-debugging-port=9222")), "a normal headless chrome");
  assert.ok(isDevTool(proc(1, 0, "chrome.exe", "chrome.exe --headless --remote-debugging-pipe ms-playwright")));
});

test("an orphan is closed only after the grace period, counted across runs", () => {
  const procs = [proc(10, 999, "node.exe", "node vite"), proc(11, 10, "node.exe", "node esbuild --service")];
  const first = orphansToClose(procs, {}, 0, 10 * MIN);
  assert.equal(first.close.length, 0);
  assert.equal(first.waiting.length, 1, "only the root of the tree");
  const later = orphansToClose(procs, first.seen, 10 * MIN, 10 * MIN);
  assert.deepEqual(later.close.map((p) => p.pid), [10]);
});

test("a dev server whose terminal is alive is not an orphan; a reused parent PID is", () => {
  const shell = proc(5, 1, "pwsh.exe", "pwsh", 500);
  const server = proc(6, 5, "node.exe", "node vite", 1000);
  assert.equal(orphansToClose([shell, server], {}, 0, 0).close.length, 0);
  const reused = proc(5, 1, "notepad.exe", "notepad", 2000);
  assert.equal(orphansToClose([reused, server], {}, 0, 0).close.length, 1);
});

test("build daemons get at least an hour", () => {
  const procs = [proc(20, 999, "java.exe", "java org.gradle.launcher.daemon.bootstrap.GradleDaemon 8.5")];
  const seen = { "20|1000": 0 };
  assert.equal(orphansToClose(procs, seen, 30 * MIN, 10 * MIN).close.length, 0);
  assert.equal(orphansToClose(procs, seen, 60 * MIN, 10 * MIN).close.length, 1);
});

test("compose projects: idle ones stop, unknown folders are never touched", () => {
  const rows = [
    "a1\tshop\tC:/code/shop\t",
    "a2\tshop\tC:/code/shop\t",
    "b1\tblog\tC:/code/blog\t",
    "c1\tsupabase_db\t\t", // supabase CLI sets a project but no folder
    "d1\t\t\tC:/code/devbox",
  ];
  const activity = { "C:/code/shop": 0, "C:/code/blog": 200 * MIN - 5 * MIN, "C:/code/devbox": 1 };
  const stop = projectsToStop(rows, { activityOf: (d) => activity[d] ?? 0, now: 200 * MIN, idleMs: 120 * MIN });
  assert.deepEqual(stop.map((p) => [p.name, p.ids]), [["devcontainer:devbox", ["d1"]]]);
});

test("Docker Desktop quits only after being idle the whole period", () => {
  const idleMs = 15 * MIN;
  let d = decideDesktop({ running: true, containers: 0, busy: false, idleSince: null, now: 0, idleMs });
  assert.equal(d.quit, false);
  d = decideDesktop({ running: true, containers: 1, busy: false, idleSince: d.idleSince, now: 10 * MIN, idleMs });
  assert.deepEqual(d, { quit: false, idleSince: null }, "a container resets the clock");
  d = decideDesktop({ running: true, containers: 0, busy: true, idleSince: 0, now: 60 * MIN, idleMs });
  assert.equal(d.quit, false, "a build in progress");
  d = decideDesktop({ running: true, containers: 0, busy: false, idleSince: 0, now: 15 * MIN, idleMs });
  assert.equal(d.quit, true);
  assert.ok(isDockerBusy([proc(1, 0, "docker.exe", "docker build -t x .")]));
  assert.ok(!isDockerBusy([proc(1, 0, "docker.exe", "docker ps")]));
});

test("worktrees: parse porcelain and require merged, clean, idle and unused", () => {
  const out = "worktree C:/r\nHEAD aaa\nbranch refs/heads/main\n\nworktree C:/r/wt\nHEAD bbb\nbranch refs/heads/feat/x\nlocked\n";
  const [main, wt] = parseWorktrees(out);
  assert.equal(main.branch, "main");
  assert.equal(wt.branch, "feat/x");
  assert.equal(wt.locked, true);
  const ok = { branch: "x", locked: false, merged: true, clean: true, idleMs: 25 * 60 * MIN, minIdleMs: 24 * 60 * MIN, inUse: false };
  assert.ok(isFinished(ok));
  for (const k of ["merged", "clean"]) assert.ok(!isFinished({ ...ok, [k]: false }), k);
  assert.ok(!isFinished({ ...ok, locked: true }));
  assert.ok(!isFinished({ ...ok, inUse: true }));
  assert.ok(!isFinished({ ...ok, branch: undefined }), "detached HEAD");
  assert.ok(!isFinished({ ...ok, idleMs: 60 * MIN }));
});

test("temp: a folder with one recent file inside is not old", () => {
  const dir = mkdtempSync(join(tmpdir(), "conserje-test-"));
  const old = (p) => utimesSync(p, new Date(2020, 0, 1), new Date(2020, 0, 1));
  writeFileSync(join(dir, "old.tmp"), "x");
  old(join(dir, "old.tmp"));
  mkdirSync(join(dir, "installer"));
  writeFileSync(join(dir, "installer", "fresh.bin"), "y");
  old(join(dir, "installer"));
  const found = oldEntries(dir, 7, Date.now()).map((e) => e.path);
  assert.deepEqual(found, [join(dir, "old.tmp")]);
});

test("config: every rule starts disabled; saved options are kept", () => {
  const c = resolveConfig({ rules: { docker: { enabled: true, desktopIdleMinutes: 30 } } });
  assert.equal(c.rules.orphans.enabled, false);
  assert.equal(c.rules.temp.enabled, false);
  assert.equal(c.rules.docker.enabled, true);
  assert.equal(c.rules.docker.desktopIdleMinutes, 30);
  assert.equal(c.rules.docker.projectIdleMinutes, 120);
});

test("the scheduled task runs hidden and fits the schtasks limit", () => {
  const args = scheduleArgs("C:\\Program Files\\nodejs\\node.exe", "C:\\Users\\a\\AppData\\Roaming\\npm\\node_modules\\conserje\\src\\cli.mjs");
  const tr = args[args.indexOf("/TR") + 1];
  assert.match(tr, /^conhost\.exe --headless /);
  assert.match(tr, / run --quiet$/);
  assert.ok(tr.length <= 261, `schtasks /TR is limited to 261 characters (${tr.length})`);
});

test("the window's API only answers this port, this origin and the right token", () => {
  const cfg = { port: 4321, secret: "a".repeat(48) };
  const ok = { host: "127.0.0.1:4321", origin: undefined, token: "a".repeat(48) };
  assert.ok(authorized(ok, cfg));
  assert.ok(authorized({ ...ok, origin: "http://127.0.0.1:4321" }, cfg));
  assert.ok(!authorized({ ...ok, token: "b".repeat(48) }, cfg), "wrong token");
  assert.ok(!authorized({ ...ok, token: undefined }, cfg), "no token");
  assert.ok(!authorized({ ...ok, host: "evil.example:4321" }, cfg), "DNS rebinding");
  assert.ok(!authorized({ ...ok, host: "localhost:4321" }, cfg));
  assert.ok(!authorized({ ...ok, origin: "https://evil.example" }, cfg), "another site");
});

test("the logbook shows the newest entries first", () => {
  assert.deepEqual(tailLog("a\nb\r\nc\n", 2), ["c", "b"]);
});

import { detectLang, keys, render as say } from "../src/i18n.mjs";
import { RULES } from "../src/engine.mjs";
import { readFileSync } from "node:fs";

test("every message exists in English and Spanish, with the same placeholders", () => {
  assert.deepEqual(keys("es").sort(), keys("en").sort());
  for (const k of keys("en")) {
    const holes = (l) => (say(l, k).match(/\{\w+\}/g) || []).sort().join();
    assert.equal(holes("es"), holes("en"), k);
  }
  for (const r of RULES) for (const l of ["en", "es"]) assert.notEqual(say(l, `${r.id}.title`), `${r.id}.title`);
});

test("the window has the same texts in both languages", () => {
  const html = readFileSync(new URL("../src/ui/index.html", import.meta.url), "utf8");
  const BLOCKS = { en: /\n    en: \{([\s\S]*?)\n    \},/, es: /\n    es: \{([\s\S]*?)\n    \},/ };
  const block = (l) => html.match(BLOCKS[l])[1];
  const names = (l) => [...block(l).matchAll(/^\s{6}(\w+):/gm)].map((m) => m[1]).sort();
  assert.deepEqual(names("es"), names("en"));
  for (const n of html.matchAll(/data-t="(\w+)"/g)) assert.ok(names("en").includes(n[1]), n[1]);
});

test("language: CONSERJE_LANG wins, then the locale; anything else is English", () => {
  assert.equal(detectLang({ CONSERJE_LANG: "es" }), "es");
  assert.equal(detectLang({ CONSERJE_LANG: "en-US" }), "en");
  assert.equal(detectLang({ CONSERJE_LANG: "es-CO" }), "es");
  assert.equal(detectLang({ CONSERJE_LANG: "fr" }), "en");
  assert.equal(say("es", "worktrees.remove", { path: "C:\r\wt", branch: "x", base: "main", hours: 24 }),
    "retirar el worktree C:\r\wt (la rama x ya está en main, sin cambios, 24 h sin uso)");
});
