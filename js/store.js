// Progress storage (per device, in localStorage).
export const DOMAINS = [
  { id: '1', name: 'Network Fundamentals', weight: 20 },
  { id: '2', name: 'Network Access', weight: 20 },
  { id: '3', name: 'IP Connectivity', weight: 25 },
  { id: '4', name: 'IP Services', weight: 10 },
  { id: '5', name: 'Security Fundamentals', weight: 15 },
  { id: '6', name: 'Automation & Programmability', weight: 10 },
];
export const domainName = id => (DOMAINS.find(d => d.id === String(id)) || {}).name || 'General';

const KEY = 'ccna-prep-v1';
const blank = () => ({ q: {}, labs: {}, exams: [], flash: {}, subnet: { right: 0, total: 0 }, days: [], learn: { mods: {}, last: null } });

let state;
function load() {
  try { state = Object.assign(blank(), JSON.parse(localStorage.getItem(KEY) || '{}')); }
  catch { state = blank(); }
}
let saved = null;
export function onSave(fn) { saved = fn; }
function save() {
  state.at = Date.now(); keep(); saved?.();
}
function keep() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage unavailable */ }
}
load();

function touchDay() {
  const d = new Date().toISOString().slice(0, 10);
  if (!state.days.includes(d)) { state.days.push(d); if (state.days.length > 400) state.days.shift(); }
}

// Record a question attempt. domain = '1'..'6', topic = short string
export function recordAnswer(qid, domain, correct) {
  const r = state.q[qid] || { d: domain, r: 0, w: 0, last: 0, streak: 0 };
  r.d = domain;
  if (correct) { r.r++; r.streak++; } else { r.w++; r.streak = 0; }
  r.last = Date.now();
  state.q[qid] = r;
  touchDay(); save();
}
export const questionRecord = qid => state.q[qid];

// Questions answered wrong last time (streak 0 and at least one wrong)
export function weakQuestionIds() {
  return Object.entries(state.q).filter(([, r]) => r.w > 0 && r.streak === 0).map(([id]) => id);
}

export function domainStats() {
  const out = {};
  for (const d of DOMAINS) out[d.id] = { right: 0, total: 0 };
  for (const r of Object.values(state.q)) {
    if (!out[r.d]) continue;
    out[r.d].right += r.r; out[r.d].total += r.r + r.w;
  }
  for (const m of Object.values(state.learn?.mods || {})) {
    // finished lessons count a little toward their domain
    const d = m.domain; if (d && out[d] && m.check) { out[d].right += m.check.r; out[d].total += m.check.t; }
  }
  for (const l of Object.values(state.labs)) {
    if (l.domain && out[l.domain] && l.done) { out[l.domain].right += 3; out[l.domain].total += 3; }
  }
  return out;
}

export function recordLab(id, domain, done) {
  const l = state.labs[id] || { domain, done: false, attempts: 0 };
  l.domain = domain; l.attempts++;
  if (done && !l.done) { l.done = true; l.doneAt = Date.now(); }
  state.labs[id] = l; touchDay(); save();
}
export const labRecord = id => state.labs[id];

export function recordExam(result) { state.exams.push(result); touchDay(); save(); }
export const exams = () => state.exams.slice();

// Flashcards: Leitner boxes 0..5
const BOX_DAYS = [0, 1, 2, 4, 8, 16];
export function flashRecord(id) { return state.flash[id]; }
export function gradeFlash(id, knew) {
  const f = state.flash[id] || { box: 0, due: 0 };
  f.box = knew ? Math.min(5, f.box + 1) : 0;
  f.at = Date.now();
  f.due = Date.now() + BOX_DAYS[f.box] * 86400000;
  state.flash[id] = f; touchDay(); save();
}

export function recordSubnet(correct) {
  state.subnet.total++; if (correct) state.subnet.right++;
  touchDay(); save();
}
export const subnetStats = () => state.subnet;

export function streakDays() {
  const set = new Set(state.days);
  let n = 0; const d = new Date();
  if (!set.has(d.toISOString().slice(0, 10))) d.setDate(d.getDate() - 1);
  while (set.has(d.toISOString().slice(0, 10))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

// ---- Learn progress ----
// mods[id] = { seen: [slide numbers], topics: [codes marked studied], done, doneAt, check: {r,t,at}, box, due }
const REVIEW_DAYS = [1, 3, 7, 21, 60];
const L = () => (state.learn ||= { mods: {}, last: null });
export const learnRec = id => L().mods[id] || null;
const mod = id => (L().mods[id] ||= { seen: [], topics: [], done: false, box: -1, due: 0 });
export function markSlideSeen(id, n) {
  const m = mod(id);
  if (!m.seen.includes(n)) { m.seen.push(n); m.at = Date.now(); touchDay(); save(); }
}
export function markTopic(id, code, on = true) {
  const m = mod(id);
  const has = m.topics.includes(code);
  if (on && !has) m.topics.push(code); else if (!on && has) m.topics = m.topics.filter(c => c !== code);
  m.at = Date.now();
  touchDay(); save();
}
export function setLastLearn(last) { L().last = { ...last, at: Date.now() }; save(); }
export const lastLearn = () => L().last;
// A quick check result: completes the module and schedules the next spaced review.
export function recordLearnCheck(id, right, total, domain) {
  const m = mod(id);
  m.domain = domain; m.at = Date.now();
  m.check = { r: right, t: total, at: Date.now() };
  const good = right / total >= 0.66;
  if (!m.done && good) { m.done = true; m.doneAt = Date.now(); }
  m.box = good ? Math.min(REVIEW_DAYS.length - 1, m.box + 1) : 0;
  m.due = Date.now() + REVIEW_DAYS[m.box] * 86400000;
  touchDay(); save();
}
// Reading checkpoints: how often to ask, running score, and places to revisit after a wrong answer.
export const cpEvery = () => L().cpEvery ?? 5;            // slides between checks (0 = off)
export function setCpEvery(n) { if (n) L().cpLast = n; L().cpEvery = n; save(); }
// On/Off switch: off remembers the chosen frequency so switching back on restores it
export function toggleCheckpoints() { setCpEvery(cpEvery() ? 0 : (L().cpLast || 5)); return cpEvery(); }
export function recordCheckpoint(ok, spot) {
  const l = L();
  l.cp ||= { r: 0, t: 0 };
  l.cp.t++; if (ok) l.cp.r++;
  l.revisit ||= [];
  const key = s => `${s.mod || ''}|${s.n || ''}|${s.note || ''}|${s.sec || ''}`;
  l.revisit = l.revisit.filter(s => key(s) !== key(spot));
  if (!ok) l.revisit.unshift({ ...spot, at: Date.now() });
  if (l.revisit.length > 30) l.revisit.length = 30;
  touchDay(); save();
}
export const revisitList = () => L().revisit || [];
export const cpStats = () => L().cp || { r: 0, t: 0 };

export const learnDue = () => Object.entries(L().mods).filter(([, m]) => m.done && m.due && m.due <= Date.now()).map(([id]) => id);

export function exportData() { return JSON.stringify(state); }
export function importData(json) { state = Object.assign(blank(), JSON.parse(json)); state.epoch = Date.now(); save(); }
export function resetAll() { state = blank(); state.epoch = Date.now(); save(); }

// ---------- two copies of the same progress (this device and the private page's store) ----------
// Same text for the same content, whatever order the keys were written in.
export const canon = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(n => [n, x[n]])) : x);
export const snapshotState = () => state;
const union = (a = [], b = []) => [...new Set([...a, ...b])];
const newer = (a, b, k) => { const d = (a?.[k] || 0) - (b?.[k] || 0); return d ? d > 0 ? a : b : !b ? a : !a ? b : canon(a) >= canon(b) ? a : b; };
const each = (a = {}, b = {}, fn) => Object.fromEntries(union(Object.keys(a), Object.keys(b)).map(k => [k, a[k] && b[k] ? fn(a[k], b[k]) : a[k] || b[k]]));
// Nothing earned on either side is lost, and the result does not depend on which side is first.
export function mergeStates(a, b) {
  // a reset or an import replaces everything that was saved before it
  if ((a.epoch || 0) !== (b.epoch || 0)) { const w = (a.epoch || 0) > (b.epoch || 0) ? a : b; return mergeStates(w, w); }
  const top = newer(a, b, 'at'), low = top === a ? b : a, la = a.learn || { mods: {} }, lb = b.learn || { mods: {} };
  const out = {
    ...low, ...top,
    q: each(a.q, b.q, (x, y) => newer(x, y, 'last')),
    labs: each(a.labs, b.labs, (x, y) => ({ ...x, ...y, domain: x.domain || y.domain, done: !!(x.done || y.done), attempts: Math.max(x.attempts || 0, y.attempts || 0), ...(x.doneAt || y.doneAt ? { doneAt: Math.min(x.doneAt || Infinity, y.doneAt || Infinity) } : {}) })),
    flash: each(a.flash, b.flash, (x, y) => newer(x, y, x.at || y.at ? 'at' : 'due')),
    exams: [...new Map([...(a.exams || []), ...(b.exams || [])].map(e => [canon(e), e])).entries()].sort((x, y) => (x[1].date || 0) - (y[1].date || 0) || (x[0] < y[0] ? -1 : 1)).map(e => e[1]),
    subnet: newer(a.subnet, b.subnet, 'total'),
    days: union(a.days, b.days).sort().slice(-400),
    learn: {
      ...(low.learn || {}), ...(top.learn || {}), last: newer(la.last, lb.last, 'at') || null,
      mods: each(la.mods, lb.mods, (x, y) => { const n = newer(x, y, 'at'), o = n === x ? y : x; return { ...o, ...n, seen: union(x.seen, y.seen).sort((p, q) => p - q), done: !!(x.done || y.done) }; }),
    },
  };
  if (a.labPrefs || b.labPrefs) out.labPrefs = { ...(low.labPrefs || {}), ...(top.labPrefs || {}), seen: union(a.labPrefs?.seen, b.labPrefs?.seen).sort() };
  return structuredClone(out);
}
// Take in the stored copy. Returns true if it changed anything here.
export function mergeRemote(remote) {
  const next = mergeStates(state, Object.assign(blank(), remote));
  if (canon(next) === canon(state)) return false;
  state = next; keep(); return true;
}

// ---------- lab explain / animation preferences ----------
export function labPref(k) { const p = state.labPrefs || {}; return p[k] ?? true; }
export function setLabPref(k, v) { (state.labPrefs ||= {})[k] = !!v; save(); return !!v; }
// basic concept popups auto-play only the first time ever (they can still be replayed in each lab)
export function conceptSeen(k) { return (state.labPrefs?.seen || []).includes(k); }
export function markConceptSeen(k) { const p = (state.labPrefs ||= {}); (p.seen ||= []).includes(k) || p.seen.push(k); save(); }
