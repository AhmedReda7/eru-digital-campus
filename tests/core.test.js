import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as core from '../public/core.js';
import { STRINGS, LANGS, knownLang, reminder } from '../public/i18n.js';

const { run, emptyState, signUp, sha256, qrToken, joinCode, parseStudents, cleanWhatsapp, sheetData, dueReminders, wallClock } = core;
const code = c => e => e.code === c;
const T = Date.UTC(2026, 11, 31, 8, 20); // Thursday 10:20 in Cairo

function setup() {
  const s = emptyState('secret');
  const person = (role, name, email, studentId) => signUp(s, { role, name, email, studentId, pass: {} });
  const ta = person('ta', 'Ahmed', 'ta@eru.test'), other = person('ta', 'Mona', 'mona@eru.test');
  const stu = person('student', 'Mariam', 'm@eru.test', '900001');
  const at = (user, name, args) => run(s, user, name, args, T);
  const course = at(ta, 'createCourse', { name: 'DS', groupLink: 'chat.whatsapp.com/Abc123', whatsapp: '01012345678' }).id;
  at(ta, 'addStudents', { course, text: '900001 Mariam Adel\n900002 Youssef' });
  at(ta, 'saveItem', { course, name: 'Quiz 1', max: '10' });
  const view = () => at(ta, 'course', { course });
  return { s, at, ta, other, stu, course, person, view, item: view().items[0].id };
}

test('sha256 matches node', () => { for (const v of ['', 'abc', 'أهلا '.repeat(40)]) assert.equal(sha256(v), createHash('sha256').update(v).digest('hex')); });

test('every word exists in both languages with the same blanks', () => {
  const blanks = v => (v.match(/\{\w+\}/g) || []).sort().join();
  assert.deepEqual(Object.keys(STRINGS), LANGS.map(l => l[0]));
  for (const l of ['en']) {
    assert.deepEqual(Object.keys(STRINGS[l]).sort(), Object.keys(STRINGS.ar).sort());
    for (const [k, v] of Object.entries(STRINGS.ar)) assert.equal(blanks(STRINGS[l][k]), blanks(v), `${l} ${k}`);
  }
});

test('student lists are read in either order, with Arabic digits, and bad lines are reported', () => {
  const r = parseStudents('900001 Ahmed Ali\nMona Sami\t900002\n٣، 900003, Omar\nno id here\n900004');
  assert.deepEqual(r.list, [{ id: '900001', name: 'Ahmed Ali' }, { id: '900002', name: 'Mona Sami' }, { id: '900003', name: 'Omar' }]);
  assert.deepEqual(r.bad, ['no id here', '900004']);
});

test('WhatsApp accepts a username or a number, and only real group links', () => {
  assert.equal(cleanWhatsapp('@Eng.Ahmed_7'), 'eng.ahmed_7');
  assert.equal(cleanWhatsapp('010 1234 5678'), '201012345678');
  assert.equal(cleanWhatsapp('https://wa.me/+201012345678'), '201012345678');
  assert.equal(cleanWhatsapp(''), '');
  for (const bad of ['ab', 'a b c', '12', 'x"><script>']) assert.throws(() => cleanWhatsapp(bad), code('bad_whatsapp'), bad);
  const { at, ta, course, view } = setup();
  assert.equal(view().groupLink, 'https://chat.whatsapp.com/Abc123');
  for (const link of ['https://evil.example/x', 'javascript:alert(1)', 'https://chat.whatsapp.com.evil.test/a']) assert.throws(() => at(ta, 'saveCourse', { course, name: 'DS', groupLink: link }), code('bad_group'), link);
});

test('accounts: one per email and one per student ID', () => {
  const { s, person } = setup();
  assert.throws(() => person('ta', 'x', 'TA@eru.test'), code('email_taken'));
  assert.throws(() => person('student', 'x', 'z@eru.test', '900001'), code('id_taken'));
  assert.throws(() => person('admin', 'x', 'z@eru.test'), code('bad_input'));
  assert.throws(() => person('student', 'x', 'bad'), code('bad_email'));
  assert.equal(s.users.length, 3);
});

test('timetable: each role has its own kinds, periods can be edited, empty boxes are cleared', () => {
  const { at, ta, stu } = setup();
  assert.deepEqual(at(ta, 'me').periods.map(p => `${p.from}-${p.to}`), ['09:00-10:30', '10:30-12:00', '12:00-12:30', '12:30-15:00']);
  at(ta, 'saveSlot', { day: 6, period: 'p1', kind: 'section', course: 'DS', building: 'B', lab: '3' });
  at(ta, 'saveSlot', { day: 6, period: 'p2', kind: 'office' });
  assert.throws(() => at(ta, 'saveSlot', { day: 6, period: 'p3', kind: 'lecture', course: 'x' }), code('bad_input'));
  assert.throws(() => at(stu, 'saveSlot', { day: 6, period: 'p1', kind: 'office' }), code('bad_input'));
  assert.throws(() => at(ta, 'saveSlot', { day: 5, period: 'p1', kind: 'office' }), code('bad_input')); // Friday
  at(stu, 'saveSlot', { day: 0, period: 'p1', kind: 'lecture', course: 'AI' });
  assert.deepEqual(at(ta, 'me').schedule['6:p1'], { kind: 'section', course: 'DS', building: 'B', lab: '3' });
  const p = at(ta, 'me').periods;
  assert.throws(() => at(ta, 'savePeriods', { periods: [p[0], { ...p[1], from: '10:00' }] }), code('overlap'));
  assert.throws(() => at(ta, 'savePeriods', { periods: [{ from: '12:00', to: '11:00' }] }), code('bad_time'));
  at(ta, 'savePeriods', { periods: [{ ...p[0], to: '10:00' }, { from: '15:00', to: '16:00' }] });
  const me = at(ta, 'me');
  assert.equal(me.periods.length, 2);
  assert.deepEqual(Object.keys(me.schedule), ['6:p1']); // p2 went with its period
  at(ta, 'saveSlot', { day: 6, period: 'p1', kind: '' });
  assert.deepEqual(at(ta, 'me').schedule, {});
});

test('a course is reached only by its assistants; a colleague joins with the code', () => {
  const { s, at, ta, other, stu, course, view, item } = setup();
  for (const [who, name, args] of [[other, 'course', { course }], [other, 'attend', { course, week: 1, student: '900001' }], [other, 'score', { course, item, student: '900001', score: 1 }], [other, 'addStudents', { course, text: '1234 x' }], [other, 'scan', { course, token: 'x' }], [other, 'unlink', { course, student: '900001' }]]) assert.throws(() => at(who, name, args), code('forbidden'), name);
  for (const [name, args] of [['createCourse', { name: 'x' }], ['joinCourse', { code: view().code }], ['attend', { course, week: 1, student: '900001' }], ['score', { course, item, student: '900001', score: 10 }], ['confirm', { course, student: '900001' }], ['removeStudent', { course, student: '900002' }]]) assert.throws(() => at(stu, name, args), code('forbidden'), name);
  assert.throws(() => at(other, 'joinCourse', { code: 'nope' }), code('bad_code'));
  at(other, 'joinCourse', { code: view().code.toLowerCase() });
  assert.equal(view().tas.length, 2);
  assert.equal(at(other, 'course', { course }).whatsapp, ''); // each assistant has their own contact
  assert.equal(joinCode(s, s.courses[0]), view().code);
  assert.throws(() => at(ta, 'constructor', {}), code('bad_input'));
});

test('a student sees only their own grades, and only after an assistant confirms them', () => {
  const { at, ta, stu, course, view, item, person } = setup();
  at(ta, 'score', { course, item, student: '900001', score: '٨٫٥' });
  at(ta, 'score', { course, item, student: '900002', score: 3 });
  let mine = at(stu, 'course', { course });
  assert.equal(mine.confirmed, false);
  assert.equal(mine.items, undefined);
  assert.equal(mine.weeks, undefined);
  assert.equal(view().students[0].status, 'waiting');
  assert.equal(view().students[0].email, 'm@eru.test');
  at(ta, 'confirm', { course, student: '900001' });
  mine = at(stu, 'course', { course });
  assert.deepEqual(mine.items, [{ name: 'Quiz 1', max: 10, score: 8.5 }]);
  assert.equal(JSON.stringify(mine).includes('Youssef'), false);
  assert.equal(mine.tas[0].whatsapp, '201012345678');
  const stranger = person('student', 'Nour', 'n@eru.test', '900009');
  assert.throws(() => at(stranger, 'course', { course }), code('forbidden'));
  assert.deepEqual(at(stranger, 'courses'), []);
});

test('the QR code is fixed, cannot be forged, and scanning it confirms the account', () => {
  const { s, at, ta, stu, course, view } = setup();
  const token = at(stu, 'me').qr;
  assert.equal(token, qrToken(s, '900001'));
  assert.deepEqual(at(ta, 'scan', { course, token }), { id: '900001', inCourse: true, name: 'Mariam Adel' });
  for (const bad of [token.replace('900001', '900002'), 'ERU.900001.0000000000000000', 'hello', token + '.x']) assert.throws(() => at(ta, 'scan', { course, token: bad }), code('bad_qr'), bad);
  assert.equal(view().students[0].status, 'waiting');
  at(ta, 'attend', { course, week: 2, student: '900001', via: 'qr' });
  assert.equal(view().students[0].status, 'ok');
  assert.equal(at(stu, 'course', { course }).attended, 1);
  assert.equal(at(stu, 'me').qr, token);
});

test('attendance, bonus and minus by week', () => {
  const { at, ta, course, view } = setup();
  const who = { course, week: 3, student: '900001' };
  at(ta, 'attend', who);
  at(ta, 'attend', who);
  at(ta, 'adjust', { ...who, kind: 'bonus', amount: 2 });
  at(ta, 'adjust', { ...who, kind: 'minus' });
  assert.deepEqual(view().students[0].weeks, { 3: { present: true, bonus: 2, minus: 1 } });
  at(ta, 'adjust', { ...who, kind: 'minus', amount: -5 });
  assert.equal(view().students[0].weeks[3].minus, 0);
  at(ta, 'attend', { ...who, present: false });
  assert.equal(view().students[0].weeks[3].present, false);
  for (const bad of [{ week: 0 }, { week: 17 }, { week: '3' }]) assert.throws(() => at(ta, 'attend', { ...who, ...bad }), code('bad_input'));
  assert.throws(() => at(ta, 'adjust', { ...who, kind: 'extra' }), code('bad_input'));
  assert.throws(() => at(ta, 'adjust', { ...who, kind: 'bonus', amount: 500 }), code('bad_input'));
  assert.throws(() => at(ta, 'attend', { ...who, student: '123456' }), code('not_in_course'));
});

test('grade items and scores are checked', () => {
  const { at, ta, course, view, item } = setup();
  const put = score => at(ta, 'score', { course, item, student: '900001', score });
  for (const bad of ['', 'x', -1, 11, '1e3', Infinity]) assert.throws(() => put(bad), code('bad_score'), String(bad));
  put('10');
  assert.throws(() => at(ta, 'saveItem', { course, item, name: 'Quiz 1', max: 5 }), code('max_low'));
  assert.throws(() => at(ta, 'saveItem', { course, name: 'quiz 1' }), code('item_exists'));
  assert.throws(() => at(ta, 'saveItem', { course, name: 'P', max: 'abc' }), code('bad_max'));
  at(ta, 'saveItem', { course, name: 'Project' });
  assert.equal(view().items[1].max, null);
  at(ta, 'removeItem', { course, item });
  assert.deepEqual(view().students[0].scores, {});
});

test('removing a student or an account', () => {
  const { s, at, ta, other, stu, course, view, item, person } = setup();
  at(ta, 'attend', { course, week: 1, student: '900001', via: 'qr' });
  at(ta, 'score', { course, item, student: '900001', score: 7 });
  // A second assistant cannot delete an account the first has confirmed.
  const second = at(other, 'createCourse', { name: 'X' }).id;
  at(other, 'addStudents', { course: second, text: '900001 M' });
  assert.equal(at(other, 'unlink', { course: second, student: '900001' }).kept, true);
  assert.ok(s.users.some(u => u.id === stu));
  assert.equal(at(ta, 'unlink', { course, student: '900001' }).kept, false);
  assert.throws(() => at(stu, 'me'), code('auth'));
  assert.equal(view().students[0].status, 'none');
  assert.equal(view().students[0].scores[item], 7); // the grades stay
  person('student', 'Mariam', 'again@eru.test', '900001');
  at(ta, 'removeStudent', { course, student: '900001' });
  assert.deepEqual(view().students.map(p => p.id), ['900002']);
  assert.equal(s.courses[0].scores[item]['900001'], undefined);
  assert.equal(s.courses[0].att['900001'], undefined);
});

test('the sheet has both tabs, the assistants as editors, and no formulas', () => {
  const { s, at, ta, other, course, view, item } = setup();
  at(other, 'joinCourse', { code: view().code });
  at(ta, 'addStudents', { course, text: '900003 =HYPERLINK' });
  at(ta, 'attend', { course, week: 1, student: '900001' });
  at(ta, 'adjust', { course, week: 1, student: '900001', kind: 'bonus', amount: 2 });
  at(ta, 'score', { course, item, student: '900001', score: 9 });
  const d = sheetData(s, s.courses[0], k => k);
  assert.deepEqual(d.editors, ['ta@eru.test', 'mona@eru.test']);
  assert.deepEqual(d.tabs.map(x => x.name), ['grades', 'attendance']);
  assert.deepEqual(d.tabs[0].header, ['ID', 'name', 'Quiz 1 (10)', 'total']);
  assert.deepEqual(d.tabs[0].rows[0], ['900001', 'Mariam Adel', 9, 9]);
  assert.equal(d.tabs[0].rows[2][1], "'=HYPERLINK");
  assert.equal(d.tabs[1].header.length, 2 + 16 + 4);
  assert.deepEqual(d.tabs[1].rows[0].slice(-4), [1, 2, 0, 3]);
  for (const tab of d.tabs) for (const row of tab.rows) assert.equal(row.length, tab.header.length);
});

test('reminders ring once before a filled period, in Cairo time, and never for empty ones', () => {
  const { s, at, ta, stu } = setup();
  assert.deepEqual(wallClock(T), { date: '2026-12-31', day: 4, minutes: 10 * 60 + 20 });
  at(ta, 'saveSlot', { day: 4, period: 'p2', kind: 'section', course: 'DS', building: 'B', lab: '3' });
  at(stu, 'saveSlot', { day: 4, period: 'p2', kind: 'lecture', course: 'AI' });
  const user = id => s.users.find(u => u.id === id);
  assert.deepEqual(dueReminders(s, T), []); // notifications off, no phone
  for (const id of [ta, stu]) { user(id).notify = true; user(id).push = [{ endpoint: 'x' }]; }
  user(stu).notify = false;
  assert.deepEqual(dueReminders(s, T - 5 * 60_000), []); // 15 minutes early
  const due = dueReminders(s, T);
  assert.deepEqual(due.map(d => [d.user, d.from, d.left]), [[ta, '10:30', 10]]);
  assert.deepEqual(dueReminders(s, T + 5 * 60_000), []); // already rung
  assert.equal(reminder('en', due[0]).title, 'Section DS in 10 minutes');
  assert.match(reminder('ar', due[0]).body, /10:30 ص · مبنى B · لاب 3/);
  assert.equal(reminder('en', { ...due[0], left: 0 }).title, 'Section DS now');
  // Russian is paused: an account that chose it reads as English.
  assert.equal(reminder('ru', { ...due[0], left: 0 }).title, 'Section DS now');
  assert.deepEqual(['ar', 'en', 'ru', 'xx', null].map(knownLang), ['ar', 'en', 'en', 'ar', 'ar']);
});

test('a day off or a research day shows nothing and never rings, and only an assistant sets one', () => {
  const { s, at, ta, stu } = setup();
  at(ta, 'saveSlot', { day: 4, period: 'p2', kind: 'office' });
  for (const args of [{ day: 5, type: 'off' }, { day: 4, type: 'holiday' }, { day: 4 }]) assert.throws(() => at(ta, 'saveDay', args), code('bad_input'), JSON.stringify(args));
  assert.throws(() => at(stu, 'saveDay', { day: 4, type: 'off' }), code('forbidden'));
  at(ta, 'saveDay', { day: 4, type: 'research' });
  assert.deepEqual(at(ta, 'me').days, { 4: 'research' });
  Object.assign(s.users.find(u => u.id === ta), { notify: true, push: [{ endpoint: 'x' }] });
  assert.deepEqual(dueReminders(s, T), []); // 10 minutes before p2 on a Thursday
  at(ta, 'saveDay', { day: 4, type: '' });
  assert.deepEqual(at(ta, 'me').days, {});
  assert.deepEqual(at(ta, 'me').schedule['4:p2'], { kind: 'office' }); // what was written is back
  assert.equal(dueReminders(s, T).length, 1);
});

test('a student sees the weeks of their own assistants only, and only once confirmed', () => {
  const { at, ta, other, stu, course, person } = setup();
  at(ta, 'saveSlot', { day: 6, period: 'p1', kind: 'section', course: 'DS', building: 'B', lab: '3' });
  at(ta, 'saveSlot', { day: 0, period: 'p1', kind: 'office' });
  at(ta, 'saveDay', { day: 0, type: 'off' });
  at(other, 'createCourse', { name: 'Graphics' }); // Mariam is not in it
  assert.deepEqual(at(stu, 'taSchedules'), { tas: [], waiting: true });
  at(ta, 'confirm', { course, student: '900001' });
  const seen = at(stu, 'taSchedules');
  assert.equal(seen.waiting, false);
  assert.deepEqual(seen.tas.map(x => [x.name, x.courses, x.days, Object.keys(x.schedule)]), [['Ahmed', ['DS'], { 0: 'off' }, ['6:p1']]]);
  assert.deepEqual(Object.keys(seen.tas[0]).sort(), ['courses', 'days', 'id', 'name', 'periods', 'schedule']); // no email, nothing else
  assert.throws(() => at(ta, 'taSchedules'), code('forbidden'));
  const outsider = person('student', 'Sara', 'sara@eru.test', '900009');
  assert.deepEqual(at(outsider, 'taSchedules'), { tas: [], waiting: false });
  at(ta, 'removeStudent', { course, student: '900001' });
  assert.deepEqual(at(stu, 'taSchedules').tas, []);
});
