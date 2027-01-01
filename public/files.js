// Files the site hands over: the course's Excel file, the PDF of marks, a student's code as a picture.
import { t, toast, call } from './ui.js';
import { gradeBook } from './workbook.js';
import { xlsx, XLSX_MIME } from './xlsx.js';
import { OPEN_WEEKS } from './core.js';

// Only what every phone and computer accepts in the name of a file.
export const fileName = (words, kind) => `${words.replace(/\//g, '-').replace(/[\\:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()}.${kind}`;

// Inside the preview the viewer saves the file, after asking; on the site the browser downloads it.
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

// Where the phone can hand a file straight to another app, or to its own pictures.
export const canShare = type => { try { return !!navigator.canShare?.({ files: [new File(['x'], `x.${type.split('/')[1]}`, { type })] }); } catch { return false; } };

// Everything the course holds right now, laid out like the department's sheet.
export async function downloadExcel(id) {
  const r = await call('gradebook', { course: id });
  return !!r && await saveFile(fileName(r.course.name, 'xlsx'), new Blob([xlsx(gradeBook(r.course, { staff: r.staff, weeks: OPEN_WEEKS }))], { type: XLSX_MIME }));
}
