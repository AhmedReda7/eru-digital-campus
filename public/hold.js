// Press and hold anything and the site says what it is. A tap still does what it always did.
// The words come from the screen itself (tell), from the tips, or from what is written under the finger;
// an empty spot hands over a line from the library.
import { S, t, h, esc, bdi, tell, tip, copyText, still } from './ui.js';
import { NAME } from './core.js';
import { nextLine, lineHtml, lineSize, lineText, lineKind, keepSecret, lineOf, isKept, flipKept } from './quote.js';
import { replay } from './intro.js';

const WAIT = 450;   // milliseconds until a press counts as holding
const RING = 140;   // the ring starts later than any tap ends
const SLIP = 10;    // pixels a finger may move and still be holding
const EDGE = 12;    // pixels kept free around the bubble

const plain = el => (el?.innerText ?? '').replace(/\s+/g, ' ').trim();
const label = el => plain(el.querySelector('strong, cite')) || el.getAttribute('aria-label') || plain(el);
const pageKey = () => { const page = S.me?.role === 'admin' ? 'admin' : location.hash.split('/')[1] || (S.me?.doctor ? 'courses' : 'home'); return `page_${tip('page_' + page) ? page : 'home'}`; };

// A button, or anything marked with a tip.
function control(el) {
  const d = el.dataset ?? {};
  if (el.tagName === 'FORM' || el.matches(TYPED)) return null;
  let key = d.tip || d.do;
  if (!key && el.matches('form button:not([type=button])')) { const form = el.closest('form'); key = form.dataset.tip || form.dataset.do; }
  if (!key && 'close' in d) key = 'close';
  return key ? { title: label(el), note: tip(key), ...tell[d.do || d.tip]?.(el) } : null;
}

const HOSTS = { 'wa.me': 'whatsapp', 't.me': 'telegram', 'teams.microsoft.com': 'teams', '': 'mail', 'discord.com': 'discord_open', 'chat.whatsapp.com': 'group', 'www.google.com': 'pictures' };
function link(el) {
  if (!el.matches('a[href]')) return null;
  const href = el.getAttribute('href'), title = label(el);
  if (href[0] === '#') {
    const [, page, arg] = href.split('/');
    return { title, note: tip(el.classList.contains('back') ? 'back' : page === 'courses' ? `go_courses_${S.me?.role}` : `go_${page || 'home'}_${arg}`) || tip(`go_${page || 'home'}`) };
  }
  const host = el.hostname, { copy } = el.dataset;   // a way to reach someone says what to copy: a username is more use than its link
  return { title, text: copy, note: tip(el.closest('.credit') ? 'credit_chat' : host.endsWith('.wikipedia.org') ? 'article' : HOSTS[host] || 'out_link'), copy: [copy ? [t('copy'), copy] : [t('copy_link'), el.href]] };
}

// A box to type in. The phone's own menu, with Paste, stays; what a password says is never shown.
const TYPED = 'input:not([type=radio]), textarea';
function box(el) {
  const input = el.matches(TYPED) ? el : el.matches('label') ? el.querySelector(TYPED) : null;
  if (!input) return null;
  return {
    typed: true, title: input.getAttribute('aria-label') || plain(input.parentElement.querySelector('span')) || input.placeholder,
    note: input.readOnly ? t('copy_manual') : tip(input.dataset.tip) || tip('field_' + (input.id || input.name || input.dataset.on)) || tip('field'),
    copy: input.value && input.name !== 'password' && input.type !== 'range' ? [[t('copy'), input.value]] : [],
  };
}

// Where a line comes from, or that nobody can say.
const sourceOf = line => line.person || line.attribution_status === 'verified' ? { text: line.source, note: tip('source') } : { note: tip(lineKind(line) === 'lesson' ? 'lesson' : 'no_source') };
// To read it again later, or to let it go.
const keeping = line => [t(isKept(line) ? 'line_drop' : 'line_keep'), () => flipKept(line)];
const PARTS = {
  '.quote': el => { const line = lineOf(el); return line && { title: t(lineKind(line)), ...sourceOf(line), copy: [[t('copy'), lineText(line)]], acts: [keeping(line), ...(el.closest('.kept') ? [] : [[t('another'), another]])] }; },
  '.campus-name, .tabs-mark': () => ({ title: NAME, note: tip('campus'), acts: [[t('play_intro'), () => replay(S.me)]] }),
  '.credit': () => ({ title: t('credit'), note: tip('credit') }),
  '.top h1': el => ({ title: plain(el), note: tip(pageKey()) }),
  '.slots time, .week time': el => el.closest('.times-days') ? null : { title: [...el.children].map(plain).join(' – '), note: tip('period_time') },   // in the timetable of a course the section itself has more to say
  '.who-head': el => { const name = plain(el.querySelector('h2')), id = plain(el.querySelector('.id')); return { title: name, text: id, copy: [[t(id.includes('@') ? 'copy' : 'copy_id'), id], [t('copy_name'), name]] }; },   // a doctor has no ID, and is known to the admin by their email
  '.hero': el => { const name = plain(el.querySelector('h2') || document.querySelector('.top h1')); return { title: name, text: plain(el.querySelector('p')), copy: [[t('copy_name'), name]] }; },
  '.tally': el => ({ title: [...el.querySelectorAll('b, span')].map(plain).join(' '), note: tip('tally') }),
  '.qr-card': el => S.me.role === 'student' ? { title: t('my_qr'), note: tip('qr'), copy: [[t('copy_id'), S.me.studentId]] } : { title: plain(el.querySelector('h2')), note: tip('one_code'), copy: [[t('copy_id'), plain(el.querySelector('p'))]] },
  '.cam': () => ({ title: t('by_qr'), note: tip('cam') }),
  '.push-banner': el => ({ title: label(el), note: tip('banner') }),
  '.grip': () => ({ title: t('close'), note: tip('grip') }),
  '.wheel': el => ({ title: plain(el.querySelector('.on')), note: tip('spin') }),
  'summary': el => ({ title: plain(el), note: tip('sheet_details') }),
  '.intro': () => ({ title: NAME, note: tip('intro') }),
};
const part = el => { const found = Object.keys(PARTS).find(s => el.matches(s)); return found ? PARTS[found](el) : null; };

// Someone's name or an ID: to read in full or to copy. Names on every screen stand in a <bdi>.
function data(at) {
  const el = at.closest('.row-item') || at.closest('bdi')?.closest('h2, p, li, small') || at.closest('bdi'), title = plain(el?.querySelector('strong')) || plain(el);
  return title ? { el, title, text: plain(el.querySelector('small')), copy: [[t('copy'), title]] } : null;
}

async function about(target, x, y) {
  const start = document.elementFromPoint(x, y)?.closest('button:disabled') || target;   // a disabled button is never the target itself
  for (let el = start; el?.matches; el = el.parentElement) {
    const found = control(el) || link(el) || box(el) || await part(el);
    if (found) return { el, ...found };
  }
  // Headings, hints and empty spots have nothing of their own to add: a line from the library, for whoever wants them.
  return data(start) || (S.me?.quotes === false ? { note: tip('hint') } : { line: await nextLine() });
}

/* ---------- the bubble ---------- */
let bubble = null, before = null, lit = null;
const spot = () => bubble.querySelector('.hold-spot');
// The thing itself stays lit while everything else steps back. What has no edges of its own is lit around what is written in it.
function light() {
  const own = lit?.isConnected ? lit.getBoundingClientRect() : null;
  if (!own || own.width * own.height > innerWidth * innerHeight * .6) { spot().classList.add('none'); return null; }
  const css = getComputedStyle(lit), bare = css.backgroundImage === 'none' && /, 0\)$|^transparent$/.test(css.backgroundColor) && css.boxShadow === 'none' && css.borderTopWidth === '0px';
  let r = own;
  if (bare) { const range = document.createRange(); range.selectNodeContents(lit); const text = range.getBoundingClientRect(); if (text.width) r = text; }
  // A pressed button is drawn a little smaller for as long as the finger is on it.
  const grow = lit.offsetWidth ? lit.offsetWidth / own.width : 1, cx = own.left + own.width / 2, cy = own.top + own.height / 2;
  const box = { left: cx + (r.left - cx) * grow - 6, top: cy + (r.top - cy) * grow - 6, width: r.width * grow + 12, height: r.height * grow + 12 };
  for (const side of Object.keys(box)) spot().style[side] = `${box[side]}px`;
  spot().style.borderRadius = css.borderRadius === '0px' ? '14px' : css.borderRadius;
  return { ...box, bottom: box.top + box.height };
}
function close() {
  if (!bubble) return;
  const el = bubble;
  bubble = null;
  el.classList.add('out'); setTimeout(() => el.remove(), still() ? 0 : 160);
  before?.focus?.({ preventScroll: true }); before = null;
}

// A ring that closes around the finger until the press counts, and widens away when the bubble opens.
const CIRCLE = '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="42"/></svg>';
// Names in English and words in Arabic stand side by side here, so every part keeps its own direction.
const parts = value => [value].flat().filter(x => x || x === 0).map(bdi).join(' · ');
const inside = ({ title, text, note, list, line, copy = [], acts = [] }) => `${line ? `<div class="hold-line" style="--size:${lineSize(line)}px">${lineHtml(line)}</div>` : ''}
  ${title ? `<strong>${bdi(title)}</strong>` : ''}${text?.length ? `<p>${parts(text)}</p>` : ''}
  ${list?.length ? `<ul>${list.map(([name, value, more]) => `<li><span>${bdi(name)}</span><b>${bdi(value)}${more ? `<small>${bdi(more)}</small>` : ''}</b></li>`).join('')}</ul>` : ''}
  ${note ? `<p class="hold-note">${parts(note)}</p>` : ''}
  ${copy.length || acts.length ? `<div class="hold-acts">${[...copy, ...acts].map(([name]) => `<button class="pill">${esc(name)}</button>`).join('')}</div>` : ''}`;

function show(found, x, y, byKeyboard) {
  close();
  const el = document.createElement('div');
  el.className = `hold ${found.typed ? 'aside' : ''}`;   // a box to type in stays in the reader's hands
  el.innerHTML = `<button class="hold-veil" tabindex="-1" aria-label="${h('close')}"></button><i class="hold-spot"></i><div class="hold-ring gone" style="left:${x}px;top:${y}px" aria-hidden="true">${CIRCLE}</div><div class="hold-card" role="dialog" tabindex="-1" aria-label="${esc(found.title || t('quote'))}"></div>`;
  document.body.append(el);
  bubble = el; lit = found.el;
  el.querySelector('.hold-veil').onclick = close;
  fill(found);

  // Below the thing if there is room, else above it, else beside the finger. A box to type in brings the keyboard from below and the phone's own menu above.
  const r = light(), { typed } = found, box = el.querySelector('.hold-card'), { offsetWidth: w, offsetHeight: tall } = box;
  const fits = (top, floor = innerHeight) => top >= EDGE && top + tall <= floor - EDGE;
  const places = r ? [[r.bottom + 12, typed ? innerHeight * .56 : innerHeight], [r.top - tall - (typed ? 58 : 12)]] : [];
  const top = [...places, [y - tall - 34], [y + 34]].find(place => fits(...place))?.[0] ?? Math.max(EDGE, Math.min(innerHeight - tall - EDGE, y - tall / 2));
  const left = Math.max(EDGE, Math.min(innerWidth - w - EDGE, x - w / 2));
  box.style.cssText = `left:${left}px;top:${top}px;--ox:${x - left}px;--oy:${y - top}px`;
  if (byKeyboard) { before = document.activeElement; box.focus(); }
}

function fill(found) {
  const body = bubble.querySelector('.hold-card'), acts = [...(found.copy || []).map(([, value]) => () => copyText(String(value))), ...(found.acts || []).map(([, run]) => run)];
  body.innerHTML = inside(found);
  if (found.line) keepSecret(body, found.line);
  body.querySelectorAll('.hold-acts button').forEach((b, i) => { b.onclick = () => { if (acts[i] !== another) close(); acts[i](); }; });
}
const offer = line => ({ line, copy: [[t('copy'), lineText(line)]], acts: [...(S.me?.kept ? [keeping(line)] : []), [t('another'), another]] });
// The next line, in the bubble that is already open.
async function another() {
  const line = await nextLine();
  if (!line || !bubble) return;
  const box = bubble.querySelector('.hold-card'), middle = box.offsetTop + box.offsetHeight / 2;
  lit = null; light();
  fill(offer(line));
  box.style.top = `${Math.max(EDGE, Math.min(innerHeight - box.offsetHeight - EDGE, middle - box.offsetHeight / 2))}px`;
  box.style.left = `${(innerWidth - box.offsetWidth) / 2}px`;
  box.classList.remove('again'); void box.offsetWidth; box.classList.add('again');
}

/* ---------- the press ---------- */
let press = null, swallow = false, turn = 0;
function letGo() {
  if (!press) return;
  clearTimeout(press.soon); clearTimeout(press.now); press.ring?.remove();
  press = null;
}
async function held(target, x, y, byKeyboard) {
  const mine = turn, found = await about(target, x, y);
  if (mine !== turn || found.line === null) return;   // something else was touched while a line was loading, or there is no connection
  show(found.line ? { ...offer(found.line) } : found, x, y, byKeyboard);
}

addEventListener('pointerdown', e => {
  letGo(); swallow = false; turn++;
  if (bubble?.classList.contains('aside') && !bubble.contains(e.target)) close();
  if (!e.isPrimary || e.button || bubble) return;
  const { clientX: x, clientY: y, target } = e, now = { x, y, touch: e.pointerType !== 'mouse' };
  now.soon = setTimeout(() => {
    if (still()) return;
    now.ring = Object.assign(document.createElement('div'), { className: 'hold-ring', innerHTML: CIRCLE });
    now.ring.style.cssText = `left:${x}px;top:${y}px`;
    document.body.append(now.ring);
  }, RING);
  now.now = setTimeout(() => {
    letGo();
    // Letting go afterwards is not a tap, and whatever was following the finger stops following it.
    swallow = !target.closest?.(TYPED);
    target.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true }));
    if (swallow) getSelection()?.removeAllRanges();
    navigator.vibrate?.(14);
    held(target, x, y);
  }, WAIT);
  press = now;
}, true);
addEventListener('pointermove', e => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > SLIP) letGo(); }, true);
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, e => { letGo(); if (e.isTrusted && swallow) setTimeout(() => { swallow = false; }, 400); }, true);
addEventListener('scroll', () => { letGo(); if (bubble) light(); }, true);
addEventListener('click', e => { if (swallow) { swallow = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
// A phone's own menu, or its dragging of links, would get in the way of ours. A mouse keeps both, and so do boxes to type in.
addEventListener('dragstart', e => { if (press?.touch || bubble) e.preventDefault(); else letGo(); }, true);
addEventListener('contextmenu', e => { if ((bubble || press || e.pointerType === 'touch') && !e.target.closest?.(TYPED)) e.preventDefault(); }, true);
addEventListener('input', close, true);
addEventListener('hashchange', () => { turn++; close(); });
let wide = innerWidth;
addEventListener('resize', () => { if (innerWidth !== wide) { wide = innerWidth; close(); } });   // not for a keyboard that comes up
addEventListener('keydown', e => {
  if (bubble && e.key === 'Escape') { e.stopImmediatePropagation(); return close(); }
  const el = document.activeElement;
  if ((e.key !== 'ContextMenu' && !(e.key === 'F10' && e.shiftKey)) || !el || el === document.body || el.matches(TYPED)) return;
  e.preventDefault();
  const r = el.getBoundingClientRect();
  held(el, r.left + r.width / 2, r.top + r.height / 2, true);
}, true);
