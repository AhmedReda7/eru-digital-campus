import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as core from '../public/core.js';
import { STRINGS, LANGS, knownLang, reminder, translate, speak, spokenTo, called, inviteNote, testNote, namesIn } from '../public/i18n.js';
import { TIPS } from '../public/tips.js';
import { codeIn, eng, praise, framing, initials } from '../public/util.js';
import { gradeBook, standing, recordOf, lecturesOf } from '../public/workbook.js';

const { run, emptyState, signUp, adminAccount, dropAccount, setPicture, picturesOf, maySee, sameName, sha256, qrToken, joinCode, parseStudents, cleanWhatsapp, dueReminders, nextWake, wallClock } = core;
// The three sheets of the course's Excel file, as an assistant gets it: a doctor's has one more.
const tabsOf = (s, c = s.courses[0]) => gradeBook({ ...c, lec: undefined }, { staff: c.tas.map(id => s.users.find(u => u.id === id).name), weeks: core.OPEN_WEEKS });
const code = c => e => e.code === c;
const T = Date.UTC(2026, 11, 31, 8, 20); // Thursday 10:20 in Cairo

function setup() {
  const s = emptyState('secret'), admin = adminAccount(s);
  s.gate = true;   // the admin is asked about everyone here; what happens without that has a test of its own
  const at = (user, name, args) => run(s, user, name, args, T);
  // Someone who signs up, and someone the admin has let in as well.
  const ask = (role, name, email, number, more) => signUp(s, { role, gender: 'male', first: 'أحمد', name, email, studentId: number, staffId: number ?? String(700000 + s.users.length), pass: {}, ...more }, T);
  const person = (...of) => { const id = ask(...of); at(admin, 'decide', { ids: [id], approve: true }); at(id, 'begin'); return id; };
  const ta = person('ta', 'Ahmed Samy', 'ta@eru.test'), other = person('ta', 'Mona Adel', 'mona@eru.test');
  const stu = person('student', 'Mariam Adel', 'm@eru.test', '900001');
  const course = at(ta, 'createCourse', { name: 'DS', courseCode: 'cs201', groupLink: 'chat.whatsapp.com/Abc123', whatsapp: '01012345678' }).id;
  at(ta, 'addStudents', { course, text: '900001 Mariam Adel\n900002 Youssef Ibrahim' });
  at(ta, 'saveItem', { course, name: 'Quiz 1', max: '10' });
  const view = () => at(ta, 'course', { course });
  return { s, at, admin, ask, ta, other, stu, course, person, view, item: view().items[0].id };
}

test('sha256 matches node', () => { for (const v of ['', 'abc', 'أهلا '.repeat(40)]) assert.equal(sha256(v), createHash('sha256').update(v).digest('hex')); });

test('every word exists in both languages with the same blanks', () => {
  const blanks = v => [...v.matchAll(/\{,?(\w+),?\}/g)].map(m => m[1]).sort().join();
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

test('a course counts all of its quizzes, the best one, or the best few, as whoever teaches it says', () => {
  const { s, at, ta, other, stu, course, view } = setup(), [a, b] = ['900001', '900002'];
  for (const name of ['Quiz 2', 'Quiz 3', 'Practical quiz', 'Midterm']) at(ta, 'saveItem', { course, name });
  const id = Object.fromEntries(view().items.map(i => [i.name, i.id])), quizzes = [id['Quiz 1'], id['Quiz 2'], id['Quiz 3']];
  const give = (student, scores) => at(ta, 'saveScores', { course, student, scores: Object.fromEntries(Object.entries(scores).map(([name, v]) => [id[name], String(v)])) });
  give(a, { 'Quiz 1': 7, 'Quiz 2': 9, 'Quiz 3': 7, 'Practical quiz': 4, Midterm: 20 }); give(b, { 'Quiz 2': 3 });
  const now = student => { const c = view(); return standing(c.students.find(p => p.id === student), c.best); }, say = (n, items = quizzes) => at(ta, 'saveBest', { course, n, items });
  // The file says the same as the site, and its formulas do too.
  const line = student => { const tab = tabsOf(s)[0], heads = tab.rows[10].map(x => x?.v), row = tab.rows.find(r => r[1]?.v === student); return { quiz: row[heads.findIndex(v => /^Total Quiz/.test(v))], title: heads.find(v => /^Total Quiz/.test(v)), total: row.at(-1) }; };
  const agree = (n, quiz, total) => { const x = line(a); assert.deepEqual([now(a).total, x.total.v, x.quiz.v], [total, total, quiz], String(n)); return x; };
  assert.equal(view().best, null);
  assert.match(agree(0, 23, 47).quiz.f, /,SUM\(/);
  say(1); assert.match(agree(1, 9, 33).quiz.f, /,MAX\(/); assert.deepEqual([...now(a).out], [id['Quiz 1'], id['Quiz 3']]);
  say(2); assert.match(agree(2, 16, 40).quiz.f, /LARGE\([^{]*\{1,2\}/); assert.equal(line(a).title, 'Total Quiz (best 2)');
  assert.deepEqual([...now(a).out], [id['Quiz 3']]);   // of two equal marks the earlier one counts
  assert.deepEqual([now(b).total, now(b).out.size, line(b).quiz.v, line(b).total.v], [3, 0, 3, 3]);   // fewer marks than are counted
  // What is not among those it is chosen from always counts, and anything may be put among them.
  say(1, [id['Quiz 1'], id['Practical quiz']]); agree('mixed', 7, 43);
  // A bonus put on a mark, or a minus off it, is part of the mark that is compared; no mark is ever changed.
  say(1); at(ta, 'attend', { course, week: 1, student: a }); at(ta, 'adjust', { course, week: 1, student: a, kind: 'bonus', amount: 3 }); at(ta, 'give', { course, student: a, item: id['Quiz 1'], amount: 3 });
  assert.deepEqual([...now(a).out], [id['Quiz 2'], id['Quiz 3']]); agree('bonus', 10, 35);
  assert.equal(view().students.find(p => p.id === a).scores[id['Quiz 2']], 9);
  // A new quiz joins them, a deleted one leaves, and when there is nothing left to choose from all of them count again.
  at(ta, 'saveItem', { course, name: 'Quiz 4' }); assert.equal(view().best.items.length, 4);
  say(2); at(ta, 'removeItem', { course, item: id['Quiz 2'] }); assert.equal(view().best, null);
  say(1, [id['Quiz 1'], id['Quiz 3']]); say(0, []); assert.equal(view().best, null);
  for (const [n, items] of [[2, [id['Quiz 1'], id['Quiz 3']]], [1, [id['Quiz 1']]], [1, [id['Quiz 1'], id['Quiz 1']]], [-1, []], [1.5, [id['Quiz 1'], id['Quiz 3']]], ['1', [id['Quiz 1'], id['Quiz 3']]], [1, 'x']]) assert.throws(() => at(ta, 'saveBest', { course, n, items }), code('bad_input'), JSON.stringify([n, items]));
  for (const who of [other, stu]) assert.throws(() => at(who, 'saveBest', { course, n: 0 }), code('forbidden'));
});

test('the code is found in the link, and in the whole message that carries the link', () => {
  const link = 'https://eru-campus.vercel.app/#/join/119C880';
  assert.equal(codeIn(link), '119C880');
  for (const [lang] of LANGS) assert.equal(codeIn(translate(lang, 'code_message', { course: 'Networks', code: '119C880', link })), '119C880', lang);
  for (const typed of ['119C880', '119c', '', 'https://eru-campus.vercel.app/']) assert.equal(codeIn(typed), undefined, typed);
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

test('an assistant or a student may be reached in five ways, each of them optional, and only across the courses they share', () => {
  const { at, ask, ta, other, stu, course, person, view } = setup(), seen = () => at(stu, 'course', { course }).tas[0].contacts;
  const given = { whatsapp: '', telegram: 'https://t.me/Ahmed_TA', teams: ' Name.Surname@ERU.edu.eg ', discord: '@Ahmed.Samy', mail: 'someone@example.com' };
  at(ta, 'setPrefs', given);
  assert.deepEqual(seen(), { telegram: 'Ahmed_TA', teams: 'name.surname@eru.edu.eg', discord: 'ahmed.samy', mail: 'someone@example.com' });
  at(ta, 'setPrefs', { telegram: '010 1234 5678', teams: '' });   // what is not mentioned stays
  assert.deepEqual(seen(), { telegram: '+201012345678', discord: 'ahmed.samy', mail: 'someone@example.com' });
  // What would not open anyone is refused, and nothing of it is kept.
  for (const [way, bad] of Object.entries({ telegram: ['abc', '1ahmed', 'https://t.me/+AbCdEfGh12', 'https://t.me/joinchat/AbC', 'a b'], teams: ['ahmed', 'a@b'], discord: ['a', 'ahmed samy', 'a..b', 'ahmed#1234', 'أحمد'], mail: ['ahmed.eru.edu.eg'] })) {
    for (const v of bad) assert.throws(() => at(ta, 'setPrefs', { [way]: v }), code('bad_' + way), `${way}: ${v}`);
  }
  // They can be given with the account, or with a course. A student has the same five.
  const fresh = ask('ta', 'Karim Wael', 'karim@eru.test', '700003', { discord: 'karim_w', mail: 'k@eru.test' }), late = person('student', 'Lina Omar', 'lina@eru.test', '900044', { whatsapp: 'lina.o', telegram: 'lina_o', mail: 'lina@x.test' });
  assert.deepEqual([at(fresh, 'me').contacts, at(late, 'me').contacts], [{ discord: 'karim_w', mail: 'k@eru.test' }, { whatsapp: 'lina.o', telegram: 'lina_o', mail: 'lina@x.test' }]);
  at(late, 'setPrefs', { telegram: '', discord: 'Lina.O' });
  assert.deepEqual(at(late, 'me').contacts, { whatsapp: 'lina.o', discord: 'lina.o', mail: 'lina@x.test' });
  at(ta, 'saveCourse', { course, name: 'DS', discord: '' });
  assert.deepEqual(seen(), { telegram: '+201012345678', mail: 'someone@example.com' });
  // Nobody else hears of them: not a colleague in the course, and not a student who is not on its list.
  at(other, 'joinCourse', { code: view().code });
  for (const text of [JSON.stringify(at(other, 'course', { course })), JSON.stringify(at(stu, 'taSchedules'))]) assert.ok(!text.includes('201012345678') && !text.includes('someone@example.com'));
  assert.throws(() => at(late, 'course', { course }), code('forbidden'));
  // A student's are for the assistants whose list they are on. A classmate never hears of them.
  const lina = () => view().students.find(p => p.id === '900044');
  assert.equal(JSON.stringify(view()).includes('lina.o'), false);
  at(ta, 'addStudents', { course, text: '900044 Lina Omar' });
  assert.deepEqual([lina().contacts, lina().member], [{ whatsapp: 'lina.o', discord: 'lina.o', mail: 'lina@x.test' }, true]);
  for (const text of [JSON.stringify(at(stu, 'course', { course })), JSON.stringify(at(stu, 'taSchedules')), JSON.stringify(at(stu, 'courses'))]) assert.ok(!text.includes('lina'));
});

test('a picture is seen by those who meet its owner in a course, and by nobody else', () => {
  const { s, at, ta, other, stu, course, person, view } = setup(), sees = (...ids) => ids.map(id => [ta, other, stu, late, outsider].filter(u => maySee(s, u, id)));
  const late = person('student', 'Lina Omar', 'lina@eru.test', '900044'), outsider = person('ta', 'Karim Wael', 'karim@eru.test', '700009');
  for (const [who, id] of [[ta, 'pic-ta'], [stu, 'pic-stu'], [late, 'pic-late']]) setPicture(s, who, undefined, id);
  setPicture(s, ta, course, 'pic-course');
  // Mariam is on the list and Lina is not. Hossam teaches nothing with them yet.
  assert.deepEqual(sees('pic-ta', 'pic-stu', 'pic-late', 'pic-course', '', 'nothing'), [[ta, stu], [ta, stu], [late], [ta, stu], [], []]);
  at(other, 'joinCourse', { code: view().code }); at(ta, 'addStudents', { course, text: '900044 Lina Omar' });
  assert.deepEqual(sees('pic-ta', 'pic-stu', 'pic-late', 'pic-course'), [[ta, other, stu, late], [ta, other, stu], [ta, other, late], [ta, other, stu, late]]);   // no student sees another
  assert.deepEqual([at(stu, 'me').photo, at(stu, 'courses')[0].photo, at(stu, 'course', { course }).tas.map(x => x.photo), at(stu, 'taSchedules').tas[0].photo], ['pic-stu', 'pic-course', ['pic-ta', ''], 'pic-ta']);
  assert.deepEqual(view().students.filter(p => p.photo).map(p => [p.id, p.photo]), [['900001', 'pic-stu'], ['900044', 'pic-late']]);
  for (const text of [JSON.stringify(at(stu, 'course', { course })), JSON.stringify(at(stu, 'courses'))]) assert.ok(!text.includes('pic-late'));
  // Only the assistants of a course change its picture, and nobody does before they are let in.
  assert.throws(() => setPicture(s, stu, course, 'x'), code('forbidden')); assert.throws(() => setPicture(s, outsider, course, 'x'), code('forbidden'));
  const waiting = signUp(s, { role: 'ta', gender: 'male', first: 'زين', name: 'Zein Ali', email: 'z@eru.test', staffId: '700010', pass: {} }, T);
  assert.throws(() => setPicture(s, waiting, undefined, 'x'), code('pending')); assert.equal(maySee(s, adminAccount(s), 'pic-stu'), false);
  // A course that was removed keeps its picture for whoever may bring it back. What is in use is known, so the rest can go.
  for (const who of s.courses[0].tas.filter(id => id !== ta)) at(who, 'leaveCourse', { course });
  at(ta, 'dropCourse', { course });
  assert.deepEqual([sees('pic-course', 'pic-stu'), at(ta, 'me').bin[0].photo, picturesOf(s).sort()], [[[ta], [stu]], 'pic-course', ['pic-course', 'pic-late', 'pic-stu', 'pic-ta']]);
  setPicture(s, ta, undefined, ''); dropAccount(s, late);
  assert.deepEqual([at(ta, 'me').photo, picturesOf(s).sort()], ['', ['pic-course', 'pic-stu']]);
});

test('a student reads an assistant with their title, once', () => {
  assert.equal(eng('Ahmed Samy'), 'Eng. Ahmed Samy');
  assert.equal(eng('Engy Adel'), 'Eng. Engy Adel');
  for (const own of ['Eng. Ahmed Samy', 'eng Ahmed Samy', 'Dr. Mona Adel']) assert.equal(eng(own), own);
});

test('accounts: a full name, one per email and one per ID, for students and assistants apart', () => {
  const { s, at, ask, ta, stu } = setup();
  assert.throws(() => ask('ta', 'X Y', 'TA@eru.test'), code('email_taken'));
  assert.throws(() => ask('student', 'X Y', 'z@eru.test', '900001'), code('id_taken'));
  assert.throws(() => ask('ta', 'X Y', 'z@eru.test', '700001'), code('staff_id_taken'));
  assert.throws(() => ask('admin', 'X Y', 'z@eru.test'), code('bad_input'));
  assert.throws(() => ask('student', 'X Y', 'bad'), code('bad_email'));
  for (const [role, number] of [['student', undefined], ['student', 'abc'], ['ta', ''], ['ta', 'no digits']]) assert.throws(() => ask(role, 'X Y', 'z@eru.test', number ?? null), code('bad_id'), `${role} ${number}`);
  // An assistant goes by two names, and a name of more words than one is still one name.
  for (const name of ['Karim Wael Ali', 'Karim Wael Ali Hassan', 'Abdel Rahman Samy Ali']) assert.throws(() => ask('ta', name, 'z@eru.test', '700077'), code('two_names'), name);
  assert.deepEqual(['Karim', 'Karim Wael', 'Abdel Rahman', 'Abdel Rahman Samy', 'Ali Abd El Aziz', 'Ahmed El Sayed', 'Nour El Din Hassan', 'Seif Eldeen Samy', 'Mohamed Abou Elela', 'Mariam Adel Samy Ali Omar'].map(namesIn), [1, 2, 1, 2, 2, 2, 2, 2, 2, 5]);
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
  for (const [who, name, args] of [[student, 'courses'], [student, 'course', { course }], [student, 'saveSlot', { day: 6, period: 'p1', kind: 'lecture', course: 'AI' }], [student, 'taSchedules'], [student, 'begin'],
    [tutor, 'createCourse', { name: 'X' }], [tutor, 'joinCourse', { code: view().code }], [tutor, 'course', { course }]]) assert.throws(() => at(who, name, args), code('pending'), name);
  at(student, 'setPrefs', { lang: 'en' }); // its language is the one thing it may choose
  assert.equal(at(student, 'me').lang, 'en');
  assert.equal(view().students[1].member, false); // the assistants do not hear of it yet, and cannot let it in

  assert.deepEqual(at(admin, 'accounts').map(({ at: when, ...rest }) => [rest, when]), [
    [{ id: student, role: 'student', doctor: false, title: '', name: 'Youssef Khaled', number: '900002', email: 'y@eru.test', clash: '', listed: 'Youssef Ibrahim', same: false }, T],
    [{ id: tutor, role: 'ta', doctor: false, title: '', name: 'Salma Tarek', number: '700009', email: 'salma@eru.test', clash: '' }, T]]);
  assert.deepEqual(at(admin, 'decide', { ids: [student, tutor], approve: true }), { left: [] });
  assert.deepEqual([at(student, 'me').state, at(tutor, 'me').state], ['new', 'new']); // approved, and not told yet
  assert.equal(at(student, 'me').qr, qrToken(s, '900002'));
  assert.equal(view().students[1].member, true);
  assert.equal(at(tutor, 'createCourse', { name: 'X', courseCode: 'X101' }).id.length > 0, true);
  at(student, 'begin');
  assert.equal(at(student, 'me').state, '');
  assert.deepEqual(at(admin, 'accounts'), []);
  assert.deepEqual(s.audit.slice(-2).map(a => [a.by, a.what, a.user]), [['admin', 'approve', student], ['admin', 'approve', tutor]]);
});

test('whoever teaches comes straight in, until the admin wants to be asked first', () => {
  const { s, at, admin, ask, ta, stu } = setup(), stateOf = id => at(id, 'me').state;
  const early = ask('ta', 'Hany Adel', 'hany@eru.test', '700020');
  assert.equal(at(admin, 'me').gate, true);
  for (const who of [ta, stu]) assert.throws(() => at(who, 'setGate', { on: false }), code('forbidden'));
  assert.throws(() => at(admin, 'setGate', { on: 'no' }), code('bad_input'));
  at(admin, 'setGate', { on: false });
  // An assistant and a doctor are in at once. A student still waits: what is recorded for an ID shows to whoever holds it.
  const fresh = ask('ta', 'Karim Wael', 'karim@eru.test', '700021'), dr = ask('dr', 'Laila Hassan', 'laila@eru.test'), student = ask('student', 'Youssef Ibrahim', 'y@eru.test', '900002');
  assert.deepEqual([fresh, dr, student, early].map(stateOf), ['', '', 'pending', 'pending']);   // and whoever was waiting already still gets their answer
  assert.ok(at(fresh, 'createCourse', { name: 'Networks', courseCode: 'CS301' }).id);
  assert.deepEqual([at(admin, 'me').gate, at(admin, 'accounts').map(x => x.id)], [false, [early, student]]);
  // Somebody the admin has refused is looked at again.
  at(admin, 'decide', { ids: [early], approve: false });
  assert.equal(stateOf(ask('ta', 'Hany Adel', 'hany@eru.test', '700020')), 'pending');
  at(admin, 'setGate', { on: true });
  assert.equal(stateOf(ask('dr', 'Samy Fathy', 'samy@eru.test')), 'pending');
  assert.deepEqual(s.audit.filter(x => x.what.startsWith('gate')).map(x => x.what), ['gate_off', 'gate_on']);
  assert.equal(at(ta, 'me').gate, undefined);
  // Before anybody has said anything, nobody is asked.
  const bare = emptyState('other'); assert.equal(run(bare, signUp(bare, { role: 'ta', gender: 'male', first: 'زين', name: 'Zein Ali', email: 'z@eru.test', staffId: '700010', pass: {} }, T), 'me', {}, T).state, '');
});

test('a doctor is here as an assistant is, called a doctor, and not asked for an ID', () => {
  const { s, at, ask, admin, ta, other, stu, course, person, view } = setup();
  const dr = person('dr', 'Dr. Laila Hassan', 'laila@eru.test', undefined, { gender: 'female', first: 'د. ليلى' }), twin = person('dr', 'Prof. Dr. Samy Fathy', 'samy@eru.test', undefined, { first: 'الدكتور سامى' });
  const me = at(dr, 'me');
  assert.deepEqual([me.role, me.doctor, me.name, me.first, me.figure, me.staffId, me.state], ['ta', true, 'Laila Hassan', 'ليلى', 'dr_hair', undefined, '']);   // the title is the site's to write
  assert.deepEqual([at(twin, 'me').name, at(twin, 'me').first, at(twin, 'me').figure, at(ta, 'me').doctor], ['Samy Fathy', 'سامى', 'dr_man', false]);
  for (const [first, called] of [['دينا', 'دينا'], ['د منى', 'منى'], ['م. محمود', 'محمود'], ['دكتورة/ هدى', 'هدى'], ['مها', 'مها']]) { at(dr, 'setPrefs', { first }); assert.equal(at(dr, 'me').first, called); }
  assert.throws(() => at(dr, 'setPrefs', { staffId: '700055' }), code('forbidden'));
  assert.throws(() => ask('dr', 'Laila Hassan Ali', 'x@eru.test'), code('two_names'));
  assert.deepEqual(at(admin, 'staff').filter(x => x.doctor).map(x => [x.name, x.number]), [['Laila Hassan', ''], ['Samy Fathy', '']]);
  // They come in by the code of the course, and everyone reads them with their title.
  assert.deepEqual(at(dr, 'findCourse', { code: 'cs201' }).found.tas, ['Ahmed Samy']);
  at(dr, 'joinCourse', { code: 'CS201' });
  assert.deepEqual([view().tas.map(x => [x.name, x.doctor]), at(stu, 'course', { course }).tas.map(x => x.name), at(other, 'findCourse', { code: 'CS201' }).found.tas], [[['Dr. Laila Hassan', true], ['Ahmed Samy', false]], ['Dr. Laila Hassan', 'Ahmed Samy'], ['Dr. Laila Hassan', 'Ahmed Samy']]);
  assert.deepEqual([at(ta, 'courses'), at(dr, 'courses')].map(([c]) => [c.tas, c.doctors, c.names]), Array(2).fill([1, 1, ['Ahmed Samy']]));
  // One who was taken out comes back only when they are asked in, by their email since they have no ID.
  const head = person('dr', 'Hany Zaki', 'hany.zaki@eru.test'); at(head, 'joinCourse', { code: 'CS201' });
  at(head, 'dropTa', { course, user: dr }); at(head, 'leaveCourse', { course });
  assert.throws(() => at(dr, 'joinCourse', { code: 'CS201' }), code('taken_out'));
  assert.deepEqual(at(ta, 'findTa', { number: ' Laila@ERU.test ' }), { id: dr, name: 'Dr. Laila Hassan' });
  for (const [number, why] of [['mona@eru.test', 'no_ta'], ['m@eru.test', 'no_ta'], ['laila@', 'bad_email']]) assert.throws(() => at(ta, 'findTa', { number }), code(why), number);   // nobody else is found by an email
  at(ta, 'inviteTa', { course, number: 'laila@eru.test' });
  assert.deepEqual([view().invites.map(x => x.name), at(dr, 'me').invites.map(x => x.from)], [['Dr. Laila Hassan'], ['Ahmed Samy']]);
  at(dr, 'answerInvite', { course, accept: true });
  // The same students and marks, and the same right to change them.
  at(dr, 'addStudents', { course, text: '900003 Omar Hany' });
  assert.equal(view().students.length, 3);
  // They lecture, and give no sections.
  at(dr, 'saveSlot', { day: 6, period: 'p1', kind: 'lecture', course: 'DS', places: [{ building: 'A', lab: '3' }] });
  assert.throws(() => at(dr, 'saveSlot', { day: 6, period: 'p2', kind: 'section', course: 'DS' }), code('bad_input'));
  assert.throws(() => at(ta, 'saveSlot', { day: 6, period: 'p2', kind: 'lecture', course: 'DS' }), code('bad_input'));
  assert.throws(() => at(ta, 'saveTime', { course, ta: dr, day: 6, from: '09:00', to: '10:30' }), code('bad_input'));
  assert.deepEqual(view().times, []);
  at(ta, 'saveSlot', { day: 1, period: 'p1', kind: 'section', course: 'DS' });
  assert.deepEqual([at(ta, 'course', { course }).times[0].edit, at(dr, 'course', { course }).times[0].edit], [true, false]);
  // Until they say which week of the term it is, they go by their assistants.
  assert.equal(at(dr, 'me').term.week, 0);
  at(ta, 'saveWeek', { week: 3 });
  assert.deepEqual([at(dr, 'me').term, at(twin, 'me').term.week], [{ week: 3, fixed: false }, 0]);
  at(dr, 'saveWeek', { week: 4 });
  assert.deepEqual([at(dr, 'me').term.week, at(ta, 'me').term.week], [4, 3]);
  // Two doctors without a number are not two with the same one.
  s.gate = true;
  const two = ['a', 'b'].map(x => ask('dr', 'Mona Adel', `${x}@eru.test`));
  assert.deepEqual([at(admin, 'accounts').map(x => [x.doctor, x.number, x.clash]), at(admin, 'decide', { ids: two, approve: true }).left], [[[true, '', ''], [true, '', '']], []]);
});

test('a doctor stands first wherever people are listed, however late they came', () => {
  const { s, at, admin, ask, ta, other, stu, course, person, view } = setup();
  at(other, 'joinCourse', { code: 'CS201' });
  const dr = person('dr', 'Zein Fathy', 'zein@eru.test'), out = person('ta', 'Karim Wael', 'karim@eru.test', '700021'), late = person('dr', 'Laila Hassan', 'laila@eru.test');
  at(dr, 'joinCourse', { code: 'CS201' });
  const all = ['Dr. Zein Fathy', 'Ahmed Samy', 'Mona Adel'], names = list => list.map(x => x.name);
  for (const who of [ta, other, dr, stu]) assert.deepEqual(names(at(who, 'course', { course }).tas), all);
  assert.deepEqual([at(stu, 'courses')[0].tas, names(at(stu, 'taSchedules').tas), at(out, 'findCourse', { code: 'CS201' }).found.tas, at(ta, 'gradebook', { course }).staff], Array(4).fill(all));
  assert.deepEqual([view().owner, at(dr, 'course', { course }).owner], [true, false]);   // the course is still whose it was
  at(ta, 'inviteTa', { course, number: '700021' }); at(ta, 'inviteTa', { course, number: 'laila@eru.test' });
  assert.deepEqual(view().invites.map(x => [x.name, x.doctor]), [['Dr. Laila Hassan', true], ['Karim Wael', false]]);
  // And for the admin: the ones who were let in by name, and the ones who wait by who came first.
  assert.deepEqual(names(at(admin, 'staff')), ['Laila Hassan', 'Zein Fathy', 'Ahmed Samy', 'Karim Wael', 'Mona Adel']);
  for (const [role, name, email] of [['ta', 'Omar Hany', 'o@eru.test'], ['dr', 'Samy Fathy', 's@eru.test'], ['ta', 'Nour Adel', 'n@eru.test'], ['dr', 'Hany Ali', 'h@eru.test']]) ask(role, name, email);
  assert.deepEqual(names(at(admin, 'accounts')), ['Samy Fathy', 'Hany Ali', 'Omar Hany', 'Nour Adel']);
  [['mona@eru.test', 3], ['ta@eru.test', 1], ['zein@eru.test', 4]].forEach(([email, n]) => core.askReset(s, email, T + n * 1000));
  assert.deepEqual(names(at(admin, 'resets')), ['Zein Fathy', 'Ahmed Samy', 'Mona Adel']);
});

test('the admin says what a doctor is called, and everyone in the course reads it', () => {
  const { s, at, admin, ta, course, person, view } = setup(), dr = person('dr', 'Samy Fathy', 'samy@eru.test', undefined, { first: 'أستاذ دكتور سامى' });
  assert.deepEqual([at(dr, 'me').title, at(dr, 'me').first, at(ta, 'me').title], ['', 'سامى', '']);
  at(dr, 'joinCourse', { code: 'CS201' });
  for (const who of [dr, ta]) assert.throws(() => at(who, 'setTitle', { user: dr, title: 'dean' }), code('forbidden'));
  assert.throws(() => at(admin, 'setTitle', { user: ta, title: 'prof' }), code('not_found'));   // an assistant has none
  assert.throws(() => at(admin, 'setTitle', { user: dr, title: 'king' }), code('bad_input'));
  at(admin, 'setTitle', { user: dr, title: 'vice' });
  assert.deepEqual([at(dr, 'me').title, view().tas[0].name, at(admin, 'staff').find(x => x.id === dr).title], ['vice', 'Prof. Dr. Samy Fathy', 'vice']);
  at(admin, 'setTitle', { user: dr, title: '' });
  assert.deepEqual([at(dr, 'me').title, view().tas[0].name], ['', 'Dr. Samy Fathy']);
  assert.deepEqual(s.audit.slice(-2).map(x => [x.by, x.what, x.user]), Array(2).fill(['admin', 'title', dr]));
  assert.deepEqual(['Prof. Dr. Samy Fathy', 'Dr. Samy Fathy', 'Samy Fathy'].map(x => initials(x)), ['SF', 'SF', 'SF']);
});

test('who came to the lectures is the doctor\'s list, and who came to the sections the assistants\'', () => {
  const { s, at, ta, course, person, view, item } = setup(), dr = person('dr', 'Laila Hassan', 'laila@eru.test'), one = { course, student: '900001' };
  at(dr, 'joinCourse', { code: 'CS201' });
  const seen = () => at(dr, 'course', { course }).students[0], weeksIn = p => Object.keys(p.weeks).filter(w => p.weeks[w].present);
  at(ta, 'attend', { ...one, week: 1 }); at(ta, 'attend', { ...one, week: 2 });
  const total = standing(seen()).total;
  assert.deepEqual(at(dr, 'attend', { ...one, week: 2 }).record.lectures, { 2: true });
  at(dr, 'attend', { ...one, week: 3 }); at(dr, 'attend', { ...one, week: 3 });   // twice is once
  assert.deepEqual([seen().lectures, weeksIn(seen()), lecturesOf(seen())], [{ 2: true, 3: true }, ['1', '2'], 2]);
  assert.equal(standing(seen()).total, total);   // counted apart
  // The assistants are not shown the lectures, and cannot write in them.
  assert.ok(!JSON.stringify(view()).includes('lectures') && !('lectures' in at(ta, 'attend', { ...one, week: 4 }).record));
  assert.throws(() => at(ta, 'attend', { ...one, week: 1, of: 'lecture' }), code('forbidden'));
  assert.throws(() => at(dr, 'attend', { ...one, week: 1, of: 'party' }), code('bad_input'));
  assert.throws(() => at(dr, 'attend', { ...one, week: 6 }), code('midterm_week'));
  // The doctor may correct the other list, and that is written with their name.
  at(dr, 'attend', { ...one, week: 1, of: 'section', present: false });
  assert.deepEqual([weeksIn(seen()), seen().lectures], [['2', '4'], { 2: true, 3: true }]);
  at(ta, 'score', { ...one, item, score: 7 }); at(dr, 'saveScores', { ...one, scores: { [item]: 9 } });
  const mine = at(dr, 'gradebook', { course }), theirs = at(ta, 'gradebook', { course }), book = (r, of) => gradeBook(r.course, { staff: r.staff, weeks: core.OPEN_WEEKS, of }), logOf = tabs => tabs.at(-1).rows.slice(1).map(r => r[6].v);
  // Two files for a doctor, each with its own attendance and nothing of the other's. The one of the sections is the assistants' own, to the letter.
  assert.deepEqual([book(mine), book(mine, 'lectures'), book(theirs)].map(x => x.map(tab => tab.name)), [['Sheet1', 'GradeLog', 'AttendanceLog'], ['Lectures', 'AttendanceLog'], ['Sheet1', 'GradeLog', 'AttendanceLog']]);
  assert.deepEqual(book(mine), book(theirs));
  assert.deepEqual([logOf(book(mine)), logOf(book(mine, 'lectures'))], [['Attendance', 'Attendance', 'Attendance', 'Attendance cancelled by Dr. Laila Hassan'], ['Lecture attendance', 'Lecture attendance']]);
  assert.ok(!JSON.stringify(theirs).includes('Lecture'));
  assert.deepEqual(book(theirs)[1].rows.slice(1).map(r => r.slice(3).map(x => x.v)), [['Quiz 1', '', 7, 'Added'], ['Quiz 1', 7, 9, 'Updated by Dr. Laila Hassan']]);
  const sheet = book(mine, 'lectures')[0], cells = sheet.rows[4].map(x => x?.v);
  assert.deepEqual([sheet.rows[3].map(x => x.v).slice(0, 4), cells.slice(0, 6), sheet.rows[4].at(-1)], [['Code', 'Student Name', 'Week 1', 'Week 2'], ['900001', 'Mariam Adel', '', 1, 1, ''], { v: 2, s: 'sum', f: 'SUM(C5:M5)' }]);
  assert.match(JSON.stringify(book(theirs)[0].rows), /Dr\. Laila Hassan, Eng\. Ahmed Samy/);
  // Whoever leaves the list leaves both.
  at(dr, 'attend', { ...one, week: 2, present: false });
  assert.deepEqual(seen().lectures, { 3: true });
  at(ta, 'removeStudent', one);
  assert.deepEqual([s.courses[0].lec, s.courses[0].att], [{}, {}]);
});

test('the code on a student\'s card is for one course, and nobody can make one', () => {
  const { s, at, ta, other, stu, course, view } = setup(), sheet = () => at(ta, 'codes', { course });
  assert.deepEqual([sheet().name, sheet().code, sheet().list.map(p => [p.id, p.name])], ['DS', 'CS201', [['900001', 'Mariam Adel'], ['900002', 'Youssef Ibrahim']]]);
  const [{ token }] = sheet().list;
  assert.match(token, /^ERU\.900001\.[0-9a-f]{16}\.CS201$/);   // the ID and the course, and nothing else about them
  assert.deepEqual(at(ta, 'codes', { course, student: '900002' }).list.map(p => p.id), ['900002']);
  assert.throws(() => at(ta, 'codes', { course, student: '900077' }), code('not_in_course'));
  for (const who of [other, stu]) assert.throws(() => at(who, 'codes', { course }), code('forbidden'));
  assert.deepEqual(at(ta, 'scan', { course, token }), { id: '900001', inCourse: true, name: 'Mariam Adel' });
  // In another course it says whose it is, and records nobody.
  const second = at(ta, 'createCourse', { name: 'AI', courseCode: 'AI-3.10' }).id;
  at(ta, 'addStudents', { course: second, text: '900001 Mariam Adel' });
  assert.deepEqual(at(ta, 'scan', { course: second, token }), { other: 'CS201' });
  const theirs = at(ta, 'codes', { course: second }).list[0].token;
  assert.deepEqual([theirs.endsWith('.AI-3.10'), at(ta, 'scan', { course: second, token: theirs }).id, at(ta, 'scan', { course, token: theirs })], [true, '900001', { other: 'AI-3.10' }]);
  // Changing any part of it makes it nothing.
  for (const bad of [token.replace('900001', '900002'), token.replace(/\.[0-9a-f]{16}\./, `.${'0'.repeat(16)}.`), token.slice(0, -6), `ERU.900001.${qrToken(s, '900001').split('.')[2]}.CS201`, 'ERU..', 'https://example.com', '']) assert.throws(() => at(ta, 'scan', { course, token: bad }), e => e.code === 'bad_qr', bad);
  // It is the signature that ties it to the course, so what is printed stays good when the code of the course is corrected, and dies with the course.
  at(ta, 'saveCourse', { course, name: 'DS', courseCode: 'CS210' });
  assert.equal(at(ta, 'scan', { course, token }).id, '900001');
  at(ta, 'dropCourse', { course });
  const again = at(ta, 'createCourse', { name: 'DS', courseCode: 'CS201' }).id;
  at(ta, 'addStudents', { course: again, text: '900001 Mariam Adel' });
  assert.throws(() => at(ta, 'scan', { course: again, token }), code('bad_qr'));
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
  assert.deepEqual([at(real, 'me').state, at(copy, 'me').state, view().students[1].member], ['new', 'refused', true]);
});

test('one name written in two ways is still one name, for the hint beside a request', () => {
  for (const [a, b] of [['Mohamed Aly', 'Mohammed Ali'], ['Youssef Khaled Hassan', 'Yousef Khaled'], ['Mariam Adel (trial)', 'Maryam Adel Fathy'], ['Ahmed Abd El-Rahman', 'Ahmed Abdelrahman']]) assert.ok(sameName(a, b) && sameName(b, a), `${a} / ${b}`);
  for (const [a, b] of [['Mohamed Ali', 'Mahmoud Ali'], ['Mariam Adel', 'Marwan Adel'], ['Ali', 'Ali Hassan Omar'], ['Sara Mahmoud', 'Mahmoud Sara'], ['', '']]) assert.ok(!sameName(a, b), `${a} / ${b}`);
  const { at, admin, ask } = setup();
  ask('student', 'Yousef Ibrahim Aly', 'y@eru.test', '900002'); ask('student', 'Karim Wael', 'k@eru.test', '900002');
  assert.deepEqual(at(admin, 'accounts').map(a => [a.listed, a.same]), [['Youssef Ibrahim', true], ['Youssef Ibrahim', false]]);
});

test('timetable: each role has its own kinds, periods can be edited, empty boxes are cleared', () => {
  const { at, ta, stu } = setup();
  assert.deepEqual(at(ta, 'me').periods.map(p => `${p.from}-${p.to}`), ['09:00-10:30', '10:30-12:00', '12:00-12:30', '12:30-15:00']);
  at(ta, 'saveSlot', { day: 6, period: 'p1', kind: 'section', course: 'DS', places: [{ building: 'B', lab: '3' }, { building: '', lab: ' ' }, { lab: '7' }] });
  at(ta, 'saveSlot', { day: 6, period: 'p2', kind: 'office' });
  assert.throws(() => at(ta, 'saveSlot', { day: 6, period: 'p3', kind: 'lecture', course: 'x' }), code('bad_input'));
  assert.throws(() => at(stu, 'saveSlot', { day: 6, period: 'p1', kind: 'office' }), code('bad_input'));
  assert.throws(() => at(ta, 'saveSlot', { day: 5, period: 'p1', kind: 'office' }), code('bad_input')); // Friday
  at(stu, 'saveSlot', { day: 0, period: 'p1', kind: 'lecture', course: 'AI' });
  assert.deepEqual(at(ta, 'me').schedule['6:p1'], { kind: 'section', course: 'DS', places: [{ building: 'B', lab: '3' }, { building: '', lab: '7' }] }); // an empty place is left out
  // An assistant may hold one section in several places; a student sits in one.
  const places = n => Array.from({ length: n }, (_, i) => ({ building: 'B', lab: String(i) })), held = (who, kind, n) => () => at(who, 'saveSlot', { day: 1, period: 'p1', kind, course: 'DS', places: places(n) });
  held(ta, 'section', core.MAX_PLACES)(); held(stu, 'lecture', 1)();
  assert.throws(held(ta, 'section', core.MAX_PLACES + 1), code('bad_input'));
  assert.throws(held(stu, 'lecture', 2), code('bad_input'));
  assert.throws(() => at(ta, 'saveSlot', { day: 1, period: 'p1', kind: 'section', course: 'DS', places: 'B' }), code('bad_input'));
  at(ta, 'saveSlot', { day: 1, period: 'p1', kind: '' });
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
  for (const [name, args] of [['createCourse', { name: 'x' }], ['joinCourse', { code: view().code }], ['attend', { course, week: 1, student: '900001' }], ['score', { course, item, student: '900001', score: 10 }], ['saveScores', { course, student: '900001', scores: { [item]: 10 } }], ['give', { course, item, student: '900001', amount: 1 }], ['dropCourse', { course }], ['leaveCourse', { course }], ['inviteTa', { course, number: '700002' }], ['dropTa', { course, user: ta }], ['findTa', { number: '700002' }], ['findCourse', { code: 'CS201' }], ['joinCourse', { code: 'CS201' }], ['removeStudent', { course, student: '900002' }]]) assert.throws(() => at(stu, name, args), code('forbidden'), name);
  assert.throws(() => at(other, 'joinCourse', { code: 'nope' }), code('bad_code'));
  at(other, 'joinCourse', { code: view().code.toLowerCase() });
  assert.equal(view().tas.length, 2);
  assert.deepEqual(at(other, 'me').contacts, {}); // each assistant has their own
  assert.equal(joinCode(s, s.courses[0]), view().code);
  assert.throws(() => at(ta, 'constructor', {}), code('bad_input'));
});

test('the ID on the list is all it takes: whoever holds it sees their own marks, and only theirs', () => {
  const { s, at, ta, stu, course, view, item, person } = setup();
  at(ta, 'score', { course, item, student: '900001', score: '٨٫٥' });
  at(ta, 'score', { course, item, student: '900002', score: 3 });
  const mine = at(stu, 'course', { course });
  assert.deepEqual(mine.items, [{ id: item, name: 'Quiz 1', max: 10, score: 8.5, minus: 0, plus: 0 }]);
  assert.equal(JSON.stringify(mine).includes('Youssef'), false);
  assert.deepEqual(mine.tas[0].contacts, { whatsapp: '201012345678' });

  // Someone who is on no list sees nothing. Added late, under a name written otherwise, they see everything at once, and the sheet has them in order.
  const late = person('student', 'Nour Tarek', 'n@eru.test', '900000');
  assert.throws(() => at(late, 'course', { course }), code('forbidden'));
  assert.deepEqual([at(late, 'courses'), at(late, 'taSchedules')], [[], { tas: [] }]);
  at(ta, 'addStudents', { course, text: '900000 Noor Tarek Ali' });
  at(ta, 'saveScores', { course, student: '900000', scores: { [item]: 7 } });
  assert.deepEqual(at(late, 'courses'), [{ id: course, name: 'DS', photo: '', tas: ['Ahmed Samy'] }]);
  assert.equal(at(late, 'course', { course }).items[0].score, 7);

  // Who never signs up is recorded all the same, and finds it all there on signing up one day.
  at(ta, 'attend', { course, week: 1, student: '900002' });
  assert.deepEqual(view().students.map(p => [p.id, p.member]), [['900000', true], ['900001', true], ['900002', false]]);
  assert.deepEqual(tabsOf(s)[0].rows.slice(12).map(r => [r[1].v, r.at(-1).v]), [['900000', 7], ['900001', 8.5], ['900002', 4]]);
  const youssef = person('student', 'Youssef Ibrahim', 'y@eru.test', '900002', { whatsapp: '@Youssef.I' });
  assert.deepEqual([at(youssef, 'course', { course }).items[0].score, at(youssef, 'course', { course }).attended], [3, 1]);
  // The assistant can write to whoever left a WhatsApp name; the other students never see it.
  assert.deepEqual(view().students.map(p => p.contacts), [{}, {}, { whatsapp: 'youssef.i' }]);
  assert.equal(JSON.stringify([at(stu, 'course', { course }), at(stu, 'taSchedules')]).includes('youssef.i'), false);
});

test('a WhatsApp name belongs to the person, and may be given, changed or left out', () => {
  const { at, ask, ta, stu, course, view } = setup();
  const seen = () => at(stu, 'course', { course }).tas[0].contacts;
  assert.deepEqual([at(ta, 'me').contacts, at(stu, 'me').contacts, seen()], [{ whatsapp: '201012345678' }, {}, { whatsapp: '201012345678' }]);
  at(ta, 'setPrefs', { whatsapp: '@Eru.TA' });
  assert.deepEqual([at(ta, 'me').contacts, seen()], [{ whatsapp: 'eru.ta' }, { whatsapp: 'eru.ta' }]);
  at(ta, 'saveCourse', { course, name: 'DS' }); // what is not sent stays
  assert.deepEqual([seen(), view().groupLink], [{ whatsapp: 'eru.ta' }, 'https://chat.whatsapp.com/Abc123']);
  at(ta, 'saveCourse', { course, name: 'DS', groupLink: '', whatsapp: '' });
  assert.deepEqual([seen(), view().groupLink], [{}, '']);
  assert.throws(() => at(stu, 'setPrefs', { whatsapp: 'a b' }), code('bad_whatsapp'));
  assert.throws(() => ask('student', 'Nour Tarek', 'n@eru.test', '900009', { whatsapp: 'x' }), code('bad_whatsapp'));
});

test('the QR code is fixed and cannot be forged', () => {
  const { s, at, ta, stu, course } = setup();
  const token = at(stu, 'me').qr;
  assert.equal(token, qrToken(s, '900001'));
  assert.deepEqual(at(ta, 'scan', { course, token }), { id: '900001', inCourse: true, name: 'Mariam Adel' });
  for (const bad of [token.replace('900001', '900002'), 'ERU.900001.0000000000000000', 'hello', token + '.x']) assert.throws(() => at(ta, 'scan', { course, token: bad }), code('bad_qr'), bad);
  at(ta, 'attend', { course, week: 2, student: '900001' });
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

test('the marks of one student are edited together: all of them, or none', () => {
  const { s, at, ta, course, view, item } = setup();
  at(ta, 'saveItem', { course, name: 'Project', max: 20 });
  const project = view().items[1].id, save = scores => at(ta, 'saveScores', { course, student: '900001', scores }), marks = () => view().students[0].scores;
  assert.deepEqual(save({ [item]: '٦', [project]: '17.5' }).record.scores, { [item]: 6, [project]: 17.5 });
  assert.throws(() => save({ [item]: 8, [project]: 21 }), code('bad_score'));
  assert.throws(() => save({ [item]: 8, i999: 1 }), code('not_found'));
  for (const bad of [undefined, null, {}, 'x']) assert.throws(() => save(bad), code('bad_input'));
  assert.throws(() => at(ta, 'saveScores', { course, student: '1', scores: { [item]: 1 } }), code('not_in_course'));
  save({ [item]: ' ', [project]: 17.5 }); // an emptied box takes the mark away, and an unchanged one writes no history
  assert.deepEqual(marks(), { [project]: 17.5 });
  assert.deepEqual(tabsOf(s)[1].rows.slice(1).map(r => r.slice(3).map(x => x.v)).slice(-2), [['Project', '', 17.5, 'Added'], ['Quiz 1', 6, '', 'Removed']]);
});

test('bonus is put on marks, never past what the item is out of', () => {
  const { s, at, ta, stu, course, view, item } = setup(), who = { course, student: '900001' };
  for (const [name, max] of [['Quiz 2', 10], ['Project', 10], ['Midterm', 20], ['Assignment', ''], ['Oral', 10]]) at(ta, 'saveItem', { course, name, max });
  const id = Object.fromEntries(view().items.map(i => [i.name, i.id])), me = () => at(stu, 'course', { course }), score = name => me().items.find(i => i.name === name).score;
  const sheet = () => { const { rows } = tabsOf(s)[0], heads = rows[10].map(x => x?.v); return title => title ? rows[12][heads.indexOf(title)].v : rows[12].at(-1).v; };
  at(ta, 'saveScores', { ...who, scores: { [id['Quiz 1']]: 6, [id['Quiz 2']]: 9, [id.Project]: 9, [id.Midterm]: 14, [id.Assignment]: 3 } });
  at(ta, 'adjust', { ...who, week: 1, kind: 'bonus', amount: 15 });
  const give = (name, amount) => at(ta, 'give', { ...who, item: id[name], amount }), total = sheet()();
  assert.throws(() => give('Quiz 1', 5), code('bonus_room')); // 6 and 5 make 11, out of 10
  give('Quiz 1', 4);
  assert.throws(() => give('Quiz 1', 1), code('bonus_room'));
  assert.deepEqual([score('Quiz 1'), me().left, me().bonus, me().items[0].plus], [10, 11, 15, 4]);
  give('Quiz 2', 1); give('Project', 0.5); give('Midterm', 2); // rare, and allowed
  assert.deepEqual([score('Quiz 2'), score('Project'), score('Midterm'), me().left], [10, 9.5, 16, 7.5]);
  assert.throws(() => give('Oral', 1), code('not_marked'));
  assert.throws(() => give('Assignment', 8), code('bonus_short'));
  give('Assignment', 7.5); // no maximum, so as much as there is
  assert.deepEqual([me().left, sheet()('Bonus'), sheet()('Quiz 1 (10)'), sheet()()], [0, 0, 10, total]); // moved, never counted twice
  for (const bad of [0, NaN, Infinity, '1', undefined, -9]) assert.throws(() => give('Quiz 1', bad), code('bad_input'), String(bad));
  assert.throws(() => at(ta, 'give', { ...who, student: '1', item, amount: 1 }), code('not_in_course'));

  // What was put on a mark comes back whenever it no longer fits, and only as much as that.
  assert.equal(at(ta, 'score', { ...who, item, score: 8 }).back, 2);
  assert.deepEqual([score('Quiz 1'), me().left], [10, 2]);
  assert.throws(() => at(ta, 'saveItem', { course, item: id.Project, name: 'Project', max: 8 }), code('max_low'));
  at(ta, 'saveItem', { course, item: id.Project, name: 'Project', max: 9 });
  assert.deepEqual([score('Project'), me().left], [9, 2.5]);
  give('Quiz 1', -2);
  assert.deepEqual([score('Quiz 1'), me().left, me().items[0].plus], [8, 4.5, 0]);
  assert.equal(at(ta, 'saveScores', { ...who, scores: { [id['Quiz 2']]: '' } }).back, 1);
  at(ta, 'removeItem', { course, item: id.Assignment });
  assert.deepEqual([me().left, view().students[0].gifts], [13, { [id.Midterm]: 2 }]);
  // A minus makes room, and taking it back takes the room away again.
  at(ta, 'saveScores', { ...who, scores: { [item]: 10 } });
  const minus = amount => at(ta, 'adjust', { ...who, week: 2, kind: 'minus', from: item, amount });
  minus(3); give('Quiz 1', 2);
  assert.equal(score('Quiz 1'), 9);
  assert.equal(minus(-2).back, 1);
  assert.deepEqual([score('Quiz 1'), me().left], [10, 12]);
  // A bonus that is already on a mark is not taken back from under it.
  give('Quiz 1', -1); give('Midterm', 4);
  assert.throws(() => at(ta, 'adjust', { ...who, week: 1, kind: 'bonus', amount: -10 }), code('bonus_spent'));
  at(ta, 'adjust', { ...who, week: 1, kind: 'bonus', amount: -9 });
  assert.equal(me().left, 0);

  const [, grades, attendance] = tabsOf(s), last = tab => tab.rows.slice(1).map(r => r.slice(3).map(x => x.v));
  assert.deepEqual(last(grades).filter(r => /Bonus/.test(r[3])).slice(0, 2), [['Quiz 1', 6, 10, 'Bonus added'], ['Quiz 2', 9, 10, 'Bonus added']]);
  assert.deepEqual(last(attendance).slice(0, 3), [[1, 15, 15, 'Bonus'], ['', -4, 11, 'Bonus put on Quiz 1'], ['', -1, 10, 'Bonus put on Quiz 2']]);
  assert.ok(last(attendance).some(r => r.join() === ',2,2,Bonus back from Quiz 1'));
});

test('removing a student or an account', () => {
  const { s, at, ta, other, stu, course, view, item, person } = setup();
  at(ta, 'attend', { course, week: 1, student: '900001' });
  at(ta, 'score', { course, item, student: '900001', score: 7 });
  assert.throws(() => at(other, 'unlink', { course, student: '900001' }), code('forbidden'));
  at(ta, 'unlink', { course, student: '900001' });
  assert.throws(() => at(stu, 'me'), code('auth'));
  assert.throws(() => at(ta, 'unlink', { course, student: '900001' }), code('not_found'));
  assert.deepEqual([view().students[0].member, view().students[0].scores[item]], [false, 7]); // the grades stay
  const again = person('student', 'Mariam Adel', 'again@eru.test', '900001');
  assert.equal(at(again, 'course', { course }).items[0].score, 7); // and wait for whoever signs up with the ID
  at(ta, 'adjust', { course, week: 1, student: '900001', kind: 'bonus', amount: 2 });
  at(ta, 'give', { course, item, student: '900001', amount: 1 });
  at(ta, 'removeStudent', { course, student: '900001' });
  assert.deepEqual(s.courses[0].gifts, {});
  assert.deepEqual(view().students.map(p => p.id), ['900002']);
  assert.equal(s.courses[0].scores[item]['900001'], undefined);
  assert.equal(s.courses[0].att['900001'], undefined);
});

test('the admin stops an assistant and opens the account again, and nothing is lost', () => {
  const { s, at, ask, admin, ta, other, stu, course, view, item } = setup();
  at(other, 'joinCourse', { code: 'CS201' }); at(ta, 'score', { course, item, student: '900001', score: 7 }); at(ta, 'saveSlot', { day: 4, period: 'p3', kind: 'section', course: 'DS' });
  s.users.find(u => u.id === ta).push = [{ endpoint: 'x' }]; at(ta, 'setPrefs', { notify: true });
  assert.notEqual(nextWake(s, T), null);
  for (const who of [ta, stu]) for (const name of ['staff', 'setStopped']) assert.throws(() => at(who, name, { user: other, stop: true }), code('forbidden'));
  for (const user of [stu, admin, 'u99', ask('ta', 'Salma Tarek', 'salma@eru.test', '700009')]) assert.throws(() => at(admin, 'setStopped', { user, stop: true }), code('not_found'));
  at(admin, 'setStopped', { user: ta, stop: true });
  assert.deepEqual(at(admin, 'staff').map(x => [x.name, x.stopped]), [['Ahmed Samy', true], ['Mona Adel', false]]);
  assert.equal(at(ta, 'me').state, 'stopped');
  for (const [name, args] of [['course', { course }], ['courses'], ['joinCourse', { code: 'CS201' }], ['begin'], ['score', { course, item, student: '900001', score: 1 }]]) assert.throws(() => at(ta, name, args), code('stopped'), name);
  assert.equal(nextWake(s, T), null);   // and nothing rings
  assert.throws(() => at(other, 'findTa', { number: '700001' }), code('no_ta'));
  assert.throws(() => ask('ta', 'Someone Else', 'z@eru.test', '700001'), code('staff_id_taken'));   // the ID is still theirs
  // Students see who is left, and their marks as they were.
  const seen = at(stu, 'course', { course });
  assert.deepEqual([seen.tas.map(x => x.name), seen.times, seen.items[0].score, at(stu, 'courses')[0].tas, at(stu, 'taSchedules').tas.map(x => x.name)], [['Mona Adel'], [], 7, ['Mona Adel'], ['Mona Adel']]);
  at(admin, 'setStopped', { user: ta, stop: false });
  assert.deepEqual([at(ta, 'me').state, view().tas.length, view().owner, view().times.length, at(stu, 'course', { course }).tas.length], ['', 2, true, 1, 2]);
});

test('the admin can delete a stopped assistant for good, and nobody else', () => {
  const { s, at, ask, admin, ta, other, stu, course, view } = setup(), number = at(other, 'me').staffId;
  const own = at(other, 'createCourse', { name: 'Alone', courseCode: 'cs900' }).id;
  for (const who of [ta, stu]) assert.throws(() => at(who, 'deleteTa', { user: other }), code('forbidden'));
  for (const user of [other, stu, admin, 'u99']) assert.throws(() => at(admin, 'deleteTa', { user }), code('not_found'));   // one that still works is stopped first
  at(admin, 'setStopped', { user: other, stop: true });
  assert.deepEqual(at(admin, 'staff').map(x => x.alone), [[], ['Alone']]);
  at(admin, 'deleteTa', { user: other });
  assert.deepEqual([at(admin, 'staff').map(x => x.id), s.courses.map(c => c.id), view().students.length], [[ta], [course], 2]);
  assert.ok(!s.courses.some(c => c.id === own));
  assert.throws(() => at(other, 'me'), code('auth'));
  ask('ta', 'Mona Adel', 'mona@eru.test', number);   // the email and the ID are free again
  assert.deepEqual(s.audit.at(-1), { at: s.audit.at(-1).at, by: admin, what: 'delete', user: other });
});

test('a name can be changed once the account is approved, and by the same rule as when it was made', () => {
  const { s, at, ask, admin, ta, stu, course, view } = setup();
  at(ta, 'setPrefs', { name: '  Ahmed   Reda ' });
  assert.deepEqual([at(ta, 'me').name, at(stu, 'course', { course }).tas[0].name], ['Ahmed Reda', 'Ahmed Reda']);
  for (const [name, why] of [['Ahmed Reda Samy', 'two_names'], ['Ahmed', 'two_names'], ['', 'empty'], ['أحمد رضا', 'english']]) assert.throws(() => at(ta, 'setPrefs', { name }), code(why), why);
  at(stu, 'setPrefs', { name: 'Mariam Adel Samy Ali Omar' });
  assert.deepEqual([at(stu, 'me').name, view().students[0].name], ['Mariam Adel Samy Ali Omar', 'Mariam Adel']);   // the list is the assistants' own
  assert.throws(() => at(stu, 'setPrefs', { name: 'Mariam' }), code('full_name'));
  const waiting = ask('student', 'Nour Samy', 'n@eru.test', '900050');
  for (const who of [waiting, admin]) assert.throws(() => at(who, 'setPrefs', { name: 'Someone Else' }), code('forbidden'));
  assert.deepEqual(s.audit.filter(x => x.what === 'rename').map(x => [x.by, x.was]), [[ta, 'Ahmed Samy'], [stu, 'Mariam Adel']]);
});

test('an assistant can change their ID to one that nobody has, and a student cannot', () => {
  const { s, at, ask, admin, ta, other: mona, stu, course, view } = setup(), other = at(mona, 'me').staffId, before = at(ta, 'me').staffId;
  at(ta, 'setPrefs', { staffId: ' ٧٠٠٥٥٥ ' });
  assert.equal(at(ta, 'me').staffId, '700555');
  assert.throws(() => at(ta, 'setPrefs', { staffId: other }), code('staff_id_taken'));
  for (const bad of ['', 'abc', '1', 'x'.repeat(30)]) assert.throws(() => at(ta, 'setPrefs', { staffId: bad }), code('bad_id'), bad);
  at(ta, 'setPrefs', { staffId: '700555' });   // their own is not taken by somebody else
  assert.deepEqual([at(ta, 'me').staffId, view().students.length > 0, at(stu, 'courses').length], ['700555', true, 1]);
  const waiting = ask('ta', 'Nour Samy', 'n@eru.test', before);   // the old one is free again
  for (const who of [waiting, stu, admin]) assert.throws(() => at(who, 'setPrefs', { staffId: '700600' }), code('forbidden'));
  at(admin, 'setStopped', { user: mona, stop: true });
  assert.throws(() => at(ta, 'setPrefs', { staffId: other }), code('staff_id_taken'));
  assert.deepEqual(s.audit.filter(x => x.what === 'new_id').map(x => [x.by, x.was]), [[ta, before]]);
});

test('names are written in English, whatever the language of the screen', () => {
  const { s, at, ask, ta, stu, course, view, item } = setup();
  const english = code('english');
  assert.throws(() => ask('ta', 'أحمد سامى', 'a@eru.test'), english);
  assert.throws(() => ask('student', 'Mariam مريم', 'n@eru.test', '900007'), english);
  for (const [name, args] of [['createCourse', { name: 'هياكل البيانات' }], ['saveCourse', { course, name: '=DS' }],
    ['saveItem', { course, name: 'كويز' }], ['saveSlot', { day: 4, period: 'p2', kind: 'section', course: 'رسومات' }]]) assert.throws(() => at(ta, name, args), english, name);
  assert.throws(() => at(stu, 'saveSlot', { day: 4, period: 'p2', kind: 'lecture', course: 'ذكاء' }), english);
  assert.throws(() => at(ta, 'addStudents', { course, text: '900009 على حسن' }), english);
  assert.deepEqual(at(ta, 'addStudents', { course, text: '900009 على حسن\n900010 \u200fO\u2019Neil Sami\u200f' }), { added: 1, changed: 0, bad: [], foreign: ['900009 على حسن'] });
  assert.equal(view().students.at(-1).name, "O'Neil Sami");
  assert.equal(at(ta, 'saveItem', { course, item, name: 'Quiz ١' }).ok, true); // Arabic digits are just digits
  assert.equal(view().items[0].name, 'Quiz 1');
  // A building and a lab are places, not names.
  assert.equal(at(ta, 'saveSlot', { day: 4, period: 'p2', kind: 'section', course: 'DS', places: [{ building: 'مبنى ب', lab: '3' }] }).ok, true);
  assert.equal(s.users.find(u => u.id === ta).schedule['4:p2'].places[0].building, 'مبنى ب');
});

test('a course\'s code is put right, however it is typed', () => {
  const { at, ta } = setup();
  for (const typed of ['cs 307', ' CS307 ', 'cS\u00a03 07', 'cs٣٠٧', 'CS\u200f307']) { assert.equal(core.codeForm(typed), 'CS307', typed); assert.equal(core.cleanCode(typed), core.codeForm(typed)); }
  assert.equal(core.codeForm('cs-307/b'), 'CS-307/B');
  assert.equal(at(ta, 'findCourse', { code: 'c s 2 0 1' }).found.code, 'CS201');
});

test('the marks of a whole file go in together: all of them, or none', () => {
  const { s, at, ta, other, stu, course, view, item, person } = setup(), scores = () => view().students.map(p => p.scores), columns = [{ item }, { name: 'Midterm', max: '20' }];
  at(ta, 'addStudents', { course, text: '900003 Omar Hany' });
  assert.deepEqual(at(ta, 'saveMarks', { course, columns, rows: [['900001', 7.5, 18], ['900002', null, 12], ['900003', '9', null]] }), { saved: 4, back: 0 });
  const mid = view().items[1];
  assert.deepEqual([mid.name, mid.max, scores()], ['Midterm', 20, [{ [item]: 7.5, [mid.id]: 18 }, { [mid.id]: 12 }, { [item]: 9 }]]);   // where the file had nothing, nothing is recorded, and what was there stays
  const before = JSON.stringify(s), rows = [['900001', 5]];
  for (const [given, why] of [[{ columns: [{ item }], rows: [['900001', 3], ['900002', 11]] }, 'bad_score'], [{ columns: [{ item }], rows: [['900001', 3], ['990000', 4]] }, 'not_in_course'], [{ columns: [{ item }], rows: [['900001', 'x']] }, 'bad_score'], [{ columns: [{ item }], rows: [['900001', 1, 2]] }, 'bad_input'],
    [{ columns: [{ item }, { item }], rows: [['900001', 1, 2]] }, 'bad_input'], [{ columns: [{ name: 'midterm' }], rows }, 'item_exists'], [{ columns: [{ name: '' }], rows }, 'empty'], [{ columns: [{ name: 'شيت' }], rows }, 'english'], [{ columns: [{ item: 'i99' }], rows }, 'not_found'],
    [{ columns: [], rows }, 'bad_input'], [{ columns: [{ item }], rows: [] }, 'bad_input'], [{ columns: [{ item }], rows: 'x' }, 'bad_input'], [{ columns: [{ item }], rows: [null] }, 'not_in_course'], [{ rows }, 'bad_input']]) { const copy = structuredClone(s); assert.throws(() => run(copy, ta, 'saveMarks', { course, ...given }, T), code(why), JSON.stringify(given)); }
  assert.equal(JSON.stringify(s), before);
  for (const who of [other, stu]) assert.throws(() => at(who, 'saveMarks', { course, columns: [{ item }], rows }), e => ['forbidden', 'not_found'].includes(e.code));
  // A bonus that no longer fits under its mark goes back, and a doctor's hand is seen in the history as anywhere else.
  at(ta, 'adjust', { course, week: 1, student: '900001', kind: 'bonus' }); at(ta, 'give', { course, student: '900001', item, amount: 1 });
  const dr = person('dr', 'Samy Fathy', 'samy@eru.test'); at(dr, 'joinCourse', { code: 'CS201' });
  assert.deepEqual(at(dr, 'saveMarks', { course, columns: [{ item }], rows: [['900001', 10], ['900003', 9]] }), { saved: 2, back: 1 });
  assert.match(JSON.stringify(s.courses[0].log.grades.at(-1)), /by Dr\. Samy Fathy/);
});

test('a whole year of the faculty fits in one course', () => {
  const { at, ta, course, view } = setup(), list = Array.from({ length: 1498 }, (_, i) => `${910000 + i}\tTrial Student Number ${i % 9 + 1}`), t0 = performance.now();
  assert.equal(at(ta, 'addStudents', { course, text: list.join('\n') }).added, 1498);
  assert.equal(view().students.length, 1500);
  assert.throws(() => at(ta, 'addStudents', { course, text: '990001 One Too Many' }), code('too_many_students'));
  assert.equal(at(ta, 'addStudents', { course, text: '910000 Trial Another Name' }).changed, 1);   // a name can still be corrected
  at(ta, 'saveMarks', { course, columns: [{ name: 'Final', max: 60 }], rows: view().students.map(p => [p.id, 41.5]) });
  assert.equal(view().students.every(p => Object.values(p.scores).includes(41.5)), true);
  assert.ok(performance.now() - t0 < 4000);
});

test('a course carries what the sheet writes above the marks', () => {
  const { at, ta, course, view } = setup();
  assert.deepEqual(['courseCode', 'department', 'faculty'].map(k => view()[k]), ['CS201', '', 'Faculty of Artificial Intelligence']);
  at(ta, 'saveCourse', { course, name: 'DS', courseCode: 'CS٣07', department: 'Data Science', faculty: '', section: '2', term: 'Spring 2026/2027' });
  assert.deepEqual(['courseCode', 'department', 'faculty', 'section', 'term'].map(k => view()[k]), ['CS307', 'Data Science', '', undefined, undefined]); // no section and no term
  at(ta, 'saveCourse', { course, name: 'DS' }); // what is not sent stays
  assert.equal(view().courseCode, 'CS307');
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
  const tabs = tabsOf(s);
  assert.deepEqual(tabs.map(x => x.name), ['Sheet1', 'GradeLog', 'AttendanceLog']);
  const [marks, grades, attendance] = tabs, at1 = (r, c) => marks.rows[r - 1][c - 1].v;
  const titles = marks.rows[10].slice(1).map(x => x.v);
  assert.deepEqual(titles.slice(0, 3), ['Code', 'Student Name', 'Week 1']);
  assert.deepEqual(titles.slice(2, 13), [1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12].map(n => `Week ${n}`)); // no column for the midterm week
  assert.deepEqual(titles.slice(13), ['Attendance', 'Bonus', 'Quiz 1 (10)', 'Quiz 2', 'Total Quiz', 'Lab quiz', 'Project', 'Midterm', 'Final', '']); // Total is headed above
  assert.deepEqual(marks.rows[9].map(x => x?.v).filter(Boolean), ['Attendance', 'Class Work', 'Mi-T', 'Final', 'Total']);
  assert.deepEqual([at1(1, 4), at1(6, 2), at1(6, 4), at1(7, 2), at1(7, 4)], ['Student Course Attendance', 'Course Code', 'CS201', 'Staff Member', 'Eng. Ahmed Samy, Eng. Mona Adel']);
  assert.equal(/Section|Fall|Term/.test(JSON.stringify(marks.rows.slice(0, 12))), false);
  const row = marks.rows[12], col = title => row[marks.rows[10].findIndex(x => x?.v === title)];
  assert.deepEqual([row[1].v, row[2].v, row[3].v, row[4].v, row[5].v], ['900001', 'Mariam Adel', 1, '', 1]);
  assert.deepEqual([col('Total Quiz').v, col('Attendance').v, col('Bonus').v, col('Midterm').v, row.at(-1).v], [17, 2, 1, 15, 35]);
  assert.equal(col('Total Quiz').f, 'IF(COUNT(Q13:R13)=0,"",SUM(Q13:R13))');
  assert.equal(col('Attendance').f, 'SUM(D13:N13)');
  assert.equal(row.at(-1).f, 'SUM(O13,P13,S13,T13,U13,V13,W13)'); // the quiz total once, then everything else
  assert.deepEqual(grades.rows.slice(1).map(r => r.slice(1).map(x => x.v)), [
    ['900001', 'Mariam Adel', 'Quiz 1', '', 7, 'Added'], ['900001', 'Mariam Adel', 'Quiz 1', 7, 9, 'Updated'],
    ['900001', 'Mariam Adel', 'Quiz 2', '', 8, 'Added'], ['900001', 'Mariam Adel', 'Midterm', '', 15, 'Added']]);
  assert.equal(grades.rows[1][0].v, 46387 + (10 * 60 + 20) / 1440); // 31 December 2026, 10:20 in Cairo, as a sheet counts days
  assert.deepEqual(attendance.rows.slice(1).map(r => r.slice(3).map(x => x.v)), [
    [1, 0, 0, 'Attendance'], [3, 0, 0, 'Attendance'], [1, 2, 2, 'Bonus'], [3, -1, 1, 'Minus']]);
  // Only the course's own assistants get the workbook, and nobody gets another student's history.
  assert.equal(at(ta, 'gradebook', { course }).staff.length, 2);
  assert.throws(() => at(stu, 'gradebook', { course }), code('forbidden'));
  assert.equal(JSON.stringify(at(stu, 'course', { course })).includes('900002'), false);
  assert.equal('log' in at(ta, 'course', { course }), false);
  at(ta, 'removeStudent', { course, student: '900001' });
  assert.deepEqual([s.courses[0].log.grades, s.courses[0].log.attendance], [[], []]);
});

test('reminders ring once before a filled period, in Cairo time, and never for empty ones', () => {
  const { s, at, ta, stu } = setup();
  assert.deepEqual(wallClock(T), { date: '2026-12-31', day: 4, minutes: 10 * 60 + 20 });
  at(ta, 'saveSlot', { day: 4, period: 'p2', kind: 'section', course: 'DS', places: [{ building: 'B', lab: '3' }, { building: 'C' }] });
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
  assert.equal(reminder('ar', due[0]).body, '10:30 ص · مبنى B لاب 3 · مبنى C');
  assert.equal(reminder('en', { ...due[0], left: 0 }).title, 'Section DS now');
  assert.deepEqual([1, 2, 7].map(left => reminder('ar', { ...due[0], left }).title), ['سكشن DS بعد دقيقة', 'سكشن DS بعد دقيقتين', 'سكشن DS بعد 7 دقايق']);
  // Russian is paused: an account that chose it reads as English.
  assert.equal(reminder('ru', { ...due[0], left: 0 }).title, 'Section DS now');
  assert.deepEqual(['ar', 'en', 'ru', 'xx', null].map(knownLang), ['ar', 'en', 'en', 'ar', 'ar']);
});

test('the clock is told when to look next: at the next reminder, or after midnight', () => {
  const { s, at, ta, stu } = setup(), early = T - 60 * 60_000 + 31_000; // 9:20 and 31 seconds
  at(ta, 'saveSlot', { day: 4, period: 'p2', kind: 'office' });    // 10:30
  at(stu, 'saveSlot', { day: 4, period: 'p3', kind: 'lecture', course: 'AI' }); // 12:00
  assert.equal(nextWake(s, early), null); // no phone to ring
  for (const id of [ta, stu]) Object.assign(s.users.find(u => u.id === id), { notify: true, push: [{ endpoint: 'x' }] });
  assert.equal(nextWake(s, early), T);    // 10:20, on the minute
  assert.equal(nextWake(s, T), T);        // due now
  dueReminders(s, T);
  assert.equal(nextWake(s, T), T + 90 * 60_000); // 11:50
  dueReminders(s, T + 90 * 60_000);
  assert.deepEqual(wallClock(nextWake(s, T + 91 * 60_000)), { date: '2027-01-01', day: 5, minutes: 1 }); // nothing left today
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
  assert.deepEqual(at(ta, 'me').schedule['4:p2'], { kind: 'office', places: [] }); // what was written is back
  assert.equal(dueReminders(s, T).length, 1);
});

test('five busy days make a hard week, six days away make none at all, and the midterm week is neither', () => {
  const { at, ta, stu } = setup(), says = who => { const me = at(who, 'me'); return [core.hardWeek(me), core.allOff(me)]; };
  for (const day of [6, 0, 1, 2]) at(ta, 'saveSlot', { day, period: 'p1', kind: 'office' });
  at(ta, 'saveSlot', { day: 3, period: 'p3', kind: '', note: 'قهوة' });   // a free hour is no work, whatever is planned for it
  assert.deepEqual(says(ta), [false, false]);
  at(ta, 'saveSlot', { day: 3, period: 'p1', kind: 'quality' });
  assert.deepEqual(says(ta), [true, false]);
  at(ta, 'saveDay', { day: 3, type: 'research' });
  assert.deepEqual(says(ta), [false, false]);
  for (const day of core.DAYS) at(ta, 'saveDay', { day, type: 'off' });
  assert.deepEqual(says(ta), [false, true]);
  at(ta, 'openDays'); at(ta, 'saveWeek', { week: 6 });
  assert.deepEqual([says(ta), says(stu)], [[false, false], [false, false]]);
});

test('a course is known by the first letter of each of its words, and a person by two', () => {
  assert.deepEqual(['Dr. Samy Fathy', 'Samy Fathy', 'Drew Adams', 'Dr.'].map(name => initials(name)), ['SF', 'SF', 'DA', 'D']);   // a title is not part of a name
  for (const [name, letters] of [['Computer Graphics', 'CG'], ['Object Oriented Programming (trial)', 'OOP'], ['Introduction to Data Structures and Algorithms', 'IDSA'], ['Object-Oriented Design & Analysis', 'OODA'], ['Math 2', 'M2'], ['Physics', 'P'], ['The', 'T'], ['', '?']]) assert.equal(initials(name, 4), letters, name);
  for (const [name, letters] of [['Ahmed Hassan Ali', 'AH'], ['Mariam', 'M'], ['Ahmed (trial)', 'A'], ['أحمد', 'أ']]) assert.equal(initials(name), letters, name);
});

test('a full mark is praised by its name, and marks that are very good together without one', () => {
  const item = (name, score, max = 10) => ({ name, score, max }), names = items => { const { full, great } = praise(items); return [full.map(x => x.name), great]; };
  assert.deepEqual(names([item('Quiz 1', 10), item('Quiz 2', 4), item('Midterm', null, 20)]), [['Quiz 1'], false]);
  assert.deepEqual(names([item('Quiz 1', 9), item('Midterm', 16.5, 20)]), [[], true]);   // 25.5 of 30
  assert.deepEqual(names([item('Quiz 1', 9), item('Midterm', 16, 20)]), [[], false]);
  assert.deepEqual(names([item('Quiz 1', 9)]), [[], false]);   // one mark is too little to go by
  assert.deepEqual(names([item('Project', 7, null), item('Quiz 1', null)]), [[], false]);   // out of nothing, and not marked yet
  assert.deepEqual(names([]), [[], false]);
});

test('a picture never leaves a gap in its frame, however it is moved', () => {
  const f = framing(1600, 1000), edges = () => { const { x, y, side } = f.square(); return [x, y, x + side, y + side].map(Math.round); };
  assert.deepEqual(edges(), [300, 0, 1300, 1000]);   // the middle of it, as large as it goes
  f.move(-9, 9); assert.deepEqual(edges(), [600, 0, 1600, 1000]);
  f.zoom(2); assert.deepEqual(edges(), [850, 250, 1350, 750]);
  f.move(.5, .5); assert.deepEqual(edges(), [600, 0, 1100, 500]);
  f.zoom(100); assert.equal(f.view.zoom, 4); f.zoom(0); assert.deepEqual(edges(), [350, 0, 1350, 1000]);
});

test('when every day is off, one step brings back the days that have something written on them', () => {
  const { at, ta, stu } = setup(), days = who => at(who, 'me').days;
  at(ta, 'saveSlot', { day: 0, period: 'p1', kind: 'section', course: 'DS' }); at(ta, 'saveSlot', { day: 3, period: 'p2', kind: 'office' });
  at(ta, 'saveSlot', { day: 2, period: 'p2', kind: '', note: 'قهوة' });   // a plan for a free hour is not work
  for (const day of core.DAYS) at(ta, 'saveDay', { day, type: day === 1 ? 'research' : 'off' });
  at(ta, 'openDays');
  assert.deepEqual(days(ta), { 1: 'research', 2: 'off', 4: 'off', 6: 'off' });
  // With nothing written anywhere, all of them are ordinary days again.
  for (const day of core.DAYS) at(stu, 'saveDay', { day, type: 'off' });
  at(stu, 'openDays');
  assert.deepEqual(days(stu), {});
});

test('a student sees the weeks of their own assistants only', () => {
  const { at, ta, other, stu, course, person } = setup();
  at(ta, 'saveSlot', { day: 6, period: 'p1', kind: 'section', course: 'DS', places: [{ building: 'B', lab: '3' }, { building: 'A', lab: '1' }] });
  at(ta, 'saveSlot', { day: 0, period: 'p1', kind: 'office' });
  at(ta, 'saveDay', { day: 0, type: 'off' });
  at(other, 'createCourse', { name: 'Graphics', courseCode: 'CG401' }); // Mariam is not in it
  const seen = at(stu, 'taSchedules');
  assert.deepEqual(seen.tas.map(x => [x.name, x.courses, x.days, Object.keys(x.schedule)]), [['Ahmed Samy', ['DS'], { 0: 'off' }, ['6:p1']]]);
  assert.deepEqual(Object.keys(seen.tas[0]).sort(), ['courses', 'days', 'id', 'name', 'periods', 'photo', 'schedule', 'term']); // no email, nothing else
  assert.equal(seen.tas[0].schedule['6:p1'].places.length, 2); // every place, so nobody waits at the wrong door
  assert.throws(() => at(ta, 'taSchedules'), code('forbidden'));
  const outsider = person('student', 'Sara Mahmoud', 'sara@eru.test', '900009');
  assert.deepEqual(at(outsider, 'taSchedules'), { tas: [] });
  at(ta, 'removeStudent', { course, student: '900001' });
  assert.deepEqual(at(stu, 'taSchedules').tas, []);
});

test('the sheet has only the columns the assistant added, and students go by ID', () => {
  const { s, at, ta, course } = setup();
  const marks = () => tabsOf(s)[0];
  const heads = () => marks().rows[10].slice(14).map(x => x.v); // after Code, Student Name and the 11 weeks
  at(ta, 'removeItem', { course, item: at(ta, 'course', { course }).items[0].id });
  assert.deepEqual(heads(), ['Attendance', 'Bonus', '']);
  assert.deepEqual(marks().rows[9].map(x => x?.v).filter(Boolean), ['Attendance', 'Class Work', 'Total']);
  for (const name of ['Quiz 1', 'Quiz 2', 'Oral']) at(ta, 'saveItem', { course, name });
  assert.deepEqual(heads(), ['Attendance', 'Bonus', 'Quiz 1', 'Quiz 2', 'Total Quiz', 'Oral', '']);
  at(ta, 'addStudents', { course, text: '1000000 Zed\n899999 Early' });
  const ids = ['899999', '900001', '900002', '1000000'];
  assert.deepEqual(marks().rows.slice(12).map(r => r[1].v), ids);
  assert.deepEqual(at(ta, 'course', { course }).students.map(p => p.id), ids);
  assert.match(marks().rows[12].at(-1).f, /13\)$/); // every formula points at its own line
  assert.match(marks().rows[15].at(-1).f, /16\)$/);
});

test('the code of a course brings everyone who teaches it into one and the same course', () => {
  const { s, at, ta, other, stu, course, view, item, person } = setup();
  at(ta, 'score', { course, item, student: '900001', score: 7 });
  // It is read the same however it is typed, and a course cannot do without it.
  for (const typed of ['cs201', ' CS 201 ', 'Cs-201', 'cs٢٠١']) assert.deepEqual(at(other, 'findCourse', { code: typed }).found, { id: course, name: 'DS', code: 'CS201', tas: ['Ahmed Samy'], students: 2, mine: false }, typed);
  assert.equal(JSON.stringify(at(other, 'findCourse', { code: 'CS201' })).includes('Mariam'), false);   // who is on the list is not told
  assert.deepEqual(at(other, 'findCourse', { code: ' cs 307 ' }), { code: 'CS307' });   // free, as it will be kept
  for (const [courseCode, why] of [['', 'empty'], [undefined, 'empty'], ['  ', 'empty'], ['ع١٠١', 'bad_course_code'], ['DS', 'bad_course_code'], ['A1', 'bad_course_code'], ['=CS201', 'bad_course_code'], ['C'.repeat(20) + '1', 'bad_course_code']]) {
    assert.throws(() => at(other, 'createCourse', { name: 'Graphics', courseCode }), code(why), String(courseCode));
    if (courseCode !== undefined) assert.throws(() => at(ta, 'saveCourse', { course, name: 'DS', courseCode }), code(why), courseCode);
  }
  // Nobody makes it a second time, whatever they call it.
  assert.throws(() => at(other, 'createCourse', { name: 'Data Structures', courseCode: 'cs-201' }), code('code_used'));
  // A code that was typed wrong is noticed by the name. It may also be another course, if its assistant says so.
  assert.throws(() => at(other, 'createCourse', { name: ' ds ', courseCode: 'CS210' }), code('name_used'));
  assert.equal(at(other, 'findCourse', { name: 'D.S.' }).found.code, 'CS201');
  const second = at(other, 'createCourse', { name: 'DS', courseCode: 'CS210', apart: true }).id;
  assert.throws(() => at(other, 'saveCourse', { course: second, name: 'DS', courseCode: 'CS 201' }), code('code_used'));
  at(other, 'saveCourse', { course: second, name: 'Discrete Structures', courseCode: 'cs 210' });   // its own code is no clash
  assert.equal(at(other, 'course', { course: second }).courseCode, 'CS210');

  // The code alone is enough: the same students, the same marks, and each other.
  assert.deepEqual(at(other, 'joinCourse', { code: 'cs201' }), { id: course, name: 'DS', fresh: true });
  assert.equal(at(other, 'joinCourse', { code: 'cs201' }).fresh, false);
  const theirs = at(other, 'course', { course });
  assert.deepEqual([theirs.students, theirs.items, theirs.tas.map(x => x.name)], [view().students, view().items, ['Ahmed Samy', 'Mona Adel']]);
  assert.equal(at(other, 'findCourse', { code: 'CS201' }).found.mine, true);
  at(other, 'score', { course, item, student: '900002', score: 9 });
  assert.equal(view().students[1].scores[item], 9);
  assert.deepEqual(at(other, 'courses').map(c => c.code), ['CS201', 'CS210']);
  // The link that a colleague sends carries a code of its own, which stays when the other one changes.
  const third = person('ta', 'Salma Tarek', 'salma@eru.test', '700009'), link = view().code;
  at(ta, 'saveCourse', { course, name: 'DS', courseCode: 'CS202' });
  assert.throws(() => at(third, 'joinCourse', { code: 'CS201' }), code('bad_code'));
  assert.equal(at(third, 'findCourse', { code: link }).found.id, course);
  assert.equal(at(third, 'joinCourse', { code: link }).id, course);
});

test('a doctor takes anyone out of their course, and no assistant takes a doctor out', () => {
  const { s, at, ta, other, course, view, person } = setup(), dr = person('dr', 'Laila Hassan', 'laila@eru.test'), second = person('dr', 'Samy Fathy', 'samy@eru.test'), outside = person('dr', 'Nour Adel', 'nour@eru.test');
  for (const who of [other, dr, second]) at(who, 'joinCourse', { code: 'CS201' });
  assert.throws(() => at(ta, 'dropTa', { course, user: dr }), code('doctor_stays'));   // not even where the assistant made the course
  assert.throws(() => at(other, 'dropTa', { course, user: dr }), code('not_owner'));
  assert.throws(() => at(outside, 'dropTa', { course, user: ta }), code('forbidden'));   // only in a course of theirs
  assert.equal(view().tas.length, 4);
  at(dr, 'dropTa', { course, user: other }); at(dr, 'dropTa', { course, user: second });
  at(dr, 'dropTa', { course, user: ta });   // whoever made it as well, and then it is the doctor's
  assert.deepEqual([at(dr, 'course', { course }).tas.map(x => x.id), at(dr, 'course', { course }).owner], [[dr], true]);
  assert.throws(() => at(ta, 'course', { course }), code('forbidden')); assert.throws(() => at(ta, 'joinCourse', { code: 'CS201' }), code('taken_out'));
  assert.throws(() => at(dr, 'dropTa', { course, user: dr }), code('not_found'));
  assert.deepEqual(s.audit.slice(-3).map(x => [x.by, x.what]), Array(3).fill([dr, 'drop_ta']));
});

test('whoever made a course takes out an assistant who is not in it, and no code lets them in again', () => {
  const { s, at, ta, other, course, view, item, person } = setup(), third = person('ta', 'Salma Tarek', 'salma@eru.test', '700009');
  for (const who of [other, third]) at(who, 'joinCourse', { code: 'CS201' });
  at(other, 'score', { course, item, student: '900001', score: 6 });
  at(other, 'saveTime', { course, ta: other, day: 0, from: '08:00', to: '08:45' });
  assert.equal(view().times.length, 1);
  for (const [who, user, why] of [[other, third, 'not_owner'], [other, ta, 'not_owner'], [ta, ta, 'not_found'], [ta, 'u99', 'not_found']]) assert.throws(() => at(who, 'dropTa', { course, user }), code(why), why);
  at(ta, 'dropTa', { course, user: other });
  assert.throws(() => at(other, 'course', { course }), code('forbidden'));
  assert.deepEqual([view().tas.map(x => x.name), view().times, view().students[0].scores[item]], [['Ahmed Samy', 'Salma Tarek'], [], 6]);   // the marks they entered stay
  for (const typed of ['CS201', view().code]) assert.throws(() => at(other, 'joinCourse', { code: typed }), code('taken_out'), typed);
  assert.throws(() => at(ta, 'dropTa', { course, user: other }), code('not_found'));
  // Being asked back is another matter, and after that the code works for them too.
  at(third, 'inviteTa', { course, number: '700002' }); at(other, 'answerInvite', { course, accept: true });
  at(other, 'leaveCourse', { course });
  assert.equal(at(other, 'joinCourse', { code: 'CS201' }).fresh, true);
  at(ta, 'dropTa', { course, user: third });
  core.dropAccount(s, third);
  assert.deepEqual(s.courses[0].out, []);
});

test('a course that comes back after its code went to another one gets a number after it', () => {
  const { at, ta, other, course, view } = setup();
  at(ta, 'dropCourse', { course });
  assert.equal(at(other, 'findCourse', { code: 'CS201' }).code, 'CS201');   // what was deleted holds nothing back
  const next = at(other, 'createCourse', { name: 'DS', courseCode: 'CS201' }).id;
  at(ta, 'restoreCourse', { course });
  assert.deepEqual([view().courseCode, at(other, 'course', { course: next }).courseCode], ['CS201-2', 'CS201']);
  at(ta, 'dropCourse', { course }); at(ta, 'restoreCourse', { course });
  assert.equal(view().courseCode, 'CS201-2');
});

test('a colleague is asked in by their ID, and nothing opens until they say yes', () => {
  const { s, at, admin, ask, ta, other, stu, course, view } = setup();
  const waiting = ask('ta', 'Salma Tarek', 'salma@eru.test', '700009');
  assert.deepEqual(at(ta, 'findTa', { number: ' ٧٠٠٠٠٢ ' }), { id: other, name: 'Mona Adel' }); // to be read before asking
  for (const number of ['700009', '900001', '123456']) assert.throws(() => at(ta, 'findTa', { number }), code('no_ta'), number); // not approved, a student, nobody
  assert.throws(() => at(other, 'inviteTa', { course, number: '700002' }), code('forbidden'));
  assert.throws(() => at(ta, 'inviteTa', { course, number: '700001' }), code('already_ta'));
  assert.deepEqual(at(ta, 'inviteTa', { course, number: '700002' }), { user: other, name: 'Mona Adel', doctor: false, fresh: true });
  assert.equal(at(ta, 'inviteTa', { course, number: '700002' }).fresh, false); // asked once
  assert.deepEqual([view().invites, view().tas.length], [[{ user: other, name: 'Mona Adel', doctor: false }], 1]);
  assert.deepEqual(at(other, 'me').invites, [{ id: course, name: 'DS', from: 'Ahmed Samy' }]);
  assert.throws(() => at(other, 'course', { course }), code('forbidden')); // not yet
  assert.throws(() => at(stu, 'answerInvite', { course, accept: true }), code('forbidden'));

  at(other, 'answerInvite', { course, accept: false });
  assert.deepEqual([view().invites, view().tas.length, at(other, 'me').invites], [[], 1, []]);
  assert.throws(() => at(other, 'answerInvite', { course, accept: true }), code('not_found')); // the answer was given
  at(ta, 'inviteTa', { course, number: '700002' }); at(ta, 'cancelInvite', { course, user: other });
  assert.throws(() => at(other, 'answerInvite', { course, accept: true }), code('not_found')); // it was withdrawn
  at(ta, 'inviteTa', { course, number: '700002' });
  assert.deepEqual(at(other, 'answerInvite', { course, accept: true }), { id: course });
  assert.deepEqual(view().tas.map(x => x.name), ['Ahmed Samy', 'Mona Adel']);

  // The code is the other way in, and settles an invitation that was still open.
  at(admin, 'decide', { ids: [waiting], approve: true });
  at(ta, 'inviteTa', { course, number: '700009' });
  at(waiting, 'joinCourse', { code: view().code });
  assert.deepEqual([view().invites, view().tas.length], [[], 3]);
  assert.equal(at(stu, 'me').invites, undefined);
});

test('a course is deleted for oneself and stays with the others, goes only with the last one in it, and can come back for a week', () => {
  const { s, at, ta, other, stu, course, view, item } = setup(), day = 864e5, later = (who, name, args, days) => run(s, who, name, args, T + days * day);
  at(ta, 'score', { course, item, student: '900001', score: 7 });
  assert.throws(() => at(ta, 'leaveCourse', { course }), code('last_ta')); // nobody would have it
  at(other, 'joinCourse', { code: view().code });
  assert.deepEqual([view().owner, at(other, 'course', { course }).owner], [true, false]);
  at(other, 'leaveCourse', { course });
  assert.throws(() => at(other, 'course', { course }), code('forbidden'));
  at(other, 'joinCourse', { code: view().code });
  // Whoever made it deletes it from their own list, and the others have it as it was.
  assert.deepEqual(at(ta, 'dropCourse', { course }), { left: true });
  const theirs = at(other, 'course', { course });
  assert.deepEqual([at(ta, 'courses'), at(ta, 'me').bin, theirs.owner, theirs.students[0].scores[item], at(stu, 'courses').length], [[], [{ id: course, name: 'DS', photo: '', days: 7, others: true }], true, 7, 1]);
  at(ta, 'joinCourse', { code: theirs.code }); assert.equal(view().owner, false);
  at(other, 'dropCourse', { course }); assert.equal(view().owner, true);

  // With nobody else in it, all of it goes.
  assert.deepEqual(at(ta, 'dropCourse', { course }), { ok: true });
  assert.deepEqual([at(ta, 'courses'), at(other, 'courses'), at(stu, 'courses'), at(stu, 'taSchedules').tas], [[], [], [], []]);
  for (const who of [ta, other, stu]) assert.throws(() => at(who, 'course', { course }), code('not_found'));
  assert.deepEqual([at(ta, 'me').bin, at(other, 'me').bin], [[{ id: course, name: 'DS', photo: '', days: 7 }], []]);
  assert.equal(later(ta, 'me', {}, 6.5).bin[0].days, 1);
  assert.throws(() => at(other, 'restoreCourse', { course }), code('not_found')); // only for the one who removed it
  assert.throws(() => later(ta, 'restoreCourse', { course }, 7), code('not_found'));
  assert.deepEqual(later(ta, 'me', {}, 7).bin, []);
  later(ta, 'restoreCourse', { course }, 6.9);
  assert.deepEqual([view().tas.length, view().students[0].scores[item], at(stu, 'course', { course }).items[0].score, at(ta, 'me').bin], [1, 7, 7, []]);
});

test('a course deleted from one\'s own list by mistake comes back for a week, with one\'s place in it', () => {
  const { s, at, ta, other, course, view } = setup(), later = (who, name, args, days) => run(s, who, name, args, T + days * 864e5);
  at(other, 'joinCourse', { code: 'CS201' });
  at(ta, 'saveTime', { course, ta, day: 0, from: '08:00', to: '08:45' });
  const was = [view().times, view().tas.map(x => x.id)]; assert.equal(was[0].length, 1);
  at(ta, 'dropCourse', { course });
  assert.deepEqual([at(other, 'course', { course }).times, at(other, 'me').bin], [[], []]);
  assert.throws(() => at(other, 'restoreCourse', { course }), code('not_found'));
  assert.ok(!JSON.stringify(at(other, 'course', { course })).includes('left'));
  later(ta, 'restoreCourse', { course }, 6.9);
  assert.deepEqual([view().times, view().tas.map(x => x.id), view().owner, at(ta, 'me').bin, s.courses[0].left], [...was, true, [], undefined]);
  // Not after a week, and not when the code let them in meanwhile. An account that goes takes its trace with it.
  at(ta, 'leaveCourse', { course });
  assert.deepEqual(later(ta, 'me', {}, 7).bin, []); assert.throws(() => later(ta, 'restoreCourse', { course }, 7), code('not_found'));
  at(ta, 'joinCourse', { code: 'CS201' }); assert.deepEqual([at(ta, 'me').bin, view().tas.length], [[], 2]);
  at(other, 'dropTa', { course, user: ta }); assert.throws(() => at(ta, 'restoreCourse', { course }), code('not_found'));   // taken out is not gone by mistake
  at(other, 'inviteTa', { course, number: '700001' }); at(ta, 'answerInvite', { course, accept: true });
  at(ta, 'leaveCourse', { course }); core.dropAccount(s, ta); assert.equal(s.courses[0].left, undefined);
});

test('an account that is deleted leaves the marks, and takes only the courses nobody else has', () => {
  const { s, at, ta, other, stu, course, view, item, person } = setup();
  at(ta, 'score', { course, item, student: '900001', score: 7 });
  at(other, 'joinCourse', { code: view().code });
  const alone = at(ta, 'createCourse', { name: 'Alone', courseCode: 'A101' }).id, gone = at(ta, 'createCourse', { name: 'Gone', courseCode: 'G101' }).id;
  at(ta, 'dropCourse', { course: gone });
  s.logins.x = { user: stu, until: T + 1e6 };
  core.dropAccount(s, stu);
  assert.deepEqual([view().students[0].member, view().students[0].scores[item], s.logins.x], [false, 7, undefined]);
  const third = person('ta', 'Salma Tarek', 'salma@eru.test', '700009');
  at(ta, 'inviteTa', { course, number: '700009' });
  core.dropAccount(s, ta);
  assert.throws(() => at(ta, 'me'), code('auth'));
  assert.deepEqual([s.courses.map(c => c.id), s.bin], [[course], []]);
  assert.ok(alone !== course);
  assert.deepEqual([at(other, 'course', { course }).owner, at(other, 'course', { course }).tas.length, at(third, 'me').invites], [true, 1, []]);
});

test('a forgotten password: the owner asks, the admin makes a code, and it works once', () => {
  const { s, at, admin, ask, ta, stu } = setup(), DAY = 864e5, email = 'ta@eru.test';
  core.askReset(s, 'nobody@eru.test', T); // says nothing, and keeps nothing
  assert.throws(() => core.askReset(s, 'not an email', T), code('bad_email'));
  assert.deepEqual(at(admin, 'resets'), []);
  assert.throws(() => at(admin, 'giveCode', { user: ta }), code('not_found')); // only for someone who asked
  at(ta, 'setPrefs', { whatsapp: 'eru.ta' });
  core.askReset(s, ' TA@eru.test', T); core.askReset(s, 'm@eru.test', T + 1000);
  const [first, second] = at(admin, 'resets');
  assert.deepEqual(first, { id: ta, role: 'ta', doctor: false, title: '', name: 'Ahmed Samy', number: '700001', email, contacts: { whatsapp: 'eru.ta' }, first: 'أحمد', gender: 'male', at: T, given: false });
  assert.deepEqual([second.id, second.contacts], [stu, {}]);
  for (const who of [ta, stu]) for (const name of ['resets', 'giveCode', 'dropReset']) assert.throws(() => at(who, name, { user: stu }), code('forbidden'));

  const made = at(admin, 'giveCode', { user: ta }).code;
  assert.match(made, /^\d{6}$/);
  assert.equal(JSON.stringify(s).includes(made), false); // kept as a signature only
  assert.equal(at(admin, 'resets')[0].given, true);
  core.askReset(s, email, T + 5000); // asking again does not spoil a code that is on its way
  assert.equal(core.codeFits(s, email, made, T), true);
  assert.equal(core.codeFits(s, 'm@eru.test', made, T), false); // it belongs to one account
  assert.equal(core.codeFits(s, email, [...made].map(d => String.fromCharCode(0x660 + Number(d))).join(''), T), true); // typed in Arabic digits
  assert.equal(core.codeFits(s, email, made, T + DAY + 1), false); // a day later
  const wrong = made === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++) assert.equal(core.codeFits(s, email, wrong, T), false);
  assert.equal(core.codeFits(s, email, made, T), false); // five wrong ones end it
  assert.equal(at(admin, 'resets')[0].given, false);
  const again = at(admin, 'giveCode', { user: ta }).code;
  assert.equal(core.codeFits(s, email, again, T), true);
  at(admin, 'dropReset', { user: stu });
  assert.deepEqual(at(admin, 'resets').map(r => r.id), [ta]);
  assert.deepEqual(run(s, admin, 'resets', {}, T + 8 * DAY), []); // forgotten after a week
  core.dropAccount(s, ta);
  assert.deepEqual(s.resets, {});
});

test('everyone says how they are spoken to, and only they are told', () => {
  const { s, at, ta, stu, course, view, admin, ask, person } = setup(), me = id => { const { gender, first, figure } = at(id, 'me'); return [gender, first, figure]; };
  for (const [more, why] of [[{ gender: '' }, 'gender'], [{ gender: 'x' }, 'gender'], [{ gender: 'constructor' }, 'gender'], [{ first: '' }, 'empty'], [{ first: 'Ahmed' }, 'arabic'], [{ first: 'أ' }, 'arabic'], [{ first: 'أحمد <b>' }, 'arabic'], [{ first: 'أحمد7' }, 'arabic']]) assert.throws(() => ask('student', 'X Y', 'z@eru.test', '900009', more), code(why), JSON.stringify(more));
  // The first name alone is kept, whole when it is made of two words, and without the marks of vowels.
  for (const [typed, kept] of [['أحمد', 'أحمد'], ['أحمد محمد علي', 'أحمد'], ['عبد الرحمن محمد', 'عبد الرحمن'], ['عبدالرحمن', 'عبدالرحمن'], ['نور الدين محمود', 'نور الدين'], ['أم كلثوم', 'أم كلثوم'], ['أَحْمَد', 'أحمد'], ['أمل محمد', 'أمل']]) { at(stu, 'setPrefs', { first: typed }); assert.equal(at(stu, 'me').first, kept); }
  // One figure for a man and one for a woman, whatever an older page sends.
  assert.deepEqual(me(ta), ['male', 'أحمد', 'man']);
  const sara = person('student', 'Sara Mahmoud', 'sara@eru.test', '900002', { gender: 'female', first: 'سارة', figure: 'scarf' });
  assert.deepEqual(me(sara), ['female', 'سارة', 'hair']);
  at(ta, 'setPrefs', { gender: 'female' }); assert.deepEqual(me(ta), ['female', 'أحمد', 'hair']);
  at(ta, 'setPrefs', { gender: 'male', figure: 'hair' }); assert.deepEqual(me(ta), ['male', 'أحمد', 'man']);
  assert.throws(() => at(ta, 'setPrefs', { gender: 'x' }), code('gender'));
  const seen = JSON.stringify([view(), at(sara, 'courses'), at(sara, 'course', { course }), at(sara, 'taSchedules'), at(ta, 'courses'), at(ta, 'scan', { course, token: qrToken(s, '900002') }), at(admin, 'accounts')]);
  for (const word of ['figure', 'gender', 'سارة', 'أحمد']) assert.equal(seen.includes(word), false, word);
});

test('the look goes with the account', () => {
  const { at, ta, stu } = setup();
  at(ta, 'setPrefs', { look: 'badr' }); at(ta, 'setPrefs', { look: 'neon' });
  assert.deepEqual([at(ta, 'me').look, at(stu, 'me').look], ['badr', '']);
});

// Words that command or describe one man. Said to a woman, each has another form.
const TO_A_MAN = 'ابحث ابعت ابعته ابعتله اتأكد احذف احذفه اختار اخرج ارجع ارصد استخدم اسحب اسحبه اسحبها اسمح اضغط اطلب افتح اقرا اقفل اقفله اقفلها اكتب اكتبه امسح امسحها انسخ انضم جرّب جرّبها حاول حدّث دوّر دوس راجع راجعها رجّعه سيب سيبه سيبها شغّل شوف شيل ضيف ضيفه عدّل كلّم كلّمه كمّل نزّل وجّه وجّهها اذكر تتأكد تبعته تبعتله تحب تحتاج تحذف تحطه تختار تختاره تخرج تدخل ترجع تسيبها تشوف تشوفه تشيله تضيف تضيفها تعدّل تعدّله تعدّلها تعرف تعرفه تعيد تغيّره تغيّرها تفتح تفتحها تقدر تقفل تكتب تكلّمه تلزق تلزقه تمسح تمسحها تنزّله توافق توزّع توزّعه هتعمل بتختار بتخرج بتدخل بترصد بتسجّل خرجت دوست سجّلت غيّرت كتبت كتبته كتبتها جربته نسيت نسيتها وافقت خلصت إنت عايز عايزه متأكد موافق معندكش الزق تقبله هتوافق هترفض تراجعهم تراجعها تغيّر غيّر غيّره غيّرها هتختاره شيلتها شيله تشيل ترجّع ترجّعه ترجّعها رجّعها ارجعلها وافق دخلت ادخل اعمل تعمل نزّله حمّله ضفته هتضيف هتخرج هتشوف حفظت قول جرّبت تبعت تبعتها تتفرج ترفضه تقفله تقفلها شغّلها تدوس تنقله خمّن حدد محتاج احفظ احفظه ارفع ارفعه افتحه انزل اتبع علّم تحفظه ترفع ترفعه تعلّم تنزل تتبع تشيلها تضغط ضغطت احتفظ حط تحط تسيب جهّز رتّب لفّها تلعب تحمّل تخلّص';
test('the site speaks Arabic to a man as to a man and to a woman as to a woman, by name', () => {
  const him = { name: 'أحمد', woman: false }, her = { name: 'مريم', woman: true }, commands = new Set(TO_A_MAN.split(' '));
  const all = [...Object.entries(STRINGS.ar), ...Object.entries(TIPS.ar).map(([k, v]) => [`tip ${k}`, v])], words = v => v.split(/[^\u0600-\u06ff]+/).flatMap(w => [w, w.replace(/^[وف]/, '')]);
  // Said about someone else, or by the reader: the same for both. What a tap does («ضغطة تقفلها») is said of the tap.
  const others = { erase_password: [], or_code: ['انضم'], reset_message: ['نسيت'], 'tip steps': ['محتاج'] };
  for (const [key, v] of all) {
    for (const to of [him, her, {}]) assert.ok(!/[[\]{]|(^| )يا ?[،.؟]| {2}/.test(speak('ar', v, { n: 1, name: 'DS', what: 'x', id: 1, list: 1, names: 'x', all: 1, code: 1, link: 'x', course: 'x', students: 1, items: 1, sum: 1, max: 1, most: 1, score: 1, time: 'x', line: 'x' }, to)), key);
    const left = words(speak('ar', v, {}, her).replace(/ضغطة(?: واحدة| تانية)? \S+/g, '')).filter(w => commands.has(w) && !(others[key] || []).includes(w));
    assert.deepEqual(left, [], `${key}: ${v}`);
    assert.equal(speak('ar', v, {}, { ...him, name: '' }), speak('ar', v), key);   // whoever is not known is spoken to as before
  }
  for (const v of [...Object.values(STRINGS.en), ...Object.values(TIPS.en)]) assert.ok(!/[[\]]/.test(v), v);
  const say = (lang, key, to, vars = {}) => translate(lang, key, vars, to);
  assert.deepEqual([say('ar', 'hello', him), say('ar', 'hello', her), say('en', 'hello', her)], ['أهلًا يا باشمهندس', 'أهلًا يا باشمهندسة', 'Hello, Engineer']);
  assert.deepEqual([say('ar', 'logout_ask', him), say('ar', 'logout_ask', her), say('ar', 'logout_ask'), say('en', 'logout_ask', { name: 'Mariam', woman: true }), say('en', 'logout_ask')], ['عايز تخرج من حسابك يا أحمد؟', 'عايزة تخرجى من حسابك يا مريم؟', 'عايز تخرج من حسابك؟', 'Sign out, Mariam?', 'Sign out?']);
  assert.equal(say('ar', 'drop_ask', him, { name: 'X [a|b] {me,}' }), 'متأكد إنك عايز تحذف X [a|b] {me,} يا أحمد؟');   // what people type is never read as ours
});

// A doctor is «حضرتك» in every sentence that speaks to them, and «دكتور» in front of the name. What is between < and > is what everyone else reads, and then what a doctor does.
// Who the other sentences are for: nobody of these is a doctor.
const NOT_FOR_A_DOCTOR = {
  students: 'as_on_card reach_s reach_s_hint discord_mine_s tas_none free_hint no_courses_student present qr_hint save_qr_hint cheer_1 cheer_3 cheer_4 cheer_9 cheer_10 full_in full_mark doing_great reach_mine_s reach_add_s photo_me_student erase_student e_id_taken new_student',
  assistants: 'hello call_as new_ta call_just call_no_way title_eng title_mohandes',
  admin: 'stop_ask delete_ask gate_on gate_ask gate_yes all_students_ask all_assistants_ask refuse_ask left_to_check back_to_account reset_to_owner send_code_on owner_text owner_twin owner_go owner_dead_text',
  anyone: 'who_are_you new_dr title_dr title_prof title_vice title_dean',   // before it is known who is there, and words that name somebody
  tips: 'call_eng claim back_to_account box_student box_ta approve give_code code_done gate_on title reach_student cheer go_courses_student go_qr page_tas page_qr qr save_qr attended bonus_sum minus_sum field_studentId',
};
test('an assistant says what they are called: a title or none, and whether with «حضرتك»', () => {
  const { s, at, ta, stu, person } = setup(), dr = person('dr', 'Laila Hassan', 'laila@eru.test'), u = s.users.find(x => x.id === ta), says = (lang, key, vars) => translate(lang, key, vars, spokenTo(u, lang));
  assert.equal(at(ta, 'me').call, null); assert.ok(!('call' in at(dr, 'me')) && !('call' in at(stu, 'me')));   // nobody else is asked
  assert.equal(says('ar', 'logout_ask'), 'عايز تخرج من حسابك يا أحمد؟');
  for (const [call, ar, en, out] of [
    [{ title: 'eng', sir: true }, 'باشمهندس أحمد', 'Engineer Ahmed', 'حضرتك عايز تخرج من الحساب يا باشمهندس أحمد؟'],
    [{ title: 'mohandes', sir: false }, 'مهندس أحمد', 'Eng. Ahmed', 'عايز تخرج من حسابك يا مهندس أحمد؟'],
    [{ title: '', sir: true }, 'أحمد', 'Ahmed', 'حضرتك عايز تخرج من الحساب يا أحمد؟'],   // one of the two without the other
    [{ title: 'other', word: '  كابتن ', sir: false }, 'كابتن أحمد', 'كابتن Ahmed', 'عايز تخرج من حسابك يا كابتن أحمد؟'],
    [{ title: '', sir: false }, 'أحمد', 'Ahmed', 'عايز تخرج من حسابك يا أحمد؟'],
  ]) {
    at(ta, 'setPrefs', { call });
    assert.deepEqual(['ar', 'en'].map(lang => called(lang, spokenTo(u, lang))), [ar, en]);
    assert.equal(says('ar', 'logout_ask').replace(/حساب حضرتك/, 'الحساب'), out);
  }
  assert.equal(called('ar', { name: 'منى', woman: true, call: { title: 'eng' } }), 'باشمهندسة منى');
  assert.equal(called('ar', { name: 'أحمد', call: { title: 'ustaz' } }), 'أحمد');   // a title that is offered no more
  assert.equal(at(ta, 'me').call.asked, core.CALL_ASKED);
  for (const call of [{ title: 'king' }, { title: 'constructor' }]) assert.throws(() => at(ta, 'setPrefs', { call }), code('bad_input'));
  for (const word of ['<b>', 'a|b', '007', '{name}']) assert.throws(() => at(ta, 'setPrefs', { call: { title: 'other', word } }), code('bad_title'), word);
  assert.throws(() => at(ta, 'setPrefs', { call: { title: 'other', word: ' ' } }), code('empty'));
  for (const who of [dr, stu]) assert.throws(() => at(who, 'setPrefs', { call: { title: 'eng' } }), code('forbidden'));
  assert.equal(at(ta, 'me').name, 'Ahmed Samy');   // what the others read is their name, as before
});

test('a doctor is spoken to as one, in every sentence they read', () => {
  const sir = { name: 'سامى', doctor: true }, madam = { ...sir, name: 'ليلى', woman: true }, him = { name: 'سامى' }, vars = { n: 3, name: 'DS', what: 'x', id: 1, list: 1, names: 'x', all: 1, code: 1, link: 'x', course: 'x', students: 1, items: 1, sum: 1, max: 1, most: 1, score: 1, time: 'x', line: 'x', way: 'x' };
  const { tips, ...rest } = NOT_FOR_A_DOCTOR, skip = new Set([...Object.values(rest).join(' ').split(' ').filter(Boolean), ...tips.split(' ').map(k => `tip ${k}`)]), all = [...Object.entries(STRINGS.ar), ...Object.entries(TIPS.ar).map(([k, v]) => [`tip ${k}`, v])];
  // A word that means "you" ends in ك, unless it is one of these; and a mark for a woman stands only where somebody is spoken to.
  const NOUNS = /^(?:و|ب|ف|ل)?(?:ال)?(?:لينك|هناك)$/, speaks = v => /\[/.test(v) || v.replace(/<[^<>]*>/g, ' ').split(/[^\u0621-\u0652]+/).some(w => /..ك$/.test(w) && !NOUNS.test(w) && !/حضرتك$/.test(w));
  for (const [key, v] of all) {
    for (const to of [sir, madam, him, {}]) assert.doesNotMatch(speak('ar', v, vars, to), /[<>|]/, key);
    if (skip.has(key)) { assert.ok(speaks(v), `${key} speaks to nobody: it needs no exception`); continue; }
    if (speaks(v)) assert.ok(/<[^<>|]*\|[^<>]*>/.test(v) || /حضرتك/.test(speak('ar', v, vars, sir)), `${key} speaks to a doctor as to anyone: ${v}`);
  }
  for (const v of [...Object.values(STRINGS.en), ...Object.values(TIPS.en)]) assert.doesNotMatch(speak('en', v, vars, sir), /[<>|]/, v);
  // An assistant who asked for «حضرتك» hears it everywhere too, and never what is the doctor's own work.
  const polite = { name: 'أحمد', call: { title: 'eng', sir: true } };
  for (const [key, v] of all) {
    const said = speak('ar', v, vars, polite);
    assert.doesNotMatch(said, /[<>|]|(^| ) | {2}|يا دكتور/, key);
    if (!skip.has(key) && speaks(v)) assert.ok(/<[^<>|]*\|[^<>]*>/.test(v) || /حضرتك/.test(said), key);
  }
  assert.match(translate('ar', 'code_both', {}, polite), /لما حضرتك تعمل الـscan بيتسجّل حضور السكشن/); assert.match(translate('ar', 'codes_send', {}, polite), /وقت السكشن/);
  assert.deepEqual(['away_research_mine', 'times_none'].map(k => /\S/.test(translate('ar', k, {}, polite))), [true, true]);
  assert.deepEqual([sir, madam, him].map(to => translate('ar', 'away_off_mine', {}, to)), ['يا بختك يا دكتور سامى', 'يا بختك يا دكتورة ليلى', 'يا بختك']);
  assert.deepEqual([sir, madam].map(to => translate('ar', 'away_research_mine', {}, to)), ['', '']);
  assert.equal(translate('ar', 'drop_ask', { name: 'A <b|c> D' }, sir), 'حضرتك متأكد إنك عايز تحذف A <b|c> D يا دكتور سامى؟');   // what people type is never read as ours
  // And whoever is a professor, or holds an office of the faculty, is called by that.
  const names = lang => [{ doctor: true }, { doctor: true, title: 'prof' }, { doctor: true, title: 'vice' }, { doctor: true, title: 'dean' }, { doctor: true, title: 'vice', woman: true }, {}].map(x => called(lang, { name: lang === 'ar' ? 'سامى' : 'Samy', ...x }));
  assert.deepEqual(names('ar'), ['دكتور سامى', 'أستاذ دكتور سامى', 'سيادة وكيل الكلية', 'سيادة عميد الكلية', 'سيادة وكيلة الكلية', 'سامى']);
  assert.deepEqual(names('en'), ['Dr. Samy', 'Prof. Samy', 'Prof. Samy', 'Prof. Samy', 'Prof. Samy', 'Samy']);
});

test('a number comes before what it counts, and the word after it goes with it', () => {
  const say = (lang, key, ...list) => list.map(n => translate(lang, key, { n }));
  assert.deepEqual(say('ar', 'n_students', 0, 1, 2, 3, 10, 11, 99, 100, 102, 103, 523), ['0 طالب', '1 طالب', '2 طلبة', '3 طلبة', '10 طلبة', '11 طالب', '99 طالب', '100 طالب', '102 طالب', '103 طلبة', '523 طالب']);
  assert.deepEqual(say('en', 'n_students', 0, 1, 2, 11), ['0 students', '1 student', '2 students', '11 students']);
  assert.deepEqual([...say('ar', 'up_enroll', 1, 4), translate('ar', 'up_enroll', { n: 4 }, { name: 'سامى', doctor: true })], ['ضيف 1 طالب للمادة', 'ضيف 4 طلبة للمادة', 'إضافة 4 طلبة للمادة']);
  // At the end it is a name (Hall 3, week 5), a maximum, points of a bonus, how far a file has come, or after a whole sentence.
  const ENDS = 'building_n lab_n hall_n room_n week_n out_of bonus_left_n bonus_add_n codes_making kept_n unmark_ask'.split(' ');
  for (const lang of ['ar', 'en']) for (const [key, v] of Object.entries(STRINGS[lang])) {
    if (/\{n\}[^\p{L}]*$/u.test(v.replace('{,me}', ''))) assert.ok(ENDS.includes(key), `${lang} ${key}: the number first`);
    if (v.includes('#')) assert.doesNotMatch(speak(lang, v, { n: 3, students: 3, items: 3 }), /[#{}]/, `${lang} ${key}`);
  }
});

// The words Egyptians write, as the owner does himself (docs/10-arabic.md). On the left, what was here before and read as written by a stranger.
const NOT_OURS = [[/(^|[^ا-ي])ما (?!اترصدت?ش)[\u0621-\u0652]+ش([^ا-ي]|$)/, 'مظهرش: one word'], [/علشان/, 'عشان'], [/كدة/, 'كده'], [/(^|[^ا-ي])وبعدها([^ا-ي]|$)/, 'وبعد كده'], [/(?<!لسه ما ا)ترصد/, 'اتسجّل'],
  [/أوضة/, 'روم'], [/ميعاد|موعد/, 'معاد'], [/طلبت(ك|ه)/, 'طلابك'], [/مش صحيح/, 'مش صح'], [/(واخد|تعدّى|أعلى من) النهائية/, 'الدرجة النهائية'], [/متبقى/, 'فاضل'], [/رصيد/, 'البونص'], [/للقراءة/, 'تتفرج عليها بس']];
test('the Arabic is the Arabic that people in Egypt write', () => {
  for (const [key, v] of [...Object.entries(STRINGS.ar), ...Object.entries(TIPS.ar)]) for (const [old, ours] of NOT_OURS) assert.doesNotMatch(v, old, `${key}: ${ours}`);
  assert.equal(STRINGS.ar.days.split(',').length, 7); assert.equal(STRINGS.en.days.split(',').length, 7);
  // Five he asked to have back as they were (D-96). They are his, whatever the list above says.
  const his = { who_are_you: 'إنت مين؟', call_me: 'الموقع بيناديك', reach: 'طلابك يكلموك على إيه؟', not_marked: 'لسه ما اترصدتش' };
  for (const [key, v] of Object.entries(his)) assert.equal(translate('ar', key), v);
  assert.equal(TIPS.ar.bell_on, 'الإشعارات شغالة. ضغطة تقفلها.');
});

test('each language calls a person by the name they gave in it', () => {
  const u = { role: 'ta', gender: 'female', first: 'مريم', name: 'Mariam Adel' };
  assert.deepEqual([spokenTo(u, 'ar'), spokenTo(u, 'en')], [{ name: 'مريم', woman: true }, { name: 'Mariam', woman: true }]);
  assert.equal(translate('ar', 'copied', {}, spokenTo({ ...u, first: '' }, 'ar')), 'اتنسخ يا \u2068Mariam\u2069');   // an English name inside an Arabic sentence keeps to itself
  for (const [name, called] of [['Abdel Rahman Mohamed', 'Abdel Rahman'], ['Abd El Rahman Ali', 'Abd El Rahman'], ['Abdelrahman Ali', 'Abdelrahman'], ['Abdullah Ahmed', 'Abdullah'], ['Abu Bakr Samy', 'Abu Bakr'], ['Nour El Din Hassan', 'Nour El Din'], ['Seif Eldeen Samy', 'Seif Eldeen'], ['Ahmed El Sayed', 'Ahmed'], ['', '']]) assert.equal(spokenTo({ name }, 'en').name, called);
  assert.deepEqual([spokenTo(null, 'ar'), spokenTo({ role: 'admin', name: 'Admin' }, 'ar')], [{}, {}]);
  const note = reminder('ar', { slot: { kind: 'office', places: [{ building: 'B', lab: '12' }] }, from: '09:00', left: 10 }, spokenTo(u, 'ar'));
  assert.deepEqual([note.title, note.body], ['ساعات مكتبية بعد 10 دقايق', 'يا مريم، 9:00 ص · مبنى B روم 12']);
  assert.match(testNote('ar', spokenTo(u, 'ar')).title, /يا مريم$/);
  assert.match(inviteNote('en', { name: 'Ahmed Samy', course: 'DS', id: 'c1' }, spokenTo(u, 'en')).body, /, Mariam$/);
  // A doctor is called one wherever their name comes, and nowhere else.
  const dr = { ...u, doctor: true }, sir = { role: 'ta', doctor: true, gender: 'male', first: 'سامى', name: 'Samy Fathy' };
  assert.deepEqual([translate('ar', 'hello_dr', {}, spokenTo(sir, 'ar')), translate('ar', 'hello_dr', {}, spokenTo(dr, 'ar')), translate('en', 'hello_dr', {}, spokenTo(dr, 'en'))], ['أهلًا بحضرتك يا', 'أهلًا بحضرتك يا', 'Hello,']);   // and then the name, with its title: see called()
  assert.deepEqual([translate('ar', 'copied', {}, spokenTo(sir, 'ar')), translate('ar', 'copied', {}, spokenTo(dr, 'ar')), translate('en', 'copied', {}, spokenTo(dr, 'en'))], ['اتنسخ يا دكتور سامى', 'اتنسخ يا دكتورة مريم', 'Copied, Dr. Mariam']);
  const lecture = reminder('ar', { slot: { kind: 'lecture', course: 'DS', places: [{ building: 'A', lab: '3' }] }, from: '09:00', left: 10 }, spokenTo(sir, 'ar'));
  assert.deepEqual([lecture.title, lecture.body], ['محاضرة DS بعد 10 دقايق', 'يا دكتور سامى، 9:00 ص · مبنى A قاعة 3']);
});

test('office and quality hours may say where, and a free period what for: the students of an assistant read it, and nobody reads a student\'s', () => {
  const { s, at, ta, stu, course, view } = setup(), slot = (who, args) => at(who, 'saveSlot', { day: 4, period: 'p2', ...args }), now = who => at(who, 'me').schedule['4:p2'];
  slot(ta, { kind: 'office', places: [{ building: ' B ', lab: '12' }] });
  assert.deepEqual(now(ta), { kind: 'office', places: [{ building: 'B', lab: '12' }] });
  slot(ta, { kind: 'quality', places: [{ building: '', lab: '' }] });
  assert.deepEqual(now(ta), { kind: 'quality', places: [] });
  assert.throws(() => slot(ta, { kind: 'office', places: [{ lab: '1' }, { lab: '2' }] }), code('bad_input'));
  assert.throws(() => slot(stu, { kind: 'office' }), code('bad_input'));
  for (const who of [ta, stu]) {
    slot(who, { kind: '', note: '  قهوة ومذاكرة ' });
    assert.deepEqual(now(who), { kind: 'free', note: 'قهوة ومذاكرة' });
    Object.assign(s.users.find(u => u.id === who), { notify: true, push: [{ endpoint: who }] });
  }
  assert.throws(() => slot(ta, { kind: 'free', note: 'x' }), code('bad_input'));
  assert.deepEqual(dueReminders(s, T), []);   // nothing rings for a free period
  const told = () => at(stu, 'taSchedules').tas.find(x => x.id === ta).schedule;
  assert.deepEqual(told(), { '4:p2': { kind: 'free', note: 'قهوة ومذاكرة' } });
  at(ta, 'saveDay', { day: 4, type: 'off' }); assert.deepEqual(told(), {});   // nothing of a day that is off
  at(ta, 'saveDay', { day: 4, type: '' });
  assert.equal(JSON.stringify([view(), at(ta, 'courses'), at(ta, 'scan', { course, token: qrToken(s, '900001') })]).includes('قهوة'), false);   // and no assistant is told a student's
  slot(ta, { kind: 'office', places: [{ lab: '12' }] });
  assert.deepEqual(at(stu, 'taSchedules').tas.find(x => x.id === ta).schedule['4:p2'].places, [{ building: '', lab: '12' }]);
  slot(ta, { kind: '' }); assert.equal(now(ta), undefined);
  assert.ok(course);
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
  const sheet = tabsOf(s), heads = sheet[0].rows[10].map(x => x?.v), row = sheet[0].rows[12], col = title => row[heads.indexOf(title)];
  assert.deepEqual([col('Quiz 1 (10)').v, col('Total Quiz').v, col('Attendance').v, col('Bonus').v, col('Midterm').v, row.at(-1).v], [7, 7, 0, -1, 15, 21]);
  assert.equal(col('Attendance').f, 'MAX(0,SUM(D13:N13)-1)');
  assert.deepEqual(sheet[1].rows.slice(1).map(r => r.slice(3).map(x => x.v)), [['Quiz 1', '', 9, 'Added'], ['Midterm', '', 15, 'Added'], ['Quiz 1', 9, 7, 'Minus']]);
  assert.deepEqual(sheet[2].rows.slice(1).map(r => r.slice(3).map(x => x.v)), [[2, 0, 0, 'Attendance'], [2, 0, 0, 'Minus 1 from attendance'], [2, -1, -1, 'Minus']]);

  // The student sees the mark as it counts, and what was taken from it.
  const mine = at(stu, 'course', { course });
  assert.deepEqual(mine.items.map(i => [i.name, i.score, i.minus]), [['Quiz 1', 7, 2], ['Midterm', 15, 0], ['Project', null, 0]]);
  assert.equal(mine.minus, 4);

  // It can be taken back, and a new score keeps it off.
  minus(item, { amount: -1 });
  at(ta, 'score', { course, item, student: '900001', score: 10 });
  assert.equal(at(stu, 'course', { course }).items[0].score, 9);
  assert.deepEqual(tabsOf(s)[1].rows.slice(4).map(r => r.slice(4).map(x => x.v)), [[7, 8, 'Minus taken back'], [8, 9, 'Updated']]);
  minus(project, { amount: -3 }); // nothing to take back
  // A mark lowered under its minus, or a cancelled attendance, counts as nothing and never less.
  at(ta, 'score', { course, item, student: '900001', score: 0.5 });
  at(ta, 'attend', { ...who, present: false });
  const low = tabsOf(s)[0].rows[12];
  assert.deepEqual([at(stu, 'course', { course }).items[0].score, low[heads.indexOf('Quiz 1 (10)')].v, low[heads.indexOf('Attendance')].v, low.at(-1).v], [0, 0, 0, 14]);
  at(ta, 'attend', who);
  // Removing the item removes what was taken from it.
  at(ta, 'removeItem', { course, item });
  assert.deepEqual(view().students[0].weeks[2], { present: true, bonus: 0, minus: 2, from: { attendance: 1, bonus: 1 } });
});

test('a term has twelve weeks, and nothing is held or rung in the sixth', () => {
  const { s, at, ta, other, course, person } = setup(), week = 7 * 864e5, stu = person('student', 'Late One', 'late@eru.test', '900000');
  const term = (who, when = T) => core.run(s, who, 'me', {}, when).term;
  assert.deepEqual([core.WEEKS, core.MIDTERM, core.OPEN_WEEKS.length], [12, 6, 11]);
  assert.deepEqual(term(ta), { week: 0, fixed: false }); // nobody has said
  for (const bad of [0, 13, '5', 2.5, null]) assert.throws(() => at(ta, 'saveWeek', { week: bad }), code('bad_input'));
  at(ta, 'saveWeek', { week: 5 }); // T is a Thursday
  assert.deepEqual([T - 6 * 864e5, T, T + 864e5, T + week, T + 7 * week, T + 8 * week].map(when => term(ta, when).week), [5, 5, 6, 6, 12, 0]); // a Friday shows the week to come
  // A student goes by the assistants who teach them, and otherwise by what they said themselves.
  assert.deepEqual(term(stu), { week: 0, fixed: false });
  at(stu, 'saveWeek', { week: 2 });
  assert.deepEqual(term(stu), { week: 2, fixed: false });
  at(ta, 'addStudents', { course, text: '900000 Late One' });
  assert.deepEqual(term(stu), { week: 5, fixed: true });
  assert.equal(at(stu, 'taSchedules').tas[0].term.week, 5);
  assert.deepEqual(term(other), { week: 0, fixed: false });

  for (const id of [ta, stu, other]) {
    at(id, 'saveSlot', id === stu ? { day: 4, period: 'p2', kind: 'lecture', course: 'AI' } : { day: 4, period: 'p2', kind: 'office' });
    Object.assign(s.users.find(u => u.id === id), { notify: true, push: [{ endpoint: id }] });
  }
  assert.equal(dueReminders(s, T).length, 3);
  assert.deepEqual(dueReminders(s, T + week).map(d => d.user), [other]); // the midterm week: quiet for both, except where no week was set
  assert.equal(wallClock(nextWake(s, T + week + 60_000)).minutes, 1); // and no alarm before midnight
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

// A course with two assistants who have accounts, and the sections of each as the table tells of them.
function team() {
  const all = setup(), { s, at, ta, other, stu, course, view } = all;
  at(other, 'joinCourse', { code: joinCode(s, s.courses[0]) });
  const lines = () => view().times.map(x => `${x.day} ${x.from}-${x.to} ${x.name}${x.places.map(p => ` ${p.building}/${p.lab}`).join()}`);
  const save = (who, args) => at(who, 'saveTime', { course, day: 6, from: '09:00', to: '10:30', ...args });
  return { ...all, lines, save, drop: (who, id) => at(who, 'dropTime', { course, id }), seen: () => at(stu, 'course', { course }).times };
}

test('the timetable of a course fills itself from the timetables of its assistants, and follows every change in them', () => {
  const { at, ta, other, course, lines, seen } = team();
  assert.deepEqual([lines(), seen()], [[], []]);   // nobody has to write one
  at(ta, 'saveSlot', { day: 0, period: 'p1', kind: 'section', course: 'ds', places: [{ building: 'B', lab: '3' }, { building: 'C', lab: '5' }] });
  at(ta, 'saveSlot', { day: 6, period: 'p4', kind: 'section', course: 'DS' });
  at(other, 'saveSlot', { day: 6, period: 'p2', kind: 'section', course: 'DS', places: [{ building: 'A', lab: '1' }] });
  at(ta, 'saveSlot', { day: 1, period: 'p1', kind: 'section', course: 'Networks' });   // another course, and hours that are no section
  at(ta, 'saveSlot', { day: 1, period: 'p2', kind: 'office' });
  assert.deepEqual(lines(), ['6 10:30-12:00 Mona Adel A/1', '6 12:30-15:00 Ahmed Samy', '0 09:00-10:30 Ahmed Samy B/3, C/5']);   // Saturday first
  // The students read the same, without anything that would change it.
  assert.deepEqual(seen()[0], { name: 'Mona Adel', photo: '', day: 6, from: '10:30', to: '12:00', places: [{ building: 'A', lab: '1' }] });
  assert.equal(seen().length, 3);
  // A day off takes its sections along, other hours show at once, and so does a place that is changed.
  at(other, 'saveDay', { day: 6, type: 'research' });
  at(ta, 'savePeriods', { periods: [{ id: 'p1', from: '08:30', to: '10:00' }, { id: 'p4', from: '13:00', to: '14:00' }] });
  at(ta, 'saveSlot', { day: 0, period: 'p1', kind: 'section', course: 'DS', places: [{ building: 'B', lab: '4' }] });
  assert.deepEqual(lines(), ['6 13:00-14:00 Ahmed Samy', '0 08:30-10:00 Ahmed Samy B/4']);
  // So does the name of the course, in the timetables of everyone in it.
  at(ta, 'saveCourse', { course, name: 'Data Structures' });
  assert.deepEqual([lines().length, at(ta, 'me').schedule['0:p1'].course, at(ta, 'me').schedule['1:p1'].course], [2, 'Data Structures', 'Networks']);
  at(other, 'leaveCourse', { course }); assert.equal(at(ta, 'course', { course }).times.length, 2);
});

test('an assistant adds a section to the course: their own into their timetable, and anyone else\'s with the course', () => {
  const { s, at, ta, other, course, view, lines, save, drop } = team(), mine = () => at(ta, 'me').schedule;
  assert.deepEqual(save(ta, { ta, places: [{ building: 'B', lab: '3' }] }), { mine: true });   // one of their periods: written once, and it is in both
  assert.deepEqual(mine()['6:p1'], { kind: 'section', course: 'DS', places: [{ building: 'B', lab: '3' }] });
  assert.deepEqual(save(ta, { ta: other, from: '10:30', to: '12:00' }), { mine: false });   // a colleague's: their own timetable is left alone
  assert.deepEqual(at(other, 'me').schedule, {});
  assert.deepEqual(save(ta, { name: 'Karim Wael', day: 1, from: '10:00', to: '11:15', places: [{ lab: '7' }] }), { mine: false });   // someone who is not on the site
  assert.deepEqual(save(ta, { ta, day: 1, from: '16:00', to: '17:00' }), { mine: false });   // hours that are none of their periods
  assert.deepEqual(lines(), ['6 09:00-10:30 Ahmed Samy B/3', '6 10:30-12:00 Mona Adel', '1 10:00-11:15 Karim Wael /7', '1 16:00-17:00 Ahmed Samy']);
  assert.deepEqual(view().times.map(x => [x.mine, x.edit]), [[true, true], [false, true], [false, true], [false, true]]);

  // Any of it can change at any time. What was in the timetable leaves it, and the other way round.
  const [first, second, third] = view().times.map(x => x.id);
  save(ta, { id: first, ta, day: 2, places: [{ building: 'B', lab: '4' }] });
  assert.deepEqual([mine()['6:p1'], mine()['2:p1'].places], [undefined, [{ building: 'B', lab: '4' }]]);
  save(other, { id: third, name: 'Karim Wael', day: 1, from: '12:00', to: '13:00' });   // any assistant of the course
  save(ta, { id: second, ta, from: '10:30', to: '12:00' });
  assert.deepEqual([mine()['6:p2'].course, lines()], ['DS', ['6 10:30-12:00 Ahmed Samy', '1 12:00-13:00 Karim Wael', '1 16:00-17:00 Ahmed Samy', '2 09:00-10:30 Ahmed Samy B/4']]);
  for (const x of view().times) drop(ta, x.id);
  assert.deepEqual([lines(), mine(), s.courses[0].times], [[], {}, []]);
  assert.ok(course);
});

test('nobody is in two sections at once, and a colleague\'s own timetable is theirs', () => {
  const { at, ta, other, stu, course, person, view, lines, save, drop } = team();
  save(ta, { ta, places: [{ lab: '3' }] });
  assert.throws(() => save(other, { ta, from: '10:00', to: '11:00' }), code('time_twice'));
  assert.throws(() => save(other, { name: 'Ahmed  Sami' }), code('time_twice'));   // the same person, typed
  save(other, { ta: other, places: [{ lab: '4' }] });   // two assistants at the same hour are two sections
  save(ta, { name: 'Karim Wael' }); assert.throws(() => save(ta, { name: 'karim wael', from: '10:00', to: '10:45' }), code('time_twice'));
  at(ta, 'saveSlot', { day: 0, period: 'p1', kind: 'office' }); at(ta, 'saveDay', { day: 1, type: 'off' });
  for (const day of [0, 1]) assert.throws(() => save(ta, { ta, day }), code('time_busy'));
  at(ta, 'saveSlot', { day: 2, period: 'p1', note: 'قهوة' }); save(ta, { ta, day: 2 }); assert.equal(at(ta, 'me').schedule['2:p1'].kind, 'section');   // a free period is free

  const hers = view().times.find(x => x.ta === other);
  assert.deepEqual([hers.mine, hers.edit], [false, false]);
  assert.throws(() => save(ta, { id: hers.id, ta: other, day: 3 }), code('forbidden'));
  assert.throws(() => drop(ta, hers.id), code('forbidden'));
  for (const who of [stu, person('ta', 'Omar Hany', 'omar@eru.test')]) { assert.throws(() => save(who, { name: 'Karim Wael', day: 3 }), code('forbidden')); assert.throws(() => drop(who, hers.id), code('forbidden')); }
  for (const bad of [{ day: 5 }, { day: '6' }, { ta: 'u999' }, { places: 'B' }, { places: Array(7).fill({ lab: '1' }) }]) assert.throws(() => save(ta, { name: 'Karim Wael', day: 3, ...bad }), code('bad_input'), JSON.stringify(bad));
  for (const bad of [{ from: '10:30', to: '09:00' }, { from: '9:00' }, { to: '25:00' }, { from: undefined }]) assert.throws(() => save(ta, { name: 'Karim Wael', day: 3, ...bad }), code('bad_time'), JSON.stringify(bad));
  assert.throws(() => save(ta, { name: 'كريم', day: 3 }), code('english')); assert.throws(() => save(ta, { day: 3 }), code('empty')); assert.throws(() => save(ta, { id: 't99', name: 'X Y', day: 3 }), code('not_found'));

  // What someone writes for themselves takes the place of what was written for them, and that does not come back later.
  save(ta, { ta: other, day: 4, places: [{ lab: '9' }] });
  at(other, 'saveSlot', { day: 4, period: 'p1', kind: 'section', course: 'DS', places: [{ lab: '2' }] });
  assert.ok(lines().includes('4 09:00-10:30 Mona Adel /2') && !lines().some(x => x.includes('/9')));
  at(other, 'saveSlot', { day: 4, period: 'p1' }); assert.ok(!lines().some(x => x.startsWith('4')));
  // Whoever leaves, or deletes their account, takes their sections along.
  save(ta, { ta: other, day: 4 }); at(other, 'leaveCourse', { course });
  assert.ok(!lines().some(x => x.includes('Mona')));
});

test('a line that is kept is found again, the newest first, by its owner alone', () => {
  const { at, ta, stu } = setup(), keep = (id, on = true) => at(ta, 'keepLine', { id, keep: on }), kept = who => at(who, 'me').kept;
  assert.deepEqual(kept(ta), []);
  keep(12); keep('m3'); keep(7); keep(12);
  assert.deepEqual([kept(ta), kept(stu)], [['12', '7', 'm3'], []]);
  keep('7', false); keep('99', false); assert.deepEqual(kept(ta), ['12', 'm3']);
  for (const bad of ['', 'x1', '../1', '123456', { a: 1 }, null]) assert.throws(() => keep(bad), code('bad_input'), String(bad));
  assert.throws(() => keep('5', 'yes'), code('bad_input'));
  for (let i = 1; i <= 1005; i++) keep(i);
  assert.deepEqual([kept(ta).length, kept(ta)[0]], [1000, '1005']);
});
