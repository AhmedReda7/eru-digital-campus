// What the site knows, and where it is kept.
// Every copy of the site holds all of it in memory and never changes it in place. Before it answers anyone it asks what has changed since it last looked:
// one small question, shared by everyone who is waiting. A change is decided on that state, and is taken only if nothing else has changed in between;
// otherwise the copy looks again and decides again. So nobody ever acts on something old, and a busy site asks the database for next to nothing.
// It is kept in small parts (db/schema.sql), so a mark that is entered writes the line of that one student and nothing more.
// The marks of a course are read only when somebody opens the course.
import { createDraft, finishDraft } from 'immer';
import { brotliCompressSync, brotliDecompressSync, constants } from 'node:zlib';
import { readFile, writeFile, rename, mkdir, rm } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join, dirname } from 'node:path';
import { emptyState, inOrder } from './public/core.js';

const QUARTER = 15 * 60_000;   // how long a count of tries stands, here and in db/schema.sql
const json = x => JSON.parse(JSON.stringify(x));
const noLines = () => ({ grades: [], attendance: [] });

/* ---------- the state, in parts ---------- */
const light = ({ att, lec, scores, gifts, log, ...course }) => course;   // a course without what its students have in it
const META = ['v', 'secret', 'seq', 'vapid', 'alarm', 'admin', 'claim', 'tidied', 'gate'];

// What a copy that wakes up is given: everything as it was packed at some moment, and the parts that changed after it.
const MANY = 250;   // when this many did, it packs them all again for the next one
const pack = rows => brotliCompressSync(JSON.stringify(rows), { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } });
function unpack(rows) {
  const packed = rows.find(r => r.kind === 'shot'), rest = rows.filter(r => !['head', 'shot', 'login', 'limit', 'marks'].includes(r.kind)), all = new Map();
  for (const [kind, id, doc] of packed ? JSON.parse(brotliDecompressSync(packed.bytes)) : []) all.set(`${kind}|${id}`, [kind, id, doc]);
  for (const { kind, id, doc } of rest) if (doc === null) all.delete(`${kind}|${id}`); else all.set(`${kind}|${id}`, [kind, id, doc]);
  return { parts: [...all.values()], late: rest.length };
}
// The state out of its parts, all of them at once.
function build(parts) {
  const s = { ...emptyState(''), secret: undefined };
  for (const [kind, id, doc] of parts) {
    if (kind === 'meta') s[id] = doc;
    else if (kind === 'user') s.users.push(doc);
    else if (kind === 'course') s.courses.push(doc);
    else if (kind === 'bin') s.bin.push(doc);
    else if (kind === 'reset') s.resets[id] = doc;
    else if (kind === 'sent') s.sent[id] = doc;
  }
  s.users.sort(inOrder); s.courses.sort(inOrder); s.bin.sort((a, b) => a.at - b.at);
  return s;
}
const put = (o, key, value) => { const { [key]: _, ...rest } = o; return value === undefined || value === null ? rest : { ...rest, [key]: value }; };
function swap(list, is, item, order) {
  const at = list.findIndex(is);
  if (!item) return at < 0 ? list : list.toSpliced(at, 1);
  return at < 0 ? [...list, item].sort(order) : list.with(at, item);
}
// The state with one part changed: a new object that shares everything else with the old one.
function change(s, { kind, id, doc }) {
  if (kind === 'meta') return { ...s, [id]: doc ?? undefined };
  if (kind === 'user') return { ...s, users: swap(s.users, u => u.id === id, doc, inOrder) };
  if (kind === 'course') { const old = s.courses.find(c => c.id === id); return { ...s, courses: swap(s.courses, c => c === old, doc && { ...doc, ...(old?.att ? { att: old.att, lec: old.lec, scores: old.scores, gifts: old.gifts, log: old.log } : {}) }, inOrder) }; }
  if (kind === 'bin') return { ...s, bin: swap(s.bin, x => x.course.id === id, doc, (a, b) => a.at - b.at) };
  if (kind === 'reset') return { ...s, resets: put(s.resets, id, doc) };
  if (kind === 'sent') return { ...s, sent: put(s.sent, id, doc) };
  return s;
}
// What many students have in one course, changed at once: a file may bring the marks of all of them, and each list is copied once for all.
function changeMarks(s, course, rows) {
  const c = s.courses.find(x => x.id === course);
  if (!c?.att) return s;   // nobody has opened it here
  const [att, lec, gifts] = [c.att, c.lec, c.gifts].map(x => ({ ...x })), scores = Object.fromEntries(Object.entries(c.scores).map(([item, of]) => [item, { ...of }]));
  const set = (o, key, value) => { if (value === undefined || value === null) delete o[key]; else o[key] = value; };
  for (const { id, doc } of rows) {
    const student = id.slice(course.length + 1);
    set(att, student, doc?.a); set(lec, student, doc?.l); set(gifts, student, doc?.g);
    for (const item of new Set([...Object.keys(scores), ...Object.keys(doc?.s || {})])) set(scores[item] ||= {}, student, doc?.s?.[item]);
  }
  return { ...s, courses: swap(s.courses, x => x === c, { ...c, att, lec, gifts, scores }) };
}
// The state after everything that was written. Marks go in last, course by course; nothing else is changed by them.
function changeAll(s, rows) {
  const marks = new Map();
  for (const r of rows) if (r.kind === 'marks') { const course = r.id.split('|')[0]; if (!marks.has(course)) marks.set(course, []); marks.get(course).push(r); }
  return [...marks].reduce((t, [course, list]) => changeMarks(t, course, list), rows.reduce(change, s));
}
// A course with the marks of its students, as they were all read at once.
function open(s, id, rows) {
  const c = s.courses.find(x => x.id === id);
  if (!c) return s;
  const att = {}, lec = {}, scores = {}, gifts = {};
  for (const row of rows) {
    const student = row.id.split('|')[1], { a, l, s: marks, g } = row.doc;
    if (a) att[student] = a;
    if (l) lec[student] = l;
    if (g) gifts[student] = g;
    for (const [item, v] of Object.entries(marks || {})) (scores[item] ||= {})[student] = v;
  }
  return { ...s, courses: swap(s.courses, x => x === c, { ...c, att, lec, scores, gifts, log: noLines() }) };
}

/* ---------- what a change comes to ---------- */
const some = o => o && Object.keys(o).length ? o : undefined;
// What one student has in a course, or nothing.
const marksOf = (c, id) => some(json({ a: some(c.att?.[id]), l: some(c.lec?.[id]), g: some(c.gifts?.[id]), s: some(Object.fromEntries(Object.entries(c.scores || {}).filter(([, of]) => of[id] !== undefined).map(([item, of]) => [item, of[id]]))) }));
const changed = (a, b, keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})])) => [...keys].filter(k => a?.[k] !== b?.[k]);
// Pairs of what was and what is now, for whatever is not the same object any more.
function pairs(before, after, idOf = x => x.id) {
  if (before === after) return [];
  const old = new Map(before.map(x => [idOf(x), x])), out = [];
  for (const x of after) { const id = idOf(x), was = old.get(id); old.delete(id); if (was !== x) out.push([id, was, x]); }
  return [...out, ...[...old].map(([id, was]) => [id, was, undefined])];
}
// Compares a state with the one it was made from. They share whatever did not change, so this looks at little more than what did.
function difference(a, b) {
  const puts = [], more = { logins: [], out: [], gone: [], hits: [], clear: [], lines: [], wiped: [], dropped: [], audit: b.audit, unseen: [] };
  const write = (kind, id, doc) => puts.push([kind, id, doc === undefined ? null : json(doc)]);
  const seen = new Set(), unseen = new Set(), photo = (was, is) => { if (was) unseen.add(was); if (is) seen.add(is); };

  for (const key of META) if (a[key] !== b[key]) write('meta', key, b[key]);
  for (const [id, was, is] of pairs(a.users, b.users)) { write('user', id, is); photo(was?.photo, is?.photo); if (!is) more.gone.push(id); }
  for (const key of changed(a.resets, b.resets)) write('reset', key, b.resets[key]);
  for (const key of changed(a.sent, b.sent)) write('sent', key, b.sent[key]);
  for (const [id, was, is] of pairs(a.bin, b.bin, x => x.course.id)) { write('bin', id, is && { ...is, course: light(is.course) }); photo(was?.course.photo, is?.course.photo); }
  for (const [id, was, is] of pairs(a.courses, b.courses)) {
    photo(was?.photo, is?.photo);
    if (!is || !was || changed(light(was), light(is)).length) write('course', id, is && light(is));
    if (!is) { if (!b.bin.some(x => x.course.id === id)) more.dropped.push(id); continue; }
    if (!was || !is.att) continue;   // one that is new has no marks yet, and one that comes back finds its own where they were
    // Whose marks are not the same any more.
    const ids = new Set([...changed(was.att, is.att), ...changed(was.lec, is.lec), ...changed(was.gifts, is.gifts), ...(was.scores === is.scores ? [] : changed(was.scores, is.scores).flatMap(item => changed(was.scores[item], is.scores[item])))]);
    for (const student of ids) write('marks', `${id}|${student}`, marksOf(is, student));
    for (const kind of Object.keys(is.log)) for (const line of is.log[kind]) more.lines.push([id, String(line[1]), kind, line]);
    if (was.students !== is.students) { const on = new Set(is.students.map(p => p.id)); for (const p of was.students) if (!on.has(p.id)) more.wiped.push([id, p.id]); }
  }
  for (const x of a.bin) if (![b.bin, b.courses].some(list => list.some(y => (y.course || y).id === x.course.id))) more.dropped.push(x.course.id);

  for (const key of changed(a.logins, b.logins)) { const l = b.logins[key]; if (l) more.logins.push([key, l.user, l.round, l.until]); else more.out.push(key); }
  for (const key of changed(a.failures, b.failures)) if (b.failures[key]) more.hits.push([key, b.failures[key].last]); else more.clear.push(key);
  more.unseen = [...unseen].filter(id => !seen.has(id));
  return { puts, more: Object.fromEntries(Object.entries(more).filter(([, list]) => list.length)) };
}

/* ---------- the store ---------- */
// ask: what a request needs beside the state. sid: a session. keys: counters of tries. course: the one it opens.
// `db` answers look, commit, picture, history and daily, as in db/schema.sql, and shoot where waking up is dear. strict: for tests, nothing that was read can be written to.
export function storeOn(db, { strict = false } = {}) {
  let ver = -1, state = null, batch = null, talk = Promise.resolve(), writing = Promise.resolve();
  const settle = strict ? freeze : x => x;

  // One thing at a time is said to the database, so what comes back is always newer than what is known.
  const say = job => { const done = talk.then(job); talk = done.catch(() => {}); return done; };
  // Whoever comes before the question is out shares it. It is asked after they came, so the answer is never too old for them.
  function look(ask) {
    if (!batch) {
      const asks = [], mine = batch = { asks, done: say(async () => {
        batch = null;
        const list = key => [...new Set(asks.flatMap(a => a[key] ?? []))], shut = id => !state?.courses.find(c => c.id === id)?.att;
        const logins = {}, failures = {};
        for (;;) {
          const wanted = list('course').filter(shut), marks = new Map(wanted.map(id => [id, []]));
          const rows = await db.look(ver, list('sid'), list('keys'), wanted), head = rows.find(r => r.kind === 'head');
          for (const r of rows) {
            if (r.kind === 'login') logins[r.id] = r.doc;
            else if (r.kind === 'limit') failures[r.id] = r.doc;
            else if (r.kind === 'marks' && r.doc) marks.get(r.id.split('|')[0])?.push(r);
          }
          if (head.doc < ver) { ver = -1; state = null; continue; }   // the whole database was put back to an earlier day
          const all = head.id === 'all' ? unpack(rows) : null;
          let next = all ? build(all.parts) : changeAll(state, rows.filter(r => r.kind !== 'head'));
          for (const [id, of] of marks) next = open(next, id, of);
          ver = head.doc; state = settle(next);
          if (all?.late > MANY) await db.shoot?.(ver, pack(all.parts)).catch(e => console.error('shoot', e.message));
          if (!list('course').some(id => shut(id) && state.courses.some(c => c.id === id))) break;   // after days asleep everything is read again, and that closes the courses
        }
        return { ver, state, logins, failures };
      }) };
      mine.done.catch(() => {});
    }
    batch.asks.push(ask);
    return batch.done;
  }
  const view = ({ state: s, logins, failures }) => ({ ...s, logins, failures, audit: [] });

  return {
    // fn only looks.
    read: async (ask, fn) => fn(view(await look(ask))),
    // fn(s) works on a copy and says with `dirty` whether to keep it. after(s, out), on the finished state, may return top-level values to keep with it.
    // It may run again when somebody else was faster, so it does nothing but change `s`.
    tx(ask, fn, after) {
      const job = writing.then(async () => {
        for (let tries = 0; ; tries++) {
          const at = await look(ask), before = view(at), draft = createDraft(before), out = fn(draft);
          let next = finishDraft(draft);
          if (!out.dirty) next = before;
          const also = after?.(next, out);
          if (also) next = { ...next, ...also };
          if (next === before) return out;
          const { puts, more } = difference(before, next);
          const done = await say(async () => {
            if (ver !== at.ver) return -1;   // news came while this was being decided
            const now = await db.commit(at.ver, puts, more, out.picture ? [out.picture] : []);
            if (now >= 0) { state = settle(changeAll(state, puts.map(([kind, id, doc]) => ({ kind, id, doc })))); ver = now; }
            return now;
          });
          if (done >= 0) return out;
          if (tries > 50) throw new Error('busy');
        }
      });
      writing = job.catch(() => {});
      return job;
    },
    picture: id => db.picture(id),
    // Both histories of a course, for its Excel file.
    async history(course) { const log = noLines(); for (const { kind, line } of await db.history(course)) log[kind].push(line); return log; },
    daily: now => say(() => db.daily(now)),
  };
}
function freeze(x) { if (x && typeof x === 'object' && !Object.isFrozen(x)) { Object.freeze(x); Object.values(x).forEach(freeze); } return x; }

/* ---------- PostgreSQL ---------- */
// query(text, values) → { rows }. schema: where db/schema.sql was run.
export const pgStore = (query, { schema = 'campus', ...options } = {}) => storeOn({
  look: async (...given) => (await query(`select * from ${schema}.look($1, $2, $3, $4)`, given)).rows,
  shoot: async (ver, bytes) => { await query(`select ${schema}.shoot($1, $2)`, [ver, bytes]); },
  commit: async (ver, puts, more, pics) => Number((await query(`select ${schema}.commit($1, $2, $3, $4, $5) as ver`, [ver, JSON.stringify(puts), JSON.stringify(more), pics.map(p => p[0]), pics.map(p => p[1])])).rows[0].ver),
  picture: async id => { const bytes = (await query(`select ${schema}.picture($1) as bytes`, [id])).rows[0].bytes; return bytes && Buffer.from(bytes); },
  history: async course => (await query(`select kind, line from ${schema}.history($1)`, [course])).rows,
  daily: async now => { await query(`select ${schema}.daily($1)`, [now]); },
}, options);

/* ---------- one machine ---------- */
// The same in a file, for trying the site on a computer, or nowhere at all for the tests. Pictures lie beside it.
export function fileStore(file, options) {
  let kept = file && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { ver: 0, parts: { 'meta|v': emptyState('').v, 'meta|seq': 0, 'meta|secret': randomBytes(32).toString('hex') }, logins: {}, limits: {}, lines: [] };
  const held = new Map(), dir = file && join(dirname(file), 'pictures');
  const vers = new Map(Object.keys(kept.parts).map(k => [k, 0]));
  const row = key => { const at = key.indexOf('|'); return { kind: key.slice(0, at), id: key.slice(at + 1), doc: kept.parts[key] === undefined ? null : json(kept.parts[key]) }; };
  return storeOn({
    async look(seen, sids, keys, wanted) {
      const owners = sids.map(id => kept.logins[id]?.user).filter(Boolean), all = Object.keys(kept.parts).map(row);
      return [{ kind: 'head', id: seen < 0 ? 'all' : '', doc: kept.ver },
        ...(seen < 0 ? all.filter(r => r.kind !== 'marks') : [...vers].filter(([, v]) => v > seen).map(([key]) => row(key))),
        ...all.filter(r => r.kind === 'marks' && wanted.includes(r.id.split('|')[0])),
        ...sids.filter(id => kept.logins[id]).map(id => ({ kind: 'login', id, doc: { ...kept.logins[id] } })),
        ...Object.entries(kept.limits).filter(([key]) => keys.includes(key) || owners.includes(key.split('|')[0])).map(([id, doc]) => ({ kind: 'limit', id, doc: { ...doc } }))];
    },
    async commit(seen, puts, more, pics) {
      if (seen !== kept.ver) return -1;
      const next = structuredClone(kept), list = key => more[key] || [];
      if (puts.length) next.ver += 1;
      const set = (key, doc) => { if (doc === null) delete next.parts[key]; else next.parts[key] = json(doc); vers.set(key, next.ver); };
      for (const [kind, id, doc] of puts) set(`${kind}|${id}`, doc);
      for (const course of list('dropped')) for (const key of Object.keys(next.parts)) if (key.startsWith(`marks|${course}|`)) set(key, null);
      for (const [hash, user, round, until] of list('logins')) next.logins[hash] = { user, round, until };
      for (const hash of list('out')) delete next.logins[hash];
      for (const [hash, l] of Object.entries(next.logins)) if (list('gone').includes(l.user)) delete next.logins[hash];
      for (const [key, at] of list('hits')) { const old = next.limits[key]; next.limits[key] = old && at - old.at < QUARTER ? { n: old.n + 1, at: old.at } : { n: 1, at }; }
      for (const key of list('clear')) delete next.limits[key];
      next.lines = next.lines.filter(([course, student]) => !list('dropped').includes(course) && !list('wiped').some(w => w[0] === course && w[1] === student)).concat(json(list('lines')));
      for (const [id, bytes] of pics) if (dir) { await mkdir(dir, { recursive: true }); await writeFile(join(dir, id), bytes); } else held.set(id, bytes);
      for (const id of list('unseen')) if (dir) await rm(join(dir, id), { force: true }); else held.delete(id);
      if (file) { await mkdir(dirname(file), { recursive: true }); await writeFile(file + '.tmp', JSON.stringify(next)); await rename(file + '.tmp', file); }
      kept = next;
      return kept.ver;
    },
    picture: async id => dir ? readFile(join(dir, id)).catch(() => null) : held.get(id) || null,
    history: async course => kept.lines.filter(l => l[0] === course).map(([, , kind, line]) => ({ kind, line })),
    async daily(now) { for (const [hash, l] of Object.entries(kept.logins)) if (l.until < now) delete kept.logins[hash]; for (const [key, l] of Object.entries(kept.limits)) if (now - l.at > 4 * QUARTER) delete kept.limits[key]; },
  }, options);
}
