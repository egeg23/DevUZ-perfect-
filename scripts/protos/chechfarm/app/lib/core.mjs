/* Ядро сайта CZECHFARM: обращения со статусами, продукты и новости,
   заголовки страниц, контакты, комната инвестора, команда и подключения
   (Telegram, amoCRM, Bitrix24). Сеть — через tg.mjs и crm.mjs; fetch
   подменяется в тестах. Модели нет: бот отвечает текстами из панели. */
import { randomBytes } from "node:crypto";
import { sealer, hashPass, checkPass, token, sha } from "./crypt.mjs";
import { tgClient, tgUpdate, faqMatch } from "./tg.mjs";
import { crmClient, amoBase, b24Base, KIND_NAME, leadText } from "./crm.mjs";
import { makeAudience, SEGMENTS, ACC_STATUS } from "./audience.mjs";
import { UPLOADED } from "./site-text.mjs";
import { CATALOG, AREAS, CATALOG_FIXES } from "./catalog.mjs";
import { CATALOG_TR, packImg } from "./catalog-tr.mjs";
import { HERO_SLOTS } from "./hero.mjs";
import { CERT_OF } from "./certs.mjs";
import { SLUG, IMG, imgOf, slugOf, articlePath, hasLang } from "./articles.mjs";
import { cleanBlocks, titleOf } from "./custom-blocks.mjs";
import { cleanTr } from "./translate.mjs";
import { makeCards } from "./cards.mjs";

/* Поля форм сайта сверх основных: «Масштаб запуска» производителя и «Что нужно» инвестора. */
export const LEAD_EXTRA = ["scale", "want"];
/* Признаки робота, который рассылает учебные данные кошелька по формам сайтов. */
const JUNK_KEY = /mnemonic|seed|private[_ -]?key|wallet|passw|otp|chain_?id|network|username|amount/i;
const JUNK_TEXT = /\b(?:mnemonic|seed phrase|private[_ ]key|verify my wallet)\b|@example\.(?:com|org|net)\b|\/\/example\.(?:com|org|net)\b|\b0x[0-9a-f]{40,}\b/i;
export function junkLead(b) {
  if (!b || typeof b !== "object") return false;
  for (const [k, v] of Object.entries(b)) {
    if (JUNK_KEY.test(k) && !LEAD_EXTRA.includes(k)) return true;
    if (typeof v === "string" && JUNK_TEXT.test(v)) return true;
  }
  return false;
}
export const STATUS = { new: "Новое", work: "В работе", meet: "Назначена встреча", done: "Ответ отправлен", spam: "Спам" };
export const ROLES = { owner: "Владелец", head: "Руководитель", manager: "Менеджер" };
export const KINDS = KIND_NAME;
export const LANGS = ["ru", "uz", "en", "ar"];
/* Страницы сайта, у которых заголовок и описание правятся в панели. */
export const PAGES = ["home", "about", "products", "partners", "investors", "news", "contacts", "privacy", "account"];
export { SEGMENTS, ACC_STATUS };
/* key — строка портфеля из catalog.mjs (её не правят, по ней сверяется засев),
   area — направление (AREAS), dose — схема приёма: только в панели. */
export const PRODUCT_KEYS = ["name", "inn", "comp", "form", "pack", "group", "doctors", "area", "maker", "dir", "rx", "dose", "doc", "img", "about", "key"];
export { AREAS };
export const CONTACT_KEYS = ["phone", "email", "address", "social", "map"];
const SECRET_KEYS = new Set(["tg.token", "amo.token", "b24.hook"]);
const SESSION_DAYS = 90;
export const SUPPORT_LOGIN = "devuz-support", SUPPORT_NAME = "Техподдержка DevUz";

const cut = (s, n) => String(s == null ? "" : s).replace(/[\u0000-\u0008\u000b-\u001f]/g, "").trim().slice(0, n);
const json = (s, def) => { try { return JSON.parse(s); } catch { return def; } };
/* Номер обращения: CF- и шесть знаков без похожих букв. */
const NO_ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/* Пауза между последней правкой в панели и сигналом поисковикам. */
export const PING_DELAY_MS = 90_000;
const leadNo = () => "CF-" + [...randomBytes(6)].map((b) => NO_ABC[b % NO_ABC.length]).join("");


export function makeCore({ db, secret, publicUrl = "", fetchImpl = fetch, now = () => Date.now() }) {
  const box = sealer(secret);
  let version = 1; /* растёт при каждой правке того, что видно на сайте */
  /* Правка видна на сайте — растёт версия и дата правки для карты сайта
     (seo.modified: lastmod в sitemap.xml, перезапуск её не двигает). */
  const changed = () => { version++; try { setS("seo.modified", String(now())); } catch { /* база не ответила — дата прежняя */ } };

  /* ── Настройки и журнал ─────────────────────────────────────────── */
  const getS = (k) => { const r = db.get("select v from settings where k = ?", k); if (!r) return ""; return SECRET_KEYS.has(k) ? box.open(r.v) : r.v; };
  const setS = (k, v) => { if (v === "" || v == null) db.run("delete from settings where k = ?", k); else db.run("insert into settings(k, v) values(?, ?) on conflict(k) do update set v = excluded.v", k, SECRET_KEYS.has(k) ? box.seal(v) : String(v)); };
  const note = (who, t, leadId = null) => db.run("insert into log(at, who, t, lead_id) values(?, ?, ?, ?)", now(), who || "система", cut(t, 500), leadId);

  /* ── IndexNow: Яндекс и Bing узнают о страницах сами ───────────────
     Владелец, 28.11.2026: «сайтмап пока добавить в Яндексе нельзя… Обязательно
     делаем сайтмап и llms.txt, пусть робот сам проходит». Карта сайта и так в
     robots.txt; IndexNow — сигнал без кабинета Вебмастера. После выкатки
     (новая сборка страниц) и через PING_DELAY после последней правки в
     панели все адреса сайта уходят Яндексу и в сеть IndexNow, десять правок
     подряд — один сигнал. Ключ заводится сам (seo.indexnow), сайт отдаёт его
     файлом /<ключ>.txt. Google пингов не принимает: он читает карту сайта. */
  const INDEXNOW = [["Яндекс", "https://yandex.com/indexnow"], ["Bing и другие (IndexNow)", "https://api.indexnow.org/indexnow"]];
  const said = (st) => (st === 200 || st === 202 ? "принял" : st === 403 ? "не нашёл ключ на сайте" : st === 422 ? "адрес не этого сайта" : st === 429 ? "просит реже" : st ? `ответ ${st}` : "не ответил");
  const seoPing = (() => {
    let timer = null, urls = new Set();
    const key = () => {
      let k = getS("seo.indexnow");
      if (!/^[a-f0-9]{32}$/.test(k)) { k = randomBytes(16).toString("hex"); setS("seo.indexnow", k); }
      return k;
    };
    async function flush() {
      if (timer) { clearTimeout(timer); timer = null; }
      const list = [...urls].slice(0, 10000);
      urls = new Set();
      if (!list.length || !/^https:\/\/[^/]+$/.test(publicUrl)) return null;
      const k = key();
      const body = JSON.stringify({ host: new URL(publicUrl).host, key: k, keyLocation: `${publicUrl}/${k}.txt`, urlList: list.map((p) => publicUrl + p) });
      const res = [];
      for (const [name, url] of INDEXNOW) {
        let status = 0;
        try { status = (await fetchImpl(url, { method: "POST", headers: { "Content-Type": "application/json; charset=utf-8" }, body, signal: AbortSignal.timeout(15000) })).status; } catch { /* не ответил */ }
        res.push({ name, status, ok: status === 200 || status === 202, text: said(status) });
      }
      const out = { at: now(), urls: list.length, res };
      setS("seo.ping", JSON.stringify(out));
      note("сайт", `Сообщили поисковикам о страницах сайта (${list.length}): ${res.map((r) => `${r.name} — ${r.text}`).join(", ")}`);
      return out;
    }
    return {
      key,
      flush,
      pending: () => !!timer,
      soon(paths, delay = PING_DELAY_MS) {
        for (const p of paths) urls.add(p);
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => { flush().catch((e) => console.error("сигнал поисковикам не ушёл:", e.message)); }, delay);
        timer.unref?.();
      },
      /* Новая сборка страниц (выкатка) — один сигнал на сборку. */
      deployed(stamp, paths) {
        if (!stamp || getS("seo.build") === String(stamp)) return false;
        setS("seo.build", String(stamp));
        this.soon(paths, 60_000);
        return true;
      },
      last() { try { return JSON.parse(getS("seo.ping") || "null"); } catch { return null; } },
    };
  })();

  /* ── Сотрудники и вход ──────────────────────────────────────────── */
  const users = {
    /* Без входа техподдержки: компания заводит своего владельца кодом установки сама. */
    count: () => db.get("select count(*) n from users where login <> ?", SUPPORT_LOGIN).n,
    list: () => db.all("select u.id, u.login, u.name, u.role, u.disabled, u.kinds, u.created_at, (select count(*) from tg_staff t where t.user_id = u.id) tg from users u order by u.id"),
    get: (id) => db.get("select id, login, name, role, disabled, kinds from users where id = ?", id),
    add({ login, name, role, pass }, by) {
      login = cut(login, 40).toLowerCase(); name = cut(name, 80);
      if (!/^[a-z0-9._-]{3,40}$/.test(login)) throw new Error("Логин: от 3 знаков, латиница, цифры, точка или дефис");
      if (!name) throw new Error("Укажите имя");
      if (!ROLES[role]) throw new Error("Нет такой роли");
      if (String(pass || "").length < 8) throw new Error("Пароль не короче 8 знаков");
      if (db.get("select 1 from users where login = ?", login)) throw new Error("Такой логин уже есть");
      const r = db.run("insert into users(login, name, role, pass, created_at) values(?, ?, ?, ?, ?)", login, name, role, hashPass(pass), now());
      note(by, `Добавил сотрудника ${name} (${ROLES[role]})`);
      return Number(r.lastInsertRowid);
    },
    setRole(id, role, by) {
      const u = users.get(id); if (!u) throw new Error("Нет такого сотрудника");
      if (!ROLES[role]) throw new Error("Нет такой роли");
      if (u.role === "owner" && role !== "owner" && db.get("select count(*) n from users where role = 'owner' and disabled = 0").n <= 1) throw new Error("Нельзя снять последнего владельца");
      db.run("update users set role = ? where id = ?", role, id);
      note(by, `${u.name}: роль «${ROLES[role]}»`);
    },
    /* Какие темы обращений сотрудник получает в Telegram: пусто — все. */
    setKinds(id, kinds, by) {
      const list = (Array.isArray(kinds) ? kinds : []).filter((k) => KINDS[k]);
      db.run("update users set kinds = ? where id = ?", list.join(","), id);
      note(by, `${users.get(id)?.name}: темы в Telegram — ${list.length ? list.map((k) => KINDS[k]).join(", ") : "все"}`);
    },
    setPass(id, pass, by) {
      if (String(pass || "").length < 8) throw new Error("Пароль не короче 8 знаков");
      db.run("update users set pass = ? where id = ?", hashPass(pass), id);
      db.run("delete from sessions where user_id = ?", id);
      note(by, "Сменил пароль");
    },
    /* Вход техподдержки DevUz (владелец DevUz, 23.11.2026: «логин пароль для
       технической поддержки… Доступы как у главного админа»). Пароля здесь
       нет: выкатка кладёт в .env только его отпечаток (SUPPORT_HASH) из
       хранилища devuz.studio. Нет записи — заводим владельцем; есть — меняем
       только пароль: роль и «Отключить» решает компания. */
    support(hash) {
      if (!/^s1:[A-Za-z0-9+/=]{8,}:[A-Za-z0-9+/=]{8,}$/.test(String(hash || ""))) return false;
      const u = db.get("select id, pass from users where login = ?", SUPPORT_LOGIN);
      if (!u) {
        db.run("insert into users(login, name, role, pass, created_at) values(?, ?, 'owner', ?, ?)", SUPPORT_LOGIN, SUPPORT_NAME, hash, now());
        note("выкатка", `Заведён вход ${SUPPORT_NAME} (Владелец)`);
      } else if (u.pass !== hash) {
        db.run("update users set pass = ? where id = ?", hash, u.id);
        db.run("delete from sessions where user_id = ?", u.id);
        note("выкатка", `${SUPPORT_NAME}: сменён пароль`);
      }
      return true;
    },
    disable(id, by) {
      const u = db.get("select * from users where id = ?", id);
      if (!u) throw new Error("Нет такого сотрудника");
      if (u.role === "owner" && db.get("select count(*) n from users where role = 'owner' and disabled = 0").n <= 1) throw new Error("Нельзя отключить последнего владельца");
      db.run("update users set disabled = 1 where id = ?", id);
      db.run("delete from sessions where user_id = ?", id);
      db.run("delete from tg_staff where user_id = ?", id);
      note(by, `Отключил сотрудника ${u.name}`);
    },
  };

  const findUser = (login, pass) => { const u = db.get("select * from users where login = ? and disabled = 0", cut(login, 40).toLowerCase()); return u && checkPass(pass, u.pass) ? u : null; };
  const auth = {
    check: (login, pass) => !!findUser(login, pass),
    login(login, pass) {
      const u = findUser(login, pass);
      if (!u) return null;
      const sid = token(32);
      db.run("insert into sessions(id, user_id, created_at, last_at) values(?, ?, ?, ?)", sha(sid), u.id, now(), now());
      note(u.name, "Вошёл в панель");
      return sid;
    },
    user(sid) {
      if (!sid) return null;
      const s = db.get("select * from sessions where id = ?", sha(sid));
      if (!s || now() - s.last_at > SESSION_DAYS * 864e5) return null;
      const u = db.get("select id, login, name, role from users where id = ? and disabled = 0", s.user_id);
      if (!u) return null;
      if (now() - s.last_at > 6e4) db.run("update sessions set last_at = ? where id = ?", now(), s.id);
      return u;
    },
    logout: (sid) => sid && db.run("delete from sessions where id = ?", sha(sid)),
  };

  /* Менеджер не видит запросы инвесторов и комнату инвестора (как в макете). */
  const seesKind = (user, kind) => user.role !== "manager" || kind !== "investor";

  /* ── Подключения ────────────────────────────────────────────────── */
  const tg = () => tgClient(getS("tg.token"), fetchImpl);
  /* Подписчики бота, рассылки и кабинеты (audience.mjs). Регистрация партнёра —
     ещё и обращение команде: его надо проверить. */
  const aud = makeAudience({ db, note, tg, now, publicUrl, onLead: (b) => leads.add(b, "site") });
  const crmCfg = () => {
    const kind = getS("crm.kind");
    if (kind === "amo") return { kind, domain: getS("amo.domain"), token: getS("amo.token") };
    if (kind === "b24") return { kind, hook: getS("b24.hook") };
    return { kind: "" };
  };
  const crm = () => crmClient(crmCfg(), fetchImpl);

  function settingsView() {
    const c = crmCfg();
    return {
      tg: { on: !!getS("tg.token"), bot: getS("tg.bot"), staff: db.all("select u.name from tg_staff t join users u on u.id = t.user_id").map((r) => r.name) },
      crm: { kind: c.kind, name: c.kind === "amo" ? "amoCRM" : c.kind === "b24" ? "Bitrix24" : "", account: getS("crm.account"), auto: getS("crm.auto") !== "0", amoDomain: getS("amo.domain"), b24Portal: c.kind === "b24" ? (b24Base(c.hook).split("/")[2] || "") : "" },
      metrika: getS("seo.metrika"), yandex: getS("seo.yandex"), google: getS("seo.google"),
      publicUrl,
    };
  }

  const connect = {
    async tg({ token: tk }, by) {
      tk = String(tk || "").trim();
      if (!/^\d+:[\w-]{30,}$/.test(tk)) throw new Error("Токен бота выглядит так: 123456:ABC… (его даёт @BotFather)");
      const c = tgClient(tk, fetchImpl), me = await c.me();
      const hook = token(24);
      if (publicUrl) await c.setHook(`${publicUrl}/api/tg/hook`, hook);
      setS("tg.token", tk); setS("tg.bot", me.username || ""); setS("tg.secret", hook);
      await botProfile.push();
      note(by, `Подключил Telegram-бота @${me.username}`);
      return { bot: me.username };
    },
    async amo({ domain, token: tk }, by) {
      if (!amoBase(domain)) throw new Error("Поддомен amoCRM: например, czechfarm или czechfarm.amocrm.ru");
      const keep = String(tk || "").trim() || (getS("crm.kind") === "amo" ? getS("amo.token") : "");
      if (!keep) throw new Error("Вставьте долгосрочный токен");
      const acc = await crmClient({ kind: "amo", domain, token: keep }, fetchImpl).check();
      setS("b24.hook", ""); setS("amo.domain", domain); setS("amo.token", keep); setS("crm.kind", "amo"); setS("crm.account", acc);
      note(by, `Подключил amoCRM (${acc})`);
      return settingsView();
    },
    async b24({ hook }, by) {
      const base = b24Base(hook);
      if (!base) throw new Error("Адрес вебхука Bitrix24 выглядит так: https://портал.bitrix24.ru/rest/1/ключ/");
      const acc = await crmClient({ kind: "b24", hook: base }, fetchImpl).check();
      setS("amo.domain", ""); setS("amo.token", ""); setS("b24.hook", base); setS("crm.kind", "b24"); setS("crm.account", acc);
      note(by, `Подключил Bitrix24 (${acc})`);
      return settingsView();
    },
    crmAuto(on, by) { setS("crm.auto", on ? "1" : "0"); note(by, on ? "Обращения уходят в CRM сами" : "Обращения в CRM — только кнопкой"); },
    async off(name, by) {
      if (name === "tg") { try { await tg().dropHook(); } catch { /* токен мог уже не работать */ } ["tg.token", "tg.bot", "tg.secret"].forEach((k) => setS(k, "")); db.run("delete from tg_staff"); note(by, "Отключил Telegram-бота"); }
      if (name === "crm") { ["crm.kind", "crm.account", "amo.domain", "amo.token", "b24.hook"].forEach((k) => setS(k, "")); note(by, "Отключил CRM"); }
      return settingsView();
    },
    /* Ссылка, по которой сотрудник привязывает свой Telegram: /start <код>, 15 минут. */
    tgLink(userId) {
      const bot = getS("tg.bot");
      if (!bot) throw new Error("Сначала владелец подключает бота в «Подключениях»");
      const code = token(9);
      db.run("delete from tg_codes where until < ?", now());
      db.run("insert into tg_codes(code, user_id, until) values(?, ?, ?)", code, userId, now() + 15 * 6e4);
      return `https://t.me/${bot}?start=${code}`;
    },
    counters({ metrika, yandex, google }, by) {
      const m = cut(metrika, 12), y = cut(yandex, 80), g = cut(google, 120);
      if (m && !/^\d{5,12}$/.test(m)) throw new Error("Номер счётчика Метрики — только цифры");
      if ((y && !/^[\w-]{6,80}$/.test(y)) || (g && !/^[\w-]{6,120}$/.test(g))) throw new Error("Код подтверждения — латиница, цифры, дефис");
      setS("seo.metrika", m); setS("seo.yandex", y); setS("seo.google", g); changed();
      note(by, "Поменял счётчики и коды подтверждения");
    },
  };

  /* ── Обращения ──────────────────────────────────────────────────── */
  const LEAD_COLS = "id, no, at, kind, src, page, lang, name, org, email, phone, country, msg, extra, status, note, owner_id, tg_chat, crm_id, crm_err";
  const ownerName = (id) => (id ? db.get("select name from users where id = ?", id)?.name || "" : "");
  const view = (l) => l && { ...l, extra: json(l.extra, {}), owner: ownerName(l.owner_id), kindName: KINDS[l.kind] || l.kind, statusName: STATUS[l.status] || l.status };

  const leads = {
    async add(b, src = "site") {
      const kind = KINDS[b.kind] ? b.kind : "other";
      const l = {
        name: cut(b.name, 120), org: cut(b.org, 160), email: cut(b.email, 160), phone: cut(b.phone, 40), country: cut(b.country, 80),
        msg: cut(b.msg, 4000), page: cut(b.page, 40), lang: LANGS.includes(b.lang) ? b.lang : "ru",
      };
      if (!l.name && !l.org) throw new Error("Напишите, как к вам обращаться");
      if (src === "site" && !l.email && !l.phone) throw new Error("Оставьте почту или телефон, чтобы мы ответили");
      if (l.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(l.email)) throw new Error("Проверьте почту");
      /* Лишние поля — только те, что есть в формах сайта (масштаб запуска, что нужно инвестору).
         Чужие ключи робот присылает сам (wallet, mnemonic…), в карточку они не идут. */
      const extra = {};
      for (const k of LEAD_EXTRA) if (typeof b[k] === "string" && b[k].trim()) extra[k] = cut(b[k], 300);
      /* Робот, проверяющий формы на пересылку данных: тихо в спам, без карточки в Telegram и CRM. */
      const spam = src === "site" && junkLead(b);
      let no; do no = leadNo(); while (db.get("select 1 from leads where no = ?", no));
      const key = token(12);
      const r = db.run("insert into leads(no, key, at, kind, src, page, lang, name, org, email, phone, country, msg, extra, tg_chat, account_id, status) values(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        no, key, now(), kind, src, l.page, l.lang, l.name, l.org, l.email, l.phone, l.country, l.msg, JSON.stringify(extra), cut(b.tgChat, 40), Number(b.accountId) || null, spam ? "spam" : "new");
      const id = Number(r.lastInsertRowid);
      if (spam) { note("сайт", `Обращение ${no} отсеяно как спам-робот`, id); return { no, key, id }; }
      note(src === "bot" ? "Telegram-бот" : "сайт", `Новое обращение ${no}: ${KINDS[kind]}`, id);
      await notifyStaff(id).catch((e) => console.error("tg notify", e.message));
      if (crmCfg().kind && getS("crm.auto") !== "0") await leads.toCrm(id, "система").catch(() => {});
      return { no, key, id };
    },
    /* Статус для «Мои обращения» на сайте: номер и ключ, который знает только браузер клиента. */
    statusOf(items) {
      const st = {};
      for (const it of (Array.isArray(items) ? items : []).slice(0, 10)) {
        const l = db.get("select key, status from leads where no = ?", cut(it?.no, 20));
        if (l && it.key && l.key === String(it.key)) st[it.no] = l.status === "spam" ? "done" : l.status;
      }
      return st;
    },
    list(user, { status = "", kind = "", q = "" } = {}) {
      let rows = db.all(`select ${LEAD_COLS} from leads order by id desc limit 500`).filter((l) => seesKind(user, l.kind));
      if (status) rows = rows.filter((l) => l.status === status);
      if (kind) rows = rows.filter((l) => l.kind === kind);
      if (q) { const s = q.toLowerCase(); rows = rows.filter((l) => [l.no, l.name, l.org, l.email, l.phone, l.msg].join(" ").toLowerCase().includes(s)); }
      return rows.map(view);
    },
    get(user, id) {
      const l = db.get(`select ${LEAD_COLS} from leads where id = ?`, id);
      if (!l || !seesKind(user, l.kind)) return null;
      return { ...view(l), history: db.all("select at, who, t from log where lead_id = ? order by id", id), msgs: db.all("select at, dir, text, who from lead_msgs where lead_id = ? order by id", id) };
    },
    check(user, id) { const l = db.get("select kind from leads where id = ?", id); if (!l || !seesKind(user, l.kind)) throw new Error("Нет такого обращения"); },
    setStatus(user, id, status) {
      leads.check(user, id);
      if (!STATUS[status]) throw new Error("Нет такого статуса");
      db.run("update leads set status = ? where id = ?", status, id);
      note(user.name, `Статус: «${STATUS[status]}»`, id);
    },
    setNote(user, id, text) { leads.check(user, id); db.run("update leads set note = ? where id = ?", cut(text, 4000), id); note(user.name, "Поменял заметку", id); },
    take(user, id) {
      leads.check(user, id);
      db.run("update leads set owner_id = ?, status = case when status = 'new' then 'work' else status end where id = ?", user.id, id);
      note(user.name, "Взял обращение", id);
      refreshNotices(id).catch(() => {});
    },
    assign(user, id, ownerId) {
      leads.check(user, id);
      if (user.role === "manager") throw new Error("Назначает руководитель или владелец");
      const u = ownerId ? users.get(ownerId) : null;
      if (ownerId && (!u || u.disabled)) throw new Error("Нет такого сотрудника");
      db.run("update leads set owner_id = ? where id = ?", ownerId || null, id);
      note(user.name, u ? `Назначил: ${u.name}` : "Снял ответственного", id);
      refreshNotices(id).catch(() => {});
    },
    async toCrm(id, who) {
      const l = db.get("select * from leads where id = ?", id);
      if (!l) throw new Error("Нет такого обращения");
      const c = crm();
      if (!c) throw new Error("CRM не подключена: владелец подключает её в «Подключениях»");
      try {
        const crmId = await c.send(l);
        db.run("update leads set crm_id = ?, crm_err = '' where id = ?", crmId, id);
        note(who, `Отправил в ${c.name}: № ${crmId}`, id);
        return crmId;
      } catch (e) {
        db.run("update leads set crm_err = ? where id = ?", cut(e.message, 300), id);
        note(who, `${c.name} не приняла обращение: ${e.message}`, id);
        throw e;
      }
    },
    /* Ответ клиенту в Telegram-бот (если обращение пришло из бота). */
    async reply(user, id, text) {
      leads.check(user, id);
      const l = db.get("select tg_chat from leads where id = ?", id);
      text = cut(text, 3500);
      if (!text) throw new Error("Пустой ответ");
      if (!l.tg_chat) throw new Error("Клиент писал с сайта: ответьте ему на почту или по телефону");
      await tg().send(l.tg_chat, text);
      db.run("insert into lead_msgs(lead_id, at, dir, text, who) values(?, ?, 'out', ?, ?)", id, now(), text, user.name);
      db.run("update leads set status = case when status in ('new', 'work') then 'done' else status end where id = ?", id);
      note(user.name, "Ответил клиенту в Telegram", id);
    },
  };

  /* ── Telegram: уведомления команде с «Взял» ─────────────────────── */
  function leadCard(id) {
    const l = view(db.get("select * from leads where id = ?", id));
    const lines = [
      `📩 ${l.kindName} · ${l.no}`,
      [l.name, l.org].filter(Boolean).join(", "),
      l.country && `Страна: ${l.country}`,
      l.email && `Почта: ${l.email}`,
      l.phone && `Телефон: ${l.phone}`,
      ...Object.entries(l.extra).map(([k, v]) => `${k}: ${v}`),
      l.msg && `\n${l.msg.slice(0, 1500)}`,
      "",
      l.owner ? `✅ Взял: ${l.owner}` : "Никто ещё не взял",
      l.tg_chat ? "Ответ на это сообщение уйдёт клиенту в бот." : "",
    ];
    const kb = [[...(l.owner ? [] : [{ text: "✋ Взял", callback_data: `take:${id}` }]), ...(publicUrl ? [{ text: "Открыть в панели", url: `${publicUrl}/admin#lead/${id}` }] : [])]].filter((r) => r.length);
    return { text: lines.filter((x) => x !== false && x !== null && x !== undefined).join("\n").replace(/\n{3,}/g, "\n\n"), extra: kb.length ? { reply_markup: { inline_keyboard: kb } } : {} };
  }
  async function notifyStaff(id) {
    if (!getS("tg.token")) return;
    const l = db.get("select kind from leads where id = ?", id);
    const staff = db.all("select t.chat_id, u.role, u.kinds from tg_staff t join users u on u.id = t.user_id where u.disabled = 0");
    const card = leadCard(id);
    for (const s of staff) {
      if (s.role === "manager" && l.kind === "investor") continue;
      const ks = s.kinds ? s.kinds.split(",") : [];
      if (ks.length && !ks.includes(l.kind)) continue;
      try { const m = await tg().send(s.chat_id, card.text, card.extra); db.run("insert or ignore into notices(chat_id, message_id, lead_id) values(?, ?, ?)", s.chat_id, m.message_id, id); } catch (e) { console.error("tg send", e.message); }
    }
  }
  async function refreshNotices(id) {
    if (!getS("tg.token")) return;
    const card = leadCard(id);
    for (const n of db.all("select chat_id, message_id from notices where lead_id = ?", id)) await tg().edit(n.chat_id, n.message_id, card.text, card.extra).catch(() => {});
  }

  /* ── Telegram: вебхук ───────────────────────────────────────────── */
  /* Оформление бота (владелец DevUz, 12.11.2026: «упаковка их телеграмм
     бота»): имя, строка в профиле, текст до «Начать», меню команд, кнопки под
     строкой ввода и картинка в приветствии. Аватар Telegram даёт поставить
     только через @BotFather: панель отдаёт готовый файл и шаги. */
  const BOT_LOOK = {
    name: "CZECHFARM alliance",
    about: "Официальный бот CZECHFARM alliance: вопросы, обращения и новости компании.",
    desc: "Здравствуйте! Это официальный бот CZECHFARM alliance.\n\nЗдесь можно:\n• получить ответы на частые вопросы\n• написать команде компании\n• привязать кабинет партнёра или клиента\n• получать новости компании\n\nНажмите «Начать».",
  };
  const BOT_LIMIT = { name: 64, about: 120, desc: 512 };
  const BOT_COMMANDS = [["start", "Начать"], ["faq", "Частые вопросы"], ["cabinet", "Кабинет партнёра и клиента"], ["contacts", "Контакты компании"], ["site", "Сайт компании"]];
  const BOT_KEYS = { faq: "❓ Частые вопросы", ask: "✍️ Написать нам", cabinet: "👤 Кабинет", site: "🌐 Сайт" };
  const botKeyboard = () => ({ keyboard: [[{ text: BOT_KEYS.faq }, { text: BOT_KEYS.ask }], ...(publicUrl ? [[{ text: BOT_KEYS.cabinet }, { text: BOT_KEYS.site }]] : [])], resize_keyboard: true, is_persistent: true });
  const botProfile = {
    get: () => ({ ...Object.fromEntries(Object.keys(BOT_LOOK).map((k) => [k, getS("look." + k) || BOT_LOOK[k]])), card: getS("look.card") !== "0", cardUrl: publicUrl ? `${publicUrl}/protos/chechfarm/bot/hello.jpg` : "", pushed: getS("look.pushed"), limits: BOT_LIMIT, commands: BOT_COMMANDS.filter((c) => publicUrl || !["cabinet", "site"].includes(c[0])) }),
    /* Отправляет оформление в Telegram; что не принялось — словами, остальное применяется. */
    async push() {
      if (!getS("tg.token")) return ["Бот ещё не подключён"];
      const c = tg(), p = botProfile.get(), bad = [];
      const step = async (what, fn) => { try { await fn(); } catch (e) { bad.push(`${what}: ${e.message}`); } };
      await step("имя", () => c.name(p.name));
      await step("строка в профиле", () => c.about(p.about));
      await step("описание", () => c.desc(p.desc));
      await step("меню команд", () => c.commands(p.commands.map(([command, description]) => ({ command, description }))));
      await step("кнопка меню", () => c.menu());
      setS("look.pushed", bad.length ? "" : String(now()));
      return bad;
    },
    async save(b, by) {
      for (const k of Object.keys(BOT_LOOK)) if (typeof b?.[k] === "string") {
        const v = String(b[k]).replace(/\r/g, "").trim().slice(0, BOT_LIMIT[k]);
        if (k === "name" && v.length < 3) throw new Error("Имя бота: от 3 знаков");
        setS("look." + k, v === BOT_LOOK[k] ? "" : v);
      }
      if (typeof b?.card === "boolean") setS("look.card", b.card ? "" : "0");
      const bad = await botProfile.push();
      note(by, "Поменял оформление Telegram-бота");
      return { ...botProfile.get(), bad };
    },
  };
  const BOT_TEXT = {
    hello: "Здравствуйте! Это бот CZECHFARM alliance. Напишите вопрос: на частые ответим сразу, остальное передадим команде, и вам ответят здесь же.",
    taken: "Спасибо! Передали команде CZECHFARM, ответ придёт в этот чат.",
    more: "Добавили к вашему обращению.",
    faq: "Частые вопросы:",
    none: "Частых вопросов пока нет. Напишите свой, и команда ответит.",
    who: "Подскажите, кто вы: так мы будем присылать вам то, что важно именно вам.",
    kindPartner: "Отлично, вы с нами как партнёр. Кабинет партнёра — на сайте, раздел «Кабинет».",
    kindClient: "Отлично! Пишите сюда любой вопрос, команда ответит.",
    ask: "Напишите вопрос одним сообщением. Команда CZECHFARM ответит вам здесь же.",
  };
  /* Приветствие: картинка с подписью и кнопки под строкой ввода. */
  async function sendHello(chat) {
    const p = botProfile.get(), extra = { reply_markup: botKeyboard() };
    if (p.card && p.cardUrl) { try { return await tg().photo(chat, p.cardUrl, botText("hello"), extra); } catch { /* картинка не ушла — текстом */ } }
    return tg().send(chat, botText("hello"), extra);
  }
  const linkButton = (text, url) => ({ reply_markup: { inline_keyboard: [[{ text, url }]] } });
  function sendContacts(chat) {
    const c = contacts.get(), rows = [c.phone && `Телефон: ${c.phone}`, c.email && `Почта: ${c.email}`, c.address && `Адрес: ${c.address}`].filter(Boolean);
    return tg().send(chat, rows.length ? `Контакты CZECHFARM alliance\n\n${rows.join("\n")}` : "Контакты скоро появятся. Напишите вопрос сюда, команда ответит.", publicUrl ? linkButton("Открыть страницу контактов", `${publicUrl}/contacts`) : {});
  }
  const botText = (k) => getS("bot." + k) || BOT_TEXT[k];
  function sendFaq(chat, lead) {
    const list = faqList();
    const head = [lead, list.length ? botText("faq") : botText("none")].filter(Boolean).join("\n\n");
    return tg().send(chat, head, list.length ? { reply_markup: { inline_keyboard: list.slice(0, 10).map((f) => [{ text: f.q.slice(0, 60), callback_data: `faq:${f.id}` }]) } } : {});
  }
  const faqList = () => db.all("select id, q, a from faq order by sort, id");

  /* Не сотрудник — не больше 10 сообщений и нажатий в минуту с чата: лишнее молча пропускаем,
     иначе один чат засыпает обращениями базу, CRM и Telegram команды. */
  const botSeen = new Map();
  const botAllow = (chat) => {
    const t = Date.now(), a = (botSeen.get(chat) || []).filter((x) => t - x < 6e4);
    if (a.length >= 10) { botSeen.set(chat, a); return false; }
    a.push(t); botSeen.set(chat, a);
    if (botSeen.size > 5000) for (const [k, v] of botSeen) if (!v.length || t - v[v.length - 1] > 6e4) botSeen.delete(k);
    return true;
  };

  async function hook(update) {
    const u = tgUpdate(update);
    if (!u) return;
    const bot = tg();
    const staffRow = db.get("select t.user_id, u.name, u.role from tg_staff t join users u on u.id = t.user_id where t.chat_id = ? and u.disabled = 0", u.chat);
    if (!staffRow && !botAllow(u.chat)) return;
    if (!staffRow && u.kind === "message") aud.subs.touch(u);

    if (u.kind === "button") {
      const m = /^take:(\d+)$/.exec(u.data), f = /^faq:(\d+)$/.exec(u.data);
      if (m && staffRow) {
        const id = Number(m[1]), l = db.get("select owner_id from leads where id = ?", id);
        if (!l) return bot.answer(u.id, "Обращения уже нет");
        if (l.owner_id && l.owner_id !== staffRow.user_id) { await bot.answer(u.id, `Уже взял ${ownerName(l.owner_id)}`); return refreshNotices(id); }
        leads.take({ id: staffRow.user_id, name: staffRow.name, role: staffRow.role }, id);
        return bot.answer(u.id, "Обращение ваше");
      }
      if (f) { const q = db.get("select a from faq where id = ?", Number(f[1])); await bot.answer(u.id, ""); if (q) await bot.send(u.chat, q.a); return; }
      const k = /^kind:(partner|client)$/.exec(u.data);
      if (k && !staffRow) {
        aud.subs.setKind(u.chat, k[1]); await bot.answer(u.id, "Спасибо!");
        /* Партнёр, которого нет в списке: просим номер — по нему найдём его в загруженной таблице. */
        if (k[1] === "partner" && !db.get("select 1 from partner_list where chat = ?", u.chat) && db.get("select 1 from partner_list where chat = '' limit 1"))
          await bot.send(u.chat, "Если ваша компания уже работает с CZECHFARM, поделитесь номером: найдём вас в списке партнёров.", { reply_markup: { keyboard: [[{ text: "Поделиться номером", request_contact: true }]], resize_keyboard: true, one_time_keyboard: true } });
        return sendFaq(u.chat, k[1] === "partner" ? botText("kindPartner") : botText("kindClient"));
      }
      const b = /^bc:(all|partner|client|no|g\d{1,9})$/.exec(u.data);
      if (b && staffRow && staffRow.role !== "manager") {
        const d = db.get("select * from bc_drafts where chat = ?", u.chat);
        db.run("delete from bc_drafts where chat = ?", u.chat);
        if (b[1] === "no" || !d || !d.text) { await bot.answer(u.id, "Отменено"); return bot.edit(u.chat, u.messageId, "Рассылка отменена.").catch(() => {}); }
        try {
          const seg = b[1][0] === "g" ? "g:" + b[1].slice(1) : b[1];
          const id = aud.bc.create({ text: d.text, photo: d.photo, seg, via: "telegram" }, staffRow.name);
          await bot.answer(u.id, "Рассылка запущена");
          return bot.edit(u.chat, u.messageId, `Рассылка № ${id} запущена: ${aud.segName(seg).toLowerCase()}. Итог — в панели, «Рассылки».`).catch(() => {});
        } catch (e) { await bot.answer(u.id, e.message); return; }
      }
      return bot.answer(u.id, "");
    }

    /* Кабинет на сайте: /start acc<код> — Telegram привязан к кабинету. */
    if (u.start && u.start.startsWith("acc") && !staffRow) {
      const a = aud.acc.linkChat(u.start, u.chat);
      if (a) { await bot.send(u.chat, `Готово, ${a.name}: Telegram привязан к кабинету CZECHFARM. Сюда будут приходить новости компании.`); return sendFaq(u.chat, ""); }
    }
    /* Привязка сотрудника: /start <код из панели>. */
    if (u.start) {
      const c = db.get("select * from tg_codes where code = ? and until > ?", u.start, now());
      if (c) {
        db.run("delete from tg_codes where code = ?", u.start);
        db.run("insert into tg_staff(chat_id, user_id, at) values(?, ?, ?) on conflict(chat_id) do update set user_id = excluded.user_id, at = excluded.at", u.chat, c.user_id, now());
        const nm = users.get(c.user_id)?.name || "";
        note(nm, "Привязал Telegram");
        return bot.send(u.chat, `Готово, ${nm}: новые обращения будут приходить сюда с кнопкой «Взял». Ответ (Reply) на обращение из бота уйдёт клиенту.`);
      }
    }

    if (staffRow) {
      /* Ответ сотрудника на уведомление — клиенту в бот. */
      const n = u.replyTo && db.get("select lead_id from notices where chat_id = ? and message_id = ?", u.chat, u.replyTo);
      if (n) {
        const user = { id: staffRow.user_id, name: staffRow.name, role: staffRow.role };
        try { await leads.reply(user, n.lead_id, u.text); return bot.send(u.chat, "Отправили клиенту."); } catch (e) { return bot.send(u.chat, e.message); }
      }
      /* Рассылка с телефона: /рассылка, потом текст (или фото с подписью), потом кнопка «кому». */
      if (staffRow.role !== "manager") {
        const cmd = /^\/(broadcast|rassylka|рассылка)(?:@\w+)?\s*([\s\S]*)$/i.exec(u.text);
        const draft = db.get("select * from bc_drafts where chat = ? and at > ?", u.chat, now() - 30 * 6e4);
        if (cmd || (draft && !draft.text)) {
          const text = cmd ? cmd[2].trim() : (u.text.startsWith("[") ? "" : u.text);
          db.run("insert into bc_drafts(chat, text, photo, at) values(?, ?, ?, ?) on conflict(chat) do update set text = excluded.text, photo = excluded.photo, at = excluded.at", u.chat, cut(text, 4000), cmd ? "" : u.photo || "", now());
          if (!text) return bot.send(u.chat, "Пришлите текст рассылки одним сообщением. Можно фото с подписью.");
          const c = aud.subs.counts();
          /* Свои группы (сеть аптек, направление врачей) — кнопками, где кто-то уже в боте, до 10. */
          const gs = aud.grp.list().filter((g) => g.inBot).slice(0, 10).map((g) => [{ text: `${g.name.slice(0, 40)} · ${g.inBot}`, callback_data: "bc:g" + g.id }]);
          return bot.send(u.chat, `Рассылка подписчикам бота:\n\n${text.slice(0, 1500)}\n\nКому отправить?`, { reply_markup: { inline_keyboard: [
            [{ text: `Всем · ${c.all}`, callback_data: "bc:all" }],
            [{ text: `Партнёрам · ${c.partner}`, callback_data: "bc:partner" }, { text: `Клиентам · ${c.client}`, callback_data: "bc:client" }],
            ...gs,
            [{ text: "Отмена", callback_data: "bc:no" }]] } });
        }
      }
      return bot.send(u.chat, staffRow.role === "manager" ? "Это бот для обращений. Чтобы ответить клиенту, ответьте (Reply) на его обращение." : "Это бот для обращений. Ответ клиенту — Reply на его обращение. Рассылка подписчикам — команда /рассылка.");
    }

    /* Партнёр из таблицы находит себя: личная ссылка, ник Telegram или номер. */
    if (u.kind === "message") {
      const code = u.start && /^p\w{6,}$/.test(u.start) ? u.start : "";
      const hit = aud.pl.find({ chat: u.chat, code, username: u.username, phone: u.contact });
      const off = u.contact ? { reply_markup: { remove_keyboard: true } } : {};
      if (hit?.fresh) {
        /* Имя — из Telegram, не из таблицы: таблицу компании человеку не показываем. */
        await bot.send(u.chat, `Готово${u.name && u.name !== "Без имени" ? ", " + u.name : ""}: вы в списке партнёров CZECHFARM. Новости и рассылки для партнёров будут приходить сюда.`, off);
        if (code || u.contact || u.start !== null) return sendFaq(u.chat, "");
      } else if (u.contact) {
        return bot.send(u.chat, "Спасибо! Этого номера пока нет в нашем списке партнёров. Напишите название компании, и команда добавит вас.", off);
      }
    }
    /* Клиент. */
    if (u.start !== null) {
      await sendHello(u.chat);
      const me = db.get("select kind, account_id from bot_users where chat = ?", u.chat);
      if (me && (me.kind || me.account_id)) return sendFaq(u.chat, "");
      return bot.send(u.chat, botText("who"), { reply_markup: { inline_keyboard: [[{ text: "Я партнёр", callback_data: "kind:partner" }, { text: "Я клиент", callback_data: "kind:client" }]] } });
    }
    if (u.text === "/faq" || u.text === BOT_KEYS.faq) return sendFaq(u.chat, "");
    if (u.text === BOT_KEYS.ask) return bot.send(u.chat, botText("ask"));
    if (u.text === "/contacts") return sendContacts(u.chat);
    if (publicUrl && (u.text === "/cabinet" || u.text === BOT_KEYS.cabinet)) return bot.send(u.chat, "Кабинет партнёра и клиента: ваши обращения и их статус.", linkButton("Открыть кабинет", `${publicUrl}/account`));
    if (publicUrl && (u.text === "/site" || u.text === BOT_KEYS.site)) return bot.send(u.chat, "Сайт CZECHFARM alliance: о компании, продукты, партнёрам и инвесторам.", linkButton("Открыть сайт", publicUrl));
    const hit = faqMatch(u.text, faqList());
    const open = db.get("select id from leads where tg_chat = ? and status in ('new', 'work', 'meet') and at > ? order by id desc", u.chat, now() - 7 * 864e5);
    if (hit && !open) return bot.send(u.chat, hit.a);
    if (open) {
      db.run("insert into lead_msgs(lead_id, at, dir, text, who) values(?, ?, 'in', ?, ?)", open.id, now(), cut(u.text, 4000), u.name);
      note("Telegram-бот", "Клиент дописал в бот", open.id);
      const card = `💬 ${db.get("select no from leads where id = ?", open.id).no}: ${u.name} дописал\n\n${u.text.slice(0, 1500)}`;
      for (const s of db.all("select t.chat_id from tg_staff t join users u on u.id = t.user_id where u.disabled = 0")) {
        try { const m = await bot.send(s.chat_id, card); db.run("insert or ignore into notices(chat_id, message_id, lead_id) values(?, ?, ?)", s.chat_id, m.message_id, open.id); } catch { /* дальше */ }
      }
      return bot.send(u.chat, botText("more"));
    }
    const { id } = await leads.add({ kind: "bot", name: u.name, org: u.username ? "@" + u.username : "", msg: u.text, lang: LANGS.includes(u.lang) ? u.lang : "ru", page: "telegram", tgChat: u.chat }, "bot");
    db.run("insert into lead_msgs(lead_id, at, dir, text, who) values(?, ?, 'in', ?, ?)", id, now(), cut(u.text, 4000), u.name);
    return bot.send(u.chat, botText("taken"));
  }

  const faq = {
    list: faqList,
    save(list, by) {
      const rows = (Array.isArray(list) ? list : []).map((f) => ({ q: cut(f.q, 200), a: cut(f.a, 3000) })).filter((f) => f.q && f.a).slice(0, 30);
      db.tx(() => { db.run("delete from faq"); rows.forEach((f, i) => db.run("insert into faq(q, a, sort) values(?, ?, ?)", f.q, f.a, i)); });
      note(by, `Сохранил частые вопросы бота: ${rows.length}`);
      return faqList();
    },
    texts: () => Object.fromEntries(Object.keys(BOT_TEXT).map((k) => [k, botText(k)])),
    setTexts(t, by) { for (const k of Object.keys(BOT_TEXT)) if (typeof t?.[k] === "string") setS("bot." + k, cut(t[k], 1000) === BOT_TEXT[k] ? "" : cut(t[k], 1000)); note(by, "Поменял тексты бота"); },
  };

  /* ── Сайт: продукты, новости, заголовки, контакты ───────────────── */
  const cleanProduct = (d) => {
    const o = {};
    for (const k of PRODUCT_KEYS) o[k] = cut(d?.[k], k === "about" || k === "comp" ? 4000 : 300);
    if (o.area && !AREAS.includes(o.area)) o.area = "";
    if (!o.name) throw new Error("Укажите название продукта");
    if (o.rx && o.rx !== "rx" && o.rx !== "otc") o.rx = "";
    for (const k of ["doc", "img"]) if (o[k] && !/^(https:\/\/|\/uploads\/|\/protos\/chechfarm\/products\/[\w-]+\.webp$)/.test(o[k])) throw new Error("Файл — загрузкой или ссылкой https://");
    const tr = cleanTr(d?.tr);
    if (Object.keys(tr).length) o.tr = tr;
    return o;
  };
  const products = {
    list: () => db.all("select id, data, pub, sort, at from products order by sort, id").map((r) => ({ id: r.id, pub: !!r.pub, sort: r.sort, ...json(r.data, {}) })),
    save(id, d, by) {
      const o = cleanProduct(d);
      if (id) o.key = json(db.get("select data from products where id = ?", id)?.data, {}).key || "";
      if (id) db.run("update products set data = ?, at = ? where id = ?", JSON.stringify(o), now(), id);
      else id = Number(db.run("insert into products(data, pub, sort, at) values(?, 0, ?, ?)", JSON.stringify(o), (db.get("select max(sort) m from products").m || 0) + 1, now()).lastInsertRowid);
      changed(); note(by, `Сохранил продукт «${o.name}»`);
      return id;
    },
    publish(id, on, by) { db.run("update products set pub = ? where id = ?", on ? 1 : 0, id); changed(); note(by, `${on ? "Опубликовал" : "Снял"} продукт № ${id}`); },
    remove(id, by) { db.run("delete from products where id = ?", id); changed(); note(by, `Удалил продукт № ${id}`); },
  };
  /* Шапка «Продуктов»: какой препарат стоит на каком подиуме (места —
     HERO_SLOTS в hero.mjs). null — тот, что стоит по умолчанию. */
  const hero = {
    get() { const v = json(getS("hero.slots"), []); return HERO_SLOTS.map((_, i) => (Number.isInteger(v[i]) ? v[i] : null)); },
    save(list, by) {
      const ok = new Map(products.list().filter((p) => p.pub && p.img).map((p) => [p.id, p.name]));
      const v = HERO_SLOTS.map((_, i) => { const id = Number(list?.[i]); if (!id) return null; if (!ok.has(id)) throw new Error("На подиум встаёт только опубликованный продукт с фото"); return id; });
      setS("hero.slots", v.some((x) => x) ? JSON.stringify(v) : "");
      changed(); note(by, "Поменял упаковки на подиумах шапки «Продуктов»: " + (v.filter((x) => x).map((x) => ok.get(x)).join(", ") || "как было"));
      return hero.get();
    },
  };
  /* Портфель из таблицы компании (catalog.mjs): каждая строка ложится в
     базу один раз, опубликованной. Удалённую в панели не возвращаем
     (ключ в catalog.keys), фото дописываем, если в карточке его нет. */
  function seedCatalog() {
    const done = new Set(json(getS("catalog.keys"), []));
    const rows = products.list();
    let sort = rows.reduce((m, r) => Math.max(m, r.sort || 0), 0), n = 0;
    db.tx(() => {
      for (const c of CATALOG) {
        const img = c.img ? `/protos/chechfarm/products/${c.key}-960.webp` : "";
        if (!done.has(c.key)) {
          const o = cleanProduct({ ...c, img });
          db.run("insert into products(data, pub, sort, at) values(?, 1, ?, ?)", JSON.stringify(o), ++sort, now());
          done.add(c.key); n++;
        } else if (img) {
          const r = rows.find((x) => x.key === c.key);
          if (r && !r.img) { const { id, pub, sort: _s, ...data } = r; db.run("update products set data = ? where id = ?", JSON.stringify({ ...data, img }), id); n++; }
        }
      }
      for (const [key, f, was, now_] of CATALOG_FIXES) {
        const r = products.list().find((x) => x.key === key);
        if (r && r[f] === was) { const { id, pub, sort: _s, ...data } = r; db.run("update products set data = ? where id = ?", JSON.stringify({ ...data, [f]: now_ }), id); n++; }
      }
      setS("catalog.keys", JSON.stringify([...done]));
    });
    if (n) { changed(); note("система", `Портфель продуктов: добавлено и обновлено ${n}`); }
  }
  seedCatalog();

  /* Новость — на каждом языке сайта своим текстом; нет перевода — русский. */
  const cleanNews = (d) => {
    const o = { img: cut(d?.img, 300) };
    /* Свой адрес статьи (/news/<адрес>) и описание для поисковика — lib/articles.mjs. */
    const slug = cut(d?.slug, 80).toLowerCase();
    if (slug) { if (!SLUG.test(slug)) throw new Error("Адрес статьи — латиница, цифры и дефисы, например launch-pharma-brand"); o.slug = slug; }
    for (const l of LANGS) {
      o[l] = { title: cut(d?.[l]?.title, 200), body: cut(d?.[l]?.body, 20000) }; const ds = cut(d?.[l]?.desc, 300); if (ds) o[l].desc = ds;
      /* Обложка с заголовком на этом языке (Google Картинки по запросам языка). */
      const im = cut(d?.[l]?.img, 300);
      if (im) { if (!IMG.test(im)) throw new Error("Картинка — загрузкой или ссылкой https://"); o[l].img = im; }
    }
    const auto = Object.fromEntries(LANGS.filter((l) => typeof d?.auto?.[l] === "boolean").map((l) => [l, d.auto[l]]));
    if (Object.keys(auto).length) o.auto = auto;
    if (!o.ru.title) throw new Error("Заголовок на русском обязателен");
    if (o.img && !IMG.test(o.img)) throw new Error("Картинка — загрузкой или ссылкой https://");
    return o;
  };
  const news = {
    list: () => db.all("select id, data, pub, ts, at from news order by ts desc, id desc").map((r) => ({ id: r.id, pub: !!r.pub, ts: r.ts, at: r.at, ...json(r.data, {}) })),
    save(id, d, by) {
      const o = cleanNews(d), ts = Number(d?.ts) > 0 ? Number(d.ts) : now();
      /* Адрес статьи не теряется, если правка пришла без него: на него уже ведут ссылки. */
      if (id) {
        const prev = json(db.get("select data from news where id = ?", id)?.data, {});
        if (!o.slug && prev.slug) o.slug = prev.slug;
        /* Обложки языков панель не присылает: правка текста их не теряет. Новая общая картинка из панели — главнее. */
        for (const l of LANGS) if (prev[l]?.img && !("img" in (d?.[l] || {})) && (!o.img || o.img === prev.img)) o[l].img = prev[l].img;
      }
      if (o.slug && db.all("select id, data from news").some((r) => r.id !== Number(id) && json(r.data, {}).slug === o.slug)) throw new Error("Такой адрес уже у другой статьи");
      if (id) db.run("update news set data = ?, ts = ?, at = ? where id = ?", JSON.stringify(o), ts, now(), id);
      else id = Number(db.run("insert into news(data, pub, ts, at) values(?, 0, ?, ?)", JSON.stringify(o), ts, now()).lastInsertRowid);
      changed(); note(by, `Сохранил новость «${o.ru.title}»`);
      return id;
    },
    publish(id, on, by) { db.run("update news set pub = ? where id = ?", on ? 1 : 0, id); changed(); note(by, `${on ? "Опубликовал" : "Снял"} новость № ${id}`); },
    remove(id, by) { db.run("delete from news where id = ?", id); changed(); note(by, `Удалил новость № ${id}`); },
  };
  const seo = {
    all: () => Object.fromEntries(db.all("select k, t, d from seo").map((r) => [r.k, { t: r.t, d: r.d }])),
    save(map, by) {
      db.tx(() => { for (const [k, v] of Object.entries(map || {})) {
        const [l, p] = k.split(":");
        if (!LANGS.includes(l) || !PAGES.includes(p)) continue;
        const t = cut(v?.t, 120), d = cut(v?.d, 300);
        if (t || d) db.run("insert into seo(k, t, d) values(?, ?, ?) on conflict(k) do update set t = excluded.t, d = excluded.d", k, t, d); else db.run("delete from seo where k = ?", k);
      } });
      changed(); note(by, "Поменял заголовки страниц");
    },
  };
  const contacts = {
    get: () => Object.fromEntries(CONTACT_KEYS.map((k) => [k, getS("ct." + k)])),
    save(c, by) {
      const map = cut(c?.map, 1000);
      if (map && !/^https:\/\/(www\.)?(google\.com\/maps\/embed|yandex\.(ru|uz|com)\/map-widget)/.test(map)) throw new Error("Карта: адрес из «Поделиться → Встроить карту» Google или из конструктора Яндекс Карт (https://yandex.ru/map-widget/…)");
      const social = cut(c?.social, 300);
      if (social && !/^https:\/\//.test(social)) throw new Error("Соцсеть — ссылкой https://");
      for (const k of CONTACT_KEYS) setS("ct." + k, k === "map" ? map : k === "social" ? social : cut(c?.[k], 300));
      changed(); note(by, "Поменял контакты на сайте");
    },
  };

  /* Препарат из портфеля — на языке посетителя: поле, которое в панели не
     трогали (оно как в catalog.mjs), берёт перевод из catalog-tr.mjs,
     исходный снимок упаковки — отрисованную на этом языке. */
  const CAT = new Map(CATALOG.map((c) => [c.key, c]));
  /* У поля портфеля, которого в панели не трогали, перевод уже есть. */
  const catTr = (key) => (k, v) => { const c = key && CAT.get(key); return !!(c && c[k] === v && CATALOG_TR[key]?.uz?.[k]); };
  function localProduct({ tr: auto, ...p }, key, lang) {
    const c = key && CAT.get(key), tr = c && CATALOG_TR[key]?.[lang], own = auto?.[lang];
    if (!tr && !own) return p;
    const o = { ...p };
    if (tr) for (const [k, v] of Object.entries(tr)) if (v && o[k] === c[k]) o[k] = v;
    /* Перевод из панели (translate.mjs) — для полей, которые там правили. */
    if (own) for (const [k, v] of Object.entries(own)) if (v) o[k] = v;
    if (!c) return o;
    const base = c.img ? `/protos/chechfarm/products/${key}-960.webp` : "";
    if (base && o.img === base) o.img = packImg(key, lang, base);
    return o;
  }
  /* То, что сервер кладёт в страницу (K.live): только опубликованное. */
  function live(lang) {
    return {
      prod: products.list().filter((p) => p.pub).map(({ sort, dose, key, ...p }) => { const o = localProduct(p, key, lang); return CERT_OF[key] ? { ...o, rc: CERT_OF[key] } : o; }),
      /* Статья открывается своей страницей (url), текст в страницу не кладём. */
      news: news.list().filter((n) => n.pub).map((n) => { const l = hasLang(n, lang) ? lang : "ru"; return { id: n.id, pub: true, ts: n.ts, img: imgOf(n, l), title: n[l]?.title || n.ru.title, url: articlePath(l, slugOf(n)) }; }),
      contacts: contacts.get(),
    };
  }
  /* Тексты и блоки страниц из панели (site-text.mjs): правка — на язык и
     страницу, страница «*» — шапка и подвал; скрытые блоки — на страницу. */
  const pageOk = (p) => p === "*" || PAGES.includes(p);
  const site = {
    texts: (lang, page) => Object.fromEntries(db.all("select h, v from site_text where lang in ('*', ?) and page in ('*', ?)", lang, page).map((r) => [r.h, r.v])),
    own: (lang, page) => db.all("select h, v, def, auto from site_text where lang in ('*', ?) and page = ?", lang, page),
    /* Перевод правки на другой язык (сервер, translateTexts): пишется с auto = 1,
       ручную правку этого языка не трогает. v пустое — убрать прежний перевод. */
    setAuto(lang, page, h, v, def) {
      if (!LANGS.includes(lang) || !pageOk(page) || !/^[0-9a-f]{12}$/.test(h)) return false;
      const was = db.get("select auto from site_text where lang = ? and page = ? and h = ?", lang, page, h);
      if (was && !was.auto) return false;
      v = cut(v, 1200).replace(/\s+/g, " ");
      if (v && v !== def) db.run("insert into site_text(lang, page, h, v, def, auto) values(?, ?, ?, ?, ?, 1) on conflict(lang, page, h) do update set v = excluded.v, def = excluded.def, auto = 1", lang, page, h, v, cut(def, 1200));
      else if (was) db.run("delete from site_text where lang = ? and page = ? and h = ?", lang, page, h);
      changed(); return true;
    },
    hidden: (page) => getS("site.hide." + page).split(",").filter(Boolean),
    order: (page) => getS("site.order." + page).split(",").filter(Boolean),
    /* Свои блоки страницы (custom-blocks.mjs), на все языки сразу. */
    custom(page) { try { const v = JSON.parse(getS("site.custom." + page) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; } },
    saveCustom(page, list, by) {
      if (!PAGES.includes(page)) throw new Error("Нет такой страницы");
      const before = site.custom(page), next = cleanBlocks(list);
      setS("site.custom." + page, JSON.stringify(next));
      const was = new Set(before.map((b) => b.id)), now_ = new Set(next.map((b) => b.id));
      const add = next.filter((b) => !was.has(b.id)).map((b) => titleOf(b)), del = before.filter((b) => !now_.has(b.id)).map((b) => titleOf(b));
      changed(); note(by, `Свои блоки страницы «${page}»: ${add.length ? "добавил «" + add.join("», «") + "»" : del.length ? "убрал «" + del.join("», «") + "»" : "поменял"}`);
      return next;
    },
    /* texts: { отпечаток: { v, def } }; пустое v — вернуть как в сборке. */
    save({ lang, page, texts, hide, images, order }, by) {
      if (!LANGS.includes(lang) || !pageOk(page)) throw new Error("Нет такой страницы");
      let n = 0;
      db.tx(() => { for (const [h, x] of Object.entries(texts || {})) {
        if (!/^[0-9a-f]{12}$/.test(h)) continue;
        const v = cut(x?.v, 1200).replace(/\s+/g, " "), def = cut(x?.def, 1200);
        const was = db.get("select v, auto from site_text where lang = ? and page = ? and h = ?", lang, page, h);
        /* Панель шлёт все тексты блока: нетронутый перевод (тот же текст) остаётся переводом. */
        if (was?.auto && was.v === v) continue;
        if (v && v !== def) db.run("insert into site_text(lang, page, h, v, def, auto) values(?, ?, ?, ?, ?, 0) on conflict(lang, page, h) do update set v = excluded.v, def = excluded.def, auto = 0", lang, page, h, v, def);
        else db.run("delete from site_text where lang = ? and page = ? and h = ?", lang, page, h);
        n++;
      }
      /* Картинки: одна на все языки, только файл, загруженный через панель. */
      for (const [h, x] of Object.entries(images || {})) {
        if (!/^i[0-9a-f]{12}$/.test(h)) continue;
        const v = String(x?.v || "");
        if (v && !UPLOADED.test(v)) throw new Error("Картинку нужно загрузить через панель");
        if (v) db.run("insert into site_text(lang, page, h, v, def) values('*', ?, ?, ?, ?) on conflict(lang, page, h) do update set v = excluded.v, def = excluded.def", page, h, v, cut(x?.def, 300));
        else db.run("delete from site_text where lang = '*' and page = ? and h = ?", page, h);
        n++;
      } });
      if (Array.isArray(order) && page !== "*") setS("site.order." + page, order.filter((x) => /^[\w-]{1,40}$/.test(x)).slice(0, 30).join(","));
      if (Array.isArray(hide) && page !== "*") setS("site.hide." + page, hide.filter((x) => /^[\w-]{1,40}$/.test(x)).slice(0, 30).join(","));
      changed(); note(by, `Поменял страницу сайта «${page === "*" ? "шапка и подвал" : page}» (${lang})${n ? `: правок ${n}` : ""}`);
    },
  };
  const seoFor = (lang, page) => db.get("select t, d from seo where k = ?", `${lang}:${page}`) || null;

  /* ── Комната инвестора ──────────────────────────────────────────── */
  const ir = {
    docs: () => db.all("select id, title, name, size, at from ir_docs order by id desc"),
    addDoc({ title, file, name, size }, by) {
      title = cut(title, 160); if (!title) throw new Error("Назовите документ");
      const id = Number(db.run("insert into ir_docs(title, file, name, size, at) values(?, ?, ?, ?, ?)", title, file, cut(name, 160), size, now()).lastInsertRowid);
      note(by, `Добавил документ инвестору «${title}»`); return id;
    },
    fileUsed: (file) => !!db.get("select 1 from ir_docs where file = ?", file),
    removeDoc(id, by) { const d = db.get("select title, file from ir_docs where id = ?", id); db.run("delete from ir_docs where id = ?", id); note(by, `Удалил документ инвестору «${d?.title || id}»`); return d?.file || ""; },
    links: () => db.all("select l.token, l.name, l.org, l.lang, l.created_at, l.created_by, l.revoked, l.last_at, (select count(*) from ir_views v where v.token = l.token) views from ir_links l order by l.created_at desc").map((l) => ({ ...l, url: `${publicUrl}/room/${l.token}` })),
    addLink({ name, org, lang }, by) {
      name = cut(name, 120); if (!name) throw new Error("Кому ссылка: имя инвестора");
      const tk = token(18);
      db.run("insert into ir_links(token, name, org, lang, created_at, created_by) values(?, ?, ?, ?, ?, ?)", tk, name, cut(org, 160), LANGS.includes(lang) ? lang : "ru", now(), by);
      note(by, `Выдал ссылку в комнату инвестора: ${name}`);
      return `${publicUrl}/room/${tk}`;
    },
    revoke(tk, by) { const l = db.get("select name from ir_links where token = ?", tk); db.run("update ir_links set revoked = 1 where token = ?", tk); note(by, `Закрыл ссылку инвестора: ${l?.name || ""}`); },
    views: (tk) => db.all("select v.at, v.ip, d.title from ir_views v left join ir_docs d on d.id = v.doc_id where v.token = ? order by v.id desc limit 200", tk),
    /* Открытие по ссылке: живая ссылка → список документов, каждое открытие — в журнал. */
    open(tk, docId, ip) {
      const l = db.get("select * from ir_links where token = ? and revoked = 0", cut(tk, 40));
      if (!l) return null;
      db.run("insert into ir_views(token, doc_id, at, ip) values(?, ?, ?, ?)", l.token, docId || null, now(), cut(ip, 60));
      db.run("update ir_links set last_at = ? where token = ?", now(), l.token);
      if (docId) return { link: l, doc: db.get("select * from ir_docs where id = ?", docId) };
      return { link: l, docs: ir.docs() };
    },
  };

  /* ── Сводка и журнал ────────────────────────────────────────────── */
  function summary(user) {
    const rows = db.all("select kind, status, at, owner_id from leads where status != 'spam' order by id desc limit 2000").filter((l) => seesKind(user, l.kind));
    const day = now() - 864e5, week = now() - 7 * 864e5;
    return {
      fresh: rows.filter((l) => l.status === "new").length,
      noOwner: rows.filter((l) => !l.owner_id && l.status !== "done").length,
      day: rows.filter((l) => l.at > day).length,
      week: rows.filter((l) => l.at > week).length,
      byKind: Object.fromEntries(Object.keys(KINDS).map((k) => [k, rows.filter((l) => l.kind === k && l.at > week).length])),
      products: db.get("select count(*) n from products where pub = 1").n,
      news: db.get("select count(*) n from news where pub = 1").n,
      todo: [
        !getS("tg.token") && "Подключить Telegram-бота",
        !crmCfg().kind && "Подключить amoCRM или Bitrix24",
        !getS("ct.phone") && !getS("ct.email") && "Заполнить контакты на сайте",
        !db.get("select 1 from products where pub = 1") && "Опубликовать первые продукты",
        db.get("select count(*) n from accounts where status = 'pending'").n && `Проверить партнёров: ${db.get("select count(*) n from accounts where status = 'pending'").n} ждут в «Партнёры и клиенты»`,
      ].filter(Boolean),
    };
  }
  const log = () => db.all("select l.at, l.who, l.t, l.lead_id, ld.no from log l left join leads ld on ld.id = l.lead_id order by l.id desc limit 300");

  return {
    botName: () => getS("tg.bot"), botHook: async () => (getS("tg.token") ? tg().hook() : null), aud, users, auth, connect, settingsView, leads, faq, products, hero, news, seo, contacts, ir, summary, log, live, seoFor, site, botProfile, catTr,
    hook, tgSecret: () => getS("tg.secret"), counters: () => ({ metrika: getS("seo.metrika"), yandex: getS("seo.yandex"), google: getS("seo.google") }),
    version: () => version, leadText, seoPing, modified: () => Number(getS("seo.modified")) || 0,
    cards: makeCards({ db, note, now, publicUrl }),
  };
}
