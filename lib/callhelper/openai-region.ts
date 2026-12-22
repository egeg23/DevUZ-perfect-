import { readFileSync } from "node:fs";
import { isIP } from "node:net";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { Reader, type CountryResponse } from "mmdb-lib";

// https://help.openai.com/en/articles/5347006 (2026-12-19).
// Украину с региональными исключениями база уровня страны не различает.
const supported = new Set(`
  AL DZ AF AX AD AO AG AR AM AW AU AT AZ BS BH BD BB BE BZ BM BJ BT BO BA BW BR BN BG BF BI
  CV KH CM CA KY CF TD CL CO KM CG CD CR CI HR CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET
  FO FJ FI FR GF PF TF GA GM GE DE GH GR GD GL GT GP GN GW GY HT VA HN HU IS IN ID IQ IE IL IT
  JM JP JO KZ KE KI KW KG LA LV LB LS LR LY LI LT LU MG MW MY MV ML MT MH MQ MR MU YT MX FM
  MD MC MN ME MA MZ MM NA NR NP NL NC NZ NI NE NG MK NO OM PK PW PS PA PG PY PE PH PL PT QA
  RE RO RW BL SH KN LC MF PM VC WS SM ST SA SN RS SC SL SG SK SI SB SO ZA KR SS ES LK SR SE
  CH SD SJ TW TJ TZ TH TL TG TO TT TN TR TM TV UG AE GB US UY UZ VU VN WF YE ZM ZW
`.trim().split(/\s+/));

/** Разрешён ли OpenAI в стране: то же, что решает openAiRegion, но по коду страны. */
export const openAiCountry = (code: string): boolean => supported.has(code);

/** Где вместо OpenAI фразы пишет модель Яндекса (yandex-ai.ts). Прочие страны без OpenAI — только сценарий. */
export const yandexCountry = (code: string): boolean => code === "RU" || code === "BY";

let countries: Reader<CountryResponse> | undefined;

/** Код страны подключения или пустая строка. nginx перезаписывает X-Real-IP адресом соединения. Заголовки XFF и страны клиента не используем. */
export function countryOf(headers: Headers): string {
  const ip = headers.get("x-real-ip");
  if (!ip || !isIP(ip)) return "";
  try {
    countries ??= new Reader<CountryResponse>(gunzipSync(readFileSync(join(process.cwd(), "lib/callhelper/user-country.mmdb.gz"))));
    return countries.get(ip)?.country?.iso_code ?? "";
  } catch {
    return "";
  }
}

/** Без локальной базы не разрешаем OpenAI и не отправляем адрес во внешние сервисы. */
export function openAiRegion(headers: Headers): string | null {
  const country = countryOf(headers);
  return supported.has(country) ? country : null;
}
