// Splitting a network into subnets: equal sizes (by count or by hosts) and VLSM. No page code here, so it can be tested on its own.
// Everything returns { error } with a sentence for the user when the request can't be met.
import { ip2n, n2ip, isIp, lenToMask, maskLen, netOf } from './ip.js';

const size = len => 2 ** (32 - len);
export const usable = len => size(len) - 2;
const fmt = n => n.toLocaleString('en-US');

// "192.168.10.0/24", "192.168.10.0 /24" or "192.168.10.0 255.255.255.0"
export function parseNet(text, { min = 8, max = 30 } = {}) {
  const s = String(text ?? '').trim();
  if (!s) return { error: 'Enter a network, like 192.168.10.0/24.' };
  if (/:.*:/.test(s)) return { error: 'That is an IPv6 network. Switch to IPv6 above, or enter one like 192.168.10.0/24.' };
  const m = s.match(/^([\d.]+)(?:\s*\/\s*(\d+)|(?:\s+|\s*\/\s*)(\d+\.[\d.]+))?$/);
  if (!m || !isIp(m[1])) return { error: 'That is not an IPv4 address. It needs four numbers from 0 to 255, like 192.168.10.0/24.' };
  if (m[2] == null && m[3] == null) return { error: `Add the prefix length or mask, like ${m[1]}/24.` };
  let len;
  if (m[3] != null) {
    len = isIp(m[3]) ? maskLen(ip2n(m[3])) : -1;
    if (len < 0) return { error: `${m[3]} is not a valid subnet mask. The 1 bits must all come first, like 255.255.255.0.` };
  } else len = +m[2];
  if (len > 32) return { error: 'The prefix length can be at most /32.' };
  if (len > max) return { error: `A /${len} is too small to split. Use /${max} or a shorter prefix.` };
  if (len < min) return { error: `Use a prefix from /${min} to /${max}.` };
  const ip = ip2n(m[1]), net = netOf(ip, lenToMask(len));
  return { net, len, moved: ip === net ? '' : m[1] };
}

const whole = t => { const s = String(t ?? '').replace(/[\s,]/g, ''); return /^\d{1,10}$/.test(s) ? +s : null; };
export const prefixFor = hosts => { let len = 30; while (len > 0 && usable(len) < hosts) len--; return len; };
export const rowAt = (net, len) => { const bc = net + size(len) - 1; return { net: n2ip(net), len, mask: n2ip(lenToMask(len)), wild: n2ip((~lenToMask(len)) >>> 0), first: n2ip(net + 1), last: n2ip(bc - 1), bcast: n2ip(bc), hosts: usable(len) }; };

// equal subnets; row(i) works one out on demand because a /8 can hold millions
const equal = (n, len, extra) => ({ net: n.net, from: n.len, len, total: 2 ** (len - n.len), row: i => rowAt(n.net + i * size(len), len), ...extra });

export function byCount(n, text) {
  const want = whole(text);
  if (want == null) return { error: 'Enter how many subnets you need as a whole number, like 5.' };
  if (want < 2) return { error: 'Ask for 2 subnets or more.' };
  const most = 2 ** (30 - n.len);
  if (want > most) return { error: most === 1 ? 'A /30 is already the smallest subnet with usable hosts, so it cannot be split.' : `A /${n.len} can be split into ${fmt(most)} subnets at most (each a /30 with 2 hosts). Ask for fewer, or start from a bigger network.` };
  let bits = 1; while (2 ** bits < want) bits++;
  return equal(n, n.len + bits, { mode: 'count', want, bits });
}

export function byHosts(n, text) {
  const want = whole(text);
  if (want == null) return { error: 'Enter the hosts each subnet needs as a whole number, like 50.' };
  if (want < 1) return { error: 'Each subnet needs at least 1 host.' };
  if (want > usable(n.len)) return { error: `A /${n.len} has only ${fmt(usable(n.len))} usable addresses in total, so ${fmt(want)} hosts will not fit. Ask for fewer, or start from a bigger network.` };
  const len = prefixFor(want);
  return equal(n, len, { mode: 'hosts', want, bits: len - n.len });
}

// "60, 28, 12, 2" or "Sales 60, IT 28, WAN link 2"
export function parseNeeds(text) {
  const parts = String(text ?? '').split(/[,;\n]+/).map(s => s.trim()).filter(Boolean).flatMap(s => /^[\d\s]+$/.test(s) ? s.split(/\s+/) : [s]);
  if (!parts.length) return { error: 'List the hosts each subnet needs, separated by commas, like 60, 28, 12, 2.' };
  if (parts.length > 64) return { error: 'That is a long list. Keep it to 64 subnets or fewer.' };
  const needs = [];
  for (const p of parts) {
    const m = p.match(/^(?:(\p{L}.*?)[\s:=]+)?(\d{1,10})$/u);
    if (!m) return { error: `I could not read "${p}". Write a number of hosts, or a name and then a number, like Sales 60.` };
    if (+m[2] < 1) return { error: `"${p}" asks for 0 hosts. Each subnet needs at least 1. (Write 1000, not 1,000.)` };
    needs.push({ name: m[1] || '', hosts: +m[2] });
  }
  return { needs };
}

export function byNeeds(n, text) {
  const p = parseNeeds(text);
  if (p.error) return p;
  const big = p.needs.find(x => x.hosts > usable(n.len));
  if (big) return { error: `${big.name || 'One subnet'} needs ${fmt(big.hosts)} hosts, but the whole /${n.len} has only ${fmt(usable(n.len))}. Start from a bigger network.` };
  // biggest first: every block then starts on a multiple of its own size, with no gaps
  const needs = p.needs.map(x => ({ ...x, len: prefixFor(x.hosts) })).sort((a, b) => b.hosts - a.hosts);
  const used = needs.reduce((t, x) => t + size(x.len), 0);
  if (used > size(n.len)) {
    let len = n.len; while (len > 0 && size(len) < used) len--;
    return { error: `These subnets take up ${fmt(used)} addresses (${needs.length > 8 ? `${needs.length} blocks` : needs.map(x => size(x.len)).join(' + ')}), but a /${n.len} has ${fmt(size(n.len))}. ${used > 2 ** 24 ? 'Ask for fewer hosts.' : `You would need a /${len}.`}` };
  }
  let at = n.net;
  const rows = needs.map(x => { const r = { ...rowAt(at, x.len), name: x.name, need: x.hosts }; at += size(x.len); return r; });
  // what is left, as the biggest blocks that line up
  const free = [], end = n.net + size(n.len);
  while (at < end) { let len = n.len; while (at % size(len) || at + size(len) > end) len++; free.push(`${n2ip(at)}/${len}`); at += size(len); }
  return { mode: 'vlsm', net: n.net, from: n.len, needs, used, free, total: rows.length, row: i => rows[i] };
}

export const split = (n, mode, text) => (mode === 'count' ? byCount : mode === 'hosts' ? byHosts : byNeeds)(n, text);
