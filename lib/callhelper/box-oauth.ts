import { open, seal } from "@/lib/ads/crypto";
import { verifyLinkState } from "@/lib/callhelper/rec-storage-store";

export const BOX_OAUTH = {
  state: "ch_box_state",
  callback: "/api/callhelper/storage/google/callback",
  ticket: "ch_box_google_return",
  finish: "/admin/callhelper/box-google",
  seconds: 90,
} as const;

type Ticket = { purpose: string; staffId: string; code: string; issued: number };

/** Возврат Google приходит на /api, а сессия владельца доступна только на /admin.
 * Передаём одноразовый код зашифрованным в короткой HttpOnly cookie без второго URL с кодом. */
export function boxTicket(key: Buffer, params: URLSearchParams, cookie: string | undefined, now = Date.now()) {
  const raw = params.get("state");
  const code = params.get("code");
  if (!raw || cookie !== raw || !code || code.length > 2048 || params.has("error")) return null;
  const state = verifyLinkState(raw, key, now);
  if (state?.kind !== "box") return null;
  return seal({ purpose: BOX_OAUTH.finish, staffId: state.staffId, code, issued: now }, key);
}

export function ownerCode(key: Buffer, ticket: string | undefined, staff: { role: string; id: string } | null, now = Date.now()) {
  if (!staff || staff.role !== "admin" || !ticket) return null;
  const data = open<Ticket>(ticket, key);
  if (data?.purpose !== BOX_OAUTH.finish || data.staffId !== staff.id || !Number.isSafeInteger(data.issued)) return null;
  if (data.issued > now || now - data.issued >= BOX_OAUTH.seconds * 1000) return null;
  return typeof data.code === "string" && data.code ? data.code : null;
}
