// A PDF of marks: the assistant picks what goes in it, saves it, and sends it to the course's WhatsApp group.
import { S, h, store, esc, icon, bdi, sheet } from '../ui.js';
import { NAME } from '../core.js';
import { standing, titled, lecturesOf } from '../workbook.js';
import { saveFile, fileName, canShare } from '../files.js';
import { marksPdf, STYLES } from '../pdf.js';

const PDF = 'application/pdf';
const today = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', dateStyle: 'long' }).format(Date.now());

// A style as it will look: its own colours on a page the size of a stamp.
const rgb = v => `rgb(${v.split(' ').map(x => Math.round(x * 255)).join()})`;
function stamp({ ink, main, title, fill, rule, head, top, grid }) {
  const box = (x, y, w, tall, color, r = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${tall}" rx="${r}" fill="${rgb(color)}"/>`, rows = [0, 1, 2, 3, 4];
  return `<svg viewBox="0 0 72 96" aria-hidden="true"><rect width="72" height="96" fill="#fff"/>${top.map((c, i) => box(0, i * 1.6, 72, 1.6, c)).join('')}${box(8, 11, 24, 2.4, main)}${box(8, 18, 36, 4.5, ink, 1)}${box(8, 26, 20, 2.4, title)}${fill ? box(8, 33, 56, 11, fill, 2) : box(8, 33, 56, .6, rule) + box(8, 44, 56, .6, rule)}
    ${head ? box(8, 49, 56, 8, head, 1.5) : box(8, 49, 56, 1, ink) + box(8, 56.5, 56, 1, ink) + box(12, 52, 10, 2.2, ink) + box(50, 52, 9, 2.2, ink)}${rows.map(i => `${fill && i % 2 ? box(8, 57 + i * 6.4, 56, 6.4, fill) : ''}${box(12, 59.4 + i * 6.4, 8, 1.8, ink)}${box(26, 59.4 + i * 6.4, 18, 1.8, rule)}${box(52, 59.4 + i * 6.4, 5, 1.8, ink)}${box(8, 63.2 + i * 6.4, 56, .4, rule)}`).join('')}${grid ? [8, 23, 47, 63.6].map(x => box(x, 49, .4, 40.4, rule)).join('') : ''}</svg>`;
}

// `edit` opens the page where the course's details and its group's link are written, with the details in sight when it is given true.
export function pdfSheet(c, edit) {
  const marked = c.items.filter(i => c.students.some(p => p.scores[i.id] !== undefined));
  const chosen = new Set([(marked.at(-1) || c.items[0])?.id ?? 'attendance']);   // what was recorded last is the likeliest wish
  let names = true, saved = false, style = Object.hasOwn(STYLES, store.get('pdf_style')) ? store.get('pdf_style') : 'color';
  // Who came: to the sections, and for a doctor to the lectures as well, which are theirs to show.
  const counts = [...(S.me.doctor ? [{ id: 'lectures', title: 'Lectures', says: 'lecture_attendance', of: lecturesOf }] : []), { id: 'attendance', title: S.me.doctor ? 'Sections' : 'Attendance', says: S.me.doctor ? 'section_attendance' : 'attendance', of: (p, now) => now.attended },
    ...(c.best ? [{ id: 'best', title: c.best.n === 1 ? 'Best quiz' : `Best ${c.best.n} quizzes`, says: 'best_total', of: (p, now) => now.quizzes }] : [])];
  const doctors = c.tas.filter(x => x.doctor), tas = c.tas.filter(x => !x.doctor);

  const file = () => {
    const items = c.items.filter(i => chosen.has(i.id)), came = counts.filter(x => chosen.has(x.id));
    const titles = [...items.map(i => i.name), ...came.map(x => x.title)];
    const rows = c.students.map(p => { const now = standing(p, c.best); return { id: p.id, name: p.name, marks: [...items.map(i => now.mark(i.id)), ...came.map(x => x.of(p, now))] }; });
    const bytes = marksPdf({
      university: NAME, course: c.name, code: c.courseCode, title: titles.join(', '), date: today(), names, rows, style,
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
    <p class="ask">${h('pdf_style')}</p>
    <div class="pdf-looks">${Object.keys(STYLES).map(k => `<button data-do="pdf_style" data-v="${k}" aria-pressed="${k === style}">${stamp(STYLES[k])}<span>${k === style ? icon('check') : ''}${h(`pdf_${k}`)}</span></button>`).join('')}</div>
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
    pdf_style: b => { style = b.dataset.v; store.set('pdf_style', style); s.set(view()); },
    pdf_save: () => save(file()),
    // Closing the phone's own menu is not a failure. Where the menu is not allowed to open, the file is saved instead.
    pdf_send: async () => { const made = file(); try { await navigator.share({ files: [made] }); } catch (e) { if (e?.name !== 'AbortError') save(made); } },
    pdf_group: () => { s.close(); edit(); },
    pdf_details: () => { s.close(); edit(true); },
  });
}
