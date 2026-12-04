import { A, n2ip } from './kit.js';

const intf = (n, ip, mask) => `interface ${n}\n ip address ${ip} ${mask}\n no shutdown`;
const host = (n, lines = '') => `hostname ${n}\nno ip domain-lookup\n${lines}`;

export const SWITCH_LABS = [
  // ---------------- VLANs + trunking ----------------
  {
    id: 'sw-vlans', title: 'Configure VLANs and Trunking', source: 'SRWE Modules 3–4', domain: '2', topic: 'VLANs & Trunking', kind: 'config', level: 1,
    summary: 'Create and name VLANs, assign access ports, and build an 802.1Q trunk with a management native VLAN.',
    devices: [
      { name: 'S1', kind: 'switch', x: 300, y: 120, config: host('S1') },
      { name: 'S2', kind: 'switch', x: 700, y: 120, config: host('S2') },
      { name: 'PC1', kind: 'pc', ip: '172.17.10.21', x: 120, y: 330 },
      { name: 'PC2', kind: 'pc', ip: '172.17.20.22', x: 300, y: 380 },
      { name: 'PC3', kind: 'pc', ip: '172.17.30.23', x: 460, y: 330 },
      { name: 'PC4', kind: 'pc', ip: '172.17.10.24', x: 560, y: 330 },
      { name: 'PC5', kind: 'pc', ip: '172.17.20.25', x: 720, y: 380 },
      { name: 'PC6', kind: 'pc', ip: '172.17.30.26', x: 880, y: 330 },
    ],
    links: [['S1', 'g0/1', 'S2', 'g0/1'], ['S1', 'f0/11', 'PC1', 'f0'], ['S1', 'f0/18', 'PC2', 'f0'], ['S1', 'f0/6', 'PC3', 'f0'], ['S2', 'f0/11', 'PC4', 'f0'], ['S2', 'f0/18', 'PC5', 'f0'], ['S2', 'f0/6', 'PC6', 'f0']],
    addressing: [A('S1', 'VLAN 99', '172.17.99.31', '255.255.255.0'), A('S2', 'VLAN 99', '172.17.99.32', '255.255.255.0'), A('PC1', 'S1 F0/11 · VLAN 10', '172.17.10.21', '255.255.255.0'), A('PC2', 'S1 F0/18 · VLAN 20', '172.17.20.22', '255.255.255.0'), A('PC3', 'S1 F0/6 · VLAN 30', '172.17.30.23', '255.255.255.0'), A('PC4', 'S2 F0/11 · VLAN 10', '172.17.10.24', '255.255.255.0'), A('PC5', 'S2 F0/18 · VLAN 20', '172.17.20.25', '255.255.255.0'), A('PC6', 'S2 F0/6 · VLAN 30', '172.17.30.26', '255.255.255.0')],
    tasks: `**On both switches:**
1. Create the VLANs: **10 Faculty**, **20 Students**, **30 Guest**, **99 Management** (\`vlan 10\` → \`name Faculty\` …).
2. Assign the access ports: F0/11 → VLAN 10, F0/18 → VLAN 20, F0/6 → VLAN 30. Use \`switchport mode access\` + \`switchport access vlan X\`.
3. Make G0/1 a static trunk (\`switchport mode trunk\`) with **native VLAN 99**.
4. Management: \`interface vlan 99\`. S1 = 172.17.99.31/24, S2 = 172.17.99.32/24.

**Verify:** \`show vlan brief\`, \`show interfaces trunk\`. PCs in the **same** VLAN can ping across the trunk (PC1→PC4, PC2→PC5, PC3→PC6). PCs in different VLANs can't, because there's no router.`,
    questions: [
      { q: 'Why does PC1 not reach PC2 even with the trunk up?', a: 'They are in different VLANs and subnets. Traffic between VLANs needs a Layer 3 device (router-on-a-stick or a multilayer switch).' },
      { q: 'What happens if the native VLAN differs on each end of a trunk?', a: 'Untagged frames leak between the two native VLANs, and CDP logs a "native VLAN mismatch" error. Always match the native VLAN on both ends.' },
      { q: 'Why change the native VLAN away from 1?', a: 'Security: it helps prevent VLAN-hopping (double-tagging) attacks, and it keeps user traffic off the default VLAN.' },
    ],
    checks: [
      { text: 'VLANs 10, 20, 30, 99 exist with the correct names on both switches', fn: h => ['S1', 'S2'].every(s => h.vlan(s, 10)?.name === 'Faculty' && h.vlan(s, 20)?.name === 'Students' && h.vlan(s, 30)?.name === 'Guest' && h.vlan(s, 99)?.name === 'Management'), hint: 'vlan 10 → name Faculty (names are case-sensitive)' },
      { text: 'Access ports are in the right VLANs', fn: h => ['S1', 'S2'].every(s => h.access(s, 'f0/11') === 10 && h.access(s, 'f0/18') === 20 && h.access(s, 'f0/6') === 30), hint: 'interface f0/11 → switchport mode access → switchport access vlan 10' },
      { text: 'G0/1 is trunking with native VLAN 99 on both ends', fn: h => h.trunk('S1', 'g0/1') && h.trunk('S2', 'g0/1') && h.dev('S1').ifaces['GigabitEthernet0/1'].sw.native === 99 && h.dev('S2').ifaces['GigabitEthernet0/1'].sw.native === 99 && h.dev('S1').ifaces['GigabitEthernet0/1'].sw.mode === 'trunk', hint: 'interface g0/1 → switchport mode trunk → switchport trunk native vlan 99' },
      { text: 'Same-VLAN pings work across the trunk', fn: h => h.ping('PC1', '172.17.10.24') && h.ping('PC2', '172.17.20.25') && h.ping('PC3', '172.17.30.26'), hint: '' },
      { text: 'S1 can ping S2 on VLAN 99', fn: h => h.ping('S1', '172.17.99.32'), hint: 'interface vlan 99 → ip address 172.17.99.31 255.255.255.0 → no shutdown' },
    ],
    solution: {
      S1: 'vlan 10\n name Faculty\nvlan 20\n name Students\nvlan 30\n name Guest\nvlan 99\n name Management\ninterface f0/11\n switchport mode access\n switchport access vlan 10\ninterface f0/18\n switchport mode access\n switchport access vlan 20\ninterface f0/6\n switchport mode access\n switchport access vlan 30\ninterface g0/1\n switchport mode trunk\n switchport trunk native vlan 99\ninterface vlan 99\n ip address 172.17.99.31 255.255.255.0\n no shutdown',
      S2: 'vlan 10\n name Faculty\nvlan 20\n name Students\nvlan 30\n name Guest\nvlan 99\n name Management\ninterface f0/11\n switchport mode access\n switchport access vlan 10\ninterface f0/18\n switchport mode access\n switchport access vlan 20\ninterface f0/6\n switchport mode access\n switchport access vlan 30\ninterface g0/1\n switchport mode trunk\n switchport trunk native vlan 99\ninterface vlan 99\n ip address 172.17.99.32 255.255.255.0\n no shutdown',
    },
  },

  // ---------------- Router-on-a-stick ----------------
  {
    id: 'sw-roas', title: 'Router-on-a-Stick Inter-VLAN Routing', source: 'SRWE 4.2.7', domain: '2', topic: 'VLANs & Trunking', kind: 'config', level: 2,
    summary: 'Route between VLANs with 802.1Q subinterfaces on one router port and a trunk to the switch.',
    devices: [
      { name: 'R1', kind: 'router', ports: 'isr4321', x: 500, y: 70, config: host('R1') },
      { name: 'S1', kind: 'switch', x: 500, y: 250, config: host('S1', 'vlan 10\n name Sales\nvlan 30\n name Marketing\ninterface f0/6\n switchport mode access\n switchport access vlan 10\ninterface f0/11\n switchport mode access\n switchport access vlan 30') },
      { name: 'PC1', kind: 'pc', ip: '192.168.10.10', gw: '192.168.10.1', x: 250, y: 420 },
      { name: 'PC3', kind: 'pc', ip: '192.168.30.10', gw: '192.168.30.1', x: 750, y: 420 },
    ],
    links: [['R1', 'g0/0/1', 'S1', 'g0/1'], ['S1', 'f0/6', 'PC1', 'f0'], ['S1', 'f0/11', 'PC3', 'f0']],
    addressing: [A('R1', 'G0/0/1.10', '192.168.10.1', '255.255.255.0'), A('R1', 'G0/0/1.30', '192.168.30.1', '255.255.255.0'), A('PC1', 'S1 F0/6 · VLAN 10', '192.168.10.10', '255.255.255.0', '192.168.10.1'), A('PC3', 'S1 F0/11 · VLAN 30', '192.168.30.10', '255.255.255.0', '192.168.30.1')],
    tasks: `VLANs 10 and 30 and their access ports are already set up on S1.

1. From PC1, \`ping 192.168.30.10\`. It fails: there's no inter-VLAN routing yet.
2. On **S1**, make G0/1 (toward R1) a trunk.
3. On **R1**, create a subinterface for each VLAN:
\`\`\`
interface g0/0/1.10
 encapsulation dot1Q 10
 ip address 192.168.10.1 255.255.255.0
\`\`\`
   Do the same for **.30** (VLAN 30, 192.168.30.1/24).
4. Enable the physical interface: \`interface g0/0/1\` → \`no shutdown\`.
5. Verify with \`show ip interface brief\` and \`show ip route\` on R1, \`show interfaces trunk\` on S1, then ping PC1 → PC3.`,
    questions: [
      { q: 'Why must encapsulation dot1Q come before the IP address on a subinterface?', a: 'IOS will not assign an IP to a LAN subinterface until it knows which VLAN tag it belongs to.' },
      { q: 'What is a drawback of router-on-a-stick?', a: 'All inter-VLAN traffic shares one physical link, so it can become a bottleneck. It is also a single point of failure.' },
    ],
    checks: [
      { text: 'S1 G0/1 is a trunk', fn: h => h.trunk('S1', 'g0/1'), hint: 'S1(config)# interface g0/1 → switchport mode trunk' },
      { text: 'G0/0/1.10 = dot1Q 10, 192.168.10.1/24', fn: h => h.dev('R1').ifaces['GigabitEthernet0/0/1.10']?.dot1q === 10 && h.ip('R1', 'GigabitEthernet0/0/1.10') === '192.168.10.1/24', hint: 'interface g0/0/1.10 → encapsulation dot1Q 10 → ip address 192.168.10.1 255.255.255.0' },
      { text: 'G0/0/1.30 = dot1Q 30, 192.168.30.1/24', fn: h => h.dev('R1').ifaces['GigabitEthernet0/0/1.30']?.dot1q === 30 && h.ip('R1', 'GigabitEthernet0/0/1.30') === '192.168.30.1/24', hint: '' },
      { text: 'G0/0/1 is up', fn: h => h.up('R1', 'g0/0/1'), hint: 'interface g0/0/1 → no shutdown' },
      { text: 'PC1 can ping PC3', fn: h => h.ping('PC1', '192.168.30.10'), hint: '' },
    ],
    solution: { S1: 'interface g0/1\n switchport mode trunk', R1: 'interface g0/0/1.10\n encapsulation dot1Q 10\n ip address 192.168.10.1 255.255.255.0\ninterface g0/0/1.30\n encapsulation dot1Q 30\n ip address 192.168.30.1 255.255.255.0\ninterface g0/0/1\n no shutdown' },
  },

  // ---------------- Port security ----------------
  {
    id: 'sw-portsec', title: 'Implement Port Security', source: 'SRWE 11.1.10', domain: '5', topic: 'Switch Security', kind: 'config', level: 2,
    summary: 'Lock ports to known MAC addresses with sticky learning, cause a violation, then recover the err-disabled port.',
    devices: [
      { name: 'S1', kind: 'switch', x: 500, y: 120, config: host('S1') },
      { name: 'PC1', kind: 'pc', ip: '172.16.1.10', x: 280, y: 360 },
      { name: 'PC2', kind: 'pc', ip: '172.16.1.20', x: 720, y: 360 },
    ],
    links: [['S1', 'f0/1', 'PC1', 'f0'], ['S1', 'f0/2', 'PC2', 'f0']],
    addressing: [A('PC1', 'S1 F0/1', '172.16.1.10', '255.255.255.0'), A('PC2', 'S1 F0/2', '172.16.1.20', '255.255.255.0')],
    tasks: `**Part 1: Secure F0/1 and F0/2**
1. \`interface range f0/1 - 2\`
2. \`switchport mode access\` (port security needs a static access port)
3. \`switchport port-security\`
4. \`switchport port-security maximum 1\`
5. \`switchport port-security mac-address sticky\`
6. \`switchport port-security violation shutdown\` (the default)

**Part 2: Disable unused ports.** \`interface range f0/3 - 24\` → \`shutdown\`

**Part 3: Test**
1. Check \`show port-security interface f0/1\` and \`show running-config\`. The sticky MAC appears in the config.
2. Click **Replace PC1 with a rogue laptop**. F0/1 goes **err-disabled**. Check \`show interfaces status\` and \`show port-security\`.
3. Click **Reconnect PC1**, then recover the port: \`shutdown\` → \`no shutdown\` on F0/1.
4. PC1 can ping PC2 again.`,
    questions: [
      { q: 'What are the three violation modes?', a: 'protect: drop silently. restrict: drop, log and count the violation. shutdown: err-disable the port (the default).' },
      { q: 'How do you recover an err-disabled port?', a: '"shutdown" then "no shutdown" on the interface, after removing the cause. Or configure errdisable recovery.' },
      { q: 'What does "sticky" do?', a: 'Dynamically learned MACs are added to the running-config, so after saving they survive a reload.' },
    ],
    actions: [
      { label: 'Replace PC1 with a rogue laptop', fn: net => { const nic = net.devs.PC1.ifaces.FastEthernet0; net.devs.PC1.origMac ||= nic.mac; nic.mac = '00d0.ba5e.bad1'; return 'A rogue laptop (MAC 00d0.ba5e.bad1) is now plugged into S1 F0/1'; } },
      { label: 'Reconnect PC1', fn: net => { const nic = net.devs.PC1.ifaces.FastEthernet0; if (net.devs.PC1.origMac) nic.mac = net.devs.PC1.origMac; return 'PC1 is plugged back into S1 F0/1'; } },
    ],
    checks: [
      { text: 'F0/1–2: access, port-security on, max 1, sticky, violation shutdown', fn: h => ['f0/1', 'f0/2'].every(p => { const sw = h.dev('S1').ifaces[p === 'f0/1' ? 'FastEthernet0/1' : 'FastEthernet0/2'].sw; return sw.mode === 'access' && sw.ps.on && sw.ps.max === 1 && sw.ps.sticky && sw.ps.violation === 'shutdown'; }), hint: 'interface range f0/1 - 2 → switchport mode access → switchport port-security …' },
      { text: 'Sticky MACs learned on both ports', fn: h => h.dev('S1').ifaces['FastEthernet0/1'].sw.ps.macs.length === 1 && h.dev('S1').ifaces['FastEthernet0/2'].sw.ps.macs.length === 1, hint: 'Sticky learning happens as soon as the port is secured and up.' },
      { text: 'Unused ports F0/3–F0/24 are shut down', fn: h => Array.from({ length: 22 }, (_, k) => `FastEthernet0/${k + 3}`).every(p => h.dev('S1').ifaces[p].shutdown), hint: 'interface range f0/3 - 24 → shutdown' },
      { text: 'A violation was triggered (and counted) on F0/1', fn: h => (h.dev('S1').ifaces['FastEthernet0/1'].sw.ps.violations || 0) > 0, hint: 'Use the "Replace PC1 with a rogue laptop" button.' },
      { text: 'F0/1 recovered: PC1 can ping PC2', fn: h => !h.dev('S1').ifaces['FastEthernet0/1'].errdisabled && h.ping('PC1', '172.16.1.20'), hint: 'Reconnect PC1, then shutdown / no shutdown on F0/1.' },
    ],
    solution: { S1: 'interface range f0/1 - 2\n switchport mode access\n switchport port-security\n switchport port-security maximum 1\n switchport port-security mac-address sticky\n switchport port-security violation shutdown\ninterface range f0/3 - 24\n shutdown\n! action 0  (click "Replace PC1 with a rogue laptop")\n! action 1  (click "Reconnect PC1")\ninterface f0/1\n shutdown\n no shutdown' },
  },

  // ---------------- DHCPv4 ----------------
  {
    id: 'sw-dhcp', title: 'Configure DHCPv4 Server and Relay', source: 'SRWE 7.4.1', domain: '4', topic: 'DHCP', kind: 'config', level: 2,
    summary: 'Make R1 a DHCP server for two LANs, and relay requests from the remote LAN with ip helper-address.',
    devices: [
      { name: 'R1', kind: 'router', ports: 'isr4321', x: 320, y: 120, config: host('R1', [intf('g0/0/0', '192.168.10.1', '255.255.255.0'), intf('s0/1/0', '10.1.1.1', '255.255.255.252')].join('\n') + '\nrouter ospf 1\n network 0.0.0.0 255.255.255.255 area 0') },
      { name: 'R2', kind: 'router', ports: 'isr4321', x: 680, y: 120, config: host('R2', [intf('g0/0/0', '192.168.20.1', '255.255.255.0'), intf('s0/1/0', '10.1.1.2', '255.255.255.252')].join('\n') + '\nrouter ospf 1\n network 0.0.0.0 255.255.255.255 area 0') },
      { name: 'S1', kind: 'switch', x: 320, y: 290, config: host('S1') },
      { name: 'PC1', kind: 'pc', x: 200, y: 430 },
      { name: 'PC2', kind: 'pc', x: 440, y: 430 },
      { name: 'PC3', kind: 'pc', x: 680, y: 380 },
    ],
    links: [['R1', 's0/1/0', 'R2', 's0/1/0'], ['R1', 'g0/0/0', 'S1', 'g0/1'], ['S1', 'f0/1', 'PC1', 'f0'], ['S1', 'f0/2', 'PC2', 'f0'], ['R2', 'g0/0/0', 'PC3', 'f0']],
    addressing: [A('R1', 'G0/0/0', '192.168.10.1', '/24'), A('R1', 'S0/1/0', '10.1.1.1', '/30'), A('R2', 'G0/0/0', '192.168.20.1', '/24'), A('R2', 'S0/1/0', '10.1.1.2', '/30'), A('PC1–PC3', 'NIC', 'DHCP', '', 'DHCP')],
    tasks: `R1 is the DHCP server for **both** LANs. R2 relays requests from its LAN.

**On R1:**
1. Exclude the first ten addresses of each LAN: \`ip dhcp excluded-address 192.168.10.1 192.168.10.10\`, and the same for 192.168.20.x.
2. Pool **LAN10**: network 192.168.10.0/24, default-router 192.168.10.1, dns-server 192.168.10.254.
3. Pool **LAN20**: network 192.168.20.0/24, default-router 192.168.20.1, dns-server 192.168.10.254.

**On R2:**
4. On G0/0/0: \`ip helper-address 10.1.1.1\` (relay DHCP broadcasts to R1 as unicast).

**Verify:** on each PC run \`ipconfig /renew\`, then \`ipconfig /all\`. On R1: \`show ip dhcp binding\`. PC1 should get **192.168.10.11** and PC3 **192.168.20.11**. Finally, ping between the LANs.`,
    questions: [
      { q: 'Why is a relay needed for PC3?', a: 'DHCP Discover is a broadcast, and routers do not forward broadcasts. ip helper-address makes R2 forward it to R1 as a unicast.' },
      { q: 'What are the four DHCP messages, in order?', a: 'DORA: Discover, Offer, Request, Acknowledgment.' },
    ],
    checks: [
      { text: 'Excluded ranges .1–.10 on both LANs', fn: h => { const ex = h.dev('R1').dhcp.excluded; return ex.some(([l, hi]) => l === 0xC0A80A01 && hi === 0xC0A80A0A) && ex.some(([l, hi]) => l === 0xC0A81401 && hi === 0xC0A8140A); }, hint: 'ip dhcp excluded-address 192.168.10.1 192.168.10.10' },
      { text: 'Pools LAN10 and LAN20 have network, gateway and DNS', fn: h => { const p = h.dev('R1').dhcp.pools; return p.LAN10?.net === 0xC0A80A00 && p.LAN10.gw === 0xC0A80A01 && p.LAN10.dns === 0xC0A80AFE && p.LAN20?.net === 0xC0A81400 && p.LAN20.gw === 0xC0A81401 && p.LAN20.dns === 0xC0A80AFE; }, hint: 'ip dhcp pool LAN10 → network 192.168.10.0 255.255.255.0 → default-router 192.168.10.1 → dns-server 192.168.10.254' },
      { text: 'R2 relays to R1', fn: h => h.dev('R2').ifaces['GigabitEthernet0/0/0'].helpers.includes(0x0A010101), hint: 'R2(config)# interface g0/0/0 → ip helper-address 10.1.1.1' },
      { text: 'All three PCs leased addresses', fn: h => ['PC1', 'PC2', 'PC3'].every(p => h.dev(p).ifaces.FastEthernet0.ip != null), hint: 'ipconfig /renew on each PC' },
      { text: 'PC1 can ping PC3 using leased addresses', fn: h => { const ip = h.dev('PC3').ifaces.FastEthernet0.ip; return ip != null && h.dev('PC1').ifaces.FastEthernet0.ip != null && h.ping('PC1', n2ip(ip)); }, hint: '' },
    ],
    solution: {
      R1: 'ip dhcp excluded-address 192.168.10.1 192.168.10.10\nip dhcp excluded-address 192.168.20.1 192.168.20.10\nip dhcp pool LAN10\n network 192.168.10.0 255.255.255.0\n default-router 192.168.10.1\n dns-server 192.168.10.254\nip dhcp pool LAN20\n network 192.168.20.0 255.255.255.0\n default-router 192.168.20.1\n dns-server 192.168.10.254',
      R2: 'interface g0/0/0\n ip helper-address 10.1.1.1',
      PC1: 'ipconfig /renew', PC2: 'ipconfig /renew', PC3: 'ipconfig /renew',
    },
  },

  // ---------------- SSH + device hardening ----------------
  {
    id: 'sec-ssh', title: 'Secure Device Access with SSH', source: 'SRWE Modules 1 & 10', domain: '5', topic: 'Device Security', kind: 'config', level: 2,
    summary: 'Harden a router: enable secret, console login, encrypted passwords, banner, local user, RSA keys and SSH-only VTY.',
    devices: [
      { name: 'R1', kind: 'router', ports: 'isr4321', x: 500, y: 100, config: 'hostname Router\nno ip domain-lookup\n' + intf('g0/0/0', '192.168.1.1', '255.255.255.0') },
      { name: 'S1', kind: 'switch', x: 500, y: 260, config: host('S1') },
      { name: 'Admin', kind: 'pc', ip: '192.168.1.10', gw: '192.168.1.1', x: 300, y: 420 },
      { name: 'User', kind: 'pc', ip: '192.168.1.20', gw: '192.168.1.1', x: 700, y: 420 },
    ],
    links: [['R1', 'g0/0/0', 'S1', 'g0/1'], ['S1', 'f0/1', 'Admin', 'f0'], ['S1', 'f0/2', 'User', 'f0']],
    addressing: [A('R1', 'G0/0/0', '192.168.1.1', '255.255.255.0'), A('Admin', 'NIC', '192.168.1.10', '255.255.255.0', '192.168.1.1'), A('User', 'NIC', '192.168.1.20', '255.255.255.0', '192.168.1.1')],
    tasks: `Secure the router (its hostname is currently "Router"):
1. Hostname **R1**.
2. \`enable secret class\`
3. Console: password **cisco** + \`login\`
4. \`service password-encryption\`
5. A MOTD banner, e.g. \`banner motd #Authorized access only!#\`
6. Domain name **ccna-lab.com**, local user **admin** with secret **Admin123**.
7. \`crypto key generate rsa\`, 1024 bits (at least 768 is needed for SSH v2), then \`ip ssh version 2\`.
8. VTY 0 4: \`login local\` and \`transport input ssh\` (no Telnet).
9. Save the config.

**Test:** from Admin, \`ssh -l admin 192.168.1.1\` works. \`telnet 192.168.1.1\` is refused.`,
    questions: [
      { q: 'Why does crypto key generate rsa fail on a fresh router?', a: 'It needs a hostname other than the default "Router" and an ip domain-name, which together form the key name.' },
      { q: 'enable secret vs enable password?', a: 'enable secret is stored as an MD5/scrypt hash. enable password is plaintext (or weak type 7 with service password-encryption). If both are set, the secret is used.' },
      { q: 'Why prefer SSH over Telnet?', a: 'SSH encrypts the session, including the credentials. Telnet sends everything in clear text.' },
    ],
    checks: [
      { text: 'Hostname R1, enable secret set', fn: h => h.dev('R1').hostname === 'R1' && h.dev('R1').enableSecret === 'class', hint: 'hostname R1 / enable secret class' },
      { text: 'Console: password + login; passwords encrypted', fn: h => h.dev('R1').lines.con.password === 'cisco' && h.dev('R1').lines.con.login === 'pw' && h.dev('R1').servicePwEnc, hint: 'line con 0 → password cisco → login; service password-encryption' },
      { text: 'Banner MOTD configured', fn: h => !!h.dev('R1').banner, hint: 'banner motd #Authorized access only!#' },
      { text: 'Domain name, user admin, RSA ≥ 768 bits, SSH v2', fn: h => { const d = h.dev('R1'); return d.domainName === 'ccna-lab.com' && d.users.admin?.secret === 'Admin123' && d.rsa >= 768 && d.sshVer === 2; }, hint: 'ip domain-name ccna-lab.com / username admin secret Admin123 / crypto key generate rsa (1024) / ip ssh version 2' },
      { text: 'VTY uses local login, SSH only', fn: h => { const v = h.dev('R1').lines.vty; return v.login === 'local' && v.transport?.join() === 'ssh'; }, hint: 'line vty 0 4 → login local → transport input ssh' },
      { text: 'Admin can SSH in; Telnet is refused', fn: h => h.svc('Admin', 'ssh', '192.168.1.1') && !h.svc('Admin', 'telnet', '192.168.1.1'), hint: '' },
      { text: 'Configuration saved', fn: h => h.saved('R1'), hint: 'copy running-config startup-config' },
    ],
    solution: { R1: 'hostname R1\nenable secret class\nline con 0\n password cisco\n login\nservice password-encryption\nbanner motd #Authorized access only!#\nip domain-name ccna-lab.com\nusername admin secret Admin123\ncrypto key generate rsa\n1024\nip ssh version 2\nline vty 0 4\n login local\n transport input ssh\nend\nwrite', Admin: 'ssh -l admin 192.168.1.1' },
  },

  // ---------------- Static + floating static ----------------
  {
    id: 'rt-static', title: 'Static and Floating Static Routes', source: 'SRWE Modules 14–16', domain: '3', topic: 'Static Routing', kind: 'config', level: 2,
    summary: 'Configure static routes over a primary link, a floating static backup with a higher AD, and test failover.',
    devices: [
      { name: 'R1', kind: 'router', ports: 'isr4321', x: 300, y: 150, config: host('R1', [intf('g0/0/0', '192.168.1.1', '255.255.255.0'), intf('g0/0/1', '10.0.0.1', '255.255.255.252'), intf('s0/1/0', '10.0.0.5', '255.255.255.252')].join('\n')) },
      { name: 'R2', kind: 'router', ports: 'isr4321', x: 700, y: 150, config: host('R2', [intf('g0/0/0', '192.168.2.1', '255.255.255.0'), intf('g0/0/1', '10.0.0.2', '255.255.255.252'), intf('s0/1/0', '10.0.0.6', '255.255.255.252')].join('\n')) },
      { name: 'PC1', kind: 'pc', ip: '192.168.1.10', gw: '192.168.1.1', x: 120, y: 380 },
      { name: 'PC2', kind: 'pc', ip: '192.168.2.10', gw: '192.168.2.1', x: 880, y: 380 },
    ],
    links: [['R1', 'g0/0/1', 'R2', 'g0/0/1'], ['R1', 's0/1/0', 'R2', 's0/1/0'], ['R1', 'g0/0/0', 'PC1', 'f0'], ['R2', 'g0/0/0', 'PC2', 'f0']],
    addressing: [A('R1', 'G0/0/0', '192.168.1.1', '/24'), A('R1', 'G0/0/1 (primary)', '10.0.0.1', '/30'), A('R1', 'S0/1/0 (backup)', '10.0.0.5', '/30'), A('R2', 'G0/0/0', '192.168.2.1', '/24'), A('R2', 'G0/0/1 (primary)', '10.0.0.2', '/30'), A('R2', 'S0/1/0 (backup)', '10.0.0.6', '/30')],
    tasks: `1. **R1:** a static route to 192.168.2.0/24 with next hop **10.0.0.2** (the primary Gigabit link).
2. **R1:** a *floating* static route to the same network via **10.0.0.6** (the serial backup) with administrative distance **5**.
3. Do the same on **R2** toward 192.168.1.0/24 (primary next hop 10.0.0.1, backup 10.0.0.5 with AD 5).
4. Check \`show ip route static\`: only the primary route is installed.
5. Click **Cut the primary cable**, then check the routing table again. The floating route takes over. Ping PC1 → PC2.
6. Click **Repair the primary cable**.`,
    questions: [
      { q: 'Why does the floating route not appear in the routing table at first?', a: 'Its AD (5) is worse than the primary static route (1). Only the best route for a prefix is installed. The floating one appears when the primary is removed.' },
      { q: 'Default AD of: connected, static, OSPF, EIGRP, RIP?', a: '0, 1, 110, 90 (internal), 120.' },
    ],
    actions: [
      { label: 'Cut the primary cable', fn: net => { const a = net.devs.R1.ifaces['GigabitEthernet0/0/1'], b = net.devs.R2.ifaces['GigabitEthernet0/0/1']; if (a.link) { net._cut = [a.link, b.link]; a.link = null; b.link = null; net.links = net.links.filter(l => !(l[0] === 'R1' && l[1] === 'GigabitEthernet0/0/1')); } return 'The Gigabit cable between R1 and R2 is unplugged'; } },
      { label: 'Repair the primary cable', fn: net => { const a = net.devs.R1.ifaces['GigabitEthernet0/0/1']; if (!a.link) net.link('R1', 'GigabitEthernet0/0/1', 'R2', 'GigabitEthernet0/0/1'); return 'The Gigabit cable between R1 and R2 is plugged back in'; } },
    ],
    checks: [
      { text: 'R1 primary static via 10.0.0.2 (AD 1)', fn: h => h.dev('R1').routes.some(r => r.net === 0xC0A80200 && r.len === 24 && r.nh === 0x0A000002 && r.ad === 1), hint: 'ip route 192.168.2.0 255.255.255.0 10.0.0.2' },
      { text: 'R1 floating static via 10.0.0.6 (AD 5)', fn: h => h.dev('R1').routes.some(r => r.net === 0xC0A80200 && r.len === 24 && r.nh === 0x0A000006 && r.ad === 5), hint: 'ip route 192.168.2.0 255.255.255.0 10.0.0.6 5' },
      { text: 'R2 primary + floating static toward 192.168.1.0/24', fn: h => h.dev('R2').routes.some(r => r.net === 0xC0A80100 && r.nh === 0x0A000001 && r.ad === 1) && h.dev('R2').routes.some(r => r.net === 0xC0A80100 && r.nh === 0x0A000005 && r.ad === 5), hint: '' },
      { text: 'PC1 can ping PC2', fn: h => h.ping('PC1', '192.168.2.10'), hint: '' },
    ],
    solution: { R1: 'ip route 192.168.2.0 255.255.255.0 10.0.0.2\nip route 192.168.2.0 255.255.255.0 10.0.0.6 5', R2: 'ip route 192.168.1.0 255.255.255.0 10.0.0.1\nip route 192.168.1.0 255.255.255.0 10.0.0.5 5' },
  },

  // ---------------- EtherChannel ----------------
  {
    id: 'sw-etherchannel', title: 'Configure EtherChannel (LACP)', source: 'SRWE 6.2.4', domain: '2', topic: 'EtherChannel', kind: 'config', level: 2,
    summary: 'Bundle two links between switches with LACP and trunk the Port-channel.',
    devices: [
      { name: 'S1', kind: 'switch', x: 300, y: 150, config: host('S1', 'vlan 10\n name Staff\ninterface f0/10\n switchport mode access\n switchport access vlan 10') },
      { name: 'S2', kind: 'switch', x: 700, y: 150, config: host('S2', 'vlan 10\n name Staff\ninterface f0/10\n switchport mode access\n switchport access vlan 10') },
      { name: 'PC1', kind: 'pc', ip: '10.10.10.1', x: 300, y: 400 },
      { name: 'PC2', kind: 'pc', ip: '10.10.10.2', x: 700, y: 400 },
    ],
    links: [['S1', 'f0/1', 'S2', 'f0/1'], ['S1', 'f0/2', 'S2', 'f0/2'], ['S1', 'f0/10', 'PC1', 'f0'], ['S2', 'f0/10', 'PC2', 'f0']],
    addressing: [A('PC1', 'S1 F0/10 · VLAN 10', '10.10.10.1', '255.255.255.0'), A('PC2', 'S2 F0/10 · VLAN 10', '10.10.10.2', '255.255.255.0')],
    tasks: `S1 and S2 are joined by F0/1 and F0/2. Bundle them into **Port-channel 1** with **LACP**:
1. **S1:** \`interface range f0/1 - 2\` → \`channel-group 1 mode active\`
2. **S2:** \`interface range f0/1 - 2\` → \`channel-group 1 mode passive\`
3. On both switches: \`interface port-channel 1\` → \`switchport mode trunk\`
4. Verify with \`show etherchannel summary\` (look for **SU** and **P** flags) and \`show interfaces trunk\`.
5. PC1 (VLAN 10) can ping PC2 (VLAN 10) across the bundle.`,
    questions: [
      { q: 'Which LACP mode combinations form a channel?', a: 'active + active, and active + passive. passive + passive does not, because neither side starts negotiation.' },
      { q: 'PAgP equivalents?', a: 'desirable (initiates) and auto (responds). desirable + desirable and desirable + auto form a channel; auto + auto does not.' },
      { q: 'Name two settings that must match on all member ports.', a: 'Speed/duplex, switchport mode (access/trunk), access VLAN or allowed VLANs and native VLAN.' },
    ],
    checks: [
      { text: 'F0/1–2 in channel-group 1 on both switches (LACP)', fn: h => ['S1', 'S2'].every(s => ['FastEthernet0/1', 'FastEthernet0/2'].every(p => h.dev(s).ifaces[p].sw.channel?.group === 1 && ['active', 'passive'].includes(h.dev(s).ifaces[p].sw.channel.mode))), hint: 'interface range f0/1 - 2 → channel-group 1 mode active (S1) / passive (S2)' },
      { text: 'Port-channel 1 is up on both switches', fn: h => h.up('S1', 'Port-channel1') && h.up('S2', 'Port-channel1'), hint: 'passive + passive never forms a channel. One side must be active.' },
      { text: 'Port-channel 1 is trunking', fn: h => h.dev('S1').ifaces['Port-channel1']?.sw.mode === 'trunk' && h.trunk('S1', 'f0/1'), hint: 'interface port-channel 1 → switchport mode trunk' },
      { text: 'PC1 can ping PC2', fn: h => h.ping('PC1', '10.10.10.2'), hint: 'VLAN 10 must cross the trunk.' },
    ],
    solution: { S1: 'interface range f0/1 - 2\n channel-group 1 mode active\ninterface port-channel 1\n switchport mode trunk', S2: 'interface range f0/1 - 2\n channel-group 1 mode passive\ninterface port-channel 1\n switchport mode trunk' },
  },
];
