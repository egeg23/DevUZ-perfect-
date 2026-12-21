# Синтетический звонок CallHelper

Владелец, 15.12.2026: «Восстанавливаем callhelper после переноса… прогони
синтетику». Звонок клиники (12 реплик, оператор и клиент разными голосами,
возражения живыми словами: «сумма кусается», «надо всё взвесить») идёт через
боевой API: на каждую реплику — потоком (`/live`, звук в темпе речи, пауза и
`soon`) и прежним путём (`/stt` → `/hint` с `fast` → `/hint`), в конце `/end`.

1. Временный колл-центр: строка `callhelper_orgs` (план `work`, `learn_off`,
   «оплачено до» на сутки) с отпечатком своего ключа `chk_…` (sha256). Ключ
   — только в переменной, в git и журнал не идёт.
2. Сценарий: `GET /templates/implants`, `mode: "ours"`, `PUT /scripts`.
3. Голос: `python3 tts.py <голос> "<текст>" NN.mp3` (edge-tts; за прокси
   сессии разработки — с `TTS_CA_BUNDLE=/root/.ccr/ca-bundle.crt`), затем
   `ffmpeg -i NN.mp3 -ac 1 -ar 16000 -f s16le NN.pcm`. Голоса —
   `ru-RU-DmitryNeural` (оператор), `ru-RU-SvetlanaNeural` (клиент).
4. `CH_KEY=chk_… CH_AUDIO_DIR=<папка с NN.pcm> node run.mjs <id сценария> [both|live|stt]`.
   В сессии разработки — с `NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt NODE_USE_ENV_PROXY=1`.
5. После — удалить колл-центр (звонки, минуты и сценарии уходят каскадом).

Что смотреть: `t.text` и `t.word` у `live` — мс от конца звука до текста и
первого слова ИИ; `objection` — узнано ли возражение; `error` — отказ потока,
причина — `stats_snapshots` «callhelper-stt-last».
