// State and the building blocks every screen uses: toasts, bottom sheets, pickers, avatars, the camera.
import { translate, knownLang, LANGS } from './i18n.js';
import { esc } from './util.js';
import { icon } from './icons.js';
import { FIGURES, NAME } from './core.js';
import { TIPS } from './tips.js';
import { portrait } from './scene.js';
export { esc, icon };

export const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
export const S = { lang: knownLang(store.get('lang')), api: null, me: null, timers: [], camera: null };
export const on = {};
// What a tap does is in `on`; what a long press says about the same thing is in `tell`, when the screen knows more than the fixed tip in tips.js.
export const tell = {};
export const app = document.getElementById('app');
export const $ = s => app.querySelector(s);
export const $$ = s => [...app.querySelectorAll(s)];

export const isolate = v => `\u2068${v}\u2069`;   // a name or a sum keeps its own direction inside a sentence of the other language
export const t = (key, vars) => translate(S.lang, key, vars && 'name' in vars ? { ...vars, name: isolate(vars.name) } : vars);
export const h = (key, vars) => esc(t(key, vars));
export const tip = key => TIPS[S.lang][key];
export const bdi = v => `<bdi>${esc(v)}</bdi>`;
// A name alone on its line. One that is too long is cut at its own end, so an English name on an Arabic page keeps its first letters.
export const named = v => `<bdi class="named">${esc(v)}</bdi>`;
export const listed = parts => parts.join(S.lang === 'ar' ? '، ' : ', ');
// For boxes that take a name: names are written in English, in either language of the screen.
export const ENGLISH_INPUT = 'dir="ltr" lang="en" autocapitalize="words" spellcheck="false"';
// For boxes that nothing should fill in by itself. Where an attribute is there twice, the first one counts.
export const QUIET = 'data-line rows="1" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-1p-ignore data-lpignore="true" data-bwignore data-form-type="other"';
// Your figure in the opening, as a round picture. Whoever has none yet gets their letters.
export const face = (me, cls = '') => { const src = portrait(me.role, me.figure); return src ? `<span class="avatar ${cls}"><img src="${src}" alt=""></span>` : avatar(me.name, cls); };
// Three figures, one picked. Native radios, so forms and screen readers know them.
export const figurePicker = (role, picked, attrs) => `<div class="faces" role="radiogroup" aria-label="${h('your_figure')}">${FIGURES.map(f => `<label><input type="radio" name="figure" value="${f}" aria-label="${h('figure_' + f)}" ${f === picked ? 'checked' : ''} ${attrs}><img src="${portrait(role, f)}" alt=""></label>`).join('')}</div>`;
export const locale = () => ({ ar: 'ar-EG-u-nu-latn', en: 'en-GB' }[S.lang]);
export const dayName = (d, style = 'long') => new Intl.DateTimeFormat(locale(), { weekday: style }).format(new Date(2026, 7, 2 + d)); // 2 August 2026 is a Sunday
export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// How the site is dressed on this device (see theme.js): one of the looks, and '' to follow the phone, or 'light' / 'dark'.
export const LOOKS = ['moscow', 'cairo', 'badr'];
export const look = () => document.documentElement.dataset.look;
export const mode = () => { const v = store.get('mode'); return v === 'light' || v === 'dark' ? v : ''; };
// The new choice opens in a circle from the button that was pressed, which keeps its place on the screen although everything around it changes size.
// `after` runs together with the change, so the old picture still shows the old choice.
export function redress(key, value, from, after) {
  store.set(key, value);
  const apply = () => { const was = from.getBoundingClientRect().top; window.dress(); after?.(); scrollBy({ top: from.getBoundingClientRect().top - was, behavior: 'instant' }); };
  if (!document.startViewTransition || still()) return apply();
  const b = from.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2, r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  document.startViewTransition(apply).ready.then(() => document.documentElement.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] }, { duration: 550, easing: 'cubic-bezier(.4, 0, .2, 1)', pseudoElement: '::view-transition-new(root)' })).catch(() => {});
}
export const go = hash => { if (location.hash === hash) S.render(); else location.hash = hash; };
// Back to the first screen with exactly one redraw: a second one would wipe what is being typed.
export const restart = () => go(location.hash.length > 2 ? '#/' : location.hash);

export function toast(msg, bad) {
  const el = document.getElementById('toast');
  el.textContent = msg; el.className = bad ? 'bad show' : 'show';
  clearTimeout(el._t); el._t = setTimeout(() => el.className = '', 3200);
}
export const oops = e => toast(t('e_' + (e?.code || 'network')), true);
export const LOST = ['network', 'offline', 'server'];
export async function call(name, args) {
  try { return await S.api.call(name, args); }
  catch (e) {
    // Where the page itself could not be read, the page says so. A change that may or may not have arrived is read again later.
    if (S.drawing ? LOST.includes(e.code) : e.code === 'network') S.lost = e.code;
    if (!(S.drawing && S.lost)) oops(e);
    if (e.code === 'auth') { S.me = null; restart(); }
    return null;
  }
}

// Lets something be pushed off to either side, like a phone's own notifications. `hold` runs when a finger lands on it, `rest` when it is let go and stays.
export function slideAway(el, gone, { hold = () => {}, rest = () => {} } = {}) {
  let from = null, far = 0;
  el.addEventListener('pointerdown', e => { if (e.button) return; from = e.clientX; far = 0; hold(); });
  el.addEventListener('pointermove', e => {
    if (from === null) return;
    far = e.clientX - from;
    if (Math.abs(far) < 8) return;
    el.setPointerCapture(e.pointerId);
    el.style.transition = 'none';
    el.style.translate = `${far}px 0`; el.style.opacity = Math.max(.25, 1 - Math.abs(far) / 320);
  });
  const end = () => {
    if (from === null) return;
    from = null;
    const off = Math.abs(far) > 70;
    el.style.transition = 'translate .22s ease-out, opacity .22s';
    el.style.translate = off ? `${Math.sign(far) * innerWidth}px 0` : '0 0'; el.style.opacity = off ? 0 : 1;
    if (off) setTimeout(gone, 230); else rest();
  };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  // Pushing it is not tapping it.
  el.addEventListener('click', e => { if (Math.abs(far) >= 8) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
}

// The banner a phone would show, used where real notifications are not available.
export function banner(title, body, note = '') {
  const el = document.createElement('button');
  el.className = 'push-banner';
  el.innerHTML = `<b dir="ltr">ERU</b><span><strong>${esc(title)}</strong><small>${esc(body)}</small>${note ? `<small class="why">${esc(note)}</small>` : ''}</span>`;
  document.body.append(el);
  let timer = setTimeout(() => el.remove(), 5500);
  slideAway(el, () => el.remove(), { hold: () => clearTimeout(timer), rest: () => { timer = setTimeout(() => el.remove(), 4000); } });
  el.addEventListener('click', () => el.remove());
}

/* ---------- pieces ---------- */
// Everyone and every course keeps one of eight flat colours, here and wherever else it stands.
export const colorOf = name => `c${[...String(name || '?').trim()].reduce((a, c) => a + c.codePointAt(0), 0) % 8}`;
export const avatar = (name, cls = '') => {
  const text = String(name || '?').trim();
  const words = text.split(/\s+/).filter(w => /^[\p{L}\p{N}]/u.test(w)), letters = /^[A-Za-zА-Яа-я]/.test(text) && words[1] ? words[0][0] + words[1][0] : [...text][0];   // "(trial)" is not a name
  return `<span class="avatar ${colorOf(name)} ${cls}" aria-hidden="true">${esc(letters.toUpperCase())}</span>`;
};
// The other language, one tap away on every page.
const otherLang = () => LANGS.find(l => l[0] !== S.lang);
export const langButton = (cls = 'round') => `<button class="${cls} lang" data-do="lang" lang="${otherLang()[0]}" aria-label="${esc(otherLang()[1])}">${cls === 'round' ? { ar: 'ع', en: 'EN' }[otherLang()[0]] : `${icon('globe')}${esc(otherLang()[1])}`}</button>`;
export const topbar = (title, { back, actions = '' } = {}) => `<header class="top">${back ? `<a class="round back" href="${back}" aria-label="${h('back')}">${icon('back')}</a>` : ''}<h1>${title}</h1><div class="actions">${actions}${langButton()}</div></header>`;
// The bar at the foot. The tab you are on has a solid icon, your own picture stands for your account, and the courses carry the number of colleagues who are asking you in.
const TABS = {
  ta: [['home', 'schedule', 'home'], ['courses', 'courses', 'courses'], ['account', 'account', 'user']],
  student: [['home', 'schedule', 'home'], ['qr', 'my_qr_short', 'qr'], ['courses', 'courses', 'courses'], ['account', 'account', 'user']],
};
export const tabbar = (tab, asking = S.me.invites?.length) => `<nav class="tabs"><b class="tabs-mark" dir="ltr">${esc(NAME)}</b>${TABS[S.me.role].map(([page, label, ic]) => `<a href="#/${page === 'home' ? '' : page}" class="${page === tab ? 'on' : ''} tab-${page}" ${page === tab ? 'aria-current="page"' : ''}>${ic === 'user' ? face(S.me) : icon(ic, page === tab || ic === 'qr')}${page === 'courses' && asking ? `<b class="badge">${asking}</b>` : ''}<span>${h(label)}</span></a>`).join('')}</nav>`;
// A box for signing in, which a password manager may fill.
export const field = (name, label, attrs = '') => `<label class="field"><input name="${name}" placeholder=" " ${attrs}><span>${esc(label)}</span></label>`;
// Any other box. A phone's password manager takes every <input> for a possible user name and offers a saved password over it, but leaves a text area alone.
export const line = (name, label, attrs = '', value = '') => `<label class="field"><textarea name="${name}" placeholder=" " ${attrs} ${QUIET}>${esc(value)}</textarea><span>${esc(label)}</span></label>`;
// The foot of every page: a line that tells of press and hold, and who made the site.
const holdHint = () => `<p class="hold-hint" data-tip="hint_self">${icon('press')}<span>${h('hold_hint')}</span></p>`;
const credit = () => `<p class="credit"><span>${h('credit')}</span><a href="https://wa.me/7med_reda" target="_blank" rel="noopener" dir="ltr" aria-label="${h('credit_chat')}">${icon('chat')}@7med_reda</a></p>`;
export const foot = () => `<div class="foot">${holdHint()}${credit()}</div>`;
// A picture in a thin ring, for a page with nothing in it.
export const ring = name => `<i class="ring">${icon(name)}</i>`;
export const empty = (iconName, text, extra = '') => `<div class="empty">${ring(iconName)}<p>${esc(text)}</p>${extra}</div>`;
export const searchBox = () => `<div class="search">${icon('search')}<textarea data-on="find" placeholder="${esc(t('search'))}" aria-label="${h('search')}" ${QUIET}></textarea></div>`;
// A row starts with a picture (`lead`) or with an icon by its name (`ic`).
export const row = ({ lead = '', ic, title, sub = '', end = '', tag = 'button', attrs = '', i = 0 }) => `<${tag} class="row-item" style="--i:${i}" ${attrs}>${ic ? `<i class="glyph">${icon(ic)}</i>` : lead}<span class="grow"><strong>${title}</strong>${sub ? `<small>${sub}</small>` : ''}</span>${end}</${tag}>`;

/* ---------- boxes of one line, and what is typed in them ---------- */
const single = el => el.matches?.('textarea[data-line]');
// They are text areas underneath, so Enter has to be told to send the form, and a line break that is pasted in is only a space.
function onEnter(e) {
  if (!single(e.target) || e.isComposing || (e.type === 'keydown' ? e.key !== 'Enter' : !/^insert(LineBreak|Paragraph)$/.test(e.inputType))) return;
  e.preventDefault();
  if (e.target.form) e.target.form.querySelector('button:not([type=button])').click();
  else if (on.enter) on.enter(e.target); else e.target.blur();
}
addEventListener('keydown', onEnter, true); addEventListener('beforeinput', onEnter, true);
addEventListener('input', e => { if (single(e.target) && /[\r\n\t]/.test(e.target.value)) e.target.value = e.target.value.replace(/^[\r\n\t]+|[\r\n\t]+$/g, '').replace(/[\r\n\t]+/g, ' '); }, true);

// Draws the page again without losing what is being typed on it.
const boxes = () => $$('input, textarea').map(el => ({ el, key: el.name || el.id || el.dataset.on, choice: el.type === 'radio' }));
export async function renderKeeping() {
  const typed = boxes().filter(({ el, choice }) => choice ? el.checked : el.value).map(({ el, key, choice }) => ({ key, choice, value: el.value }));
  await S.render();
  for (const was of typed) for (const { el, key } of boxes()) {
    if (key !== was.key) continue;
    if (was.choice) el.checked = el.value === was.value;
    else if (el.value !== was.value) { el.value = was.value; if (el.dataset.on) el.dispatchEvent(new Event('input', { bubbles: true })); }
  }
}
export function switchLang() {
  S.lang = otherLang()[0];
  store.set('lang', S.lang);
  if (S.me) S.api.call('setPrefs', { lang: S.lang }).catch(() => {});   // the notifications follow; the page does not wait for it
  return renderKeeping();
}

// Draws the page again, and the line under the chosen tab slides over from where it was.
export async function renderTab(tabs) {
  const was = $(`${tabs} .on`)?.getBoundingClientRect();
  await S.render();
  const tab = $(`${tabs} .on`), at = tab?.getBoundingClientRect();
  if (was && at && was.left !== at.left && !still()) tab.animate([{ transform: `translateX(${was.left - at.left}px)` }, { transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.2, .8, .2, 1)', pseudoElement: '::after' });
}

/* ---------- bottom sheets ---------- */
const open = [];
export function sheet(html, handlers = {}, { onClose } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `<button class="scrim" data-close aria-label="${h('close')}" tabindex="-1"></button><div class="sheet" role="dialog" aria-modal="true"><div class="grip"><i></i></div><div class="sheet-body">${html}</div></div>`;
  document.body.append(wrap);
  const panel = wrap.querySelector('.sheet');
  const api = {
    el: wrap,
    $: s => wrap.querySelector(s),
    $$: s => [...wrap.querySelectorAll(s)],
    set: next => { wrap.querySelector('.sheet-body').innerHTML = next; },
    close(value) {
      const at = open.indexOf(api); if (at < 0) return;
      open.splice(at, 1); wrap.classList.add('out'); setTimeout(() => wrap.remove(), still() ? 0 : 220); onClose?.(value);
    },
  };
  wrap.addEventListener('click', e => {
    if (e.target.closest('[data-close]')) return api.close();
    const b = e.target.closest('[data-do]');
    if (b && b.tagName !== 'FORM' && b.tagName !== 'INPUT') handlers[b.dataset.do]?.(b, e, api);
  });
  wrap.addEventListener('submit', e => { e.preventDefault(); handlers[e.target.dataset.do]?.(e.target, e, api); });
  wrap.addEventListener('input', e => handlers.input?.(e.target, e, api));
  // Pulling the handle down closes it.
  const grip = wrap.querySelector('.grip');
  let from = null;
  grip.addEventListener('pointerdown', e => { from = e.clientY; grip.setPointerCapture(e.pointerId); });
  grip.addEventListener('pointermove', e => { if (from !== null) panel.style.transform = `translateY(${Math.max(0, e.clientY - from)}px)`; });
  const release = e => { if (from === null) return; const far = e.clientY - from > 70; from = null; panel.style.transform = ''; if (far) api.close(); };
  grip.addEventListener('pointerup', release); grip.addEventListener('pointercancel', release);
  open.push(api);
  return api;
}
export const closeSheets = () => [...open].forEach(s => s.close());
addEventListener('keydown', e => { if (e.key === 'Escape') open.at(-1)?.close(); });

// A list to choose from, inside the page instead of the browser's own drop-down.
// An option is [value, label, small print, whether it is closed].
export function pick(title, options, current, { grid = false, note = '' } = {}) {
  return new Promise(done => {
    let chosen;
    const s = sheet(`<h2>${esc(title)}</h2>${note ? `<p class="muted">${esc(note)}</p>` : ''}<div class="options ${grid ? 'grid' : ''}">${options.map(([v, label, sub, closed], i) => `<button class="option ${String(v) === String(current) ? 'on' : ''}" style="--i:${Math.min(i, 12)}" data-do="pick" ${closed ? 'data-tip="pick_closed" disabled' : ''} data-v="${esc(v)}"><span>${esc(label)}${sub ? `<small>${esc(sub)}</small>` : ''}</span>${icon('check')}</button>`).join('')}</div>`,
      { pick: b => { chosen = b.dataset.v; s.close(); } }, { onClose: () => done(chosen) });
    s.$('.option.on')?.scrollIntoView({ block: 'center' });
  });
}
export function confirmSheet(question, yes, danger) {
  return new Promise(done => {
    let answer = false;
    const s = sheet(`<p class="question">${esc(question)}</p><button class="wide ${danger ? 'soft red' : 'primary'}" data-do="yes">${esc(yes)}</button><button class="wide soft" data-close>${h('cancel')}</button>`,
      { yes: () => { answer = true; s.close(); } }, { onClose: () => done(answer) });
  });
}
// Hours and minutes as two wheels that snap, like the time picker of a phone.
export function pickTime(title, value) {
  return new Promise(done => {
    const two = n => String(n).padStart(2, '0'), [hh, mm] = value.split(':');
    const hours = Array.from({ length: 17 }, (_, i) => two(i + 6)), minutes = Array.from({ length: 12 }, (_, i) => two(i * 5));
    if (!hours.includes(hh)) hours.push(hh);
    if (!minutes.includes(mm)) minutes.push(mm);
    hours.sort(); minutes.sort();
    const wheel = (name, list, cur) => `<div class="wheel" data-wheel="${name}" tabindex="0">${list.map(v => `<button type="button" data-do="spin" data-v="${v}" class="${v === cur ? 'on' : ''}">${v}</button>`).join('')}</div>`;
    let result;
    const s = sheet(`<h2>${esc(title)}</h2><div class="wheels" dir="ltr">${wheel('h', hours, hh)}<b>:</b>${wheel('m', minutes, mm)}</div><button class="wide primary" data-do="ok">${h('done')}</button>`, {
      spin: b => b.parentElement.scrollTo({ top: b.offsetTop - b.parentElement.clientHeight / 2 + b.offsetHeight / 2, behavior: still() ? 'auto' : 'smooth' }),
      ok: () => { result = `${s.$('[data-wheel=h] .on').dataset.v}:${s.$('[data-wheel=m] .on').dataset.v}`; s.close(); },
    }, { onClose: () => done(result) });
    for (const w of s.$$('.wheel')) {
      const items = [...w.children], step = items[0].offsetHeight;
      w.scrollTop = items.findIndex(b => b.classList.contains('on')) * step;
      w.addEventListener('scroll', () => { const at = Math.max(0, Math.min(items.length - 1, Math.round(w.scrollTop / step))); items.forEach((b, i) => b.classList.toggle('on', i === at)); }, { passive: true });
    }
  });
}

// A tick that bursts, for anything saved.
export function celebrate(text) {
  navigator.vibrate?.(40);
  document.getElementById('toast').className = ''; // an old message must not sit over the tick
  const el = document.createElement('div');
  el.className = 'burst'; el.setAttribute('role', 'status');
  el.innerHTML = `<div class="burst-mark">${Array.from({ length: 14 }, (_, i) => `<i class="b${i % 3}" style="--a:${i * 360 / 14}deg"></i>`).join('')}<svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="24"/><path d="M15 27l8 8 15-17"/></svg></div>${text ? `<p>${esc(text)}</p>` : ''}`;
  document.body.append(el);
  setTimeout(() => el.remove(), 950);
}

/* ---------- camera and codes ---------- */
export function stopCamera() { S.camera?.getTracks().forEach(x => x.stop()); S.camera = null; }
export async function scanner(box, onToken) {
  try { S.camera = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }); }
  catch { return false; }
  box.innerHTML = '<video playsinline muted></video><i class="corners"></i><i class="beam"></i>';
  const video = box.querySelector('video'), canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true });
  video.srcObject = S.camera; await video.play();
  let last = '', lastAt = 0, busy = false;
  const loop = setInterval(async () => {
    if (!S.camera || !video.isConnected) return clearInterval(loop);
    if (busy || !video.videoWidth) return;
    canvas.width = video.videoWidth; canvas.height = video.videoHeight; ctx.drawImage(video, 0, 0);
    const found = window.jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
    if (!found?.data || (found.data === last && Date.now() - lastAt < 4000)) return;
    last = found.data; lastAt = Date.now(); busy = true; navigator.vibrate?.(80);
    try { await onToken(found.data); } finally { busy = false; }
  }, 220);
  S.timers.push(loop);
  return true;
}
export const qrCode = text => { const q = window.qrcode(0, 'M'); q.addData(text); q.make(); return q; };
export const qrSvg = text => qrCode(text).createSvgTag({ cellSize: 4, margin: 0, scalable: true });

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast(t('copied')); }
  catch { const s = sheet(`<h2>${h('copy_manual')}</h2><textarea rows="6" readonly></textarea>`); const area = s.$('textarea'); area.value = text; area.select(); }
}
