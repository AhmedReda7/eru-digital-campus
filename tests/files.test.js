// Reading names and marks out of files: Excel, new and old, Word, and what calls itself one of them. Every name here is made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { readTables as read } from '../public/tables.js';
import { pdfTable } from '../public/readpdf.js';
import { inflate } from '../public/inflate.js';
import { understand, together, matcher, itemName } from '../public/roster.js';
import { gradeBook, marksBook } from '../public/workbook.js';
import { xlsx, zip } from '../public/xlsx.js';
import { OPEN_WEEKS } from '../public/core.js';

const sample = name => new Uint8Array(readFileSync(new URL(`files/${name}`, import.meta.url)));
const readTables = bytes => read(bytes, pdfTable);
const text = s => new TextEncoder().encode(s);
const says = bytes => { try { readTables(bytes); return 'read'; } catch (e) { return e.code; } };
const cells = tab => tab.rows.map(r => r.cells);
// A table as readTables gives it, from rows of values.
const tab = (rows, merges = []) => ({ name: '', merges, hidden: 0, rows: rows.map((r, i) => ({ n: i + 1, cells: r.map(v => v === null ? '' : String(v)) })).filter(r => r.cells.some(Boolean)) });
const NAMES = ['Trial Ahmed Hassan', 'Trial Mariam Adel', 'Trial Omar Nabil', 'Trial Sara Amr', 'Trial Youssef Hany', 'Trial Nour El Din Fathy', 'Trial Hana Sherif'], ARABIC = ['أحمد تجربة حسن', 'مريم تجربة عادل', 'عمر تجربة نبيل', 'سارة تجربة عمرو', 'يوسف تجربة هانى', 'نور الدين تجربة', 'هنا تجربة شريف'];
const ID = i => 241000 + i * 7;
const marksOf = (found, name) => found.columns.find(x => x.name === name);

test('what was packed is unpacked as it was, however it was packed', () => {
  const dull = Buffer.alloc(70_000, 'ab'), noise = Buffer.from(Array.from({ length: 40_000 }, (_, i) => (i * 7919 + (i >> 3) * 31) & 255)), words = Buffer.from(NAMES.join(' ').repeat(200));
  for (const given of [Buffer.alloc(0), Buffer.from('x'), dull, noise, words]) for (const how of [{ level: 0 }, { level: 1 }, { level: 9 }, { strategy: 4 }]) assert.deepEqual(Buffer.from(inflate(new Uint8Array(deflateRawSync(given, how)), given.length)), given, JSON.stringify(how));
  assert.throws(() => inflate(new Uint8Array(deflateRawSync(words)).subarray(0, 60)), e => e.code === 'file_broken');
});

test('an Excel file reads the same whether it is a new one or an old one', () => {
  const [now, old] = [sample('marks.xlsx'), sample('marks.xls')].map(readTables);
  assert.deepEqual(old, now);
  assert.deepEqual(now.map(t => [t.name, t.active, t.hidden]), [['Batch 3', true, 1], ['Notes', false, 0]]);   // a sheet that is hidden is not read, and a row that is hidden is only counted
  assert.deepEqual(cells(now[0]).slice(2, 5), [['ID', 'Name', '1', '2', 'Status'], ['0012345', 'Trial Ahmed Mahmoud', '4', '', 'low'], ['0012346', 'Trial Nour El Din Hassan', '5', '8.3', 'low']]);   // the zeros in front as they are shown, and the words that came out of a formula
  const found = understand(now[0]);
  assert.deepEqual([found.list.length, found.hidden, found.list[0]], [5, 1, { id: '0012345', name: 'Trial Ahmed Mahmoud' }]);
  assert.deepEqual(found.columns.map(x => [x.name, x.pick, x.marks.length]), [['Quiz 1', true, 5], ['Quiz 2', true, 2]]);   // "Quizzes" lies over two columns, and the numbers under it say which
});

test('a Word file gives its tables, and the lines that were typed outside them', () => {
  const p = s => `<w:p><w:r><w:t xml:space="preserve">${s}</w:t></w:r></w:p>`, row = (...list) => `<w:tr>${list.map(v => `<w:tc>${p(v)}</w:tc>`).join('')}</w:tr>`;
  const body = `${p('List of students')}<w:tbl>${row('ID', 'Name')}${NAMES.slice(0, 3).map((n, i) => row(ID(i), n)).join('')}</w:tbl><w:p><w:r><w:t>241900</w:t><w:tab/><w:t>Trial Last &amp; One</w:t></w:r></w:p>`;
  const found = readTables(zip([['_rels/.rels', '<Relationships><Relationship Id="r1" Type="http://x/officeDocument" Target="word/document.xml"/></Relationships>'], ['word/document.xml', `<?xml version="1.0"?><w:document xmlns:w="w"><w:body>${body}</w:body></w:document>`]]));
  assert.deepEqual(found.map(t => [t.name, t.word, t.rows.length]), [['Table 1', true, 4], ['Text', true, 2]]);
  const all = together(found.map(t => understand(t)));
  assert.deepEqual(all.list.map(x => x.id), ['241000', '241007', '241014', '241900']);
  assert.equal(all.list.at(-1).name, 'Trial Last & One');
});

test('plain text and pages that call themselves Excel files are read too', () => {
  const rows = [['ID', 'Name', 'Quiz 1'], ['241000', 'Trial, Ahmed "A" Hassan', '7.5'], ['241007', 'Trial Mariam Adel', '9']], quoted = (v, by) => v.includes(by) || v.includes('"') ? `"${v.replace(/"/g, '""')}"` : v;
  for (const by of [',', ';', '\t']) assert.deepEqual(cells(readTables(text('\ufeff' + rows.map(r => r.map(v => quoted(v, by)).join(by)).join('\r\n')))[0]), rows, by);
  const wide = new Uint8Array(Buffer.concat([Buffer.from([255, 254]), Buffer.from(rows.map(r => r.join('\t')).join('\n'), 'utf16le')]));
  assert.deepEqual(cells(readTables(wide)[0])[2], rows[2]);
  // The Arabic of an older Windows: «الاسم».
  assert.deepEqual(cells(readTables(new Uint8Array([0x49, 0x44, 0x2c, 0xc7, 0xe1, 0xc7, 0xd3, 0xe3, 10, 0x32, 0x34, 0x31, 0x2c, 0x78]))[0]), [['ID', 'الاسم'], ['241', 'x']]);
  const page = `<html><body><table><tr><th>ID<th>Name</tr>${rows.slice(1).map(r => `<tr><td class=x>${r[0]}</td><td>${r[1].replace(/"/g, '&quot;')}</td></tr>`).join('')}</table></body></html>`;
  assert.deepEqual(cells(readTables(text(page))[0]), [['ID', 'Name'], ...rows.slice(1).map(r => r.slice(0, 2))]);
  const sheet = `<?xml version="1.0"?><Workbook xmlns:ss="s"><Worksheet ss:Name="Batch 3"><Table>${rows.map(r => `<Row>${r.map((v, i) => `<Cell ss:Index="${i + 1}"><Data>${v.replace(/"/g, '&quot;')}</Data></Cell>`).join('')}</Row>`).join('')}</Table></Worksheet></Workbook>`;
  assert.deepEqual(readTables(text(sheet)).map(t => [t.name, cells(t)]), [['Batch 3', rows]]);
});

test('a file that cannot be read says why', () => {
  const book = sample('marks.xlsx');
  assert.deepEqual([new Uint8Array(0), text('  \n '), text('%PDF-1.7 x'), new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]), sample('locked.xlsx'), book.subarray(0, 5000), zip([['mimetype', 'x']]), new Uint8Array(21e6)].map(says),
    ['file_empty', 'file_empty', 'file_broken', 'file_kind', 'file_locked', 'file_broken', 'file_kind', 'file_big']);
});

test('a list is understood however it is laid out', () => {
  // The ID at the end, both names, and numbers that are no IDs: a phone, a national number, the number of the line.
  const both = understand(tab([['كشف أسماء الطلاب'], [], ['م', 'اسم الطالب', 'Name', 'القسم', 'رقم الموبايل', 'الرقم القومى', 'الإيميل', 'الكود'], ...NAMES.map((n, i) => [i + 1, ARABIC[i], n, 'ذكاء اصطناعى', `0101234567${i}`, `3040101210012${i}`, `s${i}@x.test`, ID(i)])]));
  assert.deepEqual([both.list.length, both.list[1], both.foreign.length, both.columns.filter(x => x.pick).length], [7, { id: '241007', name: NAMES[1] }, 0, 0]);
  // The site takes names in English. Whoever has none is not added, and is named; their ID is still good for marks.
  const arabic = understand(tab([['م', 'الرقم الجامعى', 'الاسم', 'ميدتيرم'], ...ARABIC.map((n, i) => [i + 1, ID(i), n, 12 + i])]));
  assert.deepEqual([arabic.list, arabic.foreign, arabic.ids.length, marksOf(arabic, 'Midterm').marks[0]], [[], ARABIC, 7, ['241000', 12]]);
  assert.deepEqual(understand(tab([['Student ID', 'First Name', 'Middle Name', 'Last Name'], ...NAMES.slice(0, 5).map((n, i) => [ID(i), ...n.split(' ')])])).list[0], { id: '241000', name: NAMES[0] });
  assert.deepEqual(understand(tab(NAMES.map((n, i) => [`${ID(i)} - ${n}`]))).list.at(-1), { id: '241042', name: NAMES.at(-1) });
  // Headings that come again on every page, a sum under each page, a name without an ID and an ID without a name.
  const pages = understand(tab([['ID', 'Name', 'Quiz 1'], ...NAMES.slice(0, 3).map((n, i) => [ID(i), n, 5]), ['', 'Page Total', 15], ['ID', 'Name', 'Quiz 1'], ...NAMES.slice(3).map((n, i) => [ID(i + 3), n, 6]), ['', 'Trial Without Number', 3], [ID(9), '', 4]]));
  assert.deepEqual([pages.list.length, pages.lost, pages.nameless, pages.ids.length], [7, 1, 1, 8]);
  // The course's own list settles where the IDs are, when nothing else does.
  assert.deepEqual(understand(tab([['a', 'b'], ...NAMES.map((n, i) => [1000 + i, 100 + i])]), { known: NAMES.map((n, i) => String(100 + i)) }).ids[0], '100');
});

test('a title over a list is no heading of a column', () => {
  // The department, the course or the section, alone on its line, over both columns or over the whole list: it says nothing of the column that it stands over.
  for (const title of ['Section 3 - CS307', 'Course: CS307 Computer Graphics', 'Students of the course', 'Level 3', 'Group A', 'قسم علوم البيانات', 'كشف أسماء طلبة المادة', 'Attendance sheet week 3 section 2']) {
    const rows = NAMES.map((n, i) => [ID(i), n]), lists = [tab([[title], ...rows]), tab([['', title], ...rows]), tab([[title], ...rows], [[1, 0, 1, 1]]), tab([[title], ...rows.map(r => [r.join(' ')])])];
    for (const t of lists) assert.deepEqual(understand(t).list, NAMES.map((name, i) => ({ id: String(ID(i)), name })), title);
  }
  // Where it is a heading, it still is: nobody is called by the department, and a seat number is no ID.
  const found = understand(tab([['Seat No', 'Department', 'Student', 'Code'], ...NAMES.map((n, i) => [1001 + i, 'Data Science Department', n, ID(i)])]));
  assert.deepEqual([found.list[0], found.list.length], [{ id: '241000', name: NAMES[0] }, 7]);
});

test('a PDF gives its list, whatever made it', () => {
  // A sheet of Calc over two pages with names that go on in a second line, lines typed in Writer under a title, and a page printed by a browser with the names before the IDs.
  const lists = JSON.parse(readFileSync(new URL('files/pdf-lists.json', import.meta.url)));
  for (const [file, people] of Object.entries(lists)) {
    const [table, ...rest] = readTables(sample(file)), found = understand(table);
    assert.deepEqual([rest.length, table.pdf, found.list.map(p => [p.id, p.name]), found.foreign, found.nameless, found.lost], [0, true, people, [], 0, 0], file);
  }
  // A picture of a list, a file with a lock on it, half a file, and one that only says it is one.
  assert.deepEqual(['scan.pdf', 'locked.pdf'].map(f => says(sample(f))), ['file_scan', 'file_guarded']);
  for (const size of [60, 900, 9000]) assert.match(says(sample('sheet.pdf').subarray(0, size)), /^file_/);
});

test('the file of marks that the site makes comes back as it went out, and brings what was typed in it', () => {
  const items = [{ id: 'i1', name: 'Quiz 1', max: 10 }, { id: 'i2', name: 'Midterm', max: 20 }, { id: 'i3', name: 'Bonus work', max: null }, { id: 'i4', name: 'Attendance', max: 5 }];
  const course = scores => ({ items, students: [['900102', NAMES[1]], ['0012345', NAMES[0]], ['900103', NAMES[2]]].map(([id, name]) => ({ id, name, scores: scores[id] || {} })) });
  const read = c => understand(readTables(new Uint8Array(xlsx(marksBook(c))))[0], { known: c.students.map(p => p.id), items });
  const typed = read(course({ '0012345': { i1: 0, i2: 17.5, i3: 2, i4: 5 }, 900102: { i1: 8, i4: 4 } }));
  assert.deepEqual(typed.list, [{ id: '0012345', name: NAMES[0] }, { id: '900102', name: NAMES[1] }, { id: '900103', name: NAMES[2] }]);   // the zeros in front are still there
  assert.deepEqual(typed.columns.map(x => [x.item, x.max, x.pick, x.marks]), [['i1', 10, true, [['0012345', 0], ['900102', 8]]], ['i2', 20, true, [['0012345', 17.5]]], ['i3', null, true, [['0012345', 2]]], ['i4', 5, true, [['0012345', 5], ['900102', 4]]]]);   // who has no mark is not given a zero
  assert.deepEqual(typed.columns.map(x => x.empty), [['900103'], ['900102', '900103'], ['900102', '900103'], ['900103']]);   // the upload makes these zeros, unless it is told not to
  assert.deepEqual([read(course({})).columns, read({ ...course({}), items: [] }).ids.length], [[], 3]);
  // Before the course has items, there are columns to begin with.
  assert.deepEqual(readTables(new Uint8Array(xlsx(marksBook({ ...course({}), items: [] }))))[0].rows[0].cells, ['ID', 'Name', 'Quiz 1', 'Quiz 2', 'Midterm']);
});

test('the marks are found, and where they belong', () => {
  const found = understand(tab([['Seat No', 'Student ID', 'Student Name', 'Mid-Term (20)', 'Quiz1', 'الكويز الثانى', 'Attendance', 'Total'], ...NAMES.map((n, i) => [1001 + i, ID(i), n, i === 2 ? 'غ' : `${12 + i}/20`, 7.25, i ? 8 : '', 9, 30])]), { items: [{ id: 'i1', name: 'Quiz 1' }, { id: 'i2', name: 'Midterm' }] });
  assert.deepEqual(found.columns.map(x => [x.title, x.name, x.max, x.item, x.pick, x.marks.length, x.odd]), [['Mid-Term (20)', 'Midterm', 20, 'i2', true, 6, 1], ['Quiz1', 'Quiz 1', null, 'i1', true, 7, 0], ['الكويز الثانى', 'Quiz 2', null, '', true, 6, 0], ['Attendance', 'Attendance', null, '', false, 7, 0], ['Total', 'Total', null, '', false, 7, 0]]);
  assert.deepEqual(found.columns[0].marks.slice(0, 3), [['241000', 12], ['241007', 13], ['241021', 15]]);   // who was absent has no mark, which is not a zero
  // A slip in one mark does not hide what the marks are out of; a number that few of them fit is no such thing.
  const slip = understand(tab([['ID', 'Name', 'Quiz 1 (10)', 'Midterm (2)'], ...NAMES.map((n, i) => [ID(i), n, i === 3 ? 95 : 9, 12 + i])]));
  assert.deepEqual(slip.columns.map(x => [x.name, x.max]), [['Quiz 1', 10], ['Midterm', null]]);
  // "Mark" says nothing by itself. What stands over it does.
  const over = understand(tab([['ID', 'Name', 'Midterm', '', 'Final', ''], ['', '', 'Mark', 'Grade', 'Mark', 'Grade'], ...NAMES.map((n, i) => [ID(i), n, 15, 'B', 50, 'C'])], [[1, 2, 1, 3], [1, 4, 1, 5]]));
  assert.deepEqual(over.columns.filter(x => x.pick).map(x => [x.name, x.marks[0][1]]), [['Midterm', 15], ['Final', 50]]);
  // No heading at all: the marks are there, and whoever picked the file says what they are.
  const bare = understand(tab(NAMES.map((n, i) => [ID(i), n, 12 + i])));
  assert.deepEqual(bare.columns.map(x => [x.name, x.pick, x.marks.length]), [['', false, 7]]);
  for (const [title, name] of [['quiz1', 'Quiz 1'], ['2nd Quiz', 'Quiz 2'], ['QUIZ NO. 4', 'Quiz 4'], ['كويز 3', 'Quiz 3'], ['الكويز الأول', 'Quiz 1'], ['Mid', 'Midterm'], ['امتحان نصف الترم', 'Midterm'], ['Final Exam', 'Final'], ['Lab quiz', 'Lab quiz'], ['HW1', 'Assignment 1'], ['شفوى', 'Oral'], ['Presentation', 'Presentation'], ['درجة', '']]) assert.equal(itemName(title), name, title);
});

test('the same people in several tables are one list, and an ID that lost its zeros is still theirs', () => {
  const part = (list, quiz) => understand(tab([['ID', 'Name', quiz], ...list.map(i => [ID(i), NAMES[i], i + 1])])), all = together([part([0, 1, 2], 'Quiz 1'), part([3, 4], 'Quiz 1'), part([0, 3], 'Midterm')]);
  assert.deepEqual([all.list.length, all.columns.map(x => [x.name, x.marks.length])], [5, [['Quiz 1', 5], ['Midterm', 2]]]);
  const match = matcher(['0012', '12345', 'AB-7', '0099', '99']);
  assert.deepEqual(['0012', '12', '012345', 'ab-7', '99', '0099', '099', '7'].map(match), ['0012', '0012', '12345', 'AB-7', '99', '0099', '', '']);   // one that could be either of two is nobody's
});

test('the Excel file that the site makes can be filled in and brought back', () => {
  const items = [{ id: 'i1', name: 'Quiz 1', max: 10 }, { id: 'i2', name: 'Quiz 2', max: null }, { id: 'i3', name: 'Midterm', max: 20 }], students = NAMES.map((name, i) => ({ id: String(ID(i)), name }));
  const scores = { i1: Object.fromEntries(students.map((p, i) => [p.id, i])), i3: Object.fromEntries(students.slice(1).map((p, i) => [p.id, 12 + i])) };
  const book = gradeBook({ name: 'Trial', courseCode: 'CS307', students, items, att: { [students[0].id]: { 1: { present: true, bonus: 2, minus: 0 } } }, scores, gifts: {}, log: { grades: [], attendance: [] } }, { staff: ['Trial Assistant'], weeks: OPEN_WEEKS });
  const [sheet] = readTables(xlsx(book)), found = understand(sheet, { known: students.map(p => p.id), items });
  assert.deepEqual(found.list, students);
  assert.deepEqual(found.columns.filter(x => x.pick).map(x => [x.item, x.max, Object.fromEntries(x.marks)]), [['i1', 10, scores.i1], ['i3', 20, scores.i3]]);   // and nothing else in the sheet is taken for a mark
});
