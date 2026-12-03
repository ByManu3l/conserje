#!/usr/bin/env node
// conserje: cleans up what development leaves behind on a machine.
// Made by ByManu3l (https://github.com/ByManu3l). MIT license.
//
//   conserje                 opens the window (same as `conserje ui`)
//   conserje scan            show what each rule would do; changes nothing
//   conserje run             do it, only for rules enabled in the config
//   conserje enable <rule>   / disable <rule>
//   conserje schedule        run every 10 minutes (Windows Task Scheduler)
//   conserje unschedule
//
// English or Spanish, from the system locale or CONSERJE_LANG=en|es.
// Nothing is acted on until you enable a rule. Every action is logged.
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CONFIG_PATH, RULES, TASK, schedule, setEnabled, sweep, unschedule } from "./engine.mjs";
import { detectLang, render } from "./i18n.mjs";

const SELF = fileURLToPath(import.meta.url);
const LANG = detectLang();
const t = (key, params) => render(LANG, key, params);

function report({ act, quiet }) {
  const reports = sweep({ act: (_rule, enabled) => act && enabled, lang: LANG });
  if (quiet) return;
  let pending = 0;
  for (const r of reports) {
    console.log(`\n${r.id} (${t(r.enabled ? "cli.enabled" : "cli.disabled")}) — ${r.summary}`);
    if (r.error) console.log(`  ${t("cli.error", { message: r.error })}`);
    else if (!r.actions.length) console.log(`  ${t("cli.nothing")}`);
    for (const a of r.actions) {
      if ("done" in a) console.log(`  ${t(a.done ? "cli.done" : "cli.failed", { what: a.what })}`);
      else {
        pending++;
        console.log(`  ${t("cli.would", { what: a.what })}`);
      }
    }
    for (const n of r.notes) console.log(`  · ${n}`);
  }
  if (!act && pending) console.log(`\n${t("cli.unchanged")}`);
  if (act && !reports.some((r) => r.enabled)) console.log(`\n${t("cli.noneEnabled")}`);
}

async function main(argv) {
  if (process.platform !== "win32") {
    console.error(t("cli.windowsOnly"));
    process.exit(1);
  }
  const [cmd = "ui", arg] = argv.filter((a) => !a.startsWith("--"));
  const quiet = argv.includes("--quiet");
  switch (cmd) {
    case "ui": {
      const { startUi } = await import("./ui/server.mjs");
      return startUi({ cliPath: SELF, open: !argv.includes("--no-open"), lang: LANG });
    }
    case "scan":
      return report({ act: false, quiet });
    case "run":
      return report({ act: true, quiet });
    case "enable":
    case "disable":
      try {
        setEnabled(arg, cmd === "enable", LANG);
        console.log(t("cli.ruleSet", { rule: arg, state: t(cmd === "enable" ? "cli.enabled" : "cli.disabled"), path: CONFIG_PATH }));
      } catch (e) {
        console.error(e.message);
        process.exit(1);
      }
      return;
    case "schedule":
      console.log(schedule(SELF) ? t("cli.scheduled", { task: TASK }) : t("cli.scheduleFailed"));
      return;
    case "unschedule":
      console.log(unschedule() ? t("cli.unscheduled") : t("cli.noTask"));
      return;
    default:
      console.log(t("cli.usage"));
      console.log(`${t("cli.rules")}${RULES.map((r) => `\n  ${r.id.padEnd(10)} ${t(`${r.id}.summary`)}`).join("")}`);
      console.log(`\n${t("cli.lang")}`);
      console.log(t("cli.madeBy"));
  }
}

const invoked = (() => {
  try {
    return process.argv[1] && realpathSync(process.argv[1]).toLowerCase() === realpathSync(SELF).toLowerCase();
  } catch {
    return false;
  }
})();
if (invoked) main(process.argv.slice(2));
