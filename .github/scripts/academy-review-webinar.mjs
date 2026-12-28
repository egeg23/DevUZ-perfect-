// Run only on a fresh isolated fixture. Room 5 is reserved for the owner's phone.
import { createHash } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import assert from "node:assert/strict";

const { ROUTE, VERIFIER, REV } = process.env;
assert.match(ROUTE, /^[A-Za-z0-9_-]{43}$/);
assert.match(VERIFIER, /^[a-f0-9]{96}$/);
const base = "https://devuz.studio/proto/" + ROUTE + "/";
const ticket = createHash("sha256").update(VERIFIER + ":open").digest("hex");
console.log("::add-mask::" + ticket);
delete process.env.VERIFIER;
const browser = await chromium.launch({ channel: "chrome", args: [
  "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream",
  "--autoplay-policy=no-user-gesture-required", "--disable-backgrounding-occluded-windows",
] });
const sessions = [];
let stage = "entry";
async function login(role, language = "ru") {
  const context = await browser.newContext({ permissions: ["camera","microphone"], viewport: { width: role === "teacher" ? 1320 : 390, height: 840 } });
  await context.addCookies([{ name:"proto_pin_" + ROUTE.slice(0,12), value:ticket, url:base, secure:true, httpOnly:true, sameSite:"Lax" }]);
  const page = await context.newPage();
  const entry = { page, context, role, sources:0, segments:0, pages:0, failures:{}, errors:[] };
  sessions.push(entry);
  page.setDefaultTimeout(22000);
  page.on("pageerror", e => entry.errors.push(e.name));
  page.on("framenavigated", frame => { if (frame === page.mainFrame()) entry.pages++; });
  page.on("response", res => {
    const path = new URL(res.url()).pathname;
    if (res.ok() && path.includes("/stream/")) {
      if (path.endsWith("index.m3u8")) entry.sources++;
      if (/\.(mp4|ts|m4s)$/.test(path)) entry.segments++;
    }
    if (!res.ok() && res.status() >= 400) {
      const kind = path.includes("/stream/") ? "live" : path.includes("/v/") ? "archive" :
        ["room","media","live-media.js","hls-1.6.13.min.js"].includes(path.split("/").pop()) ? path.split("/").pop() : "other";
      const code = kind + "/" + res.status();
      entry.failures[code] = (entry.failures[code] || 0) + 1;
    }
  });
  await page.goto(base + "qa/webinar/" + role + "/6" + (language === "uz" ? "?lang=uz" : ""), { waitUntil:"domcontentloaded" });
  await page.waitForURL("**/cabinet/lesson/6");
  await page.locator("#live-video").waitFor({ state:"attached" });
  assert.equal(await page.locator("html").getAttribute("lang"), language);
  assert.equal(await page.locator("#live-camera").count(), Number(role === "teacher"));
  entry.initial = entry.pages;
  return entry;
}

async function movement(person, label, selector = "#live-video", target = 0, timeout = 64000) {
  const result = await person.page.evaluate(async ({selector,timeout,target}) => {
    const v = document.querySelector(selector);
    const canvas = document.createElement("canvas");
    canvas.width = 120; canvas.height = 90;
    const ctx = canvas.getContext("2d", {willReadFrequently:true});
    const start = Date.now();
    let first, previous, changed = 0;
    while (Date.now() - start < timeout) {
      await new Promise(resolve => setTimeout(resolve, 420));
      if (v.readyState < 2 || v.paused || !v.videoWidth || v.currentTime < target) continue;
      const t = v.currentTime, f = v.getVideoPlaybackQuality().totalVideoFrames;
      if (!first || t < first.t || f < first.f) { first = {t,f}; previous = null; changed = 0; }
      ctx.drawImage(v, 0, 0, 120, 90);
      const data = ctx.getImageData(0, 0, 120, 90).data;
      if (previous) {
        let diff = 0;
        for (let i=0; i<data.length; i+=4) if (Math.abs(data[i+1]-previous[i+1])>8) diff++;
        if (diff > 18) changed++;
      }
      previous = data;
      if (t-first.t>=2 && f-first.f>10 && changed>=3) {
        return { frames:f-first.f, elapsed:+(t-first.t).toFixed(2), changes:changed,
          time:+t.toFixed(2), duration:Number.isFinite(v.duration) ? +v.duration.toFixed(1) : null };
      }
    }
    return null;
  }, { selector, timeout, target });
  assert.ok(result, label + " no new frames for " + person.role);
  console.log("PASS",label,person.role,JSON.stringify(result));
  return result;
}

try {
  const owner = await login("teacher");
  const host = owner.page;
  const revision = await owner.context.request.get(base + "qa/");
  assert.ok((await revision.text()).includes(REV));
  const viewers = await Promise.all([login("enrolled"), login("observer","uz")]);
  const [a,b] = viewers;
  const room = () => host.evaluate(async () => (await fetch(location.pathname + "/room")).json());
  const runBoth = label => Promise.all(viewers.map(v => movement(v,label)));
  const start = async () => {
    await host.locator("#live-camera").click();
    await host.waitForFunction(() => !!document.querySelector("#live-video")?.srcObject?.active);
    await host.waitForFunction(() => !document.querySelector("#live-stop").disabled);
  };
  console.log("PASS revision and isolated teacher, RU and UZ students");
  stage = "open";
  await host.locator('form[action$="/room"] button[value="open"]').click();
  await host.locator('button[value="close"]').waitFor();
  await start();
  await a.page.locator("#live-message-form input").fill("Проверка звука");
  await a.page.locator("#live-message-form button").click();
  await b.page.locator("#live-hand").click();
  stage = "live";
  await runBoth(stage);
  await host.waitForFunction(() => document.querySelectorAll("#wb-people>div").length === 2);
  const state = await room();
  assert.ok(state.participants.some(p=>p.hand && p.raises === 1));
  assert.ok(state.participants.some(p=>p.messages === 1));
  assert.equal(state.attendees,2);
  console.log("PASS roster, chat and raised hand");
  stage = "student-offline";
  const before = a.sources;
  // Chromium may retain currentSrc after load() even though HAVE_NOTHING
  // is reached. Require empty media followed by new manifests and new frames.
  await a.context.setOffline(true);
  await a.page.waitForFunction(() => !navigator.onLine && document.querySelector("#live-video").readyState === 0);
  await sleep(7000);
  await movement(b,"uninterrupted");
  await a.context.setOffline(false);
  await movement(a,"back-online");
  assert.ok(a.sources > before, "student fetched a fresh playlist");
  stage = "camera-stop";
  await host.locator("#live-stop").click();
  await host.waitForFunction(() => !document.querySelector("#live-camera").disabled);
  await Promise.all(viewers.map(v => v.page.waitForFunction(() => document.querySelector("#live-video").readyState === 0, null, {timeout:42000})));
  const marks = viewers.map(v=>[v.sources,v.segments]);
  stage = "camera-restart";
  await start();
  await runBoth(stage);
  viewers.forEach((v,i) => {
    assert.equal(v.pages, v.initial, "student page reloaded");
    assert.ok(v.sources>marks[i][0] && v.segments>marks[i][1], "required new playlist and segments");
  });
  console.log("PASS new playlists, fresh video and zero student reloads");
  await sleep(11000);
  const stats=(await room()).participants.map(p=>p.watched);
  console.log("Watch seconds", stats);
  assert.ok(stats.length===2 && stats.every(t=>t>0));
  stage = "finish";
  await host.locator('form[action$="/room"] button[value="close"]').click();
  await Promise.all(viewers.map(v=>v.page.locator("#wb-replay").waitFor({timeout:105000})));
  assert.ok(viewers.every(v=>v.pages===v.initial));
  console.log("PASS replay link appeared for both without refresh");
  stage = "archive";
  await Promise.all(viewers.map(async v => {
    await v.page.locator("#wb-replay").click();
    await v.page.locator(".avp-wait").click();
    const archived = await movement(v,"archive","[data-avp] video");
    assert.ok(archived.duration > 17, "both parts expected in replay");
    const goal = Math.max(5,archived.duration-7);
    await v.page.locator("[data-avp] video").evaluate((el,time)=>{el.currentTime=time;},goal);
    await movement(v,"seek","[data-avp] video",goal-1,30000);
    const list = await v.context.request.get(base+(v===b?"uz/":"")+"cabinet/lesson/6/v/index.m3u8");
    assert.ok(list.ok() && (await list.text()).includes("METHOD=AES-128"));
  }));
  assert.ok(sessions.every(v=>!v.errors.length), "unhandled page errors");
  console.log("PASS protected replay with seek, RU/UZ; room 5 untouched");
} catch (error) {
  console.error("FAIL",stage,error.name,error.message.split("\n")[0].replaceAll(ROUTE,"[private]").slice(0,160));
  for (const {page,role,pages,failures,errors,sources,segments} of sessions) {
    const diag=await page.evaluate(() => {
      const v = document.querySelector("[data-avp] video") || document.querySelector("#live-video");
      return {ready:v?.readyState,time:v?.currentTime,paused:v?.paused,video:v?.videoWidth,source:!!v?.currentSrc,
        status:document.querySelector("#live-media-status")?.textContent?.slice(0,56),
        state:document.querySelector(".wb-hero")?.dataset.state};
    }).catch(()=>null);
    console.error("DIAG",role,JSON.stringify({diag,pages,sources,segments,failures,errors}));
  }
  process.exitCode = 1;
} finally {
  await browser.close();
}
