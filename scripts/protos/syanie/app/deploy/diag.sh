#!/usr/bin/env bash
# Проверка заявок сайта «Сияние Севера» на сервере клиники — только чтение.
# Запускает задача «Сияние Севера: проверка заявок» (syanie-diag.yml) по SSH.
# Отчёт — в stdout: задача не печатает его в журнал (он открытый), а кладёт
# в нашу базу (stats_snapshots «syanie-diag:<время>») через наш сервер.
# Телефонов и имён пациентов в отчёте нет: только числа, даты и ошибки.
set -uo pipefail
unset HTTPS_PROXY HTTP_PROXY ALL_PROXY https_proxy http_proxy all_proxy
if [ "$(id -u)" -eq 0 ]; then DK=docker; elif sudo -n true 2>/dev/null; then DK="sudo -n docker"; else DK=docker; fi
say() { printf '%s\n' "$*"; }
mask() { sed -E 's/\+?[0-9][0-9 ()-]{8,}[0-9]/<номер>/g'; }

say "════ Сервер ════"
say "время: $(date '+%d.%m.%Y %H:%M %Z') · аптайм: $(uptime -p 2>/dev/null)"
say "диск /: свободно $(df -Pm / | awk 'NR==2{print $4}') МБ · память: $(free -m | awk '/Mem:/{print $7" из "$2" МБ доступно"}')"
say "OOM за 7 дней: $( (journalctl -k --since '7 days ago' 2>/dev/null || dmesg 2>/dev/null) | grep -ci 'out of memory\|oom-kill')"

say "════ Контейнеры ════"
$DK ps -a --format '{{.Names}} · {{.Status}} · {{.Image}}' 2>&1 | grep -i syanie | sed 's#ghcr.io/[^ ]*/##'
for c in syanie-app syanie-caddy; do
  $DK inspect "$c" >/dev/null 2>&1 || continue
  say "$c: перезапусков $($DK inspect -f '{{.RestartCount}}' "$c") · запущен $($DK inspect -f '{{.State.StartedAt}}' "$c") · health $($DK inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{end}}' "$c")"
done
say "nginx на сервере: $(systemctl is-active nginx 2>/dev/null || echo нет)"

say "════ Дорога наружу (с самого сервера) ════"
for u in https://api.telegram.org https://www.amocrm.ru https://api.wazzup24.com https://siyaniye-severa.com/api/health; do
  say "$u → $(curl -s -o /dev/null -w '%{http_code} за %{time_total}с' --max-time 12 "$u" 2>&1 || echo 'нет связи')"
done
say "из контейнера → api.telegram.org: $($DK exec syanie-app node -e 'fetch("https://api.telegram.org",{signal:AbortSignal.timeout(12000)}).then(r=>console.log(r.status),e=>console.log("ошибка: "+(e.cause&&e.cause.code||e.message)))' 2>&1 | tail -1)"

say "════ База: заявки и подключения ════"
$DK exec -i syanie-app node --input-type=module - <<'JS' 2>&1 | mask
import { DatabaseSync } from "node:sqlite";
import { sealer } from "file:///app/lib/crypt.mjs";
const db = new DatabaseSync("/data/syanie.db", { readOnly: true });
const all = (q, ...a) => db.prepare(q).all(...a), get = (q, ...a) => db.prepare(q).get(...a);
/* Даты — «14.12 21:41»: с точками, чтобы маска телефонов их не трогала. */
const iso = (t) => new Date(t + 7 * 36e5).toISOString();
const day = (t) => { const s = iso(t); return s.slice(8, 10) + "." + s.slice(5, 7); };
const tm = (t) => { if (!t) return "—"; const s = iso(t); return s.slice(8, 10) + "." + s.slice(5, 7) + "." + s.slice(2, 4) + " " + s.slice(11, 16) + " Томск"; };
const now = Date.now();
const last = get("select max(at) at, count(*) n from leads");
console.log(`заявок всего: ${last.n} · последняя: ${tm(last.at)}`);
const by = {};
for (const r of all("select at, src, amo_id, amo_err from leads where at > ? order by at", now - 30 * 864e5)) {
  const d = day(r.at); by[d] ||= { n: 0, src: {}, amo: 0, err: 0 };
  by[d].n++; by[d].src[r.src] = (by[d].src[r.src] || 0) + 1; if (r.amo_id) by[d].amo++; if (r.amo_err) by[d].err++;
}
console.log("по дням (30 дней): день — заявок (откуда) · в amoCRM · ошибок amoCRM");
for (const [d, v] of Object.entries(by)) console.log(`  ${d} — ${v.n} (${Object.entries(v.src).map(([k, n]) => k + " " + n).join(", ")}) · amo ${v.amo} · ошибок ${v.err}`);
for (const r of all("select amo_err, count(*) n, max(at) at from leads where amo_err <> '' and at > ? group by amo_err order by n desc limit 5", now - 60 * 864e5))
  console.log(`ошибка amoCRM ×${r.n}, последняя ${tm(r.at)}: ${r.amo_err.slice(0, 160)}`);
const S = Object.fromEntries(all("select k, v from settings").map((r) => [r.k, r.v]));
const box = sealer(process.env.APP_SECRET || "");
const open = (k) => { try { return S[k] ? box.open(S[k]) : ""; } catch (e) { return "!" + e.message; } };
console.log(`amoCRM: домен ${S["amo.domain"] || "—"} · ключ ${S["amo.token"] ? "задан" : "нет"} · сам слать заявки ${S["amo.auto"] === "1" ? "да" : "нет"} · воронка ${S["amo.pipeline"] || "—"}`);
console.log(`Telegram-бот: @${S["tg.bot"] || "—"} · токен ${S["tg.token"] ? "задан" : "нет"} · сотрудников привязано ${get("select count(*) n from tg_staff").n}`);
console.log(`Wazzup: ${S["wz.key"] ? "подключён" : "нет"}`);
try {
  const n = all("select lead_id, conv_id from notices order by rowid desc limit 400");
  const lastLead = n.find((x) => x.lead_id)?.lead_id;
  console.log(`уведомлений в Telegram записано: ${get("select count(*) n from notices").n} · последняя заявка с уведомлением: №${lastLead || "—"} · последняя заявка в базе: №${get("select max(id) id from leads").id}`);
} catch (e) { console.log("notices: " + e.message); }
const tok = open("tg.token");
if (tok && !tok.startsWith("!")) {
  const call = async (m) => { try { const r = await fetch(`https://api.telegram.org/bot${tok}/${m}`, { signal: AbortSignal.timeout(15000) }); const j = await r.json(); return j.ok ? j.result : { err: r.status + " " + j.description }; } catch (e) { return { err: e.cause?.code || e.message }; } };
  const me = await call("getMe"); console.log("getMe: " + (me.err ? "ошибка " + me.err : "@" + me.username));
  const wh = await call("getWebhookInfo");
  if (wh.err) console.log("getWebhookInfo: ошибка " + wh.err);
  else console.log(`вебхук: ${wh.url ? wh.url.replace(/\/api\/tg\/hook.*/, "/api/tg/hook") : "НЕ ЗАДАН"} · ждут ${wh.pending_update_count} · последняя ошибка: ${wh.last_error_message ? wh.last_error_message + " " + tm(wh.last_error_date * 1000) : "нет"}`);
} else if (tok) console.log("токен бота не расшифровывается: " + tok);
const tok2 = open("amo.token");
if (tok2 && S["amo.domain"] && !tok2.startsWith("!")) {
  try { const r = await fetch(`https://${S["amo.domain"]}/api/v4/account`, { headers: { Authorization: "Bearer " + tok2 }, signal: AbortSignal.timeout(15000) }); console.log("amoCRM /account: " + r.status); }
  catch (e) { console.log("amoCRM /account: " + (e.cause?.code || e.message)); }
}
console.log("подключения и входы в журнале админки:");
for (const r of all("select at, who, t from log where t like '%Telegram%' or t like '%amoCRM%' or t like '%Wazzup%' or t like '%одключ%' or t like '%сотрудник%' or t like '%Вход%' order by id desc limit 15")) console.log(`  ${tm(r.at)} ${r.who}: ${r.t.slice(0, 120)}`);
const st = all("select status, count(*) n from leads group by status"); console.log("статусы заявок: " + st.map((r) => r.status + " " + r.n).join(", "));
const lastSeen = get("select max(last_at) at, count(*) n from sessions"); console.log(`входы в админку: сессий ${lastSeen.n}, последняя активность ${tm(lastSeen.at)}`);
const f = get("select min(at) at, count(*) n from log"); console.log(`журнал админки: записей ${f.n}, первая ${tm(f.at)} · пользователей ${get("select count(*) n from users").n} · первая заявка ${tm(get("select min(at) at from leads").at)}`);
console.log("первые 10 записей журнала:"); for (const r of all("select at, who, t from log order by id limit 10")) console.log(`  ${tm(r.at)} ${r.who}: ${r.t.slice(0, 120)}`);
console.log("журнал админки (последние 15):");
for (const r of all("select at, who, t from log order by id desc limit 15")) console.log(`  ${tm(r.at)} ${r.who}: ${r.t.slice(0, 120)}`);
const ch = all("select channel, count(*) n, max(last_at) at from convs group by channel");
console.log("переписки: " + ch.map((r) => `${r.channel} ${r.n} (последняя ${tm(r.at)})`).join(" · "));
JS

say "════ Где лежат базы ════"
$DK inspect -f '{{range .Mounts}}{{.Type}} {{.Source}} → {{.Destination}}{{"\n"}}{{end}}' syanie-app 2>&1
$DK volume ls --format '{{.Name}}' 2>&1 | head -20
${DK%docker} find / -xdev \( -name 'syanie.db*' -o -name '*.db' -path '*syan*' \) -printf '%Td.%Tm.%Ty %TH:%TM · %k КБ · %p\n' 2>/dev/null | head -30
ls -la /opt/syanie /opt/syanie/data 2>&1 | head -40
ls -la /opt/syanie/data/*.bak* /opt/syanie/*.bak* /root/*syan* 2>/dev/null | head

say "════ Журнал сайта за 7 дней (ошибки) ════"
L="$($DK logs --since 168h syanie-app 2>&1)"
say "строк: $(printf '%s\n' "$L" | wc -l) · с ошибкой: $(printf '%s\n' "$L" | grep -ci 'error\|ошибк\|fail')"
printf '%s\n' "$L" | grep -i 'error\|ошибк\|fail\|tg \|amo\|wazzup' | tail -25 | cut -c1-220 | mask
say "════ Caddy за 7 дней ════"
$DK logs --since 168h syanie-caddy 2>&1 | grep -v '"level":"info"' | tail -10 | cut -c1-220 | mask
