// A line that is new each time the site is opened: a quotation, or a hard moment in the life of someone well known.
// The squares of a code fly out and write it, the way the opening writes the university's name.
// The lines are in quotes.json and moments.json, the people in people.json: all three can grow without touching the code.
import { S, t, h, esc, bdi, icon, store, still, slideAway, $ } from './ui.js';
import { pickLine, personOf, speaker } from './util.js';
import { CODE, clamp, span, lerp, inOut, curve } from './scene.js';
import { introOver, rgb, tone, paint } from './intro.js';

const AWAY = 10_000;   // out of sight this long, coming back counts as opening the site again
const START = .55;     // seconds until the squares leave the code
const SPREAD = .6;     // from the first word to the last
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

// Two marks built from the squares of a code: quotation marks, and for a hard moment a way down and up again.
const mark = rows => rows.flatMap((row, y) => [...row].flatMap((c, x) => c === '#' ? [[x, y]] : []));
const QUOTED = mark(['.##..##', '##..##.', '###.###', '###.###']), FELL = mark(['##...##', '###.###', '.#####.', '..###..']);
const hue = x => x < 3 ? `color-mix(in srgb, var(--violet) ${Math.round(x / 3 * 100)}%, var(--blue))` : `color-mix(in srgb, var(--red) ${Math.round((x - 3) / 3 * 100)}%, var(--violet))`;

const text = (words, lang, cls) => `<p class="${cls}" lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}">${words.split(' ').map(w => `<span>${esc(w)}</span>`).join(' ')}</p>`;
// Who it is, in the language of the screen, with a way to read about them.
const by = line => {
  const p = personOf(speaker(line), people, S.lang), where = h(p.article ? 'wiki' : 'pictures');
  return `<div class="q-by">${line.person || line.attribution_status === 'verified' ? '' : `<small>${h('attributed')}</small>`}<a class="q-who" href="${p.href}" target="_blank" rel="noopener" aria-label="${esc(p.name)} - ${where}"><cite>${bdi(p.name)}</cite><span>${where}${icon('out')}</span></a>${p.role ? `<small class="q-role">${esc(p.role)}</small>` : ''}</div>`;
};
const kindName = line => h(line.person ? 'moment' : 'quote');
// The language of the screen leads. A quotation keeps its original English beside the translation; a story is told once.
export function lineHtml(line) {
  if (line.person) return `<p class="q-kind">${kindName(line)}</p>${text(line['text_' + S.lang], S.lang, 'q-main')}<i class="q-bar"></i>${by(line)}`;
  const other = S.lang === 'ar' ? 'en' : 'ar';
  return `${text(line['quote_' + S.lang], S.lang, 'q-main')}<i class="q-bar"></i>${text(line['quote_' + other], other, 'q-other')}${by(line)}`;
}
export const lineSize = line => { const n = line[(line.person ? 'text_' : 'quote_') + S.lang].length; return n < 45 ? 22 : n < 85 ? 19 : n < 125 ? 17.5 : 16; };
export const lineText = line => line.person ? `${line['text_' + S.lang]}\n${personOf(line.person, people, S.lang).name}` : `“${line['quote_' + S.lang]}”\n${personOf(line.author, people, S.lang).name}`;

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

const card = line => `<section class="quote ${line.person ? 'moment' : ''}" aria-label="${kindName(line)}" style="--size:${lineSize(line)}px">
    <svg class="q-mark" viewBox="0 0 7 4" aria-hidden="true">${(line.person ? FELL : QUOTED).map(([x, y], i) => `<rect x="${x + .07}" y="${y + .07}" width=".86" height=".86" rx=".14" style="fill:${hue(x)};--i:${i}"/>`).join('')}</svg>
    <button class="q-close" data-tip="close_line" aria-label="${h('close')}">${icon('x')}</button>
    ${lineHtml(line)}</section>`;
// The line standing on the home page, for whoever holds it.
export const standing = () => chosen;

// Fills the place kept for it on the home page. It plays once per opening; after that it simply stands there.
export async function showQuote() {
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
  keepSecret(el, line, 1600);
  try { write(el); } catch { el.classList.remove('waiting'); el.querySelector('canvas')?.remove(); }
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

function write(el) {
  const canvas = el.appendChild(document.createElement('canvas')), g = canvas.getContext('2d'), area = canvas.getBoundingClientRect(), ratio = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(area.width * ratio); canvas.height = Math.round(area.height * ratio);
  const css = getComputedStyle(el), [blue, violet, red, ink] = ['--blue', '--violet', '--red', '--ink'].map(name => rgb(css.getPropertyValue(name).trim()));

  // The words as they will stand, drawn out of sight to find where every square belongs.
  const main = el.querySelector('.q-main'), look = getComputedStyle(main), size = parseFloat(look.fontSize), rtl = main.dir === 'rtl';
  const mask = document.createElement('canvas'), c = mask.getContext('2d', { willReadFrequently: true });
  mask.width = canvas.width; mask.height = canvas.height;
  c.scale(ratio, ratio); c.font = `${look.fontWeight} ${look.fontSize} ${look.fontFamily}`; c.direction = main.dir; c.textAlign = 'left';
  const m = c.measureText('Aa'), up = m.fontBoundingBoxAscent ?? size, down = m.fontBoundingBoxDescent ?? size * .3;
  const spans = [...main.children], total = spans.reduce((n, w) => n + w.textContent.length, 0);
  let before = 0;
  const words = spans.map(w => {
    const r = w.getBoundingClientRect(), box = { x: r.left - area.left, y: r.top - area.top, w: r.width, h: r.height, from: before / total, share: w.textContent.length / total };
    before += w.textContent.length;
    c.fillText(w.textContent, box.x, box.y + (box.h - up - down) / 2 + up);
    return box;
  });
  const alpha = c.getImageData(0, 0, mask.width, mask.height).data;
  let step = Math.max(1.8, size / 11), points;
  do {
    points = [];
    for (const b of words) for (let y = b.y; y < b.y + b.h; y += step) for (let x = b.x; x < b.x + b.w; x += step) {
      if (alpha[((y * ratio | 0) * mask.width + (x * ratio | 0)) * 4 + 3] > 120) points.push([x, y, b.from + b.share * (rtl ? 1 - (x - b.x) / b.w : (x - b.x) / b.w)]);
    }
    step *= 1.2;
  } while (points.length > 1300);
  step /= 1.2;

  const middle = [area.width / 2, area.height / 2], side = Math.min(92, area.height * .4), cell = side / CODE.n;
  const dust = points.map(([x, y, along], n) => {
    const [cx, cy] = CODE.cells[(n * 37) % CODE.cells.length];
    const from = [middle[0] - side / 2 + (cx + Math.random()) * cell, middle[1] - side / 2 + (cy + Math.random()) * cell], turn = 1.3 + Math.random() * 1.3;
    return {
      from, to: [x, y], via: [(from[0] + x) / 2 - (from[1] - middle[1]) * turn, (from[1] + y) / 2 + (from[0] - middle[0]) * turn],
      wait: START + along * SPREAD + Math.random() * .1, time: .55 + Math.random() * .18, tint: along < .5 ? tone(blue, violet, along * 2) : tone(violet, red, along * 2 - 1),
    };
  });
  spans.forEach((w, i) => w.style.setProperty('--d', `${(START + (words[i].from + words[i].share / 2) * SPREAD + .5).toFixed(2)}s`));
  el.classList.replace('waiting', 'playing');

  const end = START + SPREAD + .1 + .73 + .25;
  let start = 0;
  const tick = now => {
    start ||= now;
    const t = (now - start) / 1000;
    if (t > end || !el.isConnected) return canvas.remove();
    g.setTransform(ratio, 0, 0, ratio, 0, 0); g.clearRect(0, 0, area.width, area.height);
    // The code pops up, a beam reads it, and it lights up in the university's colours.
    const p = span(t, 0, .32), grown = 1 + 2.4 * (p - 1) ** 3 + 1.4 * (p - 1) ** 2, lit = span(t, .3, START);
    for (const d of dust) {
      const q = clamp((t - d.wait) / d.time), e = inOut(q), gone = span(t, d.wait + d.time, d.wait + d.time + .22);
      if (gone >= 1) continue;
      let [x, y] = curve(d.from, d.via, d.to, e);
      if (p < 1) { x = lerp(middle[0], x, grown); y = lerp(middle[1], y, grown); }
      const s = lerp(cell * 1.04 * Math.max(0, grown), step * 1.08, e);
      g.globalAlpha = 1 - gone;
      g.fillStyle = q > .7 ? paint(d.tint, ink, (q - .7) / .3) : paint(ink, d.tint, lit);
      g.fillRect(x - s / 2, y - s / 2, s, s);
    }
    const beam = span(t, .2, START + .02);
    if (beam > 0 && beam < 1) {
      const y = middle[1] - side * .62 + side * 1.24 * beam, wide = side * .74, glow = g.createLinearGradient(middle[0] - wide, 0, middle[0] + wide, 0);
      [[0, blue, 0], [.25, blue, 1], [.5, violet, 1], [.75, red, 1], [1, red, 0]].forEach(([at, color, a]) => glow.addColorStop(at, `rgba(${color.join(',')},${a})`));
      g.globalAlpha = Math.sin(Math.PI * beam); g.fillStyle = glow; g.fillRect(middle[0] - wide, y - 1.5, wide * 2, 3);
      g.globalAlpha *= .16; g.fillRect(middle[0] - wide, y - 16, wide * 2, 16);
    }
    g.globalAlpha = 1;
    requestAnimationFrame(run);
  };
  // Whatever goes wrong while drawing, the words still come in by themselves.
  const run = now => { try { tick(now); } catch { canvas.remove(); } };
  requestAnimationFrame(run);
}
