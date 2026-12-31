import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { createApp, fileStore, pgStore, pushTarget, fromEnv } from '../server.js';

const pglite = () => { const db = new PGlite(); let q = Promise.resolve(); return pgStore(async () => { let release; const prev = q; q = new Promise(r => release = r); await prev; return { query: (s, p) => db.query(s, p), release }; }); };
const password = () => 'pw-' + Math.random().toString(36).slice(2);

async function start(t, options) {
  const server = createApp(options); await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = async (path, body = {}, cookie = '', type = 'application/json') => {
    const r = await fetch(`${base}/api/${path}`, { method: 'POST', headers: { 'content-type': type, cookie }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json(), cookie: r.headers.get('set-cookie')?.split(';')[0], raw: r.headers.get('set-cookie') };
  };
  const rpc = (cookie, name, args) => post('rpc', { name, args }, cookie);
  return { base, post, rpc };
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
  const { base, post, rpc } = await start(t, { store: make(), taCode: 'only-tas' });
  assert.deepEqual((await post('status')).body, { mail: false, taCode: true, taClosed: false });
  const taPw = password(), stPw = password();
  const ta = { role: 'ta', name: 'Ahmed', email: 'ta@eru.test', password: taPw };
  assert.equal((await post('signup', ta)).body.error, 'bad_ta_code');
  assert.equal((await post('signup', { ...ta, taCode: 'only-tas', password: 'short' })).body.error, 'weak');
  const made = await post('signup', { ...ta, taCode: 'only-tas', figure: 'scarf' });
  assert.match(made.raw, /HttpOnly; SameSite=Strict/);
  assert.equal((await post('signup', { ...ta, taCode: 'only-tas', email: 'TA@eru.test' })).body.error, 'email_taken');
  const stu = await post('signup', { role: 'student', name: 'Mariam', studentId: '900001', email: 'm@eru.test', password: stPw });
  assert.equal(stu.status, 200);

  const course = (await rpc(made.cookie, 'createCourse', { name: 'DS' })).body.result.id;
  await rpc(made.cookie, 'addStudents', { course, text: '900001 Mariam' });
  assert.equal((await rpc(stu.cookie, 'course', { course })).body.result.confirmed, false);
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
  for (const [path, type] of [['/', 'text/html'], ['/theme.js', 'text/javascript'], ['/brand.js', 'text/javascript'], ['/intro.js', 'text/javascript'], ['/scene.js', 'text/javascript'], ['/icon-192.png', 'image/png'], ['/manifest.webmanifest', 'application/manifest+json']]) {
    const r = await fetch(base + path);
    assert.equal(r.status, 200, path);
    assert.ok(r.headers.get('content-type').startsWith(type), path);
    assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
  }
  const page = await (await fetch(base + '/')).text();
  assert.ok(page.includes('<title>Egyptian Russian University</title>'));
  assert.ok(!page.includes('ERU ONE'));
});

test('on the hosted site assistant accounts stay closed until a code is set', async t => {
  assert.equal(fromEnv({ VERCEL: '1' }).openTa, false);
  assert.equal(fromEnv({}).openTa, true);
  const { post } = await start(t, { store: fileStore(null), openTa: false });
  assert.equal((await post('status')).body.taClosed, true);
  assert.equal((await post('signup', { role: 'ta', name: 'x', email: 'x@eru.test', password: password() })).body.error, 'ta_closed');
  assert.equal((await post('signup', { role: 'student', name: 'x', studentId: '900001', email: 's@eru.test', password: password() })).status, 200);
});

test('course sheets follow changes, and a failure is reported and caught up later', async t => {
  const bridge = fakeBridge(), { post, rpc } = await start(t, { store: fileStore(null), bridge });
  const ta = await post('signup', { role: 'ta', name: 'Ahmed', email: 'ta@eru.test', password: password() });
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
  assert.deepEqual([marks[13][1].v, marks[13][3].v], ['900001', 1]); // the first student attended week 1
});

test('a forgotten password is reset with a mailed code, inside the site', async t => {
  const bridge = fakeBridge(), { post, rpc } = await start(t, { store: fileStore(null), bridge });
  const old = password(), fresh = password();
  const me = await post('signup', { role: 'ta', name: 'Ahmed', email: 'ta@eru.test', password: old });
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
  const { post, rpc } = await start(t, { store: fileStore(null), bridge, push, now: () => now });
  const ta = await post('signup', { role: 'ta', name: 'Ahmed', email: 'ta@eru.test', password: password(), lang: 'en' });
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

test('only the push services of browsers are accepted', () => {
  const keys = { p256dh: 'x'.repeat(80), auth: 'y'.repeat(20) };
  for (const ok of ['https://fcm.googleapis.com/fcm/send/1', 'https://updates.push.services.mozilla.com/wpush/v2/1', 'https://web.push.apple.com/1', 'https://wns2-par02p.notify.windows.com/w/?token=1']) assert.ok(pushTarget({ endpoint: ok, keys }), ok);
  for (const bad of ['http://fcm.googleapis.com/x', 'https://fcm.googleapis.com:8443/x', 'https://fcm.googleapis.com.evil.test/x', 'https://127.0.0.1/x', 'https://metadata.google.internal/x', 'nonsense']) assert.equal(pushTarget({ endpoint: bad, keys }), null, bad);
});

test('a join request rings the assistant once, and course codes cannot be guessed at speed', async t => {
  const sent = [];
  const push = () => async (sub, payload) => { sent.push(JSON.parse(payload)); };
  const { post, rpc } = await start(t, { store: fileStore(null), push });
  const ta = await post('signup', { role: 'ta', name: 'Ahmed', email: 'ta@eru.test', password: password(), lang: 'en' });
  await post('push-key', {}, ta.cookie);
  await post('push', { sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/phone', keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } } }, ta.cookie);
  const course = (await rpc(ta.cookie, 'createCourse', { name: 'DS' })).body.result.id;
  const code = (await rpc(ta.cookie, 'course', { course })).body.result.studentCode;
  const stu = await post('signup', { role: 'student', name: 'Late One', studentId: '900000', email: 'late@eru.test', password: password() });
  assert.equal((await rpc(stu.cookie, 'requestJoin', { code })).body.result.listed, false);
  assert.equal((await rpc(stu.cookie, 'requestJoin', { code })).status, 200);
  assert.deepEqual(sent, [{ title: 'Join request: Late One', body: '900000 · DS', tag: 'eru-join-900000' }]);
  assert.equal((await rpc(ta.cookie, 'course', { course })).body.result.requests.length, 1);
  for (let i = 0; i < 8; i++) assert.equal((await rpc(stu.cookie, 'requestJoin', { code: 'ZZZZZZ' })).body.error, 'bad_code');
  assert.equal((await rpc(stu.cookie, 'requestJoin', { code })).status, 429);
});
