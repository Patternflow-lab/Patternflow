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
const W = 64, H = 128, STEP = 16667, ONE = 64, SIDE = 16384;
const AT = [40, 72], SMALL = 200, DUSK = 1400, WHOLE = 2600, LONG = 1800, RISE = 240, THIN = 40;
const REACH = [30, 90, 180, 330, 640], ROUND = [0, 800, 1600, 2700, 4900, 5600, 6400, 7400, 8600], APART = [7600, 4900, 3700, 2850, 2200], THICK = [5600, 15000, 30000, 54000, 100000];
const START = [10400, 20800, 9600, 52000], PACE = [71, 85, 40, 52], ROAM = [1300, 2700], SWING = 26, SKEW = 72, WALK = 64, GONE = 1048576;
const LOW = [-256, 0, -256, -256], HIGH = [256, 1024, 256, 256], FAST = [12, 24, 12, 12];
const FADE = [0, 18, 35, 51, 66, 79, 92, 104, 114];
const INK = [
  0, 0, 0, 84, 16, 4, 214, 74, 6, 255, 160, 44, 255, 242, 200,
  6, 0, 20, 50, 14, 90, 130, 50, 160, 224, 124, 184, 255, 210, 214,
  34, 34, 100, 88, 104, 210, 150, 176, 250, 210, 224, 255, 255, 253, 246];
const { abs, min, max } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const pick = (t, at, bits) => { const i = min(t.length - 2, at >> bits); return t[i] + (((t[i + 1] - t[i]) * (at - (i << bits))) >> bits); };
const root = (v) => { let r = 0, b = 1 << 30; while (b > v) b >>= 2; while (b) { if (v >= r + b) v -= r + b, r = (r >> 1) + b; else r >>= 1; b >>= 2; } return r; };
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[(i + 1) & 255] - z) * (a & 255)) >> 8); };
export function setup(params) {
  const s = params.st = { sine: new Int32Array(256), ink: new Uint8Array(32 * 64 * 3), lit: new Uint8Array(W * H), hot: new Uint8Array(W * H), left: new Uint8Array(2560), right: new Uint8Array(2560), k: new Int32Array(4), want: new Int32Array(4), t: new Int32Array(4), us: 0, ran: 0, first: 1, out: GONE };
  let x = 268435456, y = 0;
  for (let i = 0; i < 256; i++) { s.sine[i] = (y + 8192) >> 14; const u = Math.floor((x * 16772163 - y * 411733) / 16777216); y = Math.floor((y * 16772163 + x * 411733) / 16777216), x = u; }
  for (let f = 0; f < 32; f++) for (let v = 0; v < 64; v++) for (let z = 0; z < 3; z++) {
    const g = f * 2 * 4, m = min(1, g >> 7), p = g - (m << 7), q = v * 4, j = min(3, q >> 6), e = q - (j << 6);
    const at = (r) => (INK[(r * 5 + j) * 3 + z] * (64 - e) + INK[(r * 5 + j + 1) * 3 + z] * e) >> 6;
    s.ink[(f * 64 + v) * 3 + z] = (at(m) * (128 - p) + at(m + 1) * p) >> 7;
  }
  for (let i = 0; i < 4; i++) s.t[i] = START[i];
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]); if (s.first) s.k[i] = s.want[i]; }
  if (input && input.btnPressed && input.btnPressed[0]) s.out = 0;
  s.us += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.us >= STEP) {
    s.us -= STEP, s.ran = min(8, s.ran + 1);
    for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i]; s.k[i] += clip(((d / 6) | 0) || Math.sign(d), -FAST[i], FAST[i]); }
    for (let i = 0; i < 4; i++) s.t[i] = (s.t[i] + PACE[i]) & 65535;
    if (s.out < GONE) s.out += WALK;
  }
}
export function draw(display, params) {
  const s = params.st, { left, right, lit, hot, ink, k, t } = s, reach = pick(REACH, k[1], 8);
  const far = pick(ROUND, k[0] + 256, 6), turn = t[2] + k[0] * SWING, apart = k[0] > 0 ? pick(APART, k[0], 6) : 0;
  const ox = AT[0] * ONE + 2048 + ((ROAM[0] * wave(s, t[0])) >> 14), oy = AT[1] * ONE + 4096 + ((ROAM[1] * wave(s, t[1])) >> 14);
  const hx = ox - ((far * wave(s, turn + 16384)) >> 14), hy = oy - ((far * wave(s, turn)) >> 14), lx = wave(s, t[3] + 16384), ly = wave(s, t[3]);
  const skew = (max(0, k[2]) * SKEW) >> 8, wire = max(0, -k[3]), thick = wire ? pick(THICK, 256 - wire, 6) : 0, heal = max(0, -k[2]), least = SMALL + ((heal * 3) >> 1), hatch = max(0, k[3] - 16), slow = s.first ? 256 : FADE[s.ran];
  s.ran = 0, s.first = 0;
  const dist = (x, y) => { let r = root((x - hx) * (x - hx) + (y - hy) * (y - hy)) - far; if (apart) { r = r % apart; if (r < 0) r += apart; if (r * 2 > apart) r = apart - r; } r = abs(r), r = min(r, abs(r - s.out)); return r + (((max(0, WHOLE - r) - r) * heal) >> 8); };
  const side = (ax, ay, ex, ey, way) => { const wide = max(1, max(abs(ex), abs(ey))), qx = ((-ey * way * 4096) / wide) | 0, qy = ((ex * way * 4096) / wide) | 0; return [(((AT[0] * ONE + 32 - ax) * qx) >> 6) + (((AT[1] * ONE + 32 - ay) * qy) >> 6), qx, qy]; }; // how far the panel's first LED is from a side, 4096 to an LED, and how much farther the next one across and down is
  const rec = (ax, ay, bx, by, cx, cy, deep, row, rows, at, end) => { // a triangle, its newest corner in the middle, and the rows of the panel it has
    while (rows && left[at] >= right[at]) at++, row++, rows--;
    while (rows && left[at + rows - 1] >= right[at + rows - 1]) rows--;
    if (!rows) return;
    const ex = cx - ax, ey = cy - ay, size = root(ex * ex + ey * ey), g = dist(((ax + bx + cx) / 3) | 0, ((ay + by + cy) / 3) | 0), way = deep & 1 ? 1 : -1;
    if (size >= least && (size * reach) >> 8 > g) {
      const r = 128 + (deep & 1 ? skew : -skew), mx = ax + ((ex * r) >> 8), my = ay + ((ey * r) >> 8), dx = mx - bx, dy = my - by;
      const top = end, first = !dy || (dx * (ay - by) - dy * (ax - bx) > 0) === dy > 0, up = ay < by;
      for (let i = 0; i < rows; i++) {
        const l = left[at + i], e = right[at + i], yc = (AT[1] + row + i) * ONE + 32;
        const b = dy ? clip(((bx + (((yc - by) * dx / dy) | 0) + 31) >> 6) - AT[0], l, e) : yc < by === up ? e : l;
        left[top + i] = first ? l : b, right[top + i] = first ? b : e;
      }
      rec(ax, ay, mx, my, bx, by, deep + 1, row, rows, top, top + rows);
      for (let i = 0; i < rows; i++) if (first) left[top + i] = right[top + i], right[top + i] = right[at + i]; else right[top + i] = left[top + i], left[top + i] = left[at + i];
      rec(bx, by, mx, my, cx, cy, deep + 1, row, rows, top, top + rows);
      return;
    }
    const [c0, qx, qy] = side(ax, ay, ex, ey, way), tall = (abs(ex * (by - ay) - ey * (bx - ax)) / max(abs(ex), abs(ey))) | 0;
    const calm = min(256, 96 + (size >> 1)), face = 128 + (((((-ey * lx + ex * ly) >> 14) * way * calm >> 1) / size) | 0), base = 24 + ((face * face * 250) >> 16); // how squarely the lamp falls on it, a little less so where it is small
    const rise = ((base * RISE * 16) / max(THIN, tall)) | 0, nx = (qx * rise) >> 6, ny = (qy * rise) >> 6, n0 = base * LONG + (((c0 >> 4) * rise) >> 2); // light along the long side, and how much more there is an LED nearer to the newest corner
    const haze = ((g << 8) / (g + DUSK)) | 0, cut = tall > 200 ? hatch : 0, d1 = wire ? side(bx, by, ax - bx, ay - by, way) : 0, d2 = wire ? side(cx, cy, bx - cx, by - cy, way) : 0;
    for (let i = 0; i < rows; i++) {
      const y = row + i, e = right[at + i]; let x = left[at + i], o = y * W + x;
      let v = n0 + nx * x + ny * y, p = c0 + qx * x + qy * y;
      for (; x < e; x++, o++, v += nx, p += qx) {
        let u = min(255, v >> 12);
        if (cut) u = (p >> 13) & 1 ? u - ((u * cut) >> 8) : u + (((min(255, 70 + u) - u) * cut) >> 8);
        if (wire) { const z = min(p, min(d1[0] + d1[1] * x + d1[2] * y, d2[0] + d2[1] * x + d2[2] * y)), w = clip((thick - z) >> 4, 0, 256); u = (w * (u + (((110 - (u >> 1)) * wire) >> 8))) >> 8; }
        const a = u - lit[o], b = haze - hot[o];
        lit[o] += ((a * slow) >> 8) || Math.sign(a), hot[o] += ((b * slow) >> 8) || Math.sign(b);
        const c = ((hot[o] >> 3) * 64 + (lit[o] >> 2)) * 3;
        display.setPixel(x, y, ink[c], ink[c + 1], ink[c + 2]);
      }
    }
  };
  for (let n = 0; n < 2; n++) {
    for (let i = 0; i < H; i++) { const b = clip(256 - (AT[1] + i) - AT[0], 0, W); left[i] = n ? b : 0, right[i] = n ? W : b; }
    if (n) rec(SIDE, 0, SIDE, SIDE, 0, SIDE, 0, 0, H, 0, H); else rec(0, SIDE, 0, 0, SIDE, 0, 0, 0, H, 0, H);
  }
}
