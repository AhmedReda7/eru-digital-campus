// Domain rules and permissions. The same file runs on the server and in the single-device preview.
import { WORDS, LANGS, knownLang, namesIn } from './i18n.js';
import { byId, itemGroup, recordOf, standing, totals, round } from './workbook.js';
export { totals };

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
// The site is for the assistants and the doctors for now. Nobody signs up as a student yet; what is ready for them stays here and in the tests, and opens with this one word.
export const STUDENTS = false;
export const KINDS = { ta: ['section', 'office', 'quality'], dr: ['lecture', 'office', 'quality'], student: ['lecture', 'section'] };
export const CLASSES = ['section', 'lecture']; // the kinds that have a course. Every kind may say where it is held
const NOTE = 90; // letters of what someone plans for a free period
// An assistant's whole day that holds nothing: a day off, or a day kept for research.
export const DAY_TYPES = { ta: ['off', 'research'], dr: ['off', 'research'], student: ['off'] };
const DEFAULT_PERIODS = [['09:00', '10:30'], ['10:30', '12:00'], ['12:00', '12:30'], ['12:30', '15:00']];
const MAX_STUDENTS = 1500; // a whole year of the faculty takes some courses together
const MAX_ITEMS = 40;
const MAX_INVITES = 20; // colleagues asked into one course who have not answered yet
export const MAX_PLACES = 6; // where one period of an assistant may be held at once; a student is in one place
const CODE_LIFE = 864e5, CODE_TRIES = 5; // a code for a new password works for a day
export const ASKED_LIFE = 7 * 864e5; // a request for one is forgotten after a week
export const KEPT_DAYS = 7, KEPT = KEPT_DAYS * 864e5; // a removed course can still be brought back this long
const LOG_LIMIT = 12_000; // the newest lines of each history are kept, here and in db/schema.sql: a term of a course with hundreds of students
const REFUSED = 30 * 864e5; // an account that was refused is forgotten after this
const MAX_TIMES = 150; // sections that are written with one course
const MAX_LINES = 1000; // lines and stories one person may keep
export const FACULTY = 'Faculty of Artificial Intelligence';
// How a person appears in the opening: one figure for a man and one for a woman. Only its owner is told.
export const FIGURE_OF = { male: 'man', female: 'hair' };
export const FIGURES = Object.values(FIGURE_OF);
// The doctors have a pair of their own.
export const figureOf = (kind, gender) => gender ? `${kind === 'dr' ? 'dr_' : ''}${FIGURE_OF[gender]}` : '';
export const LOOKS = ['moscow', 'cairo', 'badr']; // how the site can be dressed (see theme.js)
const DETAILS = ['courseCode', 'department', 'faculty']; // the course card of the sheet
const MAX_OUT = 100; // assistants who were taken out of one course

export const emptyState = secret => ({ v: 6, secret, seq: 0, users: [], courses: [], bin: [], logins: {}, failures: {}, resets: {}, sent: {}, audit: [] });
// The order things were made in, by the number in their id.
export const inOrder = (a, b) => (Number(a.id.slice(1)) || 0) - (Number(b.id.slice(1)) || 0);
const copy = x => JSON.parse(JSON.stringify(x));   // also of something that is being changed, where structuredClone refuses
const sign = (s, msg) => sha256(s.secret + '|' + msg + '|' + s.secret).slice(0, 16);
const nid = (s, p) => p + (++s.seq);

/* ---------- reading what people type ---------- */
// Arabic and Persian digits typed on a phone count as ordinary digits.
export const digits = v => String(v ?? '').replace(/[\u0660-\u0669\u06f0-\u06f9]/g, d => String(d.charCodeAt(0) & 15));
export const toNumber = v => { const t = digits(v).trim().replace(/[\u066b,]/g, '.'); return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN; };
const text = (v, max, optional) => { const t = String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max); if (!t && !optional) fail('empty'); return t; };
// Names are written in English whatever the language of the screen, so every list and sheet reads the same.
export const ENGLISH = /^[\p{Script=Latin}\d(][\p{Script=Latin}\d .,'()&+\-\/#:_]*$/u;
// Without the invisible direction marks and curly punctuation that phones and Excel put in.
export const plain = v => String(v ?? '').normalize('NFC').replace(/[\u00ad\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').replace(/[\u2018\u2019]/g, "'").replace(/[\u2013\u2014]/g, '-');
const english = (v, max, optional) => { const t = text(digits(plain(v)), max, optional); if (t && !ENGLISH.test(t)) fail('english'); return t; };
// The question of what to call an assistant, as it stands now. Whoever answered an earlier one is asked again.
export const CALL_ASKED = 2;
// How an assistant wants to be called: a title that is known, a word of their own, or nothing in front of the name. And whether the site says «حضرتك» to them.
function callOf({ title = '', word, sir } = {}) {
  if (title && title !== 'other' && !Object.hasOwn(WORDS, title)) fail('bad_input');
  const own = title === 'other' ? text(plain(word), 20) : '';
  if (own && !/^[\p{L}\p{M}][\p{L}\p{M} ./]*$/u.test(own)) fail('bad_title');
  return { title, ...(own ? { word: own } : {}), sir: sir === true, asked: CALL_ASKED };
}
// What someone is called, in Arabic letters: their first name alone, even if they wrote more.
const COMPOUND = /^(?:عبد|[أا]بو|[أا]م) ?\S+|^\S+ الدين(?= |$)|^\S+/;
// A title in front of a name is not part of it: the site says "Doctor" by itself.
const TITLE = /^(?:(?:dr|prof|eng|mr|mrs|ms)\b\.?\s*)+/i, AR_TITLE = /^\s*(?:(?:(?:ال)?[أا]ستاذ[هة]?\s+)?(?:ال)?دكتور[هة]?|(?:ال)?(?:باش)?مهندس[هة]?|(?:[أا]\s*[./]?\s*)?د|م)\s*[./]*\s+/;
function arabicName(v) {
  const name = text(plain(v).replace(/[\u0640\u064b-\u0652\u0670]/g, '').replace(AR_TITLE, ''), 60);
  if (!/^[\u0621-\u063a\u0641-\u064a\u0671-\u06d3 ]{2,}$/.test(name)) fail('arabic');
  return name.match(COMPOUND)[0].slice(0, 20);
}
// The name of an account, in English: two names for an assistant or a doctor, and the whole name on the card for a student, which is two or more.
function accountName(role, v) {
  const typed = english(v, 80), name = role === 'ta' ? typed.replace(TITLE, '') : typed, n = namesIn(name);
  if (role === 'ta' && n !== 2) fail('two_names');
  if (n < 2) fail('full_name');
  return name;
}
export const cleanId = v => { const id = digits(v).trim(); if (!/^(?=.*\d)[A-Za-z0-9-]{3,20}$/.test(id)) fail('bad_id'); return id; };
export function cleanEmail(v) {
  const email = String(v ?? '').trim().toLowerCase();
  if (email.length > 120 || !/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']{2,}$/.test(email)) fail('bad_email');
  return email;
}
// The code a course has at the university, such as CS307: in capital letters and without a space, however it was typed.
export const codeForm = v => digits(plain(v)).replace(/\s+/g, '').toUpperCase();
export function cleanCode(v) {
  const code = codeForm(v);
  if (!code) fail('empty');
  if (code.length > 20 || !/^[A-Z0-9][A-Z0-9._/-]*$/.test(code) || !/\d/.test(code) || bare(code).length < 3) fail('bad_course_code');
  return code;
}
// What is left of a code, or of a name, when two of them are compared: CS-307 is CS307.
const bare = code => String(code ?? '').toUpperCase().replace(/[^\p{L}\p{N}]+/gu, '');
function cleanGroup(v) {
  let link = String(v ?? '').trim();
  if (!link) return '';
  if (/^chat\.whatsapp\.com\//i.test(link)) link = 'https://' + link;
  if (link.length > 200 || !/^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9_-]+(\?[A-Za-z0-9=&_.%-]*)?$/.test(link)) fail('bad_group');
  return link;
}
// What is typed as a phone number, in the digits an international link takes; nothing if it is not one.
const phone = raw => {
  if (!/^\+?[\d ()-]{8,20}$/.test(raw)) return '';
  const n = raw.replace(/\D/g, '').replace(/^00/, '');
  return /^01\d{9}$/.test(n) ? '2' + n : n; // an Egyptian mobile typed the local way
};
// A WhatsApp username, or a phone number for those who have no username yet. Both open as wa.me/<value>.
export function cleanWhatsapp(v) {
  const raw = digits(v).trim().replace(/^https:\/\/wa\.me\//i, '').replace(/^@/, '').toLowerCase(), number = phone(raw);
  if (raw && !number && !/^(?=.*[a-z])[a-z0-9._]{3,35}$/.test(raw)) fail('bad_whatsapp');
  return number || raw;
}
// The same for Telegram: t.me/<username>, or t.me/+<number>.
export function cleanTelegram(v) {
  const raw = digits(plain(v)).trim().replace(/^(?:https?:\/\/)?(?:t|telegram)\.me\//i, '').replace(/^@/, ''), number = phone(raw);
  if (raw && !number && !/^[a-z]\w{3,31}$/i.test(raw)) fail('bad_telegram');
  return number ? '+' + number : raw;
}
// A Discord username: small letters, digits, dots and underscores, with no # and number after it any more.
export function cleanDiscord(v) {
  const name = digits(plain(v)).trim().replace(/^@/, '').toLowerCase();
  if (name && (!/^[a-z0-9._]{2,32}$/.test(name) || name.includes('..'))) fail('bad_discord');
  return name;
}
const address = code => v => { const email = plain(v).trim(); if (!email) return ''; try { return cleanEmail(email); } catch { return fail(code); } };
// The ways someone may give to be reached, every one optional: an assistant to their students, a student to their assistants.
const WAYS = { whatsapp: cleanWhatsapp, telegram: cleanTelegram, teams: address('bad_teams'), discord: cleanDiscord, mail: address('bad_mail') };
export const CONTACTS = Object.keys(WAYS);
// What was given of them, cleaned. What was not mentioned stays as it is.
const reach = given => Object.fromEntries(CONTACTS.filter(k => given[k] !== undefined).map(k => [k, WAYS[k](given[k])]));
// The ones that are filled in, for whoever may use them.
const contactsOf = u => Object.fromEntries(CONTACTS.filter(k => u?.[k]).map(k => [k, u[k]]));
// Where something is held. A place that says nothing is left out.
function readPlaces(places, most) {
  if (!Array.isArray(places) || places.length > most) fail('bad_input');
  return places.map(p => ({ building: text(p?.building, 40, true), lab: text(p?.lab, 40, true) })).filter(p => p.building || p.lab);
}
const HOUR = /^([01]\d|2[0-3]):[0-5]\d$/;
const hoursFit = (from, to) => HOUR.test(from) && HOUR.test(to) && from < to;
// One student per line, in either order: "900001 Ahmed Ali", "Ahmed Ali<tab>900001", "1, 900001, Ahmed".
export function parseStudents(raw) {
  const found = new Map(), bad = [], foreign = [];
  for (const line of String(raw ?? '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const parts = digits(plain(line)).split(/[\s,;|\u060c"]+/).filter(p => /[\p{L}\d]/u.test(p));
    const ids = parts.filter(p => /^(?=(.*\d){3})[A-Za-z0-9-]{3,20}$/.test(p)).sort((a, b) => b.length - a.length);
    const id = ids[0], name = parts.filter(p => p !== id && !/^\d+[.)-]?$/.test(p)).join(' ').slice(0, 80);
    if (!id || !name) bad.push(line.trim().slice(0, 60));
    else if (!ENGLISH.test(name)) foreign.push(line.trim().slice(0, 60));
    else found.set(id, name);
  }
  return { list: [...found].map(([id, name]) => ({ id, name })), bad, foreign };
}

/* ---------- accounts ---------- */
// Whoever teaches comes straight in, unless the admin wants to be asked first (`gate`). A student always waits for the admin, since what is recorded for an ID shows to whoever holds it.
// An account that waits is 'pending' until the admin approves it. It is then 'new' until its owner has read so, and has no state after that. A 'refused' one may sign up again.
export const approved = u => !u.state || u.state === 'new';
// An assistant whom the admin has stopped can do nothing, but the account, its ID and its courses are still theirs.
const settled = u => approved(u) || u.state === 'stopped';
// A doctor of the university is on the site as an assistant is, and may do all that an assistant may: `role` is the same, and `doctor` tells them apart.
// What is different: how they are spoken to, the lectures they give, and the attendance of those, which is theirs alone.
export const kindOf = u => u.doctor ? 'dr' : u.role;
export const calledBy = u => u.doctor ? `${u.title ? 'Prof. ' : ''}Dr. ${u.name}` : u.name;
// Some doctors are called by more than that: a professor, and whoever holds an office of the faculty. The admin chooses it.
// One of them is known from the name they sign up with. It is kept as a hash, because this file is public.
export const TITLES = ['prof', 'vice', 'dean'];
const KNOWN = { '2c62cff6eb7f903e': 'vice' };
const titleBy = (first, name) => KNOWN[sha256(`${first} ${soundOf(name.split(' ').at(-1))}`).slice(0, 16)];
// The number on the person's card: a student's own, or an assistant's. A doctor is not asked for one.
const numberOf = u => (u.role === 'ta' ? u.staffId : u.studentId) || '';
// Both together, to compare many accounts at once.
const cardOf = u => `${u.role} ${numberOf(u) || u.id}`;
const countOf = users => users.reduce((n, u) => n.set(cardOf(u), (n.get(cardOf(u)) || 0) + 1), new Map());
const holderOf = (s, role, number) => s.users.find(u => u.role === role && numberOf(u) === number && approved(u));
// Whoever a colleague wants to bring in: an assistant by their ID, and a doctor, who has none, by their email.
const colleague = (s, typed) => (String(typed ?? '').includes('@') ? s.users.find(u => u.doctor && u.email === cleanEmail(typed) && approved(u)) : holderOf(s, 'ta', cleanId(typed))) || fail('no_ta');
// An ID belongs to one account of its kind.
const unheld = (s, role, number, but) => { if (s.users.some(u => u.id !== but && u.role === role && numberOf(u) === number && settled(u))) fail(role === 'ta' ? 'staff_id_taken' : 'id_taken'); };
export const defaultPeriods = () => DEFAULT_PERIODS.map(([from, to], i) => ({ id: 'p' + (i + 1), from, to }));
export function signUp(s, { role: kind, gender, first, name, email, studentId, staffId, pass, lang, ...given }, now = Date.now()) {
  if (!Object.hasOwn(KINDS, kind)) fail('bad_input');
  const doctor = kind === 'dr', role = doctor ? 'ta' : kind;
  known(gender); first = arabicName(first); name = accountName(role, name);
  email = cleanEmail(email);
  const contacts = reach(given);
  const number = doctor ? '' : cleanId(role === 'ta' ? staffId : studentId), before = s.users.find(u => u.email === email);
  if (before && before.state !== 'refused') fail('email_taken');
  if (number) unheld(s, role, number);
  if (before) dropAccount(s, before.id);
  const waits = role !== 'ta' || !!s.gate || !!before;   // whoever was refused once is looked at again
  const title = doctor && titleBy(first, name);
  const u = { id: nid(s, 'u'), role, ...(doctor ? { doctor, ...(title ? { title } : {}) } : { [role === 'ta' ? 'staffId' : 'studentId']: number }), gender, first, name, email, ...contacts, pass, ...(waits ? { state: 'pending' } : {}), at: now, lang: knownLang(lang), notify: false, periods: defaultPeriods(), schedule: {}, push: [] };
  s.users.push(u);
  return u.id;
}
const known = gender => Object.hasOwn(FIGURE_OF, gender) ? gender : fail('gender');
// The one account nobody signs up for: it belongs to whoever knows the admin's password. It has no email here, so nothing can be reset or taken through it.
export function adminAccount(s) {
  if (!person(s, 'admin')) s.users.push({ id: 'admin', role: 'admin', name: 'Admin', email: '', lang: knownLang(), notify: false, periods: [], schedule: {}, push: [] });
  return 'admin';
}
// Takes an account away, with its sessions. A student's marks stay on the lists they are on, under their ID; a course goes only with its last assistant.
export function dropAccount(s, id) {
  delete s.resets[person(s, id)?.email];
  for (const c of s.courses) if ([...c.tas, ...c.invites.flatMap(x => [x.user, x.by]), ...(c.out || []), ...(c.left || []).map(x => x.user)].includes(id)) { without(c, id); forget(c, id); if (c.out) c.out = c.out.filter(x => x !== id); }
  s.courses = s.courses.filter(c => c.tas.length);
  s.bin = s.bin.filter(x => x.by !== id);
  s.users = s.users.filter(u => u.id !== id);
  for (const [k, v] of Object.entries(s.logins)) if (v.user === id) delete s.logins[k];
}
// A forgotten password. Nothing is mailed from here: its owner asks, the admin makes a code and hands it to them, and it works once.
// The caller answers the same whether or not the address has an account.
export function askReset(s, email, now = Date.now()) {
  const u = s.users.find(x => x.email === cleanEmail(email) && x.state !== 'refused');
  if (u) s.resets[u.email] ||= { at: now }; // one that is waiting, or its code, is left as it is
}
export const resetStale = (r, now) => now - r.at > ASKED_LIFE;
const codeSign = (s, email, code) => sign(s, `reset.${email}.${digits(code).trim()}`);
// Whether this is the code the admin gave. Each wrong one is counted.
export function codeFits(s, email, code, now = Date.now()) {
  const r = s.resets[email];
  if (!r?.hash || r.until < now || r.tries >= CODE_TRIES) return false;
  if (codeSign(s, email, code) === r.hash) return true;
  r.tries += 1;
  return false;
}
// One name is written in many ways: Mohamed and Mohammed, Youssef and Yousef, two names or the whole four.
const soundOf = name => String(name).normalize('NFD').toLowerCase().replace(/\([^)]*\)/g, ' ').split(/[^a-z]+/).filter(Boolean)
  .map(w => w.replace(/(.)h$/, '$1')).join('').replace(/[eiy]/g, 'a').replace(/o/g, 'u').replace(/q/g, 'k').replace(/j/g, 'g').replace(/(.)\1+/g, '$1');
export function sameName(a, b) {
  const [short, long] = [soundOf(a), soundOf(b)].sort((x, y) => x.length - y.length);
  return short.length > 5 && long.startsWith(short);
}

/* ---------- pictures ---------- */
// A person or a course may have one. The state keeps only its name, which nobody can guess; the picture itself lies beside the state (see server.js).
export function setPicture(s, userId, course, id) {
  const u = person(s, userId) || fail('auth');
  if (u.role === 'admin') fail('forbidden');
  if (!approved(u)) fail('pending');
  const at = course ? mine(s, u, course) : u;
  if (id) at.photo = id; else delete at.photo;
}
// The names of all that are in use. Whatever else lies there can go.
export const picturesOf = s => [...s.users, ...s.courses, ...s.bin.map(x => x.course)].map(x => x.photo).filter(Boolean);
// A person's picture is seen by themselves and by whoever meets them in a course: an assistant by the students and the other assistants, a student by the assistants alone.
// A course's is seen by everyone in it, and by whoever may still bring it back.
export function maySee(s, userId, id) {
  const u = person(s, userId), owner = s.users.find(x => x.photo === id);
  if (!u || !id || !approved(u) || u.role === 'admin') return false;
  if (owner === u) return true;
  const inside = s.courses.filter(c => u.role === 'ta' ? c.tas.includes(u.id) : lists(c, u));
  if (owner?.role === 'student') return u.role === 'ta' && approved(owner) && inside.some(c => lists(c, owner));
  if (owner) return inside.some(c => c.tas.includes(owner.id));
  return [...inside, ...s.courses.filter(c => c.left?.some(x => x.user === u.id)), ...s.bin.filter(x => x.by === u.id).map(x => x.course)].some(c => c.photo === id);
}

/* ---------- the timetable of a course ---------- */
// Every section of a course, whoever gives it. An assistant's own come out of their timetable by themselves: the ones that carry the course's name, on days that are not off.
// The rest are written with the course (`times`): for someone who has no account, for a colleague who wrote no timetable, or at hours that are none of their owner's periods.
const meets = (a, b) => a.day === b.day && a.from < b.to && b.from < a.to;
const calledAs = (slot, c) => slot.kind === 'section' && slot.course.toLowerCase() === c.name.toLowerCase();
const sectionsOf = (ta, c) => Object.entries(ta.schedule).flatMap(([key, slot]) => {
  const [day, period] = key.split(':'), p = ta.periods.find(x => x.id === period);
  return p && calledAs(slot, c) && !ta.days?.[day] ? [{ id: `${ta.id}:${key}`, ta: ta.id, day: Number(day), from: p.from, to: p.to, places: slot.places }] : [];
});
// Whether a section that is written with the course is this assistant's: by their account, or by their name when it was typed.
const isOf = (x, ta) => x.ta ? x.ta === ta.id : sameName(x.name, ta.name);
function timesOf(s, c) {
  const tas = teaching(s, c), own = tas.flatMap(ta => sectionsOf(ta, c)), by = id => tas.find(ta => ta.id === id);
  const written = (c.times || []).filter(x => (!x.ta || by(x.ta)) && !own.some(y => isOf(x, by(y.ta)) && meets(x, y)));
  return [...own, ...written].map(x => ({ ...x, name: x.ta ? by(x.ta).name : x.name, photo: by(x.ta)?.photo || '' }))
    .sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || a.from.localeCompare(b.from) || a.to.localeCompare(b.to) || a.name.localeCompare(b.name));
}
// What an assistant writes in their own timetable takes the place of what was written for them with the course at the same hours.
function ownFirst(s, u) {
  for (const c of s.courses) if (c.times?.length && c.tas.includes(u.id)) { const own = sectionsOf(u, c); c.times = c.times.filter(x => !own.some(y => isOf(x, u) && meets(x, y))); }
}
// One that `u` may change: any that is written with the course, and the ones out of their own timetable. A colleague's timetable is the colleague's.
function timeIn(s, u, c, id) {
  const x = timesOf(s, c).find(y => y.id === id) || fail('not_found');
  return changeable(x, u) ? x : fail('forbidden');
}
const inTimetable = x => x.id.includes(':');
const changeable = (x, u) => !inTimetable(x) || x.ta === u.id;
function dropFrom(u, c, x) {
  if (inTimetable(x)) delete u.schedule[x.id.slice(x.id.indexOf(':') + 1)];
  else c.times = c.times.filter(y => y.id !== x.id);
}
// A course that changes its name changes it in the timetables of everyone in it, which know it by its name alone.
function renameIn(s, c, name) {
  const of = u => s.courses.filter(x => u.role === 'ta' ? x.tas.includes(u.id) : lists(x, u)), old = c.name.toLowerCase();
  for (const u of s.users) {
    const all = of(u);
    if (!all.includes(c) || all.some(x => x !== c && x.name.toLowerCase() === old)) continue;   // two courses of one name: nobody can say which is meant
    for (const slot of Object.values(u.schedule)) if (slot.course?.toLowerCase() === old) slot.course = name;
  }
}

/* ---------- courses ---------- */
// The ID is the one thing that ties a student's account to the lists: what is recorded for it shows to whoever holds it.
const accountOf = (s, studentId) => holderOf(s, 'student', studentId);
const lists = (c, u) => c.students.some(p => p.id === u.studentId);
const person = (s, id) => s.users.find(u => u.id === id);
const courseOf = (s, id) => s.courses.find(c => c.id === id) || fail('not_found');
const need = (u, role) => { if (u.role !== role) fail('forbidden'); };
// An assistant reaches only the courses they made or were invited to.
const mine = (s, u, id) => { const c = courseOf(s, id); if (u.role !== 'ta' || !c.tas.includes(u.id)) fail('forbidden'); return c; };
const enrolled = (c, studentId) => c.students.find(x => x.id === studentId) || fail('not_in_course');
// Wherever people are listed the doctor stands first, however late they came. `c.tas` itself keeps the order in which they came in: whoever made the course is its first.
const doctorsFirst = list => [...list].sort((a, b) => !!b.doctor - !!a.doctor);
const peopleOf = (s, c) => doctorsFirst(c.tas.map(id => person(s, id)).filter(Boolean));
const staffOf = (s, c) => peopleOf(s, c).map(calledBy);
// The assistants of a course by name, and how many doctors are in it.
const teamOf = (s, c) => { const all = peopleOf(s, c), tas = all.filter(u => !u.doctor); return { tas: tas.length, doctors: all.length - tas.length, names: tas.map(u => u.name) }; };
// The ones its students see.
const teaching = (s, c) => peopleOf(s, c).filter(approved);
const itemIn = (c, id) => c.items.find(i => i.id === id) || fail('not_found');
const details = (given, old) => Object.fromEntries(['department', 'faculty'].map(k => [k, english(given[k] ?? old[k], 80, true)]));
// A course is known by its code, so no two have one. Two of one name may be one course, and may not be.
const byCode = (s, code) => s.courses.find(c => c.courseCode && bare(c.courseCode) === bare(code));
const byName = (s, name) => s.courses.find(c => c.courseCode && bare(c.name) === bare(name));
// Two codes lead into a course: its own, which whoever teaches it knows, and one that nobody can guess, in the link that a colleague sends.
const courseBy = (s, typed) => { const code = digits(typed).trim().toUpperCase(); return s.courses.find(c => joinCode(s, c) === code) || byCode(s, code); };
// The same code with a number after it, for a course that comes back and finds its own taken.
function freeCode(s, code) { for (let n = 2; ; n++) { const next = `${code.slice(0, 16)}-${n}`; if (!byCode(s, next)) return next; } }
// An assistant who goes, with the colleagues they asked in and the sections that were written for them.
function without(c, id) {
  c.tas = c.tas.filter(x => x !== id);
  c.invites = c.invites.filter(x => x.user !== id && x.by !== id);
  if (c.times) c.times = c.times.filter(x => x.ta !== id);
}
// Whoever deletes a course from their own list may have done so by mistake. So their place in it and the sections they wrote are kept for a week.
const forget = (c, id) => { if (c.left) { c.left = c.left.filter(x => x.user !== id); if (!c.left.length) delete c.left; } };
function leave(c, id, now) {
  const kept = { user: id, at: now, place: c.tas.indexOf(id), times: (c.times || []).filter(x => x.ta === id) };
  without(c, id); forget(c, id);
  c.left = [...(c.left || []), kept];
}
const leftBy = (c, u, now) => c.left?.find(x => x.user === u.id && now - x.at < KEPT);
// The two histories the sheet keeps beside the marks: who was given what, and when.
function note(c, kind, line) {
  const log = c.log ||= { grades: [], attendance: [] };
  log[kind].push(line);
  if (log[kind].length > LOG_LIMIT) log[kind].splice(0, log[kind].length - LOG_LIMIT);
}
const stands = (c, studentId) => standing(recordOf(c, studentId));
const bonusLeft = (c, studentId) => stands(c, studentId).left;
const net = (c, studentId, item) => stands(c, studentId).mark(item); // a mark as it counts
// Bonus put on a mark: `n` of it from now on, none when it is 0.
function putGift(c, studentId, item, n) {
  const own = c.gifts[studentId] ||= {};
  if (n > 0) own[item] = round(n); else delete own[item];
  if (!Object.keys(own).length) delete c.gifts[studentId];
}
// After a mark, a minus or a maximum has changed: bonus that no longer fits under the maximum goes back to the student. Returns how much.
function fit(c, studentId, item, now) {
  const { max, name } = itemIn(c, item), gift = c.gifts[studentId]?.[item], v = c.scores[item]?.[studentId], minus = stands(c, studentId).off.items[item] || 0;
  if (!gift) return 0;
  const over = v === undefined ? gift : max === null ? 0 : Math.min(gift, Math.max(0, round(v + gift - minus - max)));
  if (!over) return 0;
  putGift(c, studentId, item, gift - over);
  note(c, 'attendance', [now, studentId, '', over, bonusLeft(c, studentId), `Bonus back from ${name}`]);
  return over;
}
// The name of an item, which no other item of the course has, and a new one.
const itemLabel = (c, name, item) => { const label = english(name, 40); return c.items.some(i => i.id !== item && i.name.toLowerCase() === label.toLowerCase()) ? fail('item_exists') : label; };
function newItem(s, c, name, max) {
  if (c.items.length >= MAX_ITEMS) fail('bad_input');
  const item = { id: nid(s, 'i'), name: itemLabel(c, name), max: maxScore(max) };
  c.items.push(item);
  if (c.best && itemGroup(item.name) === 'quiz') c.best.items.push(item.id);   // one more to choose the best from
  return item.id;
}
// A mark as typed, checked against what the item is out of.
const readMark = (c, item, typed) => { const v = toNumber(typed); return v <= (itemIn(c, item).max ?? 1000) ? v : fail('bad_score'); };
// The assistants read in the history what a doctor has changed of theirs.
const signed = (u, words) => u.doctor ? `${words} by ${calledBy(u)}` : words;
// Writes one mark, or takes it away when it is null. Returns the bonus that went back.
function setMark(u, c, studentId, item, v, now) {
  const before = net(c, studentId, item), marks = c.scores[item] ||= {};
  if (v === null) delete marks[studentId]; else marks[studentId] = v;
  const back = fit(c, studentId, item, now), after = net(c, studentId, item);
  if (before !== after) note(c, 'grades', [now, studentId, itemIn(c, item).name, before, after, ...(u.doctor ? [signed(u, before === null ? 'Added' : after === null ? 'Removed' : 'Updated')] : [])]);
  return back;
}
export const joinCode = (s, c) => sign(s, `ta.${c.id}`).slice(0, 7).toUpperCase();
// The code on a student's card: their ID and the code of the course, signed for that one course. Nobody can make one, and it says nothing else about them.
// The signature goes by the course itself, so a card that is printed stays good when the course's code is corrected.
export const courseToken = (s, c, studentId) => `ERU.${studentId}.${sign(s, `qr.${studentId}.${c.id}`)}.${c.courseCode || ''}`;
// The one in a student's own account, which goes for all of their courses.
export const qrToken = (s, studentId) => `ERU.${studentId}.${sign(s, 'qr.' + studentId)}`;
// Whose code it is, or that it belongs to another course, by the code that is written in it.
function readQr(s, c, token) {
  const [p, id, sig, ...code] = String(token ?? '').trim().split('.');
  if (p !== 'ERU' || !id) fail('bad_qr');
  if (sig === sign(s, code.length ? `qr.${id}.${c.id}` : 'qr.' + id)) return { id };
  const other = code.length && byCode(s, code.join('.'));
  return other && sig === sign(s, `qr.${id}.${other.id}`) ? { other: other.courseCode } : fail('bad_qr');
}
// All that a course holds of one student, for whoever teaches it. Who came to the lectures is the doctor's own list, and the assistants are not shown it.
const recordFor = (u, c, studentId) => ({ ...recordOf(c, studentId), ...(u.doctor ? { lectures: c.lec?.[studentId] || {} } : {}) });
const told = (u, c, studentId) => ({ record: copy(recordFor(u, c, studentId)) }); // what every entry answers with
const weekNo = w => OPEN_WEEKS.includes(w) ? w : fail(w === MIDTERM ? 'midterm_week' : 'bad_input');
const cell = (c, studentId, w) => ((c.att[studentId] ||= {})[w] ||= { present: false, bonus: 0, minus: 0 });
function maxScore(v) {
  if (String(v ?? '').trim() === '') return null;
  const n = toNumber(v);
  return n > 0 && n <= 1000 ? n : fail('bad_max');
}

// Weeks counted since 1970. Each starts on a Friday, the eve of the timetable's Saturday, so on a Friday the coming week already shows.
const weekIndex = now => Math.floor((Date.parse(wallClock(now).date) / 864e5 - 1) / 7);
const teachersOf = (s, u) => s.courses.filter(c => lists(c, u)).flatMap(c => c.tas.map(id => person(s, id))).filter(Boolean);
// The week of the term, from 1 to 12, or 0 when nobody has said. A student goes by the assistants who teach them.
const weekBy = (u, now) => { const n = u?.firstWeek ? weekIndex(now) - u.firstWeek + 1 : 0; return n <= WEEKS ? Math.max(0, n) : 0; };
function termOfUser(s, u, now) {
  const taught = u.role === 'student' ? teachersOf(s, u).map(x => weekBy(x, now)).find(Boolean) : 0;
  // A doctor who has not said it goes by their assistants, and may still say otherwise.
  const near = u.doctor ? s.courses.filter(c => c.tas.includes(u.id)).flatMap(c => c.tas).map(id => weekBy(person(s, id), now)).find(Boolean) : 0;
  return { week: taught || weekBy(u, now) || near || 0, fixed: !!taught };
}
// The same for everyone at once: a function that tells the week of an account.
function weeksOf(s, now) {
  const by = new Map(s.users.map(u => [u.id, u])), taught = new Map(), near = new Map();
  for (const c of s.courses) {
    const week = c.tas.map(id => weekBy(by.get(id), now)).find(Boolean); if (!week) continue;
    for (const p of c.students) if (!taught.has(p.id)) taught.set(p.id, week);
    for (const id of c.tas) if (!near.has(id)) near.set(id, week);
  }
  return u => (u.role === 'student' && taught.get(u.studentId)) || weekBy(u, now) || (u.doctor && near.get(u.id)) || 0;
}

const actions = {
  // The admin's answer to new accounts. Of two that ask with one ID, one is wrong, so they are never approved together.
  // This is the one check of who a student is: from here on they see what is recorded for their ID, and classmates know each other's names and IDs.
  decide(s, u, { ids, approve }, now) {
    need(u, 'admin');
    if (!Array.isArray(ids) || typeof approve !== 'boolean') fail('bad_input');
    const asked = new Set(ids), chosen = s.users.filter(x => x.state === 'pending' && asked.has(x.id));
    const taken = new Set(s.users.filter(settled).map(cardOf)), times = countOf(chosen);
    const left = approve ? chosen.filter(x => taken.has(cardOf(x)) || times.get(cardOf(x)) > 1).map(x => x.id) : [], out = new Set(left);
    for (const x of chosen.filter(y => !out.has(y.id))) {
      x.state = approve ? 'new' : 'refused'; x.at = now;
      s.audit.push({ at: now, by: u.id, what: approve ? 'approve' : 'refuse', user: x.id });
    }
    return { left };
  },
  // Whether assistants and doctors wait for the admin before they come in. Those who are waiting already still need their answer.
  setGate(s, u, { on }, now) {
    need(u, 'admin');
    if (typeof on !== 'boolean') fail('bad_input');
    s.gate = on;
    s.audit.push({ at: now, by: u.id, what: on ? 'gate_on' : 'gate_off' });
    return { ok: true };
  },
  // Closes the account of an assistant who was let in, or opens it again. Nothing of theirs is deleted.
  setStopped(s, u, { user, stop }, now) {
    need(u, 'admin');
    const x = person(s, user);
    if (x?.role !== 'ta' || !settled(x)) fail('not_found');
    if (typeof stop !== 'boolean') fail('bad_input');
    if (stop === approved(x)) {
      if (stop) x.state = 'stopped'; else delete x.state;
      s.audit.push({ at: now, by: u.id, what: stop ? 'stop' : 'open', user: x.id });
    }
    return { ok: true };
  },
  // Deletes the account of an assistant for good. It has to be stopped first, so one tap on the wrong name deletes nobody.
  deleteTa(s, u, { user }, now) {
    need(u, 'admin');
    const x = person(s, user);
    if (x?.role !== 'ta' || x.state !== 'stopped') fail('not_found');
    dropAccount(s, x.id);
    s.audit.push({ at: now, by: u.id, what: 'delete', user: x.id });
    return { ok: true };
  },
  // What a doctor is called beside their name. Nothing makes them a doctor and no more.
  setTitle(s, u, { user, title }, now) {
    need(u, 'admin');
    const x = person(s, user);
    if (!x?.doctor || !settled(x)) fail('not_found');
    if (title !== '' && !TITLES.includes(title)) fail('bad_input');
    if (title) x.title = title; else delete x.title;
    s.audit.push({ at: now, by: u.id, what: 'title', user: x.id });
    return { ok: true };
  },
  // A code for someone who forgot their password. It is shown once, to the admin, who sends it to the owner of the account.
  giveCode(s, u, { user }, now) {
    need(u, 'admin');
    const x = person(s, user), asked = x && s.resets[x.email] || fail('not_found');
    const code = String(globalThis.crypto.getRandomValues(new Uint32Array(1))[0] % 1e6).padStart(6, '0');
    Object.assign(asked, { hash: codeSign(s, x.email, code), until: now + CODE_LIFE, tries: 0 });
    s.audit.push({ at: now, by: u.id, what: 'reset_code', user: x.id });
    return { code };
  },
  dropReset(s, u, { user }) {
    need(u, 'admin');
    delete s.resets[person(s, user)?.email];
    return { ok: true };
  },
  // The owner of a new account has read that it was approved.
  begin(s, u) { delete u.state; return { ok: true }; },

  // Said once: the weeks that follow are counted from it.
  saveWeek(s, u, { week }, now) {
    if (!Number.isInteger(week) || week < 1 || week > WEEKS) fail('bad_input');
    u.firstWeek = weekIndex(now) - week + 1;
    return { ok: true };
  },
  setPrefs(s, u, { notify, lang, gender, first, call, name, staffId, look, quotes, intro, ...given }, now) {
    // The admin approves a name with its ID, so it changes only after that, and what it was is written down.
    if (name !== undefined) {
      if (!approved(u) || u.role === 'admin') fail('forbidden');
      const next = accountName(u.role, name);
      if (next !== u.name) { s.audit.push({ at: now, by: u.id, what: 'rename', was: u.name }); u.name = next; }
    }
    // An assistant's ID too. A student's never changes here: it is what brings their grades to them.
    if (staffId !== undefined) {
      if (!approved(u) || u.role !== 'ta' || u.doctor) fail('forbidden');
      const next = cleanId(staffId);
      unheld(s, 'ta', next, u.id);
      if (next !== u.staffId) { s.audit.push({ at: now, by: u.id, what: 'new_id', was: u.staffId }); u.staffId = next; }
    }
    Object.assign(u, reach(given));
    // How they are spoken to.
    if (first !== undefined) u.first = arabicName(first);
    if (gender !== undefined) u.gender = known(gender);
    if (call !== undefined) { if (u.role !== 'ta' || u.doctor) fail('forbidden'); u.call = callOf(call); }
    if (LOOKS.includes(look)) u.look = look;
    // The quotations and the opening are on until someone turns them off.
    for (const [key, v] of Object.entries({ quotes, intro })) if (typeof v === 'boolean') { u.hide ||= {}; if (v) delete u.hide[key]; else u.hide[key] = true; }
    if (typeof notify === 'boolean') u.notify = notify;
    if (LANGS.some(l => l[0] === lang)) u.lang = lang;
    return { ok: true };
  },
  // A line or a story to read again: its number alone. The newest stands first.
  keepLine(s, u, { id, keep }) {
    const line = String(id ?? '');
    if (!/^m?\d{1,5}$/.test(line) || typeof keep !== 'boolean') fail('bad_input');
    const rest = (u.kept || []).filter(x => x !== line);
    u.kept = keep ? [line, ...rest].slice(0, MAX_LINES) : rest;
    return { ok: true };
  },
  savePeriods(s, u, { periods }) {
    if (!Array.isArray(periods) || !periods.length || periods.length > 10) fail('bad_input');
    const used = new Set();
    const next = periods.map(p => {
      if (!hoursFit(p?.from, p?.to)) fail('bad_time');
      const id = u.periods.some(x => x.id === p.id) && !used.has(p.id) ? p.id : nid(s, 'p');
      used.add(id);
      return { id, from: p.from, to: p.to };
    }).sort((a, b) => a.from.localeCompare(b.from));
    if (next.some((p, i) => i && p.from < next[i - 1].to)) fail('overlap');
    u.periods = next;
    for (const key of Object.keys(u.schedule)) if (!used.has(key.split(':')[1])) delete u.schedule[key];
    ownFirst(s, u);
    return { ok: true };
  },
  // An empty kind clears the box. A free one may keep a word about what its owner will do with the time: an assistant's students read it, and nobody reads a student's.
  saveSlot(s, u, { day, period, kind, course, places = [], note }) {
    if (!DAYS.includes(day) || !u.periods.some(p => p.id === period)) fail('bad_input');
    const key = `${day}:${period}`, plan = text(note, NOTE, true);
    if (!kind && !plan) delete u.schedule[key];
    else if (!kind) u.schedule[key] = { kind: 'free', note: plan };
    else {
      if (!KINDS[kindOf(u)].includes(kind)) fail('bad_input');
      const held = CLASSES.includes(kind), at = readPlaces(places, held && u.role === 'ta' ? MAX_PLACES : 1);
      u.schedule[key] = { kind, ...(held ? { course: english(course, 80) } : {}), places: at };
      ownFirst(s, u);
    }
    return { ok: true };
  },

  // An empty type makes it a working day again. What was written on it is kept, but is neither shown nor rung meanwhile.
  saveDay(s, u, { day, type }) {
    if (!DAYS.includes(day) || !['', ...DAY_TYPES[kindOf(u)]].includes(type)) fail('bad_input');
    u.days ||= {};
    if (type) u.days[day] = type; else delete u.days[day];
    return { ok: true };
  },

  // Every day is off: those that have something written on them are working days again, or all of them when nothing is written anywhere.
  openDays(s, u) {
    const days = u.days || {}, written = Object.keys(days).filter(d => Object.entries(u.schedule).some(([key, slot]) => key.startsWith(`${d}:`) && slot.kind !== 'free'));
    for (const d of written.length ? written : Object.keys(days)) delete days[d];
    return { ok: true };
  },

  // `apart`: they were shown the course that has this name already, and said that theirs is another one.
  createCourse(s, u, given) {
    need(u, 'ta');
    const name = english(given.name, 80), courseCode = cleanCode(given.courseCode);
    if (byCode(s, courseCode)) fail('code_used');
    if (byName(s, name) && given.apart !== true) fail('name_used');
    const c = { id: nid(s, 'c'), name, courseCode, ...details(given, { faculty: FACULTY }), tas: [u.id], invites: [], students: [], items: [], att: {}, lec: {}, scores: {}, gifts: {}, log: { grades: [], attendance: [] }, groupLink: cleanGroup(given.groupLink) };
    Object.assign(u, reach(given)); // the same for all of an assistant's courses
    s.courses.push(c);
    return { id: c.id };
  },
  // Whoever has the code of a course, or its link, is in it from then on, with the same students and the same marks. `fresh`: they were not in it before.
  joinCourse(s, u, { code }) {
    need(u, 'ta');
    const c = courseBy(s, code) || fail('bad_code'), fresh = !c.tas.includes(u.id);
    if (c.out?.includes(u.id)) fail('taken_out');
    c.invites = c.invites.filter(x => x.user !== u.id);
    if (fresh) c.tas.push(u.id);
    forget(c, u.id);
    return { id: c.id, name: c.name, fresh };
  },
  // A doctor of the course takes out anyone in it. An assistant takes out assistants only, and only from a course that they made: never a doctor. No code and no link lets them in again: only being asked in does.
  dropTa(s, u, { course, user }, now) {
    const c = mine(s, u, course);
    if (!u.doctor && c.tas[0] !== u.id) fail('not_owner');
    if (user === u.id || !c.tas.includes(user)) fail('not_found');
    if (!u.doctor && person(s, user).doctor) fail('doctor_stays');
    without(c, user);
    c.out = [...(c.out || []), user].slice(-MAX_OUT);
    s.audit.push({ at: now, by: u.id, what: 'drop_ta', course: c.id, user });
    return { ok: true };
  },
  // The other way in: a colleague is asked by their ID, or by their email if they are a doctor. Nothing opens until they say yes.
  inviteTa(s, u, { course, number }, now) {
    const c = mine(s, u, course), other = colleague(s, number);
    if (c.tas.includes(other.id)) fail('already_ta');
    const fresh = !c.invites.some(x => x.user === other.id);
    if (fresh) {
      if (c.invites.length >= MAX_INVITES) fail('too_many');
      c.invites.push({ user: other.id, by: u.id, at: now });
    }
    return { user: other.id, name: calledBy(other), doctor: !!other.doctor, fresh };
  },
  cancelInvite(s, u, { course, user }) {
    const c = mine(s, u, course);
    c.invites = c.invites.filter(x => x.user !== user);
    return { ok: true };
  },
  answerInvite(s, u, { course, accept }) {
    need(u, 'ta');
    const c = s.courses.find(x => x.id === course && x.invites.some(i => i.user === u.id)) || fail('not_found');
    c.invites = c.invites.filter(x => x.user !== u.id);
    if (accept) { c.tas.push(u.id); forget(c, u.id); if (c.out) c.out = c.out.filter(id => id !== u.id); }
    return { id: c.id };
  },
  saveCourse(s, u, given) {
    const c = mine(s, u, given.course);
    const courseCode = cleanCode(given.courseCode ?? c.courseCode), other = byCode(s, courseCode);
    if (other && other !== c) fail('code_used');
    const next = { name: english(given.name, 80), courseCode, ...details(given, c) }, groupLink = cleanGroup(given.groupLink ?? c.groupLink);
    Object.assign(u, reach(given));
    if (next.name !== c.name) renameIn(s, c, next.name);
    Object.assign(c, next, { groupLink });
    return { ok: true };
  },
  // One section: whose it is, when and where. `ta` is an assistant of the course, or else `name` is someone who is not on the site. `id` is the one it takes the place of.
  // An assistant's own goes into their timetable when it is one of their periods, and comes back from there, so it is written once. `mine` says that it did.
  saveTime(s, u, { course, id, ta, name, day, from, to, places = [] }) {
    const c = mine(s, u, course), old = id ? timeIn(s, u, c, id) : null, rest = timesOf(s, c).filter(x => x.id !== old?.id);
    if (!DAYS.includes(day) || (ta && (!c.tas.includes(ta) || person(s, ta).doctor))) fail('bad_input');   // a doctor gives lectures, not sections
    if (!hoursFit(from, to)) fail('bad_time');
    const next = { ...(ta ? { ta } : { name: english(name, 80) }), day, from, to, places: readPlaces(places, MAX_PLACES) }, own = ta === u.id;
    if (rest.some(x => meets(x, next) && (ta ? isOf(x, person(s, ta)) : sameName(x.name, next.name) || x.name === next.name))) fail('time_twice'); // nobody is in two sections at once
    const key = p => `${day}:${p.id}`, filled = p => held(u.schedule[key(p)]) && `${u.id}:${key(p)}` !== old?.id;
    if (own && (u.days?.[day] || u.periods.some(p => meets({ day, ...p }, next) && filled(p)))) fail('time_busy'); // nor in a section and at something else
    if (old) dropFrom(u, c, old);
    const period = own && u.periods.find(p => p.from === from && p.to === to);
    if (period) { u.schedule[key(period)] = { kind: 'section', course: c.name, places: next.places }; return { mine: true }; }
    if ((c.times ||= []).length >= MAX_TIMES) fail('times_full');
    c.times.push({ id: nid(s, 't'), ...next });
    return { mine: false };
  },
  dropTime(s, u, { course, id }) {
    const c = mine(s, u, course);
    dropFrom(u, c, timeIn(s, u, c, id));
    return { ok: true };
  },

  // Only whoever made the course, or has it since they left, removes it for everyone. It is kept for a week, for them to bring back.
  dropCourse(s, u, { course }, now) {
    const c = mine(s, u, course);
    if (c.tas.length > 1) { leave(c, u.id, now); return { left: true }; }   // nobody deletes it for the others, not even whoever made it
    s.courses = s.courses.filter(x => x !== c);
    c.invites = [];
    s.bin.push({ at: now, by: u.id, course: c });
    s.audit.push({ at: now, by: u.id, what: 'drop_course', course: c.id });
    return { ok: true };
  },
  restoreCourse(s, u, { course }, now) {
    const open = s.courses.find(x => x.id === course), back = open && !open.tas.includes(u.id) && leftBy(open, u, now);
    if (back) {   // the others had it all the while
      open.tas.splice(back.place, 0, u.id);
      if (back.times.length) open.times = [...(open.times || []), ...back.times];
      forget(open, u.id);
      return { id: open.id };
    }
    const kept = binOf(s, u, now).find(x => x.course.id === course) || fail('not_found'), c = kept.course;
    s.bin = s.bin.filter(x => x !== kept);
    c.tas = c.tas.filter(id => person(s, id));
    if (byCode(s, c.courseCode)) c.courseCode = freeCode(s, c.courseCode);   // its code went to another course meanwhile
    s.courses = [...s.courses, c].sort(inOrder);
    return { id: c.id };
  },
  leaveCourse(s, u, { course }, now) {
    const c = mine(s, u, course);
    if (c.tas.length < 2) fail('last_ta');
    leave(c, u.id, now);
    return { ok: true };
  },
  addStudents(s, u, { course, text: raw }) {
    const c = mine(s, u, course), { list, bad, foreign } = parseStudents(String(raw ?? '').slice(0, 200_000)), on = new Map(c.students.map(p => [p.id, p]));
    if (!list.length) fail(foreign.length ? 'english' : 'no_students');
    let added = 0, changed = 0;
    for (const p of list) {
      const old = on.get(p.id);
      if (!old) { if (on.size >= MAX_STUDENTS) fail('too_many_students'); on.set(p.id, p); c.students.push(p); added++; }
      else if (old.name !== p.name) { old.name = p.name; changed++; }
    }
    return { added, changed, bad: bad.slice(0, 20), foreign: foreign.slice(0, 20) };
  },
  removeStudent(s, u, { course, student }) {
    const c = mine(s, u, course);
    enrolled(c, student);
    c.students = c.students.filter(x => x.id !== student);
    delete c.att[student]; delete c.lec?.[student]; delete c.gifts[student];
    for (const scores of Object.values(c.scores)) delete scores[student];
    if (c.log) for (const kind of ['grades', 'attendance']) c.log[kind] = c.log[kind].filter(line => line[1] !== student);
    s.audit.push({ at: Date.now(), by: u.id, what: 'remove_student', course: c.id, student });
    return { ok: true };
  },
  saveItem(s, u, { course, item, name, max }, now) {
    const c = mine(s, u, course);
    if (!item) { newItem(s, c, name, max); return { ok: true }; }
    const label = itemLabel(c, name, item), top = maxScore(max), found = itemIn(c, item);
    if (top !== null && Object.values(c.scores[item] || {}).some(v => v > top)) fail('max_low');
    found.name = label; found.max = top;
    for (const id of Object.keys(c.gifts)) fit(c, id, item, now);
    return { ok: true };
  },
  removeItem(s, u, { course, item }, now) {
    const c = mine(s, u, course);
    itemIn(c, item);
    delete c.scores[item];
    for (const id of Object.keys(c.gifts)) fit(c, id, item, now); // the bonus that was put on it is the student's again
    c.items = c.items.filter(i => i.id !== item);
    if (c.best) { c.best.items = c.best.items.filter(id => id !== item); if (c.best.items.length <= c.best.n) delete c.best; }
    // The minuses that were taken from it go with it.
    for (const box of Object.values(c.att).flatMap(Object.values)) if (box.from?.[item]) { box.minus -= box.from[item]; delete box.from[item]; }
    s.audit.push({ at: now, by: u.id, what: 'remove_item', course: c.id, item });
    return { ok: true };
  },

  // How many of the quizzes count: the best `n` of `items` for each student, or all of them when it is 0. Every mark stays as it was recorded.
  saveBest(s, u, { course, n, items = [] }, now) {
    const c = mine(s, u, course);
    if (!Number.isInteger(n) || n < 0 || !Array.isArray(items)) fail('bad_input');
    if (!n) delete c.best;
    else {
      const on = [...new Set(items.map(id => itemIn(c, id).id))];
      if (on.length < 2 || n >= on.length) fail('bad_input');
      c.best = { n, items: c.items.map(i => i.id).filter(id => on.includes(id)) };
    }
    s.audit.push({ at: now, by: u.id, what: 'quizzes_counted', course: c.id, n });
    return { ok: true };
  },

  // There are two lists of who came: to the sections, which the assistants keep, and to the lectures, which the doctor keeps. Each writes in their own; the doctor may correct the other one too.
  attend(s, u, { course, week, student, present = true, of = u.doctor ? 'lecture' : 'section' }, now) {
    const c = mine(s, u, course), w = weekNo(week);
    enrolled(c, student);
    if (!['lecture', 'section'].includes(of)) fail('bad_input');
    if (of === 'lecture') {
      if (!u.doctor) fail('forbidden');
      const own = (c.lec ||= {})[student] ||= {};
      if (!!own[w] !== !!present) {
        if (present) own[w] = true; else delete own[w];
        note(c, 'attendance', [now, student, w, 0, bonusLeft(c, student), present ? 'Lecture attendance' : 'Lecture attendance cancelled']);
      }
      if (!Object.keys(own).length) delete c.lec[student];
      return told(u, c, student);
    }
    const box = cell(c, student, w);
    if (box.present !== !!present) {
      box.present = !!present;
      note(c, 'attendance', [now, student, w, 0, bonusLeft(c, student), signed(u, present ? 'Attendance' : 'Attendance cancelled')]);
    }
    return told(u, c, student);
  },
  // A minus is taken from the bonus, the attendance or any grade item except the midterm. A negative amount takes it back.
  adjust(s, u, { course, week, student, kind, amount = 1, from = 'bonus' }, now) {
    const c = mine(s, u, course), w = weekNo(week);
    enrolled(c, student);
    if (!['bonus', 'minus'].includes(kind) || !Number.isInteger(amount) || !amount || Math.abs(amount) > 20) fail('bad_input');
    const moving = before => Math.max(0, Math.min(100, before + amount)) - before;
    let back = 0; // bonus that a minus taken back leaves no room for
    if (kind === 'bonus') {
      const box = cell(c, student, w), moved = moving(box.bonus);
      if (moved < 0 && c.gifts[student] && bonusLeft(c, student) + moved < 0) fail('bonus_spent'); // it is on a mark: it comes off that first
      box.bonus += moved;
      if (moved) note(c, 'attendance', [now, student, w, moved, bonusLeft(c, student), `Bonus${moved < 0 ? ' taken back' : ''}`]);
    } else {
      const item = ['bonus', 'attendance'].includes(from) ? null : itemIn(c, from);
      if (item && itemGroup(item.name) === 'mid') fail('minus_midterm');
      const had = item ? net(c, student, from) : stands(c, student).attended;
      if (amount > 0 && from !== 'bonus' && had < amount) fail('minus_none'); // only what is there can be taken
      const box = cell(c, student, w), places = box.from ||= box.minus ? { bonus: box.minus } : {};
      const moved = moving(places[from] || 0), undone = moved < 0 ? ' taken back' : '';
      places[from] = (places[from] || 0) + moved;
      if (!places[from]) delete places[from];
      box.minus += moved;
      if (item && moved < 0) back = fit(c, student, from, now);
      if (moved && item) note(c, 'grades', [now, student, item.name, had, net(c, student, from), `Minus${undone}`]);
      else if (moved) note(c, 'attendance', [now, student, w, from === 'bonus' ? -moved : 0, bonusLeft(c, student), from === 'bonus' ? `Minus${undone}` : `Minus ${Math.abs(moved)} from attendance${undone}`]);
    }
    return { ...told(u, c, student), back };
  },
  score(s, u, { course, item, student, score }, now) {
    const c = mine(s, u, course);
    enrolled(c, student);
    const back = setMark(u, c, student, item, readMark(c, item, score), now);
    return { ...told(u, c, student), back };
  },
  // Several marks of one student at once, from the students page. An empty box takes a mark away. One wrong mark, and none is saved.
  saveScores(s, u, { course, student, scores }, now) {
    const c = mine(s, u, course), given = Object.entries(scores && typeof scores === 'object' ? scores : {});
    enrolled(c, student);
    if (!given.length) fail('bad_input');
    const marks = given.map(([item, v]) => [itemIn(c, item).id, String(v ?? '').trim() ? readMark(c, item, v) : null]);
    const back = marks.reduce((sum, [item, v]) => sum + setMark(u, c, student, item, v, now), 0);
    return { ...told(u, c, student), back };
  },
  // The marks that a file held, of many students at once. All of them go in, or none.
  // columns: for each, the item it is for, or the name and the maximum of a new one. rows: an ID, and then its mark in each column, or null where the file had none.
  saveMarks(s, u, { course, columns, rows }, now) {
    const c = mine(s, u, course);
    if (![columns, rows].every(list => Array.isArray(list) && list.length) || columns.length > MAX_ITEMS || rows.length > MAX_STUDENTS) fail('bad_input');
    const items = columns.map(x => x?.item ? itemIn(c, x.item).id : newItem(s, c, x?.name, x?.max)), on = new Set(c.students.map(p => p.id));
    if (new Set(items).size < items.length) fail('bad_input');   // two columns for one item: nobody can say which is right
    let saved = 0, back = 0;
    for (const row of rows) {
      const [student, ...marks] = Array.isArray(row) ? row : [];
      if (!on.has(student)) fail('not_in_course');
      if (marks.length > items.length) fail('bad_input');
      marks.forEach((v, k) => { if (v !== null) { back += setMark(u, c, student, items[k], readMark(c, items[k], v), now); saved++; } });
    }
    return { saved, back };
  },
  // Bonus goes on a mark for as long as the mark stays within what the item is out of. What is not put anywhere stays bonus. A negative amount takes it back.
  give(s, u, { course, student, item, amount }, now) {
    const c = mine(s, u, course), { name, max } = itemIn(c, item), n = typeof amount === 'number' ? round(amount) : NaN;
    enrolled(c, student);
    const before = net(c, student, item), had = c.gifts[student]?.[item] || 0;
    if (!Number.isFinite(n) || !n || had + n < 0) fail('bad_input');
    if (before === null) fail('not_marked');
    if (n > bonusLeft(c, student) && n > 0) fail('bonus_short');
    if (n > 0 && max !== null && round(before + n) > max) fail('bonus_room');
    putGift(c, student, item, had + n);
    note(c, 'grades', [now, student, name, before, net(c, student, item), n > 0 ? 'Bonus added' : 'Bonus taken back']);
    note(c, 'attendance', [now, student, '', -n, bonusLeft(c, student), `Bonus ${n > 0 ? 'put on' : 'back from'} ${name}`]);
    return told(u, c, student);
  },

  // Frees a student ID that the wrong person signed up with, or one whose owner is locked out. What is recorded for the ID stays.
  unlink(s, u, { course, student }) {
    const c = mine(s, u, course);
    enrolled(c, student);
    const a = accountOf(s, student) || fail('not_found');
    dropAccount(s, a.id);
    s.audit.push({ at: Date.now(), by: u.id, what: 'unlink', course: c.id, student });
    return { ok: true };
  },
};
// The courses someone removed and may still bring back.
const binOf = (s, u, now) => s.bin.filter(x => x.by === u.id && now - x.at < KEPT);

// The pictures of someone's courses by name, for their timetable, which knows a course by its name alone.
const coversOf = (s, u) => Object.fromEntries(s.courses.filter(c => c.photo && (u.role === 'ta' ? c.tas.includes(u.id) : lists(c, u))).map(c => [c.name.toLowerCase(), c.photo]));

const queries = {
  me(s, u, _, now) {
    return { id: u.id, role: u.role, doctor: !!u.doctor, title: u.title || '', state: u.state || '', name: u.name, email: u.email, studentId: u.studentId, staffId: u.staffId, contacts: contactsOf(u), notify: u.notify, lang: u.lang, gender: u.gender || '', first: u.first || '', ...(u.role === 'ta' && !u.doctor ? { call: u.call || null } : {}), figure: figureOf(kindOf(u), u.gender), photo: u.photo || '', covers: approved(u) ? coversOf(s, u) : {}, look: u.look || '', quotes: !u.hide?.quotes, intro: !u.hide?.intro, kept: u.kept || [],
      term: termOfUser(s, u, now), periods: u.periods, schedule: u.schedule, days: u.days || {}, qr: u.role === 'student' && approved(u) ? qrToken(s, u.studentId) : undefined,
      ...(u.role === 'admin' ? { gate: !!s.gate } : {}),
      ...(u.role === 'ta' ? {
        invites: s.courses.flatMap(c => c.invites.filter(x => x.user === u.id).map(x => ({ id: c.id, name: c.name, from: person(s, x.by) ? calledBy(person(s, x.by)) : '' }))),
        bin: [...binOf(s, u, now), ...s.courses.flatMap(c => { const x = leftBy(c, u, now); return x ? [{ at: x.at, course: c, others: true }] : []; })]
          .map(x => ({ id: x.course.id, name: x.course.name, photo: x.course.photo || '', days: Math.ceil((x.at + KEPT - now) / 864e5), ...(x.others ? { others: true } : {}) })),
      } : {}) };
  },
  // New accounts that wait for the admin, doctors first and then the oldest, with what the courses' lists and the other accounts say about each ID.
  accounts(s, u) {
    need(u, 'admin');
    const waiting = doctorsFirst(s.users.filter(x => x.state === 'pending'));
    if (!waiting.length) return [];
    const names = new Map(s.courses.flatMap(c => c.students.map(p => [p.id, p.name]))), taken = new Set(s.users.filter(settled).map(cardOf)), times = countOf(waiting);
    return waiting.map(x => {
      const listed = x.role === 'student' ? names.get(x.studentId) : undefined;
      return { id: x.id, role: x.role, doctor: !!x.doctor, title: x.title || '', name: x.name, number: numberOf(x), email: x.email, at: x.at, clash: taken.has(cardOf(x)) ? 'used' : times.get(cardOf(x)) > 1 ? 'twice' : '', ...(listed ? { listed, same: sameName(x.name, listed) } : {}) };
    });
  },
  // Every assistant and doctor who was let in, for the admin. `alone`: the courses that would go with a stopped one, having nobody else.
  staff(s, u) {
    need(u, 'admin');
    return doctorsFirst(s.users.filter(x => x.role === 'ta' && settled(x)).sort((a, b) => a.name.localeCompare(b.name))).map(x => ({ id: x.id, doctor: !!x.doctor, title: x.title || '', gender: x.gender || '', name: x.name, number: numberOf(x), email: x.email, stopped: !approved(x), alone: approved(x) ? [] : s.courses.filter(c => c.tas.every(id => id === x.id)).map(c => c.name) }));
  },
  // Who forgot their password, doctors first and then whoever asked first. `given`: a code was made that still works.
  resets(s, u, _, now) {
    need(u, 'admin');
    return doctorsFirst(s.users.filter(x => s.resets[x.email] && !resetStale(s.resets[x.email], now)).sort((a, b) => s.resets[a.email].at - s.resets[b.email].at)).map(x => {
      const r = s.resets[x.email];
      return { id: x.id, role: x.role, doctor: !!x.doctor, title: x.title || '', name: x.name, number: numberOf(x), email: x.email, contacts: contactsOf(x), first: x.first || '', gender: x.gender || '', at: r.at, given: r.until > now && r.tries < CODE_TRIES };
    });
  },
  // The weeks of the assistants who teach a student.
  taSchedules(s, u, _, now) {
    need(u, 'student');
    const tas = new Map();
    for (const c of s.courses.filter(c => lists(c, u))) {
      for (const ta of teaching(s, c)) {
        const days = ta.days || {}, open = Object.entries(ta.schedule).filter(([key]) => !days[key.split(':')[0]]);
        const row = tas.get(ta.id) || { id: ta.id, name: calledBy(ta), photo: ta.photo || '', courses: [], periods: ta.periods, days, term: termOfUser(s, ta, now), schedule: Object.fromEntries(open) };
        row.courses.push(c.name);
        tas.set(ta.id, row);
      }
    }
    return { tas: doctorsFirst([...tas.keys()].map(id => person(s, id))).map(x => tas.get(x.id)) };
  },
  courses(s, u) {
    if (u.role === 'ta') return s.courses.filter(c => c.tas.includes(u.id)).map(c => ({ id: c.id, name: c.name, code: c.courseCode || '', photo: c.photo || '', students: c.students.length, ...teamOf(s, c) }));
    return s.courses.filter(c => lists(c, u)).map(c => ({ id: c.id, name: c.name, photo: c.photo || '', tas: teaching(s, c).map(calledBy) }));
  },
  // The course that has this code, or this name, for an assistant who is about to make it: what it is called and who teaches it, and never who is on its list.
  findCourse(s, u, { code, name }) {
    need(u, 'ta');
    const c = name === undefined ? courseBy(s, code) : byName(s, english(name, 80));
    return c ? { found: { id: c.id, name: c.name, code: c.courseCode || '', tas: staffOf(s, c), students: c.students.length, mine: c.tas.includes(u.id) } } : { code: cleanCode(code) };
  },
  // Who has a staff ID, or which doctor an email, for a colleague about to ask them in.
  findTa(s, u, { number }) {
    need(u, 'ta');
    const other = colleague(s, number);
    return { id: other.id, name: calledBy(other) };
  },
  course(s, u, { course }) {
    if (u.role === 'ta') {
      const c = mine(s, u, course), members = new Map(s.users.filter(x => x.role === 'student' && approved(x)).map(x => [x.studentId, x]));
      return {
        id: c.id, name: c.name, photo: c.photo || '', ...Object.fromEntries(DETAILS.map(k => [k, c[k] || ''])), code: joinCode(s, c), groupLink: c.groupLink, owner: c.tas[0] === u.id,
        tas: peopleOf(s, c).map(x => ({ id: x.id, name: calledBy(x), doctor: !!x.doctor, photo: x.photo || '', email: x.email, me: x === u })),
        invites: doctorsFirst(c.invites.map(x => person(s, x.user)).filter(Boolean)).map(x => ({ user: x.id, name: calledBy(x), doctor: !!x.doctor })),
        students: [...c.students].sort(byId).map(p => { const a = members.get(p.id); return { id: p.id, name: p.name, member: !!a, photo: a?.photo || '', contacts: contactsOf(a), ...copy(recordFor(u, c, p.id)) }; }),
        items: c.items, best: c.best ? copy(c.best) : null, times: timesOf(s, c).map(x => ({ ...x, mine: inTimetable(x) && x.ta === u.id, edit: !u.doctor && changeable(x, u) })),
      };
    }
    // A student sees the line of their own ID, and nothing of anyone else's.
    const c = courseOf(s, course);
    if (!lists(c, u)) fail('forbidden');
    const own = copy(recordOf(c, u.studentId)), now = standing(own);
    return {
      id: c.id, name: c.name, photo: c.photo || '', ...Object.fromEntries(DETAILS.map(k => [k, c[k] || ''])), groupLink: c.groupLink, tas: teaching(s, c).map(x => ({ name: calledBy(x), photo: x.photo || '', contacts: contactsOf(x) })),
      items: c.items.map(i => ({ id: i.id, name: i.name, max: i.max, score: now.mark(i.id), minus: now.off.items[i.id] || 0, plus: own.gifts[i.id] || 0 })), weeks: own.weeks, ...totals(own.weeks), left: now.left,
      times: timesOf(s, c).map(({ name, photo, day, from, to, places }) => ({ name, photo, day, from, to, places })),
    };
  },
  // Everything the course workbook is made of, for its assistants only.
  gradebook(s, u, { course }) {
    const c = mine(s, u, course), { name, students, items, att, scores, gifts, log } = c;
    const lines = u.doctor || !log ? log : { ...log, attendance: log.attendance.filter(line => !String(line[5]).startsWith('Lecture')) };
    return { course: copy({ name, ...Object.fromEntries(DETAILS.map(k => [k, c[k] || ''])), students, items, ...(c.best ? { best: c.best } : {}), att, scores, gifts, log: lines, ...(u.doctor ? { lec: c.lec || {} } : {}) }), staff: staffOf(s, c) };
  },
  // The codes of everyone on the list, or of one of them, to be printed or sent. They are made here because only the server can sign them.
  codes(s, u, { course, student }) {
    const c = mine(s, u, course), list = student === undefined ? [...c.students].sort(byId) : [enrolled(c, student)];
    return { name: c.name, code: c.courseCode || '', list: list.map(p => ({ id: p.id, name: p.name, token: courseToken(s, c, p.id) })) };
  },
  scan(s, u, { course, token }) {
    const c = mine(s, u, course), { id, other } = readQr(s, c, token), found = c.students.find(p => p.id === id);
    return other ? { other } : { id, inCourse: !!found, name: found?.name || accountOf(s, id)?.name || '' };
  },
};

// All that an account may do while it is not approved, and all that the admin may do.
const WAITING = ['me', 'setPrefs'], ADMIN = ['me', 'setPrefs', 'accounts', 'decide', 'setGate', 'staff', 'setStopped', 'setTitle', 'deleteTa', 'resets', 'giveCode', 'dropReset'];
export function run(state, userId, name, args = {}, now = Date.now()) {
  const u = state.users.find(x => x.id === userId) || fail('auth');
  if (u.role === 'admin' && !ADMIN.includes(name)) fail('forbidden');
  if (!approved(u) && !WAITING.includes(name)) fail(u.state === 'stopped' ? 'stopped' : 'pending');
  const fn = Object.hasOwn(actions, name) ? actions[name] : Object.hasOwn(queries, name) ? queries[name] : fail('bad_input');
  return fn(state, u, args && typeof args === 'object' ? args : {}, now);
}
export const isAction = name => Object.hasOwn(actions, name);

/* ---------- reminders for the timetable ---------- */
const CAIRO = new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
let saidAt = null, said = null;   // the same minute is asked about many times
export function wallClock(now) {
  const minute = Math.floor(now / 60_000);
  if (minute !== saidAt) {
    const p = Object.fromEntries(CAIRO.formatToParts(new Date(now)).map(x => [x.type, x.value]));
    said = Object.freeze({ date: `${p.year}-${p.month}-${p.day}`, day: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday), minutes: Number(p.hour) * 60 + Number(p.minute) });
    saidAt = minute;
  }
  return said;
}
/* ---------- what a week is like, for whoever it belongs to (as `me` and `taSchedules` tell of it) ---------- */
// A period that something is held in. A free one may still say what its owner plans for it.
export const held = slot => !!slot && slot.kind !== 'free';
// In the midterm week every day is empty, whatever is written on it.
export const inMidterms = who => who.term.week === MIDTERM;
// Nobody has a whole week off, and a week with five busy days or more is a hard one. The midterm week is neither.
export const allOff = who => !inMidterms(who) && DAYS.every(d => who.days?.[d]);
export const hardWeek = who => !inMidterms(who) && DAYS.filter(d => !who.days?.[d] && who.periods.some(p => held(who.schedule[`${d}:${p.id}`]))).length >= 5;
export const minutesOf = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const LEAD = 10; // minutes before a period
// Today's filled boxes that have not rung yet, with the minutes left to each. A free period never rings.
function* toRing(s, now) {
  const at = wallClock(now), weekOf = weeksOf(s, now), rung = new Map(Object.entries(s.sent).map(([key, { to }]) => [key, new Set(to)]));
  for (const u of s.users) {
    if (!u.notify || !u.push?.length || !approved(u) || u.days?.[at.day] || weekOf(u) === MIDTERM) continue;
    for (const p of u.periods) {
      const slot = u.schedule[`${at.day}:${p.id}`], left = minutesOf(p.from) - at.minutes, key = `${at.date}|${p.from}`, who = `${u.id}|${p.id}`;
      if (slot && slot.kind !== 'free' && left > -5 && !rung.get(key)?.has(who)) yield { user: u.id, slot, from: p.from, left, key, who };
    }
  }
}
// Marks what it returns as sent, so each period rings once.
export function dueReminders(s, now) {
  const due = [...toRing(s, now)].filter(r => r.left <= LEAD);
  for (const r of due) (s.sent[r.key] ||= { at: now, to: [] }).to.push(r.who);
  return due.map(({ key, who, ...r }) => ({ ...r, left: Math.max(0, r.left) }));
}
// Once a day: what is over goes.
export function tidy(s, now) {
  for (const [key, { at }] of Object.entries(s.sent)) if (now - at > 2 * 864e5) delete s.sent[key];
  for (const [key, r] of Object.entries(s.resets)) if (resetStale(r, now)) delete s.resets[key];
  s.bin = s.bin.filter(x => now - x.at < KEPT);
  for (const c of s.courses) for (const x of c.left || []) if (now - x.at >= KEPT) forget(c, x.user);
  for (const u of s.users.filter(x => x.state === 'refused' && now - x.at >= REFUSED)) dropAccount(s, u.id);
  for (const u of s.users) if ('figure' in u) delete u.figure;   // a choice that is no longer there
}
// When to look next: at the next of today's reminders, or just after midnight when none is left today. Null while nobody wants any.
export function nextWake(s, now) {
  if (!s.users.some(u => u.notify && u.push?.length && approved(u))) return null;
  const waits = [...toRing(s, now)].map(r => Math.max(0, r.left - LEAD));
  return now - now % 60_000 + (waits.length ? Math.min(...waits) : 24 * 60 + 1 - wallClock(now).minutes) * 60_000;
}
