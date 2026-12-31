// What a student sees: their own code, and their own grades.
import { S, tell, tip, t, h, esc, icon, bdi, listed, call, topbar, empty, avatar, qrSvg } from '../ui.js';
import { WEEKS } from '../core.js';

export async function qr() {
  return `${topbar(h('my_qr'))}
    <div class="qr-card"><div class="qr-ring"><div class="qr-frame" role="img" aria-label="${h('my_qr')}">${qrSvg(S.me.qr)}</div></div>
      <h2>${bdi(S.me.name)}</h2><p dir="ltr">${esc(S.me.studentId)}</p></div>
    <p class="hint center">${h('qr_hint')}</p>`;
}

const contact = c => {
  const people = c.tas.filter(x => x.whatsapp);
  if (!c.groupLink && !people.length) return '';
  return `<div class="contacts">${c.groupLink ? `<a class="wa" href="${esc(c.groupLink)}" target="_blank" rel="noopener">${icon('people')}<span>${h('course_group')}</span></a>` : ''}
    ${people.map(x => `<a class="wa soft" href="https://wa.me/${esc(x.whatsapp)}" target="_blank" rel="noopener">${icon('send')}<span>${h('message_person', { name: x.name })}</span></a>`).join('')}</div>`;
};

export async function studentCourse(id) {
  const c = await call('course', { course: id }); if (!c) return '';
  const head = `${topbar(bdi(c.name), { back: '#/courses' })}<section class="hero">${avatar(c.name, 'xl')}<p>${listed(c.tas.map(x => bdi(x.name)))}</p></section>${contact(c)}`;
  if (!c.confirmed) return `${head}<div class="locked"><i>${icon('lock')}</i><h2>${h('waiting_title')}</h2><p>${h('waiting_text')}</p><a class="btn primary" href="#/qr">${icon('qr')}${h('my_qr')}</a></div>`;
  tell.grade = el => { const x = c.items[el.dataset.n]; return { title: x.name, text: x.score === null ? '' : `${x.score}${x.max ? ` / ${x.max} · ${Math.round(100 * x.score / x.max)}%` : ''}`, note: x.score === null ? tip('no_score') : '' }; };
  tell.weekday = el => { const w = c.weeks[el.dataset.n] || {}; return { title: t('week_n', { n: el.dataset.n }), text: [w.present && t('present'), w.bonus > 0 && `${t('bonus')} +${w.bonus}`, w.minus > 0 && `${t('minus')} −${w.minus}`], note: w.present ? '' : tip('absent') }; };
  const grades = c.items.length ? `<div class="grades">${c.items.map((x, i) => {
    const done = x.score !== null, pct = done && x.max ? Math.round(100 * x.score / x.max) : done ? 100 : 0;
    return `<div class="grade ${done ? '' : 'pending'}" data-tip="grade" data-n="${i}" style="--i:${i};--p:${pct}"><span>${bdi(x.name)}</span><b dir="ltr">${done ? x.score : '—'}${x.max ? `<small>/${x.max}</small>` : ''}</b><i></i></div>`;
  }).join('')}</div>` : empty('chart', '', `<p>${h('no_grades_yet')}</p>`);
  const dots = Array.from({ length: WEEKS }, (_, i) => {
    const w = c.weeks[i + 1];
    return `<li class="${w?.present ? 'on' : ''}" data-tip="weekday" data-n="${i + 1}" style="--i:${i}"><b>${i + 1}</b>${w?.bonus ? `<em class="up">+${w.bonus}</em>` : ''}${w?.minus ? `<em class="down">−${w.minus}</em>` : ''}</li>`;
  }).join('');
  return `${head}<h2 class="section">${h('grades')}</h2>${grades}
    <h2 class="section">${h('attendance')}</h2>
    <div class="att-summary"><p data-tip="attended"><b>${c.attended}</b><span>${h('attended')}</span></p><p class="up" data-tip="bonus_sum"><b dir="ltr">+${c.bonus}</b><span>${h('bonus')}</span></p><p class="down" data-tip="minus_sum"><b dir="ltr">−${c.minus}</b><span>${h('minus')}</span></p></div>
    <ol class="weeks" aria-label="${h('attendance')}">${dots}</ol>`;
}
