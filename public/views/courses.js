// The list of courses, and everything an assistant sets up inside one.
import { S, on, tell, t, h, esc, icon, bdi, named, listed, call, go, sheet, confirmSheet, celebrate, toast, copyText, topbar, line, empty, row, avatar, QUIET, ENGLISH_INPUT } from '../ui.js';
import { queueSync, sheetState, showTables, downloadExcel } from '../sheets.js';
import { FACULTY, KEPT_DAYS } from '../core.js';
import { standing } from '../workbook.js';
import { studentCourse } from './student.js';
import { bonusButton, bonusSheet } from './bonus.js';
import { pdfSheet } from './print.js';

export async function courses() {
  const list = await call('courses'); if (!list) return '';
  if (S.me.role === 'student') {
    return `${topbar(h('courses'))}${list.length
      ? `<div class="list">${list.map((c, i) => row({ lead: avatar(c.name), title: named(c.name), sub: listed(c.tas.map(bdi)), end: icon('next'), tag: 'a', attrs: `href="#/course/${c.id}"`, i })).join('')}</div>`
      : empty('courses', t('no_courses_student', { id: S.me.studentId }))}`;
  }

  const { invites, bin } = S.me;
  on.add = addCourse;
  on.accept = async b => {
    const id = b.dataset.id;
    if (!await call('answerInvite', { course: id, accept: true })) return S.render();
    celebrate(); queueSync(id, 300); go(`#/course/${id}`);
  };
  on.decline = async b => { await call('answerInvite', { course: b.dataset.id, accept: false }); S.render(); };
  on.restore = async b => {
    const r = await call('restoreCourse', { course: b.dataset.id });
    if (r) { celebrate(t('restored')); queueSync(r.id); }
    S.render();
  };
  const asking = invites.map(x => `<article class="who-card invite" data-tip="invite"><div class="who-head">${avatar(x.name)}<div class="grow"><h2>${bdi(x.name)}</h2><p>${h('invited_by', { name: x.from })}</p></div></div>
    <div class="two"><button class="wide soft" data-do="decline" data-id="${x.id}">${h('decline')}</button><button class="wide yes" data-do="accept" data-id="${x.id}">${icon('check')}${h('accept')}</button></div></article>`).join('');
  const gone = bin.length ? `<h2 class="section">${h('bin_title')}</h2><div class="list gone">${bin.map((c, i) => row({ lead: avatar(c.name), title: named(c.name), sub: h(c.days > 1 ? 'bin_days' : 'bin_last', { n: c.days }), end: `<button class="pill" data-do="restore" data-id="${c.id}">${icon('undo')}${h('restore')}</button>`, tag: 'div', i })).join('')}</div>` : '';
  return `${topbar(h('courses'))}${asking}${list.length ? `<div class="list">${list.map((c, i) => row({
    lead: avatar(c.name), title: named(c.name), sub: [h('n_students', { n: c.students }), c.tas > 1 ? h('n_tas', { n: c.tas }) : ''].filter(Boolean).join(' · '),
    end: icon('next'), tag: 'a', attrs: `href="#/course/${c.id}"`, i })).join('')}</div>`
    : asking ? '' : empty('courses', t('no_courses_ta'), `<button class="primary" data-do="add" data-tip="add_course">${icon('plus')}${h('add_course')}</button>`)}${gone}
    ${list.length || asking ? `<button class="fab" data-do="add" data-tip="add_course" aria-label="${h('add_course')}">${icon('plus')}</button>` : ''}`;
}

const CODE_BOX = 'required maxlength="7" dir="ltr" autocapitalize="characters" class="codebox"';
const courseFields = (c = {}) => `${line('name', t('course_name'), `required maxlength="80" ${ENGLISH_INPUT}`, c.name)}
  ${line('groupLink', t('group_link'), 'maxlength="200" dir="ltr" inputmode="url"', c.groupLink)}
  ${line('whatsapp', t('whatsapp_user'), 'maxlength="40" dir="ltr"', S.me.whatsapp)}
  <p class="hint">${h('optional_for_students')}</p>
  <details class="more"><summary>${h('sheet_details')}${icon('down')}</summary>
    ${line('courseCode', t('course_code'), `maxlength="30" ${ENGLISH_INPUT}`, c.courseCode)}
    ${line('department', t('department'), `maxlength="80" ${ENGLISH_INPUT}`, c.department)}
    ${line('faculty', t('faculty'), `maxlength="80" ${ENGLISH_INPUT}`, c.faculty ?? FACULTY)}
  </details>`;
const values = f => Object.fromEntries(['name', 'groupLink', 'whatsapp', 'courseCode', 'department', 'faculty'].map(k => [k, f.elements[k].value]));

function addCourse() {
  const s = sheet(`<h2>${h('add_course')}</h2>
    <button class="choice" data-do="fresh">${icon('plus')}<span><strong>${h('new_course')}</strong></span></button>
    <button class="choice" data-do="join">${icon('people')}<span><strong>${h('join_course')}</strong><small>${h('join_course_hint')}</small></span></button>`, {
    fresh: () => s.set(`<h2>${h('new_course')}</h2><form data-do="create">${courseFields()}<button class="primary wide">${h('create')}</button></form>`),
    join: () => s.set(`<h2>${h('join_course')}</h2><p class="muted">${h('join_course_hint')}</p><form data-do="enter">${line('code', t('code'), CODE_BOX)}<button class="primary wide">${h('join')}</button></form>`),
    create: async f => { const r = await call('createCourse', values(f)); if (r) { s.close(); celebrate(); go(`#/course/${r.id}`); } },
    enter: async f => { const r = await call('joinCourse', { code: f.elements.code.value }); if (r) { s.close(); celebrate(); queueSync(r.id, 300); go(`#/course/${r.id}`); } },
  });
}

// Who teaches the course, and two ways to bring in someone else: ask them by their ID, or give them the code.
function teamSheet(c) {
  let found = null;
  const message = t('code_message', { course: c.name, code: c.code, link: S.api.preview ? '' : location.origin }).trim();
  const team = () => `<h2>${h('course_tas')}</h2>
    <div class="list">${c.tas.map((x, i) => row({ lead: avatar(x.name), title: named(x.name), sub: bdi(x.email), end: x.me ? `<em>${h('you')}</em>` : '', tag: 'div', i })).join('')}
      ${c.invites.map((x, i) => row({ lead: avatar(x.name), title: named(x.name), sub: h('invite_waiting'), end: `<button class="round" data-do="cancel_invite" data-id="${x.user}" aria-label="${h('cancel_invite')}">${icon('x')}</button>`, tag: 'div', i: c.tas.length + i })).join('')}</div>
    <button class="wide primary" data-do="add_ta">${icon('user_add')}${h('add_ta')}</button>
    <p class="hint center or-code">${h('invite_hint')}</p>
    <button class="code-chip" data-do="copy" dir="ltr">${esc(c.code)}${icon('copy')}</button>
    <a class="wa wide" href="https://wa.me/?text=${encodeURIComponent(message)}" target="_blank" rel="noopener">${icon('chat')}<span>${h('send_code_on')}</span></a>`;
  const search = () => `<h2>${h('add_ta')}</h2><p class="muted">${h('add_ta_hint')}</p>
    <form data-do="find_ta">${line('number', t('their_staff_id'), 'required maxlength="20" dir="ltr" inputmode="numeric" class="codebox"', found?.number)}
    ${found ? '' : `<button class="primary wide">${icon('search')}${h('add_ta_find')}</button>`}</form>
    ${found ? `<div class="who-card pop-in"><div class="who-head">${avatar(found.name)}<div class="grow"><h2>${bdi(found.name)}</h2><p class="id"><bdi dir="ltr">${esc(found.number)}</bdi></p></div></div></div>
      <button class="wide primary" data-do="send_ta">${icon('send')}${h('add_ta_send')}</button>` : ''}`;
  const s = sheet(team(), {
    copy: () => copyText(c.code),
    add_ta: () => { found = null; s.set(search()); s.$('textarea').focus(); },
    // Another number after someone was found starts the search again.
    input: el => { if (found && el.name === 'number') { const typed = el.value; found = null; s.set(search()); s.$('textarea').value = typed; s.$('textarea').focus(); } },
    // Their name is read before anything is sent, as with a student's ID.
    find_ta: async f => { const number = f.elements.number.value.trim(), r = await call('findTa', { number }); if (r) { found = { ...r, number }; s.set(search()); } },
    send_ta: async () => {
      const r = await call('inviteTa', { course: c.id, number: found.number }); if (!r) return;
      if (r.fresh) c.invites.push({ user: r.user, name: r.name });
      celebrate(t('add_ta_sent', { name: r.name }));
      found = null; s.set(team());
    },
    cancel_invite: async b => { if (await call('cancelInvite', { course: c.id, user: b.dataset.id })) { c.invites = c.invites.filter(x => x.user !== b.dataset.id); s.set(team()); } },
  });
}

// Removing a course says what goes with it, and offers its file first. Only its owner removes it; anyone else leaves it.
async function dropCourse(c) {
  const gone = words => { delete sheetState[c.id]; toast(t(words)); go('#/courses'); };
  const leave = async () => {
    if (!await confirmSheet(t('leave_ask', { name: c.name }), t('leave_yes'), true) || !await call('leaveCourse', { course: c.id })) return false;
    gone('left_course'); return true;
  };
  if (!c.owner) return leave();
  const s = sheet(`<h2>${h('drop_ask', { name: c.name })}</h2>
    <p class="muted center">${h('drop_text')}</p><p class="counts">${h('drop_counts', { students: c.students.length, items: c.items.length })}</p>
    <p class="note center">${h('drop_back', { n: KEPT_DAYS })}</p>
    ${c.students.length ? `<button class="wide soft" data-do="excel">${icon('download')}${h('drop_file')}</button>` : ''}
    ${c.tas.length > 1 ? `<button class="wide soft" data-do="leave">${icon('exit')}${h('leave_only')}</button>` : ''}
    <button class="wide soft red" data-do="drop_yes">${icon('trash')}${h('drop_yes')}</button>
    <button class="wide soft" data-close>${h('cancel')}</button>`, {
    excel: () => downloadExcel(c.id),
    leave: async () => { if (await leave()) s.close(); },
    drop_yes: async () => { if (await call('dropCourse', { course: c.id })) { s.close(); gone('dropped'); } },
  });
}

export async function course(id) {
  if (S.me.role === 'student') return studentCourse(id);
  const c = await call('course', { course: id }); if (!c) return '';
  if (c.students.length && !c.synced && !sheetState[id]) queueSync(id, 800);

  on.sheet = () => showTables(id);
  on.excel = () => downloadExcel(id);
  on.pdf = () => pdfSheet(c, on.info);
  on.retry = () => { delete sheetState[id]; queueSync(id, 100); toast(t('sheet_making')); };
  on.team = () => teamSheet(c);
  on.info = () => {
    const s = sheet(`<h2>${h('course_info')}</h2><form data-do="save" data-tip="save_course">${courseFields(c)}<button class="primary wide">${h('save')}</button></form>`, {
      save: async f => { if (await call('saveCourse', { course: id, ...values(f) })) { s.close(); celebrate(); queueSync(id); S.render(); } },
    });
  };
  on.drop_course = () => dropCourse(c);

  const state = sheetState[id] || c.sheet || {};
  const link = state.url || c.sheet?.url;
  const failed = state.failed?.length ? `<p class="alert">${h('share_failed', { emails: state.failed.join(', ') })}</p>` : '';
  const sheetCard = S.api.preview || (S.status && !S.status.mail)
    ? `<button class="sheet-card" data-do="sheet">${icon('sheet')}<span class="grow"><strong>${h('sheet_title')}</strong><small>${h(S.api.preview ? 'sheet_preview' : 'sheet_off')}</small></span>${icon('next')}</button>`
    : link
      ? `<a class="sheet-card" href="${esc(link)}" target="_blank" rel="noopener">${icon('sheet')}<span class="grow"><strong>${h('sheet_open')}</strong><small>${h(c.synced ? 'sheet_synced' : 'sheet_updating')}</small></span>${icon('out')}</a>${failed}`
      : state.failedSync
        ? `<button class="sheet-card off" data-do="retry">${icon('sheet')}<span class="grow"><strong>${h('sheet_title')}</strong><small>${h('sheet_retry')}</small></span></button>`
        : `<div class="sheet-card off" data-tip="sheet_making">${icon('sheet')}<span class="grow"><strong>${h('sheet_title')}</strong><small>${h('sheet_making')}</small></span><b class="spinner"></b></div>`;
  const card = (what, name, title, hint) => `<button class="sheet-card ${what}" data-do="${what}">${icon(name)}<span class="grow"><strong>${h(title)}</strong><small>${h(hint)}</small></span>${icon('next')}</button>`;

  const step = (n, title, href) => `<a class="step" href="${href}"><b>${n}</b><strong class="grow">${h(title)}</strong>${icon('next')}</a>`;
  const action = (href, iconName, label) => `<a class="action" href="${href}">${icon(iconName, true)}<span>${h(label)}</span></a>`;
  return `${topbar(named(c.name), { back: '#/courses' })}
    <section class="hero">${avatar(c.name, 'xl')}<p>${[h('n_students', { n: c.students.length }), h('n_tas', { n: c.tas.length })].join(' · ')}</p></section>
    ${!c.students.length ? step(1, 'step_students', `#/students/${id}`) : ''}
    ${!c.items.length ? step(c.students.length ? 1 : 2, 'step_items', `#/items/${id}`) : ''}
    <div class="actions-row">${action(`#/attend/${id}`, 'check', 'attendance')}${action(`#/grade/${id}`, 'mark', 'grades')}</div>
    ${c.students.length ? `<div class="group">${sheetCard}${card('excel', 'download', 'excel_title', 'excel_hint')}${card('pdf', 'document', 'pdf_title', 'pdf_hint')}</div>` : ''}
    <div class="list">
      ${row({ ic: 'people', title: h('students'), end: `<em>${c.students.length}</em>${icon('next')}`, tag: 'a', attrs: `href="#/students/${id}"`, i: 0 })}
      ${row({ ic: 'chart', title: h('items'), end: `<em>${c.items.length}</em>${icon('next')}`, tag: 'a', attrs: `href="#/items/${id}"`, i: 1 })}
      ${row({ ic: 'user', title: h('course_tas'), end: `<em>${c.tas.length}</em>${icon('next')}`, attrs: 'data-do="team"', i: 2 })}
      ${row({ ic: 'tune', title: h('course_info'), end: icon('next'), attrs: 'data-do="info"', i: 3 })}
    </div>
    <button class="wide soft red apart" data-do="drop_course" data-tip="${c.owner ? 'drop_course' : 'leave_course'}">${icon(c.owner ? 'trash' : 'exit')}${h(c.owner ? 'drop_course' : 'leave_course')}</button>`;
}

export async function students(id) {
  const c = await call('course', { course: id }); if (!c) return '';
  const changed = async () => { queueSync(id); await S.render(); };

  on.add = async f => {
    const r = await call('addStudents', { course: id, text: f.elements.list.value }); if (!r) return;
    celebrate(t('added_n', { n: r.added + r.changed }));
    await changed();
    // What was left out stays in the box, to be fixed and added again.
    const left = [...r.foreign, ...r.bad], box = document.querySelector('textarea[name=list]');
    if (!left.length) return;
    if (box) box.value = left.join('\n');
    toast(t(r.foreign.length ? 'not_english' : 'bad_lines', { n: r.foreign.length || r.bad.length, line: (r.foreign.length ? r.foreign : r.bad)[0] }), true);
  };
  on.find = input => {
    const q = input.value.trim().toLowerCase();
    for (const el of document.querySelectorAll('[data-hay]')) el.hidden = !!q && !el.dataset.hay.includes(q);
  };
  tell.student = b => {
    // Everything as the sheet counts it, with the bonus and the minus already in each mark.
    const p = c.students.find(x => x.id === b.dataset.id), now = standing(p);
    return {
      title: p.name, text: p.id, list: [[t('attendance'), now.attended], [t('bonus'), now.left], ...c.items.filter(x => now.mark(x.id) !== null).map(x => [x.name, `${now.mark(x.id)}${x.max ? ` / ${x.max}` : ''}`]), ...(now.minus ? [[t('minus'), `−${now.minus}`]] : [])],
      copy: [[t('copy_id'), p.id], [t('copy_name'), p.name]],
    };
  };
  on.student = b => studentSheet(c, c.students.find(x => x.id === b.dataset.id), changed);

  const notes = [['order', 'add_note_1'], ['card', 'add_note_2'], ['check', 'add_note_3']].map(([name, key]) => `<li>${icon(name)}<span>${h(key)}</span></li>`).join('');
  return `${topbar(h('students'), { back: `#/course/${id}` })}
    <form data-do="add" data-tip="add_students" class="composer"><textarea name="list" dir="ltr" spellcheck="false" autocomplete="off" rows="${c.students.length ? 2 : 6}" required placeholder="${esc(t('paste_example'))}" aria-label="${h('step_students')}"></textarea><button class="primary" aria-label="${h('add')}">${icon('plus')}${h('add')}</button></form>
    <p class="hint">${h('paste_hint')}</p>
    <ul class="notes" data-tip="add_notes">${notes}</ul>
    ${c.students.length > 8 ? `<div class="search">${icon('search')}<textarea data-on="find" placeholder="${esc(t('search'))}" aria-label="${h('search')}" ${QUIET}></textarea></div>` : ''}
    <div class="list">${c.students.map((p, i) => row({ lead: avatar(p.name), title: named(p.name), sub: bdi(p.id), end: icon('edit'), attrs: `data-do="student" data-id="${esc(p.id)}" data-hay="${esc(`${p.name} ${p.id}`.toLowerCase())}"`, i: Math.min(i, 12) })).join('')}</div>`;
}

// One student: every mark open to be changed, the bonus, a way to write to them, and the way out of the course.
function studentSheet(c, p, changed) {
  // What a mark comes to, when bonus or a minus is on it.
  const sum = i => { const plus = p.gifts[i.id] || 0, now = standing(p), minus = now.off.items[i.id] || 0; return plus || minus ? `<small dir="ltr">${plus ? `<em class="up">+ ${plus}</em>` : ''}${minus ? `<em class="down">− ${minus}</em>` : ''}<span>= ${now.mark(i.id)}</span></small>` : ''; };
  const facts = () => { const now = standing(p); return [[t('attendance'), now.attended, ''], [t('bonus'), now.left, 'green'], ...(now.minus ? [[t('minus'), `−${now.minus}`, 'red']] : [])].map(([name, n, cls]) => `<span class="chip ${cls}">${esc(name)} <bdi dir="ltr">${n}</bdi></span>`).join(''); };
  const s = sheet(`<section class="hero small">${avatar(p.name, 'xl')}<h2>${bdi(p.name)}</h2><p dir="ltr">${esc(p.id)}</p></section>
    <div class="chips center" data-facts>${facts()}</div>
    <p class="hint center">${h(p.member ? 'is_member' : 'not_member')}</p>
    ${p.whatsapp ? `<a class="wa wide" href="https://wa.me/${esc(p.whatsapp)}" target="_blank" rel="noopener">${icon('chat')}<span>${h('message_student')}</span></a>` : ''}
    <h3 class="section">${h('grades')}</h3>
    ${c.items.length ? `<form data-do="save_marks"><div class="marks">${c.items.map(i => `<label class="mark-line"><span class="grow"><strong>${bdi(i.name)}</strong><span data-sum="${i.id}">${sum(i)}</span></span><span class="mark-in" dir="ltr"><textarea name="${i.id}" data-tip="mark_box" inputmode="decimal" dir="ltr" maxlength="6" placeholder="—" aria-label="${esc(i.name)}" ${QUIET}>${p.scores[i.id] ?? ''}</textarea><small class="max">${i.max ? `/ ${i.max}` : ''}</small></span></label>`).join('')}</div>
      <button class="wide primary">${h('save_marks')}</button></form><div data-bonus>${bonusButton(c, p)}</div>`
    : `<p class="muted center">${h('no_items')}</p><a class="wide soft" href="#/items/${c.id}">${h('step_items')}</a>`}
    <button class="wide soft red apart" data-do="remove" data-tip="remove_student">${icon('trash')}${h('remove_student')}</button>
    ${p.member ? `<button class="link" data-do="unlink">${h('not_theirs')}</button>` : ''}`, {
    save_marks: async f => {
      const typed = c.items.map(i => [i.id, f.elements[i.id].value.trim()]).filter(([item, v]) => v !== String(p.scores[item] ?? ''));
      if (!typed.length) return s.close();
      const r = await call('saveScores', { course: c.id, student: p.id, scores: Object.fromEntries(typed) });
      if (!r) { f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake'); return; }
      s.close(); celebrate(p.name); await changed();
      if (r.back) toast(t('bonus_returned', { n: r.back }));
    },
    // Only what the bonus changes is drawn again, so marks that are typed and not saved yet stay.
    bonus_put: () => bonusSheet(c, p, () => {
      for (const i of c.items) s.$(`[data-sum="${i.id}"]`).innerHTML = sum(i);
      s.$('[data-facts]').innerHTML = facts(); s.$('[data-bonus]').innerHTML = bonusButton(c, p);
      queueSync(c.id);
    }),
    unlink: async () => {
      if (!await confirmSheet(t('reset_ask', { name: p.name }), t('reset_account'), true)) return;
      if (await call('unlink', { course: c.id, student: p.id })) { s.close(); toast(t('reset_done')); S.render(); }
    },
    remove: async () => {
      if (!await confirmSheet(t('remove_ask', { name: p.name }), t('remove_student'), true)) return;
      if (await call('removeStudent', { course: c.id, student: p.id })) { s.close(); await changed(); }
    },
  });
}

// Naming a grade item, saying what it is out of, or deleting it: from its own page, or from a long press where marks are entered.
export function editItem(c, item, done = S.render) {
  const s = sheet(`<h2>${h(item.id ? 'edit_item' : 'add_item')}</h2><form data-do="save" data-tip="save_item">
    ${line('name', t('item_name'), `required maxlength="40" ${ENGLISH_INPUT}`, item.name)}
    ${line('max', t('item_max'), 'inputmode="decimal" maxlength="6" dir="ltr"', item.max)}
    <button class="primary wide">${h('save')}</button></form>
    ${item.id ? `<button class="wide soft red" data-do="remove" data-tip="remove_item">${icon('trash')}${h('delete')}</button>` : ''}`, {
    save: async f => { if (await call('saveItem', { course: c.id, item: item.id, name: f.elements.name.value, max: f.elements.max.value })) { s.close(); celebrate(); queueSync(c.id); done(); } },
    remove: async () => {
      if (!await confirmSheet(t('remove_item_ask', { name: item.name }), t('delete'), true)) return;
      if (await call('removeItem', { course: c.id, item: item.id })) { s.close(); queueSync(c.id); done(); }
    },
  });
  s.$(`textarea[name=${item.name ? 'max' : 'name'}]`).focus();
}
// What a long press on an item says: what it is out of, how many have a mark, and the way to change it.
export const itemFacts = (c, x, done) => ({ title: x.name, text: x.max ? t('out_of', { n: x.max }) : t('no_max'), list: [[t('recorded'), `${c.students.filter(p => p.scores[x.id] !== undefined).length} / ${c.students.length}`]], acts: [[t('edit_item'), () => editItem(c, x, done)]] });

const PRESETS = ['p_quiz1', 'p_quiz2', 'p_quiz3', 'p_practical', 'p_assignment', 'p_project', 'p_midterm', 'p_final'];
export async function items(id) {
  const c = await call('course', { course: id }); if (!c) return '';
  tell.item = b => itemFacts(c, c.items.find(x => x.id === b.dataset.id));
  on.preset = b => editItem(c, { name: b.dataset.v });
  on.custom = () => editItem(c, {});
  on.item = b => editItem(c, c.items.find(x => x.id === b.dataset.id));
  const unused = PRESETS.map(k => t(k)).filter(name => !c.items.some(i => i.name === name));
  return `${topbar(h('items'), { back: `#/course/${id}` })}
    <div class="list">${c.items.map((x, i) => row({ title: named(x.name), end: `<em>${h(x.max ? 'out_of' : 'no_max', { n: x.max })}</em>${icon('edit')}`, attrs: `data-do="item" data-id="${x.id}"`, i })).join('')}</div>
    <h2 class="section">${h('quick_add')}</h2>
    <div class="chips big">${unused.map((name, i) => `<button class="chip-btn" style="--i:${i}" data-do="preset" data-v="${esc(name)}">${icon('plus')}${bdi(name)}</button>`).join('')}<button class="chip-btn line" data-do="custom">${icon('edit')}${h('other_item')}</button></div>`;
}
