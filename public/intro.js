// The opening: the campus gathers piece by piece, a burst of light, then the university's name.
// Once per visit; a tap skips it; not shown when the phone asks for less motion.
import { nameLetters } from './brand.js';

const COLS = 8, ROWS = 5;
const spread = n => Math.round((Math.random() * 2 - 1) * n);

export function intro() {
  let seen = false;
  try { seen = !!sessionStorage.getItem('eru-intro-2'); sessionStorage.setItem('eru-intro-2', '1'); } catch {}
  if (seen || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  // Each piece starts far away and turned; the middle ones land first.
  let pieces = '';
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const dx = c - (COLS - 1) / 2, dy = r - (ROWS - 1) / 2;
    pieces += `<i style="--c:${c};--r:${r};--x:${Math.round(dx * 70) + spread(90)}px;--y:${Math.round(dy * 110) + spread(170)}px;--z:${150 + Math.abs(spread(450))}px;--rx:${spread(170)}deg;--ry:${spread(170)}deg;--d:${Math.round(Math.hypot(dx, dy * 1.6) * 85)}ms"></i>`;
  }
  const sparks = Array.from({ length: 64 }, (_, n) => `<i style="--a:${Math.round(n * 5.625) + spread(5)}deg;--l:${130 + Math.abs(spread(170))}px;--k:${n % 4};--d:${Math.abs(spread(220))}ms"></i>`).join('');

  const el = document.createElement('div');
  el.className = 'intro wait';
  el.dir = 'ltr';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `<div class="intro-back"></div>
    <div class="intro-stage"><div class="intro-photo">${pieces}<b></b></div><em></em><em></em><div class="intro-sparks">${sparks}</div></div>
    <h1>${nameLetters()}</h1>
    <p class="intro-flag"><i></i><i></i><i></i></p>`;
  document.body.append(el);
  const root = document.documentElement;
  root.classList.add('opening');

  let timer = 0;
  const done = () => { clearTimeout(timer); el.remove(); root.classList.remove('opening', 'arriving'); };
  // Leaving: the picture flies to its place at the top of the sign-in page while the cover lifts.
  const leave = () => {
    const photo = el.querySelector('.intro-photo'), target = document.querySelector('.campus');
    root.classList.remove('opening');
    // Clear up when the movement has really ended; the timer is only a safety net for a stalled phone.
    timer = setTimeout(done, 2000);
    const end = animation => animation.finished.then(done, done);
    if (!target) return void end(el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(1.14)' }], { duration: 550, easing: 'ease-in', fill: 'forwards' }));
    // The pieces are hidden behind the whole picture by now; dropping them keeps the flight light.
    for (const piece of photo.querySelectorAll('i')) piece.remove();
    // The page's own picture stays hidden until the flying one lands on it, cropped and rounded the same way.
    root.classList.add('arriving');
    const a = photo.getBoundingClientRect(), b = target.getBoundingClientRect(), look = getComputedStyle(target);
    const scale = Math.max(b.width / a.width, b.height / a.height);
    const x = b.left + b.width / 2 - (a.left + a.width * scale / 2), y = b.top + b.height / 2 - (a.top + a.height * scale / 2);
    const cx = (a.width - b.width / scale) / 2, cy = (a.height - b.height / scale) / 2;
    const round = ['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius'].map(k => `${parseFloat(look[k]) / scale}px`).join(' ');
    const dim = getComputedStyle(root).getPropertyValue('--photo').trim();
    const flight = { duration: 750, easing: 'cubic-bezier(.65, 0, .25, 1)', fill: 'forwards' };
    el.classList.add('leave');
    for (const part of el.querySelectorAll('.intro-back, h1, .intro-flag, .intro-sparks')) part.animate([{ opacity: 0 }], { duration: 220, fill: 'forwards' });
    end(photo.animate([{ transform: 'none', clipPath: 'inset(-120px -120px -120px -120px round 22px)' }, { transform: `translate(${x}px, ${y}px) scale(${scale})`, clipPath: `inset(${cy}px ${cx}px ${cy}px ${cx}px round ${round})` }], flight));
    photo.querySelector('b').animate([{ borderRadius: '22px' }, { borderRadius: '0px', boxShadow: '0 0 0 0 transparent' }], flight);
    // The dark look shows the picture a little dimmer.
    if (dim && dim !== 'none') photo.querySelector('b').animate([{ filter: 'brightness(1)' }, { filter: dim }], flight);
  };
  el.onclick = done;

  // Start moving only when the picture has arrived, or after a short wait on a slow line.
  const src = getComputedStyle(root).getPropertyValue('--campus').match(/url\(["']?(.*?)["']?\)/)?.[1];
  const picture = new Image();
  picture.src = src || '';
  Promise.race([picture.decode().catch(() => {}), new Promise(r => setTimeout(r, 1800))]).then(() => {
    if (!el.isConnected) return;
    el.classList.remove('wait');
    timer = setTimeout(leave, 4200);
  });
}
