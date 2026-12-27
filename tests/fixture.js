// Test fixture only. Never shipped to the site.
export function seed(secret, now = Date.now()) {
  const st = Array.from({ length: 24 }, (_, i) => String(220001 + i));
  const first = ['أحمد','مريم','يوسف','سارة','عمر','نور','كريم','ليلى','Ivan','Anna','مازن','هنا'];
  const users = [
    { id: 'ta1', name: 'كريم (تجريبي)', role: 'ta', faculty: 'ai' },
    { id: 'dr1', name: 'منى (تجريبي)', role: 'doctor', faculty: 'ai' },
    ...st.map((id, i) => ({ id, name: `${first[i % first.length]} (تجريبي ${i + 1})`, role: 'student', faculty: 'ai' })),
  ];
  const courses = [
    { id: 'c1', name: 'Data Science (Demo)', faculty: 'ai', doctor: 'dr1', thresholds: [3, 6, 9], sections: [
      { id: 'x1', name: 'Sec 1', ta: 'ta1', room: 'Lab 2', day: 0, time: '09:00', students: st.slice(0, 12) },
      { id: 'x2', name: 'Sec 2', ta: 'ta1', room: 'Lab 4', day: 2, time: '11:00', students: st.slice(12) } ] },
    { id: 'c2', name: 'Machine Learning (Demo)', faculty: 'ai', doctor: 'dr1', thresholds: [3, 6, 9], sections: [
      { id: 'y1', name: 'Sec 1', ta: 'ta1', room: 'Hall B', day: 3, time: '13:00', students: st.slice(0, 12) } ] },
  ];
  const day = 864e5, sessions = [1, 2, 3].map(k => ({ id: 'h' + k, course: 'c1', section: 'x1', room: 'Lab 2', at: now - (4 - k) * 7 * day, open: false, tries: {},
    records: Object.fromEntries(st.slice(0, 12).map((id, i) => [id, { status: i === 4 && k < 3 || i === 7 ? 'absent' : 'present', how: 'qr', at: now }])) }));
  const scores = max => Object.fromEntries(st.slice(0, 12).map((id, i) => [id, max - (i % 4)]));
  const assessments = [
    { id: 'g1', course: 'c1', name: 'Attendance', max: 10, type: 'attendance', published: true, scores: {}, due: '', link: '' },
    { id: 'g2', course: 'c1', name: 'Quiz 1', max: 10, type: 'manual', published: true, scores: scores(10), due: '', link: '' },
    { id: 'g3', course: 'c1', name: 'Assignment 1', max: 10, type: 'manual', published: false, scores: {}, due: new Date(now + 5 * day).toISOString().slice(0, 10), link: 'https://lms.eru.edu.eg/' },
  ];
  const places = [
    { kind: 'hall', name: 'Lab 2', info: 'Example location — replace with verified data' },
    { kind: 'food', name: 'Demo Cafeteria', info: 'Sandwich 40 · Coffee 25 · Water 10 (example prices)' },
    { kind: 'library', name: 'Demo Library', info: 'Example location — replace with verified data' },
    { kind: 'pharmacy', name: 'Demo Pharmacy', info: 'Example location — replace with verified data' },
  ];
  return { secret, seq: 100, users, courses, sessions, assessments, places, notes: [], requests: [], warnings: [], audit: [], logins: {}, failures: {} };
}
