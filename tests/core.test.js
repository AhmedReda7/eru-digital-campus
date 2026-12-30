import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { run, emptyState, requestJoin, requestTa, sha256, studentToken, sessionCode, CODE_WINDOW } from '../public/core.js';
import { seed } from './fixture.js';
import { STRINGS } from '../public/i18n.js';
import { csv } from '../public/util.js';

const T = 1_800_000_000_000;
const setup = () => { const s = seed('k', T); return { s, at: (u, n, a, now = T) => run(s, u, n, a, now) }; };
const code = c => e => e.code === c;
const open = at => at('ta1', 'startSession', { course: 'c1', section: 'x1' }).id;

test('sha256 matches node', () => { for (const v of ['', 'abc', 'أهلا '.repeat(50)]) assert.equal(sha256(v), createHash('sha256').update(v).digest('hex')); });
test('every string exists in all three languages with the same placeholders', () => {
  const vars = v => (v.match(/\{\w+\}/g) || []).sort().join();
  for (const l of ['en', 'ru']) { assert.deepEqual(Object.keys(STRINGS[l]), Object.keys(STRINGS.ar)); for (const [k, v] of Object.entries(STRINGS.ar)) { assert.ok(STRINGS[l][k], k); assert.equal(vars(STRINGS[l][k]), vars(v), k); } }
});
test('QR scan marks once, rejects old, forged and foreign codes', () => {
  const { s, at } = setup(), sid = open(at);
  const token = studentToken(s, '220001', T);
  assert.equal(at('ta1', 'scan', { session: sid, token }).duplicate, false);
  assert.equal(at('ta1', 'scan', { session: sid, token }).duplicate, true);
  assert.throws(() => at('ta1', 'scan', { session: sid, token }, T + 120_000), code('expired_qr'));
  assert.throws(() => at('ta1', 'scan', { session: sid, token: token.replace('220001', '220002') }), code('bad_qr'));
  assert.equal(at('ta1', 'scan', { session: sid, token: studentToken(s, '220020', T) }).pending, true);
  assert.throws(() => at('ta1', 'markId', { session: sid, student: '999999' }), code('unknown_id'));
});
test('students cannot do staff work or see others', () => {
  const { at } = setup();
  assert.throws(() => at('220001', 'gradebook', { course: 'c1' }), code('forbidden'));
  assert.throws(() => at('220001', 'startSession', { course: 'c1', section: 'x1' }), code('forbidden'));
  assert.throws(() => at('220001', 'setScore', { item: 'g2', student: '220001', score: 10 }), code('forbidden'));
  assert.throws(() => at('220020', 'myCourse', { course: 'c2' }), code('forbidden'));
  assert.equal(at('220001', 'myCourse', { course: 'c1' }).items.find(i => i.id === 'g3').score, null);
});
test('self check-in: rotating code, limited tries', () => {
  const { s, at } = setup(), sid = open(at), good = sessionCode(s, sid, Math.floor(T / CODE_WINDOW));
  assert.equal(at('220020', 'selfCheckIn', { code: good }).pending, true);
  assert.ok(at('220001', 'selfCheckIn', { code: good }).course);
  for (let i = 0; i < 5; i++) assert.equal(at('220002', 'selfCheckIn', { code: 'nope' }).wrong, true);
  assert.throws(() => at('220002', 'selfCheckIn', { code: good }), code('too_many'));
});
test('closing marks absentees; warnings need human approval; excuse removes the absence', () => {
  const { at } = setup(), sid = open(at);
  at('ta1', 'markMany', { session: sid, ids: '220001\n220002' });
  assert.equal(at('ta1', 'closeSession', { session: sid }).absent, 10);
  assert.throws(() => at('ta1', 'markId', { session: sid, student: '220003' }), code('closed'));
  const w = at('ta1', 'warnings', { course: 'c1' }).students.find(v => v.id === '220005');
  assert.deepEqual([w.absences, w.level, w.approved], [3, 1, false]);
  at('ta1', 'approveWarning', { course: 'c1', student: '220005' });
  assert.throws(() => at('ta1', 'approveWarning', { course: 'c1', student: '220001' }), code('not_eligible'));
  at('220005', 'excuse', { session: sid, message: 'سبب' });
  const r = at('ta1', 'requests').find(v => v.student === '220005');
  at('ta1', 'answer', { request: r.id, accept: true });
  assert.equal(at('220005', 'myCourse', { course: 'c1' }).absences, 2);
});
test('grades stay hidden until published; bad input is reported', () => {
  const { at } = setup();
  const r = at('ta1', 'pasteScores', { item: 'g3', lines: '220001\t9\n220002 11\nxxx 3\n220003,7.5\n220004' });
  assert.equal(r.done, 2); assert.deepEqual(r.errors.map(e => e.code), ['bad_score', 'unknown_id', 'bad_score']);
  at('ta1', 'publish', { item: 'g3', value: true });
  assert.equal(at('220001', 'myCourse', { course: 'c1' }).items.find(i => i.id === 'g3').score, 9);
  assert.ok(at('220001', 'notes').some(n => n.key === 'n_published'));
  at('220001', 'object', { item: 'g3', message: 'x' });
  assert.throws(() => at('220001', 'object', { item: 'g3', message: 'x' }), code('already'));
  assert.throws(() => at('ta1', 'setScore', { item: 'g1', student: '220001', score: 1 }), code('auto_item'));
});
test('SIS import validates every row', () => {
  const { at } = setup();
  const r = at('ta1', 'importRoster', { course: 'c1', section: 'x1', csv: 'id,name\n330001,طالب جديد\n220001,x\n220015,y\nab,z\n330002,' });
  assert.equal(r.added, 1); assert.deepEqual(r.errors.map(e => e.code), ['duplicate', 'other_section', 'bad_id', 'empty']);
});
test('CSV neutralises formulas', () => assert.ok(csv([['=1+1', 'a"b']]).includes('"\'=1+1","a""b"')));

test('professor approves grades; import never overwrites silently', () => {
  const s = emptyState('k'); s.users.push({ id: 'own', name: 'O', role: 'ta', owner: true });
  const t = Date.now(), c = run(s, 'own', 'createCourse', { name: 'C', faculty: 'ai', term: 'T' }, t).id;
  const x = run(s, 'own', 'addSection', { course: c, name: 'S', room: 'R', day: 1, time: '09:00', taId: 'sec.ta', taName: 'T' }, t).id;
  run(s, 'own', 'importRoster', { course: c, section: x, csv: '100001,A\n100002,B' }, t);
  run(s, 'own', 'setProfessor', { course: c, id: 'dr.one', name: 'D' }, t);
  const a = run(s, 'sec.ta', 'addAssessment', { course: c, name: 'Q1', max: 10, kind: 'quiz' }, t).id;
  run(s, 'sec.ta', 'setScore', { item: a, student: '100001', score: 7 }, t);
  const rows = [['100001', '9'], ['100002', '8'], ['100002', '8'], ['999999', '1'], ['100002', '11']];
  assert.deepEqual(run(s, 'sec.ta', 'previewScores', { item: a, rows }, t).map(r => r.state), ['conflict', 'new', 'duplicate', 'unknown_id', 'duplicate']);
  assert.deepEqual(run(s, 'sec.ta', 'importScores', { item: a, rows }, t), { done: 1, skipped: 4 });
  assert.equal(run(s, '100001', 'myGrades', {}, t)[0].items[0].score, null);
  assert.throws(() => run(s, 'sec.ta', 'publish', { item: a, value: true }, t), { code: 'prof_only' });
  run(s, 'sec.ta', 'submitGrades', { item: a }, t);
  assert.equal(run(s, 'dr.one', 'home', {}, t).attention[0].kind, 'approve');
  assert.throws(() => run(s, 'dr.one', 'startSession', { course: c, section: x }, t), { code: 'forbidden' });
  run(s, 'dr.one', 'publish', { item: a, value: true, at: t + 1000 }, t);
  assert.equal(run(s, '100001', 'myGrades', {}, t)[0].items[0].published, false);
  assert.equal(run(s, '100001', 'myGrades', {}, t + 2000)[0].items[0].score, 7);
  assert.throws(() => run(s, 'sec.ta', 'setScore', { item: a, student: '100001', score: 10 }, t + 2000), { code: 'locked' });
  run(s, 'dr.one', 'setScore', { item: a, student: '100001', score: 10 }, t + 2000);
  assert.ok(run(s, 'dr.one', 'history', { course: c }, t).some(e => e.from === 7 && e.to === 10));
  run(s, '100001', 'addTask', { title: 'x' }, t);
  assert.throws(() => run(s, '100002', 'toggleTask', { task: s.tasks[0].id }, t), { code: 'not_found' });
  assert.throws(() => run(s, '100001', 'history', { course: c }, t), { code: 'forbidden' });
});

test('student and assistant: chat, work, quiz, office hours, make-up, late rule, join', () => {
  const s = emptyState('k'); s.users.push({ id: 'own', name: 'O', role: 'ta', owner: true });
  const t = Date.UTC(2027, 0, 3, 9), at = (u, n, a, now = t) => run(s, u, n, a, now);
  const c = at('own', 'createCourse', { name: 'C', faculty: 'ai' }).id;
  const x = at('own', 'addSection', { course: c, name: 'A', room: 'R', day: 1, time: '09:00', taId: 'ta.one', taName: 'One' }).id;
  const y = at('own', 'addSection', { course: c, name: 'B', room: 'R', day: 2, time: '09:00', taId: 'ta.two', taName: 'Two' }).id;
  at('own', 'importRoster', { course: c, section: x, csv: '100001,A\n100002,B' });
  at('own', 'importRoster', { course: c, section: y, csv: '100003,C' });
  // Chat is private to the student and their own assistant.
  const dm = `d:${c}:100001`;
  at('100001', 'send', { thread: dm, message: 'hi' });
  assert.equal(at('ta.one', 'me').chats, 1);
  for (const who of ['100002', 'ta.two']) assert.throws(() => at(who, 'thread', { thread: dm }), { code: 'forbidden' });
  at('ta.one', 'markRead', { thread: dm }, t + 1);
  assert.equal(at('100001', 'thread', { thread: dm }).messages[0].seen, true);
  at('ta.one', 'chatMode', { thread: `g:${c}:${x}`, taOnly: true });
  assert.throws(() => at('100001', 'send', { thread: `g:${c}:${x}`, message: 'x' }), { code: 'ta_only' });
  // Assignment.
  const hw = at('ta.one', 'createWork', { course: c, mode: 'assignment', name: 'HW', max: 10, close: t + 1000 }).id;
  at('100001', 'submitWork', { item: hw, message: 'done' });
  assert.throws(() => at('100002', 'submitWork', { item: hw, message: 'late' }, t + 5000), { code: 'deadline' });
  at('ta.one', 'grade', { item: hw, student: '100001', score: 9, feedback: 'good' });
  assert.equal(at('100001', 'assignment', { item: hw }).score, null);
  // Quiz: the answers never reach the student before the end.
  const q = at('ta.one', 'createWork', { course: c, mode: 'quiz', name: 'Q', max: 10, close: t + 3600000, minutes: 10, questions: [{ text: '1', options: ['a', 'b'], correct: 1 }, { text: '2', options: ['a', 'b'], correct: 0 }] }).id;
  at('100001', 'startQuiz', { item: q });
  const view = at('100001', 'quiz', { item: q });
  assert.equal(view.state, 'running'); assert.ok(view.questions.every(v => v.correct === undefined));
  at('100001', 'answerQuiz', { item: q, answers: [1, 1] });
  assert.throws(() => at('100001', 'answerQuiz', { item: q, answers: [1, 0] }), { code: 'already' });
  assert.equal(at('ta.one', 'quiz', { item: q }).students[0].score, 5);
  at('100002', 'startQuiz', { item: q });
  assert.throws(() => at('100002', 'answerQuiz', { item: q, answers: [1, 0] }, t + 11 * 60000), { code: 'deadline' });
  // Office hours.
  at('ta.one', 'addSlots', { date: '2027-01-05', time: '10:00', minutes: 15, count: 2, place: 'Office' });
  const slots = at('100001', 'slots'); assert.equal(slots.length, 2);
  at('100001', 'bookSlot', { slot: slots[0].id });
  assert.throws(() => at('100002', 'bookSlot', { slot: slots[0].id }), { code: 'taken' });
  assert.equal(at('100002', 'slots').length, 1);
  assert.equal(at('100003', 'slots').length, 0);
  // Make-up: attending section B counts only after approval.
  const sb = at('ta.two', 'startSession', { course: c, section: y }).id;
  assert.equal(at('ta.two', 'markId', { session: sb, student: '100001' }).pending, true);
  const sa = at('ta.one', 'startSession', { course: c, section: x }).id;
  at('ta.one', 'closeSession', { session: sa });
  assert.equal(at('100001', 'myCourse', { course: c }).absences, 1);
  at('ta.one', 'decideMakeup', { makeup: at('ta.one', 'pending').makeups[0].id, accept: true });
  assert.equal(at('100001', 'myCourse', { course: c }).absences, 0);
  // Every two lates make one absence.
  at('own', 'setLateRule', { course: c, late: 2 });
  for (const n of [1, 2]) { const id = at('ta.one', 'startSession', { course: c, section: x }, t + n * 7 * 864e5).id; at('ta.one', 'markId', { session: id, student: '100002', status: 'late' }); at('ta.one', 'closeSession', { session: id }, t + n * 7 * 864e5); }
  assert.equal(at('100002', 'myCourse', { course: c }).absences, 2);
  // Join by code never takes over an existing password.
  const { code: join } = at('ta.one', 'sectionCode', { course: c, section: x });
  assert.throws(() => at('ta.two', 'sectionCode', { course: c, section: x }), { code: 'forbidden' });
  s.users.find(u => u.id === '100003').pass = 'kept';
  requestJoin(s, { code: join, id: '100009', name: 'New', pass: 'p' }, t);
  at('ta.one', 'decideJoin', { join: at('ta.one', 'pending').joins[0].id, accept: true });
  assert.equal(s.users.find(u => u.id === '100009').pass, 'p');
  assert.throws(() => requestJoin(s, { code: 'NOPE', id: '1', name: 'n' }, t), { code: 'bad_join' });
  // A student from the imported list registers into their own section with an email.
  requestJoin(s, { code: join, id: '100002', name: 'Not B', email: ' B@Demo.test ', pass: 'q' }, t);
  const ask = at('ta.one', 'pending').joins[0];
  assert.deepEqual([ask.listed, ask.name, ask.email], ['B', 'Not B', 'b@demo.test']);
  at('ta.one', 'decideJoin', { join: ask.id, accept: true });
  const b = s.users.find(u => u.id === '100002');
  assert.deepEqual([b.name, b.pass, b.email], ['B', 'q', 'b@demo.test']);
  // One email, one account; an account with a password is never registered again.
  assert.throws(() => requestJoin(s, { code: join, id: '100010', name: 'n', email: 'b@demo.test', pass: 'r' }, t), { code: 'email_taken' });
  assert.throws(() => requestJoin(s, { code: join, id: '100002', name: 'n', email: 'x@demo.test', pass: 'r' }, t), { code: 'has_account' });
  assert.throws(() => requestJoin(s, { code: join, id: '100011', name: 'n', email: 'nope', pass: 'r' }, t), { code: 'bad_email' });
});

test('a new assistant needs the owner; one email, one account', () => {
  const s = emptyState('k'); s.users.push({ id: 'own', name: 'O', role: 'ta', owner: true, email: 'own@demo.test' }, { id: 'ta.x', name: 'X', role: 'ta' });
  assert.throws(() => requestTa(s, { name: 'n', email: 'not-an-email' }, 1), { code: 'bad_email' });
  assert.throws(() => requestTa(s, { name: 'n', email: ' OWN@Demo.test ' }, 1), { code: 'email_taken' });
  requestTa(s, { name: 'N', email: 'New.TA@demo.test', pass: 'p' }, 1);
  const { id } = s.signups[0];
  assert.throws(() => run(s, 'ta.x', 'decideTa', { id, accept: true }, 1), { code: 'forbidden' });
  run(s, 'own', 'decideTa', { id, accept: true }, 1);
  const u = s.users.find(v => v.id === id);
  assert.deepEqual([u.role, u.email, u.pass], ['ta', 'new.ta@demo.test', 'p']);
});
