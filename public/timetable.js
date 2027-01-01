// What every timetable says of a period, and timetables as files: someone's whole week on one page, and every section of a course day by day.
// The files are drawn on a canvas in the language of the screen, because the fonts that every PDF reader has know no Arabic, and each page goes in as one picture.
// Like the list of marks they wear the university's white, blue and red, whatever look the site has.
import { S, t, dayName, locale, colorOf, toast } from './ui.js';
import { DAYS, NAME, held, calledBy } from './core.js';
import { placeWords } from './i18n.js';
import { eng, initials } from './util.js';
import { picturesPdf } from './pdf.js';
import { saveFile, fileName } from './files.js';

export const clock = time => {
  const [hour, minute] = time.split(':').map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${t(hour < 12 ? 'am' : 'pm')}`;
};
// Where a period is held, one line for each place.
export const placesOf = slot => (slot.places || []).map(p => placeWords(S.lang, slot, p).join(' · '));

/* ---------- a page to draw on ---------- */
const DOTS = 3, EDGE = 32;   // dots to a point, which is 216 to the inch, and the margin in points
const INK = '#0c1730', GREY = '#555f7b', WHITE = '#fff', BLUE = '#0a3fa8', RED = '#d52b1e', CLOUD = '#cdd7e8', PALE = '#f1f4fa', RULE = '#dce4ef';
const ARABIC = /[\u0600-\u06ff]/, font = (weight, size) => `${weight} ${size}px 'Reddit Sans', 'Plex', sans-serif`;
// The flat colour that a name has everywhere on the site.
const flat = name => { const el = document.createElement('i'); el.className = colorOf(name); document.body.append(el); const c = getComputedStyle(el).getPropertyValue('--c').trim(); el.remove(); return c; };

// Everything is placed in points, counted from where the language starts to be read: in Arabic that is the right.
function page(width, height) {
  const canvas = Object.assign(document.createElement('canvas'), { width: width * DOTS, height: height * DOTS }), g = canvas.getContext('2d'), rtl = S.lang === 'ar';
  const x0 = (x, w = 0) => rtl ? width - x - w : x;
  g.scale(DOTS, DOTS);
  const p = {
    canvas, width, height,
    block(x, y, w, tall, color, r = 0, alpha = 1) { g.globalAlpha = alpha; g.fillStyle = color; g.beginPath(); g.roundRect(x0(x, w), y, w, tall, r); g.fill(); g.globalAlpha = 1; },
    frame(x, y, w, tall, color, r = 0) { g.strokeStyle = color; g.lineWidth = .8; g.beginPath(); g.roundRect(x0(x, w) + .4, y + .4, w - .8, tall - .8, r); g.stroke(); },
    // A day that holds nothing is hatched, as it is on the site.
    hatch(x, y, w, tall, r) {
      g.save(); g.beginPath(); g.roundRect(x0(x, w), y, w, tall, r); g.clip();
      g.fillStyle = PALE; g.fillRect(x0(x, w), y, w, tall);
      g.strokeStyle = RULE; g.lineWidth = 4;
      for (let d = -tall; d < w; d += 13) { g.beginPath(); g.moveTo(x0(x, w) + d, y + tall); g.lineTo(x0(x, w) + d + tall, y); g.stroke(); }
      g.restore();
    },
    wide(text, weight, size) { g.font = font(weight, size); return g.measureText(text).width; },
    // Each piece of text reads in its own direction, and stands where the page's language puts it.
    write(text, x, y, { weight = 400, size = 11, color = INK, align = 'start' } = {}) {
      g.font = font(weight, size); g.fillStyle = color; g.direction = ARABIC.test(text) ? 'rtl' : 'ltr';
      g.textAlign = align === 'center' ? 'center' : (align === 'start') === rtl ? 'right' : 'left';
      g.fillText(text, x0(x), y);
    },
    fit(text, weight, size, room) {
      if (p.wide(text, weight, size) <= room) return text;
      const letters = [...text];
      while (letters.length > 1 && p.wide(`${letters.join('').trimEnd()}…`, weight, size) > room) letters.pop();
      return `${letters.join('').trimEnd()}…`;
    },
    // A word that has to stay whole gets smaller instead.
    whole(text, x, y, room, { size, ...style }) { while (size > 7 && p.wide(text, style.weight, size) > room) size -= .5; p.write(text, x, y + size * .35, { size, ...style }); },
    // Words over as many lines as they need, up to `most`.
    lines(text, weight, size, room, most) {
      const out = [];
      for (const word of text.split(' ')) {
        const joined = out.length ? `${out.at(-1)} ${word}` : word;
        if (out.length && p.wide(joined, weight, size) <= room) out[out.length - 1] = joined; else out.push(word);
      }
      return (out.length > most ? [...out.slice(0, most - 1), out.slice(most - 1).join(' ')] : out).map(l => p.fit(l, weight, size, room));
    },
  };
  p.block(0, 0, width, height, WHITE);
  [CLOUD, BLUE, RED].forEach((color, i) => p.block(0, i * 4.5, width, 4.5, color));
  return p;
}

// The first page says whose timetable it is, and what is known of it. Returns where the rest may start.
function head(p, { name, what, tag, more }) {
  const room = p.width - 2 * EDGE;
  p.write(NAME, EDGE, 41, { weight: 700, size: 12.5, color: BLUE });
  p.write(new Intl.DateTimeFormat(locale(), { timeZone: 'Africa/Cairo', dateStyle: 'long' }).format(Date.now()), p.width - EDGE, 41, { size: 11, color: GREY, align: 'end' });
  const tagged = tag ? p.wide(tag, 700, 11) + 26 : 0;
  if (tag) { p.block(p.width - EDGE - tagged, 58, tagged, 24, BLUE, 12); p.write(tag, p.width - EDGE - tagged / 2, 74, { weight: 700, size: 11, color: WHITE, align: 'center' }); }
  let y = 79;
  for (const line of p.lines(name, 700, 25, room - (tag ? tagged + 16 : 0), 2)) { p.write(line, EDGE, y, { weight: 700, size: 25 }); y += 30; }
  p.write(what, EDGE, y - 4, { weight: 700, size: 14.5, color: RED }); y += 12;
  if (more) { p.write(p.fit(more, 400, 11, room), EDGE, y + 1, { size: 11, color: GREY }); y += 16; }
  return y + 4;
}
const foot = (p, page, all) => {
  p.write(t('pdf_fresh'), EDGE, p.height - 19, { size: 9.5, color: GREY });
  if (all > 1) p.write(t('pdf_page', { n: page, all }), p.width - EDGE, p.height - 19, { size: 9.5, color: GREY, align: 'end' });
};

// The letters have to be there before they can be drawn.
const letters = () => Promise.all([400, 600, 700].flatMap(weight => ["'Reddit Sans'", "'Plex'"].map(face => document.fonts.load(`${weight} 20px ${face}`, face[1] === 'P' ? 'جدول' : 'Week 1')))).catch(() => {});
async function save(pages, title, name) {
  const pictures = await Promise.all(pages.map(async p => {
    const blob = await new Promise(done => p.canvas.toBlob(done, 'image/jpeg', .92));
    return { jpeg: new Uint8Array(await blob.arrayBuffer()), across: p.canvas.width, down: p.canvas.height, width: p.width, height: p.height };
  }));
  const file = fileName(name, 'pdf');
  return saveFile(file, new File([picturesPdf({ title, creator: NAME, lang: S.lang, pages: pictures })], file, { type: 'application/pdf' }));
}
// A device that cannot draw one says so instead of doing nothing.
const safely = draw => async (...args) => { try { await letters(); return await draw(...args); } catch (e) { console.error(e); toast(t('save_unavailable'), true); } };

/* ---------- a week ---------- */
const AWAY = { off: 'away_off', research: 'away_research' };
// A line for each day and a column for each period. Where there are more than five, the ones that hold nothing all week are left out, and if that is not enough the page is turned on its side.
export const saveWeek = safely(async me => {
  const { schedule, days = {} } = me, name = me.role === 'ta' ? eng(calledBy(me)) : me.name, used = me.periods.filter(x => DAYS.some(d => !days[d] && held(schedule[`${d}:${x.id}`])));
  const periods = me.periods.length > 5 && used.length ? used : me.periods, flatPage = periods.length > 5;
  const p = flatPage ? page(842, 595) : page(595, 842), top = head(p, { name, what: t('pdf_week') }), gap = 4, side = 66;
  const each = (p.width - 2 * EDGE - side - gap * periods.length) / periods.length, columnAt = i => EDGE + side + gap + i * (each + gap), hours = flatPage ? 9 : 10.5;
  periods.forEach(({ from, to }, i) => {
    p.block(columnAt(i), top, each, 34, BLUE, 9);
    const rows = p.lines(`${clock(from)} – ${clock(to)}`.replace(/ (?=[^\d–])/g, '\u00a0'), 600, hours, each - 8, 2);
    rows.forEach((words, k) => p.write(words, columnAt(i) + each / 2, top + 17 + hours * .36 + (k - (rows.length - 1) / 2) * (hours + 2.5), { weight: 600, size: hours, color: WHITE, align: 'center' }));
  });
  // A day off needs less room than one with something on it.
  const first = top + 34 + gap, open = DAYS.filter(d => !days[d]).length, room = p.height - 38 - first, closed = Math.min(54, room / 6 - gap), tall = open ? (room - (6 - open) * (closed + gap)) / open - gap : closed;
  let y = first;
  for (const d of DAYS) {
    const away = AWAY[days[d]], high = away ? closed : Math.min(tall, 128);
    p.block(EDGE, y, side, high, PALE, 9);
    p.whole(dayName(d), EDGE + side / 2, y + high / 2, side - 10, { weight: 700, size: 13, color: BLUE, align: 'center' });
    if (away) {
      const at = columnAt(0), across = p.width - EDGE - at, words = t(away), pill = p.wide(words, 700, 12.5) + 36;
      p.hatch(at, y, across, high, 9);
      p.block(at + (across - pill) / 2, y + high / 2 - 14, pill, 28, WHITE, 14);
      p.write(words, at + across / 2, y + high / 2 + 4.5, { weight: 700, size: 12.5, color: GREY, align: 'center' });
    } else periods.forEach((period, i) => cell(p, columnAt(i), y, each, high, schedule[`${d}:${period.id}`], me.role === 'ta'));
    y += high + gap;
  }
  foot(p, 1, 1);
  return save([p], `${name} - ${t('pdf_week')}`, `${name} - Timetable`);
});
// What one period holds: the course or the kind, and every place. The letters get smaller until it all fits.
// What an assistant plans for a free period is read by their students on the site, so it may stand here; a student's own stays on the site.
function cell(p, x, y, w, tall, slot, plans) {
  const plan = plans && slot?.kind === 'free' ? slot.note : '';
  if (!held(slot) && !plan) return p.frame(x, y, w, tall, RULE, 9);
  const color = plan ? GREY : slot.course ? flat(slot.course) : INK, kind = held(slot) ? t('k_' + slot.kind) : '';
  let size = 13, rows;
  do {
    size -= .5;
    const small = size - 1, inside = w - 19;
    rows = plan ? p.lines(plan, 400, small, inside, 5).map(words => [words, 400, small, GREY])
      : [...p.lines(slot.course || kind, 700, size, inside, 3).map(words => [words, 700, size, INK]), ...(slot.course ? [[p.fit(kind, 600, small, inside), 600, small, color]] : []), ...placesOf(slot).flatMap(place => p.lines(place, 400, small, inside, 2)).map(words => [words, 400, small, GREY])];
  } while (size > 7 && rows.reduce((sum, r) => sum + r[2] * 1.36, 0) > tall - 14);
  if (plan) p.frame(x, y, w, tall, RULE, 9);
  else { p.block(x, y, w, tall, color, 9, .1); p.block(x, y + 9, 3.5, tall - 18, color, 1.75); }
  let at = y + 8;
  for (const [words, weight, s, ink] of rows) { if (at + s > y + tall - 3) break; p.write(words, x + 11, at + s * .95, { weight, size: s, color: ink }); at += s * 1.36; }
}

/* ---------- a course ---------- */
// Every section, day by day: its hours, its assistant and its places. A day that does not fit goes on over the page, under its name again.
export const saveCourse = safely(async c => {
  const side = 74, gap = 6, bottom = 842 - 44, from = EDGE + side + gap, end = 595 - EDGE, first = page(595, 842);
  const top = head(first, { name: c.name, what: t('times'), tag: c.courseCode, more: [c.faculty, c.department].filter(Boolean).join(' · ') });
  // How the days fall on the pages when everything is `z` times as large.
  const plan = z => {
    const size = 11.5 * z, cols = [from + 14, from + 30 + 103 * z, end - 96 * z - 14], sheets = [[]];
    let y = top;
    for (const d of DAYS) {
      const rows = c.times.filter(x => x.day === d).map(x => {
        const places = placesOf({ course: true, ...x }).flatMap(place => first.lines(place, 400, size, end - cols[2] - 10, 4)), who = first.lines(eng(x.name), 600, size, cols[2] - cols[1] - 24 * z - 18, 2);
        return { ...x, who, where: places.length ? places : [t('place_later')], unset: !places.length, high: Math.max(38, 23 + 15 * Math.max(places.length, who.length)) * z };
      });
      while (rows.length) {
        const room = () => { let n = 0, at = y; while (n < rows.length && at + rows[n].high <= bottom) at += rows[n++].high; return n; };
        if (room() < Math.min(2, rows.length)) { sheets.push([]); y = 58; }   // less than two of several is no beginning of a day
        const fits = rows.splice(0, Math.max(1, room())), tall = fits.reduce((sum, x) => sum + x.high, 0);
        sheets.at(-1).push({ d, y, tall, rows: fits });
        y += tall + gap;
      }
    }
    return { z, size, cols, sheets };
  };
  // As few pages as it can be, and then letters as large as they can be.
  const { z, size, cols, sheets } = [1.2, 1.1, 1, .9].map(plan).reduce((best, x) => x.sheets.length < best.sheets.length ? x : best);
  const pages = sheets.map((days, i) => {
    const p = i ? page(595, 842) : first;
    if (i) { p.write(p.fit(c.name, 700, 13, 300), EDGE, 43, { weight: 700, size: 13 }); p.write(t('times'), end, 43, { weight: 700, size: 12, color: RED, align: 'end' }); }
    for (const { d, y, tall, rows } of days) {
      p.block(EDGE, y, side, tall, PALE, 10);
      p.whole(dayName(d), EDGE + side / 2, y + tall / 2, side - 10, { weight: 700, size: 14, color: BLUE, align: 'center' });
      p.frame(from, y, end - from, tall, RULE, 10);
      let at = y;
      for (const x of rows) {
        const middle = at + x.high / 2, column = (lines, x0, style) => lines.forEach((words, k) => p.write(words, x0, middle + (4.2 + 15 * (k - (lines.length - 1) / 2)) * z, { size, ...style }));
        if (at > y) p.block(from + 12, at - .4, end - from - 24, .8, RULE);
        column([`${clock(x.from)} – ${clock(x.to)}`], cols[0], { weight: 600 });
        p.block(cols[1], middle - 12 * z, 24 * z, 24 * z, flat(x.name), 12 * z);
        p.write(initials(x.name), cols[1] + 12 * z, middle + 3.4 * z, { weight: 600, size: 9.5 * z, color: WHITE, align: 'center' });
        column(x.who, cols[1] + 24 * z + 8, { weight: 600 });
        column(x.where, cols[2], { color: x.unset ? GREY : INK });
        at += x.high;
      }
    }
    foot(p, i + 1, sheets.length);
    return p;
  });
  return save(pages, `${c.name} - ${t('times')}`, `${c.name} - Timetable`);
});
