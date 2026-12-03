import type { Metadata } from "next";

import { SELLER_AI_ADDONS, SELLER_AI_PLANS } from "@/content/seller-ai-shop";
import { SELLER_AI_URL } from "@/lib/seller-ai/shop";
import { sellerPrices } from "@/lib/seller-ai/shop-store";

import { Footer, SHOP_PATH, sellerData } from "../docs";
import css from "../shop.module.css";

export const revalidate = 600;
export const metadata: Metadata = {
  title: "Seller AI: подписка для продавцов маркетплейсов · Claudery",
  description: "Подписка на Seller AI, ИИ-сотрудников для продавцов Wildberries и Ozon: тарифы ECO, Pro и Business, дополнения, оплата по СБП.",
  alternates: { canonical: "/claudery/seller-ai" },
};

const rub = (n: number) => `${n.toLocaleString("ru-RU")} ₽`;

/**
 * Подписка Seller AI в магазине Claudery (владелец, 03.12.2026: «тарифы
 * селлер аи выведи также через форму оплаты через клодыри, также как мы
 * сделали с callhelper»). Цены — из каталога Seller AI, своих чисел нет.
 * Купить можно только из своего кабинета Seller AI: подписка привязана к
 * аккаунту, а цену с промокодом и скидкой считает сам Seller AI. Оплата —
 * здесь, в магазине Claudery (`/claudery/seller-ai/pay/<номер>`).
 */
export default async function SellerAiShop() {
  const [seller, prices] = await Promise.all([sellerData(), sellerPrices()]);
  const buy = (plan: string) => `${SELLER_AI_URL}/pricing?plan=${encodeURIComponent(plan)}`;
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
            <a className={css.topLink} href={SELLER_AI_URL}>
              О сервисе
            </a>
          </div>
          <div className={css.heroText}>
            <p className={css.kicker}>Подписка для продавцов маркетплейсов</p>
            <h1 className={css.title}>
              Seller AI <span>ИИ-сотрудники для Wildberries и Ozon</span>
            </h1>
            <p className={css.lead}>
              Подписка на месяц. Тариф включается в вашем кабинете Seller AI сразу после оплаты. Оформить можно из кабинета: там же применяются промокод и скидка.
            </p>
          </div>
        </div>
      </header>

      <main>
        <section className={css.catalog} aria-label="Тарифы">
          <div className={css.grid}>
            {SELLER_AI_PLANS.map((p) => (
              <article key={p.id} className={css.card}>
                <div className={css.cardHead}>
                  <span className={css.logo} aria-hidden>
                    SA
                  </span>
                  <h2 className={css.name}>Тариф «{p.name}»</h2>
                </div>
                <p className={css.note}>{p.note}</p>
                <ul className={css.perks}>
                  {p.perks.map((k) => (
                    <li key={k}>{k}</li>
                  ))}
                </ul>
                <p className={css.price}>
                  {prices?.[p.id] ? rub(prices[p.id]) : "Цена в кабинете"}
                  <small>в месяц</small>
                </p>
                <a className={css.buy} href={buy(p.id)}>
                  Купить
                </a>
              </article>
            ))}
          </div>
        </section>

        <section className={css.section} aria-label="Дополнения">
          <h2 className={css.h2}>Дополнения к подписке</h2>
          <div className={css.grid}>
            {SELLER_AI_ADDONS.map((a) => (
              <article key={a.id} className={css.card}>
                <div className={css.cardHead}>
                  <span className={css.logo} aria-hidden>
                    +
                  </span>
                  <h3 className={css.name}>{a.name}</h3>
                </div>
                <p className={css.note}>{a.note}</p>
                <p className={css.price}>
                  {prices?.[a.id] ? rub(prices[a.id]) : "Цена в кабинете"}
                  <small>в месяц</small>
                </p>
                <a className={css.buy} href={buy(a.id)}>
                  Купить
                </a>
              </article>
            ))}
          </div>
        </section>

        <section className={css.section}>
          <h2 className={css.h2}>Как купить</h2>
          <ol className={css.steps}>
            <li>
              <b>Войдите в Seller AI</b>
              <span>или зарегистрируйтесь: подписка привязывается к вашему аккаунту.</span>
            </li>
            <li>
              <b>Выберите тариф</b>
              <span>в разделе «Тарифы»; промокод и скидка применяются там же.</span>
            </li>
            <li>
              <b>Оплатите здесь, в Claudery</b>
              <span>по СБП. После оплаты тариф включается в кабинете сам.</span>
            </li>
          </ol>
        </section>
      </main>

      <div className={css.foot}>
        <Footer s={seller} />
      </div>
    </div>
  );
}
