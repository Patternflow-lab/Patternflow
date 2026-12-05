// ===== Patternflow pattern =====
// Title:   Pole Figure
// Family:  polefigure
// Idea:    Two discs show where the {111} and {100} lattice planes of two thousand metal crystals point, as a glowing density map; deformation turns the crystals into a few preferred directions so the poles gather into lobes, and recrystallisation replaces crystals so the lobes thin out, grow back and drift.
// Author:  patternflow-lab
// Date:    2026-12-05
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: pole figure of crystallographic texture, equal-area projection of lattice plane normals (Schmidt net); a lattice-rotation toy model of rolling, drawing, simple shear and recrystallisation, and the drawing original, pattern round 351
// Round:   351
// ===============================
// @matrix 64x128
// @knobs Deform=0..2, Anneal=0..8, Slip=0.15..0.9, Scatter=0..1
//
// Knob 1: Deform. The way the sheet is deformed, from 0 (cold rolling, the opening) through 1 (wire drawing) to 2 (simple shear). Each grain follows one of the three, the shares running 100:0:0 at 0, 0:100:0 at 1 and 0:0:100 at 2 and crossing in a straight line between. Rolling pulls the grains toward the copper, S and brass orientations, which gives lobes that mirror about the rolling direction (up) and the transverse direction (across). Drawing lifts a <111> or <100> direction of each grain onto the wire axis at the centre of the disc, so the lobes become a hot centre with rings round it. Shear pulls toward the C, B and A shear components, whose figure keeps one mirror line and stands tilted 28 degrees.
// Knob 2: Anneal. How much of the sheet recrystallises, and into what. From 0 to 4 the share of grains replaced at each update rises from 1 in 250 through 1 in 19 at the opening (2) to 1 in 2.5, every new grain with a random orientation, so the lobes thin out to an even violet disc at 4. From 4.4 to 7.2 more and more of the new grains are cube oriented ({100}<100>, scattered by about 3 degrees and swaying by up to 8 degrees more), and from 7.2 to 8 all of them are: the discs show the sharp cube figure, a pole at the centre of the lower disc with four points on its rim, and four lobes round the upper one.
// Knob 3: Slip. How far a grain turns toward its ideal orientation at each update, as a share of the way: 0.15 at the opening, up to 0.9. A small share leaves wide soft lobes, because the grains keep their random shake; a large share gathers them into small sharp lobes. The share swells and ebbs with the rolling passes.
// Knob 4: Scatter. How far each pole is smeared, from nearly sharp at 0 (a bilinear dab on a 33 by 33 grid, one cell 1.8 LED, with a light smoothing) to broad hills at 1 (the density blurred to a standard deviation of 5.9 LED). The blur is three [1 2 1] passes at cell spacing 1, 2 and 4, which leave 1.3, 2.9 and 5.9 LED, and the knob blends two neighbouring levels. Each level is divided by the same blur of an even disc, so the rim does not darken.
//
// The picture. Two discs 58 LED across, the {111} poles above and the {100} poles below, each an equal-area (Schmidt) projection of the upper hemisphere with the rolling direction up, the transverse direction to the right and the sheet normal at the centre; a plane normal that points below the sheet is folded to its opposite, as on a real pole figure. The density is a multiple of the random density, drawn in a ramp from dark indigo through violet and magenta to orange and pale yellow, with a faint rim, two faint rings at 30 and 60 degrees from the normal and a faint cross for the two sheet axes. An even sheet is a violet disc.
//
// The model. 2048 grains, each an orientation kept as the sample directions of two crystal axes (whole numbers in 1/16384). A model step (1/61 s) takes 64 grains in turn, so a grain is visited every half second. With the replacement chance the grain is swapped for a new one; then it is turned by a share of the rotation to the nearest ideal orientation of its deformation (12 variants for rolling and 6 for shear, each under the 24 cubic symmetries, found by the trace of the misorientation matrix), plus a random shake of up to 5 degrees about each axis; its poles go onto the discs as bilinear dabs on a 33 by 33 node grid, and every node forgets 1/64 of its density each step. Drawing skips the search and lifts the best <111> or <100> pole of the grain onto the wire axis. The strength of each ideal orientation wanders on clocks of 61 to 148 s, the share turned and the replacement chance swell and ebb in rolling passes of 11 and 18 s, and the whole set of targets and the wire axis sway by up to 9 degrees about the sheet normal and 6 about the two sheet axes, on clocks of 138, 187 and 253 s, so the lobes do not come back to the same places. Cube grains sway on three clocks of their own, 64 to 91 s. The first update runs 700 steps (11.5 s) so the knobs reach the picture at once.
//
// The device twin, pole-figure.h, draws the same frames: everything is whole numbers, the random numbers come from one private generator seeded by a single 32-bit draw, and the clocks count microseconds in 32 bits.

const W = 64;
const H = 128;
const N = 32; // grid cells across a disc, N + 1 nodes
const OFF = 4; // padding nodes round the grid for the blur
const NS = N + 1 + 2 * OFF; // node stride
const NN = NS * NS;
const NG = 2048; // grains
const PER_TICK = 64; // grains updated in one model step
const STEP_US = 16384; // one model step, 1/61 s
const MAXSTEP = 4; // steps one frame may catch up after a stall
const PRE_TICKS = 700; // 11.5 s
const CY = [33, 95]; // disc centres, LED rows; the columns centre on 32
const RAD = 29;

// sine in Q14, 1024 steps a turn, from a quarter table
const QS = new Int32Array(257);
for (let i = 0; i <= 256; i++) QS[i] = Math.round(Math.sin((i * Math.PI) / 512) * 16384);
const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  const q = i >> 8, j = i & 255;
  SIN[i] = q === 0 ? QS[j] : q === 1 ? QS[256 - j] : q === 2 ? -QS[j] : -QS[256 - j];
}
const COSI = (i) => SIN[(i + 256) & 1023];

function isqrt(n) {
  let x = Math.floor(Math.sqrt(n));
  while (x * x > n) x--;
  while ((x + 1) * (x + 1) <= n) x++;
  return x;
}
// 1 / sqrt(1 + z) for z = i / 1024, Q14: the equal-area projection's radius over the pole's horizontal part
const INVS = new Int32Array(1025);
for (let i = 0; i <= 1024; i++) INVS[i] = isqrt(Math.floor(1073741824 / (1024 + i)) * 256);
// sqrt(1 - c * c) for c = (2 i - 2047) / 2048, Q14: the sine of the second Euler angle of a random orientation
const SQ = new Int32Array(2048);
for (let i = 0; i < 2048; i++) {
  const c = i * 16 - 16376;
  SQ[i] = isqrt(268435456 - c * c);
}

// ideal orientations as rows (rolling direction, transverse direction, sheet normal) in crystal axes, Q14.
// Copper {112}<111>, S {123}<634>, brass {110}<112>; shear components C {001}<110>, B {112}<110>, A {111}<112>
const q14 = (v) => Math.round(v * 16384);
function ideal(hkl, uvw) {
  const nd = hkl.map((x) => x / Math.hypot(...hkl));
  const rd = uvw.map((x) => x / Math.hypot(...uvw));
  const td = [nd[1] * rd[2] - nd[2] * rd[1], nd[2] * rd[0] - nd[0] * rd[2], nd[0] * rd[1] - nd[1] * rd[0]];
  const tn = Math.hypot(...td);
  return [...rd.map(q14), ...td.map((x) => q14(x / tn)), ...nd.map(q14)];
}
const IDEAL_ROLL = [ideal([1, 1, 2], [1, 1, -1]), ideal([1, 2, 3], [6, 3, -4]), ideal([1, 1, 0], [-1, 1, 2])];
const IDEAL_SHEAR = [ideal([0, 0, 1], [1, 1, 0]), ideal([1, 1, 2], [1, -1, 0]), ideal([1, 1, 1], [1, 1, -2])];
const TILT_COS = Math.round(Math.cos((28 * Math.PI) / 180) * 16384);
const TILT_SIN = Math.round(Math.sin((28 * Math.PI) / 180) * 16384);
const SYM_ROLL = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]];
const SYM_SHEAR = [[1, 1, 1], [-1, 1, -1]];
// every variant under the sheet symmetry, 9 numbers each: rolling 3 x 4, then shear 3 x 2 turned by the tilt about the normal
const NROLL = 12;
const NSHEAR = 6;
const ST = new Int32Array((NROLL + NSHEAR) * 9);
// the same, turned by the wandering of the deformation, rebuilt every step
const ST2 = new Int32Array((NROLL + NSHEAR) * 9);
// the wandering rotation of the whole deformation, as a matrix in Q14
const QM = new Int32Array(9);
{
  let m = 0;
  for (const T of IDEAL_ROLL)
    for (const s of SYM_ROLL) {
      for (let i = 0; i < 3; i++) for (let c = 0; c < 3; c++) ST[m * 9 + i * 3 + c] = T[i * 3 + c] * s[i];
      m++;
    }
  for (const T of IDEAL_SHEAR)
    for (const s of SYM_SHEAR) {
      const R = new Int32Array(9);
      for (let i = 0; i < 3; i++) for (let c = 0; c < 3; c++) R[i * 3 + c] = T[i * 3 + c] * s[i];
      for (let c = 0; c < 3; c++) {
        ST[m * 9 + c] = (TILT_COS * R[c] - TILT_SIN * R[3 + c]) >> 14;
        ST[m * 9 + 3 + c] = (TILT_SIN * R[c] + TILT_COS * R[3 + c]) >> 14;
        ST[m * 9 + 6 + c] = R[6 + c];
      }
      m++;
    }
}
// the six assignments of crystal axes to target columns, and whether each is an odd permutation
const PERM = [0, 1, 2, 1, 2, 0, 2, 0, 1, 0, 2, 1, 2, 1, 0, 1, 0, 2];
const PODD = [0, 0, 0, 1, 1, 1];

// the colour of a density, 0..4095 in 1/128 of the random density: a ramp from dark indigo through violet, magenta and orange to pale yellow
const COL = new Uint8Array(4096 * 3);
{
  const PT = [0, 500, 1230, 2050, 2790, 3440, 4095];
  const PC = [[8, 4, 28], [30, 10, 84], [96, 18, 122], [192, 34, 108], [240, 92, 40], [252, 170, 42], [255, 246, 172]];
  for (let g = 0; g < 4096; g++) {
    let t = Math.floor((g * 5939) / (g + 300));
    if (t > 4095) t = 4095;
    let s = 0;
    while (s < 5 && t > PT[s + 1]) s++;
    for (let c = 0; c < 3; c++) COL[g * 3 + c] = PC[s][c] + ((((PC[s + 1][c] - PC[s][c]) * (t - PT[s])) / (PT[s + 1] - PT[s])) | 0);
  }
}

// the graticule of one disc, by local row (disc 0 as drawn, disc 1 is the same 62 rows lower) and column: the rim, two faint rings
// and the two axes, 0 where nothing is drawn. XL and FL are the first column of each row inside the disc (distance 31.5 LED) and
// inside the colour (29.5 LED), the last being 63 minus them; 32 when the row has none.
const OVM = new Uint8Array(66 * W);
const XL = new Uint8Array(H);
const FL = new Uint8Array(H);
// the node coordinate of each column and row, Q8
const GX = new Int32Array(W);
const GY = new Int32Array(H);
{
  const ring = (d2, c, amp) => {
    const e = Math.abs(isqrt(d2 * 256) - c); // distance in 1/32 LED against the ring
    return e >= 32 ? 0 : ((32 - e) * amp) >> 5;
  };
  const ex = new Int32Array(W);
  const axx = new Uint8Array(W);
  for (let x = 0; x < W; x++) {
    const e = 2 * x - 63;
    ex[x] = e * e;
    const a = e < 0 ? -e : e;
    axx[x] = a <= 1 ? 66 : a <= 3 ? 18 : 0;
  }
  for (let ly = 0; ly < 66; ly++) {
    const e = 2 * ly - 65;
    const a = e < 0 ? -e : e;
    const axy = a <= 1 ? 66 : a <= 3 ? 18 : 0;
    for (let x = 0; x < W; x++) {
      const d2 = ex[x] + e * e;
      if (d2 > 3969) continue;
      let ov = Math.max(ring(d2, 928, 255), ring(d2, 340, 70), ring(d2, 656, 70));
      if (d2 <= 3249) {
        const ax = axx[x] > axy ? axx[x] : axy;
        if (ax > ov) ov = ax;
      }
      OVM[ly * W + x] = ov;
    }
  }
  for (let y = 0; y < H; y++) {
    const cy = y < 64 ? CY[0] : CY[1];
    const e = 2 * y + 1 - 2 * cy;
    let xl = 32, fl = 32;
    for (let x = 31; x >= 0; x--) {
      const d2 = ex[x] + e * e;
      if (d2 <= 3969) xl = x;
      if (d2 <= 3481) fl = x;
    }
    XL[y] = xl;
    FL[y] = fl;
    const n = 2 * (y - cy) + 59;
    GY[y] = Math.min(N * 256, n < 0 ? 0 : Math.floor((n * N * 256) / 116));
  }
  for (let x = 0; x < W; x++) {
    const n = 2 * x - 5;
    GX[x] = Math.min(N * 256, n < 0 ? 0 : Math.floor((n * N * 256) / 116));
  }
}

// blur by [1 2 1] / 4 at spacing sp along each axis, whatever is outside the padded grid counting as nothing
function blur(src, dst, tmp, sp) {
  for (let r = 0; r < NS; r++) {
    const b = r * NS;
    for (let c = 0; c < NS; c++) {
      const l = c >= sp ? src[b + c - sp] : 0;
      const q = c + sp < NS ? src[b + c + sp] : 0;
      tmp[b + c] = (l + 2 * src[b + c] + q) >> 2;
    }
  }
  for (let r = 0; r < NS; r++) {
    const b = r * NS;
    for (let c = 0; c < NS; c++) {
      const l = r >= sp ? tmp[b - sp * NS + c] : 0;
      const q = r + sp < NS ? tmp[b + sp * NS + c] : 0;
      dst[b + c] = (l + 2 * tmp[b + c] + q) >> 2;
    }
  }
}
// what each blur level does to a disc of ones, as a gain to put back: 256 is none
const QN = [null, new Uint16Array(NN), new Uint16Array(NN), new Uint16Array(NN)];
{
  const a = new Int32Array(NN), b = new Int32Array(NN), t = new Int32Array(NN);
  for (let j = 0; j <= N; j++)
    for (let i = 0; i <= N; i++) if ((i - N / 2) * (i - N / 2) + (j - N / 2) * (j - N / 2) <= (N / 2) * (N / 2)) a[(j + OFF) * NS + i + OFF] = 4096;
  let src = a, dst = b;
  const SP = [0, 1, 2, 4];
  for (let l = 1; l <= 3; l++) {
    blur(src, dst, t, SP[l]);
    for (let n = 0; n < NN; n++) QN[l][n] = dst[n] > 0 ? Math.min(1024, Math.floor(1048576 / dst[n])) : 1024;
    const s = src;
    src = dst;
    dst = s;
  }
}
// density to a multiple of the random density in 1/128 (the unit of COL), for 4 poles a grain and for 3
const MULT = [1609, 2146];

// one 32-bit random draw; seeds the generator below
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  const st = {
    ready: false, acc: 0, seed: rnd32() | 1,
    gr: new Int16Array(NG * 6), gu: new Uint8Array(NG), cur: 0,
    d: [new Int32Array(NN), new Int32Array(NN)],
    g: [new Uint16Array(NN), new Uint16Array(NN)],
    p: new Int32Array(NN), q: new Int32Array(NN), t: new Int32Array(NN),
    wr: 256, wd: 0, f14: 1310, prep: 6700, pcube: 0, blurPos: 180,
    cw: [0x1d872b41, 0x7a3c90e5, 0x35c1f2a8, 0x6b09d41c, 0x2f8a64d3, 0x91e0b37a, 0x4c5d7e19, 0x58b3a01f, 0xc2476d95, 0x0e9b3f68, 0x63d1a8e4, 0xb7425c0d, 0x1a96e3f2],
    bias: new Int32Array(7), v: new Int32Array(N + 2),
  };
  return st;
}

// registers of the grain being updated: its two stored crystal axes and the third, as sample directions
let a1x = 0, a1y = 0, a1z = 0, a2x = 0, a2y = 0, a2z = 0, a3x = 0, a3y = 0, a3z = 0;
// the pull toward the ideal orientation
let pcx = 0, pcy = 0, pcz = 0;

function rng(st) {
  let x = st.seed;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  st.seed = x;
  return x >>> 0;
}

// turn the grain by the rotation whose Cayley vector is c (Q14, tan of half the angle times the axis)
function rot(cx, cy, cz) {
  const n2 = (cx * cx + cy * cy + cz * cz) >> 14;
  const s = (536870912 / (16384 + n2)) | 0;
  let wx = (cy * a1z - cz * a1y) >> 14, wy = (cz * a1x - cx * a1z) >> 14, wz = (cx * a1y - cy * a1x) >> 14;
  let ux = (cy * wz - cz * wy) >> 14, uy = (cz * wx - cx * wz) >> 14, uz = (cx * wy - cy * wx) >> 14;
  a1x += (s * (wx + ux)) >> 14;
  a1y += (s * (wy + uy)) >> 14;
  a1z += (s * (wz + uz)) >> 14;
  wx = (cy * a2z - cz * a2y) >> 14;
  wy = (cz * a2x - cx * a2z) >> 14;
  wz = (cx * a2y - cy * a2x) >> 14;
  ux = (cy * wz - cz * wy) >> 14;
  uy = (cz * wx - cx * wz) >> 14;
  uz = (cx * wy - cy * wx) >> 14;
  a2x += (s * (wx + ux)) >> 14;
  a2y += (s * (wy + uy)) >> 14;
  a2z += (s * (wz + uz)) >> 14;
}

// bring the two axes back to unit length and square, one Newton step
function ortho() {
  let n = (a1x * a1x + a1y * a1y + a1z * a1z) >> 14;
  let k = (49152 - n) >> 1;
  a1x = (a1x * k) >> 14;
  a1y = (a1y * k) >> 14;
  a1z = (a1z * k) >> 14;
  const d = (a1x * a2x + a1y * a2y + a1z * a2z) >> 14;
  a2x -= (d * a1x) >> 14;
  a2y -= (d * a1y) >> 14;
  a2z -= (d * a1z) >> 14;
  n = (a2x * a2x + a2y * a2y + a2z * a2z) >> 14;
  k = (49152 - n) >> 1;
  a2x = (a2x * k) >> 14;
  a2y = (a2y * k) >> 14;
  a2z = (a2z * k) >> 14;
  a3x = (a1y * a2z - a1z * a2y) >> 14;
  a3y = (a1z * a2x - a1x * a2z) >> 14;
  a3z = (a1x * a2y - a1y * a2x) >> 14;
}

// a uniformly random orientation from one 32-bit draw: Euler angles with the cosine of the middle one uniform
function randomOrientation(k) {
  const i1 = k & 1023, i2 = (k >>> 10) & 1023, ci = (k >>> 20) & 2047;
  const c1 = COSI(i1), s1 = SIN[i1], c2 = COSI(i2), s2 = SIN[i2];
  const cp = ci * 16 - 16376, sp = SQ[ci];
  const cs2 = (cp * s2) >> 14, cc2 = (cp * c2) >> 14;
  a1x = (c1 * c2 - s1 * cs2) >> 14;
  a1y = (s1 * c2 + c1 * cs2) >> 14;
  a1z = (sp * s2) >> 14;
  a2x = (-c1 * s2 - s1 * cc2) >> 14;
  a2y = (-s1 * s2 + c1 * cc2) >> 14;
  a2z = (sp * c2) >> 14;
}

// the nearest ideal orientation of a mode in the table, by trace of the misorientation matrix with the strength of each ideal added;
// leaves the pull toward it in pcx, pcy, pcz, a share f14 of the way (Q14)
const M9 = new Int32Array(9);
function pullTable(st, first, count, group, f14) {
  const per = count / 3;
  let best = -2147483647, bm = 0, bp = 0, bf = -1, btr = 0;
  for (let m = first; m < first + count; m++) {
    const so = m * 9;
    const s00 = ST2[so], s01 = ST2[so + 1], s02 = ST2[so + 2], s10 = ST2[so + 3], s11 = ST2[so + 4], s12 = ST2[so + 5], s20 = ST2[so + 6], s21 = ST2[so + 7], s22 = ST2[so + 8];
    M9[0] = a1x * s00 + a1y * s10 + a1z * s20;
    M9[1] = a1x * s01 + a1y * s11 + a1z * s21;
    M9[2] = a1x * s02 + a1y * s12 + a1z * s22;
    M9[3] = a2x * s00 + a2y * s10 + a2z * s20;
    M9[4] = a2x * s01 + a2y * s11 + a2z * s21;
    M9[5] = a2x * s02 + a2y * s12 + a2z * s22;
    M9[6] = a3x * s00 + a3y * s10 + a3z * s20;
    M9[7] = a3x * s01 + a3y * s11 + a3z * s21;
    M9[8] = a3x * s02 + a3y * s12 + a3z * s22;
    const bias = st.bias[group + (((m - first) / per) | 0)];
    for (let p = 0; p < 6; p++) {
      const t0 = M9[PERM[p * 3]], t1 = M9[3 + PERM[p * 3 + 1]], t2 = M9[6 + PERM[p * 3 + 2]];
      const b0 = t0 < 0 ? -t0 : t0, b1 = t1 < 0 ? -t1 : t1, b2 = t2 < 0 ? -t2 : t2;
      let sc = b0 + b1 + b2;
      const neg = (t0 < 0 ? 1 : 0) ^ (t1 < 0 ? 1 : 0) ^ (t2 < 0 ? 1 : 0);
      let flip = -1;
      if (neg !== PODD[p]) {
        let mn = b0, fi = 0;
        if (b1 < mn) { mn = b1; fi = 1; }
        if (b2 < mn) { mn = b2; fi = 2; }
        sc -= 2 * mn;
        flip = fi;
      }
      if (sc + bias > best) {
        best = sc + bias;
        bm = m;
        bp = p;
        bf = flip;
        btr = sc;
      }
    }
  }
  // the target's axis a is s_a times column PERM[a] of the variant, s_a the sign of the grain's axis against it, the smallest flipped when the parity asks
  const so = bm * 9;
  let d21 = 0, d12 = 0, d02 = 0, d20 = 0, d10 = 0, d01 = 0;
  for (let a = 0; a < 3; a++) {
    const c = PERM[bp * 3 + a];
    let vx = ST2[so + c], vy = ST2[so + 3 + c], vz = ST2[so + 6 + c];
    const gx = a === 0 ? a1x : a === 1 ? a2x : a3x, gy = a === 0 ? a1y : a === 1 ? a2y : a3y, gz = a === 0 ? a1z : a === 1 ? a2z : a3z;
    const dot = vx * gx + vy * gy + vz * gz;
    if ((dot < 0 ? 1 : 0) !== (a === bf ? 1 : 0)) {
      vx = -vx;
      vy = -vy;
      vz = -vz;
    }
    d21 += vz * gy;
    d12 += vy * gz;
    d02 += vx * gz;
    d20 += vz * gx;
    d10 += vy * gx;
    d01 += vx * gy;
  }
  // the rotation taking the grain to the target, its Cayley vector scaled by the share
  const den = 16384 + (btr >> 14);
  pcx = (((d21 - d12) >> 14) * f14 / den) | 0;
  pcy = (((d02 - d20) >> 14) * f14 / den) | 0;
  pcz = (((d10 - d01) >> 14) * f14 / den) | 0;
}

// drawing: the grain's <100> or <111> pole nearest the wire axis, at the disc's centre, is lifted onto it
function pullFibre(st, f14) {
  const z1 = a1z, z2 = a2z, z3 = a3z;
  let i100 = 0, m100 = z1 < 0 ? -z1 : z1;
  const e2 = z2 < 0 ? -z2 : z2, e3 = z3 < 0 ? -z3 : z3;
  if (e2 > m100) { i100 = 1; m100 = e2; }
  if (e3 > m100) { i100 = 2; m100 = e3; }
  const s0 = z1 + z2 + z3, s1 = z1 + z2 - z3, s2 = z1 - z2 + z3, s3 = -z1 + z2 + z3;
  let k111 = 0, m111 = s0 < 0 ? -s0 : s0;
  const u1 = s1 < 0 ? -s1 : s1, u2 = s2 < 0 ? -s2 : s2, u3 = s3 < 0 ? -s3 : s3;
  if (u1 > m111) { k111 = 1; m111 = u1; }
  if (u2 > m111) { k111 = 2; m111 = u2; }
  if (u3 > m111) { k111 = 3; m111 = u3; }
  let px, py, pz;
  if (m100 + st.bias[6] > (m111 * 9459) >> 14) {
    const sg = (i100 === 0 ? z1 : i100 === 1 ? z2 : z3) < 0 ? -1 : 1;
    px = sg * (i100 === 0 ? a1x : i100 === 1 ? a2x : a3x);
    py = sg * (i100 === 0 ? a1y : i100 === 1 ? a2y : a3y);
    pz = sg * (i100 === 0 ? a1z : i100 === 1 ? a2z : a3z);
  } else {
    const sk = k111 === 0 ? s0 : k111 === 1 ? s1 : k111 === 2 ? s2 : s3;
    const sg = sk < 0 ? -1 : 1;
    const x2 = k111 === 2 ? -1 : 1, x1 = k111 === 3 ? -1 : 1, x3 = k111 === 1 ? -1 : 1;
    px = (sg * 9459 * (x1 * a1x + x2 * a2x + x3 * a3x)) >> 14;
    py = (sg * 9459 * (x1 * a1y + x2 * a2y + x3 * a3y)) >> 14;
    pz = (sg * 9459 * (x1 * a1z + x2 * a2z + x3 * a3z)) >> 14;
  }
  // the minimal rotation taking the pole p to the wire axis t has the Cayley vector (p x t) / (1 + p . t)
  const tx = QM[2], ty = QM[5], tz = QM[8];
  const den = 16384 + ((px * tx + py * ty + pz * tz) >> 14);
  pcx = (((((py * tz - pz * ty) >> 14) * 16384) / den | 0) * f14) >> 14;
  pcy = (((((pz * tx - px * tz) >> 14) * 16384) / den | 0) * f14) >> 14;
  pcz = (((((px * ty - py * tx) >> 14) * 16384) / den | 0) * f14) >> 14;
}

// a pole (unit, Q14) onto a disc's grid: folded to the upper hemisphere, equal-area, bilinear dab of 4096
function dep(D, px, py, pz) {
  if (pz < 0) {
    px = -px;
    py = -py;
    pz = -pz;
  }
  const k = INVS[pz >> 4];
  const u = (py * k) >> 14; // transverse direction, to the right
  const v = (px * k) >> 14; // rolling direction, up
  const gx = ((u + 16384) * N) >> 7;
  const gy = ((16384 - v) * N) >> 7;
  const fx = gx & 255, fy = gy & 255;
  const b = ((gy >> 8) + OFF) * NS + (gx >> 8) + OFF;
  D[b] += ((256 - fx) * (256 - fy)) >> 4;
  D[b + 1] += (fx * (256 - fy)) >> 4;
  D[b + NS] += ((256 - fx) * fy) >> 4;
  D[b + NS + 1] += (fx * fy) >> 4;
}

function deposit(st) {
  const D1 = st.d[0], D2 = st.d[1];
  const q = 9459;
  dep(D1, ((a1x + a2x + a3x) * q) >> 14, ((a1y + a2y + a3y) * q) >> 14, ((a1z + a2z + a3z) * q) >> 14);
  dep(D1, ((a1x + a2x - a3x) * q) >> 14, ((a1y + a2y - a3y) * q) >> 14, ((a1z + a2z - a3z) * q) >> 14);
  dep(D1, ((a1x - a2x + a3x) * q) >> 14, ((a1y - a2y + a3y) * q) >> 14, ((a1z - a2z + a3z) * q) >> 14);
  dep(D1, ((a2x + a3x - a1x) * q) >> 14, ((a2y + a3y - a1y) * q) >> 14, ((a2z + a3z - a1z) * q) >> 14);
  dep(D2, a1x, a1y, a1z);
  dep(D2, a2x, a2y, a2z);
  dep(D2, a3x, a3y, a3z);
}

const JITTER = 700; // Q14 half range of the shake's Cayley vector, about 4 degrees
const CUBE_SCATTER = 400;

function grain(st, g, f14, prep) {
  const o = g * 6;
  const gr = st.gr;
  a1x = gr[o];
  a1y = gr[o + 1];
  a1z = gr[o + 2];
  a2x = gr[o + 3];
  a2y = gr[o + 4];
  a2z = gr[o + 5];
  const r = rng(st);
  const j = rng(st);
  if ((r & 0xffff) < prep) {
    const k = rng(st);
    if (((r >>> 16) & 255) < st.pcube) {
      a1x = 16384;
      a1y = 0;
      a1z = 0;
      a2x = 0;
      a2y = 16384;
      a2z = 0;
      // the recrystallised cube sways a little too, about the sheet normal and the two sheet axes
      rot(((SIN[st.cw[10] >>> 22] * 1200) >> 14) + ((((k & 255) - 128) * CUBE_SCATTER) >> 7), ((SIN[st.cw[11] >>> 22] * 900) >> 14) + (((((k >>> 8) & 255) - 128) * CUBE_SCATTER) >> 7), ((SIN[st.cw[12] >>> 22] * 900) >> 14) + (((((k >>> 16) & 255) - 128) * CUBE_SCATTER) >> 7));
    } else randomOrientation(k);
  }
  a3x = (a1y * a2z - a1z * a2y) >> 14;
  a3y = (a1z * a2x - a1x * a2z) >> 14;
  a3z = (a1x * a2y - a1y * a2x) >> 14;
  const u = st.gu[g];
  if (u < st.wr) pullTable(st, 0, NROLL, 0, f14);
  else if (u < st.wr + st.wd) pullFibre(st, f14);
  else pullTable(st, NROLL, NSHEAR, 3, f14);
  rot(pcx + ((((j & 255) - 128) * JITTER) >> 7), pcy + (((((j >>> 8) & 255) - 128) * JITTER) >> 7), pcz + (((((j >>> 16) & 255) - 128) * JITTER) >> 7));
  ortho();
  gr[o] = a1x;
  gr[o + 1] = a1y;
  gr[o + 2] = a1z;
  gr[o + 3] = a2x;
  gr[o + 4] = a2y;
  gr[o + 5] = a2z;
  deposit(st);
}

const RATE = [52, 37, 71, 43, 29, 380, 240, 31, 23, 17, 59, 47, 67];

// QM = Rz(a) Ry(b) Rx(c) for angles in 1024ths of a turn
function turn(a, b, c) {
  const ca = COSI(a), sa = SIN[a & 1023], cb = COSI(b), sb = SIN[b & 1023], cc = COSI(c), sc = SIN[c & 1023];
  // Ry(b) Rx(c)
  const t0 = cb, t1 = (sb * sc) >> 14, t2 = (sb * cc) >> 14;
  const t4 = cc, t5 = -sc;
  const t6 = -sb, t7 = (cb * sc) >> 14, t8 = (cb * cc) >> 14;
  QM[0] = (ca * t0) >> 14;
  QM[1] = (ca * t1 - sa * t4) >> 14;
  QM[2] = (ca * t2 - sa * t5) >> 14;
  QM[3] = (sa * t0) >> 14;
  QM[4] = (sa * t1 + ca * t4) >> 14;
  QM[5] = (sa * t2 + ca * t5) >> 14;
  QM[6] = t6;
  QM[7] = t7;
  QM[8] = t8;
}

function tick(st) {
  const cw = st.cw;
  for (let i = 0; i < 13; i++) cw[i] = (cw[i] + Math.imul(STEP_US, RATE[i])) >>> 0;
  const bias = st.bias;
  // the strength of each ideal orientation wanders, 0.3 of a trace
  bias[0] = SIN[cw[0] >>> 22] * 4915;
  bias[1] = SIN[cw[1] >>> 22] * 4915;
  bias[2] = SIN[cw[2] >>> 22] * 4915;
  bias[3] = SIN[cw[3] >>> 22] * 4915;
  bias[4] = SIN[cw[4] >>> 22] * 4915;
  bias[5] = SIN[((cw[1] >>> 22) + 341) & 1023] * 4915;
  bias[6] = (SIN[cw[4] >>> 22] * 1638) >> 14;
  // the whole deformation sways: about the sheet normal by up to 9 degrees, about the transverse and rolling directions by up to 6
  turn((SIN[cw[7] >>> 22] * 26) >> 14, (SIN[cw[8] >>> 22] * 17) >> 14, (SIN[cw[9] >>> 22] * 17) >> 14);
  for (let m = 0; m < NROLL + NSHEAR; m++) {
    const o = m * 9;
    for (let c = 0; c < 3; c++) {
      const x = ST[o + c], y = ST[o + 3 + c], z = ST[o + 6 + c];
      ST2[o + c] = (QM[0] * x + QM[1] * y + QM[2] * z) >> 14;
      ST2[o + 3 + c] = (QM[3] * x + QM[4] * y + QM[5] * z) >> 14;
      ST2[o + 6 + c] = (QM[6] * x + QM[7] * y + QM[8] * z) >> 14;
    }
  }
  // rolling passes: the share turned and the replacement rate swell and ebb
  const pul = ((16384 + SIN[cw[5] >>> 22]) + (16384 + SIN[cw[6] >>> 22])) >> 8;
  const f14 = (st.f14 * (96 + ((160 * pul) >> 8))) >> 8;
  const prep = (st.prep * (160 + ((192 * (256 - pul)) >> 8))) >> 8;
  for (let n = 0; n < PER_TICK; n++) {
    grain(st, st.cur, f14, prep > 65535 ? 65535 : prep);
    if (++st.cur === NG) st.cur = 0;
  }
  for (let s = 0; s < 2; s++) {
    const D = st.d[s];
    for (let n = 0; n < NN; n++) D[n] -= D[n] >> 6;
  }
}

function retune(st, kv) {
  const k1 = Math.min(20000, Math.max(0, Math.floor(kv[0] * 10000 + 0.5)));
  const k2 = Math.min(80000, Math.max(0, Math.floor(kv[1] * 10000 + 0.5)));
  const k3 = Math.min(9000, Math.max(1500, Math.floor(kv[2] * 10000 + 0.5)));
  const k4 = Math.min(10000, Math.max(0, Math.floor(kv[3] * 10000 + 0.5)));
  const t = ((k1 * 256) / 10000) | 0;
  st.wr = t <= 256 ? 256 - t : 0;
  st.wd = t <= 256 ? t : 512 - t;
  const r = ((Math.min(k2, 40000) * 256) / 40000) | 0;
  st.prep = 262 + (((26214 - 262) * ((((r * r) >> 8) * r) >> 8)) >> 8);
  let s = (((k2 - 44000) * 256) / 28000) | 0;
  s = s < 0 ? 0 : s > 256 ? 256 : s;
  st.pcube = (s * s * (768 - 2 * s)) >> 16;
  st.f14 = ((k3 * 16384) / 10000) | 0;
  st.blurPos = 100 + (((k4 * 668) / 10000) | 0);
}

// blur the density to the Scatter knob and turn it into the multiples of the random density the LEDs read
function compose(st) {
  const lv = st.blurPos >> 8, fr = st.blurPos & 255;
  const SP = [0, 1, 2, 4];
  for (let d = 0; d < 2; d++) {
    const D = st.d[d];
    let lo = D, hi = D, a = st.p, b = st.q;
    for (let l = 1; l <= lv + 1 && l <= 3; l++) {
      blur(hi, a, st.t, SP[l]);
      lo = hi;
      hi = a;
      const x = a;
      a = b;
      b = x;
    }
    if (lv === 3) lo = hi;
    const G = st.g[d];
    const mult = MULT[d];
    const qlo = lv >= 1 ? QN[lv] : null, qhi = QN[lv + 1 <= 3 ? lv + 1 : 3];
    for (let j = 0; j <= N + 1; j++) {
      const row = (j + OFF) * NS + OFF;
      for (let i = 0; i <= N + 1; i++) {
        const n = row + i;
        const flo = qlo ? ((lo[n] >> 4) * qlo[n]) >> 8 : D[n] >> 4;
        const fhi = ((hi[n] >> 4) * qhi[n]) >> 8;
        let w = ((256 - fr) * flo + fr * fhi) >> 8;
        if (w > 900000) w = 900000;
        const v = (w * mult) >> 16;
        G[n] = v > 4095 ? 4095 : v;
      }
    }
  }
}

export function setup(params) {
  params.st = newState();
}

function prerun(st, kv) {
  for (let g = 0; g < NG; g++) {
    randomOrientation(rng(st));
    const o = g * 6;
    st.gr[o] = a1x;
    st.gr[o + 1] = a1y;
    st.gr[o + 2] = a1z;
    st.gr[o + 3] = a2x;
    st.gr[o + 4] = a2y;
    st.gr[o + 5] = a2z;
    st.gu[g] = rng(st) & 255;
  }
  retune(st, kv);
  for (let i = 0; i < PRE_TICKS; i++) tick(st);
  st.ready = true;
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0.15, 0.06];
  if (!st.ready) prerun(st, kv);
  retune(st, kv);
  st.acc += Math.round(dt * 1e6);
  let n = 0;
  while (st.acc >= STEP_US && n < MAXSTEP) {
    st.acc -= STEP_US;
    tick(st);
    n++;
  }
  if (st.acc >= STEP_US) st.acc = 0;
  compose(st);
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const V = st.v;
  for (let y = 0; y < H; y++) {
    const xl = XL[y], fl = FL[y];
    if (xl > 31) {
      for (let x = 0; x < W; x++) display.setPixel(x, y, 0, 0, 0);
      continue;
    }
    const disc = y < 64 ? 0 : 1;
    const G = st.g[disc];
    const om = (disc ? y - 62 : y) * W;
    const gy = GY[y];
    const fy = gy & 255;
    const row = ((gy >> 8) + OFF) * NS + OFF;
    if (fl < 32) {
      // down the node columns this row's colour reads, the share fy of the way to the next row
      const j1 = (GX[63 - fl] >> 8) + 1;
      for (let j = GX[fl] >> 8; j <= j1; j++) {
        const t = G[row + j];
        V[j] = t + (((G[row + NS + j] - t) * fy) >> 8);
      }
    }
    for (let x = 0; x < W; x++) {
      let r = 0, g = 0, b = 0;
      if (x >= xl && x <= 63 - xl) {
        if (x >= fl && x <= 63 - fl) {
          const gx = GX[x];
          const fx = gx & 255;
          const n = gx >> 8;
          const t = V[n];
          const c = (t + (((V[n + 1] - t) * fx) >> 8)) * 3;
          r = COL[c];
          g = COL[c + 1];
          b = COL[c + 2];
        }
        const ov = OVM[om + x];
        if (ov) {
          r += (90 * ov) >> 8;
          g += (78 * ov) >> 8;
          b += (160 * ov) >> 8;
          if (r > 255) r = 255;
          if (g > 255) g = 255;
          if (b > 255) b = 255;
        }
      }
      display.setPixel(x, y, r, g, b);
    }
  }
}
