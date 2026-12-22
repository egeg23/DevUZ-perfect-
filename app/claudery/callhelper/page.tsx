import type { Metadata } from "next";

import { CALLHELPER_CABINET_PATH, CALLHELPER_OFFER_PATH, CALLHELPER_PAGE_PATH } from "@/content/callhelper-page";
import { CALLHELPER_PRIVACY_PATH } from "@/content/callhelper-privacy";
import { company } from "@/content/company";
import { CALLHELPER_PAY_ON, PAY_MONTHS } from "@/lib/callhelper/billing";
import { CALLHELPER_TARIFFS, packsText, CALLHELPER_TRIAL, CALLHELPER_WOW } from "@/lib/callhelper/tariffs";

import { Footer, SHOP_PATH, sellerData } from "../docs";
import css from "../shop.module.css";
import { ShopBuy } from "./buy";
import { WowLeft } from "./wow-left";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "DevUz CallHelper: подписка для колл-центров · Claudery",
  description: "Подписка на DevUz CallHelper, ИИ-суфлёр для операторов колл-центра: тарифы за оператора в месяц, оплата по СБП, кабинет руководителя открывается после оплаты.",
  alternates: { canonical: "/claudery/callhelper" },
};

const rub = (n: number) => `${n.toLocaleString("ru-RU")} ₽`;

/** Что входит в подписку: только то, что сервис правда делает. */
const PERKS = [
  "Подсказки оператору во время звонка: что сказать дальше и как ответить на возражение",
  "Расширение для Chrome: работает с веб-телефоном и программой для звонков",
  "Готовые сценарии разговора для 30 ниш и свой сценарий компании",
  "Кабинет руководителя: звонки, минуты, ошибки и оценка каждого оператора",
];

/** Сверх обычных тарифов у «WOW» — по оферте, раздел 6. */
const WOW_PERKS = [
  "Подсказки с опытом ниши: приёмы, которые сработали у операторов других компаний той же ниши, без их названий и имён",
  "Сохранение реплик операторов можно отключить через поддержку",
];

/**
 * Подписка DevUz CallHelper в магазине Claudery (владелец, 02.12.2026:
 * «Подключаем оплату тарифов. Нам платежа одобрила, но оплата должна идти
 * через Claude станицу нашу»): Platega одобрила магазин devuz.studio/claudery,
 * поэтому тариф покупают здесь. Цены и минуты — из lib/callhelper/tariffs.ts,
 * своих чисел на странице нет. Подписку покупатель правда получает: после
 * оплаты кабинет и ключ операторам заводятся сами.
 */
export default async function CallHelperShop() {
  const seller = await sellerData();
  const offer = `/ru/${CALLHELPER_OFFER_PATH}`;
  const privacy = `/ru/${CALLHELPER_PRIVACY_PATH}`;
  return (
    <div className={css.page}>
      <header className={css.hero}>
        <div className={css.wrap}>
          <div className={css.top}>
            <a className={css.brand} href={SHOP_PATH} style={{ color: "inherit", textDecoration: "none" }}>
              <span className={css.mark} aria-hidden>
                ✦
              </span>
              Claudery
            </a>
            <a className={css.topLink} href={`/ru/${CALLHELPER_PAGE_PATH}`}>
              О сервисе
            </a>
          </div>
          <div className={css.heroText}>
            <p className={css.kicker}>Подписка для колл-центров</p>
            <h1 className={css.title}>
              DevUz CallHelper <span>ИИ-суфлёр в звонке</span>
            </h1>
            <p className={css.lead}>
              Подписка на месяц и больше, за каждое место оператора. После оплаты личный кабинет и ключ для операторов появляются сами. Бесплатно попробовать: {CALLHELPER_TRIAL.days} дня и {CALLHELPER_TRIAL.minutes} минут.
            </p>
          </div>
        </div>
      </header>

      <main>
        <section className={css.catalog} aria-label="Тарифы">
          <div className={css.grid}>
            {CALLHELPER_TARIFFS.map((t) => (
              <article key={t.key} className={`${css.card} ${css.chCard}`}>
                <div className={css.cardHead}>
                  <span className={css.logo} aria-hidden>
                    CH
                  </span>
                  <h2 className={css.name}>Тариф «{t.name}»</h2>
                </div>
                <p className={css.note}>{t.minutes.toLocaleString("ru-RU")} минут разговора на место в месяц</p>
                <ul className={css.perks}>
                  {PERKS.map((k) => (
                    <li key={k}>{k}</li>
                  ))}
                </ul>
                <p className={css.price}>
                  {rub(t.rub)}
                  <small>за место в месяц</small>
                </p>
                <a className={css.buy} href="#buy">
                  Купить
                </a>
              </article>
            ))}
            {/* Третий тариф (владелец, 02.12.2026: «Сделай третий, но он
                открывается из под замка после 5000 минут у компании»):
                кнопки покупки нет, в форме его тоже нет. */}
            <article className={`${css.card} ${css.chCard} ${css.locked}`} aria-label={`Тариф «${CALLHELPER_WOW.name}», закрыт`}>
              <div className={css.cardHead}>
                <span className={css.logo} aria-hidden>
                  🔒
                </span>
                <h2 className={css.name}>Тариф «{CALLHELPER_WOW.name}»</h2>
              </div>
              <p className={css.note}>{CALLHELPER_WOW.minutes.toLocaleString("ru-RU")} минут разговора на место в месяц</p>
              <ul className={css.perks}>
                {[...PERKS, ...WOW_PERKS].map((k) => (
                  <li key={k}>{k}</li>
                ))}
              </ul>
              <p className={css.price}>
                {rub(CALLHELPER_WOW.rub)}
                <small>за место в месяц</small>
              </p>
              <span className={css.buy} aria-disabled="true">
                🔒 Откроется после {CALLHELPER_WOW.afterMinutes.toLocaleString("ru-RU")} минут у компании
              </span>
              <WowLeft />
              <p className={css.lockNote}>
                Минуты считаются по всем операторам компании. Когда наберёте, напишите в поддержку, и мы подключим тариф.
              </p>
            </article>
          </div>
          <p className={css.docs}>Сверх пакета ничего не начисляется: минуты кончились, докупаете пакет в кабинете, он действует до конца месяца ({packsText()}).</p>
        </section>

        <section id="buy" className={css.section}>
          <h2 className={css.h2}>Оформить подписку</h2>
          {CALLHELPER_PAY_ON ? (
            <ShopBuy
              tariffs={CALLHELPER_TARIFFS.map((t) => ({ key: t.key, name: t.name, rub: t.rub, minutes: t.minutes }))}
              months={PAY_MONTHS}
              offerHref={offer}
              privacyHref={privacy}
              cabinetHref={`/ru/${CALLHELPER_CABINET_PATH}`}
              supportHref={company.telegramUrl}
            />
          ) : (
            <p className={css.docs}>Оплата откроется в ближайшее время.</p>
          )}
          <p className={css.docs}>
            <a href={offer}>Оферта CallHelper</a> · <a href={privacy}>Политика конфиденциальности CallHelper</a>
          </p>
        </section>
      </main>

      <div className={css.foot}>
        <Footer s={seller} />
      </div>
    </div>
  );
}
