// PC / server command prompt (Packet Tracer style)
import { isIp, ip2n, n2ip, maskLen } from './ip.js';
import { Session } from './cli.js';

const CMDS = ['arp', 'dhcp', 'ftp', 'help', 'http', 'ipconfig', 'ping', 'ssh', 'telnet', 'tracert'];

// not Packet Tracer output: a nudge for people who try router or switch commands on a PC
const SET_IP = 'Tip: on a PC, set the address, mask and gateway together on one line:\n  ipconfig <ip address> <subnet mask> <default gateway>';

export class PcSession {
  constructor(net, devName) { this.net = net; this.dname = devName; this.child = null; this.pending = null; this.history = []; }
  get dev() { return this.net.devs[this.dname]; }
  get nic() { return this.dev.ifaces[Object.keys(this.dev.ifaces)[0]]; }
  promptText() { if (this.child) return this.child.promptText(); return 'C:\\>'; }
  masked() { return this.child ? this.child.masked() : false; }
  helpText(line) { if (this.child) return this.child.helpText(line); return 'Available commands: ' + CMDS.join(', ') + '\n(type a command with no arguments for usage)'; }
  completeLine(line) {
    if (this.child) return this.child.completeLine(line);
    const w = line.trim().toLowerCase(); if (!w || /\s/.test(line.trim())) return null;
    const hits = CMDS.filter(c => c.startsWith(w)); return hits.length === 1 ? hits[0] + ' ' : null;
  }
  ctrlZ() { return this.child ? this.child.ctrlZ() : ''; }
  takeMessages() { return ''; }

  run(line) {
    if (this.child) {
      const out = this.child.run(line);
      if (this.child.closed) { const m = this.child.closeMsg; this.child = null; return (out ? out + '\n' : '') + m; }
      return out;
    }
    const t = line.trim(); if (!t) return '';
    this.history.push(t);
    const [c, ...args] = t.split(/\s+/);
    const cmd = c.toLowerCase();
    ((this.net.cmdLog ||= {})[this.dname] ||= []).push(t.toLowerCase());
    const out = this.exec(cmd, args);
    this.net.touch();
    this.net.portSecurity();
    return out;
  }

  exec(cmd, a) {
    const d = this.dev, nic = this.nic, net = this.net;
    switch (cmd) {
      case 'help': case '?': return this.helpText();
      case 'ipconfig': {
        if (a[0] === '/renew' || a[0] === '/dhcp' || (a[0] && a[0].toLowerCase() === 'dhcp')) return this.dhcp();
        if (a[0] === '/release') { nic.ip = null; nic.mask = null; d.gw = null; return '   IP Address......................: 0.0.0.0\n   Subnet Mask.....................: 0.0.0.0\n   Default Gateway.................: 0.0.0.0'; }
        if (a.length >= 2 && isIp(a[0])) {
          if (!isIp(a[1]) || maskLen(ip2n(a[1])) < 1) return 'Invalid subnet mask';
          if (a[2] && !isIp(a[2])) return 'Invalid default gateway';
          nic.ip = ip2n(a[0]); nic.mask = ip2n(a[1]); d.gw = a[2] && isIp(a[2]) ? ip2n(a[2]) : d.gw; nic.dhcpClient = false;
          net.touch(); return '';
        }
        if (a[0] && !a[0].startsWith('/')) return `Invalid Command.\n${SET_IP}`;
        const all = a[0] === '/all';
        const L = ['', `FastEthernet0 Connection:(default port)`, '', '   Connection-specific DNS Suffix..: '];
        if (all) L.push(`   Physical Address................: ${nic.mac.replace(/\./g, '').toUpperCase().replace(/(..)(?!$)/g, '$1-').slice(0, 17)}`);
        L.push(`   IPv4 Address....................: ${nic.ip != null ? n2ip(nic.ip) : '0.0.0.0'}`, `   Subnet Mask.....................: ${nic.mask != null ? n2ip(nic.mask) : '0.0.0.0'}`,
          `   Default Gateway.................: ${d.gw != null ? n2ip(d.gw) : '0.0.0.0'}`);
        if (all) L.push(`   DHCP Servers....................: 0.0.0.0`, `   DNS Servers.....................: ${d.dns != null ? n2ip(d.dns) : '0.0.0.0'}`);
        return L.join('\n');
      }
      case 'dhcp': return this.dhcp();
      case 'ping': {
        let n = 4; const ip = a.find(x => isIp(x)); const k = a.indexOf('-n'); if (k >= 0) n = Math.min(20, +a[k + 1] || 4);
        if (!ip) return 'Usage: ping [-n count] <ip address>';
        const r = net.test(this.dname, ip2n(ip), 'icmp', { count: n });
        const L = ['', `Pinging ${ip} with 32 bytes of data:`, ''];
        const key = `${this.dname}>${ip}`; net.arpSeen ||= new Set();
        let got = 0;
        for (let j = 0; j < n; j++) {
          if (r.ok) { if (j === 0 && !net.arpSeen.has(key)) L.push('Request timed out.'); else { got++; L.push(`Reply from ${ip}: bytes=32 time<1ms TTL=${130 - (r.hops?.length || 2)}`); } }
          else if (r.code === 'U' && r.hops?.length > 1) { const h = r.hops[r.hops.length - 1]; const rd = net.devs[h.dev]; const rip = h.in ? rd.ifaces[h.in].ip : null; L.push(rip != null ? `Reply from ${n2ip(rip)}: Destination host unreachable.` : 'Request timed out.'); }
          else L.push('Request timed out.');
        }
        if (r.ok) net.arpSeen.add(key);
        L.push('', `Ping statistics for ${ip}:`, `    Packets: Sent = ${n}, Received = ${got}, Lost = ${n - got} (${Math.round(100 * (n - got) / n)}% loss),`);
        if (got) L.push('Approximate round trip times in milli-seconds:', '    Minimum = 0ms, Maximum = 1ms, Average = 0ms');
        this.lastTest = r;
        return L.join('\n');
      }
      case 'tracert': {
        const ip = a[0]; if (!isIp(ip)) return 'Usage: tracert <ip address>';
        const dst = ip2n(ip), src = nic.ip;
        const L = ['', `Tracing route to ${ip} over a maximum of 30 hops: `, ''];
        if (src == null) { L.push('  1   *         *         *         Request timed out.'); return L.join('\n'); }
        const r = net.forward(this.dname, { src, dst, proto: 'icmp', icmp: 'echo' });
        this.lastTest = { ...r, back: [] };
        const hops = r.hops.slice(1);
        hops.forEach((h, k) => L.push(`  ${String(k + 1).padEnd(3)} 0 ms      0 ms      0 ms      ${n2ip(k === hops.length - 1 && r.ok ? dst : h.ip)}`));
        if (!r.ok) for (let k = 0; k < 3; k++) L.push(`  ${String(hops.length + k + 1).padEnd(3)} *         *         *         Request timed out.`);
        L.push('', 'Trace complete.');
        return L.join('\n');
      }
      case 'http': case 'https': case 'ftp': case 'web': {
        const ip = a.find(isIp); if (!ip) return `Usage: ${cmd} <ip address>   (tests a ${cmd === 'ftp' ? 'FTP' : 'web'} connection, like the PC's browser)`;
        const svc = cmd === 'web' ? 'http' : cmd;
        const r = net.test(this.dname, ip2n(ip), svc);
        this.lastTest = r;
        if (r.ok) return svc === 'ftp' ? `Trying to connect...${ip}\nConnected to ${ip}\n220- Welcome to PT Ftp server\nUsername: (connection test successful - FTP is reachable)` : `Connecting to ${svc}://${ip} ...\nHTTP/1.1 200 OK\n<html><body>Cisco Packet Tracer - Welcome</body></html>\n(web request successful)`;
        if (r.code === 'refused') return svc === 'ftp' ? `Trying to connect...${ip}\n%Error opening ftp://${ip}/ (Connection refused)` : `Connecting to ${svc}://${ip} ...\nConnection refused.`;
        return svc === 'ftp' ? `Trying to connect...${ip}\n%Error opening ftp://${ip}/ (Timed out)` : `Connecting to ${svc}://${ip} ...\nRequest Timeout`;
      }
      case 'telnet': case 'ssh': {
        let user = null, ip = null;
        for (let k = 0; k < a.length; k++) { if (a[k] === '-l') user = a[++k]; else if (isIp(a[k])) ip = a[k]; }
        if (!ip || (cmd === 'ssh' && !user)) return cmd === 'ssh' ? 'Usage: SSH -l username target' : 'Usage: telnet <ip address>';
        const host = new Session(net, this.dname);
        const out = host.doRemote(ip, cmd, user);
        if (host.child) { this.child = host.child; }
        return out;
      }
      case 'arp': {
        // entries learned by this PC's successful pings: the destination itself if local, else the gateway
        const L = ['  Internet Address      Physical Address      Type'];
        const seen = new Set();
        for (const k of net.arpSeen || []) {
          if (!k.startsWith(this.dname + '>')) continue;
          const dst = ip2n(k.split('>')[1]);
          const hop = nic.ip != null && nic.mask != null && ((dst & nic.mask) >>> 0) === ((nic.ip & nic.mask) >>> 0) ? dst : d.gw;
          if (hop == null || seen.has(hop)) continue;
          seen.add(hop);
          const owner = Object.values(net.devs).map(x => Object.values(x.ifaces).find(i => i.ip === hop)).find(Boolean);
          if (owner) L.push(`  ${n2ip(hop).padEnd(22)}${owner.mac.padEnd(22)}dynamic`);
        }
        return L.length > 1 ? L.join('\n') : 'No ARP Entries Found';
      }
      default: return /gateway|^gw$|^ip$|^netmask$/.test([cmd, ...a].join(' ').toLowerCase()) || (cmd === 'ip' && a.length) ? `Invalid Command.\n${SET_IP}` : 'Invalid Command.';
    }
  }
  dhcp() {
    const r = this.net.dhcp(this.dname);
    this.lastDhcp = r;
    if (!r.ok) return 'DHCP request failed. ';
    this.nic.dhcpClient = true;
    return `   IP Address......................: ${n2ip(r.ip)}\n   Subnet Mask.....................: ${n2ip(r.mask)}\n   Default Gateway.................: ${r.gw != null ? n2ip(r.gw) : '0.0.0.0'}\n   DNS Server......................: ${r.dns != null ? n2ip(r.dns) : '0.0.0.0'}`;
  }
}
