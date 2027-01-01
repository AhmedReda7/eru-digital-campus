import { createServer } from 'node:http';
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { randomBytes, randomInt, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { extname, join, normalize, sep, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import webpush from 'web-push';
import { run, isAction, emptyState, upgrade, signUp, adminAccount, dropAccount, approved, cleanEmail, digits, sheetData, dueReminders, nextReminder, KEPT, AppError } from './public/core.js';
import { translate, reminder, inviteNote, testNote } from './public/i18n.js';

const root = join(dirname(fileURLToPath(import.meta.url)), 'public');
const types = { '.html': 'text/html; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
export const SECURITY = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'x-frame-options': 'DENY',
  'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; frame-ancestors 'none'" };
const MINUTE = 60_000, LOCK = 15 * MINUTE, SESSION = 14 * 864e5, REFUSED = 30 * 864e5;
const digest = v => createHash('sha256').update(v).digest('hex');
const scrypt = (pw, salt = randomBytes(16).toString('hex')) => ({ salt, hash: scryptSync(pw, salt, 32).toString('hex') });
const checks = (pw, p) => !!p && timingSafeEqual(Buffer.from(scrypt(pw, p.salt).hash, 'hex'), Buffer.from(p.hash, 'hex'));
const same = (a, b) => digest(String(a ?? '')) === digest(String(b ?? ''));

/* ---------- storage: tx(fn) runs fn on a copy and keeps it only if fn asks to ---------- */
export function fileStore(file) {
  let state = file && existsSync(file) ? upgrade(JSON.parse(readFileSync(file, 'utf8'))) : emptyState(randomBytes(32).toString('hex'));
  let queue = Promise.resolve();
  return { tx(fn) {
    const job = queue.then(async () => {
      const draft = structuredClone(state), out = await fn(draft);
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
        await db.query('insert into app_state values (1, $1) on conflict do nothing', [JSON.stringify(emptyState(randomBytes(32).toString('hex')))]);
      })().catch(e => { ready = null; throw e; });
      await ready;
      await db.query('begin');
      try {
        const state = upgrade((await db.query('select doc from app_state where id = 1 for update')).rows[0].doc);
        const out = await fn(state);
        if (out.dirty) await db.query('update app_state set doc = $1 where id = 1', [JSON.stringify(state)]);
        await db.query('commit'); return out;
      } catch (e) { await db.query('rollback'); throw e; }
    } finally { db.release?.(); }
  } };
}

/* ---------- outside services ---------- */
// The Apps Script in google/bridge.gs: it writes the course sheets and sends the reset mails.
export function googleBridge(url, key, send = fetch) {
  return { key, async call(payload) {
    const r = await send(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...payload, key }), signal: AbortSignal.timeout(25_000) });
    const data = await r.json();
    if (data.error) throw new Error(data.error);
    return data;
  } };
}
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
export function createHandler({ store, bridge = null, admin = null, now = () => Date.now(), push = sendPush, testWait = 8000, site = 'https://eru-campus.vercel.app' }) {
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
    for (const [k, v] of Object.entries(s.resets)) if (v.until < now()) delete s.resets[k];
    if (s.audit.length > 500) s.audit = s.audit.slice(-500);
    s.bin = s.bin.filter(x => now() - x.at < KEPT);
    s.users = s.users.filter(u => u.state !== 'refused' || now() - u.at < REFUSED);
    s.logins[digest(token)] = { user, until: now() + SESSION };
    return reply(200, { ok: true }, { dirty: true, cookie: `sid=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION / 1000}${secure ? '; Secure' : ''}` });
  }
  async function writeSheet(data) {
    const r = await bridge.call({ action: 'sync', ...data });
    await store.tx(s => {
      const c = s.courses.find(x => x.id === data.course);
      if (!c) return {};
      c.sheet = { url: r.url, failed: r.failed || [], at: now() };
      c.syncedRev = Math.max(c.syncedRev, data.rev);
      return { dirty: true };
    });
    return r;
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
    const note = JSON.stringify(inviteNote(u.lang, { name: from.name, course: c.name, id: c.id }));
    return (u.push || []).map(sub => ({ sub, note, ttl: TTL.invite }));
  }

  // Sends the reminders that are due and brings any sheet that fell behind up to date.
  function tick(s) {
    const vapid = s.vapid, jobs = [];
    for (const r of vapid ? dueReminders(s, now()) : []) {
      const u = s.users.find(x => x.id === r.user), note = JSON.stringify(reminder(u.lang, r));
      for (const sub of u.push) jobs.push({ sub, note, ttl: TTL.reminder });
    }
    const behind = bridge ? s.courses.filter(c => c.rev !== c.syncedRev && c.students.length).slice(0, 5).map(c => sheetData(s, c)) : [];
    // The clock stays away until the next reminder, or the hour is up, so the database can sleep. A sheet that fell behind is tried again sooner.
    const next = s.wake = Math.min(now() + (behind.length ? 10 : 60) * MINUTE, nextReminder(s, now()) ?? Infinity);
    return reply(200, { ok: true }, { dirty: true, after: async () => {
      const sent = await ring(vapid, jobs);
      let synced = 0;
      for (const data of behind) try { await writeSheet(data); synced++; } catch (e) { console.error('sheet', e.message); }
      return reply(200, { ok: true, sent, synced, next });
    } });
  }
  // An edit that needs a reminder before the clock's next visit calls it sooner.
  function wakeSooner(s, out) {
    const next = bridge && s.wake ? nextReminder(s, now()) : null;
    if (next === null || next >= s.wake) return out;
    s.wake = next;
    return { ...out, after: async () => {
      const done = out.after ? await out.after() : {};
      try { await bridge.call({ action: 'wake', at: next }); } catch (e) { console.error('wake', e.message); }
      return done;
    } };
  }

  function route(s, path, body, sid, ip, secure) {
    const login = s.logins[sid ? digest(sid) : ''];
    const me = login && login.until >= now() && (login.user !== 'admin' || bossStands(s)) ? s.users.find(u => u.id === login.user) : null;
    if (path === 'status') return reply(200, { mail: !!bridge, closed: !boss });
    if (path === 'tick') return bridge && same(body.key, bridge.key) ? tick(s) : reply(403, { error: 'forbidden' });
    if (path === 'signup') {
      const key = `${ip}|signup`;
      // A whole class may sign up from one campus address, so the limit is generous.
      if (hits(s, key) >= 200) return reply(429, { error: 'too_many' });
      hit(s, key);
      if (!boss) return reply(400, { error: 'closed' }, { dirty: true });
      if (!goodPassword(body.password)) return reply(400, { error: 'weak' }, { dirty: true });
      try { return signIn(s, signUp(s, { role: body.role, name: body.name, email: body.email, studentId: body.studentId, staffId: body.staffId, whatsapp: body.whatsapp, lang: body.lang, figure: body.figure, pass: scrypt(body.password) }, now()), secure); }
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
    if (path === 'forgot') {
      if (!bridge) return reply(400, { error: 'no_mail' });
      cleanEmail(email);
      if (hits(s, `${ip}|forgot`) >= 30) return reply(429, { error: 'too_many' });
      hit(s, `${ip}|forgot`);
      const u = s.users.find(v => v.email === email), key = `*|forgot|${email}`;
      // The answer is the same whether or not the address has an account.
      if (!u || hits(s, key) >= 3) return reply(200, { ok: true }, { dirty: true });
      hit(s, key);
      const code = String(randomInt(1_000_000)).padStart(6, '0');
      s.resets[email] = { hash: digest(code), until: now() + LOCK, tries: 0 };
      return reply(200, { ok: true }, { dirty: true, after: async () => {
        try { await bridge.call({ action: 'mail', to: email, subject: translate(u.lang, 'mail_subject'), text: translate(u.lang, 'mail_text', { code }) }); }
        catch (e) { console.error('mail', e.message); }
        return {};
      } });
    }
    if (path === 'reset') {
      const key = `${ip}|reset`, r = s.resets[email];
      if (hits(s, key) >= 40) return reply(429, { error: 'too_many' });
      if (!r || r.until < now() || r.tries >= 5 || !same(digest(digits(body.code).trim()), r.hash)) {
        hit(s, key); if (r) r.tries++;
        return reply(401, { error: 'bad_code' }, { dirty: true });
      }
      if (!goodPassword(body.password)) return reply(400, { error: 'weak' });
      const u = s.users.find(v => v.email === email);
      if (!u) return reply(401, { error: 'bad_code' });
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
        return await ring(vapid, [{ sub, note: JSON.stringify(testNote(me.lang)), ttl: TTL.test }]) ? {} : reply(502, { error: 'push_failed' });
      } });
    }
    if (path === 'sync') {
      const c = s.courses.find(x => x.id === body.course);
      if (!c || me.role !== 'ta' || !c.tas.includes(me.id)) return reply(403, { error: 'forbidden' });
      if (!bridge) return reply(200, { result: { off: true } });
      if (!c.students.length || c.rev === c.syncedRev) return reply(200, { result: c.sheet || {} });
      const data = sheetData(s, c);
      return reply(200, {}, { after: async () => {
        try { const r = await writeSheet(data); return reply(200, { result: { url: r.url, failed: r.failed || [] } }); }
        catch (e) { console.error('sheet', e.message); return reply(502, { error: 'sheet_failed' }); }
      } });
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
      if (body === undefined) { let raw = ''; for await (const chunk of req) { raw += chunk; if (raw.length > 200_000) return send(413, { error: 'bad_input' }); } body = JSON.parse(raw || '{}'); }
      body = body && typeof body === 'object' ? body : {};
      const sid = /(?:^|; )sid=([a-f0-9]+)/.exec(req.headers.cookie || '')?.[1];
      const hosted = !!process.env.VERCEL;
      const ip = hosted ? String(req.headers['x-forwarded-for']).split(',')[0] : req.socket.remoteAddress;
      let out = await store.tx(s => { const done = route(s, path, body, sid, ip, hosted); return done.dirty ? wakeSooner(s, done) : done; });
      // Calls to outside services happen after the data is saved and unlocked.
      if (out.after) out = { ...out, ...await out.after() };
      send(out.status, out.body, out.cookie ? { 'set-cookie': out.cookie } : {});
    } catch (e) {
      if (e instanceof AppError) return send(['forbidden', 'pending'].includes(e.code) ? 403 : 400, { error: e.code });
      console.error(e.message); send(500, { error: 'server' });
    }
  };
}

export const fromEnv = env => ({ bridge: env.SHEETS_URL && env.SHEETS_KEY ? googleBridge(env.SHEETS_URL, env.SHEETS_KEY) : null, admin: env.ADMIN_EMAIL && env.ADMIN_PASSWORD ? { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD } : null, ...(env.SITE_URL ? { site: env.SITE_URL } : {}) });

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
  const port = Number(process.env.PORT) || 3000, host = process.env.HOST || '127.0.0.1';
  const options = fromEnv(process.env);
  // On your own machine an admin is made up for each run, unless one is set.
  if (!options.admin) { options.admin = { email: 'admin@local.test', password: randomBytes(6).toString('hex') }; console.log(`admin: ${options.admin.email} / ${options.admin.password}`); }
  createApp({ store: fileStore(join(root, '..', 'data', 'state-2.json')), ...options }).listen(port, host, () => console.log(`http://${host}:${port}`));
}
