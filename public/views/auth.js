// Sign in, ask for an account, and get back in after forgetting the password.
import { S, on, t, h, esc, icon, ring, call, go, oops, restart, field, pick, store, figurePicker, foot, ENGLISH_INPUT } from '../ui.js';
import { NAME, FIGURES } from '../core.js';
import { LANGS } from '../i18n.js';
import { nameLetters } from '../brand.js';
import { welcome, remember } from '../intro.js';
import { portrait } from '../scene.js';

const title = () => `<h1 class="campus-name" dir="ltr" aria-label="${esc(NAME)}">${nameLetters()}</h1>`;
const shell = (body, { back } = {}) => `<div class="auth">
  <header>${back ? `<a class="round back" href="${back}" aria-label="${h('back')}">${icon('back')}</a>` : '<span></span>'}<button class="pill" data-do="lang">${icon('globe')}${esc(LANGS.find(l => l[0] === S.lang)[1])}</button></header>
  <main class="auth-body">${body}</main>${foot()}</div>`;
const password = (label = t('password'), auto = 'current-password') => `<div class="secret">${field('password', label, `type="password" required minlength="8" autocomplete="${auto}" dir="ltr"`)}<button type="button" class="peek" data-do="peek" aria-label="${h('show_password')}">${icon('eye')}</button></div>`;
const email = (value = '') => field('email', t('email'), `type="email" required autocomplete="email" inputmode="email" dir="ltr" value="${esc(value)}"`);

// Runs a sign-in style request with the button busy, and shakes the form if it is refused.
async function send(form, job) {
  const button = form.querySelector('button.primary');
  if (button.classList.contains('busy')) return;
  button.classList.add('busy');
  try { await job(); }
  catch (e) { oops(e); form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake'); }
  finally { button.classList.remove('busy'); }
}
async function enter() {
  S.me = await S.api.call('me');
  if (S.me.lang !== S.lang) await call('setPrefs', { lang: S.lang });
  document.getElementById('toast').className = '';
  S.day = undefined;
  restart();
  if (S.me.state) remember(S.me); else welcome(S.me);   // the opening waits until they are let in
}

export function auth(page, arg) {
  on.lang = async () => {
    const lang = await pick(t('language'), LANGS, S.lang);
    if (lang) { S.lang = lang; store.set('lang', lang); S.render(); }
  };
  on.peek = b => { const input = b.parentElement.querySelector('input'); input.type = input.type === 'password' ? 'text' : 'password'; b.innerHTML = icon(input.type === 'password' ? 'eye' : 'eye_off'); };

  // Without an admin nobody could be let in, so nobody is asked to sign up.
  if (page === 'new' && S.status?.closed) return shell(`${ring('lock')}<h1>${h('new_account')}</h1><p class="muted center">${h('e_closed')}</p>`, { back: '#/' });
  if (page === 'new' && (arg === 'ta' || arg === 'student')) {
    const number = arg === 'ta' ? 'staffId' : 'studentId', draft = S.draft?.role === arg ? S.draft : {};   // whoever was refused finds what they wrote
    on.signup = f => send(f, async () => {
      await S.api.signup({ role: arg, name: f.elements.name.value, [number]: f.elements[number].value, figure: f.elements.figure.value, email: f.email.value, password: f.password.value, lang: S.lang });
      S.draft = null;
      await enter();
    });
    const filled = v => v ? `value="${esc(v)}"` : '';
    return shell(`<h1>${h(arg === 'ta' ? 'new_ta' : 'new_student')}</h1>
      <form data-do="signup"><p class="faces-title">${h('your_figure')}</p>${figurePicker(arg, draft.figure, 'required')}
      <p class="hint center">${h('as_on_card')}</p>
      ${field('name', t('full_name'), `id="fullName" required maxlength="80" autocomplete="name" ${ENGLISH_INPUT} ${filled(draft.name)}`)}
      ${field(number, t(arg === 'ta' ? 'staff_id' : 'student_id'), `required maxlength="20" ${arg === 'student' ? 'inputmode="numeric"' : ''} autocomplete="off" dir="ltr" ${filled(draft.number)}`)}
      ${email(draft.email)}${arg === 'ta' ? `<p class="hint">${h('ta_google')}</p>` : ''}${password(t('password_new'), 'new-password')}
      <button class="primary wide">${h('create_account')}</button></form>`, { back: '#/new' });
  }
  const role = (name, i) => `<a class="role" href="#/new/${name}" style="--i:${i}"><span class="pile" aria-hidden="true">${FIGURES.map(f => `<img src="${portrait(name, f)}" alt="">`).join('')}</span><strong>${h(name)}</strong>${icon('next')}</a>`;
  if (page === 'new') return shell(`${title()}<h2 class="who">${h('who_are_you')}</h2>${role('ta', 0)}${role('student', 1)}`, { back: '#/' });

  if (page === 'forgot') {
    if (S.status && !S.status.mail) return shell(`${ring('lock')}<h1>${h('forgot_title')}</h1><p class="muted center">${h('forgot_off')}</p>`, { back: '#/' });
    if (arg === 'code' && S.resetEmail) {
      on.reset = f => send(f, async () => { await S.api.reset({ email: S.resetEmail, code: f.code.value, password: f.password.value }); S.resetEmail = S.previewCode = null; await enter(); });
      return shell(`<h1>${h('enter_code')}</h1><p class="muted center">${h('code_sent', { email: S.resetEmail })}</p>
        ${S.previewCode ? `<p class="note">${h('preview_code', { code: S.previewCode })}</p>` : ''}
        <form data-do="reset">${field('code', t('code'), 'required maxlength="6" inputmode="numeric" autocomplete="one-time-code" dir="ltr" class="codebox"')}${password(t('password_new'), 'new-password')}<button class="primary wide">${h('change_password')}</button></form>`, { back: '#/forgot' });
    }
    on.forgot = f => send(f, async () => { const r = await S.api.forgot({ email: f.email.value }); S.resetEmail = f.email.value.trim(); S.previewCode = r?.code; go('#/forgot/code'); });
    return shell(`${ring('lock')}<h1>${h('forgot_title')}</h1><p class="muted center">${h('forgot_text')}</p><form data-do="forgot">${email()}<button class="primary wide">${h('send_code')}</button></form>`, { back: '#/' });
  }

  on.login = f => send(f, async () => { await S.api.login({ email: f.email.value, password: f.password.value }); await enter(); });
  on.demo = b => { const who = S.api.demo(b.dataset.v), f = document.querySelector('form[data-do=login]'); f.email.value = who.email; f.password.value = who.pass; };
  return shell(`${title()}
    <form data-do="login">${email()}${password()}<button class="primary wide">${h('login')}</button></form>
    <a class="link center" href="#/forgot">${h('forgot')}</a>
    ${S.api.demo ? `<div class="trial"><small>${h('trial')}</small><button class="pill" data-do="demo" data-v="ta">${h('ta')}</button><button class="pill" data-do="demo" data-v="student">${h('student')}</button><button class="pill" data-do="demo" data-v="admin">${h('admin')}</button></div>` : ''}
    <a class="wide line" href="#/new">${h('new_account')}</a>
    <p class="fine">${h('unofficial')}</p>`);
}
