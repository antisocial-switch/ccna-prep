// CCNP ENCOR (350-401) IP services and security labs: NTP, HSRP, VRRP, GLBP, NAT, ACLs, password and line protection.
// Topologies and addressing follow the NetAcad ENCOR v8 labs; tasks and explanations are written fresh.
import { A } from './kit.js';

const C3650 = { ports: 'sw3650', model: 'WS-C3650-24PS' };
const base = (n, extra = '') => `hostname ${n}\nno ip domain lookup\nline con 0\n exec-timeout 0 0\n logging synchronous\n${extra}`;
const intf = (n, ip, mask) => `interface ${n}\n ip address ${ip} ${mask}\n no shutdown`;
const routed = (n, ip, mask) => `interface ${n}\n no switchport\n ip address ${ip} ${mask}\n no shutdown`;
const R = (...lines) => lines.join('\n');
const ENC = { track: 'encor' };

// ---- the D1 / D2 / A1 block used by the three FHRP labs ----
const fhrpDist = (n, oct, vlans, svis, lo) => base(n, R('ip routing', ...vlans.map(([v, nm]) => `vlan ${v}\n name ${nm}`),
  'interface range g1/0/1-6\n switchport mode trunk', 'interface range g1/0/1-4\n channel-group 12 mode active', `interface range g1/0/5-6\n channel-group ${n === 'D1' ? 1 : 2} mode active`,
  ...svis.map(([v, net]) => intf(`vlan ${v}`, `${net}.${oct}`, '255.255.255.0')), intf('loopback 0', lo, '255.255.255.0')));
const fhrpAccess = (vlans, ports, mgmt, gw) => base('A1', R(...vlans.map(([v, nm]) => `vlan ${v}\n name ${nm}`), 'interface range f0/1-4\n switchport mode trunk', 'interface range f0/1-2\n channel-group 1 mode active', 'interface range f0/3-4\n channel-group 2 mode active',
  ...ports.map(([p, v]) => `interface ${p}\n switchport mode access\n switchport access vlan ${v}\n spanning-tree portfast`), intf(`vlan ${mgmt[0]}`, mgmt[1], '255.255.255.0'), `ip default-gateway ${gw}`));
const fhrpLinks = [['D1', 'g1/0/1', 'D2', 'g1/0/1'], ['D1', 'g1/0/2', 'D2', 'g1/0/2'], ['D1', 'g1/0/3', 'D2', 'g1/0/3'], ['D1', 'g1/0/4', 'D2', 'g1/0/4'], ['D1', 'g1/0/5', 'A1', 'f0/1'], ['D1', 'g1/0/6', 'A1', 'f0/2'], ['D2', 'g1/0/5', 'A1', 'f0/3'], ['D2', 'g1/0/6', 'A1', 'f0/4'], ['A1', 'f0/23', 'PC1', 'f0'], ['A1', 'f0/24', 'PC2', 'f0']];
const V1121 = [[11, 'FIRST_VLAN'], [21, 'SECOND_VLAN']];
const fhrp1121 = () => [
  { name: 'D1', kind: 'switch', ...C3650, x: 250, y: 100, config: fhrpDist('D1', 1, V1121, [[11, '10.11.0'], [21, '10.21.0']], '192.168.1.1') },
  { name: 'D2', kind: 'switch', ...C3650, x: 750, y: 100, config: fhrpDist('D2', 2, V1121, [[11, '10.11.0'], [21, '10.21.0']], '192.168.1.1') },
  { name: 'A1', kind: 'switch', x: 500, y: 300, config: fhrpAccess(V1121, [['f0/23', 11], ['f0/24', 21]], [11, '10.11.0.3'], '10.11.0.254') },
  { name: 'PC1', kind: 'pc', ip: '10.11.0.50', gw: '10.11.0.254', x: 330, y: 470 },
  { name: 'PC2', kind: 'pc', ip: '10.21.0.50', gw: '10.21.0.254', x: 670, y: 470 },
];
const addr1121 = [A('D1', 'VLAN 11 / VLAN 21', '10.11.0.1 / 10.21.0.1', '/24'), A('D1', 'Loopback0', '192.168.1.1', '/24'), A('D2', 'VLAN 11 / VLAN 21', '10.11.0.2 / 10.21.0.2', '/24'), A('D2', 'Loopback0', '192.168.1.1', '/24'),
  A('A1', 'VLAN 11', '10.11.0.3', '/24', '10.11.0.254'), A('PC1', 'A1 F0/23 · VLAN 11', '10.11.0.50', '/24', '10.11.0.254'), A('PC2', 'A1 F0/24 · VLAN 21', '10.21.0.50', '/24', '10.21.0.254')];
const vi = (h, d, v, proto, g) => h.fhrpCfg(d, 'vlan' + v, proto, g);

export const ENCOR_SERVICE_LABS = [
  // ---------------- 15.1.2 NTP ----------------
  {
    ...ENC, id: 'en-ntp', title: 'Implement NTP', source: 'ENCOR 15.1.2', blueprint: 'Network Assurance', topic: 'NTP', kind: 'config', level: 1,
    summary: 'Build an NTP hierarchy: an authoritative master, client/server peers across point-to-point links, and broadcast clients on a LAN.',
    devices: [
      { name: 'R3', kind: 'router', ports: 'isr4321', x: 820, y: 80, config: base('R3', R(intf('g0/0/0', '172.16.1.2', '255.255.255.252'), 'ip route 0.0.0.0 0.0.0.0 172.16.1.1')) },
      { name: 'R2', kind: 'router', ports: 'isr4321', x: 500, y: 80, config: base('R2', R(intf('g0/0/0', '172.16.0.1', '255.255.255.252'), intf('g0/0/1', '172.16.1.1', '255.255.255.252'), 'ip route 10.10.0.0 255.255.255.248 172.16.0.2')) },
      { name: 'R1', kind: 'router', ports: 'isr4321', x: 180, y: 80, config: base('R1', R(intf('g0/0/0', '172.16.0.2', '255.255.255.252'), intf('g0/0/1', '10.10.0.1', '255.255.255.248'), 'ip route 0.0.0.0 0.0.0.0 172.16.0.1')) },
      { name: 'A1', kind: 'switch', x: 180, y: 260, config: base('A1', intf('vlan 1', '10.10.0.4', '255.255.255.248')) },
      { name: 'D1', kind: 'switch', ...C3650, x: 420, y: 400, config: base('D1', routed('g1/0/5', '10.10.0.2', '255.255.255.248')) },
      { name: 'D2', kind: 'switch', ...C3650, x: 720, y: 400, config: base('D2', routed('g1/0/5', '10.10.0.3', '255.255.255.248')) },
    ],
    links: [['R1', 'g0/0/0', 'R2', 'g0/0/0'], ['R2', 'g0/0/1', 'R3', 'g0/0/0'], ['R1', 'g0/0/1', 'A1', 'f0/1'], ['D1', 'g1/0/5', 'A1', 'f0/2'], ['D2', 'g1/0/5', 'A1', 'f0/3']],
    addressing: [A('R1', 'G0/0/0', '172.16.0.2', '/30'), A('R1', 'G0/0/1', '10.10.0.1', '/29'), A('R2', 'G0/0/0', '172.16.0.1', '/30'), A('R2', 'G0/0/1', '172.16.1.1', '/30'), A('R3', 'G0/0/0', '172.16.1.2', '/30'),
      A('D1', 'G1/0/5', '10.10.0.2', '/29'), A('D2', 'G1/0/5', '10.10.0.3', '/29'), A('A1', 'VLAN 1', '10.10.0.4', '/29')],
    tasks: `Static routes already give R1, R2 and R3 reachability. Nobody agrees on the time yet: \`show ntp status\` says "unsynchronized, stratum 16".

**Part 1: Point-to-point NTP**
1. **R3 is the time source:** \`ntp master 10\` (it trusts its own clock and serves it at stratum 10). Set \`clock timezone EST -5\`.
2. **R2:** \`ntp server 172.16.1.2\` and the same time zone. After synchronising, R2 is stratum 11.
3. **R1:** \`ntp server 172.16.0.1\` and the time zone. R1 becomes stratum 12.
4. Check \`show ntp associations\` (the * marks the peer you are synchronised to) and \`show ntp status\`.

**Part 2: Broadcast NTP on the 10.10.0.0/29 LAN**
1. **R1 G0/0/1:** \`ntp broadcast\` (R1 sends time to the whole segment).
2. **D1 and D2 G1/0/5**, and **A1 interface VLAN 1:** \`ntp broadcast client\`. Set the time zone on D1, D2 and A1 too.
3. All three should become synchronised at stratum 13, without each needing a server address.`,
    questions: [
      { q: 'What does the stratum number mean?', a: 'The distance (in hops) from an authoritative time source. Stratum 1 is attached to a reference clock; each NTP hop adds 1. 16 means unsynchronised.' },
      { q: 'Why does time matter so much on network devices?', a: 'Log and debug timestamps must line up across devices to troubleshoot; certificates, Kerberos and some authentication schemes also fail if clocks are off.' },
      { q: 'What does clock timezone change?', a: 'Only how time is displayed locally. NTP itself always carries UTC.' },
    ],
    checks: [
      { text: 'R3 is the NTP master at stratum 10', fn: h => h.dev('R3').ntpMaster === 10 && h.ntpStratum('R3') === 10, hint: 'R3(config)# ntp master 10' },
      { text: 'R2 is synchronised to R3 (stratum 11)', fn: h => h.ntpSynced('R2') && h.ntpStratum('R2') === 11, hint: 'R2(config)# ntp server 172.16.1.2' },
      { text: 'R1 is synchronised to R2 (stratum 12)', fn: h => h.ntpSynced('R1') && h.ntpStratum('R1') === 12, hint: 'R1(config)# ntp server 172.16.0.1' },
      { text: 'R1 broadcasts NTP on G0/0/1', fn: h => !!h.dev('R1').ifaces['GigabitEthernet0/0/1'].ntpBcast, hint: 'interface g0/0/1 → ntp broadcast' },
      { text: 'D1, D2 and A1 synchronise as broadcast clients', fn: h => ['D1', 'D2', 'A1'].every(s => h.ntpSynced(s) && h.ntpStratum(s) === 13), hint: 'ntp broadcast client on D1/D2 G1/0/5 and on A1 interface vlan 1' },
      { text: 'Every device shows EST time (clock timezone EST -5)', fn: h => ['R1', 'R2', 'R3', 'D1', 'D2', 'A1'].every(s => /^EST -5/.test(h.dev(s).tz || '')), hint: 'clock timezone EST -5' },
    ],
    solution: {
      R3: 'clock timezone EST -5\nntp master 10',
      R2: 'clock timezone EST -5\nntp server 172.16.1.2',
      R1: 'clock timezone EST -5\nntp server 172.16.0.1\ninterface g0/0/1\n ntp broadcast',
      D1: 'clock timezone EST -5\ninterface g1/0/5\n ntp broadcast client',
      D2: 'clock timezone EST -5\ninterface g1/0/5\n ntp broadcast client',
      A1: 'clock timezone EST -5\ninterface vlan 1\n ntp broadcast client',
    },
  },

  // ---------------- 15.1.3 HSRP ----------------
  {
    ...ENC, id: 'en-hsrp', title: 'Implement HSRP', source: 'ENCOR 15.1.3', blueprint: 'Infrastructure', topic: 'First-Hop Redundancy', kind: 'config', level: 2,
    summary: 'Give two VLANs a redundant default gateway with HSRPv2: load-share the active role, speed up timers, add MD5 authentication and object tracking.',
    devices: fhrp1121(),
    links: fhrpLinks,
    addressing: addr1121,
    tasks: `D1 and D2 are routing distribution switches with SVIs in VLANs 11 and 21. Both own **192.168.1.1** on Loopback0 (a stand-in for "the rest of the network"). The PCs point at gateways **10.11.0.254** and **10.21.0.254**, which do not exist yet, so their pings fail.

**Part 1: HSRPv2 with load sharing**
- **D1, VLAN 11:** \`standby version 2\`, \`standby 11 ip 10.11.0.254\`, \`standby 11 priority 150\`, \`standby 11 preempt\`.
- **D1, VLAN 21:** \`standby version 2\`, \`standby 21 ip 10.21.0.254\`, \`standby 21 preempt\` (default priority 100).
- **D2:** the mirror image: VLAN 11 default priority with preempt, VLAN 21 **priority 150** with preempt.
- Result: D1 is **Active** for group 11, D2 for group 21. Check \`show standby brief\` on both.

**Part 2: Faster failover.** Both switches, both groups: \`standby <group> timers msec 250 msec 750\` (hello 250 ms, hold 750 ms).

**Part 3: Authentication.** Both switches, both groups: \`standby <group> authentication md5 key-string Super53cret\`. While only one side has it, each ignores the other and both claim Active. Watch it heal when the second side is done.

**Part 4: Object tracking**
1. On both switches: \`track 4 interface loopback 0 line-protocol\`.
2. D1 group 11 and D2 group 21: \`standby <group> track 4 decrement 60\`.
3. Test: shut Loopback0 on D1. D1's priority drops to 90, so D2 (100, preempt) takes over group 11. \`no shutdown\` it and D1 takes the role back.

> The original lab also runs IPv6 groups (\`standby 116 ipv6 autoconfig\`). The simulator accepts them, but only the IPv4 groups are graded.`,
    questions: [
      { q: 'What is the virtual MAC of HSRPv2 group 11?', a: '0000.0c9f.f00b (0000.0c9f.fXXX with the group number in hex). HSRPv1 uses 0000.0c07.acXX.' },
      { q: 'Why is preempt needed on D1 for it to take back the active role?', a: 'Without preempt, HSRP never takes the role from a working active router, even if its own priority is higher.' },
      { q: 'Why use one active switch per VLAN?', a: 'It load-shares: each switch forwards half of the user traffic instead of one sitting idle as standby for everything.' },
    ],
    checks: [
      { text: 'HSRP version 2 on VLAN 11 and 21 (both switches)', fn: h => ['D1', 'D2'].every(s => h.dev(s).ifaces.Vlan11.hsrpVer === 2 && h.dev(s).ifaces.Vlan21.hsrpVer === 2), hint: 'interface vlan 11 → standby version 2' },
      { text: 'D1 is Active and D2 Standby for group 11', fn: h => h.fhrp('D1', 'vlan11', 'hsrp', 11) === 'active' && h.fhrp('D2', 'vlan11', 'hsrp', 11) === 'standby', hint: 'standby 11 ip 10.11.0.254 + standby 11 priority 150 + standby 11 preempt on D1' },
      { text: 'D2 is Active and D1 Standby for group 21', fn: h => h.fhrp('D2', 'vlan21', 'hsrp', 21) === 'active' && h.fhrp('D1', 'vlan21', 'hsrp', 21) === 'standby', hint: 'standby 21 priority 150 + preempt on D2' },
      { text: 'PC1 and PC2 reach 192.168.1.1 through the virtual gateways', fn: h => h.ping('PC1', '192.168.1.1') && h.ping('PC2', '192.168.1.1'), hint: '' },
      { text: 'Hello 250 ms / hold 750 ms on both groups, both switches', fn: h => ['D1', 'D2'].every(s => [[11, 11], [21, 21]].every(([v, g]) => { const t = vi(h, s, v, 'hsrp', g)?.timers; return t?.msec && t.h === 250 && t.d === 750; })), hint: 'standby 11 timers msec 250 msec 750' },
      { text: 'MD5 authentication (Super53cret) on both groups, both switches', fn: h => ['D1', 'D2'].every(s => [11, 21].every(g => vi(h, s, g, 'hsrp', g)?.auth === 'md5:Super53cret')), hint: 'standby 11 authentication md5 key-string Super53cret' },
      { text: 'Tracking: D2 takes group 11 when D1 loses Loopback0', fn: h => h.dev('D1').tracks[4]?.ifn === 'Loopback0' && h.dev('D2').tracks[4]?.ifn === 'Loopback0' && vi(h, 'D1', 11, 'hsrp', 11)?.tracks.some(t => t.obj === 4 && t.dec === 60) && vi(h, 'D2', 21, 'hsrp', 21)?.tracks.some(t => t.obj === 4 && t.dec === 60) && h.whileDown('D1', 'lo0', () => h.fhrp('D2', 'vlan11', 'hsrp', 11) === 'active'), hint: 'track 4 interface loopback 0 line-protocol, then standby 11 track 4 decrement 60' },
    ],
    solution: {
      D1: 'track 4 interface loopback 0 line-protocol\nexit\ninterface vlan 11\n standby version 2\n standby 11 ip 10.11.0.254\n standby 11 priority 150\n standby 11 preempt\n standby 11 timers msec 250 msec 750\n standby 11 authentication md5 key-string Super53cret\n standby 11 track 4 decrement 60\ninterface vlan 21\n standby version 2\n standby 21 ip 10.21.0.254\n standby 21 preempt\n standby 21 timers msec 250 msec 750\n standby 21 authentication md5 key-string Super53cret',
      D2: 'track 4 interface loopback 0 line-protocol\nexit\ninterface vlan 11\n standby version 2\n standby 11 ip 10.11.0.254\n standby 11 preempt\n standby 11 timers msec 250 msec 750\n standby 11 authentication md5 key-string Super53cret\ninterface vlan 21\n standby version 2\n standby 21 ip 10.21.0.254\n standby 21 priority 150\n standby 21 preempt\n standby 21 timers msec 250 msec 750\n standby 21 authentication md5 key-string Super53cret\n standby 21 track 4 decrement 60',
    },
  },

  // ---------------- 15.1.4 VRRP ----------------
  {
    ...ENC, id: 'en-vrrp', title: 'Implement VRRP', source: 'ENCOR 15.1.4', blueprint: 'Infrastructure', topic: 'First-Hop Redundancy', kind: 'config', level: 2,
    summary: 'The open-standard alternative to HSRP: VRRPv3 address families, master/backup per VLAN, default preemption and object tracking.',
    devices: fhrp1121(),
    links: fhrpLinks,
    addressing: addr1121,
    tasks: `Same network as the HSRP lab, starting clean. VRRP elects a **Master** (like HSRP's Active) and **Backups**. Unlike HSRP, **preemption is on by default**.

**Part 1: Enable VRRPv3.** On D1 and D2: \`fhrp version vrrp v3\`. VRRPv3 is configured per address family:
\`\`\`
interface vlan 11
 vrrp 11 address-family ipv4
  address 10.11.0.254
  priority 150
  exit-vrrp
\`\`\`

**Part 2: Groups**
- **D1:** group 11 on VLAN 11 (10.11.0.254, **priority 150**) and group 21 on VLAN 21 (10.21.0.254, default priority).
- **D2:** group 11 (default priority) and group 21 (**priority 150**).
- \`show vrrp brief\`: D1 is MASTER for 11, D2 is MASTER for 21. Notice D2 took group 21 over from D1 without any \`preempt\` command.

**Part 3: Tracking**
1. Both switches: \`track 8 interface loopback 0 line-protocol\`.
2. In D1's group 11 and D2's group 21 address-family mode: \`track 8 decrement 60\`.
3. Shut D1 Loopback0: D2 becomes master for group 11. Bring it back.

> IPv6 groups (\`vrrp 116 address-family ipv6\`, \`address fe80::11:1 primary\`) are accepted but not graded.`,
    questions: [
      { q: 'Name two differences between VRRP and HSRP.', a: 'VRRP is an IETF standard (HSRP is Cisco); VRRP preempts by default; VRRP can use a real interface address as the virtual IP (the owner gets priority 255); roles are Master/Backup vs Active/Standby.' },
      { q: 'What is the VRRP virtual MAC for group 11?', a: '0000.5e00.010b (0000.5e00.01XX with the group in hex).' },
      { q: 'What priority does the owner of the virtual IP get?', a: '255. It always becomes master while it is up.' },
    ],
    checks: [
      { text: 'VRRPv3 enabled on D1 and D2', fn: h => h.dev('D1').vrrpV3 && h.dev('D2').vrrpV3, hint: 'fhrp version vrrp v3' },
      { text: 'D1 is master and D2 backup for group 11', fn: h => h.fhrp('D1', 'vlan11', 'vrrp', 11) === 'active' && h.fhrp('D2', 'vlan11', 'vrrp', 11) === 'standby' && vi(h, 'D1', 11, 'vrrp', 11)?.pri === 150, hint: 'vrrp 11 address-family ipv4 → address 10.11.0.254 → priority 150' },
      { text: 'D2 is master and D1 backup for group 21', fn: h => h.fhrp('D2', 'vlan21', 'vrrp', 21) === 'active' && h.fhrp('D1', 'vlan21', 'vrrp', 21) === 'standby', hint: 'D2: vrrp 21 address-family ipv4 → address 10.21.0.254 → priority 150' },
      { text: 'PC1 and PC2 reach 192.168.1.1 through the virtual gateways', fn: h => h.ping('PC1', '192.168.1.1') && h.ping('PC2', '192.168.1.1'), hint: '' },
      { text: 'Tracking: D2 becomes master of group 11 when D1 loses Loopback0', fn: h => h.dev('D1').tracks[8]?.ifn === 'Loopback0' && vi(h, 'D1', 11, 'vrrp', 11)?.tracks.some(t => t.obj === 8 && t.dec === 60) && vi(h, 'D2', 21, 'vrrp', 21)?.tracks.some(t => t.obj === 8 && t.dec === 60) && h.whileDown('D1', 'lo0', () => h.fhrp('D2', 'vlan11', 'vrrp', 11) === 'active'), hint: 'track 8 interface loopback 0 line-protocol, then track 8 decrement 60 inside the group' },
    ],
    solution: {
      D1: 'fhrp version vrrp v3\ntrack 8 interface loopback 0 line-protocol\nexit\ninterface vlan 11\n vrrp 11 address-family ipv4\n address 10.11.0.254\n priority 150\n track 8 decrement 60\n exit-vrrp\ninterface vlan 21\n vrrp 21 address-family ipv4\n address 10.21.0.254\n exit-vrrp',
      D2: 'fhrp version vrrp v3\ntrack 8 interface loopback 0 line-protocol\nexit\ninterface vlan 11\n vrrp 11 address-family ipv4\n address 10.11.0.254\n exit-vrrp\ninterface vlan 21\n vrrp 21 address-family ipv4\n address 10.21.0.254\n priority 150\n track 8 decrement 60\n exit-vrrp',
    },
  },

  // ---------------- 15.1.5 GLBP ----------------
  {
    ...ENC, id: 'en-glbp', title: 'Implement GLBP', source: 'ENCOR 15.1.5', blueprint: 'Infrastructure', topic: 'First-Hop Redundancy', kind: 'config', level: 3,
    summary: 'One virtual gateway, two forwarders: GLBP elects an AVG that hands out different virtual MACs so both switches carry traffic, with weighting-based tracking.',
    devices: [
      { name: 'D1', kind: 'switch', ...C3650, x: 250, y: 100, config: fhrpDist('D1', 1, [[99, 'GLBP_VLAN']], [[99, '192.168.99']], '172.16.1.1') },
      { name: 'D2', kind: 'switch', ...C3650, x: 750, y: 100, config: fhrpDist('D2', 2, [[99, 'GLBP_VLAN']], [[99, '192.168.99']], '172.16.1.1') },
      { name: 'A1', kind: 'switch', x: 500, y: 300, config: fhrpAccess([[99, 'GLBP_VLAN']], [['f0/23', 99], ['f0/24', 99]], [99, '192.168.99.3'], '192.168.99.254') },
      { name: 'PC1', kind: 'pc', ip: '192.168.99.75', gw: '192.168.99.254', x: 330, y: 470 },
      { name: 'PC2', kind: 'pc', ip: '192.168.99.99', gw: '192.168.99.254', x: 670, y: 470 },
    ],
    links: fhrpLinks,
    addressing: [A('D1', 'VLAN 99', '192.168.99.1', '/24'), A('D1', 'Loopback0', '172.16.1.1', '/24'), A('D2', 'VLAN 99', '192.168.99.2', '/24'), A('D2', 'Loopback0', '172.16.1.1', '/24'), A('A1', 'VLAN 99', '192.168.99.3', '/24', '192.168.99.254'),
      A('PC1', 'A1 F0/23', '192.168.99.75', '/24', '192.168.99.254'), A('PC2', 'A1 F0/24', '192.168.99.99', '/24', '192.168.99.254')],
    tasks: `Both PCs are in VLAN 99 and use **192.168.99.254** as their gateway. With HSRP or VRRP only one switch would forward for them; GLBP uses both.

**Part 1: GLBP group 99**
- **D1 (interface vlan 99):** \`glbp 99 ip 192.168.99.254\`, \`glbp 99 priority 150\`, \`glbp 99 preempt\`. Highest priority wins the **AVG** (Active Virtual Gateway) role.
- **D2:** \`glbp 99 ip 192.168.99.254\` and \`glbp 99 preempt\`.
- \`show glbp brief\`: one line for the group (D1 Active = AVG, D2 Standby) and one line per **forwarder** (AVF 1 and 2, each Active on its own switch). The AVG answers ARP for .254 with forwarder 1's or forwarder 2's virtual MAC, so different hosts use different switches.

**Part 2: Authentication.** Both switches: \`glbp 99 authentication md5 key-string Super53cret\`.

**Part 3: Weighting and tracking (D1)**
1. \`track 7 interface loopback 0 line-protocol\`.
2. \`glbp 99 weighting 110 lower 85 upper 105\` and \`glbp 99 weighting track 7 decrement 30\`.
3. Shut Loopback0 on D1: its weight falls to 80, below the lower threshold, so D1 stops forwarding (D2's forwarder takes over D1's virtual MAC). It keeps the AVG role, because weighting affects forwarding, not the AVG election. Bring Lo0 back.`,
    questions: [
      { q: 'What do the AVG and the AVFs do?', a: 'The AVG answers ARP requests for the virtual IP and assigns virtual MACs. Each AVF (up to four) forwards traffic sent to its own virtual MAC.' },
      { q: 'What is the default GLBP load-balancing method?', a: 'Round-robin: each ARP reply hands out the next forwarder\'s MAC. Weighted and host-dependent are the alternatives.' },
      { q: 'Why does tracking use weighting instead of priority in GLBP?', a: 'Priority only chooses the AVG. Whether a switch should keep forwarding depends on its weight, so tracking lowers the weight below a threshold.' },
    ],
    checks: [
      { text: 'D1 is the AVG (Active) and D2 is Standby', fn: h => h.fhrp('D1', 'vlan99', 'glbp', 99) === 'active' && h.fhrp('D2', 'vlan99', 'glbp', 99) === 'standby', hint: 'glbp 99 ip 192.168.99.254 + glbp 99 priority 150 + glbp 99 preempt on D1' },
      { text: 'Both switches are active forwarders (AVFs)', fn: h => h.avf('D1', 'vlan99', 99) && h.avf('D2', 'vlan99', 99), hint: '' },
      { text: 'MD5 authentication on both', fn: h => vi(h, 'D1', 99, 'glbp', 99)?.auth === 'Super53cret' && vi(h, 'D2', 99, 'glbp', 99)?.auth === 'Super53cret', hint: 'glbp 99 authentication md5 key-string Super53cret' },
      { text: 'D1 weighting 110 (lower 85, upper 105) tracking object 7', fn: h => { const g = vi(h, 'D1', 99, 'glbp', 99); return g?.weight === 110 && g.lower === 85 && g.upper === 105 && g.wtracks.some(t => t.obj === 7 && t.dec === 30) && h.dev('D1').tracks[7]?.ifn === 'Loopback0'; }, hint: 'glbp 99 weighting 110 lower 85 upper 105 / glbp 99 weighting track 7 decrement 30' },
      { text: 'When D1 loses Loopback0 it stops forwarding but D2 keeps going', fn: h => h.whileDown('D1', 'lo0', () => !h.avf('D1', 'vlan99', 99) && h.avf('D2', 'vlan99', 99)), hint: '' },
      { text: 'Both PCs reach 172.16.1.1 through the GLBP gateway', fn: h => h.ping('PC1', '172.16.1.1') && h.ping('PC2', '172.16.1.1'), hint: '' },
    ],
    solution: {
      D1: 'track 7 interface loopback 0 line-protocol\nexit\ninterface vlan 99\n glbp 99 ip 192.168.99.254\n glbp 99 priority 150\n glbp 99 preempt\n glbp 99 authentication md5 key-string Super53cret\n glbp 99 weighting 110 lower 85 upper 105\n glbp 99 weighting track 7 decrement 30',
      D2: 'interface vlan 99\n glbp 99 ip 192.168.99.254\n glbp 99 preempt\n glbp 99 authentication md5 key-string Super53cret',
    },
  },

  // ---------------- 15.1.6 NAT ----------------
  {
    ...ENC, id: 'en-nat', title: 'Implement NAT', source: 'ENCOR 15.1.6', blueprint: 'Infrastructure', topic: 'NAT', kind: 'config', level: 2,
    summary: 'Static inside NAT for a server-like host, then a dynamic pool, then PAT (overload) on the outside interface.',
    devices: [
      { name: 'R2', kind: 'router', ports: 'isr4321', x: 500, y: 70, config: base('R2', R(intf('g0/0/0', '209.165.200.2', '255.255.255.0'), intf('g0/0/1', '209.165.224.2', '255.255.255.0'), intf('lo0', '209.165.240.1', '255.255.255.0'))) },
      { name: 'R1', kind: 'router', ports: 'isr4321', x: 220, y: 200, config: base('R1', R(intf('g0/0/0', '209.165.200.1', '255.255.255.0'), intf('g0/0/1', '10.0.0.1', '255.255.255.0'), 'ip route 0.0.0.0 0.0.0.0 209.165.200.2')) },
      { name: 'R3', kind: 'router', ports: 'isr4321', x: 780, y: 200, config: base('R3', R(intf('g0/0/0', '209.165.224.3', '255.255.255.0'), intf('g0/0/1', '10.1.0.1', '255.255.255.0'), 'ip route 0.0.0.0 0.0.0.0 209.165.224.2')) },
      { name: 'D1', kind: 'switch', ...C3650, x: 220, y: 340, config: base('D1', R(intf('vlan 1', '10.0.0.2', '255.255.255.0'), 'ip default-gateway 10.0.0.1')) },
      { name: 'D2', kind: 'switch', ...C3650, x: 780, y: 340, config: base('D2', R(intf('vlan 1', '10.1.0.2', '255.255.255.0'), 'ip default-gateway 10.1.0.1')) },
      { name: 'PC1', kind: 'pc', ip: '10.0.0.50', gw: '10.0.0.1', x: 220, y: 480 },
      { name: 'PC3', kind: 'pc', ip: '10.1.0.50', gw: '10.1.0.1', x: 680, y: 480 },
      { name: 'PC4', kind: 'pc', ip: '10.1.0.75', gw: '10.1.0.1', x: 880, y: 480 },
    ],
    links: [['R1', 'g0/0/0', 'R2', 'g0/0/0'], ['R2', 'g0/0/1', 'R3', 'g0/0/0'], ['R1', 'g0/0/1', 'D1', 'g1/0/1'], ['D1', 'g1/0/23', 'PC1', 'f0'], ['R3', 'g0/0/1', 'D2', 'g1/0/1'], ['D2', 'g1/0/23', 'PC3', 'f0'], ['D2', 'g1/0/24', 'PC4', 'f0']],
    addressing: [A('R1', 'G0/0/0 (outside)', '209.165.200.1', '/24'), A('R1', 'G0/0/1 (inside)', '10.0.0.1', '/24'), A('R2 (ISP)', 'G0/0/0 / G0/0/1', '209.165.200.2 / 209.165.224.2', '/24'), A('R2', 'Loopback0 ("Internet")', '209.165.240.1', '/24'),
      A('R3', 'G0/0/0 (outside)', '209.165.224.3', '/24'), A('R3', 'G0/0/1 (inside)', '10.1.0.1', '/24'), A('D1', 'VLAN 1', '10.0.0.2', '/24', '10.0.0.1'), A('D2', 'VLAN 1', '10.1.0.2', '/24', '10.1.0.1'),
      A('PC1', 'NIC', '10.0.0.50', '/24', '10.0.0.1'), A('PC3', 'NIC', '10.1.0.50', '/24', '10.1.0.1'), A('PC4', 'NIC', '10.1.0.75', '/24', '10.1.0.1')],
    tasks: `R2 is the ISP and only knows public addresses. Private 10.x traffic reaches it, but the replies have nowhere to go.

**Part 1: Static NAT on R1.** Publish D1 (10.0.0.2) as **209.165.200.99**:
\`\`\`
ip nat inside source static 10.0.0.2 209.165.200.99
interface g0/0/0
 ip nat outside
interface g0/0/1
 ip nat inside
\`\`\`
From D1, ping 209.165.240.1, then look at \`show ip nat translations\` on R1. R1 answers ARP for .99 on the outside, so R2 can reach D1 with no extra routes.

**Part 2: Dynamic pool NAT on R3**
1. \`access-list 33 permit 10.1.0.0 0.0.0.255\` (who may be translated).
2. \`ip nat pool POOLEDNAT 209.165.224.5 209.165.224.6 prefix-length 24\`.
3. \`ip nat inside source list 33 pool POOLEDNAT\`, plus inside/outside on G0/0/1/G0/0/0.
4. Ping 209.165.240.1 from PC3 and PC4: each borrows one pool address. A third host would get nothing.

**Part 3: PAT.** Replace the pool with overload on the interface address:
1. \`do clear ip nat translation *\`, then remove the pool rule and the pool (\`no ip nat inside source list 33 pool POOLEDNAT\`, \`no ip nat pool …\`).
2. \`ip nat inside source list 33 interface g0/0/0 overload\`.
3. PC3, PC4 and D2 can now all go out at once, sharing 209.165.224.3 with different port numbers (\`show ip nat translations\`).`,
    questions: [
      { q: 'Inside local vs inside global?', a: 'Inside local is the host\'s real (private) address; inside global is the public address it appears as on the outside.' },
      { q: 'Why does pool NAT without overload run out?', a: 'Each inside host needs its own public address from the pool for as long as its translation exists. Two addresses = two simultaneous hosts.' },
      { q: 'How can many hosts share one address with PAT?', a: 'The router also translates the source port, so each flow gets a unique address:port pair and replies can be matched back.' },
    ],
    checks: [
      { text: 'R1: static NAT 10.0.0.2 ↔ 209.165.200.99 with inside/outside set', fn: h => h.dev('R1').nat.rules.some(r => r.type === 'static' && !r.proto && r.local === 0x0a000002 && r.global === ((209 * 16777216) + (165 << 16) + (200 << 8) + 99)) && h.nat('R1', 'g0/0/0') === 'outside' && h.nat('R1', 'g0/0/1') === 'inside', hint: 'ip nat inside source static 10.0.0.2 209.165.200.99 + ip nat outside / inside' },
      { text: 'D1 reaches the Internet (209.165.240.1) through static NAT', fn: h => h.ping('D1', '209.165.240.1'), hint: '' },
      { text: 'Part 2 done: you used the POOLEDNAT pool on R3', fn: h => h.ran('R3', /^ip nat inside source list 33 pool POOLEDNAT/), hint: 'ip nat inside source list 33 pool POOLEDNAT' },
      { text: 'R3 now uses PAT on G0/0/0 for ACL 33 (pool rule removed)', fn: h => { const rules = h.dev('R3').nat.rules.filter(r => r.type === 'dynamic'); return rules.length === 1 && rules[0].acl === '33' && rules[0].iface === 'GigabitEthernet0/0/0' && rules[0].overload && h.aclIs('R3', '33', ['permit 10.1.0.0 0.0.0.255']) && h.nat('R3', 'g0/0/0') === 'outside' && h.nat('R3', 'g0/0/1') === 'inside'; }, hint: 'ip nat inside source list 33 interface g0/0/0 overload' },
      { text: 'PC3, PC4 and D2 all reach 209.165.240.1', fn: h => h.ping('PC3', '209.165.240.1') && h.ping('PC4', '209.165.240.1') && h.ping('D2', '209.165.240.1'), hint: '' },
    ],
    solution: {
      R1: 'ip nat inside source static 10.0.0.2 209.165.200.99\ninterface g0/0/0\n ip nat outside\ninterface g0/0/1\n ip nat inside',
      R3: 'access-list 33 permit 10.1.0.0 0.0.0.255\nip nat pool POOLEDNAT 209.165.224.5 209.165.224.6 prefix-length 24\nip nat inside source list 33 pool POOLEDNAT\ninterface g0/0/0\n ip nat outside\ninterface g0/0/1\n ip nat inside\nexit\ndo clear ip nat translation *\nno ip nat inside source list 33 pool POOLEDNAT\nno ip nat pool POOLEDNAT 209.165.224.5 209.165.224.6 prefix-length 24\nip nat inside source list 33 interface g0/0/0 overload',
    },
  },

  // ---------------- 26.1.2 ACLs ----------------
  {
    ...ENC, id: 'en-acl', title: 'Implement IPv4 ACLs', source: 'ENCOR 26.1.2', blueprint: 'Security', topic: 'ACLs', kind: 'config', level: 2,
    summary: 'Lock down management with a named standard ACL on the VTY lines, and filter traffic between two sites with a named extended ACL.',
    devices: [
      { name: 'R1', kind: 'router', ports: 'isr4321', x: 280, y: 80, config: base('R1', R(intf('s0/1/0', '192.168.13.1', '255.255.255.252'), intf('g0/0/1', '192.168.1.1', '255.255.255.0'), 'router ospf 1\n network 192.168.0.0 0.0.255.255 area 0')) },
      { name: 'R3', kind: 'router', ports: 'isr4321', x: 720, y: 80, config: base('R3', R(intf('s0/1/0', '192.168.13.2', '255.255.255.252'), intf('g0/0/1', '192.168.2.1', '255.255.255.0'), intf('lo0', '192.168.3.1', '255.255.255.0'), 'router ospf 1\n network 192.168.0.0 0.0.255.255 area 0', 'line vty 0 4\n password cisco123\n login')) },
      { name: 'D1', kind: 'switch', ...C3650, x: 280, y: 260, config: base('D1', R(intf('vlan 1', '192.168.1.2', '255.255.255.0'), 'ip default-gateway 192.168.1.1')) },
      { name: 'D2', kind: 'switch', ...C3650, x: 720, y: 260, config: base('D2', R(intf('vlan 1', '192.168.2.2', '255.255.255.0'), 'ip default-gateway 192.168.2.1', 'line vty 0 15\n password cisco123\n login')) },
      { name: 'A1', kind: 'switch', x: 900, y: 360, config: base('A1', R(intf('vlan 1', '192.168.2.3', '255.255.255.0'), 'ip default-gateway 192.168.2.1', 'ip domain name CCNP.EIGHT', 'username admin secret cisco123', 'crypto key generate rsa modulus 1024', 'ip ssh version 2', 'line vty 0 15\n login local\n transport input ssh')) },
      { name: 'PC1', kind: 'pc', ip: '192.168.1.10', gw: '192.168.1.1', x: 280, y: 440 },
      { name: 'PC2', kind: 'pc', ip: '192.168.2.10', gw: '192.168.2.1', x: 900, y: 500 },
    ],
    links: [['R1', 's0/1/0', 'R3', 's0/1/0'], ['R1', 'g0/0/1', 'D1', 'g1/0/1'], ['D1', 'g1/0/23', 'PC1', 'f0'], ['R3', 'g0/0/1', 'D2', 'g1/0/1'], ['D2', 'g1/0/5', 'A1', 'f0/1'], ['A1', 'f0/23', 'PC2', 'f0']],
    addressing: [A('R1', 'S0/1/0', '192.168.13.1', '255.255.255.252'), A('R1', 'G0/0/1', '192.168.1.1', '255.255.255.0'), A('R3', 'S0/1/0', '192.168.13.2', '255.255.255.252'), A('R3', 'G0/0/1', '192.168.2.1', '255.255.255.0'), A('R3', 'Loopback0', '192.168.3.1', '255.255.255.0'),
      A('D1', 'VLAN 1', '192.168.1.2', '255.255.255.0', '192.168.1.1'), A('D2', 'VLAN 1 (Telnet)', '192.168.2.2', '255.255.255.0', '192.168.2.1'), A('A1', 'VLAN 1 (SSH, admin/cisco123)', '192.168.2.3', '255.255.255.0', '192.168.2.1'),
      A('PC1', 'NIC', '192.168.1.10', '255.255.255.0', '192.168.1.1'), A('PC2', 'NIC', '192.168.2.10', '255.255.255.0', '192.168.2.1')],
    tasks: `OSPF already connects site 1 (192.168.1.0/24, behind R1) and site 2 (192.168.2.0/24, behind R3). Everything can reach everything, which is what we fix.

**Part 1: Protect R3's VTY lines (named standard ACL)**
\`\`\`
ip access-list standard MGMT-TRAFFIC
 permit host 192.168.2.10
 deny any log
line vty 0 4
 access-class MGMT-TRAFFIC in
\`\`\`
Only PC2 may now Telnet to R3. Test it: from PC2 \`telnet 192.168.2.1\` works, from D2 it is refused.

**Part 2: Filter site 1 → site 2 (named extended ACL on R1)**
Create **AREA1_TO_AREA2** with exactly these entries, in this order:
1. permit ICMP echo from PC1 (host 192.168.1.10) to the 192.168.2.0/24 network
2. permit Telnet from PC1 to D2 (host 192.168.2.2, \`eq telnet\`)
3. permit SSH from all of 192.168.1.0/24 to A1 (host 192.168.2.3, \`eq 22\`)
4. \`deny ip any any\`

Apply it **inbound on R1 G0/0/1**, as close to the source as possible (the rule of thumb for extended ACLs).

**Part 3: Verify.** PC1 can ping PC2, Telnet to D2 and SSH to A1 (\`ssh -l admin 192.168.2.3\`). D1 can no longer Telnet to D2, and PC1 cannot Telnet to A1. \`show access-lists\` shows the match counters.`,
    questions: [
      { q: 'Why place extended ACLs near the source and standard ACLs near the destination?', a: 'Extended ACLs can match exactly what to drop, so dropping early saves bandwidth. Standard ACLs only match the source, so placed near the source they would block that host from everything.' },
      { q: 'Why does PC1\'s ping still get replies back through R1?', a: 'The ACL is inbound on G0/0/1, so it only checks packets arriving from site 1. Replies from site 2 leave G0/0/1 outbound and are not filtered.' },
      { q: 'What does the "log" keyword on the deny entry do?', a: 'It generates a syslog message when packets match, so you can see who is being refused.' },
    ],
    checks: [
      { text: 'AREA1_TO_AREA2 has the four entries in order, inbound on R1 G0/0/1', fn: h => h.aclIs('R1', 'AREA1_TO_AREA2', ['permit icmp host 192.168.1.10 192.168.2.0 0.0.0.255 echo', 'permit tcp host 192.168.1.10 host 192.168.2.2 eq telnet', 'permit tcp 192.168.1.0 0.0.0.255 host 192.168.2.3 eq 22', 'deny ip any any']) && h.aclOn('R1', 'g0/0/1', 'in') === 'AREA1_TO_AREA2', hint: 'ip access-list extended AREA1_TO_AREA2 … then interface g0/0/1 → ip access-group AREA1_TO_AREA2 in' },
      { text: 'PC1 can ping PC2', fn: h => h.ping('PC1', '192.168.2.10'), hint: 'Entry 1 permits echo to the whole 192.168.2.0/24.' },
      { text: 'PC1 can Telnet to D2 and SSH to A1', fn: h => h.svc('PC1', 'telnet', '192.168.2.2') && h.svc('PC1', 'ssh', '192.168.2.3'), hint: '' },
      { text: 'Blocked: D1 → D2 Telnet, and PC1 → A1 Telnet', fn: h => !h.svc('D1', 'telnet', '192.168.2.2') && !h.svc('PC1', 'telnet', '192.168.2.3'), hint: 'The deny ip any any at the end catches everything not permitted.' },
      { text: 'R3 VTY: MGMT-TRAFFIC lets PC2 in and refuses D2', fn: h => h.vtyAcl('R3') === 'MGMT-TRAFFIC' && h.aclIs('R3', 'MGMT-TRAFFIC', ['permit host 192.168.2.10', 'deny any log']) && h.svc('PC2', 'telnet', '192.168.2.1') && !h.svc('D2', 'telnet', '192.168.2.1'), hint: 'line vty 0 4 → access-class MGMT-TRAFFIC in' },
      { text: 'You checked the counters with show access-lists on R1', fn: h => h.ran('R1', /^show (ip )?access-lists/), hint: 'R1# show access-lists' },
    ],
    solution: {
      R3: 'ip access-list standard MGMT-TRAFFIC\n permit host 192.168.2.10\n deny any log\nline vty 0 4\n access-class MGMT-TRAFFIC in',
      R1: 'ip access-list extended AREA1_TO_AREA2\n permit icmp host 192.168.1.10 192.168.2.0 0.0.0.255 echo\n permit tcp host 192.168.1.10 host 192.168.2.2 eq telnet\n permit tcp 192.168.1.0 0.0.0.255 host 192.168.2.3 eq 22\n deny ip any any\ninterface g0/0/1\n ip access-group AREA1_TO_AREA2 in\nend\nshow access-lists',
    },
  },

  // ---------------- 26.1.3 Passwords and terminal lines ----------------
  {
    ...ENC, id: 'en-passwords', title: 'Configure Protections for Passwords and Terminal Lines', source: 'ENCOR 26.1.3', blueprint: 'Security', topic: 'Device Access', kind: 'config', level: 2,
    summary: 'Harden device access: scrypt-hashed secrets, local users, SSH version 2 only, session timeouts and an ACL on the VTY lines.',
    devices: [
      { name: 'R1', kind: 'router', ports: 'isr4321', x: 220, y: 140, config: base('R1', intf('g0/0/1', '192.168.1.1', '255.255.255.0')) },
      { name: 'D1', kind: 'switch', ...C3650, x: 520, y: 140, config: base('D1', R(intf('vlan 1', '192.168.1.2', '255.255.255.0'), 'ip default-gateway 192.168.1.1')) },
      { name: 'A1', kind: 'switch', x: 800, y: 260, config: base('A1', R(intf('vlan 1', '192.168.1.3', '255.255.255.0'), 'ip default-gateway 192.168.1.1')) },
      { name: 'PC1', kind: 'pc', ip: '192.168.1.50', gw: '192.168.1.1', x: 800, y: 440 },
    ],
    links: [['R1', 'g0/0/1', 'D1', 'g1/0/1'], ['D1', 'g1/0/2', 'A1', 'f0/1'], ['A1', 'f0/23', 'PC1', 'f0']],
    addressing: [A('R1', 'G0/0/1', '192.168.1.1', '255.255.255.0'), A('D1', 'VLAN 1', '192.168.1.2', '255.255.255.0'), A('A1', 'VLAN 1', '192.168.1.3', '255.255.255.0'), A('PC1', 'NIC', '192.168.1.50', '255.255.255.0', '192.168.1.1')],
    tasks: `Everything happens on **R1**. Use the password **cisco12345** throughout (it meets the length rule below).

**Part 1: Passwords**
1. \`security passwords min-length 10\`: IOS now rejects shorter passwords.
2. \`enable algorithm-type scrypt secret cisco12345\`: a type 9 (scrypt) hash, much stronger than type 5 (MD5) or the reversible type 7.
3. \`username admin algorithm-type scrypt secret cisco12345\`.
4. \`service password-encryption\` (hides any remaining plain-text passwords as type 7, which is only obfuscation).
5. Console: \`line con 0\` → \`login local\` and \`exec-timeout 5 0\`.

**Part 2: SSH only**
1. \`ip domain name CCNP.EIGHT\`, \`crypto key generate rsa modulus 2048\`, \`ip ssh version 2\`, \`ip ssh time-out 30\`, \`ip ssh authentication-retries 2\`.
2. \`line vty 0 4\` → \`transport input ssh\` and \`login local\`.

**Part 3: Session limits and an access list**
1. On the VTY lines: \`exec-timeout 3 0\` (idle sessions close after 3 minutes), \`logout-warning 60\`, \`absolute-timeout 15\` (no session lasts longer than 15 minutes).
2. Only PC1 may manage R1:
\`\`\`
ip access-list standard VTY-CONTROL
 permit host 192.168.1.50
 deny any log
line vty 0 4
 access-class VTY-CONTROL in
\`\`\`

**Verify:** \`show running-config\` (look at the secret types), \`show ip ssh\`. From PC1: \`ssh -l admin 192.168.1.1\` works, \`telnet 192.168.1.1\` is refused. From D1 an SSH attempt is refused too.`,
    questions: [
      { q: 'Rank type 0, 5, 7, 8 and 9 passwords from weakest to strongest.', a: '0 (plain text) and 7 (reversible) are weakest, then 5 (MD5), then 8 (PBKDF2-SHA256) and 9 (scrypt).' },
      { q: 'Why does SSH need a hostname and domain name first?', a: 'The RSA key pair is named after hostname.domain-name, and the keys are what SSH uses to set up encryption.' },
      { q: 'exec-timeout vs absolute-timeout?', a: 'exec-timeout closes a session after a period of inactivity; absolute-timeout closes it after a fixed time no matter what.' },
    ],
    checks: [
      { text: 'Minimum length 10 and an scrypt (type 9) enable secret', fn: h => h.dev('R1').pwMinLen === 10 && h.dev('R1').enableAlg === 'scrypt' && !!h.dev('R1').enableSecret, hint: 'security passwords min-length 10 / enable algorithm-type scrypt secret cisco12345' },
      { text: 'User admin with an scrypt secret; console uses login local', fn: h => h.dev('R1').users.admin?.alg === 'scrypt' && h.dev('R1').lines.con.login === 'local', hint: 'username admin algorithm-type scrypt secret cisco12345 / line con 0 → login local' },
      { text: 'service password-encryption is on', fn: h => h.dev('R1').servicePwEnc, hint: 'service password-encryption' },
      { text: 'SSH version 2 with a 2048-bit key (domain CCNP.EIGHT)', fn: h => h.dev('R1').sshVer === 2 && h.dev('R1').rsa >= 2048 && h.dev('R1').domainName === 'CCNP.EIGHT', hint: 'ip domain name CCNP.EIGHT / crypto key generate rsa modulus 2048 / ip ssh version 2' },
      { text: 'VTY: SSH only, login local, exec-timeout 3, logout-warning 60, absolute-timeout 15', fn: h => { const v = h.dev('R1').lines.vty; return JSON.stringify(v.transport) === '["ssh"]' && v.login === 'local' && v.execTimeout === '3 0' && v.logoutWarning === 60 && v.absTimeout === 15; }, hint: 'line vty 0 4 → transport input ssh → login local → exec-timeout 3 0 → logout-warning 60 → absolute-timeout 15' },
      { text: 'Only PC1 gets in, and only with SSH', fn: h => h.vtyAcl('R1') === 'VTY-CONTROL' && h.svc('PC1', 'ssh', '192.168.1.1') && !h.svc('PC1', 'telnet', '192.168.1.1') && !h.svc('D1', 'ssh', '192.168.1.1'), hint: 'ip access-list standard VTY-CONTROL → permit host 192.168.1.50 → deny any log; access-class VTY-CONTROL in' },
    ],
    solution: {
      R1: 'security passwords min-length 10\nenable algorithm-type scrypt secret cisco12345\nusername admin algorithm-type scrypt secret cisco12345\nservice password-encryption\nline con 0\n login local\n exec-timeout 5 0\nexit\nip domain name CCNP.EIGHT\ncrypto key generate rsa modulus 2048\nip ssh version 2\nip ssh time-out 30\nip ssh authentication-retries 2\nip access-list standard VTY-CONTROL\n permit host 192.168.1.50\n deny any log\nline vty 0 4\n transport input ssh\n login local\n exec-timeout 3 0\n logout-warning 60\n absolute-timeout 15\n access-class VTY-CONTROL in',
    },
  },
];
