# TASKS.md — Пошаговый план автономной сборки для Codex (6 PR, без Telegram-бота)

> **Инструкция:** отдавай Codex по одной задаче (`PR 1` → `PR 6`). Telegram-бот намеренно вынесен за скобки — для него остаётся только чистый хук `onOrderCreated`, чтобы потом продать его клиенту отдельной услугой.

---

## PR 1 — Каркас Astro 5 + TypeScript + Zod-схема 219 блюд + Google Sheets CMS
- Инициализировать Astro 5 (Node SSR) + `strict` TypeScript + ESLint + Vitest (`test:unit`) + Playwright (`test:e2e`).
- Перенести все 219+ блюд из `menu-data.js` в `data/menu.fallback.json` + Zod-схема (`src/lib/menu-schema.ts`).
- Реализовать `src/lib/menu-service.ts`: чтение `GOOGLE_SHEETS_CSV_URL` с кэшем `60s`, стоп-лист (`inStock`), fallback на `data/menu.fallback.json`.
- Unit-тесты: ≥ 219 валидных блюд, фильтр стоп-листа, расчёт доставки по 5 зонам Элисты + коробка `30 ₽`.

---

## PR 2 — Мобильный каталог, поиск, допродажи в корзине и статус кухни (UTC+3)
- Перенести дизайн-систему (`tokens.css`, `base.css`, `styles.css`, все WebP-фото) без нейрослопа.
- Поиск по 219 блюдам, теги, выбор диаметра пиццы (`30/35/40/50 см`) и начинок роллов/суши.
- Умные допродажи в корзине до порога бесплатной доставки, сохранение контактов в `localStorage`, автоскрытие адреса при самовывозе, живой статус работы кухни по Элисте (`UTC+3`, включая предзаказ `02:00–09:30`).

---

## PR 3 — Приём заказов через сайт (`POST /api/order`) + веб-панель оператора `/admin`
- Локальное хранилище заказов (`src/lib/orders-store.ts`, SQLite или атомарный JSON в `data/orders.json`).
- `POST /api/order`: Zod, обязательный `consent152fz`, honeypot, rate-limit (`5 / 10 мин / IP`), серверный пересчёт цен/коробок/доставки, проверка стоп-листа (`409`), генерация `#YI-XXXX`, вызов пустого хука `onOrderCreated(order)` (задел под будущую продажу Telegram-бота!).
- Экран подтверждения заказа для гостя (`#YI-XXXX`, состав, время, кнопка звонка).
- Веб-панель `/admin` (вход по `ADMIN_PASSWORD`, HttpOnly cookie, автообновление каждые 10 сек, звуковой сигнал Web Audio API на новый заказ, кликабельный телефон `tel:`, переключение статусов `Новый → Принят → Готовится → В пути → Выполнен / Отменён`, сводка выручки за день).
- Unit-тесты серверного пересчёта (подмена цены, стоп-лист, 152-ФЗ) и авторизации `/api/admin/*` (`401` без сессии).

---

## PR 4 — Ленивое 3D на React Three Fiber + GSAP + Lenis (поверх WebP-постера)
- В секции 3D-пиццы — мгновенный WebP-постер реальной пиццы «Сорренто» + кнопка **«Открыть 3D-печь и покрутить (360°)»**.
- По клику лениво подгружать `@react-three/fiber` + `@react-three/drei` (поддержка `public/models/pizza-sorrento.glb` < 1.5 МБ с fallback на `pizza-3d.js`), плавный скролл `Lenis` + `GSAP ScrollTrigger` с учётом `prefers-reduced-motion`.
- Скрипт `npm run check:budget`: проверка, что до клика WebGL/Three.js не грузятся и `.glb < 1.5 МБ`.

---

## PR 5 — 152-ФЗ, Яндекс.Метрика, локальное SEO и страница `/qr` на коробки
- Страницы `/privacy` и `/offer` (реквизиты ИП/ООО из `.env`), обязательный чекбокс 152-ФЗ в форме заказа.
- `Schema.org Restaurant`, `sitemap.xml`, `robots.txt`, `llms.txt`, Яндекс.Метрика с целями (`add_to_cart`, `open_cart`, `order_submit_success`, `click_phone`, `open_3d`).
- Страница `/qr` с готовым к печати SVG QR-кодом (`?utm_source=box_qr&utm_medium=offline`) для наклеек на коробки пиццы и чеки.

---

## PR 6 — Сквозной Playwright QA, Docker для РФ VPS и памятка клиенту
- Полный Playwright E2E-набор (`390×844` и `1440×900`): заказ с сайта → получение `#YI-XXXX` → вход в `/admin` → проверка заказа и смена статуса → `0` console errors → скриншоты в `artifacts/qa/`.
- `Dockerfile` + `docker-compose.yml` (Node 22 + Caddy с авто-HTTPS под `.ru` домен).
- `CLIENT_GUIDE.md` — 1-страничная памятка для администратора (как открыть `/admin` на планшете, включить звук, принимать заказы и менять цены/стоп-лист в Google Sheets).
