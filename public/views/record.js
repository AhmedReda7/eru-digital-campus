// Recording: attendance (by ID, by scanning or from the names) and scores (by ID).
import { S, on, tell, t, h, esc, icon, bdi, nameHead, named, isolate, call, pick, sheet, confirmSheet, celebrate, toast, topbar, empty, ring, avatar, searchBox, renderTab, renderKeeping, scanner, fetchReader, stopCamera, still, QUIET, $, $$ } from '../ui.js';
import { WEEKS, MIDTERM, OPEN_WEEKS, digits } from '../core.js';
import { itemGroup, standing } from '../workbook.js';
import { bonusAsk, bonusSheet } from './bonus.js';
import { detailsSheet } from './details.js';
import { itemFacts } from './courses.js';
import { codesSheet } from '../codes.js';
import { fromFile } from './upload.js';

const weekOf = {}, modeOf = {}, itemOf = {};
const blank = { present: false, bonus: 0, minus: 0 };
const keys = () => matchMedia('(pointer:fine)').matches;   // a computer, with a keyboard of its own
// Where minuses of one week came from. One given without a place came off the bonus.
const placesOf = w => Object.entries(w.from || (w.minus ? { bonus: w.minus } : {}));
// A doctor records who came to the lectures, and the assistants who came to the sections: two lists that know nothing of each other.
const came = (p, n) => S.me.doctor ? !!p.lectures[n] : !!p.weeks[n]?.present;
// Start on the week of the term, or else on the latest week that already has attendance.
const latestWeek = students => Math.max(1, ...OPEN_WEEKS.filter(n => students.some(p => came(p, n))));
const float = (from, text, cls) => {
  if (still() || !from) return;
  const box = from.getBoundingClientRect(), el = document.createElement('span');
  el.className = `float ${cls}`; el.textContent = text; el.style.left = `${box.left + box.width / 2}px`; el.style.top = `${box.top}px`;
  document.body.append(el); setTimeout(() => el.remove(), 800);
};
const find = (c, value) => { const id = digits(value).trim().toLowerCase(); return id ? c.students.find(p => p.id.toLowerCase() === id) : null; };
const missing = (c, value) => digits(value).trim().length >= Math.min(20, ...c.students.map(p => p.id.length));
// One line under the box, only when there is something to say.
const line = (text, bad) => text ? `<p class="${bad ? 'alert' : 'hint'} center">${esc(text)}</p>` : '';
const searching = () => `<p class="searching">${icon('search')}<span>${h('searching')}</span><b aria-hidden="true">${'<i>.</i>'.repeat(5)}</b></p>`;
// No match yet: still typing, or a whole ID that nobody on the list has.
const notFound = (c, value) => !value.trim() ? '' : missing(c, value) ? line(t('not_in_list'), true) : searching();
const head = (name, id, photo) => `<div class="who-head">${avatar(name, '', photo)}<div class="grow">${nameHead(name)}<p class="id"><bdi dir="ltr">${esc(id)}</bdi></p></div></div>`;
// A mark that is in, said so large that nobody has to look for it. `after` is what follows from it.
const markedNote = (words, after, cls = '') => `<div class="marked ${cls}" data-tip="marked"><i>${icon('check', true)}</i><p><strong>${esc(words)}</strong><span>${after}</span></p></div>`;
const outOf = (score, max) => max ? t('score_of', { score, max }) : `${score}`;
// Another ID that goes on from what is typed, so the typing may not be over.
const longer = (c, p) => c.students.some(x => x !== p && x.id.toLowerCase().startsWith(p.id.toLowerCase()));
const needStudents = (id, title) => `${topbar(h(title), { back: `#/course/${id}` })}${empty('people', t('no_students'), `<a class="btn primary" href="#/students/${id}">${h('step_students')}</a>`)}`;
// Not an <input>: a phone's password manager takes one that asks for an ID for a user name, and offers a saved password at every student.
// Its hint is drawn by the style sheet, so that nothing around it says "ID" to one either.
const idBox = () => `<div class="idbox"><textarea id="lookup" data-on="find" maxlength="20" inputmode="numeric" enterkeyhint="done" placeholder=" " dir="ltr" aria-label="${h('student_number')}" ${QUIET}></textarea><i data-hint="${h('type_id')}"></i></div>`;
// Bonus that no longer fits under a mark goes back to the student, and the assistant hears of it.
const tellBack = r => { if (r.back) toast(t('bonus_returned', { n: r.back })); };

// Where there are two columns, the second says what will come up in it while it is empty.
const awaiting = () => `<div class="await">${ring('user')}<p>${h('student_here')}</p></div>`;

// Three ways to record attendance: type an ID, which is the surest and the fastest, scan a code, or pick from everyone's names.
const WAYS = [['id', 'card', 'by_id'], ['qr', 'qr', 'by_qr'], ['names', 'people', 'by_names']];

export async function attend(id) {
  const c = await call('course', { course: id }); if (!c) return '';
  const doctor = S.me.doctor, title = doctor ? 'lecture_attendance' : 'attendance';
  if (!c.students.length) return needStudents(id, title);
  const mode = modeOf[id] ||= 'id';
  weekOf[id] ||= OPEN_WEEKS.includes(S.me.term.week) ? S.me.term.week : latestWeek(c.students);
  let current = null, desk = null;   // desk: the sheet in which a student picked from the names is recorded
  const week = () => weekOf[id];
  const inWeek = p => ({ ...blank, ...p.weeks[week()], present: came(p, week()) });
  const count = () => c.students.filter(p => inWeek(p).present).length;
  const byNumber = b => c.students.find(p => p.id === b.dataset.id);

  // After a scan: on to the next student, or look one up by ID instead.
  const onward = () => `<div class="two"><button class="adjust go-next" data-do="next">${h('next_student')}${icon('next')}</button><button class="adjust go-search" data-do="search">${icon('search')}${h('search_id')}</button></div>`;
  const placeName = from => ({ bonus: t('place_bonus'), attendance: t(doctor ? 'section_attendance' : 'place_attendance') })[from] || c.items.find(i => i.id === from)?.name || '';
  const card = () => {
    const w = inWeek(current);
    const chips = [w.bonus ? `<button class="chip green pop" data-do="undo" data-k="bonus" aria-label="${h('undo_bonus')}"><bdi dir="ltr">+${w.bonus}</bdi> ${h('bonus')}${icon('x')}</button>` : '',
      ...placesOf(w).map(([from, n]) => `<button class="chip red pop" data-do="undo" data-k="minus" data-from="${from}" aria-label="${h('undo_minus')} ${h('taken_from', { name: placeName(from) })}"><bdi dir="ltr">−${n}</bdi> ${h('taken_from', { name: placeName(from) })}${icon('x')}</button>`)].join('');
    // A code can be held up by someone else, so the face is checked before anything is recorded.
    return `<div class="who-card">${head(current.name, current.id, current.photo)}${mode === 'qr' && !w.present ? `<p class="sure">${icon('eye')}<span>${h('make_sure')}</span></p>` : ''}<div class="chips center">${chips}</div>
      <button class="wide submit ${w.present ? 'done' : ''}" data-do="present" data-tip="${w.present ? 'present_done' : 'present'}">${icon('check')}<span>${h(w.present ? 'submitted' : 'submit_attendance')} · ${h('week_n', { n: week() })}</span></button>
      <div class="two"><button class="adjust minus" data-do="minus">${icon('minus')}${h('minus')}</button><button class="adjust bonus" data-do="bonus">${icon('plus')}${h('bonus')}</button></div>
      <button class="wide soft" data-do="details">${icon('chart')}${h('all_marks')}</button>${bonusAsk(c, current)}${mode === 'qr' ? onward() : ''}</div>`;
  };
  const show = (animate = false) => {
    if (desk) return desk.set(card());
    const box = $('#student'); if (!box) return;
    box.innerHTML = current ? card() : line(S.camera ? t('point_camera') : '');
    if (animate && current) box.firstElementChild.classList.add('pop-in');
  };
  // Everyone by ID, each with what this week holds and a tick of their own.
  const nameRow = p => { const w = inWeek(p); return `<li class="${w.present ? 'on' : ''}" data-id="${esc(p.id)}" data-hay="${esc(`${p.name} ${p.id}`.toLowerCase())}"><button class="row-item" data-do="open" data-tip="open_student" data-id="${esc(p.id)}">${avatar(p.name, '', p.photo)}<span class="grow"><strong>${named(p.name)}</strong><small>${bdi(p.id)}${w.bonus ? ` <em class="up" dir="ltr">+${w.bonus}</em>` : ''}${w.minus ? ` <em class="down" dir="ltr">−${w.minus}</em>` : ''}</small></span></button>
    <button class="tick" data-do="tick" data-id="${esc(p.id)}" aria-pressed="${w.present}" aria-label="${h('submit_attendance')}: ${esc(p.name)}">${icon('check')}</button></li>`; };
  const names = () => c.students.map(nameRow).join('');
  const changed = p => {
    if (current) show();
    const row = mode === 'names' && $$('#names li').find(x => x.dataset.id === p.id);
    if (row) { const fresh = document.createElement('ol'); fresh.innerHTML = nameRow(p); row.classList.remove('on'); row.replaceWith(fresh.firstElementChild); }
    $('#count').textContent = count();
  };

  tell.week = () => ({ title: t('week_n', { n: week() }) });
  // Another week keeps the student who is on the screen.
  on.week = async () => {
    const chosen = await pick(t('week'), Array.from({ length: WEEKS }, (_, i) => [i + 1, i + 1, i + 1 === MIDTERM ? t('midterm') : '', i + 1 === MIDTERM]), week(), { grid: true });
    if (!chosen || !$('.week-bar')) return;
    weekOf[id] = Number(chosen);
    $('.week-bar b').textContent = chosen; $('#count').textContent = count();
    if (mode === 'names') { $('#names').innerHTML = names(); filter(); }
    if (current) show();
  };
  on.mode = b => { if (modeOf[id] !== b.dataset.v) { modeOf[id] = b.dataset.v; stopCamera(); renderTab('.tabline'); } };
  const filter = () => { const q = $('.search textarea')?.value.trim().toLowerCase(); for (const el of $$('#names li')) el.hidden = !!q && !el.dataset.hay.includes(digits(q)); };
  on.find = input => {
    if (mode === 'names') return filter();
    const p = find(c, input.value);
    if (p) { if (current !== p) { current = p; show(true); } return; }
    current = null;
    $('#student').innerHTML = notFound(c, input.value);
  };
  // With a keyboard, Enter records whoever is shown. On a phone it only puts the keys away.
  on.enter = box => { if (keys() && current && !inWeek(current).present) acts.present(); else if (!keys()) box.blur(); };

  const flip = async (p, loud) => {
    const was = inWeek(p).present;
    if (was && !await confirmSheet(t('unmark_ask', { name: p.name, n: week() }), t('unmark'), true)) return;
    const r = await call('attend', { course: id, week: week(), student: p.id, present: !was });
    if (!r) return;
    Object.assign(p, r.record); changed(p);
    if (!was && loud) celebrate(p.name); else navigator.vibrate?.(30);
  };
  const adjust = async (kind, amount, button, from) => {
    const p = current, r = await call('adjust', { course: id, week: week(), student: p.id, kind, amount, from });
    if (!r) return;
    if (amount > 0) float(button, kind === 'bonus' ? '+1' : '−1', kind);
    Object.assign(p, r.record); changed(p); tellBack(r);
  };
  // What can be done for the student who is shown, on the page or in the sheet.
  const acts = {
    present: async () => { await flip(current, true); $('#lookup')?.select(); },
    bonus: b => adjust('bonus', 1, b),
    bonus_put: b => { const p = current; return bonusSheet(c, p, () => changed(p), b.dataset.id); },
    details: () => { const p = current; return detailsSheet(c, p, { changed: () => changed(p) }); },
    // A minus asks where it comes from: the bonus, the attendance or a marked item, but never the midterm.
    minus: async b => {
      const { attended, left: bonus, mark } = standing(current);
      const from = await pick(t('minus_from'), [
        ['bonus', placeName('bonus'), isolate(`${bonus > 0 ? '+' : ''}${bonus}`)], ['attendance', placeName('attendance'), String(attended), attended < 1],
        ...c.items.filter(i => itemGroup(i.name) !== 'mid').map(i => {
          const left = mark(i.id);
          return [i.id, i.name, left === null ? t('not_marked') : isolate(`${left}${i.max ? ` / ${i.max}` : ''}`), !(left >= 1)];
        }),
      ]);
      if (from) adjust('minus', 1, b, from);
    },
    undo: b => adjust(b.dataset.k, -1, null, b.dataset.from),
  };
  Object.assign(on, acts);
  on.open = b => { current = byNumber(b); desk = sheet(card(), acts, { onClose: () => { desk = current = null; } }); };
  on.tick = b => flip(byNumber(b), false);

  const scanned = async token => {
    const r = await call('scan', { course: id, token }); if (!r) return;
    if (r.other) return toast(t('scan_other', { code: isolate(r.other) }), true);   // the code of another course: nobody here is meant by it
    const p = c.students.find(x => x.id === r.id);
    if (p) { current = p; show(true); $('#student').firstElementChild.scrollIntoView({ block: 'end', behavior: still() ? 'auto' : 'smooth' }); return; }
    current = null;
    $('#student').innerHTML = `<div class="who-card pop-in">${head(r.name || r.id, r.id)}<p class="alert">${h('not_in_course')}</p>${r.name ? `<button class="wide soft" data-do="enroll" data-id="${esc(r.id)}" data-name="${esc(r.name)}">${icon('plus')}${h('add_to_course')}</button>` : ''}${onward()}</div>`;
  };
  on.enroll = async b => {
    if (!await call('addStudents', { course: id, text: `${b.dataset.id}\t${b.dataset.name}` })) return;
    const fresh = await call('course', { course: id }); if (!fresh) return;
    c.students = fresh.students; current = byNumber(b); show(true);
  };
  on.camera = async b => {
    if (S.camera) { stopCamera(); $('#cam').innerHTML = ''; $('#cam').hidden = true; b.innerHTML = `${icon('scan')}${h('open_camera')}`; if (!current) show(); return; }
    $('#cam').hidden = false;
    if (!await scanner($('#cam'), scanned)) { $('#cam').hidden = true; return toast(t(S.api.preview ? 'no_camera_preview' : 'no_camera'), true); }
    b.innerHTML = `${icon('x')}${h('close_camera')}`;
    if (!current) show();
  };
  on.next = async () => {
    current = null; show();
    scrollTo({ top: 0, behavior: still() ? 'auto' : 'smooth' });
    if (!S.camera) await on.camera($('[data-do=camera]'));
  };
  on.codes = () => codesSheet(c);
  // To the box for an ID, with the keys up.
  on.search = on.no_net = async () => { modeOf[id] = 'id'; stopCamera(); await renderTab('.tabline'); $('#lookup')?.focus(); };
  on.after = () => { if (mode === 'names') return; show(); $('#lookup')?.addEventListener('focus', e => e.target.select()); if (mode === 'id' && keys()) $('#lookup')?.focus(); };

  const ways = {
    id: () => `${idBox()}</div><div><div id="student" aria-live="polite"></div>
      <div class="why" data-tip="why_id"><strong>${icon('fast', true)}${h('by_id_best')}</strong><ul><li>${h('by_id_1')}</li><li>${h('by_id_2')}</li></ul></div>`,
    qr: () => fetchReader() || `<div id="cam" class="cam" hidden></div><button class="wide primary camera" data-do="camera">${icon('scan')}${h('open_camera')}</button><p class="hint center">${h('code_both')}</p>
      <button class="wide no-net" data-do="no_net">${icon('wifi_off')}${h('no_net_student')}</button>
      <p class="hint center">${h('qr_kept_hint')}</p><button class="link" data-do="codes">${h('codes_get')}</button></div>
      <div><div id="student" aria-live="polite"></div>${awaiting()}`,
    names: () => `${c.students.length > 8 ? searchBox() : ''}<p class="note center tap-hint">${icon('press')}${h('names_hint')}</p></div><div><ol id="names" class="names">${names()}</ol>`,
  };
  return `${topbar(h(title), { back: `#/course/${id}` })}
    <div class="split ${mode === 'names' ? 'side' : 'even'}"><div>
    <p class="tally"><b id="count">${count()}</b><span>${h('came_n', { n: c.students.length })}</span><bdi>${esc(c.name)}</bdi></p>
    <div class="tabline">${WAYS.map(([v, ic, label]) => `<button data-do="mode" data-tip="mode_${v}" data-v="${v}" class="${mode === v ? 'on' : ''}" aria-pressed="${mode === v}">${icon(ic)}${h(label)}</button>`).join('')}</div>
    <button class="week-bar" data-do="week"><span>${h('week')}</span><b>${week()}</b><em>${h('change')}${icon('down')}</em></button>
    ${ways[mode]()}</div></div>`;
}

export async function grade(id) {
  const c = await call('course', { course: id }); if (!c) return '';
  if (!c.students.length) return needStudents(id, 'grades');
  on.marks_file = () => fromFile(c, 'marks');
  if (!c.items.length) return `${topbar(h('grades'), { back: `#/course/${id}` })}${empty('chart', t('no_items'), `<a class="btn primary" href="#/items/${id}">${h('step_items')}</a><button class="soft" data-do="marks_file">${icon('upload')}${h('marks_file')}</button>`)}`;
  if (!c.items.some(i => i.id === itemOf[id])) itemOf[id] = c.items[0].id;
  let current = null, saved = null;   // saved: whose mark went in last
  const item = () => c.items.find(i => i.id === itemOf[id]);
  const count = () => c.students.filter(p => p.scores[item().id] !== undefined).length;

  // The mark with its bonus and its minus, written out as a sum.
  const sum = () => {
    const x = item().id, now = standing(current), plus = current.gifts[x] || 0, minus = now.off.items[x] || 0;
    return plus || minus ? `<p class="sum" dir="ltr" data-tip="mark_sum"><b>${current.scores[x]}</b>${plus ? `<em class="up">+ ${plus}</em>` : ''}${minus ? `<em class="down">− ${minus}</em>` : ''}<span>=</span><b>${now.mark(x)}</b></p>` : '';
  };
  // A mark that is in already is said first, and the box to write another one comes only when it is asked for.
  let changing = false;
  const card = () => {
    const have = current.scores[item().id];
    if (have !== undefined && !changing) return `<div class="who-card">${head(current.name, current.id, current.photo)}
      ${markedNote(t('already', { score: outOf(have, item().max) }), h('already_ask'))}${sum()}<button class="wide primary" data-do="change_mark">${icon('edit')}${h('change_mark')}</button>
      ${bonusAsk(c, current)}</div>`;
    return `<div class="who-card">${head(current.name, current.id, current.photo)}
      ${have !== undefined ? `<p class="say-big">${h('already_now', { score: outOf(have, item().max) })}</p>` : ''}<form data-do="save" data-tip="save_score"><label class="scorebox"><textarea name="score" inputmode="decimal" enterkeyhint="done" dir="ltr" maxlength="6" required aria-label="${h('score')}" placeholder="—" ${QUIET}></textarea>${item().max ? `<span dir="ltr">/ ${item().max}</span>` : ''}</label>
      <button class="wide submit">${icon('check')}${h(have !== undefined ? 'save_new_mark' : 'submit_score')}</button></form>${have !== undefined ? `<button class="link" data-do="keep_mark">${h('back')}</button>` : ''}</div>`;
  };
  const scoreBox = () => $('#student textarea[name=score]');
  on.change_mark = () => { changing = true; show(); scoreBox().focus(); };
  on.keep_mark = () => { changing = false; show(); };
  const show = animate => { $('#student').innerHTML = card(); if (animate) $('#student').firstElementChild.classList.add('pop-in'); };
  on.find = input => {
    const p = find(c, input.value);
    if (p) {
      if (current !== p) { current = p; changing = false; show(true); }
      // Straight on to the score box, unless a longer ID may still be coming. There is none while a mark is in.
      if (!longer(c, p)) scoreBox()?.focus({ preventScroll: true });
      return;
    }
    current = null;
    $('#student').innerHTML = notFound(c, input.value);
  };
  on.enter = box => { if (current && scoreBox()) scoreBox().focus(); else box.blur(); };
  // Another item keeps the student: the one in the box, or the one whose mark has just been saved.
  on.item = b => {
    if (b.dataset.id === item().id) return;
    itemOf[id] = b.dataset.id;
    for (const x of $$('.chips.scroll .chip-btn')) { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }
    b.scrollIntoView({ inline: 'center', block: 'nearest', behavior: still() ? 'auto' : 'smooth' });
    $('#count').textContent = count();
    const box = $('#lookup');
    if (!box.value.trim() && saved) box.value = saved.id;
    current = null; on.find(box);
    refresh();
  };
  // Colleagues record too. What they added since the page was opened comes in with the change of item.
  const refresh = async () => {
    const box = $('#lookup'), fresh = await S.api.call('course', { course: id }).catch(() => null);
    if (!fresh || !box.isConnected) return;
    if (!fresh.items.some(i => i.id === itemOf[id])) return S.render();
    const before = current && JSON.stringify([current.scores, current.gifts]);
    c.students = fresh.students; c.items = fresh.items;
    current = current && c.students.find(p => p.id === current.id) || null;
    $('#count').textContent = count();
    if (current && !scoreBox()?.value && before !== JSON.stringify([current.scores, current.gifts])) { show(); scoreBox()?.focus({ preventScroll: true }); }
  };
  tell.item = b => itemFacts(c, c.items.find(i => i.id === b.dataset.id), renderKeeping);
  on.bonus_put = b => bonusSheet(c, current, () => show(), b.dataset.id);
  on.save = async f => {
    const p = current, x = item(), r = await call('score', { course: id, item: x.id, student: p.id, score: f.elements.score.value }, f);
    if (!r) return;
    Object.assign(p, r.record);
    celebrate(`${p.name} · ${p.scores[x.id]}`); tellBack(r);
    current = null; saved = p;
    $('#lookup').value = ''; $('#lookup').focus();
    $('#student').innerHTML = markedNote(t('last_saved', { score: outOf(p.scores[x.id], x.max) }), `${bdi(p.name)} · ${bdi(x.name)}`, 'new pop-in');
    $('#count').textContent = count();
  };
  on.after = () => {
    $('#lookup').addEventListener('focus', e => e.target.select());
    $('.chips.scroll .on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
    if (keys()) $('#lookup').focus();
  };

  return `${topbar(h('grades'), { back: `#/course/${id}` })}
    <div class="chips scroll">${c.items.map(i => `<button class="chip-btn ${i.id === item().id ? 'on' : ''}" data-do="item" data-tip="pick_item" data-id="${i.id}" aria-pressed="${i.id === item().id}">${bdi(i.name)}</button>`).join('')}</div>
    <div class="split even"><div><p class="tally"><b id="count">${count()}</b><span>${h('marked_n', { n: c.students.length })}</span><bdi>${esc(c.name)}</bdi></p>
    ${idBox()}<button class="link" data-do="marks_file">${h('marks_file')}</button></div><div><div id="student" aria-live="polite"></div>${awaiting()}</div></div>`;
}
