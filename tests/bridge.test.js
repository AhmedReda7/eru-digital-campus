// Runs google/eru-one-bridge.gs against small stand-ins for the Google services it uses.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { run, emptyState, signUp, sheetData } from '../public/core.js';

function google() {
  const props = new Map(), books = new Map(), mails = [], fetched = [], triggers = [], log = [];
  let n = 0;
  const makeSheet = name => {
    const sheet = { name, rows: [], formats: [], protections: [],
      getName: () => sheet.name, setName(v) { sheet.name = v; return sheet; }, getLastRow: () => sheet.rows.length,
      clearContents() { sheet.rows = []; }, setFrozenRows() {},
      getRange: (r, c, rows, cols) => ({ setNumberFormat: f => sheet.formats.push([r, c, rows, cols, f]), setFontWeight() {},
        setValues(v) { assert.equal(v.length, rows); for (const row of v) assert.equal(row.length, cols); sheet.rows = v.map(x => [...x]); } }),
      getProtections: () => sheet.protections,
      protect: () => { const p = { setDescription: () => p, setWarningOnly: v => { p.warning = v; return p; } }; sheet.protections.push(p); return p; } };
    return sheet;
  };
  const makeBook = title => {
    const id = 'book' + (++n), sheets = [makeSheet('Sheet1')], editors = [];
    const book = { title, sheets, editors, getId: () => id, getUrl: () => `https://docs.google.com/spreadsheets/d/${id}`,
      addEditor(email) { if (email.includes('nogoogle')) throw new Error('no account'); editors.push(email); },
      getSheetByName: name => sheets.find(s => s.name === name) || null, getSheets: () => sheets, insertSheet(name) { const s = makeSheet(name); sheets.push(s); return s; } };
    books.set(id, book); return book;
  };
  const context = {
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props.get(k) ?? null, setProperty: (k, v) => props.set(k, v) }) },
    SpreadsheetApp: { create: makeBook, openById: id => books.get(id) || (() => { throw new Error('gone'); })(), ProtectionType: { SHEET: 'SHEET' } },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: text => ({ setMimeType: () => ({ text }) }) },
    MailApp: { sendEmail: (to, subject, body) => mails.push({ to, subject, body }), getRemainingDailyQuota: () => 100 },
    Utilities: { getUuid: () => '12345678-90ab-cdef-1234-' + String(++n).padStart(12, '0') },
    ScriptApp: { getProjectTriggers: () => [...triggers], deleteTrigger: t => triggers.splice(triggers.indexOf(t), 1),
      newTrigger: fn => ({ timeBased: () => ({ everyMinutes: m => ({ create: () => triggers.push({ fn, m }) }) }) }) },
    UrlFetchApp: { fetch: (url, options) => fetched.push({ url, ...options }) },
    Logger: { log: m => log.push(m) },
  };
  vm.createContext(context);
  vm.runInContext(readFileSync(new URL('../google/eru-one-bridge.gs', import.meta.url), 'utf8'), context);
  const post = body => JSON.parse(context.doPost({ postData: { contents: JSON.stringify(body) } }).text);
  return { context, post, props, books, mails, fetched, triggers, log };
}

function courseData() {
  const s = emptyState('k');
  const ta = signUp(s, { role: 'ta', name: 'A', email: 'ta@eru.test', pass: {} });
  const course = run(s, ta, 'createCourse', { name: 'DS' }).id;
  run(s, ta, 'addStudents', { course, text: '0012345 Ali\n900002 =cmd' });
  run(s, ta, 'saveItem', { course, name: 'Quiz 1', max: 10 });
  return { s, ta, course, data: () => sheetData(s, s.courses[0], k => ({ grades: 'الدرجات', attendance: 'الحضور' }[k] || k)) };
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
  assert.deepEqual(book.sheets.map(x => x.name), ['الدرجات', 'الحضور']);
  assert.deepEqual(book.sheets[0].rows[1], ['0012345', 'Ali', '', 0]);
  assert.equal(book.sheets[0].rows[2][1], "'=cmd");
  assert.deepEqual(book.sheets[0].formats[0].slice(-1), ['@']); // IDs keep their leading zeros
  assert.equal(book.sheets[0].protections[0].warning, true);

  const old = data();
  const second = signUp(s, { role: 'ta', name: 'B', email: 'b@nogoogle.test', pass: {} });
  const third = signUp(s, { role: 'ta', name: 'C', email: 'c@eru.test', pass: {} });
  const code = run(s, ta, 'course', { course }).code;
  run(s, second, 'joinCourse', { code }); run(s, third, 'joinCourse', { code });
  run(s, ta, 'score', { course, item: s.courses[0].items[0].id, student: '0012345', score: 9 });
  const again = sync();
  assert.equal(again.url, first.url);
  assert.equal(g.books.size, 1);
  assert.deepEqual(again.failed, ['b@nogoogle.test']);
  assert.deepEqual(book.editors, ['ta@eru.test', 'c@eru.test']);
  assert.equal(book.sheets[0].rows[1][2], 9);
  g.post({ action: 'sync', key, ...old }); // arrives late
  assert.equal(book.sheets[0].rows[1][2], 9);
  assert.equal(book.sheets[0].protections.length, 1);
});

test('the reset code goes out by mail', () => {
  const g = google(); g.context.setup();
  assert.equal(g.post({ action: 'mail', key: g.props.get('KEY'), to: 'ta@eru.test', subject: 's', text: 'code 123456' }).ok, true);
  assert.deepEqual(g.mails, [{ to: 'ta@eru.test', subject: 's', body: 'code 123456' }]);
});
