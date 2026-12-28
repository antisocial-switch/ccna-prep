import { n2ip, ip2n, isIp, lenToMask, netOf, bcastOf } from '../sim/ip.js';
import { recordSubnet, subnetStats } from '../store.js';
import { MARK } from './qrender.js';
import { rand, pick, pct, esc } from '../util.js';
import { pageHead, icon } from '../ui/lab.js';
import { renderGen } from './subgen.js';

const MODES = [
  { id: 'facts', name: 'Subnet facts', desc: 'Network, broadcast, first and last host, host count' },
  { id: 'mask', name: 'Prefix and mask', desc: 'Convert between /prefix, dotted mask and wildcard' },
  { id: 'vlsm', name: 'Hosts to prefix', desc: 'Pick the smallest subnet for a host count' },
  { id: 'same', name: 'Same subnet?', desc: 'Decide whether two hosts can talk without a router' },
  { id: 'numbers', name: 'Number systems', desc: 'Binary, decimal and hexadecimal conversions' },
  { id: 'gen', name: 'Subnet generator', desc: 'Split, combine and get wildcard masks, with the working' },
];

function randHostIp(len) {
  const a = pick([[10, rand(0, 255), rand(0, 255), rand(0, 255)], [172, rand(16, 31), rand(0, 255), rand(0, 255)], [192, 168, rand(0, 255), rand(0, 255)]]);
  let n = ip2n(a.join('.')); const m = lenToMask(len);
  if (n === netOf(n, m)) n++; if (n === bcastOf(n, m)) n--;
  return n;
}

// 32 bits of an address with the network part filled in
function bitStrip(n, len, label) {
  const b = (n >>> 0).toString(2).padStart(32, '0');
  return `<div class="b32"><span>${esc(label)}</span><div aria-hidden="true">${[0, 8, 16, 24].map(o => `<b>${[...b.slice(o, o + 8)].map((c, k) => `<i class="${o + k < len ? 'net' : ''}">${c}</i>`).join('')}</b>`).join('')}</div></div>`;
}
const bitKey = len => `<p class="b32-key"><span class="net">${len} network bits</span><span>${32 - len} host bits</span></p>`;

export function renderSubnet(view) {
  let mode = 'facts', streak = 0;

  const stats = () => { const st = subnetStats(); return st.total ? `${st.right} of ${st.total} right all-time (${pct(st.right, st.total)}%)` : 'Nothing answered yet'; };

  view.innerHTML = `${pageHead({ title: 'Subnetting', sub: 'Endless random drills, and a generator that splits or combines any network and shows the working. Aim for speed: on the exam you have about a minute per question.', art: 'subnet.webp', ghost: '/26' })}
    <div class="sn">
      <div class="sn-modes" role="group" aria-label="Drill or tool">${MODES.map(m => `<button type="button" data-m="${m.id}"><strong>${esc(m.name)}</strong><span>${esc(m.desc)}</span></button>`).join('')}</div>
      <section class="sn-stage"><p class="sn-stat"><span>Streak <strong id="streak">0</strong></span><span id="alltime"></span></p><div id="drill"></div></section>
    </div>`;

  const shell = () => {
    view.querySelectorAll('.sn-modes button').forEach(b => { const on = b.dataset.m === mode; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    view.querySelector('#alltime').textContent = stats();
    view.querySelector('.sn-stat').hidden = mode === 'gen';
    next();
  };

  // why: HTML shown under the verdict; note: extra line for a corrected answer
  const finish = (ok, box, why, note = '') => {
    recordSubnet(ok); streak = ok ? streak + 1 : 0;
    view.querySelector('#streak').textContent = streak;
    view.querySelector('#alltime').textContent = stats();
    const nb = document.createElement('div');
    nb.className = 'sn-end';
    nb.innerHTML = `<div class="explain"><strong class="pverd ${ok ? 'good' : note ? '' : 'bad'}" role="status">${ok || note ? MARK.yes : MARK.no}${ok ? 'Correct' : note ? 'Right after another try' : 'Not quite'}</strong>${note ? `<p>${note}</p>` : ''}${why}</div><button type="button" class="btn primary" id="nx">Next${icon('arrow')}</button>`;
    box.appendChild(nb);
    const btn = nb.querySelector('#nx'); btn.onclick = next;
    btn.focus({ preventScroll: true }); nb.scrollIntoView({ block: 'nearest' });
  };

  // one typed answer; norm() tidies what was typed before it is compared
  const single = (box, { q, big = '', ph, ans, norm = v => v, why }) => {
    box.innerHTML = `<p class="sn-ask">${esc(q)}</p>${big ? `<div class="sn-q">${esc(big)}</div>` : ''}<div class="sn-one"><input type="text" class="mono" id="a" aria-label="Your answer" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="e.g. ${esc(ph)}"><button type="button" class="btn primary" id="chk">Check</button></div>`;
    const a = box.querySelector('#a'), chk = box.querySelector('#chk');
    a.onkeydown = e => { if (e.key === 'Enter' && !e.repeat) { e.preventDefault(); chk.click(); } };
    chk.onclick = () => {
      const ok = norm(a.value.trim()).toUpperCase() === ans.toUpperCase();
      chk.remove(); a.readOnly = true; a.classList.add(ok ? 'ok' : 'no');
      finish(ok, box, `${ok ? '' : `<p>The answer is <code>${esc(ans)}</code>.</p>`}${why}`);
    };
    a.focus({ preventScroll: true });
  };

  const drills = {
    gen: renderGen,

    numbers(box) {
      const PV = [128, 64, 32, 16, 8, 4, 2, 1];
      const n = rand(0, 255), bin = n.toString(2).padStart(8, '0'), hex = n.toString(16).toUpperCase().padStart(2, '0');
      const kind = pick(['d2b', 'b2d', 'h2d', 'd2h', 'b2h']);
      const Q = { d2b: ['Convert this decimal number to 8-bit binary', String(n), bin, '11010110'], b2d: ['Convert this binary number to decimal', bin, String(n), '214'],
        h2d: ['Convert this hexadecimal number to decimal', hex, String(n), '201'], d2h: ['Convert this decimal number to hexadecimal', String(n), hex, 'C9'], b2h: ['Convert this binary number to hexadecimal', bin, hex, 'D6'] }[kind];
      const table = `<table class="pv"><tr>${PV.map(v => `<th>${v}</th>`).join('')}</tr><tr>${bin.split('').map(c => `<td class="${c === '1' ? 'one' : ''}">${c}</td>`).join('')}</tr></table>`;
      const how = kind === 'd2b' || kind === 'b2d' ? `${PV.filter((v, k) => bin[k] === '1').join(' + ') || '0'} = ${n}`
        : `${bin.slice(0, 4)} ${bin.slice(4)} → ${parseInt(bin.slice(0, 4), 2)} and ${parseInt(bin.slice(4), 2)} → ${hex} (${parseInt(hex[0], 16)}×16 + ${parseInt(hex[1], 16)} = ${n})`;
      const norm = v => {
        v = v.replace(/^0x/i, '').replace(/\s+/g, '');
        if (!v) return v;
        return kind === 'd2b' ? v.padStart(8, '0') : kind === 'd2h' || kind === 'b2h' ? v.padStart(2, '0') : v;
      };
      single(box, { q: Q[0], big: Q[1], ph: Q[3], ans: Q[2], norm, why: `<p class="mono">${esc(how)}</p>${table}` });
    },

    facts(box) {
      const len = rand(16, 30), ip = randHostIp(len), m = lenToMask(len);
      const net = netOf(ip, m), bc = bcastOf(ip, m);
      const ans = { net: n2ip(net), bc: n2ip(bc), first: n2ip(net + 1), last: n2ip(bc - 1), hosts: String(2 ** (32 - len) - 2) };
      box.innerHTML = `<p class="sn-ask">Work out the subnet this host is in</p><div class="sn-q">${n2ip(ip)}<b>/${len}</b></div>
        <div class="sn-grid">${[['net', 'Network address'], ['bc', 'Broadcast address'], ['hosts', 'Usable hosts'], ['first', 'First usable host'], ['last', 'Last usable host']].map(([k, l]) => `<div class="sn-f" data-f="${k}"><label for="f-${k}">${l}</label><input type="text" class="mono" id="f-${k}" aria-describedby="r-${k}" autocomplete="off" spellcheck="false"${k === 'hosts' ? ' inputmode="numeric"' : ''}><span id="r-${k}" aria-live="polite"></span></div>`).join('')}<button type="button" class="btn primary" id="chk">Check</button></div>`;
      const inputs = [...box.querySelectorAll('input')], missed = new Set();
      let over = false;
      const value = inp => inp.value.trim(), key = inp => inp.id.slice(2);
      // each field is marked as soon as it is left; a wrong one can be fixed, but the drill then counts as missed
      const judge = inp => {
        if (over) return;
        const k = key(inp), v = value(inp), r = box.querySelector('#r-' + k), f = inp.parentNode;
        const whole = k === 'hosts' ? /^\d+$/.test(v) : isIp(v), ok = v === ans[k];
        f.classList.toggle('ok', ok); f.classList.toggle('no', whole && !ok);
        if (whole && !ok) missed.add(k);
        r.innerHTML = ok ? `${MARK.yes}Right` : whole ? `${MARK.no}Try again` : v ? (k === 'hosts' ? 'Numbers only' : 'Not a full address yet') : '';
        if (inputs.every(x => value(x) === ans[key(x)])) check();
      };
      const check = () => {
        if (over) return; over = true;
        let all = true;
        for (const inp of inputs) {
          const k = key(inp), ok = value(inp) === ans[k]; all &&= ok;
          inp.readOnly = true; inp.parentNode.classList.toggle('ok', ok); inp.parentNode.classList.toggle('no', !ok);
          box.querySelector('#r-' + k).innerHTML = ok ? `${MARK.yes}Right` : `${MARK.no}<code>${esc(ans[k])}</code>`;
        }
        box.querySelector('#chk').remove();
        const bs = 2 ** (32 - len);
        const why = `<p>Mask ${n2ip(m)}. Block size ${bs >= 65536 ? bs / 65536 + ' in the 2nd octet' : bs >= 256 ? bs / 256 + ' in the 3rd octet' : bs + ' in the 4th octet'}. ${n2ip(ip)} sits between ${ans.net} and ${ans.bc}.</p>${bitStrip(ip, len, n2ip(ip))}${bitKey(len)}`;
        finish(all && !missed.size, box, why, all && missed.size ? 'A field was wrong first time, so this one does not count towards your streak.' : '');
      };
      inputs.forEach((inp, i) => {
        inp.onchange = () => judge(inp);
        inp.oninput = () => { inp.parentNode.classList.remove('ok', 'no'); box.querySelector('#r-' + key(inp)).textContent = ''; };
        inp.onkeydown = e => {
          if (e.key !== 'Enter' || e.repeat) return;
          e.preventDefault(); judge(inp); if (over) return;
          const later = [...inputs.slice(i + 1), ...inputs.slice(0, i)].find(x => !value(x));
          if (later) later.focus(); else check();
        };
      });
      box.querySelector('#chk').onclick = check;
      inputs[0].focus({ preventScroll: true });
    },

    mask(box) {
      const len = rand(8, 30), dotted = n2ip(lenToMask(len));
      const kind = pick(['toMask', 'toPrefix', 'toWild']);
      single(box, {
        q: kind === 'toMask' ? 'What is the dotted-decimal mask for this prefix?' : kind === 'toPrefix' ? 'What is the prefix length for this mask?' : `What is the wildcard mask for this prefix (${dotted})?`,
        big: kind === 'toPrefix' ? dotted : `/${len}`,
        ph: kind === 'toPrefix' ? '/24' : kind === 'toWild' ? '0.0.0.255' : '255.255.255.0',
        ans: kind === 'toMask' ? dotted : kind === 'toPrefix' ? `/${len}` : n2ip((~lenToMask(len)) >>> 0),
        norm: v => kind === 'toPrefix' && /^\d+$/.test(v) ? '/' + v : v,
        why: `${kind === 'toWild' ? `<p>Take each octet of the mask from 255. That is the same as 255.255.255.255 − ${dotted}.</p>` : ''}${bitStrip(lenToMask(len), len, `Mask ${dotted}`)}${bitKey(len)}`,
      });
    },

    vlsm(box) {
      const need = rand(2, 4000);
      let len = 30; while (2 ** (32 - len) - 2 < need) len--;
      const norm = v => {
        if (/^\d+$/.test(v)) return '/' + v;
        if (isIp(v)) { const l = [...Array(33).keys()].find(x => lenToMask(x) === ip2n(v)); if (l != null) return '/' + l; }
        return v;
      };
      single(box, { q: 'What is the smallest subnet that fits this many hosts?', big: `${need} hosts`, ph: '/24', ans: `/${len}`, norm,
        why: `<p>/${len} (${n2ip(lenToMask(len))}) gives ${2 ** (32 - len) - 2} hosts; /${len + 1} gives only ${2 ** (31 - len) - 2}.</p>` });
    },

    same(box) {
      const len = rand(20, 29), a = randHostIp(len), m = lenToMask(len);
      const same = Math.random() < 0.5;
      let b = same ? (netOf(a, m) + rand(1, 2 ** (32 - len) - 2)) >>> 0 : (bcastOf(a, m) + rand(2, 40)) >>> 0;
      if (b === a) b = (b + 1) >>> 0;
      const actual = netOf(a, m) === netOf(b, m);
      box.innerHTML = `<p class="sn-ask">Are these hosts in the same subnet?</p><div class="sn-q two"><span>${n2ip(a)}<b>/${len}</b></span><span>${n2ip(b)}<b>/${len}</b></span></div><div class="sn-yn"><button type="button" class="btn" data-v="1">Yes, same subnet</button><button type="button" class="btn" data-v="0">No, different subnets</button></div>`;
      box.querySelectorAll('[data-v]').forEach(btn => btn.onclick = () => {
        const ok = (btn.dataset.v === '1') === actual;
        box.querySelectorAll('[data-v]').forEach(x => { x.disabled = true; });
        btn.classList.add(ok ? 'ok' : 'no'); btn.insertAdjacentHTML('afterbegin', ok ? MARK.yes : MARK.no);
        finish(ok, box, `<p>${n2ip(a)} is in ${n2ip(netOf(a, m))}/${len}; ${n2ip(b)} is in ${n2ip(netOf(b, m))}/${len}.</p>${bitStrip(a, len, n2ip(a))}${bitStrip(b, len, n2ip(b))}${bitKey(len)}`);
      });
    },
  };

  const next = () => {
    drills[mode](view.querySelector('#drill'));
    const stage = view.querySelector('.sn-stage');
    if (window.scrollY && stage.getBoundingClientRect().top < 0) stage.scrollIntoView({ block: 'start' });
  };
  view.querySelectorAll('.sn-modes button').forEach(b => b.onclick = () => { mode = b.dataset.m; shell(); });
  shell();
}
