# Навыки в репозитории

Свои — написаны здесь, под наши правила:

| Навык | О чём |
|---|---|
| `proto-master` | что нельзя сдать в прототипе клиента; там же `recon.md` — разведка по чужим сайтам |
| `razbor-master`, `razbor-daily`, `seo-razbor` | ночная смена разборов |
| `mockup` | «макет для …» одной строкой: эталонный промпт, эталон по нише, какой дизайн-скил на каком шаге; карта дизайна — `.claude/hooks/design-graph.sh` |

Взятые снаружи. Все три под MIT, лицензии лежат рядом с каждым; это чужой
код в нашем репозитории, и обновлять его — значит забирать новую версию
целиком, а не править на месте.

| Навык | Откуда | Зачем нам |
|---|---|---|
| `ui-ux-pro-max` | [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | поиск по 79 стилям, 192 палитрам, 74 парам шрифтов; `scripts/search.py "<запрос>" --design-system` |
| `refactoring-ui` | [s0xDk/refactoring-ui-skill](https://github.com/s0xDk/refactoring-ui-skill) | шкалы размеров, отступов, цвета и теней; иерархия весом и цветом, а не кеглем |
| `superdesign` | [superdesigndev/superdesign-skill](https://github.com/superdesigndev/superdesign-skill) | когда нужен вариант целиком, а не правка |
| `marketing-cro` | [coreyhaines31/marketingskills](https://github.com/coreyhaines31/marketingskills) | взгляд маркетингового агентства: ценностное предложение, путь к действию, доверие |
| `seo-audit` | [AgriciDaniel/claude-seo](https://github.com/AgriciDaniel/claude-seo) | взгляд айтишного агентства: техническое SEO, что и в каком порядке смотрят |
| `yt-*` (11 навыков) | [Jakeschincariol/youtube-agent-skill](https://github.com/Jakeschincariol/youtube-agent-skill) `a2feb21` | ведение YouTube-канала, см. ниже |
| `ig-*` (13 навыков) | [Jakeschincariol/instagram-agent-skill](https://github.com/Jakeschincariol/instagram-agent-skill) `d03c56b` | ведение Instagram, см. ниже |
| `tt-*` (12 навыков) | [solutionsystempro/tiktok-agent-skill](https://github.com/solutionsystempro/tiktok-agent-skill) `29c7920` | ведение TikTok, см. ниже |
| `nielsen-heuristics-audit` | [mastepanoski/claude-skills](https://github.com/mastepanoski/claude-skills) `ac30238` | юзабилити (владелец, 09.11.2026: «Найди скилл по юзабилити»): 10 эвристик Нильсена, оценка тяжести 0–4, отчёт «что чинить первым»; для сайта, макета и панели |
| `graphify` | [Graphify-Labs/graphify](https://github.com/Graphify-Labs/graphify) 0.9.104, Apache-2.0 | карта кода: `graphify query "<вопрос>"`, `path`, `explain` до grep; ставит и строит хук `.claude/hooks/graphify-start.sh`, правила — раздел «graphify» в CLAUDE.md |

### Дизайн — 12 репозиториев «которые чинят UI от ИИ»

Владелец, 08.11.2026 (скрин «12 GitHub repos that fix AI-generated UI»):
«Пока установи к нам эти скилы». Все MIT или Apache-2.0, лицензии рядом.

| Навык | Откуда | Зачем нам |
|---|---|---|
| `ui-ux-pro-max` | был раньше (см. выше) | стили, палитры, шрифты |
| `design-md` | [google-labs-code/design.md](https://github.com/google-labs-code/design.md) `1ed38aa` + [VoltAgent/awesome-design-md](https://github.com/VoltAgent/awesome-design-md) `fcc7028` | формат DESIGN.md и 84 системы брендов (Apple, Stripe, Linear…) — обёртка наша |
| `od-*` (11) | [nexu-io/open-design](https://github.com/nexu-io/open-design) `87a4f91` | creative-director, design-brief, design-review, motion-design, motion-lab, shader-dev, frame-liquid-bg-hero, threejs, web-design-guidelines, color-expert, marketing-psychology — из 171 взяты про сайты и движение, повторы (gsap, taste, impeccable, emil) не брали |
| `taste-skill` | [leonxlnx/taste-skill](https://github.com/leonxlnx/taste-skill) `f6b7657` | «вкус» вместо типового вида: ручки разнообразия, движения и плотности, шаблоны первого экрана |
| `impeccable` | [pbakaus/impeccable](https://github.com/pbakaus/impeccable) `687bc38` | язык дизайна и проходы critique, audit, polish |
| `emil-*` (13) | [emilkowalski/skills](https://github.com/emilkowalski/skills) `c8a7962` | анимации и мелочи интерфейса; имена с `emil-`, чтобы не путать с нашими; Swift, Expo и Sonner не брали |
| `hallmark` | [Nutlope/hallmark](https://github.com/nutlope/hallmark) `407fa68` | новые страницы и разбор «не похоже ли на ИИ», `scripts/sloplint.mjs` |
| `gsap-*` (8) | [greensock/gsap-skills](https://github.com/greensock/gsap-skills) `aed9cfd` | официальные навыки GSAP: ScrollTrigger, таймлайны, скорость |
| `scroll-world` | [oso95/scroll-world](https://github.com/oso95/scroll-world) `71cc36d` | пролёт по 3D-миру брендом по прокрутке (как наши сцены кадрами) |

React Bits ([DavidHDev/react-bits](https://github.com/DavidHDev/react-bits)) и
Canvas UI ([DavidHDev/canvas-ui](https://github.com/DavidHDev/canvas-ui)) — не
навыки, а библиотеки готовых анимированных компонентов (сотни мегабайт).
В репозиторий не копируем: нужный компонент ставится по одному командой со
страницы компонента (`npx shadcn@latest add …` или `npx jsrepo add …`) и
дальше живёт как наш код.

Тексты, которые эти навыки помогают писать, проходят наши правила: без
длинных тире и штампов, числа только свои.

## YouTube: `yt-*`

Владелец, 19.10.2026: «берем 1 который ты советуешь, устанавливаем его к
нам». Одиннадцать навыков и шесть инструментов на чистом Python без
зависимостей, MIT. Сеть они не трогают и сами ничего не публикуют: пишут
текст, человек выкладывает.

| Команда | Что делает |
|---|---|
| `/yt-viral` | что заходит в нише: видео по кратности к медиане своего канала (`swipe.py`) |
| `/yt-script` | сценарий: 5 вариантов первых секунд по 21 формуле с оценкой (`hookscore.py`) |
| `/yt-package` | название и обложка одной парой: обрезка, повтор, расплывчатость (`title.py`) |
| `/yt-edit` | из расшифровки — что вырезать: паузы, повторы, дубли (`deadair.py`) |
| `/yt-retention` | выгрузка удержания: где уходят зрители и почему (`retention.py`) |
| `/yt-chapters` | главы по правилам YouTube (`chapters.py`) |
| `/yt-shorts`, `/yt-seo`, `/yt-comment`, `/yt-plan`, `/yt-audit` | Shorts из длинного, описание, ответы на комментарии, план недели, разбор канала |

- Голос канала — `~/.claude/youtube/voice.md`, его читает каждый навык;
  шаблон — `yt-script/voice-template.md`. В облачной сессии домашняя папка
  не живёт дольше сессии: голос клиента держим у себя и кладём в начале
  работы.
- 21 формула заголовков — английские шаблоны: на русском и узбекском
  `/yt-viral` верно считает кратность, но формулу подписывает
  «Unclassified» — её называет сама сессия.
- Список видео для `/yt-viral` — `yt-dlp --flat-playlist -J`, публичная
  страница или руками; из облака YouTube такие запросы может не пускать.

## Instagram: `ig-*`

Владелец, 19.10.2026: «то же самое для инстаграм». Тот же автор, тот же
подход: тринадцать навыков, пять инструментов на чистом Python, MIT. Сеть не
трогают, в Instagram не входят, пароль не спрашивают, сами ничего не
публикуют.

| Команда | Что делает |
|---|---|
| `/ig-viral` | что заходит в нише: рилсы по кратности к медиане своего аккаунта, формула первой фразы, файл образцов (`swipe.py`) |
| `/ig-reel` | рилс из идеи: 3 первые фразы из 26 формул с оценкой, текст, надписи, раскадровка по секундам (`hookscore.py`, `beats.py`) |
| `/ig-caption` | подпись: что видно до «ещё», одна просьба, три хештега (`caption.py`) |
| `/ig-human` | чистит текст от следов модели: длинные тире, штампы, невидимые символы (`humanize.py`, `detect.py`) |
| `/ig-carousel`, `/ig-story`, `/ig-profile`, `/ig-plan` | карусели 1080×1350, сторис, профиль по 12 пунктам на 100 баллов, план недели |
| `/ig-comment`, `/ig-reply`, `/ig-dm`, `/ig-repurpose`, `/ig-audit` | комментарии у других, ответы у себя, личные сообщения, видео в неделю постов, разбор уже вышедшего |

- Голос аккаунта — `~/.claude/instagram/voice.md`, шаблон —
  `ig-reel/voice-template.md`; в облаке, как и у YouTube, кладём в начале
  работы.
- `/ig-viral` смотрит аккаунты руками, через браузер сессии: 6-12 аккаунтов
  по дюжине рилсов. Сборщик и чужие сервисы сбора навык запрещает сам —
  массовый сбор нарушает правила Instagram и ведёт к блокировке.
- Формулы и словарь штампов `/ig-human` — английские: на русском и узбекском
  тире и невидимые символы он ловит, штампы — нет; их держит наш
  `lib/proto/plain-text.ts`.

## TikTok: `tt-*`

Владелец, 19.10.2026: «И для тик ток погнали тоже, под разные аудитории
планирую выпускать видосы, чтобы как-то продвигать студию». Набор Ian Ryan
Kirk по образцу `ig-*` (часть инструментов взята оттуда, обе лицензии MIT —
в `LICENSE`). Двенадцать навыков, инструменты на чистом Python, без сбора с
TikTok и без публикации.

| Команда | Что делает |
|---|---|
| `/tt-hook` | первые 1-3 секунды в три слоя: что сказать, что написать на экране, что показать; 20 формул с оценкой (`hookscore.py`) |
| `/tt-script` | сценарий и раскадровка по секундам: зацепка до 3 с, длина, петля (`beats.py`) |
| `/tt-trends` | что растёт, что на пике, что уходит: по выгрузке трендов, которую вставляем сами (`trends.py`) |
| `/tt-viral` | что заходит в нише по кратности к медиане аккаунта (`swipe.py`, берёт `../tt-hook`) |
| `/tt-caption`, `/tt-seo` | подпись и надпись на экране (`caption.py`, перенос в Shorts и Reels — `crosspost.py`); поисковые слова и вопросы зрителей (`kwmap.py`, `questions.py`) |
| `/tt-plan` | месяц роликов, снятых за один-два часа съёмки |
| `/tt-retention`, `/tt-profile`, `/tt-comment`, `/tt-repurpose`, `/tt-human` | удержание, профиль, комментарии, перенос длинного в короткое, чистка текста |

- Голос — `~/.claude/tiktok/voice.md`, шаблон — `tt-script/voice-template.md`.
  Шаблон месяца, который `/tt-plan` зовёт `templates/month.md`, лежит в
  `tt-plan/month-template.md`.
- Все двенадцать папок ставятся вместе: `/tt-viral` читает соседний
  `tt-hook`.
- Монтаж — не здесь, а HyperFrames (`/hyperframes:hyperframes`,
  `talking-head-recut`, `embedded-captions`) и FFmpeg. Навык
  `Yuvalkesh/viral-tiktok-editor` смотрели и не взяли: он под macOS, иврит и
  CapCut.

Последние два взяты под задачу «сделай первое касание таким, как у топовых
студий». Из них взята **рамка** — что вообще смотрят и в каком порядке, — а
пороги и формулировки написаны заново в `lib/audit/deep.ts`. Чужие пороги на
узбекский рынок не переносятся, а чужие формулировки написаны для отчёта,
который читает маркетолог, а не владелец мебельного цеха.

Скопированы целиком только две ветки: `cro` из первого и `seo-audit` с
`seo-technical` из второго. Тянуть репозиторий на сотню навыков ради двух
значило бы принести в дерево код, который никто здесь не читал.

Владелец: «используй всегда» — про `ui-ux-pro-max`. Тесты этого навыка из
копии убраны: они проверяют его собственные данные, а не наш код, и в нашем
прогоне только шумели бы.

## Плагином, а не копией: HyperFrames

[heygen-com/hyperframes](https://github.com/heygen-com/hyperframes)
(Apache 2.0) — видео из HTML: промо-ролик по сайту клиента, моушн-графика,
объясняющее видео, субтитры, интерактивные презентации. Владелец, 28.09:
«устанавливаем и используем для наших клиентов в разработке».

Подключён плагином через `.claude/settings.json` (`extraKnownMarketplaces` +
`enabledPlugins`), а не скопирован сюда, и это осознанно: навыки завязаны на
версию его CLI, которая обновляется почти каждый день и скачивается при
каждом запуске. Копия разошлась бы с ней за неделю. Claude Code при открытии
репозитория ставит плагин сам; вход — `/hyperframes:hyperframes`, дальше он
сам выбирает сценарий (`product-launch-video`, `motion-graphics`,
`slideshow`, `faceless-explainer`, `embedded-captions` и т. д.).

Что внутри: 21 навык, ни хуков, ни MCP-серверов, около 4 тыс. токенов на
каждую сессию (`claude plugin details hyperframes@hyperframes`).

Чтобы рендерить:

- Node 22+, FFmpeg и Chrome. Chrome ставится командой
  `npx hyperframes browser ensure`; FFmpeg — системный или `ffmpeg-static`
  из npm (путь к бинарнику положить в `PATH`). Проверка — `npx hyperframes doctor`.
- **Телеметрию выключать:** `DO_NOT_TRACK=1` в окружении или
  `npx hyperframes telemetry disable`. Работа идёт с материалами клиентов.
- Проект ролика — отдельная папка (`npx hyperframes init <имя>`), не внутри
  этого репозитория и не на сервере сайта: рендер грузит процессор, а сайту
  нужен тот же сервер.
- Цифры о студии в роликах — из `content/company.ts`, как в презентациях
  партнёра; о клиенте — только из его сайта и брифа.

## Экономика продукта: founder-cfo

[Jakeschincariol/founder-skill](https://github.com/Jakeschincariol/founder-skill)
(MIT, копия с `fd9385b`, 29.12.2026). Прибыль с продажи, безубыточность, первый
год и «что если» по JSON с цифрами: считает `unit_economics.py`, без сети и
пакетов. Для своих продуктов и цен (DevUz Box, CallHelper, допы). Из одиннадцати
навыков набора взят один, владелец: «Добавь только то что нужно, если не нужно -
не добавляй»: конкурентов разбирают наши навыки макетов, идеи обсуждаем с GPT,
остальное общие шаблоны.
