// 3D lab view: devices with real front panels (every port, link LEDs), cables plugged into the exact ports,
// glowing packets that ride the cables. Three.js (vendor/three3d.js) is loaded on demand; callers keep the
// 2D diagram as a fallback when WebGL isn't available.
import { shortIf, isSub } from '../sim/model.js';
import { n2ip, maskLen } from '../sim/ip.js';
import { esc } from '../util.js';

let T = null, loading = null, glOK = null;
export function webglOK() {
  if (glOK === null) { try { const c = document.createElement('canvas'); glOK = !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { glOK = false; } }
  return glOK;
}
export const has3D = () => !!T;
export function load3D() {
  if (T) return Promise.resolve(T);
  if (!webglOK()) return Promise.reject(new Error('WebGL is not available on this device'));
  if (!loading) loading = new Promise((res, rej) => {
    if (window.THREE?.OrbitControls) { T = window.THREE; res(T); return; }
    const s = document.createElement('script');
    s.src = 'vendor/three3d.js';
    s.onload = () => { if (window.THREE?.OrbitControls) { T = window.THREE; res(T); } else rej(new Error('3D engine missing')); };
    s.onerror = () => { loading = null; rej(new Error('Could not load the 3D engine')); };
    document.head.appendChild(s);
  });
  return loading;
}

const ACCENT = { router: 0x38bdf8, switch: 0x34d399, pc: 0x818cf8, server: 0xc084fc, ap: 0x22d3ee, wlc: 0xf472b6, laptop: 0x818cf8, phone: 0x818cf8 };
const CABLE = { eth: 0x2f7bf0, serial: 0xef4444, trunk: 0xa855f7 };
export const PKT_COLORS = { '': 0xffb020, reply: 0x2ff59a, arp: 0xd18bff, ospf: 0x46a6ff, dhcp: 0xff5cb8, ttl: 0xff8a3d, bad: 0xff4d4d, tcp: 0xffd166, bpdu: 0x2dd4bf, nd: 0x22d3ee, wifi: 0x67e8f9, capwap: 0xc084fc, eap: 0xfacc15 };
const LEDC = { up: 0x46ff85, err: 0xffa31a, blk: 0xffa31a, lrn: 0xffd166, off: 0x1a1f25 };
const MARKS = { x: '✕', ok: '✓', shield: '🛡', root: '👑', lock: '🔒', wifi: '📶' };
const ROLE_ST = { fwd: 'FWD', blk: 'BLK', lrn: 'LRN', lsn: 'LSN', cut: '' };
const PPU = 232; // canvas pixels per world unit on the front panels
const physical = n => !isSub(n) && !/^(Loopback|Vlan|Port-channel)/.test(n);
const isSerial = n => /^Serial/.test(n);
const ease = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

function spec(d, dev) {
  const phys = Object.keys(dev.ifaces).filter(physical);
  if (d.look === 'ap') return { W: 1.25, H: 0.26, D: 1.1, phys };
  if (d.look === 'laptop') return { W: 1.5, H: 0.95, D: 1.1, phys };
  if (d.look === 'phone') return { W: 0.6, H: 1.0, D: 0.5, phys };
  if (d.kind === 'switch') return { W: phys.length > 30 ? 5.6 : 4.4, H: 0.44, D: 2.0, phys };
  if (d.kind === 'router') return { W: Math.min(4.4, Math.max(2.8, 1.6 + phys.length * 0.46)), H: 0.62, D: 2.3, phys };
  if (d.kind === 'server') return { W: 1.0, H: 1.9, D: 1.6, phys };
  return { W: 2.3, H: 1.3, D: 1.3, phys };
}

// ---------- canvas drawing for front panels ----------
function canvas(w, h) { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return [c, c.getContext('2d')]; }
function rr(x, cx, cy, w, h, r) { x.beginPath(); if (x.roundRect) x.roundRect(cx, cy, w, h, r); else x.rect(cx, cy, w, h); }
function metal(x, w, h, top, bot) {
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, top); g.addColorStop(1, bot);
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  x.globalAlpha = 0.05; x.fillStyle = '#fff';
  for (let i = 0; i < h; i += 2) x.fillRect(0, i, w, 1);
  x.globalAlpha = 1;
  x.strokeStyle = 'rgba(255,255,255,.16)'; x.lineWidth = 2; x.strokeRect(1, 1, w - 2, h - 2);
}
function screw(x, cx, cy) { x.fillStyle = '#7d8894'; x.beginPath(); x.arc(cx, cy, 5, 0, 7); x.fill(); x.strokeStyle = '#3a424b'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(cx - 3, cy); x.lineTo(cx + 3, cy); x.stroke(); }
function vents(x, cx, cy, w, h) { x.fillStyle = 'rgba(0,0,0,.55)'; for (let yy = cy; yy < cy + h; yy += 8) for (let xx = cx + ((yy / 8) % 2) * 4; xx < cx + w; xx += 8) { x.beginPath(); x.arc(xx, yy, 2.2, 0, 7); x.fill(); } }
function txt(x, s, cx, cy, size, color, weight = 600, align = 'left') { x.font = `${weight} ${size}px "Segoe UI",Arial,sans-serif`; x.fillStyle = color; x.textAlign = align; x.textBaseline = 'middle'; x.fillText(s, cx, cy); }
function rj45(x, p, frame = '#0a0d11') {
  const { x: cx, y: cy, w, h } = p;
  rr(x, cx - 2, cy - 2, w + 4, h + 4, 3); x.fillStyle = '#5d6772'; x.fill();
  rr(x, cx, cy, w, h, 2); x.fillStyle = frame; x.fill();
  x.fillStyle = '#020304'; x.fillRect(cx + 3, cy + 3, w - 6, h - 9);
  x.fillStyle = '#c9a54a'; for (let k = 0; k < 8; k++) x.fillRect(cx + 5 + k * (w - 10) / 8, cy + 4, Math.max(1.2, (w - 10) / 16), 4);
  x.fillStyle = frame; x.fillRect(cx + w * 0.32, cy + h - 7, w * 0.36, 7);
}
function serialConn(x, p) {
  const { x: cx, y: cy, w, h } = p;
  x.fillStyle = '#a7b0ba'; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + w, cy); x.lineTo(cx + w - 5, cy + h); x.lineTo(cx + 5, cy + h); x.closePath(); x.fill();
  x.fillStyle = '#0c0f13'; x.beginPath(); x.moveTo(cx + 4, cy + 3); x.lineTo(cx + w - 4, cy + 3); x.lineTo(cx + w - 8, cy + h - 3); x.lineTo(cx + 8, cy + h - 3); x.closePath(); x.fill();
  x.fillStyle = '#c9a54a'; for (let k = 0; k < 13; k++) x.fillRect(cx + 9 + k * (w - 18) / 13, cy + h / 2 - 1, 1.5, 3);
}

// port layouts in canvas pixels: [{ifn, x, y, w, h, kind, ledX, ledY}]
function switchLayout(sp, cw, ch) {
  const fa = sp.phys.filter(n => n.startsWith('FastEthernet'));
  const acc = fa.length ? fa : sp.phys, up = fa.length ? sp.phys.filter(n => !n.startsWith('FastEthernet')) : [];
  const cols = Math.ceil(acc.length / 2), groups = Math.ceil(cols / 6);
  const left = 178, right = up.length ? 104 : 26;
  const pitch = Math.min(40, (cw - left - right) / (cols + (groups - 1) * 0.45));
  const pw = pitch * 0.84, ph = 24, rowY = [ch / 2 - ph - 3, ch / 2 + 3];
  const out = acc.map((ifn, k) => {
    const col = Math.floor(k / 2), row = k % 2, x = left + col * pitch + Math.floor(col / 6) * pitch * 0.45;
    return { ifn, x, y: rowY[row], w: pw, h: ph, kind: 'rj45', ledX: x + pw / 2, ledY: row ? rowY[1] + ph + 6 : rowY[0] - 7 };
  });
  up.forEach((ifn, k) => {
    const x = cw - right + 26 + Math.floor(k / 2) * 40, row = k % 2;
    out.push({ ifn, x, y: rowY[row], w: 32, h: ph, kind: 'rj45', ledX: x + 16, ledY: row ? rowY[1] + ph + 6 : rowY[0] - 7 });
  });
  return out;
}
function routerLayout(sp, cw, ch) {
  const out = []; let x = 196;
  const y = ch / 2 - 12;
  for (const ifn of sp.phys.filter(n => !isSerial(n))) { out.push({ ifn, x, y, w: 40, h: 31, kind: 'rj45', ledX: x + 20, ledY: y - 11 }); x += 58; }
  const ser = sp.phys.filter(isSerial);
  if (ser.length) { x += 30; for (const ifn of ser) { out.push({ ifn, x, y: y + 2, w: 48, h: 25, kind: 'serial', ledX: x + 24, ledY: y - 9 }); x += 64; } }
  return out;
}

export class Topo3D {
  // opts: { onSelect(name), compact, portTags, demo, frameOnFocus }
  constructor(host, lab, net, opts = {}) {
    if (!T) throw new Error('3D engine not loaded');
    this.host = host; this.lab = lab; this.net = net; this.opts = opts;
    this.alive = true; this.visible = true; this.frameN = 0; this.sel = null;
    this.packets = []; this.fx = []; this.marks = []; this.tween = null; this.dims = new Map();
    this.mobile = matchMedia('(pointer:coarse)').matches;
    host.classList.add('t3'); host.innerHTML = '';
    const W = host.clientWidth || 640, H = host.clientHeight || 380;

    const r = this.renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.mobile ? 1.5 : 2));
    r.setSize(W, H);
    host.appendChild(r.domElement);
    const lr = this.labels = new T.CSS2DRenderer();
    lr.setSize(W, H); lr.domElement.className = 't3-labels';
    host.appendChild(lr.domElement);
    this.tip = document.createElement('div'); this.tip.className = 't3-tip'; this.tip.hidden = true; host.appendChild(this.tip);

    const sc = this.scene = new T.Scene();
    sc.background = this.bgTexture();
    const pm = new T.PMREMGenerator(r);
    this.env = pm.fromScene(new T.RoomEnvironment(), 0.04).texture; pm.dispose();
    sc.environment = this.env;
    sc.add(new T.HemisphereLight(0xa8c8ff, 0x0a0f16, 0.55));
    const key = new T.DirectionalLight(0xffffff, 0.75); key.position.set(-8, 16, 12); sc.add(key);
    const rim = new T.DirectionalLight(0x6aa8ff, 0.35); rim.position.set(10, 6, -12); sc.add(rim);

    this.cam = new T.PerspectiveCamera(36, W / H, 0.1, 400);
    const ctl = this.controls = new T.OrbitControls(this.cam, r.domElement);
    ctl.enableDamping = true; ctl.dampingFactor = 0.08; ctl.maxPolarAngle = 1.38; ctl.minPolarAngle = 0.12;
    ctl.minDistance = 1.6; ctl.maxDistance = 90; ctl.enableZoom = false; ctl.rotateSpeed = 0.7; ctl.panSpeed = 0.8;
    if (this.mobile) { ctl.touches = { ONE: null, TWO: T.TOUCH.DOLLY_ROTATE }; r.domElement.style.touchAction = 'pan-y'; }
    ctl.addEventListener('start', () => { this.userMoved = true; this.tween = null; this.interacting = true; });
    ctl.addEventListener('end', () => { this.interacting = false; });
    if (opts.demo) { ctl.autoRotate = true; ctl.autoRotateSpeed = 0.55; }

    this.composer = null;
    try {
      this.composer = new T.EffectComposer(r);
      this.composer.addPass(new T.RenderPass(sc, this.cam));
      this.bloom = new T.UnrealBloomPass(new T.Vector2(W, H), 0.75, 0.45, 0.72);
      this.composer.addPass(this.bloom);
      this.composer.setPixelRatio?.(r.getPixelRatio());
      this.composer.setSize(W, H);
    } catch (e) { console.warn('bloom off', e); this.composer = null; }

    this.shared();
    this.build();
    this.update();
    this.home(true);

    // events
    const el = r.domElement;
    let down = null;
    const touches = new Map(); let pinch = 0;
    el.addEventListener('pointerdown', e => {
      down = touches.size ? null : { x: e.clientX, y: e.clientY, t: performance.now() };
      if (e.pointerType === 'touch') { touches.set(e.pointerId, { x: e.clientX, y: e.clientY }); pinch = 0; }
    });
    // two-finger pinch zooms toward the point between the fingers
    el.addEventListener('pointermove', e => {
      if (!touches.has(e.pointerId)) return;
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size !== 2) return;
      const [a, b] = [...touches.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch && d > 10) this.zoom(pinch / d, this.pointAt((a.x + b.x) / 2, (a.y + b.y) / 2));
      pinch = d;
    });
    const lift = e => { touches.delete(e.pointerId); pinch = 0; };
    el.addEventListener('pointercancel', lift);
    el.addEventListener('pointerup', e => {
      const multi = touches.size > 1; lift(e);
      if (!down || multi) { down = null; return; }
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y), dt = performance.now() - down.t; down = null;
      if (moved > 7 || dt > 600) return;
      const hit = this.pick(e);
      // double-click / double-tap: fly to that device (or back to the whole network on empty space)
      if (this.tappedTwice('c:' + (hit?.dev || ''), e)) { if (hit?.dev) this.flyTo(hit.dev); else this.home(); return; }
      if (hit?.port) this.showTip(hit, e, true);
      if (hit?.dev) opts.onSelect?.(hit.dev);
    });
    el.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && !e.buttons) this.hover(e); });
    el.addEventListener('pointerleave', () => { this.tip.hidden = true; this.setHover(null); });
    el.addEventListener('wheel', e => {
      if (!(e.ctrlKey || this.host.classList.contains('big') || this.opts.compact || document.fullscreenElement)) { this.flashHint(); return; }
      e.preventDefault();
      const dy = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1);
      this.zoom(Math.min(1.3, Math.max(0.77, Math.exp(dy * 0.0016))), this.pointAt(e.clientX, e.clientY));
    }, { passive: false });
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host);
    this.io = new IntersectionObserver(es => { this.visible = es[0].isIntersecting; }); this.io.observe(host);
    this.onVis = () => { if (!document.hidden) this.last = 0; };
    document.addEventListener('visibilitychange', this.onVis);
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
    if (opts.demo) this.demoTimer = setInterval(() => this.demoTraffic(), 1500);
  }

  // CSS2D element anchored above (or centred on) a 3D point
  css2d(el, mode = 'above') { const w = document.createElement('div'); w.className = 't3-anc ' + mode; w.appendChild(el); return new T.CSS2DObject(w); }
  // ---------- shared resources ----------
  bgTexture() {
    const [c, x] = canvas(16, 512);
    const g = x.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, '#0d1824'); g.addColorStop(0.55, '#09111a'); g.addColorStop(1, '#05080c');
    x.fillStyle = g; x.fillRect(0, 0, 16, 512);
    return this.track(new T.CanvasTexture(c));
  }
  track(o) { (this._res ||= []).push(o); return o; }
  shared() {
    const [gc, gx] = canvas(64, 64);
    const g = gx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    gx.fillStyle = g; gx.fillRect(0, 0, 64, 64);
    this.glowTex = this.track(new T.CanvasTexture(gc));
    const [sc, sx] = canvas(128, 128);
    const s = sx.createRadialGradient(64, 64, 10, 64, 64, 64);
    s.addColorStop(0, 'rgba(0,0,0,.75)'); s.addColorStop(0.6, 'rgba(0,0,0,.35)'); s.addColorStop(1, 'rgba(0,0,0,0)');
    sx.fillStyle = s; sx.fillRect(0, 0, 128, 128);
    this.shadowTex = this.track(new T.CanvasTexture(sc));
    const [fc, fx] = canvas(256, 8);
    const f = fx.createLinearGradient(0, 0, 256, 0);
    f.addColorStop(0, 'rgba(255,255,255,0)'); f.addColorStop(0.72, 'rgba(255,255,255,0)'); f.addColorStop(0.9, 'rgba(255,255,255,.9)'); f.addColorStop(0.94, 'rgba(255,255,255,1)'); f.addColorStop(1, 'rgba(255,255,255,0)');
    fx.fillStyle = f; fx.fillRect(0, 0, 256, 8);
    this.flowTex = this.track(new T.CanvasTexture(fc)); this.flowTex.wrapS = T.RepeatWrapping;
    this.geo = {
      led: this.track(new T.BoxGeometry(0.05, 0.026, 0.012)),
      pkt: this.track(new T.SphereGeometry(0.075, 16, 12)),
      shell: this.track(new T.SphereGeometry(0.12, 20, 14)),
      ring: this.track(new T.RingGeometry(0.92, 1, 64)),
    };
  }

  // ---------- build the room ----------
  build() {
    const { lab, net } = this;
    const specs = Object.fromEntries(lab.devices.map(d => [d.name, spec(d, net.devs[d.name])]));
    // scale the 2D layout (separately across and in depth) until no two devices overlap
    const ds = lab.devices;
    let Sx = 0.016, Sz = 0.016;
    for (let it = 0; it < 80; it++) {
      let moved = false;
      for (let i = 0; i < ds.length; i++) for (let j = i + 1; j < ds.length; j++) {
        const a = ds[i], b = ds[j], A = specs[a.name], B = specs[b.name];
        const dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y);
        const nx = (A.W + B.W) / 2 + 0.8, nz = (A.D + B.D) / 2 + 1.2;
        if (dx * Sx >= nx || dy * Sz >= nz) continue;
        const rx = dx ? nx / dx / Sx : Infinity, rz = dy ? nz / dy / Sz : Infinity;
        if (rx <= rz) Sx = nx / dx; else Sz = nz / dy;
        moved = true;
      }
      if (!moved) break;
    }
    Sx = Math.min(Sx, 0.07); Sz = Math.min(Sz, 0.07);
    const xs = ds.map(d => d.x), ys = ds.map(d => d.y);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    this.devs = new Map(); this.ports = new Map(); this.hits = []; this.bodies = [];
    for (const d of ds) this.buildDevice(d, specs[d.name], (d.x - cx) * Sx, (d.y - cy) * Sz);
    // floor sized to the room
    let ext = 0; for (const o of this.devs.values()) ext = Math.max(ext, Math.abs(o.g.position.x) + o.sp.W, Math.abs(o.g.position.z) + o.sp.D);
    this.floor(Math.max(30, ext * 2.6));
    this.cables = [];
    for (const l of net.links) this.buildCable(l);
    // wireless associations: a dashed radio path between an AP and each client
    this.airs = [];
    for (const [a, b] of lab.air || []) {
      const A = this.devs.get(a), B = this.devs.get(b); if (!A || !B) continue;
      const pA = A.g.position.clone().setY(A.top - 0.2), pB = B.g.position.clone().setY(B.top - 0.15);
      const curve = new T.QuadraticBezierCurve3(pA, pA.clone().lerp(pB, 0.5).setY(Math.max(pA.y, pB.y) + 0.7), pB);
      const line = new T.Line(this.track(new T.BufferGeometry().setFromPoints(curve.getPoints(48))), new T.LineDashedMaterial({ color: 0x67e8f9, dashSize: 0.16, gapSize: 0.12, transparent: true, opacity: 0.6 }));
      line.computeLineDistances(); this.scene.add(line);
      this.airs.push({ a, b, curve, line, len: curve.getLength(), dim: 0, dimTo: 0 });
    }
    const ringMat = new T.MeshBasicMaterial({ color: 0x3ddc97, transparent: true, opacity: 0.8, depthWrite: false, side: T.DoubleSide });
    this.selRing = new T.Mesh(this.geo.ring, ringMat); this.selRing.rotation.x = -Math.PI / 2; this.selRing.visible = false;
    this.scene.add(this.selRing);
    const hp = this.hoverPort = new T.Mesh(this.track(new T.PlaneGeometry(1, 1)), new T.MeshBasicMaterial({ color: 0x8fd3ff, transparent: true, opacity: 0.55, depthWrite: false }));
    hp.visible = false; this.scene.add(hp);
  }
  floor(size) {
    const N = 1024, [c, x] = canvas(N, N), cell = N / (size / 1.0);
    x.strokeStyle = 'rgba(80,150,210,.22)'; x.lineWidth = 1;
    for (let p = (N / 2) % cell; p < N; p += cell) { x.beginPath(); x.moveTo(p, 0); x.lineTo(p, N); x.stroke(); x.beginPath(); x.moveTo(0, p); x.lineTo(N, p); x.stroke(); }
    x.globalCompositeOperation = 'destination-in';
    const g = x.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2);
    g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.55, 'rgba(0,0,0,.65)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, N, N);
    const tex = this.track(new T.CanvasTexture(c));
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const m = new T.Mesh(this.track(new T.PlaneGeometry(size, size)), new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.y = -0.002; this.scene.add(m);
    // soft glow pool in the middle
    const pool = new T.Mesh(this.track(new T.PlaneGeometry(size * 0.7, size * 0.7)), new T.MeshBasicMaterial({ map: this.glowTex, color: 0x0f3a5c, transparent: true, opacity: 0.5, depthWrite: false, blending: T.AdditiveBlending }));
    pool.rotation.x = -Math.PI / 2; pool.position.y = -0.001; this.scene.add(pool);
  }

  mat(o, m) { o.mats.push({ m, c: m.color.clone(), e: m.emissive?.clone() }); return m; }
  buildDevice(d, sp, X, Z) {
    const g = new T.Group(); g.position.set(X, 0, Z); g.userData.dev = d.name;
    const o = { d, sp, g, mats: [], leds: [], dim: 0, dimTo: 0 };
    this.devs.set(d.name, o);
    const look = d.look || d.kind;
    const accent = ACCENT[look] || ACCENT[d.kind] || ACCENT.pc;
    // contact shadow
    const sh = new T.Mesh(this.track(new T.PlaneGeometry(sp.W + 1.2, sp.D + 1.2)), new T.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.004; g.add(sh);
    if (look === 'ap') this.buildAp(o, accent);
    else if (look === 'laptop') this.buildLaptop(o, accent);
    else if (look === 'phone') this.buildPhone(o, accent);
    else if (d.kind === 'router' || d.kind === 'switch') this.buildBox(o, accent);
    else if (d.kind === 'server') this.buildServer(o, accent);
    else this.buildPc(o, accent);
    // label
    const lbl = document.createElement('div');
    lbl.className = `t3-lbl k-${look}`;
    lbl.addEventListener('click', e => { if (this.tappedTwice('l:' + d.name, e)) this.flyTo(d.name); else this.opts.onSelect?.(d.name); });
    const lo = this.css2d(lbl); lo.position.set(0, o.top + 0.12, 0); g.add(lo);
    o.label = lbl;
    this.scene.add(g);
  }
  face(o, canvasEl, w, h, cx, cy, cz, layout) {
    const tex = this.track(new T.CanvasTexture(canvasEl));
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const m = this.mat(o, new T.MeshStandardMaterial({ map: tex, metalness: 0.35, roughness: 0.55, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.22, envMapIntensity: 0.6 }));
    const p = new T.Mesh(this.track(new T.PlaneGeometry(w, h)), m); p.position.set(cx, cy, cz); o.g.add(p);
    const cw = canvasEl.width, ch = canvasEl.height;
    for (const L of layout || []) {
      const lx = cx - w / 2 + (L.x + L.w / 2) / cw * w, ly = cy + h / 2 - (L.y + L.h / 2) / ch * h;
      const led = new T.Mesh(this.geo.led, new T.MeshBasicMaterial({ color: LEDC.off }));
      led.position.set(cx - w / 2 + L.ledX / cw * w, cy + h / 2 - L.ledY / ch * h, cz + 0.006); o.g.add(led);
      const hit = new T.Mesh(this.track(new T.BoxGeometry(L.w / cw * w * 1.15, L.h / ch * h * 1.3, 0.06)), new T.MeshBasicMaterial());
      hit.visible = false; hit.position.set(lx, ly, cz + 0.02); hit.userData = { dev: o.d.name, port: L.ifn }; o.g.add(hit);
      this.hits.push(hit);
      const port = { dev: o.d.name, ifn: L.ifn, local: new T.Vector3(lx, ly, cz), w: L.w / cw * w, h: L.h / ch * h, led, kind: L.kind, state: 'off', burst: 0, flick: Math.random() * 4000 };
      o.leds.push(port);
      this.ports.set(o.d.name + '|' + L.ifn, port);
    }
    return { tex, canvas: canvasEl, mesh: p };
  }
  body(o, geo, color, pos, metal = 0.7, rough = 0.34) {
    const m = new T.Mesh(this.track(geo), this.mat(o, new T.MeshStandardMaterial({ color, metalness: metal, roughness: rough, envMapIntensity: 0.9 })));
    m.position.copy(pos); m.userData = { dev: o.d.name }; o.g.add(m); this.bodies.push(m); return m;
  }
  stripe(o, w, y, z, color) {
    const m = new T.Mesh(this.track(new T.BoxGeometry(w, 0.014, 0.014)), new T.MeshBasicMaterial({ color })); m.position.set(0, y, z); o.g.add(m);
    o.stripe = m; this.mat(o, m.material);
  }
  buildBox(o, accent) {
    const { sp, d } = o, dev = this.net.devs[d.name];
    const feet = 0.05, wlc = d.look === 'wlc';
    o.chassis = this.body(o, new T.RoundedBoxGeometry(sp.W, sp.H, sp.D, 3, 0.045), wlc ? 0x2e2540 : d.kind === 'router' ? 0x1e2f40 : 0x2a3541, new T.Vector3(0, feet + sp.H / 2, 0));
    o.feet = feet;
    // rack ears
    for (const s of [-1, 1]) this.body(o, new T.BoxGeometry(0.16, sp.H * 0.92, 0.03), 0x3b4652, new T.Vector3(s * (sp.W / 2 + 0.07), feet + sp.H / 2, sp.D / 2 - 0.12), 0.8, 0.3);
    const fw = sp.W - 0.07, fh = sp.H - 0.07;
    const [c, x] = canvas(fw * PPU, fh * PPU), cw = c.width, ch = c.height;
    metal(x, cw, ch, wlc ? '#4a3d63' : d.kind === 'router' ? '#30455a' : '#3a4654', wlc ? '#251d36' : d.kind === 'router' ? '#1a2633' : '#222b35');
    const layout = d.kind === 'switch' ? switchLayout(sp, cw, ch) : routerLayout(sp, cw, ch);
    screw(x, 10, ch / 2); screw(x, cw - 10, ch / 2);
    txt(x, d.kind === 'switch' ? 'CATALYST' : wlc ? 'WLC' : 'ISR', 26, ch * 0.3, 15, wlc ? '#f0abfc' : '#9fb3c6', 700);
    txt(x, dev.model || '', 26, ch * 0.3 + 19, 13, '#dbe6f0', 600);
    txt(x, d.kind === 'switch' ? 'SYST  STAT' : 'PWR  SYS', 26, ch * 0.72, 10, '#7f93a6', 600);
    if (d.kind === 'switch') {
      vents(x, 120, 12, 44, ch - 24);
      const g1 = layout.filter(p => p.ifn.startsWith('Fast')); if (g1.length) txt(x, 'FastEthernet', g1[0].x, ch - 5, 9, '#7f93a6', 600);
      const gu = layout.filter(p => !p.ifn.startsWith('Fast') && layout.some(q => q.ifn.startsWith('Fast'))); if (gu.length) txt(x, 'Gig', gu[0].x, ch - 5, 9, '#7f93a6', 600);
    } else {
      vents(x, cw - 120, 14, 100, ch - 28);
      const ser = layout.filter(p => p.kind === 'serial');
      if (ser.length) {
        const x0 = ser[0].x - 14, x1 = ser[ser.length - 1].x + ser[ser.length - 1].w + 14;
        rr(x, x0, 10, x1 - x0, ch - 20, 6); x.fillStyle = '#4a5560'; x.fill(); x.strokeStyle = '#8b96a1'; x.lineWidth = 1.5; x.stroke();
        txt(x, 'SERIAL WIC/NIM', x0 + 6, 20, 9, '#d6dee6', 700);
        screw(x, x0 + 8, ch - 18); screw(x, x1 - 8, ch - 18);
      }
      // console / aux (decorative)
      const cx0 = cw - 112;
      rj45(x, { x: cx0, y: ch - 46, w: 30, h: 24 }, '#123c6b'); txt(x, 'CON', cx0 + 15, ch - 56, 9, '#8fb8e6', 700, 'center');
      rj45(x, { x: cx0 + 42, y: ch - 46, w: 30, h: 24 }); txt(x, 'AUX', cx0 + 57, ch - 56, 9, '#9aa7b3', 700, 'center');
    }
    for (const p of layout) {
      if (p.kind === 'serial') serialConn(x, p); else rj45(x, p);
      if (d.kind === 'router') txt(x, shortIf(p.ifn).replace(/(\D+)/, '$1 '), p.x + p.w / 2, p.y + p.h + 12, 10.5, '#c7d3de', 600, 'center');
    }
    this.face(o, c, fw, fh, 0, feet + sp.H / 2, sp.D / 2 + 0.003, layout);
    // system LEDs (always green)
    for (let k = 0; k < 2; k++) {
      const led = new T.Mesh(this.geo.led, new T.MeshBasicMaterial({ color: LEDC.up }));
      led.position.set(-fw / 2 + (26 + 8 + k * 30) / PPU, feet + sp.H / 2 + fh / 2 - ch * 0.84 / PPU, sp.D / 2 + 0.01);
      o.g.add(led); this.mat(o, led.material);
    }
    this.stripe(o, sp.W * 0.96, feet + 0.012, sp.D / 2 + 0.01, accent);
    o.top = feet + sp.H;
  }
  buildPc(o, accent) {
    const { d } = o;
    // monitor
    const mx = -0.42;
    this.body(o, new T.BoxGeometry(0.5, 0.03, 0.34), 0x2b323b, new T.Vector3(mx, 0.015, 0.05));
    this.body(o, new T.BoxGeometry(0.08, 0.34, 0.06), 0x2b323b, new T.Vector3(mx, 0.2, 0.0));
    this.body(o, new T.RoundedBoxGeometry(1.5, 0.98, 0.07, 2, 0.03), 0x15191f, new T.Vector3(mx, 0.82, 0.03), 0.5, 0.4);
    const [sc] = canvas(512, 324);
    const scr = new T.Mesh(this.track(new T.PlaneGeometry(1.4, 0.88)), null);
    const tex = this.track(new T.CanvasTexture(sc));
    scr.material = this.mat(o, new T.MeshBasicMaterial({ map: tex }));
    scr.position.set(mx, 0.82, 0.068); o.g.add(scr);
    o.screen = { canvas: sc, tex, key: '' };
    // tower
    const tx = 0.86;
    this.body(o, new T.RoundedBoxGeometry(0.52, 1.22, 1.2, 2, 0.04), 0x222a33, new T.Vector3(tx, 0.62, 0));
    const [c, x] = canvas(0.46 * PPU, 1.14 * PPU);
    metal(x, c.width, c.height, '#2f3a46', '#1c232b');
    x.fillStyle = '#0d1116'; for (let k = 0; k < 2; k++) x.fillRect(12, 18 + k * 26, c.width - 24, 16);
    vents(x, 16, 90, c.width - 32, 70);
    txt(x, 'NIC', c.width / 2, c.height - 74, 11, '#9fb0c0', 700, 'center');
    const layout = o.sp.phys.slice(0, 1).map(ifn => ({ ifn, x: c.width / 2 - 21, y: c.height - 62, w: 42, h: 32, kind: 'rj45', ledX: c.width / 2 + 28, ledY: c.height - 68 }));
    for (const p of layout) rj45(x, p);
    this.face(o, c, 0.46, 1.14, tx, 0.62, 0.603, layout);
    // power button ring
    const pw = new T.Mesh(this.track(new T.RingGeometry(0.035, 0.05, 24)), new T.MeshBasicMaterial({ color: accent }));
    pw.position.set(tx, 1.0, 0.61); o.g.add(pw); this.mat(o, pw.material);
    this.stripe(o, 2.2, 0.01, 0.62, accent); o.stripe.position.x = 0.2;
    o.top = 1.32;
  }
  buildServer(o, accent) {
    const { sp } = o;
    this.body(o, new T.RoundedBoxGeometry(sp.W, sp.H, sp.D, 2, 0.05), 0x1d232b, new T.Vector3(0, sp.H / 2 + 0.03, 0));
    const fw = sp.W - 0.1, fh = sp.H - 0.12;
    const [c, x] = canvas(fw * PPU, fh * PPU);
    metal(x, c.width, c.height, '#2a323c', '#161b21');
    for (let k = 0; k < 6; k++) { rr(x, 14, 20 + k * 40, c.width - 28, 30, 4); x.fillStyle = '#0c1014'; x.fill(); x.fillStyle = '#39424c'; x.fillRect(22, 30 + k * 40, c.width - 80, 3); }
    txt(x, 'SERVER', c.width / 2, c.height - 112, 14, '#c9d4de', 700, 'center');
    const svc = (this.net.devs[o.d.name].services || []).slice(0, 3).join(' · ').toUpperCase();
    if (svc) txt(x, svc, c.width / 2, c.height - 94, 10, '#a78bfa', 700, 'center');
    const layout = sp.phys.slice(0, 1).map(ifn => ({ ifn, x: c.width / 2 - 21, y: c.height - 64, w: 42, h: 32, kind: 'rj45', ledX: c.width / 2 + 28, ledY: c.height - 70 }));
    for (const p of layout) rj45(x, p);
    this.face(o, c, fw, fh, 0, sp.H / 2 + 0.03, sp.D / 2 + 0.004, layout);
    o.drives = [];
    for (let k = 0; k < 6; k++) {
      const led = new T.Mesh(this.geo.led, new T.MeshBasicMaterial({ color: 0x38bdf8 }));
      led.position.set(fw / 2 - 30 / PPU, sp.H / 2 + 0.03 + fh / 2 - (35 + k * 40) / PPU, sp.D / 2 + 0.012); o.g.add(led);
      o.drives.push(led);
    }
    this.stripe(o, sp.W * 0.92, 0.04, sp.D / 2 + 0.012, accent);
    o.top = sp.H + 0.03;
  }

  // wireless access point: white slab on feet, two antennas, PoE port on the front, radio waves on top
  buildAp(o, accent) {
    const { sp } = o, feet = 0.06;
    o.chassis = this.body(o, new T.RoundedBoxGeometry(sp.W, sp.H, sp.D, 4, 0.1), 0x5f6b78, new T.Vector3(0, feet + sp.H / 2, 0), 0.1, 0.7);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) this.body(o, new T.CylinderGeometry(0.05, 0.05, feet, 10), 0x2a313a, new T.Vector3(sx * (sp.W / 2 - 0.2), feet / 2, sz * (sp.D / 2 - 0.2)));
    const ring = new T.Mesh(this.track(new T.RingGeometry(0.15, 0.21, 40)), new T.MeshBasicMaterial({ color: accent }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(0, feet + sp.H + 0.004, 0); o.g.add(ring); this.mat(o, ring.material);
    for (const s of [-1, 1]) {
      const a = this.body(o, new T.CylinderGeometry(0.03, 0.045, 0.56, 12), 0x1d232b, new T.Vector3(s * (sp.W / 2 - 0.17), feet + sp.H + 0.26, -sp.D / 2 + 0.17), 0.3, 0.5);
      a.rotation.z = s * 0.14;
    }
    const fw = sp.W * 0.72, fh = sp.H - 0.07;
    const [c, x] = canvas(fw * PPU, fh * PPU);
    metal(x, c.width, c.height, '#9aa5b1', '#7b8794');
    txt(x, 'AP', 10, c.height / 2, 14, '#334155', 800);
    const layout = o.sp.phys.slice(0, 1).map(ifn => ({ ifn, x: c.width / 2 - 18, y: c.height / 2 - 14, w: 36, h: 28, kind: 'rj45', ledX: c.width / 2 + 34, ledY: c.height / 2 }));
    for (const p of layout) rj45(x, p);
    txt(x, 'PoE', c.width / 2 + 44, c.height / 2, 11, '#475569', 700);
    this.face(o, c, fw, fh, 0, feet + sp.H / 2, sp.D / 2 + 0.004, layout);
    o.waves = [0, 1, 2].map(k => {
      const m = new T.Mesh(this.geo.ring, new T.MeshBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide }));
      m.rotation.x = -Math.PI / 2; m.position.set(0, feet + sp.H + 0.06, 0); o.g.add(m); return { m, ph: k / 3 };
    });
    o.feet = feet; o.top = feet + sp.H + 0.58;
  }
  screenMesh(o, parent, w, h, cw, chh, pos, tall) {
    const [sc] = canvas(cw, chh);
    const tex = this.track(new T.CanvasTexture(sc));
    const scr = new T.Mesh(this.track(new T.PlaneGeometry(w, h)), this.mat(o, new T.MeshBasicMaterial({ map: tex })));
    scr.position.copy(pos); parent.add(scr);
    o.screen = { canvas: sc, tex, key: '', tall };
  }
  buildLaptop(o) {
    const W = 1.4, D = 0.95;
    this.body(o, new T.RoundedBoxGeometry(W, 0.06, D, 2, 0.02), 0x3f4854, new T.Vector3(0, 0.03, 0.1), 0.5, 0.5);
    const kb = new T.Mesh(this.track(new T.PlaneGeometry(W * 0.86, D * 0.46)), this.mat(o, new T.MeshStandardMaterial({ color: 0x1b2027, roughness: 0.8 })));
    kb.rotation.x = -Math.PI / 2; kb.position.set(0, 0.062, 0.0); o.g.add(kb);
    const tp = new T.Mesh(this.track(new T.PlaneGeometry(W * 0.28, D * 0.2)), this.mat(o, new T.MeshStandardMaterial({ color: 0x2b323b, roughness: 0.6 })));
    tp.rotation.x = -Math.PI / 2; tp.position.set(0, 0.062, D * 0.4); o.g.add(tp);
    const lid = new T.Group(); lid.position.set(0, 0.06, 0.1 - D / 2); lid.rotation.x = -0.26; o.g.add(lid);
    const shell = new T.Mesh(this.track(new T.RoundedBoxGeometry(W, 0.9, 0.04, 2, 0.02)), this.mat(o, new T.MeshStandardMaterial({ color: 0x3f4854, metalness: 0.5, roughness: 0.5, envMapIntensity: 0.7 })));
    shell.position.set(0, 0.45, -0.02); shell.userData = { dev: o.d.name }; lid.add(shell); this.bodies.push(shell);
    this.screenMesh(o, lid, W * 0.92, 0.8, 512, 300, new T.Vector3(0, 0.46, 0.002));
    o.top = 1.0;
  }
  buildPhone(o) {
    this.body(o, new T.BoxGeometry(0.5, 0.08, 0.36), 0x2b323b, new T.Vector3(0, 0.04, 0));
    const ph = new T.Group(); ph.position.set(0, 0.08, 0); ph.rotation.x = -0.22; o.g.add(ph);
    const shell = new T.Mesh(this.track(new T.RoundedBoxGeometry(0.48, 0.94, 0.045, 2, 0.05)), this.mat(o, new T.MeshStandardMaterial({ color: 0x111418, metalness: 0.5, roughness: 0.3 })));
    shell.position.set(0, 0.47, 0); shell.userData = { dev: o.d.name }; ph.add(shell); this.bodies.push(shell);
    this.screenMesh(o, ph, 0.42, 0.86, 300, 600, new T.Vector3(0, 0.47, 0.024), true);
    o.top = 1.05;
  }
  // the circuit board under the lid, shown by xray(): which chip does what
  buildInside(o) {
    if (o.inside) return o.inside;
    const { sp, d } = o, sw = d.kind === 'switch';
    const bw = sp.W - 0.18, bd = sp.D - 0.22;
    const [c, x] = canvas(bw * 190, bd * 190), W = c.width, H = c.height;
    const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#0e4430'); g.addColorStop(1, '#06261a');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.strokeStyle = 'rgba(140,255,200,.07)'; x.lineWidth = 1;
    for (let k = 0; k < W; k += 18) { x.beginPath(); x.moveTo(k, 0); x.lineTo(k, H); x.stroke(); }
    const chips = sw ? [
      ['SWITCHING ASIC', 'MAC address table (CAM)', 0.5, 0.4, 0.3, 0.32, '#46ff85'],
      ['CPU', 'STP · CDP · SSH', 0.17, 0.3, 0.17, 0.24, '#38bdf8'],
      ['DRAM', 'running-config', 0.84, 0.26, 0.2, 0.18, '#fbbf24'],
      ['FLASH', 'IOS · vlan.dat', 0.84, 0.56, 0.2, 0.16, '#c084fc'],
      ['NVRAM', 'startup-config', 0.17, 0.62, 0.17, 0.14, '#f472b6'],
    ] : [
      ['CPU', 'routing decisions', 0.46, 0.36, 0.24, 0.3, '#38bdf8'],
      ['DRAM', 'running-config · route & ARP tables', 0.8, 0.28, 0.26, 0.2, '#fbbf24'],
      ['NVRAM', 'startup-config', 0.15, 0.28, 0.2, 0.16, '#f472b6'],
      ['FLASH', 'IOS image', 0.15, 0.58, 0.2, 0.16, '#c084fc'],
      ['ROM', 'bootstrap · POST', 0.8, 0.6, 0.18, 0.14, '#94a3b8'],
    ];
    const [, , mx, my] = chips[0];
    x.strokeStyle = 'rgba(80,255,170,.5)'; x.lineWidth = 2.5;
    for (const p of o.leds) { const u = (p.local.x + sp.W / 2) / sp.W * W; x.beginPath(); x.moveTo(u, H); x.lineTo(u, H * 0.84); x.lineTo(mx * W + (u - W / 2) * 0.15, my * H + 10); x.stroke(); }
    x.strokeStyle = 'rgba(250,204,21,.45)';
    for (const ch of chips.slice(1)) { x.beginPath(); x.moveTo(ch[2] * W, ch[3] * H); x.lineTo(mx * W, ch[3] * H); x.lineTo(mx * W, my * H); x.stroke(); }
    for (const [name, sub, cx, cy, cw, chh, col] of chips) {
      const X0 = (cx - cw / 2) * W, Y0 = (cy - chh / 2) * H, w = cw * W, h = chh * H;
      x.fillStyle = '#c9a54a'; for (let k = 6; k < w - 4; k += 7) { x.fillRect(X0 + k, Y0 - 4, 3, 4); x.fillRect(X0 + k, Y0 + h, 3, 4); }
      rr(x, X0, Y0, w, h, 5); x.fillStyle = '#0b0f14'; x.fill(); x.strokeStyle = col; x.lineWidth = 2; x.stroke();
      x.save(); x.shadowColor = col; x.shadowBlur = 10;
      x.font = `800 ${Math.max(12, Math.min(20, h * 0.26))}px "Segoe UI",Arial,sans-serif`; x.fillStyle = col; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText(name, X0 + w / 2, Y0 + h * 0.38, w - 8); x.restore();
      x.font = `600 ${Math.max(10, Math.min(13, h * 0.16))}px "Segoe UI",Arial,sans-serif`; x.fillStyle = '#cbd5e1'; x.textAlign = 'center';
      x.fillText(sub, X0 + w / 2, Y0 + h * 0.7, w - 8);
    }
    x.fillStyle = 'rgba(0,0,0,.45)'; for (const p of o.leds) { const u = (p.local.x + sp.W / 2) / sp.W * W; x.fillRect(u - 7, H - 22, 14, 12); }
    const tex = this.track(new T.CanvasTexture(c)); tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const grp = new T.Group();
    const board = new T.Mesh(this.track(new T.PlaneGeometry(bw, bd)), new T.MeshBasicMaterial({ map: tex }));
    board.rotation.x = -Math.PI / 2; board.position.set(0, (o.feet || 0.05) + 0.05, 0.03); grp.add(board);
    const glow = new T.Sprite(new T.SpriteMaterial({ map: this.glowTex, color: new T.Color(chips[0][6]), transparent: true, opacity: 0.5, blending: T.AdditiveBlending, depthWrite: false }));
    o.cpu = new T.Vector3((mx - 0.5) * bw, (o.feet || 0.05) + 0.12, (my - 0.5) * bd + 0.03);
    glow.position.copy(o.cpu); glow.scale.set(1.1, 1.1, 1); grp.add(glow);
    grp.userData.glow = glow; grp.visible = false;
    o.g.add(grp); o.inside = grp;
    return grp;
  }
  // see through a router/switch lid (null = back to normal)
  xray(name) {
    const od = name && this.devs.get(name);
    if (od?.chassis && this.opts.frameOnFocus && (od.d.kind === 'router' || od.d.kind === 'switch')) {
      // close-up from the front and above, so the chips on the board can be read
      const hf = 2 * Math.atan(Math.tan(this.cam.fov * Math.PI / 360) * this.cam.aspect);
      const dist = Math.max(3.2, (od.sp.W / 0.7) / 2 / Math.tan(hf / 2));
      const target = od.g.position.clone().setY(od.top * 0.4);
      this.goTo({ target, pos: target.clone().add(new T.Vector3(0, 1.3, 1).normalize().multiplyScalar(dist)) });
    }
    if (this.xrayOn === (name || null)) return;
    const prev = this.devs.get(this.xrayOn);
    if (prev?.chassis) { const m = prev.chassis.material; m.transparent = false; m.opacity = 1; m.depthWrite = true; m.needsUpdate = true; if (prev.inside) prev.inside.visible = false; }
    this.xrayOn = null;
    const o = name && this.devs.get(name);
    if (!o?.chassis || !(o.d.kind === 'router' || o.d.kind === 'switch')) return;
    this.xrayOn = name;
    this.buildInside(o).visible = true;
    const m = o.chassis.material; m.transparent = true; m.opacity = 0.14; m.depthWrite = false; m.needsUpdate = true;
  }
  // a packet path inside a device: in through one port, across the board, out of another
  insideRt(dev, from, to) {
    const o = this.devs.get(dev); if (!o) return { segs: [], total: 0 };
    if (o.chassis && !o.cpu) this.buildInside(o);
    const a = this.portWorld(dev, from), b = this.portWorld(dev, to || from);
    const c = o.cpu ? o.cpu.clone().add(o.g.position) : o.g.position.clone().setY(o.top / 2);
    const curve = new T.CatmullRomCurve3([a.clone().add(new T.Vector3(0, 0, 0.3)), a.clone().add(new T.Vector3(0, 0.04, -0.25)), c, b.clone().add(new T.Vector3(0, 0.04, -0.25)), b.clone().add(new T.Vector3(0, 0, 0.3))]);
    const len = curve.getLength();
    return { segs: [{ curve, rev: false, len, d0: 0, outPort: this.ports.get(dev + '|' + from), inPort: this.ports.get(dev + '|' + (to || from)) }], total: len };
  }

  portWorld(dev, ifn, out = new T.Vector3()) {
    const p = this.ports.get(dev + '|' + ifn), o = this.devs.get(dev);
    if (!p || !o) return o ? out.copy(o.g.position).setY(o.top / 2) : out.set(0, 0, 0);
    return out.copy(p.local).add(o.g.position);
  }
  buildCable([a, ai, b, bi]) {
    const pa = this.ports.get(a + '|' + ai), pb = this.ports.get(b + '|' + bi);
    if (!pa || !pb) return;
    const plugLen = 0.2;
    const mkPlug = (p, dn) => {
      const o = this.devs.get(dn);
      const ser = p.kind === 'serial';
      const m = new T.Mesh(this.track(new T.BoxGeometry(p.w * (ser ? 1.0 : 0.82), p.h * 0.8, plugLen)), new T.MeshStandardMaterial({ color: 0x2a3644, metalness: 0.2, roughness: 0.5 }));
      m.position.copy(p.local).add(new T.Vector3(0, 0, plugLen / 2)); o.g.add(m); this.mat(o, m.material);
      const boot = new T.Mesh(this.track(new T.CylinderGeometry(0.05, 0.06, 0.16, 12)), new T.MeshStandardMaterial({ color: 0x1b2530, metalness: 0.1, roughness: 0.6 }));
      boot.rotation.x = Math.PI / 2; boot.position.copy(p.local).add(new T.Vector3(0, 0, plugLen + 0.07)); o.g.add(boot); this.mat(o, boot.material);
      return { plug: m, boot };
    };
    const A = this.portWorld(a, ai).add(new T.Vector3(0, 0, plugLen + 0.14)), B = this.portWorld(b, bi).add(new T.Vector3(0, 0, plugLen + 0.14));
    const dist = A.distanceTo(B);
    let lift = Math.min(3.2, 0.45 + dist * 0.16);
    // clear any device sitting between the two ends
    for (const o of this.devs.values()) {
      if (o.d.name === a || o.d.name === b) continue;
      const p = o.g.position, hw = o.sp.W / 2 + 0.4, hd = o.sp.D / 2 + 0.4;
      for (let k = 1; k < 20; k++) {
        const t = k / 20, x = A.x + (B.x - A.x) * t, z = A.z + (B.z - A.z) * t;
        if (Math.abs(x - p.x) < hw && Math.abs(z - p.z) < hd) { lift = Math.max(lift, (o.top + 0.6 - Math.min(A.y, B.y)) / 0.75); break; }
      }
    }
    const k = Math.min(2.4, 0.6 + dist * 0.1);
    const curve = new T.CubicBezierCurve3(A, A.clone().add(new T.Vector3(0, lift, k)), B.clone().add(new T.Vector3(0, lift, k)), B);
    const seg = Math.max(48, Math.round(dist * 10));
    const base = new T.Mesh(this.track(new T.TubeGeometry(curve, seg, 0.034, 8, false)), new T.MeshStandardMaterial({ color: CABLE.eth, metalness: 0.2, roughness: 0.42, emissive: CABLE.eth, emissiveIntensity: 0.12 }));
    const flowMat = new T.MeshBasicMaterial({ map: this.flowTex.clone(), color: 0xffffff, transparent: true, opacity: 0.6, blending: T.AdditiveBlending, depthWrite: false });
    this.track(flowMat.map); flowMat.map.wrapS = T.RepeatWrapping; flowMat.map.needsUpdate = true;
    const len = curve.getLength();
    flowMat.map.repeat.set(Math.max(1, Math.round(len / 2.2)), 1);
    const flow = new T.Mesh(this.track(new T.TubeGeometry(curve, seg, 0.043, 8, false)), flowMat);
    this.scene.add(base, flow);
    const c = { a, ai, b, bi, curve, len, base, flow, pa, pb, plugs: [mkPlug(pa, a), mkPlug(pb, b)], dim: 0, dimTo: 0, speed: 0.35 + Math.random() * 0.2 };
    this.cables.push(c);
    // port name tags at both ends
    if (this.opts.portTags !== false) {
      c.tags = [[a, ai, A], [b, bi, B]].map(([dn, ifn, P]) => {
        const el = document.createElement('div'); el.className = 't3-tag'; el.textContent = shortIf(ifn);
        const t = this.css2d(el, 'mid'); t.position.copy(P).add(new T.Vector3(0, -0.16, 0.12)); this.scene.add(t); return el;
      });
    }
  }

  // ---------- state from the simulator ----------
  update() {
    const net = this.net;
    for (const o of this.devs.values()) {
      const dev = net.devs[o.d.name];
      const name = o.d.kind === 'pc' || o.d.kind === 'server' || dev.hostname === o.d.name ? o.d.name : dev.hostname;
      const nic = (o.d.kind === 'pc' || o.d.kind === 'server') ? dev.ifaces[o.sp.phys[0]] : null;
      const sub = o.sub ?? (nic ? (nic.ip != null ? n2ip(nic.ip) : 'no IP') : dev.model || o.d.kind);
      const html = `<b>${esc(name)}</b><i>${esc(sub)}</i>`;
      if (o.label.innerHTML !== html) o.label.innerHTML = html;
      o.label.classList.toggle('sel', this.sel === o.d.name);
      if (o.screen) this.drawScreen(o, dev, nic);
      for (const p of o.leds) {
        const st = net.status(o.d.name, p.ifn);
        p.state = st === 'up' ? 'up' : st === 'err' ? 'err' : 'off';
        const ov = this.portOv?.[o.d.name + '|' + p.ifn];
        if (ov?.st === 'blk' || ov?.st === 'lsn') p.state = 'blk'; else if (ov?.st === 'lrn') p.state = 'lrn'; else if (ov?.st === 'cut') p.state = 'off';
      }
    }
    for (const c of this.cables) {
      const ova = this.portOv?.[c.a + '|' + c.ai], ovb = this.portOv?.[c.b + '|' + c.bi];
      const cut = ova?.st === 'cut' || ovb?.st === 'cut';
      const blk = !cut && [ova, ovb].some(v => v && ['blk', 'lsn', 'lrn'].includes(v.st));
      const up = !cut && net.status(c.a, c.ai) === 'up' && net.status(c.b, c.bi) === 'up';
      c.blk = blk;
      const ia = net.devs[c.a].ifaces[c.ai], ib = net.devs[c.b].ifaces[c.bi];
      const trunk = (ia.sw && net.opMode(c.a, c.ai) === 'trunk') || (ib.sw && net.opMode(c.b, c.bi) === 'trunk')
        || [c.a, c.b].some((dn, k) => Object.keys(net.devs[dn].ifaces).some(n => n.startsWith((k ? c.bi : c.ai) + '.') && net.devs[dn].ifaces[n].dot1q != null));
      const kind = isSerial(c.ai) || isSerial(c.bi) ? 'serial' : trunk ? 'trunk' : 'eth';
      c.up = up; c.kind = kind;
      const col = new T.Color(blk ? 0xb7791f : up ? CABLE[kind] : 0x3a2a2e);
      c.base.material.color.copy(col); c.base.material.emissive.copy(up ? col : new T.Color(0x220808));
      c.base.material.emissiveIntensity = blk ? 0.08 : up ? 0.14 : 0.5;
      c.flow.visible = up && !blk; c.flow.material.color.set(CABLE[kind]).lerp(new T.Color(0xffffff), 0.15);
      c.tags?.forEach(el => el.classList.toggle('down', !up));
    }
    if (this.sel) this.placeRing();
  }
  // what a host's screen shows: its addressing, or (in a scene) a live terminal / packet capture
  drawScreen(o, dev, nic) {
    const s = o.screen, term = o.term;
    const lines = o.custom || [
      ...(o.d.ssid ? [['Wi-Fi', o.d.ssid, '#67e8f9']] : []),
      ['IPv4', nic?.ip != null ? `${n2ip(nic.ip)} /${maskLen(nic.mask)}` : 'no IP address', nic?.ip != null ? '#7dffb0' : '#ffb347'],
      ['Gateway', dev.gw != null ? n2ip(dev.gw) : '—', '#b9cce4'],
    ];
    const key = JSON.stringify([term, lines, o.d.name]);
    if (s.key === key) return;
    s.key = key;
    const c = s.canvas, x = c.getContext('2d'), w = c.width, h = c.height;
    if (term) {
      const bar = s.tall ? 52 : 36;
      x.fillStyle = '#07090d'; x.fillRect(0, 0, w, h);
      x.fillStyle = term.cap ? '#1e293b' : '#1f2937'; x.fillRect(0, 0, w, bar);
      txt(x, term.title || 'Command Prompt', 12, bar / 2, s.tall ? 20 : 17, term.cap ? '#93c5fd' : '#e5e7eb', 700);
      if (!s.tall) for (const [k, col] of ['#f87171', '#fbbf24', '#34d399'].entries()) { x.fillStyle = col; x.beginPath(); x.arc(w - 18 - k * 20, bar / 2, 5.5, 0, 7); x.fill(); }
      const lh = s.tall ? 31 : 24, fs = s.tall ? 18 : 17, top = bar + 8;
      const max = Math.floor((h - top - 6) / lh), L = term.lines.slice(-max);
      x.textAlign = 'left'; x.textBaseline = 'middle';
      L.forEach((ln, k) => {
        const [t, col] = Array.isArray(ln) ? ln : [ln, null];
        x.font = `${/^(C:|R\d|S\d|\S+[#>])/.test(t) ? 700 : 500} ${fs}px Consolas,"Cascadia Mono",monospace`;
        x.fillStyle = col || (/^Reply from .*bytes=|^!!!|Success rate is [1-9]/.test(t) ? '#86efac' : /timed out|unreachable|failed|\.\.\.\.\./i.test(t) ? '#fca5a5' : /^(C:|R\d|S\d)/.test(t) ? '#fde68a' : '#e5e7eb');
        x.fillText(t, 10, top + k * lh + lh / 2, w - 20);
      });
      if (!term.cap) { const y = top + L.length * lh; if (y + lh < h) { x.fillStyle = '#e5e7eb'; x.fillRect(10, y + 4, 11, lh - 8); } }
    } else {
      const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#0b2140'); g.addColorStop(1, '#050b16');
      x.fillStyle = g; x.fillRect(0, 0, w, h);
      x.fillStyle = 'rgba(90,160,255,.08)'; for (let k = 0; k < h; k += 4) x.fillRect(0, k, w, 1);
      if (s.tall) {
        txt(x, o.d.name, w / 2, 70, 38, '#e6f0ff', 700, 'center');
        let y = 150;
        for (const [k, v, col] of lines) { txt(x, k, 22, y, 22, '#7fa8d8', 600); x.font = `600 24px "Segoe UI",Arial,sans-serif`; x.fillStyle = col || '#e6f0ff'; x.textAlign = 'left'; x.fillText(v, 22, y + 34, w - 40); y += 92; }
      } else {
        txt(x, o.d.name, 26, 44, 40, '#e6f0ff', 700);
        txt(x, o.d.look === 'laptop' ? 'Laptop · Wi-Fi' : o.d.kind === 'server' ? 'Server' : 'PC', 28, 82, 20, '#7fa8d8', 600);
        let y = 130;
        for (const [k, v, col] of lines.slice(0, 4)) { x.font = `600 24px "Segoe UI",Arial,sans-serif`; x.fillStyle = col || '#b9cce4'; x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillText(`${k}  ${v}`, 26, y, w - 46); y += 40; }
        if (lines.length <= 3 && y + 40 < h) txt(x, 'C:\\> _', 26, y + 30, 24, '#9fb3c8', 500);
      }
    }
    s.tex.needsUpdate = true;
  }
  // scene hooks: per-device screen contents, per-port STP roles/states
  setScreens(map = {}) {
    for (const [n, o] of this.devs) { const s = map[n]; o.custom = s?.lines || null; o.sub = s?.sub ?? null; o.term = s?.term || null; }
    this.update();
  }
  setPorts(map = {}) {
    this.portOv = map;
    this.roleTags ||= new Map();
    for (const [k, t] of this.roleTags) if (!map[k]?.role) { t.removeFromParent(); this.roleTags.delete(k); }
    // ports next to each other (Gi0/1 above Gi0/2, say) get their tags spread out side by side so they don't overlap
    const off = {}, byDev = {};
    for (const k of Object.keys(map)) if (map[k].role && this.ports.get(k)) (byDev[k.split('|')[0]] ||= []).push(k);
    for (const ks of Object.values(byDev)) {
      const P = k => this.ports.get(k).local;
      ks.sort((a, b) => (P(a).x - P(b).x) || (P(b).y - P(a).y));
      const groups = [];
      for (const k of ks) { const g = groups.at(-1); if (g && P(k).x - P(g.at(-1)).x < 0.62) g.push(k); else groups.push([k]); }
      for (const g of groups) { const top = Math.max(...g.map(k => P(k).y)); g.forEach((k, i) => { off[k] = { px: (i - (g.length - 1) / 2) * 96, dy: top - P(k).y }; }); }
    }
    for (const [k, v] of Object.entries(map)) {
      if (!v.role) continue;
      let t = this.roleTags.get(k);
      if (!t) {
        if (!this.ports.get(k)) continue;
        t = this.css2d(document.createElement('div'), 'mid'); this.scene.add(t); this.roleTags.set(k, t);
      }
      const [dn, ifn] = k.split('|');
      const of = off[k] || { px: 0, dy: 0 };
      t.position.copy(this.portWorld(dn, ifn)).add(new T.Vector3(0, 0.38 + of.dy, 0.45));
      const el = t.element.firstChild;
      el.style.marginLeft = of.px + 'px'; // screen pixels, so tags stay apart at any zoom
      el.className = `t3-role r-${v.role.toLowerCase()} s-${v.st || ''}`;
      el.innerHTML = `<i>${esc(shortIf(ifn))}</i> ${esc(v.role)}${ROLE_ST[v.st] ? ' · ' + ROLE_ST[v.st] : ''}`;
    }
    this.update();
  }

  // ---------- selection, focus, view ----------
  select(name) { this.sel = name; this.update(); }
  placeRing() {
    const o = this.devs.get(this.sel);
    if (!o) { this.selRing.visible = false; return; }
    this.selRing.visible = true;
    this.selRing.position.set(o.g.position.x, 0.01, o.g.position.z);
    this.selRing.scale.set(o.sp.W / 2 + 0.45, o.sp.D / 2 + 0.45, 1);
    this.selRing.material.color.set(ACCENT[o.d.kind] || 0x3ddc97);
  }
  focus(names) {
    const set = names && names.length ? new Set(names.filter(Boolean)) : null;
    for (const [n, o] of this.devs) { o.dimTo = !set || set.has(n) ? 0 : 1; o.label.classList.toggle('dim', !!set && !set.has(n)); o.label.classList.toggle('hot', !!set && set.has(n)); }
    for (const c of this.cables) c.dimTo = !set || (set.has(c.a) && set.has(c.b)) ? 0 : 1;
    for (const a of this.airs || []) a.dimTo = !set || (set.has(a.a) && set.has(a.b)) ? 0 : 1;
    if (set && this.opts.frameOnFocus) this.frame([...set]);
  }
  box(names) {
    const b = new T.Box3();
    for (const n of names) { const o = this.devs.get(n); if (!o) continue; const p = o.g.position; b.expandByPoint(new T.Vector3(p.x - o.sp.W / 2, 0, p.z - o.sp.D / 2)); b.expandByPoint(new T.Vector3(p.x + o.sp.W / 2, o.top, p.z + o.sp.D / 2)); }
    return b;
  }
  viewFor(names, dir) {
    const b = this.box(names); if (b.isEmpty()) return null;
    const size = b.getSize(new T.Vector3()), c = b.getCenter(new T.Vector3());
    const vf = this.cam.fov * Math.PI / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * this.cam.aspect);
    const w = Math.max(size.x + 2.2, 8), h = Math.max(size.z * 0.75 + size.y + 1.8, 5);
    const dist = (Math.max(w / 2 / Math.tan(hf / 2), h / 2 / Math.tan(vf / 2), 5) + size.z * 0.35) * (this.opts.demo ? 0.86 : 1);
    c.y = Math.min(c.y, 0.6);
    return { target: c, pos: c.clone().add(dir.clone().normalize().multiplyScalar(dist)) };
  }
  home(instant) {
    const v = this.viewFor([...this.devs.keys()], new T.Vector3(0, this.opts.demo ? 0.7 : 0.85, 1.1));
    if (!v) return;
    this.homeView = v;
    if (instant) { this.cam.position.copy(v.pos); this.controls.target.copy(v.target); this.cam.lookAt(v.target); this.controls.update(); }
    else this.goTo(v);
  }
  frame(names) {
    const dir = this.cam.position.clone().sub(this.controls.target);
    const el = Math.atan2(dir.y, Math.hypot(dir.x, dir.z));
    if (el < 0.55 || el > 1.1) { const hz = Math.hypot(dir.x, dir.z) || 1; dir.set(dir.x / hz, Math.tan(0.85), dir.z / hz); }
    const v = this.viewFor(names, dir); if (v) this.goTo(v);
  }
  goTo(v, dur = 900) { this.tween = { t0: performance.now(), dur, p0: this.cam.position.clone(), t0v: this.controls.target.clone(), p1: v.pos, t1: v.target }; }
  // zoom by f (< 1 = closer) about a point that stays put on screen: the point under the pointer,
  // else the selected device (the + / − buttons), else the centre of the view
  zoom(f, pt) {
    const ctl = this.controls, t = ctl.target, c = this.cam.position;
    pt = pt || (this.sel && this.devCenter(this.sel)) || t.clone();
    const d = c.distanceTo(t), dp = c.distanceTo(pt);
    f = Math.min(Math.max(f, ctl.minDistance / d, 0.9 / Math.max(dp, 1e-3)), ctl.maxDistance / d);
    if (Math.abs(f - 1) < 1e-3) return;
    c.sub(pt).multiplyScalar(f).add(pt); t.sub(pt).multiplyScalar(f).add(pt);
    this.tween = null; this.userMoved = true;
  }
  // what is under a screen point: a device, else the floor
  pointAt(cx, cy) {
    const rc = this.ray({ clientX: cx, clientY: cy });
    const h = rc.intersectObjects([...this.bodies, ...this.hits], false)[0];
    if (h) return h.point.clone();
    const p = new T.Vector3();
    return rc.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), p) ? p : null;
  }
  devCenter(n) { const o = this.devs.get(n); return o ? o.g.position.clone().setY(o.top * 0.45) : null; }
  tappedTwice(key, e) {
    const now = performance.now(), l = this.lastTap;
    const twice = l && l.key === key && now - l.t < 380 && Math.hypot(e.clientX - l.x, e.clientY - l.y) < 24;
    this.lastTap = twice ? null : { key, t: now, x: e.clientX, y: e.clientY };
    return twice;
  }
  // close-up of one device, keeping the current viewing direction (from the front and above if it was too flat or steep)
  flyTo(name) {
    const o = this.devs.get(name); if (!o) return;
    const vf = this.cam.fov * Math.PI / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * this.cam.aspect);
    const dist = Math.max(this.controls.minDistance + 0.6, (Math.max(o.sp.W, o.sp.D) / 0.62) / 2 / Math.tan(hf / 2), (o.top / 0.6) / 2 / Math.tan(vf / 2));
    const dir = this.cam.position.clone().sub(this.controls.target);
    const el = Math.atan2(dir.y, Math.hypot(dir.x, dir.z));
    if (el < 0.35 || el > 1.1) { const hz = Math.hypot(dir.x, dir.z) || 1; dir.set(dir.x / hz, Math.tan(0.7), dir.z / hz); }
    const target = this.devCenter(name);
    this.goTo({ target, pos: target.clone().add(dir.normalize().multiplyScalar(dist)) });
    this.userMoved = true;
  }
  flashHint() {
    if (!this.hintEl) { this.hintEl = document.createElement('div'); this.hintEl.className = 't3-hint'; this.host.appendChild(this.hintEl); }
    this.hintEl.textContent = this.mobile ? 'Pinch to zoom where your fingers are · double-tap a device to fly to it' : 'Hold Ctrl and scroll to zoom where you point · double-click a device to fly to it';
    this.hintEl.classList.add('on'); clearTimeout(this.hintT); this.hintT = setTimeout(() => this.hintEl.classList.remove('on'), 1400);
  }

  // ---------- picking + tooltips ----------
  ray(e) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const v = new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    const rc = new T.Raycaster(); rc.setFromCamera(v, this.cam); return rc;
  }
  pick(e) {
    const rc = this.ray(e);
    const hp = rc.intersectObjects(this.hits, false)[0];
    const hb = rc.intersectObjects(this.bodies, false)[0];
    if (hp && (!hb || hp.distance <= hb.distance + 0.05)) return { dev: hp.object.userData.dev, port: hp.object.userData.port };
    if (hb) return { dev: hb.object.userData.dev };
    return null;
  }
  hover(e) {
    if (this.hoverRaf) return;
    this.hoverRaf = requestAnimationFrame(() => {
      this.hoverRaf = null;
      const hit = this.pick(e);
      this.setHover(hit);
      if (hit?.port) this.showTip(hit, e); else this.tip.hidden = true;
      this.renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
    });
  }
  setHover(hit) {
    const hp = this.hoverPort;
    if (hit?.port) {
      const p = this.ports.get(hit.dev + '|' + hit.port);
      hp.visible = true; hp.scale.set(p.w * 1.25, p.h * 1.35, 1); this.portWorld(hit.dev, hit.port, hp.position); hp.position.z += 0.012;
    } else hp.visible = false;
    const name = hit?.dev || null;
    if (this.hoverDev !== name) { this.hoverDev = name; for (const [n, o] of this.devs) o.label.classList.toggle('hov', n === name); }
  }
  showTip(hit, e, sticky) {
    const r = this.host.getBoundingClientRect();
    this.tip.innerHTML = this.portInfo(hit.dev, hit.port);
    this.tip.hidden = false;
    const x = Math.min(e.clientX - r.left + 14, r.width - 230), y = Math.max(6, e.clientY - r.top - 10 - (sticky ? 60 : 0));
    this.tip.style.left = x + 'px'; this.tip.style.top = y + 'px';
    if (sticky) { clearTimeout(this.tipT); this.tipT = setTimeout(() => { this.tip.hidden = true; }, 4000); }
  }
  portInfo(dn, ifn) {
    const net = this.net, d = net.devs[dn], i = d.ifaces[ifn];
    const st = net.status(dn, ifn);
    const stTxt = { up: 'up / up', admin: 'administratively down (shutdown)', err: 'err-disabled', down: i.link ? 'down (the far end is off or shut)' : 'down (no cable)' }[st];
    const host = n => (net.devs[n].kind === 'pc' || net.devs[n].kind === 'server') ? n : net.devs[n].hostname;
    const L = [`<b>${esc(host(dn))} · ${esc(ifn)}</b>`, `<span class="st ${st}">● ${esc(stTxt)}</span>`];
    if (i.ip != null) L.push(`IP <code>${n2ip(i.ip)}/${maskLen(i.mask)}</code>`);
    for (const [n, x] of Object.entries(d.ifaces)) if (n.startsWith(ifn + '.') && (x.ip != null || x.dot1q != null)) L.push(`${esc(shortIf(n))}: VLAN ${x.dot1q ?? '?'}${x.ip != null ? `, <code>${n2ip(x.ip)}/${maskLen(x.mask)}</code>` : ''}`);
    if (i.sw) {
      const m = net.opMode(dn, ifn);
      L.push(m === 'trunk' ? `Trunk port, native VLAN ${i.sw.native}${i.sw.allowed ? `, allowed ${i.sw.allowed.join(',')}` : ''}` : `Access port, VLAN ${i.sw.access}`);
      if (i.sw.ps?.on) L.push(`Port security: max ${i.sw.ps.max}, violation ${i.sw.ps.violation}${i.sw.ps.sticky ? ', sticky' : ''}`);
      if (i.sw.channel) L.push(`EtherChannel group ${i.sw.channel.group} (${i.sw.channel.mode})`);
    }
    if (i.aclIn) L.push(`ACL <b>${esc(i.aclIn)}</b> inbound`);
    if (i.aclOut) L.push(`ACL <b>${esc(i.aclOut)}</b> outbound`);
    if (i.nat) L.push(`NAT ${esc(i.nat)}`);
    L.push(i.link ? `Cable to ${esc(host(i.link.d))} ${esc(shortIf(i.link.i))}` : '<span class="muted">No cable</span>');
    return L.join('<br>');
  }

  // ---------- packets ----------
  cableBetween(u, v) {
    const cs = this.cables.filter(c => (c.a === u && c.b === v) || (c.a === v && c.b === u));
    return cs.find(c => c.up) || cs[0] || null;
  }
  route(path) {
    const segs = [];
    let prevEnd = null;
    for (let k = 0; k + 1 < path.length; k++) {
      const u = path[k], v = path[k + 1], c = this.cableBetween(u, v);
      let curve, rev = false, outPort = null, inPort = null;
      const air = !c && this.airs?.find(x => (x.a === u && x.b === v) || (x.a === v && x.b === u));
      if (c) {
        rev = c.a !== u; curve = c.curve;
        outPort = rev ? c.pb : c.pa; inPort = rev ? c.pa : c.pb;
      } else if (air) {
        rev = air.a !== u; curve = air.curve;
      } else {
        const A = this.devs.get(u), B = this.devs.get(v); if (!A || !B) continue;
        curve = new T.QuadraticBezierCurve3(A.g.position.clone().setY(A.top + 0.2), A.g.position.clone().lerp(B.g.position, 0.5).setY(Math.max(A.top, B.top) + 1.5), B.g.position.clone().setY(B.top + 0.2));
      }
      const start = curve.getPointAt(rev ? 1 : 0);
      if (prevEnd && prevEnd.distanceTo(start) > 0.01) {
        const dv = this.devs.get(u);
        let tr;
        if (this.xrayOn === u && dv?.cpu) {
          // x-ray: the frame visibly dives into the board and comes back out
          const cpu = dv.cpu.clone().add(dv.g.position);
          tr = new T.CatmullRomCurve3([prevEnd.clone(), prevEnd.clone().add(new T.Vector3(0, -0.1, -0.5)), cpu, start.clone().add(new T.Vector3(0, -0.1, -0.5)), start.clone()]);
        } else tr = new T.QuadraticBezierCurve3(prevEnd.clone(), prevEnd.clone().lerp(start, 0.5).add(new T.Vector3(0, 0.08, 0.18)), start.clone());
        segs.push({ curve: tr, rev: false, len: tr.getLength(), inside: true });
      }
      segs.push({ curve, rev, len: c ? c.len : curve.getLength(), outPort, inPort });
      prevEnd = curve.getPointAt(rev ? 0 : 1);
    }
    let total = 0; for (const s of segs) { s.d0 = total; total += s.len; }
    return { segs, total };
  }
  posAt(rt, d, out) {
    const segs = rt.segs; if (!segs.length) return out;
    d = Math.max(0, Math.min(rt.total, d));
    let s = segs[segs.length - 1];
    for (const x of segs) if (d <= x.d0 + x.len) { s = x; break; }
    const t = s.len ? (d - s.d0) / s.len : 1;
    return out.copy(s.curve.getPointAt(Math.min(1, Math.max(0, s.rev ? 1 - t : t))));
  }
  // moves: [{path:[dev...], label, cls}] all finishing together. Resolves when done (or cancelled).
  send(moves, { speed = 5.2, min = 0.9, max = 3.4 } = {}) {
    this.cancel();
    const items = moves.map(m => ({ m, rt: m.inside ? this.insideRt(m.inside.dev, m.inside.from, m.inside.to) : this.route(m.path) })).filter(x => x.rt.segs.length);
    if (!items.length) return Promise.resolve();
    const dur = Math.min(max, Math.max(min, Math.max(...items.map(x => x.rt.total)) / speed)) * 1000;
    return new Promise(res => {
      const batch = { res, done: false };
      for (const { m, rt } of items) {
        const col = new T.Color(PKT_COLORS[m.cls || ''] ?? PKT_COLORS['']);
        const g = new T.Group();
        const shell = new T.Mesh(this.geo.shell, new T.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.9 }));
        const core = new T.Mesh(this.geo.pkt, new T.MeshBasicMaterial({ color: 0xffffff }));
        const halo = new T.Sprite(new T.SpriteMaterial({ map: this.glowTex, color: col, transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
        halo.scale.set(1.1, 1.1, 1);
        g.add(shell, core, halo);
        const trail = [];
        for (let k = 0; k < 9; k++) { const s = new T.Sprite(new T.SpriteMaterial({ map: this.glowTex, color: col, transparent: true, opacity: 0.55 * (1 - k / 9), blending: T.AdditiveBlending, depthWrite: false })); const sc = 0.42 * (1 - k / 11); s.scale.set(sc, sc, 1); this.scene.add(s); trail.push(s); }
        let lbl = null;
        if (m.label) { const el = document.createElement('div'); el.className = `t3-pkt c-${m.cls || 'def'}`; el.textContent = m.label.replace(/<[^>]+>/g, ''); lbl = this.css2d(el); lbl.position.set(0, 0.16, 0); g.add(lbl); }
        this.scene.add(g);
        const marks = [];
        for (const s of rt.segs) { if (s.outPort) marks.push({ d: s.d0, p: s.outPort }); if (s.inPort) marks.push({ d: s.d0 + s.len, p: s.inPort }); }
        this.packets.push({ g, trail, rt, dur, t0: performance.now(), batch, marks, lbl, last: rt.segs.at(-1) });
      }
    });
  }
  cancel() {
    for (const p of this.packets) this.dropPacket(p, true);
    this.packets = [];
  }
  dropPacket(p, cancelled) {
    p.lbl?.removeFromParent(); p.g.removeFromParent(); for (const s of p.trail) s.removeFromParent();
    p.g.traverse(x => { if (x.material) { x.material.dispose(); } });
    p.trail.forEach(s => s.material.dispose());
    if (!p.batch.done && (cancelled || !this.packets.some(q => q !== p && q.batch === p.batch))) { p.batch.done = true; p.batch.res(); }
  }
  pulse(dev, cls = 'ok') {
    const o = this.devs.get(dev); if (!o) return;
    const col = { ok: 0x34f5a0, x: 0xff4d4d, shield: 0xffa31a, info: 0x46a6ff }[cls] || 0x46a6ff;
    const m = new T.Mesh(this.geo.ring, new T.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.9, depthWrite: false, side: T.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.set(o.g.position.x, 0.02, o.g.position.z); this.scene.add(m);
    this.fx.push({ m, t0: performance.now(), dur: 1100, base: Math.max(o.sp.W, o.sp.D) / 2 + 0.3 });
  }
  markQuiet(dev, kind) { this.mark(dev, kind, true); }
  mark(dev, kind, quiet) {
    const o = this.devs.get(dev); if (!o) return;
    const el = document.createElement('div'); el.className = `t3-mark ${kind}`; el.textContent = MARKS[kind] || kind;
    if (quiet) el.classList.add('quiet');
    const m = this.css2d(el); m.position.set(0, o.top + 0.12, 0); o.g.add(m); this.marks.push(m);
    o.label.parentNode && (o.label.parentNode.style.zIndex = 1);
    if (!quiet) this.pulse(dev, kind);
  }
  clearMarks() { for (const m of this.marks) m.removeFromParent(); this.marks = []; }

  // ---------- demo traffic (home screen) ----------
  demoTraffic() {
    if (!this.visible || document.hidden || this.packets.length) return;
    const ends = this.lab.devices.filter(d => d.kind === 'pc' || d.kind === 'server').map(d => d.name);
    const pool = ends.length >= 2 ? ends : this.lab.devices.map(d => d.name);
    const a = pool[Math.floor(Math.random() * pool.length)]; let b = a;
    while (b === a && pool.length > 1) b = pool[Math.floor(Math.random() * pool.length)];
    const path = this.bfs(a, b); if (path.length < 2) return;
    const cls = ['', 'reply', 'ospf', 'arp', 'dhcp'][Math.floor(Math.random() * 5)];
    this.send([{ path, cls }], { speed: 4.5, max: 4 }).then(() => this.pulse(b, cls === 'reply' ? 'ok' : 'info'));
  }
  bfs(a, b) {
    const adj = {}; for (const c of this.cables) if (c.up) { (adj[c.a] ||= []).push(c.b); (adj[c.b] ||= []).push(c.a); }
    const prev = { [a]: null }, q = [a];
    while (q.length) { const u = q.shift(); if (u === b) break; for (const v of adj[u] || []) if (!(v in prev)) { prev[v] = u; q.push(v); } }
    if (!(b in prev)) return [];
    const p = []; for (let c = b; c != null; c = prev[c]) p.unshift(c); return p;
  }

  // ---------- frame loop ----------
  resize() {
    const W = this.host.clientWidth, H = this.host.clientHeight; if (!W || !H) return;
    this.renderer.setSize(W, H); this.labels.setSize(W, H); this.composer?.setSize(W, H);
    this.cam.aspect = W / H; this.cam.updateProjectionMatrix();
  }
  loop(now) {
    if (!this.alive) return;
    this.raf = requestAnimationFrame(this.loop);
    if (!this.visible || document.hidden) { this.last = 0; return; }
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 0.016; this.last = now;
    const busy = this.packets.length || this.tween || this.interacting || this.fx.length || this.opts.demo || this.dimming;
    if (!busy && (++this.frameN % 2)) return; // ~30 fps when nothing moves
    this.tick(dt, now);
    this.controls.update();
    if (this.composer && !this.noBloom) this.composer.render(); else this.renderer.render(this.scene, this.cam);
    this.labels.render(this.scene, this.cam);
    // drop bloom on slow devices
    if (busy) { this.ft = (this.ft || 16) * 0.95 + (dt * 1000) * 0.05; if (this.ft > 38 && !this.noBloom && this.composer) { this.noBloom = true; this.renderer.setPixelRatio(1); } }
  }
  tick(dt, now) {
    for (const c of this.cables) {
      if (c.up) c.flow.material.map.offset.x -= dt * c.speed * (c.dim > 0.5 ? 0.3 : 1);
      if (c.dim !== c.dimTo) { c.dim += Math.sign(c.dimTo - c.dim) * Math.min(Math.abs(c.dimTo - c.dim), dt * 3); }
      c.base.material.opacity = 1 - c.dim * 0.75; c.base.material.transparent = c.dim > 0.01;
      c.flow.material.opacity = 0.6 * (1 - c.dim * 0.85);
    }
    this.dimming = false;
    for (const o of this.devs.values()) {
      if (o.dim !== o.dimTo) {
        this.dimming = true;
        o.dim += Math.sign(o.dimTo - o.dim) * Math.min(Math.abs(o.dimTo - o.dim), dt * 3);
        const f = 1 - o.dim * 0.72;
        for (const x of o.mats) { x.m.color.copy(x.c).multiplyScalar(f); if (x.e) x.m.emissive.copy(x.e).multiplyScalar(f); }
      }
      const f = 1 - o.dim * 0.72;
      for (const p of o.leds) {
        let on = p.state !== 'off';
        if (p.burst > now) on = on && Math.floor(now / 55) % 2 === 0;
        else if (p.state === 'up') { if (now > p.flick) { p.flick = now + 800 + Math.random() * 5000; p.off = now + 70; } on = now > (p.off || 0); }
        else if (p.state === 'err') on = Math.floor(now / 500) % 2 === 0;
        else if (p.state === 'lrn') on = Math.floor(now / 220) % 2 === 0;
        p.led.material.color.set(on ? LEDC[p.state] : LEDC.off).multiplyScalar(on ? f : 1);
      }
      if (o.drives) o.drives.forEach((l, k) => l.material.color.set(Math.sin(now / 90 + k * 7.3) > 0.6 ? 0x7dd3fc : 0x0e3a5a));
      if (o.waves) for (const w of o.waves) { const q = (now / 2400 + w.ph) % 1, r = 0.45 + q * 5.2; w.m.scale.set(r, r, 1); w.m.material.opacity = 0.34 * (1 - q) * (1 - o.dim * 0.85); }
      if (o.inside?.visible) { const gl = o.inside.userData.glow; const s = 0.9 + 0.35 * Math.sin(now / 260); gl.scale.set(s, s, 1); gl.material.opacity = 0.35 + 0.25 * Math.sin(now / 260); }
    }
    for (const a of this.airs || []) {
      if (a.dim !== a.dimTo) a.dim += Math.sign(a.dimTo - a.dim) * Math.min(Math.abs(a.dimTo - a.dim), dt * 3);
      a.line.material.opacity = (0.45 + 0.2 * Math.sin(now / 300)) * (1 - a.dim * 0.85);
    }
    if (this.selRing.visible) this.selRing.material.opacity = 0.45 + 0.35 * Math.sin(now / 320);
    // packets
    const tmp = new T.Vector3();
    for (const p of [...this.packets]) {
      const f = Math.min(1, (now - p.t0) / p.dur), e = ease(f), d = e * p.rt.total;
      this.posAt(p.rt, d, p.g.position);
      const s = 1 + 0.18 * Math.sin(now / 70); p.g.children[0].scale.setScalar(s);
      p.trail.forEach((t, k) => { this.posAt(p.rt, d - (k + 1) * 0.1, tmp); t.position.copy(tmp); t.visible = d - (k + 1) * 0.1 > 0; });
      for (const mk of p.marks) if (!mk.hit && d >= mk.d - 0.05) { mk.hit = true; mk.p.burst = now + 600; }
      if (f >= 1) { this.packets.splice(this.packets.indexOf(p), 1); this.dropPacket(p); }
    }
    for (const x of [...this.fx]) {
      const f = (now - x.t0) / x.dur;
      if (f >= 1) { x.m.removeFromParent(); x.m.material.dispose(); this.fx.splice(this.fx.indexOf(x), 1); continue; }
      const r = x.base * (0.6 + f * 1.1); x.m.scale.set(r, r, 1); x.m.material.opacity = 0.9 * (1 - f);
    }
    if (this.tween) {
      const tw = this.tween, f = Math.min(1, (now - tw.t0) / tw.dur), e = ease(f);
      this.cam.position.lerpVectors(tw.p0, tw.p1, e); this.controls.target.lerpVectors(tw.t0v, tw.t1, e);
      if (f >= 1) this.tween = null;
    }
  }
  dispose() {
    this.alive = false; cancelAnimationFrame(this.raf); clearInterval(this.demoTimer);
    this.cancel();
    this.ro?.disconnect(); this.io?.disconnect(); document.removeEventListener('visibilitychange', this.onVis);
    this.controls.dispose();
    this.scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => m.dispose()); });
    for (const r of this._res || []) r.dispose?.();
    this.env?.dispose();
    this.composer?.renderTarget1?.dispose(); this.composer?.renderTarget2?.dispose();
    this.renderer.dispose(); this.renderer.forceContextLoss?.();
    this.host.innerHTML = ''; this.host.classList.remove('t3');
  }
}
