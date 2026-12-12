# Скаут: чтение публичных чатов

Читает чаты, в которых состоит аккаунт, отбирает сообщения, похожие на запрос
на разработку, и складывает их в базу. Оператору сигнал приходит в отдельный
канал.

**В чаты не пишет ничего.** Отвечает человек, руками и в том же чате.

**Первым в личку не пишет никогда по своей инициативе.** Менеджер разбирает
сайт в панели касаний, читает подготовленное сообщение, правит его и
нажимает «отправить» — после этого скаут пишет с рабочего аккаунта только
«Здравствуйте» (узбекскому сайту — «Assalomu alaykum»). Ответил по-русски
— уходит последний кружок из «Избранного» этого аккаунта (в нём уже
предложение), на другом языке — само сообщение, на языке ответа; кружок не
ушёл — вместо него сообщение. Не ответил — больше ничего
(`lib/admin/hello-first.ts`). Есть ли кружок в «Избранном», скаут смотрит
раз в десять минут и пишет в базу — это видно в «Аккаунтах». Кружок,
загруженный там («Кружок для касаний»), скаут при этом же взгляде сам
кладёт в «Избранное» каждого аккаунта, если он новее того, что там лежит.

**Блогерам — так же, только «Здравствуйте».** ИИ-сотрудник «Блогеры»
(`lib/bloggers/tg-queue.ts`, docs/ai-staff/bloggers.md) кладёт в очередь
блогеров, у которых Telegram указан в шапке профиля, — только пока агент
включён в панели, по своей дневной квоте и только когда компаний в очереди
нет. Предел в час и пауза — общие с компаниями: Telegram ограничивает номер.
Блогер ответил — с того же аккаунта уходит текст о партнёрской программе, а
владельцу и руководителю — строка в бот.

**Дальше разговор ведёт модель, а лид принадлежит человеку.** Ответ на
касание скаут кладёт в базу, свип раз в пять минут даёт его модели, а
готовый ответ скаут отправляет обратно. Лид при этом закреплён за тем, кто
нажал «отправить», и не переназначается: модель ведёт первичку вместо него,
а не вместо студии. Модель отпускает разговор сама — когда выяснила задачу,
когда человек попросил позвать живого или попросил больше не писать, и когда
собственный ответ не прошёл проверку. В каждом из этих случаев менеджеру
приходит строка в Telegram.

Пределы здесь не декоративные: главный аккаунт один и на чтение, и на
письмо, а ограничение за рассылку выключает оба канала разом. Поэтому с
каждого аккаунта не больше **двух первых касаний в час**, пауза в
восемь-двадцать минут между ними, одно касание на сайт — и остановка
аккаунта при первом же `PEER_FLOOD` или `FLOOD_WAIT`.

Ответы в уже начатой переписке в этот предел не входят и очередь касаний не
занимают. Ограничивают за первые письма незнакомым, а не за ответы тому, кто
сам написал; молчать в ответ на вопрос клиента — не осторожность, а потеря
лида.

## Несколько рабочих аккаунтов

Главный аккаунт (`SCOUT_SESSION`) читает чаты и пишет. Дополнительные —
только пишут и ведут переписку; подключает их владелец в панели,
«Аккаунты» (`/admin/accounts`), без сервера и без строки сессии в руках:

1. панель кладёт номер в `tg_accounts` (`code_requested`);
2. скаут (`accounts.mjs`) раз в 5 секунд забирает шаг, просит у Telegram
   код и кладёт сессию до входа в хранилище Supabase (Vault,
   `app.TG_LOGIN_<id>`) — код проверяется тем же ключом, которым запрошен,
   и выкатка между «прислали код» и «ввели код» вход не обнуляет;
3. владелец вводит код (и пароль двухфакторной защиты — он лежит в Vault
   ровно до проверки и стирается в любом исходе);
4. сессия — в `app.TG_SESSION_<id>`, в таблице её нет; статус `active`.

Каждый подключённый аккаунт получает того же работника, что и главный
(`startWorker` в `runner.mjs`): свой предел первых писем в час
(`tg_accounts.hourly_cap`, новому — 1), своя пауза 8–20 минут, ответы и
правки по письмам, ушедшим с него (`prospects.sent_via`). Очередь одна:
письмо берёт аккаунт, у которого раньше освободилось место, — отметкой
`dispatch_by` в самом update, чтобы два аккаунта не написали одному
человеку.

`PEER_FLOOD` / `FLOOD_WAIT` на дополнительном аккаунте — сутки без первых
писем (`flood_until`); письмо возвращается в очередь и уходит с другого.
Писать больше некому — очередь снимается целиком, как раньше. «Отключить»
в панели — скаут закрывает сеанс (`auth.LogOut`) и стирает сессию.

Раз в час каждый аккаунт, главный тоже, сам спрашивает `@SpamBot`
(`/start`): ограничен ли он и до какого времени (владелец, 07.10.2026:
«Проводи проверку каждый час на предмет бана с уведомлением от бота
всем»). Ответ разбирает `lib/admin/account-ban.ts`, в базу пишет
`lib/admin/account-ban-store.ts`: у дополнительного — `flood_until`, у
главного — строка `tg-ban:main` в `stats_snapshots` (главный после
ограничения больше не начинает писать заново после каждой выкатки). Всей
команде в бот о новом, продлённом и снятом ограничении пишет свип
(`lib/admin/account-ban-sweep.ts`).

## Три маршрута, и телеграм только там, где дотягиваемся

Первые полсотни касаний ушли в каналы и ботам. Отличить их по адресу нельзя:
`@muradbuildings` и `@ivan` выглядят одинаково, а разница в том, что первому
написать физически невозможно. Знает об этом только телеграм — и спрашивать
его надо до отправки, а не узнавать из ошибки.

Поэтому маршрут решается по контактам сайта, а перед каждой отправкой скаут
задаёт телеграму вопрос «кто это»:

| маршрут | что делает скаут | когда не выходит |
| --- | --- | --- |
| `handle` | `contacts.resolveUsername` по адресу с сайта | не `PeerUser`, бот или удалённый — карточка уходит человеку |
| `phone` | `contacts.importContacts` — номер попадает в контакты, телеграм часто находит по нему аккаунт | `imported` пуст: телеграма на этом номере нет |
| `manual` | ничего: автономно писать некуда | всегда — это и есть маршрут «руками» |

Разбор ответа живёт в `lib/admin/outreach-peer.ts` и не делает ни одного
обращения к сети: иначе эту ветку нельзя было бы прогнать тестом, не поднимая
телеграм. Скаут только приносит ответ и исполняет приговор.

Импортированный номер удаляется сразу после отправки. Две причины.
Телефонная книга рабочего аккаунта, распухшая от проспектов, — это подпись
рассылки, видная любому, кто её посмотрит. И обратная сторона: телеграм
показывает людям «ваш контакт присоединился», и оставленный номер превращает
наше касание в уведомление у половины его знакомых.

Не дотянулись — это **не провал**. Ничего не сломалось, просто автономно сюда
нельзя: карточка переходит в статус `manual`, менеджер пишет в WhatsApp или
звонит, и место в часовом пределе при этом не тратится — до отправки дело не
дошло. Отказ про адресата (`USERNAME_NOT_OCCUPIED`, «Cannot find any entity»)
и отказ про нас (`PEER_FLOOD`, `FLOOD_WAIT`) разведены: первый снимает одну
карточку, второй останавливает очередь целиком.

## Отправили — и перечитываем переписку

Ответ Telegram на отправку означает только, что сервер принял запрос. Что
сообщение лежит у адресата — это другое утверждение: антиспам снимает его уже
после приёма, а у того, кто нас заблокировал, оно исчезает молча. Ошибки нам
в обоих случаях никто не покажет.

Поэтому сразу после отправки скаут читает переписку обратно и ищет в ней своё
сообщение по номеру, который Telegram вернул, — не «в переписке что-то есть»,
а «в переписке есть именно это». Нашлось — в карточке «отправлено · проверено
в переписке». Не нашлось — «отправлено», и рядом строка о том, что
подтверждения нет.

Статус при неудачной проверке не откатывается. Отправка была, и сделать вид,
что её не было, значило бы разрешить второе касание тому же человеку, — а это
ровно то, за что аккаунты и блокируют.

## Ответ ищется по id, а не по адресу

У человека, найденного по номеру, `@адреса` может не быть вовсе — а это как
раз те, у кого на сайте нет телеграма, то есть основная часть маршрута
`phone`. Поэтому при отправке запоминается id, которого телеграм нам вернул
(`prospects.target_user_id`), и входящее сверяется сперва по нему. Адрес
человек меняет, id — нет.

## Ручной маршрут: модель ведёт, отправляет человек

По `manual` переписка идёт в WhatsApp или голосом, и скауту там делать
нечего. Но разговор всё равно ведёт модель:

1. менеджер написал сам и отметил это в карточке — первое письмо ложится в
   ленту, модель считается ведущей;
2. клиент ответил ему на телефон — менеджер переносит ответ в карточку;
3. свип показывает ответ модели, та пишет продолжение;
4. ответ появляется в карточке готовым текстом — отправляет его снова
   человек, тем же путём.

Очередь ответов при этом не запирается: скаут пропускает ручные сообщения и
берёт следующее. Вернуть «ничего нет», наткнувшись на ручное, значило бы
остановить ответы всем, кто стоит за ним, — а там живые люди, которые сами
нам написали.

## Что нужно завести

| Переменная | Где взять |
|---|---|
| `SCOUT_API_ID`, `SCOUT_API_HASH` | https://my.telegram.org → API development tools |
| `SCOUT_SESSION` | `npm run login`, один раз, с телефоном под рукой |
| `SCOUT_CHATS` | список через запятую: `uzdevs,@tashkent_it,-1001234567890`. Числа лучше адресов — см. ниже |
| `TELEGRAM_SCOUT_CHANNEL_ID` | канал оператора, отдельный от чата продаж |
| `ANTHROPIC_API_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | те же, что у сайта |

## Порядок

```
npm install
SCOUT_API_ID=… SCOUT_API_HASH=… npm run login   # печатает строку сессии
npm run dry-run                                  # прогон на заготовленных сообщениях
npm start                                        # живое чтение
```

Холостой прогон не **читает** Telegram: он гоняет `sample.json` через тот же
путь, что и живые сообщения. Нужен, чтобы проверить связку «отсев → модель →
база → канал оператора» до того, как в дело пойдёт настоящий аккаунт.

Писать он при этом пишет — и в базу, и в канал оператора: проверять цепочку
по частям бессмысленно. Поэтому его сигналы помечаются на входе: в базу
ложатся со `status = 'ignored'`, в канал уходят с заголовком «ХОЛОСТОЙ
ПРОГОН — это не лид». Без пометки заготовленные сообщения лежат в ленте
неотличимо от настоящих лидов, и кто-нибудь идёт отвечать выдуманному
человеку. Это уже случалось: 13.09.2026 шесть фикстур пришлось разбирать
руками по базе, и среди них был правдоподобный «интернет-магазин для сети
аптек на 14 точек».

## Адреса или номера

Адрес по имени (`@uzdevs`) скрипт разбирает через сеть при каждом
перезапуске — `contacts.resolveUsername`, на который у Telegram отдельный
тесный лимит. Пять выкаток за день — полторы сотни таких запросов с одного
аккаунта, и после `FLOOD_WAIT` чаты «не открываются» до следующего старта.

Номер (`-1001234567890`) открывается из кэша, без сети. Поэтому при старте
скаут печатает готовые соответствия:

```
scout: номера для SCOUT_CHATS (…): @uzdevs=-1001234567890 @tashkent_it=-1009876543210
```

Скопировать числа в `SCOUT_CHATS` — и старт больше в сеть за адресами не
ходит. Номера работают только для чатов, где аккаунт состоит: список
диалогов запрашивается первым и наполняет кэш.

## Группы из панели — скаут вступает сам

Новые группы не вписывают в `SCOUT_CHATS` на сервере: их добавляет любой
из команды в «Сигналах скаута» → «Группы для скаута», строки лежат в
таблице `scout_chats` (миграция 0180, `lib/scout/extra-chats.ts`,
`extra-chats-store.ts`). Владелец, 06.11.2026: «В разделе находки скаута
сделай возможность добавлять группы для отслеживания всем… В день
самостоятельно не более 10 подписок на группы с интервалом 1-2 часа».

- При старте скаут подмешивает группы к `SCOUT_CHATS`. Новых адресов за
  запуск разбирается не больше восьми (`RESOLVE_PER_START`): лимит на
  `resolveUsername` тот же, что выше. Номер чата, «уже состою» (вступили
  руками, одобрили заявку) и «не откроется» пишутся обратно в строку
  (`rosterPatches`); `FLOOD_WAIT` и сеть адрес не губят.
- Вступает скаут сам, с главного аккаунта (`startJoiner` в `runner.mjs`):
  не больше `JOIN_DAILY_CAP` = 10 попыток в день по Ташкенту, пауза
  `gapAfter` — от часа до двух, своя у строки и та же после перезапуска,
  только с 08:00 до 22:00. Попытка пишется в `tried_at` до запроса,
  поэтому выкатка не обнуляет ни счёт, ни паузу. Ограниченный главный
  аккаунт не вступает.
- Ответ Telegram разбирает `joinOutcome`: `FLOOD_WAIT`, заморозка,
  `CHANNELS_TOO_MUCH` — пауза (`stats_snapshots` «scout-join-pause»);
  нет адреса, ссылка устарела, бан — `error`; закрытая группа —
  `request`, ждём админа; сеть — повтор через 6 часов. Группу, которая
  просит пройти проверку бота, скаут не проходит — вступает человек.
- Сообщения себе в «Избранное» главного аккаунта — строки `stats_snapshots`
  «scout-saved:<имя>» с `{ items: [{ kind: "text", name, text }] }`
  (`lib/scout/saved-outbox.ts`): скаут раз в 5 минут берёт до трёх строк,
  пишет тексты только себе ("me") и ставит «scout-saved-sent:». Так ссылки
  на группы попадают на аккаунт скаута: бот студии ему не напишет.
- Фильтр сообщений — своё множество номеров, а не `NewMessage({ chats })`:
  тот собирается один раз, а новую группу надо читать сразу после
  вступления, без перезапуска.

## Про прокси

Скаут — единственная часть проекта, которая работает не в контейнере, а на
хосте. Настройки рантайма из `Dockerfile` до него не доходят, и одна из них
обязательна: `NODE_OPTIONS=--use-env-proxy`. В юните systemd она уже стоит, а
руками скрипт запускается так:

```
set -a; . /opt/devuz/.env; set +a
NODE_OPTIONS=--use-env-proxy npm run dry-run
```

Без флага ломается ровно половина, и ломается тихо: чтение чатов идёт через
собственный мост и работает, а разбор и сигнал оператору — обычный `fetch` к
Anthropic и к `api.telegram.org`, и напрямую с сервера не отвечает ни один из
них. В журнале это выглядит как «разобрано 0», то есть как будто модель
ничего не нашла.

## Про аккаунт

В чаты скрипт **не вступает** и вступать не умеет — намеренно. Массовое
вступление это как раз то поведение, по которому аккаунт получает
ограничение. Входит человек, сам и не за один день.

Аккаунт лучше отдельный, а не основной. Не из-за чтения — из-за ответов:
отвечает оператор своими руками, и если аккаунт однажды ограничат за
активность в чатах, вместе с ним потеряется личная переписка. Отдельный
аккаунт стоит одной сим-карты и снимает этот риск целиком.

## Настройки

| Переменная | По умолчанию | Что делает |
|---|---|---|
| `SCOUT_FLUSH_MS` | 60000 | сколько ждать неполную пачку |
| `SCOUT_MAX_BATCH` | 20 | размер пачки, при котором она уходит сразу |
| `SCOUT_MODEL` | общая модель сайта | чем разбирать |
| `SCOUT_MIN_SCORE` | 60 | ниже какой оценки сигнал не показывать оператору |
| `SCOUT_OUTREACH_MS` | 120000 | как часто заглядывать в очередь первых касаний |
| `SCOUT_REPLY_MS` | 60000 | как часто отдавать ответы по начатым разговорам |

Порог поднимают, когда в ленте появляется шум: на доске объявлений
шестидесяти мало, в клубе предпринимателей — в самый раз. Значение вне
1–100 (в том числе пустая строка) игнорируется: порог 0 означал бы «слать
всё подряд», а это ровно то, от чего порог защищает.


## OpenAI migration (disabled until approved)

The legacy Anthropic provider remains the default (unset or empty, or explicitly
`SCOUT_PROVIDER=anthropic`). An unrecognized non-empty provider setting fails
closed instead of silently routing to Anthropic. There is no automatic
cross-provider fallback. Do not set `SCOUT_PROVIDER=openai`
until the execution environment is in a supported region, direct API access
without proxy is verified, the API key is provisioned securely, the data
processing/retention review is complete and a synthetic control run passes.
`SCOUT_OPENAI_REGION_VERIFIED=1` and `SCOUT_OPENAI_DATA_VERIFIED=1` are
explicit operator attestations, not automatic geolocation or privacy checks.
The legacy proxy configuration is not supported for this provider.
For this migration, both the live worker and host smoke reject a model other
than `gpt-5.4-mini` or an explicit threshold other than 60. An unset model
or threshold uses the accepted defaults. Revalidate the configuration before
changing these gates; legacy provider threshold configuration is unchanged.

OpenAI mode also requires `SCOUT_QUEUE_DIR` (absolute path outside the
checkout, persistent disk, worker-owned directory with permissions 0700)
and `SCOUT_QUEUE_KEY` (dedicated random 32-byte key encoded as 64 hex
characters, provision through restricted environment, never commit or log it).
Keep the key stable across releases; losing it prevents recovery.
Do not run more than one worker on the same queue directory.

The journal encrypts each incoming record with AES-256-GCM, writes it before
processing, and removes it only after successful processing and persistence.
On restart, unacknowledged records are replayed. Database deduplication is
still by chat/message pair. Failed batches retry after 60 seconds. The
queue is limited to 10,000 records and 64 KiB per record. A full or unwritable
queue stops the listener with a diagnostic, rather than silently discarding
an existing record. On startup with a full journal, intake stays closed while
up to three scheduled backoff retries give rotated/isolated records a chance
to free capacity. If still full, startup fails closed; an operator must review
persistent failures (the bounded retries are not a guarantee of a full scan). Messages not yet committed during disk failure are not
guaranteed recoverable; upstream catch-up is a separate task. Corrupt
records fail closed. No automatic deletion of unresolved records; review
retention and incident handling before activation. Disk and key backups must
follow the approved data policy.

For rollback, leave the encrypted queue and key intact. Legacy mode does not
replay the OpenAI queue. Use isolated synthetic tests, not the existing live
dry-run (it can write to the database and notify operators).

### Standalone host smoke

Only on the approved host, using the same reviewed environment and effective
user as the worker, run `node --import ../tests/alias-hook.mjs host-smoke.mjs --synthetic-only`
from the scout directory, using its installed dependencies. Never start the live runner for this check. The
smoke checks the provider gate, journal configuration, directory access and
free record capacity before reading the API key or calling the fixed synthetic
probe. The ordinary positive must qualify by score, the negative must not
qualify, and the subcontract probe must actually be classified as subcontract
(not merely receive a high score). `queue_unavailable` is a fixed error code: no path, record or key is
printed. It does not decrypt existing records, prove fsync/disk persistence,
verify the previous key, confirm exclusive worker ownership or perform the
production database/Telegram acceptance test. A full journal needs reviewed
recovery, not deletion or rekeying. No database writes or client messages.

## Production acceptance evidence (after #999 cutover gates)

Do not use the old live dry-run or start a second live listener for acceptance.
The legacy proxy instructions above apply only to the legacy provider, never to
the OpenAI host smoke or worker.

Record the deployed commit, host identity verified against the provider's
trusted SSH fingerprint, service/user, supported execution region, direct
network path, and the approvals for key provisioning, data transfer, retention
and the isolated internal test destination. Record only status, not secret
values, raw chat content or contact identifiers. A GitHub runner success or
the database region does not establish the worker's location.

After these gates, use the standalone synthetic-only host smoke first. A
successful smoke proves neither durable database storage nor Telegram delivery.
Before a full-path test, establish a reviewed test source and internal test
destination, prevent all customer-facing outreach/replies and isolate the
test from normal lead routing. If that separation cannot be demonstrated,
stop; do not use the normal live input or live dry-run as a substitute.

For a single uniquely identified synthetic candidate and its replay, capture
the following evidence without recording the actual message or recipient:

- prefilter accepts the candidate; a complete verdict is received from the
  selected model; the threshold is 60; usage is recorded for the invocation;
- exactly one signal row exists for the test chat/message pair before and after
  replay; check the actual database uniqueness constraint on
  `(chat_id, message_id)` and the resulting count, not just the in-memory
  mock. Do not weaken this constraint or delete existing data for acceptance;
- the approved internal test destination receives the expected notice and
  the row is marked delivered. Replaying the same persisted input must not
  create another signal or send another immediate notice;
- the queue acknowledges the test record only after the required processing
  succeeds; check heartbeat, classified/candidate totals and unresolved
  failures, then verify the next normal scheduled pass in the approved
  environment.

Run provider/database outage and restart scenarios on an isolated copy, not by
deliberately breaking production. A failed notification can be retried from the
saved row; the Telegram send and database delivery marker are not atomic.
A crash or ambiguous acknowledgement between send and mark can cause a repeat
internal notice. Unique signal storage is not an exactly-once Telegram delivery
guarantee. Do not claim otherwise or blindly replay ambiguous sends during
acceptance. Any stronger delivery guarantee requires separate design/review.
Preserve the encrypted journal and key during rollback, and report separately
which checks passed, which were blocked, and which remain unproved.

### Cloned-host handover

An image clone can inherit the same Telegram sessions, database credentials,
local queue state, timers and enabled services as the source host. A stopped
Scout unit on the destination alone does not establish a single writer: check
watchdog/cron, auto-start policies, the web container and any other writers
under the coordinated #999 cutover. Do not start the cloned live runner for
acceptance; it also has outreach/reply timers and reads group settings from the
shared database. The standalone smoke is not a substitute for this isolation.

If both copies were running, record the overlap interval and reconcile
read-only aggregate evidence (heartbeats, input checkpoints, signal uniqueness,
notification and outreach outcomes) before resuming; a unique signal index
alone cannot exclude repeated external side effects or missed incoming updates.
Do not delete, rekey, overwrite or combine either host's queue, session files
or database rows to resolve uncertainty. Agree a checkpoint and reviewed
recovery procedure with the cutover owner first. Preserve the old host for
rollback; only the designated host may resume the live worker once data,
network, credentials, isolated test and single-writer gates are verified.
