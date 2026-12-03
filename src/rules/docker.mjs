// Docker Desktop and forgotten compose stacks hold gigabytes of RAM (the WSL VM
// does not give memory back while it runs). Two steps:
//  1. Stop compose / devcontainer projects whose folder has been idle for
//     `projectIdleMinutes`. Containers are stopped, never removed: data stays.
//     A project without a known folder is never touched (we cannot tell if
//     someone uses it).
//  2. Quit Docker Desktop after `desktopIdleMinutes` with zero containers and
//     no docker command in progress.
import { existsSync } from "node:fs";
import { basename, join } from "node:path";
import { exec, mtime, pathKey } from "../platform.mjs";

const MIN = 60_000;

export const PS_FORMAT =
  '{{.ID}}\t{{.Label "com.docker.compose.project"}}\t{{.Label "com.docker.compose.project.working_dir"}}\t{{.Label "devcontainer.local_folder"}}';

/** Groups `docker ps` rows by project and returns the idle ones. */
export function projectsToStop(rows, { activityOf, now, idleMs }) {
  const projects = new Map();
  for (const row of rows) {
    const [id, compose, composeDir, devDir] = row.split("\t");
    const dir = composeDir || devDir;
    if (!dir) continue;
    const name = compose || `devcontainer:${basename(dir)}`;
    const p = projects.get(name) || { name, dir, ids: [] };
    p.ids.push(id);
    projects.set(name, p);
  }
  const stop = [];
  for (const p of projects.values()) {
    const last = activityOf(p.dir);
    if (!last) continue; // folder gone or unreadable: leave it
    if (now - last >= idleMs) stop.push({ ...p, idleMin: Math.round((now - last) / MIN) });
  }
  return stop;
}

/** Should Docker Desktop be quit? Tracks since when it has been idle. */
export function decideDesktop({ running, containers, busy, idleSince, now, idleMs }) {
  if (!running || containers > 0 || busy) return { quit: false, idleSince: null };
  const since = idleSince ?? now;
  return { quit: now - since >= idleMs, idleSince: since };
}

/** A docker command doing work right now (build, run, compose up…). */
export const isDockerBusy = (procs) =>
  procs.some((p) => /^docker(-compose)?\.exe$/i.test(p.name) && /\b(build|run|compose|pull|push|exec|buildx)\b/i.test(p.cmd));

/** Last activity in a project folder: git activity, or a process naming it. */
function activityOf(dir, procs) {
  if (!dir || !existsSync(dir)) return 0;
  const key = pathKey(dir);
  if (procs.some((p) => !/docker/i.test(p.name) && pathKey(p.cmd || "/").includes(key))) return Date.now();
  return Math.max(mtime(dir), mtime(join(dir, ".git", "index")), mtime(join(dir, ".git", "logs", "HEAD")));
}

const docker = (args) => exec("docker", args, { timeout: 30_000 });
const lines = (s) => (s || "").split(/\r?\n/).filter(Boolean);

export default {
  id: "docker",
  defaults: { projectIdleMinutes: 120, desktopIdleMinutes: 15 },
  plan({ procs, state, opts, now }) {
    const running = docker(["info", "--format", "{{.ID}}"]) !== null;
    if (!running) {
      state.idleSince = null;
      return { actions: [], notes: [] };
    }
    const busy = isDockerBusy(procs);
    const actions = [];
    const stop = busy
      ? []
      : projectsToStop(lines(docker(["ps", "--format", PS_FORMAT])), {
          activityOf: (dir) => activityOf(dir, procs),
          now,
          idleMs: opts.projectIdleMinutes * MIN,
        });
    for (const p of stop) {
      actions.push({
        what: ["docker.stop", { n: p.ids.length, name: p.name, min: p.idleMin, dir: p.dir }],
        act: () => docker(["stop", ...p.ids]) !== null,
      });
    }
    const left = lines(docker(["ps", "-q"])).length - stop.reduce((n, p) => n + p.ids.length, 0);
    const d = decideDesktop({ running, containers: left, busy, idleSince: state.idleSince, now, idleMs: opts.desktopIdleMinutes * MIN });
    state.idleSince = d.idleSince;
    const notes = [];
    if (d.quit) {
      actions.push({
        what: ["docker.quit", { min: opts.desktopIdleMinutes }],
        act: () => {
          state.idleSince = null;
          return docker(["desktop", "stop"]) !== null;
        },
      });
    } else if (d.idleSince) {
      notes.push(["docker.idle", { idle: Math.round((now - d.idleSince) / MIN), min: opts.desktopIdleMinutes }]);
    }
    return { actions, notes };
  },
};
