// Renders one question (single / multiple / drag-and-drop matching) and grades it.
import { esc, shuffle } from '../util.js';

const LETTERS = 'ABCDEFGH';

// Prepare a question instance with shuffled option order (kept stable for the attempt)
export function prepare(q) {
  if (q.type === 'd') return { q, order: shuffle(q.r.map((_, k) => k)), resp: q.o.map(() => -1) };
  return { q, order: shuffle(q.o.map((_, k) => k)), resp: [] };
}

export function isAnswered(inst) {
  const { q, resp } = inst;
  if (q.type === 'd') return resp.every(x => x >= 0);
  return resp.length === (q.type === 'm' ? q.n || q.a.length : 1);
}

export function isCorrect(inst) {
  const { q, resp } = inst;
  if (q.type === 'd') return resp.every((x, k) => x === q.a[k]);
  const want = [...q.a].sort().join(), got = [...resp].sort().join();
  return want === got;
}

// Stem text: paragraphs separated by a blank line; multi-line paragraphs are CLI output / JSON (monospace)
function stemHtml(text) {
  return text.split('\n\n').map(p => p.includes('\n') ? `<pre>${esc(p)}</pre>` : `<p style="margin:0 0 10px">${esc(p)}</p>`).join('');
}

// mode: 'answer' (interactive), 'review' (show correct/incorrect)
export function render(container, inst, { mode = 'answer', onChange } = {}) {
  const { q, order, resp } = inst;
  const multi = q.type === 'm';
  let html = `<div class="q-stem">${stemHtml(q.q)}</div>`;
  if (q.img?.length) html += `<div class="exhibit">${q.img.map(src => `<img src="${esc(src)}" alt="Exhibit" loading="lazy">`).join('')}</div>`;
  if (multi) html += `<p class="muted" style="margin:-4px 0 10px">Choose ${q.n || q.a.length}.</p>`;
  if (q.type === 'd') {
    html += `<p class="muted" style="margin:-4px 0 10px">Drag and drop: match each item on the left with the correct option.</p><div class="dd">`;
    q.o.forEach((left, k) => {
      const sel = resp[k];
      const right = mode === 'review';
      const ok = right && sel === q.a[k];
      html += `<div class="card" style="padding:8px 10px">${esc(left)}</div><div>`;
      if (mode === 'review') html += `<div class="opt ${ok ? 'right' : 'wrong'}" style="padding:7px 10px">${sel >= 0 ? esc(q.r[sel]) : '—'}${ok ? '' : `<br><span class="muted">Correct: ${esc(q.r[q.a[k]])}</span>`}</div>`;
      else html += `<select data-k="${k}" aria-label="Match for ${esc(left)}"><option value="-1">Select…</option>${order.map(r => `<option value="${r}" ${sel === r ? 'selected' : ''}>${esc(q.r[r])}</option>`).join('')}</select>`;
      html += '</div>';
    });
    html += '</div>';
  } else {
    html += '<div class="opts">';
    order.forEach((oi, k) => {
      const chosen = resp.includes(oi);
      let cls = chosen ? 'sel' : '';
      if (mode === 'review') cls = q.a.includes(oi) ? 'right' : chosen ? 'wrong' : '';
      html += `<button class="opt ${cls}" data-oi="${oi}" ${mode === 'review' ? 'disabled' : ''}><span class="k">${LETTERS[k]}.</span><span>${esc(q.o[oi])}</span></button>`;
    });
    html += '</div>';
  }
  if (mode === 'review' && q.x) html += `<div class="explain"><strong>${isCorrect(inst) ? '✓ Correct.' : '✗ Incorrect.'}</strong> ${esc(q.x)}</div>`;
  container.innerHTML = html;
  container.querySelectorAll('.exhibit img').forEach(img => img.onclick = () => {
    const o = document.createElement('div');
    o.className = 'zoom'; o.innerHTML = `<img src="${img.src}" alt="Exhibit enlarged">`;
    o.onclick = () => o.remove(); document.body.appendChild(o);
  });

  if (mode !== 'answer') return;
  container.querySelectorAll('.opt').forEach(b => b.onclick = () => {
    const oi = +b.dataset.oi;
    if (multi) {
      const i = resp.indexOf(oi);
      if (i >= 0) resp.splice(i, 1);
      else if (resp.length < (q.n || q.a.length)) resp.push(oi);
    } else { resp.length = 0; resp.push(oi); }
    render(container, inst, { mode, onChange });
    onChange?.();
  });
  container.querySelectorAll('select').forEach(s => s.onchange = () => { resp[+s.dataset.k] = +s.value; onChange?.(); });
}
