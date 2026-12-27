import http from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { randomBytes, createHash } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { db, seedExamples } from './db.mjs';

seedExamples();
const clientId = process.env.TELEGRAM_CLIENT_ID?.trim();
if (clientId && !/^[1-9]\d{0,15}$/.test(clientId)) throw new Error('Проверьте TELEGRAM_CLIENT_ID.');
const issuer = 'https://oauth.telegram.org';
const telegramKeys = createRemoteJWKSet(new URL('/.well-known/jwks.json', issuer));
const challenges = new Map();
const publicDir = fileURLToPath(new URL('./public/',import.meta.url));
const files = new Map([
  ['/', ['index.html','text/html; charset=utf-8']], ['/style.css',['style.css','text/css']],
  ['/app.js',['app.js','text/javascript; charset=utf-8']], ['/favicon.svg',['favicon.svg','image/svg+xml']],
  ['/assets/winter-village.jpg',['assets/winter-village.jpg','image/jpeg']]
]);
const categories = ['Животные','Творчество','Нужна помощь','Добрые дела','Другое'];
const includeSamples = process.env.NODE_ENV !== 'production' && process.env.SEED_DEMOS !== '0';
const feed = db.prepare(`SELECT p.id,p.title,p.description,p.url,p.author,p.category,p.published,p.sample,
  p.base_likes+COUNT(l.user_id) AS likes,COALESCE(MAX(l.user_id=?),0) AS liked FROM posts p
  LEFT JOIN likes l ON l.post_id=p.id WHERE status='approved' AND (p.sample=0 OR ?=1)
  GROUP BY p.id ORDER BY p.published DESC,p.id DESC`);
const sessionUser = db.prepare('SELECT u.id,u.name,u.moderator,u.telegram_id FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>?');
const own = db.prepare('SELECT id,title,description,url,category,status,reason,revision,published FROM posts WHERE user_id=?');
const hash = value => createHash('sha256').update(value).digest('hex');
function fail(status, message) { throw Object.assign(new Error(message), {status}); }
async function readJson(req) {
  if (!req.headers['content-type']?.startsWith('application/json')) fail(415,'Ожидаются данные формы.');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 16000) fail(413,'Текст слишком длинный.');
    chunks.push(chunk);
  }
  try { const data=JSON.parse(Buffer.concat(chunks).toString()); if (data && typeof data === 'object') return data; } catch {}
  fail(400,'Не удалось прочитать данные формы.');
}
function checkPost(form) {
  const clean = key => typeof form[key] === 'string' ? form[key].trim() : '';
  const [title,description,link,category] = ['title','description','url','category'].map(clean);
  if (!title || title.length > 100 || !description || description.length > 1000 || !categories.includes(category)) fail(400,'Проверьте название, текст и тему истории.');
  if (/(?:https?:\/\/|www\.)\S/i.test(title+' '+description)) fail(400,'Поместите единственную ссылку в поле «Ссылка».');
  let url;
  try { url = new URL(link); } catch {}
  if (!url || !['http:','https:'].includes(url.protocol) || url.username || url.password || !url.hostname.includes('.') || link.length > 2048) fail(400,'Укажите полную ссылку, начинающуюся с https:// или http://.');
  return [title,description,url.href,category];
}
const attempts = new Map();
function limit(key, maximum, window) {
  const now = Date.now();
  let record = attempts.get(key);
  if (!record || record.until < now) { record={count:0,until:now+window}; attempts.set(key,record); }
  if (++record.count > maximum) fail(429,'Слишком много попыток. Попробуйте позже.');
}
setInterval(() => {
  for (const [key, item] of challenges) if (item.expires < Date.now()) challenges.delete(key);
  for (const [key, record] of attempts) if (record.until < Date.now()) attempts.delete(key);
  db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now());
},60000).unref();
const cookieFlags = '; HttpOnly; SameSite=Lax; Path=/' + (process.env.SECURE_COOKIE==='1'?'; Secure':'');
const server = http.createServer(async (req,res) => {
  const route = (req.url || '/').split('?')[0];
  const send = (status,data) => {
    res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    res.end(JSON.stringify(data));
  };
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
  res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self' https://oauth.telegram.org; connect-src 'self' https://oauth.telegram.org; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  try {
    if (req.method==='GET' && files.has(route)) {
      const [file,type]=files.get(route);
      const content=await readFile(path.join(publicDir,file));
      res.writeHead(200,{'Content-Type':type}); return res.end(content);
    }
    const token=req.headers.cookie?.match(/(?:^|;\s*)ogonek=([0-9a-f]{64})(?:;|$)/)?.[1];
    const session = token && sessionUser.get(hash(token),Date.now());
    const user = session?.telegram_id ? session : null;
    if (req.method==='GET') {
      if (route === '/api/state') {
        const posts = feed.all(user?.id || 0, Number(includeSamples));
        const story = user ? own.get(user.id) : null;
        if (story) {
          const ranked = [...posts].sort((a,b) => b.likes-a.likes || b.published-a.published || b.id-a.id);
          const index = ranked.findIndex(post => post.id === story.id);
          story.rank = index < 0 ? null : index + 1;
          story.likes = index < 0 ? db.prepare('SELECT COUNT(*) AS n FROM likes WHERE post_id=?').get(story.id).n : ranked[index].likes;
        }
        return send(200, {user, own:story || null, posts, telegramEnabled:Boolean(clientId)});
      }
      if (route==='/api/moderation') {
        if (!user?.moderator) fail(403,'Нужен доступ модератора.');
        return send(200,db.prepare("SELECT id,title,description,author,url,category,revision FROM posts WHERE sample=0 AND status='approved' ORDER BY published DESC,id DESC").all());
      }
      fail(404,'Страница не найдена.');
    }
    if (req.headers.origin && new URL(req.headers.origin).host!==req.headers.host) fail(403,'Запрос отклонён.');
    if (req.method === 'POST' && route === '/api/telegram/challenge') {
      if (!clientId) fail(503,'Вход через Telegram пока не подключён.');
      limit('challenge:'+req.socket.remoteAddress,90,600000);
      const key = randomBytes(32).toString('hex');
      const nonce = randomBytes(32).toString('base64url');
      challenges.set(key,{nonce,expires:Date.now()+300000});
      res.setHeader('Set-Cookie','ogonek_login='+key+cookieFlags+'; Max-Age=300');
      return send(200,{clientId,nonce});
    }
    if (req.method === 'POST' && route === '/api/telegram/login') {
      if (!clientId) fail(503,'Вход через Telegram пока не подключён.');
      const {id_token: idToken} = await readJson(req);
      const key = req.headers.cookie?.match(/(?:^|;\s*)ogonek_login=([0-9a-f]{64})(?:;|$)/)?.[1];
      const challenge = challenges.get(key);
      challenges.delete(key);
      if (!challenge || challenge.expires <= Date.now() || typeof idToken !== 'string') fail(401,'Начните вход через Telegram заново.');
      let claims;
      try {
        const result = await jwtVerify(idToken,telegramKeys,{
          issuer, audience:clientId, algorithms:['RS256','ES256'], maxTokenAge:'5m', clockTolerance:5,
          requiredClaims:['sub','id','iat','exp','nonce']
        });
        claims = result.payload;
      } catch {
        fail(401,'Не удалось подтвердить вход через Telegram. Повторите попытку.');
      }
      if (claims.nonce !== challenge.nonce) fail(401,'Начните вход через Telegram заново.');
      const telegramId = String(claims.id);
      if (!/^[1-9]\d{0,15}$/.test(telegramId) || !Number.isSafeInteger(Number(telegramId))) fail(401,'Некорректный идентификатор Telegram.');
      const name = String(claims.name || claims.preferred_username || 'Участник').trim().slice(0,100) || 'Участник';
      // Link an older account only through its existing authenticated session.
      let account = db.prepare('SELECT id FROM users WHERE telegram_id=?').get(telegramId);
      const legacy = !account && token && sessionUser.get(hash(token),Date.now());
      if (legacy && !legacy.telegram_id) {
        db.prepare('UPDATE users SET telegram_id=?,name=? WHERE id=? AND telegram_id IS NULL').run(telegramId,name,legacy.id);
        db.prepare('DELETE FROM sessions WHERE user_id=?').run(legacy.id);
        account = {id:legacy.id};
      }
      if (!account) {
        db.prepare("INSERT INTO users(telegram_id,name,login,salt,password) VALUES(?,?,?,'','')").run(telegramId,name,'tg:'+telegramId);
        account = db.prepare('SELECT id FROM users WHERE telegram_id=?').get(telegramId);
      }
      db.prepare('UPDATE users SET name=? WHERE id=?').run(name,account.id);
      const secret = randomBytes(32).toString('hex');
      db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hash(secret),account.id,Date.now()+2592000000);
      if (token) db.prepare('DELETE FROM sessions WHERE token=?').run(hash(token));
      res.setHeader('Set-Cookie',['ogonek='+secret+cookieFlags+'; Max-Age=2592000','ogonek_login='+cookieFlags+'; Max-Age=0']);
      return send(200,{ok:true});
    }
    if (!user) fail(401,'Войдите в аккаунт.');
    if (route==='/api/logout' && req.method==='POST') {
      db.prepare('DELETE FROM sessions WHERE token=?').run(hash(token));
      res.setHeader('Set-Cookie','ogonek='+cookieFlags+'; Max-Age=0'); return send(200,{ok:true});
    }
    if (route==='/api/story' && req.method==='PUT') {
      const form=await readJson(req);
      const values=checkPost(form);
      const current=own.get(user.id);
      if ((current?.revision||0)!==form.revision) fail(409,'История изменилась. Откройте её заново.');
      if (current?.status === 'removed') fail(403,'Модератор удалил эту историю из ленты.');
      if (current) {
        db.prepare('UPDATE posts SET title=?,description=?,url=?,category=?,author=?,revision=revision+1 WHERE id=?')
          .run(...values,user.name,current.id);
      } else {
        const now = Date.now();
        db.prepare("INSERT INTO posts(title,description,url,category,created,published,status,user_id,author) VALUES(?,?,?,?,?,?,'approved',?,?)")
          .run(...values,now,now,user.id,user.name);
      }
      return send(200,{ok:true});
    }
    const vote=route.match(/^\/api\/likes\/(\d+)$/);
    if (vote && ['PUT','DELETE'].includes(req.method)) {
      if (!db.prepare("SELECT id FROM posts WHERE id=? AND status='approved'").get(vote[1])) fail(404,'История недоступна.');
      if (req.method==='PUT') db.prepare('INSERT OR IGNORE INTO likes VALUES(?,?)').run(vote[1],user.id);
      else db.prepare('DELETE FROM likes WHERE post_id=? AND user_id=?').run(vote[1],user.id);
      return send(200,{ok:true});
    }
    const review=route.match(/^\/api\/moderation\/(\d+)$/);
    if (review && req.method==='DELETE') {
      if (!user.moderator) fail(403,'Нужен доступ модератора.');
      const {revision,reason=''} = await readJson(req);
      if (typeof reason !== 'string' || reason.length > 500) fail(400,'Комментарий должен быть не длиннее 500 символов.');
      const result = db.prepare("UPDATE posts SET status='removed',reason=?,revision=revision+1 WHERE id=? AND revision=? AND sample=0 AND status='approved'")
        .run(reason.trim(),review[1],revision);
      if (!result.changes) fail(409,'История изменилась. Откройте список заново.');
      return send(200,{ok:true});
    }
    fail(404,'Страница не найдена.');
  } catch(error) {
    if (!error.status) console.error(error);
    send(error.status||500,{error:error.status?error.message:'Не удалось выполнить запрос. Попробуйте ещё раз.'});
  }
});
const i=process.argv.indexOf('--port');
const port=Number(process.env.PORT || (i>=0 && process.argv[i+1]) || 3000);
server.listen(port,process.env.HOST||'0.0.0.0',()=>console.log('Огонёк · http://localhost:'+port));

