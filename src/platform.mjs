// Everything that talks to the operating system lives here, so rules stay
// testable. Every child process runs hidden: a console-less scheduled task that
// spawns a visible one makes Windows Terminal open an empty window.
import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

export const HOME = homedir();
export const STATE_DIR = join(process.env.LOCALAPPDATA || join(HOME, ".local", "state"), "conserje");

/** Runs a program without a window. Returns stdout, or null on any failure. */
export function exec(program, args, options = {}) {
  try {
    return execFileSync(program, args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      windowsHide: true,
      timeout: 60_000,
      maxBuffer: 64 * 1024 * 1024,
      ...options,
    });
  } catch {
    return null;
  }
}

/** Running processes: [{ pid, ppid, name, cmd, started }] (started: ms since epoch). */
export function listProcesses() {
  if (process.platform !== "win32") return [];
  const out = exec("powershell.exe", [
    "-NoProfile",
    "-NonInteractive",
    "-Command",
    "Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,CommandLine,@{n='Started';e={$_.CreationDate.ToString('o')}} | ConvertTo-Json -Compress",
  ]);
  try {
    const raw = JSON.parse(out || "[]");
    return (Array.isArray(raw) ? raw : [raw]).map((p) => ({
      pid: p.ProcessId,
      ppid: p.ParentProcessId,
      name: p.Name || "",
      cmd: p.CommandLine || "",
      started: Date.parse(p.Started || 0) || 0,
    }));
  } catch {
    return [];
  }
}

export function killTree(pid) {
  return exec("taskkill.exe", ["/PID", String(pid), "/T", "/F"]) !== null;
}

export const pathKey = (p) => resolve(p).replace(/\\/g, "/").toLowerCase();

export function mtime(p) {
  try {
    return statSync(p).mtimeMs;
  } catch {
    return 0;
  }
}

export function readJson(path, fallback) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return fallback;
  }
}

export function writeJson(path, data) {
  mkdirSync(STATE_DIR, { recursive: true });
  writeFileSync(path, JSON.stringify(data, null, 2) + "\n");
}

/** Appends to conserje.log; the log is cut when it passes 1 MB. */
export function log(message) {
  try {
    mkdirSync(STATE_DIR, { recursive: true });
    const path = join(STATE_DIR, "conserje.log");
    try {
      if (statSync(path).size > 1024 * 1024) writeFileSync(path, "");
    } catch {
      /* not created yet */
    }
    appendFileSync(path, `${new Date().toISOString()} ${message}\n`);
  } catch {
    /* logging must never break a run */
  }
}
