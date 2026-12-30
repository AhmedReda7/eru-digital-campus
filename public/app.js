// Shell and routing. Sign-in is in views/gate.js; each page lives in views/.
import { S, on, app, t, h, store, call, ask, toast, oops, restart, card, title, empty, head, input, select, stamp, stopCamera, icon, esc, bdi, $ } from './ui.js';
import { gate } from './views/gate.js';
import { home } from './views/home.js';
import { grades, course, myqr, checkin } from './views/study.js';
import { session, gradebook, history, warnings, manage } from './views/teach.js';
import { report } from './views/reports.js';
import { calendar } from './views/planner.js';
import { campus, mapPage, dropMap } from './views/map.js';
import { mountPool } from './pool.js';
import { chats, chat, work, hw, quiz, office } from './views/connect.js';
import { intro } from './intro.js';

const views = {
  home, chats, chat, work, hw, quiz, office, grades, course, myqr, checkin, session, gradebook, history, warnings, manage, report, calendar, campus,

  async requests() {
    const list = await call('requests'); if (!list) return '';
    on.answer = async (f, e) => { if (await call('answer', { request: f.dataset.id, accept: e.submitter.value === '1', reply: f.reply.value })) S.render(); };
    const p = await call('pending') || { joins: [], makeups: [], signups: [] };
    on.join = async b => { if (await call('decideJoin', { join: b.dataset.id, accept: b.dataset.v === '1' })) S.render(); };
    on.makeup = async b => { if (await call('decideMakeup', { makeup: b.dataset.id, accept: b.dataset.v === '1' })) S.render(); };
    const decide = (act, id) => `<div class="row"><button class="primary" data-do="${act}" data-id="${id}" data-v="1">${h('accept')}</button><button class="danger" data-do="${act}" data-id="${id}" data-v="0">${h('decline')}</button></div>`;
    on.signup = async b => { if (await call('decideTa', { id: b.dataset.id, accept: b.dataset.v === '1' })) S.render(); };
    const waiting = p.signups.map(v => card(`<h2>${h('signup_k')}</h2><p>${bdi(v.name)}</p><p class="muted">${bdi(v.email || v.id)}</p><small>${h('signup_check')}</small>${decide('signup', v.id)}`)).join('') + p.joins.map(j => card(`<h2>${h('join_k')}</h2><p>${bdi(j.name + ' · ' + j.student)}</p><p class="muted">${bdi(j.course + ' · ' + j.section)}</p>${j.listed ? `<p class="${j.listed === j.name ? 'muted' : 'alert'}">${h('in_list', { name: j.listed })}</p>` : ''}${j.email ? `<p class="muted">${bdi(j.email)}</p>` : ''}<small>${h('join_check')}</small>${decide('join', j.id)}`)).join('')
      + p.makeups.map(m => card(`<h2>${h('makeup_k')}</h2><p>${bdi(m.name + ' · ' + m.student)}</p><p class="muted">${bdi(m.course + ' · ' + m.attended)} · ${esc(stamp(m.at))}</p>${decide('makeup', m.id)}`)).join('');
    return head(h('requests')) + waiting + (list.map(r => card(`<h2>${h(r.kind === 'excuse' ? 'excuse_k' : 'objection')} <span class="chip">${h(r.status === 'rejected' ? 'rejected_s' : r.status)}</span></h2><p>${bdi([r.name, r.course, r.item].filter(Boolean).join(' · '))}</p><p>${esc(r.message)}</p>${r.reply ? `<p class="muted">${esc(r.reply)}</p>` : ''}${S.me.role !== 'student' && r.status === 'open'
      ? `<form data-do="answer" data-id="${r.id}">${input('reply')}<div class="row"><button class="primary" value="1">${h('accept')}</button><button class="danger" value="0">${h('decline')}</button></div></form>` : ''}`)).join('') || (waiting ? '' : card(empty('empty_list', 'chat'))));
  },

  async inbox() {
    const list = await call('notes'); if (!list) return '';
    await call('readNotes'); S.me = await call('me') || S.me;
    return head(h('inbox')) + card(list.map(n => `<div class="line ${n.read ? '' : 'unread'}"><span>${esc(t(n.key, n.vars))}<small>${esc(stamp(n.at))}</small></span></div>`).join('') || empty('empty_list', 'bell'));
  },

  async settings() {
    const me = S.me;
    const set = async patch => { if (await call('setPrefs', patch)) { S.me = await call('me'); S.render(); } };
    on.title = f => set({ title: f.title.value });
    on.motivation = b => set({ motivation: b.checked });
    on.mute = b => set({ mute: b.checked });
    on.night = b => { const mode = b.checked ? 'dark' : 'light'; document.documentElement.dataset.mode = mode; store.set('theme', mode); };
    on.password = async f => { try { await S.api.password({ old: f.old.value, password: f.password.value }); f.reset(); toast(t('saved_ok')); } catch (e) { oops(e); } };
    on.erase = async () => { if (await ask(t('erase_confirm'))) { S.api.reset(); S.me = null; restart(); } };
    const check = (act, value, key) => `<label class="check"><input type="checkbox" data-do="${act}" ${value ? 'checked' : ''}> <span>${h(key)}</span></label>`;
    const out = (url, name) => `<a class="line" target="_blank" rel="noopener" href="${url}"><span>${name}</span></a>`;
    return `${head(h('account'))}
    ${card(`<div class="who"><i class="avatar">${esc([...me.name.trim()][0] || '?')}</i><span><strong>${bdi(me.name)}</strong><small>${bdi(me.email || me.id)}</small></span></div>
      <form data-do="title" class="row">${select('title', [['', t('no_title')], ['eng', t('eng')], ['doc', t('doc')]], t('address_as'), me.title)}<button class="primary">${h('save')}</button></form>`)}
    ${card(`<div class="row langs">${[['ar', 'العربية'], ['en', 'English'], ['ru', 'Русский']].map(([l, n]) => `<button data-lang="${l}" class="${S.lang === l ? 'primary' : ''}">${n}</button>`).join('')}</div>
      ${check('night', dark(), 'theme')}${check('motivation', me.motivation, 'show_quote')}${check('mute', me.mute, 'mute')}`)}
    ${card(`<a class="line" href="#/calendar"><span>${h('calendar')}</span></a>${out('https://lms.eru.edu.eg/', 'LMS')}${out('https://sis.eru.edu.eg/', 'SIS')}${out('https://eru.edu.eg/', 'eru.edu.eg')}`, 'flush')}
    ${S.api.password ? card(`<details><summary>${icon('eye')}${h('change_password')}</summary><form data-do="password">${input('old', 'type="password" required autocomplete="current-password" dir="ltr"', t('old_password'))}${input('password', 'type="password" required minlength="8" autocomplete="new-password" dir="ltr"', t('new_password'))}<button class="primary">${h('save')}</button></form></details>`, 'fold') : ''}
    <button class="danger wide" data-logout>${icon('exit')}${h('logout')}</button>
    ${S.api.local ? `<button class="quiet" data-do="erase">${h('erase')}</button>` : ''}
    <p class="fine">${S.api.local ? h('preview_note') + '<br>' : ''}${h('unofficial')}</p>`;
  },
};

// Three places only; everything else opens from the home page.
const links = () => [['', 'home', 'home'], ['chats', 'chats', 'chat', S.me.chats], ['settings', 'account', 'people']];

const dark = () => (document.documentElement.dataset.mode || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark';
const brand = `<a class="brand" href="#/"><b>${icon('cap')}</b><span>ERU <em>ONE</em></span></a>`;
const ROOTS = ['home', 'chats', 'settings', 'chat'];

function frame(body, page) {
  const here = p => (p || 'home') === page;
  const item = ([p, k, i, n]) => `<a href="#/${p}" class="${here(p) ? 'on' : ''}" ${here(p) ? 'aria-current="page"' : ''}><i>${icon(i)}${n ? `<b>${n}</b>` : ''}</i><span>${h(k)}</span></a>`;
  const bell = `<a class="icon btn badge" href="#/inbox" aria-label="${h('inbox')}">${icon('bell')}${S.me.unread ? `<b>${S.me.unread}</b>` : ''}</a>`;
  const back = ROOTS.includes(page) ? '' : `<a class="back noprint" href="#/">${icon('back')}${h('home')}</a>`;
  document.body.classList.toggle('chatting', page === 'chat');
  return `<aside class="side noprint">${brand}<nav>${links().map(item).join('')}</nav></aside><div class="main"><header class="site-head noprint"><div class="wrap">${brand}${S.api.local ? `<span class="chip trial">${h('trial')}</span>` : ''}${bell}</div></header><main class="wrap enter">${back}${body}</main></div><nav class="bar noprint">${links().map(item).join('')}</nav>`;
}

let turn = 0, lastPage = '';
S.open = new Set();
S.render = async function render() {
  const mine = ++turn;
  S.timers.forEach(clearInterval); S.timers = []; stopCamera(); app.onchange = null; delete on.after; dropMap();
  document.documentElement.lang = S.lang; document.documentElement.dir = S.lang === 'ar' ? 'rtl' : 'ltr'; document.title = `ERU ONE · ${t('tagline')}`;
  const [, page = 'home', ...args] = location.hash.split('/'), name = page || 'home';
  const show = html => {
    if (mine !== turn) return;
    const moved = lastPage !== name; lastPage = name;
    app.innerHTML = html; app.classList.toggle('still', !moved);
    if (moved) scrollTo(0, 0);
    on.after?.();
    mountPool();
    if (S.flash) { toast(S.flash); S.flash = null; $('form[data-do=enter] input[name=student]')?.focus(); }
  };
  if (!S.me) {
    document.body.classList.remove('chatting');
    if (name === 'map') return show(`<div class="public"><main class="wrap enter">${mapPage(await S.api.places().catch(() => []), false)}<a class="link" href="#/">${h('login')}</a></main></div>`);
    return show(await gate(name) || `<div class="public"><main class="wrap">${card(empty('server_down', 'alert'))}</main></div>`);
  }
  if (lastPage !== name && S.shellReady) $('main')?.replaceChildren(Object.assign(document.createElement('div'), { className: 'skeleton' }));
  S.me = await call('me') || S.me; if (!S.me) return;
  const view = Object.hasOwn(views, name) ? views[name] : views.home;
  const body = await view(name === 'report' ? args : args[0]);
  if (!S.me) return;
  S.shellReady = true;
  show(frame(body, Object.hasOwn(views, name) ? name : 'home'));
};

on.print = () => print();
app.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.lang) { S.lang = b.dataset.lang; store.set('lang', S.lang); return S.render(); }
  if ('logout' in b.dataset) { await S.api.logout(); S.me = null; S.mode = 'in'; document.getElementById('toast').className = ''; return restart(); }
  if (b.dataset.do) on[b.dataset.do]?.(b, e);
});
app.addEventListener('change', e => { if (e.target.matches('input[data-do]')) on[e.target.dataset.do]?.(e.target, e); });
app.addEventListener('submit', e => { e.preventDefault(); on[e.target.dataset.do]?.(e.target, e); });
// Folded sections stay as the person left them when the page redraws.
app.addEventListener('toggle', e => { const key = e.target.dataset?.fold; if (key) S.open[e.target.open ? 'add' : 'delete'](key); }, true);
addEventListener('hashchange', () => S.render());

export async function boot(backend) {
  S.api = backend;
  const theme = store.get('theme'); if (theme) document.documentElement.dataset.mode = theme;
  intro();
  try { S.me = await S.api.call('me'); } catch { S.me = null; }
  S.render();
}
