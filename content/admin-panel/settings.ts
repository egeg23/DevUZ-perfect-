import { defineDict } from "@/lib/admin/i18n";

/** «Настройки» (app/admin/settings, lib/admin/settings.ts) — на языке сотрудника. */
export const settingsDict = defineDict({
  title: { ru: "Настройки", uz: "Sozlamalar", pl: "Ustawienia" },
  lead: {
    ru: "Всё, что в панели настраивают, на одной странице. Своё меняется прямо здесь, остальное открывается там, где оно живёт: кнопки и права там прежние.",
    uz: "Panelda sozlanadigan hamma narsa bitta sahifada. O‘zingizniki shu yerning o‘zida o‘zgaradi, qolgani o‘z joyida ochiladi: tugmalar va huquqlar o‘sha yerda avvalgidek.",
    pl: "Wszystko, co się ustawia w panelu, na jednej stronie. Swoje zmieniasz od razu tutaj, resztę otwierasz tam, gdzie mieszka: przyciski i uprawnienia są tam jak dotąd.",
  },

  mine: { ru: "Моё", uz: "Meniki", pl: "Moje" },
  mineNote: {
    ru: "Только вам и на всех ваших устройствах: коллег это не касается.",
    uz: "Faqat sizga va barcha qurilmalaringizda: hamkasblarga ta’sir qilmaydi.",
    pl: "Tylko dla ciebie i na wszystkich twoich urządzeniach: współpracowników to nie dotyczy.",
  },
  langTitle: { ru: "Язык панели и инструкции", uz: "Panel va yo‘riqnoma tili", pl: "Język panelu i instrukcji" },
  langNote: {
    ru: "RU, UZ или PL. Тот же переключатель стоит в шапке. Сообщения бота пока по-русски.",
    uz: "RU, UZ yoki PL. Xuddi shu almashtirgich sarlavhada ham bor. Bot xabarlari hozircha ruscha.",
    pl: "RU, UZ albo PL. Ten sam przełącznik jest w nagłówku. Wiadomości bota na razie po rosyjsku.",
  },
  menuTitle: { ru: "Вид меню", uz: "Menyu ko‘rinishi", pl: "Wygląd menu" },
  menuNote: {
    ru: "Включено — группы, вкладки и поиск раздела. Выключено — все разделы одной строкой, как раньше.",
    uz: "Yoqilgan — guruhlar, yorliqlar va bo‘lim qidiruvi. O‘chirilgan — barcha bo‘limlar bir qatorda, avvalgidek.",
    pl: "Włączone — grupy, karty i wyszukiwanie sekcji. Wyłączone — wszystkie sekcje w jednym wierszu, jak dawniej.",
  },
  phoneTitle: { ru: "Уведомления на этом устройстве", uz: "Shu qurilmadagi bildirishnomalar", pl: "Powiadomienia na tym urządzeniu" },
  phoneNote: {
    ru: "Пуш приходит с тем же текстом, что бот пишет вам в Telegram. Включается на каждом телефоне и компьютере отдельно.",
    uz: "Push bot sizga Telegramda yozadigan matn bilan keladi. Har bir telefon va kompyuterda alohida yoqiladi.",
    pl: "Push przychodzi z tym samym tekstem, który bot pisze ci w Telegramie. Włącza się osobno na każdym telefonie i komputerze.",
  },
  botTitle: { ru: "Что бот присылает мне", uz: "Bot menga nimalarni yuboradi", pl: "Co bot mi wysyła" },
  botSummary: {
    ru: (summary: string) => `Сейчас: ${summary}.`,
    uz: (summary: string) => `Hozir: ${summary}.`,
    pl: (summary: string) => `Teraz: ${summary}.`,
  },
  botUnknown: {
    ru: "База не ответила: не знаю, что вам сейчас приходит.",
    uz: "Baza javob bermadi: sizga hozir nima kelayotganini bilmayman.",
    pl: "Baza nie odpowiedziała: nie wiem, co teraz do ciebie przychodzi.",
  },
  botNote: {
    ru: "Галочка стоит: бот присылает. Сняли: не присылает. Под каждой написано, что будет без неё. Сохраняется кнопкой «Сохранить» под списком.",
    uz: "Belgi turibdi: bot yuboradi. Olib tashlandi: yubormaydi. Har birining ostida usiz nima bo‘lishi yozilgan. Ro‘yxat ostidagi «Saqlash» tugmasi bilan saqlanadi.",
    pl: "Zaznaczone: bot wysyła. Odznaczone: nie wysyła. Pod każdym jest napisane, co będzie bez niego. Zapisuje się przyciskiem «Zapisz» pod listą.",
  },
  botWithout: {
    ru: (what: string) => `Без галочки: ${what}.`,
    uz: (what: string) => `Belgisiz: ${what}.`,
    pl: (what: string) => `Bez zaznaczenia: ${what}.`,
  },
  botAlways: {
    ru: "Приглашение, смена роли и руководителя, просьба подтвердить передачу лида приходят всегда: без них действие не состоится.",
    uz: "Taklif, rol va rahbar o‘zgarishi, lidni berishni tasdiqlash so‘rovi har doim keladi: ularsiz amal bajarilmaydi.",
    pl: "Zaproszenie, zmiana roli i kierownika oraz prośba o potwierdzenie przekazania leada przychodzą zawsze: bez nich akcja się nie odbędzie.",
  },
  botQueueWarn: {
    ru: "Снимете «Новые заявки по очереди»: тёплые лиды по очереди вам больше не предлагаются, и владелец с руководителем получат об этом строку.",
    uz: "«Navbat bo‘yicha yangi buyurtmalar»ni olib tashlasangiz, navbat bo‘yicha issiq lidlar sizga taklif qilinmaydi, egasi va rahbarga bu haqda xabar boradi.",
    pl: "Jeśli odznaczysz «Nowe zgłoszenia z kolejki», ciepłe leady z kolejki nie będą ci proponowane, a właściciel i kierownik dostaną o tym wiadomość.",
  },
  save: { ru: "Сохранить", uz: "Saqlash", pl: "Zapisz" },
  nicheTitle: { ru: "Ниши компаний в порции дня", uz: "Kunlik ulushdagi kompaniyalar sohalari", pl: "Branże firm w porcji dnia" },
  nicheNote: {
    ru: "Утренняя порция касаний и поток «Получать лиды» дают компании только отмеченных ниш. Ниша узнаётся по сфере компании, названию и сайту. Сняли все: порция и поток ничего не выдают.",
    uz: "Ertalabki aloqalar ulushi va lidlar oqimi faqat belgilangan sohalardagi kompaniyalarni beradi. Soha kompaniya sohasi, nomi va sayti bo‘yicha aniqlanadi. Hammasi olib tashlansa: ulush va oqim hech narsa bermaydi.",
    pl: "Poranna porcja kontaktów i strumień leadów dają firmy tylko z zaznaczonych branż. Branża jest rozpoznawana po profilu firmy, nazwie i stronie. Wszystkie odznaczone: porcja i strumień nic nie dają.",
  },
  nicheOther: { ru: "Остальные компании (ниша не узнана)", uz: "Boshqa kompaniyalar (soha aniqlanmadi)", pl: "Pozostałe firmy (branża nierozpoznana)" },
  nicheAll: { ru: "Сейчас: все ниши.", uz: "Hozir: barcha sohalar.", pl: "Teraz: wszystkie branże." },
  nicheSome: {
    ru: (on: number, all: number) => `Сейчас: ${on} из ${all} ниш.`,
    uz: (on: number, all: number) => `Hozir: ${all} tadan ${on} ta soha.`,
    pl: (on: number, all: number) => `Teraz: ${on} z ${all} branż.`,
  },
  nicheNone: {
    ru: "Сейчас: ни одной ниши, порция и поток ничего не выдают.",
    uz: "Hozir: birorta soha yo‘q, ulush va oqim hech narsa bermaydi.",
    pl: "Teraz: żadnej branży, porcja i strumień nic nie dają.",
  },
  touch: { ru: "Касания", uz: "Aloqalar", pl: "Kontakty" },
  team: { ru: "Команда и доступ", uz: "Jamoa va kirish", pl: "Zespół i dostęp" },
  open: { ru: "Открыть", uz: "Ochish", pl: "Otwórz" },

  t_texts: { ru: "Тексты писем и A/B", uz: "Xat matnlari va A/B", pl: "Teksty wiadomości i A/B" },
  n_texts: {
    ru: "Ваши тексты письма о сайте (до двух — это A/B), общие тексты команды и счёт, какой текст чаще получает ответ.",
    uz: "Sayt haqidagi xatingiz matnlari (ikkitagacha — bu A/B), jamoaning umumiy matnlari va qaysi matn ko‘proq javob olishi hisobi.",
    pl: "Twoje teksty wiadomości o stronie (do dwóch — to A/B), wspólne teksty zespołu i licznik, który tekst częściej dostaje odpowiedź.",
  },
  t_hello: { ru: "Первое сообщение", uz: "Birinchi xabar", pl: "Pierwsza wiadomość" },
  n_hello: {
    ru: "Приветствие, которое уходит первым с рабочего аккаунта: русское и узбекское отдельно.",
    uz: "Ishchi akkauntdan birinchi ketadigan salomlashuv: ruscha va o‘zbekcha alohida.",
    pl: "Powitanie, które idzie jako pierwsze z konta roboczego: rosyjskie i uzbeckie osobno.",
  },
  t_autopilot: { ru: "Автопрогон касаний", uz: "Avtomatik aloqalar", pl: "Automatyczne kontakty" },
  n_autopilot: {
    ru: "Норма в день, сколько ушло и ответило сегодня. Включает и выключает владелец.",
    uz: "Kunlik me’yor, bugun qanchasi ketdi va javob berdi. Egasi yoqadi va o‘chiradi.",
    pl: "Norma dzienna, ile dziś poszło i ile odpowiedziało. Włącza i wyłącza właściciel.",
  },
  t_circles: { ru: "Кружки по нишам", uz: "Sohalar bo‘yicha dumaloq videolar", pl: "Kółka według branż" },
  n_circles: {
    ru: "Кружки после ответа на «Здравствуйте»: общий русский и узбекский и свои для ниш.",
    uz: "«Assalomu alaykum»ga javobdan keyingi dumaloq videolar: umumiy ruscha va o‘zbekcha hamda sohalar uchun alohida.",
    pl: "Kółka po odpowiedzi na powitanie: ogólne rosyjskie i uzbeckie oraz osobne dla branż.",
  },
  t_accounts: { ru: "Рабочие аккаунты", uz: "Ishchi akkauntlar", pl: "Konta robocze" },
  n_accounts: {
    ru: "Номера Telegram, с которых уходят касания: подключить, проверить ограничения, выключить.",
    uz: "Aloqalar ketadigan Telegram raqamlari: ulash, cheklovlarni tekshirish, o‘chirish.",
    pl: "Numery Telegrama, z których idą kontakty: podłączyć, sprawdzić ograniczenia, wyłączyć.",
  },
  t_notices: { ru: "Что бот присылает команде", uz: "Bot jamoaga nimalarni yuboradi", pl: "Co bot wysyła zespołowi" },
  n_notices: {
    ru: "Галочки уведомлений у каждого сотрудника: «Уведомления» под его именем в «Команде».",
    uz: "Har bir xodimning bildirishnoma belgilari: «Jamoa»da ismi ostidagi «Bildirishnomalar».",
    pl: "Zaznaczenia powiadomień każdego pracownika: «Powiadomienia» pod jego imieniem w «Zespół».",
  },
  t_access: { ru: "Доступ к разделам", uz: "Bo‘limlarga kirish", pl: "Dostęp do sekcji" },
  n_access: {
    ru: "Открыть человеку раздел сверх роли или закрыть положенный: «Разделы» под его именем в «Команде».",
    uz: "Xodimga roldan tashqari bo‘limni ochish yoki tegishlisini yopish: «Jamoa»da ismi ostidagi «Bo‘limlar».",
    pl: "Otworzyć komuś sekcję ponad rolę albo zamknąć należną: «Działy» pod jego imieniem w «Zespół».",
  },
  t_unlimited: { ru: "Лиды без лимита", uz: "Cheklovsiz lidlar", pl: "Leady bez limitu" },
  n_unlimited: {
    ru: "Снять или вернуть ночной потолок по числу лидов: «Снять лимит» у человека в «Команде».",
    uz: "Lidlar soni bo‘yicha tungi chegarani olib tashlash yoki qaytarish: «Jamoa»da xodim yonidagi «Cheklovni olib tashlash».",
    pl: "Zdjąć albo przywrócić nocny limit liczby leadów: «Zdejmij limit» przy osobie w «Zespół».",
  },
  t_learn: { ru: "Обучение для команды", uz: "Jamoa uchun ta’lim", pl: "Szkolenia dla zespołu" },
  n_learn: {
    ru: "Пока выключено, раздел «Обучение» видите только вы. Включается одной кнопкой там же.",
    uz: "O‘chirilgan ekan, «Ta’lim» bo‘limini faqat siz ko‘rasiz. U yerning o‘zida bitta tugma bilan yoqiladi.",
    pl: "Dopóki wyłączone, sekcję «Szkolenia» widzisz tylko ty. Włącza się jednym przyciskiem tamże.",
  },

  // «Запасная модель» — только владельцу (lib/llm/reserve-keys.ts).
  reserveTitle: { ru: "Запасная модель (OpenAI)", uz: "Zaxira model (OpenAI)", pl: "Model zapasowy (OpenAI)" },
  reserveLead: {
    ru: "Если Claude не отвечает (ключ, деньги, отключённая организация, сбой), ассистент на сайте, бот, касания, разборы и скаут переходят на OpenAI сами и возвращаются, когда Claude оживёт. Без ключа OpenAI запасной нет.",
    uz: "Claude javob bermasa (kalit, pul, o‘chirilgan tashkilot, nosozlik), saytdagi yordamchi, bot, murojaatlar, tahlillar va skaut o‘zi OpenAI’ga o‘tadi va Claude tiklanganda qaytadi. OpenAI kalitisiz zaxira yo‘q.",
    pl: "Gdy Claude nie odpowiada (klucz, pieniądze, wyłączona organizacja, awaria), asystent na stronie, bot, kontakty, analizy i skaut same przechodzą na OpenAI i wracają, gdy Claude ożyje. Bez klucza OpenAI nie ma modelu zapasowego.",
  },
  reserveNow: {
    ru: (first: string, why: string) => `Сейчас первым отвечает: ${first}${why ? ` (${why})` : ""}.`,
    uz: (first: string, why: string) => `Hozir birinchi javob beradi: ${first}${why ? ` (${why})` : ""}.`,
    pl: (first: string, why: string) => `Teraz pierwszy odpowiada: ${first}${why ? ` (${why})` : ""}.`,
  },
  reserveWhyClosed: {
    ru: "Claude отказал: ключ, деньги или организация",
    uz: "Claude rad etdi: kalit, pul yoki tashkilot",
    pl: "Claude odmówił: klucz, pieniądze lub organizacja",
  },
  reserveWhyBusy: { ru: "Claude перегружен или не отвечает", uz: "Claude band yoki javob bermayapti", pl: "Claude przeciążony lub nie odpowiada" },
  reserveStep1: {
    ru: "Откройте platform.openai.com → API keys → Create new secret key, скопируйте ключ (начинается с sk-).",
    uz: "platform.openai.com → API keys → Create new secret key oching, kalitni nusxalang (sk- bilan boshlanadi).",
    pl: "Otwórz platform.openai.com → API keys → Create new secret key, skopiuj klucz (zaczyna się od sk-).",
  },
  reserveStep2: {
    ru: "В Billing на том же сайте должны быть деньги: без баланса OpenAI ключ примет, а отвечать не будет.",
    uz: "Shu saytdagi Billing’da pul bo‘lishi kerak: balanssiz OpenAI kalitni qabul qiladi, lekin javob bermaydi.",
    pl: "W Billing na tej samej stronie muszą być pieniądze: bez salda OpenAI przyjmie klucz, ale nie będzie odpowiadać.",
  },
  reserveStep3: {
    ru: "Вставьте ключ сюда и нажмите «Сохранить и проверить». Сервер спросит OpenAI и только тогда сохранит ключ. Ключ в чат не присылайте.",
    uz: "Kalitni shu yerga qo‘ying va «Saqlash va tekshirish»ni bosing. Server OpenAI’dan so‘raydi va shundan keyingina kalitni saqlaydi. Kalitni chatga yubormang.",
    pl: "Wklej klucz tutaj i naciśnij «Zapisz i sprawdź». Serwer zapyta OpenAI i dopiero wtedy zapisze klucz. Nie wysyłaj klucza na czacie.",
  },
  reserveKey: { ru: "Ключ OpenAI", uz: "OpenAI kaliti", pl: "Klucz OpenAI" },
  reserveSet: { ru: "задан", uz: "berilgan", pl: "ustawiony" },
  reserveEmpty: { ru: "пусто", uz: "bo‘sh", pl: "pusto" },
  reserveEnv: {
    ru: "задан на сервере в .env, он главнее того, что вставят здесь",
    uz: "serverda .env’da berilgan, bu yerda kiritilganidan ustun",
    pl: "ustawiony na serwerze w .env, ma pierwszeństwo przed tym, co wkleisz tutaj",
  },
  reserveMain: { ru: "Кто отвечает первым", uz: "Kim birinchi javob beradi", pl: "Kto odpowiada pierwszy" },
  reserveMainClaude: {
    ru: "Claude, OpenAI — если Claude не ответил",
    uz: "Claude, OpenAI — Claude javob bermasa",
    pl: "Claude, OpenAI — gdy Claude nie odpowie",
  },
  reserveMainOpenai: {
    ru: "OpenAI, Claude — запасной (если Anthropic отключил надолго)",
    uz: "OpenAI, Claude — zaxira (Anthropic uzoq muddatga o‘chirgan bo‘lsa)",
    pl: "OpenAI, Claude — zapasowy (gdy Anthropic wyłączył na dłużej)",
  },
  reserveSave: { ru: "Сохранить и проверить", uz: "Saqlash va tekshirish", pl: "Zapisz i sprawdź" },
  reserveRecheck: { ru: "Проверить ещё раз", uz: "Yana tekshirish", pl: "Sprawdź ponownie" },
  reserveWait: { ru: "Спрашиваем OpenAI…", uz: "OpenAI’dan so‘rayapmiz…", pl: "Pytamy OpenAI…" },
  reserveResult: {
    ru: (code: string) =>
      ({
        ok: "Готово: OpenAI принял ключ, запасная модель включится в течение минуты.",
        bad: "Это не похоже на ключ OpenAI: он начинается с sk- и пишется одной строкой.",
        key: "OpenAI не принял ключ. Проверьте, что скопировали его целиком и он не удалён.",
        money: "Ключ принят, но на счёте OpenAI нет денег. Пополните Billing.",
        down: "OpenAI не ответил. Попробуйте через минуту.",
        failed: "Хранилище не ответило, ключ не сохранён. Попробуйте ещё раз.",
        nokey: "Чтобы OpenAI отвечал первым, сначала нужен ключ OpenAI.",
        empty: "Ключа OpenAI нет: вставьте его в поле выше.",
      })[code] ?? "Готово.",
    uz: (code: string) =>
      ({
        ok: "Tayyor: OpenAI kalitni qabul qildi, zaxira model bir daqiqa ichida yoqiladi.",
        bad: "Bu OpenAI kalitiga o‘xshamaydi: u sk- bilan boshlanadi va bir qatorda yoziladi.",
        key: "OpenAI kalitni qabul qilmadi. To‘liq nusxalanganini va o‘chirilmaganini tekshiring.",
        money: "Kalit qabul qilindi, lekin OpenAI hisobida pul yo‘q. Billing’ni to‘ldiring.",
        down: "OpenAI javob bermadi. Bir daqiqadan keyin urinib ko‘ring.",
        failed: "Xotira javob bermadi, kalit saqlanmadi. Yana urinib ko‘ring.",
        nokey: "OpenAI birinchi javob berishi uchun avval OpenAI kaliti kerak.",
        empty: "OpenAI kaliti yo‘q: uni yuqoridagi maydonga qo‘ying.",
      })[code] ?? "Tayyor.",
    pl: (code: string) =>
      ({
        ok: "Gotowe: OpenAI przyjął klucz, model zapasowy włączy się w ciągu minuty.",
        bad: "To nie wygląda na klucz OpenAI: zaczyna się od sk- i jest jednym ciągiem.",
        key: "OpenAI nie przyjął klucza. Sprawdź, czy skopiowano go w całości i czy nie został usunięty.",
        money: "Klucz przyjęty, ale na koncie OpenAI nie ma pieniędzy. Doładuj Billing.",
        down: "OpenAI nie odpowiedział. Spróbuj za minutę.",
        failed: "Magazyn nie odpowiedział, klucz nie został zapisany. Spróbuj ponownie.",
        nokey: "Żeby OpenAI odpowiadał pierwszy, najpierw potrzebny jest klucz OpenAI.",
        empty: "Brak klucza OpenAI: wklej go w pole powyżej.",
      })[code] ?? "Gotowe.",
  },
});
