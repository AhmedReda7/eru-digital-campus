// Names out of an Excel, a Word or a PDF file, and marks out of an Excel file. It is read on this device and shown to whoever picked it, and nothing is saved before they say so.
import { S, t, h, esc, icon, bdi, isolate, named, line, ring, sheet, pick, call, oops, celebrate, toast, ENGLISH_INPUT } from '../ui.js';
import { toNumber } from '../core.js';
import { standing } from '../workbook.js';
import { readTables, isPdf } from '../tables.js';
import { pdfReader } from '../assets.js';
import { understand, together, matcher } from '../roster.js';
import { codesSheet } from '../codes.js';
import { KINDS, namesGuide, marksGuide } from './guide.js';

const LONG = 3e5;   // bytes that take a moment to read
const FEW = 4, MANY = 60;   // how many of a list are shown at once, and how many when it is opened
function choose(kind, done) {
  document.querySelector('.chosen-file')?.remove();
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: KINDS[kind].accept, className: 'chosen-file', hidden: true });
  input.addEventListener('change', () => { const [file] = input.files; input.remove(); if (file) done(file); });
  document.body.append(input); input.click();
}
// What to do comes first, step by step, and then the file. want: 'names' or 'marks'. done: what follows once something was saved.
export function fromFile(c, want, done = S.render) {
  const steps = kind => want === 'names' ? namesGuide(open, kind) : marksGuide(c, open);
  const open = kind => choose(kind, async file => {
    const given = { name: file.name, again: () => open(kind), steps: () => steps(kind) }, wait = file.size > LONG && sheet(`<p class="reading" role="status">${h('up_reading')}</p>`);
    if (wait) await new Promise(r => setTimeout(r, 60));   // it is said before the page is busy
    let why = '', pdf;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (isPdf(bytes)) ({ pdfTable: pdf } = await pdfReader().catch(() => { throw { code: 'network' }; }));
      given.tables = readTables(bytes, pdf);
    } catch (e) { why = e.code || 'file_broken'; }
    if (wait) wait.close();
    if (!why && want === 'marks' && given.tables[0].pdf) why = 'marks_pdf';
    if (why) return sorry(t(`e_${why}`), given);
    if (want === 'names') names(c, given, done); else marks(c, given, done);
  });
  steps();
}
function sorry(why, { again, steps }) {
  const s = sheet(`${ring('warn')}<h2>${h('up_failed')}</h2><p class="muted center">${esc(why)}</p><button class="wide primary" data-do="other_file">${icon('upload')}${h('other_file')}</button><button class="wide soft" data-do="see_steps">${h('see_steps')}</button>`, { other_file: () => { s.close(); again(); }, see_steps: () => { s.close(); steps(); } });
}

// What is looked at of a file that has several sheets, or several tables: the one that was open when it was saved, or all of them. `all` is -1.
function parts(given, c, useful) {
  const found = given.tables.map(tab => understand(tab, { known: c.students.map(p => p.id), items: c.items })), list = found.map((f, i) => ({ f, i, n: useful(f) })).filter(x => x.n);
  const open = list.find(x => given.tables[x.i].active) || [...list].sort((a, b) => b.n - a.n)[0];
  let at = list.length > 1 && given.tables[0].word ? -1 : open?.i;
  return {
    none: !list.length,
    now: () => together(at < 0 ? list.map(x => x.f) : [found[at]]),
    turn: v => { at = Number(v); },
    chips: () => list.length < 2 ? '' : `<p class="ask">${h('up_sheet')}</p><div class="chips center">${[[-1, h('up_all')], ...list.map(x => [x.i, `${bdi(given.tables[x.i].name)} <span>(${x.n})</span>`])].map(([v, label]) => `<button class="chip-btn ${v === at ? 'on' : ''}" data-do="up_sheet" data-v="${v}" aria-pressed="${v === at}">${label}</button>`).join('')}</div>`,
  };
}
const head = (title, given) => `<h2>${h(title)}</h2><p class="muted file-name">${bdi(given.name)}</p>`;
const lineOf = (id, name, end = '') => `<li><bdi dir="ltr">${esc(id)}</bdi><span>${bdi(name)}</span>${end}</li>`;
const few = (list, most = FEW) => `<ol class="peek-list">${list.slice(0, most).join('')}</ol>${list.length > most ? `<p class="hint center">${h('and_more', { n: list.length - most })}</p>` : ''}`;
// Something to know before saying yes, and behind it whom it is about.
const fold = (key, list, warn) => list.length ? `<details class="more ${warn ? 'warn' : ''}"><summary data-tip="up_fold"><span>${h(key, { n: list.length })}</span>${icon('down')}</summary>${few(list, MANY)}</details>` : '';
const said = (key, n) => n ? `<p class="hint center">${h(key, { n })}</p>` : '';

/* ---------- names ---------- */
function names(c, given, done) {
  const at = parts(given, c, f => f.list.length + f.foreign.length), { again } = given, alone = !!given.tables[0].pdf;   // marks are not taken out of a PDF
  if (at.none) return sorry(t('up_none'), given);
  const there = new Map(c.students.map(p => [p.id, p.name])), match = matcher([...there.keys()]);
  const look = () => {
    const f = at.now(), list = f.list.map(p => ({ id: match(p.id) || p.id, name: p.name }));
    return { f, list, fresh: list.filter(p => !there.has(p.id)), renamed: list.filter(p => there.has(p.id) && there.get(p.id) !== p.name) };
  };
  const view = () => {
    const { f, list, fresh, renamed } = look(), to = fresh.length || renamed.length, marked = !alone && !to && f.columns.some(x => x.pick) && f.ids.some(match);
    const body = !list.length ? `<p class="note warn center">${h('up_foreign_all')}</p>${few(f.foreign.map(x => `<li><span>${bdi(x)}</span></li>`))}`
      : `<p class="found"><b>${fresh.length || renamed.length || list.length}</b><span>${h(fresh.length ? 'up_fresh' : renamed.length ? 'up_renamed' : 'up_all_there', { n: to })}</span></p>
      <div class="chips center"><span class="chip">${h('n_in_file', { n: list.length })}</span>${fresh.length && list.length > fresh.length ? `<span class="chip">${h('n_there', { n: list.length - fresh.length })}</span>` : ''}</div>
      ${few((fresh.length ? fresh : renamed).map(p => lineOf(p.id, p.name)))}
      ${fresh.length ? fold('n_renamed', renamed.map(p => lineOf(p.id, p.name)), true) : ''}
      ${fold('up_foreign', f.foreign.map(x => `<li><span>${bdi(x)}</span></li>`), true)}${said('up_nameless', f.nameless)}${said('up_lost', f.lost)}${said('up_hidden', f.hidden)}`;
    return `${head('up_students', given)}${at.chips()}${body}
      ${to ? `<button class="wide primary" data-do="add_them">${icon('plus')}${h(fresh.length ? 'add_them' : 'rename_them', { n: to })}</button>` : marked ? `<button class="wide primary" data-do="see_marks" data-tip="marks_file">${icon('mark')}${h('up_marks')}</button>` : ''}<button class="wide ${to || marked ? 'soft' : 'primary'}" data-do="other_file">${icon('upload')}${h('other_file')}</button>`;
  };
  const s = sheet(view(), {
    up_sheet: b => { at.turn(b.dataset.v); s.set(view()); },
    other_file: () => { s.close(); again(); },
    see_marks: () => { s.close(); marks(c, given, done); },
    add_them: async b => {
      const { f, fresh, renamed } = look();
      b.disabled = true;
      const r = await call('addStudents', { course: c.id, text: [...fresh, ...renamed].map(p => `${p.id}\t${p.name}`).join('\n') }), now = r && await call('course', { course: c.id });
      b.disabled = false; if (!now) return;
      s.close(); celebrate(r.added ? t('added_n', { n: r.added }) : undefined); await done();
      // The same file may hold marks. The codes of whoever is new are ready after that.
      const codes = () => { if (r.added > 4 || (r.added && !c.students.length)) codesSheet(now, { ready: true }); };
      if (!alone && f.columns.some(x => x.pick)) marks(now, given, done, codes); else codes();
    },
  });
}

/* ---------- marks ---------- */
// `then` is given when the names of the same file have just gone in: the marks are offered, and it runs whether they are wanted or not.
function marks(c, given, done, then) {
  const at = parts(given, c, f => f.ids.length && f.columns.length ? f.ids.length : 0), { again } = given;
  if (at.none) return sorry(t('up_none_marks'), given);
  let f, columns, people, match, zeros = true;
  // Where each column goes: to an item (its id), to a new one, or nowhere (''). Of two that would go to the same one, the first does.
  const load = () => {
    const taken = new Set(), key = x => x.to === 'new' ? `new ${x.label.toLowerCase()}` : x.to;
    f = at.now(); people = new Map(c.students.map(p => [p.id, p])); match = matcher([...people.keys()]);
    columns = f.columns.map(x => ({ ...x, main: x.pick, label: x.name, to: !x.pick ? '' : x.item || (x.name ? 'new' : '') }));
    if (!columns.some(x => x.main)) for (const x of columns) x.main = true;   // nothing says which of them are marks, so all of them are shown
    for (const x of columns) if (x.to) { if (taken.has(key(x))) x.to = ''; else taken.add(key(x)); }
  };
  const itemOf = x => c.items.find(i => i.id === x.to), maxOf = x => itemOf(x) ? itemOf(x).max : x.max ?? null;
  // What a column would do: the marks that go in, and of them the ones that change what was recorded; and the ones that stay out, being higher than they can be.
  const weigh = x => {
    const go = [], changes = [], high = [], empty = [], item = itemOf(x), max = maxOf(x);
    for (const [id, v] of new Map(x.marks)) {   // of someone who is there twice, the later mark
      const p = people.get(match(id)), old = item && p?.scores[item.id];
      if (!p) continue;
      if (max !== null && v > max) high.push([p, v]);
      else if (old === undefined) go.push([p.id, v]);
      else if (old !== v && standing(p).mark(item.id) !== v) { go.push([p.id, v]); changes.push([p, old, v]); }   // the file that the site itself makes has the marks with their bonus
    }
    // An empty cell beside someone who has no mark there yet is a zero, unless whoever uploads says otherwise. A column with nothing in it at all is not looked at.
    const marked = new Set(x.marks.map(([id]) => match(id)));
    for (const id of new Set(x.empty.map(match))) { const p = people.get(id); if (p && !marked.has(id) && !(item && p.scores[item.id] !== undefined)) { empty.push(p); if (zeros) go.push([p.id, 0]); } }
    return { go, changes, high, empty };
  };
  const total = (list, what) => list.reduce((n, x) => n + x[what].length, 0);

  const rowOf = x => {
    const item = itemOf(x), to = item ? isolate(item.name) : x.to ? t('up_new_item', { name: x.label }) : t('up_skip'), max = x.to ? maxOf(x) : null;
    return `<button class="row-item map ${x.to ? 'on' : ''}" data-do="up_map" data-n="${columns.indexOf(x)}"><i class="mark-tick">${x.to ? icon('check') : ''}</i><span class="grow"><strong>${named(x.title)}</strong><small>${esc([to, max ? t('out_of', { n: max }) : '', t('n_marks', { n: x.marks.length })].filter(Boolean).join(' · '))}</small></span>${icon('edit')}</button>`;
  };
  const view = () => {
    const on = columns.filter(x => x.to), sums = on.map(weigh), strangers = f.ids.filter(id => !match(id)), called = new Map(f.list.map(p => [p.id, p.name])), n = total(sums, 'go'), main = columns.filter(x => x.main), rest = columns.filter(x => !x.main);
    const away = c.students.length - new Set(f.ids.map(match).filter(Boolean)).size, odd = on.reduce((k, x) => k + x.odd, 0);
    return `${head('up_marks', given)}${then ? `<p class="question">${h('up_marks_too')}</p>` : ''}${at.chips()}
      <p class="ask">${h('up_columns')}</p><div class="list">${main.map(rowOf).join('')}</div>
      ${rest.length ? `<details class="more" ${rest.some(x => x.to) ? 'open' : ''}><summary data-tip="up_others"><span>${h('up_others', { n: rest.length })}</span>${icon('down')}</summary><div class="list">${rest.map(rowOf).join('')}</div></details>` : ''}
      ${fold('up_changes', on.flatMap((x, k) => sums[k].changes.map(([p, old, v]) => lineOf(p.id, p.name, `<em>${bdi(itemOf(x).name)} <b dir="ltr">${old} → ${v}</b></em>`))), true)}
      ${fold('up_high', on.flatMap((x, k) => sums[k].high.map(([p, v]) => lineOf(p.id, p.name, `<em><b dir="ltr">${v}</b></em>`))), true)}
      ${fold('up_strangers', strangers.map(id => lineOf(id, called.get(id) || '')), true)}
      ${strangers.some(id => called.has(id)) ? `<button class="wide soft" data-do="up_enroll">${icon('user_add')}${h('up_enroll', { n: strangers.filter(id => called.has(id)).length })}</button>` : ''}
      ${fold(zeros ? 'up_empty' : 'up_empty_left', on.flatMap((x, k) => sums[k].empty.map(p => lineOf(p.id, p.name, `<em>${bdi(itemOf(x)?.name || x.label)}</em>`))), true)}
      ${total(sums, 'empty') ? `<button class="link" data-do="empty_cells">${h(zeros ? 'leave_empty' : 'make_zero')}</button>` : ''}
      ${said('up_odd', odd)}${said('up_away', away)}${said('up_hidden', f.hidden)}
      ${n ? `<button class="wide primary" data-do="save_marks">${icon('check')}${h('save_marks', { n })}</button>` : on.length ? `<p class="note center">${h('up_same')}</p>` : ''}
      ${then ? `<button class="wide soft" data-close>${h('names_only')}</button>` : `<button class="wide soft" data-do="other_file">${icon('upload')}${h('other_file')}</button>`}`;
  };
  let enrolled = false;   // names went in, and the page behind does not show them yet
  load();
  const s = sheet(view(), {
    up_sheet: b => { at.turn(b.dataset.v); load(); s.set(view()); },
    other_file: () => { s.close(); again(); },
    up_map: async b => {
      const x = columns[b.dataset.n], taken = new Set(columns.filter(y => y !== x).map(y => y.to));
      const to = await pick(x.title, [...c.items.map(i => [i.id, i.name, taken.has(i.id) ? t('up_taken') : i.max ? t('out_of', { n: i.max }) : '', taken.has(i.id)]), ['new', t('add_item')], ['', t('up_skip')]], x.to);
      if (to === undefined) return;
      if (to !== 'new') x.to = to; else if (!await fresh(x)) return;
      s.set(view());
    },
    empty_cells: () => { zeros = !zeros; s.set(view()); },
    // Whoever is in the file and not in the course comes in first, and then their marks.
    up_enroll: async b => {
      b.disabled = true;
      const r = await call('addStudents', { course: c.id, text: f.list.filter(p => !match(p.id)).map(p => `${p.id}\t${p.name}`).join('\n') }), now = r && await call('course', { course: c.id });
      if (now) { c = now; people = new Map(c.students.map(p => [p.id, p])); match = matcher([...people.keys()]); celebrate(t('added_n', { n: r.added })); enrolled = true; s.set(view()); } else b.disabled = false;
    },
    save_marks: async b => {
      const on = columns.filter(x => x.to), rows = new Map();
      on.forEach((x, k) => weigh(x).go.forEach(([id, v]) => { if (!rows.has(id)) rows.set(id, [id, ...on.map(() => null)]); rows.get(id)[k + 1] = v; }));
      b.disabled = true;
      const r = await call('saveMarks', { course: c.id, columns: on.map(x => x.to === 'new' ? { name: x.label, max: x.max ?? '' } : { item: x.to }), rows: [...rows.values()] });
      b.disabled = false; if (!r) return;
      enrolled = false; s.close(); celebrate(t('marks_in', { n: r.saved })); await done();
      if (r.back) toast(t('bonus_returned', { n: r.back }));
    },
  }, { onClose: () => { if (enrolled) done(); then?.(); } });
  // The name and the maximum of a new item. Marks above it are counted on the sheet behind, and left out.
  function fresh(x) {
    return new Promise(finish => {
      let kept = false;
      const ask = sheet(`<h2>${h('add_item')}</h2><form data-do="keep" data-tip="up_keep">${line('name', t('item_name'), `required maxlength="40" ${ENGLISH_INPUT}`, x.label)}${line('max', t('item_max'), 'inputmode="decimal" maxlength="6" dir="ltr"', x.max ?? '')}<button class="primary wide">${h('done')}</button></form>`, {
        keep: form => {
          const label = form.elements.name.value.replace(/\s+/g, ' ').trim(), given = form.elements.max.value.trim(), max = given ? toNumber(given) : null, same = y => y.toLowerCase() === label.toLowerCase();
          if (c.items.some(i => same(i.name)) || columns.some(y => y !== x && y.to === 'new' && same(y.label))) return oops({ code: 'item_exists' }, form);
          if (max !== null && !(max > 0 && max <= 1000)) return oops({ code: 'bad_max' }, form);
          Object.assign(x, { to: 'new', label, max }); kept = true; ask.close();
        },
      }, { onClose: () => finish(kept) });
      ask.$(`textarea[name=${x.label ? 'max' : 'name'}]`).focus();
    });
  }
}
