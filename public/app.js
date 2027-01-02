// The frame and the router. Each screen lives in views/.
import { S, on, tell, app, h, t, icon, ring, store, call, closeSheets, stopCamera, tabbar, foot, fitFoot, langButton, switchLang, wear, LOST, still, serious, celebrate } from './ui.js';
import { NAME, isAction } from './core.js';
import { knownLang } from './i18n.js';
import { auth } from './views/auth.js';
import { schedule, tas } from './views/schedule.js';
import { courses, course, students, items } from './views/courses.js';
import { times } from './views/times.js';
import { attend, grade } from './views/record.js';
import { marks } from './views/marks.js';
import { qr } from './views/student.js';
import { account } from './views/account.js';
import { kept } from './views/kept.js';
import { review } from './views/review.js';
import { approvals } from './views/admin.js';
import { firstSteps } from './views/first.js';
import { intro, remember } from './intro.js';
import { keepJoin, enterCourse } from './join.js';
import { watch } from './net.js';
import { appLink, getApp, watchApp } from './getapp.js';
import { winterOf } from './util.js';
import { snow } from './assets.js';
import './hold.js';

// depth decides which way a screen slides in.
const PAGES = {
  home: { view: schedule, depth: 0 }, tas: { view: tas, depth: 0, tab: 'home', role: 'student' }, courses: { view: courses, depth: 0 }, qr: { view: qr, depth: 0, role: 'student' }, account: { view: account, depth: 0 },
  course: { view: course, depth: 1, tab: 'courses' }, times: { view: times, depth: 2, tab: 'courses' }, kept: { view: kept, depth: 1, tab: 'account' },
  attend: { view: attend, depth: 2, tab: 'courses', role: 'ta' }, grade: { view: grade, depth: 2, tab: 'courses', role: 'ta' },
  students: { view: students, depth: 2, tab: 'courses', role: 'ta' }, items: { view: items, depth: 2, tab: 'courses', role: 'ta' },
  marks: { view: marks, depth: 2, tab: 'courses', role: 'ta' },
};
// The one page of someone who is not let in yet, and the one page of the admin.
const ONLY = { review: { view: review, depth: 0 }, admin: { view: approvals, depth: 0 } };
const frame = (html, tab, motion) => `${tab ? tabbar(tab) : ''}<main class="screen ${tab ? '' : 'bare'} ${motion ? 'in-' + motion : 'still'}">${appLink()}${html}${foot()}</main>`;

// In place of a page that could not be read.
const lost = () => { const k = S.lost === 'server' ? 'lost_server' : 'lost'; return `<header class="bare-top">${langButton('pill')}</header><section class="lost">${ring(k === 'lost' ? 'wifi_off' : 'wifi')}<h1>${h(k)}</h1><p>${h(k + '_text')}</p><button class="primary wide" data-do="reopen">${h('retry')}</button></section>`; };

// In the days around New Year it snows on the page that the site opens with (see snow.js): not for the dean and the vice dean, nor where it was turned off in "Account".
let winter;
// How to play stands on the page itself, until whoever read it closes it: each for themselves, since a doctor and an assistant may share a phone. A button opens it again. The button that turns the snow off, and on again, stays.
function playing(first, year, snows) {
  app.querySelector('.snow-how, .snow-only')?.remove();
  const host = first && year && !serious() && !still() && app.querySelector('.screen, .auth'); if (!host) return;
  const read = `snow_read ${S.me?.id || ''}`, how = snows && store.get(read) !== String(year), top = host.querySelector('.top'), el = Object.assign(document.createElement('section'), { className: how ? 'snow-how' : 'snow-only' });
  el.innerHTML = `${how ? `<h2>${icon('snow')}${h('snow_how')}</h2><ol>${[1, 2, 3].map(n => `<li>${h(`snow_${n}`)}</li>`).join('')}</ol><button class="round" data-do="snow_close" aria-label="${h('close')}">${icon('x')}</button>` : ''}${snows && !how ? `<button class="pill" data-do="snow_open">${icon('snow')}${h('snow_how')}</button> ` : ''}<button class="pill snow-switch" data-do="snow_switch">${icon(snows ? 'x' : 'snow')}${h(snows ? 'snow_stop' : 'snow_start')}</button>`;
  if (top) top.after(el); else host.querySelector('.auth-body').append(el);
  on.snow_close = () => { store.set(read, year); weather(first); };
  on.snow_open = () => { store.set(read, ''); weather(first); };
  on.snow_switch = () => { store.set('snow', snows ? 'off' : ''); weather(first); };
  fitFoot();
}
async function weather(first) {
  const year = winterOf(), snows = () => first && year && store.get('snow') !== 'off' && !serious() && !still(), here = last;
  playing(first, year, !!snows());
  if (!snows()) return winter?.leave();
  try { winter ||= await snow(); } catch { return; }
  const host = app.querySelector('.screen, .auth');
  if (last !== here || !host || !snows()) return;
  const [when, kept] = (store.get('snowman') || '').split('|');
  winter.enter(host, {
    kept: when === String(year) ? kept : '', save: man => store.set('snowman', man ? `${year}|${man}` : ''), buzz: ms => navigator.vibrate?.(ms), cheer: () => celebrate(t(S.me ? 'snow_hello' : 'snow_hello_all')),
    moving: !host.closest('.still'),
  });
}

const FRESH = 10_000;   // how long what the site knows of its visitor is good for, if nothing was changed here
let turn = 0, last = null, tries = 0;
S.render = async function render() {
  const mine = ++turn;
  S.timers.forEach(clearInterval); S.timers = []; stopCamera();
  for (const list of [on, tell]) for (const key of Object.keys(list)) delete list[key];
  on.lang = switchLang; on.get_app = getApp;
  document.documentElement.lang = S.lang;
  document.documentElement.dir = S.lang === 'ar' ? 'rtl' : 'ltr';
  document.title = NAME;
  const [, name = '', arg] = location.hash.split('/');
  S.lost = ''; S.drawing = false;
  if (name === 'join') { if (arg) keepJoin(arg); location.replace('#/'); return; }   // a link into a course; the page behind it is drawn next
  if (S.unsure) {   // nobody could be asked whether this phone is signed in
    S.lost = S.unsure; on.reopen = start;
    app.className = 'signed-in'; app.innerHTML = frame(lost(), '', ''); last = null; weather();
    return;
  }
  if (!S.me || (name === 'owner' && arg && S.api.claim)) {   // the admin's link opens for anyone, whoever is signed in on this phone
    const html = auth(name, arg), id = `${name}/${arg || ''}`;
    app.className = 'signed-out'; app.innerHTML = html; app.classList.toggle('still', last?.id === id);
    fitFoot();
    last = { id, depth: -1 };
    weather(!name);
    return;
  }
  S.drawing = true;
  if (Date.now() - S.meAt > FRESH) S.me = await call('me') || S.me;
  if (mine !== turn) return;
  if (!S.me) { S.drawing = false; return; }
  const only = S.me.role === 'admin' ? 'admin' : S.me.state ? 'review' : '';
  let key = only || (Object.hasOwn(PAGES, name) ? name : S.me.doctor ? 'courses' : 'home');   // a doctor comes in on their courses
  if (!only && PAGES[key].role && PAGES[key].role !== S.me.role) key = 'home';
  const page = only ? ONLY[only] : PAGES[key], id = `${key}/${arg || ''}`;
  let html;
  try { html = S.lost ? '' : await page.view(arg); }
  finally { if (mine === turn) S.drawing = false; }
  if (mine !== turn || !S.me) return;
  if (S.lost) { html = lost(); delete on.after; on.reopen = () => S.render(); } else tries = 0;
  if (!html && page.depth) { location.replace('#/courses'); return; }   // a course that was removed, or left, while its page was open
  const motion = !last || last.depth < 0 ? 'rise' : last.id === id ? '' : page.depth > last.depth ? 'fwd' : page.depth < last.depth ? 'back' : 'tab';
  last = { id, depth: page.depth };
  app.className = 'signed-in'; app.innerHTML = frame(html, only ? '' : page.tab || key, motion);
  if (motion) scrollTo(0, 0);
  if (!only && !S.lost) { if (await enterCourse()) return; firstSteps(); }
  fitFoot();
  on.after?.();
  weather(!only && !S.lost && key === (S.me.doctor ? 'courses' : 'home'));
};

const act = (el, e) => on[el.dataset.do]?.(el, e);
app.addEventListener('click', e => { const el = e.target.closest('[data-do]'); if (el && !['FORM', 'INPUT', 'TEXTAREA'].includes(el.tagName)) act(el, e); });
app.addEventListener('submit', e => { e.preventDefault(); act(e.target, e); });
app.addEventListener('input', e => { if (e.target.dataset.on) on[e.target.dataset.on]?.(e.target, e); });
addEventListener('hashchange', () => { closeSheets(); S.render(); });

// The line is good again. A page that was lost, or that may show less than the server has, is read again, unless someone is in the middle of a sheet.
function again() {
  if (!S.lost || S.drawing || document.querySelector('.sheet-wrap') || tries++ > 2) return;
  if (S.unsure) start(); else if (S.me) S.render();
}

async function start() {
  const me = await S.api.call('me').catch(e => e);
  S.unsure = me instanceof Error && LOST.includes(me.code) ? me.code : '';
  S.me = me instanceof Error ? null : me;
  if (!S.me) S.status = await S.api.status().catch(() => ({}));
  else {
    remember(S.me); wear(S.me);
    if (!store.get('lang')) S.lang = knownLang(S.me.lang);
    else if (S.me.lang !== S.lang) S.api.call('setPrefs', { lang: S.lang }).catch(() => {});
  }
  await S.render();
  if (S.me?.notify) S.api.push?.refresh?.(S.me.id).catch(() => {});
}

export async function boot(backend) {
  S.api = backend; S.meAt = 0;
  // `meAt`: when the visitor was last read about. Whatever changes something makes that old at once.
  const { call: ask } = backend, old = fn => fn && (async (...given) => { try { return await fn(...given); } finally { S.meAt = 0; } });
  backend.call = async (name, args) => { const answer = await (isAction(name) ? old(ask) : ask)(name, args); if (name === 'me') S.meAt = Date.now(); return answer; };
  for (const key of ['login', 'signup', 'claim', 'reset', 'picture', 'turn']) backend[key] = old(backend[key]);
  watchApp();
  intro();
  watch(again);
  await start();
}
