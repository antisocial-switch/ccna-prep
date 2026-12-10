// IOS command table + console session.
import { compile, match, help as parseHelp, complete as parseComplete, defMacro } from './parser.js';
import { isIp, ip2n, n2ip, maskLen, lenToMask, netOf, bcastOf, sameNet } from './ip.js';
import { parseIfName, newIface, isSub, parentOf, ifType, newDevice, shortIf } from './model.js';
import { PORT_NAMES } from './engine.js';
import * as S from './show.js';

export const HELP = {
  enable: 'Turn on privileged commands', disable: 'Turn off privileged commands', exit: 'Exit from the EXEC', logout: 'Exit from the EXEC',
  configure: 'Enter configuration mode', terminal: 'Configure from the terminal', show: 'Show running system information', ping: 'Send echo messages',
  traceroute: 'Trace route to destination', telnet: 'Open a telnet connection', ssh: 'Open a secure shell client connection', copy: 'Copy from one file to another',
  write: 'Write running configuration to memory, network, or terminal', reload: 'Halt and perform a cold restart', clear: 'Reset functions', debug: 'Debugging functions (see also \'undebug\')',
  undebug: 'Disable debugging functions (see also \'debug\')', erase: 'Erase a filesystem', 'running-config': 'Current operating configuration', 'startup-config': 'Contents of startup configuration',
  ip: 'Global IP configuration subcommands', interface: 'Select an interface to configure', router: 'Enable a routing process', hostname: 'Set system\'s network name',
  'access-list': 'Add an access list entry', line: 'Configure a terminal line', banner: 'Define a login banner', service: 'Modify use of network based services',
  username: 'Establish User Name Authentication', crypto: 'Encryption module', vlan: 'Vlan commands', 'spanning-tree': 'Spanning Tree Subsystem', end: 'Exit from configure mode',
  no: 'Negate a command or set its defaults', do: 'To run exec commands in config mode', address: 'Set the IP address of an interface', shutdown: 'Shutdown the selected interface',
  description: 'Interface specific description', bandwidth: 'Set bandwidth informational parameter', clock: 'Configure clock', ospf: 'OSPF interface commands',
  'access-group': 'Specify access control for packets', nat: 'NAT configuration commands', 'helper-address': 'Specify a destination address for UDP broadcasts',
  encapsulation: 'Set encapsulation type for an interface', switchport: 'Set switching mode characteristics', 'router-id': 'router-id for this OSPF process',
  network: 'Enable routing on an IP network', 'passive-interface': 'Suppress routing updates on an interface', 'auto-cost': 'Calculate OSPF interface cost according to bandwidth',
  'default-information': 'Control distribution of default information', password: 'Set a password', login: 'Enable password checking', transport: 'Define transport protocols for line',
  'exec-timeout': 'Set the EXEC timeout', 'access-class': 'Filter connections based on an IP access list', permit: 'Specify packets to forward', deny: 'Specify packets to reject',
  remark: 'Access list entry comment', name: 'Ascii name of the VLAN', 'default-router': 'Default routers', 'dns-server': 'DNS servers', interfaces: 'Interface status and configuration',
  route: 'IP routing table', protocols: 'IP routing protocol process parameters and statistics', 'access-lists': 'List access lists', brief: 'Brief summary of IP status and configuration',
  neighbor: 'Neighbor list', neighbors: 'CDP neighbor entries', cdp: 'CDP information', version: 'System hardware and software status', translations: 'Translation entries',
  statistics: 'Translation statistics', trunk: 'Show interface trunk information', status: 'Show interface line status', any: 'Any source host', host: 'A single host address',
  tcp: 'Transmission Control Protocol', udp: 'User Datagram Protocol', icmp: 'Internet Control Message Protocol', eq: 'Match only packets on a given port number',
  gt: 'Match only packets with a greater port number', lt: 'Match only packets with a lower port number', neq: 'Match only packets not on a given port number', range: 'Match only packets in the range of port numbers',
  established: 'Match established connections', log: 'Log matches against this entry', inside: 'Inside interface for address translation', outside: 'Outside interface for address translation',
  source: 'Source address translation', static: 'Static route / translation', pool: 'Define pool of addresses', overload: 'Overload an address translation', list: 'Specify access list describing local addresses',
  standard: 'Standard Access List', extended: 'Extended Access List', area: 'Set the OSPF area ID', cost: 'Interface cost', priority: 'Router priority', 'hello-interval': 'Time between HELLO packets',
  'dead-interval': 'Interval after which a neighbor is declared dead', process: 'Reset OSPF process', mode: 'Set trunking mode of the interface', access: 'Set access mode characteristics of the interface',
  'port-security': 'Security related command', secret: 'Assign the privileged level secret', 'domain-name': 'Define the default domain name', 'domain-lookup': 'Enable IP Domain Name System hostname translation',
  'default-gateway': 'Specify default gateway (if not routing IP)', dhcp: 'Configure DHCP server and relay parameters', 'excluded-address': 'Prevent DHCP from assigning certain addresses',
  routing: 'Enable IP routing', 'password-encryption': 'Encrypt system passwords', 'vlan-id': 'VLAN id', native: 'Set native VLAN', allowed: 'Set allowed VLAN characteristics when interface is in trunking mode',
  'channel-group': 'Etherchannel/port bundling configuration', portfast: 'Enable an interface to move directly to forwarding on link up', database: 'Database summary',
  detail: 'Show detailed information', 'mac-address': 'Secure mac address', maximum: 'Max secure addresses', violation: 'Security violation mode', sticky: 'Configure dynamic secure addresses as sticky',
  ntp: 'Configure NTP', logging: 'Modify message logging facilities', 'snmp-server': 'Modify SNMP engine parameters', 'synchronous': 'Synchronized message output',
};

// ---- macros for ACLs ----
defMacro('stdaddr', '( any | host <ip:a> | <ip:a> [<ip:w>] )');
defMacro('eaddr', '( any | host <ip:a> | <ip:a> <ip:w> )');
defMacro('eport', '[ ( eq | neq | lt | gt ) <port:p> | range <port:p> <port:p> ]');
const STD_ENTRY = '( permit | deny ) @stdaddr [log]';
const EXT_ENTRY = [
  '( permit | deny ) ( ip | ospf | eigrp | gre | esp | ahp ) @eaddr @eaddr [log]',
  '( permit | deny ) icmp @eaddr @eaddr [( echo | echo-reply | unreachable | time-exceeded )] [log]',
  '( permit | deny ) ( tcp | udp ) @eaddr @eport @eaddr @eport [established] [log]',
];

// ---- command table ----
const C = [];
function cmd(modes, pats, fn, o = {}) { C.push({ modes: modes.split(' '), dsl: [].concat(pats), fn, ...o }); }
const isR = s => s.dev.kind === 'router', isSw = s => s.dev.kind === 'switch';
const CFG = 'config if router line std ext vlan dhcp';

// ===== EXEC =====
cmd('user', 'enable', s => s.doEnable());
cmd('priv', 'disable', s => { s.mode = 'user'; });
cmd('user priv', '( exit | logout | quit )', s => s.doExit());
cmd('priv', 'configure [terminal]', s => { s.mode = 'config'; return 'Enter configuration commands, one per line.  End with CNTL/Z.'; });
cmd('user priv', [
  'ping <ip:dst>', 'ping <ip:dst> source <iface:src>', 'ping <ip:dst> source <ip:srcip>', 'ping <ip:dst> repeat <1-1000:rep>', 'ping <ip:dst> source <iface:src> repeat <1-1000:rep>',
], (s, a) => s.doPing(a.v));
cmd('user priv', 'traceroute <ip:dst>', (s, a) => s.doTrace(a.v.dst));
cmd('user priv', 'telnet <ip:dst>', (s, a) => s.doRemote(a.v.dst, 'telnet'));
cmd('user priv', 'ssh -l <word:user> <ip:dst>', (s, a) => s.doRemote(a.v.dst, 'ssh', a.v.user));
cmd('priv', ['copy running-config startup-config', 'write [memory]'], (s, a) => {
  if (a.w[0] === 'write') { s.save(); return 'Building configuration...\n[OK]'; }
  return s.ask('Destination filename [startup-config]? ', () => { s.save(); return 'Building configuration...\n[OK]'; });
});
cmd('priv', 'copy startup-config running-config', s => { s.restore(); return '\n' + s.dev.hostname.length + '07 bytes copied in 0.416 secs'; });
cmd('priv', ['erase startup-config', 'write erase'], s => s.ask('Erasing the nvram filesystem will remove all configuration files! Continue? [confirm]', ans => {
  if (/^n/i.test(ans)) return '';
  s.dev.saved = 'factory'; return '[OK]\nErase of nvram: complete\n%SYS-7-NV_BLOCK_INIT: Initialized the geometry of nvram';
}));
cmd('priv', 'reload', s => s.doReload());
cmd('priv', 'clear ip ospf [<1-65535:pid>] process', s => s.ask('Reset ALL OSPF processes? [no]: ', ans => /^y/i.test(ans) ? s.clearOspf() : ''));
cmd('priv', ['clear ip nat translation *', 'clear ip nat translation'], s => { s.dev.nat.trans = []; s.net.touch(); });
cmd('priv', ['clear access-list counters', 'clear ip access-list counters'], s => { for (const a of Object.values(s.dev.acls)) for (const e of a.entries) e.hits = 0; });
cmd('priv', 'clear mac address-table [dynamic]', () => '');
cmd('priv', 'debug <line:x>', (s, a) => `${a.v.x} debugging is on`);
cmd('priv', ['undebug all', 'no debug all'], () => 'All possible debugging has been turned off');
cmd('user priv', 'terminal length <0-512:n>', () => '');
cmd('priv', 'clock set <line:x>', () => '');

// ===== SHOW =====
const SH = 'user priv';
const sh = (pats, fn, o = {}) => cmd(SH, [].concat(pats).map(p => 'show ' + p), fn, o);
sh('running-config', s => s.privOnly() ?? S.runningConfig(s.net, s.dev), { priv: true });
sh('running-config interface <iface:if>', (s, a) => s.privOnly() ?? (s.dev.ifaces[a.v.if] ? 'Building configuration...\n\nCurrent configuration : 120 bytes\n!\n' + S.ifaceConfig(s.net, s.dev, a.v.if).join('\n') + '\nend' : '%Invalid interface type and number'), { priv: true });
sh('startup-config', s => s.privOnly() ?? (s.dev.saved && s.dev.saved !== 'factory' ? 'Using 1247 bytes\n' + S.runningConfig(s.net, s.dev.saved).split('\n').slice(3).join('\n') : 'startup-config is not present'), { priv: true });
sh('ip interface brief', s => S.ipIntBrief(s.net, s.dev));
sh('ip interface', s => Object.keys(s.dev.ifaces).map(n => S.showIpInterface(s.net, s.dev, n)).join('\n'));
sh('ip interface <iface:if>', (s, a) => s.ifOr(a.v.if, () => S.showIpInterface(s.net, s.dev, a.v.if)));
sh('interfaces', s => Object.keys(s.dev.ifaces).map(n => S.showInterface(s.net, s.dev, n)).join('\n'));
sh('interfaces <iface:if>', (s, a) => s.ifOr(a.v.if, () => S.showInterface(s.net, s.dev, a.v.if)));
sh('interfaces trunk', s => S.interfacesTrunk(s.net, s.dev), { when: isSw });
sh('interfaces status', s => S.interfacesStatus(s.net, s.dev), { when: isSw });
sh('interfaces <iface:if> switchport', (s, a) => s.ifOr(a.v.if, () => S.interfacesSwitchport(s.net, s.dev, a.v.if)), { when: isSw });
sh(['ip route', 'ip route ( ospf | static | connected )', 'ip route <ip:ip>'], (s, a) => S.ipRoute(s.net, s.dev, a.v.ip ? ip2n(a.v.ip) : ['ospf', 'static', 'connected'].find(x => a.w.includes(x))), { when: isR });
sh('ip ospf', s => S.showOspf(s.net, s.dev), { when: isR });
sh('ip ospf neighbor [detail]', s => S.ospfNeighbor(s.net, s.dev), { when: isR });
sh(['ip ospf interface', 'ip ospf interface brief', 'ip ospf interface <iface:if>'], (s, a) => S.ospfInterface(s.net, s.dev, a.v.if, a.w.includes('brief')), { when: isR });
sh('ip ospf database', s => S.ospfDatabase(s.net, s.dev), { when: isR });
sh('ip protocols', s => S.ipProtocols(s.net, s.dev), { when: isR });
sh(['access-lists [<word:acl>]', 'ip access-lists [<word:acl>]'], (s, a) => S.accessLists(s.net, s.dev, a.v.acl));
sh('ip nat translations [verbose]', s => S.natTranslations(s.net, s.dev), { when: isR });
sh('ip nat statistics', s => S.natStatistics(s.net, s.dev), { when: isR });
sh(['vlan [brief]'], s => S.vlanBrief(s.net, s.dev), { when: isSw });
sh(['mac address-table', 'mac-address-table'], s => S.macTable(s.net, s.dev), { when: isSw });
sh('cdp neighbors [detail]', (s, a) => S.cdpNeighbors(s.net, s.dev, a.w.includes('detail')));
sh('cdp', s => s.dev.cdp ? 'Global CDP information:\n    Sending CDP packets every 60 seconds\n    Sending a holdtime value of 180 seconds\n    Sending CDPv2 advertisements is  enabled' : '% CDP is not enabled');
sh('version', s => S.showVersion(s.net, s.dev));
sh('ip dhcp binding', s => S.dhcpBinding(s.net, s.dev), { when: isR });
sh('ip dhcp pool', s => Object.values(s.dev.dhcp.pools).map(p => `Pool ${p.name} :\n Utilization mark (high/low)    : 100 / 0\n Subnet size (first/next)       : 0 / 0\n Total addresses                : ${p.net != null ? (2 ** (32 - maskLen(p.mask)) - 2) : 0}\n Leased addresses               : ${s.dev.dhcp.bindings.filter(b => b.pool === p.name).length}`).join('\n\n'), { when: isR });
sh(['port-security', 'port-security interface <iface:if>'], (s, a) => S.portSecurity(s.net, s.dev, a.v.if), { when: isSw });
sh(['spanning-tree', 'spanning-tree vlan <1-4094:v>'], s => S.spanningTree(s.net, s.dev), { when: isSw });
sh('etherchannel summary', s => S.etherchannelSummary(s.net, s.dev), { when: isSw });
sh('ip ssh', s => s.dev.rsa ? `SSH Enabled - version ${s.dev.sshVer === 2 ? '2.0' : '1.99'}\nAuthentication timeout: 120 secs; Authentication retries: 3` : 'SSH Disabled - version 1.99\n%Please create RSA keys (of atleast 768 bits size) to enable SSH v2.');
sh('history', s => s.history.slice(-10).map(h => '  ' + h).join('\n'));
sh('clock', () => '*' + new Date().toUTCString().replace('GMT', 'UTC'));
sh(['arp', 'ip arp'], s => s.showArp());
sh('users', () => '    Line       User       Host(s)              Idle       Location\n*  0 con 0                idle                 00:00:00');
sh('flash:', () => 'System flash directory:\nFile  Length   Name/status\n  1   33591768 isr4300-universalk9.bin\n[33591768 bytes used, 4026531840 available, 4060123608 total]');

// ===== GLOBAL CONFIG =====
cmd('config', 'hostname <word:name>', (s, a) => {
  if (!/^[a-zA-Z]/.test(a.v.name)) return '% Hostname contains one or more illegal characters.';
  s.dev.hostname = a.v.name;
}, { np: ['hostname'], nofn: s => { s.dev.hostname = s.dev.kind === 'switch' ? 'Switch' : 'Router'; } });
cmd('config', 'enable secret <word:pw>', (s, a) => { s.dev.enableSecret = a.v.pw; }, { np: ['enable secret'], nofn: s => { s.dev.enableSecret = null; } });
cmd('config', 'enable password <word:pw>', (s, a) => { s.dev.enablePassword = a.v.pw; if (s.dev.enableSecret === a.v.pw) return 'The enable password you have chosen is the same as your enable secret.\nThis is not recommended.  Re-enter the enable password.'; }, { np: ['enable password'], nofn: s => { s.dev.enablePassword = null; } });
cmd('config', 'service password-encryption', (s, a) => { s.dev.servicePwEnc = !a.no; }, { no: true });
cmd('config', ['ip domain-lookup', 'ip domain lookup'], (s, a) => { s.dev.domainLookup = !a.no; }, { no: true });
cmd('config', ['ip domain-name <word:name>', 'ip domain name <word:name>'], (s, a) => { s.dev.domainName = a.v.name; }, { np: ['ip domain-name', 'ip domain-name <word:name>'], nofn: s => { s.dev.domainName = null; } });
cmd('config', ['username <word:u> [privilege <0-15:p>] ( secret | password ) <word:pw>'], (s, a) => {
  s.dev.users[a.v.u] = { priv: a.v.p ?? null, [a.w.includes('secret') ? 'secret' : 'password']: a.v.pw };
}, { np: ['username <word:u>'], nofn: (s, a) => { delete s.dev.users[a.v.u]; } });
cmd('config', ['crypto key generate rsa [general-keys]', 'crypto key generate rsa [general-keys] modulus <360-4096:mod>'], (s, a) => s.genRsa(a.v.mod));
cmd('config', 'crypto key zeroize rsa', s => s.ask('% All keys will be removed.\n% All router certs issued using these keys will also be removed.\nDo you really want to remove these keys? [yes/no]: ', ans => { if (/^y/i.test(ans)) { s.dev.rsa = 0; return '%SSH-5-DISABLED: SSH 1.99 has been disabled'; } return ''; }));
cmd('config', 'ip ssh version <1-2:v>', (s, a) => {
  if (a.v.v === 2 && s.dev.rsa && s.dev.rsa < 768) return 'Please create RSA keys (of at least 768 bits size) to enable SSH v2.';
  s.dev.sshVer = a.v.v;
}, { np: ['ip ssh version'], nofn: s => { s.dev.sshVer = null; } });
cmd('config', ['ip ssh time-out <1-120:x>', 'ip ssh authentication-retries <0-5:x>'], () => '');
cmd('config', 'banner motd <line:text>', (s, a) => s.banner(a.v.text), { np: ['banner motd'], nofn: s => { s.dev.banner = null; } });
cmd('config', 'interface <iface:if>', (s, a) => s.enterIf(a.v.if), { np: ['interface <iface:if>'], nofn: (s, a) => s.deleteIf(a.v.if) });
cmd('config', 'interface range <ifrange:r>', (s, a) => s.enterRange(a.v.r));
cmd('config', 'router ospf <1-65535:pid>', (s, a) => {
  const d = s.dev;
  if (d.ospf && d.ospf.pid !== a.v.pid) return `% This simulator supports one OSPF process per router (process ${d.ospf.pid} already exists)`;
  if (!d.ospf) d.ospf = newOspf(a.v.pid);
  s.mode = 'router';
}, { when: isR, np: ['router ospf <1-65535:pid>'], nofn: (s, a) => { if (s.dev.ospf?.pid === a.v.pid) { s.dev.ospf = null; for (const i of Object.values(s.dev.ifaces)) if (i.ospf.pid === a.v.pid) { i.ospf.pid = null; i.ospf.area = null; } } } });
cmd('config', ['ip route <ip:net> <ip:mask> <ip:nh> [<1-255:ad>]', 'ip route <ip:net> <ip:mask> <iface:if> [<ip:nh>] [<1-255:ad>]'], (s, a) => s.ipRoute(a.v, a.no), { no: true, when: isR });
cmd('config', ['access-list <1-99:n> ' + STD_ENTRY, 'access-list <1300-1999:n> ' + STD_ENTRY, ...EXT_ENTRY.flatMap(e => ['access-list <100-199:n> ' + e, 'access-list <2000-2699:n> ' + e])], (s, a) => s.aclAdd(String(a.v.n), null, a.w.slice(2)), { np: ['access-list <1-2699:n>'], nofn: (s, a) => { delete s.dev.acls[String(a.v.n)]; } });
cmd('config', ['access-list <1-2699:n> remark <line:text>'], (s, a) => s.aclAdd(String(a.v.n), null, ['remark', a.v.text]));
cmd('config', ['ip access-list ( standard | extended ) <word:name>'], (s, a) => s.enterAcl(a.v.name, a.w[2]), { np: ['ip access-list ( standard | extended ) <word:name>'], nofn: (s, a) => { delete s.dev.acls[a.v.name]; } });
cmd('config', ['ip nat pool <word:name> <ip:start> <ip:end> netmask <ip:mask>', 'ip nat pool <word:name> <ip:start> <ip:end> prefix-length <1-32:len>'], (s, a) => {
  const mask = a.v.mask ? ip2n(a.v.mask) : lenToMask(a.v.len);
  const st = ip2n(a.v.start), en = ip2n(a.v.end);
  if (!sameNet(st, en, mask)) return '%Start and end addresses on different subnets';
  if (en < st) return '%End address less than start address';
  s.dev.nat.pools[a.v.name] = { name: a.v.name, start: st, end: en, mask };
}, { when: isR, np: ['ip nat pool <word:name> [<line:x>]'], nofn: (s, a) => { delete s.dev.nat.pools[a.v.name]; } });
cmd('config', ['ip nat inside source list <word:acl> pool <word:pool> [overload]', 'ip nat inside source list <word:acl> interface <iface:if> overload'], (s, a) => {
  const r = { type: 'dynamic', acl: a.v.acl, pool: a.v.pool || null, iface: a.v.if || null, overload: a.w.includes('overload') };
  if (r.iface && !s.dev.ifaces[r.iface]) return '%Invalid interface type and number';
  s.dev.nat.rules = s.dev.nat.rules.filter(x => !(x.type === 'dynamic' && x.acl === r.acl));
  if (!a.no) s.dev.nat.rules.push(r);
}, { when: isR, no: true });
cmd('config', ['ip nat inside source static <ip:local> <ip:global>', 'ip nat inside source static ( tcp | udp ) <ip:local> <1-65535:lp> <ip:global> <1-65535:gp>'], (s, a) => {
  const proto = a.w.includes('tcp') ? 'tcp' : a.w.includes('udp') ? 'udp' : null;
  const r = { type: 'static', proto, local: ip2n(a.v.local), global: ip2n(a.v.global), lport: a.v.lp ?? null, gport: a.v.gp ?? null };
  s.dev.nat.rules = s.dev.nat.rules.filter(x => !(x.type === 'static' && x.local === r.local && x.proto === r.proto && x.lport === r.lport));
  if (!a.no) s.dev.nat.rules.push(r);
}, { when: isR, no: true });
cmd('config', ['line console 0', 'line vty <0-15:a> [<0-15:b>]'], (s, a) => { s.ctx.line = a.w[1] === 'console' ? 'con' : 'vty'; s.mode = 'line'; });
cmd('config', 'line aux 0', s => { s.ctx.line = 'aux'; s.mode = 'line'; }, { when: isR });
cmd('config', 'vlan <1-4094:id>', (s, a) => { const id = a.v.id; if (!s.dev.vlans[id]) s.dev.vlans[id] = { name: 'VLAN' + String(id).padStart(4, '0') }; s.ctx.vlan = id; s.mode = 'vlan'; },
  { when: isSw, np: ['vlan <1-4094:id>'], nofn: (s, a) => { if (a.v.id === 1) return '%Default VLAN 1 may not be deleted.'; delete s.dev.vlans[a.v.id]; } });
cmd('config', 'ip dhcp pool <word:name>', (s, a) => { const p = s.dev.dhcp.pools; if (!p[a.v.name]) p[a.v.name] = { name: a.v.name, net: null, mask: null, gw: null, dns: null, domain: null }; s.ctx.pool = a.v.name; s.mode = 'dhcp'; },
  { when: isR, np: ['ip dhcp pool <word:name>'], nofn: (s, a) => { delete s.dev.dhcp.pools[a.v.name]; } });
cmd('config', 'ip dhcp excluded-address <ip:lo> [<ip:hi>]', (s, a) => {
  const lo = ip2n(a.v.lo), hi = a.v.hi ? ip2n(a.v.hi) : null;
  s.dev.dhcp.excluded = s.dev.dhcp.excluded.filter(([l, h]) => !(l === lo && h === hi));
  if (!a.no) s.dev.dhcp.excluded.push([lo, hi]);
}, { when: isR, no: true });
cmd('config', 'ip default-gateway <ip:gw>', (s, a) => { s.dev.defaultGateway = a.no ? null : ip2n(a.v.gw); }, { when: isSw, no: true, np: ['ip default-gateway', 'ip default-gateway <ip:gw>'] });
cmd('config', 'spanning-tree mode ( pvst | rapid-pvst )', (s, a) => { s.dev.stpMode = a.w[2]; }, { when: isSw });
cmd('config', 'spanning-tree vlan <vlist:v> priority <0-61440:p>', (s, a) => {
  if (a.v.p % 4096) return '% Bridge Priority must be in increments of 4096.\n% Allowed values are:\n  0     4096  8192  12288 16384 20480 24576 28672\n  32768 36864 40960 45056 49152 53248 57344 61440';
  for (const v of vlist(a.v.v)) s.dev.stpPri[v] = a.v.p;
}, { when: isSw });
cmd('config', 'spanning-tree vlan <vlist:v> root ( primary | secondary )', (s, a) => { for (const v of vlist(a.v.v)) s.dev.stpPri[v] = a.w.includes('primary') ? 24576 : 28672; }, { when: isSw });
cmd('config', ['spanning-tree portfast default', 'spanning-tree portfast bpduguard default'], () => '%Warning: this command enables portfast by default on all interfaces.', { when: isSw, no: true });
cmd('config', 'cdp run', (s, a) => { s.dev.cdp = !a.no; }, { no: true });
cmd('config', 'lldp run', () => '', { no: true });
cmd('config', 'ntp server <ip:s>', (s, a) => { const n = ip2n(a.v.s); s.dev.ntp = s.dev.ntp.filter(x => x !== n); if (!a.no) s.dev.ntp.push(n); }, { no: true });
cmd('config', ['logging host <ip:h>', 'logging <ip:h>'], (s, a) => { const n = ip2n(a.v.h); s.dev.logging = s.dev.logging.filter(x => x !== n); if (!a.no) s.dev.logging.push(n); }, { no: true });
cmd('config', 'snmp-server community <word:c> ( ro | rw )', (s, a) => { s.dev.snmp = s.dev.snmp.filter(x => x.c !== a.v.c); if (!a.no) s.dev.snmp.push({ c: a.v.c, rw: a.w[3].toUpperCase() }); }, { no: true });
cmd('config', 'ip routing', () => '', { when: isR, no: true });
cmd('config', ['ipv6 unicast-routing'], () => '', { no: true });

// ===== INTERFACE =====
cmd('if', 'ip address <ip:ip> <ip:mask>', (s, a) => s.ifIp(a.v.ip, a.v.mask), { when: s => !s.curIfs().some(n => s.dev.ifaces[n].sw), np: ['ip address', 'ip address <ip:ip> <ip:mask>'], nofn: s => s.forIfs(i => { i.ip = null; i.mask = null; i.dhcpClient = false; }) });
cmd('if', 'ip address dhcp', s => s.forIfs(i => { i.dhcpClient = true; }), { when: isR });
cmd('if', 'shutdown', (s, a) => s.forIfs(i => { i.shutdown = !a.no; if (a.no) { i.errdisabled = false; i.psBlocked = false; } }), { no: true });
cmd('if', 'description <line:text>', (s, a) => s.forIfs(i => { i.description = a.no ? '' : a.v.text; }), { np: ['description', 'description <line:text>'] });
cmd('if', 'bandwidth <1-10000000:bw>', (s, a) => s.forIfs(i => { i.bw = a.no ? null : a.v.bw; }), { np: ['bandwidth', 'bandwidth <1-10000000:bw>'] });
cmd('if', 'clock rate <word:r>', (s, a) => s.forIfs((i, n) => { if (!n.startsWith('Serial')) return; i.clockRate = a.no ? null : a.v.r; }), { when: isR, np: ['clock rate', 'clock rate <word:r>'] });
cmd('if', ['duplex ( auto | full | half )', 'speed ( 10 | 100 | 1000 | auto )', 'mdix auto'], () => '', { no: true });
cmd('if', 'ip ospf <1-65535:pid> area <area:area>', (s, a) => {
  const d = s.dev;
  if (!d.ospf) d.ospf = newOspf(a.v.pid);
  else if (d.ospf.pid !== a.v.pid && !a.no) return `% This simulator supports one OSPF process (process ${d.ospf.pid} exists)`;
  s.forIfs(i => { i.ospf.pid = a.no ? null : a.v.pid; i.ospf.area = a.no ? null : normArea(a.v.area); });
}, { when: isR, no: true });
cmd('if', 'ip ospf cost <1-65535:c>', (s, a) => s.forIfs(i => { i.ospf.cost = a.no ? null : a.v.c; }), { when: isR, np: ['ip ospf cost', 'ip ospf cost <1-65535:c>'] });
cmd('if', 'ip ospf priority <0-255:p>', (s, a) => s.forIfs(i => { i.ospf.priority = a.no ? 1 : a.v.p; }), { when: isR, np: ['ip ospf priority', 'ip ospf priority <0-255:p>'] });
cmd('if', 'ip ospf hello-interval <1-65535:h>', (s, a) => s.forIfs(i => { i.ospf.hello = a.no ? null : a.v.h; }), { when: isR, np: ['ip ospf hello-interval', 'ip ospf hello-interval <1-65535:h>'] });
cmd('if', 'ip ospf dead-interval <1-65535:d>', (s, a) => s.forIfs(i => { i.ospf.dead = a.no ? null : a.v.d; }), { when: isR, np: ['ip ospf dead-interval', 'ip ospf dead-interval <1-65535:d>'] });
cmd('if', 'ip ospf network ( point-to-point | broadcast )', (s, a) => s.forIfs(i => { i.ospf.net = a.no ? null : a.w[3]; }), { when: isR, np: ['ip ospf network', 'ip ospf network ( point-to-point | broadcast )'] });
cmd('if', 'ip access-group <word:acl> ( in | out )', (s, a) => s.forIfs(i => { const k = a.w[a.w.length - 1] === 'in' ? 'aclIn' : 'aclOut'; i[k] = a.no ? null : a.v.acl; }), { when: s => isR(s) || s.curIfs().every(n => n.startsWith('Vlan')), no: true });
cmd('if', 'ip nat ( inside | outside )', (s, a) => s.forIfs(i => { i.nat = a.no ? null : a.w[2]; }), { when: isR, no: true });
cmd('if', 'ip helper-address <ip:h>', (s, a) => s.forIfs(i => { const h = ip2n(a.v.h); i.helpers = i.helpers.filter(x => x !== h); if (!a.no) i.helpers.push(h); }), { when: isR, no: true });
cmd('if', 'encapsulation dot1Q <1-4094:v> [native]', (s, a) => s.forIfs((i, n) => { if (!isSub(n)) return; i.dot1q = a.no ? null : a.v.v; i.native = !a.no && a.w.includes('native'); }), { when: s => isR(s) && s.curIfs().every(isSub), no: true });
cmd('if', ['switchport mode ( access | trunk )', 'switchport mode dynamic ( auto | desirable )'], (s, a) => s.forSw(sw => { sw.mode = a.no ? 'dynamic auto' : a.w[2] === 'dynamic' ? 'dynamic ' + a.w[3] : a.w[2]; }), { when: isSw, np: ['switchport mode', 'switchport mode ( access | trunk )'] });
cmd('if', 'switchport access vlan <1-4094:v>', (s, a) => {
  let msg = '';
  if (!a.no && !s.dev.vlans[a.v.v]) { s.dev.vlans[a.v.v] = { name: 'VLAN' + String(a.v.v).padStart(4, '0') }; msg = `% Access VLAN does not exist. Creating vlan ${a.v.v}`; }
  s.forSw(sw => { sw.access = a.no ? 1 : a.v.v; });
  return msg;
}, { when: isSw, np: ['switchport access vlan', 'switchport access vlan <1-4094:v>'] });
cmd('if', 'switchport trunk native vlan <1-4094:v>', (s, a) => s.forSw(sw => { sw.native = a.no ? 1 : a.v.v; }), { when: isSw, np: ['switchport trunk native vlan', 'switchport trunk native vlan <1-4094:v>'] });
cmd('if', ['switchport trunk allowed vlan <vlist:v>', 'switchport trunk allowed vlan ( add | remove | except ) <vlist:v>', 'switchport trunk allowed vlan ( all | none )'], (s, a) => s.forSw(sw => {
  const op = a.w[4]; const list = a.v.v ? vlist(a.v.v) : [];
  const all = Array.from({ length: 4094 }, (_, k) => k + 1);
  if (a.no || op === 'all') sw.allowed = null;
  else if (op === 'none') sw.allowed = [];
  else if (op === 'add') sw.allowed = sw.allowed ? [...new Set([...sw.allowed, ...list])] : null;
  else if (op === 'remove') sw.allowed = (sw.allowed || all).filter(x => !list.includes(x));
  else if (op === 'except') sw.allowed = all.filter(x => !list.includes(x));
  else sw.allowed = list;
}), { when: isSw, np: ['switchport trunk allowed vlan'] });
cmd('if', 'switchport trunk encapsulation dot1q', () => '', { when: isSw });
cmd('if', 'switchport nonegotiate', (s, a) => s.forSw(sw => { sw.nonegotiate = !a.no; }), { when: isSw, no: true });
cmd('if', 'switchport voice vlan <1-4094:v>', () => '', { when: isSw, no: true });
cmd('if', ['switchport port-security', 'switchport port-security maximum <1-132:m>', 'switchport port-security violation ( protect | restrict | shutdown )', 'switchport port-security mac-address sticky', 'switchport port-security mac-address [sticky] <word:mac>'], (s, a) => {
  const w = a.w;
  return s.forSw((sw, n) => {
    const ps = sw.ps;
    if (w.length === 2) { if (!a.no && sw.mode !== 'access') return `Command rejected: ${n} is a dynamic port.`; ps.on = !a.no; }
    else if (w[2] === 'maximum') ps.max = a.no ? 1 : a.v.m;
    else if (w[2] === 'violation') ps.violation = a.no ? 'shutdown' : w[3];
    else if (w[2] === 'mac-address' && !a.v.mac) { ps.sticky = !a.no; if (ps.sticky) { const p = s.net.peer(s.dev.name, n); if (p && ps.macs.length < ps.max) { const m = s.net.devs[p.d].ifaces[p.i].mac; if (!ps.macs.includes(m)) ps.macs.push(m); } } else ps.macs = []; }
    else if (a.v.mac) { if (a.no) ps.macs = ps.macs.filter(x => x !== a.v.mac); else if (!ps.macs.includes(a.v.mac)) ps.macs.push(a.v.mac); }
  });
}, { when: isSw, no: true });
cmd('if', 'spanning-tree portfast', (s, a) => s.forSw(sw => { sw.portfast = !a.no; }) || (a.no ? '' : '%Warning: portfast should only be enabled on ports connected to a single\n host. Connecting hubs, concentrators, switches, bridges, etc... to this\n interface  when portfast is enabled, can cause temporary bridging loops.\n Use with CAUTION'), { when: isSw, no: true });
cmd('if', 'spanning-tree bpduguard ( enable | disable )', (s, a) => s.forSw(sw => { sw.bpduguard = !a.no && a.w[2] === 'enable'; }), { when: isSw, np: ['spanning-tree bpduguard', 'spanning-tree bpduguard ( enable | disable )'] });
cmd('if', 'channel-group <1-6:g> mode ( active | passive | desirable | auto | on )', (s, a) => {
  let out = '';
  s.forSw((sw, n) => { sw.channel = a.no ? null : { group: a.v.g, mode: a.w[3] }; });
  const po = 'Port-channel' + a.v.g;
  if (!a.no && !s.dev.ifaces[po]) {
    const x = newIface(po, 'switch'); x.shutdown = false;
    // a new port-channel inherits the switchport settings of its first member
    const first = s.dev.ifaces[s.curIfs()[0]]?.sw;
    if (first) Object.assign(x.sw, { mode: first.mode, access: first.access, native: first.native, allowed: first.allowed });
    s.dev.ifaces[po] = x; out = `Creating a port-channel interface Port-channel ${a.v.g}`;
  }
  return out;
}, { when: isSw, np: ['channel-group', 'channel-group <1-6:g> [<line:x>]'] });
cmd('if', 'cdp enable', () => '', { no: true });
cmd('if', 'ipv6 <line:x>', () => '', { no: true });

// ===== ROUTER OSPF =====
cmd('router', 'router-id <ip:rid>', (s, a) => {
  const o = s.dev.ospf;
  // IOS applies a new router ID immediately only while the process has no neighbours
  const hasNbrs = (s.net.c.ospf[s.dname]?.nbrs || []).length > 0;
  if (a.no) { o.rid = null; if (!hasNbrs) { o.activeRid = null; return; } return '% OSPF: Reload or use "clear ip ospf process" command, for this to take effect'; }
  const rid = ip2n(a.v.rid);
  const was = o.activeRid;
  o.rid = rid;
  if (hasNbrs && was != null && was !== rid) return '% OSPF: Reload or use "clear ip ospf process" command, for this to take effect';
  o.activeRid = rid;
}, { np: ['router-id', 'router-id <ip:rid>'] });
cmd('router', 'network <ip:addr> <ip:wild> area <area:area>', (s, a) => {
  const o = s.dev.ospf, wild = ip2n(a.v.wild), addr = (ip2n(a.v.addr) & ~wild) >>> 0;
  const area = normArea(a.v.area);
  if (a.no) { o.networks = o.networks.filter(n => !(n.addr === addr && n.wild === wild)); return; }
  const ex = o.networks.find(n => n.addr === addr && n.wild === wild);
  if (ex && ex.area !== area) return `% OSPF: "network ${a.v.addr} ${a.v.wild} area ${ex.area}" is already configured`;
  if (!ex) o.networks.push({ addr, wild, area });
}, { no: true });
cmd('router', ['passive-interface <iface:if>', 'passive-interface default'], (s, a) => {
  const o = s.dev.ospf;
  if (a.w[1] === 'default') { o.passiveDefault = !a.no; o.nonPassive = new Set(); o.passive = new Set(); return; }
  if (!s.dev.ifaces[a.v.if]) return '%Invalid interface type and number';
  if (o.passiveDefault) { if (a.no) o.nonPassive.add(a.v.if); else o.nonPassive.delete(a.v.if); }
  else if (a.no) o.passive.delete(a.v.if); else o.passive.add(a.v.if);
}, { no: true });
cmd('router', 'auto-cost reference-bandwidth <1-4294967:bw>', (s, a) => { s.dev.ospf.refBw = a.no ? 100 : a.v.bw; return '% OSPF: Reference bandwidth is changed.\n        Please ensure reference bandwidth is consistent across all routers.'; }, { np: ['auto-cost reference-bandwidth', 'auto-cost reference-bandwidth <1-4294967:bw>'] });
cmd('router', 'default-information originate [always]', (s, a) => { s.dev.ospf.defaultOrig = !a.no; s.dev.ospf.always = !a.no && a.w.includes('always'); }, { np: ['default-information originate', 'default-information originate always'] });
cmd('router', ['log-adjacency-changes [detail]', 'maximum-paths <1-32:n>', 'distance <1-255:d>'], () => '', { no: true });
cmd('router', 'area <area:a> authentication [message-digest]', () => '', { no: true });

// ===== LINE =====
const lineObj = s => s.dev.lines[s.ctx.line === 'aux' ? 'con' : s.ctx.line] || s.dev.lines.con;
cmd('line', ['password <word:pw>', 'password 7 <word:enc>'], (s, a) => { lineObj(s).password = a.no ? null : (a.v.pw ?? a.v.enc); }, { np: ['password'] });
cmd('line', 'login [local]', (s, a) => {
  const l = lineObj(s);
  l.login = a.no ? null : a.w.includes('local') ? 'local' : 'pw';
  if (l.login === 'pw' && !l.password) return `% Login disabled on line ${s.ctx.line === 'vty' ? '132' : '0'}, until 'password' is set`;
}, { no: true });
cmd('line', ['transport input ( ssh | telnet | all | none )', 'transport input telnet ssh', 'transport input ssh telnet'], (s, a) => { lineObj(s).transport = a.no ? null : a.w.slice(2); }, { when: s => s.ctx.line === 'vty', np: ['transport input'] });
cmd('line', 'exec-timeout <0-35791:m> [<0-2147483:sec>]', (s, a) => { lineObj(s).execTimeout = a.no ? null : `${a.v.m} ${a.v.sec ?? 0}`; }, { np: ['exec-timeout'] });
cmd('line', 'logging synchronous', (s, a) => { lineObj(s).logSync = !a.no; }, { no: true });
cmd('line', 'access-class <word:acl> in', (s, a) => { lineObj(s).accessClass = a.no ? null : a.v.acl; }, { when: s => s.ctx.line === 'vty', no: true });
cmd('line', ['privilege level <0-15:l>', 'history size <0-256:n>'], () => '', { no: true });

// ===== NAMED ACL =====
cmd('std', ['[<1-2147483647:seq>] ' + STD_ENTRY], (s, a) => s.aclAdd(s.ctx.acl, a.v.seq, a.w.slice(a.v.seq != null ? 1 : 0)), { np: ['<1-2147483647:seq>', STD_ENTRY], nofn: (s, a) => s.aclDel(a) });
cmd('ext', EXT_ENTRY.map(e => '[<1-2147483647:seq>] ' + e), (s, a) => s.aclAdd(s.ctx.acl, a.v.seq, a.w.slice(a.v.seq != null ? 1 : 0)), { np: ['<1-2147483647:seq>', ...EXT_ENTRY], nofn: (s, a) => s.aclDel(a) });
cmd('std ext', 'remark <line:text>', (s, a) => s.aclAdd(s.ctx.acl, null, ['remark', a.v.text]));

// ===== VLAN / DHCP =====
cmd('vlan', 'name <word:n>', (s, a) => { s.dev.vlans[s.ctx.vlan].name = a.no ? 'VLAN' + String(s.ctx.vlan).padStart(4, '0') : a.v.n; }, { np: ['name', 'name <word:n>'] });
const pool = s => s.dev.dhcp.pools[s.ctx.pool];
cmd('dhcp', 'network <ip:n> <ip:m>', (s, a) => { pool(s).net = netOf(ip2n(a.v.n), ip2n(a.v.m)); pool(s).mask = ip2n(a.v.m); }, { no: true });
cmd('dhcp', 'default-router <ip:g>', (s, a) => { pool(s).gw = a.no ? null : ip2n(a.v.g); }, { np: ['default-router', 'default-router <ip:g>'] });
cmd('dhcp', 'dns-server <ip:d>', (s, a) => { pool(s).dns = a.no ? null : ip2n(a.v.d); }, { np: ['dns-server', 'dns-server <ip:d>'] });
cmd('dhcp', 'domain-name <word:n>', (s, a) => { pool(s).domain = a.no ? null : a.v.n; }, { np: ['domain-name', 'domain-name <word:n>'] });
cmd('dhcp', 'lease <0-365:d> [<0-23:h>]', () => '', { no: true });

// ===== shared navigation =====
cmd(CFG, 'exit', s => s.exitMode());
cmd(CFG, 'end', s => s.end());

// compile all
for (const c of C) {
  c.pats = c.dsl.flatMap(compile);
  if (c.np) c.npats = c.np.flatMap(compile);
  else if (c.no) c.npats = c.pats;
}
const byMode = {};
for (const c of C) for (const m of c.modes) (byMode[m] ||= []).push(c);

function newOspf(pid) { return { pid, rid: null, activeRid: null, networks: [], passive: new Set(), nonPassive: new Set(), passiveDefault: false, defaultOrig: false, always: false, refBw: 100 }; }
function normArea(a) { return isIp(a) ? String(ip2n(a)) : String(+a); }
function vlist(s) { const out = []; for (const part of String(s).split(',')) { const [a, b] = part.split('-').map(Number); for (let x = a; x <= (b || a); x++) out.push(x); } return out; }

const PROMPTS = { user: '>', priv: '#', config: '(config)#', if: '(config-if)#', subif: '(config-subif)#', range: '(config-if-range)#', router: '(config-router)#', line: '(config-line)#', std: '(config-std-nacl)#', ext: '(config-ext-nacl)#', vlan: '(config-vlan)#', dhcp: '(dhcp-config)#' };

function snapshot(net) {
  const s = {};
  for (const d of Object.values(net.devs)) {
    if (d.kind === 'pc' || d.kind === 'server') continue;
    const st = {};
    for (const n of Object.keys(d.ifaces)) st[n] = net.status(d.name, n);
    s[d.name] = { st, nb: new Map() };
  }
  const c = net.c;
  for (const [dn, o] of Object.entries(c.ospf)) for (const nb of o.nbrs) if (nb.state === 'FULL') s[dn].nb.set(`${nb.rid}|${nb.ifn}`, nb);
  return s;
}
function diffMessages(net, a, b) {
  const out = {};
  for (const dn of Object.keys(b)) {
    const msgs = [];
    const A = a[dn] || { st: {}, nb: new Map() }, B = b[dn];
    for (const [n, st] of Object.entries(B.st)) {
      const was = A.st[n];
      if (was === st || (was === undefined && st !== 'up')) continue;
      const isUp = st === 'up', wasUp = was === 'up';
      if (isUp === wasUp && !(st === 'admin' || was === 'admin')) continue;
      if (st === 'admin') msgs.push(`%LINK-5-CHANGED: Interface ${n}, changed state to administratively down`);
      else if (isUp) msgs.push(`%LINK-5-CHANGED: Interface ${n}, changed state to up`);
      else if (wasUp) msgs.push(`%LINK-3-UPDOWN: Interface ${n}, changed state to down`);
      if (isUp !== wasUp) msgs.push(`%LINEPROTO-5-UPDOWN: Line protocol on Interface ${n}, changed state to ${isUp ? 'up' : 'down'}`);
    }
    const pid = net.devs[dn].ospf?.pid ?? 1;
    for (const [k, nb] of B.nb) if (!A.nb.has(k)) msgs.push(`%OSPF-5-ADJCHG: Process ${pid}, Nbr ${n2ip(nb.rid)} on ${nb.ifn} from LOADING to FULL, Loading Done`);
    for (const [k, nb] of A.nb) if (!B.nb.has(k)) msgs.push(`%OSPF-5-ADJCHG: Process ${pid}, Nbr ${n2ip(nb.rid)} on ${nb.ifn} from FULL to DOWN, Neighbor Down: Interface down or detached`);
    if (msgs.length) out[dn] = msgs;
  }
  return out;
}

export function cloneDev(d) {
  const { net, arp, saved, ...rest } = d;
  return structuredClone(rest);
}
export function restoreDev(d, snap) {
  const keep = { net: d.net, arp: d.arp, saved: d.saved, name: d.name };
  for (const k of Object.keys(d)) delete d[k];
  Object.assign(d, structuredClone(snap), keep);
}

// ---------------------------------------------------------------
export class Session {
  constructor(net, devName, opts = {}) {
    this.net = net; this.dname = devName; this.mode = opts.mode || 'user'; this.ctx = {}; this.history = [];
    this.pending = null; this.child = null; this.remote = !!opts.remote; this.closed = false; this.lastLine = '';
  }
  get dev() { return this.net.devs[this.dname]; }
  promptText() {
    if (this.child) return this.child.promptText();
    if (this.pending) return this.pending.prompt;
    const sub = this.mode === 'if' && this.curIfs().length === 1 && isSub(this.curIfs()[0]) ? 'subif' : this.mode === 'if' && this.ctx.range ? 'range' : this.mode;
    return this.dev.hostname + PROMPTS[sub];
  }
  masked() { if (this.child) return this.child.masked(); return !!this.pending?.mask; }

  ask(prompt, fn, mask = false) { this.pending = { prompt, fn, mask }; return ''; }
  takeMessages() {
    const q = this.net.pendingMsgs?.[this.dname];
    if (!q || !q.length) return '';
    this.net.pendingMsgs[this.dname] = [];
    return '\n' + q.join('\n\n') + '\n';
  }

  // run one line; returns output text
  run(line) {
    if (this.child) {
      const out = this.child.run(line);
      if (this.child.closed) { const msg = this.child.closeMsg; this.child = null; return (out ? out + '\n' : '') + msg; }
      return out;
    }
    const before = snapshot(this.net);
    let out;
    if (this.pending) { const p = this.pending; this.pending = null; out = p.fn(line) ?? ''; }
    else {
      const t = line.trim();
      if (!t) return '';
      this.history.push(t); if (this.history.length > 50) this.history.shift();
      out = this.dispatch(line.replace(/\s+$/, '')) ?? '';
    }
    this.net.touch();
    this.net.portSecurity();
    const msgs = diffMessages(this.net, before, snapshot(this.net));
    this.net.pendingMsgs ||= {};
    for (const [dn, m] of Object.entries(msgs)) (this.net.pendingMsgs[dn] ||= []).push(...m);
    const mine = this.takeMessages();
    return [out, mine].filter(Boolean).join('\n');
  }

  modeCmds(mode) { return (byMode[mode === 'if' ? 'if' : mode] || []).filter(c => !c.when || c.when(this)); }
  dispatch(line) {
    let mode = this.mode;
    let raw = line;
    const execMode = mode === 'user' || mode === 'priv';
    // 'do' in config modes
    const first = raw.trim().split(/\s+/)[0].toLowerCase();
    if (!execMode && first === 'do' && raw.trim().split(/\s+/).length > 1) {
      const rest = raw.replace(/^\s*do\s+/i, '');
      const r = match(this.modeCmds('priv'), rest);
      if (r.ok) { this.logCmd(r.words.join(' ')); return r.cmd.fn(this, { v: r.vals, w: r.words, no: false }); }
      return this.errText(r, rest, 3 + raw.indexOf(rest) - 3);
    }
    let neg = false;
    if (!execMode && first === 'no' && raw.trim().split(/\s+/).length > 1) { neg = true; raw = raw.replace(/^\s*no\s+/i, ''); }
    const pick = cmds => neg ? cmds.filter(c => c.npats).map(c => ({ ...c, pats: c.npats })) : cmds;
    let r = match(pick(this.modeCmds(mode)), raw);
    if (!r.ok && !execMode && mode !== 'config') {
      const g = match(pick(this.modeCmds('config')), raw);
      if (g.ok) { this.leaveSub(); this.mode = 'config'; r = g; }
    }
    if (!r.ok) {
      if (execMode && r.err === 'invalid' && r.toks.length === 1 && r.at === 0) {
        if (this.dev.domainLookup) return `Translating "${r.toks[0].text}"...domain server (255.255.255.255)\n% Unknown command or computer name, or unable to find computer address`;
        return `Translating "${r.toks[0].text}"\n% Unknown command or computer name, or unable to find computer address`;
      }
      return this.errText(r, raw, neg ? line.indexOf(raw) : 0);
    }
    const a = { v: r.vals, w: r.words, no: neg };
    this.logCmd((neg ? 'no ' : '') + r.words.join(' '));
    if (neg && r.cmd.nofn) return r.cmd.nofn(this, a);
    return r.cmd.fn(this, a);
  }
  // every accepted command, with keywords expanded ("sh ip int br" -> "show ip interface brief"), for lab checks
  logCmd(cmd) { ((this.net.cmdLog ||= {})[this.dname] ||= []).push(cmd); }
  errText(r, raw, offset = 0) {
    if (r.err === 'incomplete') return '% Incomplete command.';
    if (r.err === 'ambiguous') return `% Ambiguous command:  "${raw.trim()}"`;
    const pos = r.toks[r.at] ? r.toks[r.at].pos : raw.length;
    return `${' '.repeat(this.promptText().length + offset + pos)}^\n% Invalid input detected at '^' marker.`;
  }

  helpText(line) {
    if (this.child) return this.child.helpText(line);
    if (this.pending) return '';
    let raw = line, mode = this.mode, cmds;
    const execMode = mode === 'user' || mode === 'priv';
    const toks = raw.trim().split(/\s+/);
    if (!execMode && toks[0]?.toLowerCase() === 'do' && /\s/.test(raw.trimStart())) { raw = raw.replace(/^\s*do\s+/i, ''); cmds = this.modeCmds('priv'); }
    else if (!execMode && toks[0]?.toLowerCase() === 'no' && /\s/.test(raw.trimStart())) { raw = raw.replace(/^\s*no\s+/i, ''); cmds = [...this.modeCmds(mode), ...(mode !== 'config' ? this.modeCmds('config') : [])].filter(c => c.npats).map(c => ({ ...c, pats: c.npats })); }
    else {
      cmds = [...this.modeCmds(mode), ...(mode !== 'config' && !execMode ? this.modeCmds('config') : [])];
      if (!execMode) cmds = [...cmds, { pats: compile('do <line:x>'), dsl: [] }, { pats: compile('no <line:x>'), dsl: [] }];
    }
    const h = parseHelp(cmds, raw, HELP);
    if (h.partial) return h.items.map(i => i[0]).join('  ');
    if (!h.items.length) return '% Unrecognized command';
    const w = Math.max(...h.items.map(i => i[0].length)) + 2;
    return h.items.map(([k, v]) => `  ${k.padEnd(w)}${v}`).join('\n');
  }
  completeLine(line) {
    if (this.child) return this.child.completeLine(line);
    if (this.pending) return null;
    const mode = this.mode, execMode = mode === 'user' || mode === 'priv';
    let raw = line, prefix = '', cmds;
    const m = !execMode && line.match(/^(\s*(?:do|no)\s+)/i);
    if (m) { prefix = m[1]; raw = line.slice(prefix.length); cmds = /do/i.test(prefix) ? this.modeCmds('priv') : [...this.modeCmds(mode), ...this.modeCmds('config')].filter(c => c.npats).map(c => ({ ...c, pats: c.npats })); }
    else cmds = [...this.modeCmds(mode), ...(!execMode && mode !== 'config' ? this.modeCmds('config') : [])];
    const r = parseComplete(cmds, raw, HELP);
    return r == null ? null : prefix + r;
  }
  ctrlZ() {
    if (this.child) return this.child.ctrlZ();
    if (this.pending) { this.pending = null; return ''; }
    if (this.mode !== 'user' && this.mode !== 'priv') return this.end();
    return '';
  }

  // ----- mode helpers -----
  leaveSub() { this.ctx = {}; }
  exitMode() {
    if (this.mode === 'config') { this.mode = 'priv'; return '%SYS-5-CONFIG_I: Configured from console by console'; }
    this.mode = 'config'; this.leaveSub();
  }
  end() { this.mode = 'priv'; this.leaveSub(); return '%SYS-5-CONFIG_I: Configured from console by console'; }
  curIfs() { return this.ctx.ifs || []; }
  forIfs(fn) { let out = ''; for (const n of this.curIfs()) { const r = fn(this.dev.ifaces[n], n); if (typeof r === 'string') out += r; } this.net.touch(); return out || undefined; }
  forSw(fn) {
    let out = '';
    const targets = [];
    for (const n of this.curIfs()) {
      targets.push(n);
      // settings on a port-channel are pushed down to its member ports
      if (n.startsWith('Port-channel')) { const g = Number(n.slice(12)); for (const [m, x] of Object.entries(this.dev.ifaces)) if (x.sw?.channel?.group === g && !targets.includes(m)) targets.push(m); }
    }
    for (const n of targets) { const i = this.dev.ifaces[n]; if (!i.sw) continue; const r = fn(i.sw, n); if (typeof r === 'string' && this.curIfs().includes(n)) out += (out ? '\n' : '') + r; }
    this.net.touch(); return out || undefined;
  }
  ifOr(n, fn) { return this.dev.ifaces[n] ? fn() : '%Invalid interface type and number'; }
  privOnly() { return this.mode === 'user' ? `${' '.repeat(this.promptText().length + 5)}^\n% Invalid input detected at '^' marker.` : null; }

  enterIf(n) {
    const d = this.dev;
    if (!d.ifaces[n]) {
      const t = ifType(n)[0];
      if (t === 'Loopback' && d.kind === 'router') { d.ifaces[n] = newIface(n, 'router'); d.ifaces[n].shutdown = false; }
      else if ((t === 'Vlan' || t === 'Port-channel') && d.kind === 'switch') { d.ifaces[n] = newIface(n, 'switch'); d.ifaces[n].shutdown = false; }
      else if (isSub(n) && d.kind === 'router' && d.ifaces[parentOf(n)]) { d.ifaces[n] = newIface(n, 'router'); d.ifaces[n].shutdown = false; }
      else return '%Invalid interface type and number';
    }
    this.ctx = { ifs: [n] }; this.mode = 'if';
  }
  deleteIf(n) {
    const t = ifType(n)[0];
    if (t === 'Loopback' || t === 'Vlan' || isSub(n)) { delete this.dev.ifaces[n]; this.net.touch(); return; }
    return '% Removal of physical interfaces is not permitted';
  }
  enterRange(text) {
    const d = this.dev, out = [];
    for (const part of text.split(',')) {
      const m = part.trim().match(/^([a-zA-Z-]+)\s*(\d+\/)?(\d+\/)?(\d+)\s*(?:-\s*(\d+))?$/);
      if (!m) return '% Invalid input detected at \'^\' marker.';
      const base = (m[2] || '') + (m[3] || '');
      const lo = +m[4], hi = m[5] ? +m[5] : lo;
      for (let k = lo; k <= hi; k++) {
        const n = parseIfName(m[1], base + k);
        if (!n || !d.ifaces[n]) return `% Command rejected: Interface ${n || part.trim()} does not exist`;
        out.push(n);
      }
    }
    this.ctx = { ifs: out, range: true }; this.mode = 'if';
  }
  ifIp(ipS, maskS) {
    const d = this.dev, ip = ip2n(ipS), mask = ip2n(maskS), len = maskLen(mask);
    if (len < 0 || len === 0) return `Bad mask 0x${mask.toString(16).toUpperCase()} for address ${ipS}`;
    if (len < 31 && (ip === netOf(ip, mask) || ip === bcastOf(ip, mask))) return `Bad mask /${len} for address ${ipS}`;
    for (const n of this.curIfs()) {
      const i = d.ifaces[n];
      if (isSub(n) && i.dot1q == null) return '% Configuring IP routing on a LAN subinterface is only allowed if that\nsubinterface is already configured as part of an IEEE 802.10, IEEE 802.1Q,\nor ISL vLAN.';
      for (const [on, oi] of Object.entries(d.ifaces)) {
        if (on === n || oi.ip == null) continue;
        const m2 = Math.min(len, maskLen(oi.mask));
        if (netOf(ip, lenToMask(m2)) === netOf(oi.ip, lenToMask(m2))) return `% ${n2ip(netOf(ip, mask))} overlaps with ${on}`;
      }
      i.ip = ip; i.mask = mask; i.dhcpClient = false;
    }
    this.net.touch();
  }
  enterAcl(name, type) {
    const d = this.dev, ex = d.acls[name];
    if (ex && ex.type !== type) return `% ${name} access-list exists as ${ex.type}`;
    if (!ex) d.acls[name] = { name, type, numbered: /^\d+$/.test(name), entries: [] };
    this.ctx = { acl: name }; this.mode = type === 'standard' ? 'std' : 'ext';
  }
  aclAdd(name, seq, words) {
    const d = this.dev;
    const num = /^\d+$/.test(name) ? +name : null;
    const type = num != null ? ((num < 100 || (num >= 1300 && num < 2000)) ? 'standard' : 'extended') : d.acls[name]?.type;
    if (!d.acls[name]) d.acls[name] = { name, type, numbered: num != null, entries: [] };
    const acl = d.acls[name];
    const e = words[0] === 'remark' ? { remark: words[1] } : parseAclWords(acl.type, words);
    const maxSeq = acl.entries.reduce((m, x) => Math.max(m, x.seq || 0), 0);
    if (seq != null && acl.entries.some(x => x.seq === seq)) return '% Duplicate sequence number';
    e.seq = seq ?? maxSeq + 10; e.hits = 0;
    if (!e.remark && acl.entries.some(x => !x.remark && S.aclEntryText(acl.type, x) === S.aclEntryText(acl.type, e))) return;
    acl.entries.push(e); acl.entries.sort((x, y) => x.seq - y.seq);
    this.net.touch();
  }
  aclDel(a) {
    const acl = this.dev.acls[this.ctx.acl];
    if (a.v.seq != null && a.w.length === 1) acl.entries = acl.entries.filter(e => e.seq !== a.v.seq);
    else { const e = parseAclWords(acl.type, a.w); const t = S.aclEntryText(acl.type, e); acl.entries = acl.entries.filter(x => x.remark || S.aclEntryText(acl.type, x) !== t); }
    this.net.touch();
  }
  ipRoute(v, no) {
    const d = this.dev;
    const net = ip2n(v.net), mask = ip2n(v.mask), len = maskLen(mask);
    if (len < 0) return '%Inconsistent address and mask';
    if (netOf(net, mask) !== net) return '%Inconsistent address and mask';
    const r = { net, len, nh: v.nh ? ip2n(v.nh) : null, exitIf: v.if || null, ad: v.ad || 1 };
    if (r.exitIf && !d.ifaces[r.exitIf]) return '%Invalid interface type and number';
    const same = x => x.net === r.net && x.len === r.len && x.nh === r.nh && x.exitIf === r.exitIf;
    d.routes = d.routes.filter(x => !same(x));
    if (!no) d.routes.push(r);
    this.net.touch();
  }
  banner(text) {
    const delim = text[0], rest = text.slice(1);
    const end = rest.indexOf(delim);
    if (end >= 0) { this.dev.banner = rest.slice(0, end); return; }
    let acc = rest;
    const cont = line => {
      const k = line.indexOf(delim);
      if (k >= 0) { acc += (acc ? '\n' : '') + line.slice(0, k); this.dev.banner = acc; return ''; }
      acc += (acc ? '\n' : '') + line; this.pending = { prompt: '', fn: cont }; return '';
    };
    this.pending = { prompt: '', fn: cont };
    return `Enter TEXT message.  End with the character '${delim}'.`;
  }
  genRsa(mod) {
    const d = this.dev;
    if (/^(Router|Switch)$/.test(d.hostname)) return `% Please define a hostname other than ${d.hostname}.`;
    if (!d.domainName) return '% Please define a domain-name first.';
    const finish = bits => {
      const n = Number(bits) || 512;
      if (n < 360 || n > 4096) return '% Key modulus must be between 360 and 4096';
      d.rsa = n; if (d.sshVer == null) d.sshVer = n >= 768 ? null : 1;
      return `% Generating ${n} bit RSA keys, keys will be non-exportable...[OK]\n*Mar 1 0:12:4.123: %SSH-5-ENABLED: SSH 1.99 has been enabled`;
    };
    const head = `The name for the keys will be: ${d.hostname}.${d.domainName}`;
    if (mod) return head + '\n' + finish(mod);
    return head + '\nChoose the size of the key modulus in the range of 360 to 4096 for your\n  General Purpose Keys. Choosing a key modulus greater than 512 may take\n  a few minutes.\n' + this.ask('How many bits in the modulus [512]: ', finish);
  }

  // ----- exec helpers -----
  doEnable() {
    const d = this.dev;
    const pw = d.enableSecret || d.enablePassword;
    if (!pw) { if (this.remote) return '% No password set'; this.mode = 'priv'; return; }
    let tries = 0;
    const check = ans => {
      if (ans === pw) { this.mode = 'priv'; return ''; }
      if (++tries >= 3) return '% Bad secrets\n';
      return this.ask('Password: ', check, true);
    };
    return this.ask('Password: ', check, true);
  }
  doExit() {
    if (this.remote) { this.closed = true; this.closeMsg = `\n[Connection to ${this.remoteIp} closed by foreign host]`; return ''; }
    this.mode = 'user'; this.ctx = {};
    const d = this.dev;
    return `\n\n${d.hostname} con0 is now available\n\n\n\n\n\nPress RETURN to get started.` + this.ask('', () => this.loginFlow(d.lines.con, true));
  }
  loginFlow(line, console) {
    const d = this.dev;
    const ban = d.banner != null ? d.banner + '\n' : '';
    if (!line.login) return ban;
    if (line.login === 'local') {
      const u = this.ask('Username: ', user => this.ask('Password: ', pw => {
        const x = d.users[user];
        if (x && (x.secret ?? x.password) === pw) return '';
        return '% Login invalid\n\n' + this.loginFlow(line, console);
      }, true));
      return `${ban}\nUser Access Verification\n` + u;
    }
    if (!line.password) return ban;
    let tries = 0;
    const check = pw => { if (pw === line.password) return ''; if (++tries >= 3) { if (this.remote) { this.closed = true; this.closeMsg = '% Bad passwords\n\n[Connection closed by foreign host]'; return ''; } return '% Bad passwords\n' + this.loginFlow(line, console); } return this.ask('Password: ', check, true); };
    return `${ban}\nUser Access Verification\n` + this.ask('Password: ', check, true);
  }
  save() { this.dev.saved = cloneDev(this.dev); }
  restore() {
    const d = this.dev;
    if (d.saved && d.saved !== 'factory') restoreDev(d, d.saved);
    else { const f = newDevice(d.name, d.kind, Object.keys(d.ifaces).filter(n => !isSub(n) && !/^(Loopback|Vlan(?!1$)|Port-channel)/.test(n)), { model: d.model, hostname: d.kind === 'switch' ? 'Switch' : 'Router' }); for (const [n, i] of Object.entries(d.ifaces)) if (f.ifaces[n]) f.ifaces[n].link = i.link; f.services = d.services; restoreDev(d, cloneDev(f)); }
    if (d.ospf) d.ospf.activeRid = null;
    this.net.clears[d.name] = Date.now();
    this.net.touch();
  }
  doReload() {
    const d = this.dev;
    const go = () => this.ask('Proceed with reload? [confirm]', ans => {
      if (/^n/i.test(ans)) return '';
      this.restore(); this.mode = 'user'; this.ctx = {};
      return `\n%SYS-5-RELOAD: Reload requested by console. Reload Reason: Reload Command.\n\nSystem Bootstrap, Version 15.4\nInitializing Hardware ...\n\nCisco IOS Software, Version 15.4(3)M2\n\nPress RETURN to get started!\n` + (this.dev.banner != null ? '\n' + this.dev.banner : '');
    });
    const cur = S.runningConfig(this.net, d).split('\n').slice(3).join('\n');
    const sv = d.saved && d.saved !== 'factory' ? S.runningConfig(this.net, d.saved).split('\n').slice(3).join('\n') : null;
    if (cur !== sv) return this.ask('System configuration has been modified. Save? [yes/no]: ', ans => {
      if (/^y/i.test(ans)) { this.save(); return 'Building configuration...\n[OK]\n' + go(); }
      return go();
    });
    return go();
  }
  clearOspf() {
    const d = this.dev; if (!d.ospf) return '';
    const before = (this.net.c.ospf[d.name]?.nbrs || []).filter(n => n.state === 'FULL');
    d.ospf.activeRid = null;
    this.net.clears[d.name] = Date.now();
    for (const st of Object.values(this.net.drState)) {
      if (st.dr?.startsWith(d.name + '|')) st.dr = null;
      if (st.bdr?.startsWith(d.name + '|')) st.bdr = null;
    }
    this.net.touch();
    const after = (this.net.c.ospf[d.name]?.nbrs || []).filter(n => n.state === 'FULL');
    const L = [];
    for (const nb of before) L.push(`%OSPF-5-ADJCHG: Process ${d.ospf.pid}, Nbr ${n2ip(nb.rid)} on ${nb.ifn} from FULL to DOWN, Neighbor Down: Interface down or detached`);
    for (const nb of after) L.push(`%OSPF-5-ADJCHG: Process ${d.ospf.pid}, Nbr ${n2ip(nb.rid)} on ${nb.ifn} from LOADING to FULL, Loading Done`);
    // tell neighbours too
    this.net.pendingMsgs ||= {};
    for (const nb of before) (this.net.pendingMsgs[nb.dev] ||= []).push(`%OSPF-5-ADJCHG: Process ${this.net.devs[nb.dev].ospf.pid}, Nbr ${n2ip(this.net.rid(d))} on ${nb.peerIf} from LOADING to FULL, Loading Done`);
    return '\n' + L.join('\n\n');
  }
  doPing(v) {
    const dst = ip2n(v.dst), rep = v.rep || 5;
    let srcIf = v.src || null;
    if (v.srcip) { const own = Object.entries(this.dev.ifaces).find(([, i]) => i.ip === ip2n(v.srcip)); if (!own) return `% Invalid source address- IP address not on any of our up interfaces`; srcIf = own[0]; }
    if (srcIf && !this.dev.ifaces[srcIf]) return '% Invalid source interface';
    const r = this.net.test(this.dname, dst, 'icmp', { srcIf, count: rep });
    const k = `${this.dname}>${dst}`;
    this.net.arpSeen ||= new Set();
    let marks;
    if (r.ok) { marks = this.net.arpSeen.has(k) ? '!'.repeat(rep) : '.' + '!'.repeat(rep - 1); this.net.arpSeen.add(k); }
    else marks = Array.from({ length: rep }, (_, j) => r.code === 'U' && j % 2 === 0 ? 'U' : '.').join('');
    const ok = (marks.match(/!/g) || []).length;
    const L = ['Type escape sequence to abort.', `Sending ${rep}, 100-byte ICMP Echos to ${v.dst}, timeout is 2 seconds:`];
    if (srcIf) L.push(`Packet sent with a source address of ${n2ip(this.dev.ifaces[srcIf].ip ?? 0)}`);
    L.push(marks, `Success rate is ${Math.round(100 * ok / rep)} percent (${ok}/${rep})${ok ? ', round-trip min/avg/max = 1/2/5 ms' : ''}`);
    this.lastTest = r;
    return L.join('\n');
  }
  doTrace(dstS) {
    const dst = ip2n(dstS);
    const src = this.net.srcIpFor(this.dname, dst);
    const L = ['Type escape sequence to abort.', `Tracing the route to ${dstS}`, 'VRF info: (vrf in name/id, vrf out name/id)'];
    if (src == null) { L.push('  1  *  *  *'); return L.join('\n'); }
    const r = this.net.forward(this.dname, { src, dst, proto: 'udp', sport: 49152, dport: 33434 });
    const hops = r.hops.slice(1);
    hops.forEach((h, k) => {
      const ip = k === hops.length - 1 && r.ok ? dst : h.ip;
      L.push(`  ${k + 1} ${n2ip(ip)} ${k}msec ${k + 1} msec 0 msec`);
    });
    if (!r.ok) for (let k = 0; k < 3; k++) L.push(`  ${hops.length + k + 1}  *  *  * `);
    return L.join('\n');
  }
  doRemote(dstS, proto, user) {
    const dst = ip2n(dstS);
    const r = this.net.test(this.dname, dst, proto);
    const head = proto === 'telnet' ? `Trying ${dstS} ...` : '';
    if (!r.ok) {
      if (r.code === 'refused') return `${head}\n% Connection refused by remote host`;
      return proto === 'telnet' ? `${head}\n% Connection timed out; remote host not responding` : '% Connection timed out; remote host not responding';
    }
    const ch = new Session(this.net, r.dev, { remote: true });
    ch.remoteIp = dstS;
    this.child = ch;
    const td = this.net.devs[r.dev];
    if (proto === 'ssh') {
      const u = td.users[user];
      const lv = td.lines.vty;
      if (lv.login !== 'local') return ch.loginFlow(lv, false);
      let tries = 0;
      const chk = pw => { if (u && (u.secret ?? u.password) === pw) return ''; if (++tries >= 3) { ch.closed = true; ch.closeMsg = '% Authentication failed.\n[Connection to ' + dstS + ' closed by foreign host]'; return ''; } return ch.ask('Password: ', chk, true); };
      return (td.banner != null ? td.banner + '\n' : '') + ch.ask('Password: ', chk, true);
    }
    return `${head}Open\n` + ch.loginFlow(td.lines.vty, false);
  }
  showArp() {
    const d = this.dev; const L = ['Protocol  Address          Age (min)  Hardware Addr   Type   Interface'];
    for (const [n, i] of Object.entries(d.ifaces)) {
      if (i.ip == null || !this.net.up(d.name, n)) continue;
      L.push(`Internet  ${n2ip(i.ip).padEnd(17)}-          ${i.mac}  ARPA   ${n}`);
      for (const m of this.net.segMembers(d.name, n)) { if (m.d === d.name) continue; const pi = this.net.devs[m.d].ifaces[m.i]; if (pi.ip != null) L.push(`Internet  ${n2ip(pi.ip).padEnd(17)}0          ${pi.mac}  ARPA   ${n}`); }
    }
    return L.join('\n');
  }
}

function parseAclWords(type, w) {
  const e = { action: w[0] };
  let i = 1;
  const addr = std => {
    if (w[i] === 'any') { i++; return { any: true }; }
    if (w[i] === 'host') { const a = ip2n(w[i + 1]); i += 2; return { addr: a, wild: 0 }; }
    const a = ip2n(w[i]);
    if (w[i + 1] && isIp(w[i + 1])) { const wild = ip2n(w[i + 1]); i += 2; return { addr: (a & ~wild) >>> 0, wild }; }
    i++; return { addr: a, wild: 0 };
  };
  const port = () => {
    const op = w[i];
    if (!['eq', 'neq', 'lt', 'gt', 'range'].includes(op)) return null;
    const pv = t => /^\d+$/.test(t) ? +t : PORT_NAMES[t] ?? PORT_NAMES[Object.keys(PORT_NAMES).find(n => n.startsWith(t))];
    if (op === 'range') { const r = { op, a: pv(w[i + 1]), b: pv(w[i + 2]) }; i += 3; return r; }
    const r = { op, a: pv(w[i + 1]) }; i += 2; return r;
  };
  if (type === 'standard') { e.src = addr(true); e.log = w[i] === 'log'; return e; }
  e.proto = w[i++];
  e.src = addr(); e.sp = (e.proto === 'tcp' || e.proto === 'udp') ? port() : null;
  e.dst = addr(); e.dp = (e.proto === 'tcp' || e.proto === 'udp') ? port() : null;
  if (['echo', 'echo-reply', 'unreachable', 'time-exceeded'].includes(w[i])) e.icmp = w[i++];
  if (w[i] === 'established') { e.est = true; i++; }
  if (w[i] === 'log') e.log = true;
  return e;
}

// Apply a block of IOS config text silently (for lab setup / answers)
export function applyConfig(net, devName, text) {
  const s = new Session(net, devName, { mode: 'config' });
  const errors = [];
  for (const rawLine of text.split('\n')) {
    const line = rawLine.replace(/\r/g, '');
    if (s.pending) { s.run(line); continue; }
    const t = line.trim();
    if (!t || t.startsWith('!')) continue;
    if (t === 'end') { s.mode = 'config'; s.ctx = {}; continue; }
    const out = s.run(t);
    if (/% (Invalid|Incomplete|Ambiguous)/.test(out)) errors.push(`${devName}: ${t} -> ${out.split('\n').pop()}`);
  }
  net.pendingMsgs = {};
  return errors;
}
export { shortIf };
