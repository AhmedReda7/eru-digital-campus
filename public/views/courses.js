// The list of courses, and everything an assistant sets up inside one.
import { S, on, tell, t, h, esc, icon, bdi, listed, call, go, sheet, confirmSheet, celebrate, toast, copyText, topbar, field, empty, row, avatar, $, ENGLISH_INPUT } from '../ui.js';
import { queueSync, sheetState, showTables, downloadExcel } from '../sheets.js';
import { FACULTY, termOf, totals } from '../core.js';
import { taken, less } from '../workbook.js';
import { studentCourse } from './student.js';

export async function courses() {
  const list = await call('courses'); if (!list) return '';
  if (S.me.role === 'student') {
    on.ask = askToJoin;
    const card = (c, i) => row(c.requested
      ? { lead: avatar(c.name), title: bdi(c.name), sub: h('ask_waiting'), end: icon('clock'), tag: 'div', i }
      : { lead: avatar(c.name), title: bdi(c.name), sub: c.confirmed ? listed(c.tas.map(bdi)) : h('waiting_ta'), end: icon(c.confirmed ? 'next' : 'lock'), tag: 'a', attrs: `href="#/course/${c.id}"`, i });
    return `${topbar(h('courses'))}${list.length ? `<div class="list">${list.map(card).join('')}</div><button class="wide soft" data-do="ask">${icon('plus')}${h('ask_join')}</button>`
      : empty('courses', t('no_courses_student'), `<button class="primary" data-do="ask">${icon('plus')}${h('ask_join')}</button>`)}`;
  }

  on.add = addCourse;
  return `${topbar(h('courses'))}${list.length ? `<div class="list">${list.map((c, i) => row({
    lead: avatar(c.name), title: bdi(c.name), sub: [h('n_students', { n: c.students }), c.tas > 1 ? h('n_tas', { n: c.tas }) : ''].filter(Boolean).join(' · '),
    end: c.waiting ? `<b class="badge">${c.waiting}</b>` : icon('next'), tag: 'a', attrs: `href="#/course/${c.id}"`, i })).join('')}</div>`
    : empty('courses', t('no_courses_ta'), `<button class="primary" data-do="add" data-tip="add_course">${icon('plus')}${h('add_course')}</button>`)}
    ${list.length ? `<button class="fab" data-do="add" data-tip="add_course" aria-label="${h('add_course')}">${icon('plus')}</button>` : ''}`;
}

// For a student who joined late: the course's code, and the request goes to its assistants.
function askToJoin() {
  const s = sheet(`<h2>${h('ask_title')}</h2><p class="muted">${h('ask_hint')}</p>
    <form data-do="send">${field('code', t('code'), 'required maxlength="6" dir="ltr" autocapitalize="characters" autocomplete="off" class="codebox"')}
    <p class="hint center">${h('ask_sends', { name: S.me.name, id: S.me.studentId })}</p>
    <button class="primary wide">${icon('send')}${h('ask_send')}</button></form>`, {
    send: async f => {
      const r = await call('requestJoin', { code: f.elements.code.value }); if (!r) return;
      s.close();
      if (r.listed) { toast(t('ask_listed')); return go(`#/course/${r.id}`); }
      celebrate(t('ask_sent')); S.render();
    },
  });
}

const courseFields = (c = {}) => {
  const english = (name, label, value, max = 30) => field(name, t(label), `maxlength="${max}" ${ENGLISH_INPUT} value="${esc(value)}"`);
  return `${field('name', t('course_name'), `required maxlength="80" ${ENGLISH_INPUT} value="${esc(c.name || '')}"`)}
  ${field('groupLink', t('group_link'), `maxlength="200" dir="ltr" inputmode="url" value="${esc(c.groupLink || '')}"`)}
  ${field('whatsapp', t('whatsapp_user'), `maxlength="40" dir="ltr" autocapitalize="off" value="${esc(c.whatsapp || '')}"`)}
  <p class="hint">${h('optional_for_students')}</p>
  <details class="more"><summary>${h('sheet_details')}${icon('down')}</summary>
    ${english('courseCode', 'course_code', c.courseCode || '')}
    ${english('section', 'section_no', c.section || '')}
    ${english('department', 'department', c.department || '', 80)}
    ${english('faculty', 'faculty', c.faculty ?? FACULTY, 80)}
    ${english('term', 'term', c.term ?? termOf(Date.now()))}
  </details>`;
};
const values = f => Object.fromEntries(['name', 'groupLink', 'whatsapp', 'courseCode', 'section', 'department', 'faculty', 'term'].map(k => [k, f.elements[k].value]));

function addCourse() {
  const s = sheet(`<h2>${h('add_course')}</h2>
    <button class="choice" data-do="fresh"><i>${icon('plus')}</i><span><strong>${h('new_course')}</strong></span></button>
    <button class="choice alt" data-do="join"><i>${icon('people')}</i><span><strong>${h('join_course')}</strong><small>${h('join_course_hint')}</small></span></button>`, {
    fresh: () => s.set(`<h2>${h('new_course')}</h2><form data-do="create">${courseFields()}<button class="primary wide">${h('create')}</button></form>`),
    join: () => s.set(`<h2>${h('join_course')}</h2><p class="muted">${h('join_course_hint')}</p><form data-do="enter">${field('code', t('code'), 'required maxlength="7" dir="ltr" autocapitalize="characters" autocomplete="off" class="codebox"')}<button class="primary wide">${h('join')}</button></form>`),
    create: async f => { const r = await call('createCourse', values(f)); if (r) { s.close(); celebrate(); go(`#/course/${r.id}`); } },
    enter: async f => { const r = await call('joinCourse', { code: f.code.value }); if (r) { s.close(); celebrate(); queueSync(r.id, 300); go(`#/course/${r.id}`); } },
  });
}

export async function course(id) {
  if (S.me.role === 'student') return studentCourse(id);
  const c = await call('course', { course: id }); if (!c) return '';
  const waiting = c.students.filter(p => p.status === 'waiting').length + c.requests.length;
  if (c.students.length && !c.synced && !sheetState[id]) queueSync(id, 800);

  on.sheet = () => showTables(id);
  on.excel = () => downloadExcel(id);
  on.retry = () => { delete sheetState[id]; queueSync(id, 100); toast(t('sheet_making')); };
  on.team = () => {
    sheet(`<h2>${h('course_tas')}</h2><div class="list">${c.tas.map((x, i) => row({ lead: avatar(x.name), title: bdi(x.name), sub: bdi(x.email), tag: 'div', i })).join('')}</div>
      <p class="muted">${h('invite_hint')}</p><button class="code-chip" data-do="copy" dir="ltr">${esc(c.code)}${icon('copy')}</button>`, { copy: () => copyText(c.code) });
  };
  on.info = () => {
    const s = sheet(`<h2>${h('course_info')}</h2><form data-do="save" data-tip="save_course">${courseFields(c)}<button class="primary wide">${h('save')}</button></form>`, {
      save: async f => { if (await call('saveCourse', { course: id, ...values(f) })) { s.close(); celebrate(); queueSync(id); S.render(); } },
    });
  };

  const state = sheetState[id] || c.sheet || {};
  const link = state.url || c.sheet?.url;
  const failed = state.failed?.length ? `<p class="alert">${h('share_failed', { emails: state.failed.join(', ') })}</p>` : '';
  const sheetCard = !c.students.length ? '' : S.api.preview
    ? `<button class="sheet-card" data-do="sheet"><i>${icon('eye')}</i><span class="grow"><strong>${h('sheet_title')}</strong><small>${h('sheet_preview')}</small></span>${icon('next')}</button>`
    : S.status && !S.status.mail
      ? `<button class="sheet-card off" data-do="sheet"><i>${icon('eye')}</i><span class="grow"><strong>${h('sheet_title')}</strong><small>${h('sheet_off')}</small></span>${icon('next')}</button>`
      : link
        ? `<a class="sheet-card ready" href="${esc(link)}" target="_blank" rel="noopener"><i>${icon('sheet')}</i><span class="grow"><strong>${h('sheet_open')}</strong><small>${h(c.synced ? 'sheet_synced' : 'sheet_updating')}</small></span>${icon('link')}</a>${failed}`
        : state.failedSync
          ? `<button class="sheet-card off" data-do="retry"><i>${icon('sheet')}</i><span class="grow"><strong>${h('sheet_title')}</strong><small>${h('sheet_retry')}</small></span></button>`
          : `<div class="sheet-card busy" data-tip="sheet_making"><i>${icon('sheet')}</i><span class="grow"><strong>${h('sheet_title')}</strong><small>${h('sheet_making')}</small></span><b class="spinner"></b></div>`;

  const excelCard = !c.students.length ? '' : `<button class="sheet-card ready" data-do="excel"><i>${icon('download')}</i><span class="grow"><strong>${h('excel_title')}</strong><small>${h('excel_hint')}</small></span></button>`;

  const step = (n, iconName, title, href) => `<a class="step" href="${href}"><b>${n}</b><span class="grow"><strong>${h(title)}</strong></span>${icon(iconName)}</a>`;
  const action = (href, iconName, label, cls) => `<a class="action ${cls}" href="${href}"><i>${icon(iconName)}</i><span>${h(label)}</span></a>`;
  return `${topbar(bdi(c.name), { back: '#/courses' })}
    <section class="hero">${avatar(c.name, 'xl')}<p>${[h('n_students', { n: c.students.length }), h('n_tas', { n: c.tas.length })].join(' · ')}</p></section>
    ${!c.students.length ? step(1, 'people', 'step_students', `#/students/${id}`) : ''}
    ${!c.items.length ? step(c.students.length ? 1 : 2, 'chart', 'step_items', `#/items/${id}`) : ''}
    <div class="actions-row">${action(`#/attend/${id}`, 'check', 'attendance', 'g1')}${action(`#/grade/${id}`, 'edit', 'grades', 'g2')}</div>
    ${sheetCard}
    ${excelCard}
    ${waiting ? `<a class="notice" href="#/students/${id}"><b class="badge">${waiting}</b><span class="grow">${h('accounts_waiting')}</span>${icon('next')}</a>` : ''}
    <div class="list">
      ${row({ lead: `<i class="bubble b1">${icon('people')}</i>`, title: h('students'), end: `<em>${c.students.length}</em>${icon('next')}`, tag: 'a', attrs: `href="#/students/${id}"`, i: 0 })}
      ${row({ lead: `<i class="bubble b2">${icon('chart')}</i>`, title: h('items'), end: `<em>${c.items.length}</em>${icon('next')}`, tag: 'a', attrs: `href="#/items/${id}"`, i: 1 })}
      ${row({ lead: `<i class="bubble b3">${icon('user')}</i>`, title: h('course_tas'), end: `<em>${c.tas.length}</em>${icon('next')}`, attrs: 'data-do="team"', i: 2 })}
      ${row({ lead: `<i class="bubble b4">${icon('send')}</i>`, title: h('course_info'), end: icon('next'), attrs: 'data-do="info"', i: 3 })}
    </div>`;
}

export async function students(id) {
  const c = await call('course', { course: id }); if (!c) return '';
  const waiting = c.students.filter(p => p.status === 'waiting');
  const chip = p => p.status === 'ok' ? `<span class="chip green">${icon('check')}</span>` : p.status === 'waiting' ? `<span class="chip amber">${h('waiting_chip')}</span>` : '';
  const changed = async () => { queueSync(id); await S.render(); };
  const answer = async (student, accept) => {
    const asked = c.requests.find(x => x.id === student);
    if (!await call('answerRequest', { course: id, student, accept })) return;
    if (!accept) return S.render();
    celebrate(t('request_added', { name: asked.name }));
    await changed();
  };
  on.accept = b => answer(b.dataset.id, true);
  on.reject = b => answer(b.dataset.id, false);
  on.code = () => copyText(c.studentCode);

  on.add = async f => {
    const r = await call('addStudents', { course: id, text: f.list.value }); if (!r) return;
    celebrate(t('added_n', { n: r.added + r.changed }));
    await changed();
    // What was left out stays in the box, to be fixed and added again.
    const left = [...r.foreign, ...r.bad], box = $('textarea[name=list]');
    if (!left.length) return;
    if (box) box.value = left.join('\n');
    toast(t(r.foreign.length ? 'not_english' : 'bad_lines', { n: r.foreign.length || r.bad.length, line: (r.foreign.length ? r.foreign : r.bad)[0] }), true);
  };
  on.find = input => {
    const q = input.value.trim().toLowerCase();
    for (const el of document.querySelectorAll('[data-hay]')) el.hidden = !!q && !el.dataset.hay.includes(q);
  };
  on.all = async () => {
    if (!await confirmSheet(t('confirm_all_ask', { names: listed(waiting.slice(0, 5).map(p => `${p.name} (${p.email})`)), n: waiting.length }), t('confirm_all'))) return;
    if (await call('confirm', { course: id, student: 'all' })) { celebrate(); S.render(); }
  };
  tell.student = b => {
    // Everything as the sheet counts it, with a minus already off the mark it was taken from.
    const p = c.students.find(x => x.id === b.dataset.id), all = totals(p.weeks), off = taken(p.weeks);
    return {
      title: p.name, text: p.id, list: [[t('attendance'), less(all.attended, off.attendance)], [t('bonus'), all.bonus - off.bonus], ...c.items.filter(x => p.scores[x.id] !== undefined).map(x => [x.name, `${less(p.scores[x.id], off.items[x.id] || 0)}${x.max ? ` / ${x.max}` : ''}`]), ...(all.minus ? [[t('minus'), `−${all.minus}`]] : [])],
      copy: [[t('copy_id'), p.id], [t('copy_name'), p.name]],
    };
  };
  on.student = b => {
    const p = c.students.find(x => x.id === b.dataset.id);
    const s = sheet(`<section class="hero small">${avatar(p.name, 'xl')}<h2>${bdi(p.name)}</h2><p dir="ltr">${esc(p.id)}</p></section>
      ${p.status === 'waiting' ? `<p class="note">${h('registered_as', { name: p.registered, email: p.email })}</p><button class="wide primary" data-do="ok" data-tip="ok_account">${h('confirm_account')}</button>` : ''}
      ${p.status === 'none' ? `<p class="muted center">${h('no_account_yet')}</p>` : `<button class="wide soft" data-do="unlink">${h('reset_account')}</button>`}
      <button class="wide soft red" data-do="remove" data-tip="remove_student">${icon('trash')}${h('remove_student')}</button>`, {
      ok: async () => { if (await call('confirm', { course: id, student: p.id })) { s.close(); celebrate(); S.render(); } },
      unlink: async () => {
        if (!await confirmSheet(t('reset_ask', { name: p.name }), t('reset_account'), true)) return;
        const r = await call('unlink', { course: id, student: p.id });
        if (r) { s.close(); toast(t(r.kept ? 'reset_kept' : 'reset_done'), r.kept); S.render(); }
      },
      remove: async () => {
        if (!await confirmSheet(t('remove_ask', { name: p.name }), t('remove_student'), true)) return;
        if (await call('removeStudent', { course: id, student: p.id })) { s.close(); await changed(); }
      },
    });
  };

  const asks = c.requests.map(r => `<div class="who-card request"><div class="who-head">${avatar(r.name)}<div class="grow"><h2>${bdi(r.name)}</h2><p class="id"><bdi dir="ltr">${esc(r.id)}</bdi></p><small><bdi dir="ltr">${esc(r.email)}</bdi></small></div></div>
    <div class="two"><button class="wide soft red" data-do="reject" data-id="${esc(r.id)}">${h('reject')}</button><button class="wide primary" data-do="accept" data-id="${esc(r.id)}">${icon('check')}${h('accept_add')}</button></div></div>`).join('');

  return `${topbar(h('students'), { back: `#/course/${id}` })}
    ${asks ? `<h2 class="section">${h('requests')}</h2>${asks}` : ''}
    <form data-do="add" data-tip="add_students" class="composer"><textarea name="list" dir="ltr" spellcheck="false" rows="${c.students.length ? 2 : 6}" required placeholder="${esc(t('paste_example'))}" aria-label="${h('step_students')}"></textarea><button class="primary" aria-label="${h('add')}">${icon('plus')}${h('add')}</button></form>
    <p class="hint">${h('paste_hint')}</p>
    ${row({ lead: `<i class="bubble b2">${icon('send')}</i>`, title: `<bdi class="course-code" dir="ltr">${esc(c.studentCode)}</bdi>`, sub: h('request_code'), end: icon('copy'), attrs: 'data-do="code"' })}
    ${waiting.length ? `<div class="notice"><b class="badge">${waiting.length}</b><span class="grow">${h('accounts_waiting')}</span><button class="pill solid" data-do="all">${h('confirm_all')}</button></div>` : ''}
    ${c.students.length > 8 ? `<label class="search">${icon('search')}<input type="search" data-on="find" placeholder="${esc(t('search'))}" aria-label="${h('search')}"></label>` : ''}
    <div class="list">${c.students.map((p, i) => row({ lead: avatar(p.name), title: bdi(p.name), sub: bdi(p.id), end: chip(p), attrs: `data-do="student" data-id="${esc(p.id)}" data-hay="${esc(`${p.name} ${p.id}`.toLowerCase())}"`, i: Math.min(i, 12) })).join('')}</div>`;
}

const PRESETS = ['p_quiz1', 'p_quiz2', 'p_quiz3', 'p_practical', 'p_assignment', 'p_project', 'p_midterm', 'p_final'];
export async function items(id) {
  const c = await call('course', { course: id }); if (!c) return '';
  const edit = item => {
    const s = sheet(`<h2>${item.id ? h('edit_item') : h('add_item')}</h2><form data-do="save" data-tip="save_item">
      ${field('name', t('item_name'), `required maxlength="40" ${ENGLISH_INPUT} value="${esc(item.name || '')}"`)}
      ${field('max', t('item_max'), `inputmode="decimal" maxlength="6" dir="ltr" value="${esc(item.max ?? '')}"`)}
      <button class="primary wide">${h('save')}</button></form>
      ${item.id ? `<button class="wide soft red" data-do="remove" data-tip="remove_item">${icon('trash')}${h('delete')}</button>` : ''}`, {
      save: async f => { if (await call('saveItem', { course: id, item: item.id, name: f.elements.name.value, max: f.max.value })) { s.close(); celebrate(); queueSync(id); S.render(); } },
      remove: async () => {
        if (!await confirmSheet(t('remove_item_ask', { name: item.name }), t('delete'), true)) return;
        if (await call('removeItem', { course: id, item: item.id })) { s.close(); queueSync(id); S.render(); }
      },
    });
    s.$(item.name ? 'input[name=max]' : 'input[name=name]')?.focus();
  };
  tell.item = b => { const x = c.items.find(y => y.id === b.dataset.id); return { title: x.name, list: [...(x.max ? [[t('full_mark'), x.max]] : []), [t('recorded'), `${c.students.filter(p => p.scores[x.id] !== undefined).length} / ${c.students.length}`]] }; };
  on.preset = b => edit({ name: b.dataset.v });
  on.custom = () => edit({});
  on.item = b => edit(c.items.find(x => x.id === b.dataset.id));
  const unused = PRESETS.map(k => t(k)).filter(name => !c.items.some(i => i.name === name));
  return `${topbar(h('items'), { back: `#/course/${id}` })}
    <div class="list">${c.items.map((x, i) => row({ lead: `<i class="bubble b${(i % 4) + 1}">${icon('chart')}</i>`, title: bdi(x.name), sub: x.max ? h('out_of', { n: x.max }) : '', end: icon('edit'), attrs: `data-do="item" data-id="${x.id}"`, i })).join('')}</div>
    <h2 class="section">${h('quick_add')}</h2>
    <div class="chips big">${unused.map((name, i) => `<button class="chip-btn" style="--i:${i}" data-do="preset" data-v="${esc(name)}">${icon('plus')}${bdi(name)}</button>`).join('')}<button class="chip-btn dashed" data-do="custom">${icon('edit')}${h('other_item')}</button></div>`;
}
