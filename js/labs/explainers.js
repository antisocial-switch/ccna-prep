// Explainers that bring their own small network: Spanning Tree, IPv6 (addressing, SLAAC/NDP) and wireless
// (architecture, joining a WLAN). Each returns { lab, net, scene }; scene.lab/net let the player use that network.
import { buildLab } from './kit.js';
import { shortIf } from '../sim/model.js';
import { esc } from '../util.js';

const AP = (task, lines, why) => ({ caption: 'Now use it: type the command(s) as you would on the real device.', stage: '', apply: { task, lines, why } });
const L = (p, a, hint) => ({ p, a: [].concat(a), hint });
const Q = (q, opts, right, why, extra = {}) => ({ caption: 'Check yourself before moving on.', stage: '', ...extra, quiz: { q, opts, a: opts.indexOf(right), why } });
const tbl = (head, rows, hot = -1) => `<table class="xp-t"><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>${rows.map((r, k) => `<tr class="${k === hot ? 'hot' : ''}" style="--k:${k}">${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`;
const code = s => `<code>${esc(String(s))}</code>`;
const pad = (v, n) => String(v).padEnd(n);
const own = (lab, make) => { const net = buildLab(lab); const scene = make(lab, net); scene.lab = lab; scene.net = net; return { lab, net, scene }; };

// ======================= Spanning Tree =======================
export const STP_LAB = {
  id: 'x-stp', title: 'Spanning Tree',
  devices: [
    { name: 'S1', kind: 'switch', hostname: 'S1', x: 500, y: 90 },
    { name: 'S2', kind: 'switch', hostname: 'S2', x: 230, y: 340 },
    { name: 'S3', kind: 'switch', hostname: 'S3', x: 770, y: 340 },
    { name: 'PC1', kind: 'pc', ip: '192.168.1.11', x: 230, y: 580 },
    { name: 'PC2', kind: 'pc', ip: '192.168.1.12', x: 770, y: 580 },
  ],
  links: [['S1', 'g0/1', 'S2', 'g0/1'], ['S1', 'g0/2', 'S3', 'g0/1'], ['S2', 'g0/2', 'S3', 'g0/2'], ['S2', 'f0/1', 'PC1', 'f0'], ['S3', 'f0/1', 'PC2', 'f0']],
};
const BMAC = { S1: '0019.e8a1.2b00', S2: '0019.e8a1.4c00', S3: '001d.71b3.0a80' };

// a real (small) STP calculation: root bridge, root path costs, root / designated / alternate ports
export function stpCalc(net, sws, cut = []) {
  const cutSet = new Set(cut);
  const pid = (d, n) => Object.keys(net.devs[d].ifaces).indexOf(n) + 1;
  const bid = d => ({ pri: (net.devs[d].stpPri?.[1] ?? 32768) + 1, mac: net.devs[d].ifaces.Vlan1.mac });
  const cmpB = (a, b) => (a.pri - b.pri) || (a.mac < b.mac ? -1 : a.mac > b.mac ? 1 : 0);
  const cost = n => (n.startsWith('Gig') ? 4 : 19);
  const links = net.links.filter(([a, ai, b, bi]) => sws.includes(a) && sws.includes(b) && !cutSet.has(a + '|' + ai) && !cutSet.has(b + '|' + bi));
  const root = [...sws].sort((x, y) => cmpB(bid(x), bid(y)))[0];
  const rc = { [root]: 0 };
  for (let k = 0; k < sws.length; k++) for (const [a, ai, b, bi] of links) {
    if (rc[a] != null && (rc[b] == null || rc[a] + cost(bi) < rc[b])) rc[b] = rc[a] + cost(bi);
    if (rc[b] != null && (rc[a] == null || rc[b] + cost(ai) < rc[a])) rc[a] = rc[b] + cost(ai);
  }
  const roles = {}, rp = {}, des = [];
  for (const s of sws) if (s !== root) {
    let best = null;
    for (const [a, ai, b, bi] of links) for (const [me, mi, nb, ni] of [[a, ai, b, bi], [b, bi, a, ai]]) {
      if (me !== s || rc[nb] == null) continue;
      const c = { c: rc[nb] + cost(mi), nb, nbB: bid(nb), np: pid(nb, ni), ifn: mi };
      if (!best || c.c < best.c || (c.c === best.c && (cmpB(c.nbB, best.nbB) < 0 || (cmpB(c.nbB, best.nbB) === 0 && c.np < best.np)))) best = c;
    }
    if (best) { rp[s] = best; roles[s + '|' + best.ifn] = { role: 'RP', st: 'fwd' }; }
  }
  for (const [a, ai, b, bi] of links) {
    const c1 = (rc[a] - rc[b]) || cmpB(bid(a), bid(b)) || (pid(a, ai) - pid(b, bi));
    const [dn, di, on, oi] = c1 < 0 ? [a, ai, b, bi] : [b, bi, a, ai];
    roles[dn + '|' + di] = { role: 'DP', st: 'fwd' };
    if (!roles[on + '|' + oi]) roles[on + '|' + oi] = { role: 'ALT', st: 'blk' };
    des.push({ dn, di, on, oi });
  }
  for (const [a, ai, b, bi] of net.links) for (const [me, mi, nb] of [[a, ai, b], [b, bi, a]]) if (sws.includes(me) && !sws.includes(nb)) roles[me + '|' + mi] = { role: 'DP', st: 'fwd' };
  for (const k of cutSet) roles[k] = { role: '', st: 'cut' };
  return { root, rc, roles, rp, bid, cost, pid, des, links };
}
function stpShow(net, R, s) {
  const b = R.bid(s), rb = R.bid(R.root), me = s === R.root, rp = R.rp[s];
  const role = { RP: 'Root', DP: 'Desg', ALT: 'Altn' }, sts = { fwd: 'FWD', blk: 'BLK', lrn: 'LRN' };
  const ports = Object.entries(R.roles).filter(([k, v]) => k.startsWith(s + '|') && v.st !== 'cut').map(([k, v]) => [k.split('|')[1], v]).sort((x, y) => R.pid(s, x[0]) - R.pid(s, y[0]));
  return [`${s}# show spanning-tree vlan 1`, '', 'VLAN0001', '  Spanning tree enabled protocol rstp', `  Root ID    Priority    ${rb.pri}`, `             Address     ${rb.mac}`,
    ...(me ? ['             This bridge is the root'] : [`             Cost        ${R.rc[s]}`, `             Port        ${R.pid(s, rp.ifn)} (${rp.ifn})`]),
    '', `  Bridge ID  Priority    ${b.pri}  (priority ${b.pri - 1} sys-id-ext 1)`, `             Address     ${b.mac}`, '',
    'Interface           Role Sts Cost      Prio.Nbr Type', '------------------- ---- --- --------- -------- ----',
    ...ports.map(([n, v]) => `${pad(shortIf(n), 20)}${pad(role[v.role] || 'Desg', 5)}${pad(sts[v.st] || 'FWD', 4)}${pad(R.cost(n), 10)}${pad('128.' + R.pid(s, n), 9)}P2p`)].join('\n');
}
const preOut = (text, hot) => `<pre class="xp-pre">${esc(text).split('\n').map(l => (hot && hot.test(l) ? `<mark>${l}</mark>` : l)).join('\n')}</pre>`;

export function stpExplainer() {
  return own(STP_LAB, (lab, net) => {
    for (const [n, m] of Object.entries(BMAC)) net.devs[n].ifaces.Vlan1.mac = m;
    return stpScene(net);
  });
}
function stpScene(net) {
  const S = ['S1', 'S2', 'S3'];
  const R = stpCalc(net, S);
  const root = R.root, others = S.filter(x => x !== root);
  const altK = Object.keys(R.roles).find(k => R.roles[k].role === 'ALT');
  const [altDev, altIf] = altK.split('|');
  const seg = R.des.find(x => x.on === altDev && x.oi === altIf);
  const desDev = seg.dn, desIf = seg.di;
  const mac = n => R.bid(n).mac, sh = shortIf;
  const all = [...S, 'PC1', 'PC2'];
  const pick = f => Object.fromEntries(Object.entries(R.roles).filter(([k, v]) => f(k, v)));
  const rootOnly = pick(k => k.startsWith(root + '|') && !/Fast/.test(k));
  const withRP = { ...rootOnly, ...pick((k, v) => v.role === 'RP') };
  // failure: the cable carrying the blocked switch's root port breaks
  const rpAlt = R.rp[altDev];
  const lk = net.links.find(([a, ai, b, bi]) => (a === altDev && ai === rpAlt.ifn) || (b === altDev && bi === rpAlt.ifn));
  const cut = [lk[0] + '|' + lk[1], lk[2] + '|' + lk[3]];
  const R2 = stpCalc(net, S, cut);
  const converging = { ...R2.roles, [altK]: { role: 'RP', st: 'lrn' } };
  const pcOf = { [S[1]]: 'PC1', [S[2]]: 'PC2' };
  const pcAlt = altDev === 'S3' ? 'PC2' : 'PC1', pcOther = pcAlt === 'PC2' ? 'PC1' : 'PC2';
  const bidT = hl => tbl(['Switch', 'Priority', 'MAC address', 'Bridge ID'], S.map(n => [n, '32768 + VLAN 1 = <b>32769</b>', code(mac(n)), code(`32769.${mac(n)}`)]), hl ? S.indexOf(root) : -1);
  const calc = others.map(n => {
    const opts = R.links.flatMap(([a, ai, b, bi]) => (a === n ? [[ai, b]] : b === n ? [[bi, a]] : [])).map(([mi, nb]) => {
      const tot = R.rc[nb] + R.cost(mi);
      return `<li class="${R.rp[n].ifn === mi ? 'win' : ''}">${n} ${sh(mi)} → ${nb}: ${R.rc[nb] ? `${R.rc[nb]} + ` : ''}${R.cost(mi)} = <b>${tot}</b>${R.rp[n].ifn === mi ? ' ✓ root port' : ''}</li>`;
    });
    return `<ul class="xp-calc">${opts.join('')}</ul>`;
  }).join('');
  const stormMoves = [
    { path: ['PC1', 'S2', 'S1', 'S3', 'S2', 'S1', 'S3', 'S2', 'S1'], label: 'broadcast', cls: 'bad' },
    { path: ['PC1', 'S2', 'S3', 'S1', 'S2', 'S3', 'S1', 'S2', 'S3'], label: 'broadcast', cls: 'bad' },
    { path: ['PC1', 'S2', 'S1', 'S3', 'PC2'], label: 'copy', cls: 'bad' },
  ];
  const bpdus = R.links.flatMap(([a, , b]) => [{ path: [a, b], label: 'BPDU', cls: 'bpdu' }, { path: [b, a], label: 'BPDU', cls: 'bpdu' }]);
  const states = `<div class="xp-states">
    <div class="xs-row"><b>802.1D STP</b><span class="xs blk">Blocking<i>up to 20 s</i></span><span class="xs lsn">Listening<i>15 s</i></span><span class="xs lrn">Learning<i>15 s</i></span><span class="xs fwd">Forwarding</span><em>30–50 s</em></div>
    <div class="xs-row"><b>RSTP 802.1w</b><span class="xs blk">Discarding</span><span class="xs lrn">Learning</span><span class="xs fwd">Forwarding</span><em>about 1 s</em></div>
    <p class="muted">RSTP roles: <b>Root</b>, <b>Designated</b>, <b>Alternate</b> (a backup path to the root) and <b>Backup</b>. Cisco runs one tree per VLAN: <b>PVST+</b> (802.1D) or <b>Rapid PVST+</b> (802.1w).</p></div>`;
  const steps = [
    { focus: all, ports: {}, screens: {}, caption: `Three switches in a triangle: <b>redundant links</b>, so one broken cable doesn't cut anyone off. But Ethernet frames have <b>no TTL</b>, so nothing would ever stop a frame that goes round in a loop.` },
    { focus: all, moves: stormMoves, moveOpts: { min: 4.5, max: 6.5 }, stage: '<div class="xp-storm"><b>Copies of ONE broadcast on the links</b><div class="xp-bar"><i></i></div><span>1 → 2 → 4 → 8 → … until links and CPUs max out</span></div>',
      caption: 'Watch one <b>broadcast</b> from PC1 (an ARP request). S2 floods it out every port, and S1 and S3 flood it again. The copies loop in <b>both directions forever</b>, and every new broadcast adds more. That\'s a <b>broadcast storm</b>: links saturate, MAC tables flap (the same source MAC keeps appearing on different ports) and PCs receive duplicate frames.' },
    { focus: S, moves: bpdus, stage: bidT(false), caption: '<b>Spanning Tree (802.1D)</b> prevents loops. Every switch sends <b>BPDUs</b> (Bridge Protocol Data Units) every 2 s to the multicast MAC <code>0180.C200.0000</code>. At first each one claims <b>“I am the root.”</b> A BPDU carries the sender\'s <b>Bridge ID</b>: priority (default 32768, plus the VLAN number) followed by its MAC address.' },
    Q('All three switches use the default priority. Which one becomes the <b>root bridge</b>?', [...S.map(n => `${n} (${mac(n)})`), 'The one with the most ports'], `${root} (${mac(root)})`, `The lowest Bridge ID wins. Priorities are equal (32769), so the lowest MAC address decides: ${mac(root)}.`, { focus: S, stage: bidT(false) }),
    { focus: S, mark: { dev: root, kind: 'root' }, ports: rootOnly, stage: bidT(true), caption: `<b>${root} is the root bridge.</b> As soon as a switch hears a better (lower) Bridge ID it stops claiming and relays the root's BPDUs instead. Note that the root was picked by <b>MAC address</b>, not because it's the best-placed or fastest switch, so admins choose it themselves with <code>spanning-tree vlan 1 root primary</code>. <b>Every active port on the root bridge is a designated port.</b>` },
    { focus: S, moves: others.map(n => ({ path: [root, n], label: 'cost 0', cls: 'bpdu' })), ports: withRP, stage: tbl(['Link speed', 'STP cost'], [['10 Gb/s', 2], ['1 Gb/s', 4], ['100 Mb/s', 19], ['10 Mb/s', 100]]) + calc,
      caption: `Every non-root switch now picks <b>one root port</b>: its port with the <b>lowest total cost</b> to the root. Each link adds a cost based on its speed. ${others.map(n => `${n}'s ${sh(R.rp[n].ifn)} costs ${R.rp[n].c}`).join(', ')}. Going the long way round costs more.` },
    { focus: [desDev, altDev], mark: { dev: altDev, kind: 'x' }, ports: R.roles, stage: `<ol class="xp-ol"><li>Lowest root Bridge ID (same root for both)</li><li>Lowest cost to the root: <b>${R.rc[desDev]} = ${R.rc[altDev]}</b>, a tie</li><li class="hot">Lowest sender Bridge ID: <b>${desDev}</b> (${mac(desDev)}) wins</li><li>Lowest port ID (priority.port number)</li></ol>`,
      caption: `One link is left: <b>${desDev}–${altDev}</b>. Only one end may forward onto it. Both switches are the same cost from the root, so the next tie-breaker decides: the <b>lower Bridge ID</b>. ${desDev} ${sh(desIf)} becomes <b>designated</b>; ${altDev} ${sh(altIf)} becomes an <b>alternate</b> port and <b>blocks</b> (amber light).` },
    { focus: all, moves: [{ path: ['PC1', 'S2', 'S1', 'S3', 'PC2'], label: 'broadcast' }, { path: [pcOf[desDev] || 'PC1', desDev, altDev], label: '✕ dropped', cls: 'bad' }], stage: '',
      caption: `The same broadcast again. It reaches every PC once, through the root. The copy arriving on ${altDev}'s <b>blocked</b> port is <b>discarded</b>. The active topology is now a loop-free <b>tree</b>. The blocked port still <b>listens to BPDUs</b>, ready to take over.` },
    { focus: [altDev], stage: preOut(stpShow(net, R, altDev), /Altn|Root FWD|Cost {8}\d/), caption: `On ${altDev}, <code>show spanning-tree</code> shows all of it: the root's address, its own cost to the root, which port leads there, and each port's <b>role</b> and <b>state</b>. Spot the <b>Altn BLK</b> line.` },
    { focus: all, stage: states, caption: 'How fast does a blocked port start forwarding? Classic STP waits through Listening and Learning (15 s each), and up to 20 s more to notice a failure: <b>30–50 seconds</b> of outage. <b>Rapid STP</b> negotiates directly between neighbours (proposal/agreement) and converges in about a second.' },
    { focus: [root, altDev, desDev], ports: converging, mark: { dev: altDev, kind: 'x' }, stage: states,
      caption: `💥 The ${root}–${altDev} cable fails. ${altDev} has lost its root port. With RSTP, its <b>alternate port</b> ${sh(altIf)} was already the planned backup: it becomes the new <b>root port</b> and moves through Learning (flashing) to Forwarding almost immediately. Classic 802.1D would wait up to 50 s.` },
    { focus: all, ports: R2.roles, moves: [{ path: [pcAlt, altDev, desDev, pcOther], label: 'traffic', cls: 'reply' }], mark: { dev: pcOther, kind: 'ok' },
      caption: `Traffic flows again, now through ${desDev}. When the cable is repaired, STP recalculates and blocks a port again. All of this happens automatically.` },
    { focus: [S[1], 'PC1'], ports: R.roles, mark: { dev: S[1], kind: 'shield' }, stage: tbl(['Feature', 'What it does', 'Use it on'], [['<b>PortFast</b>', 'Port goes straight to forwarding (no 30 s wait)', 'Access ports to PCs, printers, servers'], ['<b>BPDU Guard</b>', 'Err-disables a PortFast port if a BPDU arrives', 'The same edge ports'], ['<b>Root Guard</b>', 'Ignores a “better root” heard on that port', 'Ports facing switches you don\'t control']]),
      caption: 'Protect the edges. PCs can\'t cause loops, so <b>PortFast</b> lets them start working at once. If someone plugs a switch into that port, <b>BPDU Guard</b> shuts it down (err-disabled) before it can cause a loop or take over as root.' },
    Q(`Why was ${altDev} ${sh(altIf)} blocked, and not ${desDev} ${sh(desIf)}?`, [`Both are the same cost from the root, and ${desDev} has the lower Bridge ID`, `${altDev} is further from the PCs`, 'Gigabit ports always block first', 'STP picks one at random'], `Both are the same cost from the root, and ${desDev} has the lower Bridge ID`, 'Tie-breakers in order: lowest root ID, lowest root path cost, lowest sender Bridge ID, lowest port ID.', { focus: [desDev, altDev] }),
    Q('A link fails. Which version gets the alternate port forwarding fastest?', ['802.1D STP', 'PVST+', 'Rapid PVST+ (802.1w)', 'They are all the same'], 'Rapid PVST+ (802.1w)', 'RSTP pre-computes alternate ports and uses a proposal/agreement handshake, so it converges in about a second instead of 30–50 s.'),
    AP('Make <b>S2</b> the root bridge for VLAN 1 running <b>Rapid PVST+</b>. Then make Fa0/1 (PC1\'s port) an edge port protected by BPDU Guard, and check the result.', [
      L('S2(config)#', 'spanning-tree mode rapid-pvst', 'spanning-tree mode rapid-pvst'),
      L('S2(config)#', ['spanning-tree vlan 1 root primary', 'spanning-tree vlan 1 priority 24576', 'spanning-tree vlan 1 priority 4096', 'spanning-tree vlan 1 priority 0'], 'spanning-tree vlan 1 root primary'),
      L('S2(config)#', 'interface f0/1', 'interface f0/1'),
      L('S2(config-if)#', 'spanning-tree portfast', 'spanning-tree portfast'),
      L('S2(config-if)#', 'spanning-tree bpduguard enable', 'spanning-tree bpduguard enable'),
      L('S2(config-if)#', 'end', 'end'),
      L('S2#', ['show spanning-tree vlan 1', 'show spanning-tree'], 'show spanning-tree vlan 1'),
    ], '<code>root primary</code> lowers S2\'s priority (to 24576, or below the current root\'s), so its Bridge ID wins the next election. Fa0/1 now forwards immediately, and err-disables if a switch is ever plugged in there.'),
  ];
  return { title: 'Spanning Tree: stopping loops', steps };
}

// ======================= IPv6 =======================
const expand6 = a => { const [h, t] = a.split('::'); const H = h ? h.split(':') : []; const Tt = t !== undefined ? (t ? t.split(':') : []) : null; const parts = Tt ? [...H, ...Array(8 - H.length - Tt.length).fill('0'), ...Tt] : H; return parts.map(p => p.padStart(4, '0').toLowerCase()); };
export const compress6 = a => {
  const p = expand6(a).map(x => x.replace(/^0+(?=.)/, ''));
  let best = [-1, 0];
  for (let i = 0; i < 8;) { if (p[i] === '0') { let j = i; while (j < 8 && p[j] === '0') j++; if (j - i > best[1]) best = [i, j - i]; i = j; } else i++; }
  if (best[1] < 2) return p.join(':');
  return `${p.slice(0, best[0]).join(':')}::${p.slice(best[0] + best[1]).join(':')}`;
};
export const eui64 = m => { const h = m.replace(/[^0-9a-f]/gi, '').toLowerCase(); const x = (parseInt(h.slice(0, 2), 16) ^ 2).toString(16).padStart(2, '0') + h.slice(2, 6) + 'fffe' + h.slice(6); return [x.slice(0, 4), x.slice(4, 8), x.slice(8, 12), x.slice(12, 16)]; };
const solicited = addr => { const e = expand6(addr); return compress6(`ff02::1:ff${e[6].slice(2)}:${e[7]}`); };

export const V6_LAB = {
  id: 'x-v6', title: 'IPv6',
  devices: [
    { name: 'R1', kind: 'router', hostname: 'R1', x: 520, y: 90, config: 'interface g0/0/0\n no shutdown\ninterface g0/0/1\n no shutdown' },
    { name: 'S1', kind: 'switch', hostname: 'S1', x: 330, y: 320 },
    { name: 'PC1', kind: 'pc', x: 180, y: 560 },
    { name: 'PC2', kind: 'pc', x: 480, y: 560 },
    { name: 'Server1', kind: 'server', x: 820, y: 330, services: ['http'] },
  ],
  links: [['R1', 'g0/0/0', 'S1', 'g0/1'], ['S1', 'f0/1', 'PC1', 'f0'], ['S1', 'f0/2', 'PC2', 'f0'], ['R1', 'g0/0/1', 'Server1', 'f0']],
};

export function v6AddrExplainer() {
  const lab = { id: 'x-v6a', title: 'IPv6 addressing', devices: [], links: [] };
  const net = buildLab(lab);
  const scene = v6AddrScene(); scene.lab = lab; scene.net = net;
  return { lab, net, scene };
}
function v6AddrScene() {
  const full = ['2001', '0DB8', 'ACAD', '0001', '0000', '0000', '0000', '0010'];
  const hx = (arr, cls = () => '') => `<div class="v6-addr">${arr.map((h, i) => `<span class="hx ${cls(h, i)}" style="--i:${i}">${h}</span>`).join('<i>:</i>')}</div>`;
  const strip = h => { const m = /^(0*)(.+)$/.exec(h); const lead = m[1].length === 4 ? '000' : m[1]; const rest = m[1].length === 4 ? '0' : m[2]; return `<s>${lead}</s>${rest}`; };
  const mac = '0060.2F3A.07BC';
  const iid = eui64(mac);
  const lla = compress6('fe80::' + iid.join(':')), gua = compress6('2001:db8:acad:1:' + iid.join(':'));
  const steps = [
    { stage: `<div class="v6">${hx(full)}<div class="v6-bits"><span>8 hextets × 16 bits = <b>128 bits</b></span><span>(IPv4: 32 bits)</span></div><div class="v6-one">One hextet: ${code('0DB8')} = ${code('0000 1101 1011 1000')}</div></div>`,
      caption: 'An IPv6 address is <b>128 bits</b> long, written as <b>8 hextets</b> of 4 hexadecimal digits separated by colons. One hex digit = 4 bits, so one hextet = 16 bits. Full addresses are long, so there are two rules for shortening them.' },
    { stage: `<div class="v6"><div class="v6-addr strip">${full.map((h, i) => `<span class="hx" style="--i:${i}">${strip(h)}</span>`).join('<i>:</i>')}</div><div class="v6-res">→ ${code('2001:DB8:ACAD:1:0:0:0:10')}</div></div>`,
      caption: 'Rule 1: <b>leave out leading zeros</b> in any hextet. 0DB8 → DB8, 0001 → 1, 0000 → 0. Only <i>leading</i> zeros go: in 0010 the trailing zero stays (10, not 1).' },
    { stage: `<div class="v6">${hx(['2001', 'DB8', 'ACAD', '1', '0', '0', '0', '10'], (h, i) => (i >= 4 && i <= 6 ? 'z' : ''))}<div class="v6-res big">→ ${code('2001:DB8:ACAD:1::10')}</div></div>`,
      caption: 'Rule 2: replace <b>one</b> run of consecutive all-zero hextets with a <b>double colon ::</b>. Only once per address: with two, you couldn\'t tell how many zero hextets each one stands for. If there are two runs, shorten the longer one.' },
    Q('Which of these is <b>not</b> a valid way to write 2001:0DB8:0000:0000:0001:0000:0000:0001?', ['2001:db8::1:0:0:1', '2001:db8:0:0:1::1', '2001:db8::1::1', '2001:0db8:0:0:1:0:0:1'], '2001:db8::1::1', ':: may appear only once. With two, the zero hextets could be split 1+3, 2+2 or 3+1.'),
    { stage: `<div class="v6-split"><span class="g" style="--w:48">Global routing prefix<i>/48 from your ISP</i></span><span class="s" style="--w:16">Subnet ID<i>16 bits</i></span><span class="iid" style="--w:64">Interface ID<i>64 bits</i></span></div><div class="v6-res">${code('2001:DB8:ACAD')} : ${code('0001')} : ${code('0000:0000:0000:0010')}</div>`,
      caption: 'A typical <b>global unicast</b> address: the provider assigns a <b>/48 routing prefix</b>, you use the next <b>16 bits to number your subnets</b> (65,536 of them), and the last <b>64 bits identify the interface</b>. Every LAN is a <b>/64</b>.' },
    { stage: tbl(['Type', 'Prefix', 'Example / use'], [['Global unicast (GUA)', code('2000::/3'), 'Public and routable, like a public IPv4 address'], ['Link-local (LLA)', code('FE80::/10'), 'Every IPv6 interface has one; never routed; used by NDP and as next hop'], ['Unique local (ULA)', code('FC00::/7'), 'Private, like 10.0.0.0/8 (in practice FD00::/8)'], ['Multicast', code('FF00::/8'), 'FF02::1 all nodes · FF02::2 all routers'], ['Loopback', code('::1/128'), 'Like 127.0.0.1'], ['Unspecified', code('::/128'), 'No address yet (like 0.0.0.0)']]),
      caption: 'Know these prefixes for the exam. And notice that <b>IPv6 has no broadcast</b>: multicast does that job, so a host only listens to groups it belongs to.' },
    { stage: `<div class="eui">
        <div class="eu" style="--k:0"><b>MAC</b>${code('00 60 2F')} ${code('3A 07 BC')}</div>
        <div class="eu" style="--k:1"><b>Split + FFFE</b>${code('00 60 2F')} <span class="ins-ff">FF FE</span> ${code('3A 07 BC')}</div>
        <div class="eu" style="--k:2"><b>Flip bit 7</b>${code('00')} = 0000 00<u>0</u>0 → 0000 00<u>1</u>0 = ${code('02')}</div>
        <div class="eu res" style="--k:3"><b>Interface ID</b>${code(iid.join(':').toUpperCase())}</div></div>`,
      caption: `<b>EUI-64</b>: a device can build its own 64-bit interface ID from its 48-bit MAC address (${code(mac)}). Split the MAC in half, insert <b>FFFE</b> in the middle, and flip the 7th bit of the first byte (the universal/local bit).` },
    { stage: `<div class="v6-build"><div><span class="pfx">FE80::</span> + <span class="iidc">${iid.join(':')}</span> = ${code(lla)}<i>link-local: created on its own, straight away</i></div><div><span class="pfx">2001:DB8:ACAD:1::/64</span> + <span class="iidc">${iid.join(':')}</span> = ${code(gua)}<i>global: prefix learned from the router (SLAAC)</i></div></div>`,
      caption: 'The same interface ID builds both addresses. The <b>link-local</b> address exists as soon as IPv6 is enabled. The <b>global</b> address combines the network\'s /64 prefix with it. (Windows normally uses a <b>random</b> interface ID instead of EUI-64, for privacy.)' },
    Q('What is the EUI-64 interface ID for MAC address 001B.4F12.3456?', ['001B:4FFF:FE12:3456', '021B:4FFF:FE12:3456', '021B:4FFE:FF12:3456', '021B:4F12:FFFE:3456'], '021B:4FFF:FE12:3456', 'Insert FFFE between 001B4F and 123456, then flip bit 7 of the first byte: 00 → 02.'),
    Q('IPv4 uses broadcast to reach every host on a LAN. What does IPv6 use?', ['Anycast', 'Multicast, e.g. FF02::1 (all nodes)', 'Broadcast to FFFF::', 'Unicast to each host'], 'Multicast, e.g. FF02::1 (all nodes)', 'IPv6 has no broadcast. FF02::1 reaches all nodes on the link, and FF02::2 all routers.'),
    AP('On <b>R1</b>: enable IPv6 routing, give Gi0/0/1 an <b>EUI-64</b> address in 2001:db8:acad:2::/64 plus the link-local address fe80::1, then add an IPv6 <b>default route</b> via 2001:db8:acad:3::2.', [
      L('R1(config)#', 'ipv6 unicast-routing', 'ipv6 unicast-routing'),
      L('R1(config)#', 'interface g0/0/1', 'interface g0/0/1'),
      L('R1(config-if)#', 'ipv6 address 2001:db8:acad:2::/64 eui-64', 'ipv6 address 2001:db8:acad:2::/64 eui-64'),
      L('R1(config-if)#', 'ipv6 address fe80::1 link-local', 'ipv6 address fe80::1 link-local'),
      L('R1(config-if)#', 'exit', 'exit'),
      L('R1(config)#', 'ipv6 route ::/0 2001:db8:acad:3::2', 'ipv6 route ::/0 2001:db8:acad:3::2'),
    ], '<code>eui-64</code> fills in the interface ID from the port\'s MAC. A manual link-local like fe80::1 makes the gateway easy to remember. <code>::/0</code> is the IPv6 default route.'),
  ];
  return { title: 'IPv6 addresses', diagram: true, steps };
}

export function slaacExplainer() { return own(V6_LAB, (lab, net) => slaacScene(net)); }
function slaacScene(net) {
  const m1 = net.devs.PC1.ifaces.FastEthernet0.mac, m2 = net.devs.PC2.ifaces.FastEthernet0.mac;
  const iid1 = eui64(m1), iid2 = eui64(m2);
  const lla1 = compress6('fe80::' + iid1.join(':')), gua1 = compress6('2001:db8:acad:1:' + iid1.join(':'));
  const lla2 = compress6('fe80::' + iid2.join(':')), gua2 = compress6('2001:db8:acad:1:' + iid2.join(':'));
  const sn1 = solicited(lla1), r1mac = net.devs.R1.ifaces['GigabitEthernet0/0/0'].mac;
  const G = '#8fe0ae', A = '#f0b463', B = '#c3c8cd'; // text on the always-black monitors: ready, waiting, plain
  const fixed = {
    PC2: { sub: gua2, lines: [['IPv6', gua2, G], ['Link-local', lla2, B], ['Gateway', 'fe80::1', B]] },
    Server1: { sub: '2001:db8:acad:2::10', lines: [['IPv6', '2001:db8:acad:2::10/64', G], ['Gateway', 'fe80::1', B]] },
    R1: { sub: 'fe80::1 · 2001:db8:acad:1::1' },
  };
  const pc1 = (lines, sub) => ({ ...fixed, PC1: { sub, lines } });
  const ping = ['C:\\> ping 2001:db8:acad:2::10', '', 'Pinging 2001:db8:acad:2::10 with 32 bytes of data:'];
  const pingOk = [...ping, 'Reply from 2001:db8:acad:2::10: time<1ms', 'Reply from 2001:db8:acad:2::10: time<1ms'];
  const ready = pc1([['IPv6', gua1, G], ['Link-local', lla1, B], ['Gateway', 'fe80::1', B]], gua1);
  const LAN = ['PC1', 'S1', 'R1', 'PC2'];
  const steps = [
    { focus: LAN, screens: pc1([['IPv6', 'none yet', A]], 'IPv6: starting'), caption: 'PC1 has just connected, with IPv6 enabled and nothing configured. Watch it configure itself with <b>no DHCP server</b>. That\'s <b>SLAAC</b> (Stateless Address Autoconfiguration), and it runs on <b>NDP</b>, the Neighbor Discovery Protocol (part of ICMPv6).' },
    { focus: ['PC1'], screens: pc1([['Link-local', lla1, A], ['state', 'tentative', A]], lla1), stage: `<div class="v6-build"><div><span class="pfx">FE80::</span> + <span class="iidc">${iid1.join(':')}</span> = ${code(lla1)}<i>interface ID by EUI-64 from MAC ${esc(m1)}</i></div></div>`,
      caption: `First PC1 creates a <b>link-local address</b> on its own: <code>FE80::</code> plus a 64-bit interface ID (here EUI-64 from its MAC). Link-local addresses only work on this link, but that's all PC1 needs to talk to the router.` },
    { focus: LAN, moves: [{ path: ['PC1', 'S1', 'R1'], label: 'NS (DAD)', cls: 'nd' }, { path: ['PC1', 'S1', 'PC2'], label: 'NS (DAD)', cls: 'nd' }], stage: '',
      caption: `<b>Duplicate Address Detection</b>: before using the address, PC1 sends a <b>Neighbor Solicitation</b> to its <b>solicited-node multicast</b> group ${code(sn1)} (FF02::1:FF + the address's last 24 bits): “Is anyone already using ${esc(lla1)}?” No answer means the address is unique.` },
    { focus: ['PC1', 'S1', 'R1'], screens: pc1([['Link-local', lla1, G], ['IPv6', 'waiting for a router…', A]], lla1), moves: [{ path: ['PC1', 'S1', 'R1'], label: 'RS → FF02::2', cls: 'nd' }],
      caption: 'Next comes a <b>Router Solicitation</b> (ICMPv6 type 133) to <code>FF02::2</code>, the <b>all-routers</b> group: “Any routers here? What network is this?”' },
    { focus: LAN, moves: [{ path: ['R1', 'S1', 'PC1'], label: 'RA', cls: 'nd' }, { path: ['R1', 'S1', 'PC2'], label: 'RA', cls: 'nd' }], stage: tbl(['Router Advertisement', 'Value'], [['Prefix', code('2001:db8:acad:1::/64')], ['Router (gateway)', `${code('fe80::1')} (its link-local source)`], ['Flags', 'M = 0, O = 0 → use SLAAC'], ['Router lifetime', '1800 s']]),
      caption: 'R1 answers with a <b>Router Advertisement</b> (type 134) to <code>FF02::1</code>, all nodes. Routers also send RAs on their own every 200 s or so. <b>A Cisco router only sends RAs after <code>ipv6 unicast-routing</code></b>, a classic exam trap.' },
    { focus: ['PC1'], screens: ready, mark: { dev: 'PC1', kind: 'ok' }, stage: `<div class="v6-build"><div><span class="pfx">2001:DB8:ACAD:1::/64</span> + <span class="iidc">${iid1.join(':')}</span> = ${code(gua1)}<i>global unicast address, built by PC1 itself</i></div></div>`,
      caption: `PC1 combines the <b>/64 prefix</b> from the RA with its interface ID: ${code(gua1)}. It runs DAD again for that address, and uses the RA's source, the router's <b>link-local</b> address <code>fe80::1</code>, as its <b>default gateway</b>.` },
    { focus: ['R1', 'PC1'], stage: tbl(['Method', 'RA flags', 'Address from', 'DNS etc. from', 'Router command'], [['SLAAC only', 'M=0 O=0', 'SLAAC', 'RA (RDNSS)', '(default)'], ['SLAAC + stateless DHCPv6', 'M=0 O=1', 'SLAAC', 'DHCPv6 server', code('ipv6 nd other-config-flag')], ['Stateful DHCPv6', 'M=1', 'DHCPv6 server', 'DHCPv6 server', code('ipv6 nd managed-config-flag')]]),
      caption: 'The RA\'s flags tell hosts which method to use. <b>Stateless</b> means no server keeps track of who has which address. Stateful DHCPv6 works like DHCP for IPv4, except the <b>default gateway still comes from the RA</b>.' },
    { focus: ['PC1', 'S1', 'R1'], screens: { ...ready, PC1: { ...ready.PC1, term: { title: 'Command Prompt', lines: ping } } }, moves: [{ path: ['PC1', 'S1', 'R1'], label: 'NS: who has fe80::1?', cls: 'nd' }],
      caption: `PC1 now pings Server1 (<code>2001:db8:acad:2::10</code>), which is on another network, so the packet goes to the gateway. IPv6 has <b>no ARP</b>. PC1 sends a <b>Neighbor Solicitation</b> to the router's solicited-node group ${code(solicited('fe80::1'))}: “fe80::1, what's your MAC?”` },
    { focus: ['PC1', 'S1', 'R1'], moves: [{ path: ['R1', 'S1', 'PC1'], label: 'NA', cls: 'nd' }], stage: tbl(['Neighbor cache (PC1)', 'MAC', 'State'], [[code('fe80::1'), code(r1mac), 'Reachable']], 0),
      caption: 'R1 replies with a <b>Neighbor Advertisement</b> (type 136, unicast) containing its MAC address. PC1 stores it in its <b>neighbor cache</b>, IPv6\'s ARP table (<code>show ipv6 neighbors</code> on a router).' },
    { focus: ['PC1', 'S1', 'R1', 'Server1'], moves: [{ path: ['PC1', 'S1', 'R1', 'Server1'], label: 'ICMPv6 Echo' }],
      caption: 'Now the echo request goes out: an IPv6 packet from ' + code(gua1) + ' to ' + code('2001:db8:acad:2::10') + ', inside an Ethernet frame addressed to R1\'s MAC. R1 routes it exactly like IPv4, using its IPv6 routing table.' },
    { focus: ['PC1', 'S1', 'R1', 'Server1'], screens: { ...ready, PC1: { ...ready.PC1, term: { title: 'Command Prompt', lines: pingOk } } }, moves: [{ path: ['Server1', 'R1', 'S1', 'PC1'], label: 'Echo Reply', cls: 'reply' }], mark: { dev: 'PC1', kind: 'ok' },
      caption: '✅ The reply comes back. PC1 went from nothing to full IPv6 connectivity, and nobody typed an address on it.' },
    { focus: null, stage: tbl(['NDP message', 'ICMPv6 type', 'Job'], [['Router Solicitation (RS)', 133, 'Host asks for routers (to FF02::2)'], ['Router Advertisement (RA)', 134, 'Router sends prefix, gateway and flags (to FF02::1)'], ['Neighbor Solicitation (NS)', 135, 'Address resolution (like ARP request) and DAD'], ['Neighbor Advertisement (NA)', 136, 'The answer to an NS: “here is my MAC”'], ['Redirect', 137, 'Router points a host to a better first hop']]),
      caption: 'The five <b>NDP</b> messages. RS/RA handle <b>router discovery</b> (and SLAAC); NS/NA handle <b>address resolution</b> and <b>duplicate address detection</b>.' },
    Q('A host wants to find the routers on its link. What does it send?', ['An ARP request to FFFF.FFFF.FFFF', 'A Router Solicitation to FF02::2', 'A Neighbor Advertisement to FF02::1', 'A DHCPv6 Solicit to FF02::1:2'], 'A Router Solicitation to FF02::2', 'RS (type 133) goes to the all-routers group FF02::2, and routers answer with an RA.'),
    Q('Which default gateway does a SLAAC host use?', ['The router\'s global unicast address', 'The router\'s link-local address (the RA\'s source)', 'FF02::2', 'It doesn\'t need one'], 'The router\'s link-local address (the RA\'s source)', 'The gateway is learned from the RA, whose source is the router\'s link-local address, here fe80::1.'),
    AP('Make <b>R1</b> advertise 2001:db8:acad:1::/64 on Gi0/0/0 so PCs can use SLAAC. Give it the link-local address fe80::1 and bring the port up, then verify.', [
      L('R1(config)#', 'ipv6 unicast-routing', 'ipv6 unicast-routing'),
      L('R1(config)#', 'interface g0/0/0', 'interface g0/0/0'),
      L('R1(config-if)#', 'ipv6 address 2001:db8:acad:1::1/64', 'ipv6 address 2001:db8:acad:1::1/64'),
      L('R1(config-if)#', 'ipv6 address fe80::1 link-local', 'ipv6 address fe80::1 link-local'),
      L('R1(config-if)#', 'no shutdown', 'no shutdown'),
      L('R1(config-if)#', 'end', 'end'),
      L('R1#', ['show ipv6 interface brief', 'show ipv6 interface g0/0/0'], 'show ipv6 interface brief'),
    ], 'With <code>ipv6 unicast-routing</code> on and a /64 on the port, R1 sends RAs, and every PC on that LAN gets an address and fe80::1 as its gateway.'),
  ];
  return { title: 'IPv6: SLAAC and Neighbor Discovery', steps };
}

// ======================= Wireless =======================
export const WLAN_LAB = {
  id: 'x-wlan', title: 'Wireless LAN',
  devices: [
    { name: 'R1', kind: 'router', hostname: 'R1', x: 150, y: 70, config: 'interface g0/0/0\n no shutdown' },
    { name: 'WLC1', kind: 'router', look: 'wlc', hostname: 'WLC1', model: 'AIR-CT3504', ports: ['g0/0/0', 'g0/0/1'], x: 860, y: 70, config: 'interface g0/0/0\n no shutdown' },
    { name: 'S1', kind: 'switch', hostname: 'S1', x: 500, y: 250, config: 'interface g0/1\n switchport mode trunk\ninterface g0/2\n switchport mode trunk\ninterface f0/1\n switchport mode access\n switchport access vlan 99\ninterface f0/2\n switchport mode access\n switchport access vlan 99\ninterface f0/3\n switchport mode access\n switchport access vlan 99' },
    { name: 'RADIUS', kind: 'server', ip: '192.168.99.50', x: 900, y: 330, services: ['radius'] },
    { name: 'AP1', kind: 'server', look: 'ap', ip: '192.168.99.11', x: 260, y: 440 },
    { name: 'AP2', kind: 'server', look: 'ap', ip: '192.168.99.12', x: 720, y: 470 },
    { name: 'Laptop1', kind: 'pc', look: 'laptop', ip: '192.168.10.21', gw: '192.168.10.1', ssid: 'CORP', x: 100, y: 660 },
    { name: 'Phone1', kind: 'pc', look: 'phone', ip: '192.168.10.22', gw: '192.168.10.1', ssid: 'CORP', x: 390, y: 680 },
    { name: 'Laptop2', kind: 'pc', look: 'laptop', ip: '192.168.20.31', gw: '192.168.20.1', ssid: 'GUEST', x: 820, y: 690 },
  ],
  links: [['R1', 'g0/0/0', 'S1', 'g0/1'], ['WLC1', 'g0/0/0', 'S1', 'g0/2'], ['S1', 'f0/1', 'AP1', 'f0'], ['S1', 'f0/2', 'AP2', 'f0'], ['S1', 'f0/3', 'RADIUS', 'f0']],
  air: [['AP1', 'Laptop1'], ['AP1', 'Phone1'], ['AP2', 'Laptop2']],
};
const ALL_W = WLAN_LAB.devices.map(d => d.name);

export function wlanExplainer() { return own(WLAN_LAB, () => wlanScene()); }
function wlanScene() {
  const steps = [
    { focus: ALL_W, stage: tbl(['Part', 'Job'], [['<b>Lightweight AP</b> (AP1, AP2)', 'The radios. Powered by <b>PoE</b> from the switch; useless without a controller'], ['<b>WLC</b> (WLC1)', 'Wireless LAN Controller: configures and manages every AP centrally'], ['<b>Switch</b> (S1)', 'Access ports for the APs, a trunk to the WLC and router'], ['<b>RADIUS server</b>', 'Checks usernames/passwords for WPA2/WPA3-Enterprise']]),
      caption: 'An enterprise wireless network. The cyan rings are the APs\' radio coverage, and the dashed lines show which AP each client is <b>associated</b> with. Wireless clients still end up on the <b>same wired network</b>: the AP is a bridge between radio (802.11) and Ethernet (802.3).' },
    { focus: ['AP1', 'AP2', 'S1', 'WLC1'], moves: [{ path: ['AP1', 'S1', 'WLC1'], label: 'CAPWAP Discovery', cls: 'capwap' }, { path: ['AP2', 'S1', 'WLC1'], label: 'CAPWAP Discovery', cls: 'capwap' }],
      caption: 'A lightweight AP boots (power from the switch over <b>PoE</b>), gets an IP address by DHCP, then looks for a controller: through DHCP <b>option 43</b>, the DNS name <code>CISCO-CAPWAP-CONTROLLER</code>, or a broadcast on its subnet.' },
    { focus: ['AP1', 'AP2', 'S1', 'WLC1'], moves: [{ path: ['WLC1', 'S1', 'AP1'], label: 'Join + config', cls: 'capwap' }, { path: ['WLC1', 'S1', 'AP2'], label: 'Join + config', cls: 'capwap' }], mark: { dev: 'WLC1', kind: 'wifi' },
      caption: 'The WLC accepts the <b>join</b> and pushes down everything the AP needs: firmware if it\'s outdated, the WLANs/SSIDs, channels and transmit power. You configure <b>once, on the WLC</b>, never AP by AP.' },
    { focus: ['AP1', 'AP2', 'S1', 'WLC1'], moves: [{ path: ['AP1', 'S1', 'WLC1'], label: 'control · UDP 5246', cls: 'capwap' }, { path: ['WLC1', 'S1', 'AP2'], label: 'data · UDP 5247', cls: 'capwap' }],
      stage: tbl(['The AP does (real-time)', 'The WLC does (management)'], [['Beacons and probe responses', 'Authentication and association'], ['ACKs and retransmissions', 'Roaming between APs'], ['Encrypting/decrypting frames', 'RF management: channels and power'], ['Queuing and prioritising', 'Security policy, QoS, client limits']]),
      caption: 'Each AP keeps two <b>CAPWAP</b> tunnels to the WLC: <b>control</b> (UDP <b>5246</b>, encrypted with DTLS) and <b>data</b> (UDP <b>5247</b>). The work is shared: this is the <b>split-MAC</b> architecture.' },
    { focus: ['Laptop1', 'AP1', 'S1', 'WLC1', 'R1'], moves: [{ path: ['Laptop1', 'AP1', 'S1', 'WLC1', 'S1', 'R1'], label: 'CORP → VLAN 10' }], moveOpts: { max: 5 },
      caption: 'Laptop1 is on SSID <b>CORP</b>. In <b>local mode</b> its traffic travels inside the CAPWAP tunnel to the WLC, which drops it onto <b>VLAN 10</b>: each WLAN maps to a VLAN interface on the WLC. That\'s why the WLC\'s switch port is a <b>trunk</b> (often a LAG/EtherChannel), while a lightweight AP\'s port is just an <b>access port</b>.' },
    { focus: ['Laptop2', 'AP2', 'S1', 'WLC1', 'R1'], moves: [{ path: ['Laptop2', 'AP2', 'S1', 'WLC1', 'S1', 'R1'], label: 'GUEST → VLAN 20', cls: 'reply' }], moveOpts: { max: 5 },
      caption: 'Laptop2 joined the <b>GUEST</b> SSID, which the WLC maps to <b>VLAN 20</b>: same APs, a different network, with its own ACLs. One AP can broadcast up to 16 SSIDs.' },
    { focus: ['Laptop2', 'AP2', 'S1', 'R1'], moves: [{ path: ['Laptop2', 'AP2', 'S1', 'R1'], label: 'switched locally', cls: 'reply' }],
      stage: tbl(['AP mode', 'What it does'], [['<b>Local</b>', 'Default: serves clients, tunnels data to the WLC'], ['<b>FlexConnect</b>', 'Branch offices: switches traffic locally, keeps working if the WAN link to the WLC fails'], ['<b>Monitor</b>', 'No clients: scans for rogue APs and intrusions'], ['<b>Sniffer</b>', 'Captures 802.11 frames for Wireshark'], ['<b>Bridge / Mesh</b>', 'AP-to-AP wireless backhaul'], ['<b>SE-Connect</b>', 'Spectrum analysis (finds non-Wi-Fi interference)']]),
      caption: 'In <b>FlexConnect</b> mode an AP (say, at a branch) switches client traffic <b>locally</b>, onto its own VLANs, instead of tunnelling it to a WLC far away. Its switch port must then be a <b>trunk</b>.' },
    { focus: null, stage: tbl(['Architecture', 'Where the brains are'], [['<b>Autonomous</b>', 'Each AP configured on its own (fine for one or two APs)'], ['<b>Controller-based</b>', 'Lightweight APs + a WLC (this network)'], ['<b>Cloud-based</b>', 'APs managed from the cloud, e.g. Meraki dashboard'], ['<b>Embedded</b>', 'Controller software runs on a Catalyst switch or the AP itself']]),
      caption: 'The four deployment models the exam expects you to compare. The more APs you have, the more a central controller pays off.' },
    Q('Which CAPWAP tunnel uses UDP port 5246?', ['Data', 'Control', 'Both', 'Neither: CAPWAP uses TCP'], 'Control', 'Control = UDP 5246 (DTLS-encrypted), data = UDP 5247.'),
    Q('A lightweight AP in <b>local</b> mode connects to the switch through which kind of port?', ['Access port', 'Trunk port', 'Routed port', 'Port-channel only'], 'Access port', 'All its client traffic is tunnelled to the WLC, so it needs only one VLAN. The WLC\'s port (and a FlexConnect AP\'s) is a trunk.'),
    AP('On <b>S1</b>: put AP1\'s port Fa0/1 in the AP management <b>VLAN 99</b> as an access port, and make Gi0/2 (to the WLC) a <b>trunk</b> carrying only VLANs 10, 20 and 99.', [
      L('S1(config)#', 'interface f0/1', 'interface f0/1'),
      L('S1(config-if)#', 'switchport mode access', 'switchport mode access'),
      L('S1(config-if)#', 'switchport access vlan 99', 'switchport access vlan 99'),
      L('S1(config-if)#', 'interface g0/2', 'interface g0/2'),
      L('S1(config-if)#', 'switchport mode trunk', 'switchport mode trunk'),
      L('S1(config-if)#', 'switchport trunk allowed vlan 10,20,99', 'switchport trunk allowed vlan 10,20,99'),
    ], 'The AP only needs its management VLAN, because client traffic rides inside CAPWAP. The WLC needs every WLAN\'s VLAN, so its link is a trunk.'),
  ];
  return { title: 'Wireless LANs: APs, WLC and CAPWAP', steps };
}

export function wifiJoinExplainer() { return own(WLAN_LAB, () => wifiJoinScene()); }
function wifiJoinScene() {
  const ch = n => 2412 + 5 * (n - 1);
  const X = f => 14 + (f - 2399) / (2485 - 2399) * 332;
  const chans = `<svg class="chan" viewBox="0 0 360 140" role="img" aria-label="2.4 GHz channels 1 to 11; only 1, 6 and 11 do not overlap">
    ${Array.from({ length: 11 }, (_, k) => k + 1).map(n => { const c = ch(n), x1 = X(c - 11), x2 = X(c + 11), xc = X(c); const hot = [1, 6, 11].includes(n); return `<path class="${hot ? 'hot c' + n : ''}" style="--k:${n}" d="M${x1} 112 Q${xc} ${hot ? -8 : 14} ${x2} 112"/><text x="${xc}" y="130" class="${hot ? 'hot' : ''}">${n}</text>`; }).join('')}
    <line x1="10" y1="112" x2="350" y2="112"/></svg>`;
  const hs = k => `<div class="hs">${[['AP → client', 'Message 1: ANonce (AP\'s random number)'], ['client → AP', 'Message 2: SNonce + MIC. The client can now derive the PTK'], ['AP → client', 'Message 3: GTK (group key) + MIC. The AP proves it knows the PMK'], ['client → AP', 'Message 4: ACK. Both install the keys']].map(([d, t], i) => `<div class="hs-r ${i === k ? 'cur' : i < k ? 'done' : ''} ${i % 2 ? 'up' : 'dn'}"><b>${d}</b><span>${t}</span></div>`).join('')}<p class="muted">PMK = passphrase + SSID. The PTK mixes in both nonces and both MAC addresses. <b>The passphrase itself is never sent.</b></p></div>`;
  const C = ['Laptop1', 'AP1'];
  const term = lines => ({ Laptop1: { term: { title: 'Wi-Fi', lines } } });
  const steps = [
    { focus: ['AP1', 'AP2', 'Laptop1', 'Phone1', 'Laptop2'], stage: chans,
      caption: 'Wi-Fi uses radio bands. <b>2.4 GHz</b> has longer range, but its channels are 22 MHz wide and only 5 MHz apart, so they overlap: only <b>1, 6 and 11</b> don\'t. <b>5 GHz</b> has many non-overlapping 20 MHz channels (which can be bonded to 40/80/160 MHz) but shorter range. Wi-Fi 6E adds <b>6 GHz</b>.' },
    { focus: null, stage: tbl(['Standard', 'Name', 'Band', 'Max rate'], [['802.11b', '', '2.4 GHz', '11 Mb/s'], ['802.11a', '', '5 GHz', '54 Mb/s'], ['802.11g', '', '2.4 GHz', '54 Mb/s'], ['802.11n', 'Wi-Fi 4', '2.4 + 5 GHz', '600 Mb/s'], ['802.11ac', 'Wi-Fi 5', '5 GHz', '~6.9 Gb/s'], ['802.11ax', 'Wi-Fi 6 / 6E', '2.4, 5 (+6) GHz', '~9.6 Gb/s']]),
      caption: 'The 802.11 generations. Wi-Fi is <b>half-duplex</b> and shared: all clients on a channel take turns using <b>CSMA/CA</b> (collision <i>avoidance</i>, with ACKs), because a radio can\'t detect collisions while transmitting.' },
    { focus: ['AP1', 'AP2', 'Laptop1', 'Phone1', 'Laptop2'], moves: [{ path: ['AP1', 'Laptop1'], label: 'Beacon: CORP', cls: 'wifi' }, { path: ['AP1', 'Phone1'], label: 'Beacon: CORP', cls: 'wifi' }, { path: ['AP2', 'Laptop2'], label: 'Beacon: GUEST', cls: 'wifi' }], screens: term(['Wi-Fi networks:', '  CORP     WPA2 ▂▄▆█', '  GUEST    WPA2 ▂▄▆_']),
      caption: 'An AP announces each WLAN in <b>beacons</b>, about 10 times a second: the SSID, supported rates and security type. The <b>BSSID</b> is the AP radio\'s MAC address. One AP and its clients form a <b>BSS</b>; several APs sharing an SSID form an <b>ESS</b>, which lets clients <b>roam</b>.' },
    { focus: C, moves: [{ path: ['Laptop1', 'AP1'], label: 'Probe Request', cls: 'wifi' }], screens: term(['Connecting to CORP…']),
      caption: 'Laptop1 can also ask directly (active scanning) with a <b>Probe Request</b>: “Is CORP here?”' },
    { focus: C, moves: [{ path: ['AP1', 'Laptop1'], label: 'Probe Response', cls: 'wifi' }],
      caption: 'AP1 answers with a <b>Probe Response</b>, which carries the same information as a beacon. Laptop1 picks the AP with the best signal.' },
    { focus: C, moves: [{ path: ['Laptop1', 'AP1'], label: 'Auth + Assoc Request', cls: 'wifi' }],
      caption: '802.11 <b>authentication</b> (open system, a formality kept for historical reasons) then an <b>Association Request</b>: “I want to join CORP, with these rates and this security.”' },
    { focus: C, moves: [{ path: ['AP1', 'Laptop1'], label: 'Assoc Response · AID 1', cls: 'wifi' }], screens: term(['Connecting to CORP…', 'Associated with AP1', 'Checking the security key…']),
      caption: 'The <b>Association Response</b> gives Laptop1 an association ID. It\'s connected at the radio level, but with WPA2/WPA3 <b>no data flows yet</b>: first both sides must prove they know the key.' },
    { focus: C, stage: hs(0), moves: [{ path: ['AP1', 'Laptop1'], label: 'EAPOL 1/4', cls: 'eap' }], caption: '<b>WPA2-Personal</b>: the <b>4-way handshake</b>. AP1 sends a random number, the <b>ANonce</b>.' },
    { focus: C, stage: hs(1), moves: [{ path: ['Laptop1', 'AP1'], label: 'EAPOL 2/4', cls: 'eap' }], caption: 'Laptop1 sends its own <b>SNonce</b> and a <b>MIC</b> (a checksum made with the derived key). AP1 can now work out the same key and verify the MIC.' },
    { focus: C, stage: hs(2), moves: [{ path: ['AP1', 'Laptop1'], label: 'EAPOL 3/4', cls: 'eap' }], caption: 'AP1 sends the <b>group key (GTK)</b> used for broadcasts and multicasts, protected by the new pairwise key.' },
    { focus: C, stage: hs(3), moves: [{ path: ['Laptop1', 'AP1'], label: 'EAPOL 4/4', cls: 'eap' }], mark: { dev: 'Laptop1', kind: 'lock' }, screens: term(['Connected to CORP', 'Security: WPA2-Personal (AES)', 'IPv4 Address: 192.168.10.21']),
      caption: '✅ Keys installed. From here on every frame is encrypted with <b>AES-CCMP</b>. Both sides proved they know the passphrase without ever sending it.' },
    { focus: ['Laptop1', 'AP1', 'S1', 'WLC1', 'RADIUS'], moves: [{ path: ['Laptop1', 'AP1', 'S1', 'WLC1', 'S1', 'RADIUS'], label: 'EAP → RADIUS', cls: 'eap' }], moveOpts: { max: 5 },
      stage: tbl(['802.1X role', 'Here'], [['Supplicant (the client)', 'Laptop1'], ['Authenticator (passes EAP along)', 'AP1 / WLC1'], ['Authentication server', 'RADIUS (e.g. Cisco ISE)']]),
      caption: 'In <b>WPA2/WPA3-Enterprise</b> there\'s no shared passphrase. Each user logs in with their own credentials using <b>802.1X/EAP</b>. The WLC relays the EAP exchange to a <b>RADIUS</b> server, which checks it against the user database.' },
    { focus: ['Laptop1', 'AP1', 'S1', 'WLC1', 'RADIUS'], moves: [{ path: ['RADIUS', 'S1', 'WLC1', 'S1', 'AP1', 'Laptop1'], label: 'Access-Accept + keys', cls: 'reply' }], moveOpts: { max: 5 },
      caption: '<b>Access-Accept</b>: RADIUS approves the user, and both sides end up with a unique key for that user, followed by the same 4-way handshake. One person leaving means disabling one account, not changing everyone\'s passphrase.' },
    { focus: null, stage: tbl(['', 'Encryption', 'Authentication', 'Verdict'], [['WEP', 'RC4', 'shared key', '❌ broken: never use'], ['WPA', 'TKIP', 'PSK or 802.1X', '⚠ deprecated'], ['WPA2', '<b>AES-CCMP</b>', 'PSK or 802.1X', '✔ minimum today'], ['WPA3', '<b>AES-GCMP</b>', '<b>SAE</b> or 802.1X (192-bit)', '✔✔ best']]),
      caption: '<b>WPA3</b> replaces the pre-shared-key exchange with <b>SAE</b> (Simultaneous Authentication of Equals), so a captured handshake can\'t be cracked offline by guessing passwords. It also requires <b>Protected Management Frames</b>, and adds <b>Enhanced Open</b> (OWE) encryption for open guest networks.' },
    Q('Which three 2.4 GHz channels don\'t overlap?', ['1, 5, 9', '1, 6, 11', '2, 7, 12', '1, 2, 3'], '1, 6, 11', 'Channels are 22 MHz wide and 5 MHz apart, so you need 5 channels of separation: 1, 6 and 11.'),
    Q('What does WPA3-Personal use instead of WPA2\'s pre-shared-key handshake?', ['TKIP', 'SAE', 'WEP', 'EAP-TLS'], 'SAE', 'SAE (Simultaneous Authentication of Equals) protects against offline dictionary attacks.'),
    { caption: 'On the exam you configure WLANs in the WLC\'s <b>web GUI</b>. Try it:', stage: '', form: {
      menu: 'WLANs', title: 'WLANs > New / Edit  \'CORP\'',
      task: 'On WLC1, create <b>WLAN ID 2</b> for staff: profile name and SSID <b>CORP</b>, mapped to the VLAN 10 interface <b>vlan0010</b>, secured with <b>WPA2 + AES</b> and a <b>PSK</b> of <code>Cisco12345</code> (ASCII). Enable it.',
      sections: [
        { name: 'General', fields: [
          { k: 'type', label: 'Type', type: 'select', opts: ['WLAN', 'Remote LAN', 'Guest LAN'], a: 'WLAN', hint: 'a normal wireless LAN' },
          { k: 'prof', label: 'Profile Name', a: 'CORP', hint: 'CORP' },
          { k: 'ssid', label: 'SSID', a: 'CORP', hint: 'SSIDs are case-sensitive' },
          { k: 'id', label: 'ID', type: 'select', opts: ['1', '2', '3', '4', '5'], a: '2', hint: 'WLAN ID 2' },
          { k: 'status', label: 'Status', type: 'check', text: 'Enabled', a: true, hint: 'tick Enabled' },
          { k: 'ifc', label: 'Interface / Interface Group', type: 'select', opts: ['management', 'vlan0010', 'vlan0020', 'virtual'], a: 'vlan0010', hint: 'the VLAN 10 dynamic interface' },
        ] },
        { name: 'Security > Layer 2', fields: [
          { k: 'l2', label: 'Layer 2 Security', type: 'select', opts: ['None', 'WPA+WPA2', 'Static WEP', '802.1X'], a: 'WPA+WPA2', hint: 'WPA+WPA2' },
          { k: 'pol', label: 'WPA2 Policy', type: 'check', text: 'WPA2', a: true, hint: 'tick WPA2' },
          { k: 'enc', label: 'WPA2 Encryption', type: 'select', opts: ['AES', 'TKIP'], a: 'AES', hint: 'AES' },
          { k: 'akm', label: 'Auth Key Mgmt', type: 'select', opts: ['802.1X', 'PSK', 'CCKM', 'FT PSK'], a: 'PSK', hint: 'PSK (pre-shared key)' },
          { k: 'fmt', label: 'PSK Format', type: 'select', opts: ['ascii', 'hex'], a: 'ascii', hint: 'ascii' },
          { k: 'psk', label: 'Pre-shared key', a: 'Cisco12345', hint: 'Cisco12345 (8–63 characters)' },
        ] },
      ],
      why: 'CORP now broadcasts from every AP that joined WLC1. Clients that know the key land in VLAN 10, encrypted with AES.' } },
  ];
  return { title: 'Joining Wi-Fi: 802.11, WPA2/WPA3 and 802.1X', steps };
}
