// ===== Patternflow pattern =====
// Title:   Circumbinary
// Family:  twosun
// Idea:    A gas giant that circles a close pair of stars, a blue-white one and a smaller orange one, seen from a drifting probe: each star draws its own terminator, so the globe is white where both stars stand over it and blue or orange where only one does, and as the pair swing round each other every 50 seconds the blue side and the orange side change places; each moon throws two shadows onto the clouds, an orange one where it hides the blue star and a blue one where it hides the orange star, and turns orange, black and blue as it passes through the planet's own two shadows; twice in the planet's year the pair's orbit is seen edge on and the stars pass in front of each other: when the blue star covers the orange one the whole globe goes blue for a few seconds, and when the orange one crosses the blue one the globe only dims and warms a little.
// Author:  patternflow-lab
// Date:    2026-12-11
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the circumbinary planet Kepler-16b, a cold giant that circles an orange and a red dwarf every 229 days while the pair eclipse each other every 41 (Doyle et al., 2011, from memory), and the coloured shadows a second lamp of another colour gives (Goethe's Farbenlehre, 1810); the planet, its two moons and the pair are invented: a blue-white star near 8500 K and an orange one near 4200 K that lands 0.6 of its light, the planet's orbit run nearly over the pair's poles, orbits pressed into 50 seconds for the pair, 229 for the planet and 37 and 61 for the moons, and the planet's orbit given an eccentricity of 0.06 where Kepler-16b's is under 0.01 (from memory); original, pattern round 416
// Round:   416
// ===============================
// @matrix 64x128
// @knobs Orbit=-1..1, Phase=0..4, Haze=-1..1, Moons=-1..1
//
// Knob 1: Orbit. How far out the planet circles the pair. At -1 it hugs them closer than a real orbit could last, the stars swing 72 degrees apart in its sky, the light is a quarter stronger, half the lit face is one colour or the other and each moon's two shadows sit far apart; at 0 the stars swing 36 degrees apart; at 1 the planet is far out, the stars almost touch, the light is 0.6 as strong, the colours are threads along the terminator and each moon's two shadows merge into one black spot.
// Knob 2: Phase. How far round from the stars the probe sits. At 0 it is 20 degrees off them and the globe is nearly full; at 2 it is 40 degrees round, the globe is gibbous with its night side a crescent along the bottom, and the two terminators run side by side across the lower globe with one colour between them; at 3 it is 85 degrees round and the globe is cut in half; at 4 it is 158 degrees round, the globe is a thin crescent, blue at one end and orange at the other, its haze rings the limb and the two stars hang in the sky above it.
// Knob 3: Haze. How thick the high haze is. At -1 the air is clear, both terminators are sharp and the limb is dark; at 0 a thin veil softens the lines and rims the lit limb; at 1 the haze carries each star's light half way across the night side and lights a wide ring of both colours round the globe.
// Knob 4: Moons. How big the two moons are. At -1 they are 0.09 and 0.11 of the planet across and their shadows are dots; at 0 they are 0.2 and 0.25 across; at 1 they are 0.6 and 0.75 across, worlds in their own right, and the inner one's two shadows, one orange, one blue and black where they overlap, cover a good part of the globe.

const W = 64;
const H = 128;
const RQ = 448; // the globe's radius, 28 LEDs in 16ths, as the probe drifts nearer and further: 25 to 31
const CX0 = 512; // where the globe sits at rest, in 16ths of an LED
const CY0 = 1152;
const F4 = 2195; // the probe's lens, 16ths of an LED per unit tangent: the globe is 11.5 degrees in radius, the probe 5 radii out
const NS = 14; // storms on the clouds
const NM = 2; // moons
// the pair go round each other in 50 s, and the planet round the pair in 229 s
const KB = 85899; // 2^32 / 50000 ms
const KY = 18755; // 2^32 / 229000 ms
const QA = 1229; // the share of the pair's separation the blue star swings, 0.3 (Q12)
const QB = 2867; // and the orange one, 0.7
const OBL = 29127; // the planet's axis, 40 degrees off its orbit
// how the probe drifts from where the knobs put it: six slow swings (44, 91, 76, 62, 96 and 137 s, as 2^32 / ms),
// their periods picked so that no lag under four minutes brings most of them back in step with the pair, the year
// and the moons at once, and how far each goes
const WK = [98059, 47094, 56737, 69837, 44974, 31304];
const WA = [7000, 11520, 12000, 48, 40, 40]; // phase 10 degrees either way, out of the plane 16, roll 16 (1/262144
// of a turn), across 3 LEDs, up and down 2.5, nearer and further 2.5 LEDs on the globe's radius (16ths)

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// the sine of an angle in 1/262144 of a turn, interpolated, Q14
function sinA(a8) {
  const i = (a8 >> 8) & 1023;
  const f = a8 & 255;
  const s0 = SIN[i];
  const s1 = SIN[(i + 1) & 1023];
  return s0 + (((s1 - s0) * f) >> 8);
}
function cosA(a8) {
  return sinA(a8 + 65536);
}
// and Q12
function s12(a8) {
  return sinA(a8) >> 2;
}
function c12(a8) {
  return sinA(a8 + 65536) >> 2;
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

// the globe's height z (Q12) by radius squared (Q24 >> 13)
const ZT = new Int32Array(2048);
for (let i = 0; i < 2048; i++) ZT[i] = isqrt((2048 - i) * 8192 - 4096);

// a smooth step 0 to 256 over 0 to 256
const SMOOTH = new Int32Array(257);
for (let i = 0; i <= 256; i++) SMOOTH[i] = (i * i * (768 - 2 * i)) >> 16;

// the bands by the sine of latitude (index (s + 4096) >> 5): pale zones and buff belts, uneven in width, darker
// toward the poles, out of 256. How dark the belts run drifts on two slow clocks of their own (131 and 79 s), up
// and down the latitudes, so a belt fades while another one darkens. From 36 to 62 degrees of latitude the belts fade
// to a quarter, so high up the clouds are a plain hood and not rings round the pole
const KW1 = 32786;
const KW2 = 54367;
function buildBands(s, t) {
  const p1 = (Math.imul(t, KW1) >>> 14) + s.bw0;
  const p2 = (Math.imul(t, KW2) >>> 14) + s.bw1;
  for (let i = 0; i <= 256; i++) {
    const sl = i * 32 - 4096;
    // three ripples that do not share a period, so no two belts are alike
    const v = sinA(sl * 150 + 9000) + (sinA(sl * 410 + 40000) >> 1) + (sinA(sl * 970 + 100000) >> 2); // Q14
    const amp = 40 + ((sinA(p1 + sl * 40) * 18) >> 14) + ((sinA(p2 - sl * 70) * 14) >> 14); // 8 to 72
    const p = sl < 0 ? -sl : sl;
    const fd = p < 2400 ? 256 : p > 3600 ? 60 : 256 - (((p - 2400) * 196) / 1200 | 0);
    const am = (amp * fd) >> 8;
    let a = 205 + ((v * am) >> 14);
    if (a > 248) a = 248;
    if (p > 3300) a -= ((p - 3300) * 60) >> 10;
    const belt = v < -3000 ? ((-v - 3000) * am) >> 14 : 0;
    const g = a - (belt >> 1) - 6;
    const b = a - belt - 18;
    s.BR[i] = a;
    s.BG[i] = g < 0 ? 0 : g;
    s.BB[i] = b < 0 ? 0 : b;
  }
}

// limb darkening of the cloud deck by the globe's height z (index z >> 4), out of 256
const LDV = new Int32Array(257);
for (let i = 0; i <= 256; i++) LDV[i] = 196 + ((60 * isqrt(i * 256)) >> 8);

// a storm's brightness by (1 - cos) over its own (1 - cos), in 64ths
const STP = new Int32Array(65);
for (let k = 0; k <= 64; k++) STP[k] = k >= 64 ? 0 : ((64 - k) * (64 - k) * 256) >> 12;

// a star in the sky: its disc and the glare round it, by distance squared in 16ths of an LED (index d2 >> 6)
const GLW = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  const d2 = i * 64; // Q8 of LED^2
  let v = Math.floor((256 * 4096) / (4096 + Math.floor((d2 * 4096) / 2600))); // the glare, falling as 1/(1 + (r/3.2)^2)
  v = (v * 3) >> 2;
  if (d2 < 1300) v = 256 + Math.floor(((1300 - d2) * 200) / 1300); // the disc, 2.3 LEDs across the middle
  GLW[i] = v;
}

// how much of one star the other hides, by the distance between their centres over the sum of their radii (64ths),
// counted on a grid of 128 by 128 half steps over the blue star: the orange star is 0.625 of the blue one across
const OVA = new Int32Array(65); // the blue star hidden by the orange one in front, out of 256
const OVB = new Int32Array(65); // the orange star hidden by the blue one in front
(function () {
  const ra = 64; // the blue star's radius in grid steps
  const rb = 40; // the orange star's
  // the whole of each disc, counted on its own centre (the orange one runs off the grid once it is far out)
  let inA = 0;
  let inB = 0;
  for (let j = -64; j < 64; j++) {
    for (let i = -64; i < 64; i++) {
      const x = i * 2 + 1; // half steps, so the grid is symmetric
      const y = j * 2 + 1;
      if (x * x + y * y <= 4 * ra * ra) inA++;
      if (x * x + y * y <= 4 * rb * rb) inB++;
    }
  }
  for (let k = 0; k <= 64; k++) {
    const d = ((ra + rb) * k) >> 6;
    // the part they share, which lies inside the blue disc and so on the grid
    let both = 0;
    for (let j = -64; j < 64; j++) {
      for (let i = -64; i < 64; i++) {
        const x = i * 2 + 1;
        const y = j * 2 + 1;
        const xb = x - 2 * d;
        if (x * x + y * y <= 4 * ra * ra && xb * xb + y * y <= 4 * rb * rb) both++;
      }
    }
    OVB[k] = Math.floor((both * 256) / inB);
    OVA[k] = Math.floor((both * 256) / inA);
  }
})();

// the moons: orbit radius and radius (Q12 of the planet's radius), the period in ms as 2^32 / period, and their colour
const MR = [7600, 10650];
const MRAD = [820, 1030];
const MK = [115767, 70066]; // 37.1 s and 61.3 s
const MCR = [236, 160];
const MCG = [232, 142];
const MCB = [226, 122];

// state
let st = null;

function newState() {
  return {
    built: false,
    first: true,
    place: false,
    tms: 0,
    tr: 0,
    k1s: 0,
    k2s: 0,
    k3s: 0,
    k4s: 0,
    wp: [0, 0, 0, 0, 0, 0], // the swings' phases
    da: 0, db: 0, dr: 0, dcx: 0, dcy: 0, dz: 0,
    th0: 0,
    io0: 0,
    lam0: 0,
    mph: [0, 0],
    bw0: 0, bw1: 0, // the belts' weather
    // the storms
    slat: new Int32Array(NS), // sine of latitude, Q12
    sclat: new Int32Array(NS), // its cosine
    slon: new Int32Array(NS), // longitude, 1/262144 of a turn
    sw: new Int32Array(NS), // drift, 1/262144 of a turn a second
    srad: new Int32Array(NS), // 1 - cos of its radius, Q24
    samp: new Int32Array(NS), // how much it whitens (or darkens, below 0) the cloud, out of 256
    sage: new Int32Array(NS), // ms lived
    slife: new Int32Array(NS), // ms it lives
    // the tables that follow Haze
    hz: -99999,
    IL: new Int32Array(544),
    IL2: new Int32Array(544),
    HZI: new Int32Array(257),
    HZO: new Int32Array(160),
    // the bands
    BR: new Int32Array(257),
    BG: new Int32Array(257),
    BB: new Int32Array(257),
    // the frame's geometry
    cx: CX0, cy: CY0,
    rq: RQ, // the globe's radius on screen, 16ths of an LED
    invr: 599186, // 4096 * 65536 / rq: a 16th of an LED in Q12 of the radius, times 65536
    sA: [0, 0, 0], sB: [0, 0, 0], // the stars' directions in screen space, Q12 (x right, y up, z toward the probe)
    ax: [0, 0, 0], // the planet's axis in screen space
    LA: 256, LB: 256, // how much of each star is not hidden
    fwA: 0, fwB: 0, // how strongly the haze throws each star's light forward toward the probe
    msx: [0, 0], msy: [0, 0], msz: [0, 0], // the moons in screen space, Q12 of the planet's radius
    mq: [0, 0], // their screen radius, 16ths of an LED
    mr: [0, 0], // their radius, Q12 of the planet's, as Moons sets it
    mdx: [0, 0], mdy: [0, 0], mdz: [0, 0], pshA: [0, 0], pshB: [0, 0],
    mpx: [0, 0], mpy: [0, 0], // their screen centre, 16ths of an LED
    ssx: new Int32Array(NS), ssy: new Int32Array(NS), ssz: new Int32Array(NS), sv: new Int32Array(NS),
    sunx: [0, 0], suny: [0, 0], sunOn: [false, false],
    lk: 4096, // the light, by how far out the planet is
  };
}

function spawnStorm(s, i, born) {
  const h = rnd();
  const sl = ((h & 1023) * 7) - 3584; // within 61 degrees of the equator
  s.slat[i] = sl;
  s.sclat[i] = isqrt(16777216 - sl * sl);
  s.slon[i] = (h >>> 10) & 262143;
  const band = ((sl + 4096) >> 9) & 7;
  // the bands run at their own speeds, the equator fastest: 36 s a turn there
  const sp = [4400, 6100, 5200, 7282, 7282, 5600, 6400, 4700][band];
  s.sw[i] = sp;
  const h2 = rnd();
  // the first three are great ovals, 0.18 to 0.3 rad across, the rest small, 0.06 to 0.12
  const big = i < 3;
  const r = big ? 180 + (h2 & 127) : 60 + (h2 & 63); // in 1/1024 rad
  s.srad[i] = r * r * 8; // (1 - cos r) in Q24 is r^2 / 2
  if (big) s.samp[i] = (h2 >>> 8) % 3 === 0 ? -100 : 120 + ((h2 >>> 12) & 63);
  else s.samp[i] = (h2 >>> 8) % 4 === 0 ? -110 : 150 + ((h2 >>> 12) & 63);
  s.slife[i] = 40000 + ((h2 >>> 14) % 70000);
  s.sage[i] = born ? 0 : (h2 >>> 3) % s.slife[i];
}

function buildHaze(s, k3) {
  // the twilight's half width in the star's cosine: clear 0.015, the opening 0.09, thick 0.53
  const w = 60 + (((k3 + 4096) * 300) >> 12) + (k3 > 0 ? (k3 * 1500) >> 12 : 0);
  for (let i = 0; i < 544; i++) {
    const m = (i < 512 ? i : 512) * 16 - 4096;
    let v;
    if (m >= w) v = m;
    else if (m <= -w) v = 0;
    else v = Math.floor(((m + w) * (m + w)) / (4 * w));
    // a shoulder: cloud tops stay bright far from the star, so each star's own band reads to its terminator
    v = (isqrt(v * 4096) * 3 + v) >> 2;
    s.IL[i] = v >> 4; // out of 256
    // the haze itself is lit further round
    const w2 = w * 3 + 300;
    let u;
    if (m <= -w2) u = 0;
    else u = Math.floor(((m + w2) * 256) / (4096 + w2));
    s.IL2[i] = u > 256 ? 256 : u;
  }
  // the haze seen edge on, inside the limb by z >> 4 and outside it by radius squared past one
  const amt = 20 + (((k3 + 4096) * 260) >> 12); // 20 clear, 150 at the opening, 280 thick
  const dep = 6 + (((k3 + 4096) * 14) >> 12); // how far in from the limb it shows, in z/64: 0.09, 0.31, 0.53
  for (let i = 0; i <= 256; i++) s.HZI[i] = i >= dep * 4 ? 0 : Math.floor(((dep * 4 - i) * (dep * 4 - i) * amt) / (dep * dep * 16));
  const out = 16 + (((k3 + 4096) * 68) >> 12); // how far out, in (r^2 - 1) Q24 >> 16: 1.03, 1.12, 1.26 radii
  for (let i = 0; i < 160; i++) s.HZO[i] = i >= out ? 0 : Math.floor(((out - i) * (out - i) * amt) / (out * out));
  s.hz = k3;
}

export function setup(params) {
  st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.tms = 40000 + (rnd() & 8191);
  // the pair open at their widest two and a half seconds in, give or take 11 degrees, either star leading
  const jit = (rnd() & 16383) - 8192;
  const lead = (rnd() & 1) << 17;
  st.th0 = (jit + lead - (Math.imul(st.tms + 2500, KB) >>> 14)) & 262143;
  // and the year a sixth to a fifth of the way round, where the pair's orbit looks open and the line they swing
  // along lies across the terminators
  st.io0 = (43690 + (rnd() & 8191) - (Math.imul(st.tms + 2500, KY) >>> 14)) & 262143;
  // and the planet's season near an equinox, where the stars stand near its equator and the moons' shadows can fall
  // on it
  const ej = (rnd() & 16383) - 8192;
  const eq = ej + 65536 + ((rnd() & 1) << 17);
  st.lam0 = (eq - (Math.imul(st.tms + 2500, KY) >>> 14)) & 262143;
  st.mph[0] = rnd() & 262143;
  st.mph[1] = rnd() & 262143;
  for (let i = 0; i < 6; i++) st.wp[i] = rnd() & 262143;
  st.bw0 = rnd() & 262143;
  st.bw1 = rnd() & 262143;
  for (let i = 0; i < NS; i++) spawnStorm(st, i, false);
  st.built = true;
}

// a world vector into screen space, by the camera's rows
function toScreen(cam, wx, wy, wz, out) {
  out[0] = (wx * cam[0] + wy * cam[1] + wz * cam[2]) >> 12;
  out[1] = (wx * cam[3] + wy * cam[4] + wz * cam[5]) >> 12;
  out[2] = (wx * cam[6] + wy * cam[7] + wz * cam[8]) >> 12;
}

const CAM = new Int32Array(9);
const TMP = [0, 0, 0];
const E1 = [0, 0, 0];
const E2 = [0, 0, 0];

// the frame's geometry at time t, from the knobs as they stand: the probe's drift, the pair, the camera, the stars,
// the planet's axis and its equator
function geom(s, t) {
  // the probe's drift
  {
    const w = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 6; i++) w[i] = (WA[i] * sinA((Math.imul(t, WK[i]) >>> 14) + s.wp[i])) >> 14;
    s.da = w[0];
    s.db = w[1];
    s.dr = w[2];
    s.dcx = w[3];
    s.dcy = w[4];
    s.dz = w[5];
  }
  // the pair: the separation in the planet's sky, along the planet's orbit (x) and across it (y), in 1/262144 of a turn
  // Orbit: 36 degrees at the opening, 72 at -1, 5.6 at 1. The planet's own orbit is a little eccentric (0.06), so
  // through its year the pair draw 6% further apart and the light grows 12% stronger as it closes in, and shrink
  // again as it draws away
  const yr = (Math.imul(t, KY) >>> 14) + s.io0;
  const ecc = sinA(yr + 30000); // Q14
  const sep0 = s.k1s < 0 ? 26214 - ((s.k1s * 26214) >> 12) : 26214 - ((s.k1s * 22118) >> 12);
  const sep = sep0 + ((sep0 * ((ecc * 245) >> 14)) >> 12);
  const th = (Math.imul(t, KB) >>> 14) + s.th0;
  // and the light: 1.25 times as strong close in, 0.6 far out
  s.lk = s.k1s < 0 ? 4096 - ((s.k1s * 1024) >> 12) : 4096 - ((s.k1s * 1638) >> 12);
  s.lk += (s.lk * ((ecc * 500) >> 14)) >> 12;
  // the planet's orbit runs nearly over the pair's poles, so twice a year the pair's orbit is seen edge on (the stars
  // swing to and fro along a line and pass in front of each other) and twice it is seen open (they circle), and the
  // line it lies along turns a quarter turn between: across the terminators at the start of the year, along them
  // half a year on
  const kap = sinA(yr); // how open, Q14
  const zeta = 32768 - ((32768 * cosA(yr)) >> 14);
  const u0 = (sep * cosA(th)) >> 14;
  const v0 = (((sep * sinA(th)) >> 14) * kap) >> 14;
  const cz = cosA(zeta);
  const sz = sinA(zeta);
  const sx = (u0 * cz - v0 * sz) >> 14;
  const sy = (u0 * sz + v0 * cz) >> 14;
  const behind = sinA(th) > 0; // the orange star is the far one
  // eclipses: how far apart the two discs are over the sum of their radii (the blue star 0.16 of the separation, the orange 0.1)
  const d = isqrt((sx >> 1) * (sx >> 1) + (sy >> 1) * (sy >> 1)) * 2;
  const rsum = (sep * 1065) >> 12;
  const u = Math.floor((d * 64) / rsum);
  s.LA = 256;
  s.LB = 256;
  if (u < 64) {
    if (behind) s.LB = 256 - OVB[u];
    else s.LA = 256 - OVA[u];
  }
  // each star's direction from the planet, in the world: x toward the pair, y along the plane, z out of it
  const aA = -((sx * QA) >> 12);
  const gA = -((sy * QA) >> 12);
  const aB = (sx * QB) >> 12;
  const gB = (sy * QB) >> 12;

  // the probe: phase round from the pair, and how far out of the plane
  // Phase: 20 degrees at 0, 40 at the opening, 85 at 3, 158 at 4 (20 + 7.3 x + 130.7 x^3 for x = k / 4)
  const phi = 14564 + ((s.k2s * 5340) >> 12) + ((((((s.k2s * s.k2s) >> 12) * s.k2s) >> 12) * 95144) >> 12) + s.da;
  const bet = 2900 + s.db; // 4 degrees out of the planet's orbit, and the drift
  const sp = s12(phi);
  const cp = c12(phi);
  const sb = s12(bet);
  const cb = c12(bet);
  // toward the probe C, up U (the stars' side), right R = U x C, then the roll
  const Cx = cp;
  const Cy = (sp * cb) >> 12;
  const Cz = (sp * sb) >> 12;
  const Ux = sp;
  const Uy = -((cp * cb) >> 12);
  const Uz = -((cp * sb) >> 12);
  const Rx = 0;
  const Ry = -sb;
  const Rz = cb;
  const sr = s12(s.dr);
  const cr = c12(s.dr);
  CAM[0] = (cr * Rx + sr * Ux) >> 12;
  CAM[1] = (cr * Ry + sr * Uy) >> 12;
  CAM[2] = (cr * Rz + sr * Uz) >> 12;
  CAM[3] = (cr * Ux - sr * Rx) >> 12;
  CAM[4] = (cr * Uy - sr * Ry) >> 12;
  CAM[5] = (cr * Uz - sr * Rz) >> 12;
  CAM[6] = Cx;
  CAM[7] = Cy;
  CAM[8] = Cz;
  s.cx = CX0 + s.dcx;
  s.cy = CY0 + s.dcy;
  s.rq = RQ + s.dz;
  s.invr = Math.floor(268435456 / s.rq);

  // the stars in screen space
  {
    const ca = c12(gA);
    toScreen(CAM, (ca * c12(aA)) >> 12, (ca * s12(aA)) >> 12, s12(gA), TMP);
    s.sA[0] = TMP[0];
    s.sA[1] = TMP[1];
    s.sA[2] = TMP[2];
    const cbb = c12(gB);
    toScreen(CAM, (cbb * c12(aB)) >> 12, (cbb * s12(aB)) >> 12, s12(gB), TMP);
    s.sB[0] = TMP[0];
    s.sB[1] = TMP[1];
    s.sB[2] = TMP[2];
  }
  // the haze throws light forward: strong when a star is behind the planet, by its z toward the probe
  {
    const fa = -s.sA[2] > 0 ? -s.sA[2] : 0;
    const fb = -s.sB[2] > 0 ? -s.sB[2] : 0;
    const qa = (fa * fa) >> 12;
    const qb = (fb * fb) >> 12;
    s.fwA = 110 + ((((qa * qa) >> 12) * 230) >> 12);
    s.fwB = 110 + ((((qb * qb) >> 12) * 230) >> 12);
  }
  // the stars in the picture, when the probe looks toward them past the planet
  for (let k = 0; k < 2; k++) {
    const v = k === 0 ? s.sA : s.sB;
    s.sunOn[k] = false;
    if (v[2] < -1400) {
      const nz = -v[2];
      s.sunx[k] = s.cx + (((F4 * v[0]) / nz) | 0);
      s.suny[k] = s.cy - (((F4 * v[1]) / nz) | 0);
      if (s.sunx[k] > -256 && s.sunx[k] < 64 * 16 + 256 && s.suny[k] > -256 && s.suny[k] < 128 * 16 + 256) s.sunOn[k] = true;
    }
  }

  // the planet's axis and equator, turning against the pair once a year
  const lam = (Math.imul(t, KY) >>> 14) + s.lam0;
  const sl = s12(lam);
  const cl = c12(lam);
  const se = s12(OBL);
  const ce = c12(OBL);
  toScreen(CAM, (se * cl) >> 12, (se * sl) >> 12, ce, TMP);
  s.ax[0] = TMP[0];
  s.ax[1] = TMP[1];
  s.ax[2] = TMP[2];
  toScreen(CAM, -sl, cl, 0, E1);
  toScreen(CAM, -((ce * cl) >> 12), -((ce * sl) >> 12), se, E2);
}

// the inner moon's phase at time t that puts both its shadows furthest onto the side the probe sees, or one when
// the two cannot both be seen
function placeMoon(s, t) {
  let best = 0;
  let bp = -1;
  for (let k = 0; k < 64; k++) {
    const a = k << 12;
    const c = c12(a);
    const sn = s12(a);
    const mx = (MR[0] * ((c * E1[0] + sn * E2[0]) >> 12)) >> 12;
    const my = (MR[0] * ((c * E1[1] + sn * E2[1]) >> 12)) >> 12;
    const mz = (MR[0] * ((c * E1[2] + sn * E2[2]) >> 12)) >> 12;
    let lo = 4096;
    let hi = -1;
    for (let j = 0; j < 2; j++) {
      const v = j === 0 ? s.sA : s.sB;
      const b = (mx * v[0] + my * v[1] + mz * v[2]) >> 12;
      const disc = ((b * b) >> 12) - (((mx * mx + my * my + mz * mz) >> 12) - 4096);
      let hz = -1;
      if (disc > 0) {
        const q = b - isqrt(disc * 4096);
        if (q > 0) {
          const ex = (q * v[0]) >> 12;
          const ey = (q * v[1]) >> 12;
          hz = mz - ((q * v[2]) >> 12);
          // the other star must light the spot, or the shadow has no colour to show
          const o = j === 0 ? s.sB : s.sA;
          if ((((mx - ex) * o[0] + (my - ey) * o[1] + hz * o[2]) >> 12) < 1200) hz = -1;
          // and the moon must not stand in front of it
          const rr = (MRAD[0] * 3) >> 1;
          if (mz > 0 && ex * ex + ey * ey < rr * rr) hz = -1;
        }
      }
      if (hz < lo) lo = hz;
      if (hz > hi) hi = hz;
    }
    // both shadows if it can be had, else one
    const sc = lo > 0 ? 8192 + lo : hi;
    if (sc > best) {
      best = sc;
      bp = a;
    }
  }
  if (bp >= 0) s.mph[0] = (bp - (Math.imul(t, MK[0]) >>> 14)) & 262143;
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
    s.place = true;
  } else {
    s.k1s += (((t1 - s.k1s) * ms) / 300) | 0;
    s.k2s += (((t2 - s.k2s) * ms) / 300) | 0;
    s.k3s += (((t3 - s.k3s) * ms) / 300) | 0;
    s.k4s += (((t4 - s.k4s) * ms) / 300) | 0;
  }
  if (s.hz !== s.k3s) buildHaze(s, s.k3s);
  buildBands(s, t);

  // the storms drift with their bands, swell, fade and are born again somewhere else
  for (let i = 0; i < NS; i++) {
    s.slon[i] = (s.slon[i] + ((s.sw[i] * ms) / 1000 | 0)) & 262143;
    s.sage[i] += ms;
    if (s.sage[i] >= s.slife[i]) spawnStorm(s, i, true);
  }

  if (s.place) {
    // the inner moon starts where both its shadows fall on the side the probe sees, two seconds in
    s.place = false;
    geom(s, (t + 2000) >>> 0);
    placeMoon(s, (t + 2000) >>> 0);
  }
  geom(s, t);

  // the moons, in the equator. Moons: 0.45 of their size at -1, 3 times it at 1
  const msc = s.k4s < 0 ? 4096 + ((s.k4s * 2253) >> 12) : 4096 + ((s.k4s * 8192) >> 12);
  for (let i = 0; i < NM; i++) {
    s.mr[i] = (MRAD[i] * msc) >> 12;
    const ps = (Math.imul(t, MK[i]) >>> 14) + s.mph[i];
    const c = c12(ps);
    const sn = s12(ps);
    const ex = (c * E1[0] + sn * E2[0]) >> 12;
    const ey = (c * E1[1] + sn * E2[1]) >> 12;
    const ez = (c * E1[2] + sn * E2[2]) >> 12;
    s.msx[i] = (MR[i] * ex) >> 12;
    s.msy[i] = (MR[i] * ey) >> 12;
    s.msz[i] = (MR[i] * ez) >> 12;
    // a little perspective: nearer moons are larger and further out
    const pz = 4096 + ((s.msz[i] * 205) >> 12); // 1 + 0.05 z
    s.mpx[i] = s.cx + ((((s.msx[i] * s.rq) >> 12) * pz) >> 12);
    s.mpy[i] = s.cy - ((((s.msy[i] * s.rq) >> 12) * pz) >> 12);
    s.mq[i] = (((s.mr[i] * s.rq) >> 12) * pz) >> 12;
    // the way from the planet to the moon, and how much of each star's day side the moon sees, for the planetshine
    s.mdx[i] = ((s.msx[i] * 4096) / MR[i]) | 0;
    s.mdy[i] = ((s.msy[i] * 4096) / MR[i]) | 0;
    s.mdz[i] = ((s.msz[i] * 4096) / MR[i]) | 0;
    const fA = 4096 + ((s.mdx[i] * s.sA[0] + s.mdy[i] * s.sA[1] + s.mdz[i] * s.sA[2]) >> 12);
    const fB = 4096 + ((s.mdx[i] * s.sB[0] + s.mdy[i] * s.sB[1] + s.mdz[i] * s.sB[2]) >> 12);
    s.pshA[i] = (fA * 24) >> 13; // up to 0.09 of full light, out of 256
    s.pshB[i] = (fB * 24) >> 13;
  }

  // the storms in screen space
  for (let i = 0; i < NS; i++) {
    const c = c12(s.slon[i]);
    const sn = s12(s.slon[i]);
    const cl2 = s.sclat[i];
    const sl2 = s.slat[i];
    for (let k = 0; k < 3; k++) {
      const v = (((c * E1[k] + sn * E2[k]) >> 12) * cl2 + sl2 * s.ax[k]) >> 12;
      if (k === 0) s.ssx[i] = v;
      else if (k === 1) s.ssy[i] = v;
      else s.ssz[i] = v;
    }
    // swell in over the first eighth of its life and fade over the last quarter
    const a = s.sage[i];
    const L = s.slife[i];
    let f = 256;
    if (a < L >> 3) f = Math.floor((a * 2048) / L);
    else if (a > L - (L >> 2)) f = Math.floor(((L - a) * 1024) / L);
    s.sv[i] = (s.samp[i] * f) >> 8;
  }
}

// the stars' light on the clouds: the blue star and the orange one (the orange one lands 0.6 of the blue one's light)
const CA = [94, 176, 310];
const CB = [248, 158, 40];

// a star's cosine (Q12) as an index into the light tables, held inside them
function li(m) {
  const j = (m + 4096) >> 4;
  return j < 0 ? 0 : j > 543 ? 543 : j;
}

// one moon's shadow, cast by one star, on a point n of the planet (Q12): out of 256
function moonShadow(mx, my, mz, rm, sv, nx, ny, nz) {
  const vx = mx - nx;
  const vy = my - ny;
  const vz = mz - nz;
  const t = (vx * sv[0] + vy * sv[1] + vz * sv[2]) >> 12;
  if (t <= 0) return 256;
  const vv = (vx * vx + vy * vy + vz * vz) >> 12;
  const p2 = vv - ((t * t) >> 12);
  // the penumbra: the star is about 2.4 degrees across at the opening, 0.04 of the distance to the moon either way
  const pw = (t * 170) >> 12;
  const hi = rm + pw;
  const hi2 = (hi * hi) >> 12;
  if (p2 >= hi2) return 256;
  const lo = rm - pw;
  const lo2 = lo > 0 ? (lo * lo) >> 12 : 0;
  if (p2 <= lo2) return lo > 0 ? 0 : 256 - Math.floor(((rm * rm) * 256) / (hi * hi));
  return SMOOTH[Math.floor(((p2 - lo2) * 256) / (hi2 - lo2))];
}

// the planet's shadow on a point p (Q12, the planet's radius 4096) cast by one star: out of 256
function planetShadow(px, py, pz, sv) {
  const t = (px * sv[0] + py * sv[1] + pz * sv[2]) >> 12;
  if (t >= 0) return 256;
  const pp = (px * px + py * py + pz * pz) >> 12;
  const p2 = pp - ((t * t) >> 12);
  const pw = (-t * 170) >> 12;
  const hi = 4096 + pw;
  const lo = 4096 - pw;
  const hi2 = (hi * hi) >> 12;
  const lo2 = (lo * lo) >> 12;
  if (p2 >= hi2) return 256;
  if (p2 <= lo2) return 0;
  return SMOOTH[Math.floor(((p2 - lo2) * 256) / (hi2 - lo2))];
}

export function draw(display, params) {
  if (!params.st || !params.st.built) return;
  const s = params.st;
  const cx = s.cx;
  const cy = s.cy;
  const rq = s.rq;
  const invr = s.invr;
  const sA = s.sA;
  const sB = s.sB;
  const ax0 = s.ax[0];
  const ax1 = s.ax[1];
  const ax2 = s.ax[2];
  const IL = s.IL;
  const IL2 = s.IL2;
  const HZI = s.HZI;
  const HZO = s.HZO;
  // each star's light, with what the other hides of it
  const car = (((CA[0] * s.LA) >> 8) * s.lk) >> 12;
  const cag = (((CA[1] * s.LA) >> 8) * s.lk) >> 12;
  const cab = (((CA[2] * s.LA) >> 8) * s.lk) >> 12;
  const cbr = (((CB[0] * s.LB) >> 8) * s.lk) >> 12;
  const cbg = (((CB[1] * s.LB) >> 8) * s.lk) >> 12;
  const cbb = (((CB[2] * s.LB) >> 8) * s.lk) >> 12;
  const fwA = (s.fwA * s.LA) >> 8;
  const fwB = (s.fwB * s.LB) >> 8;
  // the boxes the moons' shadows can fall in: where the line from the moon away from the star meets the globe
  const shBox = [];
  for (let i = 0; i < NM; i++) {
    for (let k = 0; k < 2; k++) {
      const v = k === 0 ? sA : sB;
      const mx = s.msx[i];
      const my = s.msy[i];
      const mz = s.msz[i];
      const b = (mx * v[0] + my * v[1] + mz * v[2]) >> 12; // along the star
      const mm = (mx * mx + my * my + mz * mz) >> 12;
      const c = mm - 4096;
      const disc = ((b * b) >> 12) - c;
      if (disc <= 0) continue;
      const q = b - isqrt(disc * 4096); // how far on from the moon, away from the star, its axis meets the globe
      if (q <= 0) continue;
      const hx = mx - ((q * v[0]) >> 12);
      const hy = my - ((q * v[1]) >> 12);
      const hz = mz - ((q * v[2]) >> 12);
      if (hz <= 0) continue; // on the far side
      const nd = (hx * v[0] + hy * v[1] + hz * v[2]) >> 12; // how square the star stands on that point
      const ndc = nd < 600 ? 600 : nd;
      const ext = s.mr[i] + Math.floor((s.mr[i] * 4096) / ndc) + 120; // Q12 of the radius
      const ep = (ext * rq) >> 12;
      const px = cx + ((hx * rq) >> 12);
      const py = cy - ((hy * rq) >> 12);
      shBox.push([i, k, (px - ep) >> 4, (px + ep) >> 4, (py - ep) >> 4, (py + ep) >> 4]);
    }
  }
  const nsb = shBox.length;
  // storms on the near side, with their boxes on screen
  const stv = [];
  for (let i = 0; i < NS; i++) {
    if (s.ssz[i] <= 0 || s.sv[i] === 0) continue;
    const px = cx + ((s.ssx[i] * rq) >> 12);
    const py = cy - ((s.ssy[i] * rq) >> 12);
    const ep = ((isqrt(s.srad[i] * 2) * rq) >> 12) + 16; // the radius in 16ths, plus one LED
    stv.push([i, (px - ep) >> 4, (px + ep) >> 4, (py - ep) >> 4, (py + ep) >> 4]);
  }
  const nst = stv.length;

  for (let y = 0; y < H; y++) {
    const ny = ((cy - (y * 16 + 8)) * invr) >> 16;
    const ny2 = ny * ny;
    const nearRow = ny < 4700 && ny > -4700;
    const rA = ny * sA[1];
    const rB = ny * sB[1];
    const rL = ny * ax1;
    for (let x = 0; x < W; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let lit = false;
      let disc = false;
      if (nearRow) {
        const nx = (((x * 16 + 8) - cx) * invr) >> 16;
        const d2 = nx * nx + ny2;
        if (d2 < 16777216) {
          disc = true;
          const nz = ZT[d2 >> 13];
          const mA = (rA + nx * sA[0] + nz * sA[2]) >> 12;
          const mB = (rB + nx * sB[0] + nz * sB[2]) >> 12;
          const jA = li(mA);
          const jB = li(mB);
          let iA = IL[jA];
          let iB = IL[jB];
          const hA = IL2[jA];
          const hB = IL2[jB];
          if (iA + iB + hA + hB > 0) {
            // the moons' shadows
            for (let j = 0; j < nsb; j++) {
              const e = shBox[j];
              if (x < e[2] || x > e[3] || y < e[4] || y > e[5]) continue;
              const i = e[0];
              if (e[1] === 0) {
                if (iA > 0) iA = (iA * moonShadow(s.msx[i], s.msy[i], s.msz[i], s.mr[i], sA, nx, ny, nz)) >> 8;
              } else if (iB > 0) iB = (iB * moonShadow(s.msx[i], s.msy[i], s.msz[i], s.mr[i], sB, nx, ny, nz)) >> 8;
            }
            // the cloud: bands by latitude, and the storms
            const sl = (rL + nx * ax0 + nz * ax2) >> 12;
            let bi = (sl + 4096) >> 5;
            bi = bi < 0 ? 0 : bi > 256 ? 256 : bi;
            let ar = s.BR[bi];
            let ag = s.BG[bi];
            let ab = s.BB[bi];
            for (let j = 0; j < nst; j++) {
              const e = stv[j];
              if (x < e[1] || x > e[2] || y < e[3] || y > e[4]) continue;
              const i = e[0];
              const ee = 16777216 - (nx * s.ssx[i] + ny * s.ssy[i] + nz * s.ssz[i]); // 1 - cos, Q24
              if (ee < s.srad[i]) {
                const v = (STP[ee <= 0 ? 0 : Math.floor((ee * 64) / s.srad[i])] * s.sv[i]) >> 8;
                if (v > 0) {
                  ar += ((255 - ar) * v) >> 8;
                  ag += ((252 - ag) * v) >> 8;
                  ab += ((246 - ab) * v) >> 8;
                } else {
                  ar += (ar * v) >> 8;
                  ag += (ag * v) >> 8;
                  ab += ((ab * v) * 5) >> 10;
                }
              }
            }
            const ld = LDV[nz >> 4];
            r = (((ar * (iA * car + iB * cbr)) >> 16) * ld) >> 8;
            g = (((ag * (iA * cag + iB * cbg)) >> 16) * ld) >> 8;
            b = (((ab * (iA * cab + iB * cbb)) >> 16) * ld) >> 8;
            // the haze, seen slant near the limb, lit by each star a little past its terminator
            const hz = HZI[nz >> 4];
            if (hz > 0) {
              const ga = (hA * fwA) >> 8;
              const gb = (hB * fwB) >> 8;
              r += (hz * (ga * car + gb * cbr)) >> 16;
              g += (hz * (ga * cag + gb * cbg)) >> 16;
              b += (hz * (ga * cab + gb * cbb)) >> 16;
            }
            lit = true;
          }
        } else if (d2 < 16777216 + (160 << 16)) {
          // the haze just past the limb, lit along the limb
          const hz = HZO[(d2 - 16777216) >> 16];
          if (hz > 0) {
            const mA = (rA + nx * sA[0]) >> 12;
            const mB = (rB + nx * sB[0]) >> 12;
            const ga = (IL2[li(mA)] * fwA) >> 8;
            const gb = (IL2[li(mB)] * fwB) >> 8;
            r = (hz * (ga * car + gb * cbr)) >> 16;
            g = (hz * (ga * cag + gb * cbg)) >> 16;
            b = (hz * (ga * cab + gb * cbb)) >> 16;
            lit = true;
          }
        }
      }
      // the stars, past the planet
      if (!disc) {
        for (let k = 0; k < 2; k++) {
          if (!s.sunOn[k]) continue;
          const dx = x * 16 + 8 - s.sunx[k];
          const dy = y * 16 + 8 - s.suny[k];
          if (dx < -256 || dx > 256 || dy < -256 || dy > 256) continue;
          const dd = (dx * dx + dy * dy) >> 6;
          if (dd >= 1024) continue;
          const gl = k === 0 ? (GLW[dd] * s.LA) >> 8 : (GLW[(dd * 41) >> 4 < 1024 ? (dd * 41) >> 4 : 1023] * s.LB) >> 8;
          if (k === 0) {
            r += (gl * 190) >> 8;
            g += (gl * 214) >> 8;
            b += (gl * 255) >> 8;
          } else {
            r += (gl * 255) >> 8;
            g += (gl * 150) >> 8;
            b += (gl * 60) >> 8;
          }
          lit = true;
        }
      }
      if (lit) display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }

  // the moons, the far one first
  const ord = s.msz[0] < s.msz[1] ? [0, 1] : [1, 0];
  for (let o = 0; o < NM; o++) {
    const i = ord[o];
    const q = s.mq[i];
    if (q < 8) continue;
    const front = s.msz[i] > 0;
    const inv = Math.floor((4096 * 65536) / q);
    const x0 = (s.mpx[i] - q) >> 4;
    const x1 = (s.mpx[i] + q) >> 4;
    const y0 = (s.mpy[i] - q) >> 4;
    const y1 = (s.mpy[i] + q) >> 4;
    for (let y = y0 < 0 ? 0 : y0; y <= (y1 > H - 1 ? H - 1 : y1); y++) {
      const oy = ((s.mpy[i] - (y * 16 + 8)) * inv) >> 16;
      for (let x = x0 < 0 ? 0 : x0; x <= (x1 > W - 1 ? W - 1 : x1); x++) {
        const ox = (((x * 16 + 8) - s.mpx[i]) * inv) >> 16;
        const e2 = ox * ox + oy * oy;
        if (e2 >= 16777216) continue;
        if (!front) {
          // behind the planet
          const gx = (((x * 16 + 8) - cx) * invr) >> 16;
          const gy = ((cy - (y * 16 + 8)) * invr) >> 16;
          if (gx * gx + gy * gy < 16777216) continue;
        }
        const oz = ZT[e2 >> 13];
        // the point on the moon, in the planet's frame
        const px = s.msx[i] + ((ox * s.mr[i]) >> 12);
        const py = s.msy[i] + ((oy * s.mr[i]) >> 12);
        const pz = s.msz[i] + ((oz * s.mr[i]) >> 12);
        let lA = (ox * sA[0] + oy * sA[1] + oz * sA[2]) >> 12;
        let lB = (ox * sB[0] + oy * sB[1] + oz * sB[2]) >> 12;
        lA = lA > 0 ? (lA * planetShadow(px, py, pz, sA)) >> 12 : 0;
        lB = lB > 0 ? (lB * planetShadow(px, py, pz, sB)) >> 12 : 0;
        // planetshine: the planet's day side lights the side of the moon that faces it
        const ps = -(ox * s.mdx[i] + oy * s.mdy[i] + oz * s.mdz[i]) >> 12;
        if (ps > 0) {
          lA += (ps * s.pshA[i]) >> 12;
          lB += (ps * s.pshB[i]) >> 12;
        }
        const r = (MCR[i] * (lA * car + lB * cbr)) >> 16;
        const g = (MCG[i] * (lA * cag + lB * cbg)) >> 16;
        const b = (MCB[i] * (lA * cab + lB * cbb)) >> 16;
        display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
      }
    }
  }
}
