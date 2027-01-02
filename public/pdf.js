// Three kinds of PDF, written without a library.
// The first is a list of marks and the second a sheet of codes: A4 pages in the university's white, blue and red, in Helvetica, which every reader has.
// Everything in them is English, like the course sheet, because names are (see core.js).
// A list of marks comes in two styles. `fill` is what lies under the facts and under every second line, `head` what lies under the headings; where there is none, lines are ruled instead.
// The one in black and white has no colour and no dark block in it, so it prints well on any printer, and costs the least ink.
export const STYLES = {
  color: { ink: '.047 .09 .188', grey: '.333 .38 .482', main: '.039 .247 .659', title: '.835 .169 .118', fill: '.945 .957 .98', rule: '.863 .894 .937', head: '.039 .247 .659', on: '1 1 1', top: ['.804 .843 .91', '.039 .247 .659', '.835 .169 .118'] },
  mono: { ink: '0 0 0', grey: '.3 .3 .3', main: '0 0 0', title: '0 0 0', fill: '', rule: '.45 .45 .45', head: '', on: '0 0 0', top: [], grid: true },
};
const NARROW = 595.28, TALL = 841.89, MARGIN = 40, LINE = 22.5;
const INK = '.047 .09 .188', GREY = '.333 .38 .482', BLUE = '.039 .247 .659', RED = '.835 .169 .118', CLOUD = '.804 .843 .91';

// How wide the letters from the space to ~ are, in thousandths of their size.
const WIDTHS = {
  F1: '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584',
  F2: '278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584',
};
for (const font of Object.keys(WIDTHS)) WIDTHS[font] = WIDTHS[font].split(' ').map(Number);

const TIED = '\u00a0';   // a space that a line is not broken at
const bare = c => c === TIED ? ' ' : c.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
// Letters the font does not have lose their marks: ş becomes s. The rest of western Europe stays as written.
const known = text => [...String(text).normalize('NFC')].map(c => c <= '~' || (c >= TIED && c <= '\u00ff') ? c : c === '\u2013' || c === '\u2014' ? '-' : /^[ -~]$/.test(bare(c)) ? bare(c) : '?').join('');
const widthOf = (text, font, size) => [...text].reduce((w, c) => w + (WIDTHS[font][(c <= '~' ? c : bare(c)).charCodeAt(0) - 32] ?? 556), 0) * size / 1000;
const fits = (text, font, size, room) => {
  if (widthOf(text, font, size) <= room) return text;
  let short = text;
  while (short && widthOf(short + '...', font, size) > room) short = short.slice(0, -1);
  return short.trimEnd() + '...';
};
// Words over as many lines as they need, up to `most`.
function lines(text, font, size, room, most = 3) {
  const out = [];
  for (const word of text.split(' ')) {
    const joined = out.length ? `${out.at(-1)} ${word}` : word;
    if (out.length && widthOf(joined, font, size) <= room) out[out.length - 1] = joined; else out.push(word);
  }
  return [...out.slice(0, most - 1), ...(out.length >= most ? [out.slice(most - 1).join(' ')] : [])].map(l => fits(l, font, size, room));
}
const inside = text => text.replace(/[\\()]/g, '\\$&').replace(/[\u0080-\u00ff]/g, c => `\\${c.charCodeAt(0).toString(8)}`);
const n = v => String(Math.round(v * 100) / 100);

// What writes on a page: words, blocks and round ones. `page()` is the one that is open.
function pen(page) {
  const put = (text, x, at, { font = 'F1', size = 10.5, color = INK, align = 'left' } = {}) => {
    const w = widthOf(text, font, size), from = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
    page().push(`BT ${color} rg /${font} ${n(size)} Tf ${n(from)} ${n(at)} Td (${inside(text)}) Tj ET`);
  };
  const block = (x, at, w, height, color) => page().push(`${color} rg ${n(x)} ${n(at)} ${n(w)} ${n(height)} re f`);
  // A block with round corners: all four, or the upper two.
  const soft = (x, at, w, height, r, color, upper = false) => {
    const k = r * .4477, t = at + height, e = x + w, low = upper ? 0 : r, lk = upper ? 0 : k, to = (...v) => v.map(n).join(' ');
    page().push(`${color} rg ${to(x + low, at)} m ${to(e - low, at)} l ${to(e - lk, at, e, at + lk, e, at + low)} c ${to(e, t - r)} l ${to(e, t - k, e - k, t, e - r, t)} c ${to(x + r, t)} l ${to(x + k, t, x, t - k, x, t - r)} c ${to(x, at + low)} l ${to(x, at + lk, x + lk, at, x + low, at)} c h f`);
  };
  return { put, block, soft };
}
// The university's white, blue and red along the top of a page.
const flag = ({ block }, W, H) => [CLOUD, BLUE, RED].forEach((color, i) => block(0, H - 4.5 * (i + 1), W, 4.5, color));
// At the foot of every page: whose it is, which page, and what it is about.
function footers(pages, W, { university, course }, color = GREY) {
  const end = { size: 8.5, color }, room = W / 2 - MARGIN - 50;
  pages.forEach((page, i) => {
    const { put } = pen(() => page);
    put(fits(known(university), 'F1', 8.5, room), MARGIN, MARGIN - 14, end);
    put(`Page ${i + 1} of ${pages.length}`, W / 2, MARGIN - 14, { ...end, align: 'center' });
    put(fits(known(course), 'F1', 8.5, room), W - MARGIN, MARGIN - 14, { ...end, align: 'right' });
  });
}
// The file around pages of one size.
function printed(pages, { W, H, title, university }) {
  return written(['<< /Type /Catalog /Pages 2 0 R /Lang (en) /ViewerPreferences << /DisplayDocTitle true >> >>',
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${6 + 2 * i} 0 R`).join(' ')}] >>`,
    ...['Helvetica', 'Helvetica-Bold'].map(name => `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`),
    `<< /Title (${inside(known(title))}) /Creator (${inside(known(university))}) >>`,
    ...pages.flatMap((page, i) => {
      const stream = page.join('\n');
      return [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(W)} ${n(H)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${7 + 2 * i} 0 R >>`, `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`];
    })], 5);
}

// university, course, code, details: what stands above the table, details being [label, value] pairs, where a value that is a list is only broken between its parts. title: what the marks are. columns: [{ title, note }].
// rows: [{ id, name, marks }], a mark that is missing being null. Without names the table goes by ID alone.
export function marksPdf({ university, course, code = '', details = [], title, date, names = true, columns, rows, style = 'color' }) {
  const look = STYLES[style] || STYLES.color, { ink, grey } = look;
  const fixed = 34 + 92 + (names ? 150 : 0), wide = fixed + columns.length * 58 > NARROW - 2 * MARGIN;
  const [W, H] = wide ? [TALL, NARROW] : [NARROW, TALL], left = MARGIN, right = W - MARGIN, across = right - left;
  const each = Math.min(names ? 86 : 110, (across - fixed) / columns.length), markAt = i => right - each * (columns.length - i) + each / 2;
  const idAt = left + 36, nameAt = idAt + 92, nameRoom = right - each * columns.length - nameAt - 10;
  const small = each < 56 ? 8 : 9.5, heads = columns.map(c => [...lines(known(c.title), 'F2', small, each - 5), ...(c.note ? [known(c.note)] : [])]), headHeight = 16 + 12 * Math.max(1, ...heads.map(x => x.length));

  const pages = [];
  let out, y;
  const { put: write, block, soft } = pen(() => out), put = (text, x, at, how) => write(text, x, at, { color: ink, ...how });
  const ruled = (at, w = .9, color = ink) => block(left, at - w / 2, across, w, color);

  // The first page opens with the course and everything known about it.
  const card = () => {
    put(fits(known(university), 'F2', 13, across - 130), left, y - 10, { font: 'F2', size: 13, color: look.main });
    put(date, right, y - 10, { align: 'right', color: grey });
    y -= 30;
    const tag = known(code), tagWidth = tag ? widthOf(tag, 'F2', 11) + 24 : 0, name = lines(known(course), 'F2', 25, across - (tag ? tagWidth + 16 : 0), 2);
    if (tag && look.head) soft(right - tagWidth, y - 25, tagWidth, 24, 12, look.main);
    if (tag) put(tag, look.head ? right - tagWidth / 2 : right, y - 17, { font: 'F2', size: look.head ? 11 : 14, color: look.on, align: look.head ? 'center' : 'right' });
    for (const words of name) { put(words, left, y - 22, { font: 'F2', size: 25 }); y -= 30; }
    for (const words of lines(known(title), 'F2', 13, across, 2)) { put(words, left, y - 14, { font: 'F2', size: 13, color: look.title }); y -= 17; }
    y -= 16;
    // Two to a line, or four on a wide page. What would need more than two lines of its place takes a line across.
    const per = wide ? 4 : 2, part = (across - 32) / per, rowsOf = [];
    for (const [label, v] of details.filter(d => d[1].length)) {
      const value = known(Array.isArray(v) ? v.map(x => x.replaceAll(' ', TIED)).join(', ') : v), long = widthOf(value, 'F2', 11) > part * 1.8 - 12;
      if (long || !rowsOf.length || rowsOf.at(-1).long || rowsOf.at(-1).length === per) rowsOf.push(Object.assign([], { long }));
      rowsOf.at(-1).push([label, lines(value, 'F2', 11, long ? across - 32 : part - 12, long ? 3 : 2)]);
    }
    const heights = rowsOf.map(r => 27 + 13.5 * Math.max(...r.map(([, v]) => v.length))), height = heights.reduce((a, b) => a + b, 0) + 12;
    if (look.fill) soft(left, y - height, across, height, 12, look.fill); else { ruled(y, .6, look.rule); ruled(y - height, .6, look.rule); }
    let top = y - 8;
    rowsOf.forEach((r, i) => {
      r.forEach(([label, value], k) => { put(label, left + 16 + part * k, top - 13, { size: 9, color: grey }); value.forEach((words, m) => put(words, left + 16 + part * k, top - 27 - 13.5 * m, { font: 'F2', size: 11 })); });
      top -= heights[i];
    });
    y -= height + 18;
  };
  // Between the columns, where the style has them ruled.
  const upright = (from, tall) => { if (look.grid) for (const x of [left, idAt - 7, ...(names ? [nameAt - 7] : []), ...columns.map((_, i) => right - each * (columns.length - i)), right]) block(x - .3, from - tall, .6, tall, look.rule); };
  const open = () => {
    out = []; pages.push(out); y = H - 13.5;
    look.top.forEach((color, i) => block(0, H - 4.5 * (i + 1), W, 4.5, color));
    y -= 24;
    if (pages.length === 1) card();
    else {
      put(fits(known(course), 'F2', 12, across / 2 - 10), left, y - 9, { font: 'F2', size: 12 });
      put(fits(known(title), 'F2', 10.5, across / 2 - 10), right, y - 9, { font: 'F2', color: look.title, align: 'right' });
      y -= 24;
    }
    // The column headings, on every page.
    if (look.head) soft(left, y - headHeight, across, headHeight, 10, look.head, true); else { ruled(y, 1.2); ruled(y - headHeight, 1.2); }
    upright(y, headHeight);
    const middle = y - headHeight / 2, white = { font: 'F2', size: 9.5, color: look.on };
    put('ID', idAt, middle - 3.4, white);
    if (names) put('Name', nameAt, middle - 3.4, white);
    heads.forEach((words, i) => words.forEach((word, k) => put(word, markAt(i), middle + 6 * (words.length - 1) - 12 * k - 3.4, { ...white, size: small, align: 'center' })));
    y -= headHeight;
  };

  open();
  rows.forEach((row, i) => {
    if (y - LINE < MARGIN + 18) open();
    if (i % 2 && look.fill) block(left, y - LINE, across, LINE, look.fill);
    upright(y, LINE);
    const base = y - 15.2;
    put(String(i + 1), left + 24, base, { size: 9, color: grey, align: 'right' });
    put(fits(known(row.id), 'F2', 10.5, 86), idAt, base, { font: 'F2' });
    if (names) put(fits(known(row.name), 'F1', 10.5, nameRoom), nameAt, base);
    row.marks.forEach((mark, k) => put(mark === null ? '-' : String(mark), markAt(k), base, { font: mark === null ? 'F1' : 'F2', size: 11, color: mark === null ? grey : ink, align: 'center' }));
    y -= LINE;
    block(left, y, across, .5, look.rule);
  });
  footers(pages, W, { university, course }, grey);
  return printed(pages, { W, H, title: `${course} - ${title}`, university });
}

// Cards to be cut out, or sent as they are: for every student the code that says who they are in this one course, with their name and their ID under it.
// list: [{ id, name, dots }], dots being the code as rows of true and false. `per` is how many go on a page, from one to twelve: the fewer, the larger.
export const MOST_CARDS = 12;
// A card whose code is this large: the name with the space between its lines, the ID and the course grow with it. `white` is what a reader needs around a code, clear of lines and words. `under` is the room for a name of two lines and all that follows it.
function cardOf(side) {
  const name = 3.5 + .0547 * side, step = name * 1.2, id = 5.75 + .075 * side, of = 6 + .0186 * side;
  return { side, name, step, id, of, white: side * .1, under: side * .05 + step * 2 + id * 1.05 + of * 2 + 4 };
}
// How the cards lie on a page of this room: as many beside each other as leaves the codes largest.
export function cardsOn(per, room, height) {
  let best;
  for (let across = 1; across <= Math.min(3, per); across++) {
    const down = Math.ceil(per / across), wide = room / across, tall = height / down;
    let card = cardOf(Math.min(430, wide / 1.2));
    while (card.side > 40 && card.side + card.under + card.white + 6 > tall) card = cardOf(card.side - 1);
    if (!best || card.side > best.side) best = { ...card, across, down, wide, tall };
  }
  return { ...best, drop: Math.max(best.white, Math.min((best.tall - best.side - best.under) / 2, 60)) };
}
export function codesPdf({ university, course, code = '', date, list, per = 1 }) {
  const W = NARROW, H = TALL, edge = 27, top = 76, size = cardsOn(per, W - 2 * edge, H - top - MARGIN + 2), { side, drop, across, wide, tall } = size;
  const pages = [];
  let out;
  const pencil = pen(() => out), { put, soft } = pencil, title = 'QR codes for attendance';
  for (let from = 0; from < Math.max(1, list.length); from += per) {
    out = []; pages.push(out);
    flag(pencil, W, H);
    const tag = known(code), room = tag ? widthOf(tag, 'F2', 11) + 24 : 0, right = W - edge - 2;
    if (tag) { soft(right - room, H - 46, room, 22, 11, BLUE); put(tag, right - room / 2, H - 39, { font: 'F2', size: 11, color: '1 1 1', align: 'center' }); }
    put(fits(known(course), 'F2', 15, W - 2 * edge - room - 16), edge + 2, H - 40, { font: 'F2', size: 15 });
    put(title, edge + 2, H - 58, { font: 'F2', color: RED });
    put(date, right, H - 62, { size: 9.5, color: GREY, align: 'right' });
    list.slice(from, from + per).forEach(({ id, name, dots }, k) => {
      const line = Math.floor(k / across), short = across - Math.min(across, per - line * across);   // a last line with room left stands in the middle
      const x = edge + wide * (k % across + short / 2), y = H - top - tall * line, middle = x + wide / 2, each = side / dots.length;
      // Where to cut. A line between two cards is drawn twice, in the same place.
      if (per > 1) out.push(`q .68 .72 .79 RG .6 w [4 3] 0 d ${n(x)} ${n(y)} m ${n(x + wide)} ${n(y)} l ${n(x)} ${n(y - tall)} m ${n(x + wide)} ${n(y - tall)} l ${n(x)} ${n(y)} m ${n(x)} ${n(y - tall)} l ${n(x + wide)} ${n(y)} m ${n(x + wide)} ${n(y - tall)} l S Q`);
      // The code: each row as the dark stretches in it, a hair taller than it is, so that no light shows between two rows.
      const rows = dots.flatMap((row, r) => [...row.map(dark => dark ? '#' : ' ').join('').matchAll(/#+/g)].map(m => `${m.index} ${dots.length - 1 - r} ${m[0].length} 1.06 re`));
      out.push(`q 0 g ${n(each)} 0 0 ${n(each)} ${n(middle - side / 2)} ${n(y - drop - side)} cm\n${rows.join('\n')}\nf Q`);
      const called = lines(known(name), 'F2', size.name, wide - 18, 2);
      let at = y - drop - side * 1.05 - size.step;
      for (const words of called) { put(words, middle, at, { font: 'F2', size: size.name, align: 'center' }); at -= size.step; }
      at -= size.id * .36;
      put(fits(known(id), 'F2', size.id, wide - 18), middle, at, { font: 'F2', size: size.id, color: BLUE, align: 'center' });
      put(fits(known([code, course].filter(Boolean).join(' - ')), 'F1', size.of, wide - 18), middle, at - size.of * 1.6, { size: size.of, color: GREY, align: 'center' });
    });
  }
  footers(pages, W, { university, course });
  return printed(pages, { W, H, title: `${course} - ${title}`, university });
}

// The file around its objects. Each is a string of one-byte characters, or a list of those and of bytes. `info` is the number of the one that names the file.
function written(objects, info) {
  const parts = [], starts = [];
  let at = 0;   // the table of where each object starts counts bytes
  const add = part => { const bytes = typeof part === 'string' ? Uint8Array.from(part, c => c.charCodeAt(0)) : part; parts.push(bytes); at += bytes.length; };
  add('%PDF-1.4\n');
  objects.forEach((body, i) => { starts.push(at); add(`${i + 1} 0 obj\n`); [body].flat().forEach(add); add('\nendobj\n'); });
  const table = at;
  add(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${starts.map(x => `${String(x).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${table}\n%%EOF\n`);
  const file = new Uint8Array(at);
  parts.reduce((to, bytes) => { file.set(bytes, to); return to + bytes.length; }, 0);
  return file;
}

// The third kind: every page is one picture, for pages in Arabic, which a reader's own fonts do not have. Titles may be in any language.
// pages: [{ jpeg: its bytes, across, down: how many dots it has, width, height: the page in points }].
const anyLetters = text => `<FEFF${[...Array(text.length)].map((_, i) => text.charCodeAt(i).toString(16).padStart(4, '0').toUpperCase()).join('')}>`;
export function picturesPdf({ title, creator, lang = 'en', pages }) {
  return written([
    `<< /Type /Catalog /Pages 2 0 R /Lang (${lang}) /ViewerPreferences << /DisplayDocTitle true >> >>`,
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${4 + 3 * i} 0 R`).join(' ')}] >>`,
    `<< /Title ${anyLetters(title)} /Creator ${anyLetters(creator)} >>`,
    ...pages.flatMap(({ jpeg, across, down, width, height }, i) => {
      const draw = `q ${n(width)} 0 0 ${n(height)} 0 0 cm /Im Do Q`;
      return [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(width)} ${n(height)}] /Resources << /XObject << /Im ${6 + 3 * i} 0 R >> >> /Contents ${5 + 3 * i} 0 R >>`,
        `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`,
        [`<< /Type /XObject /Subtype /Image /Width ${across} /Height ${down} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`, jpeg, '\nendstream']];
    }),
  ], 3);
}
