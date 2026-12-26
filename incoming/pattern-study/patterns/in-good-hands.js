// ===== Patternflow pattern =====
// Title:   In Good Hands
// Family:  light
// Fabric:  shells
// Idea:    Curved shells lie one inside the next, and each is lit from a side of its own, so what shows is a crescent that cups the smaller one within it. It glows up to its rim and stops there. Every so often a new one opens in the middle, and all the others move out and turn a little to make room.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 722; level lines of a bent distance from one point, each filled from the dark up to its edge and lit from its own side
// Round:   722
// ===============================
// @matrix 64x128
// @knobs Fan=-1..1, Shells=0..4, Reach=-1..1, Hue=-1..1
// Buttons: K1 tap. Light runs out from the middle, and each shell it passes closes into a ring and opens again.
// Knob 1: Fan. How far each shell is turned from the one round it, from all cupped the same way to every other one facing back.
// Knob 2: Shells. How many there are, from two wide ones to a close set.
// Knob 3: Reach. How far round a shell the light goes, from a short touch to nearly the whole way.
// Knob 4: Hue. The two colours, which take turns.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667, LAST = 150; // microseconds, 60 ticks a second; ticks a tap lasts
const GO = [570000, 467000, 422000, 809000, 604000, 513000, 399000], FROM = [0, 683565276, 0, 0, 1367130551, 0, 1367130551]; // slow clocks, 4294967296ths of a turn in a tick, and where each starts: two for where the middle is, one for how the shells lie, two for how they bend, one for how far they fan out, and the last turns them all
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const SIN = new Int32Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) { const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v)); SIN[i] = q, SIN[i + 512] = -q; }
const sin = (a) => { const i = (a >> 6) & 1023; return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6); };
const PAIR = [ // what a level of light looks like going up, one lamp and then the other, for seven places of the last knob
  [[0x000000, 0x123c3f, 0x288679, 0x49c0a5, 0x9ee8cd], [0x000000, 0x14144f, 0x2d3c9f, 0x5174c9, 0x8ebae1]],
  [[0x000000, 0x162953, 0x267797, 0x4cc2bd, 0xa4eadc], [0x000000, 0x1e165b, 0x4934a3, 0x755cc8, 0xa691db]],
  [[0x000000, 0x301550, 0x6e3a91, 0x9b66b6, 0xc99cd6], [0x000000, 0x12365e, 0x256faf, 0x4daad6, 0x9fdaeb]],
  [[0x000000, 0x471637, 0x9f2f61, 0xd16579, 0xe3a692], [0x000000, 0x2e1553, 0x683995, 0x9363bb, 0xc19ad9]],
  [[0x000000, 0x46152f, 0xa43d50, 0xd5795a, 0xeac388], [0x000000, 0x321346, 0x73327e, 0xa55ba0, 0xd496c0]],
  [[0x000000, 0x46130d, 0xa64925, 0xde9f46, 0xefd783], [0x000000, 0x3a0f34, 0x852c63, 0xbe567b, 0xe097a6]],
  [[0x000000, 0x4a2211, 0xa8682d, 0xe4b653, 0xf2e295], [0x000000, 0x430b18, 0x9a2337, 0xcd5c4d, 0xe0a174]],
];
const MANY = [330, 520, 760, 1080, 1560]; // shells to a unit of the way out, 256ths, for five places of the second knob
const ints = (n) => new Int32Array(n);
const ROOT = ints(1024); // one over the root of 256 to 1023, 1048576ths
for (let i = 256, r = 65536; i < 1024; i++) { while (r * r * i > 1099511627776) r--; ROOT[i] = r; }
const ease = (u) => (u * u * (768 - 2 * u)) >> 16; // 0 to 256, slow at both ends
const FAR = ints(577), WAY = ints(1100); // how far off a place is, 2048ths of an LED, by the square of that in 128ths: 32 steps to every doubling from 8192 on. And how many shells lie between there and the middle if there is one to a unit, 16384ths, every quarter of an LED: fewer and fewer the further out
for (let n = 0, r = 0; n < 577; n++) { const v = (32 + (n & 31)) * 2 ** ((n >> 5) + 16); while ((r + 1) * (r + 1) <= v) r++; FAR[n] = r; }
for (let i = 0, sum = 0; i < 1100; i++) WAY[i] = sum >> 8, sum += Math.floor(8388608 / (161 + 2 * i));
const SHOW = [300, 268, 280, 246, 304, 272, 292, 250, 284, 262]; // how brightly each of ten shells in turn is lit, 256ths
const SWELL = Int32Array.from({ length: 64 }, (_, i) => ease(256 - i * 4)); // across the light a tap sends out, from its middle
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), ph: new Uint32Array(7), grow: 0, born: 0, lead: 0, reach: -1000, turn: ints(257), lx: ints(24), ly: ints(24), ring: ints(3).fill(999), next: 0, hue: -1000, up: ints(W + 2), here: ints(W + 2), down: ints(W + 2), ax: ints(W + 2), bx: ints(W + 2), cx: ints(W + 2), dim: ints(256), full: ints(256), one: new Uint32Array(1024), two: new Uint32Array(1024) });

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
// How a shell fills from the dark to its rim, 256ths, and p says how late: 0 evenly, and every 256 more squares it again.
function fill(C, p) {
  for (let i = 0; i < 256; i++) {
    let v = i * 257, n = p >> 8;
    while (n-- > 0) v = Math.floor((v * v) / 65536);
    C[i] = mix(v, Math.floor((v * v) / 65536), p & 255) >> 8;
  }
}
const five = (T, k) => { const i = Math.min(3, k >> 8); return mix(T[i], T[i + 1], k - i * 256); };
const three = (a, b, c, k) => (k < 0 ? mix(b, a, -k) : mix(b, c, k));
const fan = (s) => three(1500, 17700, 32768, s.k[0]) + ((sin(s.ph[5] >>> 16) * (256 - Math.abs(s.k[0]))) >> 9); // how far a shell is turned from the one round it, 65536ths of a turn
function step(s) {
  const { k, ph } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  for (let i = 0; i < 7; i++) ph[i] += GO[i];
  for (let i = 0; i < 3; i++) if (s.ring[i] < 999) s.ring[i]++;
  s.grow += 874;
  if (s.grow >= 1048576) s.grow -= 1048576, s.born = (s.born + 1) % 10, s.lead += fan(s); // every twenty seconds a new shell opens
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 0 : -256, i === 1 ? 1024 : 256);
  if (s.first) {
    s.first = 0;
    for (let i = 0; i < 7; i++) s.ph[i] = FROM[i] + (Math.floor(Math.random() * 4294967296) >>> 5); // near the pose it opens best in, never quite the same
    s.k.set(s.want);
  }
  const tap = input && input.btnPressed;
  if (tap && tap[0]) s.ring[s.next] = 0, s.next = (s.next + 1) % 3;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const s = params.st, { k, ax, bx, cx, dim, full, turn, lx, ly, one, two } = s, at = (i) => sin(s.ph[i] >>> 16);
  if (s.reach !== k[2]) {
    s.reach = k[2], fill(dim, three(560, 380, 280, k[2])), fill(full, three(200, 130, 30, k[2]));
    const lo = three(480, -760, -1700, k[2]), wide = three(480, 1620, 1700, k[2]);
    for (let i = 0; i < 257; i++) turn[i] = ease(clip(Math.floor(((i * 8 - 1024 - lo) * 256) / wide), 0, 256)); // how much light a rim takes, by how squarely it faces its lamp
  }
  if (s.hue !== k[3]) {
    s.hue = k[3];
    const u = Math.min(1535, (k[3] + 256) * 3), c = u >> 8;
    ramp(one, PAIR[c][0], PAIR[c + 1][0], u & 255), ramp(two, PAIR[c][1], PAIR[c + 1][1], u & 255);
  }
  const many = five(MANY, k[1]), move = s.grow >> 8, apart = fan(s), first = s.lead + s.ph[6] / 65536 | 0;
  const hx = 3328 + ((at(0) * 768) >> 14), hy = 11520 + ((at(1) * 1152) >> 14); // where the middle is, 128ths of an LED
  const lean = 2608 + ((at(2) * 4172) >> 14), si = (sin(lean) * 143) >> 8, co = (sin(lean + 16384) * 143) >> 8, p3 = s.ph[3] >>> 16, p4 = s.ph[4] >>> 16, s3 = sin(p3), s4 = sin(p4); // which way the shells stretch, and by how much
  for (let j = 0; j < 24; j++) { const w = first + (2 - j) * apart; lx[j] = sin(w + 16384) >> 4, ly[j] = sin(w) >> 4; } // which way each shell is lit from, the newest first
  for (let i = 0; i < W + 2; i++) { // the panel is bent a little before the distance is taken, and that bend is the same all down a column
    const x = (i - 1) * 128 - hx, y = ((sin(p4 + ((x * 614) >> 7)) - s4) * 1024) >> 14;
    ax[i] = x, bx[i] = y, cx[i] = (x * si - y * co) >> 14;
  }
  const line = (to, v) => { // how far out one row of LEDs is, from -1 to W, 4096ths of a shell
    const y = v * 128 - hy, x = ((sin(p3 + ((y * 549) >> 7)) - s3) * 1024) >> 14, c = (x * si - y * co) >> 14;
    for (let i = 0; i < W + 2; i++) {
      const a = ax[i] + x, b = bx[i] + y, d = Math.max(8192, a * a + b * b), e = 31 - Math.clz32(d), n = (e - 13) * 32 + ((d >> (e - 5)) & 31);
      const r = clip(((FAR[n] + (((FAR[n + 1] - FAR[n]) * ((d >> (e - 13)) & 255)) >> 8)) >> 4) - cx[i] - c, 0, 35167), m = r >> 5; // a shell reaches further out on the side it stretches to
      to[i] = ((WAY[m] + (((WAY[m + 1] - WAY[m]) * (r & 31)) >> 5)) * many) >> 10;
    }
  };
  let { up, here, down } = s;
  line(up, -1), line(here, 0);
  for (let y = 0; y < H; y++) {
    line(down, y + 1);
    for (let x = 0; x < W; x++) {
      const u = here[x + 1], n = (u - move + 4096) >> 12, f = (u - move) & 4095, v = f >> 4;
      let glow = 0;
      for (const age of s.ring) if (age < LAST) { const d = Math.abs(u - ((age * many) >> 5)) >> 5; if (d < 64) glow = Math.max(glow, (SWELL[d] * Math.min(256, (LAST - age) * 5)) >> 8); }
      if (!full[v] && !glow) continue; // the dark a shell begins in
      const gx = here[x + 2] - here[x], gy = down[x + 1] - up[x + 1], g = gx * gx + gy * gy;
      if (g < 256) continue;
      const e = (23 - Math.clz32(g)) & 30, r = ROOT[g >> e];
      const lit = Math.max(turn[(clip((((gx * lx[n] + gy * ly[n]) >> 8) * r) >> (12 + (e >> 1)), -1024, 1024) + 1024) >> 3], glow);
      if (!lit) continue;
      const rim = Math.min(256, ((((4096 - f) * r) >> (8 + (e >> 1))) * 465) >> 12), young = u < 3686 ? ease(clip(((u - 205) * 19) >> 8, 0, 256)) : 256; // the last LED of a shell is only partly covered, and a shell opens slowly
      const l = (((mix(dim[v], full[v], lit) * rim) >> 8) * ((lit * young) >> 8)) >> 6, at = (s.born - n + 30) % 10;
      const o = (at & 1 ? two : one)[Math.min(1023, (l * SHOW[at]) >> 8)];
      if (o) display.setPixel(x, y, o >> 16, (o >> 8) & 255, o & 255);
    }
    const t = up; up = here, here = down, down = t;
  }
}
