import { bearerOf, verifyGithubOidc } from "@/lib/admin/github-oidc";
import { readAppSecret } from "@/lib/secrets";
import { SY_OIDC } from "@/lib/syanie/relay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Вид отпечатка пароля админки «Сияния Севера» (scrypt, `hashPass` в их crypt.mjs). */
const SY_SUPPORT_HASH = /^s1:[A-Za-z0-9+/=]{8,}:[A-Za-z0-9+/=]{8,}$/;

/**
 * Вход техподдержки DevUz в админку «Сияния Севера» (владелец, 15.12.2026: на
 * «за месяц в админку клиники никто не вошёл, 52 заявки не открыты» —
 * «Делаем значит как ты сказал»). Отдаёт только отпечаток пароля из хранилища
 * (app.SYANIE_SUPPORT_HASH) и только задаче «Сайт Сияние Севера: сервер
 * клиники» с main — по пропуску GitHub. Пароль — рядом (app.SYANIE_SUPPORT_PASS).
 */
export async function POST(request: Request) {
  const oidc = bearerOf(request.headers.get("authorization"));
  if (!oidc) return Response.json({ ok: false, why: "forbidden" }, { status: 403 });
  const check = await verifyGithubOidc(oidc, SY_OIDC);
  if (!check.ok) {
    console.error("syanie-support: пропуск GitHub не принят", check.why);
    return Response.json({ ok: false, why: "forbidden" }, { status: 403 });
  }
  const { value } = await readAppSecret("SYANIE_SUPPORT_HASH");
  if (!value || !SY_SUPPORT_HASH.test(value)) return Response.json({ ok: false, why: "no_hash" }, { status: 503 });
  return Response.json({ ok: true, hash: value });
}
