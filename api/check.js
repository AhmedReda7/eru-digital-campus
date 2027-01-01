// Only on a trial copy of the site: walks through everything against the trial database, and says what it found. Never part of the real site.
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { site, trial } from './_site.js';
import { adminLink } from '../server.js';

const jpeg = (() => { const part = (m, b) => Buffer.concat([Buffer.from([0xff, m, (b.length + 2) >> 8, (b.length + 2) & 255]), b]); return Buffer.concat([Buffer.from([0xff, 0xd8]), part(0xc0, Buffer.from([8, 1, 64, 1, 64, 1, 1, 0x11, 0])), part(0xda, Buffer.from([1, 1, 0, 0, 63, 0])), Buffer.alloc(20000, 7), Buffer.from([0xff, 0xd9])]); })();
export default async function check(req, res) {
  const c0 = process.cpuUsage(), said = { env: process.env.VERCEL_ENV, region: process.env.VERCEL_REGION, node: process.version }, wrong = [], t0 = Date.now(), ms = async (name, job) => { const t = Date.now(); const r = await job(); said[name] = Date.now() - t; return r; };
  const ok = (name, yes, more) => { if (!yes) wrong.push(name + (more === undefined ? '' : ' ' + JSON.stringify(more))); };
  if (process.env.VERCEL_ENV !== 'preview') { res.statusCode = 404; return res.end(); }
  const n = Number(new URL(req.url, 'http://x').searchParams.get('n')) || 20;
  const server = createServer(site); await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = async (path, body = {}, cookie = '') => { const r = await fetch(`${base}/api/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', cookie, 'x-forwarded-for': '203.0.113.7' }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json(), cookie: r.headers.get('set-cookie')?.split(';')[0] }; };
  const rpc = async (cookie, name, args) => (await post('rpc', { name, args }, cookie)).body;
  try {
    await ms('first answer (door, connection, everything read)', () => post('status'));
    await ms('second answer', () => post('status'));
    const tag = randomBytes(3).toString('hex'), pw = randomBytes(9).toString('hex'), num = k => String(100000 + Number.parseInt(tag, 16) % 800000) + String(k).padStart(3, '0');
    const token = (await adminLink(trial, '')).split('/').at(-1), boss = (await post('claim', { token, email: `boss-${tag}@eru.test`, password: pw })).cookie;
    ok('admin', (await rpc(boss, 'me')).result?.role === 'admin');
    const who = (role, k) => ({ role, gender: 'male', first: 'أحمد', name: `Trial ${role === 'ta' ? 'Tutor' : 'Student'}${k}`, email: `${role}${k}-${tag}@eru.test`, studentId: num(k), staffId: num(k), password: pw + k });
    const ta = await ms('one sign-up', () => post('signup', who('ta', 900)));
    ok('sign-up', ta.status === 200, ta);
    const students = await ms(`${n} sign-ups at once`, () => Promise.all(Array.from({ length: n }, (_, k) => post('signup', who('student', k)))));
    ok('sign-ups', students.every(x => x.status === 200), students.find(x => x.status !== 200));
    const waiting = (await rpc(boss, 'accounts')).result;
    ok('waiting', waiting.filter(a => a.email.includes(tag)).length === n + 1, waiting.length);
    await ms('all approved', () => rpc(boss, 'decide', { ids: waiting.map(a => a.id), approve: true }));
    await rpc(ta.cookie, 'begin');
    const course = (await rpc(ta.cookie, 'createCourse', { name: 'Trial Course' })).result.id;
    await rpc(ta.cookie, 'addStudents', { course, text: Array.from({ length: n }, (_, k) => `${num(k)} Trial Student${k}`).join('\n') });
    await rpc(ta.cookie, 'saveItem', { course, name: 'Quiz 1', max: '10' });
    const item = (await rpc(ta.cookie, 'course', { course })).result.items[0].id;
    await ms('one mark', () => rpc(ta.cookie, 'score', { course, item, student: num(0), score: '7' }));
    await ms(`${n} marks, one after another`, async () => { for (let k = 0; k < n; k++) ok('mark', (await rpc(ta.cookie, 'score', { course, item, student: num(k), score: '8' })).result, k); });
    await ms(`${n} attendances at once`, () => Promise.all(Array.from({ length: n }, (_, k) => rpc(ta.cookie, 'attend', { course, week: 1, student: num(k) }))));
    const view = (await rpc(ta.cookie, 'course', { course })).result;
    ok('marks and weeks', view.students.length === n && view.students.every(s => s.scores[item] === 8 && s.weeks[1].present && s.member), view.students[0]);
    const book = (await rpc(ta.cookie, 'gradebook', { course })).result.course;
    ok('histories', book.log.grades.length === n + 1 && book.log.attendance.length === n, [book.log.grades.length, book.log.attendance.length]);
    for (const s of students) await rpc(s.cookie, 'begin');
    ok('a student reads their own', (await rpc(students[1].cookie, 'course', { course })).result?.items[0].score === 8);
    ok('and nothing else', (await rpc(students[1].cookie, 'gradebook', { course })).error === 'forbidden');
    await ms('300 pages read at once', async () => { const all = await Promise.all(Array.from({ length: 300 }, (_, k) => rpc(students[k % n].cookie, 'me'))); ok('pages', all.every(x => x.result)); });
    const picture = (await post('picture', { data: `data:image/jpeg;base64,${jpeg.toString('base64')}` }, ta.cookie)).body.result;
    const seen = await ms('a picture', () => fetch(`${base}/api/pic-${picture}`, { headers: { cookie: students[1].cookie } }));
    ok('picture', Buffer.from(await seen.arrayBuffer()).equals(jpeg), seen.status);
    ok('picture, signed out', (await fetch(`${base}/api/pic-${picture}`)).status === 404);
    await post('forgot', { email: `ta900-${tag}@eru.test` });
    const asked = (await rpc(boss, 'resets')).result.find(r => r.email.includes(tag)), { code } = (await rpc(boss, 'giveCode', { user: asked.id })).result;
    const back = await post('reset', { email: `ta900-${tag}@eru.test`, code, password: pw + 'new' });
    ok('new password', back.status === 200 && (await rpc(ta.cookie, 'me')).error === 'auth' && (await rpc(back.cookie, 'me')).result);
    for (let k = 0; k < 6; k++) said.guesses = (await post('login', { email: `student2-${tag}@eru.test`, password: 'wrong-' + k })).status;
    ok('guessing is stopped', said.guesses === 429);
    // A lesson that starts in twelve minutes, and a phone that does not exist: the clock should ring in two, and the phone should be forgotten.
    const at = new Date(Date.now() + 12 * 60_000), hm = d => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d), day = new Date(new Date().toLocaleString('en-US', { timeZone: 'Africa/Cairo' })).getDay();
    await post('push-key', {}, back.cookie);
    ok('a phone', (await post('push', { sub: { endpoint: `https://fcm.googleapis.com/fcm/send/trial-${tag}`, keys: { p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', auth: 'tBHItJI5svbpez7KI4CCXg' } } }, back.cookie)).status === 200);
    const periods = (await rpc(back.cookie, 'savePeriods', { periods: [{ id: 'p1', from: hm(at), to: hm(new Date(at.getTime() + 3_600_000)) }] }));
    // Friday has no place in the timetable, so the lesson is put there by hand, and the next call winds the clock.
    await trial.tx({}, s => { const u = s.users.find(x => x.email === `ta900-${tag}@eru.test`); u.schedule[`${day}:p1`] = { kind: 'office', places: [] }; return { dirty: true }; });
    const slot = await rpc(back.cookie, 'setPrefs', { notify: true });
    said.alarmSet = await trial.read({}, s => ({ ...s.alarm, in: Math.round((s.alarm?.at - Date.now()) / 1000) }));
    said.alarm = { day, from: hm(at), periods: periods.result ?? periods, slot: slot.result ?? slot };
    for (let k = 3; k < n; k++) await post('erase', { password: pw + k }, students[k].cookie);
    ok('accounts go', (await rpc(students[3].cookie, 'me')).error === 'auth');
  } catch (e) { wrong.push(String(e.stack).slice(0, 600)); }
  server.close();
  res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ right: !wrong.length, wrong, all: Date.now() - t0, memory: Math.round(process.memoryUsage().rss / 1e6), cpu: Math.round(process.cpuUsage(c0).user / 1000), ...said }, null, 1));
}
