// The real site: every call goes to the server.
import { boot } from './app.js';
import { reach } from './net.js';
import { onApple, installed } from './util.js';
import { library } from './assets.js';

const fail = code => { throw Object.assign(new Error(code), { code }); };
async function post(path, body = {}) {
  // Trying a notification takes its time by nature: it waits before it rings.
  const r = await reach('/api/' + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }, path === 'push-test');
  let data;
  try { data = JSON.parse(r.text); } catch {}
  if (r.status >= 500 || !data) fail('server');
  if (!r.ok) throw Object.assign(new Error(data.error), { code: data.error });
  return data;
}

/* ---------- phone notifications ---------- */
const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const bytes = key => Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - key.length % 4) % 4)), c => c.charCodeAt(0));
async function current() { return supported ? (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() : null; }
async function subscribe() {
  await navigator.serviceWorker.register('sw.js');
  const registration = await navigator.serviceWorker.ready, key = (await post('push-key')).result;
  const sub = await registration.pushManager.getSubscription() || await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
  await post('push', { sub: sub.toJSON() });
}
const push = {
  // Whether this phone may ring.
  here: () => supported && Notification.permission === 'granted',
  async enable() {
    // An iPhone only offers notifications to a site added to the home screen.
    if (!supported) fail(!onApple() ? 'push_unsupported' : installed() ? 'push_update' : 'push_install');
    if (await Notification.requestPermission() !== 'granted') fail('push_denied');
    await subscribe().catch(() => fail('push_failed'));
  },
  // Rings this phone some seconds later. Locking the screen may cut the wait for an answer, which is not a failure.
  async test() {
    const endpoint = (await current())?.endpoint, began = Date.now();
    await post('push-test', { endpoint }).catch(e => { if (e.code !== 'network' || Date.now() - began < 4000) throw e; });
  },
  async disable() { await (await current())?.unsubscribe(); },
  // The site hears about this phone once a day, and at once when the phone or whoever is signed in on it is another.
  async refresh(id) {
    if (!supported || Notification.permission !== 'granted') return;
    const who = async () => `${id} ${(await current())?.endpoint}`, [told, at] = (localStorage.getItem('eru-phone') || '').split('|');
    if (told === await who() && Date.now() - at < 864e5) return;
    await subscribe();
    localStorage.setItem('eru-phone', `${await who()}|${Date.now()}`);
  },
};

boot({
  push,
  status: () => post('status'),
  library,
  signup: v => post('signup', v),
  login: v => post('login', v),
  claim: v => post('claim', v),
  forgot: v => post('forgot', v),
  reset: v => post('reset', v),
  erase: v => post('erase', v),
  logout: async () => post('logout', { endpoint: (await current().catch(() => null))?.endpoint }),
  picture: v => post('picture', v).then(d => d.result),
  pic: id => `api/pic-${id}`,
  call: (name, args) => post('rpc', { name, args }).then(d => d.result),
});
// Also keeps a page to show when the site is opened without internet.
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
