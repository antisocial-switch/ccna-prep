import { DOMAINS, domainStats, exams, streakDays, labRecord, questionRecord, subnetStats, exportData, importData, resetAll, weakQuestionIds } from '../store.js';
import { LABS, TRACKS } from '../labs/index.js';
import { QUESTIONS } from '../data/questions.js';
import { esc, pct } from '../util.js';
import { pixelText, pixelBlocks, icon } from '../ui/lab.js';
import { turntable } from '../ui/turntable.js';
import { learnSummary } from './learn.js';
import { EXPLAINERS } from './visual.js';
import { askUser, tellUser } from '../ui/ask.js';
import { cloudStatus, hosted, saveFile } from '../cloud.js';

const whereSaved = () => ({
  connecting: 'Loading the progress saved in your Claude account.',
  saved: 'Progress is saved in your Claude account, so it follows you to any device where you open this page. The laptop app keeps its own.',
  error: 'Progress is saved in this browser. It could not be saved to your Claude account just now.',
}[cloudStatus()] || 'Progress is saved in this browser only. Export it to move it to another device.');

const PASS = 825;
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
let stop = null;

// the last seven days, oldest first (the store keeps days as UTC dates)
function week() {
  const days = new Set(JSON.parse(exportData()).days || []);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(); d.setDate(d.getDate() - 6 + i);
    return { on: days.has(d.toISOString().slice(0, 10)), today: i === 6, name: d.toLocaleDateString('en', { weekday: 'long', timeZone: 'UTC' }) };
  });
}
const learnHref = s => `#/learn/${s.mod}${s.slide ? '/' + s.slide : ''}`;

// where the main button goes: the open lesson, else the next unfinished one
function resume(ls) {
  if (ls.last && (ls.last.pct < 100 || !ls.next)) return { href: learnHref(ls.last), title: ls.last.title, note: ls.last.topic || (ls.last.slide ? `Slide ${ls.last.slide}` : ''), verb: 'Continue', lead: 'Pick up where you stopped' };
  if (ls.next) return { href: `#/learn/${ls.next.id}`, title: ls.next.title, note: '', verb: ls.done || ls.last ? 'Next lesson' : 'Start learning', lead: ls.done || ls.last ? 'Your next lesson' : 'Your first lesson' };
  return { href: '#/learn', title: 'All modules complete', note: '', verb: 'Review lessons', lead: 'Learn' };
}

function heroHtml(s) {
  const { go, ls, wk, streak, lastExam, focus } = s;
  const fact = (href, name, val) => `<a href="${href}"><span>${name}</span><strong>${val}</strong></a>`;
  return `
  <section class="hm-hero" aria-label="Overview">
    <div class="hm-ghost" aria-hidden="true">${pixelBlocks(7, 16, 9)}<div class="hx-g1">${pixelText('200')}</div><div class="hx-g2">${pixelText('301')}</div></div>
    <h1><span>CCNA</span> <span>Prep</span></h1>
    <div class="hm-obj"><div class="tt" id="tt"><img src="icons/art/home.webp" alt="" width="640" height="640" draggable="false" fetchpriority="high" onerror="this.remove()"></div>
      <div class="tt-scale" aria-hidden="true">${'<i></i>'.repeat(24)}</div></div>

    <div class="hm-next">
      <p class="hx-lead">${go.lead}</p>
      <p class="hx-title">${esc(go.title)}</p>
      ${go.note ? `<p class="hx-note">${esc(go.note)}</p>` : ''}
      <div class="hm-act"><a class="btn primary" href="${go.href}">${go.verb}${icon('arrow')}</a><a class="btn" href="#/labs">Open a lab</a></div>
    </div>

    <div class="hm-streak">
      <p>${streak ? `<span class="dot${wk[6].on ? '' : ' off'}"></span>${streak} day streak` : 'No streak yet'}</p>
      <div class="hx-days" role="img" aria-label="Studied on ${plural(wk.filter(d => d.on).length, 'day')} of the last 7">${wk.map(d => `<span class="${d.on ? 'on' : ''}${d.today ? ' today' : ''}" title="${d.name}">${d.name[0]}</span>`).join('')}</div>
    </div>

    <div class="hm-facts">
      ${fact('#/learn', 'Modules done', `${ls.done}/${ls.total}`)}
      ${fact('#/labs', 'Labs done', `${s.labsDone}/${LABS.length}`)}
      ${fact('#/quiz', 'Questions tried', `${s.tried}/${QUESTIONS.length}`)}
      ${fact('#/exam', 'Last mock exam', lastExam ? `${lastExam.score}/1000` : 'Not taken')}
      ${fact(`#/quiz/${focus.id}`, 'Suggested focus', esc(focus.name))}
    </div>
    <button class="hm-down" type="button" aria-label="Go to your progress">${icon('down')}</button>
  </section>`;
}

function learnHtml({ ls, go }) {
  const p = pct(ls.done, ls.total);
  return `
  <section class="hm-learn" id="more" tabindex="-1" aria-labelledby="hm-l">
    <div class="hx-count"><h2 id="hm-l">Learn</h2><p class="hx-n">${ls.done}<span>/${ls.total}</span></p><p class="hx-cap">modules completed</p></div>
    <div class="hx-now">
      <p class="hx-lead">${go.lead}</p>
      <a class="hx-title" href="${go.href}">${esc(go.title)}</a>
      ${go.note ? `<p class="hx-note">${esc(go.note)}</p>` : ''}
      ${ls.last && go.href !== learnHref(ls.last) ? `<p class="hx-note">Last opened: <a href="${learnHref(ls.last)}">${esc(ls.last.title)}</a></p>` : ''}
    </div>
    <div class="hx-due">
      ${ls.due.length ? `<p class="hx-lead">${plural(ls.due.length, 'module')} due for review</p><ul>${ls.due.slice(0, 4).map(m => `<li><a href="#/learn/${m.id}">${esc(m.title)}</a></li>`).join('')}</ul>${ls.due.length > 4 ? `<a class="hx-more" href="#/learn">See all ${ls.due.length}</a>` : ''}`
      : `<p class="hx-lead">Reviews</p><p class="hx-note">${ls.done ? 'Nothing is due today.' : 'Finish a module and it comes back here for review, first after a day, then at longer gaps.'}</p>`}
    </div>
    <div class="hx-track" role="img" aria-label="${p}% of modules completed">${Array.from({ length: ls.total }, (_, i) => `<i${i < ls.done ? ' class="on"' : ''}></i>`).join('')}</div>
  </section>`;
}

function practiceHtml({ weak, lastExam, labsDone, tried, byTrack }) {
  const sub = subnetStats();
  const row = (href, art, name, text, data, extra = '') => `
    <li><a href="${href}"><span class="hx-name">${name}</span><span class="hx-text">${text}</span><span class="hx-data"><span>${data}</span>${extra}</span><span class="hx-pic"><img src="icons/art/${art}.webp" alt="" loading="lazy" onerror="this.remove()"></span>${icon('arrow')}</a></li>`;
  const meter = (a, b) => `<span class="bar"><i style="width:${pct(a, b)}%"></i></span>`;
  return `
  <section class="hm-practice" aria-labelledby="hm-p">
    <h2 id="hm-p">Practice</h2>
    <ul>
      ${row('#/labs', 'labs', 'CLI labs', 'Configure and troubleshoot routers and switches on a simulated command line.', `<strong>${labsDone}/${LABS.length}</strong> completed`, `${meter(labsDone, LABS.length)}<small>${byTrack.map(t => `${esc(t.name)} ${t.done}/${t.all}`).join(' · ')}</small>`)}
      ${row('#/quiz', 'quiz', 'Quiz', 'Questions by domain, each with an explanation.', weak ? `<strong>${weak}</strong> to review` : `<strong>${QUESTIONS.length}</strong> questions`, `<small>${tried ? `${tried} of ${QUESTIONS.length} tried` : 'None tried yet'}</small>`)}
      ${row('#/exam', 'exam', 'Mock exam', 'Timed, and weighted like the real exam.', lastExam ? `<strong>${lastExam.score}/1000</strong> last score` : `<strong>${PASS}</strong> to pass`, lastExam ? `<span class="pill ${lastExam.score >= PASS ? 'good' : 'bad'}">${lastExam.score >= PASS ? 'Pass' : `Below ${PASS}`}</span>` : '<small>Not taken yet</small>')}
      ${row('#/subnet', 'subnet', 'Subnetting', 'Network, broadcast, hosts, VLSM and wildcard masks.', sub.total ? `<strong>${pct(sub.right, sub.total)}%</strong> correct` : 'Unlimited drills', sub.total ? `<small>${sub.right} of ${sub.total} answers</small>` : '')}
      ${row('#/visual', 'visual', 'How it works', 'Animated 3D explanations of the main protocols.', `<strong>${EXPLAINERS.length}</strong> explainers`)}
    </ul>
  </section>`;
}

function domainsHtml({ ds, focus }) {
  const rows = DOMAINS.map(d => ({ ...d, t: ds[d.id].total, p: pct(ds[d.id].right, ds[d.id].total) }));
  const f = rows.find(d => d.id === focus.id);
  const tone = d => !d.t ? 'none' : d.p >= 80 ? 'good' : d.p >= 60 ? 'warn' : 'bad';
  return `
  <section class="hm-domains" aria-labelledby="hm-d">
    <div class="hx-focus">
      <h2 id="hm-d">Progress by exam domain</h2>
      <p class="hx-lead">Suggested focus</p>
      <p class="hx-title">${esc(f.name)}</p>
      <p class="hx-note">${f.t ? `Your lowest score so far, ${f.p}%.` : 'You have not answered anything here yet.'} It is ${f.weight}% of the exam.</p>
      <a class="btn" href="#/quiz/${f.id}">Practise this domain</a>
    </div>
    <div class="hx-chart">
      <div class="hx-cols${rows.some(d => d.t) ? '' : ' blank'}" aria-hidden="true">${rows.map(d => `<div style="flex-grow:${d.weight}"><span><i style="height:${d.p}%"></i></span><b>${d.id}.0</b></div>`).join('')}</div>
      <p class="hx-key">Column width is the exam weight. Fill is your score.</p>
      <ol>${rows.map(d => `<li><a href="#/quiz/${d.id}"><span class="hx-id">${d.id}.0</span><span class="hx-name">${esc(d.name)}</span><span class="hx-w">${d.weight}% of exam</span><strong class="${tone(d)}">${d.t ? d.p + '%' : 'No score'}</strong></a></li>`).join('')}</ol>
    </div>
  </section>`;
}

function historyHtml(ex) {
  if (!ex.length) return '';
  const day = t => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  return `
  <section class="hm-hist" aria-labelledby="hm-h">
    <div class="hx-top"><h2 id="hm-h">Mock exam history</h2><p class="hx-key">${PASS} to pass</p></div>
    <div class="hx-plot">
      <ol>${ex.slice(-8).map(e => `<li title="${new Date(e.date).toLocaleDateString()}"><span class="hx-col" style="--s:${e.score / 1000}"><i class="${e.score >= PASS ? 'ok' : ''}"><strong>${e.score}</strong></i></span><span class="hx-d">${day(e.date)}</span><span class="hx-r">${e.right}/${e.total}</span></li>`).join('')}</ol>
    </div>
  </section>`;
}

export function renderHome(view) {
  stop?.(); stop = null;
  const ds = domainStats(), ex = exams(), ls = learnSummary();
  const done = l => labRecord(l.id)?.done;
  // weakest domain with at least some attempts, else first unattempted
  const focus = DOMAINS.map(d => ({ ...d, p: ds[d.id].total ? ds[d.id].right / ds[d.id].total : -1 })).sort((a, b) => a.p - b.p)[0];
  const s = {
    ds, ls, focus, go: resume(ls), wk: week(), streak: streakDays(), lastExam: ex[ex.length - 1],
    labsDone: LABS.filter(done).length,
    byTrack: TRACKS.map(t => { const all = LABS.filter(l => l.track === t.id); return { name: t.name, all: all.length, done: all.filter(done).length }; }),
    tried: QUESTIONS.filter(q => questionRecord(q.id)).length,
    weak: weakQuestionIds().length,
  };

  view.innerHTML = `<div class="hm">${heroHtml(s)}<div class="hm-body">${learnHtml(s)}${practiceHtml(s)}${domainsHtml(s)}${historyHtml(ex)}
    <section class="hm-data" aria-labelledby="hm-x">
      <div><h2 id="hm-x">Your data</h2><p class="hx-note" id="where">${whereSaved()}</p></div>
      <div class="hx-acts">
        <button class="btn" id="exp">Export progress</button>
        <label class="btn">Import progress<input type="file" id="imp" accept=".json"></label>
        <button class="btn" id="rst">Reset all progress</button>
      </div>
    </section></div></div>`;

  const hero = view.querySelector('.hm-hero'), ticks = [...view.querySelectorAll('.tt-scale i')];
  const off = new AbortController();
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const mark = f => ticks.forEach((t, i) => t.classList.toggle('on', i === f));
  const stopTurn = turntable(view.querySelector('#tt'), 'icons/art/home-turn', { onReady: () => { hero.classList.add('can-turn'); mark(0); }, onFrame: mark });
  // the object and the lettering behind it drift apart a little as the mouse moves
  hero.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || calm.matches) return;
    const r = hero.getBoundingClientRect();
    hero.style.setProperty('--mx', ((e.clientX - r.left) / r.width * 2 - 1).toFixed(3));
    hero.style.setProperty('--my', ((e.clientY - r.top) / r.height * 2 - 1).toFixed(3));
  }, { signal: off.signal });
  hero.addEventListener('pointerleave', () => { hero.style.removeProperty('--mx'); hero.style.removeProperty('--my'); }, { signal: off.signal });
  document.addEventListener('cloud-status', () => { view.querySelector('#where').textContent = whereSaved(); }, { signal: off.signal });
  stop = () => { off.abort(); stopTurn(); };

  view.querySelector('.hm-down').onclick = () => {
    const to = view.querySelector('#more');
    to.scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth' });
    to.focus({ preventScroll: true });
  };
  view.querySelector('#exp').onclick = async () => {
    const r = await saveFile(`ccna-progress-${new Date().toISOString().slice(0, 10)}.json`, exportData());
    if (r === 'unavailable') tellUser('Could not save the file', 'This app cannot save files here. Open the page in a normal browser and try again.');
  };
  view.querySelector('#imp').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { importData(await f.text()); renderHome(view); } catch { tellUser('Nothing was imported', 'That file is not a CCNA Prep progress export.'); }
  };
  view.querySelector('#rst').onclick = async () => {
    if (await askUser({ title: 'Delete all progress?', text: `This deletes everything saved ${hosted() ? 'on this page, on all your devices' : 'on this device'}. It cannot be undone.`, yes: 'Delete it', no: 'Cancel' })) { resetAll(); renderHome(view); }
  };
  return () => { stop?.(); stop = null; };
}
