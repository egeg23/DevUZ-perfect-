# Сайт клиента до макета: medicana.uz

Снято: 2026-12-07T14:54:32.206Z (7 декабря 2026 г. в 19:54 по Ташкенту), `node scripts/protos/site-before.mjs medicana https://medicana.uz/`.
Правило — CLAUDE.md, «Сайт клиента — снимок до макета».

## Код

Их код открытым в репозиторий не кладём: он архивом под шифром — `docs/screens/medicana/before/code-2026-12-07.enc` (AES-256-GCM, SHA-256
архива `dacb8c695f45c4e9ee79cd122175337d8727a09a9174c4235128725e4c99606b`). Ключ — в хранилище секретов: `app.SITE_BEFORE_MEDICANA_20261207`. Открыть:

```sh
KEY=<ключ из хранилища> node -e 'const c=require("crypto"),f=require("fs"),b=f.readFileSync("docs/screens/medicana/before/code-2026-12-07.enc");
const d=c.createDecipheriv("aes-256-gcm",Buffer.from(process.env.KEY,"hex"),b.subarray(0,12));d.setAuthTag(b.subarray(12,28));
f.writeFileSync("code.tar.xz",Buffer.concat([d.update(b.subarray(28)),d.final()]))' && tar -xJf code.tar.xz
```

## Снимки

- `docs/screens/medicana/before/home-1440.webp`
- `docs/screens/medicana/before/home-390-1.webp`
- `docs/screens/medicana/before/home-390-2.webp`

## Страницы и файлы

| Что | Адрес | Ответ | Размер | SHA-256 |
|---|---|---|---|---|
| страница | https://medicana.uz/ | 200 | 195108 | `707cdd8cf0385dfe6c867bab25e23024b2d5a7463a71eb292d439d76736677c6` |
| стили | https://medicana.uz/wp-content/themes/xtra/assets/css/blocks.css?ver=6e0110ad45716c7e3f1500ce1130d621 | 200 | 3127 | `9b39057f3f4da33434c4452109198f4d56b10ccdc1f46d381788d1c28ce76db8` |
| стили | https://medicana.uz/wp-content/plugins/codevz-plus/admin/fields/codevz_fields/icons/czicons.css?ver=4.9.13 | 200 | 26029 | `36433909f51658db1ac1f32a4a5434d38d1eb10d73ad6688273309f574a53c55` |
| стили | https://medicana.uz/wp-content/plugins/revslider/public/css/sr7.css?ver=6.7.31 | 200 | 3994 | `3762f15e4cd49fa862a5b973d940e8e23ce5d05049fc550fc01fdef3d037023b` |
| стили | https://medicana.uz/wp-content/themes/xtra/assets/css/core.css?ver=5.3 | 200 | 117663 | `03fc491026561bd97db220f7933ea9e7b5335f414b815c8a6d1101b3ac122f3f` |
| стили | https://medicana.uz/wp-content/themes/xtra/assets/css/core-laptop.css?ver=5.3 | 200 | 370 | `130ca4aad2a25bba6955037b6c25bb58f819db226aff147baf94b68f99227b76` |
| стили | https://medicana.uz/wp-content/themes/xtra/assets/css/core-tablet.css?ver=5.3 | 200 | 2623 | `d36ebf510f6237ae545c73f999180e896bbd5f21f023842ee5903b8aaf00bbb0` |
| стили | https://medicana.uz/wp-content/themes/xtra/assets/css/core-mobile.css?ver=5.3 | 200 | 3014 | `321952234eede793d854ee30eea2284adffc5d323773103dcc1d8a3d30e58aa5` |
| стили | https://medicana.uz/wp-content/plugins/codevz-plus/assets/css/share.css?ver=4.9.13 | 200 | 989 | `c804c9c2960d2b342c8deae98a718c649340e5f4a89514fe4c4ee115cb3de657` |
| стили | https://medicana.uz/wp-content/plugins/codevz-plus/assets/css/codevzplus.css?ver=4.9.13 | 200 | 39594 | `fa5ec65ecb6cf32b13c3d0bc451718d6dd026b567c389fe63253c6f9964d951a` |
| стили | https://medicana.uz/wp-content/plugins/codevz-plus/assets/css/codevzplus-tablet.css?ver=4.9.13 | 200 | 2841 | `c8e8c7a39d895ba8143a32c949567c62a28e2547bd4bb05c0e8838888ec7e787` |
| стили | https://medicana.uz/wp-content/plugins/codevz-plus/assets/css/codevzplus-mobile.css?ver=4.9.13 | 200 | 206 | `aa913cfd019dd7b793ba38b7cc39f69edd4abc6cbbef2a3c9a3d36d8dce70c93` |
| стили | https://medicana.uz/wp-content/plugins/codevz-plus/assets/css/elementor.css?ver=4.9.13 | 200 | 4227 | `9711df825d1688ccefa591816c3d98957068cfd6204a7b83b58932637086e039` |
| стили | https://medicana.uz/wp-content/plugins/elementor/assets/lib/eicons/css/elementor-icons.min.css?ver=5.44.0 | 200 | 21256 | `329090666717a9a6ce15b65ef944997bed58fec328ffacbc1eee04d4d6bec45e` |
| стили | https://medicana.uz/wp-content/plugins/elementor/assets/css/frontend.min.css?ver=3.33.2 | 200 | 53644 | `06e84209875d1e31571804879630569f122b42777432c1d13f4f5e582b350858` |
| стили | https://medicana.uz/wp-content/uploads/elementor/css/post-18.css?ver=1795025363 | 200 | 1165 | `d8d4a8d095d5e54afbe1876cb551fb18a4d132787bf22123a4b2c9409e2ef6de` |
| стили | https://medicana.uz/wp-content/plugins/elementor/assets/css/widget-image.min.css?ver=3.33.2 | 200 | 214 | `fb8690e594b2f9b841585895d811e8cb839667a1a63963d1a1cdea11e2aa2abb` |
| стили | https://medicana.uz/wp-content/plugins/codevz-plus/wpbakery/assets/css/title.css?ver=4.9.13 | 200 | 4964 | `f84205acdbca7f69b9f91ce13963a7b70957040247b1679c21fb2a53dd144d06` |
| стили | https://medicana.uz/wp-content/plugins/codevz-plus/assets/css/parallax.css?ver=4.9.13 | 200 | 444 | `5a4860b9889df8a65ec15ed450f6c404dcb1fe38c16fcade4a536367d68c5f39` |
| стили | https://medicana.uz/wp-content/plugins/codevz-plus/wpbakery/assets/css/team.css?ver=4.9.13 | 200 | 2584 | `e0c0aff9310931158593d1fd3965b6bbca7e8a6363ede2728b2d4ef255b17836` |
| стили | https://medicana.uz/wp-content/plugins/elementor/assets/css/widget-heading.min.css?ver=3.33.2 | 200 | 560 | `f68e889145cb0e47b7b190b2fdf087a9213a264ad33951512880c9f8bb6d0cd8` |
| стили | https://medicana.uz/wp-content/plugins/codevz-plus/assets/css/tilt.css?ver=4.9.13 | 200 | 510 | `40863cc2ede89ebc1b7408436cb16bcdd13016163ed3a5455cf902c2a75b8f4f` |
| стили | https://medicana.uz/wp-content/uploads/elementor/css/post-880.css?ver=1795025363 | 200 | 29354 | `710123ff6ea8f7c97c677f696b12fd0ad91e71084681fff7af3f4c58e84a5b0f` |
| стили | https://medicana.uz/wp-content/plugins/codevz-plus/admin/assets/css/font-awesome/css/v4-shims.min.css?ver=6.4.2 | 200 | 27593 | `0e0a27c105caf20bd4cc76fe58f222d856ab8f626447846842dddca8ce7509ef` |
| стили | https://medicana.uz/wp-content/plugins/codevz-plus/admin/assets/css/font-awesome/css/all.min.css?ver=6.4.2 | 200 | 102217 | `0934b1fc0d3a766d41d3adf5e7a115875e66e98ebba408d965a41cf3d2cb4ab5` |
| стили | https://medicana.uz/wp-content/uploads/elementor/google-fonts/css/roboto.css?ver=1743572065 | 200 | 106596 | `730998de952693ffae2625a05c07c31d331eb358e7088c2a5a754c485d7f35ee` |
| стили | https://medicana.uz/wp-content/uploads/elementor/google-fonts/css/robotoslab.css?ver=1743572106 | 200 | 24633 | `dfe57ca35608cf445dc1f11b76b47d4e4f3c4f31ba79118a30efc50087b013fc` |
| стили | https://medicana.uz/wp-content/uploads/elementor/css/post-1734.css?ver=1795025364 | 200 | 3128 | `ca00c37c27f72f86f81f2d0ca122b47d987ad7c0a507da1adcf5b084f5301873` |
| стили | https://medicana.uz/wp-content/plugins/codevz-plus/wpbakery/assets/css/logo.css?ver=4.9.13 | 200 | 230 | `59fb0cf85fad3e2055d0ab574e2edc3778d2cf6ac63ff56fa3e2942495ca21c3` |
| стили | https://medicana.uz/wp-content/plugins/codevz-plus/wpbakery/assets/css/stylish_list.css?ver=4.9.13 | 200 | 3388 | `0ba8506973f68dbe717745506a131a801e6e81bd1f8e63e4f09910f7aba76497` |
| стили | https://medicana.uz/wp-content/uploads/elementor/css/post-1931.css?ver=1795025364 | 200 | 635 | `dd9c68758e7b93a8bbe66df9cd07133d140e060efa652abaee0b5fddaae46a03` |
| стили | https://medicana.uz/wp-content/plugins/revslider/public/css/fonts/revicons/css/revicons.css | 200 | 4451 | `b0cf2f1ac53149382ff9f88b8b47bbeb264578b9e8395bc172137d75fe754492` |
| скрипт | https://medicana.uz/wp-content/plugins/revslider/public/js/libs/tptools.js?ver=6.7.31 | 200 | 208310 | `3dd3a34934c12ce53b2b85e84fd0ec310f6b0c141403a9f98dd733830b4127cf` |
| скрипт | https://medicana.uz/wp-content/plugins/revslider/public/js/sr7.js?ver=6.7.31 | 200 | 330969 | `bed45e34685671f4193339fd9c243841de523d3bf566c1c413d8a40a78d8d05e` |
| скрипт | https://medicana.uz/wp-includes/js/jquery/jquery.min.js?ver=3.7.1 | 200 | 87553 | `cb6f2d32c49d1c2b25e9ffc9aaafa3f83075346c01bcd4ae6eb187392a4292cf` |
| скрипт | https://medicana.uz/wp-includes/js/jquery/jquery-migrate.min.js?ver=3.4.1 | 200 | 13577 | `5274f11e6fb32ae0cf2dfb9f8043272865c397a7c4223b4cfa7d50ea52fbde89` |
| скрипт | https://medicana.uz/wp-content/themes/xtra/assets/js/codevz-menu.min.js?ver=5.3 | 200 | 3866 | `2ba11c3b234c64786353775595d28f75a5ce348df1685843985cdce133375ccd` |
| скрипт | https://medicana.uz/wp-content/themes/xtra/assets/js/custom.js?ver=5.3 | 200 | 28936 | `6b9aa26f60adc60d2448ae69583b294596ccbebe48bce68ce6c9d268bcdcd2ed` |
| скрипт | https://medicana.uz/wp-content/themes/xtra/assets/js/sticky.js?ver=5.3 | 200 | 6194 | `f750959fa7b09be9fbae461a169366e101689d7c33b1e4f79a482b855d717543` |
| скрипт | https://medicana.uz/wp-content/plugins/codevz-plus/assets/js/codevzplus.js?ver=4.9.13 | 200 | 52981 | `2b2ae4d972fdebcb5079c73504465cec382c92d4b86552ad15461703b04b6b50` |
| скрипт | https://medicana.uz/wp-content/plugins/codevz-plus/assets/js/share.js?ver=4.9.13 | 200 | 1670 | `56789486ea2222720ab2a9afd561601e8df1d96cbc14de56ce0c36b7df06e583` |
| скрипт | https://medicana.uz/wp-content/plugins/elementor/assets/js/webpack.runtime.min.js?ver=3.33.2 | 200 | 5667 | `a31567b34498e4680f7b5cf5fe2d13bd9f7c30b79089c3533ee7aa1586290723` |
| скрипт | https://medicana.uz/wp-content/plugins/elementor/assets/js/frontend-modules.min.js?ver=3.33.2 | 200 | 79196 | `2e2fca448a762f1f61a4cd6a735d8a5ec25614db1fe7a29576e28103307e4b5d` |
| скрипт | https://medicana.uz/wp-includes/js/jquery/ui/core.min.js?ver=1.14.2 | 200 | 18674 | `b7a27a4b4abfc300eaf7d9151afeef8df2663d98586e38f59f91bbe98ef30af7` |
| скрипт | https://medicana.uz/wp-content/plugins/elementor/assets/js/frontend.min.js?ver=3.33.2 | 200 | 31880 | `2464e81935f8e354704bfd7c9dc5b722b7c2c3456f325be881556bf351f762e0` |
| скрипт | https://medicana.uz/wp-content/plugins/codevz-plus/wpbakery/assets/js/title.js?ver=4.9.13 | 200 | 1228 | `7ccd3ac2b3e9256ef32e91ad965fcb391e7442af6a6815381656e5ecf058a49c` |
| скрипт | https://medicana.uz/wp-content/plugins/codevz-plus/assets/js/parallax.js?ver=4.9.13 | 200 | 1686 | `645f16d5e7129cc5a85d837f90858887b5e26372afc9bb6e652d4681a5f5c0dc` |
| скрипт | https://medicana.uz/wp-content/plugins/codevz-plus/wpbakery/assets/js/team.js?ver=4.9.13 | 200 | 490 | `802bd6e0f5464c097c1cf1459e36676170db7efe9f1636626e8cc340586ec96a` |
| скрипт | https://medicana.uz/wp-content/plugins/codevz-plus/wpbakery/assets/js/image.js?ver=4.9.13 | 200 | 579 | `490205bd0e29007df27f327f3c888514d90b0b87f77d54f6a51f3329f0c8ed04` |
| скрипт | https://medicana.uz/wp-content/plugins/codevz-plus/assets/js/tilt.js?ver=4.9.13 | 200 | 5614 | `53e51c3f51a13431aff660ee4853df33f16601bd97c400b4a3559c2934b7eb46` |
| скрипт | https://medicana.uz/wp-content/plugins/codevz-plus/elementor/assets/js/elementor.js?ver=4.9.13 | 200 | 2448 | `9b5a392eb768476c83d1f990e7629ceffd788b07bc625082e5142b540718b03d` |

Заголовки ответа главной:

- date: Mon, 07 Dec 2026 14:53:48 GMT
- server: Apache/2
- content-type: text/html; charset=UTF-8

## Подключено со стороны

- https://fonts.googleapis.com/css?family=Montserrat%3A300%2C400%2C700&#038;ver=6e0110ad45716c7e3f1500ce1130d621
- https://fonts.googleapis.com/css2?family=Montserrat:wght@500;700&display=swap

## Цвета (по частоте) и шрифты

`#ffffff` ×236, `#2076f8` ×92, `#1d2d5e` ×91, `#000000` ×35, `#111111` ×12, `#ff4b2b` ×11, `#003399` ×10, `#012e5e` ×10, `#69727d` ×7, `#676767` ×5, `#4e71fe` ×5, `#d9534f` ×5, `#003388` ×4, `#333333` ×4, `#999999` ×4, `#32373c` ×3

- Montserrat:300,400,700
- Montserrat
- inherit
- 'Montserrat'
- var( --e-global-typography-text-font-family ), Sans-serif
- 'czicons'
- 
- Monaco, Consolas,
- Arial, Tahoma, sans-serif
- lg
- eicons
- var( --e-global-typography-primary-font-family ), Sans-serif
