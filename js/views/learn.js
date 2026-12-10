// Learn: course path with lessons, slide reader (laptop copy), progress memory, recaps and spaced review.
import { COURSES, MODULES, moduleById } from '../data/learn.js';
import { LEARN_MAP } from '../data/learnmap.js';
import { NOTES } from '../data/notes.js';
import { labById } from '../labs/index.js';
import { learnRec, markSlideSeen, markTopic, setLastLearn, lastLearn, recordLearnCheck, learnDue, domainName, DOMAINS, cpEvery, setCpEvery, recordCheckpoint, revisitList, cpStats, toggleCheckpoints } from '../store.js';
import { buildQuestion, showCheckpoint, cpSwitchHtml, wireCpSwitch } from './checkpoint.js';
import { esc, md, pct } from '../util.js';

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
const topicsOf = id => (LEARN_MAP[id]?.topics || []).filter(t => !/practice and (quiz|summary)/i.test(t.title));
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
const modNum = m => (LEARN_MAP[m.id]?.title.match(/(Module|Week)\s*(\d+)/i) || [])[0] || '';

function ring(p, size = 44) {
  const r = (size - 6) / 2, c = 2 * Math.PI * r;
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-label="${p}% complete"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--panel2)" stroke-width="5"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${p >= 100 ? 'var(--good)' : 'var(--accent2)'}" stroke-width="5" stroke-dasharray="${c * p / 100} ${c}" stroke-linecap="round" transform="rotate(-90 ${size / 2} ${size / 2})"/><text x="50%" y="54%" text-anchor="middle" dominant-baseline="middle" font-size="11" fill="var(--text)">${p >= 100 ? '✓' : p + '%'}</text></svg>`;
}

// ================= Learn home =================
export function renderLearn(view) {
  const last = lastLearn();
  const lastMod = last && moduleById(last.mod);
  const due = learnDue().map(moduleById).filter(Boolean);
  const recent = MODULES.filter(m => learnRec(m.id)?.done).sort((a, b) => (learnRec(b.id).doneAt || 0) - (learnRec(a.id).doneAt || 0)).slice(0, 3);
  const nextUp = MODULES.find(m => !learnRec(m.id)?.done);

  view.innerHTML = `
    <h1>Learn</h1>
    <p class="sub">Your course modules as lessons: explanations, key points, ${'<span id="slidesNote">slides</span>'}, a quick check to lock it in, and links straight to the matching labs and notes. Progress is remembered, so you can carry on where you stopped.</p>
    <div class="grid" style="margin-bottom:8px">
      ${lastMod ? `<a class="card learn-hero" href="#/learn/${lastMod.id}${last.slide ? '/' + last.slide : ''}"><span class="pill">Continue</span><h3 style="margin-top:8px">${esc(lastMod.title)}</h3><p class="muted" style="margin:0">${esc(last.topic || modNum(lastMod))}${last.slide ? ` · slide ${last.slide}` : ''}</p><div class="bar" style="margin-top:10px"><i style="width:${quickProgress(lastMod.id)}%"></i></div></a>`
        : nextUp ? `<a class="card learn-hero" href="#/learn/${nextUp.id}"><span class="pill">Start here</span><h3 style="margin-top:8px">${esc(nextUp.title)}</h3><p class="muted" style="margin:0">${esc(modNum(nextUp))} · ${esc(COURSES.find(c => c.id === nextUp.course).short)}</p></a>` : ''}
      ${due.length ? `<div class="card"><h3>🔁 Due for review (${due.length})</h3><p class="muted" style="margin:0 0 8px">A 3-question check keeps these fresh.</p>${due.slice(0, 4).map(m => `<a class="row" style="padding:4px 0" href="#/learn/${m.id}?check"><span>${esc(m.title)}</span><span class="spacer"></span><span class="pill warn">review</span></a>`).join('')}</div>`
        : recent.length ? `<div class="card"><h3>🧠 Remember</h3>${recent.map(m => `<p style="margin:6px 0"><a href="#/learn/${m.id}">${esc(m.title)}</a><br><span class="muted" style="font-size:13px">${esc(m.points[0])}</span></p>`).join('')}</div>` : ''}
    </div>
    ${(() => {
      const rv = revisitList().slice(0, 6), st = cpStats();
      return `<div class="card" style="margin:10px 0">
        <div class="row"><h3 style="margin:0">🧠 Memory checks while reading</h3><span class="spacer"></span>
          <label class="muted" style="font-size:13px">Ask me every <select id="cpEvery" aria-label="Checkpoint frequency">${[[3, '3 slides'], [5, '5 slides'], [8, '8 slides'], [0, 'never (off)']].map(([v, l]) => `<option value="${v}" ${cpEvery() === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
        <p class="muted" style="margin:6px 0 0;font-size:13px">A question pops up about what you just read. Miss it and you can jump straight back to where it was explained.${st.t ? ` So far: <strong>${st.r}/${st.t}</strong> remembered.` : ''}</p>
        ${rv.length ? `<h3 style="margin:12px 0 4px">↩ Revisit (${revisitList().length})</h3>${rv.map(s => s.mod ? `<a class="row" style="padding:4px 0" href="#/learn/${s.mod}/${s.n}"><span>${esc(moduleById(s.mod)?.title || s.mod)}</span><span class="spacer"></span><span class="muted" style="font-size:12.5px">${esc(s.label || 'slide ' + s.n)}</span></a>` : `<a class="row" style="padding:4px 0" href="#/notes/${s.note}?sec=${s.sec}"><span>${esc(NOTES.find(n => n.id === s.note)?.title || s.note)}</span><span class="spacer"></span><span class="muted" style="font-size:12.5px">${esc(s.label || '')}</span></a>`).join('')}` : ''}
      </div>`;
    })()}
    <input type="text" id="lsearch" placeholder="Search lessons${'…'} (e.g. native VLAN, PAT, DR election)" style="width:100%;max-width:560px;margin:10px 0" aria-label="Search lessons">
    <div id="lresults"></div>
    <div id="courses"></div>
    <h2>Exam topic notes</h2>
    <p class="muted">Short revision summaries organised by CCNA exam domain.</p>
    <div class="grid">${NOTES.map(n => `<a class="card" href="#/notes/${n.id}" style="padding:12px 14px"><strong>${esc(n.title)}</strong><br><span class="muted" style="font-size:13px">${esc(domainName(n.d))}</span></a>`).join('')}</div>`;

  view.querySelector('#courses').innerHTML = COURSES.map(c => {
    const mods = MODULES.filter(m => m.course === c.id);
    const done = mods.filter(m => learnRec(m.id)?.done).length;
    return `<h2>${esc(c.name)} <span class="muted" style="font-size:14px;font-weight:400">· ${esc(c.year)} · ${done}/${mods.length} done</span></h2>
      <div class="grid">${mods.map(m => {
        const p = quickProgress(m.id), r = learnRec(m.id);
        return `<a class="card mod-card" href="#/learn/${m.id}"><div class="row" style="flex-wrap:nowrap;align-items:flex-start">${ring(p)}<div style="min-width:0"><span class="muted" style="font-size:12px">${esc(modNum(m))}</span><h3 style="margin:2px 0 4px">${esc(m.title)}</h3><span class="pill">${esc(domainName(m.d))}</span>${r?.done && r.due <= Date.now() ? ' <span class="pill warn">review</span>' : ''}</div></div></a>`;
      }).join('')}</div>`;
  }).join('');

  view.querySelector('#cpEvery').onchange = e => setCpEvery(+e.target.value);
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
      for (const id of Object.keys(slideIndex)) {
        const d = await deck(id); if (!d) continue;
        for (const s of d.slides) {
          const txt = (s.title + ' ' + s.body.map(b => b.t || (b.table || []).flat().join(' ')).join(' ')).toLowerCase();
          if (txt.includes(t)) hits.push({ href: `#/learn/${id}/${s.n}`, title: `${moduleById(id)?.title || id}: ${s.title || 'slide ' + s.n}`, sub: `Slide ${s.n}` });
          if (hits.length > 40) break;
        }
      }
    }
    out.innerHTML = hits.length ? `<div class="card" style="margin-bottom:14px">${hits.slice(0, 40).map(h => `<a class="row" style="padding:5px 0;border-bottom:1px solid var(--line)" href="${h.href}"><span>${esc(h.title)}</span><span class="spacer"></span><span class="muted" style="font-size:12px">${esc(h.sub)}</span></a>`).join('')}</div>` : '<p class="muted">No matches.</p>';
  }
}

// ================= Module page =================
let readerCleanup = null;
export function renderModule(view, id, slideArg) {
  const m = moduleById(id);
  if (!m) { view.innerHTML = '<p>Lesson not found. <a href="#/learn">Back</a></p>'; return; }
  if (slideArg && /^\d+$/.test(slideArg)) { renderReader(view, m, +slideArg); return () => { readerCleanup?.(); readerCleanup = null; }; }
  const wantCheck = location.hash.includes('?check');

  const draw = async () => {
    const d = await deck(m.id);
    const pr = progress(m.id, d);
    const r = learnRec(m.id);
    const prev = prevModule(m.id), next = nextModule(m.id);
    const topics = topicsOf(m.id);
    view.innerHTML = `
      <p style="margin:0 0 6px"><a href="#/learn">← Learn</a></p>
      <div class="row" style="flex-wrap:nowrap;align-items:center">${ring(pr.pct, 54)}<div><span class="muted">${esc(COURSES.find(c => c.id === m.course).short)} · ${esc(modNum(m))}</span><h1 style="margin:0">${esc(m.title)}</h1></div></div>
      <div class="row" style="margin:8px 0 16px"><span class="pill">${esc(domainName(m.d))}</span>${r?.done ? '<span class="pill good">✓ completed</span>' : ''}${r?.check ? `<span class="pill">last check ${r.check.r}/${r.check.t}</span>` : ''}${r?.done && r.due ? `<span class="pill ${r.due <= Date.now() ? 'warn' : ''}">next review ${r.due <= Date.now() ? 'now' : new Date(r.due).toLocaleDateString()}</span>` : ''}</div>

      ${prev && learnRec(prev.id)?.done ? `<details class="card recap"><summary><strong>🔗 Connects to what you learned in ${esc(prev.title)}</strong></summary><ul>${prev.points.slice(0, 3).map(p => `<li>${esc(p)}</li>`).join('')}</ul></details>` : ''}

      <div class="card"><h3>Overview</h3><p style="margin:0">${esc(m.intro)}</p></div>

      <h2>Topics</h2>
      <div id="topics">${topics.length ? topics.map(t => {
        const slides = d ? contentSlides(d, t) : [];
        const seen = slides.filter(s => r?.seen.includes(s.n)).length;
        const done = r?.topics.includes(t.code) || (slides.length && seen === slides.length);
        return `<div class="topic ${done ? 'done' : ''}">
          <span class="tck">${done ? '✓' : '○'}</span>
          <div style="flex:1;min-width:0"><strong>${esc(t.code)}  ${esc(t.title)}</strong><br>
          <span class="muted" style="font-size:13px">${d ? `${seen}/${slides.length} slides` : 'Outline only in the web version'}</span></div>
          ${d ? `<a class="btn small ${done ? '' : 'primary'}" href="#/learn/${m.id}/${(slides.find(s => !r?.seen.includes(s.n)) || slides[0] || { n: t.from }).n}">${seen ? (done ? 'Review' : 'Continue') : 'Start'}</a>`
            : `<button class="btn small" data-topic="${esc(t.code)}">${done ? 'Studied ✓' : 'Mark studied'}</button>`}
        </div>`;
      }).join('') : '<p class="muted">No topic list for this module.</p>'}</div>
      ${d ? '' : '<p class="muted" style="font-size:13px">The full course slides (text + diagrams) are in the laptop app and in shared copies. This web version shows the explanations below.</p>'}

      <h2>Key points</h2>
      <div class="card"><ol class="kp">${m.points.map(p => `<li>${esc(p)}</li>`).join('')}</ol></div>

      <h2>Key terms</h2>
      <div class="terms">${m.terms.map(([t, def]) => `<button class="term-card" aria-label="${esc(t)}"><span class="tf">${esc(t)}</span><span class="tb">${esc(def)}</span></button>`).join('')}</div>
      <p class="muted" style="font-size:13px;margin-top:4px">Tap a term to reveal its meaning.</p>

      <h2 id="check">Quick check</h2>
      <div class="card" id="qc"></div>

      <h2>Practise this</h2>
      <div class="grid">
        ${m.labs.map(labById).filter(Boolean).map(l => `<a class="card" href="#/lab/${l.id}"><span class="pill ${l.kind === 'troubleshoot' ? 'warn' : ''}">${l.kind === 'troubleshoot' ? 'Troubleshoot lab' : 'CLI lab'}</span><h3 style="margin-top:6px">${esc(l.title)}</h3></a>`).join('')}
        ${m.notes.map(nid => NOTES.find(n => n.id === nid)).filter(Boolean).map(n => `<a class="card" href="#/notes/${n.id}"><span class="pill">Exam notes</span><h3 style="margin-top:6px">${esc(n.title)}</h3></a>`).join('')}
        <a class="card" href="#/quiz/${m.d}"><span class="pill">Quiz</span><h3 style="margin-top:6px">${esc(domainName(m.d))} questions</h3></a>
      </div>

      <div class="row" style="margin-top:24px">${prev ? `<a class="btn" href="#/learn/${prev.id}">← ${esc(prev.title)}</a>` : ''}<span class="spacer"></span>${next ? `<a class="btn" href="#/learn/${next.id}">${esc(next.title)} →</a>` : ''}</div>`;

    view.querySelectorAll('[data-topic]').forEach(b => b.onclick = () => { const on = !learnRec(m.id)?.topics.includes(b.dataset.topic); markTopic(m.id, b.dataset.topic, on); setLastLearn({ mod: m.id, topic: b.dataset.topic }); draw(); });
    view.querySelectorAll('.term-card').forEach(b => b.onclick = () => b.classList.toggle('flip'));
    quickCheck(view.querySelector('#qc'), m, draw);
    if (wantCheck) view.querySelector('#check').scrollIntoView({ behavior: 'smooth' });
  };
  setLastLearn({ mod: m.id, topic: lastLearn()?.mod === m.id ? lastLearn().topic : '' , slide: lastLearn()?.mod === m.id ? lastLearn().slide : null });
  draw();
}

function quickCheck(box, m, onDone) {
  let i = 0, right = 0, answered = false;
  const show = () => {
    if (i >= m.check.length) {
      recordLearnCheck(m.id, right, m.check.length, m.d);
      const r = learnRec(m.id);
      box.innerHTML = `<p class="big" style="margin:0">${right}/${m.check.length}</p><p>${right / m.check.length >= 0.66 ? `Nice: module marked complete. Next review: <strong>${new Date(r.due).toLocaleDateString()}</strong>.` : 'Not quite yet. Read the key points again; it will come back for review tomorrow.'}</p><button class="btn" id="again">Try again</button>`;
      box.querySelector('#again').onclick = () => { i = 0; right = 0; show(); };
      setTimeout(onDone, 1800);
      return;
    }
    const c = m.check[i];
    answered = false;
    box.innerHTML = `<p class="muted" style="margin:0 0 6px">Question ${i + 1} of ${m.check.length}</p><p style="margin:0 0 10px"><strong>${esc(c.q)}</strong></p><div class="opts">${c.o.map((o, k) => `<button class="opt" data-k="${k}"><span class="k">${'ABCD'[k]}.</span><span>${esc(o)}</span></button>`).join('')}</div><div id="fb"></div>`;
    box.querySelectorAll('.opt').forEach(b => b.onclick = () => {
      if (answered) return; answered = true;
      const k = +b.dataset.k, ok = k === c.a;
      if (ok) right++;
      box.querySelectorAll('.opt').forEach(x => { const xk = +x.dataset.k; if (xk === c.a) x.classList.add('right'); else if (xk === k) x.classList.add('wrong'); });
      box.querySelector('#fb').innerHTML = `${c.x ? `<div class="explain">${esc(c.x)}</div>` : ''}<div class="row" style="margin-top:10px"><span class="spacer"></span><button class="btn primary" id="nx">${i + 1 < m.check.length ? 'Next' : 'Finish'}</button></div>`;
      box.querySelector('#nx').onclick = () => { i++; show(); };
    });
  };
  box.innerHTML = `<p style="margin:0 0 10px">${m.check.length} questions on this module. Score 2 or more to mark it complete; it then comes back for spaced review so you don't forget it.</p><button class="btn primary" id="go">Start quick check</button>`;
  box.querySelector('#go').onclick = show;
}

// ================= Slide reader =================
async function renderReader(view, m, n) {
  const d = await deck(m.id);
  if (!d) { location.hash = `#/learn/${m.id}`; return; }
  const slides = d.slides;
  let idx = Math.max(0, slides.findIndex(s => s.n === n));
  const topics = topicsOf(m.id);
  const topicFor = s => [...topics].reverse().find(t => s.n >= t.from && s.n <= t.to);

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

    view.innerHTML = `
      <div class="row reader-top"><a href="#/learn/${m.id}">← ${esc(m.title)}</a><span class="spacer"></span>${cpSwitchHtml(!!cpEvery())}<span class="muted">${s.n} / ${slides.length}</span></div>
      <div class="bar" style="margin:8px 0 12px"><i style="width:${pct(r.seen.length, slides.length)}%"></i></div>
      ${t ? `<p class="muted" style="margin:0 0 6px;font-size:13px">${esc(t.code)} ${esc(t.title)}</p>` : ''}
      <article class="slide card ${s.kind === 'section' ? 'section' : ''}">
        <h2 style="margin-top:0">${esc(s.title || (s.kind === 'section' ? '' : 'Slide ' + s.n))}</h2>
        ${slideBody(s)}
        ${s.img.length ? `<div class="slide-imgs">${s.img.map(src => `<img src="${esc(src)}" alt="Diagram from the course slide" loading="lazy">`).join('')}</div>` : ''}
        ${lab ? `<div class="hint" style="margin-top:12px">🧪 Practise this activity in the app: <a href="#/lab/${lab.id}">${esc(lab.title)}</a></div>` : s.kind === 'activity' ? `<div class="hint" style="margin-top:12px">🧪 Hands-on: try the related <a href="#/labs">CLI labs</a>.</div>` : ''}
        ${s.notes && s.notes.length > 120 ? `<details style="margin-top:12px"><summary class="muted">Instructor notes</summary><p style="white-space:pre-wrap;font-size:14px">${esc(s.notes)}</p></details>` : ''}
      </article>
      ${topicDone && inTopic[inTopic.length - 1]?.n === s.n ? `<div class="card done-banner">✓ Topic complete: ${esc(t.title)}${nextT ? `. Next up: <strong>${esc(nextT.title)}</strong>` : ''}</div>` : ''}
      ${isLast ? `<div class="card done-banner">🎉 End of the slides. <a href="#/learn/${m.id}?check">Take the quick check</a> to complete the module.</div>` : ''}
      <div class="row reader-nav">
        <button class="btn" id="prev" ${idx === 0 ? 'disabled' : ''}>← Prev</button>
        <select id="jump" aria-label="Jump to topic">${topics.map(x => `<option value="${x.from}" ${x === t ? 'selected' : ''}>${esc(x.code + ' ' + x.title)}</option>`).join('')}</select>
        <button class="btn primary" id="next" ${isLast ? 'disabled' : ''}>Next →</button>
      </div>
      <p class="muted" style="font-size:12.5px;text-align:center">← → keys or swipe to move · tap an image to enlarge</p>`;
    wireCpSwitch(view, () => { fresh.length = 0; return toggleCheckpoints(); });
    view.querySelector('#prev').onclick = () => go(-1);
    view.querySelector('#next').onclick = () => go(1);
    view.querySelector('#jump').onchange = e => { idx = Math.max(0, slides.findIndex(x => x.n === +e.target.value)); draw(); window.scrollTo(0, 0); };
    view.querySelectorAll('.slide-imgs img').forEach(img => img.onclick = () => zoom(img.src));
  };
  // memory checkpoints: after N newly-read slides, ask about them before moving on
  const fresh = [];
  const deckText = slides.map(sl => sl.body.map(b => b.t || '').join(' ')).join(' ');
  const sourcesFrom = ns => ns.flatMap(num => {
    const sl = slides.find(x => x.n === num); if (!sl || sl.kind === 'section' || sl.kind === 'activity') return [];
    const label = `slide ${sl.n}${sl.title ? ' · ' + sl.title : ''}`;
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
      onBack: ref => { idx = Math.max(0, slides.findIndex(x => x.n === ref)); draw(); window.scrollTo(0, 0); view.querySelector('.slide')?.classList.add('revisit'); },
    });
  };
  const go = k => {
    const ni = idx + k; if (ni < 0 || ni >= slides.length) return;
    const move = () => { idx = ni; draw(); window.scrollTo(0, 0); };
    if (k > 0 && !document.querySelector('.cp-overlay')) maybeCheck(move); else move();
  };
  const onKey = e => { if (e.target.closest('input,select,textarea')) return; if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); };
  let sx = null;
  const ts = e => { sx = e.touches[0].clientX; }, te = e => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1); sx = null; };
  document.addEventListener('keydown', onKey);
  view.addEventListener('touchstart', ts, { passive: true });
  view.addEventListener('touchend', te);
  draw();
  readerCleanup = () => document.removeEventListener('keydown', onKey);
}

function slideBody(s) {
  let html = '', depth = -1;
  const close = to => { while (depth > to) { html += '</ul>'; depth--; } };
  for (const b of s.body) {
    if (b.table) { close(-1); html += `<div class="tbl"><table>${b.table.map((row, k) => `<tr>${row.map(c => `<${k ? 'td' : 'th'}>${esc(c)}</${k ? 'td' : 'th'}>`).join('')}</tr>`).join('')}</table></div>`; continue; }
    const cmd = /^(R\d|S\d|Router|Switch|[A-Z][\w-]*)(\([\w-]+\))?[#>]/.test(b.t) || /^(interface|ip |ipv6 |show |switchport|router |network |access-list|no |hostname|line |enable)/.test(b.t);
    if (cmd) { close(-1); html += `<pre class="cmd">${esc(b.t)}</pre>`; continue; }
    if (b.p) { close(-1); html += `<p class="lead">${esc(b.t)}</p>`; continue; }
    const lvl = Math.min(b.l, 3);
    while (depth < lvl) { html += '<ul>'; depth++; }
    close(lvl);
    html += `<li>${esc(b.t)}</li>`;
  }
  close(-1);
  return html;
}

function guessLab(m, s) {
  const t = s.title.toLowerCase();
  const labs = m.labs.map(labById).filter(Boolean);
  return labs.find(l => t.split(/\W+/).filter(w => w.length > 4).some(w => l.title.toLowerCase().includes(w))) || null;
}

function zoom(src) {
  const o = document.createElement('div');
  o.className = 'zoom';
  o.innerHTML = `<img src="${src}" alt="Enlarged diagram"><button class="btn" aria-label="Close">✕</button>`;
  o.onclick = () => o.remove();
  document.body.appendChild(o);
}

// Home dashboard helper
export function learnSummary() {
  const last = lastLearn();
  return { last: last && moduleById(last.mod) ? { ...last, title: moduleById(last.mod).title, pct: quickProgress(last.mod) } : null, due: learnDue().map(moduleById).filter(Boolean), next: MODULES.find(m => !learnRec(m.id)?.done), done: MODULES.filter(m => learnRec(m.id)?.done).length, total: MODULES.length };
}
export { DOMAINS };
