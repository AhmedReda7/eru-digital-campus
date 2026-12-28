// Balls floating on water at the foot of the hero: throw them, press them, stir the water.
// Ported from the Hando project (components/pool.tsx). Decoration only; without motion it is a still picture.
import { $, t, h, icon } from './ui.js';

const FIELDS = ['cap', 'book', 'qr', 'chat', 'chart', 'check'];
const DEEP = 120, STEP = 1 / 120, GRAVITY = 1500, COLS = 56;

export const pool = () => `<div class="pool" aria-hidden="true"><p class="pool-hint">${h('pool_hint')}</p>${FIELDS.map((f, n) => `<span class="ball" style="--n:${n}">${icon(f)}</span>`).join('')}<svg viewBox="0 0 1200 ${DEEP}" preserveAspectRatio="none"><path d="M0 76q100-14 200 0t200 0 200 0 200 0 200 0 200 0V120H0Z"/></svg></div>`;

let stop = null;
export function mountPool() {
  stop?.(); stop = null;
  const area = $('.pool'); if (!area || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const hero = area.parentElement, path = area.querySelector(':scope>svg>path'), svg = path.ownerSVGElement, note = area.querySelector('.pool-hint');
  area.dataset.live = '1';
  let W = 0, H = 0, r = 0, frame = 0, before = 0, spare = 0, time = 0;
  const lift = new Float32Array(COLS), speed = new Float32Array(COLS);
  const calm = x => Math.sin(x / 95 + time * 1.1) * 5 + Math.sin(x / 43 - time * .8) * 2.5;
  const col = x => Math.max(0, Math.min(COLS - 1, Math.round((x / W) * (COLS - 1))));
  const level = x => H - 44 + calm(x) + lift[col(x)];
  const stir = (x, force) => { const c = col(x); for (let k = -2; k <= 2; k++) if (speed[c + k] !== undefined) speed[c + k] += force * (1 - Math.abs(k) * .3); };
  const balls = [...area.querySelectorAll('.ball')].map(el => ({ el, x: 0, y: 0, vx: 0, vy: 0, turn: 0, spin: 0, held: false, wet: true }));
  const measure = () => {
    const old = W; W = hero.clientWidth; H = hero.clientHeight; r = balls[0].el.offsetWidth / 2;
    svg.setAttribute('viewBox', `0 0 ${W} ${DEEP}`);
    balls.forEach((b, n) => { if (!old) { b.x = ((n + .5) * W) / balls.length; b.y = H - 44 - r * .36; } else { b.x = Math.min(W - r, (b.x / old) * W); b.y = Math.min(b.y, H - r); } });
  };
  const step = () => {
    time += STEP;
    for (let n = 0; n < COLS; n++) speed[n] += ((-lift[n] * 60 + ((lift[n - 1] ?? lift[n]) + (lift[n + 1] ?? lift[n]) - 2 * lift[n]) * 900) - speed[n] * 1.9) * STEP;
    for (let n = 0; n < COLS; n++) lift[n] = Math.max(-46, Math.min(40, lift[n] + speed[n] * STEP));
    for (const b of balls) {
      if (b.held) continue;
      const depth = (b.y + r - level(b.x)) / (2 * r), wet = depth > 0;
      b.vy += GRAVITY * STEP;
      if (wet) {
        b.vy -= (GRAVITY * Math.min(depth, 1) / .34) * STEP;
        b.vx += (level(b.x + 14) - level(b.x - 14)) * 9 * STEP;
        b.vy *= 1 - 3.2 * STEP; b.vx *= 1 - 1.1 * STEP; b.spin += (b.vx / r * .5 - b.turn * 3 - b.spin * 2) * STEP;
      }
      if (wet !== b.wet && Math.abs(b.vy) > 90) stir(b.x, Math.max(-260, Math.min(420, b.vy * .5)));
      b.wet = wet;
      b.x += b.vx * STEP; b.y += b.vy * STEP; b.turn += b.spin * STEP;
      if (b.x < r) { b.x = r; b.vx = Math.abs(b.vx) * .7; } else if (b.x > W - r) { b.x = W - r; b.vx = -Math.abs(b.vx) * .7; }
      if (b.y < r) { b.y = r; b.vy = Math.abs(b.vy) * .5; } else if (b.y > H - r * .4) { b.y = H - r * .4; b.vy = -Math.abs(b.vy) * .3; }
    }
    for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) {
      const a = balls[i], b = balls[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, over = 2 * r - d;
      if (over <= 0) continue;
      const nx = dx / d, ny = dy / d, hit = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny, sa = a.held ? 0 : b.held ? 1 : .5, sb = 1 - sa;
      a.x -= nx * over * sa; a.y -= ny * over * sa; b.x += nx * over * sb; b.y += ny * over * sb;
      if (hit > 0) { const push = hit * .88; if (!a.held) { a.vx -= nx * push * (b.held ? 2 : 1); a.vy -= ny * push * (b.held ? 2 : 1); } if (!b.held) { b.vx += nx * push * (a.held ? 2 : 1); b.vy += ny * push * (a.held ? 2 : 1); } }
    }
  };
  const paint = () => {
    const top = H - DEEP; let d = '';
    for (let x = 0; x <= W + 11; x += 12) { const f = (x / W) * (COLS - 1), c = Math.min(COLS - 2, Math.floor(f)), k = Math.min(1, f - c); d += `${x ? 'L' : 'M'}${x} ${(H - 44 + calm(x) + lift[c] * (1 - k) + lift[c + 1] * k - top).toFixed(1)}`; }
    path.setAttribute('d', `${d}V${DEEP}H0Z`);
    for (const b of balls) b.el.style.transform = `translate(${(b.x - r).toFixed(1)}px,${(b.y - r).toFixed(1)}px) rotate(${b.turn.toFixed(3)}rad)`;
  };
  const run = now => {
    if (!area.isConnected) return;
    spare = Math.min(.05, spare + (now - (before || now)) / 1000); before = now;
    while (spare >= STEP) { step(); spare -= STEP; }
    paint(); frame = requestAnimationFrame(run);
  };
  const played = () => { note.dataset.gone = '1'; };

  // One finger holds one ball. A short press makes it jump, a longer pull throws it.
  const ends = [];
  const listen = (el, name, f) => { el.addEventListener(name, f); ends.push(() => el.removeEventListener(name, f)); };
  for (const b of balls) {
    let far = 0, lastX = 0, lastY = 0, at = 0, id = -1;
    listen(b.el, 'pointerdown', e => { if (e.button || b.held) return; e.preventDefault(); id = e.pointerId; b.el.setPointerCapture(id); b.held = true; b.vx = b.vy = far = 0; lastX = e.clientX; lastY = e.clientY; at = e.timeStamp; b.el.dataset.held = '1'; played(); });
    listen(b.el, 'pointermove', e => {
      if (!b.held || e.pointerId !== id) return;
      const dx = e.clientX - lastX, dy = e.clientY - lastY, dt = Math.max(.004, (e.timeStamp - at) / 1000); lastX = e.clientX; lastY = e.clientY; at = e.timeStamp; far += Math.hypot(dx, dy);
      b.vx = b.vx * .5 + (dx / dt) * .5; b.vy = b.vy * .5 + (dy / dt) * .5;
      const above = b.y < level(b.x); b.x = Math.max(r, Math.min(W - r, b.x + dx)); b.y = Math.max(r, Math.min(H - r * .4, b.y + dy));
      if (above !== b.y < level(b.x) || !above) stir(b.x, Math.max(-90, Math.min(90, b.vy * .08)));
    });
    const drop = e => {
      if (!b.held || e.pointerId !== id) return;
      b.held = false; delete b.el.dataset.held;
      if (far < 8) { b.vy = -Math.min(1050, Math.sqrt(2 * GRAVITY * H * .38)); b.vx = (Math.random() - .5) * 420; b.spin = b.vx / 40; stir(b.x, 200); return; }
      if (e.timeStamp - at > 90) b.vx = b.vy = 0;
      const v = Math.hypot(b.vx, b.vy), most = 1900; if (v > most) { b.vx *= most / v; b.vy *= most / v; } b.spin = b.vx / 90;
    };
    listen(b.el, 'pointerup', drop); listen(b.el, 'pointercancel', drop);
  }
  listen(hero, 'click', e => {
    const q = hero.getBoundingClientRect(), x = e.clientX - q.left, y = e.clientY - q.top;
    if (y > H - 110 && !e.target.closest('.ball, a, button, input')) { stir(x, 420); played(); for (const b of balls) if (Math.abs(b.x - x) < 150) { b.vx += Math.sign(b.x - x || 1) * (150 - Math.abs(b.x - x)) * 2.4; b.vy -= 160; } }
  });

  measure();
  const size = new ResizeObserver(measure); size.observe(hero);
  const seen = new IntersectionObserver(([x]) => { cancelAnimationFrame(frame); before = 0; if (x.isIntersecting) frame = requestAnimationFrame(run); }); seen.observe(hero);
  // A small hop, one after another, says that they can move.
  const hops = balls.map((b, n) => setTimeout(() => { if (!b.held) { b.vy = -520; b.spin = n % 2 ? 2 : -2; } }, 600 + n * 130));
  stop = () => { cancelAnimationFrame(frame); hops.forEach(clearTimeout); size.disconnect(); seen.disconnect(); ends.forEach(f => f()); };
}
