// Light / dark mode. Kept outside the progress data, so resetting or importing progress leaves it alone.
const KEY = 'ccna-theme';
const root = document.documentElement;
export const isDark = () => root.dataset.theme === 'dark';
const listeners = new Set();
// views with their own rendering (3D) subscribe; returns an unsubscribe function
export function onTheme(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function apply() {
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', isDark() ? '#050505' : '#e3e5e7');
  const b = document.querySelector('#theme'), t = isDark() ? 'Switch to light mode' : 'Switch to dark mode';
  if (b) { b.title = t; b.setAttribute('aria-label', t); }
}
export function toggleTheme() {
  root.dataset.theme = isDark() ? 'light' : 'dark';
  try { localStorage.setItem(KEY, root.dataset.theme); } catch { /* private mode: lasts until the app closes */ }
  apply();
  listeners.forEach(fn => fn(isDark()));
}
export function initTheme() {
  apply();
  const b = document.querySelector('#theme'); if (b) b.onclick = toggleTheme;
}
