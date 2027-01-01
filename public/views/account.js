// Account: reminders, language, WhatsApp, the university's own sites, the look, signing out and deleting the account.
import { sample } from '../net.js';
import { S, on, t, h, esc, icon, bdi, isolate, listed, call, sheet, confirmSheet, restart, topbar, row, face, mode, redress, figurePicker, field, line, celebrate, toast, $, $$, oops } from '../ui.js';
import { setNotify, ringing, tryOne, installSteps } from '../notify.js';
import { onApple, installed } from '../util.js';
import { LANGS } from '../i18n.js';
import { welcome, remember } from '../intro.js';
import { looksSection, paintPhones } from './looks.js';

// Signs out on this device, after a question unless `ask` is false.
export async function signOut(ask = true) {
  if (ask && !await confirmSheet(t('logout_ask'), t('logout'), true)) return;
  try { await S.api.logout(); } catch (e) { return oops(e); }
  S.me = null; remember(null); document.getElementById('toast').className = '';
  if (ask) restart();
}

// The WhatsApp name, or number, others may write to. It can be left out.
function whatsappSheet() {
  const s = sheet(`<h2>${h('whatsapp')}</h2><p class="muted">${h(`whatsapp_why_${S.me.role}`)}</p>
    <form data-do="save" data-tip="save_whatsapp">${line('whatsapp', t('whatsapp_user'), 'maxlength="40" dir="ltr"', S.me.whatsapp)}<button class="primary wide">${h('save')}</button></form>`, {
    save: async f => { if (await call('setPrefs', { whatsapp: f.elements.whatsapp.value })) { s.close(); celebrate(); S.render(); } },
  });
  s.$('textarea').focus();
}

// Deleting says what goes and what stays, then asks for the password.
async function eraseSheet() {
  const ta = S.me.role === 'ta', courses = ta ? await call('courses') : [];
  if (!courses) return;
  const alone = courses.filter(c => c.tas === 1).map(c => isolate(c.name));
  const s = sheet(`<h2>${h('erase_ask')}</h2><p class="muted">${h(ta ? 'erase_ta' : 'erase_student')}</p>
    ${alone.length ? `<p class="note warn">${h('erase_courses', { names: listed(alone) })}</p>` : ''}
    <form data-do="erase" data-tip="erase_yes">${field('password', t('erase_password'), 'type="password" required autocomplete="current-password" dir="ltr"')}
    <button class="wide soft red">${icon('trash')}${h('erase_yes')}</button></form><button class="wide soft" data-close>${h('cancel')}</button>`, {
    erase: async f => {
      try { await S.api.erase({ password: f.elements.password.value }); }
      catch (e) { oops(e); f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake'); return; }
      s.close(); S.me = null; remember(null); toast(t('erased')); restart();
    },
  });
}

// The university's own sites for everyone, and the faculty's two Telegram bots for its students.
const LINKS = [
  { ic: 'cap', title: 'moodle', sub: 'lms.eru.edu.eg', href: 'https://lms.eru.edu.eg' },
  { ic: 'school', title: 'sis', sub: 'sis.eru.edu.eg', href: 'https://sis.eru.edu.eg' },
  { ic: 'book', title: 'bot_material', hint: 'bot_material_hint', href: 'https://t.me/AIERUBot', only: 'student' },
  { ic: 'robot', title: 'bot_faculty', hint: 'bot_faculty_hint', href: 'https://t.me/AI_ERU_BOT', only: 'student' },
];

const MODES = [['light', 'sun', 'light'], ['dark', 'moon', 'dark'], ['', 'device', 'system']];
export async function account() {
  const me = S.me;
  const bell = ringing();
  on.notify = async b => { if (await setNotify(!bell)) S.render(); else b.blur(); };
  on.try = async b => { b.disabled = true; await tryOne(); b.disabled = false; };
  on.steps = () => installSteps();
  on.whatsapp = whatsappSheet;
  on.erase = eraseSheet;
  on.figure = async input => {
    if (!await call('setPrefs', { figure: input.value })) return;
    S.me.figure = input.value;
    welcome(S.me, { again: true });
  };
  on.mode = b => redress('mode', b.dataset.v, b, () => {
    for (const x of $$('.modes button')) { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }
    paintPhones($('.looks'));
  });
  on.after = () => paintPhones($('.looks'));
  // The quotations and the opening can each be turned off for good.
  const flip = async key => { if (!await call('setPrefs', { [key]: !me[key] })) return; S.me = await call('me') || S.me; remember(S.me); S.render(); };
  on.quotes = () => flip('quotes');
  on.intro = () => flip('intro');
  const lever = isOn => `<span class="switch ${isOn ? 'on' : ''}"><i></i></span>`;
  on.logout = () => signOut();
  on.try_net = sample;
  on.wipe = async () => { if (await confirmSheet(t('wipe_ask'), t('wipe'), true)) { S.api.wipe(); S.me = null; remember(null); restart(); } };
  const steps = onApple() && !installed() && !S.api.preview;
  return `${topbar(h('account'))}
    <section class="hero">${face(me, 'xl')}<h2>${bdi(me.name)}</h2><p><bdi dir="ltr">${esc(me.email)}</bdi></p><p class="id"><bdi dir="ltr">${esc(me.studentId || me.staffId)}</bdi></p></section>
    <div class="list">
      ${row({ ic: 'bell', title: h('notifications'), sub: h('notify_hint'), end: lever(bell), attrs: `data-do="notify" data-tip="${bell ? 'bell_on' : 'bell_off'}" role="switch" aria-checked="${bell}"`, i: 0 })}
      ${bell ? row({ ic: 'send', title: h('try_note'), sub: h('try_hint'), end: icon('next'), attrs: 'data-do="try"', i: 1 }) : ''}
      ${steps ? row({ ic: 'device', title: h('ios_title'), sub: h('ios_row'), end: icon('next'), attrs: 'data-do="steps"', i: 1 }) : ''}
      ${row({ ic: 'chat', title: h('whatsapp'), sub: me.whatsapp ? `<bdi dir="ltr">${esc(me.whatsapp)}</bdi>` : h(`whatsapp_add_${me.role}`), end: icon('next'), attrs: 'data-do="whatsapp" data-tip="whatsapp_mine"', i: 2 })}
      ${row({ ic: 'globe', title: h('language'), end: `<em>${esc(LANGS.find(l => l[0] === S.lang)[1])}</em>`, attrs: 'data-do="lang"', i: 2 })}
      ${row({ ic: 'quote', title: h('show_quotes'), sub: h('show_quotes_hint'), end: lever(me.quotes), attrs: `data-do="quotes" data-tip="${me.quotes ? 'quotes_on' : 'quotes_off'}" role="switch" aria-checked="${me.quotes}"`, i: 3 })}
      ${row({ ic: 'play', title: h('show_intro'), sub: h('show_intro_hint'), end: lever(me.intro), attrs: `data-do="intro" data-tip="${me.intro ? 'intro_on' : 'intro_off'}" role="switch" aria-checked="${me.intro}"`, i: 4 })}
    </div>
    <h3 class="section">${h('uni_links')}</h3>
    <div class="list">${LINKS.filter(x => !x.only || x.only === me.role).map((x, i) => row({ ic: x.ic, title: h(x.title), sub: x.hint ? h(x.hint) : `<bdi dir="ltr">${x.sub}</bdi>`, end: icon('out'), tag: 'a', attrs: `href="${x.href}" target="_blank" rel="noopener"`, i })).join('')}</div>
    ${looksSection()}
    <h3 class="section">${h('look')}</h3>
    <div class="modes">${MODES.map(([v, ic, key]) => `<button data-do="mode" data-tip="look_${v || 'system'}" data-v="${v}" class="${mode() === v ? 'on' : ''}" aria-pressed="${mode() === v}">${icon(ic)}<span>${h(key)}</span></button>`).join('')}</div>
    <h3 class="section">${h('your_figure')}</h3>
    ${figurePicker(me.role, me.figure, 'data-on="figure"')}
    <button class="wide soft" data-do="logout">${icon('exit')}${h('logout')}</button>
    <button class="wide soft red" data-do="erase">${icon('trash')}${h('erase')}</button>
    ${S.api.preview ? `<p class="fine">${h('preview_note')}</p><button class="link" data-do="try_net">${h('try_net')}</button><button class="link" data-do="wipe">${h('wipe')}</button>` : ''}
    <p class="fine">${h('unofficial')}</p>`;
}
