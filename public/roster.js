// Finds out what a table of a file means (see tables.js): which column has the IDs, which the names, and which the marks of what.
// Nobody is asked to lay out a file in a certain way. Whatever is found is shown to whoever picked the file, and nothing is saved before they say so.
import { digits, plain, toNumber, parseStudents, ENGLISH } from './core.js';
import { columnName, round } from './workbook.js';

const tidy = v => digits(plain(v)).replace(/\s+/g, ' ').trim();
const asId = v => { const id = /^[\d ]+$/.test(v) ? v.replace(/ /g, '') : v; return /^(?=(?:.*\d){3})[A-Za-z0-9-]{3,20}$/.test(id) ? id : ''; };
const most = list => { const n = new Map(); for (const x of list) n.set(x, (n.get(x) || 0) + 1); return [...n].reduce((a, b) => b[1] > a[1] ? b : a, [undefined, 0]); };
const part = (list, f) => list.length ? list.filter(f).length / list.length : 0;
// 1, 2, 3 and so on: the numbers of the lines, and nothing about anybody.
const counting = list => list.length > 2 && part(list.slice(1).map((n, i) => n - list[i]), d => d === 1) > .9;

/* ---------- what people write over a column ---------- */
const SAYS = {
  id: /\bid\b|\bcode\b|(?:student|university|academic|registration)\W*(?:no|num|#)|كود|(?:^|\s)(?:ال)?رقم/i,
  otherNumber: /phone|mobile|\btel|national|passport|seat|course|section|هاتف|موبايل|تليفون|محمول|قوم[ىي]|جلوس|الماد[ةه]/i,
  name: /name|student$|اسم|(?:^|\s)ال(?:طالب|طلب[ةه])/i,
  otherWords: /course|subject|doctor|instructor|staff|assistant|advis|e-?mail|address|department|faculty|college|major|program|section|group|level|year|status|gender|nationality|city|note|remark|الماد[ةه]|دكتور|معيد|مرشد|إيميل|ايميل|بريد|عنوان|قسم|كلي[ةه]|تخصص|برنامج|شعب[ةه]|مجموع[ةه]|سكشن|فرق[ةه]|مستو[ىي]|حال[ةه]|النوع|جنسي[ةه]|ملاحظات/i,
  partOfName: /first|second|third|fourth|middle|last|family|father|surname|(?:^|\s)ال(?:[أا]ول|ثان[ىي]|ثالث|رابع|[أا]ب|جد|عائل[ةه]|لقب)/i,
  line: /^(?:#|م|ت|n|no\.?|s\.?\s?n\.?|serial|مسلسل|العدد)$/i,
  // Columns of marks, and columns that only look like them: sums, and who came.
  mark: /quiz|\bq\s?\d|mid|final|exam|test|assign|project|practical|\blab\b|oral|report|sheet|task|home\s?work|\bhw|class\s?work|year\s?work|present(?!\b)|كويز|ميد|فاينال|نهائ[ىي]|امتحان|[إا]ختبار|عمل[ىي]|شفو[ىي]|مشروع|بروجكت|تكليف|[أا]عمال|واجب|شيت|تقرير/i,
  notMark: /total|\bsum\b|overall|average|percent|%|\bgpa\b|\brank|^(?:week|wk?|lec\w*|sec\w*|day)\W*\d*$|attend|absen|present\b|bonus|minus|مجموع(?![ةه])|[إا]جمال[ىي]|الكل[ىي]|المعدل|النسب[ةه]|ترتيب|حضور|غياب|بونص|ماينص|^(?:[أا]سبوع|محاضر[ةه]|سكشن)\W*\d*$/i,
  markItself: /^(?:marks?|scores?|degrees?|grades?|points?|ال?درج[ةه]|ال?درجات)$/i,
};
const NTH = [['1', /(?:^|\s)(?:ال)?[أا]و?ل(?:[ىي])?(?:\s|$)|\bfirst\b|\b1st\b|\bone\b/i], ['2', /ثان[ىي]|\bsecond\b|\b2nd\b|\btwo\b/i], ['3', /ثالث|\bthird\b|\b3rd\b|\bthree\b/i], ['4', /رابع|\bfourth\b|\b4th\b|\bfour\b/i], ['5', /خامس|\bfifth\b|\b5th\b|\bfive\b/i]];
const nth = s => /\d+/.exec(s)?.[0] || NTH.find(([, words]) => words.test(s))?.[0] || '';
// The same thing under the one name that the site has for it: Mid, MID-TERM and ميدتيرم are all Midterm.
const KINDS = [['Quiz', /quiz|\bqz?\s*\d|\bq$|كويز|قصير/i, true], ['Midterm', /\bmid|\bmi-?t\b|ميد|نصف|منتصف/i], ['Final', /\bfinal|فاينال|نهائ[ىي]|[آا]خر الترم/i], ['Practical', /^practical(?:\s+exam)?$|عمل[ىي]/i], ['Oral', /^oral(?:\s+exam)?$|شفو[ىي]/i],
  ['Project', /^projects?$|مشروع|بروجكت/i], ['Assignment', /^(?:assign\w*|home\s?work|hw)\W*(?:no\.?\s*)?\d*$|تكليف|واجب|[أا]سايمنت/i, true], ['Class work', /^(?:class|year)\s?work$|[أا]عمال/i], ['Lab', /^lab\W*\d*$|معمل|(?:^|\s)لاب/i, true]];
export function itemName(title) {
  const found = KINDS.find(([, words]) => words.test(title)), plainQuiz = found?.[0] !== 'Quiz' || !/practical|lab|عمل[ىي]/i.test(title);
  if (found && plainQuiz) return found[2] && nth(title) ? `${found[0]} ${nth(title)}` : found[0];
  const name = title.replace(/^[^\p{L}\d(]+/u, '').slice(0, 40).trim();
  return ENGLISH.test(name) ? name[0].toUpperCase() + name.slice(1) : '';
}
const bare = name => name.toLowerCase().replace(/[^a-z\d]/g, '');
const itemFor = (items, name) => name && items.find(i => bare(i.name) === bare(name) || bare(itemName(i.name)) === bare(itemName(name)));
// What a title says the marks are out of: (20), /20, من 20, out of 20.
const OUT_OF = /\(\s*(?:\/|max\.?:?|out of|من)?\s*(\d+(?:\.\d+)?)\s*(?:marks?|pts?|درج\S*)?\s*\)|\/\s*(\d+(?:\.\d+)?)|(?:out of|من)\s*(\d+(?:\.\d+)?)(?:\s*درج\S*)?/i;
// A mark in a cell: 18, 18.5 or 18/20. Words such as "absent" are none.
function markIn(v) { const m = /^(\d+(?:[.,٫]\d+)?)(?:\s*(?:\/|\\|من|of|out of)\s*(\d+(?:[.,٫]\d+)?))?$/i.exec(v); return m ? [round(toNumber(m[1])), m[2] ? toNumber(m[2]) : null] : null; }

/* ---------- one table ---------- */
// known: the IDs that are on the course's list, which settle where the IDs are. items: what the course gives marks for.
// Returns { list, ids, foreign, nameless, lost, hidden, columns }: names in English with their IDs; every ID in the order of the file; the lines whose name is in another language,
// whose name is missing, and whose ID is missing; and the columns of numbers, each with its marks and, where that is clear, the item they are for.
export function understand(tab, { known = [], items = [] } = {}) {
  const rows = tab.rows.map(r => ({ n: r.n, cells: r.cells.map(tidy) })), columns = Array.from({ length: Math.max(0, ...rows.map(r => r.cells.length)) }, (_, c) => c), listed = new Set(known.map(id => id.toLowerCase()));
  const says = (row, c) => {
    const over = tab.merges.find(([r1, c1, r2, c2]) => row.n >= r1 && row.n <= r2 && c >= c1 && c <= c2);
    return [row.cells[c] || (over && rows.find(r => r.n === over[0])?.cells[over[1]]) || '', over ? over[3] - over[1] + 1 : 1];
  };
  // What is written above a line of a column, the nearest first. A cell that lies over several columns speaks for each of them.
  const above = (i, c) => { const out = []; for (let k = i - 1; k >= Math.max(0, i - 8); k--) { const [v, wide] = says(rows[k], c); if (v && v !== out.at(-1)?.[0]) out.push([v, wide, rows[k].cells.filter(Boolean).length < 2]); } return out; };
  // What stands over a column. It is no heading of it, but the title of the list, when it stands alone on its line, has a number in it or is a whole sentence: the department, or "Section 3".
  const headOf = (i, c) => { const [text = '', , alone] = above(i, c).find(([v]) => /\p{L}/u.test(v)) || []; return { text, title: !!alone || /\d/.test(text) || text.split(' ').length > 3 }; };

  /* the IDs */
  const ids = columns.map(c => {
    let list = rows.flatMap((r, i) => { const id = asId(r.cells[c] || ''); return id ? [{ i, id }] : []; });
    if (!list.length) return null;
    const numbers = list.filter(x => /^\d+$/.test(x.id)); if (numbers.length > .8 * list.length) list = numbers;   // the code of the course may stand above them
    const { text: title, title: loose } = headOf(list[0].i, c), hits = part(list, x => listed.has(x.id.toLowerCase())), [length, same] = most(list.map(x => x.id.length));
    const others = [/^(?:2?0)?1[0125]\d{8}$/, /^[23]\d{13}$/].some(kind => part(list, x => kind.test(x.id)) > .8);   // phone numbers, and the national ones
    if (!hits && (others || (SAYS.otherNumber.test(title) && !SAYS.id.test(title) && !loose) || (Number(list[0].id) < 1000 && counting(list.map(x => Number(x.id)))))) return null;
    const own = new Set(list.map(x => x.id)).size / list.length;
    if (!hits && (own < .7 || (length < 5 && !SAYS.id.test(title)))) return null;
    return { c, list, score: 10 * hits + (SAYS.id.test(title) ? 3 : 0) + 2 * own + same / list.length + 2 * list.length / rows.length };
  }).filter(Boolean).sort((a, b) => b.score - a.score)[0];
  if (!ids) return lines(tab);
  const { list: people, c: idColumn } = ids, first = people[0].i, body = people.map(p => rows[p.i]), at = (r, c) => r.cells[c] || '';

  /* the names: English before Arabic, where there are both */
  const isWords = v => /\p{L}{2}/u.test(v) && !/@|\d{3}/.test(v);
  const wordy = columns.filter(c => c !== idColumn).map(c => {
    const all = body.map(r => at(r, c)).filter(Boolean), list = all.filter(isWords), { text: title, title: loose } = headOf(first, c);
    return { c, title, loose, list, full: list.length >= .5 * all.length && all.length >= .3 * body.length, words: list.reduce((n, v) => n + v.split(' ').length, 0) / (list.length || 1), own: new Set(list.map(v => v.toLowerCase())).size / (list.length || 1), latin: part(list, v => ENGLISH.test(v)) };
  }).filter(x => x.full && x.list.length);
  const best = wordy.filter(x => (x.loose || !SAYS.otherWords.test(x.title) || /student|طالب/i.test(x.title)) && (SAYS.name.test(x.title) || (x.words >= 1.8 && (x.own >= .6 || x.list.length < 6))))
    .map(x => ({ ...x, score: (x.latin >= .5 ? 4 : 0) + (SAYS.name.test(x.title) ? 2 : 0) + Math.min(x.words, 4) / 2 + x.own })).sort((a, b) => b.score - a.score)[0];
  const parts = wordy.filter(x => x.words < 1.8 && SAYS.partOfName.test(x.title)), named = !best || (best.words < 1.8 && parts.length > 1) ? parts.map(x => x.c) : [best.c];
  const nameOf = r => named.map(c => at(r, c)).join(' ').replace(/^\d+\s*[-.)]\s*/, '').replace(/[*•†]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);

  const list = new Map(), foreign = new Map(), nameless = new Set();
  for (const p of people) { const name = nameOf(rows[p.i]); if (!/\p{L}/u.test(name)) nameless.add(p.id); else if (ENGLISH.test(name)) list.set(p.id, name); else foreign.set(p.id, name); }
  for (const id of list.keys()) { foreign.delete(id); nameless.delete(id); }
  const withId = new Set(people.map(p => p.i)), lost = named.length ? rows.filter((r, i) => i > first && !withId.has(i) && isWords(nameOf(r)) && nameOf(r).includes(' ') && !SAYS.notMark.test(nameOf(r))).length : 0;

  /* the marks */
  const marks = columns.filter(c => c !== idColumn && !named.includes(c)).flatMap(c => {
    const all = people.map(p => [p.id, at(rows[p.i], c)]).filter(x => x[1]), read = all.map(([id, v]) => [id, markIn(v)]).filter(x => x[1]), values = read.map(x => x[1][0]);
    const over = above(first, c), head = over.findIndex(([v]) => /\p{L}/u.test(v)), numbers = over.slice(0, Math.max(0, head)).map(x => Number(x[0]));
    let [title = '', wide = 1] = over[head] || [];
    if (!values.length || values.length < .5 * all.length || Math.max(...values) > 1000 || SAYS.line.test(title) || (!title && values[0] === 1 && counting(values))) return [];
    // "Mark" says nothing: what stands over it does. A number under a title is which of them it is, where the title lies over several, and otherwise what the marks are out of.
    if (SAYS.markItself.test(title)) { const over2 = over.slice(head + 1).find(([v]) => /\p{L}/u.test(v) && !SAYS.name.test(v)); if (over2) title = over2[0]; }
    // It is what they are out of when nearly all of them are within it: one that is not is a slip, and is said later.
    const fits = n => n > 0 && n <= 1000 && part(values, v => v <= n) >= .8 ? n : null, which = numbers.find(n => wide > 1 && n < 20), said = OUT_OF.exec(title), inTitle = said && fits(Number(said[1] ?? said[2] ?? said[3]));
    const max = inTitle ?? fits(numbers.find(n => n !== which) ?? NaN) ?? fits(most(read.map(x => x[1][1]).filter(Boolean))[0] ?? NaN);
    const clean = (inTitle ? title.replace(said[0], ' ') : title).replace(/(?:^|\s)(?:marks?|scores?|degrees?|ال?درج[ةه]|ال?درجات)(?=\s|$)/gi, w => title.trim() === w.trim() ? w : ' ').replace(/\s+/g, ' ').trim(), name = itemName(which ? `${clean} ${which}` : clean), item = itemFor(items, name);
    // An item of the course under its own name is that item, even where such a word is over a sum or over who came anywhere else.
    const own = item && bare(item.name) === bare(clean) && (!item.max || item.max === inTitle);
    return [{ c, title: title || columnName(c + 1), name, max, item: item?.id || '', pick: own || (!SAYS.notMark.test(clean) && (!!item || SAYS.mark.test(clean))), marks: read.map(([id, [v]]) => [id, v]), odd: all.length - read.length, empty: people.filter(p => !at(rows[p.i], c)).map(p => p.id) }];
  });
  return { list: [...list].map(([id, name]) => ({ id, name })), ids: [...new Set(people.map(p => p.id))], foreign: [...foreign.values()], nameless: nameless.size, lost, hidden: tab.hidden, columns: marks };
}
// A table without a column of IDs may still have an ID and a name on each line, as a list that was typed in Word has.
function lines(tab) {
  const { list: all, foreign } = parseStudents(tab.rows.map(r => r.cells.filter(Boolean).join('\t')).join('\n')), numbers = all.filter(p => /^\d+$/.test(p.id));
  const list = numbers.length > .8 * all.length || (numbers.length > 1 && numbers.length === all.length - 1 && numbers[0] !== all[0]) ? numbers : all;   // the code of the course may stand above them
  return { list, ids: list.map(p => p.id), foreign, nameless: 0, lost: 0, hidden: tab.hidden, columns: [] };
}

/* ---------- a whole file ---------- */
// What is said about the same people in several tables, as one. The later one is right where two differ.
export function together(found) {
  const list = new Map(), columns = new Map(), add = key => found.reduce((n, f) => n + f[key], 0);
  for (const f of found) for (const p of f.list) list.set(p.id, p.name);
  found.forEach((f, k) => f.columns.forEach(x => {
    const key = x.name ? bare(x.name) : `${k} ${x.c}`, old = columns.get(key);
    columns.set(key, old && old.k !== k ? { ...old, k, max: old.max ?? x.max, pick: old.pick || x.pick, marks: [...new Map([...old.marks, ...x.marks])], empty: [...old.empty, ...x.empty], odd: old.odd + x.odd } : old ? old : { ...x, k });
  }));
  return { list: [...list].map(([id, name]) => ({ id, name })), ids: [...new Set(found.flatMap(f => f.ids))], foreign: found.flatMap(f => f.foreign), nameless: add('nameless'), lost: add('lost'), hidden: add('hidden'), columns: [...columns.values()] };
}
// The IDs of a file beside the ones on the course's list. An Excel file may have lost the zeros in front of a number.
export function matcher(known) {
  const whole = new Map(known.map(id => [id.toLowerCase(), id])), cut = id => id.toLowerCase().replace(/^0+(?=\d)/, ''), short = new Map();
  for (const id of known) short.set(cut(id), short.has(cut(id)) ? '' : id);
  return id => whole.get(id.toLowerCase()) || short.get(cut(id)) || '';
}
