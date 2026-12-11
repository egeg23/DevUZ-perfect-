#!/usr/bin/env bash
#
# Разворачивает текущую ветку на VPS. Запускается GitHub Action по SSH, но
# работает и руками: ssh на сервер, затем /opt/devuz/scripts/vps-deploy.sh
#
# Скрипт намеренно не создаёт .env. Секреты живут на сервере и переживают
# любой деплой: положить их в репозиторий или генерировать при выкатке
# означало бы однажды перезаписать боевые ключи.

set -euo pipefail

APP_DIR="${APP_DIR:-/opt/devuz}"
BRANCH="${BRANCH:-main}"

cd "$APP_DIR"

# A queued/replayed workflow must never deploy an image for a different checkout.
# Manual deployments with no registry image continue to build the current checkout.
verify_deploy_target() {
  local sha="$1"
  if [ -n "${DEPLOY_IMAGE:-}" ] && [ "${DEPLOY_IMAGE##*:}" != "$sha" ]; then
    echo "✗ Deploy image SHA differs from checkout target $sha; refusing stale deployment before service changes." >&2
    return 1
  fi
}


# A single subsequent AGENTS.md-only commit is ignored by the deploy workflow.
# It must not strand a valid runtime build. Prove first-parent ancestry and
# identical runtime trees, then use the actual image commit for checkout/health.
# All other newer commits (including unverified history) still fail closed.
select_deploy_checkout() {
  local latest="$1" target="${DEPLOY_IMAGE:-}"
  target="${target##*:}"
  if [ -n "$target" ] && [ "$target" != "$latest" ] &&
     [[ "$target" =~ ^[0-9a-f]{40}$ ]] &&
     [ "$(git rev-parse "$latest^1" 2>/dev/null || true)" = "$target" ] &&
     git diff --quiet --ignore-submodules=none --no-ext-diff "$target" "$latest" -- . ':(top,exclude)AGENTS.md'; then
    echo "  · Newer main changes only AGENTS.md; deploying verified runtime revision $target." >&2
    printf '%s\n' "$target"
    return 0
  fi
  verify_deploy_target "$latest" || return 1
  printf '%s\n' "$latest"
}

# Прокси из .env — для приложения, а не для выкатки.
#
# В контейнер он попадает через docker-compose, который читает тот же .env
# сам; скрипту он не нужен и только мешает. GitHub, реестр npm и Docker Hub
# с этого сервера открываются напрямую, а через внешний прокси GitHub
# отвечает 403 — и выкатка падает на первой же строке, сообщая про доступ к
# репозиторию.
#
# Ловушка срабатывает не всегда, а только когда скрипт запускают руками:
# Action заходит по ssh в чистую оболочку, а человек перед этим выполняет
# «set -a; . /opt/devuz/.env; set +a», чтобы поработать со скаутом, — и те
# же переменные достаются git. Отсюда «у меня падает, а из Action едет».
unset HTTPS_PROXY HTTP_PROXY ALL_PROXY https_proxy http_proxy all_proxy

# Скрипт обновляет сам себя, и без перезапуска это ломается двумя способами.
#
# Первый заметили на выкатке админки. GitHub Action запускает
# /opt/devuz/scripts/vps-deploy.sh — тот, что уже лежит на сервере. Он
# забирает новый код, но продолжает выполнять СВОЮ, старую логику. То есть
# любое изменение самого скрипта применяется только со следующей выкатки, и
# понять это по логу невозможно: он выглядит успешным. Так и вышло — новые
# юниты systemd не установились, потому что старая версия про них не знала.
#
# Второй хуже и до сих пор не выстрелил только по везению. bash читает скрипт
# не целиком, а по мере выполнения, запоминая смещение в файле. git reset
# --hard подменяет файл под ним, и дальше bash читает со старого смещения в
# новом содержимом — то есть с середины произвольной строки.
#
# Поэтому: забрали код и сразу передали управление свежей копии. Переменная
# не даёт зациклиться.
if [ -z "${DEVUZ_DEPLOY_REEXEC:-}" ]; then
  # Одна выкатка за раз — и на самом сервере, а не только в GitHub.
  #
  # 07.10.2026 GitHub потерял задачу выкатки 392f1d8: на сервере сборка уже
  # шла, а в Actions задачи не стало, и её запустили снова. Две сборки
  # Next.js одновременно на одном сервере забрали весь процессор: сайт и бот
  # отвечали через раз, свип напоминаний полчаса подряд не укладывался в
  # минуту. Очередь GitHub (concurrency) про потерянную задачу не знает —
  # знает только замок здесь. Дескриптор переживает exec ниже, так что замок
  # держится до конца выкатки. Ждём до 15 минут: дольше — значит, предыдущая
  # зависла, и честнее упасть с ясной строкой, чем собираться рядом с ней.
  # Путь без TMPDIR: его же читает сторож (deploy/watchdog.sh), чтобы не
  # перезапускать контейнер посреди выкатки.
  exec 9>/tmp/devuz-deploy.lock
  if ! flock -w 900 9; then
    echo "✗ Другая выкатка идёт на сервере дольше 15 минут — эту не начинаю." >&2
    exit 1
  fi

  echo "▸ Забираем $BRANCH"

  # Ни одного вопроса в пустоту.
  #
  # git, которому отказали в доступе, спрашивает логин, а ssh — парольную
  # фразу ключа. Спросить в Action не у кого: выкатка встаёт и висит до
  # command_timeout — десять минут вместо десяти секунд, и всё это время в
  # логе ни строчки о причине. Мёртвый доступ обязан падать сразу и словами.
  export GIT_TERMINAL_PROMPT=0
  export GIT_SSH_COMMAND="${GIT_SSH_COMMAND:-ssh -o BatchMode=yes -o ConnectTimeout=10}"

  if git fetch --depth 2 origin "$BRANCH"; then
    SELECTED_SHA="$(select_deploy_checkout "$(git rev-parse "origin/$BRANCH")")"
    git reset --hard "$SELECTED_SHA"
  else
    # Запасной путь — тот же репозиторий по HTTPS без ключа.
    #
    # Сюда приходим, когда у сервера не стало доступа к GitHub: ключ убрали
    # из репозитория, он истёк по сроку, сменился адрес. Раньше выкатка на
    # этом заканчивалась — Action краснел, а сайт молча оставался на
    # позавчерашнем коммите, и понять это можно было только глазами.
    #
    # Репозиторий публичный: на чтение не нужно ни ключа, ни токена, и
    # протухнуть тут нечему в принципе. Поэтому запасной путь — не костыль,
    # а тот единственный, который не может однажды закончиться по сроку.
    ORIGIN_URL="$(git remote get-url origin 2>/dev/null || true)"
    case "$ORIGIN_URL" in
      git@github.com:*)       FALLBACK="https://github.com/${ORIGIN_URL#git@github.com:}" ;;
      ssh://git@github.com/*) FALLBACK="https://github.com/${ORIGIN_URL#ssh://git@github.com/}" ;;
      https://*)              FALLBACK="$ORIGIN_URL" ;;
      *)                      FALLBACK="" ;;
    esac

    if [ -z "$FALLBACK" ]; then
      echo "✗ origin ($ORIGIN_URL) не ответил, и запасного адреса из него не вывести." >&2
      exit 1
    fi

    echo "  · origin не ответил — забираю по HTTPS: $FALLBACK" >&2

    # origin при этом НЕ переписывается, и это не мелочь: у него может быть
    # ключ с правом записи. Починить выкатку, отняв у сервера право push, —
    # обмен не в нашу пользу, а заметить пропажу было бы некому.
    #
    # Токен, если его дал Action, живёт один запуск и на сервере не остаётся;
    # нужен он только тому дню, когда репозиторий станет закрытым. Передаётся
    # окружением, а не в адресе: адрес виден всем в выводе ps, окружение
    # чужому процессу — нет.
    if [ -n "${DEPLOY_TOKEN:-}" ] && git \
      -c credential.helper= \
      -c credential.helper='!f() { echo username=x-access-token; echo "password=$DEPLOY_TOKEN"; }; f' \
      fetch --depth 2 "$FALLBACK" "$BRANCH"; then
      :
    elif git fetch --depth 2 "$FALLBACK" "$BRANCH"; then
      :
    else
      echo "✗ Код не забрался ни через origin, ни по HTTPS." >&2
      echo "  Сайт остался на $(git rev-parse --short HEAD). Осмотр связи: вкладка Actions, «Проверка связи с сервером»." >&2
      exit 1
    fi

    SELECTED_SHA="$(select_deploy_checkout "$(git rev-parse FETCH_HEAD)")"
    git reset --hard "$SELECTED_SHA"

    # Метка origin/$BRANCH иначе осталась бы на позавчерашнем коммите, и
    # пришедший руками человек увидел бы в git log отставание, которого нет.
    git update-ref "refs/remotes/origin/$BRANCH" FETCH_HEAD
  fi

  export DEVUZ_DEPLOY_REEXEC=1
  exec bash "$APP_DIR/scripts/vps-deploy.sh"
fi

CHECKOUT_SHA="$(git rev-parse HEAD)"
verify_deploy_target "$CHECKOUT_SHA"

if [ ! -f .env ]; then
  echo "✗ Нет $APP_DIR/.env — без него контейнер поднимется без ключей." >&2
  echo "  Возьмите за образец .env.example и заполните на сервере." >&2
  exit 1
fi

# Свои правила nginx сайта — файлами в /etc/nginx/snippets/devuz-extra (эту
# папку подключает блок devuz.studio, туда же кладёт свой файл панель SIA).
# Ставятся только при изменении; nginx -t не прошёл — файл снимается, прежний
# возвращается, выкатка идёт дальше: сайт работает и без этих правил.
# 13.11.2026: картинки, шрифты и ролики главной — без ограничения частоты
# (deploy/nginx-extra/devuz-static.conf), Lighthouse ловил 429 на логотипах.
if [ -d "$APP_DIR/deploy/nginx-extra" ] && [ "$(id -u)" = "0" ] && [ -d /etc/nginx/snippets ] \
   && grep -Rqs 'snippets/devuz-extra' /etc/nginx/sites-enabled/; then
  SN=/etc/nginx/snippets/devuz-extra
  mkdir -p "$SN"
  for src in "$APP_DIR"/deploy/nginx-extra/*.conf; do
    [ -f "$src" ] || continue
    dst="$SN/$(basename "$src")"
    cmp -s "$src" "$dst" && continue
    prev=""
    if [ -f "$dst" ]; then prev="$dst.prev"; cp "$dst" "$prev"; fi
    cp "$src" "$dst"
    if nginx -t >/dev/null 2>&1 && systemctl reload nginx; then
      echo "▸ nginx: $(basename "$src") обновлён"
      [ -n "$prev" ] && rm -f "$prev"
    else
      echo "  ✗ nginx не принял $(basename "$src") — возвращаю как было" >&2
      if [ -n "$prev" ]; then mv "$prev" "$dst"; else rm -f "$dst"; fi
      nginx -t >/dev/null 2>&1 && systemctl reload nginx || true
    fi
  done
fi

# Хеш коммита уезжает в образ, чтобы /api/health показывал, что именно
# сейчас крутится на сервере. Без этого «я же выкатил» невозможно проверить.
GIT_COMMIT="${CHECKOUT_SHA:0:7}"
export GIT_COMMIT
grep -q '^GIT_COMMIT=' .env && sed -i "s/^GIT_COMMIT=.*/GIT_COMMIT=$GIT_COMMIT/" .env || echo "GIT_COMMIT=$GIT_COMMIT" >> .env

# Системные юниты ставятся отсюда, а не руками: иначе они существуют только на
# том сервере, где кто-то однажды выполнил cp, и правка таймера в репозитории
# ни на что не влияет. Шаг идемпотентный — сравнивает и трогает systemd только
# когда файл реально изменился.
install_unit() {
  local src="$APP_DIR/deploy/$1" dst="/etc/systemd/system/$1"
  [ -f "$src" ] || return 0
  if ! cmp -s "$src" "$dst"; then
    cp "$src" "$dst"
    echo "  · $1 обновлён"
    UNITS_CHANGED=1
  fi
}

UNITS_CHANGED=0
if [ -d "$APP_DIR/deploy" ] && [ "$(id -u)" = "0" ]; then
  echo "▸ Системные юниты"
  install_unit devuz-backup.service
  install_unit devuz-backup.timer
  install_unit devuz-reminders.service
  install_unit devuz-reminders.timer
  install_unit devuz-watchdog.service
  install_unit devuz-watchdog.timer
  install_unit devuz-scout.service
  install_unit devuz-bot.service
  install_unit devuz-maximova-bot.service
  install_unit devuz-ai-staff-bot.service
  install_unit devuz-claudery-bot.service
  # daemon-reload нужен только когда файл юнита изменился.
  [ "$UNITS_CHANGED" = "1" ] && systemctl daemon-reload

  # А вот включение таймеров проверяется на КАЖДОЙ выкатке, а не только
  # когда изменились файлы юнитов. Раньше оно было вложено в проверку
  # UNITS_CHANGED, и получалась ловушка ровно на обычном порядке действий:
  #
  #   1. выкатка ставит юниты (UNITS_CHANGED=1), но переменной ещё нет —
  #      таймер не включается, в вывод уходит предупреждение;
  #   2. владелец дописывает переменную в .env;
  #   3. следующая выкатка не меняет файлы юнитов (UNITS_CHANGED=0) —
  #      и блок включения не выполняется вовсе.
  #
  # Итог: таймер не включается никогда, притом что переменная задана и
  # предупреждений больше нет. Бэкапы молча не делаются.
  #
  # systemctl enable --now на уже включённом активном таймере — пустая
  # операция, так что выполнять это каждый раз безопасно.

  # Без строки подключения бэкап падал бы каждую ночь и писал в journal,
  # создавая видимость работающей защиты там, где её нет.
  if grep -q '^SUPABASE_DB_URL=.\+' "$APP_DIR/.env"; then
    systemctl enable --now devuz-backup.timer >/dev/null 2>&1
    echo "  · таймер бэкапов включён"
  else
    echo "  · SUPABASE_DB_URL не задан — таймер бэкапов не включаю" >&2
  fi

  # Та же логика: без секрета свип получает 403 каждые пять минут и
  # засоряет journal, создавая видимость работающей рассылки.
  if grep -q '^REMINDER_SWEEP_SECRET=.\+' "$APP_DIR/.env"; then
    systemctl enable --now devuz-reminders.timer >/dev/null 2>&1
    echo "  · таймер напоминаний включён"
  else
    echo "  · REMINDER_SWEEP_SECRET не задан — таймер напоминаний не включаю" >&2
  fi

  # Сторож (deploy/watchdog.sh) нужен всегда: ему хватает порта из .env.
  systemctl enable --now devuz-watchdog.timer >/dev/null 2>&1
  echo "  · сторож контейнера включён"

  # Скаут — долгоживущий слушатель, а не задача по расписанию. Включается
  # только когда есть и строка сессии, и список чатов: без любого из двух он
  # падал бы каждые тридцать секунд и засорял journal.
  #
  # Зависимости ставятся здесь же: у скаута свой package.json, чтобы сайту
  # не достались его пакеты.
  if grep -q '^SCOUT_SESSION=.\+' "$APP_DIR/.env" && grep -q '^SCOUT_CHATS=.\+' "$APP_DIR/.env"; then
    SCOUT_READY=1

    if [ -d "$APP_DIR/scout" ]; then
      ( cd "$APP_DIR/scout" && npm install --omit=dev --no-audit --no-fund >/dev/null 2>&1 ) \
        || { echo "  · зависимости скаута не поставились" >&2; SCOUT_READY=0; }
    fi

    # И зависимости сайта — на хост, а не только в образ.
    #
    # Скаут берёт отсев, разбор и запись из lib/, то есть из кода сайта, а тот
    # импортирует @anthropic-ai/sdk и @supabase/supabase-js. Node ищет пакет
    # от файла, который его импортирует: для /opt/devuz/lib/… это
    # /opt/devuz/node_modules — scout/node_modules он не увидит, сколько туда
    # ни клади. Сайт собирается внутри образа, поэтому на хосте этой папки
    # не было вовсе, и скаут падал бы на первом же импорте, уходя в
    # перезапуск каждые тридцать секунд.
    #
    # ci, а не install: воспроизводимо и не переписывает package-lock, который
    # следующая выкатка всё равно снесёт через git reset. Условие — чтобы не
    # платить полторы минуты за переустановку на каждой выкатке: lock новее
    # папки бывает только тогда, когда он изменился.
    if [ ! -d "$APP_DIR/node_modules" ] || [ "$APP_DIR/package-lock.json" -nt "$APP_DIR/node_modules" ]; then
      echo "  · ставлю зависимости сайта на хост — без них скаут не запускается"
      ( cd "$APP_DIR" && npm ci --omit=dev --no-audit --no-fund >/dev/null 2>&1 ) \
        || { echo "  · не поставились — скаут не запускаю" >&2; SCOUT_READY=0; }
    fi

    if [ "$SCOUT_READY" = "1" ]; then
      systemctl enable --now devuz-scout.service >/dev/null 2>&1
      systemctl restart devuz-scout.service >/dev/null 2>&1
      echo "  · скаут запущен"
    fi
  else
    echo "  · SCOUT_SESSION или SCOUT_CHATS не заданы — скаут не запускаю" >&2
  fi

  # Бот забирает обновления у Telegram сам — через прокси, а умер прокси —
  # напрямую (lib/egress.mjs): входящие соединения от Telegram к этому
  # серверу рвутся, и вебхук доставлял /login с опозданием в минуты. Нужны токен и общий с
  # приложением секрет. Перезапуск на каждой выкатке — как у скаута.
  if grep -q '^TELEGRAM_BOT_TOKEN=.\+' "$APP_DIR/.env" && grep -q '^TELEGRAM_WEBHOOK_SECRET=.\+' "$APP_DIR/.env"; then
    systemctl enable --now devuz-bot.service >/dev/null 2>&1
    systemctl restart devuz-bot.service >/dev/null 2>&1
    echo "  · бот забирает обновления сам"
  else
    echo "  · TELEGRAM_BOT_TOKEN или TELEGRAM_WEBHOOK_SECRET не заданы — бот не запускаю" >&2
  fi
  # Бот школы Дарьи Максимовой — тот же поллер с другим токеном. Нужны токен,
  # общий с приложением секрет и имя бота (без имени сайт не соберёт ссылку
  # на вход). Нет чего-то — не запускаем: сайт честно покажет, что вход и
  # уведомления ещё не подключены, а заявки всё равно сохраняются.
  if grep -q '^MAXIMOVA_BOT_TOKEN=.\+' "$APP_DIR/.env" && grep -q '^MAXIMOVA_BOT_SECRET=.\+' "$APP_DIR/.env" \
    && grep -q '^MAXIMOVA_BOT_USERNAME=.\+' "$APP_DIR/.env"; then
    systemctl enable --now devuz-maximova-bot.service >/dev/null 2>&1
    systemctl restart devuz-maximova-bot.service >/dev/null 2>&1
    echo "  · бот Дарьи забирает обновления"
  else
    echo "  · MAXIMOVA_BOT_TOKEN, MAXIMOVA_BOT_SECRET или MAXIMOVA_BOT_USERNAME не заданы — бот Дарьи не запускаю" >&2
  fi
  # Бот ИИ-сотрудников — тот же поллер, но токен и секрет он берёт из
  # хранилища Supabase сам (POLLER_FROM_VAULT): в .env их нет. Нужен только
  # сервисный ключ базы — он есть всегда, пока работает сайт. Нет токена в
  # хранилище — поллер ждёт его, а не падает.
  if grep -q '^SUPABASE_SERVICE_ROLE_KEY=.\+' "$APP_DIR/.env"; then
    systemctl enable --now devuz-ai-staff-bot.service >/dev/null 2>&1
    systemctl restart devuz-ai-staff-bot.service >/dev/null 2>&1
    echo "  · бот ИИ-сотрудников забирает обновления"
    # Бот Claudery — так же: токен и секрет из хранилища, пока их нет — ждёт.
    systemctl enable --now devuz-claudery-bot.service >/dev/null 2>&1
    systemctl restart devuz-claudery-bot.service >/dev/null 2>&1
    echo "  · бот Claudery забирает обновления"
  else
    echo "  · SUPABASE_SERVICE_ROLE_KEY не задан — бот ИИ-сотрудников не запускаю" >&2
  fi
fi

# Аргументы сборки и проверки берутся из .env по одному, а не через source:
# тот же файл несёт HTTPS_PROXY, и docker build передал бы его внутрь сборки
# как build-arg — npm ci пошёл бы через прокси скаута.
envval() {
  grep -m1 "^$1=" "$APP_DIR/.env" | cut -d= -f2- | sed -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'$/\1/"
}

# Предыдущий образ — под своей меткой, чтобы было на что откатиться, если
# новый не поднимется (см. ниже). Иначе переметка новой сборки оставила бы
# его безымянным, а docker image prune в конце выкатки — стёр.
if docker image inspect devuz:latest >/dev/null 2>&1; then
  docker tag devuz:latest devuz:previous
fi

# Образ приезжает готовым из реестра GitHub (.github/workflows/deploy-vps.yml).
#
# 07.10.2026 пять выкаток подряд собирали сайт прямо здесь, на боевом
# сервере с полутора десятками чужих сайтов: каждая сборка на минуты
# забирала весь процессор, и сайт, бот, прототипы, свип напоминаний
# отвечали через раз. Теперь на сервере остаётся только docker pull.
#
# Сборка на месте никуда не делась — это запасной путь: запуск руками без
# DEPLOY_IMAGE, реестр не ответил, другая архитектура, или в образ вшиты не
# те открытые значения, что в .env. Истина — всегда .env на сервере.
PUBLIC_SIGNATURE="$(envval NEXT_PUBLIC_SITE_URL)|$(envval NEXT_PUBLIC_SUPABASE_URL)|$(envval NEXT_PUBLIC_YANDEX_METRIKA_ID)|$(envval NEXT_PUBLIC_GA_ID)"
# Старые образы из реестра: каждая выкатка забирает свой, около 800 МБ, а
# image prune их не трогает — у них есть имя. 13.10.2026 они заняли диск
# целиком (97 ГБ), и выкатка не смогла даже забрать код. Оставляем образ, на
# котором стоит сайт (devuz:latest), и devuz:previous для отката.
drop_old_images() {
  local repo keep ref full
  repo="${DEPLOY_IMAGE%:*}"
  [ -n "$repo" ] && [ "$repo" != "${DEPLOY_IMAGE:-}" ] || repo="ghcr.io/egeg23/devuz"
  keep="$(docker image inspect --format '{{.Id}}' devuz:latest devuz:previous 2>/dev/null | sort -u || true)"
  [ -n "$keep" ] || return 0
  docker images --format '{{.Repository}}:{{.Tag}}' "$repo" 2>/dev/null | while read -r ref; do
    full="$(docker image inspect --format '{{.Id}}' "$ref" 2>/dev/null || true)"
    printf '%s\n' "$keep" | grep -qxF "$full" || docker rmi "$ref" >/dev/null 2>&1 || true
  done || true
}

IMAGE_READY=0
if [ -n "${DEPLOY_IMAGE:-}" ] && [ "$(uname -m)" = "x86_64" ]; then
  echo "▸ Забираем образ $DEPLOY_IMAGE"
  # Токен задачи — одним входом в реестр, и тут же выход: в
  # ~/.docker/config.json ему оставаться незачем, он и так истекает.
  if [ -n "${DEPLOY_TOKEN:-}" ]; then
    printf '%s' "$DEPLOY_TOKEN" | docker login ghcr.io -u "${DEPLOY_ACTOR:-x-access-token}" --password-stdin >/dev/null 2>&1 \
      || echo "  · вход в реестр не удался — пробую без него" >&2
  fi
  # Скачивание — не дольше PULL_TIMEOUT. 18.11.2026 docker pull образа
  # c40cd00 повис без ответа реестра: задача Actions отвалилась через 55
  # минут, а pull на сервере остался жить и держал замок выкатки, и
  # следующая (2322b81) через 15 минут ожидания сдалась. Повисший pull
  # обрываем — но не через 10 минут: образ с картинками макетов больше
  # гигабайта, и сервер качает его до 25 минут (12.11.2026). При пределе в
  # 10 минут 18.11.2026 две выкатки подряд (8cb4cbf, e49ac8e) обрывали
  # нормальное скачивание и садились собирать Next.js на боевом сервере —
  # 40 минут полной нагрузки и всё равно «Run Command Timeout».
  if timeout --kill-after=30 "${PULL_TIMEOUT:-2400}" docker pull --quiet "$DEPLOY_IMAGE" >/dev/null 2>&1; then
    IMAGE_REV="$(docker image inspect --format '{{ index .Config.Labels "org.opencontainers.image.revision" }}' "$DEPLOY_IMAGE" 2>/dev/null || true)"
    if [ "$IMAGE_REV" != "$CHECKOUT_SHA" ]; then
      docker logout ghcr.io >/dev/null 2>&1 || true
      echo "✗ Registry image revision does not match checkout $CHECKOUT_SHA; refusing image." >&2
      exit 1
    fi
    BAKED="$(docker image inspect --format '{{ index .Config.Labels "studio.devuz.public" }}' "$DEPLOY_IMAGE" 2>/dev/null || true)"
    if [ "$BAKED" = "$PUBLIC_SIGNATURE" ]; then
      docker tag "$DEPLOY_IMAGE" devuz:latest
      IMAGE_READY=1
      echo "  · образ из реестра, собран в GitHub"
    else
      echo "  · в образе вшиты не те открытые значения, что в .env (${BAKED:-метки нет}) — соберу сам" >&2
    fi
  else
    # Не собираем на месте: сборка здесь дольше скачивания и роняет все
    # сайты сервера. Сайт остаётся на прежнем образе, выкатка — красной,
    # следующая выкатка или «Re-run jobs» попробует снова.
    docker logout ghcr.io >/dev/null 2>&1 || true
    echo "✗ Реестр не отдал образ за ${PULL_TIMEOUT:-2400} с — сайт остаётся на прежней версии, на сервере не собираю" >&2
    exit 1
  fi
  docker logout ghcr.io >/dev/null 2>&1 || true
fi

if [ "$IMAGE_READY" = "0" ]; then
  echo "▸ Собираем образ на сервере ($GIT_COMMIT)"

  # Сборка — самое тяжёлое, что здесь может происходить: npm ci и next build
  # на пару минут забирают весь процессор, и работающий сайт вместе с ботом
  # отвечает с опозданием. Telegram ждёт от вебхука считаные секунды; не
  # дождавшись, откладывает доставку на минуты.
  #
  # Поэтому образ собирается с пониженным приоритетом. cpu-shares действуют
  # только при нехватке процессора и отдают его тому, кто уже обслуживает
  # людей (у контейнера по умолчанию 1024). Компоуз такого флага не умеет —
  # собираем сами, а поднимаем уже готовый образ.
  docker build \
    --cpu-shares 128 \
    --build-arg "NEXT_PUBLIC_SITE_URL=$(envval NEXT_PUBLIC_SITE_URL)" \
    --build-arg "NEXT_PUBLIC_SUPABASE_URL=$(envval NEXT_PUBLIC_SUPABASE_URL)" \
    --build-arg "NEXT_PUBLIC_YANDEX_METRIKA_ID=$(envval NEXT_PUBLIC_YANDEX_METRIKA_ID)" \
    --build-arg "NEXT_PUBLIC_GA_ID=$(envval NEXT_PUBLIC_GA_ID)" \
    --build-arg "GIT_COMMIT=$GIT_COMMIT" \
    -t devuz:latest "$APP_DIR"
fi

# Промо-материалы партнёров лежат на диске хоста, а не в контейнере: тот
# пересобирается на каждой выкатке, и всё, что внутри, пропадает. Папку
# создаём здесь и отдаём пользователю контейнера (nextjs, uid 1001 — см.
# Dockerfile): иначе docker создаст её сам, от root, и первая же загрузка
# упадёт с «permission denied». Содержимое выкатка не трогает. Вне
# $APP_DIR намеренно: там git, и файлы в нём — чужие для репозитория.
# «|| true»: переменной может не быть в .env, grep тогда вернёт 1, и set -e
# оборвал бы выкатку на пустом месте.
MEDIA_HOST_DIR="$(envval MEDIA_HOST_DIR || true)"
MEDIA_HOST_DIR="${MEDIA_HOST_DIR:-/var/lib/devuz/media}"
export MEDIA_HOST_DIR
if [ "$(id -u)" = "0" ]; then
  mkdir -p "$MEDIA_HOST_DIR/promo" "$MEDIA_HOST_DIR/tmp"
  chown -R 1001:1001 "$MEDIA_HOST_DIR"
else
  mkdir -p "$MEDIA_HOST_DIR/promo" "$MEDIA_HOST_DIR/tmp" 2>/dev/null || true
  [ -w "$MEDIA_HOST_DIR" ] || echo "  · $MEDIA_HOST_DIR недоступна на запись — промо-материалы не загрузятся" >&2
fi

# База школы Дарьи (SQLite) — на диске хоста, в России: там персональные
# данные родителей, и они не должны пропадать при пересборке образа. Та же
# схема, что у промо-материалов: папка отдаётся пользователю контейнера.
MAXIMOVA_HOST_DIR="$(envval MAXIMOVA_HOST_DIR || true)"
MAXIMOVA_HOST_DIR="${MAXIMOVA_HOST_DIR:-/var/lib/devuz/maximova}"
export MAXIMOVA_HOST_DIR
if [ "$(id -u)" = "0" ]; then
  mkdir -p "$MAXIMOVA_HOST_DIR"
  chown -R 1001:1001 "$MAXIMOVA_HOST_DIR"
  chmod 700 "$MAXIMOVA_HOST_DIR"
else
  mkdir -p "$MAXIMOVA_HOST_DIR" 2>/dev/null || true
  [ -w "$MAXIMOVA_HOST_DIR" ] || echo "  · $MAXIMOVA_HOST_DIR недоступна на запись — заявки школы Дарьи не сохранятся" >&2
fi

echo "▸ Перезапускаем ($GIT_COMMIT)"
# Без --build: образ уже собран выше. Компоуз сравнит его с тем, на котором
# работает контейнер, и пересоздаст контейнер только если образ новый.
docker compose up -d --no-build --remove-orphans

echo "▸ Ждём, пока приложение отзовётся"
for i in $(seq 1 30); do
  if docker compose exec -T web node -e "fetch('http://127.0.0.1:3000/api/health',{signal:AbortSignal.timeout(5000)}).then(async r=>{if(!r.ok)return false;const b=await r.json();return b.ok===true&&b.commit===process.argv[1]}).then(ok=>process.exit(ok?0:1)).catch(()=>process.exit(1))" "$GIT_COMMIT" 2>/dev/null; then
    echo "✓ Готово: $GIT_COMMIT (health commit verified; checkout $CHECKOUT_SHA)"

    # Read-only evidence of local approvals in the running container.
    # Not a region check or proof of provider availability. Never read Vault.
    if ! timeout 10 docker compose exec -T web node --input-type=module < "$APP_DIR/scripts/llm-reserve-runtime-report.mjs" 2>/dev/null; then
      echo "LLM_RESERVE_RUNTIME_EVIDENCE unavailable" >&2
    fi

    # Меню команд и профиль бота (имя, описания, аватар) — при каждой
    # выкатке, тем же секретом, что и свип:
    # без меню человек не узнает ни про /ref, ни про /payout.
    SWEEP_SECRET="$(envval REMINDER_SWEEP_SECRET)"
    APP_PORT_VALUE="$(envval APP_PORT)"
    if [ -n "$SWEEP_SECRET" ]; then
      if curl --silent --show-error --max-time 60 -X POST \
        "http://127.0.0.1:${APP_PORT_VALUE:-3310}/api/telegram/menu" \
        -H "x-devuz-sweep: ${SWEEP_SECRET}" >/dev/null; then
        echo "  · меню и профиль бота обновлены"
      else
        echo "  · меню бота не обновилось — проверьте TELEGRAM_BOT_TOKEN" >&2
      fi

      # Пинг IndexNow — тем же секретом и с того же сервера. Зовём приложение,
      # а не скрипт на хосте: INDEXNOW_KEY лежит в окружении контейнера, и
      # тянуть его наружу ради одного запроса значило бы завести второе место,
      # где он хранится.
      #
      # Это Bing и Яндекс. Google протокол не поддерживает — туда страницы
      # попадают через sitemap.xml, который он перечитывает сам.
      #
      # Пинг не влияет на успех выкатки: сайт уже работает, и падать из-за
      # недоступного чужого сервиса ему незачем.
      #
      # Ответ печатается целиком, а не сводится к «уведомлены». Без ключа
      # маршрут отвечает успехом и ничего не отправляет — и строка про
      # уведомлённых Bing и Яндекс была бы враньём, которое некому заметить.
      # Ключа в ответе нет, печатать его безопасно.
      if INDEXNOW_OUT="$(curl --silent --show-error --max-time 90 -X POST \
        "http://127.0.0.1:${APP_PORT_VALUE:-3310}/api/indexnow" \
        -H "x-devuz-sweep: ${SWEEP_SECRET}")"; then
        case "$INDEXNOW_OUT" in
          *'"skipped"'*)
            echo "  · INDEXNOW_KEY не задан — Bing и Яндекс не уведомлены" >&2 ;;
          *)
            echo "  · IndexNow: $INDEXNOW_OUT" ;;
        esac
      else
        echo "  · IndexNow не ответил — страницы дойдут плановым обходом" >&2
      fi
    fi

    drop_old_images
    docker image prune -f >/dev/null 2>&1 || true
    exit 0
  fi
  sleep 2
done

echo "✗ Приложение не поднялось за минуту. Логи:" >&2
docker compose logs --tail 60 web >&2

# Откат по состоянию: новый образ не отвечает — возвращаем прежний сам, не
# дожидаясь человека. Сайт, который лежит, пока кто-то прочитает тревогу,
# хуже сайта на вчерашнем коммите. Выкатка при этом остаётся красной, и
# тревога владельцу уходит: откат — не починка.
if docker image inspect devuz:previous >/dev/null 2>&1; then
  echo "▸ Откатываюсь на предыдущий образ" >&2
  docker tag devuz:previous devuz:latest
  docker compose up -d --no-build --remove-orphans
  for i in $(seq 1 30); do
    if docker compose exec -T web node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null; then
      echo "  · прежний образ поднялся: сайт работает на старом коммите, новый не выкачен" >&2
      break
    fi
    sleep 2
  done
else
  echo "  · предыдущего образа нет — откатываться не на что" >&2
fi
exit 1
