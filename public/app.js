import { STRINGS } from './i18n.js';
import { esc, csv } from './util.js';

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
const empty = () => `<p class="muted">${h('empty_list')}</p>`;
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
    const title = me.role === 'doctor' || ['med', 'dent', 'pharm'].includes(me.faculty) ? t('doc') : t('eng');
    const quotes = t('quotes').split(';');
    let out = `<h1>${esc(t('hello', { title, name: me.name }))}</h1>
      <p class="quote">${esc(quotes[Math.floor(Date.now() / 864e5) % quotes.length])}</p>`;
    if (me.role === 'student') out += card(`<h2>${h('checkin')}</h2><form data-do="checkin" class="row">${input('code', 'inputmode="numeric" maxlength="6" required autocomplete="off"')}<button class="primary">${h('record')}</button></form><a class="btn" href="#/myqr">${h('myqr')}</a>`);
    for (const c of d.courses) {
      let body = `<h2><bdi>${esc(c.name)}</bdi></h2>`;
      if (me.role === 'student') body += meter(c) + `<a class="btn primary" href="#/course/${c.id}">${h('my_grades')}</a>`;
      else {
        body += c.sections.map(x => `<div class="line"><span><bdi>${esc(x.name)} · ${esc(x.room)}</bdi><small>${esc(t('students_n', { n: x.count }))}</small></span>${me.role === 'ta'
          ? `<button class="${x.open ? 'warnbtn' : 'primary'}" data-do="start" data-course="${c.id}" data-section="${x.id}">${h(x.open ? 'resume' : 'start')}</button>` : ''}</div>`).join('');
        body += `<div class="row"><a class="btn" href="#/grades/${c.id}">${h('gradebook')}</a><a class="btn" href="#/warnings/${c.id}">${h('warnings')}</a><a class="btn" href="#/manage/${c.id}">${h('announce')}</a></div>`;
      }
      out += card(body);
    }
    const sched = d.courses.flatMap(c => c.sections.map(x => ({ ...x, course: c.name }))).sort((a, b) => a.day - b.day);
    out += card(`<h2>${h('schedule')}</h2>${sched.map(x => `<div class="line"><span><bdi>${esc(x.course)}</bdi><small>${esc(t('days').split(',')[x.day])} · <bdi>${esc(x.time)} · ${esc(x.room)}</bdi></small></span></div>`).join('') || empty()}`);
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
      const sim = $('#sim');
      if (sim && !sim.options.length) sim.innerHTML = d.students.map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('');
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
    on.sim = async () => done(await call('scan', { session: sid, token: api.tokenFor($('#sim').value) }));
    on.byid = async f => { const r = await call('markId', { session: sid, student: f.student.value, status: f.status.value }); if (r) { f.reset(); f.student.focus(); } done(r); };
    on.paper = async f => { const r = await call('markMany', { session: sid, ids: f.ids.value }); if (r) { toast(t('bulk_done', { n: r.done })); $('#bad').textContent = r.errors.map(x => `${x.id}: ${t('e_' + x.code)}`).join(' · '); if (!r.errors.length) f.reset(); live(); } };
    on.close = async () => { if (!await ask(t('close_confirm'))) return; const r = await call('closeSession', { session: sid }); if (r) { stopCamera(); toast(t('closed_done', { n: r.absent })); go('#/'); } };
    return `<h1><bdi>${esc(d.course)} · ${esc(d.section)} · ${esc(d.room)}</bdi></h1>
    ${card(`${api.limited ? '' : `<button class="primary wide" data-do="scan">${h('scan')}</button><div id="video"></div>`}${api.tokenFor ? `<div class="row">${field(t('simulate'), '<select id="sim"></select>')}<button data-do="sim">${h('record')}</button></div>` : ''}`)}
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
    return `<h1>${h('warnings')} · <bdi>${esc(d.course)}</bdi></h1>${me.role === 'doctor' ? card(`<form data-do="limits" class="row">${input('thresholds', `value="${d.thresholds.join(', ')}" dir="ltr"`)}<button>${h('save')}</button></form>`, 'noprint') : ''}${groups}<div class="row noprint">${printButton()}<button data-do="csv">${h(api.limited ? 'copy' : 'csv')}</button></div>`;
  },

  async manage(cid) {
    const d = await call('home'); if (!d) return '';
    const c = d.courses.find(x => x.id === cid); if (!c) return empty();
    on.announce = async f => { if (await call('announce', { course: cid, message: f.message.value })) { toast(t('sent')); f.reset(); } };
    on.import = async f => { const r = await call('importRoster', { course: cid, section: f.section.value, csv: f.csv.value }); if (r) { toast(t('bulk_done', { n: r.added })); $('#bad').textContent = r.errors.map(x => `${x.id}: ${t('e_' + x.code)}`).join(' · '); } };
    on.after = () => { const file = $('#file'); file.onchange = async () => { if (file.files[0]) $('textarea[name=csv]').value = await file.files[0].text(); }; };
    return `<h1><bdi>${esc(c.name)}</bdi></h1>
    ${card(`<h2>${h('announce')}</h2><form data-do="announce">${field(t('message'), '<textarea name="message" rows="3" maxlength="300" required></textarea>')}<button class="primary">${h('send')}</button></form>`)}
    ${card(`<h2>${h('import')}</h2><form data-do="import">${field(t('section'), `<select name="section">${c.sections.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select>`)}<input type="file" id="file" accept=".csv,.txt" aria-label="CSV"><textarea name="csv" rows="5" dir="ltr" placeholder="id,name" required aria-label="CSV"></textarea><button class="primary">${h('add')}</button><p class="alert" id="bad"></p></form>`)}`;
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
    return `<h1>${h('campus')}</h1>${list.map(p => card(`<h2><bdi>${esc(p.name)}</bdi> <span class="chip">${h(p.kind)}</span></h2><p><bdi>${esc(p.info)}</bdi></p>`)).join('')}`;
  },
};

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

function header() {
  const langs = [['ar', 'ع'], ['en', 'EN'], ['ru', 'RU']].map(([k, l]) => `<button data-lang="${k}" class="${lang === k ? 'on' : ''}">${l}</button>`).join('');
  return `<header class="noprint"><strong>ERU · ${h('app')}</strong><div>${langs}${me ? `<button data-logout>${h('logout')}</button>` : ''}</div></header><p class="demo">${h('demo')}</p>`;
}

let turn = 0;
async function render() {
  const mine = ++turn;
  timers.forEach(clearInterval); timers = []; stopCamera(); app.onchange = null; delete on.after;
  document.documentElement.lang = lang; document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'; document.title = t('app');
  if (!me) { app.innerHTML = header() + await loginView(); return; }
  const [, page = 'home', id] = location.hash.split('/');
  me = await call('me') || me; if (!me) return;
  const body = await (Object.hasOwn(views, page) ? views[page] : views.home)(id);
  if (mine !== turn || !me) return;
  const nav = [['home', 'home'], me.role === 'student' ? ['myqr', 'myqr'] : null, ['requests', 'requests'], ['inbox', 'inbox'], ['campus', 'campus']].filter(Boolean)
    .map(([p, k]) => `<a href="#/${p === 'home' ? '' : p}" class="${page === p || (p === 'home' && !page) ? 'on' : ''}">${h(k)}${p === 'inbox' && me.unread ? ` <b>${me.unread}</b>` : ''}</a>`).join('');
  app.innerHTML = `${header()}<main>${body}</main><nav class="noprint">${nav}</nav>`;
  on.after?.();
  if (flash) { toast(flash); flash = null; $('form[data-do=enter] input[name=student]')?.focus(); }
}

async function loginView() {
  if (api.accounts) return `<main><h1>${h('pick')}</h1>${api.accounts().map(a => `<button class="wide account" data-as="${a.id}">${esc(a.name)}<small>${h(a.role)} · <bdi>${esc(a.id)}</bdi></small></button>`).join('')}<button data-reset>${h('reset')}</button></main>`;
  return `<main><form id="login" class="card">${input('user', 'required autocomplete="username" dir="ltr"')}${input('password', 'type="password" required autocomplete="current-password" dir="ltr"')}<button class="primary">${h('login')}</button></form></main>`;
}

app.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.lang) { lang = b.dataset.lang; store.set('lang', lang); return render(); }
  if ('logout' in b.dataset) { await api.logout(); me = null; document.getElementById('toast').className = ''; location.hash = ''; return render(); }
  if (b.dataset.as) { await api.login(b.dataset.as); me = await call('me'); location.hash = ''; return render(); }
  if ('reset' in b.dataset) { api.reset(); return render(); }
  if (b.dataset.do && b.tagName === 'BUTTON') on[b.dataset.do]?.(b, e);
});
app.addEventListener('change', e => { if (e.target.matches('input[data-do]')) on[e.target.dataset.do]?.(e.target, e); });
app.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target;
  if (f.id === 'login') {
    try { await api.login(f.user.value, f.password.value); me = await api.call('me'); render(); } catch (x) { toast(t('e_' + (x.code || 'network')), true); }
    return;
  }
  on[f.dataset.do]?.(f, e);
});
addEventListener('hashchange', render);

export async function boot(backend) {
  api = backend;
  try { me = await api.call('me'); } catch { me = null; }
  render();
}
