import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright-core";

const temp = process.env.RUNNER_TEMP;
const dir = join(temp, "callhelper-extension");
const key = process.env.CALLHELPER_SMOKE_KEY;
assert.match(key, /^chk_[a-f0-9]{40}$/);
const pcm = (await readFile(join(temp, "callhelper.pcm"))).toString("base64");
const browser = await chromium.launchPersistentContext(join(temp, "callhelper-browser-profile"), {
  channel: "chromium",
  headless: true,
  args: ["--disable-extensions-except=" + dir, "--load-extension=" + dir],
});

let stage = "extension worker";
try {
  const worker = browser.serviceWorkers()[0] || await browser.waitForEvent("serviceworker", { timeout: 15000 });
  const page = await browser.newPage();
  await page.goto("chrome-extension://" + new URL(worker.url()).host + "/panel.html");

  stage = "production login";
  await page.locator("#key").fill(key, { timeout: 10000 });
  const me = page.waitForResponse(r => r.url().endsWith("/api/callhelper/v1/me"), { timeout: 15000 });
  await page.locator("#key-form button[type=submit]").click();
  assert.equal((await me).status(), 200);
  await page.locator("#v-ready").waitFor({ state: "visible", timeout: 15000 });
  assert.ok(await page.locator("#start").isEnabled());

  stage = "production streaming";
  const verdict = await page.evaluate(async ({key, pcm}) => {
    const { liveFrame, lineReader, LIVE_AUDIO, LIVE_META } = await import(chrome.runtime.getURL("audio-core.mjs"));
    const root = "https://devuz.studio/api/callhelper/v1";
    const authorization = "Bearer " + key;
    const post = (path, data) => fetch(root + path, {
      method: "POST", headers: { authorization, "Content-Type": "application/json" }, body: JSON.stringify(data),
    });
    const made = await post("/calls", { source: "extension-smoke" });
    if (made.status !== 201) return { callStatus: made.status };
    const id = (await made.json()).call.id;
    try {
      const audio = Uint8Array.from(atob(pcm), c => c.charCodeAt(0));
      const body = new ReadableStream({
        start(controller) {
          for (let offset = 0; offset < audio.length; offset += 6400) {
            controller.enqueue(liveFrame(LIVE_AUDIO, audio.subarray(offset, offset + 6400)));
          }
          controller.enqueue(liveFrame(LIVE_META, new TextEncoder().encode('{"lines":[]}')));
          controller.close();
        },
      });
      const began = performance.now();
      const res = await fetch(root + "/calls/" + id + "/live?who=operator", {
        method: "POST", headers: { authorization, "Content-Type": "application/octet-stream" },
        body, duplex: "half", signal: AbortSignal.timeout(15000),
      });
      if (!res.ok || !res.body) return { liveStatus: res.status };
      let transcriptMs;
      const feed = lineReader(event => {
        if (event.who === "operator" && /сколько стоит консультация/i.test(event.text)) {
          transcriptMs = Math.round(performance.now() - began);
        }
      });
      for await (const bytes of res.body) feed(bytes);
      const hintBegan = performance.now();
      const hint = await post("/calls/" + id + "/hint", { fast: true, lines: [{ who: "client", text: "Сколько стоит консультация?" }] });
      const hintData = await hint.json();
      return {
        version: chrome.runtime.getManifest().version, liveStatus: res.status, transcriptMs,
        fastHintStatus: hint.status, fastHintMs: Math.round(performance.now() - hintBegan),
        fastHint: hintData.source === "code" && Boolean(hintData.phrase),
      };
    } finally {
      await post("/calls/" + id + "/end", { lines: [] });
    }
  }, { key, pcm });
  console.log(JSON.stringify(verdict));
  assert.ok(verdict.transcriptMs && verdict.fastHint);
} catch (error) {
  console.error("Extension smoke failed at", stage, error.name);
  process.exitCode = 1;
} finally {
  await browser.close();
}
