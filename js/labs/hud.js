// The lab "mission" layer: what is remembered per lab (best time, best objective count), the flat topology drawing,
// the run counters, the launch title and the end screen. All numbers come from the running lab.
import { shortIf } from '../sim/model.js';
import { linkKind } from './topo3d.js';
import { esc } from '../util.js';

// ---------- own storage (kept apart from the progress data) ----------
const KEY = 'ccna-lab-hud';
let mem = null;
const data = () => { if (!mem) { try { mem = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { mem = {}; } } return mem; };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch { /* private mode: lasts until the app closes */ } };
export const hudGet = k => data()[k];
export function hudSet(k, v) { data()[k] = v; save(); }
export const runRecord = id => data().labs?.[id] || {};
export function noteRun(id, patch) { const l = (data().labs ||= {}); l[id] = { ...l[id], ...patch }; save(); }
// the launch plays once per lab per session
export function introDue(id) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  try { const s = JSON.parse(sessionStorage.getItem('labIntro')) || []; if (s.includes(id)) return false; sessionStorage.setItem('labIntro', JSON.stringify([...s, id])); } catch { return false; }
  return true;
}

// ---------- icons (same line style as js/ui/lab.js) ----------
const I = {
  back: '<path d="M20 12H4M10 6l-6 6 6 6"/>', pin: '<path d="M9 3.500h6l-1 6 3.500 3.500v2h-11v-2L10 9.500zM12 15v6"/>', float: '<rect x="3" y="7.500" width="13" height="13" rx="2"/><path d="M8 7.500V5.500a2 2 0 0 1 2-2h8.500a2 2 0 0 1 2 2V14a2 2 0 0 1-2 2H16"/>',
  scroll: '<path d="M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4"/>', fold: '<path d="m6 9.500 6 6 6-6"/>', pop: '<path d="M10 4H5.500A1.500 1.500 0 0 0 4 5.500v13A1.500 1.500 0 0 0 5.500 20h13a1.500 1.500 0 0 0 1.500-1.500V14M14 4h6v6M20 4l-9 9"/>',
  dock: '<path d="M10 4H5.500A1.500 1.500 0 0 0 4 5.500v13A1.500 1.500 0 0 0 5.500 20h13a1.500 1.500 0 0 0 1.500-1.500V14M11 7v6h6M11 13l9-9"/>', plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>',
  home: '<path d="M4 12a8 8 0 1 0 2.600-5.900M4 4v4.500h4.500"/>', grow: '<path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/>', shrink: '<path d="M20 10h-6V4M14 10l6-6M4 14h6v6M10 14l-6 6"/>',
  sound: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18 6.500a7.500 7.500 0 0 1 0 11"/>', mute: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5"/>',
  next: '<path d="M4 12h16M14 6l6 6-6 6"/>', replay: '<path d="M4 12a8 8 0 1 0 2.600-5.900M4 4v4.500h4.500"/>', film: '<path d="M7 4.500v15l12-7.500z"/>', check: '<path d="m4.500 12.500 5 5 10-11"/>', half: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500V12l3 2"/>', open: '<circle cx="12" cy="12" r="8.500"/>',
  up: '<path d="M12 20V4M6 10l6-6 6 6"/>', down: '<path d="M12 4v16M6 14l6 6 6-6"/>', clock: '<circle cx="12" cy="13.500" r="7.500"/><path d="M12 9.500v4l2.500 1.500M9.500 3h5"/>', cmd: '<path d="m5 7 5 5-5 5M12.500 17H19"/>', hint: '<path d="M9 17.500h6M10 20.500h4M8.500 14.500a5.800 5.800 0 1 1 7 0c-.6.500-.9 1-1 1.500h-5c-.1-.5-.4-1-1-1.500z"/>',
};
export const ic = k => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${I[k] || ''}</svg>`;

// ---------- flat topology ----------
const GLYPH = {
  router: d => `<circle class="b k" cx="${d.x}" cy="${d.y}" r="26"/><path class="g k" d="M${d.x - 19} ${d.y}h11M${d.x - 11} ${d.y - 4}l4 4-4 4M${d.x + 19} ${d.y}h-11M${d.x + 11} ${d.y - 4}l-4 4 4 4M${d.x} ${d.y - 6}v-12M${d.x - 4} ${d.y - 14}l4-4 4 4M${d.x} ${d.y + 6}v12M${d.x - 4} ${d.y + 14}l4 4 4-4"/>`,
  switch: d => `<rect class="b" x="${d.x - 36}" y="${d.y - 19}" width="72" height="38" rx="7"/><path class="g" d="M${d.x - 18} ${d.y - 6}h36M${d.x + 12} ${d.y - 11}l6 5-6 5M${d.x + 18} ${d.y + 6}h-36M${d.x - 12} ${d.y + 1}l-6 5 6 5"/>`,
  server: d => `<rect class="b k" x="${d.x - 18}" y="${d.y - 26}" width="36" height="52" rx="5"/><path class="g k" d="M${d.x - 10} ${d.y - 14}h20M${d.x - 10} ${d.y - 5}h20M${d.x - 10} ${d.y + 4}h20"/>`,
  pc: d => `<rect class="b" x="${d.x - 25}" y="${d.y - 21}" width="50" height="34" rx="4"/><rect class="b k" x="${d.x - 20}" y="${d.y - 16}" width="40" height="24" rx="2"/><path class="g" d="M${d.x - 11} ${d.y + 21}h22M${d.x} ${d.y + 13}v8"/>`,
};
// net: live network (link lamps, cable kinds); cur: selected device; tags: show port names
export function topoSvg(lab, net, { cur = '', tags = true } = {}) {
  const ys = lab.devices.map(d => d.y), xs = lab.devices.map(d => d.x);
  const y0 = Math.min(...ys) - 46, H = Math.max(...ys) + 62 - y0, x0 = Math.min(0, Math.min(...xs) - 60), W = Math.max(1000, Math.max(...xs) + 60) - x0;
  const pos = Object.fromEntries(lab.devices.map(d => [d.name, d]));
  let s = `<svg viewBox="${x0} ${y0} ${W} ${H}" role="img" aria-label="Topology: ${esc(lab.devices.map(d => d.name).join(', '))}">`;
  for (const l of net.links) {
    const [a, ai, b, bi] = l, p = pos[a], q = pos[b]; if (!p || !q) continue;
    const sa = net.status(a, ai), sb = net.status(b, bi), up = sa === 'up' && sb === 'up', kind = linkKind(net, l);
    const line = c => `<line x1="${p.x}" y1="${p.y}" x2="${q.x}" y2="${q.y}" class="${c}"/>`;
    s += line(`${kind} ${up ? 'up' : 'down'}`) + (kind === 'trunk' && up ? line('band') : '');
    const len = Math.hypot(q.x - p.x, q.y - p.y) || 1, at = (from, to, d) => ({ x: from.x + (to.x - from.x) * d / len, y: from.y + (to.y - from.y) * d / len });
    const short = n => shortIf(n).replace(/^(Fa|Gi|Se)/, m => m[0]);
    for (const [from, to, st, n] of [[p, q, sa, ai], [q, p, sb, bi]]) {
      const c = at(from, to, Math.min(52, len * 0.3)), t = at(from, to, Math.min(84, len * 0.4));
      s += `<circle class="lamp ${st === 'up' ? 'up' : st === 'err' ? 'err' : ''}" cx="${c.x}" cy="${c.y}" r="5"/>`;
      if (tags) s += `<text class="lbl" x="${t.x}" y="${t.y}" text-anchor="middle" dominant-baseline="central" data-l="${from.x},${from.y},${to.x},${to.y}">${esc(short(n))}</text>`;
    }
  }
  for (const [a, b] of lab.air || []) if (pos[a] && pos[b]) s += `<line x1="${pos[a].x}" y1="${pos[a].y}" x2="${pos[b].x}" y2="${pos[b].y}" class="air"/>`;
  lab.devices.forEach((d, k) => {
    const host = d.kind === 'pc' || d.kind === 'server' ? d.name : net.devs[d.name].hostname;
    s += `<g class="dev${d.name === cur ? ' on' : ''}" data-dev="${esc(d.name)}" style="--n:${k}">${d.name === cur ? `<path class="tgt" d="M${d.x - 46} ${d.y - 20}v-14h14M${d.x + 32} ${d.y - 34}h14v14M${d.x + 46} ${d.y + 20}v14h-14M${d.x - 32} ${d.y + 34}h-14v-14"/>` : ''}${(GLYPH[d.kind] || GLYPH.pc)(d)}<text x="${d.x}" y="${d.y + 50}" text-anchor="middle">${esc(host)}</text></g>`;
  });
  return s + '</svg>';
}
// the drawing scales to its box; this keeps its text at a readable size on screen
export function fitText(el) {
  const svg = el.querySelector('svg'), k = svg?.getScreenCTM?.()?.a; if (!k) return;
  el.style.setProperty('--k', Math.max(0.5, Math.min(1.3, k)).toFixed(3));
  // each port name slides along its cable to the first spot clear of devices, names and other ports
  const box = e => { const b = e.getBBox(); return [b.x - 3, b.y - 1, b.x + b.width + 3, b.y + b.height + 1]; };
  const taken = [...svg.querySelectorAll('.dev')].flatMap(g => [...g.children].map(box)), hit = b => taken.some(t => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1]);
  for (const t of svg.querySelectorAll('.lbl')) {
    const [x1, y1, x2, y2] = t.dataset.l.split(',').map(Number), len = Math.hypot(x2 - x1, y2 - y1) || 1;
    let ok = false;
    t.style.display = '';
    for (let d = Math.min(70, len * 0.35); d <= len * 0.55 && !ok; d += 12) {
      t.setAttribute('x', x1 + (x2 - x1) * d / len); t.setAttribute('y', y1 + (y2 - y1) * d / len);
      const b = box(t); if (!hit(b)) { ok = true; taken.push(b); }
    }
    if (!ok) t.style.display = 'none';
  }
}

// ---------- counters for one run ----------
export const clock = s => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };
// time counts only while the lab is on screen
export class Run {
  constructor() { this.reset(); }
  reset() { this.cmds = 0; this.hints = 0; this.revealed = false; this.acc = 0; this.from = performance.now(); this.over = false; }
  pause() { if (this.from) { this.acc += performance.now() - this.from; this.from = 0; } }
  resume() { if (!this.from && !this.over) this.from = performance.now(); }
  stop() { this.pause(); this.over = true; }
  get secs() { return (this.acc + (this.from ? performance.now() - this.from : 0)) / 1000; }
  get grade() { return this.revealed ? null : this.hints === 0 ? 'A' : this.hints <= 2 ? 'B' : 'C'; }
}
export const GRADE_RULE = 'A: no hints. B: one or two hints. C: three or more. Viewing the solution means no grade.';

// which devices an objective is about: names in its text, else the ones its check looks at
export function objectiveDevices(lab, check) {
  const has = (txt, n) => new RegExp(`(^|[^\\w-])${n.replace(/[^\w]/g, '\\$&')}($|[^\\w-])`).test(txt);
  const by = txt => lab.devices.map(d => d.name).filter(n => has(txt, n));
  const t = by(check.text); return (t.length ? t : by(String(check.fn))).slice(0, 3);
}

// ---------- launch title over the topology view ----------
export function launchTitle(host, lab, onSkip) {
  const el = document.createElement('div'); el.className = 'launch';
  el.innerHTML = `<strong>${esc(lab.title)}</strong><span>${lab.checks.length} objectives</span>`;
  host.appendChild(el);
  let over = false;
  const end = () => { if (over) return; over = true; clearTimeout(t); removeEventListener('keydown', skip, true); removeEventListener('pointerdown', skip, true); el.classList.add('out'); setTimeout(() => el.remove(), 260); };
  const skip = () => { end(); onSkip?.(); };
  addEventListener('keydown', skip, true); addEventListener('pointerdown', skip, true);
  const t = setTimeout(end, 1750);
  return end;
}

// ---------- end screen ----------
export function missionComplete(root, { lab, run, best, isBest, next, onNext, onReplay, onStay }) {
  const el = document.createElement('div'); el.className = 'mc'; el.tabIndex = -1;
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'mc-t');
  const stat = (k, v, note = '') => `<div><dt>${k}</dt><dd>${v}</dd>${note ? `<small>${note}</small>` : ''}</div>`;
  el.innerHTML = `<div class="mc-panel"><div class="mc-head"><div><h2 id="mc-t">Mission complete</h2><p>${esc(lab.title)}</p></div>${run.grade ? `<div class="mc-grade" aria-label="Grade ${run.grade}">${run.grade}</div>` : ''}</div>
    <dl>${stat('Time', clock(run.secs), isBest ? 'Your best so far' : '')}${stat('Commands', run.cmds)}${stat('Hints used', run.hints)}${stat('Solution', run.revealed ? 'Viewed' : 'Not viewed')}${stat('Best time', best ? clock(best) : 'None yet', 'Runs without the solution')}</dl>
    <p class="mc-rule">${run.revealed ? 'The solution was viewed, so this run is not counted as done. Replay it to earn the grade.' : GRADE_RULE}</p>
    <div class="mc-act">${next ? `<button class="btn primary" data-mc="next"><span>Next mission<small>${esc(next.title)}</small></span>${ic('next')}</button>` : ''}<button class="btn" data-mc="replay">${ic('replay')} Replay</button><button class="btn" data-mc="stay">Stay here</button></div></div>`;
  root.appendChild(el);
  const back = document.activeElement;
  const close = () => { removeEventListener('keydown', key, true); el.remove(); };
  const key = e => {
    if (e.key === 'Escape') { e.preventDefault(); act('stay'); return; }
    if (e.key !== 'Tab') { if (!el.contains(e.target)) e.preventDefault(); return; }
    const f = [...el.querySelectorAll('button')], k = f.indexOf(document.activeElement);
    e.preventDefault(); f[(k + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
  };
  const act = a => { close(); if (a === 'stay' && back?.isConnected) back.focus?.({ preventScroll: true }); ({ next: onNext, replay: onReplay, stay: onStay })[a]?.(); };
  addEventListener('keydown', key, true);
  el.addEventListener('click', e => { const b = e.target.closest('[data-mc]'); if (b) act(b.dataset.mc); });
  el.focus({ preventScroll: true });
  return close;
}
