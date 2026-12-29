# Сайт клиента до макета: k-tungsten.com

Снято: 2026-12-29T09:14:58.660Z (29 декабря 2026 г. в 14:14 по Ташкенту), `node scripts/protos/site-before.mjs ktungsten https://k-tungsten.com/`.
Правило — CLAUDE.md, «Сайт клиента — снимок до макета».

## Код

Их код открытым в репозиторий не кладём: он архивом под шифром — `docs/screens/ktungsten/before/code-2026-12-29.enc` (AES-256-GCM, SHA-256
архива `b30333a7b5e897b824c1637c5fd47152317a6dd5e1f5706b220733d8fae76f4e`). Ключ — в хранилище секретов: `app.SITE_BEFORE_KTUNGSTEN_20261229`. Открыть:

```sh
KEY=<ключ из хранилища> node -e 'const c=require("crypto"),f=require("fs"),b=f.readFileSync("docs/screens/ktungsten/before/code-2026-12-29.enc");
const d=c.createDecipheriv("aes-256-gcm",Buffer.from(process.env.KEY,"hex"),b.subarray(0,12));d.setAuthTag(b.subarray(12,28));
f.writeFileSync("code.tar.xz",Buffer.concat([d.update(b.subarray(28)),d.final()]))' && tar -xJf code.tar.xz
```

## Снимки

- `docs/screens/ktungsten/before/home-1440.webp`
- `docs/screens/ktungsten/before/home-390.webp`

## Страницы и файлы

| Что | Адрес | Ответ | Размер | SHA-256 |
|---|---|---|---|---|
| страница | https://k-tungsten.com/ | 200 | 696 | `647aaf5e3c6ccf269ca208f83ad37a11382d9ec3b98242f677a587b8917a791b` |
| стили | https://k-tungsten.com/assets/index-D_ZZESiR.css | 200 | 116550 | `6090510eee28ed0f5385221c96eee62fdebc4219e426b8240d40278dbe83fe00` |
| скрипт | https://k-tungsten.com/assets/index-Cea7iGD0.js | 200 | 327815 | `86f924287db94f673a083811a50c264672111d54b8c86e047946170d3a1ad110` |

Заголовки ответа главной:

- date: Tue, 29 Dec 2026 09:14:41 GMT
- last-modified: Thu, 29 Jan 2026 07:38:38 GMT
- etag: W/"697b0e7e-2b8"
- server: nginx/1.24.0 (Ubuntu)
- content-type: text/html

## Подключено со стороны

- https://fonts.googleapis.com/css2?family=Raleway:wght@300;400;500;600;700;800;900&display=block

## Цвета (по частоте) и шрифты

`#0b2275` ×78, `#b6bdd6` ×54, `#1b1b1b` ×47, `#f9f7fa` ×44, `#ffffff` ×10, `#0a1d60` ×8, `#cccccc` ×8, `#959495` ×6, `#475796` ×4, `#a0a9c8` ×4, `#030213` ×4, `#0a1d65` ×3, `#000000` ×1, `#ececf0` ×1, `#717182` ×1, `#e9ebef` ×1

- Raleway
- Manrope
- var(--font-sans)
- var(--font-mono)
- var(--default-font-family,ui-sans-serif,system-ui,sans-serif,
- var(--default-mono-font-family,ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,
- Manrope,sans-serif
- Manrope\:Light,sans-serif
- Manrope\:Medium,sans-serif
- Manrope\:Regular,sans-serif
- Manrope\:SemiBold,sans-serif
- Raleway,sans-serif
