// The real site: every call goes to the server.
import { boot } from './app.js';
import { onApple, installed } from './util.js';

async function post(path, body = {}) {
  let r, data;
  try { r = await fetch('/api/' + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); data = await r.json(); }
  catch { throw Object.assign(new Error('network'), { code: 'network' }); }
  if (!r.ok) throw Object.assign(new Error(data.error), { code: data.error });
  return data;
}

/* ---------- phone notifications ---------- */
const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const fail = code => { throw Object.assign(new Error(code), { code }); };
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
  async refresh() { if (supported && Notification.permission === 'granted') await subscribe(); },
};

boot({
  push,
  status: () => post('status'),
  library: async () => { const [quotes, moments, people] = await Promise.all(['quotes', 'moments', 'people'].map(name => fetch(name + '.json').then(r => r.json()))); return { quotes, moments, people }; },
  signup: v => post('signup', v),
  login: v => post('login', v),
  forgot: v => post('forgot', v),
  reset: v => post('reset', v),
  logout: async () => post('logout', { endpoint: (await current().catch(() => null))?.endpoint }),
  sync: course => post('sync', { course }).then(d => d.result),
  call: (name, args) => post('rpc', { name, args }).then(d => d.result),
});
