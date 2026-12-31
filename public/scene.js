// The two people of the opening and what happens between them, drawn on a canvas.
// Everything here is a function of time, so any moment can be drawn on its own.

export const STAGE = { w: 390, h: 520 };
export const SCENE_END = 3.35;                                   // the code is in the middle, ready to break up
export const FLOOR = { x: 14, y: 422, w: 362, h: 14 };

const TAU = Math.PI * 2;
export const clamp = v => Math.min(1, Math.max(0, v));
export const span = (t, a, b) => clamp((t - a) / (b - a));
export const lerp = (a, b, p) => a + (b - a) * p;
export const inOut = p => p < .5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2;
const out = p => 1 - (1 - p) ** 3;
const back = p => 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2;   // a little past, then settle
const mix = (a, b, p) => [lerp(a[0], b[0], p), lerp(a[1], b[1], p)];
export const curve = (a, b, c, p) => mix(mix(a, b, p), mix(b, c, p), p);

// A decorative code: three finder squares and a fixed scatter. It holds no information.
export const CODE = (() => {
  const n = 21, cells = [];
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const eye = (x, y, ox, oy) => {
    const dx = x - ox, dy = y - oy;
    if (dx < -1 || dy < -1 || dx > 7 || dy > 7) return null;
    if (dx < 0 || dy < 0 || dx > 6 || dy > 6) return false;
    return !dx || !dy || dx === 6 || dy === 6 || (dx > 1 && dx < 5 && dy > 1 && dy < 5);
  };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (eye(x, y, 0, 0) ?? eye(x, y, n - 7, 0) ?? eye(x, y, 0, n - 7) ?? random() > .52) cells.push([x, y]);
  }
  return { n, cells };
})();

// ---------- drawing helpers ----------
export function rounded(g, x, y, w, h, r, fill) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
  if (fill) { g.fillStyle = fill; g.fill(); }
}
const oval = (g, x, y, rx, ry, fill) => { g.beginPath(); g.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), 0, 0, TAU); g.fillStyle = fill; g.fill(); };
const paths = new Map();
const path = d => {
  let p = paths.get(d);
  if (!p) { if (paths.size > 300) paths.clear(); paths.set(d, p = new Path2D(d)); }
  return p;
};
const shape = (g, d, fill) => { g.fillStyle = fill; g.fill(path(d)); };
const line = (g, d, color, width) => { g.strokeStyle = color; g.lineWidth = width; g.lineCap = g.lineJoin = 'round'; g.stroke(path(d)); };
const shade = (g, x0, y0, x1, y1, from, to) => { const f = g.createLinearGradient(x0, y0, x1, y1); f.addColorStop(0, from); f.addColorStop(1, to); return f; };
const fade = (g, alpha, draw) => { if (alpha <= 0) return; g.save(); g.globalAlpha *= Math.min(1, alpha); draw(); g.restore(); };

// A bent sleeve that narrows towards the wrist: discs along a curve, filled as one shape.
function sleeve(g, a, b, c, from, to, fill) {
  g.beginPath();
  for (let i = 0; i <= 40; i++) {
    const p = i / 40, [x, y] = curve(a, b, c, p), r = lerp(from, to, p) / 2;
    g.moveTo(x + r, y);
    g.arc(x, y, r, 0, TAU);
  }
  g.fillStyle = fill;
  g.fill();
}

const INK = '#241b2f';
// Eyes, brows, nose and mouth around the middle of a face. `look` turns them left or right.
function face(g, { look, blink, joy }) {
  const dx = look * 4.5;
  for (const side of [-1, 1]) {
    const x = side * 14 + dx;
    if (joy > .5) line(g, `M${x - 6} 4 Q${x} -4.5 ${x + 6} 4`, INK, 3.2);
    else { oval(g, x, 2, 3.9, 5.1 * (1 - blink) + .3, INK); oval(g, x + 1.3, .2, 1.3, 1.4 * (1 - blink), '#fff'); }
    line(g, `M${x - 7} ${-10 - joy * 3} Q${x} ${-14.5 - joy * 3.5} ${x + 7} ${-10.5 - joy * 3}`, INK, 2.5);
  }
  line(g, `M${dx * 1.35} 8 q3.5 6.5 -2.5 8`, 'rgba(130,60,35,.42)', 2.3);
  fade(g, .38, () => { oval(g, -23 + dx * .6, 17, 7.5, 5, '#ff5d6c'); oval(g, 23 + dx * .6, 17, 7.5, 5, '#ff5d6c'); });
  if (joy > .15) {
    g.beginPath(); g.moveTo(dx - 11.5, 23); g.quadraticCurveTo(dx, 23 + 21 * joy, dx + 11.5, 23); g.closePath(); g.fillStyle = '#7d1f3b'; g.fill();
    oval(g, dx, 23 + 8 * joy, 5.2 * joy, 2.7 * joy, '#ff8da2');
  } else line(g, `M${dx - 9} 25 Q${dx} 32.5 ${dx + 9} 25`, INK, 3);
}

// ---------- the student: a rose headscarf, a mustard jumper, a backpack strap ----------
const STUDENT = { skin: '#efb991', sleeve: '#f29c2b' };
function student(g, mood) {
  shape(g, 'M-80 240 C-80 152 -68 100 -34 84 C-14 76 14 76 34 84 C68 100 80 152 80 240 Z', shade(g, -60, 80, 70, 220, '#ffd873', '#ffa42e'));
  shape(g, 'M40 90 C66 106 80 152 80 240 L54 240 C56 176 52 122 40 90 Z', 'rgba(120,50,0,.12)');
  line(g, 'M50 100 C62 134 62 176 58 240', '#6d46e8', 12);
  line(g, 'M50 100 C62 134 62 176 58 240', 'rgba(255,255,255,.25)', 3);
  shape(g, 'M0 -64 C37 -64 59 -36 59 0 C59 26 55 46 64 66 C71 82 73 94 66 101 C46 110 24 113 0 115 C-28 113 -52 108 -69 97 C-71 84 -65 72 -61 58 C-56 40 -59 24 -59 0 C-59 -36 -37 -64 0 -64 Z', shade(g, -55, -55, 55, 110, '#ff80ab', '#d42f6c'));
  oval(g, 0, 4, 37, 43, STUDENT.skin);
  face(g, mood);
  shape(g, 'M-37.5 0 C-40 -52 40 -52 37.5 0 C32 -26 17 -36 0 -36 C-17 -36 -32 -26 -37.5 0 Z', '#ab2257');
  line(g, 'M-50 34 C-45 72 -18 93 28 95', 'rgba(105,0,45,.3)', 3.2);
  line(g, 'M47 40 C49 62 43 78 31 89', 'rgba(105,0,45,.22)', 3);
  line(g, 'M-42 -36 C-31 -52 -12 -58 8 -56', 'rgba(255,255,255,.38)', 5);
}

// ---------- the assistant: glasses, a navy jacket and the staff card on its lanyard ----------
const TUTOR = { skin: '#dc9c71', sleeve: '#233a93' };
function tutor(g, mood) {
  shape(g, 'M-84 240 C-84 140 -70 90 -36 74 C-16 64 16 64 36 74 C70 90 84 140 84 240 Z', shade(g, -70, 70, 70, 220, '#3f6be0', '#1b2a70'));
  rounded(g, -13, 30, 26, 46, 11, '#c4855c');
  shape(g, 'M-24 70 L0 134 L24 70 C10 64 -10 64 -24 70 Z', '#f7f8fc');
  shape(g, 'M-15 64 L-1 82 L-13 91 L-25 72 Z M15 64 L1 82 L13 91 L25 72 Z', '#dfe5f4');
  line(g, 'M-25 72 L-2 136 L-5 240', 'rgba(5,10,50,.3)', 3);
  line(g, 'M25 72 L2 136 L5 240', 'rgba(5,10,50,.3)', 3);
  line(g, 'M-19 72 C-15 108 -7 130 0 142 C7 130 15 108 19 72', '#ee2b47', 4.5);
  rounded(g, -17, 139, 34, 43, 6, '#fff');
  oval(g, 0, 154, 7, 7, '#a9b4d6');
  rounded(g, -10, 165, 20, 3.5, 2, '#5b688f');
  rounded(g, -7, 172, 14, 3, 1.5, '#b6bfd9');
  oval(g, -39, 8, 8, 10.5, TUTOR.skin); oval(g, 39, 8, 8, 10.5, TUTOR.skin);
  oval(g, 0, 3, 39, 46, TUTOR.skin);
  shape(g, 'M-38.6 8 C-37 36 -21 50 0 50 C21 50 37 36 38.6 8 C33 25 24 27 17 23 C10 18.5 -10 18.5 -17 23 C-24 27 -33 25 -38.6 8 Z', 'rgba(58,33,24,.5)');
  face(g, mood);
  shape(g, 'M-41 -3 C-50 -40 -29 -60 0 -58 C13 -67 41 -58 45 -34 C48 -23 44 -11 40 -1 C38 -17 34 -26 27 -30 C9 -21 -13 -20 -29 -30 C-35 -24 -40 -15 -41 -3 Z', shade(g, -30, -58, 30, -6, '#4a2f26', '#1d110d'));
  line(g, 'M-23 -46 C-11 -54 6 -54 20 -50', 'rgba(255,255,255,.2)', 4);
  const dx = mood.look * 4.5;
  for (const side of [-1, 1]) {
    const x = side * 15 + dx;
    oval(g, x, 2, 11.5, 11.5, 'rgba(190,225,255,.16)');
    g.beginPath(); g.arc(x, 2, 11.5, 0, TAU); g.strokeStyle = '#2b2442'; g.lineWidth = 2.6; g.stroke();
    line(g, `M${x + side * 11.5} 0 L${side * 39} 1`, '#2b2442', 2.2);
  }
  line(g, `M${dx - 3.5} 0 Q${dx} -3 ${dx + 3.5} 0`, '#2b2442', 2.4);
}

// ---------- phones ----------
export function code(g, x, y, size, color) {
  const m = size / CODE.n;
  g.fillStyle = color;
  for (const [cx, cy] of CODE.cells) g.fillRect(x + cx * m, y + cy * m, m + .25, m + .25);
}
// Her phone, screen towards us. `screen: false` leaves only the white card, for when the code flies off it.
export function card(g, x, y, scale, { screen = true } = {}) {
  g.save(); g.translate(x, y); g.scale(scale, scale);
  rounded(g, -30, -50, 60, 100, 12, '#141826');
  rounded(g, -26.5, -46.5, 53, 93, 9, '#fff');
  rounded(g, -9, -43, 18, 4, 2, '#141826');
  if (screen) { code(g, -23, -23, 46, '#10131f'); rounded(g, -13, 33, 26, 4, 2, '#c9cedd'); }
  g.restore();
}
// His phone, seen from the back.
function scanner(g, x, y, turn) {
  g.save(); g.translate(x, y); g.rotate(turn);
  rounded(g, -23, -41, 46, 82, 11, shade(g, -23, -41, 23, 41, '#5a6178', '#171b29'));
  rounded(g, -14, -34, 28, 16, 6, '#0d101a');
  oval(g, 6, -26, 5.2, 5.2, '#2f6dff'); oval(g, 4.6, -27.5, 1.6, 1.6, '#cfe0ff'); oval(g, -6, -26, 3, 3, '#3a4056');
  g.restore();
}
// Three fingers curl over one edge of a phone and the thumb rests on the other.
const fingers = (g, edge, y, width, side, skin) => { for (let i = 0; i < 3; i++) rounded(g, edge - (side > 0 ? 9 : 6), y + i * 9.4, 15, 8.6, 4.3, skin); rounded(g, edge - side * width - (side > 0 ? 3 : 7), y - 2, 10, 24, 5, skin); };

// Where her code is at a moment: in her hand at first, then large in the middle.
export function codeAt(t) {
  const p = inOut(span(t, 2.9, SCENE_END));
  const show = back(span(t, .85, 1.35));
  const [x, y] = mix(mix([258, 440], [243, 298], show), [195, 250], p);
  const scale = lerp(1, 3.35, p);
  return { x, y, scale, box: { x: x - 23 * scale, y: y - 23 * scale, size: 46 * scale } };
}

export function drawFloor(g, x, y, w, h, theme) {
  const part = (from, to, color) => { g.save(); g.beginPath(); g.rect(x + w * from, y - 1, w * (to - from), h + 2); g.clip(); rounded(g, x, y, w, h, h / 2, color); g.restore(); };
  part(0, 1 / 3, theme.fill); part(1 / 3, 2 / 3, theme.blue); part(2 / 3, 1, theme.red);
}

// The whole story, from two people popping up to her code filling the middle.
export function drawScene(g, t, theme) {
  const leave = inOut(span(t, 2.9, SCENE_END));
  const show = back(span(t, .85, 1.35)), aim = back(span(t, 1.05, 1.55));
  const meet = span(t, .85, 1.15) * (1 - span(t, 2.35, 2.55));   // eyes on each other, then on us
  const joy = span(t, 2.3, 2.45);
  const hop = Math.sin(Math.PI * span(t, 2.35, 2.75)) * 13;
  const blink = at => Math.max(0, 1 - Math.abs(t - at) / .09);
  const sunk = out(leave) * 250;
  const floorIn = out(span(t, 0, .45));

  g.save();
  g.beginPath(); g.rect(-200, -200, 790, FLOOR.y + 204); g.clip();   // everyone stands behind the bar

  // the assistant
  const tx = 86, ty = 232 + (1 - back(span(t, .22, .9))) * 260 + sunk - hop * .4;
  g.save(); g.translate(tx, ty); g.rotate(.035 * meet + .05 * Math.sin(Math.PI * span(t, 2.35, 2.8)));
  tutor(g, { look: meet, blink: blink(.95) + blink(2.85), joy });
  g.restore();
  const hisHand = mix([150, 486], [146, 346], aim), hisElbow = mix([188, 470], [186, 398], aim);
  const hisPhone = [hisHand[0] + 1, hisHand[1] - 46 + sunk], turn = lerp(-.5, .14, aim);
  if (aim > 0) {
    sleeve(g, [tx + 58, ty + 98], [hisElbow[0], hisElbow[1] + sunk], [hisHand[0] - 3, hisHand[1] + 9 + sunk], 36, 21, shade(g, 140, 320, 190, 400, '#2c48ab', TUTOR.sleeve));
    oval(g, hisHand[0] - 1, hisHand[1] + sunk, 15, 14, TUTOR.skin);
    scanner(g, hisPhone[0], hisPhone[1], turn);
    g.save(); g.translate(hisPhone[0], hisPhone[1]); g.rotate(turn); fingers(g, -23, 8, 46, -1, TUTOR.skin); g.restore();
  }

  // the student
  const sx = 304, sy = 232 + (1 - back(span(t, .1, .8))) * 260 + sunk - hop;
  g.save(); g.translate(sx, sy); g.rotate(-.04 * meet - .05 * Math.sin(Math.PI * span(t, 2.35, 2.8)));
  student(g, { look: -meet, blink: blink(.8) + blink(1.95), joy });
  g.restore();
  const phone = codeAt(t);
  const herHand = mix([268, 486], [252, 350], show), herElbow = mix([216, 470], [208, 404], show);
  const handY = -hop * .5 + sunk;
  if (show > 0) {
    sleeve(g, [sx - 54, sy + 100], [herElbow[0], herElbow[1] + handY], [herHand[0] - 2, herHand[1] + 8 + handY], 35, 20, shade(g, 200, 320, 260, 410, '#ffbc49', STUDENT.sleeve));
    oval(g, herHand[0] - 3, herHand[1] - 2 + handY, 15, 13.5, STUDENT.skin);
    if (!leave) {
      card(g, phone.x, phone.y - hop * .5, phone.scale);
      fingers(g, phone.x + 30 * phone.scale, phone.y + 18 - hop * .5, 60 * phone.scale, 1, STUDENT.skin);
    }
  }
  g.restore();

  drawFloor(g, FLOOR.x + FLOOR.w / 2 * (1 - floorIn), FLOOR.y, FLOOR.w * floorIn, FLOOR.h, theme);

  // the scan
  const beam = span(t, 1.5, 1.65) * (1 - span(t, 2.2, 2.32));
  const box = phone.box, lift = hop * .5;
  fade(g, beam, () => {
    const lens = [hisPhone[0] + 10, hisPhone[1] - 24];
    const light = g.createLinearGradient(lens[0], 0, box.x + box.size, 0);
    light.addColorStop(0, 'rgba(70,160,255,.75)'); light.addColorStop(1, 'rgba(70,200,255,.12)');
    g.beginPath(); g.moveTo(...lens); g.lineTo(box.x + box.size + 5, box.y - 9); g.lineTo(box.x + box.size + 5, box.y + box.size + 9); g.closePath(); g.fillStyle = light; g.fill();
    const y = box.y + box.size * (.5 - .5 * Math.cos(span(t, 1.55, 2.22) * Math.PI * 3));
    rounded(g, box.x - 10, y - 6, box.size + 20, 12, 6, 'rgba(45,255,138,.28)');
    rounded(g, box.x - 8, y - 1.8, box.size + 16, 3.6, 2, '#21d46e');
    const b = 9 + Math.sin(t * 14) * 1.2, l = box.x - b, r = box.x + box.size + b, top = box.y - b, bottom = box.y + box.size + b;
    line(g, `M${l} ${top + 13}V${top}H${l + 13} M${r - 13} ${top}H${r}V${top + 13} M${r} ${bottom - 13}V${bottom}H${r - 13} M${l + 13} ${bottom}H${l}V${bottom - 13}`, '#21d46e', 4);
  });

  // accepted: a tick between them, a ring, confetti, and her bonus
  const ok = span(t, 2.22, 2.6), after = 1 - span(t, 2.9, 3.15);
  if (ok > 0) fade(g, after, () => {
    const cx = 195, cy = 188, spread = out(span(t, 2.25, 2.95));
    fade(g, 1 - spread, () => { g.beginPath(); g.arc(cx, cy, 30 + 56 * spread, 0, TAU); g.strokeStyle = '#21d46e'; g.lineWidth = 4; g.stroke(); });
    fade(g, 1 - span(t, 2.7, 3), () => {
      for (let i = 0; i < 18; i++) {
        const a = i * TAU / 18 + .3, far = (58 + (i % 3) * 22) * spread;
        g.save(); g.translate(cx + Math.cos(a) * far, cy + Math.sin(a) * far + 46 * spread * spread); g.rotate(a * 2 + spread * 5);
        rounded(g, -4.5, -2.5, 9, 5, 2, ['#2f6dff', '#ff3d5e', '#ffb020', '#8b4dff'][i % 4]); g.restore();
      }
    });
    const size = back(ok);
    g.save(); g.translate(cx, cy); g.scale(size, size);
    oval(g, 0, 0, 30, 30, '#fff'); oval(g, 0, 0, 26.5, 26.5, '#14a85a');
    const draw = span(t, 2.34, 2.56), first = Math.min(1, draw * 2.5), second = clamp(draw * 1.7 - .7);
    if (first > 0) line(g, `M-12 1 L${-12 + 8 * first} ${1 + 8.5 * first}${second > 0 ? ` L${-4 + 17 * second} ${9.5 - 18 * second}` : ''}`, '#fff', 6);
    g.restore();
  });
  const bonus = span(t, 2.45, 2.75);
  if (bonus > 0) fade(g, Math.min(1, bonus * 2) * after, () => {
    const x = 309, y = lerp(160, 128, out(span(t, 2.45, 3.1))) - hop, size = back(bonus);
    g.save(); g.translate(x, y); g.scale(size, size); g.rotate(.08);
    rounded(g, -36, -17, 72, 34, 17, '#ffbb2e');
    shape(g, 'M-17 -10 L-13.9 -3.6 L-7 -2.8 L-12 2 L-10.7 9 L-17 5.6 L-23.3 9 L-22 2 L-27 -2.8 L-20.1 -3.6 Z', '#fff');
    g.fillStyle = '#4a2c00'; g.font = "600 19px Plex, Alexandria, sans-serif"; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'ltr'; g.fillText('+1', 11, 1.5);
    g.restore();
  });

  if (leave > 0) card(g, phone.x, phone.y, phone.scale);
}
