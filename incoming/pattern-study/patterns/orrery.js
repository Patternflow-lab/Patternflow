// ===== Patternflow pattern =====
// Title:   Orrery
// Family:  orrery
// Idea:    A brass clockwork orrery seen from a raised angle, a hot sun on a dark teal table with up to eight brass arms that each carry a jewel planet round its own orbit, every period set by whole teeth of the gear train drawn below the table, so the planets fall into grand conjunctions, symmetrical fans and resonances that the eye can wait for, and flash a white glint between two planets as they pass.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the orrery, the clockwork model of the planets (George Graham and Thomas Tompion, c. 1704, year from memory); the gear sets, the tilt and the drawing original, pattern round 344
// Round:   344
// ===============================
// @matrix 64x128
// @knobs Planets=-3..3, Train=0..3, Tilt=-1..1, Moons=-0.4..2.6
//
// Knob 1: Planets. How many arms stand on the table, rounded: -3 is two, 0, the opening, five and 3 eight. The orbits are spread evenly from 9 to 24 LED, so two arms stand far apart on wide orbits and eight crowd in 2.1 LED apart, and the planets shrink from 7 LED across to 4.8 as they multiply. A planet added or taken away grows or fades over half a second while the others glide to their new orbits. The planets that remain are spread over the whole of the gear set, so the fastest and the slowest of the set are always on the table.
// Knob 2: Train. Which gear set drives the arms, 0 to 3, with the sets at the whole numbers and the rates blended between them; it opens at 2. At 0 each orbit is the square root of the golden ratio slower than the one inside it, so no two planets stand in a line twice. At 1 a loose solar system, four quick inner planets and four slow outer ones. At 2 the harmonic train 8:7:6:5:4:3:2:1, where the arms fan out in stars of two, three and four rays and come near one line again about every 48 s. At 3 a resonant chain, 8:6:4:3:2 and on, so planets two orbits apart are locked 2:1 and meet in the same places again and again. Between the sets nothing lines up and the figures slide into one another. The three gears at the foot change tooth for tooth with the rates.
// Knob 3: Tilt. How far the table is tipped from straight down. At -1 it is seen from above and every orbit is a circle, the outer one 48 LED across. At 0, the opening, it is tipped 35 degrees. At 1 it is tipped 78 degrees and the table is a flat ellipse 12 LED high, with its side showing, the arms lifted on the stem above it, and the planets passing in front of and behind the sun and each other. The planets are drawn back to front, and each throws a shadow on the table.
// Knob 4: Moons. A brass ring round a planet with pearl beads on it, from the outside planet in. At -0.4 there are none. At the opening, 0.06, the outer half of the planets have a ring with one bead, and by 2.6 every planet has a ring with three beads that turns round it once in 6 to 10 s. The ring grows with the bead count, and tips with the table so the beads pass behind their planet and in front of it.
//
// The picture. A table of dark teal enamel with a brass rim, a hot sun in the middle on a stem above it, one brass arm for each planet, tapering from 3 LED at the sun to 2 at the tip, with a lit upper edge, and a jewel for each planet: sapphire, ruby, emerald, amethyst, aquamarine, rose quartz, peridot and topaz. A glass planet is lit from the sun, so its bright side always faces in, with a white spot of the sun on it. Each orbit is a faint pale band on the table; the planet's shadow lies on the table below it. When two neighbouring planets come within 16 degrees of each other a near-white glint flares along the line between them, brightest when they are in line.
//
// The train. The three gears under the table are the first three planets' gears: the middle one, 6 to 12 teeth, turns with the innermost planet, and the left and right ones turn the other way at the ratio of that planet to the second and the third, as near as whole teeth allow (6 to 22 teeth). The rims are drawn from the tooth count by an angle test, so a tooth that moves off its place on the rim is a tooth that has gone into a gap on the next gear.
//
// Time. Every arm's angle is a 32-bit phase that gains its rate in whole phase steps per microsecond: the fastest turns in 6 s, the slowest in 43 s to 160 s, depending on the set, and the base rate is fixed. Each planet's rate is a hair off its set's whole number, up to 1.4 %, so the figures a harmonic train makes slide round the table and never come back the same. The arms open a third of the set's 48 s on, a star of three rays. The bead rings run on clocks of their own.
//
// The device twin, orrery.h, draws the same frames: the sprites and the lines are integer arithmetic on a 1024-step sine, a square-root table and an arctangent table built at load, and the clocks are 32-bit integers that wrap by themselves.

const W = 64;
const H = 128;
const CXQ = 8192; // the axis of the table, x = 32 LED, Q8 LED
const YC = 50; // the table's centre row
const HUBH = 8; // the arms stand this many LED above the table
const RT = 30; // table radius
const RMIN = 9;
const RMAX = 24;
const CYG2 = 227; // the gears' centre row, in half LED
const US_MAX = 250000;
const THR = 2949; // a conjunction glint shows inside this angle, Q16 turns (16 degrees)

// sine in Q14, 1024 steps a turn
const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);
// sqrt(i / 256) in Q8
const SQ = new Uint16Array(513);
for (let i = 0; i < 513; i++) SQ[i] = Math.round(Math.sqrt(i / 256) * 256);
// the arctangent of i / 256 in 1/1024 of a turn (0 to 128)
const AT = new Uint8Array(257);
for (let i = 0; i < 257; i++) AT[i] = Math.round((Math.atan(i / 256) * 1024) / (2 * Math.PI));
// a gear's rim radius for a tooth count, in half LED: the pitch is 3.4 LED a tooth and the tooth stands 1 LED above the rim, so 2 (N 3.4 / 2 pi - 0.5) rounded
const RB2 = Int32Array.of(-1, 0, 1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 20, 21, 22, 23, 24);
// the ground, a row at a time, ink teal darkening downwards
const GROUND = new Uint8Array(H * 3);
for (let y = 0; y < H; y++) {
  GROUND[y * 3] = 8 - (((4 * y + 63) / 127) | 0);
  GROUND[y * 3 + 1] = 24 - (((12 * y + 63) / 127) | 0);
  GROUND[y * 3 + 2] = 32 - (((16 * y + 63) / 127) | 0);
}
// the sun's warm light on the wall: by squared distance in half LED, 8 to the step
const HALO = new Uint8Array(1152);
for (let i = 0; i < 1152; i++) {
  const d = Math.sqrt(i * 2);
  HALO[i] = Math.round(255 * 0.8 * Math.exp(-((d / 20) * (d / 20))) * Math.max(0, 1 - d / 48));
}
// the corona, by squared distance in Q16 LED, 8192 to the step
const CORONA = new Uint8Array(1152);
for (let i = 0; i < 1152; i++) {
  const d = Math.sqrt(i * 8192) / 256;
  const g = 0.55 * Math.exp(-((d / 6) * (d / 6))) + 0.25 * Math.exp(-d / 10);
  const v = 255 * g * (1 - d / 12) * (1 - d / 12) * 1.6;
  CORONA[i] = d >= 12 ? 0 : Math.round(v > 255 ? 255 : v);
}
// the table top by squared distance from its axis in LED, 2 to the step: teal at the rim, warm under the sun, a brass rim
const SURF = new Uint8Array(451 * 3);
{
  const TEAL = [8, 30, 38], WARM = [78, 58, 30];
  for (let i = 0; i < 451; i++) {
    const d = Math.sqrt(i * 2);
    let c;
    if (d > 29.3) c = [108, 76, 30];
    else if (d > 28.1) c = [176, 128, 50];
    else {
      const g = Math.pow(1 - d / 28, 3.2);
      c = [0, 1, 2].map((k) => Math.round(TEAL[k] + (WARM[k] - TEAL[k]) * g));
    }
    SURF[i * 3] = c[0];
    SURF[i * 3 + 1] = c[1];
    SURF[i * 3 + 2] = c[2];
  }
}
// the sun's disc by squared radius, Q8: white hot at the heart, gold, orange, a red edge
const SUNCOL = new Uint8Array(257 * 3);
{
  const stops = [[0, 255, 252, 225], [96, 255, 214, 92], [192, 255, 132, 34], [256, 205, 60, 18]];
  for (let i = 0; i < 257; i++) {
    let s = 0;
    while (s < 2 && i > stops[s + 1][0]) s++;
    const a = stops[s], b = stops[s + 1];
    for (let k = 0; k < 3; k++) SUNCOL[i * 3 + k] = a[k + 1] + ((((b[k + 1] - a[k + 1]) * (i - a[0])) / (b[0] - a[0])) | 0);
  }
}

// gear sets, Q12 turns per 47.7 s, innermost first: golden, solar, harmonic, resonant chain
const SETS = [
  Int32Array.of(24576, 19320, 15189, 11941, 9387, 7380, 5802, 4561),
  Int32Array.of(23347, 15155, 12288, 9257, 4014, 2662, 1679, 1229),
  Int32Array.of(32768, 28672, 24576, 20480, 16384, 12288, 8192, 4096),
  Int32Array.of(32768, 24576, 16384, 12288, 8192, 6144, 4096, 3072),
];
// every planet's rate is a hair off its set's, Q12 of the rate (between -1.2 % and +1.4 %)
const DET = Int32Array.of(46, -36, 56, -25, 40, -50, 30, -42);
// planet diameter by count, Q8 LED, and by rank, Q8
const DIAN = Int32Array.of(0, 0, 1792, 1741, 1638, 1536, 1434, 1331, 1229);
const SIZE = Int32Array.of(218, 243, 256, 230, 287, 276, 251, 256);
const JEWEL = [0x3c78ff, 0xeb2850, 0x28cd78, 0xaf55eb, 0x46d7e1, 0xfa7daf, 0xc3e650, 0xffaf28];
const MOONR = 512; // a moon bead's radius, Q8 LED
const MOONRATE = Int32Array.of(430, 467, 504, 541, 578, 615, 652, 689); // moon clocks, phase steps a microsecond
// the turned column under the table: fraction of its length (Q8) and half width (Q8 LED)
const COL_F = Int32Array.of(0, 12, 14, 70, 120, 170, 196, 198, 214, 216, 256);
const COL_W = Int32Array.of(820, 820, 410, 410, 760, 410, 410, 860, 860, 410, 410);
const RING = 0xe4b256;
const BRASS = 0xb88030, BRASS_HI = 0xffd678, BRASS_LO = 0x6e4e1c;
const GLINT_HI = 0xfff4cc;

let FB = null;
let MASK = null;

function newState() {
  return {
    ready: false,
    fb: new Uint8Array(W * H * 3),
    mask: new Uint8Array(W * H),
    ph: new Uint32Array(8),
    mph: new Uint32Array(8),
    rcur: new Int32Array(8), // orbit radius now, Q8 LED
    dcur: new Int32Array(8), // planet diameter now, Q8 LED (0 when it is not on the table)
    n: 5,
    alpha: 100,
    moonE: 0,
    nA: 0, nB: 0, nC: 0, phB: 0, phC: 0,
    sunA: 0, sunB: 0x5a827999,
    order: new Int32Array(9),
    key: new Int32Array(9),
  };
}

const clampi = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const first = !st.ready;
  const n = clampi(5 + Math.floor(clampi(kv[0], -3, 3) + 0.5), 2, 8);
  const trainQ = Math.floor(clampi(kv[1], 0, 3) * 256 + 0.5);
  const tiltQ = Math.floor(clampi(kv[2], -1, 1) * 256 + 0.5);
  st.moonE = Math.floor((clampi(kv[3], -0.4, 2.6) + 0.4) * 256 + 0.5);
  st.alpha = tiltQ < 0 ? 100 + ((100 * tiltQ) >> 8) : 100 + ((122 * tiltQ) >> 8);
  st.n = n;
  const us = clampi(Math.round(dt * 1e6), 0, US_MAX);

  // this frame's rates: the sets blended, spread over the planets that stand
  const a = trainQ >= 768 ? 2 : trainQ >> 8;
  const t = trainQ - a * 256;
  const sa = SETS[a], sb = SETS[a + 1];
  const x = us * 90;
  const F = new Int32Array(8);
  let inc0 = 0;
  for (let i = 0; i < 8; i++) {
    const s = i < n ? ((i * 14 + (n - 1)) / (2 * (n - 1))) | 0 : 7;
    const f = (sa[s] * (256 - t) + sb[s] * t) >> 8;
    F[i] = f;
    const fd = f + ((f * DET[i]) >> 12);
    const inc = (x >> 12) * fd + (((x & 4095) * fd) >> 12);
    if (i === 0) inc0 = inc;
    if (first) {
      // open a third of the gear set's turn on, so that the arms stand in a star of three rays and not in one line
      st.ph[i] = Math.imul(f, 349525) >>> 0;
      st.mph[i] = Math.imul(i + 1, 0x9e3779b9) >>> 0;
    }
    st.ph[i] += inc;
    st.mph[i] += us * MOONRATE[i];
    // the orbit and the planet's size head for where this count puts them
    const rt = i < n ? RMIN * 256 + (((RMAX - RMIN) * 256 * i) / (n - 1)) | 0 : RMAX * 256;
    const dt2 = i < n ? clampi((DIAN[n] * SIZE[i]) >> 8, 1024, 1792) : 0;
    if (first) {
      st.rcur[i] = rt;
      st.dcur[i] = dt2;
    } else {
      const sr = (us * 6291) >> 20, sd = (us * 3355) >> 10 >> 10;
      st.rcur[i] += clampi(rt - st.rcur[i], -sr, sr);
      st.dcur[i] += clampi(dt2 - st.dcur[i], -sd, sd);
    }
  }
  st.sunA = (st.sunA + us * 1867) >>> 0;
  st.sunB = (st.sunB + us * 1161) >>> 0;

  // the gears: the middle one is the innermost planet's, the two beside it turn the other way at the ratio of the next two
  const fA = F[0], fB = F[1], fC = F[2];
  const fMin = fB < fC ? fB : fC;
  const nA = clampi(((22 * fMin) / fA) | 0, 6, 12);
  const nB = clampi(((2 * nA * fA + fB) / (2 * fB)) | 0, 6, 22);
  const nC = clampi(((2 * nA * fA + fC) / (2 * fC)) | 0, 6, 22);
  if (nA !== st.nA || nB !== st.nB || nC !== st.nC) {
    // new tooth counts: put the two gears where their teeth go into the middle one's gaps
    const tA = Math.imul(st.ph[0], nA);
    st.phB = Math.floor((((nA & 1) * 2147483648 - tA) >>> 0) / nB);
    st.phC = Math.floor((((nC & 1) * 2147483648 - tA) >>> 0) / nC);
    st.nA = nA;
    st.nB = nB;
    st.nC = nC;
  } else {
    st.phB = (st.phB - Math.floor((inc0 * nA) / nB)) >>> 0;
    st.phC = (st.phC - Math.floor((inc0 * nA) / nC)) >>> 0;
  }
  st.ready = true;
}

// ---- pixels -----------------------------------------------------------

function mix(x, y, c, a) {
  if (a <= 0 || x < 0 || x >= W || y < 0 || y >= H) return;
  const i = (y * W + x) * 3;
  FB[i] += ((((c >> 16) & 255) - FB[i]) * a) >> 8;
  FB[i + 1] += ((((c >> 8) & 255) - FB[i + 1]) * a) >> 8;
  FB[i + 2] += (((c & 255) - FB[i + 2]) * a) >> 8;
}

function put(x, y, c) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const i = (y * W + x) * 3;
  FB[i] = c >> 16;
  FB[i + 1] = (c >> 8) & 255;
  FB[i + 2] = c & 255;
}

// a tapering line: coordinates and widths in Q8 LED, the side towards the upper left lit, the far side shaded
function thickLine(x0, y0, x1, y1, w0, w1, body, edge, shade, alpha) {
  const swap = Math.abs(y1 - y0) > Math.abs(x1 - x0);
  let u0 = swap ? y0 : x0, v0 = swap ? x0 : y0, u1 = swap ? y1 : x1, v1 = swap ? x1 : y1;
  if (u1 < u0) {
    let q = u0; u0 = u1; u1 = q;
    q = v0; v0 = v1; v1 = q;
    q = w0; w0 = w1; w1 = q;
  }
  const du = u1 - u0, dv = v1 - v0;
  if (du <= 0) return;
  const m = ((Math.abs(dv) * 256) / du) | 0;
  const fac = 256 + (((m * m) >> 8) * 106 >> 8);
  for (let c = (u0 + 127) >> 8; c * 256 + 128 <= u1; c++) {
    const tq = (((c * 256 + 128 - u0) * 65536) / du) | 0;
    const vc = v0 + ((dv * tq) >> 16);
    const hw = (((w0 + (((w1 - w0) * tq) >> 16)) * fac) >> 9);
    const lo = vc - hw, hi = vc + hw;
    const e1 = lo + (((hi - lo) * 85) >> 8), e2 = lo + (((hi - lo) * 185) >> 8);
    for (let r = lo >> 8; r * 256 < hi; r++) {
      const top = r * 256 > lo ? r * 256 : lo;
      const bot = r * 256 + 256 < hi ? r * 256 + 256 : hi;
      const cov = ((bot - top) * alpha) >> 8;
      if (cov <= 0) continue;
      const pc = r * 256 + 128;
      mix(swap ? r : c, swap ? c : r, pc < e1 ? edge : pc > e2 ? shade : body, cov);
    }
  }
}

// one planet's moons: handed out from the outside in as the knob rises
function moonsOf(st, i, n) {
  return clampi((st.moonE + (((255 * i) / (n - 1)) | 0)) >> 8, 0, 3);
}

// a 2 by 2 block in the orbit mask
function stamp(px, py, v) {
  const x0 = (px - 128) >> 8, y0 = (py - 128) >> 8;
  for (let dy = 0; dy < 2; dy++)
    for (let dx = 0; dx < 2; dx++) {
      const x = x0 + dx, y = y0 + dy;
      if (x >= 0 && x < W && y >= 0 && y < H) MASK[y * W + x] = v;
    }
}

// the turned brass column from row y0 to row y1, collars and a swelling on a slim neck
function column(y0, y1) {
  const len = (y1 - y0) * 256;
  if (len <= 0) return;
  for (let y = y0; y < y1; y++) {
    const f = (((y * 256 + 128 - y0 * 256) * 256) / len) | 0;
    let s = 0;
    while (s < 9 && f > COL_F[s + 1]) s++;
    const span = COL_F[s + 1] - COL_F[s];
    const hw = COL_W[s] + ((((COL_W[s + 1] - COL_W[s]) * (f - COL_F[s])) / span) | 0);
    const lo = CXQ - hw, hi = CXQ + hw;
    const e1 = lo + (((hi - lo) * 85) >> 8), e2 = lo + (((hi - lo) * 185) >> 8);
    for (let x = lo >> 8; x * 256 < hi; x++) {
      const top = x * 256 > lo ? x * 256 : lo;
      const bot = x * 256 + 256 < hi ? x * 256 + 256 : hi;
      const pc = x * 256 + 128;
      mix(x, y, pc < e1 ? BRASS_HI : pc > e2 ? BRASS_LO : BRASS, bot - top);
    }
  }
}

// a soft ellipse of one colour, Q8 LED centre and radii; alpha = k (1 - e2), at most amax
function blob(cxq, cyq, rxq, ryq, col, amax, k) {
  if (rxq < 64 || ryq < 32) return;
  const ix = (4194304 / rxq) | 0, iy = (4194304 / ryq) | 0;
  for (let y = (cyq - ryq) >> 8; y <= (cyq + ryq) >> 8; y++)
    for (let x = (cxq - rxq) >> 8; x <= (cxq + rxq) >> 8; x++) {
      const ex = (((x * 256 + 128 - cxq) * ix) >> 14), ey = (((y * 256 + 128 - cyq) * iy) >> 14);
      const e2 = (ex * ex + ey * ey) >> 8;
      if (e2 >= 256) continue;
      const al = (((256 - e2) * k) >> 8);
      mix(x, y, col, al > amax ? amax : al);
    }
}

// a glass ball: Q8 LED centre and radius, the light's direction on the screen (Q8), colour,
function jewel(xq, yq, prq, lx, ly, col, amb) {
  if (prq < 128) return;
  const pr2 = prq * prq;
  const inv = (1073741824 / pr2) | 0, invr = (4194304 / prq) | 0;
  const lim = ((pr2 * 19) / 10) | 0;
  const hx = (lx * 115) >> 8, hy = (ly * 115) >> 8;
  const cr = col >> 16, cg = (col >> 8) & 255, cb = col & 255;
  for (let y = (yq - prq - 256) >> 8; y <= (yq + prq + 256) >> 8; y++)
    for (let x = (xq - prq - 256) >> 8; x <= (xq + prq + 256) >> 8; x++) {
      const dxq = x * 256 + 128 - xq, dyq = y * 256 + 128 - yq;
      const d2 = dxq * dxq + dyq * dyq;
      if (d2 > lim) continue;
      const rho2 = (d2 * inv) >> 22;
      const rho = SQ[rho2 > 512 ? 512 : rho2];
      let cov = 128 + (((256 - rho) * prq) >> 8);
      if (cov <= 0) continue;
      if (cov > 256) cov = 256;
      const w = SQ[256 - (rho2 > 256 ? 256 : rho2)];
      const u = (dxq * invr) >> 14, v = (dyq * invr) >> 14;
      const dif = clampi((u * lx + v * ly + w * 120) >> 8, 0, 256);
      const li = amb + (((256 - amb) * dif) >> 8);
      let r = (cr * li) >> 8, g = (cg * li) >> 8, b = (cb * li) >> 8;
      const sx = u - hx, sy = v - hy;
      let sp = 256 - (((sx * sx + sy * sy) >> 8) * 7);
      if (amb < 64 && sp > 0) {
        sp = (sp * sp) >> 8;
        r += ((255 - r) * sp) >> 8;
        g += ((255 - g) * sp) >> 8;
        b += ((255 - b) * sp) >> 8;
      }
      mix(x, y, (r << 16) | (g << 8) | b, cov);
    }
}

// the angle of (x, y) from the x axis, anticlockwise with y up, in 1/1024 turn
function atan10(x, y) {
  const ax = x < 0 ? -x : x, ay = y < 0 ? -y : y;
  if (ax === 0 && ay === 0) return 0;
  const a = ay <= ax ? AT[((ay << 8) / ax) | 0] : 256 - AT[((ax << 8) / ay) | 0];
  if (y >= 0) return x >= 0 ? a : 512 - a;
  return x < 0 ? 512 + a : (1024 - a) & 1023;
}

// a brass gear: centre in half LED, tooth count, the tooth phase (turns of one tooth, 32 bit) and the spokes' angle
function gear(cx2, cy2, N, T, theta) {
  const rb = RB2[N], ro = rb + 2, ri = rb - 4;
  const ro2 = ro * ro, rb2 = rb * rb, ri2 = ri * ri;
  for (let y = (cy2 - ro) >> 1; y <= (cy2 + ro) >> 1; y++)
    for (let x = (cx2 - ro) >> 1; x <= (cx2 + ro) >> 1; x++) {
      const dx = 2 * x + 1 - cx2, dy = 2 * y + 1 - cy2;
      const d4 = dx * dx + dy * dy;
      if (d4 > ro2) continue;
      const lit = dx + dy;
      if (d4 > rb2) {
        const u = (Math.imul(atan10(dx, -dy) << 22, N) - T) >>> 0;
        if (u >= 2147483648) continue;
        put(x, y, lit < -(rb >> 1) ? 0xffd678 : lit > (rb >> 1) ? 0x8a6122 : 0xd4a43e);
      } else if (d4 >= ri2) put(x, y, lit < -(rb >> 1) ? 0xf0c35a : lit > (rb >> 1) ? 0x8a6122 : 0xc69436);
      else put(x, y, 0x241a10);
    }
  const cxq = cx2 * 128, cyq = cy2 * 128;
  if (rb >= 9) {
    const re = (rb - 3) * 128;
    for (let k = 0; k < 4; k++) {
      const a = (theta + k * 256) & 1023;
      thickLine(cxq, cyq, cxq + ((re * SIN[(a + 256) & 1023]) >> 14), cyq - ((re * SIN[a]) >> 14), 512, 512, BRASS, BRASS_HI, BRASS_LO, 256);
    }
  }
  for (let y = (cy2 - 6) >> 1; y <= (cy2 + 6) >> 1; y++)
    for (let x = (cx2 - 6) >> 1; x <= (cx2 + 6) >> 1; x++) {
      const dx = 2 * x + 1 - cx2, dy = 2 * y + 1 - cy2;
      const d4 = dx * dx + dy * dy;
      if (d4 <= 2) put(x, y, 0x3a2a12);
      else if (d4 <= 20) put(x, y, dx + dy < 0 ? 0xf6cf70 : 0xc99a3a);
    }
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  FB = st.fb;
  MASK = st.mask;
  const alpha = st.alpha;
  const ca = SIN[(alpha + 256) & 1023], sa = SIN[alpha]; // Q14
  const YS = YC * 256 - ((HUBH * 256 * sa) >> 14); // the arms' height, as a row, Q8
  const lift = YC * 256 - YS;
  const n = st.n;

  // ground and the warm light of the sun on the wall
  {
    const cy2 = YS >> 7;
    for (let y = 0; y < H; y++) {
      const dy = 2 * y + 1 - cy2, dy2 = dy * dy;
      const gr = GROUND[y * 3], gg = GROUND[y * 3 + 1], gb = GROUND[y * 3 + 2];
      for (let x = 0; x < W; x++) {
        const dx = 2 * x - 63;
        const i = (dx * dx + dy2) >> 3;
        const h = i < 1152 ? HALO[i] : 0;
        const o = (y * W + x) * 3;
        FB[o] = gr + ((66 * h) >> 8);
        FB[o + 1] = gg + ((42 * h) >> 8);
        FB[o + 2] = gb + ((16 * h) >> 8);
      }
    }
  }

  // the drive column under the table, down to the first gear
  const bq = (RT * 256 * ca) >> 14;
  const th = (5 * sa) >> 14;
  column(YC + (bq >> 8) + th - 2, (CYG2 >> 1) - 5);

  // the table: a side, then the top
  {
    const yA = (YC * 256 - bq) >> 8;
    const yB = ((YC * 256 + bq) >> 8) + th + 1;
    for (let y = yA < 0 ? 0 : yA; y <= (yB > H - 1 ? H - 1 : yB); y++) {
      const pc = y * 256 + 128;
      // the side: the ellipse as it stands th lower
      const dS = pc - (YC + th) * 256;
      const aS = dS < 0 ? -dS : dS;
      if (th > 0 && aS < bq) {
        const u = ((aS * 256) / bq) | 0;
        const hw = (RT * 256 * SQ[256 - ((u * u) >> 8)]) >> 8;
        for (let x = (CXQ - hw + 127) >> 8; x <= (CXQ + hw - 128) >> 8; x++) put(x, y, y * 256 + 128 > (YC + th) * 256 - 512 ? 0x5a3f16 : 0x7a5620);
      }
      const dT = pc - YC * 256;
      const aT = dT < 0 ? -dT : dT;
      if (aT >= bq) continue;
      const u = ((aT * 256) / bq) | 0;
      const hw = (RT * 256 * SQ[256 - ((u * u) >> 8)]) >> 8;
      const ypl = ((dT < 0 ? -u : u) * RT);
      const yp2 = ypl * ypl;
      for (let x = (CXQ - hw + 127) >> 8; x <= (CXQ + hw - 128) >> 8; x++) {
        const dxq = x * 256 + 128 - CXQ;
        const idx = (dxq * dxq + yp2) >> 17;
        const k = (idx > 450 ? 450 : idx) * 3;
        let r = SURF[k], g = SURF[k + 1], b = SURF[k + 2];
        if (idx > 392) {
          const bst = ((dT < 0 ? -u : u) * 46) >> 8;
          r = clampi(r + bst, 0, 255);
          g = clampi(g + bst, 0, 255);
          b = clampi(b + bst, 0, 255);
        }
        put(x, y, (r << 16) | (g << 8) | b);
      }
    }
  }

  // the orbits, faint bands, drawn into a mask and laid over the table afterwards
  MASK.fill(0);
  for (let i = 0; i < 8; i++) {
    if (st.dcur[i] < 256) continue;
    const r = st.rcur[i];
    const stride = clampi((37556 / r) | 0, 1, 64);
    for (let q = 0; q < 1024; q += stride) stamp(CXQ + ((r * SIN[(q + 256) & 1023]) >> 14), YS - ((((r * SIN[q]) >> 14) * ca) >> 14), i + 1);
  }

  // the shadows the planets throw on the table, and the stem and its foot
  for (let i = 0; i < 8; i++) {
    if (st.dcur[i] < 512) continue;
    const a = st.ph[i] >>> 22;
    const px = CXQ + ((st.rcur[i] * SIN[(a + 256) & 1023]) >> 14);
    const py = YS - ((((st.rcur[i] * SIN[a]) >> 14) * ca) >> 14) + lift;
    const rx = (st.dcur[i] * 5) >> 3;
    blob(px, py, rx, (rx * ca) >> 14, 0x02080c, 150, 256);
  }
  blob(CXQ, YC * 256, 1400, (1400 * ca) >> 14, 0x8a6122, 256, 1280);
  thickLine(CXQ, YS, CXQ, YC * 256, 640, 640, BRASS, BRASS_HI, BRASS_LO, 256);

  // the orbit bands over the table
  {
    const rb = ((RMAX * ca) >> 14) + 4;
    const y0 = (YS >> 8) - rb, y1 = (YS >> 8) + rb;
    for (let y = y0 < 0 ? 0 : y0; y <= (y1 > H - 1 ? H - 1 : y1); y++)
      for (let x = 2; x < 62; x++) {
        const m = MASK[y * W + x];
        if (m === 0) continue;
        const fade = st.dcur[m - 1] >> 2;
        mix(x, y, 0xa6dcd2, ((fade > 256 ? 256 : fade) * 50) >> 8);
      }
  }

  // the sun's corona
  {
    const fl = (SIN[st.sunA >>> 22] + SIN[st.sunB >>> 22]) >> 1;
    const gain = 256 + (fl >> 6);
    const sx = CXQ, sy = YS;
    for (let y = (sy - 3072) >> 8; y <= (sy + 3072) >> 8; y++)
      for (let x = (sx - 3072) >> 8; x <= (sx + 3072) >> 8; x++) {
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        const dxq = x * 256 + 128 - sx, dyq = y * 256 + 128 - sy;
        const i = (dxq * dxq + dyq * dyq) >> 13;
        if (i >= 1152) continue;
        const c = (CORONA[i] * gain) >> 8;
        const o = (y * W + x) * 3;
        FB[o] = clampi(FB[o] + ((255 * c) >> 8), 0, 255);
        FB[o + 1] = clampi(FB[o + 1] + ((150 * c) >> 8), 0, 255);
        FB[o + 2] = clampi(FB[o + 2] + ((50 * c) >> 8), 0, 255);
      }
  }

  // the planets and the sun, back to front
  const px = new Int32Array(8), py = new Int32Array(8);
  let cnt = 0;
  const order = st.order, key = st.key;
  for (let i = 0; i < 8; i++) {
    if (st.dcur[i] < 256) continue;
    const a = st.ph[i] >>> 22;
    px[i] = CXQ + ((st.rcur[i] * SIN[(a + 256) & 1023]) >> 14);
    py[i] = YS - ((((st.rcur[i] * SIN[a]) >> 14) * ca) >> 14);
    const k = -SIN[a];
    let j = cnt++;
    while (j > 0 && key[j - 1] > k) {
      key[j] = key[j - 1];
      order[j] = order[j - 1];
      j--;
    }
    key[j] = k;
    order[j] = i;
  }
  {
    let j = cnt++;
    while (j > 0 && key[j - 1] > 0) {
      key[j] = key[j - 1];
      order[j] = order[j - 1];
      j--;
    }
    key[j] = 0;
    order[j] = 8;
  }
  const fl = (SIN[st.sunA >>> 22] + SIN[st.sunB >>> 22]) >> 1;
  for (let o = 0; o < cnt; o++) {
    const i = order[o];
    if (i === 8) {
      const rq = 1330 + (fl >> 9);
      const pr2 = rq * rq, inv = (1073741824 / pr2) | 0;
      const lim = ((pr2 * 19) / 10) | 0;
      for (let y = (YS - rq - 256) >> 8; y <= (YS + rq + 256) >> 8; y++)
        for (let x = (CXQ - rq - 256) >> 8; x <= (CXQ + rq + 256) >> 8; x++) {
          const dxq = x * 256 + 128 - CXQ, dyq = y * 256 + 128 - YS;
          const d2 = dxq * dxq + dyq * dyq;
          if (d2 > lim) continue;
          const rho2 = (d2 * inv) >> 22;
          const rho = SQ[rho2 > 512 ? 512 : rho2];
          const cov = clampi(128 + (((256 - rho) * rq) >> 8), 0, 256);
          const k = (rho2 > 256 ? 256 : rho2) * 3;
          mix(x, y, (SUNCOL[k] << 16) | (SUNCOL[k + 1] << 8) | SUNCOL[k + 2], cov);
        }
      continue;
    }
    const a = st.ph[i] >>> 22;
    const cs = SIN[(a + 256) & 1023], sn = SIN[a];
    const X = px[i], Y = py[i];
    thickLine(CXQ, YS, X, Y, 819, 563, BRASS, BRASS_HI, BRASS_LO, 256);
    const lx = -(cs >> 6), ly = ((sn * ca) >> 14) >> 6;
    // the moons: a brass ring round the planet with the beads on it, as many as the knob says; the far half of the ring and the beads on it first
    const mn = moonsOf(st, i, n);
    const rho = (st.dcur[i] >> 1) + 700 + (mn > 0 ? mn - 1 : 0) * 450;
    const m0 = st.mph[i] >>> 22;
    const stride = clampi((37556 / rho) | 0, 1, 64);
    for (let pass = 0; pass < 2; pass++) {
      if (mn > 0)
        for (let q = pass === 0 ? 0 : 512; q < (pass === 0 ? 512 : 1024); q += stride) {
          const qa = q & 1023;
          const ax = X + ((rho * SIN[(qa + 256) & 1023]) >> 14), ay = Y - ((((rho * SIN[qa]) >> 14) * ca) >> 14);
          const x0 = (ax - 128) >> 8, y0 = (ay - 128) >> 8;
          put(x0, y0, RING); put(x0 + 1, y0, RING); put(x0, y0 + 1, RING); put(x0 + 1, y0 + 1, RING);
        }
      for (let k = 0; k < mn; k++) {
        const ma = (m0 + ((k * 1024) / mn | 0)) & 1023;
        if ((SIN[ma] > 0) !== (pass === 0)) continue;
        jewel(X + ((rho * SIN[(ma + 256) & 1023]) >> 14), Y - ((((rho * SIN[ma]) >> 14) * ca) >> 14), MOONR, lx, ly, 0xfff0cc, 120);
      }
      if (pass === 0) jewel(X, Y, st.dcur[i] >> 1, lx, ly, JEWEL[i], 40);
    }
  }

  // the glints between planets in line
  for (let i = 0; i + 1 < n; i++) {
    if (st.dcur[i] < 512 || st.dcur[i + 1] < 512) continue;
    const d = (st.ph[i] - st.ph[i + 1]) >> 16;
    const ad = d < 0 ? -d : d;
    if (ad >= THR) continue;
    let w = 256 - ((ad * 256 / THR) | 0);
    w = (w * w) >> 8;
    const am = ((st.ph[i] >>> 22) - (d >> 7)) & 1023;
    const cs = SIN[(am + 256) & 1023], sn = SIN[am];
    const rm = (st.rcur[i] + st.rcur[i + 1]) >> 1;
    const mx = CXQ + ((rm * cs) >> 14);
    const my = YS - ((((rm * sn) >> 14) * ca) >> 14);
    const hl = 768 + ((w * 900) >> 8);
    const ux = (hl * cs) >> 14;
    const uy = (((hl * sn) >> 14) * ca) >> 14;
    thickLine(mx - ux, my + uy, mx + ux, my - uy, 640, 640, GLINT_HI, 0xffffff, GLINT_HI, w);
    // and a shorter flare across it
    const vx = (hl * sn) >> 15;
    const vy = (hl * cs) >> 15;
    thickLine(mx - vx, my - vy, mx + vx, my + vy, 512, 512, GLINT_HI, 0xffffff, GLINT_HI, w);
  }

  // the gear train under the table: the middle gear turns with the innermost planet
  {
    const rA = RB2[st.nA], rB = RB2[st.nB], rC = RB2[st.nC];
    const tA = Math.imul(st.ph[0], st.nA);
    const tB = Math.imul(st.phB, st.nB);
    const tC = Math.imul(st.phC, st.nC);
    gear(64 - (rA + rB + 2), CYG2, st.nB, tB, st.phB >>> 22);
    gear(64 + (rA + rC + 2), CYG2, st.nC, tC, st.phC >>> 22);
    gear(64, CYG2, st.nA, tA, st.ph[0] >>> 22);
  }

  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, FB[o], FB[o + 1], FB[o + 2]);
    }
}
