// Small synthesised interface sounds (WebAudio, no files). Off until the student turns them on in a lab's header.
import { hudGet, hudSet } from './hud.js';

let ctx = null;
export const soundOn = () => !!hudGet('sound');
export function setSound(on) { hudSet('sound', !!on); if (on) play('select'); }
// [frequency, start (s), length (s), level] per note
const CUES = {
  select: [[660, 0, 0.06, 0.12]],
  link: [[440, 0, 0.07, 0.11], [660, 0.06, 0.1, 0.11]],
  objective: [[587, 0, 0.09, 0.15], [880, 0.09, 0.18, 0.15]],
  complete: [[440, 0, 0.14, 0.15], [554, 0.12, 0.14, 0.15], [659, 0.24, 0.16, 0.15], [880, 0.38, 0.5, 0.17]],
};
export function play(name) {
  if (!soundOn() || !CUES[name]) return;
  try {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    for (const [f, at, len, vol] of CUES[name]) {
      const t = ctx.currentTime + 0.01 + at, o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + len + 0.03);
    }
  } catch { /* no audio on this device */ }
}
