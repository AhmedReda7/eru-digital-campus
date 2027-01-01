// A PDF of marks: the assistant picks what goes in it, saves it, and sends it to the course's WhatsApp group.
import { S, h, esc, icon, bdi, sheet } from '../ui.js';
import { NAME } from '../core.js';
import { standing, titled, lecturesOf } from '../workbook.js';
import { saveFile, fileName, canShare } from '../files.js';
import { marksPdf } from '../pdf.js';

const PDF = 'application/pdf';
const today = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', dateStyle: 'long' }).format(Date.now());

// `edit` opens the page where the course's details and its group's link are written, with the details in sight when it is given true.
export function pdfSheet(c, edit) {
  const marked = c.items.filter(i => c.students.some(p => p.scores[i.id] !== undefined));
  const chosen = new Set([(marked.at(-1) || c.items[0])?.id ?? 'attendance']);   // what was recorded last is the likeliest wish
  let names = true, saved = false;
  // Who came: to the sections, and for a doctor to the lectures as well, which are theirs to show.
  const counts = [...(S.me.doctor ? [{ id: 'lectures', title: 'Lectures', says: 'lecture_attendance', of: lecturesOf }] : []), { id: 'attendance', title: S.me.doctor ? 'Sections' : 'Attendance', says: S.me.doctor ? 'section_attendance' : 'attendance', of: (p, now) => now.attended }];
  const doctors = c.tas.filter(x => x.doctor), tas = c.tas.filter(x => !x.doctor);

  const file = () => {
    const items = c.items.filter(i => chosen.has(i.id)), came = counts.filter(x => chosen.has(x.id));
    const titles = [...items.map(i => i.name), ...came.map(x => x.title)];
    const rows = c.students.map(p => { const now = standing(p); return { id: p.id, name: p.name, marks: [...items.map(i => now.mark(i.id)), ...came.map(x => x.of(p, now))] }; });
    const bytes = marksPdf({
      university: NAME, course: c.name, code: c.courseCode, title: titles.join(', '), date: today(), names, rows,
      details: [['Faculty', c.faculty], ['Department', c.department], [doctors.length > 1 ? 'Doctors' : 'Doctor', doctors.map(x => x.name)], [tas.length > 1 ? 'Teaching assistants' : 'Teaching assistant', tas.map(x => titled(x.name))], ['Students', String(c.students.length)]],
      columns: [...items.map(i => ({ title: i.name, note: i.max ? `/ ${i.max}` : '' })), ...came.map(x => ({ title: x.title }))],
    });
    return new File([bytes], fileName([c.name, titles.length > 3 ? 'Grades' : titles.join(' - ')].join(' - '), 'pdf'), { type: PDF });
  };

  const chip = (what, v, label, isOn) => `<button class="chip-btn ${isOn ? 'on' : ''}" data-do="${what}" data-v="${esc(v)}" aria-pressed="${isOn}">${isOn ? icon('check') : ''}${label}</button>`;
  const view = () => `<h2>${h('pdf_title')}</h2>
    <p class="ask">${h('pdf_pick')}</p>
    <div class="chips center">${c.items.map(i => chip('pdf_item', i.id, bdi(i.name), chosen.has(i.id))).join('')}${counts.map(x => chip('pdf_item', x.id, h(x.says), chosen.has(x.id))).join('')}</div>
    <p class="ask">${h('pdf_who')}</p>
    <div class="chips center">${chip('pdf_who', 'names', h('pdf_names'), names)}${chip('pdf_who', 'ids', h('pdf_ids'), !names)}</div>
    ${c.courseCode && c.department ? '' : `<button class="wide soft" data-do="pdf_details">${icon('edit')}${h('pdf_details')}</button>`}
    <button class="wide primary" data-do="pdf_save" ${chosen.size ? '' : 'disabled'}>${icon('download')}${h('pdf_save')}</button>
    ${canShare(PDF) ? `<button class="wide soft" data-do="pdf_send" ${chosen.size ? '' : 'disabled'}>${icon('share')}${h('pdf_share')}</button>` : ''}
    ${c.groupLink
    ? `<a class="wa wide ${saved ? 'next-step' : ''}" href="${esc(c.groupLink)}" target="_blank" rel="noopener">${icon('people')}<span>${h('pdf_group')}</span></a>`
    : `<button class="wide soft" data-do="pdf_group">${icon('people')}${h('pdf_add_group')}</button>`}`;

  const save = async made => { if (await saveFile(made.name, made)) { saved = true; s.set(view()); } };
  const s = sheet(view(), {
    pdf_item: b => { const v = b.dataset.v; if (!chosen.delete(v)) chosen.add(v); s.set(view()); },
    pdf_who: b => { names = b.dataset.v === 'names'; s.set(view()); },
    pdf_save: () => save(file()),
    // Closing the phone's own menu is not a failure. Where the menu is not allowed to open, the file is saved instead.
    pdf_send: async () => { const made = file(); try { await navigator.share({ files: [made] }); } catch (e) { if (e?.name !== 'AbortError') save(made); } },
    pdf_group: () => { s.close(); edit(); },
    pdf_details: () => { s.close(); edit(true); },
  });
}
