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
// @knobs Lift=-1..1, Pairs=1..3, Curl=0..1, Hue=-1..1
// Buttons: K1 tap blows a puff down every stream at once.
// Knob 1: Lift. The smoke is heavy and pours down, or light and climbs.
// Knob 2: Pairs. How many streams there are, one from each side at the least and three at the most.
// Knob 3: Curl. The air is thick and the smoke lies smooth, or it is thin and the edges break into curls.
// Knob 4: Hue. The two colours of smoke, which turn together.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 33333; // microseconds, 30 ticks a second
const M = 7, NX = 34 + 2 * M, NY = 66, NN = NX * NY; // the air, a cell to two LEDs, seven cells wider than the panel on each side, with one more all round
const DX = 66 + 4 * M, DY = 130; // the smoke, a place to an LED, with one more all round
const LANES = 0x07ff07ff; // two kinds of smoke in one number, 11 bits each: from the left above, from the right below
const NS = 6; // streams at the most: left, right, left, right
const HIGH = [37, 28, 10, 56, 62, 3]; // where they come in, in cells from the top
const RATE = [2210000, 2870000, 2470000, 2690000, 2030000, 2570000, 3110000, 3730000, 3390000, 2990000, 3530000, 3230000, 900000, 1100000, 1300000, 700000, 1000000, 800000]; // how fast each one's place, aim and strength go round, 4294967296ths of a turn in a tick
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const SIN = new Int32Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) { const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v)); SIN[i] = q, SIN[i + 512] = -q; }
const sin = (a) => { const i = (a >> 6) & 1023; return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6); };
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const BELL = Int32Array.from({ length: 64 }, (_, i) => { const t = 256 - ((i * i) >> 3); return t > 0 ? (t * t) >> 8 : 0; }); // a soft bump, by 45ths of its reach, 256ths
const REC = Int32Array.from({ length: 512 }, (_, i) => Math.floor(1048576 / (i * 32 + 64)));
const LEFT = [ // what a depth of smoke looks like going up, for five places of the last knob
  [0x000000, 0x0e2e29, 0x276d5a, 0x58b18e, 0xe1f1d2], // sea green
  [0x000000, 0x0d2b31, 0x246e66, 0x4db097, 0xdff0d4], // green teal
  [0x000000, 0x0c272f, 0x226e73, 0x45afa3, 0xdeefd6], // teal
  [0x000000, 0x11263e, 0x245c7c, 0x469ab5, 0xd8ece4], // lagoon
  [0x000000, 0x112045, 0x284d83, 0x4b88c1, 0xd5e9ee], // blue
], RIGHT = [
  [0x000000, 0x3b1a12, 0x914e2e, 0xd6a45f, 0xf8efc7], // copper and gold
  [0x000000, 0x36131a, 0x7b393e, 0xc27f69, 0xf4dec3], // garnet
  [0x000000, 0x15103a, 0x342f83, 0x706bc4, 0xdbd3f0], // indigo
  [0x000000, 0x2e132e, 0x723959, 0xc07487, 0xf2d5cd], // dusk rose
  [0x000000, 0x3a1714, 0x8e423d, 0xd48572, 0xf4dec8], // coral
];
const ints = (n) => new Int32Array(n);
const newState = () => ({ acc: 0, first: 1, n: 0, puff: 0, hue: -1000, k: ints(4), want: ints(4), u: ints(NN), v: ints(NN), u2: ints(NN), v2: ints(NN), w: ints(NN), p: ints(NN), s: new Uint32Array(DX * DY), s2: new Uint32Array(DX * DY), ph: new Uint32Array(NS * 3), on: ints(NS), was: ints(NS), gust: ints(NS), one: new Uint32Array(1024), two: new Uint32Array(1024) });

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

function step(s) {
  const { k, u, v, u2, v2, w, p, ph } = s;
  s.n++;
  const jolt = Math.abs(s.want[2] - k[2]);
  for (let i = 0; i < 4; i++) { const e = s.want[i] - k[i]; k[i] += e >> 2 || (e > 0 ? 1 : 0); }
  for (let i = 0; i < NS * 3; i++) ph[i] += RATE[i];
  s.puff -= (s.puff >> 4) + (s.puff > 0 ? 1 : 0);
  const at = (i) => sin(ph[i] >>> 16), lift = k[0], curl = 30 + ((k[2] * 120) >> 8), thick = 70 - ((k[2] * 70) >> 8);
  // The air carries itself: each cell looks back up the wind, u and v in 4096ths of a cell a tick.
  for (let y = 1; y < NY - 1; y++) for (let x = 1, n = y * NX + 1; x < NX - 1; x++, n++) {
    const bx = clip((x << 12) - u[n], 2048, (NX - 2) * 4096 + 2047), by = clip((y << 12) - v[n], 2048, (NY - 2) * 4096 + 2047), i = (by >> 12) * NX + (bx >> 12), f = (bx & 4095) >> 4, g = (by & 4095) >> 4;
    let a = u[i] + (((u[i + 1] - u[i]) * f + 128) >> 8), b = u[i + NX] + (((u[i + NX + 1] - u[i + NX]) * f + 128) >> 8);
    u2[n] = a + (((b - a) * g + 128) >> 8);
    a = v[i] + (((v[i + 1] - v[i]) * f + 128) >> 8), b = v[i + NX] + (((v[i + NX + 1] - v[i + NX]) * f + 128) >> 8);
    v2[n] = a + (((b - a) * g + 128) >> 8);
  }
  // The streams blow in at the two far sides, each wandering up and down, turning its aim and drawing breath.
  let gone = 0;
  for (let j = 0; j < NS; j++) {
    const open = clip(s.want[1] * 2 - j * 256, 0, 256); // 256ths of a stream
    s.gust[j] += (Math.max(0, open - s.was[j]) << 4) - (s.gust[j] >> 4), s.was[j] = open; // one that has just opened comes in fast
    if (open < 8 && s.on[j] > 8) gone = 1;
    s.on[j] += (((open * clip(190 + ((at(j + 12) * 130) >> 14), 60, 256)) >> 8) - s.on[j]) >> 3;
    if (s.on[j] < 8) continue;
    const left = !(j & 1), cy = HIGH[j] * 256 + ((at(j) * 2400) >> 14), aim = ((at(j + 6) * 420) >> 14) - lift, push = 3000 + s.puff + s.gust[j];
    for (let y = Math.max(1, (cy >> 8) - 7); y <= Math.min(NY - 2, (cy >> 8) + 7); y++) for (let c = 0; c < 5; c++) {
      const n = y * NX + (left ? 1 + c : NX - 2 - c), e = (BELL[Math.min(63, (Math.abs(y * 256 - cy) * 1646) >> 16)] * (5 - c) * s.on[j]) >> 11;
      u2[n] += (((left ? push : -push) - u2[n]) * e) >> 9, v2[n] += ((aim - v2[n]) * e) >> 9;
    }
  }
  // What turns is helped to go on turning.
  for (let y = 1; y < NY - 1; y++) for (let x = 1, n = y * NX + 1; x < NX - 1; x++, n++) w[n] = (v2[n + 1] - v2[n - 1] - u2[n + NX] + u2[n - NX]) >> 1;
  for (let y = 2; y < NY - 2; y++) for (let x = 2, n = y * NX + 2; x < NX - 2; x++, n++) {
    const gx = Math.abs(w[n + 1]) - Math.abs(w[n - 1]), gy = Math.abs(w[n + NX]) - Math.abs(w[n - NX]), r = REC[Math.min(511, (Math.abs(gx) + Math.abs(gy)) >> 5)], f = (w[n] * curl) >> 10;
    u2[n] += (((gy * r) >> 10) * f) >> 10, v2[n] -= (((gx * r) >> 10) * f) >> 10;
  }
  // Thick air drags its neighbours along.
  if (thick) for (let y = 1; y < NY - 1; y++) for (let x = 1, n = y * NX + 1; x < NX - 1; x++, n++) {
    u2[n] += ((((u2[n - 1] + u2[n + 1] + u2[n - NX] + u2[n + NX]) >> 2) - u2[n]) * thick) >> 8;
    v2[n] += ((((v2[n - 1] + v2[n + 1] + v2[n - NX] + v2[n + NX]) >> 2) - v2[n]) * thick) >> 8;
  }
  // The third knob, while it turns, stirs the air everywhere.
  if (jolt > 3) for (let y = 1; y < NY - 1; y++) for (let x = 1, n = y * NX + 1; x < NX - 1; x++, n++) {
    u2[n] += (sin((y * 9100 + x * 2300 + s.n * 1700) & 65535) * jolt) >> 12, v2[n] += (sin((x * 9700 - y * 2900 + s.n * 1300) & 65535) * jolt) >> 12;
  }
  // No air is made and none is lost: where more comes into a cell than leaves it, the pressure grows until it does not.
  for (let y = 1; y < NY - 1; y++) for (let x = 1, n = y * NX + 1; x < NX - 1; x++, n++) w[n] = (u2[n + 1] - u2[n - 1] + v2[n + NX] - v2[n - NX]) >> 1;
  for (let i = 0; i < 10; i++) for (let y = 1; y < NY - 1; y++) for (let x = 1, n = y * NX + 1; x < NX - 1; x++, n++) p[n] += ((p[n - 1] + p[n + 1] + p[n - NX] + p[n + NX] - w[n] - 4 * p[n]) * 27 + 32) >> 6;
  for (let y = 1; y < NY - 1; y++) for (let x = 1, n = y * NX + 1; x < NX - 1; x++, n++) u2[n] -= (p[n + 1] - p[n - 1]) >> 1, v2[n] -= (p[n + NX] - p[n - NX]) >> 1;
  s.u = u2, s.v = v2, s.u2 = u, s.v2 = v;
  // The air carries the smoke, which thins as it goes. A place looks back by a slightly different part of an LED every tick, so that rounding never piles up into lines.
  const a = s.s, b = s.s2, dith = hash(s.n) & 127, rise = lift * 4 + 64 - dith;
  for (let y = 1; y <= H; y++) {
    const q = (y - 1) & 1 ? NX : 0;
    for (let x = 1, m = y * DX + 1; x <= DX - 2; x++, m++) {
      const n = (((y - 1) >> 1) + 1) * NX + ((x - 1) >> 1) + 1, r = n + ((x - 1) & 1), du = (u2[n] + u2[r] + u2[n + q] + u2[r + q]) >> 1, dv = (v2[n] + v2[r] + v2[n + q] + v2[r + q]) >> 1; // 4096ths of an LED
      const bx = clip((x << 12) - du + 64 - dith, 0, (DX - 1) * 4096 - 1), by = clip((y << 12) - dv + rise, 0, (DY - 1) * 4096 - 1), i = (by >> 12) * DX + (bx >> 12), f = (bx & 4095) >> 7, g = (by & 4095) >> 7;
      const t = ((Math.imul(a[i], 32 - f) + Math.imul(a[i + 1], f) + 0x00100010) >>> 5) & LANES, e = ((Math.imul(a[i + DX], 32 - f) + Math.imul(a[i + DX + 1], f) + 0x00100010) >>> 5) & LANES, z = ((Math.imul(t, 32 - g) + Math.imul(e, g) + 0x00080008) >>> 5) & LANES;
      b[m] = gone ? z - ((z >>> 5) & 0x003f003f) : z - ((z >>> 7) & 0x000f000f);
    }
  }
  // And more of it comes in, out of sight.
  for (let j = 0; j < NS; j++) if (s.on[j] >= 8) {
    const left = !(j & 1), cy = HIGH[j] * 512 + ((at(j) * 4800) >> 14);
    for (let y = Math.max(1, (cy >> 8) - 14); y <= Math.min(H, (cy >> 8) + 14); y++) for (let c = 0; c < 6; c++) {
      const m = y * DX + (left ? 1 + c : DX - 2 - c), e = (BELL[Math.min(63, (Math.abs(y * 256 - cy) * 823) >> 16)] * (6 - c) * s.on[j]) >> 11, z = left ? b[m] >>> 16 : b[m] & 2047, t = z + (((2047 - z) * e) >> 9);
      b[m] = left ? ((t << 16) | (b[m] & 2047)) >>> 0 : ((b[m] & 0x07ff0000) | t) >>> 0;
    }
  }
  s.s = b, s.s2 = a;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  s.want[0] = clip(Math.floor(kv[0] * 256 + 0.5), -256, 256), s.want[1] = clip(Math.floor(kv[1] * 256 + 0.5), 256, 768), s.want[2] = clip(Math.floor(kv[2] * 256 + 0.5), 0, 256), s.want[3] = clip(Math.floor(kv[3] * 256 + 0.5), -256, 256);
  if (s.first) {
    s.first = 0;
    const seed = Math.floor(Math.random() * 4294967296) | 0;
    for (let i = 0; i < NS * 3; i++) s.ph[i] = hash(seed + i);
    s.k.set(s.want);
    for (let i = 0; i < 240; i++) step(s); // eight seconds, until the smoke has crossed the panel
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.puff = 4000;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

const over = (a, b) => a + b - ((a * b + 128) >> 8); // two lights on one LED, which never pass white
// How brightly a depth h of smoke shines, where g is the depth two LEDs up and to the left of it, which is where the light comes from.
const lit = (h, g, lamp) => Math.min(1023, (Math.max(0, ((((h * clip(256 + ((h - g) >> 2), 170, 400)) >> 8) - 160) * 380) >> 8) * lamp) >> 9);

export function draw(display, params) {
  const s = params.st, { one, two } = s, a = s.s;
  if (s.hue !== s.k[3]) {
    s.hue = s.k[3];
    const t = Math.min(1023, (s.k[3] + 256) * 2), c = t >> 8;
    ramp(one, LEFT[c], LEFT[c + 1], t & 255), ramp(two, RIGHT[c], RIGHT[c + 1], t & 255);
  }
  for (let v = 0; v < H; v++) for (let u = 0, m = (v + 1) * DX + 1 + 2 * M; u < W; u++, m++) {
    const z = a[m];
    if (!z) continue;
    const o = v > 1 ? a[m - 2 * DX - 2] : z, x = u < 32 ? u : 63 - u, lamp = 200 + ((x * (64 - x) * 56) >> 10); // a little dimmer towards the sides
    const p = one[lit(z >>> 16, o >>> 16, lamp)], q = two[lit(z & 2047, o & 2047, lamp)];
    const c = !q ? p : !p ? q : (over(p >> 16, q >> 16) << 16) | (over((p >> 8) & 255, (q >> 8) & 255) << 8) | over(p & 255, q & 255);
    if (c) display.setPixel(u, v, c >> 16, (c >> 8) & 255, c & 255);
  }
}
