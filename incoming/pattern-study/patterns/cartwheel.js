// ===== Patternflow pattern =====
// Title:   Cartwheel
// Family:  galaxy
// Idea:    A small galaxy has dropped straight through a disc galaxy, and the pull of its passing set every star's radial swing going at once, so the stars crowd into a ring that runs outward like a ripple while each star only rocks in and out on its own orbit; where the ring squeezes the gas, clusters of new stars light up blue-white at its crest and fade through gold behind it, so the ring trails its own history inward, a second ring follows from the core, and every few minutes another galaxy falls through somewhere else and starts a new ripple over the old one.
// Author:  patternflow-lab
// Date:    2026-12-13
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 454; the collisional ring galaxies of Richard Lynds and Alar Toomre (1976), whose kinematic model has each star's radius go as R0 - A sin(kappa t) after a central impulse so that the crowding of neighbouring orbits makes an expanding ring, and the Cartwheel galaxy (ESO 350-40) with its blue outer ring of new stars and redder inner ring, all from memory
// Round:   454
// ===============================
// @matrix 64x128
// @knobs Offset=0..1, Mass=0..4, Tilt=-1..1, Gas=-1..1
//
// Knob 1: Offset. How far from the centre the other galaxy came through: at 0 straight through the middle, so the ring is round and even round the core; at 1 well off to one side, so the ring is a crescent, thick and bright on the near side and thin across from it, and the core and the stars round it drift some eight LEDs the other way, off the ring's middle.
// Knob 2: Mass. How heavy the other galaxy was, the size of the kick: at 0 a light kick, so the ring gathers late and is still a tight ring hugging a small disc; at 2 one bright ring well out with a second rising behind it; at 4 the orbits cross, the ring breaks into scattered knots and the disc spreads out under it.
// Knob 3: Tilt. How far the disc is tipped from facing you: at -1 thirty-two degrees, a round ring nearly as wide as the panel; at 0 fifty-eight, an upright ellipse; at 1 eighty-four, nearly edge-on, the rings pressed into a needle crossing the core.
// Knob 4: Gas. How much gas the disc holds for the ring to squeeze: at -1 none, so no stars are born and the ring is only a faint rim of old gold stars crowded together; at 0 the crest lights up as a band of blue-white knots; at 1 nearly all of it, a thick blazing ring with gold clusters fading inside it.

const W = 64;
const H = 128;
const NPIX = W * H;
const HW = W >> 1;
const HH = H >> 1;
const N = 2100; // stars
const TICK = 33333; // microseconds a step
const PH = 1048576; // a phase turn
const CX8 = 32 << 8; // the galaxy's centre on the panel, in 256ths of an LED
const CY8 = 64 << 8;
const RC8 = 7 << 8; // the core radius of the rotation curve
const RS8 = 6 << 8; // the radius inside which the kick fades
const RMAX8 = 66 << 8; // the disc's edge
const TAU0 = 2000; // steps since the first collision at the first frame: the ring is two thirds of the way out
const WSTEP = 4; // the warm-up runs the stars' ages in strides of four steps
const AGEMAX = 2047; // a burst's light is gone after this many steps
const CTH = 1434; // a star whose neighbours are squeezed to 0.35 of their spacing or tighter is in the crest
const OW = 25; // one old star's light
const KP = 2048; // how far an edge-on hit pushes the core, 256ths of an LED

// sine in Q14, 4096 steps a turn, from a Taylor series in Q24 integers, so the twin builds the same table
const SIN = new Int32Array(4096);
{
  const Q24 = 16777216;
  for (let i = 0; i <= 1024; i++) {
    const x = Math.floor((i * 26353590) / 1024);
    const x2 = Math.floor((x * x) / Q24);
    let t = Q24 - Math.floor(x2 / 72);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 42);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 20);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 6);
    SIN[i] = Math.floor((Math.floor((x * t) / Q24) + 512) / 1024);
  }
  for (let j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
  for (let j = 1; j < 2048; j++) SIN[2048 + j] = -SIN[j];
}
const sinP = (p) => SIN[(p >> 8) & 4095];
const cosP = (p) => SIN[((p >> 8) + 1024) & 4095];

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

// e^(-i / 32) in Q12
const EXPT = new Int32Array(256);
{
  let e = 4096;
  for (let i = 0; i < 256; i++) {
    EXPT[i] = e;
    e = (e * 3970) >> 12;
  }
}

// the disc: stars by radius as R e^(-R / 9 LEDs), a cumulative table over quarter LEDs normalised to 65536
const NB = 264;
const CDF = new Int32Array(NB);
{
  const w = new Int32Array(NB);
  let e = 65536;
  let sum = 0;
  for (let k = 0; k < NB; k++) {
    w[k] = (((2 * k + 1) * e) >> 8);
    sum += w[k];
    e = (e * 63741) >> 16;
  }
  let acc = 0;
  for (let k = 0; k < NB; k++) {
    acc += w[k];
    CDF[k] = Math.floor((acc * 65536) / sum);
  }
}

// a burst's light by its age in eight-step bins: all of it, and the share still hot; the rest is the gold of the
// cluster ageing. Bright for some seven seconds, a faint gold for half a minute more
const AYL = new Int32Array(256);
const AYH = new Int32Array(256);
{
  let a = 4608 << 4;
  let b = 768 << 4;
  for (let j = 0; j < 256; j++) {
    AYL[j] = (a + b) >> 4;
    a = (a * 3943) >> 12; // e^(-8 steps / 7 s)
    b = (b * 4053) >> 12; // e^(-8 steps / 25 s)
    const t = Math.min(4096, Math.floor((j * 4096) / 82)); // white to gold over 22 s
    AYH[j] = 4096 - t;
  }
}
// a supernova's light by the steps since it went off
const SNL = new Int32Array(48);
for (let i = 0; i < 48; i++) SNL[i] = i < 3 ? 2400 * (i + 1) : Math.floor((7200 * EXPT[Math.min(255, (i - 2) * 6)]) >> 12);

// the core: a soft glow by squared distance in sixteenths of an LED squared, out to seven LEDs
const NQ = 784;
const NUC = new Int32Array(NQ);
for (let q = 0; q < NQ; q++) {
  const b = 40 + q;
  NUC[q] = Math.floor((1126 * 40 * isqrt(40 << 12)) / (b * isqrt(b << 12)));
}
// the other galaxy, smaller and tighter, out to four LEDs
const GQ = 256;
const GAL = new Int32Array(GQ);
for (let q = 0; q < GQ; q++) {
  const b = 24 + q;
  GAL[q] = Math.floor((700 * 24 * isqrt(24 << 12)) / (b * isqrt(b << 12)));
}

// light to the LED: straight at first and bending over, a little short of white. The faintest light, below FLOOR,
// is taken off the old stars' and the young stars' light before they mix, so the sky between the stars stays black
// and the colour of what is left does not shift
const FLOOR = 48;
const TONE = new Uint8Array(4096);
for (let i = 0; i < 4096; i++) TONE[i] = Math.floor((i * 250) / (i + 200));

const rnd32 = () => Math.floor(Math.random() * 4294967296) >>> 0;

function next(st) {
  let s = st.seed;
  s = (s ^ (s << 13)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  s = (s ^ (s << 5)) >>> 0;
  st.seed = s;
  return s;
}
// the sky's own stream for the collisions, the visitors and the supernovae, so a knob does not reshuffle them
function nextE(st) {
  let s = st.es;
  s = (s ^ (s << 13)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  s = (s ^ (s << 5)) >>> 0;
  st.es = s;
  return s;
}
const rndInt = (st, n) => ((nextE(st) >>> 16) * n) >>> 16;

function newState() {
  return {
    seed: 1,
    es: 1,
    r0: new Int32Array(N), // guiding radius, 256ths of an LED
    a0: new Int32Array(N), // angle at step 0 of the clock, phase
    om: new Int32Array(N), // turn a step, phase
    kp: new Int32Array(N), // radial swing a step, sixteenths of a phase unit
    kd: new Int32Array(N), // and how that changes outward, a sixteenth phase a step per LED
    gq: new Int32Array(N), // how much of the kick reaches this radius, Q12
    gd: new Int32Array(N), // and how that changes outward, Q16 per LED
    tq: new Int32Array(N), // the swing's push along the orbit, phase per LED of swing over sixteen
    cd: new Int32Array(N), // cosine of the angle from the impact point, Q14
    hr: new Int32Array(N), // the radius it was born at, which a kick along the radius does not change
    hc: new Int32Array(N), // how far its circle has still to go back there since the last visitor
    wq: new Int32Array(N), // how much of the core's drift it shares, Q12: all of it near the core, a tenth by 36 LEDs
    age: new Uint16Array(N), // steps since its burst, AGEMAX and up for none
    gas: new Uint8Array(N), // 1 while it still has gas to burst
    fp: new Uint8Array(N), // flicker phase
    // the old stars' light and the bursts' cool light on a half-size grid of 2 by 2 LEDs, the bursts' hot light
    // there too, and the hot light's knots at full size
    hl: new Uint16Array(HW * HH),
    hh: new Uint16Array(HW * HH),
    yh: new Uint16Array(NPIX),
    T: 0, // steps since the start
    tau: 0, // steps since the last collision
    nxt: 6000, // the step of the next one
    ia: 0, // the angle from the centre at which the last one hit, phase
    na: 0, // and the next one will
    ov: 0, // the visitors' speeds through the disc, 4096ths of an LED a step
    nv: 0,
    mf: 4096, // their masses against the knob's, Q12
    nm: 4096,
    ex: 0, // and how far they add to the knob's offset, Q12
    ne: 0,
    dx0: 0, // the core's drift left from the visitors before, in the disc's plane, 256ths of an LED
    dy0: 0,
    gr: 4096, // the gas the disc holds, Q12: each burst uses some and it gathers again a step at a time
    sn: -1, // the supernova's star, and the steps since it went off
    snt: 0,
    snw: 90, // steps to the next try
    wob: [0, 0, 0],
    k1: 0,
    k2: 8192,
    k3: 0,
    k4: 245,
    tacc: 0,
    init: false,
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(0, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(16384, Math.floor(kv[1] * 4096)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// the orbit at guiding radius r (256ths): turn, radial swing (sixteenths) and the kick's reach (Q12)
function orbOm(r) {
  return Math.floor((17805 * 256) / isqrt(r * r + RC8 * RC8));
}
function orbKp(r) {
  const om = orbOm(r);
  const q = Math.floor((r * r) / ((r * r + RC8 * RC8) >> 12));
  const s = isqrt((16384 - 2 * q) << 12);
  return (om * s) >> 8;
}
function reach(r) {
  return Math.floor((r * r) / ((r * r + RS8 * RS8) >> 12));
}

// set star i on a circle of radius r at angle p now, and work out its orbit
function place(st, i, r, p) {
  r = Math.max(256, Math.min(RMAX8, r));
  const om = orbOm(r);
  const kp = orbKp(r);
  st.r0[i] = r;
  st.om[i] = om;
  st.kp[i] = kp;
  st.kd[i] = (orbKp(r + 64) - kp) * 4;
  const g = reach(r);
  st.gq[i] = g;
  st.gd[i] = (reach(r + 64) - g) * 64;
  const ratio = Math.floor((2 * om * 65536) / kp); // 2 Omega / kappa in Q12, kp being in sixteenths
  st.tq[i] = Math.floor((ratio * 10430) / (r * 16));
  st.a0[i] = (p - Math.imul(om, st.T)) & (PH - 1);
  st.cd[i] = cosP(p - st.ia);
}

// the next visitor: where it will hit and how fast it moves through the disc
function plan(st) {
  st.na = rndInt(st, 1024) << 10;
  st.nv = 40 + rndInt(st, 40);
  st.nm = 2253 + rndInt(st, 3891);
  st.ne = rndInt(st, 1434);
  st.nxt = 3300 + rndInt(st, 1500);
}

function init(st) {
  st.seed = (rnd32() | 1) >>> 0;
  st.es = (rnd32() | 1) >>> 0;
  plan(st);
  st.ia = st.na;
  st.ov = st.nv;
  plan(st);
  st.T = 0;
  st.tau = 0;
  for (let i = 0; i < N; i++) {
    const u = next(st);
    const v = u & 65535;
    let lo = 0;
    let hi = NB - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (CDF[m] < v) lo = m + 1;
      else hi = m;
    }
    const r = (lo << 6) + ((u >>> 16) & 63) + 128;
    place(st, i, r, next(st) & (PH - 1));
    st.hr[i] = st.r0[i];
    const rs = st.r0[i] >> 4;
    st.wq[i] = Math.floor((36864 * 4096) / (rs * rs + 36864));
    st.age[i] = AGEMAX + 1;
    st.gas[i] = (next(st) & 255) < 200 ? 1 : 0;
    st.fp[i] = next(st) & 255;
  }
}

// the kick's size and lopsidedness for these knobs and this visitor: the swing in 256ths of an LED and the offset's
// share, Q12
const amp = (st) => ((384 + ((st.k2 * 512) >> 12)) * st.mf) >> 12;
const lop = (st) => Math.min(3891, ((st.k1 * 3891) >> 12) + st.ex);

// one star's place now: radius and angle, and whether its neighbours are squeezed. Returns the radius; the angle
// goes in P[0] and the squeeze in P[1]
const P = new Int32Array(2);
function where(st, i, am, e12, squeeze) {
  const ph = (Math.imul(st.kp[i], st.tau) >> 4) & (PH - 1);
  const s = sinP(ph);
  const co = cosP(ph);
  const ef = 4096 + ((e12 * st.cd[i]) >> 14);
  const a = (((am * st.gq[i]) >> 12) * ef) >> 12;
  // its circle goes back to the radius it was born at, with a time constant of thirty-four seconds
  const R = st.r0[i] + ((st.hc[i] * (4096 - EXPT[Math.min(255, st.tau >> 5)])) >> 12) - ((a * s) >> 14);
  const dphi = (((a * st.tq[i]) >> 8) * ((16384 - co) >> 4)) >> 6;
  P[0] = (st.a0[i] + Math.imul(st.om[i], st.T) + dphi) & (PH - 1);
  if (squeeze) {
    // dR / dR0 = 1 - A' sin(kappa tau) - A kappa' tau cos(kappa tau), in Q12
    const t1 = (((((am * st.gd[i]) >> 12) * ef) >> 12) * s) >> 14;
    let pr = (((st.kd[i] * st.tau) >> 4) * 201) >> 13;
    if (pr < -131072) pr = -131072;
    if (pr > 131072) pr = 131072;
    let t2 = (a * pr) >> 8;
    if (t2 < -65536) t2 = -65536;
    if (t2 > 65536) t2 = 65536;
    t2 = (t2 * co) >> 14;
    P[1] = 4096 - t1 - t2;
  }
  return R;
}

// the view this step: V holds cos and sin of the tilt and of the turn on the sky
const V = new Int32Array(4);
function view(st) {
  const tilt = 168930 + ((st.k3 * 75731) >> 12) + ((sinP(st.wob[0]) * 26000) >> 14);
  const pa = ((sinP(st.wob[1]) * 43000) >> 14) + ((sinP(st.wob[2]) * 23000) >> 14);
  V[0] = cosP(tilt);
  V[1] = sinP(tilt);
  V[2] = cosP(pa);
  V[3] = sinP(pa);
}

// a point in the disc's plane (256ths of an LED), lifted h along its axis, to the panel: S[0], S[1]
const S = new Int32Array(2);

// an off-centre hit pulls the core and the stars round it off the middle of the ring, away from where it hit, with a
// time constant of seventeen seconds, while the drift the visitors before left settles back with one of thirty-four:
// D, in the disc's plane
const D = new Int32Array(2);
function shift(st) {
  const back = 4096 - EXPT[Math.min(255, st.tau >> 4)];
  const push = (((lop(st) * KP) >> 12) * back) >> 12;
  const keep = EXPT[Math.min(255, st.tau >> 5)];
  D[0] = ((st.dx0 * keep) >> 12) - ((push * cosP(st.ia)) >> 14);
  D[1] = ((st.dy0 * keep) >> 12) - ((push * sinP(st.ia)) >> 14);
}
function project(xd, yd, h) {
  if (h > 25600) h = 25600;
  if (h < -25600) h = -25600;
  const X1 = ((xd * V[0]) >> 14) + ((h * V[1]) >> 14);
  S[0] = CX8 + ((X1 * V[2] - yd * V[3]) >> 14);
  S[1] = CY8 - ((X1 * V[3] + yd * V[2]) >> 14);
}

// add light v at (x, y) in 256ths of a cell to the four cells round it on a grid w by h
function splat(L, w, h, x, y, v) {
  const u = x - 128;
  const t = y - 128;
  const ix = u >> 8;
  const iy = t >> 8;
  if (ix < -1 || ix >= w || iy < -1 || iy >= h) return;
  const fx = u & 255;
  const fy = t & 255;
  const a = (v * (256 - fy)) >> 8;
  const c = (v * fy) >> 8;
  if (iy >= 0) {
    const o = iy * w + ix;
    if (ix >= 0) L[o] = Math.min(65535, L[o] + ((a * (256 - fx)) >> 8));
    if (ix + 1 < w) L[o + 1] = Math.min(65535, L[o + 1] + ((a * fx) >> 8));
  }
  if (iy + 1 < h) {
    const o = (iy + 1) * w + ix;
    if (ix >= 0) L[o] = Math.min(65535, L[o] + ((c * (256 - fx)) >> 8));
    if (ix + 1 < w) L[o + 1] = Math.min(65535, L[o + 1] + ((c * fx) >> 8));
  }
}

// the same on both half grids at once: v to the gold light, w to the hot
function splat2(st, x, y, v, w) {
  const u = x - 128;
  const t = y - 128;
  const ix = u >> 8;
  const iy = t >> 8;
  if (ix < -1 || ix >= HW || iy < -1 || iy >= HH) return;
  const fx = u & 255;
  const fy = t & 255;
  const L = st.hl;
  const G = st.hh;
  const a = (v * (256 - fy)) >> 8;
  const c = (v * fy) >> 8;
  const e = (w * (256 - fy)) >> 8;
  const f = (w * fy) >> 8;
  if (iy >= 0) {
    const o = iy * HW + ix;
    if (ix >= 0) {
      L[o] = Math.min(65535, L[o] + ((a * (256 - fx)) >> 8));
      G[o] = Math.min(65535, G[o] + ((e * (256 - fx)) >> 8));
    }
    if (ix + 1 < HW) {
      L[o + 1] = Math.min(65535, L[o + 1] + ((a * fx) >> 8));
      G[o + 1] = Math.min(65535, G[o + 1] + ((e * fx) >> 8));
    }
  }
  if (iy + 1 < HH) {
    const o = (iy + 1) * HW + ix;
    if (ix >= 0) {
      L[o] = Math.min(65535, L[o] + ((c * (256 - fx)) >> 8));
      G[o] = Math.min(65535, G[o] + ((f * (256 - fx)) >> 8));
    }
    if (ix + 1 < HW) {
      L[o + 1] = Math.min(65535, L[o + 1] + ((c * fx) >> 8));
      G[o + 1] = Math.min(65535, G[o + 1] + ((f * fx) >> 8));
    }
  }
}

// a new visitor has come through: every star keeps the place it has now as its new circle, its gas returns, and the
// kick starts a new swing
function collide(st) {
  shift(st);
  st.dx0 = D[0];
  st.dy0 = D[1];
  const am = amp(st);
  const e12 = lop(st);
  st.ia = st.na;
  st.ov = st.nv;
  st.mf = st.nm;
  st.ex = st.ne;
  for (let i = 0; i < N; i++) {
    const R = where(st, i, am, e12, false);
    const p = P[0];
    const u = next(st);
    place(st, i, R + ((u & 255) - 128), p);
    st.hc[i] = st.hr[i] - st.r0[i];
    if (((u >>> 8) & 255) < 200) st.gas[i] = 1;
  }
  st.tau = 0;
  plan(st);
}

// the bursts, in strides while the first visitor's swing is run up: a star still holding gas whose neighbours are
// squeezed bursts at a rate set by Gas
function burn(st, stride) {
  const am = amp(st);
  const e12 = lop(st);
  const pb = (((((st.k4 + 4096) * 3) >> 5) * st.gr) >> 12) * stride;
  for (let i = 0; i < N; i++) {
    const g = st.age[i] + stride;
    st.age[i] = g > 65535 ? 65535 : g;
    if (st.gas[i] === 0) continue;
    where(st, i, am, e12, true);
    if (P[1] < CTH && (next(st) & 65535) < pb) {
      st.age[i] = 0;
      st.gas[i] = 0;
      st.gr = Math.max(0, st.gr - 3);
    }
  }
  st.gr = Math.min(4096, st.gr + stride);
}

function step(st) {
  st.T++;
  st.tau++;
  st.wob[0] = (st.wob[0] + 112) & (PH - 1);
  st.wob[1] = (st.wob[1] + 88) & (PH - 1);
  st.wob[2] = (st.wob[2] + 150) & (PH - 1);
  if (st.tau >= st.nxt) collide(st);
  // a supernova now and then in a young cluster
  if (st.sn >= 0) {
    st.snt++;
    if (st.snt >= 48) st.sn = -1;
  } else if (--st.snw <= 0) {
    st.snw = 60 + rndInt(st, 150);
    const i = rndInt(st, N);
    if (st.age[i] < 600) {
      st.sn = i;
      st.snt = 0;
    }
  }
  paint(st, true);
}

// the step's light: every star's old light on the half grid, and each burst's cool light and half its hot light
// there, a quarter of it a cell since a cell spreads over four LEDs, and the other half of its hot light at full size.
// With b the step's bursts come first, from the same places
function paint(st, b) {
  view(st);
  const am = amp(st);
  const e12 = lop(st);
  const yk = 1404 + (((st.k4 + 4096) * 7) >> 3); // the bursts' brightness, Q12
  const pb = b ? ((((st.k4 + 4096) * 3) >> 5) * st.gr) >> 12 : 0;
  shift(st);
  const sx = D[0];
  const sy = D[1];
  const hl = st.hl;
  const yh = st.yh;
  hl.fill(0);
  st.hh.fill(0);
  yh.fill(0);
  for (let i = 0; i < N; i++) {
    let g = st.age[i];
    let sq = false;
    if (b) {
      if (g < 65535) g++;
      sq = st.gas[i] !== 0;
    }
    const R = where(st, i, am, e12, sq);
    if (sq && P[1] < CTH && (next(st) & 65535) < pb) {
      g = 0;
      st.gas[i] = 0;
      st.gr = Math.max(0, st.gr - 3);
    }
    st.age[i] = g;
    // project() with no lift
    const p = P[0];
    const xd = ((R * cosP(p)) >> 14) + ((sx * st.wq[i]) >> 12);
    const yd = ((R * sinP(p)) >> 14) + ((sy * st.wq[i]) >> 12);
    const X1 = (xd * V[0]) >> 14;
    const x = CX8 + ((X1 * V[2] - yd * V[3]) >> 14);
    const y = CY8 - ((X1 * V[3] + yd * V[2]) >> 14);
    if (g < AGEMAX) {
      const j = g >> 3;
      const f = 3072 + (SIN[((st.fp[i] << 4) + st.T * (23 + (st.fp[i] & 15))) & 4095] >> 4);
      let v = (((AYL[j] * f) >> 12) * yk) >> 12;
      if (i === st.sn) v += SNL[st.snt];
      const hot = (v * AYH[j]) >> 12;
      if (hot >= 2) {
        splat(yh, W, H, x, y, hot >> 1);
        splat2(st, x >> 1, y >> 1, OW + ((v - hot) >> 2), hot >> 3);
      } else splat(hl, HW, HH, x >> 1, y >> 1, OW + ((v - hot) >> 2)); // after 22 s a burst has no hot light left
    } else if (x >= 0 && x < W << 8 && y >= 0 && y < H << 8) {
      // an old star alone is far below what an LED shows, so its light goes to the one cell it is in
      const o = (y >> 9) * HW + (x >> 9);
      hl[o] = Math.min(65535, hl[o] + OW);
    }
  }
  if (b) st.gr = Math.min(4096, st.gr + 1);
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    init(st);
    // the first visitor came through TAU0 steps ago: the stars' places follow from the clock, and their bursts are
    // run in strides
    for (let k = 0; k < TAU0; k += WSTEP) {
      st.T += WSTEP;
      st.tau += WSTEP;
      burn(st, WSTEP);
    }
    paint(st, false);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

const LO = new Uint16Array(NPIX); // one frame's glows: the core and the visitors

// a soft glow from table G (by squared distance in sixteenths) of n entries at (x, y) in 256ths, scaled by k in Q12
function glow(G, n, x, y, k) {
  const rr = isqrt(n) >> 2;
  const cx = x >> 8;
  const cy = y >> 8;
  for (let j = cy - rr; j <= cy + rr; j++) {
    if (j < 0 || j >= H) continue;
    const dy = ((j << 8) + 128 - y) >> 6;
    for (let i = cx - rr; i <= cx + rr; i++) {
      if (i < 0 || i >= W) continue;
      const dx = ((i << 8) + 128 - x) >> 6;
      const q = dx * dx + dy * dy;
      if (q >= n) continue;
      const o = j * W + i;
      LO[o] = Math.min(65535, LO[o] + ((G[q] * k) >> 12));
    }
  }
}

// the half grids to the LEDs, along the rows first: each LED takes its own cell's light 3 times and the cell beside
// it once, then the same down the columns as the frame is drawn, so 9, 3, 3 and 1 sixteenths of the four cells round
// it. Each row of cells keeps the LEDs its light reaches, XA to XB, and one with no light is marked and not read
const XO = new Uint16Array(HH * W);
const XH = new Uint16Array(HH * W);
const XR = new Uint8Array(HH + 2);
const XA = new Uint8Array(HH + 2);
const XB = new Uint8Array(HH + 2);
const ZR = new Uint16Array(W);
function widen(st) {
  const G = st.hl;
  const K = st.hh;
  for (let cy = 0; cy < HH; cy++) {
    const r = cy * HW;
    let lo = HW;
    let hi = -1;
    for (let cx = 0; cx < HW; cx++) {
      if ((G[r + cx] | K[r + cx]) !== 0) {
        if (lo === HW) lo = cx;
        hi = cx;
      }
    }
    XR[cy + 1] = hi < 0 ? 0 : 1;
    if (hi < 0) continue;
    XA[cy + 1] = lo > 0 ? 2 * lo - 1 : 0;
    XB[cy + 1] = hi < HW - 1 ? 2 * hi + 2 : W - 1;
    const q = cy * W;
    const c1 = hi < HW - 1 ? hi + 1 : HW - 1;
    for (let cx = lo > 0 ? lo - 1 : 0; cx <= c1; cx++) {
      const a = G[r + cx] * 3;
      const b = K[r + cx] * 3;
      XO[q + 2 * cx] = (a + (cx > 0 ? G[r + cx - 1] : 0)) >> 2;
      XO[q + 2 * cx + 1] = (a + (cx < HW - 1 ? G[r + cx + 1] : 0)) >> 2;
      XH[q + 2 * cx] = (b + (cx > 0 ? K[r + cx - 1] : 0)) >> 2;
      XH[q + 2 * cx + 1] = (b + (cx < HW - 1 ? K[r + cx + 1] : 0)) >> 2;
    }
  }
}

// one LED's gold light d and hot light h to the panel: the faintest light, below FLOOR, comes off each first
// (one of them is over it)
function shine(display, x, y, d, h) {
  d = d > 65535 ? 65535 - FLOOR : d > FLOOR ? d - FLOOR : 0;
  h = h > 65535 ? 65535 - FLOOR : h > FLOOR ? h - FLOOR : 0;
  const r = Math.min(4095, (d * 256 + h * 97) >> 8);
  const g = Math.min(4095, (d * 184 + h * 148) >> 8);
  const b = Math.min(4095, (d * 108 + h * 256) >> 8);
  display.setPixel(x, y, TONE[r], TONE[g], TONE[b]);
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  view(st);
  widen(st);
  LO.fill(0);
  // the core, pushed away from where the visitor hit, and brighter for a while after each hit
  const e12 = lop(st);
  shift(st);
  project(D[0], D[1], 0);
  const boost = 4096 + ((EXPT[Math.min(255, st.tau >> 3)] * 3) >> 1);
  glow(NUC, NQ, S[0], S[1], boost);
  // the visitors: the one that came through, moving off along the disc's axis, and the next one falling in
  const ob = (e12 * 5) >> 2;
  project((ob * cosP(st.ia)) >> 14, (ob * sinP(st.ia)) >> 14, (st.ov * Math.min(st.tau, 8000)) >> 4);
  glow(GAL, GQ, S[0], S[1], 4096);
  const left = st.nxt - st.tau;
  if (left < 2400) {
    project((ob * cosP(st.na)) >> 14, (ob * sinP(st.na)) >> 14, -((st.nv * left) >> 4));
    glow(GAL, GQ, S[0], S[1], 4096);
  }
  // the half grids down the columns, over the glows and the knots; most of the panel is black sky, already clear, so
  // only lit LEDs are written
  const Y = st.yh;
  for (let y = 0; y < H; y++) {
    const ky = y >> 1;
    const ny = y & 1 ? ky + 1 : ky - 1;
    const kr = XR[ky + 1];
    const nr = XR[ny + 1];
    const o = y * W;
    let x0 = W;
    let x1 = -1;
    if (kr) {
      x0 = XA[ky + 1];
      x1 = XB[ky + 1];
    }
    if (nr) {
      x0 = Math.min(x0, XA[ny + 1]);
      x1 = Math.max(x1, XB[ny + 1]);
    }
    const AO = kr ? XO : ZR;
    const AH = kr ? XH : ZR;
    const a = kr ? ky * W : 0;
    const BO = nr ? XO : ZR;
    const BH = nr ? XH : ZR;
    const b = nr ? ny * W : 0;
    for (let x = 0; x < W; x++) {
      let d = LO[o + x];
      let h = Y[o + x];
      if (x >= x0 && x <= x1) {
        d += (AO[a + x] * 3 + BO[b + x]) >> 2;
        h += (AH[a + x] * 3 + BH[b + x]) >> 2;
      }
      if (d > FLOOR || h > FLOOR) shine(display, x, y, d, h);
    }
  }
}
