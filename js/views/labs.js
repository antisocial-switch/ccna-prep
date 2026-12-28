import { LABS, labById, TRACKS, ENCOR_GUIDES, guideById } from '../labs/index.js';
import { buildLab, helpers, applySolution, n2ip } from '../labs/kit.js';
import { Session } from '../sim/cli.js';
import { PcSession } from '../sim/pc.js';
import { labRecord, recordLab, domainName, labPref, setLabPref, conceptSeen, markConceptSeen } from '../store.js';
import { explainCommand } from '../labs/explain.js';
import { askUser } from '../ui/ask.js';
import { playScene } from '../labs/anim.js';
import { portSecConcept } from '../labs/concepts.js';
import { sceneForCommand } from '../labs/scenes.js';
import { Topo3D, load3D, webglOK } from '../labs/topo3d.js';
import { ic, topoSvg, fitText, clock, Run, runRecord, noteRun, introDue, launchTitle, missionComplete, objectiveDevices } from '../labs/hud.js';
import { play, soundOn, setSound } from '../labs/sfx.js';
import { pageHead } from '../ui/lab.js';
import { esc, md } from '../util.js';

const KIND_LABEL = { config: 'Configure', troubleshoot: 'Repair' };
const isDone = x => !!labRecord(x.id)?.done;

// every mission of a track, grouped by topic (sector) and numbered in the order shown
function missionsOf(track) {
  const pool = LABS.filter(l => (l.track || 'ccna') === track), guides = track === 'encor' ? ENCOR_GUIDES : [];
  const items = [...pool.map(x => ({ x })), ...guides.map(x => ({ x, guide: true }))];
  const sectors = [...new Set(items.map(m => m.x.topic))].map(name => ({ name, list: items.filter(m => m.x.topic === name) }));
  let n = 0; for (const s of sectors) for (const m of s.list) m.n = ++n;
  return { pool, guides, sectors, all: sectors.flatMap(s => s.list) };
}
// the lab to suggest: the first one not done after `from` (wrapping round), or simply the following one
function nextLab(track, from) {
  const labs = missionsOf(track).all.filter(m => !m.guide), k = labs.findIndex(m => m.x.id === from);
  const order = [...labs.slice(k + 1), ...labs.slice(0, Math.max(0, k))];
  return order.find(m => !isDone(m.x)) || (from ? order[0] : null) || null;
}

// pairs of devices whose traffic really gets through right now (for the preview and the end screen)
function livePairs(lab, net) {
  const h = helpers(net), out = [], adj = {};
  for (const [a, ai, b, bi] of net.links) if (net.up(a, ai) && net.up(b, bi)) { (adj[a] ||= []).push(b); (adj[b] ||= []).push(a); }
  const path = (a, b) => { const prev = { [a]: null }, q = [a]; while (q.length) { const u = q.shift(); if (u === b) break; for (const v of adj[u] || []) if (!(v in prev) && (v === b || !ends.includes(v))) { prev[v] = u; q.push(v); } } if (!(b in prev)) return null; const p = []; for (let c = b; c != null; c = prev[c]) p.unshift(c); return p; };
  const ip = n => { const i = Object.values(net.devs[n].ifaces).find(x => x.ip != null); return i ? n2ip(i.ip) : null; };
  const ends = lab.devices.filter(d => d.kind === 'pc' || d.kind === 'server').map(d => d.name);
  for (const a of ends) for (const b of ends) {
    if (a === b || out.length > 11 || !ip(b)) continue;
    const p = path(a, b); try { if (p && h.ping(a, ip(b))) out.push({ path: p, cls: '', back: 'reply' }); } catch { /* no path */ }
  }
  for (const d of lab.devices) for (const nb of net.c.ospf?.[d.name]?.nbrs || []) if (adj[d.name]?.includes(nb.dev)) out.push({ path: [d.name, nb.dev], cls: 'ospf' });
  return out;
}

export function renderLabs(view) {
  // course switch: CCNA | CCNP ENCOR (remembered)
  let track = (() => { try { return localStorage.getItem('labTrack') || 'ccna'; } catch { return 'ccna'; } })();
  if (!TRACKS.some(t => t.id === track)) track = 'ccna';
  let filter = 'All', t3 = null, token = 0;
  const dropView = () => { token++; t3?.dispose(); t3 = null; };
  // the next mission's network, already solved, turning slowly with traffic on it
  const liveView = (el, lab) => {
    const net = buildLab(lab); applySolution(net, lab);
    el.innerHTML = topoSvg(lab, net, { tags: false }); fitText(el);
    if (!webglOK() || !labPref('view3d') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const my = token;
    load3D().then(() => { if (my !== token || !el.isConnected) return; const box = document.createElement('div'); box.className = 'nm-3d'; el.appendChild(box); try { t3 = new Topo3D(box, lab, net, { demo: true, namesOnly: true, portTags: false, pairs: livePairs(lab, net) }); el.classList.add('live'); } catch (e) { console.warn('3D', e); box.remove(); } }).catch(() => {});
  };
  const row = m => {
    const { x, n, guide } = m, r = runRecord(x.id), done = isDone(x), started = !done && r.started;
    const state = done ? `${ic('check')}<span>Done${r.best ? `<small>Best ${clock(r.best)}</small>` : ''}</span>` : started ? `${ic('half')}<span>In progress<small>${r.top || 0} of ${x.checks.length} reached</small></span>` : `${ic('open')}<span>Not started</span>`;
    return `<li><a class="ms-row ${done ? 'done' : started ? 'started' : ''}" href="#/${guide ? 'guide' : 'lab'}/${x.id}"><span class="ms-n">${String(n).padStart(2, '0')}</span>
      <span class="ms-b"><b>${esc(x.title)}</b><span>${esc(x.summary)}</span></span>
      <span class="ms-k${x.kind === 'troubleshoot' ? ' fix' : ''}">${guide ? 'Walkthrough' : KIND_LABEL[x.kind]}${x.source ? `<small>${esc(x.source)}</small>` : ''}</span><span class="ms-s">${state}</span></a></li>`;
  };
  const M = () => missionsOf(track);
  const drawList = () => {
    const { sectors, all, guides } = M();
    const special = track === 'ccna' ? 'Troubleshooting' : 'Walkthroughs';
    const pick = m => filter === 'All' || m.x.topic === filter || (filter === 'Troubleshooting' && m.x.kind === 'troubleshoot') || (filter === 'Walkthroughs' && m.guide);
    const nav = [['All', 'All sectors', all], ...sectors.map(s => [s.name, s.name, s.list]), [special, track === 'ccna' ? 'Repair missions' : 'Walkthroughs', track === 'ccna' ? all.filter(m => m.x.kind === 'troubleshoot') : all.filter(m => m.guide)]];
    view.querySelector('#sectors').innerHTML = nav.map(([id, name, list]) => { const d = list.filter(m => isDone(m.x)).length; return `<button data-t="${esc(id)}" class="${id === filter ? 'on' : ''}" aria-pressed="${id === filter}"><span>${esc(name)}</span><em>${d}/${list.length}</em><i style="--p:${list.length ? d / list.length : 0}"></i></button>`; }).join('');
    view.querySelector('#missions').innerHTML = sectors.map(s => ({ s, list: s.list.filter(pick) })).filter(g => g.list.length).map(({ s, list }) => `<section class="ms-sec"><header><h2>${esc(s.name)}</h2><span>${s.list.filter(m => isDone(m.x)).length} of ${s.list.length} complete</span></header><ol>${list.map(row).join('')}</ol></section>`).join('');
    view.querySelectorAll('#sectors button').forEach(b => b.onclick = () => { filter = b.dataset.t; play('select'); drawList(); view.querySelector(`#sectors [data-t="${CSS.escape(filter)}"]`)?.focus({ preventScroll: true }); });
  };
  const draw = () => {
    dropView();
    const { pool, guides } = M(), T = TRACKS.find(t => t.id === track);
    const done = pool.filter(isDone).length, gdone = guides.filter(isDone).length;
    const nx = nextLab(track, null), lab = nx?.x;
    view.innerHTML = pageHead({
      title: 'Labs', art: 'labs.webp', ghost: 'LABS',
      sub: track === 'encor'
        ? `${esc(T.full)}: ${pool.length} graded missions built from your NetAcad ENCOR lab files, plus ${guides.length} walkthroughs for the labs that need real servers, crypto or code.`
        : 'Each lab is a mission on a simulated IOS command line, graded live from the network\'s actual state. Open them in any order.',
      extra: `<div class="lb-head"><div class="tabs track-tabs" role="tablist" aria-label="Course">${TRACKS.map(t => `<button role="tab" class="${t.id === track ? 'on' : ''}" data-track="${t.id}" aria-selected="${t.id === track}">${esc(t.name)}</button>`).join('')}</div><p>${done} of ${pool.length} labs complete${guides.length ? `, ${gdone} of ${guides.length} walkthroughs` : ''}</p></div>`,
    }) + (lab ? `<section class="nm"><div class="nm-t"><p class="nm-k">${runRecord(lab.id).started ? 'Continue mission' : 'Next mission'}</p><span class="nm-n">${String(nx.n).padStart(2, '0')}</span><h2>${esc(lab.title)}</h2><p>${esc(lab.summary)}</p>
        <p class="nm-m">${KIND_LABEL[lab.kind]}, ${esc(lab.topic)}. ${lab.checks.length} objectives, ${lab.devices.length} devices.</p><a class="btn primary" href="#/lab/${lab.id}">Launch ${ic('next')}</a></div><div class="nm-v" id="nmv"></div></section>`
      : `<section class="nm all"><div class="nm-t"><h2>All ${pool.length} missions complete</h2><p>Replay any lab below to beat your best time.</p></div></section>`)
      + '<div class="ms"><nav class="ms-nav" id="sectors" aria-label="Sectors"></nav><div id="missions"></div></div>';
    drawList();
    view.querySelectorAll('.track-tabs button').forEach(b => b.onclick = () => { track = b.dataset.track; try { localStorage.setItem('labTrack', track); } catch {} filter = 'All'; play('select'); draw(); });
    if (lab) liveView(view.querySelector('#nmv'), lab);
  };
  draw();
  return dropView;
}

// ENCOR walkthrough page: explanation, steps, command reference and a short quiz (not a graded CLI lab)
export function renderGuide(view, id) {
  const g = guideById(id);
  if (!g) { view.innerHTML = '<p>Walkthrough not found. <a href="#/labs">Back to labs</a></p>'; return; }
  const answers = {};
  const ref = rows => `<dl class="gd-ref">${rows.map(([c, w]) => `<div><dt><code>${esc(c.trim())}</code></dt><dd>${esc(w)}</dd></div>`).join('')}</dl>`;
  view.innerHTML = `<div class="gd">
    <header class="gd-head"><a class="lab-back" href="#/labs" aria-label="All labs" title="All labs">${ic('back')}</a><h1>${esc(g.title)}</h1><p>Walkthrough. ${esc(g.topic)}, ${esc(g.blueprint)}. Based on ${esc(g.source)}.</p></header>
    <article class="gd-main"><h2>The idea</h2>${md(g.intro)}
      <h2>Step by step</h2><div class="gd-steps">${md(g.steps)}</div>
      <p class="gd-note">This lab needs things the simulator can't fake honestly (real crypto, servers, telemetry or code), so do it on the lab equipment or the CCNP VM and use this page as your guide.</p></article>
    <aside class="gd-side"><h2>Commands</h2>${ref(g.commands)}<h2>Verify with</h2>${ref(g.verify)}</aside>
    <section class="gd-quiz"><h2>Check yourself</h2>
      <div id="gq">${g.quiz.map((x, k) => `<div class="gq" data-q="${k}"><p><b>${k + 1}</b>${esc(x.q)}</p><div>${x.o.map((o, j) => `<button class="gopt" data-j="${j}">${esc(o)}</button>`).join('')}</div><p class="gx" role="status" hidden></p></div>`).join('')}</div>
      <div id="gdone"></div>
      ${g.labs?.length ? `<h2>Related CLI labs</h2><ul class="gd-rel">${g.labs.map(labById).filter(Boolean).map(l => `<li><a href="#/lab/${l.id}"><span>${esc(l.title)}</span>${ic('next')}</a></li>`).join('')}</ul>` : ''}</section></div>`;
  view.querySelectorAll('#gq [data-q]').forEach(card => {
    const k = +card.dataset.q, x = g.quiz[k];
    card.querySelectorAll('.gopt').forEach(b => b.onclick = () => {
      if (answers[k] !== undefined) return;
      const j = +b.dataset.j; answers[k] = j === x.a;
      card.querySelectorAll('.gopt').forEach((bb, jj) => { bb.disabled = true; if (jj === x.a) bb.classList.add('good'); else if (jj === j) bb.classList.add('bad'); });
      const ex = card.querySelector('.gx'); ex.hidden = false; ex.classList.toggle('ok', answers[k]); ex.innerHTML = `<b>${answers[k] ? 'Correct.' : 'Not quite.'}</b> ${esc(x.x || `Answer: ${x.o[x.a]}`)}`;
      if (Object.keys(answers).length === g.quiz.length) {
        const right = Object.values(answers).filter(Boolean).length;
        recordLab(g.id, 'encor', right === g.quiz.length);
        view.querySelector('#gdone').innerHTML = `<p class="gd-res"><b>${right}/${g.quiz.length} correct.</b> ${right === g.quiz.length ? 'Marked as done on the Labs page.' : 'Get every question right to mark this walkthrough done (reload to try again).'}</p>`;
      }
    });
  });
}

// console text with a little structure: prompts and typed commands stand out, errors and log messages are toned
function termHtml(text) {
  return text.split('\n').map(l => {
    const m = /^([A-Za-z][\w.-]*(?:\([\w-]+\))?[>#]|C:\\>)(.*)$/.exec(l);
    if (m) return `<span class="p">${esc(m[1])}</span><span class="c">${esc(m[2])}</span>`;
    if (/^\s*% ?[A-Z][a-z]/.test(l)) return `<span class="err">${esc(l)}</span>`;
    if (/^\s*(%[A-Z]|\*\*\* )/.test(l)) return `<span class="sys">${esc(l)}</span>`;
    return esc(l);
  }).join('\n');
}

export function renderLab(view, id) {
  const lab = labById(id);
  if (!lab) { view.innerHTML = '<p>Lab not found. <a href="#/labs">Back to labs</a></p>'; return; }
  let net, sessions, buffers, cur, done = false, revealed = false;
  const run = new Run(), offs = new AbortController(), on = (t, e, f) => t.addEventListener(e, f, { signal: offs.signal });
  let shown = false, closeEnd = null, last = null, lastKey = 0;
  const hintsOpen = new Set();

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

  view.innerHTML = `<div class="lab">
    <header class="lab-head"><a class="lab-back" href="#/labs" aria-label="All labs" title="All labs">${ic('back')}</a>
      <div class="lab-t"><h1>${esc(lab.title)}</h1><p>${KIND_LABEL[lab.kind]}, ${esc(lab.topic)}. ${esc(lab.blueprint || domainName(lab.domain))}${lab.source ? `. ${esc(lab.source)}` : ''}</p></div>
      <button class="btn small" id="snd" type="button"></button></header>
    <div class="hud" id="hud"><div class="hud-seg" id="hudseg" role="group" aria-label="Objectives"></div><b class="hud-n" id="hudn"></b>
      <dl><div title="Time on this lab, counted while it is on screen"><dt>${ic('clock')}<span>Time</span></dt><dd id="hudt">0:00</dd></div><div title="Commands run"><dt>${ic('cmd')}<span>Commands</span></dt><dd id="hudc">0</dd></div><div title="Hints used"><dt>${ic('hint')}<span>Hints</span></dt><dd id="hudh">0</dd></div></dl>
      <div class="hud-toast" id="toast" role="status" aria-live="polite"></div></div>
    <div class="lab-wrap">
      <div class="lab-main">
        <div class="topo-wrap${lab.devices.length > 6 ? ' many' : ''}" id="topowrap">
          <div class="topo" id="topo"></div>
          <div class="t3-host" id="topo3d" hidden></div>
          <i class="hud-br" aria-hidden="true"></i>
          <div class="t3-bar" id="t3bar"></div>
          <div class="t3-legend" id="t3leg"><span><i class="led up"></i>up</span><span><i class="led err"></i>err-disabled</span><span><i class="led off"></i>down</span><span><i class="cb eth"></i>Ethernet</span><span><i class="cb trunk"></i>Trunk</span><span><i class="cb serial"></i>Serial</span><span class="t3-tipz">Double-click a device to fly to it. Ctrl + scroll zooms where you point.</span></div>
        </div>
        <div class="row-split" id="rowsplit" role="separator" aria-orientation="horizontal" title="Drag to share the height between the network and the terminal. Double-click to reset"></div>
        <div class="dev-tabs" id="tabs"></div>
        <div class="term" id="term"></div>
        <div class="keys" id="keys"><button data-k="Tab">Tab</button><button data-k="?" aria-label="Help">?</button><button data-k="ArrowUp" aria-label="Previous command">${ic('up')}</button><button data-k="ArrowDown" aria-label="Next command">${ic('down')}</button><button data-k="z">Ctrl+Z</button></div>
        <div class="explain card" id="explain"></div>
      </div>
      <div class="side">
        <div class="side-bar" id="sidebar"><b>Lab panel</b><span class="sb-btns"><button data-sm="pin" title="Pin beside the terminal: stays in view while you scroll. Drag its left edge to resize">${ic('pin')}Pin</button><button data-sm="float" title="Float as a window: drag its title bar to move it, drag the bottom-right corner to resize">${ic('float')}Float</button><button data-sm="scroll" title="Scroll with the page">${ic('scroll')}Scroll</button><button data-sm="mini" class="sb-mini" title="Minimise or restore" aria-label="Minimise or restore">${ic('fold')}</button></span></div>
        <div class="card"><h3>Objectives</h3><ul class="objs" id="objs"></ul><div id="donebox"></div></div>
        <div class="card task"><h3>Tasks</h3>${md(lab.tasks)}</div>
        ${lab.actions?.length ? `<div class="card"><h3>Physical actions</h3><p class="muted">Things you would do with cables or devices in Packet Tracer.</p><div class="row">${lab.actions.map((a, k) => `<button class="btn small" data-act="${k}">${esc(a.label)}</button>`).join('')}</div></div>` : ''}
        ${lab.addressing?.length ? `<div class="card"><h3>Addressing table</h3><div class="addr-wrap"><table class="addr"><thead><tr><th>Device</th><th>Interface</th><th>IP address</th><th>Mask</th><th>Gateway</th></tr></thead><tbody>${lab.addressing.map(r => `<tr>${r.map((c, k) => `<td data-l="${['Device', 'Interface', 'IP address', 'Mask', 'Gateway'][k] || ''}">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>` : ''}
        ${lab.questions?.length ? `<div class="card task"><h3>Questions</h3>${lab.questions.map((q, k) => `<div class="qa"><p><b>${k + 1}</b>${esc(q.q)}</p><button class="btn small" data-qa="${k}">Show answer</button><p class="qa-a" id="qa${k}" hidden>${esc(q.a)}</p></div>`).join('')}</div>` : ''}
        <div class="card"><h3>Help</h3><p class="muted"><code>?</code> lists options, Tab completes, the up and down arrows recall commands, Ctrl+Z leaves config mode. Click a device to open its console.</p><div class="row"><button class="btn small" id="sol">Show solution</button><button class="btn small" id="reset">Reset lab</button></div><div id="solbox"></div></div>
      </div>
    </div>
    <div class="pk-layer" id="pklayer"></div></div>`;

  const root = view.querySelector('.lab');
  const term = view.querySelector('#term');
  const topo = view.querySelector('#topo');
  const tabs = view.querySelector('#tabs');
  const objs = view.querySelector('#objs');
  const explainBox = view.querySelector('#explain');
  const keysBar = view.querySelector('#keys');
  const main = view.querySelector('.lab-main'), layer = view.querySelector('#pklayer'), labWrap = view.querySelector('.lab-wrap');
  const wide = window.matchMedia('(min-width: 1001px)');
  const placeExplain = () => { if (wide.matches) view.querySelector('#sidebar').after(explainBox); else (main.querySelector('.term-block') || main.lastElementChild).after(explainBox); };
  on(wide, 'change', placeExplain);
  const jget = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const jset = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  // the workspace fills the screen under the header: measure where it starts so nothing is cut off at the bottom
  const measure = () => root.style.setProperty('--lab-top', Math.round(labWrap.getBoundingClientRect().top + window.scrollY) + 'px');
  const mo = new ResizeObserver(measure); mo.observe(view.querySelector('.lab-head')); mo.observe(view.querySelector('#hud'));
  on(window, 'resize', measure); measure();

  // sound toggle (off unless the student turned it on)
  const snd = view.querySelector('#snd');
  const drawSnd = () => { const o = soundOn(); snd.innerHTML = `${ic(o ? 'sound' : 'mute')}<span>Sound ${o ? 'on' : 'off'}</span>`; snd.setAttribute('aria-pressed', o); };
  snd.onclick = () => { setSound(!soundOn()); drawSnd(); }; drawSnd();

  // drag the bar between the network and the terminal
  {
    const sp = view.querySelector('#rowsplit');
    const setH = h => { if (h) main.style.setProperty('--topo-h', Math.round(Math.max(120, Math.min(h, main.clientHeight - 230))) + 'px'); else main.style.removeProperty('--topo-h'); };
    setH(jget('labTopoH', 0));
    sp.addEventListener('pointerdown', e => {
      e.preventDefault(); sp.setPointerCapture?.(e.pointerId); sp.classList.add('drag');
      const top = main.getBoundingClientRect().top;
      const mv = ev => setH(ev.clientY - top - 5);
      const up = () => { sp.removeEventListener('pointermove', mv); sp.removeEventListener('pointerup', up); sp.removeEventListener('pointercancel', up); sp.classList.remove('drag'); jset('labTopoH', parseInt(main.style.getPropertyValue('--topo-h')) || 0); };
      sp.addEventListener('pointermove', mv); sp.addEventListener('pointerup', up); sp.addEventListener('pointercancel', up);
    });
    sp.addEventListener('dblclick', () => { setH(0); jset('labTopoH', 0); });
  }
  // the lab panel (objectives, tasks…) can scroll with the page, stay pinned beside the terminal, or float as a window
  {
    const side = view.querySelector('.side'), wrap = labWrap, bar = view.querySelector('#sidebar');
    const load = jget, keep = jset;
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
      bar.querySelectorAll('[data-sm]').forEach(b => b.classList.toggle('on', b.dataset.sm === mode)); bar.querySelectorAll('[data-sm]:not(.sb-mini)').forEach(b => b.setAttribute('aria-pressed', b.dataset.sm === mode));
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
    on(window, 'resize', clamp);
    // Pin mode: drag the panel's left edge to make it wider or narrower (double-click the edge to reset)
    const split = document.createElement('div'); split.className = 'side-split'; split.title = 'Drag to resize the panel. Double-click to reset'; wrap.appendChild(split);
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
    const st = jget('labPanels', {}), saveSt = () => jset('labPanels', st);
    let z = 80;
    const tb = document.createElement('div'); tb.className = 'term-block';
    tb.innerHTML = '<div class="pk-head"><b>Terminal</b><span class="tstat" id="tstat"></span></div>';
    tabs.before(tb); tb.append(tabs, term, keysBar); // the head sits at the end of the tab strip when docked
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
      btns.innerHTML = `<button data-pa="min" title="Fold up or open">${ic('fold')}</button><button data-pa="pop">${ic('pop')}</button>`;
      const title = head.textContent.trim().replace(/\s+/g, ' ') || 'Section', popB = btns.querySelector('[data-pa="pop"]'), minB = btns.querySelector('[data-pa="min"]');
      minB.setAttribute('aria-label', 'Fold up or open: ' + title); minB.setAttribute('aria-expanded', !st[key]?.min);
      const setPop = on => { popB.innerHTML = ic(on ? 'dock' : 'pop'); popB.title = on ? 'Dock back into the page' : 'Pop out as a window you can move and resize'; popB.setAttribute('aria-label', `${on ? 'Dock' : 'Pop out'}: ${title}`); };
      setPop(false); head.appendChild(btns);
      // a popped-out section moves to a layer above the page, and back to its own place when docked
      const spot = document.createComment(key);
      const move = on => { const y = term.scrollTop, act = el.contains(document.activeElement) ? document.activeElement : null; if (on && el.parentNode !== layer) { el.before(spot); layer.appendChild(el); } else if (!on && spot.parentNode) { spot.replaceWith(el); } term.scrollTop = y; act?.focus?.({ preventScroll: true }); };
      const s = () => (st[key] = st[key] || {});
      const record = () => { if (!el.classList.contains('pk-float')) return; const r = el.getBoundingClientRect(); Object.assign(s(), { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: el.classList.contains('pk-min') ? s().h || 0 : (el.style.height ? Math.round(r.height) : 0) }); saveSt(); };
      const front = () => { el.style.zIndex = ++z; };
      const pop = (on, fromRect) => {
        el.classList.toggle('pk-float', on); s().float = on;
        setPop(on); move(on);
        if (on) {
          const p = st[key], r = fromRect;
          const w = Math.min(p.w || (key === 'term' ? Math.min(760, r?.width || 640) : Math.max(320, Math.min(440, r?.width || 380))), innerWidth - 12);
          el.style.width = w + 'px';
          el.style.height = p.h ? Math.min(p.h, innerHeight - 12) + 'px' : (key === 'term' ? Math.min(480, innerHeight - 40) + 'px' : '');
          el.style.left = (p.x ?? Math.max(8, (r ? r.left + 24 : innerWidth - w - 24))) + 'px';
          el.style.top = (p.y ?? Math.max(60, (r ? Math.min(r.top + 24, innerHeight * 0.4) : 80))) + 'px';
          // a new window never lands exactly on another one's title bar
          if (p.x == null) for (let i = 0; i < 6; i++) {
            const a = el.getBoundingClientRect(), hit = panels.find(o => o !== el && o.classList.contains('pk-float') && Math.abs(o.offsetTop - a.top) < 40 && Math.abs(o.offsetLeft - a.left) < 200);
            if (!hit) break;
            el.style.top = hit.offsetTop + 52 + 'px'; el.style.left = Math.max(8, hit.offsetLeft - 36) + 'px';
          }
          front(); clampEl(el); if (r) record(); // opens in the same place next time
        } else { el.style.left = el.style.top = el.style.width = el.style.height = el.style.maxHeight = el.style.zIndex = ''; }
        saveSt();
      };
      btns.addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return; e.stopPropagation();
        if (b.dataset.pa === 'min') { el.classList.toggle('pk-min'); s().min = el.classList.contains('pk-min'); minB.setAttribute('aria-expanded', !s().min); saveSt(); }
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
    placeExplain();
    makePanel(tb, 'term', tb.querySelector('.pk-head'));
    const nameOf = h => h.textContent.trim().toLowerCase().replace(/[^a-z]+/g, '-');
    view.querySelectorAll('.side > .card').forEach(c => { const h = c.querySelector(':scope > h3'); if (h) makePanel(c, nameOf(h), h); });
    on(window, 'resize', () => panels.forEach(p => p.classList.contains('pk-float') && clampEl(p)));
  }
  let lastScene = null, lastExplain = null;
  const played = new Set();

  // ---- 3D topology (falls back to the 2D diagram) ----
  let t3 = null, t3err = null;
  const host3d = view.querySelector('#topo3d'), bar3d = view.querySelector('#t3bar'), wrap = view.querySelector('#topowrap');
  function drawBar() {
    const is3d = !!t3, big = wrap.classList.contains('big');
    bar3d.innerHTML = `<button class="t3-seg" id="t3-mode" aria-label="${is3d ? 'Showing the 3D view. Switch to the flat diagram' : 'Showing the flat diagram. Switch to the 3D view'}" title="Switch between the 3D view and the flat diagram"><span class="${is3d ? 'on' : ''}">3D</span><span class="${is3d ? '' : 'on'}">2D</span></button>`
      + (is3d ? `<button class="t3-b" id="t3-home" title="Reset view" aria-label="Reset view">${ic('home')}</button><button class="t3-b" id="t3-in" title="Zoom in" aria-label="Zoom in">${ic('plus')}</button><button class="t3-b" id="t3-out" title="Zoom out" aria-label="Zoom out">${ic('minus')}</button><button class="t3-b" id="t3-big" title="${big ? 'Smaller view' : 'Bigger view'}" aria-label="${big ? 'Smaller view' : 'Bigger view'}" aria-pressed="${big}">${ic(big ? 'shrink' : 'grow')}</button>` : '')
      + (t3err ? `<span class="t3-err">${esc(t3err)}</span>` : '');
    bar3d.querySelector('#t3-mode').onclick = () => { const want = !t3; setLabPref('view3d', want); if (want) mount3D(); else unmount3D(); };
    if (is3d) {
      bar3d.querySelector('#t3-home').onclick = () => { t3.userMoved = false; t3.home(); };
      bar3d.querySelector('#t3-in').onclick = () => t3.zoom(0.85);
      bar3d.querySelector('#t3-out').onclick = () => t3.zoom(1.18);
      bar3d.querySelector('#t3-big').onclick = () => { t3.setBig(wrap.classList.toggle('big')); t3.userMoved = false; drawBar(); setTimeout(() => t3?.home(), 260); };
    }
  }
  function unmount3D() { t3?.dispose(); t3 = null; host3d.hidden = true; topo.hidden = false; wrap.classList.remove('is3d', 'big'); drawTopo(); drawBar(); }
  function mount3D() {
    if (t3 || !labPref('view3d') || !webglOK()) { drawBar(); launch(); return; }
    load3D().then(() => {
      if (offs.signal.aborted || !host3d.isConnected || t3) return;
      host3d.hidden = false; topo.hidden = true; wrap.classList.add('is3d');
      try { t3 = new Topo3D(host3d, lab, net, { onSelect: name => select(name), onLinkUp: linkUp, topInset: () => host3d.clientWidth < 480 ? 56 : host3d.clientWidth < 660 ? 70 : 52 }); t3.select(cur); t3err = null; }
      catch (e) { console.warn('3D', e); t3err = '3D view unavailable on this device'; unmount3D(); launch(); return; }
      drawBar(); launch();
    }).catch(e => { t3err = e.message; drawBar(); launch(); });
  }

  // ---- launch, once per lab per session: any key or click skips it, and the terminal takes typing throughout ----
  let launched = false, endLaunch = null, touched = false;
  on(window, 'keydown', () => { touched = true; }); on(window, 'pointerdown', () => { touched = true; });
  function launch() {
    if (launched) return; launched = true;
    if (!introDue(lab.id) || touched) return;
    if (t3) t3.intro(wide.matches ? 1500 : 1000); else { topo.classList.add('boot'); setTimeout(() => topo.classList.remove('boot'), 1600); }
    endLaunch = launchTitle(wrap, lab, () => { t3?.skipIntro(); topo.classList.remove('boot'); });
  }
  let linkT = 0;
  const linkUp = () => { const n = performance.now(); if (n - linkT > 400) { linkT = n; play('link'); } };

  function drawTopo() {
    if (t3) { t3.update(); t3.select(cur); return; }
    topo.innerHTML = topoSvg(lab, net, { cur }); fitText(topo);
    topo.querySelectorAll('.dev').forEach(g => g.onclick = () => select(g.dataset.dev));
  }

  function drawTabs() {
    tabs.innerHTML = lab.devices.map(d => `<button class="${d.name === cur ? 'on' : ''}" aria-pressed="${d.name === cur}" data-dev="${d.name}">${esc(d.name)}</button>`).join('');
    tabs.querySelectorAll('button').forEach(b => b.onclick = () => select(b.dataset.dev));
    const d = net.devs[cur], cab = Object.keys(d.ifaces).filter(n => d.ifaces[n].link), nUp = cab.filter(n => net.status(cur, n) === 'up').length;
    view.querySelector('#tstat').textContent = `${d.model && d.kind !== 'pc' && d.kind !== 'server' ? d.model + ', ' : ''}${nUp} of ${cab.length} cabled ${cab.length === 1 ? 'port' : 'ports'} up`;
  }

  // keep the prompt in view when the console changes size, unless the student has scrolled back
  let atEnd = true;
  term.addEventListener('scroll', () => { atEnd = term.scrollHeight - term.scrollTop - term.clientHeight < 40; });
  new ResizeObserver(() => { if (atEnd) term.scrollTop = term.scrollHeight; }).observe(term);

  let histIdx = -1;
  function drawTerm(focus = true) {
    const s = sessions[cur];
    const masked = s.masked();
    term.innerHTML = `<span>${termHtml(buffers[cur])}</span><div class="in"><span id="pr">${esc(s.promptText())}</span><input id="cmd" type="${masked ? 'password' : 'text'}" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Command input"></div>`;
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
    if (line.trim() && !wasMasked && !run.over) { run.cmds++; if (run.cmds === 1) noteRun(lab.id, { started: true }); drawHud(); }
    target.lastTest = null; target.lastDhcp = null;
    const out = s.run(line);
    if (out) append(out.replace(/^\n/, '') + (out.endsWith('\n') ? '' : '\n'));
    histIdx = -1;
    // a calm cue when a command is refused or a ping gets nothing back
    const lost = /Success rate is 0 |\(100% loss\)/.test(out || '');
    const refused = /^Invalid (Command|subnet mask|default gateway)/.test(out || ''); // the PC prompt's own wording
    if (lost || refused || /^\s*% ?(Invalid|Incomplete|Ambiguous|Unknown|Unrecognized)/m.test(out || '')) { blocked(); if (lost) t3?.pulse(tdev, 'x'); }
    // the command just logged (canonical words), on whichever device ran it
    let logged = null;
    for (const [k, v] of Object.entries(net.cmdLog || {})) if (v.length > (lens[k] || 0)) logged = v[v.length - 1];
    if (refused) lastExplain = { cmd: line.trim(), t: 'Not accepted', what: 'The PC did not run this, so nothing changed.', why: 'PCs use their own commands, not Cisco ones. To change the address, mask or gateway: ipconfig <ip address> <subnet mask> <default gateway>' };
    else if (logged && !wasMasked) {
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
    const sw = (id, name, v) => `<button class="ex-sw" id="${id}" role="switch" aria-checked="${v}"><i></i>${name}</button>`;
    explainBox.innerHTML = `<div class="ex-h"><h3>What you just did</h3>${sw('ex-on', 'Explain', on)}${sw('an-on', 'Animate', an)}</div>
      ${!on ? '<p class="muted">Explanations are off.</p>'
        : e ? `<p class="ex-t"><code>${esc(e.cmd)}</code> <b>${esc(e.t)}</b></p><p>${esc(e.what)}</p><p><b>Why:</b> ${esc(e.why)}</p>`
        : '<p class="muted">Run a command: what it does and why appears here. Key commands also open a short animation.</p>'}
      ${lastScene ? `<button class="btn small" id="ex-watch">${ic('film')}Watch: ${esc(lastScene.title)}</button>` : ''}`;
    explainBox.querySelector('#ex-on').onclick = () => { setLabPref('explain', !labPref('explain')); drawExplain(); };
    explainBox.querySelector('#an-on').onclick = () => { setLabPref('anim', !labPref('anim')); drawExplain(); };
    const w = explainBox.querySelector('#ex-watch'); if (w) w.onclick = () => playScene(lab, net, lastScene);
  }
  // auto-play each scene once per lab (by key); the Watch button replays the latest one
  function showScene({ scene, key }) {
    lastScene = scene;
    const global = key.startsWith('g:');
    if (!labPref('anim') || played.has(key) || (global && conceptSeen(key))) return;
    setTimeout(() => {
      // never open over someone who is typing the next command or has a phone keyboard open: the Watch button has it, and it can open next time
      if (!term.isConnected || term.querySelector('#cmd')?.value || root.classList.contains('kb') || document.querySelector('.anim')) return;
      played.add(key); if (global) markConceptSeen(key);
      playScene(lab, net, scene);
    }, 350);
  }
  const sceneFor = (dev, logged, out, target, arpBefore) => sceneForCommand({ lab, net, dev, logged, out, target, arpBefore });
  function after() {
    // other devices may have messages queued
    for (const [name, ss] of Object.entries(sessions)) if (name !== cur) { const m = ss.takeMessages(); if (m) buffers[name] += m; }
    drawTerm(); drawTopo(); drawTabs(); evalChecks();
  }
  function onKey(e) {
    lastKey = performance.now();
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
  // a tap on these keys must not take focus from the command line: on a phone that closes the keyboard
  keysBar.addEventListener('mousedown', e => e.preventDefault());
  keysBar.addEventListener('click', e => {
    const k = e.target.closest('[data-k]')?.dataset.k; if (!k) return;
    onKey({ key: k, ctrlKey: k === 'z', target: term.querySelector('#cmd'), preventDefault() {} });
  });

  // ---- phones: while the on-screen keyboard is up, the console takes all the space above it, with the objective on top ----
  const vv = window.visualViewport, phone = matchMedia('(pointer: coarse) and (max-width: 1000px)');
  const kbObj = document.createElement('button'); kbObj.type = 'button'; kbObj.className = 'kb-obj'; tabs.before(kbObj);
  let kbK = -1, kbY = 0, kbT = 0, kbMsgT = 0;
  function drawKb(met) {
    const left = (last || []).map((v, k) => v ? -1 : k).filter(k => k >= 0);
    if (!left.includes(kbK)) kbK = left[0] ?? -1;
    if (met) { clearTimeout(kbMsgT); kbMsgT = setTimeout(() => { kbMsgT = 0; drawKb(); }, 2600); }
    else if (kbMsgT) return; // keep the "met" message up for its full time
    kbObj.classList.toggle('met', !!met || kbK < 0);
    kbObj.innerHTML = met ? `${ic('check')}<span>${esc(met)}</span>` : kbK < 0 ? `${ic('check')}<span>All objectives met</span>` : `<b>${kbK + 1}/${lab.checks.length}</b><span>${esc(lab.checks[kbK].text)}</span>`;
    kbObj.setAttribute('aria-label', met || kbK < 0 ? kbObj.textContent : `Objective ${kbK + 1}: ${lab.checks[kbK].text}. Tap for the next one`);
  }
  kbObj.addEventListener('mousedown', e => e.preventDefault());
  kbObj.onclick = () => { const left = last.map((v, k) => v ? -1 : k).filter(k => k >= 0); if (left.length) { kbK = left[(left.indexOf(kbK) + 1) % left.length]; drawKb(); } };
  function keyboard() {
    if (!vv) return;
    const up = phone.matches && document.activeElement?.id === 'cmd' && vv.height * vv.scale < window.innerHeight * 0.8, was = root.classList.contains('kb');
    if (up) { root.style.setProperty('--vvt', vv.offsetTop + 'px'); root.style.setProperty('--vvh', vv.height + 'px'); }
    if (up === was) return;
    if (up) { kbY = window.scrollY; main.style.minHeight = main.offsetHeight + 'px'; } else main.style.minHeight = '';
    root.classList.toggle('kb', up);
    if (!up) window.scrollTo(0, kbY);
    term.scrollTop = term.scrollHeight;
  }
  const kbSoon = () => { clearTimeout(kbT); kbT = setTimeout(keyboard, 60); };
  if (vv) { on(vv, 'resize', kbSoon); on(vv, 'scroll', kbSoon); }
  root.addEventListener('focusin', kbSoon); root.addEventListener('focusout', kbSoon);

  function select(name) { if (name !== cur) play('select'); cur = name; histIdx = -1; drawTabs(); drawTopo(); drawTerm(); }

  // ---- run counters, tracker, feedback ----
  const $h = s => view.querySelector(s);
  function drawHud() { $h('#hudc').textContent = run.cmds; $h('#hudh').textContent = run.hints; $h('#hudt').textContent = clock(run.secs); }
  const tick = setInterval(() => { $h('#hudt').textContent = clock(run.secs); }, 1000);
  on(document, 'visibilitychange', () => { if (document.hidden) run.pause(); else run.resume(); });
  new ResizeObserver(() => fitText(topo)).observe(topo);
  let toastT = 0;
  function toast(names) {
    const el = $h('#toast');
    el.innerHTML = `${ic('check')}<span><b>Objective met</b>${esc(names[0])}${names.length > 1 ? ` and ${names.length - 1} more` : ''}</span>`;
    el.classList.remove('in'); void el.offsetWidth; el.classList.add('in');
    clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('in'), 3200);
  }
  function blocked() { const b = view.querySelector('.term-block'); b.classList.remove('blocked'); void b.offsetWidth; b.classList.add('blocked'); }
  // the related devices get a lock-on; an objective tied to no device lights only its tracker segment
  function lockOn(devs) {
    for (const n of devs) {
      if (t3) t3.lockOn(n);
      else { const g = topo.querySelector(`[data-dev="${CSS.escape(n)}"]`); if (g) { g.classList.remove('lock'); void g.getBoundingClientRect(); g.classList.add('lock'); } }
    }
  }
  const showObjective = k => {
    const card = objs.closest('.card'); if (card.classList.contains('pk-min')) card.querySelector('[data-pa="min"]').click();
    const li = objs.children[k]; li.scrollIntoView({ block: 'nearest' }); li.classList.remove('seen'); void li.offsetWidth; li.classList.add('seen');
  };
  function evalChecks() {
    const h = helpers(net);
    const res = lab.checks.map(c => { try { return !!c.fn(h); } catch (err) { console.warn(err); return false; } });
    const fresh = last ? res.map((v, k) => v && !last[k] ? k : -1).filter(k => k >= 0) : [];
    const n = res.filter(Boolean).length; last = res;
    objs.innerHTML = lab.checks.map((c, k) => `<li class="${res[k] ? 'ok' : 'no'}"><span class="ck">${res[k] ? ic('check') : ''}</span><div><p>${esc(c.text)}<span class="sr">${res[k] ? ' (met)' : ' (not met yet)'}</span></p>${!res[k] && c.hint ? (hintsOpen.has(k) ? '' : `<button class="btn small" data-hint="${k}">Hint</button>`) + `<div class="hint" id="h${k}" ${hintsOpen.has(k) ? '' : 'hidden'}>${esc(c.hint)}</div>` : ''}</div></li>`).join('');
    objs.querySelectorAll('[data-hint]').forEach(b => b.onclick = () => { const k = +b.dataset.hint; hintsOpen.add(k); if (!run.over) run.hints++; drawHud(); view.querySelector('#h' + k).hidden = false; b.remove(); });
    $h('#hudseg').innerHTML = lab.checks.map((c, k) => `<button class="${res[k] ? 'ok' : ''}${fresh.includes(k) ? ' new' : ''}" data-o="${k}" title="${esc(c.text)}" aria-label="Objective ${k + 1}, ${res[k] ? 'met' : 'not met'}: ${esc(c.text)}"></button>`).join('');
    $h('#hudseg').querySelectorAll('button').forEach(b => b.onclick = () => showObjective(+b.dataset.o));
    $h('#hudn').textContent = `${n}/${res.length}`;
    const all = res.every(Boolean);
    const box = view.querySelector('#donebox');
    if (all && !done) { done = true; recordLab(lab.id, lab.domain, !revealed); }
    if (n > (runRecord(lab.id).top || 0) && run.cmds) noteRun(lab.id, { top: n });
    drawKb(fresh.length ? `Objective met: ${lab.checks[fresh[0]].text}` : '');
    box.innerHTML = all ? `<p class="obj-all">${ic('check')}<span>Lab complete${revealed ? '. The solution was shown, so it is not counted' : ''}</span></p>${shown ? '<button class="btn small" id="results">Results</button>' : ''}` : `<p class="muted">${n} of ${res.length} objectives met</p>`;
    if (fresh.length) {
      toast(fresh.map(k => lab.checks[k].text)); lockOn([...new Set(fresh.flatMap(k => objectiveDevices(lab, lab.checks[k])))].slice(0, 3));
      if (!all) play('objective');
    }
    if (all && !shown) finish();
    const rb = box.querySelector('#results'); if (rb) rb.onclick = endScreen;
  }
  // ---- mission complete ----
  let isBest = false, endT = 0;
  function finish() {
    shown = true; run.stop(); drawHud(); play('complete');
    const best = runRecord(lab.id).best, secs = Math.max(1, Math.round(run.secs));
    isBest = !run.revealed && (!best || secs < best); if (isBest) noteRun(lab.id, { best: secs });
    // wait for the lock-on, for any explainer that is playing, and for the student to stop typing
    const since = performance.now();
    const go = () => {
      if (offs.signal.aborted || !shown) return;
      const now = performance.now(), busy = document.querySelector('.anim-overlay') || term.querySelector('#cmd')?.value || now - lastKey < 1200 || now - since < 1400;
      if (busy) endT = setTimeout(go, 300); else endScreen();
    };
    endT = setTimeout(go, 300);
  }
  function endScreen() {
    if (closeEnd) return;
    const next = nextLab(lab.track || 'ccna', lab.id)?.x;
    const leave = () => { closeEnd = null; root.classList.remove('ending'); t3?.showcase(false); };
    wrap.classList.remove('big'); root.classList.add('ending'); setTimeout(() => { if (closeEnd) { t3?.resize(); t3?.showcase(true, livePairs(lab, net), wide.matches ? [0.42, 0] : [0, Math.min(0.66, (document.querySelector('.mc-panel')?.offsetHeight || 400) / innerHeight + 0.03)]); } }, 60);
    const close = missionComplete(root, { lab, run, best: runRecord(lab.id).best, isBest, next,
      onNext: () => { leave(); location.hash = '#/lab/' + next.id; }, onReplay: () => { leave(); restart(); }, onStay: () => { leave(); drawBar(); evalChecks(); } });
    closeEnd = () => { close(); leave(); };
  }
  function restart() {
    clearTimeout(endT); init(); done = false; revealed = false; shown = false; last = null; hintsOpen.clear(); run.reset(); drawHud(); lastExplain = null; lastScene = null; played.clear();
    view.querySelector('#solbox').innerHTML = ''; $h('#toast').classList.remove('in');
    if (t3) { t3.dispose(); t3 = null; mount3D(); }
    drawTabs(); drawTopo(); drawTerm(); evalChecks(); drawExplain();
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
  view.querySelector('#sol').onclick = async () => {
    if (!revealed && !await askUser({ title: 'Show the full solution?', text: 'Try the hints first. A lab completed after seeing the solution is not counted as done.', yes: 'Show solution', no: 'Keep trying' })) return;
    if (!root.isConnected) return;
    revealed = true; if (!run.over) run.revealed = true;
    view.querySelector('#solbox').innerHTML = Object.entries(lab.solution || {}).map(([d, t]) => `<h4>${esc(d)}</h4><pre class="sol">${esc(t)}</pre>`).join('') + (lab.solutionNote ? `<div class="hint">${md(lab.solutionNote)}</div>` : '');
  };
  view.querySelector('#reset').onclick = async () => { if (await askUser({ title: 'Reset this lab?', text: 'Every device goes back to its starting configuration.', yes: 'Reset lab', no: 'Cancel' }) && root.isConnected) restart(); };

  if (labRecord(lab.id)?.done) done = true;
  drawTabs(); drawTopo(); drawTerm(wide.matches && !matchMedia('(pointer: coarse)').matches); evalChecks(); drawExplain(); drawHud(); drawBar(); mount3D();
  return () => {
    offs.abort(); mo.disconnect(); clearInterval(tick); clearTimeout(endT); clearTimeout(toastT); clearTimeout(kbT); clearTimeout(kbMsgT); endLaunch?.(); closeEnd?.();
    t3?.dispose(); t3 = null; document.querySelector('.anim-overlay #an-x')?.click();
  };
}
