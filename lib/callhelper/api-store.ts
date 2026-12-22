import type { ApiStore, StoredCall, StoredScript } from "@/lib/callhelper/api";
import { alertSttRefusal } from "@/lib/callhelper/stt-alert";
import { saveExtReport } from "@/lib/callhelper/ext-errors-store";
import { repliesFor, replyById, saveReplies } from "@/lib/callhelper/learn-store";
import { accountOf, checkPassword, orgBySession, paymentsOf, rotateKey, sessionOf, setCredentials, statCalls } from "@/lib/callhelper/account-store";
import { checkUserPassword, createUser, listUsers, resetUserPassword, setUserActive, setUserPassword, setUserRole } from "@/lib/callhelper/users-store";
import { CALLHELPER_PAY_ON } from "@/lib/callhelper/billing";
import { crmSettings, saveCrm, sendCrm } from "@/lib/callhelper/crm-store";
import { boxStatus } from "@/lib/callhelper/box-store";
import { createInvoice, createPackInvoice, packMinutesOf, paymentStatus } from "@/lib/callhelper/billing-store";
import { activeOperators, createOperator, listOperators, operatorByKeyHash, rotateOperatorKey, setOperatorActive } from "@/lib/callhelper/operators-store";
import { AUDIO_RATE, usageMonth, type CallSummary, type Org, type OrgPlan } from "@/lib/callhelper/orgs";
import { partyOf } from "@/lib/callhelper/party";
import { cleanScript } from "@/lib/callhelper/script";
import { importScriptFile } from "@/lib/callhelper/script-import-store";
import { readCompanySite } from "@/lib/callhelper/site-facts-store";
import { STT_FOLDER, STT_KEY } from "@/lib/callhelper/stt-keys";
import { endKept, openKept } from "@/lib/callhelper/stt-keep";
import { openStt } from "@/lib/callhelper/stt-stream";
import { experienceFor } from "@/lib/callhelper/niche-experience-store";
import { countryOf, openAiRegion, yandexCountry } from "@/lib/callhelper/openai-region";
import { askYandexAi, collectYandexAi, yandexAiReady } from "@/lib/callhelper/yandex-ai";
import { askOpenAi, collectOpenAi } from "@/lib/callhelper/openai";
import { IMPORT_SYSTEM } from "@/lib/callhelper/script-import";
import { SITE_SYSTEM } from "@/lib/callhelper/site-facts";
import { trainReady, trainText, trainUpload, trainUploaded } from "@/lib/callhelper/train-store";
import { PHRASE_TOKENS, quickSuggest, suggest, suggestStream, type AskLabel, type AskPhrase, type AskStream } from "@/lib/callhelper/suggest";
import { sttFetch } from "@/lib/callhelper/stt-road";
import { rateLimit } from "@/lib/qualify/limiter";
import { appSecret } from "@/lib/secrets";
import { noteStt, pcmSeconds } from "@/lib/callhelper/stt-meter";
import { serviceClient } from "@/lib/supabase";
import { RECORD_DAYS_DEFAULT, isRecordTarget } from "@/lib/callhelper/rec-storage";
import { devuzReady, dropOrgLink, linkUrl, listRecordings, markUploaded, orgLink, recordingLink, uploadTarget } from "@/lib/callhelper/rec-storage-store";

/**
 * База и чужие сервисы для API CallHelper (lib/callhelper/api.ts).
 *
 * Живой звонок шлёт кусок звука каждые несколько секунд, поэтому колл-центр,
 * его расход и строка звонка держатся в памяти процесса по минуте, а отметка
 * «звонок жив» пишется не чаще раза в полминуты (правило «Трафик базы —
 * опросы редко, пачкой»).
 */

const MINUTE = 60_000;
const TICK_MS = 30_000;
const TICK_MAX_S = 90;

type Cached<T> = { at: number; value: T };
const orgs = new Map<string, Cached<Org | null>>();
const usage = new Map<string, Cached<number> & { period: string }>();
const totals = new Map<string, Cached<number>>();
const packCache = new Map<string, Cached<number>>();
const scripts = new Map<string, Cached<StoredScript[]>>();
const calls = new Map<string, StoredCall & { orgId: string }>();
const ticks = new Map<string, number>();

const fresh = <T>(hit: Cached<T> | undefined, now: number, ttl = MINUTE): hit is Cached<T> => !!hit && now - hit.at < ttl;

/** Забыть всё о колл-центре: после смены тарифа или ключа в панели. */
export function forgetOrg(orgId: string): void {
  for (const [hash, hit] of orgs) if (hit.value?.id === orgId) orgs.delete(hash);
  usage.delete(orgId);
  scripts.delete(orgId);
  for (const k of packCache.keys()) if (k.startsWith(`${orgId}:`)) packCache.delete(k);
}

type OrgRow = { id: string; name: string; plan: string; operators: number; trial_started_at: string | null; paid_until: string | null; active: boolean; login?: string | null; party?: string | null; learn_off?: boolean | null; minutes_cap?: number | null; record_local?: boolean | null; record_target?: string | null; record_days?: number | null; record_devuz_at?: string | null };
export const ORG_COLS = "id, name, plan, operators, trial_started_at, paid_until, active, login, party, learn_off, minutes_cap, record_local, record_target, record_days, record_devuz_at";
export const orgOf = (r: OrgRow): Org => ({
  id: r.id,
  name: r.name,
  plan: r.plan as OrgPlan,
  operators: r.operators,
  trialStartedAt: r.trial_started_at,
  paidUntil: r.paid_until,
  minutesCap: r.minutes_cap ?? null,
  active: r.active,
  login: r.login ?? null,
  party: partyOf(r.party),
  learnOff: Boolean(r.learn_off),
  recordLocal: Boolean(r.record_local),
  recordTarget: isRecordTarget(r.record_target) ? r.record_target : "local",
  recordDays: r.record_days ?? RECORD_DAYS_DEFAULT,
  recordDevuzAt: r.record_devuz_at ?? null,
});

type CallRow = {
  id: string;
  script_id: string | null;
  started_at: string;
  ended_at: string | null;
  operator: string | null;
  external_id: string | null;
  source: string;
  seconds: number;
  summary: CallSummary | null;
};
const CALL_COLS = "id, script_id, started_at, ended_at, operator, external_id, source, seconds, summary";
const callOf = (r: CallRow): StoredCall => ({
  id: r.id,
  scriptId: r.script_id,
  startedAt: r.started_at,
  endedAt: r.ended_at,
  operator: r.operator,
  externalId: r.external_id,
  source: r.source,
  seconds: r.seconds,
  summary: r.summary,
});

async function addUsage(orgId: string, seconds: number, now: Date): Promise<void> {
  const db = serviceClient();
  const whole = Math.round(seconds);
  if (!db || whole <= 0) return;
  const { error } = await db.rpc("callhelper_add_usage", { p_org: orgId, p_month: usageMonth(now), p_seconds: whole });
  if (error) console.error("callhelper: счёт минут", error.message);
  const hit = usage.get(orgId);
  if (hit && (hit.period === "trial" || hit.period === usageMonth(now))) hit.value += whole;
}

/** Колл-центр по номеру (для личных ключей операторов): та же память, что у ключа. */
async function orgById(id: string): Promise<Org | null> {
  const now = Date.now();
  const hit = orgs.get(`id:${id}`);
  if (fresh(hit, now)) return hit.value;
  const db = serviceClient();
  if (!db) return null;
  const { data, error } = await db.from("callhelper_orgs").select(ORG_COLS).eq("id", id).maybeSingle();
  if (error) return null;
  const org = data ? orgOf(data as OrgRow) : null;
  orgs.set(`id:${id}`, { at: now, value: org });
  return org;
}

let sttToldAt = 0;
/**
 * Потоковое распознавание отказало: причину (код gRPC и слово Яндекса, без
 * ключа и звука) кладём в `stats_snapshots` «callhelper-stt-last», не чаще
 * раза в минуту. Расширение при отказе само уходит на распознавание куском.
 */
function noteSttTrouble(detail: string): void {
  console.error("callhelper: поток распознавания отказал —", detail);
  // Отказ по счёту или ключу — строка владельцу (stt-alert.ts), своя частота.
  void alertSttRefusal(detail);
  if (Date.now() - sttToldAt < MINUTE) return;
  sttToldAt = Date.now();
  const db = serviceClient();
  if (!db) return;
  void db
    .from("stats_snapshots")
    .upsert({ key: "callhelper-stt-last", payload: { detail: detail.slice(0, 300), at: new Date().toISOString() } }, { onConflict: "key" })
    .then(
      () => {},
      () => {},
    );
}

export const apiStore: ApiStore = {
  operators: {
    byKeyHash: (hash) => operatorByKeyHash(hash, orgById),
    count: (orgId) => activeOperators(orgId),
    list: (orgId, now) => listOperators(orgId, now),
    create: (orgId, name) => createOperator(orgId, name),
    rotate: (orgId, id) => rotateOperatorKey(orgId, id),
    setActive: (orgId, id, active, now) => setOperatorActive(orgId, id, active, now),
  },
  // Лямбды: account-store берёт отсюда orgOf и forgetOrg.
  account: {
    orgBySession: (hash, now) => orgBySession(hash, now),
    sessionOf: (hash, now) => sessionOf(hash, now),
    get: (orgId) => accountOf(orgId),
    checkPassword: (orgId, password) => checkPassword(orgId, password),
    setCredentials: (orgId, change) => setCredentials(orgId, change),
    rotateKey: (orgId) => rotateKey(orgId),
    payments: (orgId) => paymentsOf(orgId),
    statCalls: (orgId, since) => statCalls(orgId, since),
  },
  users: {
    list: (orgId) => listUsers(orgId),
    create: (orgId, form) => createUser(orgId, form),
    setRole: (orgId, id, role) => setUserRole(orgId, id, role),
    setActive: (orgId, id, active) => setUserActive(orgId, id, active),
    resetPassword: (orgId, id) => resetUserPassword(orgId, id),
    checkPassword: (userId, password) => checkUserPassword(userId, password),
    setPassword: (userId, password) => setUserPassword(userId, password),
  },
  learn: {
    save: (orgId, callId, meta, replies) => saveReplies(orgId, callId, meta, replies),
    list: (orgId, since) => repliesFor(orgId, since),
    byId: (orgId, id) => replyById(orgId, id),
  },
  extErrors: { save: (org, report, now) => saveExtReport(org, report, now) },
  // Звонки для обучения: архив DevUz на Google Диске (train-store.ts).
  train: {
    ready: () => trainReady(),
    upload: (call, size, origin, now) => trainUpload(call, size, origin, now),
    uploaded: (orgId, id, seconds) => trainUploaded(orgId, id, seconds),
    text: (call, lines, summary, now) => trainText(call, lines, summary, now),
  },
  // Запись разговора на компьютер оператора: только флаг кабинета, звук к нам не приходит.
  recording: {
    async set(orgId, change) {
      const db = serviceClient();
      if (!db) return false;
      const row: Record<string, unknown> = { record_local: change.on };
      if (change.target) row.record_target = change.target;
      if (change.days) row.record_days = change.days;
      if (change.devuzAt) row.record_devuz_at = change.devuzAt;
      const { error } = await db.from("callhelper_orgs").update(row).eq("id", orgId);
      if (error) return false;
      forgetOrg(orgId);
      return true;
    },
    async link(orgId) {
      const l = await orgLink(orgId);
      return l ? { provider: l.provider, account: l.account, connectedAt: l.connectedAt } : null;
    },
    connectUrl: (orgId, provider) => linkUrl(provider, { kind: "org", orgId }),
    unlink: (orgId) => dropOrgLink(orgId),
    devuzReady: () => devuzReady(),
    upload: (org, ask, now) => uploadTarget({ id: org.id, name: org.name, recordTarget: org.recordTarget ?? "local", recordDays: org.recordDays ?? RECORD_DAYS_DEFAULT }, ask, now),
    uploaded: (orgId, id) => markUploaded(orgId, id),
    list: (orgId, since) => listRecordings(orgId, since),
    fileLink: (orgId, id) => recordingLink(orgId, id),
  },
  crm: { get: (orgId) => crmSettings(orgId), save: (orgId, url) => saveCrm(orgId, url), send: (orgId, event) => sendCrm(orgId, event) },
  // Лямбды: billing-store сам берёт forgetOrg отсюда.
  billing: { on: CALLHELPER_PAY_ON, box: boxStatus, invoice: (org, ask, method, now) => createInvoice(org, ask, method, now), pack: (org, pack, method, now) => createPackInvoice(org, pack, method, now), payment: (orgId, id, now) => paymentStatus(orgId, id, now) },

  async orgByKeyHash(hash) {
    const now = Date.now();
    const hit = orgs.get(hash);
    if (fresh(hit, now)) return hit.value;
    const db = serviceClient();
    if (!db) return null;
    const { data, error } = await db
      .from("callhelper_orgs")
      .select(ORG_COLS)
      .eq("key_hash", hash)
      .maybeSingle();
    if (error) return null;
    const org = data ? orgOf(data as OrgRow) : null;
    orgs.set(hash, { at: now, value: org });
    if (orgs.size > 2000) for (const [k, v] of orgs) if (now - v.at > MINUTE) orgs.delete(k);
    return org;
  },

  async usedSeconds(org, now) {
    const hit = usage.get(org.id);
    const period = org.plan === "trial" ? "trial" : usageMonth(now);
    if (hit && hit.period === period && fresh(hit, now.getTime())) return hit.value;
    const db = serviceClient();
    if (!db) return 0;
    // Пробный считается целиком, платный — за текущий месяц.
    const query = db.from("callhelper_usage").select("seconds").eq("org_id", org.id);
    const { data } = await (org.plan === "trial" ? query : query.eq("month", period));
    const total = (data ?? []).reduce((sum, r) => sum + (Number(r.seconds) || 0), 0);
    usage.set(org.id, { period, at: now.getTime(), value: total });
    return total;
  },

  async packMinutes(orgId, now) {
    const key = `${orgId}:${usageMonth(now)}`;
    const hit = packCache.get(key);
    if (fresh(hit, now.getTime())) return hit.value;
    const value = await packMinutesOf(orgId, now);
    packCache.set(key, { at: now.getTime(), value });
    return value;
  },

  async totalSeconds(orgId, now) {
    const hit = totals.get(orgId);
    if (fresh(hit, now.getTime())) return hit.value;
    const db = serviceClient();
    if (!db) return 0;
    const { data } = await db.from("callhelper_usage").select("seconds").eq("org_id", orgId);
    const total = (data ?? []).reduce((sum, r) => sum + (Number(r.seconds) || 0), 0);
    totals.set(orgId, { at: now.getTime(), value: total });
    return total;
  },

  async startTrial(orgId, now) {
    const db = serviceClient();
    if (!db) return;
    await db.from("callhelper_orgs").update({ trial_started_at: now.toISOString() }).eq("id", orgId).is("trial_started_at", null);
    forgetOrg(orgId);
  },

  async scripts(orgId) {
    const now = Date.now();
    const hit = scripts.get(orgId);
    if (fresh(hit, now)) return hit.value;
    const db = serviceClient();
    if (!db) return [];
    const { data } = await db
      .from("callhelper_scripts")
      .select("id, name, script, updated_at")
      .eq("org_id", orgId)
      .order("updated_at", { ascending: false })
      .limit(60);
    const list = (data ?? []).map((r) => ({
      id: r.id as string,
      name: r.name as string,
      script: cleanScript(r.script),
      updatedAt: r.updated_at as string,
    }));
    scripts.set(orgId, { at: now, value: list });
    return list;
  },

  async saveScript(orgId, id, name, script) {
    const db = serviceClient();
    if (!db) return null;
    const row = { org_id: orgId, name, script, updated_at: new Date().toISOString() };
    const query = id
      ? db.from("callhelper_scripts").update(row).eq("id", id).eq("org_id", orgId)
      : db.from("callhelper_scripts").insert(row);
    const { data, error } = await query.select("id, name, script, updated_at").maybeSingle();
    scripts.delete(orgId);
    if (error || !data) return null;
    return { id: data.id as string, name: data.name as string, script: cleanScript(data.script), updatedAt: data.updated_at as string };
  },

  async deleteScript(orgId, id) {
    const db = serviceClient();
    if (!db) return false;
    const { data } = await db.from("callhelper_scripts").delete().eq("id", id).eq("org_id", orgId).select("id");
    scripts.delete(orgId);
    return !!data?.length;
  },

  async createCall(orgId, call, now) {
    const db = serviceClient();
    if (!db) return null;
    const stamp = now.toISOString();
    const { data, error } = await db
      .from("callhelper_calls")
      .insert({
        org_id: orgId,
        script_id: call.scriptId,
        operator: call.operator || null,
        ...(call.operatorId ? { operator_id: call.operatorId } : {}),
        external_id: call.externalId || null,
        source: call.source,
        started_at: stamp,
        last_at: stamp,
      })
      .select(CALL_COLS)
      .maybeSingle();
    if (error || !data) return null;
    const stored = callOf(data as CallRow);
    calls.set(stored.id, { ...stored, orgId });
    ticks.set(stored.id, now.getTime());
    return stored;
  },

  async call(orgId, id) {
    const hit = calls.get(id);
    if (hit) return hit.orgId === orgId ? hit : null;
    const db = serviceClient();
    if (!db) return null;
    const { data } = await db.from("callhelper_calls").select(CALL_COLS).eq("id", id).eq("org_id", orgId).maybeSingle();
    if (!data) return null;
    const stored = callOf(data as CallRow);
    if (!stored.endedAt) calls.set(id, { ...stored, orgId });
    return stored;
  },

  async activeCalls(orgId, now) {
    const db = serviceClient();
    if (!db) return 0;
    const { count } = await db
      .from("callhelper_calls")
      .select("id", { count: "exact", head: true })
      .eq("org_id", orgId)
      .is("ended_at", null)
      .gte("last_at", new Date(now.getTime() - TICK_MAX_S * 1000).toISOString());
    return count ?? 0;
  },

  async tick(orgId, callId, now) {
    const last = ticks.get(callId);
    const at = now.getTime();
    if (last === undefined) {
      // Процесс перезапустили посреди звонка: с этой минуты считаем заново.
      ticks.set(callId, at);
      return;
    }
    if (at - last < TICK_MS) return;
    ticks.set(callId, at);
    const db = serviceClient();
    if (!db) return;
    await Promise.all([
      db.from("callhelper_calls").update({ last_at: now.toISOString() }).eq("id", callId).eq("org_id", orgId),
      addUsage(orgId, Math.min((at - last) / 1000, TICK_MAX_S), now),
    ]);
  },

  async setSummary(orgId, callId, summary) {
    const db = serviceClient();
    if (!db) throw new Error("callhelper offline");
    const { error } = await db.from("callhelper_calls").update({ summary }).eq("id", callId).eq("org_id", orgId).select("id").single();
    if (error) throw new Error("callhelper outcome");
  },

  async endCall(orgId, callId, summary, now) {
    const last = ticks.get(callId);
    if (last !== undefined) await addUsage(orgId, Math.min((now.getTime() - last) / 1000, TICK_MAX_S), now);
    ticks.delete(callId);
    calls.delete(callId);
    const db = serviceClient();
    if (!db) return;
    const stamp = now.toISOString();
    await db
      .from("callhelper_calls")
      .update({ ended_at: stamp, last_at: stamp, seconds: summary.seconds, summary })
      .eq("id", callId)
      .eq("org_id", orgId);
  },

  async calls(orgId, since, limit) {
    const db = serviceClient();
    if (!db) return [];
    let query = db.from("callhelper_calls").select(CALL_COLS).eq("org_id", orgId).order("started_at", { ascending: false }).limit(limit);
    if (since) query = query.gte("started_at", since.toISOString());
    const { data } = await query;
    return ((data ?? []) as CallRow[]).map(callOf);
  },

  async recognize(pcm) {
    const [key, folder] = await Promise.all([appSecret(STT_KEY), appSecret(STT_FOLDER)]);
    if (!key || !folder) return { error: "stt_off" };
    const url =
      "https://stt.api.cloud.yandex.net/speech/v1/stt:recognize" +
      `?folderId=${encodeURIComponent(folder)}&lang=ru-RU&topic=general&format=lpcm&sampleRateHertz=${AUDIO_RATE}`;
    try {
      const res = await sttFetch(url, {
        method: "POST",
        headers: { Authorization: `Api-Key ${key}`, "Content-Type": "application/octet-stream" },
        body: new Uint8Array(pcm),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) {
        console.error("callhelper: распознавание ответило", res.status);
        void alertSttRefusal(`http ${res.status}`);
        return { error: "stt_down" };
      }
      noteStt(pcmSeconds(pcm.byteLength));
      const body = (await res.json()) as { result?: unknown };
      return { text: String(body.result ?? "").trim().slice(0, 2000) };
    } catch {
      return { error: "stt_down" };
    }
  },

  suggest: (script, lines, org) => suggest(script, lines, undefined, undefined, experienceFor(org)),

  async live(opts = {}) {
    const [key, folder] = await Promise.all([appSecret(STT_KEY), appSecret(STT_FOLDER)]);
    if (!key || !folder) return { error: "stt_off" };
    // Общее подключение звонка считает свой звук само, когда закрывается: оплата за него одна.
    const kept = opts.keep ? openKept(opts.keep, key, folder, { onPartial: opts.onPartial, meter: noteStt }) : null;
    if (kept) {
      return {
        ...kept,
        async end(quiet) {
          const heard = await kept.end(quiet);
          if ("error" in heard) noteSttTrouble(heard.detail);
          return heard;
        },
      };
    }
    const stt = openStt(key, folder, { onPartial: opts.onPartial, eou: opts.eou });
    let bytes = 0;
    let counted = false;
    const count = () => {
      if (counted) return;
      counted = true;
      noteStt(pcmSeconds(bytes));
    };
    return {
      write(chunk) {
        bytes += chunk.byteLength;
        return stt.write(chunk);
      },
      abort() {
        count();
        return stt.abort();
      },
      eou: () => stt.eou?.(),
      async end(quiet) {
        count();
        const heard = await stt.end(quiet);
        if ("error" in heard) noteSttTrouble(heard.detail);
        return heard;
      },
    };
  },

  liveEnd: (callId) => endKept(callId),

  suggestStream: (script, lines, org) => suggestStream(script, lines, undefined, undefined, experienceFor(org)),

  siteFacts: (url) => readCompanySite(url),

  importScript: (bytes, kind, name) => importScriptFile(bytes, kind, name),

  limit: (key, max, windowMs = MINUTE) => rateLimit(`callhelper-api:${key}`, { limit: max, windowMs }).ok,
};

function makeOpenAiStore(reserve: boolean): ApiStore {
  const phrase: AskPhrase = (s, p) => collectOpenAi(s, p, PHRASE_TOKENS, 3500, "phrase", reserve);
  const stream: AskStream = (s, p) => askOpenAi(s, p, PHRASE_TOKENS, 3500, "phrase", reserve);
  const label: AskLabel = (s, p) => collectOpenAi(s, p, 64, 1400, "label", reserve);
  return {
    ...apiStore,
    suggest: (script, lines, org) => suggest(script, lines, phrase, label, experienceFor(org)),
    suggestStream: (script, lines, org, tune) =>
      tune?.yandex ? yandexStore.suggestStream!(script, lines, org, tune) : suggestStream(script, lines, tune?.fast || tune?.mini ? (s, p) => askOpenAi(s, p, PHRASE_TOKENS, 3500, "phrase", reserve, tune) : stream, label, experienceFor(org), tune?.one),
    siteFacts: (url) => readCompanySite(url, (p) => collectOpenAi(SITE_SYSTEM, p, 4500, 60_000, "site", reserve)),
    importScript: (bytes, kind, name) => importScriptFile(bytes, kind, name, (p) => collectOpenAi(IMPORT_SYSTEM, p, 8000, 60_000, "file", reserve)),
  };
}

const openAiStore = makeOpenAiStore(false);
const withReserve = makeOpenAiStore(true);
// Только проверенные страны использования и сервер в Нидерландах.
const reserveRegions = new Set(["KZ", "UZ", "GE", "AM", "NL"]);

const yandexPhrase: AskPhrase = (s, p) => collectYandexAi(s, p, PHRASE_TOKENS, 4000);
const yandexLabel: AskLabel = (s, p) => collectYandexAi(s, p, 64, 1400);
const yandexStream: AskStream = (s, p) => askYandexAi(s, p, PHRASE_TOKENS, 4000);

const scriptOnlyStore: ApiStore = {
  ...apiStore,
  suggest: async (script, lines) => quickSuggest(script, lines),
  async *suggestStream(script, lines) { yield quickSuggest(script, lines); },
  siteFacts: async () => ({ error: "ai_region" }),
  importScript: async () => ({ error: "ai_region" }),
};

/** Россия и Беларусь: OpenAI их не обслуживает, фразы пишет модель Яндекса (yandex-ai.ts), а пока её нет — только сценарий. */
const yandexStore: ApiStore = {
  ...scriptOnlyStore,
  suggest: async (script, lines, org) => ((await yandexAiReady()) ? suggest(script, lines, yandexPhrase, yandexLabel, experienceFor(org)) : quickSuggest(script, lines)),
  async *suggestStream(script, lines, org, tune) {
    // Одним запросом — пока только для замера (`ai=yandex-one`): у этой модели узнавание вместе с фразой не проверено.
    if (await yandexAiReady()) yield* suggestStream(script, lines, yandexStream, yandexLabel, experienceFor(org), tune?.yandex && tune.one);
    else yield quickSuggest(script, lines);
  },
  siteFacts: async (url) => ((await yandexAiReady()) ? readCompanySite(url, (p) => collectYandexAi(SITE_SYSTEM, p, 4500, 60_000)) : { error: "ai_region" }),
  importScript: async (bytes, kind, name) => ((await yandexAiReady()) ? importScriptFile(bytes, kind, name, (p) => collectYandexAi(IMPORT_SYSTEM, p, 8000, 60_000)) : { error: "ai_region" }),
};

// Выбираем один раз до начала потока. Параллельные звонки не меняют провайдера друг другу.
export function apiStoreFor(headers: Headers): ApiStore {
  if (process.env.CALLHELPER_PROVIDER !== "openai") return apiStore;
  const region = openAiRegion(headers);
  if (!region) return yandexCountry(countryOf(headers)) ? yandexStore : scriptOnlyStore;
  return process.env.CALLHELPER_RESERVE === "claude" && reserveRegions.has(region) ? withReserve : openAiStore;
}
