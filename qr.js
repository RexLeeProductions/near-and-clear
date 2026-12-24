// Draws a QR code for a link of up to 180 letters (byte mode, medium error correction, sizes 1 to 9).

const ECC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22], BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5];
const ALIGN = [[], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46]];
const MASKS = [(x, y) => (x + y) % 2, (x, y) => y % 2, x => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2,
  (x, y) => ((x * y) % 2) + ((x * y) % 3), (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2];

function capacity(v) { // whole bytes that fit, before error correction is taken off
  let n = (16 * v + 128) * v + 64;
  if (v >= 2) { const a = Math.floor(v / 7) + 2; n -= (25 * a - 10) * a - 55; if (v >= 7) n -= 36; }
  return n >> 3;
}
function times(a, b) { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((b >>> i) & 1) * a; } return z; }
function divisor(n) {
  const d = Array(n - 1).fill(0).concat(1); let root = 1;
  for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) { d[j] = times(d[j], root); if (j + 1 < n) d[j] ^= d[j + 1]; } root = times(root, 2); }
  return d;
}
function remainder(data, div) {
  const r = div.map(() => 0);
  for (const b of data) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= times(c, f); }); }
  return r;
}

/** Rows of true (dark) and false. `mask` can be forced, for testing. */
export function qrMatrix(text, mask = -1) {
  const bytes = [...new TextEncoder().encode(text)];
  let v = 1; const room = n => capacity(n) - ECC[n] * BLOCKS[n];
  while (v <= 9 && room(v) < bytes.length + 2) v++;
  if (v > 9) throw new Error('Too long for a QR code');
  // the message: byte mode (4 bits), length (8 bits), the bytes, an ending, then padding
  let bits = '0100' + bytes.length.toString(2).padStart(8, '0') + bytes.map(b => b.toString(2).padStart(8, '0')).join('') + '0000';
  const data = bits.match(/.{8}/g).map(b => parseInt(b, 2));
  for (let p = 0xec; data.length < room(v); p ^= 0xec ^ 0x11) data.push(p);
  // split into blocks, add error correction, weave together
  const total = capacity(v), nb = BLOCKS[v], short = nb - (total % nb), len = Math.floor(total / nb) - ECC[v], div = divisor(ECC[v]), blocks = [];
  for (let i = 0, k = 0; i < nb; i++) { const d = data.slice(k, k += len + (i < short ? 0 : 1)); blocks.push({ d, e: remainder(d, div) }); }
  const all = [];
  for (let i = 0; i <= len; i++) for (const b of blocks) if (i < b.d.length) all.push(b.d[i]);
  for (let i = 0; i < ECC[v]; i++) for (const b of blocks) all.push(b.e[i]);

  const size = v * 4 + 17, m = Array.from({ length: size }, () => Array(size).fill(false)), fixed = m.map(r => r.slice());
  const set = (x, y, on) => { m[y][x] = !!on; fixed[y][x] = true; };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
    const x = cx + dx, y = cy + dy, far = Math.max(Math.abs(dx), Math.abs(dy)); if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, far !== 2 && far !== 4);
  }
  const al = ALIGN[v], z = al.length - 1;
  al.forEach((cx, i) => al.forEach((cy, j) => { if ((i === 0 && j === 0) || (i === 0 && j === z) || (i === z && j === 0)) return; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }));
  const format = k => {
    let r = k; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const b = ((k << 10) | r) ^ 0x5412, on = i => (b >>> i) & 1;
    for (let i = 0; i <= 5; i++) set(8, i, on(i));
    set(8, 7, on(6)); set(8, 8, on(7)); set(7, 8, on(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, on(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, on(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, on(i));
    set(8, size - 8, true);
  };
  format(0);
  if (v >= 7) { let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25); const b = (v << 12) | r; for (let i = 0; i < 18; i++) { const a = size - 11 + (i % 3), c = Math.floor(i / 3); set(a, c, (b >>> i) & 1); set(c, a, (b >>> i) & 1); } }
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let k = 0; k < size; k++) for (let j = 0; j < 2; j++) {
      const x = right - j, y = ((right + 1) & 2) === 0 ? size - 1 - k : k;
      if (!fixed[y][x] && i < all.length * 8) { m[y][x] = !!((all[i >>> 3] >>> (7 - (i & 7))) & 1); i++; }
    }
  }
  const flip = k => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fixed[y][x] && MASKS[k](x, y) === 0) m[y][x] = !m[y][x]; };
  if (mask < 0) { // the mask with the fewest long runs and solid squares is the easiest to scan
    let best = Infinity;
    for (let k = 0; k < 8; k++) {
      flip(k); format(k); let bad = 0, dark = 0;
      for (let y = 0; y < size; y++) for (let x = 0, h = 0, w = 0; x < size; x++) {
        if (m[y][x]) dark++;
        h = x && m[y][x] === m[y][x - 1] ? h + 1 : 1; w = x && m[x][y] === m[x - 1][y] ? w + 1 : 1;
        for (const run of [h, w]) if (run === 5) bad += 3; else if (run > 5) bad++;
        if (x && y && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x] && m[y][x] === m[y - 1][x - 1]) bad += 3;
      }
      bad += Math.floor(Math.abs(dark / size / size - 0.5) * 20) * 10;
      if (bad < best) { best = bad; mask = k; }
      flip(k);
    }
  }
  flip(mask); format(mask);
  return m;
}

/** The QR code as a picture, with the white edge scanners need. */
export function qrSvg(text) {
  const m = qrMatrix(text), n = m.length + 8;
  const d = m.map((r, y) => r.map((on, x) => (on ? `M${x + 4} ${y + 4}h1v1h-1z` : '')).join('')).join('');
  return `<svg viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"><path d="M0 0h${n}v${n}H0z" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
