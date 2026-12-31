// The frame and the router. Each screen lives in views/.
import { S, on, tell, app, t, h, esc, icon, store, call, closeSheets, stopCamera, paintChrome, foot } from './ui.js';
import { NAME } from './core.js';
import { knownLang } from './i18n.js';
import { auth } from './views/auth.js';
import { schedule, tas } from './views/schedule.js';
import { courses, course, students, items } from './views/courses.js';
import { attend, grade } from './views/record.js';
import { qr } from './views/student.js';
import { account } from './views/account.js';
import { review } from './views/review.js';
import { approvals } from './views/admin.js';
import { intro, remember } from './intro.js';
import './hold.js';

// depth decides which way a screen slides in.
const PAGES = {
  home: { view: schedule, depth: 0 }, tas: { view: tas, depth: 0, tab: 'home', role: 'student' }, courses: { view: courses, depth: 0 }, qr: { view: qr, depth: 0, role: 'student' }, account: { view: account, depth: 0 },
  course: { view: course, depth: 1, tab: 'courses' },
  attend: { view: attend, depth: 2, tab: 'courses', role: 'ta' }, grade: { view: grade, depth: 2, tab: 'courses', role: 'ta' },
  students: { view: students, depth: 2, tab: 'courses', role: 'ta' }, items: { view: items, depth: 2, tab: 'courses', role: 'ta' },
};
// The one page of someone who is not let in yet, and the one page of the admin.
const ONLY = { review: { view: review, depth: 0 }, admin: { view: approvals, depth: 0 } };
const TABS = {
  ta: [['home', 'schedule', 'home'], ['courses', 'courses', 'courses'], ['account', 'account', 'user']],
  student: [['home', 'schedule', 'home'], ['qr', 'my_qr_short', 'qr'], ['courses', 'courses', 'courses'], ['account', 'account', 'user']],
};
const nav = tab => `<nav class="tabs"><span class="tabs-mark" dir="ltr"><i>${icon('cap')}</i><b>${esc(NAME)}</b></span>${TABS[S.me.role].map(([page, label, ic]) => `<a href="#/${page === 'home' ? '' : page}" class="${page === tab ? 'on' : ''} tab-${page}" ${page === tab ? 'aria-current="page"' : ''}><i>${icon(ic)}</i><span>${h(label)}</span></a>`).join('')}</nav>`;
const frame = (html, tab, motion) => `${tab ? nav(tab) : ''}<main class="screen ${tab ? '' : 'bare'} ${motion ? 'in-' + motion : 'still'}">${html}${foot()}</main>`;

let turn = 0, last = null;
S.render = async function render() {
  const mine = ++turn;
  S.timers.forEach(clearInterval); S.timers = []; stopCamera();
  for (const list of [on, tell]) for (const key of Object.keys(list)) delete list[key];
  document.documentElement.lang = S.lang;
  document.documentElement.dir = S.lang === 'ar' ? 'rtl' : 'ltr';
  document.title = NAME;
  const [, name = '', arg] = location.hash.split('/');
  if (!S.me) {
    const html = auth(name, arg), id = `${name}/${arg || ''}`;
    app.className = 'signed-out'; app.innerHTML = html; app.classList.toggle('still', last?.id === id);
    last = { id, depth: -1 };
    return;
  }
  S.me = await call('me') || S.me;
  if (!S.me || mine !== turn) return;
  const only = S.me.role === 'admin' ? 'admin' : S.me.state ? 'review' : '';
  let key = only || (Object.hasOwn(PAGES, name) ? name : 'home');
  if (!only && PAGES[key].role && PAGES[key].role !== S.me.role) key = 'home';
  const page = only ? ONLY[only] : PAGES[key], id = `${key}/${arg || ''}`;
  const html = await page.view(arg);
  if (mine !== turn || !S.me) return;
  const motion = !last || last.depth < 0 ? 'rise' : last.id === id ? '' : page.depth > last.depth ? 'fwd' : page.depth < last.depth ? 'back' : 'tab';
  last = { id, depth: page.depth };
  app.className = 'signed-in'; app.innerHTML = frame(html, only ? '' : page.tab || key, motion);
  if (motion) scrollTo(0, 0);
  on.after?.();
};

const act = (el, e) => on[el.dataset.do]?.(el, e);
app.addEventListener('click', e => { const el = e.target.closest('[data-do]'); if (el && !['FORM', 'INPUT', 'TEXTAREA'].includes(el.tagName)) act(el, e); });
app.addEventListener('submit', e => { e.preventDefault(); act(e.target, e); });
app.addEventListener('input', e => { if (e.target.dataset.on) on[e.target.dataset.on]?.(e.target, e); });
addEventListener('hashchange', () => { closeSheets(); S.render(); });

export async function boot(backend) {
  S.api = backend;
  paintChrome();
  intro();
  S.status = await backend.status().catch(() => ({}));
  try { S.me = await backend.call('me'); } catch { S.me = null; }
  if (S.me) {
    remember(S.me);
    if (!store.get('lang')) S.lang = knownLang(S.me.lang);
    else if (S.me.lang !== S.lang) backend.call('setPrefs', { lang: S.lang }).catch(() => {});
  }
  await S.render();
  if (S.me?.notify) backend.push?.refresh?.().catch(() => {});
}
