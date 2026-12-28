import { NOTES } from '../data/notes.js';
import { DOMAINS, domainName } from '../store.js';
import { esc, md } from '../util.js';
import { pageHead, pixelText, icon } from '../ui/lab.js';
import { cpEvery, recordCheckpoint, toggleCheckpoints } from '../store.js';
import { buildQuestion, showCheckpoint, cpSwitchHtml, wireCpSwitch } from './checkpoint.js';

// the "## " headings of a note
const parts = n => (n.body.match(/^## (.+)$/gm) || []).map(x => x.slice(3).replace(/[`*]/g, ''));

export function renderNotes(view) {
  view.innerHTML = `
    ${pageHead({ title: 'Notes', art: 'notes.webp', ghost: 'NOTES', sub: 'Condensed, exam-focused notes for each blueprint domain, drawn from your NAD/SRWE slides and the Official Cert Guide topics.' })}
    <div class="lx-find"><label class="lx-search">${icon('search')}<input type="text" id="search" placeholder="Search notes, e.g. DTP, wildcard, syslog" aria-label="Search notes"></label></div>
    <div id="list"></div>`;
  const list = view.querySelector('#list');
  const draw = (term = '') => {
    const t = term.trim().toLowerCase();
    list.innerHTML = DOMAINS.map(d => {
      const items = NOTES.filter(n => n.d === d.id && (!t || n.title.toLowerCase().includes(t) || n.body.toLowerCase().includes(t)));
      if (!items.length) return '';
      return `<section class="nx-dom"><span class="nx-no">${d.id}</span><header><h2>${esc(d.name)}</h2><p class="muted">${d.weight}% of the exam</p></header><div>${items.map(n => `<a class="nx-row" href="#/notes/${n.id}"><strong>${esc(n.title)}</strong><span class="muted">${esc(parts(n).join(', '))}</span>${icon('arrow')}</a>`).join('')}</div></section>`;
    }).join('') || '<p class="muted">No notes match that search.</p>';
  };
  view.querySelector('#search').oninput = e => draw(e.target.value);
  draw();
}

export function renderNote(view, id) {
  const k = NOTES.findIndex(n => n.id === id);
  const n = NOTES[k];
  if (!n) { view.innerHTML = '<p>Note not found. <a href="#/notes">Back</a></p>'; return; }
  const prev = NOTES[k - 1], next = NOTES[k + 1];
  view.innerHTML = `
    <header class="nt-head"><div class="nt-ghost">${pixelText(n.d + '.0')}</div>
      <p class="nt-back"><a class="lx-back" href="#/learn">${icon('arrow')} Learn</a><a href="#/notes">All notes</a></p>
      <h1>${esc(n.title)}</h1>
      <div class="nt-meta"><span class="muted">${esc(domainName(n.d))}</span>${cpSwitchHtml(!!cpEvery())}</div>
    </header>
    <div class="nt">
      <nav class="nt-toc" aria-label="In this note">${parts(n).map((t, i) => `<button data-sec="${i}">${esc(t)}</button>`).join('')}</nav>
      <article class="note">${md(n.body)}</article>
    </div>
    <nav class="lx-pn" aria-label="Other notes">${prev ? `<a href="#/notes/${prev.id}"><span class="muted">Previous</span>${esc(prev.title)}</a>` : '<span></span>'}<a class="btn" href="#/quiz/${n.d}">Quiz this domain</a>${next ? `<a href="#/notes/${next.id}"><span class="muted">Next</span>${esc(next.title)}</a>` : '<span></span>'}</nav>`;
  view.querySelectorAll('.nt-toc button').forEach(b => b.onclick = () => view.querySelector('#sec-' + b.dataset.sec)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  wireCpSwitch(view, toggleCheckpoints);
  return sectionCheckpoints(view, n);
}

// Pop a recall question when the reader scrolls past a section; a wrong answer scrolls back to it.
function sectionCheckpoints(view, n) {
  const note = view.querySelector('.note');
  const heads = [...note.querySelectorAll('h3')];
  const sections = heads.map((h, k) => {
    h.id = `sec-${k}`;
    const els = [];
    for (let el = h.nextElementSibling; el && el.tagName !== 'H3'; el = el.nextElementSibling) els.push(el);
    return { h, els, k, asked: false };
  });
  // a marker after each section: the next heading, or a sentinel at the very end
  const end = document.createElement('div'); end.className = 'note-end'; note.appendChild(end);
  const pool = note.innerText;
  const sources = s => s.els.flatMap(el => {
    const label = s.h.textContent;
    if (el.tagName === 'TABLE') return [{ table: [...el.rows].map(r => [...r.cells].map(c => c.textContent.trim())), ref: s.k, label }];
    if (el.tagName === 'PRE') return [];
    const items = el.tagName === 'UL' || el.tagName === 'OL' ? [...el.children].map(li => li.textContent) : [el.textContent];
    return items.map(t => ({ text: t, ref: s.k, label }));
  });
  let lastAsk = Date.now() - 8000, open = false; // first check after ~12 s of reading, then at most every 20 s
  const ask = s => {
    if (open || s.asked || !cpEvery() || Date.now() - lastAsk < 20000) return;
    test(s);
  };
  const test = s => {
    if (open) return;
    const q = buildQuestion(sources(s), pool);
    s.asked = true;
    if (!q) { if (s.btn) s.btn.textContent = 'No question for this part'; return; }
    open = true;
    showCheckpoint(q, {
      backLabel: `Back to "${s.h.textContent}"`,
      onDone: ok => { open = false; lastAsk = Date.now(); if (ok !== null) recordCheckpoint(ok, { note: n.id, sec: s.k, label: s.h.textContent }); },
      onBack: () => { s.h.scrollIntoView({ behavior: 'smooth', block: 'start' }); s.els.forEach(el => el.classList.add('revisit')); s.h.classList.add('revisit'); s.btn?.classList.add('revisit'); setTimeout(() => { s.asked = false; }, 30000); },
    });
  };
  // a "Test me" button at the end of every section (always works, even on short pages)
  for (const s of sections) {
    const b = document.createElement('button');
    b.className = 'btn small testme'; b.innerHTML = `${icon('quiz')} Test me on this part`;
    b.onclick = () => test(s);
    (s.els[s.els.length - 1] || s.h).after(b);
    s.btn = b;
  }
  // automatic: once you've scrolled, ask about the first section you've read past
  const toc = [...view.querySelectorAll('.nt-toc button')];
  let ticking = false;
  const onScroll = () => {
    if (ticking) return; ticking = true;
    setTimeout(() => {
      ticking = false;
      const at = Math.max(0, heads.filter(h => h.getBoundingClientRect().top < innerHeight * 0.35).length - 1);
      toc.forEach((b, i) => b.classList.toggle('on', i === at));
      for (const s of sections) {
        const nextTop = (heads[s.k + 1] || end).getBoundingClientRect().top;
        if (!s.asked && nextTop < innerHeight * 0.55) { ask(s); break; }
      }
    }, 250);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  toc[0]?.classList.add('on');
  // jump straight to a section from the Revisit list (#/notes/<id>?sec=2)
  const want = location.hash.match(/[?&]sec=(\d+)/);
  if (want && sections[+want[1]]) setTimeout(() => sections[+want[1]].h.scrollIntoView({ block: 'start' }), 50);
  return () => window.removeEventListener('scroll', onScroll);
}
