// CCNP ENCOR guided walkthroughs: labs the simulator cannot grade honestly (crypto, servers, telemetry, automation).
// Each page explains the idea, walks through the configuration, lists the commands, and ends with a short quiz.
// Written fresh for this app; only lab numbers and titles come from the NetAcad ENCOR v8 lab list.
const q = (q, o, a, x) => ({ q, o, a, x });

export const ENCOR_GUIDES = [
  {
    id: 'g-vtp', title: 'Implement VTP', source: 'ENCOR 5.1.2', topic: 'VLANs & Trunking', blueprint: 'Infrastructure',
    summary: 'VLAN Trunking Protocol: domains, server/client/transparent roles, versions 2 and 3, and how to avoid wiping a VLAN database.',
    intro: `VTP lets one switch (a **server**) advertise its VLAN list over trunks so other switches (**clients**) learn it automatically. Switches share VLANs only if they are in the same **VTP domain** (and use the same password). **Transparent** switches keep their own VLANs and just pass VTP messages on. Every change raises the **configuration revision number**, and a switch accepts any advertisement with a higher revision. That is the danger: plug in an old lab switch with a higher revision and it can overwrite every VLAN in the domain. VTPv3 fixes this with a single **primary server** that must be promoted before it can make changes.`,
    steps: `1. Make sure inter-switch links are trunks (VTP only travels over trunks).
2. On every switch: the same \`vtp domain\` name and \`vtp password\`, and the same \`vtp version\`.
3. Choose roles: one \`vtp mode server\`, the rest \`vtp mode client\` (or \`transparent\` for switches that should keep their own VLANs).
4. VTPv3: \`vtp version 3\`, then on the chosen switch \`vtp primary vlan\` (privileged EXEC) to make it the primary server.
5. Create a VLAN on the server and watch it appear on the clients with \`show vlan brief\`.
6. Before adding any switch to a production domain, reset its revision to 0 (change the domain name or set transparent mode and back).`,
    commands: [['vtp domain CCNP', 'Join (or create) the VTP domain'], ['vtp mode server | client | transparent | off', 'Choose the role'], ['vtp version 2 | 3', 'Protocol version (must match)'], ['vtp password <pw>', 'Shared secret for the domain'], ['vtp primary vlan', 'VTPv3: promote this switch to primary server (exec mode)']],
    verify: [['show vtp status', 'Domain, mode, version and configuration revision'], ['show vtp password', 'The configured password'], ['show vlan brief', 'Did the VLANs arrive?']],
    quiz: [q('A client shows revision 5, the server revision 3. What happens when they connect?', ['The server overwrites the client', 'The client\'s VLANs replace the server\'s', 'Nothing, clients never advertise', 'Both reset to 0'], 1, 'The higher revision wins, regardless of role. That is why switches must be reset before joining a domain.'),
      q('Which mode keeps its own VLANs but still forwards VTP advertisements?', ['Server', 'Client', 'Transparent', 'Off'], 2, 'Transparent switches relay VTP messages but ignore them for their own database.'),
      q('What does VTPv3 add to prevent accidental overwrites?', ['Encryption', 'A primary server that must be promoted to make changes', 'Per-port VTP', 'Automatic pruning only'], 1, 'Only the primary server can change the VLAN database in VTPv3.')],
    labs: ['en-etherchannel'],
  },
  {
    id: 'g-vrf', title: 'Implement VRF-Lite', source: 'ENCOR 6.1.3', topic: 'Virtualization', blueprint: 'Virtualization',
    summary: 'Split one router into several independent routing tables with VRFs, so overlapping customer networks can share the same hardware.',
    intro: `A **VRF** (Virtual Routing and Forwarding instance) is a separate routing table inside one router. Interfaces are assigned to a VRF, and packets that arrive on them are routed only with that VRF's table. Two customers can use the same 192.168.1.0/24 on one router without conflict. **VRF-Lite** means doing this without MPLS: each VRF needs its own interface (often 802.1Q subinterfaces) on every hop, and each VRF runs its own routing (static routes or a per-VRF OSPF process).`,
    steps: `1. Create the VRFs: \`vrf definition CUSTOMER-A\` → \`address-family ipv4\` (and \`ipv6\` if needed). Repeat for CUSTOMER-B.
2. Assign interfaces: under each interface or subinterface, \`vrf forwarding CUSTOMER-A\`. **This erases the interface IP**, so re-enter \`ip address\` afterwards.
3. Between routers, use one subinterface per VRF (e.g. G0/0/0.10 for A, G0/0/0.20 for B) on the same physical link.
4. Route per VRF: \`ip route vrf CUSTOMER-A 0.0.0.0 0.0.0.0 10.10.1.2\`, or \`router ospf 10 vrf CUSTOMER-A\`.
5. Test with VRF-aware tools: \`ping vrf CUSTOMER-A 192.168.1.1\`, \`show ip route vrf CUSTOMER-A\`.`,
    commands: [['vrf definition NAME', 'Create a VRF (newer multi-AF syntax)'], [' address-family ipv4', 'Enable IPv4 for the VRF'], ['vrf forwarding NAME', 'Put an interface in the VRF (re-add its IP!)'], ['ip route vrf NAME prefix mask next-hop', 'Static route inside a VRF'], ['router ospf 10 vrf NAME', 'An OSPF process for one VRF']],
    verify: [['show vrf', 'VRFs and their interfaces'], ['show ip route vrf NAME', 'One VRF\'s routing table'], ['ping vrf NAME x.x.x.x', 'Ping using that VRF\'s table'], ['show ip interface brief', 'Global view of all interfaces']],
    quiz: [q('Why must the IP address be re-entered after "vrf forwarding"?', ['It is a bug', 'Moving the interface to a new routing table removes its address', 'VRFs use DHCP', 'It isn\'t needed'], 1, 'IOS clears the IPv4/IPv6 address because it belonged to the global table.'),
      q('Two VRFs both use 10.0.0.0/24. Does that conflict?', ['Yes, always', 'No, each VRF has its own table', 'Only with OSPF', 'Only on the same interface'], 1, 'Overlapping address space is the main reason VRFs exist.'),
      q('What does "Lite" mean in VRF-Lite?', ['IPv4 only', 'No MPLS: VRFs are carried hop by hop on separate interfaces', 'Only 2 VRFs', 'No routing protocols'], 1, 'Full MPLS VPNs carry VRFs across the core with labels; VRF-Lite needs a per-VRF link at every hop.')],
    labs: ['en-static'],
  },
  {
    id: 'g-ospf-sum', title: 'OSPFv2 Route Summarization and Filtering', source: 'ENCOR 9.1.3', topic: 'OSPF', blueprint: 'Infrastructure',
    summary: 'Shrink routing tables with inter-area and external summaries, and control which routes enter an area or the routing table.',
    intro: `OSPF can only summarise at area borders. An **ABR** summarises networks of one area into a single Type 3 LSA for the others with \`area X range\`. An **ASBR** summarises redistributed (external) routes with \`summary-address\`. A good summary needs contiguous addressing per area. Filtering also happens at those borders: \`area X filter-list prefix\` stops Type 3 LSAs entering or leaving an area, \`area X range … not-advertise\` hides a range completely, and a \`distribute-list in\` only keeps a route out of the local routing table (the LSA is still in the database).`,
    steps: `1. Look at a non-backbone router's table: many /24 O IA routes from one area.
2. On that area's ABR: \`router ospf 1\` → \`area 1 range 10.1.0.0 255.255.252.0\`. Other areas now see one summary; the ABR adds a discard route to Null0 for the summary.
3. Optionally set the summary's cost: \`area 1 range 10.1.0.0 255.255.252.0 cost 50\`.
4. Filter: build \`ip prefix-list NO-LAB deny 10.1.3.0/24\` + \`ip prefix-list NO-LAB permit 0.0.0.0/0 le 32\`, then \`area 2 filter-list prefix NO-LAB in\` on the ABR.
5. Compare \`show ip ospf database summary\` before and after.`,
    commands: [['area 1 range 10.1.0.0 255.255.252.0', 'Inter-area summary on an ABR'], ['area 1 range … not-advertise', 'Hide a range from other areas'], ['summary-address 172.16.0.0 255.255.0.0', 'Summarise external routes on an ASBR'], ['area 2 filter-list prefix NAME in|out', 'Filter Type 3 LSAs at an ABR'], ['distribute-list prefix NAME in', 'Keep routes out of the local RIB only']],
    verify: [['show ip route ospf', 'Is the summary there and the specifics gone?'], ['show ip ospf database summary', 'Type 3 LSAs per area'], ['show ip route 10.1.0.0 255.255.252.0', 'The Null0 discard route on the ABR']],
    quiz: [q('Where can an OSPF inter-area summary be configured?', ['Any router', 'On an ABR', 'On an ASBR only', 'On the DR'], 1, 'Type 3 LSAs are created by ABRs, so area range lives there.'),
      q('Why does the ABR install a summary route to Null0?', ['To advertise it', 'To drop traffic for unused parts of the summary instead of looping', 'For OSPF hellos', 'It is a bug'], 1, 'Packets for addresses inside the summary that don\'t exist are discarded locally.'),
      q('A distribute-list in under OSPF...', ['Removes the LSA from the LSDB', 'Only stops the route being installed in that router\'s table', 'Filters hellos', 'Summarises routes'], 1, 'Link-state databases must stay identical in an area, so distribute-lists only affect the local RIB.')],
    labs: ['en-ospf-multi'],
  },
  {
    id: 'g-ospfv3', title: 'Implement Multiarea OSPFv3', source: 'ENCOR 10.1.2', topic: 'OSPF', blueprint: 'Infrastructure',
    summary: 'OSPF for IPv6 (and IPv4) using the address-family configuration: interface-based enablement, link-local neighbours, new LSA types.',
    intro: `OSPFv3 keeps OSPF's areas, SPF and DR logic, but runs over IPv6 link-local addresses and is enabled **per interface** instead of with network statements. With the **address-family** style one OSPFv3 process can route both IPv6 and IPv4. Router IDs are still 32-bit dotted numbers: on an IPv6-only router you must set one by hand. Two new LSA types appear: **Link (Type 8)** for link-local info and **Intra-Area Prefix (Type 9)**, which separates prefixes from topology.`,
    steps: `1. \`ipv6 unicast-routing\` on every router.
2. \`router ospfv3 1\` → \`router-id 1.1.1.1\` → \`address-family ipv6 unicast\` (and \`address-family ipv4 unicast\` for dual stack).
3. On each interface: \`ospfv3 1 ipv6 area 0\` (or \`area 1\`), and \`ospfv3 1 ipv4 area 0\` for IPv4.
4. ABR/area design exactly as in OSPFv2: each non-backbone area touches area 0.
5. Optional: \`passive-interface\`, \`default-information originate\` and \`area 1 range\` inside the address family.`,
    commands: [['router ospfv3 1', 'Start the OSPFv3 process'], [' router-id 1.1.1.1', 'Required if no IPv4 address exists'], [' address-family ipv6 unicast', 'IPv6 routing inside the process'], ['ospfv3 1 ipv6 area 0', 'Enable on an interface'], ['ospfv3 1 ipv4 area 0', 'IPv4 over OSPFv3 on that interface']],
    verify: [['show ospfv3 neighbor', 'Neighbours (identified by router ID)'], ['show ospfv3 interface brief', 'Interfaces, areas, costs'], ['show ipv6 route ospf', 'OSPF routes (O, OI, OE2)'], ['show ospfv3 database', 'Includes Link and Intra-Area-Prefix LSAs']],
    quiz: [q('Which addresses do OSPFv3 neighbours use as next hops?', ['Global unicast', 'Link-local', 'Multicast ff02::5', 'Loopback'], 1, 'OSPFv3 packets are sourced from link-local addresses, so routes point at link-local next hops.'),
      q('How is OSPFv3 enabled on a link?', ['network statement', 'Interface command ospfv3 <pid> ipv6 area <a>', 'ipv6 enable', 'It is automatic'], 1, 'There are no network statements in OSPFv3.'),
      q('Why might "router-id" be mandatory?', ['For authentication', 'An IPv6-only router has no IPv4 address to borrow an ID from', 'For DR election', 'It never is'], 1, 'The router ID is still a 32-bit number.')],
    labs: ['en-ospf-multi'],
  },
  {
    id: 'g-mpbgp', title: 'Implement MP-BGP', source: 'ENCOR 11.1.3', topic: 'BGP', blueprint: 'Infrastructure',
    summary: 'Multiprotocol BGP: carry IPv4 and IPv6 routes over one session, activating each address family per neighbour.',
    intro: `MP-BGP adds **address families** to BGP, so the same protocol can carry IPv4 unicast, IPv6 unicast, VPNv4 and more. Neighbours are still defined once with \`remote-as\`, but each address family must be **activated** for that neighbour. With \`no bgp default ipv4-unicast\` nothing is exchanged until you activate it, which keeps configurations explicit. An IPv6 prefix can even be carried over an IPv4 session, but then its next hop is IPv4-mapped and usually needs a route-map to fix; the clean design is an IPv6 session for IPv6 routes.`,
    steps: `1. \`router bgp 6500\` → \`bgp router-id 1.1.1.1\` → \`no bgp default ipv4-unicast\`.
2. Define neighbours: \`neighbor 10.1.2.2 remote-as 500\` and \`neighbor 2001:db8:acad:1012::2 remote-as 500\`.
3. \`address-family ipv4\` → \`neighbor 10.1.2.2 activate\` → \`network …\`.
4. \`address-family ipv6\` → \`neighbor 2001:db8:acad:1012::2 activate\` → \`network 2001:db8:acad:1000::/64\`.
5. Check each family separately.`,
    commands: [['no bgp default ipv4-unicast', 'Don\'t auto-activate IPv4 for new neighbours'], ['address-family ipv6 unicast', 'Enter the IPv6 family'], ['neighbor X activate', 'Exchange this family with neighbour X'], ['network 2001:db8:1::/64', 'Advertise an IPv6 prefix']],
    verify: [['show bgp ipv4 unicast summary', 'IPv4 sessions and prefix counts'], ['show bgp ipv6 unicast summary', 'IPv6 sessions'], ['show bgp ipv6 unicast', 'IPv6 BGP table'], ['show ipv6 route bgp', 'Installed IPv6 BGP routes']],
    quiz: [q('What does "no bgp default ipv4-unicast" change?', ['Disables BGP', 'Neighbours exchange IPv4 only after "activate"', 'Disables IPv6', 'Removes all neighbours'], 1, 'Each family must be activated explicitly.'),
      q('Can IPv6 prefixes ride an IPv4 BGP session?', ['Never', 'Yes, but the next hop needs care (IPv4-mapped)', 'Only with OSPFv3', 'Only iBGP'], 1, 'MP-BGP allows it; dedicated IPv6 sessions are cleaner.'),
      q('What identifies the type of routes in an MP-BGP update?', ['The AS number', 'The AFI/SAFI (address family)', 'The TTL', 'The router ID'], 1, 'Address Family Identifier + Subsequent AFI, e.g. IPv6 unicast.')],
    labs: ['en-ebgp'],
  },
  {
    id: 'g-bgp-path', title: 'Implement BGP Path Manipulation', source: 'ENCOR 12.1.2', topic: 'BGP', blueprint: 'Infrastructure',
    summary: 'Steer BGP with weight, local preference, AS-path prepending and MED using prefix lists and route maps.',
    intro: `BGP picks one best path per prefix using a fixed order. The ones you tune most are: **Weight** (Cisco, local to one router, higher wins), **Local Preference** (shared inside your AS, higher wins, controls how *you leave*), **AS_PATH length** (shorter wins; *prepend* your AS to make a path look longer to others), and **MED** (a hint to a neighbouring AS about how to *enter* you, lower wins). Tools: prefix lists or ACLs select the routes, route maps set the attributes, and \`neighbor … route-map NAME in|out\` applies them. Changes need a refresh (\`clear ip bgp * soft\`).`,
    steps: `1. Pick traffic: \`ip prefix-list LAB permit 192.168.3.0/24\`.
2. Outbound choice (leaving your AS): route map setting \`set local-preference 200\` applied **in** on the preferred neighbour, or \`set weight 100\` on one router.
3. Inbound choice (others reaching you): route map with \`set as-path prepend 1000 1000\` applied **out** on the backup link so it looks worse.
4. \`clear ip bgp * soft\`, then check \`show ip bgp\` for the > marker and the LocPrf/Weight/Path columns.`,
    commands: [['route-map PREF permit 10', 'Start a route map entry'], [' match ip address prefix-list LAB', 'Which routes'], [' set local-preference 200', 'Prefer this exit for the whole AS'], [' set weight 100', 'Prefer on this router only'], [' set as-path prepend 1000 1000', 'Make the path look longer'], [' set metric 50', 'MED toward a neighbour AS'], ['route-map PREF permit 20', 'An empty permit entry so other routes still pass'], ['neighbor X route-map PREF in|out', 'Apply it']],
    verify: [['show ip bgp', 'Best path (>) and attributes'], ['show ip bgp 192.168.3.0', 'All paths for one prefix with reasons'], ['show route-map', 'Match/set counters']],
    quiz: [q('Which attribute is local to a single router?', ['Local preference', 'Weight', 'MED', 'AS_PATH'], 1, 'Weight is never advertised.'),
      q('You want other ASes to avoid your backup link. Use...', ['Higher weight', 'Local preference', 'AS-path prepend outbound on the backup', 'Lower MED on the backup'], 2, 'A longer AS_PATH makes that path less attractive to everyone else.'),
      q('Why add an empty "permit 20" to a route map?', ['It is required syntax', 'Without it all other routes are denied by the implicit deny', 'To set MED', 'For logging'], 1, 'Route maps end with an implicit deny like ACLs.')],
    labs: ['en-ebgp'],
  },
  {
    id: 'g-bgp-comm', title: 'Implement BGP Communities', source: 'ENCOR 12.1.3', topic: 'BGP', blueprint: 'Infrastructure',
    summary: 'Tag routes with communities and let other routers act on the tags: well-known no-export/no-advertise and custom AA:NN values.',
    intro: `A **community** is a 32-bit tag attached to a route, usually written **AS:NN** (with \`ip bgp-community new-format\`). Communities don't change path selection by themselves: they are labels that other routers match with **community lists** and then act on. Well-known values: **no-export** (don't send outside the AS or confederation), **no-advertise** (don't send to any peer), **local-AS**. Communities are only sent if the neighbour is configured with \`send-community\`.`,
    steps: `1. \`ip bgp-community new-format\` so tags display as AS:NN.
2. Tag on the origin router: route map with \`set community 1000:100\` (add \`additive\` to keep existing tags), applied out to the neighbour, plus \`neighbor X send-community\`.
3. On the receiving side: \`ip community-list 1 permit 1000:100\`, then a route map \`match community 1\` → \`set local-preference 150\`, applied in.
4. Try a well-known value: \`set community no-export\` and confirm the route stops at the AS edge.`,
    commands: [['ip bgp-community new-format', 'Show communities as AS:NN'], ['set community 1000:100 [additive]', 'Tag routes in a route map'], ['neighbor X send-community [both]', 'Actually send the tags'], ['ip community-list 1 permit 1000:100', 'Match a tag'], ['match community 1', 'Use the list in a route map']],
    verify: [['show ip bgp community 1000:100', 'Routes carrying a tag'], ['show ip bgp 192.168.1.0', 'Community field for one prefix'], ['show ip community-list', 'Configured lists']],
    quiz: [q('What does no-export do?', ['Drops the route', 'Keeps the route inside the AS (not sent to eBGP peers)', 'Hides it from iBGP', 'Sets MED'], 1, ''),
      q('Why might a neighbour never see your communities?', ['Communities need OSPF', '"neighbor send-community" is missing', 'They are encrypted', 'Only iBGP carries them'], 1, 'IOS strips communities unless send-community is configured.'),
      q('Do communities change best-path selection on their own?', ['Yes', 'No, policies must match them and change attributes', 'Only no-advertise', 'Only on Cisco'], 1, 'They are tags; route maps decide what to do with them.')],
    labs: ['en-ebgp'],
  },
  {
    id: 'g-ipsec', title: 'Implement IPsec Site-to-Site VPNs', source: 'ENCOR 16.1.3', topic: 'VPN', blueprint: 'Virtualization',
    summary: 'Policy-based IPsec with IKEv2 (or IKEv1): proposals, profiles, a crypto ACL to select traffic and a crypto map on the WAN interface.',
    intro: `IPsec protects IP traffic with **encryption** (ESP), **integrity** (HMAC) and **peer authentication**. It is negotiated in two phases: **IKE** (Phase 1) authenticates the peers and builds a secure management channel; then **IPsec SAs** (Phase 2) are created for the actual data. In the classic *policy-based* design a **crypto ACL** chooses which traffic is "interesting", and a **crypto map** bound to the outside interface ties the ACL, the peer and the transform set together. Traffic that doesn't match the ACL goes out unencrypted.`,
    steps: `1. **IKEv2 proposal and policy:** \`crypto ikev2 proposal P\` → \`encryption aes-cbc-256\` → \`integrity sha256\` → \`group 14\`; \`crypto ikev2 policy POL\` → \`proposal P\`.
2. **Keyring and profile:** \`crypto ikev2 keyring KR\` → \`peer R3\` → \`address 10.2.3.3\` → \`pre-shared-key cisco123\`; \`crypto ikev2 profile PROF\` → \`match identity remote address 10.2.3.3\` → \`authentication local pre-share\` / \`remote pre-share\` → \`keyring local KR\`.
3. **Transform set:** \`crypto ipsec transform-set TS esp-aes 256 esp-sha256-hmac\` → \`mode tunnel\`.
4. **Interesting traffic:** \`ip access-list extended VPN\` → \`permit ip 172.16.1.0 0.0.0.255 172.16.3.0 0.0.0.255\` (mirror it on the other side).
5. **Crypto map:** \`crypto map CMAP 10 ipsec-isakmp\` → \`set peer\`, \`set transform-set TS\`, \`set ikev2-profile PROF\`, \`match address VPN\`; apply with \`crypto map CMAP\` on the WAN interface.
6. Generate matching traffic (a ping between the LANs) to bring the tunnel up.`,
    commands: [['crypto ikev2 proposal / policy / keyring / profile', 'IKEv2 building blocks'], ['crypto ipsec transform-set TS esp-aes 256 esp-sha256-hmac', 'How data is protected'], ['ip access-list extended VPN', 'Which traffic is encrypted'], ['crypto map CMAP 10 ipsec-isakmp', 'Ties peer, transform set and ACL'], ['interface g0/0/0 → crypto map CMAP', 'Activate on the outside interface']],
    verify: [['show crypto ikev2 sa', 'Phase 1 (READY = up)'], ['show crypto ipsec sa', 'Phase 2 SAs and encrypted/decrypted packet counters'], ['show crypto map', 'What is bound where'], ['debug crypto ikev2', 'Negotiation errors (use carefully)']],
    quiz: [q('What does Phase 1 (IKE) establish?', ['The data tunnel', 'An authenticated secure channel for negotiating IPsec SAs', 'Routing', 'NAT'], 1, ''),
      q('A ping between the LANs is not encrypted. Most likely cause?', ['Wrong hostname', 'The crypto ACL does not match that traffic (or is not mirrored)', 'OSPF is down', 'MTU'], 1, 'Only traffic permitted by the crypto ACL is protected.'),
      q('Why can\'t OSPF run over this policy-based VPN?', ['OSPF uses multicast, which the crypto map does not carry', 'OSPF is encrypted already', 'IPsec blocks IPv4', 'It can'], 0, 'Use GRE over IPsec or a VTI for routing protocols.')],
    labs: ['en-gre'],
  },
  {
    id: 'g-gre-ipsec', title: 'Implement GRE over IPsec Site-to-Site VPNs', source: 'ENCOR 16.1.4', topic: 'VPN', blueprint: 'Virtualization',
    summary: 'Combine GRE (multicast, routing protocols) with IPsec (privacy) by protecting the tunnel with an IPsec profile.',
    intro: `GRE can carry multicast and routing protocols but provides no security; IPsec secures traffic but (policy-based) can't carry multicast. **GRE over IPsec** gets both: OSPF and user traffic go into a GRE tunnel, and IPsec encrypts the resulting GRE packets between the two public endpoints. The modern way is an **IPsec profile** applied with \`tunnel protection\` on the tunnel interface, instead of a crypto map with an ACL that matches GRE.`,
    steps: `1. Build and test the GRE tunnel first (see the GRE lab): Tunnel0 with source/destination on the public loopbacks, OSPF across it.
2. IKEv2 proposal, policy, keyring and profile as for site-to-site IPsec.
3. \`crypto ipsec transform-set TS esp-aes 256 esp-sha256-hmac\` → \`mode transport\` (the GRE header already provides the outer addresses, so transport mode saves 20 bytes).
4. \`crypto ipsec profile GRE-PROT\` → \`set transform-set TS\` → \`set ikev2-profile PROF\`.
5. \`interface tunnel 0\` → \`tunnel protection ipsec profile GRE-PROT\`. Do both ends; OSPF re-forms once IPsec is up.`,
    commands: [['crypto ipsec profile GRE-PROT', 'Reusable IPsec settings for tunnel interfaces'], [' set transform-set TS', 'Protection to use'], ['tunnel protection ipsec profile GRE-PROT', 'Encrypt everything the tunnel carries'], ['mode transport', 'No extra IP header inside ESP']],
    verify: [['show crypto ipsec sa', 'Counters rising while OSPF and pings run'], ['show interfaces tunnel 0', 'Tunnel up, protection shown'], ['show ip ospf neighbor', 'Adjacency over Tunnel0']],
    quiz: [q('Why combine GRE with IPsec?', ['Faster', 'GRE carries multicast/routing protocols, IPsec adds encryption', 'To avoid NAT', 'IPsec needs GRE always'], 1, ''),
      q('Why is transport mode common for GRE over IPsec?', ['Required by law', 'GRE already adds an outer IP header, so tunnel mode would add another', 'Stronger encryption', 'For IPv6 only'], 1, ''),
      q('What does "tunnel protection ipsec profile" replace?', ['The routing protocol', 'A crypto map + ACL matching GRE traffic', 'The tunnel source', 'IKE'], 1, '')],
    labs: ['en-gre'],
  },
  {
    id: 'g-vti', title: 'Implement IPsec VTI Site-to-Site VPNs', source: 'ENCOR 16.1.5', topic: 'VPN', blueprint: 'Virtualization',
    summary: 'A routable IPsec tunnel interface without GRE: tunnel mode ipsec ipv4 plus tunnel protection.',
    intro: `A **Virtual Tunnel Interface (VTI)** is an IPsec tunnel that behaves like any other interface: it has an IP address, can be up or down, supports routing protocols and features like QoS and ACLs, and needs no crypto ACL (whatever is routed into it is encrypted). Unlike GRE over IPsec there is no GRE header, so overhead is lower, but a static VTI carries only one protocol (IPv4 or IPv6).`,
    steps: `1. IKEv2 proposal/policy/keyring/profile as before, and an \`crypto ipsec profile VTI-PROF\` with a transform set (tunnel mode).
2. \`interface tunnel 0\` → \`ip address 100.100.100.1 255.255.255.252\` → \`tunnel source loopback 0\` → \`tunnel destination 192.168.3.1\`.
3. \`tunnel mode ipsec ipv4\` (this is what makes it a VTI rather than GRE).
4. \`tunnel protection ipsec profile VTI-PROF\`.
5. Route into it: OSPF on the tunnel network, or \`ip route 172.16.3.0 255.255.255.0 tunnel 0\`.`,
    commands: [['tunnel mode ipsec ipv4', 'Native IPsec tunnel (no GRE)'], ['tunnel protection ipsec profile NAME', 'Apply the IPsec settings'], ['crypto ipsec profile NAME', 'Transform set + IKEv2 profile']],
    verify: [['show interfaces tunnel 0', '"Tunnel protocol/transport IPSEC/IP"'], ['show crypto ipsec sa', 'Encrypt/decrypt counters'], ['show ip route', 'Routes pointing at Tunnel0']],
    quiz: [q('How is traffic selected for encryption on a VTI?', ['A crypto ACL', 'Whatever is routed into the tunnel interface', 'All traffic', 'By VLAN'], 1, ''),
      q('VTI vs GRE over IPsec?', ['VTI has less overhead (no GRE header) but carries one protocol', 'VTI is not encrypted', 'GRE can\'t run OSPF', 'They are identical'], 0, ''),
      q('Which command turns a tunnel into a VTI?', ['tunnel mode gre ip', 'tunnel mode ipsec ipv4', 'crypto map', 'ip mtu 1400'], 1, '')],
    labs: ['en-gre'],
  },
  {
    id: 'g-debug', title: 'Use Connectivity Tests and Debug for Network Assurance', source: 'ENCOR 24.1.2', topic: 'Troubleshooting', blueprint: 'Network Assurance',
    summary: 'Extended ping and traceroute, conditional and ACL-limited debugs, and how to debug safely on a busy device.',
    intro: `Ping and traceroute answer "can I reach it?" and "where does it stop?". The **extended** versions let you pick the source interface, size, count, DF bit and timeout, which is how you test a specific path or an MTU problem. **debug** shows events as they happen but runs at high priority: on a busy router it can overload the CPU. Limit it: send output to the buffer instead of the console, use an ACL with \`debug ip packet\`, or a **conditional debug** that only fires for one interface or address. Always know how to stop it (\`undebug all\`).`,
    steps: `1. \`ping 192.168.3.1 source loopback 0 repeat 100 size 1500 df-bit\`: tests the path from a specific source and whether a full-size packet fits without fragmenting.
2. \`traceroute 192.168.3.1 source loopback 0 numeric\`: every hop that answers, without DNS lookups.
3. Prepare logging: \`no logging console\`, \`logging buffered 64000 debugging\`, and \`service timestamps debug datetime msec\`.
4. Limit the debug: \`access-list 100 permit icmp host 192.168.1.1 host 192.168.3.1\` → \`debug ip packet 100 detail\`; or \`debug condition interface g0/0/0\`.
5. Read it with \`show logging\`, then \`undebug all\` and \`no debug condition all\`.`,
    commands: [['ping x source lo0 repeat 100 size 1500 df-bit', 'Extended ping options on one line'], ['traceroute x source lo0 numeric', 'Path test without name lookups'], ['logging buffered 64000 debugging', 'Keep debug output in RAM'], ['debug ip packet 100 detail', 'Only packets matching ACL 100'], ['debug condition interface g0/0/0', 'Conditional debugging'], ['undebug all', 'Stop all debugging']],
    verify: [['show debugging', 'What is currently being debugged'], ['show logging', 'The buffered output'], ['show processes cpu sorted', 'Is the debug hurting the CPU?']],
    quiz: [q('What does the DF bit in an extended ping test?', ['DNS', 'Whether the packet size fits the path MTU without fragmentation', 'Duplex', 'ACLs'], 1, ''),
      q('Safest way to run a debug on a production router?', ['Console logging at debugging level', 'Buffered logging + an ACL or condition to limit output', 'Debug all', 'Telnet logging'], 1, ''),
      q('A traceroute shows * * * after hop 3 but the destination is reachable. Possible reason?', ['Routing loop', 'Hop 4 or later doesn\'t send ICMP time-exceeded (filtered)', 'Wrong mask', 'DNS'], 1, 'Many devices rate-limit or block the ICMP messages traceroute relies on.')],
    labs: ['en-static'],
  },
  {
    id: 'g-snmp-syslog', title: 'Implement SNMP and Syslog', source: 'ENCOR 24.1.3', topic: 'Network Management', blueprint: 'Network Assurance',
    summary: 'Send device events to a syslog server and expose device data with SNMPv2c and secure SNMPv3 (users, groups, views).',
    intro: `**Syslog** pushes event messages (link up/down, config changes, OSPF adjacencies) to a central server, each with a **severity** from 0 (emergencies) to 7 (debugging). Setting a level sends that level and everything more severe. **SNMP** lets a management station read (and possibly change) device data in the MIB, and lets devices send **traps** when something happens. SNMPv2c uses plain-text community strings; **SNMPv3** adds users with authentication (SHA) and encryption (AES), organised in groups and views.`,
    steps: `1. Syslog: \`service timestamps log datetime msec\`, \`logging host 10.0.0.50\`, \`logging trap warnings\` (levels 0–4), \`logging source-interface loopback 0\`.
2. SNMPv2c (lab only): \`snmp-server community ENCORro ro 10\` with ACL 10 limiting who may query.
3. SNMPv3: \`snmp-server view ENCORVIEW iso included\`, \`snmp-server group ADMIN v3 priv read ENCORVIEW\`, \`snmp-server user admin ADMIN v3 auth sha AuthPass123 priv aes 128 PrivPass123\`.
4. Traps: \`snmp-server enable traps\` and \`snmp-server host 10.0.0.50 version 3 priv admin\`.
5. Test from the management PC with an SNMP browser and check the syslog server receives messages when you bounce an interface.`,
    commands: [['logging host 10.0.0.50', 'Syslog server'], ['logging trap warnings', 'Send severity 0–4'], ['snmp-server community NAME ro [acl]', 'SNMPv2c read-only community'], ['snmp-server group G v3 priv', 'SNMPv3 group with auth + encryption'], ['snmp-server user U G v3 auth sha … priv aes 128 …', 'SNMPv3 user'], ['snmp-server host X version 3 priv U', 'Where to send traps']],
    verify: [['show logging', 'Buffer and configured hosts'], ['show snmp user', 'SNMPv3 users'], ['show snmp group', 'Groups and their security level'], ['show snmp', 'Packets in/out, traps sent']],
    quiz: [q('logging trap 4 sends which severities?', ['Only 4', '4 to 7', '0 to 4', 'All'], 2, 'A level includes every more severe (lower-numbered) level.'),
      q('What does SNMPv3 "priv" add over "auth"?', ['Nothing', 'Encryption of the SNMP payload', 'Traps', 'Write access'], 1, 'auth = integrity/authentication; priv = auth + encryption.'),
      q('SNMP read vs trap?', ['Same thing', 'Reads are polled by the manager; traps are sent by the device when an event occurs', 'Traps are writes', 'Reads use TCP'], 1, '')],
    labs: ['en-ntp'],
  },
  {
    id: 'g-netflow', title: 'Implement Flexible NetFlow', source: 'ENCOR 24.1.4', topic: 'Network Management', blueprint: 'Network Assurance',
    summary: 'See who is talking to whom: flow records, exporters and monitors in Flexible NetFlow.',
    intro: `**NetFlow** groups packets into **flows** (same source/destination address, ports, protocol, ToS, input interface) and counts bytes and packets per flow. It tells you *who* uses the bandwidth and *what* applications are running, which SNMP interface counters can't. **Flexible NetFlow** splits the configuration into three parts: a **flow record** (which fields are keys and which are collected), a **flow exporter** (where to send the data, usually NetFlow v9 or IPFIX over UDP), and a **flow monitor** that combines them and is applied to interfaces.`,
    steps: `1. Record: \`flow record REC\` → \`match ipv4 source address\` → \`match ipv4 destination address\` → \`match transport source-port\` / \`destination-port\` → \`collect counter bytes\` / \`collect counter packets\`.
2. Exporter: \`flow exporter EXP\` → \`destination 10.0.0.50\` → \`transport udp 9996\` → \`export-protocol netflow-v9\`.
3. Monitor: \`flow monitor MON\` → \`record REC\` → \`exporter EXP\` → \`cache timeout active 60\`.
4. Apply: \`interface g0/0/1\` → \`ip flow monitor MON input\` (and \`output\` if needed).
5. Generate traffic and read the local cache.`,
    commands: [['flow record NAME', 'Key (match) and non-key (collect) fields'], ['flow exporter NAME', 'Collector address, transport and format'], ['flow monitor NAME', 'Record + exporter + cache settings'], ['ip flow monitor NAME input', 'Enable on an interface']],
    verify: [['show flow monitor MON cache', 'Current flows'], ['show flow exporter EXP statistics', 'Packets sent to the collector'], ['show flow interface', 'Where monitors are applied']],
    quiz: [q('What is a flow key field?', ['A field that is counted', 'A field whose value defines a distinct flow', 'The exporter IP', 'A password'], 1, 'Match = key; collect = non-key.'),
      q('What does the exporter define?', ['Which packets to sample', 'Where and how flow records are sent', 'The cache size', 'The interface'], 1, ''),
      q('Why NetFlow rather than interface counters?', ['Cheaper', 'It shows which hosts and applications use the traffic, not just how much', 'It blocks traffic', 'It replaces syslog'], 1, '')],
    labs: [],
  },
  {
    id: 'g-span', title: 'Implement SPAN Technologies', source: 'ENCOR 24.1.5', topic: 'Network Management', blueprint: 'Network Assurance',
    summary: 'Copy traffic to an analyser with local SPAN, across switches with RSPAN, or across a routed network with ERSPAN.',
    intro: `A switch only sends a frame out the port it is destined for, so a packet capture PC normally sees almost nothing. **SPAN** (port mirroring) copies traffic from source ports or VLANs to a destination port where Wireshark is running. **RSPAN** carries the copy across trunks in a special **remote-span VLAN** to an analyser on another switch. **ERSPAN** wraps the copy in GRE so it can cross routed links. A destination port stops being a normal port while the session is active.`,
    steps: `1. Local SPAN: \`monitor session 1 source interface g1/0/23 both\` → \`monitor session 1 destination interface g1/0/24\`.
2. RSPAN: create \`vlan 500\` → \`remote-span\` on all switches in the path; source switch: \`monitor session 2 source interface g1/0/23\` + \`destination remote vlan 500\`; analyser switch: \`monitor session 2 source remote vlan 500\` + \`destination interface g1/0/24\`.
3. ERSPAN (IOS XE): \`monitor session 3 type erspan-source\` → \`source interface g1/0/23\` → \`destination\` → \`erspan-id 10\`, \`ip address 10.0.0.9\`, \`origin ip address 10.0.0.1\`.
4. Start a capture on the analyser and generate traffic.`,
    commands: [['monitor session 1 source interface X both', 'What to copy (rx, tx or both)'], ['monitor session 1 destination interface Y', 'Where the analyser is'], ['remote-span (vlan mode)', 'Mark a VLAN for RSPAN'], ['monitor session 3 type erspan-source', 'Encapsulated remote SPAN']],
    verify: [['show monitor session all', 'Sources, destinations, state'], ['show monitor session 1 detail', 'Details of one session'], ['show interfaces g1/0/24', 'Destination port status (monitoring)']],
    quiz: [q('Why can\'t a PC on a normal switch port capture other users\' traffic?', ['Encryption', 'Switches forward unicast only to the destination port', 'ARP', 'STP'], 1, ''),
      q('What carries RSPAN traffic between switches?', ['GRE', 'A dedicated remote-span VLAN over trunks', 'CDP', 'A routed link'], 1, ''),
      q('When do you need ERSPAN?', ['Same switch', 'When the analyser is across a routed (Layer 3) network', 'For VLAN 1', 'Never'], 1, 'ERSPAN uses GRE so the mirrored traffic can be routed.')],
    labs: [],
  },
  {
    id: 'g-ipsla', title: 'Implement IP SLA', source: 'ENCOR 24.1.6', topic: 'Network Management', blueprint: 'Network Assurance',
    summary: 'Active probes (ICMP echo, UDP jitter, HTTP) that measure the network, and tracking them to make static routes fail over.',
    intro: `**IP SLA** makes the router generate synthetic traffic on a schedule and measure the result: reachability, round-trip time, jitter, packet loss. Results can be read with show commands or SNMP. Combined with **object tracking**, an IP SLA probe can control a static route: if the ISP's next hop stops answering pings, the tracked default route is withdrawn and a floating backup takes over. This catches failures beyond the local link, which plain static routes cannot see.`,
    steps: `1. Probe: \`ip sla 1\` → \`icmp-echo 209.165.200.2 source-interface g0/0/0\` → \`frequency 10\`.
2. Run it forever: \`ip sla schedule 1 life forever start-time now\`.
3. Track it: \`track 1 ip sla 1 reachability\` (optionally \`delay down 10 up 10\`).
4. Tie the primary route to it: \`ip route 0.0.0.0 0.0.0.0 209.165.200.2 track 1\`; backup: \`ip route 0.0.0.0 0.0.0.0 209.165.201.2 5\`.
5. For jitter/voice testing, configure an \`ip sla responder\` on the far router and a \`udp-jitter\` probe.`,
    commands: [['ip sla 1 → icmp-echo X source-interface Y', 'An ICMP probe'], ['ip sla schedule 1 life forever start-time now', 'Start it'], ['track 1 ip sla 1 reachability', 'Turn the probe result into an object state'], ['ip route … track 1', 'Route stays only while the object is up'], ['ip sla responder', 'Far-end responder for UDP jitter']],
    verify: [['show ip sla statistics', 'Latest results and success/failure counts'], ['show ip sla configuration', 'Probe settings'], ['show track', 'Object state and what it controls'], ['show ip route static', 'Which default route is active']],
    quiz: [q('What problem does tracking an IP SLA solve for static routes?', ['Slow convergence of OSPF', 'Detecting failures beyond the directly connected link', 'NAT exhaustion', 'Duplex errors'], 1, ''),
      q('What does "ip sla responder" do?', ['Starts all probes', 'Lets the far router answer and timestamp UDP jitter probes', 'Sends traps', 'Encrypts probes'], 1, ''),
      q('A probe fails and the tracked route disappears. What carries traffic?', ['Nothing', 'A floating static route with a higher AD', 'The connected route', 'OSPF always'], 1, '')],
    labs: ['en-static'],
  },
  {
    id: 'g-vm', title: 'Install the CCNP Virtual Machine', source: 'ENCOR 25.1.2', topic: 'Automation', blueprint: 'Automation',
    summary: 'Set up the Linux VM used for the programmability labs: import the OVA, networking, and first checks.',
    intro: `The automation labs (Python, Netmiko, NETCONF, RESTCONF) run from a Linux virtual machine with the tools pre-installed: Python 3, an editor, Postman-style REST clients and the libraries the labs use. You import it into a hypervisor such as **VirtualBox**, give it a network adapter that can reach the lab routers (usually a **bridged** adapter onto the PC's Ethernet), then log in and check the tools.`,
    steps: `1. Install VirtualBox (and its extension pack if your instructor asks for it).
2. **File → Import Appliance**, choose the course OVA, keep the default memory unless the PC is short of RAM.
3. In the VM's settings set Network Adapter 1 to **Bridged Adapter** on the wired NIC that connects to the lab, so the VM gets an address on the lab network.
4. Start the VM, log in with the credentials from the lab sheet, open a terminal.
5. Check: \`python3 --version\`, \`ip addr\` (does it have an address?), \`ping\` the router's management address.`,
    commands: [['python3 --version', 'Python is installed'], ['ip addr / ip route', 'VM addressing and gateway'], ['ping 192.168.1.1', 'Can the VM reach the router?'], ['pip3 list', 'Which Python libraries are present']],
    verify: [['ssh cisco@192.168.1.1', 'SSH from the VM to the router works'], ['curl -k https://192.168.1.1/restconf', 'The router\'s web API answers (after RESTCONF is enabled)']],
    quiz: [q('Why use a bridged adapter for the lab VM?', ['Faster CPU', 'The VM appears directly on the lab network and can reach the routers', 'It is more secure', 'NAT doesn\'t support SSH'], 1, ''),
      q('Which file type is imported as a ready-made appliance?', ['.iso', '.ova', '.vmdk only', '.exe'], 1, ''),
      q('First connectivity test from the VM to a router?', ['traceroute only', 'ping its management address, then SSH to it', 'Reboot', 'Open a browser'], 1, '')],
    labs: [],
  },
  {
    id: 'g-aaa', title: 'Configure Local and Server-Based AAA Authentication', source: 'ENCOR 26.1.4', topic: 'Device Access', blueprint: 'Security',
    summary: 'Centralise logins with AAA: method lists, local fallback, RADIUS and TACACS+ servers, and authorization/accounting.',
    intro: `**AAA** answers three questions: *who are you* (authentication), *what may you do* (authorization) and *what did you do* (accounting). With \`aaa new-model\` IOS replaces line passwords with **method lists**: ordered lists of where to check credentials, such as "try the TACACS+ group, and if no server answers, use the local database". **TACACS+** (TCP 49) encrypts the whole session and separates the three A's, which suits device administration. **RADIUS** (UDP 1812/1813) only hides the password and is the usual choice for network access (802.1X, VPN).`,
    steps: `1. Make sure a local fallback user exists: \`username admin secret …\`, so you can't lock yourself out.
2. \`aaa new-model\`.
3. Servers: \`tacacs server TACSRV\` → \`address ipv4 10.0.0.50\` → \`key TACkey123\`; or \`radius server RADSRV\` → \`address ipv4 10.0.0.50 auth-port 1812 acct-port 1813\` → \`key RADkey123\`. Group them: \`aaa group server tacacs+ TACGRP\` → \`server name TACSRV\`.
4. Method lists: \`aaa authentication login default group TACGRP local\`, \`aaa authorization exec default group TACGRP local\`, \`aaa accounting exec default start-stop group TACGRP\`.
5. Apply a named list to specific lines if needed: \`line vty 0 4\` → \`login authentication VTY-LIST\`.
6. Test with the server up, then stop it and confirm the local fallback works.`,
    commands: [['aaa new-model', 'Enable AAA (changes how all lines authenticate)'], ['aaa authentication login default group TACGRP local', 'Server first, local if no server answers'], ['tacacs server NAME / radius server NAME', 'Define a server and its key'], ['aaa group server tacacs+ GRP', 'A group of servers'], ['login authentication LIST', 'Use a named list on a line']],
    verify: [['test aaa group TACGRP admin pass legacy', 'Test a login against the servers'], ['show aaa servers', 'Server state and counters'], ['show aaa sessions', 'Current AAA sessions'], ['debug aaa authentication', 'Watch method-list decisions']],
    quiz: [q('When is the "local" method in "group TACGRP local" used?', ['Always first', 'Only if no TACACS+ server responds (not when a server rejects the password)', 'Never', 'When the password is wrong'], 1, 'A rejection from a server is final; local is only a fallback for unreachable servers.'),
      q('Why is TACACS+ preferred for device administration?', ['It is faster', 'It encrypts the whole payload and separates authorization (per-command control)', 'It uses UDP', 'It is an open standard'], 1, ''),
      q('Which ports does RADIUS use (modern defaults)?', ['TCP 49', 'UDP 1812/1813', 'TCP 22', 'UDP 514'], 1, '')],
    labs: ['en-passwords'],
  },
  {
    id: 'g-copp', title: 'Implement CoPP', source: 'ENCOR 26.1.6', topic: 'Device Access', blueprint: 'Security',
    summary: 'Protect the router\'s CPU with Control Plane Policing: classify traffic aimed at the router and police each class.',
    intro: `Traffic *through* a router is forwarded in hardware or fast paths; traffic *to* the router (SSH, SNMP, routing protocols, pings to its addresses) is handled by the CPU in the **control plane**. A flood of such packets can starve routing protocols and drop adjacencies. **CoPP** applies a QoS policy to the control plane: ACLs and class maps sort the traffic (routing, management, ICMP, everything else) and a policy map **polices** each class to a safe rate. It uses the normal MQC tools: class-map, policy-map, service-policy.`,
    steps: `1. ACLs per class, e.g. \`ip access-list extended COPP-MGMT\` → \`permit tcp any any eq 22\`; \`COPP-ICMP\` → \`permit icmp any any\`; \`COPP-ROUTING\` → \`permit ospf any any\`.
2. Class maps: \`class-map match-all CM-MGMT\` → \`match access-group name COPP-MGMT\` (one per ACL).
3. Policy: \`policy-map PM-COPP\` → \`class CM-ICMP\` → \`police 8000 conform-action transmit exceed-action drop\`; give routing and management generous rates; police \`class-default\` too.
4. Apply: \`control-plane\` → \`service-policy input PM-COPP\`.
5. Test with a ping flood to the router and watch the exceeded counters climb while OSPF stays up.`,
    commands: [['class-map match-all CM-ICMP', 'A traffic class'], [' match access-group name COPP-ICMP', 'Classify with an ACL'], ['policy-map PM-COPP → class CM-ICMP → police 8000 …', 'Rate-limit that class'], ['control-plane → service-policy input PM-COPP', 'Attach to the CPU-bound traffic']],
    verify: [['show policy-map control-plane', 'Per-class conform/exceed counters'], ['show access-lists', 'Which ACL entries match'], ['show processes cpu', 'CPU load during a test']],
    quiz: [q('Which traffic does CoPP police?', ['All transit traffic', 'Traffic destined to or generated by the router\'s control plane', 'Only routing updates', 'Only IPv6'], 1, ''),
      q('Why give routing protocols their own class?', ['They are encrypted', 'So a flood of other traffic cannot squeeze out OSPF/BGP and drop adjacencies', 'It is mandatory', 'To log them'], 1, ''),
      q('Where is the CoPP policy applied?', ['On every interface', 'Under "control-plane" with service-policy input', 'On VTY lines', 'In router ospf'], 1, '')],
    labs: ['en-acl'],
  },
  {
    id: 'g-python', title: 'Construct a Basic Python Script', source: 'ENCOR 28.1.2', topic: 'Automation', blueprint: 'Automation',
    summary: 'Python building blocks for network automation: variables, lists, dictionaries, loops, functions and files.',
    intro: `Network automation scripts are mostly about **data**: lists of devices, dictionaries of settings, strings of configuration to send and text output to parse. The Python basics you need are small: variables and types, **lists** \`[ ]\` and **dictionaries** \`{key: value}\`, \`for\` loops and \`if\` tests, **functions** to reuse code, f-strings to build commands, and reading/writing files. Indentation is part of the syntax.`,
    steps: `1. Start the interpreter (\`python3\`) and try values: \`hostname = "R1"\`, \`vlans = [10, 20, 30]\`, \`device = {"host": "192.168.1.1", "user": "cisco"}\`.
2. Build commands with a loop:
\`\`\`
for v in vlans:
    print(f"vlan {v}\\n name VLAN{v}")
\`\`\`
3. Put it in a function: \`def vlan_config(ids): return [f"vlan {i}" for i in ids]\`.
4. Save scripts as .py files and run them with \`python3 script.py\`.
5. Read a device list from a file: \`with open("devices.txt") as f: hosts = f.read().splitlines()\`.`,
    commands: [['python3', 'Interactive interpreter'], ['python3 script.py', 'Run a script'], ['for x in items:', 'Loop (indent the body 4 spaces)'], ['def name(args):', 'Define a function'], ['f"interface {name}"', 'Insert variables into a string'], ['with open("file") as f:', 'Read a file safely']],
    verify: [['print(type(x))', 'Check what kind of data you have'], ['len(items)', 'How many items'], ['python3 -m py_compile script.py', 'Syntax check without running']],
    quiz: [q('Which structure maps "host" to "192.168.1.1"?', ['List', 'Dictionary', 'Tuple', 'String'], 1, ''),
      q('What happens if a loop body is not indented?', ['It runs once', 'IndentationError: the code won\'t run', 'It is ignored', 'It runs forever'], 1, ''),
      q('Why use functions in automation scripts?', ['Required by Python', 'To reuse the same logic for many devices and keep scripts readable', 'They run faster', 'For SSH'], 1, '')],
    labs: [],
  },
  {
    id: 'g-netmiko', title: 'Use the Netmiko Python Module to Configure a Router', source: 'ENCOR 28.1.3', topic: 'Automation', blueprint: 'Automation',
    summary: 'Script SSH sessions with Netmiko: connect, run show commands, push configuration and save it.',
    intro: `**Netmiko** is a Python library that drives a device's CLI over SSH for you. It knows each platform's prompts and paging, so you can send \`show\` commands and configuration sets and get the text back. It is the simplest way to automate devices that have no API, and it works anywhere SSH works. The device must already have SSH set up (hostname, domain, RSA keys, a local user, \`transport input ssh\`).`,
    steps: `1. On the router: SSH ready (see the password/line protection lab), user with privilege 15.
2. In Python: \`from netmiko import ConnectHandler\`.
3. Describe the device: \`r1 = {"device_type": "cisco_ios", "host": "192.168.1.1", "username": "cisco", "password": "cisco123!"}\`.
4. \`conn = ConnectHandler(**r1)\`, then \`print(conn.send_command("show ip interface brief"))\`.
5. Push config: \`conn.send_config_set(["interface loopback 1", "ip address 10.1.1.1 255.255.255.0"])\`, then \`conn.save_config()\` and \`conn.disconnect()\`.
6. Loop over a list of device dictionaries to do the same on many routers.`,
    commands: [['ConnectHandler(**device)', 'Open the SSH session'], ['send_command("show …")', 'Run a show command, return its text'], ['send_command(..., use_textfsm=True)', 'Parse output into Python data (with templates)'], ['send_config_set([...])', 'Enter config mode and send commands'], ['save_config()', 'copy running-config startup-config']],
    verify: [['print(conn.find_prompt())', 'Connected to the right device?'], ['show running-config on the router', 'Did the change land?']],
    quiz: [q('Which transport does Netmiko use?', ['NETCONF', 'SSH to the CLI', 'SNMP', 'HTTP'], 1, ''),
      q('What does send_config_set do?', ['Runs show commands', 'Enters configuration mode, sends the list, and exits', 'Saves the config', 'Reloads'], 1, ''),
      q('Why might Netmiko be chosen over RESTCONF?', ['It is encrypted', 'It works with any device that has SSH, even without an API', 'It returns JSON', 'It is faster'], 1, '')],
    labs: ['en-passwords'],
  },
  {
    id: 'g-netconf', title: 'Use NETCONF to Access an IOS XE Device', source: 'ENCOR 28.1.4', topic: 'Automation', blueprint: 'Automation',
    summary: 'Model-driven management over SSH: YANG data models, XML RPCs, get-config and edit-config with ncclient.',
    intro: `**NETCONF** manages devices through structured data instead of CLI text. Data is described by **YANG** models (for example \`ietf-interfaces\`), encoded in **XML**, and exchanged as RPCs over **SSH on port 830**. Operations include \`<get>\` (state), \`<get-config>\` (configuration), \`<edit-config>\` and \`<commit>\`. Because responses are structured, scripts don't have to screen-scrape. Python's **ncclient** library speaks NETCONF.`,
    steps: `1. On the IOS XE router: \`netconf-yang\` (needs \`aaa new-model\`, a privilege-15 user and SSH). Check with \`show platform software yang-management process\`.
2. Explore by hand: \`ssh -p 830 cisco@192.168.1.1 -s netconf\` shows the device's **hello** with its capabilities (supported models).
3. Python: \`from ncclient import manager\`; \`m = manager.connect(host="192.168.1.1", port=830, username="cisco", password="cisco123!", hostkey_verify=False)\`.
4. Read config: \`m.get_config(source="running", filter=("subtree", interfaces_filter))\`, then pretty-print the XML.
5. Change config: send an \`<config>\` XML document with \`m.edit_config(target="running", config=xml)\` (for example to add a loopback), then verify on the CLI.`,
    commands: [['netconf-yang', 'Enable NETCONF on IOS XE'], ['ssh -p 830 user@host -s netconf', 'Manual NETCONF session (shows capabilities)'], ['manager.connect(...)', 'ncclient session'], ['m.get_config(source="running", filter=...)', 'Read part of the config'], ['m.edit_config(target="running", config=xml)', 'Change the config']],
    verify: [['show netconf-yang sessions', 'Active NETCONF sessions'], ['show platform software yang-management process', 'Are the YANG processes running?'], ['show running-config interface loopback 1', 'The change made by edit-config']],
    quiz: [q('Which port and transport does NETCONF use by default?', ['HTTPS 443', 'SSH on TCP 830', 'UDP 161', 'Telnet 23'], 1, ''),
      q('What defines the structure of the data NETCONF exchanges?', ['MIBs', 'YANG models', 'JSON schema only', 'CLI parsers'], 1, ''),
      q('Which operation reads configuration rather than operational state?', ['<get>', '<get-config>', '<commit>', '<lock>'], 1, '')],
    labs: [],
  },
  {
    id: 'g-restconf', title: 'Use RESTCONF to Access an IOS XE Device', source: 'ENCOR 28.1.5', topic: 'Automation', blueprint: 'Automation',
    summary: 'The same YANG models over HTTPS: URIs, HTTP verbs, JSON payloads, using Postman and Python requests.',
    intro: `**RESTCONF** exposes the device's YANG data over **HTTPS** using REST conventions. Each piece of data has a URI such as \`https://192.168.1.1/restconf/data/ietf-interfaces:interfaces\`; HTTP verbs map to operations: **GET** read, **POST** create, **PUT** replace, **PATCH** merge, **DELETE** remove. Data can be **JSON** (\`application/yang-data+json\`) or XML. It is easy to explore with Postman and to script with Python's **requests** library.`,
    steps: `1. On the router: \`ip http secure-server\`, \`ip http authentication local\`, \`restconf\` (plus a privilege-15 user).
2. In Postman: GET \`https://192.168.1.1/restconf/data/ietf-interfaces:interfaces\` with Basic Auth, headers \`Accept: application/yang-data+json\`. Turn off certificate verification for the lab's self-signed cert.
3. Create an interface: PUT to \`…/ietf-interfaces:interfaces/interface=Loopback1\` with a JSON body describing the loopback, header \`Content-Type: application/yang-data+json\`. A 201 or 204 status means success.
4. Python: \`requests.get(url, auth=("cisco", "cisco123!"), headers=headers, verify=False)\`, then \`resp.json()\` to work with the data.`,
    commands: [['restconf', 'Enable RESTCONF on IOS XE'], ['ip http secure-server', 'HTTPS server it runs on'], ['GET /restconf/data/<module>:<container>', 'Read data'], ['PUT / PATCH / DELETE', 'Replace, merge, remove data'], ['Accept / Content-Type: application/yang-data+json', 'Ask for and send JSON']],
    verify: [['GET …/restconf', 'API root answers (check the status code)'], ['show running-config interface loopback 1', 'The change made by PUT'], ['HTTP status codes', '200 OK, 201 Created, 204 No Content, 401 auth, 404 wrong URI']],
    quiz: [q('Which HTTP method replaces a resource completely?', ['GET', 'PATCH', 'PUT', 'POST'], 2, 'PATCH merges; PUT replaces.'),
      q('What is the main difference between NETCONF and RESTCONF?', ['Different data models', 'RESTCONF uses HTTPS and REST verbs; NETCONF uses SSH and XML RPCs', 'RESTCONF is CLI-based', 'NETCONF uses JSON only'], 1, 'Both use YANG models.'),
      q('A GET returns 401. What is wrong?', ['The URI', 'Authentication (username/password)', 'The YANG model', 'The JSON body'], 1, '')],
    labs: [],
  },
];

export const guideById = id => ENCOR_GUIDES.find(g => g.id === id);
