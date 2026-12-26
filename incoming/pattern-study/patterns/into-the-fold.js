// ===== Patternflow pattern =====
// Title:   Into the Fold
// Family:  light
// Fabric:  cloth
// Idea:    A length of thin cloth hangs across the dark and turns over in slow air. Its face is a deep blue and its lining is mint. The cloth is all light: where it lies open it is dim, where it bends away it gathers, and where it doubles back it closes to one bright line and the lining comes round the edge
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 721; a sheet pushed sideways by three slow sine waves and laid on the panel in threads of light, so it is brightest where the sheet folds (a caustic), and the way each patch is turned tells the face from the lining
// Round:   721
// ===============================
// @matrix 64x128
// @knobs Lean=-1..1, Twists=1..4, Width=-1..1, Hue=-1..1
// Knob 1: Lean. Which way the cloth hangs. At -1 it lies across the panel; at 1 it leans the other way.
// Knob 2: Twists. How often it turns over on its way down, from one long sweep to four small twists.
// Knob 3: Width. How wide the cloth is, from a ribbon to a sheet wider than the panel.
// Knob 4: Hue. The colours of the face and the lining, which go round the colour circle together: green and lime, blue and mint, red and violet.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667, EW = W + 4, EH = H + 4; // microseconds, 60 ticks a second; the light is gathered with two LEDs to spare on every side
const NU = 16, NV = 24, ROW = NU + 1; // the cloth is a net of patches: how many across and how many along
const KU = [2934, -1956, 4694], KV = [1568, 2424, -1853], AU = [15, 11, 5], AV = [2, 3, 1]; // three waves run through it: how far each turns from patch to patch across and along, 65536ths of a turn, and how far it pushes the cloth to the side and along, LEDs
const GO = [1540000, 1140000, 1325000], FROM = [2587200000, 3282330000, 665293704]; // how fast each turns, 4294967296ths of a turn in a tick, and where it starts
const THREADS = 205, BELL = [63, 113, 165, 207, 235, 249, 255, 256, 256]; // how thick the cloth is from its edge to its middle, 256ths
const FACE = [ // what a level of light looks like on the face, for five places of the last knob
  [0x000000, 0x144532, 0x2d9c68, 0x55da90, 0xaaecbd],
  [0x000000, 0x0f2e47, 0x26779c, 0x54b7cd, 0xc2e9f1],
  [0x000000, 0x11185a, 0x2b50ac, 0x5fa1d6, 0xb8dbee],
  [0x000000, 0x201056, 0x5e2da6, 0x9d5ecd, 0xd8b3e8],
  [0x000000, 0x4a0c11, 0xb22d2a, 0xcf634f, 0xe6b098],
], LINING = [ // and on the lining
  [0x000000, 0x324817, 0x86a637, 0xc5e26c, 0xe6f5b7],
  [0x000000, 0x1a4218, 0x4b9841, 0x91d87d, 0xd9f4ca],
  [0x000000, 0x134138, 0x2b9375, 0x6cd9b1, 0xc9f5dd],
  [0x000000, 0x13385d, 0x3080af, 0x71c2e0, 0xc5e9f3],
  [0x000000, 0x201056, 0x5e2da6, 0x9d5ecd, 0xd8b3e8],
];
const TAP = Int32Array.from({ length: 32 }, (_, i) => ((2 * i + 1) * (2 * i + 1)) >> 5); // how much of a thread falls on the LED beside its own, by how near it runs, 256ths
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const SIN = new Int32Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) { const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v)); SIN[i] = q, SIN[i + 512] = -q; }
const sin = (a) => { const i = (a >> 6) & 1023; return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6); };
const LAMP = Int32Array.from({ length: 257 }, (_, t) => 16 + ((((t * t) >> 8) * 400 + t * 45) >> 8)); // the cloth is lit from one side: from its shaded end to its lit one, 256ths
const FULL = 2048, LEVEL = new Int32Array(FULL); // light saturates the way film does, a quick part and a slow one, 1023rds
for (let i = 0, a = 16777216, b = 16777216; i < FULL; i++) {
  LEVEL[i] = Math.floor((757 * (16777216 - a) + 266 * (16777216 - b)) / 16777216);
  if (i >= 20) a = Math.floor((a * 65026) / 65536), b = Math.floor((b * 65472) / 65536);
}
const PART = Int32Array.from({ length: 65 }, (_, i) => Math.floor(65536 / Math.max(1, i))), OVER = Int32Array.from({ length: 512 }, (_, i) => Math.floor(16777216 / (i + 512))); // one over a number of threads, 65536ths; and one over 512 to 1023, 16777216ths
const VEIL = Int32Array.from({ length: 257 }, (_, i) => { const u = clip(Math.floor(((i - 51) * 256) / 90), 0, 256); return 256 - ((u * u * (768 - 2 * u)) >> 16); }); // how much of the face shows through the lining, by the lining's share of the light
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const ints = (n) => new Int32Array(n);
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), ph: new Uint32Array(3), hue: -1, x: ints(ROW * (NV + 1)), y: ints(ROW * (NV + 1)), l: ints(ROW * (NV + 1)), face: new Uint16Array(EW * EH), lining: new Uint16Array(EW * EH), one: new Uint32Array(1024), two: new Uint32Array(1024) });

// The colours of 1024 levels of light, t 256ths of the way from A to B.
function ramp(C, A, B, t) {
  for (let i = 0; i < 1024; i++) {
    const n = i >> 8, f = i & 255;
    let c = 0, top = 0;
    for (let b = 16; b >= 0; b -= 8) {
      const v = mix(mix((A[n] >> b) & 255, (A[n + 1] >> b) & 255, f), mix((B[n] >> b) & 255, (B[n + 1] >> b) & 255, f), t);
      c = (c << 8) | v, top = Math.max(top, v);
    }
    C[i] = top > 12 ? c : 0; // under what the panel shows
  }
}
// One thread of the cloth, laid along the way it runs furthest: an LED at a time, each shared with the LEDs on both sides of it.
function thread(to, along, over, most, wide, p, q, pl, p1, q1, ql, light) {
  const run = p1 - p;
  if (run < 65536) { // shorter than an LED, so all of it falls in one place, on the four LEDs round it
    const u = p + (run >> 1), v = (q + q1) >> 1, m = u >> 16, n = v >> 16;
    if (m < 0 || n < 0 || m >= most || n > wide + 1) return;
    const o = m * along + n * over, e = (light * ((pl + ql) >> 1)) >> 8, right = (e >> 4) * ((u >> 12) & 15), left = e - right, f = (v >> 12) & 15, a = (left >> 4) * f, b = (right >> 4) * f;
    to[o] = Math.min(65535, to[o] + left - a), to[o + along] = Math.min(65535, to[o + along] + right - b);
    to[o + over] = Math.min(65535, to[o + over] + a), to[o + along + over] = Math.min(65535, to[o + along + over] + b);
    return;
  }
  const long = run >> 5, s = 22 - Math.clz32(long), inv = OVER[(long >> s) - 512]; // one over its length
  const e = ((light >> 2) * inv) >> (11 + s); // the light on one LED of it, 8192ths
  if (e * Math.max(pl, ql) < 102400) return; // too dim to see
  const slope = (((q1 - q) >> 8) * inv) >> (5 + s), dw = ((e >> 3) * (((ql - pl) * inv) >> (7 + s))) >> 3; // how far it leans, and how the light changes along it
  let m = (p + 32768) >> 16, end = (p1 + 32768) >> 16;
  const off = m * 65536 - p;
  let v = q - 32768 + (((slope >> 4) * (off >> 4)) >> 8), w = e * pl + (((dw >> 4) * (off >> 8)) >> 4), part = (off + 32768) >> 8; // how much of the first LED it covers, 256ths
  if (m < 0) v -= slope * m, w -= dw * m, m = 0, part = 256;
  const last = end > most ? 256 : (p1 - end * 65536 + 32768) >> 8;
  if (end > most) end = most;
  for (let o = m * along; m <= end; m++, o += along, v += slope, w += dw, part = 256) {
    const n = v >> 16;
    if (n < 0 || n > wide) continue;
    const c = m === end ? last : part, lit = Math.max(0, w >> 8), all = c === 256 ? lit : (lit * c) >> 8, f = (v >> 11) & 31, a = (all * TAP[31 - f]) >> 8, b = (all * TAP[f]) >> 8, i = o + n * over, j = i + over, g = j + over;
    to[i] = Math.min(65535, to[i] + a), to[j] = Math.min(65535, to[j] + all - a - b), to[g] = Math.min(65535, to[g] + b);
  }
}
function step(s) {
  const { k, ph } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  for (let i = 0; i < 3; i++) ph[i] += GO[i];
}
export function setup() {}
export function update(dt, input, params) {
  params.st ||= newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 256 : -256, i === 1 ? 1024 : 256);
  if (s.first) {
    s.first = 0;
    const seed = Math.floor(Math.random() * 4294967296) | 0;
    for (let i = 0; i < 3; i++) s.ph[i] = FROM[i] + (hash(seed + i) >>> 5); // near the pose it opens best in, never quite the same
    s.k.set(s.want);
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const s = params.st, { k, x, y, l, face, lining, one, two } = s;
  const few = Math.max(0, 512 - k[1]), many = Math.max(0, k[1] - 512) >> 1; // how far the twists are turned down and up from two, 256ths
  const often = few ? mix(540, 120, few) : mix(540, 960, many), wide = k[2] < 0 ? mix(216, 61, -k[2]) : mix(216, 400, k[2]); // how close the waves are along the cloth, and how wide it is, 256ths
  const push = (wide * 230) >> 8, pu = (push * (few ? mix(256, 166, few) : mix(256, 170, many))) >> 8, pv = (push * mix(256, 128, many)) >> 8; // how far the waves push it, to the side and along
  const span = (((159 * wide) >> 8) * (few ? mix(256, 333, few) : mix(256, 154, many)) * 15) >> 10; // and how wide a patch is, 256ths of an LED
  const lean = k[0] < 0 ? mix(-2200, -13600, -k[0]) : mix(-2200, 8200, k[0]), ca = sin(lean + 16384), sa = sin(lean);
  const thick = k[2] < 0 ? mix(232, 109, -k[2]) : mix(232, 320, k[2]); // a narrow cloth is thinner, so it is no brighter

  // The net: every corner pushed by the waves, turned, and set on the panel, 256ths of an LED.
  for (let j = 0, n = 0; j <= NV; j++) for (let i = 0; i < ROW; i++, n++) {
    let a = 0, b = 0;
    for (let w = 0; w < 3; w++) { const q = sin((s.ph[w] >>> 16) + KU[w] * (i - 8) + ((KV[w] * often) >> 8) * (j - 12)); a += AU[w] * q, b += AV[w] * q; }
    const u = (i - 8) * span + ((a * pu) >> 14), v = (j - 12) * 1749 + ((b * pv) >> 14);
    x[n] = 8576 + ((u * ca + v * sa) >> 14), y[n] = 16768 + ((v * ca - u * sa) >> 14);
    l[n] = (LAMP[clip(128 + ((a * 21) >> 16), 0, 256)] * BELL[i < 8 ? i : 16 - i]) >> 8;
  }
  // The light: every patch has as much of it as any other, laid down in threads about an LED apart, so where a patch is squeezed it is bright.
  const light = (16269 * thick) >> 8; // of one patch
  face.fill(0), lining.fill(0);
  for (let j = 0; j < NV; j++) {
    for (let i = 0; i < NU; i++) {
      const p = j * ROW + i, q = p + ROW, x0 = x[p], x1 = x[q], x2 = x[p + 1], x3 = x[q + 1], y0 = y[p], y1 = y[q], y2 = y[p + 1], y3 = y[q + 1];
      if ((x0 < 0 && x1 < 0 && x2 < 0 && x3 < 0) || (y0 < 0 && y1 < 0 && y2 < 0 && y3 < 0)) continue;
      if ((x0 > 17152 && x1 > 17152 && x2 > 17152 && x3 > 17152) || (y0 > 33536 && y1 > 33536 && y2 > 33536 && y3 > 33536)) continue;
      const ux = (x1 - x0 + x3 - x2) >> 1, uy = (y1 - y0 + y3 - y2) >> 1, reach = Math.max(64, Math.abs(ux), Math.abs(uy)); // one thread down the patch, and how many LEDs it steps over
      const apart = Math.floor(Math.max(Math.abs(ux * (y2 - y0) - uy * (x2 - x0)), Math.abs(ux * (y3 - y1) - uy * (x3 - x1))) / reach), broad = Math.max(far(x2 - x0, y2 - y0), far(x3 - x1, y3 - y1)); // how far it is across all the threads, and how broad the patch is
      const nv = clip(Math.max((apart * THREADS) >> 16, Math.floor((broad * 2) / reach)) + 1, 2, 64), part = PART[nv];
      const each = (light * part) >> 13, ex = (x2 - x0 + x3 - x1) >> 1, ey = (y2 - y0 + y3 - y1) >> 1;
      const ax = ((x2 - x0) * part) >> 8, ay = ((y2 - y0) * part) >> 8, al = ((l[p + 1] - l[p]) * part) >> 8; // from thread to thread along its upper edge, 65536ths
      const bx = ((x3 - x1) * part) >> 8, by = ((y3 - y1) * part) >> 8, bl = ((l[q + 1] - l[q]) * part) >> 8; // and along its lower one
      let gx = x0 * 256 + (ax >> 1), gy = y0 * 256 + (ay >> 1), gl = l[p] * 256 + (al >> 1), hx = x1 * 256 + (bx >> 1), hy = y1 * 256 + (by >> 1), hl = l[q] * 256 + (bl >> 1);
      for (let r = 0; r < nv; r++, gx += ax, gy += ay, gl += al, hx += bx, hy += by, hl += bl) {
        const to = ((hx - gx) >> 8) * ey - ((hy - gy) >> 8) * ex > 0 ? lining : face; // which side of the cloth is towards you
        if (Math.abs(hx - gx) >= Math.abs(hy - gy)) {
          if (gx <= hx) thread(to, 1, EW, W + 3, H + 1, gx, gy, gl >> 8, hx, hy, hl >> 8, each);
          else thread(to, 1, EW, W + 3, H + 1, hx, hy, hl >> 8, gx, gy, gl >> 8, each);
        } else if (gy <= hy) thread(to, EW, 1, H + 3, W + 1, gy, gx, gl >> 8, hy, hx, hl >> 8, each);
        else thread(to, EW, 1, H + 3, W + 1, hy, hx, hl >> 8, gy, gx, gl >> 8, each);
      }
    }
  }
  if (s.hue !== k[3]) {
    s.hue = k[3];
    const u = Math.min(1023, (k[3] + 256) * 2), n = u >> 8;
    ramp(one, FACE[n], FACE[n + 1], u & 255), ramp(two, LINING[n], LINING[n + 1], u & 255);
  }
  for (let v = 0; v < H; v++) for (let u = 0, o = (v + 2) * EW + 2; u < W; u++, o++) {
    const a = LEVEL[face[o] >> 5], b = LEVEL[lining[o] >> 5];
    if (a + b < 24) continue;
    let c = one[a];
    if (b) {
      const q = two[b], h = VEIL[Math.floor((b * 256) / (a + b))], rb = (((c & 0xff00ff) * h) >>> 8) & 0xff00ff, gg = (((c & 0xff00) * h) >>> 8) & 0xff00; // the lining lies over the face
      c = (Math.min(0xff0000, (q & 0xff0000) + (rb & 0xff0000)) | Math.min(0xff00, (q & 0xff00) + gg) | Math.min(0xff, (q & 0xff) + (rb & 0xff))) >>> 0;
    }
    if (c) display.setPixel(u, v, c >> 16, (c >> 8) & 255, c & 255);
  }
}
const far = (a, b) => { const p = Math.abs(a), q = Math.abs(b); return p > q ? p + ((q * 3) >> 3) : q + ((p * 3) >> 3); }; // how long a side is, near enough
