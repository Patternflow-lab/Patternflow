// ===== Patternflow pattern =====
// Title:   Methane Cirrus
// Family:  cloudshadow
// Idea:    Neptune seen close as a crescent: white streaks of methane-ice cirrus ride high over the blue cloud deck and drop their shadows on it, the shadows drawing away from the clouds toward the terminator, and past the terminator the streaks go on alone over the black globe, lit red by a Sun the deck below has already lost.
// Author:  patternflow-lab
// Date:    2026-12-11
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the narrow-angle frames Voyager 2 took of Neptune on 25 August 1989, two hours before its closest approach, in which bright cloud streaks near 27 degrees north cast shadows on the blue deck below them and so gave their height, about 50 km (from memory, not checked); the streaks here are about seven times that high so the shadows clear them on a globe 168 LEDs across, and the rotation is one turn in 311 seconds at the equator and 160 near the pole; the shadow is the Sun's ray through each point of a streak followed down to the deck, and a streak stays lit until the Sun's ray to it grazes the globe, a distance past the terminator that grows as the square root of its height; the red of the last light is this pattern's guess from Rayleigh scattering along a grazing path; original, pattern round 411
// Round:   411
// ===============================
// @matrix 64x128
// @knobs Sun=-1..1, Loft=0..4, Cirrus=-1..1, Pole=0..1
//
// Knob 1: Sun. How far round behind the planet the Sun stands. At -1 it is 155 degrees round: the crescent is a lit limb 8 LEDs wide and nearly every streak hangs red over the dark. At 0 it is 127 degrees and the crescent is 33 LEDs wide. At 1 it is 110 degrees: the terminator has gone to the panel's right edge, the deck is lit across the frame and the shadows lie close under their clouds.
// Knob 2: Loft. How high the cirrus rides over the deck. At 0 it lies on the deck, with no shadow to be seen and nothing lit past the terminator. At 2 a streak is one or two LEDs up and its shadow stands clear of it. At 4 it is twice as high: the shadows fall far from their clouds, the streaks carry the light half as far again into the night and stand off the limb.
// Knob 3: Cirrus. How much cirrus there is. At -1 one streak in ten is left over a bare deck. At 0 three in four are there, in twos and threes with bare deck between. At 1 all of them are and each has a row more, so the streaks thicken into bands.
// Knob 4: Pole. Where the planet's pole lies. At 0 it is at the upper limb and the streaks cross the crescent as long shallow arcs. At 1 it has come round into the middle of the crescent and the streaks close into rings about it.

const W = 64;
const H = 128;
const NPX = W * H;
const ONE = 16777216; // 1 in Q24
const HALO = 655360; // how far past the limb the haze is drawn, in Q24 of radius squared
const REACH = 2097152; // and how far past it cirrus can be seen: five LEDs
const NSLOT = 18; // latitudes that carry cirrus
const PER = 3; // streaks a latitude
const NST = NSLOT * PER;
const NSP = 2; // dark spots
// each spot: latitude (1/65536 turn), turn rate (1/16777216 turn a ms), half length and half height (Q12 of the radius), depth
const GLAT = [4370, 9280];
const GRATE = [45, 70];
const GA = [820, 430];
const GB = [420, 270];
const GDEP = [176, 150];
// the latitudes that carry cirrus (1/65536 turn), in twos and threes with bare deck between: from 24 degrees south to 78 north
const BLAT = [-4369, -3823, -2185, -728, 546, 2002, 2549, 4005, 4733, 5279, 6736, 7282, 8738, 9830, 10376, 11651, 12743, 14199];

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// the sine of an angle in 1/65536 of a turn, interpolated
function sinQ(a) {
  const i = (a >> 6) & 1023;
  const f = a & 63;
  const s0 = SIN[i];
  return s0 + (((SIN[(i + 1) & 1023] - s0) * f) >> 6);
}
function cosQ(a) {
  return sinQ(a + 16384);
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

// the whole part of a square root, a bit at a time
function isqrt(n) {
  if (n <= 0) return 0;
  let r = 0;
  let b = 1 << 30;
  while (b > n) b >>= 2;
  while (b !== 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// the globe: its height z (Q12) over the picture plane by radius squared
const ZT = new Int32Array(2048);
for (let i = 0; i < 2048; i++) ZT[i] = isqrt((2048 - i) * 8192 - 4096);

// the deck by the cosine of the Sun's zenith angle (Q8, index + 256): its brightness, and the haze the Sun still reaches
const SUNF = new Int32Array(520);
const SUNH = new Int32Array(520);
(function () {
  for (let i = 0; i < 520; i++) {
    const m = (i > 512 ? 512 : i) - 256;
    // a deep atmosphere scatters a little light past the line, so the cosine is lifted by 0.05
    let u = Math.floor(((m + 13) * 4096) / 269);
    u = u < 0 ? 0 : u > 4096 ? 4096 : u;
    const r1 = isqrt(u * 4096); // the square root of u, Q12
    const r2 = isqrt(u * r1); // u to the three quarters, Q12
    const f = (r2 * 235) >> 12;
    SUNF[i] = f > 255 ? 255 : f;
    let h = Math.floor(((m + 64) * 256) / 140);
    h = h < 0 ? 0 : h > 256 ? 256 : h;
    SUNH[i] = (((h * h) >> 8) * (768 - 2 * h)) >> 10;
  }
})();
// by the globe's height z / 16: how the deck dims toward the limb, and the lit haze that stands on the limb
const LDK = new Int32Array(257);
const RIM = new Int32Array(257);
for (let i = 0; i <= 256; i++) {
  LDK[i] = 150 + ((isqrt(i * 256) * 106) >> 8);
  const d = i < 60 ? 60 - i : 0;
  RIM[i] = Math.floor((d * d * 215) / 3600);
}
// haze past the limb by how far radius squared is past one (Q24 / 8192)
const HZ = new Int32Array(81);
for (let i = 0; i <= 80; i++) HZ[i] = Math.floor(((80 - i) * (80 - i) * 215) / 6400);
// the deck's bands by the sine of the latitude (Q12 + 4160, / 32): two spare steps at either end
const BAND = new Int32Array(261);
for (let j = 0; j < 261; j++) {
  const i = j < 2 ? 0 : j > 258 ? 256 : j - 2;
  let b = 250 + ((40 * SIN[(i * 9 + 140) & 1023]) >> 14) + ((22 * SIN[(i * 23 + 600) & 1023]) >> 14);
  if (i > 236) b -= (i - 236) * 3; // the dark collar round the pole
  BAND[j] = b;
}
// how bright a streak is by how far the Sun's ray to it clears the globe (the cosine at the streak plus the dip of its horizon, Q10)
const GRZ = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  const v = i < 110 ? Math.floor((i * 200) / 110) : 200 + Math.floor(((i - 110) * 55) / 300);
  GRZ[i] = v > 255 ? 255 : v;
}
// what a shadow leaves of the deck's light, and how much of the deck a streak hides, by the strength the streak has there
const SHD = new Int32Array(256);
const COV = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  const d = (i * 172) >> 8; // cirrus is thin: its shadow takes two thirds of the light at the most, and less toward its edge
  SHD[i] = 256 - d;
  const c = (i * 3) >> 1;
  COV[i] = c > 250 ? 250 : c;
}
// how far past a streak its shadow lands, as a share of the dip of the streak's horizon (Q14), by that dip over the cosine of the Sun's zenith angle there (Q8)
const GT = new Int32Array(258);
for (let i = 1; i <= 256; i++) GT[i] = Math.floor(((16384 - isqrt((65536 - i * i) << 12)) << 8) / i);
GT[257] = GT[256];
// a dark spot by where a LED lies in its ellipse (0 at the centre, 256 at the rim): level, then a soft edge
const SPT = new Int32Array(257);
for (let i = 0; i <= 256; i++) {
  let u = (256 - i) * 3;
  u = u > 256 ? 256 : u;
  SPT[i] = (((u * u) >> 8) * (768 - 2 * u)) >> 8;
}
const GIA = [Math.floor(268435456 / (GA[0] * GA[0])), Math.floor(268435456 / (GA[1] * GA[1]))];
const GIB = [Math.floor(268435456 / (GB[0] * GB[0])), Math.floor(268435456 / (GB[1] * GB[1]))];
// along a streak, head to tail: it comes up fast and trails off
const PROF = new Int32Array(65);
for (let i = 0; i <= 64; i++) {
  const up = i < 10 ? i * 26 : 256;
  const dn = i > 16 ? 256 - Math.floor(((i - 16) * (i - 16) * 256) / 2304) : 256;
  PROF[i] = (up > 256 ? 256 : up) * (dn < 0 ? 0 : dn) >> 8;
}
// a soft dot three LEDs across, for each quarter-LED place its centre can have
const KER = new Int32Array(16 * 9);
(function () {
  for (let sy = 0; sy < 4; sy++)
    for (let sx = 0; sx < 4; sx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const ex = dx * 8 - (sx * 2 + 1 - 4);
          const ey = dy * 8 - (sy * 2 + 1 - 4);
          const d2 = ex * ex + ey * ey;
          const w = d2 < 164 ? Math.floor(((164 - d2) * (164 - d2) * 256) / 26896) : 0;
          KER[(sy * 4 + sx) * 9 + (dy + 1) * 3 + dx + 1] = w;
        }
})();

// the colour ramps: the deck, and the cirrus by its light
const DR = new Int32Array(384); // the deck's level can pass 255 before it is drawn, and the ramp holds its last colour there
const DG = new Int32Array(384);
const DB = new Int32Array(384);
const CR = new Int32Array(256);
const CG = new Int32Array(256);
const CB = new Int32Array(256);
function ramp(or, og, ob, st, cr, cg, cb) {
  const n = st.length;
  for (let s = 0; s + 1 < n; s++) {
    const w = st[s + 1] - st[s];
    for (let i = 0; i < w; i++) {
      or[st[s] + i] = cr[s] + ((((cr[s + 1] - cr[s]) * i) / w) | 0);
      og[st[s] + i] = cg[s] + ((((cg[s + 1] - cg[s]) * i) / w) | 0);
      ob[st[s] + i] = cb[s] + ((((cb[s + 1] - cb[s]) * i) / w) | 0);
    }
  }
  or[255] = cr[n - 1];
  og[255] = cg[n - 1];
  ob[255] = cb[n - 1];
}
ramp(DR, DG, DB, [0, 24, 70, 130, 190, 255], [0, 0, 3, 12, 34, 120], [0, 5, 28, 72, 132, 196], [0, 36, 112, 190, 236, 255]);
for (let i = 256; i < 384; i++) {
  DR[i] = DR[255];
  DG[i] = DG[255];
  DB[i] = DB[255];
}
ramp(CR, CG, CB, [0, 30, 80, 140, 200, 255], [0, 44, 156, 236, 250, 236], [0, 6, 50, 142, 230, 244], [0, 20, 60, 118, 220, 255]);

function newState() {
  return {
    built: false,
    first: true,
    tr: 0,
    tms: 0,
    seed: 0,
    k1s: 0, k2s: 0, k3s: 0, k4s: 0,
    // the streaks
    slat: new Int32Array(NST), // latitude, 1/65536 turn
    slon: new Int32Array(NST), // longitude, 1/16777216 turn
    srate: new Int32Array(NST), // of that a millisecond
    stilt: new Int32Array(NST), // how far it leans off its latitude from end to end, Q14 radians
    smea: new Int32Array(NST), // how far it wanders, Q14 radians
    smk: new Int32Array(NST), // and how many times along its length
    slen: new Int32Array(NST), // half length in longitude
    shgt: new Int32Array(NST), // height as a share of Loft, Q8
    swid: new Int32Array(NST), // rows
    samp: new Int32Array(NST),
    srank: new Int32Array(NST), // 0..255: how much cirrus there must be for this one to show
    st0: new Int32Array(NST),
    slife: new Int32Array(NST),
    sph: new Int32Array(NST),
    // the camera's wander
    nextEp: 0, ep: 0,
    dal: 0, dps: 0, dcx: 0, dcy: 0,
    tdal: 0, tdps: 0, tdcx: 0, tdcy: 0,
    // per frame, from update
    sx: 0, sy: 0, sz: 0, px: 0, py: 0, pz: 0,
    e1x: 0, e1y: 0, e1z: 0, e2x: 0, e2y: 0, e2z: 0,
    r8: 672, ir: 1560, cx8: 704, cy8: 784,
    loft: 0, dens: 0,
    // the dark spots: longitude, and per frame their place in the camera's frame
    glon: new Int32Array(NSP),
    gon: new Int32Array(NSP),
    gcx: new Int32Array(NSP), gcy: new Int32Array(NSP), gcz: new Int32Array(NSP),
    gex: new Int32Array(NSP), gey: new Int32Array(NSP), gez: new Int32Array(NSP),
    gnx: new Int32Array(NSP), gny: new Int32Array(NSP), gnz: new Int32Array(NSP),
    gx0: new Int32Array(NSP), gx1: new Int32Array(NSP), gy0: new Int32Array(NSP), gy1: new Int32Array(NSP),
    // what the streaks leave on the panel: cover, light and shadow
    cv: new Uint8Array(NPX),
    li: new Uint8Array(NPX),
    sh: new Uint8Array(NPX),
    cmx: new Uint8Array(H), // by row, two more than the last LED with cover on it
    // the sheets being drawn: a third of the streaks a frame, cover for three frames and then shadows for three, each sheet changing places with the one on show when it is whole
    cvB: new Uint8Array(NPX),
    liB: new Uint8Array(NPX),
    shB: new Uint8Array(NPX),
    cmxB: new Uint8Array(H),
    drawn: false, job: 0, tdraw: 0,
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.seed = rnd() & 0xffff;
  st.tms = 30000 + (rnd() & 8191);
  st.built = true;
}

// a new streak on its latitude
function respawn(st, i, t) {
  const k = Math.floor(i / PER);
  const h = rnd();
  const h2 = rnd();
  // each streak a little off its latitude's line
  st.slat[i] = BLAT[k] + ((h & 255) - 128);
  st.slon[i] = (h >>> 8) & 0xffffff;
  // high latitudes go round faster than the equator
  const sl = sinQ(st.slat[i]);
  st.srate[i] = 54 + ((((sl * sl) >> 14) * 45) >> 14) + ((h >>> 24) & 7);
  st.slen[i] = 5000 + (h2 % 9000);
  st.shgt[i] = 170 + ((h2 >>> 13) & 127) + ((h2 >>> 20) & 63);
  st.swid[i] = ((h2 >>> 26) & 7) < 5 ? 1 : 2;
  st.samp[i] = 200 + ((h2 >>> 29) & 7) * 8;
  const h3 = rnd();
  st.srank[i] = h3 & 255;
  st.slife[i] = 60000 + (h3 >>> 8) % 80000;
  st.sph[i] = (h3 >>> 4) & 1023;
  const h4 = rnd();
  st.stilt[i] = (h4 & 511) - 256;
  st.smea[i] = 50 + ((h4 >>> 9) & 127);
  st.smk[i] = 1 + ((h4 >>> 16) & 1) + ((h4 >>> 17) & 1);
  st.st0[i] = t;
}

function pickEpoch(st) {
  const h = hash(st.ep, 77, st.seed);
  st.tdal = ((h & 255) - 128) * 4; // the Sun's phase, about +-3 degrees
  st.tdps = (((h >>> 8) & 255) - 128) * 3; // its bearing, about +-2
  st.tdcx = (((h >>> 16) & 255) - 128) >> 3; // the frame, +-2 LEDs
  st.tdcy = (((h >>> 24) & 255) - 128) >> 3;
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  st.tms = (st.tms + ms) >>> 0;
  const t = st.tms;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 1024);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  if (st.first) {
    st.first = false;
    st.k1s = t1;
    st.k2s = t2;
    st.k3s = t3;
    st.k4s = t4;
    for (let i = 0; i < NST; i++) {
      respawn(st, i, t);
      // each is somewhere along its life already
      st.st0[i] = (t - (rnd() % st.slife[i])) | 0;
    }
    for (let k = 0; k < NSP; k++) st.glon[k] = rnd() & 0xffffff;
    st.nextEp = (t + 5000) >>> 0;
    pickEpoch(st);
    st.dal = st.tdal * 16;
    st.dps = st.tdps * 16;
    st.dcx = st.tdcx * 16;
    st.dcy = st.tdcy * 16;
  } else {
    st.k1s += (((t1 - st.k1s) * ms) / 300) | 0;
    st.k2s += (((t2 - st.k2s) * ms) / 300) | 0;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
    st.dal += (((st.tdal * 16 - st.dal) * ms) / 5000) | 0;
    st.dps += (((st.tdps * 16 - st.dps) * ms) / 5000) | 0;
    st.dcx += (((st.tdcx * 16 - st.dcx) * ms) / 5000) | 0;
    st.dcy += (((st.tdcy * 16 - st.dcy) * ms) / 5000) | 0;
  }
  if (((t - st.nextEp) | 0) >= 0) {
    st.ep++;
    pickEpoch(st);
    st.nextEp = (t + 6000 + (hash(st.ep, 79, st.seed) % 6000)) >>> 0;
  }
  for (let i = 0; i < NST; i++) {
    st.slon[i] = (st.slon[i] + st.srate[i] * ms) & 0xffffff;
    if (((t - st.st0[i]) | 0) >= st.slife[i]) respawn(st, i, t);
  }
  for (let k = 0; k < NSP; k++) st.glon[k] = (st.glon[k] + GRATE[k] * ms) & 0xffffff;

  // the Sun: its phase angle from the line of sight, and its bearing on the panel
  const k1q = st.k1s;
  const al = 23120 - (k1q < 0 ? (k1q * 5100) >> 12 : (k1q * 3100) >> 12) + (st.dal >> 4);
  const ps = 25120 + (st.dps >> 4);
  const sa = sinQ(al);
  st.sx = (sa * cosQ(ps)) >> 14;
  st.sy = (sa * sinQ(ps)) >> 14;
  st.sz = cosQ(al);
  // the pole comes from the upper limb round into the crescent
  const k4q = st.k4s;
  const ppx = -6240 + ((k4q * -3900) >> 12);
  const ppy = 14900 + ((k4q * -7870) >> 12);
  st.px = ppx;
  st.py = ppy;
  st.pz = isqrt(268435456 - ppx * ppx - ppy * ppy);
  const pl = isqrt(ppx * ppx + ppy * ppy);
  st.e1x = Math.floor((ppy * 16384) / pl);
  st.e1y = -Math.floor((ppx * 16384) / pl);
  st.e1z = 0;
  st.e2x = (-st.pz * st.e1y) >> 14;
  st.e2y = (st.pz * st.e1x) >> 14;
  st.e2z = (ppx * st.e1y - ppy * st.e1x) >> 14;
  st.cx8 = 704 + (st.dcx >> 4);
  st.cy8 = 784 + (st.dcy >> 4);
  st.r8 = 672;
  st.ir = Math.floor(1048576 / st.r8);
  // where the spots are: the centre, and the east and the poleward directions there
  for (let k = 0; k < NSP; k++) {
    const sl = sinQ(GLAT[k]);
    const cl = cosQ(GLAT[k]);
    const lam = st.glon[k] >> 8;
    const c = cosQ(lam);
    const s = sinQ(lam);
    const hx = (c * st.e1x + s * st.e2x) >> 14;
    const hy = (c * st.e1y + s * st.e2y) >> 14;
    const hz = (s * st.e2z) >> 14;
    st.gcx[k] = (cl * hx + sl * st.px) >> 14;
    st.gcy[k] = (cl * hy + sl * st.py) >> 14;
    st.gcz[k] = (cl * hz + sl * st.pz) >> 14;
    st.gex[k] = (c * st.e2x - s * st.e1x) >> 14;
    st.gey[k] = (c * st.e2y - s * st.e1y) >> 14;
    st.gez[k] = (c * st.e2z) >> 14;
    st.gnx[k] = (cl * st.px - sl * hx) >> 14;
    st.gny[k] = (cl * st.py - sl * hy) >> 14;
    st.gnz[k] = (cl * st.pz - sl * hz) >> 14;
    st.gon[k] = st.gcz[k] > 1200 ? 1 : 0;
    const ext = ((GA[k] * st.r8) >> 15) + 3; // LEDs
    const gx = (st.cx8 + ((st.gcx[k] * st.r8) >> 14)) >> 3;
    const gy = (st.cy8 - ((st.gcy[k] * st.r8) >> 14)) >> 3;
    st.gx0[k] = gx - ext;
    st.gx1[k] = gx + ext;
    st.gy0[k] = gy - ext;
    st.gy1[k] = gy + ext;
    if (st.gx1[k] < 0 || st.gx0[k] >= W || st.gy1[k] < 0 || st.gy0[k] >= H) st.gon[k] = 0;
  }
  // Loft 1 is 0.0075 of the radius, Q16
  st.loft = (st.k2s * 490) >> 10;
  // how much cirrus: a tenth of the streaks at the least, three quarters at the opening, all of them at the most
  const k3q = st.k3s;
  st.dens = 200 + (k3q < 0 ? (k3q * 172) >> 12 : (k3q * 98) >> 12);
}

// a soft dot of cover (with its light) or of shadow, the larger value winning
function dot(buf, lbuf, cmx, X8, Y8, a, l) {
  const ix = X8 >> 3;
  const iy = Y8 >> 3;
  if (ix < -1 || ix > W || iy < -1 || iy > H) return;
  const kb = ((((Y8 & 7) >> 1) << 2) + ((X8 & 7) >> 1)) * 9;
  let k = 0;
  for (let dy = -1; dy <= 1; dy++) {
    const y = iy + dy;
    if (y < 0 || y >= H) {
      k += 3;
      continue;
    }
    for (let dx = -1; dx <= 1; dx++, k++) {
      const x = ix + dx;
      if (x < 0 || x >= W) continue;
      const v = (a * KER[kb + k]) >> 8;
      const p = y * W + x;
      if (v > buf[p]) {
        buf[p] = v;
        if (lbuf !== null) lbuf[p] = l;
      }
    }
    if (cmx !== null && ix + 3 > cmx[y]) cmx[y] = ix + 3;
  }
}

// one point of a streak: its cover where it is seen (what & 1), and its shadow where the Sun's ray through it comes down on the deck (what & 2)
function cirrus(st, what, wx, wy, wz, a, hgt, dip, rh) {
  if (wz < 500) return;
  // seen edge on at the limb the streaks would pile into an outline, so they thin out over the last LEDs
  if (wz < 3600) a = (a * (wz - 500) * 21) >> 16;
  if (a < 12) return;
  const X8 = st.cx8 + ((wx * rh) >> 14);
  const Y8 = st.cy8 - ((wy * rh) >> 14);
  // more than ten LEDs off the panel, neither it nor its shadow is seen
  if (X8 < -80 || X8 > 592 || Y8 < -80 || Y8 > 1104) return;
  const sx = st.sx;
  const sy = st.sy;
  const sz = st.sz;
  const mc = (wx * sx + wy * sy + wz * sz) >> 14; // the cosine of the Sun's zenith angle at the streak, Q14
  let g = (mc + dip) >> 4;
  if (g <= 0) return; // the Sun's ray to it is cut off by the globe
  if ((what & 1) !== 0) dot(st.cvB, st.liB, st.cmxB, X8, Y8, a, GRZ[g > 1023 ? 1023 : g]);
  if ((what & 2) === 0) return;
  const cs = mc + ((mc * hgt) >> 16);
  if (cs <= dip) return; // the ray misses the globe: the shadow goes out into space
  const qq = Math.floor((dip << 14) / cs);
  const gi = qq >> 6;
  const tt = (dip * (GT[gi] + (((GT[gi + 1] - GT[gi]) * (qq & 63)) >> 6))) >> 14;
  const uz = wz + ((wz * hgt) >> 16) - ((sz * tt) >> 14);
  if (uz <= 0) return;
  const ux = wx + ((wx * hgt) >> 16) - ((sx * tt) >> 14);
  const uy = wy + ((wy * hgt) >> 16) - ((sy * tt) >> 14);
  // a long throw thins the shadow out
  let f = 256 - (tt >> 3);
  f = f < 70 ? 70 : f;
  dot(st.shB, null, null, st.cx8 + ((ux * st.r8) >> 14), st.cy8 - ((uy * st.r8) >> 14), (a * f) >> 8, 0);
}

// the streaks of one third (slice 0 to 2), or all of them (slice -1), into the sheets being drawn: cover (what & 1), shadows (what & 2)
function streaks(st, what, slice) {
  const t = st.tms;
  const r8 = st.r8;
  const cx8 = st.cx8;
  const cy8 = st.cy8;
  const px = st.px;
  const py = st.py;
  const pz = st.pz;
  const circ = (r8 * 25736) >> 12; // the globe's girth in eighths of an LED
  for (let i = slice < 0 ? 0 : slice; i < NST; i += slice < 0 ? 1 : 3) {
    // how much of it shows: its life, and whether there is cirrus enough for it
    const age = (t - st.st0[i]) | 0;
    const left = st.slife[i] - age;
    let env = age < 8000 ? age >> 5 : left < 8000 ? left >> 5 : 250;
    env = env < 0 ? 0 : env > 250 ? 250 : env;
    let show = (st.dens - st.srank[i]) * 6;
    show = show < 0 ? 0 : show > 256 ? 256 : show;
    const amp = (((st.samp[i] * env) >> 8) * show) >> 8;
    if (amp < 12) continue;
    const lat = st.slat[i];
    const sl = sinQ(lat);
    const cl = cosQ(lat);
    const lon0 = st.slon[i] >> 8;
    const len = st.slen[i];
    const hgt = (st.loft * st.shgt[i]) >> 8; // Q16 of the radius
    const dip = isqrt((2 * hgt + ((hgt * hgt) >> 16)) << 12); // the dip of its horizon, the square root of 2h + h*h, Q14
    const rh = r8 + ((r8 * hgt) >> 16);
    // the latitude circle in the camera's frame
    const ax = (cl * st.e1x) >> 14;
    const ay = (cl * st.e1y) >> 14;
    const bx = (cl * st.e2x) >> 14;
    const by = (cl * st.e2y) >> 14;
    const bz = (cl * st.e2z) >> 14;
    const gx = (sl * px) >> 14;
    const gy = (sl * py) >> 14;
    const gz = (sl * pz) >> 14;
    // a step is one LED along the circle
    const arc = (((len * cl) >> 14) * circ) >> 15;
    let n = (arc >> 3) + 2;
    n = n > 120 ? 120 : n;
    const dl = Math.floor((len * 2) / n);
    const un = Math.floor(65536 / n); // a sample's place along the streak, of 1024, is its number times this over 64
    // which sixteenths of it come within 16 LEDs of the panel on the near side: 17 places along it
    let segs = 0;
    let prev = false;
    for (let j = 0; j <= 16; j++) {
      const lam = lon0 - len + ((len * j) >> 3);
      const c = cosQ(lam);
      const s = sinQ(lam);
      let near = false;
      if (((bz * s) >> 14) + gz >= -600) {
        const X8 = cx8 + (((((ax * c + bx * s) >> 14) + gx) * rh) >> 14);
        const Y8 = cy8 - (((((ay * c + by * s) >> 14) + gy) * rh) >> 14);
        near = X8 > -130 && X8 < 642 && Y8 > -130 && Y8 < 1154;
      }
      if (j > 0 && (near || prev)) segs |= 1 << (j - 1);
      prev = near;
    }
    if (segs === 0) continue;
    // past the opening's amount the streaks thicken as well: at the most every one has a row more
    const rows = st.swid[i] + (st.srank[i] < (st.dens - 200) * 3 ? 1 : 0);
    const tilt = st.stilt[i];
    const mea = st.smea[i];
    const mk = st.smk[i];
    const ph = st.sph[i];
    for (let k = 0; k < 16; k++) {
      if (((segs >> k) & 1) === 0) continue;
      const j1 = k === 15 ? n : (((k + 1) * n + 15) >> 4) - 1;
      for (let j = (k * n + 15) >> 4; j <= j1; j++) {
        const lam = lon0 - len + j * dl;
        const c = cosQ(lam);
        const s = sinQ(lam);
        const qz = ((bz * s) >> 14) + gz;
        if (qz < 300) continue;
        const qx = ((ax * c + bx * s) >> 14) + gx;
        const qy = ((ay * c + by * s) >> 14) + gy;
        // its strength here: head to tail, and the lumps along it
        const u = (j * un) >> 6;
        const a = (amp * PROF[64 - (u >> 4)]) >> 8;
        if (a < 12) continue;
        // toward the pole from here, as long as the cosine of the latitude
        const nx = px - ((sl * qx) >> 14);
        const ny = py - ((sl * qy) >> 14);
        const nz = pz - ((sl * qz) >> 14);
        // it leans off its latitude from end to end and wanders as it goes
        const dv = ((tilt * (u - 512)) >> 9) + ((mea * SIN[(u * mk + ph) & 1023]) >> 14);
        for (let r = 0; r < rows; r++) {
          const d = dv + r * 205;
          const lump = 226 + (SIN[(((u * 5) >> 1) + ph * (r + 2)) & 1023] >> 8);
          let ar = (a * lump) >> 8;
          if (r > 0) ar = (ar * 190) >> 8;
          cirrus(st, what, qx + ((nx * d) >> 14), qy + ((ny * d) >> 14), qz + ((nz * d) >> 14), ar > 255 ? 255 : ar, hgt, dip, rh);
        }
      }
    }
  }
  // the bright cloud that rides the poleward rim of each spot, and stays there while the wind goes through it
  for (let k = 0; k < NSP; k++) {
    if (st.gon[k] === 0 || slice > 0) continue;
    const hgt = (st.loft * (k === 0 ? 330 : 250)) >> 8;
    const dip = isqrt((2 * hgt + ((hgt * hgt) >> 16)) << 12);
    const rh = r8 + ((r8 * hgt) >> 16);
    const ga = (GA[k] * (k === 0 ? 18 : 9)) >> 4;
    const gb = (GB[k] * (k === 0 ? 19 : 0)) >> 4;
    let show = st.dens - 20;
    show = show > 256 ? 256 : show;
    for (let j = 0; j <= 44; j++) {
      // from 56 degrees one side of the rim's poleward point to 56 the other
      const th = (j - 22) * 464;
      const ue = (ga * sinQ(th)) >> 12; // Q14
      const un = (gb * cosQ(th)) >> 12;
      const w0 = 16384 - ((ue * ue + un * un) >> 15);
      const wx = (st.gcx[k] * w0 + st.gex[k] * ue + st.gnx[k] * un) >> 14;
      const wy = (st.gcy[k] * w0 + st.gey[k] * ue + st.gny[k] * un) >> 14;
      const wz = (st.gcz[k] * w0 + st.gez[k] * ue + st.gnz[k] * un) >> 14;
      const e = j < 22 ? j : 44 - j;
      let a = e < 12 ? e * 21 : 252;
      a = (a * (226 + (SIN[(j * 70 + (t >> 4)) & 1023] >> 9))) >> 8;
      a = (a * show) >> 8;
      cirrus(st, what, wx, wy, wz, a > 255 ? 255 : a, hgt, dip, rh);
    }
  }
}

// the sheet just drawn goes on show, and the one that was on show is drawn on next
function swapCover(st) {
  let b = st.cv;
  st.cv = st.cvB;
  st.cvB = b;
  b = st.li;
  st.li = st.liB;
  st.liB = b;
  b = st.cmx;
  st.cmx = st.cmxB;
  st.cmxB = b;
}
function swapShadow(st) {
  const b = st.sh;
  st.sh = st.shB;
  st.shB = b;
}

// what a spot leaves of the deck's light at one LED
function spot(st, k, v, Xq, Yq, Z) {
  const ue = (Xq * st.gex[k] + Yq * st.gey[k] + Z * st.gez[k]) >> 14;
  const un = (Xq * st.gnx[k] + Yq * st.gny[k] + Z * st.gnz[k]) >> 14;
  const e = ((((ue * ue) >> 6) * GIA[k]) >> 14) + ((((un * un) >> 6) * GIB[k]) >> 14);
  return e < 256 ? (v * (256 - ((SPT[e] * GDEP[k]) >> 8))) >> 8 : v;
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  // a streak moves a third of an LED in 200 ms at the most, and a quarter of an LED is the finest place a dot has, so a frame draws a third of the streaks: their cover for three frames, then their shadows for three
  const t = st.tms;
  if (!st.drawn || ((t - st.tdraw) | 0) > 250) {
    // the first frame, or the first after a gap: everything at once
    st.cvB.fill(0);
    st.cmxB.fill(0);
    st.shB.fill(0);
    streaks(st, 3, -1);
    swapCover(st);
    swapShadow(st);
    st.job = 0;
    st.drawn = true;
  } else {
    const j = st.job;
    if (j === 0) {
      st.cvB.fill(0);
      st.cmxB.fill(0);
    }
    if (j === 3) st.shB.fill(0);
    streaks(st, j < 3 ? 1 : 2, j < 3 ? j : j - 3);
    if (j === 2) swapCover(st);
    if (j === 5) swapShadow(st);
    st.job = j === 5 ? 0 : j + 1;
  }
  st.tdraw = t;
  const sx = st.sx;
  const sy = st.sy;
  const sz = st.sz;
  const px = st.px;
  const py = st.py;
  const pz = st.pz;
  const ir = st.ir;
  const cx8 = st.cx8;
  const cy8 = st.cy8;
  const cv = st.cv;
  const li = st.li;
  const sh = st.sh;
  for (let y = 0; y < H; y++) {
    const Yq = ((cy8 - (y * 8 + 4)) * ir) >> 8;
    const Y2 = Yq * Yq;
    const lim = ONE + REACH - Y2;
    if (lim <= 0) continue; // the row is clear of the globe and of the cirrus over its limb: nothing is written and it stays dark
    // the LEDs of the row that the globe, its haze or its cirrus can reach, from the height table and a LED to spare
    const hw = Math.floor(((Y2 >= REACH ? ZT[(Y2 - REACH) >> 13] : 4345) << 8) / ir);
    let xa = ((cx8 - 4 - hw) >> 3) - 1;
    let xb = ((cx8 - 4 + hw) >> 3) + 2;
    xa = xa < 0 ? 0 : xa;
    xb = xb > W - 1 ? W - 1 : xb;
    const ys = Yq * sy;
    const yp = Yq * py;
    const row = y * W;
    const g0 = st.gon[0] !== 0 && y >= st.gy0[0] && y <= st.gy1[0];
    const g1 = st.gon[1] !== 0 && y >= st.gy0[1] && y <= st.gy1[1];
    let x = xa;
    for (; x <= xb; x++) {
      const cr = cv[row + x];
      let v = 0;
      const Xq = ((x * 8 + 4 - cx8) * ir) >> 8;
      const rho2 = Xq * Xq + Y2;
      if (rho2 >= ONE) {
        // past the limb: the lit haze
        if (rho2 < ONE + HALO) {
          let m = (Xq * sx + ys) >> 18;
          m = m < -256 ? -256 : m > 256 ? 256 : m;
          v = (HZ[(rho2 - ONE) >> 13] * SUNH[m + 256]) >> 8;
        }
      } else {
        const Z = ZT[rho2 >> 13];
        const zi = Z >> 4;
        let mi = (Xq * sx + ys + Z * sz) >> 18;
        // night: the deck's light is gone 3 degrees past the terminator, and the limb's haze 15 past it. The panel shows the globe's sunward side and the Sun is never in front of it, so a row that has left the light does not come back into it
        if (mi < -13 && (zi >= 60 || mi < -64)) break;
        mi += 256;
        const lt = (Xq * px + yp + Z * pz) >> 14;
        v = (SUNF[mi] * LDK[zi]) >> 8;
        v = (v * BAND[(lt + 4160) >> 5]) >> 8;
        if (g0 && x >= st.gx0[0] && x <= st.gx1[0]) v = spot(st, 0, v, Xq, Yq, Z);
        if (g1 && x >= st.gx0[1] && x <= st.gx1[1]) v = spot(st, 1, v, Xq, Yq, Z);
        v = (v * SHD[sh[row + x]]) >> 8;
        if (zi < 60) v += (RIM[zi] * SUNH[mi]) >> 8;
      }
      if (cr === 0) {
        if (v === 0) continue;
        display.setPixel(x, y, DR[v], DG[v], DB[v]);
        continue;
      }
      const c = COV[cr];
      const l = li[row + x];
      const r0 = DR[v];
      const g0c = DG[v];
      const b0 = DB[v];
      display.setPixel(x, y, r0 + (((CR[l] - r0) * c) >> 8), g0c + (((CG[l] - g0c) * c) >> 8), b0 + (((CB[l] - b0) * c) >> 8));
    }
    // past the terminator only cirrus is seen, in its last light over the dark globe
    let xe = st.cmx[y] - 2;
    xe = xe > W - 1 ? W - 1 : xe;
    for (; x <= xe; x++) {
      const c = COV[cv[row + x]];
      if (c === 0) continue;
      const l = li[row + x];
      display.setPixel(x, y, (CR[l] * c) >> 8, (CG[l] * c) >> 8, (CB[l] * c) >> 8);
    }
  }
}
