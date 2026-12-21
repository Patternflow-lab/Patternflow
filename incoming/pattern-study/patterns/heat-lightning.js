// ===== Patternflow pattern =====
// Title:   Heat Lightning
// Family:  nightstorm
// Idea:    The night side of an ocean planet seen from a probe hanging behind it, a peach crescent of day on one limb and the rest of the ball dark, where thunderstorms strung along two belts and scattered between them flicker and flash inside the cloud deck: each flash comes up through the cloud as a bloom whose width tells how deep it struck and whose colour tells how much of hydrogen's red it kept on the way out, sheared storms crawl in chains of flashes along their lines, each storm surges and rests on beats of its own while the planet turns them across the face, a strong flash near the edge now and then throws a red sprite up over the limb, and a small moon, lit faintly violet by the storms, turns copper when it crosses the planet's shadow.
// Author:  patternflow-lab
// Date:    2026-12-11
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Galileo's night-side images of lightning on Jupiter, whose spots of light were wide because the flashes struck deep in the water clouds and came up scattered (Little et al., 1999, from memory), Juno's shallow lightning high in the ammonia clouds (Becker et al., Nature 2020, from memory), and the red sprites first caught on video over a thunderstorm in 1989 (Franz, Nemzek and Winckler, Science 1990, from memory); the planet is invented, a hycean world like K2-18b (Madhusudhan et al., 2021, from memory) under a red dwarf, its storms and belts are invented, and a flash's light leaves the cloud top by the diffusion profile of a point source under a scattering slab, (1 + r^2/d^2)^-3/2; original, pattern round 418
// Round:   418
// ===============================
// @matrix 64x128
// @knobs Depth=-1..1, Phase=0..4, Shear=-1..1, Storms=-1..1
//
// Knob 1: Depth. How deep under the cloud tops the lightning strikes. At -1 it strikes high in the cloud: every flash is a hard rose-white point two LEDs across that keeps the red of hydrogen's own line, and the storms are more sparks than glow; at 0 the flashes come up as soft lavender blooms five or six LEDs across with a lumpy cloud in them; at 1 they strike deep in the water cloud, lose their red on the long way out as deep water does, and come up as wide blue glows that light a third of the face.
// Knob 2: Phase. Where the star sits behind the planet. At 0 it is straight behind and the ball is black inside a thin rose ring of lit haze; at 2 a peach crescent a quarter of the way in lights the left limb; at 4 the star has come round to the side and the day covers most of the left half, the storms flashing on into the light as pale anvils.
// Knob 3: Shear. How hard the winds shear the storms. At -1 each storm stands as a narrow tower, seven tenths as wide, that flickers less and flashes in place; at 0 the storms are drawn out along their latitude and a flash now and then sets off the next one along the line; at 1 they are long squall lines wrapped round the ball, glowing harder, and the flashes crawl along them in chains.
// Knob 4: Storms. How much the ocean feeds the storms. At -1 three small cells flicker far apart, dim; at 0 about fourteen storms are in view, most on two belts north and south of the middle, and every two to four minutes a storm head breaks out and trails new storms behind it; at 1 twenty storms in view burn 1.7 times as bright, flash twice as often, and the outbreaks come one after another.

const W = 64;
const H = 128;
const HW = W >> 1; // the half-size map
const HH = H >> 1;
const CX = 512; // the planet's centre, 16ths of a LED
const CY = 1024;
const R16 = 464; // its radius, 29 LEDs
const NS = 40; // storms
const NF = 40; // flashes
const NSP = 6; // sprites
const LON = 16777216; // a turn of longitude, 2^24
const DEG = 728; // a degree in 1/262144 of a turn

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

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);
// a signed value from -n to n with a triangular spread
const tri = (n) => ((rnd() % (n + 1)) + (rnd() % (n + 1)) - n) | 0;

// each LED's place on the ball: the normal's x by column and y by row (Q12), each row's span on the disc, and the
// normal's z for every LED on it, in one list
const NXT = new Int32Array(W);
for (let x = 0; x < W; x++) NXT[x] = (((x * 16 + 8 - CX) * 4096) / R16) | 0;
const NYT = new Int32Array(H);
for (let y = 0; y < H; y++) NYT[y] = (((CY - y * 16 - 8) * 4096) / R16) | 0;
const X0 = new Int32Array(H);
const X1 = new Int32Array(H);
const NB = new Int32Array(H + 1);
let ndisc = 0;
for (let y = 0; y < H; y++) {
  X0[y] = W;
  X1[y] = -1;
  NB[y] = ndisc;
  for (let x = 0; x < W; x++) {
    if (NXT[x] * NXT[x] + NYT[y] * NYT[y] < 16777216) {
      if (x < X0[y]) X0[y] = x;
      X1[y] = x;
      ndisc++;
    }
  }
}
NB[H] = ndisc;
const NZ = new Int32Array(ndisc);
for (let y = 0; y < H; y++)
  for (let x = X0[y]; x <= X1[y]; x++) NZ[NB[y] + x - X0[y]] = isqrt(16777216 - NXT[x] * NXT[x] - NYT[y] * NYT[y]);
// the LEDs just off the limb, out to 3 LEDs: where each is, its direction from the centre (Q12) and how far past the
// limb it sits (16ths)
const RING = 3 * 16;
let nring = 0;
const RGX = new Int32Array(1024);
const RGY = new Int32Array(1024);
const RGU = new Int32Array(1024);
const RGV = new Int32Array(1024);
const RGD = new Int32Array(1024);
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const dx = x * 16 + 8 - CX;
    const dy = CY - y * 16 - 8;
    const r = isqrt(dx * dx + dy * dy);
    if (r < R16 || r >= R16 + RING) continue;
    if (x >= X0[y] && x <= X1[y]) continue;
    RGX[nring] = x;
    RGY[nring] = y;
    RGU[nring] = ((dx * 4096) / r) | 0;
    RGV[nring] = ((dy * 4096) / r) | 0;
    RGD[nring] = r - R16;
    nring++;
  }
}

// how the light of a flash leaves the cloud top: a point under a scattering slab at depth d comes out as
// (1 + u)^-3/2 with u = r^2 / d^2, cut off smoothly at u = 9, three depths out (index u >> 4 of Q8), Q12
const KER = new Int32Array(258);
for (let i = 0; i <= 256; i++) {
  const u = i * 16 + 8; // Q8
  const b = 256 + u; // 1 + u, Q8
  const sq = isqrt(b * 256); // sqrt(1 + u), Q8
  const k = Math.floor(16777216 / ((b * sq) >> 4)); // (1 + u)^-3/2, Q12
  const e = i < 144 ? (((144 - i) * 16) / 9) | 0 : 0; // the cut-off at three depths, (1 - u/9)^2
  KER[i] = (k * ((e * e) >> 8)) >> 8;
}
KER[257] = 0;
// 2^(i/64 - 2) for i from 0 to 256, Q12, from the square roots of two
const EXP2 = new Int32Array(257);
{
  let e = 1024 << 8;
  const st = 66250; // 2^(1/64) in Q16
  for (let i = 0; i <= 256; i++) {
    EXP2[i] = e >> 8;
    e = Math.floor((e * st) / 65536);
  }
}
// a flash's glow over time, 4 ms a step for a little over a second: up in 24 ms, then a fast fall that hands over
// to a slow tail, Q12
const ENV = new Int32Array(257);
{
  let fa = 3300 << 8;
  let ta = 796 << 8;
  for (let i = 0; i <= 256; i++) {
    let v = (fa + ta) >> 8;
    if (i < 6) v = (v * (i + 1)) / 6;
    const e = 256 - i; // and nothing past the end of the table
    ENV[i] = ((v | 0) * (e > 32 ? 32 : e)) >> 5;
    fa = Math.floor((fa * 61201) / 65536); // a 58 ms fall
    ta = Math.floor((ta * 65102) / 65536); // and a 600 ms one
  }
}
// the cloud lit from below: a lumpy texture 64 by 64, Q8 from 120 to 256, summed from two grids of hashed values
const TEX = new Uint8Array(4096);
{
  let h = 0x9e3779b9 >>> 0;
  const hv = () => {
    h = (h ^ (h << 13)) >>> 0;
    h = (h ^ (h >>> 17)) >>> 0;
    h = (h ^ (h << 5)) >>> 0;
    return h & 255;
  };
  const g8 = new Int32Array(64);
  for (let i = 0; i < 64; i++) g8[i] = hv();
  const g4 = new Int32Array(256);
  for (let i = 0; i < 256; i++) g4[i] = hv();
  const smp = (g, n, c, x, y) => {
    // bilinear over an n by n grid of cells c LEDs wide, wrapping
    const gx = (x / c) | 0;
    const gy = (y / c) | 0;
    const fx = (((x % c) * 256) / c) | 0;
    const fy = (((y % c) * 256) / c) | 0;
    const a = g[(gy % n) * n + (gx % n)];
    const b = g[(gy % n) * n + ((gx + 1) % n)];
    const cc = g[((gy + 1) % n) * n + (gx % n)];
    const d = g[((gy + 1) % n) * n + ((gx + 1) % n)];
    const top = a * 256 + (b - a) * fx;
    const bot = cc * 256 + (d - cc) * fx;
    return (top * 256 + (bot - top) * fy) >> 16;
  };
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 64; x++) {
      const v = (smp(g8, 8, 8, x, y) * 3 + smp(g4, 16, 4, x, y) * 2) / 5;
      let q = 120 + (((v | 0) * 136) >> 8);
      if (q > 255) q = 255;
      TEX[y * 64 + x] = q;
    }
}
// the flash light to colour: violet where it is faint, blue-white, then white (index light >> 2, to 1023)
const TONE = new Int32Array(1024 * 3);
{
  const A = [
    [0, 0, 0, 0],
    [12, 8, 4, 30],
    [40, 26, 22, 90],
    [90, 62, 66, 172],
    [160, 128, 142, 240],
    [280, 238, 246, 255],
    [440, 255, 255, 255],
    [1023, 255, 255, 255],
  ];
  for (let i = 0; i < 1024; i++) {
    let s = 0;
    while (s < A.length - 2 && i > A[s + 1][0]) s++;
    const a = A[s];
    const b = A[s + 1];
    const f = Math.floor(((i - a[0]) * 256) / (b[0] - a[0]));
    for (let c = 0; c < 3; c++) TONE[i * 3 + c] = a[c + 1] + (((b[c + 1] - a[c + 1]) * f) >> 8);
  }
}
// the day: by the cos of the star's height (index (c + 4096) >> 5), a soft terminator and a steep rise, Q12
const DAY = new Int32Array(257);
for (let i = 0; i <= 256; i++) {
  const c = i * 32 - 4096;
  let u = (((c + 300) * 4096) / 1500) | 0;
  if (u < 0) u = 0;
  if (u > 4096) u = 4096;
  const sm = (((u * u) >> 12) * (12288 - 2 * u)) >> 12; // smoothstep, Q12
  const lam = c > 0 ? isqrt(c * 4096) : 0; // sqrt of the cos, brighter than Lambert at the crescent
  DAY[i] = (sm * (900 + ((3196 * lam) >> 12))) >> 12;
}
// the haze lit through from behind, by how far past the terminator the line of sight's tangent point sits (same
// index): it reaches a fifth of the way round the night side before the planet's shadow takes it, Q12
const HAZ = new Int32Array(257);
for (let i = 0; i <= 256; i++) {
  const c = i * 32 - 4096;
  let u = (((c + 1400) * 4096) / 2600) | 0;
  if (u < 0) u = 0;
  if (u > 4096) u = 4096;
  HAZ[i] = (((u * u) >> 12) * (12288 - 2 * u)) >> 12;
}
// the haze's light by how squarely the LED faces the probe (index nz >> 5): the line of sight runs longer through it
// at the limb, Q12
const LIMB = new Int32Array(129);
for (let i = 0; i <= 128; i++) {
  const t = 128 - i; // 128 at the limb, 0 facing the probe
  LIMB[i] = (t * t * t) >> 9; // (1 - nz)^3, Q12
}
// the haze above the limb by height (index dr >> 1 of 16ths, to 3 LEDs), Q12
const ABOVE = new Int32Array(25);
for (let i = 0; i <= 24; i++) {
  let v = 4096;
  for (let k = 0; k < i; k++) v = (v * 3360) >> 12;
  ABOVE[i] = i >= 24 ? 0 : v;
}
// a storm's flicker under the cloud by (de/b)^2 + (dn/a)^2 (index q >> 2 of Q8, to 4): exp(-q), Q12
const GK = new Int32Array(257);
{
  let e = 4096 << 8;
  for (let i = 0; i <= 256; i++) {
    GK[i] = i >= 256 ? 0 : e >> 8;
    e = Math.floor((e * 64520) / 65536); // exp(-1/64) a step
  }
}
// the belts in the day's light by the sine of the latitude (index (s + 4096) >> 5), Q8
const BAND = new Int32Array(257);
for (let i = 0; i <= 256; i++) {
  const sl = i * 32 - 4096;
  const w = s12(((sl * 3) >> 2) * 64 + 30000); // a few broad belts
  BAND[i] = 214 + ((42 * w) >> 12);
}

let st = null;

function newState() {
  return {
    built: false,
    first: true,
    tr: 0,
    tms: 0,
    k1s: 0,
    k2s: 0,
    k3s: 0,
    k4s: 0,
    // the storms: latitude (1/262144 turn), longitude (1/2^24 turn), how fast it turns (per ms), its half length
    // and half width (1/262144 turn), the slant of its line, when it was born and how long it lives (ms), how
    // strong it is (Q8), when it flashes next, where its cloud texture sits, and whether it is a breaking-out head
    // with its next offspring due
    sOn: new Int32Array(NS),
    sLat: new Int32Array(NS),
    sLon: new Int32Array(NS),
    sW: new Int32Array(NS),
    sA: new Int32Array(NS),
    sB: new Int32Array(NS),
    sT0: new Int32Array(NS),
    sLife: new Int32Array(NS),
    sPow: new Int32Array(NS),
    sNext: new Int32Array(NS),
    sTex: new Int32Array(NS),
    sHead: new Int32Array(NS),
    sKid: new Int32Array(NS),
    // the flashes: where (as the storms), how fast they turn, start, strokes (up to three, offsets and sizes),
    // energy (Q12), depth (16ths of a LED), time scale (Q8), cloud texture
    fOn: new Int32Array(NF),
    fLat: new Int32Array(NF),
    fLon: new Int32Array(NF),
    fW: new Int32Array(NF),
    fT0: new Int32Array(NF),
    fN: new Int32Array(NF),
    fO1: new Int32Array(NF),
    fO2: new Int32Array(NF),
    fA1: new Int32Array(NF),
    fA2: new Int32Array(NF),
    fE: new Int32Array(NF),
    fD: new Int32Array(NF),
    fTs: new Int32Array(NF),
    fTex: new Int32Array(NF),
    fChain: new Int32Array(NF), // a flash it sets off along the line: when (ms after start), 0 for none
    fStorm: new Int32Array(NF),
    // sprites over the limb: start, where on the limb (16ths), which way out (Q12), height (16ths), strength (Q12)
    pOn: new Int32Array(NSP),
    pT0: new Int32Array(NSP),
    pX: new Int32Array(NSP),
    pY: new Int32Array(NSP),
    pU: new Int32Array(NSP),
    pV: new Int32Array(NSP),
    pH: new Int32Array(NSP),
    pA: new Int32Array(NSP),
    nextStorm: 0,
    nextHead: 0,
    beltN: 0,
    beltS: 0,
    wp: new Int32Array(5), // the phases of the probe's slow wander and of the moon
    mx: 0, // the moon's place from the planet's centre (16ths of a LED; z toward the probe)
    my: 0,
    mz: 0,
    msh: 4096, // how much of the star the moon sees past the planet, Q12
    // the frame
    betaA: 0, // the latitude the probe looks from, 1/262144 of a turn, and its cos and sin
    cb: 4096,
    sb: 0,
    sx: 0, // the star's direction, Q12
    sy: 0,
    sz: 0,
    dep: 640, // the flashes' depth now, 16ths
    elong: 4096, // how much the storms are drawn out, Q12
    chain: 0, // the chance a flash sets off the next, Q8
    want: 10, // how many storms the planet keeps
    rate: 256, // and how often they flash, Q8
    glo: 520, // how bright a storm's own flicker is
    wq: 4096, // how wide the storms stand, Q12
    hr: 4096, // the colour the flashes come up with, Q12 gains on red, green and blue
    hg: 4096,
    hb: 4096,
    gsh: 4096, // how bright the glow is for the depth and the shear, Q12
    acc: new Uint16Array(W * H),
    gb: new Uint16Array(HW * HH), // the soft light, storms and deep flashes, at half size
  };
}

export function setup(params) {
  st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.tms = 40000 + (rnd() & 8191);
  for (let i = 0; i < 5; i++) st.wp[i] = rnd() & 262143;
  st.beltN = 20 * DEG + (rnd() % (8 * DEG));
  st.beltS = -12 * DEG - (rnd() % (7 * DEG));
  st.built = true;
}

// where a slow wander of period p ms has got to, in 1/262144 of a turn
const wander = (t, p) => (((t % p) * 8192) / p) << 5;

// the knobs and the slow wander, into the frame's numbers
function frame(s, t) {
  // the probe looks from 24 degrees north, wandering 6 degrees over 131 s and 3 over 53 s
  const w0 = (s.wp[0] + wander(t, 131000)) & 262143;
  const w1 = (s.wp[1] + wander(t, 53000)) & 262143;
  const beta = 24 * DEG + ((6 * DEG * s12(w0)) >> 12) + ((3 * DEG * s12(w1)) >> 12);
  s.betaA = beta;
  s.cb = c12(beta);
  s.sb = s12(beta);
  // the star: 178 degrees from the probe at Phase 0 to 100 at 4, and 18 degrees up, wandering
  const w2 = (s.wp[2] + wander(t, 97000)) & 262143;
  const w3 = (s.wp[3] + wander(t, 89000)) & 262143;
  const k2 = s.k2s;
  const ph = 178 * DEG - ((k2 * 10 * DEG) >> 10) - ((((k2 * k2) >> 10) * 5 * DEG) >> 11) + ((3 * DEG * s12(w2)) >> 12);
  const el = 18 * DEG + ((6 * DEG * s12(w3)) >> 12);
  const sp = s12(ph);
  s.sx = -((sp * c12(el)) >> 12);
  s.sy = (sp * s12(el)) >> 12;
  s.sz = c12(ph);
  // the moon: a steep orbit 46 LEDs out, six minutes round, that brings it up past the right of the face, over the
  // top and behind, then back up from below
  const psi = (s.wp[4] + wander(t, 370000)) & 262143;
  const cp = c12(psi);
  const spi = s12(psi);
  s.mx = (736 * ((1229 * cp) >> 12)) >> 12;
  s.my = (736 * spi) >> 12;
  s.mz = (736 * ((3907 * cp) >> 12)) >> 12;
  // in the planet's shadow when it is on the far side from the star and within the planet's radius of the line
  const al = (s.mx * s.sx + s.my * s.sy + s.mz * s.sz) >> 12;
  s.msh = 4096;
  if (al < 0) {
    const pp = isqrt(s.mx * s.mx + s.my * s.my + s.mz * s.mz - al * al);
    let q = (((pp - R16 + 40) * 4096) / 96) | 0;
    if (q < 0) q = 0;
    if (q < 4096) s.msh = q;
  }
  // Depth: 40 sixteenths at 0, doubling every 0.83 of the knob (index 128 + 77 k)
  let di = 128 + ((s.k1s * 77) >> 12);
  if (di < 0) di = 0;
  if (di > 256) di = 256;
  s.dep = (40 * EXP2[di]) >> 12;
  // Shear: drawn out 1 to 8 times, and a chance of a chain from 0 to 0.8
  const ei = ((s.k3s + 4096) * 192) >> 13; // 0 to 192
  s.elong = EXP2[64 + ei] << 1;
  s.chain = ((s.k3s + 4096) * 205) >> 13;
  // Storms: 3 to 20 in view, flashing half as often to twice as often
  s.want = s.k4s < 0 ? 14 + ((s.k4s * 11) >> 12) : 14 + ((s.k4s * 6) >> 12); // 3 to 14 to 20 in view
  const ri = 128 + ((s.k4s * 64) >> 12);
  s.rate = (256 * EXP2[ri]) >> 12;
  // and burning from 0.6 to 1.7 times as bright
  s.glo = (930 * EXP2[128 + ((s.k4s * 48) >> 12)]) >> 12;
  // Shear again: with no wind across them the storms stand as towers seven tenths as wide
  s.wq = 2867 + (((s.k3s + 4096) * 1229) >> 13);
  // Depth again, the colour the light comes up with: a shallow flash keeps the red of hydrogen's own line, and light
  // from deep in the water cloud has lost it on the long way out, as deep water is blue
  let dk = (s.k1s + 4096) >> 1;
  if (dk < 0) dk = 0;
  if (dk > 4096) dk = 4096;
  s.hr = 6963 - ((dk * 4710) >> 12);
  s.hg = 3690 + ((dk * 200) >> 12);
  s.hb = 2867 + ((dk * 2048) >> 12);
  // and how much of a storm's flicker comes up as glow: less from shallow cloud, with little above it to spread it,
  // and less from towers than from the lines shear organises, which flash more
  s.gsh = ((2458 + ((dk * 1638) >> 12)) * s.wq) >> 12;
}

function freeStorm(s) {
  for (let i = 0; i < NS; i++) if (!s.sOn[i]) return i;
  return -1;
}

// a new storm at a belt (or anywhere), aged by `age` ms so the planet can open with storms half grown
function spawnStorm(s, t, age, head, lat0, lon0) {
  const i = freeStorm(s);
  if (i < 0) return -1;
  let lat;
  let lon;
  if (lat0 !== null) {
    lat = lat0;
    lon = lon0;
  } else {
    const p = rnd() % 100;
    if (p < 38) lat = s.beltN + tri(5 * DEG);
    else if (p < 68) lat = s.beltS + tri(5 * DEG);
    else lat = tri(50 * DEG);
    // somewhere on the near side, from 70 degrees west of the middle to 50 east, as the wind carries it east
    lon = ((rnd() % 5592405) - 3262236) & (LON - 1);
  }
  s.sOn[i] = 1;
  s.sLat[i] = lat;
  s.sLon[i] = lon;
  // the wind: a turn in 200 s at the equator, faster in the belts' jets, slower toward the poles
  const al = lat < 0 ? -lat : lat;
  const jet = al > 30 * DEG ? -(((al - 30 * DEG) * 12) / (30 * DEG) | 0) : ((30 * DEG - al) * 10) / (30 * DEG) | 0;
  s.sW[i] = 84 + jet + tri(6);
  s.sA[i] = 4 * DEG + (rnd() % (4 * DEG));
  s.sB[i] = s.sA[i];
  s.sT0[i] = (t - age) | 0;
  s.sLife[i] = 40000 + (rnd() % 90000);
  s.sPow[i] = 160 + (rnd() % 160);
  s.sNext[i] = (t + (rnd() % 1500)) | 0;
  s.sTex[i] = rnd() & 4095;
  s.sHead[i] = head;
  s.sKid[i] = (t + 3000 + (rnd() % 4000)) | 0;
  if (head) {
    s.sA[i] = 6 * DEG;
    s.sLife[i] = 80000 + (rnd() % 60000);
    s.sPow[i] = 520;
    s.sW[i] += 14;
  }
  return i;
}

// how strong a storm is at its age: grows over 10 s, dies over 15 s, Q8
function stormLevel(s, i, t) {
  const age = (t - s.sT0[i]) | 0;
  const life = s.sLife[i];
  if (age < 0 || age >= life) return 0;
  let g = 256;
  if (age < 10000) g = (age * 256) / 10000;
  if (life - age < 15000) g = ((life - age) * 256) / 15000;
  const base = ((g | 0) * s.sPow[i]) >> 8;
  // and it comes in surges, on two beats of its own, 15 to 29 s and 32 to 52 s, from a third of its strength to all
  // of it. The beats are not whole multiples of one rate: if they were, the whole planet's surging would come back
  // together every 262 s, and two thirds of the way there
  const h = s.sTex[i];
  const v =
    ((s12((((t * (576 + (h & 511))) & 16777215) >> 6) + h * 61) * 3) >> 2) +
    (s12((((t * (320 + ((h >> 3) & 255))) & 16777215) >> 6) + h * 17) >> 1);
  let a = v + 2800;
  if (a < 0) a = 0;
  if (a > 4096) a = 4096;
  return (base * (1400 + ((a * 693) >> 10))) >> 12;
}

function freeFlash(s) {
  for (let i = 0; i < NF; i++) if (!s.fOn[i]) return i;
  return -1;
}

function spawnFlash(s, t, i, lat, lon, big) {
  const f = freeFlash(s);
  if (f < 0) return -1;
  s.fOn[f] = 1;
  s.fLat[f] = lat;
  s.fLon[f] = lon;
  s.fW[f] = s.sW[i];
  s.fT0[f] = t;
  // one stroke, or two or three 40 to 160 ms apart
  const n = rnd() % 10;
  s.fN[f] = n < 4 ? 1 : n < 8 ? 2 : 3;
  s.fO1[f] = 40 + (rnd() % 120);
  s.fO2[f] = s.fO1[f] + 40 + (rnd() % 120);
  s.fA1[f] = 100 + (rnd() % 156);
  s.fA2[f] = 80 + (rnd() % 140);
  // energy: spread over three doublings, and one flash in fifty a superbolt
  let e = (2048 * EXP2[(rnd() % 192)]) >> 12; // 0.125 to 2.8 of 2048
  if (big || rnd() % 50 === 0) e = e * 5;
  s.fE[f] = e;
  // depth: the storm's, within a third either way
  s.fD[f] = (s.dep * (205 + (rnd() % 103))) >> 8;
  if (s.fD[f] < 10) s.fD[f] = 10;
  // the deeper the flash, the longer the cloud holds its light
  let ts = Math.floor(6476 / isqrt(s.fD[f] * 16));
  if (ts > 512) ts = 512;
  s.fTs[f] = ts;
  s.fTex[f] = s.sTex[i];
  s.fStorm[f] = i;
  s.fChain[f] = 0;
  if ((rnd() & 255) < s.chain) s.fChain[f] = 50 + (rnd() % 110);
  // a sprite over the limb from a strong flash near the edge
  if (e > 4600) trySprite(s, t, lat, lon, e);
  return f;
}

// where a place on the planet sits in the probe's view: x, y, z of the unit vector (Q12)
const V3 = new Int32Array(3);
const B2 = new Int32Array(2);

// the range of cos(phi) (a cos(th) + b sin(th)) + sin(phi) w over |th| to the angle with cosine cm and sine sm, and
// cos(phi) from cf to 1, with `pad` the most sin(phi) w can add, into B2: a cos(th) + b sin(th) is r cos(th - th0),
// and its top is r where th0 is inside the arc, else the higher end
function arcRange(a, b, cm, sm, cf, pad) {
  const r = isqrt(a * a + b * b);
  const e1 = (a * cm + b * sm) >> 12;
  const e2 = (a * cm - b * sm) >> 12;
  let hi = a * 4096 >= r * cm ? r : e1 > e2 ? e1 : e2;
  let lo = -a * 4096 >= r * cm ? -r : e1 < e2 ? e1 : e2;
  const hs = (hi * cf) >> 12;
  const ls = (lo * cf) >> 12;
  if (hs > hi) hi = hs;
  if (ls < lo) lo = ls;
  B2[0] = lo - pad;
  B2[1] = hi + pad;
}
function view(s, lat, lon) {
  const ct = c12(lat);
  const sn = s12(lat);
  const a8 = lon >> 6;
  const cl = c12(a8);
  const sl = s12(a8);
  const t1 = (ct * cl) >> 12;
  V3[0] = (ct * sl) >> 12;
  V3[1] = (sn * s.cb - t1 * s.sb) >> 12;
  V3[2] = (sn * s.sb + t1 * s.cb) >> 12;
}

function trySprite(s, t, lat, lon, e) {
  view(s, lat, lon);
  const z = V3[2];
  if (z > 1600 || z < -1100) return;
  let k = -1;
  for (let i = 0; i < NSP; i++) if (!s.pOn[i]) k = i;
  if (k < 0) return;
  const x = V3[0];
  const y = V3[1];
  const r = isqrt(x * x + y * y);
  if (r < 64) return;
  const u = ((x * 4096) / r) | 0;
  const v = ((y * 4096) / r) | 0;
  s.pOn[k] = 1;
  s.pT0[k] = (t + 8 + (rnd() % 30)) | 0;
  s.pU[k] = u;
  s.pV[k] = v;
  s.pX[k] = CX + ((u * R16) >> 12);
  s.pY[k] = CY - ((v * R16) >> 12);
  s.pH[k] = 80 + (rnd() % 64) + (e > 12000 ? 32 : 0);
  s.pA[k] = e > 12000 ? 4096 : 2600 + (rnd() % 1200);
}

// the planet over ms milliseconds: storms turn, grow and die, flash and set each other off
function advance(s, t, ms) {
  let n = 0; // the storms well in view, a quarter of the radius in from the limb
  for (let i = 0; i < NS; i++) {
    if (!s.sOn[i]) continue;
    s.sLon[i] = (s.sLon[i] + s.sW[i] * ms) & (LON - 1);
    const age = (t - s.sT0[i]) | 0;
    if (age >= s.sLife[i]) {
      s.sOn[i] = 0;
      continue;
    }
    // past the right limb it has set, and the planet keeps the storms it shows
    view(s, s.sLat[i], s.sLon[i]);
    if (V3[2] < -700 && V3[0] > 0) {
      s.sOn[i] = 0;
      continue;
    }
    if (V3[2] > 1000) n++;
    // the storm drawn out by the shear: its half length grows with the knob, a head stays round
    s.sB[i] = s.sHead[i] ? s.sA[i] : (s.sA[i] * s.elong) >> 12;
    const lv = stormLevel(s, i, t);
    if (lv <= 0) continue;
    // flashes: on average every 1.6 s for a storm of strength 1 at Storms 0, sooner for stronger
    while (((t - s.sNext[i]) | 0) >= 0) {
      const dl = tri(s.sA[i]);
      const dn = tri(s.sB[i]) << 6;
      spawnFlash(s, s.sNext[i], i, s.sLat[i] + dl, (s.sLon[i] + dn) & (LON - 1), 0);
      const mean = Math.floor((700 * 65536) / (lv * s.rate + 256));
      s.sNext[i] = (s.sNext[i] + 60 + Math.floor((mean * (20 + (rnd() % 236))) >> 8)) | 0;
    }
    // a head sheds a new storm behind it every 4 to 9 s
    if (s.sHead[i] && ((t - s.sKid[i]) | 0) >= 0) {
      const k = spawnStorm(s, t, 9000, 0, s.sLat[i] + tri(2 * DEG), (s.sLon[i] - (2 * DEG << 6)) & (LON - 1));
      if (k >= 0) s.sW[k] = s.sW[i] - 22 - (rnd() % 10);
      s.sKid[i] = (t + 4000 + (rnd() % 5000)) | 0;
    }
  }
  // flashes: chains along the line, and the dead freed
  for (let f = 0; f < NF; f++) {
    if (!s.fOn[f]) continue;
    s.fLon[f] = (s.fLon[f] + s.fW[f] * ms) & (LON - 1);
    const el = (t - s.fT0[f]) | 0;
    if (s.fChain[f] && el >= s.fChain[f]) {
      const i = s.fStorm[f];
      s.fChain[f] = 0;
      if (s.sOn[i]) {
        // the next flash a storm's width along its line, the way the line runs
        const step = (s.sA[i] * (3 + (rnd() % 4))) >> 2;
        const lon = (s.fLon[f] + ((rnd() & 1 ? step : -step) << 6)) & (LON - 1);
        const g = spawnFlash(s, t, i, s.fLat[f] + tri(DEG), lon, 0);
        if (g >= 0) s.fE[g] = (s.fE[f] * 3) >> 2;
      }
    }
    const last = s.fN[f] === 1 ? 0 : s.fN[f] === 2 ? s.fO1[f] : s.fO2[f];
    if ((((el - last) * s.fTs[f]) >> 10) >= 256) s.fOn[f] = 0;
  }
  for (let k = 0; k < NSP; k++) if (s.pOn[k] && ((t - s.pT0[k]) | 0) > 400) s.pOn[k] = 0;
  // new storms keep the count in view: one forms in view, or one already grown comes round the left limb;
  // a head breaks out every 2 to 5 minutes, more often with Storms up
  if (((t - s.nextStorm) | 0) >= 0) {
    if (n < s.want) {
      const rise = rnd() & 1;
      const k = spawnStorm(s, t, 0, 0, null, 0);
      if (k >= 0 && rise) {
        s.sLon[k] = (LON - 4194304 - (rnd() % 466034)) & (LON - 1);
        s.sT0[k] = (t - 10000 - (rnd() % 20000)) | 0;
      }
    }
    s.nextStorm = (t + 300 + (rnd() % 900)) | 0;
  }
  if (((t - s.nextHead) | 0) >= 0) {
    // the head breaks out on the near side, just coming round the left limb
    const lat = (rnd() & 1 ? s.beltN : s.beltS) + tri(3 * DEG);
    const lon = (LON - (LON >> 2) + (rnd() % (LON >> 3))) & (LON - 1);
    spawnStorm(s, t, 0, 1, lat, lon);
    const gap = 120000 - ((s.k4s + 4096) * 10) + (rnd() % 120000);
    s.nextHead = (t + gap) | 0;
  }
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  st = params.st;
  const s = st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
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
    // the moon opens over the top of the planet, on its way round behind
    s.wp[4] = (50000 + (rnd() % 16000) - wander(t, 370000)) & 262143;
    frame(s, t);
    // the planet opens with its storms at every age, and the last 30 s of their flashing behind it
    for (let i = 0; i < s.want; i++) {
      const k = spawnStorm(s, t - 30000, 0, 0, null, 0);
      if (k >= 0) s.sT0[k] = (t - 30000 - (rnd() % (s.sLife[k] - 20000))) | 0;
    }
    s.nextStorm = (t - 30000) | 0;
    s.nextHead = (t + 20000 + (rnd() % 60000)) | 0;
    for (let i = 0; i < 300; i++) advance(s, (t - 30000 + i * 100) | 0, 100);
  } else {
    s.k1s += (((t1 - s.k1s) * ms) / 300) | 0;
    s.k2s += (((t2 - s.k2s) * ms) / 300) | 0;
    s.k3s += (((t3 - s.k3s) * ms) / 300) | 0;
    s.k4s += (((t4 - s.k4s) * ms) / 300) | 0;
    frame(s, t);
    advance(s, t, ms);
  }
}

// a flash's glow now, Q12
function glow(s, f, t) {
  const el = (t - s.fT0[f]) | 0;
  const ts = s.fTs[f];
  let i = (el * ts) >> 10;
  let g = i >= 0 && i <= 256 ? ENV[i] : 0;
  if (s.fN[f] > 1) {
    i = ((el - s.fO1[f]) * ts) >> 10;
    if (i >= 0 && i <= 256) g += (ENV[i] * s.fA1[f]) >> 8;
  }
  if (s.fN[f] > 2) {
    i = ((el - s.fO2[f]) * ts) >> 10;
    if (i >= 0 && i <= 256) g += (ENV[i] * s.fA2[f]) >> 8;
  }
  return g;
}

export function draw(display, params) {
  if (!params.st || !params.st.built) return;
  const s = params.st;
  const t = s.tms;
  const acc = s.acc;
  const y0 = (CY - R16) >> 4;
  const y1 = (CY + R16) >> 4;
  acc.fill(0, y0 * W, (y1 + 1) * W);
  const gb = s.gb;
  gb.fill(0);
  // each storm's own flicker, the many small flashes too quick and faint to tell apart, as a soft patch the shape of
  // the storm
  for (let i = 0; i < NS; i++) {
    if (!s.sOn[i]) continue;
    const lv = stormLevel(s, i, t);
    if (lv <= 0) continue;
    const lat = s.sLat[i];
    const a8 = s.sLon[i] >> 6;
    const ct = c12(lat);
    const sn = s12(lat);
    const cl = c12(a8);
    const sl = s12(a8);
    const t1 = (ct * cl) >> 12;
    const vx = (ct * sl) >> 12;
    const vy = (sn * s.cb - t1 * s.sb) >> 12;
    const vz = (sn * s.sb + t1 * s.cb) >> 12;
    if (vz < -700) continue;
    // east and north at the storm, in the probe's view
    const ex = cl;
    const ey = (sl * s.sb) >> 12;
    const ez = -((sl * s.cb) >> 12);
    const scl = (sn * cl) >> 12;
    const qx = -((sn * sl) >> 12);
    const qy = (ct * s.cb + scl * s.sb) >> 12;
    const qz = (ct * s.sb - scl * s.cb) >> 12;
    // its half width and half length in radians (Q12), widened by the cloud the light comes up through, and their
    // reciprocals
    const wd = 4096 + s.dep * 44;
    const aq = (((((s.sA[i] * 201) >> 11) * wd) >> 12) * s.wq) >> 12;
    let bq = (((s.sB[i] * 201) >> 11) * wd) >> 12;
    if (bq > 2900) bq = 2900; // two half lengths stay inside 80 degrees, short of the far side
    const ia = Math.floor(16777216 / aq);
    const ib = Math.floor(16777216 / bq);
    // the box. Every point of the patch is cos(phi) (v cos(th) + e sin(th)) + sin(phi) q, with |sin(phi)| under two
    // half widths and |cos(phi) sin(th)| under two half lengths: the arc from -th to th, drawn in toward the middle
    // by cos(phi) and widened along q
    const a2q = aq * 2 > 4096 ? 4096 : aq * 2;
    const cf = isqrt(16777216 - a2q * a2q);
    let sm = cf > 0 ? Math.floor((bq * 8192) / cf) : 4096;
    if (sm > 4096) sm = 4096;
    const cm = isqrt(16777216 - sm * sm);
    arcRange(vx, ex, cm, sm, cf, (a2q * (qx < 0 ? -qx : qx)) >> 12);
    const bxa = ((CX + ((B2[0] * R16) >> 12)) >> 4) - 1;
    const bxb = ((CX + ((B2[1] * R16) >> 12)) >> 4) + 1;
    arcRange(vy, ey, cm, sm, cf, (a2q * (qy < 0 ? -qy : qy)) >> 12);
    let ya = ((CY - ((B2[1] * R16) >> 12)) >> 4) - 1;
    let yb = ((CY - ((B2[0] * R16) >> 12)) >> 4) + 1;
    const px = (CX + ((vx * R16) >> 12)) >> 4;
    const py = (CY - ((vy * R16) >> 12)) >> 4;
    // flickering at two rates of its own, near 3 and 2 a second; were they the same for every storm, the planet's
    // flicker would come back whole at the rate frames are looked at
    const h = s.sTex[i];
    const fk =
      3072 +
      ((s12((((t * (48000 + ((h * 37) & 8191))) & 16777215) >> 6) + h * 64) +
        s12((((t * (28000 + ((h * 53) & 4095))) & 16777215) >> 6) + h * 16)) >>
        3);
    const amp = (((((lv * s.glo) >> 8) * fk) >> 12) * s.gsh) >> 12;
    if (amp < 8) continue;
    const tx = (s.sTex[i] & 63) - px;
    const ty = (s.sTex[i] >> 6) - py;
    if (ya < y0) ya = y0;
    if (yb > y1) yb = y1;
    // the patch is soft, so it goes into the half-size map: one weight for each block of two by two LEDs, taken on
    // the wider of its two rows, with the cloud's lumps, deeper than a flash's, at the block
    for (let by = ya >> 1; by <= yb >> 1; by++) {
      const r0 = by * 2;
      const yc = X1[r0 + 1] - X0[r0 + 1] > X1[r0] - X0[r0] ? r0 + 1 : r0;
      let xa = bxa;
      let xb = bxb;
      if (xa < X0[yc]) xa = X0[yc];
      if (xb > X1[yc]) xb = X1[yc];
      if (xa > xb) continue;
      const ny = NYT[yc];
      const ry = ny * vy;
      const rey = ny * ey;
      const rqy = ny * qy;
      const nb = NB[yc] - X0[yc];
      const trow = ((r0 + ty) & 63) << 6;
      for (let bx = xa >> 1; bx <= xb >> 1; bx++) {
        const x = bx * 2 < xa ? xa : bx * 2;
        const nx = NXT[x];
        const nz = NZ[nb + x];
        // across the storm first: most of the box is outside it that way, and past two widths the weight is nothing
        const dn = (nx * qx + rqy + nz * qz) >> 12;
        if (dn > a2q || dn < -a2q) continue;
        const de = (nx * ex + rey + nz * ez) >> 12;
        // a long storm reaches round toward the great circle a quarter turn from its middle: fade it out before that
        const fv = (nx * vx + ry + nz * vz) >> 12;
        if (fv < 0) continue;
        const u = (de * ib) >> 12;
        const w = (dn * ia) >> 12;
        if (u > 8191 || u < -8191 || w > 8191 || w < -8191) continue;
        const q = (u * u + w * w) >> 16;
        if (q >= 1024) continue;
        let k = (amp * GK[q >> 2]) >> 12;
        if (fv < 1024) k = (k * fv) >> 10;
        const p = by * HW + bx;
        const v = gb[p] + ((k * (TEX[trow + ((bx * 2 + tx) & 63)] - 120)) >> 7);
        gb[p] = v > 65535 ? 65535 : v;
      }
    }
  }
  // each flash into the light map, over the box its glow can reach
  for (let f = 0; f < NF; f++) {
    if (!s.fOn[f]) continue;
    const g = glow(s, f, t);
    if (g < 40) continue;
    view(s, s.fLat[f], s.fLon[f]);
    const vx = V3[0];
    const vy = V3[1];
    const vz = V3[2];
    if (vz < -800) continue;
    const d = s.fD[f];
    // u = r^2 / d^2 in Q8 from the chord: r^2 = 2 (1 - dot) R^2
    const F = Math.floor(110231552 / (d * d));
    const cmax = Math.floor(9437184 / F);
    // the peak: the energy spread over the depth squared, a flash at 40 sixteenths taken as 1
    let pk = (Math.floor((s.fE[f] * 1600) / (d * d)) * 9) >> 3;
    if (pk > 6000) pk = 6000;
    const amp = (pk * g) >> 12;
    if (amp < 4) continue;
    let reach = ((d * 3) >> 4) + 1;
    if (reach > 16) reach = 16;
    const px = (CX + ((vx * R16) >> 12)) >> 4;
    const py = (CY - ((vy * R16) >> 12)) >> 4;
    let ya = py - reach;
    let yb = py + reach;
    if (ya < y0) ya = y0;
    if (yb > y1) yb = y1;
    const tex = s.fTex[f];
    const tx = (tex & 63) - px;
    const ty = (tex >> 6) - py;
    if (reach >= 6) {
      // a deep flash is soft: into the half-size map with the storms
      for (let by = ya >> 1; by <= yb >> 1; by++) {
        const r0 = by * 2;
        const yc = X1[r0 + 1] - X0[r0 + 1] > X1[r0] - X0[r0] ? r0 + 1 : r0;
        let xa = px - reach;
        let xb = px + reach;
        if (xa < X0[yc]) xa = X0[yc];
        if (xb > X1[yc]) xb = X1[yc];
        if (xa > xb) continue;
        const ry = NYT[yc] * vy;
        const nb = NB[yc] - X0[yc];
        const trow = ((r0 + ty) & 63) << 6;
        for (let bx = xa >> 1; bx <= xb >> 1; bx++) {
          const x = bx * 2 < xa ? xa : bx * 2;
          const dot = (NXT[x] * vx + ry + NZ[nb + x] * vz) >> 12;
          let c2 = 4096 - dot;
          if (c2 < 0) c2 = 0;
          if (c2 > cmax) continue;
          const u = (c2 * F) >> 12;
          const k = (amp * KER[u >> 4]) >> 12;
          const p = by * HW + bx;
          const v = gb[p] + ((k * TEX[trow + ((bx * 2 + tx) & 63)]) >> 8);
          gb[p] = v > 65535 ? 65535 : v;
        }
      }
      continue;
    }
    for (let y = ya; y <= yb; y++) {
      let xa = px - reach;
      let xb = px + reach;
      if (xa < X0[y]) xa = X0[y];
      if (xb > X1[y]) xb = X1[y];
      if (xa > xb) continue;
      const ry = NYT[y] * vy;
      const nb = NB[y] - X0[y];
      const trow = ((y + ty) & 63) << 6;
      for (let x = xa; x <= xb; x++) {
        const dot = (NXT[x] * vx + ry + NZ[nb + x] * vz) >> 12;
        let c2 = 4096 - dot;
        if (c2 < 0) c2 = 0;
        if (c2 > cmax) continue;
        const u = (c2 * F) >> 12;
        const k = (amp * KER[u >> 4]) >> 12;
        const p = y * W + x;
        const v = acc[p] + ((k * TEX[trow + ((x + tx) & 63)]) >> 8);
        acc[p] = v > 65535 ? 65535 : v;
      }
    }
  }
  // the ball: the day, the haze lit through from behind, and the flashes
  const sx = s.sx;
  const sy = s.sy;
  const sz = s.sz;
  const cb = s.cb;
  const sb = s.sb;
  const hr = s.hr;
  const hg = s.hg;
  const hb = s.hb;
  // the haze's strength by how far behind the planet the star is: forward scattering
  let fw = -sz;
  if (fw < 0) fw = 0;
  fw = 600 + ((fw * fw) >> 12) * 3;
  for (let y = y0; y <= y1; y++) {
    const xa = X0[y];
    const xb = X1[y];
    if (xa > xb) continue;
    const ny = NYT[y];
    const ly = ny * sy;
    const py = ny * cb;
    const nb = NB[y] - xa;
    for (let x = xa; x <= xb; x++) {
      const nz = NZ[nb + x];
      const nx = NXT[x];
      const l = (nx * sx + ly + nz * sz) >> 12;
      let li = (l + 4096) >> 5;
      if (li < 0) li = 0;
      if (li > 256) li = 256;
      let r = 0;
      let gg = 0;
      let b = 0;
      const dy = DAY[li];
      if (dy > 0) {
        const sl = (py + nz * sb) >> 12;
        const lv = (dy * BAND[(sl + 4096) >> 5]) >> 8;
        r = (lv * 250) >> 12;
        gg = (lv * 212) >> 12;
        b = (lv * 166) >> 12;
      }
      const hz = HAZ[li];
      if (hz > 0) {
        const h = (((hz * LIMB[nz >> 5]) >> 12) * fw) >> 12;
        r += (h * 250) >> 12;
        gg += (h * 140) >> 12;
        b += (h * 140) >> 12;
      }
      const p = y * W + x;
      // the flashes, sharp and soft, the soft from the half-size map, each LED between its block and the three
      // nearest it; and lost in the day's light
      const bx = x >> 1;
      const by = y >> 1;
      const bx2 = x & 1 ? (bx < HW - 1 ? bx + 1 : bx) : bx > 0 ? bx - 1 : bx;
      const g0 = by * HW;
      const g2 = (y & 1 ? by + 1 : by - 1) * HW;
      let a = (acc[p] + ((9 * gb[g0 + bx] + 3 * (gb[g0 + bx2] + gb[g2 + bx]) + gb[g2 + bx2]) >> 4)) >> 2;
      if (dy > 0) a = (a * (dy >= 2048 ? 0 : 2048 - dy)) >> 11;
      if (a > 0) {
        const q = (a > 1023 ? 1023 : a) * 3;
        r += (TONE[q] * hr) >> 12;
        gg += (TONE[q + 1] * hg) >> 12;
        b += (TONE[q + 2] * hb) >> 12;
      }
      if (r > 0 || gg > 0 || b > 0) display.setPixel(x, y, r > 255 ? 255 : r, gg > 255 ? 255 : gg, b > 255 ? 255 : b);
    }
  }
  // the haze over the limb
  for (let i = 0; i < nring; i++) {
    const u = RGU[i];
    const v = RGV[i];
    const l = (u * sx + v * sy) >> 12;
    let li = (l + 4096) >> 5;
    if (li < 0) li = 0;
    if (li > 256) li = 256;
    const hz = HAZ[li];
    if (hz <= 0) continue;
    const h = (((hz * ABOVE[RGD[i] >> 1]) >> 12) * fw) >> 13;
    if (h < 40) continue;
    const r = (h * 250) >> 12;
    const gg = (h * 140) >> 12;
    const b = (h * 140) >> 12;
    display.setPixel(RGX[i], RGY[i], r > 255 ? 255 : r, gg, b);
  }
  // the moon, a rock lit by the star, copper in the planet's shadow; in front of the planet it hides what is behind
  {
    const RM = 76;
    const mcx = CX + s.mx;
    const mcy = CY - s.my;
    const sh = s.msh;
    const ps = s.glo * 3 > 4096 ? 4096 : s.glo * 3;
    for (let y = (mcy - RM) >> 4; y <= (mcy + RM) >> 4; y++) {
      if (y < 0 || y >= H) continue;
      for (let x = (mcx - RM) >> 4; x <= (mcx + RM) >> 4; x++) {
        if (x < 0 || x >= W) continue;
        const dx = x * 16 + 8 - mcx;
        const dy = mcy - y * 16 - 8;
        const r2 = dx * dx + dy * dy;
        if (r2 >= RM * RM) continue;
        if (s.mz < 0 && x >= X0[y] && x <= X1[y]) continue;
        const mnx = ((dx * 4096) / RM) | 0;
        const mny = ((dy * 4096) / RM) | 0;
        const mnz = isqrt(16777216 - mnx * mnx - mny * mny);
        const l = (mnx * sx + mny * sy + mnz * sz) >> 12;
        let li = (l + 4096) >> 5;
        if (li < 0) li = 0;
        if (li > 256) li = 256;
        const lv = (DAY[li] * sh) >> 12;
        const ec = ((4096 - sh) * (1400 + (l >> 2))) >> 12;
        let r = ((lv * 250) >> 12) + ((ec * 150) >> 12);
        let g = ((lv * 226) >> 12) + ((ec * 44) >> 12);
        let b = ((lv * 196) >> 12) + ((ec * 24) >> 12);
        // and on the face turned to the planet, the storms' own light, faint and violet
        let lp = -(((mnx * s.mx + mny * s.my + mnz * s.mz) / 736) | 0);
        if (lp > 0) {
          lp = (lp * ps) >> 12;
          r += (lp * 44) >> 12;
          g += (lp * 30) >> 12;
          b += (lp * 100) >> 12;
        }
        // the rim, a LED wide, at the share of the LED the disc covers
        const ed = RM * RM - r2;
        if (ed < 2400) {
          r = ((r * ed) / 2400) | 0;
          g = ((g * ed) / 2400) | 0;
          b = ((b * ed) / 2400) | 0;
        }
        display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
      }
    }
  }
  // sprites: a red head over the limb on a thin violet stalk
  for (let k = 0; k < NSP; k++) {
    if (!s.pOn[k]) continue;
    const el = (t - s.pT0[k]) | 0;
    if (el < 0) continue;
    const ei = (el * 3) >> 2;
    const g = ei <= 256 ? ENV[ei] : 0;
    const amp = (s.pA[k] * g) >> 12;
    if (amp < 60) continue;
    const u = s.pU[k];
    const v = s.pV[k];
    const hh = s.pH[k];
    const bx = s.pX[k];
    const by = s.pY[k];
    const reach = (hh >> 4) + 3;
    const cx = (bx >> 4) + ((u * reach) >> 13);
    const cy = (by >> 4) - ((v * reach) >> 13);
    for (let y = cy - reach; y <= cy + reach; y++) {
      if (y < 0 || y >= H) continue;
      for (let x = cx - reach; x <= cx + reach; x++) {
        if (x < 0 || x >= W) continue;
        const dx = x * 16 + 8 - bx;
        const dy = by - (y * 16 + 8);
        const al = (dx * u + dy * v) >> 12; // out from the limb, 16ths
        let ac = (dx * v - dy * u) >> 12; // across
        if (ac < 0) ac = -ac;
        if (al < 12 || al > hh + 24) continue;
        // the head: the top two fifths, two LEDs wide; the stalk below it, one wide, fading down
        const top = hh - (((hh * 2) / 5) | 0);
        let wv = 0;
        let rr = 0;
        let gv = 0;
        let bv = 0;
        if (al >= top) {
          const w = 30 - ((((al - top) * 10) / hh) | 0);
          const q = ac >= w ? 0 : 4096 - ((ac * 4096) / w | 0);
          const e = al > hh ? 4096 - (((al - hh) * 4096) / 24 | 0) : 4096;
          wv = (q * e) >> 12;
          rr = 255;
          gv = 36;
          bv = 60;
        } else {
          const q = ac >= 16 ? 0 : 4096 - ac * 256;
          const e = (((al - 12) * 4096) / (top - 12 + 1)) | 0;
          wv = (q * e) >> 12;
          rr = 170;
          gv = 40;
          bv = 150;
        }
        const a = (amp * wv) >> 12;
        if (a < 200) continue;
        const r = (rr * a) >> 12;
        const gq = (gv * a) >> 12;
        const b = (bv * a) >> 12;
        display.setPixel(x, y, r, gq, b);
      }
    }
  }
}
