import { record } from "@/lib/admin/audit";
import { orderOwners } from "@/lib/admin/mockup-order-store";
import { offerReaders } from "@/lib/admin/mockup-offer-bot";
import { LATE_MS, openFrom, autoCloseAt, closeDue, closedDigest, closedText, CODE_CALLBACK } from "@/lib/proto/auto-close";
import { firstSends, inputOf, type FirstSend, type ProtoRow } from "@/lib/proto/auto-close-read";
import { esc, sendMessage, sendWithRows } from "@/lib/qualify/telegram";
import { serviceClient } from "@/lib/supabase";

/**
 * Макет закрывается по сроку (lib/proto/auto-close.ts). Из
 * свипа раз в пять минут, без модели.
 *
 * Закрытие — условное (closed_at is null): второй проход свипа тот же
 * макет второй раз не закроет и строку второй раз не пришлёт.
 */

/**
 * Кому сказать, что макет закрылся: ответственный, назначенный в «Макетах»,
 * потом хозяин лида, потом автор касания (тот же порядок, что mockupOwner в
 * lib/admin/mockups.ts). Не знаем — null.
 */
async function senderChat(sent: FirstSend | undefined, protoProspect: string | null, owner: string | null = null): Promise<number | null> {
  const db = serviceClient();
  if (!db) return null;
  let staffId: string | null = owner;
  if (!staffId && sent?.lead_id) {
    const { data } = await db.from("leads").select("assigned_staff_id").eq("id", sent.lead_id).maybeSingle();
    staffId = (data?.assigned_staff_id as string | null) ?? null;
  }
  const prospect = sent?.prospect_id ?? protoProspect;
  if (!staffId && prospect) {
    const { data } = await db.from("prospects").select("touched_by").eq("id", prospect).maybeSingle();
    staffId = (data?.touched_by as string | null) ?? null;
  }
  if (!staffId) return null;
  const { data: s } = await db.from("staff").select("telegram_user_id, is_active").eq("id", staffId).maybeSingle();
  const chat = Number(s?.telegram_user_id);
  return s?.is_active && Number.isFinite(chat) && chat !== 0 ? chat : null;
}

export type AutoCloseRun = { closed: number; told: number };

export async function runProtoAutoClose(now: Date = new Date()): Promise<AutoCloseRun> {
  const run: AutoCloseRun = { closed: 0, told: 0 };
  const db = serviceClient();
  if (!db) return run;
  const { data, error } = await db
    .from("protos")
    .select("id, name, prospect_id, auto, closed_at, opened_at, created_at, owner_staff_id, lock:facts->>lock, lockAt:facts->>lockAt, open:facts->>open, openHours:facts->openHours")
    .neq("status", "draft")
    .is("closed_at", null)
    .or("auto.is.null,auto.eq.false")
    .limit(1000);
  if (error) {
    console.error("макеты, срок доступа: не прочитал прототипы", error.message);
    return run;
  }
  const rows = (data ?? []) as ProtoRow[];
  if (!rows.length) return run;
  const sends = await firstSends(rows.map((p) => `p:${p.id}`));

  const late: string[] = [];
  for (const p of rows) {
    const sent = sends.get(`p:${p.id}`);
    const input = inputOf(p, sent);
    if (!closeDue(input, now)) continue;
    const { data: claimed } = await db
      .from("protos")
      .update({ closed_at: now.toISOString(), auto_closed_at: now.toISOString() })
      .eq("id", p.id)
      .is("closed_at", null)
      .select("id");
    if (!claimed?.length) continue;
    run.closed += 1;
    await record("mockup.auto_closed", {
      actorStaffId: null,
      targetType: "proto",
      targetId: p.id,
      meta: { name: p.name, from: openFrom(input).by, hours: input.openHours },
      ip: null,
    }).catch(() => {});

    // Старый хвост (первый проход правила) — одной сводкой ниже.
    const due = autoCloseAt(input) ?? now.getTime();
    if (now.getTime() - due > LATE_MS) {
      late.push(esc(p.name));
      continue;
    }
    const rowsBtn = [[{ text: "🔑 Сгенерировать пароль", callback_data: `${CODE_CALLBACK}:${p.id}` }]];
    // Ответственный — тем же порядком, что в «Макетах»: назначенный руками,
    // потом заказавший макет задачей, потом хозяин лида и автор касания.
    const ordered = p.owner_staff_id ? null : ((await orderOwners([`p:${p.id}`])).get(`p:${p.id}`) ?? null);
    const chat = await senderChat(sent, p.prospect_id, p.owner_staff_id ?? ordered);
    const chats = chat ? [chat] : (await offerReaders()).map((r) => r.chat);
    for (const c of chats) await sendWithRows(c, closedText(esc(p.name), input.openHours), rowsBtn);
    run.told += chats.length;
  }

  const digest = closedDigest(late);
  if (digest) for (const reader of await offerReaders()) await sendMessage(reader.chat, digest);
  return run;
}
