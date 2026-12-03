import { serviceClient } from "@/lib/supabase";

/**
 * Переписка в боте студии по CallHelper — только владельцу.
 *
 * Владелец, 03.12.2026: «Сообщения и обращения в бота по callhelper идут
 * только мне, их могу видеть только я». CallHelper пока раздел одного
 * владельца (`roles: ADMIN_ONLY`), лист ожидания и регистрации — тоже ему
 * одному; а разговор колл-центра в боте шёл «📩 Обращением в бота» и
 * руководителю, лид — в общую очередь менеджерам.
 *
 * Чат — CallHelper, если человек пришёл в бота по регистрации или по
 * восстановлению пароля кабинета (`/start ch…`, `/start chp…`), брал пробный
 * (`callhelper_trials.tg_id`) или сам написал о продукте (`mentionsCallhelper`).
 * Отметка — `stats_snapshots` «callhelper-chat:<чат>»: сессия бота выкатку не
 * переживает, а разговор продолжается.
 */

const MARK = "callhelper-chat:";

/** Слова о самом продукте. «Колл-центр» без продукта — не он: бывает заказ сайта колл-центру. */
const WORDS = /call\s*-?\s*helper|ко[лл]{1,2}\s*-?\s*хелпер|суфл[её]р|подсказк\S*\s+(для\s+)?оператор/i;

export function mentionsCallhelper(text: string | null | undefined): boolean {
  return WORDS.test(text ?? "");
}

export async function markCallhelperChat(chat: number, now: Date = new Date()): Promise<void> {
  const db = serviceClient();
  if (!db || !Number.isFinite(chat) || chat === 0) return;
  await db.from("stats_snapshots").upsert({ key: `${MARK}${chat}`, payload: { chat }, computed_at: now.toISOString() }, { onConflict: "key" });
}

/**
 * CallHelper ли этот чат. `texts` — слова клиента (текущее и прошлые): нашлось
 * слово о продукте — чат отмечается. База не ответила — «нет», как раньше.
 */
export async function isCallhelperChat(chat: number, texts: readonly (string | null | undefined)[] = []): Promise<boolean> {
  if (texts.some(mentionsCallhelper)) {
    await markCallhelperChat(chat).catch(() => undefined);
    return true;
  }
  const db = serviceClient();
  if (!db || !Number.isFinite(chat) || chat === 0) return false;
  const [mark, trial] = await Promise.all([
    db.from("stats_snapshots").select("key").eq("key", `${MARK}${chat}`).maybeSingle(),
    db.from("callhelper_trials").select("id").eq("tg_id", chat).limit(1),
  ]);
  return Boolean(mark.data) || Boolean(trial.data?.length);
}

/** Какие из чатов — CallHelper (по отметке и пробному), одним заходом. */
export async function callhelperChats(chats: readonly number[]): Promise<Set<number>> {
  const out = new Set<number>();
  const list = [...new Set(chats.filter((c) => Number.isFinite(c) && c !== 0))];
  const db = serviceClient();
  if (!db || !list.length) return out;
  for (let i = 0; i < list.length; i += 200) {
    const part = list.slice(i, i + 200);
    const [marks, trials] = await Promise.all([
      db.from("stats_snapshots").select("key").in("key", part.map((c) => `${MARK}${c}`)),
      db.from("callhelper_trials").select("tg_id").in("tg_id", part),
    ]);
    for (const m of marks.data ?? []) out.add(Number(String(m.key).slice(MARK.length)));
    for (const t of trials.data ?? []) out.add(Number(t.tg_id));
  }
  return out;
}

/** Владелец: id и чаты активных с ролью «admin» и Telegram. */
export type Owner = { id: string; chat: number; handle: string };

export async function owners(): Promise<Owner[]> {
  const db = serviceClient();
  if (!db) return [];
  const { data } = await db.from("staff").select("id, telegram_user_id, username, display_name").eq("is_active", true).eq("role", "admin");
  return (data ?? [])
    .map((s) => ({ id: String(s.id), chat: Number(s.telegram_user_id), handle: s.username ? `@${String(s.username)}` : String(s.display_name ?? "") }))
    .filter((s) => Number.isFinite(s.chat) && s.chat !== 0);
}

/** Лид CallHelper — за владельцем: менеджер его не видит и в очереди его нет. */
export async function assignToOwner(leadId: string, owner: Owner, now: Date = new Date()): Promise<void> {
  const db = serviceClient();
  if (!db) return;
  await db
    .from("leads")
    .update({ assigned_staff_id: owner.id, assigned_to: owner.handle, assigned_at: now.toISOString(), status: "taken" })
    .eq("id", leadId)
    .is("assigned_staff_id", null);
}

/** Шапка карточки лида CallHelper — владельцу мимо очереди. */
export const CALLHELPER_LEAD_HEADING = "📞 CallHelper — только вам, мимо очереди";
