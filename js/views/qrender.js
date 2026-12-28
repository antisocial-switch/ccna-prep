// Renders one question (single / multiple / drag-and-drop matching) and grades it.
// Also holds the small pieces the practice pages share: keyboard control, review list, state marks.
import { esc, shuffle } from '../util.js';

const LETTERS = 'ABCDEFGH';
const svg = d => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
export const MARK = { yes: svg('m4.500 12.500 5 5 10-11'), no: svg('M6 6l12 12M18 6 6 18'), back: svg('M20 12H4M10 6l-6 6 6 6'), flag: svg('M5 21.500V3.500h13l-3 4.500 3 4.500H5') };

// Prepare a question instance with shuffled option order (kept stable for the attempt)
export function prepare(q) {
  if (q.type === 'd') return { q, order: shuffle(q.r.map((_, k) => k)), resp: q.o.map(() => -1) };
  return { q, order: shuffle(q.o.map((_, k) => k)), resp: [] };
}

const need = q => q.type === 'm' ? q.n || q.a.length : 1;

export function isAnswered(inst) {
  const { q, resp } = inst;
  if (q.type === 'd') return resp.every(x => x >= 0);
  return resp.length === need(q);
}

export function isCorrect(inst) {
  const { q, resp } = inst;
  if (q.type === 'd') return resp.every((x, k) => x === q.a[k]);
  const want = [...q.a].sort().join(), got = [...resp].sort().join();
  return want === got;
}

// Stem text: paragraphs separated by a blank line; multi-line paragraphs are CLI output / JSON (monospace)
function stemHtml(text) {
  const out = [];
  for (const p of text.split('\n\n')) {
    const cli = p.includes('\n'), prev = out[out.length - 1];
    if (cli && prev?.cli) prev.p += `\n\n${p}`; else out.push({ cli, p }); // output with a blank line in it stays one block
  }
  return out.map(({ cli, p }) => cli ? `<pre tabindex="0">${esc(p)}</pre>` : `<p>${esc(p)}</p>`).join('');
}

function zoom(src) {
  const o = document.createElement('div');
  const back = document.activeElement;
  const close = () => { o.remove(); document.removeEventListener('keydown', key, true); back?.focus?.({ preventScroll: true }); };
  const key = e => { if (['Escape', 'Enter', ' '].includes(e.key)) { e.preventDefault(); e.stopPropagation(); close(); } };
  o.className = 'zoom'; o.innerHTML = `<img src="${esc(src)}" alt="Exhibit enlarged">`;
  o.onclick = close; document.addEventListener('keydown', key, true);
  document.body.appendChild(o);
}

// mode: 'answer' (interactive), 'review' (show correct/incorrect)
export function render(container, inst, { mode = 'answer', onChange } = {}) {
  const { q, order, resp } = inst;
  const multi = q.type === 'm', review = mode === 'review';
  const size = q.q.length > 240 ? 'l' : q.q.length > 110 ? 'm' : 's';
  let html = `<div class="q-stem" data-size="${size}">${stemHtml(q.q)}</div>`;
  if (q.img?.length) html += `<div class="exhibit">${q.img.map(src => `<img src="${esc(src)}" alt="Exhibit (press Enter to enlarge)" loading="${review ? 'lazy' : 'eager'}" tabindex="0" role="button">`).join('')}</div>`;
  if (multi) html += `<p class="q-how">Choose ${need(q)}.${review ? '' : ' <span data-left aria-live="polite"></span>'}</p>`;
  if (q.type === 'd') {
    html += `<p class="q-how">Match each item on the left with the correct option.</p><div class="dd">`;
    q.o.forEach((left, k) => {
      const sel = resp[k], ok = sel === q.a[k];
      html += `<div class="dd-item">${esc(left)}</div><div class="dd-to">`;
      if (review) html += `<div class="opt ${ok ? 'right' : 'wrong'}"><span class="k">${ok ? MARK.yes : MARK.no}</span><span>${sel >= 0 ? esc(q.r[sel]) : 'Not answered'}${ok ? '' : `<small>Correct: ${esc(q.r[q.a[k]])}</small>`}</span></div>`;
      else html += `<select data-k="${k}" class="${sel >= 0 ? 'set' : ''}" aria-label="Match for ${esc(left)}"><option value="-1">Select…</option>${order.map(r => `<option value="${r}" ${sel === r ? 'selected' : ''}>${esc(q.r[r])}</option>`).join('')}</select>`;
      html += '</div>';
    });
    html += '</div>';
  } else {
    html += '<div class="opts">';
    order.forEach((oi, k) => {
      const chosen = resp.includes(oi), right = q.a.includes(oi);
      const cls = !review ? '' : right ? 'right' : chosen ? 'wrong' : 'rest';
      const tag = !review ? '' : chosen ? 'Your answer' : right ? 'Correct answer' : '';
      const key = review && right ? MARK.yes : review && chosen ? MARK.no : LETTERS[k];
      html += `<button type="button" class="opt ${cls}" data-oi="${oi}" ${review ? 'disabled' : 'aria-pressed="false"'}><span class="k">${key}</span><span>${esc(q.o[oi])}</span>${tag ? `<em>${tag}</em>` : ''}</button>`;
    });
    html += '</div>';
  }
  if (review && q.x) { const ok = isCorrect(inst); html += `<div class="explain"><strong class="pverd ${ok ? 'good' : 'bad'}">${ok ? MARK.yes : MARK.no}${ok ? 'Correct' : 'Incorrect'}</strong><p>${esc(q.x)}</p></div>`; }
  container.innerHTML = html;
  container.querySelectorAll('.exhibit img').forEach(img => {
    img.onclick = () => zoom(img.src);
    img.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); zoom(img.src); } };
  });

  if (review) return;
  // selection is updated in place, so keyboard focus stays on the chosen row
  const paint = () => {
    container.querySelectorAll('.opt').forEach(b => { const on = resp.includes(+b.dataset.oi); b.classList.toggle('sel', on); b.setAttribute('aria-pressed', on); });
    const l = container.querySelector('[data-left]'); if (l) l.textContent = `${resp.length} of ${need(q)} chosen.`;
  };
  container.querySelectorAll('.opt').forEach(b => b.onclick = () => {
    const oi = +b.dataset.oi;
    if (multi) {
      const i = resp.indexOf(oi);
      if (i >= 0) resp.splice(i, 1);
      else if (resp.length < need(q)) resp.push(oi);
    } else { resp.length = 0; resp.push(oi); }
    paint();
    onChange?.();
  });
  container.querySelectorAll('select').forEach(s => s.onchange = () => { resp[+s.dataset.k] = +s.value; s.classList.toggle('set', +s.value >= 0); onChange?.(); });
  paint();
}

// Keyboard for a question screen: A-H or 1-9 choose, Enter presses the main button. Returns a remove function.
export function questionKeys(view, mainSel) {
  const onKey = e => {
    if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !view.querySelector('#q')) return;
    if (document.querySelector('dialog[open], .zoom') || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
    if (e.key === 'Enter') {
      const opt = e.target.closest?.('.opt'), main = view.querySelector(mainSel);
      if (!opt && e.target.closest?.('button, a, summary')) return; // let the focused control do its own job
      if (!main || main.disabled) return; // Enter on an option still selects it
      e.preventDefault(); main.click(); return;
    }
    if (e.key.length !== 1) return;
    const n = /[1-9]/.test(e.key) ? +e.key - 1 : LETTERS.indexOf(e.key.toUpperCase());
    const b = n >= 0 && view.querySelectorAll('#q .opts .opt')[n];
    if (b && !b.disabled) { e.preventDefault(); b.click(); b.focus({ preventScroll: true }); }
  };
  document.addEventListener('keydown', onKey);
  return () => document.removeEventListener('keydown', onKey);
}

// Collapsible list of answered questions. items: [{ inst, ok, note }]; each opens to the full review.
export function reviewList(box, items, openFirst = false) {
  box.innerHTML = `<div class="rv-bar"><button type="button" class="btn small" data-all>Open all</button></div><ol class="rv">${items.map(r => `<li><details><summary><span class="rv-n">${r.n}</span><span class="rv-m ${r.ok ? 'good' : 'bad'}">${r.ok ? MARK.yes : MARK.no}<span class="sr">${r.ok ? 'Correct' : 'Incorrect'}</span></span><span class="rv-q">${esc(r.inst.q.q.split('\n\n').filter(p => !p.includes('\n')).pop() || r.inst.q.q)}</span><span class="rv-t">${esc(r.note || '')}</span></summary><div class="rv-body qx-q"></div></details></li>`).join('')}</ol>`;
  const ds = [...box.querySelectorAll('details')];
  const fill = k => { const b = ds[k].querySelector('.rv-body'); if (!b.firstChild) render(b, items[k].inst, { mode: 'review' }); };
  const all = box.querySelector('[data-all]');
  const label = () => { all.textContent = ds.every(d => d.open) ? 'Close all' : 'Open all'; };
  ds.forEach((d, k) => d.ontoggle = () => { if (d.open) fill(k); label(); });
  all.onclick = () => { const open = !ds.every(d => d.open); ds.forEach((d, k) => { if (open) fill(k); d.open = open; }); label(); };
  if (openFirst && ds[0]) { fill(0); ds[0].open = true; }
}

// Repaint a panel's HTML and give focus back to the same control.
export function repaint(panel, html) {
  const a = panel.contains(document.activeElement) ? document.activeElement : null;
  const key = a && (a.id ? `#${a.id}` : [...a.attributes].filter(t => t.name.startsWith('data-')).map(t => `[${t.name}="${t.value}"]`).join(''));
  const within = a && !a.id && a.closest('[id]') !== panel ? a.closest('[id]') : null;
  const sel = key && (within && panel.contains(within) ? `#${within.id} ${key}` : key);
  panel.innerHTML = html;
  if (sel) panel.querySelector(sel)?.focus({ preventScroll: true });
}

// One domain row in results (also the shape the home page uses)
export const domRow = (name, r, t, graded) => {
  const p = t ? Math.round(100 * r / t) : 0;
  return `<div class="dom${graded && t ? p >= 80 ? ' ok' : p >= 60 ? ' mid' : ' low' : ''}"><span class="name">${esc(name)}</span><span class="pct">${t ? `${r}/${t}` : 'none asked'}</span><div class="bar"><i style="width:${p}%"></i></div></div>`;
};
