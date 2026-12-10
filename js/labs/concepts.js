// Concept popups: what happens "inside" the network when you configure or check something.
// Each scene is built from the lab's live state, so the numbers on screen are the ones in your lab.
import { n2ip, ip2n, netOf, lenToMask, maskLen, sameNet } from '../sim/ip.js';
import { shortIf, ifaceSort, isSub, parentOf } from '../sim/model.js';
import { aclMatch } from '../sim/engine.js';
import { aclEntryText, runningConfig } from '../sim/show.js';
import { esc, shuffle } from '../util.js';
import { devPath } from './anim.js';
import { stpExplainer, v6AddrExplainer, slaacExplainer, wlanExplainer } from './explainers.js';

// ---------- small helpers ----------
const ip = n => (n == null ? '—' : n2ip(n));
const code = t => `<code>${esc(t)}</code>`;
const sh = n => shortIf(n);
const S = (caption, stage, x = {}) => ({ caption, stage, ...x });
const ok = b => (b ? '<span class="cx-ok">✓</span>' : '<span class="cx-bad">✗</span>');
function Q(q, right, wrong, why) {
  const opts = shuffle([right, ...[...new Set(wrong)].filter(w => w !== right).slice(0, 3)]);
  return { caption: 'Check yourself before moving on.', stage: '', quiz: { q, opts, a: opts.indexOf(right), why } };
}
function tbl(head, rows, cls = []) {
  return `<table class="cx-t"><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>${rows.map((r, k) => `<tr class="${cls[k] || ''}" style="--k:${k}">${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`;
}
const card = (title, body, cls = '') => `<div class="cx-card ${cls}"><b>${title}</b><div>${body}</div></div>`;
const hosts = net => Object.values(net.devs).filter(d => d.kind === 'pc' || d.kind === 'server')
  .map(d => ({ name: d.name, ip: d.ifaces[Object.keys(d.ifaces)[0]]?.ip })).filter(h => h.ip != null);
function ownerOf(net, ipn) {
  for (const d of Object.values(net.devs)) for (const [n, i] of Object.entries(d.ifaces)) if (i.ip === ipn) return { d, n };
  return null;
}
const nameOf = (net, ipn) => { const o = ownerOf(net, ipn); return o ? o.d.name : n2ip(ipn); };
const ipIfs = d => Object.keys(d.ifaces).filter(n => d.ifaces[n].ip != null).sort(ifaceSort);
const outIf = (net, dn, dst) => net.lookup(dn, dst)?.hops?.[0]?.ifn ?? null;
const bitsOf = n => Array.from({ length: 32 }, (_, k) => (n >>> (31 - k)) & 1);

function wildWords(addr, wild) {
  if (wild === 0) return `exactly ${n2ip(addr)} (same as <code>host</code>)`;
  if (wild >>> 0 === 0xFFFFFFFF) return 'any address at all (same as <code>any</code>)';
  const x = (wild >>> 0) + 1;
  if ((x & (x - 1)) === 0) return `every address in <b>${n2ip((addr & ~wild) >>> 0)}/${32 - Math.log2(x)}</b>`;
  return 'a non-contiguous pattern (only the 0 bits are checked)';
}
function wildGrid(addr, wild, tests = []) {
  const A = bitsOf(addr), W = bitsOf(wild);
  const row = (label, bits, cl, k0) => `<div class="wg-r" style="--k:${k0}"><span class="wg-l">${label}</span><span class="wg-b">${bits.map((x, k) => `${k && k % 8 === 0 ? '<s></s>' : ''}<i class="${cl(k)}">${x}</i>`).join('')}</span></div>`;
  let h = row(`Address <b>${n2ip(addr)}</b>`, A, k => (W[k] ? 'ig' : 'mm'), 0) + row(`Wildcard <b>${n2ip(wild)}</b>`, W, k => (W[k] ? 'ig' : 'mm'), 1);
  tests.forEach((t, j) => { const T = bitsOf(t.ip); const m = T.every((b, k) => W[k] || b === A[k]); h += row(`${ok(m)} ${esc(t.label)} <b>${n2ip(t.ip)}</b>`, T, k => (W[k] ? 'ig' : T[k] === A[k] ? 'ok' : 'bad'), j + 2); });
  return `<div class="wg">${h}</div><p class="wg-key"><i class="mm">0</i> wildcard bit 0 = must match · <i class="ig">1</i> wildcard bit 1 = ignore · <i class="ok">1</i> same · <i class="bad">1</i> different</p>`;
}
const wildMatches = (addr, wild, x) => ((x & ~wild) >>> 0) === ((addr & ~wild) >>> 0);

// ---------- IOS modes ----------
function modesScene(d, sess) {
  const h = d.hostname, p = sess?.promptText?.() || '';
  const cur = p.endsWith('>') ? 0 : p.includes('(config)') ? 2 : p.includes('(config-') ? 3 : 1;
  const M = [
    ['User EXEC', `${h}>`, 'Look only: basic show commands and ping. Nothing can be changed.', '<code>enable</code> ↓'],
    ['Privileged EXEC', `${h}#`, 'Every show command, plus copy, reload, clear and debug.', '<code>configure terminal</code> ↓ · <code>disable</code> ↑'],
    ['Global configuration', `${h}(config)#`, 'Settings for the whole device: hostname, passwords, routes, ACLs, NAT.', '<code>interface</code> / <code>line</code> / <code>router</code> ↓ · <code>exit</code> ↑'],
    ['Sub-configuration', `${h}(config-if)#, (config-line)#, (config-router)#`, 'Settings for one interface, line or routing process.', '<code>exit</code> ↑ one level · <code>end</code> or Ctrl+Z → straight back to #'],
  ];
  const lad = hot => `<div class="cx-ladder">${M.map((m, k) => `<div class="cx-step ${k === hot ? 'hot' : ''}" style="--k:${k}"><div><b>${m[0]}</b> ${code(m[1])}${k === cur ? ' <span class="pill">you are here</span>' : ''}</div><div class="muted">${m[2]}</div><div class="cx-move">${m[3]}</div></div>`).join('')}</div>`;
  return { title: 'IOS command modes', diagram: true, steps: [
    S(`IOS is a ladder of <b>modes</b>. Each step down unlocks more power, and the <b>prompt</b> always tells you where you are. You're in <b>${M[cur][0]}</b>.`, lad(cur)),
    S(`<b>User EXEC</b> (${code(h + '>')}) is where you land after logging in: look, don't touch. ${code('enable')} moves you down to privileged mode (and asks for the enable secret if one is set).`, lad(0)),
    S(`<b>Privileged EXEC</b> (${code(h + '#')}) runs every <code>show</code>, plus <code>copy</code>, <code>reload</code> and <code>clear</code>. It still doesn't change settings; for that you enter configuration mode.`, lad(1)),
    S(`<b>Global configuration</b> changes the whole device. Each command takes effect <b>immediately</b> in the running-config (RAM). It's lost on reload unless you save it.`, lad(2)),
    S(`<b>Sub-modes</b> configure one thing: ${code('interface g0/0')} → (config-if), ${code('line vty 0 4')} → (config-line), ${code('router ospf 1')} → (config-router).`, lad(3)),
    S(`Moving back up: ${code('exit')} goes up one level, ${code('end')} or Ctrl+Z jumps straight to privileged EXEC. Need a <code>show</code> while configuring? Put ${code('do')} in front: ${code('do show ip interface brief')}.`, lad(cur)),
    Q(`You're at ${code(h + '(config-if)#')}. Which command takes you <b>straight</b> back to ${code(h + '#')}?`, code('end'), [code('exit'), code('disable'), code('logout')], '<code>exit</code> only climbs one level, to (config)#. <code>end</code> (or Ctrl+Z) goes all the way back to privileged EXEC.'),
  ] };
}

// ---------- passwords ----------
function pwScene(net, d) {
  const cfg = runningConfig(net, d).split('\n');
  const keep = []; let inLine = false;
  for (const raw of cfg) {
    const l = raw.trim();
    if (/^line (con|vty|aux)/.test(l)) { inLine = true; keep.push(l); continue; }
    if (!raw.startsWith(' ')) inLine = false;
    if (/^(enable (secret|password)|service password-encryption|username )/.test(l) || (inLine && /^(password|login)/.test(l))) keep.push(l);
  }
  const note = l => /^enable secret/.test(l) ? '🔒 hashed (type 5): one-way, safe'
    : /^username \S+ .*secret/.test(l) ? '🔒 hashed'
      : /(^| )password 7 /.test(l) ? '⚠ type 7: only scrambled, decoded in seconds'
        : /(^| )password /.test(l) ? '❌ plain text: anyone who sees the config sees it'
          : /^login local/.test(l) ? 'ask for a username + password from the local list'
            : /^login/.test(l) ? 'actually ask for the line password'
              : /^service password-encryption/.test(l) ? 'scramble plain-text passwords into type 7'
                : /^line con/.test(l) ? 'console port: physical cable' : /^line vty/.test(l) ? 'VTY: remote Telnet/SSH' : '';
  const box = `<div class="cx-cfg">${keep.length ? keep.map((l, k) => `<div style="--k:${k}" class="${/^line/.test(l) ? 'hd' : ''}"><code>${esc(l)}</code><span>${note(l)}</span></div>`).join('') : '<div class="muted">No passwords set yet: anyone with a cable gets full control.</div>'}</div>`;
  const con = d.lines.con, vty = d.lines.vty;
  return { title: `Protecting access to ${d.hostname}`, diagram: true, steps: [
    S(`There are several ways into ${d.hostname}, and each needs its own lock: the <b>console</b> (a cable plugged in), <b>VTY</b> lines (remote Telnet/SSH) and <b>privileged mode</b> (${code('enable')}). Here's what ${d.hostname} has now:`, box),
    S(`Privileged mode can use ${code('enable password')} or ${code('enable secret')}. The secret is stored as a <b>hash</b> and can't be reversed. If both exist, <b>only the secret works</b>.`,
      tbl(['Command', 'Stored as', 'Safe?'], [[code('enable password cisco'), 'plain text (type 7 with encryption)', ok(false)], [code('enable secret class'), 'MD5 hash (type 5)', ok(true)]], ['', 'win'])),
    S(`A line password does nothing on its own. ${code('login')} tells the line to <b>ask</b> for it (${code('login local')} asks for a username and password instead). On ${d.hostname}: console ${con.password || con.login === 'local' ? 'has a password' : 'has <b>no</b> password'}${con.login ? ' and asks for it' : ', and <b>login</b> is not set'}; VTY ${vty.login ? 'asks for a login' : 'has no login yet'}.`,
      tbl(['Line', 'Password set?', 'login?', 'Result'], [
        ['Console', ok(!!con.password), ok(!!con.login), con.login ? 'password required' : 'no password asked'],
        ['VTY (Telnet/SSH)', ok(!!vty.password || vty.login === 'local'), ok(!!vty.login), vty.login ? 'login required' : 'remote access refused (no login set)'],
      ])),
    S(`${code('service password-encryption')} scrambles every plain-text password into <b>type 7</b>. It only stops someone reading over your shoulder; type 7 is easy to decode. It doesn't change the enable secret, which is already hashed.`, box),
    Q('Both <code>enable password cisco</code> and <code>enable secret class</code> are configured. What do you type at the enable prompt?', code('class'), [code('cisco'), 'Either one works', 'Neither: they cancel out'], 'The enable secret always takes priority; the enable password is ignored.'),
  ] };
}

// ---------- saving ----------
function saveScene(d) {
  const mem = (cls, t, sub, body) => `<div class="cx-mem ${cls}"><b>${t}</b><span>${sub}</span><div>${body}</div></div>`;
  const st = arrow => `<div class="cx-mems">${mem('ram', 'running-config', 'RAM: what the device is using right now', 'every command you type lands here instantly')}<div class="cx-arrow ${arrow}">${arrow === 'boot' ? '◀ boot' : 'copy ▶'}</div>${mem('nvram', 'startup-config', 'NVRAM: survives power-off', 'loaded into RAM when the device boots')}</div>`;
  return { title: 'Saving the configuration', diagram: true, steps: [
    S(`Every command changes the <b>running-config</b> in RAM straight away. RAM is wiped when the power goes off.`, st('')),
    S(`${code('copy running-config startup-config')} (or ${code('write')}) copies it into <b>NVRAM</b> as the startup-config. ${d.hostname} just did this, so the two now match.`, st('go')),
    S(`When the device boots, it loads the startup-config into RAM. Anything you didn't save is gone. To start from scratch: ${code('erase startup-config')} then ${code('reload')}.`, st('boot')),
    Q(`You configure ${d.hostname} but it reloads before you save. What configuration does it boot with?`, 'The last saved startup-config', ['The running-config you typed', 'A blank configuration, always', 'A copy from a neighbor router'], 'Only NVRAM survives a reload, so unsaved changes are lost.'),
  ] };
}

// ---------- interface status ----------
function ifStatusScene(net, d) {
  const rows = [], cls = [];
  let downOne = null;
  for (const n of Object.keys(d.ifaces).sort(ifaceSort)) {
    const i = d.ifaces[n];
    if (i.ip == null && !i.link && !n.startsWith('Vlan')) continue;
    const s = net.status(d.name, n);
    const [a, b] = s === 'admin' ? ['administratively down', 'down'] : s === 'up' ? ['up', 'up'] : ['down', 'down'];
    const why = s === 'admin' ? `shut down by config → ${code('no shutdown')}` : s === 'up' ? 'working' : s === 'err' ? 'err-disabled (port security?) → shutdown, then no shutdown' : !i.link ? 'no cable connected' : 'cable in, but the other end is down';
    if (s === 'admin' && (i.ip != null || i.link) && !downOne) downOne = n;
    rows.push([sh(n), ip(i.ip), a, b, why]); cls.push(s === 'up' ? 'win' : 'lose');
  }
  const t = tbl(['Interface', 'IP', 'Status', 'Protocol', 'Meaning'], rows.slice(0, 14), cls);
  return { title: `Interface status on ${d.hostname}`, diagram: true, steps: [
    S(`${code('show ip interface brief')} is the fastest health check: one line per interface. <b>Status</b> is Layer 1 (cable/signal, or shut down). <b>Protocol</b> is Layer 2 (can it talk to the other end).`, t),
    S('The combinations you need to recognise:', tbl(['Status / Protocol', 'Meaning', 'Fix'], [
      ['up / up', 'Working', '—'], ['administratively down / down', 'Shut down in the config', code('no shutdown')],
      ['down / down', 'No cable, or the other end is off/shut', 'Check cabling and the far end'], ['up / down', 'Layer 1 fine, Layer 2 problem', 'Encapsulation, clock rate, keepalives'],
    ], ['win', 'lose', 'lose', 'lose'])),
    S(`Defaults: <b>router</b> interfaces start shut down, so you must ${code('no shutdown')} them. <b>Switch</b> ports start up, but the switch's management interface (VLAN 1) starts shut down.`, t),
    downOne ? Q(`What does ${d.hostname} need for ${sh(downOne)} to come up?`, `${code('no shutdown')} on ${sh(downOne)}`, ['A new IP address', 'A reload', 'A console cable'], 'Administratively down means the interface was shut down in the config.')
      : Q('An interface shows <b>up / down</b>. What does that usually mean?', 'Layer 1 is fine, but a Layer 2 problem (e.g. encapsulation)', ['It was shut down with the shutdown command', 'No cable is connected', 'Everything is working'], 'Status up = signal present. Protocol down = the two ends can\'t agree at Layer 2.'),
  ] };
}

// ---------- host IP settings (PC ipconfig / switch management) ----------
function hostIpScene(net, d) {
  const isSw = d.kind === 'switch';
  const ifn = isSw ? Object.keys(d.ifaces).find(n => n.startsWith('Vlan') && d.ifaces[n].ip != null) : Object.keys(d.ifaces)[0];
  const i = ifn && d.ifaces[ifn];
  const gw = isSw ? d.defaultGateway : d.gw;
  if (!i || i.ip == null || i.mask == null) return { title: `IP settings on ${d.name}`, diagram: true, steps: [S(`${d.name} has no IP address yet. A host needs three things: an <b>IP address</b> (who am I), a <b>subnet mask</b> (who is local) and a <b>default gateway</b> (where to send everything else).`, '')] };
  const len = maskLen(i.mask), nw = netOf(i.ip, i.mask), bc = (nw | (~i.mask >>> 0)) >>> 0;
  const gwOk = gw != null && sameNet(gw, i.ip, i.mask) && gw !== i.ip;
  const cards = hot => `<div class="cx-cards">${card('IP address', `${code(n2ip(i.ip))}<br><span class="muted">this device's own address</span>`, hot === 0 ? 'hot' : '')}${card('Subnet mask', `${code(n2ip(i.mask))} = /${len}<br><span class="muted">local: ${n2ip(nw + 1)} – ${n2ip(bc - 1)}</span>`, hot === 1 ? 'hot' : '')}${card('Default gateway', `${code(ip(gw))} ${gw == null ? '<span class="cx-bad">not set</span>' : ok(gwOk)}<br><span class="muted">${gw == null ? 'remote traffic has nowhere to go' : gwOk ? 'on the same network ✓' : '<b>not</b> in this subnet!'}</span>`, hot === 2 ? 'hot' : '')}</div>`;
  const right = [nw + 7, bc - 2, nw + 2].find(x => x > nw && x < bc && x !== i.ip) ?? nw + 1;
  const other = (nw ^ (1 << Math.min(31, 32 - len))) >>> 0;
  const steps = [
    S(`<b>${d.name}</b>'s IP address ${code(n2ip(i.ip))} identifies it on network ${n2ip(nw)}/${len}. It must be unique there.`, cards(0)),
    S(`The <b>mask</b> decides what's <b>local</b>: anything from ${n2ip(nw + 1)} to ${n2ip(bc - 1)} (broadcast ${n2ip(bc)}) is reached directly, using ARP to find its MAC address.`, cards(1)),
    S(`Everything else is <b>remote</b> and goes to the <b>default gateway</b>, a router interface on this same network. ${gw == null ? `⚠ ${d.name} has <b>no</b> gateway, so it can only talk to its own subnet.` : gwOk ? `✅ ${n2ip(gw)} is inside ${n2ip(nw)}/${len}.` : `❌ ${n2ip(gw)} is <b>not</b> inside ${n2ip(nw)}/${len}, so ${d.name} can't reach it and remote traffic fails.`}`, cards(2)),
  ];
  if (isSw) steps.push(S(`A Layer 2 switch forwards frames <b>without</b> needing any IP. The VLAN interface (SVI) address exists only so you can <b>manage</b> it (ping, SSH). The ${code('ip default-gateway')} lets it reply to admins on other networks.`, cards(2)));
  steps.push(Q(`Which address is on the <b>same network</b> as ${d.name}?`, n2ip(right), [n2ip((bc + 6) >>> 0), n2ip(other + 1), n2ip((nw - 5) >>> 0)], `${n2ip(nw)}/${len} covers ${n2ip(nw + 1)} to ${n2ip(bc - 1)}.`));
  return { title: `IP settings on ${d.name}`, diagram: true, steps };
}

// ---------- ARP table ----------
function arpScene(net, d, out) {
  const ents = [];
  for (const line of (out || '').split('\n')) {
    const m = /(\d+\.\d+\.\d+\.\d+)[^\n]*?([0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4})/i.exec(line);
    if (m) ents.push({ ip: ip2n(m[1]), mac: m[2].toLowerCase() });
  }
  const own = ipIfs(d).map(n => d.ifaces[n]);
  const rows = ents.map(e => {
    const o = ownerOf(net, e.ip);
    const self = own.some(x => x.ip === e.ip);
    const what = self ? 'this device itself' : o?.d.kind === 'router' ? `<b>${o.d.name}</b> (router): the gateway. Every remote destination is framed to this MAC.` : o ? `${o.d.name}: a host on the local network` : '';
    return [n2ip(e.ip), code(e.mac), what];
  });
  const t = rows.length ? tbl(['IP address', 'MAC address', 'Who is it?'], rows) : '<p class="muted">The table is empty: ping something first, then check again.</p>';
  return { title: `ARP table on ${d.name}`, diagram: true, steps: [
    S(`To build an Ethernet frame you need the destination <b>MAC</b>, but you only know its IP. <b>ARP</b> fills the gap and caches the answers here. It only works <b>inside the local network</b>.`, t),
    S(`How an entry appears: ${d.name} broadcasts "<i>Who has 192.168.1.1?</i>" to FFFF.FFFF.FFFF, the owner replies with its MAC (unicast), and the pair is cached. That's why the first ping to a new address often loses one packet.`, t),
    S(`Remote destinations <b>never</b> appear here. When ${d.name} talks to a server on another network, the frame only travels to the router, so ARP asks for the <b>gateway's</b> MAC instead.`, t),
    S(`Entries expire (a PC after about 2 minutes, a Cisco router after 4 hours). ${code('arp -d')} on a PC clears them, and ${code('show ip arp')} shows a router's table.`, t),
    Q(`${d.name} pings a server on a <b>different</b> network. Whose MAC address goes in the frame's destination field?`, "The default gateway's (router's) MAC", ["The server's MAC", "The switch's MAC", 'FFFF.FFFF.FFFF'], 'MAC addresses only matter on the local link: the frame goes to the router, which builds a new frame for the next link.'),
  ] };
}

// ---------- MAC learning (topology) ----------
function macScene(lab, net, sw, out) {
  const d = net.devs[sw];
  const ports = Object.keys(d.ifaces).filter(n => d.ifaces[n].sw && d.ifaces[n].link && net.up(sw, n)).sort(ifaceSort);
  const peerOf = n => d.ifaces[n].link;
  const vlanOf = n => (net.opMode(sw, n) === 'trunk' ? null : d.ifaces[n].sw.access);
  const hostPorts = ports.filter(n => ['pc', 'server'].includes(net.devs[peerOf(n).d]?.kind));
  let A = null, B = null;
  for (const x of hostPorts) { const y = hostPorts.find(z => z !== x && vlanOf(z) === vlanOf(x)); if (y) { A = x; B = y; break; } }
  const rows = [];
  for (const line of (out || '').split('\n')) {
    const m = /^\s*(\d+)\s+([0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4})\s+(\S+)\s+(\S+)/i.exec(line);
    if (!m) continue;
    const owner = Object.values(net.devs).find(x => Object.values(x.ifaces).some(i => i.mac === m[2]));
    rows.push([m[1], code(m[2]), m[4], owner ? owner.name : '?']);
  }
  const actual = rows.length ? tbl(['VLAN', 'MAC', 'Port', 'Device behind it'], rows) : '<p class="muted">Empty right now.</p>';
  if (!A) return { title: `MAC address table on ${sw}`, diagram: true, steps: [
    S(`A switch learns by reading the <b>source MAC</b> of every frame that arrives, and remembers which port it came in on. That's this table:`, actual),
    S('To forward, it looks up the <b>destination MAC</b>: known → out that one port; unknown or broadcast → <b>flood</b> out every port in the VLAN except the one it arrived on.', actual),
    Q('A frame arrives for a MAC address that is <b>not</b> in the table. What does the switch do?', 'Floods it out every port in that VLAN except the incoming one', ['Drops it', 'Sends it back out the incoming port', 'Sends an ARP request'], 'Unknown unicast is flooded; the reply then teaches the switch where that MAC lives.'),
  ] };
  const pa = peerOf(A).d, pb = peerOf(B).d, v = vlanOf(A);
  const ma = net.devs[pa].ifaces[peerOf(A).i].mac, mb = net.devs[pb].ifaces[peerOf(B).i].mac;
  const flood = ports.filter(n => n !== A && (vlanOf(n) === v || vlanOf(n) === null)).map(n => peerOf(n).d);
  const t1 = tbl(['VLAN', 'MAC', 'Port'], [[v, code(ma), sh(A)]], ['new']);
  const t2 = tbl(['VLAN', 'MAC', 'Port'], [[v, code(ma), sh(A)], [v, code(mb), sh(B)]], ['', 'new']);
  return { title: `How ${sw} learns MAC addresses`, steps: [
    { focus: [pa, sw], moves: [{ path: [pa, sw], label: 'frame' }], stage: t1, caption: `${pa} sends a frame to ${pb}. ${sw} reads the <b>source MAC</b> (${ma}) and records it against port <b>${sh(A)}</b>. That's <b>learning</b>.` },
    { focus: [sw, ...flood], moves: flood.map(x => ({ path: [sw, x], label: '?' })), stage: t1, caption: `${pb}'s MAC isn't in the table yet (<b>unknown unicast</b>), so ${sw} <b>floods</b> the frame out every other port in VLAN ${v}. Only ${pb} keeps it; the others drop it.` },
    { focus: [pb, sw, pa], moves: [{ path: [pb, sw, pa], label: 'reply', cls: 'reply' }], stage: t2, caption: `${pb} replies. ${sw} learns ${mb} on ${sh(B)}, and since ${ma} is now known, the reply goes <b>only</b> out ${sh(A)}: no flooding.` },
    { focus: null, stage: actual, caption: `Your real table from <code>show mac address-table</code>. Entries age out after about 5 minutes without traffic. Broadcasts (FFFF.FFFF.FFFF) are <b>always</b> flooded within the VLAN.` },
    Q('A frame arrives for a MAC address that is <b>not</b> in the table. What does the switch do?', 'Floods it out every port in that VLAN except the incoming one', ['Drops it', 'Sends it back out the incoming port', 'Sends an ARP request'], 'Unknown unicast is flooded; the reply then teaches the switch where that MAC lives.'),
  ] };
}

// ---------- OSPF router ID ----------
function ridScene(net, d) {
  const o = d.ospf; if (!o) return null;
  const up = n => d.ifaces[n].ip != null && net.up(d.name, n);
  const loops = Object.keys(d.ifaces).filter(n => n.startsWith('Loopback') && up(n));
  const acts = Object.keys(d.ifaces).filter(n => !n.startsWith('Loopback') && up(n));
  const maxOf = a => a.reduce((m, n) => (m == null || d.ifaces[n].ip > d.ifaces[m].ip ? n : m), null);
  const lo = maxOf(loops), act = maxOf(acts);
  const win = o.rid != null ? 0 : lo ? 1 : act ? 2 : -1;
  const cand = net.ridCandidate(d), active = net.rid(d);
  const rows = [
    ['1', `${code('router-id')} command`, o.rid != null ? code(`router-id ${n2ip(o.rid)}`) : 'not set'],
    ['2', 'Highest <b>loopback</b> IP', lo ? `${n2ip(d.ifaces[lo].ip)} (${sh(lo)})` : 'no loopback with an IP'],
    ['3', 'Highest IP on an <b>active</b> interface', act ? `${n2ip(d.ifaces[act].ip)} (${sh(act)})` : 'none up'],
  ];
  const lad = upto => tbl(['Order', 'Rule', `On ${d.hostname}`], rows, rows.map((_, k) => (k > upto ? 'dim' : k === win ? 'win' : 'lose')));
  const steps = [
    S(`Every OSPF router needs a unique <b>Router ID</b>: a 32-bit number written like an IP address. It names the router in Hellos and LSAs, appears as <b>Neighbor ID</b> on other routers, and breaks DR/BDR ties.`, lad(-1)),
  ];
  for (let k = 0; k <= Math.max(0, win); k++) steps.push(S(k === win ? `Rule ${k + 1} gives an answer, so the Router ID is <b>${ip(cand)}</b>. The rules below it are never checked.` : `Rule ${k + 1}: nothing here, so OSPF moves to the next rule.`, lad(k)));
  steps.push(S(active !== cand
    ? `⚠ ${d.hostname} is still <b>using ${ip(active)}</b>. The Router ID is only chosen when OSPF starts. Run ${code('clear ip ospf process')} (answer yes) so ${ip(cand)} takes effect.`
    : `✅ Active Router ID: <b>${ip(active)}</b>. Check it with ${code('show ip protocols')} or ${code('show ip ospf')}.`, lad(Math.max(0, win))));
  steps.push(S(`Best practice: set it with ${code('router-id')} (or use a loopback, which never goes down), so it never changes when a cable is pulled. Two routers with the <b>same</b> Router ID can't form a proper adjacency.`, lad(Math.max(0, win))));
  const noManual = lo ? d.ifaces[lo].ip : act ? d.ifaces[act].ip : null;
  if (noManual != null) {
    const others = acts.map(n => d.ifaces[n].ip).filter(x => x !== noManual).map(n2ip);
    steps.push(Q(`If ${d.hostname} had <b>no</b> router-id command, which Router ID would it pick?`, n2ip(noManual), [...others, '0.0.0.0', o.rid != null && o.rid !== noManual ? n2ip(o.rid) : '1.1.1.1'], lo ? 'A loopback IP beats every physical interface.' : 'With no loopback, the highest IP on an active interface wins.'));
  }
  return { title: `OSPF Router ID on ${d.hostname}`, diagram: true, steps };
}

// ---------- wildcard masks ----------
function wildOspfScene(net, d, addr, wild, area, cmd) {
  const tests = ipIfs(d).filter(n => !n.startsWith('Vlan')).map(n => ({ label: sh(n), ip: d.ifaces[n].ip, n }));
  const list = tests.map(t => [t.label, n2ip(t.ip), wildMatches(addr, wild, t.ip) ? `${ok(true)} runs OSPF in area ${area}` : `${ok(false)} not matched`]);
  const sample = tests.find(t => wildMatches(addr, wild, t.ip)) || tests[0];
  const steps = [
    S(`${code(cmd)} doesn't name an interface. OSPF compares <b>each interface's IP</b> with the pattern. This one means ${wildWords(addr, wild)}.`, wildGrid(addr, wild)),
    S(`Read the wildcard bit by bit: <b>0 = must match</b>, <b>1 = ignore</b>. It's an inverted subnet mask: 255.255.255.255 − mask. So /24 → 0.0.0.255 and /30 → 0.0.0.3. Wildcard 0.0.0.0 with the interface's own IP matches just that one interface.`, wildGrid(addr, wild)),
    S(`${d.hostname}'s interfaces against the pattern. Every match sends Hellos, can form neighbors, and has its network advertised.`, wildGrid(addr, wild, tests) + tbl(['Interface', 'IP', 'Result'], list, tests.map(t => (wildMatches(addr, wild, t.ip) ? 'win' : 'lose')))),
  ];
  if (sample) {
    const m = d.ifaces[sample.n].mask, len = maskLen(m), nw = netOf(sample.ip, m);
    steps.push(Q(`What wildcard matches the whole ${n2ip(nw)}/${len} network?`, n2ip(~m >>> 0), [n2ip(m), '0.0.0.0', n2ip(~lenToMask(Math.max(0, len - 1)) >>> 0), '255.255.255.255'], `Wildcard = 255.255.255.255 − ${n2ip(m)}.`));
  }
  return { title: 'OSPF network statement: wildcard matching', diagram: true, steps };
}
function wildAclScene(net, addr, wild, cmd) {
  const hs = hosts(net).slice(0, 8);
  const pick = hs.find(h => wildMatches(addr, wild, h.ip)) || hs[0];
  const steps = [
    S(`In ${code(cmd)}, the address + wildcard decide <b>which IP addresses this line applies to</b>: ${wildWords(addr, wild)}.`, wildGrid(addr, wild)),
    S(`Wildcard bits: <b>0 = must match</b>, <b>1 = ignore</b>. Shortcuts: ${code('host 10.1.1.5')} = wildcard 0.0.0.0, and ${code('any')} = 0.0.0.0 255.255.255.255.`, wildGrid(addr, wild)),
    S('The lab\'s hosts against this pattern:', wildGrid(addr, wild, hs.map(h => ({ label: h.name, ip: h.ip })))),
  ];
  if (pick) {
    const m = wildMatches(addr, wild, pick.ip);
    steps.push(Q(`Does ${pick.name} (${n2ip(pick.ip)}) match <code>${n2ip(addr)} ${n2ip(wild)}</code>?`, m ? 'Yes' : 'No', [m ? 'No' : 'Yes', 'Only for pings', 'Only if it is a server'], 'Compare only the bits where the wildcard is 0.'));
  }
  return { title: 'ACL wildcard: which addresses match?', diagram: true, steps };
}

// ---------- passive interface (topology) ----------
function passiveScene(lab, net, d) {
  const o = net.c.ospf[d.name]; if (!o) return null;
  const targets = (all) => {
    const mv = [];
    for (const [n, oi] of Object.entries(o.ifs)) {
      if (oi.type === 'loopback' || (!all && oi.passive)) continue;
      for (const m of net.segMembers(d.name, n)) if (m.d !== d.name && lab.devices.some(x => x.name === m.d)) mv.push({ path: devPath(lab, net, d.name, m.d), label: 'Hello', cls: 'ospf' });
    }
    return mv;
  };
  const pas = Object.entries(o.ifs).filter(([, oi]) => oi.passive && oi.type !== 'loopback').map(([n]) => n);
  const badPassive = pas.filter(n => net.segMembers(d.name, n).some(m => m.d !== d.name && net.devs[m.d].kind === 'router'));
  const lanTxt = pas.map(n => `${sh(n)} (${n2ip(netOf(d.ifaces[n].ip, d.ifaces[n].mask))}/${maskLen(d.ifaces[n].mask)})`).join(', ') || 'none yet';
  return { title: `Passive interfaces on ${d.hostname}`, steps: [
    { focus: null, moves: targets(true), caption: `Normally OSPF sends a <b>Hello</b> out of <b>every</b> OSPF interface every 10 s, including LANs where only PCs live. PCs can't use them: it's wasted traffic, and a risk.` },
    { focus: null, moves: targets(false), caption: `With ${code('passive-interface')}, ${d.hostname} stops sending Hellos on: <b>${lanTxt}</b>. No neighbor can ever form there. Hellos still go to the other routers.` },
    { focus: [d.name], caption: `The LAN is still <b>advertised</b>: the other routers still learn its network, so traffic still reaches the PCs. Passive only silences Hellos.` },
    { focus: [d.name], caption: badPassive.length ? `⚠ ${badPassive.map(sh).join(', ')} leads to another <b>router</b>. Making it passive drops that adjacency! Only make <b>host-facing</b> interfaces passive.` : `Why it matters: less useless traffic, and a rogue router plugged into the LAN can't become a neighbor and inject false routes. Never make a router-to-router link passive.` },
    Q(`What does ${code('passive-interface g0/0')} do?`, 'Stops OSPF Hellos on G0/0 but still advertises its network', ["Stops advertising G0/0's network", 'Shuts down G0/0', 'Makes G0/0 the DR'], 'Passive = silent (no Hellos, no neighbors), but the network is still included in OSPF.'),
  ] };
}

// ---------- DR/BDR election ----------
function drScene(net, d, ifn) {
  const O = net.c.ospf;
  const myIfs = Object.entries(O[d.name]?.ifs || {});
  if (!ifn || !O[d.name]?.ifs[ifn]) ifn = myIfs.find(([, oi]) => oi.type === 'broadcast' && oi.nbrs.length)?.[0] || myIfs.find(([, oi]) => oi.type === 'broadcast')?.[0];
  if (!ifn) return null;
  const oi = O[d.name].ifs[ifn];
  if (oi.type !== 'broadcast') return { title: 'DR/BDR election', diagram: true, steps: [S(`${sh(ifn)} is a <b>point-to-point</b> OSPF link: only two routers can ever be on it, so there is <b>no DR/BDR election</b>. Neighbors show <code>FULL/-</code>.`, '')] };
  const mem = net.segMembers(d.name, ifn).filter(m => O[m.d]?.ifs[m.i]).map(m => ({ name: net.devs[m.d].hostname, pri: O[m.d].ifs[m.i].pri, rid: O[m.d].rid, role: O[m.d].ifs[m.i].state }));
  const ranked = [...mem].sort((a, b) => (b.pri - a.pri) || (b.rid - a.rid));
  const elig = ranked.filter(x => x.pri > 0);
  const exp = x => (x === elig[0] ? 'DR' : x === elig[1] ? 'BDR' : x.pri === 0 ? 'never (priority 0)' : 'DROTHER');
  const t = withActual => tbl(['Rank', 'Router', 'Priority', 'Router ID', 'Should be', ...(withActual ? ['Is now'] : [])],
    ranked.map((x, k) => [k + 1, x.name, x.pri, n2ip(x.rid), exp(x), ...(withActual ? [x.role || '—'] : [])]),
    ranked.map(x => (exp(x) === 'DR' ? 'win' : exp(x) === 'BDR' ? 'chk' : '')));
  const mismatch = ranked.some(x => x.role && x.pri > 0 && exp(x) !== x.role && !(exp(x) === 'DROTHER' && x.role === 'DROTHER'));
  const n = mem.length;
  return { title: `DR/BDR election on ${d.hostname} ${sh(ifn)}`, diagram: true, steps: [
    S(`On a <b>multi-access</b> network (Ethernet with several routers), everyone fully syncing with everyone would mean ${n * (n - 1) / 2 || 'many'} adjacencies and lots of flooding. So OSPF elects a <b>DR</b> and a backup <b>BDR</b>: everyone syncs with them only.`, t(false)),
    S(`The rules: highest <b>priority</b> wins (default 1). On a tie, highest <b>Router ID</b>. Priority <b>0</b> means "never DR or BDR". The table is sorted the way the election ranks them.`, t(false)),
    S(mismatch ? `⚠ The actual roles don't match the ranking. The election is <b>not preemptive</b>: a better router doesn't take over an existing DR. Run ${code('clear ip ospf process')} on the routers to hold a new election.` : `✅ The current roles match the rules.`, t(true)),
    S(`DROTHERs become <b>FULL</b> only with the DR and BDR. Between two DROTHERs, <b>2WAY</b> is normal, not a fault. Routers send updates to the DR/BDR at <b>224.0.0.6</b>, and the DR floods them to everyone at <b>224.0.0.5</b>.`, t(true)),
    ...(elig.length > 1 ? [Q('Based on these priorities and Router IDs, which router <b>should</b> win the DR election?', elig[0].name, ranked.filter(x => x !== elig[0]).map(x => x.name).concat(['None, it is random']), `${elig[0].name} has priority ${elig[0].pri}${elig[0].pri === elig[1].pri ? ` and the highest Router ID (${n2ip(elig[0].rid)})` : ', the highest'}.`)] : []),
  ] };
}

// ---------- OSPF cost ----------
function costScene(net, d) {
  const o = net.c.ospf[d.name]; if (!o) return null;
  const ref = d.ospf.refBw || 100;
  const bwT = k => (k >= 1000 ? `${k / 1000} Mbps` : `${k} kbps`);
  const rows = Object.entries(o.ifs).filter(([, oi]) => oi.type !== 'loopback').map(([n, oi]) => {
    const man = d.ifaces[n].ospf.cost != null;
    const bw = net.bw(d, n);
    return [sh(n), bwT(bw) + (d.ifaces[n].bw ? ' (set)' : ''), man ? `set with ${code('ip ospf cost')}` : `${ref} Mbps ÷ ${bwT(bw)}`, `<b>${oi.cost}</b>`];
  });
  const t = tbl(['Interface', 'Bandwidth', 'Calculation', 'Cost'], rows);
  const cmp = tbl(['Link', 'Ref 100 Mbps', 'Ref 10 000 Mbps'], [['10 Gbps', 1, 1], ['1 Gbps', 1, 10], ['100 Mbps', 1, 100], ['T1 serial 1.544 Mbps', 64, 6476]], ref >= 10000 ? ['', '', '', ''] : ['lose', 'lose', 'lose', '']);
  const oroutes = net.routes(d.name).filter(r => r.code.startsWith('O')).slice(0, 5).map(r => [code(`${r.code} ${n2ip(r.net)}/${r.len}`), `[110/<b>${r.metric}</b>]`, sh(r.hops[0].ifn)]);
  const qs = [[10000, '10 Mbps', 10], [1544, 'T1 (1.544 Mbps)', 64], [64, '64 kbps', 1562]];
  const [qbw, qtxt, qans] = qs[Math.floor(Math.random() * qs.length)];
  return { title: `OSPF cost on ${d.hostname}`, diagram: true, steps: [
    S(`OSPF chooses paths by <b>cost</b>: lower is better. A route's metric is the <b>sum</b> of the outgoing interface costs along the path.`, t),
    S(`Cost = <b>reference bandwidth ÷ interface bandwidth</b>. The reference here is <b>${ref} Mbps</b>${ref === 100 ? ' (the default)' : ''}.`, t),
    S(`The catch: with the default 100 Mbps reference, FastEthernet, Gigabit and 10-Gig all get cost <b>1</b>, so OSPF can't prefer the faster link. Fix: ${code('auto-cost reference-bandwidth 10000')} on <b>every</b> router, so they all calculate the same way.`, cmp),
    S(`${code('bandwidth')} changes the number OSPF uses; it does <b>not</b> change the real speed. ${code('ip ospf cost')} sets the cost directly and overrides both.`, t),
    ...(oroutes.length ? [S('The result in the routing table: each O route\'s metric is the total cost to get there.', tbl(['Route', '[AD/metric]', 'Out'], oroutes))] : []),
    Q(`With the <b>default 100 Mbps</b> reference bandwidth, what OSPF cost does a ${qtxt} link get?`, String(qans), ['1', '100', String(qans * 10), '10', '64'].filter(x => x !== String(qans)), `100 000 kbps ÷ ${qbw} kbps = ${qans} (rounded down, minimum 1).`),
  ] };
}

// ---------- OSPF timers ----------
function timersScene(net, d, ifn) {
  const o = net.c.ospf[d.name]; if (!o) return null;
  if (!ifn || !o.ifs[ifn]) ifn = Object.keys(o.ifs).find(n => o.ifs[n].type !== 'loopback');
  if (!ifn) return null;
  const me = [d.hostname + ' ' + sh(ifn), net.hello(d, ifn), net.dead(d, ifn)];
  const peers = net.segMembers(d.name, ifn).filter(m => m.d !== d.name && net.devs[m.d].kind === 'router' && net.devs[m.d].ospf)
    .map(m => [net.devs[m.d].hostname + ' ' + sh(m.i), net.hello(net.devs[m.d], m.i), net.dead(net.devs[m.d], m.i)]);
  const rows = [me, ...peers].map(r => [r[0], r[1] + ' s', r[2] + ' s', r === me ? '' : ok(r[1] === me[1] && r[2] === me[2])]);
  const t = tbl(['Interface', 'Hello', 'Dead', 'Matches?'], rows, rows.map((r, k) => (k === 0 ? 'chk' : peers[k - 1][1] === me[1] && peers[k - 1][2] === me[2] ? 'win' : 'lose')));
  const tl = `<div class="cx-tl"><span class="muted">0 s</span><div class="cx-tlbar">${Array.from({ length: Math.floor(me[2] / me[1]) }, (_, k) => `<i style="left:${(k * me[1] / me[2]) * 100}%;--k:${k}">Hello</i>`).join('')}<b style="left:100%">Dead</b></div><span class="muted">${me[2]} s</span></div>`;
  return { title: `OSPF Hello and Dead timers on ${sh(ifn)}`, diagram: true, steps: [
    S(`Neighbors prove they're alive by sending a <b>Hello</b> every Hello interval (${me[1]} s here). If nothing arrives within the <b>Dead interval</b> (${me[2]} s, normally 4 × Hello), the neighbor is declared down and its routes are removed.`, tl),
    S(`Both ends of a link must use the <b>same</b> Hello and Dead values, or they won't become neighbors (and an existing adjacency drops when the dead timer runs out).`, t),
    S(`Change <b>both</b> ends. Setting only ${code('ip ospf hello-interval')} makes IOS set the dead interval to 4 × Hello automatically. Faster timers detect failures sooner but send more Hellos.`, t),
    Q('R1 G0/0 uses Hello 5 / Dead 20, but R2 on the same link still has 10 / 40. What happens?', 'They stop being neighbors', ['They agree on the lower values', 'Nothing, timers only matter locally', 'R1 becomes the DR'], 'Mismatched Hello/Dead timers prevent (or break) an OSPF adjacency.'),
  ] };
}

// ---------- default route propagation (topology) ----------
function defRouteScene(lab, net, d) {
  const O = net.c.ospf;
  const levels = []; const seen = new Set([d.name]); let front = [d.name];
  while (front.length) {
    const next = [], mv = [];
    for (const x of front) for (const nb of O[x]?.nbrs || []) if (!seen.has(nb.dev)) { seen.add(nb.dev); next.push(nb.dev); mv.push({ path: devPath(lab, net, x, nb.dev), label: 'LSA', cls: 'ospf' }); }
    if (mv.length) levels.push(mv);
    front = next;
  }
  const def = net.routes(d.name).find(r => r.len === 0);
  const others = [...seen].filter(x => x !== d.name).map(x => { const r = net.routes(x).find(y => y.len === 0); return [x, r ? code(`${r.code} 0.0.0.0/0 via ${ip(r.hops[0].nh)}`) : '<span class="cx-bad">no default route</span>']; });
  return { title: `Default route from ${d.hostname} into OSPF`, steps: [
    { focus: [d.name], caption: def ? `${d.hostname} has a default route (<b>${def.code} 0.0.0.0/0</b>), usually toward the ISP. It's the <b>gateway of last resort</b>: used when nothing more specific matches.` : `⚠ ${d.hostname} has <b>no</b> default route yet, so there's nothing to advertise. Add ${code('ip route 0.0.0.0 0.0.0.0 <next-hop>')} first.` },
    ...(levels.length ? [] : [{ focus: [d.name], caption: `${code('default-information originate')} makes OSPF advertise the default route as an <b>external LSA</b>. ${d.hostname} has no OSPF neighbors yet; as soon as adjacencies come up, it floods the LSA to them, and they flood it on.` }]),
    ...levels.map((mv, k) => ({ focus: null, moves: mv, caption: k === 0 ? `${code('default-information originate')} makes OSPF advertise that default route as an <b>external LSA</b> to ${d.hostname}'s neighbors…` : '…and they flood it on to theirs, across the whole area.' })),
    { focus: null, stage: tbl(['Router', 'Its default route'], others), caption: `Every other router installs <b>O*E2 0.0.0.0/0</b> pointing back toward ${d.hostname}. One static route on the edge router gives the whole network internet access.` },
    Q('On the other routers, which routing-table code shows a default route learned this way?', 'O*E2', ['S*', 'O', 'C', 'L'], 'O = OSPF, * = candidate default, E2 = external type 2.'),
  ] };
}

// ---------- static routes ----------
function staticScene(net, d, cmd) {
  const w = cmd.split(/\s+/).slice(2);
  const isIp = x => /^\d+\.\d+\.\d+\.\d+$/.test(x);
  if (!isIp(w[0]) || !isIp(w[1])) return null;
  const nw = ip2n(w[0]), len = maskLen(ip2n(w[1]));
  let nh = null, exit = null, ad = 1;
  for (const x of w.slice(2)) { if (isIp(x)) nh = ip2n(x); else if (/^\d+$/.test(x)) ad = +x; else exit = x; }
  const isDef = len === 0;
  const parts = `<div class="cx-parts">${[['ip route', 'command'], [w[0], 'destination network'], [w[1], `mask (/${len})`], [exit || '', exit ? 'exit interface' : ''], [nh != null ? n2ip(nh) : '', nh != null ? 'next hop' : ''], [ad !== 1 ? String(ad) : '', ad !== 1 ? 'admin distance' : '']].filter(p => p[0]).map(([v, l], k) => `<span style="--k:${k}"><code>${esc(v)}</code><i>${l}</i></span>`).join('')}</div>`;
  const nhRoute = nh != null ? net.lookup(d.name, nh) : null;
  const inst = net.routes(d.name).find(r => r.net === nw && r.len === len);
  const cands = d.routes.filter(r => r.net === nw && r.len === len).map(r => ['static', r.ad, r.nh != null ? n2ip(r.nh) : sh(r.exitIf || ''), inst && inst.code.startsWith('S') && inst.ad === r.ad ? '✓ installed' : 'backup (not in table)']);
  if (inst && !inst.code.startsWith('S')) cands.push([inst.code.startsWith('O') ? 'OSPF' : inst.code === 'C' ? 'connected' : inst.code, inst.ad, inst.hops[0].nh != null ? n2ip(inst.hops[0].nh) : sh(inst.hops[0].ifn), '✓ installed']);
  const adT = tbl(['Source', 'AD'], [['Connected', 0], ['Static', 1], ['EIGRP', 90], ['OSPF', 110], ['RIP', 120]], ['', ad === 1 ? 'win' : '', '', '', '']);
  const q = Math.random() < 0.5
    ? Q('A static route (AD 1) and an OSPF route (AD 110) both lead to 10.5.0.0/16. Which one is installed?', 'The static route', ['The OSPF route', 'Both, load-balanced', 'Neither'], 'Lowest administrative distance wins: 1 beats 110.')
    : Q('You configure <code>ip route 10.5.0.0 255.255.0.0 10.0.0.9 130</code> while OSPF already knows 10.5.0.0/16. Which route is used?', 'The OSPF route', ['The static route', 'Both, load-balanced', 'Whichever was configured last'], 'AD 130 is worse than OSPF\'s 110, so the static stays hidden as a backup: a floating static route.');
  return { title: `Static route on ${d.hostname}`, diagram: true, steps: [
    S(`A static route tells ${d.hostname} by hand: "to reach <b>${w[0]}/${len}</b>, send it ${nh != null ? `to <b>${n2ip(nh)}</b>` : `out <b>${esc(exit || '')}</b>`}".${isDef ? ' Network 0.0.0.0 with mask 0.0.0.0 matches <b>every</b> destination: it\'s a <b>default route</b> (S*), the gateway of last resort.' : ''}`, parts),
    S(nh != null ? (nhRoute ? `The next hop must be reachable: ${n2ip(nh)} is inside ${n2ip(nhRoute.net)}/${nhRoute.len} (${nhRoute.code}, out ${sh(nhRoute.hops[0].ifn)}) ✅. The router does a second lookup to find the exit interface.` : `❌ ${d.hostname} has no route to the next hop ${n2ip(nh)}, so this static route <b>won't be installed</b>. Check the address and that the interface is up.`)
      : `With an <b>exit interface</b>, the router sends straight out of it: fine on point-to-point serial links. On Ethernet, use a next hop (or both: fully specified) so the router knows whom to ARP for.`, parts),
    S(`If several sources know the same network, the lowest <b>administrative distance</b> (AD) wins. Static = 1 by default. A static route with a <b>higher</b> AD than the dynamic route is a <b>floating static</b>: a hidden backup that appears only if the main route disappears.`, adT + (cands.length ? tbl(['Source', 'AD', 'Via', 'Status'], cands, cands.map(c => (c[3].startsWith('✓') ? 'win' : 'dim'))) : '')),
    S(`Once installed, the router picks routes by <b>longest prefix match</b>: the most specific route wins, and the default route is used only when nothing else matches. Check with ${code('show ip route static')}.`, inst ? tbl(['In the routing table'], [[code(`${inst.code} ${n2ip(inst.net)}/${inst.len} [${inst.ad}/${inst.metric}]`)]], ['win']) : '<p class="cx-bad">Not in the routing table yet.</p>'),
    q,
  ] };
}

// ---------- show ip route ----------
const CODES = { C: 'Connected: a network on one of its own interfaces', L: 'Local: the interface\'s own IP as a /32', S: 'Static: configured by hand', 'S*': 'Static default route (candidate default)', O: 'OSPF: learned from a neighbor in the same area', 'O IA': 'OSPF inter-area', 'O*E2': 'OSPF external default (default-information originate)', 'O E2': 'OSPF external type 2' };
function rtScene(net, d) {
  const rs = net.routes(d.name);
  if (!rs.some(r => !['C', 'L'].includes(r.code))) return null;
  const codes = [...new Set(rs.map(r => r.code))];
  const ex = rs.find(r => !['C', 'L'].includes(r.code) && r.len > 0) || rs.find(r => r.len === 0);
  const anat = ex ? `<div class="cx-parts">${[[ex.code, 'how learned'], [`${n2ip(ex.net)}/${ex.len}`, 'destination'], [`[${ex.ad}/${ex.metric}]`, '[AD / metric]'], [`via ${ip(ex.hops[0].nh)}`, 'next hop'], [sh(ex.hops[0].ifn), 'exit interface']].map(([v, l], k) => `<span style="--k:${k}"><code>${esc(v)}</code><i>${l}</i></span>`).join('')}</div>` : '<p class="muted">Only connected routes so far.</p>';
  const def = rs.find(r => r.len === 0);
  const steps = [
    S(`Every line is a network ${d.hostname} can reach. The code on the left says <b>how</b> it learned it:`, tbl(['Code', 'Meaning', 'Count'], codes.map(c => [code(c), CODES[c] || c, rs.filter(r => r.code === c).length]))),
    S('Anatomy of a learned route:', anat),
    S(`Each interface with an IP gives two lines: <b>C</b> for its whole network and <b>L</b> for its own address (/32). ${def ? `<b>Gateway of last resort</b> is set: ${def.code} 0.0.0.0/0 catches everything else.` : '<b>Gateway of last resort is not set</b>: packets for unknown networks are dropped.'}`,
      tbl(['Route'], rs.filter(r => ['C', 'L'].includes(r.code)).slice(0, 8).map(r => [code(`${r.code} ${n2ip(r.net)}/${r.len} ${sh(r.hops[0].ifn)}`)]))),
  ];
  const tgt = rs.find(r => r.len > 0 && r.len <= 30 && !['C', 'L'].includes(r.code)) || rs.find(r => r.code === 'C' && r.len <= 30);
  if (tgt) {
    const dst = (tgt.net + (tgt.len >= 30 ? 1 : 5)) >>> 0, best = net.lookup(d.name, dst);
    if (best) steps.push(Q(`${d.hostname} gets a packet for <b>${n2ip(dst)}</b>. Which route does it use?`, `${n2ip(best.net)}/${best.len}`, rs.filter(r => r !== best && r.code !== 'L').map(r => `${n2ip(r.net)}/${r.len}`).concat(['It drops it']), 'The router uses the longest (most specific) prefix that contains the destination.'));
  }
  return { title: `Reading ${d.hostname}'s routing table`, diagram: true, steps };
}

// ---------- show ip ospf neighbor ----------
function nbrScene(net, d) {
  const o = net.c.ospf[d.name]; if (!o) return null;
  const rows = o.nbrs.map(nb => [n2ip(nb.rid), nb.pri, `${nb.state}/${nb.role === '-' ? '-' : nb.role}`, n2ip(nb.addr), sh(nb.ifn), net.devs[nb.dev]?.hostname || '']);
  const t = rows.length ? tbl(['Neighbor ID', 'Pri', 'State', 'Address', 'Interface', '(device)'], rows, rows.map(r => (r[2].startsWith('FULL') ? 'win' : ''))) : '<p class="cx-bad">No neighbors yet.</p>';
  return { title: `OSPF neighbors of ${d.hostname}`, diagram: true, steps: [
    S('One row per OSPF neighbor:', t),
    S('<b>Neighbor ID</b> is the neighbor\'s <b>Router ID</b>, not necessarily the address you reach it on. <b>Address</b> is the neighbor\'s IP on this link, and <b>Interface</b> is <i>your</i> interface toward it.', t),
    S('<b>State</b>: FULL = databases synchronized (what you want). <b>FULL/DR</b> or <b>FULL/BDR</b> shows the neighbor\'s role on that segment, <b>FULL/-</b> is a point-to-point link (no DR), and <b>2WAY/DROTHER</b> is normal between two DROTHERs.', t),
    S(`Neighbor missing? Check that the interfaces are up and in the same subnet, the same <b>area</b>, matching <b>Hello/Dead</b> timers, not <b>passive</b>, and that the Router IDs are unique. Stuck in INIT or EXSTART also points to a mismatch.`, t),
    Q('What does the <b>Neighbor ID</b> column show?', "The neighbor's OSPF Router ID", ["The neighbor's interface IP on this link", "The neighbor's priority", "The neighbor's MAC address"], 'Address shows the interface IP; Neighbor ID is the Router ID.'),
  ] };
}

// ---------- ACLs ----------
function aclPackets(net, d, acl, ifn, dir) {
  const hs = hosts(net);
  const ports = [...new Set(acl.entries.filter(e => e.dp?.op === 'eq').map(e => `${e.proto}/${e.dp.a}`))];
  const kinds = [{ proto: 'icmp', dport: 0, t: 'ping' }, { proto: 'tcp', dport: 80, t: 'web (TCP 80)' },
    ...ports.map(p => { const [pr, n] = p.split('/'); return { proto: pr, dport: +n, t: `${pr.toUpperCase()} port ${n}` }; })];
  const uniq = new Map(); kinds.forEach(k => uniq.set(k.proto + k.dport, k));
  const pk = [];
  const routerIp = ipIfs(d).map(n => d.ifaces[n].ip).find(x => x != null);
  for (const s of hs) {
    if (dir === 'vty') { pk.push({ src: s.ip, dst: routerIp, proto: 'tcp', dport: 23, t: 'Telnet/SSH to the router', sn: s.name, dn: d.hostname }); continue; }
    if (dir === 'in' && outIf(net, d.name, s.ip) !== ifn) continue;
    for (const t of hs) {
      if (t === s) continue;
      if (dir === 'out' && (outIf(net, d.name, t.ip) !== ifn || outIf(net, d.name, s.ip) === ifn)) continue;
      if (dir === 'in' && outIf(net, d.name, t.ip) === ifn) continue;
      for (const k of uniq.values()) pk.push({ src: s.ip, dst: t.ip, proto: k.proto, dport: k.dport, t: k.t, sn: s.name, dn: t.name });
    }
  }
  const ents = acl.entries.filter(e => !e.remark);
  for (const p of pk) {
    const q = { src: p.src, dst: p.dst, proto: p.proto, sport: 49152, dport: p.proto === 'icmp' ? 1 : p.dport, icmp: 'echo', est: false };
    p.idx = ents.findIndex(e => aclMatch(acl.type, e, q));
    p.permit = p.idx >= 0 && ents[p.idx].action === 'permit';
    if (acl.type === 'standard') p.t = '';
  }
  return pk;
}
const pktTxt = (p, std) => `<b>${esc(p.sn)}</b> ${n2ip(p.src)} → <b>${esc(p.dn)}</b> ${n2ip(p.dst)}${std || !p.t ? '' : ` · ${p.t}`}`;
export function aclWalk(acl, idx, permit) {
  const ents = acl.entries.filter(e => !e.remark);
  const rows = ents.map((e, k) => [e.seq ?? (k + 1) * 10, code(aclEntryText(acl.type, e)), k < idx || idx < 0 ? '✗ no match' : k === idx ? (permit ? '✓ match → <b>permit</b>' : '✓ match → <b>deny</b>') : 'not checked']);
  rows.push(['', '<i>deny any (implicit, invisible)</i>', idx < 0 ? '✓ match → <b>deny</b>' : 'not checked']);
  const cls = rows.map((_, k) => (k === (idx < 0 ? rows.length - 1 : idx) ? (permit ? 'win walk' : 'lose walk') : (idx < 0 || k < idx) ? 'nomatch walk' : 'dim walk'));
  return tbl(['Seq', 'Line', 'Result'], rows, cls);
}
function aclScene(lab, net, d, name, ifn, dir) {
  const acl = d.acls[name];
  if (!acl) return { title: `ACL ${name}`, diagram: true, steps: [S(`ACL <b>${esc(name)}</b> doesn't exist yet. An applied ACL that doesn't exist <b>permits everything</b>, so create its lines too.`, '')] };
  const std = acl.type === 'standard';
  const pk = aclPackets(net, d, acl, ifn, dir);
  const A = pk.find(p => p.permit && p.idx >= 0) || pk.find(p => p.permit);
  const B = pk.find(p => !p.permit && p.idx >= 0) || pk.find(p => !p.permit);
  const C = shuffle(pk.filter(p => p !== A && p !== B && (!std || p.src !== A?.src)))[0] || null;
  const ents = acl.entries.filter(e => !e.remark);
  const where = dir === 'vty' ? `<div class="cx-dir"><span class="cx-pk">Telnet/SSH →</span><span class="cx-if">VTY lines</span><span class="cx-rt">${esc(d.hostname)}</span></div>`
    : dir === 'in' ? `<div class="cx-dir"><span class="cx-pk">packet →</span><span class="cx-if">${sh(ifn)} <b>IN</b> (ACL ${esc(name)})</span><span class="cx-rt">${esc(d.hostname)} routes it</span></div>`
      : `<div class="cx-dir"><span class="cx-rt">${esc(d.hostname)} routes it</span><span class="cx-if">${sh(ifn)} <b>OUT</b> (ACL ${esc(name)})</span><span class="cx-pk">→ packet leaves</span></div>`;
  const list = tbl(['Seq', 'Line'], [...ents.map((e, k) => [e.seq ?? (k + 1) * 10, code(aclEntryText(acl.type, e))]), ['', '<i>deny any (implicit, invisible)</i>']]);
  const steps = [
    S(dir === 'vty' ? `${code('access-class ' + name + ' in')} on the VTY lines filters who may open a <b>Telnet/SSH session to ${d.hostname} itself</b>. It doesn't touch traffic passing through.`
      : `ACL <b>${esc(name)}</b> is applied <b>${dir === 'in' ? 'inbound' : 'outbound'}</b> on ${d.hostname} ${sh(ifn)}: packets are checked as they ${dir === 'in' ? '<b>arrive</b> on that interface, before routing' : '<b>leave</b> through that interface, after routing'}. Only one ACL per interface, per direction, per protocol.`, where + list),
  ];
  for (const P of [A, B].filter(Boolean)) {
    const hit = P.idx >= 0 ? `line ${ents[P.idx].seq ?? P.idx + 1}` : 'the implicit deny';
    steps.push(S(`<b>Top-down, first match wins.</b> ${pktTxt(P, std)} is compared line by line. It matches ${hit} → <b>${P.permit ? 'permitted' : 'denied'}</b>. Lines below the match are never checked.`, `<p class="cx-pkt">📦 ${pktTxt(P, std)}</p>` + aclWalk(acl, P.idx, P.permit)));
  }
  steps.push(S(ents.some(e => e.action === 'permit') ? `Every ACL ends with an invisible <b>deny any</b>. Anything that matches no line is dropped, so remember to permit what should get through.` : `⚠ ACL ${esc(name)} has <b>no permit line</b>, so the implicit deny blocks <b>all</b> traffic ${dir === 'vty' ? 'to the VTY lines' : 'in that direction'}!`, list));
  const W = [A, B].map(P => (P && P.idx >= 0 ? ents[P.idx] : null)).find(e => e && !e.src?.any && e.src?.wild);
  if (W) { const P = W === ents[A?.idx] ? A : B; steps.push(S(`How the wildcard decided it: ${code(`${n2ip(W.src.addr)} ${n2ip(W.src.wild)}`)} means ${wildWords(W.src.addr, W.src.wild)}.`, wildGrid(W.src.addr, W.src.wild, [{ label: `${P.sn} (source)`, ip: P.src }]))); }
  if (dir !== 'vty') steps.push(S(std ? `<b>Standard</b> ACLs only check the <b>source</b> address. Place them <b>close to the destination</b>, or you'd block that source from reaching everything else too.` : `<b>Extended</b> ACLs check source, destination, protocol and port. Place them <b>close to the source</b> so unwanted traffic is dropped before it crosses the network.`, list));
  if (C) steps.push(Q(`Is ${pktTxt(C, std)} permitted or denied by ACL ${esc(name)}?`, C.permit ? 'Permitted' : 'Denied', [C.permit ? 'Denied' : 'Permitted'], C.idx >= 0 ? `Line ${ents[C.idx].seq ?? C.idx + 1} (${esc(aclEntryText(acl.type, ents[C.idx]))}) is the first match.` : 'No line matches, so the implicit deny any drops it.'));
  return { title: `ACL ${name} on ${d.hostname}${dir === 'vty' ? ' VTY' : ' ' + sh(ifn) + ' ' + dir}`, diagram: true, steps };
}

// ---------- NAT ----------
function natScene(net, d, showing) {
  const N = d.nat;
  const rule = N.rules[0];
  const ins = Object.keys(d.ifaces).filter(n => d.ifaces[n].nat === 'inside'), outs = Object.keys(d.ifaces).filter(n => d.ifaces[n].nat === 'outside');
  let il = null, ig = null, ol = null;
  const tr = N.trans.find(t => t.ol != null);
  if (tr) { il = tr.il; ig = tr.ig; ol = tr.ol; }
  else if (rule?.type === 'static') { il = rule.local; ig = rule.global; }
  else if (rule) {
    const acl = d.acls[rule.acl];
    il = hosts(net).find(h => acl && acl.entries.some(e => !e.remark && e.action === 'permit' && aclMatch(acl.type, e, { src: h.ip, dst: 0, proto: 'icmp' })))?.ip ?? null;
    ig = rule.iface ? d.ifaces[rule.iface]?.ip : N.pools[rule.pool]?.start;
  }
  if (il == null && !showing) return null;
  if (il == null) return { title: `NAT on ${d.hostname}`, diagram: true, steps: [S(`No translation rule yet. NAT needs: inside/outside interfaces (${code('ip nat inside')}, ${code('ip nat outside')}) and a rule (${code('ip nat inside source …')}).`, '')] };
  const inIf = ins[0] || outIf(net, d.name, il);
  if (ol == null) {
    const oIf = outs[0] || null;
    ol = hosts(net).find(h => h.ip !== il && (oIf ? outIf(net, d.name, h.ip) === oIf : outIf(net, d.name, h.ip) !== inIf))?.ip ?? null;
    if (ol == null && oIf) { const p = d.ifaces[oIf].link; ol = p ? net.devs[p.d].ifaces[p.i].ip : null; }
  }
  const oIf = outs[0] || (ol != null ? outIf(net, d.name, ol) : null);
  const pat = rule && (rule.overload || rule.iface);
  const kind = !rule ? '' : rule.type === 'static' ? 'static' : pat ? 'pat' : 'dynamic';
  const inN = nameOf(net, il), outN = ol != null ? nameOf(net, ol) : 'the server';
  const pos = [3, 37, 70];
  const pkt = (from, to, src, dst, note = '') => `<div class="nat-track"><div class="nat-pkt" style="--from:${pos[from]}%;--to:${pos[to]}%"><span>src ${src}</span><span>dst ${dst}</span>${note}</div></div>`;
  const zones = hot => `<div class="nat-zones"><div class="nat-z in ${hot === 0 ? 'hot' : ''}"><i>INSIDE (private)</i><b>${esc(inN)}</b><span>inside local<br><code>${ip(il)}</code></span></div><div class="nat-z rt ${hot === 1 ? 'hot' : ''}"><b>${esc(d.hostname)}</b><span>${inIf ? `${sh(inIf)} = ${ins.includes(inIf) ? 'inside ✓' : '<span class="cx-bad">inside? not set</span>'}` : ''}<br>${oIf ? `${sh(oIf)} = ${outs.includes(oIf) ? 'outside ✓' : '<span class="cx-bad">outside? not set</span>'}` : ''}</span></div><div class="nat-z out ${hot === 2 ? 'hot' : ''}"><i>OUTSIDE (public)</i><b>${esc(outN)}</b><span>outside global<br><code>${ip(ol)}</code></span></div></div>`;
  const how = kind === 'static' ? `<b>Static NAT</b>: a permanent one-to-one mapping ${ip(il)} ↔ ${ip(ig)}. Because it's permanent, outside hosts can also <b>start</b> connections to ${ip(ig)}. That's how you publish an inside server.`
    : kind === 'pat' ? `<b>PAT (overload)</b>: every inside host shares ${ip(ig)}. The router tells the conversations apart by giving each one its own source <b>port</b>. This is how a home router works.`
      : `<b>Dynamic NAT</b>: ${ip(il)} matched ACL ${esc(rule.acl)}, so it borrows a free address from pool <b>${esc(rule.pool)}</b>. When the pool runs out, new hosts can't get out.`;
  const aclNote = rule?.acl ? ` Note: ACL ${esc(rule.acl)} here doesn't block anything. It only <b>selects</b> which inside addresses get translated.` : '';
  const rows = [];
  for (const r of N.rules.filter(x => x.type === 'static')) rows.push(['---', n2ip(r.global), n2ip(r.local), '---', '---']);
  for (const t of N.trans.slice(-6)) rows.push([t.proto || '---', ip(t.ig) + (t.igPort != null && pat ? ':' + t.igPort : ''), ip(t.il) + (t.ilPort != null && pat ? ':' + t.ilPort : ''), ip(t.ol), ip(t.ol)]);
  if (!rows.length) rows.push(['icmp', ip(ig), ip(il), ip(ol), ip(ol)]);
  const tt = `<table class="cx-t nat-t"><tr><th>Pro</th><th class="g">Inside global</th><th class="l">Inside local</th><th>Outside local</th><th>Outside global</th></tr>${rows.map((r, k) => `<tr style="--k:${k}">${r.map((c, j) => `<td class="${j === 1 ? 'g' : j === 2 ? 'l' : ''}">${c}</td>`).join('')}</tr>`).join('')}</table>`;
  const rtrIp = inIf ? d.ifaces[inIf]?.ip : null;
  return { title: `NAT on ${d.hostname}`, diagram: true, steps: [
    S(`NAT needs to know which side is which: ${code('ip nat inside')} on ${inIf ? sh(inIf) : 'the LAN side'} and ${code('ip nat outside')} on ${oIf ? sh(oIf) : 'the internet side'}. Translation happens only when a packet <b>crosses</b> from one to the other.${(!ins.length || !outs.length) ? ' <b>Not set yet: mark them next!</b>' : ''}`, zones(1)),
    S(`${esc(inN)} sends a packet. Its source is its real private address: the <b>inside local</b> ${ip(il)}. Private (RFC 1918) addresses such as 10.x, 172.16–31.x and 192.168.x are not routed on the internet.`, zones(0) + pkt(0, 0, `<b class="l">${ip(il)}</b>`, ip(ol))),
    S(`${d.hostname} rewrites the source: ${ip(il)} → <b>${ip(ig)}</b>, the <b>inside global</b> address. ${how}${aclNote}`, zones(1) + pkt(0, 1, `<s>${ip(il)}</s> <b class="g">${ip(ig)}${pat ? ':port' : ''}</b>`, ip(ol))),
    S(`On the outside, ${esc(outN)} only ever sees <b>${ip(ig)}</b>. The server's address is the <b>outside global</b> (and <b>outside local</b>: they're the same unless you also translate outside addresses).`, zones(2) + pkt(1, 2, `<b class="g">${ip(ig)}</b>`, ip(ol))),
    S(`The reply comes back addressed to ${ip(ig)}. ${d.hostname} looks it up in its <b>translation table</b> and swaps the destination back to ${ip(il)}.`, zones(1) + pkt(2, 0, ip(ol), `<s>${ip(ig)}</s> <b class="l">${ip(il)}</b>`)),
    S(`${code('show ip nat translations')} reads: <b>Inside global</b>, <b>Inside local</b>, Outside local, Outside global. Memory trick: <b>Inside</b> = your host, <b>Outside</b> = the other end; <b>Local</b> = the address as seen inside, <b>Global</b> = as seen outside.${kind === 'static' ? ' The static entry (Pro ---) is always there.' : ''}`, tt),
    Q('In this lab, which address is the <b>inside global</b>?', ip(ig), [ip(il), ip(ol), ip(rtrIp)], `${ip(ig)} is what the inside host looks like from the outside.`),
  ] };
}

// ---------- VLANs & trunks (topology) ----------
function vlanScene(lab, net, sw) {
  const d = net.devs[sw];
  const linked = Object.keys(d.ifaces).filter(n => d.ifaces[n].sw && d.ifaces[n].link).sort(ifaceSort);
  const acc = linked.filter(n => net.opMode(sw, n) === 'access');
  const trk = linked.filter(n => net.opMode(sw, n) === 'trunk');
  const peer = n => d.ifaces[n].link;
  const at = tbl(['Port', 'VLAN', 'Device'], acc.map(n => [sh(n), d.ifaces[n].sw.access, peer(n).d]));
  const H = acc.map(n => peer(n).d).find(x => ['pc', 'server'].includes(net.devs[x]?.kind));
  const steps = [{ focus: [sw, ...acc.map(n => peer(n).d)], stage: at, caption: `Each <b>access</b> port on ${sw} belongs to one VLAN. A VLAN is its own <b>broadcast domain</b>, as if it were a separate switch. Devices in different VLANs can't talk without a router.` }];
  let v = null, members = [];
  if (H) {
    const hd = net.devs[H], hi = Object.keys(hd.ifaces)[0];
    v = d.ifaces[acc.find(n => peer(n).d === H)].sw.access;
    members = net.segMembers(H, hi).map(m => m.d).filter(x => x !== H && lab.devices.some(y => y.name === x));
    steps.push({ focus: [H, ...members], moves: members.map(x => ({ path: devPath(lab, net, H, x), label: 'bcast', cls: 'arp' })), stage: at, caption: `A broadcast from ${H} (VLAN ${v}) reaches only VLAN ${v}: ${members.join(', ') || 'nobody else'}. Everything in other VLANs never sees it.` });
  }
  if (trk.length) {
    const tt = tbl(['Trunk port', 'To', 'Native VLAN', 'Far-end native', 'Allowed'], trk.map(n => { const p = peer(n), pi = net.devs[p.d].ifaces[p.i]; const fn = pi.sw ? pi.sw.native : '—'; return [sh(n), `${p.d} ${sh(p.i)}`, d.ifaces[n].sw.native, pi.sw ? `${fn} ${ok(fn === d.ifaces[n].sw.native)}` : 'router', d.ifaces[n].sw.allowed ? d.ifaces[n].sw.allowed.join(',') : 'all']; }));
    const tp = peer(trk[0]).d;
    steps.push({ focus: [sw, tp], moves: [{ path: [sw, tp], label: `VLAN ${v ?? 10}` }], stage: tt, stack: { mode: 'swap', hot: ['tag'], layers: { dmac: 'next device', smac: 'sender', sip: 'unchanged', dip: 'unchanged', ttl: '—', l4name: 'TCP/UDP/ICMP', l4: 'unchanged', tag: v ?? 10 } },
      caption: `A <b>trunk</b> carries <b>every</b> VLAN over one link. Each frame gets an <b>802.1Q tag</b> (4 bytes, containing the VLAN number) so the far switch knows which VLAN it belongs to. The tag is removed before the frame leaves on an access port.` });
    steps.push({ focus: [sw, tp], stage: tt, stack: null, caption: `The <b>native VLAN</b> crosses the trunk <b>untagged</b>, and it must match on both ends (a mismatch leaks traffic between VLANs and CDP complains). Best practice: use an unused VLAN as native, not VLAN 1.` });
  }
  const others = acc.filter(n => d.ifaces[n].sw.access !== v).map(n => peer(n).d).filter(x => ['pc', 'server'].includes(net.devs[x]?.kind));
  steps.push(H && members.length && others.length
    ? Q(`${H} (VLAN ${v}) sends a broadcast. Which device receives it?`, members[0], others, `Only devices in VLAN ${v} share ${H}'s broadcast domain.`)
    : Q('Which kind of switch port adds 802.1Q VLAN tags to frames?', 'Trunk port', ['Access port', 'Console port', 'Any port in VLAN 1'], 'Access ports carry one VLAN untagged; trunks tag frames so many VLANs share one link.'));
  return { title: `VLANs and trunks on ${sw}`, steps };
}

// ---------- router-on-a-stick (topology) ----------
function roasScene(lab, net, r) {
  const d = net.devs[r];
  const subs = Object.keys(d.ifaces).filter(n => isSub(n) && d.ifaces[n].dot1q != null).sort(ifaceSort);
  if (subs.filter(n => d.ifaces[n].ip != null).length < 2) return null;
  const st = tbl(['Subinterface', 'VLAN (dot1Q)', 'IP = gateway for that VLAN', 'Status'], subs.map(n => [sh(n), d.ifaces[n].dot1q, d.ifaces[n].ip != null ? `${n2ip(d.ifaces[n].ip)}/${maskLen(d.ifaces[n].mask)}` : '<span class="cx-bad">no IP</span>', net.up(r, n) ? 'up' : '<span class="cx-bad">down</span>']));
  const phys = parentOf(subs[0]);
  const pl = d.ifaces[phys].link;
  const swOk = pl && net.devs[pl.d].ifaces[pl.i].sw ? net.opMode(pl.d, pl.i) === 'trunk' : null;
  const hs = hosts(net).map(h => ({ ...h, gw: net.devs[h.name].gw, sub: subs.find(n => d.ifaces[n].ip != null && d.ifaces[n].ip === net.devs[h.name].gw) })).filter(h => h.sub);
  const h1 = hs[0], h2 = hs.find(h => h.sub !== h1?.sub);
  const steps = [
    { focus: [r], stage: st, caption: `<b>Router-on-a-stick</b>: one physical link (${sh(phys)}) carries many VLANs to the router. Each <b>subinterface</b> handles one VLAN and is that VLAN's default gateway.` },
    { focus: [r], stage: st, caption: `${code('encapsulation dot1Q N')} tells a subinterface which 802.1Q tag it owns. It must come <b>before</b> the IP address, and the physical interface needs ${code('no shutdown')}.` },
  ];
  if (h1 && h2) {
    const v1 = d.ifaces[h1.sub].dot1q, v2 = d.ifaces[h2.sub].dot1q;
    steps.push({ focus: devPath(lab, net, h1.name, r), moves: [{ path: devPath(lab, net, h1.name, r), label: `VLAN ${v1}` }], stack: { mode: 'swap', hot: ['tag'], layers: { dmac: d.ifaces[phys].mac, smac: '…', sip: n2ip(h1.ip), dip: n2ip(h2.ip), ttl: 128, tag: v1 } }, caption: `${h1.name} (VLAN ${v1}) sends to ${h2.name}, which is on another network, so it goes to its gateway ${n2ip(h1.gw)}. The switch carries it up the trunk <b>tagged ${v1}</b>, and the router receives it on ${sh(h1.sub)}.` });
    steps.push({ focus: devPath(lab, net, r, h2.name), moves: [{ path: devPath(lab, net, r, h2.name), label: `VLAN ${v2}` }], stack: { mode: 'swap', hot: ['tag', 'eth'], layers: { dmac: '…', smac: d.ifaces[phys].mac, sip: n2ip(h1.ip), dip: n2ip(h2.ip), ttl: 127, tag: v2 } }, caption: `The router routes it from ${sh(h1.sub)} to ${sh(h2.sub)} and sends it back down the <b>same cable</b>, now tagged <b>${v2}</b>. The switch strips the tag and delivers it to ${h2.name}.` });
  }
  steps.push({ focus: [r], stack: null, stage: tbl(['Check', 'OK?'], [[`Switch port to ${r} is a trunk`, swOk == null ? '—' : ok(swOk)], [`${sh(phys)} is not shut down`, ok(!d.ifaces[phys].shutdown)], ['Each subinterface has dot1Q + an IP', ok(subs.every(n => d.ifaces[n].ip != null))], ['PCs use their subinterface IP as gateway', ok(hs.length > 0)]]), caption: 'If inter-VLAN routing fails, check these in order:' });
  if (h2) steps.push(Q(`Which default gateway should hosts in VLAN ${d.ifaces[h2.sub].dot1q} use?`, n2ip(d.ifaces[h2.sub].ip), subs.filter(n => n !== h2.sub && d.ifaces[n].ip != null).map(n => n2ip(d.ifaces[n].ip)).concat([n2ip(h2.ip), '0.0.0.0']), `The subinterface for VLAN ${d.ifaces[h2.sub].dot1q} is that VLAN's gateway.`));
  return { title: `Router-on-a-stick on ${r}`, steps };
}

// ---------- port security ----------
function portSecScene(net, d, ifn) {
  if (!ifn || !d.ifaces[ifn]?.sw) ifn = Object.keys(d.ifaces).find(n => d.ifaces[n].errdisabled) || Object.keys(d.ifaces).find(n => d.ifaces[n].sw?.ps.on);
  if (!ifn) return null;
  const i = d.ifaces[ifn], ps = i.sw.ps;
  const owner = m => Object.values(net.devs).find(x => Object.values(x.ifaces).some(y => y.mac === m))?.name || 'unknown';
  const set = tbl(['Setting', `${sh(ifn)}`], [['Mode', i.sw.mode === 'access' ? 'access ✓' : `<span class="cx-bad">${i.sw.mode} (must be access)</span>`], ['Port security', ps.on ? 'enabled' : '<span class="cx-bad">not enabled</span>'], ['Maximum MACs', ps.max], ['Sticky learning', ps.sticky ? 'yes' : 'no'], ['Violation mode', `<b>${ps.violation}</b>`], ['Status', i.errdisabled ? '<span class="cx-bad">err-disabled</span>' : net.up(d.name, ifn) ? 'up' : 'down']]);
  const macs = ps.macs.length ? tbl(['Allowed MAC', 'Device'], ps.macs.map(m => [code(m), owner(m)])) : '<p class="muted">No MAC learned yet: the first device(s) to send frames fill the list.</p>';
  const vt = tbl(['Mode', 'Drops frames', 'Log + counter', 'Port shut down'], [['protect', ok(true), ok(false), ok(false)], ['restrict', ok(true), ok(true), ok(false)], ['shutdown (default)', ok(true), ok(true), ok(true) + ' err-disabled']], ['protect', 'restrict', 'shutdown'].map(v => (ps.violation === v ? 'win' : '')));
  return { title: `Port security on ${d.hostname} ${sh(ifn)}`, diagram: true, steps: [
    S(`Port security limits <b>which devices</b> (MAC addresses) may use an access port. It stops someone unplugging the office PC and plugging in their own device or a rogue switch. The port must be in <b>access</b> mode first.`, set),
    S(`Allowed MACs come from: ${code('mac-address xxxx.xxxx.xxxx')} (static), dynamic learning, or <b>sticky</b>, which learns them and writes them into the running-config (save it!). Up to <b>${ps.max}</b> here:`, macs),
    S(`When MAC number ${ps.max + 1} (or an unknown one) shows up, the <b>violation</b> action happens. ${d.hostname} uses <b>${ps.violation}</b>.`, vt),
    S(i.errdisabled ? `⚠ ${sh(ifn)} is <b>err-disabled</b> right now. To recover: remove the unauthorised device, then ${code('shutdown')} and ${code('no shutdown')} on the port.` : `With <b>shutdown</b> mode the port goes <b>err-disabled</b> (status down, LED off). Recovery is manual: remove the cause, then ${code('shutdown')} followed by ${code('no shutdown')}. Check with ${code('show port-security interface ' + sh(ifn))}.`, set),
    Q('Which violation mode drops the frames and logs/counts the violation, but keeps the port up?', 'restrict', ['protect', 'shutdown', 'sticky'], 'protect drops silently, restrict drops and logs, shutdown err-disables the port.'),
  ] };
}

export const portSecConcept = (net, d, ifn) => { const sc = portSecScene(net, d, ifn); const ap = sc && applyFor('psviol', d, ifn); if (ap) sc.steps.push(ap); return sc; };

// ---------- SSH ----------
function sshScene(d) {
  const v = d.lines.vty;
  const tr = v.transport || ['all'];
  const items = [
    ['Hostname is not the default', !/^(Router|Switch)$/.test(d.hostname), code('hostname R1')],
    ['Domain name', !!d.domainName, code('ip domain-name example.com')],
    ['RSA key (at least 768 bits for SSH v2)', d.rsa >= 768, code('crypto key generate rsa') + ' → 1024'],
    ['Local user account', Object.keys(d.users).length > 0, code('username admin secret …')],
    ['VTY asks for that user', v.login === 'local', code('login local') + ' under line vty'],
    ['Telnet blocked on VTY', tr.length === 1 && tr[0] === 'ssh', code('transport input ssh')],
    ['SSH version 2', d.sshVer === 2, code('ip ssh version 2')],
  ];
  const ck = tbl(['Requirement', d.hostname, 'Command'], items.map(x => [x[0], ok(x[1]), x[2]]), items.map(x => (x[1] ? 'win' : 'lose')));
  const cap = `<div class="cx-caps"><div class="cx-cap bad"><b>Telnet (TCP 23): what a sniffer sees</b><code>Username: admin<br>Password: cisco123<br>R1# show running-config</code></div><div class="cx-cap good"><b>SSH (TCP 22): what a sniffer sees</b><code>8f 3a c1 09 7e 44 d2 b8<br>1c 9e 05 aa 63 f0 2b 71<br>e4 58 0d 96 c3 1f 7a 2e</code></div></div>`;
  return { title: `SSH on ${d.hostname}`, diagram: true, steps: [
    S('<b>Telnet</b> sends everything, including your password, as plain text. Anyone capturing the traffic can read it. <b>SSH</b> encrypts the whole session.', cap),
    S(`SSH needs all of these on ${d.hostname}:`, ck),
    S(`Why each matters: the RSA key is named <b>hostname.domain-name</b>, so both must exist first. SSH v2 needs a key of at least 768 bits (1024 is typical). ${code('login local')} makes VTY ask for a username from the local list, and ${code('transport input ssh')} refuses Telnet.`, ck),
    Q(`Why must you set the hostname and domain name <b>before</b> ${code('crypto key generate rsa')}?`, 'The RSA key is named from hostname.domain-name', ['They become the SSH password', 'They switch the VTY lines on', 'SSH uses them as the encryption key itself'], 'IOS refuses to generate the key without them, because the key is named after them.'),
  ] };
}

// ---------- EtherChannel ----------
const LACP_OK = (a, b) => (a === 'on' && b === 'on') || (['active', 'passive'].includes(a) && ['active', 'passive'].includes(b) && (a === 'active' || b === 'active')) || (['desirable', 'auto'].includes(a) && ['desirable', 'auto'].includes(b) && (a === 'desirable' || b === 'desirable'));
function etherScene(net, d) {
  const mem = Object.keys(d.ifaces).filter(n => d.ifaces[n].sw?.channel).sort(ifaceSort);
  if (!mem.length) return null;
  const rows = mem.map(n => { const c = d.ifaces[n].sw.channel, p = d.ifaces[n].link, pc = p && net.devs[p.d].ifaces[p.i].sw?.channel; return [sh(n), `Po${c.group}`, c.mode, p ? `${p.d} ${sh(p.i)}` : '—', pc ? pc.mode : '<span class="cx-bad">not in a group</span>', ok(!!pc && LACP_OK(c.mode, pc.mode))]; });
  const t = tbl(['Port', 'Bundle', 'Mode here', 'Other end', 'Mode there', 'Forms?'], rows, rows.map(r => (r[5].includes('✓') ? 'win' : 'lose')));
  const my = d.ifaces[mem[0]].sw.channel.mode, pl = d.ifaces[mem[0]].link, theirs = pl && net.devs[pl.d].ifaces[pl.i].sw?.channel?.mode;
  const M = ['active', 'passive', 'on'];
  const mx = `<table class="cx-t cx-mx"><tr><th></th>${M.map(m => `<th>${m}</th>`).join('')}</tr>${M.map(a => `<tr><th>${a}</th>${M.map(b => `<td class="${a === my && b === theirs ? 'cur' : ''}">${ok(LACP_OK(a, b))}</td>`).join('')}</tr>`).join('')}</table>`;
  return { title: `EtherChannel on ${d.hostname}`, diagram: true, steps: [
    S('<b>EtherChannel</b> bundles several physical links into one logical link (Port-channel). Without it, spanning tree blocks all but one parallel link. With it, you use the bandwidth of all of them, and they back each other up.', t),
    S(`Both ends must agree. <b>LACP</b> (standard): active starts negotiating, passive only answers. <b>on</b> forces the bundle without any negotiation. The highlighted cell is your current pair.`, mx),
    S(`Every member must match: <b>speed, duplex, access/trunk mode, native VLAN and allowed VLANs</b>. Configure trunk settings on ${code('interface port-channel N')} so they apply to all members. Verify with ${code('show etherchannel summary')} (look for <b>SU</b> and <b>P</b>).`, t),
    Q('Both ends use <code>channel-group 1 mode passive</code>. Does the EtherChannel form?', 'No: both only wait, so nobody starts LACP', ['Yes', 'Yes, but only for VLAN 1', 'Yes, as PAgP instead'], 'At least one side must be active (or both on).'),
  ] };
}

// ---------- tracert (topology) ----------
export function traceScene(lab, net, src, dstIp, res) {
  const hops = res.hops || [];
  if (hops.length < 2) return null;
  const pathTo = k => { const p = []; for (let j = 0; j < k; j++) { const s = devPath(lab, net, hops[j].dev, hops[j + 1].dev); p.push(...(p.length ? s.slice(1) : s)); } return p; };
  const steps = [{ focus: [src], caption: `<b>tracert</b> finds each router on the path using the IP <b>TTL</b> field. Every router lowers TTL by 1. When it reaches 0, the router drops the packet and sends back an ICMP <b>Time Exceeded</b>, revealing its address.` }];
  let ttl = 0;
  for (let k = 1; k < hops.length; k++) {
    const h = hops[k], isR = net.devs[h.dev].kind === 'router';
    if (!isR && k !== hops.length - 1) continue;
    ttl++;
    const path = pathTo(k), last = k === hops.length - 1 && res.ok;
    steps.push({ focus: path, moves: [{ path, label: `TTL ${ttl}` }], mark: { dev: h.dev, kind: last ? 'ok' : 'x' },
      caption: last ? `TTL ${ttl} is enough to reach <b>${h.dev}</b> (${dstIp}). It answers with an Echo Reply, so tracert stops: line ${ttl} of the output.`
        : `TTL = ${ttl}: <b>${h.dev}</b> lowers it to 0, drops the packet and replies "Time Exceeded" from ${ip(h.ip)}. That's line ${ttl} of the output.` });
  }
  if (!res.ok) steps.push({ focus: [hops[hops.length - 1].dev], caption: `After ${hops[hops.length - 1].dev}, nothing answers: <b>* * * Request timed out</b>. The problem is at or just after the last router listed. Check its routing table and the next link.` });
  steps.push(Q('In tracert output, what does each numbered line represent?', 'One router (hop) on the path', ['One ping attempt', 'One switch on the path', 'One DNS lookup'], 'Switches don\'t touch TTL, so only routers (and the destination) appear.'));
  return { title: `Traceroute: ${src} → ${dstIp}`, steps };
}

// ---------- dispatcher ----------
// returns { key, scene } for a just-run command, or null. key limits auto-play to once per lab.
// ---------- "Apply it": after the explanation, type the real commands ----------
const physIfs = d => Object.keys(d.ifaces).filter(n => !isSub(n) && !/^(Loopback|Vlan|Port-channel)/.test(n)).sort(ifaceSort);
const gigOf = d => physIfs(d).find(n => n.startsWith('GigabitEthernet')) || physIfs(d)[0] || 'GigabitEthernet0/0';
const gig2Of = d => physIfs(d).filter(n => n.startsWith('GigabitEthernet'))[1] || gigOf(d);
const accOf = (d, k = 5) => physIfs(d).find(n => n === `FastEthernet0/${k}`) || physIfs(d)[k - 1] || 'FastEthernet0/5';
const AP = (task, lines, why) => ({ caption: 'Now use it: type the command(s) as you would on the real device.', stage: '', apply: { task, lines, why } });
const L = (p, a, hint) => ({ p, a: [].concat(a), hint });
const pidOf = d => d.ospf?.pid ?? 1;
const APPLY = {
  modes: d => { const h = d.hostname, i = d.kind === 'switch' ? accOf(d, 1) : gigOf(d); return AP(`Starting at user EXEC on ${h}, get into interface configuration for ${code(sh(i))}.`, [L(h + '>', 'enable'), L(h + '#', 'configure terminal', 'conf t'), L(h + '(config)#', `interface ${i}`, `int ${sh(i)}`)], 'enable → configure terminal → interface: each step unlocks the next mode.'); },
  save: d => AP(`Save ${d.hostname}'s configuration so it survives a reload.`, [L(d.hostname + '#', ['copy running-config startup-config', 'write memory', 'write'], 'copy run start')], 'This copies RAM (running-config) into NVRAM (startup-config).'),
  ssh: d => { const h = d.hostname; return AP(`Allow <b>only SSH</b> into ${h}: set the domain name ${code('ccna.lab')}, generate RSA keys, then lock VTY lines 0–4 to SSH.`, [L(h + '(config)#', 'ip domain-name ccna.lab'), L(h + '(config)#', ['crypto key generate rsa', 'crypto key generate rsa modulus 1024', 'crypto key generate rsa modulus 2048', 'crypto key generate rsa general-keys modulus 1024', 'crypto key generate rsa general-keys modulus 2048']), L(h + '(config)#', 'line vty 0 4'), L(h + '(config-line)#', 'transport input ssh')], 'Telnet is now refused; SSH sessions are encrypted with the new keys.'); },
  pw: d => AP(`Protect privileged EXEC on ${d.hostname} with the <b>hashed</b> password ${code('class')}.`, [L(d.hostname + '(config)#', 'enable secret class', 'enable secret …')], '<code>enable secret</code> is stored as a hash and beats <code>enable password</code>.'),
  ifstatus: d => { const i = d.kind === 'switch' ? accOf(d, 1) : gigOf(d); return AP(`${code(sh(i))} on ${d.hostname} is administratively down. Bring it up.`, [L(d.hostname + '(config)#', `interface ${i}`), L(d.hostname + '(config-if)#', 'no shutdown')], 'Router interfaces start shut down; <code>no shutdown</code> enables them.'); },
  hostip: d => d.kind === 'switch'
    ? AP(`Give ${d.hostname} the management address 192.168.1.2/24 on VLAN 1 with gateway 192.168.1.1.`, [L(d.hostname + '(config)#', 'interface vlan 1'), L(d.hostname + '(config-if)#', 'ip address 192.168.1.2 255.255.255.0'), L(d.hostname + '(config-if)#', 'no shutdown'), L(d.hostname + '(config-if)#', ['exit', 'end']), L(d.hostname + '(config)#', 'ip default-gateway 192.168.1.1')], 'The SVI gives the switch an address for SSH/ping; the default gateway lets it reply to other networks.')
    : AP(`On ${d.name}, display the IP address, subnet mask and default gateway.`, [L('C:\\>', ['ipconfig', 'ipconfig /all'])], '<code>ipconfig</code> shows the host\'s Layer 3 settings.'),
  arp: d => d.kind === 'router' ? AP(`Show ${d.hostname}'s ARP table.`, [L(d.hostname + '#', ['show ip arp', 'show arp'])], 'Each entry maps a neighbor IP to its MAC.') : AP(`Show ${d.name}'s ARP cache.`, [L('C:\\>', 'arp -a')], 'Remote hosts never appear here, only the gateway and local hosts.'),
  mac: d => AP(`Show which MAC addresses ${d.hostname} has learned on which ports.`, [L(d.hostname + '#', ['show mac address-table', 'show mac-address-table'])], 'Dynamic entries are learned from the source MAC of incoming frames.'),
  rid: d => { const h = d.hostname; return AP(`Set ${h}'s OSPF Router ID to 1.1.1.1 (OSPF process ${pidOf(d)}), then reset OSPF so the new ID is used.`, [L(h + '(config)#', `router ospf ${pidOf(d)}`), L(h + '(config-router)#', 'router-id 1.1.1.1'), L(h + '(config-router)#', 'end'), L(h + '#', 'clear ip ospf process')], 'A changed router-id only takes effect after the OSPF process restarts (or a reload).'); },
  'wild-ospf': d => AP(`Advertise the whole <b>172.16.8.0/22</b> network into OSPF area 0.`, [L(d.hostname + '(config-router)#', 'network 172.16.8.0 0.0.3.255 area 0', '/22 = 255.255.252.0 → wildcard 0.0.3.255')], '255.255.255.255 − 255.255.252.0 = 0.0.3.255.'),
  passive: d => { const i = gig2Of(d); return AP(`On ${d.hostname}, stop OSPF Hellos out of the LAN port ${code(sh(i))} (OSPF process ${pidOf(d)}) but keep advertising its network.`, [L(d.hostname + '(config)#', `router ospf ${pidOf(d)}`), L(d.hostname + '(config-router)#', `passive-interface ${i}`)], 'Passive interfaces are silent but their networks are still advertised.'); },
  dr: d => { const i = gigOf(d); return AP(`Make ${d.hostname} <b>never</b> become DR or BDR on ${code(sh(i))}.`, [L(d.hostname + '(config)#', `interface ${i}`), L(d.hostname + '(config-if)#', 'ip ospf priority 0')], 'Priority 0 = ineligible. (Already-elected DRs keep their role until OSPF resets.)'); },
  cost: d => AP(`Change ${d.hostname}'s OSPF reference bandwidth so a 1 Gbps link gets cost 1 and 100 Mbps gets cost 10.`, [L(d.hostname + '(config)#', `router ospf ${pidOf(d)}`), L(d.hostname + '(config-router)#', 'auto-cost reference-bandwidth 1000', 'the value is in Mbps')], 'Cost = reference ÷ bandwidth = 1000 ÷ 1000 = 1. Set the same value on every router.'),
  timers: d => { const i = gigOf(d); return AP(`Set Hello 5 s and Dead 20 s on ${d.hostname} ${code(sh(i))}.`, [L(d.hostname + '(config)#', `interface ${i}`), L(d.hostname + '(config-if)#', 'ip ospf hello-interval 5'), L(d.hostname + '(config-if)#', 'ip ospf dead-interval 20')], 'Do the same on the neighbor, or the adjacency drops.'); },
  defroute: d => AP(`${d.hostname} has a static default route to the ISP. Share it with every OSPF router.`, [L(d.hostname + '(config)#', `router ospf ${pidOf(d)}`), L(d.hostname + '(config-router)#', 'default-information originate')], 'Other routers now learn O*E2 0.0.0.0/0 pointing back here.'),
  static: d => AP(`Send traffic for every unknown network from ${d.hostname} to the ISP at 209.165.200.225.`, [L(d.hostname + '(config)#', 'ip route 0.0.0.0 0.0.0.0 209.165.200.225', 'ip route <network> <mask> <next hop>')], '0.0.0.0 0.0.0.0 matches everything: the default route (S*).'),
  rt: d => AP(`Show only the OSPF-learned routes on ${d.hostname}.`, [L(d.hostname + '#', 'show ip route ospf')], 'You can filter <code>show ip route</code> by source: connected, static, ospf…'),
  nbr: d => AP(`List ${d.hostname}'s OSPF neighbors and their states.`, [L(d.hostname + '#', 'show ip ospf neighbor')], 'Look for FULL (or 2WAY/DROTHER between two DROTHERs).'),
  acl: d => { const i = gig2Of(d), h = d.hostname; return AP(`On ${h}: build standard ACL 10 that blocks host 192.168.10.10 and allows everyone else, then apply it <b>outbound</b> on ${code(sh(i))}.`, [L(h + '(config)#', ['access-list 10 deny host 192.168.10.10', 'access-list 10 deny 192.168.10.10 0.0.0.0', 'access-list 10 deny 192.168.10.10']), L(h + '(config)#', ['access-list 10 permit any', 'access-list 10 permit 0.0.0.0 255.255.255.255'], 'without it, the implicit deny blocks everyone'), L(h + '(config)#', `interface ${i}`), L(h + '(config-if)#', 'ip access-group 10 out')], 'Standard ACLs go close to the destination; the permit any stops the implicit deny from blocking everything else.'); },
  'acl-show': d => APPLY.acl(d),
  'wild-acl': d => AP(`In ACL 5, permit the whole <b>10.1.16.0/20</b> network.`, [L(d.hostname + '(config)#', 'access-list 5 permit 10.1.16.0 0.0.15.255', '/20 → mask 255.255.240.0 → wildcard 0.0.15.255')], 'Wildcard = 255.255.255.255 − subnet mask.'),
  nat: d => { const i = gig2Of(d), h = d.hostname; return AP(`Configure PAT on ${h}: hosts in 192.168.1.0/24 share the address of ${code(sh(i))}.`, [L(h + '(config)#', 'access-list 1 permit 192.168.1.0 0.0.0.255'), L(h + '(config)#', `ip nat inside source list 1 interface ${i} overload`, 'ip nat inside source list 1 interface … overload')], 'The ACL picks who is translated; overload = PAT (many inside hosts, one public IP, different ports). Also mark the interfaces ip nat inside / outside.'); },
  'nat-show': d => AP(`Clear all dynamic NAT translations on ${d.hostname}.`, [L(d.hostname + '#', 'clear ip nat translation *')], 'Handy after changing NAT config; static entries stay.'),
  vlan: d => { const h = d.hostname, i = accOf(d, 6); return AP(`On ${h}: create VLAN 20 named SALES and put ${code(sh(i))} into it as an access port.`, [L(h + '(config)#', 'vlan 20'), L(h + '(config-vlan)#', 'name SALES'), L(h + '(config-vlan)#', ['exit', 'end']), L(h + '(config)#', `interface ${i}`), L(h + '(config-if)#', 'switchport mode access'), L(h + '(config-if)#', 'switchport access vlan 20')], 'The port now belongs to VLAN 20\'s broadcast domain.'); },
  'vlan-trunk': d => { const h = d.hostname, i = physIfs(d).find(n => n.startsWith('GigabitEthernet')) || accOf(d, 1); return AP(`Make ${code(sh(i))} on ${h} a trunk with native VLAN 99.`, [L(h + '(config)#', `interface ${i}`), L(h + '(config-if)#', 'switchport mode trunk'), L(h + '(config-if)#', 'switchport trunk native vlan 99')], 'Set the same native VLAN on both ends, or CDP reports a mismatch.'); },
  roas: d => { const i = parentOf(Object.keys(d.ifaces).find(n => isSub(n)) || '') || gigOf(d), h = d.hostname; return AP(`On ${h}, add the router-on-a-stick subinterface for <b>VLAN 30</b> with gateway 192.168.30.1/24 on ${code(sh(i))}.`, [L(h + '(config)#', `interface ${i}.30`), L(h + '(config-subif)#', 'encapsulation dot1q 30', 'encapsulation must come before the IP address'), L(h + '(config-subif)#', 'ip address 192.168.30.1 255.255.255.0')], 'The tag (dot1Q 30) ties the subinterface to VLAN 30; its IP is that VLAN\'s default gateway.'); },
  portsec: d => { const h = d.hostname, i = accOf(d, 5); return AP(`On ${code(sh(i))}: allow 2 MAC addresses, learn them <b>sticky</b>, and <b>restrict</b> violations.`, [L(h + '(config)#', `interface ${i}`), L(h + '(config-if)#', 'switchport mode access', 'port security needs a static access port'), L(h + '(config-if)#', 'switchport port-security'), L(h + '(config-if)#', 'switchport port-security maximum 2'), L(h + '(config-if)#', 'switchport port-security mac-address sticky'), L(h + '(config-if)#', 'switchport port-security violation restrict')], 'Restrict drops and logs offending frames but keeps the port up.'); },
  psviol: (d, ifn) => { const h = d.hostname, i = (ifn && d.ifaces[ifn]) ? ifn : accOf(d, 5); return AP(`A violation err-disabled ${code(sh(i))}. After removing the rogue device, bring the port back.`, [L(h + '(config)#', `interface ${i}`), L(h + '(config-if)#', 'shutdown'), L(h + '(config-if)#', 'no shutdown')], 'An err-disabled port needs shutdown then no shutdown (or errdisable recovery).'); },
  ether: d => { const h = d.hostname, a = accOf(d, 1); const b = a.replace(/\d+$/, n => +n + 1); return AP(`Bundle ${code(sh(a))} and ${code(sh(b))} into EtherChannel 1 with LACP, actively negotiating.`, [L(h + '(config)#', `interface range ${a} - ${b.split('/').pop()}`, 'interface range f0/1 - 2'), L(h + '(config-if-range)#', 'channel-group 1 mode active')], 'active starts LACP; the other side can be active or passive.'); },
};
const applyFor = (key, d, x) => { const k = key.replace(/^g:/, '').split(':')[0]; try { return APPLY[k]?.(d, x) || null; } catch (e) { console.warn('apply', key, e); return null; } };

export function conceptFor(cmd, { lab, net, dev, sess, out }) {
  const d = net.devs[dev]; if (!d || !cmd) return null;
  const c = cmd.trim().replace(/\s+/g, ' ');
  const lc = c.toLowerCase();
  const curIf = sess?.curIfs?.()?.[0] || null;
  const R = (key, fn) => { try { const scene = fn(); if (!scene?.steps?.length) return null; const ap = applyFor(key, d); if (ap) scene.steps.push(ap); return { key, scene }; } catch (e) { console.warn('concept', key, e); return null; } };
  const isNet = d.kind === 'router' || d.kind === 'switch';
  if (/PSECURE_VIOLATION|err-disable/.test(out || '')) { const m = /on port (\S+)\./.exec(out); return R('psviol', () => portSecScene(net, d, m?.[1]?.replace(/\.$/, ''))); }
  if (isNet && /^(enable|disable|configure terminal)$/.test(lc)) return R('g:modes', () => modesScene(d, sess));
  if (/^(copy running-config startup-config|write( memory)?)$/.test(lc)) return R('g:save', () => saveScene(d));
  if (/^(crypto key generate|ip domain[- ]name|transport input|ip ssh |login local|username )/.test(lc)) return R('ssh', () => sshScene(d));
  if (/^(enable (secret|password)|service password-encryption|password |login$)/.test(lc)) return R('g:pw', () => pwScene(net, d));
  if (/^(no shutdown|show ip interface brief)/.test(lc) && isNet) return R('g:ifstatus', () => ifStatusScene(net, d));
  if (/^ipconfig(?! \/(renew|release|dhcp))/.test(lc) && !isNet) return R('hostip', () => hostIpScene(net, d));
  if (/^ip address \d/.test(lc) && d.kind === 'switch' && /^Vlan/.test(curIf || '')) return R('swgw', () => hostIpScene(net, d));
  if (/^ip default-gateway /.test(lc) && d.kind === 'switch') return R('swgw', () => hostIpScene(net, d));
  if (/^(arp -a|show (ip )?arp)/.test(lc)) return R('arp', () => arpScene(net, d, out));
  if (/^show mac[- ]address-table/.test(lc)) return R('mac', () => macScene(lab, net, dev, out));
  if (/^(no )?router-id|^show ip protocols|^show ip ospf$/.test(lc)) return R('rid', () => ridScene(net, d));
  let m = /^network (\S+) (\S+) area (\S+)/.exec(lc);
  if (m) return R('wild-ospf', () => wildOspfScene(net, d, ip2n(m[1]), ip2n(m[2]), m[3], c));
  if (/^(no )?passive-interface/.test(lc)) return R('passive', () => passiveScene(lab, net, d));
  if (/^ip ospf priority|^show ip ospf interface/.test(lc)) return R('dr', () => drScene(net, d, curIf));
  if (/^(ip ospf cost|bandwidth|auto-cost)/.test(lc)) return R('cost', () => costScene(net, d));
  if (/^ip ospf (hello|dead)-interval/.test(lc)) return R('timers', () => timersScene(net, d, curIf));
  if (/^default-information originate/.test(lc)) return R('defroute', () => defRouteScene(lab, net, d));
  if (/^ip route /.test(lc)) return R('static', () => staticScene(net, d, c));
  if (/^show ip route/.test(lc)) return R('g:rt', () => rtScene(net, d));
  if (/^show ip ospf neighbor/.test(lc)) return R('nbr', () => nbrScene(net, d));
  m = /^ip access-group (\S+) (in|out)/.exec(c);
  if (m && curIf) return R(`acl:${m[1]}:${curIf}:${m[2]}`, () => aclScene(lab, net, d, m[1], curIf, m[2]));
  m = /^access-class (\S+)/.exec(c);
  if (m) return R(`acl:${m[1]}:vty`, () => aclScene(lab, net, d, m[1], null, 'vty'));
  if (/^show access-lists/.test(lc)) {
    const ap = Object.keys(d.ifaces).map(n => [n, d.ifaces[n]]).find(([, i]) => i.aclIn || i.aclOut);
    if (ap) return R('acl-show', () => aclScene(lab, net, d, ap[1].aclIn || ap[1].aclOut, ap[0], ap[1].aclIn ? 'in' : 'out'));
  }
  m = /^(?:access-list \S+ )?(?:\d+ )?(permit|deny) (?:(?:ip|tcp|udp|icmp) )?(\d+\.\d+\.\d+\.\d+) (\d+\.\d+\.\d+\.\d+)/.exec(lc);
  if (m && ip2n(m[3]) !== 0 && sess?.dev) return R('wild-acl', () => wildAclScene(net, ip2n(m[2]), ip2n(m[3]), c));
  if (/^show ip nat translations/.test(lc)) return R('nat-show', () => natScene(net, d, true));
  if (/^ip nat (inside source|inside$|outside$)/.test(lc)) return R('nat', () => natScene(net, d, false));
  if (d.kind === 'switch' && /^(switchport (mode trunk|trunk)|show interfaces trunk)/.test(lc)) return R('vlan-trunk', () => vlanScene(lab, net, dev));
  if (d.kind === 'switch' && (/^show vlan/.test(lc) || (/^switchport access vlan/.test(lc) && Object.values(d.ifaces).filter(i => i.sw && i.link && i.sw.mode === 'access' && i.sw.access !== 1).length >= 2))) return R('vlan', () => vlanScene(lab, net, dev));
  if (/^encapsulation dot1q/.test(lc) || (/^ip address \d/.test(lc) && (curIf || '').includes('.'))) return R('roas', () => roasScene(lab, net, dev));
  if (/^(switchport port-security|show port-security)/.test(lc)) return R('portsec', () => portSecScene(net, d, curIf));
  if (/^(channel-group|show etherchannel|interface port-channel)/.test(lc)) return R('ether', () => etherScene(net, d));
  // these explainers bring their own small network (scene.lab / scene.net)
  if (d.kind === 'switch' && /^(show spanning-tree|spanning-tree (mode|vlan|portfast|bpduguard))/.test(lc)) return R('g:stp', () => stpExplainer().scene);
  if (/^ipv6 address \S+ eui-64|^show ipv6 interface/.test(lc)) return R('g:ipv6-addr', () => v6AddrExplainer().scene);
  if (/^(ipv6 unicast-routing|ipv6 address|show ipv6 (route|neighbors))/.test(lc)) return R('g:slaac', () => slaacExplainer().scene);
  if (/^(show (wlan|ap )|wlan |ap name )/.test(lc)) return R('g:wlan', () => wlanExplainer().scene);
  return null;
}
