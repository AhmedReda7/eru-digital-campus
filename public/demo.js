// Single-device preview: starts empty, keeps what you enter in this browser only, no passwords.
import { boot } from './app.js';
import { run, emptyState } from './core.js';

const KEY = 'eru-preview-2';
const fresh = () => emptyState('local-' + Math.random().toString(36).slice(2));
let state, who = null;
try { state = JSON.parse(localStorage.getItem(KEY)); who = localStorage.getItem(KEY + '-who'); } catch {}
state ||= fresh();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); localStorage.setItem(KEY + '-who', who || ''); } catch {} };

boot({
  local: true,
  limited: window.self !== window.top,
  status: async () => ({ setup: !state.users.length }),
  places: async () => structuredClone(state.places),
  setup: async ({ name }) => { who = 'owner'; state.users.push({ id: who, name: name.trim().slice(0, 80), role: 'ta', faculty: '', owner: true }); save(); },
  accounts: () => state.users,
  login: async ({ user }) => { who = user; save(); },
  logout: async () => { who = null; save(); },
  reset: () => { state = fresh(); who = null; save(); },
  call: async (name, args) => {
    if (!who) throw Object.assign(new Error('auth'), { code: 'auth' });
    const draft = structuredClone(state), result = run(draft, who, name, args);
    state = draft; save(); return structuredClone(result);
  },
});
