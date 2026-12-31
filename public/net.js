// Watches the connection: a strip at the top says when it is slow, when it is gone, and when it is back.
import { S, t, icon } from './ui.js';

const SLOW = 5000, AGAIN = 4000, GIVE_UP = 8000;
const strip = document.createElement('div');
strip.id = 'net'; strip.setAttribute('role', 'status');
document.body.append(strip);

let off = false, weak = false, shown = '', timer = null, looking = false, back = () => {};
const waiting = new Set();   // requests that have been out for too long
const fail = code => { throw Object.assign(new Error(code), { code }); };

function show(kind = off ? 'off' : weak || waiting.size ? 'slow' : '') {
  if (kind === shown || (shown === 'back' && !kind)) return;
  if (shown === 'off' && !kind) { kind = 'back'; setTimeout(() => { if (shown === 'back') { shown = ''; paint(''); } }, 2200); }
  shown = kind; paint(kind);
}
function paint(kind) {
  document.documentElement.classList.toggle('has-net', !!kind);
  strip.className = kind;
  if (kind) strip.innerHTML = `${icon(kind === 'back' ? 'check' : kind === 'off' ? 'wifi_off' : 'wifi')}<span>${t('net_' + kind)}</span>`;
}

// A small file straight from the site. The browser's own word is not enough: a phone can be on a network that leads nowhere.
async function check() {
  const c = new AbortController(), late = setTimeout(() => c.abort(), GIVE_UP);
  try { await fetch('manifest.webmanifest', { method: 'HEAD', cache: 'no-store', signal: c.signal }); return 'ok'; }
  catch { return c.signal.aborted ? 'late' : 'gone'; }
  finally { clearTimeout(late); }
}
async function look() {
  if (looking) return;
  looking = true; clearTimeout(timer);
  const found = await (S.api?.check ?? check)();
  looking = false;
  off = found === 'gone' || (off && found === 'late'); weak = found === 'late';
  show();
  if (found === 'ok') back(); else timer = setTimeout(look, AGAIN);
}

export function watch(whenBack) {
  back = whenBack;
  addEventListener('offline', () => { off = true; show(); look(); });
  addEventListener('online', look);
  if (navigator.onLine === false) look();
}
// fetch, watched. `offline` means that nothing was sent; `network` that the line dropped on the way, so the server may have heard.
export async function reach(url, init, patient) {
  const cut = navigator.onLine === false, me = {}, late = patient ? 0 : setTimeout(() => { waiting.add(me); show(); }, SLOW);
  try { const r = await fetch(url, init); return { status: r.status, ok: r.ok, text: await r.text() }; }
  catch { look(); return fail(cut ? 'offline' : 'network'); }
  finally { clearTimeout(late); waiting.delete(me); show(); }
}
// The preview has no server to lose, so it acts the three messages out.
export function sample() {
  clearTimeout(timer);
  [['slow', 0], ['off', 3000], ['', 6000]].forEach(([kind, ms]) => setTimeout(() => show(kind), ms));
}
