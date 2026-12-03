import type { Metadata } from "next";

import { ORDER_ID, SELLER_AI_SHOP_PATH, SELLER_AI_URL, orderTitle } from "@/lib/seller-ai/shop";
import { fetchOrder } from "@/lib/seller-ai/shop-store";

import { Footer, PRIVACY_PATH, SHOP_PATH, TERMS_PATH, sellerData } from "../../../docs";
import css from "../../../shop.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Оплата Seller AI · Claudery", robots: { index: false, follow: false } };

const rub = (n: number) => `${n.toLocaleString("ru-RU", { maximumFractionDigits: 2 })} ₽`;

/**
 * Оплата заказа Seller AI в магазине Claudery. Что и за сколько — только из
 * заказа у Seller AI (`fetchOrder`): в ссылке лишь номер. «Оплатить» —
 * POST `…/go`: счёт Platega магазина Claudery и сразу туда.
 */
export default async function SellerAiPay({ params, searchParams }: { params: Promise<{ ref: string }>; searchParams: Promise<{ pay?: string }> }) {
  const [{ ref }, q, seller] = await Promise.all([params, searchParams, sellerData()]);
  const order = ORDER_ID.test(ref) ? await fetchOrder(ref) : null;
  const failed = q.pay === "pay_failed";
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
            <a className={css.topLink} href={SELLER_AI_SHOP_PATH}>
              Тарифы Seller AI
            </a>
          </div>
          <div className={css.heroText}>
            <p className={css.kicker}>Оплата заказа</p>
            <h1 className={css.title}>{order ? orderTitle(order) : "Заказ не найден"}</h1>
          </div>
        </div>
      </header>
      <main>
        <section className={css.section}>
          {!order ? (
            <p className={css.lead}>
              Ссылка устарела или заказа нет. Оформите тариф заново в <a href={`${SELLER_AI_URL}/pricing`}>кабинете Seller AI</a>.
            </p>
          ) : order.status === "CONFIRMED" ? (
            <p className={css.lead}>
              Заказ уже оплачен. <a href={`${SELLER_AI_URL}/payment/return?pid=${order.ref}`}>Вернуться в Seller AI</a>
            </p>
          ) : order.status !== "PENDING" ? (
            <p className={css.lead}>
              Заказ закрыт. Оформите тариф заново в <a href={`${SELLER_AI_URL}/pricing`}>кабинете Seller AI</a>.
            </p>
          ) : (
            <article className={css.card}>
              <p className={css.note}>Seller AI, ИИ-сотрудники для продавцов маркетплейсов. После оплаты тариф включится в вашем кабинете сам.</p>
              <p className={css.price}>
                {rub(order.amountRub)}
                <small>к оплате по СБП</small>
              </p>
              {failed ? <p className={css.note}>Счёт сейчас не выставился. Попробуйте ещё раз через минуту.</p> : null}
              <form method="post" action={`${SELLER_AI_SHOP_PATH}/pay/${order.ref}/go`}>
                <button className={css.buy} type="submit">
                  Оплатить
                </button>
              </form>
              <p className={css.docs}>
                Нажимая «Оплатить», вы принимаете <a href={TERMS_PATH}>пользовательское соглашение</a> и{" "}
                <a href={PRIVACY_PATH}>политику конфиденциальности</a> магазина.
              </p>
            </article>
          )}
        </section>
      </main>
      <div className={css.foot}>
        <Footer s={seller} />
      </div>
    </div>
  );
}
