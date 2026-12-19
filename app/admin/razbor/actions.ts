"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";

import { isDeleteWord } from "@/content/admin-panel/razbor";
import { record } from "@/lib/admin/audit";
import { requestIp, requireStaff } from "@/lib/admin/global-guard";
import { announceRazbors } from "@/lib/razbor/announce";
import { checkSitemap } from "@/lib/seo/sitemap-check";
import { shootableCodes } from "@/lib/razbor/evidence";
import {
  publish,
  razborById,
  reject,
  remove,
  saveArticles,
  unpublish,
  type RazborArticle,
  type RazborPaths,
} from "@/lib/razbor/store";

/**
 * Публикует и отклоняет только владелец.
 *
 * Разбор выходит под именем студии и критикует чужую работу. Решение
 * «это можно показывать» — не редакторская мелочь, а то, за что потом
 * отвечает владелец лично, поэтому право проверяется здесь, а не тем, что
 * кнопку кому-то не видно.
 */
async function owner() {
  const staff = await requireStaff();
  if (staff.role !== "admin") redirect("/admin");
  return staff;
}

/**
 * Сбросить кэш страниц, которых касается изменение.
 *
 * Это половина ответа на «нажал опубликовать, а ничего не появилось».
 * Вторая половина была в самом маршруте разбора, который до этого знал
 * только адреса, известные на сборке. Здесь — список того, что показывает
 * разбор читателю: сам разбор на двух языках, оба списка раздела и карта
 * сайта, по которой за ним придёт поисковик.
 */
function refresh(paths: RazborPaths | null): void {
  revalidatePath("/admin/razbor");
  if (!paths) return;

  revalidatePath(paths.ru);
  revalidatePath(paths.uz);
  // Английская и польская версии — если сервер их уже написал
  // (lib/razbor/foreign.ts).
  if (paths.en) revalidatePath(paths.en);
  if (paths.pl) revalidatePath(paths.pl);
  revalidatePath("/ru/razbor");
  revalidatePath("/uz/razbor");
  revalidatePath("/en/razbor");
  revalidatePath("/pl/razbor");
  revalidatePath("/sitemap.xml");
}

/**
 * Позвать поисковиков к новой странице.
 *
 * Карту сайта сбрасывает `refresh`, и этого хватает Google: он ходит по
 * ней сам. Bing и Яндекс ждут пинга, а пинг до сих пор уходил только на
 * выкатке — то есть новый разбор доходил до них не в день публикации, а в
 * день следующего деплоя.
 *
 * Через `after`, потому что ответ действия — редирект в панель, и держать
 * его ради трёх попыток с повторами незачем. `after` отрабатывает и после
 * `redirect`, это его описанное поведение, а не совпадение.
 *
 * Сбой пинга не роняет публикацию: страница уже на сайте и уже в карте.
 * Молча он при этом не пропадает — иначе «почему Яндекс не видит разбор»
 * пришлось бы выяснять с нуля.
 */
function announce(): void {
  after(async () => {
    try {
      const done = await announceRazbors();
      if (done.state === "bad-input") {
        console.error(`IndexNow: ${done.why}`);
      } else if (done.state === "sent" && !done.report.ok) {
        console.error(`IndexNow: ${done.report.status ?? "нет ответа"} — ${done.report.text}`);
      }
    } catch (error) {
      console.error(`IndexNow: ${error instanceof Error ? error.message : String(error)}`);
    }
  });
}

export async function publishAction(formData: FormData) {
  const staff = await owner();
  const id = String(formData.get("razbor") ?? "");

  const result = await publish(id);
  await record("razbor.published", {
    actorStaffId: staff.id,
    targetType: "razbor",
    targetId: id,
    ip: await requestIp(),
    meta: { ok: result.ok },
  });

  refresh(result.ok ? result.paths : null);
  if (result.ok) announce();
  // В адрес — код; текст на языке панели подбирает страница
  // (content/admin-panel/razbor.ts).
  if (!result.ok) redirect(`/admin/razbor?r=${result.why}`);

  // Убедиться, что обе страницы уже в живой карте сайта (правило владельца,
  // 19.10.2026), — до ответа: владелец видит итог сразу, а не в логе. Две
  // попытки с паузой в три секунды, а не три по двадцать, как у смены:
  // здесь человек ждёт ответа кнопки.
  const map = await checkSitemap([result.paths.ru, result.paths.uz], 2, 3000);
  if (map.ok === true) redirect("/admin/razbor?r=ok");
  const detail = map.ok === false ? map.missing.join(" ") : map.why;
  redirect(`/admin/razbor?r=${map.ok === false ? "nomap" : "nomapcheck"}&d=${encodeURIComponent(detail.slice(0, 300))}`);
}

export async function rejectAction(formData: FormData) {
  const staff = await owner();
  const id = String(formData.get("razbor") ?? "");
  const why = String(formData.get("reason") ?? "");

  const paths = await reject(id, why);
  await record("razbor.rejected", {
    actorStaffId: staff.id,
    targetType: "razbor",
    targetId: id,
    ip: await requestIp(),
    meta: { reason: why.slice(0, 200) },
  });

  refresh(paths);
  redirect("/admin/razbor");
}

/** Снять с публикации: страница уходит с сайта, разбор остаётся в истории. */
export async function unpublishAction(formData: FormData) {
  const staff = await owner();
  const id = String(formData.get("razbor") ?? "");

  const paths = await unpublish(id);
  await record("razbor.unpublished", {
    actorStaffId: staff.id,
    targetType: "razbor",
    targetId: id,
    ip: await requestIp(),
    meta: {},
  });

  refresh(paths);
  redirect("/admin/razbor?r=unpublished");
}

/**
 * Удаление требует слова «удалить» в поле рядом.
 *
 * Не из любви к обрядам: удаление сносит и отпечаток адреса, то есть
 * возвращает разобранный сайт в очередь ночной смены. Такое не должно
 * случаться от промаха мимо соседней кнопки.
 */
export async function deleteAction(formData: FormData) {
  const staff = await owner();
  const id = String(formData.get("razbor") ?? "");
  const confirm = String(formData.get("confirm") ?? "");

  // Слово — на языке панели того, кто удаляет: «удалить», «o‘chirish»,
  // «usuń». Принимается любое из трёх — язык мог смениться между загрузкой
  // страницы и нажатием.
  if (!isDeleteWord(confirm)) redirect("/admin/razbor?r=confirm");

  const paths = await remove(id);
  await record("razbor.deleted", {
    actorStaffId: staff.id,
    targetType: "razbor",
    targetId: id,
    ip: await requestIp(),
    meta: {},
  });

  refresh(paths);
  redirect("/admin/razbor?r=deleted");
}

/**
 * Абзацы из текстового поля.
 *
 * Разделитель — пустая строка, а не перевод строки: абзац разбора живёт
 * длиной в несколько предложений, и автоперенос в поле не должен резать его
 * на куски.
 */
function paragraphs(value: FormDataEntryValue | null): string[] {
  return String(value ?? "")
    .split(/\n\s*\n/)
    .map((block) => block.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

/**
 * Находки из формы.
 *
 * Поля пронумерованы, пустой заголовок означает «этой находки больше нет» —
 * так удаляется находка и так же добавляется новая в пустых полях внизу.
 *
 * Код выбирается списком: он привязывает к находке снимок того места на
 * сайте, о котором она говорит. Присланный код сверяется со списком, а не
 * берётся как есть, — форма приходит из браузера, то есть из рук кого
 * угодно, и чужой код поставил бы под находкой снимок другого места с
 * уверенной подписью из правил.
 */
function findingsFrom(formData: FormData, locale: "ru" | "uz") {
  const known = new Set(shootableCodes());
  const out: { code?: string; title: string; impact: string; fix: string }[] = [];

  for (let i = 0; i < 40; i++) {
    const title = String(formData.get(`${locale}.finding.${i}.title`) ?? "").trim();
    if (!title) continue;
    const code = String(formData.get(`${locale}.finding.${i}.code`) ?? "").trim();
    out.push({
      ...(known.has(code) ? { code } : {}),
      title,
      impact: String(formData.get(`${locale}.finding.${i}.impact`) ?? "").trim(),
      fix: String(formData.get(`${locale}.finding.${i}.fix`) ?? "").trim(),
    });
  }

  return out;
}

function articleFrom(formData: FormData, locale: "ru" | "uz", previous: RazborArticle): RazborArticle {
  return {
    title: String(formData.get(`${locale}.title`) ?? "").trim(),
    description: String(formData.get(`${locale}.description`) ?? "").trim(),
    // Подпись и запрос собирает код из ниши и города — руками их не трогаем.
    // Запрос задаёт адрес страницы, а адрес опубликованного разбора уже
    // стоит в поиске.
    label: previous.label,
    query: previous.query,
    intro: paragraphs(formData.get(`${locale}.intro`)),
    findings: findingsFrom(formData, locale),
    outcome: paragraphs(formData.get(`${locale}.outcome`)),
    price: previous.price,
  };
}

export async function saveAction(formData: FormData) {
  const staff = await owner();
  const id = String(formData.get("razbor") ?? "");

  const row = await razborById(id);
  if (!row || !row.ru || !row.uz) {
    redirect("/admin/razbor?r=missing");
  }

  const next = {
    ru: articleFrom(formData, "ru", row.ru),
    uz: articleFrom(formData, "uz", row.uz),
  };

  // Пустой заголовок или меньше трёх находок — это уже не разбор. Проверка
  // здесь, а не в браузере: `required` на поле обходится, серверное действие
  // — нет.
  const thin = (["ru", "uz"] as const).find(
    (locale) => !next[locale].title || next[locale].findings.length < 3,
  );
  if (thin) {
    // Версии нужен заголовок и хотя бы три находки.
    redirect(`/admin/razbor/${id}?r=thin&d=${thin}`);
  }

  const result = await saveArticles(id, next);
  await record("razbor.edited", {
    actorStaffId: staff.id,
    targetType: "razbor",
    targetId: id,
    ip: await requestIp(),
    meta: { ok: result.ok },
  });

  if (!result.ok) {
    redirect(`/admin/razbor/${id}?r=${result.why}${result.detail ? `&d=${encodeURIComponent(result.detail)}` : ""}`);
  }

  refresh(result.paths);
  revalidatePath(`/admin/razbor/${id}`);
  redirect("/admin/razbor?r=saved");
}
