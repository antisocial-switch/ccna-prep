// Wildcard masks for ACLs and OSPF. Takes a network, a bare mask or prefix, a network with a wildcard, or a range of addresses.
// As in split.js, { error } holds a sentence for the user.
import { ip2n, n2ip, isIp, lenToMask, maskLen, netOf } from './ip.js';
import { parseNet } from './split.js';

const size = len => 2 ** (32 - len);
export const wildOf = len => n2ip((~lenToMask(len)) >>> 0);
const line = (net, len) => ({ net: n2ip(net), len, mask: n2ip(lenToMask(len)), wild: wildOf(len), first: n2ip(net), last: n2ip(net + size(len) - 1) });
const result = (nets, extra) => ({ v: 4, mode: 'wild', total: nets.length, nets, row: i => line(nets[i].net, nets[i].len), moved: '', ...extra });

// a dotted mask or wildcard as { len, wild }. 0.0.0.0 is read as a wildcard, since that is how one host is written in an ACL.
function dotted(s) {
  const n = ip2n(s), asMask = maskLen(n), asWild = maskLen((~n) >>> 0);
  if (n && asMask >= 0) return { len: asMask, wild: false };
  return asWild >= 0 ? { len: asWild, wild: true } : null;
}
const notMask = s => ({ error: `${s} is not a normal mask or wildcard. The 1 bits must all sit together, like 255.255.255.192 or 0.0.0.63.` });

export function wildcard(raw) {
  const s = String(raw ?? '').trim().replace(/\s+/g, ' ');
  if (!s) return { error: 'Enter a network, like 192.168.10.0/26, or a range, like 192.168.16.0 - 192.168.31.255.' };
  if (/:.*:/.test(s)) return { error: 'IPv6 does not use wildcard masks. IPv6 ACLs and OSPFv3 use the prefix length instead, like 2001:db8::/32.' };

  const range = s.match(/^([\d.]+) ?(?:-|–|to) ?([\d.]+)$/i);
  if (range) {
    const bad = range.slice(1).find(x => !isIp(x));
    if (bad) return { error: `${bad} is not an IPv4 address. A range needs two full addresses, like 192.168.16.0 - 192.168.31.255.` };
    const from = ip2n(range[1]), to = ip2n(range[2]);
    if (from > to) return { error: 'The range is the wrong way round. Put the lower address first.' };
    const nets = []; let at = from;
    while (at <= to) { let len = 0; while (at % size(len) || at + size(len) - 1 > to) len++; nets.push({ net: at, len }); at += size(len); }
    return result(nets, { from, to, kind: 'range' });
  }

  const bare = s.match(/^\/ ?(\d{1,3})$/);
  if (bare) return +bare[1] > 32 ? { error: 'The prefix length can be at most /32.' } : result([{ net: 0, len: +bare[1] }], { kind: 'prefix', bare: true });
  if (isIp(s) && dotted(s)) { const d = dotted(s); return result([{ net: 0, len: d.len }], { kind: d.wild ? 'wild' : 'mask', bare: true }); }

  const two = s.match(/^([\d.]+) ([\d.]+)$/);
  if (two && isIp(two[1]) && isIp(two[2])) {
    const d = dotted(two[2]); if (!d) return notMask(two[2]);
    const ip = ip2n(two[1]), net = netOf(ip, lenToMask(d.len));
    return result([{ net, len: d.len }], { kind: d.wild ? 'wild' : 'mask', moved: ip === net ? '' : two[1] });
  }
  if (isIp(s)) return { error: `Add the prefix length or mask, like ${s}/24. For one single host, use ${s}/32.` };
  const n = parseNet(s, { min: 0, max: 32 });
  return n.error ? n : result([{ net: n.net, len: n.len }], { kind: 'prefix', moved: n.moved });
}
