// Single-device preview: starts empty, keeps what you enter in this browser only, no passwords.
import { boot } from './app.js';
import { run, emptyState, requestJoin, requestTa, canSeeFile } from './core.js';
import { seed } from './demo-seed.js';

const KEY = 'eru-one-2';
const fresh = () => emptyState('local-' + Math.random().toString(36).slice(2));
let state, who = null;
try { state = JSON.parse(localStorage.getItem(KEY)); who = localStorage.getItem(KEY + '-who'); } catch {}
state ||= seed();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); localStorage.setItem(KEY + '-who', who || ''); } catch {} };

boot({
  local: true,
  limited: window.self !== window.top,
  status: async () => ({ setup: !state.users.length }),
  places: async () => structuredClone(state.places),
  setup: async ({ name }) => { who = 'owner'; state.users.push({ id: who, name: name.trim().slice(0, 80), role: 'ta', faculty: '', owner: true }); save(); },
  accounts: () => state.users,
  seed: () => { state = seed(); who = null; save(); },
  demo: async role => { const u = state.users.find(v => v.id === (role === 'ta' ? 'ta.demo' : '900001')); if (!u) return false; who = u.id; save(); return true; },
  taSignup: async v => { const draft = structuredClone(state); requestTa(draft, { id: v.user, name: v.name }, Date.now()); state = draft; save(); },
  join: async v => { const draft = structuredClone(state); requestJoin(draft, { code: v.code, id: v.user, name: v.name }, Date.now()); state = draft; save(); },
  upload: async ({ name, data }) => {
    if (data.length > 700000) throw Object.assign(new Error('big_file'), { code: 'big_file' });
    const id = 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    (state.files ||= {})[id] = { name, size: Math.floor(data.length * 3 / 4), by: who, at: Date.now() }; (state.blobs ||= {})[id] = data; save(); return { id, name };
  },
  file: async id => { if (!canSeeFile(state, who, id)) throw Object.assign(new Error('forbidden'), { code: 'forbidden' }); return { name: state.files[id].name, data: state.blobs[id] }; },
  login: async ({ user }) => { who = user; save(); },
  logout: async () => { who = null; save(); },
  reset: () => { state = fresh(); who = null; save(); },
  call: async (name, args) => {
    if (!who) throw Object.assign(new Error('auth'), { code: 'auth' });
    const draft = structuredClone(state), result = run(draft, who, name, args);
    state = draft; save(); return structuredClone(result);
  },
});
