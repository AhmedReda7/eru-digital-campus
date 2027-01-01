// A line that is new each time the site is opened: a quotation, a hard moment in the life of someone well known, or a lesson from one.
// Its words come in one after another; nothing else moves.
// The lines are in quotes.json and moments.json, the people in people.json: all three can grow without touching the code.
import { S, t, h, esc, bdi, icon, store, still, slideAway, call, toast, $, $$ } from './ui.js';
import { pickLine, personOf, speaker } from './util.js';
import { introOver } from './intro.js';
import { spokenTo } from './i18n.js';

const AWAY = 10_000;   // out of sight this long, coming back counts as opening the site again
const BEAT = 70;       // milliseconds between two words
const SPREAD = 1200;   // from the first word to the last at most, however long the line is
const READING = 280;   // milliseconds to read a word: a story's name waits until the story has been read
const GUESSING = 1700; // and a moment more to guess
let library = null, people = {}, chosen = null, played = false, gone = false, leftAt = 0;   // gone: put away until the next opening

// Everything there is to show, or nothing while there is no internet.
async function shelf() {
  library ||= S.api.library();
  try { const all = await library; people = all.people; return [...all.quotes, ...all.moments]; } catch { library = null; return null; }
}
// The next line nobody has seen on this device: of any kind, or only a quotation, or only a story.
export async function nextLine(kind) {
  const all = await shelf(); if (!all) return null;
  let seen = [];
  try { seen = JSON.parse(store.get('eru-quotes')) || []; } catch {}
  const next = pickLine(all.filter(x => !kind || lineKind(x) === kind), seen);
  store.set('eru-quotes', JSON.stringify(next.seen));
  return next.line;
}

// What a line is. A lesson is nobody's words, so it never stands in quotation marks.
export const lineKind = line => line.person ? 'moment' : line.attribution_status === 'lesson' ? 'lesson' : 'quote';
const kindHtml = line => { const kind = lineKind(line); return `<p class="q-kind">${icon(kind, true)}${kind === 'moment' || spokenTo(S.me, S.lang).name ? `<span>${h(kind === 'moment' ? 'moment' : 'for_you')}</span>` : ''}</p>`; };
// Each line stands on a colour of its own, with white on it at 6:1 or better.
const TONES = ['#8f1d2c', '#1d6b45', '#8a5300', '#842a4c', '#3c3c41', '#a33c12', '#5c3d2e', '#0f5f57'];
const tone = line => TONES[Number(String(line.id).replace(/\D/g, '')) % TONES.length];

const text = (words, lang, cls) => `<p class="${cls}" lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}">${words.split(' ').map((w, i) => `<span style="--i:${i}">${esc(w)}</span>`).join(' ')}</p>`;
// Who it is, in the language of the screen, with a way to read about them.
const by = line => {
  const p = personOf(speaker(line), people, S.lang), where = h(p.article ? 'wiki' : 'pictures');
  const said = line.person || line.attribution_status === 'verified' ? '' : h(lineKind(line) === 'lesson' ? 'lesson_from' : 'attributed');
  return `<div class="q-by">${said ? `<small>${said}</small>` : ''}<a class="q-who" href="${p.href}" target="_blank" rel="noopener" aria-label="${esc(p.name)} - ${where}"><cite>${bdi(p.name)}</cite><span>${where}${icon('out')}</span></a>${p.role ? `<small class="q-role">${esc(p.role)}</small>` : ''}</div>`;
};
// The language of the screen leads. A quotation keeps its original English beside the translation; a story is told once.
export function lineHtml(line) {
  if (line.person) return `${kindHtml(line)}${text(line['text_' + S.lang], S.lang, 'q-main')}${by(line)}`;
  const other = S.lang === 'ar' ? 'en' : 'ar';
  return `${kindHtml(line)}${text(line['quote_' + S.lang], S.lang, 'q-main')}${text(line['quote_' + other], other, 'q-other')}${by(line)}`;
}
export const lineSize = line => { const n = line[(line.person ? 'text_' : 'quote_') + S.lang].length; return n < 45 ? 25 : n < 85 ? 21 : n < 125 ? 19 : 17; };
export const lineText = line => {
  const { name } = personOf(speaker(line), people, S.lang), kind = lineKind(line), said = line[(line.person ? 'text_' : 'quote_') + S.lang];
  return kind === 'quote' ? `“${said}”\n${name}` : `${said}\n${kind === 'lesson' ? `${t('lesson_from')} ${name}` : name}`;
};

// A story keeps its name back until it has been read, or until someone asks.
export function keepSecret(el, line, wait = 0) {
  if (!line.person || still()) return;
  const box = el.querySelector('.q-by'), ask = document.createElement('button');
  ask.className = 'q-ask'; ask.dataset.tip = 'guess'; ask.textContent = t('guess');
  box.append(ask); box.classList.add('kept');
  const reveal = () => { if (ask.isConnected) { ask.remove(); box.classList.replace('kept', 'told'); } };
  ask.onclick = reveal;
  setTimeout(reveal, wait + line['text_' + S.lang].split(' ').length * READING + GUESSING);
}

/* ---------- lines that are kept, to be read again ---------- */
const lineOn = new WeakMap();   // the line that each card on the page shows
export const lineOf = el => lineOn.get(el);
export const isKept = line => S.me.kept.includes(String(line.id));
const keepButton = line => { const mine = isKept(line); return `<button class="q-save ${mine ? 'on' : ''}" data-tip="${mine ? 'line_kept' : 'line_keep'}" aria-pressed="${mine}" aria-label="${h(mine ? 'line_kept' : 'line_keep')}">${icon('save', mine)}<span>${h(mine ? 'line_kept' : 'line_keep')}</span></button>`; };
function wire(el, line) {
  lineOn.set(el, line);
  el.querySelector('.q-save').onclick = () => flipKept(line);
}
// Keeps a line with the account, or lets it go again. Every card that shows it follows.
export async function flipKept(line) {
  const id = String(line.id), keep = !isKept(line);
  if (!await call('keepLine', { id, keep })) return;
  S.me.kept = keep ? [id, ...S.me.kept] : S.me.kept.filter(x => x !== id);
  for (const el of $$('.quote')) if (lineOf(el)?.id === line.id) { el.querySelector('.q-save').outerHTML = keepButton(line); el.querySelector('.q-save').classList.add('pop'); wire(el, line); }
  toast(t(keep ? 'line_kept_note' : 'line_left_note'));
}
// The newest first. One that has left the library since is passed over. Nothing at all means that the library could not be read.
export async function keptLines() {
  const all = await shelf(), by = all && new Map(all.map(x => [String(x.id), x]));
  return by && S.me.kept.map(id => by.get(id)).filter(Boolean);
}
const frame = (line, inside) => `<section class="quote" aria-label="${h(lineKind(line))}" style="--size:${lineSize(line)}px;--tone:${tone(line)}">${keepButton(line)}${inside}</section>`;
// The kept ones as cards, and what makes their buttons work once they are on the page.
export const keptCards = lines => lines.map(line => frame(line, lineHtml(line))).join('');
export const wireKept = lines => $$('.kept .quote').forEach((el, i) => wire(el, lines[i]));

const card = line => frame(line, `
    <button class="q-close" data-tip="close_line" aria-label="${h('close')}">${icon('x')}</button>
    ${lineHtml(line)}
    <div class="q-acts"><button data-tip="another_quote" data-kind="quote">${icon('quote', true)}${h('another_quote')}</button><button data-tip="a_story" data-kind="moment">${icon('moment', true)}${h('a_story')}</button><button data-tip="quotes_stop">${icon('eye_off')}${h('quotes_stop')}</button></div>`);

// Whether the home page should keep a place for it.
export const quoteDue = () => S.me.quotes && !gone;
// Fills the place kept for it on the home page. It plays once per opening; after that it simply stands there.
export async function showQuote() {
  if (!S.me.quotes) return;   // turned off on the account page
  await S.asking;             // nothing plays behind a question
  const line = await (chosen ||= nextLine()), slot = $('#quote');
  if (!line || !slot) return;
  const el = draw(slot, line);
  if (played || still()) return;
  el.classList.add('waiting');
  await introOver();
  await Promise.race([document.fonts.ready, new Promise(done => setTimeout(done, 600))]);
  await new Promise(done => setTimeout(done, 220));   // the page has settled
  if (played || !el.isConnected) return;
  played = true;
  el.classList.remove('waiting');
  play(el, line);
}
// Puts a line in its place, with what can be done with it: another one, a story, or none at all from now on.
function draw(slot, line) {
  slot.innerHTML = card(line);
  const el = slot.firstElementChild, leave = () => { el.classList.add('leaving'); setTimeout(() => dismiss(slot), still() ? 0 : 200); };
  slideAway(el, () => dismiss(slot));
  wire(el, line);
  el.querySelector('.q-close').onclick = leave;
  for (const b of el.querySelectorAll('[data-kind]')) b.onclick = () => change(slot, b.dataset.kind);
  el.querySelector('[data-tip=quotes_stop]').onclick = async () => { if (!await call('setPrefs', { quotes: false })) return; S.me.quotes = false; leave(); toast(t('quotes_stopped')); };
  return el;
}
function play(el, line) {
  if (still()) return;
  const words = el.querySelectorAll('.q-main span').length, beat = Math.min(BEAT, SPREAD / words);
  el.style.setProperty('--beat', `${beat}ms`); el.style.setProperty('--end', `${Math.round(beat * words)}ms`);
  el.classList.add('playing');
  keepSecret(el, line, 700);
}
async function change(slot, kind) {
  const line = await nextLine(kind);
  if (!line || !slot.isConnected) return;   // without internet the one that stands there stays
  chosen = line; played = true;
  play(draw(slot, line), line);
}

// A new line is waiting the next time the home page shows, and plays.
export function freshLine() { chosen = null; played = gone = false; }
// Gone until the next opening, or until the lines are turned on again; what is below moves up.
function dismiss(slot) {
  chosen = Promise.resolve(null); gone = true;
  slot.style.height = `${slot.offsetHeight}px`;
  slot.innerHTML = '';
  requestAnimationFrame(() => { slot.style.height = '0px'; });
  setTimeout(() => { slot.removeAttribute('style'); slot.parentElement?.classList.remove('two-up'); }, 300);
}

// On a phone the site often stays open behind other apps, so returning to it is an opening too.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { leftAt = Date.now(); return; }
  if (!S.me || !leftAt || Date.now() - leftAt < AWAY) return;
  freshLine();
  showQuote();
});
