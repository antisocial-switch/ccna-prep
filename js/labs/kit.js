// Lab building + checking helpers
import { Network } from '../sim/engine.js';
import { newDevice, PORTS, parseIfName } from '../sim/model.js';
import { applyConfig, cloneDev, Session } from '../sim/cli.js';
import { PcSession } from '../sim/pc.js';
import { ip2n, n2ip, maskLen, lenToMask, netOf } from '../sim/ip.js';
import { runningConfig, aclEntryText } from '../sim/show.js';

const ifn = s => parseIfName(s) || s;

export function buildLab(lab) {
  const net = new Network();
  for (const d of lab.devices) {
    const ports = Array.isArray(d.ports) ? d.ports.map(ifn) : PORTS[d.ports || (d.kind === 'router' ? 'isr4331' : d.kind === 'switch' ? 'sw2960' : 'pc')];
    const dev = newDevice(d.name, d.kind, ports, { model: d.model, hostname: d.hostname || (d.kind === 'router' ? 'Router' : d.kind === 'switch' ? 'Switch' : d.name), services: d.services });
    if (d.kind === 'pc' || d.kind === 'server') {
      const nic = dev.ifaces[ports[0]];
      if (d.ip) { nic.ip = ip2n(d.ip); nic.mask = ip2n(d.mask || '255.255.255.0'); }
      if (d.gw) dev.gw = ip2n(d.gw);
      nic.shutdown = false;
    }
    net.add(dev);
  }
  for (const [a, ai, b, bi] of lab.links) net.link(a, ifn(ai), b, ifn(bi));
  const errors = [];
  for (const d of lab.devices) if (d.config) errors.push(...applyConfig(net, d.name, d.config));
  if (errors.length) console.warn(`[lab ${lab.id}] config errors:\n` + errors.join('\n'));
  // all devices "boot" together: fresh router IDs and a simultaneous DR/BDR election
  net.drState = {}; net.clears = {}; net.fhrpState = {};
  for (const d of Object.values(net.devs)) if (d.ospf) d.ospf.activeRid = null;
  net.touch(); void net.c;
  net.portSecurity(); net.pendingMsgs = {}; net.cmdLog = {}; // the lab's own setup commands don't count
  for (const d of Object.values(net.devs)) if (d.kind === 'router' || d.kind === 'switch') d.saved = cloneDev(d);
  net.touch();
  return net;
}

// Type a lab's solution into its devices (used by the self-test and the "How it works" gallery)
export function applySolution(net, lab) {
  const log = [];
  for (const [dn, text] of Object.entries(lab.solution || {})) {
    const d = net.devs[dn];
    if (!d) { log.push(`!! no device ${dn}`); continue; }
    if (d.kind === 'pc' || d.kind === 'server') {
      const s = new PcSession(net, dn);
      for (const l of text.split('\n')) log.push(`${dn}> ${l}\n${s.run(l)}`);
      continue;
    }
    const s = new Session(net, dn, { mode: 'priv' });
    s.run('configure terminal');
    for (let line of text.split('\n')) {
      const act = line.match(/^!\s*action\s+(\d+)/);
      if (act) { lab.actions[+act[1]].fn(net); net.touch(); net.portSecurity(); continue; }
      const ans = line.match(/\(answer:\s*(\w+)\)/);
      line = line.replace(/\s*\(answer:.*\)\s*$/, '');
      if (!line.trim()) continue;
      const out = s.run(line);
      if (/% (Invalid|Incomplete|Ambiguous)/.test(out)) log.push(`!! ${dn}: "${line}" -> ${out}`);
      if (ans && s.pending) s.run(ans[1]);
      else if (s.pending && line.trim() === 'end') s.pending = null;
    }
  }
  return log;
}

// Run test traffic without leaving traces (ACL hit counters, NAT translations, DHCP bindings)
function quiet(net, fn) {
  const saved = Object.values(net.devs).map(d => ({ d, hits: Object.values(d.acls).map(a => a.entries.map(e => e.hits)), nat: JSON.stringify({ t: d.nat.trans, h: d.nat.hits, m: d.nat.misses }) }));
  const natId = net.natId, icmp = net.icmpId;
  try { return fn(); }
  finally {
    for (const s of saved) {
      Object.values(s.d.acls).forEach((a, k) => a.entries.forEach((e, j) => { e.hits = s.hits[k]?.[j] ?? 0; }));
      const n = JSON.parse(s.nat); s.d.nat.trans = n.t; s.d.nat.hits = n.h; s.d.nat.misses = n.m;
    }
    net.natId = natId; net.icmpId = icmp;
  }
}

// helpers available to lab checks
export function helpers(net) {
  const dev = n => net.devs[n];
  const h = {
    net,
    dev,
    ping: (from, to) => quiet(net, () => net.test(from, ip2n(to), 'icmp').ok),
    pingSrc: (from, srcIf, to) => quiet(net, () => net.test(from, ip2n(to), 'icmp', { srcIf: ifn(srcIf) }).ok),
    // run fn with an interface temporarily shut down (to test failover), then put it back
    whileDown: (a, i, fn) => { const x = dev(a).ifaces[ifn(i)]; const was = x.shutdown; x.shutdown = true; net.touch(); try { return fn(); } finally { x.shutdown = was; net.touch(); void net.c; } },
    svc: (from, svc, to) => quiet(net, () => net.test(from, ip2n(to), svc).ok),
    nbr: (a, b, state = 'FULL') => (net.c.ospf[a]?.nbrs || []).some(x => x.dev === b && x.state === state),
    nbrCount: a => (net.c.ospf[a]?.nbrs || []).filter(x => x.state === 'FULL').length,
    rid: a => { const d = dev(a); return d.ospf ? n2ip(net.rid(d) ?? 0) : null; },
    role: (a, i) => net.c.ospf[a]?.ifs[ifn(i)]?.state,
    ospfOn: (a, i) => !!net.c.ospf[a]?.ifs[ifn(i)],
    passive: (a, i) => { const d = dev(a); return !!d.ospf && net.isPassive(d, ifn(i)); },
    route: (a, prefix, code) => {
      const [p, l] = prefix.split('/'); const pn = ip2n(p), len = +l;
      return net.routes(a).some(r => r.net === pn && r.len === len && (!code || r.code === code || r.code.startsWith(code)));
    },
    up: (a, i) => net.up(a, ifn(i)),
    ip: (a, i) => { const x = dev(a).ifaces[ifn(i)]; return x && x.ip != null ? `${n2ip(x.ip)}/${maskLen(x.mask)}` : null; },
    cfg: (a, re) => re.test(runningConfig(net, dev(a))),
    // commands the learner actually ran on a device (keywords expanded), e.g. h.ran('S1', /^show clock/)
    ran: (a, re) => (net.cmdLog?.[a] || []).some(c => re.test(c)),
    cost: (a, i) => net.c.ospf[a]?.ifs[ifn(i)]?.cost,
    acl: (a, name) => dev(a).acls[name],
    // ACL lines exactly as "show access-lists" prints them (without sequence numbers / counters)
    aclLines: (a, name) => { const x = dev(a).acls[name]; return x ? x.entries.filter(e => !e.remark).map(e => aclEntryText(x.type, e, true)) : []; },
    aclIs: (a, name, lines) => { const x = dev(a).acls[name]; if (!x) return false; const got = x.entries.filter(e => !e.remark).map(e => aclEntryText(x.type, e, true)); return got.length === lines.length && got.every((g, k) => g === lines[k]); },
    vtyAcl: a => dev(a).lines.vty.accessClass,
    aclOn: (a, i, dir) => dev(a).ifaces[ifn(i)]?.[dir === 'out' ? 'aclOut' : 'aclIn'],
    nat: (a, i) => dev(a).ifaces[ifn(i)]?.nat,
    vlan: (sw, id) => dev(sw).vlans[id],
    access: (sw, i) => { const x = dev(sw).ifaces[ifn(i)]; return x?.sw && net.opMode(sw, ifn(i)) === 'access' ? x.sw.access : null; },
    trunk: (sw, i) => net.opMode(sw, ifn(i)) === 'trunk' && net.up(sw, ifn(i)),
    saved: a => { const d = dev(a); return d.saved && d.saved !== 'factory' && runningConfig(net, d.saved).split('\n').slice(3).join('\n') === runningConfig(net, d).split('\n').slice(3).join('\n'); },
    hasDefault: a => net.routes(a).some(r => r.len === 0),
    // ---- ENCOR helpers ----
    // first-hop redundancy role of a device's group: 'active' (HSRP active / VRRP master / GLBP AVG), 'standby', 'listen' or null
    fhrp: (a, i, proto, g) => { const x = dev(a).ifaces[ifn(i)]?.fhrp?.find(e => e.proto === proto && e.g === g); if (!x) return null; const r = net.fhrpRole(a, ifn(i), x); return !r ? 'init' : r.owner ? 'active' : r.standbyMe ? 'standby' : 'listen'; },
    fhrpCfg: (a, i, proto, g) => dev(a).ifaces[ifn(i)]?.fhrp?.find(e => e.proto === proto && e.g === g) || null,
    avf: (a, i, g) => { const x = dev(a).ifaces[ifn(i)]?.fhrp?.find(e => e.proto === 'glbp' && e.g === g); return !!x && !!net.fhrpRole(a, ifn(i), x)?.avf; },
    stp: (a, vid) => net.stpFor(a, vid),
    stpRoot: (a, vid) => net.stpFor(a, vid)?.root || null,
    stpRole: (a, vid, i) => net.stpFor(a, vid)?.ports[ifn(i)]?.role || null,
    stpState: (a, vid, i) => net.stpFor(a, vid)?.ports[ifn(i)]?.sts || null,
    bundled: (a, i) => net.bundle(a, ifn(i)),
    bgpUp: (a, ip) => !!net.c.bgp[a]?.nbrs[ip]?.up,
    bgpBest: (a, prefix) => { const [p, l] = prefix.split('/'); return net.c.bgp[a]?.table[ip2n(p) + '/' + l]?.find(x => x.best) || null; },
    ntpSynced: a => !!net.ntp()[a]?.synced,
    ntpStratum: a => net.ntp()[a]?.stratum ?? 16,
    errdis: (a, i) => !!dev(a).ifaces[ifn(i)]?.errdisabled,
  };
  return h;
}

// format helper for addressing tables
export const A = (dev, iface, ip, mask, gw = '') => [dev, iface, ip, mask, gw];
export { ip2n, n2ip, netOf, lenToMask };
