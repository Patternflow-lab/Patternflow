// ===== Patternflow pattern =====
// Title:   Focal Plane
// Family:  lenslet
// Idea:    One light, and in front of it a sheet of lenses set edge to edge. A lens that touches the light shows it as it is. Lifted off, it shows less and less of it larger and larger, until at its own focal length one point of the light fills all of it with one even colour. Past that the light comes back upside down and small, and the farther the lens goes the more of it fits in. The sheet is not flat. A slow swell goes through it, so at any moment some lenses lie near the light, some stand in focus and some are far off, and their pictures slide against the way the light moves
// Author:  patternflow-lab
// Date:    2026-12-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 768, sheet 770; the magnification of a thin lens held in front of a picture, one less its distance over its focal length, and Gabriel Lippmann's plate of small lenses (1908)
// Round:   770
// ===============================
// @matrix 64x128
// @knobs Lift=-1..1, Rim=0..4, Curl=-1..3, Tile=-1..1
// Buttons: K1 tap pushes the sheet down on to the light from the middle outwards, and it comes up again
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, STEP = 16667; // sixty steps a second. An LED is 256
const FAR = [0.05, 0.5, 1, 1.8, 2.6].map((v) => Math.round(v * 9830)); // K1's five stops, 4096 for one focal length
const RIM = [-4096, -900, 2458, 6000, 10240]; // K2's
const ROUND = [0, 335, 850, 1500, 2181]; // K3's
const WIDE = [101, 67, 44, 24, 13].map((v) => v * 256), TALL = [18, 34, 60, 104, 180].map((v) => v * 256); // K4's
const SWELL = 3072, AROUND = 11474, ALONG = 17732, BRICK = 26214;
const NEAR = [0, 0, 0, 8, 12, 24, 40, 56, 90, 120, 150, 190, 245, 250, 255], OFF = [0, 0, 0, 10, 16, 0, 60, 70, 0, 170, 170, 0, 240, 235, 90, 255, 255, 225];
const LOW = [-256, 0, -256, -256], HIGH = [256, 1024, 768, 256];
const { imul } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[i + 1] - z) * (a & 255)) >> 8); }; // 16384 for one
const pick = (table, at, by) => { const i = clip(Math.floor(at / by), 0, 3); return table[i] + (((table[i + 1] - table[i]) * (at - i * by)) >> (by === 256 ? 8 : 7)); };
export function setup(params) {
  const s = params.st = { sine: new Int32Array(257), sum: new Int32Array(1026), ink: [new Uint8Array(1536), new Uint8Array(1536)], k: new Int32Array(4), want: new Int32Array(4), first: 1, us: 0, swell: 0, way: 0, lean: 0, ph: 0, su: 0, sv: 0, ask: 0, age: 0 };
  let x = 268435456, y = 0;
  for (let i = 0; i < 257; i++) { // a turn in 256 steps, by turning the last step on
    s.sine[i] = (y + 8192) >> 14;
    const u = Math.floor((x * 16772163 - y * 411733) / 16777216);
    y = Math.floor((y * 16772163 + x * 411733) / 16777216), x = u;
  }
  for (let i = 0; i < 1025; i++) { // the light across, a sharp rise and a long fall
    const z = 1024 - i, v = i < 62 ? (i * 1023 / 62) | 0 : ((z * z * 1023) / 925444) | 0;
    s.sum[i + 1] = s.sum[i] + v;
  }
  [NEAR, OFF].forEach((t, k) => { const n = t.length / 3 - 1; for (let i = 0; i < 512; i++) { const v = i * n, j = (v >> 9) * 3, g = v & 511; for (let z = 0; z < 3; z++) s.ink[k][i * 3 + z] = (t[j + z] * (512 - g) + t[j + 3 + z] * g) >> 9; } });
  const some = () => Math.floor(Math.random() * 4294967296) >>> 16;
  s.swell = some(), s.way = some(), s.lean = some(), s.ph = imul(some(), 65536);
}
function step(s) {
  for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i]; s.k[i] += Math.trunc(d / 8) || Math.sign(d); }
  s.swell = (s.swell + 61) & 65535, s.way = (s.way + 23) & 65535, s.lean = (s.lean + 17) & 65535, s.ph = (s.ph + 3579139) | 0;
  s.su = (s.su + ((102 * inv(pick(WIDE, s.k[3] + 256, 128))) >> 14)) | 0;
  if (s.age) s.age = s.age < 200 ? s.age + 1 : 0;
  if (s.ask && !s.age) s.ask = 0, s.age = 1;
}
const inv = (v) => (67108864 / v) | 0; // how many lenses to an LED, 262144 for one
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]); if (s.first) s.k[i] = s.want[i]; }
  s.first = 0;
  if (input && input.btnPressed && input.btnPressed[0]) s.ask = 1;
  s.us += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.us >= STEP) s.us -= STEP, step(s);
}
export function draw(display, params) {
  const s = params.st, { k, sum, ink } = s;
  const far = pick(FAR, k[0] + 256, 128), rim = pick(RIM, k[1], 256), curl = pick(ROUND, k[2] + 256, 256), wide = pick(WIDE, k[3] + 256, 128), tall = pick(TALL, k[3] + 256, 128), iw = inv(wide), ih = inv(tall);
  const lean = 3650 + ((wave(s, s.lean) * 1500) >> 14), way = 12516 + ((wave(s, s.way) * 4000) >> 14);
  const cr = wave(s, lean + 16384), sr = wave(s, lean), ca = wave(s, way + 16384), sa = wave(s, way);
  const ax = (139810 * ca) >> 14, ay = (139810 * sa) >> 14, gx0 = (546 * ca) >> 14, gy0 = (546 * sa) >> 14, all = sum[1024] * 64;
  const upTo = (x) => { let t = 0; if (x < 0) x += 65536, t = -all; else if (x > 65535) x -= 65536, t = all; const i = x >> 6; return t + sum[i] * 64 + (sum[i + 1] - sum[i]) * (x & 63); };
  let lx = 1e9, ly = 0, d = 0, w = 0;
  for (let y = 0; y < H; y++) {
    const py = y * 256 - 16256;
    for (let x = 0; x < W; x++) {
      const px = x * 256 - 8064, qy = (py * cr - px * sr) >> 14, b = qy >> 4, qx = ((px * cr + py * sr) >> 14) + ((b * b * 102) >> 16);
      const u = (((qx * iw) >> 10) + s.su) | 0, i = u >> 16, v = (((qy * ih) >> 10) + s.sv + imul(i, BRICK)) | 0, j = v >> 16;
      if (i !== lx || j !== ly) { // another lens, and how far off it is
        lx = i, ly = j;
        d = far + ((((wave(s, imul(i, AROUND) + imul(j, ALONG) + s.swell) * SWELL) >> 14) * far) >> 12);
        if (s.age) {
          const cx = ((((i << 16) + 32768 - s.su) | 0) >> 8) * (wide >> 8) >> 8, cy = ((((j << 16) + 32768 - s.sv - imul(i, BRICK)) | 0) >> 8) * (tall >> 8) >> 8, t = s.age - (Math.max(Math.abs(cx), Math.abs(cy)) >> 1);
          const e = t < 0 ? 0 : t < 20 ? (t * 256 / 20) | 0 : t < 50 ? 256 : t < 130 ? ((130 - t) * 256 / 80) | 0 : 0;
          d = (d * (256 - ((e * e * (768 - 2 * e)) >> 16))) >> 8;
        }
        w = clip(((d - 2458) * 256 / 8192) | 0, 0, 256);
      }
      const X = (u & 65535) - 32768, Y = (v & 65535) - 32768, X2 = (X * X) >> 15, Y2 = (Y * Y) >> 15;
      let r = X2 + Y2;
      r = rim < 0 ? r - ((X2 * Y2) >> 15) : r - ((((r >> 2) * (r >> 2)) >> 11) * 205 >> 10);
      const m = (d * (4096 + ((rim * r) >> 15))) >> 12;
      const fx = (X * wide) >> 16, fy = (Y * tall) >> 16, gx = (fx * cr - fy * sr) >> 14, gy = (fx * sr + fy * cr) >> 14;
      const ux = px - (((gx >> 2) * (m >> 2)) >> 8), uy = py - (((gy >> 2) * (m >> 2)) >> 8), vx = ux >> 4, vy = uy >> 4;
      const p = (imul(ux, ax) + imul(uy, ay) + imul(imul(vx, vx) + imul(vy, vy), curl) + s.ph) >>> 16;
      const g = Math.min(65535, Math.abs(gx0 + ((curl * vx) >> 11)) + Math.abs(gy0 + ((curl * vy) >> 11)));
      const h = clip(((g * ((Math.abs(4096 - m) + 2 * Math.abs(m - d) + 1200) >> 6)) >> 6) * 26 >> 6, 40, 32767);
      const l = clip((((upTo(p + h) - upTo(p - h)) / (2 * h)) | 0) >> 1, 0, 511) * 3, A = ink[0], B = ink[1];
      display.setPixel(x, y, (A[l] * (256 - w) + B[l] * w) >> 8, (A[l + 1] * (256 - w) + B[l + 1] * w) >> 8, (A[l + 2] * (256 - w) + B[l + 2] * w) >> 8);
    }
  }
}
