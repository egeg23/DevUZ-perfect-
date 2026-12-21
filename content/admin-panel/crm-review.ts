import { defineDict } from "@/lib/admin/i18n";

export const reviewDict = defineDict({
  title: { ru: "На разбор руководителю", uz: "Rahbar tekshiruvi", pl: "Do sprawdzenia przez kierownika" },
  back: { ru: "К лидам", uz: "Lidlarga", pl: "Wróć do leadów" },
  help: {
    ru: "Начните с горячих заявок. Сверьте последнее сообщение, отказ и договорённости перед любым контактом. Открытие списка ничего не отправляет.",
    uz: "Avval dolzarb lidlarni tekshiring. Bog‘lanishdan oldin oxirgi xabar, rad javobi va kelishuvlarni tekshiring. Ro‘yxat hech narsa yubormaydi.",
    pl: "Zacznij od gorących leadów. Przed kontaktem sprawdź ostatnią wiadomość, odmowę i ustalenia. Otwarcie listy niczego nie wysyła.",
  },
  free: { ru: "Без ответственного от 72 часов или горячие", uz: "72 soatdan beri egasiz yoki dolzarb", pl: "Bez opiekuna od 72 godzin lub gorące" },
  inactive: { ru: "В работе без активного сотрудника", uz: "Faol xodimsiz ishda", pl: "W toku bez aktywnego opiekuna" },
  idle: { ru: "Без движения от 7 дней", uz: "7 kundan beri harakatsiz", pl: "Bez zmian od 7 dni" },
  planned: { ru: "Без движения с отсрочкой или следующим шагом", uz: "Kechiktirilgan yoki keyingi qadami belgilangan", pl: "Odroczone lub z zaplanowanym krokiem" },
  manual: { ru: "Касания для ручной проверки", uz: "Qo‘lda tekshiriladigan aloqalar", pl: "Kontakty do ręcznej weryfikacji" },
  review: { ru: "Сверить номер и дубли", uz: "Raqam va takrorlarni tekshiring", pl: "Sprawdź numer i duplikaty" },
  caution: {
    ru: "Эти карточки не подтверждают звонок. Для начала проверьте историю. Просрочено карточек за последние 7 дней",
    uz: "Kartalar qo‘ng‘iroqni tasdiqlamaydi. Avval tarixni tekshiring. Oxirgi 7 kun ichida muddati o‘tgan kartalar",
    pl: "To nie jest potwierdzenie rozmowy. Najpierw sprawdź historię. Liczba kart po terminie w ostatnich 7 dniach",
  },
  incomplete: { ru: "Часть данных недоступна. Обновите страницу.", uz: "Ma’lumotlar to‘liq emas. Sahifani yangilang.", pl: "Niepełne dane. Odśwież stronę." },
  hot: { ru: "Горячий", uz: "Dolzarb", pl: "Gorący" },
  until: { ru: "До", uz: "Muddat", pl: "Do" },
  prev: { ru: "Назад", uz: "Orqaga", pl: "Wstecz" },
  next: { ru: "Дальше", uz: "Keyingi", pl: "Dalej" },
  scope: { ru: "Движение и касания показаны для Узбекистана и Грузии.", uz: "Faollik va aloqalar O‘zbekiston va Gruziya uchun.", pl: "Aktywność i kontakty dotyczą Uzbekistanu i Gruzji." },
});
