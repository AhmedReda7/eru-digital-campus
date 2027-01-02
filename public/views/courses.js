// The list of courses, and everything that whoever teaches one sets up inside it. A doctor has the same pages, with less on them.
import { S, on, tell, t, h, esc, icon, bdi, named, listed, howMany, call, oops, go, sheet, closeSheets, confirmSheet, celebrate, toast, copyText, topbar, line, empty, ring, row, card, avatar, courseTile, searchBox, ENGLISH_INPUT } from '../ui.js';
import { downloadExcel } from '../files.js';
import { joinLink } from '../join.js';
import { eng } from '../util.js';
import { contactPicker, toggleWay, waysIn, waysNamed } from '../contact.js';
import { FACULTY, KEPT_DAYS, STUDENTS } from '../core.js';
import { standing, lecturesOf } from '../workbook.js';
import { photoButton, photoSheet } from '../photo.js';
import { studentCourse, nextCheer } from './student.js';
import { detailsSheet } from './details.js';
import { pdfSheet } from './print.js';
import { timesCards } from './times.js';
import { greeting } from './schedule.js';
import { codesSheet } from '../codes.js';
import { fromFile } from './upload.js';
import { bestCard, bestSheet } from './best.js';

const codeOf = code => code ? `<bdi dir="ltr">${esc(code)}</bdi>` : '';
// A few facts on a line. Where it is too short, it breaks between two of them, never inside one.
const facts = (...parts) => parts.filter(Boolean).map(x => x.replace(/ (?![^<]*>)/g, '\u00a0')).join(' · ');

export async function courses() {
  const list = await call('courses'); if (!list) return '';
  if (S.me.role === 'student') {
    nextCheer();
    return `${topbar(h('courses'))}${list.length
      ? `<div class="list cards">${list.map((c, i) => row({ lead: courseTile(c.name, '', c.photo), title: named(c.name), sub: listed(c.tas.map(x => bdi(eng(x)))), end: icon('next'), tag: 'a', attrs: `href="#/course/${c.id}"`, i })).join('')}</div>`
      : empty('courses', t('no_courses_student', { id: S.me.studentId }))}`;
  }

  const { invites, bin, doctor } = S.me;
  on.add = doctor ? () => sheet(`<h2>${h('add_course')}</h2><p class="muted center">${h('dr_code_text')}</p>${entry()}`, entryActs) : addCourse;
  on.accept = async b => {
    const id = b.dataset.id;
    if (!await call('answerInvite', { course: id, accept: true })) return S.render();
    celebrate(); go(`#/course/${id}`);
  };
  on.decline = async b => { await call('answerInvite', { course: b.dataset.id, accept: false }); S.render(); };
  on.restore = async b => {
    if (await call('restoreCourse', { course: b.dataset.id })) celebrate(t('restored'));
    S.render();
  };
  const asking = invites.map(x => `<article class="who-card invite" data-tip="invite"><div class="who-head">${courseTile(x.name)}<div class="grow"><h2>${bdi(x.name)}</h2><p>${h('invited_by', { name: x.from })}</p></div></div>
    <div class="two"><button class="wide soft" data-do="decline" data-id="${x.id}">${h('decline')}</button><button class="wide yes" data-do="accept" data-id="${x.id}">${icon('check')}${h('accept')}</button></div></article>`).join('');
  const gone = bin.length ? `<h2 class="section">${h('bin_title')}</h2><div class="list cards gone">${bin.map((c, i) => row({ lead: courseTile(c.name, '', c.photo), title: named(c.name), sub: h(c.days > 2 ? 'bin_days' : c.days > 1 ? 'bin_2' : 'bin_last', { n: c.days }), end: `<button class="pill" data-do="restore" data-id="${c.id}">${icon('undo')}${h('restore')}</button>`, tag: 'div', i })).join('')}</div>` : '';
  if (doctor) {
    on.dr_enter = entryActs.dr_enter;
    return `${greeting()}${asking ? `<div class="asking">${asking}</div>` : ''}${list.length ? `<div class="list cards">${list.map((c, i) => row({
      lead: courseTile(c.name, '', c.photo), title: named(c.name), sub: facts(codeOf(c.code), howMany(c.students), ...c.names.map(bdi)),
      end: icon('next'), tag: 'a', attrs: `href="#/course/${c.id}"`, i })).join('')}</div><button class="wide soft" data-do="add" data-tip="add_course">${icon('plus')}${h('add_course')}</button>`
      : `<section class="first-course">${ring('courses')}<h2>${h('course_code')}</h2><p class="muted center">${h('dr_code_text')}</p>${entry()}</section>`}${gone}`;
  }
  const add = `data-do="add" data-tip="add_course"`;   // a round button on a phone, and the last card where there is room
  return `${topbar(h('courses'))}${asking ? `<div class="asking">${asking}</div>` : ''}${list.length ? `<div class="list cards">${list.map((c, i) => row({
    lead: courseTile(c.name, '', c.photo), title: named(c.name), sub: facts(codeOf(c.code), howMany(c.students), c.tas > 1 && h('n_tas', { n: c.tas })),
    end: icon('next'), tag: 'a', attrs: `href="#/course/${c.id}"`, i })).join('')}<button class="add-card" ${add}>${icon('plus')}${h('add_course')}</button></div>`
    : asking ? '' : empty('courses', t('no_courses_ta'), `<button class="primary" ${add}>${icon('plus')}${h('add_course')}</button>`)}${gone}
    ${list.length || asking ? `<button class="fab" ${add} aria-label="${h('add_course')}">${icon('plus')}</button>` : ''}`;
}

// Several people type this code, each on their own, and it has to come out the same: ui.js puts it right as it is typed.
const codeBox = (attrs, value) => line('courseCode', t('course_code'), `${attrs} required dir="ltr" lang="en" autocapitalize="characters" spellcheck="false"`, value);
const nameBox = value => line('name', t('course_name'), `required maxlength="80" ${ENGLISH_INPUT}`, value);
const courseFields = (c = {}) => `${codeBox('maxlength="20"', c.courseCode)}
  ${nameBox(c.name)}
  ${line('groupLink', t('group_link'), 'maxlength="200" dir="ltr" inputmode="url"', c.groupLink)}
  ${S.me.doctor && !STUDENTS ? `<p class="hint">${h('group_hint')}</p>` : `<details class="more" ${Object.keys(S.me.contacts).length ? '' : 'open'}><summary data-tip="reach_ta"><span>${h('reach')}${Object.keys(S.me.contacts).length ? `<small><bdi dir="ltr">${esc(waysNamed(S.me.contacts))}</bdi></small>` : ''}</span>${icon('down')}</summary>
    ${contactPicker('ta', S.me.contacts)}</details>
  <p class="hint">${h('optional_for_students')}</p>`}
  <details class="more" data-sheet><summary>${h('sheet_details')}${icon('down')}</summary>
    ${line('department', t('department'), `maxlength="80" ${ENGLISH_INPUT}`, c.department)}
    ${line('faculty', t('faculty'), `maxlength="80" ${ENGLISH_INPUT}`, c.faculty ?? FACULTY)}
  </details>`;
// What is on a form, which may have less on it than the others.
const values = f => ({ ...Object.fromEntries(['name', 'groupLink', 'courseCode', 'department', 'faculty'].filter(k => f.elements[k]).map(k => [k, f.elements[k].value])), ...(f.querySelector('[data-way]') ? waysIn(f) : {}) });

// Two assistants of one course have to end up in one and the same course, or its marks are in two places. So whoever adds one says first whether they teach it alone,
// every course has the code it has at the university, and one that is here already is entered, not made again.
let made = '';   // a course that was just made and has other assistants too: its page opens with the link and the code to send them
// Makes a course of what is on a form, unless it turns out to be one that is here already. Returns its id.
async function makeFrom(f) {
  const given = values(f), make = apart => call('createCourse', { ...given, apart }, f, apart ? [] : ['code_used', 'name_used']);
  const r = await make();
  if (!r?.refused) return r?.id;
  const byCode = r.refused === 'code_used', { found } = await call('findCourse', byCode ? { code: given.courseCode } : { name: given.name }) || {};
  if (!found || !await isAnother(found, byCode ? 'here_title' : 'here_named')) return;
  if (byCode) { oops({ code: 'code_used' }, f); return; }
  return (await make(true))?.id;
}
function addCourse() {
  let alone = false;
  const fill = code => s.set(`<h2>${h('new_course')}</h2><form data-do="create">${courseFields({ courseCode: code })}<button class="primary wide">${h('create')}</button></form>`);
  const s = sheet(`<h2>${h('alone_ask')}</h2>
    <button class="choice" data-do="alone">${icon('user')}<span><strong>${h('alone')}</strong></span></button>
    <button class="choice" data-do="together">${icon('people')}<span><strong>${h('together')}</strong><small>${h('together_hint')}</small></span></button>`, {
    alone: () => s.set(`${ring('warn')}<h2>${h('alone_sure')}</h2><p class="muted center">${h('alone_why')}</p>
      <button class="primary wide" data-do="surely">${h('alone_yes')}</button><button class="wide soft" data-do="together">${h('alone_no')}</button>`),
    surely: () => { alone = true; fill(''); },
    together: () => {
      s.set(`<h2>${h('course_code')}</h2><p class="muted center">${h('code_must')}</p>
        <form data-do="look_up">${codeBox('maxlength="400" class="codebox"')}<button class="primary wide">${h('go_on')}</button></form>`);   // room for the whole message the code came in
      s.$('textarea').focus();
    },
    look_up: async f => {
      const r = await call('findCourse', { code: f.elements.courseCode.value }, f);
      if (r?.found) { if (await isAnother(r.found, 'here_title')) oops({ code: 'code_used' }, f); }
      else if (r) fill(r.code);
    },
    way: toggleWay,
    create: async f => {
      const id = await makeFrom(f); if (!id) return;
      made = alone ? '' : id;
      s.close(); celebrate(); go(`#/course/${id}`);
    },
  });
}

// A doctor comes into a course by its code alone: the assistants have it here already, with its students and its marks. Only one that nobody has made yet asks for its name.
const entry = () => `<form data-do="dr_enter" class="entry">${codeBox('maxlength="400" class="codebox"')}<button class="primary wide">${h('here_open')}</button></form>`;
const entryActs = {
  dr_enter: async f => {
    const r = await call('findCourse', { code: f.elements.courseCode.value }, f); if (!r) return;
    closeSheets();
    if (r.found?.mine) return go(`#/course/${r.found.id}`);
    if (r.found) return void isAnother(r.found, 'here_title');
    const s = sheet(`${ring('search')}<h2>${h('not_here_yet')}</h2><p class="muted center">${h('not_here_text')}</p>
      <form data-do="create">${codeBox('maxlength="20"', r.code)}${nameBox()}<button class="primary wide">${h('add_course')}</button></form><button class="wide soft" data-close>${h('cancel')}</button>`, {
      create: async form => { const id = await makeFrom(form); if (id) { made = id; s.close(); celebrate(); go(`#/course/${id}`); } },
    });
  },
};
// A course that is here already: what it is called, who teaches it, and the way into it. Says true when theirs is another one.
const isAnother = (c, title) => new Promise(done => {
  let other = false;
  const way = c.mine ? 'here_open' : 'here_enter';
  const s = sheet(`<h2>${h(title)}</h2>
    <div class="who-card"><div class="who-head">${courseTile(c.name)}<div class="grow"><h2>${bdi(c.name)}</h2><p class="id">${codeOf(c.code)}</p></div></div>
      <p>${h('course_tas')}: ${listed(c.tas.map(bdi))}</p><p class="muted">${howMany(c.students)}</p></div>
    ${c.mine ? `<p class="hint center">${h('here_mine')}</p>` : ''}
    <button class="primary wide" data-do="${way}">${h(way)}</button>${title === 'here_title' && S.me.doctor ? `<button class="wide soft" data-close>${h('cancel')}</button>` : `<button class="wide soft" data-do="here_other">${h('here_other')}</button>`}`, {
    here_open: () => { closeSheets(); go(`#/course/${c.id}`); },
    here_enter: async () => { const r = await call('joinCourse', { code: c.code }); if (r) { closeSheets(); celebrate(t('joined')); go(`#/course/${r.id}`); } },
    here_other: () => { other = true; s.close(); },
  }, { onClose: () => done(other) });
});

// What brings a colleague in, ready to be sent: a link that takes them straight into the course, and its code.
function passes(c) {
  const link = joinLink(c.code), message = t('code_message', { course: c.name, code: c.courseCode, link });
  return {
    chip: `<button class="code-chip" data-do="copy" dir="ltr">${esc(c.courseCode)}${icon('copy')}</button>`,
    send: cls => `<a class="wa wide ${cls}" data-tip="send_join" href="https://wa.me/?text=${encodeURIComponent(message)}" target="_blank" rel="noopener">${icon('chat')}<span>${h('send_link_on')}</span></a>
      <button class="wide soft" data-do="copy_join">${icon('copy')}${h('copy_link')}</button>${S.api.preview ? `<p class="note center">${h('link_later')}</p>` : ''}`,
    acts: { copy: () => copyText(c.courseCode), copy_join: () => copyText(link) },
  };
}
function sendSheet(c) {
  const { chip, send, acts } = passes(c);
  sheet(`<h2>${h('made_title')}</h2><p class="muted center">${h('made_text')}</p>${chip}${send('next-step')}<button class="wide soft" data-close>${h('done')}</button>`, acts);
}

// Who teaches the course, and the ways to bring in someone else: ask them by their ID, or a doctor by their email, send them a link that takes them in, or give them the code.
function teamSheet(c) {
  let found = null, left = false;
  const { chip, send, acts } = passes(c);
  const takeOut = x => `<button class="round" data-do="drop_ta" data-id="${x.id}" aria-label="${h('drop_ta', { name: x.name })}">${icon('x')}</button>`;
  const member = x => ({ lead: avatar(x.name, '', x.photo), sub: bdi(x.email), end: x.me ? `<em>${h('you')}</em>` : c.owner ? takeOut(x) : '' });
  const asked = x => ({ lead: avatar(x.name), sub: h('invite_waiting'), end: `<button class="round" data-do="cancel_invite" data-id="${x.user}" aria-label="${h('cancel_invite')}">${icon('x')}</button>` });
  // A doctor who has not answered yet stands with the doctors as well.
  const everyone = () => [...c.tas, ...c.invites].sort((a, b) => b.doctor - a.doctor);
  const team = () => `<h2>${h('course_tas')}</h2>
    <div class="list">${everyone().map((x, i) => row({ ...(x.user ? asked : member)(x), title: named(x.name), tag: 'div', i })).join('')}</div>
    <button class="wide primary" data-do="add_ta">${icon('user_add')}${h('add_ta')}</button>
    <p class="hint center or-code">${h('invite_hint')}</p>
    ${send('')}
    ${c.courseCode ? `<p class="hint center or-code">${h('or_code')}</p>${chip}` : ''}`;
  const search = () => `<h2>${h('add_ta')}</h2><p class="muted">${h('add_ta_hint')}</p>
    <form data-do="find_ta">${line('number', t('their_staff_id'), 'required maxlength="120" dir="ltr"', found?.number)}
    ${found ? '' : `<button class="primary wide">${icon('search')}${h('add_ta_find')}</button>`}</form>
    ${found ? `<div class="who-card pop-in"><div class="who-head">${avatar(found.name)}<div class="grow"><h2>${bdi(found.name)}</h2><p class="id"><bdi dir="ltr">${esc(found.number)}</bdi></p></div></div></div>
      <button class="wide primary" data-do="send_ta">${icon('send')}${h('add_ta_send')}</button>` : ''}`;
  const s = sheet(team(), {
    ...acts,
    drop_ta: async b => {
      const x = c.tas.find(y => y.id === b.dataset.id);
      if (!await confirmSheet(t('drop_ta_ask', { name: x.name }), t('drop_ta_yes'), true) || !await call('dropTa', { course: c.id, user: x.id })) return;
      c.tas = c.tas.filter(y => y !== x); left = true;
      celebrate(); s.set(team());
    },
    add_ta: () => { found = null; s.set(search()); s.$('textarea').focus(); },
    // Another number after someone was found starts the search again.
    input: el => { if (found && el.name === 'number') { const typed = el.value; found = null; s.set(search()); s.$('textarea').value = typed; s.$('textarea').focus(); } },
    // Their name is read before anything is sent, as with a student's ID.
    find_ta: async f => { const number = f.elements.number.value.trim(), r = await call('findTa', { number }, f); if (r) { found = { ...r, number }; s.set(search()); } },
    send_ta: async () => {
      const r = await call('inviteTa', { course: c.id, number: found.number }); if (!r) return;
      if (r.fresh) c.invites.push(r);
      celebrate(t('add_ta_sent', { name: r.name }));
      found = null; s.set(team());
    },
    cancel_invite: async b => { if (await call('cancelInvite', { course: c.id, user: b.dataset.id })) { c.invites = c.invites.filter(x => x.user !== b.dataset.id); s.set(team()); } },
  }, { onClose: () => left && S.render() });   // the page behind counts them, and shows their sections
}

// Removing a course says what goes with it, and offers its file first. Only its owner removes it; anyone else leaves it.
async function dropCourse(c) {
  const gone = words => { toast(t(words)); go('#/courses'); };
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

  if (made === id) { made = ''; on.after = () => sendSheet(c); }
  // Whose attendance the file holds, once it is there: the sections are in the marks, and the lectures are the doctor's own.
  on.excel = async () => { if (await downloadExcel(id)) { const s = sheet(`<h2>${h('excel_note')}</h2><p class="note center">${h('excel_sections')}</p><p class="note center">${h('excel_lectures')}</p><button class="wide primary" data-do="ok">${h('got_it')}</button>`, { ok: () => s.close() }); } };
  on.pdf = () => pdfSheet(c, info);
  on.codes = () => codesSheet(c);
  on.marks_file = () => fromFile(c, 'marks');
  on.team = () => teamSheet(c);
  const info = (details = false) => {
    const s = sheet(`<h2>${h('course_info')}</h2><form data-do="save" data-tip="save_course">${courseFields(c)}<button class="primary wide">${h('save')}</button></form>`, {
      way: toggleWay,
      save: async f => { if (await call('saveCourse', { course: id, ...values(f) }, f)) { s.close(); celebrate(); S.render(); } },
    });
    s.$('[data-sheet]').open = details;
  };
  on.info = () => info();
  on.drop_course = () => dropCourse(c);
  on.photo = () => photoSheet({ title: 'photo_course', text: 'photo_course_text', now: courseTile(c.name, 'xl', c.photo), has: !!c.photo, course: id, done: () => S.render() });

  const step = (n, title, href) => `<a class="step" href="${href}"><b>${n}</b><strong class="grow">${h(title)}</strong>${icon('next')}</a>`;
  const action = (href, iconName, label) => `<a class="action" href="${href}">${icon(iconName, true)}<span>${h(label)}</span></a>`;
  // A doctor records lectures and goes over the marks; what the marks are made of is the assistants' to set up.
  const { doctor } = S.me, doctors = c.tas.filter(x => x.doctor && !x.me), tas = c.tas.filter(x => !x.doctor).length;
  return `${topbar(named(c.name), { back: '#/courses' })}
    <div class="split"><div>
    <section class="hero">${photoButton(courseTile(c.name, 'xl', c.photo))}<p>${facts(...(doctors.length > 2 ? [h('n_drs', { n: doctors.length })] : doctors.map(x => bdi(x.name))), codeOf(c.courseCode), howMany(c.students.length), tas && h('n_tas', { n: tas }))}</p></section>
    ${!c.students.length ? step(1, 'step_students', `#/students/${id}`) : ''}
    ${!c.items.length && !doctor ? step(c.students.length ? 1 : 2, 'step_items', `#/items/${id}`) : ''}
    <div class="actions-row">${action(`#/attend/${id}`, 'check', doctor ? 'lecture_attendance' : 'attendance')}${doctor ? action(`#/marks/${id}`, 'mark', 'review_grades') : action(`#/grade/${id}`, 'mark', 'grades')}</div>
    ${c.students.length ? `<div class="group">${card('codes', 'qr', 'codes_title', 'codes_hint')}${card('marks_file', 'upload', 'marks_file', 'marks_file_hint')}${card('excel', 'download', 'excel_title')}${card('pdf', 'document', 'pdf_title', 'pdf_hint')}</div>` : ''}
    </div><div><div class="list">
      ${row({ ic: 'people', title: h('students'), end: `<em>${c.students.length}</em>${icon('next')}`, tag: 'a', attrs: `href="#/students/${id}"`, i: 0 })}
      ${doctor ? '' : row({ ic: 'chart', title: h('items'), end: `<em>${c.items.length}</em>${icon('next')}`, tag: 'a', attrs: `href="#/items/${id}"`, i: 1 })}
      ${row({ ic: 'user', title: h('course_tas'), end: `<em>${c.tas.length}</em>${icon('next')}`, attrs: 'data-do="team"', i: 2 })}
      ${row({ ic: 'tune', title: h('course_info'), end: icon('next'), attrs: 'data-do="info"', i: 3 })}
    </div>
    ${timesCards(c)}
    <button class="wide soft red apart" data-do="drop_course" data-tip="${c.owner ? 'drop_course' : 'leave_course'}">${icon(c.owner ? 'trash' : 'exit')}${h(c.owner ? 'drop_course' : 'leave_course')}</button></div></div>`;
}

let typing = '';   // the course whose names are being typed by hand
export async function students(id) {
  const c = await call('course', { course: id }); if (!c) return '';

  on.codes = () => codesSheet(c);
  on.from_file = () => fromFile(c, 'names');
  on.by_hand = b => {
    const box = document.querySelector('.by-hand'), open = box.hidden;
    typing = open ? id : ''; box.hidden = !open; b.setAttribute('aria-expanded', open);
    if (open) box.querySelector('textarea').focus();
  };
  on.add = async f => {
    const first = !c.students.length, r = await call('addStudents', { course: id, text: f.elements.list.value }, f); if (!r) return;
    celebrate(r.added ? t('added_n', { n: r.added }) : undefined);
    await S.render();
    // What was left out stays in the box, to be fixed and added again.
    const left = [...r.foreign, ...r.bad], box = document.querySelector('textarea[name=list]');
    // The names are in, so there is a code for each of them. Said when the list is made or grows by many, and on the page itself for one more name.
    if (!left.length) { if (r.added && (first || r.added > 4)) codesSheet(c, { ready: true }); return; }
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
      title: p.name, text: p.id, list: [...(S.me.doctor ? [[t('lectures'), lecturesOf(p)]] : []), [t(S.me.doctor ? 'sections' : 'attendance'), now.attended], [t('bonus'), now.left], ...c.items.filter(x => now.mark(x.id) !== null).map(x => [x.name, `${now.mark(x.id)}${x.max ? ` / ${x.max}` : ''}`]), ...(now.minus ? [[t('minus'), `−${now.minus}`]] : [])],
      copy: [[t('copy_id'), p.id], [t('copy_name'), p.name]],
    };
  };
  on.student = b => detailsSheet(c, c.students.find(x => x.id === b.dataset.id), { manage: () => S.render() });

  const notes = [['card', 'add_note_2'], ['qr', 'add_note_3'], ['order', 'add_note_1']].map(([name, key]) => `<li>${icon(name)}<span>${h(key)}</span></li>`).join('');
  // By hand or out of a file, in the owner's words on which is better.
  return `${topbar(h('students'), { back: `#/course/${id}` })}
    <div class="split side"><div>
    <div class="group add-ways"><button class="sheet-card by" data-do="by_hand" aria-expanded="${typing === id}">${icon('edit')}<span class="grow"><strong>${h('by_hand')}</strong><em class="best">${icon('check', true)}${h('best_way')}</em><small>${h('by_hand_hint')}</small></span>${icon('down')}</button>
    <div class="by-hand" ${typing === id ? '' : 'hidden'}><form data-do="add" data-tip="add_students" class="composer"><textarea name="list" dir="ltr" spellcheck="false" autocomplete="off" rows="${c.students.length ? 2 : 6}" required placeholder="${esc(t('paste_example'))}" aria-label="${h('step_students')}"></textarea><button class="primary" aria-label="${h('add')}">${icon('plus')}${h('add')}</button></form>
    <p class="hint">${h('paste_hint')}</p>
    <ul class="notes" data-tip="add_notes">${notes}</ul></div>
    <button class="sheet-card" data-do="from_file">${icon('upload')}<span class="grow"><strong>${h('from_file')}</strong><small>${h('from_file_hint')}</small></span>${icon('next')}</button></div>
    </div><div>${c.students.length ? `<div class="group">${card('codes', 'qr', 'codes_title', 'codes_hint')}</div>` : ''}
    ${c.students.length > 8 ? searchBox() : ''}
    <div class="list people">${c.students.map((p, i) => row({ lead: avatar(p.name, '', p.photo), title: named(p.name), sub: bdi(p.id), end: icon('edit'), attrs: `data-do="student" data-id="${esc(p.id)}" data-hay="${esc(`${p.name} ${p.id}`.toLowerCase())}"`, i: Math.min(i, 12) })).join('')}</div></div></div>`;
}

// Naming a grade item, saying what it is out of, or deleting it: from its own page, or from a long press where marks are entered.
export function editItem(c, item, done = S.render) {
  const s = sheet(`<h2>${h(item.id ? 'edit_item' : 'add_item')}</h2><form data-do="save" data-tip="save_item">
    ${line('name', t('item_name'), `required maxlength="40" ${ENGLISH_INPUT}`, item.name)}
    ${line('max', t('item_max'), 'inputmode="decimal" maxlength="6" dir="ltr"', item.max)}
    <button class="primary wide">${h('save')}</button></form>
    ${item.id ? `<button class="wide soft red" data-do="remove" data-tip="remove_item">${icon('trash')}${h('delete')}</button>` : ''}`, {
    save: async f => { if (await call('saveItem', { course: c.id, item: item.id, name: f.elements.name.value, max: f.elements.max.value }, f)) { s.close(); celebrate(); done(); } },
    remove: async () => {
      if (!await confirmSheet(t('remove_item_ask', { name: item.name }), t('delete'), true)) return;
      if (await call('removeItem', { course: c.id, item: item.id })) { s.close(); done(); }
    },
  });
  s.$(`textarea[name=${item.name ? 'max' : 'name'}]`).focus();
}
// What a long press on an item says: what it is out of, how many have a mark, and the way to change it.
export const itemFacts = (c, x, done) => ({ title: x.name, text: x.max ? t('out_of', { n: x.max }) : t('no_max'), list: [[t('recorded'), t('score_of', { score: c.students.filter(p => p.scores[x.id] !== undefined).length, max: c.students.length })]], acts: [[t('edit_item'), () => editItem(c, x, done)]] });

const PRESETS = ['p_quiz1', 'p_quiz2', 'p_quiz3', 'p_practical', 'p_assignment', 'p_project', 'p_midterm', 'p_final'];
export async function items(id) {
  const c = await call('course', { course: id }); if (!c) return '';
  tell.item = b => itemFacts(c, c.items.find(x => x.id === b.dataset.id));
  on.preset = b => editItem(c, { name: b.dataset.v });
  on.custom = () => editItem(c, {});
  on.item = b => editItem(c, c.items.find(x => x.id === b.dataset.id));
  on.marks_file = () => fromFile(c, 'marks');
  on.best = () => bestSheet(c);
  const unused = PRESETS.map(k => t(k)).filter(name => !c.items.some(i => i.name === name));
  return `${topbar(h('items'), { back: `#/course/${id}` })}
    <div class="${c.items.length ? 'split even' : ''}"><div><div class="list">${c.items.map((x, i) => row({ title: named(x.name), end: `<em>${h(x.max ? 'out_of' : 'no_max', { n: x.max })}</em>${icon('edit')}`, attrs: `data-do="item" data-id="${x.id}"`, i })).join('')}</div>${bestCard(c)}</div><div>
    <h2 class="section first">${h('quick_add')}</h2>
    <div class="chips big">${unused.map((name, i) => `<button class="chip-btn" style="--i:${i}" data-do="preset" data-v="${esc(name)}">${icon('plus')}${bdi(name)}</button>`).join('')}<button class="chip-btn line" data-do="custom">${icon('edit')}${h('other_item')}</button></div>
    ${c.students.length ? `<div class="group">${card('marks_file', 'upload', 'marks_file', 'marks_file_hint')}</div>` : ''}</div></div>`;
}
