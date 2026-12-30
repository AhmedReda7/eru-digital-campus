import { S, on, t, h, iso, day, locale, weekdays, call, card, title, empty, head, input, bdi, esc, icon } from '../ui.js';

let shown = null, picked = null;
export async function calendar() {
  const d = await call('home'); if (!d) return '';
  const today = iso(new Date());
  shown ||= new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  picked ||= today;
  const events = date => {
    const wd = new Date(date + 'T12:00').getDay();
    return [
      ...d.courses.flatMap(c => c.sections.filter(x => x.day === wd).map(x => ({ kind: 'class', at: x.time, text: c.name, sub: `${x.name} · ${x.room}` }))).sort((a, b) => a.at.localeCompare(b.at)),
      ...d.deadlines.filter(x => x.due === date).map(x => ({ kind: 'due', text: x.name, sub: x.course, link: x.link })),
      ...d.tasks.filter(x => x.date === date && !x.done).map(x => ({ kind: 'task', text: x.title, sub: t('my_tasks') })),
    ];
  };
  on.month = b => { shown = new Date(shown.getFullYear(), shown.getMonth() + Number(b.dataset.by), 1); S.render(); };
  on.pick = b => { picked = b.dataset.date; S.render(); };
  on.task = async f => { if (await call('addTask', { title: f.title.value, date: f.date.value })) S.render(); };
  on.tick = async b => { if (await call('toggleTask', { task: b.dataset.id })) S.render(); };
  on.droptask = async b => { if (await call('removeTask', { task: b.dataset.id })) S.render(); };
  const tasks = [...d.tasks.filter(x => !x.done), ...d.tasks.filter(x => x.done).slice(-3)];
  const todo = card(`${title(h('my_tasks'), 'check')}<form data-do="task" class="row add-task">${input('title', 'required maxlength="120"', t('new_task'))}${input('date', 'type="date"', t('due'))}<button class="primary" aria-label="${h('add')}">${icon('plus')}</button></form>
    ${tasks.map(x => `<div class="line ${x.done ? 'done' : ''}"><label class="check"><input type="checkbox" data-do="tick" data-id="${x.id}" ${x.done ? 'checked' : ''}> <span>${bdi(x.title)}${x.date ? `<small><bdi>${esc(x.date)}</bdi></small>` : ''}</span></label><button class="icon" data-do="droptask" data-id="${x.id}" aria-label="${h('remove')}">${icon('trash')}</button></div>`).join('')}`);
  // The week starts on Saturday.
  const lead = (shown.getDay() + 1) % 7, days = new Date(shown.getFullYear(), shown.getMonth() + 1, 0).getDate();
  const cells = Array.from({ length: lead }, () => '<span></span>').concat(Array.from({ length: days }, (_, i) => {
    const date = iso(new Date(shown.getFullYear(), shown.getMonth(), i + 1)), ev = events(date);
    return `<button data-do="pick" data-date="${date}" class="${date === today ? 'today' : ''} ${date === picked ? 'on' : ''}" aria-label="${date} (${ev.length})">${i + 1}<i>${[...new Set(ev.map(e => e.kind))].map(k => `<u class="d-${k}"></u>`).join('')}</i></button>`;
  }));
  const names = weekdays(), order = [6, 0, 1, 2, 3, 4, 5];
  return `${head(h('calendar'), h('calendar_note'))}<div class="board">
  ${card(`<div class="split between"><button class="icon flip" data-do="month" data-by="-1" aria-label="${h('previous')}">‹</button><h2>${esc(shown.toLocaleDateString(locale(), { month: 'long', year: 'numeric' }))}</h2><button class="icon flip" data-do="month" data-by="1" aria-label="${h('next_month')}">›</button></div>
    <div class="month">${order.map(i => `<small title="${esc(names[i])}">${esc(S.lang === 'ar' ? names[i].replace(/^ال/, '').slice(0, 3) : names[i].slice(0, 2))}</small>`).join('')}${cells.join('')}</div>`)}
  ${card(`${title(esc(day(new Date(picked + 'T12:00'), { weekday: 'long', day: 'numeric', month: 'long' })), 'cal')}${events(picked).map(e => `<div class="line ev d-${e.kind}"><span>${bdi(e.text)}<small>${e.at ? bdi(e.at) + ' · ' : ''}${bdi(e.sub)}</small></span>${e.link ? `<a class="btn" target="_blank" rel="noopener" href="${esc(e.link)}">${h('open_link')}</a>` : ''}</div>`).join('') || empty('free_day', 'sun')}`)}
  ${todo}</div>`;
}
