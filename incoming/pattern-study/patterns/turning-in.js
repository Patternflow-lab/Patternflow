// ===== Patternflow pattern =====
// Title:   Turning In
// Family:  light
// Fabric:  carving
// Idea:    A tall carved form turns slowly in a dark room. A pale moon light stands on one side of it and a low wine-red one on the other, and between them the body is almost black, so that a shoulder, a waist, the edge of a fold come up out of the dark and sink back.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 718; a solid given slice by slice, each slice a circle with lobes, wrung about its axis, lit by the slope of its surface, with the nearer part of a slice hiding the farther
// Round:   718
// ===============================
// @matrix 64x128
// @knobs Carve=-1..1, Wring=1..4, Waist=-1..1, Lamps=-1..1
// Knob 1: Carve. What a slice of it looks like. At -1 a flat blade with two edges, at 0 three soft lobes, at 1 a column with seven flutes.
// Knob 2: Wring. How hard it is wrung about its axis, from standing almost straight to a tight screw.
// Knob 3: Waist. At -1 it is as thick everywhere; at 1 it is drawn in to a stem between two full swells.
// Knob 4: Lamps. Where the two lamps stand. At -1 the red one is in front and the moon behind, at 1 the other way round.
// Buttons: K1 tap unwinds it, winds it the other way and sets it turning back.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667; // microseconds, 60 ticks a second
const FINE = 2, SUB = W * FINE; // a row is cut this fine to find what hides what
const STEPS = 36, FROM = -7680, STRIDE = 1365; // how many points of a slice are looked at, the angle of the first and the angle between, 65536ths of a turn: the front and a little round either side
const MOON = [0x000000, 0x0f1012, 0x383a42, 0x9e9ea6, 0xf8f3ea]; // what a level of the one light looks like
const WINE = [0x000000, 0x190c10, 0x3e1821, 0x743646, 0xac707e]; // and of the other
const GO = [2300000, 1730000, 1310000, 1910000, 2520000]; // the slow angles; the last is the turning
const SOFT = 3277; // 65536 over how far in from the outline the light comes up, 256ths of the width

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8); // t in 256ths
const SIN = new Int32Array(1025); // Q14
for (let i = 0; i <= 512; i++) { const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v)); SIN[i] = q, SIN[i + 512] = -q; }
const sin = (a) => { const i = (a >> 6) & 1023; return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6); };
const near = (a) => SIN[(a >> 6) & 1023]; // the same to the nearest entry
const cos = (a) => sin(a + 16384);
const ramp = (S) => Uint32Array.from({ length: 1024 }, (_, i) => {
  const n = i >> 8, f = i & 255;
  let c = 0;
  for (let b = 16; b >= 0; b -= 8) { const p = (S[n] >> b) & 255, q = (S[n + 1] >> b) & 255; c = (c << 8) | (p + (((q - p) * f) >> 8)); }
  return c;
});
const PALE = ramp(MOON), DEEP = ramp(WINE);
const root = (v) => { let r = Math.floor(Math.sqrt(v)); while (r * r > v) r--; while ((r + 1) * (r + 1) <= v) r++; return r; };
const UNIT = Int32Array.from({ length: 1024 }, (_, i) => Math.floor(524288 / root(256 * (64 + i)))); // one over the length of a normal, by the square of its slope in 64ths, Q12
const LIFT = Int32Array.from({ length: 1025 }, (_, i) => Math.min(1023, (i * root(i * 1024) + i * i) >> 11)); // how bright a face looks by how squarely the light meets it
const PART = Int32Array.from({ length: 1024 }, (_, i) => Math.floor(65536 / Math.max(1, i)));
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const ints = (n) => new Int32Array(n);
const CA = ints(STEPS), SA = ints(STEPS); // Q12
for (let i = 0; i < STEPS; i++) CA[i] = cos(FROM + i * STRIDE) >> 2, SA[i] = sin(FROM + i * STRIDE) >> 2;
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), ph: new Uint32Array(5), way: 256, to: 256, deep: ints(SUB).fill(-1000000), pale: ints(SUB), wine: ints(SUB), sl: [0, 1].map(() => ({ x: ints(STEPS), z: ints(STEPS), m: ints(STEPS), n: ints(STEPS), up: ints(STEPS) })) });

function step(s) {
  const { k, ph } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  s.way += clip(s.to - s.way, -4, 4);
  for (let i = 0; i < 4; i++) ph[i] += GO[i];
  ph[4] += (GO[4] >> 8) * s.way;
}
export function setup() {}
export function update(dt, input, params) {
  params.st ||= newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 256 : -256, i === 1 ? 1024 : 256);
  if (s.first) {
    s.first = 0;
    const seed = Math.floor(Math.random() * 4294967296) | 0;
    for (let i = 0; i < 5; i++) s.ph[i] = hash(seed + i);
    s.k.set(s.want);
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.to = -s.to;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
function slice(o, y, s, f) { // the points round one slice: where they are, how much of each light they have, and whether they face the eye
  const { p0, p1, p2, p3, p4, e2, e3, e7, even, loose, full, swell, lx, lz, rx, rz } = f, { x: X, z: Z, m: M, n: N, up: U } = o;
  const v = y - 64, a0 = y * 490 + p0, a1 = y * 940 - p1, a3 = y * 210 + p3;
  const w = full + (((sin(a0) * 3 + sin(a1)) * (swell >> 4)) >> 12), dw = (((cos(a0) * 3 * 193 + cos(a1) * 369) >> 12) * swell) >> 14; // half the width of the slice, and how fast it grows, Q12
  const cx = 8192 + ((sin(y * 260 - p2) * 3) >> 6), tw = (((v * even + ((sin(a3) * loose) >> 8)) * s.way) >> 8) + p4, dt = (((even + (((cos(a3) >> 7) * loose * 5) >> 15)) * s.way >> 8) * 101) >> 8;
  for (let i = 0; i < STEPS; i++) {
    const A = FROM + i * STRIDE + tw, ca = CA[i], sa = SA[i];
    let g = 4096, ga = 0;
    if (e2) g += (near(A * 2 + 16384) * e2) >> 14, ga -= (near(A * 2) * e2) >> 13;
    if (e3) g += (near(A * 3 + 16384) * e3) >> 14, ga -= (near(A * 3) * e3 * 3) >> 14;
    if (e7) g += (near(A * 7 + 16384) * e7) >> 14, ga -= (near(A * 7) * e7 * 7) >> 14;
    const r = (w * g) >> 12, a = Math.trunc((ga * 4096) / g), b = ((dw * g) >> 12) + ((((w * ga) >> 8) * dt) >> 12); // how the surface leans round the slice and up the form, Q12
    const nx = ca + ((a * sa) >> 12), nz = sa - ((a * ca) >> 12), one = UNIT[Math.min(1023, (a * a + b * b) >> 18)];
    X[i] = (cx + ((r * ca) >> 12)) >> 3, Z[i] = (r * sa) >> 12, U[i] = nz; // across, 16ths of a fine column, and towards the eye
    M[i] = LIFT[clip((((nx * lx + nz * lz + b * 1100) >> 12) * one) >> 14, 0, 1024)];
    N[i] = LIFT[clip((((nx * rx + nz * rz - b * 700) >> 12) * one) >> 14, 0, 1024)] + ((Math.max(0, nz) * one) >> 17);
  }
}
export function draw(display, params) {
  const s = params.st, { k, ph, deep, pale, wine, sl } = s, [p0, p1, p2, p3, p4] = Array.from(ph, (v) => v >>> 16);
  const few = Math.max(0, -k[0]), many = Math.max(0, k[0]), hard = k[1] - 512, la = 1500 + ((k[3] * 11000) >> 8);
  const f = {
    p0, p1, p2, p3, p4, e2: few * 6, e3: ((256 - few - many) * 980) >> 8, e7: (many * 440) >> 8, // how deep two, three and seven lobes are cut, Q12
    even: hard < 0 ? 130 + ((hard * 100) >> 8) : 130 + ((hard * 420) >> 9), loose: hard < 0 ? 512 + ((hard * 400) >> 8) : 512 + (hard >> 3), // how far a slice is turned from the next, the same all the way up, and more in one place than another
    full: 3968 - ((Math.max(0, k[2]) * 384) >> 8) - ((few * 500) >> 8), swell: k[2] < 0 ? 2176 + ((k[2] * 2000) >> 8) : 2176 + ((k[2] * 760) >> 8), // the width halfway and how far it goes from there, 256ths of an LED
    lx: cos(la) >> 2, lz: sin(la) >> 2, rx: cos(la + 30700) >> 2, rz: sin(la + 30700) >> 2, // where the lamps stand
  };
  let was = 0, is = 1;
  for (let y = 0; y < H; y++) {
    const up = y - 64 + (sin(p1 + 9000) >> 11), fall = clip(330 - ((up * up * 38) >> 9), 0, 256);
    if (!y) slice(sl[is], 0, s, f);
    if (y & 1) was = is, is = 1 - is, slice(sl[is], y + 1, s, f); // every other slice is worked out, and the one between lies halfway
    if (fall < 8) continue;
    const a = sl[y & 1 ? was : is], b = sl[is], X0 = a.x, X1 = b.x, Z0 = a.z, Z1 = b.z;
    let ox = 0, oz = 0, om = 0, on = 0, seen = false, lo = SUB, hi = -1;
    for (let i = 0; i < STEPS; i++) {
      const x = (X0[i] + X1[i]) >> 1, now = a.up[i] + b.up[i] > 0;
      if (now || seen) {
        const z = (Z0[i] + Z1[i]) >> 1, m = (a.m[i] + b.m[i]) >> 1, n = (a.n[i] + b.n[i]) >> 1;
        if (i && x !== ox) {
          const x0 = Math.min(ox, x), x1 = Math.max(ox, x), c0 = Math.max(0, (x0 + 15) >> 4), c1 = Math.min(SUB, (x1 + 15) >> 4), part = PART[Math.min(1023, x1 - x0)];
          for (let c = c0; c < c1; c++) {
            const t = Math.abs(((c * 16 - ox) * part) >> 8), v = mix(oz, z, t);
            if (v > deep[c]) deep[c] = v, pale[c] = mix(om, m, t), wine[c] = mix(on, n, t);
          }
          lo = Math.min(lo, c0), hi = Math.max(hi, c1 - 1);
        }
      }
      ox = x, oz = (Z0[i] + Z1[i]) >> 1, om = (a.m[i] + b.m[i]) >> 1, on = (a.n[i] + b.n[i]) >> 1, seen = now;
    }
    const soft = Math.floor(SOFT / Math.max(1, hi - lo + 1)); // 256ths for each fine column
    for (let x = lo >> 1; x <= hi >> 1; x++) {
      const q = x * FINE, into = clip(Math.min(q + 1 - lo, hi - q) * soft, 0, 256), edge = (((into * (512 - into)) >> 8) * fall) >> 8;
      const m = ((pale[q] + pale[q + 1]) * edge) >> 9, n = ((wine[q] + wine[q + 1]) * edge) >> 9;
      if (m + n < 90) continue; // under what the panel shows
      const c = PALE[Math.min(1023, m)], d = DEEP[Math.min(1023, n)];
      display.setPixel(x, y, Math.min(255, (c >> 16) + (d >> 16)), Math.min(255, ((c >> 8) & 255) + ((d >> 8) & 255)), Math.min(255, (c & 255) + (d & 255)));
    }
    for (let c = lo & ~1; c <= (hi | 1); c++) deep[c] = -1000000, pale[c] = wine[c] = 0;
  }
}
