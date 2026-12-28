# Сайт клиента до макета: aidvocat.ru

Снято: 2026-12-28T08:44:51.997Z (28 декабря 2026 г. в 13:44 по Ташкенту), `node scripts/protos/site-before.mjs aidvocat https://aidvocat.ru/`.
Правило — CLAUDE.md, «Сайт клиента — снимок до макета».

## Код

Их код открытым в репозиторий не кладём: он архивом под шифром — `docs/screens/aidvocat/before/code-2026-12-28.enc` (AES-256-GCM, SHA-256
архива `db54270d53389c41dfd57c0230b5d7564aa3a0f83e6a2407827d0bbba7f39d2c`). Ключ — в хранилище секретов: `app.SITE_BEFORE_AIDVOCAT_20261228`. Открыть:

```sh
KEY=<ключ из хранилища> node -e 'const c=require("crypto"),f=require("fs"),b=f.readFileSync("docs/screens/aidvocat/before/code-2026-12-28.enc");
const d=c.createDecipheriv("aes-256-gcm",Buffer.from(process.env.KEY,"hex"),b.subarray(0,12));d.setAuthTag(b.subarray(12,28));
f.writeFileSync("code.tar.xz",Buffer.concat([d.update(b.subarray(28)),d.final()]))' && tar -xJf code.tar.xz
```

## Снимки

- `docs/screens/aidvocat/before/home-1440-1.webp`
- `docs/screens/aidvocat/before/home-1440-2.webp`
- `docs/screens/aidvocat/before/home-390-1.webp`
- `docs/screens/aidvocat/before/home-390-2.webp`
- `docs/screens/aidvocat/before/home-390-3.webp`
- `docs/screens/aidvocat/before/home-390-4.webp`

## Страницы и файлы

| Что | Адрес | Ответ | Размер | SHA-256 |
|---|---|---|---|---|
| страница | https://aidvocat.ru/ | 200 | 22027564 | `3f1b1f79e78974c91545f31d627c2d950af2c6619e7acf943f734659a1bb8b93` |

Заголовки ответа главной:

- date: Mon, 28 Dec 2026 08:44:06 GMT
- last-modified: Sat, 21 Nov 2026 04:27:10 GMT
- etag: W/"cc735bf4747d74b3f70bc877445afa91"
- server: nginx
- content-type: text/html

## Подключено со стороны

- ничего

## Цвета (по частоте) и шрифты

`#ffffff` ×11, `#d6ad70` ×8, `#06111d` ×8, `#ffe279` ×7, `#111111` ×5, `#080e15` ×4, `#101a25` ×2, `#aeb8bf` ×2, `#b9c4cf` ×2, `#f3f1eb` ×2, `#eeeeee` ×2, `#e9bb69` ×2, `#ffdf9b` ×2, `#000000` ×2, `#ffe0a4` ×2, `#cda15a` ×2

- Inter,Arial,sans-serif!important
- Georgia,'Times New Roman',serif
