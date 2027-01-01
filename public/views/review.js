// Between asking for an account and being let in: the person's own card being checked, then the answer stamped on it.
import { S, on, h, esc, icon, bdi, call, go, face, restart, langButton } from '../ui.js';
import { kindOf } from '../core.js';
import { welcome } from '../intro.js';
import { signOut } from './account.js';

const SAYS = {
  pending: { title: 'in_review', text: 'in_review_text' },
  new: { title: 'is_approved', act: 'start', mark: 'M15 27l8 8 15-17' },
  stopped: { title: 'is_stopped', text: 'is_stopped_text', mark: 'M18 18l16 16M34 18L18 34' },
  refused: { title: 'is_refused', text: 'is_refused_text', act: 'sign_up_again', mark: 'M18 18l16 16M34 18L18 34' },
};
const WAITS = ['pending', 'stopped'];   // the admin may change these at any moment
const BITS = Array.from({ length: 16 }, (_, i) => `<i class="b${i % 3}" style="--a:${i * 22.5}deg"></i>`).join('');
// A strip of bars on the card, as on a real one. It says nothing.
const BARS = [...'3112213112321131221312211'].map((w, i) => `<i style="flex:${w}" class="${i % 2 ? 'gap' : ''}"></i>`).join('');

export async function review() {
  const me = S.me, says = SAYS[me.state], number = me.studentId || me.staffId;
  on.logout = () => signOut();
  on.begin = async () => { if (await call('begin')) { S.render(); welcome(me); } };
  on.again = async () => { S.draft = { role: kindOf(me), gender: me.gender, first: me.first, name: me.name, number, email: me.email, contacts: me.contacts }; await signOut(false); go(`#/new/${kindOf(me)}`); };
  on.try_admin = async () => { await S.api.turn(); restart(); };
  if (WAITS.includes(me.state)) on.after = wait;

  return `<header class="bare-top"><button class="pill" data-do="logout">${icon('exit')}${h('logout')}</button>${langButton()}</header>
    <section class="review ${me.state}">
      <div class="id-card" data-tip="id_card">
        ${face(me, 'id-face')}
        <div class="id-lines"><strong>${bdi(me.name)}</strong>${number ? `<b dir="ltr">${esc(number)}</b>` : ''}<em>${h(kindOf(me) + (me.gender === 'female' ? '_f' : ''))}</em></div>
        <div class="id-bars" aria-hidden="true">${BARS}</div>
        ${says.mark ? `<div class="stamp" aria-hidden="true">${me.state === 'new' ? BITS : ''}<svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24"/><path d="${says.mark}"/></svg></div>` : '<i class="id-scan" aria-hidden="true"><b></b></i>'}
      </div>
      <div class="says" role="status"><h1 ${me.state === 'pending' ? 'data-tip="page_review"' : ''}>${h(says.title)}</h1>${says.text ? `<p>${h(says.text)}</p>` : ''}</div>
      ${says.act ? `<button class="primary wide" data-do="${me.state === 'new' ? 'begin' : 'again'}">${h(says.act)}</button>` : says.mark ? '' : '<div class="id-dots" aria-hidden="true"><i></i><i></i><i></i></div>'}
      ${me.state === 'pending' && S.api.turn ? `<button class="link" data-do="try_admin">${h('try_admin')}</button>` : ''}
    </section>`;
}

// The answer shows by itself. It is looked for often at first, then less and less, and at once when someone comes back to the page.
let looks = 0, timer = null;
function wait() {
  clearTimeout(timer);
  timer = setTimeout(look, (looks < 10 ? 8 : looks < 30 ? 20 : 60) * 1000);
}
async function look() {
  const { id, state } = S.me || {};
  if (!WAITS.includes(state)) return;
  if (document.hidden) return wait();
  looks++;
  try {
    const me = await S.api.call('me');
    if (S.me?.id !== id) return;
    if (me.state !== state) { S.me = me; looks = 0; navigator.vibrate?.(60); return S.render(); }
  } catch (e) { if (e.code === 'auth') { S.me = null; return restart(); } }
  wait();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) look(); });
