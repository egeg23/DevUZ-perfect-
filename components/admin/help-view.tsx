import Link from "next/link";

import { HelpSearch } from "@/components/admin/help-search";
import { HelpVideoManager } from "@/components/admin/help-video";
import { AdminShell } from "@/components/admin/shell";
import {
  HELP_LOCALES,
  HELP_LOCALE_NAME,
  HELP_ORDER,
  helpCopy,
  type HelpLocale,
} from "@/content/admin-help";
import { bodyFor, helpAnchor, parseInline, sectionOfHref, type Para } from "@/lib/admin/help";
import { HELP_VIDEO_INTRO, canManageHelpVideos, helpVideoUrl, pickHelpVideo } from "@/lib/admin/help-video-rules";
import { isPolishTeam, ROLES, SECTIONS, canSee, opens, type Role, type Section } from "@/lib/admin/roles";
import type { Staff } from "@/lib/admin/session";

/**
 * Страница инструкций без входа и чтения адреса — только разметка.
 *
 * Отдельно от page.tsx, чтобы её можно было отрисовать с любой ролью и
 * языком без сессии: так проверяется, что видит новичок-менеджер, не
 * заводя тестового сотрудника.
 */

const CARD = "rounded-xl border border-line bg-surface px-5 py-4";

/** Видео к инструкции — только то, что нужно странице (lib/admin/help-videos.ts). */
export type HelpVideoView = {
  id: string;
  section: string;
  locale: string;
  /** Подписанная ссылка на файл; нет — обычная, с проверкой входа на каждый кусок. */
  src?: string;
};

export function HelpView({
  staff,
  locale,
  role,
  videos = [],
}: {
  staff: Staff;
  locale: HelpLocale;
  role: Role;
  videos?: readonly HelpVideoView[];
}) {
  const t = helpCopy(locale);
  // Загрузка — владельцу и руководителю, и только в своём виде: в «Показать
  // как менеджер» страница должна выглядеть ровно как у менеджера.
  const manages = !isPolishTeam(staff) && canManageHelpVideos(staff.role) && role === staff.role;
  const videoOf = (section: string) => {
    const video = pickHelpVideo(videos, section, locale);
    if (!video) return null;
    return (
      <figure className="mt-3 max-w-3xl">
        <video
          controls
          preload="metadata"
          playsInline
          src={video.src ?? helpVideoUrl(video.id)}
          className="aspect-video w-full rounded-lg border border-line bg-black"
        />
        {video.locale !== locale ? (
          <figcaption className="mt-1 text-xs text-faint">
            {t.video.otherLanguage.replace("{lang}", HELP_LOCALE_NAME[video.locale as HelpLocale] ?? video.locale)}
          </figcaption>
        ) : null}
      </figure>
    );
  };
  const managerOf = (section: string, title: string) =>
    manages ? (
      <HelpVideoManager
        section={section}
        title={title}
        lang={locale}
        copy={t.video}
        have={videos.filter((video) => video.section === section).map(({ id, locale: lang }) => ({ id, locale: lang }))}
      />
    ) : null;

  // Свой вид — с галочками владельца (roles.ts, opens); «Показать как …» —
  // роль как есть, без чужих галочек.
  const own = role === staff.role;
  const sees = (href: string) => (own ? opens(staff, href) : canSee(role, href));
  // Раздел открыт галочкой, а не ролью: инструкцию читаем глазами роли,
  // которой он открыт по умолчанию, — у своей роли текста к нему нет.
  const readAs = (section: Section): Role =>
    section.roles.includes(role) ? role : section.roles.includes("head") ? "head" : "admin";
  const visible = HELP_ORDER.filter(sees);
  const sectionOf = (href: string) => SECTIONS.find((s) => s.href === href);
  const query = (next: { lang?: HelpLocale; as?: Role }) => {
    const params = new URLSearchParams();
    const l = next.lang ?? locale;
    const r = next.as ?? role;
    // Язык всегда в адресе: без него откроется язык панели, а не выбранный.
    params.set("lang", l);
    if (staff.role === "admin" && r !== "admin") params.set("as", r);
    const s = params.toString();
    return `/admin/help${s ? `?${s}` : ""}`;
  };

  const renderPara = (para: Para, key: number) => (
    <p key={key} className="leading-relaxed">
      {parseInline(para).map((part, i) => {
        if (part.kind === "text") return <span key={i}>{part.text}</span>;
        if (part.kind === "bold") return <b key={i} className="font-medium text-text">{part.text}</b>;
        if (part.kind === "code") {
          return (
            <code key={i} className="break-all rounded bg-surface-2 px-1 py-0.5 font-mono text-[0.8em] text-text">
              {part.text}
            </code>
          );
        }
        if (part.href.startsWith("#")) {
          return (
            <a key={i} href={part.href} className="text-green underline-offset-2 hover:underline">
              {part.text}
            </a>
          );
        }
        // Ссылка в раздел, куда этой роли нельзя, — просто текст: редирект
        // на главную объяснил бы меньше, чем ничего.
        const target = sectionOfHref(part.href);
        if (part.href.startsWith("/admin") && (!target || !sees(target))) {
          return <span key={i}>{part.text}</span>;
        }
        return (
          <Link key={i} href={part.href} className="text-green underline-offset-2 hover:underline">
            {part.text}
          </Link>
        );
      })}
    </p>
  );

  return (
    <AdminShell staff={staff}>
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-2">
        <h1 className="text-lg font-semibold">{t.title}</h1>
        <div className="flex gap-2 text-sm">
          {HELP_LOCALES.map((code) => (
            <Link
              key={code}
              href={query({ lang: code })}
              className={code === locale ? "text-green" : "text-faint hover:text-text"}
            >
              {HELP_LOCALE_NAME[code]}
            </Link>
          ))}
        </div>
      </div>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">{t.lead}</p>

      {staff.role === "admin" ? (
        <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
          <span className="text-faint">{t.viewAs}</span>
          {ROLES.map((r) => (
            <Link key={r} href={query({ as: r })} className={r === role ? "text-green" : "text-faint hover:text-text"}>
              {t.roleNames[r]}
            </Link>
          ))}
        </div>
      ) : null}

      {/* ── Вводное видео ─────────────────────────────────────────────── */}
      {pickHelpVideo(videos, HELP_VIDEO_INTRO, locale) ? (
        <p className="mt-5 text-xs uppercase tracking-wider text-faint">{t.video.introTitle}</p>
      ) : null}
      {videoOf(HELP_VIDEO_INTRO)}
      {managerOf(HELP_VIDEO_INTRO, t.video.manageIntro)}

      {/* ── Поиск своими словами ─────────────────────────────────────── */}
      <HelpSearch
        copy={t.search}
        lang={locale}
        as={staff.role === "admin" && role !== "admin" ? role : undefined}
      />

      {/* ── Оглавление ────────────────────────────────────────────────── */}
      <nav aria-label={t.contentsTitle} className={`mt-6 ${CARD}`}>
        <p className="text-xs uppercase tracking-wider text-faint">{t.contentsTitle}</p>
        <ul className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((href) => (
            <li key={href}>
              <a href={`#${helpAnchor(href)}`} className="text-muted hover:text-green">
                {sectionOf(href)?.label[locale] ?? href}
              </a>
            </li>
          ))}
          <li>
            <a href="#channels" className="text-muted hover:text-green">
              {t.channelsTitle}
            </a>
          </li>
          <li>
            <a href="#rules" className="text-muted hover:text-green">
              {t.rulesTitle}
            </a>
          </li>
        </ul>
      </nav>

      {/* ── Разделы ───────────────────────────────────────────────────── */}
      <h2 className="mt-8 text-xs uppercase tracking-wider text-faint">{t.sectionsTitle}</h2>
      <div className="mt-3 flex flex-col gap-4">
        {visible.map((href) => {
          const entry = t.sections[href];
          const section = sectionOf(href);
          if (!entry || !section) return null;
          const items = entry.items
            .map((item) => ({ item, body: bodyFor(item, readAs(section), section.roles) }))
            .filter((x): x is { item: typeof x.item; body: readonly Para[] } => x.body !== null);
          return (
            <section
              key={href}
              id={helpAnchor(href)}
              className={`scroll-mt-28 ${CARD} target:border-green/50`}
            >
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h3 className="text-base font-semibold">{section.label[locale]}</h3>
                <Link href={href} className="text-xs text-faint hover:text-green">
                  {t.openSection} →
                </Link>
                {readAs(section) !== role ? (
                  <span className="rounded bg-gold/10 px-1.5 py-0.5 text-[11px] text-gold">{t.granted}</span>
                ) : section.roles.length === 1 ? (
                  <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[11px] text-faint">{t.ownerOnly}</span>
                ) : null}
              </div>
              <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted">{entry.what}</p>
              {videoOf(href)}
              {managerOf(href, t.video.manageSection)}

              {items.length ? (
                <ol className="mt-4 flex flex-col gap-3">
                  {items.map(({ item, body }) => (
                    <li
                      key={item.id}
                      id={helpAnchor(href, item.id)}
                      className="scroll-mt-28 rounded-lg border border-line-soft px-4 py-3 target:border-green/60 target:bg-green/5"
                    >
                      <h4 className="flex items-baseline gap-2 text-sm font-medium">
                        <a
                          href={`#${helpAnchor(href, item.id)}`}
                          aria-hidden
                          tabIndex={-1}
                          className="font-mono text-xs text-faint hover:text-green"
                        >
                          #
                        </a>
                        {item.title}
                      </h4>
                      <div className="mt-2 flex max-w-3xl flex-col gap-2 text-sm text-muted">
                        {body.map(renderPara)}
                      </div>
                    </li>
                  ))}
                </ol>
              ) : null}
            </section>
          );
        })}
      </div>

      {/* ── Telegram ──────────────────────────────────────────────────── */}
      <h2 id="channels" className="mt-10 scroll-mt-28 text-xs uppercase tracking-wider text-faint">
        {t.channelsTitle}
      </h2>
      <p className="mt-2 max-w-2xl text-sm text-muted">{t.channelsLead}</p>
      <ul className="mt-3 flex flex-col gap-3">
        {t.channels
          .filter((channel) => !channel.roles || channel.roles.includes(role))
          .map((channel) => (
            <li key={channel.name} className={CARD}>
              <div className="flex flex-wrap items-baseline gap-x-3">
                <span className="font-medium">{channel.name}</span>
                {channel.url ? (
                  <a
                    href={channel.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="font-mono text-xs text-blue-soft hover:underline"
                  >
                    {channel.url.replace("https://", "")}
                  </a>
                ) : null}
              </div>
              <p className="mt-2 text-sm leading-relaxed text-muted">{channel.what}</p>
              <ul className="mt-3 flex flex-col gap-1.5 text-sm leading-relaxed">
                {channel.how.map((step) => (
                  <li key={step} className="flex gap-2">
                    <span aria-hidden className="text-green">
                      ·
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
      </ul>

      {/* ── Правила ───────────────────────────────────────────────────── */}
      <h2 id="rules" className="mt-10 scroll-mt-28 text-xs uppercase tracking-wider text-faint">
        {t.rulesTitle}
      </h2>
      <ol className="mt-3 grid gap-3 sm:grid-cols-3">
        {t.rules.map((rule, index) => (
          <li key={rule} className={CARD}>
            <span className="font-mono text-sm text-green">0{index + 1}</span>
            <p className="mt-2 text-sm leading-relaxed">{rule}</p>
          </li>
        ))}
      </ol>

      <div className="mt-10 max-w-2xl rounded-xl border border-line-soft px-5 py-4">
        <p className="text-sm font-medium">{t.askTitle}</p>
        <p className="mt-1 text-sm leading-relaxed text-muted">{t.ask}</p>
      </div>
    </AdminShell>
  );
}
