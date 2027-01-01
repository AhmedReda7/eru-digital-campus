// Writes a list of marks as a PDF: one table on A4 pages in Helvetica, which every reader has. No library.
// Everything in it is English, like the course sheet, because names are (see core.js).
const NARROW = 595.28, TALL = 841.89, MARGIN = 40, LINE = 21;
const INK = '0 0 0', GREY = '.41 .41 .43', RULE = '.88 .88 .89', RED = '.851 .059 .118';

// How wide the letters from the space to ~ are, in thousandths of their size.
const WIDTHS = {
  F1: '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584',
  F2: '278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584',
};
for (const font of Object.keys(WIDTHS)) WIDTHS[font] = WIDTHS[font].split(' ').map(Number);

const bare = c => c.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
// Letters the font does not have lose their marks: ş becomes s. The rest of western Europe stays as written.
const known = text => [...String(text).normalize('NFC')].map(c => c <= '~' || (c >= '\u00a1' && c <= '\u00ff') ? c : c === '\u2013' || c === '\u2014' ? '-' : /^[ -~]$/.test(bare(c)) ? bare(c) : '?').join('');
const widthOf = (text, font, size) => [...text].reduce((w, c) => w + (WIDTHS[font][(c <= '~' ? c : bare(c)).charCodeAt(0) - 32] ?? 556), 0) * size / 1000;
const fits = (text, font, size, room) => {
  if (widthOf(text, font, size) <= room) return text;
  let short = text;
  while (short && widthOf(short + '...', font, size) > room) short = short.slice(0, -1);
  return short.trimEnd() + '...';
};
// A heading over as many lines as its words need, three at most.
function lines(text, font, size, room) {
  const out = [];
  for (const word of text.split(' ')) {
    const joined = out.length ? `${out.at(-1)} ${word}` : word;
    if (out.length && widthOf(joined, font, size) <= room) out[out.length - 1] = joined; else out.push(word);
  }
  return [...out.slice(0, 2), ...(out.length > 2 ? [out.slice(2).join(' ')] : [])].map(l => fits(l, font, size, room));
}
const inside = text => text.replace(/[\\()]/g, '\\$&').replace(/[\u0080-\u00ff]/g, c => `\\${c.charCodeAt(0).toString(8)}`);
const n = v => String(Math.round(v * 100) / 100);

// university, faculty, course: what stands above the table. title: what the marks are. columns: [{ title, note }]. rows: [{ id, name, marks }], a mark that is missing being null.
// Without names the table goes by ID alone.
export function marksPdf({ university, faculty, course, title, date, names = true, columns, rows }) {
  const fixed = 34 + 92 + (names ? 150 : 0), wide = fixed + columns.length * 58 > NARROW - 2 * MARGIN;
  const [W, H] = wide ? [TALL, NARROW] : [NARROW, TALL], left = MARGIN, right = W - MARGIN;
  const each = Math.min(names ? 86 : 110, (right - left - fixed) / columns.length), markAt = i => right - each * (columns.length - i) + each / 2;
  const idAt = left + 34, nameAt = idAt + 92, nameRoom = right - each * columns.length - nameAt - 10;
  const small = each < 56 ? 8 : 9.5, heads = columns.map(c => [...lines(known(c.title), 'F2', small, each - 5), ...(c.note ? [known(c.note)] : [])]), headHeight = 14 + 12 * Math.max(1, ...heads.map(x => x.length));

  const pages = [];
  let out, y;
  const put = (text, x, at, { font = 'F1', size = 10.5, color = INK, align = 'left' } = {}) => {
    const w = widthOf(text, font, size), from = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
    out.push(`BT ${color} rg /${font} ${n(size)} Tf ${n(from)} ${n(at)} Td (${inside(text)}) Tj ET`);
  };
  const block = (x, at, w, height, color) => out.push(`${color} rg ${n(x)} ${n(at)} ${n(w)} ${n(height)} re f`);
  const open = () => {
    out = []; pages.push(out); y = H - MARGIN;
    const room = right - left - 150;
    if (pages.length === 1) {
      put(fits(known(university), 'F2', 17, room), left, y - 14, { font: 'F2', size: 17, color: RED });
      if (faculty) put(fits(known(faculty), 'F1', 10.5, room), left, y - 31, { color: GREY });
      put(date, right, y - 12, { align: 'right', color: GREY });
      put(`${rows.length} student${rows.length === 1 ? '' : 's'}`, right, y - 27, { align: 'right', color: GREY });
      y -= faculty ? 62 : 48;
      put(fits(known(course), 'F2', 14, right - left), left, y, { font: 'F2', size: 14 });
      put(fits(known(title), 'F1', 11, right - left), left, y - 17, { size: 11, color: GREY });
      y -= 32;
    } else {
      put(fits(known(`${course} - ${title}`), 'F2', 10.5, right - left), left, y - 8, { font: 'F2' });
      y -= 20;
    }
    // The column headings, on every page.
    block(left, y - headHeight, right - left, headHeight, INK);
    const middle = y - headHeight / 2, white = { font: 'F2', size: 9.5, color: '1 1 1' };
    put('ID', idAt, middle - 3.4, white);
    if (names) put('Name', nameAt, middle - 3.4, white);
    heads.forEach((words, i) => words.forEach((word, k) => put(word, markAt(i), middle + 6 * (words.length - 1) - 12 * k - 3.4, { ...white, size: small, align: 'center' })));
    y -= headHeight;
  };

  open();
  rows.forEach((row, i) => {
    if (y - LINE < MARGIN + 18) open();
    const base = y - 14.4;
    put(String(i + 1), left + 22, base, { size: 9, color: GREY, align: 'right' });
    put(fits(known(row.id), 'F2', 10.5, 86), idAt, base, { font: 'F2' });
    if (names) put(fits(known(row.name), 'F1', 10.5, nameRoom), nameAt, base);
    row.marks.forEach((mark, k) => put(mark === null ? '-' : String(mark), markAt(k), base, { font: mark === null ? 'F1' : 'F2', color: mark === null ? GREY : INK, align: 'center' }));
    y -= LINE;
    block(left, y, right - left, .6, RULE);
  });
  pages.forEach((page, i) => { out = page; put(`Page ${i + 1} of ${pages.length}`, W / 2, MARGIN - 14, { size: 9, color: GREY, align: 'center' }); });

  const objects = ['<< /Type /Catalog /Pages 2 0 R /Lang (en) /ViewerPreferences << /DisplayDocTitle true >> >>',
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${6 + 2 * i} 0 R`).join(' ')}] >>`,
    ...['Helvetica', 'Helvetica-Bold'].map(name => `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`),
    `<< /Title (${inside(known(`${course} - ${title}`))}) /Creator (${inside(known(university))}) >>`,
    ...pages.flatMap((page, i) => {
      const stream = page.join('\n');
      return [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(W)} ${n(H)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${7 + 2 * i} 0 R >>`, `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`];
    })];
  // The table of where each object starts counts bytes, and every character written here is one byte.
  let file = '%PDF-1.4\n';
  const starts = objects.map((body, i) => { const at = file.length; file += `${i + 1} 0 obj\n${body}\nendobj\n`; return at; }), table = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${starts.map(at => `${String(at).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${table}\n%%EOF\n`;
  return new TextEncoder().encode(file);
}
