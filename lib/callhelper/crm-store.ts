import { safePost } from "@/lib/audit/fetch";
import { BlockedAddress, resolveSafely } from "@/lib/audit/guard";
import { CRM_RETRY_MS, CRM_TIMEOUT_MS, crmModeOf, crmRequest, crmRetryable, newCrmSecret, type CrmEvent, type CrmLast, type CrmMode } from "@/lib/callhelper/crm";
import { serviceClient } from "@/lib/supabase";

/**
 * База и отправка для «Итоги звонков в CRM» (lib/callhelper/crm.ts).
 * Адрес чужой: только `safePost` (lib/audit/fetch.ts) — проверка адреса,
 * подключение к проверенному IP, без редиректов, 5 секунд. Секрет подписи
 * наружу не отдаётся, кроме одного раза при сохранении адреса. В журнал
 * сервера — только код ответа, без адреса и тела.
 */

type Row = { crm_url: string | null; crm_secret: string | null; crm_last: CrmLast | null };

async function row(orgId: string): Promise<Row | null> {
  const db = serviceClient();
  if (!db) return null;
  const { data, error } = await db.from("callhelper_orgs").select("crm_url, crm_secret, crm_last").eq("id", orgId).maybeSingle();
  if (error || !data) return null;
  return data as Row;
}

export async function crmSettings(orgId: string): Promise<{ url: string | null; mode: CrmMode | null; last: CrmLast | null }> {
  const r = await row(orgId);
  return { url: r?.crm_url ?? null, mode: r?.crm_url ? crmModeOf(r.crm_url) : null, last: r?.crm_last ?? null };
}

/** Сохранить адрес (или убрать: `null`). Новый адрес — новый секрет, показывается один раз. */
export async function saveCrm(orgId: string, url: string | null): Promise<{ secret: string | null } | "blocked" | "failed"> {
  const db = serviceClient();
  if (!db) return "failed";
  if (url) {
    try {
      await resolveSafely(new URL(url));
    } catch {
      return "blocked";
    }
  }
  const secret = url ? newCrmSecret() : null;
  const { error } = await db.from("callhelper_orgs").update({ crm_url: url, crm_secret: secret, crm_last: null }).eq("id", orgId);
  return error ? "failed" : { secret };
}

async function post(url: string, secret: string, event: CrmEvent): Promise<CrmLast> {
  const at = new Date().toISOString();
  const test = event.event === "call.test" ? { test: true } : {};
  const req = crmRequest(url, secret, event);
  if (req === "no_entity") return { at, status: null, ok: false, error: "no_entity", ...test };
  try {
    const res = await safePost(req.url, req.body, { headers: req.headers, timeoutMs: CRM_TIMEOUT_MS });
    return { at, status: res.status, ok: res.status >= 200 && res.status < 300, ...test };
  } catch (e) {
    const error = e instanceof BlockedAddress ? "blocked" : (e as Error)?.message === "timeout" ? "timeout" : "network";
    return { at, status: null, ok: false, error, ...test };
  }
}

async function remember(orgId: string, last: CrmLast): Promise<void> {
  const db = serviceClient();
  if (!db) return;
  await db.from("callhelper_orgs").update({ crm_last: last }).eq("id", orgId);
}

/**
 * Отправить событие на адрес кабинета. Адреса нет — ничего. Неудача сети
 * или 5xx — один повтор через `CRM_RETRY_MS` (пробное событие не повторяется).
 */
export async function sendCrm(orgId: string, event: CrmEvent): Promise<CrmLast | null> {
  const r = await row(orgId);
  if (!r?.crm_url || !r.crm_secret) return null;
  const url = r.crm_url;
  const secret = r.crm_secret;
  const last = await post(url, secret, event);
  await remember(orgId, last);
  if (!last.ok) console.error("callhelper: итог в CRM не принят", last.status ?? last.error);
  if (crmRetryable(last) && event.event !== "call.test") {
    setTimeout(() => {
      void (async () => {
        // Адрес за это время убрали или сменили: старому не шлём.
        const now = await row(orgId);
        if (now?.crm_url !== url || now.crm_secret !== secret) return;
        const again = await post(url, secret, event);
        await remember(orgId, again);
      })().catch(() => undefined);
    }, CRM_RETRY_MS).unref?.();
  }
  return last;
}
