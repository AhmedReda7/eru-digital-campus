// Trial data for the single-device preview only. The server never loads this file.
// To remove it later: delete this file and its two uses in preview/demo.js.
import { run, emptyState, signUp, adminAccount, sha256, DAYS } from '../public/core.js';

// Made-up sign-ins for the trial people. They work only in this preview.
export const TRIAL = { ta: { email: 'ta@demo.test', pass: 'trial-ta-2026' }, student: { email: 'student@demo.test', pass: 'trial-st-2026' }, admin: { email: 'admin@demo.test', pass: 'trial-ad-2026' } };
export const hashed = (password, salt = Math.random().toString(36).slice(2)) => ({ salt, sha: sha256(salt + password) });

// Fixed, so that a trial student's code shown on one device can be scanned on another. Made-up data, this preview only.
export const SECRET = 'local-preview';

export function seed(now = Date.now()) {
  const s = emptyState(SECRET);
  const at = (user, name, args) => run(s, user, name, args, now);
  const asks = (role, name, number, email, figure, password = Math.random().toString(36), ago = 0) => signUp(s, { role, name, email, studentId: number, staffId: number, figure, lang: 'ar', pass: hashed(password) }, now - ago);
  // Approved, and let in already.
  const person = (...of) => { const id = asks(...of); at(adminAccount(s), 'decide', { ids: [id], approve: true }); at(id, 'begin'); return id; };
  const ta = person('ta', 'Ahmed Hassan (trial)', '700001', TRIAL.ta.email, 'man', TRIAL.ta.pass);
  const second = person('ta', 'Mona Adel (trial)', '700002', 'mona@demo.test', 'scarf');
  const student = person('student', 'Mariam Adel (trial)', '900002', TRIAL.student.email, 'scarf', TRIAL.student.pass);

  const names = ['Ahmed Samy', 'Mariam Adel', 'Youssef Khaled', 'Sara Mahmoud', 'Omar Hassan', 'Nour Tarek', 'Karim Wael', 'Malak Ashraf', 'Ziad Hany', 'Farah Ehab'];
  const ids = names.map((_, i) => String(900001 + i + (i >= 3))); // 900004 is the late student's
  const list = names.map((n, i) => `${ids[i]}\t${n} (trial)`).join('\n');
  const courseNames = ['Data Structures (trial)', 'Computer Graphics (trial)'];
  const courses = courseNames.map((name, k) => {
    const id = at(ta, 'createCourse', { name, courseCode: `TRIAL${101 + k}`, section: '1', department: 'Data Science', groupLink: k ? '' : 'https://chat.whatsapp.com/TrialGroupLink', whatsapp: k ? '' : 'eru.trial.ta' }).id;
    at(ta, 'addStudents', { course: id, text: list });
    return id;
  });
  at(second, 'joinCourse', { code: at(ta, 'course', { course: courses[0] }).code });
  for (const [course, items] of [[courses[0], [['Quiz 1', 10], ['Quiz 2', 10], ['Assignment', 10], ['Midterm', 20]]], [courses[1], [['Quiz 1', 10], ['Practical quiz', 10]]]]) {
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
  at(ta, 'confirm', { course: courses[0], student: 'all' });
  // A student who joined late: their request waits for an assistant of the first course.
  const late = person('student', 'Hana Ibrahim (trial)', '900004', 'hana@demo.test', 'hair');
  at(late, 'requestJoin', { code: at(ta, 'course', { course: courses[0] }).studentCode });
  // New accounts for the admin to answer: one whose name is on a course's list, one nobody knows, one under another name.
  [['student', 'Omar Hassan Ali (trial)', '900006', 'omar', 'man'], ['student', 'Laila Mostafa Kamal (trial)', '900021', 'laila', 'scarf'], ['student', 'Khaled Samir Nabil (trial)', '900008', 'khaled', 'man'],
    ['ta', 'Youssef Nabil Adel (trial)', '700003', 'youssef', 'man'], ['ta', 'Salma Tarek Fouad (trial)', '700004', 'salma', 'hair']]
    .forEach(([role, name, number, box, figure], i) => asks(role, name, number, `${box}@demo.test`, figure, undefined, (50 - i * 9) * 60_000));

  const slot = (user, day, period, kind, course = '', building = '', lab = '') => at(user, 'saveSlot', { day, period, kind, course, building, lab });
  const [c1, c2] = courseNames;
  DAYS.forEach((day, i) => {
    slot(ta, day, 'p1', i % 2 ? 'office' : 'section', c1, 'B', '3');
    if (i % 3 !== 2) slot(ta, day, 'p2', 'section', i % 2 ? c1 : c2, 'A', '1');
    if (i % 2 === 0) slot(ta, day, 'p4', i % 4 ? 'quality' : 'office');
    slot(student, day, 'p1', i % 2 ? 'section' : 'lecture', i % 2 ? c1 : c2, 'B', i % 2 ? '3' : '');
    if (i % 3 !== 1) slot(student, day, 'p2', 'section', c1, 'A', '1');
    if (i % 2) slot(second, day, 'p2', 'section', c1, 'C', '2');
    slot(second, day, 'p4', 'office');
  });
  at(second, 'saveDay', { day: 1, type: 'research' });
  for (const user of [ta, second]) at(user, 'saveWeek', { week: 5 }); // the midterm week comes next
  return s;
}
