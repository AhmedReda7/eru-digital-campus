// Trial data for the single-device preview only. The server never loads this file.
// To remove it later: delete this file and its two uses in demo.js.
import { run, emptyState, sha256 } from './core.js';

// Made-up sign-ins for the two trial people. They work only in this preview.
export const TRIAL = { ta: { email: 'ta@demo.test', password: 'trial-2026' }, student: { email: 'student@demo.test', password: 'trial-2026' } };
export const hashed = (password, salt = Math.random().toString(36).slice(2)) => ({ salt, sha: sha256(salt + password) });

export function seed(now = Date.now()) {
  const s = emptyState('local-' + Math.random().toString(36).slice(2)), DAY = 864e5;
  s.users.push({ id: 'ta.demo', name: 'معيد تجريبي', role: 'ta', faculty: 'ai', owner: true, email: TRIAL.ta.email, pass: hashed(TRIAL.ta.password) });
  const at = (u, name, args, when = now) => run(s, u, name, args, when), ta = 'ta.demo';
  const c = at(ta, 'createCourse', { name: 'هياكل البيانات (تجريبي)', faculty: 'ai', term: 'تجربة' }).id;
  const x = at(ta, 'addSection', { course: c, name: 'سكشن 1', room: 'معمل 1', day: new Date(now + DAY).getDay(), time: '10:00', taId: ta, taName: 'معيد تجريبي' }).id;
  const names = ['أحمد', 'مريم', 'يوسف', 'سارة', 'عمر', 'نور', 'كريم', 'ملك'];
  at(ta, 'importRoster', { course: c, section: x, csv: names.map((n, i) => `90000${i + 1},${n} (تجريبي)`).join('\n') });
  Object.assign(s.users.find(u => u.id === '900001'), { email: TRIAL.student.email, pass: hashed(TRIAL.student.password) });
  for (let w = 3; w >= 1; w--) {
    const when = now - w * 7 * DAY, sid = at(ta, 'startSession', { course: c, section: x }, when).id;
    names.forEach((_, i) => { if ((i + w) % 5) at(ta, 'markId', { session: sid, student: `90000${i + 1}`, status: (i + w) % 7 ? 'present' : 'late' }, when); });
    at(ta, 'closeSession', { session: sid }, when);
  }
  const q = at(ta, 'addAssessment', { course: c, name: 'كويز 1', max: 10, kind: 'quiz' }).id;
  names.forEach((_, i) => at(ta, 'setScore', { item: q, student: `90000${i + 1}`, score: 10 - (i % 5) }));
  at(ta, 'publish', { item: q, value: true });
  at(ta, 'createWork', { course: c, mode: 'assignment', name: 'تقرير المعمل', max: 10, close: now + 5 * DAY, text: 'اكتب ملخص لتجربة المعمل.' });
  at(ta, 'createWork', { course: c, mode: 'quiz', name: 'كويز Stack & Queue', max: 6, minutes: 5, close: now + 6 * DAY, questions: [
    { text: 'الـStack بيشتغل بأنهي ترتيب؟', options: ['LIFO', 'FIFO'], correct: 0 },
    { text: 'الـQueue بيشتغل بأنهي ترتيب؟', options: ['LIFO', 'FIFO'], correct: 1 },
    { text: 'Big-O للوصول لعنصر في Array بالـindex؟', options: ['O(n)', 'O(1)', 'O(log n)'], correct: 1 }] });
  at('900001', 'send', { thread: `d:${c}:900001`, message: 'صباح الخير يا باشمهندس، تقرير المعمل يتسلم إزاي؟' }, now - 3600000);
  at(ta, 'send', { thread: `d:${c}:900001`, message: 'من صفحة التكليفات على طول 👌' }, now - 1800000);
  at(ta, 'send', { thread: `g:${c}:${x}`, message: 'أهلاً بيكم في السكشن 👋' }, now - 7200000);
  at(ta, 'addSlots', { date: new Date(now + 2 * DAY).toISOString().slice(0, 10), time: '12:00', minutes: 15, count: 4, place: 'مكتب المعيدين' });
  at(ta, 'announce', { course: c, message: 'السكشن الجاي في معمل 1' });
  return s;
}
