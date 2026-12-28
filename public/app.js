// Shell, routing and sign-in. Each page lives in views/.
import { S, on, app, t, h, store, call, ask, toast, oops, card, title, empty, head, field, input, select, stamp, stopCamera, icon, esc, bdi, $ } from './ui.js';
import { home } from './views/home.js';
import { grades, course, myqr, checkin } from './views/study.js';
import { session, gradebook, history, warnings, manage } from './views/teach.js';
import { report } from './views/reports.js';
import { calendar } from './views/planner.js';
import { campus, mapPage, dropMap } from './views/map.js';
import { gameCard } from './game.js';
import { chats, chat, work, hw, quiz, office } from './views/connect.js';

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
    const waiting = p.signups.map(v => card(`<h2>${h('signup_k')}</h2><p>${bdi(v.name + ' · ' + v.id)}</p><small>${h('signup_check')}</small>${decide('signup', v.id)}`)).join('') + p.joins.map(j => card(`<h2>${h('join_k')}</h2><p>${bdi(j.name + ' · ' + j.student)}</p><p class="muted">${bdi(j.course + ' · ' + j.section)}</p><small>${h('join_check')}</small>${decide('join', j.id)}`)).join('')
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
    on.password = async f => { try { await S.api.password({ old: f.old.value, password: f.password.value }); f.reset(); toast(t('saved_ok')); } catch (e) { oops(e); } };
    const check = (act, value, key) => `<label class="check"><input type="checkbox" data-do="${act}" ${value ? 'checked' : ''}> <span>${h(key)}</span></label>`;
    return `${head(h('settings'), bdi(me.name + ' · ' + me.id))}<div class="board">
    ${card(`${title(h('profile'), 'people')}<form data-do="title">${select('title', [['', t('no_title')], ['eng', t('eng')], ['doc', t('doc')]], t('address_as'), me.title)}<button class="primary">${h('save')}</button></form>`)}
    ${card(`${title(h('preferences'), 'gear')}${check('motivation', me.motivation, 'show_quote')}${check('mute', me.mute, 'mute')}<div class="row">${[['ar', 'العربية'], ['en', 'English'], ['ru', 'Русский']].map(([l, n]) => `<button data-lang="${l}" class="${S.lang === l ? 'primary' : ''}">${n}</button>`).join('')}</div>`)}
    ${S.api.password ? card(`${title(h('change_password'), 'eye')}<form data-do="password">${input('old', 'type="password" required autocomplete="current-password" dir="ltr"', t('old_password'))}${input('password', 'type="password" required minlength="8" autocomplete="new-password" dir="ltr"', t('new_password'))}<button>${h('save')}</button></form>`) : ''}</div>`;
  },

  async more() {
    return head(h('more')) + `<div class="tiles">${links().map(([p, k, i, n]) => `<a href="#/${p}"><span>${icon(i)}</span>${h(k)}${n ? `<b>${n}</b>` : ''}</a>`).join('')}</div>`;
  },
};

function links() {
  const me = S.me, first = me.role === 'student' ? [['grades', 'grades', 'chart'], ['myqr', 'myqr', 'qr']] : [];
  return [['', 'home', 'home'], ['chats', 'chats', 'chat', me.chats], ...first, ['office', 'office_hours', 'people'], ['calendar', 'calendar', 'cal'], ['campus', 'campus', 'pin'], ['requests', 'requests', 'check', me.role === 'ta' ? me.waiting : 0], ['inbox', 'inbox', 'bell', me.unread], ['settings', 'settings', 'gear']];
}

const dark = () => (document.documentElement.dataset.mode || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark';
const brand = `<a class="brand" href="#/"><b>${icon('cap')}</b><span>ERU <em>ONE</em></span></a>`;
const tools = () => {
  const next = { ar: ['en', 'EN'], en: ['ru', 'RU'], ru: ['ar', 'ع'] }[S.lang];
  return `<button class="icon" data-lang="${next[0]}" aria-label="${next[0]}">${next[1]}</button><button class="icon" data-theme-toggle aria-label="${h('theme')}">${icon(dark() ? 'sun' : 'moon')}</button>${S.me ? `<button class="icon" data-logout aria-label="${h('logout')}">${icon('exit')}</button>` : ''}`;
};
const top = () => `<header class="site-head noprint"><div class="wrap">${brand}${S.me ? `<a class="icon btn badge" href="#/inbox" aria-label="${h('inbox')}">${icon('bell')}${S.me.unread ? `<b>${S.me.unread}</b>` : ''}</a>` : ''}${tools()}</div></header>${S.api.local ? `<p class="note noprint">${h('preview_note')}</p>` : ''}`;
const footer = () => `<footer class="noprint">${h('unofficial')}</footer>`;

function frame(body, page) {
  const here = p => (p || 'home') === page;
  const item = ([p, k, i, n]) => `<a href="#/${p}" class="${here(p) ? 'on' : ''}" ${here(p) ? 'aria-current="page"' : ''}><i>${icon(i)}${n ? `<b>${n}</b>` : ''}</i><span>${h(k)}</span></a>`;
  const all = links();
  const pick = k => all.find(x => x[0] === k);
  const bar = [...(S.me.role === 'student' ? ['', 'chats', 'grades', 'myqr'] : ['', 'chats', 'requests', 'office']).map(pick), ['more', 'more', 'grid']];
  document.body.classList.toggle('chatting', page === 'chat');
  return `<aside class="side noprint">${brand}<nav>${all.map(item).join('')}</nav></aside><div class="main">${top()}<main class="wrap enter">${body}</main>${footer()}</div><nav class="bar noprint">${bar.map(item).join('')}</nav>`;
}

async function publicView(page) {
  let status; try { status = await S.api.status(); } catch { return `<main class="wrap">${card(empty('server_down', 'alert'))}</main>`; }
  S.role = page === 'activate' ? 'student' : S.role || 'student'; S.mode ||= 'in';
  const enterWith = fn => async f => {
    try { await fn(Object.fromEntries(new FormData(f))); S.me = await S.api.call('me'); if (!location.hash.startsWith('#/checkin/')) location.hash = ''; S.render(); }
    catch (x) { oops(x); }
  };
  const sendWith = fn => async f => { try { await fn(Object.fromEntries(new FormData(f))); f.reset(); toast(t('request_sent')); } catch (x) { oops(x); } };
  on.join = sendWith(v => S.api.join(v)); on.tasignup = sendWith(v => S.api.taSignup(v));
  on.setup = enterWith(S.api.setup); on.login = enterWith(S.api.login); if (S.api.activate) on.activate = enterWith(S.api.activate);
  on.role = b => { S.role = b.dataset.v; if (location.hash.length > 2) location.hash = ''; else S.render(); };
  on.mode = b => { S.mode = b.dataset.v; S.render(); };
  on.demo = async b => { if (!await S.api.demo(b.dataset.v)) return toast(t('empty_list'), true); S.me = await S.api.call('me'); location.hash = ''; S.render(); };
  on.reseed = () => { S.api.seed(); S.render(); };
  on.erase = async () => { if (await ask(t('erase_confirm'))) { S.api.reset(); S.render(); } };
  on.as = async b => { await S.api.login({ user: b.dataset.id }); S.me = await S.api.call('me'); location.hash = ''; S.render(); };

  const ta = S.role === 'ta', local = S.api.local;
  const pass = auto => field(t(auto === 'new-password' ? 'new_password' : 'password'), `<input name="password" type="password" required minlength="8" autocomplete="${auto}" dir="ltr">`);
  const userField = label => field(t(label), `<input name="user" required dir="ltr" autocomplete="username"${label === 'student_id' ? ' inputmode="numeric"' : ''}>`);
  const tile = (role, label, iconName) => `<button type="button" class="role ${S.role === role ? 'on' : ''}" data-do="role" data-v="${role}" aria-pressed="${S.role === role}"><span>${icon(iconName)}</span><b>${h(label)}</b></button>`;
  let form;
  if (status.setup) form = `<h2>${h('setup')}</h2><form data-do="setup">${local ? input('name', 'required maxlength="80"', t('your_name'))
    : `${input('key', 'required autocomplete="off" dir="ltr"', t('setup_key'))}${input('name', 'required maxlength="80"', t('your_name'))}${userField('staff_id')}${pass('new-password')}`}<button class="primary">${h('create')}</button></form>${local ? `<button class="quiet" data-do="reseed">${h('load_demo')}</button>` : ''}`;
  else if (page === 'activate') form = `<h2>${h('activate')}</h2><form data-do="activate">${userField('user')}${field(t('act_code'), '<input name="code" required dir="ltr" autocomplete="one-time-code" maxlength="8">')}${pass('new-password')}<button class="primary">${h('activate')}</button></form><a class="link" href="#/">${h('login')}</a>`;
  else {
    const tabs = `<div class="tabs">${[['in', 'login'], ['new', 'new_account']].map(([v, k]) => `<button type="button" class="${S.mode === v ? 'on' : ''}" data-do="mode" data-v="${v}" aria-pressed="${S.mode === v}">${h(k)}</button>`).join('')}</div>`;
    let body;
    if (S.mode === 'new') body = ta
      ? `<form data-do="tasignup">${input('name', 'required maxlength="80"', t('your_name'))}${userField('username')}${local ? '' : pass('new-password')}<button class="primary">${h('send')}</button></form>`
      : `<form data-do="join">${input('code', 'required dir="ltr" maxlength="7" autocomplete="off"', t('section_code'))}${input('name', 'required maxlength="80"', t('your_name'))}${userField('student_id')}${local ? '' : pass('new-password')}<button class="primary">${h('send')}</button></form>`;
    else if (local) body = `<button class="primary wide shine" data-do="demo" data-v="${S.role}">${h('try_it')}</button>
      <details><summary>${h('other_account')}</summary>${S.api.accounts().filter(a => a.role === S.role).map(a => `<button class="account" data-do="as" data-id="${esc(a.id)}">${bdi(a.name)}<small>${bdi(a.id)}</small></button>`).join('')}<button class="quiet" data-do="erase">${h('erase')}</button></details>`;
    else body = `<form data-do="login">${userField(ta ? 'username' : 'student_id')}${pass('current-password')}<button class="primary shine">${h('login')}</button></form>${ta ? '' : `<a class="link" href="#/activate">${h('have_code')}</a>`}`;
    form = `<div class="roles">${tile('ta', 'ta', 'people')}${tile('student', 'student', 'cap')}</div>${tabs}<div class="swap">${body}</div>`;
  }
  const floats = ['cap', 'book', 'qr', 'chat', 'spark', 'check'].map((n, i) => `<i style="--i:${i}">${icon(n)}</i>`).join('');
  return `<section class="hero"><div class="floats" aria-hidden="true">${floats}</div><div class="wrap enter"><h1>ERU <em>ONE</em></h1><p class="tag">${h('tagline')}</p></div></section>
    <main class="wrap enter narrow">${card(form, 'lift')}${gameCard()}</main>`;
}

let turn = 0, lastPage = '';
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
    if (S.flash) { toast(S.flash); S.flash = null; $('form[data-do=enter] input[name=student]')?.focus(); }
  };
  if (!S.me) {
    const body = name === 'map' ? `<main class="wrap enter">${mapPage(await S.api.places().catch(() => []), false)}<a class="link" href="#/">${h('login')}</a></main>` : await publicView(name);
    return show(`<div class="public">${top()}${body}${footer()}</div>`);
  }
  if (lastPage !== name && S.shellReady) $('main')?.replaceChildren(Object.assign(document.createElement('div'), { className: 'skeleton' }));
  S.me = await call('me') || S.me; if (!S.me) return;
  const view = Object.hasOwn(views, name) ? views[name] : views.home;
  const body = await view(name === 'report' ? args : args[0]);
  if (!S.me) return;
  S.shellReady = true;
  show(frame(body, name));
};

on.print = () => print();
app.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.lang) { S.lang = b.dataset.lang; store.set('lang', S.lang); return S.render(); }
  if ('themeToggle' in b.dataset) { const mode = dark() ? 'light' : 'dark'; document.documentElement.dataset.mode = mode; store.set('theme', mode); return S.render(); }
  if ('logout' in b.dataset) { await S.api.logout(); S.me = null; document.getElementById('toast').className = ''; location.hash = ''; return S.render(); }
  if (b.dataset.do) on[b.dataset.do]?.(b, e);
});
app.addEventListener('change', e => { if (e.target.matches('input[data-do]')) on[e.target.dataset.do]?.(e.target, e); });
app.addEventListener('submit', e => { e.preventDefault(); on[e.target.dataset.do]?.(e.target, e); });
addEventListener('hashchange', () => S.render());

export async function boot(backend) {
  S.api = backend;
  const theme = store.get('theme'); if (theme) document.documentElement.dataset.mode = theme;
  try { S.me = await S.api.call('me'); } catch { S.me = null; }
  S.render();
}
