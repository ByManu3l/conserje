// The engine both the CLI and the window use: load config and state, ask each
// rule for its plan, and act only where allowed.
import { join } from "node:path";
import { STATE_DIR, exec, listProcesses, log, readJson, writeJson } from "./platform.mjs";
import { both, detectLang, render } from "./i18n.mjs";
import orphans from "./rules/orphans.mjs";
import docker from "./rules/docker.mjs";
import worktrees from "./rules/worktrees.mjs";
import temp from "./rules/temp.mjs";

export const RULES = [orphans, docker, worktrees, temp];
export const CONFIG_PATH = join(STATE_DIR, "config.json");
export const LOG_PATH = join(STATE_DIR, "conserje.log");
const STATE_PATH = join(STATE_DIR, "state.json");
export const TASK = "conserje";

/** Config with every rule present: { rules: { id: { enabled, ...options } } }. */
export function resolveConfig(saved = {}) {
  const rules = {};
  for (const r of RULES) rules[r.id] = { enabled: false, ...r.defaults, ...(saved.rules?.[r.id] || {}) };
  return { rules };
}

export const loadConfig = () => resolveConfig(readJson(CONFIG_PATH, {}));

export function setEnabled(id, enabled, lang = detectLang()) {
  if (!RULES.some((r) => r.id === id)) throw new Error(render(lang, "cli.unknownRule", { rule: id, rules: RULES.map((r) => r.id).join(", ") }));
  const saved = readJson(CONFIG_PATH, {});
  saved.rules ||= {};
  saved.rules[id] = { ...(saved.rules[id] || {}), enabled };
  writeJson(CONFIG_PATH, saved);
}

/**
 * Plans every rule (or only `only`) and acts where `act(rule, enabled)` says
 * so. Returns one report per rule; acted-on actions carry `done`. Texts come
 * in `lang` (what, notes) and in every language (texts, noteTexts, titles…).
 */
export function sweep({ act = () => false, only, lang = detectLang() } = {}) {
  const config = loadConfig();
  const state = readJson(STATE_PATH, {});
  const procs = listProcesses();
  const now = Date.now();
  const reports = [];
  for (const rule of RULES) {
    if (only && rule.id !== only) continue;
    const { enabled, ...opts } = config.rules[rule.id];
    const report = {
      id: rule.id,
      title: render(lang, `${rule.id}.title`),
      summary: render(lang, `${rule.id}.summary`),
      titles: both(`${rule.id}.title`),
      summaries: both(`${rule.id}.summary`),
      enabled,
      actions: [],
      notes: [],
      noteTexts: [],
    };
    state[rule.id] ||= {};
    try {
      const plan = rule.plan({ procs, state: state[rule.id], opts, now });
      const doIt = act(rule, enabled);
      for (const a of plan.actions) {
        const item = { what: render(lang, a.what), texts: both(...a.what), bytes: a.bytes || 0 };
        if (doIt) {
          item.done = a.act() !== false;
          log(`${rule.id}: ${item.done ? "" : "FAILED "}${item.what}`);
        }
        report.actions.push(item);
      }
      report.notes = plan.notes.map((n) => render(lang, n));
      report.noteTexts = plan.notes.map((n) => both(...n));
    } catch (e) {
      report.error = e.message;
      log(`${rule.id}: failed to plan: ${e.message}`);
    }
    reports.push(report);
  }
  writeJson(STATE_PATH, state);
  return reports;
}

/** schtasks arguments. conhost --headless keeps the console from ever showing. */
export function scheduleArgs(nodePath, cliPath, minutes = 10) {
  const command = `conhost.exe --headless "${nodePath}" "${cliPath}" run --quiet`;
  return ["/Create", "/F", "/TN", TASK, "/SC", "MINUTE", "/MO", String(minutes), "/TR", command];
}

export const schedule = (cliPath) => exec("schtasks.exe", scheduleArgs(process.execPath, cliPath)) !== null;
export const unschedule = () => exec("schtasks.exe", ["/Delete", "/F", "/TN", TASK]) !== null;
export const isScheduled = () => exec("schtasks.exe", ["/Query", "/TN", TASK]) !== null;
