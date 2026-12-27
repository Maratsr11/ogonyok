import { db } from './db.mjs';
const telegramId = process.argv[2]?.trim();
if (!telegramId || !db.prepare('UPDATE users SET moderator=1 WHERE telegram_id=?').run(telegramId).changes) {
  console.error('После первого входа укажите числовой Telegram ID: npm run moderator -- TELEGRAM_ID');
  process.exitCode = 1;
} else {
  console.log('Доступ к модерации выдан. Обновите страницу сайта.');
}

