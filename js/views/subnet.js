import { n2ip, ip2n, isIp, lenToMask, netOf, bcastOf } from '../sim/ip.js';
import { recordSubnet, subnetStats } from '../store.js';
import { rand, pick, pct, esc } from '../util.js';

const MODES = [
  { id: 'facts', name: 'Subnet facts', desc: 'Network, broadcast, first/last host and host count' },
  { id: 'mask', name: 'Prefix ↔ mask', desc: 'Convert between /prefix, dotted mask and wildcard' },
  { id: 'vlsm', name: 'Hosts → prefix', desc: 'Pick the smallest subnet for a host count' },
  { id: 'same', name: 'Same subnet?', desc: 'Decide whether two hosts can talk without a router' },
  { id: 'numbers', name: 'Number systems', desc: 'Binary, decimal and hexadecimal conversions (ITN Module 5)' },
];

function randHostIp(len) {
  const a = pick([[10, rand(0, 255), rand(0, 255), rand(0, 255)], [172, rand(16, 31), rand(0, 255), rand(0, 255)], [192, 168, rand(0, 255), rand(0, 255)]]);
  let n = ip2n(a.join('.')); const m = lenToMask(len);
  if (n === netOf(n, m)) n++; if (n === bcastOf(n, m)) n--;
  return n;
}

export function renderSubnet(view) {
  let mode = 'facts', streak = 0;

  const shell = () => {
    const st = subnetStats();
    view.innerHTML = `
      <h1>Subnetting drills</h1>
      <p class="sub">Endless random practice. Aim for speed: on the exam you have about a minute per question.</p>
      <div class="tabs">${MODES.map(m => `<button class="${m.id === mode ? 'on' : ''}" data-m="${m.id}" title="${esc(m.desc)}">${esc(m.name)}</button>`).join('')}</div>
      <p class="muted">All-time: ${st.right}/${st.total} (${pct(st.right, st.total)}%) · Current streak: <strong id="streak">${streak}</strong></p>
      <div class="card" id="drill"></div>`;
    view.querySelectorAll('.tabs button').forEach(b => b.onclick = () => { mode = b.dataset.m; shell(); });
    next();
  };

  const finish = (ok, box) => {
    recordSubnet(ok); streak = ok ? streak + 1 : 0;
    view.querySelector('#streak').textContent = streak;
    const nb = document.createElement('div');
    nb.className = 'row'; nb.style.marginTop = '12px';
    nb.innerHTML = `<span style="font-weight:600;color:${ok ? 'var(--good)' : 'var(--bad)'}">${ok ? '✓ Correct' : '✗ Not quite'}</span><span class="spacer"></span><button class="btn primary" id="nx">Next →</button>`;
    box.appendChild(nb);
    const btn = nb.querySelector('#nx'); btn.onclick = next; btn.focus();
  };

  const next = () => {
    const box = view.querySelector('#drill');
    if (mode === 'numbers') {
      const PV = [128, 64, 32, 16, 8, 4, 2, 1];
      const n = rand(0, 255), bin = n.toString(2).padStart(8, '0'), hex = n.toString(16).toUpperCase().padStart(2, '0');
      const kind = pick(['d2b', 'b2d', 'h2d', 'd2h', 'b2h']);
      const Q = { d2b: [`Convert decimal ${n} to 8-bit binary`, bin, '11010110'], b2d: [`Convert binary ${bin} to decimal`, String(n), '214'],
        h2d: [`Convert hex ${hex} to decimal`, String(n), '201'], d2h: [`Convert decimal ${n} to hexadecimal`, hex, 'C9'], b2h: [`Convert binary ${bin} to hexadecimal`, hex, 'D6'] }[kind];
      const table = `<table class="addr" style="width:auto;margin-top:8px"><tr>${PV.map(v => `<th>${v}</th>`).join('')}</tr><tr>${bin.split('').map(c => `<td style="text-align:center">${c}</td>`).join('')}</tr></table>`;
      const how = kind === 'd2b' || kind === 'b2d' ? `${PV.filter((v, k) => bin[k] === '1').join(' + ') || '0'} = ${n}`
        : `${bin.slice(0, 4)} ${bin.slice(4)} → ${parseInt(bin.slice(0, 4), 2)} and ${parseInt(bin.slice(4), 2)} → ${hex} (${parseInt(hex[0], 16)}×16 + ${parseInt(hex[1], 16)} = ${n})`;
      box.innerHTML = `<div class="sn-q">${esc(Q[0])}</div><div class="row"><input type="text" class="mono" id="a" autocomplete="off" placeholder="e.g. ${Q[2]}"><button class="btn primary" id="chk">Check</button></div><div id="res"></div>`;
      const a = box.querySelector('#a'); a.focus();
      a.onkeydown = e => { if (e.key === 'Enter') box.querySelector('#chk').click(); };
      box.querySelector('#chk').onclick = () => {
        let v = a.value.trim().replace(/^0x/i, '').replace(/\s+/g, '').toUpperCase();
        if (kind === 'd2b') v = v.padStart(8, '0');
        if (kind === 'd2h' || kind === 'b2h') v = v.padStart(2, '0');
        const ok = v === Q[1].toUpperCase();
        box.querySelector('#chk').remove();
        box.querySelector('#res').innerHTML = `<div class="explain">${ok ? '' : `Answer: <code>${esc(Q[1])}</code>. `}${esc(how)}${table}</div>`;
        finish(ok, box);
      };
    } else if (mode === 'facts') {
      const len = rand(16, 30), ip = randHostIp(len), m = lenToMask(len);
      const net = netOf(ip, m), bc = bcastOf(ip, m);
      const ans = { net: n2ip(net), bc: n2ip(bc), first: n2ip(net + 1), last: n2ip(bc - 1), hosts: String(2 ** (32 - len) - 2) };
      box.innerHTML = `<div class="sn-q">${n2ip(ip)}/${len}</div>
        <div class="sn-grid">
          ${[['net', 'Network address'], ['bc', 'Broadcast address'], ['first', 'First usable host'], ['last', 'Last usable host'], ['hosts', 'Usable hosts']].map(([k, l]) => `<label for="f-${k}">${l}</label><input type="text" class="mono" id="f-${k}" autocomplete="off"><span id="r-${k}"></span>`).join('')}
        </div><button class="btn primary" id="chk" style="margin-top:12px">Check</button>`;
      box.querySelector('#f-net').focus();
      box.querySelectorAll('input').forEach(inp => inp.onkeydown = e => { if (e.key === 'Enter') box.querySelector('#chk').click(); });
      box.querySelector('#chk').onclick = () => {
        let all = true;
        for (const k of Object.keys(ans)) {
          const v = box.querySelector('#f-' + k).value.trim();
          const ok = v === ans[k];
          all &&= ok;
          box.querySelector('#r-' + k).innerHTML = ok ? '<span style="color:var(--good)">✓</span>' : `<span style="color:var(--bad)">${esc(ans[k])}</span>`;
        }
        const bs = 2 ** (32 - len);
        box.querySelector('#chk').remove();
        box.insertAdjacentHTML('beforeend', `<div class="explain">Mask ${n2ip(m)}. Block size ${bs >= 65536 ? bs / 65536 + ' in the 2nd octet' : bs >= 256 ? bs / 256 + ' in the 3rd octet' : bs + ' in the 4th octet'}. ${n2ip(ip)} sits between ${ans.net} and ${ans.bc}.</div>`);
        finish(all, box);
      };
    } else if (mode === 'mask') {
      const len = rand(8, 30);
      const kind = pick(['toMask', 'toPrefix', 'toWild']);
      const q = kind === 'toMask' ? `Dotted-decimal mask for /${len}?` : kind === 'toPrefix' ? `Prefix length for ${n2ip(lenToMask(len))}?` : `Wildcard mask for /${len} (${n2ip(lenToMask(len))})?`;
      const ans = kind === 'toMask' ? n2ip(lenToMask(len)) : kind === 'toPrefix' ? `/${len}` : n2ip((~lenToMask(len)) >>> 0);
      box.innerHTML = `<div class="sn-q">${esc(q)}</div><div class="row"><input type="text" class="mono" id="a" autocomplete="off" placeholder="${kind === 'toPrefix' ? '/24' : '255.255.255.0'}"><button class="btn primary" id="chk">Check</button></div><div id="res"></div>`;
      const a = box.querySelector('#a'); a.focus();
      a.onkeydown = e => { if (e.key === 'Enter') box.querySelector('#chk').click(); };
      box.querySelector('#chk').onclick = () => {
        let v = a.value.trim(); if (kind === 'toPrefix' && /^\d+$/.test(v)) v = '/' + v;
        const ok = v === ans;
        box.querySelector('#chk').remove();
        box.querySelector('#res').innerHTML = `<div class="explain">${ok ? '' : `Answer: <code>${esc(ans)}</code>. `}Wildcard = 255.255.255.255 − mask.</div>`;
        finish(ok, box);
      };
    } else if (mode === 'vlsm') {
      const need = rand(2, 4000);
      let len = 30; while (2 ** (32 - len) - 2 < need) len--;
      box.innerHTML = `<div class="sn-q">Smallest subnet for ${need} hosts?</div><div class="row"><input type="text" class="mono" id="a" autocomplete="off" placeholder="/24"><button class="btn primary" id="chk">Check</button></div><div id="res"></div>`;
      const a = box.querySelector('#a'); a.focus();
      a.onkeydown = e => { if (e.key === 'Enter') box.querySelector('#chk').click(); };
      box.querySelector('#chk').onclick = () => {
        let v = a.value.trim(); if (/^\d+$/.test(v)) v = '/' + v;
        if (isIp(v)) { const l = [...Array(33).keys()].find(x => lenToMask(x) === ip2n(v)); if (l != null) v = '/' + l; }
        const ok = v === `/${len}`;
        box.querySelector('#chk').remove();
        box.querySelector('#res').innerHTML = `<div class="explain">/${len} (${n2ip(lenToMask(len))}) gives ${2 ** (32 - len) - 2} hosts; /${len + 1} gives only ${2 ** (31 - len) - 2}.</div>`;
        finish(ok, box);
      };
    } else {
      const len = rand(20, 29), a = randHostIp(len), m = lenToMask(len);
      const same = Math.random() < 0.5;
      let b = same ? (netOf(a, m) + rand(1, 2 ** (32 - len) - 2)) >>> 0 : (bcastOf(a, m) + rand(2, 40)) >>> 0;
      if (b === a) b = (b + 1) >>> 0;
      const actual = netOf(a, m) === netOf(b, m);
      box.innerHTML = `<div class="sn-q">${n2ip(a)}/${len} and ${n2ip(b)}/${len}</div><p>Are these hosts in the same subnet?</p><div class="row"><button class="btn" data-v="1">Yes, same subnet</button><button class="btn" data-v="0">No, different subnets</button></div><div id="res"></div>`;
      box.querySelectorAll('[data-v]').forEach(btn => btn.onclick = () => {
        const ok = (btn.dataset.v === '1') === actual;
        box.querySelectorAll('[data-v]').forEach(x => x.disabled = true);
        box.querySelector('#res').innerHTML = `<div class="explain">${n2ip(a)} is in ${n2ip(netOf(a, m))}/${len}; ${n2ip(b)} is in ${n2ip(netOf(b, m))}/${len}.</div>`;
        finish(ok, box);
      });
    }
  };
  shell();
}
