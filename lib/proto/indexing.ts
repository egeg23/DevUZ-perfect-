/**
 * Макеты в поиске.
 *
 * Владелец, 03.12.2026: «Открой макеты и весь сайт поисковикам», «кроме админ
 * панели конечно… Но клиентскую часть - всю, целиком». До этого дня макет не
 * индексировался вовсе.
 *
 * В базе и в сборках страница макета по-прежнему лежит с noindex (это держит
 * проверка макета и тесты сборок): открывает её показ. Так закрытый паролем
 * макет, черновик и личные страницы остаются закрытыми без единой правки в
 * сотне сохранённых страниц, а откат — одна константа.
 *
 * Что открыто: страницы макета, пока он отдаётся без пароля. Что нет: форма
 * пароля (поисковику на ней нечего читать), страница, открытая паролем или
 * пропуском, КП клиенту со сроком и ценой и демо-админка.
 *
 * В карте сайта макетов нет: через сутки после отправки макет закрывается
 * паролем (lib/proto/auto-close), и карта каждый день отдавала бы поисковику
 * адреса, которые назавтра стали формой пароля. Открытый макет робот находит
 * по ссылке.
 */
export const PROTO_INDEXED = true;

/** КП клиенту и демо-админка: личное предложение и панель, а не сайт. */
const PRIVATE_PAGES = /^(?:kp|admin|panel)(?:\/|$)/;

/**
 * `search: false` — запись макета с `facts.search = false`: у клиента уже
 * работает настоящий сайт, и его копия на нашем адресе спорила бы с ним в
 * выдаче («Сияние Севера»: макет открыт без пароля, сайт — siyaniye-severa.com).
 */
export function protoIndexable(input: { path: string; locked: boolean; html: boolean; search?: boolean }): boolean {
  return PROTO_INDEXED && input.html && !input.locked && input.search !== false && !PRIVATE_PAGES.test(input.path);
}

const ROBOTS_META = /<meta\s+name=["']robots["'][^>]*>/i;
const CANONICAL = /<link\s+rel=["']canonical["'][^>]*>/i;
const OPEN_META = '<meta name="robots" content="index, follow">';

/**
 * Страница для поисковика: вместо noindex — index, и свой адрес каноническим
 * (у макета его нет: до сих пор он был не нужен). Адрес — без хвоста запроса.
 */
export function forSearch(html: string, canonical: string): string {
  let out = ROBOTS_META.test(html) ? html.replace(ROBOTS_META, OPEN_META) : html.replace(/<head[^>]*>/i, (head) => `${head}${OPEN_META}`);
  if (!CANONICAL.test(out)) {
    const link = `<link rel="canonical" href="${canonical.replace(/"/g, "&quot;")}">`;
    out = out.replace(OPEN_META, `${OPEN_META}${link}`);
  }
  return out;
}
