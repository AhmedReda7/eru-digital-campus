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
const teaches = (c, u) => u.role === 'ta' ? (!!u.owner || c.sections.some(x => x.ta === u.id)) : u.role === 'prof' && c.prof === u.id;
const staffCourse = (s, u, cid) => { const c = course(s, cid); if (!teaches(c, u)) fail('forbidden'); return c; };
// A TA acts only on their own sections; the owner on all of them.
const mySections = (c, u) => c.sections.filter(x => u.owner || x.ta === u.id || c.prof === u.id).map(x => x.id);
const sectionOf = (c, sid) => c.sections.find(x => x.students.includes(sid));
const members = (c, u) => c.sections.filter(x => mySections(c, u).includes(x.id)).flatMap(x => x.students);
const need = (u, role) => { if (u.role !== role) fail('forbidden'); };
const audit = (s, u, what, data, now) => s.audit.push({ at: now, by: u.id, what, ...data });
export const notify = (s, to, key, vars, now) => { for (const id of to) s.notes.push({ id: nid(s, 'n'), to: id, key, vars, at: now, read: false }); };
const text = (v, max = 300) => { const t = String(v ?? '').trim(); if (!t) fail('empty'); return t.slice(0, max); };

const sessionFor = (s, u, id) => {
  const x = s.sessions.find(v => v.id === id) || fail('not_found');
  need(u, 'ta'); const c = staffCourse(s, u, x.course);
  if (!mySections(c, u).includes(x.section)) fail('forbidden');
  return [x, c];
};
const roster = (c, x) => c.sections.find(v => v.id === x.section).students;
function mark(s, x, c, studentId, status, how, now) {
  if (!x.open) fail('closed');
  if (!user(s, studentId)) fail('unknown_id');
  if (!roster(c, x).includes(studentId)) {
    if (!sectionOf(c, studentId)) fail('not_in_section');
    return askMakeup(s, x, c, studentId, now);
  }
  const old = x.records[studentId];
  if (old && old.status === status) return { duplicate: true, name: user(s, studentId).name, id: studentId };
  x.records[studentId] = { status, how, at: now };
  return { duplicate: false, name: user(s, studentId).name, id: studentId, status };
}

// The week runs Saturday to Friday.
const week = ms => Math.floor((ms / 864e5 + 5) / 7);
function askMakeup(s, x, c, sid, now) {
  s.makeups ||= [];
  if (!s.makeups.some(m => m.session === x.id && m.student === sid)) {
    s.makeups.push({ id: nid(s, 'm'), session: x.id, course: c.id, student: sid, at: now, status: 'pending', used: '' });
    notify(s, [...new Set([x, sectionOf(c, sid)].map(v => v.ta || c.sections.find(k => k.id === v.section)?.ta))], 'n_makeup', { name: user(s, sid).name, course: c.name }, now);
  }
  return { duplicate: false, pending: true, name: user(s, sid).name, id: sid };
}
// An approved make-up covers one of the student's own sessions in the same week.
function useMakeups(s, c, own, sid, now) {
  const m = (s.makeups || []).find(v => v.student === sid && v.course === c.id && v.status === 'approved' && !v.used && week(v.at) === week(own.at));
  if (!m || (own.records[sid] && own.records[sid].status !== 'absent')) return;
  own.records[sid] = { status: 'present', how: 'makeup', at: now }; m.used = own.id;
}

export function absences(s, cid, sid) {
  return tally(s, cid, sid).absent;
}
// Lates turn into absences by the course's own rule (0 = a late counts as present).
function tally(s, cid, sid) {
  let absent = 0, late = 0, total = 0;
  for (const x of s.sessions) {
    const st = x.course === cid && !x.open && x.records[sid]?.status;
    if (!st || st === 'excused') continue;
    total++; if (st === 'absent') absent++; if (st === 'late') late++;
  }
  const n = s.courses.find(c => c.id === cid)?.late || 0;
  absent += n ? Math.floor(late / n) : 0;
  return { total, absent };
}
function attendance(s, cid, sid) {
  const t = tally(s, cid, sid);
  return { total: t.total, present: Math.max(0, t.total - t.absent) };
}
export function scoreOf(s, a, sid) {
  if (a.type === 'attendance') { const t = attendance(s, a.course, sid); return t.total ? Math.round(a.max * t.present / t.total * 100) / 100 : null; }
  return a.scores[sid] ?? null;
}
const level = (c, n) => c.thresholds.filter(t => n >= t).length;
const assessment = (s, u, id) => { const a = s.assessments.find(v => v.id === id) || fail('not_found'); return [a, staffCourse(s, u, a.course)]; };
const toScore = (a, raw) => { const v = Number(String(raw ?? '').replace(',', '.')); return String(raw ?? '').trim() === '' || !Number.isFinite(v) || v < 0 || v > a.max ? null : v; };
const released = (a, now) => a.published || (!!a.publishAt && a.publishAt <= now);
function putScore(s, u, a, c, sid, raw, now) {
  if (a.type === 'attendance') fail('auto_item');
  if (!user(s, sid)) fail('unknown_id');
  if (!members(c, u).includes(sid)) fail('not_in_section');
  const v = toScore(a, raw);
  if (v === null) fail('bad_score');
  const old = a.scores[sid] ?? null;
  if (old !== v) {
    // With a doctor on the course, released grades change only through them.
    if (c.prof && u.role === 'ta' && released(a, now)) fail('locked');
    if (a.submitted && u.role === 'ta') a.submitted = false;
    a.scores[sid] = v;
    audit(s, u, 'score', { course: c.id, item: a.id, student: sid, from: old, to: v }, now);
    if (released(a, now) && old !== null) notify(s, [sid], 'n_changed', { item: a.name }, now);
  }
  return { id: sid, name: user(s, sid).name, score: v, previous: old };
}
// What an import would do, row by row, without changing anything.
function checkRows(s, u, a, c, rows) {
  if (a.type === 'attendance') fail('auto_item');
  if (!Array.isArray(rows) || rows.length > 2000) fail('bad_input');
  const mine = members(c, u), seen = new Set();
  return rows.map(([rawId, raw]) => {
    const id = String(rawId ?? '').trim(), v = toScore(a, raw), old = a.scores[id] ?? null;
    const state = seen.has(id) ? 'duplicate' : !user(s, id) ? 'unknown_id' : !mine.includes(id) ? 'not_in_section'
      : v === null ? 'bad_score' : old === null ? 'new' : old === v ? 'same' : 'conflict';
    seen.add(id);
    return { id, name: user(s, id)?.role === 'student' && mine.includes(id) ? user(s, id).name : '', score: v ?? String(raw ?? ''), previous: mine.includes(id) ? old : null, state };
  });
}
const KINDS_A = ['quiz', 'assignment', 'lab', 'practical', 'participation', 'project', 'midterm', 'final', 'custom', 'attendance'];

/* ---------- email: the sign-in name ---------- */
export function cleanEmail(v) {
  const e = String(v ?? '').trim().toLowerCase();
  if (e.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) fail('bad_email');
  return e;
}
// Taken by an account or by a request still waiting. `except` is the person it may already belong to.
export function emailTaken(s, email, except) {
  return s.users.some(v => v.email === email && v.id !== except)
    || (s.joins || []).some(j => j.email === email && j.student !== except)
    || (s.signups || []).some(v => v.email === email && v.id !== except);
}
// A username made from the email, for accounts that sign up with an email only.
export function newId(s, email) {
  let base = email.split('@')[0].replace(/[^a-z0-9._-]/g, '');
  if (!/^[a-z]/.test(base)) base = 'ta.' + base;
  base = base.slice(0, 16).padEnd(3, '0');
  const used = id => s.users.some(v => v.id === id) || (s.signups || []).some(v => v.id === id);
  let id = base, n = 2; while (used(id)) id = base + n++;
  return id;
}

export const emptyState = secret => ({ secret, seq: 0, users: [], courses: [], sessions: [], assessments: [], places: [], notes: [], news: [], tasks: [], requests: [], warnings: [], audit: [], logins: {}, failures: {} });
const FACULTIES = ['ai', 'eng', 'med', 'dent', 'pharm', 'mgmt'], KINDS = ['building', 'hall', 'food', 'library', 'pharmacy', 'gate'];
const owner = u => { if (!u.owner) fail('forbidden'); };
// Returns the assistant account with this username, creating it when a name is given.
function assistant(s, u, id, name, role = 'ta') {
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
  setProfessor(s, u, { course: cid, id, name }, now) {
    owner(u); const c = course(s, cid);
    c.prof = String(id ?? '').trim() ? assistant(s, u, id, name, 'prof') : '';
    audit(s, u, 'professor', { course: cid, id: c.prof }, now); return {};
  },
  createCourse(s, u, { name, faculty, term }) {
    owner(u); if (!FACULTIES.includes(faculty)) fail('bad_input');
    const title = text(name, 60);
    const c = { id: nid(s, 'c'), name: title, late: 0, faculty, term: String(term ?? '').trim().slice(0, 40), prof: '', thresholds: [3, 6, 9], sections: [] };
    s.courses.push(c); return { id: c.id };
  },
  addSection(s, u, { course: cid, name, room, day, time, taId, taName }) {
    owner(u); const c = course(s, cid); const d = Number(day);
    if (!Number.isInteger(d) || d < 0 || d > 6 || !/^\d\d:\d\d$/.test(time)) fail('bad_input');
    const title = text(name, 40), place = text(room, 40);
    const ta = String(taId ?? '').trim() ? assistant(s, u, taId, taName) : u.id;
    const x = { id: nid(s, 'x'), name: title, ta, room: place, day: d, time, students: [] };
    c.sections.push(x); return { id: x.id };
  },
  removeStudent(s, u, { course: cid, student }, now) {
    const c = staffCourse(s, u, cid); if (!members(c, u).includes(student)) fail('forbidden');
    const sec = sectionOf(c, student); sec.students = sec.students.filter(i => i !== student);
    audit(s, u, 'remove_student', { course: cid, student }, now); return {};
  },
  addPlace(s, u, { kind, name, info, lat, lng }) {
    need(u, 'ta'); if (!KINDS.includes(kind)) fail('bad_input');
    const at = [Number(lat), Number(lng)];
    // Only points on or right next to the campus.
    if (!(at[0] > 30.12 && at[0] < 30.17 && at[1] > 31.69 && at[1] < 31.75)) fail('pick_point');
    s.places.push({ id: nid(s, 'p'), kind, name: text(name, 60), info: String(info ?? '').trim().slice(0, 200), lat: at[0], lng: at[1] }); return {};
  },
  removePlace(s, u, { place }) { need(u, 'ta'); s.places = s.places.filter(p => p.id !== place); return {}; },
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
    for (const id of roster(c, x)) useMakeups(s, c, x, id, now);
    for (const id of roster(c, x)) if (x.records[id].status === 'absent') {
      const n = absences(s, c.id, id);
      if (c.thresholds.some(t => n === t - 1 || n === t)) notify(s, [id], 'n_absence', { course: c.name, count: n }, now);
    }
    audit(s, u, 'close', { session: x.id }, now);
    return { absent: roster(c, x).filter(i => x.records[i].status === 'absent').length };
  },
  selfCheckIn(s, u, { code }, now) {
    need(u, 'student'); const w = Math.floor(now / CODE_WINDOW);
    const mine = s.sessions.filter(x => x.open && sectionOf(course(s, x.course), u.id));
    if (!mine.length) fail('no_session');
    const usable = mine.filter(x => (x.tries[u.id] || 0) < 5);
    if (!usable.length) fail('too_many');
    for (const x of usable) if (code === sessionCode(s, x.id, w) || code === sessionCode(s, x.id, w - 1)) {
      const c = course(s, x.course), r = mark(s, x, c, u.id, 'present', 'code', now); return { course: c.name, pending: !!r.pending };
    }
    for (const x of usable) x.tries[u.id] = (x.tries[u.id] || 0) + 1;
    return { wrong: true };
  },
  addAssessment(s, u, { course: cid, name, max, type = 'manual', kind, date, due, link }) {
    staffCourse(s, u, cid); const m = Number(max);
    const k = type === 'attendance' ? 'attendance' : kind || 'custom';
    if (!(m > 0 && m <= 1000) || !['manual', 'attendance'].includes(type) || !KINDS_A.includes(k)) fail('bad_input');
    if (link && !/^https:\/\//.test(link)) fail('bad_link');
    for (const d of [date, due]) if (d && !/^\d{4}-\d\d-\d\d$/.test(d)) fail('bad_input');
    const a = { id: nid(s, 'a'), course: cid, name: text(name, 60), max: m, type, kind: k, published: false, submitted: false, scores: {}, date: date || '', due: due || '', link: link || '' };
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
  importScores(s, u, { item, rows, overwrite }, now) {
    const [a, c] = assessment(s, u, item); let done = 0, skipped = 0;
    for (const r of checkRows(s, u, a, c, rows)) {
      if (r.state === 'new' || (r.state === 'conflict' && overwrite === true)) { putScore(s, u, a, c, r.id, r.score, now); done++; } else skipped++;
    }
    audit(s, u, 'import_scores', { course: c.id, item: a.id, done, skipped }, now); return { done, skipped };
  },
  submitGrades(s, u, { item }, now) {
    need(u, 'ta'); const [a, c] = assessment(s, u, item); if (!c.prof) fail('no_prof'); if (released(a, now)) fail('already');
    a.submitted = true; notify(s, [c.prof], 'n_submitted', { item: a.name, course: c.name }, now);
    audit(s, u, 'submit', { course: c.id, item: a.id }, now); return {};
  },
  publish(s, u, { item, value, at }, now) {
    const [a, c] = assessment(s, u, item);
    if (c.prof && u.role !== 'prof') fail('prof_only');
    if (u.role === 'ta' && Object.keys(a.scores).some(i => !members(c, u).includes(i))) fail('forbidden');
    const when = value && at ? Number(at) : 0;
    if (when && !(when > now)) fail('bad_input');
    const was = released(a, now);
    a.publishAt = when; a.published = !!value && !when; a.submitted = false;
    if (a.published && !was) { a.publishedAt = now; notify(s, c.sections.flatMap(x => x.students), 'n_published', { item: a.name, course: c.name }, now); }
    if (!value) a.publishedAt = 0;
    audit(s, u, value ? (when ? 'schedule' : 'publish') : 'unpublish', { course: c.id, item: a.id }, now); return {};
  },
  setThresholds(s, u, { course: cid, thresholds }) {
    const c = staffCourse(s, u, cid);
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
    const sec = sectionOf(c, u.id); if (!sec || !released(a, now)) fail('forbidden');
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
    notify(s, members(c, u), 'n_announce', { course: c.name, message: m }, now);
    (s.news ||= []).push({ course: cid, sections: mySections(c, u), message: m, by: u.name, at: now }); return { sent: members(c, u).length };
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
  setPrefs(s, u, { mute, title, motivation, widgets }) {
    const me = user(s, u.id);
    if (mute !== undefined) me.mute = !!mute;
    if (title !== undefined) { if (!['', 'eng', 'doc'].includes(title)) fail('bad_input'); me.title = title; }
    if (motivation !== undefined) me.motivation = !!motivation;
    if (widgets !== undefined) {
      if (!Array.isArray(widgets) || widgets.length > 20) fail('bad_input');
      me.widgets = widgets.map(w => ({ id: String(w.id).slice(0, 20), hidden: !!w.hidden }));
    }
    return {};
  },
  addTask(s, u, { title, date }) {
    if (date && !/^\d{4}-\d\d-\d\d$/.test(date)) fail('bad_input');
    s.tasks ||= []; if (s.tasks.filter(t => t.by === u.id).length >= 200) fail('too_many');
    s.tasks.push({ id: nid(s, 't'), by: u.id, title: text(title, 120), date: date || '', done: false }); return {};
  },
  toggleTask(s, u, { task }) { const t = (s.tasks || []).find(v => v.id === task && v.by === u.id) || fail('not_found'); t.done = !t.done; return {}; },
  removeTask(s, u, { task }) { s.tasks = (s.tasks || []).filter(v => !(v.id === task && v.by === u.id)); return {}; },
};

const queries = {
  me(s, u, _, now) {
    const unread = s.notes.filter(n => n.to === u.id && !n.read).length;
    return { id: u.id, name: u.name, email: u.email || '', role: u.role, faculty: u.faculty, owner: !!u.owner, mute: !!u.mute, title: u.title || '', motivation: u.motivation !== false, widgets: u.widgets || [], now, unread: u.mute ? 0 : unread, chats: threadsOf(s, u).reduce((n, th) => n + unreadIn(s, u, th.id), 0), waiting: (() => { const p = queries.pending(s, u); return p.joins.length + p.makeups.length + p.signups.length + s.requests.filter(r => r.status === 'open' && s.courses.some(c => c.id === r.course && teaches(c, u) && members(c, u).includes(r.student))).length; })() };
  },
  home(s, u, _, now) {
    const student = u.role === 'student';
    const mine = s.courses.filter(c => student ? sectionOf(c, u.id) : teaches(c, u));
    const attention = [], grades = [];
    for (const c of mine) for (const a of s.assessments.filter(v => v.course === c.id)) {
      if (student) { const score = released(a, now) ? scoreOf(s, a, u.id) : null; if (score !== null && a.type !== 'attendance') grades.push({ course: c.name, courseId: c.id, name: a.name, score, max: a.max, at: a.publishedAt || a.publishAt || 0 }); continue; }
      if (released(a, now) || a.type === 'attendance') continue;
      if (a.online && now < a.online.close) continue;
      if (u.role === 'prof') { if (a.submitted) attention.push({ kind: 'approve', course: c.name, courseId: c.id, name: a.name }); continue; }
      const n = members(c, u).filter(i => a.scores[i] === undefined).length;
      if (n) attention.push({ kind: 'missing', course: c.name, courseId: c.id, name: a.name, n });
    }
    return {
      courses: mine.map(c => {
        const sec = student ? sectionOf(c, u.id) : null;
        const n = sec ? absences(s, c.id, u.id) : 0, att = sec ? attendance(s, c.id, u.id) : null;
        return { id: c.id, name: c.name, term: c.term || '', prof: c.prof ? user(s, c.prof).name : '', profId: student ? '' : c.prof || '', thresholds: c.thresholds, absences: n, level: level(c, n),
          pct: att?.total ? Math.round(100 * att.present / att.total) : null,
          late: c.late || 0, sections: c.sections.filter(x => sec ? x === sec : mySections(c, u).includes(x.id))
            .map(x => ({ id: x.id, name: x.name, room: x.room, day: x.day, time: x.time, ta: user(s, x.ta)?.name || '', count: x.students.length, open: s.sessions.find(v => v.course === c.id && v.section === x.id && v.open)?.id })) };
      }),
      requests: s.requests.filter(r => student ? r.student === u.id && r.status === 'open' : r.status === 'open' && mine.some(c => c.id === r.course && members(c, u).includes(r.student))).length,
      joins: (() => { const p = queries.pending(s, u); return p.joins.length + p.makeups.length; })(),
      work: s.assessments.filter(a => student && a.online && a.online.close > now && a.online.open <= now && mine.some(c => c.id === a.course) && !(s.submissions || []).some(v => v.item === a.id && v.student === u.id && (v.answers || a.online.mode === 'assignment')))
        .map(a => ({ id: a.id, name: a.name, mode: a.online.mode, close: a.online.close, course: course(s, a.course).name })),
      deadlines: s.assessments.filter(a => a.due && mine.some(c => c.id === a.course)).map(a => ({ name: a.name, course: course(s, a.course).name, due: a.due, link: a.link })).sort((a, b) => a.due.localeCompare(b.due)),
      attention, grades: grades.sort((a, b) => b.at - a.at).slice(0, 5),
      news: (s.news || []).filter(v => mine.some(c => c.id === v.course && (!student || v.sections.includes(sectionOf(c, u.id).id)))).slice(-4).reverse().map(v => ({ message: v.message, by: v.by, at: v.at, course: course(s, v.course).name })),
      tasks: (s.tasks || []).filter(t => t.by === u.id).map(({ id, title, date, done }) => ({ id, title, date, done })),
    };
  },
  myGrades(s, u, _, now) {
    need(u, 'student');
    return s.courses.filter(c => sectionOf(c, u.id)).map(c => ({ id: c.id, name: c.name, term: c.term || '', items: s.assessments.filter(a => a.course === c.id).map(a => {
      const out = released(a, now);
      return { id: a.id, name: a.name, max: a.max, kind: a.kind || 'custom', published: out, at: out ? a.publishedAt || a.publishAt || 0 : 0, score: out ? scoreOf(s, a, u.id) : null };
    }) }));
  },
  previewScores(s, u, { item, rows }) { const [a, c] = assessment(s, u, item); return checkRows(s, u, a, c, rows); },
  history(s, u, { course: cid }) {
    const c = staffCourse(s, u, cid), mine = members(c, u);
    return s.audit.filter(e => e.course === cid && e.what !== 'professor' && (!e.student || mine.includes(e.student))).slice(-200).reverse()
      .map(e => ({ at: e.at, what: e.what, by: user(s, e.by)?.name || e.by, item: s.assessments.find(a => a.id === e.item)?.name || '', student: e.student || '', from: e.from ?? null, to: e.to ?? null }));
  },
  myQr(s, u, _, now) { need(u, 'student'); return { token: studentToken(s, u.id, now), left: Math.ceil((QR_WINDOW - now % QR_WINDOW) / 1000) }; },
  session(s, u, { session }, now) {
    const [x, c] = sessionFor(s, u, session);
    return { id: x.id, open: x.open, course: c.name, courseId: c.id, room: x.room, section: c.sections.find(v => v.id === x.section).name,
      code: x.open ? sessionCode(s, x.id, Math.floor(now / CODE_WINDOW)) : '', left: Math.ceil((CODE_WINDOW - now % CODE_WINDOW) / 1000),
      students: roster(c, x).map(id => ({ id, name: user(s, id).name, status: x.records[id]?.status || '', how: x.records[id]?.how || '' })) };
  },
  gradebook(s, u, { course: cid }, now) {
    const c = staffCourse(s, u, cid);
    const items = s.assessments.filter(a => a.course === cid);
    return { course: c.name, thresholds: c.thresholds,
      term: c.term || '', hasProf: !!c.prof,
      items: items.map(a => ({ id: a.id, name: a.name, max: a.max, type: a.type, kind: a.kind || 'custom', date: a.date || '', published: released(a, now), publishAt: released(a, now) ? 0 : a.publishAt || 0, submitted: !!a.submitted })),
      students: members(c, u).map(id => ({ id, name: user(s, id).name, section: sectionOf(c, id).name, absences: absences(s, cid, id), scores: items.map(a => scoreOf(s, a, id)) })) };
  },
  warnings(s, u, { course: cid }) {
    const c = staffCourse(s, u, cid);
    return { course: c.name, thresholds: c.thresholds, students: members(c, u).map(id => {
      const n = absences(s, cid, id), lv = level(c, n);
      return { id, name: user(s, id).name, absences: n, level: lv, approved: s.warnings.some(w => w.course === cid && w.student === id && w.level === lv) };
    }).filter(v => v.level).sort((a, b) => b.absences - a.absences) };
  },
  myCourse(s, u, { course: cid }, now) {
    need(u, 'student'); const c = course(s, cid); if (!sectionOf(c, u.id)) fail('forbidden');
    const items = s.assessments.filter(a => a.course === cid).map(a => ({ id: a.id, name: a.name, max: a.max, published: released(a, now), score: released(a, now) ? scoreOf(s, a, u.id) : null }));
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
  // The accounts the owner can give a section to.
  assistants(s, u) { owner(u); return s.users.filter(v => v.role === 'ta').map(v => ({ id: v.id, name: v.name })); },
  people(s, u, { course: cid }) {
    const c = staffCourse(s, u, cid);
    const who = [...members(c, u), ...(u.owner ? [...c.sections.map(x => x.ta), c.prof].filter(i => i && i !== u.id) : [])];
    return [...new Set(who)].map(id => ({ id, name: user(s, id).name, role: user(s, id).role, section: sectionOf(c, id)?.name || '', active: !!user(s, id).pass }));
  },
};

/* ================= student <-> assistant ================= */
const sectionById = (c, id) => c.sections.find(x => x.id === id) || fail('not_found');
const threadParts = tid => String(tid).split(':');
// Who may read and write a conversation.
function threadFor(s, u, tid) {
  const [kind, cid, key] = threadParts(tid); const c = course(s, cid);
  if (kind === 'd') {
    const sec = sectionOf(c, key) || fail('not_found');
    if (u.id !== key && u.id !== sec.ta) fail('forbidden');
    return { id: tid, kind, c, sec, student: key };
  }
  if (kind !== 'g') fail('not_found');
  const sec = sectionById(c, key);
  if (u.id !== sec.ta && !sec.students.includes(u.id)) fail('forbidden');
  return { id: tid, kind, c, sec };
}
function threadsOf(s, u) {
  const out = [];
  for (const c of s.courses) for (const sec of c.sections) {
    if (u.role === 'student' && sec.students.includes(u.id)) out.push({ id: `g:${c.id}:${sec.id}`, kind: 'g', c, sec }, { id: `d:${c.id}:${u.id}`, kind: 'd', c, sec, student: u.id });
    if (u.role === 'ta' && sec.ta === u.id) out.push({ id: `g:${c.id}:${sec.id}`, kind: 'g', c, sec }, ...sec.students.map(i => ({ id: `d:${c.id}:${i}`, kind: 'd', c, sec, student: i })));
  }
  return out;
}
const unreadIn = (s, u, tid) => (s.messages || []).filter(m => m.thread === tid && m.from !== u.id && !m.deleted && m.at > (s.reads?.[`${u.id}|${tid}`] || 0)).length;
const ownFile = (s, u, id) => { if (!id) return ''; const f = s.files?.[id]; if (!f || f.by !== u.id) fail('bad_input'); return id; };
const fileInfo = (s, id) => id && s.files?.[id] ? { id, name: s.files[id].name, size: s.files[id].size } : null;
export function canSeeFile(s, userId, id) {
  const u = user(s, userId), f = s.files?.[id];
  if (!u || !f) return false;
  if (f.by === u.id) return true;
  if ((s.messages || []).some(m => m.file === id && !m.deleted && threadsOf(s, u).some(t => t.id === m.thread))) return true;
  return (s.submissions || []).some(v => { if (v.file !== id || u.role !== 'ta') return false; const c = course(s, s.assessments.find(a => a.id === v.item).course); return members(c, u).includes(v.student); });
}
const joinCode = (s, sec) => sign(s, `join.${sec.id}.${sec.joinV || 0}`).slice(0, 7).toUpperCase();
export function findSection(s, code) {
  const key = String(code ?? '').trim().toUpperCase();
  for (const c of s.courses) for (const sec of c.sections) if (sec.joinOpen !== false && joinCode(s, sec) === key) return { c, sec };
  return null;
}
export function requestJoin(s, { code, id, name, pass, email }, now) {
  const hit = findSection(s, code) || fail('bad_join');
  const sid = String(id ?? '').trim(), who = String(name ?? '').trim().slice(0, 80);
  if (!/^\d{4,12}$/.test(sid)) fail('bad_id');
  if (!who) fail('empty');
  if (user(s, sid) && user(s, sid).role !== 'student') fail('bad_id');
  // A new password means a new registration; an account that has one signs in instead.
  if (pass && user(s, sid)?.pass) fail('has_account');
  const mail = email === undefined ? '' : cleanEmail(email);
  if (mail && emailTaken(s, mail, sid)) fail('email_taken');
  s.joins ||= [];
  if (s.joins.filter(j => j.section === hit.sec.id).length >= 200) fail('too_many');
  if (!s.joins.some(j => j.section === hit.sec.id && j.student === sid)) {
    s.joins.push({ id: nid(s, 'j'), course: hit.c.id, section: hit.sec.id, student: sid, name: who, email: mail, pass: pass || null, at: now });
    notify(s, [hit.sec.ta], 'n_join', { name: who, course: hit.c.name }, now);
  }
}

// A new assistant waits for the owner; an existing account is never touched.
export function requestTa(s, { name, email, pass }, now) {
  const mail = cleanEmail(email), who = String(name ?? '').trim().slice(0, 80);
  if (!who) fail('empty');
  if (s.users.some(v => v.email === mail) || (s.joins || []).some(j => j.email === mail)) fail('email_taken');
  s.signups ||= [];
  if (s.signups.length >= 50) fail('too_many');
  if (!s.signups.some(v => v.email === mail)) {
    s.signups.push({ id: newId(s, mail), name: who, email: mail, pass: pass || null, at: now });
    notify(s, s.users.filter(u => u.owner).map(u => u.id), 'n_signup', { name: who }, now);
  }
}

// Quiz order differs per student but is stable for each one.
const shuffled = (s, key, n) => Array.from({ length: n }, (_, i) => i).sort((a, b) => sign(s, `${key}.${a}`).localeCompare(sign(s, `${key}.${b}`)));
const workFor = (s, u, id) => {
  const a = s.assessments.find(v => v.id === id && v.online) || fail('not_found'), c = course(s, a.course);
  if (u.role === 'student') { if (!sectionOf(c, u.id)) fail('forbidden'); } else staffCourse(s, u, c.id);
  return [a, c];
};
const subOf = (s, item, student) => (s.submissions ||= []).find(v => v.item === item && v.student === student);
function cleanQuestions(list) {
  if (!Array.isArray(list) || !list.length || list.length > 60) fail('bad_questions');
  return list.map(q => {
    const options = (Array.isArray(q.options) ? q.options : []).map(o => String(o).trim().slice(0, 300)).filter(Boolean);
    const correct = Number(q.correct);
    if (!String(q.text ?? '').trim() || options.length < 2 || options.length > 6 || !Number.isInteger(correct) || correct < 0 || correct >= options.length) fail('bad_questions');
    return { text: String(q.text).trim().slice(0, 1000), options, correct };
  });
}

Object.assign(actions, {
  send(s, u, { thread, message, file }, now) {
    const th = threadFor(s, u, thread); s.messages ||= [];
    if (th.kind === 'g' && th.sec.taOnly && u.id !== th.sec.ta) fail('ta_only');
    if (s.messages.filter(m => m.from === u.id && m.at > now - 60000).length >= 20) fail('slow_down');
    const body = String(message ?? '').trim().slice(0, 1000), attached = ownFile(s, u, file);
    if (!body && !attached) fail('empty');
    s.messages.push({ id: nid(s, 'g'), thread: th.id, from: u.id, text: body, file: attached, at: now, deleted: false });
    (s.reads ||= {})[`${u.id}|${th.id}`] = now; return {};
  },
  markRead(s, u, { thread }, now) { threadFor(s, u, thread); (s.reads ||= {})[`${u.id}|${thread}`] = now; return {}; },
  deleteMessage(s, u, { message }) {
    const m = (s.messages || []).find(v => v.id === message) || fail('not_found'); const th = threadFor(s, u, m.thread);
    if (m.from !== u.id && u.id !== th.sec.ta) fail('forbidden');
    m.deleted = true; m.text = ''; return {};
  },
  chatMode(s, u, { thread, taOnly }) { const th = threadFor(s, u, thread); if (th.kind !== 'g' || u.id !== th.sec.ta) fail('forbidden'); th.sec.taOnly = !!taOnly; return {}; },

  createWork(s, u, { course: cid, mode, name, max, text: about, open, close, minutes, allowLate, questions }, now) {
    need(u, 'ta'); const c = staffCourse(s, u, cid), m = Number(max), from = Number(open) || now, to = Number(close);
    if (!['assignment', 'quiz'].includes(mode) || !(m > 0 && m <= 1000) || !(to > from) || to <= now) fail('bad_input');
    const online = { mode, about: String(about ?? '').trim().slice(0, 4000), open: from, close: to };
    if (mode === 'quiz') {
      const len = Number(minutes); if (!(len >= 1 && len <= 300)) fail('bad_input');
      Object.assign(online, { minutes: len, questions: cleanQuestions(questions) });
    } else online.allowLate = !!allowLate;
    const a = { id: nid(s, 'a'), course: cid, name: text(name, 60), max: m, type: 'manual', kind: mode, published: false, submitted: false, scores: {}, date: new Date(to).toISOString().slice(0, 10), due: new Date(to).toISOString().slice(0, 10), link: '', online };
    s.assessments.push(a);
    notify(s, c.sections.flatMap(x => x.students), mode === 'quiz' ? 'n_quiz' : 'n_assignment', { item: a.name, course: c.name }, now);
    return { id: a.id };
  },
  submitWork(s, u, { item, message, link, file }, now) {
    need(u, 'student'); const [a, c] = workFor(s, u, item), o = a.online;
    if (o.mode !== 'assignment' || now < o.open) fail('not_open');
    const late = now > o.close; if (late && !o.allowLate) fail('deadline');
    if (released(a, now) || a.scores[u.id] !== undefined) fail('graded');
    const url = String(link ?? '').trim().slice(0, 500), body = String(message ?? '').trim().slice(0, 4000);
    if (url && !/^https:\/\//.test(url)) fail('bad_link');
    const old = subOf(s, a.id, u.id), attached = file ? ownFile(s, u, file) : old?.file || '';
    if (!url && !body && !attached) fail('empty');
    const v = old || { item: a.id, student: u.id, feedback: '' };
    Object.assign(v, { text: body, link: url, file: attached, at: now, late });
    if (!old) s.submissions.push(v);
    return { late };
  },
  grade(s, u, { item, student, score, feedback }, now) {
    need(u, 'ta'); const [a, c] = workFor(s, u, item), v = subOf(s, a.id, student) || fail('not_found');
    putScore(s, u, a, c, student, score, now); v.feedback = String(feedback ?? '').trim().slice(0, 1000); return {};
  },
  startQuiz(s, u, { item }, now) {
    need(u, 'student'); const [a] = workFor(s, u, item), o = a.online;
    if (o.mode !== 'quiz' || now < o.open || now >= o.close) fail('not_open');
    if (!subOf(s, a.id, u.id)) s.submissions.push({ item: a.id, student: u.id, started: now, answers: null, at: 0 });
    return {};
  },
  answerQuiz(s, u, { item, answers }, now) {
    need(u, 'student'); const [a] = workFor(s, u, item), o = a.online, v = subOf(s, a.id, u.id) || fail('not_open');
    if (v.answers) fail('already');
    if (now > Math.min(v.started + o.minutes * 60000, o.close) + 30000) fail('deadline');
    if (!Array.isArray(answers)) fail('bad_input');
    v.answers = o.questions.map((_, i) => Number.isInteger(answers[i]) ? answers[i] : -1); v.at = now;
    const right = o.questions.filter((q, i) => q.correct === v.answers[i]).length;
    a.scores[u.id] = Math.round(a.max * right / o.questions.length * 100) / 100;
    return { done: true };
  },

  addSlots(s, u, { date, time, minutes, count, place }, now) {
    need(u, 'ta'); const len = Number(minutes), n = Number(count) || 1;
    if (!/^\d{4}-\d\d-\d\d$/.test(date) || !/^\d\d:\d\d$/.test(time) || !(len >= 5 && len <= 180) || !(n >= 1 && n <= 20)) fail('bad_input');
    const where = text(place, 60); s.slots ||= [];
    let [h, m] = time.split(':').map(Number);
    for (let i = 0; i < n; i++, m += len) {
      const at = `${String(h + Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
      if (at >= '24') break;
      if (!s.slots.some(x => x.ta === u.id && x.date === date && x.time === at)) s.slots.push({ id: nid(s, 'o'), ta: u.id, date, time: at, minutes: len, place: where, student: '', note: '' });
    }
    return {};
  },
  removeSlot(s, u, { slot }, now) {
    const x = (s.slots || []).find(v => v.id === slot && v.ta === u.id) || fail('not_found');
    if (x.student) notify(s, [x.student], 'n_slot_cancel', { date: x.date, time: x.time }, now);
    s.slots = s.slots.filter(v => v !== x); return {};
  },
  bookSlot(s, u, { slot, note }, now) {
    need(u, 'student'); const x = (s.slots || []).find(v => v.id === slot) || fail('not_found');
    if (!s.courses.some(c => sectionOf(c, u.id)?.ta === x.ta)) fail('forbidden');
    if (x.student) fail('taken');
    const today = new Date(now).toISOString().slice(0, 10);
    if (x.date < today) fail('deadline');
    if (s.slots.some(v => v.ta === x.ta && v.student === u.id && v.date >= today)) fail('already');
    x.student = u.id; x.note = String(note ?? '').trim().slice(0, 300);
    notify(s, [x.ta], 'n_booked', { name: u.name, date: x.date, time: x.time }, now); return {};
  },
  cancelSlot(s, u, { slot }, now) {
    const x = (s.slots || []).find(v => v.id === slot && v.student === u.id) || fail('not_found');
    x.student = ''; x.note = ''; notify(s, [x.ta], 'n_unbooked', { name: u.name, date: x.date, time: x.time }, now); return {};
  },

  decideMakeup(s, u, { makeup, accept }, now) {
    need(u, 'ta'); const m = (s.makeups || []).find(v => v.id === makeup) || fail('not_found'); const c = staffCourse(s, u, m.course);
    const x = s.sessions.find(v => v.id === m.session);
    if (!mySections(c, u).includes(x.section) && !members(c, u).includes(m.student)) fail('forbidden');
    if (m.status !== 'pending') fail('already');
    m.status = accept ? 'approved' : 'rejected';
    if (accept) {
      const sec = sectionOf(c, m.student);
      for (const own of s.sessions.filter(v => v.section === sec?.id && !v.open)) if (!m.used) useMakeups(s, c, own, m.student, now);
    }
    notify(s, [m.student], accept ? 'n_accepted' : 'n_rejected', {}, now);
    audit(s, u, 'makeup', { course: c.id, student: m.student }, now); return {};
  },
  decideTa(s, u, { id, accept }, now) {
    if (!u.owner) fail('forbidden');
    const v = (s.signups || []).find(x => x.id === id) || fail('not_found');
    s.signups = s.signups.filter(x => x !== v);
    if (!accept) return {};
    if (user(s, v.id)) fail('already');
    s.users.push({ id: v.id, name: v.name, role: 'ta', faculty: '', email: v.email, ...(v.pass ? { pass: v.pass } : {}) });
    audit(s, u, 'signup', { ta: v.id }, now); return {};
  },
  decideJoin(s, u, { join, accept }, now) {
    need(u, 'ta'); const j = (s.joins || []).find(v => v.id === join) || fail('not_found'); const c = staffCourse(s, u, j.course);
    if (!mySections(c, u).includes(j.section)) fail('forbidden');
    s.joins = s.joins.filter(v => v !== j);
    if (!accept) return {};
    // A student from an imported list registers into the section they are already in.
    const has = sectionOf(c, j.student);
    if (has && has.id !== j.section) fail('other_section');
    let who = user(s, j.student);
    if (!who) { who = { id: j.student, name: j.name, role: 'student', faculty: c.faculty }; s.users.push(who); }
    // Never replace the password of an existing account.
    if (j.pass && !who.pass) { who.pass = j.pass; if (j.email) who.email = j.email; }
    if (!has) sectionById(c, j.section).students.push(j.student);
    audit(s, u, 'join', { course: c.id, student: j.student }, now); return {};
  },
  joinSection(s, u, { code }, now) { need(u, 'student'); const hit = findSection(s, code) || fail('bad_join'); if (sectionOf(hit.c, u.id)) fail('already'); requestJoin(s, { code, id: u.id, name: u.name }, now); return {}; },
  sectionCode(s, u, { course: cid, section, open, renew }) {
    const c = staffCourse(s, u, cid); if (!mySections(c, u).includes(section)) fail('forbidden');
    const sec = sectionById(c, section);
    if (open !== undefined) sec.joinOpen = !!open;
    if (renew) sec.joinV = (sec.joinV || 0) + 1;
    return { code: joinCode(s, sec), open: sec.joinOpen !== false };
  },
  setLateRule(s, u, { course: cid, late }) { const c = staffCourse(s, u, cid), n = Number(late); if (![0, 1, 2, 3, 4, 5].includes(n)) fail('bad_input'); c.late = n; return {}; },
});

Object.assign(queries, {
  threads(s, u) {
    return threadsOf(s, u).map(th => {
      const last = [...(s.messages || [])].reverse().find(m => m.thread === th.id);
      const other = th.kind === 'g' ? '' : u.role === 'student' ? user(s, th.sec.ta)?.name : user(s, th.student).name;
      return { id: th.id, kind: th.kind, course: th.c.name, section: th.sec.name, name: other || th.sec.name,
        last: last ? { text: last.deleted ? '' : last.text || s.files?.[last.file]?.name || '', at: last.at, mine: last.from === u.id, deleted: last.deleted } : null, unread: unreadIn(s, u, th.id) };
    }).sort((a, b) => (b.last?.at || 0) - (a.last?.at || 0) || (a.kind < b.kind ? 1 : -1));
  },
  thread(s, u, { thread }) {
    const th = threadFor(s, u, thread);
    const readers = th.kind === 'd' ? [u.id === th.student ? th.sec.ta : th.student] : [];
    const seen = Math.min(...readers.map(i => s.reads?.[`${i}|${th.id}`] || 0), Infinity);
    return { id: th.id, kind: th.kind, course: th.c.name, section: th.sec.name, taOnly: !!th.sec.taOnly, mine: u.id === th.sec.ta,
      name: th.kind === 'g' ? th.sec.name : u.role === 'student' ? user(s, th.sec.ta)?.name || '' : user(s, th.student).name,
      messages: (s.messages || []).filter(m => m.thread === th.id).slice(-200).map(m => ({ id: m.id, at: m.at, text: m.text, deleted: m.deleted, mine: m.from === u.id,
        from: user(s, m.from)?.name || '', staff: m.from === th.sec.ta, file: m.deleted ? null : fileInfo(s, m.file), seen: th.kind === 'd' && m.from === u.id && m.at <= seen })) };
  },
  work(s, u, { course: cid }, now) {
    const c = course(s, cid);
    if (u.role === 'student') { if (!sectionOf(c, u.id)) fail('forbidden'); } else staffCourse(s, u, cid);
    return { course: c.name, items: s.assessments.filter(a => a.course === cid && a.online).map(a => {
      const v = subOf(s, a.id, u.id), mine = u.role === 'student';
      return { id: a.id, name: a.name, max: a.max, mode: a.online.mode, open: a.online.open, close: a.online.close,
        done: mine ? !!(v && (v.answers || a.online.mode === 'assignment')) : (s.submissions || []).filter(x => x.item === a.id && (x.answers || a.online.mode === 'assignment') && members(c, u).includes(x.student)).length,
        published: released(a, now) };
    }).reverse() };
  },
  assignment(s, u, { item }, now) {
    const [a, c] = workFor(s, u, item), o = a.online; if (o.mode !== 'assignment') fail('not_found');
    const base = { id: a.id, courseId: c.id, course: c.name, name: a.name, max: a.max, about: o.about, open: o.open, close: o.close, allowLate: o.allowLate, published: released(a, now), now };
    const view = v => v && { text: v.text, link: v.link, file: fileInfo(s, v.file), at: v.at, late: v.late, feedback: v.feedback };
    if (u.role === 'student') { const v = view(subOf(s, a.id, u.id)); if (v && !base.published) v.feedback = ''; return { ...base, mine: v || null, score: base.published ? a.scores[u.id] ?? null : null, graded: a.scores[u.id] !== undefined }; }
    return { ...base, students: members(c, u).map(id => ({ id, name: user(s, id).name, score: a.scores[id] ?? null, sub: view(subOf(s, a.id, id)) || null })) };
  },
  quiz(s, u, { item }, now) {
    const [a, c] = workFor(s, u, item), o = a.online; if (o.mode !== 'quiz') fail('not_found');
    const base = { id: a.id, courseId: c.id, course: c.name, name: a.name, max: a.max, about: o.about, open: o.open, close: o.close, minutes: o.minutes, count: o.questions.length, published: released(a, now), now };
    if (u.role !== 'student') return { ...base, students: members(c, u).map(id => ({ id, name: user(s, id).name, score: a.scores[id] ?? null, done: !!subOf(s, a.id, id)?.answers })),
      questions: o.questions.map((q, i) => ({ ...q, right: (s.submissions || []).filter(v => v.item === a.id && v.answers?.[i] === q.correct).length })) };
    const v = subOf(s, a.id, u.id), ends = v ? Math.min(v.started + o.minutes * 60000, o.close) : 0;
    // Answers are revealed only after the quiz has closed and the grade is published.
    const review = base.published && now >= o.close && v?.answers;
    const state = v?.answers ? 'done' : now < o.open ? 'soon' : v && now < ends ? 'running' : now >= o.close || v ? 'over' : 'ready';
    return { ...base, state, ends, score: base.published ? a.scores[u.id] ?? null : null,
      questions: state === 'running' ? shuffled(s, `${a.id}.${u.id}`, o.questions.length).map(i => ({ i, text: o.questions[i].text, options: o.questions[i].options }))
        : review ? o.questions.map((q, i) => ({ i, text: q.text, options: q.options, correct: q.correct, chosen: v.answers[i] })) : [] };
  },
  slots(s, u, _, now) {
    const today = new Date(now).toISOString().slice(0, 10);
    const mine = u.role === 'ta' ? null : new Set(s.courses.map(c => sectionOf(c, u.id)?.ta).filter(Boolean));
    return (s.slots || []).filter(x => x.date >= today && (mine ? mine.has(x.ta) && (!x.student || x.student === u.id) : x.ta === u.id))
      .map(x => ({ id: x.id, date: x.date, time: x.time, minutes: x.minutes, place: x.place, ta: user(s, x.ta)?.name || '', booked: !!x.student, mine: x.student === u.id,
        student: u.role === 'ta' && x.student ? user(s, x.student).name : '', note: u.role === 'ta' || x.student === u.id ? x.note : '' }))
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  },
  pending(s, u) {
    if (u.role !== 'ta') return { joins: [], makeups: [], signups: [] };
    const ok = (cid, sec) => mySections(course(s, cid), u).includes(sec);
    return {
      signups: u.owner ? (s.signups || []).map(v => ({ id: v.id, name: v.name, email: v.email || '' })) : [],
      joins: (s.joins || []).filter(j => ok(j.course, j.section)).map(j => ({ id: j.id, student: j.student, name: j.name, listed: user(s, j.student)?.name || '', email: j.email || '', course: course(s, j.course).name, section: sectionById(course(s, j.course), j.section).name })),
      makeups: (s.makeups || []).filter(m => m.status === 'pending' && teaches(course(s, m.course), u) && (ok(m.course, s.sessions.find(x => x.id === m.session).section) || members(course(s, m.course), u).includes(m.student)))
        .map(m => ({ id: m.id, student: m.student, name: user(s, m.student).name, course: course(s, m.course).name, at: m.at, attended: sectionById(course(s, m.course), s.sessions.find(x => x.id === m.session).section).name })),
    };
  },
});

export function run(state, userId, name, args = {}, now = Date.now()) {
  const u = user(state, userId) || fail('forbidden');
  if (Object.hasOwn(queries, name)) return queries[name](state, u, args, now);
  if (Object.hasOwn(actions, name)) return actions[name](state, u, args, now);
  fail('not_found');
}
export const isAction = name => Object.hasOwn(actions, name);
