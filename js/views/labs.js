import { LABS, labById } from '../labs/index.js';
import { buildLab, helpers } from '../labs/kit.js';
import { Session } from '../sim/cli.js';
import { PcSession } from '../sim/pc.js';
import { shortIf } from '../sim/model.js';
import { labRecord, recordLab, domainName, labPref, setLabPref, conceptSeen, markConceptSeen } from '../store.js';
import { explainCommand } from '../labs/explain.js';
import { playScene } from '../labs/anim.js';
import { portSecConcept } from '../labs/concepts.js';
import { sceneForCommand } from '../labs/scenes.js';
import { Topo3D, load3D, webglOK } from '../labs/topo3d.js';
import { esc, md } from '../util.js';

const KIND_LABEL = { config: 'Configure', troubleshoot: 'Troubleshoot' };

export function renderLabs(view) {
  const topics = [...new Set(LABS.map(l => l.topic))];
  let filter = 'All';
  const draw = () => {
    const list = LABS.filter(l => filter === 'All' || l.topic === filter || (filter === 'Troubleshooting' && l.kind === 'troubleshoot'));
    view.innerHTML = `
      <h1>CLI labs</h1>
      <p class="sub">A simulated IOS command line: abbreviations, <code>?</code> help, Tab completion and real <code>show</code> output. Labs are graded live from the network's actual state.</p>
      <div class="tabs">${['All', ...topics, 'Troubleshooting'].map(t => `<button class="${t === filter ? 'on' : ''}" data-t="${esc(t)}">${esc(t)}</button>`).join('')}</div>
      <div class="grid">${list.map(l => {
        const r = labRecord(l.id);
        return `<a class="card" href="#/lab/${l.id}">
          <div class="row" style="margin-bottom:6px"><span class="pill ${l.kind === 'troubleshoot' ? 'warn' : ''}">${KIND_LABEL[l.kind]}</span><span class="pill">${esc(l.topic)}</span>${r?.done ? '<span class="pill good">✓ done</span>' : ''}</div>
          <h3>${esc(l.title)}</h3><p class="muted" style="margin:0">${esc(l.summary)}</p>
          ${l.source ? `<p class="muted" style="margin:6px 0 0;font-size:12px">Based on ${esc(l.source)}</p>` : ''}</a>`;
      }).join('')}</div>`;
    view.querySelectorAll('.tabs button').forEach(b => b.onclick = () => { filter = b.dataset.t; draw(); });
  };
  draw();
}

export function renderLab(view, id) {
  const lab = labById(id);
  if (!lab) { view.innerHTML = '<p>Lab not found. <a href="#/labs">Back to labs</a></p>'; return; }
  let net, sessions, buffers, cur, done = false, revealed = false;

  const init = () => {
    net = buildLab(lab);
    sessions = {}; buffers = {};
    for (const d of lab.devices) {
      sessions[d.name] = d.kind === 'pc' || d.kind === 'server' ? new PcSession(net, d.name) : new Session(net, d.name);
      const dev = net.devs[d.name];
      if (dev.lines?.con.login) { const s = sessions[d.name]; s.ask('', () => s.loginFlow(dev.lines.con, true)); }
      buffers[d.name] = (d.kind === 'pc' || d.kind === 'server') ? `Packet Tracer PC Command Line 1.0\n` : `\n${dev.hostname} con0 is now available\n\nPress RETURN to get started.\n\n`;
    }
    cur = lab.devices.find(d => d.kind === 'router' || d.kind === 'switch')?.name || lab.devices[0].name;
  };
  init();

  view.innerHTML = `
    <p style="margin:0 0 6px"><a href="#/labs">← Labs</a></p>
    <div class="row"><h1 style="margin:0">${esc(lab.title)}</h1></div>
    <div class="row" style="margin:6px 0 14px"><span class="pill ${lab.kind === 'troubleshoot' ? 'warn' : ''}">${KIND_LABEL[lab.kind]}</span><span class="pill">${esc(lab.topic)}</span><span class="pill">${esc(domainName(lab.domain))}</span>${lab.source ? `<span class="pill">${esc(lab.source)}</span>` : ''}</div>
    <div class="lab-wrap">
      <div>
        <div class="topo-wrap" id="topowrap">
          <div class="topo" id="topo"></div>
          <div class="t3-host" id="topo3d" hidden></div>
          <div class="t3-bar" id="t3bar"></div>
          <div class="t3-legend" id="t3leg" hidden><span><i class="led up"></i>link up</span><span><i class="led err"></i>err-disabled</span><span><i class="led off"></i>down / shut</span><span><i class="cb eth"></i>Ethernet</span><span><i class="cb trunk"></i>Trunk</span><span><i class="cb serial"></i>Serial</span><span class="t3-tipz">Double-click a device to zoom to it · Ctrl + scroll zooms where you point</span></div>
        </div>
        <div class="dev-tabs" id="tabs"></div>
        <div class="term" id="term"></div>
        <div class="keys" id="keys"><button data-k="Tab">Tab</button><button data-k="?">?</button><button data-k="ArrowUp">↑</button><button data-k="ArrowDown">↓</button><button data-k="z">Ctrl+Z</button></div>
        <div class="explain card" id="explain"></div>
        <p class="muted" style="font-size:12.5px;margin:6px 0 0">Tips: <code>?</code> lists options · Tab completes · ↑/↓ history · Ctrl+Z leaves config mode · click a device to open its console.</p>
      </div>
      <div class="side">
        <div class="side-bar" id="sidebar"><b>Lab panel</b><span class="sb-btns"><button data-sm="pin" title="Pin beside the terminal: stays in view while you scroll · drag its left edge to resize">📌 Pin</button><button data-sm="float" title="Float as a window: drag its title bar to move it, drag the bottom-right corner to resize">🗗 Float</button><button data-sm="scroll" title="Scroll with the page">↕ Scroll</button><button data-sm="mini" class="sb-mini" title="Minimise / restore">–</button></span></div>
        <div class="card"><h3>Objectives</h3><ul class="objs" id="objs"></ul><div id="donebox"></div></div>
        <div class="card task" style="margin-top:12px"><h3>Tasks</h3>${md(lab.tasks)}</div>
        ${lab.actions?.length ? `<div class="card" style="margin-top:12px"><h3>Physical actions</h3><p class="muted" style="margin:0 0 8px;font-size:13px">Things you would do with cables or devices in Packet Tracer.</p><div class="row">${lab.actions.map((a, k) => `<button class="btn small" data-act="${k}">${esc(a.label)}</button>`).join('')}</div></div>` : ''}
        ${lab.addressing?.length ? `<div class="card" style="margin-top:12px"><h3>Addressing table</h3><table class="addr"><tr><th>Device</th><th>Interface</th><th>IP address</th><th>Mask</th><th>Gateway</th></tr>${lab.addressing.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table></div>` : ''}
        ${lab.questions?.length ? `<div class="card task" style="margin-top:12px"><h3>Questions</h3>${lab.questions.map((q, k) => `<p><strong>${k + 1}.</strong> ${esc(q.q)}<br><button class="btn small" data-qa="${k}">Show answer</button><span class="muted" id="qa${k}" hidden> ${esc(q.a)}</span></p>`).join('')}</div>` : ''}
        <div class="card" style="margin-top:12px"><h3>Help</h3><div class="row"><button class="btn small" id="sol">Show solution</button><button class="btn small" id="reset">Reset lab</button></div><div id="solbox"></div></div>
      </div>
    </div>`;

  const term = view.querySelector('#term');
  const topo = view.querySelector('#topo');
  const tabs = view.querySelector('#tabs');
  const objs = view.querySelector('#objs');
  const explainBox = view.querySelector('#explain');
  const keysBar = view.querySelector('#keys');
  const wide = window.matchMedia('(min-width: 1001px)');
  const placeExplain = () => { if (wide.matches) view.querySelector('#sidebar').after(explainBox); else (view.querySelector('.term-block') || keysBar).after(explainBox); };
  placeExplain(); wide.addEventListener?.('change', placeExplain);
  // the lab panel (objectives, tasks…) can scroll with the page, stay pinned beside the terminal, or float as a window
  {
    const side = view.querySelector('.side'), wrap = view.querySelector('.lab-wrap'), bar = view.querySelector('#sidebar');
    const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
    const keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
    let mode = load('labSideMode', 'pin');
    const clamp = () => {
      if (mode !== 'float') return;
      const r = side.getBoundingClientRect();
      side.style.left = Math.max(4, Math.min(r.left, innerWidth - Math.min(r.width, innerWidth) - 4)) + 'px';
      const top = Math.max(4, Math.min(r.top, innerHeight - 44));
      side.style.top = top + 'px'; side.style.maxHeight = (innerHeight - top - 8) + 'px'; // never runs off the bottom of the screen
    };
    const setMode = m => {
      mode = ['pin', 'float', 'scroll'].includes(m) ? m : 'pin'; keep('labSideMode', mode);
      wrap.classList.toggle('pin', mode === 'pin'); wrap.classList.toggle('floating', mode === 'float'); side.classList.toggle('float', mode === 'float');
      bar.querySelectorAll('[data-sm]').forEach(b => b.classList.toggle('on', b.dataset.sm === mode));
      if (mode === 'float') {
        const p = load('labSidePos', null), w = Math.min(p?.w || 380, innerWidth - 16);
        side.style.width = w + 'px'; side.style.height = p?.h ? Math.min(p.h, innerHeight - 16) + 'px' : '';
        side.style.left = (p ? p.x : innerWidth - w - 18) + 'px'; side.style.top = (p ? p.y : Math.max(70, innerHeight * 0.12)) + 'px';
        side.classList.toggle('mini', !!p?.mini); clamp();
      } else { side.style.left = side.style.top = side.style.width = side.style.height = side.style.maxHeight = ''; side.classList.remove('mini'); }
    };
    const save = () => { if (mode !== 'float') return; const r = side.getBoundingClientRect(); keep('labSidePos', { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: side.style.height ? Math.round(r.height) : 0, mini: side.classList.contains('mini') }); };
    bar.querySelectorAll('[data-sm]').forEach(b => b.onclick = () => { if (b.dataset.sm === 'mini') { side.classList.toggle('mini'); save(); } else setMode(b.dataset.sm); });
    // drag the floating panel by its title bar
    bar.addEventListener('pointerdown', e => {
      if (mode !== 'float' || e.target.closest('button')) return;
      const r = side.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
      bar.setPointerCapture(e.pointerId); bar.classList.add('drag');
      const mv = ev => { side.style.left = (ev.clientX - dx) + 'px'; side.style.top = (ev.clientY - dy) + 'px'; clamp(); };
      const up = () => { bar.removeEventListener('pointermove', mv); bar.removeEventListener('pointerup', up); bar.classList.remove('drag'); save(); };
      bar.addEventListener('pointermove', mv); bar.addEventListener('pointerup', up);
    });
    // remember a size changed with the corner grip
    new ResizeObserver(() => { if (mode === 'float' && !side.classList.contains('mini')) save(); }).observe(side); // the corner grip sets width/height inline
    const onResize = () => { if (!side.isConnected) { removeEventListener('resize', onResize); return; } clamp(); };
    addEventListener('resize', onResize);
    // Pin mode: drag the panel's left edge to make it wider or narrower (double-click the edge to reset)
    const split = document.createElement('div'); split.className = 'side-split'; split.title = 'Drag to resize the panel · double-click to reset'; wrap.appendChild(split);
    const maxW = () => Math.max(280, Math.min(760, wrap.clientWidth * 0.6));
    const setW = w => { if (w) wrap.style.setProperty('--side-w', Math.round(Math.max(260, Math.min(w, maxW()))) + 'px'); else wrap.style.removeProperty('--side-w'); };
    setW(load('labSideW', 0));
    split.addEventListener('pointerdown', e => {
      e.preventDefault(); split.setPointerCapture?.(e.pointerId); split.classList.add('drag'); document.body.classList.add('side-resizing');
      const right = wrap.getBoundingClientRect().right;
      const mv = ev => setW(right - ev.clientX - 8);
      const up = () => { split.removeEventListener('pointermove', mv); split.removeEventListener('pointerup', up); split.classList.remove('drag'); document.body.classList.remove('side-resizing'); keep('labSideW', parseInt(wrap.style.getPropertyValue('--side-w')) || 0); };
      split.addEventListener('pointermove', mv); split.addEventListener('pointerup', up);
    });
    split.addEventListener('dblclick', () => { setW(0); keep('labSideW', 0); });
    setMode(mode);
  }
  // every section (terminal, objectives, tasks, addressing, questions, help…) can pop out as its own window:
  // drag its title to move it, drag the bottom-right corner to resize, fold it up, or dock it back
  {
    const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
    const st = load('labPanels', {}), saveSt = () => { try { localStorage.setItem('labPanels', JSON.stringify(st)); } catch {} };
    let z = 80;
    const tb = document.createElement('div'); tb.className = 'term-block';
    tb.innerHTML = '<div class="pk-head"><b>Terminal</b></div>';
    tabs.before(tb); tb.append(tabs, term, keysBar);
    const clampEl = el => {
      const r = el.getBoundingClientRect();
      const x = Math.max(4, Math.min(r.left, innerWidth - Math.min(r.width, innerWidth - 8) - 4)), y = Math.max(4, Math.min(r.top, innerHeight - 40));
      el.style.left = x + 'px'; el.style.top = y + 'px'; el.style.maxHeight = (innerHeight - y - 6) + 'px';
    };
    const panels = [];
    const makePanel = (el, key, head) => {
      if (!el || !head) return;
      el.classList.add('pk'); el.dataset.pk = key;
      const btns = document.createElement('span'); btns.className = 'pk-btns';
      btns.innerHTML = '<button data-pa="min" title="Fold up / open">–</button><button data-pa="pop" title="Pop out as a window you can move and resize">⧉</button>';
      head.appendChild(btns);
      const s = () => (st[key] = st[key] || {});
      const record = () => { if (!el.classList.contains('pk-float')) return; const r = el.getBoundingClientRect(); Object.assign(s(), { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: el.classList.contains('pk-min') ? s().h || 0 : (el.style.height ? Math.round(r.height) : 0) }); saveSt(); };
      const front = () => { el.style.zIndex = ++z; };
      const pop = (on, fromRect) => {
        el.classList.toggle('pk-float', on); s().float = on;
        btns.querySelector('[data-pa="pop"]').textContent = on ? '⇲' : '⧉';
        btns.querySelector('[data-pa="pop"]').title = on ? 'Dock back into the page' : 'Pop out as a window you can move and resize';
        if (on) {
          const p = st[key], r = fromRect;
          const w = Math.min(p.w || (key === 'term' ? Math.min(760, r?.width || 640) : Math.max(320, Math.min(440, r?.width || 380))), innerWidth - 12);
          el.style.width = w + 'px';
          el.style.height = p.h ? Math.min(p.h, innerHeight - 12) + 'px' : (key === 'term' ? Math.min(480, innerHeight - 40) + 'px' : '');
          el.style.left = (p.x ?? Math.max(8, (r ? r.left + 24 : innerWidth - w - 24))) + 'px';
          el.style.top = (p.y ?? Math.max(60, (r ? Math.min(r.top + 24, innerHeight * 0.4) : 80))) + 'px';
          front(); clampEl(el);
        } else { el.style.left = el.style.top = el.style.width = el.style.height = el.style.maxHeight = el.style.zIndex = ''; }
        saveSt();
      };
      btns.addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return; e.stopPropagation();
        if (b.dataset.pa === 'min') { el.classList.toggle('pk-min'); s().min = el.classList.contains('pk-min'); saveSt(); }
        else pop(!el.classList.contains('pk-float'), el.getBoundingClientRect());
      });
      el.addEventListener('pointerdown', () => { if (el.classList.contains('pk-float')) front(); }, true);
      head.addEventListener('pointerdown', e => {
        if (!el.classList.contains('pk-float') || e.target.closest('button,a,input')) return;
        e.preventDefault();
        const r = el.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
        head.setPointerCapture?.(e.pointerId); el.classList.add('pk-drag');
        const mv = ev => { el.style.left = (ev.clientX - dx) + 'px'; el.style.top = (ev.clientY - dy) + 'px'; clampEl(el); };
        const up = () => { head.removeEventListener('pointermove', mv); head.removeEventListener('pointerup', up); el.classList.remove('pk-drag'); record(); };
        head.addEventListener('pointermove', mv); head.addEventListener('pointerup', up);
      });
      // remember the size set with the corner grip
      new ResizeObserver(() => { if (el.classList.contains('pk-float') && !el.classList.contains('pk-min') && el.isConnected) { const r = el.getBoundingClientRect(); s().w = Math.round(r.width); if (el.style.height || Math.abs(el.scrollHeight - el.clientHeight) > 1) s().h = Math.round(r.height); saveSt(); } }).observe(el);
      if (st[key]?.min) el.classList.add('pk-min');
      if (st[key]?.float) pop(true, null);
      panels.push(el);
    };
    makePanel(tb, 'term', tb.querySelector('.pk-head'));
    const nameOf = h => h.textContent.trim().toLowerCase().replace(/[^a-z]+/g, '-');
    view.querySelectorAll('.side > .card').forEach(c => { const h = c.querySelector(':scope > h3'); if (h) makePanel(c, nameOf(h), h); });
    const onRs = () => { if (!tb.isConnected) { removeEventListener('resize', onRs); return; } panels.forEach(p => p.classList.contains('pk-float') && clampEl(p)); };
    addEventListener('resize', onRs);
  }
  let lastScene = null, lastExplain = null;
  const played = new Set();

  // ---- 3D topology (falls back to the 2D diagram) ----
  let t3 = null, t3err = null;
  const host3d = view.querySelector('#topo3d'), bar3d = view.querySelector('#t3bar'), wrap = view.querySelector('#topowrap'), leg = view.querySelector('#t3leg');
  function drawBar() {
    const on = !!t3;
    bar3d.innerHTML = `<button class="btn small ${on ? 'primary' : ''}" id="t3-mode" title="Switch between the 3D room and the flat diagram">${on ? '🧊 3D' : '▦ 2D'}</button>`
      + (on ? `<button class="btn small" id="t3-home" title="Reset view">⟲</button><button class="btn small" id="t3-in" title="Zoom in">＋</button><button class="btn small" id="t3-out" title="Zoom out">－</button><button class="btn small" id="t3-big" title="Bigger view">${wrap.classList.contains('big') ? '⤡' : '⤢'}</button>` : '')
      + (t3err ? `<span class="muted t3-err">${esc(t3err)}</span>` : '');
    bar3d.querySelector('#t3-mode').onclick = () => { const want = !t3; setLabPref('view3d', want); if (want) mount3D(); else unmount3D(); };
    if (on) {
      bar3d.querySelector('#t3-home').onclick = () => t3.home();
      bar3d.querySelector('#t3-in').onclick = () => t3.zoom(0.85);
      bar3d.querySelector('#t3-out').onclick = () => t3.zoom(1.18);
      bar3d.querySelector('#t3-big').onclick = () => { wrap.classList.toggle('big'); drawBar(); setTimeout(() => t3?.home(), 260); };
    }
  }
  function unmount3D() { t3?.dispose(); t3 = null; host3d.hidden = true; leg.hidden = true; topo.hidden = false; wrap.classList.remove('is3d', 'big'); drawTopo(); drawBar(); }
  function mount3D() {
    if (t3 || !labPref('view3d') || !webglOK()) { drawBar(); return; }
    load3D().then(() => {
      if (!view.isConnected || t3) return;
      host3d.hidden = false; topo.hidden = true; leg.hidden = false; wrap.classList.add('is3d');
      try { t3 = new Topo3D(host3d, lab, net, { onSelect: name => select(name) }); t3.select(cur); t3err = null; }
      catch (e) { console.warn('3D', e); t3err = '3D view unavailable on this device'; unmount3D(); return; }
      drawBar();
    }).catch(e => { t3err = e.message; drawBar(); });
  }

  function drawTopo() {
    if (t3) { t3.update(); t3.select(cur); return; }
    const W = 1000, H = Math.max(...lab.devices.map(d => d.y)) + 80;
    const pos = Object.fromEntries(lab.devices.map(d => [d.name, d]));
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Lab topology">`;
    for (const [a, ai, b, bi] of net.links) {
      const p = pos[a], q = pos[b];
      const upA = net.up(a, ai), upB = net.up(b, bi);
      const cls = upA && upB ? 'up' : 'down';
      s += `<line x1="${p.x}" y1="${p.y}" x2="${q.x}" y2="${q.y}" class="${cls}"/>`;
      const lab1 = { x: p.x + (q.x - p.x) * 0.2, y: p.y + (q.y - p.y) * 0.2 }, lab2 = { x: p.x + (q.x - p.x) * 0.8, y: p.y + (q.y - p.y) * 0.8 };
      const short = n => shortIf(n).replace(/^(Fa|Gi|Se)/, m => m[0]);
      s += `<text class="lbl" x="${lab1.x + 4}" y="${lab1.y - 6}">${esc(short(ai))}</text><text class="lbl" x="${lab2.x + 4}" y="${lab2.y - 6}">${esc(short(bi))}</text>`;
    }
    for (const d of lab.devices) {
      const on = d.name === cur ? ' on' : '';
      let g = '';
      if (d.kind === 'router') g = `<circle cx="${d.x}" cy="${d.y}" r="24"/><path d="M${d.x - 12} ${d.y}h24M${d.x} ${d.y - 12}v24M${d.x + 8} ${d.y - 4}l4 4-4 4M${d.x - 8} ${d.y - 4}l-4 4 4 4" stroke="var(--accent2)" stroke-width="2" fill="none"/>`;
      else if (d.kind === 'switch') g = `<rect x="${d.x - 30}" y="${d.y - 16}" width="60" height="32" rx="5"/><path d="M${d.x - 16} ${d.y - 5}h32M${d.x + 10} ${d.y - 10}l6 5-6 5M${d.x + 16} ${d.y + 5}h-32M${d.x - 10} ${d.y}l-6 5 6 5" stroke="var(--accent2)" stroke-width="2" fill="none"/>`;
      else if (d.kind === 'server') g = `<rect x="${d.x - 16}" y="${d.y - 24}" width="32" height="48" rx="4"/><path d="M${d.x - 9} ${d.y - 12}h18M${d.x - 9} ${d.y - 4}h18M${d.x - 9} ${d.y + 4}h18" stroke="var(--accent2)" stroke-width="2"/>`;
      else g = `<rect x="${d.x - 22}" y="${d.y - 18}" width="44" height="30" rx="3"/><path d="M${d.x - 10} ${d.y + 18}h20M${d.x} ${d.y + 12}v6" stroke="var(--accent2)" stroke-width="2"/>`;
      s += `<g class="dev${on}" data-dev="${d.name}">${g}<text x="${d.x}" y="${d.y + 44}" text-anchor="middle">${esc(net.devs[d.name].hostname === d.name || d.kind === 'pc' || d.kind === 'server' ? d.name : net.devs[d.name].hostname)}</text></g>`;
    }
    topo.innerHTML = s + '</svg>';
    topo.querySelectorAll('.dev').forEach(g => g.onclick = () => select(g.dataset.dev));
  }

  function drawTabs() {
    tabs.innerHTML = lab.devices.map(d => `<button class="${d.name === cur ? 'on' : ''}" data-dev="${d.name}">${esc(d.name)}</button>`).join('');
    tabs.querySelectorAll('button').forEach(b => b.onclick = () => select(b.dataset.dev));
  }

  let histIdx = -1;
  function drawTerm(focus = true) {
    const s = sessions[cur];
    const masked = s.masked();
    term.innerHTML = `<span>${esc(buffers[cur])}</span><div class="in"><span id="pr">${esc(s.promptText())}</span><input id="cmd" type="${masked ? 'password' : 'text'}" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Command input"></div>`;
    const input = term.querySelector('#cmd');
    input.addEventListener('keydown', onKey);
    // '?' typed without a usable keydown (mobile keyboards, IME): treat as help
    input.addEventListener('input', () => {
      const s2 = sessions[cur];
      if (input.value.includes('?') && !s2.masked() && !(s2 instanceof PcSession && !s2.child)) {
        const k = input.value.indexOf('?');
        input.value = input.value.slice(0, k);
        onKey({ key: '?', target: input, preventDefault() {} });
      }
    });
    term.scrollTop = term.scrollHeight;
    if (focus) input.focus({ preventScroll: true });
  }
  const append = t => { buffers[cur] += t; if (buffers[cur].length > 60000) buffers[cur] = buffers[cur].slice(-50000); };

  function exec(line) {
    const s = sessions[cur];
    const shown = s.masked() ? '' : line;
    append(s.promptText() + shown + '\n');
    const target = s.child || s;
    const tdev = target.dname || cur;
    const lens = Object.fromEntries(Object.entries(net.cmdLog || {}).map(([k, v]) => [k, v.length]));
    const arpBefore = new Set(net.arpSeen || []);
    const wasMasked = s.masked();
    target.lastTest = null; target.lastDhcp = null;
    const out = s.run(line);
    if (out) append(out.replace(/^\n/, '') + (out.endsWith('\n') ? '' : '\n'));
    histIdx = -1;
    // the command just logged (canonical words), on whichever device ran it
    let logged = null;
    for (const [k, v] of Object.entries(net.cmdLog || {})) if (v.length > (lens[k] || 0)) logged = v[v.length - 1];
    if (logged && !wasMasked) {
      const e = explainCommand(logged, { lab, dev: net.devs[tdev], out });
      lastExplain = e ? { ...e, cmd: line.trim() } : { cmd: line.trim(), t: 'No notes for this one', what: 'This command ran, but the app has no explanation written for it yet.', why: 'Use ? after a command to see its options, or check the Learn notes.' };
      const hit = sceneFor(tdev, logged, out, target, arpBefore);
      if (hit) showScene(hit);
    }
    drawExplain();
    after();
  }

  // ---- explanations + animations ----
  function drawExplain() {
    const on = labPref('explain'), an = labPref('anim');
    const e = lastExplain;
    explainBox.classList.remove('flash'); void explainBox.offsetWidth; if (e) explainBox.classList.add('flash');
    explainBox.innerHTML = `<div class="row"><strong>💡 What you just did</strong><span class="spacer"></span>
      <button class="btn small ${on ? 'primary' : ''}" id="ex-on" aria-pressed="${on}">Explain: ${on ? 'On' : 'Off'}</button>
      <button class="btn small ${an ? 'primary' : ''}" id="an-on" aria-pressed="${an}">Animations: ${an ? 'On' : 'Off'}</button></div>
      ${!on ? '<p class="muted" style="margin:6px 0 0">Explanations are off.</p>'
        : e ? `<p class="ex-t"><code>${esc(e.cmd)}</code> · <b>${esc(e.t)}</b></p><p><b>What it does:</b> ${esc(e.what)}</p><p><b>Why:</b> ${esc(e.why)}</p>`
        : '<p class="muted" style="margin:6px 0 0">Run a command and what it does, and why, appears here. Key commands also open a short animated explanation with a quick check at the end.</p>'}
      ${lastScene ? `<button class="btn small" id="ex-watch">🎬 Watch again: ${esc(lastScene.title)}</button>` : ''}`;
    explainBox.querySelector('#ex-on').onclick = () => { setLabPref('explain', !labPref('explain')); drawExplain(); };
    explainBox.querySelector('#an-on').onclick = () => { setLabPref('anim', !labPref('anim')); drawExplain(); };
    const w = explainBox.querySelector('#ex-watch'); if (w) w.onclick = () => playScene(lab, net, lastScene);
  }
  // auto-play each scene once per lab (by key); the Watch button replays the latest one
  function showScene({ scene, key }) {
    lastScene = scene;
    const global = key.startsWith('g:');
    if (!labPref('anim') || played.has(key) || (global && conceptSeen(key))) return;
    played.add(key); if (global) markConceptSeen(key);
    setTimeout(() => playScene(lab, net, scene), 350);
  }
  const sceneFor = (dev, logged, out, target, arpBefore) => sceneForCommand({ lab, net, dev, logged, out, target, arpBefore });
  function after() {
    // other devices may have messages queued
    for (const [name, ss] of Object.entries(sessions)) if (name !== cur) { const m = ss.takeMessages(); if (m) buffers[name] += m; }
    drawTerm(); drawTopo(); drawTabs(); evalChecks();
  }
  function onKey(e) {
    const s = sessions[cur], input = e.target;
    if (e.key === 'Enter') { e.preventDefault(); exec(input.value); return; }
    if (e.key === 'Tab') { e.preventDefault(); const c = s.completeLine(input.value); if (c != null) input.value = c; return; }
    if (e.key === '?' && !s.masked() && !(s instanceof PcSession && !s.child)) {
      e.preventDefault();
      append(s.promptText() + input.value + '?\n' + s.helpText(input.value) + '\n');
      const keep = input.value; drawTerm(); term.querySelector('#cmd').value = keep; return;
    }
    if ((e.key === 'z' || e.key === 'Z') && e.ctrlKey) { e.preventDefault(); append(s.promptText() + input.value + '^Z\n'); const o = s.ctrlZ(); if (o) append(o + '\n'); after(); return; }
    if ((e.key === 'c' || e.key === 'C') && e.ctrlKey && !window.getSelection().toString()) { e.preventDefault(); append(s.promptText() + input.value + '^C\n'); if (s.pending) s.pending = null; drawTerm(); return; }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const hist = (s.child || s).history || [];
      if (!hist.length) return;
      if (e.key === 'ArrowUp') histIdx = histIdx < 0 ? hist.length - 1 : Math.max(0, histIdx - 1);
      else histIdx = histIdx < 0 ? -1 : histIdx + 1 >= hist.length ? -1 : histIdx + 1;
      input.value = histIdx < 0 ? '' : hist[histIdx];
    }
  }
  term.addEventListener('click', () => { if (!window.getSelection().toString()) term.querySelector('#cmd')?.focus(); });
  view.querySelector('#keys').addEventListener('click', e => {
    const k = e.target.dataset.k; if (!k) return;
    const input = term.querySelector('#cmd');
    const ev = new KeyboardEvent('keydown', { key: k, ctrlKey: k === 'z', bubbles: true });
    onKey({ key: k, ctrlKey: k === 'z', target: input, preventDefault() {} });
    void ev;
  });

  function select(name) { cur = name; histIdx = -1; drawTabs(); drawTopo(); drawTerm(); }

  function evalChecks() {
    const h = helpers(net);
    const res = lab.checks.map(c => { try { return !!c.fn(h); } catch (err) { console.warn(err); return false; } });
    objs.innerHTML = lab.checks.map((c, k) => `<li class="${res[k] ? 'ok' : 'no'}"><span class="ck">${res[k] ? '✓' : '○'}</span><span>${esc(c.text)}${!res[k] && c.hint ? `<br><button class="btn small" data-hint="${k}" style="margin-top:4px">Hint</button><div class="hint" id="h${k}" hidden>${esc(c.hint)}</div>` : ''}</span></li>`).join('');
    objs.querySelectorAll('[data-hint]').forEach(b => b.onclick = () => { view.querySelector('#h' + b.dataset.hint).hidden = false; b.remove(); });
    const all = res.every(Boolean);
    const box = view.querySelector('#donebox');
    if (all && !done) { done = true; recordLab(lab.id, lab.domain, !revealed); }
    box.innerHTML = all ? `<p style="margin:10px 0 0;color:var(--good);font-weight:600">✓ Lab complete${revealed ? ' (solution was shown, so it is not counted)' : ''}!</p>` : `<p class="muted" style="margin:10px 0 0">${res.filter(Boolean).length}/${res.length} objectives met</p>`;
  }

  view.querySelectorAll('[data-act]').forEach(b => b.onclick = () => {
    const a = lab.actions[+b.dataset.act];
    const msg = a.fn(net) || a.label;
    net.touch(); net.portSecurity();
    append(`\n*** ${msg} ***\n`);
    for (const [name, ss] of Object.entries(sessions)) {
      const m = ss.takeMessages(); if (!m) continue;
      buffers[name] += m;
      const v = /PSECURE_VIOLATION.*?on port (\S+?)\.?(\s|$)/.exec(m);
      if (v) { const sc = portSecConcept(net, net.devs[name], v[1]); if (sc) showScene({ scene: sc, key: 'psviol|' + name + v[1] }); }
    }
    drawExplain();
    after();
  });
  view.querySelectorAll('[data-qa]').forEach(b => b.onclick = () => { view.querySelector('#qa' + b.dataset.qa).hidden = false; b.remove(); });
  view.querySelector('#sol').onclick = () => {
    if (!revealed && !confirm('Show the full solution? Try the hints first. A lab completed after seeing the solution is not counted as done.')) return;
    revealed = true;
    view.querySelector('#solbox').innerHTML = Object.entries(lab.solution || {}).map(([d, t]) => `<h3>${esc(d)}</h3><pre class="term" style="height:auto;border-radius:8px">${esc(t)}</pre>`).join('') + (lab.solutionNote ? `<div class="hint">${md(lab.solutionNote)}</div>` : '');
  };
  view.querySelector('#reset').onclick = () => { if (confirm('Reset every device in this lab to its starting configuration?')) { init(); done = false; if (t3) { t3.dispose(); t3 = null; mount3D(); } drawTabs(); drawTopo(); drawTerm(); evalChecks(); } };

  if (labRecord(lab.id)?.done) done = true;
  drawTabs(); drawTopo(); drawTerm(false); evalChecks(); drawExplain(); drawBar(); mount3D();
  return () => { t3?.dispose(); t3 = null; document.querySelector('.anim-overlay #an-x')?.click(); };
}
