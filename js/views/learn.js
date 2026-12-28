// Learn: course path with lessons, slide reader (laptop copy), progress memory, recaps and spaced review.
import { COURSES, MODULES, moduleById, LEARN_GAPS } from '../data/learn.js';
import { LEARN_MAP } from '../data/learnmap.js';
import { NOTES } from '../data/notes.js';
import { labById, guideById } from '../labs/index.js';
import { learnRec, markSlideSeen, markTopic, setLastLearn, lastLearn, recordLearnCheck, learnDue, domainName, DOMAINS, cpEvery, setCpEvery, recordCheckpoint, revisitList, cpStats, toggleCheckpoints } from '../store.js';
import { buildQuestion, showCheckpoint, cpSwitchHtml, wireCpSwitch, markOptions } from './checkpoint.js';
import { esc, pct } from '../util.js';
import { pageHead, pixelText, pixelBlocks, icon } from '../ui/lab.js';

// ---------- slide content loader (only present in the laptop / shared copy) ----------
const deckCache = {};
let slideIndex; // undefined = not checked, null = not available
function loadScript(src) {
  return new Promise(res => {
    const s = document.createElement('script');
    s.src = src; s.onload = () => res(true); s.onerror = () => { s.remove(); res(false); };
    document.head.appendChild(s);
  });
}
async function hasSlides() {
  if (slideIndex !== undefined) return !!slideIndex;
  slideIndex = (await loadScript('learn-content/index.js')) ? (window.__slideIndex || null) : null;
  return !!slideIndex;
}
window.__slides = (id, data) => { deckCache[id] = data; };
async function deck(id) {
  if (deckCache[id]) return deckCache[id];
  if (!(await hasSlides()) || !slideIndex[id]) return null;
  await loadScript(`learn-content/${id}.js`);
  return deckCache[id] || null;
}

// ---------- progress helpers ----------
const ORDER = MODULES.map(m => m.id);
const topicsOf = id => (LEARN_MAP[id]?.topics || []).filter(t => !/practice and (quiz|summary)|prepare for the exam/i.test(t.title));
const contentSlides = (d, t) => d.slides.filter(s => s.n > t.from && s.n <= t.to);
function progress(id, d) {
  const r = learnRec(id);
  const topics = topicsOf(id);
  if (!topics.length) return { pct: r?.done ? 100 : 0, done: !!r?.done };
  let doneTopics = 0;
  for (const t of topics) {
    const studied = r?.topics.includes(t.code);
    const slides = d ? contentSlides(d, t) : null;
    const seenAll = slides && slides.length && slides.every(s => r?.seen.includes(s.n));
    if (studied || seenAll) doneTopics++;
  }
  const p = Math.round(100 * (doneTopics / topics.length) * (r?.done ? 1 : 0.9));
  return { pct: r?.done ? Math.max(p, 100) : p, done: !!r?.done, doneTopics, total: topics.length };
}
// lightweight progress without loading decks (uses recorded seen ranges)
function quickProgress(id) {
  const r = learnRec(id);
  const topics = topicsOf(id);
  if (!r) return 0;
  if (r.done) return 100;
  if (!topics.length) return 0;
  let k = 0;
  for (const t of topics) {
    const range = []; for (let n = t.from + 1; n <= t.to; n++) range.push(n);
    if (r.topics.includes(t.code) || (range.length && range.every(n => r.seen.includes(n)))) k++;
  }
  return Math.round(90 * k / topics.length);
}
const prevModule = id => { const i = ORDER.indexOf(id); return i > 0 ? moduleById(ORDER[i - 1]) : null; };
const nextModule = id => { const i = ORDER.indexOf(id); return i >= 0 && i + 1 < ORDER.length ? moduleById(ORDER[i + 1]) : null; };
const modNum = m => m.num || (LEARN_MAP[m.id]?.title.match(/(Module|Week|Chapter)\s*(\d+)/i) || [])[0] || '';
const modTag = m => m.bp || domainName(m.d);

const unitNo = m => (modNum(m).match(/\d+/) || [''])[0];
const two = n => n && n.length < 2 ? '0' + n : n;
const isDue = r => !!(r?.done && r.due && r.due <= Date.now());
const courseOf = m => COURSES.find(c => c.id === m.course);
const slideCount = id => LEARN_MAP[id]?.count || 0;

// ================= Learn home =================
export function renderLearn(view) {
  const last = lastLearn();
  const lastMod = last && moduleById(last.mod);
  const due = learnDue().map(moduleById).filter(Boolean);
  const recent = MODULES.filter(m => learnRec(m.id)?.done).sort((a, b) => (learnRec(b.id).doneAt || 0) - (learnRec(a.id).doneAt || 0)).slice(0, 3);
  const nextUp = MODULES.find(m => !learnRec(m.id)?.done);
  const now = lastMod || nextUp;
  const revisit = revisitList(), st = cpStats();

  view.innerHTML = `
    ${pageHead({ title: 'Learn', art: 'learn.webp', ghost: 'LEARN', sub: 'Your course modules as lessons: explanations, <span id="slidesNote">slides</span>, a quick check to lock each one in, and the labs that go with it. You carry on where you stopped.' })}
    <div class="lx-top">
      ${now ? feature(now, lastMod ? last : null) : ''}
      <div class="lx-side">
        ${due.length ? `<section><h2>Due for review <span class="lx-count">${due.length}</span></h2><p class="muted">A 3-question check keeps these fresh.</p>${due.slice(0, 4).map(m => `<a class="lx-line" href="#/learn/${m.id}?check"><span>${esc(m.title)}</span><span class="muted">${esc(modNum(m))}</span></a>`).join('')}</section>`
        : recent.length ? `<section><h2>Remember</h2>${recent.map(m => `<a class="lx-line lx-line-2" href="#/learn/${m.id}"><span>${esc(m.title)}</span><span class="muted">${esc(m.points[0])}</span></a>`).join('')}</section>` : ''}
        <section>
          <div class="lx-side-h"><h2>Memory checks</h2><label>Ask me every <select id="cpEvery" aria-label="Checkpoint frequency">${[[3, '3 slides'], [5, '5 slides'], [8, '8 slides'], [0, 'never (off)']].map(([v, l]) => `<option value="${v}" ${cpEvery() === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
          <p class="muted">A question pops up about what you just read. Miss it and you can jump straight back to where it was explained.${st.t ? ` So far you remembered <strong>${st.r} of ${st.t}</strong>.` : ''}</p>
        </section>
        ${now && !due.length && !recent.length && !revisit.length ? `<section><h2>After this</h2>${ORDER.slice(ORDER.indexOf(now.id) + 1).map(moduleById).slice(0, 4).map(m => `<a class="lx-line" href="#/learn/${m.id}"><span>${esc(m.title)}</span><span class="muted">${esc(modNum(m))}</span></a>`).join('')}</section>` : ''}
        ${revisit.length ? `<section><h2>Revisit <span class="lx-count">${revisit.length}</span></h2><p class="muted">Places where you missed a memory check.</p>${revisit.slice(0, 6).map(s => s.mod
          ? `<a class="lx-line lx-line-2" href="#/learn/${s.mod}/${s.n}"><span>${esc(moduleById(s.mod)?.title || s.mod)}</span><span class="muted">${esc(s.label || 'slide ' + s.n)}</span></a>`
          : `<a class="lx-line lx-line-2" href="#/notes/${s.note}?sec=${s.sec}"><span>${esc(NOTES.find(n => n.id === s.note)?.title || s.note)}</span><span class="muted">${esc(s.label || '')}</span></a>`).join('')}</section>` : ''}
      </div>
    </div>
    <div class="lx-find">
      <label class="lx-search">${icon('search')}<input type="text" id="lsearch" placeholder="Search lessons, e.g. native VLAN" aria-label="Search lessons"></label>
      <div class="lx-jump" role="group" aria-label="Jump to a course">${COURSES.map(c => `<button class="btn small" data-course="${c.id}">${esc(c.short)}</button>`).join('')}</div>
    </div>
    <div id="lresults" aria-live="polite"></div>
    <div id="courses">${COURSES.map(courseHtml).join('')}</div>
    <section class="lx-notes">
      <div><h2>Exam topic notes</h2><p class="muted">Short revision summaries organised by CCNA exam domain.</p><a class="btn small" href="#/notes">Search all notes</a></div>
      <div class="lx-notes-list">${NOTES.map(n => `<a class="lx-line lx-line-2" href="#/notes/${n.id}"><span>${esc(n.title)}</span><span class="muted">${esc(domainName(n.d))}</span></a>`).join('')}</div>
    </section>`;

  view.querySelector('#cpEvery').onchange = e => setCpEvery(+e.target.value);
  view.querySelectorAll('[data-course]').forEach(b => b.onclick = () => view.querySelector('#course-' + b.dataset.course).scrollIntoView({ behavior: 'smooth' }));
  hasSlides().then(ok => { const el = view.querySelector('#slidesNote'); if (el) el.textContent = ok ? 'the full course slides with diagrams' : 'topic outlines'; });

  // search: module text always; slide text when available
  const input = view.querySelector('#lsearch'), out = view.querySelector('#lresults');
  let timer;
  input.oninput = () => { clearTimeout(timer); timer = setTimeout(() => search(input.value.trim()), 200); };
  async function search(term) {
    if (term.length < 2) { out.innerHTML = ''; return; }
    const t = term.toLowerCase(), hits = [];
    for (const m of MODULES) {
      const txt = [m.title, m.intro, ...m.points, ...m.terms.map(x => x.join(' '))].join(' ').toLowerCase();
      if (txt.includes(t)) hits.push({ href: `#/learn/${m.id}`, title: m.title, sub: 'Lesson overview' });
    }
    if (await hasSlides()) {
      if (Object.keys(slideIndex).some(id => !deckCache[id])) out.innerHTML = '<p class="muted">Searching the slides…</p>';
      for (const id of Object.keys(slideIndex)) {
        const d = await deck(id); if (!d) continue;
        for (const s of d.slides) {
          const txt = (s.title + ' ' + s.body.map(b => b.t || (b.table || []).flat().join(' ')).join(' ')).toLowerCase();
          if (txt.includes(t)) hits.push({ href: `#/learn/${id}/${s.n}`, title: `${moduleById(id)?.title || id}: ${slideTitle(id, s) || 'slide ' + s.n}`, sub: `Slide ${s.n}` });
          if (hits.length > 40) break;
        }
      }
    }
    if (input.value.trim() !== term) return; // a newer search is already running
    out.innerHTML = hits.length ? `<div class="lx-results">${hits.slice(0, 40).map(h => `<a class="lx-line" href="${h.href}"><span>${esc(h.title)}</span><span class="muted">${esc(h.sub)}</span></a>`).join('')}</div>` : '<p class="muted">No matches.</p>';
  }
}

// the module you are in (or should start with): one large panel
function feature(m, last) {
  const p = quickProgress(m.id), total = slideCount(m.id);
  const where = last ? [last.topic, last.slide ? `slide ${last.slide}${total ? ` of ${total}` : ''}` : ''].filter(Boolean).join(', ') : '';
  return `<a class="lx-now" href="#/learn/${m.id}${last?.slide ? '/' + last.slide : ''}">
    ${pixelBlocks(m.id.length + (+unitNo(m) || 1) * 7, 14, 8)}
    <span class="lx-now-no">${pixelText(two(unitNo(m)))}</span>
    <span class="lx-now-t"><span class="muted">${esc(courseOf(m).short)}, ${esc(modNum(m))}</span><strong>${esc(m.title)}</strong>${where ? `<span>${esc(where)}</span>` : ''}</span>
    <span class="lx-now-b"><span class="btn primary">${last ? 'Continue' : 'Start'} ${icon('arrow')}</span><span class="lx-now-p"><span class="bar"><i style="width:${p}%"></i></span><span>${p}% complete</span></span></span>
  </a>`;
}

function courseHtml(c) {
  const mods = MODULES.filter(m => m.course === c.id);
  const done = mods.filter(m => learnRec(m.id)?.done).length;
  const gap = g => { const no = (g.num.match(/\d+/) || [''])[0]; return `<div class="lx-row lx-gap"><span class="lx-no">${two(no)}</span><span class="lx-rt"><strong>${esc(g.num)}: ${esc(g.title.toLowerCase())}</strong><span class="muted">${esc(g.note)}</span></span></div>`; };
  return `<section class="lx-course" id="course-${c.id}">
    <header><h2><span>${esc(c.short)}</span>${esc(c.name)}</h2><p class="muted">${esc(c.year)}</p><div class="bar"><i style="width:${pct(done, mods.length)}%"></i></div><p>${done} of ${mods.length} complete</p></header>
    <div class="lx-rows">${mods.map(m => row(m) + (LEARN_GAPS[c.id] || []).filter(g => g.after === m.id).map(gap).join('')).join('')}</div>
  </section>`;
}
function row(m) {
  const p = quickProgress(m.id), r = learnRec(m.id);
  const state = isDue(r) ? '<span class="pill warn">Review</span>' : r?.done ? `<span class="lx-ok">${icon('check')}<span class="sr">Complete</span></span>` : p ? `<span class="lx-pc">${p}%</span>` : '';
  return `<a class="lx-row" href="#/learn/${m.id}" style="--p:${p}%"><span class="lx-no">${two(unitNo(m))}</span><span class="lx-rt"><strong>${esc(m.title)}</strong><span class="muted">${esc(modTag(m))}</span></span>${state}</a>`;
}

// ================= Module page =================
let readerCleanup = null;
export function renderModule(view, id, slideArg) {
  const m = moduleById(id);
  if (!m) { view.innerHTML = '<p>Lesson not found. <a href="#/learn">Back</a></p>'; return; }
  if (slideArg && /^\d+$/.test(slideArg)) { renderReader(view, m, +slideArg); return () => { readerCleanup?.(); readerCleanup = null; }; }
  const wantCheck = location.hash.includes('?check');

  let gone = false;
  const draw = async () => {
    const d = await deck(m.id);
    if (gone) return;
    const pr = progress(m.id, d);
    const r = learnRec(m.id);
    const prev = prevModule(m.id), next = nextModule(m.id);
    const topics = topicsOf(m.id).map(t => {
      const slides = d ? contentSlides(d, t) : [];
      const seen = slides.filter(s => r?.seen.includes(s.n)).length;
      return { ...t, slides, seen, done: r?.topics.includes(t.code) || (slides.length && seen === slides.length), to1: (slides.find(s => !r?.seen.includes(s.n)) || slides[0] || { n: t.from }).n };
    });
    const at = topics.find(t => !t.done);
    const cta = d && at ? `<a class="btn primary" href="#/learn/${m.id}/${at.to1}">${pr.pct || r?.seen.length ? 'Continue' : 'Start'}: ${esc(at.title)} ${icon('arrow')}</a>` : `<button class="btn primary" data-tocheck>${r?.done ? 'Take the check again' : 'Take the quick check'} ${icon('down')}</button>`;
    const practice = [
      ...m.labs.map(labById).filter(Boolean).map(l => [`#/lab/${l.id}`, l.kind === 'troubleshoot' ? 'Troubleshoot lab' : 'CLI lab', l.title]),
      ...(m.guides || []).map(guideById).filter(Boolean).map(g => [`#/guide/${g.id}`, 'Walkthrough', g.title]),
      ...m.notes.map(nid => NOTES.find(n => n.id === nid)).filter(Boolean).map(n => [`#/notes/${n.id}`, 'Exam notes', n.title]),
      [`#/quiz/${m.d}`, 'Quiz', `${domainName(m.d)} questions`],
    ];
    view.innerHTML = `
      <a class="lx-back" href="#/learn">${icon('arrow')} Learn</a>
      ${pageHead({ title: m.title, sub: esc(m.intro), ghost: two(unitNo(m)) || courseOf(m).short, extra: `<div class="lx-cta">${cta}</div>` })}
      <dl class="lx-facts">
        <div><dt>${esc(courseOf(m).short)}</dt><dd>${esc(modNum(m))}</dd></div>
        <div><dt>Exam area</dt><dd>${esc(modTag(m))}</dd></div>
        <div class="lx-fact-p"><dt>Progress</dt><dd>${pr.pct}%<span class="bar"><i style="width:${pr.pct}%"></i></span></dd></div>
        ${r?.check ? `<div><dt>Last check</dt><dd>${r.check.r} of ${r.check.t}</dd></div>` : ''}
        ${r?.done && r.due ? `<div class="${isDue(r) ? 'lx-now-due' : ''}"><dt>Next review</dt><dd>${isDue(r) ? 'Now' : new Date(r.due).toLocaleDateString()}</dd></div>` : ''}
      </dl>
      ${prev && learnRec(prev.id)?.done ? `<details class="lx-recap"><summary>Connects to what you learned in <strong>${esc(prev.title)}</strong></summary><ul>${prev.points.slice(0, 3).map(p => `<li>${esc(p)}</li>`).join('')}</ul></details>` : ''}

      <div class="lx-split">
        <section>
          <h2>Topics</h2>
          <div id="topics">${topics.length ? topics.map(t => `<div class="topic ${t.done ? 'done' : ''} ${t === at ? 'at' : ''}">
            <span class="lx-code">${esc(t.code)}</span>
            <div class="topic-t"><strong>${esc(t.title)}</strong>
              ${d ? `<span class="lx-ticks" aria-hidden="true">${t.slides.map(s => `<i class="${r?.seen.includes(s.n) ? 'seen' : ''}"></i>`).join('')}</span><span class="muted">${t.seen} of ${t.slides.length} slides read</span>` : ''}</div>
            ${t.done ? `<span class="lx-ok">${icon('check')}<span class="sr">Done</span></span>` : ''}
            ${d ? `<a class="btn small ${t === at ? 'primary' : ''}" href="#/learn/${m.id}/${t.to1}" aria-label="${t.seen ? (t.done ? 'Review' : 'Continue') : 'Start'} ${esc(t.title)}">${t.seen ? (t.done ? 'Review' : 'Continue') : 'Start'}</a>`
            : `<button class="btn small" data-topic="${esc(t.code)}" aria-pressed="${!!t.done}">${t.done ? 'Studied' : 'Mark studied'}</button>`}
          </div>`).join('') : '<p class="muted">No topic list for this module.</p>'}</div>
          ${d ? '' : '<p class="muted">The full course slides, with text and diagrams, are in the laptop app and in shared copies. This web version shows the explanations on this page.</p>'}
        </section>
        <section class="lx-points">
          <h2>Key points</h2>
          <ol>${m.points.map(p => `<li>${esc(p)}</li>`).join('')}</ol>
        </section>
      </div>

      <section class="lx-terms">
        <div><h2>Key terms</h2><p class="muted">Say the meaning in your head, then tap the term to check yourself.</p></div>
        <div class="terms">${m.terms.map(([t, def]) => `<button class="term-card" aria-expanded="false"><span class="tf">${esc(t)}</span><span class="tb">${esc(def)}</span></button>`).join('')}</div>
      </section>

      <section class="lx-check" id="check">
        ${pixelBlocks(m.title.length, 12, 8)}
        <h2>Quick check</h2>
        <div id="qc"></div>
      </section>

      <section class="lx-do">
        <h2>Practise this</h2>
        <div>${practice.map(([href, kind, title]) => `<a class="lx-line" href="${href}"><span class="muted">${kind}</span><span>${esc(title)}</span>${icon('arrow')}</a>`).join('')}</div>
      </section>

      <nav class="lx-pn" aria-label="Other modules">${prev ? `<a href="#/learn/${prev.id}"><span class="muted">Previous</span>${esc(prev.title)}</a>` : '<span></span>'}${next ? `<a href="#/learn/${next.id}"><span class="muted">Next</span>${esc(next.title)}</a>` : ''}</nav>`;

    const toCheck = view.querySelector('[data-tocheck]');
    if (toCheck) toCheck.onclick = () => view.querySelector('#check').scrollIntoView({ behavior: 'smooth' });
    view.querySelectorAll('[data-topic]').forEach(b => b.onclick = () => { const on = !learnRec(m.id)?.topics.includes(b.dataset.topic); markTopic(m.id, b.dataset.topic, on); setLastLearn({ mod: m.id, topic: b.dataset.topic }); draw(); });
    view.querySelectorAll('.term-card').forEach(b => b.onclick = () => b.setAttribute('aria-expanded', b.classList.toggle('flip')));
    quickCheck(view.querySelector('#qc'), m, draw);
    if (wantCheck) view.querySelector('#check').scrollIntoView({ behavior: 'smooth' });
  };
  setLastLearn({ mod: m.id, topic: lastLearn()?.mod === m.id ? lastLearn().topic : '' , slide: lastLearn()?.mod === m.id ? lastLearn().slide : null });
  draw();
  return () => { gone = true; };
}

function quickCheck(box, m, onDone) {
  let i = 0, right = 0, answered = false;
  const show = () => {
    if (i >= m.check.length) {
      recordLearnCheck(m.id, right, m.check.length, m.d);
      const r = learnRec(m.id), good = right / m.check.length >= 0.66;
      box.innerHTML = `<div class="qc-end"><p class="big">${right}/${m.check.length}</p><p>${good ? `Module marked complete. Next review: <strong>${new Date(r.due).toLocaleDateString()}</strong>.` : 'Not quite yet. Read the key points again; it will come back for review tomorrow.'}</p><button class="btn" id="again">Try again</button></div>`;
      const back = setTimeout(onDone, 1800);
      box.querySelector('#again').onclick = () => { clearTimeout(back); i = 0; right = 0; show(); };
      return;
    }
    const c = m.check[i];
    answered = false;
    box.innerHTML = `<div class="qc-q"><div><p class="muted">Question ${i + 1} of ${m.check.length}</p><p class="qc-stem">${esc(c.q)}</p></div><div><div class="opts">${c.o.map((o, k) => `<button class="opt" data-k="${k}"><span class="k">${'ABCD'[k]}</span><span>${esc(o)}</span></button>`).join('')}</div><div id="fb" aria-live="polite"></div></div></div>`;
    box.querySelectorAll('.opt').forEach(b => b.onclick = () => {
      if (answered) return; answered = true;
      const k = +b.dataset.k, ok = k === c.a;
      if (ok) right++;
      markOptions(box, c.a, k);
      box.querySelector('#fb').innerHTML = `<div class="ck-note ${ok ? 'good' : 'bad'}"><strong>${ok ? 'Correct.' : 'Not this one.'}</strong> ${esc(c.x || '')}</div><button class="btn primary" id="nx">${i + 1 < m.check.length ? 'Next question' : 'Finish'} ${icon('arrow')}</button>`;
      box.querySelector('#nx').onclick = () => { i++; show(); };
      box.querySelector('#nx').focus({ preventScroll: true });
    });
  };
  box.innerHTML = `<div class="qc-start"><p>${m.check.length} questions on this module. Score 2 or more to mark it complete; it then comes back for spaced review so you don't forget it.</p><button class="btn primary" id="go">Start quick check</button></div>`;
  box.querySelector('#go').onclick = show;
}

// ================= Slide reader =================
// Deck titles sometimes carry the topic name glued to the front ("Port numbersSocket Pairs"): show only the slide's own title.
function slideTitle(id, s) {
  const t = (s.title || '').replace(/\s+/g, ' ').trim(), map = LEARN_MAP[id];
  const names = [map?.title, ...(map?.topics || []).map(x => x.title)].filter(Boolean);
  for (const x of names) if (t.toLowerCase().startsWith(x.toLowerCase()) && /^[A-Z][A-Za-z]/.test(t.slice(x.length))) return t.slice(x.length);
  const glued = t.match(/^(Module \d+(?: ?: .*?[a-z])?|e?s|IPSec|.*?\b[A-Z]{2,}s|.*? \S*?[a-z]{2})(?=[A-Z][a-z])/);
  return glued && !/\b(Ether|Port|Auto|Trust|Web|Flex|Any|Salt|Open|Power|Java|Git)$/.test(glued[1]) ? t.slice(glued[1].length) : t;
}
async function renderReader(view, m, n) {
  let gone = false;
  readerCleanup = () => { gone = true; };
  const d = await deck(m.id);
  if (gone) return;
  if (!d) { location.hash = `#/learn/${m.id}`; return; }
  const slides = d.slides;
  let idx = Math.max(0, slides.findIndex(s => s.n === n));
  const topics = topicsOf(m.id);
  const topicFor = s => [...topics].reverse().find(t => s.n >= t.from && s.n <= t.to);
  const jumpTo = num => { idx = Math.max(0, slides.findIndex(x => x.n === num)); draw(); window.scrollTo(0, 0); };

  const draw = () => {
    const s = slides[idx];
    if (!learnRec(m.id)?.seen.includes(s.n) && s.kind !== 'section') fresh.push(s.n);
    markSlideSeen(m.id, s.n);
    const t = topicFor(s);
    setLastLearn({ mod: m.id, slide: s.n, topic: t ? `${t.code} ${t.title}` : '' });
    if (location.hash !== `#/learn/${m.id}/${s.n}`) history.replaceState(null, '', `#/learn/${m.id}/${s.n}`);
    const r = learnRec(m.id);
    const inTopic = t ? contentSlides(d, t) : [];
    const topicDone = t && inTopic.length && inTopic.every(x => r.seen.includes(x.n));
    const isLast = idx === slides.length - 1;
    const nextT = t && topics[topics.indexOf(t) + 1];
    const lab = s.kind === 'activity' ? guessLab(m, s) : null;

    const focused = view.contains(document.activeElement) ? document.activeElement.id : '';
    const title = slideTitle(m.id, s);
    // section openers, the cover and heading-only slides are shown as one large statement
    const cover = idx === 0 && !s.img.length;
    const opener = s.kind === 'section' || cover || (!s.body.length && !s.img.length);
    const code = (title.match(/^\d+\.\d+/) || [s.kind === 'section' && t && s.n === t.from ? t.code : ''])[0];
    const heading = title.replace(/^\d+\.\d+\s*/, '') || `Slide ${s.n}`;
    const body = cover ? '' : slideBody(s);
    const beside = s.img.length && body && !s.body.some(b => b.table && b.table[0].length > 2);

    view.innerHTML = `<div class="rd">
      <aside class="rd-rail">
        <a class="lx-back" href="#/learn/${m.id}">${icon('arrow')} ${esc(m.title)}</a>
        <nav aria-label="Topics">${topics.map(x => `<button data-n="${x.from}" ${x === t ? 'class="on" aria-current="true"' : ''}><span class="lx-code">${esc(x.code)}</span><span>${esc(x.title)}${x === t ? `<span class="lx-ticks" aria-hidden="true">${inTopic.map(y => `<i class="${y.n === s.n ? 'on' : r.seen.includes(y.n) ? 'seen' : ''}"></i>`).join('')}</span>` : ''}</span></button>`).join('')}</nav>
      </aside>
      <div class="rd-main">
        <div class="reader-top"><a class="lx-back" href="#/learn/${m.id}">${icon('arrow')} ${esc(m.title)}</a><span class="rd-topic">${t && !opener ? esc(`${t.code} ${t.title}`) : ''}</span>${cpSwitchHtml(!!cpEvery())}</div>
        <article class="slide ${opener ? 'section' : ''} ${beside ? 'beside' : ''}">
          ${opener ? `<header class="rd-open">${pixelBlocks(s.n * 3 + m.id.length, 16, 9)}${code ? `<div class="rd-ghost">${pixelText(code)}</div>` : ''}<h1>${esc(heading)}</h1><p>${cover ? esc(s.body.map(b => b.t || '').filter(Boolean).join(' ') || d.title) : s.kind === 'section' && inTopic.length ? `${inTopic.length} slide${inTopic.length > 1 ? 's' : ''} in this topic` : ''}</p></header>` : `<h1>${esc(heading)}</h1>`}
          ${body ? `<div class="slide-b">${body}</div>` : ''}
          ${s.img.length ? `<div class="slide-imgs">${s.img.map((src, k) => `<button class="fig" aria-label="Enlarge diagram${s.img.length > 1 ? ' ' + (k + 1) : ''}"><img src="${esc(src)}" alt="Diagram from the course slide"></button>`).join('')}</div>` : ''}
          ${s.kind === 'activity' ? `<p class="rd-try">${icon('labs')}<span>${lab ? `Practise this activity in the app: <a href="#/lab/${lab.id}">${esc(lab.title)}</a>` : 'Hands-on: try the related <a href="#/labs">CLI labs</a>.'}</span></p>` : ''}
          ${s.notes && s.notes.length > 120 ? `<details class="rd-notes"><summary>Instructor notes</summary><p>${esc(s.notes)}</p></details>` : ''}
        </article>
        ${topicDone && inTopic[inTopic.length - 1]?.n === s.n ? `<p class="done-banner">${icon('check')}<span>Topic complete: ${esc(t.title)}.${nextT ? ` Next up: <strong>${esc(nextT.title)}</strong>.` : ''}</span></p>` : ''}
        ${isLast ? `<p class="done-banner">${icon('check')}<span>End of the slides. <a href="#/learn/${m.id}?check">Take the quick check</a> to complete the module.</span></p>` : ''}
        <div class="reader-nav">
          <div class="bar" role="img" aria-label="${r.seen.length} of ${slides.length} slides read"><i style="width:${pct(r.seen.length, slides.length)}%"></i></div>
          <button class="btn" id="prev" aria-label="Previous slide" ${idx === 0 ? 'disabled' : ''}>${icon('arrow')}<span>Previous</span></button>
          <select id="jump" aria-label="Jump to topic">${t ? '' : `<option value="" selected disabled>${s.n < (topics[0]?.from || 0) ? 'Introduction' : 'Summary'}</option>`}${topics.map(x => `<option value="${x.from}" ${x === t ? 'selected' : ''}>${esc(x.code + ' ' + x.title)}</option>`).join('')}</select>
          <span class="rd-n"><strong>${s.n}</strong> of ${slides.length}</span>
          <button class="btn primary" id="next" aria-label="Next slide" ${isLast ? 'disabled' : ''}><span>Next</span>${icon('arrow')}</button>
        </div>
        <p class="rd-keys muted">Move with the left and right arrow keys, or swipe. ${s.img.length ? 'Select a diagram to enlarge it.' : ''}</p>
      </div></div>`;
    wireCpSwitch(view, () => { fresh.length = 0; return toggleCheckpoints(); });
    view.querySelector('#prev').onclick = () => go(-1);
    view.querySelector('#next').onclick = () => go(1);
    view.querySelector('#jump').onchange = e => jumpTo(+e.target.value);
    view.querySelectorAll('.rd-rail [data-n]').forEach(b => b.onclick = () => jumpTo(+b.dataset.n));
    view.querySelectorAll('.slide-imgs .fig').forEach(b => {
      const img = b.querySelector('img');
      b.onclick = () => zoom(img.src, b);
      // very wide diagrams need the full width, so they go under the text instead of beside it
      const fit = () => { if (img.naturalWidth > img.naturalHeight * 2.1 && img.naturalWidth > 420) b.closest('.slide').classList.remove('beside'); };
      if (img.complete) fit(); else img.onload = fit;
    });
    // keep keyboard focus on the same control after the page is redrawn
    if (focused === 'prev' || focused === 'next') (view.querySelector(`#${focused}:not(:disabled)`))?.focus({ preventScroll: true });
  };
  // memory checkpoints: after N newly-read slides, ask about them before moving on
  const fresh = [];
  const deckText = slides.map(sl => sl.body.map(b => b.t || '').join(' ')).join(' ');
  const sourcesFrom = ns => ns.flatMap(num => {
    const sl = slides.find(x => x.n === num); if (!sl || sl.kind === 'section' || sl.kind === 'activity') return [];
    const label = `slide ${sl.n}${sl.title ? ' · ' + slideTitle(m.id, sl) : ''}`;
    return [...sl.body.filter(b => b.t).map(b => ({ text: b.t, ref: sl.n, label })), ...sl.body.filter(b => b.table).map(b => ({ table: b.table, ref: sl.n, label }))];
  });
  const maybeCheck = then => {
    const every = cpEvery();
    if (!every || fresh.length < every) return then();
    const q = buildQuestion(sourcesFrom(fresh.splice(0)), deckText);
    if (!q) return then();
    showCheckpoint(q, {
      backLabel: `Take me back to slide ${q.ref}`,
      onDone: (ok, how) => { if (ok !== null) recordCheckpoint(ok, { mod: m.id, n: q.ref, label: q.label }); if (ok !== false || how === 'continue') then(); },
      onBack: ref => { jumpTo(ref); view.querySelector('.slide')?.classList.add('revisit'); },
    });
  };
  const go = k => {
    const ni = idx + k; if (ni < 0 || ni >= slides.length) return;
    const move = () => { idx = ni; draw(); window.scrollTo(0, 0); };
    if (k > 0 && !document.querySelector('.cp-overlay')) maybeCheck(move); else move();
  };
  const onKey = e => { if (e.target.closest?.('input,select,textarea') || e.altKey || e.ctrlKey || e.metaKey || document.querySelector('.cp-overlay,.zoom')) return; if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); };
  let sx = null;
  const ts = e => { sx = e.target.closest('.tbl,pre,.zoom') ? null : e.touches[0].clientX; }, te = e => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1); sx = null; };
  document.addEventListener('keydown', onKey);
  view.addEventListener('touchstart', ts, { passive: true });
  view.addEventListener('touchend', te);
  draw();
  readerCleanup = () => { document.removeEventListener('keydown', onKey); view.removeEventListener('touchstart', ts); view.removeEventListener('touchend', te); };
}

const PROMPT = /^(R\d|S\d|Router|Switch|[A-Z][\w-]*)(\([\w-]+\))?[#>]/;
// a CLI line: starts with a prompt, or with a command word and isn't a sentence about that command
const isCmd = t => PROMPT.test(t) || (/^(interface|ip |ipv6 |show |switchport|router |network |access-list|no |hostname|line |enable)/.test(t) && !/\s[-–]\s|[.:]$/.test(t.trim()) && t.trim().split(/\s+/).length < 10);
// several commands pasted into one line are split where the next prompt starts
const cmdLines = t => { const host = t.match(PROMPT)?.[1]; return t.replace(new RegExp(`\\s*((?:Router|Switch|[RS]\\d${host ? '|' + host : ''})(?:\\([\\w-]+\\))?[#>])`, 'g'), '\n$1').trim(); };
function slideBody(s) {
  let html = '', depth = -1, cmds = [];
  const flush = () => { if (cmds.length) html += `<pre class="cmd">${esc(cmds.join('\n'))}</pre>`; cmds = []; };
  const close = to => { while (depth > to) { html += '</ul>'; depth--; } };
  for (const b of s.body) {
    if (b.table) { flush(); close(-1); html += `<div class="tbl" tabindex="0" role="group" aria-label="Table"><table>${b.table.map((row, k) => `<tr>${row.map(c => `<${k ? 'td' : 'th'}>${esc(c)}</${k ? 'td' : 'th'}>`).join('')}</tr>`).join('')}</table></div>`; continue; }
    if (isCmd(b.t)) { close(-1); cmds.push(cmdLines(b.t)); continue; }
    flush();
    if (b.p) { close(-1); html += `<p class="lead">${esc(b.t)}</p>`; continue; }
    const lvl = Math.min(b.l, 3);
    while (depth < lvl) { html += '<ul>'; depth++; }
    close(lvl);
    html += `<li>${esc(b.t)}</li>`;
  }
  flush(); close(-1);
  return html;
}

function guessLab(m, s) {
  const t = s.title.toLowerCase();
  const labs = m.labs.map(labById).filter(Boolean);
  return labs.find(l => t.split(/\W+/).filter(w => w.length > 4).some(w => l.title.toLowerCase().includes(w))) || null;
}

function zoom(src, from) {
  const o = document.createElement('div');
  o.className = 'zoom';
  o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-label', 'Enlarged diagram');
  o.innerHTML = `<img src="${esc(src)}" alt="Enlarged diagram"><button class="btn">Close</button>`;
  const close = () => { o.remove(); from?.focus({ preventScroll: true }); };
  o.onclick = close;
  o.onkeydown = e => { if (e.key === 'Escape') close(); if (e.key === 'Tab') e.preventDefault(); };
  document.body.appendChild(o);
  o.querySelector('button').focus();
}

// Home dashboard helper
export function learnSummary() {
  const last = lastLearn();
  return { last: last && moduleById(last.mod) ? { ...last, title: moduleById(last.mod).title, pct: quickProgress(last.mod) } : null, due: learnDue().map(moduleById).filter(Boolean), next: MODULES.find(m => !learnRec(m.id)?.done), done: MODULES.filter(m => learnRec(m.id)?.done).length, total: MODULES.length };
}
export { DOMAINS };
