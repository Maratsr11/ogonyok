import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const directory = process.env.DATA_DIR || fileURLToPath(new URL('./data/', import.meta.url));
mkdirSync(directory, { recursive: true });
export const db = new DatabaseSync(path.join(directory, 'ogonyok.sqlite'));
db.exec(`
  PRAGMA journal_mode=WAL;
  PRAGMA foreign_keys=ON;
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY, login TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
    salt TEXT NOT NULL, password TEXT NOT NULL, moderator INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS posts (
    id INTEGER PRIMARY KEY, user_id INTEGER UNIQUE REFERENCES users(id), author TEXT NOT NULL,
    title TEXT NOT NULL, description TEXT NOT NULL, url TEXT NOT NULL, category TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending', reason TEXT NOT NULL DEFAULT '', revision INTEGER DEFAULT 1,
    created INTEGER NOT NULL, published INTEGER, sample INTEGER DEFAULT 0, base_likes INTEGER DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS likes (
    post_id INTEGER NOT NULL REFERENCES posts(id), user_id INTEGER NOT NULL REFERENCES users(id),
    PRIMARY KEY (post_id, user_id)
  );
`);
// Add the verified Telegram identity without changing existing user or story IDs.
if (!db.prepare('PRAGMA table_info(users)').all().some(column => column.name === 'telegram_id')) {
  db.exec(`BEGIN IMMEDIATE;
    ALTER TABLE users ADD COLUMN telegram_id TEXT;
    CREATE UNIQUE INDEX users_telegram_id ON users(telegram_id);
    UPDATE posts SET status='approved', published=coalesce(published,created),revision=revision+1 WHERE status='pending';
    UPDATE posts SET status='removed',revision=revision+1 WHERE status='rejected';
    COMMIT;`);
}
export function seedExamples() {
  if (process.env.SEED_DEMOS === '0' || process.env.NODE_ENV === 'production' || db.prepare('SELECT id FROM posts LIMIT 1').get()) return;
  const insert = db.prepare(`INSERT INTO posts(author,title,description,url,category,status,created,published,sample,base_likes)
    VALUES(?,?,?,?,?,'approved',?,?,1,?)`);
  const examples = [
    ['Анна','Тёплая зима для хвостиков','Помогаю приюту собрать корм и тёплые пледы. Очень хочется, чтобы этой зимой у каждого подопечного был сытый ужин и свой уютный уголок.','https://rayfund.ru/','Животные',24,42],
    ['Полина','Маленькая мастерская больших открыток','Рисую зимние открытки акварелью и мечтаю найти своих первых читателей. Буду рада, если мои иллюстрации подарят кому-то праздничное настроение.','https://vk.com/','Творчество',58,28],
    ['Михаил','Открытка тому, кто ждёт','Хочу собрать компанию для доброго дела — подписать новогодние открытки пожилым людям. Присоединяйтесь, даже если у вас есть время всего на одно письмо.','https://starikam.org/','Добрые дела',125,64],
    ['Вера','Книги для сельской библиотеки','Собрали коробку детских книг и ищем попутчика, который поможет отвезти их в библиотеку после праздников.','https://vk.com/','Нужна помощь',230,17],
    ['Алексей','Воскресенье в компании лап и хвостов','Устраиваем зимние прогулки с собаками из приюта. Если любите свежий воздух и мокрые носы, присоединяйтесь.','https://rayfund.ru/','Животные',350,35]
  ];
  for (const [author,title,description,url,category,minutes,likes] of examples) {
    const time = Date.now() - minutes * 60000;
    insert.run(author,title,description,url,category,time,time,likes);
  }
}

