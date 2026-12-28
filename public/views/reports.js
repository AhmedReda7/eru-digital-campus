import { S, on, t, h, stamp, day, call, card, empty, bdi, esc, icon, exportRows, exportButtons } from '../ui.js';

// One table per report; the same rows feed printing (PDF) and Excel.
export async function report(arg) {
  const [cid, what = 'all'] = arg;
  const d = await call('gradebook', { course: cid }); if (!d) return '';
  const total = s => Math.round(s.scores.reduce((a, v) => a + (v || 0), 0) * 100) / 100;
  const max = d.items.reduce((a, i) => a + i.max, 0);
  let name, headRow, rows, drafts = false;
  const item = d.items.find(i => i.id === what);
  if (item) {
    const k = d.items.indexOf(item); name = item.name; drafts = !item.published;
    headRow = ['ID', t('name'), t('section'), t('score'), t('max')];
    rows = d.students.map(s => [s.id, s.name, s.section, s.scores[k], item.max]);
  } else if (what === 'att') {
    name = t('attendance_report'); headRow = ['ID', t('name'), t('section'), t('absent')];
    rows = d.students.map(s => [s.id, s.name, s.section, s.absences]);
  } else if (/^w\d$/.test(what)) {
    const lv = Number(what[1]); name = t('warning_n', { n: lv }); headRow = ['ID', t('name'), t('section'), t('absent')];
    rows = d.students.filter(s => d.thresholds.filter(n => s.absences >= n).length === lv).map(s => [s.id, s.name, s.section, s.absences]);
  } else if (what.startsWith('s-')) {
    const s = d.students.find(x => x.id === what.slice(2)); if (!s) return card(empty());
    name = `${s.name} · ${s.id}`; drafts = d.items.some(i => !i.published); headRow = [t('item'), t('score'), t('max')];
    rows = [...d.items.map((i, k) => [i.name, s.scores[k], i.max]), [t('total'), total(s), max], [t('absent'), s.absences, '']];
  } else {
    name = t('all_grades'); drafts = d.items.some(i => !i.published);
    headRow = ['ID', t('name'), t('section'), ...d.items.map(i => `${i.name} /${i.max}`), `${t('total')} /${max}`];
    rows = d.students.map(s => [s.id, s.name, s.section, ...s.scores, total(s)]);
  }
  const sections = [...new Set(d.students.map(s => s.section))].join('، ');
  on.xlsx = () => exportRows(`${d.course} - ${name}`, [headRow, ...rows]);
  on.back = () => history.back();
  return `<div class="row noprint toolbar"><button data-do="back">${h('back')}</button>${S.api.limited ? '' : `<button class="primary" data-do="print">${icon('print')}${h('pdf')}</button>`}${exportButtons()}</div>
  <article class="paper"><header><div><b>ERU ONE</b><small>${h('report_by')}</small></div><span class="seal">${h('confidential')}</span></header>
  <h1>${bdi(name)}</h1><dl><dt>${h('course_name')}</dt><dd>${bdi(d.course)}</dd>${d.term ? `<dt>${h('term')}</dt><dd>${bdi(d.term)}</dd>` : ''}<dt>${h('section')}</dt><dd>${bdi(sections)}</dd><dt>${h('generated')}</dt><dd>${esc(stamp(Date.now()))} · ${bdi(S.me.name)}</dd></dl>
  ${drafts ? `<p class="warn">${h('has_drafts')}</p>` : ''}
  <div class="scroll"><table><thead><tr>${headRow.map(v => `<th>${bdi(v)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(v => `<td>${bdi(v ?? '—')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
  ${rows.length ? `<p class="muted">${h('rows_n', { n: rows.length })}</p>` : empty()}<div class="signs"><span>${h('sign_ta')}</span><span>${h('sign_prof')}</span></div></article>`;
}
