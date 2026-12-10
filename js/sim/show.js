// show command output + running-config rendering
import { n2ip, maskLen, lenToMask, netOf, classfulLen } from './ip.js';
import { ifType, shortIf, isSub, parentOf, ifaceSort } from './model.js';

const pad = (s, n) => String(s).padEnd(n);
const lpad = (s, n) => String(s).padStart(n);

// Cisco type 7 (reversible) encoding
const XLAT = 'dsfd;kfoA,.iyewrkldJKDHSUBsgvca69834ncxv9873254k;fg87';
export function type7(pw) {
  const seed = (pw.length * 7) % 16;
  let out = String(seed).padStart(2, '0');
  for (let i = 0; i < pw.length; i++) out += (pw.charCodeAt(i) ^ XLAT.charCodeAt((seed + i) % XLAT.length)).toString(16).toUpperCase().padStart(2, '0');
  return out;
}
export function type5(pw) {
  const al = './0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  let h = 2166136261;
  let s = '';
  for (let k = 0; k < 26; k++) { for (const ch of pw + k) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; s += al[h % 64]; }
  return `$1$${s.slice(0, 4)}$${s.slice(4)}`;
}
const pwLine = (d, kw, pw) => d.servicePwEnc ? `${kw} 7 ${type7(pw)}` : `${kw} ${pw}`;

export function addrText(a) { return a.any ? 'any' : a.wild === 0 ? `host ${n2ip(a.addr)}` : `${n2ip(a.addr)} ${n2ip(a.wild)}`; }
const PORTNAME = { 80: 'www', 21: 'ftp', 20: 'ftp-data', 23: 'telnet', 25: 'smtp', 53: 'domain', 110: 'pop3', 67: 'bootps', 68: 'bootpc', 69: 'tftp', 161: 'snmp', 123: 'ntp', 514: 'syslog', 22: '22', 443: '443' };
const portText = p => !p ? '' : p.op === 'range' ? ` range ${PORTNAME[p.a] || p.a} ${PORTNAME[p.b] || p.b}` : ` ${p.op} ${PORTNAME[p.a] || p.a}`;
export function aclEntryText(type, e, forShow) {
  if (e.remark) return `remark ${e.remark}`;
  if (type === 'standard') {
    const s = e.src.any ? 'any' : e.src.wild === 0 ? `host ${n2ip(e.src.addr)}` : `${n2ip(e.src.addr)} ${n2ip(e.src.wild)}`;
    return `${e.action} ${s}${e.log ? ' log' : ''}`;
  }
  return `${e.action} ${e.proto} ${addrText(e.src)}${portText(e.sp)} ${addrText(e.dst)}${portText(e.dp)}${e.icmp ? ' ' + e.icmp : ''}${e.est ? ' established' : ''}${e.log ? ' log' : ''}`;
}

function vlistText(arr) {
  if (!arr) return '1-4094';
  const s = [...arr].sort((a, b) => a - b); const out = [];
  for (let i = 0; i < s.length; i++) {
    let j = i; while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
    out.push(j > i + 1 ? `${s[i]}-${s[j]}` : j === i + 1 ? `${s[i]},${s[j]}` : `${s[i]}`); i = j;
  }
  return out.join(',');
}

export function ifaceConfig(net, d, n) {
  const i = d.ifaces[n], L = [`interface ${n}`];
  if (i.description) L.push(` description ${i.description}`);
  if (i.sw) {
    const s = i.sw;
    if (s.mode === 'trunk' && s.native !== 1) L.push(` switchport trunk native vlan ${s.native}`);
    if (s.allowed) L.push(` switchport trunk allowed vlan ${vlistText(s.allowed)}`);
    if (s.access !== 1) L.push(` switchport access vlan ${s.access}`);
    if (s.mode === 'access') L.push(' switchport mode access');
    else if (s.mode === 'trunk') L.push(' switchport mode trunk');
    else if (s.mode === 'dynamic desirable') L.push(' switchport mode dynamic desirable');
    if (s.nonegotiate) L.push(' switchport nonegotiate');
    if (s.ps.on) {
      L.push(' switchport port-security');
      if (s.ps.max !== 1) L.push(` switchport port-security maximum ${s.ps.max}`);
      if (s.ps.sticky) L.push(' switchport port-security mac-address sticky');
      for (const m of s.ps.macs) L.push(` switchport port-security mac-address ${s.ps.sticky ? 'sticky ' : ''}${m}`);
      if (s.ps.violation !== 'shutdown') L.push(` switchport port-security violation ${s.ps.violation}`);
    }
    if (s.channel) L.push(` channel-group ${s.channel.group} mode ${s.channel.mode}`);
    if (s.portfast) L.push(' spanning-tree portfast');
    if (s.bpduguard) L.push(' spanning-tree bpduguard enable');
    if (i.shutdown) L.push(' shutdown');
    return L;
  }
  if (i.dot1q != null) L.push(` encapsulation dot1Q ${i.dot1q}${i.native ? ' native' : ''}`);
  if (i.dhcpClient) L.push(' ip address dhcp');
  else if (i.ip != null) L.push(` ip address ${n2ip(i.ip)} ${n2ip(i.mask)}`);
  else L.push(' no ip address');
  for (const h of i.helpers) L.push(` ip helper-address ${n2ip(h)}`);
  if (i.aclIn) L.push(` ip access-group ${i.aclIn} in`);
  if (i.aclOut) L.push(` ip access-group ${i.aclOut} out`);
  if (i.nat) L.push(` ip nat ${i.nat}`);
  const o = i.ospf;
  if (o.pid != null && o.area != null) L.push(` ip ospf ${o.pid} area ${o.area}`);
  if (o.net) L.push(` ip ospf network ${o.net}`);
  if (o.priority !== 1) L.push(` ip ospf priority ${o.priority}`);
  if (o.cost != null) L.push(` ip ospf cost ${o.cost}`);
  if (o.hello != null) L.push(` ip ospf hello-interval ${o.hello}`);
  if (o.dead != null) L.push(` ip ospf dead-interval ${o.dead}`);
  if (i.bw) L.push(` bandwidth ${i.bw}`);
  if (i.clockRate) L.push(` clock rate ${i.clockRate}`);
  const t = ifType(n)[0];
  if (d.kind === 'router' && !isSub(n) && (t === 'GigabitEthernet' || t === 'FastEthernet')) L.push(' duplex auto', ' speed auto');
  if (i.shutdown) L.push(' shutdown');
  return L;
}

export function runningConfig(net, d, saved) {
  const L = ['!', 'version 15.4', 'no service timestamps log datetime msec', 'no service timestamps debug datetime msec', d.servicePwEnc ? 'service password-encryption' : 'no service password-encryption', '!', `hostname ${d.hostname}`, '!'];
  if (d.enableSecret) L.push(`enable secret 5 ${type5(d.enableSecret)}`);
  if (d.enablePassword) L.push(pwLine(d, 'enable password', d.enablePassword));
  if (d.enableSecret || d.enablePassword) L.push('!');
  if (d.dhcp.excluded.length || Object.keys(d.dhcp.pools).length) {
    for (const [lo, hi] of d.dhcp.excluded) L.push(`ip dhcp excluded-address ${n2ip(lo)}${hi != null ? ' ' + n2ip(hi) : ''}`);
    L.push('!');
    for (const p of Object.values(d.dhcp.pools)) {
      L.push(`ip dhcp pool ${p.name}`);
      if (p.net != null) L.push(` network ${n2ip(p.net)} ${n2ip(p.mask)}`);
      if (p.gw != null) L.push(` default-router ${n2ip(p.gw)}`);
      if (p.dns != null) L.push(` dns-server ${n2ip(p.dns)}`);
      if (p.domain) L.push(` domain-name ${p.domain}`);
      L.push('!');
    }
  }
  if (!d.domainLookup) L.push('no ip domain-lookup');
  if (d.domainName) L.push(`ip domain-name ${d.domainName}`);
  if (d.kind === 'router') L.push('!', 'ip cef', 'no ipv6 cef');
  L.push('!');
  for (const [u, x] of Object.entries(d.users)) L.push(`username ${u}${x.priv != null ? ' privilege ' + x.priv : ''} ${x.secret ? 'secret 5 ' + type5(x.secret) : pwLine(d, 'password', x.password)}`);
  if (Object.keys(d.users).length) L.push('!');
  if (d.sshVer === 2) L.push('ip ssh version 2', '!');
  if (d.kind === 'switch') { L.push(`spanning-tree mode ${d.stpMode}`); for (const [v, p] of Object.entries(d.stpPri)) L.push(`spanning-tree vlan ${v} priority ${p}`); L.push('!'); }
  const ifs = Object.keys(d.ifaces).sort(ifaceSort);
  for (const n of ifs) { L.push(...ifaceConfig(net, d, n), '!'); }
  if (d.ospf) {
    const o = d.ospf;
    L.push(`router ospf ${o.pid}`);
    if (o.rid) L.push(` router-id ${n2ip(o.rid)}`);
    L.push(' log-adjacency-changes');
    if (o.refBw !== 100) L.push(` auto-cost reference-bandwidth ${o.refBw}`);
    if (o.passiveDefault) { L.push(' passive-interface default'); for (const p of [...o.nonPassive].sort(ifaceSort)) L.push(` no passive-interface ${p}`); }
    else for (const p of [...o.passive].sort(ifaceSort)) L.push(` passive-interface ${p}`);
    for (const nw of o.networks) L.push(` network ${n2ip(nw.addr)} ${n2ip(nw.wild)} area ${nw.area}`);
    if (o.defaultOrig) L.push(` default-information originate${o.always ? ' always' : ''}`);
    L.push('!');
  }
  for (const p of Object.values(d.nat.pools)) L.push(`ip nat pool ${p.name} ${n2ip(p.start)} ${n2ip(p.end)} netmask ${n2ip(p.mask)}`);
  for (const r of d.nat.rules) {
    if (r.type === 'dynamic') L.push(`ip nat inside source list ${r.acl} ${r.iface ? 'interface ' + r.iface : 'pool ' + r.pool}${r.overload ? ' overload' : ''}`);
    else if (r.proto) L.push(`ip nat inside source static ${r.proto} ${n2ip(r.local)} ${r.lport} ${n2ip(r.global)} ${r.gport}`);
    else L.push(`ip nat inside source static ${n2ip(r.local)} ${n2ip(r.global)}`);
  }
  if (d.kind === 'router') L.push('ip classless');
  if (d.defaultGateway != null) L.push(`ip default-gateway ${n2ip(d.defaultGateway)}`);
  for (const r of d.routes) L.push(`ip route ${n2ip(r.net)} ${n2ip(lenToMask(r.len))}${r.exitIf ? ' ' + r.exitIf : ''}${r.nh != null ? ' ' + n2ip(r.nh) : ''}${r.ad !== 1 ? ' ' + r.ad : ''}`);
  L.push('!', 'ip flow-export version 9', '!');
  const acls = Object.values(d.acls);
  for (const a of acls.filter(a => a.numbered)) for (const e of a.entries) L.push(`access-list ${a.name} ${aclEntryText(a.type, e)}`);
  for (const a of acls.filter(a => !a.numbered)) { L.push(`ip access-list ${a.type} ${a.name}`); for (const e of a.entries) L.push(` ${aclEntryText(a.type, e)}`); }
  if (acls.length) L.push('!');
  for (const s of d.snmp) L.push(`snmp-server community ${s.c} ${s.rw}`);
  for (const h of d.logging) L.push(`logging host ${n2ip(h)}`);
  if (d.banner != null) L.push(`banner motd ^C${d.banner}^C`, '!');
  L.push('!', 'line con 0');
  const lc = d.lines.con, lv = d.lines.vty;
  if (lc.execTimeout) L.push(` exec-timeout ${lc.execTimeout}`);
  if (lc.password) L.push(' ' + pwLine(d, 'password', lc.password));
  if (lc.logSync) L.push(' logging synchronous');
  if (lc.login) L.push(lc.login === 'local' ? ' login local' : ' login');
  L.push('!');
  if (d.kind === 'router') L.push('line aux 0', '!');
  L.push(`line vty 0 ${d.kind === 'switch' ? 15 : 4}`);
  if (lv.accessClass) L.push(` access-class ${lv.accessClass} in`);
  if (lv.execTimeout) L.push(` exec-timeout ${lv.execTimeout}`);
  if (lv.password) L.push(' ' + pwLine(d, 'password', lv.password));
  if (lv.login) L.push(lv.login === 'local' ? ' login local' : ' login');
  if (lv.transport) L.push(` transport input ${lv.transport.join(' ')}`);
  L.push('!');
  for (const s of d.ntp) L.push(`ntp server ${n2ip(s)}`);
  L.push('!', 'end');
  const body = L.join('\n');
  return `Building configuration...\n\nCurrent configuration : ${body.length + 40} bytes\n${body}`;
}

function statusText(net, d, n) {
  const s = net.status(d.name, n);
  return s === 'admin' ? ['administratively down', 'down'] : s === 'up' ? ['up', 'up'] : s === 'err' ? ['down', 'down'] : ['down', 'down'];
}

export function ipIntBrief(net, d) {
  const L = ['Interface              IP-Address      OK? Method Status                Protocol '];
  for (const n of Object.keys(d.ifaces).sort(ifaceSort)) {
    const i = d.ifaces[n]; const [st, pr] = statusText(net, d, n);
    L.push(`${pad(n, 23)}${pad(i.ip != null ? n2ip(i.ip) : 'unassigned', 16)}YES ${pad(i.ip != null ? (i.dhcpClient ? 'DHCP' : 'manual') : 'unset', 7)}${pad(st, 22)}${pr} `);
  }
  return L.join('\n');
}

export function showInterface(net, d, n) {
  const i = d.ifaces[n]; const [st, pr] = statusText(net, d, n);
  const t = ifType(n)[0];
  const errd = net.status(d.name, n) === 'err' ? ' (err-disabled)' : '';
  const hw = t === 'Loopback' ? 'Loopback' : t === 'Serial' ? 'HD64570' : t === 'Vlan' ? 'CPU Interface' : isSub(n) ? 'PQII_PRO_UEC' : (t === 'GigabitEthernet' ? 'CN Gigabit Ethernet' : 'Fast Ethernet');
  const L = [`${n} is ${st}${errd}, line protocol is ${pr}${errd ? ' (err-disabled)' : ''}`,
    `  Hardware is ${hw}, address is ${i.mac} (bia ${i.mac})`];
  if (i.description) L.push(`  Description: ${i.description}`);
  if (i.ip != null) L.push(`  Internet address is ${n2ip(i.ip)}/${maskLen(i.mask)}`);
  L.push(`  MTU ${t === 'Loopback' ? 1514 : 1500} bytes, BW ${net.bw(d, n)} Kbit/sec, DLY ${t === 'Serial' ? 20000 : t === 'Loopback' ? 5000 : 10} usec,`,
    '     reliability 255/255, txload 1/255, rxload 1/255',
    `  Encapsulation ${t === 'Serial' ? 'HDLC' : isSub(n) ? '802.1Q Virtual LAN, Vlan ID  ' + (i.dot1q ?? 1) : 'ARPA'}, loopback not set`);
  if (t === 'GigabitEthernet' || t === 'FastEthernet') L.push(`  ${t === 'GigabitEthernet' ? 'Full-duplex, 1000Mb/s' : 'Full-duplex, 100Mb/s'}, media type is RJ45`);
  L.push('  5 minute input rate 0 bits/sec, 0 packets/sec', '  5 minute output rate 0 bits/sec, 0 packets/sec');
  return L.join('\n');
}

export function showIpInterface(net, d, n) {
  const i = d.ifaces[n]; const [st, pr] = statusText(net, d, n);
  const L = [`${n} is ${st}, line protocol is ${pr}`];
  if (i.ip != null) L.push(`  Internet address is ${n2ip(i.ip)}/${maskLen(i.mask)}`, `  Broadcast address is 255.255.255.255`);
  else L.push('  Internet protocol processing disabled');
  if (i.ip != null) {
    if (i.helpers.length) L.push(`  Helper address is ${i.helpers.map(n2ip).join(', ')}`); else L.push('  Helper address is not set');
    L.push(`  Outgoing access list is ${i.aclOut || 'not set'}`, `  Inbound  access list is ${i.aclIn || 'not set'}`,
      '  Proxy ARP is enabled', '  Security level is default', '  Split horizon is enabled',
      `  IP fast switching is enabled`, `  Network address translation is ${i.nat ? 'enabled, interface in domain ' + i.nat : 'disabled'}`);
  }
  return L.join('\n');
}

export function ipRoute(net, d, filter) {
  let table = net.routes(d.name);
  const L = [];
  if (typeof filter === 'number') {
    const r = net.lookup(d.name, filter);
    return r ? routeDetail(r) : '% Network not in table';
  }
  if (filter) table = table.filter(r => (filter === 'connected' && (r.code === 'C' || r.code === 'L')) || (filter === 'static' && r.code.startsWith('S')) || (filter === 'ospf' && r.code.startsWith('O')));
  if (!filter) {
    L.push('Codes: L - local, C - connected, S - static, R - RIP, M - mobile, B - BGP',
      '       D - EIGRP, EX - EIGRP external, O - OSPF, IA - OSPF inter area',
      '       N1 - OSPF NSSA external type 1, N2 - OSPF NSSA external type 2',
      '       E1 - OSPF external type 1, E2 - OSPF external type 2, E - EGP',
      '       i - IS-IS, L1 - IS-IS level-1, L2 - IS-IS level-2, ia - IS-IS inter area',
      '       * - candidate default, U - per-user static route, o - ODR',
      '       P - periodic downloaded static route', '');
    const def = net.routes(d.name).find(r => r.len === 0);
    L.push(def ? `Gateway of last resort is ${def.hops[0].nh != null ? n2ip(def.hops[0].nh) : '0.0.0.0'} to network 0.0.0.0` : 'Gateway of last resort is not set', '');
  }
  const groups = new Map();
  for (const r of table) {
    const cl = r.len === 0 ? 0 : classfulLen(r.net);
    const major = r.len === 0 ? 0 : netOf(r.net, lenToMask(cl));
    const k = major + '/' + cl;
    if (!groups.has(k)) groups.set(k, { major, cl, list: [] });
    groups.get(k).list.push(r);
  }
  const up = net.uptime();
  const line = (r, indent) => {
    const code = r.code;
    const pfx = `${n2ip(r.net)}/${r.len}`;
    const head = pad(code, indent);
    if (code === 'C' || code === 'L') return `${head}${pfx} is directly connected, ${r.hops[0].ifn}`;
    if (code.startsWith('S') && r.exitOnly) return `${head}${pfx} is directly connected, ${r.hops[0].ifn}`;
    const via = r.hops.map((h, k) => `${k ? pad('', indent + pfx.length + 1) : ''}[${r.ad}/${r.metric}] via ${n2ip(h.nh)}${code.startsWith('O') ? `, ${up}, ${h.ifn}` : ''}`);
    return `${head}${pfx} ${via.join('\n')}`;
  };
  for (const g of [...groups.values()].sort((a, b) => a.major - b.major)) {
    const masks = new Set(g.list.map(r => r.len));
    if (g.list.length === 1 && g.list[0].len === g.cl) { L.push(line(g.list[0], 5)); continue; }
    if (g.major === 0 && g.cl === 0) { for (const r of g.list) L.push(line(r, 5)); continue; }
    L.push(masks.size > 1 ? `      ${n2ip(g.major)}/${g.cl} is variably subnetted, ${g.list.length} subnets, ${masks.size} masks` : `      ${n2ip(g.major)}/${g.cl} is subnetted, ${g.list.length} subnets`);
    for (const r of g.list) L.push(line(r, 9));
  }
  return L.join('\n');
}
function routeDetail(r) {
  return `Routing entry for ${n2ip(r.net)}/${r.len}\n  Known via "${r.code.startsWith('O') ? 'ospf' : r.code.startsWith('S') ? 'static' : 'connected'}", distance ${r.ad}, metric ${r.metric}\n  Routing Descriptor Blocks:\n${r.hops.map(h => `  * ${h.nh != null ? n2ip(h.nh) : 'directly connected'}, via ${h.ifn}`).join('\n')}`;
}

export function ospfNeighbor(net, d) {
  const o = net.c.ospf[d.name];
  if (!o) return '';
  const L = ['', 'Neighbor ID     Pri   State           Dead Time   Address         Interface'];
  for (const nb of o.nbrs.slice().sort((a, b) => a.rid - b.rid)) {
    const st = `${nb.state}/${nb.role === '-' ? '  -' : nb.role}`;
    L.push(`${pad(n2ip(nb.rid), 16)}${lpad(nb.pri, 3)}   ${pad(st, 16)}00:00:3${Math.floor(Math.random() * 9)}    ${pad(n2ip(nb.addr), 16)}${nb.ifn}`);
  }
  return L.join('\n');
}

export function ospfInterface(net, d, only, brief) {
  const o = net.c.ospf[d.name];
  if (!o) return '';
  if (brief) {
    const L = ['Interface    PID   Area            IP Address/Mask    Cost  State Nbrs F/C'];
    for (const [n, oi] of Object.entries(o.ifs).sort((a, b) => ifaceSort(a[0], b[0]))) {
      const i = d.ifaces[n];
      const st = oi.type === 'loopback' ? 'LOOP' : oi.passive ? (oi.type === 'broadcast' ? 'WAIT' : 'P2P') : oi.type === 'point-to-point' ? 'P2P' : oi.state === 'DROTHER' ? 'DROTH' : oi.state;
      const full = oi.nbrs.filter(x => x.state === 'FULL').length;
      L.push(`${pad(shortIf(n), 13)}${pad(d.ospf.pid, 6)}${pad(oi.area, 16)}${pad(n2ip(i.ip) + '/' + maskLen(i.mask), 19)}${pad(oi.cost, 6)}${pad(st, 6)}${full}/${oi.nbrs.length}`);
    }
    return L.join('\n');
  }
  const L = [];
  for (const [n, oi] of Object.entries(o.ifs).sort((a, b) => ifaceSort(a[0], b[0]))) {
    if (only && n !== only) continue;
    const i = d.ifaces[n];
    const typ = oi.type === 'loopback' ? 'LOOPBACK' : oi.type === 'point-to-point' ? 'POINT_TO_POINT' : 'BROADCAST';
    L.push(`${n} is up, line protocol is up`, `  Internet Address ${n2ip(i.ip)}/${maskLen(i.mask)}, Area ${oi.area}`,
      `  Process ID ${d.ospf.pid}, Router ID ${n2ip(o.rid)}, Network Type ${typ}, Cost: ${oi.cost}`);
    if (oi.type === 'loopback') { L.push('  Loopback interface is treated as a stub Host'); continue; }
    const devOf = k => k && net.devs[k.split('|')[0]];
    const ipOf = k => { if (!k) return null; const [dn, ifn] = k.split('|'); return net.devs[dn].ifaces[ifn].ip; };
    if (oi.type === 'broadcast') {
      L.push(`  Transmit Delay is 1 sec, State ${oi.state}, Priority ${oi.pri}`);
      if (oi.dr) L.push(`  Designated Router (ID) ${n2ip(net.c.ospf[devOf(oi.dr).name].rid)}, Interface address ${n2ip(ipOf(oi.dr))}`);
      if (oi.bdr) L.push(`  Backup Designated Router (ID) ${n2ip(net.c.ospf[devOf(oi.bdr).name].rid)}, Interface address ${n2ip(ipOf(oi.bdr))}`);
      else L.push('  No backup designated router on this network');
    } else L.push('  Transmit Delay is 1 sec, State POINT_TO_POINT,');
    L.push(`  Timer intervals configured, Hello ${net.hello(d, n)}, Dead ${net.dead(d, n)}, Wait ${net.dead(d, n)}, Retransmit 5`);
    if (oi.passive) L.push('    No Hellos (Passive interface)');
    else L.push('    Hello due in 00:00:0' + Math.floor(Math.random() * 9));
    L.push('  Index 1/1, flood queue length 0', '  Next 0x0(0)/0x0(0)', '  Last flood scan length is 1, maximum is 1', '  Last flood scan time is 0 msec, maximum is 0 msec');
    const full = oi.nbrs.filter(x => x.state === 'FULL');
    L.push(`  Neighbor Count is ${oi.nbrs.length}, Adjacent neighbor count is ${full.length}`);
    for (const nb of full) L.push(`    Adjacent with neighbor ${n2ip(nb.rid)}${nb.role === 'DR' ? '  (Designated Router)' : nb.role === 'BDR' ? '  (Backup Designated Router)' : ''}`);
    L.push('  Suppress hello for 0 neighbor(s)');
  }
  return L.join('\n');
}

export function ipProtocols(net, d) {
  if (!d.ospf) return '';
  const o = d.ospf, c = net.c.ospf[d.name];
  const areas = new Set(Object.values(c?.ifs || {}).map(x => x.area));
  const L = [`Routing Protocol is "ospf ${o.pid}"`, '  Outgoing update filter list for all interfaces is not set ', '  Incoming update filter list for all interfaces is not set ',
    `  Router ID ${c?.rid != null ? n2ip(c.rid) : '0.0.0.0'}`];
  if (o.defaultOrig) L.push('  It is an autonomous system boundary router');
  L.push(`  Number of areas in this router is ${areas.size || 1}. ${areas.size || 1} normal 0 stub 0 nssa`, '  Maximum path: 4', '  Routing for Networks:');
  for (const nw of o.networks) L.push(`    ${n2ip(nw.addr)} ${n2ip(nw.wild)} area ${nw.area}`);
  const explicit = Object.entries(d.ifaces).filter(([, i]) => i.ospf.pid === o.pid && i.ospf.area != null);
  if (explicit.length) { L.push(`  Routing on Interfaces Configured Explicitly (Area ${explicit[0][1].ospf.area}):`); for (const [n] of explicit) L.push(`    ${n}`); }
  const passive = o.passiveDefault ? Object.keys(d.ifaces).filter(n => !o.nonPassive.has(n)) : [...o.passive];
  if (passive.length) { L.push('  Passive Interface(s): '); for (const p of passive.sort(ifaceSort)) L.push(`    ${p}`); }
  L.push('  Routing Information Sources:  ', '    Gateway         Distance      Last Update ');
  for (const nb of (c?.nbrs || []).filter((x, k, a) => a.findIndex(y => y.rid === x.rid) === k)) L.push(`    ${pad(n2ip(nb.rid), 16)}${lpad(110, 8)}      00:0${Math.floor(Math.random() * 6)}:${String(Math.floor(Math.random() * 60)).padStart(2, '0')}`);
  L.push('  Distance: (default is 110)');
  return L.join('\n');
}

export function showOspf(net, d) {
  if (!d.ospf) return '';
  const c = net.c.ospf[d.name];
  const nIfs = Object.keys(c?.ifs || {}).length;
  return [` Routing Process "ospf ${d.ospf.pid}" with ID ${c?.rid != null ? n2ip(c.rid) : '0.0.0.0'}`, ' Supports only single TOS(TOS0) routes', ' Supports opaque LSA',
    d.ospf.defaultOrig ? ' It is an autonomous system boundary router' : '', ' SPF schedule delay 5 secs, Hold time between two SPFs 10 secs',
    ' Number of areas in this router is 1. 1 normal 0 stub 0 nssa', ' External flood list length 0', `  Reference bandwidth unit is ${d.ospf.refBw} mbps`,
    '    Area BACKBONE(0)', `        Number of interfaces in this area is ${nIfs}`, '        Area has no authentication', '        SPF algorithm executed 4 times'].filter(Boolean).join('\n');
}

export function ospfDatabase(net, d) {
  const c = net.c.ospf;
  if (!c[d.name]) return '';
  const routers = Object.entries(c).filter(([, o]) => o.rid != null);
  const L = [`            OSPF Router with ID (${n2ip(c[d.name].rid)}) (Process ID ${d.ospf.pid})`, '', '                Router Link States (Area 0)', '',
    'Link ID         ADV Router      Age         Seq#       Checksum Link count'];
  for (const [rn, o] of routers) {
    const reach = rn === d.name || o.nbrs.length || c[d.name].nbrs.some(nb => nb.dev === rn);
    if (!reach) continue;
    L.push(`${pad(n2ip(o.rid), 16)}${pad(n2ip(o.rid), 16)}${pad(Math.floor(Math.random() * 900) + 30, 12)}0x80000005 0x00${Math.floor(Math.random() * 9000 + 1000).toString(16)} ${Object.keys(o.ifs).length}`);
  }
  return L.join('\n');
}

export function accessLists(net, d, only) {
  const L = [];
  for (const a of Object.values(d.acls)) {
    if (only && a.name !== only) continue;
    L.push(`${a.type === 'standard' ? 'Standard' : 'Extended'} IP access list ${a.name}`);
    for (const e of a.entries) if (!e.remark) L.push(`    ${e.seq} ${aclEntryText(a.type, e, true)}${e.hits ? ` (${e.hits} match(es))` : ''}`);
  }
  return L.join('\n');
}

export function natTranslations(net, d) {
  const N = d.nat;
  const L = ['Pro  Inside global         Inside local          Outside local         Outside global'];
  const ap = (ip, p) => ip == null ? '---' : n2ip(ip) + (p != null ? ':' + p : '');
  for (const r of N.rules.filter(r => r.type === 'static')) {
    if (r.proto) L.push(`${pad(r.proto, 5)}${pad(ap(r.global, r.gport), 22)}${pad(ap(r.local, r.lport), 22)}${pad('---', 22)}---`);
    else L.push(`${pad('---', 5)}${pad(n2ip(r.global), 22)}${pad(n2ip(r.local), 22)}${pad('---', 22)}---`);
  }
  for (const t of N.trans) {
    if (t.kind === 'dyn') { L.push(`${pad('---', 5)}${pad(n2ip(t.ig), 22)}${pad(n2ip(t.il), 22)}${pad('---', 22)}---`); continue; }
    L.push(`${pad(t.proto, 5)}${pad(ap(t.ig, t.igPort), 22)}${pad(ap(t.il, t.ilPort), 22)}${pad(ap(t.ol, t.olPort), 22)}${ap(t.ol, t.olPort)}`);
  }
  return L.join('\n');
}
export function natStatistics(net, d) {
  const N = d.nat;
  const ins = Object.keys(d.ifaces).filter(n => d.ifaces[n].nat === 'inside'), outs = Object.keys(d.ifaces).filter(n => d.ifaces[n].nat === 'outside');
  const L = [`Total translations: ${N.trans.length + N.rules.filter(r => r.type === 'static').length} (${N.rules.filter(r => r.type === 'static').length} static, ${N.trans.length} dynamic, ${N.trans.filter(t => t.kind === 'pat').length} extended)`,
    `Outside Interfaces: ${outs.join(', ')}`, `Inside Interfaces: ${ins.join(', ')}`, `Hits: ${N.hits}  Misses: ${N.misses}`, 'Expired translations: 0', 'Dynamic mappings:'];
  for (const r of N.rules.filter(r => r.type === 'dynamic')) {
    L.push('-- Inside Source');
    if (r.iface) L.push(`access-list ${r.acl} interface ${r.iface} refCount ${N.trans.length}`);
    else {
      const p = N.pools[r.pool];
      L.push(`access-list ${r.acl} pool ${r.pool} refCount ${N.trans.length}`);
      if (p) { const tot = p.end - p.start + 1; const used = new Set(N.trans.filter(t => t.kind === 'dyn').map(t => t.ig)).size; L.push(` pool ${p.name}: netmask ${n2ip(p.mask)}`, `       start ${n2ip(p.start)} end ${n2ip(p.end)}`, `       type generic, total addresses ${tot} , allocated ${used} (${Math.round(100 * used / tot)}%), misses ${N.misses}`); }
    }
  }
  return L.join('\n');
}

export function vlanBrief(net, d) {
  const L = ['', 'VLAN Name                             Status    Ports', '---- -------------------------------- --------- -------------------------------'];
  const ports = Object.keys(d.ifaces).filter(n => d.ifaces[n].sw && net.opMode(d.name, n) !== 'trunk').sort(ifaceSort);
  for (const vid of Object.keys(d.vlans).map(Number).sort((a, b) => a - b)) {
    const ps = ports.filter(p => d.ifaces[p].sw.access === vid).map(shortIf);
    const chunks = []; for (let k = 0; k < ps.length; k += 4) chunks.push(ps.slice(k, k + 4).join(', '));
    L.push(`${pad(vid, 5)}${pad(d.vlans[vid].name, 33)}${pad('active', 10)}${chunks[0] || ''}`);
    for (const ch of chunks.slice(1)) L.push(`${pad('', 48)}${ch}`);
  }
  // ports assigned to VLANs that don't exist
  for (const def of [[1002, 'fddi-default'], [1003, 'token-ring-default'], [1004, 'fddinet-default'], [1005, 'trnet-default']]) L.push(`${pad(def[0], 5)}${pad(def[1], 33)}act/unsup `);
  return L.join('\n');
}

export function interfacesTrunk(net, d) {
  const tr = Object.keys(d.ifaces).filter(n => d.ifaces[n].sw && net.opMode(d.name, n) === 'trunk' && net.up(d.name, n)).sort(ifaceSort);
  if (!tr.length) return '';
  const L = ['Port        Mode         Encapsulation  Status        Native vlan'];
  for (const n of tr) { const s = d.ifaces[n].sw; L.push(`${pad(shortIf(n), 12)}${pad(s.mode === 'trunk' ? 'on' : s.mode.replace('dynamic ', ''), 13)}${pad('802.1q', 15)}${pad('trunking', 14)}${s.native}`); }
  L.push('', 'Port        Vlans allowed on trunk');
  for (const n of tr) L.push(`${pad(shortIf(n), 12)}${vlistText(d.ifaces[n].sw.allowed)}`);
  L.push('', 'Port        Vlans allowed and active in management domain');
  const act = n => Object.keys(d.vlans).map(Number).filter(v => net.allowed(d.ifaces[n], v));
  for (const n of tr) L.push(`${pad(shortIf(n), 12)}${act(n).join(',')}`);
  L.push('', 'Port        Vlans in spanning tree forwarding state and not pruned');
  for (const n of tr) L.push(`${pad(shortIf(n), 12)}${act(n).join(',')}`);
  return L.join('\n');
}

export function interfacesStatus(net, d) {
  const L = ['Port      Name               Status       Vlan       Duplex  Speed Type'];
  for (const n of Object.keys(d.ifaces).filter(n => d.ifaces[n].sw).sort(ifaceSort)) {
    const i = d.ifaces[n], s = net.status(d.name, n);
    const st = s === 'up' ? 'connected' : s === 'admin' ? 'disabled' : s === 'err' ? 'err-disabled' : 'notconnect';
    const vl = net.opMode(d.name, n) === 'trunk' ? 'trunk' : i.sw.access;
    L.push(`${pad(shortIf(n), 10)}${pad(i.description.slice(0, 18), 19)}${pad(st, 13)}${pad(vl, 11)}${pad('auto', 8)}${pad('auto', 6)}${n.startsWith('Gig') ? '10/100/1000BaseTX' : '10/100BaseTX'}`);
  }
  return L.join('\n');
}

export function interfacesSwitchport(net, d, n) {
  const i = d.ifaces[n]; if (!i?.sw) return '';
  const op = net.opMode(d.name, n);
  return [`Name: ${shortIf(n)}`, 'Switchport: Enabled', `Administrative Mode: ${i.sw.mode === 'access' ? 'static access' : i.sw.mode}`, `Operational Mode: ${net.up(d.name, n) ? (op === 'trunk' ? 'trunk' : 'static access') : 'down'}`,
    'Administrative Trunking Encapsulation: dot1q', `Negotiation of Trunking: ${i.sw.nonegotiate ? 'Off' : 'On'}`, `Access Mode VLAN: ${i.sw.access} (${d.vlans[i.sw.access]?.name || 'Inactive'})`,
    `Trunking Native Mode VLAN: ${i.sw.native} (${d.vlans[i.sw.native]?.name || 'Inactive'})`, `Trunking VLANs Enabled: ${i.sw.allowed ? vlistText(i.sw.allowed) : 'ALL'}`].join('\n');
}

export function macTable(net, d) {
  const L = ['          Mac Address Table', '-------------------------------------------', '', 'Vlan    Mac Address       Type        Ports', '----    -----------       --------    -----'];
  for (const n of Object.keys(d.ifaces).filter(n => d.ifaces[n].sw && net.up(d.name, n)).sort(ifaceSort)) {
    const p = net.peer(d.name, n); if (!p) continue;
    const pi = net.devs[p.d].ifaces[p.i];
    const vlan = net.opMode(d.name, n) === 'trunk' ? d.ifaces[n].sw.native : d.ifaces[n].sw.access;
    L.push(`${pad(' ' + vlan, 8)}${pad(pi.mac, 18)}${pad('DYNAMIC', 12)}${shortIf(n)}`);
  }
  return L.join('\n');
}

export function cdpNeighbors(net, d, detail) {
  const L = detail ? [] : ['Capability Codes: R - Router, T - Trans Bridge, B - Source Route Bridge', '                  S - Switch, H - Host, I - IGMP, r - Repeater, P - Phone', 'Device ID    Local Intrfce   Holdtme    Capability   Platform    Port ID'];
  if (!d.cdp) return '% CDP is not enabled';
  for (const n of Object.keys(d.ifaces).sort(ifaceSort)) {
    if (!net.up(d.name, n)) continue;
    const p = net.peer(d.name, n); if (!p) continue;
    const pd = net.devs[p.d]; if (pd.kind !== 'router' && pd.kind !== 'switch') continue;
    if (!pd.cdp) continue;
    const sp = s => { const t = ifType(s); return ({ GigabitEthernet: 'Gig', FastEthernet: 'Fas', Serial: 'Ser' }[t[0]] || t[1]) + ' ' + s.slice(t[0].length); };
    if (detail) {
      const mgmt = Object.values(pd.ifaces).find(i => i.ip != null);
      L.push('', `Device ID: ${pd.hostname}`, 'Entry address(es): ', mgmt ? `  IP address: ${n2ip(pd.ifaces[p.i].ip ?? mgmt.ip)}` : '', `Platform: cisco ${pd.model}, Capabilities: ${pd.kind === 'router' ? 'Router' : 'Switch'}`,
        `Interface: ${n},  Port ID (outgoing port): ${p.i}`, 'Holdtime: 171', '', 'Version :', 'Cisco IOS Software, Version 15.4', '-------------------------');
    } else L.push(`${pad(pd.hostname, 13)}${pad(sp(n), 16)}${pad(150 + Math.floor(Math.random() * 30), 11)}${pad(pd.kind === 'router' ? 'R' : 'S', 13)}${pad(pd.model.slice(0, 11), 12)}${sp(p.i)}`);
  }
  return L.filter(x => x !== '').join('\n');
}

export function showVersion(net, d) {
  return [`Cisco IOS Software, ${d.kind === 'router' ? 'ISR Software (X86_64_LINUX_IOSD-UNIVERSALK9-M)' : 'C2960 Software (C2960-LANBASEK9-M)'}, Version 15.4(3)M2, RELEASE SOFTWARE (fc2)`,
    'Technical Support: http://www.cisco.com/techsupport', 'Copyright (c) 1986-2015 by Cisco Systems, Inc.', '',
    `${d.hostname} uptime is 0 days, ${net.uptime().slice(0, 2)} hours, ${net.uptime().slice(3, 5)} minutes`, 'System image file is "flash:image.bin"', '',
    `cisco ${d.model} processor with 1048576K bytes of memory.`, `${Object.keys(d.ifaces).length} interfaces`, '', 'Configuration register is 0x2102'].join('\n');
}

export function dhcpBinding(net, d) {
  const L = ['IP address       Client-ID/              Lease expiration        Type', '                 Hardware address'];
  for (const b of d.dhcp.bindings) L.push(`${pad(n2ip(b.ip), 17)}${pad(b.mac, 24)}${pad('--', 24)}Automatic`);
  return L.join('\n');
}

export function portSecurity(net, d, n) {
  if (n) {
    const i = d.ifaces[n]; if (!i?.sw) return '';
    const s = i.sw.ps;
    return [`Port Security              : ${s.on ? 'Enabled' : 'Disabled'}`, `Port Status                : ${i.errdisabled ? 'Secure-shutdown' : s.on ? (net.up(d.name, n) ? 'Secure-up' : 'Secure-down') : 'Secure-down'}`,
      `Violation Mode             : ${s.violation[0].toUpperCase() + s.violation.slice(1)}`, 'Aging Time                 : 0 mins', `Maximum MAC Addresses      : ${s.max}`,
      `Total MAC Addresses        : ${s.macs.length}`, `Sticky MAC Addresses       : ${s.sticky ? s.macs.length : 0}`, `Last Source Address:Vlan   : ${s.macs[s.macs.length - 1] || '0000.0000.0000'}:${i.sw.access}`, `Security Violation Count   : ${s.violations || 0}`].join('\n');
  }
  const L = ['Secure Port    MaxSecureAddr    CurrentAddr    SecurityViolation    Security Action', '                  (Count)          (Count)          (Count)', '--------------------------------------------------------------------'];
  for (const [p, i] of Object.entries(d.ifaces)) if (i.sw?.ps.on) L.push(`${lpad(shortIf(p), 11)}${lpad(i.sw.ps.max, 15)}${lpad(i.sw.ps.macs.length, 15)}${lpad(i.sw.ps.violations || 0, 19)}         ${i.sw.ps.violation[0].toUpperCase() + i.sw.ps.violation.slice(1)}`);
  return L.join('\n');
}

export function etherchannelSummary(net, d) {
  const groups = {};
  for (const [n, i] of Object.entries(d.ifaces)) if (i.sw?.channel) (groups[i.sw.channel.group] ||= []).push(n);
  const L = ['Flags:  D - down        P - bundled in port-channel', '        I - stand-alone s - suspended', '        H - Hot-standby (LACP only)', '        R - Layer3      S - Layer2', '        U - in use      f - failed to allocate aggregator', '',
    `Number of channel-groups in use: ${Object.keys(groups).length}`, `Number of aggregators:           ${Object.keys(groups).length}`, '', 'Group  Port-channel  Protocol    Ports', '------+-------------+-----------+----------------------------------------------'];
  for (const [g, ports] of Object.entries(groups)) {
    const mode = d.ifaces[ports[0]].sw.channel.mode;
    const proto = ['active', 'passive'].includes(mode) ? 'LACP' : ['desirable', 'auto'].includes(mode) ? 'PAgP' : '-';
    const anyUp = ports.some(p => net.up(d.name, p));
    L.push(`${pad(g, 7)}${pad(`Po${g}(${anyUp ? 'SU' : 'SD'})`, 14)}${pad(proto, 12)}${ports.map(p => `${shortIf(p)}(${net.up(d.name, p) ? 'P' : 'D'})`).join(' ')}`);
  }
  return L.join('\n');
}

export function spanningTree(net, d) {
  const L = [];
  const sws = Object.values(net.devs).filter(x => x.kind === 'switch');
  for (const vid of Object.keys(d.vlans).map(Number).sort((a, b) => a - b)) {
    const bid = s => ((s.stpPri[vid] ?? 32768) + vid);
    const root = sws.filter(s => s.vlans[vid]).sort((a, b) => (bid(a) - bid(b)) || a.ifaces.Vlan1.mac.localeCompare(b.ifaces.Vlan1.mac))[0];
    const me = d.ifaces.Vlan1.mac;
    L.push(`VLAN${String(vid).padStart(4, '0')}`, `  Spanning tree enabled protocol ${d.stpMode === 'rapid-pvst' ? 'rstp' : 'ieee'}`,
      `  Root ID    Priority    ${bid(root)}`, `             Address     ${root.ifaces.Vlan1.mac}`, root === d ? '             This bridge is the root' : '', '             Hello Time  2 sec  Max Age 20 sec  Forward Delay 15 sec', '',
      `  Bridge ID  Priority    ${bid(d)}  (priority ${d.stpPri[vid] ?? 32768} sys-id-ext ${vid})`, `             Address     ${me}`, '', 'Interface        Role Sts Cost      Prio.Nbr Type', '---------------- ---- --- --------- -------- --------------------------------');
    for (const n of Object.keys(d.ifaces).filter(n => d.ifaces[n].sw && net.up(d.name, n)).sort(ifaceSort)) {
      const i = d.ifaces[n]; const op = net.opMode(d.name, n);
      if (!(op === 'trunk' ? net.allowed(i, vid) : i.sw.access === vid)) continue;
      const peerSw = net.peer(d.name, n) && net.devs[net.peer(d.name, n).d].kind === 'switch';
      const role = root === d ? 'Desg' : peerSw ? 'Root' : 'Desg';
      L.push(`${pad(shortIf(n), 17)}${pad(role, 5)}FWD ${pad(n.startsWith('Gig') ? 4 : 19, 10)}128.${Object.keys(d.ifaces).indexOf(n) + 1}   P2p`);
    }
    L.push('');
  }
  return L.filter((x, k) => x !== '' || L[k - 1] !== '').join('\n');
}
