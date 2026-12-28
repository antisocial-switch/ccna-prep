import { QUESTIONS } from '../data/questions.js';
import { loadExtra } from '../data/extra.js';
import { DOMAINS, domainName, recordAnswer, recordExam } from '../store.js';
import { prepare, render, isAnswered, isCorrect, questionKeys, reviewList, repaint, domRow, MARK } from './qrender.js';
import { esc, shuffle, pct } from '../util.js';
import { setNavGuard } from '../app.js';
import { askUser } from '../ui/ask.js';
import { pageHead, pixelText, icon } from '../ui/lab.js';

const FORMATS = [
  { id: 'full', name: 'Full exam', n: 100, min: 120, desc: '120 minutes, like the real exam' },
  { id: 'half', name: 'Half exam', n: 50, min: 60, desc: '60 minutes' },
  { id: 'quick', name: 'Quick check', n: 20, min: 25, desc: '25 minutes' },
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
  let fmt = FORMATS[0], strict = true, timer = null, stopRun = null, source = 'app', extra = [], gone = false;
  const bank = () => source === 'app' ? QUESTIONS : source === 'bank' ? extra : [...QUESTIONS, ...extra];

  const setup = () => {
    view.innerHTML = `${pageHead({ title: 'Mock exam', sub: 'Timed, with no feedback until the end. Questions are weighted like the CCNA 200-301 v1.1 blueprint.', art: 'exam.webp', ghost: 'EXAM' })}<div class="mx" id="mx"></div>`;
    window.scrollTo(0, 0);
    paint();
  };

  const paint = () => {
    repaint(view.querySelector('#mx'), `
      <div class="mx-f" role="group" aria-label="Exam length">${FORMATS.map(f => `<button type="button" class="${f === fmt ? 'on' : ''}" aria-pressed="${f === fmt}" data-f="${f.id}"><span class="mx-n">${f.n}</span><span class="mx-t"><strong>${f.name}</strong>${f.desc}</span></button>`).join('')}</div>
      <div class="mx-w" role="img" aria-label="Share of questions by domain: ${DOMAINS.map(d => `${esc(d.name)} ${d.weight}%`).join(', ')}">${DOMAINS.map(d => `<div style="--w:${d.weight}"><i></i><b>${d.weight}%</b><span>${esc(d.name)}</span></div>`).join('')}</div>
      <div class="mx-go">
        <label class="sw"><input type="checkbox" id="strict" ${strict ? 'checked' : ''}><span><strong>Cisco rules</strong>${strict ? 'No going back to earlier questions, as in the real exam' : 'Off: you can go back, flag questions and jump around'}</span></label>
        ${extra.length ? `<div class="srcs" id="src" role="group" aria-label="Question source">${[['app', 'App'], ['bank', 'Exam bank'], ['both', 'Both']].map(([k, name]) => `<button type="button" class="${k === source ? 'on' : ''}" aria-pressed="${k === source}" data-s="${k}">${name}</button>`).join('')}</div>` : ''}
        <button type="button" class="btn primary" id="go">Start ${fmt.name.toLowerCase()}${icon('arrow')}</button>
      </div>
      <p class="mx-note">The real exam also has simulation questions. Practise those in <a href="#/labs">CLI labs</a>, especially the troubleshooting ones. Cisco does not publish the pass mark; ${PASS} out of 1000 is the commonly quoted figure and is used here.</p>`);
    view.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { fmt = FORMATS.find(f => f.id === b.dataset.f); paint(); });
    view.querySelector('#strict').onchange = e => { strict = e.target.checked; paint(); };
    view.querySelectorAll('#src button').forEach(b => b.onclick = () => { source = b.dataset.s; paint(); });
    view.querySelector('#go').onclick = () => run(buildExam(fmt.n, bank()));
  };

  const run = insts => {
    let i = 0;
    const flagged = new Set();
    const begun = Date.now(), end = begun + fmt.min * 60000;
    const guard = e => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', guard);
    setNavGuard(() => askUser({ title: 'Leave the exam?', text: 'This attempt will be lost.', yes: 'Leave', no: 'Keep going' }));
    const stop = () => { clearInterval(timer); timer = null; window.removeEventListener('beforeunload', guard); setNavGuard(null); };
    stopRun = stop;

    const go = k => { i = k; draw(); window.scrollTo(0, 0); view.querySelector('#q').focus({ preventScroll: true }); };
    const submit = () => {
      const left = insts.filter(q => !isAnswered(q)).length;
      const parts = [left ? `${left} of ${insts.length} questions ${left === 1 ? 'is' : 'are'} not answered and will count as wrong.` : `All ${insts.length} questions are answered.`];
      if (flagged.size) parts.push(`${flagged.size} still flagged.`);
      askUser({ title: 'Finish the exam?', text: parts.join(' '), yes: 'Finish and see score', no: 'Keep going' }).then(ok => { if (ok && !gone && timer) finish(); });
    };

    const draw = () => {
      const inst = insts[i], last = i + 1 >= insts.length;
      const navCls = k => [isAnswered(insts[k]) ? 'ans' : '', k === i ? 'cur' : '', flagged.has(k) ? 'flag' : ''].join(' ');
      const navName = k => `Question ${k + 1}, ${isAnswered(insts[k]) ? 'answered' : 'not answered'}${flagged.has(k) ? ', flagged' : ''}`;
      const wide = window.matchMedia('(min-width:901px)').matches;
      view.innerHTML = `<div class="qx exam">
        <div class="qx-line" style="--p:${pct(i, insts.length)}%"></div>
        <aside class="qx-rail">
          <div class="qx-no">${pixelText(i + 1)}</div>
          <p class="qx-of">Question ${i + 1} of ${insts.length}</p>
          <p class="timer" id="tm" role="timer"></p>
          ${strict ? '' : `<details class="qnav-w" ${wide ? 'open' : ''}><summary>All questions</summary><div class="qnav">${insts.map((q, k) => `<button type="button" data-k="${k}" class="${navCls(k)}" aria-label="${navName(k)}" ${k === i ? 'aria-current="true"' : ''}>${k + 1}</button>`).join('')}</div><p class="qnav-key"><span class="ans">Answered</span><span class="flag">Flagged</span></p></details>`}
          <button type="button" class="btn small" id="finish">Finish exam</button>
        </aside>
        <section class="qx-main">
          <div class="qx-q" id="q" tabindex="-1"></div>
          <div class="qx-act">
            ${strict ? `<span class="qx-keys">${inst.q.type === 'd' ? 'Pick a match for every item' : `<kbd>A</kbd> to <kbd>${'ABCDEFGH'[inst.order.length - 1]}</kbd> choose, <kbd>Enter</kbd> goes on`}</span>` : `<button type="button" class="btn" id="prev" aria-label="Back" ${i === 0 ? 'disabled' : ''}>${MARK.back}<span>Back</span></button><button type="button" class="btn flagb" id="flag" aria-pressed="${flagged.has(i)}">${MARK.flag}<span></span></button><span class="spacer"></span>`}
            <button type="button" class="btn primary" id="next" disabled>${last ? 'Submit' : 'Next'}${icon('arrow')}</button>
          </div>
        </section></div>`;
      const nextBtn = view.querySelector('#next');
      const mine = view.querySelector(`.qnav [data-k="${i}"]`);
      const refresh = () => {
        nextBtn.disabled = strict && !isAnswered(inst);
        if (mine) { mine.className = navCls(i); mine.setAttribute('aria-label', navName(i)); }
      };
      render(view.querySelector('#q'), inst, { onChange: refresh });
      refresh(); tick();
      nextBtn.onclick = () => { if (!last) go(i + 1); else if (insts.every(isAnswered) && !flagged.size) finish(); else submit(); };
      view.querySelector('#finish').onclick = submit;
      if (!strict) {
        const fb = view.querySelector('#flag');
        const paintFlag = () => { fb.setAttribute('aria-pressed', flagged.has(i)); fb.lastChild.textContent = flagged.has(i) ? 'Flagged' : 'Flag'; };
        paintFlag();
        view.querySelector('#prev').onclick = () => go(i - 1);
        fb.onclick = () => { flagged.has(i) ? flagged.delete(i) : flagged.add(i); paintFlag(); refresh(); };
        view.querySelectorAll('.qnav button').forEach(b => b.onclick = () => go(+b.dataset.k));
        const box = view.querySelector('.qnav'); box.scrollTop = mine.offsetTop - box.offsetTop - box.clientHeight / 2 + 16;
      }
    };
    const tick = () => {
      const left = Math.max(0, end - Date.now());
      const el = view.querySelector('#tm');
      if (el) {
        const t = `${Math.floor(left / 60000)}:${String(Math.floor(left / 1000) % 60).padStart(2, '0')}`;
        el.innerHTML = `${t}<span> left</span>`; el.classList.toggle('low', left < 300000);
      }
      if (left <= 0) finish(true);
    };
    const finish = (timeUp = false) => {
      stop();
      const res = insts.map((inst, k) => ({ inst, n: k + 1, ok: isAnswered(inst) && isCorrect(inst) }));
      for (const r of res) if (isAnswered(r.inst)) recordAnswer(r.inst.q.id, r.inst.q.d, r.ok);
      const right = res.filter(r => r.ok).length;
      const score = Math.round(300 + 700 * right / res.length);
      const byDomain = {};
      for (const d of DOMAINS) { const rs = res.filter(r => r.inst.q.d === d.id); byDomain[d.id] = { r: rs.filter(x => x.ok).length, t: rs.length }; }
      const mins = Math.round((Date.now() - begun) / 60000);
      recordExam({ date: Date.now(), format: fmt.id, right, total: res.length, score, byDomain, mins });
      results(res, score, byDomain, mins, timeUp);
    };
    timer = setInterval(tick, 1000);
    draw();
    window.scrollTo(0, 0);
    view.querySelector('#q')?.focus({ preventScroll: true });
    return stop;
  };

  const results = (res, score, byDomain, mins, timeUp) => {
    const right = res.filter(r => r.ok).length, wrong = res.filter(r => !r.ok);
    const passed = score >= PASS, at = s => `${((s - 300) / 7).toFixed(2)}%`;
    view.innerHTML = `
      <div class="xr">
        <section class="xr-score"><h1>Exam result</h1>
          <p class="xr-n">${score}<span>/1000</span></p>
          <p class="xr-v"><strong class="pverd ${passed ? 'good' : 'bad'}">${passed ? MARK.yes : MARK.no}${passed ? 'Pass' : 'Not a pass yet'}</strong> ${passed ? `${score - PASS} points above` : `${PASS - score} points below`} the ${PASS} pass mark</p>
          <div class="xr-line" style="--s:${at(score)};--p:${at(PASS)}" aria-hidden="true"><i></i><b></b><span>300</span><span class="p">${PASS} pass</span><span>1000</span></div>
          <p class="muted">${right} of ${res.length} correct in ${mins < 1 ? 'under a minute' : `${mins} minute${mins === 1 ? '' : 's'}`}.${timeUp ? ' Time ran out, so the exam was submitted for you.' : ''}</p>
          <div class="row"><button type="button" class="btn primary" id="again">New exam${icon('arrow')}</button><a class="btn" href="#/quiz">Practise weak areas</a></div>
        </section>
        <section class="xr-dom"><h2>By domain</h2>${DOMAINS.map(d => domRow(`${d.id}.0 ${d.name}`, byDomain[d.id].r, byDomain[d.id].t, true)).join('')}</section>
      </div>
      <h2>${wrong.length ? `Review ${wrong.length} incorrect answer${wrong.length === 1 ? '' : 's'}` : 'Every answer was correct'}</h2><div id="rev"></div>`;
    if (wrong.length) reviewList(view.querySelector('#rev'), wrong.map(r => ({ ...r, note: `${domainName(r.inst.q.d)}${isAnswered(r.inst) ? '' : ', not answered'}` })), true);
    view.querySelector('#again').onclick = setup;
    window.scrollTo(0, 0);
  };

  const offKeys = questionKeys(view, '#next');
  setup();
  loadExtra().then(x => { extra = x; if (!gone && x.length && view.querySelector('#mx')) paint(); });
  return () => { gone = true; offKeys(); stopRun?.(); };
}
