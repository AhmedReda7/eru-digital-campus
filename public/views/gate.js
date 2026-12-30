// Everything before sign-in: email and password first; creating an account is one tap away.
import { S, on, t, h, toast, oops, restart, card, field, input, icon, esc, $ } from '../ui.js';
import { pool } from '../pool.js';

const mail = () => field(t('email'), '<input name="email" type="email" required autocomplete="username" inputmode="email" dir="ltr">');
const pass = fresh => `<label>${h(fresh ? 'new_password' : 'password')}<span class="peek"><input name="password" type="password" required minlength="8" autocomplete="${fresh ? 'new-password' : 'current-password'}" dir="ltr"><button type="button" class="icon" data-do="peek" aria-pressed="false" aria-label="${h('show_password')}">${icon('eye')}</button></span></label>`;
const newPass = () => `${pass(true)}<small>${h('new_password_hint')}</small>`;
const to = (mode, key, cls = 'link') => `<button type="button" class="${cls}" data-do="mode" data-v="${mode}">${h(key)}</button>`;

const screens = {
  setup: local => `<h2>${h('setup')}</h2><form data-do="setup">${local ? '' : input('key', 'required autocomplete="off" dir="ltr"', t('setup_key'))}${input('name', 'required maxlength="80"', t('your_name'))}${mail()}${newPass()}<button class="primary wide">${h('create')}</button></form>${local ? `<button class="link" data-do="reseed">${h('load_demo')}</button>` : ''}`,
  activate: () => `<h2>${h('activate')}</h2><p class="muted">${h('activate_hint')}</p><form data-do="activate">${input('user', 'required dir="ltr" autocomplete="off"')}${field(t('act_code'), '<input name="code" required dir="ltr" autocomplete="one-time-code" maxlength="8">')}${mail()}${newPass()}<button class="primary wide">${h('activate')}</button></form><a class="link" href="#/">${h('have_account')}</a>`,
  sent: () => `<div class="sent"><span>${icon('check')}</span><h2>${h('sent_title')}</h2><p class="muted">${h('sent_body')}</p></div>${to('in', 'ok', 'primary wide')}`,
  new: () => {
    const ta = S.role === 'ta';
    const box = (role, iconName) => `<button type="button" class="role ${S.role === role ? 'on' : ''}" data-do="role" data-v="${role}" aria-pressed="${S.role === role}"><span>${icon(iconName)}</span><b>${h(role)}</b></button>`;
    return `<h2>${h('new_account')}</h2><div class="roles">${box('student', 'cap')}${box('ta', 'people')}</div>
    ${ta ? `<form data-do="tasignup" class="swap">${input('name', 'required maxlength="80"', t('your_name'))}${mail()}${newPass()}<button class="primary wide">${h('send')}</button><small>${h('ta_hint')}</small></form>`
      : `<form data-do="join" class="swap">${input('code', 'required dir="ltr" maxlength="7" autocomplete="off"', t('section_code'))}${input('name', 'required maxlength="80"', t('your_name'))}${input('user', 'required dir="ltr" inputmode="numeric" autocomplete="off"', t('student_id'))}${mail()}${newPass()}<button class="primary wide">${h('send')}</button><small>${h('join_hint')}</small></form>`}
    ${to('in', 'have_account')}`;
  },
  in: local => `<form data-do="login">${mail()}${pass()}<button class="primary wide">${h('login')}</button></form>
    ${to('new', 'create_account_q')}
    ${S.api.activate ? `<a class="link soft" href="#/activate">${h('forgot')}</a>` : ''}
    ${local ? `<div class="try"><span>${h('try_as')}</span><button type="button" data-do="demo" data-v="student">${h('student')}</button><button type="button" data-do="demo" data-v="ta">${h('ta')}</button></div>` : ''}`,
};

export async function gate(page) {
  let status;
  try { status = await S.api.status(); } catch { return null; }
  S.mode ||= 'in'; S.role ||= 'student';

  const values = f => Object.fromEntries(new FormData(f));
  const enter = fn => async f => {
    try { await fn(values(f)); document.getElementById('toast').className = ''; S.me = await S.api.call('me'); S.mode = 'in'; if (location.hash.startsWith('#/checkin/')) S.render(); else restart(); }
    catch (e) { oops(e); }
  };
  const register = fn => async f => { try { await fn(values(f)); S.mode = 'sent'; S.render(); } catch (e) { oops(e); } };
  on.setup = enter(v => S.api.setup(v));
  on.login = enter(v => S.api.login(v));
  on.activate = enter(v => S.api.activate(v));
  on.join = register(v => S.api.join(v));
  on.tasignup = register(v => S.api.taSignup(v));
  on.role = b => { S.role = b.dataset.v; S.render(); };
  on.mode = b => { S.mode = b.dataset.v; restart(); };
  on.peek = b => {
    const field = b.previousElementSibling, show = field.type === 'password';
    field.type = show ? 'text' : 'password'; b.setAttribute('aria-pressed', show);
  };
  // The preview fills in a trial account, so signing in can be tried as it really works.
  on.demo = b => {
    const account = S.api.demo(b.dataset.v);
    if (!account) return toast(t('empty_list'), true);
    $('input[name=email]').value = account.email; $('input[name=password]').value = account.password;
    $('form[data-do=login] .primary').focus();
  };
  on.reseed = () => { S.api.seed(); S.render(); };

  const local = S.api.local;
  const screen = status.setup ? 'setup' : page === 'activate' && S.api.activate ? 'activate' : S.mode;
  const next = { ar: ['en', 'EN'], en: ['ru', 'RU'], ru: ['ar', 'ع'] }[S.lang];
  return `<div class="gate">
    <button class="icon gate-lang" data-lang="${next[0]}" aria-label="${next[0]}">${next[1]}</button>
    <main class="wrap enter narrow">
      <div class="gate-brand"><b>${icon('cap')}</b><h1 dir="ltr">ERU ONE</h1><p class="muted">${h('tagline')}</p></div>
      ${card((screens[screen] || screens.in)(local))}
      <p class="fine">${local ? esc(t('preview_note')) + '<br>' : ''}${h('unofficial')}</p>
    </main>
    ${pool()}</div>`;
}
