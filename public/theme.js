// Applies the chosen look (light or dark) before the first paint. No choice means the phone's own.
{
  let mode = null;
  try { mode = localStorage.getItem('mode'); } catch {}
  if (mode === 'light' || mode === 'dark') document.documentElement.dataset.mode = mode;
}
