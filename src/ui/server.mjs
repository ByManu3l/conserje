// The window: a page served on 127.0.0.1 and opened in the default browser.
// No Electron: a cleanup tool should not weigh 150 MB.
//
// This server can close processes and delete files, so it only answers:
//  - on 127.0.0.1, with a Host header naming exactly this port (stops DNS
//    rebinding from a web page);
//  - API calls carrying the token from the URL fragment in a custom header
//    (a fragment never reaches the network, and the custom header makes any
//    cross-site request need a preflight this server never grants).
// It quits by itself a minute after the page stops pinging.
import { randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { LOG_PATH, isScheduled, schedule, setEnabled, sweep, unschedule } from "../engine.mjs";
import { exec } from "../platform.mjs";
import { LANGS, render } from "../i18n.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const PKG = JSON.parse(readFileSync(join(HERE, "..", "..", "package.json"), "utf8"));
const IDLE_QUIT_MS = 60_000;

/** Is this request allowed to call the API? Pure, for tests. */
export function authorized({ host, origin, token }, { port, secret }) {
  if (host !== `127.0.0.1:${port}`) return false;
  if (origin && origin !== `http://127.0.0.1:${port}`) return false;
  if (typeof token !== "string" || token.length !== secret.length) return false;
  return timingSafeEqual(Buffer.from(token), Buffer.from(secret));
}

export function tailLog(text, lines = 80) {
  return text.split(/\r?\n/).filter(Boolean).slice(-lines).reverse();
}

export function startUi({ cliPath, open = true, lang: startLang = "en" }) {
  const secret = randomBytes(24).toString("hex");
  const page = readFileSync(join(HERE, "index.html"), "utf8");
  let reports = null;
  let scannedAt = null;
  let lastPing = Date.now();
  let lang = startLang;

  const status = () => ({
    version: PKG.version,
    author: PKG.author,
    homepage: PKG.homepage,
    scheduled: isScheduled(),
    reports,
    scannedAt,
    lang,
    log: existsSync(LOG_PATH) ? tailLog(readFileSync(LOG_PATH, "utf8")) : [],
  });
  const scan = () => {
    reports = sweep({ lang });
    scannedAt = Date.now();
  };

  const server = createServer(async (req, res) => {
    const port = server.address().port;
    const send = (code, body, type = "application/json") => {
      res.writeHead(code, {
        "Content-Type": `${type}; charset=utf-8`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'",
      });
      res.end(type === "application/json" ? JSON.stringify(body) : body);
    };
    const url = new URL(req.url, "http://127.0.0.1");
    if (req.method === "GET" && url.pathname === "/") {
      if (req.headers.host !== `127.0.0.1:${port}`) return send(403, { error: "forbidden" });
      return send(200, page, "text/html");
    }
    if (!url.pathname.startsWith("/api/") || req.method !== "POST") return send(404, { error: "not found" });
    const ok = authorized({ host: req.headers.host, origin: req.headers.origin, token: req.headers["x-conserje-token"] }, { port, secret });
    if (!ok) return send(403, { error: "forbidden" });

    let body = {};
    try {
      let raw = "";
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 10_000) return send(413, { error: "too large" });
      }
      body = raw ? JSON.parse(raw) : {};
    } catch {
      return send(400, { error: "bad json" });
    }
    lastPing = Date.now();
    if (LANGS.includes(body.lang)) lang = body.lang; // the page's language also names log entries
    try {
      const [, , what, id, verb] = url.pathname.split("/"); // /api/rules/<id>/<verb>
      if (what === "ping") return send(200, { ok: true });
      if (what === "status") {
        if (!reports) scan();
        return send(200, status());
      }
      if (what === "scan") {
        scan();
        return send(200, status());
      }
      if (what === "schedule") {
        const done = body.on ? schedule(cliPath) : unschedule();
        return send(done ? 200 : 500, done ? status() : { error: "Windows Task Scheduler refused the change" });
      }
      if (what === "rules" && verb === "auto") {
        setEnabled(id, Boolean(body.enabled), lang);
        if (reports) reports = reports.map((r) => (r.id === id ? { ...r, enabled: Boolean(body.enabled) } : r));
        return send(200, status());
      }
      if (what === "rules" && verb === "clean") {
        const [acted] = sweep({ only: id, act: () => true, lang });
        if (reports && acted) reports = reports.map((r) => (r.id === id ? acted : r));
        return send(200, status());
      }
      if (what === "quit") {
        send(200, { ok: true });
        return setTimeout(() => process.exit(0), 100);
      }
      return send(404, { error: "not found" });
    } catch (e) {
      return send(500, { error: e.message });
    } finally {
      lastPing = Date.now(); // a long sweep is not idleness
    }
  });

  server.listen(0, "127.0.0.1", () => {
    const url = `http://127.0.0.1:${server.address().port}/#${secret}`;
    console.log(render(lang, "ui.open", { url }));
    console.log(render(lang, "ui.closes"));
    if (open) exec("rundll32.exe", ["url.dll,FileProtocolHandler", url], { timeout: 10_000 });
  });
  setInterval(() => {
    if (Date.now() - lastPing > IDLE_QUIT_MS) process.exit(0);
  }, 5_000).unref();
  // Keep the process alive only while the server is.
  return server;
}
