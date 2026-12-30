// Single-device preview: everything stays in this browser. Sign-in works as on the server, with trial accounts.
import { boot } from './app.js';
import { run, emptyState, requestJoin, requestTa, canSeeFile, cleanEmail, newId, sha256 } from './core.js';
import { seed, hashed, TRIAL } from './demo-seed.js';

const KEY = 'eru-one-3';
const fresh = () => emptyState('local-' + Math.random().toString(36).slice(2));
let state, who = null;
try { state = JSON.parse(localStorage.getItem(KEY)); who = localStorage.getItem(KEY + '-who'); } catch {}
state ||= seed();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); localStorage.setItem(KEY + '-who', who || ''); } catch {} };
const stop = code => { throw Object.assign(new Error(code), { code }); };
const strong = v => { if (typeof v !== 'string' || v.length < 8) stop('weak'); return hashed(v); };
const fits = (password, p) => !!p && p.sha === sha256(p.salt + password);
// Changes happen on a copy, so a refused request leaves nothing half done.
const change = fn => { const draft = structuredClone(state); const out = fn(draft); state = draft; save(); return out; };

boot({
  local: true,
  limited: window.self !== window.top,
  status: async () => ({ setup: !state.users.length }),
  places: async () => structuredClone(state.places),
  setup: async v => change(s => {
    const email = cleanEmail(v.email), id = newId(s, email);
    s.users.push({ id, name: String(v.name).trim().slice(0, 80), role: 'ta', faculty: '', owner: true, email, pass: strong(v.password) });
    who = id;
  }),
  seed: () => { state = seed(); who = null; save(); },
  demo: role => state.users.some(u => u.email === TRIAL[role].email) ? TRIAL[role] : null,
  taSignup: async v => change(s => requestTa(s, { name: v.name, email: v.email, pass: strong(v.password) }, Date.now())),
  join: async v => change(s => requestJoin(s, { code: v.code, id: v.user, name: v.name, email: v.email, pass: strong(v.password) }, Date.now())),
  upload: async ({ name, data }) => {
    if (data.length > 700000) stop('big_file');
    const id = 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    (state.files ||= {})[id] = { name, size: Math.floor(data.length * 3 / 4), by: who, at: Date.now() }; (state.blobs ||= {})[id] = data; save(); return { id, name };
  },
  file: async id => { if (!canSeeFile(state, who, id)) stop('forbidden'); return { name: state.files[id].name, data: state.blobs[id] }; },
  login: async v => {
    const email = String(v.email).trim().toLowerCase(), u = state.users.find(x => x.email === email);
    if (!u && [...(state.joins || []), ...(state.signups || [])].some(x => x.email === email && fits(v.password, x.pass))) stop('pending');
    if (!u || !fits(v.password, u.pass)) stop('login');
    who = u.id; save();
  },
  logout: async () => { who = null; save(); },
  reset: () => { state = fresh(); who = null; save(); },
  call: async (name, args) => {
    if (!who) stop('auth');
    return change(s => structuredClone(run(s, who, name, args)));
  },
});
