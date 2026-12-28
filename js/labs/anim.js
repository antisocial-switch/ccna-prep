// Animated explanations played on the lab topology: ping/encapsulation, ARP, NAT/ACL, OSPF adjacency, DHCP DORA.
import { n2ip, ip2n, netOf } from '../sim/ip.js';
import { shortIf, parseIfName } from '../sim/model.js';
import { esc } from '../util.js';
import { labPref } from '../store.js';
import { Topo3D, has3D } from './topo3d.js';

// ---------- helpers ----------
const kindOf = (lab, n) => lab.devices.find(d => d.name === n)?.kind;
export function devPath(lab, net, a, b) {
  if (a === b) return [a];
  const adj = {};
  for (const [x, , y] of net.links) { (adj[x] ||= []).push(y); (adj[y] ||= []).push(x); }
  const prev = { [a]: null }, q = [a];
  while (q.length) {
    const u = q.shift();
    for (const v of adj[u] || []) {
      if (v in prev) continue;
      prev[v] = u;
      if (v === b) { const p = [b]; let c = u; while (c) { p.unshift(c); c = prev[c]; } return p; }
      if (kindOf(lab, v) === 'switch') q.push(v); // only walk through switches
    }
  }
  return [a, b];
}
const mac = (net, d, i) => net.devs[d]?.ifaces[i]?.mac || '????.????.????';
const host = (net, d) => net.devs[d]?.hostname || d;
const isRouter = (lab, d) => kindOf(lab, d) === 'router';

// ---------- icons ----------
const ICO = {
  close: '<path d="M5 5l14 14M19 5 5 19"/>', next: '<path d="M4 12h16M14 6l6 6-6 6"/>', back: '<path d="M20 12H4M10 6l-6 6 6 6"/>', down: '<path d="m6 9 6 6 6-6"/>',
  replay: '<path d="M4 5v5h5"/><path d="M4.600 10A8 8 0 1 1 4 13.500"/>', play: '<path d="M7 4.500v15l12-7.500z"/>', pause: '<path d="M8 5v14M16 5v14"/>',
  check: '<path d="m4.500 12.500 5 5 10-11"/>', warn: '<path d="M12 3.500 22 20.500H2z"/><path d="M12 10v5M12 17.800v.01"/>', lock: '<rect x="4.500" y="10.500" width="15" height="10"/><path d="M8 10.500V7.500a4 4 0 0 1 8 0v3"/>',
  box: '<path d="M12 2.500 21 7.500v9l-9 5-9-5v-9z"/><path d="m3 7.500 9 5 9-5M12 12.500v9"/>', cut: '<path d="M2.500 12h6l2-4M21.500 12h-6l-2 4M11 3l1 2M13 21l-1-2M17 5l-1.500 2M7 19l1.500-2"/>',
  ask: '<circle cx="12" cy="12" r="9.500"/><path d="M9.300 9.200a2.800 2.800 0 1 1 3.900 2.600c-.8.4-1.200.9-1.200 1.800v.6M12 17.400v.01"/>', term: '<rect x="2.500" y="4" width="19" height="16"/><path d="m6.500 9 3 3-3 3M12 15h5"/>',
  chip: '<rect x="6" y="6" width="12" height="12"/><path d="M9.500 6V2.500M14.500 6V2.500M9.500 21.500V18M14.500 21.500V18M6 9.500H2.500M6 14.500H2.500M21.500 9.500H18M21.500 14.500H18"/>', screen: '<rect x="2.500" y="4" width="19" height="13"/><path d="M8 21h8M12 17v4"/>',
  capture: '<path d="M2.500 12h4l2.500-7 5 14 2.500-7h5"/>', shield: '<path d="M12 2.500 20 6v6c0 5-3.500 8-8 9.500C7.500 20 4 17 4 12V6z"/>', root: '<path d="M3 18V7l5 4.500L12 5l4 6.500L21 7v11z"/>', wifi: '<path d="M2.500 9.500a14 14 0 0 1 19 0M6 13.200a9 9 0 0 1 12 0M9.300 16.800a4.300 4.300 0 0 1 5.400 0M12 20v.01"/>',
  in: '<path d="M12 3v12M7 10l5 5 5-5M4 20.500h16"/>', out: '<path d="M12 16V4M7 9l5-5 5 5M4 20.500h16"/>', learn: '<path d="M4 20l1-4.500L16 4.500l3.500 3.500L8.500 19z"/>', look: '<circle cx="10.500" cy="10.500" r="7"/><path d="m16 16 5 5"/>',
  unwrap: '<path d="M3 9v11h18V9M3 9l4-5h4l-2 5zM21 9l-4-5h-4l2 5z"/>', route: '<path d="M3 12h7M10 12l5-6h6M10 12l5 6h6"/>', plug: '<path d="M8 3v5M16 3v5M5.500 8h13v3.500a6.500 6.500 0 0 1-13 0zM12 18v3.500"/>', card: '<rect x="2.500" y="5" width="19" height="14"/><path d="M6 10h5M6 14h8M16.500 10h1.500"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.500 2"/>',
};
export const sic = (k, cls = '') => `<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICO[k] || ''}</svg>`;
// status emoji written in the captions and tables are drawn as icons, so they match the page in both themes
const EMO = { '✅': ['check', 'st-good'], '✔': ['check', 'st-good'], '❌': ['close', 'st-bad'], '⚠': ['warn', 'st-warn'], '💥': ['cut', 'st-bad'], '🔒': ['lock', ''], '📦': ['box', ''] };
const deco = h => String(h || '').replace(/(✅|✔|❌|⚠|💥|🔒|📦)\uFE0F?/gu, (_, e) => sic(EMO[e][0], 'st ' + EMO[e][1]));

// ---------- player ----------
let closeCurrent = null;
export function playScene(lab, net, scene) {
  closeCurrent?.();
  if (scene.lab) { lab = scene.lab; net = scene.net; } // explainers that bring their own network
  const W = 1000, H = Math.max(...lab.devices.map(d => d.y)) + 70;
  const P = Object.fromEntries(lab.devices.map(d => [d.name, d]));
  const topo = !scene.diagram;
  const use3D = topo && has3D() && labPref('view3d');
  const svg = () => `<svg class="anim-topo" viewBox="0 0 ${W} ${H}">
      ${net.links.map(([a, , b]) => P[a] && P[b] ? `<line x1="${P[a].x}" y1="${P[a].y}" x2="${P[b].x}" y2="${P[b].y}" class="an-link" data-l="${a}|${b}"/>` : '').join('')}
      ${(lab.air || []).map(([a, b]) => P[a] && P[b] ? `<line x1="${P[a].x}" y1="${P[a].y}" x2="${P[b].x}" y2="${P[b].y}" class="an-link air"/>` : '').join('')}
      ${lab.devices.map(d => `<g class="an-dev" data-d="${esc(d.name)}"><${d.kind === 'router' ? `circle cx="${d.x}" cy="${d.y}" r="20"` : `rect x="${d.x - (d.kind === 'switch' ? 26 : 18)}" y="${d.y - 14}" width="${d.kind === 'switch' ? 52 : 36}" height="28" rx="5"`}/><text x="${d.x}" y="${d.y + 36}" text-anchor="middle">${esc(d.name)}</text></g>`).join('')}
      <g id="an-marks"></g><g id="an-pk"></g>
    </svg>`;
  const o = document.createElement('div');
  o.className = 'anim-overlay';
  const kind = s => (s.quiz ? ', quick check' : s.apply || s.form ? ', apply it' : '');
  o.innerHTML = `<div class="anim card ${topo ? 'has-view' : 'diag'}" role="dialog" aria-modal="true" aria-label="${esc(scene.title)}" tabindex="-1">
    <div class="an-head"><strong>${esc(scene.title)}</strong><span class="an-n" id="an-n"></span><button class="an-x" id="an-x" aria-label="Close" title="Close (Esc)">${sic('close')}</button></div>
    <div class="an-prog">${scene.steps.map((s, k) => `<button data-go="${k}" aria-label="Step ${k + 1}${kind(s)}" title="Step ${k + 1}${kind(s)}" class="${s.quiz ? 'q' : s.apply || s.form ? 'a' : ''}"></button>`).join('')}</div>
    <div class="an-body">
      ${topo ? `<div class="an-view">${use3D ? `<div class="an-3d" id="an-3d"></div><div class="an-3dhint">${matchMedia('(pointer:coarse)').matches ? 'Pinch to zoom · double-tap a device to fly to it' : 'Drag to turn · scroll to zoom where you point · double-click a device to fly to it, or empty space to see everything'}</div>` : svg()}</div>` : ''}
      <div class="an-pane"><div class="an-text">
        <div class="anim-cap" id="an-cap" aria-live="polite"></div>
        <div class="an-wid">
          <div id="an-state"></div>
          <div class="an-stage" id="an-stage"></div>
          <div id="an-term"></div>
          <div id="an-stack"></div>
          <div id="an-inside"></div>
          <div id="an-quiz"></div>
        </div>
      </div><button class="an-more" id="an-more" aria-label="Scroll down for more of this step" title="More below">${sic('down')}</button></div>
    </div>
    <div class="an-ctl"><button class="btn" id="an-prev" title="Previous step (left arrow)">${sic('back')}<span>Back</span></button><button class="btn" id="an-re" title="Start again from step 1">${sic('replay')}<span>Replay</span></button><button class="btn" id="an-pp"></button><span class="an-keys"><kbd>←</kbd> <kbd>→</kbd> to step, <kbd>Esc</kbd> to close</span><button class="btn primary" id="an-next" title="Next step (right arrow)"></button></div>
  </div>`;
  const opener = document.activeElement;
  document.body.appendChild(o);
  const box = o.querySelector('.anim'), tx = o.querySelector('.an-text'), prog = [...o.querySelectorAll('.an-prog button')];
  box.focus({ preventScroll: true }); // keys belong to the player while it is open
  const nextLabel = (t, ic) => { o.querySelector('#an-next').innerHTML = `<span>${t}</span>${sic(ic)}`; };
  const ppLabel = () => { o.querySelector('#an-pp').innerHTML = paused ? `${sic('play')}<span>${scene.diagram ? 'Auto-play' : 'Play'}</span>` : `${sic('pause')}<span>Pause</span>`; };
  const again = (el, cls) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }; // restart a CSS animation
  requestAnimationFrame(() => o.classList.add('in'));
  let t3 = null;
  if (use3D) {
    try { t3 = new Topo3D(o.querySelector('#an-3d'), lab, net, { compact: true, frameOnFocus: true }); }
    catch (e) { console.warn('3D scene', e); o.querySelector('.an-view').innerHTML = svg(); }
  }
  const pk = o.querySelector('#an-pk'), marks = o.querySelector('#an-marks');
  const stage = o.querySelector('#an-stage'), quizBox = o.querySelector('#an-quiz');
  const cap = o.querySelector('#an-cap'), stackBox = o.querySelector('#an-stack'), stateBox = o.querySelector('#an-state');
  const termBox = o.querySelector('#an-term'), insideBox = o.querySelector('#an-inside');
  let i = -1, paused = !!scene.diagram, timer = null, raf = null, alive = true, token = 0;
  ppLabel();
  // a step longer than the pane shows a "more below" button
  const more = () => box.classList.toggle('more', tx.scrollHeight - tx.scrollTop - tx.clientHeight > 14);
  tx.addEventListener('scroll', more, { passive: true });
  const ro = new ResizeObserver(more); ro.observe(tx); ro.observe(cap); ro.observe(o.querySelector('.an-wid'));
  o.querySelector('#an-more').onclick = () => tx.scrollBy({ top: tx.clientHeight * 0.8, behavior: 'smooth' });

  const focus = names => { if (t3) t3.focus(names); else o.querySelectorAll('.an-dev').forEach(g => g.classList.toggle('hot', !names || names.includes(g.dataset.d))); };
  const pts = path => path.map(n => P[n]).filter(Boolean);
  function animateMoves(moves, done, opts) {
    const my = ++token;
    if (t3) {
      if (!moves?.length) { t3.cancel(); done(); return; }
      t3.send(moves, opts).then(() => { if (alive && my === token) done(); });
      return;
    }
    if (!pk) { done(); return; }
    pk.innerHTML = '';
    if (!moves?.length) return done();
    const items = moves.filter(m => m.path).map(m => {
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.innerHTML = `<circle r="11" class="an-pkt ${m.cls || ''}"/><text y="-16" text-anchor="middle" class="an-lbl">${esc(m.label || '')}</text>`;
      pk.appendChild(g);
      const p = pts(m.path);
      const seg = []; let total = 0;
      for (let k = 1; k < p.length; k++) { const l = Math.hypot(p[k].x - p[k - 1].x, p[k].y - p[k - 1].y); seg.push(l); total += l; }
      return { g, p, seg, total, dur: Math.max(700, (p.length - 1) * 750) };
    });
    const dur = Math.max(...items.map(x => x.dur));
    const t0 = performance.now();
    const tick = now => {
      if (!alive || my !== token) return;
      const f = Math.min(1, (now - t0) / dur);
      for (const it of items) {
        if (it.p.length < 2) { it.g.setAttribute('transform', `translate(${it.p[0]?.x || 0},${it.p[0]?.y || 0})`); continue; }
        let d = it.total * f, k = 0;
        while (k < it.seg.length - 1 && d > it.seg[k]) { d -= it.seg[k]; k++; }
        const a = it.p[k], b = it.p[k + 1], r = it.seg[k] ? Math.min(1, d / it.seg[k]) : 1;
        it.g.setAttribute('transform', `translate(${a.x + (b.x - a.x) * r},${a.y + (b.y - a.y) * r})`);
      }
      if (f < 1) raf = requestAnimationFrame(tick); else done();
    };
    raf = requestAnimationFrame(tick);
  }
  // the latest value of a "sticky" step field at or before step k
  const sticky = (k, f) => { for (let j = k; j >= 0; j--) if (scene.steps[j][f] !== undefined) return scene.steps[j][f]; return undefined; };
  function drawMarks(k) {
    if (t3) t3.clearMarks(); else if (marks) marks.innerHTML = '';
    for (let j = 0; j <= k; j++) {
      const mk = scene.steps[j].mark; if (!mk) continue;
      if (t3) { if (j === k) t3.mark(mk.dev, mk.kind); else t3.markQuiet?.(mk.dev, mk.kind); continue; }
      const p = P[mk.dev];
      if (p && marks) marks.innerHTML += `<g transform="translate(${p.x + 22},${p.y - 22})" class="an-mark ${mk.kind}"><circle r="13"/><g transform="translate(-8,-8) scale(.667)">${ICO[{ x: 'close', ok: 'check' }[mk.kind] || mk.kind] || ''}</g></g>`;
    }
  }
  function show(k) {
    clearTimeout(timer); cancelAnimationFrame(raf);
    if (k < 0) k = 0;
    i = k;
    if (i >= scene.steps.length) { nextLabel('Close', 'check'); return; }
    const st = scene.steps[i];
    o.querySelector('#an-n').textContent = `${i + 1} / ${scene.steps.length}`;
    if (i === scene.steps.length - 1) nextLabel('Done', 'check'); else nextLabel('Next', 'next');
    box.classList.toggle('asking', !!(st.quiz || st.apply || st.form));
    again(box, 'step');
    o.querySelector('#an-prev').disabled = i === 0;
    prog.forEach((b, j) => { b.classList.toggle('done', j < i); b.classList.toggle('cur', j === i); if (j === i) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
    cap.innerHTML = deco(st.caption);
    again(cap, 'fade');
    const stk = sticky(i, 'stack'); stackBox.innerHTML = stk ? renderStack(stk) : '';
    const sta = sticky(i, 'state'); stateBox.innerHTML = sta ? renderStates(sta) : '';
    const stg = sticky(i, 'stage'); stage.innerHTML = deco(stg);
    if (st.stage !== undefined) again(stage, 'fade');
    quizBox.innerHTML = st.quiz ? renderQuiz(st.quiz) : st.apply ? renderApply(st.apply) : st.form ? renderForm(st.form) : '';
    insideBox.innerHTML = st.inside ? renderInside(st.inside) : '';
    const scr = sticky(i, 'screens') || {};
    // the newest screen this step changed (the 3D monitors keep showing all of them)
    const tm = st.term || Object.entries(st.screens || {}).map(([dn, v]) => v.term && v.term.show !== false ? { dev: dn, ...v.term } : null).filter(Boolean).pop();
    termBox.innerHTML = tm ? renderTerm(tm) : '';
    if (t3) { t3.setPorts(sticky(i, 'ports') || {}); t3.setScreens(scr); }
    else drawPortsSvg(sticky(i, 'ports') || {});
    if (st.quiz) quizBox.querySelectorAll('[data-qi]').forEach(b => b.onclick = () => {
      const q = +b.dataset.qi, right = q === st.quiz.a, why = quizBox.querySelector('.qz-why');
      quizBox.querySelectorAll('[data-qi]').forEach(x => { x.disabled = true; const yes = +x.dataset.qi === st.quiz.a; x.classList.toggle('right', yes); if (yes) x.insertAdjacentHTML('beforeend', sic('check')); });
      if (!right) { b.classList.add('wrong'); b.insertAdjacentHTML('beforeend', sic('close')); }
      quizBox.querySelector('.qz').classList.add(right ? 'hit' : 'miss');
      if (right) prog[i].classList.add('won');
      why.innerHTML = `<b class="${right ? 'yes' : 'no'}">${right ? 'Correct.' : 'Not quite.'}</b> ${deco(st.quiz.why)}`;
      why.scrollIntoView({ block: 'nearest' });
    });
    const won = () => prog[k].classList.add('won');
    if (st.apply) wireApply(quizBox, st.apply, won);
    if (st.form) wireForm(quizBox, st.form, won);
    focus(st.focus);
    t3?.xray(st.xray || null); // after focus: an x-rayed device gets a close-up
    tx.scrollTop = 0; more();
    drawMarks(i);
    animateMoves(st.moves, () => {
      const hold = Math.min(14000, 2200 + (cap.textContent.length + stage.textContent.length * 0.3 + insideBox.textContent.length * 0.25) * 28);
      if (!paused && !st.quiz && !st.apply && !st.form) timer = setTimeout(() => show(i + 1), hold);
    }, st.moveOpts);
  }
  // 2D fallback: blocked / failed links in the SVG diagram
  function drawPortsSvg(map) {
    o.querySelectorAll('.an-link').forEach(l => l.classList.remove('blk', 'cut'));
    for (const [k, v] of Object.entries(map)) {
      if (!['blk', 'cut', 'lrn', 'lsn'].includes(v.st)) continue;
      const [dn, ifn] = k.split('|');
      const lk = net.links.find(([a, ai, b, bi]) => (a === dn && ai === ifn) || (b === dn && bi === ifn));
      if (lk) o.querySelectorAll(`.an-link[data-l="${lk[0]}|${lk[2]}"]`).forEach(l => l.classList.add(v.st === 'cut' ? 'cut' : 'blk'));
    }
  }
  const onKey = e => {
    const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName);
    if (e.key === 'Escape') close();
    else if (!typing && e.key === 'ArrowRight') o.querySelector('#an-next').click();
    else if (!typing && e.key === 'ArrowLeft' && i > 0) show(i - 1);
    else if (e.key === 'Tab') { // keep Tab inside the dialog
      const f = [...box.querySelectorAll('button:not(:disabled),input,select,a[href]')].filter(x => x.offsetParent), at = document.activeElement;
      if (!f.length) return;
      if (e.shiftKey && (at === f[0] || at === box)) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && (at === f[f.length - 1] || !box.contains(at))) { e.preventDefault(); f[0].focus(); }
    }
  };
  const close = () => {
    alive = false; clearTimeout(timer); cancelAnimationFrame(raf); ro.disconnect();
    document.removeEventListener('keydown', onKey);
    if (closeCurrent === close) closeCurrent = null;
    o.classList.remove('in'); o.classList.add('out');
    (opener?.isConnected ? opener : document.querySelector('.vx-next [data-x]'))?.focus?.({ preventScroll: true });
    setTimeout(() => { t3?.dispose(); o.remove(); }, 220);
  };
  closeCurrent = close;
  document.addEventListener('keydown', onKey);
  o.querySelector('#an-x').onclick = close;
  o.querySelector('#an-next').onclick = () => { if (i >= scene.steps.length - 1) close(); else show(i + 1); };
  o.querySelector('#an-prev').onclick = () => show(i - 1);
  o.querySelector('#an-re').onclick = () => show(0);
  o.querySelectorAll('[data-go]').forEach(b => b.onclick = () => show(+b.dataset.go));
  o.querySelector('#an-pp').onclick = () => { paused = !paused; ppLabel(); if (!paused) show(i + 1); else clearTimeout(timer); };
  o.addEventListener('click', e => { if (e.target === o) close(); });
  show(0);
}

function renderQuiz(q) {
  return `<div class="qz"><p class="qz-q">${sic('ask')}<span><b>Quick check:</b> ${q.q}</span></p><div class="qz-o">${q.opts.map((o, k) => `<button class="btn" data-qi="${k}"><span>${o}</span></button>`).join('')}</div><p class="qz-why"></p></div>`;
}

// ---------- "Apply it": type the real command(s) into a mini terminal ----------
// typed vs canonical: words may be abbreviated, interface names may be short (g0/0), numbers must match
function toks(s) {
  const t = s.trim().toLowerCase().replace(/(\d)-(\d)/g, '$1 - $2').split(/\s+/).filter(Boolean);
  const out = [];
  for (let k = 0; k < t.length; k++) {
    if (/^[a-z-]+$/.test(t[k]) && /^\d/.test(t[k + 1] || '') && parseIfName(t[k] + t[k + 1])) { out.push(parseIfName(t[k] + t[k + 1]).toLowerCase()); k++; continue; }
    out.push(parseIfName(t[k])?.toLowerCase() || t[k]);
  }
  return out;
}
export function cmdMatch(typed, canon) {
  const t = toks(typed), c = toks(canon);
  if (t.length !== c.length) return false;
  return c.every((w, k) => {
    const u = t[k];
    if (u === w) return true;
    if (/\d/.test(w) || /\d/.test(u)) return false;
    return u.length >= 1 && w.startsWith(u);
  });
}
function renderApply(a) {
  return `<div class="ap"><p class="ap-q">${sic('term')}<span><b>Apply it:</b> ${a.task}</span></p>
    <div class="ap-term" role="group" aria-label="Practice terminal"><div class="ap-log"></div><div class="ap-in-row"><span class="ap-pr"></span><input class="ap-in" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Type the command"></div></div>
    <div class="row ap-btns"><button class="btn small primary" data-ap="check">Enter</button><button class="btn small" data-ap="show">Show answer</button><span class="muted ap-n"></span></div>
    <p class="ap-why"></p></div>`;
}
function wireApply(box, a, won) {
  const lines = a.lines;
  let k = 0, misses = 0;
  const log = box.querySelector('.ap-log'), pr = box.querySelector('.ap-pr'), input = box.querySelector('.ap-in'), why = box.querySelector('.ap-why'), n = box.querySelector('.ap-n');
  const draw = () => { pr.textContent = lines[k]?.p || ''; n.textContent = `Command ${Math.min(k + 1, lines.length)} of ${lines.length}`; };
  const accept = shown => {
    log.insertAdjacentHTML('beforeend', `<div class="ok"><span>${esc(lines[k].p)}</span>${esc(shown)}</div>`);
    k++; misses = 0; input.value = '';
    if (k >= lines.length) {
      box.querySelector('.ap-in-row').remove(); box.querySelectorAll('[data-ap]').forEach(b => b.remove()); n.textContent = '';
      why.innerHTML = `<b class="yes">${sic('check')}That's it.</b> ${deco(a.why)}`; box.querySelector('.ap').classList.add('solved'); won?.();
      why.scrollIntoView({ block: 'nearest' });
      box.closest('.anim')?.focus({ preventScroll: true }); // the input is gone: arrow keys go back to stepping
    } else draw();
  };
  const check = () => {
    const v = input.value.trim(); if (!v) return;
    const L = lines[k];
    if (L.a.some(c => cmdMatch(v, c))) { accept(v); return; }
    misses++;
    log.insertAdjacentHTML('beforeend', `<div class="bad"><span>${esc(L.p)}</span>${esc(v)}<em>% ${misses > 1 && L.hint ? esc(L.hint) : 'Not the command for this step. Try again (abbreviations are fine).'}</em></div>`);
    const t = box.querySelector('.ap-term'); t.classList.remove('shake'); void t.offsetWidth; t.classList.add('shake');
    input.value = '';
  };
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); check(); } });
  box.querySelector('[data-ap="check"]').onclick = check;
  box.querySelector('[data-ap="show"]').onclick = () => { input.value = lines[k].a[0]; input.focus(); };
  draw();
  setTimeout(() => input.focus({ preventScroll: true }), 50);
}

// frame diagram: the PDU is built header by header, swapped at routers, peeled off at the destination
function renderStack(s) {
  const L = s.layers, mode = s.mode || '';
  const seg = (cls, title, body, k, extra = '') => `<div class="seg ${cls}" style="--i:${k}" ${s.hot?.includes(cls) ? 'data-hot="1"' : ''}>${extra}<b>${title}</b><span>${body}</span></div>`;
  const l2 = L.serial ? ['HDLC/PPP', 'serial link:<br>no MAC addresses'] : ['Ethernet', `dst ${esc(L.dmac)}<br>src ${esc(L.smac)}`];
  const old = mode === 'swap' && L.prev ? `<div class="old">${L.prev.serial ? 'HDLC/PPP' : `dst ${esc(L.prev.dmac)}<br>src ${esc(L.prev.smac)}`}</div>` : '';
  const ttl = mode === 'swap' ? `TTL <s>${L.ttl + 1}</s> <em>${L.ttl}</em>` : `TTL ${L.ttl}`;
  const l4pdu = L.l4name === 'TCP' ? 'Segment' : L.l4name === 'UDP' ? 'Datagram' : 'ICMP message';
  const bits = mode === 'build' ? `<div class="bits" aria-hidden="true"><span>${Array.from({ length: 64 }, () => (Math.random() > 0.5 ? 1 : 0)).join('')}</span><i>Layer 1: sent as bits on the wire →</i></div>` : '';
  return `${renderMail(s)}<div class="pdu ${mode}">
    <div class="pdu-frame">
      ${seg('eth', l2[0], l2[1], 3, old)}
      ${L.tag != null ? seg('tag', '802.1Q tag', `VLAN ${L.tag}`, 3) : ''}
      ${seg('ip', 'IP header', `${esc(L.sip)} → ${esc(L.dip)}<br>${ttl}`, 2)}
      ${seg('l4', esc(L.l4name || 'ICMP'), esc(L.l4 || 'Echo Request'), 1)}
      ${seg('data', 'Data', 'payload', 0)}
      ${seg('fcs', 'FCS', 'CRC', 3)}
    </div>
    ${mode === 'build' ? `<div class="pdu-names"><span style="--i:0">Data</span><i>→</i><span style="--i:1">${l4pdu}</span><i>→</i><span style="--i:2">Packet</span><i>→</i><span style="--i:3">Frame</span><i>→</i><span style="--i:4">Bits</span></div>` : ''}
    ${bits}
    ${s.note ? `<p class="muted enc-note">${s.note}</p>` : ''}
  </div>`;
}
function renderStates(cur) {
  const S = ['Down', 'Init', '2-Way', 'ExStart', 'Exchange', 'Loading', 'Full'];
  const k = S.indexOf(cur);
  return `<div class="ospf-states">${S.map((x, j) => `<span class="${j < k ? 'done' : j === k ? 'cur' : ''}">${x}</span>`).join('<i>→</i>')}</div>`;
}

// encapsulation as mail: letter (data) in a folder (L4) in an envelope (IP, end to end) in a shipping box (frame, this hop)
function renderMail(s) {
  const L = s.layers, mode = s.mode || '';
  const ser = !!L.serial;
  const label = ser ? '<b>HDLC / PPP</b><span>serial link: no MAC addresses</span>' : `<b>SHIP TO</b><code>${esc(L.dmac)}</code><b>FROM</b><code>${esc(L.smac)}</code>`;
  const old = mode === 'swap' && L.prev ? `<div class="m-old">${L.prev.serial ? '<b>HDLC / PPP</b>' : `<b>TO</b><code>${esc(L.prev.dmac)}</code><b>FROM</b><code>${esc(L.prev.smac)}</code>`}</div>` : '';
  const ttl = mode === 'swap' ? `<s>${L.ttl + 1}</s><em>${L.ttl}</em>` : `<em>${L.ttl}</em>`;
  const l4 = esc(L.l4name || 'ICMP');
  return `<div class="mail ${mode}${ser ? ' ser' : ''}" role="img" aria-label="Encapsulation shown as mail: data in an ${l4} folder, in an IP envelope addressed ${esc(L.sip)} to ${esc(L.dip)}, in a frame box labelled with MAC addresses">
    <div class="m-box">
      <div class="m-flap l"></div><div class="m-flap r"></div>
      <div class="m-labels"><div class="m-label">${label}<small>frame · this hop only</small></div>${old}</div>
      <div class="m-env">
        <div class="m-stamp"><span>TTL</span>${ttl}</div>
        <div class="m-addr"><b>To</b> ${esc(L.dip)}<br><b>From</b> ${esc(L.sip)}<small>IP packet · end to end</small></div>
        <div class="m-in"><span class="m-note">${l4}<i>${esc(L.l4 || 'Echo Request')}</i></span><span class="m-letter">data</span></div>
      </div>
      <div class="m-tape">FCS</div>
    </div>
    <div class="m-key"><span><i class="k-letter"></i>letter = data</span><span><i class="k-note"></i>folder = ${l4}</span><span><i class="k-env"></i>envelope = IP packet</span><span><i class="k-box"></i>box = ${ser ? 'serial frame' : 'Ethernet frame'}</span><span><i class="k-tape"></i>seal = FCS</span></div>
  </div>`;
}
// a host's screen in the text panel (the same lines appear on its 3D monitor)
function renderTerm(tm) {
  const lines = tm.lines.slice(-8);
  const cls = t => /^Reply from .*bytes=|^!!!|Success rate is [1-9]|^Connected|IPv[46] Address|Default Gateway|Connected to/.test(t) ? 'ok' : /timed out|unreachable|failed|^\.\.\.\.\.|Success rate is 0/i.test(t) ? 'bad' : /^(C:\\|\S+[#>]\S*$|\S+#\S)/.test(t) ? 'cmd' : '';
  return `<div class="pcwin ${tm.cap ? 'cap' : ''}"><div class="pcwin-bar">${sic(tm.cap ? 'capture' : 'screen')}<span>${esc(tm.dev ? tm.dev + ' · ' : '')}${esc(tm.title || 'Command Prompt')}</span></div><pre>${lines.map((l, k) => { const [t, col] = Array.isArray(l) ? l : [l, null]; return `<span class="${cls(t)}${k === lines.length - 1 ? ' new' : ''}" style="--n:${Math.max(1, t.length)}${col ? `;color:${col}` : ''}">${esc(t) || ' '}</span>`; }).join('\n')}<b class="cur"></b></pre></div>`;
}
// what happens inside a switch or router for this frame, with its real tables
function renderInside(x) {
  return `<div class="ins ${x.kind}"><div class="ins-h">${sic('chip')}<b>Inside ${esc(x.dev)}</b><span>${x.kind === 'router' ? 'Layer 3: route, then reframe' : 'Layer 2: learn, look up, forward'}</span></div>
    <div class="ins-flow">${x.flow.map(([ic, t, d], k) => `<div class="ins-st" style="--k:${k}">${sic(ic)}<b>${t}</b><span>${d}</span></div>`).join('')}</div>
    ${(x.tables || []).map(tb => `<div class="ins-tt">${tb.title}</div><div class="ins-w"><table class="ins-t"><tr>${tb.head.map(h => `<th>${h}</th>`).join('')}</tr>${tb.rows.map((r, k) => `<tr class="${k === tb.hot ? 'hot' : ''}">${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>`).join('')}
  </div>`;
}
// "Apply it" on a GUI: a mock WLC web page with fields to fill in
function renderForm(f) {
  const field = fl => {
    const id = `wf-${fl.k}`;
    const ctl = fl.type === 'select' ? `<select id="${id}" data-k="${fl.k}"><option value="">— select —</option>${fl.opts.map(o => `<option>${esc(o)}</option>`).join('')}</select>`
      : fl.type === 'check' ? `<input type="checkbox" id="${id}" data-k="${fl.k}"><span class="wf-ck">${esc(fl.text || 'Enabled')}</span>`
      : `<input type="text" id="${id}" data-k="${fl.k}" autocomplete="off" spellcheck="false" ${fl.ph ? `placeholder="${esc(fl.ph)}"` : ''}>`;
    return `<label class="wf" for="${id}"><span>${esc(fl.label)}</span><div>${ctl}</div></label>`;
  };
  return `<div class="wlc"><p class="ap-q">${sic('term')}<span><b>Apply it:</b> ${f.task}</span></p>
    <div class="wlc-ui"><div class="wlc-top"><b>cisco</b>${['MONITOR', 'WLANs', 'CONTROLLER', 'WIRELESS', 'SECURITY', 'MANAGEMENT'].map(t => `<span class="${t === f.menu ? 'on' : ''}">${t}</span>`).join('')}</div>
    <div class="wlc-crumb">${esc(f.title)}</div>
    ${f.sections.map(sc => `<fieldset><legend>${esc(sc.name)}</legend>${sc.fields.map(field).join('')}</fieldset>`).join('')}
    <div class="row wlc-btns"><button class="btn small primary" data-wf="apply">Apply</button><button class="btn small" data-wf="show">Show answer</button><span class="muted wlc-n"></span></div></div>
    <p class="ap-why"></p></div>`;
}
function wireForm(box, f, won) {
  const all = f.sections.flatMap(sc => sc.fields);
  const val = fl => { const el = box.querySelector(`[data-k="${fl.k}"]`); return fl.type === 'check' ? el.checked : el.value.trim(); };
  box.querySelector('[data-wf="apply"]').onclick = () => {
    let bad = 0;
    for (const fl of all) {
      const ok = fl.type === 'check' ? val(fl) === fl.a : fl.ci ? String(val(fl)).toLowerCase() === String(fl.a).toLowerCase() : val(fl) === fl.a;
      const lab = box.querySelector(`[data-k="${fl.k}"]`).closest('.wf'); lab.classList.toggle('ok', ok); lab.classList.toggle('bad', !ok); if (!ok) bad++;
      lab.title = ok ? '' : fl.hint || '';
    }
    const why = box.querySelector('.ap-why');
    if (!bad) { why.innerHTML = `<b class="yes">${sic('check')}WLAN saved.</b> ${deco(f.why)}`; won?.(); box.querySelector('.wlc').classList.add('solved'); box.querySelector('.wlc-n').textContent = ''; }
    else { const wrong = all.filter(fl => box.querySelector(`[data-k="${fl.k}"]`).closest('.wf').classList.contains('bad')); why.innerHTML = `<b class="no">${bad} field${bad > 1 ? 's' : ''} still wrong:</b> ${wrong.slice(0, 3).map(fl => `<b>${esc(fl.label)}</b>${fl.hint ? ` (${esc(fl.hint)})` : ''}`).join(', ')}${wrong.length > 3 ? ` and ${wrong.length - 3} more (highlighted in red)` : ''}.`; const u = box.querySelector('.wlc-ui'); u.classList.remove('shake'); void u.offsetWidth; u.classList.add('shake'); }
    why.scrollIntoView({ block: 'nearest' });
  };
  box.querySelector('[data-wf="show"]').onclick = () => { for (const fl of all) { const el = box.querySelector(`[data-k="${fl.k}"]`); if (fl.type === 'check') el.checked = fl.a; else el.value = fl.a; } };
}

// VLAN tag note when a frame crosses a trunk link (switch-switch or switch-router)
function trunkNote(net, path, a) {
  const links = [];
  let vlan = null;
  for (let k = 0; k + 1 < path.length; k++) {
    const l = net.links.find(([p, , q]) => (p === path[k] && q === path[k + 1]) || (p === path[k + 1] && q === path[k]));
    if (!l) continue;
    const [p, pi, q, qi] = l;
    const sp = net.devs[p].ifaces[pi], sq = net.devs[q].ifaces[qi];
    if (k === 0) { const sw = sp.sw ? sp : sq.sw ? sq : null; if (sw && net.opMode(sw === sp ? p : q, sw === sp ? pi : qi) === 'access') vlan = sw.sw.access; }
    const isTrunk = (sp.sw && net.opMode(p, pi) === 'trunk') || (sq.sw && net.opMode(q, qi) === 'trunk');
    if (isTrunk) links.push(`${path[k]}–${path[k + 1]}`);
  }
  if (a?.out && a.out.includes('.')) vlan = net.devs[a.dev].ifaces[a.out]?.dot1q ?? vlan;
  if (!links.length) return '';
  return ` On the trunk ${links.join(', ')} the frame carries an <b>802.1Q tag${vlan != null ? ` (VLAN ${vlan})` : ''}</b> so the next device knows its VLAN; the tag is removed before it leaves on an access port.`;
}

// ---------- scenes ----------
// res = engine test() result; src = device that started; dstIp = string
export function pingScene(lab, net, src, dstIp, res, { proto = 'icmp', port, arpFirst = false } = {}) {
  const steps = [];
  const l4name = proto === 'icmp' ? 'ICMP' : 'TCP';
  const l4 = proto === 'icmp' ? 'Echo Request' : `SYN → port ${port}`;
  const l4r = proto === 'icmp' ? 'Echo Reply' : `SYN-ACK from port ${port}`;
  const srcIp = net.srcIpFor(src, ip2n(dstIp));
  if (srcIp == null) return null;
  const hops = res.hops || [];
  const replyOnly = res.dir === 'reply';
  const sd = net.devs[src];
  const isHost = sd.kind !== 'router';
  let ttl = isHost ? 128 : 255;
  let prevL2 = null;
  // what the source's screen shows (Command Prompt or router console), and a capture on the destination
  const hn = n => net.devs[n]?.kind === 'router' || net.devs[n]?.kind === 'switch' ? net.devs[n].hostname : n;
  const app = { 80: 'http', 443: 'https', 22: 'ssh', 23: 'telnet', 21: 'ftp' }[port] || 'connect';
  const head = !isHost ? [`${hn(src)}#ping ${dstIp}`, 'Type escape sequence to abort.', `Sending 5, 100-byte ICMP Echos to ${dstIp}, timeout is 2 seconds:`]
    : proto === 'icmp' ? [`C:\\> ping ${dstIp}`, '', `Pinging ${dstIp} with 32 bytes of data:`] : [`C:\\> ${app} ${dstIp}`, `Connecting to ${dstIp} port ${port}...`];
  const term = lines => ({ [src]: { term: { title: isHost ? 'Command Prompt' : `${hn(src)} console`, lines } } });
  const T0 = term(head);
  const routersOn = (hops || []).slice(1, -1).filter(h => isRouter(lab, h.dev)).length;
  const portToward = (a, b) => { const l = net.links.find(([p, , q]) => (p === a && q === b) || (p === b && q === a)); return l ? (l[0] === a ? l[1] : l[3]) : null; };

  // local or remote?
  let firstNext = hops[1]?.dev;
  if (!replyOnly) {
    let why = '';
    if (isHost) {
      const nic = sd.ifaces[Object.keys(sd.ifaces)[0]];
      const local = nic.ip != null && netOf(ip2n(dstIp), nic.mask) === netOf(nic.ip, nic.mask);
      why = local ? `${dstIp} is on the <b>same network</b> as ${src} (${n2ip(nic.ip)}), so the frame goes straight to that host.`
        : `${dstIp} is on a <b>different network</b>, so ${src} sends the frame to its <b>default gateway</b> (${sd.gw != null ? n2ip(sd.gw) : 'none set!'}).`;
    }
    const h0 = hops[0], h1 = hops[1];
    prevL2 = { dmac: h1 ? mac(net, h1.dev, h1.in) : '?', smac: h0?.out ? mac(net, src, h0.out) : '?', serial: /^Serial/.test(h0?.out || '') };
    steps.push({ focus: [src], screens: T0, caption: `<b>${src}</b> builds the packet: <b>encapsulation</b>. The ${l4name} message is wrapped in an IP header (source ${n2ip(srcIp)} → destination ${dstIp}), then in an Ethernet frame for the first hop. ${why}`,
      stack: { mode: 'build', layers: { dmac: h1 ? mac(net, h1.dev, h1.in) : '?', smac: h0?.out ? mac(net, src, h0.out) : '?', sip: n2ip(srcIp), dip: dstIp, ttl, l4name, l4 } } });
  }
  if (arpFirst && firstNext) {
    const out = hops[0]?.out;
    const members = out ? net.segMembers(src, out).filter(m => m.d !== src).map(m => m.d) : [];
    const target = hops[1];
    const tIp = target ? n2ip(net.devs[target.dev].ifaces[target.in].ip) : '?';
    steps.push({ focus: [src, ...members], moves: members.map(m => ({ path: devPath(lab, net, src, m), label: 'ARP?', cls: 'arp' })), stack: null,
      caption: `First, <b>ARP</b>: ${src} doesn't know the MAC address of ${tIp}. It broadcasts "<i>Who has ${tIp}?</i>" to <b>FFFF.FFFF.FFFF</b>. The switch floods it to every device in the VLAN.` });
    steps.push({ focus: [src, target.dev], moves: [{ path: devPath(lab, net, target.dev, src), label: 'ARP reply', cls: 'arp' }],
      caption: `Only ${target.dev} owns ${tIp}, so it replies by <b>unicast</b>: "<i>${tIp} is at ${mac(net, target.dev, target.in)}</i>". ${src} caches it (see <code>arp -a</code>). This is why the first ping often times out.` });
  }
  if (replyOnly) steps.push({ focus: [hops[0]?.dev], caption: `The request reached <b>${hops[0]?.dev}</b>. Now it must send the <b>${l4r}</b> back, and the reply needs its own path: every router must also have a route <b>back</b> to ${n2ip(srcIp)}.` });
  // walk the request (or the reply, if only the reply was recorded)
  const label = replyOnly ? l4r : l4name;
  for (let k = 0; k + 1 < hops.length; k++) {
    const a = hops[k], b = hops[k + 1];
    const path = devPath(lab, net, a.dev, b.dev);
    const sws = path.slice(1, -1);
    let inside = null;
    if (sws.length) {
      const sw = sws[0], sd2 = net.devs[sw], inIf = portToward(sw, path[0]), outIf = portToward(sw, path[2]);
      const smac = a.out ? mac(net, a.dev, a.out) : '?', dmac = mac(net, b.dev, b.in);
      const acc = [inIf, outIf].find(n => n && net.opMode(sw, n) === 'access');
      const vl = acc ? sd2.ifaces[acc].sw.access : 1, trunkOut = outIf && net.opMode(sw, outIf) === 'trunk';
      if (inIf && outIf) inside = { kind: 'switch', dev: sw, flow: [['in', 'Frame in', `on ${shortIf(inIf)}`], ['learn', 'Learn', `source <code>${smac}</code> lives on ${shortIf(inIf)}`], ['look', 'Look up', `destination <code>${dmac}</code>`], ['out', 'Forward', `out ${shortIf(outIf)} only${trunkOut ? ', adding an 802.1Q tag' : ''}`]],
        tables: [{ title: 'MAC address table (kept in the switching ASIC)', head: ['VLAN', 'MAC address', 'Type', 'Port'], rows: [[vl, smac, 'DYNAMIC', shortIf(inIf)], [vl, dmac, 'DYNAMIC', shortIf(outIf)]], hot: 1 }] };
    }
    steps.push({ focus: path, moves: [{ path, label, cls: replyOnly ? 'reply' : '' }], xray: inside ? sws[0] : undefined, inside,
      caption: sws.length ? `The frame crosses <b>${sws.join(', ')}</b>. A switch only reads the <b>destination MAC</b> (${mac(net, b.dev, b.in)}), looks it up in its MAC address table and forwards it out one port. Layer 2 only: the IP header is untouched.${trunkNote(net, path, a)}`
        : `The frame travels the link from ${a.dev} to ${b.dev}${a.out ? ` (out ${shortIf(a.out)})` : ''}.` });
    const last = k + 1 === hops.length - 1;
    if (isRouter(lab, b.dev) && !(last && res.ok)) {
      const nxt = hops[k + 2];
      ttl--;
      const r = b.route;
      const routeTxt = r ? `<b>${r.code} ${n2ip(r.net)}/${r.len}</b> → out ${shortIf(b.out)}` : 'no matching route';
      const natTxt = b.nat ? ` <b>NAT</b>: because it moves from an inside to an outside interface, the ${b.nat.dir === 'out' ? 'source' : 'destination'} address is rewritten <b>${n2ip(b.nat.from)} → ${n2ip(b.nat.to)}</b>${b.nat.dir === 'out' ? ' (inside local → inside global)' : ''}.` : '';
      if (b.out && nxt) {
        const curL2 = prevL2;
        prevL2 = { dmac: mac(net, nxt.dev, nxt.in), smac: mac(net, b.dev, b.out), serial: /^Serial/.test(b.out) };
        const rs = net.routes(b.dev);
        let hot = r ? rs.findIndex(x => x.code === r.code && x.net === r.net && x.len === r.len) : -1;
        let rows = rs.slice(0, 7);
        if (hot >= 7) { rows = [...rs.slice(0, 6), rs[hot]]; hot = 6; }
        const nhIp = net.devs[nxt.dev]?.ifaces[nxt.in]?.ip;
        const ser = /^Serial/.test(b.out);
        const inside = { kind: 'router', dev: b.dev, flow: [['in', 'Frame in', `${shortIf(b.in || '')} · FCS checked`], ['unwrap', 'Unwrap', 'the old frame is thrown away'], ['route', 'Route lookup', `${n2ip(b.pkt?.dst ?? ip2n(dstIp))} → ${r ? `${r.code} ${n2ip(r.net)}/${r.len}` : 'no match'}`], ser ? ['plug', 'Serial', 'no MAC address needed'] : ['card', 'ARP', `${nhIp != null ? n2ip(nhIp) : 'next hop'} → <code>${mac(net, nxt.dev, nxt.in)}</code>`], ['clock', 'TTL', `${ttl + 1} → ${ttl}`], ['box', 'New frame', `out ${shortIf(b.out)}`]],
          tables: [{ title: 'Routing table (in RAM)', head: ['Code', 'Network', 'Via', 'Out'], rows: rows.map(x => [x.code, `${n2ip(x.net)}/${x.len}`, x.hops?.[0]?.nh != null ? n2ip(x.hops[0].nh) : 'connected', shortIf(x.hops?.[0]?.ifn || '')]), hot },
            ...(!ser && nhIp != null ? [{ title: 'ARP table', head: ['IP address', 'MAC address', 'Interface'], rows: [[n2ip(nhIp), mac(net, nxt.dev, nxt.in), shortIf(b.out)]], hot: 0 }] : [])] };
        steps.push({ focus: [b.dev], xray: b.dev, inside, moves: b.in ? [{ inside: { dev: b.dev, from: b.in, to: b.out }, label: `TTL ${ttl}`, cls: 'ttl' }] : undefined, caption: `<b>${b.dev}</b> (router) <b>de-encapsulates</b>: it strips the Ethernet frame and reads the destination IP ${n2ip(b.pkt?.dst ?? ip2n(dstIp))}. The routing table's longest match is ${routeTxt}. TTL drops by 1, then it <b>re-encapsulates</b> ${/^Serial/.test(b.out) ? 'in a new <b>HDLC/PPP</b> frame for the serial link (serial links have no MAC addresses)' : 'in a new Ethernet frame with new MAC addresses'}.${natTxt}`,
          stack: { mode: 'swap', hot: ['eth', 'ip'], layers: { prev: curL2, serial: /^Serial/.test(b.out), dmac: mac(net, nxt.dev, nxt.in), smac: mac(net, b.dev, b.out), sip: n2ip(b.pkt?.src ?? srcIp), dip: n2ip(b.pkt?.dst ?? ip2n(dstIp)), ttl, l4name, l4: replyOnly ? l4r : l4 }, note: 'The IP addresses stay the same end to end (unless NAT rewrites them). The MAC addresses change at every router.' } });
      }
    }
  }
  const end = hops[hops.length - 1]?.dev || src;
  const ek = net.devs[end]?.kind;
  const capOn = (ek === 'pc' || ek === 'server') && end !== src;
  const cap = extra => capOn ? { [end]: { term: { title: 'Packet capture', cap: true, lines: [['No. Source → Destination  Proto  Info', '#aab2b9'], `1  ${n2ip(srcIp)} → ${dstIp}  ${l4name}  ${l4}`, ...extra] } } } : {};
  const replyTtl = (isRouter(lab, end) ? 255 : 128) - routersOn;
  const okLines = !isHost ? [...head, '!!!!!', 'Success rate is 100 percent (5/5), round-trip min/avg/max = 1/1/2 ms']
    : proto === 'icmp' ? [...head, `Reply from ${dstIp}: bytes=32 time=1ms TTL=${replyTtl}`, `Reply from ${dstIp}: bytes=32 time<1ms TTL=${replyTtl}`, '', `Packets: Sent = 4, Received = 4, Lost = 0 (0% loss)`] : [...head, `Connected to ${dstIp} (port ${port}).`];
  const badLines = !isHost ? [...head, '.....', 'Success rate is 0 percent (0/5)']
    : proto === 'icmp' ? [...head, 'Request timed out.', 'Request timed out.', '', 'Packets: Sent = 4, Received = 0, Lost = 4 (100% loss)'] : [...head, `Connection to ${dstIp} port ${port} failed: timed out.`];
  if (res.ok) {
    steps.push({ focus: [end], screens: { ...T0, ...cap([]) }, mark: { dev: end, kind: 'ok' }, caption: `It arrives at <b>${end}</b>, which sees its own IP. It <b>de-encapsulates</b> up the layers (Ethernet → IP → ${l4name}) and answers with an <b>${l4r}</b>.`, stack: { mode: 'unwrap', layers: { dmac: '…', smac: '…', sip: n2ip(srcIp), dip: dstIp, ttl, l4name, l4 } } });
    const back = res.back || [];
    if (back.length > 1) {
      const full = []; for (let k = 0; k + 1 < back.length; k++) { const p = devPath(lab, net, back[k].dev, back[k + 1].dev); full.push(...(full.length ? p.slice(1) : p)); }
      steps.push({ focus: full, screens: { ...T0, ...cap([`2  ${dstIp} → ${n2ip(srcIp)}  ${l4name}  ${l4r}`]) }, moves: [{ path: full, label: l4r, cls: 'reply' }], stack: null, caption: `The reply makes the return trip, encapsulated again with the IP addresses swapped (${dstIp} → ${n2ip(srcIp)}). Every router on the way does the same lookup-and-reframe.` });
    }
    steps.push({ focus: [src], screens: { ...cap([`2  ${dstIp} → ${n2ip(srcIp)}  ${l4name}  ${l4r}`]), ...term(okLines) }, mark: { dev: src, kind: 'ok' }, caption: proto === 'icmp' ? `✅ The reply reaches <b>${src}</b>: <b>success</b>. A two-way Layer 3 path exists between the devices.` : `✅ The TCP connection succeeds: the server is reachable <b>and</b> nothing (such as an ACL) blocks port ${port}.` });
  } else {
    const kind = res.acl ? 'shield' : 'x';
    steps.push({ focus: [end, src], screens: term(badLines), mark: { dev: end, kind }, caption: `❌ <b>${replyOnly ? 'The request arrived, but the reply failed' : 'The packet stops here'}</b> at <b>${end}</b>: ${esc(res.reason || 'no reply')}.${res.acl ? ' An ACL entry matched this traffic with <b>deny</b>, or nothing matched and the implicit <b>deny any</b> dropped it.' : / route/.test(res.reason || '') ? ' A router can only forward to networks in its routing table (or via a default route).' : /ARP|gateway/.test(res.reason || '') ? ' Check the IP address, mask and default gateway, and that the interface is up.' : ''}` });
  }
  return { title: `${proto === 'icmp' ? 'Ping' : proto.toUpperCase() + ' test'}: ${src} → ${dstIp}`, steps };
}

export function ospfScene(lab, net, a, b, ifn) {
  const path = devPath(lab, net, a, b);
  const bcast = net.ospfNetType(net.devs[a], ifn) === 'broadcast';
  const ridA = n2ip(net.rid(net.devs[a])), ridB = n2ip(net.rid(net.devs[b]));
  const master = ip2n(ridA) > ip2n(ridB) ? a : b;
  const S = (state, moves, caption) => ({ state, moves, caption, focus: path });
  return { title: `OSPF adjacency: ${a} ↔ ${b}`, steps: [
    S('Down', [], `${a} and ${b} both run OSPF on this link. No Hellos have been heard yet: state <b>Down</b>.`),
    S('Init', [{ path, label: 'Hello', cls: 'ospf' }], `${a} sends a <b>Hello</b> to multicast <b>224.0.0.5</b> every 10 s. ${b} receives it: state <b>Init</b>. The Hello carries the area, subnet mask, hello/dead timers and router ID (${ridA}). <b>These must match</b> for the routers to continue.`),
    S('2-Way', [{ path: [...path].reverse(), label: 'Hello', cls: 'ospf' }], `${b} replies with its own Hello, which lists ${ridA} as a seen neighbor. Each router sees itself in the other's Hello: <b>2-Way</b>. ${bcast ? 'This is a broadcast (Ethernet) network, so a <b>DR/BDR election</b> happens here (highest priority, then highest router ID).' : 'This is a point-to-point link: <b>no DR/BDR election</b>.'}`),
    S('ExStart', [{ path, label: 'DBD', cls: 'ospf' }, { path: [...path].reverse(), label: 'DBD', cls: 'ospf' }], `<b>ExStart</b>: they choose who leads the exchange. The higher router ID (${master}) becomes master.`),
    S('Exchange', [{ path, label: 'DBD', cls: 'ospf' }, { path: [...path].reverse(), label: 'DBD', cls: 'ospf' }], `<b>Exchange</b>: they swap <b>Database Description</b> packets, a summary list of every LSA each one knows.`),
    S('Loading', [{ path: [...path].reverse(), label: 'LSR', cls: 'ospf' }, { path, label: 'LSU', cls: 'ospf' }], `<b>Loading</b>: each router requests (<b>LSR</b>) the LSAs it is missing and receives them in <b>LSU</b> packets, acknowledged with LSAck.`),
    S('Full', [], `✅ <b>Full</b>: both link-state databases are identical. Each router runs SPF (Dijkstra) and installs <b>O</b> routes. You saw this as <code>%OSPF-5-ADJCHG … Loading to FULL</code>, and you can check it with <code>show ip ospf neighbor</code>.`),
  ] };
}

export function dhcpScene(lab, net, pc, server, relay) {
  const toR = devPath(lab, net, pc, relay || server);
  const relayPath = relay ? devPath(lab, net, relay, server) : null;
  const back = [...toR].reverse();
  const d = net.devs[pc], nic = d.ifaces[Object.keys(d.ifaces)[0]];
  const ip = nic.ip != null ? n2ip(nic.ip) : '?', gw = d.gw != null ? n2ip(d.gw) : '?';
  const steps = [];
  const viaRelay = (lbl, cap) => relay ? [{ focus: relayPath, moves: [{ path: relayPath, label: lbl, cls: 'dhcp' }], caption: cap }] : [];
  const dt = lines => ({ [pc]: { term: { title: 'Command Prompt', lines: ['C:\\> ipconfig /renew', '', 'Ethernet adapter:', ...lines] } } });
  const mk = nic.mask != null ? n2ip(nic.mask) : '?';
  steps.push({ focus: toR, screens: dt(['   Waiting for a DHCP server...']), moves: [{ path: toR, label: 'Discover', cls: 'dhcp' }], caption: `<b>D</b>iscover: ${pc} has no address yet, so it <b>broadcasts</b> (source 0.0.0.0, destination 255.255.255.255, UDP 68 → 67): "Is there a DHCP server?"` });
  steps.push(...viaRelay('Discover', `Routers don't forward broadcasts. ${relay}'s <code>ip helper-address</code> <b>relays</b> it as a <b>unicast</b> to ${server}, adding its own interface IP (giaddr) so the server picks the right pool.`));
  steps.push(...(relay ? [{ focus: relayPath, moves: [{ path: [...relayPath].reverse(), label: 'Offer', cls: 'dhcp' }], caption: `${server} picks a free address from the pool matching the giaddr subnet and sends an <b>O</b>ffer back to the relay.` }] : []));
  steps.push({ focus: back, moves: [{ path: back, label: 'Offer', cls: 'dhcp' }], caption: `<b>O</b>ffer: the client is offered <b>${ip}</b>, with gateway ${gw}, plus DNS and lease time. Excluded addresses are never offered.` });
  steps.push({ focus: toR, moves: [{ path: toR, label: 'Request', cls: 'dhcp' }], caption: `<b>R</b>equest: ${pc} broadcasts that it accepts that offer. Broadcasting it also tells any other DHCP servers their offers were declined.` });
  steps.push(...viaRelay('Request', `The relay forwards the Request to ${server}.`));
  steps.push({ focus: back, moves: [{ path: back, label: 'Ack', cls: 'dhcp' }], caption: `<b>A</b>cknowledgment: the server confirms the lease and records it (<code>show ip dhcp binding</code>).` });
  steps.push({ focus: [pc], screens: dt([`   IPv4 Address. . . . . : ${ip}`, `   Subnet Mask . . . . . : ${mk}`, `   Default Gateway . . . : ${gw}`]), mark: { dev: pc, kind: 'ok' }, caption: `✅ ${pc} now uses <b>${ip}</b> with default gateway <b>${gw}</b> (see <code>ipconfig</code>). That's <b>DORA</b>: Discover, Offer, Request, Acknowledgment.` });
  return { title: `DHCP: ${pc} gets an address`, steps };
}
