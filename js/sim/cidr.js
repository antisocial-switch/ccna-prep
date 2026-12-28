// IPv6 subnetting, and combining networks into one summary route (supernetting) for IPv4 and IPv6.
// Addresses are BigInt here because IPv6 needs 128 bits. As in split.js, { error } holds a sentence for the user.
import { n2ip, lenToMask } from './ip.js';
import { parseNet } from './split.js';

export const WIDTH = { 4: 32, 6: 128 };
const sz = (v, len) => 1n << BigInt(WIDTH[v] - len);

// ---------- IPv6 text ----------
export function parse6(s) {
  if (!/^[\da-f:]+$/i.test(s) || /:::/.test(s)) return null;
  const halves = s.split('::'); if (halves.length > 2) return null;
  const part = t => t === '' ? [] : t.split(':');
  const a = part(halves[0]), b = halves.length === 2 ? part(halves[1]) : [];
  if ([...a, ...b].some(h => !/^[\da-f]{1,4}$/i.test(h))) return null;
  const gap = 8 - a.length - b.length;
  if (halves.length === 2 ? gap < 1 : gap !== 0) return null;
  return [...a, ...Array(gap).fill('0'), ...b].reduce((n, h) => (n << 16n) | BigInt(parseInt(h, 16)), 0n);
}
export const hextets = n => Array.from({ length: 8 }, (_, i) => Number((n >> BigInt(112 - 16 * i)) & 0xffffn));
// shortest form: no leading zeros, and :: for the longest run of zero groups (the first one if two are equal)
export function text6(n) {
  const h = hextets(n); let at = -1, best = 1;
  for (let i = 0; i < 8; i++) { let j = i; while (j < 8 && !h[j]) j++; if (j - i > best) { best = j - i; at = i; } if (j > i) i = j; }
  const hex = x => x.map(v => v.toString(16)).join(':');
  return at < 0 ? hex(h) : `${hex(h.slice(0, at))}::${hex(h.slice(at + best))}`;
}
export const full6 = n => hextets(n).map(h => h.toString(16).padStart(4, '0'));
export const text = (v, n) => v === 6 ? text6(n) : n2ip(Number(n));

export function parseNet6(raw, { min = 1, max = 126 } = {}) {
  const s = String(raw ?? '').trim();
  if (!s) return { error: 'Enter an IPv6 network, like 2001:db8:acad::/48.' };
  if (/^\d+\.\d+/.test(s)) return { error: 'That is an IPv4 network. Switch to IPv4 above, or enter one like 2001:db8:acad::/48.' };
  const m = s.match(/^([^\s/]+)(?:\s*\/\s*(\d{1,3}))?$/), ip = m ? parse6(m[1]) : null;
  if (ip == null) return { error: 'That is not an IPv6 address. It has up to 8 groups of hex digits (0 to 9, a to f), with :: used once at most, like 2001:db8:acad::/48.' };
  if (m[2] == null) return { error: `Add the prefix length, like ${m[1]}/48.` };
  const len = +m[2];
  if (len > 128) return { error: 'An IPv6 prefix length can be at most /128.' };
  if (len > max) return { error: `A /${len} is too small to split. Use /${max} or a shorter prefix.` };
  if (len < min) return { error: `Use a prefix from /${min} to /${max}.` };
  const net = ip - ip % sz(6, len);
  return { v: 6, net, len, moved: ip === net ? '' : m[1] };
}

// ---------- IPv6 split ----------
const row6 = (net, len) => ({ net: text6(net), len, first: text6(len >= 127 ? net : net + 1n), last: text6(net + sz(6, len) - 1n) });
function equal6(n, len, extra) {
  const total = 2 ** (len - n.len); // a power of two, so exact as a number however big
  return { v: 6, net: n.net, from: n.len, len, bits: len - n.len, total, row: i => row6(n.net + BigInt(i) * sz(6, len), len), end: () => row6(n.net + sz(6, n.len) - sz(6, len), len), ...extra };
}
export function byCount6(n, raw) {
  const s = String(raw ?? '').replace(/[\s,]/g, '');
  if (/^\d{13,}$/.test(s)) return { error: 'That is more subnets than this can list. Ask for fewer.' };
  if (!/^\d+$/.test(s)) return { error: 'Enter how many subnets you need as a whole number, like 20.' };
  const want = +s; if (want < 2) return { error: 'Ask for 2 subnets or more.' };
  let bits = 1; while (2 ** bits < want) bits++;
  if (n.len + bits > 127) return { error: `A /${n.len} does not have enough bits left for that many subnets. Ask for fewer, or start from a shorter prefix.` };
  return equal6(n, n.len + bits, { mode: 'count', want });
}
export function byPrefix6(n, raw) {
  const m = String(raw ?? '').trim().match(/^\/?\s*(\d{1,3})$/);
  if (!m) return { error: 'Enter the prefix length each subnet should have, like /64.' };
  const len = +m[1];
  if (len > 128) return { error: 'An IPv6 prefix length can be at most /128.' };
  if (len <= n.len) return { error: `The new prefix must be longer than /${n.len}, the one you start with. A bigger number means smaller subnets.` };
  return equal6(n, len, { mode: 'prefix' });
}

// ---------- combining ----------
// the fewest blocks that cover start..end (end not included)
function blocks(v, start, end) {
  const out = [];
  while (start < end) { let len = 0; while (start % sz(v, len) || start + sz(v, len) > end) len++; out.push({ net: start, len }); start += sz(v, len); }
  return out;
}
export function join(v, raw) {
  const eg = v === 6 ? '2001:db8:acad::/64, 2001:db8:acad:1::/64' : '192.168.0.0/24, 192.168.1.0/24';
  const parts = String(raw ?? '').split(/[,;\n]+/).map(s => s.trim()).filter(Boolean).flatMap(s => s.match(/\s\S+\/\d+$/) && s.split(/\s+/).every(x => /\/\d+$/.test(x)) ? s.split(/\s+/) : [s]);
  if (!parts.length) return { error: `List the networks to combine, separated by commas, like ${eg}.` };
  if (parts.length > 64) return { error: 'That is a long list. Keep it to 64 networks or fewer.' };
  const nets = [], moved = [];
  for (const p of parts) {
    const n = v === 6 ? parseNet6(p, { min: 1, max: 128 }) : parseNet(p, { min: 1, max: 32 });
    if (n.error) return { error: `"${p}": ${n.error}` };
    const net = BigInt(n.net);
    if (n.moved) moved.push(`${n.moved} is inside ${text(v, net)}/${n.len}`);
    if (!nets.some(x => x.net === net && x.len === n.len)) nets.push({ net, len: n.len });
  }
  if (nets.length < 2) return { error: parts.length > 1 ? 'Those are all the same network. List at least 2 different ones.' : `List at least 2 networks, like ${eg}.` };
  nets.sort((a, b) => a.net < b.net ? -1 : a.net > b.net ? 1 : a.len - b.len);

  // the summary keeps the leading bits that every network shares, and can't be longer than the shortest prefix listed
  const lo = nets[0].net, hi = nets[nets.length - 1].net, w = WIDTH[v];
  let same = w; while (same > 0 && lo >> BigInt(w - same) !== hi >> BigInt(w - same)) same--;
  const len = Math.min(same, ...nets.map(n => n.len));
  const net = lo - lo % sz(v, len), end = net + sz(v, len);

  // what is listed, as ranges with touching and overlapping ones merged
  const runs = [];
  for (const n of nets) { const e = n.net + sz(v, n.len), r = runs[runs.length - 1]; if (r && n.net <= r[1]) { if (e > r[1]) r[1] = e; } else runs.push([n.net, e]); }
  const exact = runs.flatMap(([a, b]) => blocks(v, a, b)), extra = []; let at = net;
  for (const [a, b] of [...runs, [end, end]]) { if (a > at) extra.push(...blocks(v, at, a)); at = b; }
  const show = n => `${text(v, n.net)}/${n.len}`;
  const mask = v === 4 ? n2ip(lenToMask(len)) : null, wild = v === 4 ? n2ip((~lenToMask(len)) >>> 0) : null;
  return {
    v, mode: 'join', nets, len, net, same, moved, total: 1,
    listed: runs.reduce((t, [a, b]) => t + b - a, 0n), size: sz(v, len),
    parts: [...exact.map(b => ({ ...b, used: true })), ...extra.map(b => ({ ...b, used: false }))].sort((a, b) => a.net < b.net ? -1 : 1).map(b => ({ used: b.used, share: Number(sz(v, b.len) * 1000000n / sz(v, len)) / 1000000 })),
    exact: exact.map(show), extra: extra.map(show),
    row: () => ({ net: text(v, net), len, mask, wild, first: text(v, net), last: text(v, end - 1n) }),
  };
}
