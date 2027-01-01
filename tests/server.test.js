import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { createServer } from 'node:http';
import { createECDH, randomBytes } from 'node:crypto';
import webpush from 'web-push';
import { createApp, fileStore, pgStore, pushTarget, pushOptions, fromEnv } from '../server.js';

const pglite = () => { const db = new PGlite(); let q = Promise.resolve(); return pgStore(async () => { let release; const prev = q; q = new Promise(r => release = r); await prev; return { query: (s, p) => db.query(s, p), release }; }); };
const password = () => 'pw-' + Math.random().toString(36).slice(2);
const BOSS = { email: 'boss@eru.test', password: password() };

async function start(t, options) {
  const server = createApp({ admin: BOSS, ...options }); await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = async (path, body = {}, cookie = '', type = 'application/json') => {
    const r = await fetch(`${base}/api/${path}`, { method: 'POST', headers: { 'content-type': type, cookie }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json(), cookie: r.headers.get('set-cookie')?.split(';')[0], raw: r.headers.get('set-cookie') };
  };
  const rpc = (cookie, name, args) => post('rpc', { name, args }, cookie);
  // Signs someone up, and has the admin let them in.
  let n = 0;
  const join = async who => {
    const made = await post('signup', { name: 'Ahmed Samy', password: password(), [who.role === 'ta' ? 'staffId' : 'studentId']: String(700001 + n++), ...who });
    await rpc((await post('login', BOSS)).cookie, 'decide', { ids: [(await rpc(made.cookie, 'me')).body.result.id], approve: true });
    await rpc(made.cookie, 'begin');
    return made;
  };
  return { base, post, rpc, join };
}

// Stands in for the Apps Script.
function fakeBridge() {
  const calls = [];
  return { calls, key: 'bridge-key', broken: false, async call(payload) {
    calls.push(payload);
    if (this.broken) throw new Error('down');
    return payload.action === 'sync' ? { url: 'https://docs.google.com/spreadsheets/d/' + payload.course, failed: [] } : { ok: true };
  } };
}

for (const [label, make] of [['file', () => fileStore(null)], ['postgres', pglite]]) test(`${label}: accounts, permissions and sessions`, async t => {
  const { base, post, rpc } = await start(t, { store: make() });
  assert.deepEqual((await post('status')).body, { mail: false, closed: false });
  const taPw = password(), stPw = password();
  const ta = { role: 'ta', name: 'Ahmed Samy', staffId: '700001', email: 'ta@eru.test', password: taPw };
  assert.equal((await post('signup', { ...ta, staffId: '' })).body.error, 'bad_id');
  assert.equal((await post('signup', { ...ta, name: 'Ahmed' })).body.error, 'full_name');
  assert.equal((await post('signup', { ...ta, password: 'short' })).body.error, 'weak');
  const made = await post('signup', { ...ta, figure: 'scarf' });
  assert.match(made.raw, /HttpOnly; SameSite=Strict/);
  assert.equal((await post('signup', { ...ta, email: 'TA@eru.test' })).body.error, 'email_taken');
  const stu = await post('signup', { role: 'student', name: 'Mariam Fathy', studentId: '900001', email: 'm@eru.test', password: stPw });
  assert.equal(stu.status, 200);

  // Nothing opens until the admin, who signs in on the same page, has said yes.
  assert.deepEqual([(await rpc(made.cookie, 'createCourse', { name: 'DS' })).body, (await post('push-key', {}, made.cookie)).body.error, (await post('sync', { course: 'c1' }, made.cookie)).body.error], [{ error: 'pending' }, 'pending', 'pending']);
  assert.equal((await rpc(made.cookie, 'accounts')).body.error, 'pending');
  assert.equal((await post('login', { ...BOSS, password: 'wrong-pass' })).status, 401);
  const boss = await post('login', { email: ' BOSS@eru.test', password: BOSS.password });
  assert.match(boss.raw, /HttpOnly; SameSite=Strict/);
  assert.deepEqual([(await rpc(boss.cookie, 'me')).body.result.role, (await rpc(boss.cookie, 'courses')).body.error], ['admin', 'forbidden']);
  const asks = (await rpc(boss.cookie, 'accounts')).body.result;
  assert.deepEqual(asks.map(a => [a.role, a.name, a.number]), [['ta', 'Ahmed Samy', '700001'], ['student', 'Mariam Fathy', '900001']]);
  assert.equal(JSON.stringify(asks).includes('hash'), false);
  assert.deepEqual((await rpc(boss.cookie, 'decide', { ids: asks.map(a => a.id), approve: true })).body.result, { left: [] });
  assert.equal((await rpc(made.cookie, 'me')).body.result.state, 'new');
  await rpc(made.cookie, 'begin');
  assert.equal((await rpc(made.cookie, 'me')).body.result.state, '');

  const course = (await rpc(made.cookie, 'createCourse', { name: 'DS' })).body.result.id;
  await rpc(made.cookie, 'addStudents', { course, text: '900001 Mariam Fathy' });
  assert.deepEqual((await rpc(stu.cookie, 'course', { course })).body.result.items, []); // on the list by ID, so it opens
  assert.equal((await rpc(stu.cookie, 'createCourse', { name: 'x' })).status, 403);
  assert.equal((await rpc(stu.cookie, 'attend', { course, week: 1, student: '900001' })).status, 403);
  assert.equal((await rpc(stu.cookie, 'constructor')).status, 400);
  assert.equal((await rpc('', 'me')).status, 401);
  assert.equal((await rpc(made.cookie, 'me')).body.result.figure, 'scarf');
  assert.equal((await post('rpc', { name: 'me' }, made.cookie, 'text/plain')).status, 405);
  assert.deepEqual((await post('sync', { course }, made.cookie)).body.result, { off: true });
  assert.equal((await post('sync', { course }, stu.cookie)).status, 403);
  assert.equal((await post('forgot', { email: 'ta@eru.test' })).body.error, 'no_mail');
  assert.equal((await post('tick', { key: 'anything' })).status, 403);

  assert.equal((await post('login', { email: ' TA@eru.test ', password: taPw })).status, 200);
  for (let i = 0; i < 5; i++) assert.equal((await post('login', { email: 'm@eru.test', password: 'wrong-pass' })).status, 401);
  assert.equal((await post('login', { email: 'm@eru.test', password: stPw })).status, 429);
  for (const p of ['/..%2fserver.js', '/%2e%2e/package.json']) assert.equal((await fetch(base + p)).status, 404, p);
  const page = await fetch(base + '/');
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal((await fetch(base + '/sw.js')).status, 200);

  await post('logout', {}, stu.cookie);
  assert.equal((await rpc(stu.cookie, 'me')).status, 401);
});

test('the pages and the opening are served with their types', async t => {
  const { base } = await start(t, { store: fileStore(null) });
  for (const [path, type] of [['/', 'text/html'], ['/theme.js', 'text/javascript'], ['/brand.js', 'text/javascript'], ['/intro.js', 'text/javascript'], ['/scene.js', 'text/javascript'], ['/quote.js', 'text/javascript'], ['/quotes.json', 'application/json'], ['/icon-192.png', 'image/png'], ['/fonts/reddit-sans-latin-wght-normal.woff2', 'font/woff2'], ['/licenses/mingcute.txt', 'text/plain'], ['/badge.png', 'image/png'], ['/manifest.webmanifest', 'application/manifest+json']]) {
    const r = await fetch(base + path);
    assert.equal(r.status, 200, path);
    assert.ok(r.headers.get('content-type').startsWith(type), path);
    assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
  }
  const page = await (await fetch(base + '/')).text();
  assert.ok(page.includes('<title>Egyptian Russian University</title>'));
  assert.ok(!page.includes('ERU ONE'));
});

test('nobody can sign up while there is no admin to let them in', async t => {
  assert.equal(fromEnv({}).admin, null);
  assert.equal(fromEnv({ ADMIN_EMAIL: 'a@eru.test' }).admin, null);
  assert.deepEqual(fromEnv({ ADMIN_EMAIL: 'a@eru.test', ADMIN_PASSWORD: 'long enough' }).admin, { email: 'a@eru.test', password: 'long enough' });
  for (const admin of [null, { email: 'a@eru.test', password: 'short' }, { email: '', password: 'long enough' }]) {
    const { post } = await start(t, { store: fileStore(null), admin });
    assert.equal((await post('status')).body.closed, true);
    for (const role of ['ta', 'student']) assert.equal((await post('signup', { role, name: 'X Y', staffId: '700001', studentId: '900001', email: 's@eru.test', password: password() })).body.error, 'closed');
    if (admin) assert.equal((await post('login', admin)).status, 401);
  }
});

test('the admin is whoever knows the password set for the site, and a new password ends the old sessions', async t => {
  const store = fileStore(null), before = await start(t, { store });
  const old = await before.post('login', BOSS), other = await before.post('login', BOSS);
  assert.deepEqual([(await before.rpc(old.cookie, 'accounts')).status, (await before.rpc(other.cookie, 'accounts')).status], [200, 200]);
  const NEXT = { email: 'boss@eru.test', password: password() }, after = await start(t, { store, admin: NEXT });
  assert.equal((await after.rpc(old.cookie, 'accounts')).status, 401);
  assert.equal((await after.post('login', BOSS)).status, 401);
  const now = await after.post('login', NEXT);
  assert.equal((await after.rpc(now.cookie, 'accounts')).status, 200);
  assert.equal((await after.rpc(old.cookie, 'accounts')).status, 401); // and it stays over
  assert.equal((await (await start(t, { store, admin: null })).rpc(now.cookie, 'accounts')).status, 401);

  // An account with the admin's address is an account like any other, and its password cannot be used to become the admin.
  const own = { email: NEXT.email, password: password() }, made = await after.post('signup', { role: 'ta', name: 'The Boss', staffId: '700001', ...own });
  assert.equal((await after.rpc(made.cookie, 'accounts')).body.error, 'pending');
  assert.equal((await after.rpc((await after.post('login', own)).cookie, 'me')).body.result.role, 'ta');
  assert.equal((await after.rpc((await after.post('login', NEXT)).cookie, 'me')).body.result.role, 'admin');
  for (const email of ['', 'admin']) for (const pw of ['', NEXT.password]) assert.equal((await after.post('login', { email, password: pw })).status, 401);
});

test('guessing the admin password is slowed down like any other', async t => {
  const { post } = await start(t, { store: fileStore(null) });
  for (let i = 0; i < 5; i++) assert.equal((await post('login', { ...BOSS, password: 'guess-' + i })).status, 401);
  assert.equal((await post('login', BOSS)).status, 429);
});

test('a refused account can be corrected at once, and is forgotten after a month', async t => {
  let now = Date.UTC(2026, 11, 31, 8, 0);
  const { post, rpc } = await start(t, { store: fileStore(null), now: () => now });
  const who = { role: 'student', name: 'Mariam Adel', studentId: '900001', email: 'm@eru.test', password: password() }, first = await post('signup', who), boss = await post('login', BOSS);
  const refuse = async () => rpc(boss.cookie, 'decide', { ids: (await rpc(boss.cookie, 'accounts')).body.result.map(a => a.id), approve: false });
  await refuse();
  assert.equal((await rpc(first.cookie, 'me')).body.result.state, 'refused');
  assert.equal((await post('login', who)).status, 200); // the answer is there to be read
  const again = await post('signup', { ...who, studentId: '900002' });
  assert.equal(again.status, 200);
  assert.equal((await rpc(first.cookie, 'me')).status, 401);
  await refuse();
  now += 29 * 864e5;
  assert.equal((await post('login', who)).status, 200);
  now += 2 * 864e5;
  await post('login', BOSS);
  assert.equal((await post('login', who)).status, 401);
});

test('course sheets follow changes, and a failure is reported and caught up later', async t => {
  const bridge = fakeBridge(), { post, rpc, join } = await start(t, { store: fileStore(null), bridge });
  const ta = await join({ role: 'ta', email: 'ta@eru.test' });
  const course = (await rpc(ta.cookie, 'createCourse', { name: 'DS' })).body.result.id;
  assert.deepEqual((await post('sync', { course }, ta.cookie)).body.result, {});
  assert.equal(bridge.calls.length, 0); // nothing to write yet
  await rpc(ta.cookie, 'addStudents', { course, text: '900001 Mariam' });
  const first = await post('sync', { course }, ta.cookie);
  assert.equal(first.body.result.url, 'https://docs.google.com/spreadsheets/d/' + course);
  assert.deepEqual(bridge.calls[0].editors, ['ta@eru.test']);
  assert.equal((await rpc(ta.cookie, 'course', { course })).body.result.synced, true);
  await post('sync', { course }, ta.cookie);
  assert.equal(bridge.calls.length, 1); // unchanged, so not written again

  bridge.broken = true;
  await rpc(ta.cookie, 'attend', { course, week: 1, student: '900001' });
  const failed = await post('sync', { course }, ta.cookie);
  assert.equal(failed.status, 502);
  assert.equal(failed.body.error, 'sheet_failed');
  assert.equal((await rpc(ta.cookie, 'course', { course })).body.result.synced, false);
  bridge.broken = false;
  assert.equal((await post('tick', { key: 'wrong' })).status, 403);
  assert.equal((await post('tick', { key: 'bridge-key' })).body.synced, 1);
  assert.equal((await rpc(ta.cookie, 'course', { course })).body.result.synced, true);
  const marks = bridge.calls.at(-1).tabs[0].rows;
  assert.deepEqual([marks[12][1].v, marks[12][3].v], ['900001', 1]); // the first student attended week 1
});

test('a forgotten password is reset with a mailed code, inside the site', async t => {
  const bridge = fakeBridge(), { post, rpc } = await start(t, { store: fileStore(null), bridge });
  const old = password(), fresh = password();
  const me = await post('signup', { role: 'ta', name: 'Ahmed Samy', staffId: '700001', email: 'ta@eru.test', password: old });
  assert.deepEqual((await post('forgot', { email: 'nobody@eru.test' })).body, { ok: true });
  assert.equal(bridge.calls.length, 0);
  assert.deepEqual((await post('forgot', { email: 'ta@eru.test' })).body, { ok: true });
  const mail = bridge.calls[0];
  assert.equal(mail.to, 'ta@eru.test');
  const code = mail.text.match(/\d{6}/)[0];
  assert.equal((await post('reset', { email: 'ta@eru.test', code: code === '000000' ? '111111' : '000000', password: fresh })).body.error, 'bad_code');
  assert.equal((await post('reset', { email: 'ta@eru.test', code, password: 'short' })).body.error, 'weak');
  const back = await post('reset', { email: 'ta@eru.test', code, password: fresh });
  assert.equal(back.status, 200);
  assert.equal((await rpc(me.cookie, 'me')).status, 401); // other sessions are signed out
  assert.equal((await rpc(back.cookie, 'me')).status, 200);
  assert.equal((await post('login', { email: 'ta@eru.test', password: old })).status, 401);
  assert.equal((await post('login', { email: 'ta@eru.test', password: fresh })).status, 200);
  assert.equal((await post('reset', { email: 'ta@eru.test', code, password: fresh })).body.error, 'bad_code'); // used once
});

test('timetable reminders are pushed to the phone, and dead phones are forgotten', async t => {
  const sent = [], bridge = fakeBridge();
  let now = Date.UTC(2026, 11, 31, 8, 20); // Thursday 10:20 in Cairo
  const push = vapid => async (sub, payload) => {
    if (sub.endpoint.includes('dead')) throw Object.assign(new Error('gone'), { statusCode: 410 });
    sent.push({ key: vapid.publicKey, endpoint: sub.endpoint, note: JSON.parse(payload) });
  };
  const { post, rpc, join } = await start(t, { store: fileStore(null), bridge, push, now: () => now });
  const ta = await join({ role: 'ta', email: 'ta@eru.test', lang: 'en' });
  const key = (await post('push-key', {}, ta.cookie)).body.result;
  assert.ok(key.length > 60);
  assert.equal((await post('push-key', {}, ta.cookie)).body.result, key); // made once
  const sub = name => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${name}`, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } });
  assert.equal((await post('push', { sub: sub('phone') }, ta.cookie)).status, 200);
  await post('push', { sub: sub('dead') }, ta.cookie);
  assert.equal((await post('push', { sub: { endpoint: 'https://evil.example/x', keys: sub('a').keys } }, ta.cookie)).status, 400);
  await rpc(ta.cookie, 'saveSlot', { day: 4, period: 'p2', kind: 'office' });
  assert.equal((await post('tick', { key: 'bridge-key' })).body.sent, 1);
  assert.deepEqual(sent[0].note, { title: 'Office hours in 10 minutes', body: '10:30 am', tag: 'eru-10:30' });
  assert.equal(sent[0].key, key);
  assert.equal((await post('tick', { key: 'bridge-key' })).body.sent, 0); // once only
  now += 7 * 864e5;
  assert.equal((await post('tick', { key: 'bridge-key' })).body.sent, 1); // next week, only the living phone
  assert.equal(sent.length, 2);
  await rpc(ta.cookie, 'setPrefs', { notify: false });
  now += 7 * 864e5;
  assert.equal((await post('tick', { key: 'bridge-key' })).body.sent, 0);
});

test('the clock sleeps until the next reminder, and an edit that needs it sooner wakes it', async t => {
  const bridge = fakeBridge(), MIN = 60_000;
  let now = Date.UTC(2026, 11, 31, 6, 0); // Thursday 8:00 in Cairo
  const { post, rpc, join } = await start(t, { store: fileStore(null), bridge, push: () => async () => {}, now: () => now });
  const tick = async () => (await post('tick', { key: 'bridge-key' })).body.next, at = (h, m) => Date.UTC(2026, 11, 31, h - 2, m);
  const ta = await join({ role: 'ta', email: 'ta@eru.test' });
  await post('push-key', {}, ta.cookie);
  await post('push', { sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/phone', keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } } }, ta.cookie);
  assert.equal(await tick(), at(9, 0)); // nothing planned: once an hour
  await rpc(ta.cookie, 'saveSlot', { day: 4, period: 'p4', kind: 'office' }); // 12:30, the hourly visit is soon enough
  assert.equal(bridge.calls.length, 0);
  await rpc(ta.cookie, 'saveSlot', { day: 4, period: 'p1', kind: 'office' }); // 9:00
  assert.deepEqual(bridge.calls, [{ action: 'wake', at: at(8, 50) }]);
  await rpc(ta.cookie, 'saveSlot', { day: 4, period: 'p1', kind: 'quality' });
  assert.equal(bridge.calls.length, 1); // already coming in time
  now = at(8, 53);
  assert.equal(await tick(), at(9, 53)); // rung, and the next one is hours away
  now = at(12, 0);
  assert.equal(await tick(), at(12, 20));
  // A sheet that could not be written is tried again in ten minutes, not at once and not in an hour.
  bridge.broken = true; now = at(15, 0);
  const course = (await rpc(ta.cookie, 'createCourse', { name: 'DS' })).body.result.id;
  await rpc(ta.cookie, 'addStudents', { course, text: '900001 Mariam' });
  assert.equal(await tick(), now + 10 * MIN);
});

test('a phone can be tried: only your own, not without end, and urgently', async t => {
  const sent = [];
  let gone = false;
  const push = () => async (sub, payload, ttl) => { if (gone) throw Object.assign(new Error('gone'), { statusCode: 410 }); sent.push([sub.endpoint, JSON.parse(payload).title, ttl]); };
  const { post, join } = await start(t, { store: fileStore(null), push, testWait: 0 });
  const sub = name => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${name}`, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } });
  const people = [];
  for (const name of ['mine', 'theirs']) {
    const who = await join({ role: 'student', email: name + '@eru.test', lang: 'en' });
    await post('push-key', {}, who.cookie);
    await post('push', { sub: sub(name) }, who.cookie);
    people.push(who.cookie);
  }
  assert.equal((await post('push-test', { endpoint: sub('mine').endpoint })).status, 401);
  assert.equal((await post('push-test', { endpoint: sub('theirs').endpoint }, people[0])).body.error, 'push_failed');
  assert.equal((await post('push-test', { endpoint: sub('mine').endpoint }, people[0])).status, 200);
  assert.deepEqual(sent, [[sub('mine').endpoint, 'Notifications work on this phone', 60]]);
  for (let i = 0; i < 9; i++) await post('push-test', { endpoint: sub('mine').endpoint }, people[0]);
  assert.equal((await post('push-test', { endpoint: sub('mine').endpoint }, people[0])).status, 429);
  gone = true;
  assert.equal((await post('push-test', { endpoint: sub('theirs').endpoint }, people[1])).status, 502);
  assert.equal((await post('push-test', { endpoint: sub('theirs').endpoint }, people[1])).status, 400); // a phone that is gone is forgotten

  // What really goes to the push service.
  const phone = createECDH('prime256v1'); phone.generateKeys();
  const request = webpush.generateRequestDetails({ endpoint: sub('mine').endpoint, keys: { p256dh: phone.getPublicKey('base64url'), auth: randomBytes(16).toString('base64url') } }, 'x', pushOptions(webpush.generateVAPIDKeys(), 'https://eru-campus.vercel.app', 900));
  assert.equal(request.headers.Urgency, 'high');
  assert.equal(request.headers.TTL, 900);
});

test('until the database is connected, the hosted site says it is being set up', async t => {
  assert.equal(process.env.DATABASE_URL, undefined);
  const server = createServer((await import('../api/index.js')).default);
  await new Promise(r => server.listen(0, '127.0.0.1', r)); t.after(() => server.close());
  const r = await fetch(`http://127.0.0.1:${server.address().port}/api?p=login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.deepEqual([r.status, await r.json()], [400, { error: 'setup' }]);
});

test('only the push services of browsers are accepted', () => {
  const keys = { p256dh: 'x'.repeat(80), auth: 'y'.repeat(20) };
  for (const ok of ['https://fcm.googleapis.com/fcm/send/1', 'https://updates.push.services.mozilla.com/wpush/v2/1', 'https://web.push.apple.com/1', 'https://wns2-par02p.notify.windows.com/w/?token=1']) assert.ok(pushTarget({ endpoint: ok, keys }), ok);
  for (const bad of ['http://fcm.googleapis.com/x', 'https://fcm.googleapis.com:8443/x', 'https://fcm.googleapis.com.evil.test/x', 'https://127.0.0.1/x', 'https://metadata.google.internal/x', 'nonsense']) assert.equal(pushTarget({ endpoint: bad, keys }), null, bad);
});

test('an invitation rings the colleague once, and neither codes nor staff IDs can be guessed at speed', async t => {
  const sent = [];
  const push = () => async (sub, payload) => { sent.push([sub.endpoint, JSON.parse(payload)]); };
  const { post, rpc, join } = await start(t, { store: fileStore(null), push });
  const ta = await join({ role: 'ta', email: 'ta@eru.test' }), mona = await join({ role: 'ta', name: 'Mona Adel', email: 'mona@eru.test', lang: 'en' });
  for (const [who, phone] of [[ta, 'mine'], [mona, 'hers']]) {
    await post('push-key', {}, who.cookie);
    await post('push', { sub: { endpoint: `https://fcm.googleapis.com/fcm/send/${phone}`, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } } }, who.cookie);
  }
  const course = (await rpc(ta.cookie, 'createCourse', { name: 'DS' })).body.result.id;
  assert.equal((await rpc(ta.cookie, 'findTa', { number: '700002' })).body.result.name, 'Mona Adel');
  for (let i = 0; i < 2; i++) assert.equal((await rpc(ta.cookie, 'inviteTa', { course, number: '700002' })).status, 200);
  assert.deepEqual(sent, [['https://fcm.googleapis.com/fcm/send/hers', { title: 'Ahmed Samy adds you to DS', body: 'Open Courses to accept', tag: `eru-invite-${course}` }]]);
  assert.equal((await rpc(mona.cookie, 'answerInvite', { course, accept: true })).body.result.id, course);

  for (let i = 0; i < 4; i++) assert.equal((await rpc(ta.cookie, 'findTa', { number: '799999' })).body.error, 'no_ta');
  for (let i = 0; i < 4; i++) assert.equal((await rpc(ta.cookie, 'joinCourse', { code: 'ZZZZZZZ' })).body.error, 'bad_code');
  for (const [name, args] of [['findTa', { number: '700002' }], ['inviteTa', { course, number: '700002' }], ['joinCourse', { code: 'x' }]]) assert.equal((await rpc(ta.cookie, name, args)).status, 429, name);
  assert.equal((await rpc(mona.cookie, 'findTa', { number: '700001' })).status, 200); // hers are counted apart
});

for (const [label, make] of [['file', () => fileStore(null)], ['postgres', pglite]]) test(`${label}: an account is deleted by its owner only, with the password, and its ID is free again`, async t => {
  const { post, rpc, join } = await start(t, { store: make() }), pw = password();
  const ta = await join({ role: 'ta', email: 'ta@eru.test' }), stu = await join({ role: 'student', name: 'Mariam Adel', studentId: '900001', email: 'm@eru.test', password: pw });
  const course = (await rpc(ta.cookie, 'createCourse', { name: 'DS' })).body.result.id;
  await rpc(ta.cookie, 'addStudents', { course, text: '900001 Mariam Adel' });
  await rpc(ta.cookie, 'saveItem', { course, name: 'Quiz 1', max: 10 });
  const item = (await rpc(ta.cookie, 'course', { course })).body.result.items[0].id;
  await rpc(ta.cookie, 'score', { course, item, student: '900001', score: 8 });

  assert.equal((await post('erase', { password: pw })).status, 401);
  assert.equal((await post('erase', { password: BOSS.password }, (await post('login', BOSS)).cookie)).status, 403);
  assert.deepEqual([(await post('erase', {}, stu.cookie)).body.error, (await post('erase', { password: 'wrong-pass' }, stu.cookie)).body.error], ['wrong_password', 'wrong_password']);
  const elsewhere = await post('login', { email: 'm@eru.test', password: pw });
  const done = await post('erase', { password: pw }, stu.cookie);
  assert.equal(done.status, 200);
  assert.match(done.raw, /Max-Age=0/);
  for (const { cookie } of [stu, elsewhere]) assert.equal((await rpc(cookie, 'me')).status, 401);
  assert.equal((await post('login', { email: 'm@eru.test', password: pw })).status, 401);
  assert.equal((await rpc(ta.cookie, 'course', { course })).body.result.students[0].scores[item], 8);
  const again = await join({ role: 'student', name: 'Mariam Adel', studentId: '900001', email: 'm@eru.test' });
  assert.equal((await rpc(again.cookie, 'course', { course })).body.result.items[0].score, 8);
  for (let i = 0; i < 5; i++) assert.equal((await post('erase', { password: 'wrong-pass' }, ta.cookie)).status, 400);
  assert.equal((await post('erase', { password: 'wrong-pass' }, ta.cookie)).status, 429);
});
