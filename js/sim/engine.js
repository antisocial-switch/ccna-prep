// Network engine: L2 segments, interface status, OSPF, routing, ACL, NAT, DHCP, packet walk.
import { ip2n, n2ip, lenToMask, maskLen, netOf, sameNet, wildMatch, isMulticast } from './ip.js';
import { ifType, isSub, parentOf, isL3, l3Capable } from './model.js';

export const SERVICES = { http: ['tcp', 80], https: ['tcp', 443], ftp: ['tcp', 21], telnet: ['tcp', 23], ssh: ['tcp', 22], smtp: ['tcp', 25], pop3: ['tcp', 110], dns: ['udp', 53], tftp: ['udp', 69], snmp: ['udp', 161], ntp: ['udp', 123], syslog: ['udp', 514] };
export const PORT_NAMES = { www: 80, http: 80, ftp: 21, 'ftp-data': 20, telnet: 23, smtp: 25, domain: 53, pop3: 110, bootps: 67, bootpc: 68, tftp: 69, snmp: 161, snmptrap: 162, ntp: 123, syslog: 514, ssh: 22, https: 443, isakmp: 500 };
const PROTO_NUM = { icmp: 1, tcp: 6, udp: 17, ospf: 89, eigrp: 88, gre: 47, esp: 50, ahp: 51 };

const key = (d, i) => `${d}|${i}`;
const unkey = k => { const [d, i] = k.split('|'); return { d, i }; };

export class Network {
  constructor() {
    this.devs = {}; this.links = []; this.version = 1; this._cache = null;
    this.drState = {}; this.fhrpState = {}; this.clears = {}; this.natId = 1024; this.icmpId = 1; this.t0 = Date.now();
    this.tunUp = {}; // tunnel line-protocol state, decided from the underlay routes
    this.log = []; // syslog-like messages for consoles
  }
  add(d) { this.devs[d.name] = d; d.net = this; return d; }
  link(a, ai, b, bi) {
    this.links.push([a, ai, b, bi]);
    this.devs[a].ifaces[ai].link = { d: b, i: bi };
    this.devs[b].ifaces[bi].link = { d: a, i: ai };
  }
  touch() { this.version++; this._cache = null; }
  peer(d, i) { const l = this.devs[d].ifaces[i]?.link; return l || null; }

  // ---------- interface status ----------
  status(dn, ifn) {
    const d = this.devs[dn], i = d.ifaces[ifn];
    if (!i) return 'down';
    if (i.shutdown) return 'admin';
    if (i.errdisabled) return 'err';
    if (isSub(ifn)) return this.status(dn, parentOf(ifn)) === 'up' ? 'up' : 'down';
    const t = ifType(ifn)[0];
    if (t === 'Loopback' || t === 'Null') return 'up';
    if (t === 'Tunnel') {
      if (!this._computing && (!this._cache || this._cache.v !== this.version)) void this.c; // tunnel state comes from the routing tables
      return this.tunUp[key(dn, ifn)] ? 'up' : 'down';
    }
    if (t === 'Port-channel') {
      const g = Number(ifn.slice(12));
      const n = Object.keys(d.ifaces).filter(n => d.ifaces[n].sw?.channel?.group === g && n !== ifn && this.bundle(dn, n) === 'P').length;
      return n >= (i.minLinks || 1) ? 'up' : 'down';
    }
    if (t === 'Vlan') {
      const vid = Number(ifn.slice(4));
      if (!d.vlans[vid]) return 'down';
      for (const p of Object.keys(d.ifaces)) {
        const pi = d.ifaces[p];
        if (!pi.sw || this.status(dn, p) !== 'up') continue;
        const m = this.opMode(dn, p);
        if ((m === 'access' && pi.sw.access === vid) || (m === 'trunk' && this.allowed(pi, vid))) return 'up';
      }
      return 'down';
    }
    if (d.kind === 'switch' && i.sw && i.sw.channel) {
      // port-channel member bundles only if both ends compatible
      const pr = this.peer(dn, ifn);
      if (pr) { const pi = this.devs[pr.d].ifaces[pr.i]; if (!channelOk(i.sw.channel, pi.sw?.channel)) return 'down'; }
    }
    const p = this.peer(dn, ifn);
    if (!p) return 'down';
    const pi = this.devs[p.d].ifaces[p.i];
    if (pi.shutdown || pi.errdisabled) return 'down';
    if (this.devs[p.d].kind === 'switch' && pi.sw?.channel && !channelOk(pi.sw.channel, i.sw?.channel)) return 'down';
    return 'up';
  }
  up(dn, ifn) { return this.status(dn, ifn) === 'up'; }

  allowed(i, vid) { return !i.sw.allowed || i.sw.allowed.includes(vid); }
  opMode(dn, ifn) {
    const i = this.devs[dn].ifaces[ifn];
    if (!i.sw) return null;
    const m = i.sw.mode;
    if (m === 'access' || m === 'trunk') return m;
    const p = this.peer(dn, ifn);
    const pm = p && this.devs[p.d].ifaces[p.i].sw;
    if (!pm || pm.nonegotiate) return 'access';
    if (m === 'dynamic desirable') return ['trunk', 'dynamic desirable', 'dynamic auto'].includes(pm.mode) ? 'trunk' : 'access';
    return ['trunk', 'dynamic desirable'].includes(pm.mode) ? 'trunk' : 'access';
  }

  // L3 address of an endpoint interface
  l3(dn, ifn) { const i = this.devs[dn].ifaces[ifn]; return i && i.ip != null ? { ip: i.ip, mask: i.mask } : null; }

  // ---------- compute everything (cached per version) ----------
  get c() { if (!this._cache || this._cache.v !== this.version) this._cache = this.compute(); return this._cache; }

  compute() {
    this._computing = true;
    try { return this.computeAll(); } finally { this._computing = false; this._building = null; }
  }
  computeAll() {
    const tunnels = [];
    for (const d of Object.values(this.devs)) for (const [n, i] of Object.entries(d.ifaces)) if (n.startsWith('Tunnel')) tunnels.push([d, n, i]);
    const pass = () => {
      const c = { v: this.version, seg: {}, segs: [], ospf: {}, rt: {}, igp: {}, bgp: {}, stp: {}, fhrp: null };
      this._building = c;
      this.computeSegments(c);
      this.computeFhrp(c);
      this.computeOspf(c);
      for (const d of Object.values(this.devs)) if (isL3(d)) c.igp[d.name] = this.computeRoutes(d, c, null);
      this.computeBgp(c);
      for (const d of Object.values(this.devs)) if (isL3(d)) c.rt[d.name] = c.bgp[d.name]?.rib?.length ? this.computeRoutes(d, c, c.bgp[d.name].rib) : c.igp[d.name];
      this._building = null;
      return c;
    };
    if (!tunnels.length) return pass();
    // GRE: a tunnel's line protocol is up when its source is up and the underlay has a route to the destination
    // (worked out with every tunnel down first, so a tunnel never carries its own transport)
    this.tunUp = {};
    let c = pass();
    for (let round = 0; round < 3; round++) {
      const next = {};
      for (const [d, n, i] of tunnels) next[key(d.name, n)] = this.tunnelOk(d, n, i, c);
      if (JSON.stringify(next) === JSON.stringify(this.tunUp)) break;
      this.tunUp = next; this._cache = null; c = pass();
    }
    return c;
  }
  tunnelOk(d, n, i, c) {
    if (i.shutdown || !i.tunnel || i.tunnel.dst == null || i.tunnel.src == null) return false;
    const src = this.tunnelSrcIp(d, i);
    if (src == null) return false;
    const rt = (c.rt[d.name] || []).filter(r => !r.hops.some(h => h.ifn?.startsWith('Tunnel')));
    let best = null;
    for (const r of rt) if (netOf(i.tunnel.dst, lenToMask(r.len)) === r.net && (!best || r.len > best.len)) best = r;
    return !!best && best.hops[0].ifn !== 'Null0';
  }
  tunnelSrcIp(d, i) {
    const t = i.tunnel; if (!t) return null;
    if (typeof t.src === 'number') return Object.entries(d.ifaces).some(([n, x]) => x.ip === t.src && (this.status(d.name, n) === 'up')) ? t.src : null;
    const si = d.ifaces[t.src];
    return si && si.ip != null && this.status(d.name, t.src) === 'up' ? si.ip : null;
  }
  // the tunnel interface at the far end (its source is our destination and its destination is our source)
  tunnelPeer(dn, ifn) {
    const d = this.devs[dn], i = d.ifaces[ifn];
    const src = this.tunnelSrcIp(d, i);
    if (src == null) return null;
    for (const o of Object.values(this.devs)) for (const [n, x] of Object.entries(o.ifaces)) {
      if (!n.startsWith('Tunnel') || (o === d && n === ifn) || !x.tunnel) continue;
      if (x.tunnel.dst === src && this.tunnelSrcIp(o, x) === i.tunnel.dst) return { d: o.name, i: n };
    }
    return null;
  }

  computeSegments(c) {
    const endpoints = [];
    for (const d of Object.values(this.devs)) for (const ifn of Object.keys(d.ifaces)) {
      const i = d.ifaces[ifn];
      if ((d.kind === 'router' || (d.kind === 'switch' && !i.sw && !/^(Vlan|Loopback|Port-channel|Null)/.test(ifn))) && !/^(Loopback|Null)/.test(ifType(ifn)[0]) && this.up(d.name, ifn)) {
        const hasSubs = Object.keys(d.ifaces).some(x => x.startsWith(ifn + '.'));
        if (!isSub(ifn) && hasSubs && i.ip == null) continue;
        endpoints.push([d.name, ifn]);
      } else if ((d.kind === 'pc' || d.kind === 'server') && this.up(d.name, ifn)) endpoints.push([d.name, ifn]);
      else if (d.kind === 'switch' && ifn.startsWith('Vlan') && this.up(d.name, ifn)) endpoints.push([d.name, ifn]);
    }
    let segId = 0;
    for (const [dn, ifn] of endpoints) {
      if (c.seg[key(dn, ifn)] !== undefined) continue;
      const members = new Set(), seenSw = new Set();
      const queue = [];
      const emit = (fd, fi, tag) => { const p = fi.startsWith('Tunnel') ? this.tunnelPeer(fd, fi) : this.peer(fd, fi); if (p) queue.push([p.d, p.i, tag]); };
      const flood = (sd, vid, exceptIf) => {
        const sk = sd + '#' + vid;
        if (seenSw.has(sk)) return; seenSw.add(sk);
        const s = this.devs[sd];
        if (!s.vlans[vid]) return;
        if (s.ifaces['Vlan' + vid] && this.up(sd, 'Vlan' + vid)) members.add(key(sd, 'Vlan' + vid));
        for (const p of Object.keys(s.ifaces)) {
          const pi = s.ifaces[p];
          if (!pi.sw || p === exceptIf || pi.psBlocked || p.startsWith('Port-channel') || !this.up(sd, p) || (pi.sw.channel && this.bundle(sd, p) !== 'P')) continue;
          const m = this.opMode(sd, p);
          if (m === 'access' && pi.sw.access === vid) emit(sd, p, null);
          else if (m === 'trunk' && this.allowed(pi, vid)) emit(sd, p, vid === pi.sw.native ? null : vid);
        }
      };
      const start = this.devs[dn];
      if (start.kind === 'switch' && ifn.startsWith('Vlan')) flood(dn, Number(ifn.slice(4)));
      else {
        members.add(key(dn, ifn));
        if (isSub(ifn)) { const si = start.ifaces[ifn]; emit(dn, parentOf(ifn), si.native ? null : si.dot1q); }
        else emit(dn, ifn, null);
      }
      while (queue.length) {
        const [pd, pi, tag] = queue.shift();
        const d = this.devs[pd], ii = d.ifaces[pi];
        if (!this.up(pd, pi)) continue;
        if (d.kind === 'router' || (d.kind === 'switch' && !ii.sw)) {
          if (tag == null) {
            const nat = Object.keys(d.ifaces).find(x => x.startsWith(pi + '.') && d.ifaces[x].native && this.up(pd, x));
            if (nat) members.add(key(pd, nat));
            else if (ii.ip != null || !Object.keys(d.ifaces).some(x => x.startsWith(pi + '.'))) members.add(key(pd, pi));
          } else {
            const sub = Object.keys(d.ifaces).find(x => x.startsWith(pi + '.') && d.ifaces[x].dot1q === tag && !d.ifaces[x].native && this.up(pd, x));
            if (sub) members.add(key(pd, sub));
          }
        } else if (d.kind === 'pc' || d.kind === 'server') {
          if (tag == null) members.add(key(pd, pi));
        } else if (d.kind === 'switch' && ii.sw) {
          if (ii.psBlocked) continue;
          const m = this.opMode(pd, pi);
          let vid = null;
          if (m === 'access') vid = tag == null ? ii.sw.access : null;
          else vid = tag == null ? ii.sw.native : (this.allowed(ii, tag) ? tag : null);
          if (vid != null) flood(pd, vid, pi);
        }
      }
      for (const m of members) c.seg[m] = segId;
      c.segs[segId] = [...members];
      segId++;
    }
  }
  segOf(dn, ifn) { return this.c.seg[key(dn, ifn)]; }
  segMembers(dn, ifn) { const s = this.segOf(dn, ifn); return s === undefined ? [] : this.c.segs[s].map(unkey); }

  // ---------- OSPF ----------
  ospfCost(d, ifn) {
    const i = d.ifaces[ifn];
    if (i.ospf.cost != null) return i.ospf.cost;
    const bw = this.bw(d, ifn);
    const ref = (d.ospf?.refBw || 100) * 1000;
    return Math.max(1, Math.floor(ref / bw));
  }
  bw(d, ifn) { const i = d.ifaces[ifn]; if (i.bw) return i.bw; const p = isSub(ifn) ? d.ifaces[parentOf(ifn)] : null; return p?.bw || ifType(ifn)[3]; }
  ospfNetType(d, ifn) {
    const i = d.ifaces[ifn];
    if (i.ospf.net) return i.ospf.net;
    const t = ifType(ifn)[0];
    return t === 'Serial' || t === 'Tunnel' ? 'point-to-point' : t === 'Loopback' ? 'loopback' : 'broadcast';
  }
  hello(d, ifn) { const i = d.ifaces[ifn]; return i.ospf.hello ?? 10; }
  dead(d, ifn) { const i = d.ifaces[ifn]; return i.ospf.dead ?? (i.ospf.hello ? i.ospf.hello * 4 : 40); }

  ridCandidate(d) {
    if (d.ospf.rid) return d.ospf.rid;
    let best = null;
    for (const [n, i] of Object.entries(d.ifaces)) if (n.startsWith('Loopback') && i.ip != null && this.up(d.name, n)) best = Math.max(best ?? 0, i.ip);
    if (best != null) return best >>> 0;
    for (const [n, i] of Object.entries(d.ifaces)) if (i.ip != null && this.up(d.name, n)) best = Math.max(best ?? 0, i.ip);
    return best;
  }
  rid(d) {
    if (!d.ospf) return null;
    if (d.ospf.activeRid == null) d.ospf.activeRid = this.ridCandidate(d);
    return d.ospf.activeRid;
  }
  ospfArea(d, ifn) {
    if (!d.ospf) return null;
    const i = d.ifaces[ifn];
    if (i.ip == null || !this.up(d.name, ifn)) return null;
    if (i.ospf.pid === d.ospf.pid && i.ospf.area != null) return i.ospf.area;
    for (const n of d.ospf.networks) if (wildMatch(i.ip, n.addr, n.wild)) return n.area;
    return null;
  }
  isPassive(d, ifn) { return d.ospf.passiveDefault ? !d.ospf.nonPassive.has(ifn) : d.ospf.passive.has(ifn); }

  computeOspf(c) {
    const routers = Object.values(this.devs).filter(d => isL3(d) && d.ospf);
    const O = c.ospf;
    for (const d of routers) {
      const rid = this.rid(d);
      const ifs = {};
      if (rid != null) for (const ifn of Object.keys(d.ifaces)) {
        const area = this.ospfArea(d, ifn);
        if (area == null) continue;
        ifs[ifn] = { area, cost: this.ospfCost(d, ifn), type: this.ospfNetType(d, ifn), passive: this.isPassive(d, ifn), pri: d.ifaces[ifn].ospf.priority, state: null, dr: null, bdr: null, nbrs: [] };
      }
      O[d.name] = { rid, ifs, nbrs: [] };
    }
    // adjacency checks per segment
    const pairsBySeg = {};
    for (const d of routers) {
      const od = O[d.name];
      for (const [ifn, oi] of Object.entries(od.ifs)) {
        if (oi.passive || oi.type === 'loopback') continue;
        const s = c.seg[key(d.name, ifn)];
        if (s === undefined) continue;
        (pairsBySeg[s] ||= []).push({ d, ifn, oi });
      }
    }
    for (const [s, list] of Object.entries(pairsBySeg)) {
      // group by subnet for DR election
      const groups = {};
      for (const x of list) {
        const i = x.d.ifaces[x.ifn];
        const gk = s + ':' + n2ip(netOf(i.ip, i.mask)) + '/' + maskLen(i.mask);
        (groups[gk] ||= []).push(x);
      }
      for (const [gk, g] of Object.entries(groups)) {
        // adjacency matrix
        const adj = (a, b) => {
          const ia = a.d.ifaces[a.ifn], ib = b.d.ifaces[b.ifn];
          if (ia.mask !== ib.mask) return false;
          if (a.oi.area !== b.oi.area) return false;
          if (this.hello(a.d, a.ifn) !== this.hello(b.d, b.ifn) || this.dead(a.d, a.ifn) !== this.dead(b.d, b.ifn)) return false;
          if (a.oi.type !== b.oi.type) return false;
          if (O[a.d.name].rid === O[b.d.name].rid) return false;
          const hello = (from, to) => ({ src: from.d.ifaces[from.ifn].ip, dst: ip2n('224.0.0.5'), proto: 'ospf' });
          if (ia.aclIn && !this.aclPermit(a.d, ia.aclIn, hello(b, a), 0)) return false;
          if (ib.aclIn && !this.aclPermit(b.d, ib.aclIn, hello(a, b), 0)) return false;
          return true;
        };
        const bcast = g[0].oi.type === 'broadcast';
        let dr = null, bdr = null;
        if (bcast) {
          // only routers that see at least one valid neighbor, or are alone, take part
          const part = g;
          const st = this.drState[gk] || {};
          const ids = new Set(part.map(x => key(x.d.name, x.ifn)));
          const now = Date.now();
          const allCleared = part.length > 1 && part.every(x => this.clears[x.d.name] && now - this.clears[x.d.name] < 60000);
          if (allCleared && !st.fresh) { st.dr = null; st.bdr = null; st.fresh = true; }
          if (!allCleared) st.fresh = false;
          const elig = part.filter(x => x.oi.pri > 0);
          const best = arr => arr.slice().sort((p, q) => (q.oi.pri - p.oi.pri) || (O[q.d.name].rid - O[p.d.name].rid))[0];
          dr = st.dr && ids.has(st.dr) ? st.dr : null;
          bdr = st.bdr && ids.has(st.bdr) && st.bdr !== dr ? st.bdr : null;
          if (!dr) {
            if (bdr) { dr = bdr; bdr = null; }
            else { const b = best(elig); dr = b ? key(b.d.name, b.ifn) : null; }
          }
          if (!bdr) { const b = best(elig.filter(x => key(x.d.name, x.ifn) !== dr)); bdr = b ? key(b.d.name, b.ifn) : null; }
          this.drState[gk] = { dr, bdr, fresh: st.fresh };
        }
        for (const x of g) {
          const k = key(x.d.name, x.ifn);
          x.oi.state = bcast ? (k === dr ? 'DR' : k === bdr ? 'BDR' : 'DROTHER') : 'P2P';
          x.oi.dr = dr; x.oi.bdr = bdr;
        }
        for (const a of g) for (const b of g) {
          if (a === b || !adj(a, b)) continue;
          const ka = key(a.d.name, a.ifn), kb = key(b.d.name, b.ifn);
          let state = 'FULL';
          if (bcast && ![dr, bdr].includes(ka) && ![dr, bdr].includes(kb)) state = '2WAY';
          const nb = { rid: O[b.d.name].rid, pri: b.oi.pri, state, role: bcast ? b.oi.state : '-', addr: b.d.ifaces[b.ifn].ip, ifn: a.ifn, dev: b.d.name, peerIf: b.ifn };
          O[a.d.name].nbrs.push(nb); a.oi.nbrs.push(nb);
        }
      }
    }
  }

  ospfRoutes(root, c, connected) {
    const O = c.ospf;
    if (!O[root.name] || O[root.name].rid == null) return [];
    // graph: nodes = router names; edges with first-hop tracking
    const dist = { [root.name]: 0 }, first = { [root.name]: [] }, done = new Set();
    const edges = name => {
      const out = [];
      const od = O[name];
      for (const nb of od.nbrs) {
        if (nb.state !== 'FULL' && nb.state !== '2WAY') continue;
        const oi = od.ifs[nb.ifn];
        // DROTHER-DROTHER (2WAY) still reachable through the transit network
        out.push({ to: nb.dev, cost: oi.cost, ifn: nb.ifn, nh: nb.addr });
      }
      return out;
    };
    while (true) {
      let u = null;
      for (const n of Object.keys(dist)) if (!done.has(n) && (u === null || dist[n] < dist[u])) u = n;
      if (u === null) break;
      done.add(u);
      for (const e of edges(u)) {
        const nd = dist[u] + e.cost;
        const fh = u === root.name ? [{ ifn: e.ifn, nh: e.nh }] : first[u];
        if (dist[e.to] === undefined || nd < dist[e.to]) { dist[e.to] = nd; first[e.to] = fh.slice(); }
        else if (nd === dist[e.to] && !done.has(e.to)) for (const f of fh) if (!first[e.to].some(x => x.nh === f.nh)) first[e.to].push(f);
      }
    }
    const rootAreas = new Set(Object.values(O[root.name].ifs).map(x => x.area));
    const best = {};
    for (const [rn, dd] of Object.entries(dist)) {
      if (rn === root.name) continue;
      const d = this.devs[rn];
      for (const [ifn, oi] of Object.entries(O[rn].ifs)) {
        const i = d.ifaces[ifn];
        const isLoop = oi.type === 'loopback';
        const len = isLoop ? 32 : maskLen(i.mask);
        const net = netOf(i.ip, lenToMask(len));
        const pk = net + '/' + len;
        const metric = dd + oi.cost;
        const cur = best[pk];
        if (!cur || metric < cur.metric) best[pk] = { net, len, metric, hops: first[rn].slice(0, 4), ia: !rootAreas.has(oi.area) };
        else if (metric === cur.metric) for (const f of first[rn]) if (!cur.hops.some(x => x.nh === f.nh) && cur.hops.length < 4) cur.hops.push(f);
      }
    }
    const out = Object.values(best).map(b => ({ code: b.ia ? 'O IA' : 'O', net: b.net, len: b.len, ad: root.ospf.distance || 110, metric: b.metric, hops: b.hops }));
    // default-information originate
    let asbr = null;
    for (const [rn, dd] of Object.entries(dist)) {
      if (rn === root.name) continue;
      const d = this.devs[rn];
      if (!d.ospf.defaultOrig) continue;
      const hasDef = d.ospf.always || d.routes.some(r => r.net === 0 && r.len === 0 && this.staticUsable(d, r, c));
      if (hasDef && (!asbr || dd < asbr.dd)) asbr = { rn, dd };
    }
    if (asbr) out.push({ code: 'O*E2', net: 0, len: 0, ad: 110, metric: 1, hops: first[asbr.rn].slice(0, 4), cand: true });
    return out;
  }

  staticUsable(d, r, c) {
    if (r.exitIf) return this.up(d.name, r.exitIf);
    // next hop must be on a connected subnet (simple recursion)
    return Object.entries(d.ifaces).some(([n, i]) => i.ip != null && this.up(d.name, n) && sameNet(i.ip, r.nh, i.mask));
  }

  computeRoutes(d, c, extra) {
    const all = [];
    for (const [n, i] of Object.entries(d.ifaces)) {
      if (i.ip == null || !this.up(d.name, n)) continue;
      const len = maskLen(i.mask);
      all.push({ code: 'C', net: netOf(i.ip, i.mask), len, ad: 0, metric: 0, hops: [{ ifn: n, nh: null }] });
      if (len < 32) all.push({ code: 'L', net: i.ip, len: 32, ad: 0, metric: 0, hops: [{ ifn: n, nh: null }] });
    }
    const ospf = this.ospfRoutes(d, c);
    // statics: next hop resolved via connected or OSPF
    const resolve = nh => {
      const cands = [...all, ...ospf].filter(r => r.code !== 'L' && netOf(nh, lenToMask(r.len)) === r.net).sort((a, b) => b.len - a.len);
      return cands[0] || null;
    };
    const statics = [];
    for (const r of d.routes) {
      if (r.exitIf === 'Null0') statics.push({ code: r.len === 0 ? 'S*' : 'S', net: r.net, len: r.len, ad: r.ad, metric: 0, hops: [{ ifn: 'Null0', nh: null }], exitOnly: true });
      else if (r.exitIf) { if (this.up(d.name, r.exitIf)) statics.push({ code: r.len === 0 ? 'S*' : 'S', net: r.net, len: r.len, ad: r.ad, metric: 0, hops: [{ ifn: r.exitIf, nh: r.nh }], exitOnly: !r.nh }); }
      else { const via = resolve(r.nh); if (via) statics.push({ code: r.len === 0 ? 'S*' : 'S', net: r.net, len: r.len, ad: r.ad, metric: 0, hops: [{ ifn: via.hops[0].ifn, nh: r.nh }] }); }
    }
    const byPrefix = {};
    const bgp = [];
    for (const r of extra || []) { const via = resolve(r.nh); if (via && via.code !== 'L') bgp.push({ ...r, hops: [{ ifn: via.hops[0].ifn, nh: via.code === 'C' ? r.nh : via.hops[0].nh ?? r.nh }] }); }
    for (const r of [...all, ...statics, ...ospf, ...bgp]) {
      const pk = r.net + '/' + r.len;
      const cur = byPrefix[pk];
      if (!cur || r.ad < cur[0].ad) byPrefix[pk] = [r];
      else if (r.ad === cur[0].ad && r.code === cur[0].code && r.code.startsWith('S')) cur.push(r);
      else if (r.ad === cur[0].ad && (cur[0].code === 'C' && r.code === 'L')) cur.push(r);
    }
    const table = [];
    for (const list of Object.values(byPrefix)) for (const r of list) table.push(r);
    // merge equal statics into one entry with several hops
    table.sort((a, b) => (a.net - b.net) || (a.len - b.len));
    return table;
  }

  routes(dn) { return this.c.rt[dn] || []; }
  lookup(dn, dst) {
    let best = null;
    for (const r of this.routes(dn)) {
      if (netOf(dst, lenToMask(r.len)) !== r.net) continue;
      if (!best || r.len > best.len) best = r;
    }
    return best;
  }

  // ---------- ACL ----------
  aclPermit(d, name, pkt, count = 1) {
    const acl = d.acls[name];
    if (!acl) return true; // non-existent ACL permits everything
    for (const e of acl.entries) {
      if (e.remark) continue;
      if (aclMatch(acl.type, e, pkt)) { e.hits = (e.hits || 0) + count; return e.action === 'permit'; }
    }
    return false;
  }

  // ---------- NAT ----------
  natOut(d, pkt, egressIf) {
    const N = d.nat;
    // existing flow
    const flow = N.trans.find(t => t.il === pkt.src && t.ilPort === pkt.sport && t.proto === pkt.proto && t.ol === pkt.dst);
    if (flow) { pkt.src = flow.ig; pkt.sport = flow.igPort; N.hits++; return true; }
    for (const r of N.rules) {
      if (r.type === 'static' && !r.proto && r.local === pkt.src) {
        this.addFlow(N, pkt, r.global, pkt.sport); pkt.src = r.global; N.hits++; return true;
      }
      if (r.type === 'static' && r.proto && r.proto === pkt.proto && r.local === pkt.src && r.lport === pkt.sport) {
        this.addFlow(N, pkt, r.global, r.gport); pkt.src = r.global; pkt.sport = r.gport; N.hits++; return true;
      }
    }
    for (const r of N.rules) {
      if (r.type !== 'dynamic') continue;
      const acl = d.acls[r.acl];
      if (!acl || !aclMatchList(acl, pkt)) continue;
      let gip, gport = pkt.sport;
      if (r.iface) { gip = d.ifaces[r.iface]?.ip; if (gip == null) return false; gport = this.natId++; }
      else {
        const pool = N.pools[r.pool];
        if (!pool) { N.misses++; return false; }
        if (r.overload) { gip = pool.start; gport = this.natId++; }
        else {
          const existing = N.trans.find(t => t.kind === 'dyn' && t.il === pkt.src && t.ilPort == null);
          if (existing) gip = existing.ig;
          else {
            const used = new Set(N.trans.filter(t => t.kind === 'dyn' && t.ilPort == null).map(t => t.ig));
            gip = null;
            for (let a = pool.start; a <= pool.end; a++) if (!used.has(a)) { gip = a; break; }
            if (gip == null) { N.misses++; return false; }
            N.trans.push({ kind: 'dyn', proto: null, ig: gip, il: pkt.src, igPort: null, ilPort: null, ol: null, olPort: null });
          }
        }
      }
      this.addFlow(N, pkt, gip, gport, r.overload || !!r.iface);
      pkt.src = gip; pkt.sport = gport; N.hits++; return true;
    }
    N.misses++;
    return true; // untranslated
  }
  addFlow(N, pkt, gip, gport, pat) {
    N.trans.push({ kind: pat ? 'pat' : 'flow', proto: pkt.proto, ig: gip, il: pkt.src, igPort: gport, ilPort: pkt.sport, ol: pkt.dst, olPort: pkt.dport });
  }
  natIn(d, pkt) {
    const N = d.nat;
    const flow = N.trans.find(t => t.proto === pkt.proto && t.ig === pkt.dst && t.igPort === pkt.dport && t.ol === pkt.src);
    if (flow) { pkt.dst = flow.il; pkt.dport = flow.ilPort; N.hits++; return; }
    for (const r of N.rules) {
      if (r.type === 'static' && !r.proto && r.global === pkt.dst) {
        N.trans.push({ kind: 'flow', proto: pkt.proto, ig: r.global, il: r.local, igPort: pkt.dport, ilPort: pkt.dport, ol: pkt.src, olPort: pkt.sport });
        pkt.dst = r.local; N.hits++; return;
      }
      if (r.type === 'static' && r.proto === pkt.proto && r.global === pkt.dst && r.gport === pkt.dport) {
        N.trans.push({ kind: 'flow', proto: pkt.proto, ig: r.global, il: r.local, igPort: r.gport, ilPort: r.lport, ol: pkt.src, olPort: pkt.sport });
        pkt.dst = r.local; pkt.dport = r.lport; N.hits++; return;
      }
    }
  }

  // ---------- host helpers ----------
  hostIf(d) { return d.kind === 'switch' ? Object.keys(d.ifaces).find(n => (n.startsWith('Vlan') || (!d.ifaces[n].sw && !n.startsWith('Loopback'))) && d.ifaces[n].ip != null && this.up(d.name, n)) : Object.keys(d.ifaces)[0]; }
  ownsIp(d, ip) {
    const own = Object.entries(d.ifaces).find(([n, i]) => i.ip === ip && (this.up(d.name, n) || ifType(n)[0] === 'Loopback' && !i.shutdown));
    if (own) return own;
    // the active HSRP router / VRRP master / GLBP AVG answers for the virtual IP
    for (const [n, i] of Object.entries(d.ifaces)) for (const g of i.fhrp || []) if (g.ip === ip && this.fhrpRole(d.name, n, g)?.owner) return [n, i];
    return undefined;
  }

  // ARP: find endpoint on egress segment that owns nh
  arp(dn, ifn, nh) {
    const members = this.segMembers(dn, ifn);
    for (const m of members) {
      if (m.d === dn && m.i === ifn) continue;
      const i = this.devs[m.d].ifaces[m.i];
      if (i.ip === nh) return m;
    }
    // a NAT router answers ARP for its inside-global addresses on the outside interface
    for (const m of members) {
      if (m.d === dn) continue;
      const md = this.devs[m.d];
      if (md.ifaces[m.i].nat !== 'outside') continue;
      if (md.nat.rules.some(r => r.type === 'static' && r.global === nh) || md.nat.trans.some(t => t.ig === nh)) return m;
    }
    // a first-hop redundancy virtual IP: the active router answers ARP (GLBP: the AVG hands out a forwarder's MAC)
    const fw = [];
    for (const m of members) {
      if (m.d === dn) continue;
      for (const g of this.devs[m.d].ifaces[m.i].fhrp || []) {
        if (g.ip !== nh) continue;
        const r = this.fhrpRole(m.d, m.i, g);
        if (r?.owner && g.proto !== 'glbp') return m;
        if (r?.avf) fw.push(m);
      }
    }
    if (fw.length) { let h = 0; for (const ch of dn) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return fw.sort((a, b) => a.d.localeCompare(b.d))[h % fw.length]; }
    return null;
  }
  // proxy ARP for exit-interface-only statics
  proxyArp(dn, ifn, dst) {
    for (const m of this.segMembers(dn, ifn)) {
      if (m.d === dn) continue;
      const pd = this.devs[m.d];
      if (isL3(pd) && (this.lookup(m.d, dst) || this.ownsIp(pd, dst))) return m;
      if (pd.ifaces[m.i].ip === dst) return m;
    }
    return null;
  }

  // ---------- packet walk ----------
  // pkt: {src, dst, proto, sport, dport, est, icmp}
  // returns {ok, code, reason, hops:[{dev, in, out}], at, final}
  forward(srcName, pkt, count = 1) {
    pkt = { ...pkt };
    let cur = srcName, inIf = null;
    const hops = [];
    for (let ttl = 0; ttl < 32; ttl++) {
      const d = this.devs[cur];
      const hop = { dev: cur, in: inIf, ip: inIf ? d.ifaces[inIf]?.ip : null };
      hops.push(hop);
      if (!isL3(d)) {
        const hi = inIf || this.hostIf(d);
        const me = hi && d.ifaces[hi];
        if (!me || me.ip == null) return { ok: false, code: '.', reason: `${d.hostname} has no IP address`, hops };
        if (inIf) {
          if (pkt.dst === me.ip) return { ok: true, hops, final: pkt, dev: cur };
          return { ok: false, code: '.', reason: `${d.hostname} is not the destination`, hops };
        }
        if (!this.up(cur, hi)) return { ok: false, code: '.', reason: `${d.hostname} interface is down`, hops };
        if (pkt.dst === me.ip) return { ok: true, hops, final: pkt, dev: cur };
        const gw = d.kind === 'switch' ? d.defaultGateway : d.gw;
        const nh = sameNet(pkt.dst, me.ip, me.mask) ? pkt.dst : gw;
        if (nh == null) return { ok: false, code: '.', reason: `${d.hostname} has no default gateway`, hops };
        if (nh !== pkt.dst && !sameNet(nh, me.ip, me.mask)) return { ok: false, code: '.', reason: `${d.hostname}'s default gateway is not in its subnet`, hops };
        const nx = this.arp(cur, hi, nh);
        if (!nx) return { ok: false, code: '.', reason: nh === pkt.dst ? `nothing at ${n2ip(nh)} answers ARP on ${d.hostname}'s segment` : `default gateway ${n2ip(nh)} not reachable from ${d.hostname} (ARP failed)`, hops };
        hop.out = hi;
        cur = nx.d; inIf = nx.i; continue;
      }
      // router
      if (inIf) {
        const ii = d.ifaces[inIf];
        if (ii.aclIn && !this.aclPermit(d, ii.aclIn, pkt, count)) return { ok: false, code: 'U', reason: `denied by ACL ${ii.aclIn} inbound on ${d.hostname} ${inIf}`, hops, acl: true };
        if (ii.nat === 'outside') { const before = pkt.dst; this.natIn(d, pkt); if (pkt.dst !== before) hop.nat = { dir: 'in', from: before, to: pkt.dst }; }
      }
      if (this.ownsIp(d, pkt.dst)) return { ok: true, hops, final: pkt, dev: cur };
      const r = this.lookup(cur, pkt.dst);
      if (!r) return { ok: false, code: inIf ? 'U' : '.', reason: `${d.hostname} has no route to ${n2ip(pkt.dst)}`, hops };
      const h = r.hops[0];
      const outIf = h.ifn;
      if (outIf === 'Null0') return { ok: false, code: 'U', reason: `${d.hostname} discards traffic for ${n2ip(r.net)}/${r.len} (route to Null0)`, hops };
      if (inIf && d.ifaces[inIf].nat === 'inside' && d.ifaces[outIf].nat === 'outside') {
        const before = pkt.src;
        if (!this.natOut(d, pkt, outIf)) return { ok: false, code: '.', reason: `NAT on ${d.hostname} could not translate (pool exhausted or missing)`, hops };
        if (pkt.src !== before) hop.nat = { dir: 'out', from: before, to: pkt.src };
      }
      const oi = d.ifaces[outIf];
      if (oi.aclOut && !this.aclPermit(d, oi.aclOut, pkt, count)) return { ok: false, code: 'U', reason: `denied by ACL ${oi.aclOut} outbound on ${d.hostname} ${outIf}`, hops, acl: true };
      hop.out = outIf; hop.route = r; hop.pkt = { src: pkt.src, dst: pkt.dst };
      const nh = h.nh ?? (r.code === 'C' ? pkt.dst : null);
      let nx = nh != null ? this.arp(cur, outIf, nh) : null;
      if (!nx && (r.exitOnly || h.nh == null)) nx = this.proxyArp(cur, outIf, pkt.dst);
      if (!nx) return { ok: false, code: '.', reason: `${d.hostname}: next hop ${nh != null ? n2ip(nh) : n2ip(pkt.dst)} did not answer ARP on ${outIf}`, hops };
      cur = nx.d; inIf = nx.i;
    }
    return { ok: false, code: '.', reason: 'TTL expired (routing loop?)', hops };
  }

  srcIpFor(dn, dst, srcIf) {
    const d = this.devs[dn];
    if (srcIf) return d.ifaces[srcIf]?.ip;
    if (!isL3(d)) { const h = this.hostIf(d); return h ? d.ifaces[h].ip : null; }
    if (this.ownsIp(d, dst)) return dst;
    const r = this.lookup(dn, dst);
    return r ? d.ifaces[r.hops[0].ifn].ip : null;
  }

  // full round-trip test. kind: 'icmp' or service name / {proto, port}
  test(srcName, dst, kind = 'icmp', opts = {}) {
    const src = this.srcIpFor(srcName, dst, opts.srcIf);
    if (src == null) return { ok: false, code: '.', reason: 'no source address / no route' };
    let proto = 'icmp', dport = 0;
    if (kind !== 'icmp') { const s = SERVICES[kind] || kind; proto = s[0]; dport = s[1]; }
    const sport = proto === 'icmp' ? this.icmpId++ : 1025 + Math.floor(Math.random() * 3000);
    const pkt = { src, dst, proto, sport, dport: proto === 'icmp' ? sport : dport, icmp: 'echo', est: false };
    const count = opts.count || 1;
    const go = this.forward(srcName, pkt, count);
    if (!go.ok) return { ...go, dir: 'request' };
    const dd = this.devs[go.dev];
    // service check at destination
    if (proto !== 'icmp') {
      const svc = Object.entries(SERVICES).find(([, v]) => v[0] === proto && v[1] === dport)?.[0];
      if (dd.kind === 'router' || dd.kind === 'switch') {
        const v = dd.lines.vty;
        if (svc === 'telnet' || svc === 'ssh') {
          if (v.accessClass && !this.aclPermit(dd, v.accessClass, { src: go.final.src, dst: go.final.dst, proto: 'tcp', sport: pkt.sport, dport }, count))
            return { ok: false, code: 'refused', reason: `vty access-class ${v.accessClass} on ${dd.hostname} refused the connection`, hops: go.hops };
          const tr = v.transport || ['all'];
          if (!tr.includes('all') && !tr.includes(svc)) return { ok: false, code: 'refused', reason: `${svc} not allowed by 'transport input' on ${dd.hostname}`, hops: go.hops };
          if (svc === 'ssh' && (!dd.rsa || dd.sshVer === 0)) return { ok: false, code: 'refused', reason: `SSH is not enabled on ${dd.hostname} (no RSA key)`, hops: go.hops };
          if (!v.login) return { ok: false, code: 'refused', reason: `${dd.hostname} vty lines have no login configured`, hops: go.hops };
          if (v.login === 'pw' && !v.password) return { ok: false, code: 'refused', reason: `${dd.hostname}: password required, but none set`, hops: go.hops };
          if (v.login === 'local' && !Object.keys(dd.users).length) return { ok: false, code: 'refused', reason: `${dd.hostname}: login local but no usernames configured`, hops: go.hops };
        } else return { ok: false, code: 'refused', reason: `${dd.hostname} does not run ${svc}`, hops: go.hops };
      } else if (!dd.services.includes(svc)) return { ok: false, code: 'refused', reason: `${dd.hostname} does not run ${svc}`, hops: go.hops };
    }
    const f = go.final;
    const back = this.forward(go.dev, { src: f.dst, dst: f.src, proto, sport: f.dport, dport: f.sport, icmp: 'echo-reply', est: true }, count);
    if (!back.ok) return { ...back, dir: 'reply' };
    if (back.final.dst !== src) return { ok: false, code: '.', reason: 'reply did not return to the sender (NAT?)', hops: go.hops, dir: 'reply' };
    return { ok: true, hops: go.hops, back: back.hops, dev: go.dev };
  }

  // ---------- DHCP ----------
  dhcp(dn) {
    const d = this.devs[dn], ifn = Object.keys(d.ifaces)[0], me = d.ifaces[ifn];
    if (!this.up(dn, ifn)) return { ok: false, reason: 'link down' };
    for (const m of this.segMembers(dn, ifn)) {
      const rd = this.devs[m.d];
      if (rd.kind !== 'router') continue;
      const ri = rd.ifaces[m.i];
      if (ri.ip == null) continue;
      let server = this.poolFor(rd, ri.ip);
      let srv = rd;
      if (!server && ri.helpers.length) {
        for (const h of ri.helpers) {
          const owner = Object.values(this.devs).find(x => this.ownsIp(x, h));
          if (!owner || owner.kind !== 'router') continue;
          const reach = this.forward(m.d, { src: ri.ip, dst: h, proto: 'udp', sport: 67, dport: 67 });
          if (!reach.ok) continue;
          const p = this.poolFor(owner, ri.ip);
          if (p) { server = p; srv = owner; break; }
        }
      }
      if (!server) continue;
      const lease = this.allocate(srv, server, me.mac);
      if (!lease) return { ok: false, reason: 'DHCP pool exhausted' };
      me.ip = lease; me.mask = server.mask; d.gw = server.gw ?? null; d.dns = server.dns ?? null;
      this.touch();
      return { ok: true, ip: lease, mask: server.mask, gw: server.gw, dns: server.dns, server: srv.hostname, serverDev: srv.name, relay: srv === rd ? null : m.d };
    }
    return { ok: false, reason: 'no DHCP server answered' };
  }
  poolFor(rd, giaddr) {
    return Object.values(rd.dhcp.pools).find(p => p.net != null && sameNet(giaddr, p.net, p.mask)) || null;
  }
  allocate(rd, pool, mac) {
    const b = rd.dhcp.bindings.find(x => x.mac === mac && sameNet(x.ip, pool.net, pool.mask));
    if (b) return b.ip;
    const excl = ip => rd.dhcp.excluded.some(([lo, hi]) => ip >= lo && ip <= (hi ?? lo));
    const used = new Set(rd.dhcp.bindings.map(x => x.ip));
    const start = (pool.net + 1) >>> 0, end = ((pool.net | (~pool.mask >>> 0)) - 1) >>> 0;
    for (let a = start; a <= end; a++) {
      if (excl(a) || used.has(a) || Object.values(this.devs).some(x => this.ownsIp(x, a))) continue;
      rd.dhcp.bindings.push({ ip: a, mac, pool: pool.name });
      return a;
    }
    return null;
  }

  // Port security: learn MACs, detect violations. Returns syslog-style messages per device.
  portSecurity() {
    let changed = false;
    // BPDU guard: a protected port that hears a BPDU from another switch is err-disabled
    for (const d of Object.values(this.devs)) {
      if (d.kind !== 'switch') continue;
      for (const [n, i] of Object.entries(d.ifaces)) {
        const sw = i.sw;
        if (!sw || i.shutdown || i.errdisabled) continue;
        const pf = sw.portfast || (d.pfDefault && sw.mode === 'access');
        if (!(sw.bpduguard || (d.bpduGuardDefault && pf))) continue;
        const p = this.peer(d.name, n), pd = p && this.devs[p.d], pi = pd?.ifaces[p.i];
        if (pd?.kind !== 'switch' || !pi?.sw || pi.shutdown || pi.errdisabled || pi.sw.bpdufilter) continue;
        i.errdisabled = true; changed = true;
        const sh = n.replace('FastEthernet', 'Fa').replace('GigabitEthernet', 'Gi');
        this.pendingMsgs ||= {};
        (this.pendingMsgs[d.name] ||= []).push(`%SPANTREE-2-BLOCK_BPDUGUARD: Received BPDU on port ${n} with BPDU Guard enabled. Disabling port.`, `%PM-4-ERR_DISABLE: bpduguard error detected on ${sh}, putting ${sh} in err-disable state`);
      }
    }
    for (const d of Object.values(this.devs)) {
      if (d.kind !== 'switch') continue;
      for (const [n, i] of Object.entries(d.ifaces)) {
        const ps = i.sw?.ps;
        if (!ps?.on || i.shutdown || i.errdisabled) { if (i.psBlocked) { i.psBlocked = false; changed = true; } continue; }
        const p = this.peer(d.name, n);
        if (!p) continue;
        const pi = this.devs[p.d].ifaces[p.i];
        if (pi.shutdown) continue;
        ps.dyn ||= [];
        const mac = pi.mac;
        if (ps.macs.includes(mac) || ps.dyn.includes(mac)) { if (i.psBlocked) { i.psBlocked = false; changed = true; } continue; }
        if (ps.macs.length + ps.dyn.length < ps.max) { (ps.sticky ? ps.macs : ps.dyn).push(mac); changed = true; continue; }
        if (i.psBlocked) continue;
        ps.violations = (ps.violations || 0) + 1;
        const sh = n.replace('FastEthernet', 'Fa').replace('GigabitEthernet', 'Gi');
        this.pendingMsgs ||= {};
        if (ps.violation === 'shutdown') {
          i.errdisabled = true;
          (this.pendingMsgs[d.name] ||= []).push(`%PM-4-ERR_DISABLE: psecure-violation error detected on ${sh}, putting ${sh} in err-disable state`, `%PORT_SECURITY-2-PSECURE_VIOLATION: Security violation occurred, caused by MAC address ${mac} on port ${n}.`);
        } else {
          i.psBlocked = true;
          if (ps.violation === 'restrict') (this.pendingMsgs[d.name] ||= []).push(`%PORT_SECURITY-2-PSECURE_VIOLATION: Security violation occurred, caused by MAC address ${mac} on port ${n}.`);
        }
        changed = true;
      }
    }
    if (changed) this.touch();
  }

  // ---------- EtherChannel bundling ----------
  // member state: P bundled, H hot-standby (LACP max-bundle), D down, null if not a member
  bundle(dn, ifn) {
    const d = this.devs[dn], ch = d.ifaces[ifn]?.sw?.channel;
    if (!ch) return null;
    if (this.status(dn, ifn) !== 'up') return 'D';
    if (!['active', 'passive'].includes(ch.mode)) return 'P';
    const p = this.peer(dn, ifn), pd = p && this.devs[p.d];
    const pg = pd?.ifaces[p.i]?.sw?.channel?.group;
    const mbOf = (dev, g) => dev?.ifaces['Port-channel' + g]?.maxBundle || 0;
    const mb = Math.min(...[mbOf(d, ch.group), mbOf(pd, pg)].map(x => x || 99));
    if (mb >= 99) return 'P';
    const sysId = x => [x.lacpSysPri, x.ifaces.Vlan1?.mac || ''];
    const [a, b] = [sysId(d), pd ? sysId(pd) : [65536, '']];
    const localDecides = a[0] < b[0] || (a[0] === b[0] && a[1] <= b[1]);
    const dec = localDecides ? d : pd, g = localDecides ? ch.group : pg;
    const idx = n => Object.keys(dec.ifaces).indexOf(n);
    const up = Object.keys(dec.ifaces).filter(n => dec.ifaces[n].sw?.channel?.group === g && this.status(dec.name, n) === 'up')
      .sort((x, y) => (dec.ifaces[x].sw.lacpPrio - dec.ifaces[y].sw.lacpPrio) || idx(x) - idx(y)).slice(0, mb);
    const mine = localDecides ? ifn : p.i;
    return up.includes(mine) ? 'P' : 'H';
  }

  // ---------- first-hop redundancy (HSRP / VRRP / GLBP) ----------
  trackUp(d, n) {
    const t = d.tracks[n];
    if (!t) return true; // an object that is not configured yet never lowers a priority
    if (t.type === 'interface') return d.ifaces[t.ifn] ? this.status(d.name, t.ifn) === 'up' : false;
    return true;
  }
  computeFhrp(c) {
    const groups = {};
    for (const d of Object.values(this.devs)) for (const [n, i] of Object.entries(d.ifaces)) {
      if (!i.fhrp?.length || i.ip == null || this.status(d.name, n) !== 'up') continue;
      const seg = c.seg[key(d.name, n)];
      if (seg === undefined) continue;
      for (const g of i.fhrp) (groups[`${seg}|${g.proto}|${g.g}`] ||= []).push({ d, n, i, g, k: key(d.name, n) });
    }
    const out = {};
    for (const [gk, all] of Object.entries(groups)) {
      const classes = {};
      for (const m of all) (classes[m.g.auth || ''] ||= []).push(m);
      for (const [auth, list] of Object.entries(classes)) {
        const vip = list.find(m => m.g.ip != null)?.g.ip ?? null;
        const dec = m => (m.g.tracks || []).reduce((s, t) => s + (this.trackUp(m.d, t.obj) ? 0 : (t.dec ?? 10)), 0);
        const eff = m => m.g.proto === 'vrrp' && vip != null && m.i.ip === vip ? 255 : Math.max(1, (m.g.pri ?? 100) - dec(m));
        const better = (a, b) => (eff(a) - eff(b)) || (a.i.ip - b.i.ip);
        const sorted = list.slice().sort((a, b) => better(b, a));
        const sk = gk + '|' + auth;
        const prev = this.fhrpState[sk];
        let active = list.find(m => m.k === prev) || null;
        const best = sorted[0];
        const preempt = m => m.g.proto === 'vrrp' ? m.g.preempt !== false : !!m.g.preempt;
        if (!active) active = best;
        else if (best !== active && preempt(best) && better(best, active) > 0) active = best;
        this.fhrpState[sk] = active.k;
        const standby = sorted.find(m => m !== active) || null;
        list.forEach(m => {
          const w = (m.g.weight ?? 100) - (m.g.wtracks || []).reduce((s, t) => s + (this.trackUp(m.d, t.obj) ? 0 : (t.dec ?? 10)), 0);
          out[`${m.k}|${m.g.proto}|${m.g.g}`] = {
            owner: m === active, standbyMe: m === standby, active: { dev: active.d.name, ip: active.i.ip }, standby: standby && { dev: standby.d.name, ip: standby.i.ip, pri: eff(standby) },
            vip, pri: eff(m), weight: w, avf: m.g.proto === 'glbp' && w >= (m.g.lower ?? 1),
            members: sorted.map(x => ({ dev: x.d.name, ip: x.i.ip, pri: eff(x) })), peers: all.length - list.length,
          };
        });
      }
    }
    c.fhrp = out;
  }
  fhrpRole(dn, ifn, g) { const c = this._building || this.c; return c.fhrp?.[`${dn}|${ifn}|${g.proto}|${g.g}`] || null; }

  // ---------- BGP ----------
  computeBgp(c) {
    const sp = Object.values(this.devs).filter(d => isL3(d) && d.bgp?.asn);
    if (!sp.length) return;
    const look = (dn, ip) => { let b = null; for (const r of c.igp[dn] || []) if (netOf(ip, lenToMask(r.len)) === r.net && (!b || r.len > b.len)) b = r; return b; };
    const owner = ip => { for (const d of Object.values(this.devs)) for (const [n, i] of Object.entries(d.ifaces)) if (i.ip === ip && (this.status(d.name, n) === 'up')) return { d, n }; return null; };
    const actv = (d, nb) => !d.bgp.noDefault || nb.activate;
    const rid = d => d.bgp.rid ?? (Math.max(0, ...Object.entries(d.ifaces).filter(([n, i]) => i.ip != null && n.startsWith('Loopback') && !i.shutdown).map(([, i]) => i.ip)) || Math.max(0, ...Object.entries(d.ifaces).filter(([n, i]) => i.ip != null && this.status(d.name, n) === 'up').map(([, i]) => i.ip)));
    const S = {};
    for (const d of sp) S[d.name] = { rid: rid(d), nbrs: {}, table: {}, rib: [] };
    const sess = [];
    for (const A of sp) for (const [ipS, nb] of Object.entries(A.bgp.nbrs)) {
      const X = ip2n(ipS);
      const st = { state: 'Idle', ip: X, remoteAs: nb.remoteAs, pfx: 0, up: false };
      S[A.name].nbrs[ipS] = st;
      if (nb.remoteAs == null) continue;
      if (nb.shutdown) { st.state = 'Idle (Admin)'; continue; }
      const r = look(A.name, X);
      const o = owner(X);
      if (!r || r.hops[0].ifn === 'Null0' || !o?.d.bgp?.asn) { st.state = 'Active'; continue; }
      const B = o.d;
      const src = nb.updateSource ? A.ifaces[nb.updateSource]?.ip : A.ifaces[r.hops[0].ifn]?.ip;
      const bn = src != null ? B.bgp.nbrs[n2ip(src)] : null;
      if (!bn) { st.state = 'Active'; continue; }
      if (bn.remoteAs !== A.bgp.asn || nb.remoteAs !== B.bgp.asn) { st.state = 'Idle'; st.badAs = true; continue; }
      const ebgp = A.bgp.asn !== B.bgp.asn;
      if (ebgp && !nb.multihop && r.code !== 'C') { st.state = 'Active'; continue; }
      if (!look(B.name, src)) { st.state = 'Active'; continue; }
      if (!actv(A, nb) || !actv(B, bn)) { st.state = 'Idle'; continue; }
      st.state = 'Established'; st.up = true; st.peer = B.name; st.local = src; st.ebgp = ebgp; st.peerRid = null;
      sess.push({ A, B, nb, X, src, ebgp });
    }
    for (const s of sess) S[s.A.name].nbrs[n2ip(s.X)].peerRid = S[s.B.name].rid;
    const pk = (net, len) => net + '/' + len;
    const pick = list => list.slice().sort((a, b) =>
      (b.weight - a.weight) || (b.lp - a.lp) || ((b.from == null) - (a.from == null)) || (a.asPath.length - b.asPath.length) || ((b.ebgp ? 1 : 0) - (a.ebgp ? 1 : 0)) || (a.peerRid - b.peerRid))[0];
    let best = {}, paths = {}, prevSig = '';
    for (let round = 0; round < 16; round++) {
      paths = {};
      for (const d of sp) {
        const P = paths[d.name] = {};
        for (const nw of d.bgp.networks) if ((c.igp[d.name] || []).some(r => r.net === nw.net && r.len === nw.len)) (P[pk(nw.net, nw.len)] ||= []).push({ net: nw.net, len: nw.len, asPath: [], nh: 0, from: null, weight: 32768, lp: 100, ebgp: false, peerRid: 0 });
        for (const ag of d.bgp.aggregates) {
          const comps = Object.values(best[d.name] || {}).filter(b => b.len > ag.len && netOf(b.net, lenToMask(ag.len)) === ag.net);
          if (comps.length) (P[pk(ag.net, ag.len)] ||= []).push({ net: ag.net, len: ag.len, asPath: ag.asSet ? [`{${[...new Set(comps.flatMap(x => x.asPath))].join(',')}}`].filter(x => x !== '{}') : [], nh: 0, from: null, weight: 32768, lp: 100, ebgp: false, peerRid: 0, agg: true, atomic: !ag.asSet });
        }
      }
      for (const s of sess) {
        const P = paths[s.B.name];
        const mine = best[s.A.name] || {};
        const aggs = s.A.bgp.aggregates.filter(a => a.summaryOnly && mine[pk(a.net, a.len)]);
        const send = p => {
          if (!s.ebgp && p.from != null && !p.ebgpIn) return; // iBGP split horizon
          const asPath = s.ebgp ? [s.A.bgp.asn, ...p.asPath] : p.asPath;
          if (s.ebgp && asPath.some(x => x === s.B.bgp.asn || (typeof x === 'string' && x.slice(1, -1).split(',').map(Number).includes(s.B.bgp.asn)))) return;
          const nh = s.ebgp || p.from == null || s.nb.nhSelf ? s.src : p.nh;
          (P[pk(p.net, p.len)] ||= []).push({ net: p.net, len: p.len, asPath, nh, from: s.A.name, fromIp: s.src, weight: 0, lp: 100, ebgp: s.ebgp, ebgpIn: s.ebgp, peerRid: S[s.A.name].rid, atomic: p.atomic, agg: p.agg && s.ebgp ? false : p.agg, aggBy: p.agg ? s.A.bgp.asn : p.aggBy });
        };
        for (const p of Object.values(mine)) {
          if (aggs.some(a => p.len > a.len && netOf(p.net, lenToMask(a.len)) === a.net)) continue;
          send(p);
        }
        if (s.nb.defaultOrig) send({ net: 0, len: 0, asPath: [], nh: 0, from: null });
      }
      const nb = {};
      for (const d of sp) { nb[d.name] = {}; for (const [k, list] of Object.entries(paths[d.name])) nb[d.name][k] = pick(list); }
      best = nb;
      const sig = JSON.stringify(Object.fromEntries(Object.entries(best).map(([k, v]) => [k, Object.entries(v).map(([p, b]) => p + ':' + b.asPath.join(' ') + '>' + b.nh)])));
      if (sig === prevSig) break;
      prevSig = sig;
    }
    for (const d of sp) {
      const s = S[d.name];
      for (const [k, list] of Object.entries(paths[d.name] || {})) s.table[k] = list.map(p => ({ ...p, best: p === best[d.name][k] }));
      for (const s2 of Object.values(s.nbrs)) if (s2.up) s2.pfx = Object.values(paths[d.name] || {}).flat().filter(p => p.fromIp != null && p.from === s2.peer).length;
      s.rib = Object.values(best[d.name] || {}).filter(b => b.from != null).map(b => ({ code: 'B', net: b.net, len: b.len, ad: b.ebgp ? 20 : 200, metric: 0, nh: b.nh }));
      c.bgp[d.name] = s;
    }
  }

  // ---------- NTP ----------
  ntp() {
    if (this._ntp?.v === this.version) return this._ntp.s;
    const s = {};
    const devs = Object.values(this.devs).filter(d => d.kind === 'router' || d.kind === 'switch');
    for (const d of devs) if (d.ntpMaster != null) s[d.name] = { synced: true, stratum: d.ntpMaster, ref: '127.127.1.1', how: 'master' };
    for (let round = 0; round < 8; round++) {
      let changed = false;
      for (const d of devs) {
        if (d.ntpMaster != null) continue;
        let best = null;
        for (const srv of d.ntp) {
          const o = Object.values(this.devs).find(x => this.ownsIp(x, srv));
          const st = o && s[o.name];
          if (!st?.synced || st.stratum >= 15) continue;
          const src = this.srcIpFor(d.name, srv);
          if (src == null || !this.forward(d.name, { src, dst: srv, proto: 'udp', sport: 123, dport: 123 }, 0).ok) continue;
          if (!best || st.stratum + 1 < best.stratum) best = { synced: true, stratum: st.stratum + 1, ref: srv, how: 'server' };
        }
        for (const [n, i] of Object.entries(d.ifaces)) {
          if (!i.ntpBcastClient || !this.up(d.name, n)) continue;
          for (const m of this.segMembers(d.name, n)) {
            const md = this.devs[m.d], st = s[m.d];
            if (m.d === d.name || !md.ifaces[m.i].ntpBcast || !st?.synced) continue;
            if (!best || st.stratum + 1 < best.stratum) best = { synced: true, stratum: st.stratum + 1, ref: md.ifaces[m.i].ip, how: 'broadcast' };
          }
        }
        if (best && JSON.stringify(best) !== JSON.stringify(s[d.name])) { s[d.name] = best; changed = true; }
      }
      if (!changed) break;
    }
    this._ntp = { v: this.version, s };
    return s;
  }

  // ---------- Spanning tree ----------
  stpKey(d, vid) {
    if (d.stpMode === 'mst') { for (const [k, list] of Object.entries(d.mst.inst)) if (list.includes(vid)) return 'm' + k; return 'm0'; }
    return 'v' + vid;
  }
  stpVlans(d, k) {
    const n = Number(k.slice(1));
    if (k[0] === 'v') return d.vlans[n] ? [n] : [];
    const mapped = new Set(Object.values(d.mst.inst).flat());
    return Object.keys(d.vlans).map(Number).filter(v => n === 0 ? !mapped.has(v) : (d.mst.inst[n] || []).includes(v));
  }
  stpBid(d, k) {
    const n = Number(k.slice(1));
    const pri = k[0] === 'v' ? (d.stpPri[n] ?? 32768) : (d.mstPri[n] ?? 32768);
    return { pri: pri + n, base: pri, mac: d.ifaces.Vlan1?.mac || '' };
  }
  // logical STP ports of a switch for one instance (an EtherChannel counts as one port)
  stpPorts(d, k) {
    const vlans = this.stpVlans(d, k);
    if (!vlans.length) return [];
    const out = [], seen = new Set();
    const names = Object.keys(d.ifaces);
    for (const n of names) {
      const i = d.ifaces[n];
      if (!i.sw || n.startsWith('Port-channel') || this.status(d.name, n) !== 'up') continue;
      let name = n, members = [n];
      if (i.sw.channel) {
        if (this.bundle(d.name, n) !== 'P') continue;
        name = 'Port-channel' + i.sw.channel.group;
        if (seen.has(name)) continue;
        members = names.filter(m => d.ifaces[m].sw?.channel?.group === i.sw.channel.group && this.bundle(d.name, m) === 'P');
      }
      seen.add(name);
      const sw = (d.ifaces[name]?.sw) || i.sw;
      const op = this.opMode(d.name, n);
      if (op === 'trunk' ? !vlans.some(v => this.allowed(i, v)) : !vlans.includes(i.sw.access)) continue;
      const p = this.peer(d.name, n), pd = p && this.devs[p.d], pi = pd?.ifaces[p.i];
      let peer = null;
      if (pd?.kind === 'switch' && pi?.sw && !pi.sw.bpdufilter && !i.sw.bpdufilter) peer = { d: pd.name, port: pi.sw.channel ? 'Port-channel' + pi.sw.channel.group : p.i };
      const mst = k[0] === 'm', inst = Number(k.slice(1));
      const gig = n.startsWith('Gig'), cnt = members.length;
      let cost = mst ? (gig ? 20000 : 200000) : (gig ? 4 : 19);
      if (cnt > 1) cost = mst ? Math.round((gig ? 20000 : 200000) / cnt) : (gig ? 3 : cnt >= 3 ? 9 : 12);
      const ov = mst ? i.sw.mstCost[inst] ?? sw.mstCost?.[inst] : (i.sw.stpVlanCost[inst] ?? sw.stpVlanCost?.[inst] ?? i.sw.stpCost ?? sw.stpCost);
      if (ov != null) cost = ov;
      const prio = mst ? (i.sw.mstPrio[inst] ?? i.sw.stpPrio) : (i.sw.stpVlanPrio[inst] ?? i.sw.stpPrio);
      const num = names.indexOf(name) + 1;
      const edge = i.sw.portfast || (d.pfDefault && op === 'access');
      out.push({ name, members, peer, cost, prio, num, edge, guard: i.sw.guard ?? sw.guard ?? null });
    }
    return out;
  }
  stp(k) {
    const c = this.c;
    if (c.stp[k]) return c.stp[k];
    const sws = Object.values(this.devs).filter(d => d.kind === 'switch' && (k[0] === 'm' ? d.stpMode === 'mst' : d.stpMode !== 'mst') && this.stpVlans(d, k).length);
    const P = {}; for (const d of sws) P[d.name] = this.stpPorts(d, k);
    const inSet = new Set(sws.map(d => d.name));
    const bid = {}; for (const d of sws) bid[d.name] = this.stpBid(d, k);
    const cmpB = (a, b) => (bid[a].pri - bid[b].pri) || (bid[a].mac < bid[b].mac ? -1 : bid[a].mac > bid[b].mac ? 1 : 0);
    const pid = (dn, port) => { const p = P[dn].find(x => x.name === port); return p ? p.prio * 4096 + p.num : 0; };
    const excluded = new Set();
    const link = (dn, p) => p.peer && inSet.has(p.peer.d) && !excluded.has(dn + '|' + p.name) && !excluded.has(p.peer.d + '|' + p.peer.port) && P[p.peer.d].some(q => q.name === p.peer.port);
    let root, dist, rp;
    for (let guardRound = 0; guardRound < 6; guardRound++) {
      root = {}; dist = {}; rp = {};
      const left = new Set(sws.map(d => d.name));
      while (left.size) {
        const comp = []; const q = [[...left][0]]; left.delete(q[0]);
        while (q.length) { const x = q.shift(); comp.push(x); for (const p of P[x]) if (link(x, p) && left.has(p.peer.d)) { left.delete(p.peer.d); q.push(p.peer.d); } }
        const r = comp.slice().sort(cmpB)[0];
        for (const x of comp) root[x] = r;
        dist[r] = 0;
        const done = new Set();
        while (true) {
          let u = null; for (const x of comp) if (!done.has(x) && dist[x] != null && (u == null || dist[x] < dist[u])) u = x;
          if (u == null) break; done.add(u);
          for (const p of P[u]) {
            if (!link(u, p)) continue;
            const t = p.peer.d, tq = P[t].find(x => x.name === p.peer.port);
            const nd = dist[u] + tq.cost;
            if (dist[t] == null || nd < dist[t]) dist[t] = nd;
          }
        }
        for (const x of comp) {
          if (x === r) continue;
          let b = null;
          for (const p of P[x]) {
            if (!link(x, p)) continue;
            const t = p.peer.d;
            const v = [dist[t] + p.cost, t, pid(t, p.peer.port), pid(x, p.name)];
            if (!b || v[0] < b.v[0] || (v[0] === b.v[0] && (cmpB(t, b.v[1]) < 0 || (t === b.v[1] && (v[2] < b.v[2] || (v[2] === b.v[2] && v[3] < b.v[3])))))) b = { v, port: p.name };
          }
          rp[x] = b?.port ?? null;
        }
      }
      // root guard: a guarded port that hears a superior BPDU goes root-inconsistent
      let added = false;
      for (const d of sws) for (const p of P[d.name]) {
        if (p.guard !== 'root' || !link(d.name, p)) continue;
        const t = p.peer.d;
        const sup = cmpB(root[t], root[d.name]) < 0 || (root[t] === root[d.name] && (dist[t] < dist[d.name] || (dist[t] === dist[d.name] && cmpB(t, d.name) < 0)));
        if (sup) { excluded.add(d.name + '|' + p.name); added = true; }
      }
      if (!added) break;
    }
    const res = {};
    for (const d of sws) {
      const ports = {};
      for (const p of P[d.name]) {
        let role = 'Desg', sts = 'FWD', note = '';
        if (excluded.has(d.name + '|' + p.name)) { sts = 'BKN'; note = 'ROOT_Inc'; }
        else if (link(d.name, p)) {
          const t = p.peer.d;
          if (rp[d.name] === p.name) role = 'Root';
          else {
            const mine = [dist[d.name], d.name, pid(d.name, p.name)], theirs = [dist[t], t, pid(t, p.peer.port)];
            const iWin = mine[0] < theirs[0] || (mine[0] === theirs[0] && (cmpB(mine[1], theirs[1]) < 0 || (mine[1] === theirs[1] && mine[2] < theirs[2])));
            if (!iWin) { role = t === d.name ? 'Back' : 'Altn'; sts = 'BLK'; }
          }
        }
        ports[p.name] = { ...p, role, sts, note };
      }
      res[d.name] = { root: root[d.name], rootBid: bid[root[d.name]], bid: bid[d.name], cost: dist[d.name] ?? 0, rootPort: rp[d.name] || null, ports };
    }
    c.stp[k] = res;
    return res;
  }
  stpFor(dn, vid) { const d = this.devs[dn]; return this.stp(this.stpKey(d, vid))[dn] || null; }

  uptime() { const s = Math.floor((Date.now() - this.t0) / 1000) + 95; return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(x => String(x).padStart(2, '0')).join(':'); }
}

function channelOk(a, b) {
  if (!a || !b) return !a && !b ? true : (a?.mode === 'on' || b?.mode === 'on') ? false : false;
  const m = [a.mode, b.mode].sort().join('+');
  return ['on+on', 'active+active', 'active+passive', 'desirable+desirable', 'auto+desirable'].includes(m);
}

function portMatch(op, p, port) {
  if (!op) return true;
  if (port == null) return false;
  switch (op.op) {
    case 'eq': return port === op.a;
    case 'neq': return port !== op.a;
    case 'lt': return port < op.a;
    case 'gt': return port > op.a;
    case 'range': return port >= op.a && port <= op.b;
  }
  return false;
}
function addrMatch(a, ip) { return a.any || wildMatch(ip, a.addr, a.wild); }
export function aclMatch(type, e, pkt) {
  if (type === 'standard') return addrMatch(e.src, pkt.src);
  if (e.proto !== 'ip' && e.proto !== pkt.proto && PROTO_NUM[pkt.proto] !== Number(e.proto)) return false;
  if (!addrMatch(e.src, pkt.src) || !addrMatch(e.dst, pkt.dst)) return false;
  if ((e.proto === 'tcp' || e.proto === 'udp') && (!portMatch(e.sp, null, pkt.sport) || !portMatch(e.dp, null, pkt.dport))) return false;
  if (e.est && !(pkt.proto === 'tcp' && pkt.est)) return false;
  if (e.proto === 'icmp' && e.icmp && e.icmp !== pkt.icmp) return false;
  return true;
}
function aclMatchList(acl, pkt) {
  for (const e of acl.entries) { if (e.remark) continue; if (aclMatch(acl.type, e, pkt)) return e.action === 'permit'; }
  return false;
}
export { isMulticast };
