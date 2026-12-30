import { createServer } from 'node:http';
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { randomBytes, randomInt, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { extname, join, normalize, sep, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run, isAction, manages, emptyState, requestJoin, requestTa, findSection, canSeeFile, cleanEmail, emailTaken, newId, AppError } from './public/core.js';

const root = join(dirname(fileURLToPath(import.meta.url)), 'public');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
export const SECURITY = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'x-frame-options': 'DENY',
  'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://tile.openstreetmap.org; media-src 'self' blob:; frame-ancestors 'none'" };
const DAY = 864e5, LOCK = 15 * 60_000, MAX_FILE = 2 * 1024 * 1024;
const digest = v => createHash('sha256').update(v).digest('hex');
const scrypt = (pw, salt = randomBytes(16).toString('hex')) => ({ salt, hash: scryptSync(pw, salt, 32).toString('hex') });
const checks = (pw, p) => !!p && timingSafeEqual(Buffer.from(scrypt(pw, p.salt).hash, 'hex'), Buffer.from(p.hash, 'hex'));
const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from({ length: 8 }, () => ABC[randomInt(ABC.length)]).join('');

/* ---------- storage: tx(fn) runs fn on a copy and keeps it only if fn asks to ---------- */
export function fileStore(file) {
  let state = file && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : emptyState(randomBytes(32).toString('hex'));
  let queue = Promise.resolve();
  const memory = new Map(), dir = file && join(dirname(file), 'uploads');
  const blobs = {
    async put(id, data) { if (!dir) return void memory.set(id, data); await mkdir(dir, { recursive: true }); await writeFile(join(dir, id), data); },
    async get(id) { return dir ? readFile(join(dir, id), 'utf8') : memory.get(id); },
  };
  return { tx(fn) {
    const job = queue.then(async () => {
      const draft = structuredClone(state), out = await fn(draft, blobs);
      if (out.dirty) {
        state = draft;
        if (file) { await mkdir(dirname(file), { recursive: true }); await writeFile(file + '.tmp', JSON.stringify(state)); await rename(file + '.tmp', file); }
      }
      return out;
    });
    queue = job.catch(() => {}); return job;
  } };
}
// One locked row holds the whole state: enough for a pilot, to be split into tables before wider use.
export function pgStore(connect) {
  let ready;
  return { async tx(fn) {
    const db = await connect();
    try {
      ready ||= (async () => {
        await db.query('create table if not exists app_state (id int primary key, doc jsonb not null)');
        await db.query('alter table app_state enable row level security');
        await db.query('create table if not exists app_files (id text primary key, data text not null)');
        await db.query('alter table app_files enable row level security');
        await db.query('insert into app_state values (1, $1) on conflict do nothing', [JSON.stringify(emptyState(randomBytes(32).toString('hex')))]);
      })().catch(e => { ready = null; throw e; });
      await ready;
      await db.query('begin');
      try {
        const state = (await db.query('select doc from app_state where id = 1 for update')).rows[0].doc;
        const out = await fn(state, {
          put: (id, data) => db.query('insert into app_files values ($1, $2)', [id, data]),
          get: async id => (await db.query('select data from app_files where id = $1', [id])).rows[0]?.data,
        });
        if (out.dirty) await db.query('update app_state set doc = $1 where id = 1', [JSON.stringify(state)]);
        await db.query('commit'); return out;
      } catch (e) { await db.query('rollback'); throw e; }
    } finally { db.release?.(); }
  } };
}

/* ---------- API ---------- */
export function createHandler({ store, setupKey, now = () => Date.now() }) {
  const reply = (status, body, extra = {}) => ({ status, body, ...extra });
  const locked = (s, key) => s.failures[key]?.n >= 5 && now() - s.failures[key].at < LOCK;
  const failed = (s, key) => { const f = s.failures[key]; s.failures[key] = { n: (f && now() - f.at < LOCK ? f.n : 0) + 1, at: now() }; };
  function signIn(s, user, secure) {
    const token = randomBytes(24).toString('hex');
    for (const [k, v] of Object.entries(s.logins)) if (v.until < now()) delete s.logins[k];
    s.logins[digest(token)] = { user, until: now() + 8 * 3600_000 };
    return reply(200, { ok: true }, { dirty: true, cookie: `sid=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${secure ? '; Secure' : ''}` });
  }
  const goodPassword = pw => typeof pw === 'string' && pw.length >= 8 && pw.length <= 100;

  async function route(s, blobs, path, body, sid, ip, secure) {
    const me = s.logins[sid ? digest(sid) : ''];
    const user = me && me.until >= now() ? me.user : null;
    if (path === 'status') return reply(200, { setup: s.users.length === 0 });
    if (path === 'places') return reply(200, { result: s.places }); // The campus map is public.
    if (path === 'join') {
      const key = `${ip}|join`, f = s.failures[key], recent = f && now() - f.at < LOCK ? f.n : 0;
      // Counts every attempt, so codes cannot be guessed and lists cannot be flooded.
      if (recent >= 60) return reply(429, { error: 'too_many' });
      s.failures[key] = { n: recent + 1, at: f && recent ? f.at : now() };
      if (!findSection(s, body.code)) return reply(400, { error: 'bad_join' }, { dirty: true });
      if (!goodPassword(body.password)) return reply(400, { error: 'weak' }, { dirty: true });
      try { requestJoin(s, { code: body.code, id: body.user, name: body.name, email: String(body.email ?? ''), pass: scrypt(body.password) }, now()); }
      catch (e) { if (e instanceof AppError) return reply(400, { error: e.code }, { dirty: true }); throw e; }
      return reply(200, { ok: true }, { dirty: true });
    }
    if (path === 'ta-signup') {
      const key = `${ip}|signup`, f = s.failures[key], recent = f && now() - f.at < LOCK ? f.n : 0;
      if (recent >= 10) return reply(429, { error: 'too_many' });
      s.failures[key] = { n: recent + 1, at: f && recent ? f.at : now() };
      if (!goodPassword(body.password)) return reply(400, { error: 'weak' }, { dirty: true });
      try { requestTa(s, { name: body.name, email: body.email, pass: scrypt(body.password) }, now()); }
      catch (e) { if (e instanceof AppError) return reply(400, { error: e.code }, { dirty: true }); throw e; }
      return reply(200, { ok: true }, { dirty: true });
    }
    if (path === 'setup') {
      const key = `${ip}|setup`;
      if (s.users.length) return reply(403, { error: 'forbidden' });
      if (locked(s, key)) return reply(429, { error: 'too_many' });
      if (!setupKey || digest(String(body.key ?? '')) !== digest(setupKey)) { failed(s, key); return reply(401, { error: 'bad_key' }, { dirty: true }); }
      const email = cleanEmail(body.email), name = String(body.name ?? '').trim();
      if (!name) return reply(400, { error: 'empty' });
      if (!goodPassword(body.password)) return reply(400, { error: 'weak' });
      const id = newId(s, email);
      s.users.push({ id, name: name.slice(0, 80), role: 'ta', faculty: '', email, owner: true, pass: scrypt(body.password) });
      return signIn(s, id, secure);
    }
    if (path === 'login' || path === 'activate') {
      const who = String((path === 'login' ? body.email : body.user) ?? '').trim().toLowerCase(), key = `${ip}|${who}`, all = `*|${who}`;
      if (locked(s, key) || s.failures[all]?.n >= 30 && now() - s.failures[all].at < LOCK) return reply(429, { error: 'too_many' });
      const password = String(body.password ?? '');
      const u = s.users.find(v => path === 'login' ? !!who && v.email === who : v.id === who);
      const ok = path === 'login' ? checks(password, u?.pass)
        : !!u?.code && u.code.until > now() && u.code.hash === digest(String(body.code ?? '').trim().toUpperCase());
      if (!ok) {
        // Someone still waiting for approval gets told so, but only with their own password.
        if (path === 'login' && !u && [...(s.joins || []), ...(s.signups || [])].some(v => v.email === who && checks(password, v.pass))) return reply(403, { error: 'pending' });
        failed(s, key); failed(s, all); return reply(401, { error: path === 'login' ? 'login' : 'bad_code' }, { dirty: true });
      }
      if (path === 'activate') {
        const email = cleanEmail(body.email);
        if (emailTaken(s, email, u.id)) return reply(400, { error: 'email_taken' });
        if (!goodPassword(password)) return reply(400, { error: 'weak' });
        u.email = email; u.pass = scrypt(password); delete u.code;
        for (const [k, v] of Object.entries(s.logins)) if (v.user === u.id) delete s.logins[k];
      }
      delete s.failures[key]; delete s.failures[all];
      return signIn(s, u.id, secure);
    }
    if (path === 'logout') { delete s.logins[sid ? digest(sid) : '']; return reply(200, { ok: true }, { dirty: true, cookie: 'sid=; Max-Age=0; Path=/' }); }
    if (!user) return reply(401, { error: 'auth' });
    if (path === 'password') {
      const u = s.users.find(v => v.id === user), key = `${ip}|${user}`;
      if (locked(s, key)) return reply(429, { error: 'too_many' });
      if (!checks(String(body.old ?? ''), u.pass)) { failed(s, key); return reply(400, { error: 'login' }, { dirty: true }); }
      if (!goodPassword(body.password)) return reply(400, { error: 'weak' });
      u.pass = scrypt(body.password);
      for (const [k, v] of Object.entries(s.logins)) if (v.user === user) delete s.logins[k];
      return signIn(s, user, secure);
    }
    if (path === 'upload') {
      const data = String(body.data ?? ''), name = String(body.name ?? '').replace(/[\\/\u0000-\u001f<>:"|?*]/g, '_').slice(-80);
      const size = Math.floor(data.length * 3 / 4);
      if (!name || !/^[A-Za-z0-9+/]+=*$/.test(data) || size > MAX_FILE) return reply(400, { error: 'big_file' });
      s.files ||= {};
      if (Object.values(s.files).filter(f => f.by === user && f.at > now() - DAY).length >= 30) return reply(429, { error: 'too_many' });
      const id = randomBytes(12).toString('hex');
      await blobs.put(id, data); s.files[id] = { name, size, by: user, at: now() };
      return reply(200, { result: { id, name, size } }, { dirty: true });
    }
    if (path === 'file') {
      const id = String(body.id ?? '');
      if (!canSeeFile(s, user, id)) return reply(403, { error: 'forbidden' });
      return reply(200, { result: { name: s.files[id].name, data: await blobs.get(id) } });
    }
    if (path === 'codes') {
      const ids = Array.isArray(body.ids) ? body.ids.slice(0, 400).map(String) : [];
      if (!ids.length || !ids.every(i => manages(s, user, i))) return reply(403, { error: 'forbidden' });
      const result = ids.map(id => { const u = s.users.find(v => v.id === id), code = newCode(); u.code = { hash: digest(code), until: now() + 14 * DAY }; return { id, name: u.name, code }; });
      s.audit.push({ at: now(), by: user, what: 'codes', count: ids.length });
      return reply(200, { result }, { dirty: true });
    }
    if (path === 'rpc') {
      const result = run(s, user, String(body.name), body.args || {}, now());
      return reply(200, { result }, { dirty: isAction(body.name) });
    }
    return reply(404, { error: 'not_found' });
  }

  return async function handle(req, res) {
    const send = (status, body, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...SECURITY, ...headers }); res.end(JSON.stringify(body)); };
    try {
      const url = new URL(req.url, 'http://x');
      const path = url.searchParams.get('p') ?? url.pathname.replace(/^\/api\//, ''); // ?p= is set by the Vercel rewrite
      // JSON-only POSTs plus SameSite=Strict cookies block cross-site requests.
      if (req.method !== 'POST' || !String(req.headers['content-type']).startsWith('application/json')) return send(405, { error: 'bad_input' });
      let body = req.body;
      if (body === undefined) { let raw = ''; for await (const chunk of req) { raw += chunk; if (raw.length > (path === 'upload' ? MAX_FILE * 1.4 : 200_000)) return send(413, { error: 'bad_input' }); } body = JSON.parse(raw || '{}'); }
      const sid = /(?:^|; )sid=([a-f0-9]+)/.exec(req.headers.cookie || '')?.[1];
      const hosted = !!process.env.VERCEL;
      const ip = hosted ? String(req.headers['x-forwarded-for']).split(',')[0] : req.socket.remoteAddress;
      const out = await store.tx((s, blobs) => route(s, blobs, path, body, sid, ip, hosted));
      send(out.status, out.body, out.cookie ? { 'set-cookie': out.cookie } : {});
    } catch (e) {
      if (e instanceof AppError) return send(e.code === 'forbidden' ? 403 : 400, { error: e.code });
      console.error(e.message); send(500, { error: 'network' });
    }
  };
}

export function createApp(options) {
  const api = createHandler(options);
  return createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://x');
    if (pathname.startsWith('/api/')) return api(req, res);
    const notFound = () => { res.writeHead(404, SECURITY); res.end(); };
    try {
      const file = normalize(join(root, pathname === '/' ? 'index.html' : decodeURIComponent(pathname)));
      if (!file.startsWith(root + sep)) return notFound();
      const data = await readFile(file);
      res.writeHead(200, { ...SECURITY, 'content-type': types[extname(file)] || 'application/octet-stream' }); res.end(data);
    } catch { notFound(); }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const setupKey = process.env.SETUP_KEY || randomBytes(9).toString('base64url');
  const port = Number(process.env.PORT) || 3000, host = process.env.HOST || '127.0.0.1';
  createApp({ store: fileStore(join(root, '..', 'data', 'state.json')), setupKey }).listen(port, host, () =>
    console.log(`http://${host}:${port}\nFirst-time setup key: ${process.env.SETUP_KEY ? '(from SETUP_KEY)' : setupKey}`));
}
