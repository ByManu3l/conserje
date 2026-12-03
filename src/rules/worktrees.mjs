// git worktrees pile up fast, especially with AI coding agents that open one
// per task, each with its own node_modules. A worktree is removed only when all
// of these hold: its branch is already in the default branch, it has nothing
// uncommitted, it is not locked, and nothing touched it for `idleHours`.
// The branch is then deleted with `git branch -d`, which refuses unmerged work.
import { existsSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { HOME, exec, mtime, pathKey } from "../platform.mjs";

const HOUR = 60 * 60_000;
const SKIP = new Set(["appdata", "node_modules", "$recycle.bin", "windows.old", "program files", "program files (x86)", "programdata", "windows", "library"]);

/** Parses `git worktree list --porcelain`. The first entry is the main one. */
export function parseWorktrees(out) {
  const list = [];
  for (const block of out.split(/\r?\n\r?\n/)) {
    const w = {};
    for (const l of block.split(/\r?\n/)) {
      if (l.startsWith("worktree ")) w.path = resolve(l.slice(9));
      else if (l.startsWith("HEAD ")) w.head = l.slice(5);
      else if (l.startsWith("branch ")) w.branch = l.slice(7).replace(/^refs\/heads\//, "");
      else if (l.startsWith("locked")) w.locked = true;
    }
    if (w.path) list.push(w);
  }
  return list;
}

export function isFinished({ branch, locked, merged, clean, idleMs, minIdleMs, inUse }) {
  return Boolean(branch) && !locked && !inUse && merged && clean && idleMs >= minIdleMs;
}

/** git repositories under `root`, up to `depth` levels, not looking inside repos. */
export function findRepos(root, depth = 3, found = []) {
  let entries;
  try {
    entries = readdirSync(root, { withFileTypes: true });
  } catch {
    return found;
  }
  if (entries.some((e) => e.name === ".git" && e.isDirectory())) {
    found.push(root);
    return found;
  }
  if (depth === 0) return found;
  for (const e of entries) {
    if (!e.isDirectory() || e.isSymbolicLink()) continue;
    const n = e.name.toLowerCase();
    if (SKIP.has(n) || n.startsWith(".") || n.startsWith("$")) continue;
    findRepos(join(root, e.name), depth - 1, found);
  }
  return found;
}

function defaultBranch(git) {
  const head = (git(["symbolic-ref", "-q", "--short", "refs/remotes/origin/HEAD"]) || "").trim();
  if (head) return head;
  return ["origin/main", "origin/master", "main", "master"].find((r) => git(["rev-parse", "--verify", "-q", r]) !== null);
}

export default {
  id: "worktrees",
  defaults: { idleHours: 24, roots: ["~"], depth: 3 },
  plan({ procs, state, opts, now }) {
    // Walking the home folder is slow: the repo list is cached for a day.
    const roots = opts.roots.map((r) => (r === "~" ? HOME : r.replace(/^~[\\/]/, HOME + "/")));
    const rootsKey = roots.join("|");
    if (!state.repos || state.rootsKey !== rootsKey || now - state.reposAt > 24 * HOUR) {
      state.repos = roots.flatMap((r) => findRepos(r, opts.depth));
      state.reposAt = now;
      state.rootsKey = rootsKey;
    }
    const actions = [];
    for (const repo of state.repos) {
      const git = (args, cwd = repo) => exec("git", ["--no-optional-locks", ...args], { cwd });
      const out = git(["worktree", "list", "--porcelain"]);
      if (!out) continue;
      const base = defaultBranch(git);
      if (!base) continue;
      for (const w of parseWorktrees(out).slice(1)) {
        if (!w.branch || w.locked || !existsSync(w.path)) continue;
        const gitDir = (git(["rev-parse", "--absolute-git-dir"], w.path) || "").trim();
        if (!gitDir) continue;
        const key = pathKey(w.path);
        const finished = isFinished({
          branch: w.branch,
          locked: w.locked,
          merged: git(["merge-base", "--is-ancestor", w.head, base]) !== null,
          clean: git(["status", "--porcelain"], w.path) === "",
          idleMs: now - Math.max(mtime(join(gitDir, "index")), mtime(join(gitDir, "logs", "HEAD")), mtime(w.path)),
          minIdleMs: opts.idleHours * HOUR,
          inUse: procs.some((p) => pathKey(p.cmd || "/").includes(key)),
        });
        if (!finished) continue;
        actions.push({
          what: ["worktrees.remove", { path: w.path, branch: w.branch, base, hours: opts.idleHours }],
          act: () => {
            // --force is not used: git refuses if anything changed meanwhile.
            if (git(["worktree", "remove", w.path]) === null) return false;
            git(["branch", "-d", w.branch]);
            return true;
          },
        });
      }
    }
    return { actions, notes: [] };
  },
};
