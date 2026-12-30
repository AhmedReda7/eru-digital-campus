import { S, on, t, h, day, stamp, call, go, ask, toast, card, title, empty, head, ring, statusChip, bdi, esc, icon, qrSvg, input, $ } from '../ui.js';

export async function grades() {
  const list = await call('myGrades'); if (!list) return '';
  return head(h('grades_center'), h('grades_note')) + (list.map(c => {
    const shown = c.items.filter(i => i.published && i.score !== null);
    const got = shown.reduce((a, i) => a + i.score, 0), of = shown.reduce((a, i) => a + i.max, 0), all = c.items.reduce((a, i) => a + i.max, 0);
    return card(`<div class="split">${ring(of ? Math.round(100 * got / of) : null, c.name)}<div><h2>${bdi(c.name)}</h2><small>${[c.term, t('earned', { got: Math.round(got * 100) / 100, of, all })].filter(Boolean).map(esc).join(' · ')}</small></div></div>
      ${c.items.map(i => `<div class="line"><span>${bdi(i.name)}<small>${h('k_' + i.kind)}${i.at ? ' · ' + h('published_on', { date: stamp(i.at) }) : ''}</small></span>${i.published ? `<b><bdi>${i.score ?? '—'} / ${i.max}</bdi></b>` : `<span class="chip">${h('not_yet')} · <bdi>/${i.max}</bdi></span>`}</div>`).join('') || empty()}
      <a class="btn" href="#/course/${c.id}">${h('details')}</a>`);
  }).join('') || card(empty('no_courses_student', 'book')));
}

export async function course(cid) {
  const d = await call('myCourse', { course: cid }); if (!d) return '';
  const nextAt = d.thresholds.find(x => x > d.absences);
  const counted = d.sessions.filter(x => x.status !== 'excused'), pct = counted.length ? Math.round(100 * counted.filter(x => x.status !== 'absent').length / counted.length) : null;
  return `${head(bdi(d.course))}${card(`<div class="split">${ring(pct, t('attendance'))}<div><p class="${d.level ? 'alert' : ''}">${h('absences', { n: d.absences })}${d.level ? ' · ' + h('warning_n', { n: d.level }) : ''}</p>${nextAt ? `<small>${h('remaining', { n: nextAt - d.absences })}</small>` : ''}</div></div>`)}
  <div class="row"><a class="btn" href="#/work/${cid}">${icon('sheet')}${h('work')}</a><a class="btn" href="#/chat/${encodeURIComponent(`d:${cid}:${S.me.id}`)}">${icon('chat')}${h('message_ta')}</a></div>
  <div class="board">${card(`${title(h('my_grades'), 'chart')}${d.items.map(i => `<div class="line"><span>${bdi(i.name)}</span>${i.published
    ? `<b><bdi>${i.score ?? '—'} / ${i.max}</bdi></b><button data-do="object" data-item="${i.id}">${h('object')}</button>` : `<span class="muted">${h('not_yet')}</span>`}</div>`).join('') || empty()}`)}
  ${card(title(h('history'), 'cal') + (d.sessions.map(s => `<div class="line"><span>${esc(day(s.at))}</span>${statusChip(s.status)}${s.status === 'absent' && !s.asked ? `<button data-do="excuse" data-session="${s.id}">${h('excuse')}</button>` : ''}</div>`).join('') || empty()))}</div>`;
}

export async function myqr() {
  const paint = async () => {
    const d = await call('myQr'); if (!d || !$('#qr')) return;
    $('#qr').innerHTML = qrSvg(d.token); $('#qr').dataset.token = d.token;
  };
  on.after = () => { paint(); S.timers.push(setInterval(paint, 5000)); };
  return `${head(h('myqr'))}${card(`<div id="qr" class="qr"></div><p class="big">${bdi(S.me.id)}</p><p>${bdi(S.me.name)}</p><p class="muted">${h('qr_hint')}</p>`, 'center narrow')}`;
}

// Reached by scanning the QR on the assistant's screen.
export async function checkin(code) {
  return `${head(h('checkin'))}${S.me.role === 'student' ? card(`<form data-do="checkin">${input('code', `inputmode="numeric" maxlength="6" required value="${esc(code || '')}"`)}<button class="primary wide">${h('record')}</button></form><a class="btn" href="#/myqr">${icon('qr')}${h('myqr')}</a>`, 'narrow') : card(empty('students_only', 'qr'))}`;
}

on.object = async b => { const m = await ask(t('why'), true); if (m && await call('object', { item: b.dataset.item, message: m })) toast(t('sent')); };
on.excuse = async b => { const m = await ask(t('why'), true); if (m && await call('excuse', { session: b.dataset.session, message: m })) { toast(t('sent')); S.render(); } };
on.checkin = async f => {
  const r = await call('selfCheckIn', { code: f.code.value.trim() });
  if (!r) return;
  if (r.wrong) return toast(t('wrong_code'), true);
  S.flash = t(r.pending ? 'makeup_sent' : 'checked', r); go('#/');
};
