// Dev servers and watchers whose parent died (closed terminal, crashed editor,
// an AI agent's shell that ended) keep holding ports, RAM and CPU. Only known
// development tools are considered, and only after they have stayed orphaned
// across two runs at least `graceMinutes` apart.
import { killTree } from "../platform.mjs";

const MIN = 60_000;

const DEV_COMMAND =
  /\b(next(\.js)?\s+(dev|start)|next-server|vite|webpack(-dev-server)?|nodemon|ts-node|tsx\s+watch|tsc\b[^\n]*--watch|vitest|jest\b[^\n]*--watch|playwright|storybook|wrangler|workerd|turbo(\.exe)?\s+(run|dev|daemon)|turbod|esbuild(\.exe)?\s+--service|uvicorn|flask\s+run|manage\.py\s+runserver|gunicorn|rails\s+s(erver)?|GradleDaemon|KotlinCompileDaemon|expo\s+start|react-scripts\s+start|ng\s+serve|http-server|live-server|json-server|serve\s+-s|nuxt\s+dev|astro\s+dev|remix\s+dev|svelte-kit\s+dev|tauri\s+dev|cargo-watch|npm(-cli\.js)?\s+run\s+(dev|start|watch|serve))/i;
const DEV_PROGRAM = /^(node|bun|deno|python[0-9.]*|pythonw|java|javaw|ruby|esbuild|workerd|turbo|cargo|dotnet)\.exe$/i;
const TEST_BROWSER = /^(chrome|msedge|chrome-headless-shell)\.exe$/i;
// Build daemons are left alone on purpose so the next build reuses them.
const BUILD_DAEMON = /GradleDaemon|KotlinCompileDaemon|turbod|turbo(\.exe)?\s+daemon/i;

/** Is this a development tool that can be left behind? */
export function isDevTool(p) {
  if (TEST_BROWSER.test(p.name)) {
    return /--headless/.test(p.cmd) && /--remote-debugging-(port|pipe)/.test(p.cmd) && /(playwright|puppeteer)/i.test(p.cmd);
  }
  return DEV_PROGRAM.test(p.name) && DEV_COMMAND.test(p.cmd);
}

/** Orphaned: its parent is gone, or the parent's PID was reused by a newer process. */
export function isOrphan(p, byPid) {
  const parent = byPid.get(p.ppid);
  return !parent || parent.started > p.started;
}

/**
 * Which processes to close now. `seen` maps "pid|started" to when it was first
 * seen orphaned. Only tree roots are returned: killing with /T takes children.
 */
export function orphansToClose(procs, seen, now, graceMs) {
  const byPid = new Map(procs.map((p) => [p.pid, p]));
  const nextSeen = {};
  const close = [];
  const waiting = [];
  for (const p of procs) {
    if (!isDevTool(p) || !isOrphan(p, byPid)) continue;
    const id = `${p.pid}|${p.started}`;
    const since = seen[id] ?? now;
    nextSeen[id] = since;
    const grace = BUILD_DAEMON.test(p.cmd) ? Math.max(graceMs, 60 * MIN) : graceMs;
    (now - since >= grace ? close : waiting).push(p);
  }
  return { close, waiting, seen: nextSeen };
}

export default {
  id: "orphans",
  defaults: { graceMinutes: 10 },
  plan({ procs, state, opts, now }) {
    const { close, waiting, seen } = orphansToClose(procs, state.seen || {}, now, opts.graceMinutes * MIN);
    state.seen = seen;
    const short = (p) => `${p.cmd || p.name}`.replace(/\s+/g, " ").slice(0, 140);
    return {
      actions: close.map((p) => ({
        what: ["orphans.close", { pid: p.pid, cmd: short(p) }],
        act: () => killTree(p.pid),
      })),
      notes: waiting.map((p) => ["orphans.waiting", { pid: p.pid, min: opts.graceMinutes, cmd: short(p) }]),
    };
  },
};
