// Between asking for an account and being let in: the person's own card being checked, then the answer stamped on it.
import { S, on, h, esc, icon, bdi, call, go, face, restart } from '../ui.js';
import { welcome } from '../intro.js';
import { signOut } from './account.js';

const SAYS = {
  pending: { title: 'in_review', text: 'in_review_text' },
  new: { title: 'is_approved', act: 'start', mark: 'M15 27l8 8 15-17' },
  refused: { title: 'is_refused', text: 'is_refused_text', act: 'sign_up_again', mark: 'M18 18l16 16M34 18L18 34' },
};
const BITS = Array.from({ length: 16 }, (_, i) => `<i style="--a:${i * 22.5}deg;--c:${i % 3}"></i>`).join('');
// A patch of code squares on the card, lit row by row as the beam goes down.
const PATCH = ['##.#.##', '#..##.#', '.##.#..', '#.#..##'].flatMap((row, y) => [...row].map((c, x) => c === '#' ? `<i style="--x:${x};--y:${y};--c:${(x + y) % 3}"></i>` : '')).join('');

export async function review() {
  const me = S.me, says = SAYS[me.state], number = me.studentId || me.staffId;
  on.logout = () => signOut();
  on.begin = async () => { if (await call('begin')) { S.render(); welcome(me); } };
  on.again = async () => { S.draft = { role: me.role, name: me.name, number, email: me.email, figure: me.figure }; await signOut(false); go(`#/new/${me.role}`); };
  on.try_admin = async () => { await S.api.turn(); restart(); };
  if (me.state === 'pending') on.after = wait;

  return `<header class="bare-top"><button class="pill" data-do="logout">${icon('exit')}${h('logout')}</button></header>
    <section class="review ${me.state}">
      <div class="id-card" data-tip="id_card">
        <span class="id-face" aria-hidden="true">${face(me.figure)}</span>
        <div class="id-lines"><strong>${bdi(me.name)}</strong><b dir="ltr">${esc(number)}</b><em>${h(me.role + (me.figure && me.figure !== 'man' ? '_f' : ''))}</em></div>
        <div class="id-patch" aria-hidden="true">${PATCH}</div>
        ${says.mark ? `<div class="stamp" aria-hidden="true">${me.state === 'new' ? BITS : ''}<svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24"/><path d="${says.mark}"/></svg></div>` : '<i class="id-scan" aria-hidden="true"><b></b></i>'}
      </div>
      <div class="says" role="status"><h1 ${me.state === 'pending' ? 'data-tip="page_review"' : ''}>${h(says.title)}</h1>${says.text ? `<p>${h(says.text)}</p>` : ''}</div>
      ${says.act ? `<button class="primary wide" data-do="${me.state === 'new' ? 'begin' : 'again'}">${h(says.act)}</button>` : '<div class="id-dots" aria-hidden="true"><i></i><i></i><i></i></div>'}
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
  const id = S.me?.id;
  if (S.me?.state !== 'pending') return;
  if (document.hidden) return wait();
  looks++;
  try {
    const me = await S.api.call('me');
    if (S.me?.id !== id) return;
    if (me.state !== 'pending') { looks = 0; navigator.vibrate?.(60); return S.render(); }
  } catch (e) { if (e.code === 'auth') { S.me = null; return restart(); } }
  wait();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) look(); });
