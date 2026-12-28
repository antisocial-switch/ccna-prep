// ITN (CCNA Level 1) labs, based on the class Packet Tracer exercises.
import { A } from './kit.js';

const intf = (n, ip, mask, extra = '') => `interface ${n}\n ip address ${ip} ${mask}\n no shutdown${extra ? '\n' + extra : ''}`;

export const ITN_LABS = [
  // ---------------- 2.3.7 ----------------
  {
    id: 'itn-ios', title: 'Navigate the IOS', source: 'NetAcad 2.3.7', domain: '2', topic: 'IOS Basics', kind: 'config', level: 1,
    summary: 'Find your way around the Cisco IOS: modes, ? help, Tab completion, abbreviations and the clock command.',
    devices: [
      { name: 'S1', kind: 'switch', x: 300, y: 150, config: 'hostname S1' },
      { name: 'S2', kind: 'switch', x: 700, y: 150, config: 'hostname S2' },
      { name: 'PC1', kind: 'pc', ip: '10.1.1.10', x: 300, y: 380 },
    ],
    links: [['S1', 'g0/1', 'S2', 'g0/1'], ['S1', 'f0/1', 'PC1', 'f0']],
    addressing: [],
    tasks: `In Packet Tracer you'd open a console session from PC1 with Terminal (9600 or 115200 bps). Here, just click S1.

**Part 1: Explore user EXEC mode**
1. At \`S1>\`, type \`?\`. Which command starts with the letter C?
2. Type \`t?\`, then \`te?\`. Which commands are listed?

**Part 2: Privileged EXEC mode**
1. \`enable\`. The prompt changes to \`S1#\`.
2. Type \`c?\`. How many commands start with C now?
3. \`conf\` + Tab completes \`configure\`. Enter \`configure terminal\`, then \`exit\`.

**Part 3: The clock**
1. \`show clock\`. What date and year are shown?
2. \`clock\` with Enter gives *% Incomplete command*. Use \`clock ?\` and \`clock set ?\` to find the syntax.
3. Set the clock, e.g. \`clock set 15:00:00 31 Jan 2035\`.`,
    questions: [
      { q: 'What is the default console speed (bits per second)?', a: '9600 bps on most Cisco devices (some Packet Tracer setups show 115200). The other settings are 8 data bits, no parity, 1 stop bit and no flow control.' },
      { q: 'What happens if you type te<Tab> at S1>?', a: 'Nothing completes, because "te" matches more than one command (telnet, terminal). Tab only completes an unambiguous match.' },
      { q: 'What does "% Incomplete command" mean?', a: 'You entered a valid command but left out a required argument. Use ? to see what comes next.' },
    ],
    checks: [
      { text: 'Entered privileged EXEC mode', fn: h => h.ran('S1', /^enable$/), hint: 'Type enable' },
      { text: 'Entered and left global configuration mode', fn: h => h.ran('S1', /^configure terminal/) && (h.ran('S1', /^exit$/) || h.ran('S1', /^end$/)), hint: 'configure terminal, then exit' },
      { text: 'Displayed the clock', fn: h => h.ran('S1', /^show clock/), hint: 'show clock (sh cl also works)' },
      { text: 'Set the clock', fn: h => h.ran('S1', /^clock set \S+/), hint: 'clock set 15:00:00 31 Jan 2035' },
    ],
    solution: { S1: 'end\ndisable\nenable\nshow clock\nclock set 15:00:00 31 Jan 2035\nconfigure terminal\nexit' },
  },

  // ---------------- 2.5.5 ----------------
  {
    id: 'itn-switch-init', title: 'Configure Initial Switch Settings', source: 'NetAcad 2.5.5', domain: '2', topic: 'IOS Basics', kind: 'config', level: 1,
    summary: 'Hostname, console and privileged passwords, password encryption, a MOTD banner, then save to NVRAM.',
    devices: [
      { name: 'S1', kind: 'switch', x: 500, y: 150, config: 'hostname Switch' },
      { name: 'PC1', kind: 'pc', ip: '10.1.1.10', x: 500, y: 380 },
    ],
    links: [['S1', 'f0/1', 'PC1', 'f0']],
    addressing: [],
    tasks: `1. Verify the default config: \`show running-config\`. How many FastEthernet and GigabitEthernet ports are there? What range do the vty lines use?
2. \`show startup-config\`. Why is it "not present"?
3. Set the hostname to **S1**.
4. Console: \`line console 0\` → \`password letmein\` → \`login\`.
5. Privileged access: \`enable password c1$c0\`, then \`enable secret itsasecret\`. Which one wins?
6. \`service password-encryption\`, then check \`show run\`.
7. A banner: \`banner motd "This is a secure system. Authorized Access Only!"\`
8. Save it with the shortest form of copy running-config startup-config, then check \`show startup-config\`.`,
    questions: [
      { q: 'How many FastEthernet / GigabitEthernet interfaces does a 2960-24TT have?', a: '24 FastEthernet and 2 GigabitEthernet.' },
      { q: 'Why does show startup-config say "startup-config is not present"?', a: 'Nothing has been saved to NVRAM yet. The configuration only exists in RAM (running-config).' },
      { q: 'Shortest form of copy running-config startup-config?', a: 'copy run start (or even cop r s).' },
    ],
    checks: [
      { text: 'Hostname is S1', fn: h => h.dev('S1').hostname === 'S1', hint: 'hostname S1' },
      { text: 'Console password "letmein" with login', fn: h => h.dev('S1').lines.con.password === 'letmein' && h.dev('S1').lines.con.login === 'pw', hint: 'line console 0 → password letmein → login' },
      { text: 'Enable password c1$c0 and enable secret itsasecret', fn: h => h.dev('S1').enablePassword === 'c1$c0' && h.dev('S1').enableSecret === 'itsasecret', hint: 'enable password c1$c0 / enable secret itsasecret' },
      { text: 'Passwords encrypted and banner set', fn: h => h.dev('S1').servicePwEnc && !!h.dev('S1').banner, hint: 'service password-encryption / banner motd "…"' },
      { text: 'Configuration saved to NVRAM', fn: h => h.saved('S1'), hint: 'copy run start' },
    ],
    solution: { S1: 'hostname S1\nline console 0\n password letmein\n login\nenable password c1$c0\nenable secret itsasecret\nservice password-encryption\nbanner motd "This is a secure system. Authorized Access Only!"\nend\nwrite' },
  },

  // ---------------- 2.7.6 ----------------
  {
    id: 'itn-basic-conn', title: 'Implement Basic Connectivity', source: 'NetAcad 2.7.6', domain: '2', topic: 'IOS Basics', kind: 'config', level: 1,
    summary: 'Give two switches management IPs on VLAN 1 and configure the PCs, then prove end-to-end connectivity.',
    devices: [
      { name: 'S1', kind: 'switch', x: 300, y: 150, config: 'hostname S1\nenable secret class\nline console 0\n password cisco\n login' },
      { name: 'S2', kind: 'switch', x: 700, y: 150, config: 'hostname S2\nenable secret class\nline console 0\n password cisco\n login' },
      { name: 'PC1', kind: 'pc', x: 160, y: 380 },
      { name: 'PC2', kind: 'pc', x: 840, y: 380 },
    ],
    links: [['S1', 'g0/1', 'S2', 'g0/1'], ['S1', 'f0/1', 'PC1', 'f0'], ['S2', 'f0/1', 'PC2', 'f0']],
    addressing: [A('S1', 'VLAN 1', '192.168.1.253', '255.255.255.0'), A('S2', 'VLAN 1', '192.168.1.254', '255.255.255.0'), A('PC1', 'NIC', '192.168.1.1', '255.255.255.0'), A('PC2', 'NIC', '192.168.1.2', '255.255.255.0')],
    tasks: `The switches have console password **cisco** and enable secret **class**: press Enter on their console to log in.

1. From PC1, try \`ping 192.168.1.253\`. Why does it fail?
2. On each switch: \`interface vlan 1\` → \`ip address …\` (see the table) → \`no shutdown\`.
3. On each PC: \`ipconfig 192.168.1.1 255.255.255.0\` (PC2 uses .2).
4. Verify with \`show ip interface brief\` and ping between all four devices.
5. Save both switch configurations.`,
    questions: [
      { q: 'Why did the first ping to S1 fail?', a: 'The switch has no IP address yet, so there is nothing to reply. A Layer 2 switch only gets an address on an SVI (interface vlan 1).' },
      { q: 'Why is "no shutdown" needed on interface vlan 1?', a: 'VLAN 1\'s SVI is administratively down by default. no shutdown enables it.' },
      { q: 'How can you check the passwords work?', a: 'Exit to the start of the console session and log back in. The console password is asked first, then the enable secret.' },
    ],
    checks: [
      { text: 'S1 and S2 have their VLAN 1 addresses and the SVIs are up', fn: h => h.ip('S1', 'Vlan1') === '192.168.1.253/24' && h.ip('S2', 'Vlan1') === '192.168.1.254/24' && h.up('S1', 'Vlan1') && h.up('S2', 'Vlan1'), hint: 'interface vlan 1 → ip address 192.168.1.253 255.255.255.0 → no shutdown' },
      { text: 'PC1 and PC2 are addressed', fn: h => h.ip('PC1', 'f0') === '192.168.1.1/24' && h.ip('PC2', 'f0') === '192.168.1.2/24', hint: 'On PC1: ipconfig 192.168.1.1 255.255.255.0' },
      { text: 'Everything can ping everything', fn: h => h.ping('PC1', '192.168.1.2') && h.ping('PC1', '192.168.1.254') && h.ping('PC2', '192.168.1.253'), hint: '' },
      { text: 'Both switch configurations saved', fn: h => h.saved('S1') && h.saved('S2'), hint: 'copy run start on each switch' },
    ],
    solution: { S1: 'interface vlan 1\n ip address 192.168.1.253 255.255.255.0\n no shutdown\nend\nwrite', S2: 'interface vlan 1\n ip address 192.168.1.254 255.255.255.0\n no shutdown\nend\nwrite', PC1: 'ipconfig 192.168.1.1 255.255.255.0', PC2: 'ipconfig 192.168.1.2 255.255.255.0' },
  },

  // ---------------- 2.9.2 ----------------
  {
    id: 'itn-switch-end', title: 'Basic Switch and End Device Configuration', source: 'NetAcad 2.9.2', domain: '2', topic: 'IOS Basics', kind: 'config', level: 2,
    summary: 'The Module 2 challenge: hostnames, secured access, banners, management IPs, PC addressing, save, and check port status.',
    devices: [
      { name: 'S1', kind: 'switch', x: 300, y: 150, config: 'hostname Switch' },
      { name: 'S2', kind: 'switch', x: 700, y: 150, config: 'hostname Switch' },
      { name: 'PC1', kind: 'pc', x: 160, y: 380 },
      { name: 'PC2', kind: 'pc', x: 840, y: 380 },
    ],
    links: [['S1', 'f0/1', 'S2', 'f0/1'], ['S1', 'f0/6', 'PC1', 'f0'], ['S2', 'f0/18', 'PC2', 'f0']],
    addressing: [A('S1', 'VLAN 1', '192.168.1.253', '255.255.255.0'), A('S2', 'VLAN 1', '192.168.1.254', '255.255.255.0'), A('PC1', 'NIC', '192.168.1.1', '255.255.255.0'), A('PC2', 'NIC', '192.168.1.2', '255.255.255.0')],
    tasks: `On **both** switches:
1. Hostnames **S1** and **S2**.
2. Console password **cisco** + login; \`enable secret class\`; \`service password-encryption\`.
3. A MOTD banner warning against unauthorised access.
4. Management address on VLAN 1 (see the table) and no shutdown.
5. Save the configuration.

Then:
6. Address PC1 and PC2 with \`ipconfig\`.
7. Ping between everything, and fill in the interface table with \`show ip interface brief\`: which ports are up on S1 (F0/1, F0/6) and on S2 (F0/1, F0/18)?`,
    questions: [
      { q: 'On S1, why is F0/18 down while F0/6 is up?', a: 'Nothing is plugged into S1 F0/18. PC1 is on F0/6. On S2 it is the other way round (PC2 is on F0/18).' },
      { q: 'Why is VLAN 1 "up/up" only after no shutdown?', a: 'The SVI is administratively down by default, and it also needs at least one active port in VLAN 1.' },
    ],
    checks: [
      { text: 'Hostnames S1 and S2', fn: h => h.dev('S1').hostname === 'S1' && h.dev('S2').hostname === 'S2', hint: 'hostname S1' },
      { text: 'Console + enable secret + encryption + banner on both', fn: h => ['S1', 'S2'].every(s => { const d = h.dev(s); return d.lines.con.password === 'cisco' && d.lines.con.login === 'pw' && d.enableSecret === 'class' && d.servicePwEnc && d.banner; }), hint: 'line console 0 → password cisco → login; enable secret class; service password-encryption; banner motd #…#' },
      { text: 'Management IPs configured and up', fn: h => h.ip('S1', 'Vlan1') === '192.168.1.253/24' && h.ip('S2', 'Vlan1') === '192.168.1.254/24' && h.up('S1', 'Vlan1') && h.up('S2', 'Vlan1'), hint: '' },
      { text: 'PCs addressed and full connectivity', fn: h => h.ping('PC1', '192.168.1.2') && h.ping('PC2', '192.168.1.253') && h.ping('PC1', '192.168.1.254'), hint: '' },
      { text: 'Both switches saved', fn: h => h.saved('S1') && h.saved('S2'), hint: '' },
    ],
    solution: {
      S1: 'hostname S1\nline console 0\n password cisco\n login\nenable secret class\nservice password-encryption\nbanner motd #Authorized access only#\ninterface vlan 1\n ip address 192.168.1.253 255.255.255.0\n no shutdown\nend\nwrite',
      S2: 'hostname S2\nline console 0\n password cisco\n login\nenable secret class\nservice password-encryption\nbanner motd #Authorized access only#\ninterface vlan 1\n ip address 192.168.1.254 255.255.255.0\n no shutdown\nend\nwrite',
      PC1: 'ipconfig 192.168.1.1 255.255.255.0', PC2: 'ipconfig 192.168.1.2 255.255.255.0',
    },
  },

  // ---------------- 9.2.9 ----------------
  {
    id: 'itn-arp', title: 'Examine the ARP Table', source: 'NetAcad 9.2.9', domain: '1', topic: 'ARP & MAC', kind: 'config', level: 1,
    summary: 'Watch ARP fill in: local pings, pings through the gateway, the PC ARP cache, the router ARP table and the switch MAC table.',
    devices: [
      { name: 'Router', kind: 'router', ports: ['g0/0', 'g0/1'], model: '1941', x: 500, y: 90, config: 'hostname Router\n' + intf('g0/0', '172.16.31.1', '255.255.255.0') + '\n' + intf('g0/1', '10.10.10.1', '255.255.255.0') },
      { name: 'Switch1', kind: 'switch', x: 250, y: 250, config: 'hostname Switch1' },
      { name: 'Switch0', kind: 'switch', x: 750, y: 250, config: 'hostname Switch0' },
      { name: 'PC-31.2', kind: 'pc', ip: '172.16.31.2', gw: '172.16.31.1', x: 120, y: 420 },
      { name: 'PC-31.3', kind: 'pc', ip: '172.16.31.3', gw: '172.16.31.1', x: 380, y: 420 },
      { name: 'PC-10.2', kind: 'pc', ip: '10.10.10.2', gw: '10.10.10.1', x: 620, y: 420 },
      { name: 'PC-10.3', kind: 'pc', ip: '10.10.10.3', gw: '10.10.10.1', x: 880, y: 420 },
    ],
    links: [['Router', 'g0/0', 'Switch1', 'g0/1'], ['Router', 'g0/1', 'Switch0', 'g0/1'], ['Switch1', 'f0/1', 'PC-31.2', 'f0'], ['Switch1', 'f0/2', 'PC-31.3', 'f0'], ['Switch0', 'f0/1', 'PC-10.2', 'f0'], ['Switch0', 'f0/2', 'PC-10.3', 'f0']],
    addressing: [A('Router', 'G0/0', '172.16.31.1', '255.255.255.0'), A('Router', 'G0/1', '10.10.10.1', '255.255.255.0'), A('PC-31.2', 'NIC', '172.16.31.2', '255.255.255.0', '172.16.31.1'), A('PC-31.3', 'NIC', '172.16.31.3', '255.255.255.0', '172.16.31.1'), A('PC-10.2', 'NIC', '10.10.10.2', '255.255.255.0', '10.10.10.1'), A('PC-10.3', 'NIC', '10.10.10.3', '255.255.255.0', '10.10.10.1')],
    tasks: `**Part 1: A local ping**
1. On **PC-31.2**, \`arp -a\`. The cache is empty.
2. \`ping 172.16.31.3\`. The first reply may time out while ARP resolves.
3. \`arp -a\` again. Which IP address does the new entry belong to?

**Part 2: A ping through the router**
1. On **PC-31.2**, \`ping 10.10.10.2\`, then \`arp -a\`. The new entry is **not** 10.10.10.2. Why?

**Part 3: Look from the network devices**
1. On **Switch1**, \`show mac address-table\`.
2. On **Router**, \`show ip arp\` (or \`show arp\`).`,
    questions: [
      { q: 'When does an end device send an ARP request?', a: 'When it needs to send a frame to an IPv4 address whose MAC address is not in its ARP cache.' },
      { q: 'How many copies of the ARP request does the switch make?', a: 'It floods the broadcast out every other port in the VLAN, so one copy per other active port. The reply comes back as a single unicast.' },
      { q: 'Pinging 10.10.10.2 adds 172.16.31.1, not 10.10.10.2, to the ARP cache. Why?', a: 'The destination is on another network, so the PC sends the frame to its default gateway. It only needs (and ARPs for) the gateway\'s MAC address.' },
      { q: 'Why does the first ping often time out?', a: 'The first packet waits while ARP resolves the next hop\'s MAC address.' },
    ],
    checks: [
      { text: 'PC-31.2 pinged its neighbour and checked its ARP cache', fn: h => h.ran('PC-31.2', /^ping .*172\.16\.31\.3/) && h.ran('PC-31.2', /^arp/), hint: 'On PC-31.2: ping 172.16.31.3, then arp -a' },
      { text: 'PC-31.2 pinged a remote host (via the gateway)', fn: h => h.ran('PC-31.2', /^ping .*10\.10\.10\.\d/) && h.ping('PC-31.2', '10.10.10.2'), hint: 'ping 10.10.10.2' },
      { text: 'Viewed the switch MAC address table', fn: h => h.ran('Switch1', /^show mac(-| )address-table/) || h.ran('Switch0', /^show mac(-| )address-table/), hint: 'On Switch1: show mac address-table' },
      { text: 'Viewed the router ARP table', fn: h => h.ran('Router', /^show (ip )?arp/), hint: 'On Router: show ip arp' },
    ],
    solution: { 'PC-31.2': 'arp -a\nping 172.16.31.3\narp -a\nping 10.10.10.2\narp -a', Switch1: 'end\nshow mac address-table', Router: 'end\nshow ip arp' },
  },

  // ---------------- 10.1.4 ----------------
  {
    id: 'itn-router-init', title: 'Configure Initial Router Settings', source: 'NetAcad 10.1.4', domain: '3', topic: 'IOS Basics', kind: 'config', level: 1,
    summary: 'Secure a brand-new router: hostname, console login, enable password and secret, encryption, banner, save, and look in flash.',
    devices: [
      { name: 'R1', kind: 'router', ports: ['g0/0', 'g0/1', 'f0/0/0', 'f0/0/1', 'f0/1/0', 'f0/1/1', 's0/0/0', 's0/0/1'], model: '1941', x: 500, y: 150, config: 'hostname Router' },
      { name: 'PC1', kind: 'pc', ip: '192.168.1.10', gw: '192.168.1.1', x: 500, y: 380 },
    ],
    links: [['R1', 'g0/0', 'PC1', 'f0']],
    addressing: [],
    tasks: `**Part 1: Look at the defaults**
1. \`show running-config\`: what is the hostname? How many FastEthernet, Gigabit and Serial interfaces are there? What is the vty range?
2. \`show startup-config\`: why is it not present?

**Part 2: Configure and verify**
1. Hostname **R1**.
2. \`enable password cisco\` and \`enable secret itsasecret\`. Which one now works for \`enable\`?
3. Console: \`password letmein\` + \`login\`.
4. \`service password-encryption\` and a MOTD banner.
5. \`exit\` all the way out and log back in to test the passwords.

**Part 3: Save**
1. \`copy running-config startup-config\` (shortest form: \`cop r st\`), then \`show startup-config\`.
2. \`show flash:\`. Which file is the IOS image?`,
    questions: [
      { q: 'Why should every router have a MOTD banner?', a: 'To warn unauthorised users that access is prohibited (it matters legally), and to tell staff things such as planned maintenance or who to contact.' },
      { q: 'You reach R1> without being asked for a password. What did you forget?', a: 'The "login" command under line console 0.' },
      { q: 'Why does enable secret work while enable password no longer does?', a: 'When both are configured, enable secret overrides enable password.' },
      { q: 'How can you tell which file in flash is the IOS image?', a: 'It is by far the largest file and it ends in .bin.' },
    ],
    checks: [
      { text: 'Hostname R1', fn: h => h.dev('R1').hostname === 'R1', hint: 'hostname R1' },
      { text: 'Enable secret itsasecret (and enable password cisco)', fn: h => h.dev('R1').enableSecret === 'itsasecret' && h.dev('R1').enablePassword === 'cisco', hint: 'enable password cisco / enable secret itsasecret' },
      { text: 'Console login with password letmein', fn: h => h.dev('R1').lines.con.password === 'letmein' && h.dev('R1').lines.con.login === 'pw', hint: 'line console 0 → password letmein → login' },
      { text: 'Passwords encrypted, banner configured', fn: h => h.dev('R1').servicePwEnc && !!h.dev('R1').banner, hint: '' },
      { text: 'Saved to NVRAM and checked flash', fn: h => h.saved('R1') && h.ran('R1', /^show flash/), hint: 'copy run start, then show flash:' },
    ],
    solution: { R1: 'hostname R1\nenable password cisco\nenable secret itsasecret\nline console 0\n password letmein\n login\nservice password-encryption\nbanner motd #Unauthorized access is strictly prohibited.#\nend\nwrite\nshow flash:' },
  },

  // ---------------- 10.3.4 ----------------
  {
    id: 'itn-router-lan', title: 'Connect a Router to a LAN', source: 'NetAcad 10.3.4', domain: '3', topic: 'IOS Basics', kind: 'config', level: 2,
    summary: 'Read interface details, configure router LAN interfaces with descriptions, and verify routes and end-to-end pings.',
    devices: [
      { name: 'R1', kind: 'router', ports: ['g0/0', 'g0/1', 's0/0/0', 's0/0/1'], model: '1941', x: 300, y: 120, config: 'hostname R1\n' + intf('s0/0/0', '209.165.200.225', '255.255.255.252') + '\nrouter ospf 1\n network 0.0.0.0 255.255.255.255 area 0' },
      { name: 'R2', kind: 'router', ports: ['g0/0', 'g0/1', 's0/0/0', 's0/0/1'], model: '1941', x: 700, y: 120, config: 'hostname R2\n' + intf('s0/0/0', '209.165.200.226', '255.255.255.252') + '\nrouter ospf 1\n network 0.0.0.0 255.255.255.255 area 0' },
      { name: 'PC1', kind: 'pc', ip: '192.168.10.10', gw: '192.168.10.1', x: 120, y: 380 },
      { name: 'PC2', kind: 'pc', ip: '192.168.11.10', gw: '192.168.11.1', x: 380, y: 380 },
      { name: 'PC3', kind: 'pc', ip: '10.1.1.10', gw: '10.1.1.1', x: 620, y: 380 },
      { name: 'PC4', kind: 'pc', ip: '10.1.2.10', gw: '10.1.2.1', x: 880, y: 380 },
    ],
    links: [['R1', 's0/0/0', 'R2', 's0/0/0'], ['R1', 'g0/0', 'PC1', 'f0'], ['R1', 'g0/1', 'PC2', 'f0'], ['R2', 'g0/0', 'PC3', 'f0'], ['R2', 'g0/1', 'PC4', 'f0']],
    addressing: [A('R1', 'G0/0', '192.168.10.1', '/24'), A('R1', 'G0/1', '192.168.11.1', '/24'), A('R1', 'S0/0/0', '209.165.200.225', '/30'), A('R2', 'G0/0', '10.1.1.1', '/24'), A('R2', 'G0/1', '10.1.2.1', '/24'), A('R2', 'S0/0/0', '209.165.200.226', '/30')],
    tasks: `**Part 1: Display router information**
1. On R1: \`show interfaces serial 0/0/0\`. What is the IP address and the bandwidth?
2. \`show interfaces gigabitethernet 0/0\`. What is its MAC address and bandwidth? Does it have an IP yet?
3. \`show ip interface brief\` and \`show ip route\`. How many connected (C) routes are there?

**Part 2: Configure the LAN interfaces** (routing between the routers is already set up)
1. On R1: G0/0 and G0/1 with the addresses in the table, a \`description\` on each, and \`no shutdown\`.
2. Do the same on R2.
3. Check \`show ip route\` again, then ping from PC1 to PC4.
4. Save both routers.`,
    questions: [
      { q: 'What does a router do with a packet for a network that isn\'t in its routing table (and has no default route)?', a: 'It drops the packet (and sends an ICMP unreachable back to the source).' },
      { q: 'Why do new routes appear in show ip route after "no shutdown"?', a: 'An interface with an IP address that is up/up adds a connected (C) route and a local (L) /32 route. OSPF then advertises it to the other router.' },
    ],
    checks: [
      { text: 'R1 LAN interfaces addressed, described and up', fn: h => h.ip('R1', 'g0/0') === '192.168.10.1/24' && h.ip('R1', 'g0/1') === '192.168.11.1/24' && h.up('R1', 'g0/0') && h.up('R1', 'g0/1') && !!h.dev('R1').ifaces['GigabitEthernet0/0'].description && !!h.dev('R1').ifaces['GigabitEthernet0/1'].description, hint: 'interface g0/0 → description … → ip address 192.168.10.1 255.255.255.0 → no shutdown' },
      { text: 'R2 LAN interfaces addressed, described and up', fn: h => h.ip('R2', 'g0/0') === '10.1.1.1/24' && h.ip('R2', 'g0/1') === '10.1.2.1/24' && h.up('R2', 'g0/0') && h.up('R2', 'g0/1') && !!h.dev('R2').ifaces['GigabitEthernet0/0'].description, hint: '' },
      { text: 'PC1 can reach PC4 and PC2 can reach PC3', fn: h => h.ping('PC1', '10.1.2.10') && h.ping('PC2', '10.1.1.10'), hint: '' },
      { text: 'Both routers saved', fn: h => h.saved('R1') && h.saved('R2'), hint: 'copy run start' },
    ],
    solution: {
      R1: 'interface g0/0\n description Connects to PC1 LAN\n ip address 192.168.10.1 255.255.255.0\n no shutdown\ninterface g0/1\n description Connects to PC2 LAN\n ip address 192.168.11.1 255.255.255.0\n no shutdown\nend\nwrite',
      R2: 'interface g0/0\n description Connects to PC3 LAN\n ip address 10.1.1.1 255.255.255.0\n no shutdown\ninterface g0/1\n description Connects to PC4 LAN\n ip address 10.1.2.1 255.255.255.0\n no shutdown\nend\nwrite',
    },
  },

  // ---------------- 10.3.5 ----------------
  {
    id: 'ts-gateway', title: 'Troubleshoot Default Gateway Issues', source: 'NetAcad 10.3.5', domain: '3', topic: 'IOS Basics', kind: 'troubleshoot', level: 2,
    summary: 'Hosts and switches with wrong addresses or missing default gateways. Find and fix all four problems.',
    devices: [
      { name: 'R1', kind: 'router', ports: ['g0/0', 'g0/1'], model: '1941', x: 500, y: 80, config: 'hostname R1\n' + intf('g0/0', '192.168.10.1', '255.255.255.0') + '\n' + intf('g0/1', '192.168.11.1', '255.255.255.0') },
      { name: 'S1', kind: 'switch', x: 260, y: 230, config: 'hostname S1\ninterface vlan 1\n ip address 192.168.10.2 255.255.255.0\n no shutdown' },
      { name: 'S2', kind: 'switch', x: 740, y: 230, config: 'hostname S2\ninterface vlan 1\n no shutdown' },
      { name: 'PC1', kind: 'pc', ip: '192.168.10.100', mask: '255.255.255.0', gw: '192.168.10.1', x: 120, y: 420 },
      { name: 'PC2', kind: 'pc', ip: '192.168.10.11', gw: '192.168.10.1', x: 380, y: 420 },
      { name: 'PC3', kind: 'pc', ip: '192.168.11.10', gw: '192.168.11.1', x: 620, y: 420 },
      { name: 'PC4', kind: 'pc', ip: '192.168.11.11', gw: '192.168.10.1', x: 880, y: 420 },
    ],
    links: [['R1', 'g0/0', 'S1', 'g0/1'], ['R1', 'g0/1', 'S2', 'g0/1'], ['S1', 'f0/1', 'PC1', 'f0'], ['S1', 'f0/2', 'PC2', 'f0'], ['S2', 'f0/1', 'PC3', 'f0'], ['S2', 'f0/2', 'PC4', 'f0']],
    addressing: [A('R1', 'G0/0', '192.168.10.1', '255.255.255.0'), A('R1', 'G0/1', '192.168.11.1', '255.255.255.0'), A('S1', 'VLAN 1', '192.168.10.2', '255.255.255.0', '192.168.10.1'), A('S2', 'VLAN 1', '192.168.11.2', '255.255.255.0', '192.168.11.1'), A('PC1', 'NIC', '192.168.10.10', '255.255.255.0', '192.168.10.1'), A('PC2', 'NIC', '192.168.10.11', '255.255.255.0', '192.168.10.1'), A('PC3', 'NIC', '192.168.11.10', '255.255.255.0', '192.168.11.1'), A('PC4', 'NIC', '192.168.11.11', '255.255.255.0', '192.168.11.1')],
    tasks: `> Exam-style troubleshooting: compare every device with the **addressing table** and fix what doesn't match.

**Goal:** every PC and both switches can reach every other device, including across the router.

Tools: \`ipconfig\` and \`ping\` on the PCs (\`ipconfig <ip address> <subnet mask> <default gateway>\` changes a PC's settings); \`show running-config\` and \`show ip interface brief\` on the switches and router.`,
    questions: [{ q: 'Why does a switch need "ip default-gateway"?', a: 'A Layer 2 switch doesn\'t route. To reply to management traffic from another subnet, it needs to know which router to send it to.' }],
    checks: [
      { text: 'PC1 has the correct IP address', fn: h => h.ip('PC1', 'f0') === '192.168.10.10/24', hint: 'On PC1, type ipconfig. Then find PC1 in the Addressing table further down this panel and look for the number that is different. Correct it by typing all three: ipconfig <ip address> <subnet mask> <default gateway>' },
      { text: 'PC4 has the correct default gateway', fn: h => h.dev('PC4').gw === 0xC0A80B01, hint: 'PC4 is on 192.168.11.0/24. What should its gateway be? Set it on PC4 with: ipconfig <ip address> <subnet mask> <default gateway>' },
      { text: 'S1 has a default gateway', fn: h => h.dev('S1').defaultGateway === 0xC0A80A01, hint: 'ip default-gateway 192.168.10.1' },
      { text: 'S2 has its management IP and gateway', fn: h => h.ip('S2', 'Vlan1') === '192.168.11.2/24' && h.dev('S2').defaultGateway === 0xC0A80B01, hint: 'interface vlan 1 → ip address 192.168.11.2 255.255.255.0; ip default-gateway 192.168.11.1' },
      { text: 'Full connectivity, including to both switches from the other LAN', fn: h => h.ping('PC1', '192.168.11.11') && h.ping('PC4', '192.168.10.2') && h.ping('PC2', '192.168.11.2'), hint: '' },
    ],
    solution: { PC1: 'ipconfig 192.168.10.10 255.255.255.0 192.168.10.1', PC4: 'ipconfig 192.168.11.11 255.255.255.0 192.168.11.1', S1: 'ip default-gateway 192.168.10.1', S2: 'interface vlan 1\n ip address 192.168.11.2 255.255.255.0\nexit\nip default-gateway 192.168.11.1' },
    solutionNote: 'Faults: PC1 had the wrong IP address, PC4 had the wrong default gateway, S1 had no default gateway, and S2 had no IP address.',
  },
];
