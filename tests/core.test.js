import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as core from '../public/core.js';
import { STRINGS, LANGS, knownLang, reminder } from '../public/i18n.js';

const { run, emptyState, signUp, adminAccount, sameName, sha256, qrToken, joinCode, parseStudents, cleanWhatsapp, sheetData, dueReminders, nextReminder, wallClock } = core;
const code = c => e => e.code === c;
const T = Date.UTC(2026, 11, 31, 8, 20); // Thursday 10:20 in Cairo

function setup() {
  const s = emptyState('secret'), admin = adminAccount(s);
  const at = (user, name, args) => run(s, user, name, args, T);
  // Someone who signs up, and someone the admin has let in as well.
  const ask = (role, name, email, number, more) => signUp(s, { role, name, email, studentId: number, staffId: number ?? String(700000 + s.users.length), pass: {}, ...more }, T);
  const person = (...of) => { const id = ask(...of); at(admin, 'decide', { ids: [id], approve: true }); at(id, 'begin'); return id; };
  const ta = person('ta', 'Ahmed Samy', 'ta@eru.test'), other = person('ta', 'Mona Adel', 'mona@eru.test');
  const stu = person('student', 'Mariam Adel', 'm@eru.test', '900001');
  const course = at(ta, 'createCourse', { name: 'DS', groupLink: 'chat.whatsapp.com/Abc123', whatsapp: '01012345678' }).id;
  at(ta, 'addStudents', { course, text: '900001 Mariam Adel\n900002 Youssef Ibrahim' });
  at(ta, 'saveItem', { course, name: 'Quiz 1', max: '10' });
  const view = () => at(ta, 'course', { course });
  return { s, at, admin, ask, ta, other, stu, course, person, view, item: view().items[0].id };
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

test('accounts: a full name, one per email and one per ID, for students and assistants apart', () => {
  const { s, at, ask, ta, stu } = setup();
  assert.throws(() => ask('ta', 'X Y', 'TA@eru.test'), code('email_taken'));
  assert.throws(() => ask('student', 'X Y', 'z@eru.test', '900001'), code('id_taken'));
  assert.throws(() => ask('ta', 'X Y', 'z@eru.test', '700001'), code('id_taken'));
  assert.throws(() => ask('admin', 'X Y', 'z@eru.test'), code('bad_input'));
  assert.throws(() => ask('student', 'X Y', 'bad'), code('bad_email'));
  for (const [role, number] of [['student', undefined], ['student', 'abc'], ['ta', ''], ['ta', 'no digits']]) assert.throws(() => ask(role, 'X Y', 'z@eru.test', number ?? null), code('bad_id'), `${role} ${number}`);
  for (const name of ['Mariam', ' Mariam ', '']) assert.throws(() => ask('student', name, 'z@eru.test', '900009'), e => ['full_name', 'empty'].includes(e.code), name);
  assert.equal(s.users.length, 4); // the admin and three people
  assert.deepEqual([at(ta, 'me').staffId, at(ta, 'me').studentId, at(stu, 'me').staffId, at(stu, 'me').studentId], ['700001', undefined, undefined, '900001']);
  ask('ta', 'X Y', 'z@eru.test', '900001'); // a student's number is nothing to an assistant's
});

test('a new account waits for the admin, and can do nothing until then', () => {
  const { s, at, admin, ask, ta, course, view } = setup();
  const student = ask('student', 'Youssef Khaled', 'y@eru.test', '900002'), tutor = ask('ta', 'Salma Tarek', 'salma@eru.test', '٧٠٠٠٠٩');
  assert.deepEqual([at(student, 'me').state, at(tutor, 'me').state, at(tutor, 'me').staffId], ['pending', 'pending', '700009']);
  assert.equal(at(student, 'me').qr, undefined); // a signed code for an ID is given only to whoever was let in with it
  for (const [who, name, args] of [[student, 'courses'], [student, 'course', { course }], [student, 'requestJoin', { code: view().studentCode }], [student, 'saveSlot', { day: 6, period: 'p1', kind: 'lecture', course: 'AI' }], [student, 'taSchedules'], [student, 'begin'],
    [tutor, 'createCourse', { name: 'X' }], [tutor, 'joinCourse', { code: view().code }], [tutor, 'course', { course }]]) assert.throws(() => at(who, name, args), code('pending'), name);
  at(student, 'setPrefs', { lang: 'en' }); // its language is the one thing it may choose
  assert.equal(at(student, 'me').lang, 'en');
  at(ta, 'confirm', { course, student: '900002' }); at(ta, 'confirm', { course, student: 'all' });
  assert.equal(view().students[1].status, 'none'); // the assistants do not hear of it yet, and cannot let it in

  assert.deepEqual(at(admin, 'accounts').map(({ at: when, ...rest }) => [rest, when]), [
    [{ id: student, role: 'student', name: 'Youssef Khaled', number: '900002', email: 'y@eru.test', clash: '', listed: 'Youssef Ibrahim', same: false }, T],
    [{ id: tutor, role: 'ta', name: 'Salma Tarek', number: '700009', email: 'salma@eru.test', clash: '' }, T]]);
  assert.deepEqual(at(admin, 'decide', { ids: [student, tutor], approve: true }), { left: [] });
  assert.deepEqual([at(student, 'me').state, at(tutor, 'me').state], ['new', 'new']); // approved, and not told yet
  assert.equal(at(student, 'me').qr, qrToken(s, '900002'));
  assert.equal(view().students[1].status, 'waiting'); // for an assistant to confirm
  assert.equal(at(tutor, 'createCourse', { name: 'X' }).id.length > 0, true);
  at(student, 'begin');
  assert.equal(at(student, 'me').state, '');
  assert.deepEqual(at(admin, 'accounts'), []);
  assert.deepEqual(s.audit.slice(-2).map(a => [a.by, a.what, a.user]), [['admin', 'approve', student], ['admin', 'approve', tutor]]);
});

test('only the admin answers, and the admin does nothing else', () => {
  const { at, admin, ask, ta, stu, course } = setup(), waiting = ask('student', 'Youssef Khaled', 'y@eru.test', '900002');
  for (const who of [ta, stu]) for (const [name, args] of [['accounts'], ['decide', { ids: [waiting], approve: true }]]) assert.throws(() => at(who, name, args), code('forbidden'), name);
  for (const [name, args] of [['accounts'], ['decide', { ids: [waiting], approve: true }]]) assert.throws(() => at(waiting, name, args), code('pending'), name);
  for (const [name, args] of [['courses'], ['course', { course }], ['gradebook', { course }], ['createCourse', { name: 'X' }], ['taSchedules'], ['begin'], ['saveSlot', { day: 6, period: 'p1', kind: 'office' }]]) assert.throws(() => at(admin, name, args), code('forbidden'), name);
  for (const args of [{ ids: waiting, approve: true }, { ids: [waiting] }, { ids: [waiting], approve: 'yes' }, {}]) assert.throws(() => at(admin, 'decide', args), code('bad_input'), JSON.stringify(args));
  // What is already answered, or never asked, is left alone.
  assert.deepEqual(at(admin, 'decide', { ids: [ta, stu, admin, 'u999'], approve: false }), { left: [] });
  assert.deepEqual([at(ta, 'me').state, at(stu, 'me').state], ['', '']);
});

test('a refused account stays out, and its owner may correct it and ask again', () => {
  const { s, at, admin, ask } = setup();
  const first = ask('student', 'Yousef Kaled', 'y@eru.test', '900020');
  assert.throws(() => ask('student', 'Youssef Khaled', 'y@eru.test', '900002'), code('email_taken')); // while it waits
  at(admin, 'decide', { ids: [first], approve: false });
  assert.deepEqual([at(first, 'me').state, at(first, 'me').qr], ['refused', undefined]);
  assert.throws(() => at(first, 'courses'), code('pending'));
  assert.deepEqual(at(admin, 'accounts'), []);
  s.logins.x = { user: first, until: T + 1e6 };
  const again = ask('student', 'Youssef Khaled', 'Y@eru.test', '900002');
  assert.deepEqual([s.users.filter(u => u.email === 'y@eru.test').map(u => u.id), s.logins.x], [[again], undefined]); // the old one is gone, with its sessions
  at(admin, 'decide', { ids: [again], approve: true });
  assert.equal(at(again, 'me').state, 'new');
});

test('of two that ask with one ID only one gets in, whatever is pressed', () => {
  const { at, admin, ask, view } = setup();
  const real = ask('student', 'Youssef Ibrahim', 'real@eru.test', '900002'), copy = ask('student', 'Someone Else', 'copy@eru.test', '900002'), third = ask('student', 'Nour Tarek', 'nour@eru.test', '900003');
  assert.deepEqual(at(admin, 'accounts').map(a => a.clash), ['twice', 'twice', '']);
  assert.deepEqual(at(admin, 'decide', { ids: [real, copy, third], approve: true }), { left: [real, copy] });
  assert.deepEqual(at(admin, 'accounts').map(a => a.id), [real, copy]);
  at(admin, 'decide', { ids: [real], approve: true });
  assert.deepEqual(at(admin, 'accounts').map(a => [a.id, a.clash]), [[copy, 'used']]);
  assert.deepEqual(at(admin, 'decide', { ids: [copy], approve: true }), { left: [copy] });
  at(admin, 'decide', { ids: [copy], approve: false });
  assert.deepEqual([at(real, 'me').state, at(copy, 'me').state, view().students[1].status], ['new', 'refused', 'waiting']);
});

test('one name written in two ways is still one name, for the hint beside a request', () => {
  for (const [a, b] of [['Mohamed Aly', 'Mohammed Ali'], ['Youssef Khaled Hassan', 'Yousef Khaled'], ['Mariam Adel (trial)', 'Maryam Adel Fathy'], ['Ahmed Abd El-Rahman', 'Ahmed Abdelrahman']]) assert.ok(sameName(a, b) && sameName(b, a), `${a} / ${b}`);
  for (const [a, b] of [['Mohamed Ali', 'Mahmoud Ali'], ['Mariam Adel', 'Marwan Adel'], ['Ali', 'Ali Hassan Omar'], ['Sara Mahmoud', 'Mahmoud Sara'], ['', '']]) assert.ok(!sameName(a, b), `${a} / ${b}`);
  const { at, admin, ask, course, view } = setup(), student = ask('student', 'Yousef Ibrahim Aly', 'y@eru.test', '900002');
  assert.deepEqual(at(admin, 'accounts').map(a => [a.listed, a.same]), [['Youssef Ibrahim', true]]);
  at(admin, 'decide', { ids: [student], approve: true });
  // Being let in opens no grades, even under the right name: an assistant confirms who it is.
  assert.equal(view().students[1].status, 'waiting');
  assert.equal(at(student, 'course', { course }).items, undefined);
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
  assert.deepEqual(mine.items, [{ id: item, name: 'Quiz 1', max: 10, score: 8.5, minus: 0 }]);
  assert.equal(JSON.stringify(mine).includes('Youssef'), false);
  assert.equal(mine.tas[0].whatsapp, '201012345678');
  const stranger = person('student', 'Nour Tarek', 'n@eru.test', '900009');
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
  assert.deepEqual(view().students[0].weeks, { 3: { present: true, bonus: 2, minus: 1, from: { bonus: 1 } } });
  at(ta, 'adjust', { ...who, kind: 'minus', amount: -5 });
  assert.equal(view().students[0].weeks[3].minus, 0);
  at(ta, 'attend', { ...who, present: false });
  assert.equal(view().students[0].weeks[3].present, false);
  for (const bad of [{ week: 0 }, { week: 13 }, { week: '3' }]) assert.throws(() => at(ta, 'attend', { ...who, ...bad }), code('bad_input'));
  for (const name of ['attend', 'adjust']) assert.throws(() => at(ta, name, { ...who, week: 6, kind: 'bonus' }), code('midterm_week'));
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
  person('student', 'Mariam Adel', 'again@eru.test', '900001');
  at(ta, 'removeStudent', { course, student: '900001' });
  assert.deepEqual(view().students.map(p => p.id), ['900002']);
  assert.equal(s.courses[0].scores[item]['900001'], undefined);
  assert.equal(s.courses[0].att['900001'], undefined);
});

test('names are written in English, whatever the language of the screen', () => {
  const { s, at, ask, ta, stu, course, view, item } = setup();
  const english = code('english');
  assert.throws(() => ask('ta', 'أحمد سامى', 'a@eru.test'), english);
  assert.throws(() => ask('student', 'Mariam مريم', 'n@eru.test', '900007'), english);
  for (const [name, args] of [['createCourse', { name: 'هياكل البيانات' }], ['saveCourse', { course, name: 'DS', courseCode: 'ع١' }], ['saveCourse', { course, name: '=DS' }],
    ['saveItem', { course, name: 'كويز' }], ['saveSlot', { day: 4, period: 'p2', kind: 'section', course: 'رسومات' }]]) assert.throws(() => at(ta, name, args), english, name);
  assert.throws(() => at(stu, 'saveSlot', { day: 4, period: 'p2', kind: 'lecture', course: 'ذكاء' }), english);
  assert.throws(() => at(ta, 'addStudents', { course, text: '900009 على حسن' }), english);
  assert.deepEqual(at(ta, 'addStudents', { course, text: '900009 على حسن\n900010 \u200fO\u2019Neil Sami\u200f' }), { added: 1, changed: 0, bad: [], foreign: ['900009 على حسن'] });
  assert.equal(view().students.at(-1).name, "O'Neil Sami");
  assert.equal(at(ta, 'saveItem', { course, item, name: 'Quiz ١' }).ok, true); // Arabic digits are just digits
  assert.equal(view().items[0].name, 'Quiz 1');
  // A building and a lab are places, not names.
  assert.equal(at(ta, 'saveSlot', { day: 4, period: 'p2', kind: 'section', course: 'DS', building: 'مبنى ب', lab: '3' }).ok, true);
  assert.equal(s.users.find(u => u.id === ta).schedule['4:p2'].building, 'مبنى ب');
});

test('a course carries what the sheet writes above the marks', () => {
  const { at, ta, course, view } = setup();
  assert.deepEqual(['courseCode', 'section', 'department', 'faculty', 'term'].map(k => view()[k]), ['', '', '', 'Faculty of Artificial Intelligence', 'Fall 2026/2027']);
  at(ta, 'saveCourse', { course, name: 'DS', courseCode: 'CS307', section: '٢', department: 'Data Science', faculty: '', term: 'Spring 2026/2027' });
  assert.deepEqual(['courseCode', 'section', 'department', 'faculty', 'term'].map(k => view()[k]), ['CS307', '2', 'Data Science', '', 'Spring 2026/2027']);
  at(ta, 'saveCourse', { course, name: 'DS' }); // what is not sent stays
  assert.equal(view().courseCode, 'CS307');
  assert.deepEqual(['2026-09-20', '2027-01-15', '2027-02-10', '2027-07-05', '2027-08-30'].map(d => core.termOf(Date.parse(d + 'T09:00:00Z'))),
    ['Fall 2026/2027', 'Fall 2026/2027', 'Spring 2026/2027', 'Summer 2026/2027', 'Summer 2026/2027']);
});

test('the sheet is laid out like the department sheet, with its two histories', () => {
  const { s, at, ta, other, stu, course, view, item } = setup();
  at(other, 'joinCourse', { code: view().code });
  for (const name of ['Midterm', 'Lab quiz', 'Project', 'Quiz 2', 'Final']) at(ta, 'saveItem', { course, name });
  const items = Object.fromEntries(view().items.map(i => [i.name, i.id]));
  at(ta, 'attend', { course, week: 1, student: '900001' });
  at(ta, 'attend', { course, week: 1, student: '900001' }); // a second tap writes nothing new
  at(ta, 'attend', { course, week: 3, student: '900001' });
  at(ta, 'adjust', { course, week: 1, student: '900001', kind: 'bonus', amount: 2 });
  at(ta, 'adjust', { course, week: 3, student: '900001', kind: 'minus' });
  at(ta, 'score', { course, item, student: '900001', score: 7 });
  at(ta, 'score', { course, item, student: '900001', score: 9 });
  at(ta, 'score', { course, item: items['Quiz 2'], student: '900001', score: 8 });
  at(ta, 'score', { course, item: items.Midterm, student: '900001', score: 15 });
  const d = sheetData(s, s.courses[0]);
  assert.deepEqual(d.editors, ['ta@eru.test', 'mona@eru.test']);
  assert.deepEqual(d.tabs.map(x => x.name), ['Sheet1', 'GradeLog', 'AttendanceLog']);
  const [marks, grades, attendance] = d.tabs, at1 = (r, c) => marks.rows[r - 1][c - 1].v;
  const titles = marks.rows[11].slice(1).map(x => x.v);
  assert.deepEqual(titles.slice(0, 3), ['Code', 'Student Name', 'Week 1']);
  assert.deepEqual(titles.slice(2, 13), [1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12].map(n => `Week ${n}`)); // no column for the midterm week
  assert.deepEqual(titles.slice(13), ['Quiz 1 (10)', 'Quiz 2', 'Total Quiz', 'Attendance', 'Lab quiz', 'Bonus', 'Project', 'Midterm', 'Final', '']); // Total is headed above
  assert.deepEqual(marks.rows[10].map(x => x?.v).filter(Boolean), ['Attendance', 'Class Work', 'Mi-T', 'Final', 'Total']);
  assert.deepEqual([at1(1, 4), at1(2, 4), at1(6, 4)], ['Student Course Attendance', 'Fall - 2026/2027', '']);
  assert.equal(marks.rows[6].find(x => String(x?.v).startsWith('Eng.')).v, 'Eng. Ahmed Samy, Eng. Mona Adel');
  const row = marks.rows[13], col = title => row[marks.rows[11].findIndex(x => x?.v === title)];
  assert.deepEqual([row[1].v, row[2].v, row[3].v, row[4].v, row[5].v], ['900001', 'Mariam Adel', 1, '', 1]);
  assert.deepEqual([col('Total Quiz').v, col('Attendance').v, col('Bonus').v, col('Midterm').v, row.at(-1).v], [17, 2, 1, 15, 35]);
  assert.equal(col('Total Quiz').f, 'IF(COUNT(O14:P14)=0,"",SUM(O14:P14))');
  assert.equal(col('Attendance').f, 'SUM(D14:N14)');
  assert.equal(row.at(-1).f, 'SUM(Q14,R14,S14,T14,U14,V14,W14)'); // the quiz total once, then everything else
  assert.deepEqual(grades.rows.slice(1).map(r => r.slice(1).map(x => x.v)), [
    ['900001', 'Mariam Adel', 'Quiz 1', '', 7, 'Added'], ['900001', 'Mariam Adel', 'Quiz 1', 7, 9, 'Updated'],
    ['900001', 'Mariam Adel', 'Quiz 2', '', 8, 'Added'], ['900001', 'Mariam Adel', 'Midterm', '', 15, 'Added']]);
  assert.equal(grades.rows[1][0].t, '2026-12-31 10:20'); // Cairo time
  assert.deepEqual(attendance.rows.slice(1).map(r => r.slice(3).map(x => x.v)), [
    [1, 0, 0, 'Attendance'], [3, 0, 0, 'Attendance'], [1, 2, 2, 'Bonus'], [3, -1, 1, 'Minus']]);
  // Only the course's own assistants get the workbook, and nobody gets another student's history.
  assert.equal(at(ta, 'gradebook', { course }).staff.length, 2);
  assert.throws(() => at(stu, 'gradebook', { course }), code('forbidden'));
  at(ta, 'confirm', { course, student: '900001' });
  assert.equal(JSON.stringify(at(stu, 'course', { course })).includes('900002'), false);
  assert.equal('log' in at(ta, 'course', { course }), false);
  at(ta, 'removeStudent', { course, student: '900001' });
  assert.deepEqual([s.courses[0].log.grades, s.courses[0].log.attendance], [[], []]);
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
  assert.deepEqual([1, 2, 7].map(left => reminder('ar', { ...due[0], left }).title), ['سكشن DS بعد دقيقة', 'سكشن DS بعد دقيقتين', 'سكشن DS بعد 7 دقايق']);
  // Russian is paused: an account that chose it reads as English.
  assert.equal(reminder('ru', { ...due[0], left: 0 }).title, 'Section DS now');
  assert.deepEqual(['ar', 'en', 'ru', 'xx', null].map(knownLang), ['ar', 'en', 'en', 'ar', 'ar']);
});

test('the clock is told when the next reminder of the day has to go out', () => {
  const { s, at, ta, stu } = setup(), early = T - 60 * 60_000 + 31_000; // 9:20 and 31 seconds
  at(ta, 'saveSlot', { day: 4, period: 'p2', kind: 'office' });    // 10:30
  at(stu, 'saveSlot', { day: 4, period: 'p3', kind: 'lecture', course: 'AI' }); // 12:00
  assert.equal(nextReminder(s, early), null); // no phone to ring
  for (const id of [ta, stu]) Object.assign(s.users.find(u => u.id === id), { notify: true, push: [{ endpoint: 'x' }] });
  assert.equal(nextReminder(s, early), T);    // 10:20, on the minute
  assert.equal(nextReminder(s, T), T);        // due now
  dueReminders(s, T);
  assert.equal(nextReminder(s, T), T + 90 * 60_000); // 11:50
  dueReminders(s, T + 90 * 60_000);
  assert.equal(nextReminder(s, T + 91 * 60_000), null); // nothing left today
});

test('a day off shows nothing and never rings, and only an assistant has research days', () => {
  const { s, at, ta, stu } = setup();
  at(ta, 'saveSlot', { day: 4, period: 'p2', kind: 'office' });
  for (const args of [{ day: 5, type: 'off' }, { day: 4, type: 'holiday' }, { day: 4 }]) assert.throws(() => at(ta, 'saveDay', args), code('bad_input'), JSON.stringify(args));
  assert.throws(() => at(stu, 'saveDay', { day: 4, type: 'research' }), code('bad_input'));
  at(stu, 'saveSlot', { day: 4, period: 'p2', kind: 'lecture', course: 'AI' });
  at(stu, 'saveDay', { day: 4, type: 'off' });
  assert.deepEqual([at(stu, 'me').days, at(ta, 'me').days], [{ 4: 'off' }, {}]);
  Object.assign(s.users.find(u => u.id === stu), { notify: true, push: [{ endpoint: 'y' }] });
  assert.deepEqual(dueReminders(s, T), []);
  at(stu, 'saveDay', { day: 4, type: '' });
  assert.equal(dueReminders(s, T).length, 1); // the lecture is back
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
  assert.deepEqual(seen.tas.map(x => [x.name, x.courses, x.days, Object.keys(x.schedule)]), [['Ahmed Samy', ['DS'], { 0: 'off' }, ['6:p1']]]);
  assert.deepEqual(Object.keys(seen.tas[0]).sort(), ['courses', 'days', 'id', 'name', 'periods', 'schedule', 'term']); // no email, nothing else
  assert.throws(() => at(ta, 'taSchedules'), code('forbidden'));
  const outsider = person('student', 'Sara Mahmoud', 'sara@eru.test', '900009');
  assert.deepEqual(at(outsider, 'taSchedules'), { tas: [], waiting: false });
  at(ta, 'removeStudent', { course, student: '900001' });
  assert.deepEqual(at(stu, 'taSchedules').tas, []);
});

test('the sheet has only the columns the assistant added, and students go by ID', () => {
  const { s, at, ta, course } = setup();
  const marks = () => sheetData(s, s.courses[0]).tabs[0];
  const heads = () => marks().rows[11].slice(14).map(x => x.v); // after Code, Student Name and the 11 weeks
  at(ta, 'removeItem', { course, item: at(ta, 'course', { course }).items[0].id });
  assert.deepEqual(heads(), ['Attendance', 'Bonus', '']);
  assert.deepEqual(marks().rows[10].map(x => x?.v).filter(Boolean), ['Attendance', 'Class Work', 'Total']);
  for (const name of ['Quiz 1', 'Quiz 2', 'Oral']) at(ta, 'saveItem', { course, name });
  assert.deepEqual(heads(), ['Quiz 1', 'Quiz 2', 'Total Quiz', 'Attendance', 'Oral', 'Bonus', '']);
  at(ta, 'addStudents', { course, text: '1000000 Zed\n899999 Early' });
  const ids = ['899999', '900001', '900002', '1000000'];
  assert.deepEqual(marks().rows.slice(13).map(r => r[1].v), ids);
  assert.deepEqual(at(ta, 'course', { course }).students.map(p => p.id), ids);
  assert.match(marks().rows[13].at(-1).f, /14\)$/); // every formula points at its own line
  assert.match(marks().rows[16].at(-1).f, /17\)$/);
});

test('a late student asks with the course code, and an assistant of the course decides', () => {
  const { s, at, ta, other, stu, course, view, person } = setup();
  const late = person('student', 'Late One', 'late@eru.test', '900000');
  const key = view().studentCode;
  assert.match(key, /^[0-9A-F]{6}$/);
  assert.ok(!view().code.startsWith(key)); // not the assistants' code, and it opens nothing
  assert.throws(() => at(late, 'joinCourse', { code: view().code }), code('forbidden'));
  assert.throws(() => at(late, 'requestJoin', { code: view().code }), code('bad_code'));
  assert.throws(() => at(ta, 'requestJoin', { code: key }), code('forbidden'));
  assert.deepEqual(at(stu, 'requestJoin', { code: key }), { id: course, listed: true });

  assert.deepEqual(at(late, 'requestJoin', { code: ` ${key.toLowerCase()} ` }), { id: course, listed: false, fresh: true });
  assert.equal(at(late, 'requestJoin', { code: key }).fresh, false); // asked once
  assert.deepEqual(view().requests, [{ id: '900000', name: 'Late One', email: 'late@eru.test' }]);
  assert.equal(at(ta, 'courses')[0].waiting, 2); // Mariam's account and this request
  assert.deepEqual(at(late, 'courses'), [{ id: course, name: 'DS', tas: ['Ahmed Samy'], confirmed: false, requested: true }]);
  assert.throws(() => at(late, 'course', { course }), code('forbidden')); // nothing to see yet
  assert.equal(at(late, 'taSchedules').waiting, true);
  assert.equal(view().students.length, 2);
  for (const [who, expected] of [[other, 'forbidden'], [late, 'forbidden'], [stu, 'forbidden']]) assert.throws(() => at(who, 'answerRequest', { course, student: '900000', accept: true }), code(expected));
  assert.throws(() => at(ta, 'answerRequest', { course, student: '900002', accept: true }), code('not_found'));

  at(ta, 'answerRequest', { course, student: '900000', accept: true });
  assert.deepEqual(view().requests, []);
  assert.deepEqual(view().students.map(p => [p.id, p.status]), [['900000', 'ok'], ['900001', 'waiting'], ['900002', 'none']]);
  assert.equal(sheetData(s, s.courses[0]).tabs[0].rows[13][2].v, 'Late One'); // first by ID on the sheet
  assert.equal(at(late, 'course', { course }).confirmed, true);

  const second = person('student', 'Second Late', 'second@eru.test', '900003');
  at(second, 'requestJoin', { code: key });
  at(ta, 'answerRequest', { course, student: '900003', accept: false });
  assert.deepEqual([view().requests.length, view().students.length, at(second, 'courses').length], [0, 3, 0]);
  at(second, 'requestJoin', { code: key }); // may ask again
  at(ta, 'addStudents', { course, text: '900003 Second Student' }); // added by hand meanwhile
  assert.deepEqual(view().requests, []);
  assert.equal(view().students.at(-1).status, 'waiting'); // still to be confirmed

  const third = person('student', 'Third Late', 'third@eru.test', '900004');
  at(third, 'requestJoin', { code: key });
  at(ta, 'addStudents', { course, text: '900005 Fifth One' });
  const fifth = person('student', 'Fifth One', 'fifth@eru.test', '900005');
  s.courses[0].requests.push({ user: fifth, id: '900005', name: 'Fifth One', at: T });
  at(ta, 'unlink', { course, student: '900005' }); // the removed account takes its request with it
  assert.deepEqual(view().requests.map(r => r.id), ['900004']);
});

test('a figure for the opening is kept only if known, and told only to its owner', () => {
  const { at, admin, ta, stu, course, view, person } = setup();
  const sara = person('student', 'Sara Mahmoud', 'sara@eru.test', '900002', { figure: 'scarf' });
  assert.equal(at(sara, 'me').figure, 'scarf');
  assert.equal(at(stu, 'me').figure, '');
  at(stu, 'setPrefs', { figure: 'hair' });
  at(stu, 'setPrefs', { figure: 'robot' });
  assert.equal(at(stu, 'me').figure, 'hair');
  assert.equal(JSON.stringify([view(), at(sara, 'courses'), at(sara, 'course', { course }), at(ta, 'courses'), at(admin, 'accounts')]).includes('figure'), false);
});

test('a minus is taken from the bonus, the attendance or any item, but never from the midterm', () => {
  const { s, at, ta, stu, course, view, item } = setup();
  for (const name of ['Midterm', 'Project']) at(ta, 'saveItem', { course, name });
  const [, midterm, project] = view().items.map(i => i.id), who = { course, week: 2, student: '900001' };
  const minus = (from, more) => at(ta, 'adjust', { ...who, kind: 'minus', from, ...more });
  assert.throws(() => minus('attendance'), code('minus_none')); // nothing there yet
  assert.throws(() => minus(item), code('minus_none'));
  at(ta, 'attend', who);
  at(ta, 'score', { course, item, student: '900001', score: 9 });
  at(ta, 'score', { course, item: midterm, student: '900001', score: 15 });
  assert.throws(() => minus(midterm), code('minus_midterm'));
  assert.throws(() => minus('i999'), code('not_found'));
  minus(item, { amount: 2 }); minus('attendance'); minus(); // with no place named it is the bonus
  assert.deepEqual(view().students[0].weeks[2], { present: true, bonus: 0, minus: 4, from: { [item]: 2, attendance: 1, bonus: 1 } });
  assert.throws(() => minus('attendance'), code('minus_none')); // one week attended, already taken
  assert.throws(() => minus(item, { amount: 8 }), code('minus_none'));

  // Each mark in the sheet has its own minus off it, and the total loses each only once.
  const sheet = sheetData(s, s.courses[0]).tabs, heads = sheet[0].rows[11].map(x => x?.v), row = sheet[0].rows[13], col = title => row[heads.indexOf(title)];
  assert.deepEqual([col('Quiz 1 (10)').v, col('Total Quiz').v, col('Attendance').v, col('Bonus').v, col('Midterm').v, row.at(-1).v], [7, 7, 0, -1, 15, 21]);
  assert.equal(col('Attendance').f, 'MAX(0,SUM(D14:N14)-1)');
  assert.deepEqual(sheet[1].rows.slice(1).map(r => r.slice(3).map(x => x.v)), [['Quiz 1', '', 9, 'Added'], ['Midterm', '', 15, 'Added'], ['Quiz 1', 9, 7, 'Minus']]);
  assert.deepEqual(sheet[2].rows.slice(1).map(r => r.slice(3).map(x => x.v)), [[2, 0, 0, 'Attendance'], [2, 0, 0, 'Minus 1 from attendance'], [2, -1, -1, 'Minus']]);

  // The student sees the mark as it counts, and what was taken from it.
  at(ta, 'confirm', { course, student: '900001' });
  const mine = at(stu, 'course', { course });
  assert.deepEqual(mine.items.map(i => [i.name, i.score, i.minus]), [['Quiz 1', 7, 2], ['Midterm', 15, 0], ['Project', null, 0]]);
  assert.equal(mine.minus, 4);

  // It can be taken back, and a new score keeps it off.
  minus(item, { amount: -1 });
  at(ta, 'score', { course, item, student: '900001', score: 10 });
  assert.equal(at(stu, 'course', { course }).items[0].score, 9);
  assert.deepEqual(sheetData(s, s.courses[0]).tabs[1].rows.slice(4).map(r => r.slice(4).map(x => x.v)), [[7, 8, 'Minus taken back'], [8, 9, 'Updated']]);
  minus(project, { amount: -3 }); // nothing to take back
  // A mark lowered under its minus, or a cancelled attendance, counts as nothing and never less.
  at(ta, 'score', { course, item, student: '900001', score: 0.5 });
  at(ta, 'attend', { ...who, present: false });
  const low = sheetData(s, s.courses[0]).tabs[0].rows[13];
  assert.deepEqual([at(stu, 'course', { course }).items[0].score, low[heads.indexOf('Quiz 1 (10)')].v, low[heads.indexOf('Attendance')].v, low.at(-1).v], [0, 0, 0, 14]);
  at(ta, 'attend', who);
  // Removing the item removes what was taken from it.
  at(ta, 'removeItem', { course, item });
  assert.deepEqual(view().students[0].weeks[2], { present: true, bonus: 0, minus: 2, from: { attendance: 1, bonus: 1 } });
});

test('a term has twelve weeks, and nothing is held or rung in the sixth', () => {
  const { s, at, ta, other, stu, course } = setup(), week = 7 * 864e5;
  const term = (who, when = T) => core.run(s, who, 'me', {}, when).term;
  assert.deepEqual([core.WEEKS, core.MIDTERM, core.OPEN_WEEKS.length], [12, 6, 11]);
  assert.deepEqual(term(ta), { week: 0, fixed: false }); // nobody has said
  for (const bad of [0, 13, '5', 2.5, null]) assert.throws(() => at(ta, 'saveWeek', { week: bad }), code('bad_input'));
  at(ta, 'saveWeek', { week: 5 }); // T is a Thursday
  assert.deepEqual([T - 6 * 864e5, T, T + 864e5, T + week, T + 7 * week, T + 8 * week].map(when => term(ta, when).week), [5, 5, 6, 6, 12, 0]); // a Friday shows the week to come
  // A student goes by the assistants who teach them, once confirmed, and otherwise by what they said themselves.
  assert.deepEqual(term(stu), { week: 0, fixed: false });
  at(stu, 'saveWeek', { week: 2 });
  assert.deepEqual(term(stu), { week: 2, fixed: false });
  at(ta, 'confirm', { course, student: '900001' });
  assert.deepEqual(term(stu), { week: 5, fixed: true });
  assert.equal(at(stu, 'taSchedules').tas[0].term.week, 5);
  assert.deepEqual(term(other), { week: 0, fixed: false });

  for (const id of [ta, stu, other]) {
    at(id, 'saveSlot', id === stu ? { day: 4, period: 'p2', kind: 'lecture', course: 'AI' } : { day: 4, period: 'p2', kind: 'office' });
    Object.assign(s.users.find(u => u.id === id), { notify: true, push: [{ endpoint: id }] });
  }
  assert.equal(dueReminders(s, T).length, 3);
  assert.deepEqual(dueReminders(s, T + week).map(d => d.user), [other]); // the midterm week: quiet for both, except where no week was set
  assert.equal(nextReminder(s, T + week + 60_000), null);
  assert.equal(dueReminders(s, T + 2 * week).length, 3); // and everything is back
});

test('the quotations and the opening can be turned off, and only for oneself', () => {
  const { at, ta, stu } = setup(), shown = who => { const { quotes, intro } = at(who, 'me'); return [quotes, intro]; };
  assert.deepEqual(shown(ta), [true, true]);
  at(ta, 'setPrefs', { quotes: false });
  at(ta, 'setPrefs', { intro: 'no' });
  assert.deepEqual([shown(ta), shown(stu)], [[false, true], [true, true]]);
  at(ta, 'setPrefs', { intro: false });
  at(ta, 'setPrefs', { quotes: true, notify: true });
  assert.deepEqual(shown(ta), [true, false]);
});
