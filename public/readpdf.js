// The words of a PDF and where they stand on its pages (ISO 32000), for tables.js to make rows out of. It is read by this file alone, on the device of whoever picked it.
// Only what a list needs: words, their places, and the lines that are ruled around them. Pictures are only counted: a page that was scanned is one picture, and has no words at all.
import { no, inflate } from './inflate.js';
import { digits } from './core.js';

const PAGES = 300, DEEP = 12;   // pages that are looked at, and how deep one drawing may stand in another

// Each byte as one letter, which is how the file is written.
const letters = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768)); return s; };
const bytesOf = s => Uint8Array.from(s, c => c.charCodeAt(0));

/* ---------- what things are written like ---------- */
const GAP = '\0\t\n\f\r ', STOP = GAP + '()<>[]{}/%', SHUT = Symbol('shut'), END = Symbol('end');
const ESCAPED = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' };
// Reads one thing after another: a number, a /Name, { text } for a string, a list, a dictionary, { ref } for what stands elsewhere, or { op } for a word that is an order.
function reading(s, at = 0) {
  const word = () => { let to = at; while (to < s.length && !STOP.includes(s[to])) to++; const w = s.slice(at, to); at = to; return w; };
  const many = () => {
    const list = [];
    for (let v; (v = next()) !== SHUT && v !== END;) if (v?.op === 'R' && list.length > 1) { const ref = list.at(-2); list.length -= 2; list.push({ ref }); } else list.push(v);
    return list;
  };
  function string() {
    let out = '', deep = 1;
    for (at++; at < s.length; at++) {
      const c = s[at];
      if (c === '\\') {
        const code = /^[0-7]{1,3}/.exec(s.slice(at + 1, at + 4))?.[0];
        if (code) { out += String.fromCharCode(parseInt(code, 8) & 255); at += code.length; continue; }
        const n = s[++at];
        if (n === '\r' || n === '\n') { if (n === '\r' && s[at + 1] === '\n') at++; } else out += ESCAPED[n] ?? n ?? '';
        continue;
      }
      if (c === '(') deep++; else if (c === ')' && !--deep) { at++; break; }
      out += c;
    }
    return { text: out };
  }
  function next() {
    for (; at < s.length; at++) { if (s[at] === '%') { while (at < s.length && s[at] !== '\n' && s[at] !== '\r') at++; } else if (!GAP.includes(s[at])) break; }
    const c = s[at];
    if (c === undefined) return END;
    if (c === '/') { at++; return '/' + word().replace(/#([\da-f]{2})/gi, (_, x) => String.fromCharCode(parseInt(x, 16))); }
    if (c === '(') return string();
    if (c === '[') { at++; return many(); }
    if (c === '<' && s[at + 1] === '<') { at += 2; const list = many(), d = {}; for (let i = 0; i + 1 < list.length; i += 2) if (typeof list[i] === 'string') d[list[i].slice(1)] = list[i + 1]; return d; }
    if (c === '<') { const to = s.indexOf('>', at), x = s.slice(at + 1, to < 0 ? s.length : to).replace(/[^\da-f]/gi, ''); at = to < 0 ? s.length : to + 1; let out = ''; for (let i = 0; i < x.length; i += 2) out += String.fromCharCode(parseInt((x + '0').slice(i, i + 2), 16)); return { text: out }; }
    if (c === ']') { at++; return SHUT; }
    if (c === '>') { at += s[at + 1] === '>' ? 2 : 1; return SHUT; }
    const w = word();
    if (!w) { at++; return { op: c }; }
    if (/^[+-]*(?:\d|\.\d)/.test(w)) return parseFloat(w.replace(/^[+-]+(?=[+-])/, '')) || 0;
    return w === 'true' ? true : w === 'false' ? false : w === 'null' ? null : { op: w };
  }
  return { next, get at() { return at; }, set at(v) { at = v; } };
}
const isDict = v => !!v && typeof v === 'object' && !Array.isArray(v) && v.ref === undefined && v.text === undefined && v.op === undefined;

/* ---------- unpacking ---------- */
const UNPACK = {
  FlateDecode: b => inflate((b[0] & 15) === 8 && (b[0] << 8 | b[1]) % 31 === 0 ? b.subarray(2) : b, 0, true),
  ASCIIHexDecode: b => bytesOf(reading(`<${letters(b)}>`).next().text),
  ASCII85Decode(b) {
    const out = []; let five = [];
    const put = n => { let v = 0; for (let i = 0; i < 5; i++) v = v * 85 + (five[i] ?? 84); for (let i = 0; i < n; i++) out.push(Math.floor(v / 256 ** (3 - i)) & 255); five = []; };
    for (const c of b) { if (c === 126) break; if (c === 122 && !five.length) out.push(0, 0, 0, 0); else if (c >= 33 && c <= 117) { five.push(c - 33); if (five.length === 5) put(4); } }
    if (five.length > 1) put(five.length - 1);
    return Uint8Array.from(out);
  },
  RunLengthDecode(b) { const out = []; for (let i = 0; i < b.length && b[i] !== 128;) { const n = b[i++]; if (n < 128) { for (let k = 0; k <= n; k++) out.push(b[i++]); } else { for (let k = n; k < 257; k++) out.push(b[i]); i++; } } return Uint8Array.from(out); },
  LZWDecode(b, how) {
    const early = how?.EarlyChange === 0 ? 0 : 1, out = []; let table = [], wide = 9, bits = 0, have = 0, old = null;
    const fresh = () => { table = Array.from({ length: 258 }, (_, i) => [i]); wide = 9; old = null; };
    fresh();
    for (const c of b) {
      bits = bits << 8 | c; have += 8;
      if (have < wide) continue;
      const code = bits >> have - wide & (1 << wide) - 1; have -= wide; bits &= (1 << have) - 1;
      if (code === 256) { fresh(); continue; }
      if (code === 257) break;
      const now = table[code] || (old && [...old, old[0]]); if (!now) break;
      for (const x of now) out.push(x);
      if (old) table.push([...old, now[0]]);
      old = now;
      if (table.length + early >= 1 << wide && wide < 12) wide++;
    }
    return Uint8Array.from(out);
  },
};
Object.assign(UNPACK, { Fl: UNPACK.FlateDecode, AHx: UNPACK.ASCIIHexDecode, A85: UNPACK.ASCII85Decode, RL: UNPACK.RunLengthDecode, LZW: UNPACK.LZWDecode });
// Lines of numbers may be kept as how each one differs from the one beside it or above it (PNG).
function undiffer(b, { Predictor = 1, Columns = 1, Colors = 1, BitsPerComponent = 8 } = {}) {
  if (Predictor < 10) return b;
  const step = Math.max(1, Colors * BitsPerComponent >> 3), wide = Math.ceil(Columns * Colors * BitsPerComponent / 8), rows = Math.ceil(b.length / (wide + 1)), out = new Uint8Array(rows * wide);
  for (let r = 0; r < rows; r++) {
    const how = b[r * (wide + 1)];
    for (let i = 0; i < wide; i++) {
      const at = r * wide + i, left = i >= step ? out[at - step] : 0, up = r ? out[at - wide] : 0, corner = r && i >= step ? out[at - wide - step] : 0, guess = left + up - corner, [l, u, c] = [left, up, corner].map(v => Math.abs(guess - v));
      out[at] = (b[r * (wide + 1) + 1 + i] || 0) + [0, left, up, left + up >> 1, l <= u && l <= c ? left : u <= c ? up : corner][how] || 0;
    }
  }
  return out;
}

/* ---------- which letter a number stands for ---------- */
const old = name => { const all = Uint8Array.from({ length: 256 }, (_, i) => i); try { return [...new TextDecoder(name).decode(all)]; } catch { return [...letters(all)]; } };
const SIGNS = { space: ' ', nbspace: ' ', exclam: '!', quotedbl: '"', numbersign: '#', dollar: '$', percent: '%', ampersand: '&', quotesingle: "'", quoteright: "'", quoteleft: "'", parenleft: '(', parenright: ')', asterisk: '*', plus: '+', comma: ',', hyphen: '-', minus: '-', sfthyphen: '-', period: '.', slash: '/', colon: ':', semicolon: ';', less: '<', equal: '=', greater: '>', question: '?', at: '@', bracketleft: '[', backslash: '\\', bracketright: ']', underscore: '_', grave: '`', braceleft: '{', bar: '|', braceright: '}', asciitilde: '~', endash: '-', emdash: '-', bullet: '•', quotedblleft: '"', quotedblright: '"', ellipsis: '…', fi: 'fi', fl: 'fl', ff: 'ff', ffi: 'ffi', ffl: 'ffl', zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', germandbls: 'ß', dotlessi: 'ı', ae: 'æ', AE: 'Æ', oe: 'œ', OE: 'Œ', oslash: 'ø', Oslash: 'Ø' };
const ACCENTS = { grave: '\u0300', acute: '\u0301', circumflex: '\u0302', tilde: '\u0303', dieresis: '\u0308', ring: '\u030a', cedilla: '\u0327', caron: '\u030c' };
function glyph(name) {
  if (SIGNS[name]) return SIGNS[name];
  const plain = name.split('.')[0], code = /^(?:uni|u)([\da-f]{4,6})/i.exec(plain), mark = /^([A-Za-z])(grave|acute|circumflex|tilde|dieresis|ring|cedilla|caron)$/.exec(plain);
  return SIGNS[plain] || (/^[A-Za-z]$/.test(plain) ? plain : code ? String.fromCodePoint(Math.min(0x10ffff, parseInt(code[1].slice(0, 4), 16))) : mark ? (mark[1] + ACCENTS[mark[2]]).normalize('NFC') : '');
}
// How wide the letters of Helvetica are, from the space on, for the fonts that every reader is expected to have.
const WIDTHS = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, ...Array(10).fill(556), 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const number = s => { let n = 0; for (let i = 0; i < s.length; i++) n = n * 256 + s.charCodeAt(i); return n; };
const wideText = s => { let out = ''; for (let i = 0; i + 1 < s.length; i += 2) out += String.fromCharCode(s.charCodeAt(i) << 8 | s.charCodeAt(i + 1)); return s.length === 1 ? s : out; };
// A table that a font brings with it: `text` for what each code says, `glyphs` for which glyph it is, and `spans` for how many bytes a code has.
function codeMap(source) {
  const r = reading(source), text = new Map(), glyphs = new Map(), spans = [];
  let list = [];
  for (let v; (v = r.next()) !== END;) {
    if (!v?.op) { list.push(v); continue; }
    const step = (n, f) => { for (let i = 0; i + n <= list.length; i += n) f(...list.slice(i, i + n)); };
    if (v.op === 'endcodespacerange') step(2, (a, b) => a?.text && spans.push([a.text.length, number(a.text), number(b.text)]));
    if (v.op === 'endbfchar') step(2, (a, b) => a?.text !== undefined && b?.text !== undefined && text.set(number(a.text), wideText(b.text)));
    if (v.op === 'endcidchar') step(2, (a, b) => a?.text !== undefined && glyphs.set(number(a.text), b));
    if (v.op === 'endcidrange') step(3, (a, b, c) => { for (let i = number(a?.text || ''), k = 0; i <= number(b?.text || '') && k < 65536; i++, k++) glyphs.set(i, c + k); });
    if (v.op === 'endbfrange') step(3, (a, b, c) => {
      if (a?.text === undefined || b?.text === undefined) return;
      const from = number(a.text), to = Math.min(number(b.text), from + 65535);
      for (let i = from; i <= to; i++) { if (Array.isArray(c)) { if (c[i - from]?.text !== undefined) text.set(i, wideText(c[i - from].text)); } else { const s = wideText(c?.text || ''), last = s.charCodeAt(s.length - 1) + i - from; if (s) text.set(i, s.slice(0, -1) + String.fromCharCode(last)); } }
    });
    list = [];
  }
  return { text, glyphs, spans };
}
// A font that is in the file and says nothing else knows which letter each of its glyphs is for (the table "cmap" of TrueType).
function glyphLetters(b) {
  const u16 = at => b[at] << 8 | b[at + 1], u32 = at => u16(at) * 65536 + u16(at + 2), found = new Map();
  let table = 0;
  for (let i = 0; i < u16(4); i++) if (letters(b.subarray(12 + 16 * i, 16 + 16 * i)) === 'cmap') table = u32(12 + 16 * i + 8);
  if (!table) return found;
  for (let i = 0; i < u16(table + 2); i++) {
    const at = table + u32(table + 4 + 8 * i + 4), kind = u16(at), put = (code, g) => { if (g && !found.has(g)) found.set(g, String.fromCodePoint(code >= 0xf000 && code <= 0xf0ff ? code - 0xf000 : code)); };
    if (kind === 4) {
      const n = u16(at + 6);
      for (let k = 0; k < n; k += 2) {
        const to = u16(at + 14 + k), from = u16(at + 16 + n + k), add = u16(at + 16 + 2 * n + k), here = at + 16 + 3 * n + k, far = u16(here);
        for (let c = from; c <= to && c < 65535; c++) { const g = far ? u16(here + far + 2 * (c - from)) : c; put(c, g && g + add & 65535); }
      }
    } else if (kind === 12) for (let k = 0; k < Math.min(u32(at + 12), 20000); k++) { const g = at + 16 + 12 * k; for (let c = u32(g), i2 = 0; c <= u32(g + 4) && i2 < 65536; c++, i2++) put(c, u32(g + 8) + i2); }
  }
  return found;
}

/* ---------- the file ---------- */
const times = (m, n) => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];
const ARABIC = /[\u0590-\u065f\u066a-\u06ef\u06fa-\u07ff\ufb1d-\ufdff\ufe70-\ufefc]/;   // and not its digits, which go from left to right

// Each page as { words: [{ s, x0, x1, y, size }], up: [{ x, y0, y1 }], flat: [{ y, x0, x1 }], pictures }: y counts downwards, and a word stands on its y.
export function readPdf(bytes) {
  const s = letters(bytes), objects = new Map(), heads = [];
  // Every numbered thing in the file, in the order they stand: of two with one number the later is right. Nothing depends on the index at the end, which may be wrong.
  const packed = /[\0\t\n\f\r ]*stream(?:\r\n|\n|\r)?/y;
  for (let at = s.indexOf('obj'), end; at >= 0; at = s.indexOf('obj', end)) {
    end = at + 3;
    const m = /(\d{1,10})[\0\t\n\f\r ]+\d{1,5}[\0\t\n\f\r ]+$/.exec(s.slice(Math.max(0, at - 24), at)); if (!m) continue;
    const r = reading(s, end), value = r.next(); let data = null;
    packed.lastIndex = r.at;
    if (isDict(value) && packed.test(s)) {
      const from = packed.lastIndex, said = from + value.Length, to = value.Length >= 0 && /^[\0\t\n\f\r ]*endstream/.test(s.slice(said, said + 20)) ? said : s.indexOf('endstream', from);
      data = [from, to < 0 ? s.length : to]; end = data[1];
    } else end = Math.max(end, r.at);
    objects.set(Number(m[1]), { value, data, at });
  }
  const entry = v => { for (let i = 0; i < 30 && v?.ref !== undefined; i++) { const o = objects.get(v.ref); if (!o) return undefined; if (o.value?.ref === undefined) return o; v = o.value; } return { value: v }; };
  const get = v => v?.ref === undefined ? v : entry(v)?.value;
  const list = v => { const x = get(v); return Array.isArray(x) ? x.map(get) : x === undefined || x === null ? [] : [x]; };
  function unpack(o) {
    if (!o?.data) return null;
    let b = bytes.subarray(...o.data); const how = list(o.value.DecodeParms ?? o.value.DP);
    for (const [i, f] of list(o.value.Filter ?? o.value.F).entries()) {
      const open = UNPACK[String(f).slice(1)]; if (!open) { if (f === '/Crypt') continue; return null; }
      const given = Object.fromEntries(Object.entries(isDict(how[i]) ? how[i] : {}).map(([k, v]) => [k, get(v)]));
      b = open(b, given); if (/Fl|LZW/.test(f)) b = undiffer(b, given);
    }
    return b;
  }
  for (const m of s.matchAll(/trailer[\0\t\n\f\r ]*(?=<<)/g)) { const d = reading(s, m.index + m[0].length).next(); if (isDict(d)) heads.push(d); }
  for (const o of [...objects.values()]) if (o.value?.Type === '/XRef') heads.push(o.value);
  if (heads.some(d => get(d.Encrypt))) no('file_guarded');
  // Small things may be packed together in a larger one.
  for (const o of [...objects.values()].sort((a, b) => a.at - b.at)) if (o.data && o.value.Type === '/ObjStm') {
    const inside = letters(unpack(o) || new Uint8Array()), r = reading(inside), places = Array.from({ length: Math.min(get(o.value.N) || 0, 20000) }, () => [r.next(), r.next()]);
    for (const [n, far] of places) if (typeof n === 'number' && !(objects.get(n)?.at > o.at)) objects.set(n, { value: reading(inside, get(o.value.First) + far).next(), data: null, at: o.at });
  }
  const root = [...heads].reverse().map(d => get(d.Root)).find(d => get(d?.Pages)) || [...objects.values()].map(o => o.value).filter(v => v?.Type === '/Catalog' && get(v.Pages)).at(-1);

  const sheets = [], seen = new Set();
  (function walk(ref, from) {
    const node = get(ref); if (!isDict(node) || seen.has(node) || sheets.length >= PAGES) return;
    seen.add(node);
    const own = { ...from }; for (const k of ['Resources', 'Rotate', 'MediaBox']) if (node[k] !== undefined) own[k] = node[k];
    const kids = get(node.Kids);
    if (Array.isArray(kids)) for (const k of kids) walk(k, own); else sheets.push({ ...own, Contents: node.Contents });
  })(root?.Pages, {});
  if (!sheets.length) no('file_broken');

  /* fonts */
  const fonts = new Map();
  function fontOf(ref) {
    const f = get(ref); if (!isDict(f)) return null;
    if (fonts.has(f)) return fonts.get(f);
    const told = entry(f.ToUnicode), map = told?.data ? codeMap(letters(unpack(told) || new Uint8Array())).text : new Map(), said = code => { const u = map.get(code); return u && !/^[\0\ufffd\ue000-\uf8ff]+$/.test(u) ? u : undefined; };
    const fontFile = d => { const e = entry(get(d)?.FontFile2), b = e && unpack(e); return b?.length > 12 ? glyphLetters(b) : new Map(); };
    let font;
    if (f.Subtype === '/Type0') {
      const kid = list(f.DescendantFonts)[0] || {}, usual = get(kid.DW) ?? 1000, widths = new Map(), coded = entry(f.Encoding), name = typeof coded?.value === 'string' ? coded.value : '', own = coded?.data ? codeMap(letters(unpack(coded) || new Uint8Array())) : null, w = list(kid.W);
      for (let i = 0; i < w.length;) { if (Array.isArray(w[i + 1])) { w[i + 1].forEach((v, k) => widths.set(w[i] + k, get(v))); i += 2; } else { for (let c = w[i], k = 0; c <= w[i + 1] && k < 65536; c++, k++) widths.set(c, w[i + 2]); i += 3; } }
      let byGlyph = null;
      const glyphOf = code => own ? own.glyphs.get(code) ?? 0 : code, span = own?.spans.length ? own.spans : [[2, 0, 65535]], sizes = [...new Set(span.map(x => x[0]))].sort();
      font = {
        *codes(t) { for (let i = 0; i < t.length;) { const n = sizes.find(k => span.some(([size, lo, hi]) => size === k && number(t.slice(i, i + k)) >= lo && number(t.slice(i, i + k)) <= hi)) || sizes.at(-1); yield [number(t.slice(i, i + n)), n]; i += n; } },
        text: code => said(code) ?? (/UCS2|UTF16/.test(name) ? String.fromCharCode(code) : (byGlyph ||= fontFile(kid.FontDescriptor)).get(glyphOf(code)) ?? ''),
        width: code => widths.get(glyphOf(code)) ?? usual,
      };
    } else {
      const coded = get(f.Encoding), base = typeof coded === 'string' ? coded : get(coded?.BaseEncoding), table = old(base === '/MacRomanEncoding' ? 'macintosh' : 'windows-1252'), widths = list(f.Widths), from = get(f.FirstChar) || 0, d = get(f.FontDescriptor), name = String(get(f.BaseFont) || ''), even = /Courier|Mono/i.test(name);
      let code = 0; for (const v of list(coded?.Differences)) if (typeof v === 'number') code = v; else { const g = glyph(String(v).slice(1)); if (g) table[code] = g; code++; }
      const scale = f.Subtype === '/Type3' ? (list(f.FontMatrix)[0] || .001) * 1000 : 1;
      font = { *codes(t) { for (const c of t) yield [c.charCodeAt(0), 1]; }, text: c => said(c) ?? table[c] ?? '', width: c => scale * (widths.length ? widths[c - from] ?? get(d?.MissingWidth) ?? 0 : even ? 600 : WIDTHS[c - 32] ?? 556) };
    }
    fonts.set(f, font);
    return font;
  }

  /* what is drawn on a page */
  const pageOf = (sheet, more = 0) => {
    const [x0 = 0, y0 = 0, x1 = 612, y1 = 792] = list(sheet.MediaBox).map(Number), turned = ((get(sheet.Rotate) || 0) + more + 720) % 360, page = { words: [], up: [], flat: [], pictures: 0 }, aside = { 0: 0, 90: 0, 270: 0 };
    let word = null;
    const endWord = () => { if (word) page.words.push(word); word = null; };
    // One letter at its place. It goes on with the word before it if it stands right beside it; Arabic letters are drawn from the left and read from the right.
    const put = (u, ax, ay, bx, by, size) => {
      if (Math.abs(by - ay) > .3 * Math.abs(bx - ax) + .1) { aside[by > ay ? 90 : 270]++; return; }   // it goes up or down the page, not across
      aside[0]++;
      const [l, r] = ax <= bx ? [ax, bx] : [bx, ax];
      if (!u.trim()) return endWord();
      if (word && u === word.last && Math.abs(l - word.at) < .12 * size && Math.abs(word.y - ay) < .12 * size) return;   // the same letter once more, to make it look bold
      u = u.normalize('NFKC').replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, ''); if (!u) return;
      const near = word && /\d/.test(word.last) !== /\d/.test(u) ? .06 : .2;   // the cells of a table may be this close, and then a number ends where a name begins
      const beside = word && Math.abs(word.y - ay) < .25 * size && l - word.x1 < near * size && l - word.x1 > -.6 * size, before = word && !beside && Math.abs(word.y - ay) < .25 * size && word.x0 - r < .2 * size && word.x0 - r > -.3 * size && ARABIC.test(u);
      if (beside) { word.s = ARABIC.test(u) ? u + word.s : word.s + u; word.x1 = Math.max(word.x1, r); } else if (before) { word.s += u; word.x0 = Math.min(word.x0, l); } else { endWord(); word = { s: u, x0: l, x1: r, y: ay, size }; }
      word.last = u; word.at = l;
    };
    const rule = (ax, ay, bx, by) => { const w = Math.abs(ax - bx), t = Math.abs(ay - by); if (w < 3 && t > 5) page.up.push({ x: (ax + bx) / 2, y0: Math.min(ay, by), y1: Math.max(ay, by) }); else if (t < 3 && w > 5) page.flat.push({ y: (ay + by) / 2, x0: Math.min(ax, bx), x1: Math.max(ax, bx) }); };

    const draw = (source, resources, ctm, deep) => {
      const r = reading(source), kept = [], given = k => get(get(resources)?.[k]) || {};
      let g = { ctm, font: null, size: 0, char: 0, gap: 0, scale: 1, lead: 0, rise: 0 }, tm = [1, 0, 0, 1, 0, 0], line = tm, a = [], path = [], here = [0, 0];
      const on = ([x, y]) => [x * g.ctm[0] + y * g.ctm[2] + g.ctm[4], x * g.ctm[1] + y * g.ctm[3] + g.ctm[5]];
      const show = t => {
        if (!g.font || typeof t !== 'string') return;
        for (const [code, n] of g.font.codes(t)) {
          const w = g.font.width(code) / 1000 * g.size, m = times([1, 0, 0, 1, 0, g.rise], times(tm, g.ctm)), u = g.font.text(code), end = w * g.scale;
          put(u, m[4], m[5], m[4] + end * m[0], m[5] + end * m[1], Math.abs(g.size) * Math.hypot(m[2], m[3]));
          tm = times([1, 0, 0, 1, (w + g.char + (n === 1 && code === 32 ? g.gap : 0)) * g.scale, 0], tm);
        }
      };
      const move = (x, y) => { tm = line = times([1, 0, 0, 1, x, y], line); };
      const paint = (stroke, fill) => {
        for (const part of path) {
          const at = part.map(on);
          if (stroke) for (let i = 1; i < at.length; i++) rule(...at[i - 1], ...at[i]);
          else if (fill && at.length > 1) { const xs = at.map(p => p[0]), ys = at.map(p => p[1]); rule(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)); }
        }
        path = [];
      };
      const box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]];
      const orders = {
        q: () => { if (kept.length < 200) kept.push({ ...g }); }, Q: () => { if (kept.length) g = kept.pop(); }, cm: () => { if (a.length >= 6) g.ctm = times(a.slice(-6), g.ctm); },
        BT: () => { tm = line = [1, 0, 0, 1, 0, 0]; }, ET: () => {},
        Tf: () => { g.font = fontOf(given('Font')[String(a.at(-2)).slice(1)]); g.size = a.at(-1) || 0; }, gs: () => { const f = get(given('ExtGState')[String(a[0]).slice(1)]); const own = list(f?.Font); if (own.length > 1) { g.font = fontOf(get(f.Font)[0]); g.size = own[1]; } },
        Tc: () => { g.char = a[0] || 0; }, Tw: () => { g.gap = a[0] || 0; }, Tz: () => { g.scale = (a[0] ?? 100) / 100; }, TL: () => { g.lead = a[0] || 0; }, Ts: () => { g.rise = a[0] || 0; },
        Td: () => move(a[0] || 0, a[1] || 0), TD: () => { g.lead = -(a[1] || 0); move(a[0] || 0, a[1] || 0); }, Tm: () => { if (a.length >= 6) tm = line = a.slice(-6); }, 'T*': () => move(0, -g.lead),
        Tj: () => show(a[0]?.text), "'": () => { move(0, -g.lead); show(a[0]?.text); }, '"': () => { g.gap = a[0] || 0; g.char = a[1] || 0; move(0, -g.lead); show(a[2]?.text); },
        TJ: () => { for (const v of Array.isArray(a[0]) ? a[0] : []) if (typeof v === 'number') tm = times([1, 0, 0, 1, -v / 1000 * g.size * g.scale, 0], tm); else show(v?.text); },
        m: () => { here = a.slice(-2); path.push([here]); }, l: () => { path.at(-1)?.push(a.slice(-2)); }, h: () => { const p = path.at(-1); if (p) p.push(p[0]); }, re: () => { if (a.length >= 4) path.push(box(...a.slice(-4))); },
        c: () => { path.at(-1)?.push(a.slice(-2)); }, v: () => { path.at(-1)?.push(a.slice(-2)); }, y: () => { path.at(-1)?.push(a.slice(-2)); },
        S: () => paint(true), s: () => paint(true), f: () => paint(false, true), F: () => paint(false, true), 'f*': () => paint(false, true), B: () => paint(true), 'B*': () => paint(true), b: () => paint(true), 'b*': () => paint(true), n: () => { path = []; },
        Do: () => {
          const o = entry(given('XObject')[String(a[0]).slice(1)]); if (!o?.data) return;
          if (get(o.value.Subtype) !== '/Form') { page.pictures++; return; }
          if (deep < DEEP) draw(letters(unpack(o) || new Uint8Array()), o.value.Resources ?? resources, list(o.value.Matrix).length === 6 ? times(list(o.value.Matrix), g.ctm) : g.ctm, deep + 1);
        },
        BI: () => { const m = /[\0\t\n\f\r ]EI(?=[\0\t\n\f\r ]|$)/g; m.lastIndex = s.length ? Math.max(0, source.indexOf('ID', r.at)) : 0; r.at = m.exec(source) ? m.lastIndex : source.length; page.pictures++; },
      };
      for (let v; (v = r.next()) !== END;) { if (v === SHUT) continue; if (v?.op === undefined) { a.push(v); continue; } if (Object.hasOwn(orders, v.op)) orders[v.op](); a = []; }
    };
    const base = { 0: [1, 0, 0, -1, -x0, y1], 90: [0, 1, 1, 0, -y0, -x0], 180: [-1, 0, 0, 1, x1, -y0], 270: [0, -1, -1, 0, y1, x1] }[turned] || [1, 0, 0, -1, -x0, y1];
    const contents = get(sheet.Contents), parts = Array.isArray(contents) ? contents : [sheet.Contents];
    draw(parts.map(c => letters(unpack(entry(c)) || new Uint8Array())).join('\n'), sheet.Resources, base, 0);
    endWord();
    // A page that lies on its side is read the way its words go.
    const most = Number(Object.keys(aside).reduce((a, b) => aside[b] > aside[a] ? b : a));
    return most && !more ? pageOf(sheet, 360 - most) : page;
  };
  return sheets.map(sheet => pageOf(sheet));
}

/* ---------- rows and columns out of words that only stand somewhere ---------- */
const idLike = s => /^(?=(?:\D*\d){4})[A-Za-z\d-]{4,20}$/.test(digits(s));
const HEADS = /^(?:#|id|ids|no\.?|name|names|student|students|code|serial|sn|م|ت|الاسم|اسم|الطالب|الكود|كود|الرقم|رقم|مسلسل)[:.]?$/i, FOOTS = /\bpage\b|صفح[ةه]|printed|\bdate\b|تاريخ/i;
const part = (list, f) => list.length ? list.filter(f).length / list.length : 0;
const middle = list => [...list].sort((a, b) => a - b)[list.length >> 1];
// The words that stand on one line, from the left. What was drawn twice, to look bold, is there once.
function linesOf(page, n) {
  const lines = [];
  for (const w of [...page.words].sort((a, b) => a.y - b.y)) { const at = lines.at(-1); if (at && w.y - at.y < .4 * Math.min(w.size, at.size)) at.words.push(w); else lines.push({ page: n, y: w.y, size: w.size, words: [w] }); }
  for (const line of lines) line.words = line.words.sort((a, b) => a.x0 - b.x0).filter((w, i, all) => !all.slice(Math.max(0, i - 3), i).some(o => o.s === w.s && Math.abs(o.x0 - w.x0) < .3 * w.size));
  return lines;
}
// The lines that have someone's number in the same place as the most others have theirs: each of them is about one person, and they show where the columns are.
function peopleIn(lines) {
  let best = { n: 0 };
  for (const edge of [w => w.x0, w => w.x1, w => (w.x0 + w.x1) / 2]) {
    const places = new Map();
    for (const line of lines) for (const w of line.words) if (idLike(w.s)) { const k = Math.round(edge(w) / 3); for (const near of [k, k + 1]) { if (!places.has(near)) places.set(near, new Set()); places.get(near).add(w.s); } }
    for (const [k, all] of places) if (all.size > best.n) best = { n: all.size, has: w => idLike(w.s) && [k, k - 1].includes(Math.round(edge(w) / 3)) };
  }
  return best.n ? lines.filter(l => (l.id = l.words.find(best.has))) : [];
}
// Where one column ends and the next begins: at the lines ruled between them if there are any, and else where nobody's line has a word.
function edgesOf(people, pages) {
  const walls = [], size = middle(people.map(l => l.size)), through = x => people.filter(l => l.words.some(w => w.x0 + 1 < x && w.x1 - 1 > x)).length;
  for (const x of [...new Set(people.flatMap(l => pages[l.page].up.filter(u => u.y0 - 1 <= l.y - .3 * l.size && u.y1 + 1 >= l.y - .3 * l.size).map(u => Math.round(u.x))))].sort((a, b) => a - b)) {
    const beside = people.filter(l => pages[l.page].up.some(u => Math.abs(u.x - x) < 1.6 && u.y0 - 1 <= l.y - .3 * l.size && u.y1 + 1 >= l.y - .3 * l.size)).length;
    if (beside >= .6 * people.length && through(x) <= .1 * people.length && !(x - walls.at(-1) < 3)) walls.push(x);
  }
  if (people.filter(l => l.words.some(w => w !== l.id && walls.some(x => (x - l.id.x1 + 1) * (x - w.x0 - 1) < 0 || (x - w.x1 + 1) * (x - l.id.x0 - 1) < 0))).length > .5 * people.length) return walls;
  const all = people.flatMap(l => l.words), from = Math.min(...all.map(w => w.x0)), cells = Math.ceil((Math.max(...all.map(w => w.x1)) - from) * 2), over = new Uint16Array(Math.max(1, cells)), edges = [];
  for (const l of people) { const mine = new Set(); for (const w of l.words) for (let i = Math.floor((w.x0 - from) * 2); i < (w.x1 - from) * 2; i++) mine.add(i); for (const i of mine) over[i]++; }
  const few = Math.floor(people.length * .03), kind = list => { const numbers = list.filter(w => /\d/.test(w.s)).length; return numbers > .5 * list.length; };
  for (let i = 0, start = -1; i <= cells; i++) {
    if (i < cells && over[i] <= few) { if (start < 0) start = i; continue; }
    if (start > 0) {
      const a = from + start / 2, b = from + i / 2, before = people.map(l => l.words.filter(w => w.x1 <= a + 1).at(-1)).filter(Boolean), after = people.map(l => l.words.find(w => w.x0 >= b - 1)).filter(Boolean);
      // Between two words of one name there is room as well, so there it takes more to make a column; and where there are only a few lines, it may be by chance.
      const beside = people.filter(l => before.includes(l.id) || after.includes(l.id)).length > .5 * people.length, need = beside || kind(before) !== kind(after) ? .12 : kind(before) ? .3 : people.length < 8 ? 1 : .6;
      // Numbers that end at one place stand at the end of their column, and names that begin at one place at the start of theirs; the words over them may begin anywhere in it.
      const spread = list => Math.max(...list) - Math.min(...list), ends = spread(before.map(w => w.x1)) < 1.5 && spread(before.map(w => w.x0)) > 1.5, starts = spread(after.map(w => w.x0)) < 1.5 && spread(after.map(w => w.x1)) > 1.5, close = Math.min(1.5, (b - a) / 2);
      if (before.length && after.length && b - a >= need * size) edges.push(ends === starts ? (a + b) / 2 : ends ? a + close : b - close);
    }
    start = -1;
  }
  return edges;
}
// A name that is too long for its column goes on in lines of its own, and the number may stand beside the first of them, the last, or the middle.
// Where rows are ruled apart, what stands between two of the lines is one person's. Where they are not, the lines of one name may stand closer together than two names do.
// Where even that says nothing, a line is only broken when the next word did not fit: that tells which of the three it is, and it is the same all over the file.
// Gives each of `people` the lines that go on with theirs.
function goingOn(lines, people, pages, column) {
  const idColumn = column(people[0].id), wordy = w => /\p{L}{2}/u.test(w.s), counts = new Map();
  for (const l of lines) for (const w of l.words) if (column(w) !== idColumn && !HEADS.test(w.s)) { const [n, of] = counts.get(column(w)) || [0, 0]; counts.set(column(w), [n + wordy(w), of + 1]); }
  const texts = [...counts].filter(([, [n, of]]) => n > .6 * of && n > .5 * people.length).map(([c]) => c), inside = (l, c) => l.words.filter(w => column(w) === c);
  const turned = new Map(texts.map(c => [c, part(people.flatMap(l => inside(l, c)), w => ARABIC.test(w.s))])), strange = w => ARABIC.test(w.s) ? turned.get(column(w)) < .1 : turned.get(column(w)) > .9;   // a title in Arabic over names in English, and the other way round
  const free = lines.filter(l => !l.id && l.words.every(w => texts.includes(column(w)) && !HEADS.test(w.s) && !idLike(w.s)) && !l.words.every(strange)), width = list => list.length ? Math.max(...list.map(w => w.x1)) - Math.min(...list.map(w => w.x0)) : 0;
  const widest = new Map(texts.map(c => [c, Math.max(...[...people, ...free].map(l => width(inside(l, c))))])), more = new Map(), add = (p, l) => more.set(p, [...(more.get(p) || []), l]);
  const open = [];   // the pages without ruled rows
  for (const [n, page] of pages.entries()) {
    const mine = people.filter(l => l.page === n), own = free.filter(l => l.page === n); if (!mine.length || !own.length) continue;
    const at = middle(mine.flatMap(l => l.words.filter(w => w !== l.id).map(w => (w.x0 + w.x1) / 2)).concat(own.map(l => l.words[0].x0))), ruled = page.flat.filter(f => f.x0 <= at && f.x1 >= at).map(f => f.y), band = l => ruled.filter(y => y < l.y - .3 * l.size).length, where = new Map(mine.map(l => [band(l), l]));
    if (where.size > .9 * mine.length && new Set(ruled.map(Math.round)).size >= .8 * mine.length) { for (const l of own) if (where.has(band(l))) add(where.get(band(l)), l); } else open.push([mine, own]);
  }
  // What is left of the last name of a page stands at the top of the next one, under what every page begins with.
  const carried = () => {
    const taken = new Set([...more.values()].flat()), text = l => l.words.map(w => w.s).join(' '), before = new Set();
    for (let n = 0; n < pages.length; n++) {
      const here = lines.filter(l => l.page === n), last = people.filter(l => l.page === n - 1).at(-1);
      for (const l of last ? here : []) if (free.includes(l) && !taken.has(l)) add(last, l); else if (l.id || !before.has(text(l))) break;
      for (const l of here) before.add(text(l));
    }
    return more;
  };
  if (!open.length) return carried();
  const named = open.map(([mine, own]) => [...mine.filter(l => texts.some(c => inside(l, c).length)), ...own].sort((a, b) => a.y - b.y)), gaps = named.flatMap(list => list.slice(1).map((l, i) => l.y - list[i].y)).sort((a, b) => a - b), least = gaps[Math.floor(gaps.length * .1)], tight = (a, b) => b.y - a.y <= least + .055 * b.size;
  const blocks = named.map(list => list.reduce((all, l, i) => { if (i && tight(list[i - 1], l)) all.at(-1).push(l); else all.push([l]); return all; }, [])), owners = new Map();
  let clear = true;
  open.forEach(([mine], k) => { for (const p of mine) { const away = b => Math.max(b[0].y - p.y, p.y - b.at(-1).y, 0), b = blocks[k].reduce((x, y) => away(y) < away(x) ? y : x); if (away(b) > .9 * p.size || owners.has(b)) clear = false; else owners.set(b, p); } });
  if (clear) { for (const [b, p] of owners) for (const l of b) if (l !== p) add(p, l); return carried(); }
  const tries = ['first', 'middle', 'last'].map(way => {
    const given = new Map(); let wrong = 0, far = 0;
    for (const [mine, own] of open) {
      for (const l of own) {
        const up = mine.filter(p => p.y < l.y).at(-1), down = mine.find(p => p.y > l.y), to = way === 'first' ? up : way === 'last' ? down : !up || !down ? up || down : l.y - up.y <= down.y - l.y ? up : down;
        if (to && Math.abs(to.y - l.y) < 6 * l.size) given.set(to, [...(given.get(to) || []), l]);
      }
      for (const p of mine) {
        // They follow one another closely, from the line of the number on.
        const all = [p, ...(given.get(p) || [])].sort((a, b) => a.y - b.y), i = all.indexOf(p), next = (a, b) => b.y - a.y < 1.75 * Math.max(a.size, b.size);
        let from = i, to = i; while (from > 0 && next(all[from - 1], all[from])) from--; while (to < all.length - 1 && next(all[to], all[to + 1])) to++;
        const kept = all.slice(from, to + 1); given.set(p, kept.filter(l => l !== p));
        for (const c of texts) { const parts = kept.map(l => inside(l, c)).filter(x => x.length); for (let k = 1; k < parts.length; k++) { const turned = ARABIC.test(parts[k][0].s), word = turned ? parts[k].at(-1) : parts[k][0]; if (width(parts[k - 1]) + .2 * p.size + word.x1 - word.x0 < widest.get(c)) wrong++; } }
        far += kept.reduce((n, l) => n + Math.abs(l.y - p.y), 0);
      }
    }
    return { given, wrong, left: open.reduce((n, [, own]) => n + own.length, 0) - [...given.values()].flat().length, far };
  });
  const best = tries.reduce((a, b) => b.wrong + b.left < a.wrong + a.left || (b.wrong + b.left === a.wrong + a.left && b.far < a.far) ? b : a);
  for (const [p, list] of best.given) for (const l of list) add(p, l);
  return carried();
}
// One table of all its pages.
export function pdfTable(bytes) {
  const pages = readPdf(bytes), lines = pages.flatMap(linesOf);
  if (!lines.length) no(pages.some(p => p.pictures) ? 'file_scan' : 'file_empty');
  const people = peopleIn(lines), edges = people.length ? edgesOf(people, pages) : [], column = w => edges.filter(x => x < (w.x0 + w.x1) / 2).length, more = people.length ? goingOn(lines, people, pages, column) : new Map(), joined = new Set([...more.values()].flat());
  // A line that runs on over the columns with no more room there than between any two words, as a title does, belongs to none of them.
  const runs = l => { let over = 0; for (let i = 1; i < l.words.length; i++) if (column(l.words[i]) !== column(l.words[i - 1])) { over++; if (l.words[i].x0 - l.words[i - 1].x1 > .45 * l.size) return false; } return over > 0; };
  const cellsOf = (group, whole) => {
    const cells = Array.from({ length: whole ? 1 : edges.length + 1 }, () => []);
    for (const l of group) { const own = cells.map(() => []); for (const w of l.words) own[whole ? 0 : column(w)].push(w); own.forEach((list, c) => cells[c].push(...(list.filter(w => ARABIC.test(w.s)).length > list.length / 2 ? list.reverse() : list))); }
    return cells.map(list => list.map(w => w.s).join(' '));
  };
  const rows = [], said = new Set();
  for (const l of lines) {
    if (joined.has(l)) continue;
    const text = l.words.map(w => w.s).join(' '), key = text.replace(/\d+/g, '');
    if (!l.id) { if (FOOTS.test(text) || (key.length > 3 && said.has(key))) continue; said.add(key); }   // what stands on every page is said once
    rows.push({ n: rows.length + 1, cells: cellsOf([l, ...(more.get(l) || [])].sort((a, b) => a.page - b.page || a.y - b.y), !l.id && !more.has(l) && runs(l)) });
  }
  return [{ name: '', rows, merges: [], hidden: 0, active: true, pdf: true }];
}
