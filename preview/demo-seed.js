// Trial data for the single-device preview only. The server never loads this file.
// To remove it later: delete this file and its two uses in preview/demo.js.
import { run, emptyState, signUp, adminAccount, askReset, sha256, DAYS } from '../public/core.js';

// Made-up sign-ins for the trial people. They work only in this preview.
export const TRIAL = { ta: { email: 'ta@demo.test', pass: 'trial-ta-2026' }, student: { email: 'student@demo.test', pass: 'trial-st-2026' }, admin: { email: 'admin@demo.test', pass: 'trial-ad-2026' } };
export const hashed = (password, salt = Math.random().toString(36).slice(2)) => ({ salt, sha: sha256(salt + password) });

// Fixed, so that a trial student's code shown on one device can be scanned on another. Made-up data, this preview only.
export const SECRET = 'local-preview';

const asks = (s, now, { number, password = Math.random().toString(36), ...who }) => signUp(s, { ...who, gender: who.figure === 'man' ? 'male' : 'female', studentId: number, staffId: number, lang: 'ar', pass: hashed(password) }, now);
// Someone who is approved, and let in already.
function person(s, now, who) {
  const id = asks(s, now, who), at = (user, name, args) => run(s, user, name, args, now);
  at(adminAccount(s), 'decide', { ids: [id], approve: true }); at(id, 'begin');
  return id;
}
// Made-up ways to reach the trial people. Nobody is behind them.
const REACH = { whatsapp: 'eru.trial.ta', telegram: 'eru_trial_ta', teams: 'ta@demo.test', discord: 'eru.trial.ta', mail: 'ta@demo.test' };
const REACH_S = { whatsapp: 'eru.trial.mariam', telegram: 'eru_trial_mariam', teams: 'student@demo.test', discord: 'eru.trial.mariam', mail: 'student@demo.test' };
const PEOPLE = {
  ta: { role: 'ta', first: 'أحمد', name: 'Ahmed Hassan (trial)', number: '700001', email: TRIAL.ta.email, figure: 'man', ...REACH, password: TRIAL.ta.pass },
  student: { role: 'student', first: 'مريم', name: 'Mariam Adel (trial)', number: '900002', email: TRIAL.student.email, figure: 'scarf', ...REACH_S, password: TRIAL.student.pass },
};
// The trial student has a full mark in the second course, so that there is something to cheer.
const CHEERED = 'Computer Graphics (trial)';
function marks(s, now) {
  const c = s.courses.find(x => x.name === CHEERED), ta = s.users.find(u => c?.tas.includes(u.id)), { number: student } = PEOPLE.student;
  if (!ta || !c.students.some(p => p.id === student)) return;
  for (const [name, score] of [['Quiz 1', 10], ['Practical quiz', 9]]) { const item = c.items.find(i => i.name === name); if (item && c.scores[item.id]?.[student] === undefined) run(s, ta.id, 'score', { course: c.id, item: item.id, student, score }, now); }
}
// A preview kept from before people had a name in Arabic, or more than one way to be reached. Those are put in once: whoever takes them out finds them gone.
export function named(s) {
  for (const who of Object.values(PEOPLE)) { const u = s.users.find(x => x.email === who.email); if (u) u.first ||= who.first; }
  const ta = s.users.find(x => x.email === TRIAL.ta.email);
  if (ta && !s.reached) for (const [k, v] of Object.entries(REACH)) ta[k] ||= v;
  const student = s.users.find(x => x.email === TRIAL.student.email);
  if (student && !s.cheered) for (const [k, v] of Object.entries(REACH_S)) student[k] ||= v;
  if (!s.cheered) try { marks(s, Date.now()); } catch {}
  s.reached = s.cheered = true;
  return s;
}
// One of the two signs up again after their account was deleted, under another number if theirs has been taken since.
export function revive(s, role, now = Date.now()) {
  try { return person(s, now, PEOPLE[role]); }
  catch { return person(s, now, { ...PEOPLE[role], number: `${PEOPLE[role].number}${s.seq}` }); }
}

export function seed(now = Date.now()) {
  const s = emptyState(SECRET);
  s.reached = s.cheered = true;
  const at = (user, name, args) => run(s, user, name, args, now);
  const ta = person(s, now, PEOPLE.ta), student = person(s, now, PEOPLE.student);
  const second = person(s, now, { role: 'ta', first: 'منى', name: 'Mona Adel (trial)', number: '700002', email: 'mona@demo.test', figure: 'scarf', telegram: 'eru_trial_mona', mail: 'mona@demo.test' });
  person(s, now, { role: 'ta', first: 'حسام', name: 'Hossam Fathy (trial)', number: '700005', email: 'hossam@demo.test', figure: 'man' }); // on no course yet: someone to ask in

  const names = ['Ahmed Samy', 'Mariam Adel', 'Youssef Khaled', 'Sara Mahmoud', 'Omar Hassan', 'Nour Tarek', 'Karim Wael', 'Malak Ashraf', 'Ziad Hany', 'Farah Ehab'];
  const ids = names.map((_, i) => String(900001 + i));
  const list = names.map((n, i) => `${ids[i]}\t${n} (trial)`).join('\n');
  const courseNames = ['Data Structures (trial)', CHEERED];
  const courses = courseNames.map((name, k) => {
    const id = at(ta, 'createCourse', { name, courseCode: `TRIAL${101 + k}`, department: 'Data Science', groupLink: k ? '' : 'https://chat.whatsapp.com/TrialGroupLink' }).id;
    at(ta, 'addStudents', { course: id, text: list });
    return id;
  });
  at(second, 'joinCourse', { code: at(ta, 'course', { course: courses[0] }).code });
  for (const [course, items] of [[courses[0], [['Quiz 1', 10], ['Quiz 2', 10], ['Project', 10], ['Midterm', 20]]], [courses[1], [['Quiz 1', 10], ['Practical quiz', 10]]]]) {
    for (const [name, max] of items) at(ta, 'saveItem', { course, name, max });
  }
  const scored = at(ta, 'course', { course: courses[0] }).items;
  ids.forEach((id, i) => {
    for (let week = 1; week <= 4; week++) if ((i + week) % 6) at(ta, 'attend', { course: courses[0], week, student: id });
    if (i % 3 === 1) at(ta, 'adjust', { course: courses[0], week: 4, student: id, kind: 'bonus', amount: 1 + (i % 2) });
    if (i % 5 === 4) at(ta, 'adjust', { course: courses[0], week: 3, student: id, kind: 'minus' });
    at(ta, 'score', { course: courses[0], item: scored[0].id, student: id, score: 10 - (i % 4) });
    if (i < 7) at(ta, 'score', { course: courses[0], item: scored[1].id, student: id, score: 7 + (i % 3) });
  });
  at(ta, 'adjust', { course: courses[0], week: 3, student: ids[1], kind: 'minus', from: scored[0].id }); // one taken off a quiz
  marks(s, now);
  // The first student has fifteen of bonus to put somewhere, and room for it on every mark.
  at(ta, 'saveScores', { course: courses[0], student: ids[0], scores: { [scored[0].id]: 6, [scored[1].id]: 9, [scored[2].id]: 9 } });
  at(ta, 'adjust', { course: courses[0], week: 4, student: ids[0], kind: 'bonus', amount: 15 });
  // New accounts for the admin to answer: one whose name is on a course's list, one nobody knows, one under another name.
  [['student', 'عمر', 'Omar Hassan Ali (trial)', '900005', 'omar', 'man'], ['student', 'ليلى', 'Laila Mostafa Kamal (trial)', '900021', 'laila', 'scarf'], ['student', 'خالد', 'Khaled Samir Nabil (trial)', '900007', 'khaled', 'man'],
    ['ta', 'يوسف', 'Youssef Nabil Adel (trial)', '700003', 'youssef', 'man'], ['ta', 'سلمى', 'Salma Tarek Fouad (trial)', '700004', 'salma', 'hair']]
    .forEach(([role, first, name, number, box, figure], i) => asks(s, now - (50 - i * 9) * 60_000, { role, first, name, number, email: `${box}@demo.test`, figure }));

  // Someone who forgot their password, for the admin to send a code to.
  person(s, now, { role: 'student', first: 'نور', name: 'Nour Tarek (trial)', number: '900006', email: 'nour@demo.test', figure: 'hair', whatsapp: 'eru.trial.nour' });
  askReset(s, 'nour@demo.test', now - 12 * 60_000);

  // `places`: building and lab, one pair after another.
  const slot = (user, day, period, kind, course = '', ...places) => at(user, 'saveSlot', { day, period, kind, course, places: places.map(([building, lab]) => ({ building, lab })) });
  const plan = (user, day, period, note) => at(user, 'saveSlot', { day, period, kind: '', note });
  const [c1, c2] = courseNames;
  DAYS.forEach((day, i) => {
    slot(ta, day, 'p1', i % 2 ? 'office' : 'section', c1, ['B', '3'], ...(i ? [] : [['C', '5']])); // the first day's section is held in two places
    if (i % 3 !== 2) slot(ta, day, 'p2', 'section', i % 2 ? c1 : c2, ['A', '1']);
    if (i % 2 === 0) slot(ta, day, 'p4', i % 4 ? 'quality' : 'office', '', ['B', '12']);
    slot(student, day, 'p1', i % 2 ? 'section' : 'lecture', i % 2 ? c1 : c2, ['B', i % 2 ? '3' : '']);
    if (i % 3 !== 1) slot(student, day, 'p2', 'section', c1, ['A', '1']);
    if (i % 2) slot(second, day, 'p2', 'section', c1, ['C', '2']);
    slot(second, day, 'p4', 'office', '', ['C', '7']);
    if (i % 2) { plan(ta, day, 'p3', 'قهوة وتحضير السكشن الجاى (تجربة)'); plan(student, day, 'p3', 'مراجعة فى المكتبة (تجربة)'); }
  });
  at(ta, 'saveTime', { course: courses[0], name: 'Tamer Nabil (trial)', day: 2, from: '15:00', to: '16:30', places: [{ building: 'B', lab: '7' }] });   // a section of someone who is not on the site
  at(second, 'saveDay', { day: 1, type: 'research' }); at(ta, 'saveDay', { day: 4, type: 'off' }); at(student, 'saveDay', { day: 4, type: 'off' });   // a day of each kind to look at
  for (const user of [ta, second]) at(user, 'saveWeek', { week: 5 }); // the midterm week comes next
  return s;
}
