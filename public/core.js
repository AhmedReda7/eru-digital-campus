// Domain rules and permissions. The same file runs on the server and in the single-device preview.
import { LANGS, knownLang } from './i18n.js';
import { gradeBook, byId, itemGroup, taken, less, STYLES, BORDERS } from './workbook.js';

export class AppError extends Error { constructor(code) { super(code); this.code = code; } }
const fail = code => { throw new AppError(code); };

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

export const DAYS = [6, 0, 1, 2, 3, 4]; // Saturday to Thursday
// A term is twelve weeks. The sixth is for midterms: nothing is held in it, nothing rings and nothing is recorded.
export const WEEKS = 12, MIDTERM = 6;
export const OPEN_WEEKS = Array.from({ length: WEEKS }, (_, i) => i + 1).filter(w => w !== MIDTERM);
export const NAME = 'Egyptian Russian University';
export const KINDS = { ta: ['section', 'office', 'quality'], student: ['lecture', 'section'] };
export const CLASSES = ['section', 'lecture']; // the kinds that have a course and a place
// An assistant's whole day that holds nothing: a day off, or a day kept for research.
export const DAY_TYPES = { ta: ['off', 'research'], student: ['off'] };
const DEFAULT_PERIODS = [['09:00', '10:30'], ['10:30', '12:00'], ['12:00', '12:30'], ['12:30', '15:00']];
const MAX_STUDENTS = 600;
const MAX_REQUESTS = 100; // join requests waiting in one course
const LOG_LIMIT = 4000; // the newest lines of each history are kept
export const FACULTY = 'Faculty of Artificial Intelligence';
// How a person appears in the opening, picked as a face at sign-up. Only its owner is told.
export const FIGURES = ['man', 'scarf', 'hair'];
const DETAILS = ['courseCode', 'section', 'department', 'faculty', 'term']; // the course card of the sheet

export const emptyState = secret => ({ v: 2, secret, seq: 0, users: [], courses: [], logins: {}, failures: {}, resets: {}, sent: {}, audit: [] });
const sign = (s, msg) => sha256(s.secret + '|' + msg + '|' + s.secret).slice(0, 16);
const nid = (s, p) => p + (++s.seq);

/* ---------- reading what people type ---------- */
// Arabic and Persian digits typed on a phone count as ordinary digits.
export const digits = v => String(v ?? '').replace(/[\u0660-\u0669\u06f0-\u06f9]/g, d => String(d.charCodeAt(0) & 15));
export const toNumber = v => { const t = digits(v).trim().replace(/[\u066b,]/g, '.'); return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN; };
const text = (v, max, optional) => { const t = String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max); if (!t && !optional) fail('empty'); return t; };
// Names are written in English whatever the language of the screen, so every list and sheet reads the same.
const ENGLISH = /^[\p{Script=Latin}\d(][\p{Script=Latin}\d .,'()&+\-\/#:_]*$/u;
// Without the invisible direction marks and curly punctuation that phones and Excel put in.
const plain = v => String(v ?? '').normalize('NFC').replace(/[\u00ad\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').replace(/[\u2018\u2019]/g, "'").replace(/[\u2013\u2014]/g, '-');
const english = (v, max, optional) => { const t = text(digits(plain(v)), max, optional); if (t && !ENGLISH.test(t)) fail('english'); return t; };
export const cleanId = v => { const id = digits(v).trim(); if (!/^(?=.*\d)[A-Za-z0-9-]{3,20}$/.test(id)) fail('bad_id'); return id; };
export function cleanEmail(v) {
  const email = String(v ?? '').trim().toLowerCase();
  if (email.length > 120 || !/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']{2,}$/.test(email)) fail('bad_email');
  return email;
}
function cleanGroup(v) {
  let link = String(v ?? '').trim();
  if (!link) return '';
  if (/^chat\.whatsapp\.com\//i.test(link)) link = 'https://' + link;
  if (link.length > 200 || !/^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9_-]+(\?[A-Za-z0-9=&_.%-]*)?$/.test(link)) fail('bad_group');
  return link;
}
// A WhatsApp username, or a phone number for those who have no username yet. Both open as wa.me/<value>.
export function cleanWhatsapp(v) {
  const raw = digits(v).trim().replace(/^https:\/\/wa\.me\//i, '').replace(/^@/, '');
  if (!raw) return '';
  if (/^\+?[\d ()-]{8,20}$/.test(raw)) {
    let n = raw.replace(/\D/g, '').replace(/^00/, '');
    if (/^01\d{9}$/.test(n)) n = '2' + n; // an Egyptian mobile typed the local way
    return n;
  }
  const name = raw.toLowerCase();
  if (!/^(?=.*[a-z])[a-z0-9._]{3,35}$/.test(name)) fail('bad_whatsapp');
  return name;
}
// One student per line, in either order: "900001 Ahmed Ali", "Ahmed Ali<tab>900001", "1, 900001, Ahmed".
export function parseStudents(raw) {
  const found = new Map(), bad = [], foreign = [];
  for (const line of String(raw ?? '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const parts = digits(plain(line)).split(/[\s,;|\u060c"]+/).filter(Boolean);
    const ids = parts.filter(p => /^(?=(.*\d){3})[A-Za-z0-9-]{3,20}$/.test(p)).sort((a, b) => b.length - a.length);
    const id = ids[0], name = parts.filter(p => p !== id && !/^\d+[.)-]?$/.test(p)).join(' ').slice(0, 80);
    if (!id || !name) bad.push(line.trim().slice(0, 60));
    else if (!ENGLISH.test(name)) foreign.push(line.trim().slice(0, 60));
    else found.set(id, name);
  }
  return { list: [...found].map(([id, name]) => ({ id, name })), bad, foreign };
}

/* ---------- accounts ---------- */
// A new account is 'pending' until the admin approves it. It is then 'new' until its owner has read so, and has no state after that. A 'refused' one may sign up again.
export const approved = u => !u.state || u.state === 'new';
// The number on the person's card: a student's own, or an assistant's.
const numberOf = u => u.role === 'ta' ? u.staffId : u.studentId;
const holderOf = (s, role, number) => s.users.find(u => u.role === role && numberOf(u) === number && approved(u));
const defaultPeriods = () => DEFAULT_PERIODS.map(([from, to], i) => ({ id: 'p' + (i + 1), from, to }));
export function signUp(s, { role, name, email, studentId, staffId, pass, lang, figure }, now = Date.now()) {
  if (!Object.hasOwn(KINDS, role)) fail('bad_input');
  email = cleanEmail(email); name = english(name, 80);
  if (!name.includes(' ')) fail('full_name');
  const number = cleanId(role === 'ta' ? staffId : studentId), before = s.users.find(u => u.email === email);
  if (before && before.state !== 'refused') fail('email_taken');
  if (holderOf(s, role, number)) fail('id_taken');
  if (before) dropAccount(s, before.id);
  const u = { id: nid(s, 'u'), role, name, [role === 'ta' ? 'staffId' : 'studentId']: number, email, pass, state: 'pending', at: now, lang: knownLang(lang), figure: FIGURES.includes(figure) ? figure : '', notify: false, periods: defaultPeriods(), schedule: {}, push: [] };
  s.users.push(u);
  return u.id;
}
// The one account nobody signs up for: it belongs to whoever knows the admin's password. It has no email here, so nothing can be reset or taken through it.
export function adminAccount(s) {
  if (!person(s, 'admin')) s.users.push({ id: 'admin', role: 'admin', name: 'Admin', email: '', lang: knownLang(), figure: '', notify: false, periods: [], schedule: {}, push: [] });
  return 'admin';
}
function dropAccount(s, id) {
  for (const c of s.courses) { c.confirmed = c.confirmed.filter(x => x !== id); dropRequests(c, r => r.user === id); }
  s.users = s.users.filter(u => u.id !== id);
  for (const [k, v] of Object.entries(s.logins)) if (v.user === id) delete s.logins[k];
}
// One name is written in many ways: Mohamed and Mohammed, Youssef and Yousef, two names or the whole four.
const soundOf = name => String(name).normalize('NFD').toLowerCase().replace(/\([^)]*\)/g, ' ').split(/[^a-z]+/).filter(Boolean)
  .map(w => w.replace(/(.)h$/, '$1')).join('').replace(/[eiy]/g, 'a').replace(/o/g, 'u').replace(/q/g, 'k').replace(/j/g, 'g').replace(/(.)\1+/g, '$1');
export function sameName(a, b) {
  const [short, long] = [soundOf(a), soundOf(b)].sort((x, y) => x.length - y.length);
  return short.length > 5 && long.startsWith(short);
}

/* ---------- courses ---------- */
const accountOf = (s, studentId) => holderOf(s, 'student', studentId);
const person = (s, id) => s.users.find(u => u.id === id);
const courseOf = (s, id) => s.courses.find(c => c.id === id) || fail('not_found');
const need = (u, role) => { if (u.role !== role) fail('forbidden'); };
// An assistant reaches only the courses they made or were invited to.
const mine = (s, u, id) => { const c = courseOf(s, id); if (u.role !== 'ta' || !c.tas.includes(u.id)) fail('forbidden'); return c; };
const enrolled = (c, studentId) => c.students.find(x => x.id === studentId) || fail('not_in_course');
const touch = c => { c.rev += 1; };
const staffOf = (s, c) => c.tas.map(id => person(s, id)?.name).filter(Boolean);
// The term a course starts in: autumn from September to January, spring from February to June, then summer.
export function termOf(now) {
  const [year, month] = wallClock(now).date.split('-').map(Number), first = month >= 9 ? year : year - 1;
  return `${month >= 9 || month === 1 ? 'Fall' : month <= 6 ? 'Spring' : 'Summer'} ${first}/${first + 1}`;
}
const details = (given, old) => Object.fromEntries(DETAILS.map(k => [k, english(given[k] ?? old[k], k === 'faculty' || k === 'department' ? 80 : 30, true)]));
// The two histories the sheet keeps beside the marks: who was given what, and when.
function note(c, kind, line) {
  const log = c.log ||= { grades: [], attendance: [] };
  log[kind].push(line);
  if (log[kind].length > LOG_LIMIT) log[kind].shift();
}
const bonusBalance = (c, studentId) => totals(c.att[studentId]).bonus - taken(c.att[studentId]).bonus;
// A mark as it stands, with the minuses taken from it.
const net = (c, studentId, item) => { const v = c.scores[item]?.[studentId]; return v === undefined ? null : less(v, taken(c.att[studentId]).items[item] || 0); };
export const joinCode = (s, c) => sign(s, `ta.${c.id}`).slice(0, 7).toUpperCase();
// What a late student types to ask for a place. It opens nothing by itself, and is not the assistants' code.
export const studentCode = (s, c) => sign(s, `st.${c.id}`).slice(0, 6).toUpperCase();
const askedBy = (s, u) => s.courses.filter(c => c.requests?.some(r => r.user === u.id));
const dropRequests = (c, gone) => { if (c.requests) c.requests = c.requests.filter(r => !gone(r)); };
export const qrToken = (s, studentId) => `ERU.${studentId}.${sign(s, 'qr.' + studentId)}`;
function readQr(s, token) {
  const [p, id, sig, extra] = String(token ?? '').trim().split('.');
  if (p !== 'ERU' || !id || extra !== undefined || sig !== sign(s, 'qr.' + id)) fail('bad_qr');
  return id;
}
const statusOf = (s, c, studentId) => { const a = accountOf(s, studentId); return !a ? 'none' : c.confirmed.includes(a.id) ? 'ok' : 'waiting'; };
const confirmStudent = (s, c, studentId) => { const a = accountOf(s, studentId); if (a && !c.confirmed.includes(a.id)) c.confirmed.push(a.id); };
export const totals = weeks => Object.values(weeks || {}).reduce((t, w) => ({ attended: t.attended + (w.present ? 1 : 0), bonus: t.bonus + w.bonus, minus: t.minus + w.minus }), { attended: 0, bonus: 0, minus: 0 });
const recordOf = (c, studentId) => ({ weeks: structuredClone(c.att[studentId] || {}), scores: Object.fromEntries(c.items.flatMap(i => c.scores[i.id]?.[studentId] === undefined ? [] : [[i.id, c.scores[i.id][studentId]]])) });
const weekNo = w => OPEN_WEEKS.includes(w) ? w : fail(w === MIDTERM ? 'midterm_week' : 'bad_input');
const cell = (c, studentId, w) => ((c.att[studentId] ||= {})[w] ||= { present: false, bonus: 0, minus: 0 });
function maxScore(v) {
  if (String(v ?? '').trim() === '') return null;
  const n = toNumber(v);
  return n > 0 && n <= 1000 ? n : fail('bad_max');
}

// Weeks counted since 1970. Each starts on a Friday, the eve of the timetable's Saturday, so on a Friday the coming week already shows.
const weekIndex = now => Math.floor((Date.parse(wallClock(now).date) / 864e5 - 1) / 7);
const teachersOf = (s, u) => s.courses.filter(c => c.confirmed.includes(u.id) && c.students.some(p => p.id === u.studentId)).flatMap(c => c.tas.map(id => person(s, id))).filter(Boolean);
// The week of the term, from 1 to 12, or 0 when nobody has said. A student goes by the assistants who teach them.
function termOfUser(s, u, now) {
  const at = x => { const n = x.firstWeek ? weekIndex(now) - x.firstWeek + 1 : 0; return n <= WEEKS ? Math.max(0, n) : 0; };
  const taught = u.role === 'student' ? teachersOf(s, u).map(at).find(Boolean) : 0;
  return { week: taught || at(u), fixed: !!taught };
}

const actions = {
  // The admin's answer to new accounts. Of two that ask with one ID, one is wrong, so they are never approved together.
  // It lets them into the site. Whose grades a student may see is still for an assistant to confirm: classmates know each other's names and IDs.
  decide(s, u, { ids, approve }, now) {
    need(u, 'admin');
    if (!Array.isArray(ids) || typeof approve !== 'boolean') fail('bad_input');
    const asked = new Set(ids), chosen = s.users.filter(x => x.state === 'pending' && asked.has(x.id));
    const clash = x => holderOf(s, x.role, numberOf(x)) || chosen.some(y => y !== x && y.role === x.role && numberOf(y) === numberOf(x));
    const left = approve ? chosen.filter(clash).map(x => x.id) : [];
    for (const x of chosen.filter(y => !left.includes(y.id))) {
      x.state = approve ? 'new' : 'refused'; x.at = now;
      s.audit.push({ at: now, by: u.id, what: approve ? 'approve' : 'refuse', user: x.id });
    }
    return { left };
  },
  // The owner of a new account has read that it was approved.
  begin(s, u) { delete u.state; return { ok: true }; },

  // Said once: the weeks that follow are counted from it.
  saveWeek(s, u, { week }, now) {
    if (!Number.isInteger(week) || week < 1 || week > WEEKS) fail('bad_input');
    u.firstWeek = weekIndex(now) - week + 1;
    return { ok: true };
  },
  setPrefs(s, u, { notify, lang, figure, quotes, intro }) {
    // The quotations and the opening are on until someone turns them off.
    for (const [key, v] of Object.entries({ quotes, intro })) if (typeof v === 'boolean') { u.hide ||= {}; if (v) delete u.hide[key]; else u.hide[key] = true; }
    if (FIGURES.includes(figure)) u.figure = figure;
    if (typeof notify === 'boolean') u.notify = notify;
    if (LANGS.some(l => l[0] === lang)) u.lang = lang;
    return { ok: true };
  },
  savePeriods(s, u, { periods }) {
    if (!Array.isArray(periods) || !periods.length || periods.length > 10) fail('bad_input');
    const time = /^([01]\d|2[0-3]):[0-5]\d$/, used = new Set();
    const next = periods.map(p => {
      if (!time.test(p?.from) || !time.test(p?.to) || p.from >= p.to) fail('bad_time');
      const id = u.periods.some(x => x.id === p.id) && !used.has(p.id) ? p.id : nid(s, 'p');
      used.add(id);
      return { id, from: p.from, to: p.to };
    }).sort((a, b) => a.from.localeCompare(b.from));
    if (next.some((p, i) => i && p.from < next[i - 1].to)) fail('overlap');
    u.periods = next;
    for (const key of Object.keys(u.schedule)) if (!used.has(key.split(':')[1])) delete u.schedule[key];
    return { ok: true };
  },
  // An empty kind clears the box.
  saveSlot(s, u, { day, period, kind, course, building, lab }) {
    if (!DAYS.includes(day) || !u.periods.some(p => p.id === period)) fail('bad_input');
    const key = `${day}:${period}`;
    if (!kind) delete u.schedule[key];
    else {
      if (!KINDS[u.role].includes(kind)) fail('bad_input');
      u.schedule[key] = CLASSES.includes(kind) ? { kind, course: english(course, 80), building: text(building, 40, true), lab: text(lab, 40, true) } : { kind };
    }
    return { ok: true };
  },

  // An empty type makes it a working day again. What was written on it is kept, but is neither shown nor rung meanwhile.
  saveDay(s, u, { day, type }) {
    if (!DAYS.includes(day) || !['', ...DAY_TYPES[u.role]].includes(type)) fail('bad_input');
    u.days ||= {};
    if (type) u.days[day] = type; else delete u.days[day];
    return { ok: true };
  },

  createCourse(s, u, given, now) {
    need(u, 'ta');
    const c = { id: nid(s, 'c'), name: english(given.name, 80), ...details(given, { faculty: FACULTY, term: termOf(now) }), tas: [u.id], students: [], items: [], att: {}, scores: {}, log: { grades: [], attendance: [] }, confirmed: [], groupLink: cleanGroup(given.groupLink), contacts: {}, sheet: null, rev: 1, syncedRev: 0 };
    const contact = cleanWhatsapp(given.whatsapp);
    if (contact) c.contacts[u.id] = contact;
    s.courses.push(c);
    return { id: c.id };
  },
  joinCourse(s, u, { code }) {
    need(u, 'ta');
    const wanted = digits(code).trim().toUpperCase();
    const c = s.courses.find(x => joinCode(s, x) === wanted) || fail('bad_code');
    if (!c.tas.includes(u.id)) { c.tas.push(u.id); touch(c); }
    return { id: c.id };
  },
  saveCourse(s, u, given) {
    const c = mine(s, u, given.course);
    const next = { name: english(given.name, 80), ...details(given, c) }, groupLink = cleanGroup(given.groupLink), contact = cleanWhatsapp(given.whatsapp);
    if (Object.entries(next).some(([k, v]) => v !== (c[k] ?? ''))) touch(c);
    Object.assign(c, next, { groupLink });
    if (contact) c.contacts[u.id] = contact; else delete c.contacts[u.id];
    return { ok: true };
  },
  addStudents(s, u, { course, text: raw }) {
    const c = mine(s, u, course), { list, bad, foreign } = parseStudents(String(raw ?? '').slice(0, 60_000));
    if (!list.length) fail(foreign.length ? 'english' : 'no_students');
    let added = 0, changed = 0;
    for (const p of list) {
      const old = c.students.find(x => x.id === p.id);
      if (!old) { if (c.students.length >= MAX_STUDENTS) fail('too_many_students'); c.students.push(p); added++; }
      else if (old.name !== p.name) { old.name = p.name; changed++; }
    }
    dropRequests(c, r => c.students.some(p => p.id === r.id)); // on the list now
    if (added || changed) touch(c);
    return { added, changed, bad: bad.slice(0, 20), foreign: foreign.slice(0, 20) };
  },
  // A student who joined late asks for a place with the course's student code; one of its assistants decides.
  requestJoin(s, u, { code }, now) {
    need(u, 'student');
    const wanted = digits(code).trim().toUpperCase();
    const c = s.courses.find(x => studentCode(s, x) === wanted) || fail('bad_code');
    if (c.students.some(p => p.id === u.studentId)) return { id: c.id, listed: true };
    c.requests ||= [];
    const fresh = !c.requests.some(r => r.user === u.id);
    if (fresh) {
      if (c.requests.length >= MAX_REQUESTS) fail('too_many');
      c.requests.push({ user: u.id, id: u.studentId, name: u.name, at: now });
    }
    return { id: c.id, listed: false, fresh };
  },
  answerRequest(s, u, { course, student, accept }) {
    const c = mine(s, u, course);
    const asked = c.requests?.find(r => r.id === student) || fail('not_found');
    if (accept) {
      if (!c.students.some(p => p.id === asked.id)) {
        if (c.students.length >= MAX_STUDENTS) fail('too_many_students');
        c.students.push({ id: asked.id, name: asked.name });
        touch(c);
      }
      confirmStudent(s, c, asked.id);
    }
    dropRequests(c, r => r === asked);
    return { ok: true };
  },
  removeStudent(s, u, { course, student }) {
    const c = mine(s, u, course);
    enrolled(c, student);
    c.students = c.students.filter(x => x.id !== student);
    delete c.att[student];
    for (const scores of Object.values(c.scores)) delete scores[student];
    if (c.log) for (const kind of ['grades', 'attendance']) c.log[kind] = c.log[kind].filter(line => line[1] !== student);
    const a = accountOf(s, student);
    if (a) c.confirmed = c.confirmed.filter(id => id !== a.id);
    s.audit.push({ at: Date.now(), by: u.id, what: 'remove_student', course: c.id, student });
    touch(c);
    return { ok: true };
  },
  saveItem(s, u, { course, item, name, max }) {
    const c = mine(s, u, course), label = english(name, 40), top = maxScore(max);
    if (c.items.some(i => i.id !== item && i.name.toLowerCase() === label.toLowerCase())) fail('item_exists');
    if (item) {
      const found = c.items.find(i => i.id === item) || fail('not_found');
      if (top !== null && Object.values(c.scores[item] || {}).some(v => v > top)) fail('max_low');
      found.name = label; found.max = top;
    } else {
      if (c.items.length >= 40) fail('bad_input');
      c.items.push({ id: nid(s, 'i'), name: label, max: top });
    }
    touch(c);
    return { ok: true };
  },
  removeItem(s, u, { course, item }) {
    const c = mine(s, u, course);
    c.items.some(i => i.id === item) || fail('not_found');
    c.items = c.items.filter(i => i.id !== item);
    delete c.scores[item];
    // The minuses that were taken from it go with it.
    for (const box of Object.values(c.att).flatMap(Object.values)) if (box.from?.[item]) { box.minus -= box.from[item]; delete box.from[item]; }
    s.audit.push({ at: Date.now(), by: u.id, what: 'remove_item', course: c.id, item });
    touch(c);
    return { ok: true };
  },

  // via 'qr' means the student stood there with their own code, which also confirms their account.
  attend(s, u, { course, week, student, present = true, via }, now) {
    const c = mine(s, u, course), w = weekNo(week);
    enrolled(c, student);
    const box = cell(c, student, w);
    if (box.present !== !!present) {
      box.present = !!present;
      note(c, 'attendance', [now, student, w, 0, bonusBalance(c, student), present ? 'Attendance' : 'Attendance cancelled']);
    }
    if (via === 'qr') confirmStudent(s, c, student);
    touch(c);
    return { record: recordOf(c, student), status: statusOf(s, c, student) };
  },
  // A minus is taken from the bonus, the attendance or any grade item except the midterm. A negative amount takes it back.
  adjust(s, u, { course, week, student, kind, amount = 1, from = 'bonus', via }, now) {
    const c = mine(s, u, course), w = weekNo(week);
    enrolled(c, student);
    if (!['bonus', 'minus'].includes(kind) || !Number.isInteger(amount) || !amount || Math.abs(amount) > 20) fail('bad_input');
    const moving = before => Math.max(0, Math.min(100, before + amount)) - before;
    if (kind === 'bonus') {
      const box = cell(c, student, w), moved = moving(box.bonus);
      box.bonus += moved;
      if (moved) note(c, 'attendance', [now, student, w, moved, bonusBalance(c, student), `Bonus${moved < 0 ? ' taken back' : ''}`]);
    } else {
      const item = ['bonus', 'attendance'].includes(from) ? null : c.items.find(i => i.id === from) || fail('not_found');
      if (item && itemGroup(item.name) === 'mid') fail('minus_midterm');
      const had = item ? net(c, student, from) : less(totals(c.att[student]).attended, taken(c.att[student]).attendance);
      if (amount > 0 && from !== 'bonus' && had < amount) fail('minus_none'); // only what is there can be taken
      const box = cell(c, student, w), places = box.from ||= box.minus ? { bonus: box.minus } : {};
      const moved = moving(places[from] || 0), back = moved < 0 ? ' taken back' : '';
      places[from] = (places[from] || 0) + moved;
      if (!places[from]) delete places[from];
      box.minus += moved;
      if (moved && item) note(c, 'grades', [now, student, item.name, had, net(c, student, from), `Minus${back}`]);
      else if (moved) note(c, 'attendance', [now, student, w, from === 'bonus' ? -moved : 0, bonusBalance(c, student), from === 'bonus' ? `Minus${back}` : `Minus ${Math.abs(moved)} from attendance${back}`]);
    }
    if (via === 'qr') confirmStudent(s, c, student);
    touch(c);
    return { record: recordOf(c, student), status: statusOf(s, c, student) };
  },
  score(s, u, { course, item, student, score }, now) {
    const c = mine(s, u, course), found = c.items.find(i => i.id === item) || fail('not_found');
    enrolled(c, student);
    const v = toNumber(score);
    if (!Number.isFinite(v) || v > (found.max ?? 1000)) fail('bad_score');
    const before = net(c, student, item);
    (c.scores[item] ||= {})[student] = v;
    const after = net(c, student, item);
    if (before !== after) note(c, 'grades', [now, student, found.name, before, after]);
    touch(c);
    return { record: recordOf(c, student), status: statusOf(s, c, student) };
  },

  confirm(s, u, { course, student }) {
    const c = mine(s, u, course);
    for (const p of student === 'all' ? c.students : [enrolled(c, student)]) confirmStudent(s, c, p.id);
    return { ok: true };
  },
  // Frees a student ID that the wrong person registered, or one whose owner is locked out.
  unlink(s, u, { course, student }) {
    const c = mine(s, u, course);
    enrolled(c, student);
    const a = accountOf(s, student) || fail('not_found');
    c.confirmed = c.confirmed.filter(id => id !== a.id);
    // Someone another assistant has already confirmed keeps their account.
    if (s.courses.some(x => x.confirmed.includes(a.id) && !x.tas.includes(u.id))) return { kept: true };
    dropAccount(s, a.id);
    s.audit.push({ at: Date.now(), by: u.id, what: 'unlink', course: c.id, student });
    return { kept: false };
  },
};

const queries = {
  me(s, u, _, now) {
    return { id: u.id, role: u.role, state: u.state || '', name: u.name, email: u.email, studentId: u.studentId, staffId: u.staffId, notify: u.notify, lang: u.lang, figure: u.figure || '', quotes: !u.hide?.quotes, intro: !u.hide?.intro,
      term: termOfUser(s, u, now), periods: u.periods, schedule: u.schedule, days: u.days || {}, qr: u.role === 'student' && approved(u) ? qrToken(s, u.studentId) : undefined };
  },
  // New accounts that wait for the admin, oldest first, with what the courses' lists and the other accounts say about each ID.
  accounts(s, u) {
    need(u, 'admin');
    const lists = new Map(s.courses.flatMap(c => c.students.map(p => [p.id, p.name]))), waiting = s.users.filter(x => x.state === 'pending'), times = {};
    for (const x of waiting) { const key = `${x.role} ${numberOf(x)}`; times[key] = (times[key] || 0) + 1; }
    return waiting.map(x => {
      const listed = x.role === 'student' ? lists.get(x.studentId) : undefined;
      return { id: x.id, role: x.role, name: x.name, number: numberOf(x), email: x.email, at: x.at, clash: holderOf(s, x.role, numberOf(x)) ? 'used' : times[`${x.role} ${numberOf(x)}`] > 1 ? 'twice' : '', ...(listed ? { listed, same: sameName(x.name, listed) } : {}) };
    });
  },
  // The weeks of the assistants who teach a student, once an assistant of the course has confirmed the account.
  taSchedules(s, u, _, now) {
    need(u, 'student');
    const enrolledIn = s.courses.filter(c => c.students.some(p => p.id === u.studentId)), tas = new Map();
    for (const c of enrolledIn.filter(c => c.confirmed.includes(u.id))) {
      for (const ta of c.tas.map(id => person(s, id)).filter(Boolean)) {
        const days = ta.days || {}, open = Object.entries(ta.schedule).filter(([key]) => !days[key.split(':')[0]]);
        const row = tas.get(ta.id) || { id: ta.id, name: ta.name, courses: [], periods: ta.periods, days, term: termOfUser(s, ta, now), schedule: Object.fromEntries(open) };
        row.courses.push(c.name);
        tas.set(ta.id, row);
      }
    }
    return { tas: [...tas.values()], waiting: askedBy(s, u).length > 0 || enrolledIn.some(c => !c.confirmed.includes(u.id)) };
  },
  courses(s, u) {
    if (u.role === 'ta') return s.courses.filter(c => c.tas.includes(u.id)).map(c => ({ id: c.id, name: c.name, students: c.students.length, tas: c.tas.length, waiting: c.students.filter(p => statusOf(s, c, p.id) === 'waiting').length + (c.requests?.length || 0) }));
    const listed = s.courses.filter(c => c.students.some(p => p.id === u.studentId)).map(c => ({ id: c.id, name: c.name, tas: staffOf(s, c), confirmed: c.confirmed.includes(u.id) }));
    return [...listed, ...askedBy(s, u).map(c => ({ id: c.id, name: c.name, tas: staffOf(s, c), confirmed: false, requested: true }))];
  },
  course(s, u, { course }) {
    if (u.role === 'ta') {
      const c = mine(s, u, course);
      return {
        id: c.id, name: c.name, ...Object.fromEntries(DETAILS.map(k => [k, c[k] || ''])), code: joinCode(s, c), studentCode: studentCode(s, c), groupLink: c.groupLink, whatsapp: c.contacts[u.id] || '', sheet: c.sheet, synced: c.syncedRev === c.rev,
        requests: (c.requests || []).map(r => ({ id: r.id, name: r.name, email: person(s, r.user)?.email || '' })),
        tas: c.tas.map(id => ({ id, name: person(s, id)?.name || '', email: person(s, id)?.email || '', me: id === u.id })),
        students: [...c.students].sort(byId).map(p => { const status = statusOf(s, c, p.id); return { id: p.id, name: p.name, status, ...(status === 'waiting' ? { email: accountOf(s, p.id).email, registered: accountOf(s, p.id).name } : {}), ...recordOf(c, p.id) }; }),
        items: c.items,
      };
    }
    // A student sees their own line, and only once an assistant of this course has confirmed who they are.
    const c = courseOf(s, course);
    if (!c.students.some(p => p.id === u.studentId)) fail('forbidden');
    const confirmed = c.confirmed.includes(u.id);
    const base = { id: c.id, name: c.name, confirmed, groupLink: c.groupLink, tas: c.tas.map(id => ({ name: person(s, id)?.name || '', whatsapp: c.contacts[id] || '' })) };
    if (!confirmed) return base;
    const own = recordOf(c, u.studentId), off = taken(own.weeks);
    return { ...base, items: c.items.map(i => ({ id: i.id, name: i.name, max: i.max, score: net(c, u.studentId, i.id), minus: off.items[i.id] || 0 })), weeks: own.weeks, ...totals(own.weeks) };
  },
  // Everything the course workbook is made of, for its assistants only.
  gradebook(s, u, { course }) {
    const c = mine(s, u, course), { name, students, items, att, scores, log } = c;
    return { course: structuredClone({ name, ...Object.fromEntries(DETAILS.map(k => [k, c[k] || ''])), students, items, att, scores, log }), staff: staffOf(s, c) };
  },
  scan(s, u, { course, token }) {
    const c = mine(s, u, course), id = readQr(s, token), found = c.students.find(p => p.id === id);
    return { id, inCourse: !!found, name: found?.name || accountOf(s, id)?.name || '' };
  },
};

// All that an account may do while it is not approved, and all that the admin may do.
const WAITING = ['me', 'setPrefs'], ADMIN = ['me', 'setPrefs', 'accounts', 'decide'];
export function run(state, userId, name, args = {}, now = Date.now()) {
  const u = state.users.find(x => x.id === userId) || fail('auth');
  if (u.role === 'admin' && !ADMIN.includes(name)) fail('forbidden');
  if (!approved(u) && !WAITING.includes(name)) fail('pending');
  const fn = Object.hasOwn(actions, name) ? actions[name] : Object.hasOwn(queries, name) ? queries[name] : fail('bad_input');
  return fn(state, u, args && typeof args === 'object' ? args : {}, now);
}
export const isAction = name => Object.hasOwn(actions, name);

/* ---------- the shared sheet of a course ---------- */
// The same workbook the .xlsx file holds, as the Google script takes it.
export function sheetData(s, c) {
  const safe = v => typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? "'" + v : v; // text is never read as a formula
  const tabs = gradeBook(c, { staff: staffOf(s, c), weeks: OPEN_WEEKS }).map(({ repeat, head, skip, titles, ...tab }) => ({ ...tab, rows: tab.rows.map(row => row.map(x => x && { ...x, v: safe(x.v) })) }));
  return { course: c.id, rev: c.rev, title: `${c.name} - ${NAME}`, editors: c.tas.map(id => person(s, id)?.email).filter(Boolean), styles: STYLES, borders: BORDERS, tabs };
}

/* ---------- reminders for the timetable ---------- */
export function wallClock(now, zone = 'Africa/Cairo') {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(now)).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, day: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday), minutes: Number(p.hour) * 60 + Number(p.minute) };
}
export const minutesOf = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const LEAD = 10; // minutes before a period
// Today's filled boxes that have not rung yet, with the minutes left to each. Empty boxes never ring.
function* toRing(s, now) {
  const at = wallClock(now);
  for (const u of s.users) {
    if (!u.notify || !u.push?.length || u.days?.[at.day] || termOfUser(s, u, now).week === MIDTERM) continue;
    for (const p of u.periods) {
      const slot = u.schedule[`${at.day}:${p.id}`], left = minutesOf(p.from) - at.minutes, key = `${at.date}|${u.id}|${p.id}|${p.from}`;
      if (slot && left > -5 && !s.sent[key]) yield { user: u.id, slot, from: p.from, left, key };
    }
  }
}
// Marks what it returns as sent, so each period rings once.
export function dueReminders(s, now) {
  for (const [key, when] of Object.entries(s.sent)) if (now - when > 2 * 864e5) delete s.sent[key];
  const due = [...toRing(s, now)].filter(r => r.left <= LEAD);
  for (const r of due) s.sent[r.key] = now;
  return due.map(({ key, ...r }) => ({ ...r, left: Math.max(0, r.left) }));
}
// When the next of today's reminders has to go out, or null when none is left today.
export function nextReminder(s, now) {
  const waits = [...toRing(s, now)].map(r => Math.max(0, r.left - LEAD));
  return waits.length ? now - now % 60_000 + Math.min(...waits) * 60_000 : null;
}
