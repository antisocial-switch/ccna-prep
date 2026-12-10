import { NOTES } from '../data/notes.js';
import { DOMAINS, domainName } from '../store.js';
import { esc, md } from '../util.js';
import { cpEvery, recordCheckpoint, toggleCheckpoints } from '../store.js';
import { buildQuestion, showCheckpoint, cpSwitchHtml, wireCpSwitch } from './checkpoint.js';

export function renderNotes(view) {
  view.innerHTML = `
    <h1>Notes</h1>
    <p class="sub">Condensed, exam-focused notes for each blueprint domain, drawn from your NAD/SRWE slides and the Official Cert Guide topics.</p>
    <input type="text" id="search" placeholder="Search notes (e.g. DTP, wildcard, syslog)…" style="width:100%;max-width:520px;margin-bottom:16px" aria-label="Search notes">
    <div id="list"></div>`;
  const list = view.querySelector('#list');
  const draw = (term = '') => {
    const t = term.trim().toLowerCase();
    list.innerHTML = DOMAINS.map(d => {
      const items = NOTES.filter(n => n.d === d.id && (!t || n.title.toLowerCase().includes(t) || n.body.toLowerCase().includes(t)));
      if (!items.length) return '';
      return `<h2>${d.id}.0 ${esc(d.name)}</h2><div class="grid">${items.map(n => `<a class="card" href="#/notes/${n.id}"><h3>${esc(n.title)}</h3><p class="muted" style="margin:0">${esc((n.body.match(/^## (.+)$/gm) || []).map(x => x.slice(3)).slice(0, 3).join(' · '))}</p></a>`).join('')}</div>`;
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
    <p style="margin:0 0 6px"><a href="#/learn">← Learn</a></p>
    <div class="note"><h1>${esc(n.title)}</h1><div class="row" style="margin:0 0 14px"><span class="muted">${esc(domainName(n.d))}</span><span class="spacer"></span>${cpSwitchHtml(!!cpEvery())}</div>${md(n.body)}</div>
    <div class="row" style="margin-top:24px">${prev ? `<a class="btn" href="#/notes/${prev.id}">← ${esc(prev.title)}</a>` : ''}<span class="spacer"></span><a class="btn" href="#/quiz/${n.d}">Quiz this domain</a>${next ? `<a class="btn" href="#/notes/${next.id}">${esc(next.title)} →</a>` : ''}</div>`;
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
  const end = document.createElement('div'); end.style.height = '1px'; note.appendChild(end);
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
      onBack: () => { s.h.scrollIntoView({ behavior: 'smooth', block: 'start' }); s.els.forEach(el => el.classList.add('revisit')); s.h.classList.add('revisit'); setTimeout(() => { s.asked = false; }, 30000); },
    });
  };
  // a "Test me" button at the end of every section (always works, even on short pages)
  for (const s of sections) {
    const b = document.createElement('button');
    b.className = 'btn small testme'; b.textContent = '🧠 Test me on this part';
    b.onclick = () => test(s);
    (s.els[s.els.length - 1] || s.h).after(b);
    s.btn = b;
  }
  // automatic: once you've scrolled, ask about the first section you've read past
  let scrolled = false, ticking = false;
  const onScroll = () => {
    scrolled = true;
    if (ticking) return; ticking = true;
    setTimeout(() => {
      ticking = false;
      for (const s of sections) {
        const nextTop = (heads[s.k + 1] || end).getBoundingClientRect().top;
        if (!s.asked && nextTop < innerHeight * 0.55) { ask(s); break; }
      }
    }, 250);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  const io = { disconnect: () => window.removeEventListener('scroll', onScroll) };
  void scrolled;
  // jump straight to a section from the Revisit list (#/notes/<id>?sec=2)
  const want = location.hash.match(/[?&]sec=(\d+)/);
  if (want && sections[+want[1]]) setTimeout(() => sections[+want[1]].h.scrollIntoView({ block: 'start' }), 50);
  return () => io.disconnect();
}
