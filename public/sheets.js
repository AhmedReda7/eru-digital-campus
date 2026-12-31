// Keeps the Google sheet of a course in step, a moment after the last change.
import { S, t, esc, icon, sheet, copyText, call } from './ui.js';
import { sheetData } from './core.js';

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

// The same rows the Google sheet gets, built from what the assistant already has on screen.
export function tables(c) {
  const course = { id: c.id, rev: 0, name: c.name, tas: c.tas.map(x => x.id), items: c.items,
    students: c.students.map(({ id, name }) => ({ id, name })),
    att: Object.fromEntries(c.students.map(p => [p.id, p.weeks])),
    scores: Object.fromEntries(c.items.map(i => [i.id, Object.fromEntries(c.students.filter(p => p.scores[i.id] !== undefined).map(p => [p.id, p.scores[i.id]]))])) };
  return sheetData({ users: c.tas }, course, (key, vars) => t(key, vars)).tabs;
}

export function showTables(c) {
  const tabs = tables(c);
  const html = n => `<div class="segmented">${tabs.map((tab, i) => `<button data-do="tab" data-n="${i}" class="${i === n ? 'on' : ''}">${esc(tab.name)}</button>`).join('')}</div>
    <div class="table-scroll" tabindex="0"><table><thead><tr>${tabs[n].header.map(x => `<th><bdi>${esc(x)}</bdi></th>`).join('')}</tr></thead><tbody>${tabs[n].rows.map(r => `<tr>${r.map(x => `<td><bdi>${esc(x)}</bdi></td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <button class="wide soft" data-do="copy" data-n="${n}">${icon('copy')}${esc(t('copy_table'))}</button>`;
  const s = sheet(html(0), {
    tab: b => s.set(html(Number(b.dataset.n))),
    copy: b => { const tab = tabs[Number(b.dataset.n)]; copyText([tab.header, ...tab.rows].map(r => r.join('\t')).join('\n')); },
  });
}

export async function openTables(id) {
  const c = await call('course', { course: id });
  if (c) showTables(c);
}
