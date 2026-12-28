// IOS-style command grammar: tiny DSL -> flat patterns -> NFA-ish matcher with abbreviation,
// ambiguity detection, '?' help and tab completion.
import { isIp } from './ip.js';
import { parseIfName, IFTYPES } from './model.js';
import { PORT_NAMES } from './engine.js';

// ---- DSL ----
// keyword | <kind:name:help> | [optional ...] | (alt1 | alt2 ...) | @macro
const MACROS = {};
export function defMacro(name, dsl) { MACROS[name] = dsl; }

function tokenizeDsl(s) { return s.match(/\[|\]|\(|\)|\||<[^>]+>|@[\w-]+|[^\s[\]()|]+/g) || []; }

function parseSeq(toks, i, stops) {
  const seq = [];
  while (i < toks.length && !stops.includes(toks[i])) {
    const t = toks[i];
    if (t === '[') {
      const alts = []; let j = i + 1;
      while (true) { const [s, k] = parseSeq(toks, j, ['|', ']']); alts.push(s); j = k; if (toks[j] === ']' || j >= toks.length) break; j++; }
      seq.push({ t: 'opt', seq: alts.length === 1 ? alts[0] : [{ t: 'alt', alts }] }); i = j + 1;
    }
    else if (t === '(') {
      const alts = []; let j = i + 1;
      while (true) { const [s, k] = parseSeq(toks, j, ['|', ')']); alts.push(s); j = k; if (toks[j] === ')') break; j++; }
      seq.push({ t: 'alt', alts }); i = j + 1;
    }
    else if (t.startsWith('@')) { const [s] = parseSeq(tokenizeDsl(MACROS[t.slice(1)]), 0, []); seq.push({ t: 'alt', alts: [s] }); i++; }
    else if (t.startsWith('<')) {
      const [kind, name, help] = t.slice(1, -1).split(':');
      seq.push({ t: 'arg', k: kind, n: name || kind, h: help || '' }); i++;
    }
    else { seq.push({ t: 'kw', w: t }); i++; }
  }
  return [seq, i];
}
function expand(seq) {
  let outs = [[]];
  for (const el of seq) {
    if (el.t === 'opt') { const subs = expand(el.seq); outs = outs.flatMap(o => [o, ...subs.map(s => o.concat(s))]); }
    else if (el.t === 'alt') { const subs = el.alts.flatMap(expand); outs = outs.flatMap(o => subs.map(s => o.concat(s))); }
    else outs = outs.map(o => o.concat([el]));
  }
  return outs;
}
export function compile(dsl) { const [seq] = parseSeq(tokenizeDsl(dsl), 0, []); return expand(seq); }

// ---- argument matching ----
function portVal(t) {
  if (/^\d+$/.test(t)) return +t <= 65535 ? +t : null;
  const names = Object.keys(PORT_NAMES).filter(n => n.startsWith(t.toLowerCase()));
  if (names.includes(t.toLowerCase())) return PORT_NAMES[t.toLowerCase()];
  return names.length === 1 ? PORT_NAMES[names[0]] : null;
}
// returns array of {n: tokens consumed, v: value}
function argCons(el, toks, ti, raw) {
  const t = toks[ti].text;
  const k = el.k;
  const range = k.match(/^(\d+)-(\d+)$/);
  if (range) return /^\d+$/.test(t) && +t >= +range[1] && +t <= +range[2] ? [{ n: 1, v: +t }] : [];
  switch (k) {
    case 'ip': return isIp(t) ? [{ n: 1, v: t }] : [];
    case 'word': return [{ n: 1, v: t }];
    case 'line': return [{ n: toks.length - ti, v: raw.slice(toks[ti].pos) }];
    case 'port': { const v = portVal(t); return v == null ? [] : [{ n: 1, v }]; }
    case 'area': return (/^\d+$/.test(t) || isIp(t)) ? [{ n: 1, v: t }] : [];
    case 'vlist': return /^\d+([-,]\d+)*$/.test(t) ? [{ n: 1, v: t }] : [];
    case 'iface': {
      const out = [];
      const one = parseIfName(t);
      if (one) out.push({ n: 1, v: one });
      if (ti + 1 < toks.length && /^[a-zA-Z-]+$/.test(t)) { const two = parseIfName(t, toks[ti + 1].text); if (two) out.push({ n: 2, v: two }); }
      return out;
    }
    case 'ifrange': return [{ n: toks.length - ti, v: raw.slice(toks[ti].pos) }];
  }
  return [];
}
const ARG_HELP = { ip: 'A.B.C.D', word: 'WORD', line: 'LINE', port: '<0-65535>', area: '<0-4294967295>', vlist: 'WORD', iface: 'interface', ifrange: 'interface range' };
export function argLabel(el) { return /^\d+-\d+$/.test(el.k) ? `<${el.k}>` : ARG_HELP[el.k] || el.k.toUpperCase(); }

export function tokenize(raw) {
  const toks = []; const re = /\S+/g; let m;
  while ((m = re.exec(raw))) toks.push({ text: m[0], pos: m.index });
  return toks;
}

// Match one flat pattern. Collect outcomes.
function matchFlat(els, toks, raw, outs, pi) {
  const rec = (ei, ti, vals, kws) => {
    if (ti === toks.length) { outs.push({ pi, type: ei === els.length ? 'complete' : 'incomplete', at: ti, vals, kws, next: els[ei] }); return; }
    if (ei === els.length) { outs.push({ pi, type: 'fail', at: ti, kws }); return; }
    const el = els[ei], tok = toks[ti].text;
    if (el.t === 'kw') {
      if (el.w.toLowerCase().startsWith(tok.toLowerCase())) rec(ei + 1, ti + 1, vals, { ...kws, [ti]: el.w });
      else outs.push({ pi, type: 'fail', at: ti, kws });
      return;
    }
    const cons = argCons(el, toks, ti, raw);
    if (!cons.length) { outs.push({ pi, type: 'fail', at: ti, kws }); return; }
    for (const c of cons) {
      const nv = { ...vals, [el.n]: c.v, _list: [...(vals._list || []), c.v] };
      const nk = { ...kws }; for (let x = ti; x < ti + c.n; x++) nk[x] = el.k === 'word' || el.k === 'line' ? '#word' : '#arg';
      rec(ei + 1, ti + c.n, nv, nk);
    }
  };
  rec(0, 0, {}, {});
}

// cmds: [{pats:[flat], ...}] -> result
export function match(cmds, raw) {
  const toks = tokenize(raw);
  const outs = [];
  cmds.forEach((c, ci) => c.pats.forEach(p => matchFlat(p, toks, raw, outs, ci)));
  // a token that exactly equals some keyword at that position (in any pattern) must be that keyword
  // (only among patterns that matched identically up to that token)
  const pk = (o, ti) => { let s = ''; for (let x = 0; x < ti; x++) s += (o.kws[x] || '') + ' '; return s; };
  const exact = new Map();
  for (const o of outs) for (const [ti, k] of Object.entries(o.kws)) if (k && !k.startsWith('#') && k.toLowerCase() === toks[ti].text.toLowerCase()) exact.set(ti + '|' + pk(o, +ti), k);
  const live = outs.filter(o => {
    if (o.type === 'fail') return false;
    for (let ti = 0; ti < toks.length; ti++) {
      const k = exact.get(ti + '|' + pk(o, ti));
      if (k && o.kws[ti] !== k && o.kws[ti] !== '#arg') return false;
    }
    return true;
  });
  const resolve = list => {
    // per-token disambiguation
    for (let ti = 0; ti < toks.length; ti++) {
      const tl = toks[ti].text.toLowerCase();
      const kwsAt = new Set(list.map(o => o.kws[ti]).filter(k => k && !k.startsWith('#')));
      if (!kwsAt.size) continue;
      const exact = [...kwsAt].find(k => k.toLowerCase() === tl);
      if (exact) { list = list.filter(o => o.kws[ti] === exact || o.kws[ti] === '#arg'); }
      else {
        // prefer keywords over free words
        list = list.filter(o => o.kws[ti] !== '#word');
        const s = new Set(list.map(o => o.kws[ti]).filter(k => k && !k.startsWith('#')));
        if (s.size > 1) return { ambiguous: ti, list };
      }
    }
    return { list };
  };
  const comp = live.filter(o => o.type === 'complete');
  if (comp.length) {
    const r = resolve(comp);
    if (r.ambiguous !== undefined) return { err: 'ambiguous', at: r.ambiguous, toks };
    const o = r.list[0];
    return { ok: true, cmd: cmds[o.pi], vals: o.vals, words: toks.map((t, i) => (o.kws[i] && !o.kws[i].startsWith('#')) ? o.kws[i] : t.text), toks };
  }
  const inc = live.filter(o => o.type === 'incomplete');
  if (inc.length) {
    const r = resolve(inc);
    if (r.ambiguous !== undefined) return { err: 'ambiguous', at: r.ambiguous, toks };
    return { err: 'incomplete', toks };
  }
  const at = outs.length ? Math.max(...outs.map(o => o.at)) : 0;
  return { err: 'invalid', at, toks };
}

// '?' help. Returns {items:[[label, help]], partial:boolean}
export function help(cmds, raw, HELP) {
  const endsSpace = raw === '' || /\s$/.test(raw);
  const toks = tokenize(raw);
  const partial = endsSpace ? '' : toks.pop().text;
  const prefix = toks.map(t => t.text).join(' ');
  const outs = [];
  const ptoks = tokenize(prefix);
  cmds.forEach((c, ci) => c.pats.forEach(p => matchFlat(p, ptoks, prefix, outs, ci)));
  const items = new Map();
  let cr = false;
  for (const o of outs) {
    if (o.type === 'complete' && !partial) { cr = true; continue; }
    if (o.type !== 'incomplete') continue;
    const el = o.next;
    if (el.t === 'kw') {
      if (partial && !el.w.toLowerCase().startsWith(partial.toLowerCase())) continue;
      if (!items.has(el.w)) items.set(el.w, HELP[el.w] || '');
    } else if (partial && el.k === 'iface' && /^[a-zA-Z-]+$/.test(partial)) {
      for (const t of IFTYPES) if (t[2].startsWith(partial.toLowerCase())) items.set(t[0], '');
    } else if (!partial) {
      const lab = argLabel(el);
      if (el.k === 'iface') for (const t of IFTYPES) items.set(t[0], `${t[0]} IEEE 802.3`.replace('Loopback IEEE 802.3', 'Loopback interface').replace('Vlan IEEE 802.3', 'Catalyst Vlans').replace('Serial IEEE 802.3', 'Serial').replace('Port-channel IEEE 802.3', 'Ethernet Channel of interfaces'));
      else if (!items.has(lab)) items.set(lab, el.h || '');
    }
  }
  const arr = [...items.entries()];
  const kws = arr.filter(([k]) => !/^[<A-Z]/.test(k) || IFTYPES.some(t => t[0] === k)).sort((a, b) => a[0].localeCompare(b[0]));
  const args = arr.filter(x => !kws.includes(x));
  const all = [...args, ...kws];
  if (cr) all.push(['<cr>', '']);
  return { items: all, partial: !!partial, partialText: partial };
}

export function complete(cmds, raw, HELP) {
  if (/\s$/.test(raw) || !raw.trim()) return null;
  const h = help(cmds, raw, HELP);
  const words = h.items.map(i => i[0]).filter(w => /^[a-zA-Z]/.test(w) && w !== '<cr>');
  const p = h.partialText.toLowerCase();
  const exact = words.find(w => w.toLowerCase() === p);
  const pick = exact || (words.length === 1 ? words[0] : null);
  if (!pick) return null;
  return raw.slice(0, raw.length - h.partialText.length) + pick + ' ';
}
