// Account: reminders, language, how to be reached, the university's own sites, the look, signing out and deleting the account.
import { sample } from '../net.js';
import { S, on, t, h, store, serious, still, esc, icon, bdi, hail, myself, nameHead, ENGLISH_INPUT, named, isolate, listed, howMany, call, sheet, confirmSheet, restart, topbar, row, courseTile, face, genderPicker, field, secret, peek, line, celebrate, toast, $, oops } from '../ui.js';
import { setNotify, ringing, tryOne, installSteps } from '../notify.js';
import { onApple, installed, winterOf } from '../util.js';
import { LANGS, WORDS, spokenTo, called } from '../i18n.js';
import { STUDENTS, kindOf, calledBy } from '../core.js';
import { remember } from '../intro.js';
import { freshLine } from '../quote.js';
import { downloadExcel } from '../files.js';
import { excelSheet } from './excel.js';
import { asks, contactPicker, toggleWay, waysIn, waysNamed } from '../contact.js';
import { photoButton, photoSheet } from '../photo.js';
import { looksSection, paintPhones, modes, setMode } from './looks.js';

// Signs out on this device, after a question unless `ask` is false.
export async function signOut(ask = true) {
  if (ask && !await confirmSheet(t('logout_ask'), t('logout'), true)) return;
  try { await S.api.logout(); } catch (e) { return oops(e); }
  S.me = null; remember(null); document.getElementById('toast').className = '';
  if (ask) restart();
}

// How others may write to them: five ways to pick from, and all of it can be left out.
function reachSheet() {
  const { role, contacts } = S.me, { title, hint } = asks(role);
  const s = sheet(`<h2>${h(title)}</h2><p class="muted">${h(hint)}</p>
    <form data-do="save" data-tip="save_reach">${contactPicker(role, contacts)}<button class="primary wide">${h('save')}</button></form>`, {
    way: toggleWay,
    save: async f => { if (await call('setPrefs', waysIn(f), f)) { s.close(); celebrate(); S.render(); } },
  });
}

// Their name as it is written in English.
function nameSheet() {
  const { role, name } = S.me, ta = role === 'ta';
  const s = sheet(`<h2>${h('my_name')}</h2><form data-do="save" data-tip="save_name">
    ${line('name', t(ta ? 'two_names' : 'long_name'), `id="fullName" required maxlength="80" ${ENGLISH_INPUT}`, name)}<p class="hint">${h(`my_name_${kindOf(S.me)}`)}</p>
    <button class="primary wide">${h('save')}</button></form>`, {
    save: async f => {
      if (!await call('setPrefs', { name: f.elements.name.value }, f)) return;
      s.close(); celebrate(); S.render();
    },
  });
  s.$('textarea').focus();
}

// An assistant's ID. A student's is what brings their grades to them, so it has no such sheet.
function idSheet() {
  const s = sheet(`<h2>${h('my_id')}</h2><form data-do="save" data-tip="save_id">
    ${line('staffId', t('staff_id'), 'required maxlength="20" dir="ltr"', S.me.staffId)}<p class="hint">${h('my_id_ta')}</p>
    <button class="primary wide">${h('save')}</button></form>`, {
    save: async f => {
      if (!await call('setPrefs', { staffId: f.elements.staffId.value }, f)) return;
      s.close(); celebrate(); S.render();
    },
  });
  s.$('textarea').focus();
}

// What the site calls someone, and whether it speaks to a man or to a woman. Settles once the sheet is closed.
// An assistant says more, one question after another: the title before the name or none, and whether the site says «حضرتك». `from` is the question it begins with.
export const callSheet = (from = 'who') => new Promise(done => {
  const { gender, first } = S.me, more = S.me.role === 'ta' && !S.me.doctor;
  let pick = S.me.call ? { ...S.me.call } : { title: '', sir: false };
  const named = title => esc(called(S.lang, { ...spokenTo(S.me, S.lang), call: { title, word: pick.word } })), plainName = () => named('');
  const steps = {
    who: () => `<h2>${h('call_ask')}</h2><p class="muted">${h('call_text')}</p>
      <form data-do="save" data-tip="save_call">${genderPicker(kindOf(S.me), S.me.gender || gender, 'required')}
      ${line('first', t('first_name'), 'required maxlength="40" lang="ar" dir="rtl"', S.me.first || first)}<p class="hint">${h('first_why')}</p>
      <button class="primary wide">${h(more ? 'call_next' : 'save')}</button></form>`,
    title: () => `<h2>${h('call_ask')}</h2><p class="muted">${h('call_title_ask')}</p>
      <div class="list">${Object.keys(WORDS).map((k, i) => row({ title: named(k), end: icon(S.me.call?.title === k ? 'check' : 'next'), attrs: `data-do="call_title" data-v="${k}"`, i })).join('')}${row({ title: h('call_other'), end: icon(S.me.call?.title === 'other' ? 'check' : 'next'), attrs: 'data-do="call_other"', i: 3 })}</div>
      <button class="wide soft" data-do="call_none">${h('call_none')}</button>`,
    other: () => `<h2>${h('call_other')}</h2><form data-do="call_word">${line('word', t('call_word'), 'required maxlength="20"', pick.word)}<p class="hint">${h('call_word_hint')}</p>
      <button class="primary wide">${h('call_next')}</button></form><button class="wide soft" data-do="call_back">${h('back')}</button>`,
    bare: () => `<h2>${h('call_bare')}</h2><p class="say-big">${h('call_no_way')}</p><p class="muted center">${h('call_sure')}</p>
      <button class="wide primary" data-do="call_title" data-v="eng">${h('call_fine')} ${named('eng')}</button><button class="wide soft" data-do="call_plain">${h('call_just')} ${plainName()}</button>`,
    sir: () => `<h2>${h('call_sir_ask')}</h2><p class="note center">${esc(t('call_sir_eg', {}, { ...spokenTo(S.me, S.lang), call: { ...pick, sir: true } }))}</p>
      <button class="wide primary" data-do="call_sir">${icon('check')}${h('call_sir')}</button><button class="wide soft" data-do="call_nosir">${h('call_nosir')}</button><button class="link" data-do="call_back">${h('back')}</button>`,
  };
  steps.humble = () => `<h2>${h('call_humble')}</h2><p class="say-big">${esc(`${hail()} ${myself()}`)}</p><button class="wide primary" data-close>${h('done')}</button>`;
  const show = step => { s.set(steps[step]()); s.$('textarea[name=word]')?.focus(); };
  const again = async () => { S.me = await call('me') || S.me; remember(S.me); };
  const finish = sir => async b => {
    b.disabled = true; const r = await call('setPrefs', { call: { ...pick, sir } }); b.disabled = false;
    if (!r) return;
    await again(); S.render();
    if (sir) { s.close(); celebrate(`${hail()} ${myself()}`); } else show('humble');
  };
  const choose = title => { pick = { ...pick, title }; show('sir'); };
  const s = sheet(steps[more ? from : 'who'](), {
    save: async f => {
      if (!await call('setPrefs', Object.fromEntries(['gender', 'first'].map(k => [k, f.elements[k]?.value])), f)) return;
      await again();
      if (more) return show('title');
      s.close(); celebrate(`${hail()} ${myself()}`); S.render();
    },
    call_title: b => choose(b.dataset.v), call_other: () => show('other'), call_none: () => show('bare'), call_plain: () => choose(''), call_back: () => show('title'),
    call_word: f => { pick.word = f.elements.word.value.trim(); if (pick.word) choose('other'); },
    call_sir: finish(true), call_nosir: finish(false),
  }, { onClose: done });
});

// Deleting says what goes and what stays, hands over the file of every course, and asks for the password. Whoever forgot it gets a new one right here.
async function eraseSheet() {
  const ta = S.me.role === 'ta', courses = ta ? await call('courses') : [];
  if (!courses) return;
  const alone = courses.filter(c => c.tas + c.doctors === 1).map(c => isolate(c.name)), saved = new Set();
  const files = () => courses.map((c, i) => row({ lead: courseTile(c.name, '', c.photo), title: named(c.name), sub: howMany(c.students), end: icon(saved.has(c.id) ? 'check' : 'download'), attrs: `data-do="excel_one" data-id="${c.id}" ${saved.has(c.id) ? 'data-saved' : ''}`, i })).join('');
  const ask = () => `<h2>${h('erase_ask')}</h2><p class="muted">${h(ta ? 'erase_ta' : 'erase_student')}</p>
    ${alone.length ? `<p class="note warn">${h('erase_courses', { names: listed(alone) })}</p>` : ''}
    ${courses.length ? `<p class="ask">${h('erase_files')}</p><div class="list files">${files()}</div>` : ''}
    <form data-do="erase" data-tip="erase_yes">${secret(t('erase_password'), 'current-password', '')}
    <button type="button" class="link" data-do="erase_forgot">${h('forgot')}</button>
    <button class="wide soft red">${icon('trash')}${h('erase_yes')}</button></form><button class="wide soft" data-close>${h('cancel')}</button>`;
  // The same way back in as on the sign-in page: the admin makes a code and sends it to what the account gives.
  const reset = code => `<h2>${h('forgot_title')}</h2><p class="muted">${h('erase_code')}</p>${code ? `<p class="note center">${h('preview_code', { code })}</p>` : ''}
    <form data-do="erase_reset">${field('code', t('code'), 'required maxlength="6" inputmode="numeric" autocomplete="one-time-code" dir="ltr" class="codebox"')}${secret(t('password_new'), 'new-password')}
    <button class="wide primary">${h('change_password')}</button></form><button class="wide soft" data-do="erase_back" data-tip="back">${h('back')}</button>`;
  const s = sheet(ask(), {
    peek,
    excel_one: async b => {
      const { id } = b.dataset, taken = () => { saved.add(id); s.$('.files').innerHTML = files(); };
      if (S.me.doctor) excelSheet(id, taken); else if (await downloadExcel(id)) taken();
    },
    erase_forgot: async () => { try { const r = await S.api.forgot({ email: S.me.email }); s.set(reset(r?.code)); } catch (e) { oops(e); } },
    erase_back: () => s.set(ask()),
    erase_reset: async f => {
      try { await S.api.reset({ email: S.me.email, code: f.elements.code.value, password: f.elements.password.value }); } catch (e) { return oops(e, f); }
      toast(t('password_changed')); s.set(ask());
    },
    erase: async f => {
      try { await S.api.erase({ password: f.elements.password.value }); } catch (e) { return oops(e, f); }
      const bye = t('erased');
      s.close(); S.me = null; remember(null); toast(bye); restart();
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

export async function account() {
  const me = S.me, ta = me.role === 'ta' && !me.doctor, { name } = spokenTo(me, S.lang);
  const bell = ringing();
  on.notify = async b => { if (await setNotify(!bell)) S.render(); else b.blur(); };
  on.try = async b => { b.disabled = true; await tryOne(); b.disabled = false; };
  on.steps = () => installSteps();
  on.reach = reachSheet;
  const reached = !me.doctor || STUDENTS;   // only students read how a doctor is reached
  on.call_me = () => callSheet();
  on.my_name = nameSheet;
  if (ta) on.my_id = idSheet;
  on.erase = eraseSheet;
  on.photo = () => photoSheet({ title: 'photo_me', text: `photo_me_${me.role}`, now: face(me, 'xl'), has: !!me.photo, done: () => S.render() });
  on.mode = b => setMode(b, $('.looks'));
  on.after = () => paintPhones($('.looks'));
  // The quotations and the opening can each be turned off for good.
  const flip = async key => { if (!await call('setPrefs', { [key]: !me[key] })) return false; S.me = await call('me') || S.me; remember(S.me); S.render(); return S.me[key]; };
  on.quotes = async () => { if (await flip('quotes')) { freshLine(); toast(t('quotes_back')); } };
  on.intro = () => flip('intro');
  // The snow of these days is this device's own matter.
  const winter = winterOf() && !serious() && !still(), snows = store.get('snow') !== 'off';
  on.snow = () => { store.set('snow', snows ? 'off' : ''); store.set(`snow_read ${me.id}`, ''); S.render(); };
  const lever = isOn => `<span class="switch ${isOn ? 'on' : ''}"><i></i></span>`;
  on.logout = () => signOut();
  on.try_net = sample;
  on.try_admin = async () => { await S.api.turn(); restart(); };   // in the preview, where one device plays both sides
  on.wipe = async () => { if (await confirmSheet(t('wipe_ask'), t('wipe'), true)) { S.api.wipe(); S.me = null; remember(null); restart(); } };
  const steps = onApple() && !installed() && !S.api.preview;
  return `${topbar(h('account'))}
    <div class="split"><div>
    <section class="hero">${photoButton(face(me, 'xl'))}${nameHead(calledBy(me))}<p><bdi dir="ltr">${esc(me.email)}</bdi></p>${me.doctor ? '' : `<p class="id"><bdi dir="ltr">${esc(me.studentId || me.staffId)}</bdi></p>`}</section>
    <div class="list">
      ${row({ ic: 'user', title: h('call_me'), sub: me.doctor || me.call ? esc(myself()) : h('call_as', { name }), end: icon('next'), attrs: 'data-do="call_me"', i: 0 })}
      ${row({ ic: 'edit', title: h('my_name'), sub: bdi(me.name), end: icon('next'), attrs: 'data-do="my_name"', i: 0 })}
      ${ta ? row({ ic: 'card', title: h('my_id'), sub: `<bdi dir="ltr">${esc(me.staffId)}</bdi>`, end: icon('next'), attrs: 'data-do="my_id"', i: 0 }) : ''}
      ${row({ ic: 'bell', title: h('notifications'), sub: h('notify_hint'), end: lever(bell), attrs: `data-do="notify" data-tip="${bell ? 'bell_on' : 'bell_off'}" role="switch" aria-checked="${bell}"`, i: 0 })}
      ${bell ? row({ ic: 'send', title: h('try_note'), sub: h('try_hint'), end: icon('next'), attrs: 'data-do="try"', i: 1 }) : ''}
      ${steps ? row({ ic: 'device', title: h('ios_title'), sub: h('ios_row'), end: icon('next'), attrs: 'data-do="steps"', i: 1 }) : ''}
      ${reached ? row({ ic: 'chat', title: h(asks(me.role).row), sub: Object.keys(me.contacts).length ? `<bdi dir="ltr">${esc(waysNamed(me.contacts))}</bdi>` : h(asks(me.role).add), end: icon('next'), attrs: `data-do="reach" data-tip="reach_${me.role}"`, i: 2 }) : ''}
      ${row({ ic: 'globe', title: h('language'), end: `<em>${esc(LANGS.find(l => l[0] === S.lang)[1])}</em>`, attrs: 'data-do="lang"', i: 2 })}
      ${row({ ic: 'quote', title: h('show_quotes'), sub: h('show_quotes_hint'), end: lever(me.quotes), attrs: `data-do="quotes" data-tip="${me.quotes ? 'quotes_on' : 'quotes_off'}" role="switch" aria-checked="${me.quotes}"`, i: 3 })}
      ${row({ ic: 'save', title: h('kept'), sub: h(me.kept.length ? 'kept_n' : 'kept_none', { n: me.kept.length }), end: icon('next'), tag: 'a', attrs: 'href="#/kept"', i: 4 })}
      ${row({ ic: 'play', title: h('show_intro'), sub: h('show_intro_hint'), end: lever(me.intro), attrs: `data-do="intro" data-tip="${me.intro ? 'intro_on' : 'intro_off'}" role="switch" aria-checked="${me.intro}"`, i: 4 })}
      ${winter ? row({ ic: 'snow', title: h('show_snow'), sub: h('show_snow_hint'), end: lever(snows), attrs: `data-do="snow" data-tip="${snows ? 'snow_on' : 'snow_off'}" role="switch" aria-checked="${snows}"`, i: 4 }) : ''}
    </div></div><div>
    <h3 class="section first">${h('uni_links')}</h3>
    <div class="list">${LINKS.filter(x => !x.only || x.only === me.role).map((x, i) => row({ ic: x.ic, title: h(x.title), sub: x.hint ? h(x.hint) : `<bdi dir="ltr">${x.sub}</bdi>`, end: icon('out'), tag: 'a', attrs: `href="${x.href}" target="_blank" rel="noopener"`, i })).join('')}</div>
    ${looksSection()}
    <h3 class="section">${h('look')}</h3>
    ${modes()}
    <button class="wide soft" data-do="logout">${icon('exit')}${h('logout')}</button>
    <button class="wide soft red" data-do="erase">${icon('trash')}${h('erase')}</button></div></div>
    ${S.api.preview ? `<p class="fine">${h('preview_note')}</p>${S.api.turn ? `<button class="link" data-do="try_admin">${h('try_admin')}</button>` : ''}<button class="link" data-do="try_net">${h('try_net')}</button><button class="link" data-do="wipe">${h('wipe')}</button>` : ''}`;
}
