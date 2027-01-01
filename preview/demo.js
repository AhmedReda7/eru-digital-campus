// Single-device preview: the same rules as the server, with everything kept in this browser. It starts with nobody in it.
import { boot } from '../public/app.js';
import { run, emptyState, signUp, adminAccount, dropAccount, setPicture, picturesOf, askReset, codeFits, cleanEmail, sha256 } from '../public/core.js';
import quotes from '../public/quotes.json';
import moments from '../public/moments.json';
import people from '../public/people.json';

const KEY = 'eru-preview-2';
try { for (const key of Object.keys(localStorage)) if (key.startsWith('eru-one-')) localStorage.removeItem(key); } catch {}   // what older previews kept here
const word = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
const hashed = (password, salt = word()) => ({ salt, sha: sha256(salt + password) });
let state, who = null, asking = null;   // asking: a waiting account, while its owner looks at the admin's page
try { state = JSON.parse(localStorage.getItem(KEY)); [who, asking] = JSON.parse(localStorage.getItem(KEY + '-who')) || []; } catch {}
state ||= emptyState(word());
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); localStorage.setItem(KEY + '-who', JSON.stringify([who, asking])); } catch {} };
// Pictures lie beside the rest, as on the server, and the ones nobody has any more go.
let pics = {};
try { pics = JSON.parse(localStorage.getItem(KEY + '-pics')) || {}; } catch {}
const savePics = () => { const used = picturesOf(state); pics = Object.fromEntries(Object.entries(pics).filter(([id]) => used.includes(id))); try { localStorage.setItem(KEY + '-pics', JSON.stringify(pics)); } catch {} };
const stop = code => { throw Object.assign(new Error(code), { code }); };
const strong = v => { if (typeof v !== 'string' || v.length < 8) stop('weak'); return hashed(v); };
const fits = (password, p) => !!p && p.sha === sha256(p.salt + password);
// Changes happen on a copy, so a refused request leaves nothing half done.
const change = fn => { const draft = structuredClone(state), out = fn(draft); state = draft; save(); return out; };

boot({
  preview: true,
  check: async () => navigator.onLine ? 'ok' : 'gone',
  status: async () => ({ closed: false }),
  library: async () => ({ quotes, moments, people }),
  signup: async v => change(s => { who = signUp(s, { ...v, pass: strong(v.password) }); }),
  login: async v => {
    const email = String(v.email).trim().toLowerCase(), u = state.users.find(x => x.email === email);
    asking = null;
    if (!u || !fits(v.password, u.pass)) stop('login');
    who = u.id; save();
  },
  // One device plays both sides: from an account that waits to the admin's page, and back.
  turn: async () => change(s => { [who, asking] = who === 'admin' ? [asking, null] : [adminAccount(s), who]; }),
  waiting: () => who === 'admin' && asking ? state.users.find(u => u.id === asking) : null,
  // The admin's part is done at once here, and the code they would send is shown on the next screen.
  forgot: async v => change(s => {
    const email = cleanEmail(v.email), u = s.users.find(x => x.email === email && x.state !== 'refused');
    askReset(s, email);
    return u ? run(s, adminAccount(s), 'giveCode', { user: u.id }) : {};
  }),
  reset: async v => change(s => {
    const email = cleanEmail(v.email), u = s.users.find(x => x.email === email);
    if (!u || !codeFits(s, email, v.code)) stop('bad_code');
    u.pass = strong(v.password); who = u.id; delete s.resets[email];
  }),
  erase: async v => {
    if (!fits(v.password, state.users.find(u => u.id === who)?.pass)) stop('wrong_password');
    change(s => { dropAccount(s, who); who = asking = null; }); savePics();
  },
  picture: async ({ course, data }) => {
    if (data && !data.startsWith('data:image/jpeg;base64,')) stop('bad_picture');
    const id = data ? word() : '';
    change(s => setPicture(s, who, course, id));
    if (id) pics[id] = data;
    savePics();
    return id;
  },
  pic: id => pics[id] || '',
  logout: async () => { who = asking = null; save(); },
  wipe: () => { state = emptyState(word()); who = asking = null; save(); savePics(); },
  call: async (name, args) => {
    if (!who || !state.users.some(u => u.id === who)) stop('auth');
    return change(s => structuredClone(run(s, who, name, args)));
  },
});
