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
  new MutationObserver(dress).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
}
