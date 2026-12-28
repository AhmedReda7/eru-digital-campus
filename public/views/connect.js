// Everything between a student and their assistant: chat, work, quizzes, office hours, approvals.
import { S, on, t, h, day, stamp, call, go, ask, toast, oops, card, title, empty, head, field, input, select, bdi, esc, icon, $, $$ } from '../ui.js';

const MAX = 2 * 1024 * 1024;
async function upload(file) {
  if (!file) return '';
  if (file.size > MAX) { toast(t('e_big_file'), true); return null; }
  const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = no; r.readAsDataURL(file); });
  try { return (await S.api.upload({ name: file.name, data })).id; } catch (e) { oops(e); return null; }
}
on.getfile = async b => {
  if (S.api.limited) return toast(t('no_download'), true);
  try {
    const f = await S.api.file(b.dataset.id), a = document.createElement('a');
    // Always a download, never opened inside the site.
    a.href = URL.createObjectURL(new Blob([Uint8Array.from(atob(f.data), c => c.charCodeAt(0))], { type: 'application/octet-stream' }));
    a.download = f.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  } catch (e) { oops(e); }
};
const fileChip = f => f ? `<button type="button" class="filechip" data-do="getfile" data-id="${esc(f.id)}">${icon('clip')}<bdi>${esc(f.name)}</bdi><small>${Math.max(1, Math.round(f.size / 1024))} KB</small></button>` : '';
const initial = name => `<i class="avatar" aria-hidden="true">${esc([...String(name).trim()][0] || '?')}</i>`;
const clock = ms => new Date(ms).toLocaleTimeString(S.lang === 'ar' ? 'ar-EG-u-nu-latn' : S.lang, { hour: '2-digit', minute: '2-digit' });

/* ---------- chat ---------- */
export async function chats() {
  const list = await call('threads'); if (!list) return '';
  const row = x => `<a class="thread" href="#/chat/${encodeURIComponent(x.id)}">${x.kind === 'g' ? `<i class="avatar group">${icon('people')}</i>` : initial(x.name)}
    <span><strong>${bdi(x.kind === 'g' ? `${x.course} · ${x.section}` : x.name)}</strong><small>${x.last ? `${x.last.mine ? h('you') + ': ' : ''}<bdi>${esc(x.last.deleted ? t('msg_deleted') : x.last.text)}</bdi>` : h(x.kind === 'g' ? 'section_chat' : 'private_chat') + ' · ' + bdi(x.course)}</small></span>
    <em>${x.last ? `<small>${esc(day(x.last.at) === day(Date.now()) ? clock(x.last.at) : day(x.last.at))}</small>` : ''}${x.unread ? `<b>${x.unread}</b>` : ''}</em></a>`;
  on.after = () => {
    const box = $('#find');
    if (box) box.oninput = () => $$('.thread').forEach(a => { a.hidden = !a.textContent.toLowerCase().includes(box.value.trim().toLowerCase()); });
  };
  return `${head(h('chats'))}${list.length > 6 ? `<input id="find" type="search" placeholder="${h('search')}" aria-label="${h('search')}">` : ''}${card(list.map(row).join('') || empty('no_chats', 'chat'), 'flush')}`;
}

export async function chat(raw) {
  const thread = decodeURIComponent(raw || ''), d = await call('thread', { thread }); if (!d) return '';
  let seenKey = '';
  const bubbles = v => {
    let last = '';
    return v.messages.map(m => {
      const date = day(m.at, { weekday: 'short', day: 'numeric', month: 'short' }), sep = date === last ? '' : `<p class="daysep"><span>${esc(date)}</span></p>`; last = date;
      return `${sep}<div class="msg ${m.mine ? 'mine' : ''} ${m.deleted ? 'gone' : ''}">${v.kind === 'g' && !m.mine ? `<strong class="${m.staff ? 'staff' : ''}">${bdi(m.from)}${m.staff ? ' · ' + h('ta') : ''}</strong>` : ''}
        ${m.deleted ? `<span>${h('msg_deleted')}</span>` : `${m.text ? `<span dir="auto">${esc(m.text)}</span>` : ''}${fileChip(m.file)}`}
        <small>${esc(clock(m.at))}${m.mine && d.kind === 'd' && !m.deleted ? ` <b class="${m.seen ? 'seen' : ''}" title="${h(m.seen ? 'seen' : 'sent')}">${m.seen ? '✓✓' : '✓'}</b>` : ''}${!m.deleted && (m.mine || v.mine) ? ` <button type="button" data-do="delmsg" data-id="${m.id}" aria-label="${h('remove')}">×</button>` : ''}</small></div>`;
    }).join('') || empty('say_hello', 'chat');
  };
  const paint = v => {
    const box = $('#msgs'); if (!box) return;
    const key = JSON.stringify(v.messages.map(m => [m.id, m.seen, m.deleted])); if (key === seenKey) return;
    const atEnd = !seenKey || innerHeight + scrollY >= document.body.scrollHeight - 160;
    seenKey = key; box.innerHTML = bubbles(v);
    if (atEnd) scrollTo(0, document.body.scrollHeight);
  };
  // Vercel functions have no live sockets, so the open chat asks for news every few seconds.
  const refresh = async () => {
    if (document.hidden || !$('#msgs')) return;
    let v; try { v = await S.api.call('thread', { thread }); } catch { return; }
    const fresh = v.messages.some(m => !m.mine) && JSON.stringify(v.messages.map(m => [m.id, m.seen, m.deleted])) !== seenKey;
    paint(v); if (fresh) S.api.call('markRead', { thread }).catch(() => {});
  };
  let sending = false;
  on.say = async f => {
    if (sending) return; sending = true;
    try {
      const picked = f.querySelector('input[type=file]').files[0], file = await upload(picked);
      if (file === null || (!f.message.value.trim() && !file)) return;
      if (await call('send', { thread, message: f.message.value, file })) { f.reset(); $('#picked').textContent = ''; await refresh(); scrollTo(0, document.body.scrollHeight); }
    } finally { sending = false; }
  };
  on.delmsg = async b => { if (await ask(t('delete_msg')) && await call('deleteMessage', { message: b.dataset.id })) refresh(); };
  on.taonly = async b => { if (await call('chatMode', { thread, taOnly: b.checked })) S.render(); };
  on.after = () => {
    paint(d); call('markRead', { thread });
    S.timers.push(setInterval(refresh, 4000));
    const f = $('form[data-do=say]'); if (!f) return;
    f.message.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(pointer:fine)').matches) { e.preventDefault(); f.requestSubmit(); } };
    f.querySelector('input[type=file]').onchange = e => { $('#picked').textContent = e.target.files[0]?.name || ''; };
  };
  const locked = d.kind === 'g' && d.taOnly && !d.mine;
  return `<div class="chat-head"><a class="icon btn" href="#/chats" aria-label="${h('chats')}"><span class="flip">‹</span></a>${d.kind === 'g' ? `<i class="avatar group">${icon('people')}</i>` : initial(d.name)}<span><strong>${bdi(d.name)}</strong><small>${bdi(d.course)}</small></span></div>
    ${d.kind === 'g' && d.mine ? `<label class="check"><input type="checkbox" data-do="taonly" ${d.taOnly ? 'checked' : ''}> <span>${h('only_me')}</span></label>` : ''}
    <div id="msgs" class="msgs" aria-live="polite"></div>
    ${locked ? `<p class="composer muted">${h('e_ta_only')}</p>` : `<form data-do="say" class="composer"><label class="icon btn" title="${h('attach')}">${icon('clip')}<input type="file" hidden></label><textarea name="message" rows="1" maxlength="1000" placeholder="${h('type_msg')}" aria-label="${h('type_msg')}" dir="auto"></textarea><button class="primary" aria-label="${h('send')}"><span class="flip">➤</span></button><small id="picked"></small></form>`}`;
}

/* ---------- assignments and quizzes ---------- */
// One block per question: first line is the question, then the choices; * marks the right one.
export const parseQuiz = src => String(src).split(/\n\s*\n/).map(b => b.split('\n').map(l => l.trim()).filter(Boolean)).filter(l => l.length).map(([text, ...rest]) => ({
  text, options: rest.map(o => o.replace(/^\*\s*/, '')), correct: rest.filter(o => o.startsWith('*')).length === 1 ? rest.findIndex(o => o.startsWith('*')) : -1,
}));
const href = x => `#/${x.mode === 'quiz' ? 'quiz' : 'hw'}/${x.id}`;

export async function work(cid) {
  const d = await call('work', { course: cid }); if (!d) return '';
  const staff = S.me.role === 'ta';
  on.newwork = async f => {
    const mode = f.dataset.mode;
    const r = await call('createWork', { course: cid, mode, name: f.work_name.value, max: f.max.value, text: f.about.value, close: new Date(f.close.value).getTime(), open: f.open.value ? new Date(f.open.value).getTime() : 0,
      ...(mode === 'quiz' ? { minutes: f.minutes.value, questions: parseQuiz(f.questions.value) } : { allowLate: f.late.checked }) });
    if (r) { toast(t('sent')); S.render(); }
  };
  const form = mode => card(`<details><summary>${icon('plus')}${h(mode === 'quiz' ? 'new_quiz' : 'new_assignment')}</summary><form data-do="newwork" data-mode="${mode}">
    ${input('work_name', 'required maxlength="60"', t('title'))}<div class="row">${input('max', 'type="number" min="1" max="1000" step="0.5" required', t('max'))}${mode === 'quiz' ? input('minutes', 'type="number" min="1" max="300" required value="15"') : ''}</div>
    <div class="row">${input('open', 'type="datetime-local"', t('opens'))}${input('close', 'type="datetime-local" required', t('closes'))}</div>
    ${field(t('instructions'), '<textarea name="about" rows="3" maxlength="4000" dir="auto"></textarea>')}
    ${mode === 'quiz' ? `${field(t('questions'), `<textarea name="questions" rows="9" required dir="auto" placeholder="${h('quiz_example')}"></textarea>`)}<small>${h('quiz_help')}</small>` : `<label class="check"><input type="checkbox" name="late"> <span>${h('allow_late')}</span></label>`}
    <button class="primary">${h('create')}</button></form></details>`);
  return `${head(h('work'), bdi(d.course))}${card(d.items.map(x => `<a class="line" href="${href(x)}"><span>${bdi(x.name)}<small>${h(x.mode === 'quiz' ? 'k_quiz' : 'k_assignment')} · ${h('closes')} ${esc(stamp(x.close))}</small></span>${staff
    ? `<span class="chip">${h('turned_in', { n: x.done })}</span>` : `<span class="chip ${x.done ? 's-present' : Date.now() > x.close ? 's-absent' : 's-late'}">${h(x.done ? 'done_s' : Date.now() > x.close ? 'closed_s' : Date.now() < x.open ? 'soon' : 'open_s')}</span>`}</a>`).join('') || empty('empty_list', 'book'))}${staff ? form('assignment') + form('quiz') : ''}`;
}

export async function hw(id) {
  const d = await call('assignment', { item: id }); if (!d) return '';
  const top = `${head(bdi(d.name), `${bdi(d.course)} · ${h('closes')} ${esc(stamp(d.close))} · <bdi>/${d.max}</bdi>`)}${d.about ? card(`<p class="pre" dir="auto">${esc(d.about)}</p>`) : ''}`;
  const link = v => v.link ? `<a class="btn" target="_blank" rel="noopener noreferrer" href="${esc(v.link)}">${h('open_link')}</a>` : '';
  const body = v => `${v.text ? `<p class="pre" dir="auto">${esc(v.text)}</p>` : ''}<div class="row">${fileChip(v.file)}${link(v)}</div><small>${esc(stamp(v.at))}${v.late ? ` · <span class="alert">${h('late')}</span>` : ''}</small>`;
  if (S.me.role !== 'student') {
    on.grade = async f => { if (await call('grade', { item: id, student: f.dataset.id, score: f.score.value, feedback: f.feedback.value })) { toast(t('saved_ok')); S.render(); } };
    const in_ = d.students.filter(s => s.sub), out = d.students.filter(s => !s.sub);
    return `${top}<p class="muted">${h('turned_in', { n: in_.length })} · ${h('missing', { n: out.length })}</p>${in_.map(s => card(`<div class="split between"><strong>${bdi(s.name)}</strong>${s.score !== null ? `<span class="chip s-present"><bdi>${s.score} / ${d.max}</bdi></span>` : ''}</div>${body(s.sub)}
      <form data-do="grade" data-id="${esc(s.id)}" class="row">${input('score', `type="number" min="0" max="${d.max}" step="0.25" required value="${s.score ?? ''}"`)}${input('feedback', `maxlength="1000" value="${esc(s.sub.feedback)}" dir="auto"`)}<button class="primary">${h('save')}</button></form>`)).join('')}
      ${out.length ? card(`<details><summary>${h('not_turned_in')} (${out.length})</summary>${out.map(s => `<div class="line"><span>${bdi(s.name)}<small>${bdi(s.id)}</small></span></div>`).join('')}</details>`) : ''}<a class="btn wide" href="#/gradebook/${d.courseId}">${h('publish_from_gradebook')}</a>`;
  }
  const closed = d.graded || d.published || d.now < d.open || (d.now > d.close && !d.allowLate);
  on.turnin = async f => {
    const file = await upload(f.querySelector('input[type=file]').files[0]); if (file === null) return;
    const r = await call('submitWork', { item: id, message: f.answer.value, link: f.link.value, file }); if (r) { toast(t(r.late ? 'sent_late' : 'sent')); S.render(); }
  };
  return `${top}${d.published ? card(`<p class="big"><bdi>${d.score ?? '—'} / ${d.max}</bdi></p>${d.mine?.feedback ? `<p dir="auto">${esc(d.mine.feedback)}</p>` : ''}`, 'center') : ''}
    ${d.mine ? card(title(h('my_submission'), 'check') + body(d.mine)) : ''}
    ${closed ? (d.mine ? '' : card(empty(d.now < d.open ? 'e_not_open' : 'e_deadline', 'alert'))) : card(`${title(h(d.mine ? 'replace_sub' : 'turn_in'), 'sheet')}<form data-do="turnin">${field(t('answer'), `<textarea name="answer" rows="5" maxlength="4000" dir="auto">${esc(d.mine?.text || '')}</textarea>`)}${input('link', `type="url" dir="ltr" placeholder="https://" value="${esc(d.mine?.link || '')}"`, t('link'))}${field(t('file_limit'), '<input type="file">')}<button class="primary">${h('turn_in')}</button></form>`)}`;
}

export async function quiz(id) {
  const d = await call('quiz', { item: id }); if (!d) return '';
  const top = head(bdi(d.name), `${bdi(d.course)} · ${h('q_count', { n: d.count })} · ${h('minutes_n', { n: d.minutes })} · <bdi>/${d.max}</bdi>`);
  if (S.me.role !== 'student') return `${top}${card(title(h('results'), 'chart') + d.students.map(s => `<div class="line"><span>${bdi(s.name)}</span><span class="chip ${s.done ? 's-present' : ''}">${s.done ? `<bdi>${s.score} / ${d.max}</bdi>` : h('not_solved')}</span></div>`).join(''))}
    ${card(title(h('questions'), 'eye') + d.questions.map((q, i) => `<div class="block"><strong dir="auto">${i + 1}. ${esc(q.text)}</strong><small>${h('right_n', { n: q.right })}</small>${q.options.map((o, j) => `<span class="${j === q.correct ? 'good' : 'muted'}" dir="auto">${j === q.correct ? '✓' : '○'} ${esc(o)}</span>`).join('')}</div>`).join(''))}<a class="btn wide" href="#/gradebook/${d.courseId}">${h('publish_from_gradebook')}</a>`;
  if (d.state === 'running') {
    const key = `quiz-${id}-${S.me.id}`; let chosen = {};
    try { chosen = JSON.parse(sessionStorage.getItem(key)) || {}; } catch {}
    let done = false;
    const submit = async () => {
      if (done) return; done = true;
      const total = d.count, answers = Array.from({ length: total }, (_, i) => chosen[i] ?? -1);
      if (await call('answerQuiz', { item: id, answers })) { try { sessionStorage.removeItem(key); } catch {} toast(t('sent')); }
      S.render();
    };
    on.finish = async () => { const left = d.count - Object.keys(chosen).length; if (await ask(left ? t('submit_left', { n: left }) : t('submit_quiz'))) submit(); };
    on.after = () => {
      const tick = () => { const s = Math.max(0, Math.round((d.ends - Date.now()) / 1000)); const el = $('#clock'); if (el) el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; if (!s) submit(); };
      tick(); S.timers.push(setInterval(tick, 1000));
      $$('input[type=radio]').forEach(r => r.onchange = () => { chosen[r.name.slice(1)] = +r.value; try { sessionStorage.setItem(key, JSON.stringify(chosen)); } catch {} });
    };
    return `${top}<p class="clock" id="clock" role="timer"></p>${d.questions.map((q, n) => card(`<fieldset><legend dir="auto">${n + 1}. ${esc(q.text)}</legend>${q.options.map((o, j) => `<label class="opt"><input type="radio" name="q${q.i}" value="${j}" ${chosen[q.i] === j ? 'checked' : ''}><span dir="auto">${esc(o)}</span></label>`).join('')}</fieldset>`)).join('')}<button class="primary wide" data-do="finish">${h('submit_quiz')}</button>`;
  }
  on.begin = async () => { if (await ask(t('start_quiz_confirm', { n: d.minutes })) && await call('startQuiz', { item: id })) S.render(); };
  const note = { ready: `<p>${h('quiz_rules')}</p><button class="primary wide" data-do="begin">${h('start_quiz')}</button>`, soon: `<p>${h('opens')} ${esc(stamp(d.open))}</p>`, over: empty('e_deadline', 'alert'),
    done: d.published ? `<p class="big"><bdi>${d.score ?? '—'} / ${d.max}</bdi></p>` : empty('quiz_sent', 'check') }[d.state];
  return `${top}${d.about ? card(`<p class="pre" dir="auto">${esc(d.about)}</p>`) : ''}${card(note, 'center')}${d.state === 'done' ? d.questions.map((q, n) => card(`<strong dir="auto">${n + 1}. ${esc(q.text)}</strong>${q.options.map((o, j) => `<span class="${j === q.correct ? 'good' : j === q.chosen ? 'alert' : 'muted'}" dir="auto">${j === q.correct ? '✓' : j === q.chosen ? '✗' : '○'} ${esc(o)}</span>`).join('')}`)).join('') : ''}`;
}

/* ---------- office hours ---------- */
export async function office() {
  const list = await call('slots'); if (!list) return '';
  const staff = S.me.role === 'ta';
  on.newslots = async f => { if (await call('addSlots', { date: f.date.value, time: f.time.value, minutes: f.minutes.value, count: f.count.value, place: f.place.value })) S.render(); };
  on.book = async b => { const note = await ask(t('book_note'), true); if (note !== null && await call('bookSlot', { slot: b.dataset.id, note })) { toast(t('booked_ok')); S.render(); } };
  on.unbook = async b => { if (await ask(t('cancel_booking')) && await call('cancelSlot', { slot: b.dataset.id })) S.render(); };
  on.dropslot = async b => { if (await ask(t('remove_slot')) && await call('removeSlot', { slot: b.dataset.id })) S.render(); };
  const action = x => staff ? `<button class="icon" data-do="dropslot" data-id="${x.id}" aria-label="${h('remove')}">${icon('trash')}</button>`
    : x.mine ? `<button class="danger" data-do="unbook" data-id="${x.id}">${h('cancel')}</button>` : `<button class="primary" data-do="book" data-id="${x.id}">${h('book')}</button>`;
  const days = [...new Set(list.map(x => x.date))];
  return `${head(h('office_hours'), h(staff ? 'office_ta' : 'office_st'))}${staff ? card(`<details ${list.length ? '' : 'open'}><summary>${icon('plus')}${h('add_slots')}</summary><form data-do="newslots"><div class="row">${input('date', 'type="date" required')}${input('time', 'type="time" required', t('from_time'))}</div><div class="row">${input('minutes', 'type="number" min="5" max="180" required value="15"')}${input('count', 'type="number" min="1" max="20" required value="4"', t('how_many'))}</div>${input('place', 'required maxlength="60"')}<button class="primary">${h('add')}</button></form></details>`) : ''}
    ${days.map(dd => card(`<h2>${esc(day(new Date(dd + 'T12:00').getTime(), { weekday: 'long', day: 'numeric', month: 'long' }))}</h2>${list.filter(x => x.date === dd).map(x => `<div class="line"><span><bdi>${x.time}</bdi> · ${h('minutes_n', { n: x.minutes })}<small>${bdi([staff ? '' : x.ta, x.place].filter(Boolean).join(' · '))}</small>
      ${x.student ? `<small><b>${bdi(x.student)}</b>${x.note ? ' · ' + bdi(x.note) : ''}</small>` : ''}</span>${x.mine ? `<span class="chip s-present">${h('yours')}</span>` : ''}${action(x)}</div>`).join('')}`)).join('') || card(empty('no_slots', 'cal'))}`;
}
