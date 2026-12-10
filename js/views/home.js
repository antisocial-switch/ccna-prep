import { DOMAINS, domainStats, exams, streakDays, labRecord, exportData, importData, resetAll, weakQuestionIds } from '../store.js';
import { LABS } from '../labs/index.js';
import { QUESTIONS } from '../data/questions.js';
import { esc, pct } from '../util.js';
import { learnSummary } from './learn.js';
import { mountDemo, EXPLAINERS } from './visual.js';

let stopDemo = null;

export function renderHome(view) {
  stopDemo?.(); stopDemo = null;
  const ds = domainStats();
  const ex = exams();
  const lastExam = ex[ex.length - 1];
  const labsDone = LABS.filter(l => labRecord(l.id)?.done).length;
  const weak = weakQuestionIds().length;
  const ls = learnSummary();

  // Weakest domain with at least some attempts, else first unattempted
  const ranked = DOMAINS.map(d => ({ ...d, p: ds[d.id].total ? ds[d.id].right / ds[d.id].total : -1 }))
    .sort((a, b) => a.p - b.p);
  const focus = ranked[0];

  view.innerHTML = `
    <div class="hero">
      <div class="hero-3d" id="hero3d"></div>
      <div class="hero-txt">
        <h1>CCNA 200-301 Prep</h1>
        <p class="sub">${streakDays()} day streak · ${QUESTIONS.length} questions · ${LABS.length} 3D CLI labs · ${EXPLAINERS.length} animated explainers</p>
        <div class="row"><a class="btn primary" href="#/visual">▶ How it works</a><a class="btn" href="#/labs">⌨ Open a lab</a></div>
      </div>
    </div>

    <div class="grid">
      <a class="card learn-hero" href="${ls.last ? `#/learn/${ls.last.mod}${ls.last.slide ? '/' + ls.last.slide : ''}` : ls.next ? `#/learn/${ls.next.id}` : '#/learn'}"><h3>☰ Learn</h3><p class="muted">${ls.last ? `Continue: <strong>${esc(ls.last.title)}</strong>${ls.last.topic ? ` · ${esc(ls.last.topic)}` : ''}` : ls.next ? `Start with <strong>${esc(ls.next.title)}</strong>` : 'All modules complete'}${ls.due.length ? `<br>🔁 ${ls.due.length} module${ls.due.length > 1 ? 's' : ''} due for review` : ''}</p><div class="bar"><i style="width:${pct(ls.done, ls.total)}%"></i></div><p class="muted" style="margin:6px 0 0">${ls.done}/${ls.total} modules completed</p></a>
      <a class="card" href="#/labs"><h3>⌨ CLI labs</h3><p class="muted">Configure and troubleshoot routers and switches on a simulated command line.</p><div class="bar"><i style="width:${pct(labsDone, LABS.length)}%"></i></div><p class="muted" style="margin:6px 0 0">${labsDone}/${LABS.length} completed</p></a>
      <a class="card" href="#/quiz"><h3>? Practice quiz</h3><p class="muted">Questions by domain with explanations.${weak ? ` <strong>${weak}</strong> to review.` : ''}</p></a>
      <a class="card" href="#/exam"><h3>⏱ Mock exam</h3><p class="muted">Timed, weighted like the real exam.</p>${lastExam ? `<p style="margin:6px 0 0">Last: <strong>${lastExam.score}/1000</strong> <span class="pill ${lastExam.score >= 825 ? 'good' : 'bad'}">${lastExam.score >= 825 ? 'pass' : 'below 825'}</span></p>` : ''}</a>
      <a class="card" href="#/subnet"><h3>/ Subnetting drills</h3><p class="muted">Network, broadcast, hosts, VLSM and wildcard masks.</p></a>
    </div>

    <h2>Progress by exam domain</h2>
    <div class="card">
      ${DOMAINS.map(d => {
        const s = ds[d.id]; const p = pct(s.right, s.total);
        return `<div class="dom"><span class="name">${d.id}.0 ${esc(d.name)} <span class="muted">· ${d.weight}%</span></span><span class="pct">${s.total ? p + '%' : '—'}</span><div class="bar"><i style="width:${p}%;background:${!s.total ? 'var(--line)' : p >= 80 ? 'var(--good)' : p >= 60 ? 'var(--warn)' : 'var(--bad)'}"></i></div></div>`;
      }).join('')}
      <p class="muted" style="margin:10px 0 0">Suggested focus: <a href="#/quiz/${focus.id}">${esc(focus.name)}</a></p>
    </div>

    ${ex.length ? `<h2>Mock exam history</h2><div class="card">${ex.slice(-8).reverse().map(e => `<div class="row" style="padding:4px 0"><span>${new Date(e.date).toLocaleDateString()}</span><span class="spacer"></span><span>${e.right}/${e.total}</span><strong>${e.score}</strong></div>`).join('')}</div>` : ''}

    <h2>Your data</h2>
    <p class="muted">Progress is saved in this browser only. Export it to move it to another device.</p>
    <div class="row">
      <button class="btn" id="exp">Export progress</button>
      <label class="btn">Import progress<input type="file" id="imp" accept=".json" hidden></label>
      <button class="btn" id="rst">Reset all progress</button>
    </div>`;

  stopDemo = mountDemo(view.querySelector('#hero3d'), 'ospf-p2p');
  view.querySelector('#exp').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([exportData()], { type: 'application/json' }));
    a.download = `ccna-progress-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };
  view.querySelector('#imp').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { importData(await f.text()); renderHome(view); } catch { alert('That file is not a valid progress export.'); }
  };
  view.querySelector('#rst').onclick = () => {
    if (confirm('Delete all saved progress on this device? This cannot be undone.')) { resetAll(); renderHome(view); }
  };
  return () => { stopDemo?.(); stopDemo = null; };
}
