import { FLASH } from '../data/flash.js';
import { DOMAINS, domainName, flashRecord, gradeFlash } from '../store.js';
import { repaint, MARK } from './qrender.js';
import { esc, shuffle } from '../util.js';
import { pageHead, icon } from '../ui/lab.js';

const BEHIND = 7; // most cards drawn behind the top one; fewer once fewer remain

export function renderFlash(view) {
  let domain = 'all';
  const box = c => flashRecord(c.id)?.box || 0;
  const due = c => { const r = flashRecord(c.id); return !r || r.due <= Date.now(); };

  const setup = () => {
    view.innerHTML = `${pageHead({ title: 'Flashcards', sub: 'Cards you know come back less often. Cards you miss come back first.', art: 'flash.webp', ghost: 'CARDS' })}<div class="su" id="su"></div>`;
    window.scrollTo(0, 0);
    paint();
  };

  const paint = () => {
    const of = k => FLASH.filter(c => k === 'all' || c.d === k);
    const pool = of(domain), nDue = pool.filter(due).length;
    const mastered = pool.filter(c => box(c) >= 4).length;
    const fresh = pool.filter(c => !flashRecord(c.id)).length, learning = pool.length - mastered - fresh;
    repaint(view.querySelector('#su'), `
      <section class="su-list" aria-labelledby="su-d"><h2 id="su-d">Domain</h2>
        <div class="pickl" id="dom">${[['all', 'All'], ...DOMAINS.map(d => [d.id, d.name])].map(([k, n]) => `<button type="button" class="${k === domain ? 'on' : ''}" aria-pressed="${k === domain}" data-k="${k}"><b>${k === 'all' ? '' : k}</b><span>${k === 'all' ? 'All domains' : esc(n)}</span><i>${of(k).length} cards, ${of(k).filter(due).length} due</i></button>`).join('')}</div>
      </section>
      <section class="su-side fl-side">
        <p class="fl-due"><strong>${nDue}</strong><span>card${nDue === 1 ? '' : 's'} due now</span></p>
        <div class="fl-split" aria-hidden="true"><i style="--w:${mastered}"></i><i style="--w:${learning}"></i><i style="--w:${fresh}"></i></div>
        <p class="fl-key"><span>${mastered} mastered</span><span>${learning} learning</span><span>${fresh} not seen yet</span></p>
        <div class="su-go"><button type="button" class="btn primary" id="due" ${nDue ? '' : 'disabled'}>Study due cards${icon('arrow')}</button><button type="button" class="btn" id="all">Study all ${pool.length}, shuffled</button></div>
      </section>`);
    view.querySelectorAll('#dom button').forEach(b => b.onclick = () => { domain = b.dataset.k; paint(); });
    view.querySelector('#due').onclick = () => study(shuffle(pool.filter(due)).sort((a, b) => box(a) - box(b)));
    view.querySelector('#all').onclick = () => study(shuffle(pool));
  };

  const study = cards => {
    let i = 0, known = 0;
    const flip = () => {
      const fc = view.querySelector('#fc'), on = fc.classList.toggle('flip');
      fc.querySelector('.front').setAttribute('aria-hidden', on); fc.querySelector('.back').setAttribute('aria-hidden', !on);
    };
    const draw = gone => {
      if (i >= cards.length) {
        view.innerHTML = `<div class="xr"><section class="xr-score"><h1>Session done</h1><p class="xr-n">${known}<span>/${cards.length}</span></p><p class="xr-v">cards known${known < cards.length ? `. The other ${cards.length - known} will come back first.` : '.'}</p><button type="button" class="btn primary" id="back">Back to flashcards${icon('arrow')}</button></section><img class="xr-art" src="icons/art/flash.webp" alt="" onerror="this.remove()"></div>`;
        view.querySelector('#back').onclick = setup; view.querySelector('#back').focus(); return;
      }
      const c = cards[i], left = cards.length - i - 1, long = s => s.length > 60 || s.includes('\n') ? 't-long' : s.length > 22 ? 't-mid' : 't-short';
      view.innerHTML = `
        <div class="fl-top"><a class="btn small" href="#/flash" id="quit">End session</a><span class="fl-count">Card ${i + 1} of ${cards.length}</span><span class="fl-dom">${esc(domainName(c.d))}</span></div>
        <div class="qx-line" style="--p:${100 * i / cards.length}%"></div>
        <div class="fl-run">
          <div class="deck">
            ${Array.from({ length: Math.min(BEHIND, left) }, (_, k) => `<span class="under" style="--k:${Math.min(BEHIND, left) - k}"></span>`).join('')}
            <div class="fc" id="fc" tabindex="0" role="button">
              ${[-4, -2, 0, 2, 4].map(z => `<span class="slab" style="--z:${z}px"></span>`).join('')}
              <div class="front ${long(c.f)}">${esc(c.f)}</div><div class="back ${long(c.b)}" aria-hidden="true">${esc(c.b)}</div>
            </div>
          </div>
          <p class="fl-left">${left ? `${left} more card${left === 1 ? '' : 's'} behind this one` : 'Last card'}</p>
          <div class="fl-act"><button type="button" class="btn" id="no">${MARK.no}Didn't know<kbd>&larr;</kbd></button><button type="button" class="btn" id="turn">Flip<kbd>Space</kbd></button><button type="button" class="btn primary" id="yes">${MARK.yes}Knew it<kbd>&rarr;</kbd></button></div>
        </div>`;
      if (gone) { // the graded card slides off the stack
        view.querySelector('.deck').appendChild(gone);
        setTimeout(() => gone.remove(), 450);
      }
      const fc = view.querySelector('#fc');
      fc.onclick = flip; view.querySelector('#turn').onclick = flip;
      const grade = k => {
        gradeFlash(c.id, k); if (k) known++; i++;
        const ghost = fc.cloneNode(true);
        ghost.removeAttribute('id'); ghost.removeAttribute('tabindex'); ghost.setAttribute('aria-hidden', 'true'); ghost.classList.add('flew', k ? 'to-r' : 'to-l');
        draw(ghost);
      };
      view.querySelector('#yes').onclick = () => grade(true);
      view.querySelector('#no').onclick = () => grade(false);
      view.querySelector('#quit').onclick = e => { e.preventDefault(); setup(); };
      fc.focus({ preventScroll: true });
    };
    draw();
    window.scrollTo(0, 0);
  };

  // Space flips, right / 1 = knew it, left / 2 = didn't
  const onKey = e => {
    if (!view.querySelector('#fc') || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === ' ' || (e.key === 'Enter' && e.target.id === 'fc')) { e.preventDefault(); view.querySelector('#turn').click(); }
    if (e.key === 'ArrowRight' || e.key === '1') view.querySelector('#yes').click();
    if (e.key === 'ArrowLeft' || e.key === '2') view.querySelector('#no').click();
  };
  document.addEventListener('keydown', onKey);
  setup();
  return () => document.removeEventListener('keydown', onKey);
}
