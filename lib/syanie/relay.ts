import { createHmac } from "node:crypto";

import type { OidcExpect } from "@/lib/admin/github-oidc";

/**
 * Telegram для сайта «Сияние Севера» — через наш сервер.
 *
 * Сайт стоит на сервере клиники в России, и оттуда api.telegram.org не
 * отвечает (проверка 15.12.2026: тайм-аут и с сервера, и из контейнера).
 * Поэтому бот клиники говорит с Telegram через devuz.studio: сервер клиники
 * шлёт сюда запрос Bot API со своим пропуском, мы отправляем его в Telegram
 * и возвращаем ответ как есть. Обновления бота Telegram шлёт на наш адрес, а
 * мы пересылаем их на сайт клиники — на один заранее известный адрес.
 *
 * Пропуск сервера клиники выводится из ключа сервиса (как у CZECHFARM):
 * хранить его негде и незачем, выкатка получает его по пропуску GitHub
 * задачи «Сайт Сияние Севера: сервер клиники» с main.
 */

export const SY_OIDC: OidcExpect = {
  audience: "devuz-syanie",
  repositoryId: "1341825659",
  workflowRef: "egeg23/DevUZ-perfect-/.github/workflows/syanie-app.yml@refs/heads/main",
};

/** Куда пересылаем обновления бота: только сайт клиники, адрес не из запроса. */
export const SY_HOOK_TARGET = "https://siyaniye-severa.com/api/tg/hook";
/** Наш адрес, который бот клиники отдаёт Telegram вместо своего. */
export const SY_RELAY_HOOK = "https://devuz.studio/api/syanie/tg/hook";

/** Что сайт клиники делает с ботом (lib/tg.mjs): больше ничего не пропускаем. */
export const SY_TG_METHODS = ["getMe", "setWebhook", "deleteWebhook", "sendMessage", "getWebhookInfo"] as const;
export type SyTgMethod = (typeof SY_TG_METHODS)[number];

export const SY_RELAY_MAX_BYTES = 64 * 1024;
export const SY_HOOK_MAX_BYTES = 512 * 1024;

export function syRelayToken(base = process.env.SUPABASE_SERVICE_ROLE_KEY): string | null {
  return base ? createHmac("sha256", "devuz:syanie-tg-relay").update(base).digest("base64url") : null;
}

export type SyRelayRequest = { token: string; method: SyTgMethod; body: Record<string, unknown> };

/** Запрос сервера клиники — в рабочий вид или причина отказа. */
export function syRelayRequestOf(raw: unknown): SyRelayRequest | string {
  const b = (raw ?? {}) as { token?: unknown; method?: unknown; body?: unknown };
  const token = typeof b.token === "string" ? b.token.trim() : "";
  if (!/^\d{5,15}:[\w-]{30,60}$/.test(token)) return "token";
  const method = SY_TG_METHODS.find((m) => m === b.method);
  if (!method) return "method";
  const body = b.body && typeof b.body === "object" && !Array.isArray(b.body) ? (b.body as Record<string, unknown>) : {};
  /* Вебхук — только на наш адрес: иначе пересылка годилась бы для чужих ботов. */
  if (method === "setWebhook" && body.url !== SY_RELAY_HOOK) return "hook";
  return { token, method, body };
}

/** Секрет вебхука, который Telegram кладёт в заголовок: сайт клиники сверяет его сам. */
export function hookSecretOk(secret: string | null): boolean {
  return typeof secret === "string" && /^[\w-]{16,256}$/.test(secret);
}
