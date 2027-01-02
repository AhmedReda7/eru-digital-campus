import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { STYLES, marksPdf, codesPdf, cardsOn, picturesPdf } from '../public/pdf.js';

const qrcode = createRequire(import.meta.url)('qrcode-generator');
const dotsOf = text => { const q = qrcode(0, 'M'); q.addData(text); q.make(); const n = q.getModuleCount(); return Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => q.isDark(y, x))); };

const people = n => Array.from({ length: n }, (_, i) => ({ id: String(900001 + i), name: `Trial Student ${i + 1}`, marks: [i % 11] }));
const make = more => marksPdf({
  university: 'Egyptian Russian University', course: 'Data Structures', code: 'CS201', title: 'Quiz 1', date: '1 January 2027', columns: [{ title: 'Quiz 1', note: '/ 10' }], rows: people(3),
  details: [['Faculty', 'Faculty of Artificial Intelligence'], ['Department', 'Data Science'], ['Teaching assistants', ['Eng. Mona Ali', 'Eng. Omar Samy']], ['Students', '3']], ...more,
});
// What is written on the pages, in the order it was written.
const words = file => [...Buffer.from(file).toString('latin1').matchAll(/\((.*?)\) Tj/g)].map(m => m[1].replace(/\\240/g, ' ').replace(/\\([\\()])/g, '$1'));
const pages = file => Number(Buffer.from(file).toString('latin1').match(/\/Count (\d+)/)[1]);

test('the PDF names the course, everything known about it, and what the marks are', () => {
  const text = words(make());
  for (const w of ['Egyptian Russian University', 'Data Structures', 'CS201', 'Quiz 1', '1 January 2027', 'Faculty', 'Faculty of Artificial Intelligence', 'Department', 'Data Science', 'Teaching assistants', 'Eng. Mona Ali, Eng. Omar Samy', 'Students', '3', '/ 10']) assert.ok(text.includes(w), w);
  // A course that was not described yet leaves no empty labels behind.
  const plain = words(make({ code: '', details: [['Faculty', ''], ['Department', ''], ['Students', '3']] }));
  assert.ok(!plain.includes('Department') && !plain.includes('Faculty') && plain.includes('Students'));
});

test('the names of many assistants go over several lines, and no name is split', () => {
  const staff = ['Eng. Mona Ali', 'Eng. Omar Samy', 'Dr. Laila Hassan', 'Eng. Karim Wael', 'Eng. Sara Mahmoud', 'Eng. Nour Tarek'], text = words(make({ details: [['Teaching assistants', staff]] })).join('|');
  for (const name of staff) assert.ok(text.includes(name), name);
});

test('a mark, a missing mark, and a list by ID alone', () => {
  const rows = [{ id: '900001', name: 'Trial Student', marks: [0] }, { id: '900002', name: 'Trial Second', marks: [null] }];
  const text = words(make({ rows })), ids = words(make({ rows, names: false }));
  assert.ok(text.includes('0') && text.includes('-') && text.includes('Trial Student') && text.includes('Name'));
  assert.ok(ids.includes('900002') && !ids.includes('Name') && !ids.some(w => w.startsWith('Trial')));
});

test('a long list goes on over pages, each with its headings, and nobody is lost', () => {
  const file = make({ rows: people(200) }), text = words(file);
  assert.ok(pages(file) > 4);
  assert.equal(text.filter(w => w === 'ID').length, pages(file));
  assert.ok(text.includes(`Page ${pages(file)} of ${pages(file)}`));
  for (const p of people(200)) assert.equal(text.filter(w => w === p.id).length, 1, p.id);
});

test('many columns turn the page on its side', () => {
  const columns = Array.from({ length: 9 }, (_, i) => ({ title: `Quiz ${i + 1}`, note: '/ 10' })), rows = people(3).map(p => ({ ...p, marks: columns.map(() => 7) }));
  assert.match(Buffer.from(make({ columns, rows })).toString('latin1'), /MediaBox \[0 0 841\.89 595\.28\]/);
  assert.match(Buffer.from(make()).toString('latin1'), /MediaBox \[0 0 595\.28 841\.89\]/);
});

test('the file says where each of its parts starts, to the byte', () => {
  const file = Buffer.from(make({ course: 'Data (Structures) \\ 1', rows: people(60) })).toString('latin1');
  const table = Number(file.match(/startxref\n(\d+)/)[1]);
  assert.ok(file.startsWith('xref', table));
  const starts = [...file.slice(table).matchAll(/^(\d{10}) 00000 n /gm)].map(m => Number(m[1]));
  starts.forEach((at, i) => assert.ok(file.startsWith(`${i + 1} 0 obj`, at), `part ${i + 1}`));
  for (const m of file.matchAll(/\/Length (\d+) >>\nstream\n/g)) assert.ok(file.startsWith('\nendstream', m.index + m[0].length + Number(m[1])));
  assert.ok(words(Buffer.from(file, 'latin1')).includes('Data (Structures) \\ 1'));
});

test('the sheet of codes has a card for every student, and each code is drawn dot by dot', () => {
  const list = people(30).map(p => ({ ...p, token: `ERU.${p.id}.0123456789abcdef.CS201` })).map(p => ({ ...p, dots: dotsOf(p.token) }));
  const file = codesPdf({ university: 'Egyptian Russian University', course: 'Data Structures', code: 'CS201', date: '1 January 2027', list, per: 12 }), text = words(file), body = Buffer.from(file).toString('latin1');
  assert.equal(pages(file), 3);   // twelve to a page
  for (const p of list) assert.deepEqual([p.id, p.name].map(w => text.filter(x => x === w).length), [1, 1], p.id);
  assert.equal(text.filter(w => w === 'CS201 - Data Structures').length, 30);
  assert.ok(text.includes('Page 3 of 3') && text.includes('QR codes for attendance'));
  // The dark stretches of every code, put back into rows, are the code it was made of.
  const drawn = [...body.matchAll(/q 0 g [\d.]+ 0 0 [\d.]+ [\d.]+ [\d.]+ cm\n([^f]*)\nf Q/g)].map(m => m[1].split('\n').map(r => r.split(' ').map(Number)));
  assert.equal(drawn.length, 30);
  drawn.forEach((rects, i) => {
    const n = list[i].dots.length, grid = Array.from({ length: n }, () => Array(n).fill(false));
    for (const [x, y, w] of rects) for (let k = 0; k < w; k++) grid[n - 1 - y][x + k] = true;
    assert.deepEqual(grid, list[i].dots, list[i].id);
  });
  // From one to a page, which is what it is unless something else is asked for, to twelve: everybody once, nothing off the page or over something else, and never larger than with fewer.
  const make = per => codesPdf({ university: 'Egyptian Russian University', course: 'Data Structures', code: 'CS201', date: '1 January 2027', list, per }), sides = [];
  assert.deepEqual(make(1), make(undefined));
  for (let per = 1; per <= 12; per++) {
    const made = make(per), said = words(made), raw = Buffer.from(made).toString('latin1'), { side, under, drop, tall, wide, across, down } = cardsOn(per, 541.28, 727.89);
    sound(made); assert.equal(pages(made), Math.ceil(30 / per));
    for (const p of list) assert.deepEqual([p.id, p.name].map(w => said.filter(x => x === w).length), [1, 1], `${per}: ${p.id}`);
    const at = [...raw.matchAll(/q 0 g ([\d.]+) 0 0 [\d.]+ ([\d.]+) ([\d.]+) cm/g)].map(m => m.slice(1).map(Number));
    assert.equal(at.length, 30); assert.ok(at.every(([each, x, y]) => Math.abs(each * list[0].dots.length - side) < 1 && x > 27 && x + side < 568 && y > 40 + under - 5), String(per));
    assert.ok(across * down >= per && drop + side + under <= tall + 1 && side * 1.2 <= wide + 1 && drop >= side * .1, `${per}: room`);
    assert.equal(raw.includes('[4 3] 0 d'), per > 1);   // lines to cut along, where there is something to cut
    sides.push(side);
  }
  assert.deepEqual(sides, [...sides].sort((a, b) => b - a)); assert.ok(sides[0] === 430 && sides[11] > 100, sides.map(Math.round).join());
  // A long name takes two lines, and a course without a code leaves nothing behind.
  const long = 'Mohamed Abdelrahman Mahmoud Ibrahim Hassan', plain = words(codesPdf({ university: 'U', course: 'Networks', date: '', list: [{ id: '900001', name: long, dots: dotsOf('x') }] }));
  assert.ok(plain.includes('900001') && plain.join(' ').includes(long) && !plain.some(w => w.startsWith(' - ')));
});

// Where each part of a file starts and how long its streams are, as the file says and as they are.
function sound(bytes) {
  const file = Buffer.from(bytes).toString('latin1'), table = Number(file.match(/startxref\n(\d+)/)[1]);
  assert.ok(file.startsWith('xref', table));
  [...file.slice(table).matchAll(/^(\d{10}) 00000 n /gm)].forEach((m, i) => assert.ok(file.startsWith(`${i + 1} 0 obj`, Number(m[1])), `part ${i + 1}`));
  for (const m of file.matchAll(/\/Length (\d+) >>\nstream\n/g)) assert.ok(file.startsWith('\nendstream', m.index + m[0].length + Number(m[1])));
  return file;
}

test('a PDF of pictures keeps every byte of them, and its title in any language', () => {
  const jpeg = Uint8Array.from([0xff, 0xd8, ...Array.from({ length: 300 }, (_, i) => i % 256), 0xff, 0xd9]), page = { jpeg, across: 1785, down: 2526, width: 595, height: 842 };
  const file = sound(picturesPdf({ title: 'جدول المادة - DS', creator: 'Egyptian Russian University', lang: 'ar', pages: [page, { ...page, across: 2526, down: 1785, width: 842, height: 595 }] }));
  assert.ok(file.startsWith('%PDF-1.4') && file.endsWith('%%EOF\n'));
  assert.match(file, /\/Count 2 /); assert.match(file, /\/Lang \(ar\)/);
  assert.deepEqual([...file.matchAll(/MediaBox \[0 0 (\d+) (\d+)\]/g)].map(m => [m[1], m[2]]), [['595', '842'], ['842', '595']]);
  assert.equal(file.split(Buffer.from(jpeg).toString('latin1')).length, 3);   // both pictures, untouched
  assert.match(file, /q 595 0 0 842 0 0 cm \/Im Do Q/);
  const title = file.match(/\/Title <FEFF([0-9A-F]+)>/)[1];
  assert.equal(title.match(/.{4}/g).map(x => String.fromCharCode(parseInt(x, 16))).join(''), 'جدول المادة - DS');
  // Each page shows its own picture.
  for (const [, pic] of file.matchAll(/\/XObject << \/Im (\d+) 0 R/g)) assert.match(file, new RegExp(`\\n${pic} 0 obj\\n<< /Type /XObject /Subtype /Image`));
});

test('both styles say the same, and the one in black and white has no colour at all', () => {
  const given = { rows: people(70), columns: [{ title: 'Quiz 1', note: '/ 10' }] }, drawn = Object.keys(STYLES).map(style => make({ ...given, style }));
  assert.deepEqual(Object.keys(STYLES), ['color', 'mono']);
  for (const file of drawn) assert.deepEqual([words(file), pages(file)], [words(drawn[0]), pages(drawn[0])]);
  const colours = file => [...new Set([...Buffer.from(file).toString('latin1').matchAll(/([\d.]+) ([\d.]+) ([\d.]+) rg/g)].map(m => m.slice(1, 4).join(' ')))], grey = c => new Set(c.split(' ')).size === 1;
  assert.ok(colours(drawn[1]).every(grey) && !colours(drawn[0]).every(grey));
  assert.deepEqual(words(make({ style: 'none such' })), words(make()));
});
