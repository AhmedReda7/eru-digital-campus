// The Excel file of a course. Whose attendance it holds is said first, and the download comes after: a doctor has two files to choose from, an assistant one.
import { S, h, icon, sheet, card } from '../ui.js';
import { downloadExcel } from '../files.js';

// `taken` runs once everything there is has been saved.
export function excelSheet(id, taken = () => {}) {
  const files = S.me.doctor ? ['sections', 'lectures'] : ['sections'], got = new Set();
  const save = of => async b => {
    b.disabled = true;
    const ok = await downloadExcel(id, of);
    b.disabled = false;
    if (!ok) return;
    got.add(of);
    if (got.size === files.length) { taken(); s.close(); }
  };
  const s = sheet(`<h2>${h('excel_title')}</h2>${S.me.doctor
    ? `<p class="muted center">${h('excel_ask')}</p><div class="group">${card('x_sections', 'download', 'x_sections', 'x_sections_hint')}${card('x_lectures', 'download', 'x_lectures', 'x_lectures_hint')}</div>`
    : `<p class="note center">${h('excel_sections')}</p><p class="note center">${h('excel_lectures')}</p><button class="wide primary" data-do="x_sections">${icon('download')}${h('excel_get')}</button>`}`, { x_sections: save('sections'), x_lectures: save('lectures') });
}
