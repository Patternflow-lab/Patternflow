// ===== Patternflow pattern =====
// Title:   Roche Spill
// Family:  rochelobe
// Idea:    A hot gas giant so close to its star that the tide has pulled it into its Roche lobe, a teardrop with one point at the star below and one away from it, seen from a probe above the orbit: the face glows by its own heat, white at the point under the star, orange and red where an equatorial jet drags the heat round the left limb and onto the night side, dark clouds that condense on the night side ride the jet in at the right limb and burn off as they cross the hot face, and gas leaks out of both points, an S of two pink streams that ooze from the tips, bend the way the planet turns and whip away off the panel, the lower one fed in gulps.
// Author:  patternflow-lab
// Date:    2026-12-11
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the hot Jupiters WASP-12b, which fills most of its Roche lobe and seems to lose gas to its star (Li et al., Nature 2010; Fossati et al. 2010, from memory), and WASP-103b, whose tidal stretch CHEOPS measured (Barros et al., 2022, from memory); the planet is invented: it fills its lobe to the brim, its surface is the Hill-approximation equipotential turned round the line to the star, its streams follow Hill's equations from both Lagrange points (integrated once, offline, into the table below), its heat is a map relaxed toward the star's warmth and carried by a jet, and its clouds are invented; original, pattern round 417
// Round:   417
// ===============================
// @matrix 64x128
// @knobs Margin=0..1, Jet=0..4, Tilt=-1..1, Envelope=-1..1
//
// Knob 1: Margin. How far the planet sits inside its Roche lobe. At 0 it fills it to the brim, a teardrop pointed at both ends with gas pouring from both points; at a third it is an egg whose atmosphere only reaches the inner point in a thin pink funnel and the streams are threads; at 1 it has shrunk deep inside the lobe, which stays where it was, to a round ball two thirds as wide, quiet, with no stream at all.
// Knob 2: Jet. How fast the equatorial jet runs. At 0 there is no wind: the heat sits as a white cap on the point under the star, the night side is black but for the plumes glowing where they rose, and the clouds stay where they form; at 2 the jet laps the planet in 27 seconds, the hot spot leans onto the left limb and the plumes are drawn into streaks; at 4 it laps in 5, the heat is spread round the whole planet, dull red and orange, and everything on it is wound into spirals.
// Knob 3: Tilt. Where the probe sits on its way round the planet. At -1 it looks straight down on the orbit, the streams draw a full S and the jet circles the middle of the face; at 0 it is 40 degrees off that; at about a half it crosses the orbit's plane, where the streams fall straight in line with the points; at 1 it looks up from 40 degrees below the plane, the S drawn the other way and the jet running the other way across the face.
// Knob 4: Envelope. How tall the planet's atmosphere stands. At -1 the edge is sharp, the streams are fine threads and almost nothing leaves once the planet sits below the brim; at 0 a pink haze rims the limb and fills the points; at 1 the haze is a glowing cocoon, the streams are broad and even a planet well inside its lobe still leaks.

const W = 64;
const H = 128;
const RH = 560; // the Hill radius, the lobe's half length, 35 LEDs in 16ths
const CX0 = 512; // the planet's centre at rest, in 16ths of an LED
const CY0 = 896;
const TU = 2400; // ms per unit of Hill time (one over the orbital rate): the orbit is 15 seconds
const NJ = 32; // the heat map's latitudes
const NK = 128; // and longitudes
const TURN = 8388608; // a longitude offset's full turn, 2^23

// The stream from the inner Lagrange point, by Hill's equations from a start at 0.12 of the Hill speed, sampled where it
// reaches 1 + k/16 Hill radii from the planet's centre along the line to the star: how far it has swung sideways
// (Q12 of the Hill radius), when it got there (Q12 of Hill time) and how bright the gas is by then (Q12), as it
// speeds up and spreads. The outer stream is the same path turned half round the planet.
const PB = [0, 101, 278, 463, 651, 842, 1039, 1240, 1447, 1659, 1878, 2102, 2333, 2571, 2814, 3064, 3320, 3583, 3851, 4127, 4408, 4696, 4991, 5292, 5599, 5913, 6234, 6561, 6895, 7235, 7582, 7935, 8296, 8663, 9037, 9418, 9806, 10201, 10602, 11011, 11428];
const PT = [0, 1825, 2918, 3634, 4164, 4587, 4941, 5248, 5519, 5764, 5988, 6194, 6387, 6568, 6739, 6901, 7056, 7204, 7346, 7484, 7616, 7745, 7870, 7991, 8110, 8225, 8338, 8448, 8557, 8663, 8767, 8870, 8971, 9071, 9169, 9266, 9361, 9456, 9549, 9642, 9733];
const PG = [4096, 3394, 2864, 2556, 2351, 2202, 2086, 1994, 1917, 1852, 1797, 1748, 1704, 1665, 1630, 1599, 1569, 1543, 1518, 1495, 1473, 1453, 1434, 1416, 1399, 1383, 1368, 1354, 1340, 1327, 1314, 1302, 1291, 1280, 1269, 1259, 1249, 1239, 1230, 1221, 1212];
const NP = 40; // the last segment
const GCAP = 3584; // LEDs the planet can cover: its widest row is 47, and it spans at most 70 rows

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// the sine of an angle in 1/262144 of a turn, interpolated, Q12
function s12(a8) {
  const i = (a8 >> 8) & 1023;
  const f = a8 & 255;
  const s0 = SIN[i];
  const s1 = SIN[(i + 1) & 1023];
  return (s0 + (((s1 - s0) * f) >> 8)) >> 2;
}
function c12(a8) {
  return s12(a8 + 65536);
}

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function isqrt(n) {
  if (n <= 0) return 0;
  let x = 1;
  while (x * x <= n) x <<= 1;
  let lo = x >> 1;
  let hi = x;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

// sqrt(1 - t^2) by t (Q12, index t >> 2), Q12
const ZT = new Int32Array(1025);
for (let i = 0; i <= 1024; i++) ZT[i] = isqrt(16777216 - 16 * i * i);
// 1 / sqrt(1 + s^2) by the slope s (index |s| >> 6 of Q12, up to 8), Q12
const KT = new Int32Array(513);
for (let i = 0; i <= 512; i++) KT[i] = Math.floor(16777216 / isqrt(16777216 + 4096 * i * i));
// the arctangent of i/256 in 1/32768 of a turn (0 to 4096), found by walking the sine table
const ATN = new Int32Array(257);
{
  let i = 0;
  for (let j = 0; j <= 4096 && i <= 256; j++) {
    const s = s12(j * 8);
    const c = c12(j * 8);
    while (i <= 256 && i * c <= s * 256) {
      ATN[i] = j;
      i++;
    }
  }
  while (i <= 256) ATN[i++] = 4096;
}
// a latitude in 256ths of the heat map's rows, by its sine (index (s + 4096) >> 5)
const ASN = new Int32Array(257);
{
  let i = 0;
  for (let j = -8192; j <= 8192 && i <= 256; j++) {
    // j in 1/32768 of a turn, from -90 to +90 degrees
    const s = s12(j * 8);
    while (i <= 256 && i * 32 - 4096 <= s) {
      ASN[i] = Math.floor(((j + 8192) * NJ * 256) / 16384);
      i++;
    }
  }
  while (i <= 256) ASN[i++] = NJ * 256 - 1;
}
// exp(-i/32), Q12, by repeated multiplication so both twins build the same table
const HX = new Int32Array(257);
{
  let e = 4096 << 4;
  for (let i = 0; i <= 256; i++) {
    HX[i] = e >> 4;
    e = Math.floor((e * 63519) / 65536);
  }
}
// three over the radius, Q12, by the radius squared (Q12, index r2 >> 5, to 4), for the potential outside the planet
const P3 = new Int32Array(512);
for (let i = 0; i < 512; i++) {
  const r = isqrt((i * 32 + 16) * 4096); // Q12
  P3[i] = Math.floor(50331648 / r);
}
// the cos of each longitude column (Q12) and the cos and sin of each latitude row
const CK = new Int32Array(NK);
for (let k = 0; k < NK; k++) CK[k] = c12(k * 2048 + 1024);
const CJ = new Int32Array(NJ);
const JW = new Int32Array(NJ); // how fast the jet runs at that latitude, Q12: a broad equatorial jet, a sixth as fast at the poles
for (let j = 0; j < NJ; j++) {
  const a8 = (j * 2 + 1 - NJ) * 2048; // the row's centre, from -87 to +87 degrees
  CJ[j] = c12(a8);
  const c2 = (CJ[j] * CJ[j]) >> 12;
  JW[j] = 700 + ((3396 * c2) >> 12);
}
// the warmth the star leaves at a place by the cos of its angle from the point under the star (index (c + 4096) >> 5):
// the star is 19 degrees across in this sky, so the day reaches past the terminator, and the heat goes as the
// square root of the light, softer than the fourth root radiative balance would give so the day fades into the
// night over a few LEDs instead of a line. Q12, 0 cold to 4096 white hot
const TEQ = new Int32Array(257);
for (let i = 0; i <= 256; i++) {
  const c = i * 32 - 4096;
  let u = (((c + 1365) * 4096) / 5461) | 0; // the star's disc above the horizon, roughly
  if (u < 0) u = 0;
  if (u > 4096) u = 4096;
  const q = isqrt(u * 4096);
  TEQ[i] = 400 + ((3560 * q) >> 12);
}
// how fast a place sheds or takes up heat by its temperature (index T >> 6): hot gas radiates fast, cold gas slowly.
// Per ms, Q20
const RT = new Int32Array(97);
for (let i = 0; i <= 96; i++) RT[i] = 90 + ((i * i * 13) >> 6);
// the heat glow: black, deep red, red, orange, yellow, white, by T >> 4
const RAMP = new Int32Array(256 * 3);
{
  const A = [
    [0, 0, 0, 0],
    [30, 20, 0, 0],
    [60, 62, 3, 0],
    [104, 140, 18, 1],
    [150, 218, 60, 4],
    [196, 255, 128, 22],
    [232, 255, 196, 92],
    [255, 255, 236, 178],
  ];
  for (let i = 0; i < 256; i++) {
    let s = 0;
    while (s < A.length - 2 && i > A[s + 1][0]) s++;
    const a = A[s];
    const b = A[s + 1];
    const f = Math.floor(((i - a[0]) * 256) / (b[0] - a[0]));
    for (let c = 0; c < 3; c++) RAMP[i * 3 + c] = a[c + 1] + (((b[c + 1] - a[c + 1]) * f) >> 8);
  }
}
// the gas: a dim violet-red, pink, then nearly white where it is thick, by brightness >> 4 (Q12 in)
const GAS = new Int32Array(256 * 3);
{
  const A = [
    [0, 0, 0, 0],
    [24, 44, 4, 26],
    [72, 150, 24, 84],
    [140, 236, 74, 140],
    [200, 255, 150, 190],
    [255, 255, 222, 236],
  ];
  for (let i = 0; i < 256; i++) {
    let s = 0;
    while (s < A.length - 2 && i > A[s + 1][0]) s++;
    const a = A[s];
    const b = A[s + 1];
    const f = Math.floor(((i - a[0]) * 256) / (b[0] - a[0]));
    for (let c = 0; c < 3; c++) GAS[i * 3 + c] = a[c + 1] + (((b[c + 1] - a[c + 1]) * f) >> 8);
  }
}
// a stream's cross-section, exp(-q^2) by q (index q >> 6 of Q12, to 2.5)
const XS = new Int32Array(161);
for (let i = 0; i <= 160; i++) {
  const q2 = (i * i) >> 4; // q^2 * 256
  XS[i] = q2 >= 2048 ? 0 : HX[q2 >> 3];
}
// 2^28 over the Hill radius, and for each column of the panel its distance from the planet's axis squared, in the
// Hill radius (Q24)
const INV = Math.floor(268435456 / RH);
const UQ2 = new Int32Array(W);
for (let x = 0; x < W; x++) {
  const u = x * 16 + 8 - CX0;
  const uq = ((u < 0 ? -u : u) * INV) >> 16;
  UQ2[x] = uq * uq;
}
// 65536 / i, for the arctangent's ratio when the divisor varies along the row
const RCP = new Int32Array(512);
RCP[0] = 65535;
for (let i = 1; i < 512; i++) RCP[i] = Math.floor(65536 / i);
// a smooth step 0 to 256 over 0 to 256
const SMOOTH = new Int32Array(257);
for (let i = 0; i <= 256; i++) SMOOTH[i] = (i * i * (768 - 2 * i)) >> 16;
// a gulp's shape over its length, 0 to 4096 and back (index 0 to 64)
const GULP = new Int32Array(65);
for (let i = 0; i <= 64; i++) GULP[i] = s12(i * 2048);
// a cloud puff's shape, exp(-d^2), by d^2 (index d2 >> 4 of Q8)
const PUFF = new Int32Array(65);
for (let i = 0; i <= 64; i++) PUFF[i] = i >= 64 ? 0 : HX[(i * 16) >> 4];

let st = null;
const RR = new Int32Array(W);
const GG = new Int32Array(W);
const BB = new Int32Array(W);

function newState() {
  return {
    built: false,
    first: true,
    tr: 0,
    tms: 0,
    acc: 0, // ms toward the next 16 ms tick of the streams
    k1s: 0,
    k2s: 0,
    k3s: 0,
    k4s: 0,
    tm: new Int32Array(NJ * NK), // the heat, Q12, each row in its own frame turning with the jet
    cl: new Int32Array(NJ * NK), // the clouds, 0 to 255
    cacc: 0, // the clouds' slow thinning, in 256ths of a step
    ma: new Int32Array(2), // ms since each half of the map last stepped
    par: 0, // and which half steps next
    off: new Int32Array(NJ), // where each row's frame has turned to, of TURN
    h1: new Int32Array(512), // what leaves the inner point, a 16 ms tick each, Q12
    h2: new Int32Array(512), // and the outer point
    hd: 0,
    f1: 0, // the flicker on each stream, Q12
    f2: 0,
    g1t: 0, // the gulp under way at each point: when it began, how long, how big
    g1d: 1,
    g1a: 0,
    g2t: 0,
    g2d: 1,
    g2a: 0,
    n1: 0, // when the next gulp comes
    n2: 0,
    flt: 0, // the star's flare: when it began, how long, how big
    fld: 1,
    fla: 0,
    nfl: 0,
    pacc: 0, // ms toward the next cloud puff
    qacc: 0, // and the next plume
    wp: new Int32Array(2), // the phases of the probe's slow wander
    // the frame
    cx: CX0,
    cy: CY0,
    rh: RH, // the Hill radius in 16ths of an LED
    inv: 0, // 2^28 / rh
    cc: 0, // the planet's level of the potential, Q12, positive
    ci: 0, // cos and sin of the tilt
    si: 0,
    hq: 737, // the envelope's scale in potential, Q12
    sw: 4096, // how wide the streams run, Q12
    eb: 1200, // how brightly the envelope glows
    ol: 5120, // and the oval it fills
    oa: 2621,
    ob: 5669,
    sb: 4096, // the base rate of spill, Q12
    fl: 4096, // the flare's gain, Q12
    rho: new Int32Array(H + 2), // the planet's half width at each row (16ths), rows -1 to 128
    // where each LED on the planet looks, kept until the tilt or the margin moves: its longitude (-1 off the planet),
    // its latitude in 256ths of the map's rows, and how squarely it faces the probe; and for each row its first
    // column, where its LEDs start in those lists, and its normal's part toward the star
    glam: new Int16Array(GCAP),
    glf: new Int16Array(GCAP),
    gnz: new Int16Array(GCAP),
    gx0: new Int32Array(H),
    gn: new Int32Array(H + 1),
    gna: new Int32Array(H),
    gti: -1, // the tilt and the level the lists were made for
    gcc: -1,
  };
}

export function setup(params) {
  st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.tms = 40000 + (rnd() & 8191);
  for (let i = 0; i < 2; i++) st.wp[i] = rnd() & 262143;
  for (let j = 0; j < NJ; j++) st.off[j] = rnd() & (TURN - 1);
  st.built = true;
}

// the warmth the star leaves on each row's longitude, and the heat and clouds a step of ms closer to it, for every
// dj-th row from j0
function stepMap(s, ms, k2, j0, dj) {
  // the jet's speed by the knob: a lap of the equator in two minutes at 1, 27 s at 2, 5 s at 4
  const j2 = (k2 * k2) >> 13;
  const jet = j2 + ((j2 * j2) >> 12);
  const tm = s.tm;
  const cl = s.cl;
  const fl = s.fl;
  // everywhere the cloud thins by a step every 47 ms, a deck lasting 12 seconds; where it is hot, faster with the heat
  s.cacc += ms * 5;
  const thin = s.cacc >> 8;
  s.cacc &= 255;
  for (let j = j0; j < NJ; j += dj) {
    // the jet turns the row's frame toward smaller longitudes, round from under the star to the left limb
    const om = (jet * JW[j] * 140) >> 20; // of TURN per ms
    s.off[j] = (s.off[j] - om * ms) & (TURN - 1);
    const o = s.off[j] >> 16; // in columns
    const of = (s.off[j] >> 8) & 255;
    const cj = CJ[j];
    const row = j * NK;
    for (let k = 0; k < NK; k++) {
      // the column's true longitude, and the cos of its angle from the point under the star
      const kk = (k + o) & (NK - 1);
      const ck = CK[kk] + (((CK[(kk + 1) & (NK - 1)] - CK[kk]) * of) >> 8);
      const c = (ck * cj) >> 12;
      let teq = TEQ[(c + 4096) >> 5];
      if (fl !== 4096 && teq > 1400) teq += ((teq - 1400) * (fl - 4096)) >> 13;
      const t = tm[row + k];
      const ti = t >> 6;
      const r = RT[ti < 0 ? 0 : ti > 96 ? 96 : ti] * ms; // Q20
      tm[row + k] = t + Math.floor(((teq - t) * (r > 1048576 ? 1048576 : r)) / 1048576);
      // clouds burn off where it is hot
      const q = cl[row + k];
      if (q > 0) {
        const hot = t - 1900;
        const d = thin + (hot > 0 ? (q * hot * ms) >> 20 : 0);
        cl[row + k] = q > d ? q - d : 0;
      }
    }
  }
}

// a puff of cloud condensing on the night side
function puff(s) {
  const tm = s.tm;
  const cl = s.cl;
  const j0 = 5 + (rnd() % 22);
  // a longitude from 100 to 260 degrees, in 1/32768 of a turn
  const lam = 9102 + (rnd() % 14563);
  const amp = 125 + (rnd() & 127);
  const sl = 3 + (rnd() & 3); // half length in columns
  const sj = 1 + (rnd() & 1); // half height in rows
  for (let dj = -sj * 2; dj <= sj * 2; dj++) {
    const j = j0 + dj;
    if (j < 0 || j >= NJ) continue;
    const c0 = (((lam << 8) - s.off[j]) & (TURN - 1)) >> 16;
    const ej = ((dj * dj) << 8) / (sj * sj) | 0;
    for (let dk = -sl * 2; dk <= sl * 2; dk++) {
      const e = ej + ((((dk * dk) << 8) / (sl * sl)) | 0);
      if (e >= 1024) continue;
      const k = (c0 + dk) & (NK - 1);
      const i = j * NK + k;
      if (tm[i] > 2300) continue; // too hot to condense
      const v = cl[i] + ((amp * PUFF[e >> 4]) >> 12);
      cl[i] = v > 255 ? 255 : v;
    }
  }
}

// a plume of heat welling up from the planet's swollen interior, anywhere on the face: it cools at the rate the gas
// round it does, in a second or two under the star and over several on the night side, and the jet shears it into a
// streak as it goes
function plume(s) {
  const tm = s.tm;
  const j0 = 3 + (rnd() % 26);
  const lam = rnd() & 32767;
  const amp = 700 + (rnd() % 1500);
  const sl = 2 + (rnd() & 3);
  const sj = 1 + (rnd() & 1);
  for (let dj = -sj * 2; dj <= sj * 2; dj++) {
    const j = j0 + dj;
    if (j < 0 || j >= NJ) continue;
    const c0 = (((lam << 8) - s.off[j]) & (TURN - 1)) >> 16;
    const ej = (((dj * dj) << 8) / (sj * sj)) | 0;
    for (let dk = -sl * 2; dk <= sl * 2; dk++) {
      const e = ej + ((((dk * dk) << 8) / (sl * sl)) | 0);
      if (e >= 1024) continue;
      const i = j * NK + ((c0 + dk) & (NK - 1));
      const v = tm[i] + ((amp * PUFF[e >> 4]) >> 12);
      tm[i] = v > 6000 ? 6000 : v;
    }
  }
}

// one 16 ms tick of what leaves each point
function tick(s, t) {
  // flicker: a slow random wander on each stream
  s.f1 += (((rnd() & 4095) - 2048) >> 3) - (s.f1 >> 5);
  s.f2 += (((rnd() & 4095) - 2048) >> 3) - (s.f2 >> 5);
  let g1 = 0;
  const e1 = (t - s.g1t) | 0;
  if (e1 >= 0 && e1 < s.g1d) g1 = (s.g1a * GULP[((e1 * 64) / s.g1d) | 0]) >> 12;
  let g2 = 0;
  const e2 = (t - s.g2t) | 0;
  if (e2 >= 0 && e2 < s.g2d) g2 = (s.g2a * GULP[((e2 * 64) / s.g2d) | 0]) >> 12;
  const fl = s.fl;
  let v1 = 4096 + s.f1 * 2 + g1;
  let v2 = 2048 + s.f2 + g2;
  if (v1 < 600) v1 = 600;
  if (v2 < 300) v2 = 300;
  s.hd = (s.hd + 1) & 511;
  const o1 = (((v1 * s.sb) >> 12) * fl) >> 12;
  const o2 = (((v2 * s.sb) >> 12) * fl) >> 12;
  s.h1[s.hd] = o1 > 65535 ? 65535 : o1;
  s.h2[s.hd] = o2 > 65535 ? 65535 : o2;
}

function frame(s, t) {
  // the probe's tilt wanders 5 degrees either way over 67 and 101 s
  const w0 = (s.wp[0] + ((Math.imul(t, 64103) >>> 14))) & 262143;
  const w1 = (s.wp[1] + ((Math.imul(t, 42523) >>> 14))) & 262143;
  // the tilt: -1 straight down on the orbit, 0 at 40 degrees, 1 at 130, under the orbit's plane and looking up
  const k3 = s.k3s;
  let ti = 29127 + (k3 < 0 ? (k3 * 29127) >> 12 : (k3 * 65536) >> 12);
  ti += (s12(w0) * 2427 + s12(w1) * 1214) >> 12;
  if (ti < 0) ti = -ti;
  ti &= ~127; // in steps of a fifth of a degree, so the planet's geometry is made again only when it has moved
  s.ci = c12(ti);
  s.si = s12(ti);
  s.cx = CX0;
  s.cy = CY0;
  // the margin: the planet's level of the potential, from the lobe's own 4.5 down to 6.5; the lobe stays put and the
  // planet shrinks inside it
  s.cc = 18432 + ((s.k1s * 8192) >> 12);
  s.rh = RH;
  s.inv = INV;
  // the envelope's scale height in potential: 0.06, 0.18, 0.54 at -1, 0, 1
  const k4 = s.k4s;
  s.hq = 737 + (k4 < 0 ? (k4 * 491) >> 12 : (k4 * 1474) >> 12);
  s.sw = 4096 + (k4 < 0 ? (k4 * 1720) >> 12 : (k4 * 2990) >> 12);
  s.eb = 1200 + (k4 < 0 ? (k4 * 700) >> 12 : (k4 * 2400) >> 12); // and how brightly it glows
  // and the oval it fills: its half length (Q12 of the Hill radius) and one over each half axis squared (Q12)
  const k4p = k4 < 0 ? 0 : k4;
  s.ol = 5120 + ((k4p * 614) >> 12);
  s.oa = 2621 - ((k4p * 531) >> 12);
  s.ob = 5669 - ((k4p * 2284) >> 12);
  // how much spills: the envelope's density at the inner point, exp(-margin / scale)
  let ix = Math.floor((s.k1s * 32) / s.hq);
  if (ix > 256) ix = 256;
  s.sb = HX[ix];
  if (s.cc !== s.gcc) {
    // the half width of the planet on each row
    const rho = s.rho;
    for (let y = -1; y <= H; y++) {
      const dy = y * 16 + 8 - s.cy;
      const a = (dy * s.inv) >> 16;
      rho[y + 1] = 0;
      if (a <= -4096 || a >= 4096) continue;
      const q = -s.cc + ((3 * a * a) >> 13);
      if (q >= 0) continue;
      const three = Math.floor(50331648 / -q);
      const r2 = three * three - a * a;
      if (r2 <= 0) continue;
      rho[y + 1] = (isqrt(r2) * s.rh) >> 12;
    }
  }
  if (s.cc !== s.gcc || ti !== s.gti) {
    s.gcc = s.cc;
    s.gti = ti;
    geometry(s);
  }
}

// where each LED on the planet looks
function geometry(s) {
  const cx = s.cx;
  const ci = s.ci;
  const si = s.si;
  const rho = s.rho;
  let n = 0;
  for (let y = 0; y < H; y++) {
    s.gn[y] = n;
    s.gx0[y] = 0;
    const r16 = rho[y + 1];
    if (r16 <= 0) continue;
    const dy = y * 16 + 8 - s.cy;
    const ax = dy < 0 ? -dy : dy;
    const rax = Math.floor(16777216 / (ax === 0 ? 1 : ax));
    // the body on this row: its slope, the normal's part toward the star, the radius to the row's surface
    const sl = (rho[y + 2] - rho[y]) * 128;
    let si6 = (sl < 0 ? -sl : sl) >> 6;
    if (si6 > 512) si6 = 512;
    const kk = KT[si6];
    const na = (-sl * kk) >> 12; // toward the star, Q12 (sl in Q12 of LED per LED)
    s.gna[y] = na < -4096 ? -4096 : na > 4096 ? 4096 : na;
    const ir = Math.floor(16777216 / r16);
    const pp = isqrt(dy * dy + r16 * r16);
    const ip = Math.floor(16777216 / pp);
    let x0 = (cx - r16) >> 4;
    let x1 = (cx + r16) >> 4;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (n + x1 - x0 + 1 > GCAP) continue; // never, at this size
    s.gx0[y] = x0;
    for (let x = x0; x <= x1; x++, n++) {
      const u = x * 16 + 8 - cx;
      const au = u < 0 ? -u : u;
      if (au >= r16) {
        s.glam[n] = -1; // the envelope's, in draw()
        continue;
      }
      const tt = (au * ir) >> 12;
      const zt = ZT[tt >> 2];
      const z16 = (zt * r16) >> 12;
      // the place in the planet's own frame: toward the star, along the orbit, along the spin axis
      const pu = (u * ci + z16 * si) >> 12;
      const pz = (z16 * ci - u * si) >> 12;
      // longitude from the point under the star, in 1/32768 of a turn
      const ay = pu < 0 ? -pu : pu;
      let lam;
      if (ax >= ay) lam = ATN[(ay * rax) >> 16];
      else lam = 8192 - ATN[(ax * RCP[ay > 511 ? 511 : ay]) >> 8];
      if (dy < 0) lam = 16384 - lam;
      if (pu < 0) lam = 32768 - lam;
      s.glam[n] = lam & 32767;
      let sp = (pz * ip) >> 12;
      if (sp < -4096) sp = -4096;
      if (sp > 4096) sp = 4096;
      let lf = ASN[(sp + 4096) >> 5] - 128;
      if (lf < 0) lf = 0;
      if (lf > (NJ - 1) * 256 - 1) lf = (NJ - 1) * 256 - 1;
      s.glf[n] = lf;
      s.gnz[n] = (zt * kk) >> 12;
    }
  }
  s.gn[H] = n;
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  st = params.st;
  const s = st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < 0 ? 0 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  s.tr += Math.round(dt * 1e6);
  let ms = Math.floor(s.tr / 1000);
  if (ms > 250) ms = 250;
  s.tr -= Math.floor(s.tr / 1000) * 1000;
  s.tms = (s.tms + ms) >>> 0;
  const t = s.tms;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 1024);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  if (s.first) {
    s.first = false;
    s.k1s = t1;
    s.k2s = t2;
    s.k3s = t3;
    s.k4s = t4;
    s.n1 = (t + 1500 + (rnd() % 3000)) >>> 0;
    s.n2 = (t + 6000 + (rnd() % 9000)) >>> 0;
    s.nfl = (t + 25000 + (rnd() % 30000)) >>> 0;
    s.g1t = (t - 100000) >>> 0;
    s.g2t = (t - 100000) >>> 0;
    s.flt = (t - 100000) >>> 0;
    frame(s, t);
    // forty seconds of heat and cloud, so the face opens worked in, and eight of spill, so the streams open full
    for (let i = 0; i < 400; i++) {
      stepMap(s, 100, s.k2s, 0, 1);
      if ((i & 3) === 0) puff(s);
      if (i % 6 !== 5) plume(s);
    }
    for (let i = 0; i < 512; i++) tick(s, t);
  } else {
    s.k1s += (((t1 - s.k1s) * ms) / 300) | 0;
    s.k2s += (((t2 - s.k2s) * ms) / 300) | 0;
    s.k3s += (((t3 - s.k3s) * ms) / 300) | 0;
    s.k4s += (((t4 - s.k4s) * ms) / 300) | 0;
  }

  // the star's flare: a quick rise and a five second fall, every 40 to 100 s
  if (((t - s.nfl) | 0) >= 0) {
    s.flt = t;
    s.fld = 4000 + (rnd() % 3000);
    s.fla = 2000 + (rnd() % 2600);
    s.nfl = (t + 40000 + (rnd() % 60000)) >>> 0;
  }
  const fe = (t - s.flt) | 0;
  s.fl = 4096;
  if (fe >= 0 && fe < s.fld) {
    const rise = 400;
    const g = fe < rise ? Math.floor((fe * 4096) / rise) : Math.floor(((s.fld - fe) * 4096) / (s.fld - rise));
    s.fl = 4096 + ((s.fla * ((g * g) >> 12)) >> 12);
  }
  // gulps at each point
  if (((t - s.n1) | 0) >= 0) {
    s.g1t = t;
    s.g1d = 300 + (rnd() % 700);
    s.g1a = 6000 + (rnd() % 10000);
    s.n1 = (t + 3000 + (rnd() % 10000) - (s.fl > 5000 ? 2000 : 0)) >>> 0;
  }
  if (((t - s.n2) | 0) >= 0) {
    s.g2t = t;
    s.g2d = 400 + (rnd() % 800);
    s.g2a = 3000 + (rnd() % 6000);
    s.n2 = (t + 8000 + (rnd() % 16000)) >>> 0;
  }

  frame(s, t);
  s.acc += ms;
  while (s.acc >= 16) {
    s.acc -= 16;
    tick(s, t);
  }
  // the map steps half its rows a frame, each half with the time since its last step
  s.ma[0] += ms;
  s.ma[1] += ms;
  stepMap(s, s.ma[s.par], s.k2s, s.par, 2);
  s.ma[s.par] = 0;
  s.par ^= 1;
  s.pacc += ms;
  while (s.pacc >= 400) {
    s.pacc -= 400;
    puff(s);
  }
  s.qacc += ms;
  while (s.qacc >= 120) {
    s.qacc -= 120;
    plume(s);
  }
}

// the stream's brightness at a delay of d ms from the newest tick, interpolated
function hist(h, hd, d) {
  const i = d >> 4;
  const f = d & 15;
  const a = h[(hd - i) & 511];
  const b = h[(hd - i - 1) & 511];
  return a + (((b - a) * f) >> 4);
}

export function draw(display, params) {
  if (!params.st || !params.st.built) return;
  const s = params.st;
  const cx = s.cx;
  const cy = s.cy;
  const rh = s.rh;
  const inv = s.inv;
  const ci = s.ci;
  const cc = s.cc;
  const rho = s.rho;
  const tm = s.tm;
  const cl = s.cl;
  const off = s.off;
  const fl = s.fl;
  // the envelope's brightness and reach
  const ih = Math.floor(2097152 / s.hq); // 32 * 65536 / hq
  const ea = (s.eb * fl) >> 12;
  const wid0 = (((150 * s.sw) >> 12) * rh) >> 12; // the streams' width at the points, 16ths
  const wid1 = (((420 * s.sw) >> 12) * rh) >> 12; // and how much it grows per Hill radius
  const hd = s.hd;
  const glam = s.glam;
  const glf = s.glf;
  const gnz = s.gnz;
  RR.fill(0);
  GG.fill(0);
  BB.fill(0);
  for (let y = 0; y < H; y++) {
    const dy = y * 16 + 8 - cy;
    const a = (dy * inv) >> 16; // Q12 of the Hill radius, toward the star
    const r16 = rho[y + 1];
    let xl = W; // the LEDs this row has touched
    let xr = -1;
    const n0 = s.gn[y];
    const n1 = s.gn[y + 1];
    if (n1 > n0) {
      // the star's light on the surface by the true normal, the star 19 degrees across
      let li = (((s.gna[y] + 1365) * 4096) / 5461) | 0;
      if (li < 0) li = 0;
      if (li > 4096) li = 4096;
      li = (((li * li) >> 12) * fl) >> 12;
      xl = s.gx0[y];
      xr = xl + n1 - n0 - 1;
      for (let n = n0, x = xl; n < n1; n++, x++) {
        const lam = glam[n];
        if (lam < 0) continue;
        const lf = glf[n];
        const nz = gnz[n];
        const j0 = lf >> 8;
        const fj = lf & 255;
        // the heat and the cloud from the two rows round it, each in its own turned frame
        // (a column is under an LED wide on the face, so the nearest one will do)
        const p0 = ((lam << 8) - off[j0]) & (TURN - 1);
        const p1 = ((lam << 8) - off[j0 + 1]) & (TURN - 1);
        const i0 = j0 * NK + (((p0 + 32768) >> 16) & (NK - 1));
        const i1 = (j0 + 1) * NK + (((p1 + 32768) >> 16) & (NK - 1));
        const T = tm[i0] + (((tm[i1] - tm[i0]) * fj) >> 8);
        const Q = cl[i0] + (((cl[i1] - cl[i0]) * fj) >> 8);
        // the glow, dimmed toward the limb and under cloud, and the starlight the cloud tops throw back
        let ti = T >> 4;
        if (ti < 0) ti = 0;
        if (ti > 255) ti = 255;
        const ld = 2300 + ((1796 * nz) >> 12);
        const vis = (ld * (4096 - ((Q * 3300) >> 8))) >> 12;
        const rf = (li * (240 + ((Q * 1900) >> 8))) >> 12;
        RR[x] = ((RAMP[ti * 3] * vis) >> 12) + ((rf * 250) >> 12);
        GG[x] = ((RAMP[ti * 3 + 1] * vis) >> 12) + ((rf * 228) >> 12);
        BB[x] = ((RAMP[ti * 3 + 2] * vis) >> 12) + ((rf * 206) >> 12);
        // the envelope seen edge on round the limb
        if (nz < 1400) {
          const g = (ea * (1400 - nz)) / 1400 | 0;
          const gw = (g * (4096 + (a >> 1))) >> 12;
          RR[x] += (gw * 200) >> 12;
          GG[x] += (gw * 40) >> 12;
          BB[x] += (gw * 120) >> 12;
        }
      }
    }
    // the envelope off the limb: the potential above the planet's level, past the points held at the points' own and
    // climbing, and the whole of it faded out toward the rim of an oval 1.25 Hill radii long and 0.85 wide, 1.4 and 1.1
    // when the envelope stands tallest: past it the gas no longer sits on the planet but flows, and only the streams
    // carry it. It only dims going out from the limb, so each side is walked outward from the middle and left at the
    // first LED it no longer reaches
    if (a > -s.ol && a < s.ol) {
      const ac = a < -4096 ? -4096 : a > 4096 ? 4096 : a;
      const past = (a < 0 ? -a : a) - 4096; // how far past a point, Q12
      const a2 = ac * ac;
      const pa = (3 * a2) >> 13;
      const ov = (((a * a) >> 12) * s.oa) >> 12; // the oval's measure, (a / its length)^2 so far
      const eal = (ea * (4096 + (ac >> 1))) >> 12; // brighter toward the star
      for (let dir = 1; dir >= -1; dir -= 2) {
        // from the first LED off the planet
        for (let x = dir > 0 ? (cx + r16 + 7) >> 4 : (cx - r16 - 8) >> 4; x >= 0 && x < W; x += dir) {
          // the fade over the oval's outer part, from 0.55 of its measure to its rim
          const e = ov + (((UQ2[x] >> 12) * s.ob) >> 12);
          let wv = 4096;
          if (e > 2253) {
            if (e >= 4096) break;
            const fx = 256 - (((e - 2253) * 36413) >> 18);
            wv = (SMOOTH[fx] * 4096) >> 8;
          }
          let ri = (a2 + UQ2[x]) >> 17;
          if (ri > 511) ri = 511;
          let dp = cc - P3[ri] - pa;
          if (past > 0) dp += past * 6;
          if (dp < 0) dp = 0;
          const hi = (dp * ih) >> 16;
          if (hi > 256) break;
          const g = (((eal * HX[hi]) >> 12) * wv) >> 12;
          if (g < 21) break; // and from here out it would add nothing
          RR[x] += (g * 200) >> 12;
          GG[x] += (g * 40) >> 12;
          BB[x] += (g * 120) >> 12;
          if (x < xl) xl = x;
          if (x > xr) xr = x;
        }
      }
    }
    // the streams past each point
    for (let side = 0; side < 2; side++) {
      const aa = side === 0 ? a - 4096 : -a - 4096;
      if (aa <= 0) continue;
      const kf = aa * 16;
      const k = kf >> 12;
      if (k >= NP) continue;
      const f = kf & 4095;
      const b = PB[k] + (((PB[k + 1] - PB[k]) * f) >> 12);
      const tq = PT[k] + (((PT[k + 1] - PT[k]) * f) >> 12);
      const gq = PG[k] + (((PG[k + 1] - PG[k]) * f) >> 12);
      const d = (tq * TU) >> 12;
      if (d >= 8000) continue;
      const v = hist(side === 0 ? s.h1 : s.h2, hd, d);
      const bright = (v * gq) >> 12;
      // the centre on the panel: the swing seen at the tilt, mirrored for the outer stream
      const bs = (((b * ci) >> 12) * rh) >> 12;
      const xc = side === 0 ? cx + bs : cx - bs;
      // the slope across the row, to measure the width square to the stream
      let sl = (((PB[k + 1] - PB[k]) * 16 * ci) >> 12);
      if (sl < 0) sl = -sl;
      let sx = sl >> 6;
      if (sx > 512) sx = 512;
      const kc = KT[sx];
      const wd = wid0 + ((wid1 * aa) >> 12);
      const iw = Math.floor(16777216 / wd);
      const span = ((wd * 10240) / kc) | 0;
      let s0 = (xc - span) >> 4;
      let s1 = (xc + span) >> 4;
      if (s0 < 0) s0 = 0;
      if (s1 > W - 1) s1 = W - 1;
      if (s0 < xl) xl = s0;
      if (s1 > xr) xr = s1;
      for (let x = s0; x <= s1; x++) {
        const u = x * 16 + 8 - xc;
        const au = u < 0 ? -u : u;
        const q = (((au * kc) >> 12) * iw) >> 12;
        const qi = q >> 6;
        if (qi > 160) continue;
        let gi = ((bright * XS[qi]) >> 12) >> 5;
        if (gi > 255) gi = 255;
        RR[x] += GAS[gi * 3];
        GG[x] += GAS[gi * 3 + 1];
        BB[x] += GAS[gi * 3 + 2];
      }
    }
    for (let x = xl; x <= xr; x++) {
      const r = RR[x];
      const g = GG[x];
      const b = BB[x];
      if (r > 0 || g > 0 || b > 0) display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
      RR[x] = 0;
      GG[x] = 0;
      BB[x] = 0;
    }
  }
}
