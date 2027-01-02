// What to do before a file is picked, one step after another and with a picture of how the file should look, so that no name and no mark goes to the wrong person.
import { t, h, icon, sheet } from '../ui.js';
import { marksBook } from '../workbook.js';
import { xlsx, XLSX_MIME } from '../xlsx.js';
import { saveFile, fileName } from '../files.js';

const OFFICE = 'application/vnd.openxmlformats-officedocument';
export const KINDS = {
  excel: { name: 'Excel', icon: 'xls', steps: ['x_ready', 'x_order', 'x_english', 'x_keep', 'choose', 'check'], accept: `.xlsx,.xls,.csv,${OFFICE}.spreadsheetml.sheet,application/vnd.ms-excel,text/csv,text/comma-separated-values` },
  word: { name: 'Word', icon: 'word', steps: ['w_ready', 'w_order', 'w_typed', 'w_english', 'choose', 'check'], accept: `.docx,${OFFICE}.wordprocessingml.document` },
  pdf: { name: 'PDF', icon: 'pdf', steps: ['p_ready', 'p_select', 'p_order', 'w_english', 'p_open', 'choose', 'p_check'], accept: '.pdf,application/pdf' },
};
// A few lines of a file as they should be. The names are nobody's.
const picture = (kind, rows) => `<div class="sample ${kind}" dir="ltr" aria-hidden="true"><table>${rows.map((r, i) => `<tr>${r.map(v => i ? `<td${v ? '' : ' class="gap"'}>${v}</td>` : `<th>${v}</th>`).join('')}</tr>`).join('')}</table></div>`;
const NAMES = [['ID', 'Name'], ['900001', 'Ahmed Mohamed'], ['900002', 'Mariam Ali'], ['900003', 'Omar Hany']];
const MARKS = [['ID', 'Name', 'Quiz 1 (10)', 'Quiz 2 (10)'], ['900001', 'Ahmed M.', '8', '9'], ['900002', 'Mariam A.', '7.5', ''], ['900003', 'Omar H.', '10', '6']];
const steps = list => `<ol class="how">${list.map(([title, hint, more = '']) => `<li><span><strong>${title}</strong>${hint ? `<small>${hint}</small>` : ''}${more}</span></li>`).join('')}</ol>`;

// First what kind of file it is, and then what to do with that kind. `pick` opens the files of this phone. `kind`: it is known already.
export function namesGuide(pick, kind = '') {
  const kinds = () => `<h2>${h('from_file')}</h2><p class="muted">${h('g_kind_ask')}</p>
    <div class="group kinds-of">${Object.entries(KINDS).map(([k, x]) => `<button class="sheet-card ${k}" data-do="g_kind" data-v="${k}">${icon(x.icon)}<span class="grow"><strong dir="ltr">${x.name}</strong><small>${h(`g_${k}_hint`)}</small></span>${icon('next')}</button>`).join('')}</div>`;
  const how = k => {
    const { name } = KINDS[k], words = { kind: name };
    return `<h2>${h('g_title', words)}</h2><p class="muted">${h('g_like')}</p>${picture(k, NAMES)}
      ${steps(KINDS[k].steps.map(x => [h(`g_${x}`, words), h(`g_${x}_hint`, words)]))}
      <div class="go-on"><button class="wide primary" data-do="g_go" data-v="${k}">${icon(KINDS[k].icon)}${h('g_go', words)}</button><button class="wide soft" data-do="g_back">${h('g_other')}</button></div>`;
  };
  const s = sheet(kind ? how(kind) : kinds(), {
    g_kind: b => { s.set(how(b.dataset.v)); s.$('.sheet-body').scrollTop = 0; },
    g_back: () => s.set(kinds()),
    g_go: b => { s.close(); pick(b.dataset.v); },
  });
}

// The surest file of marks is one that the site made: everyone is in it by their ID already, and only the marks are typed.
export function marksGuide(c, pick) {
  const s = sheet(`<h2>${h('marks_file')}</h2><p class="muted">${h('m_lead')}</p>
    ${steps([
      [h('m_get'), h('m_get_hint'), `<button class="pill" data-do="m_file">${icon('download')}${h('m_file')}</button>`],
      [h('m_type'), h('m_type_hint'), picture('excel', MARKS)],
      [h('m_new'), h('m_new_hint')], [h('m_away'), h('m_away_hint')], [h('m_ids'), h('m_ids_hint')], [h('m_keep'), h('m_keep_hint')],
      [h('m_choose'), h('m_choose_hint')], [h('m_check'), h('m_check_hint')],
    ])}
    <p class="note">${h('m_own')}</p>
    <div class="go-on"><button class="wide primary" data-do="g_go" data-v="excel">${icon('xls')}${h('m_go')}</button></div>`, {
    m_file: async b => { b.disabled = true; await saveFile(fileName(`${c.name} - Grades`, 'xlsx'), new Blob([xlsx(marksBook(c))], { type: XLSX_MIME })); b.disabled = false; },
    g_go: () => { s.close(); pick('excel'); },
  });
}
