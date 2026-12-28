// A rendered object you can turn: 24 transparent frames, one full circle. Drag, swipe sideways or use the arrow keys.
// Starts as the plain still image and stays that way if any frame is missing.
const N = 24;
const load = src => new Promise((ok, fail) => { const i = new Image(); i.decoding = 'async'; i.onload = () => ok(i); i.onerror = fail; i.src = src; });

// el holds <img> (the still); dir is the folder of 00.webp to 23.webp. Returns a cleanup function.
export function turntable(el, dir, { onFrame, onReady } = {}) {
  const still = el.querySelector('img');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const off = new AbortController(), on = (t, type, fn) => t.addEventListener(type, fn, { signal: off.signal });
  let frames = null, cv = null, ctx = null, pos = 0, shown = 0, v = 0, raf = 0, drag = null, dead = false;

  const draw = () => {
    const f = ((Math.round(pos) % N) + N) % N;
    if (f === shown) return;
    shown = f;
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.drawImage(frames[f], 0, 0, cv.width, cv.height);
    el.classList.toggle('turned', f !== 0); // frame 0 is the sharper still underneath
    el.setAttribute('aria-valuenow', f * 360 / N);
    el.setAttribute('aria-valuetext', `${f * 360 / N} degrees`);
    onFrame?.(f);
  };
  const stop = () => { cancelAnimationFrame(raf); raf = 0; v = 0; };
  const coast = () => {
    v *= 0.94; pos += v; draw();
    raf = Math.abs(v) > 0.02 ? requestAnimationFrame(coast) : 0;
  };

  const start = () => {
    cv = document.createElement('canvas');
    cv.width = frames[0].naturalWidth; cv.height = frames[0].naturalHeight;
    ctx = cv.getContext('2d');
    el.append(cv);
    el.classList.add('ready');
    el.tabIndex = 0;
    for (const [k, val] of Object.entries({ role: 'slider', 'aria-label': 'Turn the 3D model', 'aria-valuemin': 0, 'aria-valuemax': 345, 'aria-valuenow': 0, 'aria-valuetext': '0 degrees' })) el.setAttribute(k, val);
    on(el, 'pointerdown', e => {
      if (e.button) return;
      stop();
      drag = { id: e.pointerId, x: e.clientX, t: e.timeStamp };
      try { el.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
      el.classList.add('dragging');
    });
    on(el, 'pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = (e.clientX - drag.x) * N / (el.clientWidth * 1.15), dt = Math.max(1, e.timeStamp - drag.t);
      drag.x = e.clientX; drag.t = e.timeStamp;
      pos += d; v = 0.6 * v + 0.4 * d * 16 / dt;
      draw();
    });
    const end = e => {
      if (!drag || e.pointerId !== drag.id) return;
      const held = e.timeStamp - drag.t > 90;
      drag = null; el.classList.remove('dragging');
      if (e.type !== 'pointerup' || held || calm.matches) stop(); else { v = Math.max(-1.2, Math.min(1.2, v)); raf = requestAnimationFrame(coast); }
    };
    on(el, 'pointerup', end);
    on(el, 'pointercancel', end); // the browser took the gesture for vertical scrolling
    on(el, 'keydown', e => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!step && e.key !== 'Home') return;
      e.preventDefault(); stop();
      pos = step ? Math.round(pos) + step : 0;
      draw();
    });
    onReady?.();
  };

  const preload = async () => {
    try {
      const url = i => `${dir}/${String(i).padStart(2, '0')}.webp`;
      const first = await load(url(0)); // one failed request, not 24, when there are no frames
      if (dead) return;
      const all = [first, ...await Promise.all(Array.from({ length: N - 1 }, (_, i) => load(url(i + 1))))];
      if (dead) return;
      await Promise.all(all.map(i => i.decode?.()));
      if (dead) return;
      frames = all; start();
    } catch { /* keep the still */ }
  };
  if (still?.complete && still.naturalWidth) preload(); else if (still) on(still, 'load', preload);

  return () => { dead = true; off.abort(); cancelAnimationFrame(raf); frames = null; };
}
