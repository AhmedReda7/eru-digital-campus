// A link into a course: "#/join/CODE". Whoever opens it signed in goes straight in. Anyone else signs in first, and the device keeps the code until then.
import { S, t, store, go, celebrate, toast, oops, LOST } from './ui.js';

const KEY = 'eru-join', LIFE = 7 * 864e5;
const PUBLISHED = 'https://eru-campus.vercel.app';   // the preview has no address of its own to send

export const joinLink = code => `${S.api.preview ? PUBLISHED : location.origin}/#/join/${code}`;
export const keepJoin = code => store.set(KEY, JSON.stringify({ code: String(code).slice(0, 20), at: Date.now() }));
// The code that waits for someone to sign in, if there is one.
export function asked() {
  try { const { code, at } = JSON.parse(store.get(KEY)); return Date.now() - at < LIFE ? code : ''; } catch { return ''; }
}

// Uses the code once, for an assistant who is in. Says whether it took them somewhere.
let again = false;
export async function enterCourse() {
  const code = asked();
  if (!code || !S.me || S.me.state || S.me.role === 'admin') return false;
  store.set(KEY, '');
  if (S.me.role !== 'ta') { toast(t('join_students'), true); return false; }
  try {
    const { id } = await S.api.call('joinCourse', { code });
    go(`#/course/${id}`); celebrate(t('joined'));
    return true;
  } catch (e) {
    if (!LOST.includes(e.code)) { oops(e); return false; }
    // The line was lost, not the code: it is tried once more by itself when the line is back, and then with every page that is opened.
    keepJoin(code); toast(t('join_kept'), true);
    if (!again) { again = true; S.lost = e.code; }
    return false;
  }
}
