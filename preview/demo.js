// Single-device preview: the same rules as the server, with everything kept in this browser and trial accounts.
import { boot } from '../public/app.js';
import { run, signUp, cleanEmail, sha256, qrToken } from '../public/core.js';
import { seed, hashed, TRIAL, SECRET } from './demo-seed.js';
import quotes from '../public/quotes.json';
import moments from '../public/moments.json';
import people from '../public/people.json';

const KEY = 'eru-one-8';
let state, who = null;
try { state = JSON.parse(localStorage.getItem(KEY)); who = localStorage.getItem(KEY + '-who'); } catch {}
if (!state || state.v !== 2) state = seed();
state.secret = SECRET; // also for a preview saved before the key was fixed
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); localStorage.setItem(KEY + '-who', who || ''); } catch {} };
const stop = code => { throw Object.assign(new Error(code), { code }); };
const strong = v => { if (typeof v !== 'string' || v.length < 8) stop('weak'); return hashed(v); };
const fits = (password, p) => !!p && p.sha === sha256(p.salt + password);
// Changes happen on a copy, so a refused request leaves nothing half done.
const change = fn => { const draft = structuredClone(state), out = fn(draft); state = draft; save(); return out; };
let pending = null;

boot({
  preview: true,
  status: async () => ({ mail: true, taCode: false }),
  library: async () => ({ quotes, moments, people }),
  demo: role => state.users.some(u => u.email === TRIAL[role].email) ? TRIAL[role] : (state = seed(), save(), TRIAL[role]),
  signup: async v => change(s => { who = signUp(s, { role: v.role, name: v.name, email: v.email, studentId: v.studentId, lang: v.lang, figure: v.figure, pass: strong(v.password) }); }),
  login: async v => {
    const u = state.users.find(x => x.email === String(v.email).trim().toLowerCase());
    if (!u || !fits(v.password, u.pass)) stop('login');
    who = u.id; save();
  },
  // No mail here, so the code is shown on the next screen.
  forgot: async v => { const email = cleanEmail(v.email); pending = { email, code: String(Math.floor(Math.random() * 1e6)).padStart(6, '0') }; return { code: pending.code }; },
  reset: async v => change(s => {
    const u = s.users.find(x => x.email === pending?.email);
    if (!u || v.code.trim() !== pending.code) stop('bad_code');
    u.pass = strong(v.password); who = u.id; pending = null;
  }),
  logout: async () => { who = null; save(); },
  wipe: () => { state = seed(); who = null; save(); },
  call: async (name, args) => {
    if (!who || !state.users.some(u => u.id === who)) stop('auth');
    return change(s => structuredClone(run(s, who, name, args)));
  },
  // Stands in for a student's phone in front of the camera.
  sampleQr: async id => qrToken(state, id),
});
