import { LABS, labById } from '../labs/index.js';
import { buildLab, helpers } from '../labs/kit.js';
import { Session } from '../sim/cli.js';
import { PcSession } from '../sim/pc.js';
import { shortIf } from '../sim/model.js';
import { labRecord, recordLab, domainName } from '../store.js';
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
        <div class="topo" id="topo"></div>
        <div class="dev-tabs" id="tabs"></div>
        <div class="term" id="term"></div>
        <div class="keys" id="keys"><button data-k="Tab">Tab</button><button data-k="?">?</button><button data-k="ArrowUp">↑</button><button data-k="ArrowDown">↓</button><button data-k="z">Ctrl+Z</button></div>
        <p class="muted" style="font-size:12.5px;margin:6px 0 0">Tips: <code>?</code> lists options · Tab completes · ↑/↓ history · Ctrl+Z leaves config mode · click a device to open its console.</p>
      </div>
      <div class="side">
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

  function drawTopo() {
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
    const out = s.run(line);
    if (out) append(out.replace(/^\n/, '') + (out.endsWith('\n') ? '' : '\n'));
    histIdx = -1;
    after();
  }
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
    for (const [name, ss] of Object.entries(sessions)) { const m = ss.takeMessages(); if (m) buffers[name] += m; }
    after();
  });
  view.querySelectorAll('[data-qa]').forEach(b => b.onclick = () => { view.querySelector('#qa' + b.dataset.qa).hidden = false; b.remove(); });
  view.querySelector('#sol').onclick = () => {
    if (!revealed && !confirm('Show the full solution? Try the hints first. A lab completed after seeing the solution is not counted as done.')) return;
    revealed = true;
    view.querySelector('#solbox').innerHTML = Object.entries(lab.solution || {}).map(([d, t]) => `<h3>${esc(d)}</h3><pre class="term" style="height:auto;border-radius:8px">${esc(t)}</pre>`).join('') + (lab.solutionNote ? `<div class="hint">${md(lab.solutionNote)}</div>` : '');
  };
  view.querySelector('#reset').onclick = () => { if (confirm('Reset every device in this lab to its starting configuration?')) { init(); done = false; drawTabs(); drawTopo(); drawTerm(); evalChecks(); } };

  if (labRecord(lab.id)?.done) done = true;
  drawTabs(); drawTopo(); drawTerm(false); evalChecks();
}
