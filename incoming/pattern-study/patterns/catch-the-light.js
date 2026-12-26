// ===== Patternflow pattern =====
// Title:   Catch the Light
// Family:  light
// Fabric:  grooves
// Idea:    Fine grooves run side by side through the dark, round a shape that is never quite still, and two lamps stand far off on opposite sides. A groove shows only where it turns to face a lamp, so the light runs along it, goes out on the bend and comes back in the other colour.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 722; level lines of a slice through a gyroid (Alan Schoen, 1970), each lit by how squarely its slope faces one lamp or the other
// Round:   722
// ===============================
// @matrix 64x128
// @knobs Whorl=-1..1, Grooves=0..4, Sheen=-1..1, Hue=-1..1
// Buttons: K1 tap. A ring runs out from the middle, and every groove it passes lifts and catches the light.
// Knob 1: Whorl. How far the grooves curl, from long lines that only sway to whorls closed on themselves.
// Knob 2: Grooves. How many run side by side, from a few far apart to a fine comb.
// Knob 3: Sheen. How far round a bend the light holds, from short glints to grooves lit nearly all the way round.
// Knob 4: Hue. The two lamps, which turn together.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667, NW = 35, NH = 67; // microseconds, 60 ticks a second; the shape is worked out at every other LED, with two LEDs to spare on every side
const GO = [602000, 1003000, 2005000, 283000, 820000, 797000, 604000, 695000, 535000], FROM = [1200000000, 350000000, 2300000000, 500000000, 800000000, 300000000, 900000000, 700000000, 1300000000, 0]; // slow clocks, 4294967296ths of a turn in a tick, and where each starts: three for the shape, one for how it lies, one for where the lamps stand, four for where their light is, and the last carries the grooves along
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const SIN = new Int32Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) { const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v)); SIN[i] = q, SIN[i + 512] = -q; }
const sin = (a) => { const i = (a >> 6) & 1023; return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6); };
const PAIR = [ // what a level of light looks like going up, one lamp and then the other, for seven places of the last knob
  [[0x000000, 0x14144f, 0x2d3c9f, 0x5174c9, 0x8ebae1], [0x000000, 0x123c3f, 0x288679, 0x4ac0a5, 0x9ee8cd]],
  [[0x000000, 0x181556, 0x422f9e, 0x6d55c5, 0xa08ad8], [0x000000, 0x162953, 0x267797, 0x4cc2bd, 0xa4eadc]],
  [[0x000000, 0x2c1245, 0x6b3789, 0xa168b2, 0xce9dd1], [0x000000, 0x12365e, 0x256faf, 0x4daad6, 0x9fdaeb]],
  [[0x000000, 0x3a0f34, 0x852c63, 0xbe567b, 0xe097a6], [0x000000, 0x121c51, 0x294e96, 0x4888c6, 0x95c8e5]],
  [[0x000000, 0x471637, 0x9f2f61, 0xd16579, 0xe19f8e], [0x000000, 0x181556, 0x422f9e, 0x6d55c5, 0xa08ad8]],
  [[0x000000, 0x35133e, 0x902d57, 0xd16b51, 0xebc97f], [0x000000, 0x2b103d, 0x672a6e, 0x954e8b, 0xc98eb3]],
  [[0x000000, 0x46130d, 0xa64925, 0xde9f47, 0xefd783], [0x000000, 0x430b18, 0x9a2437, 0xcd5c4d, 0xe0a174]],
];
const HOW = [200, 310, 450, 610, 790]; // grooves to a unit of the shape, 256ths, for five places of the second knob
const ints = (n) => new Int32Array(n);
const LAST = 200, AWAY = ints(NW * NH); // ticks a ring lasts; how far from the middle of the panel, quarter LEDs
for (let j = 0, o = 0; j < NH; j++) for (let i = 0; i < NW; i++, o++) { const n = 64 * ((i - 17) * (i - 17) + (j - 33) * (j - 33)); let q = 0; while ((q + 1) * (q + 1) <= n) q++; AWAY[o] = q; }
const ROOT = ints(1024); // one over the root of 256 to 1023, 1048576ths
for (let i = 256, r = 65536; i < 1024; i++) { while (r * r * i > 1099511627776) r--; ROOT[i] = r; }
const ease = (u) => (u * u * (768 - 2 * u)) >> 16; // 0 to 256, slow at both ends
const SWELL = Int32Array.from({ length: 64 }, (_, i) => ease(256 - i * 4)); // across a ring, quarter LEDs from its crest
const EDGE = Int32Array.from({ length: 256 }, (_, i) => ease(clip(Math.floor(((256 - i) * 256) / 240), 0, 256))); // across a groove, from its middle to its edge
const THIN = Int32Array.from({ length: 48 }, (_, i) => Math.floor(8192 / (64 + i * 3))); // a groove is wider where it is brighter: 256ths of the way to its edge for every LED, by the light on it
const NEAR = Int32Array.from({ length: 1024 }, (_, i) => Math.floor(1512000 / (5000 + i * 32))); // how much of a lamp's light is left, by the square of the way from its middle, 32 LEDs squared at a time
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), ph: new Uint32Array(10), ring: ints(3).fill(999), next: 0, gain: 256, lit: 250, hue: -1000, sheen: -1000, node: ints(NW * NH), up: ints(W + 2), here: ints(W + 2), down: ints(W + 2), turn: ints(257), one: new Uint32Array(1024), two: new Uint32Array(1024) });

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
const dense = (k) => { const i = Math.min(3, k >> 8); return mix(HOW[i], HOW[i + 1], k - i * 256); };
function step(s) {
  const { k, ph } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  for (let i = 0; i < 9; i++) ph[i] += GO[i];
  for (let i = 0; i < 3; i++) if (s.ring[i] < 999) s.ring[i]++;
  const d = clip(Math.floor(56000 / Math.max(1, s.lit)), 256, 340) - s.gain; // when few grooves face a lamp, the lamps come up a little
  s.gain += d >> 6 || (d > 0 ? 1 : 0);
  ph[9] += dense(k[1]) * 10000; // the grooves move out from the middle of the shape
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 0 : -256, i === 1 ? 1024 : 256);
  if (s.first) {
    s.first = 0;
    for (let i = 0; i < 10; i++) s.ph[i] = FROM[i] + (Math.floor(Math.random() * 4294967296) >>> 6); // near the pose it opens best in, never quite the same
    s.k.set(s.want);
  }
  const tap = input && input.btnPressed;
  if (tap && tap[0]) s.ring[s.next] = 0, s.next = (s.next + 1) % 3;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
// The height of the shape at every other LED, 4096ths of the way from groove to groove.
function shape(s, how) {
  const { k, ph, node } = s, at = (i) => ph[i] >>> 16, q = Math.abs(k[0]);
  const zoom = k[0] < 0 ? mix(256, 256, q) : mix(256, 371, q), size = (161319 * zoom) >> 8, tall = (size * 205) >> 8; // 16777216ths of a turn to an LED, across and down
  const lean = 4381 + ((sin(at(3)) * 3130) >> 14), co = sin(lean + 16384), si = sin(lean);
  const ax = ((size >> 4) * co) >> 10, ay = -(((tall >> 4) * si) >> 10), bx = ((size >> 4) * si) >> 10, by = ((tall >> 4) * co) >> 10, cx = (size * 90) >> 8;
  const a = (ph[0] >>> 8) - 34 * ax - 66 * ay, b = (ph[1] >>> 8) - 34 * bx - 66 * by, c = (ph[2] >>> 8) - 34 * cx;
  const gain = ((k[0] < 0 ? mix(1024, 520, q) : 1024) * how) >> 8, run = ((k[0] < 0 ? mix(839, 4194, q) : mix(839, 0, q)) * how) >> 11; // how deep the shape is and how fast it climbs from left to right
  const w = [a + b, a - b, b + c, b - c, c + a, c - a], wx = [ax + bx, ax - bx, bx + cx, bx - cx, cx + ax, cx - ax], wy = [ay + by, ay - by, by, by, ay, -ay], move = ph[9] >>> 20;
  for (let j = 0, o = 0; j < NH; j++) for (let i = 0; i < NW; i++, o++) {
    let v = 0;
    for (let m = 0; m < 6; m++) v += sin(((w[m] + 2 * (i * wx[m] + j * wy[m])) >> 8) & 65535);
    node[o] = ((v * gain) >> 13) + (i - 17) * run + move;
  }
  for (const age of s.ring) if (age < LAST) { // a ring runs out from the middle and lifts the grooves as it passes
    const far = age * 2, high = (Math.min(24, age) * (LAST - age) * how) >> 8;
    for (let o = 0; o < NW * NH; o++) { const d = Math.abs(AWAY[o] - far); if (d < 64) node[o] += (SWELL[d] * high) >> 8; }
  }
}
const over = (a, b) => a + b - ((a * b + 128) >> 8); // two lights on one LED, which never pass white
// How bright an LED is, d 256ths of an LED from the middle of a groove with this much light on it.
const lit = (d, near, gain, fade) => { const light = Math.min(383, (near * gain) >> 8), e = (d * THIN[light >> 3]) >> 8; return e > 255 ? 0 : Math.min(1023, (EDGE[e] * light * fade) >> 14); };
export function draw(display, params) {
  const s = params.st, { k, node, turn, one, two } = s, at = (i) => sin(s.ph[i] >>> 16);
  const how = dense(k[1]), flat = (how * 190) >> 8, rise = Math.floor(1048576 / how); // how steep the shape has to be to carry a groove, and how soon after that it carries it whole
  shape(s, how);
  const calm = Math.max(0, -k[0]), face = mix(123, -60, calm); // long lines hardly lean to a lamp, so they catch it sooner
  if (s.sheen !== k[2] * 1024 + calm) {
    s.sheen = k[2] * 1024 + calm;
    const lo = k[2] < 0 ? mix(face, 740, -k[2]) : face - ((k[2] * 489 + ((k[2] * k[2] * 634) >> 8)) >> 8), hi = Math.min(1075, lo + 870); // how squarely a groove has to face a lamp to catch it at all, and to catch it all, 1024ths
    for (let i = 0; i < 257; i++) turn[i] = ease(clip(Math.floor(((i * 8 - 1024 - lo) * 256) / (hi - lo)), 0, 256));
  }
  if (s.hue !== k[3]) {
    s.hue = k[3];
    const u = Math.min(1535, (k[3] + 256) * 3), c = u >> 8;
    ramp(one, PAIR[c][0], PAIR[c + 1][0], u & 255), ramp(two, PAIR[c][1], PAIR[c + 1][1], u & 255);
  }
  const way = mix(14080, 16384, calm) + ((at(4) * 5700) >> 14), lx = sin(way + 16384) >> 4, ly = sin(way) >> 4; // which way the first lamp stands; the other stands opposite
  const px = 32 + ((at(5) * 26) >> 14), py = 40 + ((at(6) * 30) >> 14), qx = 32 - ((at(7) * 26) >> 14), qy = 88 - ((at(8) * 30) >> 14); // the middle of the light of each
  let { up, here, down } = s, sum = 0;
  const line = (to, v) => { // one row of LEDs, from -1 to W, out of the heights at every other one
    const j = (v + 2) >> 1, o = j * NW, p = v & 1 ? o + NW : o;
    for (let x = 0; x < W + 2; x++) { const i = (x + 1) >> 1, n = x & 1 ? i : i + 1; to[x] = (node[o + i] + node[p + i] + node[o + n] + node[p + n]) >> 2; }
  };
  line(up, -1), line(here, 0);
  for (let y = 0; y < H; y++) {
    line(down, y + 1);
    for (let x = 0; x < W; x++) {
      const u = here[x + 1], f = Math.abs(((u + 2048) & 4095) - 2048), gx = here[x + 2] - here[x], gy = down[x + 1] - up[x + 1];
      const p = Math.abs(gx), q = Math.abs(gy), steep = p > q ? p + ((q * 3) >> 3) : q + ((p * 3) >> 3);
      if (f * 3 > steep * 9 || steep <= flat) continue; // the dark between two grooves
      const g = gx * gx + gy * gy, e = (23 - Math.clz32(g)) & 30, r = ROOT[g >> e], d = (f * r) >> (11 + (e >> 1));
      const n = (((gx * lx + gy * ly) >> 8) * r) >> (12 + (e >> 1)), m = (clip(n, -1024, 1024) + 1024) >> 3;
      const a = turn[m], b = turn[256 - m], fade = Math.min(256, ((steep - flat) * rise) >> 12); // where the shape is nearly flat a groove is only a scrap, and goes out
      const la = a ? lit(d, (a * NEAR[Math.min(1023, ((x - px) * (x - px) + (y - py) * (y - py)) >> 5)]) >> 8, s.gain, fade) : 0;
      const lb = b ? lit(d, (b * NEAR[Math.min(1023, ((x - qx) * (x - qx) + (y - qy) * (y - qy)) >> 5)]) >> 8, s.gain, fade) : 0;
      const c = one[la], h = two[lb];
      sum += la + lb;
      const o = !h ? c : !c ? h : (over(c >> 16, h >> 16) << 16) | (over((c >> 8) & 255, (h >> 8) & 255) << 8) | over(c & 255, h & 255);
      if (o) display.setPixel(x, y, o >> 16, (o >> 8) & 255, o & 255);
    }
    const t = up; up = here, here = down, down = t;
  }
  s.lit = sum >> 13;
}
