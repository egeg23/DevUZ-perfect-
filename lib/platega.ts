import { directDispatcher } from "@/lib/egress.mjs";
import { appSecret } from "@/lib/secrets";
import { serviceClient } from "@/lib/supabase";

/**
 * Platega для продуктов, которые выставляют счёт сами (CallHelper). Ключи —
 * те же, что у Claudery и AI-юриста (`app.PLATEGA_MERCHANT_ID`,
 * `app.PLATEGA_API_KEY`). Claudery пока ходит своей копией этого вызова
 * (lib/claudery/store.ts): правила те же.
 *
 * Platega — российский шлюз: сюда напрямую, прокси — только если прямая
 * дорога оборвалась (через зарубежный адрес счёт не выставлялся, владелец,
 * 18.11.2026). Текст ошибки Platega в журнал не идёт: в нём бывают данные
 * платежа; последний отказ — только код ответа в `stats_snapshots`.
 */
export const PLATEGA_URL = "https://app.platega.io";
/** СБП — так платят у AI-юриста и в Claudery. */
export const PLATEGA_SBP = 2;
/** Криптовалюта. Магазину её включает менеджер Platega; не включена — счёт не выставится. */
export const PLATEGA_CRYPTO = 13;

async function keys(): Promise<{ id: string; key: string } | null> {
  const [id, key] = await Promise.all([appSecret("PLATEGA_MERCHANT_ID"), appSecret("PLATEGA_API_KEY")]);
  return id && key ? { id, key } : null;
}

async function send(url: string, init: RequestInit): Promise<Response> {
  const direct = directDispatcher();
  if (!direct) return fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
  try {
    return await fetch(url, { ...init, dispatcher: direct, signal: AbortSignal.timeout(20_000) } as RequestInit);
  } catch {
    return fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
  }
}

/**
 * Запрос к Platega. `tag` — чей вызов: в журнал и в ключ последнего отказа
 * (`<tag>-platega-last`). Нет ключей, отказ или обрыв — null.
 */
export async function plategaCall(tag: string, path: string, init: RequestInit = {}): Promise<Record<string, unknown> | null> {
  const k = await keys();
  if (!k) return null;
  const what = path.split("/")[1];
  const failed = async (status: number | string) => {
    const db = serviceClient();
    if (!db) return;
    await db
      .from("stats_snapshots")
      .upsert({ key: `${tag}-platega-last`, payload: { what, method: init.method ?? "GET", status, at: new Date().toISOString() }, computed_at: new Date().toISOString() }, { onConflict: "key" })
      .then(() => undefined, () => undefined);
  };
  try {
    const res = await send(`${PLATEGA_URL}${path}`, {
      ...init,
      headers: { "X-MerchantId": k.id, "X-Secret": k.key, "content-type": "application/json", accept: "application/json" },
    });
    if (!res.ok) {
      console.error(`${tag}: Platega ${what} ответила ${res.status}`);
      await failed(res.status);
      return null;
    }
    return (await res.json().catch(() => null)) as Record<string, unknown> | null;
  } catch (error) {
    console.error(`${tag}: Platega не ответила —`, error instanceof Error ? error.name : "error");
    await failed(error instanceof Error ? error.name : "error");
    return null;
  }
}
