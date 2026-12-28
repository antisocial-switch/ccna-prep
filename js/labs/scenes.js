// Which animated explanation goes with a command that just ran (used by the labs and the "How it works" gallery).
import { pingScene, ospfScene, dhcpScene } from './anim.js';
import { conceptFor, traceScene, aclWalk } from './concepts.js';
import { ip2n, n2ip } from '../sim/ip.js';
import { aclMatch } from '../sim/engine.js';

// dev = device that ran it, logged = canonical command words, out = its output, target = the session (lastTest / lastDhcp)
export function sceneForCommand({ lab, net, dev, logged, out, target, arpBefore = new Set() }) {
  const test = target?.lastTest, dhcpRes = target?.lastDhcp;
  try {
    const w = logged.trim().split(/\s+/), c = (w[0] || '').toLowerCase();
    const ip = w.find(x => /^\d+\.\d+\.\d+\.\d+$/.test(x));
    if (test && ip && net.devs[dev]) {
      const tkey = `${dev}>${ip}|${test.ok}|${test.reason || ''}`;
      if (/^(tracert|traceroute)$/.test(c)) { const sc = traceScene(lab, net, dev, ip, test); if (sc) return { scene: sc, key: 'trace|' + tkey }; }
      const tcp = /^(http|https|web|ftp|telnet|ssh)$/.test(c);
      const port = { http: 80, web: 80, https: 443, ftp: 21, ssh: 22, telnet: 23 }[c];
      const akey = net.devs[dev].kind === 'router' || net.devs[dev].kind === 'switch' ? `${dev}>${ip2n(ip)}` : `${dev}>${ip}`;
      const sc = pingScene(lab, net, dev, ip, test, { proto: tcp ? 'tcp' : 'icmp', port, arpFirst: !tcp && !!test.ok && !arpBefore.has(akey) });
      if (sc && test.acl) aclStep(net, sc, dev, ip, tcp ? port : null, test);
      if (sc) return { scene: sc, key: (tcp ? c : 'ping') + '|' + tkey };
    }
    if (dhcpRes?.ok && dhcpRes.serverDev) return { scene: dhcpScene(lab, net, dev, dhcpRes.serverDev, dhcpRes.relay), key: 'dhcp|' + dev };
    const m = /Nbr (\d+\.\d+\.\d+\.\d+) on (\S+) from LOADING to FULL/.exec(out || '');
    if (m) {
      const nb = Object.values(net.devs).find(d => d.ospf && net.rid(d) === ip2n(m[1]));
      if (nb) return { scene: ospfScene(lab, net, dev, nb.name, m[2]), key: `adj|${[dev, nb.name].sort().join('-')}` };
    }
    return conceptFor(logged, { lab, net, dev, sess: target, out });
  } catch (err) { console.warn('scene', err); }
  return null;
}

// a ping blocked by an ACL: add a step that walks the ACL lines for that packet
function aclStep(net, sc, dev, ipS, port, test) {
  const m = /ACL (\S+) (inbound|outbound) on (\S+)/.exec(test.reason || '');
  if (!m) return;
  const d = Object.values(net.devs).find(x => x.hostname === m[3]); const acl = d?.acls[m[1]];
  if (!acl) return;
  const src = net.srcIpFor(dev, ip2n(ipS)), dst = ip2n(ipS);
  const ents = acl.entries.filter(e => !e.remark);
  const pkt = { src, dst, proto: port ? 'tcp' : 'icmp', sport: 49152, dport: port || 1, icmp: 'echo', est: false };
  const idx = ents.findIndex(e => aclMatch(acl.type, e, pkt));
  sc.steps.push({ focus: [d.name], stack: null, stage: aclWalk(acl, idx, false), caption: `Why ${m[1]} dropped it: the packet (source ${src != null ? n2ip(src) : '?'} → ${ipS}) is checked against ACL <b>${m[1]}</b> ${m[2]} on ${m[3]}, top-down. ${idx >= 0 ? `Line ${ents[idx].seq ?? idx + 1} matches first, and it's a <b>deny</b>.` : 'No line matches, so the invisible <b>deny any</b> at the end drops it.'}` });
}
