// 3D lab view: a monochrome studio that follows the light/dark theme. Devices have real front panels (every port,
// link LEDs), cables plug into the exact ports, and packets ride the cables. Three.js (vendor/three3d.js) is loaded
// on demand; callers keep the 2D diagram as a fallback when WebGL isn't available.
import { shortIf, isSub } from '../sim/model.js';
import { n2ip, maskLen } from '../sim/ip.js';
import { isDark, onTheme } from '../theme.js';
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

// Every colour in the room. Greys are the studio; hue appears only where it carries meaning
// (link LEDs, serial cables, radio, packet types).
const PALETTE = {
  light: {
    bg: ['#f4f5f6', '#e9ebed', '#d3d7da'], block: 'rgba(255,255,255,.75)', pool: 0xffffff, poolA: 0.55, poolAdd: false,
    fade: 0xdfe2e5, contact: 'rgba(22,26,30,', contactA: 0.42, cast: 0.3,
    hemi: [0xffffff, 0x9aa1a8, 0.3], key: [0xffffff, 0.5], rim: [0xffffff, 0.12], env: 0.52,
    white: 0xf3f4f5, black: 0x1b1d20, metal: 0x8c9297, frame: 0x26292c, keys: 0x2b2e31, pad: 0xd6d9dc,
    onWhite: '#17191b', onBlack: '#f1f2f3', trim: 0x0c0d0e, ring: 0x0c0d0e, hover: 0x0c0d0e,
    eth: 0x24272a, serial: 0x2f6da8, trunk: ['#1a1c1e', '#d9dcdf'], down: 0xa9afb4, blk: 0xc98a1b, plug: 0x3a3e42, boot: 0x1d2022,
    flow: 0xffffff, flowA: 0.4, air: 0x0e8fb0,
  },
  dark: {
    bg: ['#17181a', '#0b0c0d', '#040404'], block: 'rgba(255,255,255,.045)', pool: 0x3a3e42, poolA: 0.55, poolAdd: true,
    fade: 0x0b0c0d, contact: 'rgba(0,0,0,', contactA: 0.8, cast: 0,
    hemi: [0xdfe6ec, 0x050506, 0.32], key: [0xffffff, 0.6], rim: [0xffffff, 0.7], env: 0.5,
    white: 0xb9bdc1, black: 0x0f1011, metal: 0x8f959a, frame: 0x2a2d30, keys: 0x141517, pad: 0x74797e,
    onWhite: '#0c0d0e', onBlack: '#c9cdd1', trim: 0xe6e8ea, ring: 0xf2f3f4, hover: 0xffffff,
    eth: 0x8b9197, serial: 0x3f86cc, trunk: ['#e4e7ea', '#3c4145'], down: 0x43474b, blk: 0xc98a1b, plug: 0x5a6066, boot: 0x33373b,
    flow: 0xffffff, flowA: 0.42, air: 0x67d3ec,
  },
};
// front panels and screens are black glass in both themes, so LEDs and port text always read
const GLASS = {
  top: '#2b2e31', bot: '#131517', edge: 'rgba(255,255,255,.18)', text: '#f2f3f4', dim: '#a2a8ad', slot: '#0a0b0c', mod: '#34383c', modEdge: '#7c8287',
  jack: '#050607', jackRim: '#6d7378', pin: '#b4b9bd', shell: '#b1b7bc', screw: '#7b8186', screwCut: '#2e3134',
  screen: '#070809', bar: '#1c1e20', term: '#e4e6e8', prompt: '#ffffff', ok: '#7fe0a6', bad: '#ff9a9a', warn: '#f0bd5e', label: '#8e949a',
  board: ['#1d2022', '#0d0e10'], trace: 'rgba(214,219,224,.42)', bus: 'rgba(214,219,224,.24)', chip: '#08090a', chipEdge: '#8d9398', main: '#eef0f1', mainText: '#0c0d0e',
};
// packet types: mid tones that hold up on the pale and the near-black floor (labels carry the same colour as a dot)
export const PKT_COLORS = { '': 0xf08c00, reply: 0x15a355, arp: 0xa24be0, ospf: 0x2f74e8, dhcp: 0xe0408f, ttl: 0xe8590c, bad: 0xd92d20, tcp: 0x6b7f94, bpdu: 0x0f9f8f, nd: 0x1599c4, wifi: 0x4fb3e8, capwap: 0x6a5ae0, eap: 0xc9a100 };
const pktColor = cls => PKT_COLORS[cls || ''] ?? PKT_COLORS[''];
const LEDC = { up: 0x35e07a, err: 0xffa01c, blk: 0xffa01c, lrn: 0xffd166, off: 0x1b1d1f, bad: 0xe5484d, disk: 0xdfe3e6, diskOff: 0x2c2f32 };
const PULSE = { ok: 0x15a355, x: 0xd92d20, shield: 0xe08a00, info: 0x2f74e8 };
const RADIUS = { eth: 0.027, serial: 0.037, trunk: 0.05, down: 0.019 };
const mk = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const MARKS = {
  x: mk('<path d="M6 6l12 12M18 6 6 18"/>'), ok: mk('<path d="m4.500 12.500 5 5 10-11"/>'), shield: mk('<path d="M12 3l7.500 3v5.500c0 4.600-3 7.900-7.500 9.500-4.500-1.600-7.500-4.900-7.500-9.500V6z"/>'),
  root: mk('<path d="M4 18h16M4.500 15 3.500 7l5 4L12 5l3.500 6 5-4-1 8z"/>'), lock: mk('<rect x="5" y="10.500" width="14" height="10" rx="2"/><path d="M8 10.500V7.500a4 4 0 0 1 8 0v3"/>'), wifi: mk('<path d="M3 9.500a13 13 0 0 1 18 0M6.200 13a8.500 8.500 0 0 1 11.600 0M9.300 16.300a4 4 0 0 1 5.400 0M12 19.500v.01"/>'),
};
const ROLE_ST = { fwd: 'FWD', blk: 'BLK', lrn: 'LRN', lsn: 'LSN', cut: '' };
const PPU = 232; // canvas pixels per world unit on the front panels
const physical = n => !isSub(n) && !/^(Loopback|Vlan|Port-channel|Tunnel|Null)/.test(n);
const isSerial = n => /^Serial/.test(n);
// what kind of cable a link is: serial, trunk (802.1Q, or a router with tagged subinterfaces) or plain Ethernet
export function linkKind(net, [a, ai, b, bi]) {
  if (isSerial(ai) || isSerial(bi)) return 'serial';
  const end = (d, i) => { const f = net.devs[d].ifaces; return (f[i]?.sw && net.opMode(d, i) === 'trunk') || Object.keys(f).some(n => n.startsWith(i + '.') && f[n].dot1q != null); };
  return end(a, ai) || end(b, bi) ? 'trunk' : 'eth';
}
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
function glassFace(x, w, h) {
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, GLASS.top); g.addColorStop(1, GLASS.bot);
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  x.strokeStyle = GLASS.edge; x.lineWidth = 2; x.strokeRect(1, 1, w - 2, h - 2);
}
// the usual topology symbol, drawn on the lid so routers and switches read from above
function symbol(x, kind, s, color) {
  x.save(); x.translate(s / 2, s / 2); x.scale(s / 100, s / 100);
  x.strokeStyle = x.fillStyle = color; x.lineWidth = 4.5; x.lineCap = 'round'; x.lineJoin = 'round';
  const arrow = (x0, y0, x1, y1) => { const a = Math.atan2(y1 - y0, x1 - x0); x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); for (const q of [2.5, -2.5]) { x.moveTo(x1, y1); x.lineTo(x1 + 9 * Math.cos(a + q), y1 + 9 * Math.sin(a + q)); } x.stroke(); };
  if (kind === 'router') { x.beginPath(); x.arc(0, 0, 44, 0, 7); x.stroke(); arrow(-34, 0, -10, 0); arrow(34, 0, 10, 0); arrow(0, -8, 0, -33); arrow(0, 8, 0, 33); }
  else { arrow(-6, -27, 40, -27); arrow(6, -9, -40, -9); arrow(-6, 9, 40, 9); arrow(6, 27, -40, 27); }
  x.restore();
}
function screw(x, cx, cy) { x.fillStyle = GLASS.screw; x.beginPath(); x.arc(cx, cy, 5, 0, 7); x.fill(); x.strokeStyle = GLASS.screwCut; x.lineWidth = 1.5; x.beginPath(); x.moveTo(cx - 3, cy); x.lineTo(cx + 3, cy); x.stroke(); }
function vents(x, cx, cy, w, h) { x.fillStyle = 'rgba(0,0,0,.55)'; for (let yy = cy; yy < cy + h; yy += 8) for (let xx = cx + ((yy / 8) % 2) * 4; xx < cx + w; xx += 8) { x.beginPath(); x.arc(xx, yy, 2.2, 0, 7); x.fill(); } }
function txt(x, s, cx, cy, size, color, weight = 600, align = 'left') { x.font = `${weight} ${size}px "Segoe UI",Arial,sans-serif`; x.fillStyle = color; x.textAlign = align; x.textBaseline = 'middle'; x.fillText(s, cx, cy); }
function rj45(x, p) {
  const { x: cx, y: cy, w, h } = p;
  rr(x, cx - 2, cy - 2, w + 4, h + 4, 3); x.fillStyle = GLASS.jackRim; x.fill();
  rr(x, cx, cy, w, h, 2); x.fillStyle = GLASS.jack; x.fill();
  x.fillStyle = GLASS.pin; for (let k = 0; k < 8; k++) x.fillRect(cx + 5 + k * (w - 10) / 8, cy + 4, Math.max(1.2, (w - 10) / 16), 4);
}
function serialConn(x, p) {
  const { x: cx, y: cy, w, h } = p;
  x.fillStyle = GLASS.shell; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + w, cy); x.lineTo(cx + w - 5, cy + h); x.lineTo(cx + 5, cy + h); x.closePath(); x.fill();
  x.fillStyle = GLASS.jack; x.beginPath(); x.moveTo(cx + 4, cy + 3); x.lineTo(cx + w - 4, cy + 3); x.lineTo(cx + w - 8, cy + h - 3); x.lineTo(cx + 8, cy + h - 3); x.closePath(); x.fill();
  x.fillStyle = GLASS.pin; for (let k = 0; k < 13; k++) x.fillRect(cx + 9 + k * (w - 18) / 13, cy + h / 2 - 1, 1.5, 3);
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

// where a port tag may sit, in steps from its port: nearest first, below before above
const SPOTS = []; for (let y = -3; y <= 3; y++) for (let x = -4; x <= 4; x++) SPOTS.push([x, y]);
SPOTS.sort((a, b) => (Math.abs(a[0]) * 1.3 + Math.abs(a[1] - 0.2)) - (Math.abs(b[0]) * 1.3 + Math.abs(b[1] - 0.2)));

export class Topo3D {
  // opts: { onSelect(name), namesOnly (no model or address under the names), topInset() (pixels taken by buttons over the view), compact, portTags, demo, frameOnFocus }
  constructor(host, lab, net, opts = {}) {
    if (!T) throw new Error('3D engine not loaded');
    this.host = host; this.lab = lab; this.net = net; this.opts = opts;
    this.alive = true; this.visible = true; this.frameN = 0; this.sel = null;
    this.packets = []; this.fx = []; this.marks = []; this.tween = null; this.dims = new Map();
    this.mobile = matchMedia('(pointer:coarse)').matches;
    host.classList.add('t3'); host.innerHTML = '';
    const W = host.clientWidth || 640, H = host.clientHeight || 380;

    const r = this.renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.mobile ? 1.5 : 1.75));
    r.debug.checkShaderErrors = false; // reading the compile logs back makes the page wait on the graphics driver
    r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap; r.shadowMap.autoUpdate = false; // nothing in the room moves: one shadow render per change
    r.setSize(W, H);
    host.appendChild(r.domElement);
    const lr = this.labels = new T.CSS2DRenderer();
    lr.setSize(W, H); lr.domElement.className = 't3-labels';
    host.appendChild(lr.domElement);
    this.tip = document.createElement('div'); this.tip.className = 't3-tip'; this.tip.hidden = true; host.appendChild(this.tip);

    const sc = this.scene = new T.Scene();
    const pm = new T.PMREMGenerator(r);
    this.env = pm.fromScene(new T.RoomEnvironment(), 0.04).texture; pm.dispose();
    sc.environment = this.env;
    const L = this.lights = { hemi: new T.HemisphereLight(), key: new T.DirectionalLight(), rim: new T.DirectionalLight() };
    L.key.position.set(-7, 17, 9); L.rim.position.set(9, 7, -13);
    L.key.shadow.mapSize.setScalar(this.mobile ? 1024 : 2048); L.key.shadow.radius = 5; L.key.shadow.bias = -0.0008;
    sc.add(L.hemi, L.key, L.key.target, L.rim);

    this.cam = new T.PerspectiveCamera(36, W / H, 0.1, 400);
    const ctl = this.controls = new T.OrbitControls(this.cam, r.domElement);
    ctl.enableDamping = true; ctl.dampingFactor = 0.08; ctl.maxPolarAngle = 1.38; ctl.minPolarAngle = 0.12;
    ctl.minDistance = 1.6; ctl.maxDistance = 90; ctl.enableZoom = false; ctl.rotateSpeed = 0.7; ctl.panSpeed = 0.8;
    if (this.mobile) { ctl.touches = { ONE: null, TWO: T.TOUCH.DOLLY_ROTATE }; r.domElement.style.touchAction = 'pan-y'; }
    ctl.addEventListener('start', () => { this.userMoved = true; this.tween = null; this.interacting = true; });
    ctl.addEventListener('end', () => { this.interacting = false; });
    if (opts.demo) ctl.autoRotate = true;

    this.setLook();
    this.shared();
    this.build();
    this.applyInset();
    this.update();
    this.home(true);
    this.offTheme = onTheme(() => this.retheme());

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
  // colours that depend on the theme; build() reads this.P for everything it makes
  setLook() {
    const P = this.P = PALETTE[isDark() ? 'dark' : 'light'], L = this.lights;
    L.hemi.color.set(P.hemi[0]); L.hemi.groundColor.set(P.hemi[1]); L.hemi.intensity = P.hemi[2];
    L.key.color.set(P.key[0]); L.key.intensity = P.key[1]; L.key.castShadow = P.cast > 0;
    L.rim.color.set(P.rim[0]); L.rim.intensity = P.rim[1];
    this.scene.background = this.bgTexture();
  }
  // live theme switch: put the room back together in the other palette, keeping the camera, screens, STP tags,
  // marks, focus and any packets in flight
  retheme() {
    if (!this.alive) return;
    this.skipIntro();
    const keep = { scr: [...this.devs].map(([n, o]) => [n, o.custom, o.sub, o.term]), marks: this.marks.map(m => m.userData), ports: this.portOv, xray: this.xrayOn, focus: this.focusSet, pk: this.packets };
    for (const p of keep.pk) this.stripPacket(p);
    const lights = Object.values(this.lights);
    for (const o of [...this.scene.children]) {
      if (lights.includes(o) || o === this.lights.key.target) continue;
      this.scene.remove(o); this.freeObj(o);
    }
    for (const r of this._res || []) r.dispose?.();
    this._res = []; this.labels.domElement.innerHTML = '';
    this.packets = []; this.fx = []; this.marks = []; this.roleTags = null; this.xrayOn = null; this.hoverDev = null; this.tip.hidden = true;
    this.setLook(); this.shared(); this.build();
    for (const [n, custom, sub, term] of keep.scr) Object.assign(this.devs.get(n), { custom, sub, term });
    this.update();
    if (keep.ports) this.setPorts(keep.ports);
    for (const m of keep.marks) this.mark(m.dev, m.kind, true);
    if (keep.xray) this.xray(keep.xray, true);
    if (keep.focus) this.applyFocus(keep.focus, true);
    for (const p of keep.pk) this.launch(p.m, p.rt, p.dur, p.t0, p.batch, p.marks);
  }
  freeObj(root) { root.traverse(o => { o.geometry?.dispose?.(); if (o.material) [].concat(o.material).forEach(m => m.dispose()); }); }
  bgTexture() {
    const [c, x] = canvas(16, 512);
    const g = x.createLinearGradient(0, 0, 0, 512);
    this.P.bg.forEach((col, k) => g.addColorStop([0, 0.5, 1][k], col));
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
    for (const [at, a] of [[0, 1], [0.45, 0.62], [0.75, 0.2], [1, 0]]) s.addColorStop(at, `${this.P.contact}${a * this.P.contactA})`);
    sx.fillStyle = s; sx.fillRect(0, 0, 128, 128);
    this.shadowTex = this.track(new T.CanvasTexture(sc));
    const [fc, fx] = canvas(256, 8);
    const f = fx.createLinearGradient(0, 0, 256, 0);
    f.addColorStop(0, 'rgba(255,255,255,0)'); f.addColorStop(0.72, 'rgba(255,255,255,0)'); f.addColorStop(0.9, 'rgba(255,255,255,.9)'); f.addColorStop(0.94, 'rgba(255,255,255,1)'); f.addColorStop(1, 'rgba(255,255,255,0)');
    fx.fillStyle = f; fx.fillRect(0, 0, 256, 8);
    this.flowTex = this.track(new T.CanvasTexture(fc)); this.flowTex.wrapS = T.RepeatWrapping;
    // white blocks down one side of a trunk, so it reads as a banded cable
    const [bc, bx] = canvas(64, 4);
    bx.fillStyle = this.P.trunk[0]; bx.fillRect(0, 0, 64, 4); bx.fillStyle = this.P.trunk[1]; bx.fillRect(0, 0, 22, 4);
    this.bandTex = this.track(new T.CanvasTexture(bc)); this.bandTex.wrapS = T.RepeatWrapping;
    this.geo = {
      led: this.track(new T.BoxGeometry(0.05, 0.026, 0.012)),
      pkt: this.track(new T.SphereGeometry(0.075, 16, 12)),
      shell: this.track(new T.SphereGeometry(0.12, 20, 14)),
      ring: this.track(new T.RingGeometry(0.92, 1, 64)),
      target: this.track(this.targetGeo()),
    };
  }

  // target ring: four arcs with a tick at each side
  targetGeo() {
    const pos = [], idx = [], quad = (a, b, c, d) => { const i = pos.length / 3; for (const p of [a, b, c, d]) pos.push(p[0], p[1], 0); idx.push(i, i + 1, i + 2, i, i + 2, i + 3); };
    const at = (r, t) => [r * Math.cos(t), r * Math.sin(t)], N = 14;
    for (let q = 0; q < 4; q++) {
      const t0 = q * Math.PI / 2 + 0.3, t1 = (q + 1) * Math.PI / 2 - 0.3;
      for (let k = 0; k < N; k++) { const a = t0 + (t1 - t0) * k / N, b = t0 + (t1 - t0) * (k + 1) / N; quad(at(0.965, a), at(1, a), at(1, b), at(0.965, b)); }
      const c = q * Math.PI / 2, w = 0.016; quad(at(0.9, c - w), at(1.05, c - w), at(1.05, c + w), at(0.9, c + w));
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  }

  // ---------- build the room ----------
  build() {
    const { lab, net } = this;
    this.devs = new Map(); this.ports = new Map(); this.hits = []; this.bodies = [];
    for (const d of lab.devices) this.buildDevice(d, spec(d, net.devs[d.name]), 0, 0);
    this.arrange();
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
      const line = new T.Line(this.track(new T.BufferGeometry().setFromPoints(curve.getPoints(48))), new T.LineDashedMaterial({ color: this.P.air, dashSize: 0.16, gapSize: 0.12, transparent: true, opacity: 0.6 }));
      line.computeLineDistances(); this.scene.add(line);
      this.airs.push({ a, b, curve, line, len: curve.getLength(), dim: 0, dimTo: 0 });
    }
    const ringMat = new T.MeshBasicMaterial({ color: this.P.ring, transparent: true, opacity: 0.9, depthWrite: false, side: T.DoubleSide });
    this.selRing = new T.Mesh(this.geo.target, ringMat); this.selRing.rotation.x = -Math.PI / 2; this.selRing.visible = false;
    this.scene.add(this.selRing);
    const hp = this.hoverPort = new T.Mesh(this.track(new T.PlaneGeometry(1, 1)), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, depthWrite: false }));
    hp.visible = false; this.scene.add(hp);
  }
  // a seamless floor: the backdrop shows through, with a pool of light, a few pale blocks and the cast shadows
  floor(size) {
    const P = this.P, N = 768, [c, x] = canvas(N, N), n = 34, cell = N / n;
    let s = 7; const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
    x.fillStyle = P.block;
    for (let run = 0; run < 15; run++) {
      let cx = Math.floor(rnd() * n), cy = Math.floor(rnd() * n);
      for (let k = 0; k < 6; k++) { const w = 1 + Math.floor(rnd() * 3); x.globalAlpha = 0.35 + rnd() * 0.65; x.fillRect(cx * cell, cy * cell, w * cell, cell); cx += w; cy += Math.floor(rnd() * 3) - 1; }
    }
    x.globalAlpha = 1; x.globalCompositeOperation = 'destination-in';
    const g = x.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2);
    g.addColorStop(0, 'rgba(0,0,0,.9)'); g.addColorStop(0.5, 'rgba(0,0,0,.6)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, N, N);
    const tex = this.track(new T.CanvasTexture(c)); tex.magFilter = T.NearestFilter;
    tex.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    const flat = (sz, mat, y, order) => { const m = new T.Mesh(this.track(new T.PlaneGeometry(sz, sz)), mat); m.rotation.x = -Math.PI / 2; m.position.y = y; m.renderOrder = order; this.scene.add(m); return m; };
    flat(size * 0.8, new T.MeshBasicMaterial({ map: this.glowTex, color: P.pool, transparent: true, opacity: P.poolA, depthWrite: false, blending: P.poolAdd ? T.AdditiveBlending : T.NormalBlending }), -0.004, -3);
    flat(size, new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }), -0.003, -2);
    if (P.cast) {
      flat(size, new T.ShadowMaterial({ color: 0x14181c, opacity: P.cast, depthWrite: false }), -0.001, -1).receiveShadow = true;
      const cam = this.lights.key.shadow.camera, e = size / 2.6 + 1.5;
      cam.left = -e; cam.right = e; cam.top = e; cam.bottom = -e; cam.near = 1; cam.far = 60; cam.updateProjectionMatrix();
      this.lights.key.position.set(-7, 17, 9).normalize().multiplyScalar(Math.max(20, e * 1.4)); cam.far = Math.max(60, e * 4); cam.updateProjectionMatrix();
    }
    this.renderer.shadowMap.needsUpdate = true;
  }

  // remembered so the device can fade toward the floor when it is out of focus
  mat(o, m) { o.mats.push({ m, c: m.color.clone(), std: !!m.emissive, tex: !m.emissive && !!m.map, tr: m.transparent, op: m.opacity }); return m; }
  buildDevice(d, sp, X, Z) {
    const g = new T.Group(); g.position.set(X, 0, Z); g.userData.dev = d.name;
    const o = { d, sp, g, mats: [], leds: [], dim: 0, dimTo: 0 };
    this.devs.set(d.name, o);
    const look = d.look || d.kind;
    // contact shadow
    const sh = new T.Mesh(this.track(new T.PlaneGeometry(sp.W + 1.2, sp.D + 1.2)), new T.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.002; g.add(sh);
    if (look === 'ap') this.buildAp(o);
    else if (look === 'laptop') this.buildLaptop(o);
    else if (look === 'phone') this.buildPhone(o);
    else if (d.kind === 'router' || d.kind === 'switch') this.buildBox(o);
    else if (d.kind === 'server') this.buildServer(o);
    else this.buildPc(o);
    // label
    const lbl = document.createElement('div');
    lbl.className = `t3-lbl k-${look}`;
    lbl.addEventListener('click', e => { if (this.tappedTwice('l:' + d.name, e)) this.flyTo(d.name); else this.opts.onSelect?.(d.name); });
    // hosts carry their name on the floor in front, so it doesn't cover the switch ports behind them
    const host = !['router', 'switch'].includes(d.kind) && !['ap', 'wlc'].includes(look), lo = this.css2d(lbl, host ? 'below' : 'above');
    o.host = host; o.lo = lo;
    if (host) lo.position.set(look === 'pc' ? -0.42 : 0, 0, sp.D / 2 + 0.12); else lo.position.set(0, o.top + 0.12, 0);
    g.add(lo);
    o.label = lbl;
    this.scene.add(g);
  }
  face(o, canvasEl, w, h, cx, cy, cz, layout) {
    const tex = this.track(new T.CanvasTexture(canvasEl));
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const m = this.mat(o, new T.MeshStandardMaterial({ map: tex, metalness: 0, roughness: 0.32, envMapIntensity: this.P.env * 0.7 }));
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
  body(o, geo, color, pos, metal = 0, rough = 0.26) {
    const m = new T.Mesh(this.track(geo), this.mat(o, new T.MeshStandardMaterial({ color, metalness: metal, roughness: rough, envMapIntensity: this.P.env })));
    m.position.copy(pos); m.userData = { dev: o.d.name }; m.castShadow = true; o.g.add(m); this.bodies.push(m); return m;
  }
  stripe(o, w, y, z) {
    const m = new T.Mesh(this.track(new T.BoxGeometry(w, 0.012, 0.012)), new T.MeshBasicMaterial({ color: this.P.trim })); m.position.set(0, y, z); o.g.add(m);
    o.stripe = m; this.mat(o, m.material);
  }
  lid(o, kind, y, size, color) {
    const [c, x] = canvas(192, 192); symbol(x, kind, 192, color);
    const tex = this.track(new T.CanvasTexture(c)); tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const m = new T.Mesh(this.track(new T.PlaneGeometry(size, size)), this.mat(o, new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })));
    m.rotation.x = -Math.PI / 2; m.position.set(0, y + 0.003, -0.05); o.g.add(m); o.lidMark = m;
  }
  buildBox(o) {
    const { sp, d } = o, dev = this.net.devs[d.name];
    const feet = 0.05, wlc = d.look === 'wlc', P = this.P, pale = d.kind === 'switch' || wlc;
    o.chassis = this.body(o, new T.RoundedBoxGeometry(sp.W, sp.H, sp.D, 3, 0.06), pale ? P.white : P.black, new T.Vector3(0, feet + sp.H / 2, 0));
    o.feet = feet;
    // rack ears
    for (const s of [-1, 1]) this.body(o, new T.BoxGeometry(0.16, sp.H * 0.92, 0.03), P.metal, new T.Vector3(s * (sp.W / 2 + 0.07), feet + sp.H / 2, sp.D / 2 - 0.12), 0.75, 0.32);
    const fw = sp.W - 0.07, fh = sp.H - 0.07;
    const [c, x] = canvas(fw * PPU, fh * PPU), cw = c.width, ch = c.height;
    glassFace(x, cw, ch);
    const layout = d.kind === 'switch' ? switchLayout(sp, cw, ch) : routerLayout(sp, cw, ch);
    screw(x, 10, ch / 2); screw(x, cw - 10, ch / 2);
    txt(x, d.kind === 'switch' ? 'CATALYST' : wlc ? 'WLC' : 'ISR', 26, ch * 0.3, 15, GLASS.dim, 700);
    txt(x, dev.model || '', 26, ch * 0.3 + 19, 13, GLASS.text, 600);
    txt(x, d.kind === 'switch' ? 'SYST  STAT' : 'PWR  SYS', 26, ch * 0.72, 10, GLASS.dim, 600);
    if (d.kind === 'switch') {
      vents(x, 120, 12, 44, ch - 24);
      const g1 = layout.filter(p => p.ifn.startsWith('Fast')); if (g1.length) txt(x, 'FastEthernet', g1[0].x, ch - 5, 9, GLASS.dim, 600);
      const gu = layout.filter(p => !p.ifn.startsWith('Fast') && layout.some(q => q.ifn.startsWith('Fast'))); if (gu.length) txt(x, 'Gig', gu[0].x, ch - 5, 9, GLASS.dim, 600);
    } else {
      vents(x, cw - 120, 14, 100, ch - 28);
      const ser = layout.filter(p => p.kind === 'serial');
      if (ser.length) {
        const x0 = ser[0].x - 14, x1 = ser[ser.length - 1].x + ser[ser.length - 1].w + 14;
        rr(x, x0, 10, x1 - x0, ch - 20, 6); x.fillStyle = GLASS.mod; x.fill(); x.strokeStyle = GLASS.modEdge; x.lineWidth = 1.5; x.stroke();
        txt(x, 'SERIAL WIC/NIM', x0 + 6, 20, 9, GLASS.text, 700);
        screw(x, x0 + 8, ch - 18); screw(x, x1 - 8, ch - 18);
      }
      // console / aux (decorative)
      const cx0 = cw - 112;
      rj45(x, { x: cx0, y: ch - 46, w: 30, h: 24 }); txt(x, 'CON', cx0 + 15, ch - 56, 9, GLASS.dim, 700, 'center');
      rj45(x, { x: cx0 + 42, y: ch - 46, w: 30, h: 24 }); txt(x, 'AUX', cx0 + 57, ch - 56, 9, GLASS.dim, 700, 'center');
    }
    for (const p of layout) {
      if (p.kind === 'serial') serialConn(x, p); else rj45(x, p);
      if (d.kind === 'router') txt(x, shortIf(p.ifn).replace(/(\D+)/, '$1 '), p.x + p.w / 2, p.y + p.h + 12, 10.5, GLASS.text, 600, 'center');
    }
    this.face(o, c, fw, fh, 0, feet + sp.H / 2, sp.D / 2 + 0.003, layout);
    // system LEDs (always green)
    for (let k = 0; k < 2; k++) {
      const led = new T.Mesh(this.geo.led, new T.MeshBasicMaterial({ color: LEDC.up }));
      led.scale.set(0.8, 0.8, 1); led.position.set(-fw / 2 + (26 + 8 + k * 30) / PPU, feet + sp.H / 2 + fh / 2 - ch * 0.84 / PPU, sp.D / 2 + 0.01);
      o.g.add(led); this.mat(o, led.material);
    }
    if (!pale) this.stripe(o, sp.W * 0.96, feet + sp.H - 0.03, sp.D / 2 + 0.006);
    this.lid(o, wlc ? 'switch' : d.kind, feet + sp.H, Math.min(1.25, sp.D * 0.62), pale ? P.onWhite : P.onBlack);
    o.top = feet + sp.H;
  }
  buildPc(o) {
    const P = this.P;
    // monitor
    const mx = -0.42;
    this.body(o, new T.BoxGeometry(0.5, 0.03, 0.34), P.metal, new T.Vector3(mx, 0.015, 0.05));
    this.body(o, new T.BoxGeometry(0.08, 0.34, 0.06), P.metal, new T.Vector3(mx, 0.2, 0.0));
    this.body(o, new T.RoundedBoxGeometry(1.5, 0.98, 0.07, 2, 0.03), P.white, new T.Vector3(mx, 0.82, 0.03));
    const [sc] = canvas(512, 324);
    const scr = new T.Mesh(this.track(new T.PlaneGeometry(1.4, 0.88)), null);
    const tex = this.track(new T.CanvasTexture(sc));
    scr.material = this.mat(o, new T.MeshBasicMaterial({ map: tex }));
    scr.position.set(mx, 0.82, 0.068); o.g.add(scr);
    o.screen = { canvas: sc, tex, key: '' };
    // tower
    const tx = 0.86;
    this.body(o, new T.RoundedBoxGeometry(0.52, 1.22, 1.2, 2, 0.04), P.white, new T.Vector3(tx, 0.62, 0));
    const [c, x] = canvas(0.46 * PPU, 1.14 * PPU);
    glassFace(x, c.width, c.height);
    x.fillStyle = GLASS.slot; for (let k = 0; k < 2; k++) x.fillRect(12, 18 + k * 26, c.width - 24, 16);
    vents(x, 16, 90, c.width - 32, 70);
    txt(x, 'NIC', c.width / 2, c.height - 74, 11, GLASS.dim, 700, 'center');
    const layout = o.sp.phys.slice(0, 1).map(ifn => ({ ifn, x: c.width / 2 - 21, y: c.height - 62, w: 42, h: 32, kind: 'rj45', ledX: c.width / 2 + 28, ledY: c.height - 68 }));
    for (const p of layout) rj45(x, p);
    this.face(o, c, 0.46, 1.14, tx, 0.62, 0.603, layout);
    // power button ring
    const pw = new T.Mesh(this.track(new T.RingGeometry(0.035, 0.05, 24)), new T.MeshBasicMaterial({ color: 0xf2f3f4 }));
    pw.position.set(tx, 1.0, 0.61); o.g.add(pw); this.mat(o, pw.material);
    o.top = 1.32;
  }
  buildServer(o) {
    const { sp } = o;
    this.body(o, new T.RoundedBoxGeometry(sp.W, sp.H, sp.D, 2, 0.05), this.P.black, new T.Vector3(0, sp.H / 2 + 0.03, 0));
    const fw = sp.W - 0.1, fh = sp.H - 0.12;
    const [c, x] = canvas(fw * PPU, fh * PPU);
    glassFace(x, c.width, c.height);
    for (let k = 0; k < 6; k++) { rr(x, 14, 20 + k * 40, c.width - 28, 30, 4); x.fillStyle = GLASS.slot; x.fill(); x.fillStyle = GLASS.mod; x.fillRect(22, 30 + k * 40, c.width - 80, 3); }
    txt(x, 'SERVER', c.width / 2, c.height - 112, 14, GLASS.text, 700, 'center');
    const svc = (this.net.devs[o.d.name].services || []).slice(0, 3).join(' · ').toUpperCase();
    if (svc) txt(x, svc, c.width / 2, c.height - 94, 10, GLASS.dim, 700, 'center');
    const layout = sp.phys.slice(0, 1).map(ifn => ({ ifn, x: c.width / 2 - 21, y: c.height - 64, w: 42, h: 32, kind: 'rj45', ledX: c.width / 2 + 28, ledY: c.height - 70 }));
    for (const p of layout) rj45(x, p);
    this.face(o, c, fw, fh, 0, sp.H / 2 + 0.03, sp.D / 2 + 0.004, layout);
    o.drives = [];
    for (let k = 0; k < 6; k++) {
      const led = new T.Mesh(this.geo.led, new T.MeshBasicMaterial({ color: LEDC.disk }));
      led.position.set(fw / 2 - 30 / PPU, sp.H / 2 + 0.03 + fh / 2 - (35 + k * 40) / PPU, sp.D / 2 + 0.012); o.g.add(led);
      o.drives.push(led);
    }
    this.stripe(o, sp.W * 0.92, sp.H - 0.02, sp.D / 2 + 0.008);
    o.top = sp.H + 0.03;
  }

  // wireless access point: white slab on feet, two antennas, PoE port on the front, radio waves on top
  buildAp(o) {
    const { sp } = o, feet = 0.06, P = this.P;
    o.chassis = this.body(o, new T.RoundedBoxGeometry(sp.W, sp.H, sp.D, 4, 0.1), P.white, new T.Vector3(0, feet + sp.H / 2, 0));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) this.body(o, new T.CylinderGeometry(0.05, 0.05, feet, 10), P.black, new T.Vector3(sx * (sp.W / 2 - 0.2), feet / 2, sz * (sp.D / 2 - 0.2)));
    const ring = new T.Mesh(this.track(new T.RingGeometry(0.15, 0.21, 40)), new T.MeshBasicMaterial({ color: P.trim }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(0, feet + sp.H + 0.004, 0); o.g.add(ring); this.mat(o, ring.material);
    for (const s of [-1, 1]) {
      const a = this.body(o, new T.CylinderGeometry(0.03, 0.045, 0.56, 12), P.black, new T.Vector3(s * (sp.W / 2 - 0.17), feet + sp.H + 0.26, -sp.D / 2 + 0.17), 0.3, 0.5);
      a.rotation.z = s * 0.14;
    }
    const fw = sp.W * 0.72, fh = sp.H - 0.07;
    const [c, x] = canvas(fw * PPU, fh * PPU);
    glassFace(x, c.width, c.height);
    txt(x, 'AP', 10, c.height / 2, 14, GLASS.text, 800);
    const layout = o.sp.phys.slice(0, 1).map(ifn => ({ ifn, x: c.width / 2 - 18, y: c.height / 2 - 14, w: 36, h: 28, kind: 'rj45', ledX: c.width / 2 + 34, ledY: c.height / 2 }));
    for (const p of layout) rj45(x, p);
    txt(x, 'PoE', c.width / 2 + 44, c.height / 2, 11, GLASS.dim, 700);
    this.face(o, c, fw, fh, 0, feet + sp.H / 2, sp.D / 2 + 0.004, layout);
    o.waves = [0, 1, 2].map(k => {
      const m = new T.Mesh(this.geo.ring, new T.MeshBasicMaterial({ color: P.air, transparent: true, opacity: 0, depthWrite: false, side: T.DoubleSide }));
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
    const W = 1.4, D = 0.95, P = this.P;
    this.body(o, new T.RoundedBoxGeometry(W, 0.06, D, 2, 0.02), P.white, new T.Vector3(0, 0.03, 0.1));
    const kb = new T.Mesh(this.track(new T.PlaneGeometry(W * 0.86, D * 0.46)), this.mat(o, new T.MeshStandardMaterial({ color: P.keys, roughness: 0.7 })));
    kb.rotation.x = -Math.PI / 2; kb.position.set(0, 0.062, 0.0); o.g.add(kb);
    const tp = new T.Mesh(this.track(new T.PlaneGeometry(W * 0.28, D * 0.2)), this.mat(o, new T.MeshStandardMaterial({ color: P.pad, roughness: 0.5 })));
    tp.rotation.x = -Math.PI / 2; tp.position.set(0, 0.062, D * 0.4); o.g.add(tp);
    const lid = new T.Group(); lid.position.set(0, 0.06, 0.1 - D / 2); lid.rotation.x = -0.26; o.g.add(lid);
    const shell = new T.Mesh(this.track(new T.RoundedBoxGeometry(W, 0.9, 0.04, 2, 0.02)), this.mat(o, new T.MeshStandardMaterial({ color: P.white, roughness: 0.26, envMapIntensity: P.env })));
    shell.castShadow = true; shell.position.set(0, 0.45, -0.02); shell.userData = { dev: o.d.name }; lid.add(shell); this.bodies.push(shell);
    this.screenMesh(o, lid, W * 0.92, 0.8, 512, 300, new T.Vector3(0, 0.46, 0.002));
    o.top = 1.0;
  }
  buildPhone(o) {
    const P = this.P;
    this.body(o, new T.BoxGeometry(0.5, 0.08, 0.36), P.metal, new T.Vector3(0, 0.04, 0));
    const ph = new T.Group(); ph.position.set(0, 0.08, 0); ph.rotation.x = -0.22; o.g.add(ph);
    const shell = new T.Mesh(this.track(new T.RoundedBoxGeometry(0.48, 0.94, 0.045, 2, 0.05)), this.mat(o, new T.MeshStandardMaterial({ color: P.black, roughness: 0.2, envMapIntensity: P.env })));
    shell.castShadow = true; shell.position.set(0, 0.47, 0); shell.userData = { dev: o.d.name }; ph.add(shell); this.bodies.push(shell);
    this.screenMesh(o, ph, 0.42, 0.86, 300, 600, new T.Vector3(0, 0.47, 0.024), true);
    o.top = 1.05;
  }
  // the circuit board under the lid, shown by xray(): which chip does what
  buildInside(o) {
    if (o.inside) return o.inside;
    const { sp, d } = o, sw = d.kind === 'switch';
    const bw = sp.W - 0.18, bd = sp.D - 0.22;
    const [c, x] = canvas(bw * 190, bd * 190), W = c.width, H = c.height;
    const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, GLASS.board[0]); g.addColorStop(1, GLASS.board[1]);
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.strokeStyle = 'rgba(255,255,255,.035)'; x.lineWidth = 1;
    for (let k = 0; k < W; k += 18) { x.beginPath(); x.moveTo(k, 0); x.lineTo(k, H); x.stroke(); }
    const chips = sw ? [
      ['SWITCHING ASIC', 'MAC address table (CAM)', 0.5, 0.4, 0.3, 0.32],
      ['CPU', 'STP · CDP · SSH', 0.17, 0.3, 0.17, 0.24],
      ['DRAM', 'running-config', 0.84, 0.26, 0.2, 0.18],
      ['FLASH', 'IOS · vlan.dat', 0.84, 0.56, 0.2, 0.16],
      ['NVRAM', 'startup-config', 0.17, 0.62, 0.17, 0.14],
    ] : [
      ['CPU', 'routing decisions', 0.46, 0.36, 0.24, 0.3],
      ['DRAM', 'running-config · route & ARP tables', 0.8, 0.28, 0.26, 0.2],
      ['NVRAM', 'startup-config', 0.15, 0.28, 0.2, 0.16],
      ['FLASH', 'IOS image', 0.15, 0.58, 0.2, 0.16],
      ['ROM', 'bootstrap · POST', 0.8, 0.6, 0.18, 0.14],
    ];
    const [, , mx, my] = chips[0];
    x.strokeStyle = GLASS.trace; x.lineWidth = 2.5;
    for (const p of o.leds) { const u = (p.local.x + sp.W / 2) / sp.W * W; x.beginPath(); x.moveTo(u, H); x.lineTo(u, H * 0.84); x.lineTo(mx * W + (u - W / 2) * 0.15, my * H + 10); x.stroke(); }
    x.strokeStyle = GLASS.bus;
    for (const ch of chips.slice(1)) { x.beginPath(); x.moveTo(ch[2] * W, ch[3] * H); x.lineTo(mx * W, ch[3] * H); x.lineTo(mx * W, my * H); x.stroke(); }
    for (const [k, [name, sub, cx, cy, cw, chh]] of chips.entries()) {
      const X0 = (cx - cw / 2) * W, Y0 = (cy - chh / 2) * H, w = cw * W, h = chh * H, main = k === 0;
      x.fillStyle = GLASS.pin; for (let j = 6; j < w - 4; j += 7) { x.fillRect(X0 + j, Y0 - 4, 3, 4); x.fillRect(X0 + j, Y0 + h, 3, 4); }
      rr(x, X0, Y0, w, h, 5); x.fillStyle = main ? GLASS.main : GLASS.chip; x.fill(); x.strokeStyle = GLASS.chipEdge; x.lineWidth = 2; x.stroke();
      x.font = `700 ${Math.max(12, Math.min(20, h * 0.26))}px "Segoe UI",Arial,sans-serif`; x.fillStyle = main ? GLASS.mainText : GLASS.text; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText(name, X0 + w / 2, Y0 + h * 0.38, w - 8);
      x.font = `600 ${Math.max(10, Math.min(13, h * 0.16))}px "Segoe UI",Arial,sans-serif`; x.fillStyle = main ? GLASS.mainText : GLASS.dim;
      x.fillText(sub, X0 + w / 2, Y0 + h * 0.7, w - 8);
    }
    x.fillStyle = 'rgba(0,0,0,.45)'; for (const p of o.leds) { const u = (p.local.x + sp.W / 2) / sp.W * W; x.fillRect(u - 7, H - 22, 14, 12); }
    const tex = this.track(new T.CanvasTexture(c)); tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const grp = new T.Group();
    const board = new T.Mesh(this.track(new T.PlaneGeometry(bw, bd)), new T.MeshBasicMaterial({ map: tex }));
    board.rotation.x = -Math.PI / 2; board.position.set(0, (o.feet || 0.05) + 0.05, 0.03); grp.add(board);
    const glow = new T.Sprite(new T.SpriteMaterial({ map: this.glowTex, color: 0xffffff, transparent: true, opacity: 0.35, blending: T.AdditiveBlending, depthWrite: false }));
    o.cpu = new T.Vector3((mx - 0.5) * bw, (o.feet || 0.05) + 0.12, (my - 0.5) * bd + 0.03);
    glow.position.copy(o.cpu); glow.scale.set(1.1, 1.1, 1); grp.add(glow);
    grp.userData.glow = glow; grp.visible = false;
    o.g.add(grp); o.inside = grp;
    return grp;
  }
  // see through a router/switch lid (null = back to normal)
  xray(name, still) {
    const od = name && this.devs.get(name);
    if (!still && od?.chassis && this.opts.frameOnFocus && (od.d.kind === 'router' || od.d.kind === 'switch')) {
      // close-up from the front and above, so the chips on the board can be read
      const hf = 2 * Math.atan(Math.tan(this.cam.fov * Math.PI / 360) * this.cam.aspect);
      const dist = Math.max(3.2, (od.sp.W / 0.7) / 2 / Math.tan(hf / 2));
      const target = od.g.position.clone().setY(od.top * 0.4);
      this.goTo({ target, pos: target.clone().add(new T.Vector3(0, 1.3, 1).normalize().multiplyScalar(dist)) });
    }
    if (this.xrayOn === (name || null)) return;
    const prev = this.devs.get(this.xrayOn);
    if (prev?.chassis) { const m = prev.chassis.material; m.transparent = false; m.opacity = 1; m.depthWrite = true; m.needsUpdate = true; if (prev.inside) prev.inside.visible = false; if (prev.lidMark) prev.lidMark.visible = true; }
    this.xrayOn = null;
    const o = name && this.devs.get(name);
    if (!o?.chassis || !(o.d.kind === 'router' || o.d.kind === 'switch')) return;
    this.xrayOn = name;
    this.buildInside(o).visible = true;
    const m = o.chassis.material; m.transparent = true; m.opacity = 0.14; m.depthWrite = false; m.needsUpdate = true;
    if (o.lidMark) o.lidMark.visible = false;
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
      const m = new T.Mesh(this.track(new T.BoxGeometry(p.w * (ser ? 1.0 : 0.82), p.h * 0.8, plugLen)), new T.MeshStandardMaterial({ color: this.P.plug, roughness: 0.4, envMapIntensity: this.P.env }));
      m.position.copy(p.local).add(new T.Vector3(0, 0, plugLen / 2)); o.g.add(m); this.mat(o, m.material);
      const boot = new T.Mesh(this.track(new T.CylinderGeometry(0.05, 0.06, 0.16, 12)), new T.MeshStandardMaterial({ color: this.P.boot, roughness: 0.5, envMapIntensity: this.P.env }));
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
    const base = new T.Mesh(new T.BufferGeometry(), new T.MeshStandardMaterial({ color: this.P.eth, roughness: 0.38, envMapIntensity: this.P.env }));
    base.castShadow = true;
    const flowMat = new T.MeshBasicMaterial({ map: this.flowTex.clone(), color: this.P.flow, transparent: true, opacity: this.P.flowA, depthWrite: false });
    this.track(flowMat.map); flowMat.map.wrapS = T.RepeatWrapping; flowMat.map.needsUpdate = true;
    const len = curve.getLength();
    flowMat.map.repeat.set(Math.max(1, Math.round(len / 2.2)), 1);
    const flow = new T.Mesh(new T.BufferGeometry(), flowMat);
    this.scene.add(base, flow);
    const c = { a, ai, b, bi, curve, len, seg, base, flow, pa, pb, plugs: [mkPlug(pa, a), mkPlug(pb, b)], dim: 0, dimTo: 0, speed: 0.35 + Math.random() * 0.2 };
    this.cables.push(c);
    // port name tags at both ends
    if (this.opts.portTags !== false) {
      c.tags = [[a, ai, A], [b, bi, B]].map(([dn, ifn, P]) => {
        const el = document.createElement('div'); el.className = 't3-tag'; el.textContent = shortIf(ifn);
        const t = this.css2d(el, 'mid'); t.position.copy(P).add(new T.Vector3(this.devs.get(dn).sp.phys.length > 1 ? 0 : 0.42, -0.16, 0.12)); t.userData.dev = dn; t.userData.key = dn + '|' + ifn; this.scene.add(t); (c.tagObjs ||= []).push(t); return el;
      });
    }
  }

  // cable thickness and banding follow what the link is right now (a port can become a trunk mid-lab)
  dressCable(c, look, color) {
    const m = c.base.material;
    if (c.look !== look) {
      c.look = look; const r = RADIUS[look];
      c.base.geometry.dispose(); c.base.geometry = new T.TubeGeometry(c.curve, c.seg, r, 8, false);
      c.flow.geometry.dispose(); c.flow.geometry = new T.TubeGeometry(c.curve, c.seg, r * 1.12, 8, false);
      if (look === 'trunk') { c.band ||= this.track(this.bandTex.clone()); c.band.needsUpdate = true; c.band.repeat.set(Math.max(2, Math.round(c.len / 0.42)), 1); }
      m.map = look === 'trunk' ? c.band : null; m.needsUpdate = true;
      this.renderer.shadowMap.needsUpdate = true;
    }
    m.color.set(color);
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
      if (o.screen) this.drawScreen(o, dev, nic);
      for (const p of o.leds) {
        const st = net.status(o.d.name, p.ifn);
        p.state = st === 'up' ? 'up' : st === 'err' ? 'err' : 'off';
        const ov = this.portOv?.[o.d.name + '|' + p.ifn];
        if (ov?.st === 'blk' || ov?.st === 'lsn') p.state = 'blk'; else if (ov?.st === 'lrn') p.state = 'lrn'; else if (ov?.st === 'cut') p.state = 'off';
      }
      // the selected device also shows its cabled ports, one lamp each
      const lamps = this.sel === o.d.name && !this.opts.compact ? this.lamps(o.d.name) : '';
      if (o.html !== html + lamps) { o.html = html + lamps; o.label.innerHTML = html + lamps; }
      o.label.classList.toggle('sel', this.sel === o.d.name);
    }
    for (const c of this.cables) {
      const ova = this.portOv?.[c.a + '|' + c.ai], ovb = this.portOv?.[c.b + '|' + c.bi];
      const cut = ova?.st === 'cut' || ovb?.st === 'cut';
      const blk = !cut && [ova, ovb].some(v => v && ['blk', 'lsn', 'lrn'].includes(v.st));
      const up = !cut && net.status(c.a, c.ai) === 'up' && net.status(c.b, c.bi) === 'up';
      c.blk = blk;
      const kind = linkKind(net, [c.a, c.ai, c.b, c.bi]), was = c.up;
      c.up = up; c.kind = kind;
      const look = up || blk ? kind : 'down';
      this.dressCable(c, look, blk && kind !== 'trunk' ? this.P.blk : look === 'trunk' ? (blk ? this.P.blk : 0xffffff) : this.P[look]);
      c.flow.visible = up && !blk;
      if (up && was === false && !cut && !this.opts.compact) { this.linkPulse(c); this.opts.onLinkUp?.(c.a, c.ai, c.b, c.bi); }
      c.tags?.forEach(el => el.classList.toggle('down', !up));
    }
    if (this.sel) this.placeRing();
  }
  lamps(dn) {
    const ports = this.devs.get(dn).leds.filter(p => this.net.devs[dn].ifaces[p.ifn].link);
    return ports.length ? `<span class="t3-lamps">${ports.slice(0, 14).map(p => `<em class="${p.state}"></em>`).join('')}</span>` : '';
  }
  // what a host's screen shows: its addressing, or (in a scene) a live terminal / packet capture
  drawScreen(o, dev, nic) {
    const s = o.screen, term = o.term;
    const lines = o.custom || [
      ...(o.d.ssid ? [['Wi-Fi', o.d.ssid, GLASS.text]] : []),
      ['IPv4', nic?.ip != null ? `${n2ip(nic.ip)} /${maskLen(nic.mask)}` : 'no IP address', nic?.ip != null ? GLASS.text : GLASS.warn],
      ['Gateway', dev.gw != null ? n2ip(dev.gw) : 'none', GLASS.dim],
    ];
    const key = JSON.stringify([term, lines, o.d.name]);
    if (s.key === key) return;
    s.key = key;
    const c = s.canvas, x = c.getContext('2d'), w = c.width, h = c.height;
    if (term) {
      const bar = s.tall ? 52 : 36;
      x.fillStyle = GLASS.screen; x.fillRect(0, 0, w, h);
      x.fillStyle = GLASS.bar; x.fillRect(0, 0, w, bar);
      txt(x, term.title || 'Command Prompt', 12, bar / 2, s.tall ? 20 : 17, GLASS.text, 700);
      if (!s.tall) for (let k = 0; k < 3; k++) { x.fillStyle = GLASS.label; x.beginPath(); x.arc(w - 18 - k * 20, bar / 2, 5.5, 0, 7); x.fill(); }
      const lh = s.tall ? 31 : 24, fs = s.tall ? 18 : 17, top = bar + 8;
      const max = Math.floor((h - top - 6) / lh), L = term.lines.slice(-max);
      x.textAlign = 'left'; x.textBaseline = 'middle';
      L.forEach((ln, k) => {
        const [t, col] = Array.isArray(ln) ? ln : [ln, null];
        x.font = `${/^(C:|R\d|S\d|\S+[#>])/.test(t) ? 700 : 500} ${fs}px Consolas,"Cascadia Mono",monospace`;
        x.fillStyle = col || (/^Reply from .*bytes=|^!!!|Success rate is [1-9]/.test(t) ? GLASS.ok : /timed out|unreachable|failed|\.\.\.\.\./i.test(t) ? GLASS.bad : /^(C:|R\d|S\d)/.test(t) ? GLASS.prompt : GLASS.term);
        x.fillText(t, 10, top + k * lh + lh / 2, w - 20);
      });
      if (!term.cap) { const y = top + L.length * lh; if (y + lh < h) { x.fillStyle = GLASS.term; x.fillRect(10, y + 4, 11, lh - 8); } }
    } else {
      x.fillStyle = GLASS.screen; x.fillRect(0, 0, w, h);
      if (s.tall) {
        txt(x, o.d.name, w / 2, 70, 38, GLASS.text, 700, 'center');
        let y = 150;
        for (const [k, v, col] of lines) { txt(x, k, 22, y, 22, GLASS.label, 600); x.font = `600 24px "Segoe UI",Arial,sans-serif`; x.fillStyle = col || GLASS.text; x.textAlign = 'left'; x.fillText(v, 22, y + 34, w - 40); y += 92; }
      } else {
        txt(x, o.d.name, 26, 44, 40, GLASS.text, 700);
        txt(x, o.d.look === 'laptop' ? 'Laptop · Wi-Fi' : o.d.kind === 'server' ? 'Server' : 'PC', 28, 82, 20, GLASS.label, 600);
        let y = 130;
        for (const [k, v, col] of lines.slice(0, 4)) { x.font = `600 24px "Segoe UI",Arial,sans-serif`; x.fillStyle = col || GLASS.text; x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillText(`${k}  ${v}`, 26, y, w - 46); y += 40; }
        if (lines.length <= 3 && y + 40 < h) txt(x, 'C:\\> _', 26, y + 30, 24, GLASS.label, 500);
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
        t = this.css2d(document.createElement('div'), 'mid'); t.userData.dev = k.split('|')[0]; this.scene.add(t); this.roleTags.set(k, t);
      }
      const [dn, ifn] = k.split('|');
      const of = off[k] || { px: 0, dy: 0 };
      t.position.copy(this.portWorld(dn, ifn)).add(new T.Vector3(0, 0.38 + of.dy, 0.45));
      const el = t.element.firstChild;
      el.style.marginLeft = of.px + 'px'; // screen pixels, so tags stay apart at any zoom
      el.className = `t3-role r-${v.role.toLowerCase()} s-${v.st || ''}`;
      el.innerHTML = `<i>${esc(shortIf(ifn))}</i> ${esc(v.role)}${ROLE_ST[v.st] ? `<span class="rs">· ${ROLE_ST[v.st]}</span>` : ''}`;
    }
    this.labels.domElement.classList.toggle('t3-roles', this.roleTags.size > 0 || this.devs.size > 6);
    for (const o of this.devs.values()) o.label._w = 0;
    this.update();
  }

  // Port and role tags share a small space: move each to the nearest free spot. A port tag with no room is
  // left out (zoom in to see it); a role tag always shows. Sizes are cached, so this costs no layout work.
  declutter() {
    const W = this.host.clientWidth, H = this.host.clientHeight, v = this._v ||= new T.Vector3(), taken = [];
    const size = el => { const k = el.className + el.textContent; if (el._k !== k || !el._w) { el._k = k; el._w = el.offsetWidth; el._h = el.offsetHeight; } return el._w; };
    const at = o => { o.getWorldPosition(v).project(this.cam); return v.z > 1 ? null : [(v.x + 1) * W / 2, (1 - v.y) * H / 2]; };
    for (const o of this.devs.values()) {
      const p = at(o.lo); if (!p || !size(o.label)) continue;
      taken.push([p[0] - o.label._w / 2, o.host ? p[1] : p[1] - 2 - o.label._h, o.label._w, o.label._h]);
      const { W: w, D: dd } = o.sp, q = o.g.position; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; // its body, which other devices' tags keep off
      for (let k = 0; k < 8; k++) { v.set(q.x + (k & 1 ? w : -w) / 2, k & 2 ? o.top : 0, q.z + (k & 4 ? dd : -dd) / 2).project(this.cam); const a = (v.x + 1) * W / 2, b = (1 - v.y) * H / 2; x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b); }
      taken.push([x0, y0, x1 - x0, y1 - y0, o.d.name]);
    }
    if (this.opts.topInset) taken.push([0, 0, W, this.usable().y0 - 8]); // the legend and buttons
    for (const m of this.marks) { const p = m.userData.dev && at(m); if (p) taken.push([p[0] - 18, p[1] - (this.small ? 66 : 82), 36, 36]); }
    const over = (x, y, w, h, own) => taken.reduce((s, r) => own && r[4] === own ? s : s + Math.max(0, Math.min(x + w, r[0] + r[2]) - Math.max(x, r[0]) + 2) * Math.max(0, Math.min(y + h, r[1] + r[3]) - Math.max(y, r[1]) + 2), 0);
    const place = (o, keep) => {
      const el = o.element.firstChild, own = o.userData.dev, p = at(o); if (!p || !size(el)) return;
      const w = el._w, h = el._h, bx = p[0] - w / 2 + (this.small ? 0 : parseFloat(el.style.marginLeft) || 0), by = p[1] - h / 2, sx = w * 0.55, sy = h + 3;
      const tries = SPOTS.map(s => [s[0] * sx, s[1] * sy]);
      let best = null, least = Infinity;
      for (const c of tries) {
        const x = bx + c[0], y = by + c[1], out = x < 2 || y < 2 || x + w > W - 2 || y + h > H - 2, n = over(x, y, w, h, own) + (out ? 4000 : 0);
        if (n < least) { least = n; best = c; } if (!n) break;
      }
      // stay put while the old spot is still free and about as near, so tags don't hop as the view moves
      const far = c => Math.abs(c[0]) / sx + Math.abs(c[1]) / sy;
      if (el._c && best !== el._c && far(el._c) - far(best) <= 1 && !over(bx + el._c[0], by + el._c[1], w, h, own)) best = el._c;
      const show = keep || !least;
      el.style.visibility = show ? '' : 'hidden';
      if (!show) { el._c = null; return; }
      el._c = best; el.style.translate = `calc(-50% + ${best[0].toFixed(1)}px) calc(-50% + ${best[1].toFixed(1)}px)`;
      taken.push([bx + best[0], by + best[1], w, h]);
    };
    if (this.roleTags) for (const t of this.roleTags.values()) place(t, true);
    const near = this.homeView && this.cam.position.distanceTo(this.controls.target) < this.homeView.d * 0.62, few = this.plan.short && !near && !this.opts.compact;
    const mine = this.sel, on = n => n === mine || n === this.hoverDev, tags = [];
    for (const c of this.cables) for (const t of c.tagObjs || []) if (!few || on(c.a) || on(c.b)) tags.push(t); else { t.element.firstChild.style.visibility = 'hidden'; t.element.firstChild._c = null; }
    tags.sort((a, b) => (b.userData.dev === mine) - (a.userData.dev === mine)); // the open device's ports first
    for (const t of tags) if (this.roleTags?.has(t.userData.key)) t.element.firstChild.style.visibility = 'hidden'; else place(t, false); // its role tag names the port already
  }

  // ---------- selection, focus, view ----------
  select(name) { this.sel = name; this.update(); this.nf = 0; }
  placeRing() {
    const o = this.devs.get(this.sel);
    if (!o) { this.selRing.visible = false; return; }
    this.selRing.visible = true;
    this.selRing.position.set(o.g.position.x, 0.01, o.g.position.z);
    this.selRing.scale.set(o.sp.W / 2 + 0.6, o.sp.D / 2 + 0.6, 1);
  }
  focus(names) {
    const set = names && names.length ? new Set(names.filter(Boolean)) : null;
    this.applyFocus(set);
    this.framed = set && this.opts.frameOnFocus ? [...set] : null;
    if (this.framed) this.frame(this.framed);
  }
  applyFocus(set, now) {
    this.focusSet = set;
    for (const [n, o] of this.devs) { o.dimTo = !set || set.has(n) ? 0 : 1; if (now) o.dim = o.dimTo * 0.99; o.label.classList.toggle('dim', !!set && !set.has(n)); o.label.classList.toggle('hot', !!set && set.has(n)); }
    for (const c of this.cables) c.dimTo = !set || (set.has(c.a) && set.has(c.b)) ? 0 : 1;
    for (const a of this.airs || []) a.dimTo = !set || (set.has(a.a) && set.has(a.b)) ? 0 : 1;
  }
  // ---------- layout and framing: worked out in screen pixels, so names never land on another device ----------
  // the part of the view that is free for the network
  usable() {
    const W = this.host.clientWidth || 640, H = this.host.clientHeight || 380, o = this.opts;
    if (this.inset) return { W, H, x0: W * this.inset[0] + 18, y0: 24, x1: W - 18, y1: H * (1 - this.inset[1]) - 18 };
    if (o.demo) return { W, H, x0: W * 0.07, y0: H * 0.09, x1: W * 0.93, y1: H * 0.85 };
    const m = W < 480 ? 8 : 18, top = o.topInset?.() || (o.compact ? (H < 300 ? 30 : 48) : 14);
    return { W, H, x0: m, y0: Math.min(top, H * 0.4), x1: W - m, y1: H - (o.compact ? 20 : H < 360 ? 9 : 18) };
  }
  // short: names only, details for the open or pointed-at device
  isShort(W, H) { return !this.opts.demo && (H < 380 || W < 480); }
  // name tag sizes, worked out from the text (nothing is laid out by the browser yet)
  tagSizes(short, wide) {
    const x = this._mx ||= canvas(4, 4)[1], net = this.net, small = this.host.clientWidth < 480, many = this.devs.size > 6, out = {};
    for (const [n, o] of this.devs) {
      const dev = net.devs[n], end = o.d.kind === 'pc' || o.d.kind === 'server', nic = end ? dev.ifaces[o.sp.phys[0]] : null;
      const sub = o.sub ?? (nic ? (nic.ip != null ? n2ip(nic.ip) : 'no IP') : dev.model || o.d.kind);
      const fs = small ? 12.5 : 13.5; x.font = `900 ${fs}px "Helvetica Neue",Helvetica,Arial,sans-serif`;
      let w = x.measureText(end ? n : dev.hostname).width, h = fs * 1.25; x.font = '500 12.5px "Cascadia Mono",Consolas,monospace';
      const sw = Math.max(x.measureText(sub).width, String(sub).length * 7.4);
      const subOn = !this.opts.namesOnly && !(small && (many || !end || this.roleTags?.size));
      if (short && !this.opts.compact) { if (wide) w += 6 + sw; } else if (subOn) { w = Math.max(w, sw); h += 16.5; if (!end && !this.opts.compact && !this.opts.demo) h += 11; }
      out[n] = [w + 21, h + 8];
    }
    return out;
  }
  // a camera looking along -dir at t from distance d: gives pixel positions without touching the real one
  lens(dir, u) {
    const D = dir.clone().normalize(), R = new T.Vector3(0, 1, 0).cross(D).normalize(), Up = D.clone().cross(R);
    const F = u.H / 2 / Math.tan(this.cam.fov * Math.PI / 360), cx = (u.x0 + u.x1) / 2, cy = (u.y0 + u.y1) / 2;
    return { D, R, Up, F, cx, cy, at: (x, y, z, t, d) => {
      const a = x - t.x, b = y - t.y, c = z - t.z, k = F / Math.max(0.5, d - (a * D.x + b * D.y + c * D.z));
      return [cx + (a * R.x + b * R.y + c * R.z) * k, cy - (a * Up.x + b * Up.y + c * Up.z) * k];
    } };
  }
  rects(n, p, L, t, d, size) {
    const o = this.devs.get(n), { W, D } = o.sp, b = [1e9, 1e9, -1e9, -1e9];
    for (let k = 0; k < 8; k++) { const q = L.at(p[0] + (k & 1 ? W : -W) / 2, k & 2 ? o.top : 0, p[1] + (k & 4 ? D : -D) / 2, t, d); b[0] = Math.min(b[0], q[0]); b[1] = Math.min(b[1], q[1]); b[2] = Math.max(b[2], q[0]); b[3] = Math.max(b[3], q[1]); }
    const l = o.lo.position, a = L.at(p[0] + l.x, l.y, p[1] + l.z, t, d), [w, h] = size[n];
    return [b, o.host ? [a[0] - w / 2, a[1], a[0] + w / 2, a[1] + h] : [a[0] - w / 2, a[1] - 2 - h, a[0] + w / 2, a[1] - 2]];
  }
  // the closest view along dir that holds these devices and their names inside the free part of the pane
  fit(names, pos, dir, u, size) {
    const L = this.lens(dir, u), aw = u.x1 - u.x0, ah = u.y1 - u.y0, t = new T.Vector3(), near = L.F / (u.H < 380 ? 82 : 120);
    let xs = 0, zs = 0; for (const n of names) { xs += pos[n][0]; zs += pos[n][1]; } t.set(xs / names.length, 0.3, zs / names.length);
    let d = 30, all, U;
    for (let k = 0; k < 16; k++) {
      all = {}; U = [1e9, 1e9, -1e9, -1e9];
      for (const n of names) { const r = all[n] = this.rects(n, pos[n], L, t, d, size); for (const q of r) { U[0] = Math.min(U[0], q[0]); U[1] = Math.min(U[1], q[1]); U[2] = Math.max(U[2], q[2]); U[3] = Math.max(U[3], q[3]); } }
      const f = Math.max((U[2] - U[0]) / aw, (U[3] - U[1]) / ah), sx = ((U[0] + U[2]) / 2 - L.cx) * d / L.F, sy = ((U[1] + U[3]) / 2 - L.cy) * d / L.F;
      if (k === 15 || (Math.abs(sx) + Math.abs(sy) < 0.01 && (Math.abs(f - 1) < 0.004 || (d <= near && f < 1)))) break;
      t.addScaledVector(L.R, sx).addScaledVector(L.Up, -sy);
      d = Math.max(near, d * Math.min(1.6, Math.max(0.6, f)));
    }
    return { d, t, L, all, U, s: L.F / d };
  }
  // Stand the devices so the whole network reads at this pane size: start from the lab's diagram stretched over the
  // pane, then nudge apart whatever would cover something else on screen. Keeps the largest size that works.
  solve() {
    const u = this.usable(), ds = this.lab.devices, N = ds.length, short = this.isShort(u.W, u.H), aw = u.x1 - u.x0, ah = u.y1 - u.y0;
    const xs = ds.map(d => d.x), ys = ds.map(d => d.y), lo = a => Math.min(...a), hi = a => Math.max(...a), kinds = a => new Set(a.map(v => Math.round(v / 60))).size;
    const X0 = (lo(xs) + hi(xs)) / 2, Y0 = (lo(ys) + hi(ys)) / 2, RX = Math.max(1, hi(xs) - lo(xs)), RY = Math.max(1, hi(ys) - lo(ys)), cols = kinds(xs), rows = kinds(ys);
    const wmax = hi(ds.map(d => this.devs.get(d.name).sp.W));
    const attempt = (px, el, size) => {
      const dir = new T.Vector3(0, Math.sin(el), Math.cos(el)), sin = Math.sin(el), L = this.lens(dir, u), t = new T.Vector3(0, 0.3, 0), d = L.F / px;
      const Sx = Math.max(0, Math.min(aw / px - wmax, (cols - 1) * 7.5)) / RX, Sz = Math.max(0, Math.min(ah / px / sin - 2.4, (rows - 1) * 5.5)) / RY;
      const home = ds.map(q => [(q.x - X0) * Sx, (q.y - Y0) * Sz]), p = home.map(q => [...q]);
      for (let it = 0; it < 110; it++) {
        const r = ds.map((q, i) => this.rects(q.name, p[i], L, t, d, size)), mv = p.map(() => [0, 0]); let bad = 0;
        for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
          let ox = 0, oy = 0;
          for (const [a, b, m] of [[r[i][0], r[j][0], 5], [r[i][1], r[j][0], 4], [r[i][0], r[j][1], 4], [r[i][1], r[j][1], 6]]) {
            const x = Math.min(a[2], b[2]) - Math.max(a[0], b[0]) + m, y = Math.min(a[3], b[3]) - Math.max(a[1], b[1]) + m;
            if (x > 0.3 && y > 0.3) { ox = Math.max(ox, x); oy = Math.max(oy, y); }
          }
          if (!ox) continue;
          bad++;
          const dx = ds[j].x - ds[i].x, dy = ds[j].y - ds[i].y, cx = ox / aw * (Math.abs(dx) < 20 ? 1.7 : 1), cy = oy / ah * (Math.abs(dy) < 20 ? 1.7 : 1);
          if (cx <= cy) { const g = (Math.abs(dx) < 20 ? ((i + j) % 2 || -1) * (Math.sign(p[j][0] - p[i][0]) || 1) : Math.sign(dx)), q = Math.abs(p[j][0] - p[i][0]) > 0.3 && Math.abs(dx) < 20 ? Math.sign(p[j][0] - p[i][0]) : g; mv[i][0] -= q * ox * 0.55 / px; mv[j][0] += q * ox * 0.55 / px; }
          else { const q = Math.sign(dy) || Math.sign(p[j][1] - p[i][1]) || 1; mv[i][1] -= q * oy * 0.55 / px / sin; mv[j][1] += q * oy * 0.55 / px / sin; }
        }
        r.forEach(([a, b], i) => {
          const l = u.x0 - Math.min(a[0], b[0]), rr = Math.max(a[2], b[2]) - u.x1, tp = u.y0 - Math.min(a[1], b[1]), bt = Math.max(a[3], b[3]) - u.y1;
          if (l > 0.5 || rr > 0.5 || tp > 0.5 || bt > 0.5) bad++;
          mv[i][0] += (Math.max(0, l) - Math.max(0, rr)) / px; mv[i][1] += (Math.max(0, tp) - Math.max(0, bt)) / px / sin;
        });
        if (!bad) {
          for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if ((ds[j].x - ds[i].x > 70 && (p[i][0] - p[j][0]) * px > 14) || (ds[j].y - ds[i].y > 70 && (p[i][1] - p[j][1]) * px * sin > 14)) return null; // no longer the lab's diagram
          return { pos: Object.fromEntries(ds.map((q, i) => [q.name, p[i]])), dir };
        }
        // things that slipped past each other go back to the order of the diagram
        for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const x = p[i][0] - p[j][0], z = p[i][1] - p[j][1]; if (ds[j].x - ds[i].x > 70 && x > 0) { mv[i][0] -= x * 0.3; mv[j][0] += x * 0.3; } if (ds[j].y - ds[i].y > 70 && z > 0) { mv[i][1] -= z * 0.3; mv[j][1] += z * 0.3; } }
        const pull = it < 60 ? 0.04 : 0;
        p.forEach((q, i) => { for (const a of [0, 1]) q[a] += Math.max(-2, Math.min(2, mv[i][a])) + (home[i][a] - q[a]) * pull; });
      }
      return null;
    };
    const cap = u.H < 380 ? 78 : 115;
    // step down until it fits, then try once between that step and the last
    const largest = (el, size) => {
      const names = ds.reduce((a, q) => a + size[q.name][0] * size[q.name][1], 0), solid = ds.reduce((a, q) => { const o = this.devs.get(q.name); return a + o.sp.W * (o.top * Math.cos(el) + o.sp.D * Math.sin(el)); }, 0);
      for (let px = cap; px >= 5; px *= 0.87) { if (names * 0.6 + solid * px * px > aw * ah * 0.85) continue; const ok = attempt(px, el, size); if (!ok) continue; const up = px < cap && attempt(px * 1.07, el, size); return up ? { px: px * 1.07, el, ok: up } : { px, el, ok }; }
      return { px: 0, el, ok: null };
    };
    const lean = this.tagSizes(short, false);
    let best = null;
    for (const el of this.opts.demo ? [0.62, 0.72] : [0.72, 0.9]) { const q = largest(el, lean); if (!best || q.px > best.px * 1.04) best = q; }
    if (!best.ok) best = largest(1.08, lean);
    if (!best.ok) return { wide: false, short, px: 8, bad: true, pos: Object.fromEntries(ds.map(q => [q.name, [(q.x - X0) * 0.02, (q.y - Y0) * 0.02]])), dir: new T.Vector3(0, 0.78, 0.62) }; // nothing fits without touching: the plain diagram
    // a little under the limit leaves air and keeps rows and columns straighter; long tags only if they cost almost nothing
    let wide = false; const calm = best.px >= cap ? best.ok : attempt(best.px * 0.93, best.el, lean) || best.ok;
    let out = calm;
    if (short && !this.opts.compact && u.W >= 480) { const q = attempt(best.px * 0.9, best.el, this.tagSizes(true, true)); if (q) { out = q; wide = true; } }
    return { pos: out.pos, dir: out.dir, wide, short, px: best.px };
  }
  arrange() {
    const b = this.plan = this.solve();
    for (const [n, [x, z]] of Object.entries(b.pos)) this.devs.get(n).g.position.set(x, 0, z);
    this.labels.domElement.classList.toggle('t3-short', b.short && !this.opts.compact); this.labels.domElement.classList.toggle('t3-names', b.short && !b.wide);
  }
  // the pane changed shape (dragged, or opened big): stand the devices again if they would sit differently
  rearrange() {
    if (!this.alive || this.userMoved || this.booting || this.running || this.opts.demo) return;
    const b = this.solve(), old = this.plan;
    if (b.short === old.short && b.wide === old.wide && Object.entries(b.pos).every(([n, p]) => Math.hypot(p[0] - old.pos[n][0], p[1] - old.pos[n][1]) < 0.35)) return;
    this.retheme();
    if (this.framed) this.frame(this.framed, true); else this.home(true);
  }
  viewFor(names, dir) {
    names = names.filter(n => this.devs.has(n)); if (!names.length) return null;
    const pos = Object.fromEntries([...this.devs].map(([n, o]) => [n, [o.g.position.x, o.g.position.z]]));
    const f = this.fit(names, pos, dir, this.usable(), this.tagSizes(this.plan.short, this.plan.wide));
    return { target: f.t, pos: f.t.clone().addScaledVector(f.L.D, f.d), d: f.d };
  }
  home(instant) {
    const v = this.viewFor([...this.devs.keys()], this.plan.dir);
    if (!v) return;
    this.homeView = v;
    if (instant) { this.tween = null; this.cam.position.copy(v.pos); this.controls.target.copy(v.target); this.cam.lookAt(v.target); this.controls.update(); }
    else this.goTo(v);
  }
  frame(names, instant) {
    const dir = this.cam.position.clone().sub(this.controls.target);
    const el = Math.atan2(dir.y, Math.hypot(dir.x, dir.z));
    if (el < 0.55 || el > 1.1) { const hz = Math.hypot(dir.x, dir.z) || 1; dir.set(dir.x / hz, Math.tan(0.85), dir.z / hz); }
    const v = this.viewFor(names, dir); if (!v) return;
    if (instant) { this.tween = null; this.cam.position.copy(v.pos); this.controls.target.copy(v.target); this.controls.update(); } else this.goTo(v);
  }
  goTo(v, dur = 900) { this.tween = { t0: performance.now(), dur, p0: this.cam.position.clone(), t0v: this.controls.target.clone(), p1: v.pos, t1: v.target }; }
  // zoom by f (< 1 = closer) about a point that stays put on screen: the point under the pointer,
  // else the selected device (the + / − buttons), else the centre of the view
  // on a phone one finger scrolls the page, except full screen, where there is no page and it moves the network
  setBig(on) {
    if (!this.mobile) return;
    this.controls.touches.ONE = on ? T.TOUCH.PAN : null;
    this.renderer.domElement.style.touchAction = on ? 'none' : 'pan-y';
  }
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
    if (this.hoverDev !== name) { this.hoverDev = name; for (const [n, o] of this.devs) o.label.classList.toggle('hov', n === name); if (this.plan.short) this.nf = 0; }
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
    const L = [`<b>${esc(host(dn))} · ${esc(ifn)}</b>`, `<span class="st ${st}">${esc(stTxt)}</span>`];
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
        const marks = [];
        for (const s of rt.segs) { if (s.outPort) marks.push({ d: s.d0, p: s.outPort }); if (s.inPort) marks.push({ d: s.d0 + s.len, p: s.inPort }); }
        this.launch(m, rt, dur, performance.now(), batch, marks);
      }
    });
  }
  // the visible part of one packet: a glossy bead in its type colour, a short trail and a name tag
  launch(m, rt, dur, t0, batch, marks) {
    const col = new T.Color(pktColor(m.cls)), g = new T.Group();
    const shell = new T.Mesh(this.geo.shell, new T.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.45, roughness: 0.25 }));
    const halo = new T.Sprite(new T.SpriteMaterial({ map: this.glowTex, color: col, transparent: true, opacity: 0.5, depthWrite: false }));
    halo.scale.set(0.7, 0.7, 1);
    g.add(shell, halo);
    const trail = [];
    for (let k = 0; k < 8; k++) { const s = new T.Sprite(new T.SpriteMaterial({ map: this.glowTex, color: col, transparent: true, opacity: 0.75 * (1 - k / 8), depthWrite: false })); const sc = 0.3 * (1 - k / 11); s.scale.set(sc, sc, 1); this.scene.add(s); trail.push(s); }
    let lbl = null;
    if (m.label) { const el = document.createElement('div'); el.className = `t3-pkt c-${m.cls || 'def'}`; el.style.setProperty('--pk', '#' + col.getHexString()); el.textContent = m.label.replace(/<[^>]+>/g, ''); lbl = this.css2d(el); lbl.position.set(0, 0.16, 0); g.add(lbl); }
    this.scene.add(g);
    this.packets.push({ m, g, trail, rt, dur, t0, batch, marks, lbl, last: rt.segs.at(-1) });
  }
  stripPacket(p) {
    p.lbl?.removeFromParent(); p.g.removeFromParent(); for (const s of p.trail) s.removeFromParent();
    p.g.traverse(x => { if (x.material) { x.material.dispose(); } });
    p.trail.forEach(s => s.material.dispose());
  }
  cancel() {
    for (const p of this.packets) this.dropPacket(p, true);
    this.packets = [];
  }
  dropPacket(p, cancelled) {
    this.stripPacket(p);
    if (!p.batch.done && (cancelled || !this.packets.some(q => q !== p && q.batch === p.batch))) { p.batch.done = true; p.batch.res(); }
  }
  pulse(dev, cls = 'ok') {
    const o = this.devs.get(dev); if (!o) return;
    const col = PULSE[cls] || PULSE.info;
    const m = new T.Mesh(this.geo.ring, new T.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.9, depthWrite: false, side: T.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.set(o.g.position.x, 0.02, o.g.position.z); this.scene.add(m);
    this.fx.push({ m, t0: performance.now(), dur: 1100, base: Math.max(o.sp.W, o.sp.D) / 2 + 0.3 });
  }
  // one bead runs the length of a cable that has just come up
  linkPulse(c) {
    const m = new T.Mesh(this.geo.shell, new T.MeshBasicMaterial({ color: LEDC.up, transparent: true })); m.scale.setScalar(0.8); this.scene.add(m);
    this.fx.push({ m, t0: performance.now(), dur: 850, along: c.curve });
  }
  // an objective was met on this device: the target ring closes in on it once
  lockOn(dev) {
    const o = this.devs.get(dev); if (!o) return false;
    const m = new T.Mesh(this.geo.target, new T.MeshBasicMaterial({ color: PULSE.ok, transparent: true, depthWrite: false, side: T.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.set(o.g.position.x, 0.03, o.g.position.z); m.renderOrder = 2; this.scene.add(m);
    this.fx.push({ m, t0: performance.now(), dur: 1000, lock: [o.sp.W / 2 + 0.6, o.sp.D / 2 + 0.6] });
    return true;
  }
  // launch: the camera flies in while devices power up in order and each link lights if it really is up
  intro(dur = 1500) {
    if (!this.homeView) return;
    const now = performance.now(), v = this.homeView, d = v.pos.clone().sub(v.target);
    this.cam.position.copy(v.target).add(d.clone().multiplyScalar(2.1).applyAxisAngle(new T.Vector3(0, 1, 0), -0.55)); this.cam.position.y *= 1.25;
    this.controls.target.copy(v.target); this.goTo(v, dur);
    const rank = { router: 0, switch: 1 }, L = [...this.devs.values()].sort((a, b) => (rank[a.d.kind] ?? 2) - (rank[b.d.kind] ?? 2) || a.d.x - b.d.x);
    L.forEach((o, k) => { o.bootAt = now + 150 + (dur - 650) * k / L.length; o.dim = o.dimTo = 1; o.shown = -1; o.label.classList.add('off'); });
    for (const c of this.cables) { c.bootAt = Math.max(this.devs.get(c.a).bootAt, this.devs.get(c.b).bootAt) + 160; c.dim = c.dimTo = 1; }
    this.booting = true; this.host.classList.add('t3-booting');
  }
  skipIntro() {
    if (!this.booting) return;
    this.booting = false; this.host.classList.remove('t3-booting');
    for (const o of this.devs.values()) { o.bootAt = 0; o.dimTo = 0; o.label.classList.remove('off'); }
    for (const c of this.cables) { c.bootAt = 0; c.dimTo = 0; }
    if (this.homeView && this.tween) { this.cam.position.copy(this.homeView.pos); this.controls.target.copy(this.homeView.target); this.tween = null; }
  }
  // end screen: the finished network turns slowly with traffic on the links that are up
  // pairs: hosts that really reach each other; inset: share of the view (x, y) covered by the results panel
  showcase(on, pairs = null, inset = [0, 0]) {
    this.pairs = pairs; this.running = on; this.userMoved = false;
    this.inset = on ? inset : null; this.applyInset(); this.home(true); this.sway = 0; this.controls.autoRotate = on;
    clearInterval(this.demoTimer); if (on) { this.demoTraffic(); this.demoTimer = setInterval(() => this.demoTraffic(), 1500); }
  }
  markQuiet(dev, kind) { this.mark(dev, kind, true); }
  mark(dev, kind, quiet) {
    const o = this.devs.get(dev); if (!o) return;
    const el = document.createElement('div'); el.className = `t3-mark ${kind}`; el.innerHTML = MARKS[kind] || esc(kind);
    if (quiet) el.classList.add('quiet');
    const m = this.css2d(el); m.userData = { dev, kind }; m.position.set(0, o.top + 0.12, 0); o.g.add(m); this.marks.push(m);
    o.label.parentNode && (o.label.parentNode.style.zIndex = 1);
    if (!quiet) this.pulse(dev, kind);
  }
  clearMarks() { for (const m of this.marks) m.removeFromParent(); this.marks = []; }

  // ---------- demo traffic (home screen) ----------
  demoTraffic() {
    if (!this.visible || document.hidden || this.packets.length) return;
    if (this.pairs || this.opts.pairs) { // only traffic the network would really carry
      const ps = this.pairs || this.opts.pairs; if (!ps.length) return;
      const { path, cls = '', back } = ps[Math.floor(Math.random() * ps.length)];
      this.send([{ path, cls }], { speed: 4.5, max: 4 }).then(() => { if (this.alive && back) this.send([{ path: [...path].reverse(), cls: back }], { speed: 4.5, max: 4 }); });
      return;
    }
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
    this.renderer.setSize(W, H); this.labels.setSize(W, H);
    this.small = W < 480; this.labels.domElement.classList.toggle('t3-sm', this.small); if (this.devs?.size > 6) this.labels.domElement.classList.add('t3-roles'); // short labels on a small view
    for (const o of this.devs?.values() || []) o.label._w = 0; if (this.roleTags) for (const t of this.roleTags.values()) t.element.firstChild._w = 0;
    this.cam.aspect = W / H; this.applyInset();
    if (this.framed && !this.userMoved) this.frame(this.framed, true);
    else if (!this.userMoved && !this.booting) this.home(true); // keep the whole network framed until the student moves the camera
    clearTimeout(this.reT); this.reT = setTimeout(() => this.rearrange(), 180);
  }
  // the optical centre sits in the middle of the free part of the pane
  applyInset() {
    const u = this.usable();
    this.cam.setViewOffset(u.W, u.H, u.W / 2 - (u.x0 + u.x1) / 2, u.H / 2 - (u.y0 + u.y1) / 2, u.W, u.H);
  }
  loop(now) {
    if (!this.alive) return;
    this.raf = requestAnimationFrame(this.loop);
    if (!this.visible || document.hidden) { this.last = 0; return; }
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 0.016; this.last = now;
    const busy = this.packets.length || this.tween || this.interacting || this.fx.length || this.booting || this.dimming;
    if (!busy && (++this.frameN % 2)) return; // ~30 fps when nothing moves
    this.tick(dt, now);
    // showpiece views sway a little to each side, so names and front panels stay readable
    if (this.controls.autoRotate) { this.sway = (this.sway || 0) + dt; this.controls.autoRotateSpeed = 60 * dt * 0.55 * Math.cos(this.sway / 5); }
    this.controls.update();
    this.renderer.render(this.scene, this.cam);
    this.labels.render(this.scene, this.cam);
    if ((this.nf = (this.nf || 0) + 1) % 8 === 1) this.declutter();
    // slow graphics: draw fewer pixels
    if (busy) { this.ft = (this.ft || 16) * 0.95 + (dt * 1000) * 0.05; if (this.ft > 38 && !this.lowRes) { this.lowRes = true; this.renderer.setPixelRatio(1); } }
  }
  tick(dt, now) {
    for (const c of this.cables) {
      if (c.bootAt && now >= c.bootAt) { c.bootAt = 0; c.dimTo = 0; if (c.up) this.linkPulse(c); }
      if (c.up) c.flow.material.map.offset.x -= dt * c.speed * (c.dim > 0.5 ? 0.3 : 1);
      if (c.dim !== c.dimTo) { c.dim += Math.sign(c.dimTo - c.dim) * Math.min(Math.abs(c.dimTo - c.dim), dt * 3); }
      c.base.material.opacity = 1 - c.dim * 0.75; c.base.material.transparent = c.dim > 0.01;
      c.flow.material.opacity = this.P.flowA * (1 - c.dim);
    }
    this.dimming = false;
    let waiting = false;
    for (const o of this.devs.values()) {
      if (o.bootAt) { if (now >= o.bootAt) { o.bootAt = 0; o.dimTo = 0; o.label.classList.remove('off'); } else waiting = true; }
      if (o.dim !== o.dimTo) {
        this.dimming = true;
        o.dim += Math.sign(o.dimTo - o.dim) * Math.min(Math.abs(o.dimTo - o.dim), dt * 3);
        this.fade(o);
      }
      const f = 1 - o.dim * 0.8;
      for (const p of o.leds) {
        let on = p.state !== 'off';
        if (o.bootAt) on = false;
        else if (p.burst > now) on = on && Math.floor(now / 55) % 2 === 0;
        else if (p.state === 'up') { if (now > p.flick) { p.flick = now + 800 + Math.random() * 5000; p.off = now + 70; } on = now > (p.off || 0); }
        else if (p.state === 'err') on = Math.floor(now / 500) % 2 === 0;
        else if (p.state === 'lrn') on = Math.floor(now / 220) % 2 === 0;
        p.led.material.color.set(on ? LEDC[p.state] : LEDC.off).multiplyScalar(on ? f : 1);
      }
      if (o.drives) o.drives.forEach((l, k) => l.material.color.set(Math.sin(now / 90 + k * 7.3) > 0.6 ? LEDC.disk : LEDC.diskOff));
      if (o.waves) for (const w of o.waves) { const q = (now / 2400 + w.ph) % 1, r = 0.45 + q * 5.2; w.m.scale.set(r, r, 1); w.m.material.opacity = 0.34 * (1 - q) * (1 - o.dim * 0.85); }
      if (o.inside?.visible) { const gl = o.inside.userData.glow; const s = 0.9 + 0.35 * Math.sin(now / 260); gl.scale.set(s, s, 1); gl.material.opacity = 0.35 + 0.25 * Math.sin(now / 260); }
    }
    if (this.booting && !waiting && !this.tween) this.skipIntro();
    for (const a of this.airs || []) {
      if (a.dim !== a.dimTo) a.dim += Math.sign(a.dimTo - a.dim) * Math.min(Math.abs(a.dimTo - a.dim), dt * 3);
      a.line.material.opacity = (0.45 + 0.2 * Math.sin(now / 300)) * (1 - a.dim * 0.85);
    }
    if (this.selRing.visible) { this.selRing.material.opacity = this.booting ? 0 : 0.7 + 0.2 * Math.sin(now / 420); this.selRing.rotation.z = Math.sin(now / 2600) * 0.12; }
    // packets
    const tmp = new T.Vector3();
    for (const p of [...this.packets]) {
      const f = Math.min(1, (now - p.t0) / p.dur), e = ease(f), d = e * p.rt.total;
      this.posAt(p.rt, d, p.g.position);
            p.trail.forEach((t, k) => { this.posAt(p.rt, d - (k + 1) * 0.1, tmp); t.position.copy(tmp); t.visible = d - (k + 1) * 0.1 > 0; });
      for (const mk of p.marks) if (!mk.hit && d >= mk.d - 0.05) { mk.hit = true; mk.p.burst = now + 600; }
      if (f >= 1) { this.packets.splice(this.packets.indexOf(p), 1); this.dropPacket(p); }
    }
    for (const x of [...this.fx]) {
      const f = (now - x.t0) / x.dur;
      if (f >= 1) { x.m.removeFromParent(); x.m.material.dispose(); this.fx.splice(this.fx.indexOf(x), 1); continue; }
      if (x.along) { x.along.getPointAt(ease(f), x.m.position); x.m.material.opacity = f > 0.8 ? (1 - f) * 5 : 1; continue; }
      if (x.lock) { const q = 1 + 1.1 * Math.pow(1 - Math.min(1, f * 2.2), 3); x.m.scale.set(x.lock[0] * q, x.lock[1] * q, 1); x.m.rotation.z = (q - 1) * 0.9; x.m.material.opacity = f < 0.6 ? 1 : (1 - f) * 2.5; continue; }
      const r = x.base * (0.6 + f * 1.1); x.m.scale.set(r, r, 1); x.m.material.opacity = 0.9 * (1 - f);
    }
    if (this.tween) {
      const tw = this.tween, f = Math.min(1, (now - tw.t0) / tw.dur), e = ease(f);
      this.cam.position.lerpVectors(tw.p0, tw.p1, e); this.controls.target.lerpVectors(tw.t0v, tw.t1, e);
      if (f >= 1) this.tween = null;
    }
  }
  // out of focus: blend every material toward the floor colour (textured faces go transparent instead)
  fade(o) {
    const f = o.dim * 0.8, fc = this.fadeC ||= new T.Color(); fc.set(this.P.fade);
    for (const x of o.mats) {
      if (x.std) { x.m.color.copy(x.c).multiplyScalar(1 - f); x.m.emissive.copy(fc).multiplyScalar(f); }
      else if (x.tex) { x.m.transparent = x.tr || f > 0.01; x.m.opacity = x.op * (1 - f); }
      else x.m.color.copy(x.c).lerp(fc, f);
    }
  }
  dispose() {
    this.alive = false; clearTimeout(this.reT); this.offTheme?.(); cancelAnimationFrame(this.raf); clearInterval(this.demoTimer);
    this.cancel();
    this.ro?.disconnect(); this.io?.disconnect(); document.removeEventListener('visibilitychange', this.onVis);
    this.controls.dispose();
    this.freeObj(this.scene);
    for (const r of this._res || []) r.dispose?.();
    this.env?.dispose();
    this.lights.key.shadow.map?.dispose();
    this.renderer.dispose(); this.renderer.forceContextLoss?.();
    this.host.innerHTML = ''; this.host.classList.remove('t3', 't3-booting');
  }
}
