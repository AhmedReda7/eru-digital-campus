// The course workbook: saved as an Excel file, shown here as plain tables, and kept in step with its Google sheet.
import { S, t, h, esc, icon, sheet, copyText, toast, call } from './ui.js';
import { gradeBook } from './workbook.js';
import { xlsx, XLSX_MIME } from './xlsx.js';
import { OPEN_WEEKS } from './core.js';

const timers = {};
export const sheetState = {}; // course id -> what the last attempt said

export function queueSync(id, delay = 2500) {
  if (!S.api.sync) return;
  clearTimeout(timers[id]);
  timers[id] = setTimeout(async () => {
    try { sheetState[id] = await S.api.sync(id); }
    catch { sheetState[id] = { failedSync: true }; }
    if (location.hash === `#/course/${id}` && !document.querySelector('.sheet-wrap')) S.render();
  }, delay);
}

// The same workbook the Google sheet gets, built from everything the course holds right now.
async function workbook(id) {
  const r = await call('gradebook', { course: id });
  return r && { course: r.course, tabs: gradeBook(r.course, { staff: r.staff, weeks: OPEN_WEEKS }) };
}
// Only what every phone and computer accepts in the name of a file.
export const fileName = (words, kind) => `${words.replace(/\//g, '-').replace(/[\\:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()}.${kind}`;

// Hands the file over. Inside the preview the viewer saves it, after asking; on the site the browser downloads it.
export async function saveFile(filename, data) {
  if (window.claude?.use) {
    const downloads = await window.claude.use('downloads').catch(() => null);
    if (!downloads) return toast(t('save_unavailable'), true);
    try { await downloads.save({ filename, data }); toast(t('saved_file')); return true; }
    catch (e) { if (e?.code !== 'declined') toast(t(e?.code === 'rate_limited' ? 'e_too_many' : 'save_unavailable'), true); }
    return;
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(data), download: filename });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  toast(t('saved_file'));
  return true;
}

const saveWorkbook = book => saveFile(fileName(book.course.name, 'xlsx'), new Blob([xlsx(book.tabs)], { type: XLSX_MIME }));
export async function downloadExcel(id) {
  const book = await workbook(id);
  if (book) await saveWorkbook(book);
}

export async function showTables(id) {
  const book = await workbook(id); if (!book) return;
  const tables = book.tabs.map(tab => ({ name: tab.name, header: tab.titles, rows: tab.rows.slice(tab.head).map(row => tab.titles.map((_, i) => String(row[i + tab.skip]?.t ?? row[i + tab.skip]?.v ?? ''))) }));
  const html = n => `<div class="tabline" dir="ltr">${tables.map((tab, i) => `<button data-do="tab" data-n="${i}" class="${i === n ? 'on' : ''}">${esc(tab.name)}</button>`).join('')}</div>
    <div class="table-scroll" tabindex="0" dir="ltr"><table><thead><tr>${tables[n].header.map(x => `<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${tables[n].rows.map(r => `<tr>${r.map(x => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <button class="wide primary" data-do="excel">${icon('download')}${h('download_excel')}</button>
    <button class="wide soft" data-do="copy" data-n="${n}">${icon('copy')}${h('copy_table')}</button>`;
  const s = sheet(html(0), {
    tab: b => s.set(html(Number(b.dataset.n))),
    excel: () => saveWorkbook(book),
    copy: b => { const tab = tables[Number(b.dataset.n)]; copyText([tab.header, ...tab.rows].map(r => r.join('\t')).join('\n')); },
  });
}
