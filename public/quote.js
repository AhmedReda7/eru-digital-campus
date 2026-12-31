// A line that is new each time the site is opened: a quotation, a hard moment in the life of someone well known, or a lesson from one.
// Its words come in one after another; nothing else moves.
// The lines are in quotes.json and moments.json, the people in people.json: all three can grow without touching the code.
import { S, t, h, esc, bdi, icon, store, still, slideAway, $ } from './ui.js';
import { pickLine, personOf, speaker } from './util.js';
import { introOver } from './intro.js';

const AWAY = 10_000;   // out of sight this long, coming back counts as opening the site again
const BEAT = 70;       // milliseconds between two words
const SPREAD = 1200;   // from the first word to the last at most, however long the line is
const READING = 280;   // milliseconds to read a word: a story's name waits until the story has been read
const GUESSING = 1700; // and a moment more to guess
let library = null, people = {}, chosen = null, played = false, leftAt = 0;

// The next line nobody has seen on this device.
export async function nextLine() {
  library ||= S.api.library();
  let all;
  try { all = await library; } catch { library = null; return null; }
  people = all.people;
  let seen = [];
  try { seen = JSON.parse(store.get('eru-quotes')) || []; } catch {}
  const next = pickLine([...all.quotes, ...all.moments], seen);
  store.set('eru-quotes', JSON.stringify(next.seen));
  return next.line;
}

// What a line is. A lesson is nobody's words, so it never stands in quotation marks.
export const lineKind = line => line.person ? 'moment' : line.attribution_status === 'lesson' ? 'lesson' : 'quote';
// Their marks are built from squares: quotation marks, a way down and up again, and steps going up.
const mark = rows => rows.flatMap((row, y) => [...row].flatMap((c, x) => c === '#' ? [[x, y]] : []));
const MARKS = { quote: mark(['.##..##', '##..##.', '###.###', '###.###']), moment: mark(['##...##', '###.###', '.#####.', '..###..']), lesson: mark(['.....##', '...####', '.######', '#######']) };
const hue = x => x < 3 ? `color-mix(in srgb, var(--violet) ${Math.round(x / 3 * 100)}%, var(--blue))` : `color-mix(in srgb, var(--red) ${Math.round((x - 3) / 3 * 100)}%, var(--violet))`;

const text = (words, lang, cls) => `<p class="${cls}" lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}">${words.split(' ').map((w, i) => `<span style="--i:${i}">${esc(w)}</span>`).join(' ')}</p>`;
// Who it is, in the language of the screen, with a way to read about them.
const by = line => {
  const p = personOf(speaker(line), people, S.lang), where = h(p.article ? 'wiki' : 'pictures');
  const said = line.person || line.attribution_status === 'verified' ? '' : h(lineKind(line) === 'lesson' ? 'lesson_from' : 'attributed');
  return `<div class="q-by">${said ? `<small>${said}</small>` : ''}<a class="q-who" href="${p.href}" target="_blank" rel="noopener" aria-label="${esc(p.name)} - ${where}"><cite>${bdi(p.name)}</cite><span>${where}${icon('out')}</span></a>${p.role ? `<small class="q-role">${esc(p.role)}</small>` : ''}</div>`;
};
// The language of the screen leads. A quotation keeps its original English beside the translation; a story is told once.
export function lineHtml(line) {
  if (line.person) return `<p class="q-kind">${h('moment')}</p>${text(line['text_' + S.lang], S.lang, 'q-main')}<i class="q-bar"></i>${by(line)}`;
  const other = S.lang === 'ar' ? 'en' : 'ar';
  return `${text(line['quote_' + S.lang], S.lang, 'q-main')}<i class="q-bar"></i>${text(line['quote_' + other], other, 'q-other')}${by(line)}`;
}
export const lineSize = line => { const n = line[(line.person ? 'text_' : 'quote_') + S.lang].length; return n < 45 ? 22 : n < 85 ? 19 : n < 125 ? 17.5 : 16; };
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

const card = line => `<section class="quote" aria-label="${h(lineKind(line))}" style="--size:${lineSize(line)}px">
    <svg class="q-mark" viewBox="0 0 7 4" aria-hidden="true">${MARKS[lineKind(line)].map(([x, y], i) => `<rect x="${x + .07}" y="${y + .07}" width=".86" height=".86" rx=".14" style="fill:${hue(x)};--i:${i}"/>`).join('')}</svg>
    <button class="q-close" data-tip="close_line" aria-label="${h('close')}">${icon('x')}</button>
    ${lineHtml(line)}</section>`;
// The line standing on the home page, for whoever holds it.
export const standing = () => chosen;

// Fills the place kept for it on the home page. It plays once per opening; after that it simply stands there.
export async function showQuote() {
  if (!S.me.quotes) return;   // turned off on the account page
  const line = await (chosen ||= nextLine()), slot = $('#quote');
  if (!line || !slot) return;
  slot.innerHTML = card(line);
  const el = slot.firstElementChild;
  slideAway(el, () => dismiss(slot));
  el.querySelector('.q-close').onclick = () => { el.classList.add('leaving'); setTimeout(() => dismiss(slot), still() ? 0 : 200); };
  if (played || still()) return;
  el.classList.add('waiting');
  await introOver();
  await Promise.race([document.fonts.ready, new Promise(done => setTimeout(done, 600))]);
  await new Promise(done => setTimeout(done, 220));   // the page has settled
  if (played || !el.isConnected) return;
  played = true;
  const words = el.querySelectorAll('.q-main span').length, beat = Math.min(BEAT, SPREAD / words);
  el.style.setProperty('--beat', `${beat}ms`); el.style.setProperty('--end', `${Math.round(beat * words)}ms`);
  el.classList.replace('waiting', 'playing');
  keepSecret(el, line, 700);
}

// Gone until the next opening; what is below moves up.
function dismiss(slot) {
  chosen = Promise.resolve(null);
  slot.style.height = `${slot.offsetHeight}px`;
  slot.innerHTML = '';
  requestAnimationFrame(() => { slot.style.height = '0px'; });
  setTimeout(() => slot.removeAttribute('style'), 300);
}

// On a phone the site often stays open behind other apps, so returning to it is an opening too.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { leftAt = Date.now(); return; }
  if (!S.me || !leftAt || Date.now() - leftAt < AWAY) return;
  chosen = null; played = false;
  showQuote();
});
