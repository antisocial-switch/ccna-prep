// "How it works": animated 3D explainers, each built on a real lab network with its solution applied,
// so every address, port and table on screen is a real one. Playable any time, outside the labs.
import { labById } from '../labs/index.js';
import { buildLab, applySolution } from '../labs/kit.js';
import { Session } from '../sim/cli.js';
import { PcSession } from '../sim/pc.js';
import { playScene, ospfScene, sic } from '../labs/anim.js';
import { portSecConcept } from '../labs/concepts.js';
import { sceneForCommand } from '../labs/scenes.js';
import { Topo3D, load3D, webglOK } from '../labs/topo3d.js';
import { stpExplainer, v6AddrExplainer, slaacExplainer, wlanExplainer, wifiJoinExplainer } from '../labs/explainers.js';
import { conceptSeen, markConceptSeen, labPref } from '../store.js';
import { esc } from '../util.js';
import { pixelText } from '../ui/lab.js';
import { tellUser } from '../ui/ask.js';

const X = (id, cat, title, blurb, lab, run, make, own) => ({ id, cat, title, blurb, lab, run, make, own });
const OWN = (id, cat, title, blurb, own) => X(id, cat, title, blurb, null, null, null, own);
const cfg = (dev, ...lines) => [[dev, 'configure terminal'], ...lines.map(l => [dev, l])];
export const EXPLAINERS = [
  X('ping', 'Fundamentals', 'The life of a ping', 'Encapsulation layer by layer, ARP for the gateway, a routing-table lookup and brand-new MAC addresses at every router.', 'ospf-p2p', [['PC1', 'ping 192.168.30.10']]),
  X('arp', 'Fundamentals', 'ARP: finding a MAC address', "Why a PC's ARP cache holds the gateway's MAC address, not the remote host's.", 'ospf-p2p', [['PC1', 'ping 192.168.30.10'], ['PC1', 'arp -a']]),
  X('trace', 'Fundamentals', 'Traceroute and TTL', 'TTL 1, 2, 3…: each router that drops the packet gives away its address.', 'ospf-p2p', [['PC1', 'tracert 192.168.30.10']]),
  X('modes', 'Fundamentals', 'IOS command modes', 'User EXEC → privileged EXEC → global config → interface config, and the fastest way back.', 'ospf-p2p', [['R1', 'disable'], ['R1', 'enable']]),
  X('ifstatus', 'Fundamentals', 'Interface status codes', 'up/up, up/down, down/down and administratively down: what each tells you to fix.', 'ospf-p2p', [['R1', 'show ip interface brief']]),
  X('save', 'Fundamentals', 'running-config vs startup-config', 'RAM vs NVRAM, and what survives a reload.', 'ospf-p2p', [['R1', 'write memory']]),
  X('pw', 'Fundamentals', 'Passwords and enable secret', 'enable password vs enable secret, line passwords, and why type 7 is weak.', 'ospf-p2p', cfg('R1', 'enable secret class')),
  X('mac', 'Switching', 'How a switch learns MAC addresses', 'Learn the source, flood the unknown, forward the known.', 'sw-vlans', [['PC1', 'ping 172.17.10.24'], ['S1', 'show mac address-table']]),
  X('vlan', 'Switching', 'VLANs and 802.1Q trunks', 'Separate broadcast domains on one switch, and the tag that carries a frame between switches.', 'sw-vlans', [['S1', 'show interfaces trunk']]),
  X('roas', 'Switching', 'Router-on-a-stick', 'One router port, one subinterface per VLAN: up the trunk with one tag, back down with another.', 'sw-roas', [['PC1', 'ping 192.168.30.10']]),
  X('portsec', 'Switching', 'Port security violations', 'A rogue laptop plugs in: the switch sees a new MAC address and err-disables the port.', 'sw-portsec', null, (lab, net) => { lab.actions?.[0]?.fn(net); net.touch(); net.portSecurity(); return portSecConcept(net, net.devs.S1, 'FastEthernet0/1'); }),
  OWN('stp', 'Switching', 'Spanning Tree: stopping loops', 'A broadcast storm, then the root election, root and designated ports, a blocked port, and RSTP failover.', stpExplainer),
  X('ether', 'Switching', 'EtherChannel with LACP', 'Bundling links, and which active/passive combinations actually form a channel.', 'sw-etherchannel', [['S1', 'show etherchannel summary']]),
  X('ospf', 'Routing', 'OSPF: becoming neighbors', 'Down → Init → 2-Way → ExStart → Exchange → Loading → Full, packet by packet.', 'ospf-p2p', null, (lab, net) => ospfScene(lab, net, 'R1', 'R2', 'Serial0/1/0')),
  X('rid', 'Routing', 'How OSPF picks its Router ID', 'Configured router-id, then the highest loopback, then the highest active interface.', 'ospf-p2p', [['R1', 'show ip protocols']]),
  X('wild', 'Routing', 'Wildcard masks, bit by bit', 'Exactly which interfaces a network … area statement matches.', 'ospf-p2p', cfg('R1', 'router ospf {pid}', 'network 192.168.10.0 0.0.0.255 area 0')),
  X('dr', 'Routing', 'DR and BDR election', 'Highest priority, then highest Router ID, and why a DR never gives its role back.', 'ospf-drbdr', cfg('RA', 'interface g0/0', 'ip ospf priority 1')),
  X('cost', 'Routing', 'OSPF cost and reference bandwidth', 'Cost = reference ÷ bandwidth, and why fast links all look alike by default.', 'ospf-p2p', cfg('R1', 'router ospf {pid}', 'auto-cost reference-bandwidth 100')),
  X('passive', 'Routing', 'Passive interfaces', 'Silence Hellos on LAN ports but keep advertising the network.', 'ospf-p2p', cfg('R1', 'router ospf {pid}', 'passive-interface g0/0/0')),
  X('rt', 'Routing', 'Reading the routing table', 'Codes, administrative distance, metric and longest-prefix match.', 'ospf-p2p', [['R1', 'show ip route']]),
  OWN('ipv6-addr', 'IPv6', 'IPv6 addresses', 'Hextets, the two shortening rules, address types, /48 + /16 + /64, and EUI-64 bit by bit.', v6AddrExplainer),
  OWN('slaac', 'IPv6', 'SLAAC and Neighbor Discovery', 'A PC configures itself: link-local, DAD, RS/RA, a global address, then NS/NA instead of ARP.', slaacExplainer),
  OWN('wlan', 'Wireless', 'APs, the WLC and CAPWAP', 'Lightweight APs join a controller; CORP and GUEST SSIDs land on their own VLANs; AP modes and architectures.', wlanExplainer),
  OWN('wifi-join', 'Wireless', 'Joining Wi-Fi securely', 'Channels, beacons, probe and association, the WPA2 4-way handshake, 802.1X with RADIUS, WPA3, then configure a WLAN.', wifiJoinExplainer),
  X('dhcp', 'Services & security', 'DHCP: Discover, Offer, Request, Ack', 'How a PC with no address gets one, even across a router through a relay.', 'sw-dhcp', [['PC1', 'ipconfig /renew'], ['PC3', 'ipconfig /renew']]),
  X('nat', 'Services & security', 'NAT and PAT', 'Inside local → inside global: the source rewritten on the way out and back on the way in.', 'nat-pat', [['PC1', 'ping 64.100.200.10'], ['R1', 'show ip nat translations']]),
  X('acl', 'Services & security', 'ACLs: top-down, first match wins', 'Packets checked line by line, then the invisible deny any.', 'acl-std-numbered', [['R1', 'show access-lists'], ['R2', 'show access-lists'], ['R3', 'show access-lists']]),
  X('ssh', 'Services & security', 'SSH vs Telnet', 'What someone capturing traffic sees with each, and the checklist SSH needs.', 'sec-ssh', cfg('R1', 'line vty 0 4', 'transport input ssh')),
];

// build the lab, type its solution in, then run the explainer's commands; the last command with a scene wins
export function buildExplainer(ex) {
  if (ex.own) return ex.own();
  const lab = labById(ex.lab);
  if (!lab) throw new Error('missing lab ' + ex.lab);
  const net = buildLab(lab);
  applySolution(net, lab);
  void net.c; net.pendingMsgs = {}; // drop boot/adjacency log messages so they don't trigger other scenes
  if (ex.make) return { lab, net, scene: ex.make(lab, net) };
  const sess = {};
  let scene = null;
  for (const [dn, line] of ex.run) {
    const d = net.devs[dn]; if (!d) continue;
    const s = sess[dn] ||= (d.kind === 'pc' || d.kind === 'server') ? new PcSession(net, dn) : new Session(net, dn, { mode: 'priv' });
    const lens = Object.fromEntries(Object.entries(net.cmdLog || {}).map(([k, v]) => [k, v.length]));
    s.lastTest = null; s.lastDhcp = null;
    const out = s.run(line.replace('{pid}', d.ospf?.pid ?? 1)) || '';
    if (s.pending) s.pending = null;
    let logged = null;
    for (const [k, v] of Object.entries(net.cmdLog || {})) if (v.length > (lens[k] || 0)) logged = v[v.length - 1];
    if (!logged) continue;
    const hit = sceneForCommand({ lab, net, dev: dn, logged, out, target: s.child || s, arpBefore: new Set() });
    if (hit?.scene) scene = hit.scene;
  }
  return { lab, net, scene };
}

export function playExplainer(id) {
  const ex = EXPLAINERS.find(e => e.id === id); if (!ex) return false;
  const go = () => {
    try {
      const { lab, net, scene } = buildExplainer(ex);
      if (!scene) { tellUser('Explainer not available', 'This explainer could not be built.'); return; }
      scene.title = ex.title;
      markConceptSeen('x:' + id);
      playScene(lab, net, scene);
      document.dispatchEvent(new CustomEvent('explainer-seen', { detail: id }));
    } catch (e) { console.warn(e); tellUser('Explainer not available', 'This explainer could not be built: ' + e.message); }
  };
  if (labPref('view3d') && webglOK()) load3D().then(go, go); else go();
  return true;
}

// a slowly turning 3D network with live traffic (home screen and gallery header)
export function mountDemo(el, labId = 'ospf-p2p') {
  let t3 = null, dead = false;
  if (!webglOK() || !labPref('view3d')) { el.classList.add('no3d'); return () => {}; }
  load3D().then(() => {
    if (dead || !el.isConnected) return;
    const lab = labById(labId); const net = buildLab(lab); applySolution(net, lab);
    try { t3 = new Topo3D(el, lab, net, { demo: true, portTags: false }); } catch (e) { console.warn(e); el.classList.add('no3d'); }
  }).catch(() => el.classList.add('no3d'));
  return () => { dead = true; t3?.dispose(); t3 = null; };
}

// ---------- gallery ----------
// one 12x12 bitmap per explainer: # solid, + lighter tone
const GLYPH = {
  ping: '############ #..........# #.++++++++.# #.+......+.# #.+.####.+.# #.+.####.+.# #.+.####.+.# #.+.####.+.# #.+......+.# #.++++++++.# #..........# ############',
  arp: '.##########. #..........# #...####...# #..##..##..# #......##..# #.....##...# #....##....# #..........# #....##....# .####..####. ...#.#...... ...##.......',
  trace: '.........### .........### .........### .......+.... .....###.... .....###.... .....###.... ...+........ ###......... ###......... ###......... ............',
  modes: '.##......##. .##......##. .##++++++##. .##......##. .##......##. .##++++++##. .##......##. .##......##. .##########. .##########. .##......##. .##......##.',
  ifstatus: '############ #..........# #.+.+..+.+.# #.+.+..+.+.# #.+.+..+.+.# #..........# #..........# ###......### ..#......#.. ..###..###.. ....#..#.... ....####....',
  save: '###########. #.++++++.##. #.++++.+..## #.++++++...# #..........# #.########.# #.#......#.# #.#.++++.#.# #.#......#.# #.#.++++.#.# #.#......#.# ############',
  pw: '...######... ..##....##.. ..#......#.. ..#......#.. ############ ############ ####+..+#### ####+..+#### #####..##### #####..##### ############ ############',
  mac: '###.++++++++ ###.++++++++ ............ ###.######## ###.######## ............ ###.++++++++ ###.++++++++ ............ ###.++++++++ ###.++++++++ ............',
  vlan: '#####..+++++ #...#..+...+ #...#..+...+ #...#..+...+ #####..+++++ ..#......+.. ..#......+.. ############ #+#+#+#+#+#+ ############ ............ ............',
  roas: '....####.... ..########.. ..##....##.. ..##....##.. ..########.. ....####.... ....#..+.... ..#.#..+.+.. ..###..+++.. ..###..+++.. ....#..+.... ....#..+....',
  portsec: '############ #..........# #.##....##.# #..##..##..# #...####...# #....##....# #...####...# #..##..##..# .#........#. ..##....##.. ....####.... .....##.....',
  stp: '....####.... ....####.... ....####.... ...##..##... ...#....#... ..##....##.. .##......##. ####....#### ####.+.+#### ####....#### ............ ............',
  ether: '....####.... ...#....#... ############ ...#....#... ...#....#... ############ ...#....#... ...#....#... ############ ...#....#... ....####.... ............',
  ospf: '.........#.. .........##. ############ ############ .........##. ..+......#.. ..+......... .++......... ++++++++++++ ++++++++++++ .++......... ..+.........',
  rid: '############ #..........# #.###......# #.###.++++.# #.###......# #..........# #####.++++.# #####......# #####.++++.# #..........# ############ ............',
  wild: '##.##.##.++. ##.##.##.++. ............ ##.##.##.++. ##.##.##.++. ............ ##.##.++.++. ##.##.++.++. ............ ##.++.++.++. ##.++.++.++. ............',
  dr: '............ #....##....# ##...##...## ###.####.### ############ ############ ############ ############ ............ ++++++++++++ ++++++++++++ ............',
  cost: '.........### .........### .........### .....+++.### .....+++.### .....+++.### .....+++.### .+++.+++.### .+++.+++.### .+++.+++.### ............ ############',
  passive: '....##...... ...###...... ######.+...+ ######..+.+. ######...+.. ######...+.. ######..+.+. ######.+...+ ...###...... ....##...... ............ ............',
  rt: '......++++++ ......+..... ......+..... .........#.. .........##. ############ ############ .........##. .........#.. ......+..... ......+..... ......++++++',
  'ipv6-addr': '............ ..###..###.. ..###..###.. ..###..###.. ............ ............ ............ ............ ..###..###.. ..###..###.. ..###..###.. ............',
  slaac: '############ #..........# #....##....# #....##....# #..######..# #..######..# #....##....# #....##....# #..........# ############ .....++..... ...++++++...',
  wlan: '..++++++++.. .+........+. +..######..+ ..#......#.. .#..####..#. ....#..#.... .....##..... .....##..... ............ ############ ##.#.#.##### ############',
  'wifi-join': '..++++++++.. .+........+. +..++++++..+ ..+......+.. ............ ....####.... ....#..#.... ..########.. ..###..###.. ..###..###.. ..########.. ............',
  dhcp: '########.... #.++...#.... ########.... #.++...#.... ########.... ............ .....####### .....#.....# .....#.+++.# .....#.....# .....#.++..# .....#######',
  nat: '++++....#### ++++....#### ++++....#### ++++..#.#### ......##.... ############ ############ ......##.... ++++..#.#### ++++....#### ++++....#### ++++....####',
  acl: '.....##..... +++..##..... .....##..... .....##..... ............ ############ ############ ............ .....##..... .....##..... +++..##..... .....##.....',
  ssh: '............ ..###....... .#####...... ##...##..... ##...####### ##...####### ##...##..#.# .#####...#.# ..###....... ............ ++++++++++++ ............',
};
function glyph(id) {
  const rows = (GLYPH[id] || '').split(' '); let r = '';
  rows.forEach((row, y) => { for (const m of row.matchAll(/#+|\++/g)) r += `<rect x="${m.index}" y="${y}" width="${m[0].length}" height="1"${m[0][0] === '+' ? ' class="lt"' : ''}/>`; });
  return `<svg class="vx-gl" viewBox="0 0 12 12" aria-hidden="true">${r}</svg>`;
}
const seenX = e => conceptSeen('x:' + e.id);
const row = e => `<button class="vx-card ${seenX(e) ? 'seen' : ''}" data-x="${e.id}">${glyph(e.id)}<span class="vx-t"><b>${esc(e.title)}</b><span class="vx-b">${esc(e.blurb)}</span></span><span class="vx-go">${sic('play')}<span class="vx-w">Watched</span></span></button>`;

export function renderVisual(view, autoId) {
  const cats = [...new Set(EXPLAINERS.map(e => e.cat))].map(c => ({ c, items: EXPLAINERS.filter(e => e.cat === c) }));
  const big = cats.filter(x => x.items.length > 2), small = cats.filter(x => x.items.length <= 2);
  const sect = ({ c, items }, cls = '') => `<section class="vx-sec ${cls}"><div class="vx-h"><h2>${esc(c)}</h2><p class="muted" data-cat="${esc(c)}"></p></div><div class="vx-grid">${items.map(row).join('')}</div></section>`;
  view.innerHTML = `
    <header class="vx-head">
      <div class="vx-ghost">${pixelText('HOW')}</div>
      <div class="vx-intro"><h1>How it works</h1>
        <p class="sub">Watch what happens inside the network, step by step, on real lab topologies. The addresses, ports and tables come from the lab itself. Most end with a quick check and an exercise where you type the real commands.</p>
        <div class="vx-prog" id="vx-prog"></div></div>
      <div class="vx-feature"><div class="vx-3d" id="vx3d"></div><div class="vx-next" id="vx-next"></div></div>
    </header>
    ${big.slice(0, 3).map(x => sect(x)).join('')}
    <div class="vx-pair">${small.map(x => sect(x, 'sm')).join('')}</div>
    ${big.slice(3).map(x => sect(x)).join('')}
    <p class="muted vx-tip">In the labs, these play by themselves the first time you run the matching command. Use Watch again there to replay one.</p>`;
  // counts, watched marks and the featured explainer; runs again whenever one is played
  const draw = () => {
    const n = EXPLAINERS.filter(seenX).length, next = EXPLAINERS.find(e => !seenX(e)), f = next || EXPLAINERS[0];
    view.querySelector('#vx-prog').innerHTML = `<div class="vx-track" aria-hidden="true">${EXPLAINERS.map(e => `<i class="${seenX(e) ? 'on' : e === next ? 'nx' : ''}"></i>`).join('')}</div><span>${n} of ${EXPLAINERS.length} watched</span>`;
    view.querySelector('#vx-next').innerHTML = `${glyph(f.id)}<div class="vx-nt"><p class="muted">${next ? (n ? 'Next to watch' : 'Start here') : 'All watched. Start again with'}</p><h2>${esc(f.title)}</h2><p>${esc(f.blurb)}</p></div><button class="btn primary" data-x="${f.id}">${sic('play')}Play</button>`;
    for (const { c, items } of cats) view.querySelector(`[data-cat="${c}"]`).textContent = `${items.filter(seenX).length} of ${items.length} watched`;
    view.querySelectorAll('.vx-card').forEach(b => b.classList.toggle('seen', conceptSeen('x:' + b.dataset.x)));
  };
  draw();
  view.onclick = e => { const b = e.target.closest('[data-x]'); if (b) playExplainer(b.dataset.x); };
  document.addEventListener('explainer-seen', draw);
  const stop = mountDemo(view.querySelector('#vx3d'), 'sw-roas');
  if (autoId) setTimeout(() => playExplainer(autoId), 300);
  return () => { stop(); view.onclick = null; document.removeEventListener('explainer-seen', draw); document.querySelector('.anim-overlay #an-x')?.click(); };
}
