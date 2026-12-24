/* Обслуживание сайта (допсоглашение № 1 о поддержке, 24.12.2026): раз в день
   резервная копия базы и загруженных файлов, раз в 5 минут — жив ли бот, и доходят ли
   обращения в CRM. Итог словами «ok / error» отдаёт /api/health, по нему сайт
   DevUz раз в 5 минут решает, писать ли своему владельцу. Наружу — ни ключей, ни
   текстов ошибок, ни чисел.

   Копия — /data/backups/<день>: czechfarm.db (VACUUM INTO, проверена открытием и
   integrity_check) и папки uploads, ir. Файлы кладутся жёсткими ссылками: имя
   файла — отпечаток содержимого, на месте он не переписывается, поэтому копия
   места не занимает и переживает удаление файла в панели. Диск тот же: от потери
   самого сервера спасает только вторая копия у компании (README, «Копии»). */
import { copyFileSync, existsSync, linkSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, statfsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";

export const KEEP_DAYS = 14;
export const BACKUP_HOUR = 3;
/* Столько неудач подряд — беда: одна оборванная связь с Telegram ею не считается. */
export const BOT_MISSES = 3;
const LOW_DISK = 1024 ** 3, DAY = /^\d{4}-\d\d-\d\d$/, H5 = 5 * 36e5;
/* День и час — по Ташкенту. */
export const dayOf = (ms) => new Date(ms + H5).toISOString().slice(0, 10);
const hourOf = (ms) => new Date(ms + H5).getUTCHours();

function mirror(from, to) {
  if (!existsSync(from)) return;
  mkdirSync(to, { recursive: true });
  for (const f of readdirSync(from, { withFileTypes: true })) {
    if (!f.isFile()) continue;
    try { linkSync(join(from, f.name), join(to, f.name)); }
    catch { copyFileSync(join(from, f.name), join(to, f.name)); }
  }
}

export function makeCare({ db, dataDir, botHook, publicUrl = "", now = Date.now, freeBytes }) {
  const root = join(dataDir, "backups");
  const days = () => (existsSync(root) ? readdirSync(root).filter((d) => DAY.test(d)).sort() : []);
  const free = freeBytes || (() => { const s = statfsSync(dataDir); return s.bavail * s.bsize; });
  let bot = "off", misses = 0, why = "";

  function backup() {
    const day = dayOf(now()), tmp = join(root, ".new"), to = join(root, day);
    mkdirSync(root, { recursive: true, mode: 0o700 });
    rmSync(tmp, { recursive: true, force: true });
    const main = join(dataDir, "czechfarm.db");
    if (free() < (existsSync(main) ? statSync(main).size : 0) + LOW_DISK / 4) throw new Error("мало места на диске");
    mkdirSync(tmp, { mode: 0o700 });
    const file = join(tmp, "czechfarm.db");
    db.raw.prepare("vacuum into ?").run(file);
    const copy = new DatabaseSync(file, { readOnly: true });
    try {
      if (Object.values(copy.prepare("pragma integrity_check").get())[0] !== "ok") throw new Error("копия базы не прошла проверку");
    } finally { copy.close(); }
    for (const d of ["uploads", "ir"]) mirror(join(dataDir, d), join(tmp, d));
    rmSync(to, { recursive: true, force: true });
    renameSync(tmp, to);
    /* Старое — только после новой удачной копии. */
    for (const d of days().slice(0, -KEEP_DAYS)) rmSync(join(root, d), { recursive: true, force: true });
    return day;
  }

  async function checkBot() {
    let bad = "";
    try {
      const i = await botHook();
      if (!i) { bot = "off"; misses = 0; why = ""; return; }
      /* Ошибка доставки считается, только если она свежая и сообщения стоят. */
      if (publicUrl && !String(i.url || "").startsWith(publicUrl)) bad = "address";
      else if (i.pending_update_count > 0 && now() / 1000 - (i.last_error_date || 0) < 3600) bad = "stuck";
    } catch (e) { bad = /токен/.test(e.message) ? "token" : "telegram"; }
    misses = bad ? misses + 1 : 0;
    if (bad && bad !== why) console.error("бот:", bad);
    why = bad;
    if (!bad) bot = "ok";
    else if (misses >= BOT_MISSES) bot = "error";
  }

  return {
    backup, checkBot, days,
    /* Раз в час и при запуске: сегодняшней копии нет — сделать (ночью, с 03:00; самую первую — сразу). */
    async tick() {
      const have = days();
      if (!have.includes(dayOf(now())) && (hourOf(now()) >= BACKUP_HOUR || !have.length)) {
        try { console.log("резервная копия:", backup()); } catch (e) { console.error("резервная копия не сделана:", e.message); }
      }
    },
    status() {
      let disk = "ok";
      try { if (free() < LOW_DISK) disk = "low"; } catch { /* не узнали — молчим */ }
      const crm = db.get("select count(*) n from leads where crm_err <> '' and at > ?", now() - 7 * 864e5).n ? "error" : "ok";
      return { backup: days().at(-1) || null, bot, ...(bot === "error" ? { botWhy: why } : {}), crm, disk };
    },
  };
}
