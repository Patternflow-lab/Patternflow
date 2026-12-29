// ===== Patternflow pattern =====
// Title:   Circle of Least Confusion
// Family:  astigmatic
// Idea:    A lens that bends light more one way than the other has two foci. At the first every lamp behind it is a line lying one way, at the second a line lying the other, and between them, where both are equally out, it is a round spot, the smallest the lens can make. A wall of lamps stands still behind such a lens while the distance it is set for drifts across the wall
// Author:  patternflow-lab
// Date:    2026-12-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 770, sheet 772. The two foci are Jacques Charles Francois Sturm's conoid of 1838, and the spot between them is called the circle of least confusion
// Round:   772
// ===============================
// @matrix 64x128
// @knobs Focus=-2..2, Relief=0..6, Bend=-1..2, Warp=0..1
// Buttons: K1 tap brings every lamp to a point
// Knob 1: how far off the lens is set. At one end the wall comes and goes about the first focus and lies in rose files, at the other about the second and lies in gold rows
// Knob 2: how many places the panel is in and out of focus in, from the whole of it at once to small patches
// Knob 3: how the lamps stand, from upright files and level rows to parabolas round one point in the panel
// Knob 4: how far the glass is out of true. It pushes the lamps sideways until their files run in rings
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, NX = 33, STEP = 16667; // sixty steps a second. The sums are done at every second LED
const SET = [-480, -200, 0, 210, 480], APART = [440, 240, 200, 235, 390], DEEP = [310, 560, 640, 550, 350]; // K1's stops, where the lens is set, 1024 for a lamp blurred as wide as the way to the next, how far the two foci are from the middle of it, and how far it drifts either way
const FINE = [30, 120, 256, 380, 495, 600, 690]; // K2's, how close the swells of it lie, 256 for how it opens
const TURN = 20, NEAR = 19200; // K3's, how far round the lamps go for one step of it, 65536 to a turn, and how far off the point they bend round is a quarter of the way up, 64 to an LED
const ACROSS = 4934, ALONG = 11983, WARP = 1000; // one over the way from a lamp to the next in its row, 13.3 LEDs, and in its file, 5.5 of them, and how far K4 pushes them
const DIM = 620, CLEAR = 130, GAIN = 70; // how fast light goes down away from a focus and from where, and how bright it all is
const WARM = [0, 0, 0, 50, 34, 0, 196, 140, 0, 250, 222, 90, 255, 252, 226], COLD = [0, 0, 0, 72, 0, 30, 236, 24, 96, 255, 130, 160, 255, 242, 242]; // the lamps the lens is set behind and before, gold and rose, from no light to all of it
const LOW = [-512, 0, -256, 0], HIGH = [512, 1536, 512, 256], FAST = [6, 12, 4, 1]; // the ends of the knobs, 256 to one, and how far each may go in a step. The two that move the lamps go slower, or a quick hand would sweep fine lines over the panel until it flickers
const { imul, abs, min, max, floor, sqrt } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const pick = (stops, at, bits) => { const i = min(stops.length - 2, at >> bits); return stops[i] + (((stops[i + 1] - stops[i]) * (at - (i << bits))) >> bits); };
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[(i + 1) & 255] - z) * (a & 255)) >> 8); }; // 16384 for one
const root = (n) => floor(sqrt(n));
const thin = (a, b) => min(95, ((max(a, b) + ((min(a, b) * 3) >> 3)) * 80) >> 17);
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = { sine: ints(256), comb: new Uint16Array(96 * 65), ink: new Uint8Array(17 * 128 * 3), k: ints(4), want: ints(4), node: ints(2 * NX * 4), look: ints(256 * 4), swell: ints(2 * 17 * 3), way: ints(5), first: 1, us: 0, tie: 0, ask: 0, hold: 0 };
  let x = 268435456, y = 0;
  for (let i = 0; i < 256; i++) { // a turn in 256 steps, by turning the last step on
    s.sine[i] = (y + 8192) >> 14;
    const u = floor((x * 16772163 - y * 411733) / 16777216);
    y = floor((y * 16772163 + x * 411733) / 16777216), x = u;
  }
  const bell = ints(1025); // the light of one lamp from its middle out, 65536 there, 256 steps to its width
  let g = 67108864, r = 67107840;
  for (let i = 0; i < 1025; i++) { bell[i] = floor(g / 1024), g = floor((g * r) / 67108864), r = floor((r * 67106816) / 67108864); }
  for (let w = 0; w < 96; w++) for (let p = 0; p < 65; p++) { // a row of lamps, each blurred w of 128 as wide as the way to the next, and p of 128 of that way from one of them. Past 96 there is nothing of them left to see
    const wide = max(3, w) * 2;
    let sum = 0;
    for (let k = -3; k < 4; k++) { const d = floor((abs(p * 2 + k * 256) * 256) / wide); if (d < 1025) sum += bell[d]; }
    const c = floor((sum * 2311) / (wide * 4096)), a = root(c * 256); // against the mean, 256 for as bright as that, and then to the three quarters
    s.comb[w * 65 + p] = (a * root(a * 256)) >> 8;
  }
  for (let m = 0; m < 17; m++) for (let i = 0; i < 128; i++) { // from no light to all of it, for either side and what lies between
    const j = i >> 5 > 3 ? 3 : i >> 5, f = i - (j << 5), most = j < 3 ? 32 : 31;
    for (let z = 0; z < 3; z++) {
      const a = WARM[j * 3 + z] * (most - f) + WARM[j * 3 + 3 + z] * f, b = COLD[j * 3 + z] * (most - f) + COLD[j * 3 + 3 + z] * f;
      s.ink[(m * 128 + i) * 3 + z] = floor((a * m + b * (16 - m)) / (most * 16));
    }
  }
  for (let i = 0; i < 5; i++) s.way[i] = floor(Math.random() * 4294967296) >>> 16;
}
function step(s) {
  for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i]; s.k[i] += clip(((d / 4) | 0) || Math.sign(d), -FAST[i], FAST[i]); }
  s.way[0] = (s.way[0] + 150) & 65535, s.way[1] = (s.way[1] + 89) & 65535, s.way[2] = (s.way[2] - 61) & 65535, s.way[3] = (s.way[3] + 23) & 65535, s.way[4] = (s.way[4] - 17) & 65535;
  if (s.ask && !s.hold) s.ask = 0, s.hold = 110;
  if (s.hold) s.hold--;
  s.tie = clip(s.tie + (s.hold > 40 ? 10 : -6), 0, 256);
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { s.want[i] = clip(floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]); if (s.first) s.k[i] = s.want[i]; }
  s.first = 0;
  if (input && input.btnPressed && input.btnPressed[0]) s.ask = 1;
  s.us += clip(floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.us >= STEP) s.us -= STEP, step(s);
}
export function draw(display, params) {
  const s = params.st, { k, comb, ink, look, way, node, swell } = s, near = 256 - s.tie;
  const apart = (pick(APART, k[0] + 512, 8) * near) >> 8, deep = (pick(DEEP, k[0] + 512, 8) * near) >> 8, set = (pick(SET, k[0] + 512, 8) * near) >> 8, fine = pick(FINE, k[1], 8);
  for (let i = 0; i < 256; i++) { // for a lamp so far from the middle of the two foci: its width across and along, and its light
    const f = (i - 128) * 16, off = max(0, abs(abs(f) - apart) - CLEAR);
    look[i * 4] = min(95, abs(f + apart) >> 3), look[i * 4 + 1] = min(95, abs(f - apart) >> 3), look[i * 4 + 2] = floor((DIM * DIM * 256) / (DIM * DIM + off * off)) * GAIN, look[i * 4 + 3] = clip(8 + (f >> 4), 0, 16) * 128;
  }
  // The lamps stand in rows and files. Bent, the files are parabolas round one point and the rows the parabolas that cross them, and that point comes in from far off
  const bend = k[2] + 256, turn = bend * TURN, cs = wave(s, turn + 16384), sn = wave(s, turn), D = bend > 64 ? floor((NEAR * 64) / bend) : NEAR, part = min(64, bend);
  const warp = (k[3] * WARP) >> 8;
  const swells = (j) => { // how far the glass pushes a lamp in its row and in its file, and how far out of focus it is there, at every fourth LED
    for (let i = 0, n = (j & 1) * 51; i < 17; i++, n += 3) {
      const x = i * 4 - 32, y = j * 4 - 64, e = x * 610 + y * 402 + way[3], f = y * 655 - x * 430 + way[4], g = y * 250 + x * 905 - way[3];
      swell[n] = ((wave(s, e) * 5 + wave(s, f) * 5 + wave(s, g) * 2) >> 9) * warp;
      swell[n + 1] = ((wave(s, f + 21000) * 5 - wave(s, e + 21000) * 5 + wave(s, g + 21000) * 2) >> 9) * warp;
      const a = wave(s, (imul(x * 424 + y * 326, fine) >> 8) + way[0]), b = wave(s, (imul(y * 241 - x * 551, fine) >> 8) + way[1]), c = wave(s, (imul(x * 170 - y * 554, fine) >> 8) + way[2]);
      swell[n + 2] = ((((a * 10 + b * 7 + c * 5) >> 4) * deep) >> 14) + set;
    }
  };
  const row = (j) => {
    if (j & 1 || !j) swells((j + 1) >> 1);
    const near = ((j >> 1) & 1) * 51, next = (((j + 1) >> 1) & 1) * 51;
    for (let i = 0, n = (j & 1) * NX * 4; i < NX; i++, n += 4) {
      const x = i * 2 - 32, y = j * 2 - 64, X = (x * cs + y * sn) >> 8, Y = (y * cs - x * sn) >> 8, A = X + D, R = max(8, root(A * A + Y * Y));
      let u, v;
      if (A >= 0) u = max(1, root((R + A) * 2 * D)), v = floor((abs(Y) * 2 * D) / u);
      else v = max(1, root((R - A) * 2 * D)), u = floor((abs(Y) * 2 * D) / v);
      if (Y < 0) v = -v;
      const loose = part < 64 ? 1024 : min(1024, u); // the lamps are held where the bent files close behind the point, or the two sides would not meet
      u -= 2 * D;
      if (part < 64) u = X + (((u - X) * part) >> 6), v = Y + (((v - Y) * part) >> 6);
      const o = (i >> 1) * 3, p = ((i + 1) >> 1) * 3, a = near + o, b = near + p, c = next + o, d = next + p;
      node[n] = ((u * ACROSS) >> 6) + ((swell[a] + swell[b] + swell[c] + swell[d]) >> 2);
      node[n + 1] = ((v * ALONG) >> 6) + ((((swell[a + 1] + swell[b + 1] + swell[c + 1] + swell[d + 1]) >> 2) * loose) >> 10);
      node[n + 2] = A;
      node[n + 3] = (swell[a + 2] + swell[b + 2] + swell[c + 2] + swell[d + 2]) >> 2;
    }
  };
  row(0);
  for (let j = 0; j < 64; j++) {
    row(j + 1);
    for (let i = 0; i < 32; i++) {
      const n = ((j & 1) * NX + i) * 4, o = n + 4, p = ((~j & 1) * NX + i) * 4, q = p + 4, back = node[n + 2] < 0;
      const a = node[n], b = node[o], c = node[p], d = node[q], zn = node[n + 3], zo = node[o + 3], zp = node[p + 3], zq = node[q + 3];
      let e = node[n + 1], f = node[o + 1], g = node[p + 1], h = node[q + 1];
      if (back) e = abs(e), f = abs(f), g = abs(g), h = abs(h);
      const wu = thin(abs(b - a), abs(c - a)), wv = thin(abs(f - e), abs(g - e)); // a lamp is drawn 0.6 of an LED wide at the least
      for (let t = 0; t < 4; t++) {
        const U = (t === 0 ? a : t === 1 ? (a + b) >> 1 : t === 2 ? (a + c) >> 1 : (a + b + c + d) >> 2) & 65535, V = (t === 0 ? e : t === 1 ? (e + f) >> 1 : t === 2 ? (e + g) >> 1 : (e + f + g + h) >> 2) & 65535, Z = t === 0 ? zn : t === 1 ? (zn + zo) >> 1 : t === 2 ? (zn + zp) >> 1 : (zn + zo + zp + zq) >> 2;
        const l = clip((Z >> 4) + 128, 0, 255) * 4, across = comb[max(wu, look[l]) * 65 + ((U > 32768 ? 65536 - U : U) >> 9)], along = comb[max(wv, look[l + 1]) * 65 + ((V > 32768 ? 65536 - V : V) >> 9)];
        const at = (look[l + 3] + min(127, ((across * along) >> 8) * look[l + 2] >> 17)) * 3;
        display.setPixel(i * 2 + (t & 1), j * 2 + (t >> 1), ink[at], ink[at + 1], ink[at + 2]);
      }
    }
  }
}
