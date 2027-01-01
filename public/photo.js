// A picture for a person or for a course: chosen on the device, moved and zoomed in its frame, and kept small. All of it can be left out.
import { S, t, h, icon, sheet, oops, celebrate, toast } from './ui.js';
import { framing, CLOSEST } from './util.js';

const SIDE = 320, QUALITY = .86;   // the picture that is kept: pixels to a side, and how finely it is written
const ROOM = 1280;                 // the longest short side worth holding while it is being placed
const chooser = '<input type="file" name="file" accept="image/*" tabindex="-1" hidden>';

// The button on top of a page that shows a picture and changes it.
export const photoButton = inside => `<button class="photo-edit" data-do="photo" aria-label="${h('photo_change')}">${inside}<i>${icon('camera', true)}</i></button>`;

const load = src => new Promise((done, fail) => { const img = new Image(); img.onload = () => done(img); img.onerror = fail; img.src = src; });
// Some pages may not show a file from its own address: then it is read into one that holds all of it.
const whole = file => new Promise((done, fail) => { const r = new FileReader(); r.onload = () => done(r.result); r.onerror = fail; r.readAsDataURL(file); });
// The file as a drawing of a handy size, upright, and white where it had nothing. What cannot be read as a picture is refused.
async function read(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await load(url).catch(async () => load(await whole(file))), { naturalWidth: w, naturalHeight: tall } = img, scale = Math.min(1, ROOM / Math.min(w, tall)), base = Object.assign(document.createElement('canvas'), { width: Math.round(w * scale), height: Math.round(tall * scale) });
    if (!base.width || !base.height) throw 0;
    const g = base.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, base.width, base.height); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, base.width, base.height);
    return base;
  } catch { throw Object.assign(new Error('bad_picture'), { code: 'bad_picture' }); } finally { URL.revokeObjectURL(url); }
}

// `now` is the picture or the letters that stand there, `has` whether it is a picture already, and `course` whose it is, if not your own. `done` runs after a change.
export function photoSheet({ title, text, now, has, course, done }) {
  let placing = null;   // the picture that is being placed
  const first = () => `<h2>${h(title)}</h2><p class="muted">${h(text)}</p><div class="photo-now">${now}</div>${chooser}
    <button class="wide primary" data-do="photo_pick">${icon('pic')}${h(has ? 'photo_other' : 'photo_pick')}</button>
    ${has ? `<button class="wide soft red" data-do="photo_drop">${icon('trash')}${h('photo_drop')}</button>` : ''}`;
  const frame = () => `<h2>${h('photo_place')}</h2><p class="muted">${h('photo_place_hint')}</p>${chooser}
    <div class="photo-frame avatar" data-tip="photo_frame" tabindex="0" role="group" aria-label="${h('photo_place')}"><canvas width="${SIDE * 2}" height="${SIDE * 2}"></canvas></div>
    <label class="zoom">${icon('pic')}<input type="range" name="zoom" data-tip="photo_zoom" min="1" max="${CLOSEST}" step="0.01" value="1" aria-label="${h('photo_zoom')}">${icon('pic')}</label>
    <button class="wide primary" data-do="photo_save">${icon('check')}${h('save')}</button><button class="wide soft" data-do="photo_pick">${icon('pic')}${h('photo_other')}</button>`;
  const paint = canvas => {
    const { x, y, side } = placing.at.square(), g = canvas.getContext('2d');
    g.imageSmoothingQuality = 'high'; g.drawImage(placing.base, x, y, side, side, 0, 0, canvas.width, canvas.height);
    return canvas;
  };
  const draw = () => { paint(s.$('.photo-frame canvas')); s.$('[name=zoom]').value = placing.at.view.zoom; };

  // One finger moves it, two bring it closer, and so do the wheel of a mouse and the arrow keys.
  function follow(el) {
    const fingers = new Map(), { at } = placing, apart = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y) || 1; };
    el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); });
    el.addEventListener('pointermove', e => {
      const was = fingers.get(e.pointerId);
      if (!was) return;
      const before = fingers.size === 2 ? apart() : 0, share = el.clientWidth * fingers.size;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (before) at.zoom(at.view.zoom * apart() / before);
      at.move((e.clientX - was.x) / share, (e.clientY - was.y) / share); draw();
    });
    el.addEventListener('pointerup', e => fingers.delete(e.pointerId));
    el.addEventListener('pointercancel', () => fingers.clear());   // a long press ends whatever the fingers were doing (see hold.js)
    el.addEventListener('wheel', e => { e.preventDefault(); at.zoom(at.view.zoom * Math.exp(-e.deltaY / 400)); draw(); }, { passive: false });
    el.addEventListener('keydown', e => { const by = { ArrowLeft: [-.05, 0], ArrowRight: [.05, 0], ArrowUp: [0, -.05], ArrowDown: [0, .05] }[e.key]; if (by) { e.preventDefault(); at.move(...by); draw(); } });
  }
  async function keep(data, b, words) {
    if (b.classList.contains('busy')) return;
    b.classList.add('busy');
    try { await S.api.picture({ course, data }); } catch (e) { b.classList.remove('busy'); return oops(e); }
    s.close(); if (data) celebrate(t(words)); else toast(t(words));
    done();
  }
  const s = sheet(first(), {
    photo_pick: () => s.$('input[type=file]').click(),
    input: el => { if (el.name === 'zoom') { placing.at.zoom(Number(el.value)); draw(); } },
    photo_save: b => keep(paint(Object.assign(document.createElement('canvas'), { width: SIDE, height: SIDE })).toDataURL('image/jpeg', QUALITY), b, 'photo_saved'),
    photo_drop: b => keep('', b, 'photo_gone'),
  });
  s.el.addEventListener('change', async ({ target }) => {
    const file = target.files?.[0]; if (!file) return;
    try { const base = await read(file); placing = { base, at: framing(base.width, base.height) }; } catch (e) { target.value = ''; return oops(e); }
    s.set(frame()); follow(s.$('.photo-frame')); draw();
  });
}
