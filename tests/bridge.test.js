// Runs google/bridge.gs against small stand-ins for the Google services it uses.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { run, emptyState, signUp, adminAccount, sheetData } from '../public/core.js';

const here = v => JSON.parse(JSON.stringify(v)); // arrays made inside the script, as ours

function google() {
  const props = new Map(), books = new Map(), mails = [], fetched = [], triggers = [], log = [], site = { answer: '{}' };
  let n = 0;
  const makeSheet = name => {
    const sheet = { name, rows: [], formats: [], protections: [], merges: [], borders: [], stacked: [], widths: {}, heights: {}, frozen: [0, 0], size: [1000, 26], gridlines: true,
      getName: () => sheet.name, setName(v) { sheet.name = v; return sheet; }, getLastRow: () => sheet.rows.length,
      getMaxRows: () => sheet.size[0], getMaxColumns: () => sheet.size[1],
      insertRowsAfter(_, n) { sheet.size[0] += n; }, insertColumnsAfter(_, n) { sheet.size[1] += n; },
      setFrozenRows(n) { sheet.frozen[0] = n; }, setFrozenColumns(n) { sheet.frozen[1] = n; }, setHiddenGridlines(v) { sheet.gridlines = !v; },
      setColumnWidth(c, w) { sheet.widths[c] = w; }, setRowHeight(r, h) { sheet.heights[r] = h; },
      getRange(r, c, rows = 1, cols = 1) {
        assert.ok(r >= 1 && c >= 1 && r + rows - 1 <= sheet.size[0] && c + cols - 1 <= sheet.size[1], 'range inside the sheet');
        const at = [r, c, r + rows - 1, c + cols - 1];
        const whole = v => { assert.equal(v.length, rows); for (const row of v) assert.equal(row.length, cols); };
        const range = {
          breakApart() { sheet.merges = []; }, clear() { sheet.rows = []; sheet.borders = []; sheet.stacked = []; sheet.formats = []; },
          setValues(v) { whole(v); sheet.rows = v.map(x => [...x]); },
          setNumberFormat: f => sheet.formats.push([...at, f]),
          setFontSizes: whole, setFontWeights: whole, setBackgrounds: whole, setHorizontalAlignments: whole, setWraps: whole,
          setFontFamily: () => range, setVerticalAlignment: () => range, setVerticalText: () => sheet.stacked.push(at),
          setBorder: (...sides) => sheet.borders.push([...at, ...sides.slice(6)]), merge: () => sheet.merges.push(at),
        };
        return range;
      },
      getProtections: () => sheet.protections,
      protect: () => { const p = { setDescription: () => p, setWarningOnly: v => { p.warning = v; return p; } }; sheet.protections.push(p); return p; } };
    return sheet;
  };
  const makeBook = title => {
    const id = 'book' + (++n), sheets = [makeSheet('Sheet1')], editors = [];
    const book = { title, sheets, editors, getId: () => id, getUrl: () => `https://docs.google.com/spreadsheets/d/${id}`,
      getSheetByName: name => sheets.find(s => s.name === name) || null, getSheets: () => sheets, insertSheet(name) { const s = makeSheet(name); sheets.push(s); return s; } };
    books.set(id, book); return book;
  };
  const context = {
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props.get(k) ?? null, setProperty: (k, v) => props.set(k, v) }) },
    SpreadsheetApp: { create: makeBook, openById: id => books.get(id) || (() => { throw new Error('gone'); })(), ProtectionType: { SHEET: 'SHEET' }, BorderStyle: { SOLID: 'SOLID', SOLID_MEDIUM: 'SOLID_MEDIUM' } },
    DriveApp: { getFileById: id => ({ addEditor(email) { if (email.includes('nogoogle')) throw new Error('no account'); books.get(id).editors.push(email); }, removeEditor(email) { const { editors } = books.get(id); editors.splice(editors.indexOf(email), 1); } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: text => ({ setMimeType: () => ({ text }) }) },
    MailApp: { sendEmail: (to, subject, body) => mails.push({ to, subject, body }), getRemainingDailyQuota: () => 100 },
    Utilities: { getUuid: () => '12345678-90ab-cdef-1234-' + String(++n).padStart(12, '0') },
    ScriptApp: { getProjectTriggers: () => [...triggers], deleteTrigger: t => triggers.splice(triggers.indexOf(t), 1),
      newTrigger: fn => ({ timeBased: () => ({ everyMinutes: m => ({ create: () => triggers.push({ fn, m }) }) }) }) },
    UrlFetchApp: { fetch: (url, options) => { fetched.push({ url, ...options }); return { getContentText: () => site.answer }; } },
    Logger: { log: m => log.push(m) },
  };
  vm.createContext(context);
  vm.runInContext(readFileSync(new URL('../google/bridge.gs', import.meta.url), 'utf8'), context);
  const post = body => JSON.parse(context.doPost({ postData: { contents: JSON.stringify(body) } }).text);
  return { context, post, props, books, mails, fetched, triggers, log, site };
}

// An assistant the admin has let in.
function tutor(s, name, email) {
  const id = signUp(s, { role: 'ta', name, email, staffId: String(700000 + s.users.length), pass: {} });
  run(s, adminAccount(s), 'decide', { ids: [id], approve: true });
  return id;
}
function courseData() {
  const s = emptyState('k');
  const ta = tutor(s, 'A One', 'ta@eru.test');
  const course = run(s, ta, 'createCourse', { name: 'DS' }).id;
  run(s, ta, 'addStudents', { course, text: '0012345 Ali\n900002 Cmd' });
  s.courses[0].students[1].name = '=cmd'; // as if something like this had got in
  run(s, ta, 'saveItem', { course, name: 'Quiz 1', max: 10 });
  return { s, ta, course, data: () => sheetData(s, s.courses[0]) };
}

test('setup makes one key and one five-minute clock, and the clock calls the site with it', () => {
  const g = google();
  g.context.setup(); g.context.setup();
  const key = g.props.get('KEY');
  assert.ok(key.length >= 40);
  assert.deepEqual(g.triggers, [{ fn: 'tick', m: 5 }]);
  assert.match(g.log.at(-1), new RegExp(key));
  g.context.tick();
  assert.equal(g.fetched[0].url, 'https://eru-campus.vercel.app/api/tick');
  assert.equal(JSON.parse(g.fetched[0].payload).key, key);
});

test('the clock leaves the site asleep until the time it asked for, and can be called sooner', () => {
  const g = google(), calls = () => { g.context.tick(); return g.fetched.length; };
  g.context.setup();
  g.site.answer = '<html>not deployed yet</html>';
  assert.equal(calls(), 1);
  assert.equal(calls(), 2); // no clear answer: asked again
  g.site.answer = JSON.stringify({ ok: true, next: Date.now() + 3_600_000 });
  assert.equal(calls(), 3);
  assert.equal(calls(), 3); // asleep
  assert.equal(g.post({ action: 'wake', at: 0, key: 'guess' }).error, 'key');
  assert.equal(calls(), 3);
  assert.deepEqual(g.post({ action: 'wake', at: Date.now() - 1, key: g.props.get('KEY') }), { ok: true });
  assert.equal(calls(), 4);
});

test('nothing is done without the key', () => {
  const g = google();
  assert.equal(g.post({ action: 'mail', to: 'x@y.z', key: '' }).error, 'key');
  g.context.setup();
  assert.equal(g.post({ action: 'mail', to: 'x@y.z', key: 'guess' }).error, 'key');
  assert.equal(g.post({ action: 'format-disk', key: g.props.get('KEY') }).error, 'action');
  assert.equal(g.mails.length, 0);
});

test('one sheet per course, shared with its assistants, rewritten on change, never undone by an older copy', () => {
  const g = google(); g.context.setup();
  const key = g.props.get('KEY'), { s, ta, course, data } = courseData();
  const sync = () => g.post({ action: 'sync', key, ...data() });
  const first = sync();
  assert.match(first.url, /docs\.google\.com/);
  const book = g.books.get([...g.books.keys()][0]);
  assert.deepEqual(book.editors, ['ta@eru.test']);
  assert.deepEqual(book.sheets.map(x => x.name), ['Sheet1', 'GradeLog', 'AttendanceLog']);
  const [marks, grades] = book.sheets, heading = marks.rows[10], col = title => heading.indexOf(title);
  assert.equal(marks.rows[0][3], 'Student Course Attendance');
  assert.deepEqual([marks.rows[12][col('Code')], marks.rows[12][col('Student Name')], marks.rows[12][col('Quiz 1 (10)')]], ['0012345', 'Ali', '']);
  assert.match(marks.rows[12][col('Attendance')], /^=SUM\(D13:N13\)$/);
  assert.match(marks.rows[12].at(-1), /^=SUM\(/);
  assert.equal(marks.rows[13][col('Student Name')], "'=cmd"); // typed text never becomes a formula
  assert.ok(marks.formats.some(f => f.at(-1) === '@' && f[0] === 13 && f[1] === 2)); // IDs keep their leading zeros
  assert.ok(marks.merges.length > 30);
  assert.deepEqual(marks.frozen, [12, 3]);
  assert.equal(marks.gridlines, false);
  assert.equal(marks.stacked.length, 1); // "Total", written downwards
  assert.equal(marks.protections[0].warning, true);
  assert.deepEqual(here(grades.rows), [['Time', 'Student ID', 'Name', 'Component', 'Previous', 'New score', 'Action']]);

  const old = data();
  const second = tutor(s, 'B Two', 'b@nogoogle.test');
  const third = tutor(s, 'C Three', 'c@eru.test');
  const code = run(s, ta, 'course', { course }).code;
  run(s, second, 'joinCourse', { code }); run(s, third, 'joinCourse', { code });
  run(s, ta, 'score', { course, item: s.courses[0].items[0].id, student: '0012345', score: 9 });
  const again = sync();
  assert.equal(again.url, first.url);
  assert.equal(g.books.size, 1);
  assert.deepEqual(again.failed, ['b@nogoogle.test']);
  assert.deepEqual(book.editors, ['ta@eru.test', 'c@eru.test']);
  assert.equal(marks.rows[12][col('Quiz 1 (10)')], 9);
  assert.deepEqual(here(grades.rows[1].slice(1)), ['0012345', 'Ali', 'Quiz 1', '', 9, 'Added']);
  assert.equal(marks.rows[6].find(v => String(v).startsWith('Eng.')), 'Eng. A One, Eng. B Two, Eng. C Three');
  g.post({ action: 'sync', key, ...old }); // arrives late
  assert.equal(marks.rows[12][col('Quiz 1 (10)')], 9);
  assert.deepEqual(book.editors, ['ta@eru.test', 'c@eru.test']);
  assert.equal(marks.protections.length, 1);

  // Whoever leaves the course loses its sheet. Someone the owner added by hand does not.
  book.editors.push('byhand@eru.test');
  run(s, third, 'leaveCourse', { course });
  sync();
  assert.deepEqual(book.editors, ['ta@eru.test', 'byhand@eru.test']);
});

test('the reset code goes out by mail', () => {
  const g = google(); g.context.setup();
  assert.equal(g.post({ action: 'mail', key: g.props.get('KEY'), to: 'ta@eru.test', subject: 's', text: 'code 123456' }).ok, true);
  assert.deepEqual(g.mails, [{ to: 'ta@eru.test', subject: 's', body: 'code 123456' }]);
});
