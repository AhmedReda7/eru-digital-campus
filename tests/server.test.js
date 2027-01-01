import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createECDH, randomBytes } from 'node:crypto';
import webpush from 'web-push';
import { createApp, adminLink, cleanJpeg, pushTarget, pushOptions } from '../server.js';
import { fileStore } from '../store.js';
import { pglite } from './pg.js';

const memory = () => fileStore(null, { strict: true });
const password = () => 'pw-' + Math.random().toString(36).slice(2);
const BOSS = { email: 'boss@eru.test', password: password() };

// boss: who opens the admin's link, unless the site has an admin already. gate: whether new accounts wait for a yes. students: whether they can sign up, as they will one day.
async function start(t, { boss = BOSS, gate = true, students = true, ...options }) {
  const server = createApp({ students, ...options }), { tick } = server; await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = async (path, body = {}, cookie = '', type = 'application/json') => {
    const r = await fetch(`${base}/api/${path}`, { method: 'POST', headers: { 'content-type': type, cookie }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json(), cookie: r.headers.get('set-cookie')?.split(';')[0], raw: r.headers.get('set-cookie') };
  };
  const rpc = (cookie, name, args) => post('rpc', { name, args }, cookie);
  const claim = async who => post('claim', { token: (await adminLink(options.store, base, options.now?.())).split('/').at(-1), ...who });
  if (boss && !await options.store.read({}, s => s.admin)) { const made = await claim(boss); assert.equal(made.status, 200); if (gate) await rpc(made.cookie, 'setGate', { on: true }); }
  // Signs someone up, and has the admin let them in.
  let n = 0;
  const join = async who => {
    const made = await post('signup', { gender: 'male', first: 'أحمد', name: 'Ahmed Samy', password: password(), [who.role === 'ta' ? 'staffId' : 'studentId']: String(700001 + n++), ...who });
    await rpc((await post('login', BOSS)).cookie, 'decide', { ids: [(await rpc(made.cookie, 'me')).body.result.id], approve: true });
    await rpc(made.cookie, 'begin');
    return made;
  };
  return { base, post, rpc, join, claim, tick };
}

for (const [label, make] of [['memory', memory], ['postgres', pglite]]) test(`${label}: accounts, permissions and sessions`, async t => {
  const { base, post, rpc } = await start(t, { store: await make() });
  assert.deepEqual((await post('status')).body, { closed: false });
  const taPw = password(), stPw = password();
  const ta = { role: 'ta', gender: 'female', first: 'منى', name: 'Mona Samy', staffId: '700001', email: 'ta@eru.test', password: taPw };
  for (const [more, why] of [[{ gender: undefined }, 'gender'], [{ first: 'Mona' }, 'arabic']]) assert.equal((await post('signup', { ...ta, ...more })).body.error, why);
  assert.equal((await post('signup', { ...ta, staffId: '' })).body.error, 'bad_id');
  assert.equal((await post('signup', { ...ta, name: 'Mona' })).body.error, 'two_names');
  assert.equal((await post('signup', { ...ta, password: 'short' })).body.error, 'weak');
  const made = await post('signup', ta);
  assert.match(made.raw, /HttpOnly; SameSite=Strict/);
  assert.equal((await post('signup', { ...ta, email: 'TA@eru.test' })).body.error, 'email_taken');
  const stu = await post('signup', { role: 'student', gender: 'female', first: 'مريم', name: 'Mariam Fathy', studentId: '900001', email: 'm@eru.test', password: stPw });
  assert.equal(stu.status, 200);

  // Nothing opens until the admin, who signs in on the same page, has said yes.
  assert.deepEqual([(await rpc(made.cookie, 'createCourse', { name: 'DS', courseCode: 'CS201' })).body, (await post('push-key', {}, made.cookie)).body.error], [{ error: 'pending' }, 'pending']);
  assert.equal((await rpc(made.cookie, 'accounts')).body.error, 'pending');
  assert.equal((await post('login', { ...BOSS, password: 'wrong-pass' })).status, 401);
  const boss = await post('login', { email: ' BOSS@eru.test', password: BOSS.password });
  assert.match(boss.raw, /HttpOnly; SameSite=Strict/);
  assert.deepEqual([(await rpc(boss.cookie, 'me')).body.result.role, (await rpc(boss.cookie, 'courses')).body.error], ['admin', 'forbidden']);
  const asks = (await rpc(boss.cookie, 'accounts')).body.result;
  assert.deepEqual(asks.map(a => [a.role, a.name, a.number]), [['ta', 'Mona Samy', '700001'], ['student', 'Mariam Fathy', '900001']]);
  assert.equal(JSON.stringify(asks).includes('hash'), false);
  assert.deepEqual((await rpc(boss.cookie, 'decide', { ids: asks.map(a => a.id), approve: true })).body.result, { left: [] });
  assert.equal((await rpc(made.cookie, 'me')).body.result.state, 'new');
  await rpc(made.cookie, 'begin');
  assert.equal((await rpc(made.cookie, 'me')).body.result.state, '');

  const course = (await rpc(made.cookie, 'createCourse', { name: 'DS', courseCode: 'CS201' })).body.result.id;
  await rpc(made.cookie, 'addStudents', { course, text: '900001 Mariam Fathy' });
  assert.deepEqual((await rpc(stu.cookie, 'course', { course })).body.result.items, []); // on the list by ID, so it opens
  assert.equal((await rpc(stu.cookie, 'createCourse', { name: 'x' })).status, 403);
  assert.equal((await rpc(stu.cookie, 'attend', { course, week: 1, student: '900001' })).status, 403);
  assert.equal((await rpc(stu.cookie, 'constructor')).status, 400);
  assert.equal((await rpc('', 'me')).status, 401);
  assert.equal((await rpc(made.cookie, 'me')).body.result.figure, 'hair');
  assert.equal((await post('rpc', { name: 'me' }, made.cookie, 'text/plain')).status, 405);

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

// A JPEG's own headers around a few bytes that stand for the picture. `beside` is what a camera writes into it.
const part = (marker, body) => Buffer.concat([Buffer.from([0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 255]), body]);
const jpeg = ({ w = 320, h = 320, beside = '', size = 300 } = {}) => Buffer.concat([Buffer.from([0xff, 0xd8]), part(0xe0, Buffer.from([...Buffer.from('JFIF'), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0])), ...(beside ? [part(0xe1, Buffer.from(beside)), part(0xfe, Buffer.from(beside))] : []),
  part(0xc0, Buffer.from([8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 0x11, 0])), part(0xda, Buffer.from([1, 1, 0, 0, 63, 0])), Buffer.alloc(size, 7), Buffer.from([0xff, 0xd9])]);
const sent = bytes => `data:image/jpeg;base64,${bytes.toString('base64')}`;

test('a picture is kept small, and without what a camera writes beside it', () => {
  const plain = cleanJpeg(jpeg()), told = jpeg({ beside: 'Exif GPS 30.1, 31.7' });
  assert.ok(plain.equals(jpeg()) && told.includes('GPS') && cleanJpeg(told).equals(jpeg()));
  for (const bad of [Buffer.from('<svg onload=alert(1)>'.repeat(20)), jpeg({ w: 5000 }), jpeg({ h: 0 }), jpeg({ size: 140_000 }), jpeg().subarray(0, 40), Buffer.alloc(400, 0xff), Buffer.alloc(0)]) assert.equal(cleanJpeg(bad), null);
});

for (const [label, make] of [['memory', memory], ['postgres', pglite]]) test(`${label}: a picture is shown to those who may see it, and goes with its owner`, async t => {
  const store = await make(), { base, post, rpc, join } = await start(t, { store });
  const see = async (id, cookie = '') => { const r = await fetch(`${base}/api/pic-${id}`, { headers: { cookie } }); return r.status === 200 ? Buffer.from(await r.arrayBuffer()) : r.status; };
  const ta = (await join({ role: 'ta', email: 'ta@eru.test' })).cookie, pw = password(), stu = (await join({ role: 'student', email: 's@eru.test', password: pw })).cookie, stranger = (await join({ role: 'student', email: 'x@eru.test' })).cookie;
  const course = (await rpc(ta, 'createCourse', { name: 'DS', courseCode: 'CS201' })).body.result.id;
  const put = async (cookie, data, more) => (await post('picture', { data, ...more }, cookie)).body;
  const face = (await put(stu, sent(jpeg({ beside: 'GPS' })))).result, cover = (await put(ta, sent(jpeg({ w: 200 })), { course })).result;
  assert.match(face, /^[a-f0-9]{32}$/);
  assert.ok((await see(face, stu)).equals(jpeg()));
  assert.deepEqual([await see(face), await see(face, ta), await see(cover, stu), await see('0'.repeat(32), stu), await see('..%2F..%2Fstate-2', stu)], [404, 404, 404, 404, 404]);   // not on the list yet
  await rpc(ta, 'addStudents', { course, text: `${(await rpc(stu, 'me')).body.result.studentId} Mariam Adel` });
  assert.ok((await see(face, ta)).equals(jpeg()) && (await see(cover, stu)).equals(jpeg({ w: 200 })));
  assert.deepEqual([await see(face, stranger), await see(cover, stranger)], [404, 404]);
  const head = await fetch(`${base}/api/pic-${face}`, { headers: { cookie: stu } });
  assert.deepEqual(['content-type', 'cache-control', 'x-content-type-options', 'cross-origin-resource-policy'].map(k => head.headers.get(k)), ['image/jpeg', 'private, max-age=31536000, immutable', 'nosniff', 'same-origin']);

  // What is not a picture is refused, and so is changing what is not yours. The one that stood there stays.
  for (const bad of ['x', 'data:image/svg+xml;base64,PHN2Zz4=', sent(Buffer.from('hello'.repeat(50)))]) assert.deepEqual(await put(stu, bad), { error: 'bad_picture' });
  assert.deepEqual([await put(stu, sent(jpeg()), { course }), await put('', sent(jpeg()))], [{ error: 'forbidden' }, { error: 'auth' }]);
  assert.equal((await rpc(stu, 'me')).body.result.photo, face);

  // Another one takes its place, and what nobody has any more is gone for good.
  const kept = ids => Promise.all(ids.map(async id => !!await store.picture(id)));
  const next = (await put(stu, sent(jpeg({ w: 100 })))).result;
  assert.deepEqual([next === face, await see(face, stu), await kept([face, next, cover])], [false, 404, [false, true, true]]);
  await put(ta, '', { course });
  assert.deepEqual([(await rpc(ta, 'courses')).body.result[0].photo, await kept([cover])], ['', [false]]);
  await post('erase', { password: pw }, stu);
  assert.deepEqual(await kept([next]), [false]);
});

test('the pages and the opening are served with their types', async t => {
  const { base } = await start(t, { store: memory() });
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

for (const [label, make] of [['memory', memory], ['postgres', pglite]]) test(`${label}: assistants and doctors come straight in, students not yet, and the admin can bring the approval back`, async t => {
  const store = await make(), { post, rpc } = await start(t, { store, gate: false, students: false });
  const who = more => ({ gender: 'male', first: 'أحمد', name: 'Ahmed Samy', password: password(), ...more });
  const ta = await post('signup', who({ role: 'ta', staffId: '700001', email: 'ta@eru.test' })), dr = await post('signup', who({ role: 'dr', name: 'Dr. Samy Fathy', first: 'د. سامى', email: 'dr@eru.test' }));
  assert.deepEqual([(await rpc(ta.cookie, 'me')).body.result.state, (await rpc(dr.cookie, 'me')).body.result].map(x => x.name ? [x.state, x.doctor, x.name] : x), ['', ['', true, 'Samy Fathy']]);
  assert.equal((await post('signup', who({ role: 'student', studentId: '900001', email: 's@eru.test' }))).body.error, 'soon');
  for (const role of ['admin', '', 'constructor']) assert.equal((await post('signup', who({ role, email: 'x@eru.test', staffId: '700009' }))).body.error, 'bad_input', role);
  // The doctor comes into the assistant's course by its code. Each keeps their own list of who came, and both are there for the next copy of the site.
  const course = (await rpc(ta.cookie, 'createCourse', { name: 'DS', courseCode: 'CS201' })).body.result.id, one = { course, student: '900001' };
  await rpc(ta.cookie, 'addStudents', { course, text: '900001 Mariam Fathy\n900002 Omar Hany' });
  assert.equal((await rpc(dr.cookie, 'attend', { ...one, week: 1 })).body.error, 'forbidden');
  assert.equal((await rpc(dr.cookie, 'joinCourse', { code: 'cs 201' })).body.result.id, course);
  await rpc(ta.cookie, 'attend', { ...one, week: 1 }); await rpc(dr.cookie, 'attend', { ...one, week: 2 }); await rpc(dr.cookie, 'attend', { ...one, week: 3 }); await rpc(dr.cookie, 'attend', { ...one, week: 3, present: false });
  const seen = (await rpc(dr.cookie, 'course', { course })).body.result.students[0];
  assert.deepEqual([seen.lectures, Object.keys(seen.weeks)], [{ 2: true }, ['1']]);
  assert.ok(!JSON.stringify((await rpc(ta.cookie, 'course', { course })).body).includes('lectures'));
  const books = await Promise.all([dr, ta].map(async x => (await rpc(x.cookie, 'gradebook', { course })).body.result.course));
  assert.deepEqual(books.map(b => [b.lec, b.log.attendance.map(l => l[5])]), [[{ 900001: { 2: true } }, ['Attendance', 'Lecture attendance', 'Lecture attendance', 'Lecture attendance cancelled']], [undefined, ['Attendance']]]);
  // A code is read where it belongs, and every student has one.
  const { list } = (await rpc(ta.cookie, 'codes', { course })).body.result;
  assert.deepEqual([list.length, (await rpc(dr.cookie, 'scan', { course, token: list[1].token })).body.result], [2, { id: '900002', inCourse: true, name: 'Omar Hany' }]);
  // With the approval back on, the next one waits.
  const boss = await post('login', BOSS);
  assert.equal((await rpc(ta.cookie, 'setGate', { on: true })).body.error, 'forbidden');
  await rpc(boss.cookie, 'setGate', { on: true });
  const late = await post('signup', who({ role: 'dr', email: 'late@eru.test' }));
  assert.deepEqual([(await rpc(late.cookie, 'courses')).body.error, (await rpc(boss.cookie, 'accounts')).body.result.map(a => [a.role, a.doctor, a.number])], ['pending', [['ta', true, '']]]);
});

test('nobody can sign up while there is no admin to let them in', async t => {
  const { post, claim } = await start(t, { store: memory(), boss: null }), who = role => ({ role, gender: 'male', first: 'أحمد', name: 'X Y', staffId: '700001', studentId: '900001', email: 's@eru.test', password: password() });
  assert.equal((await post('status')).body.closed, true);
  for (const role of ['ta', 'student']) assert.equal((await post('signup', who(role))).body.error, 'closed');
  assert.equal((await post('login', BOSS)).status, 401);
  await claim(BOSS);
  assert.equal((await post('status')).body.closed, false);
  assert.equal((await post('signup', who('ta'))).status, 200);
});

for (const [label, make] of [['memory', memory], ['postgres', pglite]]) test(`${label}: the admin is whoever opens the link, once, and a new link ends the old sessions`, async t => {
  let now = Date.now();
  const store = await make(), { post, rpc, claim } = await start(t, { store, boss: null, now: () => now }), link = async () => (await adminLink(store, '', now)).split('/').at(-1);
  const token = await link(), who = { email: ' Boss@eru.test ', password: BOSS.password };
  assert.deepEqual((await post('claim', { token })).body, { ok: true });   // it can be looked at without being used
  for (const bad of ['', 'x', token.slice(1), undefined]) assert.equal((await post('claim', { token: bad, ...who })).body.error, 'bad_link');
  assert.deepEqual([(await post('claim', { token, email: 'boss', password: BOSS.password })).body.error, (await post('claim', { token, email: who.email, password: 'short' })).body.error], ['bad_email', 'weak']);
  const first = await post('claim', { token, ...who });
  assert.match(first.raw, /HttpOnly; SameSite=Strict/);
  assert.equal((await rpc(first.cookie, 'me')).body.result.role, 'admin');
  assert.equal((await post('claim', { token, ...who })).body.error, 'bad_link');   // used
  assert.equal(JSON.stringify(await store.read({}, s => s)).includes(BOSS.password), false);
  const other = await post('login', BOSS);
  assert.equal((await rpc(other.cookie, 'accounts')).status, 200);

  const late = await link(); now += 8 * 864e5;
  assert.equal((await post('claim', { token: late })).body.error, 'bad_link');
  // A new link, for an admin who forgot: another email or password, and nobody who was signed in before stays in.
  const NEXT = { email: 'next@eru.test', password: password() }, again = await claim(NEXT);
  for (const { cookie } of [first, other]) assert.equal((await rpc(cookie, 'accounts')).status, 401);
  assert.deepEqual([(await post('login', BOSS)).status, (await rpc(again.cookie, 'accounts')).status, (await rpc((await post('login', NEXT)).cookie, 'accounts')).status], [401, 200, 200]);

  // An account with the admin's address is an account like any other. Its password is its own, so that it is clear which of the two is signing in.
  const own = { email: NEXT.email, password: password() }, ta = { role: 'ta', gender: 'male', first: 'أحمد', name: 'The Boss', staffId: '700001', ...own };
  assert.equal((await post('signup', { ...ta, password: NEXT.password })).body.error, 'admin_password');
  const made = await post('signup', ta);
  assert.equal((await rpc(made.cookie, 'accounts')).body.error, 'forbidden');
  // Signing up is no way around the limit on guesses either.
  for (let i = 0; i < 3; i++) await post('signup', { ...ta, password: 'guess-number-' + i });
  assert.deepEqual([(await post('signup', { ...ta, password: NEXT.password })).status, (await post('login', NEXT)).status], [429, 429]);
  now += 16 * 60_000;
  assert.deepEqual([(await rpc((await post('login', own)).cookie, 'me')).body.result.role, (await rpc((await post('login', NEXT)).cookie, 'me')).body.result.role], ['ta', 'admin']);
  assert.equal((await claim(own)).body.error, 'twin_password');
  for (const email of ['', 'admin']) for (const pw of ['', NEXT.password]) assert.equal((await post('login', { email, password: pw })).status, 401);
});

for (const [label, make] of [['memory', memory], ['postgres', pglite]]) test(`${label}: guessing the admin password is slowed down like any other`, async t => {
  const { post } = await start(t, { store: await make() });
  for (let i = 0; i < 5; i++) assert.equal((await post('login', { ...BOSS, password: 'guess-' + i })).status, 401);
  assert.equal((await post('login', { email: 'x'.repeat(9000) + '@eru.test', password: 'guess' })).status, 401);
  assert.equal((await post('login', BOSS)).status, 429);
});

test('a refused account can be corrected at once, and is forgotten after a month', async t => {
  let now = Date.UTC(2026, 11, 31, 8, 0);
  const { post, rpc } = await start(t, { store: memory(), now: () => now });
  const who = { role: 'student', gender: 'female', first: 'مريم', name: 'Mariam Adel', studentId: '900001', email: 'm@eru.test', password: password() }, first = await post('signup', who), boss = await post('login', BOSS);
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

test('a forgotten password is changed with a code from the admin, inside the site', async t => {
  const { post, rpc, join } = await start(t, { store: memory() });
  const old = password(), fresh = password(), email = 'ta@eru.test';
  const me = await join({ role: 'ta', email, password: old, whatsapp: 'eru.ta', telegram: '@eru_ta' }), boss = (await post('login', BOSS)).cookie;
  for (const who of ['nobody@eru.test', email]) assert.deepEqual((await post('forgot', { email: who })).body, { ok: true }); // the same answer
  const [asked, ...others] = (await rpc(boss, 'resets')).body.result;
  assert.deepEqual([asked.email, asked.contacts, others.length], [email, { whatsapp: 'eru.ta', telegram: 'eru_ta' }, 0]);
  assert.equal((await rpc(me.cookie, 'giveCode', { user: asked.id })).status, 403);
  const { code } = (await rpc(boss, 'giveCode', { user: asked.id })).body.result;
  assert.equal((await post('reset', { email, code: code === '000000' ? '111111' : '000000', password: fresh })).body.error, 'bad_code');
  assert.equal((await post('reset', { email, code, password: 'short' })).body.error, 'weak');
  const back = await post('reset', { email: ' TA@eru.test', code, password: fresh });
  assert.equal(back.status, 200);
  assert.equal((await rpc(me.cookie, 'me')).status, 401); // other sessions are signed out
  assert.equal((await rpc(back.cookie, 'me')).status, 200);
  assert.equal((await post('login', { email, password: old })).status, 401);
  assert.equal((await post('login', { email, password: fresh })).status, 200);
  assert.equal((await post('reset', { email, code, password: fresh })).body.error, 'bad_code'); // used once
  assert.deepEqual((await rpc(boss, 'resets')).body.result, []);
  for (let i = 0; i < 200; i++) await post('forgot', { email: 'nobody@eru.test' });
  assert.equal((await post('forgot', { email })).status, 429);
});

// Stands in for whatever calls the site at a given time.
const fakeClock = (id = 'copy-1') => ({ id, rung: [], broken: false, async ring(at) { if (this.broken) throw new Error('down'); this.rung.push(at); } });
const PHONE = name => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${name}`, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } });

test('timetable reminders are pushed to the phone, and dead phones are forgotten', async t => {
  const sent = [], clock = fakeClock();
  let now = Date.UTC(2026, 11, 31, 8, 20); // Thursday 10:20 in Cairo
  const push = vapid => async (sub, payload) => {
    if (sub.endpoint.includes('dead')) throw Object.assign(new Error('gone'), { statusCode: 410 });
    sent.push({ key: vapid.publicKey, endpoint: sub.endpoint, note: JSON.parse(payload) });
  };
  const { post, rpc, join, tick } = await start(t, { store: memory(), clock, push, now: () => now });
  const ta = await join({ role: 'ta', email: 'ta@eru.test', lang: 'en' });
  const key = (await post('push-key', {}, ta.cookie)).body.result;
  assert.ok(key.length > 60);
  assert.equal((await post('push-key', {}, ta.cookie)).body.result, key); // made once
  assert.equal((await post('push', { sub: PHONE('phone') }, ta.cookie)).status, 200);
  await post('push', { sub: PHONE('dead') }, ta.cookie);
  assert.equal((await post('push', { sub: { endpoint: 'https://evil.example/x', keys: PHONE('a').keys } }, ta.cookie)).status, 400);
  await rpc(ta.cookie, 'saveSlot', { day: 4, period: 'p2', kind: 'office' });
  assert.equal(clock.rung.at(-1), now); // ten minutes before it is now
  assert.equal((await tick()).sent, 1);
  assert.deepEqual(sent[0].note, { title: 'Office hours in 10 minutes', body: 'Ahmed, 10:30 am', tag: 'eru-10:30' });
  assert.equal(sent[0].key, key);
  assert.equal((await tick()).sent, 0); // once only, however often it is called
  now += 7 * 864e5;
  await rpc(ta.cookie, 'me'); // the alarm was lost for a week: any visit sets it again
  assert.equal(clock.rung.at(-1), now);
  assert.equal((await tick()).sent, 1); // next week, only the living phone
  assert.equal(sent.length, 2);
  await rpc(ta.cookie, 'setPrefs', { notify: false });
  now += 7 * 864e5;
  const before = clock.rung.length;
  await rpc(ta.cookie, 'me');
  assert.deepEqual([(await tick()).sent ?? 0, clock.rung.length], [0, before]); // nobody wants any, so the site sleeps
});

test('the site is called at the next reminder, sooner if an edit needs it, and by its newest copy only', async t => {
  const clock = fakeClock(), store = memory(), at = (h, m, day = 31) => Date.UTC(2026, 11, day, h - 2, m);
  let now = at(8, 0); // Thursday in Cairo
  const options = { store, push: () => async () => {}, now: () => now };
  const { post, rpc, join, tick } = await start(t, { ...options, clock });
  const ta = await join({ role: 'ta', email: 'ta@eru.test' });
  await post('push-key', {}, ta.cookie);
  assert.deepEqual(clock.rung, []); // no phone yet
  await post('push', { sub: PHONE('phone') }, ta.cookie);
  assert.deepEqual(clock.rung, [at(24, 1)]); // nothing planned: after midnight
  await rpc(ta.cookie, 'saveSlot', { day: 4, period: 'p4', kind: 'office' }); // 12:30
  await rpc(ta.cookie, 'saveSlot', { day: 4, period: 'p1', kind: 'office' }); // 9:00
  await rpc(ta.cookie, 'saveSlot', { day: 4, period: 'p1', kind: 'quality' }); // already called in time
  assert.deepEqual(clock.rung.slice(1), [at(12, 20), at(8, 50)]);
  now = at(8, 50);
  assert.equal((await tick()).sent, 1);
  assert.equal(clock.rung.at(-1), at(12, 20));
  now = at(12, 20); await tick();
  assert.deepEqual([clock.rung.at(-1), clock.rung.length], [at(24, 1), 5]);
  await tick(); // the call left over from before the edit
  assert.equal(clock.rung.length, 5);

  // A call that could not be booked is booked by the next visitor.
  clock.broken = true;
  await rpc(ta.cookie, 'savePeriods', { periods: [{ id: 'p1', from: '14:00', to: '15:00' }] });
  clock.broken = false; now += 60_000;
  await rpc(ta.cookie, 'me');
  assert.equal(clock.rung.at(-1), at(13, 50));
  // A newer copy of the site takes over at its first visitor, and the old one's calls do nothing.
  const newer = fakeClock('copy-2'), second = await start(t, { ...options, clock: newer });
  await second.rpc(ta.cookie, 'me');
  assert.deepEqual(newer.rung, [at(13, 50)]);
  now = at(13, 50);
  assert.deepEqual([await tick(), (await second.tick()).sent], [{}, 1]);
});

test('a phone can be tried: only your own, not without end, and urgently', async t => {
  const sent = [];
  let gone = false;
  const push = () => async (sub, payload, ttl) => { if (gone) throw Object.assign(new Error('gone'), { statusCode: 410 }); sent.push([sub.endpoint, JSON.parse(payload).title, ttl]); };
  const { post, join } = await start(t, { store: memory(), push, testWait: 0 });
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
  assert.deepEqual(sent, [[sub('mine').endpoint, 'Notifications work on this phone, Ahmed', 60]]);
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
  assert.equal(process.env.VERCEL_ENV, undefined);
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
  const { post, rpc, join } = await start(t, { store: memory(), push });
  const ta = await join({ role: 'ta', email: 'ta@eru.test' }), mona = await join({ role: 'ta', name: 'Mona Adel', email: 'mona@eru.test', lang: 'en' });
  for (const [who, phone] of [[ta, 'mine'], [mona, 'hers']]) {
    await post('push-key', {}, who.cookie);
    await post('push', { sub: { endpoint: `https://fcm.googleapis.com/fcm/send/${phone}`, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } } }, who.cookie);
  }
  const course = (await rpc(ta.cookie, 'createCourse', { name: 'DS', courseCode: 'CS201' })).body.result.id;
  assert.equal((await rpc(ta.cookie, 'findTa', { number: '700002' })).body.result.name, 'Mona Adel');
  for (let i = 0; i < 2; i++) assert.equal((await rpc(ta.cookie, 'inviteTa', { course, number: '700002' })).status, 200);
  assert.deepEqual(sent, [['https://fcm.googleapis.com/fcm/send/hers', { title: 'Ahmed Samy adds you to DS', body: 'Open Courses to accept, Mona', tag: `eru-invite-${course}` }]]);
  assert.equal((await rpc(mona.cookie, 'answerInvite', { course, accept: true })).body.result.id, course);

  // Whoever enters with the code is heard of by the others, once. It rings on the phones of those who were there.
  const salma = await join({ role: 'ta', name: 'Salma Tarek', email: 'salma@eru.test' });
  for (const code of ['cs 201', 'CS201']) assert.equal((await rpc(salma.cookie, 'joinCourse', { code })).body.result.id, course);
  assert.deepEqual(sent.slice(1).map(([where, note]) => [where.split('/').at(-1), note.title, note.tag]).sort(), [['hers', 'Salma Tarek is now with you in DS', `eru-join-${course}`], ['mine', 'Salma Tarek معاك دلوقتى فى DS', `eru-join-${course}`]]);
  for (let i = 0; i < 3; i++) { await rpc(salma.cookie, 'leaveCourse', { course }); assert.equal((await rpc(salma.cookie, 'joinCourse', { code: 'CS201' })).status, 200); }
  for (let i = 0; i < 3; i++) await rpc(salma.cookie, 'joinCourse', { code: 'CS201' });
  assert.equal((await rpc(salma.cookie, 'joinCourse', { code: 'CS201' })).status, 429);   // nobody rings their colleagues all day by going in and out
  // Looking a code up is no entrance, and one that is there can be looked up at will. The ones that are not run out, so nobody finds the codes of all courses by trying.
  for (let i = 0; i < 30; i++) assert.equal((await rpc(salma.cookie, 'findCourse', { code: `CS${900 + i}` })).body.result.code, `CS${900 + i}`);
  for (const code of ['CS999', 'CS201']) assert.equal((await rpc(salma.cookie, 'findCourse', { code })).status, 429);
  for (let i = 0; i < 40; i++) assert.equal((await rpc(mona.cookie, 'findCourse', { code: 'CS201' })).body.result.found.name, 'DS');

  for (let i = 0; i < 4; i++) assert.equal((await rpc(ta.cookie, i % 2 ? 'findTa' : ['findTa'], { number: '799999' })).body.error, 'no_ta');   // however the name is dressed
  for (let i = 0; i < 4; i++) assert.equal((await rpc(ta.cookie, 'joinCourse', { code: 'ZZZZZZZ' })).body.error, 'bad_code');
  for (const [name, args] of [['findTa', { number: '700002' }], ['inviteTa', { course, number: '700002' }], ['joinCourse', { code: 'x' }]]) assert.equal((await rpc(ta.cookie, name, args)).status, 429, name);
  assert.equal((await rpc(mona.cookie, 'findTa', { number: '700001' })).status, 200); // hers are counted apart
});

for (const [label, make] of [['memory', memory], ['postgres', pglite]]) test(`${label}: an account is deleted by its owner only, with the password, and its ID is free again`, async t => {
  const { post, rpc, join } = await start(t, { store: await make() }), pw = password();
  const ta = await join({ role: 'ta', email: 'ta@eru.test' }), stu = await join({ role: 'student', name: 'Mariam Adel', studentId: '900001', email: 'm@eru.test', password: pw });
  const course = (await rpc(ta.cookie, 'createCourse', { name: 'DS', courseCode: 'CS201' })).body.result.id;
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
