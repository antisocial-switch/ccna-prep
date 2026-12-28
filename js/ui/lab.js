// Shared pieces of the "lab" look: bitmap lettering, pixel-block texture, page heads and line icons.
import { esc } from '../util.js';

// 5x7 bitmap font drawn as square blocks. Each row is a 5-bit number, top to bottom.
const F = {
  A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [15, 16, 16, 16, 16, 16, 15], D: [30, 17, 17, 17, 17, 17, 30],
  E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16], G: [15, 16, 16, 19, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17],
  I: [31, 4, 4, 4, 4, 4, 31], J: [7, 2, 2, 2, 2, 18, 12], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17], N: [17, 25, 25, 21, 19, 19, 17], O: [14, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16],
  Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17], S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 27, 17], X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31], 0: [14, 17, 19, 21, 25, 17, 14], 1: [4, 12, 4, 4, 4, 4, 14],
  2: [30, 1, 1, 14, 16, 16, 31], 3: [30, 1, 1, 14, 1, 1, 30], 4: [17, 17, 17, 31, 1, 1, 1], 5: [31, 16, 16, 30, 1, 1, 30],
  6: [14, 16, 16, 30, 17, 17, 14], 7: [31, 1, 2, 4, 4, 4, 4], 8: [14, 17, 17, 14, 17, 17, 14], 9: [14, 17, 17, 15, 1, 1, 14],
  '/': [1, 1, 2, 4, 8, 16, 16], '-': [0, 0, 0, 31, 0, 0, 0], '.': [0, 0, 0, 0, 0, 0, 4], '%': [25, 26, 2, 4, 8, 11, 19], '?': [30, 1, 1, 14, 4, 0, 4], ' ': [0, 0, 0, 0, 0, 0, 0],
};
// giant decorative lettering (hidden from screen readers)
export function pixelText(str) {
  let r = '', x = 0;
  for (const ch of String(str).toUpperCase()) {
    (F[ch] || F[' ']).forEach((row, y) => { for (let c = 0; c < 5; c++) if (row & (16 >> c)) r += `<rect x="${x + c}" y="${y}" width="1" height="1"/>`; });
    x += 6;
  }
  return `<svg class="pxt" viewBox="0 0 ${Math.max(1, x - 1)} 7" aria-hidden="true">${r}</svg>`;
}
// stair-step cluster of blocks used as background texture; the same seed always gives the same pattern
export function pixelBlocks(seed = 1, cols = 12, rows = 8, style = '') {
  let s = seed * 9301 + 49297; const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  let r = '', x = 0, y = Math.floor(rows * rnd());
  while (x < cols) {
    const run = 1 + Math.floor(rnd() * 3), drop = Math.floor(rnd() * 5) - 2;
    r += `<rect x="${x}" y="${y}" width="${run}.02" height="1.02" opacity="${(0.5 + rnd() / 2).toFixed(2)}"/>`;
    const ny = Math.min(rows - 1, Math.max(0, y + drop));
    if (ny !== y) r += `<rect x="${x + run - 1}" y="${Math.min(y, ny)}" width="1.02" height="${Math.abs(ny - y) + 1}.02" opacity="${(0.4 + rnd() / 2).toFixed(2)}"/>`;
    y = ny; x += run;
  }
  return `<svg class="pxb" viewBox="0 0 ${cols} ${rows}" style="${style}" aria-hidden="true">${r}</svg>`;
}
// page head: big title, one line of text, a rendered object from icons/art/ and a ghost word behind it
// sub and extra are HTML (escape user data yourself); art is a file name such as 'labs.webp'
export function pageHead({ title, sub = '', art = '', ghost = '', extra = '' }) {
  return `<header class="ph">${ghost ? `<div class="ph-ghost">${pixelText(ghost)}</div>` : ''}<div class="ph-t"><h1>${esc(title)}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}${extra}</div>${art ? `<div class="ph-art"><img src="icons/art/${art}" alt="" onerror="this.remove()"></div>` : ''}</header>`;
}
const I = {
  home: '<path d="M3 10.5 12 3l9 7.500"/><path d="M5 9.500V21h5v-6h4v6h5V9.500"/>',
  labs: '<rect x="2.500" y="4" width="19" height="14" rx="2"/><path d="m6.500 9 3 2.500-3 2.500M11.500 14h5M8 21h8"/>',
  quiz: '<circle cx="12" cy="12" r="9.500"/><path d="M9.300 9.200a2.800 2.800 0 1 1 3.900 2.600c-.8.4-1.200.9-1.200 1.800v.6M12 17.400v.01"/>',
  exam: '<circle cx="12" cy="13.500" r="8"/><path d="M12 9v4.500l3 2M9.500 2.500h5"/>',
  learn: '<path d="M2.500 5.500c3-1.500 6.300-1.500 9.500.5 3.200-2 6.500-2 9.500-.5V19c-3-1.500-6.300-1.500-9.500.5-3.200-2-6.500-2-9.500-.5z"/><path d="M12 6v13.500"/>',
  visual: '<path d="M12 2.500 21 7.500v9l-9 5-9-5v-9z"/><path d="m3 7.500 9 5 9-5M12 12.500v9"/>',
  flash: '<rect x="6.500" y="3" width="14" height="17" rx="2"/><path d="M3.500 6.500V20A1.500 1.500 0 0 0 5 21.500h11"/>',
  subnet: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M12 3v18M12 12h9M16.500 12v9"/>',
  play: '<path d="M7 4.500v15l12-7.500z"/>', arrow: '<path d="M4 12h16M14 6l6 6-6 6"/>', down: '<path d="M12 4v16M6 14l6 6 6-6"/>', check: '<path d="m4.500 12.500 5 5 10-11"/>', search: '<circle cx="10.500" cy="10.500" r="7"/><path d="m16 16 5 5"/>',
};
// line icon; add width/height through CSS (.ico)
export const icon = k => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${I[k] || ''}</svg>`;
