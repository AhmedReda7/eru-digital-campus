import { S, on, t, h, day, stamp, iso, weekdays, call, go, card, title, empty, input, select, ring, bdi, esc, icon, isStaff, $ } from '../ui.js';
import { gameCard } from '../game.js';

const next = (courses, now) => {
  const d = new Date(now), hm = d.toTimeString().slice(0, 5);
  return courses.flatMap(c => c.sections.map(x => ({ ...x, course: c.name, courseId: c.id, in: (x.day - d.getDay() + 7) % 7 || (x.time >= hm ? 0 : 7) })))
    .sort((a, b) => a.in - b.in || a.time.localeCompare(b.time))[0];
};
const whenIn = x => x.in === 0 ? t('today') : x.in === 1 ? t('tomorrow') : weekdays()[x.day];

export async function home() {
  const d = await call('home'); if (!d) return '';
  const me = S.me, now = new Date(), hour = now.getHours(), quotes = t('quotes').split(';');
  const who = [me.title ? t(me.title) : '', me.name].filter(Boolean).join(' ');
  const up = next(d.courses, now.getTime());

  const hero = `<div class="greet"><div><p>${esc(day(now, { weekday: 'long', day: 'numeric', month: 'long' }))}</p><h1>${h(hour < 12 ? 'good_morning' : 'good_evening', { name: who })}</h1>
    ${me.motivation ? `<p class="quote">${esc(quotes[Math.floor(Date.now() / 864e5) % quotes.length])}</p>` : ''}</div>
    ${up ? `<div class="next"><small>${h('next_class')} · ${esc(whenIn(up))} <bdi>${esc(up.time)}</bdi></small><strong>${bdi(up.course)}</strong><small>${bdi(up.name + ' · ' + up.room)}</small><a class="btn" href="#/map">${icon('pin')}${h('map')}</a></div>` : ''}</div>`;

  const sections = c => c.sections.map(x => `<div class="line"><span>${bdi(x.name + ' · ' + x.room)}<small>${esc(weekdays()[x.day])} <bdi>${esc(x.time)}</bdi> · ${h('students_n', { n: x.count })}</small></span>${me.role === 'ta'
    ? `<button class="${x.open ? 'warnbtn' : 'primary'}" data-do="start" data-course="${c.id}" data-section="${x.id}">${h(x.open ? 'resume' : 'start')}</button>` : ''}</div>`).join('');

  const W = {};
  if (me.role === 'student') {
    W.work = card(title(h('to_do'), 'sheet') + (d.work.map(a => `<a class="line" href="#/${a.mode === 'quiz' ? 'quiz' : 'hw'}/${a.id}"><span>${bdi(a.name)}<small>${bdi(a.course)} · ${h('closes')} ${esc(stamp(a.close))}</small></span><span class="chip s-late">${h(a.mode === 'quiz' ? 'k_quiz' : 'k_assignment')}</span></a>`).join('') || empty('all_done', 'check')));
    W.checkin = card(`${title(h('checkin'), 'check')}<form data-do="checkin" class="row">${input('code', 'inputmode="numeric" maxlength="6" required autocomplete="off"')}<button class="primary">${h('record')}</button></form><a class="btn" href="#/myqr">${icon('qr')}${h('myqr')}</a>`);
    W.courses = card(title(h('my_courses'), 'book') + (d.courses.map(c => `<a class="course" href="#/course/${c.id}">${ring(c.pct, t('attendance'))}<span><strong>${bdi(c.name)}</strong><small>${[c.prof, c.sections[0]?.ta].filter(Boolean).map(bdi).join(' · ')}</small>
      <small class="${c.level ? 'alert' : ''}">${h('absences', { n: c.absences })}${c.level ? ' · ' + h('warning_n', { n: c.level }) : ''}</small></span></a>`).join('') || empty('no_courses_student', 'book')), 'wide2');
    W.grades = card(title(h('latest_grades'), 'chart') + (d.grades.map(g => `<a class="line" href="#/grades"><span>${bdi(g.name)}<small>${bdi(g.course)}</small></span><b><bdi>${g.score} / ${g.max}</bdi></b></a>`).join('') || empty('no_grades', 'chart')));
    W.join = card(`<details ${d.courses.length ? '' : 'open'}><summary>${icon('plus')}${h('join_section')}</summary><form data-do="joinme" class="row">${input('code', 'required maxlength="7" dir="ltr" autocomplete="off"', t('section_code'))}<button class="primary">${h('send')}</button></form></details>`);
  } else {
    W.attention = card(title(h('needs_you'), 'alert') + (d.attention.map(a => `<a class="line" href="#/gradebook/${a.courseId}"><span>${bdi(a.name)}<small>${bdi(a.course)}</small></span><span class="chip s-late">${a.kind === 'approve' ? h('to_approve') : h('missing', { n: a.n })}</span></a>`).join('')
      + (d.joins ? `<a class="line" href="#/requests"><span>${h('waiting_approval')}</span><span class="chip s-late">${d.joins}</span></a>` : '')
      + (d.requests ? `<a class="line" href="#/requests"><span>${h('open_requests')}</span><span class="chip s-absent">${d.requests}</span></a>` : '') || empty('all_done', 'check')));
    W.courses = card(title(h('my_courses'), 'book') + (d.courses.map(c => `<div class="block"><strong>${bdi(c.name)}</strong>${c.prof && me.role === 'ta' ? `<small>${h('prof')}: ${bdi(c.prof)}</small>` : ''}
      ${sections(c) || `<p class="muted">${h('need_section')}</p>`}<div class="row">${me.role === 'ta' ? `<a class="btn" href="#/work/${c.id}">${icon('sheet')}${h('work')}</a>` : ''}<a class="btn" href="#/gradebook/${c.id}">${icon('chart')}${h('gradebook')}</a><a class="btn" href="#/warnings/${c.id}">${icon('alert')}${h('warnings')}</a><a class="btn" href="#/manage/${c.id}">${icon('people')}${h('manage')}</a></div></div>`).join('') || empty('no_courses', 'book')), 'wide2');
  }
  W.deadlines = card(title(h('deadlines'), 'cal') + (d.deadlines.filter(x => x.due >= iso(now)).slice(0, 5).map(x => `<div class="line"><span>${bdi(x.name)}<small>${bdi(x.course + ' · ' + x.due)}</small></span>${x.link ? `<a class="btn" target="_blank" rel="noopener" href="${esc(x.link)}">${h('open_link')}</a>` : ''}</div>`).join('') || empty('no_deadlines', 'cal')));
  W.news = card(title(h('announcements'), 'bell') + (d.news.map(n => `<div class="line"><span>${esc(n.message)}<small>${bdi(n.course + ' · ' + n.by)} · ${esc(stamp(n.at))}</small></span></div>`).join('') || empty('empty_list', 'bell')));
  const open = d.tasks.filter(x => !x.done), done = d.tasks.filter(x => x.done).slice(-3);
  W.tasks = card(`${title(h('my_tasks'), 'check')}<form data-do="task" class="row">${input('title', 'required maxlength="120"', t('new_task'))}${input('date', 'type="date"', t('due'))}<button class="primary" aria-label="${h('add')}">${icon('plus')}</button></form>
    ${[...open, ...done].map(x => `<div class="line ${x.done ? 'done' : ''}"><label class="check"><input type="checkbox" data-do="tick" data-id="${x.id}" ${x.done ? 'checked' : ''}> <span>${bdi(x.title)}${x.date ? `<small><bdi>${esc(x.date)}</bdi></small>` : ''}</span></label><button class="icon" data-do="droptask" data-id="${x.id}" aria-label="${h('remove')}">${icon('trash')}</button></div>`).join('')}`);
  W.links = card(`${title(h('uni_links'), 'cap')}<div class="row">${[['LMS', 'lms'], ['SIS', 'sis']].map(([n, s]) => `<a class="btn" target="_blank" rel="noopener" href="https://${s}.eru.edu.eg/">${n}</a>`).join('')}<a class="btn" target="_blank" rel="noopener" href="https://eru.edu.eg/">eru.edu.eg</a></div>`);

  // The person's own order and hidden widgets.
  const pref = me.widgets.filter(w => W[w.id]);
  const order = [...pref.map(w => w.id), ...Object.keys(W).filter(k => !pref.some(w => w.id === k))];
  const hidden = new Set(pref.filter(w => w.hidden).map(w => w.id));
  const persist = async list => { if (await call('setPrefs', { widgets: list })) S.render(); };
  const listNow = () => order.map(id => ({ id, hidden: hidden.has(id) }));
  on.customize = () => { S.editing = !S.editing; S.render(); };
  on.wmove = b => { const list = listNow(), i = list.findIndex(w => w.id === b.dataset.id), j = i + Number(b.dataset.by); if (j >= 0 && j < list.length) { [list[i], list[j]] = [list[j], list[i]]; persist(list); } };
  on.whide = b => persist(listNow().map(w => w.id === b.dataset.id ? { ...w, hidden: !w.hidden } : w));
  on.task = async f => { if (await call('addTask', { title: f.title.value, date: f.date.value })) S.render(); };
  on.tick = async b => { if (await call('toggleTask', { task: b.dataset.id })) S.render(); };
  on.droptask = async b => { if (await call('removeTask', { task: b.dataset.id })) S.render(); };
  on.newcourse = async f => { const r = await call('createCourse', { name: f.course_name.value, faculty: f.faculty.value, term: f.term.value }); if (r) go('#/manage/' + r.id); };

  const widgets = order.map(id => {
    if (S.editing) return `<div class="edit-row ${hidden.has(id) ? 'off' : ''}"><span>${h('w_' + id)}</span><button class="icon" data-do="wmove" data-id="${id}" data-by="-1" aria-label="${h('move_up')}">${icon('up')}</button><button class="icon" data-do="wmove" data-id="${id}" data-by="1" aria-label="${h('move_down')}">${icon('down')}</button><button data-do="whide" data-id="${id}">${h(hidden.has(id) ? 'show' : 'hide')}</button></div>`;
    return hidden.has(id) ? '' : W[id];
  }).join('');
  const creator = me.owner ? card(`<details ${d.courses.length ? '' : 'open'}><summary>${icon('plus')}${h('new_course')}</summary><form data-do="newcourse">${input('course_name', 'required maxlength="60"')}<div class="row">${select('faculty', ['ai', 'eng', 'med', 'dent', 'pharm', 'mgmt'].map(f => [f, t('f_' + f)]))}${input('term', 'maxlength="40"')}</div><button class="primary">${h('create')}</button></form></details>`) : '';
  return `${hero}<div class="${S.editing ? 'editing' : 'board'}">${widgets}${S.editing ? '' : gameCard()}</div>${creator}<button class="quiet" data-do="customize">${icon('grid')}${h(S.editing ? 'finish' : 'customize')}</button>`;
}

on.start = async b => { const r = await call('startSession', { course: b.dataset.course, section: b.dataset.section }); if (r) go('#/session/' + r.id); };
on.joinme = async f => { if (await call('joinSection', { code: f.code.value.trim() })) { toast(t('join_sent')); f.reset(); } };
on.checkin = async f => { const r = await call('selfCheckIn', { code: f.code.value.trim() }); if (r) { S.flash = null; if (r.wrong) toast(t('wrong_code'), true); else { S.flash = t(r.pending ? 'makeup_sent' : 'checked', r); go('#/'); } } };
