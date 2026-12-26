// ===== Patternflow pattern =====
// Title:   Breathing Room
// Family:  light
// Fabric:  planes
// Idea:    Great panes of light lean in from the edges of the panel, each one bright along its near edge and gone dark by its far side. The dark they leave in the middle draws a breath: it opens, closes nearly to nothing and opens again, never twice to the same shape.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 723; half planes laid over one another from the back to the front, each lit along its edge by a lamp that travels
// Round:   723
// ===============================
// @matrix 64x128
// @knobs Room=-1..1, Reach=0..3, Lean=-1..1, Hue=-1..1
// Buttons: K1 tap closes the room: the panes lean in until they meet and the dark is gone, then let go.
// Knob 1: Room. How much dark the panes leave between them, from none to most of the panel.
// Knob 2: Reach. How far the light goes into a pane, from a bright line along its edge to most of its width.
// Knob 3: Lean. The two panes at the sides lie down into a valley, or stand up and meet overhead.
// Knob 4: Hue. The two colours of light, which turn together.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667, NP = 3; // microseconds, 60 ticks a second
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const SIN = new Int32Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) { const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v)); SIN[i] = q, SIN[i + 512] = -q; }
const sin = (a) => { const i = (a >> 6) & 1023; return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6); };
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
// Of every pane: which way it lies from the middle, 65536ths of a turn, which light it takes, and which way the third knob leans it.
const LIES = [27000, 6200, 50900], KIND = [0, 1, 1], LEAN = [30, -34, -6];
const SWAY = [743000, 611000, 883000], HEAVE = [5230000, 4870000, 5630000], LAMP = [2510000, 1990000, 2230000]; // how fast each swings, breathes and has its lamp go along its edge, 4294967296ths of a turn in a tick
const LONG = 1024, NEAR = 80; // the table of distances, eighths of an LED, and where in it the edge lies
const DEEP = new Int32Array(LONG), EDGE = new Int32Array(LONG), KEEP = new Int32Array(LONG); // how far in from the edge of a pane, 16ths of an LED; how much of it there is, and how much it lets through of what is behind it, 256ths
for (let i = 0; i < LONG; i++) {
  const s = i - NEAR, on = clip(s * 21 + 128, 0, 256);
  DEEP[i] = Math.max(0, s * 2), EDGE[i] = on;
  KEEP[i] = s < -6 ? 256 - Math.floor((i * i * 150) / 5476) : ((256 - on) * 106) >> 8; // the shade it casts on the one behind
}
const GLOW = Int32Array.from({ length: 256 }, (_, i) => 660 + ((SIN[i * 4] * 363) >> 14)); // how bright the lamp behind an edge leaves it, 1023rds
const WARM = [ // what a level of light looks like going up, for five places of the last knob
  [0x000000, 0x103538, 0x206241, 0x41944f, 0x8bd068], // leaf
  [0x000000, 0x3d0f1a, 0x803020, 0xc06f34, 0xe5b760], // gold
  [0x000000, 0x360f25, 0x742047, 0xb1415b, 0xd67a6d], // raspberry
  [0x000000, 0x390e26, 0x771c34, 0xb13947, 0xd47461], // crim
  [0x000000, 0x291245, 0x5e2972, 0x984291, 0xd275a1], // orchid
], COOL = [
  [0x000000, 0x11163d, 0x222e70, 0x35509d, 0x5687c7], // cobalt
  [0x000000, 0x0e1f44, 0x1c4776, 0x2c72a1, 0x4da5c3], // azure
  [0x000000, 0x112c3d, 0x215766, 0x378884, 0x55b6a4], // teal
  [0x000000, 0x11163d, 0x222e70, 0x35509d, 0x5687c7], // cobalt
  [0x000000, 0x0e2f36, 0x1d5a4a, 0x2e8460, 0x5eb480], // emer
];
const ints = (n) => new Int32Array(n);
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), sway: new Uint32Array(NP), heave: new Uint32Array(NP), lamp: new Uint32Array(NP), way: new Uint32Array(5), push: 0, back: 0, hue: -1000, a: ints(W), b: ints(W), one: new Uint32Array(1024), two: new Uint32Array(1024) });

// The colours of 1024 levels of light, t 256ths of the way from A to B.
function ramp(C, A, B, t) {
  for (let i = 0; i < 1024; i++) {
    const n = i >> 8, f = i & 255;
    let c = 0, top = 0;
    for (let b = 16; b >= 0; b -= 8) {
      const v = mix(mix((A[n] >> b) & 255, (A[n + 1] >> b) & 255, f), mix((B[n] >> b) & 255, (B[n + 1] >> b) & 255, f), t);
      c = (c << 8) | v, top = Math.max(top, v);
    }
    C[i] = top > 20 ? c : 0; // under what the panel shows
  }
}
const over = (a, b) => a + b - ((a * b + 128) >> 8); // two lights on one LED, which never pass white
const WAY = [467000, 389000, 331000, 5110000, 3370000]; // where the middle of the room wanders, how the whole of it leans, and the two waves of its breath
function step(s) {
  const { k } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  for (let i = 0; i < NP; i++) s.sway[i] += SWAY[i], s.heave[i] += HEAVE[i], s.lamp[i] += LAMP[i];
  for (let i = 0; i < 5; i++) s.way[i] += WAY[i];
  s.push -= s.push >> 6, s.back += (s.push - s.back) >> 5; // a tap, and the panes following it
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 0 : -256, i === 1 ? 768 : 256);
  if (s.first) {
    s.first = 0;
    const seed = Math.floor(Math.random() * 4294967296) | 0;
    for (let i = 0; i < NP; i++) s.sway[i] = hash(seed + i), s.heave[i] = (hash(seed) >>> 3) + (hash(seed + i + 3) >>> 4), s.lamp[i] = hash(seed + i + 6);
    for (let i = 0; i < 5; i++) s.way[i] = i < 3 ? hash(seed + i + 9) : 3400000000 + (hash(seed + i + 9) >>> 4); // it starts with the room drawn in and about to open
    s.k.set(s.want);
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.push = 16384;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
const SX = ints(NP), SY = ints(NP), S0 = ints(NP), GX = ints(NP), GY = ints(NP), G0 = ints(NP);
export function draw(display, params) {
  const s = params.st, { k, a, b, one, two } = s, at = (p) => sin(p >>> 16);
  const fall = Math.floor(1048576 / (k[1] < 512 ? 160 + ((k[1] * 544) >> 9) : 704 + k[1] - 512)), cx = 8192 + ((at(s.way[0]) * 1300) >> 14), cy = 16384 + ((at(s.way[1]) * 3000) >> 14); // where the middle is, 256ths of an LED
  const breath = (at(s.way[3]) * 1100 + at(s.way[4]) * 900) >> 14, room = (k[0] < 0 ? mix(3000, 900, -k[0]) : mix(3000, 5200, k[0])) + breath - (s.back * 5 >> 3), turn = ((at(s.way[2]) * 1900) >> 14);
  for (let i = 0; i < NP; i++) {
    const way = (LIES[i] + k[2] * LEAN[i] + turn + ((at(s.sway[i]) * 3300) >> 14)) & 65535, x = sin(way + 16384), y = sin(way); // which way out of the room, Q14
    const wide = Math.abs(x) + ((Math.abs(y) * 7) >> 2), far = ((room * wide) >> 14) + ((at(s.heave[i]) * 1100) >> 14); // the room is longer than it is wide
    SX[i] = x * 256, SY[i] = y * 256, S0[i] = (128 - cx) * x + (128 - cy) * y - far * 16384;
    GX[i] = -y * 1900, GY[i] = x * 1900, G0[i] = (s.lamp[i] | 0) - Math.imul(cx >> 8, GX[i]) - Math.imul(cy >> 8, GY[i]);
  }
  if (s.hue !== k[3]) {
    s.hue = k[3];
    const u = Math.min(1023, (k[3] + 256) * 2), c = u >> 8;
    ramp(one, WARM[c], WARM[c + 1], u & 255), ramp(two, COOL[c], COOL[c + 1], u & 255);
  }
  for (let v = 0; v < H; v++) {
    a.fill(0), b.fill(0);
    for (let i = NP - 1; i >= 0; i--) {
      const to = KIND[i] ? b : a, no = KIND[i] ? a : b, dx = SX[i], gx = GX[i];
      for (let u = 0, d = (S0[i] + v * SY[i]) | 0, g = (G0[i] + Math.imul(v, GY[i])) | 0; u < W; u++, d = (d + dx) | 0, g = (g + gx) | 0) {
        const m = (d >> 19) + NEAR;
        if (m < 0) continue;
        const e = m < LONG ? m : LONG - 1, keep = KEEP[e];
        const l = GLOW[g >>> 24] - ((DEEP[e] * fall) >> 10);
        to[u] = ((to[u] * keep) >> 8) + (l > 0 ? (l * EDGE[e]) >> 8 : 0), no[u] = (no[u] * keep) >> 8;
      }
    }
    for (let u = 0; u < W; u++) {
      const p = one[a[u]], q = two[b[u]];
      const c = !q ? p : !p ? q : (over(p >> 16, q >> 16) << 16) | (over((p >> 8) & 255, (q >> 8) & 255) << 8) | over(p & 255, q & 255);
      if (c) display.setPixel(u, v, c >> 16, (c >> 8) & 255, c & 255);
    }
  }
}
