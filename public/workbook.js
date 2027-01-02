// The course workbook, laid out like the department's own attendance sheet, in English. xlsx.js writes it as a file.
const UNIVERSITY = ['Egyptian Russian University', 'الجامعة المصرية الروسية']; // as the department's sheet heads it

// How each kind of cell looks, and the colours of the lines.
export const STYLES = {
  title: { bold: true, size: 18, align: 'center' },
  university: { bold: true, size: 12, align: 'center' },
  label: { bold: true },
  value: {},
  group: { bold: true, size: 11, align: 'center' },
  subgroup: { align: 'center' },
  total: { bold: true, align: 'center', stack: true },
  head: { bold: true, size: 9, align: 'center', wrap: true, fill: 'D9D9D9' },
  code: { align: 'center' },
  name: { align: 'center', wrap: true },
  cell: { align: 'center' },
  sum: { bold: true, align: 'center' },
  logHead: { bold: true, align: 'center', fill: 'D9D9D9' },
  time: { align: 'center' },
  log: { align: 'center', wrap: true },
};
export const BORDERS = { light: 'BFBFBF', dark: '000000', rule: '8EA9DB' }; // 'rule' is a line under the cells only

export const columnName = n => (n > 26 ? columnName(Math.floor((n - 1) / 26)) : '') + String.fromCharCode(65 + (n - 1) % 26);

// Every list and sheet goes by university ID, smallest first.
export const byId = (a, b) => a.id.localeCompare(b.id, 'en', { numeric: true });

// Where a grade item goes, by its name. Anything unrecognised is class work, so nothing is left out.
export function itemGroup(name) {
  if (/\bmid|\bmi-?t\b/i.test(name)) return 'mid';
  if (/\bfinal/i.test(name)) return 'final';
  if (/\bproject/i.test(name)) return 'project';
  return /\bquiz/i.test(name) && !/\b(lab|practical)/i.test(name) ? 'quiz' : 'work';
}

export const round = n => Math.round(n * 100) / 100; // halves and quarters of a mark add up exactly
export const totals = weeks => Object.values(weeks || {}).reduce((t, w) => ({ attended: t.attended + (w.present ? 1 : 0), bonus: t.bonus + w.bonus, minus: t.minus + w.minus }), { attended: 0, bonus: 0, minus: 0 });
// What the minuses of a student were taken from. One given without a place comes off the bonus.
export function taken(weeks) {
  const off = { bonus: 0, attendance: 0, items: {} };
  for (const w of Object.values(weeks || {})) for (const [from, n] of Object.entries(w.from || { bonus: w.minus })) {
    if (from === 'bonus' || from === 'attendance') off[from] += n;
    else off.items[from] = (off.items[from] || 0) + n;
  }
  return off;
}
// A mark, or the weeks attended, with its minuses off it. Neither goes below zero.
export const less = (mark, minus) => Math.max(0, round(mark - minus));
// All that a course holds about one student.
export const recordOf = (course, id) => ({ weeks: course.att[id] || {}, scores: Object.fromEntries(course.items.filter(i => course.scores[i.id]?.[id] !== undefined).map(i => [i.id, course.scores[i.id][id]])), gifts: course.gifts?.[id] || {} });
// How many lectures someone came to. They are counted apart, and are no part of the total below.
export const lecturesOf = p => Object.keys(p.lectures || {}).length;
// Some count every quiz, some only the best of them, and some the best two or three. `best`, kept with the course, is { n: how many count, items: among which }; without it all of them do.
// Gives the items of a student that are not counted: of two equal marks the earlier one is.
export function uncounted(best, mark) {
  const given = (best?.n ? best.items : []).map(id => [id, mark(id)]).filter(x => x[1] !== null).sort((a, b) => b[1] - a[1]);
  return new Set(given.slice(best?.n || 0).map(x => x[0]));
}
// One student as the sheet counts them: every mark with the bonus put on it and the minuses off it, the bonus that is still on nothing, and all of it together.
export function standing({ weeks, scores = {}, gifts = {} }, best) {
  const all = totals(weeks), off = taken(weeks), attended = less(all.attended, off.attendance);
  const left = round(all.bonus - off.bonus - Object.values(gifts).reduce((t, n) => t + n, 0));
  const mark = id => scores[id] === undefined ? null : less(scores[id] + (gifts[id] || 0), off.items[id] || 0);
  const out = uncounted(best, mark), quizzes = best?.n ? round(best.items.reduce((t, id) => t + (out.has(id) ? 0 : mark(id) ?? 0), 0)) : null;
  return { out, quizzes, attended, bonus: all.bonus, minus: all.minus, off, left, mark, total: round(Object.keys(scores).reduce((t, id) => t + (out.has(id) ? 0 : mark(id)), 0) + attended + left) };
}

export const titled = name => /^(eng|dr|prof|mr|mrs|ms|miss)\b\.?/i.test(name) ? name : `Eng. ${name}`;
// The log keeps moments; the sheet shows them as Cairo dates and times.
const cairo = new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function moment(at) {
  const p = Object.fromEntries(cairo.formatToParts(new Date(at)).map(x => [x.type, x.value]));
  return (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Date.UTC(1899, 11, 30)) / 864e5;
}

// A grid being filled: cells are {v, s} or {v, f, s}; rows and columns count from 1.
function grid(name, cols) {
  const tab = { name, cols, rows: [], heights: {}, merges: [], boxes: [], formats: [], freeze: [0, 0] };
  tab.put = (r, c, v, s, extra) => {
    while (tab.rows.length < r) tab.rows.push([]);
    const row = tab.rows[r - 1];
    while (row.length < c) row.push(null);
    row[c - 1] = { v: v ?? '', s, ...extra };
  };
  tab.span = (r1, c1, r2, c2, v, s) => {
    tab.put(r1, c1, v, s);
    for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) if (r !== r1 || c !== c1) tab.put(r, c, '', s);
    if (r2 > r1 || c2 > c1) tab.merges.push([r1, c1, r2, c2]);
  };
  return tab;
}

// Where the sheet's parts begin: the course card, the group headings, the column headings and the first student.
const CARD = 5, GROUPS = 9, HEADS = 11, FIRST = 13;
function marksSheet(course, { staff, weeks }) {
  // Where only the best quizzes count, the ones that it is chosen from stand together, whatever they are called.
  const { best } = course, groupOf = i => { const own = itemGroup(i.name); return !best?.n ? own : best.items.includes(i.id) ? 'quiz' : own === 'quiz' ? 'work' : own; };
  const of = group => course.items.filter(i => groupOf(i) === group);
  // Wide enough for the longest word of the name, so headings never break inside a word.
  const itemColumn = i => ({ key: 'item', item: i, title: i.max ? `${i.name} (${i.max})` : i.name, width: Math.max(9, ...i.name.split(' ').map(w => w.length + 3)) });
  const quizzes = of('quiz').map(i => ({ ...itemColumn(i), width: 8 }));
  const attendance = weeks.map(week => ({ key: 'week', week, title: `Week ${week}`, width: 5.7 }));
  // Only the items the assistant added get a column, so a course without quizzes has no quiz columns at all.
  // Attendance and bonus always come first, right after the weeks.
  const classWork = [{ key: 'attended', title: 'Attendance', width: 11.5 }, { key: 'bonus', title: 'Bonus', width: 8 }, ...quizzes, ...(quizzes.length ? [{ key: 'quizTotal', title: best?.n ? `Total Quiz (best ${best.n})` : 'Total Quiz', width: best?.n ? 9.5 : 8 }] : []),
    ...of('work').map(itemColumn), ...of('project').map(itemColumn)];
  const mids = of('mid').map(itemColumn), finals = of('final').map(itemColumn);
  const columns = [{ key: 'margin', width: 2 }, { key: 'code', title: 'Code', width: 10 }, { key: 'name', title: 'Student Name', width: 26 },
    ...attendance, ...classWork, ...mids, ...finals, { key: 'total', title: 'Total', width: 7 }];

  const tab = grid('Sheet1', columns.map(c => c.width));
  const last = columns.length, weekFirst = 4, workFirst = weekFirst + weeks.length, workLast = workFirst + classWork.length - 1;
  const midFirst = workLast + 1, midLast = workLast + mids.length;

  // The heading: what the sheet is on the left, whose it is on the right, a rule under both.
  const split = weekFirst + 7;
  tab.span(1, weekFirst, 3, split, 'Student Course Attendance', 'title');
  [...UNIVERSITY, course.faculty].forEach((line, i) => tab.span(i + 1, split + 1, i + 1, last, line, 'university'));
  tab.boxes.push([3, 2, 3, last, 'rule']); // under the third line: row 5 has lines of its own
  tab.heights = { 1: 26, 2: 20, 3: 20, 4: 8, 8: 8 };

  // The course card: two pairs of label and value on a line, then its assistants on a line of their own.
  const valueEnd = weekFirst + 6, label = valueEnd + 1, labelEnd = label + 2, value = labelEnd + 1;
  [['College', course.faculty, 'Department', course.department], ['Course Code', course.courseCode, 'Course Name', course.name]].forEach(([a, va, b, vb], i) => {
    const r = CARD + i;
    tab.span(r, 2, r, 3, a, 'label'); tab.span(r, weekFirst, r, valueEnd, va, 'value');
    tab.span(r, label, r, labelEnd, b, 'label'); tab.span(r, value, r, last, vb, 'value');
  });
  tab.span(CARD + 2, 2, CARD + 2, 3, 'Staff Member', 'label'); tab.span(CARD + 2, weekFirst, CARD + 2, last, staff.map(titled).join(', '), 'value');
  tab.boxes.push([CARD, 2, CARD + 2, last, 'light']);

  // Group headings on two rows, then one heading per column, two rows high.
  const under = GROUPS + 1;
  tab.span(GROUPS, 2, under, 3, '', 'group');
  tab.span(GROUPS, weekFirst, GROUPS, last, 'Class Work', 'group');
  tab.span(under, weekFirst, under, workFirst - 1, 'Attendance', 'subgroup');
  tab.span(under, workFirst, under, workLast, 'Class Work', 'subgroup');
  if (mids.length) tab.span(under, midFirst, under, midLast, 'Mi-T', 'group');
  finals.forEach((_, i) => tab.span(under, midLast + 1 + i, under, midLast + 1 + i, 'Final', 'group'));
  tab.span(under, last, HEADS + 1, last, 'Total', 'total');
  columns.forEach((col, i) => {
    const c = i + 1;
    if (c < 2 || c === last) return;
    tab.span(HEADS, c, HEADS + 1, c, col.title, 'head');
  });
  tab.heights[HEADS] = 24; tab.heights[HEADS + 1] = 24;

  // One line per student. Totals are formulas, so they follow anything typed into the file later.
  course.students.forEach((p, n) => {
    const r = FIRST + n, own = course.att[p.id] || {};
    tab.heights[r] = 30;
    const now = standing(recordOf(course, p.id), best), { off, attended, left, total } = now, score = item => now.mark(item.id) ?? undefined;
    const sum = list => round(list.reduce((t, x) => t + (typeof x === 'number' ? x : 0), 0));
    const quizScores = quizzes.map(q => score(q.item)).filter(v => v !== undefined);
    const at = c => columnName(c) + r;
    const summed = [];
    columns.forEach((col, i) => {
      const c = i + 1;
      if (col.key === 'margin') return;
      if (col.key === 'code') return tab.put(r, c, p.id, 'code');
      if (col.key === 'name') return tab.put(r, c, p.name, 'name');
      if (col.key === 'week') return tab.put(r, c, own[col.week]?.present ? 1 : '', 'cell');
      if (col.key === 'quizTotal') {
        summed.push(at(c));
        const range = `${at(c - quizzes.length)}:${at(c - 1)}`;
        return tab.put(r, c, quizScores.length ? now.quizzes ?? sum(quizScores) : '', 'sum', { f: `IF(COUNT(${range})=0,"",${!best?.n ? `SUM(${range})` : best.n === 1 ? `MAX(${range})` : `IF(COUNT(${range})<=${best.n},SUM(${range}),SUMPRODUCT(LARGE(${range},{${Array.from({ length: best.n }, (_, k) => k + 1)}})))`})` });
      }
      if (col.key === 'attended') { summed.push(at(c)); return tab.put(r, c, attended, 'sum', { f: (all => off.attendance ? `MAX(0,${all}-${off.attendance})` : all)(`SUM(${at(weekFirst)}:${at(workFirst - 1)})`) }); }
      if (col.key === 'bonus') { summed.push(at(c)); return tab.put(r, c, now.bonus || off.bonus ? left : '', 'cell'); } // what was put on a mark is in that mark
      if (col.key === 'item') {
        if (groupOf(col.item) !== 'quiz') summed.push(at(c)); // quizzes count once, through their total
        return tab.put(r, c, score(col.item) ?? '', 'cell');
      }
      if (col.key === 'total') return tab.put(r, c, total, 'sum', { f: `SUM(${summed.join(',')})` });
    });
  });
  const bottom = FIRST + course.students.length - 1;
  tab.boxes.push([GROUPS, 2, Math.max(HEADS + 1, bottom), last, 'dark']);
  if (course.students.length) tab.formats.push([FIRST, 2, bottom, 2, '@']); // IDs stay as typed
  tab.freeze = [HEADS + 1, 3];
  tab.repeat = { rows: [HEADS, HEADS + 1], cols: [2, 3] };
  return tab;
}

// Who came to the lectures, in a sheet of its own: the one that the assistants fill stays as the department knows it.
function lecturesSheet(course, weeks) {
  const tab = grid('Lectures', [11, 30, ...weeks.map(() => 6.5), 9]), last = weeks.length + 3, head = 4, first = head + 1;
  tab.span(1, 1, 1, last, 'Lecture Attendance', 'title');
  tab.span(2, 1, 2, last, [course.courseCode, course.name].filter(Boolean).join(' - '), 'university');
  ['Code', 'Student Name', ...weeks.map(week => `Week ${week}`), 'Total'].forEach((title, i) => tab.put(head, i + 1, title, 'head'));
  tab.heights = { 1: 26, 2: 20, 3: 8, [head]: 30 };
  course.students.forEach((p, n) => {
    const r = first + n, own = course.lec[p.id] || {};
    tab.heights[r] = 24;
    tab.put(r, 1, p.id, 'code'); tab.put(r, 2, p.name, 'name');
    weeks.forEach((week, i) => tab.put(r, i + 3, own[week] ? 1 : '', 'cell'));
    tab.put(r, last, weeks.filter(week => own[week]).length, 'sum', { f: `SUM(${columnName(3)}${r}:${columnName(last - 1)}${r})` });
  });
  const bottom = Math.max(head, first + course.students.length - 1);
  tab.boxes.push([head, 1, bottom, last, 'dark']);
  if (course.students.length) tab.formats.push([first, 1, bottom, 1, '@']);
  tab.freeze = [head, 2];
  tab.repeat = { rows: [head, head], cols: [1, 2] };
  return tab;
}

// A file for marks alone: everyone on the list by their ID, and a column for each item with the marks that are in. It is filled in and brought back, so no ID is typed by hand.
export function marksBook({ items, students }) {
  const list = items.length ? items.map(i => [i.max ? `${i.name} (${i.max})` : i.name, i.id]) : ['Quiz 1', 'Quiz 2', 'Midterm'].map(name => [name]), last = list.length + 2;
  const tab = grid('Grades', [14, 36, ...list.map(([title]) => Math.max(13, title.length + 4))]);
  ['ID', 'Name', ...list.map(x => x[0])].forEach((title, i) => tab.put(1, i + 1, title, 'logHead'));
  tab.heights = { 1: 28 };
  [...students].sort(byId).forEach((p, n) => {
    tab.put(n + 2, 1, p.id, 'code'); tab.put(n + 2, 2, p.name, 'value');
    list.forEach(([, item], i) => tab.put(n + 2, i + 3, p.scores?.[item] ?? '', 'cell'));
  });
  tab.boxes.push([1, 1, students.length + 1, last, 'light']);
  if (students.length) tab.formats.push([2, 1, students.length + 1, 1, '@']);
  tab.freeze = [1, 2];
  return [tab];
}

// The two histories the department keeps beside the marks.
function logSheet(name, headings, widths, rows) {
  const tab = grid(name, widths);
  headings.forEach((h, i) => tab.put(1, i + 1, h, 'logHead'));
  rows.forEach(([at, ...rest], n) => {
    tab.put(n + 2, 1, moment(at), 'time');
    rest.forEach((v, i) => tab.put(n + 2, i + 2, v, i === 0 ? 'code' : 'log'));
  });
  tab.boxes.push([1, 1, rows.length + 1, headings.length, 'light']);
  if (rows.length) tab.formats.push([2, 1, rows.length + 1, 1, 'yyyy-mm-dd hh:mm'], [2, 2, rows.length + 1, 2, '@']);
  tab.freeze = [1, 0];
  return tab;
}

// course: the stored course; staff: the names of whoever teaches it; weeks: the weeks that hold attendance. The sections with the marks are one file, and the lectures, which only a doctor is given, are another: `of` says which.
export function gradeBook(stored, { staff, weeks, of = 'sections' }) {
  const course = { ...stored, students: [...stored.students].sort(byId), faculty: stored.faculty || '', department: stored.department || '', courseCode: stored.courseCode || '' };
  const names = new Map(course.students.map(p => [p.id, p.name]));
  const log = course.log || { grades: [], attendance: [] };
  const grades = log.grades.map(([at, id, item, before, after, action]) => [at, id, names.get(id) || '', item, before ?? '', after ?? '', action || (before === null ? 'Added' : after === null ? 'Removed' : 'Updated')]);
  const lectures = of === 'lectures', ours = log.attendance.filter(line => String(line[5]).startsWith('Lecture') === lectures);
  const attendance = ours.map(([at, id, week, added, balance, action]) => [at, id, names.get(id) || '', week, added, balance, action]);
  return [
    lectures ? lecturesSheet(course, weeks) : marksSheet(course, { staff, weeks }),
    ...(lectures ? [] : [logSheet('GradeLog', ['Time', 'Student ID', 'Name', 'Component', 'Previous', 'New score', 'Action'], [17, 12, 34, 20, 10, 11, 18], grades)]),
    logSheet('AttendanceLog', ['Time', 'Student ID', 'Name', 'Week', 'Bonus added', 'Bonus balance', 'Action'], [17, 12, 34, 8, 13, 14, 26], attendance),
  ].map(({ put, span, ...tab }) => tab);
}
