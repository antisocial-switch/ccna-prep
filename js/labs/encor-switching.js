// CCNP ENCOR (350-401) switching labs: inter-VLAN routing, STP/RSTP, STP tuning, MST, EtherChannel.
// Topologies and addressing follow the NetAcad ENCOR v8 labs; tasks and explanations are written fresh.
import { A } from './kit.js';

const C3650 = { ports: 'sw3650', model: 'WS-C3650-24PS' };
const base = (n, extra = '') => `hostname ${n}\nno ip domain lookup\nline con 0\n exec-timeout 0 0\n logging synchronous\n${extra}`;
const ENC = { track: 'encor' };

// three-switch triangle used by the STP labs: D1 and D2 are 3650s, A1 is a 2960 access switch
const stpDevices = (mode, extra = {}) => [
  { name: 'D1', kind: 'switch', ...C3650, x: 260, y: 110, config: base('D1', `spanning-tree mode ${mode}\n${extra.vlans || 'vlan 2\n name SecondVLAN'}\ninterface range g1/0/1, g1/0/5-6\n switchport mode trunk\ninterface vlan 1\n ip address 10.0.0.1 255.0.0.0\n no shutdown`) },
  { name: 'D2', kind: 'switch', ...C3650, x: 740, y: 110, config: base('D2', `spanning-tree mode ${mode}\n${extra.vlans || 'vlan 2\n name SecondVLAN'}\ninterface range g1/0/1, g1/0/5-6\n switchport mode trunk\ninterface vlan 1\n ip address 10.0.0.2 255.0.0.0\n no shutdown`) },
  { name: 'A1', kind: 'switch', x: 500, y: 330, config: base('A1', `spanning-tree mode ${mode}\n${extra.vlans || 'vlan 2\n name SecondVLAN'}\ninterface range f0/1-4\n switchport mode trunk\ninterface vlan 1\n ip address 10.0.0.3 255.0.0.0\n no shutdown`) },
  ...(extra.pc ? [{ name: 'PC3', kind: 'pc', ip: '10.0.0.50', mask: '255.0.0.0', x: 500, y: 490 }] : []),
];
const stpLinks = pc => [['D1', 'g1/0/1', 'D2', 'g1/0/1'], ['D1', 'g1/0/5', 'A1', 'f0/1'], ['D1', 'g1/0/6', 'A1', 'f0/2'], ['D2', 'g1/0/5', 'A1', 'f0/3'], ['D2', 'g1/0/6', 'A1', 'f0/4'], ...(pc ? [['A1', 'f0/23', 'PC3', 'f0']] : [])];
const stpAddr = [A('D1', 'VLAN 1', '10.0.0.1', '255.0.0.0'), A('D2', 'VLAN 1', '10.0.0.2', '255.0.0.0'), A('A1', 'VLAN 1', '10.0.0.3', '255.0.0.0')];

export const ENCOR_SWITCH_LABS = [
  // ---------------- 1.1.2 Inter-VLAN routing ----------------
  {
    ...ENC, id: 'en-intervlan', title: 'Implement Inter-VLAN Routing', source: 'ENCOR 1.1.2', blueprint: 'Infrastructure', topic: 'Inter-VLAN Routing', kind: 'config', level: 2,
    summary: 'Route between VLANs two ways: SVIs on a multilayer switch (D1) and router-on-a-stick subinterfaces (R3), joined by static routes.',
    devices: [
      { name: 'R1', kind: 'router', ports: 'isr4321', x: 330, y: 80, config: base('R1') },
      { name: 'R3', kind: 'router', ports: 'isr4321', x: 680, y: 80, config: base('R3') },
      { name: 'D1', kind: 'switch', ...C3650, x: 250, y: 280, config: base('D1') },
      { name: 'D2', kind: 'switch', ...C3650, x: 760, y: 280, config: base('D2') },
      { name: 'PC1', kind: 'pc', ip: '10.2.50.50', gw: '10.2.50.1', x: 110, y: 450 },
      { name: 'PC2', kind: 'pc', ip: '10.2.60.50', gw: '10.2.60.1', x: 380, y: 450 },
      { name: 'PC3', kind: 'pc', ip: '10.3.75.50', gw: '10.3.75.1', x: 630, y: 450 },
      { name: 'PC4', kind: 'pc', ip: '10.3.85.50', gw: '10.3.85.1', x: 900, y: 450 },
    ],
    links: [['R1', 'g0/0/1', 'D1', 'g1/0/11'], ['R1', 's0/1/1', 'R3', 's0/1/1'], ['R3', 'g0/0/1', 'D2', 'g1/0/11'], ['D1', 'g1/0/23', 'PC1', 'f0'], ['D1', 'g1/0/24', 'PC2', 'f0'], ['D2', 'g1/0/23', 'PC3', 'f0'], ['D2', 'g1/0/24', 'PC4', 'f0']],
    addressing: [A('R1', 'G0/0/1', '10.1.13.1', '/24'), A('R1', 'S0/1/1', '10.1.3.1', '/24'), A('D1', 'G1/0/11 (routed)', '10.1.13.13', '/24'), A('D1', 'VLAN 50', '10.2.50.1', '/24'), A('D1', 'VLAN 60', '10.2.60.1', '/24'),
      A('R3', 'S0/1/1', '10.1.3.3', '/24'), A('R3', 'G0/0/1.75', '10.3.75.1', '/24'), A('R3', 'G0/0/1.85', '10.3.85.1', '/24'), A('D2', 'VLAN 75', '10.3.75.14', '/24', '10.3.75.1'),
      A('PC1', 'D1 G1/0/23 · VLAN 50', '10.2.50.50', '/24', '10.2.50.1'), A('PC2', 'D1 G1/0/24 · VLAN 60', '10.2.60.50', '/24', '10.2.60.1'), A('PC3', 'D2 G1/0/23 · VLAN 75', '10.3.75.50', '/24', '10.3.75.1'), A('PC4', 'D2 G1/0/24 · VLAN 85', '10.3.85.50', '/24', '10.3.85.1')],
    tasks: `The PCs already have their addresses. Everything else starts blank.

**Part 1: D1 routes between its own VLANs (Layer 3 switch)**
1. Turn routing on: \`ip routing\`. A 3650 forwards only at Layer 2 until you do.
2. Create **VLAN 50 (Group50)** and **VLAN 60 (Group60)**. Make G1/0/23 an access port in 50 and G1/0/24 an access port in 60.
3. Create SVIs: \`interface vlan 50\` = 10.2.50.1/24 and \`interface vlan 60\` = 10.2.60.1/24.
4. Test: PC1 → PC2 now works. Look at \`show ip route\` on D1: two connected routes, one per SVI.

**Part 2: D1's uplink is a routed port**
1. \`interface g1/0/11\` → \`no switchport\` → 10.1.13.13/24. The port stops being a switchport and behaves like a router interface.
2. Point a default route at R1: \`ip route 0.0.0.0 0.0.0.0 10.1.13.1\`.

**Part 3: R1**
1. Address G0/0/1 (10.1.13.1/24) and S0/1/1 (10.1.3.1/24), and enable both.
2. A summary static route to D1's VLANs: \`ip route 10.2.0.0 255.255.0.0 10.1.13.13\`, and a default route to R3 (10.1.3.3).

**Part 4: D2 is only a Layer 2 switch here**
1. VLANs **75 (Group75)**, **85 (Group85)** and **999 (NativeVLAN)**. G1/0/23 → VLAN 75, G1/0/24 → VLAN 85.
2. G1/0/11 to R3: trunk, native VLAN 999, allowed VLANs 75,85,999.
3. Management: \`interface vlan 75\` = 10.3.75.14/24 and \`ip default-gateway 10.3.75.1\`.

**Part 5: R3 router-on-a-stick**
1. Enable G0/0/1, then subinterfaces **.75** (dot1Q 75, 10.3.75.1/24), **.85** (dot1Q 85, 10.3.85.1/24) and **.999** (\`encapsulation dot1Q 999 native\`, no address).
2. S0/1/1 = 10.1.3.3/24, plus a default route back to R1 (10.1.3.1).

**Verify:** PC1 → PC3 and PC2 → PC4, \`show ip interface brief\`, \`show interfaces trunk\` on D2, \`traceroute\` from R1.

> The original lab is dual-stack. The simulator accepts the \`ipv6\` commands but only IPv4 is graded.`,
    questions: [
      { q: 'What does "no switchport" change on a 3650 port?', a: 'The port leaves the VLAN world: it no longer belongs to any VLAN or trunk, and it takes an IP address directly, like a router interface (a routed port).' },
      { q: 'Why does R1 use one 10.2.0.0/16 route instead of two /24 routes?', a: 'Both D1 VLANs sit inside 10.2.0.0/16 behind the same next hop, so one summary route covers them and keeps the table small.' },
      { q: 'Why does D2 need ip default-gateway but D1 does not?', a: 'D2 has no ip routing, so it acts like a host and needs a gateway to answer remote subnets. D1 routes, so it uses its routing table (the default route) instead.' },
      { q: 'What is VLAN 999 doing on the trunk to R3?', a: 'It is the native (untagged) VLAN. R3 matches it with "encapsulation dot1Q 999 native", so untagged frames are not dumped into a user VLAN.' },
    ],
    checks: [
      { text: 'D1 routes: ip routing on, SVIs VLAN 50 (10.2.50.1/24) and VLAN 60 (10.2.60.1/24)', fn: h => h.dev('D1').ipRouting && h.ip('D1', 'vlan50') === '10.2.50.1/24' && h.ip('D1', 'vlan60') === '10.2.60.1/24', hint: 'ip routing, then interface vlan 50 → ip address 10.2.50.1 255.255.255.0' },
      { text: 'PC1 can ping PC2 (routed by D1)', fn: h => h.ping('PC1', '10.2.60.50'), hint: 'G1/0/23 → access VLAN 50, G1/0/24 → access VLAN 60, and the VLANs must exist.' },
      { text: 'D1 G1/0/11 is a routed port (10.1.13.13/24) with a default route to R1', fn: h => !h.dev('D1').ifaces['GigabitEthernet1/0/11'].sw && h.ip('D1', 'g1/0/11') === '10.1.13.13/24' && h.route('D1', '0.0.0.0/0', 'S'), hint: 'interface g1/0/11 → no switchport → ip address …; ip route 0.0.0.0 0.0.0.0 10.1.13.1' },
      { text: 'R1 has the 10.2.0.0/16 static route and a default route to R3', fn: h => h.route('R1', '10.2.0.0/16', 'S') && h.route('R1', '0.0.0.0/0', 'S'), hint: 'ip route 10.2.0.0 255.255.0.0 10.1.13.13 and ip route 0.0.0.0 0.0.0.0 10.1.3.3' },
      { text: 'D2 G1/0/11 trunks with native VLAN 999 and allowed VLANs 75,85,999', fn: h => { const s = h.dev('D2').ifaces['GigabitEthernet1/0/11'].sw; return h.trunk('D2', 'g1/0/11') && s.native === 999 && JSON.stringify([...(s.allowed || [])].sort((a, b) => a - b)) === '[75,85,999]'; }, hint: 'switchport mode trunk, switchport trunk native vlan 999, switchport trunk allowed vlan 75,85,999' },
      { text: 'R3 subinterfaces .75 and .85 route VLANs 75/85, .999 is native', fn: h => { const R = h.dev('R3').ifaces; return R['GigabitEthernet0/0/1.75']?.dot1q === 75 && h.ip('R3', 'GigabitEthernet0/0/1.75') === '10.3.75.1/24' && R['GigabitEthernet0/0/1.85']?.dot1q === 85 && h.ip('R3', 'GigabitEthernet0/0/1.85') === '10.3.85.1/24' && R['GigabitEthernet0/0/1.999']?.native; }, hint: 'interface g0/0/1.75 → encapsulation dot1Q 75 → ip address 10.3.75.1 255.255.255.0' },
      { text: 'End to end: PC1 → PC3 and PC2 → PC4', fn: h => h.ping('PC1', '10.3.75.50') && h.ping('PC2', '10.3.85.50'), hint: 'Check R3\'s default route to 10.1.3.1 and that S0/1/1 is up on both routers.' },
      { text: 'D2 is manageable from D1\'s VLANs (PC1 pings 10.3.75.14)', fn: h => h.ping('PC1', '10.3.75.14'), hint: 'D2: interface vlan 75 + ip default-gateway 10.3.75.1' },
    ],
    solution: {
      D1: 'ip routing\nvlan 50\n name Group50\nvlan 60\n name Group60\ninterface g1/0/23\n switchport mode access\n switchport access vlan 50\ninterface g1/0/24\n switchport mode access\n switchport access vlan 60\ninterface vlan 50\n ip address 10.2.50.1 255.255.255.0\n no shutdown\ninterface vlan 60\n ip address 10.2.60.1 255.255.255.0\n no shutdown\ninterface g1/0/11\n no switchport\n ip address 10.1.13.13 255.255.255.0\n no shutdown\nip route 0.0.0.0 0.0.0.0 10.1.13.1',
      R1: 'interface g0/0/1\n ip address 10.1.13.1 255.255.255.0\n no shutdown\ninterface s0/1/1\n ip address 10.1.3.1 255.255.255.0\n no shutdown\nip route 10.2.0.0 255.255.0.0 10.1.13.13\nip route 0.0.0.0 0.0.0.0 10.1.3.3',
      D2: 'vlan 75\n name Group75\nvlan 85\n name Group85\nvlan 999\n name NativeVLAN\ninterface g1/0/23\n switchport mode access\n switchport access vlan 75\ninterface g1/0/24\n switchport mode access\n switchport access vlan 85\ninterface g1/0/11\n switchport mode trunk\n switchport trunk native vlan 999\n switchport trunk allowed vlan 75,85,999\ninterface vlan 75\n ip address 10.3.75.14 255.255.255.0\n no shutdown\nip default-gateway 10.3.75.1',
      R3: 'interface g0/0/1\n no shutdown\ninterface g0/0/1.75\n encapsulation dot1Q 75\n ip address 10.3.75.1 255.255.255.0\ninterface g0/0/1.85\n encapsulation dot1Q 85\n ip address 10.3.85.1 255.255.255.0\ninterface g0/0/1.999\n encapsulation dot1Q 999 native\ninterface s0/1/1\n ip address 10.1.3.3 255.255.255.0\n no shutdown\nip route 0.0.0.0 0.0.0.0 10.1.3.1',
    },
  },

  // ---------------- 2.1.2 STP topology changes + RSTP ----------------
  {
    ...ENC, id: 'en-rstp', title: 'Observe STP Topology Changes and Implement RSTP', source: 'ENCOR 2.1.2', blueprint: 'Infrastructure', topic: 'Spanning Tree', kind: 'config', level: 1,
    summary: 'Map the spanning tree of a three-switch triangle, break a link to watch it reconverge, then move every switch to Rapid PVST+.',
    devices: stpDevices('pvst'),
    links: stpLinks(false),
    addressing: stpAddr,
    tasks: `Three switches, five trunks: plenty of loops. Classic PVST+ is running and has already blocked the redundant ports.

**Part 1: Map the tree.** On every switch run \`show spanning-tree\` (and \`show spanning-tree root\`). Write down, for VLAN 1:
- which switch is the **root bridge** (lowest bridge ID: priority 32769, so the lowest MAC wins),
- every switch's **root port**, and which ports are **designated** and which are **alternate (BLK)**.

**Part 2: Topology change.** On **A1**, shut down its VLAN 1 **root port**, then check \`show spanning-tree\` again: an alternate port takes over. Then \`no shutdown\` it and watch the original tree come back.

**Part 3: Rapid PVST+.** Configure \`spanning-tree mode rapid-pvst\` on **D1, D2 and A1**. The output now says "protocol rstp". With RSTP an alternate port becomes root port almost instantly instead of waiting 30–50 s.

**Verify:** A1 can still ping 10.0.0.1 and 10.0.0.2.`,
    questions: [
      { q: 'Why is the root bridge chosen by MAC address in this lab?', a: 'All priorities are the default 32768 (+ VLAN ID), so the tie-breaker, the lowest base MAC address, decides.' },
      { q: 'A1 has two links to D1. Which one becomes the root port if both cost 19?', a: 'The one connected to D1\'s lower port ID (priority.port number), because the sender port ID is the last tie-breaker.' },
      { q: 'What does RSTP call a blocked port that has a backup path to the root?', a: 'An alternate port (Altn). It is discarding, but ready to become the root port at once.' },
    ],
    checks: [
      { text: 'You mapped the tree: show spanning-tree on A1', fn: h => h.ran('A1', /^show spanning-tree/), hint: 'A1# show spanning-tree' },
      { text: 'You tested a topology change on A1 (shutdown, then no shutdown)', fn: h => h.ran('A1', /^shutdown/) && h.ran('A1', /^no shutdown/) && ['f0/1', 'f0/2', 'f0/3', 'f0/4'].every(p => h.up('A1', p)), hint: 'interface f0/x → shutdown, look, then no shutdown. All four uplinks must end up up.' },
      { text: 'D1, D2 and A1 run Rapid PVST+', fn: h => ['D1', 'D2', 'A1'].every(s => h.dev(s).stpMode === 'rapid-pvst'), hint: 'spanning-tree mode rapid-pvst (global config, on each switch)' },
      { text: 'One loop-free tree: A1 has exactly one root port in VLAN 1', fn: h => { const st = h.stp('A1', 1); return !!st && Object.values(st.ports).filter(p => p.role === 'Root').length <= 1 && h.stpRoot('D1', 1) === h.stpRoot('A1', 1); }, hint: '' },
      { text: 'A1 still reaches D1 and D2', fn: h => h.ping('A1', '10.0.0.1') && h.ping('A1', '10.0.0.2'), hint: '' },
    ],
    solution: {
      A1: 'do show spanning-tree\ninterface f0/1\n shutdown\n no shutdown\nexit\nspanning-tree mode rapid-pvst',
      D1: 'spanning-tree mode rapid-pvst',
      D2: 'spanning-tree mode rapid-pvst',
    },
  },

  // ---------------- 3.1.2 STP tuning + protection ----------------
  {
    ...ENC, id: 'en-stp-tune', title: 'Implement Advanced STP Modifications and Mechanisms', source: 'ENCOR 3.1.2', blueprint: 'Infrastructure', topic: 'Spanning Tree', kind: 'config', level: 3,
    summary: 'Place the root bridge per VLAN, steer root ports with cost and port priority, and protect the edge with PortFast, Root Guard and BPDU Guard.',
    devices: stpDevices('rapid-pvst', { pc: true }),
    links: stpLinks(true),
    addressing: [...stpAddr, A('PC3', 'A1 F0/23', '10.0.0.50', '255.0.0.0')],
    tasks: `Rapid PVST+ is running with VLANs 1 and 2 on every trunk.

**Part 1: Place the roots**
- **D1:** primary root for VLAN 1, secondary for VLAN 2 (\`spanning-tree vlan 1 root primary\`, \`spanning-tree vlan 2 root secondary\`).
- **D2:** primary root for VLAN 2, secondary for VLAN 1.
- Check on A1 with \`show spanning-tree root\`.

**Part 2: Steer the root ports on A1**
1. In VLAN 1 A1 has two equal links to D1 and uses F0/1. Make **F0/2** win for VLAN 1 only: \`interface f0/2\` → \`spanning-tree vlan 1 cost 12\` (lower than the default 19).
2. In VLAN 2 A1 uses F0/3 toward D2. The *upstream* switch decides this one: on **D2** set \`spanning-tree port-priority 64\` on **G1/0/6**. A1's F0/4 (connected to G1/0/6) now hears the lower port ID and becomes the VLAN 2 root port.

**Part 3: Protect the edges**
1. **PortFast** on A1 F0/23 (PC3): the port skips discarding/learning. Check the "Edge" type in \`show spanning-tree\`.
2. **Root Guard** on D1 and D2 G1/0/5-6 (the ports facing A1): \`spanning-tree guard root\`.
3. Test it: on A1 run \`spanning-tree vlan 2 priority 16384\`. A1 now claims to be the VLAN 2 root, so D1 and D2 put their A1-facing ports in **root-inconsistent** (BKN) state. See \`show spanning-tree inconsistentports\` on D2. Then undo it: \`no spanning-tree vlan 2 priority 16384\`.
4. **BPDU Guard** test on A1 **F0/1**: \`spanning-tree bpduguard enable\`. D1 sends BPDUs on that link, so the port is err-disabled at once. Remove BPDU Guard (\`no spanning-tree bpduguard enable\`) and recover the port with \`shutdown\` / \`no shutdown\`.`,
    questions: [
      { q: 'What priority does "root primary" pick?', a: '24576, or 4096 less than the current root\'s priority if 24576 would not be enough to win. "root secondary" always sets 28672.' },
      { q: 'Why change port priority on D2 to influence A1\'s root port?', a: 'Port priority is advertised in the BPDU as the sender\'s port ID. A1 compares the sender port IDs it hears, so the change has to be made on the upstream switch.' },
      { q: 'Root Guard vs BPDU Guard?', a: 'Root Guard blocks a port only while it hears a superior BPDU (someone trying to become root) and recovers by itself. BPDU Guard err-disables the port on any BPDU and needs a manual (or errdisable recovery) restart.' },
    ],
    checks: [
      { text: 'D1 is root for VLAN 1, D2 is root for VLAN 2', fn: h => h.stpRoot('A1', 1) === 'D1' && h.stpRoot('A1', 2) === 'D2', hint: 'spanning-tree vlan 1 root primary (D1) / spanning-tree vlan 2 root primary (D2)' },
      { text: 'Secondary roots: D2 for VLAN 1 and D1 for VLAN 2 (priority 28672)', fn: h => h.dev('D2').stpPri[1] === 28672 && h.dev('D1').stpPri[2] === 28672, hint: 'spanning-tree vlan 2 root secondary on D1, vlan 1 on D2' },
      { text: 'A1 F0/2 is the VLAN 1 root port (per-VLAN cost)', fn: h => h.stpRole('A1', 1, 'f0/2') === 'Root', hint: 'A1(config)# interface f0/2 → spanning-tree vlan 1 cost 12' },
      { text: 'A1 F0/4 is the VLAN 2 root port (port priority on D2)', fn: h => h.stpRole('A1', 2, 'f0/4') === 'Root', hint: 'D2(config)# interface g1/0/6 → spanning-tree port-priority 64' },
      { text: 'A1 F0/23 is a PortFast edge port', fn: h => h.dev('A1').ifaces['FastEthernet0/23'].sw.portfast, hint: 'interface f0/23 → spanning-tree portfast' },
      { text: 'Root Guard on D1/D2 G1/0/5-6, tested from A1 and undone', fn: h => ['D1', 'D2'].every(s => ['GigabitEthernet1/0/5', 'GigabitEthernet1/0/6'].every(p => h.dev(s).ifaces[p].sw.guard === 'root')) && h.ran('A1', /^spanning-tree vlan 2 priority 16384/) && h.dev('A1').stpPri[2] == null, hint: 'interface range g1/0/5-6 → spanning-tree guard root; then on A1 set and remove the VLAN 2 priority' },
      { text: 'BPDU Guard tried on A1 F0/1, removed, and the port recovered', fn: h => h.ran('A1', /^spanning-tree bpduguard enable/) && !h.dev('A1').ifaces['FastEthernet0/1'].sw.bpduguard && h.up('A1', 'f0/1'), hint: 'no spanning-tree bpduguard enable, then shutdown / no shutdown' },
    ],
    solution: {
      D1: 'spanning-tree vlan 1 root primary\nspanning-tree vlan 2 root secondary\ninterface range g1/0/5-6\n spanning-tree guard root',
      D2: 'spanning-tree vlan 2 root primary\nspanning-tree vlan 1 root secondary\ninterface g1/0/6\n spanning-tree port-priority 64\ninterface range g1/0/5-6\n spanning-tree guard root',
      A1: 'interface f0/2\n spanning-tree vlan 1 cost 12\ninterface f0/23\n spanning-tree portfast\nexit\nspanning-tree vlan 2 priority 16384\ndo show spanning-tree inconsistentports\nno spanning-tree vlan 2 priority 16384\ninterface f0/1\n spanning-tree bpduguard enable\n no spanning-tree bpduguard enable\n shutdown\n no shutdown',
    },
  },

  // ---------------- 4.1.2 MST ----------------
  {
    ...ENC, id: 'en-mst', title: 'Implement MST', source: 'ENCOR 4.1.2', blueprint: 'Infrastructure', topic: 'Spanning Tree', kind: 'config', level: 3,
    summary: 'Replace per-VLAN spanning trees with two MST instances in one region, place a root per instance and tune ports per instance.',
    devices: stpDevices('rapid-pvst', { vlans: 'vlan 2\nvlan 3\nvlan 4\nvlan 5' }),
    links: stpLinks(false),
    addressing: stpAddr,
    tasks: `VLANs 2–5 exist on all three switches and Rapid PVST+ is running (one tree per VLAN).

**Part 1: One MST region on all three switches**
\`\`\`
spanning-tree mode mst
spanning-tree mst configuration
 name CCNPv8
 revision 2
 instance 1 vlan 2-3
 instance 2 vlan 4-5
\`\`\`
The **name, revision and VLAN-to-instance map must match exactly** or the switches end up in different regions. VLAN 1 stays in instance 0 (the IST). Use \`show current\` inside the MST mode and \`show spanning-tree mst configuration\` to compare.

**Part 2: A root per instance**
- D1: \`spanning-tree mst 1 root primary\` and \`spanning-tree mst 2 root secondary\`.
- D2: \`spanning-tree mst 2 root primary\` and \`spanning-tree mst 1 root secondary\`.

**Part 3: Tune per instance**
1. On **A1 F0/2**: \`spanning-tree mst 1 cost 1000\`. MST uses long path costs (FastEthernet = 200000), so F0/2 becomes A1's root port for instance 1 only.
2. On **D2 G1/0/6**: \`spanning-tree mst 2 port-priority 64\`, so A1 F0/4 becomes the instance 2 root port.

**Verify:** \`show spanning-tree mst\`, \`show spanning-tree mst 1\`, \`show spanning-tree root\`.`,
    questions: [
      { q: 'Why use MST instead of Rapid PVST+?', a: 'Many VLANs can share a few instances, so the switch runs a handful of trees instead of one per VLAN, while still load-sharing between instances.' },
      { q: 'What happens if one switch has revision 1 and the others revision 2?', a: 'It is in a different MST region. At the region boundary only the IST (instance 0) information is exchanged, so the per-instance load sharing breaks.' },
      { q: 'Which instance carries VLAN 1 here?', a: 'Instance 0, the IST, because VLAN 1 is not mapped to any other instance.' },
    ],
    checks: [
      { text: 'D1, D2 and A1 run MST', fn: h => ['D1', 'D2', 'A1'].every(s => h.dev(s).stpMode === 'mst'), hint: 'spanning-tree mode mst' },
      { text: 'Same region everywhere: CCNPv8, revision 2, instance 1 = VLANs 2-3, instance 2 = VLANs 4-5', fn: h => ['D1', 'D2', 'A1'].every(s => { const m = h.dev(s).mst; return m.name === 'CCNPv8' && m.rev === 2 && JSON.stringify(m.inst[1]) === '[2,3]' && JSON.stringify(m.inst[2]) === '[4,5]' && Object.keys(m.inst).length === 2; }), hint: 'spanning-tree mst configuration → name CCNPv8 → revision 2 → instance 1 vlan 2-3 → instance 2 vlan 4-5' },
      { text: 'D1 is root for MST 1, D2 is root for MST 2', fn: h => h.stpRoot('A1', 2) === 'D1' && h.stpRoot('A1', 4) === 'D2', hint: 'spanning-tree mst 1 root primary on D1, spanning-tree mst 2 root primary on D2' },
      { text: 'A1 F0/2 is the MST 1 root port', fn: h => h.stpRole('A1', 2, 'f0/2') === 'Root', hint: 'A1: interface f0/2 → spanning-tree mst 1 cost 1000' },
      { text: 'A1 F0/4 is the MST 2 root port', fn: h => h.stpRole('A1', 4, 'f0/4') === 'Root', hint: 'D2: interface g1/0/6 → spanning-tree mst 2 port-priority 64' },
    ],
    solution: {
      D1: 'spanning-tree mode mst\nspanning-tree mst configuration\n name CCNPv8\n revision 2\n instance 1 vlan 2-3\n instance 2 vlan 4-5\n exit\nspanning-tree mst 1 root primary\nspanning-tree mst 2 root secondary',
      D2: 'spanning-tree mode mst\nspanning-tree mst configuration\n name CCNPv8\n revision 2\n instance 1 vlan 2-3\n instance 2 vlan 4-5\n exit\nspanning-tree mst 2 root primary\nspanning-tree mst 1 root secondary\ninterface g1/0/6\n spanning-tree mst 2 port-priority 64',
      A1: 'spanning-tree mode mst\nspanning-tree mst configuration\n name CCNPv8\n revision 2\n instance 1 vlan 2-3\n instance 2 vlan 4-5\n exit\ninterface f0/2\n spanning-tree mst 1 cost 1000',
    },
  },

  // ---------------- 5.1.3 EtherChannel ----------------
  {
    ...ENC, id: 'en-etherchannel', title: 'Implement EtherChannel', source: 'ENCOR 5.1.3', blueprint: 'Infrastructure', topic: 'EtherChannel', kind: 'config', level: 2,
    summary: 'Bundle the trunks between three switches with a static channel, PAgP and LACP, and move the native VLAN onto the port-channels.',
    devices: [
      { name: 'D1', kind: 'switch', ...C3650, x: 260, y: 110, config: base('D1', 'vlan 999\n name NATIVE\ninterface range g1/0/1-6\n switchport mode trunk\n switchport nonegotiate\ninterface vlan 1\n ip address 10.0.0.1 255.0.0.0\n no shutdown') },
      { name: 'D2', kind: 'switch', ...C3650, x: 740, y: 110, config: base('D2', 'vlan 999\n name NATIVE\ninterface range g1/0/1-6\n switchport mode trunk\n switchport nonegotiate\ninterface vlan 1\n ip address 10.0.0.2 255.0.0.0\n no shutdown') },
      { name: 'A1', kind: 'switch', x: 500, y: 340, config: base('A1', 'vlan 999\n name NATIVE\ninterface range f0/1-4\n switchport mode trunk\n switchport nonegotiate\ninterface vlan 1\n ip address 10.0.0.3 255.0.0.0\n no shutdown') },
    ],
    links: [['D1', 'g1/0/1', 'D2', 'g1/0/1'], ['D1', 'g1/0/2', 'D2', 'g1/0/2'], ['D1', 'g1/0/3', 'D2', 'g1/0/3'], ['D1', 'g1/0/4', 'D2', 'g1/0/4'], ['D1', 'g1/0/5', 'A1', 'f0/3'], ['D1', 'g1/0/6', 'A1', 'f0/4'], ['D2', 'g1/0/5', 'A1', 'f0/1'], ['D2', 'g1/0/6', 'A1', 'f0/2']],
    addressing: stpAddr,
    tasks: `All inter-switch links are static trunks with DTP turned off (\`switchport nonegotiate\`). STP is blocking most of them. EtherChannel turns parallel links into one logical link that STP sees as a single port.

**Part 1: Static channel (no negotiation): D1 G1/0/5-6 ↔ A1 F0/3-4**
- Both ends: \`channel-group 1 mode on\`. "on" never negotiates, so both ends must be configured identically.

**Part 2: PAgP (Cisco): A1 F0/1-2 ↔ D2 G1/0/5-6**
- A1: \`channel-group 2 mode desirable non-silent\` (desirable = actively asks).
- D2: \`channel-group 2 mode desirable\` (or \`auto\`, which only answers).

**Part 3: LACP (802.3ad): D1 G1/0/1-4 ↔ D2 G1/0/1-4**
- Both ends: \`channel-group 3 mode active\` (passive would only answer).

**Part 4: Native VLAN.** On every \`interface port-channel\` (1, 2 and 3, both ends) set \`switchport trunk native vlan 999\`. Settings on a port-channel are copied to its member ports.

**Verify:** \`show etherchannel summary\` (look for SU and P flags), \`show interfaces trunk\`, \`show spanning-tree\` (Po ports instead of physical ports).`,
    questions: [
      { q: 'Which mode pairs form a bundle?', a: 'on/on; PAgP desirable/desirable or desirable/auto; LACP active/active or active/passive. auto/auto and passive/passive never form one.' },
      { q: 'Why is "on" risky?', a: 'There is no negotiation, so a miscabled or misconfigured far end is not detected and can cause loops or black holes.' },
      { q: 'What must match on all member ports?', a: 'Speed, duplex, switchport mode, native VLAN and allowed VLANs (and channel protocol). A mismatched port is suspended.' },
    ],
    checks: [
      { text: 'Po1 (static "on") is up between D1 and A1', fn: h => ['g1/0/5', 'g1/0/6'].every(p => h.bundled('D1', p) === 'P' && h.dev('D1').ifaces[p === 'g1/0/5' ? 'GigabitEthernet1/0/5' : 'GigabitEthernet1/0/6'].sw.channel?.mode === 'on') && h.up('A1', 'Port-channel1'), hint: 'D1: interface range g1/0/5-6 → channel-group 1 mode on (A1: f0/3-4)' },
      { text: 'Po2 (PAgP) is up between A1 and D2', fn: h => ['f0/1', 'f0/2'].every(p => h.bundled('A1', p) === 'P') && h.dev('A1').ifaces['FastEthernet0/1'].sw.channel?.mode === 'desirable' && h.up('D2', 'Port-channel2'), hint: 'A1: channel-group 2 mode desirable non-silent; D2: channel-group 2 mode desirable' },
      { text: 'Po3 (LACP) bundles all four D1–D2 links', fn: h => ['g1/0/1', 'g1/0/2', 'g1/0/3', 'g1/0/4'].every(p => h.bundled('D1', p) === 'P') && h.dev('D1').ifaces['GigabitEthernet1/0/1'].sw.channel?.mode === 'active', hint: 'interface range g1/0/1-4 → channel-group 3 mode active (both switches)' },
      { text: 'Native VLAN 999 on all port-channels, both ends', fn: h => [['D1', 1], ['A1', 1], ['A1', 2], ['D2', 2], ['D1', 3], ['D2', 3]].every(([s, g]) => h.dev(s).ifaces['Port-channel' + g]?.sw.native === 999), hint: 'interface port-channel 1 → switchport trunk native vlan 999' },
      { text: 'D1 reaches A1 and D2', fn: h => h.ping('D1', '10.0.0.3') && h.ping('D1', '10.0.0.2'), hint: '' },
    ],
    solution: {
      D1: 'interface range g1/0/5-6\n channel-group 1 mode on\ninterface port-channel 1\n switchport trunk native vlan 999\ninterface range g1/0/1-4\n channel-group 3 mode active\ninterface port-channel 3\n switchport trunk native vlan 999',
      A1: 'interface range f0/3-4\n channel-group 1 mode on\ninterface port-channel 1\n switchport trunk native vlan 999\ninterface range f0/1-2\n channel-group 2 mode desirable non-silent\ninterface port-channel 2\n switchport trunk native vlan 999',
      D2: 'interface range g1/0/5-6\n channel-group 2 mode desirable\ninterface port-channel 2\n switchport trunk native vlan 999\ninterface range g1/0/1-4\n channel-group 3 mode active\ninterface port-channel 3\n switchport trunk native vlan 999',
    },
  },

  // ---------------- 5.1.4 EtherChannel tuning ----------------
  {
    ...ENC, id: 'en-ec-tune', title: 'Tuning EtherChannel', source: 'ENCOR 5.1.4', blueprint: 'Infrastructure', topic: 'EtherChannel', kind: 'config', level: 3,
    summary: 'Control an LACP bundle: system priority, fast LACPDUs, minimum and maximum links, and the load-balancing hash.',
    devices: [
      { name: 'D1', kind: 'switch', ...C3650, x: 280, y: 200, config: base('D1', 'interface range g1/0/1-4\n switchport mode trunk\ninterface vlan 1\n ip address 10.0.0.1 255.0.0.0\n no shutdown') },
      { name: 'D2', kind: 'switch', ...C3650, x: 720, y: 200, config: base('D2', 'interface range g1/0/1-4\n switchport mode trunk\n channel-group 12 mode active\ninterface vlan 1\n ip address 10.0.0.2 255.0.0.0\n no shutdown') },
    ],
    links: [['D1', 'g1/0/1', 'D2', 'g1/0/1'], ['D1', 'g1/0/2', 'D2', 'g1/0/2'], ['D1', 'g1/0/3', 'D2', 'g1/0/3'], ['D1', 'g1/0/4', 'D2', 'g1/0/4']],
    addressing: [A('D1', 'VLAN 1', '10.0.0.1', '255.0.0.0'), A('D2', 'VLAN 1', '10.0.0.2', '255.0.0.0')],
    tasks: `D2 already runs LACP (channel-group 12, active) on G1/0/1-4. D1 has plain trunks, so the links stay down until D1 joins the bundle.

1. **System priority.** On D1: \`lacp system-priority 1\`. The switch with the lower system priority decides which links are active when not all of them can be.
2. **Build the bundle on D1** (shut the ports first, as you would on real gear): \`interface range g1/0/1-4\` → \`shutdown\` → \`channel-group 12 mode active\` → \`lacp rate fast\` → \`no shutdown\`. Also set \`lacp rate fast\` on D2's members (LACPDUs every second instead of every 30 s, so failures are noticed sooner).
3. **Limits on D1's Port-channel 12:** \`port-channel min-links 2\` (the bundle goes down if fewer than 2 links remain) and \`lacp max-bundle 3\` (only 3 links forward, the 4th waits as **hot-standby**).
4. **Load balancing.** \`show etherchannel load-balance\` shows the default hash. Change D1 to \`port-channel load-balance src-dst-ip\`.

**Verify:** \`show etherchannel summary\` (3 × P, 1 × H), \`show lacp sys-id\`, \`show lacp neighbor\`.`,
    questions: [
      { q: 'Why does a single file transfer never use more than one member link?', a: 'The hash puts every frame of a flow (same addresses/ports) on the same link to keep packets in order. More links help only with many flows.' },
      { q: 'Which switch chooses the hot-standby port when max-bundle is set?', a: 'The one with the better (lower) LACP system priority, then lower MAC. Within it, lower port priority, then lower port number, wins.' },
      { q: 'What does min-links protect against?', a: 'A bundle that is technically up but has too little bandwidth left; dropping it lets routing or STP move traffic to a better path.' },
    ],
    checks: [
      { text: 'D1 LACP system priority is 1', fn: h => h.dev('D1').lacpSysPri === 1, hint: 'D1(config)# lacp system-priority 1' },
      { text: 'D1 G1/0/1-4 in channel-group 12 (LACP active), fast rate on both switches', fn: h => ['1', '2', '3', '4'].every(k => { const a = h.dev('D1').ifaces['GigabitEthernet1/0/' + k].sw, b = h.dev('D2').ifaces['GigabitEthernet1/0/' + k].sw; return a.channel?.group === 12 && a.channel.mode === 'active' && a.lacpFast && b.lacpFast; }), hint: 'channel-group 12 mode active + lacp rate fast on each member' },
      { text: 'Po12 on D1: min-links 2 and max-bundle 3', fn: h => h.dev('D1').ifaces['Port-channel12']?.minLinks === 2 && h.dev('D1').ifaces['Port-channel12']?.maxBundle === 3, hint: 'interface port-channel 12 → port-channel min-links 2 → lacp max-bundle 3' },
      { text: '3 links bundled, 1 hot-standby', fn: h => { const st = ['1', '2', '3', '4'].map(k => h.bundled('D1', 'g1/0/' + k)); return st.filter(x => x === 'P').length === 3 && st.filter(x => x === 'H').length === 1; }, hint: 'Don\'t forget no shutdown on the members.' },
      { text: 'D1 hashes on source and destination IP', fn: h => h.dev('D1').ecLoadBalance === 'src-dst-ip', hint: 'port-channel load-balance src-dst-ip' },
      { text: 'D1 pings D2 over the bundle', fn: h => h.ping('D1', '10.0.0.2'), hint: '' },
    ],
    solution: {
      D1: 'lacp system-priority 1\ninterface range g1/0/1-4\n shutdown\n channel-group 12 mode active\n lacp rate fast\n no shutdown\ninterface port-channel 12\n port-channel min-links 2\n lacp max-bundle 3\nexit\nport-channel load-balance src-dst-ip',
      D2: 'interface range g1/0/1-4\n lacp rate fast',
    },
  },
];
