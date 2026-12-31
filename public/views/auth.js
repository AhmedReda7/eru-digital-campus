// Sign in, create an account, and get back in after forgetting the password.
import { S, on, t, h, esc, icon, call, go, oops, restart, field, pick, store, figurePicker, credit, ENGLISH_INPUT } from '../ui.js';
import { NAME } from '../core.js';
import { LANGS } from '../i18n.js';
import { nameLetters } from '../brand.js';
import { welcome } from '../intro.js';

const title = () => `<h1 class="campus-name" dir="ltr" aria-label="${esc(NAME)}">${nameLetters()}</h1>`;
const shell = (body, { back } = {}) => `<div class="auth">
  <header>${back ? `<a class="round back" href="${back}" aria-label="${h('back')}">${icon('back')}</a>` : '<span></span>'}<button class="pill" data-do="lang">${icon('globe')}${esc(LANGS.find(l => l[0] === S.lang)[1])}</button></header>
  <main class="auth-body">${body}</main>${credit()}</div>`;
const password = (label = t('password'), auto = 'current-password') => `<div class="secret">${field('password', label, `type="password" required minlength="8" autocomplete="${auto}" dir="ltr"`)}<button type="button" class="peek" data-do="peek" aria-label="${h('show_password')}">${icon('eye')}</button></div>`;
const email = () => field('email', t('email'), 'type="email" required autocomplete="email" inputmode="email" dir="ltr"');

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
  welcome(S.me);
}

export function auth(page, arg) {
  on.lang = async () => {
    const lang = await pick(t('language'), LANGS, S.lang);
    if (lang) { S.lang = lang; store.set('lang', lang); S.render(); }
  };
  on.peek = b => { const input = b.parentElement.querySelector('input'); input.type = input.type === 'password' ? 'text' : 'password'; b.classList.toggle('on'); };

  // On the real site assistant accounts need a code; without one set, they stay closed.
  if (page === 'new' && arg === 'ta' && S.status?.taClosed) return shell(`<div class="lead"><i>${icon('lock')}</i></div><h1>${h('new_ta')}</h1><p class="muted center">${h('e_ta_closed')}</p>`, { back: '#/new' });
  if (page === 'new' && (arg === 'ta' || arg === 'student')) {
    on.signup = f => send(f, async () => {
      await S.api.signup({ role: arg, name: f.elements.name.value, studentId: f.elements.studentId?.value, figure: f.elements.figure.value, email: f.email.value, password: f.password.value, taCode: f.elements.taCode?.value, lang: S.lang });
      await enter();
    });
    return shell(`<h1>${h(arg === 'ta' ? 'new_ta' : 'new_student')}</h1>
      <form data-do="signup"><p class="faces-title">${h('your_figure')}</p>${figurePicker('', 'required')}${field('name', t('full_name'), `required maxlength="80" autocomplete="name" ${ENGLISH_INPUT}`)}
      ${arg === 'student' ? field('studentId', t('student_id'), 'required maxlength="20" inputmode="numeric" autocomplete="off" dir="ltr"') : ''}
      ${email()}${arg === 'ta' ? `<p class="hint">${h('ta_google')}</p>` : ''}${password(t('password_new'), 'new-password')}
      ${arg === 'ta' && S.status?.taCode ? field('taCode', t('ta_code'), 'required autocomplete="off" dir="ltr"') : ''}
      <button class="primary wide">${h('create_account')}</button></form>`, { back: '#/new' });
  }
  if (page === 'new') return shell(`${title()}<h2 class="ask">${h('who_are_you')}</h2>
    <a class="role" href="#/new/ta" style="--i:0"><i>${icon('board')}</i><strong>${h('ta')}</strong>${icon('next')}</a>
    <a class="role alt" href="#/new/student" style="--i:1"><i>${icon('cap')}</i><strong>${h('student')}</strong>${icon('next')}</a>`, { back: '#/' });

  if (page === 'forgot') {
    if (S.status && !S.status.mail) return shell(`<div class="lead"><i>${icon('lock')}</i></div><h1>${h('forgot_title')}</h1><p class="muted center">${h('forgot_off')}</p>`, { back: '#/' });
    if (arg === 'code' && S.resetEmail) {
      on.reset = f => send(f, async () => { await S.api.reset({ email: S.resetEmail, code: f.code.value, password: f.password.value }); S.resetEmail = S.previewCode = null; await enter(); });
      return shell(`<h1>${h('enter_code')}</h1><p class="muted center">${h('code_sent', { email: S.resetEmail })}</p>
        ${S.previewCode ? `<p class="note">${h('preview_code', { code: S.previewCode })}</p>` : ''}
        <form data-do="reset">${field('code', t('code'), 'required maxlength="6" inputmode="numeric" autocomplete="one-time-code" dir="ltr" class="codebox"')}${password(t('password_new'), 'new-password')}<button class="primary wide">${h('change_password')}</button></form>`, { back: '#/forgot' });
    }
    on.forgot = f => send(f, async () => { const r = await S.api.forgot({ email: f.email.value }); S.resetEmail = f.email.value.trim(); S.previewCode = r?.code; go('#/forgot/code'); });
    return shell(`<div class="lead"><i>${icon('lock')}</i></div><h1>${h('forgot_title')}</h1><p class="muted center">${h('forgot_text')}</p><form data-do="forgot">${email()}<button class="primary wide">${h('send_code')}</button></form>`, { back: '#/' });
  }

  on.login = f => send(f, async () => { await S.api.login({ email: f.email.value, password: f.password.value }); await enter(); });
  on.demo = b => { const who = S.api.demo(b.dataset.v), f = document.querySelector('form[data-do=login]'); f.email.value = who.email; f.password.value = who.pass; };
  return shell(`${title()}
    <form data-do="login">${email()}${password()}<button class="primary wide">${h('login')}</button></form>
    <a class="link center" href="#/forgot">${h('forgot')}</a>
    ${S.api.demo ? `<div class="trial"><small>${h('trial')}</small><button class="pill" data-do="demo" data-v="ta">${h('ta')}</button><button class="pill" data-do="demo" data-v="student">${h('student')}</button></div>` : ''}
    <footer><span>${h('no_account')}</span> <a href="#/new">${h('new_account')}</a></footer>
    <p class="fine">${h('unofficial')}</p>`);
}
