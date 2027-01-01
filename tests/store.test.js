// The storage against the plain rules: whatever happens through any copy of the site must come to the same as on one state in memory.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { run, joinCode, emptyState, signUp, adminAccount, dropAccount, askReset, setPicture, dueReminders, tidy, DAYS } from '../public/core.js';
import { fileStore, pgStore } from '../store.js';
import { database } from './pg.js';

const T = Date.UTC(2026, 11, 31, 8, 20);   // Thursday 10:20 in Cairo
const plain = x => JSON.parse(JSON.stringify(x));
// The same numbers on every run.
function dice(seed) { let a = seed; return n => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % n; }; }
const full = o => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v && Object.keys(v).length));
// A state as it can be compared: an empty box is the same as none.
function told(s) {
  const course = c => ({ ...c, att: full(c.att), lec: full(c.lec), scores: full(c.scores), gifts: full(c.gifts), log: undefined });
  return plain({ seq: s.seq, users: s.users, courses: s.courses.map(course), bin: s.bin.map(x => ({ ...x, course: { ...x.course, att: undefined, lec: undefined, scores: undefined, gifts: undefined, log: undefined } })), resets: s.resets, sent: s.sent, vapid: s.vapid ?? null, gate: s.gate ?? null, tidied: s.tidied ?? null });
}
async function whole(store) {
  const ids = await store.read({}, s => s.courses.map(c => c.id));
  for (const course of ids) await store.read({ course }, () => 0);
  return store.read({ course: ids[0] }, told);
}

// One step that somebody might take, on any state.
function step(roll, s, n) {
  const pick = list => list[roll(list.length)], tas = s.users.filter(u => u.role === 'ta'), students = s.users.filter(u => u.role === 'student'), u = pick(s.users.filter(x => x.role !== 'admin')), ta = pick(tas), c = s.courses.length ? pick(s.courses) : null;
  const own = c && s.users.find(x => x.id === pick(c.tas)), on = c?.students.length ? pick(c.students).id : '900001', item = c?.items.length ? pick(c.items).id : 'i0', day = pick(DAYS), week = 1 + roll(12), course = c?.id;
  const act = (who, name, args) => ({ name, course: args.course, do: (x, now) => run(x, who?.id || u.id, name, args, now) });
  const places = [[], [{ building: 'B', lab: String(roll(5)) }], [{ building: 'A' }, { lab: '7' }]];
  const ways = [
    () => ({ name: 'signUp', do: (x, now) => signUp(x, { role: pick(['ta', 'student', 'dr']), gender: 'male', first: 'أحمد', name: `Ahmed Number${n}`, email: `p${n}@eru.test`, studentId: String(900001 + roll(14)), staffId: String(700001 + roll(6)), pass: { salt: 'a', hash: 'b' } }, now) }),
    () => act({ id: 'admin' }, 'decide', { ids: s.users.filter(x => x.state === 'pending').map(x => x.id), approve: roll(5) > 0 }),
    () => act(u, 'begin', {}),
    ...[1, 2].map(() => () => act(ta, 'createCourse', { name: `Course ${roll(5)}`, courseCode: `CS10${roll(6)}`, apart: roll(2) > 0 })),
    ...[1, 2, 3].map(() => () => act(own, 'addStudents', { course, text: Array.from({ length: 1 + roll(5) }, () => `${900001 + roll(14)} Student Name${roll(3)}`).join('\n') })),
    ...[1, 2].map(() => () => act(own, 'saveItem', { course, name: pick(['Quiz 1', 'Quiz 2', 'Midterm', 'Project', 'Lab']), max: pick(['10', '20', '']), ...(roll(3) ? {} : { item }) })),
    () => act({ id: 'admin' }, 'setGate', { on: roll(2) > 0 }),
    ...[1, 2, 3].map(() => () => act(own, 'attend', { course, week, student: on, present: roll(4) > 0 })),
    ...[1, 2, 3].map(() => () => { const held = s.courses.find(x => x.students.length && x.tas.some(id => s.users.find(y => y.id === id)?.doctor)), dr = held?.tas.find(id => s.users.find(y => y.id === id)?.doctor); return { ...act({ id: dr }, 'attend', { course: held?.id, week, student: held ? pick(held.students).id : on, present: roll(3) > 0, of: pick(['lecture', 'lecture', 'section']) }), name: 'lecture' }; }),
    ...[1, 2, 3].map(() => () => act(own, 'adjust', { course, week, student: on, kind: pick(['bonus', 'bonus', 'minus']), amount: pick([1, 2, 3, -1]), from: pick(['bonus', 'attendance', item]) })),
    ...[1, 2, 3].map(() => () => act(own, 'score', { course, item, student: on, score: String(roll(21) / 2) })),
    () => act(own, 'saveScores', { course, student: on, scores: Object.fromEntries((c?.items || []).map(i => [i.id, pick(['', '5', '7.5'])])) }),
    ...[1, 2].map(() => () => { const columns = [roll(2) ? { item } : { name: pick(['Quiz 1', 'Final', 'Oral']), max: pick(['10', '20', '']) }, ...(roll(2) ? [{ name: `Sheet ${roll(9)}`, max: 10 }] : [])]; return act(own, 'saveMarks', { course, columns, rows: (c?.students || []).filter(() => roll(4)).map(p => [p.id, ...columns.map(() => roll(4) ? roll(21) / 2 : null)]) }); }),
    () => act({ id: 'admin' }, 'setTitle', { user: u.id, title: pick(['prof', 'vice', '']) }),
    ...[1, 2, 3].map(() => () => { const c2 = s.courses.find(x => Object.keys(x.scores).some(i => Object.keys(x.scores[i]).length)), i = c2 && Object.keys(c2.scores).find(k => Object.keys(c2.scores[k]).length); return c2 ? act({ id: c2.tas[0] }, roll(3) ? 'give' : 'adjust', { course: c2.id, student: Object.keys(c2.scores[i])[0], item: i, amount: pick([1, 1, 2, -1]), week: 3, kind: 'bonus' }) : act(own, 'give', { course, student: on, item, amount: 1 }); }),
    () => act(own, 'removeStudent', { course, student: on }),
    () => act(own, 'removeItem', { course, item }),
    () => act(own, 'inviteTa', { course, number: ta?.staffId }),
    ...[1, 2].map(() => () => { const [id, user] = pick([...s.courses.flatMap(x => x.invites.map(i => [x.id, i.user])), [course, ta?.id]]); return act({ id: user }, 'answerInvite', { course: id, accept: roll(3) > 0 }); }),
    () => act(ta, 'joinCourse', { code: !c ? 'x' : roll(2) ? joinCode(s, c) : c.courseCode }),
    () => { const shared = s.courses.find(x => x.tas.length > 1); return act({ id: shared?.tas[0] }, 'dropTa', { course: shared?.id, user: shared?.tas.at(-1) }); },
    () => act(ta, 'findCourse', { code: `cs 10${roll(8)}` }),
    () => { const shared = s.courses.find(x => x.tas.length > 1) || c; return act({ id: shared?.tas.at(-1) }, 'leaveCourse', { course: shared?.id }); },
    () => act(own, 'saveCourse', { course, name: `Course ${roll(6)}`, courseCode: `CS10${roll(6)}` }),
    () => act(own, 'dropCourse', { course }),
    () => act(ta, 'restoreCourse', { course: s.bin.length ? pick(s.bin).course.id : 'c0' }),
    () => act(own, 'unlink', { course, student: on }),
    ...[1, 2].map(() => () => act(u, 'saveSlot', { day, period: `p${1 + roll(4)}`, kind: pick(['section', 'section', 'office', '', 'lecture']), course: c?.name || 'X', places: u.role === 'ta' ? pick(places) : [], note: 'x' })),
    () => act(own, 'saveTime', { course, name: `Someone ${roll(3)}`, day, from: '09:00', to: '10:30', places: pick(places) }),
    () => act(own, 'saveTime', { course, ta: own?.id, day, from: pick(['09:00', '09:15']), to: '10:30', places: pick(places) }),
    () => act(own, 'dropTime', { course, id: c?.times?.length ? pick(c.times).id : 't0' }),
    () => act(u, 'saveDay', { day, type: pick(['', 'off']) }),
    () => act(u, 'setPrefs', { notify: true, look: pick(['moscow', 'cairo']), quotes: roll(2) > 0, whatsapp: 'eru.someone' }),
    () => act(u, 'keepLine', { id: String(1 + roll(9)), keep: roll(3) > 0 }),
    () => act(u, 'saveWeek', { week }),
    () => ({ name: 'phone', do: x => { const who = x.users.find(y => y.id === u.id); who.push = [{ endpoint: `https://x/${u.id}` }]; who.notify = true; } }),
    () => ({ name: 'forgot', do: (x, now) => askReset(x, u.email, now) }),
    () => act({ id: 'admin' }, 'giveCode', { user: u.id }),
    () => act({ id: 'admin' }, 'dropReset', { user: u.id }),
    () => ({ name: 'photo', course, do: x => setPicture(x, (own || u).id, roll(2) ? course : '', roll(3) ? `photo${n}` : '') }),
    ...[1, 2].map(() => () => ({ name: 'rings', do: (x, now) => dueReminders(x, now - now % 864e5 + T % 864e5) })),   // 10:20 in Cairo
    () => ({ name: 'tidy', do: (x, now) => tidy(x, now) }),
    () => roll(4) ? act(u, 'me', {}) : ({ name: 'erase', do: x => dropAccount(x, u.id) }),
    () => act(own, 'course', { course }), () => act(u, 'courses', {}), () => act(pick(students.length ? students : [u]), 'taSchedules', {}), () => act({ id: 'admin' }, 'accounts', {}), () => act(pick(students.length ? students : [u]), 'course', { course }),
  ];
  return pick(ways)();
}
const attempt = job => { try { return { result: plain(job() ?? null) }; } catch (e) { if (!e.code) throw e; return { code: e.code }; } };

async function compare(seed, steps, copies, fresh) {
  const roll = dice(seed), random = crypto.getRandomValues;
  let now = T;
  const kinds = new Set();
  // Both start from the same key and the same first people.
  const first = async s => { adminAccount(s); for (const [role, n] of [['ta', 1], ['ta', 2], ['student', 1], ['student', 2]]) signUp(s, { role, gender: 'male', first: 'أحمد', name: `First ${role === 'ta' ? 'Tutor' : 'Student'}${n}`, email: `${role}${n}@eru.test`, studentId: String(900000 + n), staffId: String(700000 + n), pass: { salt: 'a', hash: 'b' } }, now); run(s, 'admin', 'decide', { ids: s.users.filter(u => u.state).map(u => u.id), approve: true }, now); };
  await copies[0].tx({}, s => { first(s); return { dirty: true }; });
  let model = { ...emptyState(await copies[0].read({}, s => s.secret)) }; first(model);
  try {
    for (let n = 0; n < steps; n++) {
      if (!roll(25)) now += roll(4) * 864e5; else now += roll(90) * 60_000;
      const code = new Uint32Array([roll(1e6)]);
      crypto.getRandomValues = () => code;
      const again = dice(seed * 1000 + n), s1 = step(again, model, n), copy = copies[roll(copies.length)];
      const next = structuredClone(model), a = attempt(() => s1.do(next, now));
      const b = await copy.tx({ course: s1.course }, s => { const r = attempt(() => step(dice(seed * 1000 + n), plain(model), n).do(s, now)); return { ...r, dirty: !r.code }; });
      assert.deepEqual(b.code ?? b.result, a.code ?? a.result, `${n} ${s1.name}`);
      if (!a.code) { model = next; kinds.add(s1.name); }
      if (n % 40 === 39 || n === steps - 1) {
        for (const store of [...copies, fresh()]) assert.deepEqual(await whole(store), told(model), `after ${n} ${s1.name}`);
        for (const c of model.courses) assert.deepEqual(await copies[0].history(c.id), plain(c.log), c.id);
      }
    }
  } finally { crypto.getRandomValues = random; }
  return { kinds };
}

const SEEDS = [11, 13];   // each of them takes every kind of step
test('a thousand steps through three copies of the site come to the same as on one state', async () => {
  const seen = new Set();
  for (const seed of SEEDS) {
    const db = await database(), copies = [db.copy(), db.copy(), db.copy()];
    const { kinds } = await compare(seed, 500, copies, () => db.copy());
    for (const k of kinds) seen.add(k);
    // Nothing is left behind by what is gone.
    const there = `(select id from ${db.schema}.parts where kind in ('course', 'bin') and doc is not null)`;
    assert.deepEqual((await db.query(`select (select count(*) from ${db.schema}.parts where kind = 'marks' and doc is not null and split_part(id, '|', 1) not in ${there}) as marks, (select count(*) from ${db.schema}.lines where course not in ${there}) as lines`)).rows, [{ marks: 0, lines: 0 }]);
  }
  for (const name of ['signUp', 'decide', 'createCourse', 'addStudents', 'attend', 'lecture', 'setGate', 'adjust', 'score', 'saveScores', 'saveMarks', 'setTitle', 'give', 'removeStudent', 'removeItem', 'answerInvite', 'joinCourse', 'dropTa', 'leaveCourse', 'dropCourse', 'restoreCourse', 'unlink', 'saveSlot', 'saveTime', 'dropTime', 'setPrefs', 'keepLine', 'photo', 'rings', 'tidy', 'erase', 'giveCode']) assert.ok(seen.has(name), name);
});
test('and the same in a file', async () => { const store = fileStore(null, { strict: true }); await compare(3, 400, [store], () => store); });

test('two copies that change the same thing at once lose nothing, and neither do a hundred visitors of one', async () => {
  const db = await database(), copies = [db.copy(), db.copy()], now = T;
  const people = ['ta', 'student'].map((role, i) => ({ role, gender: 'male', first: 'أحمد', name: `First ${role}`, email: `${role}@eru.test`, studentId: '900001', staffId: '700001', pass: {} }));
  const { ta, course } = (await copies[0].tx({}, s => {
    const ids = people.map(p => signUp(s, p, now)); adminAccount(s); run(s, 'admin', 'decide', { ids, approve: true }, now);
    const { id } = run(s, ids[0], 'createCourse', { name: 'DS', courseCode: 'CS201' }, now); run(s, ids[0], 'addStudents', { course: id, text: '900001 First Student' }, now);
    return { dirty: true, ta: ids[0], course: id };
  }));
  const bonus = copy => copy.tx({ course, keys: ['1.1.1.1|x'] }, s => { run(s, ta, 'adjust', { course, week: 1, student: '900001', kind: 'bonus' }, now); const f = s.failures['1.1.1.1|x']; s.failures['1.1.1.1|x'] = { n: (f?.n || 0) + 1, at: f?.at ?? now, last: now }; return { dirty: true }; });
  await Promise.all(Array.from({ length: 100 }, (_, i) => bonus(copies[i % 2])));
  for (const copy of [...copies, db.copy()]) assert.deepEqual(await copy.read({ course, keys: ['1.1.1.1|x'] }, s => [s.courses[0].att['900001'][1].bonus, s.failures['1.1.1.1|x'].n]), [100, 100]);
  assert.equal((await copies[1].history(course)).attendance.length, 100);

  // Colleagues who make the same course in the same second end up with one: the others are told that it is there.
  const made = await Promise.allSettled(Array.from({ length: 12 }, (_, i) => copies[i % 2].tx({}, s => { run(s, ta, 'createCourse', { name: `Algorithms ${i}`, courseCode: i % 3 ? 'cs 305' : 'CS-305' }, now); return { dirty: true }; })));
  assert.deepEqual([made.filter(x => x.status === 'fulfilled').length, [...new Set(made.map(x => x.reason?.code))].sort()], [1, ['code_used', undefined]]);
  assert.equal(await copies[0].read({}, s => s.courses.filter(c => /305/.test(c.courseCode)).length), 1);

  // A quarter of an hour later the count starts again.
  await copies[0].tx({ keys: ['1.1.1.1|x'] }, s => { s.failures['1.1.1.1|x'] = { n: 1, at: now + 16 * 60_000, last: now + 16 * 60_000 }; return { dirty: true }; });
  assert.deepEqual(await copies[1].read({ keys: ['1.1.1.1|x'] }, s => s.failures['1.1.1.1|x']), { n: 1, at: now + 16 * 60_000 });
});

test('a decision that was made on old news is made again', async () => {
  const db = await database(), other = db.copy();
  let between = null;
  const copy = pgStore(async (text, values) => { const r = await db.query(text, values), job = between; between = null; await job?.(); return r; }, { schema: db.schema });
  await copy.tx({}, s => { signUp(s, { role: 'student', gender: 'male', first: 'أحمد', name: 'First Student', email: 's@eru.test', studentId: '900001', pass: {} }, T); return { dirty: true }; });
  // While this copy decides, another one writes, and a visitor of this copy brings the news of it.
  let runs = 0, visitor;
  between = async () => { await other.tx({}, s => { s.users[0].look = 'moscow'; return { dirty: true }; }); visitor = copy.read({}, s => s.users[0].look); };
  await copy.tx({}, s => { runs++; s.users[0].lang = 'en'; return { dirty: true }; });
  assert.equal(await visitor, 'moscow');
  assert.deepEqual([runs, await db.copy().read({}, s => [s.users[0].look, s.users[0].lang])], [2, ['moscow', 'en']]);
});

test('a mark writes one line, and looking again when nothing changed brings nothing', async () => {
  const db = await database(), asked = [];
  const copy = pgStore(async (text, values) => { const r = await db.query(text, values); asked.push([/\.(\w+)\(/.exec(text)[1], r.rows.length, JSON.stringify(values ?? '').length]); return r; }, { schema: db.schema });
  const { ta, course, item } = await copy.tx({}, s => {
    const ta = signUp(s, { role: 'ta', gender: 'male', first: 'أحمد', name: 'First Tutor', email: 'ta@eru.test', staffId: '700001', pass: {} }, T); adminAccount(s); run(s, 'admin', 'decide', { ids: [ta], approve: true }, T);
    const { id } = run(s, ta, 'createCourse', { name: 'DS', courseCode: 'CS201' }, T); run(s, ta, 'addStudents', { course: id, text: Array.from({ length: 300 }, (_, i) => `${900001 + i} Student Number`).join('\n') }, T); run(s, ta, 'saveItem', { course: id, name: 'Quiz 1', max: '10' }, T);
    return { dirty: true, ta, course: id, item: s.courses[0].items[0].id };
  });
  await copy.read({ course }, () => 0);
  asked.length = 0;
  await copy.tx({ course }, s => { run(s, ta, 'score', { course, item, student: '900150', score: '7' }, T); return { dirty: true }; });
  assert.deepEqual(asked.map(a => a[0]), ['look', 'commit']);
  assert.equal(asked[0][1], 1);          // one row: nothing is new
  assert.ok(asked[1][2] < 400, asked[1][2]);   // letters
  asked.length = 0;
  await Promise.all(Array.from({ length: 50 }, () => copy.read({ course }, () => 0)));
  assert.ok(asked.length <= 2, asked.length);   // fifty visitors share the question
});

test('a copy that slept for days gets everything again, and what is over is thrown out', async () => {
  const db = await database(), early = db.copy(), other = db.copy(), person = (role, n) => ({ role, gender: 'male', first: 'أحمد', name: `First ${role}`, email: `${role}${n}@eru.test`, studentId: String(900000 + n), staffId: String(700000 + n), pass: {} });
  const { ta, kept, lost } = await early.tx({}, s => {
    const ids = [signUp(s, person('ta', 1), T), signUp(s, person('student', 1), T), signUp(s, person('student', 2), T)]; adminAccount(s); run(s, 'admin', 'decide', { ids, approve: true }, T);
    const [a, b] = ['A', 'B'].map(name => run(s, ids[0], 'createCourse', { name, courseCode: `${name}101` }, T).id);
    for (const id of [a, b]) run(s, ids[0], 'addStudents', { course: id, text: '900001 First Student\n900002 Other Student' }, T);
    return { dirty: true, ta: ids[0], kept: a, lost: b };
  });
  for (const course of [kept, lost]) for (const student of ['900001', '900002']) await early.tx({ course }, s => { run(s, ta, 'attend', { course, week: 1, student }, T); return { dirty: true }; });
  await early.tx({}, s => { s.logins.old = { user: ta, round: 0, until: T - 1 }; s.logins.good = { user: ta, round: 0, until: T + 9e9 }; return { dirty: true }; });
  // Someone leaves the list, and a course goes for good, through another copy.
  await other.tx({ course: kept }, s => { run(s, ta, 'removeStudent', { course: kept, student: '900002' }, T); return { dirty: true }; });
  await other.tx({ course: lost }, s => { run(s, ta, 'dropCourse', { course: lost }, T); return { dirty: true }; });
  await other.tx({}, s => { tidy(s, T + 8 * 864e5); return { dirty: true }; });
  const count = async (what, where = 'true') => Number((await db.query(`select count(*) as n from ${db.schema}.${what} where ${where}`)).rows[0].n);
  assert.deepEqual([await count('parts', "kind = 'marks' and doc is not null"), await count('lines')], [1, 1]);
  await db.exec("update campus.parts set at = now() - interval '4 days' where doc is null; insert into campus.pictures values ('left', 'x', now() - interval '2 days'), ('new', 'x', now())");
  await other.daily(T);
  assert.deepEqual([await count('parts', 'doc is null'), await count('logins'), await count('pictures'), await count('backups')], [0, 1, 1, 1]);
  assert.deepEqual(await early.read({ course: kept, sid: 'good' }, s => [s.courses.map(c => c.id), Object.keys(s.courses[0].att), s.bin.length, s.logins.good.user]), [[kept], ['900001'], 0, ta]);
  assert.deepEqual(await whole(early), await whole(db.copy()));
});

test('a copy that wakes up reads a small pack, and only the first one has to read everything', async () => {
  const db = await database(), site = db.copy(), person = n => ({ role: 'student', gender: 'male', first: 'أحمد', name: `Student Number ${n}`, email: `s${n}@eru.test`, studentId: String(900000 + n), pass: {} });
  let size = 0;
  const wake = async () => { size = 0; return whole(pgStore(async (text, values) => { const r = await db.query(text, values); if (/look/.test(text)) size += r.rows.reduce((n, x) => n + (x.bytes?.length ?? JSON.stringify(x.doc).length), 0); return r; }, { schema: db.schema, strict: true })); };
  await site.tx({}, s => { adminAccount(s); for (let n = 1; n <= 400; n++) signUp(s, person(n), T); return { dirty: true }; });
  const all = await whole(site);
  assert.deepEqual(await wake(), all); const first = size;
  assert.deepEqual(await wake(), all); assert.ok(size < first / 8, `${size} of ${first}`);
  // What came after the pack counts, and so does what went.
  await site.tx({}, s => { dropAccount(s, 'u7'); s.users.find(u => u.id === 'u9').look = 'badr'; signUp(s, person(900), T); return { dirty: true }; });
  assert.deepEqual(await wake(), await whole(site));
  // A pack from before something was forgotten for good is not used: it would bring it back.
  await db.exec("update campus.parts set at = now() - interval '4 days' where doc is null");
  await site.daily(T);
  const after = await wake();
  assert.deepEqual([after, after.users.some(u => u.id === 'u7')], [await whole(site), false]);
});

test('the copy of a day can be put back, and no number is given out twice', async () => {
  const db = await database(), site = db.copy(), people = n => ({ role: 'student', gender: 'male', first: 'أحمد', name: 'First Student', email: `s${n}@eru.test`, studentId: String(900000 + n), pass: {} });
  await site.tx({}, s => { adminAccount(s); signUp(s, people(1), T); s.logins.x = { user: 'u1', round: 0, until: T + 9e9 }; return { dirty: true }; });
  const before = await whole(site);
  await site.daily(T);
  const later = await site.tx({}, s => { dropAccount(s, 'u1'); return { dirty: true, id: signUp(s, people(2), T) }; });
  assert.equal(later.id, 'u2');
  await db.exec('select campus.restore(current_date)');
  assert.deepEqual(await whole(site), { ...before, seq: 2 });
  assert.equal(await site.read({ sid: 'x' }, s => s.logins.x), undefined);
  assert.equal((await site.tx({}, s => ({ dirty: true, id: signUp(s, people(3), T) }))).id, 'u3');
  // The whole database put back by other means goes back in its count as well. A copy that knows more than it forgets what it knew.
  await db.exec("delete from campus.parts where ver >= (select ver from campus.head); update campus.head set ver = ver - 1");
  assert.deepEqual(await whole(site), await whole(db.copy()));
  await assert.rejects(db.exec("select campus.restore('2020-01-01')"));
});

test('the role of the site reaches no table, and nobody else reaches anything', async () => {
  const db = await database(), grants = readFileSync(new URL('../db/supabase.sql', import.meta.url), 'utf8').split('end $$;')[1];
  await db.exec(`create role campus_site; create role campus_nobody; ${grants}`);
  const as = async (role, text) => { try { await db.exec(`set role ${role}; ${text}`); return 'ok'; } catch (e) { return /permission denied/.test(e.message) ? 'denied' : e.message; } finally { await db.exec('reset role'); } };
  const may = ["select * from campus.look(-1, '{}', '{}', '{}')", "select campus.shoot(0, 'x')", "select campus.commit(0, '[]', '{}', '{}', '{}')", "select campus.picture('x')", "select * from campus.history('c1')", 'select campus.daily(0)'];
  const never = ['select * from campus.parts', "update campus.parts set doc = null", 'delete from campus.logins', 'select * from campus.backups', 'select campus.admin_link()', 'select campus.restore(current_date)'];
  for (const text of may) assert.deepEqual([await as('campus_site', text), await as('campus_nobody', text)], ['ok', 'denied'], text);
  for (const text of never) assert.deepEqual([await as('campus_site', text), await as('campus_nobody', text)], ['denied', 'denied'], text);
});
