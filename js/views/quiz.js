import { QUESTIONS, questionById, generateQuestion, hasGenerator } from '../data/questions.js';
import { DOMAINS, domainName, recordAnswer, weakQuestionIds, questionRecord } from '../store.js';
import { prepare, render, isAnswered, isCorrect } from './qrender.js';
import { esc, shuffle, pct } from '../util.js';
import { loadExtra } from '../data/extra.js';

export function renderQuiz(view, preDomain) {
  let domain = preDomain && DOMAINS.some(d => d.id === preDomain) ? preDomain : 'all';
  let count = 10, mode = 'new', source = 'app', extra = [];
  const all = () => source === 'app' ? QUESTIONS : source === 'bank' ? extra : [...QUESTIONS, ...extra];
  const byId = id => questionById(id) || extra.find(q => q.id === id);

  const setup = () => {
    const weak = weakQuestionIds().filter(id => { const q = byId(id); return q && all().includes(q); });
    const pool = domain === 'all' ? all() : all().filter(q => q.d === domain);
    const unseen = pool.filter(q => !questionRecord(q.id)).length;
    view.innerHTML = `
      <h1>Practice quiz</h1>
      <p class="sub">Instant feedback with an explanation after every question. Wrong answers are saved for review.</p>
      ${extra.length ? `<h3>Question source</h3><div class="tabs" id="src">${[['app', `App questions (${QUESTIONS.length})`], ['bank', `Exam bank (${extra.length})`], ['both', 'Both']].map(([k, n]) => `<button class="${k === source ? 'on' : ''}" data-s="${k}">${n}</button>`).join('')}</div>` : ''}
      <h3>Domain</h3>
      <div class="tabs" id="dom">${[['all', 'All domains'], ...DOMAINS.map(d => [d.id, `${d.id}. ${d.name}`])].map(([k, n]) => `<button class="${k === domain ? 'on' : ''}" data-k="${k}">${esc(n)}</button>`).join('')}</div>
      <h3>Questions</h3>
      <div class="tabs" id="cnt">${[10, 20, 40].map(n => `<button class="${n === count ? 'on' : ''}" data-n="${n}">${n}</button>`).join('')}</div>
      <h3>Mode</h3>
      <div class="tabs" id="mode">
        <button class="${mode === 'new' ? 'on' : ''}" data-m="new">Mixed (unseen first)</button>
        <button class="${mode === 'weak' ? 'on' : ''}" data-m="weak" ${weak.length ? '' : 'disabled'}>Review mistakes (${weak.length})</button>
        ${hasGenerator(domain) || domain === 'all' ? `<button class="${mode === 'gen' ? 'on' : ''}" data-m="gen">Generated drills (subnetting / routing)</button>` : ''}
      </div>
      <p class="muted">${pool.length} questions in this selection · ${unseen} not yet attempted</p>
      <button class="btn primary" id="go">Start</button>`;
    view.querySelectorAll('#dom button').forEach(b => b.onclick = () => { domain = b.dataset.k; if (mode === 'gen' && domain !== 'all' && !hasGenerator(domain)) mode = 'new'; setup(); });
    view.querySelectorAll('#src button').forEach(b => b.onclick = () => { source = b.dataset.s; if (source === 'bank' && mode === 'gen') mode = 'new'; setup(); });
    view.querySelectorAll('#cnt button').forEach(b => b.onclick = () => { count = +b.dataset.n; setup(); });
    view.querySelectorAll('#mode button').forEach(b => b.onclick = () => { mode = b.dataset.m; setup(); });
    view.querySelector('#go').onclick = () => start(pool, weak);
  };

  const start = (pool, weak) => {
    let qs;
    if (mode === 'weak') qs = shuffle(weak.map(byId).filter(q => q && (domain === 'all' || q.d === domain))).slice(0, count);
    else if (mode === 'gen') qs = Array.from({ length: count }, () => generateQuestion(domain === 'all' ? null : domain)).filter(Boolean);
    else {
      const unseen = shuffle(pool.filter(q => !questionRecord(q.id)));
      const seen = shuffle(pool.filter(q => questionRecord(q.id)));
      qs = [...unseen, ...seen].slice(0, count);
    }
    if (!qs.length) { setup(); return; }
    run(qs.map(prepare));
  };

  const run = insts => {
    let i = 0, checked = false;
    const results = [];
    const draw = () => {
      const inst = insts[i];
      view.innerHTML = `
        <div class="row"><a href="#/quiz" id="quit">← End quiz</a><span class="spacer"></span><span class="pill">${esc(domainName(inst.q.d))} · ${esc(inst.q.t || '')}</span></div>
        <div class="bar" style="margin:12px 0"><i style="width:${pct(i, insts.length)}%"></i></div>
        <p class="muted" style="margin:0 0 8px">Question ${i + 1} of ${insts.length}</p>
        <div class="card" id="q"></div>
        <div class="row" style="margin-top:12px"><span class="spacer"></span><button class="btn primary" id="act" disabled>Check</button></div>`;
      const box = view.querySelector('#q'), act = view.querySelector('#act');
      const refresh = () => { act.disabled = !checked && !isAnswered(inst); };
      render(box, inst, { mode: checked ? 'review' : 'answer', onChange: refresh });
      refresh();
      if (checked) act.textContent = i + 1 < insts.length ? 'Next →' : 'See results';
      act.onclick = () => {
        if (!checked) {
          checked = true;
          const ok = isCorrect(inst);
          results.push({ inst, ok });
          recordAnswer(inst.q.id, inst.q.d, ok);
          draw();
        } else if (i + 1 < insts.length) { i++; checked = false; draw(); }
        else done(results);
      };
    };
    draw();
  };

  const done = results => {
    const right = results.filter(r => r.ok).length;
    const byDom = {};
    for (const r of results) { const d = r.inst.q.d; byDom[d] ||= { r: 0, t: 0 }; byDom[d].t++; if (r.ok) byDom[d].r++; }
    view.innerHTML = `
      <h1>Quiz results</h1>
      <p class="big" style="margin:8px 0">${right}/${results.length} <span class="muted" style="font-size:18px">(${pct(right, results.length)}%)</span></p>
      <div class="card">${Object.entries(byDom).map(([d, s]) => `<div class="dom"><span class="name">${esc(domainName(d))}</span><span class="pct">${s.r}/${s.t}</span><div class="bar"><i style="width:${pct(s.r, s.t)}%"></i></div></div>`).join('')}</div>
      <div class="row" style="margin:14px 0"><button class="btn primary" id="again">New quiz</button></div>
      <h2>Review</h2><div id="rev"></div>`;
    const rev = view.querySelector('#rev');
    results.forEach((r, k) => { const c = document.createElement('div'); c.className = 'card'; c.style.marginBottom = '10px'; rev.appendChild(c); c.innerHTML = `<p class="muted" style="margin:0 0 6px">${k + 1}. ${r.ok ? '<span style="color:var(--good)">correct</span>' : '<span style="color:var(--bad)">incorrect</span>'}</p><div></div>`; render(c.lastChild, r.inst, { mode: 'review' }); });
    view.querySelector('#again').onclick = setup;
  };

  setup();
  loadExtra().then(x => { extra = x; if (x.length && view.querySelector('#dom')) setup(); });
}
