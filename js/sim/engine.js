// Network engine: L2 segments, interface status, OSPF, routing, ACL, NAT, DHCP, packet walk.
import { ip2n, n2ip, lenToMask, maskLen, netOf, sameNet, wildMatch, isMulticast } from './ip.js';
import { ifType, isSub, parentOf } from './model.js';

export const SERVICES = { http: ['tcp', 80], https: ['tcp', 443], ftp: ['tcp', 21], telnet: ['tcp', 23], ssh: ['tcp', 22], smtp: ['tcp', 25], pop3: ['tcp', 110], dns: ['udp', 53], tftp: ['udp', 69], snmp: ['udp', 161], ntp: ['udp', 123], syslog: ['udp', 514] };
export const PORT_NAMES = { www: 80, http: 80, ftp: 21, 'ftp-data': 20, telnet: 23, smtp: 25, domain: 53, pop3: 110, bootps: 67, bootpc: 68, tftp: 69, snmp: 161, snmptrap: 162, ntp: 123, syslog: 514, ssh: 22, https: 443, isakmp: 500 };
const PROTO_NUM = { icmp: 1, tcp: 6, udp: 17, ospf: 89, eigrp: 88, gre: 47, esp: 50, ahp: 51 };

const key = (d, i) => `${d}|${i}`;
const unkey = k => { const [d, i] = k.split('|'); return { d, i }; };

export class Network {
  constructor() {
    this.devs = {}; this.links = []; this.version = 1; this._cache = null;
    this.drState = {}; this.clears = {}; this.natId = 1024; this.icmpId = 1; this.t0 = Date.now();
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
    if (t === 'Loopback') return 'up';
    if (t === 'Port-channel') {
      const g = Number(ifn.slice(12));
      return Object.entries(d.ifaces).some(([n, x]) => x.sw?.channel?.group === g && n !== ifn && this.status(dn, n) === 'up') ? 'up' : 'down';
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
    const c = { v: this.version, seg: {}, segs: [], ospf: {}, rt: {} };
    this.computeSegments(c);
    this.computeOspf(c);
    for (const d of Object.values(this.devs)) if (d.kind === 'router') c.rt[d.name] = this.computeRoutes(d, c);
    return c;
  }

  computeSegments(c) {
    const endpoints = [];
    for (const d of Object.values(this.devs)) for (const ifn of Object.keys(d.ifaces)) {
      const i = d.ifaces[ifn];
      if (d.kind === 'router' && ifType(ifn)[0] !== 'Loopback' && this.up(d.name, ifn)) {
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
      const emit = (fd, fi, tag) => { const p = this.peer(fd, fi); if (p) queue.push([p.d, p.i, tag]); };
      const flood = (sd, vid, exceptIf) => {
        const sk = sd + '#' + vid;
        if (seenSw.has(sk)) return; seenSw.add(sk);
        const s = this.devs[sd];
        if (!s.vlans[vid]) return;
        if (s.ifaces['Vlan' + vid] && this.up(sd, 'Vlan' + vid)) members.add(key(sd, 'Vlan' + vid));
        for (const p of Object.keys(s.ifaces)) {
          const pi = s.ifaces[p];
          if (!pi.sw || p === exceptIf || pi.psBlocked || p.startsWith('Port-channel') || !this.up(sd, p)) continue;
          const m = this.opMode(sd, p);
          if (m === 'access' && pi.sw.access === vid) emit(sd, p, null);
          else if (m === 'trunk' && this.allowed(pi, vid)) emit(sd, p, vid === pi.sw.native ? null : vid);
        }
      };
      const start = this.devs[dn];
      if (start.kind === 'switch') flood(dn, Number(ifn.slice(4)));
      else {
        members.add(key(dn, ifn));
        if (isSub(ifn)) { const si = start.ifaces[ifn]; emit(dn, parentOf(ifn), si.native ? null : si.dot1q); }
        else emit(dn, ifn, null);
      }
      while (queue.length) {
        const [pd, pi, tag] = queue.shift();
        const d = this.devs[pd], ii = d.ifaces[pi];
        if (!this.up(pd, pi)) continue;
        if (d.kind === 'router') {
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
    return t === 'Serial' ? 'point-to-point' : t === 'Loopback' ? 'loopback' : 'broadcast';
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
    const routers = Object.values(this.devs).filter(d => d.kind === 'router' && d.ospf);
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

  computeRoutes(d, c) {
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
      if (r.exitIf) { if (this.up(d.name, r.exitIf)) statics.push({ code: r.len === 0 ? 'S*' : 'S', net: r.net, len: r.len, ad: r.ad, metric: 0, hops: [{ ifn: r.exitIf, nh: r.nh }], exitOnly: !r.nh }); }
      else { const via = resolve(r.nh); if (via) statics.push({ code: r.len === 0 ? 'S*' : 'S', net: r.net, len: r.len, ad: r.ad, metric: 0, hops: [{ ifn: via.hops[0].ifn, nh: r.nh }] }); }
    }
    const byPrefix = {};
    for (const r of [...all, ...statics, ...ospf]) {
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
  hostIf(d) { return d.kind === 'switch' ? Object.keys(d.ifaces).find(n => n.startsWith('Vlan') && d.ifaces[n].ip != null && this.up(d.name, n)) : Object.keys(d.ifaces)[0]; }
  ownsIp(d, ip) { return Object.entries(d.ifaces).find(([n, i]) => i.ip === ip && (this.up(d.name, n) || ifType(n)[0] === 'Loopback' && !i.shutdown)); }

  // ARP: find endpoint on egress segment that owns nh
  arp(dn, ifn, nh) {
    for (const m of this.segMembers(dn, ifn)) {
      if (m.d === dn && m.i === ifn) continue;
      const i = this.devs[m.d].ifaces[m.i];
      if (i.ip === nh) return m;
    }
    return null;
  }
  // proxy ARP for exit-interface-only statics
  proxyArp(dn, ifn, dst) {
    for (const m of this.segMembers(dn, ifn)) {
      if (m.d === dn) continue;
      const pd = this.devs[m.d];
      if (pd.kind === 'router' && (this.lookup(m.d, dst) || this.ownsIp(pd, dst))) return m;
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
      if (d.kind !== 'router') {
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
    if (d.kind !== 'router') { const h = this.hostIf(d); return h ? d.ifaces[h].ip : null; }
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
