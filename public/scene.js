// The two people of the opening and what happens between them, drawn on a canvas in flat colours.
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

const INK = '#231f20', STRAP = '#3a3a3f', RED = '#d90f1e';
// Eyes, brows, nose and mouth around the middle of a face. `look` turns them left or right.
function face(g, { look, blink, joy }, lashes) {
  const dx = look * 4.5;
  for (const side of [-1, 1]) {
    const x = side * 14 + dx;
    if (joy > .5) line(g, `M${x - 6} 4 Q${x} -4.5 ${x + 6} 4`, INK, 3.2);
    else { oval(g, x, 2, 3.9, 5.1 * (1 - blink) + .3, INK); oval(g, x + 1.3, .2, 1.3, 1.4 * (1 - blink), '#fff'); }
    line(g, `M${x - 7} ${-10 - joy * 3} Q${x} ${-14.5 - joy * 3.5} ${x + 7} ${-10.5 - joy * 3}`, INK, 2.5);
    if (lashes) line(g, joy > .5 ? `M${x + side * 5.5} 2 l${side * 4} -2` : `M${x + side * 3} ${2 - 3.8 * (1 - blink)} l${side * 4.2} -2.6`, INK, 2.1);
  }
  line(g, `M${dx * 1.35} 8 q3.5 6.5 -2.5 8`, 'rgba(130,60,35,.42)', 2.3);
  fade(g, .38, () => { oval(g, -23 + dx * .6, 17, 7.5, 5, '#ff5d6c'); oval(g, 23 + dx * .6, 17, 7.5, 5, '#ff5d6c'); });
  if (joy > .15) {
    g.beginPath(); g.moveTo(dx - 11.5, 23); g.quadraticCurveTo(dx, 23 + 21 * joy, dx + 11.5, 23); g.closePath(); g.fillStyle = '#7d1f3b'; g.fill();
    oval(g, dx, 23 + 8 * joy, 5.2 * joy, 2.7 * joy, '#ff8da2');
  } else line(g, `M${dx - 9} 25 Q${dx} 32.5 ${dx + 9} 25`, INK, 3);
}

// ---------- the student, one of two ----------
// Curls along the top and sides of the head, as [x, y, radius].
const CURLS = [[-36, -17, 9], [37, -18, 9], [-34, -32, 12], [35, -33, 12], [-23, -45, 14], [24, -45, 14], [-7, -52, 15], [10, -52, 15], [-18, -33, 10], [-2, -37, 11], [15, -35, 10], [28, -28, 8]];
// A young man with curly hair, a mustard hoodie and a backpack on both shoulders.
function man(g, mood) {
  shape(g, 'M-44 96 C-58 62 -34 46 0 46 C34 46 58 62 44 96 Z', '#d98c14');          // the hood, behind the neck
  shape(g, 'M-80 240 C-80 148 -68 94 -34 76 C-14 68 14 68 34 76 C68 94 80 148 80 240 Z', '#f7b232');
  shape(g, 'M40 82 C66 100 80 150 80 240 L54 240 C56 172 52 116 40 82 Z', 'rgba(120,50,0,.12)');
  for (const d of ['M-50 92 C-62 130 -62 176 -58 240', 'M50 92 C62 130 62 176 58 240']) { line(g, d, STRAP, 12); line(g, d, 'rgba(255,255,255,.16)', 3); }
  rounded(g, -13, 30, 26, 46, 11, '#d2956f');
  shape(g, 'M-21 72 C-14 91 14 91 21 72 C12 66 -12 66 -21 72 Z', '#f7f8fc');       // a white shirt at the neck
  line(g, 'M-24 72 C-17 95 17 95 24 72', '#d98c14', 5.5);
  line(g, 'M-10 90 C-13 106 -11 118 -13 132', '#fff', 3); line(g, 'M10 90 C13 106 11 118 13 132', '#fff', 3);
  rounded(g, -15.5, 129, 5, 10, 2.5, '#fff'); rounded(g, 10.5, 129, 5, 10, 2.5, '#fff');
  line(g, 'M-34 196 L-22 168 H22 L34 196', 'rgba(130,60,0,.28)', 3);
  oval(g, -38, 7, 8, 10.5, '#eab08a'); oval(g, 38, 7, 8, 10.5, '#eab08a');
  oval(g, 0, 3, 38, 44, '#eab08a');
  face(g, mood);
  shape(g, 'M-40 -2 C-48 -42 -24 -60 0 -60 C24 -60 48 -42 40 -2 C37 -20 30 -28 18 -28 C6 -23 -8 -31 -21 -27 C-31 -23 -37 -14 -40 -2 Z', '#241815');
  for (const [x, y, r] of CURLS) oval(g, x, y, r, r, '#241815');
  for (const [x, y, r] of CURLS.slice(2, 8)) { g.beginPath(); g.arc(x, y, r * .55, 3.6, 5.2); g.strokeStyle = 'rgba(255,255,255,.17)'; g.lineWidth = 2.6; g.lineCap = 'round'; g.stroke(); }
}

// A young woman with her hair down: long waves, a side fringe and a green jumper.
function hair(g, mood) {
  shape(g, 'M0 -63 C38 -63 57 -36 56 0 C55 26 66 40 64 64 C62 86 74 98 66 114 C58 126 44 122 38 112 C34 126 16 128 10 112 L-10 112 C-16 128 -34 126 -38 112 C-44 122 -58 126 -66 114 C-74 98 -62 86 -64 64 C-66 40 -55 26 -56 0 C-57 -36 -38 -63 0 -63 Z', '#4a2a1c');
  shape(g, 'M-80 240 C-80 148 -68 94 -34 76 C-14 68 14 68 34 76 C68 94 80 148 80 240 Z', '#2f9e77');
  shape(g, 'M40 82 C66 100 80 150 80 240 L54 240 C56 172 52 116 40 82 Z', 'rgba(0,45,25,.16)');
  line(g, 'M52 96 C63 132 63 178 59 240', STRAP, 12);
  line(g, 'M52 96 C63 132 63 178 59 240', 'rgba(255,255,255,.16)', 3);
  rounded(g, -13, 30, 26, 46, 11, '#d0946f');
  shape(g, 'M-21 72 C-15 93 15 93 21 72 C12 66 -12 66 -21 72 Z', '#d0946f');
  line(g, 'M-23 72 C-17 97 17 97 23 72', '#1f7a5a', 5);
  line(g, 'M-13 74 C-8 89 8 89 13 74', '#ffd36a', 1.6);
  oval(g, 0, 87, 2.8, 2.8, '#ffd36a');
  oval(g, 0, 3, 37, 43, '#eaaf88');
  face(g, mood, true);
  const locks = '#3c2015';
  shape(g, 'M-39 6 C-46 -32 -26 -58 2 -58 C30 -58 46 -34 39 4 C36 -14 28 -28 16 -34 C6 -23 -14 -17 -33 -19 C-36 -11 -38 -2 -39 6 Z', locks);   // the fringe
  shape(g, 'M-36 -20 C-50 2 -44 30 -52 52 C-60 72 -63 92 -51 101 C-46 103 -40 99 -42 93 C-50 80 -36 62 -38 42 C-40 22 -37 0 -31 -20 Z', locks);
  shape(g, 'M36 -20 C50 2 44 30 52 52 C60 72 63 92 51 101 C46 103 40 99 42 93 C50 80 36 62 38 42 C40 22 37 0 31 -20 Z', locks);
  line(g, 'M-29 -43 C-18 -53 -2 -56 13 -52', 'rgba(255,255,255,.22)', 4);
  line(g, 'M-47 56 C-53 70 -55 82 -52 90', 'rgba(255,255,255,.14)', 3);
  g.save(); g.translate(29, -31); g.rotate(.7); rounded(g, -8.5, -2.8, 17, 5.6, 2.8, '#ffbb2e'); oval(g, -4, 0, 1.4, 1.4, '#fff'); g.restore();   // a hair clip
}

// The hand and sleeve that hold the phone are drawn apart, so each carries its own colours.
export const STUDENTS = {
  man: { draw: man, skin: '#eab08a', sleeve: '#efa521' },
  hair: { draw: hair, skin: '#eaaf88', sleeve: '#28916c' },
};

// ---------- the assistant, one of two ----------
// Both wear a dark jacket over a white shirt, glasses, and the staff card on its red lanyard.
const JACKET = '#4a4a50', TUTOR_SLEEVE = '#414147';
function jacket(g, body, neck, cloth = JACKET) {
  shape(g, body, cloth);
  rounded(g, -13, 30, 26, 46, 11, neck);
  shape(g, 'M-24 70 L0 134 L24 70 C10 64 -10 64 -24 70 Z', '#f7f8fc');
  shape(g, 'M-15 64 L-1 82 L-13 91 L-25 72 Z M15 64 L1 82 L13 91 L25 72 Z', '#dedee2');
  line(g, 'M-25 72 L-2 136 L-5 240', 'rgba(0,0,0,.32)', 3);
  line(g, 'M25 72 L2 136 L5 240', 'rgba(0,0,0,.32)', 3);
}
function staffCard(g, strap = 'M-19 72 C-15 108 -7 130 0 142 C7 130 15 108 19 72') {
  line(g, strap, RED, 4.5);
  rounded(g, -17, 139, 34, 43, 6, '#fff');
  oval(g, 0, 154, 7, 7, '#b3b3b9');
  rounded(g, -10, 165, 20, 3.5, 2, '#68686e');
  rounded(g, -7, 172, 14, 3, 1.5, '#c6c6cb');
}
function glasses(g, look, temple) {
  const dx = look * 4.5;
  for (const side of [-1, 1]) {
    const x = side * 15 + dx;
    oval(g, x, 2, 11.5, 11.5, 'rgba(255,255,255,.18)');
    g.beginPath(); g.arc(x, 2, 11.5, 0, TAU); g.strokeStyle = '#2a2627'; g.lineWidth = 2.6; g.stroke();
    line(g, `M${x + side * 11.5} 0 L${side * temple} 1`, '#2a2627', 2.2);
  }
  line(g, `M${dx - 3.5} 0 Q${dx} -3 ${dx + 3.5} 0`, '#2a2627', 2.4);
}

// A man with a short beard.
function manTutor(g, mood) {
  jacket(g, 'M-84 240 C-84 140 -70 90 -36 74 C-16 64 16 64 36 74 C70 90 84 140 84 240 Z', '#c4855c');
  staffCard(g);
  oval(g, -39, 8, 8, 10.5, '#dc9c71'); oval(g, 39, 8, 8, 10.5, '#dc9c71');
  oval(g, 0, 3, 39, 46, '#dc9c71');
  shape(g, 'M-38.6 8 C-37 36 -21 50 0 50 C21 50 37 36 38.6 8 C33 25 24 27 17 23 C10 18.5 -10 18.5 -17 23 C-24 27 -33 25 -38.6 8 Z', 'rgba(58,33,24,.5)');
  face(g, mood);
  shape(g, 'M-41 -3 C-50 -40 -29 -60 0 -58 C13 -67 41 -58 45 -34 C48 -23 44 -11 40 -1 C38 -17 34 -26 27 -30 C9 -21 -13 -20 -29 -30 C-35 -24 -40 -15 -41 -3 Z', '#33201a');
  line(g, 'M-23 -46 C-11 -54 6 -54 20 -50', 'rgba(255,255,255,.2)', 4);
  glasses(g, mood.look, 39);
}

// A woman with a black bob, parted on one side.
function hairTutor(g, mood) {
  shape(g, 'M0 -64 C40 -64 58 -36 57 2 C56 30 64 54 56 74 C48 87 34 83 28 74 L-28 74 C-34 83 -48 87 -56 74 C-64 54 -56 30 -57 2 C-58 -36 -40 -64 0 -64 Z', '#2a2325');
  jacket(g, 'M-80 240 C-80 148 -68 94 -34 76 C-16 66 16 66 34 76 C68 94 80 148 80 240 Z', '#c88b64');
  staffCard(g);
  oval(g, 0, 3, 37, 43, '#e0a47b');
  face(g, mood, true);
  const locks = '#1f191b';
  shape(g, 'M-39 8 C-47 -34 -22 -59 12 -58 C36 -57 47 -34 39 8 C36 -12 32 -25 21 -34 C9 -19 -12 -13 -32 -17 C-36 -9 -38 -2 -39 8 Z', locks);
  shape(g, 'M-34 -22 C-50 4 -48 38 -55 64 C-54 77 -42 78 -34 68 C-42 48 -36 24 -37 2 C-36 -8 -33 -17 -30 -22 Z', locks);
  shape(g, 'M34 -22 C50 4 48 38 55 64 C54 77 42 78 34 68 C42 48 36 24 37 2 C36 -8 33 -17 30 -22 Z', locks);
  line(g, 'M-28 -44 C-16 -54 0 -57 14 -53', 'rgba(255,255,255,.22)', 4);
  glasses(g, mood.look, 38);
}

// ---------- the doctor, one of two ----------
// A good jacket in place of the staff card.
const SUIT = '#2a2a2e', SUIT_SLEEVE = '#232327', WINE = '#7d1f3a', WINE_SLEEVE = '#6b1a31';
// A man with grey hair combed to the side, a trimmed beard and a red tie.
function manDoctor(g, mood) {
  jacket(g, 'M-86 240 C-86 140 -71 90 -36 74 C-16 64 16 64 36 74 C71 90 86 140 86 240 Z', '#c58a63', SUIT);
  shape(g, 'M-6.5 80 L6.5 80 L4 90 L-4 90 Z M-4 90 L4 90 L8 128 L0 137 L-8 128 Z', RED);          // the tie
  shape(g, 'M36 122 L56 117 L55 126 L37 131 Z', '#f7f8fc');                                        // a handkerchief in the pocket
  oval(g, -39, 8, 8, 10.5, '#dea077'); oval(g, 39, 8, 8, 10.5, '#dea077');
  oval(g, 0, 3, 39, 46, '#dea077');
  shape(g, 'M-38.6 8 C-37 36 -21 50 0 50 C21 50 37 36 38.6 8 C34 24 26 28 17 25 C10 20 -10 20 -17 25 C-26 28 -34 24 -38.6 8 Z', 'rgba(150,148,150,.72)');
  face(g, mood);
  shape(g, 'M-41 0 C-50 -34 -33 -61 -2 -60 C26 -62 48 -42 42 0 C40 -14 37 -24 31 -31 C14 -29 -8 -33 -22 -41 C-28 -30 -38 -18 -41 0 Z', '#a3a1a6');
  line(g, 'M-20 -43 C-4 -35 12 -33 29 -34', 'rgba(70,68,74,.4)', 2.4);
  line(g, 'M-14 -51 C0 -55 14 -53 25 -46', 'rgba(255,255,255,.38)', 4);
  glasses(g, mood.look, 39);
}
// A woman with brown hair gathered on top, pearls in her ears and a wine-red jacket.
function hairDoctor(g, mood) {
  const locks = '#5c3a28';
  oval(g, 3, -61, 21, 17, locks); g.beginPath(); g.arc(3, -61, 12, 3.5, 5.6); g.strokeStyle = 'rgba(255,255,255,.2)'; g.lineWidth = 3; g.lineCap = 'round'; g.stroke();
  jacket(g, 'M-80 240 C-80 148 -68 94 -34 76 C-16 66 16 66 34 76 C68 94 80 148 80 240 Z', '#cd9069', WINE);
  oval(g, 0, 3, 37, 43, '#e6aa80');
  oval(g, -36.5, 8, 6.5, 9, '#e6aa80'); oval(g, 36.5, 8, 6.5, 9, '#e6aa80');
  face(g, mood, true);
  shape(g, 'M-40 4 C-49 -34 -27 -58 2 -58 C32 -58 49 -34 40 4 C38 -10 33 -22 24 -30 C12 -24 -6 -24 -21 -33 C-31 -24 -37 -11 -40 4 Z', locks);
  line(g, 'M-27 -43 C-15 -53 2 -55 16 -51', 'rgba(255,255,255,.24)', 4);
  oval(g, -37.5, 20, 3.4, 3.4, '#fffaf0'); oval(g, 37.5, 20, 3.4, 3.4, '#fffaf0');
  glasses(g, mood.look, 37);
}

const BACKS = { man: '#dfe8dc', hair: '#f1e2c6', dr_man: '#ece3d2', dr_hair: '#f3dcd6' };
// Whoever stands on the side of the teachers: the assistants, and the doctors, who are written with "dr_" (see figureOf in core.js).
export const TUTORS = {
  man: { draw: manTutor, skin: '#dc9c71', sleeve: TUTOR_SLEEVE },
  hair: { draw: hairTutor, skin: '#e0a47b', sleeve: TUTOR_SLEEVE },
  dr_man: { draw: manDoctor, skin: '#dea077', sleeve: SUIT_SLEEVE },
  dr_hair: { draw: hairDoctor, skin: '#e6aa80', sleeve: WINE_SLEEVE },
};

// ---------- phones ----------
export function code(g, x, y, size, color) {
  const m = size / CODE.n;
  g.fillStyle = color;
  for (const [cx, cy] of CODE.cells) g.fillRect(x + cx * m, y + cy * m, m + .25, m + .25);
}
// The student's phone, screen towards us. `screen: false` leaves only the white card, for when the code flies off it.
export function card(g, x, y, scale, { screen = true } = {}) {
  g.save(); g.translate(x, y); g.scale(scale, scale);
  rounded(g, -30, -50, 60, 100, 12, '#17171a');
  rounded(g, -26.5, -46.5, 53, 93, 9, '#fff');
  rounded(g, -9, -43, 18, 4, 2, '#17171a');
  if (screen) { code(g, -23, -23, 46, '#17171a'); rounded(g, -13, 33, 26, 4, 2, '#c9c9ce'); }
  g.restore();
}
// The assistant's phone, seen from the back.
function scanner(g, x, y, turn) {
  g.save(); g.translate(x, y); g.rotate(turn);
  rounded(g, -23, -41, 46, 82, 11, '#2b2b2f');
  rounded(g, -14, -34, 28, 16, 6, '#141416');
  oval(g, 6, -26, 5.2, 5.2, '#5c5c63'); oval(g, 4.6, -27.5, 1.6, 1.6, '#e9e9ec'); oval(g, -6, -26, 3, 3, '#45454b');
  g.restore();
}
// Three fingers curl over one edge of a phone and the thumb rests on the other.
const fingers = (g, edge, y, width, side, skin) => { for (let i = 0; i < 3; i++) rounded(g, edge - (side > 0 ? 9 : 6), y + i * 9.4, 15, 8.6, 4.3, skin); rounded(g, edge - side * width - (side > 0 ? 3 : 7), y - 2, 10, 24, 5, skin); };

// Where the student's code is at a moment: in hand at first, then large in the middle.
export function codeAt(t) {
  const p = inOut(span(t, 2.9, SCENE_END));
  const show = back(span(t, .85, 1.35));
  const [x, y] = mix(mix([258, 440], [243, 298], show), [195, 250], p);
  const scale = lerp(1, 3.35, p);
  return { x, y, scale, box: { x: x - 23 * scale, y: y - 23 * scale, size: 46 * scale } };
}

export const drawFloor = (g, x, y, w, h, theme) => rounded(g, x, y, w, h, h / 2, theme.ink);

// The whole story, from two people popping up to the student's code filling the middle.
export function drawScene(g, t, theme, who = {}) {
  const cast = STUDENTS[who.student] || STUDENTS.man, staff = TUTORS[who.tutor] || TUTORS.man;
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
  staff.draw(g, { look: meet, blink: blink(.95) + blink(2.85), joy });
  g.restore();
  const tutorHand = mix([150, 486], [146, 346], aim), tutorElbow = mix([188, 470], [186, 398], aim);
  const tutorPhone = [tutorHand[0] + 1, tutorHand[1] - 46 + sunk], turn = lerp(-.5, .14, aim);
  if (aim > 0) {
    sleeve(g, [tx + 58, ty + 98], [tutorElbow[0], tutorElbow[1] + sunk], [tutorHand[0] - 3, tutorHand[1] + 9 + sunk], 36, 21, staff.sleeve);
    oval(g, tutorHand[0] - 1, tutorHand[1] + sunk, 15, 14, staff.skin);
    scanner(g, tutorPhone[0], tutorPhone[1], turn);
    g.save(); g.translate(tutorPhone[0], tutorPhone[1]); g.rotate(turn); fingers(g, -23, 8, 46, -1, staff.skin); g.restore();
  }

  // the student
  const sx = 304, sy = 232 + (1 - back(span(t, .1, .8))) * 260 + sunk - hop;
  g.save(); g.translate(sx, sy); g.rotate(-.04 * meet - .05 * Math.sin(Math.PI * span(t, 2.35, 2.8)));
  cast.draw(g, { look: -meet, blink: blink(.8) + blink(1.95), joy });
  g.restore();
  const phone = codeAt(t);
  const studentHand = mix([268, 486], [252, 350], show), studentElbow = mix([216, 470], [208, 404], show);
  const handY = -hop * .5 + sunk;
  if (show > 0) {
    sleeve(g, [sx - 54, sy + 100], [studentElbow[0], studentElbow[1] + handY], [studentHand[0] - 2, studentHand[1] + 8 + handY], 35, 20, cast.sleeve);
    oval(g, studentHand[0] - 3, studentHand[1] - 2 + handY, 15, 13.5, cast.skin);
    if (!leave) {
      card(g, phone.x, phone.y - hop * .5, phone.scale);
      fingers(g, phone.x + 30 * phone.scale, phone.y + 18 - hop * .5, 60 * phone.scale, 1, cast.skin);
    }
  }
  g.restore();

  drawFloor(g, FLOOR.x + FLOOR.w / 2 * (1 - floorIn), FLOOR.y, FLOOR.w * floorIn, FLOOR.h, theme);

  // the scan
  const beam = span(t, 1.5, 1.65) * (1 - span(t, 2.2, 2.32));
  const box = phone.box, lift = hop * .5;
  fade(g, beam, () => {
    const lens = [tutorPhone[0] + 10, tutorPhone[1] - 24];
    g.beginPath(); g.moveTo(...lens); g.lineTo(box.x + box.size + 5, box.y - 9); g.lineTo(box.x + box.size + 5, box.y + box.size + 9); g.closePath(); g.fillStyle = 'rgba(217,15,30,.16)'; g.fill();
    const y = box.y + box.size * (.5 - .5 * Math.cos(span(t, 1.55, 2.22) * Math.PI * 3));
    rounded(g, box.x - 8, y - 1.8, box.size + 16, 3.6, 2, RED);
    const b = 9 + Math.sin(t * 14) * 1.2, l = box.x - b, r = box.x + box.size + b, top = box.y - b, bottom = box.y + box.size + b;
    line(g, `M${l} ${top + 13}V${top}H${l + 13} M${r - 13} ${top}H${r}V${top + 13} M${r} ${bottom - 13}V${bottom}H${r - 13} M${l + 13} ${bottom}H${l}V${bottom - 13}`, RED, 4);
  });

  // accepted: a tick between them, a ring, confetti, and the student's bonus
  const ok = span(t, 2.22, 2.6), after = 1 - span(t, 2.9, 3.15);
  if (ok > 0) fade(g, after, () => {
    const cx = 195, cy = 188, spread = out(span(t, 2.25, 2.95));
    fade(g, 1 - spread, () => { g.beginPath(); g.arc(cx, cy, 30 + 56 * spread, 0, TAU); g.strokeStyle = '#17a05a'; g.lineWidth = 4; g.stroke(); });
    fade(g, 1 - span(t, 2.7, 3), () => {
      for (let i = 0; i < 18; i++) {
        const a = i * TAU / 18 + .3, far = (58 + (i % 3) * 22) * spread;
        g.save(); g.translate(cx + Math.cos(a) * far, cy + Math.sin(a) * far + 46 * spread * spread); g.rotate(a * 2 + spread * 5);
        rounded(g, -4.5, -2.5, 9, 5, 2, [RED, '#f7b232', '#17a05a'][i % 3]); g.restore();
      }
    });
    const size = back(ok);
    g.save(); g.translate(cx, cy); g.scale(size, size);
    oval(g, 0, 0, 30, 30, '#fff'); oval(g, 0, 0, 26.5, 26.5, '#0f8f4d');
    const draw = span(t, 2.34, 2.56), first = Math.min(1, draw * 2.5), second = clamp(draw * 1.7 - .7);
    if (first > 0) line(g, `M-12 1 L${-12 + 8 * first} ${1 + 8.5 * first}${second > 0 ? ` L${-4 + 17 * second} ${9.5 - 18 * second}` : ''}`, '#fff', 6);
    g.restore();
  });
  const bonus = span(t, 2.45, 2.75);
  if (bonus > 0) fade(g, Math.min(1, bonus * 2) * after, () => {
    const x = 309, y = lerp(160, 128, out(span(t, 2.45, 3.1))) - hop, size = back(bonus);
    g.save(); g.translate(x, y); g.scale(size, size); g.rotate(.08);
    rounded(g, -36, -17, 72, 34, 17, '#f7b232');
    shape(g, 'M-17 -10 L-13.9 -3.6 L-7 -2.8 L-12 2 L-10.7 9 L-17 5.6 L-23.3 9 L-22 2 L-27 -2.8 L-20.1 -3.6 Z', '#fff');
    g.fillStyle = '#3d2600'; g.font = "800 19px 'Reddit Sans', sans-serif"; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'ltr'; g.fillText('+1', 11, 1.5);
    g.restore();
  });

  if (leave > 0) card(g, phone.x, phone.y, phone.scale);
}

// The two of them in the middle of the scan, for the side of a wide sign-in page. What they stand behind is drawn by the page.
export function meeting(who) {
  const canvas = Object.assign(document.createElement('canvas'), { width: STAGE.w * 2, height: (FLOOR.y - 90) * 2 }), g = canvas.getContext('2d');
  g.scale(2, 2); g.translate(0, -90); drawScene(g, 1.92, { ink: '#0000' }, who);
  return canvas.toDataURL('image/png');
}

// Someone's own figure as a round picture, for their account and for choosing one.
const pictures = new Map();
export function portrait(role, figure) {
  const cast = role === 'student' ? STUDENTS : TUTORS, key = `${role}:${figure}`;
  if (!cast[figure]) return '';
  if (!pictures.has(key)) {
    const canvas = document.createElement('canvas'), g = canvas.getContext('2d');
    canvas.width = canvas.height = 216;
    g.fillStyle = BACKS[figure]; g.fillRect(0, 0, 216, 216);
    g.translate(108, 104); g.scale(1.28, 1.28);
    cast[figure].draw(g, { look: 0, blink: 0, joy: .32 });
    pictures.set(key, canvas.toDataURL('image/png'));
  }
  return pictures.get(key);
}
