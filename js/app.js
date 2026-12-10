import { $, $$ } from './util.js';
import { renderHome } from './views/home.js';
import { renderLabs, renderLab } from './views/labs.js';
import { renderQuiz } from './views/quiz.js';
import { renderExam } from './views/exam.js';
import { renderNotes, renderNote } from './views/notes.js';
import { renderLearn, renderModule } from './views/learn.js';
import { renderFlash } from './views/flash.js';
import { renderSubnet } from './views/subnet.js';
import { renderVisual } from './views/visual.js';

const routes = [
  [/^\/?$/, 'home', () => renderHome],
  [/^\/labs$/, 'labs', () => renderLabs],
  [/^\/lab\/(.+)$/, 'labs', () => renderLab],
  [/^\/quiz(?:\/(.+))?$/, 'quiz', () => renderQuiz],
  [/^\/exam$/, 'exam', () => renderExam],
  [/^\/learn$/, 'learn', () => renderLearn],
  [/^\/learn\/([^/?]+)(?:\/(\d+))?(?:\?.*)?$/, 'learn', () => renderModule],
  [/^\/notes$/, 'learn', () => renderNotes],
  [/^\/notes\/([^?]+)(?:\?.*)?$/, 'learn', () => renderNote],
  [/^\/flash$/, 'flash', () => renderFlash],
  [/^\/subnet$/, 'subnet', () => renderSubnet],
  [/^\/visual(?:\/([\w-]+))?$/, 'visual', () => renderVisual],
];

let cleanup = null, lastHash = location.hash || '#/';
// A view can block navigation (e.g. an exam in progress) by setting a guard that returns false.
let navGuard = null;
export function setNavGuard(fn) { navGuard = fn; }
function route() {
  if (navGuard && location.hash !== lastHash) {
    if (!navGuard()) { history.replaceState(null, '', lastHash); return; }
    navGuard = null;
  }
  lastHash = location.hash || '#/';
  const path = decodeURIComponent(location.hash.replace(/^#/, '') || '/');
  if (cleanup) { try { cleanup(); } catch { /* ignore */ } cleanup = null; }
  const view = $('#view');
  for (const [re, nav, fn] of routes) {
    const m = path.match(re);
    if (m) {
      $$('#nav a').forEach(a => a.classList.toggle('active', a.dataset.nav === nav));
      view.innerHTML = '';
      window.scrollTo(0, 0);
      cleanup = fn()(view, ...m.slice(1)) || null;
      view.classList.remove('enter'); void view.offsetWidth; view.classList.add('enter');
      view.querySelectorAll('.grid > *, .vx-grid > *').forEach((el, i) => el.style.setProperty('--n', Math.min(i, 14)));
      return;
    }
  }
  location.hash = '#/';
}

// Views can block navigation (e.g. exam in progress)
window.addEventListener('hashchange', route);
route();

// Offline cache for the browser/phone version (the desktop app already has its files locally)
if ('serviceWorker' in navigator && location.protocol !== 'file:' && !window.chrome?.webview) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
