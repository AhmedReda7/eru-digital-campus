import { S, on, app, t, h, day, stamp, call, go, ask, toast, oops, store, card, fold, title, empty, head, field, input, select, statusChip, bdi, esc, icon, qrSvg, scanner, stopCamera, exportRows, exportButtons, readRows, $, $$ } from '../ui.js';

const KINDS = ['quiz', 'assignment', 'lab', 'practical', 'participation', 'project', 'midterm', 'final', 'custom'];
const errors = list => list.map(x => `${x.id}: ${t('e_' + x.code)}`).join(' · ');

export async function session(sid) {
  let shown = '';
  const live = async () => {
    const d = await call('session', { session: sid }); if (!d || !$('#live')) return;
    const marked = d.students.filter(s => s.status).length;
    $('#code').textContent = d.code || '—'; $('#left').textContent = t('code_left', { n: d.left });
    if (d.code && d.code !== shown && $('#codeqr') && !S.api.local) { shown = d.code; $('#codeqr').innerHTML = qrSvg(`${location.origin}${location.pathname}#/checkin/${d.code}`); }
    $('#count').textContent = t('count', { n: marked, total: d.students.length });
    $('#progress').style.setProperty('--p', d.students.length ? 100 * marked / d.students.length : 0);
    $('#live').innerHTML = d.students.map(s => `<div class="line"><span>${bdi(s.name)}<small>${bdi(s.id)} ${!d.open || s.status === 'excused' ? statusChip(s.status) : ''}</small></span>${d.open
      ? `<span class="seg">${['present', 'late', 'absent'].map(v => `<button data-do="tap" data-id="${esc(s.id)}" data-v="${v}" class="${s.status === v ? 's-' + v : ''}" aria-pressed="${s.status === v}" title="${h(v)}">${h(v + '_short')}</button>`).join('')}</span><select data-mark="${esc(s.id)}" aria-label="${esc(s.name)}"><option value="">⋯</option><option value="excused">${h('excused')}</option>${s.status ? `<option value="undo">${h('undo')}</option>` : ''}</select>` : ''}</div>`).join('');
  };
  const d = await call('session', { session: sid }); if (!d) return '';
  const done = r => { if (r) toast(t(r.pending ? 'makeup_pending' : r.duplicate ? 'already_marked' : 'marked', r)); live(); };
  on.after = () => {
    live(); S.timers.push(setInterval(() => { if (!document.activeElement?.matches('select')) live(); }, 3000));
    app.onchange = async e => {
      const id = e.target.dataset.mark; if (!id || !e.target.value) return;
      const v = e.target.value; e.target.blur();
      if (v === 'undo') { await call('unmark', { session: sid, student: id }); live(); }
      else done(await call('markId', { session: sid, student: id, status: v, how: 'list' }));
    };
  };
  on.tap = async b => done(await call('markId', { session: sid, student: b.dataset.id, status: b.dataset.v, how: 'list' }));
  on.scan = () => scanner($('#video'), async token => done(await call('scan', { session: sid, token })));
  on.byid = async f => { const r = await call('markId', { session: sid, student: f.student.value, status: f.status.value }); if (r) { f.reset(); f.student.focus(); } done(r); };
  on.paper = async f => { const r = await call('markMany', { session: sid, ids: f.ids.value }); if (r) { toast(t('bulk_done', { n: r.done })); $('#bad').textContent = errors(r.errors); if (!r.errors.length) f.reset(); live(); } };
  on.close = async () => { if (!await ask(t('close_confirm'))) return; const r = await call('closeSession', { session: sid }); if (r) { stopCamera(); S.flash = t('closed_done', { n: r.absent }); go('#/'); } };
  return `${head(bdi(d.course), bdi(d.section + ' · ' + d.room))}
  ${card(`${title(h('code_title'), 'eye')}<p class="code" id="code"></p><p class="muted" id="left"></p><div id="codeqr" class="qr small"></div>`, 'center')}
  ${S.api.limited ? '' : `<button class="primary wide" data-do="scan">${icon('qr')}${h('scan')}</button><div id="video"></div>`}
  ${card(`<h2 id="count"></h2><div class="progress" id="progress"></div><div id="live"></div>`)}
  ${fold('byid', h('by_id'), 'plus', `<form data-do="byid" class="row">${field('ID', '<input name="student" inputmode="numeric" required autocomplete="off">')}${select('status', ['present', 'late', 'excused'].map(v => [v, t(v)]), t('type'))}<button class="primary">${h('record')}</button></form>`)}
  ${fold('paper', h('paste_ids'), 'sheet', `<form data-do="paper"><textarea name="ids" rows="4" required aria-label="ID"></textarea><button>${h('record')}</button><p class="alert" id="bad"></p></form>`)}
  <button class="danger wide" data-do="close">${h('close')}</button>`;
}

export async function gradebook(cid) {
  const d = await call('gradebook', { course: cid }); if (!d) return '';
  const manual = d.items.filter(i => i.type === 'manual'), prof = S.me.role === 'prof';
  const total = s => Math.round(s.scores.reduce((a, v) => a + (v || 0), 0) * 100) / 100;
  const saved = r => { if (r) { S.flash = t('saved', r); S.render(); } };
  const current = manual.find(i => i.id === store.get('item')) || manual[0];
  on.enter = async f => { store.set('item', f.item.value); saved(await call('setScore', { item: f.item.value, student: f.student.value, score: f.score.value })); };
  on.scanscore = () => scanner($('#video'), async token => {
    const f = $('form[data-do=enter]'); store.set('item', f.item.value);
    const r = await call('scanScore', { item: f.item.value, token, score: f.score.value }); if (r) toast(t('saved', r));
  });
  on.paste = async f => preview(f.item.value, f.lines.value.split(/\r?\n/).filter(l => l.trim()).map(l => l.trim().split(/[\t,; ]+/).slice(0, 2)));
  on.publish = async b => { if (await call('publish', { item: b.dataset.item, value: b.dataset.value === '1' })) S.render(); };
  on.schedule = async f => { if (await call('publish', { item: f.dataset.item, value: true, at: new Date(f.at.value).getTime() })) S.render(); };
  on.submitg = async b => { if (await call('submitGrades', { item: b.dataset.item })) S.render(); };
  on.newitem = async f => { const attendance = f.kind.value === 'attendance'; const r = await call('addAssessment', { course: cid, name: f.item_name.value, max: f.max.value, type: attendance ? 'attendance' : 'manual', kind: f.kind.value, date: f.date.value, due: f.due.value, link: f.link.value }); if (r) S.render(); };
  on.xlsx = () => exportRows(`${d.course} - ${t('gradebook')}`, [['ID', t('name'), t('section'), ...d.items.map(i => `${i.name} /${i.max}`), t('total')], ...d.students.map(s => [s.id, s.name, s.section, ...s.scores, total(s)])]);

  // Excel / CSV import: choose columns, preview every row, then confirm.
  let sheet = [], pending = null;
  const preview = async (item, rows) => {
    const list = await call('previewScores', { item, rows }); if (!list) return;
    pending = { item, rows };
    const n = k => list.filter(r => r.state === k).length;
    const order = ['new', 'conflict', 'same', 'duplicate', 'unknown_id', 'not_in_section', 'bad_score'];
    $('#preview').innerHTML = `<div class="chips">${order.filter(n).map(k => `<span class="chip r-${k}">${h('r_' + k)}: ${n(k)}</span>`).join('')}</div>
      <div class="scroll tall"><table><thead><tr><th>ID</th><th>${h('name')}</th><th>${h('old_score')}</th><th>${h('score')}</th><th>${h('status')}</th></tr></thead><tbody>${list.map(r => `<tr><td>${bdi(r.id)}</td><td>${bdi(r.name)}</td><td>${r.previous ?? '—'}</td><td>${bdi(r.score)}</td><td><span class="chip r-${r.state}">${h('r_' + r.state)}</span></td></tr>`).join('')}</tbody></table></div>
      ${n('conflict') ? `<label class="check"><input type="checkbox" id="over"> ${h('overwrite', { n: n('conflict') })}</label>` : ''}
      ${n('new') || n('conflict') ? `<button class="primary" data-do="commit">${h('import_confirm')}</button>` : ''}`;
    $('#preview').scrollIntoView({ block: 'nearest' });
  };
  on.commit = async () => { const r = await call('importScores', { ...pending, overwrite: !!$('#over')?.checked }); if (r) { S.flash = t('imported', r); S.render(); } };
  on.columns = f => preview(f.item.value, sheet.slice(f.header.checked ? 1 : 0).map(r => [r[f.idcol.value], r[f.scorecol.value]]));
  const loaded = async file => {
    try { sheet = await readRows(file); } catch { toast(t('e_bad_file'), true); return; }
    if (!sheet.length) { toast(t('e_empty'), true); return; }
    const first = sheet[0].map(v => v.trim().toLowerCase()), width = Math.max(...sheet.slice(0, 50).map(r => r.length));
    const header = !/^\d{4,}$/.test(first[0] || '');
    const item = $('#import select[name=item]').value, name = manual.find(i => i.id === item).name.toLowerCase();
    const find = test => header ? first.findIndex(test) : -1;
    const idc = Math.max(0, find(v => v === 'id' || v.includes('code') || v.includes('كود')));
    let sc = find(v => v.startsWith(name)); if (sc < 0) sc = find(v => /score|grade|mark|درجة|оцен/.test(v)); if (sc < 0) sc = Math.min(width - 1, 1);
    const cols = Array.from({ length: width }, (_, i) => [i, header && sheet[0][i] ? sheet[0][i] : String.fromCharCode(65 + i % 26)]);
    $('#columns').innerHTML = `<form data-do="columns"><input type="hidden" name="item" value="${item}"><div class="row">${select('idcol', cols, t('id_column'), idc)}${select('scorecol', cols, t('score_column'), sc)}</div><label class="check"><input type="checkbox" name="header" ${header ? 'checked' : ''}> ${h('has_header')}</label><button>${h('preview_rows')}</button></form>`;
    preview(item, sheet.slice(header ? 1 : 0).map(r => [r[idc], r[sc]]));
  };
  on.after = () => {
    const q = $('#q'); if (q) q.oninput = () => $$('#book tbody tr').forEach(r => r.hidden = !r.textContent.toLowerCase().includes(q.value.toLowerCase()));
    const file = $('#file'); if (file) file.onchange = () => file.files[0] && loaded(file.files[0]);
    // Enter moves to the next student in the table.
    $$('input[data-score]').forEach((el, i, all) => {
      el.onchange = async () => { if (el.value === '') return; const r = await call('setScore', { item: el.dataset.item, student: el.dataset.score, score: el.value }); el.classList.toggle('bad', !r); el.classList.toggle('ok', !!r); };
      el.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); (all[i + 1] || el).focus(); } };
    });
  };
  const options = sel => manual.map(i => [i.id, `${i.name} /${i.max}`]);
  const itemSelect = () => select('item', options(), t('item'), current?.id);
  const state = i => i.published ? 'published' : i.publishAt ? 'scheduled' : i.submitted ? 'submitted' : 'draft';
  const controls = i => {
    if (d.hasProf && !prof) return i.published || i.submitted || i.publishAt ? '' : `<button data-do="submitg" data-item="${i.id}">${h('submit_prof')}</button>`;
    return i.published || i.publishAt ? `<button data-do="publish" data-item="${i.id}" data-value="0">${h('unpublish')}</button>`
      : `<button class="primary" data-do="publish" data-item="${i.id}" data-value="1">${h(i.submitted ? 'approve_publish' : 'publish')}</button><details class="inline"><summary>${h('schedule_publish')}</summary><form data-do="schedule" data-item="${i.id}" class="row"><input type="datetime-local" name="at" required aria-label="${h('schedule_publish')}"><button>${h('save')}</button></form></details>`;
  };
  // Grade distribution of one item, in five bands.
  const dist = i => {
    const k = d.items.indexOf(i), vals = d.students.map(s => s.scores[k]).filter(v => v !== null);
    if (!vals.length) return '';
    const bands = [0, 0, 0, 0, 0]; for (const v of vals) bands[Math.min(4, Math.floor(5 * v / i.max))]++;
    const top = Math.max(...bands), avg = Math.round(100 * vals.reduce((a, v) => a + v, 0) / vals.length) / 100;
    return `<div class="dist"><div class="bars" dir="ltr">${bands.map((n, b) => `<i style="--h:${top ? n / top : 0}" title="${b * 20}–${(b + 1) * 20}%: ${n}"><b>${n}</b></i>`).join('')}</div><small>${h('stats', { avg, min: Math.min(...vals), max: Math.max(...vals), n: vals.length })}</small></div>`;
  };
  const items = d.items.map((i, k) => `<div class="block"><div class="line"><span><bdi>${esc(i.name)} /${i.max}</bdi><small>${h('k_' + i.kind)}${i.type === 'manual' ? ' · ' + h('missing', { n: d.students.filter(s => s.scores[k] === null).length }) : ''}${i.publishAt ? ' · ' + esc(stamp(i.publishAt)) : ''}</small></span><span class="chip st-${state(i)}">${h(state(i))}</span></div>
    <div class="row">${controls(i)}</div>
    <details class="inline" data-fold="stats-${i.id}" ${S.open.has('stats-' + i.id) ? 'open' : ''}><summary>${h('stats_report')}</summary>${dist(i)}<div class="row"><a class="btn" href="#/report/${cid}/${i.id}">${icon('print')}${h('report')}</a></div></details></div>`).join('');

  const enterTools = `<form data-do="enter" class="row">${itemSelect()}${field('ID', '<input name="student" inputmode="numeric" autocomplete="off">')}${input('score', 'inputmode="decimal" autocomplete="off"')}<button class="primary">${h('save')}</button></form>
    ${S.api.limited ? '' : `<button data-do="scanscore">${icon('qr')}${h('scan_score')}</button><div id="video"></div>`}
    <details><summary>${h('paste_scores')}</summary><form data-do="paste">${itemSelect()}<textarea name="lines" rows="5" dir="ltr" required aria-label="ID, score"></textarea><button>${h('preview_rows')}</button></form></details>`;
  const newItem = `<form data-do="newitem"><div class="row">${select('kind', [...KINDS, 'attendance'].map(k => [k, t('k_' + k)]), t('type'))}${input('item_name', 'required maxlength="60"')}${input('max', 'type="number" min="1" max="1000" step="0.5" required')}</div><div class="row">${input('date', 'type="date"', t('item_date'))}${input('due', 'type="date"')}</div>${input('link', 'type="url" dir="ltr"')}<button class="primary">${h('add')}</button></form>`;
  return `${head(h('gradebook'), bdi([d.course, d.term].filter(Boolean).join(' · ')))}
  ${d.items.length ? card(`${title(h('items'), 'chart')}${items}`) : ''}
  ${d.items.length ? card(`<div class="row noprint"><input id="q" placeholder="${h('search')}" aria-label="${h('search')}">${exportButtons()}</div><p class="muted noprint">${h('table_hint')}</p><div class="scroll"><table id="book"><thead><tr><th>ID</th><th>${h('name')}</th><th>${h('section')}</th>${d.items.map(i => `<th><bdi>${esc(i.name)} /${i.max}</bdi></th>`).join('')}<th>${h('total')}</th></tr></thead>
    <tbody>${d.students.map(s => `<tr><td>${esc(s.id)}</td><td>${bdi(s.name)}</td><td>${bdi(s.section)}</td>${s.scores.map((v, k) => d.items[k].type === 'manual' && !(d.hasProf && !prof && d.items[k].published) ? `<td><input data-score="${esc(s.id)}" data-item="${d.items[k].id}" value="${v ?? ''}" inputmode="decimal" aria-label="${esc(s.name + ' ' + d.items[k].name)}"></td>` : `<td>${v ?? '—'}</td>`).join('')}<td><b>${total(s)}</b></td></tr>`).join('')}</tbody></table></div>`) : ''}
  ${manual.length ? fold('enter', h('enter'), 'check', enterTools) : ''}
  ${manual.length ? fold('import', h('import_excel'), 'sheet', `<div id="import">${itemSelect()}<input type="file" id="file" accept=".xlsx,.csv,.txt" aria-label="Excel / CSV"></div><div id="columns"></div><p class="muted">${h('import_hint')}</p>`) : ''}
  ${manual.length ? '<div id="preview" class="card preview"></div>' : ''}
  ${fold('newitem', h('new_item'), 'plus', newItem, !d.items.length)}
  <div class="row noprint"><a class="btn" href="#/report/${cid}/all">${icon('print')}${h('report')}</a><a class="btn" href="#/history/${cid}">${h('change_log')}</a></div>`;
}

export async function history(cid) {
  const list = await call('history', { course: cid }); if (!list) return '';
  return head(h('change_log'), '', `<a class="btn" href="#/gradebook/${cid}">${h('gradebook')}</a>`) + card(list.map(e => `<div class="line"><span>${h('a_' + e.what)} ${bdi([e.item, e.student].filter(Boolean).join(' · '))}${e.to !== null ? ` <bdi>${e.from ?? '—'} → ${e.to}</bdi>` : ''}<small>${bdi(e.by)} · ${esc(stamp(e.at))}</small></span></div>`).join('') || empty());
}

export async function warnings(cid) {
  const d = await call('warnings', { course: cid }); if (!d) return '';
  on.approve = async b => { if (await call('approveWarning', { course: cid, student: b.dataset.student })) S.render(); };
  on.limits = async f => { if (await call('setThresholds', { course: cid, thresholds: f.thresholds.value })) S.render(); };
  // Only levels somebody has reached are shown; the limits themselves stay folded.
  const groups = d.thresholds.map((n, i) => ({ lv: i + 1, list: d.students.filter(s => s.level === i + 1) })).filter(x => x.list.length).map(({ lv, list }) =>
    card(`<h2>${h('warning_n', { n: lv })} (${list.length})</h2>${list.map(s => `<div class="line"><span>${bdi(s.name)}<small>${bdi(s.id)} · ${h('absences', { n: s.absences })}</small></span>${s.approved ? `<span class="chip s-present">${h('approved')}</span>` : `<button data-do="approve" data-student="${esc(s.id)}">${h('approve')}</button>`}</div>`).join('')}<a class="btn" href="#/report/${cid}/w${lv}">${icon('print')}${h('report')}</a>`)).join('');
  return `${head(h('warnings'), bdi(d.course), `<a class="btn" href="#/report/${cid}/att">${icon('print')}${h('attendance_report')}</a>`)}<div class="board">${groups || card(empty('no_warnings', 'check'))}</div>${fold('limits', h('thresholds'), 'spark', `<form data-do="limits" class="row">${input('thresholds', `value="${d.thresholds.join(', ')}" dir="ltr" aria-label="${h('thresholds')}"`, '')}<button>${h('save')}</button></form>`)}`;
}

export async function manage(cid) {
  const d = await call('home'); if (!d) return '';
  const c = d.courses.find(x => x.id === cid); if (!c) return card(empty());
  const people = await call('people', { course: cid }); if (!people) return '';
  const showCodes = async ids => {
    let list; try { list = await S.api.codes(ids); } catch (e) { oops(e); return; }
    const rows = [['ID', t('name'), t('act_code')], ...list.map(x => [x.id, x.name, x.code])];
    $('#codes').innerHTML = card(`<p class="warn">${h('codes_note')}</p>${list.map(x => `<div class="line"><span>${bdi(x.name)}<small>${bdi(x.id)}</small></span><b class="mono">${esc(x.code)}</b></div>`).join('')}<div class="row noprint">${exportButtons('codescsv')}${S.api.limited ? '' : `<button data-do="print">${h('pdf')}</button>`}</div>`);
    on.codescsv = () => exportRows('codes', rows);
    $('#codes').scrollIntoView();
  };
  on.codes = () => { const ids = people.filter(x => !x.active).map(x => x.id); if (ids.length) showCodes(ids); else toast(t('empty_list')); };
  on.code = b => showCodes([b.dataset.id]);
  on.drop = async b => { const who = people.find(x => x.id === b.dataset.id); if (await ask(t('remove_confirm', who)) && await call('removeStudent', { course: cid, student: who.id })) S.render(); };
  on.announce = async f => { if (await call('announce', { course: cid, message: f.message.value })) { toast(t('sent')); f.reset(); } };
  on.newsection = async f => { if (await call('addSection', { course: cid, name: f.section_name.value, room: f.room.value, day: f.day.value, time: f.time.value, taId: f.ta_id.value === S.me.id ? '' : f.ta_id.value })) S.render(); };
  on.joinopen = async b => { await call('sectionCode', { course: cid, section: b.dataset.id, open: b.checked }); };
  on.renew = async b => { if (await ask(t('renew_confirm')) && await call('sectionCode', { course: cid, section: b.dataset.id, renew: true })) S.render(); };
  on.laterule = async f => { if (await call('setLateRule', { course: cid, late: f.late.value })) toast(t('saved_ok')); };
  const codes = S.me.role === 'ta' ? await Promise.all(c.sections.map(async x => ({ id: x.id, name: x.name, ...(await call('sectionCode', { course: cid, section: x.id })) }))) : [];
  on.import = async f => { const r = await call('importRoster', { course: cid, section: f.section.value, csv: f.csv.value }); if (!r) return; if (r.errors.length) { toast(t('bulk_done', { n: r.added })); $('#bad').textContent = errors(r.errors); } else { S.flash = t('bulk_done', { n: r.added }); S.render(); } };
  on.after = () => { const file = $('#roster'); if (file) file.onchange = async () => { if (!file.files[0]) return; try { $('textarea[name=csv]').value = (await readRows(file.files[0])).map(r => r.filter(Boolean).join(',')).join('\n'); } catch { toast(t('e_bad_file'), true); } }; };
  const tas = S.me.owner ? await call('assistants') || [] : [];
  const joinCard = S.me.role === 'ta' && c.sections.length ? card(`${title(h('join_codes'), 'qr')}<p class="muted">${h('join_codes_hint')}</p>${codes.map(x => `<div class="line"><span>${bdi(x.name)}<small class="mono">${esc(x.code)}</small></span><label class="check"><input type="checkbox" data-do="joinopen" data-id="${x.id}" ${x.open ? 'checked' : ''}> <span>${h('open_s')}</span></label><button data-do="renew" data-id="${x.id}">${h('renew')}</button></div>`).join('')}`) : '';
  const person = x => `<div class="line"><span>${bdi(x.name)}<small>${bdi(x.id)}${x.role === 'student' ? '' : ' · ' + h(x.role)}${x.section ? ' · ' + bdi(x.section) : ''}${!S.api.local && !x.active ? ' · ' + h('inactive') : ''}</small></span>${S.api.local ? '' : `<button data-do="code" data-id="${esc(x.id)}">${h('one_code')}</button>`}${x.role === 'student' ? `<a class="icon btn" href="#/report/${cid}/s-${esc(x.id)}" aria-label="${h('report')}">${icon('print')}</a><button class="icon" data-do="drop" data-id="${esc(x.id)}" aria-label="${h('remove')}">${icon('trash')}</button>` : ''}</div>`;
  const newSection = `<form data-do="newsection">${input('section_name', 'required maxlength="40"')}${input('room', 'required maxlength="40"')}<div class="row">${select('day', t('days').split(',').map((n, i) => [i, n]))}${input('time', 'type="time" required')}</div>${select('ta_id', [[S.me.id, `${S.me.name} (${t('you')})`], ...tas.filter(x => x.id !== S.me.id).map(x => [x.id, x.name])], t('ta'))}<button class="primary">${h('create')}</button></form>`;
  const roster = `<form data-do="import">${select('section', c.sections.map(x => [x.id, x.name]))}<input type="file" id="roster" accept=".xlsx,.csv,.txt" aria-label="Excel / CSV"><textarea name="csv" rows="5" dir="ltr" placeholder="id,name" required aria-label="CSV"></textarea><button class="primary">${h('add')}</button><p class="alert" id="bad"></p></form>`;
  return `${head(bdi(c.name), bdi(c.term))}
  ${joinCard}
  ${c.sections.length ? '' : card(empty('need_section', 'people'))}
  ${card(`${title(h('students'), 'people')}${people.map(person).join('') || empty('empty_list', 'people')}${S.api.local || !people.length ? '' : `<button class="primary noprint" data-do="codes">${h('make_codes')}</button>`}`)}
  <div id="codes"></div>
  ${c.sections.length ? fold('import', h('import'), 'sheet', roster) : ''}
  ${c.sections.length ? fold('announce', h('announce'), 'bell', `<form data-do="announce">${field(t('message'), '<textarea name="message" rows="3" maxlength="300" required></textarea>')}<button class="primary">${h('send')}</button></form>`) : ''}
  ${S.me.owner ? fold('section', h('new_section'), 'plus', newSection, !c.sections.length) : ''}
  ${S.me.role === 'ta' ? fold('late', h('late_rule'), 'gear', `<form data-do="laterule" class="row">${select('late', [[0, t('late_present')], ...[1, 2, 3, 4, 5].map(n => [n, t('late_n', { n })])], t('late_rule'), c.late)}<button class="primary">${h('save')}</button></form>`) : ''}`;
}
