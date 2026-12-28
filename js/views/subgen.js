// Subnet generator: split a network into subnets or combine networks into one (supernetting), for IPv4 and IPv6,
// and turn networks and ranges into wildcard masks, with every answer and the way to get there by hand.
import { n2ip, lenToMask, netOf, ip2n } from '../sim/ip.js';
import { parseNet, split, usable } from '../sim/split.js';
import { parseNet6, byCount6, byPrefix6, join, text, text6, full6, hextets, WIDTH } from '../sim/cidr.js';
import { wildcard, wildOf } from '../sim/wild.js';
import { MARK } from './qrender.js';
import { rand, pick, esc, shuffle } from '../util.js';

const TOOLS = [['split', 'Split into subnets'], ['join', 'Combine (supernet)'], ['wild', 'Wildcard mask']];
const BY = {
  4: [
    { id: 'count', name: 'Number of subnets', label: 'How many subnets?', ph: '5', num: true },
    { id: 'hosts', name: 'Hosts per subnet', label: 'Hosts in each subnet', hint: 'Count the router port as a host too.', ph: '50', num: true },
    { id: 'vlsm', name: 'Different sizes (VLSM)', label: 'Hosts each subnet needs', hint: 'Separate with commas. Names are optional.', ph: 'Sales 60, IT 28, WAN link 2' },
  ],
  6: [
    { id: 'count', name: 'Number of subnets', label: 'How many subnets?', ph: '20', num: true },
    { id: 'prefix', name: 'New prefix', label: 'Prefix for each subnet', hint: 'LANs normally use /64.', ph: '/64' },
  ],
};
const JOIN = { label: 'Networks to combine', hint: 'Separate with commas or new lines (Shift + Enter).', ph: { 4: '192.168.0.0/24, 192.168.1.0/24', 6: '2001:db8:acad::/64, 2001:db8:acad:1::/64' } };
const WILD = { label: 'Network, mask or range', hint: 'Like 192.168.10.0/26, 255.255.255.192, or 192.168.16.0 - 192.168.31.255.', ph: '192.168.10.0/26' };
const EG = { 4: '192.168.10.0/24', 6: '2001:db8:acad::/48' };
const COLS = {
  4: [['net', 'Network'], ['mask', 'Mask'], ['wild', 'Wildcard'], ['first', 'First host'], ['last', 'Last host'], ['bcast', 'Broadcast'], ['hosts', 'Usable hosts']],
  6: [['net', 'Subnet'], ['first', 'First host'], ['last', 'Last address']],
  join4: [['net', 'Summary'], ['mask', 'Mask'], ['wild', 'Wildcard'], ['first', 'First address'], ['last', 'Last address']],
  wild: [['net', 'Network'], ['mask', 'Mask'], ['wild', 'Wildcard'], ['first', 'First match'], ['last', 'Last match']],
  bare: [['mask', 'Mask'], ['wild', 'Wildcard']],
  join6: [['net', 'Summary'], ['first', 'First address'], ['last', 'Last address']],
};
const colsOf = r => COLS[r.mode === 'wild' ? (r.bare ? 'bare' : 'wild') : r.mode === 'join' ? `join${r.v}` : r.v || 4];
const solo = r => r.mode === 'join' || (r.mode === 'wild' && r.total === 1); // one answer, so its row needs no number
const PAGE = 16, MORE = 32;
const num = n => n > 1e12 ? `2<sup>${Math.log2(Number(n))}</sup>` : n.toLocaleString('en-US'); // only powers of two get that big
const pow = (b, n) => `2<sup>${b}</sup> = ${num(n)}`;
const plural = (n, w) => `${num(n)} ${w}${n === 1 ? '' : 's'}`;

// kept while the app is open, so leaving the page does not lose your work
const S = {
  v: 4, tool: 'split', hide: false, wild: '192.168.10.0/26', by: { 4: 'count', 6: 'prefix' }, net: { ...EG },
  val: { 4: { count: '5', hosts: '50', vlsm: 'Sales 60, IT 28, Guests 12, WAN link 2' }, 6: { count: '20', prefix: '/64' } },
  join: { 4: '192.168.0.0/24, 192.168.1.0/24, 192.168.2.0/24, 192.168.3.0/24', 6: '2001:db8:acad::/64, 2001:db8:acad:1::/64, 2001:db8:acad:2::/64, 2001:db8:acad:3::/64' },
};

const privateIp = () => ip2n(pick([[10, rand(0, 255), rand(0, 255), rand(0, 255)], [172, rand(16, 31), rand(0, 255), rand(0, 255)], [192, 168, rand(0, 255), rand(0, 255)]]).join('.'));
// 2001:db8::/32 is the range set aside for examples
const exampleIp6 = () => (0x20010db8n << 96n) | (BigInt(rand(0, 0xffff)) << 80n) | (BigInt(rand(0, 0xffff)) << 64n);

function randomJoin() {
  const v = S.v, k = rand(1, 3), len = v === 4 ? rand(17, 27) : pick([44, 45, 46, 48, 52, 56, 60, 61]) , child = len + k, w = BigInt(WIDTH[v] - len);
  const base = (v === 4 ? BigInt(privateIp()) : exampleIp6()) >> w << w, step = 1n << BigInt(WIDTH[v] - child);
  let list = Array.from({ length: 2 ** k }, (_, i) => i);
  // sometimes leave gaps, so the summary covers more than was asked for; the ends stay, so its size does not change
  if (k > 1 && Math.random() < .4) { const inner = shuffle(list.slice(1, -1)); inner.length = rand(0, inner.length - 1); list = [0, ...inner, list.length - 1]; }
  S.join[v] = shuffle(list).map(i => `${text(v, base + BigInt(i) * step)}/${child}`).join(', ');
}
function randomSplit6() {
  const len = pick([40, 44, 48, 48, 48, 52, 56, 60]), w = BigInt(128 - len);
  S.net[6] = `${text6(exampleIp6() >> w << w)}/${len}`;
  if (S.by[6] === 'count') S.val[6].count = String(rand(3, Math.min(200, 2 ** (64 - len))));
  else S.val[6].prefix = `/${pick([52, 56, 60, 64, 64].filter(x => x > len))}`;
}

function randomWild() {
  const len = rand(16, 30), net = netOf(privateIp(), lenToMask(len)), at = n2ip(net);
  S.wild = pick([`${at}/${len}`, `${at} ${n2ip(lenToMask(len))}`, `${at} - ${n2ip(net + 2 ** (32 - len) - 1)}`]);
}

function randomise() {
  if (S.tool === 'join') return randomJoin();
  if (S.tool === 'wild') return randomWild();
  if (S.v === 6) return randomSplit6();
  const by = S.by[4], val = S.val[4], len = by === 'vlsm' ? rand(21, 25) : rand(16, 26);
  // 192.168.x.x is only a /16 wide, so every prefix here stays inside the private ranges
  S.net[4] = `${n2ip(netOf(privateIp(), lenToMask(len)))}/${len}`;
  if (by === 'count') val.count = String(rand(3, Math.min(30, 2 ** (30 - len))));
  else if (by === 'hosts') { const l = len + rand(1, Math.min(5, 29 - len)); val.hosts = String(rand(usable(l + 1) + 1, usable(l))); }
  else {
    const names = shuffle(['Sales', 'IT', 'HR', 'Guests', 'Servers', 'Finance', 'Library', 'Staff', 'Wi-Fi']);
    const needs = []; let left = 2 ** (32 - len) - 4, l = len + 1;
    for (let k = rand(3, 5); k > 0 && l <= 29; k--) {
      if (2 ** (32 - l) > left) { l++; k++; continue; }
      needs.push(`${names.pop()} ${rand(usable(l + 1) + 1, usable(l))}`); left -= 2 ** (32 - l);
      l += rand(0, 1);
    }
    val.vlsm = [...shuffle(needs), 'WAN link 2'].join(', ');
  }
}

// the 32 bits: what was given, what was borrowed, what is left for hosts
function bits(net, from, len) {
  const b = net.toString(2).padStart(32, '0'), cls = k => k < from ? 'net' : k < len ? 'sub' : '';
  return `<div class="b32 sg-b"><div aria-hidden="true">${[0, 8, 16, 24].map(o => `<b>${[...b.slice(o, o + 8)].map((c, k) => `<i class="${cls(o + k)}">${c}</i>`).join('')}</b>`).join('')}</div></div>
    <p class="b32-key"><span class="net">${from} network</span><span class="sub">${len - from} borrowed</span><span>${32 - len} host</span></p>`;
}

const octetStep = len => { const o = Math.ceil(len / 8), v = (lenToMask(len) >>> (32 - o * 8)) & 255; return { o, v, step: 256 - v, nth: ['', '1st', '2nd', '3rd', '4th'][o] }; };
const step = (title, body) => `<li><strong>${title}</strong>${body}</li>`;
const ends = '<p>The <b>network</b> is where a block starts and the <b>broadcast</b> is the address just before the next block. The <b>first host</b> is network + 1 and the <b>last host</b> is broadcast − 1.</p>';

// ---------- IPv6 split ----------
const ord = n => ['', '1st', '2nd', '3rd'][n] || `${n}th`;
// the address written out in full, one box per hex digit (4 bits)
function digits(net, from, len) {
  const cls = d => d * 4 + 4 <= from ? 'net' : d * 4 < len ? 'sub' : '';
  return `<div class="b32 sg-b sg-hex"><div aria-hidden="true">${full6(net).map((h, i) => `<b>${[...h].map((c, k) => `<i class="${cls(i * 4 + k)}">${c}</i>`).join('')}</b>`).join('')}</div></div>
    <p class="b32-key"><span class="net">${from} network bits</span><span class="sub">${len - from} borrowed</span><span>${128 - len} left</span></p>`;
}
function working6(r) {
  const h = Math.ceil(r.len / 16), stepBy = 2 ** (16 * h - r.len), odd = [r.from, r.len].filter(x => x % 4);
  const list = Array.from({ length: Math.min(4, r.total) }, (_, i) => r.row(i).net);
  return (r.mode === 'count'
    ? step('Work out how many bits to borrow', `<p>${r.bits > 1 ? `${pow(r.bits - 1, 2 ** (r.bits - 1))} is too few for ${num(r.want)} subnets. ` : ''}${pow(r.bits, r.total)} is enough, so borrow <b>${plural(r.bits, 'bit')}</b>. This is the same as in IPv4.</p>`)
      + step('Add them to the prefix', `<p>/${r.from} + ${r.bits} = <b>/${r.len}</b>.</p>${digits(r.net, r.from, r.len)}`)
    : step('Count the bits in between', `<p>${r.len} − ${r.from} = <b>${plural(r.bits, 'bit')}</b> for subnets.</p>${digits(r.net, r.from, r.len)}`)
      + step('Turn bits into subnets', `<p>${r.total > 1e12 ? `That gives 2<sup>${r.bits}</sup>` : `${pow(r.bits, r.total)}`} subnets of size /${r.len}.</p>`))
    + step('Find the step', `<p>Each group between colons is 16 bits, so /${r.len} ends in the ${ord(h)} group. ${16 * h} − ${r.len} = ${16 * h - r.len}, and 2<sup>${16 * h - r.len}</sup> = ${num(stepBy)}${stepBy > 9 ? `, which is <b>${stepBy.toString(16)}</b> in hex` : ''}. Subnets go up by <b>${stepBy.toString(16)}</b> in the ${ord(h)} group: ${list.map(x => `<code>${x}</code>`).join(' ')}${r.total > 4 ? ' and so on' : ''}.</p>${odd.length ? `<p>One hex digit is 4 bits, and /${odd[odd.length - 1]} is not a multiple of 4, so it cuts a digit in half. Real plans mostly use /48, /52, /56, /60 and /64 to keep whole digits.</p>` : ''}`)
    + step('Read off each subnet', `${r.len === 128 ? '<p>A /128 is a single address, used for things like router loopbacks.</p>' : r.len === 127 ? '<p>This small, both addresses of a /127 can be used, which is why it suits a link between two routers.</p>' : '<p>The <b>first host</b> is the subnet plus 1. The <b>last address</b> has every remaining digit set to <b>f</b>. IPv6 has no broadcast address, so it can be used too.</p>'}${r.len < 64 ? `<p>Each /${r.len} can be split again into ${num(2 ** (64 - r.len))} LANs of /64.</p>` : r.len === 64 ? '<p>/64 is the normal size for a LAN: the other 64 bits let each device make its own address (SLAAC).</p>' : r.len === 128 ? '' : '<p>This is smaller than /64, so devices cannot make their own addresses with SLAAC. Keep LANs at /64 and use sizes like this for router links.</p>'}`);
}

// ---------- combining ----------
function workingJoin(r) {
  const v = r.v, unit = v === 4 ? 8 : 16, o = Math.min(Math.floor(r.len / unit), WIDTH[v] / unit - 1), part = v === 4 ? 'octet' : 'group';
  const val = n => v === 4 ? Number((n >> BigInt(24 - 8 * o)) & 255n) : hextets(n)[o], inPart = r.len - o * unit;
  const some = r.nets.slice(0, 8), s = r.row(0), more = (list, w) => `${list.slice(0, 8).map(x => `<code>${x}</code>`).join(' ')}${list.length > 8 ? ` and ${num(list.length - 8)} more ${w}` : ''}`;
  const rows = some.map(n => { const b = val(n.net).toString(2).padStart(unit, '0'); return `<div class="b32 sg-bin"><span>${text(v, n.net)}/${n.len}</span><div aria-hidden="true">${Array.from({ length: unit / 4 }, (_, g) => `<b>${[...b.slice(g * 4, g * 4 + 4)].map((c, k) => `<i class="${g * 4 + k < inPart ? 'net' : ''}">${c}</i>`).join('')}</b>`).join('')}</div></div>`; }).join('');
  const capped = r.same > r.len;
  return step(`Write the ${ord(o + 1)} ${part} in binary`, `<p>${o ? `The first ${o === 1 ? `${part} matches` : `${o} ${part}s match`} in every network, which is ${o * unit} bits. ${r.same < (o + 1) * unit ? `The ${ord(o + 1)} ${part} is where they stop matching.` : ''}` : r.same < unit ? `They already differ in the first ${part}.` : ''}</p>${rows}${r.nets.length > 8 ? `<p>The other ${r.nets.length - 8} follow the same pattern.</p>` : ''}`)
    + step('Count the bits that match from the left', capped
      ? `<p>One network on the list is already a /${r.len}, and it covers the rest. A summary cannot be longer than that, so the prefix is <b>/${r.len}</b>.</p>`
      : `<p>${o ? `${o * unit} + ${inPart} = ` : ''}<b>${r.len}</b> matching ${r.len === 1 ? 'bit' : 'bits'}, so the summary is a <b>/${r.len}</b>${v === 4 ? `, mask <code>${s.mask}</code>` : ''}.</p>`)
    + step('Set every other bit to 0', `<p>That leaves the network address: <code>${s.net}/${r.len}</code>.${r.len ? '' : ' With no bits in common, the only single route is the default route, so summarising these is not useful.'}</p>`)
    + step('Check what else it covers', r.extra.length
      ? `<p>The summary also covers networks that were not on your list: ${more(r.extra, 'blocks')}. A router using it would attract traffic for those too.</p><p>To cover only your networks, use ${r.exact.length === 1 ? 'this route' : `these ${r.exact.length} routes`}: ${more(r.exact, 'routes')}</p>`
      : '<p>It covers exactly the networks on your list and nothing extra.</p>')
    + (r.len ? step('Use it in a route', `<p>One line replaces ${r.nets.length}:</p><pre class="sg-cmd">${v === 4 ? `ip route ${s.net} ${s.mask} &lt;next hop&gt;` : `ipv6 route ${s.net}/${r.len} &lt;next hop&gt;`}</pre><p>On an OSPF area border router: <code>${v === 4 ? `area 1 range ${s.net} ${s.mask}` : `area 1 range ${s.net}/${r.len}`}</code></p>`) : '');
}

// ---------- wildcard masks ----------
function workingWild(r) {
  const x = r.row(0), m = x.mask.split('.'), w = x.wild.split('.'), n = 2 ** (32 - x.len), at = r.bare ? '&lt;network&gt;' : x.net;
  const sum = (a, b, c, la, lb, lc) => `<table class="sg-need sg-sum"><tbody>${[[la, a], [lb, b], [lc, c]].map(([l, o]) => `<tr><th scope="row">${l}</th>${o.map(v => `<td>${v}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const all = ['255', '255', '255', '255'];
  if (r.total > 1) {
    const lines = Array.from({ length: Math.min(r.total, 8) }, (_, i) => r.row(i));
    return step('Check whether one wildcard is enough', `<p>One wildcard mask can only cover a block whose size is a power of 2 (1, 2, 4, 8 and so on) and that starts on a multiple of that size. ${n2ip(r.from)} to ${n2ip(r.to)} is ${num(r.to - r.from + 1)} addresses and does not fit that, so it needs <b>${r.total} lines</b>.</p>`)
      + step('Take the biggest block that fits, then repeat', `<p>Start at ${n2ip(r.from)}. The biggest block that starts there and stays inside the range is ${num(2 ** (32 - x.len))} address${x.len === 32 ? '' : 'es'}, a /${x.len}. Then carry on from the next address until you reach the end.</p>`)
      + step('Get each wildcard', '<p>For each block, take the first address from the last address, octet by octet. That gives the wildcard mask.</p>')
      + step('Use them in an ACL', `<pre class="sg-cmd">${lines.map(l => `access-list 10 permit ${l.len === 32 ? `host ${l.net}` : `${l.net} ${l.wild}`}`).join('\n')}</pre>${r.total > 8 ? `<p>The other ${r.total - 8} follow the same pattern.</p>` : ''}`);
  }
  const k = Math.min(Math.floor(x.len / 8), 3), bin = ip2n(x.wild).toString(2).padStart(32, '0');
  return (r.kind === 'range'
    ? step('Take the first address from the last', `<p>Do it one octet at a time. The answer is the wildcard mask.</p>${sum(x.last.split('.'), x.first.split('.'), w, 'Last address', '− First address', 'Wildcard')}<p>This works because the range is exactly one block: ${num(n)} address${n === 1 ? '' : 'es'}, starting on a multiple of its own size.</p>`)
    : r.kind === 'wild'
      ? step('Turn the wildcard back into a mask', `<p>You gave a wildcard mask. Take each octet from 255 to get the normal mask, which is <b>/${x.len}</b>.</p>${sum(all, w, m, 'All 255s', '− Wildcard', 'Mask')}`)
      : (r.kind === 'prefix' ? step('Write the prefix as a mask', `<p>/${x.len} is mask <code>${x.mask}</code>.</p>`) : '')
        + step('Take each octet of the mask from 255', `${sum(all, m, w, 'All 255s', '− Mask', 'Wildcard')}${x.len % 8 ? `<p>Shortcut: the block size in the ${ord(k + 1)} octet is 256 − ${m[k]} = ${256 - m[k]}, and the wildcard there is always one less: <b>${w[k]}</b>.</p>` : ''}`))
    + step('See what it means', `<p>In a wildcard mask, a <b>0</b> bit means “this bit must match” and a <b>1</b> bit means “ignore this bit”. It is the mask turned inside out.</p>
      <div class="b32 sg-b"><div aria-hidden="true">${[0, 8, 16, 24].map(o => `<b>${[...bin.slice(o, o + 8)].map(c => `<i class="${c === '0' ? 'net' : ''}">${c}</i>`).join('')}</b>`).join('')}</div></div>
      <p class="b32-key"><span class="net">${x.len} must match</span><span>${32 - x.len} ignored</span></p>
      <p>${r.bare ? `It matches a block of ${num(n)} address${n === 1 ? '' : 'es'}.` : n === 1 ? `Every bit must match, so only ${x.net} does.` : `So it matches ${num(n)} addresses: ${x.first} to ${x.last}.`}</p>`)
    + step('Use it', `<p>In an ACL:</p><pre class="sg-cmd">access-list 10 permit ${at} ${x.wild}</pre>${x.len === 32 ? `<p>For one host you can write <code>host ${at}</code> instead.</p>` : x.len === 0 ? '<p>For every address you can write <code>any</code> instead.</p>' : ''}
      <p>In OSPF:</p><pre class="sg-cmd">network ${at} ${x.wild} area 0</pre>
      <p>ACLs and the OSPF and EIGRP <code>network</code> commands use the wildcard. Interfaces (<code>ip address</code>) and static routes (<code>ip route</code>) use the normal mask.</p>`);
}

function working(r) {
  if (r.mode === 'wild') return workingWild(r);
  if (r.mode === 'join') return workingJoin(r);
  if (r.v === 6) return working6(r);
  if (r.mode === 'vlsm') {
    const n0 = r.needs[0], r0 = r.row(0), r1 = r.total > 1 ? r.row(1) : null;
    return step('Sort the list, biggest first', `<p>${r.needs.map(x => num(x.hosts)).join(', ')}. Starting with the biggest keeps every block lined up on a multiple of its own size, so there are no gaps.</p>`)
      + step('Find the smallest block for each', `<p>Find the fewest host bits <i>h</i> where 2<sup><i>h</i></sup> − 2 covers the hosts. The prefix is 32 − <i>h</i>.</p>
        <table class="sg-need"><thead><tr><th>Hosts</th><th>Sum</th><th>Prefix</th><th>Block</th></tr></thead><tbody>${r.needs.map(x => { const h = 32 - x.len; return `<tr><td>${num(x.hosts)}</td><td>2<sup>${h}</sup> − 2 = ${num(usable(x.len))}</td><td>/${x.len}</td><td>${num(2 ** h)}</td></tr>`; }).join('')}</tbody></table>
        ${r.needs.some(x => x.hosts === 2) ? '<p>For a 2-host link this uses a /30. Cisco routers also accept a /31 on point-to-point links.</p>' : ''}<p>For each wildcard mask, take every octet of the mask from 255.</p>`)
      + step('Place them end to end', `<p>The first starts at ${r0.net} and is ${num(2 ** (32 - n0.len))} addresses long, so it ends at ${r0.bcast}.${r1 ? ` The next one starts straight after, at ${r1.net}. Carry on down the list.` : ''}</p>${ends}`)
      + step('Check what is left', `<p>${num(r.used)} of ${num(2 ** (32 - r.from))} addresses are used. ${r.free.length ? `Still free: ${r.free.map(f => `<code>${f}</code>`).join(' ')}` : 'Nothing is left over.'}</p>`);
  }
  const h = 32 - r.len, s = octetStep(r.len), mask = n2ip(lenToMask(r.len));
  const first = r.mode === 'count'
    ? step('Work out how many bits to borrow', `<p>${r.bits > 1 ? `${pow(r.bits - 1, 2 ** (r.bits - 1))} is too few for ${num(r.want)} subnets. ` : ''}${pow(r.bits, r.total)} is enough, so borrow <b>${plural(r.bits, 'bit')}</b>.${r.total > r.want ? ` That makes ${num(r.total)} subnets: the ${num(r.want)} you need and ${num(r.total - r.want)} spare.` : ''}</p>`)
      + step('Add them to the prefix', `<p>/${r.from} + ${r.bits} = <b>/${r.len}</b>, which is mask <code>${mask}</code>.</p>${bits(r.net, r.from, r.len)}`)
    : step('Work out how many host bits to keep', `<p>${h > 2 ? `2<sup>${h - 1}</sup> − 2 = ${num(2 ** (h - 1) - 2)} is too few for ${plural(r.want, 'host')}. ` : ''}2<sup>${h}</sup> − 2 = ${num(usable(r.len))} is enough, so keep <b>${h} host bits</b>. The 2 you take off are the network and broadcast addresses.</p>`)
      + step('Turn that into a prefix', `<p>32 − ${h} = <b>/${r.len}</b>, which is mask <code>${mask}</code>. ${r.bits ? `That borrows ${plural(r.bits, 'bit')} from the /${r.from}, so you get ${pow(r.bits, r.total)} subnet${r.total === 1 ? '' : 's'}.` : 'That is the size you started with, so the whole network is one subnet.'}</p>${bits(r.net, r.from, r.len)}`);
  const list = Array.from({ length: Math.min(4, r.total) }, (_, i) => r.row(i).net);
  return first
    + step('Find the block size', `<p>256 − ${s.v} = <b>${s.step}</b>, using the ${s.nth} octet of the mask. ${r.total > 1 ? `Networks go up in steps of ${s.step} in the ${s.nth} octet: ${list.map(x => `<code>${x}</code>`).join(' ')}${r.total > 4 ? ' and so on' : ''}.` : ''}</p>`)
    + step('Read off each subnet', `${ends}<p>Each one has 2<sup>${h}</sup> − 2 = ${num(usable(r.len))} usable hosts.</p><p>The <b>wildcard mask</b> is 255.255.255.255 − ${mask} = <code>${wildOf(r.len)}</code>. ACLs and OSPF use it.</p>`);
}

// the address space drawn to scale
function bar(r) {
  if (r.mode === 'wild') return '';
  if (r.mode === 'join') return r.parts.length > 40 ? '' : `<div class="sg-bar" aria-hidden="true">${r.parts.map(p => `<i class="${p.used ? '' : 'free'}" style="flex-grow:${p.share}">${!p.used && p.share >= 1 / 6 ? 'extra' : ''}</i>`).join('')}</div>`;
  const n = Math.min(r.total, 32), W = WIDTH[r.v || 4], all = 2 ** (W - r.from);
  if (r.total > 32) return '';
  let used = 0;
  const seg = Array.from({ length: n }, (_, i) => { const w = 2 ** (W - r.row(i).len); used += w; return `<i class="${r.mode === 'count' && i >= r.want ? 'spare' : ''}" style="flex-grow:${w / all}">${w / all >= 1 / 16 ? i + 1 : ''}</i>`; }).join('');
  return `<div class="sg-bar" aria-hidden="true">${seg}${used < all ? `<i class="free" style="flex-grow:${(all - used) / all}">${(all - used) / all >= 1 / 6 ? 'free' : ''}</i>` : ''}</div>`;
}

export function renderGen(box) {
  let shown = PAGE, res = null;
  box.innerHTML = `<form class="sg" novalidate>
      <div class="sg-tool"><div class="sg-by" role="group" aria-label="What to do">${TOOLS.map(([id, n]) => `<button type="button" data-tool="${id}">${n}</button>`).join('')}</div>
        <div class="sg-by" id="sg-ver" role="group" aria-label="IP version">${[4, 6].map(v => `<button type="button" data-v6="${v}">IPv${v}</button>`).join('')}</div></div>
      <div class="sg-f" id="sg-nf"><label for="sg-net">Network to split</label><input type="text" class="mono" id="sg-net" aria-describedby="sg-net-e" autocomplete="off" autocapitalize="off" spellcheck="false"><p id="sg-net-e" role="alert"></p></div>
      <div class="sg-by" role="group" aria-label="Split by" id="sg-by"></div>
      <div class="sg-f"><label for="sg-val"></label><textarea class="mono" id="sg-val" rows="1" aria-describedby="sg-val-e sg-val-h" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go"></textarea><p id="sg-val-h" class="sg-h"></p><p id="sg-val-e" role="alert"></p></div>
      <div class="sg-go"><button type="submit" class="btn primary" id="sg-do"></button><button type="button" class="btn" id="sg-rnd">Random</button></div>
    </form><div id="sg-out"></div>`;
  const $ = s => box.querySelector(s), net = $('#sg-net'), val = $('#sg-val'), out = $('#sg-out');
  // a long list wraps instead of running out of sight
  const grow = () => { val.style.height = 'auto'; val.style.height = `${val.scrollHeight + 2}px`; };
  const joining = () => S.tool === 'join', wilding = () => S.tool === 'wild';
  const cur = () => wilding() ? WILD : joining() ? { ...JOIN, ph: JOIN.ph[S.v] } : BY[S.v].find(b => b.id === S.by[S.v]);
  const keep = () => { if (wilding()) S.wild = val.value.trim(); else if (joining()) S.join[S.v] = val.value.trim(); else { S.net[S.v] = net.value.trim(); S.val[S.v][S.by[S.v]] = val.value.trim(); } };
  const press = (sel, on) => box.querySelectorAll(sel).forEach(x => { const y = on(x.dataset); x.classList.toggle('on', y); x.setAttribute('aria-pressed', y); });

  const fill = () => {
    const b = cur();
    $('#sg-nf').hidden = $('#sg-by').hidden = joining() || wilding(); $('#sg-ver').hidden = wilding(); // IPv6 has no wildcard masks
    $('#sg-by').innerHTML = BY[S.v].map(x => `<button type="button" data-by="${x.id}">${x.name}</button>`).join('');
    net.value = S.net[S.v]; net.placeholder = EG[S.v]; val.placeholder = b.ph;
    val.value = wilding() ? S.wild : joining() ? S.join[S.v] : S.val[S.v][S.by[S.v]];
    val.inputMode = b.num ? 'numeric' : 'text';
    $('label[for="sg-val"]').textContent = b.label;
    $('#sg-val-h').textContent = b.hint || ''; $('#sg-do').textContent = wilding() ? 'Get wildcard' : joining() ? 'Combine' : 'Split it'; grow();
    press('[data-by]', d => d.by === S.by[S.v]); press('[data-tool]', d => d.tool === S.tool); press('[data-v6]', d => +d.v6 === S.v);
  };
  const fault = (inp, msg) => {
    inp.classList.toggle('no', !!msg); inp.setAttribute('aria-invalid', !!msg);
    $(`#${inp.id}-e`).innerHTML = msg ? `${MARK.no}<span>${esc(msg)}</span>` : '';
  };

  const show = (r, k) => k === 'net' ? `${r.net}<b>/${r.len}</b>` : k === 'hosts' ? num(r.hosts) : r[k];
  const cell = (r, i, [k, label]) => `<td data-l="${label}">${S.hide ? `<button type="button" class="sg-q" data-i="${i}" data-k="${k}" aria-label="Show ${label.toLowerCase()}${solo(res) ? '' : ` of ${wilding() ? 'line' : 'subnet'} ${i + 1}`}">?</button>` : show(r, k)}</td>`;
  const rows = (a, b) => Array.from({ length: b - a }, (_, j) => {
    const i = a + j, r = res.row(i), spare = res.mode === 'count' && i >= res.want;
    const tag = res.mode === 'vlsm' ? `<span>${r.name ? `${esc(r.name)}, ` : ''}${num(r.need)} needed</span>` : spare ? '<span>spare</span>' : '';
    return `<tr class="${spare ? 'spare' : ''}">${solo(res) ? '' : `<th scope="row">${num(i + 1)}${tag}</th>`}${colsOf(res).map(c => cell(r, i, c)).join('')}</tr>`;
  }).join('');

  const draw = () => {
    const r = res, n = Math.min(shown, r.total), left = r.total - n, last = left ? r.end ? r.end() : r.row(r.total - 1) : null;
    const sum = r.mode === 'wild' ? (r.total === 1 ? `Wildcard mask ${r.row(0).wild}` : `${r.total} lines cover this range`) : r.mode === 'join' ? `${r.nets.length} networks, one route` : r.v === 6 ? `${plural(r.total, 'subnet')}, /${r.len} each` : r.mode === 'vlsm' ? `${plural(r.total, 'subnet')} from ${n2ip(r.net)}/${r.from}` : `${plural(r.total, 'subnet')}, /${r.len}, ${num(usable(r.len))} hosts each`;
    out.innerHTML = `<div class="sg-top"><h2>${S.hide ? 'Work it out, then tap to check' : sum}</h2><button type="button" class="btn small" id="sg-hide" aria-pressed="${S.hide}">${S.hide ? 'Show answers' : 'Hide answers'}</button></div>
      ${S.hide ? '' : bar(r)}
      <table class="sg-t${r.v === 6 ? ' sg-six' : ''}${solo(r) ? ' sg-one' : ''}"><thead><tr>${solo(r) ? '' : '<th scope="col">No.</th>'}${colsOf(r).map(c => `<th scope="col">${c[1]}</th>`).join('')}</tr></thead><tbody>${rows(0, n)}</tbody></table>
      ${left ? `<div class="sg-more"><button type="button" class="btn small" id="sg-more">Show ${num(Math.min(MORE, left))} more</button><p>${r.total > 1e12 ? `${num(r.total)} in total` : `${num(left)} more`}${S.hide ? '' : `. The last one is <code>${last.net}/${last.len}</code>`}</p></div>` : ''}
      ${S.hide ? '' : `<section class="sg-how"><h2>How to work it out</h2><ol>${working(r)}</ol></section>`}`;
    $('#sg-hide').onclick = () => { S.hide = !S.hide; draw(); $('#sg-hide').focus({ preventScroll: true }); };
    if (left) $('#sg-more').onclick = () => { const at = shown; shown += MORE; draw(); const row = out.querySelectorAll('tbody tr')[at]; row.tabIndex = -1; row.focus({ preventScroll: true }); };
  };

  const go = () => {
    keep(); grow(); fault(net, ''); fault(val, '');
    out.classList.remove('stale'); res = null; shown = PAGE;
    const stop = (inp, msg) => { fault(inp, msg); out.innerHTML = ''; return inp; };
    const v = S.v, inside = (el, msg) => { $(`#${el.id}-e`).innerHTML = `<span class="sg-h">${esc(msg)}</span>`; };
    if (wilding()) {
      const r = wildcard(S.wild); if (r.error) return stop(val, r.error);
      if (r.moved) inside(val, `${r.moved} is inside ${r.row(0).net}/${r.nets[0].len}, so that network was used.`);
      res = r; draw(); return null;
    }
    if (joining()) {
      const r = join(v, S.join[v]);
      if (r.error) return stop(val, r.error);
      if (r.moved.length) inside(val, `${r.moved.slice(0, 3).join('; ')}, so ${r.moved.length > 1 ? 'those networks were' : 'that network was'} used.`);
      res = r; draw(); return null;
    }
    const n = v === 6 ? parseNet6(S.net[6]) : parseNet(S.net[4]);
    if (n.error) return stop(net, n.error);
    const by = S.by[v], typed = S.val[v][by], r = v === 6 ? (by === 'count' ? byCount6 : byPrefix6)(n, typed) : split(n, by, typed);
    if (r.error) return stop(val, r.error);
    if (n.moved) { S.net[v] = net.value = `${v === 6 ? text6(n.net) : n2ip(n.net)}/${n.len}`; inside(net, `${n.moved} is inside ${S.net[v]}, so that is the network being split.`); }
    res = r; draw(); return null;
  };

  out.onclick = e => {
    const q = e.target.closest('.sg-q'); if (!q) return;
    const td = q.parentNode, r = res.row(+q.dataset.i), k = q.dataset.k;
    td.innerHTML = show(r, k);
    td.tabIndex = -1; td.focus({ preventScroll: true });
  };
  $('form').onsubmit = e => { e.preventDefault(); const bad = go(); if (bad) { bad.focus({ preventScroll: true }); bad.scrollIntoView({ block: 'center' }); } };
  for (const i of [net, val]) i.oninput = () => { grow(); fault(i, ''); out.classList.add('stale'); };
  val.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!e.repeat) $('form').requestSubmit(); } };
  $('form').onclick = e => {
    const b = e.target.closest('[data-by],[data-tool],[data-v6]'); if (!b) return;
    const d = b.dataset, again = `[data-${d.by ? `by="${d.by}` : d.tool ? `tool="${d.tool}` : `v6="${d.v6}`}"]`;
    keep();
    if (d.by) S.by[S.v] = d.by; else if (d.tool) S.tool = d.tool; else S.v = +d.v6;
    fill(); go(); $(again).focus({ preventScroll: true }); // the buttons may have been redrawn
  };
  $('#sg-rnd').onclick = () => { randomise(); fill(); go(); };
  fill(); go();
}
