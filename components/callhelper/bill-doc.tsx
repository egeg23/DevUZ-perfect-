import { PrintButton } from "@/components/store/print-button";
import { Container } from "@/components/ui/container";
import { CALLHELPER_OFFER_DATE } from "@/content/callhelper-offer";
import { rubWords, type BillLine, type Buyer } from "@/lib/callhelper/billing";
import type { BillDoc } from "@/lib/callhelper/billing-store";
import { taxLabel } from "@/lib/callhelper/countries";
import { appSecret } from "@/lib/secrets";

/**
 * Счёт и акт CallHelper для юрлиц и ИП: белый лист А4, как договор поручения
 * (/ru/callhelper/dpa), печать — правила #dpa в app/globals.css. Исполнитель
 * и его банк — из хранилища при показе (`app.INVOICE_RU_*`), в репозитории
 * их нет. «НДС не облагается» — как в прежних счетах этого ИП (хранилище,
 * `app.INVOICE_RU_DOCS`). Покупатель — реквизиты, которые вписал
 * руководитель кабинета (React экранирует, длина ограничена parseBuyer).
 */

const BLANK = "________________________";
const moscowDate = (iso: string) => new Date(iso).toLocaleDateString("ru-RU", { timeZone: "Europe/Moscow", day: "2-digit", month: "2-digit", year: "numeric" });
const rub = (n: number) => `${n.toLocaleString("ru-RU")},00`;

async function seller() {
  const [payee, taxId, signer, bankName, bankAccount, bik, corr] = await Promise.all(
    ["INVOICE_RU_PAYEE", "INVOICE_RU_TAX_ID", "INVOICE_RU_SIGNER", "INVOICE_RU_BANK_NAME", "INVOICE_RU_BANK_ACCOUNT", "INVOICE_RU_BANK_BIK", "INVOICE_RU_BANK_CORR"].map((k) => appSecret(k)),
  );
  return { payee, taxId, signer, bankName, bankAccount, bik, corr };
}

function buyerLine(b: Buyer): string {
  return [b.company, `${taxLabel(b.country)} ${b.inn}`, b.kpp ? `КПП ${b.kpp}` : "", b.address, b.account ? `р/с ${b.account}` : "", b.bank, b.bik ? `${b.country === "RU" ? "БИК" : "Код банка"} ${b.bik}` : ""].filter(Boolean).join(", ");
}

function LineTable({ line }: { line: BillLine }) {
  const cell = "border border-black px-2 py-1.5 align-top";
  return (
    <table className="mt-5 w-full border-collapse text-[0.9rem]">
      <thead>
        <tr>
          <th className={`${cell} w-8 text-center`}>№</th>
          <th className={`${cell} text-left`}>Наименование</th>
          <th className={`${cell} text-right`}>Кол-во</th>
          <th className={`${cell} text-left`}>Ед.</th>
          <th className={`${cell} text-right`}>Цена, ₽</th>
          <th className={`${cell} text-right`}>Сумма, ₽</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td className={`${cell} text-center`}>1</td>
          <td className={cell}>{line.name}</td>
          <td className={`${cell} text-right`}>{line.qty}</td>
          <td className={cell}>{line.unit}</td>
          <td className={`${cell} text-right`}>{rub(line.price)}</td>
          <td className={`${cell} text-right`}>{rub(line.sum)}</td>
        </tr>
      </tbody>
    </table>
  );
}

function Totals({ sum }: { sum: number }) {
  return (
    <div className="mt-3 grid justify-end gap-1 text-right">
      <p>
        Итого: <b>{rub(sum)} ₽</b>
      </p>
      <p>НДС не облагается</p>
      <p>
        Всего к оплате: <b>{rub(sum)} ₽</b>
      </p>
    </div>
  );
}

export async function BillDocument({ doc, kind }: { doc: BillDoc; kind: "invoice" | "act" }) {
  const s = await seller();
  const date = moscowDate(kind === "act" ? (doc.paidAt ?? doc.createdAt) : doc.createdAt);
  const title = kind === "invoice" ? `Счёт на оплату № ${doc.number} от ${date}` : `Акт № ${doc.number} от ${date}`;
  const v = (x: string | null | undefined) => x || BLANK;
  return (
    <div className="box-page">
      <style>{"@media print { @page { size: A4; margin: 16mm 14mm 16mm 18mm; } }"}</style>
      <Container className="max-w-4xl pb-16 pt-32 md:pt-40">
        <div className="no-print mb-6 flex flex-wrap items-center gap-4">
          <PrintButton label="Распечатать или сохранить в PDF" />
          <p className="text-[0.88rem] text-white/60">
            {kind === "invoice"
              ? doc.status === "paid"
                ? "Счёт оплачен. Акт лежит в истории оплат кабинета."
                : doc.status === "failed"
                  ? "Этот счёт отменён. Выставьте новый в кабинете."
                  : "Оплатите переводом с расчётного счёта. Тариф включится, когда деньги поступят."
              : "Подпишите акт со своей стороны и пришлите скан в Telegram студии."}
          </p>
        </div>

        <article id="dpa" className="rounded-2xl bg-white px-6 py-8 text-[0.95rem] leading-relaxed text-neutral-900 shadow-xl md:px-12 md:py-12">
          {kind === "invoice" ? (
            <table className="w-full border-collapse text-[0.88rem]">
              <tbody>
                <tr>
                  <td className="border border-black px-2 py-1.5" colSpan={2} rowSpan={2}>
                    {v(s.bankName)}
                    <br />
                    <span className="text-[0.78rem]">Банк получателя</span>
                  </td>
                  <td className="border border-black px-2 py-1.5">БИК</td>
                  <td className="border border-black px-2 py-1.5">{v(s.bik)}</td>
                </tr>
                <tr>
                  <td className="border border-black px-2 py-1.5">Сч. №</td>
                  <td className="border border-black px-2 py-1.5">{v(s.corr)}</td>
                </tr>
                <tr>
                  <td className="border border-black px-2 py-1.5">ИНН {v(s.taxId)}</td>
                  <td className="border border-black px-2 py-1.5">КПП</td>
                  <td className="border border-black px-2 py-1.5" rowSpan={2}>
                    Сч. №
                  </td>
                  <td className="border border-black px-2 py-1.5" rowSpan={2}>
                    {v(s.bankAccount)}
                  </td>
                </tr>
                <tr>
                  <td className="border border-black px-2 py-1.5" colSpan={2}>
                    {v(s.payee)}
                    <br />
                    <span className="text-[0.78rem]">Получатель</span>
                  </td>
                </tr>
              </tbody>
            </table>
          ) : null}

          <h1 className="mt-6 border-b-2 border-black pb-2 text-[1.2rem] font-bold leading-snug">{title}</h1>

          <div className="mt-4 grid gap-2 text-[0.92rem]">
            <p>
              <b>{kind === "invoice" ? "Поставщик" : "Исполнитель"}:</b> {v(s.payee)}
              {s.taxId ? `, ИНН ${s.taxId}` : ""}
            </p>
            <p>
              <b>{kind === "invoice" ? "Покупатель" : "Заказчик"}:</b> {buyerLine(doc.buyer)}
            </p>
            <p>
              <b>Основание:</b> оферта DevUz CallHelper в редакции от {CALLHELPER_OFFER_DATE} (devuz.studio/ru/callhelper/offer)
            </p>
          </div>

          <LineTable line={doc.line} />
          <Totals sum={doc.amountRub} />

          <p className="mt-4">
            Всего наименований 1, на сумму {rub(doc.amountRub)} ₽.
            <br />
            <b>{rubWords(doc.amountRub)}</b>
          </p>

          {kind === "invoice" ? (
            <div className="mt-4 grid gap-1.5 text-[0.88rem]">
              <p>
                В назначении платежа укажите: «Оплата по счёту № {doc.number} за услуги сервиса DevUz CallHelper. НДС не облагается».
              </p>
              <p>Оплата этого счёта означает согласие с офертой DevUz CallHelper. Тариф или пакет минут включается, когда деньги поступили на расчётный счёт Поставщика.</p>
            </div>
          ) : (
            <div className="mt-4 grid gap-1.5 text-[0.88rem]">
              <p>
                Услуги оказаны полностью и в срок{doc.paidUntil ? `, доступ к сервису оплачен до ${moscowDate(doc.paidUntil)}` : ""}. Заказчик претензий по объёму, качеству и срокам оказания услуг не имеет.
              </p>
            </div>
          )}

          <section className="dpa-sign mt-10 grid gap-8 md:grid-cols-2">
            <div>
              <p className="font-bold">{kind === "invoice" ? "Поставщик" : "Исполнитель"}</p>
              <p className="mt-8">____________________ / {s.signer || "____________________"}</p>
              <p className="text-[0.8rem] text-neutral-600">подпись / расшифровка</p>
            </div>
            {kind === "act" ? (
              <div>
                <p className="font-bold">Заказчик</p>
                <p className="mt-8">____________________ / ____________________</p>
                <p className="text-[0.8rem] text-neutral-600">подпись / расшифровка, М. П. (при наличии)</p>
              </div>
            ) : null}
          </section>
        </article>
      </Container>
    </div>
  );
}
