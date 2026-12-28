// Reading checkpoints: build a recall question from text the learner just read, and show it as a pop-up.
import { ALL_TERMS, vocabKind, VOCAB } from '../data/vocab.js';
import { esc, shuffle, pick } from '../util.js';
import { pixelBlocks, icon } from '../ui/lab.js';

const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const termRe = t => {
  const exact = t.length <= 4 || t === t.toUpperCase();
  return new RegExp(`(?<![\\w.])${reEsc(t)}(?![\\w])`, exact ? 'g' : 'gi');
};
const canon = t => Object.values(VOCAB).flat().find(x => x.toLowerCase() === t.toLowerCase()) || t;
const recent = [];

// sources: [{ text, ref, label }] for sentences, or [{ table: [[...]], ref, label }]
// pool: extra text (same module/note) used to pick believable wrong answers
export function buildQuestion(sources, pool = '') {
  const tries = shuffle(sources);
  const tableQ = tries.filter(s => s.table).map(tableQuestion).filter(Boolean);
  const clozeQ = [];
  for (const s of tries.filter(s => s.text)) {
    const q = cloze(s, pool);
    if (q) clozeQ.push(q);
    if (clozeQ.length >= 4) break;
  }
  const all = [...clozeQ, ...tableQ].filter(q => !recent.includes(q.q));
  if (!all.length) return null;
  const q = Math.random() < 0.3 && tableQ.length ? pick(tableQ) : all[0];
  recent.push(q.q); if (recent.length > 30) recent.shift();
  return q;
}

function cloze(src, pool) {
  const text = src.text.replace(/\s+/g, ' ').trim();
  if (text.length < 35 || text.length > 260 || /^(Note|Packet Tracer|Lab|Video|Syntax Checker)/i.test(text)) return null;
  const found = [];
  for (const t of ALL_TERMS) {
    if (found.some(f => f.toLowerCase().includes(t))) continue; // already covered by a longer term
    if (termRe(t).test(text)) found.push(t);
  }
  if (!found.length) return null;
  const term = pick(found.slice(0, 4));
  const answer = canon(term);
  const kind = vocabKind(term);
  const blanked = text.replace(termRe(term), '_____');
  if ((blanked.match(/_____/g) || []).length > 2 || blanked.replace(/_____/g, '').trim().length < 20) return null;
  const lowerText = text.toLowerCase(), lowerPool = pool.toLowerCase();
  const same = VOCAB[kind].filter(x => x.toLowerCase() !== answer.toLowerCase() && !lowerText.includes(x.toLowerCase()) && !answer.toLowerCase().includes(x.toLowerCase()) && !x.toLowerCase().includes(answer.toLowerCase()));
  const inPool = shuffle(same.filter(x => lowerPool.includes(x.toLowerCase())));
  const wrong = [...new Set([...inPool, ...shuffle(same)])].slice(0, 3);
  if (wrong.length < 3) return null;
  const o = shuffle([answer, ...wrong]);
  return { q: `Fill in the blank:\n\n${blanked}`, o, a: o.indexOf(answer), ref: src.ref, label: src.label, x: text };
}

function tableQuestion(src) {
  const rows = src.table.filter(r => r.length >= 2 && r[0] && r[1]);
  if (rows.length < 4) return null;
  const [head, ...body] = rows;
  const usable = body.filter(r => r[1].length <= 80 && r[0].length <= 120);
  const answers = [...new Set(usable.map(r => r[1]))];
  if (usable.length < 3 || answers.length < 4) return null;
  const row = pick(usable);
  const o = shuffle([row[1], ...shuffle(answers.filter(x => x !== row[1])).slice(0, 3)]);
  return { q: `${head[1] || 'Answer'} for: "${row[0].replace(/^"|"$/g, '')}"?`, o, a: o.indexOf(row[1]), ref: src.ref, label: src.label, x: `${row[0]} → ${row[1]}` };
}

// Small On/Off switch shown in the slide reader and on note pages.
export function cpSwitchHtml(on) {
  return `<button class="cp-switch ${on ? 'on' : ''}" data-cpswitch role="switch" aria-checked="${on}" title="Pop-up questions about what you just read"><span>Memory checks</span><i aria-hidden="true"></i><strong>${on ? 'On' : 'Off'}</strong></button>`;
}
export function wireCpSwitch(root, toggle) {
  root.querySelectorAll('[data-cpswitch]').forEach(b => b.onclick = () => {
    const on = !!toggle();
    b.classList.toggle('on', on); b.setAttribute('aria-checked', on);
    b.querySelector('strong').textContent = on ? 'On' : 'Off';
  });
}

// Show the outcome on a list of .opt buttons: the right one, and the chosen one if it was wrong.
export function markOptions(root, right, chosen) {
  root.querySelectorAll('.opt').forEach(x => {
    x.disabled = true;
    const k = +x.dataset.k;
    if (k === right) { x.classList.add('right'); x.insertAdjacentHTML('beforeend', `<em>${k === chosen ? 'Your answer' : 'Right answer'}</em>`); }
    else if (k === chosen) { x.classList.add('wrong'); x.insertAdjacentHTML('beforeend', '<em>Your answer</em>'); }
    else x.classList.add('rest');
  });
}

// Pop-up. onBack(ref) is called if the learner chooses to go back.
export function showCheckpoint(q, { onBack, onDone, backLabel = 'Take me back' } = {}) {
  const o = document.createElement('div'), from = document.activeElement;
  o.className = 'cp-overlay';
  o.innerHTML = `<div class="cp" role="dialog" aria-modal="true" aria-labelledby="cp-t" tabindex="-1">
    <header>${pixelBlocks(q.q.length, 14, 5)}<div><h2 id="cp-t">Memory check</h2><p class="muted">${q.label ? `From ${esc(q.label)}` : 'From what you just read'}</p></div><button class="btn small" data-x>Skip</button></header>
    <div class="q-stem">${q.q.split('\n\n').map(p => `<p>${esc(p).replaceAll('_____', '<span class="blank" role="img" aria-label="blank"></span>')}</p>`).join('')}</div>
    <div class="opts">${q.o.map((t, k) => `<button class="opt" data-k="${k}"><span class="k">${'ABCD'[k]}</span><span>${esc(t)}</span></button>`).join('')}</div>
    <div class="cp-fb" aria-live="polite"></div></div>`;
  document.body.appendChild(o);
  const box = o.querySelector('.cp');
  let answered = false;
  const close = () => { o.remove(); if (from?.isConnected) from.focus({ preventScroll: true }); };
  const skip = () => { close(); onDone?.(null); };
  o.querySelector('[data-x]').onclick = skip;
  // keep the keyboard inside the dialog; Escape skips until an answer is given
  o.onkeydown = e => {
    if (e.key === 'Escape' && !answered) { e.preventDefault(); skip(); }
    if (e.key !== 'Tab') return;
    const f = [...o.querySelectorAll('button:not(:disabled)')], a = document.activeElement;
    if (!f.length) { e.preventDefault(); return; }
    if (e.shiftKey && (a === f[0] || a === box)) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && a === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
  };
  box.focus({ preventScroll: true });
  o.querySelectorAll('.opt').forEach(b => b.onclick = () => {
    if (answered) return; answered = true;
    const k = +b.dataset.k, ok = k === q.a;
    markOptions(o, q.a, k);
    o.querySelector('[data-x]').remove();
    box.classList.add(ok ? 'is-right' : 'is-wrong');
    const fb = o.querySelector('.cp-fb');
    if (ok) {
      fb.innerHTML = `<p class="ck-note good">${icon('check')}<strong>You remembered it.</strong></p>`;
      setTimeout(() => { close(); onDone?.(true); }, 1100);
    } else {
      fb.innerHTML = `<div class="ck-note bad"><p>It was <strong>${esc(q.o[q.a])}</strong>.</p>${q.x ? `<p class="cp-src">${esc(q.x)}</p>` : ''}</div>
        <div class="cp-go"><button class="btn" data-c>Continue anyway</button><button class="btn primary" data-b>${icon('arrow')}<span>${esc(backLabel)}</span></button></div>`;
      fb.querySelector('[data-b]').onclick = () => { close(); onDone?.(false); onBack?.(q.ref); };
      fb.querySelector('[data-c]').onclick = () => { close(); onDone?.(false, 'continue'); };
      fb.querySelector('[data-b]').focus({ preventScroll: true });
      fb.scrollIntoView({ block: 'nearest' });
    }
  });
}
