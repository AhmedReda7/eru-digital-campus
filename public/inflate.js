// Unpacks what is packed the way ZIP files and PDFs are (RFC 1951). Every file that somebody picks is read by the site itself, on their own device.
export const no = code => { throw Object.assign(new Error(code), { code }); };
export const UNPACKED = 120e6;   // bytes of one part of a file once it is unpacked
export const u16 = (b, at) => b[at] | b[at + 1] << 8, u32 = (b, at) => (u16(b, at) | u16(b, at + 2) << 16) >>> 0;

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
// `lax`: what is cut short, or spoiled at its end, is still good up to there.
export function inflate(src, size = 0, lax = false) {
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
  // One block of it, which says whether it is the last.
  const block = () => {
    const last = take(1), kind = take(2);
    if (kind === 3) no('file_broken');
    if (!kind) {   // as it is, from the next whole byte
      pos -= have >> 3; bits = have = 0;
      const n = u16(src, pos); pos += 4; room(n);
      out.set(src.subarray(pos, pos + n), at); at += n; pos += n;
      return last;
    }
    const [words, far] = kind === 1 ? FIXED : own();
    for (let s; (s = symbol(words)) !== 256;) {
      if (s < 256) { room(1); out[at++] = s; continue; }
      const [n0, more] = LENGTHS[s - 257] || no('file_broken'), n = n0 + take(more), [d0, extra] = FAR[symbol(far)] || no('file_broken'), back = d0 + take(extra);
      if (back > at) no('file_broken');
      room(n);
      for (let i = 0; i < n; i++, at++) out[at] = out[at - back];
    }
    return last;
  };
  try { while (!block()); } catch (e) { if (!lax || e.code === 'file_big') throw e; }
  return out.subarray(0, at);
}
