// IPv4 helpers. Addresses are unsigned 32-bit numbers.
export const isIp = s => typeof s === 'string' && /^\d{1,3}(\.\d{1,3}){3}$/.test(s) && s.split('.').every(o => +o <= 255);
export const ip2n = s => s.split('.').reduce((a, o) => a * 256 + Number(o), 0) >>> 0;
export const n2ip = n => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
export const lenToMask = l => (l <= 0 ? 0 : (0xFFFFFFFF << (32 - l)) >>> 0);
export function maskLen(m) {
  // returns prefix length, or -1 if the mask is not contiguous
  let len = 0, seenZero = false;
  for (let b = 31; b >= 0; b--) {
    const bit = (m >>> b) & 1;
    if (bit) { if (seenZero) return -1; len++; } else seenZero = true;
  }
  return len;
}
export const netOf = (ip, mask) => (ip & mask) >>> 0;
export const bcastOf = (ip, mask) => (ip | (~mask >>> 0)) >>> 0;
export const sameNet = (a, b, mask) => netOf(a, mask) === netOf(b, mask);
export const wildMatch = (ip, addr, wild) => ((ip & ~wild) >>> 0) === ((addr & ~wild) >>> 0);
export const classfulLen = n => { const o = n >>> 24; return o < 128 ? 8 : o < 192 ? 16 : o < 224 ? 24 : 32; };
export const prefixStr = (net, len) => `${n2ip(net)}/${len}`;
export const isMulticast = n => (n >>> 28) === 14;
