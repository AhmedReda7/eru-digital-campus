// Dresses the page before its first paint: one of three looks, light or dark. Without a choice of light or dark it follows the phone.
{
  // What the phone paints around the page: the same as --bg in style.css and looks.css, in light and in dark.
  const AROUND = { cairo: ['#ffffff', '#000000'], moscow: ['#ffffff', '#0a1120'], badr: ['#f1f5f2', '#0a1411'] };
  const root = document.documentElement, system = matchMedia('(prefers-color-scheme: dark)');
  const kept = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const dress = () => {
    const mode = kept('mode'), outside = root.dataset.theme;   // outside: what a page that holds this one is set to
    const dark = mode === 'light' || mode === 'dark' ? mode === 'dark' : outside ? outside === 'dark' : system.matches;
    const look = Object.hasOwn(AROUND, kept('look')) ? kept('look') : 'cairo';
    root.classList.toggle('dark', dark);
    if (root.dataset.look !== look) root.dataset.look = look;
    for (const m of document.querySelectorAll('meta[name=theme-color]')) m.content = AROUND[look][dark ? 1 : 0];
  };
  window.dress = dress;
  dress();
  system.addEventListener?.('change', dress);
  // A file of the site that did not arrive is asked for again, under an address of its own: in the seconds while a new version takes the place of the old one it may be
  // answered with "not found", and a browser keeps that answer for as long as it would have kept the file.
  addEventListener('error', ({ target: el }) => {
    const from = el.tagName === 'SCRIPT' ? 'src' : el.tagName === 'LINK' && el.rel === 'stylesheet' ? 'href' : '', again = Number(el.dataset?.again || 0) + 1;
    if (!from || again > 5 || !/\/assets\//.test(el[from]) || /\/reader-/.test(el[from])) return;
    setTimeout(() => {
      const next = document.createElement(el.tagName); if (from === 'href') next.rel = 'stylesheet';
      next.dataset.again = again; next[from] = `${el[from].split('?')[0]}?${Date.now()}`; el.replaceWith(next);
    }, 400 * again ** 2);
  }, true);
  new MutationObserver(dress).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
}
