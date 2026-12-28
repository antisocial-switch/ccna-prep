// CCNP ENCOR (350-401) routing labs: static routes, OSPFv2 single/multi-area, eBGP, GRE.
// Topologies and addressing follow the NetAcad ENCOR v8 labs; tasks and explanations are written fresh.
import { A, ip2n } from './kit.js';

const C3650 = { ports: 'sw3650', model: 'WS-C3650-24PS' };
const base = (n, extra = '') => `hostname ${n}\nno ip domain lookup\nline con 0\n exec-timeout 0 0\n logging synchronous\n${extra}`;
const intf = (n, ip, mask) => `interface ${n}\n ip address ${ip} ${mask}\n no shutdown`;
const routed = (n, ip, mask) => `interface ${n}\n no switchport\n ip address ${ip} ${mask}\n no shutdown`;
const R = (...lines) => lines.join('\n');
const ENC = { track: 'encor' };
const hasRoute = (h, dev, pfx, test) => { const [p, l] = pfx.split('/'); return h.net.routes(dev).some(r => r.net === ip2n(p) && r.len === +l && (!test || test(r))); };

export const ENCOR_ROUTING_LABS = [
  // ---------------- 6.1.2 Static routes ----------------
  {
    ...ENC, id: 'en-static', title: 'Investigate Static Routes', source: 'ENCOR 6.1.2', blueprint: 'Infrastructure', topic: 'Static Routing', kind: 'config', level: 2,
    summary: 'Compare directly attached, recursive and fully specified static routes, add a floating backup and a Null0 discard route.',
    devices: [
      { name: 'R1', kind: 'router', ports: 'isr4321', x: 220, y: 230, config: base('R1', R(intf('g0/0/0', '10.1.2.1', '255.255.255.0'), intf('s0/1/0', '10.1.3.1', '255.255.255.128'), intf('s0/1/1', '10.1.3.129', '255.255.255.128'), intf('lo0', '192.168.1.1', '255.255.255.224'))) },
      { name: 'R2', kind: 'router', ports: 'isr4321', x: 500, y: 80, config: base('R2', R(intf('g0/0/0', '10.1.2.2', '255.255.255.0'), intf('g0/0/1', '10.2.3.2', '255.255.255.0'), intf('lo0', '192.168.2.1', '255.255.255.224'))) },
      { name: 'R3', kind: 'router', ports: 'isr4321', x: 780, y: 230, config: base('R3', R(intf('g0/0/0', '10.2.3.3', '255.255.255.0'), intf('s0/1/0', '10.1.3.3', '255.255.255.128'), intf('s0/1/1', '10.1.3.130', '255.255.255.128'), intf('lo0', '192.168.3.1', '255.255.255.224'))) },
    ],
    links: [['R1', 'g0/0/0', 'R2', 'g0/0/0'], ['R2', 'g0/0/1', 'R3', 'g0/0/0'], ['R1', 's0/1/0', 'R3', 's0/1/0'], ['R1', 's0/1/1', 'R3', 's0/1/1']],
    addressing: [A('R1', 'G0/0/0', '10.1.2.1', '/24'), A('R1', 'S0/1/0', '10.1.3.1', '/25'), A('R1', 'S0/1/1', '10.1.3.129', '/25'), A('R1', 'Loopback0', '192.168.1.1', '/27'),
      A('R2', 'G0/0/0', '10.1.2.2', '/24'), A('R2', 'G0/0/1', '10.2.3.2', '/24'), A('R2', 'Loopback0', '192.168.2.1', '/27'),
      A('R3', 'G0/0/0', '10.2.3.3', '/24'), A('R3', 'S0/1/0', '10.1.3.3', '/25'), A('R3', 'S0/1/1', '10.1.3.130', '/25'), A('R3', 'Loopback0', '192.168.3.1', '/27')],
    tasks: `All interfaces are addressed. No routing yet, so each router only knows its connected networks.

**Part 1: Three ways to write a static route (on R1)**
1. **Directly attached** (exit interface only): \`ip route 192.168.2.0 255.255.255.224 g0/0/0\`. On Ethernet this relies on R2 answering proxy ARP for every destination, so it is fragile.
2. **Recursive** (next hop only) vs **fully specified** (interface + next hop): add \`ip route 10.2.3.0 255.255.255.0 g0/0/0 10.1.2.2\`. Fully specified routes need no recursive lookup and are the recommended form on multi-access links.

**Part 2: Primary and floating backup (on R1)**
1. Primary: \`ip route 192.168.3.0 255.255.255.224 s0/1/0 10.1.3.3\`.
2. Backup over the other serial link with administrative distance **7**: \`ip route 192.168.3.0 255.255.255.224 s0/1/1 10.1.3.130 7\`. It stays out of the routing table while the primary works.
3. Test: shut S0/1/0, check \`show ip route static\` and \`traceroute 192.168.3.1 source lo0\`, then bring S0/1/0 back.

**Part 3: Discard route.** \`ip route 209.165.200.0 255.255.255.0 null 0\`: traffic for that range is dropped on R1 instead of following a default route somewhere.

**Part 4: Return routes**
- R2: routes to 192.168.1.0/27 (via 10.1.2.1) and 192.168.3.0/27 (via 10.2.3.3).
- R3: routes to 192.168.1.0/27 (via 10.1.3.1) and 192.168.2.0/27 (via 10.2.3.2).

**Verify:** \`ping 192.168.2.1 source lo0\` and \`ping 192.168.3.1 source lo0\` from R1.

> The original lab repeats Parts 1–2 for IPv6. The simulator accepts \`ipv6 route\` but only grades IPv4.`,
    questions: [
      { q: 'Why is a static route out an Ethernet interface (with no next hop) discouraged?', a: 'The router treats every destination as directly connected and ARPs for it, relying on proxy ARP. That fills the ARP cache and breaks if proxy ARP is off.' },
      { q: 'How does a floating static route stay hidden?', a: 'Its administrative distance (7 here) is worse than the primary\'s (1), so it is only installed when the primary disappears.' },
      { q: 'What is a route to Null0 good for?', a: 'Dropping traffic for address space you own but are not using (or that you summarise), so it does not loop or leak toward a default route.' },
    ],
    checks: [
      { text: 'R1: directly attached route to 192.168.2.0/27 out G0/0/0', fn: h => hasRoute(h, 'R1', '192.168.2.0/27', r => r.code === 'S' && r.hops[0].nh == null && r.hops[0].ifn === 'GigabitEthernet0/0/0'), hint: 'ip route 192.168.2.0 255.255.255.224 g0/0/0' },
      { text: 'R1: fully specified route to 10.2.3.0/24 (G0/0/0 + 10.1.2.2)', fn: h => h.dev('R1').routes.some(r => r.net === ip2n('10.2.3.0') && r.len === 24 && r.exitIf === 'GigabitEthernet0/0/0' && r.nh === ip2n('10.1.2.2')), hint: 'ip route 10.2.3.0 255.255.255.0 g0/0/0 10.1.2.2' },
      { text: 'R1: primary route to 192.168.3.0/27 via S0/1/0, floating backup (AD 7) configured', fn: h => hasRoute(h, 'R1', '192.168.3.0/27', r => r.ad === 1 && r.hops[0].nh === ip2n('10.1.3.3')) && h.dev('R1').routes.some(r => r.net === ip2n('192.168.3.0') && r.ad === 7 && r.nh === ip2n('10.1.3.130')), hint: 'ip route 192.168.3.0 255.255.255.224 s0/1/1 10.1.3.130 7' },
      { text: 'The floating route takes over when S0/1/0 fails', fn: h => h.whileDown('R1', 's0/1/0', () => hasRoute(h, 'R1', '192.168.3.0/27', r => r.ad === 7)), hint: 'The backup must use the other serial link (S0/1/1, next hop 10.1.3.130).' },
      { text: 'R1: 209.165.200.0/24 is discarded to Null0', fn: h => hasRoute(h, 'R1', '209.165.200.0/24', r => r.hops[0].ifn === 'Null0'), hint: 'ip route 209.165.200.0 255.255.255.0 null 0' },
      { text: 'All loopbacks reach each other', fn: h => h.pingSrc('R1', 'lo0', '192.168.2.1') && h.pingSrc('R1', 'lo0', '192.168.3.1') && h.pingSrc('R2', 'lo0', '192.168.3.1'), hint: 'R2 and R3 need routes back to the other loopbacks.' },
    ],
    solution: {
      R1: 'ip route 192.168.2.0 255.255.255.224 g0/0/0\nip route 10.2.3.0 255.255.255.0 g0/0/0 10.1.2.2\nip route 192.168.3.0 255.255.255.224 s0/1/0 10.1.3.3\nip route 192.168.3.0 255.255.255.224 s0/1/1 10.1.3.130 7\nip route 209.165.200.0 255.255.255.0 null 0',
      R2: 'ip route 192.168.1.0 255.255.255.224 10.1.2.1\nip route 192.168.3.0 255.255.255.224 10.2.3.3',
      R3: 'ip route 192.168.1.0 255.255.255.224 10.1.3.1\nip route 192.168.2.0 255.255.255.224 10.2.3.2',
    },
  },

  // ---------------- 8.1.2 Single-area OSPFv2 ----------------
  {
    ...ENC, id: 'en-ospf1', title: 'Implement Single-Area OSPFv2', source: 'ENCOR 8.1.2', blueprint: 'Infrastructure', topic: 'OSPF', kind: 'config', level: 2,
    summary: 'OSPF between a router and two multilayer switches on a shared segment: network statements both ways, a default route, passive interfaces, timers and DR placement.',
    devices: [
      { name: 'R1', kind: 'router', ports: 'isr4321', x: 500, y: 60, config: base('R1', R(intf('g0/0/1', '10.10.0.1', '255.255.255.248'), intf('lo0', '209.165.200.225', '255.255.255.224'), intf('lo1', '192.168.1.1', '255.255.255.192'))) },
      { name: 'A1', kind: 'switch', x: 500, y: 200, config: base('A1', 'interface vlan 1\n ip address 10.10.0.4 255.255.255.248\n no shutdown') },
      { name: 'D1', kind: 'switch', ...C3650, x: 250, y: 320, config: base('D1', R(routed('g1/0/5', '10.10.0.2', '255.255.255.248'), routed('g1/0/23', '10.10.8.1', '255.255.255.0'), routed('g1/0/24', '10.10.9.1', '255.255.255.0'))) },
      { name: 'D2', kind: 'switch', ...C3650, x: 750, y: 320, config: base('D2', R(routed('g1/0/5', '10.10.0.3', '255.255.255.248'), routed('g1/0/23', '10.10.24.1', '255.255.255.0'), routed('g1/0/24', '10.10.25.1', '255.255.255.0'))) },
      { name: 'PC1', kind: 'pc', ip: '10.10.8.10', gw: '10.10.8.1', x: 110, y: 480 },
      { name: 'PC2', kind: 'pc', ip: '10.10.9.10', gw: '10.10.9.1', x: 370, y: 480 },
      { name: 'PC3', kind: 'pc', ip: '10.10.24.10', gw: '10.10.24.1', x: 630, y: 480 },
      { name: 'PC4', kind: 'pc', ip: '10.10.25.10', gw: '10.10.25.1', x: 890, y: 480 },
    ],
    links: [['R1', 'g0/0/1', 'A1', 'f0/1'], ['D1', 'g1/0/5', 'A1', 'f0/2'], ['D2', 'g1/0/5', 'A1', 'f0/3'], ['D1', 'g1/0/23', 'PC1', 'f0'], ['D1', 'g1/0/24', 'PC2', 'f0'], ['D2', 'g1/0/23', 'PC3', 'f0'], ['D2', 'g1/0/24', 'PC4', 'f0']],
    addressing: [A('R1', 'G0/0/1', '10.10.0.1', '/29'), A('R1', 'Loopback0', '209.165.200.225', '/27'), A('R1', 'Loopback1', '192.168.1.1', '/26'), A('D1', 'G1/0/5', '10.10.0.2', '/29'), A('D1', 'G1/0/23', '10.10.8.1', '/24'), A('D1', 'G1/0/24', '10.10.9.1', '/24'),
      A('D2', 'G1/0/5', '10.10.0.3', '/29'), A('D2', 'G1/0/23', '10.10.24.1', '/24'), A('D2', 'G1/0/24', '10.10.25.1', '/24'), A('A1', 'VLAN 1', '10.10.0.4', '/29'), A('PC1', 'NIC', '10.10.8.10', '/24', '10.10.8.1'), A('PC4', 'NIC', '10.10.25.10', '/24', '10.10.25.1')],
    tasks: `R1, D1 and D2 share one Ethernet segment (10.10.0.0/29) through A1. D1 and D2 use routed ports. Use **OSPF process 123, area 0** everywhere.

**Part 1: Start OSPF three ways**
1. **D1:** \`ip routing\`, then \`router ospf 123\`, \`router-id 1.1.1.2\` and one **exact-match** statement per interface: \`network 10.10.0.2 0.0.0.0 area 0\` (also 10.10.8.1 and 10.10.9.1).
2. **D2:** \`ip routing\`, router ID **1.1.1.3**, and **wildcard** statements per subnet: \`network 10.10.0.0 0.0.0.7 area 0\`, \`network 10.10.24.0 0.0.0.255 area 0\`, \`network 10.10.25.0 0.0.0.255 area 0\`.
3. **R1:** router ID **1.1.1.1**, then **interface mode**: \`ip ospf 123 area 0\` on G0/0/1 and Loopback1. On Loopback1 also add \`ip ospf network point-to-point\`, so it is advertised as /26 instead of a /32 host route.

**Part 2: Default route.** R1 has the "Internet" on Loopback0: \`ip route 0.0.0.0 0.0.0.0 lo0\`, then \`default-information originate\` under OSPF. D1 and D2 get an **O*E2** default.

**Part 3: Tidy up**
1. On D1 and D2: \`passive-interface default\`, then \`no passive-interface g1/0/5\` (Hellos only where neighbours are).
2. On all three: \`auto-cost reference-bandwidth 1000\` so Gigabit and faster links get different costs.
3. On all three segment interfaces: \`ip ospf hello-interval 5\` and \`ip ospf dead-interval 20\` (they must match or adjacencies drop).

**Part 4: DR placement.** Make R1 the DR: \`ip ospf priority 255\` on R1 G0/0/1 and \`ip ospf priority 0\` on D1/D2 G1/0/5. The DR election is not pre-emptive, so then run \`clear ip ospf process\` on **all three** devices (within a minute of each other).

**Verify:** \`show ip ospf neighbor\` (R1 = DR, D1/D2 = DROTHER), \`show ip route ospf\`, \`show ip protocols\`, PC1 → PC4 and PC1 → 209.165.200.225.`,
    questions: [
      { q: 'Why do D1 and D2 show 2WAY/DROTHER with each other?', a: 'On a broadcast segment DROTHERs only become FULL with the DR and BDR. With both at priority 0 they stay in 2WAY with each other, which is normal.' },
      { q: 'Why did changing the priority not move the DR immediately?', a: 'The DR/BDR election only happens when the segment comes up (or the DR fails). A running DR is never pre-empted, so the process must be reset.' },
      { q: 'What does ip ospf network point-to-point on a loopback change?', a: 'OSPF advertises the loopback\'s real subnet (/26 here) instead of a /32 host route.' },
    ],
    checks: [
      { text: 'Router IDs: R1 1.1.1.1, D1 1.1.1.2, D2 1.1.1.3 (D1/D2 routing)', fn: h => h.rid('R1') === '1.1.1.1' && h.rid('D1') === '1.1.1.2' && h.rid('D2') === '1.1.1.3' && h.dev('D1').ipRouting && h.dev('D2').ipRouting, hint: 'ip routing (switches), router ospf 123 → router-id …' },
      { text: 'R1 is fully adjacent with D1 and D2', fn: h => h.nbr('R1', 'D1') && h.nbr('R1', 'D2'), hint: 'All three need area 0 on the 10.10.0.0/29 segment and matching timers.' },
      { text: 'R1 uses interface commands; D1 learns 192.168.1.0/26', fn: h => h.cfg('R1', /ip ospf 123 area 0/) && h.route('D1', '192.168.1.0/26', 'O'), hint: 'interface lo1 → ip ospf network point-to-point → ip ospf 123 area 0' },
      { text: 'D1 and D2 learn a default route (O*E2) from R1', fn: h => h.route('D1', '0.0.0.0/0', 'O*E2') && h.route('D2', '0.0.0.0/0', 'O*E2'), hint: 'R1: ip route 0.0.0.0 0.0.0.0 lo0 + router ospf 123 → default-information originate' },
      { text: 'D1/D2: passive by default, G1/0/5 active', fn: h => ['D1', 'D2'].every(s => h.passive(s, 'g1/0/23') && h.passive(s, 'g1/0/24') && !h.passive(s, 'g1/0/5')), hint: 'passive-interface default → no passive-interface g1/0/5' },
      { text: 'Reference bandwidth 1000 on all three', fn: h => ['R1', 'D1', 'D2'].every(s => h.dev(s).ospf?.refBw === 1000), hint: 'auto-cost reference-bandwidth 1000' },
      { text: 'Hello 5 / dead 20 on the shared segment', fn: h => [['R1', 'GigabitEthernet0/0/1'], ['D1', 'GigabitEthernet1/0/5'], ['D2', 'GigabitEthernet1/0/5']].every(([s, i]) => h.dev(s).ifaces[i].ospf.hello === 5 && h.dev(s).ifaces[i].ospf.dead === 20), hint: 'ip ospf hello-interval 5 / ip ospf dead-interval 20' },
      { text: 'R1 is the DR, D1 and D2 are DROTHERs', fn: h => h.role('R1', 'g0/0/1') === 'DR' && h.role('D1', 'g1/0/5') === 'DROTHER' && h.role('D2', 'g1/0/5') === 'DROTHER', hint: 'Priorities 255 / 0, then clear ip ospf process on all three.' },
      { text: 'PC1 reaches PC4 and the "Internet" (209.165.200.225)', fn: h => h.ping('PC1', '10.10.25.10') && h.ping('PC1', '209.165.200.225'), hint: '' },
    ],
    solution: {
      D1: 'ip routing\nrouter ospf 123\n router-id 1.1.1.2\n auto-cost reference-bandwidth 1000\n network 10.10.0.2 0.0.0.0 area 0\n network 10.10.8.1 0.0.0.0 area 0\n network 10.10.9.1 0.0.0.0 area 0\n passive-interface default\n no passive-interface g1/0/5\ninterface g1/0/5\n ip ospf hello-interval 5\n ip ospf dead-interval 20\n ip ospf priority 0\nend\nclear ip ospf process (answer: yes)',
      D2: 'ip routing\nrouter ospf 123\n router-id 1.1.1.3\n auto-cost reference-bandwidth 1000\n network 10.10.0.0 0.0.0.7 area 0\n network 10.10.24.0 0.0.0.255 area 0\n network 10.10.25.0 0.0.0.255 area 0\n passive-interface default\n no passive-interface g1/0/5\ninterface g1/0/5\n ip ospf hello-interval 5\n ip ospf dead-interval 20\n ip ospf priority 0\nend\nclear ip ospf process (answer: yes)',
      R1: 'router ospf 123\n router-id 1.1.1.1\n auto-cost reference-bandwidth 1000\ninterface lo1\n ip ospf network point-to-point\n ip ospf 123 area 0\ninterface g0/0/1\n ip ospf 123 area 0\n ip ospf hello-interval 5\n ip ospf dead-interval 20\n ip ospf priority 255\nexit\nip route 0.0.0.0 0.0.0.0 lo0\nrouter ospf 123\n default-information originate\nend\nclear ip ospf process (answer: yes)',
    },
  },

  // ---------------- 9.1.2 Multi-area OSPFv2 ----------------
  {
    ...ENC, id: 'en-ospf-multi', title: 'Implement Multi-Area OSPFv2', source: 'ENCOR 9.1.2', blueprint: 'Infrastructure', topic: 'OSPF', kind: 'config', level: 3,
    summary: 'Build a backbone and two non-backbone areas, make R1 and R3 area border routers, and follow inter-area (O IA) and external routes.',
    devices: [
      { name: 'R2', kind: 'router', ports: 'isr4321', x: 500, y: 60, config: base('R2', R(intf('g0/0/0', '172.16.0.1', '255.255.255.252'), intf('g0/0/1', '172.16.1.1', '255.255.255.252'), intf('lo0', '209.165.200.225', '255.255.255.224'))) },
      { name: 'R1', kind: 'router', ports: 'isr4321', x: 240, y: 190, config: base('R1', R(intf('g0/0/0', '172.16.0.2', '255.255.255.252'), intf('g0/0/1', '10.10.0.1', '255.255.255.252'))) },
      { name: 'R3', kind: 'router', ports: 'isr4321', x: 760, y: 190, config: base('R3', R(intf('g0/0/0', '172.16.1.2', '255.255.255.252'), intf('g0/0/1', '10.10.4.1', '255.255.255.252'))) },
      { name: 'D1', kind: 'switch', ...C3650, x: 240, y: 340, config: base('D1', R('ip routing', routed('g1/0/11', '10.10.0.2', '255.255.255.252'), routed('g1/0/23', '10.10.1.1', '255.255.255.0'))) },
      { name: 'D2', kind: 'switch', ...C3650, x: 760, y: 340, config: base('D2', R('ip routing', routed('g1/0/11', '10.10.4.2', '255.255.255.252'), routed('g1/0/23', '10.10.5.1', '255.255.255.0'))) },
      { name: 'PC1', kind: 'pc', ip: '10.10.1.10', gw: '10.10.1.1', x: 240, y: 490 },
      { name: 'PC2', kind: 'pc', ip: '10.10.5.10', gw: '10.10.5.1', x: 760, y: 490 },
    ],
    links: [['R1', 'g0/0/0', 'R2', 'g0/0/0'], ['R2', 'g0/0/1', 'R3', 'g0/0/0'], ['R1', 'g0/0/1', 'D1', 'g1/0/11'], ['R3', 'g0/0/1', 'D2', 'g1/0/11'], ['D1', 'g1/0/23', 'PC1', 'f0'], ['D2', 'g1/0/23', 'PC2', 'f0']],
    addressing: [A('R1', 'G0/0/0', '172.16.0.2', '/30'), A('R1', 'G0/0/1', '10.10.0.1', '/30'), A('R2', 'G0/0/0', '172.16.0.1', '/30'), A('R2', 'G0/0/1', '172.16.1.1', '/30'), A('R2', 'Loopback0', '209.165.200.225', '/27'),
      A('R3', 'G0/0/0', '172.16.1.2', '/30'), A('R3', 'G0/0/1', '10.10.4.1', '/30'), A('D1', 'G1/0/11', '10.10.0.2', '/30'), A('D1', 'G1/0/23', '10.10.1.1', '/24'), A('D2', 'G1/0/11', '10.10.4.2', '/30'), A('D2', 'G1/0/23', '10.10.5.1', '/24'),
      A('PC1', 'NIC', '10.10.1.10', '/24', '10.10.1.1'), A('PC2', 'NIC', '10.10.5.10', '/24', '10.10.5.1')],
    tasks: `Addressing is done and D1/D2 already route. Use **OSPF process 123** and \`auto-cost reference-bandwidth 1000\` on every device.

| Device | Router ID | Areas |
|---|---|---|
| D1 | 1.1.1.2 | area 1 (both interfaces) |
| R1 | 1.1.1.1 | G0/0/0 area 0, G0/0/1 area 1 |
| R2 | 2.2.2.1 | area 0 (both links) |
| R3 | 3.3.3.1 | G0/0/0 area 0, G0/0/1 area 2 |
| D2 | 3.3.3.2 | area 2 (both interfaces) |

1. Configure each device with \`network\` statements that put every interface in the right area (use the /30 wildcard 0.0.0.3 and /24 wildcard 0.0.0.255).
2. R1 and R3 now have interfaces in two areas: they are **Area Border Routers**. Confirm with \`show ip ospf\` ("It is an area border router").
3. On **R2**: \`ip route 0.0.0.0 0.0.0.0 lo0\` and \`default-information originate\`. R2 becomes an ASBR.
4. Read the routing tables: on D1, PC2's network shows as **O IA** (it comes from another area through the ABRs) and the default as **O*E2**.

**Verify:** \`show ip ospf neighbor\`, \`show ip ospf interface brief\`, \`show ip route ospf\`, \`show ip ospf database\`, PC1 → PC2.`,
    questions: [
      { q: 'Why must every non-backbone area touch area 0?', a: 'Inter-area routes are passed between areas only through the backbone (area 0) by ABRs. That keeps inter-area routing loop-free.' },
      { q: 'Which LSA type carries an O IA route?', a: 'A Type 3 summary LSA, created by the ABR for networks in another area.' },
      { q: 'What is the advantage of splitting into areas?', a: 'Topology changes (Type 1/2 LSAs) stay inside an area, so SPF runs and LSDBs stay smaller; other areas only see summaries.' },
    ],
    checks: [
      { text: 'Router IDs set as in the table', fn: h => h.rid('D1') === '1.1.1.2' && h.rid('R1') === '1.1.1.1' && h.rid('R2') === '2.2.2.1' && h.rid('R3') === '3.3.3.1' && h.rid('D2') === '3.3.3.2', hint: 'router ospf 123 → router-id …' },
      { text: 'All four adjacencies are FULL', fn: h => h.nbr('D1', 'R1') && h.nbr('R1', 'R2') && h.nbr('R2', 'R3') && h.nbr('R3', 'D2'), hint: 'Both ends of a link must put it in the same area.' },
      { text: 'R1 and R3 are ABRs (area 0 + area 1 / area 2)', fn: h => { const ar = d => [...new Set(Object.values(h.net.c.ospf[d]?.ifs || {}).map(x => x.area))].sort().join(','); return ar('R1') === '0,1' && ar('R3') === '0,2'; }, hint: 'R1: network 172.16.0.0 0.0.0.3 area 0 + network 10.10.0.0 0.0.0.3 area 1' },
      { text: 'D1 sees PC2\'s network as inter-area (O IA)', fn: h => h.route('D1', '10.10.5.0/24', 'O IA'), hint: '' },
      { text: 'D1 and D2 get the default route from R2 (O*E2)', fn: h => h.route('D1', '0.0.0.0/0', 'O*E2') && h.route('D2', '0.0.0.0/0', 'O*E2'), hint: 'R2: ip route 0.0.0.0 0.0.0.0 lo0 + default-information originate' },
      { text: 'Reference bandwidth 1000 everywhere', fn: h => ['R1', 'R2', 'R3', 'D1', 'D2'].every(s => h.dev(s).ospf?.refBw === 1000), hint: 'auto-cost reference-bandwidth 1000' },
      { text: 'PC1 reaches PC2 and 209.165.200.225', fn: h => h.ping('PC1', '10.10.5.10') && h.ping('PC1', '209.165.200.225'), hint: '' },
    ],
    solution: {
      D1: 'router ospf 123\n router-id 1.1.1.2\n auto-cost reference-bandwidth 1000\n network 10.10.0.0 0.0.0.3 area 1\n network 10.10.1.0 0.0.0.255 area 1',
      R1: 'router ospf 123\n router-id 1.1.1.1\n auto-cost reference-bandwidth 1000\n network 172.16.0.0 0.0.0.3 area 0\n network 10.10.0.0 0.0.0.3 area 1',
      R2: 'router ospf 123\n router-id 2.2.2.1\n auto-cost reference-bandwidth 1000\n network 172.16.0.0 0.0.0.3 area 0\n network 172.16.1.0 0.0.0.3 area 0\n default-information originate\nexit\nip route 0.0.0.0 0.0.0.0 lo0',
      R3: 'router ospf 123\n router-id 3.3.3.1\n auto-cost reference-bandwidth 1000\n network 172.16.1.0 0.0.0.3 area 0\n network 10.10.4.0 0.0.0.3 area 2',
      D2: 'router ospf 123\n router-id 3.3.3.2\n auto-cost reference-bandwidth 1000\n network 10.10.4.0 0.0.0.3 area 2\n network 10.10.5.0 0.0.0.255 area 2',
    },
  },

  // ---------------- 11.1.2 eBGP ----------------
  {
    ...ENC, id: 'en-ebgp', title: 'Implement eBGP for IPv4', source: 'ENCOR 11.1.2', blueprint: 'Infrastructure', topic: 'BGP', kind: 'config', level: 3,
    summary: 'Peer three autonomous systems with eBGP, advertise loopback networks, summarise with aggregate-address and send a default route.',
    devices: [
      { name: 'R2', kind: 'router', ports: 'isr4321', x: 500, y: 70, config: base('R2', R(intf('g0/0/0', '10.1.2.2', '255.255.255.0'), intf('g0/0/1', '10.2.3.2', '255.255.255.0'), intf('lo0', '192.168.2.1', '255.255.255.224'), intf('lo1', '192.168.2.65', '255.255.255.192'))) },
      { name: 'R1', kind: 'router', ports: 'isr4321', x: 220, y: 300, config: base('R1', R(intf('g0/0/0', '10.1.2.1', '255.255.255.0'), intf('s0/1/0', '10.1.3.1', '255.255.255.128'), intf('s0/1/1', '10.1.3.129', '255.255.255.128'), intf('lo0', '192.168.1.1', '255.255.255.224'), intf('lo1', '192.168.1.65', '255.255.255.192'))) },
      { name: 'R3', kind: 'router', ports: 'isr4321', x: 780, y: 300, config: base('R3', R(intf('g0/0/0', '10.2.3.3', '255.255.255.0'), intf('s0/1/0', '10.1.3.3', '255.255.255.128'), intf('s0/1/1', '10.1.3.130', '255.255.255.128'), intf('lo0', '192.168.3.1', '255.255.255.224'), intf('lo1', '192.168.3.65', '255.255.255.192'))) },
    ],
    links: [['R1', 'g0/0/0', 'R2', 'g0/0/0'], ['R2', 'g0/0/1', 'R3', 'g0/0/0'], ['R1', 's0/1/0', 'R3', 's0/1/0'], ['R1', 's0/1/1', 'R3', 's0/1/1']],
    addressing: [A('R1 · AS 1000', 'G0/0/0', '10.1.2.1', '/24'), A('R1', 'S0/1/0 / S0/1/1', '10.1.3.1 / 10.1.3.129', '/25'), A('R1', 'Lo0 / Lo1', '192.168.1.1 / 192.168.1.65', '/27 · /26'),
      A('R2 · AS 500', 'G0/0/0 / G0/0/1', '10.1.2.2 / 10.2.3.2', '/24'), A('R2', 'Lo0 / Lo1', '192.168.2.1 / 192.168.2.65', '/27 · /26'),
      A('R3 · AS 300', 'G0/0/0', '10.2.3.3', '/24'), A('R3', 'S0/1/0 / S0/1/1', '10.1.3.3 / 10.1.3.130', '/25'), A('R3', 'Lo0 / Lo1', '192.168.3.1 / 192.168.3.65', '/27 · /26')],
    tasks: `Three companies, three AS numbers: **R1 = AS 1000**, **R2 = AS 500**, **R3 = AS 300**. Interfaces are addressed; there is no IGP.

**Part 1: Peering**
1. **R1:** \`router bgp 1000\`, \`bgp router-id 1.1.1.1\`, and a \`neighbor … remote-as …\` for R2 (10.1.2.2, AS 500) and for *both* of R3's serial addresses (10.1.3.3 and 10.1.3.130, AS 300).
2. **R2:** AS 500, router ID 2.2.2.2, neighbours 10.1.2.1 (AS 1000) and 10.2.3.3 (AS 300).
3. **R3:** AS 300, router ID 3.3.3.3, and \`no bgp default ipv4-unicast\`. That means neighbours are only *defined* globally; inside \`address-family ipv4\` you must \`neighbor … activate\` each one (10.2.3.2, 10.1.3.1, 10.1.3.129).
4. \`show ip bgp summary\`: every neighbour should show a prefix count instead of Idle/Active.

**Part 2: Advertise.** Each router advertises its two loopback networks with \`network <net> mask <mask>\` (on R3 inside the IPv4 address family). The mask must match the routing table exactly, or nothing is advertised.

**Part 3: Summarise.** On R1: \`aggregate-address 192.168.1.0 255.255.255.0 summary-only\`. Its neighbours now see one /24 instead of the /27 and /26 (they show as **s** = suppressed in R1's \`show ip bgp\`).

**Part 4: Default route.** On R2: \`neighbor 10.1.2.1 default-originate\`. R1 gets a BGP default route.

**Verify:** \`show ip bgp\`, \`show ip route bgp\`, \`ping 192.168.3.1 source lo0\` from R1.`,
    questions: [
      { q: 'Why do eBGP routes have administrative distance 20 and iBGP routes 200?', a: 'eBGP routes come from outside the AS and are preferred over IGP routes; iBGP routes are assumed to also be known by the IGP, which should win.' },
      { q: 'How does BGP stop routing loops between autonomous systems?', a: 'A router rejects any update whose AS_PATH already contains its own AS number.' },
      { q: 'Why might R2 prefer the path to 192.168.3.0/27 straight from R3 over the one via R1?', a: 'The direct path has a shorter AS_PATH (300 vs 1000 300). With equal weight and local preference, shorter AS_PATH wins.' },
    ],
    checks: [
      { text: 'All eBGP sessions are Established (R1 ×3, R2 ×2, R3 ×3)', fn: h => ['10.1.2.2', '10.1.3.3', '10.1.3.130'].every(n => h.bgpUp('R1', n)) && ['10.1.2.1', '10.2.3.3'].every(n => h.bgpUp('R2', n)) && ['10.2.3.2', '10.1.3.1', '10.1.3.129'].every(n => h.bgpUp('R3', n)), hint: 'Check the remote-as numbers and, on R3, neighbor … activate under address-family ipv4.' },
      { text: 'R3 uses no bgp default ipv4-unicast and activates its neighbours', fn: h => { const b = h.dev('R3').bgp; return !!b?.noDefault && Object.values(b.nbrs).length === 3 && Object.values(b.nbrs).every(n => n.activate); }, hint: 'no bgp default ipv4-unicast → address-family ipv4 → neighbor … activate' },
      { text: 'R1 learns R2\'s and R3\'s loopback networks via BGP', fn: h => h.route('R1', '192.168.2.0/27', 'B') && h.route('R1', '192.168.2.64/26', 'B') && h.route('R1', '192.168.3.0/27', 'B') && h.route('R1', '192.168.3.64/26', 'B'), hint: 'network 192.168.2.0 mask 255.255.255.224 (and the /26) on R2; same idea on R3' },
      { text: 'R2 sees only R1\'s /24 summary (the /27 and /26 are suppressed)', fn: h => h.route('R2', '192.168.1.0/24', 'B') && !h.route('R2', '192.168.1.0/27') && !h.route('R2', '192.168.1.64/26'), hint: 'R1: aggregate-address 192.168.1.0 255.255.255.0 summary-only' },
      { text: 'R1 has a BGP default route from R2', fn: h => h.route('R1', '0.0.0.0/0', 'B'), hint: 'R2: neighbor 10.1.2.1 default-originate' },
      { text: 'Loopbacks reach each other across the ASes', fn: h => h.pingSrc('R1', 'lo0', '192.168.3.1') && h.pingSrc('R2', 'lo1', '192.168.1.65'), hint: '' },
    ],
    solution: {
      R1: 'router bgp 1000\n bgp router-id 1.1.1.1\n neighbor 10.1.2.2 remote-as 500\n neighbor 10.1.3.3 remote-as 300\n neighbor 10.1.3.130 remote-as 300\n network 192.168.1.0 mask 255.255.255.224\n network 192.168.1.64 mask 255.255.255.192\n aggregate-address 192.168.1.0 255.255.255.0 summary-only',
      R2: 'router bgp 500\n bgp router-id 2.2.2.2\n neighbor 10.1.2.1 remote-as 1000\n neighbor 10.2.3.3 remote-as 300\n network 192.168.2.0 mask 255.255.255.224\n network 192.168.2.64 mask 255.255.255.192\n neighbor 10.1.2.1 default-originate',
      R3: 'router bgp 300\n bgp router-id 3.3.3.3\n no bgp default ipv4-unicast\n neighbor 10.2.3.2 remote-as 500\n neighbor 10.1.3.1 remote-as 1000\n neighbor 10.1.3.129 remote-as 1000\n address-family ipv4\n neighbor 10.2.3.2 activate\n neighbor 10.1.3.1 activate\n neighbor 10.1.3.129 activate\n network 192.168.3.0 mask 255.255.255.224\n network 192.168.3.64 mask 255.255.255.192\n exit-address-family',
    },
  },

  // ---------------- 16.1.2 GRE ----------------
  {
    ...ENC, id: 'en-gre', title: 'Implement a GRE Tunnel', source: 'ENCOR 16.1.2', blueprint: 'Virtualization', topic: 'GRE Tunnels', kind: 'config', level: 2,
    summary: 'Build a GRE tunnel between two sites across a provider that knows nothing about their private networks, route over it statically, then run OSPF through it.',
    devices: [
      { name: 'R1', kind: 'router', ports: 'isr4321', x: 180, y: 220, config: base('R1', R(intf('g0/0/0', '10.1.2.1', '255.255.255.0'), intf('lo0', '192.168.1.1', '255.255.255.0'), intf('lo1', '172.16.1.1', '255.255.255.0'), 'ip route 0.0.0.0 0.0.0.0 10.1.2.2')) },
      { name: 'R2', kind: 'router', ports: 'isr4321', x: 500, y: 90, config: base('R2', R(intf('g0/0/0', '10.1.2.2', '255.255.255.0'), intf('g0/0/1', '10.2.3.2', '255.255.255.0'), 'ip route 192.168.1.0 255.255.255.0 10.1.2.1', 'ip route 192.168.3.0 255.255.255.0 10.2.3.3')) },
      { name: 'R3', kind: 'router', ports: 'isr4321', x: 820, y: 220, config: base('R3', R(intf('g0/0/0', '10.2.3.3', '255.255.255.0'), intf('lo0', '192.168.3.1', '255.255.255.0'), intf('lo1', '172.16.3.1', '255.255.255.0'), 'ip route 0.0.0.0 0.0.0.0 10.2.3.2')) },
    ],
    links: [['R1', 'g0/0/0', 'R2', 'g0/0/0'], ['R2', 'g0/0/1', 'R3', 'g0/0/0']],
    addressing: [A('R1', 'G0/0/0', '10.1.2.1', '/24'), A('R1', 'Loopback0 (public)', '192.168.1.1', '/24'), A('R1', 'Loopback1 (private LAN)', '172.16.1.1', '/24'), A('R1', 'Tunnel0', '100.100.100.1', '/30'),
      A('R2 (provider)', 'G0/0/0 / G0/0/1', '10.1.2.2 / 10.2.3.2', '/24'), A('R3', 'G0/0/0', '10.2.3.3', '/24'), A('R3', 'Loopback0 (public)', '192.168.3.1', '/24'), A('R3', 'Loopback1 (private LAN)', '172.16.3.1', '/24'), A('R3', 'Tunnel0', '100.100.100.2', '/30')],
    tasks: `R2 is the provider. It can route between the two sites' **public** loopbacks (192.168.1.0/24 and 192.168.3.0/24) but has never heard of the **private** 172.16.x LANs. Try \`ping 172.16.3.1 source lo1\` on R1: it fails.

**Part 1: The tunnel**
On R1:
\`\`\`
interface tunnel 0
 ip address 100.100.100.1 255.255.255.252
 tunnel source loopback 0
 tunnel destination 192.168.3.1
 bandwidth 4000
 ip mtu 1400
\`\`\`
Mirror it on R3 (100.100.100.2, destination 192.168.1.1). \`show interfaces tunnel 0\`: the line protocol comes up once the router has a route to the tunnel destination. Ping 100.100.100.2 from R1.

**Part 2: Static routing over the tunnel.** R1: \`ip route 172.16.3.0 255.255.255.0 tunnel 0\`; R3: \`ip route 172.16.1.0 255.255.255.0 tunnel 0\`. The private ping now works. R2 still has no 172.16 routes: it only ever sees GRE packets between the public loopbacks.

**Part 3: OSPF over the tunnel.** Remove both static routes (\`no ip route …\`) and run OSPF process 4 instead:
- R1: \`router-id 1.1.1.4\`, \`network 100.100.100.0 0.0.0.3 area 0\`, \`network 172.16.1.0 0.0.0.255 area 1\`.
- R3: \`router-id 3.3.3.4\`, \`network 100.100.100.0 0.0.0.3 area 0\`, \`network 172.16.3.0 0.0.0.255 area 1\`.

The neighbour appears on Tunnel0 and the far LAN is learned through it. (OSPF advertises a loopback as a /32 host route, so you will see 172.16.3.1/32.)

> Never advertise the tunnel's own source or destination networks *into* the tunnel: the router would try to reach the tunnel endpoint through the tunnel itself (recursive routing) and the tunnel flaps.`,
    questions: [
      { q: 'What does GRE add to each packet?', a: 'A new outer IP header (tunnel source → tunnel destination) and a 4-byte GRE header, 24 bytes in total. That is why the tunnel MTU is lowered.' },
      { q: 'Is GRE encrypted?', a: 'No. GRE only encapsulates. For privacy it is combined with IPsec (GRE over IPsec, or an IPsec VTI).' },
      { q: 'Why can OSPF run over a GRE tunnel but not over a plain IPsec tunnel?', a: 'GRE carries multicast, so OSPF Hellos to 224.0.0.5 pass through. Classic policy-based IPsec only carries unicast that matches its crypto ACL.' },
    ],
    checks: [
      { text: 'Tunnel0 is up on R1 and R3 (100.100.100.1/30 and .2/30)', fn: h => h.up('R1', 'tunnel0') && h.up('R3', 'tunnel0') && h.ip('R1', 'tunnel0') === '100.100.100.1/30' && h.ip('R3', 'tunnel0') === '100.100.100.2/30', hint: 'interface tunnel 0 → ip address … → tunnel source loopback 0 → tunnel destination …' },
      { text: 'Tunnels run between the public loopbacks', fn: h => { const a = h.dev('R1').ifaces.Tunnel0?.tunnel, b = h.dev('R3').ifaces.Tunnel0?.tunnel; return a?.src === 'Loopback0' && a.dst === ip2n('192.168.3.1') && b?.src === 'Loopback0' && b.dst === ip2n('192.168.1.1'); }, hint: '' },
      { text: 'Part 2 done: static routes over the tunnel were used', fn: h => h.ran('R1', /^ip route 172\.16\.3\.0 255\.255\.255\.0 tu/i) && h.ran('R3', /^ip route 172\.16\.1\.0 255\.255\.255\.0 tu/i), hint: 'ip route 172.16.3.0 255.255.255.0 tunnel 0' },
      { text: 'OSPF neighbours over Tunnel0', fn: h => h.nbr('R1', 'R3') && h.rid('R1') === '1.1.1.4' && h.rid('R3') === '3.3.3.4', hint: 'router ospf 4 → router-id → network 100.100.100.0 0.0.0.3 area 0' },
      { text: 'Private LANs learned by OSPF (static routes removed)', fn: h => h.route('R1', '172.16.3.1/32', 'O') && h.route('R3', '172.16.1.1/32', 'O') && !h.net.routes('R1').some(r => r.code === 'S' && (r.net >>> 24) === 172) && !h.net.routes('R3').some(r => r.code === 'S' && (r.net >>> 24) === 172), hint: 'no ip route 172.16.3.0 255.255.255.0 tunnel 0; network 172.16.x.0 0.0.0.255 area 1' },
      { text: 'Private LANs talk through the tunnel; R2 never learns them', fn: h => h.pingSrc('R1', 'lo1', '172.16.3.1') && !h.net.routes('R2').some(r => (r.net >>> 24) === 172), hint: '' },
    ],
    solution: {
      R1: 'interface tunnel 0\n ip address 100.100.100.1 255.255.255.252\n tunnel source loopback 0\n tunnel destination 192.168.3.1\n bandwidth 4000\n ip mtu 1400\nexit\nip route 172.16.3.0 255.255.255.0 tunnel 0\nno ip route 172.16.3.0 255.255.255.0 tunnel 0\nrouter ospf 4\n router-id 1.1.1.4\n network 100.100.100.0 0.0.0.3 area 0\n network 172.16.1.0 0.0.0.255 area 1',
      R3: 'interface tunnel 0\n ip address 100.100.100.2 255.255.255.252\n tunnel source loopback 0\n tunnel destination 192.168.1.1\n bandwidth 4000\n ip mtu 1400\nexit\nip route 172.16.1.0 255.255.255.0 tunnel 0\nno ip route 172.16.1.0 255.255.255.0 tunnel 0\nrouter ospf 4\n router-id 3.3.3.4\n network 100.100.100.0 0.0.0.3 area 0\n network 172.16.3.0 0.0.0.255 area 1',
    },
  },
];
