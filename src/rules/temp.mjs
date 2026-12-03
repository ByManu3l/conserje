// Temp files and crash dumps that nobody will open again. An entry is old only
// if nothing inside it was written in the last `days` days, so an installer or
// program that is still using its temp folder is left alone. These locations
// are meant to be disposable, so entries are deleted, not sent to the bin.
import { lstatSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HOME } from "../platform.mjs";

const DAY = 24 * 60 * 60_000;
const MAX_ENTRIES = 50_000;

/** Newest write time and total size of a path, without following links. */
export function measure(path, budget = { left: MAX_ENTRIES }) {
  let info;
  try {
    info = lstatSync(path);
  } catch {
    return { newest: 0, bytes: 0 };
  }
  if (--budget.left < 0) return { newest: Infinity, bytes: 0 }; // too big to tell: treat as recent
  if (!info.isDirectory() || info.isSymbolicLink()) return { newest: info.mtimeMs, bytes: info.isSymbolicLink() ? 0 : info.size };
  let newest = info.mtimeMs;
  let bytes = 0;
  let names = [];
  try {
    names = readdirSync(path);
  } catch {
    return { newest: Infinity, bytes: 0 }; // unreadable: leave it
  }
  for (const n of names) {
    const m = measure(join(path, n), budget);
    newest = Math.max(newest, m.newest);
    bytes += m.bytes;
  }
  return { newest, bytes };
}

/** Children of `dir` untouched for `days`. */
export function oldEntries(dir, days, now, measureFn = measure) {
  let names;
  try {
    names = readdirSync(dir);
  } catch {
    return [];
  }
  const out = [];
  for (const n of names) {
    const path = join(dir, n);
    const m = measureFn(path);
    if (now - m.newest >= days * DAY) out.push({ path, bytes: m.bytes });
  }
  return out;
}

const gb = (b) => `${(b / 1024 ** 3).toFixed(2)} GB`;

export default {
  id: "temp",
  defaults: { days: 7 },
  plan({ opts, now }) {
    const local = process.env.LOCALAPPDATA || join(HOME, "AppData", "Local");
    const places = [
      [tmpdir(), "temp"],
      [join(local, "CrashDumps"), "crash dump"],
      [join(local, "Microsoft", "Windows", "WER", "ReportArchive"), "error report"],
    ];
    const found = places.flatMap(([dir, kind]) => oldEntries(dir, opts.days, now).map((e) => ({ ...e, kind })));
    if (!found.length) return { actions: [], notes: [] };
    const total = found.reduce((n, e) => n + e.bytes, 0);
    return {
      actions: [
        {
          what: ["temp.delete", { n: found.length, days: opts.days, size: gb(total) }],
          bytes: total,
          act: () => {
            let failed = 0;
            for (const e of found) {
              try {
                rmSync(e.path, { recursive: true, force: true });
              } catch {
                failed++; // in use: next run will retry
              }
            }
            return failed < found.length;
          },
        },
      ],
      notes: [],
    };
  },
};
