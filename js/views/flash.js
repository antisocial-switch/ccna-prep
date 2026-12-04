import { FLASH } from '../data/flash.js';
import { DOMAINS, flashRecord, gradeFlash } from '../store.js';
import { esc, shuffle } from '../util.js';

export function renderFlash(view) {
  let domain = 'all';
  const due = c => { const r = flashRecord(c.id); return !r || r.due <= Date.now(); };

  const setup = () => {
    const pool = FLASH.filter(c => domain === 'all' || c.d === domain);
    const nDue = pool.filter(due).length;
    const mastered = pool.filter(c => (flashRecord(c.id)?.box || 0) >= 4).length;
    view.innerHTML = `
      <h1>Flashcards</h1>
      <p class="sub">Spaced repetition: cards you know come back less often; cards you miss come back first.</p>
      <div class="tabs">${[['all', 'All'], ...DOMAINS.map(d => [d.id, d.name])].map(([k, n]) => `<button class="${k === domain ? 'on' : ''}" data-k="${k}">${esc(n)}</button>`).join('')}</div>
      <p>${pool.length} cards · <strong>${nDue}</strong> due now · ${mastered} mastered</p>
      <div class="row"><button class="btn primary" id="due" ${nDue ? '' : 'disabled'}>Study due cards</button><button class="btn" id="all">Study all (shuffled)</button></div>`;
    view.querySelectorAll('.tabs button').forEach(b => b.onclick = () => { domain = b.dataset.k; setup(); });
    view.querySelector('#due').onclick = () => study(shuffle(pool.filter(due)).sort((a, b) => (flashRecord(a.id)?.box || 0) - (flashRecord(b.id)?.box || 0)));
    view.querySelector('#all').onclick = () => study(shuffle(pool));
  };

  const study = cards => {
    let i = 0, known = 0;
    const draw = () => {
      if (i >= cards.length) {
        view.innerHTML = `<h1>Session done</h1><p class="big">${known}/${cards.length}</p><p class="muted">cards known</p><button class="btn primary" id="back">Back</button>`;
        view.querySelector('#back').onclick = setup; return;
      }
      const c = cards[i];
      view.innerHTML = `
        <div class="row"><a href="#/flash" id="quit">← End session</a><span class="spacer"></span><span class="muted">${i + 1} / ${cards.length}</span></div>
        <div class="flash" style="margin-top:16px">
          <div class="fc" id="fc" tabindex="0" role="button" aria-label="Flip card"><div class="front">${esc(c.f)}</div><div class="back">${esc(c.b)}</div></div>
          <p class="muted" style="text-align:center">Click or press Space to flip</p>
          <div class="row" style="justify-content:center"><button class="btn" id="no">✗ Didn't know</button><button class="btn primary" id="yes">✓ Knew it</button></div>
        </div>`;
      const fc = view.querySelector('#fc');
      fc.onclick = () => fc.classList.toggle('flip');
      const grade = k => { gradeFlash(c.id, k); if (k) known++; i++; draw(); };
      view.querySelector('#yes').onclick = () => grade(true);
      view.querySelector('#no').onclick = () => grade(false);
      view.querySelector('#quit').onclick = e => { e.preventDefault(); setup(); };
      fc.focus();
    };
    const onKey = e => {
      if (!view.querySelector('#fc')) return;
      if (e.key === ' ') { e.preventDefault(); view.querySelector('#fc').classList.toggle('flip'); }
      if (e.key === 'ArrowRight' || e.key === '1') view.querySelector('#yes')?.click();
      if (e.key === 'ArrowLeft' || e.key === '2') view.querySelector('#no')?.click();
    };
    document.addEventListener('keydown', onKey);
    cleanupKey = () => document.removeEventListener('keydown', onKey);
    draw();
  };
  let cleanupKey = null;
  setup();
  return () => cleanupKey?.();
}
