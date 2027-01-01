import { createServer } from 'node:http';
import { readFile, writeFile, rename, mkdir, rm } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { extname, join, normalize, sep, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import webpush from 'web-push';
import { run, isAction, emptyState, upgrade, signUp, adminAccount, dropAccount, approved, askReset, codeFits, resetStale, setPicture, picturesOf, maySee, dueReminders, nextWake, KEPT, CONTACTS, AppError } from './public/core.js';
import { reminder, inviteNote, testNote, spokenTo } from './public/i18n.js';

const root = join(dirname(fileURLToPath(import.meta.url)), 'public');
const types = { '.html': 'text/html; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
export const SECURITY = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'x-frame-options': 'DENY',
  'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; frame-ancestors 'none'" };
const MINUTE = 60_000, LOCK = 15 * MINUTE, SESSION = 14 * 864e5, REFUSED = 30 * 864e5;
const LATE = 3 * MINUTE; // an alarm that is this late was lost
const digest = v => createHash('sha256').update(v).digest('hex');
const scrypt = (pw, salt = randomBytes(16).toString('hex')) => ({ salt, hash: scryptSync(pw, salt, 32).toString('hex') });
const checks = (pw, p) => !!p && timingSafeEqual(Buffer.from(scrypt(pw, p.salt).hash, 'hex'), Buffer.from(p.hash, 'hex'));
const same = (a, b) => digest(String(a ?? '')) === digest(String(b ?? ''));

/* ---------- pictures ---------- */
const PICTURE = 130_000, WIDEST = 1024;   // bytes, and pixels to a side
// A JPEG as it may be kept: of a modest size, and without what a camera writes beside the picture, such as the place it was taken. Anything else is null.
export function cleanJpeg(bytes) {
  if (bytes.length < 100 || bytes.length > PICTURE || bytes.readUInt16BE(0) !== 0xffd8) return null;
  const kept = [bytes.subarray(0, 2)];
  let at = 2, size = null;
  while (at + 9 < bytes.length && bytes[at] === 0xff) {
    const marker = bytes[at + 1], end = at + 2 + bytes.readUInt16BE(at + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) size = [bytes.readUInt16BE(at + 5), bytes.readUInt16BE(at + 7)];
    if (marker === 0xda) return size?.every(n => n > 0 && n <= WIDEST) ? Buffer.concat([...kept, bytes.subarray(at)]) : null;   // the picture itself, to the end
    if (!(marker >= 0xe1 && marker <= 0xef) && marker !== 0xfe) kept.push(bytes.subarray(at, end));
    at = end;
  }
  return null;
}
const readPicture = data => { const given = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+=*)$/.exec(String(data))?.[1]; return given ? cleanJpeg(Buffer.from(given, 'base64')) : null; };

/* ---------- storage: tx(fn) runs fn on a copy and keeps it only if fn asks to; read(fn) only looks ---------- */
// Pictures lie beside the state, each under a name of its own, so that the state stays small. fn is given them as `pics`.
const filePics = dir => {
  const held = new Map();
  return {
    put: async (id, bytes) => { if (!dir) return void held.set(id, bytes); await mkdir(dir, { recursive: true }); await writeFile(join(dir, id), bytes); },
    get: async id => dir ? readFile(join(dir, id)).catch(() => null) : held.get(id) || null,
    drop: async ids => { for (const id of ids) if (dir) await rm(join(dir, id), { force: true }); else held.delete(id); },
  };
};
export function fileStore(file) {
  let state = file && existsSync(file) ? upgrade(JSON.parse(readFileSync(file, 'utf8'))) : emptyState(randomBytes(32).toString('hex'));
  const pics = filePics(file && join(dirname(file), 'pictures'));
  let queue = Promise.resolve();
  return { read: fn => fn(state, pics), tx(fn) {
    const job = queue.then(async () => {
      const draft = structuredClone(state), out = await fn(draft, pics);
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
  const pics = db => ({
    put: (id, bytes) => db.query('insert into app_pictures values ($1, $2)', [id, bytes]),
    get: async id => { const row = (await db.query('select bytes from app_pictures where id = $1', [id])).rows[0]; return row ? Buffer.from(row.bytes) : null; },
    drop: async ids => { if (ids.length) await db.query('delete from app_pictures where id = any($1)', [ids]); },
  });
  async function open(job) {
    const db = await connect();
    try {
      ready ||= (async () => {
        await db.query('create table if not exists app_state (id int primary key, doc jsonb not null)');
        await db.query('create table if not exists app_pictures (id text primary key, bytes bytea not null)');
        for (const table of ['app_state', 'app_pictures']) await db.query(`alter table ${table} enable row level security`);
        await db.query('insert into app_state values (1, $1) on conflict do nothing', [JSON.stringify(emptyState(randomBytes(32).toString('hex')))]);
      })().catch(e => { ready = null; throw e; });
      await ready;
      return await job(db);
    } finally { db.release?.(); }
  }
  return {
    read: fn => open(async db => fn(upgrade((await db.query('select doc from app_state where id = 1')).rows[0].doc), pics(db))),
    tx: fn => open(async db => {
      await db.query('begin');
      try {
        const state = upgrade((await db.query('select doc from app_state where id = 1 for update')).rows[0].doc);
        const out = await fn(state, pics(db));
        if (out.dirty) await db.query('update app_state set doc = $1 where id = 1', [JSON.stringify(state)]);
        await db.query('commit'); return out;
      } catch (e) { await db.query('rollback'); throw e; }
    }),
  };
}

/* ---------- notifications ---------- */
// High urgency rings a locked phone at once. For a phone that is off or has no internet, the message waits `ttl` seconds and is then dropped.
export const pushOptions = (vapid, site, ttl) => ({ vapidDetails: { subject: site, publicKey: vapid.publicKey, privateKey: vapid.privateKey }, TTL: ttl, urgency: 'high', timeout: 8000 });
const sendPush = (vapid, site) => (sub, payload, ttl) => webpush.sendNotification(sub, payload, pushOptions(vapid, site, ttl));
const TTL = { reminder: 900, invite: 86_400, test: 60 };
// The server posts to whatever address a subscription names, so only the browsers' own push services are accepted.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];
export function pushTarget(sub) {
  let url;
  try { url = new URL(String(sub?.endpoint)); } catch { return null; }
  if (url.protocol !== 'https:' || url.port || String(sub.endpoint).length > 700 || !PUSH_HOSTS.some(r => r.test(url.hostname))) return null;
  const { p256dh, auth } = sub.keys || {};
  if (![p256dh, auth].every(v => typeof v === 'string' && /^[A-Za-z0-9_+/=-]{10,200}$/.test(v))) return null;
  return { endpoint: url.href, keys: { p256dh, auth } };
}

/* ---------- API ---------- */
// admin: { email, password } of the one person who approves new accounts. Without it nobody can sign up, because nobody could let them in.
// clock: { id, ring(at) }, something outside that calls tick() at a given time. Without it no reminder goes out. `id` is the copy of the site that set it.
export function createHandler({ store, clock = null, admin = null, now = () => Date.now(), push = sendPush, testWait = 8000, site = 'https://eru-campus.vercel.app' }) {
  const reply = (status, body, extra = {}) => ({ status, body, ...extra });
  // Attempts counted over 15 minutes.
  const hits = (s, key) => { const f = s.failures[key]; return f && now() - f.at < LOCK ? f.n : 0; };
  const hit = (s, key) => { const n = hits(s, key); s.failures[key] = { n: n + 1, at: n ? s.failures[key].at : now() }; };
  const goodPassword = pw => typeof pw === 'string' && pw.length >= 8 && pw.length <= 100;
  const boss = admin?.email && goodPassword(admin.password) ? { email: admin.email.trim().toLowerCase(), password: admin.password } : null;
  // The state keeps a salted hash of the admin's password. Once the site's settings hold another password, the sessions opened with the old one are over.
  let proven = '';
  const bossStands = s => !!boss && !!s.admin && (proven === s.admin.hash || (checks(boss.password, s.admin) && !!(proven = s.admin.hash)));
  function signInBoss(s, secure) {
    if (!bossStands(s)) {
      s.admin = scrypt(boss.password);
      for (const [k, v] of Object.entries(s.logins)) if (v.user === 'admin') delete s.logins[k];
    }
    return signIn(s, adminAccount(s), secure);
  }

  function signIn(s, user, secure) {
    const token = randomBytes(24).toString('hex');
    for (const [k, v] of Object.entries(s.logins)) if (v.until < now()) delete s.logins[k];
    for (const [k, v] of Object.entries(s.failures)) if (now() - v.at > LOCK) delete s.failures[k];
    for (const [k, v] of Object.entries(s.resets)) if (resetStale(v, now())) delete s.resets[k];
    if (s.audit.length > 500) s.audit = s.audit.slice(-500);
    s.bin = s.bin.filter(x => now() - x.at < KEPT);
    s.users = s.users.filter(u => u.state !== 'refused' || now() - u.at < REFUSED);
    s.logins[digest(token)] = { user, until: now() + SESSION };
    return reply(200, { ok: true }, { dirty: true, cookie: `sid=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION / 1000}${secure ? '; Secure' : ''}` });
  }

  // Rings the given phones and forgets those the push service says are gone. Returns how many rang.
  async function ring(vapid, jobs) {
    if (!vapid || !jobs.length) return 0;
    const send = push(vapid, site);
    const results = await Promise.allSettled(jobs.map(j => send(j.sub, j.note, j.ttl)));
    const gone = new Set(jobs.filter((j, i) => [404, 410].includes(results[i].reason?.statusCode)).map(j => j.sub.endpoint));
    if (gone.size) await store.tx(st => { for (const u of st.users) u.push = (u.push || []).filter(x => !gone.has(x.endpoint)); return { dirty: true }; });
    return results.filter(r => r.status === 'fulfilled').length;
  }
  // An assistant who has notifications on hears that a colleague is asking them into a course.
  function inviteNotes(s, courseId, from, to) {
    const c = s.courses.find(x => x.id === courseId), u = s.users.find(x => x.id === to);
    if (!u.notify) return [];
    const note = JSON.stringify(inviteNote(u.lang, { name: from.name, course: c.name, id: c.id }, spokenTo(u, u.lang)));
    return (u.push || []).map(sub => ({ sub, note, ttl: TTL.invite }));
  }

  /* The clock. s.alarm says when it rings next and which copy of the site set it, so the site and its database sleep in between. */
  const alarmStands = s => s.alarm?.by === clock.id && s.alarm.at > now() - LATE;
  // Sets the alarm where none stands, or where a change needs one sooner. One that turns out to be too early only looks again.
  function wind(s, out) {
    if (!clock || !(out.dirty || !alarmStands(s))) return out;
    const next = nextWake(s, now());
    if (next === null || (alarmStands(s) && s.alarm.at <= next)) return out;
    s.alarm = { at: next, by: clock.id };
    return { ...out, dirty: true, after: async () => {
      try { await clock.ring(next); }
      catch (e) { console.error('clock', e.message); await store.tx(st => { st.alarm = null; return { dirty: true }; }); }   // the next visitor sets it again
      return out.after ? await out.after() : {};
    } };
  }
  // Sends the reminders that are due, once each, and sets the next alarm. An alarm that an older copy of the site set is not this one's business.
  async function tick() {
    const out = await store.tx(s => {
      if (!clock || s.alarm?.by !== clock.id) return {};
      const vapid = s.vapid, jobs = [];
      for (const r of dueReminders(s, now())) {
        const u = s.users.find(x => x.id === r.user), note = JSON.stringify(reminder(u.lang, r, spokenTo(u, u.lang)));
        for (const sub of u.push) jobs.push({ sub, note, ttl: TTL.reminder });
      }
      if (s.alarm.at <= now() + MINUTE) s.alarm = null; // this was it; a call left over from an older alarm leaves the one that stands alone
      return wind(s, { dirty: true, after: async () => ({ sent: await ring(vapid, jobs) }) });
    });
    return out.after ? await out.after() : {};
  }

  const whose = (s, sid) => { const login = s.logins[sid ? digest(sid) : '']; return login && login.until >= now() && (login.user !== 'admin' || bossStands(s)) ? s.users.find(u => u.id === login.user) : null; };
  function route(s, path, body, sid, ip, secure) {
    const me = whose(s, sid);
    if (path === 'status') return reply(200, { closed: !boss });
    if (path === 'signup') {
      const key = `${ip}|signup`;
      // A whole class may sign up from one campus address, so the limit is generous.
      if (hits(s, key) >= 200) return reply(429, { error: 'too_many' });
      hit(s, key);
      if (!boss) return reply(400, { error: 'closed' }, { dirty: true });
      if (!goodPassword(body.password)) return reply(400, { error: 'weak' }, { dirty: true });
      try { return signIn(s, signUp(s, { role: body.role, gender: body.gender, first: body.first, name: body.name, email: body.email, studentId: body.studentId, staffId: body.staffId, lang: body.lang, figure: body.figure, ...Object.fromEntries(CONTACTS.map(k => [k, body[k]])), pass: scrypt(body.password) }, now()), secure); }
      catch (e) { if (e instanceof AppError) return reply(400, { error: e.code }, { dirty: true }); throw e; }
    }
    const email = String(body.email ?? '').trim().toLowerCase();
    if (path === 'login') {
      const key = `${ip}|${email}`, all = `*|${email}`;
      if (hits(s, key) >= 5 || hits(s, all) >= 30) return reply(429, { error: 'too_many' });
      // The admin uses the same page. Their address may also have an account of its own, with another password.
      if (boss && email === boss.email && same(body.password, boss.password)) { delete s.failures[key]; delete s.failures[all]; return signInBoss(s, secure); }
      const u = email && s.users.find(v => v.email === email);
      if (!u || !checks(String(body.password ?? ''), u.pass)) { hit(s, key); hit(s, all); return reply(401, { error: 'login' }, { dirty: true }); }
      delete s.failures[key]; delete s.failures[all];
      return signIn(s, u.id, secure);
    }
    // The request goes to the admin's page. The answer is the same whether or not the address has an account.
    if (path === 'forgot') {
      if (hits(s, `${ip}|forgot`) >= 30) return reply(429, { error: 'too_many' });
      hit(s, `${ip}|forgot`);
      askReset(s, email, now());
      return reply(200, { ok: true }, { dirty: true });
    }
    if (path === 'reset') {
      const key = `${ip}|reset`;
      if (hits(s, key) >= 40) return reply(429, { error: 'too_many' });
      if (!goodPassword(body.password)) return reply(400, { error: 'weak' });
      const u = s.users.find(v => v.email === email);
      if (!u || !codeFits(s, email, body.code, now())) { hit(s, key); return reply(401, { error: 'bad_code' }, { dirty: true }); }
      u.pass = scrypt(body.password);
      delete s.resets[email]; delete s.failures[`${ip}|${email}`]; delete s.failures[`*|${email}`];
      for (const [k, v] of Object.entries(s.logins)) if (v.user === u.id) delete s.logins[k];
      return signIn(s, u.id, secure);
    }
    if (path === 'logout') {
      if (me && body.endpoint) me.push = me.push.filter(x => x.endpoint !== body.endpoint); // this phone stops ringing for them
      delete s.logins[sid ? digest(sid) : ''];
      return reply(200, { ok: true }, { dirty: true, cookie: 'sid=; Max-Age=0; Path=/' });
    }
    if (!me) return reply(401, { error: 'auth' });
    // An account goes for good, so its owner says the password once more. Wrong ones are counted.
    if (path === 'erase') {
      const key = `${me.id}|erase`;
      if (me.role === 'admin') return reply(403, { error: 'forbidden' });
      if (hits(s, key) >= 5) return reply(429, { error: 'too_many' });
      if (!checks(String(body.password ?? ''), me.pass)) { hit(s, key); return reply(400, { error: 'wrong_password' }, { dirty: true }); }
      dropAccount(s, me.id);
      s.audit.push({ at: now(), by: me.id, what: 'erase' });
      return reply(200, { ok: true }, { dirty: true, cookie: 'sid=; Max-Age=0; Path=/' });
    }
    // A picture for the account, or for a course of theirs. Without one, the picture that is there goes.
    if (path === 'picture') {
      const key = `${me.id}|picture`, bytes = body.data ? readPicture(body.data) : null, id = bytes ? randomBytes(16).toString('hex') : '';
      if (body.data && !bytes) return reply(400, { error: 'bad_picture' });
      if (hits(s, key) >= 30) return reply(429, { error: 'too_many' });
      setPicture(s, me.id, body.course, id);
      hit(s, key);
      return reply(200, { result: id }, { dirty: true, ...(id ? { picture: [id, bytes] } : {}) });
    }
    if (path === 'rpc') {
      // Course codes and staff IDs cannot be guessed at speed.
      const name = String(body.name), key = `${me.id}|join`, guess = ['joinCourse', 'findTa', 'inviteTa'].includes(name);
      if (guess && hits(s, key) >= 8) return reply(429, { error: 'too_many' });
      try {
        const result = run(s, me.id, name, body.args, now());
        const notes = name === 'inviteTa' && result.fresh ? inviteNotes(s, body.args.course, me, result.user) : [];
        const vapid = s.vapid;
        return reply(200, { result }, { dirty: isAction(name), ...(notes.length ? { after: async () => { await ring(vapid, notes); return {}; } } : {}) });
      }
      catch (e) {
        if (guess && ['bad_code', 'no_ta'].includes(e.code)) { hit(s, key); return reply(400, { error: e.code }, { dirty: true }); }
        throw e;
      }
    }
    if (me.role === 'admin' || !approved(me)) return reply(403, { error: me.role === 'admin' ? 'forbidden' : 'pending' });
    if (path === 'push-key') {
      const made = !s.vapid;
      s.vapid ||= webpush.generateVAPIDKeys();
      return reply(200, { result: s.vapid.publicKey }, { dirty: made });
    }
    if (path === 'push') {
      const target = pushTarget(body.sub);
      if (!target) return reply(400, { error: 'bad_input' });
      // A phone belongs to whoever is signed in on it now.
      for (const u of s.users) u.push = (u.push || []).filter(x => x.endpoint !== target.endpoint);
      me.push = [target, ...me.push].slice(0, 5);
      me.notify = true;
      return reply(200, { ok: true }, { dirty: true });
    }
    if (path === 'push-test') {
      const key = `${me.id}|ring`, sub = me.push?.find(x => x.endpoint === body.endpoint), vapid = s.vapid;
      if (!sub) return reply(400, { error: 'push_failed' });
      if (hits(s, key) >= 10) return reply(429, { error: 'too_many' });
      hit(s, key);
      return reply(200, { ok: true }, { dirty: true, after: async () => {
        await new Promise(done => setTimeout(done, testWait)); // time to lock the screen
        return await ring(vapid, [{ sub, note: JSON.stringify(testNote(me.lang, spokenTo(me, me.lang))), ttl: TTL.test }]) ? {} : reply(502, { error: 'push_failed' });
      } });
    }
    return reply(404, { error: 'not_found' });
  }

  // Whoever may not see a picture is told the same as if it were not there.
  async function picture(id, sid, res) {
    const bytes = id && await store.read(async (s, pics) => { const me = whose(s, sid); return me && maySee(s, me.id, id) ? pics.get(id) : null; });
    if (!bytes) { res.writeHead(404, { ...SECURITY, 'cache-control': 'no-store' }); return res.end(); }
    res.writeHead(200, { ...SECURITY, 'content-type': 'image/jpeg', 'content-length': bytes.length, 'cross-origin-resource-policy': 'same-origin', 'cache-control': 'private, max-age=31536000, immutable' });   // another picture has another name
    res.end(bytes);
  }

  async function handle(req, res) {
    const send = (status, body, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...SECURITY, ...headers }); res.end(JSON.stringify(body)); };
    try {
      const url = new URL(req.url, 'http://x');
      const path = url.searchParams.get('p') ?? url.pathname.replace(/^\/api\//, ''); // ?p= is set by the Vercel rewrite
      const sid = /(?:^|; )sid=([a-f0-9]+)/.exec(req.headers.cookie || '')?.[1];
      if (req.method === 'GET' && path.startsWith('pic-')) return await picture(/^pic-([a-f0-9]{32})$/.exec(path)?.[1], sid, res);
      // JSON-only POSTs plus SameSite=Strict cookies block cross-site requests.
      if (req.method !== 'POST' || !String(req.headers['content-type']).startsWith('application/json')) return send(405, { error: 'bad_input' });
      let body = req.body;
      if (body === undefined) { let raw = ''; for await (const chunk of req) { raw += chunk; if (raw.length > 200_000) return send(413, { error: 'bad_input' }); } body = JSON.parse(raw || '{}'); }
      body = body && typeof body === 'object' ? body : {};
      const hosted = !!process.env.VERCEL;
      const ip = hosted ? String(req.headers['x-forwarded-for']).split(',')[0] : req.socket.remoteAddress;
      let out = await store.tx(async (s, pics) => {
        const before = picturesOf(s), done = route(s, path, body, sid, ip, hosted), used = new Set(picturesOf(s)), gone = before.filter(id => !used.has(id));
        // A picture that nobody has any more goes in the same step: replaced, taken off, or its account or course is gone.
        if (done.picture) await pics.put(...done.picture);
        if (gone.length) await pics.drop(gone);
        return wind(s, done);
      });
      // Calls to outside services happen after the data is saved and unlocked.
      if (out.after) out = { ...out, ...await out.after() };
      send(out.status, out.body, out.cookie ? { 'set-cookie': out.cookie } : {});
    } catch (e) {
      if (e instanceof AppError) return send(['forbidden', 'pending'].includes(e.code) ? 403 : 400, { error: e.code });
      console.error(e.message); send(500, { error: 'server' });
    }
  }
  return Object.assign(handle, { tick });
}

export const fromEnv = env => ({ admin: env.ADMIN_EMAIL && env.ADMIN_PASSWORD ? { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD } : null, ...(env.SITE_URL ? { site: env.SITE_URL } : {}) });

export function createApp(options) {
  // On a machine that stays on, a timer is clock enough.
  const clock = { id: randomBytes(4).toString('hex'), ring: async at => { setTimeout(() => api.tick().catch(e => console.error('tick', e.message)), Math.max(0, at - Date.now())).unref(); } };
  const api = createHandler({ clock, ...options });
  return Object.assign(createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://x');
    if (pathname.startsWith('/api/')) return api(req, res);
    const notFound = () => { res.writeHead(404, SECURITY); res.end(); };
    try {
      const file = normalize(join(root, pathname === '/' ? 'index.html' : decodeURIComponent(pathname)));
      if (!file.startsWith(root + sep)) return notFound();
      const data = await readFile(file);
      res.writeHead(200, { ...SECURITY, 'content-type': types[extname(file)] || 'application/octet-stream' }); res.end(data);
    } catch { notFound(); }
  }), { tick: api.tick });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 3000, host = process.env.HOST || '127.0.0.1';
  const options = fromEnv(process.env);
  // On your own machine an admin is made up for each run, unless one is set.
  if (!options.admin) { options.admin = { email: 'admin@local.test', password: randomBytes(6).toString('hex') }; console.log(`admin: ${options.admin.email} / ${options.admin.password}`); }
  createApp({ store: fileStore(join(root, '..', 'data', 'state-2.json')), ...options }).listen(port, host, () => console.log(`http://${host}:${port}`));
}
