// A short opening: the mark, the name and the three colours. Once per visit; a tap skips it.
import { icon } from './icons.js';

export function intro() {
  let seen = false;
  try { seen = !!sessionStorage.getItem('eru-intro'); sessionStorage.setItem('eru-intro', '1'); } catch {}
  if (seen || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const el = document.createElement('div');
  el.className = 'intro';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `<b>${icon('cap')}</b><p dir="ltr">${[...'ERU ONE'].map((c, i) => `<i style="--i:${i}">${c === ' ' ? '&nbsp;' : c}</i>`).join('')}</p><span><i></i><i></i><i></i></span>`;
  el.onclick = () => el.remove();
  document.body.append(el);
  setTimeout(() => el.remove(), 2100);
}
