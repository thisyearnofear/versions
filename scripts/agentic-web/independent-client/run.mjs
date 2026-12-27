#!/usr/bin/env node
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const outputPath = resolve(process.argv[2] || "docs/devpost-evidence/independent-bridge-client.json");
const chromeCandidates = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter(Boolean);
const chromePath = chromeCandidates.find(path => existsSync(path));
if (!chromePath) {
  console.error("Chrome or Chromium was not found. Set CHROME_PATH to the browser executable.");
  process.exit(1);
}
const types = new Map([
  [".html", "text/html; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
]);

function serveFile(response, path) {
  try {
    const body = readFileSync(path);
    response.writeHead(200, { "content-type": types.get(extname(path)) || "application/octet-stream" });
    response.end(body);
  } catch {
    response.writeHead(404);
    response.end("not found");
  }
}

function decodeBase64Utf8(base64) {
  return Buffer.from(base64, "base64").toString("utf8");
}

class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.seq = 0;
    this.pending = new Map();
  }

  async open() {
    this.ws = new WebSocket(this.wsUrl);
    this.ws.onmessage = event => {
      const message = JSON.parse(event.data);
      if (!message.id) return;
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      message.error ? pending.reject(new Error(message.error.message)) : pending.resolve(message.result || {});
    };
    await new Promise((resolveOpen, rejectOpen) => {
      this.ws.onopen = resolveOpen;
      this.ws.onerror = () => rejectOpen(new Error("Could not connect to Chrome DevTools."));
    });
  }

  send(method, params = {}, sessionId) {
    const id = ++this.seq;
    const message = { id, method, params };
    if (sessionId) message.sessionId = sessionId;
    return new Promise((resolveSend, rejectSend) => {
      this.pending.set(id, { resolve: resolveSend, reject: rejectSend });
      this.ws.send(JSON.stringify(message));
    });
  }

  close() {
    this.ws?.close();
  }
}

async function evaluateString(cdp, sessionId, expression) {
  const result = await cdp.send("Runtime.evaluate", {
    expression,
    returnByValue: true,
  }, sessionId);
  return result.result?.value || "";
}

const server = createServer((request, response) => {
  const url = new URL(request.url || "/", "http://127.0.0.1");
  const pathname = url.pathname === "/" ? "/caller.html" : url.pathname;
  if (pathname.includes("..")) {
    response.writeHead(400);
    response.end("bad path");
    return;
  }
  serveFile(response, join(here, pathname));
});

await new Promise((resolveListen, rejectListen) => {
  server.once("error", rejectListen);
  server.listen(0, "127.0.0.1", resolveListen);
});

const { port } = server.address();
const profileDir = mkdtempSync(join(tmpdir(), "versions-independent-client-chrome-"));
const callerUrl = `http://127.0.0.1:${port}/caller.html`;
const chrome = spawn(chromePath, [
  "--headless=new",
  "--disable-gpu",
  "--no-first-run",
  "--no-default-browser-check",
  `--user-data-dir=${profileDir}`,
  "--remote-debugging-port=0",
  "about:blank",
], { stdio: ["ignore", "ignore", "pipe"] });

let stderr = "";
let wsUrl = null;
const devtoolsReady = new Promise((resolveReady, rejectReady) => {
  const timer = setTimeout(() => rejectReady(new Error("Timed out waiting for Chrome DevTools.")), 10000);
  chrome.stderr.on("data", chunk => {
    stderr += chunk.toString();
    const match = stderr.match(/DevTools listening on (ws:\/\/\S+)/);
    if (match && !wsUrl) {
      wsUrl = match[1];
      clearTimeout(timer);
      resolveReady(wsUrl);
    }
  });
  chrome.once("exit", code => {
    if (!wsUrl) {
      clearTimeout(timer);
      rejectReady(new Error(`Chrome exited before DevTools started (${code}).`));
    }
  });
});

let cdp;
let report;
try {
  await devtoolsReady;
  cdp = new CdpClient(wsUrl);
  await cdp.open();
  const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
  await cdp.send("Runtime.enable", {}, sessionId);
  await cdp.send("Page.enable", {}, sessionId);
  await cdp.send("Page.navigate", { url: callerUrl }, sessionId);

  const deadline = Date.now() + 60000;
  let encoded = "";
  while (Date.now() < deadline && !encoded) {
    await new Promise(resolveWait => setTimeout(resolveWait, 500));
    encoded = await evaluateString(cdp, sessionId, `document.body?.dataset.reportBase64 || ""`);
  }
  if (!encoded) {
    const status = await evaluateString(cdp, sessionId, `document.getElementById("status")?.textContent || document.body?.textContent || ""`);
    throw new Error(`Independent client did not finish. Last page state: ${status}`);
  }
  report = JSON.parse(decodeBase64Utf8(encoded));
  await cdp.send("Target.closeTarget", { targetId }).catch(() => {});
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  console.error(stderr.slice(-4000));
  chrome.kill("SIGTERM");
  server.close();
  rmSync(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  process.exit(1);
}

chrome.kill("SIGTERM");
await Promise.race([
  new Promise(resolveExit => chrome.once("exit", resolveExit)),
  new Promise(resolveWait => setTimeout(resolveWait, 3000)),
]);
server.close();
cdp?.close();

report.caller_origin_recorded_by_runner = `http://127.0.0.1:${port}`;
report.runner = {
  script: "scripts/agentic-web/independent-client/run.mjs",
  caller_html: "scripts/agentic-web/independent-client/caller.html",
  chrome_path: chromePath,
};

mkdirSync(dirname(outputPath), { recursive: true });
writeFileSync(outputPath, `${JSON.stringify(report, null, 2)}\n`);
rmSync(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });

if (report.result !== "pass") {
  console.error(`Independent bridge client result: ${report.result}`);
  console.error(report.error || JSON.stringify(report.assertions || [], null, 2));
  process.exit(1);
}

console.log(`PASS independent bridge client evidence written to ${outputPath}`);
for (const assertion of report.assertions) console.log(`${assertion.pass ? "pass" : "fail"} ${assertion.id}`);
