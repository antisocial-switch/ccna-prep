import { QUESTIONS } from '../data/questions.js';
import { loadExtra } from '../data/extra.js';
import { DOMAINS, domainName, recordAnswer, recordExam } from '../store.js';
import { prepare, render, isAnswered, isCorrect } from './qrender.js';
import { esc, shuffle, pct } from '../util.js';
import { setNavGuard } from '../app.js';

const FORMATS = [
  { id: 'full', name: 'Full exam', n: 100, min: 120, desc: '100 questions · 120 minutes, like the real exam' },
  { id: 'half', name: 'Half exam', n: 50, min: 60, desc: '50 questions · 60 minutes' },
  { id: 'quick', name: 'Quick check', n: 20, min: 25, desc: '20 questions · 25 minutes' },
];
export const PASS = 825;

function buildExam(n, BANK = QUESTIONS) {
  // weight by blueprint, then top up from any domain if a domain runs short
  const picked = [];
  for (const d of DOMAINS) {
    const want = Math.round(n * d.weight / 100);
    picked.push(...shuffle(BANK.filter(q => q.d === d.id)).slice(0, want));
  }
  const rest = shuffle(BANK.filter(q => !picked.includes(q)));
  while (picked.length < n && rest.length) picked.push(rest.pop());
  return shuffle(picked.slice(0, n)).map(prepare);
}

export function renderExam(view) {
  let fmt = FORMATS[0], strict = true, timer = null, stopRun = null, source = 'app', extra = [];
  const bank = () => source === 'app' ? QUESTIONS : source === 'bank' ? extra : [...QUESTIONS, ...extra];

  const setup = () => {
    view.innerHTML = `
      <h1>Mock exam</h1>
      <p class="sub">Weighted like the CCNA 200-301 v1.1 blueprint: Fundamentals 20%, Access 20%, IP Connectivity 25%, IP Services 10%, Security 15%, Automation 10%. No feedback until the end.</p>
      <div class="grid">${FORMATS.map(f => `<button class="card ${f === fmt ? '' : ''}" data-f="${f.id}" style="text-align:left;cursor:pointer;${f === fmt ? 'border-color:var(--accent)' : ''}"><h3>${f.name}</h3><p class="muted" style="margin:0">${f.desc}</p></button>`).join('')}</div>
      ${extra.length ? `<h3 style="margin-top:16px">Question source</h3><div class="tabs" id="src">${[['app', `App questions (${QUESTIONS.length})`], ['bank', `Exam bank (${extra.length})`], ['both', 'Both']].map(([k, n]) => `<button class="${k === source ? 'on' : ''}" data-s="${k}">${n}</button>`).join('')}</div>` : ''}
      <label class="row" style="margin:16px 0"><input type="checkbox" id="strict" ${strict ? 'checked' : ''}> <span><strong>Cisco rules</strong>: no going back to earlier questions (the real exam does not allow it)</span></label>
      <p class="muted">The real exam also includes simulation (lab) questions. Practise those in <a href="#/labs">CLI labs</a>, especially the troubleshooting ones. Cisco does not publish the pass mark; ${PASS}/1000 is the commonly quoted figure and is used here.</p>
      <button class="btn primary" id="go">Start exam</button>`;
    view.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { fmt = FORMATS.find(f => f.id === b.dataset.f); setup(); });
    view.querySelector('#strict').onchange = e => { strict = e.target.checked; };
    view.querySelectorAll('#src button').forEach(b => b.onclick = () => { source = b.dataset.s; setup(); });
    view.querySelector('#go').onclick = () => run(buildExam(fmt.n, bank()));
  };

  const run = insts => {
    let i = 0;
    const flagged = new Set();
    const end = Date.now() + fmt.min * 60000;
    const guard = e => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', guard);
    setNavGuard(() => confirm('Leave the exam? This attempt will be lost.'));
    const stop = () => { clearInterval(timer); timer = null; window.removeEventListener('beforeunload', guard); setNavGuard(null); };
    stopRun = stop;

    const draw = () => {
      const inst = insts[i];
      view.innerHTML = `
        <div class="row"><strong>Question ${i + 1} / ${insts.length}</strong><span class="spacer"></span><span class="timer" id="tm"></span></div>
        <div class="bar" style="margin:10px 0"><i style="width:${pct(i, insts.length)}%"></i></div>
        <div class="card" id="q"></div>
        <div class="row" style="margin-top:12px">
          ${strict ? '' : `<button class="btn" id="prev" ${i === 0 ? 'disabled' : ''}>← Back</button><button class="btn" id="flag">${flagged.has(i) ? '★ Flagged' : '☆ Flag'}</button>`}
          <span class="spacer"></span>
          <button class="btn" id="finish">Finish exam</button>
          <button class="btn primary" id="next" disabled>${i + 1 < insts.length ? 'Next →' : 'Submit'}</button>
        </div>
        ${strict ? '' : `<div class="qnav">${insts.map((q, k) => `<button data-k="${k}" class="${isAnswered(q) ? 'ans' : ''} ${k === i ? 'cur' : ''} ${flagged.has(k) ? 'flag' : ''}">${k + 1}</button>`).join('')}</div>`}`;
      const nextBtn = view.querySelector('#next');
      const refresh = () => { nextBtn.disabled = strict && !isAnswered(inst); };
      render(view.querySelector('#q'), inst, { onChange: refresh });
      refresh(); tick();
      nextBtn.onclick = () => { if (i + 1 < insts.length) { i++; draw(); } else finish(); };
      view.querySelector('#finish').onclick = () => { const left = insts.filter(q => !isAnswered(q)).length; if (confirm(left ? `${left} question(s) unanswered. Submit anyway?` : 'Submit the exam?')) finish(); };
      if (!strict) {
        view.querySelector('#prev').onclick = () => { i--; draw(); };
        view.querySelector('#flag').onclick = () => { flagged.has(i) ? flagged.delete(i) : flagged.add(i); draw(); };
        view.querySelectorAll('.qnav button').forEach(b => b.onclick = () => { i = +b.dataset.k; draw(); });
      }
    };
    const tick = () => {
      const left = Math.max(0, end - Date.now());
      const el = view.querySelector('#tm');
      if (el) { el.textContent = `⏱ ${Math.floor(left / 60000)}:${String(Math.floor(left / 1000) % 60).padStart(2, '0')}`; el.style.color = left < 300000 ? 'var(--bad)' : ''; }
      if (left <= 0) { alert('Time is up!'); finish(); }
    };
    const finish = () => {
      stop();
      const res = insts.map(inst => ({ inst, ok: isAnswered(inst) && isCorrect(inst) }));
      for (const r of res) if (isAnswered(r.inst)) recordAnswer(r.inst.q.id, r.inst.q.d, r.ok);
      const right = res.filter(r => r.ok).length;
      const score = Math.round(300 + 700 * right / res.length);
      const byDomain = {};
      for (const d of DOMAINS) { const rs = res.filter(r => r.inst.q.d === d.id); byDomain[d.id] = { r: rs.filter(x => x.ok).length, t: rs.length }; }
      recordExam({ date: Date.now(), format: fmt.id, right, total: res.length, score, byDomain, mins: Math.round((Date.now() - (end - fmt.min * 60000)) / 60000) });
      results(res, score, byDomain);
    };
    timer = setInterval(tick, 1000);
    draw();
    return stop;
  };

  const results = (res, score, byDomain) => {
    const right = res.filter(r => r.ok).length;
    const passed = score >= PASS;
    view.innerHTML = `
      <h1>Exam result</h1>
      <div class="card" style="text-align:center;padding:24px">
        <div class="big" style="font-size:46px;color:${passed ? 'var(--good)' : 'var(--bad)'}">${score}</div>
        <div class="muted">out of 1000 · ${right}/${res.length} correct · ${passed ? 'PASS' : `below the ~${PASS} pass mark`}</div>
      </div>
      <h2>By domain</h2>
      <div class="card">${DOMAINS.map(d => { const s = byDomain[d.id]; const p = pct(s.r, s.t); return `<div class="dom"><span class="name">${d.id}.0 ${esc(d.name)}</span><span class="pct">${s.r}/${s.t}</span><div class="bar"><i style="width:${p}%;background:${p >= 80 ? 'var(--good)' : p >= 60 ? 'var(--warn)' : 'var(--bad)'}"></i></div></div>`; }).join('')}</div>
      <div class="row" style="margin:14px 0"><button class="btn primary" id="again">New exam</button><a class="btn" href="#/quiz">Practise weak areas</a></div>
      <h2>Review incorrect answers (${res.length - right})</h2><div id="rev"></div>`;
    const rev = view.querySelector('#rev');
    res.filter(r => !r.ok).forEach(r => { const c = document.createElement('div'); c.className = 'card'; c.style.marginBottom = '10px'; c.innerHTML = `<p class="muted" style="margin:0 0 6px">${esc(domainName(r.inst.q.d))}${isAnswered(r.inst) ? '' : ' · not answered'}</p><div></div>`; rev.appendChild(c); render(c.lastChild, r.inst, { mode: 'review' }); });
    view.querySelector('#again').onclick = setup;
  };

  setup();
  loadExtra().then(x => { extra = x; if (x.length && view.querySelector('#go') && !timer) setup(); });
  return () => { stopRun?.(); };
}
