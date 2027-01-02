// New year: snow on the first page, from the end of December to the middle of January (see `snowing` in util.js).
// It falls, and lies on the boxes of the page and along its foot. A finger wipes it off, and what was wiped is a ball: to roll in more snow, to throw, to break, and to put on another one, which makes a snowman.
// The page is as it always is under it: whatever can be pressed is pressed, and a finger that moves up or down still moves the page. When nobody is there it stops falling, and nothing is drawn.
// This file is fetched only while it snows (see assets.js), and knows nothing of the site but what `enter` is given.

const CELL = 4;                                   // the width of one column of snow
const SHELF = 11, FLOOR = 26;                     // how deep it gets by itself, on a box and along the foot
const PULL = 1700, BREAKS = 1180, FLUFF = .85;  // how fast a ball falls, the speed at which it breaks, and how much larger it is than the snow that went into it
const SMALL = 9, BIG = 48, LEVELS = 3, MANY = 7;  // the size of a ball, how many may stand on one another, and how many there may be
const GAZE = 6;                                   // how long a snowman goes on looking at where something was
const AWAKE = 45;                                 // seconds of snow after the last touch

/* ---------- snow that lies: a row of columns ---------- */
// `round`: how round the corners of the box are. There is less snow on them, and it follows them down.
export function pile(width, most, round = 0) {
  const n = Math.max(3, Math.ceil(width / CELL) + 1), end = i => Math.min(i, n - 1 - i) * CELL;
  return {
    n, width, most, h: new Float32Array(n), due: new Float32Array(n), dirty: true,
    cap: Float32Array.from({ length: n }, (_, i) => round ? most * Math.min(1, Math.sqrt(end(i) / 30)) : most),
    low: Float32Array.from({ length: n }, (_, i) => end(i) < round ? Math.min(7, round - Math.sqrt(round ** 2 - (round - end(i)) ** 2)) : 0),
  };
}
const column = (p, x) => Math.max(0, Math.min(p.n - 1, Math.round(x / CELL)));
export const depth = (p, x) => p.h[column(p, x)];
export const weight = p => p.h.reduce((a, b) => a + b, 0) * CELL;
// Snow comes down on one place and a little around it. What is more than can lie there is lost, unless it is a `heap`.
export function add(p, x, mass, around = 14, heap = false) {
  const at = x / CELL, reach = around / CELL, from = Math.max(0, Math.ceil(at - reach)), to = Math.min(p.n - 1, Math.floor(at + reach)), part = i => 1 + Math.cos(Math.PI * (i - at) / reach);
  let all = 0; for (let i = from; i <= to; i++) all += part(i);
  for (let i = from; i <= to && all; i++) { const h = p.h[i] + mass * part(i) / all / CELL; p.h[i] = Math.max(p.h[i], Math.min(h, heap ? p.most * 2.6 : p.cap[i])); }
  p.dirty = true;
}
// Takes the snow between two places away, and says how much it was.
export function take(p, from, to) {
  let mass = 0;
  for (let i = Math.max(0, Math.ceil(from / CELL)); i <= Math.min(p.n - 1, Math.floor(to / CELL)); i++) { mass += p.h[i] * CELL; p.h[i] = 0; p.due[i] = 0; }
  if (mass) p.dirty = true;
  return mass;
}
// A side that is too steep slides down, and one that is nearly so gets softer. Says whether anything moved.
export function level(p) {
  let moved = false;
  for (let i = 0; i < p.n - 1; i++) { const steep = Math.abs(p.h[i] - p.h[i + 1]) / CELL; if (steep > .45) { const down = ((steep - .42) * .05 + Math.max(0, steep - .7) * .2) * CELL * Math.sign(p.h[i] - p.h[i + 1]); p.h[i] -= down; p.h[i + 1] += down; moved = true; } }
  if (moved) p.dirty = true;
  return moved;
}
export const sizeOf = mass => Math.min(BIG, 4 + Math.sqrt(mass * FLUFF / Math.PI));
const massOf = r => Math.PI * (r - 4) ** 2 / FLUFF;

/* ---------- the sky ---------- */
const S = { on: false, host: null, caps: null, sky: null, c: null, say: {}, x: 0, w: 0, floor: 0, scale: 1, ground: null, shelves: [], flakes: [], bits: [], balls: [], hands: new Map(), ink: {}, frame: 0, last: 0, time: 0, touched: 0, odd: 0, watch: null, late: 0, eye: { x: 0, y: 0, at: -99 } };
const any = (a, b) => a + Math.random() * (b - a), some = list => list[Math.floor(Math.random() * list.length)];
const covered = () => document.querySelector('.sheet-wrap, .intro, .hold-card');
const typing = () => document.activeElement?.matches('input, textarea');
const fresh = p => { const a = any(0, 6), b = any(0, 6); for (let i = 0; i < p.n; i++) p.due[i] = p.cap[i] * (.56 + .2 * Math.sin(i * .11 + a) + .14 * Math.sin(i * .29 + b)); return p; };

function flake(y = -12) {
  const near = Math.random(), star = near > .82;
  return { x: any(S.x, S.x + S.w), y, near, star, r: star ? any(5, 7.5) : .9 + near * 1.9, fall: 26 + near * 52, sway: any(5, 15), at: any(0, 6), turn: any(-1, 1), a: any(0, 3) };
}
const many = () => Math.max(20, Math.min(80, S.w * S.floor / 9500)) * (weight(S.ground) < S.w * FLOOR * .2 ? 1.7 : 1);

// Where things are: the foot of the page, which is the bar of pages on a phone, and the boxes that snow can lie on.
function measure() {
  const bar = document.querySelector('.tabs')?.getBoundingClientRect(), under = bar && bar.width > innerWidth * .6, x = bar && !under && bar.left < 2 ? bar.right : 0, w = (bar && !under && bar.left > 2 ? bar.left : innerWidth) - x, floor = under ? bar.top : innerHeight;
  if (w !== S.w || floor !== S.floor || x !== S.x) {
    for (const b of S.balls) { b.y += floor - S.floor; b.x = Math.max(x + b.r, Math.min(x + w - b.r, b.x)); }
    Object.assign(S, { x, w, floor, scale: Math.min(2, devicePixelRatio || 1) });
    S.sky.style.cssText = `left:${x}px;width:${w}px;height:${floor}px`; S.sky.width = Math.round(w * S.scale); S.sky.height = Math.round(floor * S.scale);
    if (S.ground?.width !== w) { const old = S.ground; S.ground = pile(w, FLOOR); if (old) { for (let i = 0; i < S.ground.n; i++) S.ground.h[i] = old.h[Math.min(i, old.n - 1)]; } else fresh(S.ground); }
  }
  if (!S.caps?.isConnected) return;
  const home = S.caps.getBoundingClientRect(), old = new Map(S.shelves.map(s => [s.key, s])), page = getComputedStyle(document.body).backgroundColor, found = [];
  for (const el of S.host.querySelectorAll('*')) {
    if (found.length === 12) break;
    if (found.some(s => s.el.contains(el)) || el.closest('.top, .snow-caps')) continue;
    const r = el.getBoundingClientRect(); if (r.width < 110 || r.height < 30) continue;
    const c = getComputedStyle(el); if (c.visibility === 'hidden' || Number(c.opacity) < .5) continue;
    if (!(c.backgroundColor !== page && !/, 0\)$|^transparent$/.test(c.backgroundColor)) && !parseFloat(c.borderTopWidth) && c.boxShadow === 'none') continue;
    const over = found.filter(s => s.x < r.right && s.x + s.w > r.left && s.end <= r.top + 1).at(-1), room = Math.min(SHELF, r.top + scrollY - 3, over ? r.top - over.end - 2 : SHELF); if (room < 4) continue;
    const key = `${el.tagName}.${el.className}.${Math.round(r.width)}.${found.filter(s => s.el.className === el.className).length}`, round = Math.min(parseFloat(c.borderTopLeftRadius) || 0, r.height / 2), up = room + 12;
    const s = old.get(key) || { key, pile: fresh(pile(r.width, room, round)), canvas: Object.assign(document.createElement('canvas'), { className: 'snow-cap' }) };
    Object.assign(s, { el, x: r.left, y: r.top + scrollY, w: r.width, top: r.top, end: r.bottom, up }); old.delete(key);
    s.canvas.style.cssText = `left:${r.left - home.left}px;top:${r.top - home.top - up}px;width:${r.width}px;height:${up + 9}px`;
    if (s.canvas.parentNode !== S.caps) { S.caps.append(s.canvas); s.pile.dirty = true; }
    if (s.canvas.width !== Math.round(r.width * S.scale)) { s.canvas.width = Math.round(r.width * S.scale); s.canvas.height = Math.round((up + 9) * S.scale); s.pile.dirty = true; }
    found.push(s);
  }
  // A box that is gone lets its snow fall.
  for (const s of old.values()) { s.canvas.remove(); if (S.time > 1) for (let i = 2; i < s.pile.n; i += 5) { const mass = s.pile.h.slice(i - 2, i + 3).reduce((a, b) => a + b, 0) * CELL; if (mass > 3) bit(s.x + i * CELL, s.y - scrollY, any(-20, 20), any(0, 60), mass); } }
  S.shelves = found;
}
const shelfAt = s => s.y - scrollY;
function bit(x, y, vx, vy, mass = 0) { if (S.bits.length < 170) S.bits.push({ x, y, vx, vy, mass, r: mass ? Math.min(5, 1.4 + Math.sqrt(mass) * .32) : any(1, 2.4), life: mass ? 9 : any(.3, .6) }); }
function puff(x, y, n, push = 0) { for (let i = 0; i < n; i++) bit(x + any(-9, 9), y + any(-7, 3), push * any(.1, .4) + any(-45, 45), any(-130, -20)); }

/* ---------- balls ---------- */
const ball = (x, y, mass) => ({ x, y, vx: 0, vy: 0, a: any(0, 6), mass, r: sizeOf(mass), dots: Array.from({ length: 6 }, () => [any(0, 6.3), any(.2, .82), any(.05, .1)]), held: null, rest: false, on: null, up: null, press: 0, man: null });
const surface = x => S.floor - depth(S.ground, x - S.x) * .72;
const levels = b => { let n = 1; while (b.on) b = b.on; while (b.up) { b = b.up; n++; } return n; };
// Whatever stood on a ball that is taken away comes down.
function loosen(b) { if (b.on) { b.on.up = null; let base = b.on; while (base.on) base = base.on; base.man = null; } if (b.up) { b.up.on = null; b.up.rest = false; b.up = null; } b.on = b.man = null; b.rest = false; }
function burst(b) {
  loosen(b); S.balls.splice(S.balls.indexOf(b), 1); S.say.buzz?.(12);
  const n = Math.round(12 + b.r * .7); for (let i = 0; i < n; i++) { const way = any(0, 6.3), far = Math.random() * b.r; bit(b.x + Math.cos(way) * far, b.y + Math.sin(way) * far, b.vx * .22 + Math.cos(way) * any(40, 240), -Math.abs(b.vy) * .16 + Math.sin(way) * any(40, 220) - 60, b.mass * .92 / n); }
}
function stand(b, on) { Object.assign(b, { on, rest: true, vx: 0, vy: 0, press: 1, since: S.time, dx: (b.x - on.x) * .2 }); on.up = b; puff(b.x, b.y + b.r, 5); let base = on; while (base.on) base = base.on; base.man = null; }
function fly(b, dt) {
  b.vy += PULL * dt;
  const tops = S.balls.filter(o => o !== b && o.rest && !o.held), under = tops.find(o => !o.up && Math.abs(b.x - o.x) < o.r * 1.15 && b.y < o.y - o.r * .5);
  if (under && Math.abs(b.vx) < 380 && b.vy > 0) { b.vx *= Math.exp(-7 * dt); b.x += (under.x - b.x) * Math.min(1, 9 * dt); }   // a little help with aiming
  b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.vx / b.r * dt;
  if (b.x < S.x + b.r || b.x > S.x + S.w - b.r) { b.x = Math.max(S.x + b.r, Math.min(S.x + S.w - b.r, b.x)); if (Math.abs(b.vx) > BREAKS * 1.15) return burst(b); b.vx *= -.4; }
  const speed = Math.hypot(b.vx, b.vy);
  for (const o of tops) {
    const dx = b.x - o.x, dy = b.y - o.y, d = Math.hypot(dx, dy) || 1; if (d > (b.r + o.r) * .97) continue;
    if (speed > BREAKS * .8) { const top = (x => { while (x.up) x = x.up; return x; })(o); if (top.on || top.r < b.r * 1.4) { const push = Math.sign(b.vx || dx) * -1; loosen(top); top.vx = -push * any(120, 240); top.vy = -any(180, 300); } return burst(b); }
    if (!o.up && dy < 0 && Math.abs(dx) < o.r * .82 && levels(o) < LEVELS && b.r < o.r * 1.35 && b.vy >= 0) return stand(b, o);
    const nx = dx / d, ny = dy / d, into = b.vx * nx + b.vy * ny, off = (b.r + o.r) * .97 - d;
    b.x += nx * off; b.y += ny * off; if (into < 0) { b.vx -= 1.3 * into * nx; b.vy -= 1.3 * into * ny; }
  }
  const foot = surface(b.x) + b.r * .1;
  if (b.y + b.r > foot) {
    if (b.vy > BREAKS) return burst(b);
    if (b.vy > 260) { puff(b.x, foot, 6); b.press = Math.min(1, b.vy / 900); }
    b.y = foot - b.r; b.vy = b.vy > 190 ? -b.vy * .24 : 0;
    // It rolls on through the snow, and takes some of it along.
    if (Math.abs(b.vx) > 25 && b.r < BIG) { b.mass += take(S.ground, b.x - S.x - b.r * .3, b.x - S.x + b.r * .3); b.r = sizeOf(b.mass); }
    b.vx *= Math.exp(-2.1 * dt);
    if (Math.abs(b.vx) < 12 && !b.vy) Object.assign(b, { rest: true, vx: 0 });
  }
}
function ballsMove(dt) {
  for (const b of [...S.balls]) {
    if (!S.balls.includes(b)) continue;
    b.press = Math.max(0, b.press - dt * 4);
    if (b.held) {
      const { x, y, lift } = b.held, low = Math.max(0, Math.min(1, (S.floor - y - 16) / 60)), far = Math.min(1, 26 * dt), to = Math.max(S.x + b.r, Math.min(S.x + S.w - b.r, x)), was = b.x;
      b.x += (to - b.x) * far; b.y += (Math.min(y - (b.r + lift) * low * (lift ? 1 : 0), S.floor - b.r * .95) - b.y) * far; b.a += (b.x - was) / b.r * (low ? .4 : 1);
    } else if (b.on) { b.x += (b.on.x + b.dx - b.x) * Math.min(1, 14 * dt); b.y = b.on.y - (b.on.r + b.r) * .87; }
    else if (b.rest) { const foot = surface(b.x) + b.r * .1 - b.r; if (foot - b.y > 5) b.rest = false; else b.y += (foot - b.y) * Math.min(1, 8 * dt); } else fly(b, dt);
  }
  while (S.balls.length > MANY) { const old = S.balls.find(b => b.rest && !b.on && !b.up); if (!old) break; burst(old); }
  // Two of them, one on the other, are a snowman. It gets dressed when nothing was added for a moment.
  for (const b of S.balls) if (!b.on && b.up && b.rest) {
    let top = b; while (top.up) top = top.up;
    b.man ||= { dress: 0, wave: 0 };
    look(b.man, top, dt);
    if (S.time - (top.since ?? -9) < .7) continue;
    if (!b.man.dress) S.say.buzz?.(18);
    b.man.dress = Math.min(1, b.man.dress + dt * 2.4);
    if (b.man.dress === 1 && !b.met) { b.met = true; b.man.wave = 3; S.say.cheer?.(); keep(); }
    b.man.wave = Math.max(0, b.man.wave - dt);
  }
}
// A snowman watches what is done: the finger or the mouse, or a ball that is in the air. When nothing moves for a while he looks straight ahead again.
function look(man, head, dt) {
  const thrown = S.balls.find(b => !b.held && !b.rest && !b.on), hand = S.time - S.eye.at < GAZE ? S.eye : null, at = [...S.hands.values()].find(x => x.mine) || thrown || hand;
  const dx = at ? at.x - head.x : 0, dy = at ? at.y - head.y : 0, far = Math.hypot(dx, dy), part = far ? Math.min(1, far / (head.r * 2.2)) / far : 0, near = Math.min(1, 9 * dt);
  man.x = (man.x || 0) + (dx * part - (man.x || 0)) * near; man.y = (man.y || 0) + (dy * part - (man.y || 0)) * near;
  man.turning = Math.hypot(dx * part - man.x, dy * part - man.y) > .01;
}
function see(x, y) { Object.assign(S.eye, { x, y, at: S.time }); if (S.balls.some(b => b.man)) wake(); }
// The snowman of this year is still there the next time the page is opened on this phone.
function keep() {
  const base = S.balls.find(b => !b.on && b.up && b.rest), rs = []; for (let b = base; b; b = b.up) rs.push(Math.round(b.r));
  S.say.save?.(base ? JSON.stringify({ x: +((base.x - S.x) / S.w).toFixed(3), r: rs }) : '');
}
function bring(text) {
  let kept; try { kept = JSON.parse(text); } catch { return; }
  if (!Array.isArray(kept?.r) || kept.r.length < 2 || kept.r.length > LEVELS || !kept.r.every(r => r >= SMALL && r <= BIG) || !(kept.x >= 0 && kept.x <= 1)) return;
  let under = null;
  for (const r of kept.r) { const b = ball(S.x + kept.x * S.w, S.floor - r, massOf(r)); Object.assign(b, { rest: true, met: true, dx: 0, since: -9 }); if (under) { b.on = under; under.up = b; b.y = under.y - (under.r + r) * .87; } else b.man = { dress: 1, wave: 0 }; S.balls.push(b); under = b; }
}

/* ---------- hands ---------- */
const quiet = on => on.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true }));   // a press that goes on for long is about the ball, and not about the thing under it (see hold.js)
const ballAt = (x, y) => [...S.balls].reverse().find(b => !b.held && Math.hypot(b.x - x, b.y - y) < b.r + 11);
const snowAt = (x, y) => y < S.floor && y > S.floor - Math.max(16, depth(S.ground, x - S.x) + 14) && depth(S.ground, x - S.x) > 1 ? 'floor' : S.shelves.find(s => x > s.x && x < s.x + s.w && Math.abs(shelfAt(s) - depth(s.pile, x - s.x) / 2 - y) < 17 && depth(s.pile, x - s.x) > 1) && 'shelf';
const PRESSED = 'a, button, input, textarea, label, summary, [data-do]';
function reach(id, x, y, target, touch) {
  S.touched = S.time; wake();
  if (covered()) return null;
  const grabbed = ballAt(x, y), on = grabbed ? 'ball' : snowAt(x, y); if (!on) return null;
  if (on === 'shelf') for (let el = target; el && el !== S.host; el = el.parentElement) if (el.scrollWidth > el.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return null;   // a row that is pushed sideways itself
  const hand = { id, x, y, on, grabbed, target, mine: false, over: !!target.closest?.(PRESSED), lift: touch ? 10 : 0, mass: 0, ball: null, trail: [] };
  S.hands.set(id, hand);
  return hand;
}
// Whether this movement plays with the snow, or is the page's own.
function claims(hand, x, y) {
  const dx = Math.abs(x - hand.x), dy = Math.abs(y - hand.y);
  return hand.on === 'ball' || (hand.on === 'floor' && (!hand.over || dx >= dy)) || (hand.on === 'shelf' && dx >= dy);
}
// From here on it is ours: what would have followed the finger itself, such as a card that is pushed off the page, lets go of it.
function begin(hand) { hand.mine = true; quiet(hand.target); document.documentElement.classList.add('in-snow'); if (hand.grabbed && S.balls.includes(hand.grabbed)) { loosen(hand.grabbed); hand.ball = hand.grabbed; hand.ball.held = hand; } }
function move(hand, x, y, time) {
  const from = Math.min(hand.x, x), to = Math.max(hand.x, x), high = Math.min(hand.y, y), low = Math.max(hand.y, y), push = (x - hand.x) * 14, wide = 11 + (hand.ball?.r || 0) * .4;
  let got = 0;
  for (const s of S.shelves) { const at = shelfAt(s); if (high > at + 24 || low < at - 30 || to + wide < s.x || from - wide > s.x + s.w) continue; const mass = take(s.pile, from - wide - s.x, to + wide - s.x); if (mass > 4) puff(x, at - 4, Math.min(5, 1 + mass / 30), push); got += mass; }
  if (low + (hand.ball ? hand.ball.r * .5 : 12) > S.floor - Math.max(6, depth(S.ground, x - S.x)) && high < S.floor + 30) { const mass = take(S.ground, from - wide - S.x, to + wide - S.x); if (mass > 4) puff(x, S.floor - 8, Math.min(5, 1 + mass / 40), push); got += mass; }
  Object.assign(hand, { x, y }); hand.trail.push([x, y, time]); if (hand.trail.length > 12) hand.trail.shift();
  if (!got) return;
  if (hand.ball) { hand.ball.mass = Math.min(massOf(BIG), hand.ball.mass + got); hand.ball.r = sizeOf(hand.ball.mass); } else if ((hand.mass += got) > 26) { hand.ball = ball(x, y - 6, hand.mass); hand.ball.held = hand; S.balls.push(hand.ball); }
}
function drop(id, time = Infinity) {
  const hand = S.hands.get(id); if (!hand) return false;
  S.hands.delete(id); if (!S.hands.size) document.documentElement.classList.remove('in-snow');
  const b = hand.ball; if (!hand.mine) return false;
  if (b && S.balls.includes(b)) {
    // It goes on the way the finger was going.
    const late = hand.trail.filter(p => time - p[2] < 110), [from, to] = [late[0], late.at(-1)], speed = k => late.length < 2 ? 0 : Math.max(-1600, Math.min(1600, (to[k] - from[k]) / Math.max(12, to[2] - from[2]) * 1000));
    Object.assign(b, { held: null, rest: false, vx: speed(0), vy: speed(1) });
    if (b.r < SMALL) { b.mass = Math.max(b.mass, massOf(SMALL)); b.r = SMALL; }
  }
  setTimeout(keep, 1500);
  return true;
}
function touchstart(e) { see(e.changedTouches[0].clientX, e.changedTouches[0].clientY); for (const f of e.changedTouches) if (reach(f.identifier, f.clientX, f.clientY, e.target, true)?.grabbed) quiet(e.target); }
function touchmove(e) {
  see(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
  for (const f of e.changedTouches) {
    const hand = S.hands.get(f.identifier); if (!hand) continue;
    if (!hand.mine) { if (!e.cancelable || !claims(hand, f.clientX, f.clientY)) { S.hands.delete(f.identifier); continue; } begin(hand); }
    if (e.cancelable) e.preventDefault();
    move(hand, f.clientX, f.clientY, e.timeStamp);
  }
}
function touchend(e) { for (const f of e.changedTouches) drop(f.identifier, e.timeStamp); }
let swallow = false;
function mousedown(e) { if (!e.button && reach('mouse', e.clientX, e.clientY, e.target, false)?.grabbed) quiet(e.target); }
function mousemove(e) {
  see(e.clientX, e.clientY);
  const hand = S.hands.get('mouse'); if (!hand) return;
  if (!e.buttons) return drop('mouse', e.timeStamp);
  if (!hand.mine) { if (Math.hypot(e.clientX - hand.x, e.clientY - hand.y) < 3) return; begin(hand); getSelection()?.removeAllRanges(); }
  e.preventDefault(); move(hand, e.clientX, e.clientY, e.timeStamp);
}
function mouseup(e) { if (drop('mouse', e.timeStamp)) { swallow = true; setTimeout(() => { swallow = false; }, 50); } }
function click(e) { if (swallow) { swallow = false; e.preventDefault(); e.stopImmediatePropagation(); } }
function dragstart(e) { if (S.hands.size) e.preventDefault(); }

/* ---------- drawing ---------- */
function colours() { const css = getComputedStyle(S.sky), v = name => css.getPropertyValue(name).trim(); S.ink = { snow: v('--snow'), low: v('--snow-low'), edge: v('--snow-edge'), flake: v('--flake'), red: v('--accent'), twig: v('--twig') }; for (const s of S.shelves) s.pile.dirty = true; }
// The top of a pile from left to right, `part` of its height.
function along(c, p, x, y, part = 1) {
  const top = i => y + p.low[i] - p.h[i] * part;
  c.moveTo(x, top(0)); for (let i = 1; i < p.n; i++) c.quadraticCurveTo(x + (i - 1) * CELL, top(i - 1), x + (i - .5) * CELL, (top(i - 1) + top(i)) / 2);
  c.lineTo(x + p.width, top(p.n - 1));
}
function drawPile(c, p, x, y, foot) {
  const fill = (part, colour) => { c.beginPath(); along(c, p, x, y, part); for (let i = p.n - 1; i >= 0; i--) c.lineTo(x + Math.min(p.width, i * CELL), y + Math.max(foot, p.low[i] + foot)); c.closePath(); c.fillStyle = colour; c.fill(); };
  fill(1, S.ink.snow); fill(.42, S.ink.low);
  c.beginPath(); let open = false;
  for (let i = 0; i < p.n; i++) { const bare = p.h[i] < .7, X = x + Math.min(p.width, i * CELL), Y = y + p.low[i] - p.h[i]; if (bare) open = false; else if (open) c.lineTo(X, Y); else { c.moveTo(X, Y); open = true; } }
  c.strokeStyle = S.ink.edge; c.lineWidth = 1.2; c.lineJoin = 'round'; c.stroke();
}
function drawCap(s) {
  const c = s.canvas.getContext('2d'); s.pile.dirty = false;
  c.setTransform(S.scale, 0, 0, S.scale, 0, 0); c.clearRect(0, 0, s.w, s.up + 9);
  if (weight(s.pile) > 2) drawPile(c, s.pile, 0, s.up, 1);
}
function drawBall(c, b) {
  c.save(); c.translate(b.x - S.x, b.y + b.r * .12 * b.press); c.scale(1 + .1 * b.press, 1 - .12 * b.press);
  const disc = () => { c.beginPath(); c.arc(0, 0, b.r, 0, 7); };
  disc(); c.fillStyle = S.ink.snow; c.fill(); c.save(); disc(); c.clip();
  c.beginPath(); c.arc(0, 0, b.r * 1.1, 0, 7); c.arc(-b.r * .16, -b.r * .22, b.r * .98, 0, 7, true); c.fillStyle = S.ink.low; c.fill('evenodd');
  c.fillStyle = S.ink.low; for (const [way, far, size] of b.dots) { c.beginPath(); c.arc(Math.cos(way + b.a) * far * b.r, Math.sin(way + b.a) * far * b.r, size * b.r, 0, 7); c.fill(); }
  c.restore(); disc(); c.strokeStyle = S.ink.edge; c.lineWidth = 1.2; c.stroke(); c.restore();
}
// Arms, buttons and a scarf on the body, and on the head a face and the cap of whoever graduates.
function drawArms(c, body, man) {
  const r = body.r, show = man.dress, wave = man.wave > 0 ? Math.sin(man.wave * 9) * .22 : 0;
  c.save(); c.translate(body.x - S.x, body.y); c.strokeStyle = S.ink.twig; c.lineCap = 'round'; c.lineWidth = Math.max(1.6, r * .09);
  for (const side of [-1, 1]) { c.save(); c.scale(side, 1); c.translate(r * .8, -r * .2); c.rotate(-.55 - (side > 0 ? wave : 0)); c.beginPath(); c.moveTo(0, 0); c.lineTo(r * .95 * show, 0); if (show > .7) { c.moveTo(r * .6, 0); c.lineTo(r * .86, -r * .26); c.moveTo(r * .68, 0); c.lineTo(r * .92, r * .2); } c.stroke(); c.restore(); }
  c.restore();
}
function drawFace(c, head, body, man) {
  const r = head.r, show = man.dress, pop = show < 1 ? 1 + Math.sin(show * 3.14) * .25 : 1, dot = (x, y, size) => { c.beginPath(); c.arc(x, y, size, 0, 7); c.fill(); };
  c.save(); c.globalAlpha = Math.min(1, show * 2); c.translate(body.x - S.x, body.y); c.fillStyle = '#1d1d1d'; for (const y of [-.28, .12, .5]) dot(body.r * .04, body.r * y, body.r * .065 * pop); c.restore();
  c.save(); c.globalAlpha = Math.min(1, show * 2); c.translate(head.x - S.x, head.y);
  // the scarf
  c.fillStyle = '#1d1d1d'; c.beginPath(); c.moveTo(-r * .78, r * .56); c.quadraticCurveTo(0, r * 1.02, r * .78, r * .56); c.lineTo(r * .8, r * .84); c.quadraticCurveTo(0, r * 1.34, -r * .8, r * .84); c.closePath(); c.fill();
  c.save(); c.translate(r * .38, r * .98); c.rotate(-.16); c.fillRect(-r * .15, 0, r * .32, r * .74); c.fillStyle = '#fff'; c.fillRect(-r * .15, r * .5, r * .32, r * .08); c.restore();
  // the face, which turns a little towards what he looks at, and the eyes more
  const X = man.x || 0, Y = man.y || 0; c.save(); c.translate(X * r * .13, Y * r * .07);
  for (const side of [-1, 1]) {
    c.fillStyle = '#fff'; c.strokeStyle = '#1d1d1d'; c.lineWidth = Math.max(1, r * .045); c.beginPath(); c.arc(side * r * .31, -r * .17, r * .19 * pop, 0, 7); c.fill(); c.stroke();
    c.fillStyle = '#1d1d1d'; dot(side * r * .31 + X * r * .085, -r * .17 + Y * r * .085, r * .1 * pop);
  }
  for (let i = -2; i <= 2; i++) dot(i * r * .15, r * (.46 - i * i * .035), r * .042);
  // The nose points there too. Seen from the front it is only round.
  const tip = [X * r * .56 * pop, r * (.13 + Y * .2)], long = Math.hypot(tip[0], tip[1] - r * .1) || 1, [ox, oy] = [-(tip[1] - r * .1) / long * r * .1, tip[0] / long * r * .1];
  c.fillStyle = '#e8740c'; dot(0, r * .1, r * .1 * pop); c.beginPath(); c.moveTo(ox, r * .1 + oy); c.lineTo(...tip); c.lineTo(-ox, r * .1 - oy); c.closePath(); c.fill(); c.restore();
  // the cap, which comes down on the head
  c.rotate(-.1); c.translate(0, -(1 - show) * r * 1.2); c.fillStyle = S.ink.red;
  c.beginPath(); c.moveTo(-r * .56, -r * .74); c.lineTo(-r * .5, -r * 1.08); c.lineTo(r * .5, -r * 1.08); c.lineTo(r * .56, -r * .74); c.quadraticCurveTo(0, -r * .98, -r * .56, -r * .74); c.fill();
  c.beginPath(); c.moveTo(0, -r * 1.46); c.lineTo(r * 1.06, -r * 1.14); c.lineTo(0, -r * .84); c.lineTo(-r * 1.06, -r * 1.14); c.closePath(); c.fill(); c.strokeStyle = '#0003'; c.lineWidth = 1; c.stroke();
  const swing = Math.sin(S.time * 2.2) * .05 * (man.wave > 0 ? 3 : 0); c.strokeStyle = c.fillStyle = '#f0b429'; c.lineWidth = Math.max(1.2, r * .06); c.beginPath(); c.moveTo(0, -r * 1.15); c.lineTo(r * .76, -r * 1.06); c.lineTo(r * (.78 + swing), -r * .66); c.stroke(); c.fillRect(r * (.7 + swing), -r * .68, r * .16, r * .24);
  c.restore();
}
// Six arms, and two short ones on each.
function crystal(c, x, y, r, a) {
  for (let k = 0; k < 6; k++) { const way = a + k * Math.PI / 3, X = Math.cos(way), Y = Math.sin(way); c.moveTo(x, y); c.lineTo(x + X * r, y + Y * r); for (const side of [-1, 1]) { const w = way + side * .8; c.moveTo(x + X * r * .5, y + Y * r * .5); c.lineTo(x + X * r * .5 + Math.cos(w) * r * .36, y + Y * r * .5 + Math.sin(w) * r * .36); } }
}
function draw() {
  // Snow falls behind the boxes of the page, so what is written on them is read as always.
  const boxes = S.shelves.map(s => [s.x, s.x + s.w, shelfAt(s), s.end - s.top + shelfAt(s)]), seen = S.flakes.filter(f => !boxes.some(([l, r, t, b]) => f.x > l && f.x < r && f.y > t && f.y < b));
  const { c } = S, back = S.balls.filter(b => !b.held), front = S.balls.filter(b => b.held);
  c.setTransform(S.scale, 0, 0, S.scale, 0, 0); c.clearRect(0, 0, S.w, S.floor);
  c.fillStyle = c.strokeStyle = S.ink.flake; c.lineWidth = 1.1; c.lineCap = 'round';
  c.beginPath(); for (const f of seen) if (!f.star) { c.moveTo(f.x - S.x + f.r, f.y); c.arc(f.x - S.x, f.y, f.r, 0, 7); } c.fill();
  c.beginPath(); for (const f of seen) if (f.star) crystal(c, f.x - S.x, f.y, f.r, f.a); c.stroke();
  const men = back.filter(b => b.man?.dress > 0).map(base => { const parts = [base]; while (parts.at(-1).up) parts.push(parts.at(-1).up); return { man: base.man, head: parts.at(-1), body: parts.at(-2) }; });
  for (const { body, man } of men) drawArms(c, body, man);
  for (const b of back) drawBall(c, b);
  for (const { head, body, man } of men) drawFace(c, head, body, man);
  drawPile(c, S.ground, 0, S.floor, 2);
  c.fillStyle = S.ink.snow; c.strokeStyle = S.ink.edge; c.lineWidth = .8; c.beginPath(); for (const b of S.bits) { c.moveTo(b.x - S.x + b.r, b.y); c.arc(b.x - S.x, b.y, b.r, 0, 7); } c.fill(); c.stroke();
  for (const b of front) drawBall(c, b);
  for (const s of S.shelves) if (s.pile.dirty) drawCap(s);
}

/* ---------- time ---------- */
function step(dt) {
  S.time += dt;
  const snows = S.time - S.touched < AWAKE && !typing(), most = many();
  for (const p of [S.ground, ...S.shelves.map(s => s.pile)]) {
    let owed = 0; for (let i = 0; i < p.n; i++) if (p.due[i] > .01) { const more = p.due[i] * Math.min(1, dt * 3.2); p.h[i] += more; p.due[i] -= more; owed += more; } else if (p.h[i] > p.cap[i]) p.h[i] -= (p.h[i] - p.cap[i]) * dt * .06;
    if (owed) p.dirty = true; if (!p.calm || p.dirty) p.calm = !level(p);
  }
  S.flakes = S.flakes.filter(f => {
    const was = f.y; f.y += f.fall * dt; f.x += Math.sin(S.time * .9 + f.at) * f.sway * dt; f.a += f.turn * dt;
    const on = f.near > .4 && S.shelves.find(s => { const at = shelfAt(s) - depth(s.pile, f.x - s.x); return f.x > s.x + 3 && f.x < s.x + s.w - 3 && was <= at + 1 && f.y >= at; });
    if (on) add(on.pile, f.x - on.x, 20 + f.near * 16, 15); else if (f.y >= S.floor - depth(S.ground, f.x - S.x)) add(S.ground, f.x - S.x, 34 + f.near * 30, 24); else return true;
    if (snows && S.flakes.length <= most) Object.assign(f, flake()); else return false;
    return true;
  });
  if (snows && S.flakes.length < most && Math.random() < dt * 7) S.flakes.push(flake());
  S.bits = S.bits.filter(b => {
    b.vy += PULL * .75 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.vx *= Math.exp(-1.5 * dt); b.life -= dt;
    if (b.y < S.floor - depth(S.ground, b.x - S.x)) return b.life > 0;
    if (b.mass && b.x > S.x && b.x < S.x + S.w) add(S.ground, b.x - S.x, b.mass, 26, true);
    return false;
  });
  ballsMove(dt);
}
const busy = () => S.hands.size || S.bits.length || S.balls.some(b => b.held || !b.rest || b.press || (b.up && !b.on && (!b.man || b.man.dress < 1 || b.man.wave || b.man.turning)));
const watching = () => S.time - S.eye.at < GAZE && S.balls.some(b => b.man);
function tick(now) {
  S.frame = 0; if (!S.on || document.hidden) return;
  const gone = now - S.last; if (gone < 11) { S.frame = requestAnimationFrame(tick); return; }
  // Thirty pictures a second are enough for snow that only falls.
  if (!busy() && gone < 30) { S.frame = requestAnimationFrame(tick); return; }
  S.last = now;
  if (++S.odd % 40 === 0 && shifted()) again();
  if (!covered()) { const dt = Math.min(.05, gone / 1000); step(dt); draw(); }
  if (busy() || watching() || S.flakes.length || S.time - S.touched < AWAKE || [S.ground, ...S.shelves.map(s => s.pile)].some(p => p.due.some(d => d > .01))) S.frame = requestAnimationFrame(tick); else keep();
}
function wake() { if (S.on && !S.frame && !document.hidden) { S.last = performance.now(); S.frame = requestAnimationFrame(tick); } }
function stir() { S.touched = S.time; wake(); }
const shifted = () => S.shelves.some(s => !s.el.isConnected || Math.abs(s.el.getBoundingClientRect().top + scrollY - s.y) > 1);
function again() { clearTimeout(S.late); S.late = setTimeout(() => { if (S.on) { measure(); colours(); wake(); } }, 140); }

const HEARS = [['touchstart', touchstart, { passive: true }], ['touchmove', touchmove, { passive: false }], ['touchend', touchend], ['touchcancel', touchend], ['mousedown', mousedown], ['mousemove', mousemove], ['mouseup', mouseup], ['click', click, true], ['dragstart', dragstart, true], ['scroll', stir, { passive: true }], ['resize', again], ['visibilitychange', stir], ['keydown', stir], ['animationend', again]];
// `host` is the page that was just drawn. `say`: { cheer, buzz, save, kept } - what to do when a snowman is ready, how to shake the phone, and where the snowman is kept.
// `moving`: the page is still coming in, so its boxes are not where they will be.
export function enter(host, say) {
  const first = !S.sky, moving = say.moving && host !== S.host; Object.assign(S, { host, say });
  if (first) { S.sky = Object.assign(document.createElement('canvas'), { id: 'snow' }); S.sky.setAttribute('aria-hidden', 'true'); S.c = S.sky.getContext('2d'); S.caps = Object.assign(document.createElement('div'), { className: 'snow-caps' }); S.caps.setAttribute('aria-hidden', 'true'); S.watch = window.ResizeObserver && new ResizeObserver(again); matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', again); }
  if (!S.sky.isConnected) document.body.append(S.sky);
  S.watch?.disconnect();
  if (moving) { S.caps.remove(); S.caps.textContent = ''; S.shelves = []; setTimeout(() => { if (S.on && S.host === host && host.isConnected) lie(); }, 620); } else lie();
  if (!S.on) { S.on = true; for (const [name, run, how] of HEARS) document.addEventListener(name, run, how); addEventListener('resize', again); }
  S.touched = S.time; measure(); colours();
  if (first) { bring(say.kept); S.flakes = Array.from({ length: Math.round(many() * .7) }, () => flake(any(-S.floor * .5, S.floor * .7))); }
  wake();
}
function lie() { S.host.append(S.caps); S.watch?.observe(S.host); measure(); colours(); wake(); }
export function leave() {
  if (!S.on) return;
  S.on = false; cancelAnimationFrame(S.frame); S.frame = 0; clearTimeout(S.late); S.watch?.disconnect(); keep();
  for (const [name, run, how] of HEARS) document.removeEventListener(name, run, how); removeEventListener('resize', again);
  for (const id of [...S.hands.keys()]) drop(id);
  S.sky.remove(); S.caps.remove();
}
// For the tests of the whole page: what there is right now.
export const about = () => ({ awake: !!S.frame, flakes: S.flakes.length, shelves: S.shelves.map(s => Math.round(weight(s.pile))), ground: Math.round(weight(S.ground)), balls: S.balls.map(b => ({ x: Math.round(b.x), y: Math.round(b.y), r: Math.round(b.r), rest: b.rest, held: !!b.held, on: !!b.on, dressed: b.man?.dress === 1, looks: b.man ? [b.man.x || 0, b.man.y || 0].map(v => +v.toFixed(2)) : null })), floor: S.floor });
