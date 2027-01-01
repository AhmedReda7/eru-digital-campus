import { createServer } from 'node:http';
import { Agent } from 'node:https';
import { readFile } from 'node:fs/promises';
import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { extname, join, normalize, sep, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import webpush from 'web-push';
import { run, isAction, signUp, adminAccount, dropAccount, approved, askReset, codeFits, cleanEmail, setPicture, maySee, calledBy, STUDENTS, dueReminders, nextWake, tidy, wallClock, CONTACTS, AppError } from './public/core.js';
import { reminder, inviteNote, joinNote, testNote, spokenTo } from './public/i18n.js';
import { fileStore } from './store.js';

const here = dirname(fileURLToPath(import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
export const SECURITY = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'x-frame-options': 'DENY',
  'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; frame-ancestors 'none'" };
const MINUTE = 60_000, LOCK = 15 * MINUTE, SESSION = 14 * 864e5, LINK = 7 * 864e5;
const LATE = 3 * MINUTE; // an alarm that is this late was lost
// Tries in a quarter of an hour. A whole campus may share one address, so what is counted by address alone is counted generously.
const MOST = { signup: 1000, forgot: 200, reset: 200, claim: 50, wrong: 300, password: 5, account: 30, erase: 5, picture: 30, join: 8, look: 30, ring: 10 };
const digest = v => createHash('sha256').update(v).digest('hex');
const plain = x => JSON.parse(JSON.stringify(x)); // a copy to keep after the state it came from is closed

/* ---------- passwords ---------- */
const stretch = promisify(scrypt);
const hashed = async (pw, salt = randomBytes(16).toString('hex')) => ({ salt, hash: (await stretch(pw, salt, 32)).toString('hex') });
const fits = async (pw, p) => timingSafeEqual(Buffer.from((await hashed(pw, p.salt)).hash, 'hex'), Buffer.from(p.hash, 'hex'));
const goodPassword = pw => typeof pw === 'string' && pw.length >= 8 && pw.length <= 100;
// Hashing takes a while on purpose, and nobody else should wait for it. A route that needs it stops with this, and runs again with the answer.
class Slow { constructor(key, work) { Object.assign(this, { key, work }); } }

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

/* ---------- notifications ---------- */
// High urgency rings a locked phone at once. For a phone that is off or has no internet, the message waits `ttl` seconds and is then dropped.
export const pushOptions = (vapid, site, ttl) => ({ vapidDetails: { subject: site, publicKey: vapid.publicKey, privateKey: vapid.privateKey }, TTL: ttl, urgency: 'high', timeout: 8000 });
const lines = new Agent({ keepAlive: true, maxSockets: 40 });   // hundreds may ring in one minute
const sendPush = (vapid, site) => (sub, payload, ttl) => webpush.sendNotification(sub, payload, { ...pushOptions(vapid, site, ttl), agent: lines });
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

/* ---------- the admin ---------- */
// A link that makes whoever opens it the admin, with an email and a password of their own. It works once. On the hosted site the database makes it: select campus.admin_link();
export async function adminLink(store, site, now = Date.now()) {
  const token = randomBytes(32).toString('hex');
  await store.tx({}, s => { s.claim = { hash: digest(token), until: now + LINK }; return { dirty: true }; });
  return `${site}/#/owner/${token}`;
}

/* ---------- API ---------- */
// clock: { id, ring(at) }, something outside that calls tick() at a given time. Without it no reminder goes out. `id` is the copy of the site that set it.
export function createHandler({ store, clock = null, now = () => Date.now(), push = sendPush, testWait = 8000, site = 'https://eru-campus.vercel.app', students = STUDENTS }) {
  const reply = (status, body, extra = {}) => ({ status, body, ...extra });
  const emailIn = body => String(body.email ?? '').trim().toLowerCase().slice(0, 200);
  const hits = (s, key) => { const f = s.failures[key]; return f && now() - f.at < LOCK ? f.n : 0; };
  const hit = (s, key) => { const n = hits(s, key); s.failures[key] = { n: n + 1, at: n ? s.failures[key].at : now(), last: now() }; };
  // How often the password of an account was changed, as a whole. A session from before the last time is over.
  const roundOf = (s, u) => (u.role === 'admin' ? s.admin?.round : u.round) || 0;

  function signIn(s, user, secure) {
    const token = randomBytes(24).toString('hex');
    s.logins[digest(token)] = { user, round: roundOf(s, s.users.find(u => u.id === user)), until: now() + SESSION };
    return reply(200, { ok: true }, { dirty: true, cookie: `sid=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION / 1000}${secure ? '; Secure' : ''}` });
  }

  // Rings the given phones and forgets those the push service says are gone. Returns how many rang.
  async function ring(vapid, jobs) {
    if (!vapid || !jobs.length) return 0;
    const send = push(vapid, site);
    const results = await Promise.allSettled(jobs.map(j => send(j.sub, j.note, j.ttl)));
    const gone = new Set(jobs.filter((j, i) => [404, 410].includes(results[i].reason?.statusCode)).map(j => j.sub.endpoint));
    if (gone.size) await change({}, s => { for (const u of s.users) if (u.push?.some(x => gone.has(x.endpoint))) u.push = u.push.filter(x => !gone.has(x.endpoint)); return { dirty: true }; });
    return results.filter(r => r.status === 'fulfilled').length;
  }
  // Assistants who have notifications on hear at once that a colleague is asking them into a course, or that one has just entered theirs.
  function newsOf(s, me, name, args, result) {
    const asks = name === 'inviteTa', c = result.fresh && s.courses.find(x => x.id === (asks ? args.course : result.id));
    if (!c) return [];
    return s.users.filter(u => u.notify && approved(u) && (asks ? u.id === result.user : u.id !== me.id && c.tas.includes(u.id))).flatMap(u => {
      const note = JSON.stringify((asks ? inviteNote : joinNote)(u.lang, { name: calledBy(me), course: c.name, id: c.id }, spokenTo(u, u.lang)));
      return (u.push || []).map(sub => ({ sub: plain(sub), note, ttl: TTL.invite }));
    });
  }

  /* The clock. s.alarm says when it rings next and which copy of the site set it, so the site and its database sleep in between. */
  const alarmStands = s => s.alarm?.by === clock.id && s.alarm.at > now() - LATE;
  // Sets the alarm where none stands, or where a change needs one sooner. One that turns out to be too early only looks again.
  function wind(s, out) {
    if (!clock || out.leave || !(out.dirty || !alarmStands(s))) return null;
    const next = nextWake(s, now());
    if (next === null || (alarmStands(s) && s.alarm.at <= next)) return null;
    const then = out.after;
    out.after = async () => {
      try { await clock.ring(next); }
      catch (e) { console.error('clock', e.message); await store.tx({}, st => { st.alarm = null; return { dirty: true }; }); }   // the next visitor sets it again
      return then ? await then() : {};
    };
    return { alarm: { at: next, by: clock.id } };
  }
  // A change, with the alarm it may need, and with the first one of the day whatever is over goes.
  async function change(ask, fn) {
    const today = wallClock(now()).date;
    const out = await store.tx(ask, s => {
      const done = fn(s);
      if (!done.dirty || s.tidied === today) return done;
      tidy(s, now()); s.tidied = today;
      return { ...done, daily: true };
    }, wind);
    if (out.daily) await store.daily(now()).catch(e => console.error('daily', e.message));
    return out;
  }
  // Sends the reminders that are due, once each, and sets the next alarm. An alarm that an older copy of the site set is not this one's business.
  async function tick() {
    const out = await change({}, s => {
      if (!clock || s.alarm?.by !== clock.id) return { leave: true };
      const vapid = plain(s.vapid), jobs = [];
      for (const r of dueReminders(s, now())) {
        const u = s.users.find(x => x.id === r.user), note = JSON.stringify(reminder(u.lang, r, spokenTo(u, u.lang)));
        for (const sub of u.push) jobs.push({ sub: plain(sub), note, ttl: TTL.reminder });
      }
      if (s.alarm.at <= now() + MINUTE) s.alarm = null; // this was it; a call left over from an older alarm leaves the one that stands alone
      return { dirty: true, after: async () => ({ sent: await ring(vapid, jobs) }) };
    });
    return out.leave ? {} : await out.after();
  }

  function whose(s, sid) {
    const login = s.logins[sid ? digest(sid) : ''], u = login && login.until >= now() && s.users.find(x => x.id === login.user);
    return u && login.round === roundOf(s, u) ? u : null;
  }
  // known: what was worked out for this request already (see Slow).
  function route(s, path, body, sid, ip, secure, known) {
    const answer = (key, work) => { if (!known.has(key)) throw new Slow(key, work); return known.get(key); };
    const password = body.password, opens = p => { const { salt, hash } = p; return answer(hash, () => fits(String(password ?? ''), { salt, hash })); }, fresh = () => answer('fresh', () => hashed(password));
    const me = whose(s, sid), email = emailIn(body), tries = [`${ip}|${email}`, `*|${email}`];
    const tooMany = () => hits(s, tries[0]) >= MOST.password || hits(s, tries[1]) >= MOST.account;
    // An ordinary account at the admin's address needs a password of its own, or nobody could say which of the two is signing in.
    const ownersToo = () => !!s.admin && s.admin.email === email && opens(s.admin);
    if (path === 'status') return reply(200, { closed: !s.admin });
    if (path === 'signup') {
      const key = `${ip}|signup`;
      if (hits(s, key) >= MOST.signup) return reply(429, { error: 'too_many' });
      hit(s, key);
      if (!s.admin) return reply(400, { error: 'closed' }, { dirty: true });
      if (body.role === 'student' && !students) return reply(400, { error: 'soon' }, { dirty: true });
      if (!goodPassword(password)) return reply(400, { error: 'weak' }, { dirty: true });
      // The answer to this says something about the admin's password, so it counts as a try of it.
      if (s.admin.email === email) { if (tooMany()) return reply(429, { error: 'too_many' }); for (const k of tries) hit(s, k); }
      if (ownersToo()) return reply(400, { error: 'admin_password' }, { dirty: true });
      try {
        const id = signUp(s, { role: body.role, gender: body.gender, first: body.first, name: body.name, email: body.email, studentId: body.studentId, staffId: body.staffId, lang: body.lang, ...Object.fromEntries(CONTACTS.map(k => [k, body[k]])), pass: null }, now());
        s.users.find(u => u.id === id).pass = fresh();   // only for one that is accepted
        return signIn(s, id, secure);
      } catch (e) { if (e instanceof AppError) return reply(400, { error: e.code }, { dirty: true }); throw e; }
    }
    // Whoever holds the link is the admin from now on. Without an email it only says whether the link still works.
    if (path === 'claim') {
      const key = `${ip}|claim`;
      if (hits(s, key) >= MOST.claim) return reply(429, { error: 'too_many' });
      if (!s.claim || s.claim.until < now() || s.claim.hash !== digest(String(body.token))) { hit(s, key); return reply(400, { error: 'bad_link' }, { dirty: true }); }
      if (body.email === undefined) return reply(200, { ok: true });
      if (!goodPassword(password)) return reply(400, { error: 'weak' });
      cleanEmail(email);   // or it says so
      const twin = s.users.find(u => u.email === email);
      if (twin && opens(twin.pass)) return reply(400, { error: 'twin_password' });
      s.admin = { email, ...fresh(), round: (s.admin?.round || 0) + 1 };
      delete s.claim;
      s.audit.push({ at: now(), by: 'admin', what: 'claim' });
      return signIn(s, adminAccount(s), secure);
    }
    if (path === 'login') {
      const place = `${ip}|wrong`;
      if (tooMany() || hits(s, place) >= MOST.wrong) return reply(429, { error: 'too_many' });
      // The admin uses the same page. Their address may also have an account of its own, with another password.
      const admin = email && ownersToo(), u = !admin && email && s.users.find(v => v.email === email);
      if (!admin && !(u && opens(u.pass))) { for (const k of [...tries, place]) hit(s, k); return reply(401, { error: 'login' }, { dirty: true }); }
      for (const k of tries) delete s.failures[k];
      return signIn(s, admin ? adminAccount(s) : u.id, secure);
    }
    // The request goes to the admin's page. The answer is the same whether or not the address has an account.
    if (path === 'forgot') {
      if (hits(s, `${ip}|forgot`) >= MOST.forgot) return reply(429, { error: 'too_many' });
      hit(s, `${ip}|forgot`);
      askReset(s, email, now());
      return reply(200, { ok: true }, { dirty: true });
    }
    if (path === 'reset') {
      const key = `${ip}|reset`;
      if (hits(s, key) >= MOST.reset) return reply(429, { error: 'too_many' });
      if (!goodPassword(password)) return reply(400, { error: 'weak' });
      const u = s.users.find(v => v.email === email);
      if (!u || !codeFits(s, email, body.code, now())) { hit(s, key); return reply(401, { error: 'bad_code' }, { dirty: true }); }
      if (ownersToo()) return reply(400, { error: 'admin_password' });
      u.pass = fresh(); u.round = (u.round || 0) + 1;
      delete s.resets[email]; for (const k of tries) delete s.failures[k];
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
      if (hits(s, key) >= MOST.erase) return reply(429, { error: 'too_many' });
      if (!opens(me.pass)) { hit(s, key); return reply(400, { error: 'wrong_password' }, { dirty: true }); }
      const { id } = me;
      dropAccount(s, id);
      s.audit.push({ at: now(), by: id, what: 'erase' });
      return reply(200, { ok: true }, { dirty: true, cookie: 'sid=; Max-Age=0; Path=/' });
    }
    // A picture for the account, or for a course of theirs. Without one, the picture that is there goes.
    if (path === 'picture') {
      const key = `${me.id}|picture`, bytes = body.data ? readPicture(body.data) : null, id = bytes ? randomBytes(16).toString('hex') : '';
      if (body.data && !bytes) return reply(400, { error: 'bad_picture' });
      if (hits(s, key) >= MOST.picture) return reply(429, { error: 'too_many' });
      setPicture(s, me.id, body.course, id);
      hit(s, key);
      return reply(200, { result: id }, { dirty: true, ...(id ? { picture: [id, bytes] } : {}) });
    }
    if (path === 'rpc') {
      // Staff IDs cannot be guessed at speed, and nobody rings their colleagues by going in and out of a course.
      const name = String(body.name), key = `${me.id}|join`, guess = ['joinCourse', 'findTa', 'inviteTa'].includes(name);
      if (guess && hits(s, key) >= MOST.join) return reply(429, { error: 'too_many' });
      // Nor can the codes of courses be tried one after another: anyone may have an account, and a code opens its course. Only the ones that are not there are counted.
      const looked = name === 'findCourse' && `${me.id}|look`;
      if (looked && hits(s, looked) >= MOST.look) return reply(429, { error: 'too_many' });
      try {
        const result = run(s, me.id, name, body.args, now());
        if (name === 'joinCourse') hit(s, key);
        if (looked) { if (!result.found) hit(s, looked); return reply(200, { result }, { dirty: !result.found }); }
        const notes = ['inviteTa', 'joinCourse'].includes(name) ? newsOf(s, me, name, body.args, result) : [];
        const vapid = notes.length ? plain(s.vapid) : null;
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
      if (me.notify && me.push.some(x => JSON.stringify(x) === JSON.stringify(target))) return reply(200, { ok: true });   // the same phone, as at every visit
      // A phone belongs to whoever is signed in on it now.
      for (const u of s.users) if (u.push?.some(x => x.endpoint === target.endpoint)) u.push = u.push.filter(x => x.endpoint !== target.endpoint);
      me.push = [target, ...me.push].slice(0, 5);
      me.notify = true;
      return reply(200, { ok: true }, { dirty: true });
    }
    if (path === 'push-test') {
      const key = `${me.id}|ring`, sub = me.push?.find(x => x.endpoint === body.endpoint);
      if (!sub) return reply(400, { error: 'push_failed' });
      if (hits(s, key) >= MOST.ring) return reply(429, { error: 'too_many' });
      hit(s, key);
      const vapid = plain(s.vapid), job = { sub: plain(sub), note: JSON.stringify(testNote(me.lang, spokenTo(me, me.lang))), ttl: TTL.test };
      return reply(200, { ok: true }, { dirty: true, after: async () => {
        await new Promise(done => setTimeout(done, testWait)); // time to lock the screen
        return await ring(vapid, [job]) ? {} : reply(502, { error: 'push_failed' });
      } });
    }
    return reply(404, { error: 'not_found' });
  }

  // Whoever may not see a picture is told the same as if it were not there.
  async function picture(id, sid, res) {
    const bytes = id && sid && await store.read({ sid: digest(sid) }, s => { const me = whose(s, sid); return !!me && maySee(s, me.id, id); }) && await store.picture(id);
    if (!bytes) { res.writeHead(404, { ...SECURITY, 'cache-control': 'no-store' }); return res.end(); }
    res.writeHead(200, { ...SECURITY, 'content-type': 'image/jpeg', 'content-length': bytes.length, 'cross-origin-resource-policy': 'same-origin', 'cache-control': 'private, max-age=31536000, immutable' });   // another picture has another name
    res.end(bytes);
  }

  // What a request needs to know beside the state itself (see store.js).
  function askOf(path, body, sid, ip) {
    const email = emailIn(body), course = body.args?.course ?? body.course;
    return {
      ...(sid ? { sid: digest(sid) } : {}), ...(typeof course === 'string' && /^c\d+$/.test(course) ? { course } : {}),
      ...(['rpc', 'status', 'logout', 'picture', 'push', 'push-key', 'push-test', 'erase'].includes(path) ? {} : { keys: [...['signup', 'claim', 'forgot', 'reset', 'wrong', email].map(k => `${ip}|${k}`), `*|${email}`] }),
    };
  }
  // Most calls only look, and many of those can be answered at once; the others change something, one after another.
  const looks = (path, name) => path === 'status' || (path === 'rpc' && !isAction(name) && !['findTa', 'findCourse'].includes(name));
  async function serve(path, body, sid, ip, secure) {
    const ask = askOf(path, body, sid, ip), known = new Map(), name = String(body.name);
    const go = s => { const done = route(s, path, body, sid, ip, secure, known); return { ...done, text: JSON.stringify(done.body) }; };
    for (;;) {
      try {
        if (!looks(path, name)) return await change(ask, go);
        let stands = true;
        const log = name === 'gradebook' && ask.course ? await store.history(ask.course) : null;
        const out = await store.read(ask, s => { stands = !clock || alarmStands(s) || nextWake(s, now()) === null; return go(log ? { ...s, courses: s.courses.map(c => c.id === ask.course ? { ...c, log } : c) } : s); });
        return stands ? out : { ...out, after: (await change({}, () => ({}))).after };   // the alarm was lost: any visit sets it again
      } catch (e) {
        if (!(e instanceof Slow)) throw e;
        known.set(e.key, await e.work());
      }
    }
  }

  async function handle(req, res) {
    const send = (status, body, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...SECURITY, ...headers }); res.end(typeof body === 'string' ? body : JSON.stringify(body)); };
    try {
      const url = new URL(req.url, 'http://x');
      const path = url.searchParams.get('p') ?? url.pathname.replace(/^\/api\//, ''); // ?p= is set by the Vercel rewrite
      const sid = /(?:^|; )sid=([a-f0-9]+)/.exec(req.headers.cookie || '')?.[1];
      if (req.method === 'GET' && path.startsWith('pic-')) return await picture(/^pic-([a-f0-9]{32})$/.exec(path)?.[1], sid, res);
      // JSON-only POSTs plus SameSite=Strict cookies block cross-site requests.
      if (req.method !== 'POST' || !String(req.headers['content-type']).startsWith('application/json')) return send(405, { error: 'bad_input' });
      let body = req.body;
      if (body === undefined) { let raw = ''; for await (const chunk of req) { raw += chunk; if (raw.length > 600_000) return send(413, { error: 'bad_input' }); } body = JSON.parse(raw || '{}'); }
      body = body && typeof body === 'object' ? body : {};
      const hosted = !!process.env.VERCEL;
      const ip = hosted ? String(req.headers['x-forwarded-for']).split(',')[0] : req.socket.remoteAddress;
      let out = await serve(path, body, sid, ip, hosted);
      // Calls to outside services happen after the data is saved.
      if (out.after) { const then = await out.after(); if (then.status) out = { ...out, ...then, text: JSON.stringify(then.body) }; }
      send(out.status, out.text, out.cookie ? { 'set-cookie': out.cookie } : {});
    } catch (e) {
      if (e instanceof AppError) return send(['forbidden', 'pending', 'stopped'].includes(e.code) ? 403 : 400, { error: e.code });
      console.error(e.message); send(500, { error: 'server' });
    }
  }
  return Object.assign(handle, { tick });
}

export function createApp({ root = join(here, 'public'), ...options }) {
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
  const port = Number(process.env.PORT) || 3000, host = process.env.HOST || '127.0.0.1', site = `http://${host}:${port}`;
  const store = fileStore(join(here, 'data', 'site.json'));
  if (await store.read({}, s => !s.admin)) console.log(`admin: ${await adminLink(store, site)}`);   // on your own machine, the first thing to open
  createApp({ store, site, ...(process.env.SITE_DIR ? { root: join(here, process.env.SITE_DIR) } : {}) }).listen(port, host, () => console.log(site));
}
