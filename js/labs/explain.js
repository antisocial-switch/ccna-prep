// "What did I just do, and why?" — explanations for commands typed in the lab terminals.
// Each rule: [regex on the logged command (keywords expanded, args as typed), (match, ctx) => { t, what, why }]

const R = [];
const rule = (re, fn) => R.push([re, fn]);
const IFN = i => i.replace(/^g(i(g(abitethernet)?)?)?/i, 'GigabitEthernet ').replace(/^f(a(stethernet)?)?/i, 'FastEthernet ').replace(/^s(e(rial)?)?/i, 'Serial ').replace(/^lo(opback)?/i, 'Loopback ').replace(/^vl(an)?/i, 'VLAN ');

// ----- modes & navigation -----
rule(/^enable$/, () => ({ t: 'Privileged EXEC mode', what: 'You moved from user EXEC (>) to privileged EXEC (#).', why: 'User mode only allows basic monitoring. Privileged mode unlocks show running-config, copy, debug, reload and access to configuration mode, so it should be protected with enable secret.' }));
rule(/^disable$/, () => ({ t: 'Back to user EXEC', what: 'You dropped from privileged EXEC (#) back to user EXEC (>).', why: 'Leave privileged mode when you are only monitoring, so nobody walking past your session gets full access.' }));
rule(/^configure terminal/, () => ({ t: 'Global configuration mode', what: 'The prompt changed to (config)#. Commands now change the running configuration in RAM immediately.', why: 'Every setting that affects the whole device (hostname, routing, ACLs, users) is entered here. Nothing is permanent until you copy it to NVRAM.' }));
rule(/^(end)$/, () => ({ t: 'Back to privileged EXEC', what: 'end (or Ctrl+Z) jumps straight from any configuration mode back to #.', why: 'You need privileged EXEC to verify your work with show commands and to save it.' }));
rule(/^exit$/, c => ({ t: 'Up one level', what: c.mode === 'config' ? 'exit left global configuration and returned to privileged EXEC.' : 'exit moved you up one configuration level (for example from interface mode back to global config).', why: 'IOS modes are nested. exit climbs one level; end returns to # in one step.' }));

// ----- device basics & security -----
rule(/^hostname (\S+)/, m => ({ t: 'Device name', what: `The device is now called ${m[1]}, and the prompt shows it.`, why: 'Unique hostnames tell you which device you are on, appear in CDP output and logs, and are required before RSA keys (SSH) can be generated.' }));
rule(/^enable secret/, () => ({ t: 'Enable secret', what: 'Privileged EXEC is now protected by a hashed password.', why: 'Without it, anyone at the console can reach # and change everything. enable secret is hashed (MD5/scrypt) and overrides enable password.' }));
rule(/^enable password/, () => ({ t: 'Enable password (legacy)', what: 'A clear-text privileged password was set.', why: 'It is weak (plain text or reversible type 7), so prefer enable secret. If both are set, the secret wins.' }));
rule(/^line console 0/, () => ({ t: 'Console line', what: 'You entered line configuration for the physical console port.', why: 'Anyone with a console cable gets a session here. Protect it with password + login (or login local).' }));
rule(/^line vty/, () => ({ t: 'VTY lines', what: 'You entered configuration for the virtual terminal lines used by Telnet/SSH.', why: 'Remote management arrives on VTY lines. Secure them with login local, transport input ssh and optionally an access-class ACL.' }));
rule(/^password /, () => ({ t: 'Line password', what: 'A password was set on this line.', why: 'A password alone does nothing until "login" tells the line to ask for it.' }));
rule(/^login local/, () => ({ t: 'Local user login', what: 'This line now asks for a username and password from the local user database.', why: 'Per-user accounts are better than one shared password: each admin has their own credentials, which SSH requires.' }));
rule(/^login$/, () => ({ t: 'Password check on', what: 'The line now asks for its password before giving a prompt.', why: 'Without login, the password you set is never checked, a classic mistake.' }));
rule(/^service password-encryption/, () => ({ t: 'Encrypt passwords in the config', what: 'Clear-text passwords in the configuration are now shown as type 7.', why: 'It stops "shoulder surfing" of show running-config. Type 7 is easily reversed, so it is not real security: use enable secret and username … secret.' }));
rule(/^banner motd/, () => ({ t: 'Login banner', what: 'A message-of-the-day banner is shown when someone connects.', why: 'It warns that access is restricted (useful legally) and can announce maintenance.' }));
rule(/^no ip domain-lookup/, () => ({ t: 'No DNS lookups for typos', what: 'The device won\'t try to resolve mistyped commands as hostnames.', why: 'Otherwise a typo freezes the console for seconds while it tries "Translating …".' }));
rule(/^ip domain-name (\S+)/, m => ({ t: 'Domain name', what: `The domain name is ${m[1]}.`, why: 'Hostname + domain name form the RSA key name, which is needed for SSH.' }));
rule(/^username (\S+)/, m => ({ t: 'Local user', what: `User account "${m[1]}" was created.`, why: 'Used by login local (console/VTY) and by SSH. Use "secret" so the password is hashed.' }));
rule(/^crypto key generate rsa/, () => ({ t: 'RSA keys for SSH', what: 'The device generated an RSA key pair.', why: 'SSH uses these keys to encrypt the session. 768 bits or more is needed for SSH version 2.' }));
rule(/^ip ssh version 2/, () => ({ t: 'SSH version 2', what: 'Only SSHv2 is accepted.', why: 'SSHv1 has known weaknesses. v2 is the secure standard.' }));
rule(/^transport input (.+)/, m => ({ t: 'Allowed remote protocols', what: `These VTY lines accept: ${m[1]}.`, why: '"transport input ssh" blocks Telnet, which sends passwords in clear text.' }));
rule(/^access-class (\S+)/, m => ({ t: 'Restrict who can log in', what: `ACL ${m[1]} now filters which source addresses may open VTY sessions.`, why: 'Even with good passwords, limiting management access to admin subnets reduces the attack surface.' }));
rule(/^clock set/, () => ({ t: 'Set the clock', what: 'The device\'s software clock was set manually.', why: 'Accurate time makes log timestamps meaningful. In production NTP keeps it right automatically.' }));

// ----- interfaces -----
rule(/^interface range (.+)/, m => ({ t: 'Several interfaces at once', what: `You are configuring ${m[1]} together.`, why: 'interface range applies the same settings to many ports in one go: faster and consistent.' }));
rule(/^interface (\S+(?: \S+)?)$/, m => ({ t: 'Interface configuration', what: `You are now configuring ${IFN(m[1])}.`, why: 'Addressing, switchport mode, VLANs, ACLs and NAT roles are all set per interface.' }));
rule(/^ip address (\S+) (\S+)/, m => ({ t: 'Interface IP address', what: `This interface is now ${m[1]} with mask ${m[2]}.`, why: 'The address puts the interface in a subnet. Hosts there use it as their default gateway, and the router adds a connected (C) route once the interface is up.' }));
rule(/^no shutdown/, () => ({ t: 'Enable the interface', what: 'The interface is no longer administratively down.', why: 'Router interfaces start shut down. Until you enable them, the link stays down and no connected route appears.' }));
rule(/^shutdown/, () => ({ t: 'Disable the interface', what: 'The interface is administratively down.', why: 'Used to disable unused ports (security), during maintenance, or to recover an err-disabled port (shutdown → no shutdown).' }));
rule(/^description/, () => ({ t: 'Interface description', what: 'A label was added to the interface.', why: 'Descriptions document what a port connects to, which helps when troubleshooting.' }));
rule(/^bandwidth (\d+)/, m => ({ t: 'Bandwidth value', what: `The interface now reports ${m[1]} kbps to routing protocols.`, why: 'It changes the OSPF cost (and QoS maths), not the real speed. Use it to steer path selection.' }));

// ----- switching -----
rule(/^vlan (\d+)/, m => ({ t: 'Create a VLAN', what: `VLAN ${m[1]} exists on this switch now.`, why: 'A VLAN is a separate broadcast domain. Ports placed in it can only talk directly to other ports in the same VLAN.' }));
rule(/^name (\S+)/, m => ({ t: 'VLAN name', what: `The VLAN is named ${m[1]}.`, why: 'Names make show vlan brief readable and document the VLAN\'s purpose.' }));
rule(/^switchport mode access/, () => ({ t: 'Access port', what: 'This port now carries a single (untagged) VLAN for an end device.', why: 'Hard-coding access mode stops DTP negotiating a trunk, which closes a VLAN-hopping hole.' }));
rule(/^switchport mode trunk/, () => ({ t: 'Trunk port', what: 'This port now carries many VLANs, tagged with 802.1Q.', why: 'Links between switches (or to a router-on-a-stick) must carry every VLAN that spans them.' }));
rule(/^switchport access vlan (\d+)/, m => ({ t: 'Assign the VLAN', what: `Frames on this port now belong to VLAN ${m[1]}.`, why: 'The host here can reach its VLAN\'s subnet. Traffic to other VLANs has to go through a router.' }));
rule(/^switchport trunk native vlan (\d+)/, m => ({ t: 'Native VLAN', what: `Untagged frames on this trunk belong to VLAN ${m[1]}.`, why: 'Both ends must match. Moving the native VLAN off VLAN 1 helps prevent double-tagging attacks.' }));
rule(/^switchport trunk allowed vlan/, () => ({ t: 'Allowed VLANs', what: 'This trunk\'s VLAN list was changed.', why: 'Only listed VLANs cross the trunk. Without "add", the command replaces the list, a common cause of outages.' }));
rule(/^switchport port-security/, () => ({ t: 'Port security', what: 'This port limits which/how many MAC addresses may use it.', why: 'It stops MAC flooding and unauthorised devices. A violation can drop, log, or err-disable the port.' }));
rule(/^spanning-tree portfast/, () => ({ t: 'PortFast', what: 'This access port goes straight to forwarding.', why: 'End hosts don\'t create loops, so they shouldn\'t wait 30+ seconds for STP. Pair it with BPDU Guard.' }));
rule(/^channel-group (\d+) mode (\S+)/, m => ({ t: 'EtherChannel member', what: `This port joins Port-channel ${m[1]} in ${m[2]} mode.`, why: 'Bundled links act as one logical link: more bandwidth, and STP doesn\'t block the extra links.' }));
rule(/^ip default-gateway (\S+)/, m => ({ t: 'Switch default gateway', what: `Management traffic to other subnets goes via ${m[1]}.`, why: 'A Layer 2 switch doesn\'t route. Without this, it can only be managed from its own subnet.' }));
rule(/^encapsulation dot1Q (\d+)/, m => ({ t: '802.1Q subinterface', what: `This subinterface handles frames tagged with VLAN ${m[1]}.`, why: 'With router-on-a-stick, each VLAN gets its own subinterface and gateway IP on one physical trunk link.' }));

// ----- routing -----
rule(/^ip route (\S+) (\S+) (\S+)(?: (\d+))?/, m => ({ t: m[1] === '0.0.0.0' ? 'Default route' : (m[4] ? 'Floating static route' : 'Static route'), what: `Traffic for ${m[1]} ${m[2]} is sent to ${m[3]}${m[4] ? ` (administrative distance ${m[4]})` : ''}.`, why: m[1] === '0.0.0.0' ? 'A default route catches every destination with no more specific match, typically toward the ISP.' : m[4] ? 'The higher AD keeps it out of the routing table until the primary route disappears: a backup path.' : 'Static routes are simple and predictable for small or stub networks, but they don\'t adapt to failures.' }));
rule(/^router ospf (\d+)/, m => ({ t: 'Start OSPF', what: `OSPF process ${m[1]} is running (the number is only locally significant).`, why: 'OSPF discovers neighbors and learns routes automatically, adapting when links fail.' }));
rule(/^router-id (\S+)/, m => ({ t: 'OSPF router ID', what: `This router identifies itself as ${m[1]} in OSPF.`, why: 'A fixed, predictable ID makes DR elections and troubleshooting easier. If neighbors already exist, it applies after clear ip ospf process.' }));
rule(/^network (\S+) (\S+) area (\S+)/, m => ({ t: 'Enable OSPF on interfaces', what: `Interfaces with an IP matching ${m[1]} / wildcard ${m[2]} now run OSPF in area ${m[3]}.`, why: 'Matching interfaces send Hellos to find neighbors, and their networks are advertised to other routers.' }));
rule(/^ip ospf (\d+) area (\S+)/, m => ({ t: 'OSPF on this interface', what: `This interface joins OSPF process ${m[1]}, area ${m[2]}.`, why: 'Same effect as a network statement, but configured on the interface: precise and easy to read.' }));
rule(/^passive-interface (\S+)/, m => ({ t: 'Passive interface', what: `OSPF stops sending Hellos on ${m[1]}, but still advertises its network.`, why: 'No routers live on a host LAN, so Hellos there only waste bandwidth and expose OSPF to attackers.' }));
rule(/^ip ospf priority (\d+)/, m => ({ t: 'DR priority', what: `This interface\'s OSPF priority is ${m[1]}.`, why: 'Highest priority wins the DR election (0 = never DR/BDR). Elections aren\'t preemptive, so clear the OSPF process to re-elect.' }));
rule(/^ip ospf cost (\d+)/, m => ({ t: 'OSPF cost', what: `This interface costs ${m[1]}.`, why: 'OSPF picks the lowest total cost path, so changing cost steers traffic.' }));
rule(/^ip ospf (hello|dead)-interval (\d+)/, m => ({ t: `OSPF ${m[1]} timer`, what: `${m[1] === 'hello' ? 'Hellos are sent' : 'A neighbor is declared down'} every ${m[2]} seconds.`, why: 'Timers must match on both ends or the adjacency fails.' }));
rule(/^auto-cost reference-bandwidth (\d+)/, m => ({ t: 'Reference bandwidth', what: `OSPF cost = ${m[1]} Mbps ÷ interface bandwidth.`, why: 'The default 100 Mbps gives every link of 100 Mbps and faster cost 1, so OSPF can\'t prefer faster links. Set it the same on all routers.' }));
rule(/^default-information originate/, () => ({ t: 'Share the default route', what: 'This router advertises its default route into OSPF (others see O*E2).', why: 'One edge router knows the way to the internet. This tells every other router automatically.' }));
rule(/^clear ip ospf/, () => ({ t: 'Restart OSPF', what: 'The OSPF process restarts, re-forming adjacencies.', why: 'Applies a new router ID and forces a new DR/BDR election.' }));

// ----- ACL / NAT / services -----
rule(/^access-list (\d+) (permit|deny) (.+)/, m => ({ t: `${+m[1] < 100 || (+m[1] >= 1300 && +m[1] < 2000) ? 'Standard' : 'Extended'} ACL entry`, what: `ACL ${m[1]} will ${m[2]} ${m[3]}.`, why: 'Entries are checked top-down, first match wins, and everything else hits the hidden "deny any" at the end.' }));
rule(/^ip access-list (standard|extended) (\S+)/, m => ({ t: 'Named ACL', what: `You are editing the ${m[1]} ACL "${m[2]}".`, why: 'Named ACLs are self-documenting and can be edited line by line using sequence numbers.' }));
rule(/^(\d+ )?(permit|deny) (.+)/, m => ({ t: 'ACL entry', what: `This ACL will ${m[2]} ${m[3]}.`, why: 'Order matters: put specific entries first. Unmatched traffic is dropped by the implicit deny.' }));
rule(/^ip access-group (\S+) (in|out)/, m => ({ t: 'Apply the ACL', what: `ACL ${m[1]} now filters traffic ${m[2] === 'in' ? 'arriving on' : 'leaving'} this interface.`, why: 'An ACL does nothing until it is applied. Standard ACLs go near the destination, extended ACLs near the source.' }));
rule(/^ip nat (inside|outside)$/, m => ({ t: `NAT ${m[1]} interface`, what: `This interface is on the NAT ${m[1]}.`, why: 'NAT only translates packets moving between an inside and an outside interface.' }));
rule(/^ip nat inside source static/, () => ({ t: 'Static NAT', what: 'A permanent one-to-one private ↔ public mapping was created.', why: 'Lets outside users reach an inside server at a fixed public address.' }));
rule(/^ip nat inside source list (\S+) (pool|interface) (\S+)( overload)?/, m => ({ t: m[4] || m[2] === 'interface' ? 'PAT (NAT overload)' : 'Dynamic NAT', what: `Inside addresses matched by ACL ${m[1]} are translated using ${m[2]} ${m[3]}${m[4] ? ' with overload' : ''}.`, why: m[4] ? 'Overload lets many inside hosts share one public IP, told apart by port numbers. This is how most networks reach the internet.' : 'Each inside host borrows a public address from the pool. When the pool runs out, new hosts fail.' }));
rule(/^ip nat pool (\S+)/, m => ({ t: 'NAT pool', what: `Pool ${m[1]} lists the public addresses NAT may use.`, why: 'Dynamic NAT/PAT takes addresses from this pool when translating.' }));
rule(/^network (\S+) (\S+)$/, m => ({ t: 'Pool network', what: `This DHCP pool hands out addresses from ${m[1]} with mask ${m[2]}.`, why: 'The router picks the pool whose network matches the interface (or relay giaddr) the request arrived on.' }));
rule(/^ip helper-address (\S+)/, m => ({ t: 'DHCP relay', what: `DHCP broadcasts on this interface are forwarded to ${m[1]} as unicast.`, why: 'Routers drop broadcasts. Without a relay, clients on this LAN can\'t reach a DHCP server on another network.' }));
rule(/^ip dhcp excluded-address/, () => ({ t: 'Reserve addresses', what: 'These addresses will never be leased.', why: 'Keep gateways, servers and printers on fixed addresses so DHCP never hands them out twice.' }));
rule(/^ip dhcp pool (\S+)/, m => ({ t: 'DHCP pool', what: `Pool ${m[1]} defines what clients receive.`, why: 'The router acts as a DHCP server, so hosts get their IP, gateway and DNS automatically.' }));
rule(/^default-router (\S+)/, m => ({ t: 'Gateway handed to clients', what: `Clients will use ${m[1]} as their default gateway.`, why: 'A wrong default-router means clients get an address but can\'t leave their subnet.' }));
rule(/^dns-server (\S+)/, m => ({ t: 'DNS handed to clients', what: `Clients will use ${m[1]} for name resolution.`, why: 'Without DNS, users can reach IPs but not names like www.cisco.com.' }));

// ----- save / verify -----
rule(/^(copy running-config startup-config|write)/, () => ({ t: 'Save the configuration', what: 'The running-config (RAM) was copied to the startup-config (NVRAM).', why: 'RAM is lost on reboot. Unsaved changes disappear after a power cut or reload.' }));
rule(/^show running-config/, () => ({ t: 'Active configuration', what: 'You displayed the configuration currently in RAM.', why: 'It is the quickest way to confirm exactly what is configured. Compare it with the startup-config to see unsaved changes.' }));
rule(/^show startup-config/, () => ({ t: 'Saved configuration', what: 'You displayed what is stored in NVRAM.', why: 'This is what the device loads at boot. "Not present" means nothing has been saved yet.' }));
rule(/^show ip interface brief/, () => ({ t: 'Interface summary', what: 'One line per interface: IP, status (Layer 1) and protocol (Layer 2).', why: 'The first troubleshooting command: "administratively down" = shutdown, "down/down" = cable/peer, "up/up" = OK.' }));
rule(/^show ip route/, () => ({ t: 'Routing table', what: 'You displayed every route this router knows, with its source code (C, L, S, O…).', why: 'The router can only forward to networks listed here (or via a default route). The longest prefix match wins.' }));
rule(/^show ip ospf neighbor/, () => ({ t: 'OSPF neighbors', what: 'You listed OSPF adjacencies with their state and DR/BDR role.', why: 'FULL means the databases are synchronised. A missing neighbor means a mismatch (area, timers, subnet, passive interface…).' }));
rule(/^show ip ospf interface/, () => ({ t: 'OSPF interface details', what: 'You viewed area, cost, timers, network type and DR/BDR per interface.', why: 'This is where timer, area and passive mistakes show up.' }));
rule(/^show ip protocols/, () => ({ t: 'Routing protocol summary', what: 'You viewed the router ID, networks, passive interfaces and route sources.', why: 'It quickly confirms what OSPF is configured to advertise.' }));
rule(/^show vlan/, () => ({ t: 'VLAN table', what: 'You listed VLANs and the access ports in each.', why: 'Check that hosts are in the right VLAN. Trunk ports are not listed here.' }));
rule(/^show interfaces trunk/, () => ({ t: 'Trunk status', what: 'You listed trunks, their native VLAN and allowed/active VLANs.', why: 'A VLAN missing from a trunk is a common reason hosts can\'t reach their gateway.' }));
rule(/^show mac(-| )address-table/, () => ({ t: 'MAC address table', what: 'You listed which MAC address was learned on which port and VLAN.', why: 'Switches learn source MACs and forward on destination MACs. This table shows what the switch knows.' }));
rule(/^show (ip )?arp/, () => ({ t: 'ARP table', what: 'You listed IP-to-MAC mappings learned by this router.', why: 'A router needs the next hop\'s MAC address to build each outgoing frame.' }));
rule(/^show access-lists|^show ip access-lists/, () => ({ t: 'ACL contents', what: 'You listed each ACL entry with its match counters.', why: 'Counters show which line is really permitting or denying traffic.' }));
rule(/^show ip nat translations/, () => ({ t: 'NAT table', what: 'You listed the current private ↔ public translations.', why: 'An empty table usually means the inside/outside roles or the NAT ACL are wrong.' }));
rule(/^show ip nat statistics/, () => ({ t: 'NAT statistics', what: 'You viewed hits/misses and the inside/outside interfaces.', why: 'Misses mean packets didn\'t match the NAT rule or the pool ran out.' }));
rule(/^show cdp neighbors/, () => ({ t: 'CDP neighbors', what: 'You listed directly connected Cisco devices and the ports between you.', why: 'It maps the topology without opening every device.' }));
rule(/^show (clock|flash|version)/, m => ({ t: `show ${m[1]}`, what: `You displayed the device ${m[1] === 'flash' ? 'flash file system (the IOS image lives here)' : m[1]}.`, why: 'Useful for inventory, upgrades and checking timestamps.' }));
rule(/^show etherchannel summary/, () => ({ t: 'EtherChannel status', what: 'You viewed each Port-channel and its member ports.', why: 'SU/P flags mean the bundle is up. Members flagged differently have a mismatch.' }));
rule(/^show port-security/, () => ({ t: 'Port security status', what: 'You viewed secure MACs, the violation mode and the violation count.', why: 'Confirms whether a port is protected or has been err-disabled by a violation.' }));

// ----- PC commands -----
rule(/^ipconfig \/renew|^ipconfig \/dhcp|^dhcp/, () => ({ t: 'Ask DHCP for an address', what: 'The PC ran the DHCP process (Discover, Offer, Request, Ack).', why: 'Hosts get their IP, mask, gateway and DNS automatically instead of typing them in.' }));
rule(/^ipconfig (\d+\.\d+\.\d+\.\d+)/, m => ({ t: 'Static IP on the PC', what: `The PC now uses ${m[1]}.`, why: 'The address must be in the LAN\'s subnet and the gateway must be the router interface on that LAN.' }));
rule(/^ipconfig/, () => ({ t: 'PC IP settings', what: 'You displayed the PC\'s IP address, mask and default gateway.', why: 'The first check when a host can\'t communicate: wrong subnet or wrong gateway are the usual faults.' }));
rule(/^arp/, () => ({ t: 'PC ARP cache', what: 'You displayed the IP-to-MAC mappings the PC has learned.', why: 'For remote destinations you will only see the gateway\'s MAC, because frames go to the router.' }));
rule(/^(ping|tracert|traceroute)\b/, m => ({ t: m[1] === 'ping' ? 'Test reachability' : 'Trace the path', what: m[1] === 'ping' ? 'ICMP Echo Requests were sent. Replies prove a two-way path.' : 'Packets with increasing TTL reveal each router on the path.', why: m[1] === 'ping' ? 'Ping tests Layer 3 end to end. A failure means a problem at some layer along the way: the animation shows where.' : 'Traceroute shows where a path stops, which narrows down the faulty hop.' }));
rule(/^(http|https|ftp|web)\b/, m => ({ t: `${m[1].toUpperCase()} test`, what: `The PC tried to open a ${m[1].toUpperCase()} connection.`, why: 'Unlike ping, this tests a specific TCP port, which is exactly what extended ACLs filter.' }));

export function explainCommand(cmd, ctx = {}) {
  if (!cmd) return null;
  for (const [re, fn] of R) { const m = cmd.match(re); if (m) return fn(m, ctx); } // e.g. "no shutdown" has its own rule
  const c = cmd.replace(/^no /, '');
  for (const [re, fn] of R) {
    const m = c.match(re);
    if (m) {
      const e = fn(m, ctx);
      if (cmd.startsWith('no ')) return { t: `Undo: ${e.t}`, what: `"no" removed this setting: ${e.what.charAt(0).toLowerCase() + e.what.slice(1)}`, why: 'Prefixing a command with "no" reverses it or restores the default.' };
      return e;
    }
  }
  return null;
}
