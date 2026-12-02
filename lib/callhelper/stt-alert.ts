import { messageWindow } from "@/lib/admin/tasks";
import { esc, sendMessage } from "@/lib/qualify/telegram";
import { serviceClient } from "@/lib/supabase";

/**
 * Яндекс отказал в распознавании по счёту или ключу — строка владельцу.
 *
 * Владелец, 02.12.2026, на «предупреждения о низком балансе у нас нет, могу
 * добавить: при первом отказе Яндекса из-за оплаты бот сразу пишет вам» —
 * «Делай». Кончились деньги в Яндекс Облаке — подсказки встают у всех
 * клиентов разом, а узнать об этом было неоткуда.
 *
 * Отказ «по счёту или ключу» — ответ самого Яндекса: HTTP 401, 402, 403, 429
 * или gRPC UNAUTHENTICATED (16), PERMISSION_DENIED (7), RESOURCE_EXHAUSTED (8).
 * Обрыв сети, таймаут и «closed» сюда не идут: это не про деньги.
 * Только владельцу (роль admin), с 08:00 до 21:00 по Ташкенту, не чаще раза
 * в ALERT_GAP_MS; ночной отказ не отмечается «сказано» — утром, если Яндекс
 * всё ещё отказывает, строка уйдёт.
 */

export const STT_ALERT_KEY = "callhelper-stt-alert";
export const ALERT_GAP_MS = 6 * 60 * 60 * 1000;

const HTTP_REFUSED = new Set([401, 402, 403, 429]);
const GRPC_REFUSED = new Set([7, 8, 16]);

/** Отказ Яндекса по счёту, ключу или квоте: «http 402», «grpc 7: …». Иначе null. */
export function sttRefusal(detail: string): string | null {
  const m = /^(http|grpc)\s+(\d{1,3})\b/i.exec(detail.trim());
  if (!m) return null;
  const code = Number(m[2]);
  const refused = m[1].toLowerCase() === "http" ? HTTP_REFUSED.has(code) : GRPC_REFUSED.has(code);
  return refused ? `${m[1].toLowerCase()} ${code}` : null;
}

export function sttAlertText(code: string, detail: string): string {
  return [
    "⚠️ CallHelper: сервис распознавания речи отказал",
    `Ответ Яндекса: ${esc(code)}${detail && detail !== code ? ` (${esc(detail.slice(0, 160))})` : ""}`,
    "Чаще всего это кончились деньги на счету Яндекс Облака, отключён ключ или исчерпана квота. Пока так, подсказки не работают у всех клиентов.",
    "Проверьте: консоль Яндекс Облака → «Биллинг» (остаток и способ оплаты), потом ключ в разделе CallHelper панели.",
  ].join("\n");
}

let toldAt = 0;
let busy = false;

/** Зовётся при каждом отказе распознавания; сама решает, писать ли владельцу. Ошибок наружу не бросает. */
export async function alertSttRefusal(detail: string, now: Date = new Date()): Promise<void> {
  const code = sttRefusal(detail);
  if (!code || busy) return;
  if (now.getTime() - toldAt < ALERT_GAP_MS) return;
  if (!messageWindow(now)) return;
  busy = true;
  try {
    const db = serviceClient();
    if (!db) return;
    // Память процесса выкатку не переживает: сверяемся с базой.
    const { data: last } = await db.from("stats_snapshots").select("payload").eq("key", STT_ALERT_KEY).maybeSingle();
    const lastAt = Date.parse(String((last?.payload as { at?: string } | null)?.at ?? ""));
    if (Number.isFinite(lastAt) && now.getTime() - lastAt < ALERT_GAP_MS) {
      toldAt = lastAt;
      return;
    }
    toldAt = now.getTime();
    await db
      .from("stats_snapshots")
      .upsert({ key: STT_ALERT_KEY, payload: { at: now.toISOString(), code }, computed_at: now.toISOString() }, { onConflict: "key" });
    const { data } = await db.from("staff").select("telegram_user_id").eq("is_active", true).eq("role", "admin");
    for (const s of data ?? []) {
      const chat = Number(s.telegram_user_id);
      if (chat) await sendMessage(chat, sttAlertText(code, detail));
    }
  } catch (error) {
    console.error("callhelper: строка об отказе распознавания не ушла —", error instanceof Error ? error.message : error);
  } finally {
    busy = false;
  }
}
