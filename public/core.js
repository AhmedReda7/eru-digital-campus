// Domain logic and permissions. Runs unchanged on the server and in the offline demo.
export class AppError extends Error { constructor(code) { super(code); this.code = code; } }
const fail = c => { throw new AppError(c); };

// Compact synchronous SHA-256 (tested against node:crypto).
export function sha256(str) {
  const r = (x, n) => (x >>> n) | (x << (32 - n));
  const K = [], H = [];
  for (let n = 2, i = 0; i < 64; n++) {
    let p = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) { p = false; break; }
    if (!p) continue;
    if (i < 8) H[i] = (Math.sqrt(n) % 1 * 2 ** 32) >>> 0;
    K[i++] = (Math.cbrt(n) % 1 * 2 ** 32) >>> 0;
  }
  const b = [...new TextEncoder().encode(str)], bits = b.length * 8;
  b.push(0x80); while (b.length % 64 !== 56) b.push(0);
  for (let i = 7; i >= 0; i--) b.push(Math.floor(bits / 2 ** (i * 8)) & 255);
  for (let o = 0; o < b.length; o += 64) {
    const w = [];
    for (let i = 0; i < 64; i++) w[i] = i < 16
      ? (b[o+4*i] << 24 | b[o+4*i+1] << 16 | b[o+4*i+2] << 8 | b[o+4*i+3]) | 0
      : (w[i-16] + (r(w[i-15],7) ^ r(w[i-15],18) ^ (w[i-15] >>> 3)) + w[i-7] + (r(w[i-2],17) ^ r(w[i-2],19) ^ (w[i-2] >>> 10))) | 0;
    let [a, bb, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (r(e,6) ^ r(e,11) ^ r(e,25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const t2 = ((r(a,2) ^ r(a,13) ^ r(a,22)) + ((a & bb) ^ (a & c) ^ (bb & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = bb; bb = a; a = (t1 + t2) | 0;
    }
    [a, bb, c, d, e, f, g, h].forEach((v, i) => H[i] = (H[i] + v) >>> 0);
  }
  return H.map(v => v.toString(16).padStart(8, '0')).join('');
}
const sign = (s, msg) => sha256(s.secret + '|' + msg + '|' + s.secret).slice(0, 16);

export const QR_WINDOW = 30000, CODE_WINDOW = 20000;
export const studentToken = (s, id, now) => { const w = Math.floor(now / QR_WINDOW); return `ERU1.${id}.${w}.${sign(s, `q.${id}.${w}`)}`; };
export function readToken(s, token, now) {
  const [p, id, w, sig] = String(token).trim().split('.');
  if (p !== 'ERU1' || !sig || sig !== sign(s, `q.${id}.${w}`)) fail('bad_qr');
  const age = Math.floor(now / QR_WINDOW) - Number(w);
  if (age < 0 || age > 1) fail('expired_qr');
  return id;
}
export const sessionCode = (s, sid, w) => String(parseInt(sign(s, `c.${sid}.${w}`).slice(0, 8), 16) % 1000000).padStart(6, '0');

const nid = (s, p) => p + (++s.seq);
const user = (s, id) => s.users.find(u => u.id === id);
const course = (s, id) => s.courses.find(c => c.id === id) || fail('not_found');
const teaches = (c, u) => u.role === 'doctor' ? c.doctor === u.id : u.role === 'ta' && (u.owner || c.sections.some(x => x.ta === u.id));
const staffCourse = (s, u, cid) => { const c = course(s, cid); if (!teaches(c, u)) fail('forbidden'); return c; };
// A TA acts only on their own sections; the course doctor on all of them.
const mySections = (c, u) => c.sections.filter(x => u.role === 'doctor' || u.owner || x.ta === u.id).map(x => x.id);
const sectionOf = (c, sid) => c.sections.find(x => x.students.includes(sid));
const members = (c, u) => c.sections.filter(x => mySections(c, u).includes(x.id)).flatMap(x => x.students);
const need = (u, role) => { if (u.role !== role) fail('forbidden'); };
const audit = (s, u, what, data, now) => s.audit.push({ at: now, by: u.id, what, ...data });
export const notify = (s, to, key, vars, now) => { for (const id of to) s.notes.push({ id: nid(s, 'n'), to: id, key, vars, at: now, read: false }); };
const text = (v, max = 300) => { const t = String(v ?? '').trim(); if (!t) fail('empty'); return t.slice(0, max); };

const sessionFor = (s, u, id) => {
  const x = s.sessions.find(v => v.id === id) || fail('not_found');
  const c = staffCourse(s, u, x.course);
  if (!mySections(c, u).includes(x.section)) fail('forbidden');
  return [x, c];
};
const roster = (c, x) => c.sections.find(v => v.id === x.section).students;
function mark(s, x, c, studentId, status, how, now) {
  if (!x.open) fail('closed');
  if (!user(s, studentId)) fail('unknown_id');
  if (!roster(c, x).includes(studentId)) fail('not_in_section');
  const old = x.records[studentId];
  if (old && old.status === status) return { duplicate: true, name: user(s, studentId).name, id: studentId };
  x.records[studentId] = { status, how, at: now };
  return { duplicate: false, name: user(s, studentId).name, id: studentId, status };
}

export function absences(s, cid, sid) {
  return s.sessions.filter(x => x.course === cid && !x.open && x.records[sid]?.status === 'absent').length;
}
function attendance(s, cid, sid) {
  const all = s.sessions.filter(x => x.course === cid && !x.open && x.records[sid]);
  const counted = all.filter(x => x.records[sid].status !== 'excused');
  return { total: counted.length, present: counted.filter(x => x.records[sid].status !== 'absent').length };
}
export function scoreOf(s, a, sid) {
  if (a.type === 'attendance') { const t = attendance(s, a.course, sid); return t.total ? Math.round(a.max * t.present / t.total * 100) / 100 : null; }
  return a.scores[sid] ?? null;
}
const level = (c, n) => c.thresholds.filter(t => n >= t).length;
const assessment = (s, u, id) => { const a = s.assessments.find(v => v.id === id) || fail('not_found'); return [a, staffCourse(s, u, a.course)]; };
function putScore(s, u, a, c, sid, raw, now) {
  if (a.type === 'attendance') fail('auto_item');
  if (!user(s, sid)) fail('unknown_id');
  if (!members(c, u).includes(sid)) fail('not_in_section');
  const v = Number(String(raw).replace(',', '.'));
  if (String(raw).trim() === '' || !Number.isFinite(v) || v < 0 || v > a.max) fail('bad_score');
  const old = a.scores[sid] ?? null;
  a.scores[sid] = v;
  if (old !== v) { audit(s, u, 'score', { item: a.id, student: sid, from: old, to: v }, now); if (a.published && old !== null) notify(s, [sid], 'n_changed', { item: a.name }, now); }
  return { id: sid, name: user(s, sid).name, score: v, previous: old };
}

export const emptyState = secret => ({ secret, seq: 0, users: [], courses: [], sessions: [], assessments: [], places: [], notes: [], requests: [], warnings: [], audit: [], logins: {}, failures: {} });
const FACULTIES = ['ai', 'eng', 'med', 'dent', 'pharm', 'mgmt'], KINDS = ['hall', 'food', 'library', 'pharmacy'];
const owner = u => { if (!u.owner) fail('forbidden'); };
// Returns the staff account with this user ID, creating it when a name is given.
function staffAccount(s, u, role, id, name) {
  const key = String(id ?? '').trim().toLowerCase();
  if (!/^[a-z][a-z0-9._-]{2,19}$/.test(key)) fail('bad_staff_id');
  const found = user(s, key);
  if (found) { if (found.role !== role) fail('id_taken'); return found.id; }
  owner(u); s.users.push({ id: key, name: text(name, 80), role, faculty: '' }); return key;
}
// Who may issue an activation code (also a password reset) for whom.
export function manages(s, staffId, targetId) {
  const u = user(s, staffId), v = user(s, targetId);
  if (!u || !v || u.id === v.id || u.role === 'student') return false;
  if (v.role !== 'student') return !!u.owner && !v.owner;
  return s.courses.some(c => teaches(c, u) && members(c, u).includes(v.id));
}

const actions = {
  createCourse(s, u, { name, faculty, doctorId, doctorName }) {
    owner(u); if (!FACULTIES.includes(faculty)) fail('bad_input');
    const title = text(name, 60);
    const doctor = String(doctorId ?? '').trim() ? staffAccount(s, u, 'doctor', doctorId, doctorName) : null;
    const c = { id: nid(s, 'c'), name: title, faculty, doctor, thresholds: [3, 6, 9], sections: [] };
    s.courses.push(c); return { id: c.id };
  },
  addSection(s, u, { course: cid, name, room, day, time, taId, taName }) {
    owner(u); const c = course(s, cid); const d = Number(day);
    if (!Number.isInteger(d) || d < 0 || d > 6 || !/^\d\d:\d\d$/.test(time)) fail('bad_input');
    const title = text(name, 40), place = text(room, 40);
    const ta = String(taId ?? '').trim() ? staffAccount(s, u, 'ta', taId, taName) : u.id;
    if (user(s, ta).role !== 'ta') fail('bad_input');
    const x = { id: nid(s, 'x'), name: title, ta, room: place, day: d, time, students: [] };
    c.sections.push(x); return { id: x.id };
  },
  removeStudent(s, u, { course: cid, student }, now) {
    const c = staffCourse(s, u, cid); if (!members(c, u).includes(student)) fail('forbidden');
    const sec = sectionOf(c, student); sec.students = sec.students.filter(i => i !== student);
    audit(s, u, 'remove_student', { course: cid, student }, now); return {};
  },
  addPlace(s, u, { kind, name, info }) {
    if (u.role === 'student') fail('forbidden'); if (!KINDS.includes(kind)) fail('bad_input');
    s.places.push({ id: nid(s, 'p'), kind, name: text(name, 60), info: text(info, 200) }); return {};
  },
  removePlace(s, u, { place }) { if (u.role === 'student') fail('forbidden'); s.places = s.places.filter(p => p.id !== place); return {}; },
  startSession(s, u, { course: cid, section, room }, now) {
    need(u, 'ta'); const c = staffCourse(s, u, cid);
    if (!mySections(c, u).includes(section)) fail('forbidden');
    let x = s.sessions.find(v => v.course === cid && v.section === section && v.open);
    if (!x) { x = { id: nid(s, 's'), course: cid, section, room: room || c.sections.find(v => v.id === section).room, at: now, open: true, records: {}, tries: {} }; s.sessions.push(x); }
    return { id: x.id };
  },
  scan(s, u, { session, token, status = 'present' }, now) { const [x, c] = sessionFor(s, u, session); return mark(s, x, c, readToken(s, token, now), status, 'qr', now); },
  markId(s, u, { session, student, status = 'present', how = 'id' }, now) {
    const [x, c] = sessionFor(s, u, session);
    if (!['present', 'late', 'excused', 'absent'].includes(status)) fail('bad_input');
    return mark(s, x, c, String(student).trim(), status, how, now);
  },
  markMany(s, u, { session, ids }, now) {
    const [x, c] = sessionFor(s, u, session), done = [], errors = [];
    for (const id of String(ids).split(/[\s,;]+/).filter(Boolean)) {
      try { done.push(mark(s, x, c, id, 'present', 'paper', now)); } catch (e) { errors.push({ id, code: e.code }); }
    }
    return { done: done.length, errors };
  },
  unmark(s, u, { session, student }) { const [x] = sessionFor(s, u, session); if (!x.open) fail('closed'); delete x.records[student]; return {}; },
  closeSession(s, u, { session }, now) {
    const [x, c] = sessionFor(s, u, session); if (!x.open) fail('closed');
    for (const id of roster(c, x)) x.records[id] ||= { status: 'absent', how: 'auto', at: now };
    x.open = false;
    for (const id of roster(c, x)) if (x.records[id].status === 'absent') {
      const n = absences(s, c.id, id);
      if (c.thresholds.some(t => n === t - 1 || n === t)) notify(s, [id], 'n_absence', { course: c.name, count: n }, now);
    }
    audit(s, u, 'close', { session: x.id }, now);
    return { absent: roster(c, x).filter(i => x.records[i].status === 'absent').length };
  },
  selfCheckIn(s, u, { code }, now) {
    need(u, 'student'); const w = Math.floor(now / CODE_WINDOW);
    const mine = s.sessions.filter(x => x.open && roster(course(s, x.course), x).includes(u.id));
    if (!mine.length) fail('no_session');
    const usable = mine.filter(x => (x.tries[u.id] || 0) < 5);
    if (!usable.length) fail('too_many');
    for (const x of usable) if (code === sessionCode(s, x.id, w) || code === sessionCode(s, x.id, w - 1)) {
      const c = course(s, x.course); mark(s, x, c, u.id, 'present', 'code', now); return { course: c.name };
    }
    for (const x of usable) x.tries[u.id] = (x.tries[u.id] || 0) + 1;
    return { wrong: true };
  },
  addAssessment(s, u, { course: cid, name, max, type = 'manual', due, link }) {
    staffCourse(s, u, cid); const m = Number(max);
    if (!(m > 0 && m <= 1000) || !['manual', 'attendance'].includes(type)) fail('bad_input');
    if (link && !/^https:\/\//.test(link)) fail('bad_link');
    const a = { id: nid(s, 'a'), course: cid, name: text(name, 60), max: m, type, published: false, scores: {}, due: due || '', link: link || '' };
    s.assessments.push(a); return { id: a.id };
  },
  setScore(s, u, { item, student, score }, now) { const [a, c] = assessment(s, u, item); return putScore(s, u, a, c, String(student).trim(), score, now); },
  scanScore(s, u, { item, token, score }, now) { const [a, c] = assessment(s, u, item); return putScore(s, u, a, c, readToken(s, token, now), score, now); },
  pasteScores(s, u, { item, lines }, now) {
    const [a, c] = assessment(s, u, item), errors = []; let done = 0;
    for (const line of String(lines).split(/\r?\n/).filter(l => l.trim())) {
      const [id, v] = line.trim().split(/[\t,; ]+/);
      try { putScore(s, u, a, c, id, v ?? '', now); done++; } catch (e) { errors.push({ id: line.trim(), code: e.code }); }
    }
    return { done, errors };
  },
  publish(s, u, { item, value }, now) {
    const [a, c] = assessment(s, u, item);
    if (u.role === 'ta' && Object.keys(a.scores).some(i => !members(c, u).includes(i))) fail('forbidden');
    const was = a.published; a.published = !!value;
    if (a.published && !was) notify(s, c.sections.flatMap(x => x.students), 'n_published', { item: a.name, course: c.name }, now);
    audit(s, u, a.published ? 'publish' : 'unpublish', { item: a.id }, now); return {};
  },
  setThresholds(s, u, { course: cid, thresholds }) {
    need(u, 'doctor'); const c = staffCourse(s, u, cid);
    const t = String(thresholds).split(/[\s,;]+/).filter(Boolean).map(Number);
    if (!t.length || t.length > 5 || t.some((v, i) => !Number.isInteger(v) || v < 1 || (i && v <= t[i - 1]))) fail('bad_input');
    c.thresholds = t; return {};
  },
  approveWarning(s, u, { course: cid, student }, now) {
    const c = staffCourse(s, u, cid); if (!members(c, u).includes(student)) fail('forbidden');
    const lv = level(c, absences(s, cid, student)); if (!lv) fail('not_eligible');
    if (s.warnings.some(w => w.course === cid && w.student === student && w.level === lv)) return { level: lv };
    s.warnings.push({ course: cid, student, level: lv, by: u.id, at: now });
    notify(s, [student], 'n_warning', { course: c.name, level: lv }, now);
    audit(s, u, 'warning', { student, level: lv }, now); return { level: lv };
  },
  object(s, u, { item, message }, now) {
    need(u, 'student'); const a = s.assessments.find(v => v.id === item) || fail('not_found'); const c = course(s, a.course);
    const sec = sectionOf(c, u.id); if (!sec || !a.published) fail('forbidden');
    if (s.requests.some(r => r.kind === 'objection' && r.item === item && r.student === u.id && r.status === 'open')) fail('already');
    s.requests.push({ id: nid(s, 'r'), kind: 'objection', item, course: c.id, student: u.id, message: text(message), status: 'open', at: now, reply: '' });
    notify(s, [sec.ta], 'n_objection', { item: a.name, name: u.name }, now); return {};
  },
  excuse(s, u, { session, message }, now) {
    need(u, 'student'); const x = s.sessions.find(v => v.id === session) || fail('not_found'); const c = course(s, x.course);
    if (x.records[u.id]?.status !== 'absent') fail('forbidden');
    if (s.requests.some(r => r.kind === 'excuse' && r.session === session && r.student === u.id)) fail('already');
    s.requests.push({ id: nid(s, 'r'), kind: 'excuse', session, course: c.id, student: u.id, message: text(message), status: 'open', at: now, reply: '' });
    notify(s, [sectionOf(c, u.id).ta], 'n_excuse', { name: u.name }, now); return {};
  },
  answer(s, u, { request, accept, reply }, now) {
    const r = s.requests.find(v => v.id === request) || fail('not_found'); const c = staffCourse(s, u, r.course);
    if (!members(c, u).includes(r.student)) fail('forbidden');
    if (r.status !== 'open') fail('already');
    r.status = accept ? 'accepted' : 'rejected'; r.reply = String(reply || '').slice(0, 300);
    if (accept && r.kind === 'excuse') s.sessions.find(v => v.id === r.session).records[r.student] = { status: 'excused', how: 'excuse', at: now };
    notify(s, [r.student], accept ? 'n_accepted' : 'n_rejected', {}, now);
    audit(s, u, 'answer', { request: r.id, status: r.status }, now); return {};
  },
  announce(s, u, { course: cid, message }, now) {
    const c = staffCourse(s, u, cid); const m = text(message);
    notify(s, members(c, u), 'n_announce', { course: c.name, message: m }, now); return { sent: members(c, u).length };
  },
  importRoster(s, u, { course: cid, section, csv }, now) {
    const c = staffCourse(s, u, cid); if (!mySections(c, u).includes(section)) fail('forbidden');
    const sec = c.sections.find(x => x.id === section), errors = [], seen = new Set(); let added = 0;
    for (const line of String(csv).split(/\r?\n/).filter(l => l.trim())) {
      const [id, ...rest] = line.split(/[,;\t]/).map(v => v.trim()); const name = rest.join(' ').trim();
      if (/^id$/i.test(id)) continue;
      const code = !/^\d{4,12}$/.test(id) ? 'bad_id' : !name ? 'empty' : seen.has(id) || sec.students.includes(id) ? 'duplicate'
        : user(s, id) && user(s, id).role !== 'student' ? 'bad_id' : sectionOf(c, id) ? 'other_section' : null;
      if (code) { errors.push({ id: line.trim(), code }); continue; }
      seen.add(id); if (!user(s, id)) s.users.push({ id, name: name.slice(0, 80), role: 'student', faculty: c.faculty });
      sec.students.push(id); added++;
    }
    audit(s, u, 'import', { course: cid, section, added }, now); return { added, errors };
  },
  readNotes(s, u) { s.notes.filter(n => n.to === u.id).forEach(n => n.read = true); return {}; },
  setPrefs(s, u, { mute }) { user(s, u.id).mute = !!mute; return {}; },
};

const queries = {
  me(s, u, _, now) {
    const unread = s.notes.filter(n => n.to === u.id && !n.read).length;
    return { id: u.id, name: u.name, role: u.role, faculty: u.faculty, owner: !!u.owner, mute: !!u.mute, unread: u.mute ? 0 : unread };
  },
  home(s, u) {
    const mine = s.courses.filter(c => u.role === 'student' ? sectionOf(c, u.id) : teaches(c, u));
    return {
      courses: mine.map(c => {
        const sec = u.role === 'student' ? sectionOf(c, u.id) : null;
        const n = sec ? absences(s, c.id, u.id) : 0;
        return { id: c.id, name: c.name, thresholds: c.thresholds, absences: n, level: level(c, n),
          sections: c.sections.filter(x => sec ? x === sec : mySections(c, u).includes(x.id))
            .map(x => ({ id: x.id, name: x.name, room: x.room, day: x.day, time: x.time, count: x.students.length, open: s.sessions.find(v => v.course === c.id && v.section === x.id && v.open)?.id })) };
      }),
      requests: s.requests.filter(r => u.role === 'student' ? r.student === u.id : r.status === 'open' && mine.some(c => c.id === r.course && members(c, u).includes(r.student))).length,
      deadlines: s.assessments.filter(a => a.due && mine.some(c => c.id === a.course)).map(a => ({ name: a.name, course: course(s, a.course).name, due: a.due, link: a.link })),
    };
  },
  myQr(s, u, _, now) { need(u, 'student'); return { token: studentToken(s, u.id, now), left: Math.ceil((QR_WINDOW - now % QR_WINDOW) / 1000) }; },
  session(s, u, { session }, now) {
    const [x, c] = sessionFor(s, u, session);
    return { id: x.id, open: x.open, course: c.name, courseId: c.id, room: x.room, section: c.sections.find(v => v.id === x.section).name,
      code: x.open ? sessionCode(s, x.id, Math.floor(now / CODE_WINDOW)) : '', left: Math.ceil((CODE_WINDOW - now % CODE_WINDOW) / 1000),
      students: roster(c, x).map(id => ({ id, name: user(s, id).name, status: x.records[id]?.status || '', how: x.records[id]?.how || '' })) };
  },
  gradebook(s, u, { course: cid }) {
    const c = staffCourse(s, u, cid);
    const items = s.assessments.filter(a => a.course === cid);
    return { course: c.name, thresholds: c.thresholds,
      items: items.map(a => ({ id: a.id, name: a.name, max: a.max, type: a.type, published: a.published })),
      students: members(c, u).map(id => ({ id, name: user(s, id).name, section: sectionOf(c, id).name, absences: absences(s, cid, id), scores: items.map(a => scoreOf(s, a, id)) })) };
  },
  warnings(s, u, { course: cid }) {
    const c = staffCourse(s, u, cid);
    return { course: c.name, thresholds: c.thresholds, students: members(c, u).map(id => {
      const n = absences(s, cid, id), lv = level(c, n);
      return { id, name: user(s, id).name, absences: n, level: lv, approved: s.warnings.some(w => w.course === cid && w.student === id && w.level === lv) };
    }).filter(v => v.level).sort((a, b) => b.absences - a.absences) };
  },
  myCourse(s, u, { course: cid }) {
    need(u, 'student'); const c = course(s, cid); if (!sectionOf(c, u.id)) fail('forbidden');
    const items = s.assessments.filter(a => a.course === cid).map(a => ({ id: a.id, name: a.name, max: a.max, published: a.published, score: a.published ? scoreOf(s, a, u.id) : null }));
    const n = absences(s, cid, u.id);
    return { course: c.name, thresholds: c.thresholds, absences: n, level: level(c, n), items,
      sessions: s.sessions.filter(x => x.course === cid && !x.open && x.records[u.id]).map(x => ({ id: x.id, at: x.at, status: x.records[u.id].status, asked: s.requests.some(r => r.session === x.id && r.student === u.id) })).reverse() };
  },
  requests(s, u) {
    return s.requests.filter(r => u.role === 'student' ? r.student === u.id : (() => { const c = course(s, r.course); return teaches(c, u) && members(c, u).includes(r.student); })())
      .map(r => ({ id: r.id, kind: r.kind, status: r.status, message: r.message, reply: r.reply, at: r.at, student: r.student, name: user(s, r.student).name, course: course(s, r.course).name,
        item: r.item ? s.assessments.find(a => a.id === r.item).name : '' })).reverse();
  },
  notes(s, u) { return s.notes.filter(n => n.to === u.id).slice(-50).reverse(); },
  places(s) { return s.places; },
  people(s, u, { course: cid }) {
    const c = staffCourse(s, u, cid);
    const who = [...members(c, u), ...(u.owner ? [c.doctor, ...c.sections.map(x => x.ta)].filter(i => i && i !== u.id) : [])];
    return [...new Set(who)].map(id => ({ id, name: user(s, id).name, role: user(s, id).role, section: sectionOf(c, id)?.name || '', active: !!user(s, id).pass }));
  },
};

export function run(state, userId, name, args = {}, now = Date.now()) {
  const u = user(state, userId) || fail('forbidden');
  if (Object.hasOwn(queries, name)) return queries[name](state, u, args, now);
  if (Object.hasOwn(actions, name)) return actions[name](state, u, args, now);
  fail('not_found');
}
export const isAction = name => Object.hasOwn(actions, name);
