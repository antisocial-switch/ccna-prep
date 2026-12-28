import { A } from './kit.js';

const intf = (n, ip, mask) => `interface ${n}\n ip address ${ip} ${mask}\n no shutdown`;
const host = (n, lines) => `hostname ${n}\nno ip domain-lookup\n${lines}`;
const ospfAll = 'router ospf 1\n network 0.0.0.0 255.255.255.255 area 0';

export const ACL_LABS = [
  // ---------------- 5.1.8 ----------------
  {
    id: 'acl-std-numbered', title: 'Configure Numbered Standard IPv4 ACLs', source: 'NetAcad 5.1.8', domain: '5', topic: 'ACLs', kind: 'config', level: 1,
    summary: 'Write two numbered standard ACLs and place them close to the destination, as standard ACLs should be.',
    devices: [
      { name: 'R1', kind: 'router', ports: ['g0/0', 'g0/1', 's0/0/0', 's0/0/1'], x: 200, y: 110, config: host('R1', [intf('g0/0', '192.168.10.1', '255.255.255.0'), intf('g0/1', '192.168.11.1', '255.255.255.0'), intf('s0/0/0', '10.1.1.1', '255.255.255.252'), intf('s0/0/1', '10.3.3.1', '255.255.255.252'), ospfAll].join('\n')) },
      { name: 'R2', kind: 'router', ports: ['g0/0', 's0/0/0', 's0/0/1'], x: 560, y: 110, config: host('R2', [intf('g0/0', '192.168.20.1', '255.255.255.0'), intf('s0/0/0', '10.1.1.2', '255.255.255.252'), intf('s0/0/1', '10.2.2.1', '255.255.255.252'), ospfAll].join('\n')) },
      { name: 'R3', kind: 'router', ports: ['g0/0', 's0/0/0', 's0/0/1'], x: 380, y: 330, config: host('R3', [intf('g0/0', '192.168.30.1', '255.255.255.0'), intf('s0/0/0', '10.3.3.2', '255.255.255.252'), intf('s0/0/1', '10.2.2.2', '255.255.255.252'), ospfAll].join('\n')) },
      { name: 'PC1', kind: 'pc', ip: '192.168.10.10', gw: '192.168.10.1', x: 60, y: 40 },
      { name: 'PC2', kind: 'pc', ip: '192.168.11.10', gw: '192.168.11.1', x: 60, y: 250 },
      { name: 'WebServer', kind: 'server', ip: '192.168.20.254', gw: '192.168.20.1', x: 820, y: 110, services: ['http'] },
      { name: 'PC3', kind: 'pc', ip: '192.168.30.10', gw: '192.168.30.1', x: 380, y: 470 },
    ],
    links: [['R1', 's0/0/0', 'R2', 's0/0/0'], ['R1', 's0/0/1', 'R3', 's0/0/0'], ['R2', 's0/0/1', 'R3', 's0/0/1'], ['R1', 'g0/0', 'PC1', 'f0'], ['R1', 'g0/1', 'PC2', 'f0'], ['R2', 'g0/0', 'WebServer', 'f0'], ['R3', 'g0/0', 'PC3', 'f0']],
    addressing: [A('R1', 'G0/0', '192.168.10.1', '255.255.255.0'), A('R1', 'G0/1', '192.168.11.1', '255.255.255.0'), A('R1', 'S0/0/0', '10.1.1.1', '255.255.255.252'), A('R1', 'S0/0/1', '10.3.3.1', '255.255.255.252'), A('R2', 'G0/0', '192.168.20.1', '255.255.255.0'), A('R2', 'S0/0/0', '10.1.1.2', '255.255.255.252'), A('R2', 'S0/0/1', '10.2.2.1', '255.255.255.252'), A('R3', 'G0/0', '192.168.30.1', '255.255.255.0'), A('R3', 'S0/0/0', '10.3.3.2', '255.255.255.252'), A('R3', 'S0/0/1', '10.2.2.2', '255.255.255.252'), A('PC1', 'NIC', '192.168.10.10', '255.255.255.0', '192.168.10.1'), A('PC2', 'NIC', '192.168.11.10', '255.255.255.0', '192.168.11.1'), A('PC3', 'NIC', '192.168.30.10', '255.255.255.0', '192.168.30.1'), A('WebServer', 'NIC', '192.168.20.254', '255.255.255.0', '192.168.20.1')],
    tasks: `Routing is already working (OSPF in this version; the original activity uses EIGRP). Start by checking that every PC can ping every other device.

**Policy on R2:** the 192.168.11.0/24 network must not reach the **WebServer** (192.168.20.0/24). All other traffic is allowed.
1. \`access-list 1 deny 192.168.11.0 0.0.0.255\`, then \`access-list 1 permit any\`
2. Review it with \`show access-lists\`.
3. Apply it **outbound** on R2 G0/0: \`ip access-group 1 out\`

**Policy on R3:** 192.168.10.0/24 must not reach 192.168.30.0/24. All other traffic is allowed.
1. Create ACL 1 on R3 (deny 192.168.10.0/24, then permit any) and apply it **out** on G0/0.

**Verify:**
- PC1 → PC2 ✔
- PC1 → WebServer ✔
- PC2 → WebServer ✘
- PC1 → PC3 ✘
- PC2 → PC3 ✔
- PC3 → WebServer ✔

Then check the match counters with \`show access-lists\`.`,
    questions: [
      { q: 'Why are these standard ACLs placed close to the destination?', a: 'Standard ACLs only check the source address. Placed near the source, they would also block that source from every other destination.' },
      { q: 'What happens to traffic that matches no ACL statement?', a: 'It is dropped by the implicit "deny any" at the end of every ACL. That is why "permit any" is needed.' },
    ],
    checks: [
      { text: 'R2 ACL 1 = deny 192.168.11.0 0.0.0.255, permit any', fn: h => h.aclIs('R2', '1', ['deny 192.168.11.0 0.0.0.255', 'permit any']), hint: 'access-list 1 deny 192.168.11.0 0.0.0.255 / access-list 1 permit any' },
      { text: 'R2 ACL 1 applied outbound on G0/0', fn: h => h.aclOn('R2', 'g0/0', 'out') === '1', hint: 'interface g0/0 → ip access-group 1 out' },
      { text: 'R3 ACL 1 = deny 192.168.10.0 0.0.0.255, permit any (out G0/0)', fn: h => h.aclIs('R3', '1', ['deny 192.168.10.0 0.0.0.255', 'permit any']) && h.aclOn('R3', 'g0/0', 'out') === '1', hint: 'Same pattern on R3, applied out on g0/0.' },
      { text: 'Blocked: PC2 → WebServer and PC1 → PC3', fn: h => !h.ping('PC2', '192.168.20.254') && !h.ping('PC1', '192.168.30.10'), hint: '' },
      { text: 'Allowed: PC1 → WebServer, PC2 → PC3, PC3 → WebServer, PC1 → PC2', fn: h => h.ping('PC1', '192.168.20.254') && h.ping('PC2', '192.168.30.10') && h.ping('PC3', '192.168.20.254') && h.ping('PC1', '192.168.11.10'), hint: 'Did you forget "permit any"?' },
    ],
    solution: { R2: 'access-list 1 deny 192.168.11.0 0.0.0.255\naccess-list 1 permit any\ninterface g0/0\n ip access-group 1 out', R3: 'access-list 1 deny 192.168.10.0 0.0.0.255\naccess-list 1 permit any\ninterface g0/0\n ip access-group 1 out' },
  },

  // ---------------- 5.1.9 ----------------
  {
    id: 'acl-std-named', title: 'Configure Named Standard IPv4 ACLs', source: 'NetAcad 5.1.9', domain: '5', topic: 'ACLs', kind: 'config', level: 1,
    summary: 'Protect a file server so only the web manager and the web server can reach it, using a named standard ACL.',
    devices: [
      { name: 'R1', kind: 'router', ports: ['f0/0', 'f0/1', 'e0/0/0', 'e0/1/0'], model: '1841', x: 480, y: 200, config: host('R1', [intf('f0/0', '192.168.100.1', '255.255.255.0'), intf('f0/1', '192.168.200.1', '255.255.255.0'), intf('e0/0/0', '192.168.10.1', '255.255.255.0'), intf('e0/1/0', '192.168.20.1', '255.255.255.0')].join('\n')) },
      { name: 'WebServer', kind: 'server', ip: '192.168.100.100', gw: '192.168.100.1', x: 280, y: 60, services: ['http'] },
      { name: 'FileServer', kind: 'server', ip: '192.168.200.100', gw: '192.168.200.1', x: 700, y: 60, services: ['ftp'] },
      { name: 'S1', kind: 'switch', x: 720, y: 330, config: 'hostname S1' },
      { name: 'PC0', kind: 'pc', ip: '192.168.20.3', gw: '192.168.20.1', x: 620, y: 460 },
      { name: 'PC1', kind: 'pc', ip: '192.168.20.4', gw: '192.168.20.1', x: 860, y: 460 },
      { name: 'PC2', kind: 'pc', ip: '192.168.10.3', gw: '192.168.10.1', x: 220, y: 380 },
    ],
    links: [['R1', 'f0/0', 'WebServer', 'f0'], ['R1', 'f0/1', 'FileServer', 'f0'], ['R1', 'e0/0/0', 'PC2', 'f0'], ['R1', 'e0/1/0', 'S1', 'g0/1'], ['S1', 'f0/1', 'PC0', 'f0'], ['S1', 'f0/2', 'PC1', 'f0']],
    addressing: [A('R1', 'F0/0', '192.168.100.1', '255.255.255.0'), A('R1', 'F0/1', '192.168.200.1', '255.255.255.0'), A('R1', 'E0/0/0', '192.168.10.1', '255.255.255.0'), A('R1', 'E0/1/0', '192.168.20.1', '255.255.255.0'), A('File Server', 'NIC', '192.168.200.100', '255.255.255.0', '192.168.200.1'), A('Web Server', 'NIC', '192.168.100.100', '255.255.255.0', '192.168.100.1'), A('PC0', 'NIC', '192.168.20.3', '255.255.255.0', '192.168.20.1'), A('PC1', 'NIC', '192.168.20.4', '255.255.255.0', '192.168.20.1'), A('PC2', 'NIC', '192.168.10.3', '255.255.255.0', '192.168.10.1')],
    tasks: `Only **PC1** (the web manager) and the **Web Server** may reach the **File Server**. All other traffic to the File Server is denied.

1. Check that every PC can ping both servers.
2. On R1, create the ACL. The name is case-sensitive, and the order matters:
\`\`\`
ip access-list standard File_Server_Restrictions
 permit host 192.168.20.4
 permit host 192.168.100.100
 deny any
\`\`\`
3. Check it with \`show access-lists\`.
4. Apply it **outbound on F0/1**, the interface facing the File Server.
5. Save the configuration.
6. Verify: every PC can still ping the Web Server, but only PC1 and the Web Server can ping the File Server.`,
    checks: [
      { text: 'ACL File_Server_Restrictions has the 3 statements in order', fn: h => h.acl('R1', 'File_Server_Restrictions')?.type === 'standard' && h.aclIs('R1', 'File_Server_Restrictions', ['permit host 192.168.20.4', 'permit host 192.168.100.100', 'deny any']), hint: 'ip access-list standard File_Server_Restrictions (the name is case-sensitive)' },
      { text: 'Applied outbound on F0/1', fn: h => h.aclOn('R1', 'f0/1', 'out') === 'File_Server_Restrictions', hint: 'interface f0/1 → ip access-group File_Server_Restrictions out' },
      { text: 'PC1 and the Web Server can reach the File Server', fn: h => h.ping('PC1', '192.168.200.100') && h.ping('WebServer', '192.168.200.100'), hint: '' },
      { text: 'PC0 and PC2 cannot reach the File Server', fn: h => !h.ping('PC0', '192.168.200.100') && !h.ping('PC2', '192.168.200.100'), hint: '' },
      { text: 'All PCs can still reach the Web Server', fn: h => ['PC0', 'PC1', 'PC2'].every(p => h.ping(p, '192.168.100.100')), hint: 'Is the ACL on the wrong interface?' },
      { text: 'Configuration saved', fn: h => h.saved('R1'), hint: 'copy running-config startup-config (or write)' },
    ],
    solution: { R1: 'ip access-list standard File_Server_Restrictions\n permit host 192.168.20.4\n permit host 192.168.100.100\n deny any\ninterface f0/1\n ip access-group File_Server_Restrictions out\nend\nwrite' },
  },

  // ---------------- 5.4.12 ----------------
  {
    id: 'acl-ext-1', title: 'Configure Extended ACLs – Scenario 1', source: 'NetAcad 5.4.12', domain: '5', topic: 'ACLs', kind: 'config', level: 2,
    summary: 'PC1 gets FTP only and PC2 gets web only. Both can ping the server but not each other. Uses a numbered and a named extended ACL.',
    devices: [
      { name: 'R1', kind: 'router', ports: ['g0/0', 'g0/1', 'g0/2'], model: '2911', x: 500, y: 120, config: host('R1', [intf('g0/0', '172.22.34.65', '255.255.255.224'), intf('g0/1', '172.22.34.97', '255.255.255.240'), intf('g0/2', '172.22.34.1', '255.255.255.192')].join('\n')) },
      { name: 'Server', kind: 'server', ip: '172.22.34.62', mask: '255.255.255.192', gw: '172.22.34.1', x: 820, y: 120, services: ['ftp', 'http'] },
      { name: 'PC1', kind: 'pc', ip: '172.22.34.66', mask: '255.255.255.224', gw: '172.22.34.65', x: 260, y: 330 },
      { name: 'PC2', kind: 'pc', ip: '172.22.34.98', mask: '255.255.255.240', gw: '172.22.34.97', x: 700, y: 330 },
    ],
    links: [['R1', 'g0/2', 'Server', 'f0'], ['R1', 'g0/0', 'PC1', 'f0'], ['R1', 'g0/1', 'PC2', 'f0']],
    addressing: [A('R1', 'G0/0', '172.22.34.65', '255.255.255.224'), A('R1', 'G0/1', '172.22.34.97', '255.255.255.240'), A('R1', 'G0/2', '172.22.34.1', '255.255.255.192'), A('Server', 'NIC', '172.22.34.62', '255.255.255.192', '172.22.34.1'), A('PC1', 'NIC', '172.22.34.66', '255.255.255.224', '172.22.34.65'), A('PC2', 'NIC', '172.22.34.98', '255.255.255.240', '172.22.34.97')],
    tasks: `**Part 1: Numbered extended ACL (PC1 LAN: FTP + ICMP only)**
1. Explore the syntax with \`?\`: \`access-list ?\`, then \`access-list 100 permit ?\`, then \`access-list 100 permit tcp ?\` …
2. \`access-list 100 permit tcp 172.22.34.64 0.0.0.31 host 172.22.34.62 eq ftp\`
3. \`access-list 100 permit icmp 172.22.34.64 0.0.0.31 host 172.22.34.62\`
4. Apply it **inbound on G0/0** (extended ACLs go close to the source).
5. Test from PC1: \`ping 172.22.34.62\` ✔, \`ftp 172.22.34.62\` ✔, \`http 172.22.34.62\` ✘, \`ping 172.22.34.98\` ✘

**Part 2: Named extended ACL (PC2 LAN: web + ICMP only)**
1. \`ip access-list extended HTTP_ONLY\`
2. Permit tcp from 172.22.34.96 0.0.0.15 to host 172.22.34.62 **eq www**, then permit icmp from the same network to the server.
3. Apply it **inbound on G0/1**.
4. Test from PC2: ping ✔, \`http 172.22.34.62\` ✔, \`ftp 172.22.34.62\` ✘

> On the PCs, \`http <ip>\` and \`ftp <ip>\` test a web or FTP connection, like opening the browser or FTP client in Packet Tracer.`,
    questions: [
      { q: 'What is the wildcard mask for a /27, and for a /28?', a: '/27 → 0.0.0.31   /28 → 0.0.0.15' },
      { q: 'Why does ACL 100 go inbound on G0/0 and not outbound on G0/2?', a: 'Extended ACLs should be close to the source, so unwanted traffic is dropped before it crosses the router. Outbound on G0/2 would also filter PC2\'s traffic.' },
    ],
    checks: [
      { text: 'ACL 100 permits FTP and ICMP from 172.22.34.64/27 to the server', fn: h => h.aclIs('R1', '100', ['permit tcp 172.22.34.64 0.0.0.31 host 172.22.34.62 eq ftp', 'permit icmp 172.22.34.64 0.0.0.31 host 172.22.34.62']), hint: 'access-list 100 permit tcp 172.22.34.64 0.0.0.31 host 172.22.34.62 eq ftp' },
      { text: 'ACL 100 is inbound on G0/0', fn: h => h.aclOn('R1', 'g0/0', 'in') === '100', hint: 'interface g0/0 → ip access-group 100 in' },
      { text: 'HTTP_ONLY permits www and ICMP from 172.22.34.96/28', fn: h => h.aclIs('R1', 'HTTP_ONLY', ['permit tcp 172.22.34.96 0.0.0.15 host 172.22.34.62 eq www', 'permit icmp 172.22.34.96 0.0.0.15 host 172.22.34.62']), hint: 'ip access-list extended HTTP_ONLY → permit tcp 172.22.34.96 0.0.0.15 host 172.22.34.62 eq www' },
      { text: 'HTTP_ONLY is inbound on G0/1', fn: h => h.aclOn('R1', 'g0/1', 'in') === 'HTTP_ONLY', hint: 'interface g0/1 → ip access-group HTTP_ONLY in' },
      { text: 'PC1: ping + FTP work; web and PC2 blocked', fn: h => h.ping('PC1', '172.22.34.62') && h.svc('PC1', 'ftp', '172.22.34.62') && !h.svc('PC1', 'http', '172.22.34.62') && !h.ping('PC1', '172.22.34.98'), hint: '' },
      { text: 'PC2: ping + web work; FTP blocked', fn: h => h.ping('PC2', '172.22.34.62') && h.svc('PC2', 'http', '172.22.34.62') && !h.svc('PC2', 'ftp', '172.22.34.62'), hint: '' },
    ],
    solution: { R1: 'access-list 100 permit tcp 172.22.34.64 0.0.0.31 host 172.22.34.62 eq ftp\naccess-list 100 permit icmp 172.22.34.64 0.0.0.31 host 172.22.34.62\ninterface g0/0\n ip access-group 100 in\nip access-list extended HTTP_ONLY\n permit tcp 172.22.34.96 0.0.0.15 host 172.22.34.62 eq www\n permit icmp 172.22.34.96 0.0.0.15 host 172.22.34.62\ninterface g0/1\n ip access-group HTTP_ONLY in' },
  },

  // ---------------- 5.4.13 ----------------
  {
    id: 'acl-ext-2', title: 'Configure Extended IPv4 ACLs – Scenario 2', source: 'NetAcad 5.4.13', domain: '5', topic: 'ACLs', kind: 'config', level: 2,
    summary: 'One named extended ACL that blocks specific services (HTTP/HTTPS, FTP, ICMP) per host toward two Internet servers.',
    devices: [
      { name: 'RT1', kind: 'router', ports: ['g0/0', 's0/0/0'], model: '1941', x: 420, y: 230, config: host('RT1', [intf('g0/0', '172.31.1.126', '255.255.255.224'), intf('s0/0/0', '209.165.1.2', '255.255.255.252')].join('\n') + '\nip route 0.0.0.0 0.0.0.0 209.165.1.1') },
      { name: 'ISP', kind: 'router', ports: ['s0/0/0', 'g0/0', 'g0/1'], x: 720, y: 230, config: 'hostname ISP\n' + [intf('s0/0/0', '209.165.1.1', '255.255.255.252'), intf('g0/0', '64.101.0.1', '255.255.0.0'), intf('g0/1', '64.103.0.1', '255.255.0.0')].join('\n') + '\nip route 172.31.1.96 255.255.255.224 209.165.1.2' },
      { name: 'Server1', kind: 'server', ip: '64.101.255.254', mask: '255.255.0.0', gw: '64.101.0.1', x: 920, y: 90, services: ['http', 'https', 'ftp'] },
      { name: 'Server2', kind: 'server', ip: '64.103.255.254', mask: '255.255.0.0', gw: '64.103.0.1', x: 920, y: 380, services: ['http', 'https', 'ftp'] },
      { name: 'S1', kind: 'switch', x: 190, y: 230, config: 'hostname S1' },
      { name: 'PC1', kind: 'pc', ip: '172.31.1.101', mask: '255.255.255.224', gw: '172.31.1.126', x: 60, y: 90 },
      { name: 'PC2', kind: 'pc', ip: '172.31.1.102', mask: '255.255.255.224', gw: '172.31.1.126', x: 60, y: 260 },
      { name: 'PC3', kind: 'pc', ip: '172.31.1.103', mask: '255.255.255.224', gw: '172.31.1.126', x: 60, y: 420 },
    ],
    links: [['RT1', 's0/0/0', 'ISP', 's0/0/0'], ['ISP', 'g0/0', 'Server1', 'f0'], ['ISP', 'g0/1', 'Server2', 'f0'], ['RT1', 'g0/0', 'S1', 'g0/1'], ['S1', 'f0/1', 'PC1', 'f0'], ['S1', 'f0/2', 'PC2', 'f0'], ['S1', 'f0/3', 'PC3', 'f0']],
    addressing: [A('RT1', 'G0/0', '172.31.1.126', '255.255.255.224'), A('RT1', 'S0/0/0', '209.165.1.2', '255.255.255.252'), A('PC1', 'NIC', '172.31.1.101', '255.255.255.224', '172.31.1.126'), A('PC2', 'NIC', '172.31.1.102', '255.255.255.224', '172.31.1.126'), A('PC3', 'NIC', '172.31.1.103', '255.255.255.224', '172.31.1.126'), A('Server1', 'NIC', '64.101.255.254', '', ''), A('Server2', 'NIC', '64.103.255.254', '', '')],
    tasks: `Create **one** named extended ACL on RT1, called **LimitedAccess**, with the statements in this order:
1. Deny **PC1** HTTP (80) and HTTPS (443) to Server1, then to Server2 (4 statements).
2. Deny **PC2** FTP (21) to Server1 and to Server2.
3. Deny **PC3** ICMP to Server1 and to Server2.
4. Permit all other IP traffic.

Check it with \`show access-lists\`, then apply it on the interface **closest to the source**, in the correct direction.

**Test:**
- PC1: \`http\` / \`https\` to both servers ✘, but \`ftp\` and \`ping\` ✔
- PC2: \`ftp\` ✘, \`http\` ✔
- PC3: \`ping\` ✘, \`http\` ✔

Watch the counters with \`show ip access-lists\`, and reset them with \`clear access-list counters\`.`,
    questions: [
      { q: 'What command starts this ACL?', a: 'ip access-list extended LimitedAccess' },
      { q: 'Where and in which direction should it be applied?', a: 'RT1 G0/0, inbound. That is closest to the source of the traffic (the 172.31.1.96/27 LAN).' },
    ],
    checks: [
      { text: 'LimitedAccess contains the 9 statements in order', fn: h => h.aclIs('RT1', 'LimitedAccess', ['deny tcp host 172.31.1.101 host 64.101.255.254 eq www', 'deny tcp host 172.31.1.101 host 64.101.255.254 eq 443', 'deny tcp host 172.31.1.101 host 64.103.255.254 eq www', 'deny tcp host 172.31.1.101 host 64.103.255.254 eq 443', 'deny tcp host 172.31.1.102 host 64.101.255.254 eq ftp', 'deny tcp host 172.31.1.102 host 64.103.255.254 eq ftp', 'deny icmp host 172.31.1.103 host 64.101.255.254', 'deny icmp host 172.31.1.103 host 64.103.255.254', 'permit ip any any']), hint: 'show access-lists, then compare it with the required order. Delete a bad line with "no <seq>" inside the ACL.' },
      { text: 'Applied inbound on G0/0', fn: h => h.aclOn('RT1', 'g0/0', 'in') === 'LimitedAccess', hint: 'interface g0/0 → ip access-group LimitedAccess in' },
      { text: 'PC1 blocked from web (HTTP/HTTPS) but FTP and ping work', fn: h => !h.svc('PC1', 'http', '64.101.255.254') && !h.svc('PC1', 'https', '64.103.255.254') && h.svc('PC1', 'ftp', '64.101.255.254') && h.ping('PC1', '64.103.255.254'), hint: '' },
      { text: 'PC2 blocked from FTP; PC3 blocked from ping; both can browse', fn: h => !h.svc('PC2', 'ftp', '64.103.255.254') && h.svc('PC2', 'http', '64.101.255.254') && !h.ping('PC3', '64.101.255.254') && h.svc('PC3', 'http', '64.103.255.254'), hint: '' },
    ],
    solution: { RT1: 'ip access-list extended LimitedAccess\n deny tcp host 172.31.1.101 host 64.101.255.254 eq 80\n deny tcp host 172.31.1.101 host 64.101.255.254 eq 443\n deny tcp host 172.31.1.101 host 64.103.255.254 eq 80\n deny tcp host 172.31.1.101 host 64.103.255.254 eq 443\n deny tcp host 172.31.1.102 host 64.101.255.254 eq 21\n deny tcp host 172.31.1.102 host 64.103.255.254 eq 21\n deny icmp host 172.31.1.103 host 64.101.255.254\n deny icmp host 172.31.1.103 host 64.103.255.254\n permit ip any any\ninterface g0/0\n ip access-group LimitedAccess in' },
  },

  // ---------------- 5.5.1 ----------------
  {
    id: 'acl-challenge', title: 'IPv4 ACL Implementation Challenge', source: 'NetAcad 5.5.1', domain: '5', topic: 'ACLs', kind: 'config', level: 3,
    summary: 'Four ACLs from written requirements: extended numbered, a VTY access-class, and named standard/extended. You decide where each one goes.',
    devices: [
      { name: 'HQ', kind: 'router', ports: 'isr4321', x: 420, y: 140, config: host('HQ', [intf('g0/0/0', '192.168.1.1', '255.255.255.192'), intf('g0/0/1', '192.168.1.65', '255.255.255.248'), intf('s0/1/0', '192.0.2.1', '255.255.255.252'), intf('s0/1/1', '192.168.3.1', '255.255.255.252')].join('\n') + '\nip route 0.0.0.0 0.0.0.0 s0/1/0\nrouter ospf 1\n network 192.168.1.0 0.0.0.127 area 0\n network 192.168.3.0 0.0.0.3 area 0\n default-information originate\nline vty 0 4\n password cisco\n login') },
      { name: 'Branch', kind: 'router', ports: 'isr4321', x: 420, y: 380, config: host('Branch', [intf('g0/0/0', '192.168.2.1', '255.255.255.224'), intf('g0/0/1', '192.168.2.33', '255.255.255.240'), intf('s0/1/1', '192.168.3.2', '255.255.255.252')].join('\n') + '\nrouter ospf 1\n network 192.168.2.0 0.0.0.63 area 0\n network 192.168.3.0 0.0.0.3 area 0') },
      { name: 'Internet', kind: 'router', ports: ['s0/1/0', 'g0/0/0', 'g0/0/1'], x: 780, y: 140, config: 'hostname Internet\n' + [intf('s0/1/0', '192.0.2.2', '255.255.255.252'), intf('g0/0/0', '198.51.100.1', '255.255.255.0'), intf('g0/0/1', '203.0.113.1', '255.255.255.0')].join('\n') + '\nip route 192.168.0.0 255.255.0.0 192.0.2.1' },
      { name: 'S1', kind: 'switch', x: 160, y: 60, config: 'hostname S1' },
      { name: 'PC-1', kind: 'pc', ip: '192.168.1.10', mask: '255.255.255.192', gw: '192.168.1.1', x: 50, y: 160 },
      { name: 'PC-2', kind: 'pc', ip: '192.168.1.20', mask: '255.255.255.192', gw: '192.168.1.1', x: 160, y: 200 },
      { name: 'S2', kind: 'switch', x: 240, y: 290, config: 'hostname S2' },
      { name: 'Admin', kind: 'pc', ip: '192.168.1.67', mask: '255.255.255.248', gw: '192.168.1.65', x: 60, y: 340 },
      { name: 'EntWeb', kind: 'server', ip: '192.168.1.70', mask: '255.255.255.248', gw: '192.168.1.65', x: 110, y: 450, services: ['http', 'ftp'] },
      { name: 'BranchPC', kind: 'pc', ip: '192.168.2.17', mask: '255.255.255.224', gw: '192.168.2.1', x: 330, y: 500 },
      { name: 'BranchSrv', kind: 'server', ip: '192.168.2.45', mask: '255.255.255.240', gw: '192.168.2.33', x: 560, y: 500, services: ['http', 'ftp'] },
      { name: 'InetUser', kind: 'pc', ip: '198.51.100.218', gw: '198.51.100.1', x: 940, y: 60 },
      { name: 'ExtWeb', kind: 'server', ip: '203.0.113.73', gw: '203.0.113.1', x: 940, y: 260, services: ['http'] },
    ],
    links: [['HQ', 's0/1/0', 'Internet', 's0/1/0'], ['HQ', 's0/1/1', 'Branch', 's0/1/1'], ['HQ', 'g0/0/0', 'S1', 'g0/1'], ['S1', 'f0/1', 'PC-1', 'f0'], ['S1', 'f0/2', 'PC-2', 'f0'], ['HQ', 'g0/0/1', 'S2', 'g0/1'], ['S2', 'f0/1', 'Admin', 'f0'], ['S2', 'f0/2', 'EntWeb', 'f0'], ['Branch', 'g0/0/0', 'BranchPC', 'f0'], ['Branch', 'g0/0/1', 'BranchSrv', 'f0'], ['Internet', 'g0/0/0', 'InetUser', 'f0'], ['Internet', 'g0/0/1', 'ExtWeb', 'f0']],
    addressing: [A('HQ', 'G0/0/0', '192.168.1.1', '/26'), A('HQ', 'G0/0/1', '192.168.1.65', '/29'), A('HQ', 'S0/1/0', '192.0.2.1', '/30'), A('HQ', 'S0/1/1', '192.168.3.1', '/30'), A('Branch', 'G0/0/0', '192.168.2.1', '/27'), A('Branch', 'G0/0/1', '192.168.2.33', '/28'), A('Branch', 'S0/1/1', '192.168.3.2', '/30'), A('PC-1', 'NIC', '192.168.1.10', '/26'), A('PC-2', 'NIC', '192.168.1.20', '/26'), A('Admin', 'NIC', '192.168.1.67', '/29'), A('Enterprise Web', 'NIC', '192.168.1.70', '/29'), A('Branch PC', 'NIC', '192.168.2.17', '/27'), A('Branch Server', 'NIC', '192.168.2.45', '/28'), A('Internet User', 'NIC', '198.51.100.218', '/24'), A('External Web', 'NIC', '203.0.113.73', '/24')],
    tasks: `Guidelines: no explicit \`deny any\` at the end, use \`host\`/\`any\` shorthand, write statements in the order given, and **place each ACL in the most efficient location and direction**. HQ LAN 1 = 192.168.1.0/26, HQ LAN 2 = 192.168.1.64/29.

**ACL 101**
- Block FTP to the Enterprise Web Server (192.168.1.70) from the internet.
- Block all ICMP from the internet to any host on HQ LAN 1.
- Allow everything else.

**ACL 111**
- Hosts on HQ LAN 1 cannot access the Branch Server (192.168.2.45).
- Allow everything else.

**vty_block** (named standard ACL)
- Only HQ LAN 2 may reach HQ's VTY lines. The VTY password is \`cisco\`.

**branch_to_hq** (named extended ACL)
- Neither Branch LAN may reach HQ LAN 1. Use one statement per Branch LAN.
- Allow everything else.

**Verify** with pings and \`telnet\`/\`ftp\`/\`http\` from the hosts, plus \`show ip access-lists\`.`,
    questions: [
      { q: 'Where should ACL 101 be applied?', a: 'HQ S0/1/0 inbound. That is where internet traffic enters, so it is the closest point to the source that you control.' },
      { q: 'Where should ACL 111 be applied?', a: 'HQ G0/0/0 inbound, closest to the source (HQ LAN 1).' },
      { q: 'How is vty_block applied?', a: 'line vty 0 4 → access-class vty_block in. It is not applied to an interface.' },
      { q: 'Where is branch_to_hq most efficient?', a: 'Branch S0/1/1 outbound. One placement covers both Branch LANs. Inbound on each Branch LAN interface also works but takes two placements.' },
      { q: 'Can the Internet User FTP to the Branch Server? How would you stop it?', a: 'Yes, nothing blocks it. Add "deny tcp any host 192.168.2.45 eq ftp" to ACL 101, before the permit.' },
    ],
    checks: [
      { text: 'ACL 101 is correct and filters traffic from the internet', fn: h => h.aclIs('HQ', '101', ['deny tcp any host 192.168.1.70 eq ftp', 'deny icmp any 192.168.1.0 0.0.0.63', 'permit ip any any']) && h.aclOn('HQ', 's0/1/0', 'in') === '101', hint: 'access-list 101 deny tcp any host 192.168.1.70 eq ftp … then ip access-group 101 in on S0/1/0' },
      { text: 'Internet: FTP to Enterprise Web blocked, web allowed, no pings to LAN 1', fn: h => !h.svc('InetUser', 'ftp', '192.168.1.70') && h.svc('InetUser', 'http', '192.168.1.70') && !h.ping('InetUser', '192.168.1.10') && h.ping('InetUser', '192.168.1.67'), hint: '' },
      { text: 'ACL 111: HQ LAN 1 cannot reach the Branch Server', fn: h => !!h.acl('HQ', '111') && !h.ping('PC-1', '192.168.2.45') && !h.svc('PC-2', 'http', '192.168.2.45') && h.svc('Admin', 'http', '192.168.2.45'), hint: 'access-list 111 deny ip 192.168.1.0 0.0.0.63 host 192.168.2.45 / permit ip any any → HQ g0/0/0 in' },
      { text: 'vty_block: only HQ LAN 2 can telnet to HQ', fn: h => h.acl('HQ', 'vty_block')?.type === 'standard' && h.vtyAcl('HQ') === 'vty_block' && h.svc('Admin', 'telnet', '192.168.1.65') && !h.svc('PC-1', 'telnet', '192.168.1.1'), hint: 'ip access-list standard vty_block → permit 192.168.1.64 0.0.0.7 → line vty 0 4 → access-class vty_block in' },
      { text: 'branch_to_hq: Branch LANs cannot reach HQ LAN 1', fn: h => h.acl('Branch', 'branch_to_hq')?.type === 'extended' && !h.ping('BranchPC', '192.168.1.10') && !h.svc('BranchSrv', 'http', '192.168.1.20') && h.ping('BranchPC', '192.168.1.70'), hint: 'deny ip 192.168.2.0 0.0.0.31 192.168.1.0 0.0.0.63 / deny ip 192.168.2.32 0.0.0.15 192.168.1.0 0.0.0.63 / permit ip any any → Branch s0/1/1 out' },
    ],
    solution: {
      HQ: 'access-list 101 deny tcp any host 192.168.1.70 eq ftp\naccess-list 101 deny icmp any 192.168.1.0 0.0.0.63\naccess-list 101 permit ip any any\ninterface s0/1/0\n ip access-group 101 in\naccess-list 111 deny ip 192.168.1.0 0.0.0.63 host 192.168.2.45\naccess-list 111 permit ip any any\ninterface g0/0/0\n ip access-group 111 in\nip access-list standard vty_block\n permit 192.168.1.64 0.0.0.7\nline vty 0 4\n access-class vty_block in',
      Branch: 'ip access-list extended branch_to_hq\n deny ip 192.168.2.0 0.0.0.31 192.168.1.0 0.0.0.63\n deny ip 192.168.2.32 0.0.0.15 192.168.1.0 0.0.0.63\n permit ip any any\ninterface s0/1/1\n ip access-group branch_to_hq out',
    },
  },
];
