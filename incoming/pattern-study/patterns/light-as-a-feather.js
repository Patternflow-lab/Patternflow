// ===== Patternflow pattern =====
// Title:   Light as a Feather
// Family:  light
// Fabric:  barbs
// Idea:    One tall feather on black, turning slowly on its quill. While one side opens to you and takes the light, the other folds away and goes dim, and then they change over. The barbs keep growing in at the foot and moving up toward the tip.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 722; tapered strokes set along a bending line, each drawn from its root
// Round:   722
// ===============================
// @matrix 64x128
// @knobs Bend=-1..1, Barbs=0..4, Spread=-1..1, Hue=-1..1
// Buttons: K1 tap. A gust climbs the feather from the foot, pushes it aside and lights each barb it passes.
// Knob 1: Bend. Which way the quill bows, and how far.
// Knob 2: Barbs. How many there are, from a few broad ones to a fine row.
// Knob 3: Spread. How far the barbs stand off the quill, from lying close along it to nearly level.
// Knob 4: Hue. The two colours, one to a side.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667, LAST = 150; // microseconds, 60 ticks a second; ticks a gust lasts
const GO = [1253000, 1025000, 1823000, 2392000, 6265000], FROM = [3490000000, 0, 0, 0, 3000000000]; // slow clocks, 4294967296ths of a turn in a tick: the turn on the quill, how deep it bows, where the bow sits, its sway, and the light that climbs
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const SIN = new Int32Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) { const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v)); SIN[i] = q, SIN[i + 512] = -q; }
const sin = (a) => { const i = (a >> 6) & 1023; return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6); };
const PAIR = [ // what a level of light looks like going up, one side and then the other, for seven places of the last knob
  [[0x000000, 0x123c3f, 0x288679, 0x49c0a5, 0x9ee8cd], [0x000000, 0x14144f, 0x2d3c9f, 0x5174c9, 0x8ebae1]],
  [[0x000000, 0x162953, 0x267797, 0x4cc2bd, 0xa4eadc], [0x000000, 0x2c1245, 0x6b3789, 0xa168b2, 0xce9dd1]],
  [[0x000000, 0x2c1245, 0x6b3789, 0xa168b2, 0xce9dd1], [0x000000, 0x3a0f34, 0x852c63, 0xbe567b, 0xe097a6]],
  [[0x000000, 0x3a0f34, 0x852c63, 0xbe567b, 0xe097a6], [0x000000, 0x45141f, 0xa9552d, 0xe0a65c, 0xf1d9a2]],
  [[0x000000, 0x430b18, 0x9a2337, 0xcd5c4d, 0xe0a174], [0x000000, 0x45141f, 0xa9552d, 0xe0a65c, 0xf1d9a2]],
  [[0x000000, 0x2f0f1e, 0x823b4e, 0xd0887c, 0xf2d7bc], [0x000000, 0x3d2011, 0xa6742f, 0xe8c168, 0xf8efc2]],
  [[0x000000, 0x20253b, 0x5e6886, 0xbac4d7, 0xffffff], [0x000000, 0x3d2011, 0xa6742f, 0xe8c168, 0xf8efc2]],
];
const ints = (n) => new Int32Array(n);
const ease = (u) => (u * u * (768 - 2 * u)) >> 16; // 0 to 256, slow at both ends
const over = (v, a, b) => ease(clip(Math.floor(((v - a) * 256) / (b - a)), 0, 256)); // how far v is from a to b, eased
const PITCH = [3328, 2304, 1536, 1024, 768]; // from one barb to the next, 128ths of an LED, for five places of the second knob
const NB = 137; // places along the quill, one an LED, from 4 above the panel to 4 below
const ROOM = ints(NB); // how long the barbs may be there, 1024ths: short at the foot, long a third of the way up, short at the tip
for (let i = 0; i < NB; i++) { // s runs from 0 at the foot to 1024 at the tip
  const s = ((132 - i) * 555) >> 6, a = over(s, 40, 440), t = clip(Math.floor(((1055 - s) * 1024) / 563), 0, 1024);
  let r = 0; while ((r + 1) * (r + 1) <= t * 1024) r++; // the root, so the tip is blunt
  ROOM[i] = (a * mix(t, r, 190)) >> 8;
}
const CLIMB = ints(161), RISE = ints(1025); // a barb leaves the quill level and rises: 1024ths of its climb, by how far out it is in 128ths of a side
for (let i = 0; i < 161; i++) { let r = 0; while ((r + 1) * (r + 1) * 128 <= i * i * i * 64) r++; CLIMB[i] = r; }
const THIN = ints(130), TONE = ints(130); // along a barb, from its root to its tip in 128ths: 65536 over half its thickness, and how bright it is
for (let i = 0; i < 130; i++) {
  const u = i * 8, th = ((512 - ((u * 61) >> 10)) * (256 - over(u, 737, 1044))) >> 8; // 1024ths of the way to the next barb
  THIN[i] = Math.floor(262144 / Math.max(24, th)), TONE[i] = (over(u, -30, 60) * (270 - ((over(u, 0, 1024) * 155) >> 8))) >> 8;
}
const BODY = Int32Array.from({ length: 257 }, (_, i) => ease(clip(Math.floor(((256 - i) * 256) / 243), 0, 256))); // across a barb, from its middle
const PART = ints(1024); // 65536 over 1 to 1023
for (let i = 1; i < 1024; i++) PART[i] = Math.floor(65536 / i);
const LONG = [265, 212, 241, 224, 258, 205, 247, 232, 270, 218, 236, 251, 209, 262, 227, 244]; // how long each of sixteen barbs in turn is, 256ths
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), ph: new Uint32Array(5), up: 0, ring: ints(3).fill(999), next: 0, hue: -1000, x: ints(NB), inv: [ints(NB), ints(NB)], cut: ints(NB), lit: [ints(40), ints(40)], len: [ints(40), ints(40)], level: ints(W * H), one: new Uint32Array(1024), two: new Uint32Array(1024) });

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
const five = (T, k) => { const i = Math.min(3, k >> 8); return mix(T[i], T[i + 1], k - i * 256); };
const three = (a, b, c, k) => (k < 0 ? mix(b, a, -k) : mix(b, c, k));
function step(s) {
  const { k, ph } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  for (let i = 0; i < 5; i++) ph[i] += GO[i];
  for (let i = 0; i < 3; i++) if (s.ring[i] < 999) s.ring[i]++;
  s.up = (s.up + 45) & 1048575; // the barbs move up one place every 24 seconds, 65536ths of a place
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 0 : -256, i === 1 ? 1024 : 256);
  if (s.first) {
    s.first = 0;
    for (let i = 0; i < 5; i++) s.ph[i] = FROM[i] + (Math.floor(Math.random() * 4294967296) >>> 5); // near the pose it opens best in, never quite the same
    s.k.set(s.want);
  }
  const tap = input && input.btnPressed;
  if (tap && tap[0]) s.ring[s.next] = 0, s.next = (s.next + 1) % 3;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const s = params.st, { k, x: X, inv, cut, lit, len, level, one, two } = s, at = (i) => s.ph[i] >>> 16;
  if (s.hue !== k[3]) {
    s.hue = k[3];
    const u = Math.min(1535, (k[3] + 256) * 3), c = u >> 8;
    ramp(one, PAIR[c][0], PAIR[c + 1][0], u & 255), ramp(two, PAIR[c][1], PAIR[c + 1][1], u & 255);
  }
  const pitch = five(PITCH, k[1]), turn = at(0), deep = 896 + ((sin(at(1)) * 384) >> 14), sits = 5215 + ((sin(at(2)) * 5215) >> 14), sway = at(3);
  const climb = three(8300, 5888, 1500, k[2]), wide = three(3700, 5120, 5400, k[2]); // how far a barb rises and how far it reaches, 128ths of an LED
  const gust = (y) => { // how hard the gust blows at a place along the quill, 256ths
    let g = 0;
    for (const age of s.ring) if (age < LAST) { const d = Math.abs(y - 160 + ((age * 13) >> 3)); if (d < 48) g = Math.max(g, ease(256 - ((d * 683) >> 7))); }
    return g;
  };
  const near = (pitch >> 8) + 1; // half a place, in LEDs
  let least = 99999, most = 0;
  for (let i = 0; i < NB; i++) {
    const n = (132 - i) * 555, g = gust(i - 4); // n is 65536ths of the way from the foot to the tip
    const bow = (n >> 8) * (n >> 8) >> 8; // the bend grows with the square of the way up
    X[i] = 2688 + ((n * 5) >> 7) + ((deep * sin(((n * 159) >> 8) + sits)) >> 14) + ((((sin(sway + ((n * 90) >> 8)) * 512) >> 14) * (n >> 8)) >> 8) + ((k[0] * (bow * 13 - 900)) >> 8) + g * 3, least = Math.min(least, X[i]), most = Math.max(most, X[i]);
    cut[i] = Math.min(1130, ((Math.max(ROOM[i], ROOM[Math.max(0, i - near)], ROOM[Math.min(NB - 1, i + near)]) * 276) >> 8) + 8); // no barb near here is longer
    for (let v = 0; v < 2; v++) inv[v][i] = Math.floor(1073741824 / ((wide * (169 + ((sin(turn + ((n * 65) >> 8) + v * 26076) * 87) >> 14))) >> 4)); // 1024 out at the end of a side
  }
  const per = Math.floor(67108864 / pitch), from = s.up, // the barbs are counted in 65536ths of a place, and v moves one side half a place on
    first = Math.floor((from - (per >> 1)) / 65536) - 1;
  for (let j = 0; j < 40; j++) for (let v = 0; v < 2; v++) { // each barb on each side: how long it is and how much light it takes
    const mid = Math.floor((((first + j) * 65536 + 32768 - from + v * 32768) * pitch) / 65536), i = clip((mid >> 7) + 4, 0, NB - 1), n = (132 - i) * 555; // where its root is
    const face = 128 + (sin(turn + ((n * 65) >> 8) + v * 26076) >> 7), wave = 128 + (sin(((n * 204) >> 8) - at(4) + v * 14600) >> 7);
    const id = (first + j) & 15, l = (ROOM[i] * LONG[(id * 5 + v * 7) & 15]) >> 8;
    len[v][j] = mid < -512 || mid > 16960 || l < 40 ? 0 : Math.floor(33554432 / l); // 1 over it
    lit[v][j] = Math.max(66 + ((face * (120 + ((wave * 136) >> 8)) * 190) >> 16), gust(i - 4));
  }
  level.fill(0);
  for (let x = 0; x < W; x++) for (let v = 0; v < 2; v++) {
    if (v ? x * 128 < least : x * 128 > most) continue;
    const L = lit[v], N = len[v], I = inv[v], half = v << 15;
    let was = 0, y0 = 0, a0 = 0;
    for (let i = 0; i < NB; i += 2) { // down the quill, asking where the barb that starts there crosses this column
      const d = v ? x * 128 - X[i] : X[i] - x * 128;
      if (d < 0) { was = 0; continue; }
      const a = (d * I[i]) >> 16; // how far out, 1024ths of a side
      if (a > cut[i]) { was = 0; continue; }
      const q = a >> 3, y1 = (i - 4) * 128 - (((CLIMB[q] + (((CLIMB[q + 1] - CLIMB[q]) * (a & 7)) >> 3)) * climb) >> 10);
      if (was) {
        const lo = Math.min(y0, y1), hi = Math.max(y0, y1), part = PART[Math.min(1023, hi - lo)];
        for (let y = Math.max(0, (lo + 127) >> 7); y < H && y * 128 < hi; y++) {
          const t = ((y * 128 - y0) * part) >> 9, f = y1 < y0 ? -t : t; // 128ths of the way from the last answer to this one
          const g = ((((i - 6) * 128 + f * 2) * per) >> 10) + from - half, j = (g >> 16) - first, n = N[j];
          if (!n) continue;
          const u = ((a0 + (((a - a0) * f) >> 7)) * n) >> 18; // how far along its barb, 128ths
          if (u > 129) continue;
          const m = (Math.abs((g & 65535) - 32768) * THIN[u]) >> 16;
          if (m > 255) continue;
          const l = (((BODY[m] * TONE[u]) >> 8) * L[j]) >> 6, p = y * W + x;
          if (l > (level[p] >> 1)) level[p] = l * 2 + v;
        }
      }
      was = 1, y0 = y1, a0 = a;
    }
  }
  for (let y = 80; y < H; y++) { // the bare quill at the foot
    const q = X[y + 4], l = (y - 80) * 14;
    for (let x = Math.max(0, (q >> 7) - 1); x < Math.min(W, (q >> 7) + 3); x++) {
      const c = (Math.max(0, 168 - Math.abs(x * 128 - q)) * l) >> 7;
      if (c > (level[y * W + x] >> 1)) level[y * W + x] = c * 2 + 1;
    }
  }
  for (let p = 0; p < W * H; p++) if (level[p]) {
    const o = (level[p] & 1 ? two : one)[Math.min(1023, level[p] >> 1)];
    if (o) display.setPixel(p % W, p >> 6, o >> 16, (o >> 8) & 255, o & 255);
  }
}
