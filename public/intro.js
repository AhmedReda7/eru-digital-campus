// The opening: a student shows their code, the assistant scans it, and the code's own squares
// fly off to write the university's name where the sign-in page keeps it.
// The assistant and the student are each one of three. A signed-in person sees their own figure with the other at random.
// Once per visit, and after signing in or picking a figure; a tap skips it; not shown when the phone asks for less motion.
import { STAGE, SCENE_END, FLOOR, CODE, clamp, span, lerp, inOut, curve, drawScene, drawFloor, codeAt, card } from './scene.js';
import { NAME, FIGURES } from './core.js';
import { h as say } from './ui.js';

const FLIGHT = 1.3;          // seconds from the code breaking up to the name being solid
const CODE_INK = [16, 19, 31];

const WHO = 'eru-who';           // on the device: the role and figure of whoever is signed in here, and whether they want the opening
const LAST = 'eru-intro-cast';  // on the device: the two of the last opening
const SEEN = 'eru-intro-7';     // for this visit: the openings already played

const read = (area, key, fallback) => { try { return JSON.parse(window[area].getItem(key)) ?? fallback; } catch { return fallback; } };
const write = (area, key, value) => { try { window[area].setItem(key, JSON.stringify(value)); } catch {} };
const seen = () => read('sessionStorage', SEEN, []);
const tag = me => me?.figure ? `${me.role}:${me.figure}` : 'guest';

export function remember(me) {
  write('localStorage', WHO, me ? { role: me.role, figure: me.figure, intro: me.intro } : null);
}

// Your own figure stays; whoever the device does not know is picked at random, never the same two as last time.
function casting(me) {
  const own = role => me?.role === role && me.figure ? [me.figure] : FIGURES, tutors = own('ta'), students = own('student');
  const last = read('localStorage', LAST, {});
  const pairs = tutors.flatMap(tutor => students.map(student => ({ tutor, student }))).filter(p => p.tutor !== last.tutor || p.student !== last.student);
  const cast = pairs[Math.random() * pairs.length | 0];
  write('localStorage', LAST, cast);
  return cast;
}

// On opening the site: once per visit, unless whoever is signed in here turned it off.
export function intro() {
  const who = read('localStorage', WHO, null);
  if (who?.intro !== false && !seen().length) play(who);
}

// After signing in or picking a figure: the opening with it, unless this visit has already had that one.
export function welcome(me, { again = false } = {}) {
  remember(me);
  if (me?.figure && me.intro !== false && (again || !seen().includes(tag(me)))) play(me);
}

// Asked for by hand, so it plays even if it is turned off.
export const replay = me => play(me || read('localStorage', WHO, null));

let over = Promise.resolve(), finish = () => {};
// Settles once the opening no longer covers the page.
export const introOver = () => over;

function play(me) {
  write('sessionStorage', SEEN, [...new Set([...seen(), tag(me)])]);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const root = document.documentElement;
  const el = document.createElement('div');
  el.className = 'intro';
  el.setAttribute('aria-hidden', 'true');
  const canvas = el.appendChild(document.createElement('canvas'));
  const g = canvas.getContext('2d');
  if (!g) return;
  el.insertAdjacentHTML('beforeend', `<span class="skip">${say('skip')}</span>`);
  document.body.append(el);
  root.classList.add('opening');
  over = new Promise(done => { finish = done; });

  const css = getComputedStyle(root), color = name => css.getPropertyValue(name).trim();
  const theme = { ink: color('--ink'), fill: color('--flag'), blue: color('--blue'), violet: color('--violet'), red: color('--red') };

  // The stage is fitted to the screen and re-fitted if the screen changes size.
  let w = 0, h = 0, s = 1, ox = 0, oy = 0, ratio = 1;
  const fit = () => {
    ratio = Math.min(devicePixelRatio || 1, 2);
    w = el.clientWidth; h = el.clientHeight;
    canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio);
    s = Math.min(w / STAGE.w, h / (STAGE.h + 40), 1.55);
    ox = (w - STAGE.w * s) / 2; oy = (h - STAGE.h * s) / 2 - 22 * s;
    el.style.setProperty('--s', s.toFixed(3));
  };
  const stage = () => g.setTransform(ratio * s, 0, 0, ratio * s, ratio * ox, ratio * oy);
  const screen = () => g.setTransform(ratio, 0, 0, ratio, 0, 0);
  fit();
  addEventListener('resize', fit);
  const who = casting(me);

  let frame = 0, safety = 0, start = 0, name = null, landed = false;
  const done = () => {
    cancelAnimationFrame(frame); clearTimeout(safety); removeEventListener('resize', fit);
    el.remove(); root.classList.remove('opening'); finish();
  };
  // The page shows through: its name is already where the squares are, the rest rises in.
  const land = () => {
    landed = true;
    document.querySelector('.campus-name')?.classList.add('still');
    root.classList.remove('opening'); finish();
    el.classList.add('landed');
    setTimeout(done, 500);
  };
  // One tap anywhere, and the page is there at once.
  el.onclick = () => { landed = true; root.classList.remove('opening'); finish(); el.classList.add('skipped'); setTimeout(done, 140); };

  const tick = now => {
    start ||= now;
    const t = (now - start) / 1000;
    screen(); g.clearRect(0, 0, w, h);
    if (t < SCENE_END) { stage(); drawScene(g, t, theme, who); }
    else {
      name ||= breakUp(w, h, ratio, s, ox, oy, theme);
      flight(t - SCENE_END);
      if (!landed && name.inPage && t >= SCENE_END + FLIGHT) land();
      // Signed in already, so there is no name on the page to land on: show it, then leave.
      if (!landed && !name.inPage && t >= SCENE_END + FLIGHT + .7) land();
    }
    frame = requestAnimationFrame(run);
  };
  // Whatever goes wrong while drawing, the page must not stay covered.
  const run = now => { try { tick(now); } catch { done(); } };

  function flight(t) {
    const { dust, to, ink, left, width, mask, step, area } = name;
    stage();
    const at = codeAt(SCENE_END), gone = span(t, 0, .28);
    if (gone < 1) { g.save(); g.globalAlpha = 1 - gone; card(g, at.x, at.y, at.scale, { screen: false }); g.restore(); }
    screen();
    // The bar the two stood behind becomes the line under the name.
    const bar = inOut(span(t, .05, .95)), from = { x: ox + FLOOR.x * s, y: oy + FLOOR.y * s, w: FLOOR.w * s, h: FLOOR.h * s };
    drawFloor(g, lerp(from.x, to.x, bar), lerp(from.y, to.y, bar), lerp(from.w, to.w, bar), lerp(from.h, to.h, bar), theme);
    // The code lights up in the university's colours, breaks up, and the letters set solid
    // from left to right behind the arriving squares.
    const lit = span(t, 0, .24), edge = left - 30 + (width + 70) * span(t, .84, FLIGHT);
    for (const p of dust) {
      const gone = clamp((edge - p.to[0]) / 30);
      if (gone >= 1) continue;
      const q = clamp((t - p.wait) / p.time), e = inOut(q), [x, y] = curve(p.from, p.via, p.to, e), size = lerp(p.size, step * 1.15, e);
      g.globalAlpha = 1 - gone;
      g.fillStyle = q > .68 ? paint(p.tint, ink, (q - .68) / .32) : paint(CODE_INK, p.tint, lit);
      g.fillRect(x - size / 2, y - size / 2, size, size);
    }
    for (const [from, to, alpha] of [[0, edge - 14, 1], [edge - 14, edge, .5]]) {
      if (to <= left - 30) continue;
      g.save(); g.beginPath(); g.rect(from, 0, Math.max(0, to - from), h); g.clip(); g.globalAlpha = alpha;
      g.drawImage(mask, area.x * ratio, area.y * ratio, area.w * ratio, area.h * ratio, area.x, area.y, area.w, area.h); g.restore();
    }
    g.globalAlpha = 1;
  }

  safety = setTimeout(done, 9000);
  frame = requestAnimationFrame(run);
}

// Every dark square of the code gets a place inside the letters of the name.
function breakUp(w, h, ratio, s, ox, oy, theme) {
  // The name as it will finally look, at the screen's own sharpness.
  const mask = document.createElement('canvas');
  mask.width = Math.round(w * ratio); mask.height = Math.round(h * ratio);
  const c = mask.getContext('2d', { willReadFrequently: true });
  c.setTransform(ratio, 0, 0, ratio, 0, 0);
  c.fillStyle = theme.ink;
  const letters = [...document.querySelectorAll('.campus-name i')];
  let size, to;
  if (letters.length) {
    const title = letters[0].closest('h1'), look = getComputedStyle(title), box = title.getBoundingClientRect();
    size = parseFloat(look.fontSize);
    c.font = `${look.fontWeight} ${look.fontSize} ${look.fontFamily}`;
    const m = c.measureText(NAME), up = m.fontBoundingBoxAscent ?? size * .97, down = m.fontBoundingBoxDescent ?? size * .25;
    for (const i of letters) { const r = i.getBoundingClientRect(); c.fillText(i.textContent, r.left, r.top + (r.height - up - down) / 2 + up); }
    to = { x: box.left + box.width / 2 - 66, y: box.bottom - 4, w: 132, h: 4 };
  } else {
    size = Math.min(38, w * .084);
    c.font = `800 ${size}px Alexandria, Plex, sans-serif`; c.textAlign = 'center';
    ['Egyptian Russian', 'University'].forEach((text, n) => c.fillText(text, w / 2, h * .46 + n * size * 1.35));
    to = { x: w / 2 - 66, y: h * .46 + size * 1.95, w: 132, h: 4 };
  }

  const data = c.getImageData(0, 0, mask.width, mask.height).data, step = Math.max(1.8, size / 15), points = [];
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
    if (data[((y * ratio | 0) * mask.width + (x * ratio | 0)) * 4 + 3] > 120) points.push([x, y]);
  }
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]), left = Math.min(...xs), width = Math.max(1, Math.max(...xs) - left);
  const area = { x: Math.floor(left - 8), y: Math.floor(Math.min(...ys) - 8), w: Math.ceil(width + 16), h: Math.ceil(Math.max(...ys) - Math.min(...ys) + 16) };
  const [blue, violet, red] = [theme.blue, theme.violet, theme.red].map(rgb);
  const code = codeAt(SCENE_END).box, cell = code.size / CODE.n * s;
  const middle = [ox + (code.x + code.size / 2) * s, oy + (code.y + code.size / 2) * s];
  const dust = points.map(([x, y], n) => {
    const [cx, cy] = CODE.cells[(n * 37) % CODE.cells.length];
    const from = [ox + code.x * s + (cx + Math.random()) * cell, oy + code.y * s + (cy + Math.random()) * cell];
    const along = (x - left) / width;
    // Every square leaves in the same turning direction, so the burst reads as one swirl.
    const turn = .9 + Math.random() * .7;
    return {
      from, to: [x, y], via: [(from[0] + x) / 2 - (from[1] - middle[1]) * turn, (from[1] + y) / 2 + (from[0] - middle[0]) * turn],
      wait: .08 + along * .34 + Math.random() * .1, time: .6 + Math.random() * .16, size: cell * 1.02,
      tint: along < .5 ? tone(blue, violet, along * 2) : tone(violet, red, along * 2 - 1),
    };
  });
  return { dust, to, step, mask, left, width, area, ink: rgb(theme.ink), inPage: !!letters.length };
}

function rgb(value) {
  if (value.startsWith('rgb')) return value.match(/\d+/g).slice(0, 3).map(Number);
  const hex = value.slice(1), full = hex.length === 3 ? [...hex].map(c => c + c).join('') : hex;
  return [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16) || 0);
}
const tone = (a, b, p) => a.map((v, i) => Math.round(lerp(v, b[i], p)));
const paint = (a, b, p) => `rgb(${tone(a, b, clamp(p)).join(',')})`;
