import q1 from './q1.js';
import q2 from './q2.js';
import q3 from './q3.js';
import q4 from './q4.js';
import q5 from './q5.js';
import q6 from './q6.js';
import q7 from './q7.js';
import q8 from './q8.js';
import { n2ip, lenToMask, netOf, bcastOf } from '../sim/ip.js';
import { rand, pick, shuffle } from '../util.js';

const tag = (arr, d) => arr.map(q => ({ type: 's', ...q, d }));
export const QUESTIONS = [...tag(q1, '1'), ...tag(q2, '2'), ...tag(q3, '3'), ...tag(q4, '4'), ...tag(q5, '5'), ...tag(q6, '6'), ...q7.map(q => ({ type: 's', ...q })), ...q8.map(q => ({ type: 's', ...q }))];
export const questionById = id => QUESTIONS.find(q => q.id === id);

// ---- generated questions (never run out of subnetting practice) ----
function randHost(len) {
  const firsts = [10, 172, 192];
  const f = pick(firsts);
  const ip = f === 10 ? [10, rand(0, 255), rand(0, 255), rand(1, 254)] : f === 172 ? [172, rand(16, 31), rand(0, 255), rand(1, 254)] : [192, 168, rand(0, 255), rand(1, 254)];
  let n = ((ip[0] << 24) | (ip[1] << 16) | (ip[2] << 8) | ip[3]) >>> 0;
  const m = lenToMask(len);
  if (n === netOf(n, m)) n++;
  if (n === bcastOf(n, m)) n--;
  return n;
}
function choicesFrom(correct, wrongs) {
  const set = [...new Set([correct, ...wrongs])].filter(Boolean).slice(0, 4);
  while (set.length < 4) set.push(correct + ' ');
  const o = shuffle(set);
  return { o, a: [o.indexOf(correct)] };
}

const GENERATORS = [
  // network address
  () => {
    const len = rand(17, 30), ip = randHost(len), m = lenToMask(len);
    const net = netOf(ip, m), bs = 2 ** (32 - len);
    const c = n2ip(net);
    const { o, a } = choicesFrom(c, [n2ip((net + bs) >>> 0), n2ip((net - bs) >>> 0), n2ip(ip & 0xFFFFFF00), n2ip(bcastOf(ip, m))]);
    return { d: '1', t: 'IPv4 subnetting', q: `What is the network address of host ${n2ip(ip)}/${len}?`, o, a, x: `Mask /${len} = ${n2ip(m)} (block size ${bs > 255 ? bs / 256 + ' in the 3rd octet' : bs + ' in the 4th octet'}). ${n2ip(ip)} falls in ${c} – ${n2ip(bcastOf(ip, m))}.` };
  },
  // broadcast address
  () => {
    const len = rand(18, 30), ip = randHost(len), m = lenToMask(len);
    const b = bcastOf(ip, m), bs = 2 ** (32 - len);
    const c = n2ip(b);
    const { o, a } = choicesFrom(c, [n2ip((b - 1) >>> 0), n2ip((b + bs) >>> 0), n2ip(netOf(ip, m)), n2ip((b - bs) >>> 0)]);
    return { d: '1', t: 'IPv4 subnetting', q: `What is the broadcast address for ${n2ip(ip)}/${len}?`, o, a, x: `Network ${n2ip(netOf(ip, m))}/${len}, block size ${bs}. The broadcast is the last address: ${c}.` };
  },
  // usable hosts
  () => {
    const len = rand(18, 30), hosts = 2 ** (32 - len) - 2;
    const c = String(hosts);
    const { o, a } = choicesFrom(c, [String(hosts + 2), String(hosts / 2 - 1), String(hosts * 2 + 2), String(hosts - 2)]);
    return { d: '1', t: 'IPv4 subnetting', q: `How many usable host addresses does a /${len} subnet (mask ${n2ip(lenToMask(len))}) provide?`, o, a, x: `2^(32−${len}) − 2 = ${2 ** (32 - len)} − 2 = ${hosts}.` };
  },
  // smallest mask for N hosts
  () => {
    const need = rand(5, 2000);
    let len = 30; while (2 ** (32 - len) - 2 < need) len--;
    const c = `/${len} (${n2ip(lenToMask(len))})`;
    const { o, a } = choicesFrom(c, [`/${len + 1} (${n2ip(lenToMask(len + 1))})`, `/${len - 1} (${n2ip(lenToMask(len - 1))})`, `/${len - 2} (${n2ip(lenToMask(len - 2))})`]);
    return { d: '1', t: 'IPv4 subnetting', q: `A subnet must support ${need} hosts. Which is the smallest subnet that meets this requirement?`, o, a, x: `/${len} gives ${2 ** (32 - len) - 2} hosts. /${len + 1} gives only ${2 ** (31 - len) - 2}.` };
  },
  // wildcard mask
  () => {
    const len = rand(16, 30), w = (~lenToMask(len)) >>> 0;
    const c = n2ip(w);
    const { o, a } = choicesFrom(c, [n2ip(lenToMask(len)), n2ip((~lenToMask(len + 1)) >>> 0), n2ip((~lenToMask(len - 1)) >>> 0)]);
    return { d: '5', t: 'ACLs', q: `Which wildcard mask matches a /${len} network (subnet mask ${n2ip(lenToMask(len))})?`, o, a, x: `Wildcard = 255.255.255.255 − subnet mask = ${c}.` };
  },
  // longest prefix match
  () => {
    const base = [10, rand(0, 50)];
    const p16 = `${base[0]}.${base[1]}.0.0/16`, third = rand(1, 250), p24 = `${base[0]}.${base[1]}.${third}.0/24`, l = pick([25, 26, 27, 28]);
    const bs = 2 ** (32 - l), start = bs * rand(0, 256 / bs - 1);
    const p2 = `${base[0]}.${base[1]}.${third}.${start}/${l}`;
    const inside = rand(0, 1) === 1;
    const host = inside ? start + rand(1, bs - 2) : ((start + bs + rand(1, 10)) % 254) || 1;
    const dst = `${base[0]}.${base[1]}.${third}.${host}`;
    const inSmall = host >= start && host <= start + bs - 1;
    const correct = inSmall ? `O ${p2} via 10.255.0.3` : `S ${p24} via 10.255.0.2`;
    const opts = shuffle([`D ${p16} via 10.255.0.1`, `S ${p24} via 10.255.0.2`, `O ${p2} via 10.255.0.3`, 'S* 0.0.0.0/0 via 10.255.0.4']);
    return { d: '3', t: 'Routing table', q: `A router has these routes:\n\nD   ${p16} [90/3072] via 10.255.0.1\nS   ${p24} [1/0] via 10.255.0.2\nO   ${p2} [110/20] via 10.255.0.3\nS*  0.0.0.0/0 [1/0] via 10.255.0.4\n\nWhich route is used for a packet to ${dst}?`, o: opts, a: [opts.indexOf(correct)], x: `Longest prefix match wins, whatever the AD. ${dst} ${inSmall ? `is inside ${p2} (.${start}–.${start + bs - 1})` : `is not inside ${p2} (.${start}–.${start + bs - 1}), so the /24 is the longest match`}.` };
  },
];
let genSeq = 0;
export function generateQuestion(domain) {
  const gens = GENERATORS.map(g => g);
  for (let k = 0; k < 20; k++) {
    const q = pick(gens)();
    if (!domain || q.d === domain) return { type: 's', id: `gen-${q.t.replace(/\W+/g, '').toLowerCase()}`, uid: `gen${++genSeq}`, ...q, gen: true };
  }
  return null;
}
export const hasGenerator = d => ['1', '3', '5'].includes(d);
