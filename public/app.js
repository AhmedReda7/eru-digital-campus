import { STRINGS } from './i18n.js';
import { esc, csv } from './util.js';
import { icon } from './icons.js';

const app = document.getElementById('app');
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
let lang = store.get('lang') || 'ar', api, me, timers = [], camera = null, flash = null;

const t = (k, v = {}) => (STRINGS[lang][k] ?? k).replace(/\{(\w+)\}/g, (_, n) => v[n] ?? '');
const h = k => esc(t(k));
const locale = () => ({ ar: 'ar-EG-u-nu-latn', en: 'en-GB', ru: 'ru-RU' }[lang]);
const when = ms => new Date(ms).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
const go = hash => { if (location.hash === hash) render(); else location.hash = hash; };
const $ = s => app.querySelector(s);

function toast(msg, bad) {
  let el = document.getElementById('toast');
  el.textContent = msg; el.className = bad ? 'bad show' : 'show';
  clearTimeout(el._t); el._t = setTimeout(() => el.className = '', 3500);
}
async function call(name, args) {
  try { return await api.call(name, args); }
  catch (e) {
    toast(t('e_' + (e.code || 'network')), true);
    if (e.code === 'auth') { me = null; go('#/'); }
    return null;
  }
}
function stopCamera() { camera?.getTracks().forEach(x => x.stop()); camera = null; }

async function scanner(box, onToken) {
  if (camera) { stopCamera(); box.innerHTML = ''; return; }
  try {
    camera = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
  } catch { toast(t('no_camera'), true); return; }
  box.innerHTML = '<video playsinline muted></video>';
  const video = box.firstChild, canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true });
  video.srcObject = camera; await video.play();
  let last = '', lastAt = 0;
  const loop = setInterval(async () => {
    if (!camera || !video.isConnected) return clearInterval(loop);
    if (!video.videoWidth) return;
    canvas.width = video.videoWidth; canvas.height = video.videoHeight; ctx.drawImage(video, 0, 0);
    const found = window.jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
    if (found?.data && (found.data !== last || Date.now() - lastAt > 4000)) { last = found.data; lastAt = Date.now(); navigator.vibrate?.(80); await onToken(found.data); }
  }, 250);
  timers.push(loop);
}

function download(name, rows) {
  if (api.limited) return copyRows(rows);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv(rows)], { type: 'text/csv;charset=utf-8' }));
  a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function copyRows(rows) {
  const tsv = csv(rows).slice(1).split('\r\n').map(l => l.slice(1, -1).split('","').map(c => c.replace(/""/g, '"')).join('\t')).join('\n');
  try { await navigator.clipboard.writeText(tsv); toast(t('copied')); }
  catch { const done = ask(t('copy_manual'), true); document.querySelector('dialog textarea').value = tsv; document.querySelector('dialog textarea').removeAttribute('maxlength'); await done; }
}
const printButton = () => api.limited ? '' : `<button data-do="print">${h('pdf')}</button>`;

const card = (body, cls = '') => `<section class="card ${cls}">${body}</section>`;
const empty = (key = 'empty_list', name = 'spark') => `<div class="empty"><span>${icon(name)}</span><p>${h(key)}</p></div>`;
const select = (name, options, label = t(name)) => field(label, `<select name="${name}">${options.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('')}</select>`);
const field = (label, html) => `<label>${esc(label)}${html}</label>`;
const input = (name, attrs = '') => field(t(name), `<input name="${name}" ${attrs}>`);
const statusChip = s => `<span class="chip s-${s || 'none'}">${h(s || 'none')}</span>`;
const meter = c => {
  const next = c.thresholds.find(x => x > c.absences);
  return `<p class="${c.level ? 'alert' : next && next - c.absences <= 1 ? 'warn' : 'muted'}">${esc(t('absences', { n: c.absences }))}${c.level ? ' · ' + esc(t('warning_n', { n: c.level })) : ''}${next ? ' · ' + esc(t('remaining', { n: next - c.absences })) : ''}</p>`;
};

/* ---------- views: each returns html and may register handlers ---------- */
const on = {};
const views = {
  async home() {
    const d = await call('home'); if (!d) return '';
    const title = ['med', 'dent', 'pharm'].includes(me.faculty) ? t('doc') : t('eng');
    const quotes = t('quotes').split(';');
    let out = `<div class="greet"><h1>${esc(t('hello', { title, name: me.name }))}</h1><p>${esc(quotes[Math.floor(Date.now() / 864e5) % quotes.length])}</p></div>`;
    on.newcourse = async f => { const r = await call('createCourse', { name: f.course_name.value, faculty: f.faculty.value }); if (r) go('#/manage/' + r.id); };
    if (me.role === 'student') out += card(`<h2>${h('checkin')}</h2><form data-do="checkin" class="row">${input('code', 'inputmode="numeric" maxlength="6" required autocomplete="off"')}<button class="primary">${h('record')}</button></form><a class="btn" href="#/myqr">${h('myqr')}</a>`);
    for (const c of d.courses) {
      let body = `<h2><bdi>${esc(c.name)}</bdi></h2>`;
      if (!c.sections.length && me.role !== 'student') body += `<p class="muted">${h('need_section')}</p>`;
      if (me.role === 'student') body += meter(c) + `<a class="btn primary" href="#/course/${c.id}">${h('my_grades')}</a>`;
      else {
        body += c.sections.map(x => `<div class="line"><span><bdi>${esc(x.name)} · ${esc(x.room)}</bdi><small>${esc(t('students_n', { n: x.count }))}</small></span>${me.role === 'ta'
          ? `<button class="${x.open ? 'warnbtn' : 'primary'}" data-do="start" data-course="${c.id}" data-section="${x.id}">${h(x.open ? 'resume' : 'start')}</button>` : ''}</div>`).join('');
        body += `<div class="row"><a class="btn" href="#/grades/${c.id}">${h('gradebook')}</a><a class="btn" href="#/warnings/${c.id}">${h('warnings')}</a><a class="btn" href="#/manage/${c.id}">${h('manage')}</a></div>`;
      }
      out += card(body);
    }
    if (!d.courses.length) out += card(empty(me.role === 'student' ? 'no_courses_student' : 'no_courses', 'book'));
    if (me.owner) out += card(`<details ${d.courses.length ? '' : 'open'}><summary>${icon('plus')}${h('new_course')}</summary><form data-do="newcourse">${input('course_name', 'required maxlength="60"')}${select('faculty', ['ai', 'eng', 'med', 'dent', 'pharm', 'mgmt'].map(f => [f, t('f_' + f)]))}<button class="primary">${h('create')}</button></form></details>`);
    const sched = d.courses.flatMap(c => c.sections.map(x => ({ ...x, course: c.name }))).sort((a, b) => a.day - b.day);
    if (sched.length) out += card(`<h2>${h('schedule')}</h2>${sched.map(x => `<div class="line"><span><bdi>${esc(x.course)}</bdi><small>${esc(t('days').split(',')[x.day])} · <bdi>${esc(x.time)} · ${esc(x.room)}</bdi></small></span></div>`).join('') || empty()}`);
    if (d.deadlines.length) out += card(`<h2>${h('deadlines')}</h2>${d.deadlines.map(x => `<div class="line"><span><bdi>${esc(x.name)}</bdi><small><bdi>${esc(x.course)} · ${esc(x.due)}</bdi></small></span>${x.link ? `<a class="btn" target="_blank" rel="noopener" href="${esc(x.link)}">${h('open_link')}</a>` : ''}</div>`).join('')}`);
    return out;
  },

  async myqr() {
    const paint = async () => {
      const d = await call('myQr'); if (!d || !$('#qr')) return;
      const q = window.qrcode(0, 'M'); q.addData(d.token); q.make();
      $('#qr').innerHTML = q.createSvgTag({ cellSize: 4, margin: 8, scalable: true });
      $('#qr').dataset.token = d.token;
    };
    on.after = () => { paint(); timers.push(setInterval(paint, 5000)); };
    return `<h1>${h('myqr')}</h1>${card(`<div id="qr" class="qr"></div><p class="big"><bdi>${esc(me.id)}</bdi></p><p>${esc(me.name)}</p><p class="muted">${h('qr_hint')}</p>`, 'center')}`;
  },

  async course(cid) {
    const d = await call('myCourse', { course: cid }); if (!d) return '';
    const shown = d.items.filter(i => i.published && i.score !== null);
    return `<h1><bdi>${esc(d.course)}</bdi></h1>${meter(d)}
    ${card(`<h2>${h('my_grades')}</h2>${d.items.map(i => `<div class="line"><span><bdi>${esc(i.name)}</bdi></span>${i.published
      ? `<b><bdi>${i.score ?? '—'} / ${i.max}</bdi></b><button data-do="object" data-item="${i.id}">${h('object')}</button>` : `<span class="muted">${h('not_yet')}</span>`}</div>`).join('') || empty()}
      <div class="line total"><span>${h('published_total')}</span><b><bdi>${shown.reduce((a, i) => a + i.score, 0)} / ${shown.reduce((a, i) => a + i.max, 0)}</bdi></b></div>`)}
    ${card(`<h2>${h('history')}</h2>${d.sessions.map(s => `<div class="line"><span>${esc(when(s.at))}</span>${statusChip(s.status)}${s.status === 'absent' && !s.asked ? `<button data-do="excuse" data-session="${s.id}">${h('excuse')}</button>` : ''}</div>`).join('') || empty()}`)}`;
  },

  async session(sid) {
    const live = async () => {
      const d = await call('session', { session: sid }); if (!d || !$('#live')) return;
      const marked = d.students.filter(s => s.status).length;
      $('#code').textContent = d.code || '—'; $('#left').textContent = t('code_left', { n: d.left });
      $('#count').textContent = t('count', { n: marked, total: d.students.length });
      $('#live').innerHTML = d.students.map(s => `<div class="line"><span>${esc(s.name)}<small><bdi>${esc(s.id)}</bdi></small></span>${statusChip(s.status)}${d.open
        ? `<select data-mark="${esc(s.id)}" aria-label="${esc(s.name)}"><option value="">…</option>${['present', 'late', 'excused', 'absent'].map(v => `<option value="${v}">${h(v)}</option>`).join('')}${s.status ? `<option value="undo">${h('undo')}</option>` : ''}</select>` : ''}</div>`).join('');
    };
    const d = await call('session', { session: sid }); if (!d) return '';
    const done = r => { if (r) toast(t(r.duplicate ? 'already_marked' : 'marked', r)); live(); };
    on.after = () => {
      live(); timers.push(setInterval(() => { if (!document.activeElement?.matches('select')) live(); }, 3000));
      app.onchange = async e => {
        const id = e.target.dataset.mark; if (!id || !e.target.value) return;
        const v = e.target.value; e.target.blur();
        if (v === 'undo') { await call('unmark', { session: sid, student: id }); live(); }
        else done(await call('markId', { session: sid, student: id, status: v, how: 'list' }));
      };
    };
    on.scan = () => scanner($('#video'), async token => done(await call('scan', { session: sid, token })));
    on.byid = async f => { const r = await call('markId', { session: sid, student: f.student.value, status: f.status.value }); if (r) { f.reset(); f.student.focus(); } done(r); };
    on.paper = async f => { const r = await call('markMany', { session: sid, ids: f.ids.value }); if (r) { toast(t('bulk_done', { n: r.done })); $('#bad').textContent = r.errors.map(x => `${x.id}: ${t('e_' + x.code)}`).join(' · '); if (!r.errors.length) f.reset(); live(); } };
    on.close = async () => { if (!await ask(t('close_confirm'))) return; const r = await call('closeSession', { session: sid }); if (r) { stopCamera(); toast(t('closed_done', { n: r.absent })); go('#/'); } };
    return `<h1><bdi>${esc(d.course)} · ${esc(d.section)} · ${esc(d.room)}</bdi></h1>
    ${api.limited ? '' : card(`<button class="primary wide" data-do="scan">${h('scan')}</button><div id="video"></div>`)}
    ${card(`<h2>${h('code_title')}</h2><p class="code" id="code"></p><p class="muted" id="left"></p>`, 'center')}
    ${card(`<h2>${h('by_id')}</h2><form data-do="byid" class="row">${field('ID', '<input name="student" inputmode="numeric" required autocomplete="off">')}${field(t('type'), `<select name="status">${['present', 'late', 'excused'].map(v => `<option value="${v}">${h(v)}</option>`).join('')}</select>`)}<button class="primary">${h('record')}</button></form>
      <details><summary>${h('paste_ids')}</summary><form data-do="paper"><textarea name="ids" rows="4" required aria-label="ID"></textarea><button>${h('record')}</button><p class="alert" id="bad"></p></form></details>`)}
    ${card(`<h2 id="count"></h2><div id="live"></div>`)}
    <button class="danger wide" data-do="close">${h('close')}</button>`;
  },

  async grades(cid) {
    const d = await call('gradebook', { course: cid }); if (!d) return '';
    const manual = d.items.filter(i => i.type === 'manual');
    const last = store.get('item'), sum = s => s.scores.reduce((a, v) => a + (v || 0), 0);
    const rows = () => [['ID', t('name'), t('section'), ...d.items.map(i => `${i.name} /${i.max}`), t('total')], ...d.students.map(s => [s.id, s.name, s.section, ...s.scores, sum(s)])];
    const saved = r => { if (r) { flash = t('saved', r); render(); } };
    on.enter = async f => { store.set('item', f.item.value); saved(await call('setScore', { item: f.item.value, student: f.student.value, score: f.score.value })); };
    on.scanscore = () => scanner($('#video'), async token => {
      const f = $('form[data-do=enter]'); store.set('item', f.item.value);
      const r = await call('scanScore', { item: f.item.value, token, score: f.score.value }); if (r) toast(t('saved', r));
    });
    on.paste = async f => { const r = await call('pasteScores', { item: f.item.value, lines: f.lines.value }); if (r) { toast(t('bulk_done', { n: r.done })); $('#bad').textContent = r.errors.map(x => `${x.id}: ${t('e_' + x.code)}`).join(' · '); if (!r.errors.length) render(); } };
    on.publish = async b => { if (await call('publish', { item: b.dataset.item, value: b.dataset.value === '1' })) render(); };
    on.newitem = async f => { const r = await call('addAssessment', { course: cid, name: f.item_name.value, max: f.max.value, type: f.type.value, due: f.due.value, link: f.link.value }); if (r) render(); };
    on.csv = () => download('grades.csv', rows());
    on.csvitem = b => { const i = d.items.findIndex(x => x.id === b.dataset.item); download(`${d.items[i].name}.csv`, [['ID', t('name'), `${d.items[i].name} /${d.items[i].max}`], ...d.students.map(s => [s.id, s.name, s.scores[i]])]); };
    on.print = () => print();
    on.after = () => { $('#q').oninput = e => app.querySelectorAll('tbody tr').forEach(r => r.hidden = !r.textContent.toLowerCase().includes(e.target.value.toLowerCase())); };
    const options = manual.map(i => `<option value="${i.id}" ${i.id === last ? 'selected' : ''}>${esc(i.name)} /${i.max}</option>`).join('');
    return `<h1>${h('gradebook')} · <bdi>${esc(d.course)}</bdi></h1>
    ${manual.length ? card(`<h2>${h('enter')}</h2><form data-do="enter" class="row">${field(t('item'), `<select name="item">${options}</select>`)}${field('ID', '<input name="student" inputmode="numeric" autocomplete="off">')}${input('score', 'inputmode="decimal" autocomplete="off"')}<button class="primary">${h('save')}</button></form>
      ${api.limited ? '' : `<button data-do="scanscore">${h('scan_score')}</button><div id="video"></div>`}
      <details><summary>${h('paste_scores')}</summary><form data-do="paste">${field(t('item'), `<select name="item">${options}</select>`)}<textarea name="lines" rows="5" dir="ltr" required aria-label="ID, score"></textarea><button>${h('save')}</button><p class="alert" id="bad"></p></form></details>`, 'noprint') : ''}
    ${card(d.items.map((i, k) => `<div class="line"><span><bdi>${esc(i.name)} /${i.max}</bdi><small>${h(i.type === 'attendance' ? 'auto_att' : 'manual')}${i.type === 'manual' ? ' · ' + esc(t('missing', { n: d.students.filter(s => s.scores[k] === null).length })) : ''}</small></span>
      <span class="chip ${i.published ? 's-present' : 's-late'}">${h(i.published ? 'published' : 'draft')}</span><button data-do="publish" data-item="${i.id}" data-value="${i.published ? 0 : 1}">${h(i.published ? 'unpublish' : 'publish')}</button><button data-do="csvitem" data-item="${i.id}">${api.limited ? h('copy') : 'CSV'}</button></div>`).join('') +
      `<details><summary>${h('new_item')}</summary><form data-do="newitem">${input('item_name', 'required maxlength="60"')}${input('max', 'type="number" min="1" max="1000" required')}${field(t('type'), `<select name="type"><option value="manual">${h('manual')}</option><option value="attendance">${h('auto_att')}</option></select>`)}${input('due', 'type="date"')}${input('link', 'type="url" dir="ltr"')}<button class="primary">${h('add')}</button></form></details>`, 'noprint')}
    ${card(`<input id="q" class="noprint" placeholder="${h('search')}" aria-label="${h('search')}"><div class="scroll"><table><thead><tr><th>ID</th><th>${h('name')}</th><th>${h('section')}</th>${d.items.map(i => `<th><bdi>${esc(i.name)} /${i.max}</bdi></th>`).join('')}<th>${h('total')}</th></tr></thead>
      <tbody>${d.students.map(s => `<tr><td>${esc(s.id)}</td><td>${esc(s.name)}</td><td><bdi>${esc(s.section)}</bdi></td>${s.scores.map(v => `<td>${v ?? '—'}</td>`).join('')}<td><b>${sum(s)}</b></td></tr>`).join('')}</tbody></table></div>
      <div class="row noprint"><button data-do="csv">${h(api.limited ? 'copy' : 'csv')}</button>${printButton()}</div>`)}`;
  },

  async warnings(cid) {
    const d = await call('warnings', { course: cid }); if (!d) return '';
    on.approve = async b => { if (await call('approveWarning', { course: cid, student: b.dataset.student })) render(); };
    on.limits = async f => { if (await call('setThresholds', { course: cid, thresholds: f.thresholds.value })) render(); };
    on.print = () => print();
    on.csv = () => download('warnings.csv', [['ID', t('name'), t('warnings'), t('history')], ...d.students.map(s => [s.id, s.name, s.level, s.absences])]);
    const groups = d.thresholds.map((n, i) => i + 1).map(lv => {
      const list = d.students.filter(s => s.level === lv);
      return card(`<h2>${esc(t('warning_n', { n: lv }))} (${list.length})</h2>${list.map(s => `<div class="line"><span>${esc(s.name)}<small><bdi>${esc(s.id)}</bdi> · ${esc(t('absences', { n: s.absences }))}</small></span>${s.approved ? `<span class="chip s-present">${h('approved')}</span>` : `<button class="noprint" data-do="approve" data-student="${esc(s.id)}">${h('approve')}</button>`}</div>`).join('') || empty()}`);
    }).join('');
    return `<h1>${h('warnings')} · <bdi>${esc(d.course)}</bdi></h1>${card(`<form data-do="limits" class="row">${input('thresholds', `value="${d.thresholds.join(', ')}" dir="ltr"`)}<button>${h('save')}</button></form>`, 'noprint')}${groups}<div class="row noprint">${printButton()}<button data-do="csv">${h(api.limited ? 'copy' : 'csv')}</button></div>`;
  },

  async manage(cid) {
    const d = await call('home'); if (!d) return '';
    const c = d.courses.find(x => x.id === cid); if (!c) return card(empty());
    const people = await call('people', { course: cid }); if (!people) return '';
    const showCodes = async ids => {
      let list; try { list = await api.codes(ids); } catch (e) { toast(t('e_' + (e.code || 'network')), true); return; }
      const rows = [['ID', t('name'), t('act_code')], ...list.map(x => [x.id, x.name, x.code])];
      $('#codes').innerHTML = card(`<p class="warn">${h('codes_note')}</p>${list.map(x => `<div class="line"><span>${esc(x.name)}<small><bdi>${esc(x.id)}</bdi></small></span><b class="mono">${esc(x.code)}</b></div>`).join('')}<div class="row noprint"><button data-do="codescsv">${h(api.limited ? 'copy' : 'csv')}</button>${printButton()}</div>`);
      on.codescsv = () => download('codes.csv', rows); on.print = () => print();
      $('#codes').scrollIntoView();
    };
    on.codes = () => { const ids = people.filter(x => !x.active).map(x => x.id); if (ids.length) showCodes(ids); else toast(t('empty_list')); };
    on.code = b => showCodes([b.dataset.id]);
    on.drop = async b => { const who = people.find(x => x.id === b.dataset.id); if (await ask(t('remove_confirm', who)) && await call('removeStudent', { course: cid, student: who.id })) render(); };
    on.announce = async f => { if (await call('announce', { course: cid, message: f.message.value })) { toast(t('sent')); f.reset(); } };
    on.newsection = async f => { if (await call('addSection', { course: cid, name: f.section_name.value, room: f.room.value, day: f.day.value, time: f.time.value, taId: f.ta_id.value, taName: f.ta_name.value })) render(); };
    on.import = async f => { const r = await call('importRoster', { course: cid, section: f.section.value, csv: f.csv.value }); if (!r) return; if (r.errors.length) { toast(t('bulk_done', { n: r.added })); $('#bad').textContent = r.errors.map(x => `${x.id}: ${t('e_' + x.code)}`).join(' · '); } else { flash = t('bulk_done', { n: r.added }); render(); } };
    on.after = () => { const file = $('#file'); if (file) file.onchange = async () => { if (file.files[0]) $('textarea[name=csv]').value = await file.files[0].text(); }; };
    return `<h1><bdi>${esc(c.name)}</bdi></h1>
    ${me.owner ? card(`<details ${c.sections.length ? '' : 'open'}><summary>${icon('plus')}${h('new_section')}</summary><form data-do="newsection">${input('section_name', 'required maxlength="40"')}${input('room', 'required maxlength="40"')}<div class="row">${select('day', t('days').split(',').map((n, i) => [i, n]))}${input('time', 'type="time" required')}</div><div class="row">${input('ta_id', 'dir="ltr" autocomplete="off"')}${input('ta_name', 'autocomplete="off"')}</div><button class="primary">${h('create')}</button></form></details>`) : ''}
    ${c.sections.length ? card(`<h2>${h('import')}</h2><form data-do="import">${select('section', c.sections.map(x => [x.id, x.name]))}<input type="file" id="file" accept=".csv,.txt" aria-label="CSV"><textarea name="csv" rows="5" dir="ltr" placeholder="id,name" required aria-label="CSV"></textarea><button class="primary">${h('add')}</button><p class="alert" id="bad"></p></form>`) : card(empty('need_section', 'people'))}
    ${card(`<h2>${h('people')}</h2>${people.map(x => `<div class="line"><span>${esc(x.name)}<small><bdi>${esc(x.id)}</bdi> · ${h(x.role)}${x.section ? ' · <bdi>' + esc(x.section) + '</bdi>' : ''}</small></span>${api.local ? '' : `<span class="chip ${x.active ? 's-present' : 's-late'}">${h(x.active ? 'active' : 'inactive')}</span><button data-do="code" data-id="${esc(x.id)}">${h('one_code')}</button>`}${x.role === 'student' ? `<button class="danger" data-do="drop" data-id="${esc(x.id)}">${h('remove')}</button>` : ''}</div>`).join('') || empty('empty_list', 'people')}${api.local || !people.length ? '' : `<button class="primary noprint" data-do="codes">${h('make_codes')}</button>`}`)}
    <div id="codes"></div>
    ${c.sections.length ? card(`<h2>${h('announce')}</h2><form data-do="announce">${field(t('message'), '<textarea name="message" rows="3" maxlength="300" required></textarea>')}<button class="primary">${h('send')}</button></form>`) : ''}`;
  },

  async requests() {
    const list = await call('requests'); if (!list) return '';
    on.answer = async (f, e) => { if (await call('answer', { request: f.dataset.id, accept: e.submitter.value === '1', reply: f.reply.value })) render(); };
    return `<h1>${h('requests')}</h1>${list.map(r => card(`<h2>${h(r.kind === 'excuse' ? 'excuse_k' : 'objection')} <span class="chip">${h(r.status === 'rejected' ? 'rejected_s' : r.status)}</span></h2><p><bdi>${esc([r.name, r.course, r.item].filter(Boolean).join(' · '))}</bdi></p><p>${esc(r.message)}</p>${r.reply ? `<p class="muted">${esc(r.reply)}</p>` : ''}${me.role !== 'student' && r.status === 'open'
      ? `<form data-do="answer" data-id="${r.id}">${input('reply')}<div class="row"><button class="primary" value="1">${h('accept')}</button><button class="danger" value="0">${h('decline')}</button></div></form>` : ''}`)).join('') || empty()}`;
  },

  async inbox() {
    const list = await call('notes'); if (!list) return '';
    await call('readNotes'); me = await call('me') || me;
    on.mute = async (_, e) => { await call('setPrefs', { mute: e.target.checked }); me = await call('me'); render(); };
    return `<h1>${h('inbox')}</h1><label class="check"><input type="checkbox" data-do="mute" ${me.mute ? 'checked' : ''}> ${h('mute')}</label>${card(list.map(n => `<div class="line ${n.read ? '' : 'unread'}"><span>${esc(t(n.key, n.vars))}<small>${esc(when(n.at))}</small></span></div>`).join('') || empty())}`;
  },

  async campus() {
    const list = await call('places'); if (!list) return '';
    return mapPage(list, me.role === 'ta');
  },
};

const KINDS = ['building', 'hall', 'food', 'library', 'pharmacy', 'gate'];
const CAMPUS = [30.14324, 31.71867]; // OpenStreetMap, way 772046957
let map = null;
function mapPage(list, staff) {
  let kind = '', query = '', picked = null, layer, draft;
  const shown = () => list.filter(p => (!kind || p.kind === kind) && `${p.name} ${p.info}`.toLowerCase().includes(query));
  const paint = () => {
    const items = shown();
    $('#places').innerHTML = items.map(p => `<div class="line"><span><button class="link" data-do="focus" data-id="${p.id}"><bdi>${esc(p.name)}</bdi></button><small>${h(p.kind)}${p.info ? ' · <bdi>' + esc(p.info) + '</bdi>' : ''}</small></span>
      <a class="btn" target="_blank" rel="noopener" href="https://www.openstreetmap.org/directions?to=${p.lat}%2C${p.lng}">${h('directions')}</a>${staff ? `<button class="danger" data-do="dropplace" data-id="${p.id}">${h('remove')}</button>` : ''}</div>`).join('') || empty('no_places', 'pin');
    if (!map) return;
    layer.clearLayers();
    for (const p of items) window.L.marker([p.lat, p.lng], { icon: window.L.divIcon({ className: 'pin k-' + p.kind, html: icon('pin'), iconSize: [34, 34], iconAnchor: [17, 32] }), title: p.name })
      .bindPopup(`<b><bdi>${esc(p.name)}</bdi></b><br><bdi>${esc(p.info)}</bdi>`).addTo(layer).placeId = p.id;
  };
  on.kind = b => { kind = b.dataset.kind; app.querySelectorAll('[data-do=kind]').forEach(x => x.classList.toggle('on', x === b)); paint(); };
  on.focus = b => { const p = list.find(v => v.id === b.dataset.id); if (!map) return; map.setView([p.lat, p.lng], 18); layer.eachLayer(m => m.placeId === p.id && m.openPopup()); $('#map').scrollIntoView({ block: 'center' }); };
  on.locate = () => map?.locate({ setView: true, maxZoom: 18 });
  on.place = async f => { if (await call('addPlace', { kind: f.kind.value, name: f.place_name.value, info: f.place_info.value, lat: picked?.lat, lng: picked?.lng })) render(); };
  on.dropplace = async b => { if (await call('removePlace', { place: b.dataset.id })) render(); };
  on.after = () => {
    if (window.L) {
      map = window.L.map('map', { scrollWheelZoom: false }).setView(CAMPUS, 17);
      window.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
      layer = window.L.layerGroup().addTo(map);
      map.on('locationfound', e => window.L.circleMarker(e.latlng, { radius: 9 }).addTo(map));
      map.on('locationerror', () => toast(t('e_network'), true));
      if (staff) map.on('click', e => { picked = e.latlng; draft?.remove(); draft = window.L.circleMarker(e.latlng, { radius: 10, color: '#b4121b' }).addTo(map); $('#adder').open = true; toast(t('picked')); });
    }
    $('#find').oninput = e => { query = e.target.value.toLowerCase(); paint(); };
    paint();
  };
  return `<h1>${h('map')}</h1>${api.limited ? `<p class="warn">${h('no_tiles')}</p>` : ''}
    <div class="chips">${['', ...KINDS].map(k => `<button data-do="kind" data-kind="${k}" class="${k ? '' : 'on'}">${h(k || 'all')}</button>`).join('')}</div>
    <div id="map" dir="ltr"></div>${api.limited ? '' : `<button data-do="locate">${icon('pin')}${h('my_location')}</button>`}
    ${card(`<input id="find" placeholder="${h('search_place')}" aria-label="${h('search_place')}"><div id="places"></div>`)}
    ${staff ? card(`<details id="adder"><summary>${icon('plus')}${h('add_place')}</summary><p class="muted">${h('pick_hint')}</p><form data-do="place">${select('kind', KINDS.map(k => [k, t(k)]), t('type'))}${input('place_name', 'required maxlength="60"')}${input('place_info', 'maxlength="200"')}<button class="primary">${h('add')}</button></form></details>`) : ''}`;
}

on.start = async b => { const r = await call('startSession', { course: b.dataset.course, section: b.dataset.section }); if (r) go('#/session/' + r.id); };
on.checkin = async f => { const r = await call('selfCheckIn', { code: f.code.value.trim() }); if (r) { toast(r.wrong ? t('wrong_code') : t('checked', r), r.wrong); if (!r.wrong) render(); } };
on.object = async b => { const m = await ask(t('why'), true); if (m && await call('object', { item: b.dataset.item, message: m })) toast(t('sent')); };
on.excuse = async b => { const m = await ask(t('why'), true); if (m && await call('excuse', { session: b.dataset.session, message: m })) { toast(t('sent')); render(); } };

// In-page dialog: native prompt/confirm are blocked inside some embedded viewers.
function ask(question, withText) {
  return new Promise(done => {
    const d = document.createElement('dialog');
    d.innerHTML = `<form method="dialog"><p>${esc(question)}</p>${withText ? `<textarea rows="3" maxlength="300" aria-label="${esc(question)}"></textarea>` : ''}<div class="row"><button class="primary" value="ok">✓</button><button value="no">✕</button></div></form>`;
    document.body.append(d); d.showModal();
    d.onclose = () => { const ok = d.returnValue === 'ok'; const v = d.querySelector('textarea')?.value; d.remove(); done(ok ? (withText ? v : true) : null); };
  });
}

const dark = () => (document.documentElement.dataset.mode || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark';
function header(links = '') {
  const next = { ar: ['en', 'EN'], en: ['ru', 'RU'], ru: ['ar', 'ع'] }[lang];
  return `<header class="site-head noprint"><div class="wrap"><a class="brand" href="#/"><b>${icon('cap')}</b>${h('brand')}</a>${links ? `<nav class="top">${links}</nav>` : ''}
    <button class="icon" data-lang="${next[0]}" aria-label="${next[0]}">${next[1]}</button><button class="icon" data-theme-toggle aria-label="${h('theme')}">${icon(dark() ? 'sun' : 'moon')}</button>${me ? `<button class="icon" data-logout aria-label="${h('logout')}">${icon('exit')}</button>` : ''}</div></header>
    ${api.local ? `<p class="note">${h('preview_note')}</p>` : ''}`;
}
const footer = () => `<footer class="noprint">${h('unofficial')}</footer>`;

let turn = 0;
async function render() {
  const mine = ++turn;
  timers.forEach(clearInterval); timers = []; stopCamera(); app.onchange = null; delete on.after; map?.remove(); map = null;
  document.documentElement.lang = lang; document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'; document.title = `${t('brand')} · ${t('app')}`;
  const [, page = 'home', id] = location.hash.split('/');
  if (!me) {
    const html = page === 'map' ? `<main class="wrap enter">${mapPage(await api.places().catch(() => []), false)}<a class="link" href="#/">${h('login')}</a></main>` : await publicView(page);
    if (mine === turn) { app.innerHTML = header() + html + footer(); on.after?.(); }
    return;
  }
  me = await call('me') || me; if (!me) return;
  const body = await (Object.hasOwn(views, page) ? views[page] : views.home)(id);
  if (mine !== turn || !me) return;
  const links = [['home', 'home', 'home'], me.role === 'student' ? ['myqr', 'myqr', 'qr'] : null, ['requests', 'requests', 'chat'], ['inbox', 'inbox', 'bell'], ['campus', 'campus', 'pin']].filter(Boolean)
    .map(([p, k, i]) => { const here = page === p || (p === 'home' && !page); return `<a href="#/${p === 'home' ? '' : p}" class="${here ? 'on' : ''}" ${here ? 'aria-current="page"' : ''}><i>${icon(i)}${p === 'inbox' && me.unread ? `<b>${me.unread}</b>` : ''}</i>${h(k)}</a>`; }).join('');
  app.innerHTML = `${header(links)}<main class="wrap enter">${body}</main>${footer()}<nav class="bar noprint">${links}</nav>`;
  on.after?.();
  if (flash) { toast(flash); flash = null; $('form[data-do=enter] input[name=student]')?.focus(); }
}

async function publicView(page) {
  let status; try { status = await api.status(); } catch { return `<main class="wrap">${card(empty('e_network', 'spark'))}</main>`; }
  const enterWith = fn => async f => {
    try { await fn(Object.fromEntries(new FormData(f))); me = await api.call('me'); location.hash = ''; render(); }
    catch (x) { toast(t('e_' + (x.code || 'network')), true); }
  };
  on.setup = enterWith(api.setup); on.login = enterWith(api.login); if (api.activate) on.activate = enterWith(api.activate);
  const pass = (name, auto) => field(t(name === 'password' && auto === 'new-password' ? 'new_password' : 'password'), `<input name="password" type="password" required minlength="8" autocomplete="${auto}" dir="ltr">`);
  let form;
  if (status.setup) form = `<h2>${h('setup')}</h2><form data-do="setup">${api.local ? input('name', 'required maxlength="80"').replace(h('name'), h('your_name'))
    : `${input('key', 'required autocomplete="off" dir="ltr"').replace(esc(t('key')), h('setup_key'))}${input('name', 'required maxlength="80"').replace(h('name'), h('your_name'))}${field(t('staff_id'), '<input name="user" required dir="ltr" autocomplete="username">')}${pass('password', 'new-password')}`}<button class="primary">${h('create')}</button></form>`;
  else if (api.local) {
    on.as = async b => { await api.login({ user: b.dataset.id }); me = await api.call('me'); location.hash = ''; render(); };
    on.erase = async () => { if (await ask(t('erase_confirm'))) { api.reset(); render(); } };
    form = `<h2>${h('switch_to')}</h2>${api.accounts().map(a => `<button class="account" data-do="as" data-id="${esc(a.id)}">${esc(a.name)}<small>${h(a.role)} · <bdi>${esc(a.id)}</bdi></small></button>`).join('')}<button class="danger" data-do="erase">${h('erase')}</button>`;
  } else if (page === 'activate') form = `<h2>${h('activate')}</h2><p class="muted">${h('activate_hint')}</p><form data-do="activate">${field(t('user'), '<input name="user" required dir="ltr" autocomplete="username">')}${field(t('act_code'), '<input name="code" required dir="ltr" autocomplete="one-time-code" maxlength="8">')}${pass('password', 'new-password')}<button class="primary">${h('activate')}</button></form><a class="link" href="#/">${h('have_account')}</a>`;
  else form = `<h2>${h('login')}</h2><form data-do="login">${field(t('user'), '<input name="user" required dir="ltr" autocomplete="username">')}${pass('password', 'current-password')}<button class="primary">${h('login')}</button></form><a class="link" href="#/activate">${h('activate')}</a>`;
  return `<section class="hero"><div class="wrap enter"><span class="hero-art">${icon('qr')}</span><h1>${h('hero_title')}</h1><p>${h('hero_lead')}</p></div></section>
    <main class="wrap enter">${card(form, 'lift')}<a class="btn wide" href="#/map">${icon('pin')}${h('map_open')}</a><h2 class="section-title">${h('how')}</h2><ol class="steps">${[['people', 1], ['qr', 2], ['bell', 3]].map(([i, n]) => `<li><span>${icon(i)}<b>${n}</b></span><div><strong>${h('step' + n)}</strong><p>${h('step' + n + 'd')}</p></div></li>`).join('')}</ol></main>`;
}

app.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.lang) { lang = b.dataset.lang; store.set('lang', lang); return render(); }
  if ('themeToggle' in b.dataset) { const mode = dark() ? 'light' : 'dark'; document.documentElement.dataset.mode = mode; store.set('theme', mode); return render(); }
  if ('logout' in b.dataset) { await api.logout(); me = null; document.getElementById('toast').className = ''; location.hash = ''; return render(); }
  if (b.dataset.do) on[b.dataset.do]?.(b, e);
});
app.addEventListener('change', e => { if (e.target.matches('input[data-do]')) on[e.target.dataset.do]?.(e.target, e); });
app.addEventListener('submit', e => { e.preventDefault(); on[e.target.dataset.do]?.(e.target, e); });
addEventListener('hashchange', render);

export async function boot(backend) {
  api = backend;
  const theme = store.get('theme'); if (theme) document.documentElement.dataset.mode = theme;
  try { me = await api.call('me'); } catch { me = null; }
  render();
}
