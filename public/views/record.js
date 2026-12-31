// Recording: attendance (by ID or by scanning) and scores (by ID).
import { S, on, tell, t, h, esc, icon, bdi, call, pick, confirmSheet, celebrate, toast, topbar, empty, avatar, renderTab, scanner, stopCamera, still, $ } from '../ui.js';
import { WEEKS, MIDTERM, OPEN_WEEKS, digits, totals } from '../core.js';
import { itemGroup, taken, less } from '../workbook.js';
import { queueSync } from '../sheets.js';

const weekOf = {}, modeOf = {}, itemOf = {};
const blank = { present: false, bonus: 0, minus: 0 };
// Where minuses of one week came from. One given without a place came off the bonus.
const placesOf = w => Object.entries(w.from || (w.minus ? { bonus: w.minus } : {}));
// Start on the week of the term, or else on the latest week that already has attendance.
const latestWeek = students => Math.max(1, ...students.flatMap(p => Object.entries(p.weeks).filter(([, w]) => w.present).map(([n]) => Number(n))));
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
const head = (name, id) => `<div class="who-head">${avatar(name)}<div class="grow"><h2>${bdi(name)}</h2><p class="id"><bdi dir="ltr">${esc(id)}</bdi></p></div></div>`;
// Another ID that goes on from what is typed, so the typing may not be over.
const longer = (c, p) => c.students.some(x => x !== p && x.id.toLowerCase().startsWith(p.id.toLowerCase()));
const needStudents = (id, title) => `${topbar(h(title), { back: `#/course/${id}` })}${empty('people', t('no_students'), `<a class="btn primary" href="#/students/${id}">${h('step_students')}</a>`)}`;
const idBox = () => `<label class="idbox"><input id="sid" data-on="find" inputmode="numeric" maxlength="20" autocomplete="off" dir="ltr" placeholder="${h('type_id')}" aria-label="${h('student_id')}"></label>`;

export async function attend(id) {
  const c = await call('course', { course: id }); if (!c) return '';
  if (!c.students.length) return needStudents(id, 'attendance');
  const mode = modeOf[id] ||= 'id';
  weekOf[id] ||= OPEN_WEEKS.includes(S.me.term.week) ? S.me.term.week : latestWeek(c.students);
  let current = null, via = 'id';
  const week = () => weekOf[id];
  const count = () => c.students.filter(p => p.weeks[week()]?.present).length;

  // After a scan: on to the next student, or look one up by ID instead.
  const onward = () => `<div class="two"><button class="adjust go-next" data-do="next">${h('next_student')}${icon('next')}</button><button class="adjust go-search" data-do="search">${icon('search')}${h('search_id')}</button></div>`;
  const placeName = from => ({ bonus: t('place_bonus'), attendance: t('place_attendance') })[from] || c.items.find(i => i.id === from)?.name || '';
  const card = () => {
    const w = current.weeks[week()] || blank;
    const chips = [w.bonus ? `<button class="chip green pop" data-do="undo" data-k="bonus" aria-label="${h('undo_bonus')}"><bdi dir="ltr">+${w.bonus}</bdi> ${h('bonus')}${icon('x')}</button>` : '',
      ...placesOf(w).map(([from, n]) => `<button class="chip red pop" data-do="undo" data-k="minus" data-from="${from}" aria-label="${h('undo_minus')} ${h('taken_from', { name: placeName(from) })}"><bdi dir="ltr">−${n}</bdi> ${h('taken_from', { name: placeName(from) })}${icon('x')}</button>`)].join('');
    return `<div class="who-card">${head(current.name, current.id)}<div class="chips center">${chips}</div>
      <button class="wide submit ${w.present ? 'done' : ''}" data-do="present" data-tip="${w.present ? 'present_done' : 'present'}">${icon('check')}<span>${h(w.present ? 'submitted' : 'submit_attendance')} · ${h('week_n', { n: week() })}</span></button>
      <div class="two"><button class="adjust minus" data-do="minus">${icon('minus')}${h('minus')}</button><button class="adjust bonus" data-do="bonus">${icon('plus')}${h('bonus')}</button></div>${mode === 'qr' ? onward() : ''}</div>`;
  };
  const show = (animate = false) => {
    const box = $('#student'); if (!box) return;
    box.innerHTML = current ? card() : line(S.camera ? t('point_camera') : '');
    if (animate && current) box.firstElementChild.classList.add('pop-in');
  };
  const apply = result => { current.weeks = result.record.weeks; current.status = result.status; show(); $('#count').textContent = count(); queueSync(id); };

  tell.week = () => ({ title: t('week_n', { n: week() }) });
  on.week = async () => {
    const chosen = await pick(t('week'), Array.from({ length: WEEKS }, (_, i) => [i + 1, i + 1, i + 1 === MIDTERM ? t('midterm') : '', i + 1 === MIDTERM]), week(), { grid: true });
    if (chosen) { weekOf[id] = Number(chosen); S.render(); }
  };
  on.mode = b => { if (modeOf[id] !== b.dataset.v) { modeOf[id] = b.dataset.v; stopCamera(); renderTab('.tabline'); } };
  on.find = input => {
    const p = find(c, input.value);
    if (p) { if (current !== p) { current = p; via = 'id'; show(true); } return; }
    current = null;
    $('#student').innerHTML = notFound(c, input.value);
  };
  on.present = async () => {
    const p = current, was = p.weeks[week()]?.present;
    if (was && !await confirmSheet(t('unmark_ask', { name: p.name, n: week() }), t('unmark'), true)) return;
    const r = await call('attend', { course: id, week: week(), student: p.id, present: !was, via });
    if (!r) return;
    current = p; apply(r);
    if (!was) celebrate(p.name);
    $('#sid')?.select();
  };
  const adjust = async (kind, amount, button, from) => {
    const r = await call('adjust', { course: id, week: week(), student: current.id, kind, amount, from, via });
    if (!r) return;
    if (amount > 0) float(button, kind === 'bonus' ? '+1' : '−1', kind);
    apply(r);
  };
  on.bonus = b => adjust('bonus', 1, b);
  // A minus asks where it comes from: the bonus, the attendance or a marked item, but never the midterm.
  on.minus = async b => {
    const all = totals(current.weeks), off = taken(current.weeks), present = less(all.attended, off.attendance), bonus = all.bonus - off.bonus;
    const from = await pick(t('minus_from'), [
      ['bonus', placeName('bonus'), `\u2066${bonus > 0 ? '+' : ''}${bonus}\u2069`], ['attendance', placeName('attendance'), String(present), present < 1],
      ...c.items.filter(i => itemGroup(i.name) !== 'mid').map(i => {
        const left = less(current.scores[i.id] ?? NaN, off.items[i.id] || 0);
        return [i.id, i.name, Number.isNaN(left) ? t('not_marked') : `\u2066${left}${i.max ? ` / ${i.max}` : ''}\u2069`, !(left >= 1)];
      }),
    ]);
    if (from) adjust('minus', 1, b, from);
  };
  on.undo = b => adjust(b.dataset.k, -1, null, b.dataset.from);

  const scanned = async token => {
    const r = await call('scan', { course: id, token }); if (!r) return;
    const p = c.students.find(x => x.id === r.id);
    if (p) { current = p; via = 'qr'; show(true); $('#student').firstElementChild.scrollIntoView({ block: 'end', behavior: still() ? 'auto' : 'smooth' }); return; }
    current = null;
    $('#student').innerHTML = `<div class="who-card pop-in">${head(r.name || r.id, r.id)}<p class="alert">${h('not_in_course')}</p>${r.name ? `<button class="wide soft" data-do="enroll" data-id="${esc(r.id)}" data-name="${esc(r.name)}">${icon('plus')}${h('add_to_course')}</button>` : ''}${onward()}</div>`;
  };
  on.enroll = async b => {
    if (!await call('addStudents', { course: id, text: `${b.dataset.id}\t${b.dataset.name}` })) return;
    const fresh = await call('course', { course: id }); if (!fresh) return;
    c.students = fresh.students; current = c.students.find(x => x.id === b.dataset.id); via = 'qr'; show(true); queueSync(id);
  };
  on.camera = async b => {
    if (S.camera) { stopCamera(); $('#cam').innerHTML = ''; $('#cam').hidden = true; b.innerHTML = `${icon('scan')}${h('open_camera')}`; if (!current) show(); return; }
    $('#cam').hidden = false;
    if (!await scanner($('#cam'), scanned)) { $('#cam').hidden = true; return toast(t(S.api.preview ? 'no_camera_preview' : 'no_camera'), true); }
    b.innerHTML = `${icon('x')}${h('close_camera')}`;
    if (!current) show();
  };
  let turned = false; // the preview's button is standing in for the camera
  on.next = async () => {
    if (turned && !S.camera) return pretend();
    current = null; show();
    scrollTo({ top: 0, behavior: still() ? 'auto' : 'smooth' });
    if (!S.camera) await on.camera($('[data-do=camera]'));
  };
  on.search = async () => { modeOf[id] = 'id'; stopCamera(); await S.render(); $('#sid')?.focus(); };
  // The preview cannot use the camera, so this stands in for pointing it at a student.
  let turn = 0;
  on.pretend = () => { turned = true; return pretend(); };
  const pretend = async () => scanned(await S.api.sampleQr(c.students[turn++ % c.students.length].id));
  on.after = () => { show(); $('#sid')?.addEventListener('focus', e => e.target.select()); if (mode === 'id' && matchMedia('(pointer:fine)').matches) $('#sid')?.focus(); };

  return `${topbar(h('attendance'), { back: `#/course/${id}` })}
    <p class="tally"><b id="count">${count()}</b><span>/ ${c.students.length} ${h('present')}</span><bdi>${esc(c.name)}</bdi></p>
    <div class="tabline"><button data-do="mode" data-tip="mode_id" data-v="id" class="${mode === 'id' ? 'on' : ''}" aria-pressed="${mode === 'id'}">${icon('card')}${h('by_id')}</button><button data-do="mode" data-tip="mode_qr" data-v="qr" class="${mode === 'qr' ? 'on' : ''}" aria-pressed="${mode === 'qr'}">${icon('qr')}${h('by_qr')}</button></div>
    <button class="week-bar" data-do="week"><span>${h('week')}</span><b>${week()}</b><em>${h('change')}${icon('down')}</em></button>
    ${mode === 'id' ? idBox() : `<div id="cam" class="cam" hidden></div><button class="wide primary" data-do="camera">${icon('scan')}${h('open_camera')}</button>
      ${S.api.sampleQr ? `<button class="wide soft" data-do="pretend">${icon('qr')}${h('pretend_scan')}</button>` : ''}`}
    <div id="student" aria-live="polite"></div>`;
}

export async function grade(id) {
  const c = await call('course', { course: id }); if (!c) return '';
  if (!c.students.length) return needStudents(id, 'grades');
  if (!c.items.length) return `${topbar(h('grades'), { back: `#/course/${id}` })}${empty('chart', t('no_items'), `<a class="btn primary" href="#/items/${id}">${h('step_items')}</a>`)}`;
  if (!c.items.some(i => i.id === itemOf[id])) itemOf[id] = c.items[0].id;
  let current = null, last = '';
  const item = () => c.items.find(i => i.id === itemOf[id]);
  const count = () => c.students.filter(p => p.scores[item().id] !== undefined).length;

  const card = () => {
    const have = current.scores[item().id], off = taken(current.weeks).items[item().id];
    return `<div class="who-card">${head(current.name, current.id)}
      <form data-do="save" data-tip="save_score"><label class="scorebox"><input name="score" inputmode="decimal" autocomplete="off" dir="ltr" maxlength="6" required aria-label="${h('score')}" placeholder="—">${item().max ? `<span dir="ltr">/ ${item().max}</span>` : ''}</label>
      ${have !== undefined ? `<p class="note">${h('already', { score: have })}${off ? `<br>${h('minus_here', { n: off, left: less(have, off) })}` : ''}</p>` : ''}<button class="wide submit">${icon('check')}${h('submit_score')}</button></form></div>`;
  };
  on.item = b => { itemOf[id] = b.dataset.id; S.render(); };
  on.find = input => {
    const p = find(c, input.value);
    if (p) {
      if (current !== p) { current = p; $('#student').innerHTML = card(); $('#student').firstElementChild.classList.add('pop-in'); }
      // Straight on to the score box, unless a longer ID may still be coming.
      if (!longer(c, p)) $('#student input[name=score]').focus({ preventScroll: true });
      return;
    }
    current = null;
    $('#student').innerHTML = notFound(c, input.value);
  };
  on.save = async f => {
    const p = current, r = await call('score', { course: id, item: item().id, student: p.id, score: f.elements.score.value });
    if (!r) { f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake'); return; }
    p.scores = r.record.scores; queueSync(id);
    celebrate(`${p.name} · ${p.scores[item().id]}`);
    last = t('last_saved', { name: p.name, score: p.scores[item().id] });
    current = null;
    $('#sid').value = ''; $('#sid').focus();
    $('#student').innerHTML = line(last);
    $('#count').textContent = count();
  };
  on.after = () => {
    $('#sid').addEventListener('focus', e => e.target.select());
    $('.chips.scroll .on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
    if (matchMedia('(pointer:fine)').matches) $('#sid').focus();
  };

  return `${topbar(h('grades'), { back: `#/course/${id}` })}
    <div class="chips scroll">${c.items.map(i => `<button class="chip-btn ${i.id === item().id ? 'on' : ''}" data-do="item" data-tip="pick_item" data-id="${i.id}">${bdi(i.name)}</button>`).join('')}</div>
    <p class="tally"><b id="count">${count()}</b><span>/ ${c.students.length} ${h('recorded')}</span><bdi>${esc(c.name)}</bdi></p>
    ${idBox()}<div id="student" aria-live="polite"></div>`;
}
