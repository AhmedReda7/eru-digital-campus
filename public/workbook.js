// The course workbook, laid out like the department's own attendance sheet. This one description
// becomes the .xlsx file, the shared Google sheet and the table shown on screen, all in English.
const UNIVERSITY = ['Egyptian Russian University', 'الجامعة المصرية الروسية']; // as the department's sheet heads it

// How each kind of cell looks, and the colours of the lines. The Google script and the .xlsx writer read the same list.
export const STYLES = {
  title: { bold: true, size: 18, align: 'center' },
  subtitle: { size: 12, align: 'center' },
  university: { bold: true, size: 12, align: 'center' },
  label: { bold: true },
  value: {},
  season: { bold: true },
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
export const less = (mark, minus) => Math.max(0, mark - minus);

const titled = name => /^(eng|dr|prof|mr|mrs|ms|miss)\b\.?/i.test(name) ? name : `Eng. ${name}`;
const two = n => String(n).padStart(2, '0');
// The log keeps moments; the sheet shows them as Cairo dates and times.
const cairo = new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function moment(at) {
  const p = Object.fromEntries(cairo.formatToParts(new Date(at)).map(x => [x.type, x.value]));
  const serial = (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Date.UTC(1899, 11, 30)) / 864e5;
  return { serial, text: `${p.year}-${two(p.month)}-${two(p.day)} ${two(p.hour)}:${two(p.minute)}` };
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

function marksSheet(course, { staff, weeks }) {
  const of = group => course.items.filter(i => itemGroup(i.name) === group);
  // Wide enough for the longest word of the name, so headings never break inside a word.
  const itemColumn = i => ({ key: 'item', item: i, title: i.max ? `${i.name} (${i.max})` : i.name, width: Math.max(9, ...i.name.split(' ').map(w => w.length + 3)) });
  const quizzes = of('quiz').map(i => ({ ...itemColumn(i), width: 8 }));
  const attendance = weeks.map(week => ({ key: 'week', week, title: `Week ${week}`, width: 5.7 }));
  // Only the items the assistant added get a column, so a course without quizzes has no quiz columns at all.
  const classWork = [...quizzes, ...(quizzes.length ? [{ key: 'quizTotal', title: 'Total Quiz', width: 8 }] : []), { key: 'attended', title: 'Attendance', width: 11.5 },
    ...of('work').map(itemColumn), { key: 'bonus', title: 'Bonus', width: 8 }, ...of('project').map(itemColumn)];
  const mids = of('mid').map(itemColumn), finals = of('final').map(itemColumn);
  const columns = [{ key: 'margin', width: 2 }, { key: 'code', title: 'Code', width: 10 }, { key: 'name', title: 'Student Name', width: 26 },
    ...attendance, ...classWork, ...mids, ...finals, { key: 'total', title: 'Total', width: 7 }];

  const tab = grid('Sheet1', columns.map(c => c.width));
  const last = columns.length, weekFirst = 4, workFirst = weekFirst + weeks.length, workLast = workFirst + classWork.length - 1;
  const midFirst = workLast + 1, midLast = workLast + mids.length;

  // The heading: what the sheet is on the left, whose it is on the right, a rule under both.
  const split = weekFirst + 7;
  tab.span(1, weekFirst, 1, split, 'Student Course Attendance', 'title');
  tab.span(2, weekFirst, 2, split, [course.term.season, course.term.year].filter(Boolean).join(' - '), 'subtitle');
  [...UNIVERSITY, course.faculty].forEach((line, i) => tab.span(i + 1, split + 1, i + 1, last, line, 'university'));
  tab.boxes.push([3, 2, 3, last, 'rule']); // under the third line: row 5 has lines of its own
  tab.heights = { 1: 26, 2: 20, 3: 20, 4: 8, 8: 8 };

  // The course card: two pairs of label and value on each of three lines.
  const valueEnd = weekFirst + 6, label = valueEnd + 1, labelEnd = label + 2, value = labelEnd + 1;
  [['College', course.faculty, 'Department', course.department], ['Course Code', course.courseCode, 'Course Name', course.name],
    ['Section No', course.section, 'Staff Member', staff.map(titled).join(', ')]].forEach(([a, va, b, vb], i) => {
    const r = 5 + i;
    tab.span(r, 2, r, 3, a, 'label'); tab.span(r, weekFirst, r, valueEnd, va, 'value');
    tab.span(r, label, r, labelEnd, b, 'label'); tab.span(r, value, r, last, vb, 'value');
  });
  tab.boxes.push([5, 2, 7, last, 'light']);

  tab.span(9, 2, 9, 3, course.term.season, 'season');
  tab.span(9, weekFirst, 9, last, '', 'season');

  // Group headings (rows 10 and 11), then one heading per column (rows 12 and 13).
  tab.span(10, 2, 11, 3, '', 'group');
  tab.span(10, weekFirst, 10, last, 'Class Work', 'group');
  tab.span(11, weekFirst, 11, workFirst - 1, 'Attendance', 'subgroup');
  tab.span(11, workFirst, 11, workLast, 'Class Work', 'subgroup');
  if (mids.length) tab.span(11, midFirst, 11, midLast, 'Mi-T', 'group');
  finals.forEach((_, i) => tab.span(11, midLast + 1 + i, 11, midLast + 1 + i, 'Final', 'group'));
  tab.span(11, last, 13, last, 'Total', 'total');
  columns.forEach((col, i) => {
    const c = i + 1;
    if (c < 2 || c === last) return;
    tab.span(12, c, 13, c, col.title, 'head');
  });
  tab.heights[12] = 24; tab.heights[13] = 24;

  // One line per student. Totals are formulas, so they follow anything typed into the file later.
  const FIRST = 14;
  course.students.forEach((p, n) => {
    const r = FIRST + n, own = course.att[p.id] || {}, off = taken(own);
    tab.heights[r] = 30;
    // Each mark is written with its own minuses already off it.
    const given = Object.values(own).reduce((t, w) => t + w.bonus, 0), bonus = given - off.bonus;
    const score = item => { const v = course.scores[item.id]?.[p.id]; return v === undefined ? undefined : less(v, off.items[item.id] || 0); };
    const sum = list => list.reduce((t, x) => t + (typeof x === 'number' ? x : 0), 0);
    const attended = less(Object.values(own).filter(w => w.present).length, off.attendance);
    const quizScores = quizzes.map(q => score(q.item)).filter(v => v !== undefined);
    const total = sum(course.items.map(score)) + attended + bonus;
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
        const range = `${at(workFirst)}:${at(workFirst + quizzes.length - 1)}`;
        return tab.put(r, c, quizScores.length ? sum(quizScores) : '', 'sum', { f: `IF(COUNT(${range})=0,"",SUM(${range}))` });
      }
      if (col.key === 'attended') { summed.push(at(c)); return tab.put(r, c, attended, 'sum', { f: (all => off.attendance ? `MAX(0,${all}-${off.attendance})` : all)(`SUM(${at(weekFirst)}:${at(workFirst - 1)})`) }); }
      if (col.key === 'bonus') { summed.push(at(c)); return tab.put(r, c, given || off.bonus ? bonus : '', 'cell'); }
      if (col.key === 'item') {
        if (itemGroup(col.item.name) !== 'quiz') summed.push(at(c)); // quizzes count once, through their total
        return tab.put(r, c, score(col.item) ?? '', 'cell');
      }
      if (col.key === 'total') return tab.put(r, c, total, 'sum', { f: `SUM(${summed.join(',')})` });
    });
  });
  const bottom = FIRST + course.students.length - 1;
  tab.boxes.push([9, 2, Math.max(13, bottom), last, 'dark']);
  if (course.students.length) tab.formats.push([FIRST, 2, bottom, 2, '@']); // IDs stay as typed
  tab.freeze = [13, 3];
  tab.repeat = { rows: [12, 13], cols: [2, 3] };
  // For the table on screen: how many rows are headings, how many columns are margin, and the column names.
  Object.assign(tab, { head: 13, skip: 1, titles: columns.slice(1).map(c => c.title) });
  return tab;
}

// The two histories the department keeps beside the marks.
function logSheet(name, headings, widths, rows) {
  const tab = grid(name, widths);
  headings.forEach((h, i) => tab.put(1, i + 1, h, 'logHead'));
  rows.forEach(([at, ...rest], n) => {
    const { serial, text } = moment(at);
    tab.put(n + 2, 1, serial, 'time', { t: text });
    rest.forEach((v, i) => tab.put(n + 2, i + 2, v, i === 0 ? 'code' : 'log'));
  });
  tab.boxes.push([1, 1, rows.length + 1, headings.length, 'light']);
  if (rows.length) tab.formats.push([2, 1, rows.length + 1, 1, 'yyyy-mm-dd hh:mm'], [2, 2, rows.length + 1, 2, '@']);
  tab.freeze = [1, 0];
  Object.assign(tab, { head: 1, skip: 0, titles: headings });
  return tab;
}

// course: the stored course; staff: the assistants' names; weeks: the weeks that hold attendance.
export function gradeBook(stored, { staff, weeks }) {
  const [season, ...year] = String(stored.term || '').split(' ');
  const course = { ...stored, students: [...stored.students].sort(byId), term: { season, year: year.join(' ') }, faculty: stored.faculty || '', department: stored.department || '', courseCode: stored.courseCode || '', section: stored.section || '' };
  const names = new Map(course.students.map(p => [p.id, p.name]));
  const log = course.log || { grades: [], attendance: [] };
  const grades = log.grades.map(([at, id, item, before, after, action]) => [at, id, names.get(id) || '', item, before ?? '', after, action || (before === null ? 'Added' : 'Updated')]);
  const attendance = log.attendance.map(([at, id, week, added, balance, action]) => [at, id, names.get(id) || '', week, added, balance, action]);
  return [
    marksSheet(course, { staff, weeks }),
    logSheet('GradeLog', ['Time', 'Student ID', 'Name', 'Component', 'Previous', 'New score', 'Action'], [17, 12, 34, 20, 10, 11, 18], grades),
    logSheet('AttendanceLog', ['Time', 'Student ID', 'Name', 'Week', 'Bonus added', 'Bonus balance', 'Action'], [17, 12, 34, 8, 13, 14, 26], attendance),
  ].map(({ put, span, ...tab }) => tab);
}
