# Ботик Домашка

Гра-помічник із домашніх завдань: бот пояснює, як розв'язати завдання, а за правильну відповідь гравець отримує монети й скіни.

## Що в репозиторії
- `site/index.html` — сама гра
- `site/shim.js` — з'єднання гри з сервером
- `site/_worker.js` — сервер (Cloudflare Pages): база даних D1 і виклики ШІ
- `schema.sql` — таблиця бази даних
- `ІНСТРУКЦІЯ.md` — покрокове налаштування

## Швидкий запуск через GitHub + Cloudflare Pages
1. Cloudflare → Workers & Pages → Create → Pages → Connect to Git → обери цей репозиторій.
2. Build command: порожньо. Build output directory: `site`.
3. Створи базу D1 і виконай `schema.sql`, у Pages → Settings → Bindings додай D1 з іменем `DB`.
4. У Settings → Variables and Secrets додай секрети `ANTHROPIC_API_KEY` і `ADMIN_CODE`.
5. Після кожної зміни в GitHub сайт оновлюється сам.

## Важливо
Ключі (`ANTHROPIC_API_KEY`, `ADMIN_CODE`) зберігай лише в секретах Cloudflare. Ніколи не клади їх у цей репозиторій.
