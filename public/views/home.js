// The main page: a greeting, one big next step, and large buttons. Empty things are not shown.
import { S, on, t, h, day, stamp, iso, weekdays, call, go, toast, card, title, empty, input, select, ring, bdi, esc, icon } from '../ui.js';
import { pool } from '../pool.js';

const next = (courses, now) => {
  const d = new Date(now), hm = d.toTimeString().slice(0, 5);
  return courses.flatMap(c => c.sections.map(x => ({ ...x, course: c.name, in: (x.day - d.getDay() + 7) % 7 || (x.time >= hm ? 0 : 7) })))
    .sort((a, b) => a.in - b.in || a.time.localeCompare(b.time))[0];
};
const whenIn = x => x.in === 0 ? t('today') : x.in === 1 ? t('tomorrow') : weekdays()[x.day];
const tile = (href, iconName, key, n) => `<a class="tile" href="#/${href}"><span>${icon(iconName)}</span>${h(key)}${n ? `<b>${n}</b>` : ''}</a>`;

function student(d) {
  const today = iso(new Date()), up = next(d.courses, Date.now());
  const due = [
    ...d.work.map(a => ({ href: `#/${a.mode === 'quiz' ? 'quiz' : 'hw'}/${a.id}`, name: a.name, sub: `${a.course} · ${t('closes')} ${stamp(a.close)}`, kind: t(a.mode === 'quiz' ? 'k_quiz' : 'k_assignment') })),
    ...d.deadlines.filter(x => x.link && x.due >= today).slice(0, 3).map(x => ({ href: x.link, outside: true, name: x.name, sub: `${x.course} · ${x.due}`, kind: 'Moodle' })),
  ];
  const join = `<form data-do="joinme" class="row">${input('code', 'required maxlength="7" dir="ltr" autocomplete="off"', t('section_code'))}<button class="primary">${h('send')}</button></form>`;

  return `<a class="go" href="#/checkin">${icon('check')}<span>${h('attend')}<small>${h('attend_sub')}</small></span></a>
  ${up ? `<p class="upnext">${icon('cal')}<span>${h('next_class')}: <strong>${bdi(up.course)}</strong><small>${esc(whenIn(up))} <bdi>${esc(up.time)}</bdi> · ${bdi(up.room)}</small></span></p>` : ''}
  <div class="tiles">${tile('grades', 'chart', 'grades')}${tile('myqr', 'qr', 'myqr')}${tile('office', 'people', 'office_short')}${tile('calendar', 'cal', 'calendar')}</div>
  ${due.length ? card(title(h('to_do'), 'sheet') + due.map(x => `<a class="line" href="${esc(x.href)}" ${x.outside ? 'target="_blank" rel="noopener"' : ''}><span>${bdi(x.name)}<small>${bdi(x.sub)}</small></span><span class="chip s-late">${esc(x.kind)}</span></a>`).join(''), 'flush') : ''}
  ${d.courses.length ? card(title(h('my_courses'), 'book') + d.courses.map(c => `<a class="line" href="#/course/${c.id}">${ring(c.pct, t('attendance'))}<span><strong>${bdi(c.name)}</strong><small class="${c.level ? 'alert' : ''}">${h('absences', { n: c.absences })}${c.level ? ' · ' + h('warning_n', { n: c.level }) : ''}</small></span></a>`).join(''), 'flush') : ''}
  ${d.news.length ? card(title(h('announcements'), 'bell') + d.news.slice(0, 2).map(n => `<div class="line"><span>${esc(n.message)}<small>${bdi(n.course)} · ${esc(stamp(n.at))}</small></span></div>`).join(''), 'flush') : ''}
  ${d.courses.length ? card(`<details><summary>${icon('plus')}${h('join_section')}</summary>${join}</details>`, 'fold') : card(`${title(h('join_section'), 'plus')}<p class="muted">${h('no_courses_student')}</p>${join}`)}`;
}

function assistant(d) {
  const needs = [
    ...d.attention.map(a => `<a class="line" href="#/gradebook/${a.courseId}"><span>${bdi(a.name)}<small>${bdi(a.course)}</small></span><span class="chip s-late">${a.kind === 'approve' ? h('to_approve') : h('missing', { n: a.n })}</span></a>`),
    ...(d.joins ? [`<a class="line" href="#/requests"><span>${h('waiting_approval')}</span><span class="chip s-late">${d.joins}</span></a>`] : []),
    ...(d.requests ? [`<a class="line" href="#/requests"><span>${h('open_requests')}</span><span class="chip s-absent">${d.requests}</span></a>`] : []),
  ];
  const courses = d.courses.map(c => card(`${title(bdi(c.name), 'book')}
    ${c.sections.map(x => `<button class="go ${x.open ? 'live' : ''}" data-do="start" data-course="${c.id}" data-section="${x.id}">${icon('check')}<span>${h(x.open ? 'resume' : 'start')}<small>${bdi(x.name)} · ${esc(weekdays()[x.day])} <bdi>${esc(x.time)}</bdi></small></span></button>`).join('') || `<p class="muted">${h('need_section')}</p>`}
    <div class="mini">${tile(`gradebook/${c.id}`, 'chart', 'gradebook')}${tile(`work/${c.id}`, 'sheet', 'work_short')}${tile(`warnings/${c.id}`, 'alert', 'warnings')}${tile(`manage/${c.id}`, 'people', 'students')}</div>`)).join('');
  const creator = S.me.owner ? card(`<details data-fold="course" ${d.courses.length && !S.open.has('course') ? '' : 'open'}><summary>${icon('plus')}${h('new_course')}</summary><form data-do="newcourse">${input('course_name', 'required maxlength="60"')}<div class="row">${select('faculty', ['ai', 'eng', 'med', 'dent', 'pharm', 'mgmt'].map(f => [f, t('f_' + f)]))}${input('term', 'maxlength="40"')}</div><button class="primary">${h('create')}</button></form></details>`, 'fold') : '';

  return `${needs.length ? card(title(h('needs_you'), 'alert') + needs.join(''), 'flush') : ''}
  ${courses || card(empty('no_courses', 'book'))}
  <div class="tiles three">${tile('requests', 'check', 'requests', S.me.waiting)}${tile('office', 'people', 'office_hours')}${tile('calendar', 'cal', 'calendar')}</div>
  ${creator}`;
}

export async function home() {
  const d = await call('home'); if (!d) return '';
  const me = S.me, now = new Date(), quotes = t('quotes').split(';');
  const who = [me.title ? t(me.title) : '', me.name].filter(Boolean).join(' ');
  const hello = `<div class="hello"><p>${esc(day(now, { weekday: 'long', day: 'numeric', month: 'long' }))}</p><h1>${h(now.getHours() < 12 ? 'good_morning' : 'good_evening', { name: who })}</h1>${me.motivation ? `<small>${esc(quotes[Math.floor(Date.now() / 864e5) % quotes.length])}</small>` : ''}</div>`;

  on.newcourse = async f => { const r = await call('createCourse', { name: f.course_name.value, faculty: f.faculty.value, term: f.term.value }); if (r) go('#/manage/' + r.id); };
  on.start = async b => { const r = await call('startSession', { course: b.dataset.course, section: b.dataset.section }); if (r) go('#/session/' + r.id); };
  on.joinme = async f => { if (await call('joinSection', { code: f.code.value.trim() })) { toast(t('join_sent')); f.reset(); } };

  return `${hello}<div class="stack">${me.role === 'student' ? student(d) : assistant(d)}</div><div class="water">${pool()}</div>`;
}
