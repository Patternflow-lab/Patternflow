// ===== Patternflow pattern =====
// Title:   Riding Lights
// Family:  ocean
// Fabric:  points
// Idea:    A sea at night made of nothing but small lamps, seen from low over it. The swell comes in slowly, lifts them into pale gold and lets them sink back into deep teal, and above the far edge of them there is only dark.
// Author:  patternflow-lab
// Date:    2026-12-25
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 704; trochoidal swells (Gerstner 1802, the lamps crowd together on a crest) under a lattice of points in true perspective
// Round:   704
// ===============================
// @matrix 64x128
// @knobs Swell=-1..1, Rows=0..4, Heading=-1..1, Vantage=-1..1
//
// Knob 1: Swell. What sea it is. At -1 it lies nearly flat and the rows run level to the edge; at 0 one long swell comes in after another; at 1 two seas cross and pile up into peaks.
// Knob 2: Rows. How many lamps are out. At 0 they are few and large, like lanterns; at 2 they lie in clear rows; at 4 they are so many and so small that the water itself seems lit.
// Knob 3: Heading. Where the swell comes from. At -1 it runs across from the right; at 0 it comes in from ahead, a little to one side; at 1 it slants in from the left.
// Knob 4: Vantage. How high the eye is. At -1 it is just over the water and the nearest swell stands up against the dark; at 1 it is high up, the far edge is near the top and the rows run down the whole panel.
// Buttons: K1 tap lets one ring out from where you stand, and the lamps rise one row after another as it runs to the far edge.

const W = 64, H = 128;
const FAR = 30; // rows at most
const SEAS = 7; // swells at once, the last one across the others
const CUT = 288; // where a lamp's light ends
// lengths of the sea are in 1024ths; the eye stands some four and a half over it

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const SIN = new Int32Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) {
  const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// the sine of an angle in 65536ths of a turn
const sin = (a) => SIN[(a >> 6) & 1023];
// e to the minus q, q in 64ths, Q8: how a lamp falls off with the square of the distance
const FALL = new Int32Array(CUT);
for (let i = 0, v = 16777216; i < CUT; i++) FALL[i] = (v + 32768) >> 16, (v = Math.floor((v * 64520) / 65536));
function root(v) {
  let r = 0;
  for (let b = 1 << 15; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return r;
}
// a lamp's colour by how high it rides, deep in the trough to pale on the crest
const HUES = [0x04304c, 0x064a68, 0x0c6a84, 0x2c9698, 0x94b890, 0xf0ba70, 0xffd494];
const TONE = new Uint8Array(256 * 3);
for (let i = 0; i < 256; i++) {
  const s = (i * i * (765 - 2 * i)) >> 16, at = s * 6, k = Math.min(5, at >> 8), f = at - k * 256; // eased at both ends
  for (let c = 0; c < 3; c++) {
    const a = (HUES[k] >> (16 - 8 * c)) & 255, b = (HUES[k + 1] >> (16 - 8 * c)) & 255;
    TONE[i * 3 + c] = a + (((b - a) * f) >> 8);
  }
}

const rnd32 = () => Math.floor(Math.random() * 4294967296);
function rnd(s, n) {
  let r = s.rs;
  r = (r ^ (r << 13)) >>> 0;
  r = (r ^ (r >>> 17)) >>> 0;
  r = (r ^ (r << 5)) >>> 0;
  s.rs = r;
  return (r >>> 8) % n;
}
function newState() {
  return { rs: 1, SEA: Array.from({ length: SEAS }, () => ({ n: 0, d: 1, way: 0, long: 0, rate: 0, ph: 0, a: 0, dx: 0, dz: 0, ax: 0, az: 0 })), F: new Uint8Array(W * H * 3), Z: new Int32Array(FAR + 1), STEP: new Int32Array(FAR + 1), WIDE: new Int32Array(FAR + 1), SHARP: new Int32Array(FAR + 1), REACH: new Int32Array(FAR + 1), DIM: new Int32Array(FAR + 1), UP: new Int32Array(50), LX: new Int32Array(50), LZ: new Int32Array(50), OFF: new Int32Array(W), rows: 0, k1: 999, k2: 999, k3: 999, k4: 999, eye: 0, level: 0, ring: -1 };
}
// A new swell: it grows, goes by and dies down in 16 to 30 seconds, and the next comes from another side and is longer or
// shorter. Six are about at any time, each at another moment of its life. The seventh crosses them.
function born(s, i) {
  const w = s.SEA[i], k = 84 + rnd(s, 120); // how many turns to a unit of the sea, in 1024ths
  w.n = 0;
  w.d = 16000000 + rnd(s, 14000) * 1000;
  w.way = rnd(s, 22000) - 11000 + (i === SEAS - 1 ? 16384 : 0);
  w.long = k;
  w.rate = 150 + ((k * 495) >> 8); // a longer one runs faster, and takes more time over it
  w.ph = rnd(s, 65536) * 65536;
}

// where each row lies, how far apart its lamps are and how large and bright each is
function laid(s) {
  const far = 16 * 256 + ((s.k2 * 5) >> 1), wide = 8 * 256 + ((s.k2 * 3) >> 1); // rows, and lamps to a side, Q8
  s.rows = Math.min(FAR, far >> 8);
  s.eye = 4650 + s.k4 * (s.k4 < 0 ? 8 : 16);
  s.level = 344 - s.k4 * 2 + (s.k4 < 0 ? s.k4 >> 1 : 0); // the far edge, in sixteenths of an LED
  for (let r = 0; r <= s.rows; r++) {
    const q = Math.floor((r * 262144) / far), z = 1800 + q * 4 + ((q * q) >> 10) * 12;
    s.Z[r] = z;
    s.STEP[r] = Math.floor(((2150 + ((z * 635) >> 10)) * 4096) / wide);
    s.WIDE[r] = Math.min(24, div(z * 23 + 25600, s.STEP[r])); // no further out than the panel's edge
    const size = clip(Math.floor(((3350000 - s.k2 * 2180) * (s.k4 < 0 ? 256 + (s.k4 >> 2) : 256)) / (z * 256)), 205, 860); // Q8
    s.SHARP[r] = Math.floor(268435456 / (size * size));
    s.REACH[r] = (size * 34) >> 8;
    s.DIM[r] = 120 + Math.floor(330000 / (z + 1100));
  }
}

export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, a, b) => clip(Math.floor(v * 256), a, b);
  const k2 = kn(kv[1], 0, 1024), k4 = kn(kv[3], -256, 256);
  s.k1 = kn(kv[0], -256, 256);
  s.k3 = kn(kv[2], -256, 256);
  if (k2 !== s.k2 || k4 !== s.k4) s.k2 = k2, s.k4 = k4, laid(s);
  if (first) {
    s.rs = rnd32() || 1;
    for (let i = 0; i < SEAS; i++) born(s, i), (s.SEA[i].n = Math.floor((s.SEA[i].d * ((i * 42 + 40) & 255)) / 256));
  }
  const us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  for (let i = 0; i < SEAS; i++) {
    const w = s.SEA[i];
    w.n += us;
    if (w.n >= w.d) born(s, i);
    w.ph = (w.ph + us * w.rate) >>> 0;
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.ring = 0;
  if (s.ring >= 0) s.ring += us >> 3; // two of the sea's lengths a second
  if (s.ring > 1500000) s.ring = -1;
}

export function draw(display, params) {
  const s = params.st, { F, SEA, k1, UP, LX, LZ, OFF } = s;
  F.fill(0);
  // how high each swell stands, Q8, and which way it goes; the crossing one is hardly there until the knob brings it
  const amp = 236 + ((k1 * (k1 < 0 ? 196 : 24)) >> 8);
  for (let i = 0; i < SEAS; i++) {
    const w = SEA[i], way = 3000 + s.k3 * (s.k3 < 0 ? 40 : 28) + w.way;
    w.a = (((amp * (i < SEAS - 1 ? 104 : 24 + (k1 > 0 ? (k1 * 84) >> 8 : 0))) >> 8) * sin(Math.floor((w.n * 32768) / w.d))) >> 14;
    w.dx = sin(way);
    w.dz = sin(way + 16384);
    w.ax = (w.a * w.dx) >> 9;
    w.az = (w.a * w.dz) >> 9;
  }
  const rung = s.ring >> 6, loud = s.ring < 0 ? 0 : clip(2400 - (rung >> 4), 0, 2400); // the ring's distance and how high it lifts
  for (let r = s.rows; r >= 0; r--) {
    const z0 = s.Z[r], step = s.STEP[r], sharp = s.SHARP[r], reach = s.REACH[r], dim = s.DIM[r], n = s.WIDE[r] * 2 + 2, left = (r & 1) - n;
    UP.fill(0, 0, n), LX.fill(0, 0, n), LZ.fill(0, 0, n);
    for (const w of SEA) {
      // the swell's angle at the row's first lamp and from one lamp to the next, in 64ths
      const by = (((step * w.dx) >> 14) * w.long) >> 2;
      let at = (w.ph >>> 16) * 64 + ((((z0 * w.dz) >> 14) * w.long) << 2) + ((by * left) >> 1);
      for (let c = 0; c < n; c++, at += by) {
        UP[c] += SIN[(at >> 12) & 1023] * w.a;
        // on a crest the lamps draw together
        const lean = SIN[((at >> 12) + 256) & 1023];
        LX[c] += lean * w.ax;
        LZ[c] += lean * w.az;
      }
    }
    for (let c = 0; c < n; c++) {
      const x0 = ((2 * c + left) * step) >> 5, x = x0 + (LX[c] >> 18), z = z0 + (LZ[c] >> 18);
      let h = UP[c] >> 12;
      if (loud) {
        const off = root(x0 * x0 + z0 * z0) - rung, near = 800 - (off < 0 ? -off : off);
        if (near > 0) h += (((near * near) >> 10) * loud) >> 10;
      }
      const sx = 504 + div(x * 832, z), sy = s.level + div((s.eye - h) * 960, z);
      const x1 = Math.max(0, (sx - reach + 15) >> 4), x2 = Math.min(W - 1, (sx + reach) >> 4), y1 = Math.max(0, (sy - reach + 15) >> 4), y2 = Math.min(H - 1, (sy + reach) >> 4);
      if (x1 > x2 || y1 > y2) continue;
      const t = clip(((h + 1000) * 30) >> 8, 0, 255) * 3, lit = Math.min(140, (dim * (150 + ((t * 36) >> 8))) >> 8);
      const cr = Math.min(255, (TONE[t] * lit) >> 7), cg = Math.min(255, (TONE[t + 1] * lit) >> 7), cb = Math.min(255, (TONE[t + 2] * lit) >> 7);
      for (let i = x1; i <= x2; i++) OFF[i] = ((i * 16 - sx) * (i * 16 - sx) * sharp) >> 14;
      for (let y = y1; y <= y2; y++) {
        const down = ((y * 16 - sy) * (y * 16 - sy) * sharp) >> 14;
        for (let i = x1, p = (y * W + x1) * 3; i <= x2; i++, p += 3) {
          const q = OFF[i] + down;
          if (q >= CUT) continue;
          // light over light, and never past full
          const e = FALL[q];
          F[p] += ((255 - F[p]) * cr * e) >> 16;
          F[p + 1] += ((255 - F[p + 1]) * cg * e) >> 16;
          F[p + 2] += ((255 - F[p + 2]) * cb * e) >> 16;
        }
      }
    }
  }
  for (let p = 0, y = 0; y < H; y++) for (let x = 0; x < W; x++, p += 3) if (F[p] > 15 || F[p + 1] > 15 || F[p + 2] > 15) display.setPixel(x, y, F[p], F[p + 1], F[p + 2]);
}
