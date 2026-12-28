// When the app runs as a private page on claude.ai, progress is also kept in that page's own store, so it survives the
// browser clearing its data and follows each person between devices. Each viewer has their own copy under data/users/,
// which nobody else the page is shared with can read, the owner included. Everywhere else (laptop app) none of this runs.
import { snapshotState, mergeRemote, canon, onSave } from './store.js';

let status = 'local'; // local | connecting | saved | error
export const cloudStatus = () => status;
const set = s => { if (s !== status) { status = s; document.dispatchEvent(new CustomEvent('cloud-status')); } };
const host = () => typeof window.claude?.use === 'function';
export const hosted = host;

export async function startCloud(refresh) {
  if (!host()) return;
  window.claude.use('downloads').catch(() => {}); // ready by the time Export is pressed
  set('connecting');
  let db = null, me = null;
  try { db = await window.claude.use('db'); me = await (await window.claude.use('user'))?.id(); } catch { /* same as not available */ }
  if (!db || !me) { set('local'); return; }

  const doc = db.doc(`data/users/${me}/progress`);
  let known = null, ready = false, busy = false, dead = false, timer = 0, tries = 0;
  const later = ms => { clearTimeout(timer); timer = setTimeout(push, ms); };
  async function push() {
    if (!ready || busy || dead) return;
    const body = canon(snapshotState());
    if (body === known || (known === null && !snapshotState().at)) { // nothing new, or nothing done yet
      set('saved'); return; }
    busy = true;
    try { await doc.set({ json: body }); known = body; tries = 0; set('saved'); }
    catch (e) {
      set('error');
      if (e?.code === 'invalid_argument' && known === null) set('local'); // shared as view-only: this browser keeps the progress
      if (['invalid_argument', 'revoked', 'not_granted', 'quota_exceeded'].includes(e?.code)) dead = true;
    }
    busy = false;
    if (!dead && canon(snapshotState()) !== known) later(status === 'error' ? Math.min(60000, 4000 * 2 ** tries++) : 1200);
  }
  onSave(() => { if (ready) later(1200); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { clearTimeout(timer); push(); } });

  doc.onSnapshot(snap => {
    // only what the store itself has confirmed: an old cached copy must not count as "nothing saved yet"
    if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) return;
    const first = !ready;
    let changed = false;
    if (snap.exists) {
      try { const remote = JSON.parse(snap.data().json); changed = mergeRemote(remote); known = canon(remote); } catch { known = null; }
    }
    ready = true;
    if (changed && (first || document.hidden)) refresh();
    later(300);
  }, () => { dead = true; set('error'); });
}

// Offer a file to save. Pages on claude.ai cannot start a download themselves.
export async function saveFile(filename, text) {
  if (host()) {
    const d = await window.claude.use('downloads').catch(() => null);
    if (!d) return 'unavailable';
    try { await d.save({ filename, data: text }); return 'saved'; } catch (e) { return e?.code === 'declined' ? 'declined' : 'unavailable'; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  return 'saved';
}
