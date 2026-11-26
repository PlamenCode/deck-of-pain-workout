import http from 'node:http';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, randomInt, createHash, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { DatabaseSync } from 'node:sqlite';
import { newWorkout, advance } from './public/game.js';
const scrypt = promisify(scryptCallback);
const root = join(dirname(fileURLToPath(import.meta.url)), 'public');
const path = process.env.DB_PATH || './data/workouts.db';
mkdirSync(dirname(path), { recursive: true });
const db = new DatabaseSync(path);
db.exec('PRAGMA journal_mode=DELETE; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
// 9 GB database + rollback-journal headroom on the 10 GiB persistent volume.
const maxBytes = Number(process.env.DB_MAX_BYTES || 9_000_000_000);
if (!Number.isSafeInteger(maxBytes) || maxBytes < 65536) throw new Error('Invalid DB_MAX_BYTES');
const pageSize = db.prepare('PRAGMA page_size').get().page_size;
db.exec(`PRAGMA max_page_count=${Math.floor(maxBytes / pageSize)}`);
db.exec(`CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, username TEXT UNIQUE COLLATE NOCASE NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS workouts(id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), started TEXT NOT NULL, active INTEGER NOT NULL, state TEXT NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS active_workout ON workouts(user_id) WHERE active=1;
CREATE INDEX IF NOT EXISTS workout_history ON workouts(user_id,started DESC);`);
const hashToken = token => createHash('sha256').update(token).digest('hex');
const fail = (status, message) => Object.assign(new Error(message), { status });
const limits = new Map();
function rateLimit(req, category, maximum) {
  const key = `${req.socket.remoteAddress}:${category}`;
  const now = Date.now();
  if (limits.size > 10000) for (const [k,v] of limits) if (v.until < now) limits.delete(k);
  const bucket = limits.get(key);
  if (!bucket || bucket.until < now) limits.set(key, { count: 1, until: now + 60000 });
  else if (++bucket.count > maximum) throw fail(429, 'Too many requests. Please wait a minute.');
}
async function body(req) {
  if (!req.headers['content-type']?.startsWith('application/json')) throw fail(415, 'JSON required.');
  let text = '';
  for await (const chunk of req) { text += chunk; if (text.length > 8192) throw fail(413, 'Request too large.'); }
  try { const result = JSON.parse(text); if (!result || typeof result !== 'object') throw 0; return result; } catch { throw fail(400, 'Invalid request.'); }
}
function transaction(fn) { db.exec('BEGIN IMMEDIATE'); try { const result = fn(); db.exec('COMMIT'); return result; } catch (e) { db.exec('ROLLBACK'); throw e; } }
function createWorkout(userId) {
  const state = newWorkout(() => randomInt(0, 0x1000000) / 0x1000000);
  db.prepare('INSERT INTO workouts VALUES(?,?,?,?,?)').run(state.id,userId,state.started,1,JSON.stringify(state));
  return state;
}
function current(userId) { const row = db.prepare('SELECT state FROM workouts WHERE user_id=? AND active=1').get(userId); return row ? JSON.parse(row.state) : createWorkout(userId); }
function visible(state) { return { ...state, deck: state.deck.slice(0,state.drawn) }; }
function user(req) {
  const token = req.headers.cookie?.split(';').map(x => x.trim()).find(x => x.startsWith('dop_session='))?.slice(12);
  return token && db.prepare('SELECT users.id,users.username FROM sessions JOIN users ON users.id=sessions.user_id WHERE token=? AND expires>?').get(hashToken(token),Date.now());
}
const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
function cookie(res, token, seconds) { res.setHeader('Set-Cookie', `dop_session=${token}; Path=/; HttpOnly; SameSite=Lax${secure}${seconds !== undefined ? `; Max-Age=${seconds}` : ''}`); }
const files = new Map(['index.html','style.css','app.js','game.js','cards.js','icon.svg'].map(name => ['/' + name, { data:readFileSync(join(root,name)), type: ({ html:'text/html', css:'text/css', js:'text/javascript', svg:'image/svg+xml' })[name.split('.').at(-1)] }]));
const server = http.createServer(async (req,res) => {
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  const send = (status, data) => { res.writeHead(status, { 'Content-Type':'application/json', 'Cache-Control':'no-store' }); res.end(JSON.stringify(data)); };
  try {
    const url = new URL(req.url,'http://localhost');
    if (!url.pathname.startsWith('/api/')) {
      const file = files.get(url.pathname === '/' || url.pathname === '/account' ? '/index.html' : url.pathname);
      if (!file || !['GET','HEAD'].includes(req.method)) throw fail(404,'Not found.');
      res.writeHead(200, {'Content-Type':file.type, 'Cache-Control':'no-cache'}); return res.end(req.method === 'HEAD' ? undefined : file.data);
    }
    if (req.method === 'GET' && url.pathname === '/api/health') return send(200,{ok:true});
    if (req.method !== 'GET') {
      const origin = req.headers.origin;
      if ((origin && origin !== (process.env.PUBLIC_ORIGIN || `http://${req.headers.host}`)) || req.headers['sec-fetch-site'] === 'cross-site') throw fail(403,'Request origin rejected.');
      rateLimit(req,'write',180);
    }
    if (req.method === 'POST' && ['/api/register','/api/login'].includes(url.pathname)) {
      rateLimit(req,'auth',15);
      const input = await body(req);
      const { username,password,remember } = input;
      if (typeof username !== 'string' || !/^[a-zA-Z0-9_-]{3,30}$/.test(username) || typeof password !== 'string' || password.length < 10 || password.length > 128) throw fail(400,'Use a 3–30 character username (letters, numbers, _ or -) and a 10–128 character password.');
      let record;
      if (url.pathname === '/api/register') {
        const salt = randomBytes(16).toString('hex');
        const hash = (await scrypt(password,salt,64)).toString('hex');
        try { const result = db.prepare('INSERT INTO users(username,salt,hash) VALUES(?,?,?)').run(username,salt,hash); record = {id:Number(result.lastInsertRowid),username}; }
        catch (e) { if (e.message.includes('UNIQUE')) throw fail(409,'That username is already taken.'); throw e; }
      } else {
        record = db.prepare('SELECT * FROM users WHERE username=?').get(username);
        const calculated = await scrypt(password, record?.salt || 'dummy-salt-for-timing',64);
        if (!record || !timingSafeEqual(calculated,Buffer.from(record.hash,'hex'))) throw fail(401,'Incorrect username or password.');
      }
      const token = randomBytes(32).toString('hex');
      const seconds = remember === true ? 30*86400 : 86400;
      db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now());
      db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hashToken(token),record.id,Date.now()+seconds*1000);
      cookie(res,token,remember === true ? seconds : undefined);
      return send(200,{user:{username:record.username},workout:visible(current(record.id))});
    }
    const account = user(req);
    if (url.pathname === '/api/me' && req.method === 'GET') return send(200,account ? {user:{username:account.username},workout:visible(current(account.id))} : {user:null});
    if (!account) throw fail(401,'Please sign in again.');
    if (url.pathname === '/api/logout' && req.method === 'POST') {
      await body(req);
      const token = req.headers.cookie.split(';').map(x=>x.trim()).find(x=>x.startsWith('dop_session=')).slice(12);
      db.prepare('DELETE FROM sessions WHERE token=?').run(hashToken(token)); cookie(res,'',0); return send(200,{ok:true});
    }
    if (url.pathname === '/api/workout' && req.method === 'POST') {
      const { action,id,revision } = await body(req);
      const result = transaction(() => {
        const state = current(account.id);
        if (id !== state.id || revision !== state.revision) throw fail(409,'Workout updated in another tab. Reloading your progress.');
        if (action === 'reset') {
          db.prepare('UPDATE workouts SET active=0 WHERE id=?').run(state.id);
          if (!state.completed) db.prepare('DELETE FROM workouts WHERE id=?').run(state.id);
          return createWorkout(account.id);
        }
        try { advance(state,action); } catch(e) { throw fail(409,e.message); }
        db.prepare('UPDATE workouts SET state=? WHERE id=?').run(JSON.stringify(state),state.id);
        return state;
      });
      return send(200,{workout:visible(result)});
    }
    if (url.pathname === '/api/history' && req.method === 'GET') {
      const rows = db.prepare('SELECT state FROM workouts WHERE user_id=? ORDER BY started DESC').all(account.id);
      const entries = rows.map(r=>JSON.parse(r.state)).filter(s=>s.completed>0).map(({id,started,completed,totals,finished})=>({id,started,completed,totals,finished}));
      return send(200,{entries});
    }
    throw fail(404,'Not found.');
  } catch(e) {
    if (!e.status) console.error('Request failed:', e.code || e.message);
    send(e.status || (e.message?.includes('full') ? 507 : 500),{error:e.status ? e.message : 'Unable to save right now. Please try again later.'});
  }
});
server.listen(Number(process.env.PORT || 3000),process.env.HOST || '0.0.0.0',()=>console.log(`Deck of Pain: http://localhost:${server.address().port}`));
process.on('SIGTERM',()=>server.close(()=>{db.close();process.exit(0);}));
