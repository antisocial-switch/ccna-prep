import { A } from './kit.js';

const base = (host, lines) => `hostname ${host}\nno ip domain-lookup\n${lines}`;
const intf = (n, ip, mask) => `interface ${n}\n ip address ${ip} ${mask}\n no shutdown`;

export const OSPF_LABS = [
  {
    id: 'ospf-p2p', title: 'Point-to-Point Single-Area OSPFv2 Configuration', source: 'NetAcad 2.2.13', domain: '3', topic: 'OSPF', kind: 'config', level: 1,
    summary: 'Turn on OSPF three ways (wildcard networks, quad-zero networks, interface commands), set router IDs and make LAN ports passive.',
    devices: [
      { name: 'R1', kind: 'router', ports: 'isr4321', x: 500, y: 70, config: base('R1', [intf('g0/0/0', '192.168.10.1', '255.255.255.0'), intf('s0/1/0', '10.1.1.1', '255.255.255.252'), intf('s0/1/1', '10.1.1.5', '255.255.255.252')].join('\n')) },
      { name: 'R2', kind: 'router', ports: 'isr4321', x: 230, y: 300, config: base('R2', [intf('g0/0/0', '192.168.20.1', '255.255.255.0'), intf('s0/1/0', '10.1.1.2', '255.255.255.252'), intf('s0/1/1', '10.1.1.9', '255.255.255.252')].join('\n')) },
      { name: 'R3', kind: 'router', ports: 'isr4321', x: 770, y: 300, config: base('R3', [intf('g0/0/0', '192.168.30.1', '255.255.255.0'), intf('s0/1/0', '10.1.1.10', '255.255.255.252'), intf('s0/1/1', '10.1.1.6', '255.255.255.252')].join('\n')) },
      { name: 'PC1', kind: 'pc', ip: '192.168.10.10', gw: '192.168.10.1', x: 800, y: 70 },
      { name: 'PC2', kind: 'pc', ip: '192.168.20.10', gw: '192.168.20.1', x: 90, y: 440 },
      { name: 'PC3', kind: 'pc', ip: '192.168.30.10', gw: '192.168.30.1', x: 910, y: 440 },
    ],
    links: [['R1', 's0/1/0', 'R2', 's0/1/0'], ['R1', 's0/1/1', 'R3', 's0/1/1'], ['R2', 's0/1/1', 'R3', 's0/1/0'], ['R1', 'g0/0/0', 'PC1', 'f0'], ['R2', 'g0/0/0', 'PC2', 'f0'], ['R3', 'g0/0/0', 'PC3', 'f0']],
    addressing: [A('R1', 'G0/0/0', '192.168.10.1', '/24'), A('R1', 'S0/1/0', '10.1.1.1', '/30'), A('R1', 'S0/1/1', '10.1.1.5', '/30'), A('R2', 'G0/0/0', '192.168.20.1', '/24'), A('R2', 'S0/1/0', '10.1.1.2', '/30'), A('R2', 'S0/1/1', '10.1.1.9', '/30'), A('R3', 'G0/0/0', '192.168.30.1', '/24'), A('R3', 'S0/1/0', '10.1.1.10', '/30'), A('R3', 'S0/1/1', '10.1.1.6', '/30'), A('PC1', 'NIC', '192.168.10.10', '/24', '192.168.10.1'), A('PC2', 'NIC', '192.168.20.10', '/24', '192.168.20.1'), A('PC3', 'NIC', '192.168.30.10', '/24', '192.168.30.1')],
    tasks: `IP addresses are already configured. Use **OSPF process ID 10** and **area 0** everywhere.

**Part 1: Router IDs.** Start OSPF on all three routers and set the router IDs: R1 = **1.1.1.1**, R2 = **2.2.2.2**, R3 = **3.3.3.3**.

**Part 2: Turn on OSPF for every network, three different ways:**
1. **R1:** \`network\` statements that use the *network address* and a *wildcard mask* (/24 → 0.0.0.255, /30 → 0.0.0.3).
2. **R2:** \`network\` statements that use the *interface IP address* and the quad-zero wildcard **0.0.0.0**.
3. **R3:** no network statements. Use \`ip ospf 10 area 0\` on each interface instead.

**Part 3: Passive interfaces.** Make the LAN interface (G0/0/0) passive on every router.

**Part 4: Verify** with \`show ip protocols\`, \`show ip ospf neighbor\`, \`show ip route ospf\`, and ping between PCs.`,
    questions: [
      { q: 'How many network statements does R1 need to route all of its attached networks?', a: '3: one for the LAN and one for each serial link.' },
      { q: 'What is the wildcard mask for a /30?', a: '0.0.0.3 (255.255.255.255 − 255.255.255.252).' },
      { q: 'Which interfaces should be passive, and why?', a: 'G0/0/0 on each router. They face PCs only, so sending OSPF Hellos there wastes bandwidth and is a security risk.' },
    ],
    checks: [
      { text: 'Router IDs are 1.1.1.1, 2.2.2.2 and 3.3.3.3', fn: h => h.rid('R1') === '1.1.1.1' && h.rid('R2') === '2.2.2.2' && h.rid('R3') === '3.3.3.3', hint: 'router ospf 10 → router-id 1.1.1.1. If OSPF was already running, the new ID only takes effect after clear ip ospf process.' },
      { text: 'R1 uses network/wildcard statements for all 3 networks', fn: h => h.cfg('R1', /network 192\.168\.10\.0 0\.0\.0\.255 area 0/) && h.cfg('R1', /network 10\.1\.1\.0 0\.0\.0\.3 area 0/) && h.cfg('R1', /network 10\.1\.1\.4 0\.0\.0\.3 area 0/), hint: 'network 10.1.1.0 0.0.0.3 area 0 (and 10.1.1.4, 192.168.10.0 0.0.0.255)' },
      { text: 'R2 uses interface IP + 0.0.0.0 statements', fn: h => h.cfg('R2', /network 192\.168\.20\.1 0\.0\.0\.0 area 0/) && h.cfg('R2', /network 10\.1\.1\.2 0\.0\.0\.0 area 0/) && h.cfg('R2', /network 10\.1\.1\.9 0\.0\.0\.0 area 0/), hint: 'network 10.1.1.2 0.0.0.0 area 0' },
      { text: 'R3 enables OSPF on its interfaces with ip ospf 10 area 0', fn: h => !h.dev('R3').ospf?.networks.length && ['GigabitEthernet0/0/0', 'Serial0/1/0', 'Serial0/1/1'].every(n => h.dev('R3').ifaces[n].ospf.pid === 10 && h.dev('R3').ifaces[n].ospf.area === '0'), hint: 'interface s0/1/0 → ip ospf 10 area 0 (repeat for s0/1/1 and g0/0/0)' },
      { text: 'All three OSPF adjacencies are FULL', fn: h => h.nbr('R1', 'R2') && h.nbr('R1', 'R3') && h.nbr('R2', 'R3'), hint: 'Check show ip ospf neighbor on each router.' },
      { text: 'G0/0/0 is passive on R1, R2 and R3', fn: h => ['R1', 'R2', 'R3'].every(r => h.passive(r, 'g0/0/0')), hint: 'router ospf 10 → passive-interface g0/0/0' },
      { text: 'PC1 can ping PC2 and PC3', fn: h => h.ping('PC1', '192.168.20.10') && h.ping('PC1', '192.168.30.10'), hint: 'Every LAN must be advertised so that every router learns it.' },
    ],
    solution: {
      R1: 'router ospf 10\n router-id 1.1.1.1\n network 192.168.10.0 0.0.0.255 area 0\n network 10.1.1.0 0.0.0.3 area 0\n network 10.1.1.4 0.0.0.3 area 0\n passive-interface g0/0/0',
      R2: 'router ospf 10\n router-id 2.2.2.2\n network 192.168.20.1 0.0.0.0 area 0\n network 10.1.1.2 0.0.0.0 area 0\n network 10.1.1.9 0.0.0.0 area 0\n passive-interface g0/0/0',
      R3: 'router ospf 10\n router-id 3.3.3.3\n passive-interface g0/0/0\ninterface g0/0/0\n ip ospf 10 area 0\ninterface s0/1/0\n ip ospf 10 area 0\ninterface s0/1/1\n ip ospf 10 area 0',
    },
  },

  {
    id: 'ospf-drbdr', title: 'Determine the DR and BDR', source: 'NetAcad 2.3.11', domain: '3', topic: 'OSPF', kind: 'config', level: 2,
    summary: 'Watch DR/BDR roles change when routers fail, then control the election with OSPF priority.',
    devices: [
      { name: 'RA', kind: 'router', ports: 'r1941', x: 200, y: 90, config: base('RA', `${intf('g0/0', '192.168.1.1', '255.255.255.0')}\ninterface lo0\n ip address 192.168.31.11 255.255.255.255\nrouter ospf 1\n network 192.168.1.0 0.0.0.255 area 0\n network 192.168.31.0 0.0.0.255 area 0`) },
      { name: 'RB', kind: 'router', ports: 'r1941', x: 500, y: 60, config: base('RB', `${intf('g0/0', '192.168.1.2', '255.255.255.0')}\ninterface lo0\n ip address 192.168.31.22 255.255.255.255\nrouter ospf 1\n network 192.168.1.0 0.0.0.255 area 0\n network 192.168.31.0 0.0.0.255 area 0`) },
      { name: 'RC', kind: 'router', ports: 'r1941', x: 800, y: 90, config: base('RC', `${intf('g0/0', '192.168.1.3', '255.255.255.0')}\n ip ospf priority 2\ninterface lo0\n ip address 192.168.31.33 255.255.255.255\nrouter ospf 1\n network 192.168.1.0 0.0.0.255 area 0\n network 192.168.31.0 0.0.0.255 area 0`) },
      { name: 'S1', kind: 'switch', x: 500, y: 330, config: 'hostname S1' },
    ],
    links: [['RA', 'g0/0', 'S1', 'f0/1'], ['RB', 'g0/0', 'S1', 'f0/2'], ['RC', 'g0/0', 'S1', 'f0/3']],
    addressing: [A('RA', 'G0/0', '192.168.1.1', '255.255.255.0'), A('RA', 'Lo0', '192.168.31.11', '255.255.255.255'), A('RB', 'G0/0', '192.168.1.2', '255.255.255.0'), A('RB', 'Lo0', '192.168.31.22', '255.255.255.255'), A('RC', 'G0/0', '192.168.1.3', '255.255.255.0'), A('RC', 'Lo0', '192.168.31.33', '255.255.255.255')],
    tasks: `All three routers share one Ethernet segment (multi-access), so OSPF elects a **DR** and a **BDR**.

**Part 1: Watch the roles change**
1. Run \`show ip ospf neighbor\` on each router. Which router is the DR, and which is the BDR?
2. On **RC**, \`shutdown\` G0/0, then check the roles on RA and RB.
3. Bring RC's G0/0 back up with \`no shutdown\`. Do the roles change back?
4. Now shut and restore **RB**'s G0/0, and check again with \`show ip ospf interface\` on RC.

**Part 2: Control the election**
1. Set the G0/0 OSPF priority: RA = **200**, RB = **100**, RC = **1**.
2. Force a new election: run \`clear ip ospf process\` on each router (start with RA).
3. Verify that **RA is the DR** and **RB is the BDR**.`,
    questions: [
      { q: 'At the start, which router is DR and why?', a: 'RC. Its priority is 2 and the others are 1, so the highest priority wins.' },
      { q: 'After RC goes down and comes back, does it become DR again?', a: 'No. DR/BDR elections are not preemptive. The BDR (RB) took over as DR, a new BDR (RA) was elected, and RC returns as DROTHER.' },
      { q: 'What breaks a tie when priorities are equal?', a: 'The highest router ID wins.' },
      { q: 'What does priority 0 mean?', a: 'The router can never become DR or BDR.' },
    ],
    checks: [
      { text: 'G0/0 priorities: RA 200, RB 100, RC 1', fn: h => h.dev('RA').ifaces['GigabitEthernet0/0'].ospf.priority === 200 && h.dev('RB').ifaces['GigabitEthernet0/0'].ospf.priority === 100 && h.dev('RC').ifaces['GigabitEthernet0/0'].ospf.priority === 1, hint: 'interface g0/0 → ip ospf priority 200 (on RC use 1 or no ip ospf priority)' },
      { text: 'RA is the DR', fn: h => h.role('RA', 'g0/0') === 'DR', hint: 'Elections are not preemptive. Run clear ip ospf process (answer yes) on all routers.' },
      { text: 'RB is the BDR', fn: h => h.role('RB', 'g0/0') === 'BDR', hint: 'Run clear ip ospf process on each router.' },
      { text: 'All adjacencies are back up', fn: h => h.nbrCount('RA') === 2 && h.nbrCount('RB') === 2, hint: 'Make sure every G0/0 interface is no shutdown.' },
    ],
    solution: {
      RA: 'interface g0/0\n ip ospf priority 200\nend\nclear ip ospf process   (answer: yes)',
      RB: 'interface g0/0\n ip ospf priority 100\nend\nclear ip ospf process   (answer: yes)',
      RC: 'interface g0/0\n ip ospf priority 1\nend\nclear ip ospf process   (answer: yes)',
    },
  },

  // ---------------- 2.4.11 ----------------
  (() => {
    const lab = triangleLab('ospf-modify', true);
    return Object.assign(lab, {
      title: 'Modify Single-Area OSPFv2', source: 'NetAcad 2.4.11', level: 2,
      summary: 'Change hello/dead timers (and see what a mismatch breaks), then use bandwidth to steer OSPF path selection.',
      tasks: `OSPF is already running and every device can reach the web server.

**Step 1.** From PC1, \`ping 64.100.1.2\` and \`tracert 64.100.1.2\`. Note that the path goes through **R2**.

**Step 2: Timers.** On **R1** S0/0/0, set \`ip ospf hello-interval 15\` and \`ip ospf dead-interval 60\`. Watch the adjacency with R2 go down. Then find R2's interface toward R1 and set the same timers there, so the adjacency comes back.

**Step 3: Bandwidth.** On **R1** S0/0/0, set \`bandwidth 64\`. Run \`show ip ospf interface s0/0/0\` to see the new cost, then repeat \`tracert\` from PC1. The path now goes through **R3**.

**Part 2.** Verify that all PCs can ping the web server and each other.`,
      questions: [
        { q: 'Why did the R1–R2 adjacency fail after changing the timers on only one side?', a: 'Hello and dead intervals must match exactly between neighbours, or they reject each other\'s Hellos.' },
        { q: 'What is the OSPF cost of a serial link at the default 1544 kbps, and after bandwidth 64?', a: '100 Mbps / 1.544 Mbps = 64. After bandwidth 64 it is 100,000 / 64 ≈ 1562.' },
        { q: 'Does the bandwidth command change the real link speed?', a: 'No. It only changes metrics such as the OSPF cost (and QoS calculations).' },
      ],
      checks: [
        { text: 'R1 S0/0/0 timers: hello 15, dead 60', fn: h => h.dev('R1').ifaces['Serial0/0/0'].ospf.hello === 15 && h.net.dead(h.dev('R1'), 'Serial0/0/0') === 60, hint: 'interface s0/0/0 → ip ospf hello-interval 15 / ip ospf dead-interval 60' },
        { text: 'R2 S0/0/0 timers match R1', fn: h => h.dev('R2').ifaces['Serial0/0/0'].ospf.hello === 15 && h.net.dead(h.dev('R2'), 'Serial0/0/0') === 60, hint: 'R2 connects to R1 on S0/0/0 (172.16.3.2). Use show cdp neighbors to check.' },
        { text: 'R1–R2 adjacency is FULL again', fn: h => h.nbr('R1', 'R2'), hint: 'Both ends need identical hello/dead values.' },
        { text: 'R1 S0/0/0 bandwidth is 64 kbps', fn: h => h.dev('R1').ifaces['Serial0/0/0'].bw === 64, hint: 'interface s0/0/0 → bandwidth 64' },
        { text: 'PC1 traffic to the web server now goes via R3', fn: h => { const r = h.net.lookup('R1', 0x40640102 /* 64.100.1.2 */); return !!r && r.hops[0].ifn === 'Serial0/0/1'; }, hint: 'Compare show ip route on R1 before and after the bandwidth change.' },
        { text: 'All PCs can ping the web server', fn: h => ['PC1', 'PC2', 'PC3'].every(p => h.ping(p, '64.100.1.2')), hint: '' },
      ],
      solution: { R1: 'interface s0/0/0\n ip ospf hello-interval 15\n ip ospf dead-interval 60\n bandwidth 64', R2: 'interface s0/0/0\n ip ospf hello-interval 15\n ip ospf dead-interval 60' },
    });
  })(),

  // ---------------- 2.5.3 ----------------
  (() => {
    const lab = triangleLab('ospf-default', false);
    return Object.assign(lab, {
      title: 'Propagate a Default Route in OSPFv2', source: 'NetAcad 2.5.3', level: 1,
      summary: 'Add a default route on the edge router and advertise it into OSPF with default-information originate.',
      tasks: `**Step 1.** From PC1, PC2 and PC3, ping the web server at **64.100.1.2**. What happens? Look at \`show ip route\` on R1, R2 and R3.

**Step 2.** On **R2**, configure a default route that uses the exit interface: \`ip route 0.0.0.0 0.0.0.0 s0/1/0\`

**Step 3.** On **R2**, under \`router ospf 1\`, enter \`default-information originate\`.

**Step 4.** Check \`show ip route\` on R1 and R3. You should see **O\\*E2 0.0.0.0/0** and a gateway of last resort.

**Part 2.** Verify that all PCs can ping the web server.`,
      questions: [
        { q: 'Before the fix, what did the PCs get when pinging 64.100.1.2, and from which device?', a: '"Destination host unreachable", sent by their own gateway router, because it has no route to 64.100.1.0 and no default route.' },
        { q: 'What statement in the routing table shows that pings will fail?', a: '"Gateway of last resort is not set".' },
        { q: 'What does O*E2 mean?', a: 'An OSPF external type 2 route (*) that is a candidate default. E2 keeps the same metric (1 by default) across the whole OSPF domain.' },
      ],
      checks: [
        { text: 'R2 has a static default route out S0/1/0', fn: h => h.dev('R2').routes.some(r => r.net === 0 && r.len === 0 && r.exitIf === 'Serial0/1/0'), hint: 'ip route 0.0.0.0 0.0.0.0 Serial0/1/0' },
        { text: 'R2 advertises the default route into OSPF', fn: h => h.dev('R2').ospf?.defaultOrig, hint: 'router ospf 1 → default-information originate' },
        { text: 'R1 and R3 learn O*E2 0.0.0.0/0', fn: h => h.route('R1', '0.0.0.0/0', 'O*E2') && h.route('R3', '0.0.0.0/0', 'O*E2'), hint: 'show ip route on R1. It should say "Gateway of last resort is 172.16.3.2".' },
        { text: 'All PCs can ping the web server', fn: h => ['PC1', 'PC2', 'PC3'].every(p => h.ping(p, '64.100.1.2')), hint: '' },
      ],
      solution: { R2: 'ip route 0.0.0.0 0.0.0.0 s0/1/0\nrouter ospf 1\n default-information originate' },
    });
  })(),

  // ---------------- 2.6.6 ----------------
  {
    id: 'ospf-verify', title: 'Verify Single-Area OSPFv2', source: 'NetAcad 2.6.6', domain: '3', topic: 'OSPF', kind: 'config', level: 2,
    summary: 'Log in and verify an existing OSPF network with show commands, then connect a new branch router and check it joins as BDR.',
    devices: [
      { name: 'R1', kind: 'router', ports: ['g0/0', 'g0/1', 's0/0/0', 's0/0/1'], x: 300, y: 70, config: base('R1', [intf('g0/0', '172.16.1.1', '255.255.255.0'), intf('g0/1', '64.100.54.6', '255.255.255.252'), intf('s0/0/0', '172.16.3.1', '255.255.255.252'), intf('s0/0/1', '192.168.10.5', '255.255.255.252')].join('\n') + '\nusername BranchAdmin secret Branch1234\nip route 0.0.0.0 0.0.0.0 64.100.54.5\nrouter ospf 1\n passive-interface g0/0\n network 172.16.1.0 0.0.0.255 area 0\n network 172.16.3.0 0.0.0.3 area 0\n network 192.168.10.4 0.0.0.3 area 0\n default-information originate\nline con 0\n login local') },
      { name: 'R2', kind: 'router', ports: ['g0/0', 's0/0/0', 's0/0/1'], x: 700, y: 70, config: base('R2', [intf('g0/0', '172.16.2.1', '255.255.255.0'), intf('s0/0/0', '172.16.3.2', '255.255.255.252'), intf('s0/0/1', '192.168.10.9', '255.255.255.252')].join('\n') + '\nusername BranchAdmin secret Branch1234\nrouter ospf 1\n passive-interface g0/0\n network 172.16.2.0 0.0.0.255 area 0\n network 172.16.3.0 0.0.0.3 area 0\n network 192.168.10.8 0.0.0.3 area 0\nline con 0\n login local') },
      { name: 'R3', kind: 'router', ports: ['g0/0', 'g0/1', 's0/0/0', 's0/0/1'], x: 500, y: 260, config: base('R3', [intf('g0/0', '192.168.1.1', '255.255.255.0'), intf('s0/0/0', '192.168.10.6', '255.255.255.252'), intf('s0/0/1', '192.168.10.10', '255.255.255.252')].join('\n') + '\nrouter ospf 1\n network 192.168.1.0 0.0.0.255 area 0\n network 192.168.10.4 0.0.0.3 area 0\n network 192.168.10.8 0.0.0.3 area 0') },
      { name: 'R4', kind: 'router', ports: 'isr4321', x: 820, y: 330, config: base('R4', `interface g0/0/0\n ip address 192.168.1.2 255.255.255.0\n shutdown\n${intf('g0/0/1', '192.168.12.1', '255.255.255.0')}\nip dhcp excluded-address 192.168.12.1 192.168.12.9\nip dhcp pool BRANCH\n network 192.168.12.0 255.255.255.0\n default-router 192.168.12.1\nrouter ospf 1\n passive-interface g0/0/1\n network 192.168.1.0 0.0.0.255 area 0\n network 192.168.12.0 0.0.0.255 area 0`) },
      { name: 'ISP', kind: 'router', ports: ['g0/0', 'g0/1'], x: 120, y: 200, config: 'hostname ISP\n' + intf('g0/0', '64.100.54.5', '255.255.255.252') + '\nip route 172.16.0.0 255.255.0.0 64.100.54.6\nip route 192.168.0.0 255.255.0.0 64.100.54.6' },
      { name: 'S3', kind: 'switch', x: 500, y: 400, config: 'hostname S3' },
      { name: 'PC1', kind: 'pc', ip: '172.16.1.2', gw: '172.16.1.1', x: 300, y: 330 },
      { name: 'PC2', kind: 'pc', ip: '172.16.2.2', gw: '172.16.2.1', x: 900, y: 150 },
      { name: 'PC3', kind: 'pc', ip: '192.168.1.10', gw: '192.168.1.1', x: 330, y: 470 },
      { name: 'Laptop', kind: 'pc', x: 920, y: 470 },
    ],
    links: [['R1', 's0/0/0', 'R2', 's0/0/0'], ['R1', 's0/0/1', 'R3', 's0/0/0'], ['R2', 's0/0/1', 'R3', 's0/0/1'], ['R1', 'g0/1', 'ISP', 'g0/0'], ['R1', 'g0/0', 'PC1', 'f0'], ['R2', 'g0/0', 'PC2', 'f0'], ['R3', 'g0/0', 'S3', 'g0/1'], ['S3', 'f0/1', 'PC3', 'f0'], ['R4', 'g0/0/0', 'S3', 'g0/2'], ['R4', 'g0/0/1', 'Laptop', 'f0']],
    addressing: [A('R1', 'G0/0', '172.16.1.1', '/24'), A('R1', 'G0/1', '64.100.54.6', '/30'), A('R1', 'S0/0/0', '172.16.3.1', '/30'), A('R1', 'S0/0/1', '192.168.10.5', '/30'), A('R2', 'G0/0', '172.16.2.1', '/24'), A('R2', 'S0/0/0', '172.16.3.2', '/30'), A('R2', 'S0/0/1', '192.168.10.9', '/30'), A('R3', 'G0/0', '192.168.1.1', '/24'), A('R3', 'S0/0/0', '192.168.10.6', '/30'), A('R3', 'S0/0/1', '192.168.10.10', '/30'), A('R4', 'G0/0/0', '192.168.1.2', '/24'), A('R4', 'G0/0/1', '192.168.12.1', '/24'), A('ISP', 'G0/0', '64.100.54.5', '/30'), A('PC1', 'NIC', '172.16.1.2', '/24', '172.16.1.1'), A('PC2', 'NIC', '172.16.2.2', '/24', '172.16.2.1'), A('PC3', 'NIC', '192.168.1.10', '/24', '192.168.1.1'), A('Laptop', 'NIC', 'DHCP', '', 'DHCP')],
    tasks: `You are the branch administrator. You have **full access to R3 and R4**. **R1 and R2** need a login: username **BranchAdmin**, password **Branch1234** (press Enter on their console to log in).

**Part 1: Verify the existing network.** Use \`show ip route\`, \`show ip route ospf\`, \`show ip ospf neighbor\`, \`show ip protocols\`, \`show ip ospf\` and \`show ip ospf interface\`:
1. On R1: how did it get its default route? Which routers are its neighbours?
2. From PC1, ping the ISP (**64.100.54.5**).
3. On R2: \`show ip ospf interface g0/0\`. Is it sending Hellos?
4. On R3: \`show ip protocols\`, then \`show ip ospf neighbor\`. What priority do neighbours show?

**Part 2: Add the branch LAN.**
1. On R4, check \`show running-config\` (the router ospf section). Which interface is passive?
2. "Connect the cable": on **R4**, \`no shutdown\` G0/0/0 (it's the link to S3).
3. On R3 and R4, run \`show ip ospf neighbor\`. R4 should appear as **FULL/BDR**.
4. On the Laptop, get an address with \`ipconfig /renew\`, then ping PC2 (**172.16.2.2**).`,
    solutionNote: 'This lab fixes typos in the original PDF: R4 G0/0/1 is 192.168.12.1/24 (the PDF repeats R3\'s 192.168.11.1) and PC3 is 192.168.1.10 (the PDF gives it the same address as R4).',
    questions: [
      { q: 'How did R1 learn its default route?', a: 'R1 has a static default route to the ISP (S*) and advertises it to the others with default-information originate. R2 and R3 see it as O*E2.' },
      { q: 'Why are R1–R2 neighbours shown as FULL/ - ?', a: 'Serial links are point-to-point networks, so no DR/BDR is elected.' },
      { q: 'Is R2 sending Hellos out G0/0?', a: 'No. It is a passive interface: the LAN is still advertised, but no Hellos are sent.' },
      { q: 'Why is R4 FULL/BDR while R1 and R2 are FULL/-?', a: 'R4 joins over Ethernet (multi-access), which elects a DR/BDR. R3 was already DR and elections are not preemptive, so R4 becomes BDR.' },
    ],
    checks: [
      { text: 'R4 G0/0/0 is up (cable connected)', fn: h => h.up('R4', 'g0/0/0'), hint: 'R4(config)# interface g0/0/0 → no shutdown' },
      { text: 'R3 and R4 are OSPF neighbours (FULL)', fn: h => h.nbr('R3', 'R4') && h.nbr('R4', 'R3'), hint: 'show ip ospf neighbor on R3.' },
      { text: 'R4 is the BDR on the 192.168.1.0/24 LAN', fn: h => h.role('R4', 'g0/0/0') === 'BDR', hint: 'R3 was DR first. Elections are not preemptive.' },
      { text: 'Laptop received an address by DHCP', fn: h => h.dev('Laptop').ifaces.FastEthernet0.ip != null, hint: 'On Laptop: ipconfig /renew' },
      { text: 'Laptop can ping PC2', fn: h => h.ping('Laptop', '172.16.2.2'), hint: 'The 192.168.12.0 network must be advertised by R4.' },
      { text: 'PC1 can ping the ISP', fn: h => h.ping('PC1', '64.100.54.5'), hint: '' },
    ],
    solution: { R4: 'interface g0/0/0\n no shutdown', Laptop: 'ipconfig /renew\nping 172.16.2.2' },
  },

  // ---------------- 2.7.1 ----------------
  {
    id: 'ospf-capstone', title: 'Single-Area OSPFv2 Configuration (Challenge)', source: 'NetAcad 2.7.1', domain: '3', topic: 'OSPF', kind: 'config', level: 3,
    summary: 'The full OSPF challenge: networks vs interface activation, router IDs, passive interfaces, DR priority, default route, reference bandwidth, cost and timers.',
    devices: [
      { name: 'P2P-1', kind: 'router', ports: ['s0/1/0', 's0/1/1', 's0/2/0', 'g0/0/0'], x: 500, y: 60, config: base('P2P-1', [intf('s0/1/0', '10.0.0.1', '255.255.255.252'), intf('s0/1/1', '10.0.0.9', '255.255.255.252'), intf('s0/2/0', '10.0.0.13', '255.255.255.252')].join('\n')) },
      { name: 'P2P-2', kind: 'router', ports: ['g0/0/0', 'g0/0/1', 's0/1/0', 's0/1/1'], x: 230, y: 220, config: base('P2P-2', [intf('s0/1/0', '10.0.0.2', '255.255.255.252'), intf('s0/1/1', '10.0.0.5', '255.255.255.252'), intf('g0/0/0', '192.168.1.1', '255.255.255.0'), intf('g0/0/1', '192.168.2.1', '255.255.255.0')].join('\n')) },
      { name: 'P2P-3', kind: 'router', ports: ['g0/0/0', 'g0/0/1', 's0/1/0', 's0/1/1'], x: 420, y: 330, config: base('P2P-3', [intf('s0/1/0', '10.0.0.6', '255.255.255.252'), intf('s0/1/1', '10.0.0.10', '255.255.255.252'), intf('g0/0/0', '192.168.3.1', '255.255.255.240')].join('\n')) },
      { name: 'BC-1', kind: 'router', ports: ['g0/0/0', 'g0/0/1', 's0/1/0', 's0/1/1'], x: 780, y: 120, config: base('BC-1', [intf('s0/1/0', '10.0.0.14', '255.255.255.252'), intf('s0/1/1', '64.0.100.2', '255.255.255.252'), intf('g0/0/0', '10.0.1.1', '255.255.255.248')].join('\n')) },
      { name: 'BC-2', kind: 'router', ports: ['g0/0/0', 'g0/0/1'], x: 690, y: 400, config: base('BC-2', [intf('g0/0/0', '192.168.4.1', '255.255.255.0'), intf('g0/0/1', '10.0.1.2', '255.255.255.248')].join('\n')) },
      { name: 'BC-3', kind: 'router', ports: ['g0/0/0', 'g0/0/1'], x: 900, y: 400, config: base('BC-3', [intf('g0/0/0', '192.168.5.1', '255.255.255.0'), intf('g0/0/1', '10.0.1.3', '255.255.255.248')].join('\n')) },
      { name: 'SW', kind: 'switch', x: 800, y: 260, config: 'hostname SW' },
      { name: 'ISP', kind: 'router', ports: ['s0/1/1', 'g0/0/0'], x: 960, y: 60, config: 'hostname ISP\n' + intf('s0/1/1', '64.0.100.1', '255.255.255.252') + '\n' + intf('g0/0/0', '203.0.113.1', '255.255.255.0') + '\nip route 10.0.0.0 255.0.0.0 64.0.100.2\nip route 192.168.0.0 255.255.0.0 64.0.100.2' },
      { name: 'Internet', kind: 'server', ip: '203.0.113.100', gw: '203.0.113.1', x: 960, y: 230, services: ['http', 'dns'] },
      { name: 'PC1', kind: 'pc', ip: '192.168.1.10', gw: '192.168.1.1', x: 70, y: 140 },
      { name: 'Laptop1', kind: 'pc', ip: '192.168.2.20', gw: '192.168.2.1', x: 70, y: 320 },
      { name: 'WGServer', kind: 'server', ip: '192.168.3.14', mask: '255.255.255.240', gw: '192.168.3.1', x: 250, y: 450 },
      { name: 'PC2', kind: 'pc', ip: '192.168.4.40', gw: '192.168.4.1', x: 600, y: 490 },
      { name: 'PC3', kind: 'pc', ip: '192.168.5.50', gw: '192.168.5.1', x: 950, y: 490 },
    ],
    links: [['P2P-1', 's0/1/0', 'P2P-2', 's0/1/0'], ['P2P-2', 's0/1/1', 'P2P-3', 's0/1/0'], ['P2P-1', 's0/1/1', 'P2P-3', 's0/1/1'], ['P2P-1', 's0/2/0', 'BC-1', 's0/1/0'], ['BC-1', 's0/1/1', 'ISP', 's0/1/1'], ['ISP', 'g0/0/0', 'Internet', 'f0'],
      ['BC-1', 'g0/0/0', 'SW', 'f0/1'], ['BC-2', 'g0/0/1', 'SW', 'f0/2'], ['BC-3', 'g0/0/1', 'SW', 'f0/3'], ['P2P-2', 'g0/0/0', 'PC1', 'f0'], ['P2P-2', 'g0/0/1', 'Laptop1', 'f0'], ['P2P-3', 'g0/0/0', 'WGServer', 'f0'], ['BC-2', 'g0/0/0', 'PC2', 'f0'], ['BC-3', 'g0/0/0', 'PC3', 'f0']],
    addressing: [A('P2P-1', 'S0/1/0', '10.0.0.1', '/30'), A('P2P-1', 'S0/1/1', '10.0.0.9', '/30'), A('P2P-1', 'S0/2/0', '10.0.0.13', '/30'), A('P2P-2', 'S0/1/0', '10.0.0.2', '/30'), A('P2P-2', 'S0/1/1', '10.0.0.5', '/30'), A('P2P-2', 'G0/0/0', '192.168.1.1', '/24'), A('P2P-2', 'G0/0/1', '192.168.2.1', '/24'), A('P2P-3', 'S0/1/0', '10.0.0.6', '/30'), A('P2P-3', 'S0/1/1', '10.0.0.10', '/30'), A('P2P-3', 'G0/0/0', '192.168.3.1', '/28'), A('BC-1', 'S0/1/0', '10.0.0.14', '/30'), A('BC-1', 'S0/1/1', '64.0.100.2', '/30'), A('BC-1', 'G0/0/0', '10.0.1.1', '/29'), A('BC-2', 'G0/0/0', '192.168.4.1', '/24'), A('BC-2', 'G0/0/1', '10.0.1.2', '/29'), A('BC-3', 'G0/0/0', '192.168.5.1', '/24'), A('BC-3', 'G0/0/1', '10.0.1.3', '/29'), A('Internet', 'NIC', '203.0.113.100', '/24')],
    tasks: `Interfaces are configured. Use **OSPF process 10**, area 0. When you're done, every host should be able to ping the **Internet server (203.0.113.100)**.

- **Headquarters (P2P-1, P2P-2, P2P-3):** activate OSPF with \`network\` statements and wildcard masks.
- **Data Service (BC-1, BC-2, BC-3):** activate OSPF with interface commands (\`ip ospf 10 area 0\`).
- Router IDs: BC-1 = **6.6.6.6**, BC-2 = **5.5.5.5**, BC-3 = **4.4.4.4**.
- Don't send OSPF updates into networks that don't need them (passive LAN interfaces).
- BC-1 must always be the **DR** on the 10.0.1.0/29 network (highest priority).
- On BC-1, configure a default route to the ISP **using the exit interface**, and distribute it into OSPF.
- Make Gigabit Ethernet cost **10** and Fast Ethernet cost **100** on every router (hint: reference bandwidth).
- Set the OSPF cost of **P2P-1 S0/1/1** to **50**.
- Set hello/dead timers on the P2P-1 ↔ BC-1 link to **twice the defaults**.`,
    solutionNote: 'This lab fixes a typo in the original PDF: BC-2 G0/0/0 is /24 so that PC2 (192.168.4.40) is in the same subnet.',
    questions: [
      { q: 'Which reference bandwidth makes Gigabit cost 10 and Fast Ethernet cost 100?', a: 'auto-cost reference-bandwidth 10000 (Mbps): 10000/1000 = 10, 10000/100 = 100. Configure it on every router.' },
      { q: 'What are twice the default hello/dead timers on a point-to-point link?', a: 'Hello 20, dead 80 (defaults are 10/40).' },
    ],
    checks: [
      { text: 'HQ routers use network statements; BC routers use interface commands', fn: h => ['P2P-1', 'P2P-2', 'P2P-3'].every(r => h.dev(r).ospf?.networks.length >= 2) && ['BC-1', 'BC-2', 'BC-3'].every(r => h.dev(r).ospf && !h.dev(r).ospf.networks.length && Object.values(h.dev(r).ifaces).some(i => i.ospf.pid === 10)), hint: 'HQ: router ospf 10 → network 10.0.0.0 0.0.0.3 area 0 …   BC: interface g0/0/1 → ip ospf 10 area 0' },
      { text: 'BC router IDs are 6.6.6.6 / 5.5.5.5 / 4.4.4.4', fn: h => h.rid('BC-1') === '6.6.6.6' && h.rid('BC-2') === '5.5.5.5' && h.rid('BC-3') === '4.4.4.4', hint: 'router ospf 10 → router-id 6.6.6.6' },
      { text: 'All LAN (host-facing) interfaces are passive', fn: h => h.passive('P2P-2', 'g0/0/0') && h.passive('P2P-2', 'g0/0/1') && h.passive('P2P-3', 'g0/0/0') && h.passive('BC-2', 'g0/0/0') && h.passive('BC-3', 'g0/0/0'), hint: 'passive-interface g0/0/0 on P2P-2, P2P-3, BC-2, BC-3 (and g0/0/1 on P2P-2)' },
      { text: 'BC-1 is DR on 10.0.1.0/29 with the highest priority', fn: h => h.role('BC-1', 'g0/0/0') === 'DR' && h.dev('BC-1').ifaces['GigabitEthernet0/0/0'].ospf.priority > Math.max(h.dev('BC-2').ifaces['GigabitEthernet0/0/1'].ospf.priority, h.dev('BC-3').ifaces['GigabitEthernet0/0/1'].ospf.priority), hint: 'BC-1 g0/0/0 → ip ospf priority 255 (then clear ip ospf process if another router is already DR)' },
      { text: 'BC-1 default route uses the exit interface and is advertised', fn: h => h.dev('BC-1').routes.some(r => r.len === 0 && r.exitIf === 'Serial0/1/1' && r.nh == null) && h.route('P2P-2', '0.0.0.0/0', 'O*E2'), hint: 'ip route 0.0.0.0 0.0.0.0 s0/1/1 → router ospf 10 → default-information originate' },
      { text: 'Gigabit interfaces cost 10 on every router', fn: h => ['P2P-1', 'P2P-2', 'P2P-3', 'BC-1', 'BC-2', 'BC-3'].every(r => h.dev(r).ospf?.refBw === 10000), hint: 'router ospf 10 → auto-cost reference-bandwidth 10000 on all six routers' },
      { text: 'P2P-1 S0/1/1 OSPF cost is 50', fn: h => h.cost('P2P-1', 's0/1/1') === 50, hint: 'interface s0/1/1 → ip ospf cost 50' },
      { text: 'P2P-1 ↔ BC-1 timers are 20/80 and the adjacency is FULL', fn: h => h.net.hello(h.dev('P2P-1'), 'Serial0/2/0') === 20 && h.net.dead(h.dev('P2P-1'), 'Serial0/2/0') === 80 && h.net.hello(h.dev('BC-1'), 'Serial0/1/0') === 20 && h.nbr('P2P-1', 'BC-1'), hint: 'ip ospf hello-interval 20 / ip ospf dead-interval 80 on both ends' },
      { text: 'Every host can ping the Internet server', fn: h => ['PC1', 'Laptop1', 'WGServer', 'PC2', 'PC3'].every(p => h.ping(p, '203.0.113.100')), hint: 'All networks advertised + default route propagated.' },
    ],
    solution: {
      'P2P-1': 'router ospf 10\n auto-cost reference-bandwidth 10000\n network 10.0.0.0 0.0.0.3 area 0\n network 10.0.0.8 0.0.0.3 area 0\n network 10.0.0.12 0.0.0.3 area 0\ninterface s0/1/1\n ip ospf cost 50\ninterface s0/2/0\n ip ospf hello-interval 20\n ip ospf dead-interval 80',
      'P2P-2': 'router ospf 10\n auto-cost reference-bandwidth 10000\n network 10.0.0.0 0.0.0.3 area 0\n network 10.0.0.4 0.0.0.3 area 0\n network 192.168.1.0 0.0.0.255 area 0\n network 192.168.2.0 0.0.0.255 area 0\n passive-interface g0/0/0\n passive-interface g0/0/1',
      'P2P-3': 'router ospf 10\n auto-cost reference-bandwidth 10000\n network 10.0.0.4 0.0.0.3 area 0\n network 10.0.0.8 0.0.0.3 area 0\n network 192.168.3.0 0.0.0.15 area 0\n passive-interface g0/0/0',
      'BC-1': 'ip route 0.0.0.0 0.0.0.0 s0/1/1\nrouter ospf 10\n router-id 6.6.6.6\n auto-cost reference-bandwidth 10000\n default-information originate\ninterface g0/0/0\n ip ospf 10 area 0\n ip ospf priority 255\ninterface s0/1/0\n ip ospf 10 area 0\n ip ospf hello-interval 20\n ip ospf dead-interval 80',
      'BC-2': 'router ospf 10\n router-id 5.5.5.5\n auto-cost reference-bandwidth 10000\n passive-interface g0/0/0\ninterface g0/0/0\n ip ospf 10 area 0\ninterface g0/0/1\n ip ospf 10 area 0',
      'BC-3': 'router ospf 10\n router-id 4.4.4.4\n auto-cost reference-bandwidth 10000\n passive-interface g0/0/0\ninterface g0/0/0\n ip ospf 10 area 0\ninterface g0/0/1\n ip ospf 10 area 0',
    },
  },
];

// Topology shared by 2.4.11 and 2.5.3
function triangleLab(id, withDefault) {
  const r = (n, lines, ospf) => base(n, lines.join('\n') + '\nrouter ospf 1\n' + ospf);
  return {
    id, domain: '3', topic: 'OSPF', kind: 'config',
    devices: [
      { name: 'R1', kind: 'router', ports: ['g0/0', 's0/0/0', 's0/0/1'], x: 230, y: 80, config: r('R1', [intf('g0/0', '172.16.1.1', '255.255.255.0'), intf('s0/0/0', '172.16.3.1', '255.255.255.252'), intf('s0/0/1', '192.168.10.5', '255.255.255.252')], ' passive-interface g0/0\n network 172.16.1.0 0.0.0.255 area 0\n network 172.16.3.0 0.0.0.3 area 0\n network 192.168.10.4 0.0.0.3 area 0') },
      { name: 'R2', kind: 'router', ports: ['g0/0', 's0/0/0', 's0/0/1', 's0/1/0'], x: 620, y: 80, config: r('R2', [intf('g0/0', '172.16.2.1', '255.255.255.0'), intf('s0/0/0', '172.16.3.2', '255.255.255.252'), intf('s0/0/1', '192.168.10.9', '255.255.255.252'), intf('s0/1/0', '209.165.200.225', '255.255.255.224')], ' passive-interface g0/0\n network 172.16.2.0 0.0.0.255 area 0\n network 172.16.3.0 0.0.0.3 area 0\n network 192.168.10.8 0.0.0.3 area 0' + (withDefault ? '\n default-information originate\nip route 0.0.0.0 0.0.0.0 s0/1/0' : '')) },
      { name: 'R3', kind: 'router', ports: ['g0/0', 's0/0/0', 's0/0/1'], x: 420, y: 300, config: r('R3', [intf('g0/0', '192.168.1.1', '255.255.255.0'), intf('s0/0/0', '192.168.10.6', '255.255.255.252'), intf('s0/0/1', '192.168.10.10', '255.255.255.252')], ' passive-interface g0/0\n network 192.168.1.0 0.0.0.255 area 0\n network 192.168.10.4 0.0.0.3 area 0\n network 192.168.10.8 0.0.0.3 area 0') },
      { name: 'ISP', kind: 'router', ports: ['s0/0/0', 'g0/0'], x: 880, y: 80, config: 'hostname ISP\n' + intf('s0/0/0', '209.165.200.226', '255.255.255.224') + '\n' + intf('g0/0', '64.100.1.1', '255.255.255.0') + '\nip route 172.16.0.0 255.255.0.0 209.165.200.225\nip route 192.168.0.0 255.255.0.0 209.165.200.225' },
      { name: 'Web', kind: 'server', ip: '64.100.1.2', gw: '64.100.1.1', x: 880, y: 280, services: ['http'] },
      { name: 'PC1', kind: 'pc', ip: '172.16.1.2', gw: '172.16.1.1', x: 70, y: 200 },
      { name: 'PC2', kind: 'pc', ip: '172.16.2.2', gw: '172.16.2.1', x: 660, y: 260 },
      { name: 'PC3', kind: 'pc', ip: '192.168.1.2', gw: '192.168.1.1', x: 420, y: 440 },
    ],
    links: [['R1', 's0/0/0', 'R2', 's0/0/0'], ['R1', 's0/0/1', 'R3', 's0/0/0'], ['R2', 's0/0/1', 'R3', 's0/0/1'], ['R2', 's0/1/0', 'ISP', 's0/0/0'], ['ISP', 'g0/0', 'Web', 'f0'], ['R1', 'g0/0', 'PC1', 'f0'], ['R2', 'g0/0', 'PC2', 'f0'], ['R3', 'g0/0', 'PC3', 'f0']],
    addressing: [A('R1', 'G0/0', '172.16.1.1', '255.255.255.0'), A('R1', 'S0/0/0', '172.16.3.1', '255.255.255.252'), A('R1', 'S0/0/1', '192.168.10.5', '255.255.255.252'), A('R2', 'G0/0', '172.16.2.1', '255.255.255.0'), A('R2', 'S0/0/0', '172.16.3.2', '255.255.255.252'), A('R2', 'S0/0/1', '192.168.10.9', '255.255.255.252'), A('R2', 'S0/1/0', '209.165.200.225', '255.255.255.224'), A('R3', 'G0/0', '192.168.1.1', '255.255.255.0'), A('R3', 'S0/0/0', '192.168.10.6', '255.255.255.252'), A('R3', 'S0/0/1', '192.168.10.10', '255.255.255.252'), A('PC1', 'NIC', '172.16.1.2', '255.255.255.0', '172.16.1.1'), A('PC2', 'NIC', '172.16.2.2', '255.255.255.0', '172.16.2.1'), A('PC3', 'NIC', '192.168.1.2', '255.255.255.0', '192.168.1.1'), A('Web Server', 'NIC', '64.100.1.2', '255.255.255.0', '64.100.1.1')],
  };
}
