// a very small chrome devtools protocol client for the end-to-end smoke test.
// it starts a headless chrome or edge, opens pages and runs code in them,
// using only node's built-in websocket (node 22 and later).

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// CHROME_PATH wins, then the usual install places for each platform
export function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe"
  ];
  return candidates.find((file) => file && existsSync(file)) || null;
}

export async function launchBrowser(executable) {
  if (typeof WebSocket !== "function") throw new Error("The smoke test needs Node 22 or later for its built-in WebSocket.");
  const profile = await mkdtemp(path.join(tmpdir(), "wavemusic-e2e-"));
  const args = [
    "--headless=new",
    "--remote-debugging-port=0",
    "--user-data-dir=" + profile,
    "--no-first-run",
    "--no-default-browser-check",
    "--autoplay-policy=no-user-gesture-required",
    "--mute-audio",
    "--disable-gpu",
    "--disable-extensions",
    ...(process.platform === "linux" ? ["--no-sandbox"] : []),
    "about:blank"
  ];
  const proc = spawn(executable, args, { stdio: ["ignore", "ignore", "pipe"] });

  const wsUrl = await new Promise((resolve, reject) => {
    let output = "";
    const timer = setTimeout(() => reject(new Error("The browser did not start within 20 seconds.")), 20000);
    proc.stderr.on("data", (chunk) => {
      output += chunk;
      const match = output.match(/DevTools listening on (ws:\/\/\S+)/);
      if (match) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    });
    proc.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error("The browser exited early (" + code + ").\n" + output));
    });
  });

  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", () => reject(new Error("Could not connect to the browser.")), { once: true });
  });

  let nextId = 0;
  const pending = new Map();
  const listeners = new Set();
  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject, method } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(method + ": " + msg.error.message));
      else resolve(msg.result);
      return;
    }
    listeners.forEach((fn) => fn(msg));
  });

  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, { resolve, reject, method });
      ws.send(JSON.stringify({ id, method, params, sessionId }));
    });

  return {
    send,
    listen(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    async close() {
      await send("Browser.close").catch(() => {});
      ws.close();
      await new Promise((resolve) => {
        if (proc.exitCode !== null) return resolve();
        proc.once("exit", resolve);
        setTimeout(() => {
          proc.kill();
          resolve();
        }, 3000);
      });
      await rm(profile, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
    }
  };
}

export async function openPage(browser) {
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);
  const on = (method, fn) =>
    browser.listen((msg) => {
      if (msg.sessionId === sessionId && msg.method === method) fn(msg.params);
    });
  await send("Page.enable");
  await send("Runtime.enable");

  function loadEvent(timeout = 15000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        off();
        reject(new Error("The page did not finish loading within " + timeout / 1000 + " seconds."));
      }, timeout);
      const off = on("Page.loadEventFired", () => {
        clearTimeout(timer);
        off();
        resolve();
      });
    });
  }

  const page = {
    send,
    on,
    // run an expression in the page and return its value; promises are awaited
    async eval(expression) {
      const out = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (out.exceptionDetails) {
        const detail = out.exceptionDetails.exception ? out.exceptionDetails.exception.description : out.exceptionDetails.text;
        throw new Error("In the page: " + detail);
      }
      return out.result.value;
    },
    // poll until the expression is truthy
    async waitFor(expression, { timeout = 10000, what = expression } = {}) {
      const end = Date.now() + timeout;
      while (Date.now() < end) {
        const value = await page.eval(expression).catch(() => false);
        if (value) return value;
        await sleep(100);
      }
      throw new Error("Timed out waiting for " + what);
    },
    // a full page load. for a new hash on the same page use hash(), because
    // that never fires a load event
    async goto(url) {
      const loaded = loadEvent();
      await send("Page.navigate", { url });
      await loaded;
    },
    async reload() {
      const loaded = loadEvent();
      await send("Page.reload", {});
      await loaded;
    },
    async hash(value) {
      await page.eval("location.hash = " + JSON.stringify(value));
      await page.waitFor("location.hash === " + JSON.stringify(value), { what: "the address " + value });
      await sleep(50);
    }
  };
  return page;
}
