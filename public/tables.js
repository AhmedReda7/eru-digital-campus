// Reads the tables out of a file that someone picks: Excel, new and old, Word, and plain text. It is read on their own device, by this file alone.
// A table is { name, rows, merges, hidden }. Each row is { n, cells }: its number in the file, and its words as the file shows them. Empty rows are left out,
// and so are hidden ones, which are only counted. merges: [first row, first column, last row, last column] of cells that were made into one. Columns count from 0.
const no = code => { throw Object.assign(new Error(code), { code }); };
const BIGGEST = 20e6, UNPACKED = 120e6, SHEETS = 40;   // bytes of a file, bytes of one part of it once unpacked, and sheets that are looked at

const u16 = (b, at) => b[at] | b[at + 1] << 8, u32 = (b, at) => (u16(b, at) | u16(b, at + 2) << 16) >>> 0;
const decode = (bytes, as = 'utf-8') => new TextDecoder(as).decode(bytes);

/* ---------- unpacking (RFC 1951) ---------- */
// What a length or a distance starts at, and how many more bits say how far past that it is.
const ladder = (from, bits) => bits.map(b => { const at = from; from += 1 << b; return [at, b]; });
const LENGTHS = [...ladder(3, Array.from({ length: 28 }, (_, i) => Math.max(0, (i >> 2) - 1))), [258, 0]], FAR = ladder(1, Array.from({ length: 30 }, (_, i) => Math.max(0, (i >> 1) - 1)));
const ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
// A table that gives, for the next bits, the symbol they stand for and how many of them it took.
function codes(lengths) {
  const most = Math.max(...lengths), table = new Uint16Array(1 << most), next = [], count = new Array(17).fill(0);
  for (const n of lengths) if (n) count[n]++;
  for (let n = 1, code = 0; n <= most; n++) next[n] = code = (code + count[n - 1]) << 1;
  lengths.forEach((n, symbol) => {
    if (!n) return;
    let code = next[n]++, turned = 0;
    for (let i = 0; i < n; i++) { turned = turned << 1 | code & 1; code >>= 1; }
    for (let i = turned; i < table.length; i += 1 << n) table[i] = symbol << 4 | n;
  });
  return table;
}
const FIXED = [codes(Array.from({ length: 288 }, (_, i) => i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8)), codes(new Array(30).fill(5))];
export function inflate(src, size = 0) {
  let out = new Uint8Array(Math.min(size, UNPACKED) || src.length * 4 + 64), at = 0, pos = 0, bits = 0, have = 0;
  const need = n => { while (have < n) { if (pos > src.length + 4) no('file_broken'); bits |= (src[pos++] || 0) << have; have += 8; } };
  const take = n => { need(n); const v = bits & (1 << n) - 1; bits >>>= n; have -= n; return v; };
  const symbol = table => { need(15); const e = table[bits & table.length - 1], n = e & 15; if (!n) no('file_broken'); bits >>>= n; have -= n; return e >> 4; };
  const room = n => { if (at + n <= out.length) return; if (at + n > UNPACKED) no('file_big'); const more = new Uint8Array(Math.max(out.length * 2, at + n)); more.set(out.subarray(0, at)); out = more; };
  const own = () => {
    const words = take(5) + 257, far = take(5) + 1, known = take(4) + 4, lengths = new Array(19).fill(0), all = [];
    for (let i = 0; i < known; i++) lengths[ORDER[i]] = take(3);
    const how = codes(lengths);
    while (all.length < words + far) {
      const s = symbol(how), [v, n] = s < 16 ? [s, 1] : s === 16 ? [all.at(-1) || 0, 3 + take(2)] : [0, s === 17 ? 3 + take(3) : 11 + take(7)];
      for (let i = 0; i < n; i++) all.push(v);
    }
    return [codes(all.slice(0, words)), codes(all.slice(words))];
  };
  for (let last = 0; !last;) {
    last = take(1);
    const kind = take(2);
    if (kind === 3) no('file_broken');
    if (!kind) {   // as it is, from the next whole byte
      pos -= have >> 3; bits = have = 0;
      const n = u16(src, pos); pos += 4; room(n);
      out.set(src.subarray(pos, pos + n), at); at += n; pos += n;
      continue;
    }
    const [words, far] = kind === 1 ? FIXED : own();
    for (let s; (s = symbol(words)) !== 256;) {
      if (s < 256) { room(1); out[at++] = s; continue; }
      const [n0, more] = LENGTHS[s - 257] || no('file_broken'), n = n0 + take(more), [d0, extra] = FAR[symbol(far)] || no('file_broken'), back = d0 + take(extra);
      if (back > at) no('file_broken');
      room(n);
      for (let i = 0; i < n; i++, at++) out[at] = out[at - back];
    }
  }
  return out.subarray(0, at);
}
// The parts of a ZIP file, which is what a new Excel or Word file is. Returns a function that unpacks one by its name, or gives null.
function unzip(b) {
  let end = b.length - 22;
  while (end >= 0 && u32(b, end) !== 0x06054b50) end--;
  if (end < 0) no('file_broken');
  const large = (at, n = u32(b, at)) => n + u32(b, at + 4) * 2 ** 32;
  let count = u16(b, end + 10), at = u32(b, end + 16);
  if (at === 0xffffffff && u32(b, end - 20) === 0x07064b50) { const wide = large(end - 12); count = large(wide + 32); at = large(wide + 48); }
  const parts = new Map();
  for (; count-- > 0 && u32(b, at) === 0x02014b50; at += 46 + u16(b, at + 28) + u16(b, at + 30) + u16(b, at + 32)) {
    const name = at + 46 + u16(b, at + 28), part = { locked: b[at + 8] & 1, how: u16(b, at + 10), packed: u32(b, at + 20), size: u32(b, at + 24), from: u32(b, at + 42) };
    // A writer that did not know how large the file would be puts the numbers after the name.
    for (let e = name; e + 4 <= name + u16(b, at + 30); e += 4 + u16(b, e + 2)) if (u16(b, e) === 1) { let p = e + 4; for (const k of ['size', 'packed', 'from']) if (part[k] === 0xffffffff) { part[k] = large(p); p += 8; } }
    parts.set(decode(b.subarray(at + 46, name)).replace(/\\/g, '/').toLowerCase(), part);
  }
  return name => {
    const p = parts.get(name.toLowerCase().replace(/^\//, '')); if (!p) return null;
    if (p.locked) no('file_locked');
    if (p.size > UNPACKED) no('file_big');
    const from = p.from + 30 + u16(b, p.from + 26) + u16(b, p.from + 28), data = b.subarray(from, from + p.packed);
    return p.how === 0 ? data : p.how === 8 ? inflate(data, p.size) : no('file_broken');
  };
}

/* ---------- XML and HTML ---------- */
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const words = s => !s.includes('&') ? s : s.replace(/&(?:#x([\da-f]{1,6})|#(\d{1,7})|(\w+));/gi, (all, hex, dec, name) => name ? NAMED[name.toLowerCase()] ?? all : String.fromCodePoint(Math.min(0x10ffff, parseInt(hex || dec, hex ? 16 : 10))));
// Each tag in its turn: [the words in front of it, its name in small letters and without its prefix, whether it closes, what is written in it, whether it closes itself].
function* tags(text) {
  const clean = text.replace(/<!--[^]*?-->|<\?[^]*?\?>|<!doctype[^>]*>/gi, '').replace(/<!\[CDATA\[([^]*?)\]\]>/g, (_, x) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;'));
  const each = /<(\/?)(?:[\w.-]+:)?([\w.-]+)((?:[^<>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
  for (let m, at = 0; (m = each.exec(clean)); at = each.lastIndex) yield [clean.slice(at, m.index), m[2].toLowerCase(), !!m[1], m[3], !!m[4]];
}
const ATTR = {};
const attr = (given, name) => { const m = (ATTR[name] ||= new RegExp(`(?:^|\\s)(?:[\\w.-]+:)?${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i')).exec(given); return m ? words(m[1] ?? m[2] ?? m[3]) : undefined; };
const yes = v => v === '1' || v === 'true';

/* ---------- a table that is being filled ---------- */
function table(name) {
  const rows = new Map(), merges = [], shut = new Set();
  return {
    merges, shut,
    put(r, c, v) { const s = String(v ?? '').replace(/[\u0000-\u0020\u00a0]+/g, ' ').trim(); if (!s || c > 400) return; if (!rows.has(r)) rows.set(r, []); rows.get(r)[c] = s; },
    done() {
      const all = [...rows].sort((a, b) => a[0] - b[0]).map(([n, cells]) => ({ n, cells: Array.from(cells, v => v ?? '') })), open = all.filter(r => !shut.has(r.n));
      // Where everything is hidden, nothing is.
      return { name, rows: open.length ? open : all, merges, hidden: open.length ? all.length - open.length : 0 };
    },
  };
}
// A number as Excel shows it, without what a computer adds at its far end. A cell that is drawn with zeros in front keeps them.
const number = (v, zeros = 0) => { const n = Number(v); return Number.isFinite(n) ? String(Number(n.toPrecision(15))).padStart(zeros, '0') : String(v); };
const zerosOf = format => /^0{2,}$/.test(format || '') ? format.length : 0;
const cellAt = ref => { const [, letters, n] = /^\$?([A-Z]+)\$?(\d+)$/i.exec(ref) || []; return letters ? [Number(n), [...letters.toUpperCase()].reduce((t, l) => t * 26 + l.charCodeAt(0) - 64, 0) - 1] : null; };

/* ---------- Office since 2007 ---------- */
// What a part is linked to, by the id of the link and by its kind. The file itself, by the name '', is linked to its main part.
const linksOf = (part, of) => {
  const at = of.lastIndexOf('/') + 1, folder = of.slice(0, at), list = part(`${folder}_rels/${of.slice(at)}.rels`), found = {};
  for (const [, name, , given] of tags(list ? decode(list) : '')) if (name === 'relationship') {
    const target = attr(given, 'target') || '', path = target.startsWith('/') ? target.slice(1) : (folder + target).replace(/[^/]+\/\.\.\//g, '');
    found[attr(given, 'id')] = path; found[(attr(given, 'type') || '').split('/').at(-1)] ||= path;
  }
  return found;
};
function office(part) {
  const main = linksOf(part, '').officeDocument || '', bytes = part(main), text = bytes ? decode(bytes) : '', kind = /<(?:\w+:)?(document|workbook)[\s>]/.exec(text)?.[1];
  return kind === 'document' ? word(text) : kind ? excel(part, main, text) : no('file_kind');
}
function excel(part, main, text) {
  const read = name => { const b = name && part(name); return b ? decode(b) : ''; }, link = linksOf(part, main), sheets = [];
  let active = 0;
  for (const [, name, shuts, given] of tags(text)) {
    if (name === 'sheet' && !shuts) sheets.push({ name: attr(given, 'name') || '', path: link[attr(given, 'id')], hidden: /hidden/i.test(attr(given, 'state') || '') });
    if (name === 'workbookview') active = Number(attr(given, 'activeTab')) || 0;
  }
  // Words are kept once for the whole book. What is written small above some of them, to say how they are read, is no part of them.
  const shared = [];
  let said = '', above = false;
  for (const [before, name, shuts, , alone] of tags(read(link.sharedStrings))) {
    if (name === 'rph') above = !shuts && !alone;
    else if (name === 'si') { if (shuts || alone) shared.push(said); said = ''; }
    else if (name === 't' && shuts && !above) said += words(before);
  }
  const formats = {}, zeros = [];
  let inCells = false;
  for (const [, name, shuts, given] of tags(read(link.styles))) {
    if (name === 'numfmt') formats[attr(given, 'numFmtId')] = attr(given, 'formatCode');
    else if (name === 'cellxfs') inCells = !shuts;
    else if (name === 'xf' && !shuts && inCells) zeros.push(zerosOf(formats[attr(given, 'numFmtId')]));
  }
  const seen = sheets.some(s => !s.hidden) ? sheets.filter(s => !s.hidden) : sheets;
  return seen.slice(0, SHEETS).map(sheet => {
    const tab = table(sheet.name);
    let r = 0, c = -1, type = '', style = 0, v = '';
    for (const [before, name, shuts, given, alone] of tags(read(sheet.path))) {
      if (name === 'row' && !shuts) { r = Number(attr(given, 'r')) || r + 1; c = -1; if (yes(attr(given, 'hidden'))) tab.shut.add(r); }
      else if (name === 'c' && !shuts) { c = cellAt(attr(given, 'r') || '')?.[1] ?? c + 1; type = attr(given, 't') || 'n'; style = Number(attr(given, 's')) || 0; v = ''; }
      else if ((name === 'v' || name === 't') && shuts) v += words(before);
      else if (name === 'mergecell') { const [a, b] = (attr(given, 'ref') || '').split(':').map(cellAt); if (a && b) tab.merges.push([...a, ...b]); }
      if (name === 'c' && (shuts || alone) && v) tab.put(r, c, type === 's' ? shared[Number(v)] : type === 'n' ? number(v, zeros[style]) : type === 'e' ? '' : type === 'b' ? (yes(v) ? 'TRUE' : 'FALSE') : v.replace(/_x000[AD]_/gi, ' '));
    }
    return { ...tab.done(), active: sheets.indexOf(sheet) === active };
  });
}

// The tables of a Word file, and the lines outside them as one more.
function word(text) {
  const found = [], lines = table('');
  let depth = 0, tab = null, r = 0, c = 0, span = 1, cell = '', line = '', n = 0, skipping = 0;
  for (const [before, name, shuts, given, alone] of tags(text)) {
    if (name === 'fallback') { skipping += alone ? 0 : shuts ? -1 : 1; continue; }   // the same words again, for an older Word
    if (skipping) continue;
    const say = s => { if (depth) cell += s; else line += s; };
    if (name === 'tbl' && !shuts) { if (!depth++) { tab = table(''); r = 0; } }
    else if (name === 'tbl') { if (!--depth) found.push(tab.done()); }
    else if (depth === 1 && name === 'tr' && !shuts) { r++; c = 0; }
    else if (depth === 1 && name === 'tc' && !shuts) { cell = ''; span = 1; }
    else if (depth === 1 && name === 'gridspan') span = Number(attr(given, 'val')) || 1;
    else if (depth === 1 && name === 'tc') { tab.put(r, c, cell); if (span > 1) tab.merges.push([r, c, r, c + span - 1]); c += span; }
    else if (name === 't' && shuts) say(words(before));
    else if ((name === 'tab' || name === 'ptab') && !shuts && given !== undefined && depth === 0 && line) say('\t');
    else if (name === 'br' || name === 'cr') say(depth ? ' ' : '\n');
    else if (name === 'p' && shuts) { if (depth) cell += ' '; else { for (const one of line.split('\n')) { n++; one.split('\t').forEach((x, i) => lines.put(n, i, x)); } line = ''; } }
  }
  return [...found, lines.done()].map((t, i, all) => ({ ...t, name: i < all.length - 1 ? `Table ${i + 1}` : 'Text', word: true }));
}

/* ---------- Excel before 2007 ---------- */
// The files inside one old Office file: each is a chain of blocks, and the small ones share the blocks of one of their own.
function compound(b) {
  const size = 1 << u16(b, 30), small = 1 << u16(b, 32), END = 0xfffffffa, at = n => (n + 1) * size, per = size / 4;
  const maps = Array.from({ length: 109 }, (_, i) => u32(b, 76 + 4 * i));
  for (let n = u32(b, 68), k = 0; n < END && k < 1000; n = u32(b, at(n) + size - 4), k++) for (let i = 0; i < per - 1; i++) maps.push(u32(b, at(n) + 4 * i));
  const join = list => { const all = new Uint8Array(list.reduce((n, x) => n + x.length, 0)); list.reduce((to, x) => (all.set(x, to), to + x.length), 0); return all; };
  const chain = (n, next, block) => { const list = []; for (; n < END && list.length < 2e5; n = next(n)) list.push(block(n)); return join(list); };
  const next = n => maps[Math.floor(n / per)] < END ? u32(b, at(maps[Math.floor(n / per)]) + 4 * (n % per)) : END, whole = n => chain(n, next, k => b.subarray(at(k), at(k) + size));
  const list = whole(u32(b, 48)), files = [];
  for (let p = 0; p + 128 <= list.length; p += 128) if (list[p + 66]) files.push({ name: decode(list.subarray(p, p + Math.max(0, u16(list, p + 64) - 2)), 'utf-16le'), root: list[p + 66] === 5, from: u32(list, p + 116), size: u32(list, p + 120) });
  return name => {
    const f = files.find(x => x.name.toLowerCase() === name.toLowerCase()); if (!f) return null;
    if (f.size >= u32(b, 56)) return whole(f.from).subarray(0, f.size);
    const tiny = whole(files.find(x => x.root).from), map = whole(u32(b, 60));
    return chain(f.from, n => u32(map, 4 * n), n => tiny.subarray(n * small, (n + 1) * small)).subarray(0, f.size);
  };
}
const view = new DataView(new ArrayBuffer(8));
const real = (b, at) => { for (let i = 0; i < 8; i++) view.setUint8(i, b[at + i]); return view.getFloat64(0, true); };
// A number in four bytes: a whole one, or the first half of a real one, and either may be counted in hundredths.
const short = (b, at) => { const n = u32(b, at); view.setUint32(0, 0, true); view.setUint32(4, (n & ~3) >>> 0, true); const v = n & 2 ? (n | 0) >> 2 : view.getFloat64(0, true); return n & 1 ? v / 100 : v; };
function oldExcel(b) {
  const late = u16(b, 4) >= 0x600;   // Excel 97 and after writes in Unicode; the one before it in the letters of its country
  let page = 'windows-1252';
  const chars = (d, at, n, wide) => late ? wide ? decode(d.subarray(at, at + 2 * n), 'utf-16le') : String.fromCharCode(...d.subarray(at, at + n)) : decode(d.subarray(at, at + n), page);
  const said = (d, at) => late ? chars(d, at + 3, u16(d, at), d[at + 2] & 1) : chars(d, at + 2, u16(d, at));   // two bytes of length, and the words
  function* records(from) { for (let p = from; p + 4 <= b.length; p += 4 + u16(b, p + 2)) yield [u16(b, p), b.subarray(p + 4, p + 4 + u16(b, p + 2))]; }

  const sheets = [], packs = [], formats = {}, zeros = [];
  let more = false, active = 0;
  for (const [id, d] of records(0)) {
    if (id === 0x0a) break;
    if (id === 0x2f) no('file_locked');
    if (id === 0x3d) active = u16(d, 10);
    if (id === 0x42) { const n = u16(d, 0); if (n >= 1250 && n <= 1258) page = `windows-${n}`; }
    if (id === 0x85) sheets.push({ from: u32(d, 0), hidden: d[4] & 3, chart: d[5] !== 0, name: late ? chars(d, 8, d[6], d[7] & 1) : chars(d, 7, d[6]) });
    if (id === 0x41e && late) formats[u16(d, 0)] = said(d, 2);
    if (id === 0xe0) zeros.push(u16(d, 2));
    if (id === 0xfc) packs.push(d);
    else if (id === 0x3c && more) packs.push(d);
    more = id === 0xfc || (id === 0x3c && more);
  }
  // Words are kept once for the whole book, in one long record. Where it is cut, the letters that go on say again how wide they are.
  const shared = [];
  for (let k = 0, p = 8, left = packs.length ? u32(packs[0], 4) : 0; left-- > 0;) {
    if (p >= packs[k].length) { k++; p = 0; }
    if (!packs[k]) break;
    let n = u16(packs[k], p), wide = packs[k][p + 2] & 1, skip = 0, s = '';
    const flags = packs[k][p + 2]; p += 3;
    if (flags & 8) { skip += 4 * u16(packs[k], p); p += 2; }
    if (flags & 4) { skip += u32(packs[k], p); p += 4; }
    while (n > 0) {
      if (p >= packs[k].length) { if (!packs[++k]) break; wide = packs[k][0] & 1; p = 1; }
      const some = Math.min(n, packs[k].length - p >> wide); if (!some) { p = packs[k].length; continue; }
      s += chars(packs[k], p, some, wide); p += some << wide; n -= some;
    }
    shared.push(s);
    while (skip > 0 && packs[k]) { const some = Math.min(skip, packs[k].length - p); p += some; skip -= some; if (skip > 0) { k++; p = 0; } }
  }
  const open = sheets.filter(s => !s.chart), seen = open.some(s => !s.hidden) ? open.filter(s => !s.hidden) : open;
  return seen.slice(0, SHEETS).map(sheet => {
    const tab = table(sheet.name), put = (r, c, v) => tab.put(r + 1, c, v), num = (r, c, v, xf) => put(r, c, number(v, zerosOf(formats[zeros[xf]])));
    let waiting = null, depth = 0;   // a formula whose answer is words says them in the record after it; a chart inside the sheet has records of its own
    for (const [id, d] of records(sheet.from)) {
      if (id === 0x809) { depth++; continue; }
      if (id === 0x0a) { if (--depth < 1) break; continue; }
      if (depth > 1) continue;
      const r = u16(d, 0), c = u16(d, 2), xf = u16(d, 4);
      if (id === 0x208) { if (u16(d, 12) & 0x20) tab.shut.add(r + 1); }
      else if (id === 0xfd) put(r, c, shared[u32(d, 6)]);
      else if (id === 0x204 || id === 0xd6) put(r, c, said(d, 6));
      else if (id === 0x203) num(r, c, real(d, 6), xf);
      else if (id === 0x27e) num(r, c, short(d, 6), xf);
      else if (id === 0xbd) for (let i = 0; 4 + 6 * i + 6 <= d.length - 2; i++) num(r, c + i, short(d, 6 + 6 * i), u16(d, 4 + 6 * i));
      else if (id === 0x06) { if (u16(d, 12) !== 0xffff) num(r, c, real(d, 6), xf); else if (!d[6]) waiting = [r, c]; }
      else if (id === 0x207 && waiting) { put(...waiting, said(d, 0)); waiting = null; }
      else if (id === 0xe5) for (let i = 0; i < u16(d, 0); i++) { const [r1, r2, c1, c2] = [2, 4, 6, 8].map(k => u16(d, 8 * i + k)); tab.merges.push([r1 + 1, c1, r2 + 1, c2]); }
    }
    return { ...tab.done(), active: sheets.indexOf(sheet) === active };
  });
}

/* ---------- a page or an XML text that calls itself an Excel file, as many systems hand over ---------- */
function marked(text) {
  const found = [];
  let tab = null, r = 0, c = 0, span = 1, cell = null, title = '';
  const close = () => {
    if (cell === null) return;
    tab.put(r, c, words(cell));
    if (span > 1) tab.merges.push([r, c, r, c + span - 1]);
    c += span; cell = null; span = 1;
  };
  const shut = () => { close(); if (tab) found.push(tab.done()); tab = null; };
  for (const [before, name, shuts, given] of tags(text)) {
    if (cell !== null) cell += before;
    if (name === 'worksheet' || name === 'table') {
      // In XML the sheet has the name, and the table in it has the rows.
      if (name === 'worksheet') title = shuts ? '' : attr(given, 'name') || '';
      else { shut(); if (!shuts) { tab = table(title || `Table ${found.length + 1}`); r = 0; } }
    } else if (!tab) continue;
    else if (name === 'tr' || name === 'row') { close(); if (!shuts) { r = Number(attr(given, 'index')) || r + 1; c = 0; if (yes(attr(given, 'hidden'))) tab.shut.add(r); } }
    else if (name === 'td' || name === 'th' || name === 'cell') {
      close(); if (shuts) continue;
      const index = Number(attr(given, 'index')); if (index) c = index - 1;
      span = Number(attr(given, 'colspan')) || (Number(attr(given, 'mergeAcross')) || 0) + 1; cell = '';
    } else if (cell !== null && /^(?:br|p|div)$/.test(name)) cell += ' ';
  }
  shut();
  return found;
}

/* ---------- plain text ---------- */
// Cells with a comma, a semicolon, a tab or a line between them, whichever most of the lines have. Words in quotes may hold any of these.
function plainText(text) {
  const given = /^sep=(.)\r?\n/i.exec(text), body = given ? text.slice(given[0].length) : text, bare = body.slice(0, 50_000).replace(/"(?:[^"]|"")*"/g, '').split(/\r?\n|\r/).filter(l => l.trim());
  const has = mark => bare.filter(l => l.includes(mark)).length, mark = given?.[1] || ['\t', ';', ',', '|'].map(m => [m, has(m)]).reduce((a, b) => b[1] > a[1] ? b : a)[0];
  const tab = table('');
  let r = 1, c = 0, cell = '', inside = false;
  for (let i = 0; i <= body.length; i++) {
    const x = body[i];
    if (inside) { if (x === '"' && body[i + 1] === '"') { cell += '"'; i++; } else if (x === '"' || x === undefined) inside = false; else cell += x; if (x !== undefined) continue; }
    if (x === '"' && !cell.trim()) { inside = true; cell = ''; }
    else if (x === mark) { tab.put(r, c++, cell); cell = ''; }
    else if (x === '\n' || x === undefined) { tab.put(r++, c, cell); c = 0; cell = ''; }
    else if (x !== '\r') cell += x;
  }
  return [tab.done()];
}
// Text in Unicode says so, or can be nothing else; what is left is the Arabic of older Windows.
function textOf(b) {
  if (b[0] === 0xff && b[1] === 0xfe) return decode(b, 'utf-16le');
  if (b[0] === 0xfe && b[1] === 0xff) return decode(b, 'utf-16be');
  if (b.subarray(0, 4000).includes(0)) no('file_kind');
  const head = /charset\s*=\s*["']?([\w-]+)/i.exec(String.fromCharCode(...b.subarray(0, 2000)))?.[1];
  for (const as of [head, 'utf-8']) if (as) try { return new TextDecoder(as, { fatal: as === 'utf-8' }).decode(b).replace(/^\ufeff/, ''); } catch { /* it is not that */ }
  return decode(b, 'windows-1256');
}

// Every table of a file that has anything in it. What cannot be read says why: file_kind, file_old_word, file_pdf, file_locked, file_big, file_broken or file_empty.
export function readTables(bytes) {
  if (bytes.length > BIGGEST) no('file_big');
  if (!bytes.length) no('file_empty');
  const starts = u32(bytes, 0);
  let found;
  try {
    if (starts === 0x04034b50) found = office(unzip(bytes));
    else if (starts === 0xe011cfd0) {
      const file = compound(bytes), book = file('Workbook') || file('Book');
      found = book ? oldExcel(book) : no(file('EncryptedPackage') ? 'file_locked' : file('WordDocument') ? 'file_old_word' : 'file_kind');
    } else if (starts === 0x46445025) no('file_pdf');
    else { const text = textOf(bytes); found = /^\s*<[^]{0,4000}(?:<table|<\w*:?worksheet|<html)/i.test(text) ? marked(text) : plainText(text); }
  } catch (e) { throw e.code ? e : Object.assign(new Error('file_broken'), { code: 'file_broken', cause: e }); }
  found = found.filter(t => t.rows.length);
  return found.length ? found : no('file_empty');
}
