// ===== Patternflow pattern =====
// Title:   Newest Vertex
// Family:  newestvertex
// Idea:    Two triangles bigger than the panel. Wherever a crack nobody can see comes near, a triangle is cut in two from its newest corner, and its halves are cut in two again, so they get smaller and smaller toward the crack until they are a couple of LEDs each. When it has gone by they close up into large ones. Nothing travels. The light lies on each face as it happens to be turned to the lamp, and the smaller the pieces the hotter they are
// Author:  patternflow-lab
// Date:    2026-12-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 775, sheet 777. Cutting a triangle in two from its newest corner is E. G. Sewell's of 1972 and W. F. Mitchell's, for working out a sum finely only where it is needed (from memory)
// Round:   777
// ===============================
// @matrix 64x128
// @knobs Crack=-1..1, Reach=0..4, Cut=-1..1, Face=-1..1
// Buttons: K1 tap sends a crack out to either side of the one that is there, and the whole panel is cut up and closes again behind them
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, STEP = 16667, ONE = 64, SIDE = 256;
const AT = [40, 72], SMALL = 200, BAND = 80, DUSK = 1400, THICK = 6400, LONG = 2600, RISE = 140;
const REACH = [30, 90, 180, 330, 640], ROUND = [0, 1500, 4480, 6400, 8960], APART = [10000, 6000, 4300, 3100, 2300];
const INK = [
  0, 0, 0, 56, 6, 4, 170, 30, 4, 255, 120, 20, 255, 236, 180,
  6, 0, 20, 50, 14, 90, 130, 50, 160, 224, 124, 184, 255, 210, 214,
  34, 34, 100, 88, 104, 210, 150, 176, 250, 210, 224, 255, 255, 253, 246];
const { abs, min, max, imul } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const pick = (t, at, bits) => { const i = min(t.length - 2, at >> bits); return t[i] + (((t[i + 1] - t[i]) * (at - (i << bits))) >> bits); };
const ease = (v) => (v * v * (768 - 2 * v)) >> 16;
const root = (v) => { let r = 0, b = 1 << 30; while (b > v) b >>= 2; while (b) { if (v >= r + b) v -= r + b, r = (r >> 1) + b; else r >>= 1; b >>= 2; } return r; };
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[(i + 1) & 255] - z) * (a & 255)) >> 8); };
export function setup(params) {
  const s = params.st = { sine: new Int32Array(256), ink: new Uint8Array(32 * 64 * 3), left: new Uint8Array(2560), right: new Uint8Array(2560), k: new Int32Array(4), want: new Int32Array(4), t: new Int32Array(5), us: 0, first: 1, out: 1 << 20 };
  let x = 268435456, y = 0;
  for (let i = 0; i < 256; i++) { s.sine[i] = (y + 8192) >> 14; const u = Math.floor((x * 16772163 - y * 411733) / 16777216); y = Math.floor((y * 16772163 + x * 411733) / 16777216), x = u; }
  for (let f = 0; f < 32; f++) for (let v = 0; v < 64; v++) for (let z = 0; z < 3; z++) {
    const g = f * 2 * 4, m = min(1, g >> 7), p = g - (m << 7), q = v * 4, j = min(3, q >> 6), e = q - (j << 6);
    const at = (r) => (INK[(r * 5 + j) * 3 + z] * (64 - e) + INK[(r * 5 + j + 1) * 3 + z] * e) >> 6;
    s.ink[(f * 64 + v) * 3 + z] = (at(m) * (128 - p) + at(m + 1) * p) >> 7;
  }
  for (let i = 0; i < 5; i++) s.t[i] = [10400, 20800, 9600, 52000, 0][i];
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 0 : -256, i === 1 ? 1024 : 256); if (s.first) s.k[i] = s.want[i]; }
  s.first = 0;
  if (input && input.btnPressed && input.btnPressed[0]) s.out = 0;
  s.us += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.us >= STEP) {
    s.us -= STEP;
    for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i]; s.k[i] += clip(((d / 6) | 0) || Math.sign(d), i === 1 ? -24 : -12, i === 1 ? 24 : 12); }
    s.t[0] = (s.t[0] + 71) & 65535, s.t[1] = (s.t[1] + 85) & 65535, s.t[2] = (s.t[2] + 40) & 65535, s.t[3] = (s.t[3] + 52) & 65535;
    if (s.out < 1 << 20) s.out += 64;
  }
}
export function draw(display, params) {
  const s = params.st, { left, right, ink, k, t } = s, reach = pick(REACH, k[1], 8);
  const far = k[0] < 0 ? ((256 + k[0]) * 4480) >> 8 : 4480 + k[0] * 16, apart = k[0] > 0 ? pick(APART, k[0], 6) : 0;
  const ox = AT[0] * ONE + 2048 + ((1300 * wave(s, t[0])) >> 14), oy = AT[1] * ONE + 4096 + ((2700 * wave(s, t[1])) >> 14);
  const hx = ox - ((far * wave(s, t[2] + 16384)) >> 14), hy = oy - ((far * wave(s, t[2])) >> 14), lx = wave(s, t[3] + 16384), ly = wave(s, t[3]);
  const skew = (abs(k[2]) * 60) >> 8, wire = max(0, -k[3]), hatch = max(0, k[3] - 16);
  const dist = (x, y) => { let r = root((x - hx) * (x - hx) + (y - hy) * (y - hy)) - far; if (apart) { r = r % apart; if (r < 0) r += apart; if (r * 2 > apart) r = apart - r; } r = abs(r); return min(r, abs(r - s.out)); };
  const side = (ax, ay, cx, cy) => { const ex = cx - ax, ey = cy - ay, wide = max(1, max(abs(ex), abs(ey))), qx = ((-ey * 4096) / wide) | 0, qy = ((ex * 4096) / wide) | 0; return [((((AT[0] * ONE + 32 - ax) * qx) >> 6) + (((AT[1] * ONE + 32 - ay) * qy) >> 6)) | 0, qx, qy]; };
  // a node: its corners, how deep, where its rows are, the light handed down (v, across, down, haze), how sure its three sides are, and who owns the lines cut into it
  const rec = (ax, ay, bx, by, cx, cy, deep, row, rows, at, end, v0, vx, vy, haze, lit, sa, sb, sc, pp, px, py, pa) => {
    const ex = cx - ax, ey = cy - ay, size = root(ex * ex + ey * ey), g = dist(((ax + bx + cx) / 3) | 0, ((ay + by + cy) / 3) | 0), sign = deep & 1 ? 1 : -1;
    const wide = max(abs(ex), abs(ey)), area = abs(ex * (by - ay) - ey * (bx - ax)), tall = max(1, (area / wide) | 0);
    // how far a place is from the long side, 4096 to an LED
    const qx = ((-ey * sign * 4096) / wide) | 0, qy = ((ex * sign * 4096) / wide) | 0;
    const cxr = ((((AT[0] * ONE + 32 - ax) * qx) >> 6) + (((AT[1] * ONE + 32 - ay) * qy) >> 6)) | 0; // at the panel's first LED
    const calm = min(256, 96 + (size >> 1)), face = 128 + (((((-ey * lx + ex * ly) >> 14) * sign * calm >> 1) / size) | 0), base = 36 + ((face * face * 220) >> 16); // how squarely the lamp falls on it, a little less so where it is small
    const rise = ((base * RISE * 16) / tall) | 0, nx = (qx * rise) >> 6, ny = (qy * rise) >> 6, n0 = base * LONG + (((cxr >> 4) * rise) >> 2); // light along the long side, and how much more there is an LED nearer to the newest corner
    v0 += ((n0 - v0) >> 8) * lit, vx += ((nx - vx) * lit) >> 8, vy += ((ny - vy) * lit) >> 8;
    haze += (((((g << 8) / (g + DUSK)) | 0) - haze) * lit) >> 8;
    if (lit >= 128) pp = cxr, px = qx, py = qy, pa = lit * 2 - 256; else pa = min(pa, 256 - lit * 2);
    const band = (size * BAND) >> 8, split = size < SMALL ? 0 : ease(clip((((((size * reach) >> 8) - g + (band >> 1)) << 8) / band) | 0, 0, 256));
    if (split) {
      const r = 128 + (k[2] > 0 && deep & 1 ? skew : -skew), mx = ax + ((ex * r) >> 8), my = ay + ((ey * r) >> 8), dx = mx - bx, dy = my - by;
      const top = end, after = end + rows, aLeft = !dy || (dx * (ay - by) - dy * (ax - bx) > 0) === dy > 0, up = ay < by;
      let one = 0, two = 0;
      for (let i = 0; i < rows; i++) {
        const l = left[at + i], e = right[at + i], yc = (AT[1] + row + i) * ONE + 32;
        const b = dy ? clip(((bx + (((yc - by) * dx / dy) | 0) + 31) >> 6) - AT[0], l, e) : yc < by === up ? e : l;
        left[top + i] = aLeft ? l : b, right[top + i] = aLeft ? b : e;
        if (aLeft) one += b - l, two += e - b; else one += e - b, two += b - l;
      }
      if (one) go(ax, ay, mx, my, bx, by, deep + 1, row, rows, top, after, v0, vx, vy, haze, split, sb, sa, split, pp, px, py, pa);
      if (two) {
        for (let i = 0; i < rows; i++) if (aLeft) left[top + i] = right[top + i], right[top + i] = right[at + i]; else right[top + i] = left[top + i], left[top + i] = left[at + i];
        go(bx, by, mx, my, cx, cy, deep + 1, row, rows, top, after, v0, vx, vy, haze, split, sc, split, sa, pp, px, py, pa);
      }
      return;
    }
    const line = min(31, haze >> 3) * 64, cut = pa > 0 ? (hatch * pa) >> 8 : 0;
    if (wire) { // the sides alone, or on their way to it
      const e2 = side(bx, by, ax, ay, sb), e3 = side(cx, cy, bx, by, sc), g1 = qx, d1 = qy, inv = sign;
      for (let i = 0; i < rows; i++) {
        const y = row + i, e = right[at + i]; let x = left[at + i];
        let v = v0 + vx * x + vy * y, p = cxr + qx * x + qy * y, q = (e2[0] + e2[1] * x + e2[2] * y) * sign, z = (e3[0] + e3[1] * x + e3[2] * y) * sign;
        for (; x < e; x++, v += vx, p += qx, q += e2[1] * sign, z += e3[1] * sign) {
          const u = v >> 12, w = clip(max(max(THICK - p >> 4, 0) * sa >> 8, max(max(THICK - q >> 4, 0) * sb >> 8, max(THICK - z >> 4, 0) * sc >> 8)), 0, 256);
          const c = (line + clip((u + (((((w * (110 + (u >> 1))) >> 8) - u) * wire) >> 8)) >> 2, 0, 63)) * 3;
          display.setPixel(x, y, ink[c], ink[c + 1], ink[c + 2]);
        }
      }
      return;
    }
    for (let i = 0; i < rows; i++) {
      const y = row + i, e = right[at + i]; let x = left[at + i];
      let v = v0 + vx * x + vy * y, p = pp + px * x + py * y;
      for (; x < e; x++, v += vx, p += px) {
        let u = v >> 12;
        if (cut) u = (p >> 13) & 1 ? u - ((u * cut) >> 8) : u + (((min(255, 70 + u) - u) * cut) >> 8);
        const c = (line + clip(u >> 2, 0, 63)) * 3;
        display.setPixel(x, y, ink[c], ink[c + 1], ink[c + 2]);
      }
    }
  };
  const go = (ax, ay, bx, by, cx, cy, deep, row, rows, at, end, ...rest) => { // drop the rows there is nothing in
    while (rows && left[at] >= right[at]) at++, row++, rows--;
    while (rows && left[at + rows - 1] >= right[at + rows - 1]) rows--;
    if (rows) rec(ax, ay, bx, by, cx, cy, deep, row, rows, at, end, ...rest);
  };
  const A = SIDE * ONE;
  for (let n = 0; n < 2; n++) {
    for (let i = 0; i < H; i++) { const b = clip(SIDE - (AT[1] + i) - AT[0], 0, W); left[i] = n ? b : 0, right[i] = n ? W : b; }
    if (n) go(A, 0, A, A, 0, A, 0, 0, H, 0, H, 0, 0, 0, 0, 256, 0, 0, 0, 0, 0, 0, 0); else go(0, A, 0, 0, A, 0, 0, 0, H, 0, H, 0, 0, 0, 0, 256, 0, 0, 0, 0, 0, 0, 0);
  }
}
