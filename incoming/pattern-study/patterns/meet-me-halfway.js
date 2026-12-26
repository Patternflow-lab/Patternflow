// ===== Patternflow pattern =====
// Title:   Meet Me Halfway
// Family:  sim
// Fabric:  smoke
// Idea:    Coloured smoke blows in from beyond the two sides of the panel. Where one stream meets another they lean on each other without mixing, with a thin dark line between them, and roll away around the empty places.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Jos Stam, Stable Fluids (1999), in whole numbers; the pressure by successive over-relaxation (David Young, 1950); John Steinhoff and David Underhill's vorticity confinement (1994). The two kinds of smoke on one air, pattern round 724
// Round:   724
// ===============================
// @matrix 64x128
// @knobs Side=-1..1, Pairs=1..2.5, Body=-1..1, Hue=-1..1
// Buttons: K1 tap blows a puff down every stream at once.
// Knob 1: Side. Where the two kinds of smoke meet: the right one pushes the left one back to its edge, or the left one pushes the right one back.
// Knob 2: Pairs. How many streams there are, one from each side at the least, and at the most two from each and one more, all of them thinner.
// Knob 3: Body. How much smoke there is in a stream, from a thin ribbon to a broad cloud.
// Knob 4: Hue. The two colours of smoke, which turn together.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 33333; // microseconds, 30 ticks a second; two of them carry the air and the smoke on by one step
const M = 3, NX = 34 + 2 * M, NY = 66, NN = NX * NY; // the air, a cell to two LEDs, three cells wider than the panel on each side, with one more all round
const DY = 130, ND = NX * DY; // the smoke, as wide a place as the air's but only an LED high, since most of it lies along the streams
const LANES = 0x07ff07ff; // two kinds of smoke in one number, 11 bits each: from the left above, from the right below
const NS = 5; // streams at the most: left, right, left, right, left
const HIGH = [37, 28, 10, 56, 62]; // where they come in, in cells from the top
const RATE = [5970000, 7750000, 6670000, 7260000, 5480000, 8400000, 10070000, 9150000, 8070000, 9530000, 1800000, 2200000, 2600000, 1400000, 2000000]; // how fast each one's place, aim and strength go round, 4294967296ths of a turn in a step
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const SIN = new Int32Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) { const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v)); SIN[i] = q, SIN[i + 512] = -q; }
const sin = (a) => { const i = (a >> 6) & 1023; return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6); };
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const BELL = Int32Array.from({ length: 64 }, (_, i) => { const t = 256 - ((i * i) >> 3); return t > 0 ? (t * t) >> 8 : 0; }); // a soft bump, by 45ths of its reach, 256ths
const REC = Int32Array.from({ length: 512 }, (_, i) => Math.floor(1048576 / (i * 32 + 64)));
const LAMP = Int32Array.from({ length: W / 2 + 2 }, (_, i) => { const x = clip(i < 17 ? 2 * i - 2 : 65 - 2 * i, 0, 18); return 62 + ((x * x * (54 - 2 * x) * 312) >> 14); }); // the light falls some way in and goes down towards the two sides, for each place across, 256ths
const LEFT = [ // what a depth of smoke looks like going up, for five places of the last knob
  [0x000000, 0x0e2e29, 0x276d5a, 0x58b18e, 0xcde8c1], // sea green
  [0x000000, 0x0d2c2b, 0x256d60, 0x53b093, 0xcce8c4], // jade
  [0x000000, 0x0d2b31, 0x246e66, 0x4db097, 0xc8e8c8], // green teal
  [0x000000, 0x11263e, 0x245c7c, 0x469ab5, 0xbee0de], // lagoon
  [0x000000, 0x12203d, 0x2a4d7c, 0x598ab9, 0xbfd5e6], // blue
], RIGHT = [
  [0x000000, 0x3d2011, 0x93582c, 0xd7ab5c, 0xf5e7b6], // copper and gold
  [0x000000, 0x3b1a15, 0x92482f, 0xd19164, 0xf2dab0], // ember
  [0x000000, 0x36131a, 0x7e393e, 0xc37967, 0xeecca9], // garnet
  [0x000000, 0x2e132e, 0x723959, 0xc07487, 0xedc3bc], // dusk rose
  [0x000000, 0x1e1439, 0x4f427b, 0x9583bf, 0xd8c9ee], // lilac
];
const ints = (n) => new Int32Array(n);
const newState = () => ({ acc: 0, first: 1, half: 0, n: 0, puff: 0, swing: 0, gone: 0, hue: -1000, k: ints(4), want: ints(4), u: ints(NN), v: ints(NN), u2: ints(NN), v2: ints(NN), w: ints(NN), p: ints(NN), was: new Uint32Array(ND), now: new Uint32Array(ND), next: new Uint32Array(ND), ph: new Uint32Array(NS * 3), on: ints(NS), open: ints(NS), gust: ints(NS), rows: [new Uint32Array(W / 2 + 2), new Uint32Array(W / 2 + 2), new Uint32Array(W / 2 + 2)], dim: ints(W / 2 + 2), one: new Uint32Array(1024), two: new Uint32Array(1024) });

// The colours of 1024 depths of smoke, t 256ths of the way from A to B.
function ramp(C, A, B, t) {
  for (let i = 0; i < 1024; i++) {
    const n = i >> 8, f = i & 255;
    let c = 0, top = 0;
    for (let b = 16; b >= 0; b -= 8) {
      const v = mix(mix((A[n] >> b) & 255, (A[n + 1] >> b) & 255, f), mix((B[n] >> b) & 255, (B[n + 1] >> b) & 255, f), t);
      c = (c << 8) | v, top = Math.max(top, v);
    }
    C[i] = top > 14 ? c : 0; // under what the panel shows
  }
}

// The air carries the smoke, which thins as it goes: half the panel's rows from y0 on. A place looks back by a slightly different part of an LED every step, so that rounding never piles up into lines.
function carry(s, y0) {
  const { u, v, now: a, next: b, gone } = s, dith = hash(s.n) & 127, fine = 64 - dith, drift = s.k[0] * 4 + s.swing - fine;
  for (let y = y0; y < y0 + H / 2; y++) {
    const q = (y - 1) & 1 ? NX : 0;
    for (let x = 1, m = y * NX + 1, n = (((y - 1) >> 1) + 1) * NX + 1; x < NX - 1; x++, m++, n++) {
      const bx = clip((x << 12) - ((u[n] + u[n + q]) >> 1) - drift, 4096, (NX - 2) * 4096), by = clip((y << 12) - (v[n] + v[n + q]) + fine, 4096, (DY - 2) * 4096), i = (by >> 12) * NX + (bx >> 12), f = (bx & 4095) >> 7, g = (by & 4095) >> 7;
      const t = ((Math.imul(a[i], 32 - f) + Math.imul(a[i + 1], f) + 0x00100010) >>> 5) & LANES, e = ((Math.imul(a[i + NX], 32 - f) + Math.imul(a[i + NX + 1], f) + 0x00100010) >>> 5) & LANES, z = ((Math.imul(t, 32 - g) + Math.imul(e, g) + 0x00080008) >>> 5) & LANES;
      b[m] = gone ? z - ((z >>> 4) & 0x007f007f) : z - ((z >>> 6) & 0x001f001f);
    }
  }
}

// The first half of a step: what pushes the air. The first knob leans on all of it, and hard for a moment while it turns.
function blow(s) {
  const { k, u, v, u2, v2, w, ph } = s;
  s.n++;
  s.swing += ((s.want[0] - k[0]) >> 1) * 24 - Math.trunc(s.swing / 8);
  for (let i = 0; i < 4; i++) { const e = s.want[i] - k[i]; k[i] += e >> 1 || (e > 0 ? 1 : 0); }
  for (let i = 0; i < NS * 3; i++) ph[i] += RATE[i];
  s.puff -= (s.puff >> 3) + (s.puff > 0 ? 1 : 0);
  carry(s, 1);
  const at = (i) => sin(ph[i] >>> 16), reach = 1280 - ((Math.max(0, k[2]) * 200 - Math.max(0, k[1] - 512) * 700) >> 8);
  // The air carries itself: each cell looks back up the wind, u and v in 4096ths of a cell a step.
  for (let y = 1; y < NY - 1; y++) for (let x = 1, n = y * NX + 1; x < NX - 1; x++, n++) {
    const bx = clip((x << 12) - u[n], 2048, (NX - 2) * 4096 + 2047), by = clip((y << 12) - v[n], 2048, (NY - 2) * 4096 + 2047), i = (by >> 12) * NX + (bx >> 12), f = (bx & 4095) >> 4, g = (by & 4095) >> 4;
    let a = u[i] + (((u[i + 1] - u[i]) * f + 128) >> 8), b = u[i + NX] + (((u[i + NX + 1] - u[i + NX]) * f + 128) >> 8);
    u2[n] = a + (((b - a) * g + 128) >> 8);
    a = v[i] + (((v[i + 1] - v[i]) * f + 128) >> 8), b = v[i + NX] + (((v[i + NX + 1] - v[i + NX]) * f + 128) >> 8);
    v2[n] = a + (((b - a) * g + 128) >> 8);
  }
  // The streams blow in at the two far sides, each wandering up and down, turning its aim and drawing breath.
  s.gone = 0;
  for (let j = 0; j < NS; j++) {
    const open = clip(s.want[1] * 2 - j * 256, 0, 256); // 256ths of a stream
    s.gust[j] += (Math.max(0, open - s.open[j]) << 5) - (s.gust[j] >> 3), s.open[j] = open; // one that has just opened comes in fast
    if (open < 8 && s.on[j] > 8) s.gone = 1;
    s.on[j] += (((open * clip(225 + ((at(j + 2 * NS) * 60) >> 14), 180, 256)) >> 8) - s.on[j]) >> 2;
    if (s.on[j] < 8) continue;
    const left = !(j & 1), cy = HIGH[j] * 256 + ((at(j) * 2400) >> 14), aim = (at(j + NS) * 840) >> 14, push = 6000 + (left ? k[0] : -k[0]) * 2 + s.puff + s.gust[j];
    for (let y = Math.max(1, (cy >> 8) - 14); y <= Math.min(NY - 2, (cy >> 8) + 14); y++) for (let c = 0; c < 4; c++) {
      const n = y * NX + (left ? 1 + c : NX - 2 - c), e = (BELL[Math.min(63, (Math.abs(y * 256 - cy) * reach) >> 16)] * (4 - c) * s.on[j]) >> 10;
      u2[n] += (((left ? push : -push) - u2[n]) * e) >> 9, v2[n] += ((aim - v2[n]) * e) >> 9;
    }
  }
  // What turns is helped to go on turning.
  for (let y = 1; y < NY - 1; y++) for (let x = 1, n = y * NX + 1; x < NX - 1; x++, n++) w[n] = (v2[n + 1] - v2[n - 1] - u2[n + NX] + u2[n - NX]) >> 2;
  for (let y = 2; y < NY - 2; y++) for (let x = 2, n = y * NX + 2; x < NX - 2; x++, n++) {
    const gx = Math.abs(w[n + 1]) - Math.abs(w[n - 1]), gy = Math.abs(w[n + NX]) - Math.abs(w[n - NX]), r = REC[Math.min(511, (Math.abs(gx) + Math.abs(gy)) >> 5)], f = (w[n] * 50) >> 9;
    u2[n] += (((gy * r) >> 10) * f) >> 10, v2[n] -= (((gx * r) >> 10) * f) >> 10;
  }
}

// The second half: how thick the air is, and what it cannot do.
function settle(s) {
  const { k, u, v, u2, v2, w, p, ph } = s, thick = 120, wide = 560 - ((k[2] * (k[2] < 0 ? 640 : 90) - Math.max(0, k[1] - 512) * 400) >> 8);
  carry(s, 1 + H / 2);
  // Thick air drags its neighbours along.
  for (let y = 1; y < NY - 1; y++) for (let x = 1, n = y * NX + 1; x < NX - 1; x++, n++) {
    u2[n] += ((((u2[n - 1] + u2[n + 1] + u2[n - NX] + u2[n + NX]) >> 2) - u2[n]) * thick) >> 8;
    v2[n] += ((((v2[n - 1] + v2[n + 1] + v2[n - NX] + v2[n + NX]) >> 2) - v2[n]) * thick) >> 8;
  }
  // No air is made and none is lost: where more comes into a cell than leaves it, the pressure grows until it does not.
  for (let y = 1; y < NY - 1; y++) for (let x = 1, n = y * NX + 1; x < NX - 1; x++, n++) w[n] = (u2[n + 1] - u2[n - 1] + v2[n + NX] - v2[n - NX]) >> 1;
  for (let i = 0; i < 8; i++) for (let y = 1; y < NY - 1; y++) for (let x = 1 + ((y + i) & 1), n = y * NX + x; x < NX - 1; x += 2, n += 2) p[n] += ((p[n - 1] + p[n + 1] + p[n - NX] + p[n + NX] - w[n] - 4 * p[n]) * 27 + 32) >> 6; // the white squares, then the black
  for (let y = 1; y < NY - 1; y++) for (let x = 1, n = y * NX + 1; x < NX - 1; x++, n++) u2[n] -= (p[n + 1] - p[n - 1]) >> 1, v2[n] -= (p[n + NX] - p[n - NX]) >> 1;
  s.u = u2, s.v = v2, s.u2 = u, s.v2 = v;
  // And more smoke comes in, out of sight.
  const b = s.next;
  for (let j = 0; j < NS; j++) if (s.on[j] >= 8) {
    const left = !(j & 1), cy = HIGH[j] * 512 + ((sin(ph[j] >>> 16) * 4800) >> 14);
    for (let y = Math.max(1, (cy >> 8) - 32); y <= Math.min(H, (cy >> 8) + 32); y++) for (let c = 0; c < 3; c++) {
      const m = y * NX + (left ? 1 + c : NX - 2 - c), e = (BELL[Math.min(63, (Math.abs(y * 256 - cy) * wide) >> 16)] * s.on[j]) >> 5, z = left ? b[m] >>> 16 : b[m] & 2047, t = z + ((Math.max(0, e - z) * (3 - c)) >> 2); // densest along the middle of the stream
      b[m] = left ? ((t << 16) | (b[m] & 2047)) >>> 0 : ((b[m] & 0x07ff0000) | t) >>> 0;
    }
  }
  s.next = s.was, s.was = s.now, s.now = b;
}

const step = (s) => ((s.half ^= 1) ? blow(s) : settle(s));

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  s.want[0] = clip(Math.floor(kv[0] * 256 + 0.5), -256, 256), s.want[1] = clip(Math.floor(kv[1] * 256 + 0.5), 256, 640), s.want[2] = clip(Math.floor(kv[2] * 256 + 0.5), -256, 256), s.want[3] = clip(Math.floor(kv[3] * 256 + 0.5), -256, 256);
  if (s.first) {
    s.first = 0;
    const seed = Math.floor(Math.random() * 4294967296) | 0;
    for (let i = 0; i < NS * 3; i++) s.ph[i] = i > 1 ? hash(seed + i + Math.floor(i / NS)) : (i ? 200000000 : 2350000000) + (hash(seed + i) >>> 3); // it starts with the middle two coming at each other
    s.k.set(s.want);
    for (let i = 0; i < 240; i++) step(s); // eight seconds, until the smoke has crossed the panel
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.puff = 14000;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

const over = (a, b) => a + b - ((a * b + 128) >> 8); // two lights on one LED, which never pass white
// How brightly a depth h of smoke shines, where g is the depth two LEDs up and to the left of it, which is where the light comes from. What lies under cut stays dark.
const lit = (h, g, cut, lamp) => Math.min(1023, (Math.max(0, ((h * clip(256 + ((h - g) >> 2), 170, 400)) >> 8) - cut) * lamp) >> 8);

export function draw(display, params) {
  const s = params.st, { one, two, rows, dim } = s, a = s.was, b = s.now, f = Math.min(32, ((s.half * TICK + s.acc) * 63) >> 17); // how far it has come from the step before to this one, 32nds
  if (s.hue !== s.k[3]) {
    s.hue = s.k[3];
    const t = Math.min(1023, (s.k[3] + 256) * 2), c = t >> 8;
    ramp(one, LEFT[c], LEFT[c + 1], t & 255), ramp(two, RIGHT[c], RIGHT[c + 1], t & 255);
  }
  // A thin ribbon is only the dense middle of the smoke, and it burns brighter; a broad cloud shows nearly all of it.
  const body = s.k[2], cut = 300 - ((body * (body < 0 ? 340 : 60)) >> 8), gain = 256 - ((body * (body < 0 ? 140 : 40)) >> 8);
  for (let i = 0; i < W / 2 + 2; i++) dim[i] = (LAMP[i] * gain) >> 8;
  for (let v = 0; v < H; v++) {
    const R = rows[v % 3], Q = v > 1 ? rows[(v + 1) % 3] : R; // this row and the one two above it
    for (let i = 0, m = (v + 1) * NX + M; i < W / 2 + 2; i++, m++) R[i] = ((Math.imul(a[m], 32 - f) + Math.imul(b[m], f) + 0x00100010) >>> 5) & LANES;
    let from = 0, to = 0; // the light of both kinds at one place of the smoke and at the next
    for (let u = -2; u < W; u += 2) {
      const i = (u >> 1) + 2, z = R[i], g = Q[i - 1];
      from = to, to = (lit(z >>> 16, g >>> 16, cut, dim[i]) << 16) | lit(z & 2047, g & 2047, cut, dim[i]);
      if (u < 0 || !(from | to)) continue;
      for (let c = 0; c < 2; c++) {
        const l = c ? (from + to) >> 1 : from, p = one[(l >> 16) & 1023], q = two[l & 1023];
        const k = !q ? p : !p ? q : (over(p >> 16, q >> 16) << 16) | (over((p >> 8) & 255, (q >> 8) & 255) << 8) | over(p & 255, q & 255);
        if (k) display.setPixel(u + c, v, k >> 16, (k >> 8) & 255, k & 255);
      }
    }
  }
}
