// Device + interface model.
const TYPES = [
  // [canonical, short, abbreviations (prefix-matchable full word), default bw kbps]
  ['GigabitEthernet', 'Gi', 'gigabitethernet', 1000000],
  ['FastEthernet', 'Fa', 'fastethernet', 100000],
  ['Ethernet', 'Et', 'ethernet', 10000],
  ['Serial', 'Se', 'serial', 1544],
  ['Loopback', 'Lo', 'loopback', 8000000],
  ['Vlan', 'Vl', 'vlan', 1000000],
  ['Port-channel', 'Po', 'port-channel', 1000000],
  ['Tunnel', 'Tu', 'tunnel', 100],
  ['Null', 'Nu', 'null', 10000000],
];
export const IFTYPES = TYPES;

// Parse "g0/0/1", "gig0/0", "GigabitEthernet0/0.10", "lo0", "vlan10" (or split type+num)
export function parseIfName(type, num) {
  if (num === undefined) {
    const m = String(type).match(/^([a-zA-Z-]+)\s*([\d/.]+)$/);
    if (!m) return null;
    type = m[1]; num = m[2];
  }
  if (!/^\d+(\/\d+){0,2}(\.\d+)?$/.test(num)) return null;
  const t = type.toLowerCase();
  // IOS-like: 'f'=FastEthernet, 'g'=Gigabit, 's'=Serial, 'l'=Loopback, 'v'=Vlan, 'e'=Ethernet, 'p'=Port-channel
  const hits = TYPES.filter(x => x[2].startsWith(t));
  if (!hits.length) return null;
  const chosen = hits.length === 1 ? hits[0] : hits.find(x => x[2][0] === t[0]);
  return chosen[0] + num;
}
export const ifType = name => TYPES.find(t => name.startsWith(t[0])) || TYPES[0];
export const shortIf = name => { const t = ifType(name); return t[1] + name.slice(t[0].length); };
export const isSub = name => name.includes('.');
export const parentOf = name => name.split('.')[0];

let macSeq = 0x10;
function mac() {
  macSeq++;
  const h = (macSeq * 2654435761 >>> 0).toString(16).padStart(8, '0');
  return `0060.${h.slice(0, 4)}.${h.slice(4, 8)}`;
}

export function newIface(name, devKind) {
  const t = ifType(name);
  const loop = t[0] === 'Loopback';
  const swPort = devKind === 'switch' && (t[0] === 'FastEthernet' || t[0] === 'GigabitEthernet' || t[0] === 'Port-channel');
  return {
    name,
    shutdown: devKind === 'router' ? !loop : (t[0] === 'Vlan'),
    ip: null, mask: null, description: '',
    bw: null, clockRate: null,
    mac: mac(),
    ospf: { cost: null, priority: 1, hello: null, dead: null, net: null, pid: null, area: null },
    aclIn: null, aclOut: null, nat: null, helpers: [],
    dot1q: null, native: false,
    sw: swPort ? newSw() : null,
    fhrp: [], // first-hop redundancy groups: {proto:'hsrp'|'vrrp'|'glbp', g, ip, pri, preempt, auth, tracks:[{obj, dec}], ...}
    tunnel: null, // {src: interface name or IP string, dst: number, mode}
    errdisabled: false,
    dhcpClient: false,
  };
}

export function newSw() {
  return { mode: 'dynamic auto', access: 1, native: 1, allowed: null, nonegotiate: false,
    ps: { on: false, max: 1, violation: 'shutdown', sticky: false, macs: [] }, portfast: false, bpduguard: false, channel: null,
    // spanning tree per-port settings
    stpCost: null, stpVlanCost: {}, stpPrio: 128, stpVlanPrio: {}, mstCost: {}, mstPrio: {}, guard: null, bpdufilter: false,
    lacpPrio: 32768, lacpFast: false };
}
// Routers always route; a multilayer switch (Catalyst 3650 here) routes once "ip routing" is on.
export const l3Capable = d => d.kind === 'router' || !!d.l3;
export const isL3 = d => d.kind === 'router' || (!!d.l3 && !!d.ipRouting);

export function newDevice(name, kind, ports, opts = {}) {
  const model = opts.model || (kind === 'router' ? 'ISR4331' : kind === 'switch' ? '2960-24TT' : kind === 'server' ? 'Server-PT' : 'PC-PT');
  const d = {
    name, kind, model,
    l3: kind === 'switch' && /3650|3850|9300|multilayer/i.test(model), ipRouting: kind === 'router',
    hostname: opts.hostname || name,
    ifaces: {},
    enableSecret: null, enablePassword: null, servicePwEnc: false,
    domainLookup: true, domainName: null, users: {}, rsa: 0, sshVer: null,
    banner: null,
    lines: { con: { password: null, login: null, logSync: false, execTimeout: null }, vty: { password: null, login: null, transport: null, accessClass: null, execTimeout: null } },
    routes: [], // static routes
    ospf: null, // {pid, rid, activeRid, networks:[], passive:Set, passiveDefault, defaultOrig, always, refBw}
    acls: {},
    nat: { pools: {}, rules: [], trans: [], hits: 0, misses: 0 },
    vlans: { 1: { name: 'default' } },
    dhcp: { excluded: [], pools: {}, bindings: [] },
    defaultGateway: null, // switch
    stpMode: 'pvst', stpPri: {}, mstPri: {}, mst: { name: '', rev: 0, inst: {} }, pfDefault: false, bpduGuardDefault: false, loopGuardDefault: false,
    lacpSysPri: 32768, ecLoadBalance: null,
    tracks: {}, // track objects: {n: {type:'interface', ifn} }
    vrrpV3: false,
    bgp: null,
    ntpMaster: null, tz: null, ntpPeers: [],
    pwMinLen: null, loginBlock: null,
    cdp: true, ntp: [], logging: [], snmp: [],
    services: opts.services || [], // hosts: ['http','ftp','dns',...]
    // hosts
    gw: null, dns: null,
    arp: new Set(),
    saved: null,
  };
  for (const p of ports) d.ifaces[p] = newIface(p, kind);
  if (kind === 'switch' && !d.ifaces.Vlan1) d.ifaces.Vlan1 = newIface('Vlan1', kind);
  return d;
}

export const PORTS = {
  isr4331: ['GigabitEthernet0/0/0', 'GigabitEthernet0/0/1', 'GigabitEthernet0/0/2', 'Serial0/1/0', 'Serial0/1/1'],
  isr4321: ['GigabitEthernet0/0/0', 'GigabitEthernet0/0/1', 'Serial0/1/0', 'Serial0/1/1'],
  r1941: ['GigabitEthernet0/0', 'GigabitEthernet0/1', 'Serial0/0/0', 'Serial0/0/1'],
  r2911: ['GigabitEthernet0/0', 'GigabitEthernet0/1', 'GigabitEthernet0/2', 'Serial0/0/0', 'Serial0/0/1'],
  sw2960: [...Array.from({ length: 24 }, (_, i) => `FastEthernet0/${i + 1}`), 'GigabitEthernet0/1', 'GigabitEthernet0/2'],
  sw2960_48: [...Array.from({ length: 48 }, (_, i) => `FastEthernet0/${i + 1}`), 'GigabitEthernet0/1', 'GigabitEthernet0/2'],
  pc: ['FastEthernet0'],
  sw3650: [...Array.from({ length: 24 }, (_, i) => `GigabitEthernet1/0/${i + 1}`), ...Array.from({ length: 4 }, (_, i) => `GigabitEthernet1/1/${i + 1}`)],
};

export function ifaceSort(a, b) {
  const ta = TYPES.findIndex(t => a.startsWith(t[0])), tb = TYPES.findIndex(t => b.startsWith(t[0]));
  const order = ['FastEthernet', 'GigabitEthernet', 'Ethernet', 'Serial', 'Port-channel', 'Loopback', 'Tunnel', 'Vlan', 'Null'];
  const oa = order.indexOf(TYPES[ta][0]), ob = order.indexOf(TYPES[tb][0]);
  if (oa !== ob) return oa - ob;
  const na = a.slice(TYPES[ta][0].length).split(/[/.]/).map(Number), nb = b.slice(TYPES[tb][0].length).split(/[/.]/).map(Number);
  for (let i = 0; i < Math.max(na.length, nb.length); i++) {
    const x = na[i] ?? -1, y = nb[i] ?? -1;
    if (x !== y) return x - y;
  }
  return 0;
}
