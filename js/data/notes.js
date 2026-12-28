// Condensed study notes. Markdown subset: #, ##, lists, tables, ``` code, > tip, **bold**, `code`.
export const NOTES = [
{ id: 'osi', d: '1', title: 'OSI, TCP/IP & ports', body: `
## Layers and PDUs
| OSI layer | TCP/IP | PDU | Devices / examples |
|---|---|---|---|
| 7 Application, 6 Presentation, 5 Session | Application | Data | HTTP, DNS, SSH |
| 4 Transport | Transport | Segment (TCP) / Datagram (UDP) | Port numbers |
| 3 Network | Internet | Packet | Router, IP, ICMP |
| 2 Data link | Network access | Frame | Switch, MAC, 802.1Q |
| 1 Physical | Network access | Bits | Cables, hubs, radio |

## TCP vs UDP
- **TCP**: connection-oriented (3-way handshake SYN, SYN-ACK, ACK), sequencing, ACKs, windowing (flow control), retransmission. 20-byte header.
- **UDP**: connectionless, best effort, 8-byte header. Used for voice/video, DNS queries, DHCP, TFTP, SNMP, syslog, NTP.

## Ports to memorise
| Port | Protocol | Port | Protocol |
|---|---|---|---|
| 20/21 TCP | FTP | 69 UDP | TFTP |
| 22 TCP | SSH | 80 TCP | HTTP |
| 23 TCP | Telnet | 110 TCP | POP3 |
| 25 TCP | SMTP | 123 UDP | NTP |
| 53 UDP/TCP | DNS | 161/162 UDP | SNMP / traps |
| 67/68 UDP | DHCP server / client | 443 TCP | HTTPS |
| 514 UDP | Syslog | 49 TCP | TACACS+ |
| 1812/1813 UDP | RADIUS | 5246/5247 UDP | CAPWAP |
` },
{ id: 'cabling', d: '1', title: 'Cabling, interfaces & errors', body: `
## Copper and fiber
- Twisted pair: **100 m** max. Straight-through connects unlike devices (PC–switch). Crossover connects like devices; Auto-MDIX makes this mostly irrelevant.
- **Multimode fiber**: larger core (50/62.5 µm), LED/VCSEL, shorter distances (hundreds of metres), cheaper.
- **Single-mode fiber**: ~9 µm core, laser, long distances (km), more expensive.
- PoE: 802.3af 15.4 W · 802.3at (PoE+) 30 W · 802.3bt up to 90 W.

## Interface problems (show interfaces)
| Symptom | Likely cause |
|---|---|
| Late collisions, CRC errors on the half-duplex side | Duplex mismatch |
| CRC / input errors | Bad cable, EMI, duplex |
| Runts (<64 B) / giants | Collisions, NIC faults, MTU mismatch |
| Output drops | Congestion (output queue full) |
| "administratively down" | \`shutdown\` configured |
| "down/down" | No cable, far end shut, bad cable |
| "up/down" | Layer 2 issue (encapsulation, keepalives, clocking) |

> Always set speed/duplex the same on both ends, or leave both on auto.
` },
{ id: 'subnet', d: '1', title: 'IPv4 addressing & subnetting', body: `
## Private and special ranges
- RFC 1918: **10.0.0.0/8**, **172.16.0.0/12** (172.16–31), **192.168.0.0/16**
- 127.0.0.0/8 loopback · 169.254.0.0/16 APIPA (DHCP failed) · 224.0.0.0/4 multicast

## Fast subnetting method
1. Find the "interesting" octet (where the mask isn't 255 or 0).
2. Block size = 256 − mask value in that octet.
3. The network address is the multiple of the block size at or just below the host's value.
4. Broadcast = next network − 1. Usable range = network + 1 … broadcast − 1.

| Prefix | Mask | Block | Hosts |
|---|---|---|---|
| /24 | 255.255.255.0 | 256 | 254 |
| /25 | .128 | 128 | 126 |
| /26 | .192 | 64 | 62 |
| /27 | .224 | 32 | 30 |
| /28 | .240 | 16 | 14 |
| /29 | .248 | 8 | 6 |
| /30 | .252 | 4 | 2 |
| /31 | .254 | 2 | 2 (point-to-point only, RFC 3021) |
| /23 | 255.255.254.0 | 2 (3rd octet) | 510 |
| /22 | 255.255.252.0 | 4 (3rd octet) | 1022 |
| /20 | 255.255.240.0 | 16 (3rd octet) | 4094 |

**Example:** 172.16.45.130/26 → block 64 → network .128, broadcast .191, hosts .129–.190.

## VLSM
Allocate the **largest** subnets first, then carve the remaining space for smaller ones. Point-to-point links get /30 (or /31).

## Wildcard masks
Wildcard = 255.255.255.255 − subnet mask. 0 = must match, 1 = ignore. \`host x\` = 0.0.0.0 · \`any\` = 255.255.255.255.
` },
{ id: 'ipv6', d: '1', title: 'IPv6', body: `
## Notation
- 128 bits as 8 hextets. Drop leading zeros in each hextet. Replace **one** run of all-zero hextets with \`::\`.
- 2001:0DB8:0000:0000:0A00:0000:0000:0001 → **2001:DB8::A00:0:0:1**

## Address types
| Type | Prefix | Notes |
|---|---|---|
| Global unicast | 2000::/3 | Routable on the internet |
| Unique local | FC00::/7 (FD00::/8) | Like RFC 1918 |
| Link-local | FE80::/10 | Auto-created on every IPv6 interface; used as next hop by routing protocols |
| Multicast | FF00::/8 | FF02::1 all nodes, FF02::2 all routers, FF02::1:FFxx:xxxx solicited-node |
| Anycast | (any unicast) | Same address on many devices, nearest one answers |
| Loopback / unspecified | ::1 / :: | |

## Getting an address
- **Static** (\`ipv6 address 2001:db8:1::1/64\`), **EUI-64** (\`ipv6 address 2001:db8:1::/64 eui-64\`)
- **SLAAC**: the host builds its address from the RA prefix. **Stateless DHCPv6**: SLAAC + DHCPv6 for DNS. **Stateful DHCPv6**: everything from DHCPv6.
- Modified EUI-64: split the MAC, insert **FFFE**, flip the **7th bit**: 00-1A-2B-3C-4D-5E → 021A:2BFF:FE3C:4D5E

## Router config
\`\`\`
ipv6 unicast-routing
interface g0/0
 ipv6 address 2001:db8:acad:1::1/64
ipv6 route ::/0 2001:db8:acad:ff::2
ipv6 route ::/0 g0/1 fe80::2      (link-local next hop needs the exit interface)
\`\`\`
` },
{ id: 'wireless', d: '1', title: 'Wireless fundamentals & architectures', body: `
## RF basics
- 2.4 GHz: longer range, more interference, **non-overlapping channels 1, 6, 11**.
- 5 GHz: many more non-overlapping channels, shorter range. 6 GHz: Wi-Fi 6E.
- 802.11n = Wi-Fi 4 · 802.11ac = Wi-Fi 5 · 802.11ax = Wi-Fi 6/6E.
- **SSID** = network name. **BSSID** = AP radio MAC. **BSS** = one AP and its clients. **ESS** = several APs with the same SSID (roaming).

## Architectures
- **Autonomous AP**: each AP configured on its own.
- **Lightweight AP + WLC**: split-MAC. **CAPWAP** tunnels: control UDP 5246 (DTLS), data UDP 5247.
- **Cloud-managed**: e.g. Meraki, managed from the cloud dashboard.

## AP modes
| Mode | Purpose |
|---|---|
| Local | Default: serves clients, tunnels traffic to the WLC |
| FlexConnect | Switches traffic locally, survives WLC loss (branches) |
| Monitor | Rogue detection / IDS, no clients |
| Sniffer | Captures frames for analysis |
| SE-Connect | Spectrum analysis |
| Bridge/Mesh | Point-to-point and mesh links |

## Connections
- Local-mode AP → **access port**. FlexConnect AP with several local VLANs → **trunk**.
- WLC → **trunk(s)**; LAG = EtherChannel with **mode on** on the switch.

## Security
WPA (TKIP) → WPA2 (AES-CCMP) → WPA3 (SAE for Personal, 192-bit mode for Enterprise). Personal = PSK. Enterprise = 802.1X/EAP + RADIUS.
` },
{ id: 'vlans', d: '2', title: 'VLANs, trunks & inter-VLAN routing', body: `
## VLANs
- Normal range 1–1005 (1002–1005 reserved), extended 1006–4094. VLAN 1 is the default and can't be deleted.
- Each VLAN = one broadcast domain = one IP subnet.

\`\`\`
vlan 10
 name Sales
interface f0/5
 switchport mode access
 switchport access vlan 10
 switchport voice vlan 150        (IP phone + PC on one port)
\`\`\`

## Trunks (802.1Q)
- Adds a 4-byte tag (12-bit VLAN ID). The **native VLAN** is untagged and must match on both ends.
\`\`\`
interface g0/1
 switchport mode trunk
 switchport trunk native vlan 99
 switchport trunk allowed vlan 10,20,99      (replaces the list! use "add" to append)
 switchport nonegotiate                       (disable DTP)
\`\`\`

## DTP results
| Side A | Side B | Result |
|---|---|---|
| trunk | trunk / desirable / auto | Trunk |
| desirable | desirable / auto | Trunk |
| auto | auto | **Access** |
| access | trunk | Misconfiguration |

## Inter-VLAN routing
**Router-on-a-stick:**
\`\`\`
interface g0/0/1.10
 encapsulation dot1Q 10
 ip address 192.168.10.1 255.255.255.0
interface g0/0/1
 no shutdown
\`\`\`
**Multilayer switch:** \`ip routing\` + \`interface vlan 10\` → \`ip address …\`

## Verify
\`show vlan brief\` · \`show interfaces trunk\` · \`show interfaces f0/5 switchport\`
` },
{ id: 'stp', d: '2', title: 'STP / RSTP & EtherChannel', body: `
## STP election
1. **Root bridge**: lowest Bridge ID = priority (default 32768 + VLAN ID) + MAC.
2. **Root port** on each non-root switch: lowest cost to root → lowest sender BID → lowest sender port ID.
3. **Designated port** per segment: lowest root cost (on the root, every port is designated).
4. Everything else is blocked (**alternate**).

| Speed | Cost (short) |
|---|---|
| 10 Mbps | 100 |
| 100 Mbps | 19 |
| 1 Gbps | 4 |
| 10 Gbps | 2 |

## RSTP (802.1w) / Rapid PVST+
- States: **discarding, learning, forwarding**. Roles: root, designated, alternate, backup.
- \`spanning-tree mode rapid-pvst\` · \`spanning-tree vlan 10 root primary\` (or \`priority 24576\`, in multiples of 4096)

## Protection features
| Feature | What it does |
|---|---|
| PortFast | Access port goes straight to forwarding |
| BPDU Guard | Err-disables a PortFast port that receives a BPDU |
| Root Guard | Blocks a port that receives superior BPDUs (protects root placement) |
| Loop Guard | Blocks a port that stops receiving BPDUs (unidirectional links) |
| BPDU Filter | Stops sending/processing BPDUs (risky) |

## EtherChannel
| Protocol | Modes | Forms with |
|---|---|---|
| LACP (802.3ad) | active / passive | active–active, active–passive |
| PAgP (Cisco) | desirable / auto | desirable–desirable, desirable–auto |
| Static | on | on–on only |

\`\`\`
interface range f0/1 - 2
 channel-group 1 mode active
interface port-channel 1
 switchport mode trunk
\`\`\`
Members must match speed, duplex, mode and VLANs. Verify with \`show etherchannel summary\` (SU = Layer 2 in use, P = bundled).
` },
{ id: 'mgmt', d: '2', title: 'CDP/LLDP, management access & AAA', body: `
## Discovery
- **CDP**: Cisco, on by default, every 60 s, holdtime 180 s. \`show cdp neighbors [detail]\`, \`no cdp run\`, \`no cdp enable\`.
- **LLDP** (802.1AB): open standard. \`lldp run\`, \`lldp transmit/receive\`, \`show lldp neighbors\`.
> Disable CDP/LLDP on edge ports facing untrusted networks: it leaks device info.

## Management access
- Console, VTY (Telnet 23 / **SSH 22**), HTTP/HTTPS GUI, SNMP, cloud-managed.
- Layer 2 switch remote management: \`interface vlan 99\` + IP + \`ip default-gateway\`.

## SSH setup
\`\`\`
hostname R1
ip domain-name ccna-lab.com
username admin secret Admin123
crypto key generate rsa         (1024 bits; at least 768 for SSHv2)
ip ssh version 2
line vty 0 4
 login local
 transport input ssh
\`\`\`

## AAA
- Authentication (who), Authorization (what), Accounting (what you did).
- **TACACS+**: Cisco, TCP 49, encrypts the whole payload, separates AAA → device administration.
- **RADIUS**: open standard, UDP 1812/1813, encrypts only the password → network access / 802.1X.
- 802.1X roles: supplicant (client) → authenticator (switch/WLC) → authentication server (RADIUS/ISE).
` },
{ id: 'routing', d: '3', title: 'Routing table, AD & static routes', body: `
## Reading a route
\`O    10.1.0.0/16 [110/20] via 10.0.0.2, 00:12:44, GigabitEthernet0/0\`
code · prefix/mask · [administrative distance / metric] · next hop · age · exit interface

Codes: **C** connected, **L** local /32, **S** static, **O** OSPF, **D** EIGRP, **R** RIP, **B** BGP, \`*\` candidate default, **E2** OSPF external type 2, **IA** OSPF inter-area.

## How the router decides
1. **Longest prefix match**: the most specific route always wins for forwarding.
2. For the *same* prefix from different sources → lowest **AD** is installed.
3. Within one protocol → lowest **metric** (equal-cost paths load balance).

| Source | AD |
|---|---|
| Connected | 0 |
| Static | 1 |
| eBGP | 20 |
| EIGRP internal | 90 |
| OSPF | 110 |
| RIP | 120 |
| EIGRP external | 170 |
| iBGP | 200 |

## Static routes
\`\`\`
ip route 192.168.2.0 255.255.255.0 10.0.0.2          (next hop)
ip route 192.168.2.0 255.255.255.0 g0/1 10.0.0.2     (fully specified)
ip route 0.0.0.0 0.0.0.0 209.165.200.225             (default route)
ip route 192.168.2.10 255.255.255.255 10.0.0.2       (host route)
ip route 192.168.2.0 255.255.255.0 10.0.0.6 5        (floating: AD 5 > 1)
ipv6 route ::/0 2001:db8::1
\`\`\`
> A floating static route only appears in the table when the better route disappears. Its AD must be higher than the primary's (e.g. > 110 to back up OSPF).
` },
{ id: 'ospf', d: '3', title: 'OSPFv2 single-area', body: `
## Basics
- Link-state, Dijkstra SPF, AD **110**, metric = **cost** = reference bandwidth (100 Mbps) / interface bandwidth.
- Hellos to **224.0.0.5**. DR/BDR use **224.0.0.6**. Hello/dead = **10/40** on broadcast and point-to-point links.
- Packets: Hello, DBD, LSR, LSU, LSAck. States: Down → Init → 2-Way → ExStart → Exchange → Loading → Full.

## Router ID
1. \`router-id\` command → 2. highest **loopback** IP → 3. highest active interface IP.
Changing it after adjacencies exist needs \`clear ip ospf process\`.

## Configuration
\`\`\`
router ospf 10
 router-id 1.1.1.1
 network 10.1.1.0 0.0.0.3 area 0        (wildcard mask!)
 network 192.168.10.1 0.0.0.0 area 0    (exact interface IP)
 passive-interface g0/0                 (LAN with no routers)
 auto-cost reference-bandwidth 10000    (Gig = 10, set on all routers)
 default-information originate          (advertise the static default → O*E2)
interface s0/0/0
 ip ospf 10 area 0                      (alternative to network statements)
 ip ospf cost 50
 ip ospf hello-interval 20              (dead auto-adjusts to 4×)
 ip ospf priority 255                   (0 = never DR/BDR)
 ip ospf network point-to-point         (no DR/BDR on this Ethernet link)
\`\`\`

## Neighbors must match
Area · subnet/mask · hello/dead · network type · authentication · stub flags · (MTU for FULL). Router IDs must be **unique**. Interface must **not be passive**.

## DR/BDR (multi-access networks)
- Highest **priority** (default 1), then highest **router ID**. Priority 0 = never.
- **Not preemptive**: a better router joining later won't take over. Force it with \`clear ip ospf process\`.
- DROTHER ↔ DROTHER = **2WAY** (normal). Everyone ↔ DR/BDR = **FULL**.

## Verify
\`show ip ospf neighbor\` · \`show ip ospf interface [brief]\` · \`show ip protocols\` · \`show ip route ospf\` · \`show ip ospf\`
` },
{ id: 'fhrp', d: '3', title: 'First-hop redundancy (HSRP/VRRP/GLBP)', body: `
Hosts have one default gateway. An FHRP shares a **virtual IP + virtual MAC** between routers, so the gateway survives a router failure.

| | HSRP | VRRP | GLBP |
|---|---|---|---|
| Standard | Cisco | IETF (RFC 5798) | Cisco |
| Roles | Active / Standby | Master / Backup | AVG + AVFs |
| Load balancing | Per group | Per group | Yes, multiple virtual MACs |
| Virtual MAC | 0000.0C07.ACxx (v1) | 0000.5E00.01xx | 0007.B400.xxyy |

- HSRP default priority **100**. Highest priority wins, then highest IP. **Preempt is off by default** (\`standby 1 preempt\`).
\`\`\`
interface g0/0
 standby version 2
 standby 1 ip 192.168.1.254
 standby 1 priority 110
 standby 1 preempt
\`\`\`
` },
{ id: 'nat', d: '4', title: 'NAT & PAT', body: `
## Terms
| Term | Meaning |
|---|---|
| Inside local | Private IP of the inside host |
| Inside global | Public IP representing the inside host |
| Outside global | Real IP of the outside host |
| Outside local | Outside host as seen from inside (usually = outside global) |

## Types
- **Static**: 1:1, permanent, lets outside hosts reach inside servers.
- **Dynamic**: 1:1 from a pool, first come first served. Pool exhausted = drops.
- **PAT / overload**: many:1 using port numbers (pool overload or interface overload).

\`\`\`
ip nat inside source static 172.16.16.1 64.100.50.1
access-list 1 permit 172.16.0.0 0.0.255.255
ip nat pool POOL 209.165.200.229 209.165.200.230 netmask 255.255.255.252
ip nat inside source list 1 pool POOL [overload]
ip nat inside source list 1 interface s0/1/0 overload
interface g0/0
 ip nat inside
interface s0/1/0
 ip nat outside
\`\`\`
## Verify / troubleshoot
\`show ip nat translations\` · \`show ip nat statistics\` (hits, misses, inside/outside interfaces) · \`clear ip nat translation *\`
> Common faults: missing \`ip nat inside\`/\`outside\`, an ACL that doesn't match the inside network, no route back to the global addresses.
` },
{ id: 'services', d: '4', title: 'DHCP, DNS, NTP, SNMP, Syslog, TFTP', body: `
## DHCPv4
DORA: **D**iscover (broadcast) → **O**ffer → **R**equest → **A**ck.
\`\`\`
ip dhcp excluded-address 192.168.10.1 192.168.10.10
ip dhcp pool LAN10
 network 192.168.10.0 255.255.255.0
 default-router 192.168.10.1
 dns-server 8.8.8.8
interface g0/0/0                (on the router facing the clients, if the server is remote)
 ip helper-address 10.1.1.1
interface g0/0/1
 ip address dhcp                (router as DHCP client)
\`\`\`
Verify: \`show ip dhcp binding\`, \`show ip dhcp pool\`. Clients: \`ipconfig /renew\`.

## DNS
Name → IP. UDP 53 (TCP for zone transfers). Router: \`ip name-server 8.8.8.8\`, \`ip domain-lookup\`. Use \`no ip domain-lookup\` in labs to stop typos being resolved.

## NTP
\`ntp server 10.1.1.1\` (client) · \`ntp master 3\` (server). Stratum = distance from the reference clock. Verify with \`show ntp status\` / \`associations\`.

## SNMP
Manager polls agents (**Get/Set**). Agents send **Traps** (no ACK) and **Informs** (ACK). Data lives in the MIB, identified by OIDs. v1/v2c = community strings in clear text. **v3 = authentication + encryption**.

## Syslog
| 0 Emergency | 1 Alert | 2 Critical | 3 Error | 4 Warning | 5 Notification | 6 Informational | 7 Debugging |
|---|---|---|---|---|---|---|---|
\`logging host 10.1.1.50\` · \`logging trap warnings\` → sends 0–4. Format: \`%FACILITY-SEVERITY-MNEMONIC: text\`.

## TFTP vs FTP
TFTP: UDP 69, no authentication, simple (IOS images and config backups). FTP: TCP 20/21, login, reliable.
\`copy running-config tftp:\` · \`copy tftp: running-config\`
` },
{ id: 'qos', d: '4', title: 'QoS', body: `
## Why
Voice needs ≤ **150 ms** one-way delay, ≤ **30 ms** jitter and ≤ **1%** loss. QoS manages bandwidth, delay, jitter and loss during congestion.

## Tools (per-hop behaviour)
| Tool | Function |
|---|---|
| Classification | Identify traffic (ACLs, NBAR, existing markings) |
| Marking | Set CoS (L2, 3 bits in 802.1Q) / DSCP (L3, 6 bits) |
| Queuing | CBWFQ (bandwidth per class), **LLQ** = CBWFQ + strict priority queue for voice |
| Congestion avoidance | **WRED**: randomly drop early to avoid tail drop / TCP global sync |
| Policing | Drop or re-mark above a rate. No buffering. Often at ingress / provider edge |
| Shaping | Buffer and delay to smooth to a rate. Egress, e.g. toward a slower WAN |

## Markings
- **EF (DSCP 46)** voice · **AF41 (34)** video · AFxy = class x, drop probability y · **CS** class selectors · 0 = default/best effort.
- Trust boundary: as close to the source as possible (e.g. at the IP phone / access switch).

## Models
Best effort (no QoS) · IntServ (RSVP reservations) · **DiffServ** (per-hop markings, scalable, the most common).
` },
{ id: 'security', d: '5', title: 'Security fundamentals & ACLs', body: `
## Concepts
Vulnerability = weakness · Threat = potential danger · Exploit = method of attack · Mitigation = countermeasure.
Attacks: DoS/DDoS, spoofing, on-path (MITM), ARP poisoning, MAC flooding, DHCP starvation/spoofing, VLAN hopping, phishing/social engineering, password attacks, malware (virus, worm, trojan, ransomware).
Security program: **user awareness**, **training**, **physical access control**.

## Device hardening
\`enable secret\` · \`service password-encryption\` (type 7, weak) · \`security passwords min-length 10\` · \`login block-for 120 attempts 3 within 60\` · \`exec-timeout 5\` · SSH only · disable unused ports and services · banners.
MFA = two different factor types (know / have / are). Certificates come from a CA (PKI).

## ACLs
| | Standard | Extended |
|---|---|---|
| Numbers | 1–99, 1300–1999 | 100–199, 2000–2699 |
| Matches | Source IP only | Protocol, src/dst IP, ports |
| Placement | Close to the **destination** | Close to the **source** |

- Processed top-down, first match wins, **implicit deny any** at the end.
- One ACL per interface, per direction, per protocol.
\`\`\`
access-list 1 deny 192.168.11.0 0.0.0.255
access-list 1 permit any
ip access-list extended WEB_ONLY
 10 permit tcp 172.22.34.96 0.0.0.15 host 172.22.34.62 eq www
 20 permit icmp 172.22.34.96 0.0.0.15 host 172.22.34.62
interface g0/1
 ip access-group WEB_ONLY in
line vty 0 4
 access-class 1 in
\`\`\`
Edit named ACLs by sequence number: \`15 permit …\` / \`no 15\`. Verify: \`show access-lists\` (match counters), \`show ip interface g0/1\`.

## Layer 2 security
- **Port security**: \`switchport port-security [maximum n] [mac-address sticky] [violation protect|restrict|shutdown]\`. Shutdown → err-disabled → recover with shutdown/no shutdown.
- **DHCP snooping**: trust uplinks; untrusted ports can't send Offers/Acks; builds the binding table.
- **DAI**: validates ARP against the snooping bindings.
- Mitigate VLAN hopping: disable DTP, use an unused native VLAN, shut unused ports.

## VPN / IPsec
Site-to-site (gateway ↔ gateway) vs remote access (client or clientless SSL). IPsec: **ESP** (encryption + integrity), AH (integrity only), IKE negotiates the SAs.

## AI/ML in security
ML baselines normal traffic and flags anomalies (threat detection, encrypted traffic analytics). Analysts still validate the alerts.
` },
{ id: 'wan', d: '1', title: 'WAN concepts & design', body: `
## WAN connection options
| Type | Examples |
|---|---|
| Private dedicated | Leased line (T1/E1, serial point-to-point) |
| Private switched | **MPLS** (Layer 3 VPN, labels), Metro Ethernet (Layer 2) |
| Public / internet | DSL, cable, fiber, 4G/5G, satellite + **VPN** for security |

- Topologies: point-to-point, hub-and-spoke, full mesh, partial mesh, dual-homed.
- Customer premises equipment (CPE) → demarcation point → service provider network.
- **SD-WAN** (Cisco Catalyst SD-WAN): centrally managed overlay across several transports (MPLS + internet), application-aware routing.

## Hierarchical campus design
- **Access**: end devices, PoE, port security, VLANs.
- **Distribution**: routing between VLANs, policy (ACLs), aggregation, FHRP.
- **Core**: fast transport, redundancy, no packet manipulation.
- **Two-tier / collapsed core** for smaller sites. **Spine-leaf** for data centers.
- Design goals: scalability, redundancy, performance, security, manageability.
` },
{ id: 'automation', d: '6', title: 'Automation & programmability', body: `
## Planes
Data plane (forwarding) · Control plane (routing protocols, STP) · Management plane (SSH, SNMP).
**SDN** centralises control and management in a **controller**.

## APIs
- **Northbound** (apps ↔ controller), usually **REST**.
- **Southbound** (controller ↔ devices): NETCONF, RESTCONF, OpenFlow, SNMP, CLI/SSH.
- NETCONF (XML, SSH 830) and RESTCONF (JSON/XML over HTTPS) use **YANG** data models.

## REST
Stateless, client-server, HTTP verbs:
| Verb | CRUD |
|---|---|
| POST | Create |
| GET | Read |
| PUT / PATCH | Update (replace / modify) |
| DELETE | Delete |
Status codes: 200 OK · 201 Created · 204 No Content · 400 Bad Request · **401 Unauthorized** · 403 Forbidden · **404 Not Found** · 500 Server Error. Auth tokens go in headers.

## JSON
\`{ "hostname": "R1", "vlans": [10, 20], "enabled": true, "location": null }\`
Objects \`{}\` hold key/value pairs (keys in double quotes). Arrays \`[]\` are ordered lists. Values: string, number, boolean, null, object, array.

## Configuration management
| Tool | Model | Language | Agent |
|---|---|---|---|
| **Ansible** | Push | YAML playbooks | Agentless (SSH) |
| **Terraform** | Declarative IaC | HCL | Agentless (APIs) |
| Puppet | Pull | Puppet DSL manifests | Agent |
| Chef | Pull | Ruby recipes/cookbooks | Agent |

## Cisco controllers
Catalyst Center (formerly DNA Center): campus / **SD-Access** (underlay = physical routed network, overlay = VXLAN/LISP virtual networks, fabric = both). SD-WAN Manager for WAN.

## AI in network operations (v1.1)
- **Predictive AI/ML**: forecast failures and capacity problems from telemetry, detect anomalies.
- **Generative AI**: draft configs, documentation and troubleshooting steps. **Always validate it** and never share secrets with it.
` },
{ id: 'troubleshooting', d: '3', title: 'Troubleshooting method & exam sims', body: `
## Structured approaches
- **Bottom-up** (physical first) · **Top-down** (application first) · **Divide-and-conquer** (start in the middle, e.g. ping) · **Follow-the-path** · **Compare configurations** with a working device.
- General process: define the problem → gather info → analyse → eliminate → hypothesise → test → solve → document.

## Sim question checklist
1. **Read the requirements twice.** Note every device, interface, number and name (names are case-sensitive).
2. Map the topology with \`show cdp neighbors\` and \`show ip interface brief\`.
3. Layer 1/2: interface status, \`show interfaces trunk\`, \`show vlan brief\`.
4. Layer 3: \`show ip route\`, \`show ip ospf neighbor\`, \`show ip protocols\`, ping and traceroute.
5. Services: \`show access-lists\`, \`show ip nat statistics\`, \`show ip dhcp binding\`.
6. Fix with minimal changes. Verify. **Save with \`copy run start\`** if asked.

## Classic faults
| Symptom | Check |
|---|---|
| OSPF neighbor missing | Area, hello/dead, mask, passive-interface, ACL blocking 224.0.0.5, duplicate RID |
| Inter-VLAN broken | dot1Q VLAN ID, allowed VLANs, native VLAN, host gateway |
| Host can't leave its subnet | Default gateway, mask |
| NAT not translating | inside/outside interfaces, ACL match, route to outside |
| DHCP fails on remote LAN | ip helper-address, excluded range, pool network |
| Port down | shutdown, err-disabled (port security / BPDU guard), speed/duplex |
` },
{ id: 'commands', d: '2', title: 'IOS command cheat sheet', body: `
## Modes
\`Router>\` user → \`enable\` → \`Router#\` privileged → \`configure terminal\` → \`Router(config)#\` → \`interface g0/0\` → \`(config-if)#\`. \`exit\` goes up one level. \`end\` / Ctrl+Z returns to privileged EXEC. \`do <cmd>\` runs EXEC commands from config mode.

## Help
\`?\` lists options · Tab completes · abbreviations work (\`sh ip int br\`) · ↑ history.

## Basic device setup
\`\`\`
hostname R1
no ip domain-lookup
enable secret class
line con 0
 password cisco
 login
 logging synchronous
banner motd #Authorized only#
service password-encryption
interface g0/0/0
 description LAN
 ip address 192.168.1.1 255.255.255.0
 no shutdown
copy running-config startup-config
\`\`\`

## Most-used show commands
| Command | Shows |
|---|---|
| show running-config | Active configuration |
| show ip interface brief | Interface IPs and status |
| show interfaces [x] | Counters, errors, speed/duplex |
| show ip route | Routing table |
| show ip ospf neighbor | OSPF adjacencies |
| show vlan brief | VLANs and access ports |
| show interfaces trunk | Trunks, native VLAN, allowed VLANs |
| show cdp neighbors | Directly connected Cisco devices |
| show access-lists | ACL entries and match counters |
| show ip nat translations | NAT table |
| show port-security interface x | Port security status |
| show etherchannel summary | Port-channel status |
| show spanning-tree | STP roles and states |
` },
];
