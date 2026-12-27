// Offline demo: the same logic runs in the browser and keeps data on this device only.
import { boot } from './app.js';
import { run, studentToken } from './core.js';
import { seed } from './seed.js';

const KEY = 'eru-demo-1';
const fresh = () => seed('demo-' + Math.random().toString(36).slice(2));
let state, who = null;
try { state = JSON.parse(localStorage.getItem(KEY)); who = localStorage.getItem(KEY + '-who'); } catch {}
state ||= fresh();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); localStorage.setItem(KEY + '-who', who || ''); } catch {} };

boot({
  limited: window.self !== window.top,
  accounts: () => state.users.filter(u => u.role !== 'student' || ['220001', '220005', '220008'].includes(u.id)),
  login: async id => { who = id; save(); },
  logout: async () => { who = null; save(); },
  reset: () => { state = fresh(); save(); },
  tokenFor: id => studentToken(state, id, Date.now()),
  call: async (name, args) => {
    if (!who) throw Object.assign(new Error('auth'), { code: 'auth' });
    const result = run(state, who, name, args); save(); return structuredClone(result);
  },
});
