// ===== Patternflow pattern =====
// Title:   Circumbinary
// Family:  twosun
// Idea:    A pale gas giant that circles a close pair of stars, a blue-white one and a smaller orange one, seen from a probe off its lit side: each star draws its own terminator, so between the two lines lies a band lit by one star alone, blue while the blue star leads and orange while the orange one does, the band narrows to nothing and opens again on the far side as the pair swing round each other, each of the two moons throws two shadows of the two colours onto the clouds and turns orange, black and blue as it passes through the planet's two shadows, and now and then the stars line up and one hides the other, so for a few seconds the whole planet goes blue or goes amber.
// Author:  patternflow-lab
// Date:    2026-12-11
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the circumbinary planet Kepler-16b, a cold giant that circles an orange and a red dwarf every 229 days while the pair eclipse each other every 41 (Doyle et al., 2011, from memory), and the coloured shadows a second lamp of another colour gives (Goethe's Farbenlehre, 1810); the planet, its two moons and the pair are invented: a blue-white star near 8500 K and an orange one near 4200 K that lands 0.6 of its light, orbits pressed into 50 seconds for the pair and 24 and 61 seconds for the moons; original, pattern round 416
// Round:   416
// ===============================
// @matrix 64x128
// @knobs Orbit=-1..1, Phase=0..4, Haze=-1..1, Storms=-1..1
//
// Knob 1: Orbit. How far out the planet circles the pair. At -1 it hugs the pair, the stars swing 25 degrees apart in its sky, the one-star band is a third of the lit face and each moon's two shadows sit far apart; at 0 they swing 15 degrees; at 1 it is far out, the stars almost touch, the band is a thread and the two shadows merge into one black spot.
// Knob 2: Phase. How far round from the stars the probe sits. At 0 it is 40 degrees off them and the globe is nearly full; at 2 it is 100 degrees round, the stars are overhead out of the picture and the lit cap and both terminators cross the upper globe; at 4 it is 160 degrees round, the globe is a thin double crescent, its haze rings the whole limb and the two stars hang in the sky above it.
// Knob 3: Haze. How thick the high haze is. At -1 the air is clear, both terminators are sharp and the limb is dark; at 0 a thin veil softens the lines; at 1 the haze carries each star's light far past its terminator, smears the bands, and lights the limb into a ring of both colours.
// Knob 4: Tilt. How far the probe sits out of the plane the stars and the moons move in. Near 0 it is in the plane, the two terminators nest like two crescents, and the moons run up and down a narrow ellipse through the globe; at either end it looks down from above that plane, the stars part sideways, the two terminators cross in an X with a blue wedge at one end and an orange one at the other, and the moons ride wide open ellipses.

const W = 64;
const H = 128;
const RQ = 448; // the globe's radius, 28 LEDs in 16ths
const INVR = 599186; // 4096 * 65536 / RQ: a 16th of an LED in Q12 of the radius, times 65536
const CX0 = 512; // where the globe sits at rest, in 16ths of an LED
const CY0 = 1312;
const F4 = 2195; // the probe's lens, 16ths of an LED per unit tangent: the globe is 11.5 degrees in radius, the probe 5 radii out
const DEG = 728; // 1/262144 of a turn per degree, nearly
const NS = 14; // storms on the clouds
const NM = 2; // moons
// the pair go round each other in 50 s, and the planet round the pair in 229 s. The planet's orbit is tipped
// against the pair's, so over its year the pair's orbit is seen from open (the stars circle each other) to edge on
// (they swing to and fro along a line and pass in front of each other)
const KB = 85899; // 2^32 / 50000 ms
const KY = 18755; // 2^32 / 229000 ms
const QA = 1229; // the share of the pair's separation the blue star swings, 0.3 (Q12)
const QB = 2867; // and the orange one, 0.7
const OBL = 18204; // the planet's axis, 25 degrees off its orbit
// how far the probe wanders from where the knobs put it
const CAM_A = 32; // phase, about 5.7 degrees either way (in 1/262144 of a turn, times 128)
const CAM_B = 46; // out of the plane, about 8
const CAM_R = 40; // roll, about 7
const CAM_X = 20; // across, about 1.2 LEDs either way (in 16ths)
const CAM_Y = 32; // up and down, 2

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

function hash(x, y, s) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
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

// the globe's height z (Q12) by radius squared (Q24 >> 13)
const ZT = new Int32Array(2048);
for (let i = 0; i < 2048; i++) ZT[i] = isqrt((2048 - i) * 8192 - 4096);

// a smooth step 0 to 256 over 0 to 256
const SMOOTH = new Int32Array(257);
for (let i = 0; i <= 256; i++) SMOOTH[i] = (i * i * (768 - 2 * i)) >> 16;

// the bands by the sine of latitude (index (s + 4096) >> 5): pale zones and buff belts, darker toward the poles, out
// of 256, as deep as Storms makes them
function buildBands(s, k4) {
  const amp = 2 + (((k4 + 4096) * 54) >> 13); // 2 at -1, 29 at the opening, 56 at 1
  for (let i = 0; i <= 256; i++) {
    const sl = i * 32 - 4096;
    const v = sinA(sl * 150 + 9000) + (sinA(sl * 410 + 40000) >> 2); // Q14, broad belts and narrow ones
    let a = 206 + ((v * amp) >> 15);
    const p = sl < 0 ? -sl : sl;
    if (p > 3300) a -= ((p - 3300) * 60) >> 10;
    const belt = v < 0 ? (-v * amp) >> 15 : 0;
    s.BR[i] = a;
    s.BG[i] = a - (belt >> 1) - 6;
    s.BB[i] = a - belt - 18;
  }
  s.bk = k4;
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
// counted on a grid of 64 by 64 over the hidden star: the orange star is 0.625 of the blue one across
const OVA = new Int32Array(65); // the blue star hidden by the orange one in front, out of 256
const OVB = new Int32Array(65); // the orange star hidden by the blue one in front
(function () {
  const ra = 64; // the blue star's radius in grid steps of the orange one's... both on one scale: ra 64, rb 40
  const rb = 40;
  for (let k = 0; k <= 64; k++) {
    const d = ((ra + rb) * k) >> 6;
    // the orange star (radius rb, centre at d) behind the blue one (radius ra, centre 0)
    let inB = 0;
    let hidB = 0;
    let inA = 0;
    let hidA = 0;
    for (let j = -64; j < 64; j++) {
      for (let i = -64; i < 64; i++) {
        const x = i * 2 + 1; // half steps, so the grid is symmetric
        const y = j * 2 + 1;
        const ia = x * x + y * y <= 4 * ra * ra; // inside the blue disc, centred at 0
        const xb = x - 2 * d;
        const ib = xb * xb + y * y <= 4 * rb * rb; // inside the orange disc, centred at d
        if (ib) {
          inB++;
          if (ia) hidB++;
        }
        if (ia) {
          inA++;
          if (ib) hidA++;
        }
      }
    }
    OVB[k] = Math.floor((hidB * 256) / inB);
    OVA[k] = Math.floor((hidA * 256) / inA);
  }
})();

// the moons: orbit radius and radius (Q12 of the planet's radius), the period in ms as 2^32 / period, and their colour
const MR = [7600, 10650];
const MRAD = [600, 860];
const MK = [181225, 70066]; // 23.7 s and 61.3 s
const MCR = [236, 160];
const MCG = [232, 142];
const MCB = [226, 122];

// state
let st = null;

function newState() {
  return {
    built: false,
    first: true,
    seed: 0,
    tms: 0,
    tr: 0,
    k1s: 0,
    k2s: 0,
    k3s: 0,
    k4s: 0,
    ep: 0,
    nextEp: 0,
    da: 0, db: 0, dr: 0, dcx: 0, dcy: 0,
    tda: 0, tdb: 0, tdr: 0, tdcx: 0, tdcy: 0,
    th0: 0,
    io0: 0,
    lam0: 0,
    mph: [0, 0],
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
    // and Storms
    bk: -99999,
    BR: new Int32Array(257),
    BG: new Int32Array(257),
    BB: new Int32Array(257),
    // the frame's geometry
    cx: CX0, cy: CY0,
    sA: [0, 0, 0], sB: [0, 0, 0], // the stars' directions in screen space, Q12 (x right, y up, z toward the probe)
    ax: [0, 0, 0], // the planet's axis in screen space
    LA: 256, LB: 256, // how much of each star is not hidden
    fwA: 0, fwB: 0, // how strongly the haze throws each star's light forward toward the probe
    msx: [0, 0], msy: [0, 0], msz: [0, 0], // the moons in screen space, Q12 of the planet's radius
    mq: [0, 0], // their screen radius, 16ths of an LED
    mdx: [0, 0], mdy: [0, 0], mdz: [0, 0], pshA: [0, 0], pshB: [0, 0],
    mpx: [0, 0], mpy: [0, 0], // their screen centre, 16ths of an LED
    ssx: new Int32Array(NS), ssy: new Int32Array(NS), ssz: new Int32Array(NS), sv: new Int32Array(NS),
    sunx: [0, 0], suny: [0, 0], sunOn: [false, false], sunBack: 0,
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
  const r = 60 + (h2 & 63); // 0.06 to 0.12 rad
  s.srad[i] = r * r * 8; // (1 - cos r) in Q24 is r^2 / 2, r in 1/1024 rad
  s.samp[i] = (h2 >>> 8) % 5 === 0 ? -80 : 110 + ((h2 >>> 12) & 63);
  s.slife[i] = 40000 + ((h2 >>> 14) % 70000);
  s.sage[i] = born ? 0 : (h2 >>> 3) % s.slife[i];
}

function buildHaze(s, k3) {
  // the twilight's half width in the sun's cosine: clear 0.03, the opening 0.09, thick 0.24
  const w = 60 + (((k3 + 4096) * 300) >> 12) + (k3 > 0 ? (k3 * 700) >> 12 : 0); // 0.015, 0.09, 0.32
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
  const amt = 20 + (((k3 + 4096) * 230) >> 12); // 20 clear, 135 at the opening, 250 thick
  const dep = 8 + (((k3 + 4096) * 44) >> 12); // how far in from the limb it shows, in z/16
  for (let i = 0; i <= 256; i++) s.HZI[i] = i >= dep * 4 ? 0 : Math.floor(((dep * 4 - i) * (dep * 4 - i) * amt) / (dep * dep * 16));
  const out = 16 + (((k3 + 4096) * 56) >> 12); // how far out, in (r^2 - 1) Q24 >> 16
  for (let i = 0; i < 160; i++) s.HZO[i] = i >= out ? 0 : Math.floor(((out - i) * (out - i) * amt) / (out * out));
  s.hz = k3;
}

export function setup(params) {
  st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.seed = rnd() & 0xffff;
  st.tms = 40000 + (rnd() & 8191);
  st.th0 = rnd() & 262143;
  st.io0 = 49152 + (rnd() & 32767) + ((rnd() & 1) << 17); // the year starts where the pair's orbit looks open
  st.lam0 = rnd() & 262143;
  st.mph[0] = rnd() & 262143;
  st.mph[1] = rnd() & 262143;
  for (let i = 0; i < NS; i++) spawnStorm(st, i, false);
  st.built = true;
}

function pickEpoch(s) {
  const h = hash(s.ep, 77, s.seed);
  s.tda = ((h & 255) - 128) * CAM_A;
  s.tdb = (((h >>> 8) & 255) - 128) * CAM_B;
  s.tdr = (((h >>> 16) & 255) - 128) * CAM_R;
  const h2 = hash(s.ep, 78, s.seed);
  s.tdcx = (((h2 & 255) - 128) * CAM_X) >> 7;
  s.tdcy = ((((h2 >>> 8) & 255) - 128) * CAM_Y) >> 7;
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
    s.nextEp = (t + 5000) >>> 0;
    pickEpoch(s);
    s.da = s.tda;
    s.db = s.tdb;
    s.dr = s.tdr;
    s.dcx = s.tdcx;
    s.dcy = s.tdcy;
  } else {
    s.k1s += (((t1 - s.k1s) * ms) / 300) | 0;
    s.k2s += (((t2 - s.k2s) * ms) / 300) | 0;
    s.k3s += (((t3 - s.k3s) * ms) / 300) | 0;
    s.k4s += (((t4 - s.k4s) * ms) / 300) | 0;
    s.da += (((s.tda - s.da) * ms) / 4000) | 0;
    s.db += (((s.tdb - s.db) * ms) / 4000) | 0;
    s.dr += (((s.tdr - s.dr) * ms) / 4000) | 0;
    s.dcx += (((s.tdcx - s.dcx) * ms) / 4000) | 0;
    s.dcy += (((s.tdcy - s.dcy) * ms) / 4000) | 0;
  }
  if (((t - s.nextEp) | 0) >= 0) {
    s.ep++;
    pickEpoch(s);
    s.nextEp = (t + 7000 + (hash(s.ep, 79, s.seed) % 8000)) >>> 0;
  }
  if (s.hz !== s.k3s) buildHaze(s, s.k3s);
  if (s.bk !== s.k4s) buildBands(s, s.k4s);

  // the storms drift with their bands, swell, fade and are born again somewhere else
  for (let i = 0; i < NS; i++) {
    s.slon[i] = (s.slon[i] + ((s.sw[i] * ms) / 1000 | 0)) & 262143;
    s.sage[i] += ms;
    if (s.sage[i] >= s.slife[i]) spawnStorm(s, i, true);
  }

  // the pair: the separation in the planet's sky, along the planet's orbit (x) and across it (y), in 1/262144 of a turn
  // Orbit: 16 degrees at the opening, 40 at -1, 3 at 1
  const sep = s.k1s < 0 ? 11651 - ((s.k1s * 17476) >> 12) : 11651 - ((s.k1s * 9467) >> 12);
  const th = (Math.imul(t, KB) >>> 14) + s.th0;
  const yr = (Math.imul(t, KY) >>> 14) + s.io0;
  // the planet's orbit is tipped 62 degrees against the pair's
  const inc = 45147;
  // how open the pair's orbit looks from the planet: the cosine of its inclination to the line of sight (Q14)
  const kap = (sinA(inc) * sinA(yr)) >> 14;
  // and which way its long axis lies across the planet's sky: along the planet's orbit when the two orbits share a
  // plane, across it when the planet passes over the pair's poles, rocking a little over the year
  const zeta = inc + (((inc >> 2) * cosA(yr)) >> 14);
  const u0 = (sep * cosA(th)) >> 14;
  const v0 = (((sep * sinA(th)) >> 14) * kap) >> 14;
  const cz = cosA(zeta);
  const sz = sinA(zeta);
  const sx = (u0 * cz - v0 * sz) >> 14;
  const sy = (u0 * sz + v0 * cz) >> 14;
  const behind = sinA(th) > 0; // the orange star is the far one
  // eclipses: how far apart the two discs are over the sum of their radii (the blue star 0.16 of the separation, the orange 0.1)
  const d = isqrt(sx * sx + sy * sy);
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
  // Phase: 20 degrees at 0, 62 at the opening, 158 at 4 (20 + 7.5 k + 6.75 k^2)
  const phi = 14564 + ((s.k2s * 5461) >> 10) + ((((s.k2s * s.k2s) >> 10) * 4915) >> 10) + s.da;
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
    s.fwA = 40 + ((((qa * qa) >> 12) * 300) >> 12);
    s.fwB = 40 + ((((qb * qb) >> 12) * 300) >> 12);
  }
  // the stars in the picture, when the probe looks toward them past the planet
  for (let k = 0; k < 2; k++) {
    const v = k === 0 ? s.sA : s.sB;
    s.sunOn[k] = false;
    if (v[2] < -1400) {
      const nz = -v[2];
      s.sunx[k] = s.cx + Math.floor((F4 * v[0]) / nz);
      s.suny[k] = s.cy - Math.floor((F4 * v[1]) / nz);
      if (s.sunx[k] > -256 && s.sunx[k] < 64 * 16 + 256 && s.suny[k] > -256 && s.suny[k] < 128 * 16 + 256) s.sunOn[k] = true;
    }
  }
  s.sunBack = behind ? 1 : 0;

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

  // the moons, in the equator
  for (let i = 0; i < NM; i++) {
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
    s.mpx[i] = s.cx + ((((s.msx[i] * RQ) >> 12) * pz) >> 12);
    s.mpy[i] = s.cy - ((((s.msy[i] * RQ) >> 12) * pz) >> 12);
    s.mq[i] = (((MRAD[i] * RQ) >> 12) * pz) >> 12;
    // the way from the planet to the moon, and how much of each star's day side the moon sees, for the planetshine
    s.mdx[i] = Math.floor((s.msx[i] * 4096) / MR[i]);
    s.mdy[i] = Math.floor((s.msy[i] * 4096) / MR[i]);
    s.mdz[i] = Math.floor((s.msz[i] * 4096) / MR[i]);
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
    // Storms: the more of them stand, the stronger they are (a storm's place in the list is where it switches on)
    const g = s.k4s + 4096 - Math.floor((i * 8192) / NS);
    const vis = g <= 0 ? 0 : g >= 1024 ? 256 : g >> 2;
    const gain = 160 + ((s.k4s + 4096) >> 5); // 160 at -1, 288 at 1
    s.sv[i] = (((s.samp[i] * f) >> 8) * ((vis * gain) >> 8)) >> 8;
  }
}

// the stars' light on the clouds: the blue star and the orange one (the orange one lands 0.6 of the blue one's light)
const CA = [94, 176, 310];
const CB = [248, 158, 40];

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
  const car = (CA[0] * s.LA) >> 8;
  const cag = (CA[1] * s.LA) >> 8;
  const cab = (CA[2] * s.LA) >> 8;
  const cbr = (CB[0] * s.LB) >> 8;
  const cbg = (CB[1] * s.LB) >> 8;
  const cbb = (CB[2] * s.LB) >> 8;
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
      const q = b + isqrt(disc * 4096); // the distance back from the moon to where its axis meets the near side
      if (q <= 0) continue;
      const hx = mx - ((q * v[0]) >> 12);
      const hy = my - ((q * v[1]) >> 12);
      const hz = mz - ((q * v[2]) >> 12);
      if (hz <= 0) continue; // on the far side
      const nd = (hx * v[0] + hy * v[1] + hz * v[2]) >> 12; // how square the star stands on that point
      const ndc = nd < 600 ? 600 : nd;
      const ext = MRAD[i] + Math.floor((MRAD[i] * 4096) / ndc) + 120; // Q12 of the radius
      const ep = (ext * RQ) >> 12;
      const px = cx + ((hx * RQ) >> 12);
      const py = cy - ((hy * RQ) >> 12);
      shBox.push([i, k, (px - ep) >> 4, (px + ep) >> 4, (py - ep) >> 4, (py + ep) >> 4]);
    }
  }
  const nsb = shBox.length;
  // storms on the near side, with their boxes on screen
  const stv = [];
  for (let i = 0; i < NS; i++) {
    if (s.ssz[i] <= 0 || s.sv[i] === 0) continue;
    const px = cx + ((s.ssx[i] * RQ) >> 12);
    const py = cy - ((s.ssy[i] * RQ) >> 12);
    const ep = ((isqrt(s.srad[i] * 2) * RQ) >> 12) + 16; // the radius in 16ths, plus one LED
    stv.push([i, (px - ep) >> 4, (px + ep) >> 4, (py - ep) >> 4, (py + ep) >> 4]);
  }
  const nst = stv.length;

  for (let y = 0; y < H; y++) {
    const ny = ((cy - (y * 16 + 8)) * INVR) >> 16;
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
        const nx = (((x * 16 + 8) - cx) * INVR) >> 16;
        const d2 = nx * nx + ny2;
        if (d2 < 16777216) {
          disc = true;
          const nz = ZT[d2 >> 13];
          const mA = (rA + nx * sA[0] + nz * sA[2]) >> 12;
          const mB = (rB + nx * sB[0] + nz * sB[2]) >> 12;
          let iA = IL[(mA + 4096) >> 4];
          let iB = IL[(mB + 4096) >> 4];
          const hA = IL2[(mA + 4096) >> 4];
          const hB = IL2[(mB + 4096) >> 4];
          if (iA + iB + hA + hB > 0) {
            // the moons' shadows
            for (let j = 0; j < nsb; j++) {
              const e = shBox[j];
              if (x < e[2] || x > e[3] || y < e[4] || y > e[5]) continue;
              const i = e[0];
              if (e[1] === 0) {
                if (iA > 0) iA = (iA * moonShadow(s.msx[i], s.msy[i], s.msz[i], MRAD[i], sA, nx, ny, nz)) >> 8;
              } else if (iB > 0) iB = (iB * moonShadow(s.msx[i], s.msy[i], s.msz[i], MRAD[i], sB, nx, ny, nz)) >> 8;
            }
            // the cloud: bands by latitude, and the storms
            const sl = (rL + nx * ax0 + nz * ax2) >> 12;
            const bi = (sl + 4096) >> 5;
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
            const ga = (IL2[(mA + 4096) >> 4] * fwA) >> 8;
            const gb = (IL2[(mB + 4096) >> 4] * fwB) >> 8;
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
        // a soft edge a quarter of an LED wide
        if (e2 >= 16777216) continue;
        if (!front) {
          const px = (((x * 16 + 8) - cx) * INVR) >> 16;
          const py = ((cy - (y * 16 + 8)) * INVR) >> 16;
          if (px * px + py * py < 16777216) continue;
        }
        const oz = ZT[e2 >> 13];
        // the point on the moon, in the planet's frame
        const px = s.msx[i] + ((ox * MRAD[i]) >> 12);
        const py = s.msy[i] + ((oy * MRAD[i]) >> 12);
        const pz = s.msz[i] + ((oz * MRAD[i]) >> 12);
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
