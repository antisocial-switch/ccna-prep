import { A } from './kit.js';

const intf = (n, ip, mask) => `interface ${n}\n ip address ${ip} ${mask}\n no shutdown`;
const host = (n, lines) => `hostname ${n}\nno ip domain-lookup\n${lines}`;

export const NAT_LABS = [
  // ---------------- 6.4.5 ----------------
  {
    id: 'nat-static', title: 'Configure Static NAT', source: 'NetAcad 6.4.5', domain: '4', topic: 'NAT', kind: 'config', level: 1,
    summary: 'Publish an inside web server to the internet with a one-to-one static NAT mapping.',
    devices: [
      { name: 'R1', kind: 'router', ports: ['g0/0', 's0/0/0'], model: '1941', x: 330, y: 200, config: host('R1', [intf('g0/0', '172.16.16.254', '255.255.255.0'), intf('s0/0/0', '209.165.201.2', '255.255.255.252')].join('\n') + '\nip route 0.0.0.0 0.0.0.0 209.165.201.1') },
      { name: 'ISP', kind: 'router', ports: ['s0/0/0', 'g0/0'], x: 650, y: 200, config: 'hostname ISP\n' + [intf('s0/0/0', '209.165.201.1', '255.255.255.252'), intf('g0/0', '198.133.219.1', '255.255.255.0')].join('\n') + '\nip route 64.100.50.0 255.255.255.0 209.165.201.2' },
      { name: 'Server1', kind: 'server', ip: '172.16.16.1', gw: '172.16.16.254', x: 90, y: 200, services: ['http'] },
      { name: 'S1', kind: 'switch', x: 860, y: 200, config: 'hostname S1' },
      { name: 'PC1', kind: 'pc', ip: '198.133.219.10', gw: '198.133.219.1', x: 940, y: 70 },
      { name: 'L1', kind: 'pc', ip: '198.133.219.11', gw: '198.133.219.1', x: 940, y: 340 },
    ],
    links: [['R1', 's0/0/0', 'ISP', 's0/0/0'], ['R1', 'g0/0', 'Server1', 'f0'], ['ISP', 'g0/0', 'S1', 'g0/1'], ['S1', 'f0/1', 'PC1', 'f0'], ['S1', 'f0/2', 'L1', 'f0']],
    addressing: [A('R1', 'G0/0', '172.16.16.254', '/24'), A('R1', 'S0/0/0', '209.165.201.2', '/30'), A('Server1', 'NIC (inside)', '172.16.16.1', '/24', '172.16.16.254'), A('Server1', 'public (NAT)', '64.100.50.1', '', ''), A('PC1', 'NIC', '198.133.219.10', '/24', '198.133.219.1'), A('L1', 'NIC', '198.133.219.11', '/24', '198.133.219.1')],
    tasks: `**Part 1: Test without NAT**
1. From PC1, try \`http 172.16.16.1\`. It fails: private addresses aren't routed on the internet.
2. From PC1, \`ping 209.165.201.2\` (R1 S0/0/0). This works.
3. On R1, check \`show running-config\` and \`show ip nat translations\`. There's no NAT yet.

**Part 2: Configure static NAT on R1**
1. \`ip nat inside source static 172.16.16.1 64.100.50.1\`
2. G0/0 → \`ip nat inside\`. S0/0/0 → \`ip nat outside\`.

**Part 3: Test with NAT**
1. From PC1 and L1: \`ping 64.100.50.1\` and \`http 64.100.50.1\`.
2. On R1: \`show ip nat translations\` and \`show ip nat statistics\`.`,
    questions: [
      { q: 'In "ip nat inside source static 172.16.16.1 64.100.50.1", which is the inside local and which is the inside global address?', a: 'Inside local = 172.16.16.1 (the private address). Inside global = 64.100.50.1 (the public address the internet sees).' },
      { q: 'Why can outside hosts start connections to Server1 with static NAT but not with PAT?', a: 'A static mapping is permanent, so inbound traffic always has a translation. Dynamic and PAT entries only exist after an inside host sends traffic first.' },
    ],
    checks: [
      { text: 'Static NAT 172.16.16.1 ↔ 64.100.50.1 configured', fn: h => h.dev('R1').nat.rules.some(r => r.type === 'static' && !r.proto && r.local === 0xAC101001 && r.global === 0x40643201), hint: 'ip nat inside source static 172.16.16.1 64.100.50.1' },
      { text: 'G0/0 is inside, S0/0/0 is outside', fn: h => h.nat('R1', 'g0/0') === 'inside' && h.nat('R1', 's0/0/0') === 'outside', hint: 'interface g0/0 → ip nat inside; interface s0/0/0 → ip nat outside' },
      { text: 'PC1 and L1 reach the server at 64.100.50.1 (ping + web)', fn: h => h.ping('PC1', '64.100.50.1') && h.svc('L1', 'http', '64.100.50.1') && h.svc('PC1', 'http', '64.100.50.1'), hint: '' },
    ],
    solution: { R1: 'ip nat inside source static 172.16.16.1 64.100.50.1\ninterface g0/0\n ip nat inside\ninterface s0/0/0\n ip nat outside' },
  },

  // ---------------- 6.5.6 ----------------
  {
    id: 'nat-dynamic', title: 'Configure Dynamic NAT', source: 'NetAcad 6.5.6', domain: '4', topic: 'NAT', kind: 'config', level: 2,
    summary: 'Translate a whole /16 to a two-address public pool. Then see what happens to the third host.',
    devices: [
      { name: 'R2', kind: 'router', ports: ['g0/0/0', 'g0/0/1', 'g0/0/2', 's0/1/0'], x: 420, y: 220, config: host('R2', [intf('g0/0/0', '172.16.1.1', '255.255.255.0'), intf('g0/0/1', '172.16.2.1', '255.255.255.0'), intf('g0/0/2', '172.16.3.1', '255.255.255.0'), intf('s0/1/0', '209.165.201.18', '255.255.255.252')].join('\n') + '\nip route 0.0.0.0 0.0.0.0 209.165.201.17') },
      { name: 'ISP', kind: 'router', ports: ['s0/1/0', 'g0/0/0'], x: 720, y: 220, config: 'hostname ISP\n' + [intf('s0/1/0', '209.165.201.17', '255.255.255.252'), intf('g0/0/0', '198.51.100.1', '255.255.255.0')].join('\n') + '\nip route 209.165.200.228 255.255.255.252 209.165.201.18' },
      { name: 'Server1', kind: 'server', ip: '198.51.100.10', gw: '198.51.100.1', x: 930, y: 220, services: ['http'] },
      { name: 'PC1', kind: 'pc', ip: '172.16.1.10', gw: '172.16.1.1', x: 120, y: 80 },
      { name: 'L1', kind: 'pc', ip: '172.16.2.10', gw: '172.16.2.1', x: 120, y: 240 },
      { name: 'PC2', kind: 'pc', ip: '172.16.3.10', gw: '172.16.3.1', x: 120, y: 400 },
    ],
    links: [['R2', 's0/1/0', 'ISP', 's0/1/0'], ['ISP', 'g0/0/0', 'Server1', 'f0'], ['R2', 'g0/0/0', 'PC1', 'f0'], ['R2', 'g0/0/1', 'L1', 'f0'], ['R2', 'g0/0/2', 'PC2', 'f0']],
    addressing: [A('R2', 'G0/0/0', '172.16.1.1', '/24'), A('R2', 'G0/0/1', '172.16.2.1', '/24'), A('R2', 'G0/0/2', '172.16.3.1', '/24'), A('R2', 'S0/1/0', '209.165.201.18', '/30'), A('NAT pool', '—', '209.165.200.229–230', '/30'), A('Server1', 'NIC', '198.51.100.10', '/24', '198.51.100.1')],
    tasks: `**Part 1: Configure dynamic NAT on R2**
1. ACL 1: a single statement that permits all of **172.16.0.0/16**.
2. A NAT pool with the two usable addresses of **209.165.200.228/30** (.229–.230). Name it anything, e.g. \`NAT_POOL\`.
3. Bind them together: \`ip nat inside source list 1 pool NAT_POOL\`
4. Mark the three LAN interfaces \`ip nat inside\`, and S0/1/0 \`ip nat outside\`.

**Part 2: Verify**
1. From PC1, L1 and PC2, run \`http 198.51.100.10\` one after another.
2. On R2: \`show ip nat translations\` and \`show ip nat statistics\`. Which host failed, and why?
3. \`clear ip nat translation *\` frees the pool again.`,
    questions: [
      { q: 'What happens when a third device tries to reach the internet?', a: 'Its traffic is dropped (a NAT "miss"). Dynamic NAT without overload is one-to-one, and both pool addresses are already in use until those translations time out or are cleared.' },
      { q: 'How would you let all three hosts share the pool?', a: 'Add "overload" (PAT): ip nat inside source list 1 pool NAT_POOL overload' },
    ],
    checks: [
      { text: 'ACL 1 permits 172.16.0.0 0.0.255.255', fn: h => h.aclIs('R2', '1', ['permit 172.16.0.0 0.0.255.255']), hint: 'access-list 1 permit 172.16.0.0 0.0.255.255' },
      { text: 'Pool uses 209.165.200.229–209.165.200.230', fn: h => Object.values(h.dev('R2').nat.pools).some(p => p.start === 0xD1A5C8E5 && p.end === 0xD1A5C8E6), hint: 'ip nat pool NAT_POOL 209.165.200.229 209.165.200.230 netmask 255.255.255.252' },
      { text: 'ACL 1 is bound to the pool', fn: h => h.dev('R2').nat.rules.some(r => r.type === 'dynamic' && r.acl === '1' && r.pool && h.dev('R2').nat.pools[r.pool]), hint: 'ip nat inside source list 1 pool NAT_POOL' },
      { text: 'Inside/outside interfaces set', fn: h => ['g0/0/0', 'g0/0/1', 'g0/0/2'].every(i => h.nat('R2', i) === 'inside') && h.nat('R2', 's0/1/0') === 'outside', hint: 'ip nat inside on g0/0/0, g0/0/1, g0/0/2; ip nat outside on s0/1/0' },
      { text: 'PC1 can browse Server1 through NAT', fn: h => h.svc('PC1', 'http', '198.51.100.10'), hint: '' },
    ],
    solution: { R2: 'access-list 1 permit 172.16.0.0 0.0.255.255\nip nat pool NAT_POOL 209.165.200.229 209.165.200.230 netmask 255.255.255.252\nip nat inside source list 1 pool NAT_POOL\ninterface g0/0/0\n ip nat inside\ninterface g0/0/1\n ip nat inside\ninterface g0/0/2\n ip nat inside\ninterface s0/1/0\n ip nat outside' },
  },

  // ---------------- 6.6.7 ----------------
  {
    id: 'nat-pat', title: 'Configure PAT', source: 'NetAcad 6.6.7', domain: '4', topic: 'NAT', kind: 'config', level: 2,
    summary: 'PAT two ways: overload a pool on R1, and overload the outside interface on R2.',
    devices: [
      { name: 'R1', kind: 'router', ports: ['g0/0/0', 'g0/0/1', 's0/1/0'], x: 300, y: 110, config: host('R1', [intf('g0/0/0', '172.16.1.1', '255.255.255.0'), intf('g0/0/1', '172.16.2.1', '255.255.255.0'), intf('s0/1/0', '209.165.201.2', '255.255.255.252')].join('\n') + '\nip route 0.0.0.0 0.0.0.0 209.165.201.1') },
      { name: 'R2', kind: 'router', ports: ['g0/0/0', 'g0/0/1', 's0/1/1'], x: 300, y: 380, config: host('R2', [intf('g0/0/0', '172.17.1.1', '255.255.255.0'), intf('g0/0/1', '172.17.2.1', '255.255.255.0'), intf('s0/1/1', '209.165.202.130', '255.255.255.252')].join('\n') + '\nip route 0.0.0.0 0.0.0.0 209.165.202.129') },
      { name: 'ISP', kind: 'router', ports: ['s0/1/0', 's0/1/1', 'g0/0/0'], x: 620, y: 245, config: 'hostname ISP\n' + [intf('s0/1/0', '209.165.201.1', '255.255.255.252'), intf('s0/1/1', '209.165.202.129', '255.255.255.252'), intf('g0/0/0', '64.100.200.1', '255.255.255.0')].join('\n') + '\nip route 209.165.200.232 255.255.255.252 209.165.201.2' },
      { name: 'Server1', kind: 'server', ip: '64.100.200.10', gw: '64.100.200.1', x: 900, y: 245, services: ['http'] },
      { name: 'PC1', kind: 'pc', ip: '172.16.1.10', gw: '172.16.1.1', x: 60, y: 40 },
      { name: 'PC2', kind: 'pc', ip: '172.16.2.10', gw: '172.16.2.1', x: 60, y: 190 },
      { name: 'PC3', kind: 'pc', ip: '172.17.1.10', gw: '172.17.1.1', x: 60, y: 310 },
      { name: 'PC4', kind: 'pc', ip: '172.17.2.10', gw: '172.17.2.1', x: 60, y: 460 },
    ],
    links: [['R1', 's0/1/0', 'ISP', 's0/1/0'], ['R2', 's0/1/1', 'ISP', 's0/1/1'], ['ISP', 'g0/0/0', 'Server1', 'f0'], ['R1', 'g0/0/0', 'PC1', 'f0'], ['R1', 'g0/0/1', 'PC2', 'f0'], ['R2', 'g0/0/0', 'PC3', 'f0'], ['R2', 'g0/0/1', 'PC4', 'f0']],
    addressing: [A('R1', 'G0/0/0', '172.16.1.1', '/24'), A('R1', 'G0/0/1', '172.16.2.1', '/24'), A('R1', 'S0/1/0', '209.165.201.2', '/30'), A('R2', 'G0/0/0', '172.17.1.1', '/24'), A('R2', 'G0/0/1', '172.17.2.1', '/24'), A('R2', 'S0/1/1', '209.165.202.130', '/30'), A('Server1', 'NIC', '64.100.200.10', '/24', '64.100.200.1')],
    tasks: `**Part 1: Dynamic NAT with overload on R1**
1. \`access-list 1 permit 172.16.0.0 0.0.255.255\`
2. \`ip nat pool ANY_POOL_NAME 209.165.200.233 209.165.200.234 netmask 255.255.255.252\`
3. \`ip nat inside source list 1 pool ANY_POOL_NAME overload\`
4. S0/1/0 → outside. G0/0/0 and G0/0/1 → inside.

**Part 2: Verify.** From PC1 and PC2, run \`http 64.100.200.10\`, then \`show ip nat translations\` on R1. Both hosts share **one** pool address and are told apart by port number.

**Part 3: PAT using the interface on R2**
1. ACL 2 permits 172.17.0.0/16.
2. \`ip nat inside source list 2 interface s0/1/1 overload\`
3. Set the inside and outside interfaces.

**Part 4: Verify** from PC3 and PC4, then compare \`show ip nat statistics\` on R1 and R2.`,
    questions: [
      { q: 'How does PAT tell the hosts apart when they share one public IP?', a: 'By source port number. Each inside local IP:port maps to a unique inside global IP:port.' },
      { q: "Why doesn't R2's statistics show a pool?", a: 'R2 overloads its own interface address, not a pool, so no pool mapping is listed.' },
    ],
    checks: [
      { text: 'R1: ACL 1 + pool .233–.234 with overload', fn: h => h.aclIs('R1', '1', ['permit 172.16.0.0 0.0.255.255']) && h.dev('R1').nat.rules.some(r => r.type === 'dynamic' && r.acl === '1' && r.pool && r.overload && h.dev('R1').nat.pools[r.pool]?.start === 0xD1A5C8E9), hint: 'ip nat inside source list 1 pool ANY_POOL_NAME overload' },
      { text: 'R1 inside/outside interfaces set', fn: h => h.nat('R1', 'g0/0/0') === 'inside' && h.nat('R1', 'g0/0/1') === 'inside' && h.nat('R1', 's0/1/0') === 'outside', hint: '' },
      { text: 'R2: ACL 2 + interface s0/1/1 overload', fn: h => h.aclIs('R2', '2', ['permit 172.17.0.0 0.0.255.255']) && h.dev('R2').nat.rules.some(r => r.type === 'dynamic' && r.acl === '2' && r.iface === 'Serial0/1/1' && r.overload), hint: 'ip nat inside source list 2 interface s0/1/1 overload' },
      { text: 'R2 inside/outside interfaces set', fn: h => h.nat('R2', 'g0/0/0') === 'inside' && h.nat('R2', 'g0/0/1') === 'inside' && h.nat('R2', 's0/1/1') === 'outside', hint: '' },
      { text: 'All four PCs can browse Server1', fn: h => ['PC1', 'PC2', 'PC3', 'PC4'].every(p => h.svc(p, 'http', '64.100.200.10')), hint: '' },
    ],
    solution: {
      R1: 'access-list 1 permit 172.16.0.0 0.0.255.255\nip nat pool ANY_POOL_NAME 209.165.200.233 209.165.200.234 netmask 255.255.255.252\nip nat inside source list 1 pool ANY_POOL_NAME overload\ninterface s0/1/0\n ip nat outside\ninterface g0/0/0\n ip nat inside\ninterface g0/0/1\n ip nat inside',
      R2: 'access-list 2 permit 172.17.0.0 0.0.255.255\nip nat inside source list 2 interface s0/1/1 overload\ninterface s0/1/1\n ip nat outside\ninterface g0/0/0\n ip nat inside\ninterface g0/0/1\n ip nat inside',
    },
  },

  // ---------------- NAT challenge ----------------
  {
    id: 'nat-challenge', title: 'Configure NAT for IPv4 (Challenge)', source: 'Based on NetAcad 6.8.1', domain: '4', topic: 'NAT', kind: 'config', level: 3,
    summary: 'Combine static NAT for a public server with PAT for the user LANs, from requirements only.',
    devices: [
      { name: 'R2', kind: 'router', ports: ['g0/0/0', 'g0/0/1', 'g0/0/2', 's0/1/0'], x: 450, y: 220, config: host('R2', [intf('g0/0/0', '192.168.10.1', '255.255.255.0'), intf('g0/0/1', '192.168.20.1', '255.255.255.0'), intf('g0/0/2', '192.168.30.1', '255.255.255.0'), intf('s0/1/0', '209.165.200.226', '255.255.255.252')].join('\n') + '\nip route 0.0.0.0 0.0.0.0 209.165.200.225') },
      { name: 'ISP', kind: 'router', ports: ['s0/1/0', 'g0/0/0'], x: 760, y: 220, config: 'hostname ISP\n' + [intf('s0/1/0', '209.165.200.225', '255.255.255.252'), intf('g0/0/0', '203.0.113.1', '255.255.255.0')].join('\n') + '\nip route 209.165.202.128 255.255.255.224 209.165.200.226' },
      { name: 'S1', kind: 'switch', x: 900, y: 220, config: 'hostname S1' },
      { name: 'OutsidePC', kind: 'pc', ip: '203.0.113.50', gw: '203.0.113.1', x: 960, y: 80 },
      { name: 'Internet', kind: 'server', ip: '203.0.113.80', gw: '203.0.113.1', x: 960, y: 360, services: ['http'] },
      { name: 'PC-A', kind: 'pc', ip: '192.168.10.10', gw: '192.168.10.1', x: 120, y: 70 },
      { name: 'PC-B', kind: 'pc', ip: '192.168.20.10', gw: '192.168.20.1', x: 120, y: 230 },
      { name: 'WebSrv', kind: 'server', ip: '192.168.30.254', gw: '192.168.30.1', x: 120, y: 400, services: ['http', 'https'] },
    ],
    links: [['R2', 's0/1/0', 'ISP', 's0/1/0'], ['ISP', 'g0/0/0', 'S1', 'g0/1'], ['S1', 'f0/1', 'OutsidePC', 'f0'], ['S1', 'f0/2', 'Internet', 'f0'], ['R2', 'g0/0/0', 'PC-A', 'f0'], ['R2', 'g0/0/1', 'PC-B', 'f0'], ['R2', 'g0/0/2', 'WebSrv', 'f0']],
    addressing: [A('R2', 'G0/0/0', '192.168.10.1', '/24'), A('R2', 'G0/0/1', '192.168.20.1', '/24'), A('R2', 'G0/0/2', '192.168.30.1', '/24'), A('R2', 'S0/1/0', '209.165.200.226', '/30'), A('Public block', '—', '209.165.202.128', '/27'), A('WebSrv', 'NIC', '192.168.30.254', '/24', '192.168.30.1'), A('Internet', 'NIC', '203.0.113.80', '/24', '203.0.113.1')],
    tasks: `The ISP has given you the public block **209.165.202.128/27**.

**Requirements (all on R2):**
1. **WebSrv** must always be reachable from the internet at **209.165.202.129**.
2. The **192.168.10.0/24** and **192.168.20.0/24** LANs reach the internet with PAT, using a pool named **PUBLIC** with addresses **209.165.202.130 – 209.165.202.140**. Use **one** standard ACL named **NAT_HOSTS** that matches both LANs.
3. Set the inside and outside interfaces correctly.

**Verify**
- OutsidePC: \`http 209.165.202.129\`
- PC-A and PC-B: \`http 203.0.113.80\`
- R2: \`show ip nat translations\`, \`show ip nat statistics\``,
    questions: [
      { q: 'Can one wildcard statement match exactly 192.168.10.0/24 and 192.168.20.0/24?', a: 'Not exactly. 10 (00001010) and 20 (00010100) differ in too many bits, so any single wildcard that covers both also matches other networks. Two permit statements in NAT_HOSTS are the clean answer.' },
      { q: 'Why do static NAT entries take precedence over the dynamic rule for WebSrv?', a: 'IOS checks static translations first. The server always uses 209.165.202.129, even though the dynamic ACL would also match it.' },
    ],
    checks: [
      { text: 'Static NAT 192.168.30.254 → 209.165.202.129', fn: h => h.dev('R2').nat.rules.some(r => r.type === 'static' && !r.proto && r.local === 0xC0A81EFE && r.global === 0xD1A5CA81), hint: 'ip nat inside source static 192.168.30.254 209.165.202.129' },
      { text: 'Pool PUBLIC = .130 – .140 with PAT bound to NAT_HOSTS', fn: h => { const p = h.dev('R2').nat.pools.PUBLIC; return !!p && p.start === 0xD1A5CA82 && p.end === 0xD1A5CA8C && h.dev('R2').nat.rules.some(r => r.type === 'dynamic' && r.acl === 'NAT_HOSTS' && r.pool === 'PUBLIC' && r.overload) && h.acl('R2', 'NAT_HOSTS')?.type === 'standard'; }, hint: 'ip nat pool PUBLIC 209.165.202.130 209.165.202.140 netmask 255.255.255.224 → ip nat inside source list NAT_HOSTS pool PUBLIC overload' },
      { text: 'Inside/outside interfaces set', fn: h => ['g0/0/0', 'g0/0/1', 'g0/0/2'].every(i => h.nat('R2', i) === 'inside') && h.nat('R2', 's0/1/0') === 'outside', hint: '' },
      { text: 'OutsidePC can browse WebSrv at 209.165.202.129', fn: h => h.svc('OutsidePC', 'http', '209.165.202.129'), hint: '' },
      { text: 'PC-A and PC-B can browse the internet', fn: h => h.svc('PC-A', 'http', '203.0.113.80') && h.svc('PC-B', 'http', '203.0.113.80'), hint: 'Does NAT_HOSTS match both LANs?' },
    ],
    solution: { R2: 'ip nat inside source static 192.168.30.254 209.165.202.129\nip access-list standard NAT_HOSTS\n permit 192.168.10.0 0.0.0.255\n permit 192.168.20.0 0.0.0.255\nip nat pool PUBLIC 209.165.202.130 209.165.202.140 netmask 255.255.255.224\nip nat inside source list NAT_HOSTS pool PUBLIC overload\ninterface g0/0/0\n ip nat inside\ninterface g0/0/1\n ip nat inside\ninterface g0/0/2\n ip nat inside\ninterface s0/1/0\n ip nat outside' },
  },
];
