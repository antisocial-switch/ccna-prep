import { A, n2ip } from './kit.js';

const intf = (n, ip, mask, extra = '') => `interface ${n}\n ip address ${ip} ${mask}\n no shutdown${extra ? '\n' + extra : ''}`;
const host = (n, lines = '') => `hostname ${n}\nno ip domain-lookup\n${lines}`;

const TS_INTRO = `> Exam-style troubleshooting: the faults are **not** listed. Use \`show\` commands to find them, fix them with as few changes as possible, and don't redesign the network.`;

export const TS_LABS = [
  // ---------------- OSPF ----------------
  {
    id: 'ts-ospf', title: 'Troubleshoot: OSPF Adjacencies', domain: '3', topic: 'OSPF', kind: 'troubleshoot', level: 2,
    summary: 'Three routers, three OSPF faults. Not every network is reachable. Find out why the neighbours won\'t come up.',
    devices: [
      { name: 'R1', kind: 'router', ports: 'isr4321', x: 500, y: 70, config: host('R1', [intf('g0/0/0', '10.1.0.1', '255.255.255.0'), intf('s0/1/0', '10.0.12.1', '255.255.255.252', ' ip ospf hello-interval 5'), intf('s0/1/1', '10.0.13.1', '255.255.255.252')].join('\n') + '\nrouter ospf 1\n router-id 1.1.1.1\n passive-interface g0/0/0\n network 10.1.0.0 0.0.0.255 area 0\n network 10.0.12.0 0.0.0.3 area 0\n network 10.0.13.0 0.0.0.3 area 0') },
      { name: 'R2', kind: 'router', ports: 'isr4321', x: 230, y: 300, config: host('R2', [intf('g0/0/0', '10.2.0.1', '255.255.255.0'), intf('s0/1/0', '10.0.12.2', '255.255.255.252'), intf('s0/1/1', '10.0.23.1', '255.255.255.252')].join('\n') + '\nrouter ospf 1\n router-id 2.2.2.2\n passive-interface g0/0/0\n network 10.2.0.0 0.0.0.255 area 0\n network 10.0.12.0 0.0.0.3 area 0\n network 10.0.23.0 0.0.0.3 area 1') },
      { name: 'R3', kind: 'router', ports: 'isr4321', x: 770, y: 300, config: host('R3', [intf('g0/0/0', '10.3.0.1', '255.255.255.0'), intf('s0/1/0', '10.0.23.2', '255.255.255.252'), intf('s0/1/1', '10.0.13.2', '255.255.255.252')].join('\n') + '\nrouter ospf 1\n router-id 3.3.3.3\n passive-interface s0/1/1\n network 10.3.0.0 0.0.0.255 area 0\n network 10.0.23.0 0.0.0.3 area 0\n network 10.0.13.0 0.0.0.3 area 0') },
      { name: 'PC1', kind: 'pc', ip: '10.1.0.10', gw: '10.1.0.1', x: 800, y: 70 },
      { name: 'PC2', kind: 'pc', ip: '10.2.0.10', gw: '10.2.0.1', x: 90, y: 440 },
      { name: 'PC3', kind: 'pc', ip: '10.3.0.10', gw: '10.3.0.1', x: 910, y: 440 },
    ],
    links: [['R1', 's0/1/0', 'R2', 's0/1/0'], ['R1', 's0/1/1', 'R3', 's0/1/1'], ['R2', 's0/1/1', 'R3', 's0/1/0'], ['R1', 'g0/0/0', 'PC1', 'f0'], ['R2', 'g0/0/0', 'PC2', 'f0'], ['R3', 'g0/0/0', 'PC3', 'f0']],
    addressing: [A('R1', 'G0/0/0', '10.1.0.1', '/24'), A('R1', 'S0/1/0', '10.0.12.1', '/30'), A('R1', 'S0/1/1', '10.0.13.1', '/30'), A('R2', 'G0/0/0', '10.2.0.1', '/24'), A('R2', 'S0/1/0', '10.0.12.2', '/30'), A('R2', 'S0/1/1', '10.0.23.1', '/30'), A('R3', 'G0/0/0', '10.3.0.1', '/24'), A('R3', 'S0/1/0', '10.0.23.2', '/30'), A('R3', 'S0/1/1', '10.0.13.2', '/30')],
    tasks: `${TS_INTRO}

**Design:** single-area OSPF (area 0, process 1). All three serial links should have FULL adjacencies, and all three LANs must reach each other.

**Symptom:** none of the routers have all their neighbours, and \`show ip route ospf\` is missing networks.

Useful commands: \`show ip ospf neighbor\`, \`show ip ospf interface brief\`, \`show ip ospf interface s0/1/0\`, \`show ip protocols\`, \`show running-config | section ospf\`.`,
    questions: [{ q: 'List the OSPF neighbour parameters that must match.', a: 'Area ID, subnet and mask, hello and dead intervals, network type, authentication and stub flags. MTU must also match for the adjacency to reach FULL. Router IDs must be unique, and the interface must not be passive.' }],
    checks: [
      { text: 'R1–R2 adjacency FULL', fn: h => h.nbr('R1', 'R2'), hint: 'Compare the timers in show ip ospf interface s0/1/0 on R1 and R2.' },
      { text: 'R2–R3 adjacency FULL', fn: h => h.nbr('R2', 'R3'), hint: 'Compare the "Area" on each end of the 10.0.23.0/30 link.' },
      { text: 'R1–R3 adjacency FULL', fn: h => h.nbr('R1', 'R3'), hint: 'Check show ip protocols on R3 for Passive Interface(s).' },
      { text: 'All PCs can reach each other', fn: h => h.ping('PC1', '10.2.0.10') && h.ping('PC1', '10.3.0.10') && h.ping('PC2', '10.3.0.10'), hint: '' },
      { text: 'LAN interfaces are still passive', fn: h => h.passive('R1', 'g0/0/0') && h.passive('R2', 'g0/0/0'), hint: "Don't remove the correct passive-interface lines." },
    ],
    solution: { R1: 'interface s0/1/0\n no ip ospf hello-interval', R2: 'router ospf 1\n no network 10.0.23.0 0.0.0.3 area 1\n network 10.0.23.0 0.0.0.3 area 0', R3: 'router ospf 1\n no passive-interface s0/1/1' },
    solutionNote: 'Faults: (1) R1 S0/1/0 had a 5-second hello (dead 20), mismatching R2. (2) R2 put the 10.0.23.0/30 link in area 1 instead of area 0. (3) R3 made its transit link S0/1/1 passive.',
  },

  // ---------------- Inter-VLAN ----------------
  {
    id: 'ts-intervlan', title: 'Troubleshoot: Inter-VLAN Routing', domain: '2', topic: 'VLANs & Trunking', kind: 'troubleshoot', level: 2,
    summary: 'Router-on-a-stick is configured, but VLAN 10 and VLAN 20 hosts can\'t talk. There are three faults across the router, the switch and a PC.',
    devices: [
      { name: 'R1', kind: 'router', ports: 'isr4321', x: 500, y: 70, config: host('R1', 'interface g0/0/1\n no shutdown\ninterface g0/0/1.10\n encapsulation dot1Q 10\n ip address 192.168.10.1 255.255.255.0\ninterface g0/0/1.20\n encapsulation dot1Q 30\n ip address 192.168.20.1 255.255.255.0') },
      { name: 'S1', kind: 'switch', x: 500, y: 250, config: host('S1', 'vlan 10\n name Staff\nvlan 20\n name Students\ninterface g0/1\n switchport mode trunk\n switchport trunk allowed vlan 10\ninterface f0/5\n switchport mode access\n switchport access vlan 10\ninterface f0/15\n switchport mode access\n switchport access vlan 20') },
    ].concat([
      { name: 'PC1', kind: 'pc', ip: '192.168.10.10', gw: '192.168.10.1', x: 250, y: 420 },
      { name: 'PC2', kind: 'pc', ip: '192.168.20.10', gw: '192.168.20.254', x: 750, y: 420 },
    ]),
    links: [['R1', 'g0/0/1', 'S1', 'g0/1'], ['S1', 'f0/5', 'PC1', 'f0'], ['S1', 'f0/15', 'PC2', 'f0']],
    addressing: [A('R1', 'G0/0/1.10', '192.168.10.1', '/24'), A('R1', 'G0/0/1.20', '192.168.20.1', '/24'), A('PC1', 'S1 F0/5 · VLAN 10', '192.168.10.10', '/24', '192.168.10.1'), A('PC2', 'S1 F0/15 · VLAN 20', '192.168.20.10', '/24', '192.168.20.1')],
    tasks: `${TS_INTRO}

**Design:** VLAN 10 = 192.168.10.0/24, VLAN 20 = 192.168.20.0/24. R1 routes between them on subinterfaces of G0/0/1. S1 G0/1 is the trunk to R1. PCs use the router subinterface address as their gateway (see the addressing table).

**Symptom:** PC1 can ping its gateway, but PC2 can't ping anything off its own subnet, and PC1 can't reach PC2.

Useful commands: R1 \`show running-config\`, \`show ip interface brief\`, \`show interfaces g0/0/1.20\`. S1 \`show interfaces trunk\`, \`show vlan brief\`. PC2 \`ipconfig\`.`,
    checks: [
      { text: 'R1 G0/0/1.20 tags VLAN 20', fn: h => h.dev('R1').ifaces['GigabitEthernet0/0/1.20']?.dot1q === 20, hint: 'show running-config interface g0/0/1.20: check the dot1Q number.' },
      { text: 'S1 trunk carries VLANs 10 and 20', fn: h => { const a = h.dev('S1').ifaces['GigabitEthernet0/1'].sw.allowed; return !a || (a.includes(10) && a.includes(20)); }, hint: 'show interfaces trunk → "Vlans allowed on trunk". Use switchport trunk allowed vlan add 20.' },
      { text: 'PC2 uses the correct default gateway', fn: h => h.dev('PC2').gw === 0xC0A81401, hint: 'On PC2: ipconfig 192.168.20.10 255.255.255.0 192.168.20.1' },
      { text: 'PC1 ↔ PC2 connectivity', fn: h => h.ping('PC1', '192.168.20.10'), hint: '' },
    ],
    solution: { R1: 'interface g0/0/1.20\n encapsulation dot1Q 20', S1: 'interface g0/1\n switchport trunk allowed vlan add 20', PC2: 'ipconfig 192.168.20.10 255.255.255.0 192.168.20.1' },
    solutionNote: 'Faults: (1) subinterface .20 was tagged with VLAN 30. (2) the trunk only allowed VLAN 10. (3) PC2\'s gateway was 192.168.20.254 instead of .1.',
  },

  // ---------------- ACL ----------------
  {
    id: 'ts-acl', title: 'Troubleshoot: ACL Blocking Too Much', domain: '5', topic: 'ACLs', kind: 'troubleshoot', level: 2,
    summary: 'An ACL meant to stop one LAN from browsing a server has cut that LAN off completely. Fix it without removing the protection.',
    devices: [
      { name: 'R1', kind: 'router', ports: ['g0/0', 'g0/1', 'g0/2'], model: '2911', x: 500, y: 120, config: host('R1', [intf('g0/0', '192.168.10.1', '255.255.255.0'), intf('g0/1', '192.168.20.1', '255.255.255.0', ' ip access-group 110 out'), intf('g0/2', '10.0.0.1', '255.255.255.0')].join('\n') + '\naccess-list 110 deny tcp 192.168.20.0 0.0.255.255 host 10.0.0.10 eq www') },
      { name: 'Server', kind: 'server', ip: '10.0.0.10', gw: '10.0.0.1', x: 830, y: 120, services: ['http', 'ftp'] },
      { name: 'PC1', kind: 'pc', ip: '192.168.10.10', gw: '192.168.10.1', x: 260, y: 360 },
      { name: 'PC2', kind: 'pc', ip: '192.168.20.10', gw: '192.168.20.1', x: 740, y: 360 },
    ],
    links: [['R1', 'g0/2', 'Server', 'f0'], ['R1', 'g0/0', 'PC1', 'f0'], ['R1', 'g0/1', 'PC2', 'f0']],
    addressing: [A('R1', 'G0/0', '192.168.10.1', '/24'), A('R1', 'G0/1', '192.168.20.1', '/24'), A('R1', 'G0/2', '10.0.0.1', '/24'), A('Server', 'NIC', '10.0.0.10', '/24', '10.0.0.1'), A('PC1', 'NIC', '192.168.10.10', '/24', '192.168.10.1'), A('PC2', 'NIC', '192.168.20.10', '/24', '192.168.20.1')],
    tasks: `${TS_INTRO}

**Policy:** hosts on **192.168.20.0/24** must not reach the **Server's web service** (HTTP). Everything else, including PC2 pinging or using FTP on the Server and PC2 ↔ PC1, must work. Keep using extended ACL **110** and place it as efficiently as possible.

**Symptom:** PC2 can't reach *anything*.

Useful commands: \`show access-lists\`, \`show ip interface g0/1\`, \`show running-config\`.`,
    questions: [{ q: 'What were the three mistakes?', a: 'A wrong wildcard (0.0.255.255 matches 192.168.0.0/16, not just the /24), a missing "permit ip any any", and the ACL applied outbound on G0/1. Outbound means it filters traffic going *to* PC2, so the source never matches. Extended ACLs belong inbound, close to the source.' }],
    checks: [
      { text: 'ACL 110 still blocks PC2 from the web server', fn: h => !!h.acl('R1', '110') && !h.svc('PC2', 'http', '10.0.0.10'), hint: "Don't delete the ACL. Fix it." },
      { text: 'PC2 can ping and FTP to the Server', fn: h => h.ping('PC2', '10.0.0.10') && h.svc('PC2', 'ftp', '10.0.0.10'), hint: 'Every ACL ends with an implicit deny.' },
      { text: 'PC2 ↔ PC1 works and PC1 can browse the Server', fn: h => h.ping('PC2', '192.168.10.10') && h.svc('PC1', 'http', '10.0.0.10'), hint: '' },
      { text: 'ACL 110 is applied inbound on G0/1 (closest to the source)', fn: h => h.aclOn('R1', 'g0/1', 'in') === '110' && h.aclOn('R1', 'g0/1', 'out') !== '110', hint: 'interface g0/1 → no ip access-group 110 out → ip access-group 110 in' },
      { text: 'The deny statement uses the correct /24 wildcard', fn: h => h.aclLines('R1', '110').includes('deny tcp 192.168.20.0 0.0.0.255 host 10.0.0.10 eq www'), hint: 'A /24 is 0.0.0.255.' },
    ],
    solution: { R1: 'no access-list 110\naccess-list 110 deny tcp 192.168.20.0 0.0.0.255 host 10.0.0.10 eq www\naccess-list 110 permit ip any any\ninterface g0/1\n no ip access-group 110 out\n ip access-group 110 in' },
  },

  // ---------------- NAT ----------------
  {
    id: 'ts-nat', title: 'Troubleshoot: PAT to the Internet', domain: '4', topic: 'NAT', kind: 'troubleshoot', level: 2,
    summary: 'Users can\'t get to the internet through PAT. There are three faults on the edge router.',
    devices: [
      { name: 'R1', kind: 'router', ports: 'isr4321', x: 420, y: 200, config: host('R1', [intf('g0/0/0', '192.168.10.1', '255.255.255.0'), intf('s0/1/0', '209.165.200.226', '255.255.255.252', ' ip nat outside')].join('\n') + '\naccess-list 1 permit 192.168.1.0 0.0.0.255\nip nat inside source list 1 interface s0/1/0 overload') },
      { name: 'ISP', kind: 'router', ports: ['s0/1/0', 'g0/0/0'], x: 720, y: 200, config: 'hostname ISP\n' + intf('s0/1/0', '209.165.200.225', '255.255.255.252') + '\n' + intf('g0/0/0', '198.51.100.1', '255.255.255.0') },
      { name: 'Web', kind: 'server', ip: '198.51.100.80', gw: '198.51.100.1', x: 930, y: 200, services: ['http'] },
      { name: 'S1', kind: 'switch', x: 200, y: 200, config: host('S1') },
      { name: 'PC1', kind: 'pc', ip: '192.168.10.10', gw: '192.168.10.1', x: 80, y: 60 },
      { name: 'PC2', kind: 'pc', ip: '192.168.10.11', gw: '192.168.10.1', x: 80, y: 360 },
    ],
    links: [['R1', 's0/1/0', 'ISP', 's0/1/0'], ['ISP', 'g0/0/0', 'Web', 'f0'], ['R1', 'g0/0/0', 'S1', 'g0/1'], ['S1', 'f0/1', 'PC1', 'f0'], ['S1', 'f0/2', 'PC2', 'f0']],
    addressing: [A('R1', 'G0/0/0', '192.168.10.1', '/24'), A('R1', 'S0/1/0', '209.165.200.226', '/30'), A('ISP', 'S0/1/0', '209.165.200.225', '/30'), A('Web', 'NIC', '198.51.100.80', '/24', '198.51.100.1')],
    tasks: `${TS_INTRO}

**Design:** the inside LAN 192.168.10.0/24 is translated with PAT to R1's S0/1/0 address. The ISP only knows how to reach 209.165.200.224/30, never the private LAN. R1 should send all unknown traffic to the ISP.

**Symptom:** PC1 can ping its gateway, but \`http 198.51.100.80\` times out, and \`show ip nat translations\` on R1 is empty.

Useful commands: \`show ip nat statistics\`, \`show ip nat translations\`, \`show access-lists\`, \`show ip route\`, \`show running-config\`.`,
    checks: [
      { text: 'R1 has a default route to the ISP', fn: h => h.hasDefault('R1'), hint: 'show ip route → "Gateway of last resort is not set"' },
      { text: 'ACL 1 matches the inside LAN', fn: h => h.aclLines('R1', '1').includes('permit 192.168.10.0 0.0.0.255'), hint: 'The LAN is 192.168.10.0/24. Check show access-lists.' },
      { text: 'G0/0/0 is a NAT inside interface', fn: h => h.nat('R1', 'g0/0/0') === 'inside', hint: 'show ip nat statistics → "Inside Interfaces:"' },
      { text: 'PC1 and PC2 can browse the web server', fn: h => h.svc('PC1', 'http', '198.51.100.80') && h.svc('PC2', 'http', '198.51.100.80'), hint: '' },
    ],
    solution: { R1: 'ip route 0.0.0.0 0.0.0.0 209.165.200.225\nno access-list 1\naccess-list 1 permit 192.168.10.0 0.0.0.255\ninterface g0/0/0\n ip nat inside' },
    solutionNote: 'Faults: (1) no default route. (2) ACL 1 matched 192.168.1.0/24 instead of 192.168.10.0/24. (3) G0/0/0 was missing "ip nat inside".',
  },

  // ---------------- DHCP ----------------
  {
    id: 'ts-dhcp', title: 'Troubleshoot: DHCP Across a Router', domain: '4', topic: 'DHCP', kind: 'troubleshoot', level: 2,
    summary: 'Hosts on both LANs either get no address or get unusable settings. Find the DHCP and relay faults.',
    devices: [
      { name: 'R1', kind: 'router', ports: 'isr4321', x: 300, y: 120, config: host('R1', [intf('g0/0/0', '172.16.1.1', '255.255.255.0'), intf('s0/1/0', '10.1.1.1', '255.255.255.252')].join('\n') + '\nip dhcp excluded-address 172.16.1.1 172.16.1.20\nip dhcp excluded-address 172.16.2.1 172.16.2.20\nip dhcp pool LAN1\n network 172.16.1.0 255.255.255.0\n default-router 172.16.1.254\nip dhcp pool LAN2\n network 172.16.2.0 255.255.255.0\n default-router 172.16.2.1\nrouter ospf 1\n network 0.0.0.0 255.255.255.255 area 0') },
      { name: 'R2', kind: 'router', ports: 'isr4321', x: 700, y: 120, config: host('R2', [intf('g0/0/0', '172.16.2.1', '255.255.255.0'), intf('s0/1/0', '10.1.1.2', '255.255.255.252')].join('\n') + '\nrouter ospf 1\n network 0.0.0.0 255.255.255.255 area 0') },
      { name: 'PC1', kind: 'pc', x: 300, y: 380 },
      { name: 'PC2', kind: 'pc', x: 700, y: 380 },
    ],
    links: [['R1', 's0/1/0', 'R2', 's0/1/0'], ['R1', 'g0/0/0', 'PC1', 'f0'], ['R2', 'g0/0/0', 'PC2', 'f0']],
    addressing: [A('R1', 'G0/0/0', '172.16.1.1', '/24'), A('R1', 'S0/1/0', '10.1.1.1', '/30'), A('R2', 'G0/0/0', '172.16.2.1', '/24'), A('R2', 'S0/1/0', '10.1.1.2', '/30'), A('PC1, PC2', 'NIC', 'DHCP', '', 'DHCP')],
    tasks: `${TS_INTRO}

**Design:** R1 is the DHCP server for LAN1 (172.16.1.0/24) and LAN2 (172.16.2.0/24). R2 relays for LAN2. The first 20 addresses of each LAN are reserved. Gateways are the router interfaces (.1).

**Symptoms:** PC1 gets an address but can't ping anything outside its LAN. PC2 doesn't get an address at all.

Use \`ipconfig /renew\` and \`ipconfig /all\` on the PCs, and on R1 \`show ip dhcp pool\`, \`show ip dhcp binding\` and \`show running-config\`.`,
    checks: [
      { text: 'LAN1 pool hands out the correct gateway', fn: h => h.dev('R1').dhcp.pools.LAN1?.gw === 0xAC100101, hint: 'ip dhcp pool LAN1 → default-router 172.16.1.1' },
      { text: 'R2 relays DHCP to R1', fn: h => h.dev('R2').ifaces['GigabitEthernet0/0/0'].helpers.length > 0, hint: 'R2 G0/0/0 → ip helper-address 10.1.1.1' },
      { text: 'Both PCs have leases with the right gateway', fn: h => h.dev('PC1').gw === 0xAC100101 && h.dev('PC2').gw === 0xAC100201 && h.dev('PC2').ifaces.FastEthernet0.ip != null, hint: 'Renew on both PCs after fixing: ipconfig /renew' },
      { text: 'PC1 can ping PC2', fn: h => { const ip = h.dev('PC2').ifaces.FastEthernet0.ip; return ip != null && h.ping('PC1', n2ip(ip)); }, hint: '' },
    ],
    solution: { R1: 'ip dhcp pool LAN1\n default-router 172.16.1.1', R2: 'interface g0/0/0\n ip helper-address 10.1.1.1', PC1: 'ipconfig /renew', PC2: 'ipconfig /renew' },
    solutionNote: 'Faults: (1) the LAN1 pool gave out 172.16.1.254 as the default gateway. (2) R2 had no ip helper-address, so LAN2 broadcasts never reached R1.',
  },

  // ---------------- VLAN / trunk ----------------
  {
    id: 'ts-vlan', title: 'Troubleshoot: VLANs, Trunks and Management', domain: '2', topic: 'VLANs & Trunking', kind: 'troubleshoot', level: 3,
    summary: 'Two switches, a trunk and a management VLAN, with three faults in total. Same-VLAN hosts can\'t talk and S2 can\'t be managed.',
    devices: [
      { name: 'S1', kind: 'switch', x: 300, y: 120, config: host('S1', 'vlan 10\n name Sales\nvlan 99\n name Mgmt\ninterface g0/1\n switchport mode trunk\n switchport trunk native vlan 99\ninterface f0/11\n switchport mode access\n switchport access vlan 10\ninterface vlan 99\n ip address 10.99.0.11 255.255.255.0\n no shutdown') },
      { name: 'S2', kind: 'switch', x: 700, y: 120, config: host('S2', 'vlan 10\n name Sales\nvlan 20\n name Eng\nvlan 99\n name Mgmt\ninterface g0/1\n switchport mode trunk\ninterface f0/11\n switchport mode access\n switchport access vlan 20\ninterface vlan 99\n ip address 10.99.0.12 255.255.255.0\n shutdown') },
      { name: 'PC1', kind: 'pc', ip: '10.10.0.21', x: 300, y: 380 },
      { name: 'PC4', kind: 'pc', ip: '10.10.0.24', x: 700, y: 380 },
    ],
    links: [['S1', 'g0/1', 'S2', 'g0/1'], ['S1', 'f0/11', 'PC1', 'f0'], ['S2', 'f0/11', 'PC4', 'f0']],
    addressing: [A('S1', 'VLAN 99', '10.99.0.11', '/24'), A('S2', 'VLAN 99', '10.99.0.12', '/24'), A('PC1', 'S1 F0/11 · VLAN 10', '10.10.0.21', '/24'), A('PC4', 'S2 F0/11 · VLAN 10', '10.10.0.24', '/24')],
    tasks: `${TS_INTRO}

**Design:** PC1 and PC4 are both in **VLAN 10 (Sales)**. The S1–S2 trunk uses **native VLAN 99**, which is also the management VLAN. Each switch has a management IP on VLAN 99.

**Symptoms:** PC1 can't ping PC4. S1 can't ping S2's management address.

Useful commands: \`show vlan brief\`, \`show interfaces trunk\`, \`show interfaces g0/1 switchport\`, \`show ip interface brief\`.`,
    checks: [
      { text: 'Native VLAN 99 on both trunk ends', fn: h => h.dev('S1').ifaces['GigabitEthernet0/1'].sw.native === 99 && h.dev('S2').ifaces['GigabitEthernet0/1'].sw.native === 99, hint: 'Compare the "Native vlan" column in show interfaces trunk on both switches.' },
      { text: 'S2 F0/11 is in VLAN 10', fn: h => h.access('S2', 'f0/11') === 10, hint: 'show vlan brief on S2.' },
      { text: 'S2 management SVI is up', fn: h => h.up('S2', 'Vlan99'), hint: 'show ip interface brief: is Vlan99 administratively down?' },
      { text: 'PC1 ↔ PC4 and S1 ↔ S2 management work', fn: h => h.ping('PC1', '10.10.0.24') && h.ping('S1', '10.99.0.12'), hint: '' },
    ],
    solution: { S2: 'interface g0/1\n switchport trunk native vlan 99\ninterface f0/11\n switchport access vlan 10\ninterface vlan 99\n no shutdown' },
    solutionNote: 'Faults: (1) native VLAN mismatch: S2 used VLAN 1, so untagged management traffic leaked into the wrong VLAN. (2) S2 F0/11 was in VLAN 20. (3) S2\'s Vlan99 SVI was shut down.',
  },
];
