// State and the building blocks every screen uses: toasts, bottom sheets, pickers, avatars, the camera.
import { translate, speak, spokenTo, called, solemn, knownLang, LANGS } from './i18n.js';
import { esc, initials, untitled, codeIn } from './util.js';
import { icon } from './icons.js';
import { FIGURE_OF, NAME, codeForm, figureOf, kindOf } from './core.js';
import { TIPS } from './tips.js';
import { portrait } from './scene.js';
import { READER } from './assets.js';
export { esc, icon };

export const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
// guest: what someone who is signing up has said of themselves so far.
export const S = { lang: knownLang(store.get('lang')), api: null, me: null, guest: null, timers: [], camera: null };
export const on = {};
// What a tap does is in `on`; what a long press says about the same thing is in `tell`, when the screen knows more than the fixed tip in tips.js.
export const tell = {};
export const app = document.getElementById('app');
export const $ = s => app.querySelector(s);
export const $$ = s => [...app.querySelectorAll(s)];

export const isolate = v => `\u2068${v}\u2069`;   // a name or a sum keeps its own direction inside a sentence of the other language
// Every sentence is spoken to whoever is signed in, by name and as a man or a woman; `to` is for one that someone else will read.
const DR = 'eru-dr';   // on the device: a doctor was the last to sign in here, and is spoken to as one on the sign-in page too. It says which title they have, or 1.
const reader = () => spokenTo(S.me || S.guest || (store.get(DR) && { doctor: true, title: store.get(DR) }), S.lang);
export const serious = () => solemn(reader());
export const t = (key, vars, to = reader()) => translate(S.lang, key, vars && 'name' in vars ? { ...vars, name: isolate(vars.name) } : vars, to);
export const h = (key, vars) => esc(t(key, vars));
export const tip = key => TIPS[S.lang][key] && speak(S.lang, TIPS[S.lang][key], {}, reader());
// The word of welcome in front of their name. Everyone here is an engineer, and a doctor is called one.
// An assistant has chosen what stands before the name, so nothing is added to it.
export const hail = () => t(S.me.doctor || S.me.call?.sir ? 'hello_dr' : S.me.call ? 'hello_call' : 'hello');
// What the site calls them: by their name, and a doctor by their title too.
export const myself = () => called(S.lang, spokenTo(S.me, S.lang));
export const bdi = v => `<bdi>${esc(v)}</bdi>`;
// A name alone on its line. One that is too long is cut at its own end, so an English name on an Arabic page keeps its first letters.
export const named = v => `<bdi class="named">${esc(v)}</bdi>`;
export const listed = parts => parts.join(S.lang === 'ar' ? '، ' : ', ');
// How many students a course has, the way people say it while there are none.
export const howMany = n => h(n ? 'n_students' : 'students_none', { n });
// For boxes that take a name: names are written in English, in either language of the screen.
export const ENGLISH_INPUT = 'dir="ltr" lang="en" autocapitalize="words" spellcheck="false"';
// For boxes that nothing should fill in by itself. Where an attribute is there twice, the first one counts.
export const QUIET = 'data-line rows="1" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-1p-ignore data-lpignore="true" data-bwignore data-form-type="other"';
// You: your own picture, or else your figure in the opening. Whoever has neither yet gets their letters.
export const face = (me, cls = '') => { const src = !me.photo && portrait(me.role, me.figure); return src ? `<span class="avatar ${cls}"><img src="${src}" alt=""></span>` : avatar(me.name, cls, me.photo); };
// A man or a woman, as the kind of person they are: 'ta', 'dr' or 'student'. Native radios, so forms and screen readers know them.
export const genderPicker = (kind, picked, attrs) => `<div class="genders" role="radiogroup" aria-label="${h('gender')}">${Object.keys(FIGURE_OF).map(g => `<label data-tip="gender"><input type="radio" name="gender" value="${g}" ${g === picked ? 'checked' : ''} ${attrs}><span class="pile" aria-hidden="true"><img src="${portrait(kind, figureOf(kind, g))}" alt=""></span><b>${h('gender_' + g)}</b></label>`).join('')}</div>`;
export const locale = () => ({ ar: 'ar-EG-u-nu-latn', en: 'en-GB' }[S.lang]);
export const dayName = d => t('days').split(',')[d]; // 0 is Sunday
export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// How the site is dressed on this device (see theme.js): one of the looks, and '' to follow the phone, or 'light' / 'dark'.
export const look = () => document.documentElement.dataset.look;
export const mode = () => { const v = store.get('mode'); return v === 'light' || v === 'dark' ? v : ''; };
// The look goes with the account: whoever signs in on another device finds the site as they left it.
export const wear = me => { store.set(DR, me.doctor ? me.title || '1' : ''); if (me.look && me.look !== look()) { store.set('look', me.look); window.dress(); } };
// The new choice opens in a circle from the button that was pressed, which keeps its place on the screen although everything around it changes size.
// `after` runs together with the change, so the old picture still shows the old choice.
export function redress(key, value, from, after) {
  store.set(key, value);
  const apply = () => { const was = from.getBoundingClientRect().top; window.dress(); after?.(); if (!from.closest('.sheet')) scrollBy({ top: from.getBoundingClientRect().top - was, behavior: 'instant' }); };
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
// What went wrong is said under the box it is about, if `form` has one, or else at the foot of the screen.
export const oops = (e, form) => { const code = e?.code || 'network'; if (!form || !blame(form, code)) toast(t('e_' + code), true); };
export const LOST = ['network', 'offline', 'server'];
// `mine`: the refusals that whoever asks has an answer to. They come back as `refused`, and nothing is said.
export async function call(name, args, form, mine = []) {
  try { return await S.api.call(name, args); }
  catch (e) {
    if (mine.includes(e.code)) return { refused: e.code };
    // Where the page itself could not be read, the page says so. A change that may or may not have arrived is read again later.
    if (S.drawing ? LOST.includes(e.code) : e.code === 'network') S.lost = e.code;
    if (!(S.drawing && S.lost)) oops(e, form);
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
export const colorOf = name => `c${[...untitled(name)].reduce((a, c) => a + c.codePointAt(0), 0) % 8}`;
// The letters stand behind the picture, if there is one, and show again should it fail to load.
export const avatar = (name, cls = '', photo = '', letters = initials(name)) => {
  return `<span class="avatar ${colorOf(name)} ${cls}" aria-hidden="true">${letters.length > 2 ? `<b class="of${letters.length}">${esc(letters)}</b>` : esc(letters)}${photo ? `<img class="photo" src="${esc(S.api.pic(photo))}" alt="" loading="lazy" decoding="async">` : ''}</span>`;
};
addEventListener('error', e => { if (e.target.matches?.('img.photo')) e.target.remove(); }, true);
// A course, by the first letter of each of its words.
export const courseTile = (name, cls, photo) => avatar(name, cls, photo, initials(name, 4));
// The other language, one tap away on every page.
const otherLang = () => LANGS.find(l => l[0] !== S.lang);
export const langButton = (cls = 'round') => `<button class="${cls} lang" data-do="lang" lang="${otherLang()[0]}" aria-label="${esc(otherLang()[1])}">${cls === 'round' ? { ar: 'ع', en: 'EN' }[otherLang()[0]] : `${icon('globe')}${esc(otherLang()[1])}`}</button>`;
export const topbar = (title, { back, actions = '' } = {}) => `<header class="top">${back ? `<a class="round back" href="${back}" aria-label="${h('back')}">${icon('back')}</a>` : ''}<h1>${title}</h1><div class="actions">${actions}${langButton()}</div></header>`;
// The bar at the foot. The tab you are on has a solid icon, your own picture stands for your account, and the courses carry the number of colleagues who are asking you in.
const TABS = {
  ta: [['home', 'schedule', 'home'], ['courses', 'courses', 'courses'], ['account', 'account', 'user']],
  dr: [['courses', 'courses', 'courses'], ['home', 'schedule', 'home'], ['account', 'account', 'user']],   // the courses come first, and are what the site opens on
  student: [['home', 'schedule', 'home'], ['qr', 'my_qr_short', 'qr'], ['courses', 'courses', 'courses'], ['account', 'account', 'user']],
};
export const tabbar = (tab, asking = S.me.invites?.length) => `<nav class="tabs"><b class="tabs-mark" dir="ltr">${esc(NAME)}</b>${TABS[kindOf(S.me)].map(([page, label, ic]) => `<a href="#/${page === 'home' && !S.me.doctor ? '' : page}" class="${page === tab ? 'on' : ''} tab-${page}" ${page === tab ? 'aria-current="page"' : ''}>${ic === 'user' ? face(S.me) : icon(ic, page === tab || ic === 'qr')}${page === 'courses' && asking ? `<b class="badge">${asking}</b>` : ''}<span>${h(label)}</span></a>`).join('')}</nav>`;
// A box for signing in, which a password manager may fill.
export const field = (name, label, attrs = '') => `<label class="field"><input name="${name}" placeholder=" " ${attrs}><span>${esc(label)}</span></label>`;
// One for a password, with an eye to see what was typed.
export const secret = (label, auto = 'current-password', attrs = 'minlength="8"') => `<div class="secret">${field('password', label, `type="password" required ${attrs} autocomplete="${auto}" dir="ltr"`)}<button type="button" class="peek" data-do="peek" aria-label="${h('show_password')}">${icon('eye')}</button></div>`;
export const peek = b => { const input = b.parentElement.querySelector('input'), shown = input.type === 'text'; input.type = shown ? 'password' : 'text'; b.innerHTML = icon(shown ? 'eye' : 'eye_off'); };
// Any other box. A phone's password manager takes every <input> for a possible user name and offers a saved password over it, but leaves a text area alone.
export const line = (name, label, attrs = '', value = '') => `<label class="field"><textarea name="${name}" placeholder=" " ${attrs} ${QUIET}>${esc(value)}</textarea><span>${esc(label)}</span></label>`;
// The foot of every page: a line that tells of press and hold, and who made the site.
const holdHint = () => `<p class="hold-hint" data-tip="hint_self">${icon('press')}<span>${h('hold_hint')}</span></p>`;
// His WhatsApp usernames: assistants get both, everyone else the first.
const MAKER = ['7med_reda', '27medreda'];
// What is ready to be sent to him, in his own words, whatever the language of the screen.
const HELLO = encodeURIComponent('السلام عليكم ازيك يا احمد عامل ايه');
const credit = () => `<p class="credit"><span>${h('credit')}</span>${MAKER.slice(0, S.me?.role === 'ta' ? 2 : 1).map(u => `<a href="https://wa.me/${u}?text=${HELLO}" data-copy="@${u}" target="_blank" rel="noopener" dir="ltr" aria-label="${h('credit_chat')}">${icon('chat')}@${u}</a>`).join('')}</p>`;
// Each line of the foot stays one line: on a narrow phone, or one set to large letters, it gets smaller until it fits.
export function fitFoot() {
  for (const el of $$('.hold-hint, .credit')) {
    el.style.fontSize = '';
    for (let size = parseFloat(getComputedStyle(el).fontSize); size > 9 && el.scrollWidth > el.clientWidth; size -= .5) el.style.fontSize = `${size - .5}px`;
  }
}
document.fonts?.ready.then(fitFoot);
globalThis.addEventListener?.('resize', fitFoot);
export const foot = () => `<div class="foot">${holdHint()}${credit()}</div>`;
// Wide enough to show more than one thing beside the other: a tablet or a computer. wide.css draws the same line.
export const roomy = matchMedia('(min-width: 720px)');
// A picture in a thin ring, for a page with nothing in it.
export const ring = name => `<i class="ring">${icon(name)}</i>`;
export const empty = (iconName, text, extra = '') => `<div class="empty">${ring(iconName)}<p>${esc(text)}</p>${extra}</div>`;
export const searchBox = () => `<div class="search">${icon('search')}<textarea data-on="find" placeholder="${esc(t('search'))}" aria-label="${h('search')}" ${QUIET}></textarea></div>`;
// A name of four or five words is written a little smaller, so that it keeps to its place.
export const nameHead = name => `<h2 ${name.length > 18 ? 'class="long"' : ''}>${bdi(name)}</h2>`;
// A card that opens something: its icon, what it is, and a line about it.
export const card = (what, name, title, hint) => `<button class="sheet-card ${what}" data-do="${what}">${icon(name)}<span class="grow"><strong>${h(title)}</strong>${hint ? `<small>${h(hint)}</small>` : ''}</span>${icon('next')}</button>`;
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

/* ---------- the code of a course ---------- */
// It may be typed in any way. Small letters turn into capitals and spaces go, and as soon as something was put right, the code as it is written stands under the box.
// Whoever pastes the link, or the whole message around it, gets the code out of it.
function putRight(box, typing) {
  const linked = codeIn(box.value), typed = linked || box.value, code = codeForm(typed), whole = /\d/.test(code) && code.length > 2;
  if (!code) delete box.dataset.mended; else if (!linked && code !== typed) box.dataset.mended = '1';
  // A phone's keyboard that is still at a word would write it twice if the box changed under it, so that waits for the end of the word.
  if (!typing && code !== box.value) { const at = linked ? code.length : codeForm(box.value.slice(0, box.selectionStart)).length; box.value = code; box.setSelectionRange(at, at); }
  let el = box.closest('.field').parentElement.querySelector('.right');
  if (!box.dataset.mended || !whole) return el?.remove();
  if (!el) { el = Object.assign(document.createElement('p'), { className: 'right' }); el.setAttribute('role', 'status'); box.closest('.field').after(el); }
  el.innerHTML = `${icon('check')}<span>${h('code_right')} <b dir="ltr">${esc(code)}</b><small>${h('code_why')}</small></span>`;
}
const coded = el => el.matches?.('textarea[name=courseCode]');
addEventListener('input', e => { if (coded(e.target)) putRight(e.target, e.isComposing); }, true);
for (const over of ['compositionend', 'focusout']) addEventListener(over, e => { if (coded(e.target) && e.target.value) putRight(e.target); }, true);
addEventListener('submit', e => { for (const box of e.target.elements) if (coded(box) && box.value) putRight(box); }, true);

/* ---------- what is missing or wrong in a box ---------- */
// It is written under the box itself, in the words of the site: the browser's own bubbles never show.
addEventListener('click', e => { const b = e.target.closest?.('button'); if (b?.form && b.type === 'submit') b.form.noValidate = true; }, true);
addEventListener('submit', e => { if (!complete(e.target)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
addEventListener('input', e => clear(e.target), true);

const note = box => document.getElementById(`wrong-${box.name}`);
function clear(box) {
  if (!box.name || !note(box)) return;
  note(box).remove();
  for (const el of [box.form?.elements[box.name] ?? box].flatMap(x => x instanceof RadioNodeList ? [...x] : [x])) { el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); }
}
function complain(box, words) {
  clear(box);
  const el = document.createElement('p');
  el.className = 'wrong'; el.id = `wrong-${box.name}`; el.textContent = words; el.setAttribute('role', 'alert');
  (box.closest('.secret, .field, .scorebox, .mark-line, .genders, .chooses') || box).after(el);
  box.setAttribute('aria-invalid', 'true'); box.setAttribute('aria-describedby', el.id);
}
const goOn = box => { box.focus({ preventScroll: true }); (note(box) || box).scrollIntoView({ block: 'center', behavior: still() ? 'auto' : 'smooth' }); };
const shake = el => { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); };

const SAYS = { gender: 'need_gender', list: 'need_list', day: 'need_day', hours: 'need_hours' };   // the rest are asked for by the name on the box
const LETTERS = { en: /^[^\u0600-\u06ff\u0400-\u04ff]+$/, ar: /^[\u0600-\u06ff\s./]+$/ };   // «د. سامى» is fine: the title is left out of the name (see core.js)
function missing(box) {
  const typed = box.type === 'radio' ? box.form.elements[box.name].value : box.value.trim();
  if (!typed) return box.required ? t(SAYS[box.name] || 'need', { what: box.closest('.field')?.querySelector('span').textContent || box.getAttribute('aria-label') }) : '';
  if (box.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(typed)) return t('e_bad_email');
  if (box.minLength > 0 && box.value.length < box.minLength) return t('e_weak');
  return LETTERS[box.lang]?.test(typed) === false ? t(box.lang === 'ar' ? 'e_arabic' : 'e_english') : '';
}
// Every box that is not right says so, and the typing goes on in the first of them.
function complete(form) {
  const boxes = [...form.elements].filter((box, i, all) => box.name && all.findIndex(x => x.name === box.name) === i), wrong = boxes.map(box => [box, missing(box)]).filter(x => x[1]);
  for (const [box, words] of wrong) complain(box, words);
  if (wrong.length) { shake(form); goOn(wrong[0][0]); }
  return !wrong.length;
}
// What the server would not take, and the box that is about.
const ABOUT = { bad_email: 'email number', email_taken: 'email', weak: 'password', twin_password: 'password', admin_password: 'password', wrong_password: 'password', login: 'password', full_name: 'name', two_names: 'name', item_exists: 'name', arabic: 'first', gender: 'gender', bad_id: 'studentId staffId number', id_taken: 'studentId', staff_id_taken: 'staffId', no_ta: 'number', already_ta: 'number', bad_code: 'code', bad_course_code: 'courseCode', code_used: 'courseCode', bad_group: 'groupLink', bad_telegram: 'telegram', bad_teams: 'teams', bad_discord: 'discord', bad_mail: 'mail', bad_whatsapp: 'whatsapp', bad_max: 'max', max_low: 'max', bad_score: 'score', no_students: 'list' };
function blame(form, code) {
  const name = ABOUT[code]?.split(' ').find(n => form.elements[n]);
  if (!name) return false;
  const box = form.elements[name] instanceof RadioNodeList ? form.elements[name][0] : form.elements[name];
  complain(box, t('e_' + code)); shake(form); goOn(box);
  return true;
}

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
export function sheet(html, handlers = {}, { onClose, large } = {}) {
  const wrap = document.createElement('div');
  wrap.className = `sheet-wrap ${large ? 'large' : ''}`;
  wrap.innerHTML = `<button class="scrim" data-close aria-label="${h('close')}" tabindex="-1"></button><div class="sheet" role="dialog" aria-modal="true"><div class="grip"><i></i></div><button class="round shut-sheet" data-close aria-label="${h('close')}">${icon('x')}</button><div class="sheet-body">${html}</div></div>`;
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

// A tick that bursts, for anything saved, with a word to whoever saved it.
export function celebrate(text = t('all_done')) {
  navigator.vibrate?.(40);
  document.getElementById('toast').className = ''; // an old message must not sit over the tick
  const el = document.createElement('div');
  el.className = 'burst'; el.setAttribute('role', 'status');
  el.innerHTML = `<div class="burst-mark">${Array.from({ length: 14 }, (_, i) => `<i class="b${i % 3}" style="--a:${i * 360 / 14}deg"></i>`).join('')}<svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="24"/><path d="M15 27l8 8 15-17"/></svg></div><p>${esc(text)}</p>`;
  document.body.append(el);
  setTimeout(() => el.remove(), 950);
}

/* ---------- camera and codes ---------- */
// What reads a code out of a picture is large, so it comes with the first camera and not before. If the internet drops it is fetched again.
let coming = false;
export function fetchReader() {
  if (coming || window.jsQR) return;
  const s = Object.assign(document.createElement('script'), { src: READER, onerror: () => setTimeout(() => { s.remove(); coming = false; }, 1500) });
  coming = true; document.head.append(s);
}
export function stopCamera() { S.camera?.getTracks().forEach(x => x.stop()); S.camera = null; }
export async function scanner(box, onToken) {
  fetchReader();
  try { S.camera = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }); }
  catch { return false; }
  box.innerHTML = '<video playsinline muted></video><i class="corners"></i><i class="beam"></i>';
  const video = box.querySelector('video'), canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true });
  video.srcObject = S.camera; await video.play();
  let last = '', lastAt = 0, busy = false;
  const loop = setInterval(async () => {
    if (!S.camera || !video.isConnected) return clearInterval(loop);
    if (busy || !video.videoWidth) return;
    if (!window.jsQR) return fetchReader();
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
