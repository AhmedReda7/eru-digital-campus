// Sign in, ask for an account, and get back in after forgetting the password.
import { S, on, t, h, esc, icon, ring, call, go, toast, oops, restart, field, secret, peek, line, langButton, genderPicker, renderKeeping, wear, foot, $, ENGLISH_INPUT } from '../ui.js';
import { NAME, STUDENTS, FIGURE_OF, figureOf } from '../core.js';
import { nameLetters } from '../brand.js';
import { welcome, remember, lastCast } from '../intro.js';
import { portrait, meeting } from '../scene.js';
import { asked } from '../join.js';
import { freshLine } from '../quote.js';
import { asks, contactPicker, toggleWay, waysOpen, waysIn, soonLine } from '../contact.js';
import { appLink } from '../getapp.js';

const title = () => `<h1 class="campus-name" dir="ltr" aria-label="${esc(NAME)}">${nameLetters()}</h1>`;
// On a computer the student and the assistant of the opening stand beside the form.
const broad = matchMedia('(min-width: 960px)');
broad.addEventListener?.('change', () => { if (!S.me && $('.auth')) renderKeeping(); });
let scene = '';
const beside = () => broad.matches ? `<div class="auth-side" aria-hidden="true"><img src="${scene ||= meeting(lastCast())}" alt=""><i></i></div>` : '';
const shell = (body, { back } = {}) => `<div class="auth">
  <header>${back ? `<a class="round back" href="${back}" aria-label="${h('back')}">${icon('back')}</a>` : '<span></span>'}${appLink()}${langButton('pill')}</header>
  ${beside()}<main class="auth-body">${body}</main>${foot()}</div>`;
const email = (value = '') => field('email', t('email'), `type="email" required autocomplete="email" inputmode="email" dir="ltr" value="${esc(value)}"`);

// Runs a sign-in style request with the button busy. What was refused is said on the form.
async function send(form, job) {
  const button = form.querySelector('button.primary');
  if (button.classList.contains('busy')) return;
  button.classList.add('busy');
  try { await job(); } catch (e) { oops(e, form); } finally { button.classList.remove('busy'); }
}
async function enter() {
  S.me = await S.api.call('me'); S.guest = null;
  wear(S.me); freshLine();
  if (S.me.lang !== S.lang) await call('setPrefs', { lang: S.lang });
  document.getElementById('toast').className = '';
  S.day = undefined;
  restart();
  if (S.me.state) remember(S.me); else welcome(S.me);   // the opening waits until they are let in
}

// The admin's own link: whoever holds it writes an email and a password of theirs, once. A link that is used, or too old, says so before anything is typed.
let dead = '';
function owner(token) {
  if (dead === token) return shell(`${ring('lock')}<h1>${h('owner_dead')}</h1><p class="muted center">${h('owner_dead_text')}</p><a class="primary wide" href="#/">${h('to_sign_in')}</a>`);
  S.api.claim({ token }).catch(e => { if (e.code === 'bad_link') { dead = token; S.render(); } });
  on.claim = f => send(f, async () => { await S.api.claim({ token, email: f.email.value, password: f.password.value }); await enter(); });
  return shell(`${ring('lock')}<h1>${h('owner_title')}</h1><p class="muted center">${h('owner_text')}</p>
    <form data-do="claim">${email()}${secret(t('password_new'), 'new-password')}<p class="hint">${h('owner_twin')}</p><button class="primary wide">${h('owner_go')}</button></form>`);
}

export function auth(page, arg) {
  on.peek = peek;
  if (page === 'owner' && arg && S.api.claim) return owner(arg);
  if (page !== 'new') S.guest = null;

  // Without an admin nobody could be let in, so nobody is asked to sign up.
  if (page === 'new' && S.status?.closed) return shell(`${ring('lock')}<h1>${h('new_account')}</h1><p class="muted center">${h('e_closed')}</p>`, { back: '#/' });
  // A doctor is asked for the least: what to call them, and how they sign in.
  if (page === 'new' && (['ta', 'dr'].includes(arg) || (arg === 'student' && STUDENTS))) {
    const dr = arg === 'dr', student = arg === 'student', number = student ? 'studentId' : 'staffId', draft = S.draft?.role === arg ? S.draft : {};   // whoever was refused finds what they wrote
    const { gender, ways } = S.guest = { ...(S.guest || { gender: draft.gender, ways: Object.keys(draft.contacts || {}) }), doctor: dr };
    on.signup = f => send(f, async () => {
      const typed = Object.fromEntries(['gender', 'first', 'name', ...(dr ? [] : [number]), 'email', 'password'].map(k => [k, f.elements[k]?.value]));
      await S.api.signup({ ...typed, ...waysIn(f), role: arg, lang: S.lang });
      S.draft = null;
      await enter();
    });
    // From here on the page itself speaks to a man or to a woman.
    on.gender = async input => { S.guest = { ...S.guest, gender: input.value }; await renderKeeping(); $(`input[value=${input.value}]`).focus({ preventScroll: true }); };
    on.way = b => { toggleWay(b); S.guest.ways = waysOpen(b.closest('form')); };
    const filled = v => v ? `value="${esc(v)}"` : '';
    return shell(`<h1>${h(`new_${arg}`)}</h1>
      <form data-do="signup"><p class="faces-title">${h('gender')}</p>${genderPicker(arg, gender, 'required data-on="gender"')}<p class="hint center">${h('gender_why')}</p>
      ${line('first', t('first_name'), 'required maxlength="40" lang="ar" dir="rtl"', draft.first)}<p class="hint">${h('first_why')}</p>
      ${field('name', t(student ? 'long_name' : 'two_names'), `id="fullName" required maxlength="80" autocomplete="name" ${ENGLISH_INPUT} ${filled(draft.name)}`)}
      ${dr ? '' : `${line(number, t(student ? 'student_id' : 'staff_id'), `required maxlength="20" ${student ? 'inputmode="numeric"' : ''} dir="ltr"`, draft.number)}<p class="hint">${h(student ? 'as_on_card' : 'as_on_card_ta')}</p>`}
      ${email(draft.email)}${secret(t('password_new'), 'new-password')}
      ${dr ? '' : arg === 'ta' && !STUDENTS ? soonLine() : `<p class="faces-title reach-title">${h(asks(arg).title)}</p><p class="hint center">${h(asks(arg).hint)}</p>${contactPicker(arg, draft.contacts, ways)}`}
      <button class="primary wide">${h('create_account')}</button></form>`, { back: '#/new' });
  }
  const inside = name => `<span class="pile" aria-hidden="true">${Object.keys(FIGURE_OF).map(g => `<img src="${portrait(name, figureOf(name, g))}" alt="">`).join('')}</span><strong>${h(name)}</strong>`;
  const role = (name, i) => `<a class="role" href="#/new/${name}" style="--i:${i}">${inside(name)}${icon('next')}</a>`;
  // What is not open yet is there to be seen, and says so.
  on.not_yet = b => { b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); toast(t('e_soon')); };
  const later = (name, i) => `<button class="role soon" data-do="not_yet" data-tip="go_new_${name}" style="--i:${i}">${inside(name)}<em>${h('soon')}</em></button>`;
  if (page === 'new') return shell(`${title()}<h2 class="who">${h('who_are_you')}</h2>${role('dr', 0)}${role('ta', 1)}${STUDENTS ? role('student', 2) : later('student', 2)}`, { back: '#/' });

  // Nothing is mailed. The request shows on the admin's page, and the admin sends a code, which may take a while: so this page can be opened again later.
  if (page === 'forgot') {
    if (arg === 'code') {
      const asked = S.resetEmail;
      on.reset = f => send(f, async () => { await S.api.reset({ email: f.email.value, code: f.code.value, password: f.password.value }); S.resetEmail = S.previewCode = null; await enter(); });
      return shell(`${ring(asked ? 'send' : 'lock')}<h1>${h(asked ? 'asked_title' : 'enter_code')}</h1><p class="muted center">${h(asked ? 'asked_text' : 'enter_code_text')}</p>
        ${S.previewCode ? `<p class="note center">${h('preview_code', { code: S.previewCode })}</p>` : ''}
        <form data-do="reset">${email(asked || '')}${field('code', t('code'), 'required maxlength="6" inputmode="numeric" autocomplete="one-time-code" dir="ltr" class="codebox"')}${secret(t('password_new'), 'new-password')}<button class="primary wide">${h('change_password')}</button></form>`, { back: '#/forgot' });
    }
    on.forgot = f => send(f, async () => { const r = await S.api.forgot({ email: f.email.value }); S.resetEmail = f.email.value.trim(); S.previewCode = r?.code; go('#/forgot/code'); });
    return shell(`${ring('lock')}<h1>${h('forgot_title')}</h1><p class="muted center">${h('forgot_text')}</p><form data-do="forgot">${email()}<button class="primary wide">${h('ask_code')}</button></form>
      <a class="link center" href="#/forgot/code">${h('have_code')}</a>`, { back: '#/' });
  }

  on.login = f => send(f, async () => { await S.api.login({ email: f.email.value, password: f.password.value }); await enter(); });
  return shell(`${title()}
    ${asked() ? `<p class="note center">${h('join_first')}</p>` : ''}
    <form data-do="login">${email()}${secret(t('password'))}<button class="primary wide">${h('login')}</button></form>
    <a class="link center" href="#/forgot">${h('forgot')}</a>
    <a class="wide line" href="#/new">${h('new_account')}</a>`);
}
