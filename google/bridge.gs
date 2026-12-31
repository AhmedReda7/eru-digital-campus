/**
 * Egyptian Russian University: the Google bridge. It runs in the Google account that owns the course sheets and does three jobs:
 * writes one shared sheet per course, sends password reset codes, and rings the site's reminder clock.
 * Setup steps are in google/README.md.
 */
const SITE_URL = 'https://eru-campus.vercel.app';

/** Run this once from the editor. It prints the key to put in Vercel as SHEETS_KEY. */
function setup() {
  const props = PropertiesService.getScriptProperties();
  let key = props.getProperty('KEY');
  if (!key) {
    key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
    props.setProperty('KEY', key);
  }
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('tick').timeBased().everyMinutes(5).create();
  MailApp.getRemainingDailyQuota(); // asks for the mail permission now, not at the first reset
  Logger.log('SHEETS_KEY = ' + key);
}

/** Every five minutes: lets the site send the reminders that are due. */
function tick() {
  UrlFetchApp.fetch(SITE_URL + '/api/tick', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ key: PropertiesService.getScriptProperties().getProperty('KEY') })
  });
}

function doPost(e) {
  let out;
  try {
    const req = JSON.parse(e.postData.contents);
    const key = PropertiesService.getScriptProperties().getProperty('KEY');
    if (!key || req.key !== key) throw new Error('key');
    if (req.action === 'sync') out = sync(req);
    else if (req.action === 'mail') { MailApp.sendEmail(req.to, req.subject, req.text, { name: 'Egyptian Russian University' }); out = { ok: true }; }
    else throw new Error('action');
  } catch (err) {
    out = { error: String(err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/** Creates the course sheet the first time, shares it with the course's assistants, and rewrites it. */
function sync(req) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const props = PropertiesService.getScriptProperties();
    const name = 'course:' + req.course;
    let saved = JSON.parse(props.getProperty(name) || 'null');
    let book = null;
    if (saved) { try { book = SpreadsheetApp.openById(saved.id); } catch (e) { saved = null; } }
    if (!saved) {
      book = SpreadsheetApp.create(req.title);
      saved = { id: book.getId(), rev: 0, editors: [] };
      props.setProperty(name, JSON.stringify(saved));
    }
    const failed = [];
    req.editors.forEach(function (email) {
      if (saved.editors.indexOf(email) >= 0) return;
      // Google mails the assistant the link when they are added.
      try { book.addEditor(email); saved.editors.push(email); } catch (e) { failed.push(email); }
    });
    // An older copy that arrives late must not undo a newer one.
    if (req.rev >= saved.rev) {
      req.tabs.forEach(function (tab) { write(book, tab); });
      saved.rev = req.rev;
    }
    props.setProperty(name, JSON.stringify(saved));
    return { url: book.getUrl(), failed: failed };
  } finally {
    lock.releaseLock();
  }
}

function write(book, tab) {
  let sheet = book.getSheetByName(tab.name);
  if (!sheet) {
    const all = book.getSheets();
    // A new file comes with one empty tab: use it before adding more.
    sheet = all.length === 1 && all[0].getLastRow() === 0 ? all[0].setName(tab.name) : book.insertSheet(tab.name);
  }
  const rows = [tab.header].concat(tab.rows);
  sheet.clearContents();
  sheet.getRange(1, 1, rows.length, 1).setNumberFormat('@'); // IDs stay as typed
  sheet.getRange(1, 1, rows.length, tab.header.length).setValues(rows);
  sheet.getRange(1, 1, 1, tab.header.length).setFontWeight('bold');
  sheet.setFrozenRows(1);
  if (!sheet.getProtections(SpreadsheetApp.ProtectionType.SHEET).length) {
    // A warning, not a lock: the site rewrites these two tabs, so notes belong in a tab of your own.
    sheet.protect().setDescription('Egyptian Russian University').setWarningOnly(true);
  }
}
