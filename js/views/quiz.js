import { QUESTIONS, questionById, generateQuestion, hasGenerator } from '../data/questions.js';
import { DOMAINS, domainName, recordAnswer, weakQuestionIds, questionRecord } from '../store.js';
import { prepare, render, isAnswered, isCorrect, questionKeys, reviewList, repaint, domRow } from './qrender.js';
import { esc, shuffle, pct } from '../util.js';
import { loadExtra } from '../data/extra.js';
import { pageHead, pixelText, icon } from '../ui/lab.js';

export function renderQuiz(view, preDomain) {
  let domain = preDomain && DOMAINS.some(d => d.id === preDomain) ? preDomain : 'all';
  let count = 10, mode = 'new', source = 'app', extra = [], gone = false;
  const all = () => source === 'app' ? QUESTIONS : source === 'bank' ? extra : [...QUESTIONS, ...extra];
  const byId = id => questionById(id) || extra.find(q => q.id === id);
  const canGen = () => domain === 'all' || hasGenerator(domain);

  const setup = () => {
    view.innerHTML = `${pageHead({ title: 'Practice quiz', sub: 'You get the answer and an explanation after every question. Wrong answers are saved for review.', art: 'quiz.webp', ghost: 'QUIZ' })}<div class="su" id="su"></div>`;
    window.scrollTo(0, 0);
    paint();
  };

  const paint = () => {
    const inDomain = q => domain === 'all' || q.d === domain;
    const weak = weakQuestionIds().filter(id => { const q = byId(id); return q && all().includes(q) && inDomain(q); });
    if ((mode === 'weak' && !weak.length) || (mode === 'gen' && !canGen())) mode = 'new';
    const pool = all().filter(inDomain);
    const n = mode === 'gen' ? count : Math.min(count, mode === 'weak' ? weak.length : pool.length);
    const rows = [['all', 'All domains', all()], ...DOMAINS.map(d => [d.id, d.name, all().filter(q => q.d === d.id)])];
    const modes = [['new', 'Mixed', 'Questions you have not seen come first'], ['weak', 'Review mistakes', weak.length ? `${weak.length} to go over again` : 'No mistakes to review here'], ...(canGen() ? [['gen', 'Generated drills', 'Fresh subnetting and routing questions']] : [])];
    repaint(view.querySelector('#su'), `
      <section class="su-list" aria-labelledby="su-d"><h2 id="su-d">Domain</h2>
        <div class="pickl" id="dom">${rows.map(([k, name, qs]) => { const fresh = qs.filter(q => !questionRecord(q.id)).length; return `<button type="button" class="${k === domain ? 'on' : ''}" aria-pressed="${k === domain}" data-k="${k}"><b>${k === 'all' ? '' : k}</b><span>${esc(name)}</span><i>${qs.length} questions, ${fresh} new</i></button>`; }).join('')}</div>
      </section>
      <section class="su-side">
        <h2 id="su-n">Questions</h2>
        <div class="nums" id="cnt" role="group" aria-labelledby="su-n">${[10, 20, 40].map(c => `<button type="button" class="${c === count ? 'on' : ''}" aria-pressed="${c === count}" data-n="${c}">${c}</button>`).join('')}</div>
        <h2 id="su-m">Mode</h2>
        <div class="modes" id="mode" role="group" aria-labelledby="su-m">${modes.map(([k, name, text]) => `<button type="button" class="${k === mode ? 'on' : ''}" aria-pressed="${k === mode}" data-m="${k}" ${k === 'weak' && !weak.length ? 'disabled' : ''}><span>${name}</span><small>${text}</small></button>`).join('')}</div>
        ${extra.length ? `<h2 id="su-s">Question source</h2><div class="srcs" id="src" role="group" aria-labelledby="su-s">${[['app', 'App'], ['bank', 'Exam bank'], ['both', 'Both']].map(([k, name]) => `<button type="button" class="${k === source ? 'on' : ''}" aria-pressed="${k === source}" data-s="${k}">${name}</button>`).join('')}</div>` : ''}
        <div class="su-go"><button type="button" class="btn primary" id="go" ${n ? '' : 'disabled'}>${n ? `Start ${n} question${n > 1 ? 's' : ''}` : 'No questions here'}${icon('arrow')}</button></div>
      </section>`);
    const on = (sel, fn) => view.querySelectorAll(sel).forEach(b => b.onclick = () => { fn(b.dataset); paint(); });
    on('#dom button', d => { domain = d.k; });
    on('#src button', d => { source = d.s; if (source === 'bank' && mode === 'gen') mode = 'new'; });
    on('#cnt button', d => { count = +d.n; });
    on('#mode button', d => { mode = d.m; });
    view.querySelector('#go').onclick = () => start(pool, weak);
  };

  const start = (pool, weak) => {
    let qs;
    if (mode === 'weak') qs = shuffle(weak.map(byId).filter(Boolean)).slice(0, count);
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
      const inst = insts[i], last = i + 1 >= insts.length;
      view.innerHTML = `<div class="qx">
        <div class="qx-line" style="--p:${pct(i + (checked ? 1 : 0), insts.length)}%"></div>
        <aside class="qx-rail">
          <div class="qx-no">${pixelText(i + 1)}</div>
          <p class="qx-of">Question ${i + 1} of ${insts.length}</p>
          <p class="qx-topic"><strong>${esc(domainName(inst.q.d))}</strong>${inst.q.t ? `<br>${esc(inst.q.t)}` : ''}</p>
          ${results.length ? `<p class="qx-tally">${results.filter(r => r.ok).length} of ${results.length} right so far</p>` : ''}
          <a class="btn small" href="#/quiz" id="quit">End quiz</a>
        </aside>
        <section class="qx-main">
          <div class="qx-q" id="q" tabindex="-1"></div>
          <div class="qx-act"><span class="qx-keys">${checked ? `<kbd>Enter</kbd> goes on` : inst.q.type === 'd' ? 'Pick a match for every item' : `<kbd>A</kbd> to <kbd>${'ABCDEFGH'[inst.order.length - 1]}</kbd> choose, <kbd>Enter</kbd> checks`}</span><button type="button" class="btn primary" id="act" disabled>${checked ? (last ? 'See results' : 'Next question') + icon('arrow') : 'Check answer'}</button></div>
        </section></div>`;
      const box = view.querySelector('#q'), act = view.querySelector('#act');
      const refresh = () => { act.disabled = !checked && !isAnswered(inst); };
      render(box, inst, { mode: checked ? 'review' : 'answer', onChange: refresh });
      refresh();
      view.querySelector('#quit').onclick = e => { e.preventDefault(); if (location.hash === '#/quiz') setup(); else location.hash = '#/quiz'; };
      act.onclick = () => {
        if (!checked) {
          checked = true;
          const ok = isCorrect(inst);
          results.push({ inst, ok });
          recordAnswer(inst.q.id, inst.q.d, ok);
          draw();
          view.querySelector('#act').focus({ preventScroll: true });
          view.querySelector('.explain')?.scrollIntoView({ block: 'nearest' });
        } else if (!last) { i++; checked = false; draw(); window.scrollTo(0, 0); view.querySelector('#q').focus({ preventScroll: true }); }
        else done(results);
      };
    };
    draw();
    window.scrollTo(0, 0);
    view.querySelector('#q').focus({ preventScroll: true });
  };

  const done = results => {
    const right = results.filter(r => r.ok).length;
    const byDom = {};
    for (const r of results) { const d = r.inst.q.d; byDom[d] ||= { r: 0, t: 0 }; byDom[d].t++; if (r.ok) byDom[d].r++; }
    view.innerHTML = `
      <div class="xr">
        <section class="xr-score"><h1>Quiz results</h1>
          <p class="xr-n">${right}<span>/${results.length}</span></p>
          <p class="xr-v">${pct(right, results.length)}% correct${right === results.length ? '. Nothing to review.' : `. ${results.length - right} saved for review.`}</p>
          <button type="button" class="btn primary" id="again">New quiz${icon('arrow')}</button>
        </section>
        <section class="xr-dom"><h2>By domain</h2>${Object.entries(byDom).map(([d, s]) => domRow(domainName(d), s.r, s.t)).join('')}</section>
      </div>
      <h2>Every question</h2><div id="rev"></div>`;
    reviewList(view.querySelector('#rev'), results.map((r, k) => ({ ...r, n: k + 1, note: domainName(r.inst.q.d) })));
    view.querySelector('#again').onclick = setup;
    window.scrollTo(0, 0);
  };

  const offKeys = questionKeys(view, '#act');
  setup();
  loadExtra().then(x => { extra = x; if (!gone && x.length && view.querySelector('#su')) paint(); });
  return () => { gone = true; offKeys(); };
}
