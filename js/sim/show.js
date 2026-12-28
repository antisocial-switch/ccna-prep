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
    if (s.lacpPrio !== 32768) L.push(` lacp port-priority ${s.lacpPrio}`);
    if (s.lacpFast) L.push(' lacp rate fast');
    if (s.channel) L.push(` channel-group ${s.channel.group} mode ${s.channel.mode}`);
    if (s.portfast) L.push(d.l3 ? ' spanning-tree portfast edge' : ' spanning-tree portfast');
    if (s.bpdufilter) L.push(' spanning-tree bpdufilter enable');
    if (s.bpduguard) L.push(' spanning-tree bpduguard enable');
    if (s.guard) L.push(` spanning-tree guard ${s.guard}`);
    for (const [k, v] of Object.entries(s.mstPrio || {})) L.push(` spanning-tree mst ${k} port-priority ${v}`);
    for (const [k, v] of Object.entries(s.mstCost || {})) L.push(` spanning-tree mst ${k} cost ${v}`);
    if (s.stpPrio !== 128) L.push(` spanning-tree port-priority ${s.stpPrio}`);
    if (s.stpCost != null) L.push(` spanning-tree cost ${s.stpCost}`);
    for (const [k, v] of Object.entries(s.stpVlanCost || {})) L.push(` spanning-tree vlan ${k} cost ${v}`);
    for (const [k, v] of Object.entries(s.stpVlanPrio || {})) L.push(` spanning-tree vlan ${k} port-priority ${v}`);
    if (i.minLinks) L.push(` port-channel min-links ${i.minLinks}`);
    if (i.maxBundle) L.push(` lacp max-bundle ${i.maxBundle}`);
    if (i.shutdown) L.push(' shutdown');
    return L;
  }
  if (d.kind === 'switch' && !/^(Vlan|Loopback|Tunnel)/.test(n)) L.push(' no switchport');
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
  if (i.mtu) L.push(` ip mtu ${i.mtu}`);
  if (i.mss) L.push(` ip tcp adjust-mss ${i.mss}`);
  if (i.ntpBcast) L.push(' ntp broadcast');
  if (i.ntpBcastClient) L.push(' ntp broadcast client');
  if (i.hsrpVer === 2) L.push(' standby version 2');
  for (const g of i.fhrp || []) L.push(...fhrpConfig(g));
  if (i.tunnel) {
    const t = i.tunnel;
    if (t.src != null) L.push(` tunnel source ${typeof t.src === 'number' ? n2ip(t.src) : t.src}`);
    if (t.dst != null) L.push(` tunnel destination ${n2ip(t.dst)}`);
    if (t.mode && t.mode !== 'gre ip') L.push(` tunnel mode ${t.mode}`);
  }
  if (i.bw) L.push(` bandwidth ${i.bw}`);
  if (i.clockRate) L.push(` clock rate ${i.clockRate}`);
  const t = ifType(n)[0];
  if (d.kind === 'router' && !isSub(n) && (t === 'GigabitEthernet' || t === 'FastEthernet')) L.push(' duplex auto', ' speed auto');
  if (i.shutdown) L.push(' shutdown');
  return L;
}

function fhrpConfig(g) {
  const L = [];
  if (g.proto === 'hsrp') {
    const p = ` standby ${g.g}`;
    if (g.ip != null) L.push(`${p} ip ${n2ip(g.ip)}`);
    if (g.v6) L.push(`${p} ipv6 autoconfig`);
    if (g.timers) L.push(g.timers.msec ? `${p} timers msec ${g.timers.h} msec ${g.timers.d}` : `${p} timers ${g.timers.h} ${g.timers.d}`);
    if (g.pri !== 100) L.push(`${p} priority ${g.pri}`);
    if (g.preempt) L.push(`${p} preempt`);
    if (g.auth) L.push(g.auth.startsWith('md5:') ? `${p} authentication md5 key-string ${g.auth.slice(4)}` : `${p} authentication ${g.auth.replace(/^text:/, '')}`);
    for (const t of g.tracks) L.push(`${p} track ${t.obj} decrement ${t.dec}`);
  } else if (g.proto === 'vrrp' && g.v3) {
    L.push(` vrrp ${g.g} address-family ${g.af || 'ipv4'}`);
    if (g.ip != null) L.push(`  address ${n2ip(g.ip)} primary`);
    if (g.v6) L.push(`  address ${g.v6} primary`);
    if (g.pri !== 100) L.push(`  priority ${g.pri}`);
    for (const t of g.tracks) L.push(`  track ${t.obj} decrement ${t.dec}`);
    if (g.preempt === false) L.push('  no preempt');
  } else if (g.proto === 'vrrp') {
    const p = ` vrrp ${g.g}`;
    if (g.ip != null) L.push(`${p} ip ${n2ip(g.ip)}`);
    if (g.pri !== 100) L.push(`${p} priority ${g.pri}`);
    if (g.auth) L.push(`${p} authentication md5 key-string ${g.auth}`);
    for (const t of g.tracks) L.push(`${p} track ${t.obj} decrement ${t.dec}`);
  } else {
    const p = ` glbp ${g.g}`;
    if (g.ip != null) L.push(`${p} ip ${n2ip(g.ip)}`);
    if (g.v6) L.push(`${p} ipv6 ${g.v6}`);
    if (g.pri !== 100) L.push(`${p} priority ${g.pri}`);
    if (g.preempt) L.push(`${p} preempt`);
    if (g.weight != null && g.weight !== 100) L.push(`${p} weighting ${g.weight}${g.lower != null ? ' lower ' + g.lower : ''}${g.upper != null ? ' upper ' + g.upper : ''}`);
    for (const t of g.wtracks || []) L.push(`${p} weighting track ${t.obj} decrement ${t.dec}`);
    if (g.lb) L.push(`${p} load-balancing ${g.lb}`);
    if (g.auth) L.push(`${p} authentication md5 key-string ${g.auth}`);
  }
  return L;
}
const type9 = pw => '$9$' + type5(pw + '#9').slice(3).replace(/\$/g, '').padEnd(14, 'x').slice(0, 14) + '$' + type5(pw + '!9').slice(6);
const secretText = (alg, pw) => alg === 'scrypt' ? `secret 9 ${type9(pw)}` : alg === 'sha256' ? `secret 8 ${type9(pw).replace('$9$', '$8$')}` : `secret 5 ${type5(pw)}`;

export function runningConfig(net, d, saved) {
  const L = ['!', 'version 15.4', 'no service timestamps log datetime msec', 'no service timestamps debug datetime msec', d.servicePwEnc ? 'service password-encryption' : 'no service password-encryption', '!', `hostname ${d.hostname}`, '!'];
  if (d.pwMinLen != null) L.push(`security passwords min-length ${d.pwMinLen}`);
  if (d.enableSecret) L.push(`enable ${secretText(d.enableAlg, d.enableSecret)}`);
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
  for (const [u, x] of Object.entries(d.users)) L.push(`username ${u}${x.priv != null ? ' privilege ' + x.priv : ''} ${x.secret ? secretText(x.alg, x.secret) : pwLine(d, 'password', x.password)}`);
  if (d.loginBlock) L.push(`login block-for ${d.loginBlock}`);
  if (d.ipRouting && d.kind === 'switch') L.push('ip routing', '!');
  for (const [n, t] of Object.entries(d.tracks)) L.push(`track ${n} interface ${t.ifn} ${t.what || 'line-protocol'}`, '!');
  if (d.vrrpV3) L.push('fhrp version vrrp v3', '!');
  if (Object.keys(d.users).length) L.push('!');
  if (d.sshVer === 2) L.push('ip ssh version 2', '!');
  if (d.kind === 'switch') {
    L.push(`spanning-tree mode ${d.stpMode}`);
    if (d.pfDefault) L.push('spanning-tree portfast default');
    if (d.bpduGuardDefault) L.push('spanning-tree portfast bpduguard default');
    if (d.loopGuardDefault) L.push('spanning-tree loopguard default');
    for (const [v, p] of Object.entries(d.mstPri)) L.push(`spanning-tree mst ${v} priority ${p}`);
    for (const [v, p] of Object.entries(d.stpPri)) L.push(`spanning-tree vlan ${v} priority ${p}`);
    if (d.mst.name || d.mst.rev || Object.keys(d.mst.inst).length) { L.push('!', 'spanning-tree mst configuration'); if (d.mst.name) L.push(` name ${d.mst.name}`); if (d.mst.rev) L.push(` revision ${d.mst.rev}`); for (const [k, v] of Object.entries(d.mst.inst)) L.push(` instance ${k} vlan ${vlistText(v)}`); }
    if (d.lacpSysPri !== 32768) L.push(`lacp system-priority ${d.lacpSysPri}`);
    if (d.ecLoadBalance) L.push(`port-channel load-balance ${d.ecLoadBalance}`);
    L.push('!');
  }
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
  if (d.bgp) {
    const b = d.bgp;
    L.push(`router bgp ${b.asn}`);
    if (b.rid != null) L.push(` bgp router-id ${n2ip(b.rid)}`);
    L.push(' bgp log-neighbor-changes');
    if (b.noDefault) L.push(' no bgp default ipv4-unicast');
    for (const [ip, n] of Object.entries(b.nbrs)) { if (n.remoteAs != null) L.push(` neighbor ${ip} remote-as ${n.remoteAs}`); if (n.updateSource) L.push(` neighbor ${ip} update-source ${n.updateSource}`); if (n.multihop) L.push(` neighbor ${ip} ebgp-multihop ${n.multihop}`); if (n.shutdown) L.push(` neighbor ${ip} shutdown`); }
    L.push(' !', ' address-family ipv4');
    for (const nw of b.networks) L.push(`  network ${n2ip(nw.net)} mask ${n2ip(lenToMask(nw.len))}`);
    for (const ag of b.aggregates) L.push(`  aggregate-address ${n2ip(ag.net)} ${n2ip(lenToMask(ag.len))}${ag.asSet ? ' as-set' : ''}${ag.summaryOnly ? ' summary-only' : ''}`);
    for (const [ip, n] of Object.entries(b.nbrs)) { if (b.noDefault && n.activate) L.push(`  neighbor ${ip} activate`); if (n.defaultOrig) L.push(`  neighbor ${ip} default-originate`); if (n.nhSelf) L.push(`  neighbor ${ip} next-hop-self`); }
    L.push(' exit-address-family', '!');
  }
  for (const p of Object.values(d.nat.pools)) L.push(`ip nat pool ${p.name} ${n2ip(p.start)} ${n2ip(p.end)} netmask ${n2ip(p.mask)}`);
  for (const r of d.nat.rules) {
    if (r.type === 'dynamic') L.push(`ip nat inside source list ${r.acl} ${r.iface ? 'interface ' + r.iface : 'pool ' + r.pool}${r.overload ? ' overload' : ''}`);
    else if (r.proto) L.push(`ip nat inside source static ${r.proto} ${n2ip(r.local)} ${r.lport} ${n2ip(r.global)} ${r.gport}`);
    else L.push(`ip nat inside source static ${n2ip(r.local)} ${n2ip(r.global)}`);
  }
  if (d.kind === 'router') L.push('ip classless');
  if (d.tz) L.push(`clock timezone ${d.tz}`);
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
  if (lv.logoutWarning != null) L.push(` logout-warning ${lv.logoutWarning}`);
  if (lv.absTimeout != null) L.push(` absolute-timeout ${lv.absTimeout}`);
  if (lv.password) L.push(' ' + pwLine(d, 'password', lv.password));
  if (lv.login) L.push(lv.login === 'local' ? ' login local' : ' login');
  if (lv.transport) L.push(` transport input ${lv.transport.join(' ')}`);
  L.push('!');
  if (d.ntpMaster != null) L.push(`ntp master ${d.ntpMaster}`);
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
  if (t === 'Tunnel') L.push(tunnelInterface(net, d, n));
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
  if (filter) table = table.filter(r => (filter === 'connected' && (r.code === 'C' || r.code === 'L')) || (filter === 'static' && r.code.startsWith('S')) || (filter === 'ospf' && r.code.startsWith('O')) || (filter === 'bgp' && r.code === 'B'));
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
    if (r.hops[0]?.ifn === 'Null0' || (r.hops[0]?.nh == null)) return `${head}${pfx} is directly connected, ${r.hops[0].ifn}`;
    const via = r.hops.map((h, k) => `${k ? pad('', indent + pfx.length + 1) : ''}[${r.ad}/${r.metric}] via ${n2ip(h.nh)}${code.startsWith('O') ? `, ${up}, ${h.ifn}` : code === 'B' ? `, ${up}` : ''}`);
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
  return `Routing entry for ${n2ip(r.net)}/${r.len}\n  Known via "${r.code.startsWith('O') ? 'ospf' : r.code.startsWith('S') ? 'static' : r.code === 'B' ? 'bgp' : 'connected'}", distance ${r.ad}, metric ${r.metric}\n  Routing Descriptor Blocks:\n${r.hops.map(h => `  * ${h.nh != null ? n2ip(h.nh) : 'directly connected'}, via ${h.ifn}`).join('\n')}`;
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
  const areas = new Set(Object.values(c?.ifs || {}).map(x => x.area));
  return [` Routing Process "ospf ${d.ospf.pid}" with ID ${c?.rid != null ? n2ip(c.rid) : '0.0.0.0'}`, ' Supports only single TOS(TOS0) routes', ' Supports opaque LSA',
    d.ospf.defaultOrig ? ' It is an autonomous system boundary router' : '', ' SPF schedule delay 5 secs, Hold time between two SPFs 10 secs',
    areas.size > 1 ? ' It is an area border router' : '', ` Number of areas in this router is ${areas.size || 1}. ${areas.size || 1} normal 0 stub 0 nssa`, ' External flood list length 0', `  Reference bandwidth unit is ${d.ospf.refBw} mbps`,
    ...[...(areas.size ? areas : new Set(['0']))].sort((a, b) => a - b).flatMap(a => [a === '0' ? '    Area BACKBONE(0)' : `    Area ${a}`, `        Number of interfaces in this area is ${Object.values(c?.ifs || {}).filter(x => x.area === a).length}`, '        Area has no authentication', '        SPF algorithm executed 4 times'])].filter(Boolean).join('\n');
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


// ---------- spanning tree ----------
const STP_HDR = ['Interface           Role Sts Cost      Prio.Nbr Type', '------------------- ---- --- --------- -------- --------------------------------'];
function stpPortLines(net, d, info, mst) {
  const L = [];
  for (const p of Object.values(info.ports).sort((a, b) => ifaceSort(a.name, b.name))) {
    const type = (p.edge ? 'P2p Edge' : 'P2p') + (p.note ? ' *ROOT_Inc' : '');
    L.push(`${pad(shortIf(p.name), 20)}${pad(p.role, 5)}${pad(p.sts, 4)}${pad(p.cost, 10)}${pad(`${p.prio}.${p.num}`, 9)}${type}`);
  }
  return L;
}
export function spanningTree(net, d, onlyVid) {
  if (d.stpMode === 'mst') return spanningTreeMst(net, d);
  const L = [];
  const proto = d.stpMode === 'rapid-pvst' ? 'rstp' : 'ieee';
  for (const vid of Object.keys(d.vlans).map(Number).filter(v => v < 1002).sort((a, b) => a - b)) {
    if (onlyVid != null && vid !== onlyVid) continue;
    const info = net.stpFor(d.name, vid);
    if (!info || !Object.keys(info.ports).length) { if (onlyVid != null) L.push(`Spanning tree instance(s) for vlan ${vid} does not exist.`); continue; }
    const r = info.rootBid, me = info.bid, isRoot = info.root === d.name;
    L.push(`VLAN${String(vid).padStart(4, '0')}`, `  Spanning tree enabled protocol ${proto}`,
      `  Root ID    Priority    ${r.pri}`, `             Address     ${r.mac}`);
    if (isRoot) L.push('             This bridge is the root');
    else L.push(`             Cost        ${info.cost}`, `             Port        ${info.ports[info.rootPort]?.num ?? 0} (${info.rootPort})`);
    L.push('             Hello Time   2 sec  Max Age 20 sec  Forward Delay 15 sec', '',
      `  Bridge ID  Priority    ${me.pri}  (priority ${me.base} sys-id-ext ${vid})`, `             Address     ${me.mac}`,
      '             Hello Time   2 sec  Max Age 20 sec  Forward Delay 15 sec', '             Aging Time  300 sec', '', ...STP_HDR, ...stpPortLines(net, d, info), '');
  }
  return L.join('\n');
}
export function spanningTreeRoot(net, d) {
  const L = ['                                        Root    Hello Max Fwd', 'Vlan                   Root ID          Cost    Time  Age Dly  Root Port', '---------------- -------------------- --------- ----- --- ---  ------------'];
  for (const vid of Object.keys(d.vlans).map(Number).filter(v => v < 1002).sort((a, b) => a - b)) {
    const info = net.stpFor(d.name, vid); if (!info || !Object.keys(info.ports).length) continue;
    const name = d.stpMode === 'mst' ? 'MST' + net.stpKey(d, vid).slice(1).padStart(4, '0') : 'VLAN' + String(vid).padStart(4, '0');
    L.push(`${pad(name, 17)}${pad(`${info.rootBid.pri} ${info.rootBid.mac}`, 21)}${lpad(info.cost, 9)}${lpad(2, 6)}${lpad(20, 4)}${lpad(15, 4)}  ${info.rootPort ? shortIf(info.rootPort) : ''}`);
  }
  return L.join('\n');
}
export function spanningTreeSummary(net, d) {
  const L = [`Switch is in ${d.stpMode} mode`, `Root bridge for: ${Object.keys(d.vlans).map(Number).filter(v => v < 1002 && net.stpFor(d.name, v)?.root === d.name).map(v => d.stpMode === 'mst' ? 'MST' + net.stpKey(d, v).slice(1).padStart(4, '0') : 'VLAN' + String(v).padStart(4, '0')).filter((x, k, a) => a.indexOf(x) === k).join(', ') || 'none'}`,
    `Extended system ID                      is enabled`, `Portfast Default                        is ${d.pfDefault ? 'enabled' : 'disabled'}`, `PortFast BPDU Guard Default             is ${d.bpduGuardDefault ? 'enabled' : 'disabled'}`,
    `Portfast BPDU Filter Default            is disabled`, `Loopguard Default                       is ${d.loopGuardDefault ? 'enabled' : 'disabled'}`, 'EtherChannel misconfig guard            is enabled', `Pathcost method used                    is ${d.stpMode === 'mst' ? 'long' : 'short'}`];
  return L.join('\n');
}
export function mstConfig(net, d) {
  const m = d.mst, L = [`Name      [${m.name}]`, `Revision  ${m.rev}     Instances configured ${Object.keys(m.inst).length + 1}`, '', 'Instance  Vlans mapped', '--------  ---------------------------------------------------------------------'];
  const mapped = new Set(Object.values(m.inst).flat());
  const rest = []; for (let v = 1; v <= 4094; v++) if (!mapped.has(v)) rest.push(v);
  L.push(`0         ${vlistText(rest)}`);
  for (const [k, v] of Object.entries(m.inst)) L.push(`${pad(k, 10)}${vlistText(v)}`);
  L.push('-------------------------------------------------------------------------------');
  return L.join('\n');
}
export function spanningTreeMst(net, d, only) {
  if (d.stpMode !== 'mst') return '% Switch is not in mst mode';
  const L = [];
  const insts = [0, ...Object.keys(d.mst.inst).map(Number)];
  for (const k of insts) {
    if (only != null && k !== only) continue;
    const info = net.stp('m' + k)[d.name]; if (!info) continue;
    const vl = net.stpVlans(d, 'm' + k);
    L.push('', `##### MST${k}    vlans mapped:   ${vlistText(vl)}`, `Bridge        address ${info.bid.mac}  priority      ${info.bid.pri} (${info.bid.base} sysid ${k})`,
      info.root === d.name ? 'Root          this switch for ' + (k === 0 ? 'the CIST' : `MST${k}`) : `Root          address ${info.rootBid.mac}  priority      ${info.rootBid.pri} (${info.rootBid.base} sysid ${k})`);
    if (info.root !== d.name) L.push(`              port    ${shortIf(info.rootPort || '')}          cost          ${info.cost}`);
    L.push('', ...STP_HDR, ...stpPortLines(net, d, info));
  }
  return L.join('\n');
}
export function inconsistentPorts(net, d) {
  const L = ['Name                 Interface                Inconsistency', '-------------------- ------------------------ ------------------'];
  let n = 0;
  for (const vid of Object.keys(d.vlans).map(Number).filter(v => v < 1002)) {
    const info = net.stpFor(d.name, vid); if (!info) continue;
    for (const p of Object.values(info.ports)) if (p.note) { n++; L.push(`${pad('VLAN' + String(vid).padStart(4, '0'), 21)}${pad(p.name, 25)}Root Inconsistent`); }
  }
  L.push('', `Number of inconsistent ports (segments) in the system : ${n}`);
  return L.join('\n');
}

// ---------- EtherChannel / LACP ----------
export function etherchannelSummary(net, d) {
  const groups = {};
  for (const [n, i] of Object.entries(d.ifaces)) if (i.sw?.channel) (groups[i.sw.channel.group] ||= []).push(n);
  const L = ['Flags:  D - down        P - bundled in port-channel', '        I - stand-alone s - suspended', '        H - Hot-standby (LACP only)', '        R - Layer3      S - Layer2', '        U - in use      f - failed to allocate aggregator', '',
    '        M - not in use, minimum links not met', '        u - unsuitable for bundling', '        w - waiting to be aggregated', '        d - default port', '',
    `Number of channel-groups in use: ${Object.keys(groups).length}`, `Number of aggregators:           ${Object.keys(groups).length}`, '', 'Group  Port-channel  Protocol    Ports', '------+-------------+-----------+-----------------------------------------------'];
  for (const [g, ports] of Object.entries(groups)) {
    const mode = d.ifaces[ports[0]].sw.channel.mode;
    const proto = ['active', 'passive'].includes(mode) ? 'LACP' : ['desirable', 'auto'].includes(mode) ? 'PAgP' : '-';
    const po = 'Port-channel' + g, up = net.up(d.name, po);
    const nb = ports.filter(p => net.bundle(d.name, p) === 'P').length;
    const flag = up ? 'SU' : nb > 0 && nb < (d.ifaces[po]?.minLinks || 1) ? 'SM' : 'SD';
    L.push(`${pad(g, 7)}${pad(`Po${g}(${flag})`, 14)}${pad(proto, 12)}${ports.sort(ifaceSort).map(p => `${shortIf(p)}(${net.bundle(d.name, p) === 'D' ? 'D' : net.bundle(d.name, p)})`).join(' ')}`);
  }
  return L.join('\n');
}
export function etherchannelLoadBalance(net, d) {
  const m = d.ecLoadBalance || (d.l3 ? 'src-dst-ip' : 'src-mac');
  return ['EtherChannel Load-Balancing Configuration:', `        ${m}`, '', 'EtherChannel Load-Balancing Addresses Used Per-Protocol:',
    `Non-IP: ${m.includes('ip') || m.includes('port') ? 'Source XOR Destination MAC address' : m.startsWith('dst') ? 'Destination MAC address' : 'Source MAC address'}`,
    `  IPv4: ${m.includes('dst') && m.includes('src') ? 'Source XOR Destination IP address' : m.startsWith('dst') ? 'Destination IP address' : m.includes('ip') ? 'Source IP address' : 'Source MAC address'}`].join('\n');
}
export function lacpSysId(net, d) { return `${d.lacpSysPri}, ${d.ifaces.Vlan1?.mac}`; }
export function lacpNeighbor(net, d) {
  const L = ['Flags:  S - Device is requesting Slow LACPDUs', '        F - Device is requesting Fast LACPDUs', '        A - Device is in Active mode       P - Device is in Passive mode', ''];
  const groups = {};
  for (const [n, i] of Object.entries(d.ifaces)) if (['active', 'passive'].includes(i.sw?.channel?.mode)) (groups[i.sw.channel.group] ||= []).push(n);
  for (const [g, ports] of Object.entries(groups)) {
    L.push(`Channel group ${g} neighbors`, '', '                  LACP port                        Admin  Oper   Port    Port', 'Port      Flags   Priority  Dev ID          Age    key    Key    Number  State');
    for (const n of ports.sort(ifaceSort)) {
      const p = net.peer(d.name, n); if (!p || !net.up(d.name, n)) continue;
      const pd = net.devs[p.d], pi = pd.ifaces[p.i];
      L.push(`${pad(shortIf(n), 10)}${pad((pi.sw?.lacpFast ? 'F' : 'S') + (pi.sw?.channel?.mode === 'active' ? 'A' : 'P'), 8)}${pad(pi.sw?.lacpPrio ?? 32768, 10)}${pad(pd.ifaces.Vlan1?.mac || '', 16)}${pad('1s', 7)}0x0    0x${(pi.sw?.channel?.group ?? 0).toString(16)}    0x${(Object.keys(pd.ifaces).indexOf(p.i) + 1).toString(16).padEnd(6)}0x3D`);
    }
    L.push('');
  }
  return L.join('\n');
}

// ---------- first-hop redundancy ----------
const vipText = g => g.ip != null ? n2ip(g.ip) : g.v6 ? (typeof g.v6 === 'string' ? g.v6.toUpperCase() : 'FE80::5:73FF:FEA0:' + g.g.toString(16).padStart(2, '0').toUpperCase()) : 'unknown';
function fhrpEntries(net, d, proto) {
  const out = [];
  for (const n of Object.keys(d.ifaces).sort(ifaceSort)) for (const g of d.ifaces[n].fhrp || []) if (g.proto === proto) out.push({ n, g, i: d.ifaces[n], r: net.fhrpRole(d.name, n, g) });
  return out;
}
const vName = n => shortIf(n).replace(/^Vl/, 'Vl');
function hsrpState(e) { if (!e.r) return 'Init'; return e.r.owner ? 'Active' : e.r.standbyMe ? 'Standby' : 'Listen'; }
export function standbyBrief(net, d) {
  const L = ['                     P indicates configured to preempt.', '                     |', 'Interface   Grp  Pri P State   Active          Standby         Virtual IP'];
  for (const e of fhrpEntries(net, d, 'hsrp')) {
    const r = e.r, st = hsrpState(e);
    const act = !r ? 'unknown' : r.owner ? 'local' : n2ip(r.active.ip);
    const sby = !r ? 'unknown' : r.standbyMe ? 'local' : r.standby ? n2ip(r.standby.ip) : 'unknown';
    L.push(`${pad(vName(e.n), 12)}${pad(e.g.g, 5)}${lpad(r?.pri ?? e.g.pri, 3)} ${e.g.preempt ? 'P' : ' '} ${pad(st, 8)}${pad(act, 16)}${pad(sby, 16)}${r?.vip != null ? n2ip(r.vip) : vipText(e.g)}`);
  }
  return L.join('\n');
}
export function standby(net, d) {
  const L = [];
  for (const e of fhrpEntries(net, d, 'hsrp')) {
    const r = e.r, g = e.g, v2 = e.i.hsrpVer === 2;
    const vmac = v2 ? `0000.0c9f.f${g.g.toString(16).padStart(3, '0')}` : `0000.0c07.ac${g.g.toString(16).padStart(2, '0')}`;
    L.push(`${e.n} - Group ${g.g}${v2 ? ' (version 2)' : ''}`, `  State is ${hsrpState(e)}`, `  Virtual IP address is ${r?.vip != null ? n2ip(r.vip) : vipText(g)}`,
      `  Active virtual MAC address is ${r ? vmac : 'unknown'}${r?.owner ? ' (MAC In Use)' : ''}`, `    Local virtual MAC address is ${vmac} (v${v2 ? 2 : 1} default)`,
      g.timers ? (g.timers.msec ? `  Hello time ${g.timers.h} msec, hold time ${g.timers.d} msec` : `  Hello time ${g.timers.h} sec, hold time ${g.timers.d} sec`) : '  Hello time 3 sec, hold time 10 sec');
    if (g.auth) L.push(g.auth.startsWith('md5:') ? '  Authentication MD5, key-string' : `  Authentication text, string "${g.auth.replace(/^text:/, '')}"`);
    L.push(`  Preemption ${g.preempt ? 'enabled' : 'disabled'}`, `  Active router is ${!r ? 'unknown' : r.owner ? 'local' : n2ip(r.active.ip)}`,
      `  Standby router is ${!r ? 'unknown' : r.standbyMe ? 'local' : r.standby ? `${n2ip(r.standby.ip)}, priority ${r.standby.pri} (expires in 9.312 sec)` : 'unknown'}`,
      `  Priority ${r?.pri ?? g.pri} (configured ${g.pri})`);
    for (const t of g.tracks) L.push(`    Track object ${t.obj} state ${net.trackUp(d, t.obj) ? 'Up' : 'Down'} decrement ${t.dec}`);
    L.push(`  Group name is "hsrp-${vName(e.n)}-${g.g}" (default)`);
  }
  return L.join('\n');
}
export function vrrpBrief(net, d) {
  const L = ['  Interface          Grp  A-F Pri  Time Own Pre State   Master addr/Group addr'];
  for (const e of fhrpEntries(net, d, 'vrrp')) {
    const r = e.r, st = !r ? 'INIT' : r.owner ? 'MASTER' : 'BACKUP';
    L.push(`  ${pad(vName(e.n), 19)}${lpad(e.g.g, 3)} ${pad(e.g.af === 'ipv6' || (e.g.ip == null && e.g.v6) ? 'IPv6' : 'IPv4', 4)}${lpad(r?.pri ?? e.g.pri, 4)}  ${pad(r?.owner ? 0 : 3609, 5)}${pad(r?.pri === 255 ? 'Y' : 'N', 4)}${pad(e.g.preempt !== false ? 'Y' : 'N', 4)}${pad(st, 8)}${r ? (r.owner ? n2ip(e.i.ip) + '(local)' : n2ip(r.active.ip)) : ''} ${r?.vip != null ? n2ip(r.vip) : vipText(e.g)}`);
  }
  return L.join('\n');
}
export function vrrp(net, d) {
  const L = [];
  for (const e of fhrpEntries(net, d, 'vrrp')) {
    const r = e.r, g = e.g;
    L.push('', `${e.n} - Group ${g.g} - Address-Family ${g.af === 'ipv6' ? 'IPv6' : 'IPv4'}`, `  State is ${!r ? 'INIT' : r.owner ? 'MASTER' : 'BACKUP'}`, `  State duration 2 mins 14.212 secs`,
      `  Virtual IP address is ${r?.vip != null ? n2ip(r.vip) : vipText(g)}`, `  Virtual MAC address is 0000.5E00.01${g.g.toString(16).padStart(2, '0').toUpperCase()}`, '  Advertise time 1000 milli-sec',
      `  Preemption ${g.preempt !== false ? 'enabled' : 'disabled'}`, `  Priority is ${r?.pri ?? g.pri}`);
    for (const t of g.tracks) L.push(`    Track object ${t.obj} state ${net.trackUp(d, t.obj) ? 'UP' : 'DOWN'} decrement ${t.dec}`);
    L.push(`  Master Router is ${!r ? 'unknown' : r.owner ? n2ip(e.i.ip) + ' (local)' : n2ip(r.active.ip)}, priority is ${r ? r.members.find(m => m.ip === r.active.ip)?.pri ?? '' : ''}`, '  Master Advertisement interval is 1000 msec (expires in 3069 msec)', '  Master Down interval is unknown');
  }
  return L.join('\n');
}
export function glbpBrief(net, d) {
  const L = ['Interface   Grp  Fwd Pri State    Address         Active router   Standby router'];
  for (const e of fhrpEntries(net, d, 'glbp')) {
    const r = e.r, g = e.g;
    const st = !r ? 'Init' : r.owner ? 'Active' : r.standbyMe ? 'Standby' : 'Listen';
    L.push(`${pad(vName(e.n), 12)}${pad(g.g, 5)}${pad('-', 4)}${lpad(r?.pri ?? g.pri, 3)} ${pad(st, 9)}${pad(r?.vip != null ? n2ip(r.vip) : vipText(g), 16)}${pad(!r ? 'unknown' : r.owner ? 'local' : n2ip(r.active.ip), 16)}${!r ? 'unknown' : r.standbyMe ? 'local' : r.standby ? n2ip(r.standby.ip) : 'unknown'}`);
    if (!r) continue;
    r.members.forEach((m, k) => {
      const mine = m.dev === d.name;
      const fst = mine ? (r.avf ? 'Active' : 'Listen') : 'Listen';
      L.push(`${pad(vName(e.n), 12)}${pad(g.g, 5)}${pad(k + 1, 4)}${lpad('-', 3)} ${pad(fst, 9)}${pad(`0007.b400.${g.g.toString(16).padStart(2, '0')}${String(k + 1).padStart(2, '0')}`, 16)}${pad(mine ? 'local' : n2ip(m.ip), 16)}${'-'}`);
    });
  }
  return L.join('\n');
}
export function glbp(net, d) {
  const L = [];
  for (const e of fhrpEntries(net, d, 'glbp')) {
    const r = e.r, g = e.g;
    L.push(`${e.n} - Group ${g.g}`, `  State is ${!r ? 'Init' : r.owner ? 'Active' : r.standbyMe ? 'Standby' : 'Listen'}`, `  Virtual IP address is ${r?.vip != null ? n2ip(r.vip) : vipText(g)}`, '  Hello time 3 sec, hold time 10 sec',
      g.auth ? '  Authentication MD5, key-string' : '', `  Preemption ${g.preempt ? 'enabled' : 'disabled'}, min delay 0 sec`, `  Active is ${!r ? 'unknown' : r.owner ? 'local' : n2ip(r.active.ip)}`,
      `  Standby is ${!r ? 'unknown' : r.standbyMe ? 'local' : r.standby ? `${n2ip(r.standby.ip)}, priority ${r.standby.pri}` : 'unknown'}`, `  Priority ${r?.pri ?? g.pri} (${g.pri === 100 ? 'default' : 'configured'})`,
      `  Weighting ${r?.weight ?? g.weight ?? 100} (configured ${g.weight ?? 100}), thresholds: lower ${g.lower ?? 1}, upper ${g.upper ?? g.weight ?? 100}`);
    for (const t of g.wtracks || []) L.push(`    Track object ${t.obj} state ${net.trackUp(d, t.obj) ? 'Up' : 'Down'} decrement ${t.dec}`);
    L.push(`  Load balancing: ${g.lb || 'round-robin'}`, `  Group members:`);
    for (const m of r?.members || []) L.push(`    ${pad(m.dev === d.name ? '(local)' : '', 8)}${n2ip(m.ip)}`);
    L.push(`  There are ${r?.members.length ?? 0} forwarders (${(r?.members.length ?? 0)} active)`);
    (r?.members || []).forEach((m, k) => L.push(`  Forwarder ${k + 1}`, `    State is ${m.dev === d.name ? (r.avf ? 'Active' : 'Listen') : 'Listen'}`, `    MAC address is 0007.b400.${g.g.toString(16).padStart(2, '0')}${String(k + 1).padStart(2, '0')} (${m.dev === d.name ? 'default' : 'learnt'})`, `    Owner ID is ${n2ip(m.ip)}`));
  }
  return L.filter(x => x !== '').join('\n');
}
export function showTrack(net, d) {
  const L = [];
  for (const [n, t] of Object.entries(d.tracks)) {
    const up = net.trackUp(d, Number(n));
    L.push(`Track ${n}`, `  Interface ${t.ifn} ${t.what || 'line-protocol'}`, `  ${t.what === 'ip routing' ? 'IP routing' : 'Line protocol'} is ${up ? 'Up' : 'Down'}`, '    1 change, last change 00:03:12');
    const by = [];
    for (const [ifn, i] of Object.entries(d.ifaces)) for (const g of i.fhrp || []) if ([...(g.tracks || []), ...(g.wtracks || [])].some(x => x.obj === Number(n))) by.push(`  ${g.proto.toUpperCase()} ${shortIf(ifn)} ${g.g}`);
    if (by.length) L.push('  Tracked by:', ...by.map(x => '  ' + x));
  }
  return L.join('\n');
}

// ---------- BGP ----------
export function bgpSummary(net, d) {
  const b = d.bgp, c = net.c.bgp[d.name];
  if (!b) return '% BGP not active';
  const rid = c ? n2ip(c.rid) : '0.0.0.0';
  const tbl = c ? Object.values(c.table).flat() : [];
  const L = [`BGP router identifier ${rid}, local AS number ${b.asn}`, 'BGP table version is 8, main routing table version 8', `${Object.keys(c?.table || {}).length} network entries using ${Object.keys(c?.table || {}).length * 240} bytes of memory`, `${tbl.length} path entries using ${tbl.length * 136} bytes of memory`, '',
    'Neighbor        V           AS MsgRcvd MsgSent   TblVer  InQ OutQ Up/Down  State/PfxRcd'];
  for (const [ip, n] of Object.entries(b.nbrs)) {
    const st = c?.nbrs[ip];
    L.push(`${pad(ip, 16)}4 ${lpad(n.remoteAs ?? '?', 12)}${lpad(st?.up ? 12 : 0, 8)}${lpad(st?.up ? 12 : 0, 8)}${lpad(st?.up ? 8 : 1, 9)}    0    0 ${pad(st?.up ? '00:04:21' : 'never', 9)}${st?.up ? st.pfx : st?.state || 'Idle'}`);
  }
  return L.join('\n');
}
export function bgpTable(net, d) {
  const b = d.bgp, c = net.c.bgp[d.name];
  if (!b) return '% BGP not active';
  const L = [`BGP table version is 8, local router ID is ${n2ip(c?.rid ?? 0)}`, 'Status codes: s suppressed, d damped, h history, * valid, > best, i - internal,', '              r RIB-failure, S Stale, m multipath, b backup-path, f RT-Filter,', '              x best-external, a additional-path, c RIB-compressed,', 'Origin codes: i - IGP, e - EGP, ? - incomplete', 'RPKI validation codes: V valid, I invalid, N Not found', '',
    '     Network          Next Hop            Metric LocPrf Weight Path'];
  const keys = Object.keys(c?.table || {}).sort((x, y) => { const [a1, a2] = x.split('/').map(Number), [b1, b2] = y.split('/').map(Number); return (a1 - b1) || (a2 - b2); });
  const supp = p => b.aggregates.some(a => a.summaryOnly && p.from == null && !p.agg && p.len > a.len && netOf(p.net, lenToMask(a.len)) === a.net && c.table[a.net + '/' + a.len]);
  for (const k of keys) {
    c.table[k].forEach((p, idx) => {
      const flag = (supp(p) ? 's' : '*') + (p.best ? '>' : ' ') + (p.ebgp === false && p.from != null ? 'i' : ' ');
      const net = idx === 0 ? `${n2ip(p.net)}/${p.len}` : '';
      L.push(` ${flag} ${pad(net, 17)}${pad(p.from == null ? '0.0.0.0' : n2ip(p.nh), 20)}${lpad(0, 6)}${lpad(p.from != null && !p.ebgp ? 100 : '', 7)}${lpad(p.weight, 7)} ${[...p.asPath, 'i'].join(' ')}`);
    });
  }
  return L.join('\n');
}
export function bgpNeighbors(net, d) {
  const b = d.bgp, c = net.c.bgp[d.name];
  if (!b) return '% BGP not active';
  const L = [];
  for (const [ip, n] of Object.entries(b.nbrs)) {
    const st = c?.nbrs[ip];
    L.push(`BGP neighbor is ${ip},  remote AS ${n.remoteAs}, ${n.remoteAs === b.asn ? 'internal' : 'external'} link`, `  BGP version 4, remote router ID ${st?.up ? n2ip(st.peerRid) : '0.0.0.0'}`,
      `  BGP state = ${st?.state || 'Idle'}${st?.up ? ', up for 00:04:21' : ''}`, '  Last read 00:00:21, last write 00:00:14, hold time is 180, keepalive interval is 60 seconds');
    if (st?.up) L.push(`  Prefixes received: ${st.pfx}`, `  Local host: ${n2ip(st.local)}, Local port: 179`, `  Foreign host: ${ip}, Foreign port: 40871`);
    if (n.defaultOrig) L.push('  Default information originate, default sent');
    L.push('');
  }
  return L.join('\n');
}

// ---------- NTP ----------
export function ntpStatus(net, d) {
  const s = net.ntp()[d.name];
  if (!s) return 'Clock is unsynchronized, stratum 16, no reference clock\nnominal freq is 250.0000 Hz, actual freq is 250.0000 Hz, precision is 2**10\nntp uptime is 3600 (1/100 of seconds), resolution is 4000';
  return `Clock is synchronized, stratum ${s.stratum}, reference is ${s.how === 'master' ? '127.127.1.1' : n2ip(s.ref)}\nnominal freq is 250.0000 Hz, actual freq is 250.0000 Hz, precision is 2**10\nntp uptime is 3600 (1/100 of seconds), resolution is 4000\nreference time is E3A1B2C4.5A1CAC08 (${new Date().toUTCString()})\nclock offset is 0.0000 msec, root delay is ${s.how === 'master' ? '0.00' : '1.21'} msec\nloopfilter state is 'CTRL' (Normal Controlled Loop), drift is 0.000000000 s/s\nsystem poll interval is 64, last update was 14 sec ago.`;
}
export function ntpAssociations(net, d) {
  const s = net.ntp()[d.name];
  const L = ['  address         ref clock       st   when   poll reach  delay  offset   disp'];
  if (d.ntpMaster != null) L.push(`*~127.127.1.1     .LOCL.          ${lpad(d.ntpMaster - 1, 2)}     12     16   377  0.000   0.000  1.204`);
  for (const srv of d.ntp) {
    const ok = s && s.how === 'server' && s.ref === srv;
    const o = Object.values(net.devs).find(x => net.ownsIp(x, srv)), os = o && net.ntp()[o.name];
    L.push(`${ok ? '*~' : ' ~'}${pad(n2ip(srv), 16)}${pad(os ? (os.how === 'master' ? '127.127.1.1' : n2ip(os.ref)) : '.INIT.', 16)}${lpad(os ? os.stratum : 16, 2)}     ${ok ? '41' : ' -'}     64   ${ok ? '377' : '  0'}  1.198  -0.512  0.940`);
  }
  if (s?.how === 'broadcast') L.push(`*~${pad(n2ip(s.ref), 16)}${pad('127.127.1.1', 16)}${lpad(s.stratum - 1, 2)}     22     64   377  0.000   0.000  0.941`);
  L.push(' * sys.peer, # selected, + candidate, - outlyer, x falseticker, ~ configured');
  return L.join('\n');
}

// ---------- tunnels ----------
export function tunnelInterface(net, d, n) {
  const i = d.ifaces[n], t = i.tunnel || {};
  const src = net.tunnelSrcIp(d, i);
  return [`  Tunnel source ${src != null ? n2ip(src) : 'UNKNOWN'}${typeof t.src === 'string' ? ` (${t.src})` : ''}, destination ${t.dst != null ? n2ip(t.dst) : 'UNKNOWN'}`,
    `  Tunnel protocol/transport ${(t.mode || 'gre ip').toUpperCase().replace('GRE IP', 'GRE/IP')}`, '    Key disabled, sequencing disabled', '    Checksumming of packets disabled', '  Tunnel TTL 255, Fast tunneling enabled',
    `  Tunnel transport MTU 1476 bytes`, '  Tunnel transmit bandwidth 8000 (kbps)', '  Tunnel receive bandwidth 8000 (kbps)'].join('\n');
}
