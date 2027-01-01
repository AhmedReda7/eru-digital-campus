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

/**
 * Every five minutes: lets the site send the reminders that are due. The site answers with the time it is needed next,
 * and is left asleep until then, so that its free database hours last the month.
 */
function tick() {
  const props = PropertiesService.getScriptProperties();
  if (Date.now() < Number(props.getProperty('WAKE'))) return;
  const answer = UrlFetchApp.fetch(SITE_URL + '/api/tick', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ key: props.getProperty('KEY') })
  });
  let next = 0; // no clear answer: ask again in five minutes
  try { next = Number(JSON.parse(answer.getContentText()).next) || 0; } catch (e) {}
  props.setProperty('WAKE', String(next));
}

function doPost(e) {
  let out;
  try {
    const req = JSON.parse(e.postData.contents);
    const key = PropertiesService.getScriptProperties().getProperty('KEY');
    if (!key || req.key !== key) throw new Error('key');
    if (req.action === 'sync') out = sync(req);
    else if (req.action === 'mail') { MailApp.sendEmail(req.to, req.subject, req.text, { name: 'Egyptian Russian University' }); out = { ok: true }; }
    else if (req.action === 'wake') { PropertiesService.getScriptProperties().setProperty('WAKE', String(Number(req.at) || 0)); out = { ok: true }; }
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
    // An older copy that arrives late must not undo a newer one.
    if (req.rev >= saved.rev) {
      const file = DriveApp.getFileById(saved.id);
      req.editors.forEach(function (email) {
        if (saved.editors.indexOf(email) >= 0) return;
        // Adding through Drive is what makes Google mail the assistant the link.
        try { file.addEditor(email); saved.editors.push(email); } catch (e) { failed.push(email); }
      });
      // An assistant who has left the course no longer opens its sheet. Whoever was added by hand stays.
      saved.editors = saved.editors.filter(function (email) {
        if (req.editors.indexOf(email) >= 0) return true;
        try { file.removeEditor(email); } catch (e) {}
        return false;
      });
      req.tabs.forEach(function (tab) { write(book, tab, req.styles, req.borders); });
      saved.rev = req.rev;
    }
    props.setProperty(name, JSON.stringify(saved));
    return { url: book.getUrl(), failed: failed };
  } finally {
    lock.releaseLock();
  }
}

/** Draws one tab as the site describes it: the same page as the .xlsx file it offers for download. */
function write(book, tab, styles, borders) {
  let sheet = book.getSheetByName(tab.name);
  if (!sheet) {
    const all = book.getSheets();
    // A new file comes with one empty tab: use it before adding more.
    sheet = all.length === 1 && all[0].getLastRow() === 0 ? all[0].setName(tab.name) : book.insertSheet(tab.name);
  }
  const height = tab.boxes.reduce(function (n, box) { return Math.max(n, box[2]); }, tab.rows.length), width = tab.cols.length;
  if (sheet.getMaxRows() < height) sheet.insertRowsAfter(sheet.getMaxRows(), height - sheet.getMaxRows());
  if (sheet.getMaxColumns() < width) sheet.insertColumnsAfter(sheet.getMaxColumns(), width - sheet.getMaxColumns());
  // Start from a clean page: rows and columns move when students or grade items change.
  sheet.setFrozenRows(0);
  sheet.setFrozenColumns(0);
  const page = sheet.getRange(1, 1, sheet.getMaxRows(), sheet.getMaxColumns());
  page.breakApart();
  page.clear();

  const block = function (r1, c1, r2, c2) { return sheet.getRange(r1, c1, r2 - r1 + 1, c2 - c1 + 1); };
  const grid = function (value) {
    return Array.from({ length: height }, function (_, r) {
      return Array.from({ length: width }, function (_, c) { const cell = (tab.rows[r] || [])[c]; return value(cell, (cell && styles[cell.s]) || {}); });
    });
  };
  tab.formats.forEach(function (f) { block(f[0], f[1], f[2], f[3]).setNumberFormat(f[4]); }); // first, so IDs stay as typed
  const all = block(1, 1, height, width);
  all.setValues(grid(function (cell) { return !cell ? '' : cell.f ? '=' + cell.f : cell.v; }));
  all.setFontFamily('Arial').setVerticalAlignment('middle');
  all.setFontSizes(grid(function (_, look) { return look.size || 10; }));
  all.setFontWeights(grid(function (_, look) { return look.bold ? 'bold' : 'normal'; }));
  all.setBackgrounds(grid(function (_, look) { return look.fill ? '#' + look.fill : null; }));
  all.setHorizontalAlignments(grid(function (_, look) { return look.align || 'left'; }));
  all.setWraps(grid(function (_, look) { return !!look.wrap; }));
  tab.rows.forEach(function (row, r) {
    row.forEach(function (cell, c) { if (cell && (styles[cell.s] || {}).stack && cell.v !== '') sheet.getRange(r + 1, c + 1).setVerticalText(true); });
  });
  tab.boxes.forEach(function (box) {
    const range = block(box[0], box[1], box[2], box[3]), colour = '#' + borders[box[4]];
    if (box[4] === 'rule') range.setBorder(null, null, true, null, null, null, colour, SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
    else range.setBorder(true, true, true, true, true, true, colour, SpreadsheetApp.BorderStyle.SOLID);
  });
  tab.merges.forEach(function (m) { block(m[0], m[1], m[2], m[3]).merge(); });
  tab.cols.forEach(function (w, i) { sheet.setColumnWidth(i + 1, Math.round(w * 7 + 5)); });
  Object.keys(tab.heights).forEach(function (r) { sheet.setRowHeight(Number(r), Math.round(tab.heights[r] * 4 / 3)); });
  sheet.setHiddenGridlines(true);
  sheet.setFrozenRows(tab.freeze[0]);
  sheet.setFrozenColumns(tab.freeze[1]);
  if (!sheet.getProtections(SpreadsheetApp.ProtectionType.SHEET).length) {
    // A warning, not a lock: the site rewrites these tabs, so notes belong in a tab of your own.
    sheet.protect().setDescription('Egyptian Russian University').setWarningOnly(true);
  }
}
