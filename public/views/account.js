// Account: reminders, language, the look, sign out.
import { sample } from '../net.js';
import { S, on, t, h, esc, icon, bdi, call, pick, confirmSheet, restart, topbar, row, avatar, store, look, setLook, figurePicker, $$, oops } from '../ui.js';
import { setNotify, ringing, tryOne, installSteps } from '../notify.js';
import { onApple, installed } from '../util.js';
import { LANGS } from '../i18n.js';
import { welcome, remember } from '../intro.js';

// Signs out on this device, after a question unless `ask` is false.
export async function signOut(ask = true) {
  if (ask && !await confirmSheet(t('logout_ask'), t('logout'), true)) return;
  try { await S.api.logout(); } catch (e) { return oops(e); }
  S.me = null; remember(null); document.getElementById('toast').className = '';
  if (ask) restart();
}

const LOOKS = [['light', 'sun', 'light'], ['dark', 'moon', 'dark'], ['', 'device', 'system']];
export async function account() {
  const me = S.me;
  const bell = ringing();
  on.notify = async b => { if (await setNotify(!bell)) S.render(); else b.blur(); };
  on.try = async b => { b.disabled = true; await tryOne(); b.disabled = false; };
  on.steps = () => installSteps();
  on.language = async () => {
    const lang = await pick(t('language'), LANGS, S.lang);
    if (!lang || lang === S.lang) return;
    S.lang = lang; store.set('lang', lang); await call('setPrefs', { lang }); S.render();
  };
  on.figure = async input => {
    if (!await call('setPrefs', { figure: input.value })) return;
    S.me.figure = input.value;
    welcome(S.me, { again: true });
  };
  on.look = b => {
    const r = b.getBoundingClientRect();
    setLook(b.dataset.v, { x: r.left + r.width / 2, y: r.top + r.height / 2 }, () => {
      for (const x of $$('.looks button')) { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }
    });
  };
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
    <section class="hero">${avatar(me.name, 'xl')}<h2>${bdi(me.name)}</h2><p><bdi dir="ltr">${esc(me.email)}</bdi></p><p class="id"><bdi dir="ltr">${esc(me.studentId || me.staffId)}</bdi></p></section>
    <div class="list">
      ${row({ lead: `<i class="bubble b1">${icon('bell')}</i>`, title: h('notifications'), sub: h('notify_hint'), end: lever(bell), attrs: `data-do="notify" data-tip="${bell ? 'bell_on' : 'bell_off'}" role="switch" aria-checked="${bell}"`, i: 0 })}
      ${bell ? row({ lead: `<i class="bubble b1">${icon('send')}</i>`, title: h('try_note'), sub: h('try_hint'), end: icon('next'), attrs: 'data-do="try"', i: 1 }) : ''}
      ${steps ? row({ lead: `<i class="bubble b1">${icon('device')}</i>`, title: h('ios_title'), sub: h('ios_row'), end: icon('next'), attrs: 'data-do="steps"', i: 1 }) : ''}
      ${row({ lead: `<i class="bubble b2">${icon('globe')}</i>`, title: h('language'), end: `<em>${esc(LANGS.find(l => l[0] === S.lang)[1])}</em>${icon('next')}`, attrs: 'data-do="language"', i: 2 })}
      ${row({ lead: `<i class="bubble b3">${icon('quote')}</i>`, title: h('show_quotes'), sub: h('show_quotes_hint'), end: lever(me.quotes), attrs: `data-do="quotes" data-tip="${me.quotes ? 'quotes_on' : 'quotes_off'}" role="switch" aria-checked="${me.quotes}"`, i: 3 })}
      ${row({ lead: `<i class="bubble b4">${icon('play')}</i>`, title: h('show_intro'), sub: h('show_intro_hint'), end: lever(me.intro), attrs: `data-do="intro" data-tip="${me.intro ? 'intro_on' : 'intro_off'}" role="switch" aria-checked="${me.intro}"`, i: 4 })}
    </div>
    <h3 class="section">${h('your_figure')}</h3>
    ${figurePicker(me.figure, 'data-on="figure"')}
    <h3 class="section">${h('look')}</h3>
    <div class="segmented looks">${LOOKS.map(([v, ic, key]) => `<button data-do="look" data-tip="look_${v || 'system'}" data-v="${v}" class="${look() === v ? 'on' : ''}" aria-pressed="${look() === v}">${icon(ic)}<span>${h(key)}</span></button>`).join('')}</div>
    <button class="wide soft red" data-do="logout">${icon('exit')}${h('logout')}</button>
    ${S.api.preview ? `<p class="fine">${h('preview_note')}</p><button class="link" data-do="try_net">${h('try_net')}</button><button class="link" data-do="wipe">${h('wipe')}</button>` : ''}
    <p class="fine">${h('unofficial')}</p>`;
}
