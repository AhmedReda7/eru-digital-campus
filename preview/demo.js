// Single-device preview: the same rules as the server, with everything kept in this browser and trial accounts.
import { boot } from '../public/app.js';
import { run, upgrade, signUp, adminAccount, dropAccount, cleanEmail, sha256, qrToken } from '../public/core.js';
import { seed, revive, hashed, TRIAL, SECRET } from './demo-seed.js';
import quotes from '../public/quotes.json';
import moments from '../public/moments.json';
import people from '../public/people.json';

const KEY = 'eru-one-9';
let state, who = null, asking = null;   // asking: a waiting account, while its owner looks at the admin's page
try { state = JSON.parse(localStorage.getItem(KEY)); [who, asking] = JSON.parse(localStorage.getItem(KEY + '-who')) || []; } catch {}
state = state?.v >= 2 ? upgrade(state) : seed();
state.secret = SECRET; // also for a preview saved before the key was fixed
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); localStorage.setItem(KEY + '-who', JSON.stringify([who, asking])); } catch {} };
const stop = code => { throw Object.assign(new Error(code), { code }); };
const strong = v => { if (typeof v !== 'string' || v.length < 8) stop('weak'); return hashed(v); };
const fits = (password, p) => !!p && p.sha === sha256(p.salt + password);
// Changes happen on a copy, so a refused request leaves nothing half done.
const change = fn => { const draft = structuredClone(state), out = fn(draft); state = draft; save(); return out; };
let pending = null;

boot({
  preview: true,
  check: async () => navigator.onLine ? 'ok' : 'gone',
  status: async () => ({ mail: true, closed: false }),
  library: async () => ({ quotes, moments, people }),
  // A trial person whose account was deleted while trying that comes back, and everything else stays.
  demo: role => { if (role !== 'admin' && !state.users.some(u => u.email === TRIAL[role].email)) change(s => revive(s, role)); return TRIAL[role]; },
  signup: async v => change(s => { who = signUp(s, { role: v.role, name: v.name, email: v.email, studentId: v.studentId, staffId: v.staffId, whatsapp: v.whatsapp, lang: v.lang, figure: v.figure, pass: strong(v.password) }); }),
  login: async v => {
    const email = String(v.email).trim().toLowerCase(), u = state.users.find(x => x.email === email);
    asking = null;
    if (email === TRIAL.admin.email && v.password === TRIAL.admin.pass) return change(s => { who = adminAccount(s); });
    if (!u || !fits(v.password, u.pass)) stop('login');
    who = u.id; save();
  },
  // One device plays both sides: from an account that waits to the admin's page, and back.
  turn: async () => change(s => { [who, asking] = who === 'admin' ? [asking, null] : [adminAccount(s), who]; }),
  waiting: () => who === 'admin' && asking ? state.users.find(u => u.id === asking) : null,
  // No mail here, so the code is shown on the next screen.
  forgot: async v => { const email = cleanEmail(v.email); pending = { email, code: String(Math.floor(Math.random() * 1e6)).padStart(6, '0') }; return { code: pending.code }; },
  reset: async v => change(s => {
    const u = s.users.find(x => x.email === pending?.email);
    if (!u || v.code.trim() !== pending.code) stop('bad_code');
    u.pass = strong(v.password); who = u.id; pending = null;
  }),
  erase: async v => {
    if (!fits(v.password, state.users.find(u => u.id === who)?.pass)) stop('wrong_password');
    change(s => { dropAccount(s, who); who = asking = null; });
  },
  logout: async () => { who = asking = null; save(); },
  wipe: () => { state = seed(); who = asking = null; save(); },
  call: async (name, args) => {
    if (!who || !state.users.some(u => u.id === who)) stop('auth');
    return change(s => structuredClone(run(s, who, name, args)));
  },
  // Stands in for a student's phone in front of the camera.
  sampleQr: async id => qrToken(state, id),
});
