import { defineDict } from "@/lib/admin/i18n";

/** «Статистика CallHelper» — блок владельца в /admin/callhelper (lib/callhelper/owner-stats.ts). */
export const callhelperStatsDict = defineDict({
  title: { ru: "Статистика CallHelper", uz: "CallHelper statistikasi", pl: "Statystyki CallHelper" },
  lead: {
    ru: "Только вам. Числа считает код по базе: минуты звонков, оплаты, расход распознавания и модели. Деньги — в рублях, «чистыми» — оплаты минус Яндекс, модель и 9% на эквайринг и налог. Доля менеджера здесь не вычтена.",
    uz: "Faqat sizga. Raqamlarni kod bazadan hisoblaydi: qo‘ng‘iroq daqiqalari, to‘lovlar, ovozni tanish va model xarajati. Pul rublda, «sof» — to‘lovlardan Yandex, model va ekvayring hamda soliq uchun 9% ayirilgan. Menejer ulushi bu yerda ayirilmagan.",
    pl: "Tylko dla ciebie. Liczby liczy kod z bazy: minuty rozmów, płatności, koszt rozpoznawania i modelu. Kwoty w rublach, «na czysto» to płatności minus Yandex, model i 9% na prowizję płatniczą i podatek. Udział menedżera nie jest tu odjęty.",
  },
  month: { ru: "Этот месяц", uz: "Shu oy", pl: "Ten miesiąc" },
  total: { ru: "За всё время", uz: "Butun davr", pl: "Od początku" },
  minutes: { ru: "Минут разговоров", uz: "Suhbat daqiqalari", pl: "Minuty rozmów" },
  calls30: {
    ru: (n: number = 0) => `звонков за 30 дней: ${n}`,
    uz: (n: number = 0) => `30 kunda qo‘ng‘iroqlar: ${n}`,
    pl: (n: number = 0) => `rozmów w 30 dni: ${n}`,
  },
  revenue: { ru: "Оплатили клиенты", uz: "Mijozlar to‘lagan", pl: "Zapłacili klienci" },
  stt: { ru: "Яндекс: распознавание голоса", uz: "Yandex: ovozni tanish", pl: "Yandex: rozpoznawanie głosu" },
  sttEstimated: {
    ru: (rub: string) => `из них ${rub} — оценка по минутам звонков (до счётчика)`,
    uz: (rub: string) => `shundan ${rub} — qo‘ng‘iroq daqiqalari bo‘yicha taxmin (hisoblagichgacha)`,
    pl: (rub: string) => `z tego ${rub} to szacunek według minut rozmów (sprzed licznika)`,
  },
  model: { ru: "ИИ-подсказки (модель)", uz: "Sun’iy intellekt maslahatlari (model)", pl: "Podpowiedzi AI (model)" },
  modelCapped: { ru: "не меньше: прочитаны последние 30 000 запросов", uz: "kamida: oxirgi 30 000 so‘rov o‘qildi", pl: "co najmniej: odczytano ostatnie 30 000 zapytań" },
  fees: { ru: "Эквайринг и налог, 9%", uz: "Ekvayring va soliq, 9%", pl: "Prowizja i podatek, 9%" },
  net: { ru: "Чистыми", uz: "Sof", pl: "Na czysto" },
  sttNote: {
    ru: (since: string) => `Яндекс считается счётчиком с ${since}: 0,16 ₽ за каждые начатые 15 секунд звука. Раньше — оценкой: оба голоса всего звонка, это верхняя граница.`,
    uz: (since: string) => `Yandex ${since} dan hisoblagich bilan hisoblanadi: har boshlangan 15 soniya ovoz uchun 0,16 ₽. Undan oldin — taxmin: qo‘ng‘iroqdagi ikkala ovoz, bu yuqori chegara.`,
    pl: (since: string) => `Yandex liczony licznikiem od ${since}: 0,16 ₽ za każde rozpoczęte 15 sekund dźwięku. Wcześniej szacunkiem: oba głosy całej rozmowy, to górna granica.`,
  },
  sttNoteNone: {
    ru: "Счётчик Яндекса включён с этой выкатки и ещё ничего не записал: пока расход — оценка по минутам звонков (оба голоса целиком, 0,16 ₽ за 15 секунд), это верхняя граница.",
    uz: "Yandex hisoblagichi shu yangilanishdan yoqilgan va hali hech narsa yozmagan: hozircha xarajat qo‘ng‘iroq daqiqalari bo‘yicha taxmin (ikkala ovoz to‘liq, 15 soniyaga 0,16 ₽), bu yuqori chegara.",
    pl: "Licznik Yandexa działa od tego wdrożenia i nic jeszcze nie zapisał: na razie koszt to szacunek według minut rozmów (oba głosy w całości, 0,16 ₽ za 15 sekund), to górna granica.",
  },
  clients: { ru: "Клиенты", uz: "Mijozlar", pl: "Klienci" },
  clientsPaid: { ru: "оплачено", uz: "to‘langan", pl: "opłaceni" },
  clientsTrial: { ru: "на пробном", uz: "sinovda", pl: "na próbie" },
  clientsWow: { ru: "на WOW", uz: "WOW tarifida", pl: "na WOW" },
  clientsActive7: { ru: "звонили за 7 дней", uz: "7 kunda qo‘ng‘iroq qilgan", pl: "dzwonili w 7 dni" },
  clientsActive30: { ru: "звонили за 30 дней", uz: "30 kunda qo‘ng‘iroq qilgan", pl: "dzwonili w 30 dni" },
  clientsTotal: {
    ru: (n: number = 0, off: number = 0) => `Всего колл-центров: ${n}${off ? `, выключено: ${off}` : ""}`,
    uz: (n: number = 0, off: number = 0) => `Jami kol-markazlar: ${n}${off ? `, o‘chirilgan: ${off}` : ""}`,
    pl: (n: number = 0, off: number = 0) => `Wszystkich call center: ${n}${off ? `, wyłączonych: ${off}` : ""}`,
  },
  ragTitle: { ru: "Общий опыт по нишам (для WOW)", uz: "Nishalar bo‘yicha umumiy tajriba (WOW uchun)", pl: "Wspólne doświadczenie według branż (dla WOW)" },
  ragLead: {
    ru: (target: number) =>
      `Ответы операторов на возражения, которые сохраняются после звонков («Находки»). Удачные — своими словами и звонок дошёл до цели. Полоса — сколько удачных собрано до порога ${target} на нишу. В подсказки общий опыт ниши пока не подключён: это тариф WOW, он в работе.`,
    uz: (target: number) =>
      `Qo‘ng‘iroqlardan keyin saqlanadigan operatorlarning e’tirozlarga javoblari («Topilmalar»). Muvaffaqiyatlisi — o‘z so‘zlari bilan va qo‘ng‘iroq maqsadga yetgan. Chiziq — nisha uchun ${target} chegarasigacha qancha muvaffaqiyatli javob yig‘ilgani. Nishaning umumiy tajribasi maslahatlarga hali ulanmagan: bu WOW tarifi, ustida ishlanmoqda.`,
    pl: (target: number) =>
      `Odpowiedzi operatorów na zastrzeżenia, zapisywane po rozmowach («Znaleziska»). Udane — własnymi słowami i rozmowa doszła do celu. Pasek pokazuje, ile udanych zebrano do progu ${target} na branżę. Wspólne doświadczenie branży nie jest jeszcze podłączone do podpowiedzi: to taryfa WOW, w przygotowaniu.`,
  },
  ragEmpty: { ru: "Ответов операторов ещё нет: они появятся после первых звонков с расширением.", uz: "Operator javoblari hali yo‘q: kengaytma bilan birinchi qo‘ng‘iroqlardan keyin paydo bo‘ladi.", pl: "Nie ma jeszcze odpowiedzi operatorów: pojawią się po pierwszych rozmowach z rozszerzeniem." },
  ragNiche: { ru: "Ниша", uz: "Nisha", pl: "Branża" },
  ragReplies: { ru: "Ответов", uz: "Javoblar", pl: "Odpowiedzi" },
  ragOwn: { ru: "Своими словами", uz: "O‘z so‘zlari bilan", pl: "Własnymi słowami" },
  ragGood: { ru: "Удачных", uz: "Muvaffaqiyatli", pl: "Udanych" },
  ragOrgs: { ru: "Компаний", uz: "Kompaniyalar", pl: "Firm" },
  ragMore: {
    ru: (n: number = 0) => `Ещё ${n} ниш без ответов`,
    uz: (n: number = 0) => `Javobsiz yana ${n} nisha`,
    pl: (n: number = 0) => `Jeszcze ${n} branż bez odpowiedzi`,
  },
  wowTitle: {
    ru: (after: number) => `Минуты компаний до порога WOW (${after} минут)`,
    uz: (after: number) => `Kompaniyalarning WOW chegarasigacha daqiqalari (${after} daqiqa)`,
    pl: (after: number) => `Minuty firm do progu WOW (${after} minut)`,
  },
  wowEmpty: { ru: "Минут ещё нет.", uz: "Daqiqalar hali yo‘q.", pl: "Brak minut." },
  failed: { ru: "Статистика не собралась: база не ответила. Обновите страницу.", uz: "Statistika yig‘ilmadi: baza javob bermadi. Sahifani yangilang.", pl: "Statystyki się nie zebrały: baza nie odpowiedziała. Odśwież stronę." },
});
