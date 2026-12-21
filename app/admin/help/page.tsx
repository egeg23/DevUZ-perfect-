import { HelpView } from "@/components/admin/help-view";
import { isHelpLocale, type HelpLocale } from "@/content/admin-help";
import { requireStaff } from "@/lib/admin/guard";
import { canWatchHelpVideo } from "@/lib/admin/help-video-rules";
import { signedHelpVideoUrl } from "@/lib/admin/help-video-link";
import { listHelpVideos } from "@/lib/admin/help-videos";
import { isRole, type Role } from "@/lib/admin/roles";

export const dynamic = "force-dynamic";

/**
 * Инструкции к панели.
 *
 * Видят все, но каждый — только про свои разделы и своими словами: у пункта
 * может быть отдельный текст для менеджера, руководителя и владельца.
 * Описание раздела, куда человека всё равно не пустят, вызывает вопросы, а
 * не снимает их. Порядок тот же, что в меню, чтобы читать можно было сверху
 * вниз, сверяясь с экраном.
 *
 * У каждого раздела и пункта свой якорь: на него ведут кнопка «Как
 * пользоваться разделом» в шапке и «?» у блоков внутри разделов.
 *
 * Владелец может открыть инструкцию глазами руководителя или менеджера
 * (`?as=`): проверить, что команда читает, без чужого входа.
 *
 * Наверху раздела — его видео, если оно загружено (lib/admin/help-videos.ts),
 * наверху страницы — вводное: кнопка «Как пользоваться разделом» приводит
 * сначала к видео, а под ним — к тексту.
 *
 * По умолчанию — на языке панели сотрудника (если инструкция на нём уже
 * есть). Другой язык — ссылкой `?lang=`: ею удобно поделиться с новым
 * сотрудником.
 */
export default async function HelpPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string; as?: string }>;
}) {
  const staff = await requireStaff();
  const { lang, as } = await searchParams;
  const locale: HelpLocale = isHelpLocale(lang)
    ? lang
    : isHelpLocale(staff.panel_locale)
      ? staff.panel_locale
      : "ru";

  // Смотреть глазами другой роли может только владелец: у него и так видно всё.
  const role: Role = staff.role === "admin" && as && isRole(as) ? as : staff.role;

  // Ссылка на файл — подписанная: куски видео идут без проверки входа и базы,
  // права уже проверены здесь (lib/admin/help-video-link.ts).
  const videos = (await listHelpVideos())
    .filter((video) => canWatchHelpVideo(staff, video.section))
    .map((video) => ({
      id: video.id,
      section: video.section,
      locale: video.locale,
      src: signedHelpVideoUrl(video),
    }));
  return <HelpView staff={staff} locale={locale} role={role} videos={videos} />;
}
