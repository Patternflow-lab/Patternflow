// ===== Patternflow pattern =====
// Title:   Wisps
// Family:  windtorus
// Idea:    A young pulsar's wind runs out invisible until it hits a tilted ring of shock a few LEDs out, and there it lights: knots flicker round the ring, thin arcs of fresh blue-white light peel off it every few seconds and ripple outward through the torus, bright on the side that comes toward us and cooling to violet as they go, while a kinked jet whips out along the spin axis and the knot beside the pulsar now and then flares white and throws a bright blob up the jet.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 466; the inner Crab Nebula as Hubble and Chandra film it, the wisps that leave the termination shock at about half the speed of light (Hester and others, 2002), the jet and torus a magnetised wind makes (Komissarov and Lyubarsky, 2003), the Crab's gamma-ray flares (AGILE and Fermi, 2010), the Doppler boost of a relativistic flow, and the cometary nebulae of fast pulsars such as the Mouse (Gaensler and others, 2004), all from memory
// Round:   466
// ===============================
// @matrix 64x128
// @knobs Kick=0..1, Tilt=0..4, Power=-1..1, Flow=-1..1
//
// Knob 1: Kick. How fast the pulsar runs through the gas round it. At 0 it sits still, as the Crab's nearly does; turned up, the gas
// pushes the torus and the jets back past it into a bow and a tail, as round pulsars that were kicked hard at birth.
// Knob 2: Tilt. The angle between the spin axis and our line of sight.
// Knob 3: Power. The pulsar's spin-down power, which sets how far out the wind stops and how often wisps leave.
// Knob 4: Flow. How fast the shocked wind runs away from the ring, and with it how hard the side coming toward us is boosted.

const W = 64;
const H = 128;
const NPIX = W * H;
const TICK = 16667; // microseconds a step, 60 steps a second
const PRE = 720; // steps run before the first frame, 12 s
const CX8 = 32 * 256; // the pulsar on the panel, in 256ths of an LED
const CY8 = 70 * 256;
const NW = 2048; // particles of shocked wind
const NJ = 512; // particles of the jets
const NWS = 4; // sources of wisps, each its own arc at its own time
const NK = 24; // knots round the shock ring
const LEAN = 182; // the spin axis leans 0.28 radians from the panel's up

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
const COS = (a) => SIN[(a + 1024) & 4095];

// the floor of a square root by bisection, the same steps as the twin's
function isqrt(n) {
  if (n <= 0) return 0;
  let lo = 0;
  let hi = 1;
  while (hi * hi <= n) hi *= 2;
  while (hi - lo > 1) {
    const m = Math.floor((lo + hi) / 2);
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

// Doppler boost, D^3 = (1 - mu)^-3 / gamma^3 with mu = beta cos(angle to us). DOP by mu in 256ths from -256 to 255,
// Q8; GAM, 1 / gamma^3 = (1 - beta^2)^1.5 by beta in 256ths, Q12
const DOP = new Int32Array(512);
for (let j = 0; j < 512; j++) {
  const d = 512 - j;
  DOP[j] = Math.floor(4294967296 / (d * d * d));
}
const GAM = new Int32Array(257);
for (let i = 0; i <= 256; i++) {
  const s = 65536 - i * i;
  GAM[i] = (s * isqrt(s)) >> 12;
}
// fading as the electrons cool, by age in 4-step units: light Q16 by e every 3 s, freshness (the colour) every 4.5 s
const AGEB = new Int32Array(1024);
const AGEC = new Int32Array(1024);
{
  let b = 65535;
  let c = 65535;
  for (let k = 0; k < 1024; k++) {
    AGEB[k] = b;
    AGEC[k] = c >> 8;
    b = Math.floor((b * 63600) / 65536);
    c = Math.floor((c * 64572) / 65536);
  }
}

// the tone: the square root of the light over the light plus a knee, so one cooling wisp still shows and the ring
// does not burn flat
const TONE = new Uint8Array(4096);
for (let i = 0; i < 4096; i++) TONE[i] = Math.floor((240 * isqrt(Math.floor((65536 * i) / (i + 110)))) / 256);
// synchrotron light by freshness: the oldest electrons a dim violet, then indigo, blue, a cyan white, and white
// where they have just crossed the shock
const RR = new Uint8Array(256);
const RG = new Uint8Array(256);
const RB = new Uint8Array(256);
{
  const st = [
    [0, 70, 10, 90],
    [50, 100, 22, 160],
    [110, 72, 60, 235],
    [170, 50, 120, 255],
    [215, 80, 175, 255],
    [245, 165, 225, 255],
    [255, 240, 250, 255],
  ];
  for (let k = 0; k < st.length - 1; k++) {
    const a = st[k][0];
    const b = st[k + 1][0];
    for (let i = a; i <= b; i++) {
      RR[i] = st[k][1] + Math.floor(((st[k + 1][1] - st[k][1]) * (i - a)) / (b - a));
      RG[i] = st[k][2] + Math.floor(((st[k + 1][2] - st[k][2]) * (i - a)) / (b - a));
      RB[i] = st[k][3] + Math.floor(((st[k + 1][3] - st[k][3]) * (i - a)) / (b - a));
    }
  }
}
// the panel shows nothing below 20 on the brightest channel: the least tone each colour needs to reach that
const FL = new Uint8Array(256);
for (let c = 0; c < 256; c++) {
  const m = Math.max(RR[c], RG[c], RB[c]);
  FL[c] = Math.floor((5120 + m - 1) / m);
}
// a particle is a box two LEDs wide centred on it: its share of the nine LEDs round it, for its place in eighths
const KW = new Int32Array(64 * 9);
for (let fy = 0; fy < 8; fy++)
  for (let fx = 0; fx < 8; fx++)
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 3; i++) {
        const ox = Math.max(0, Math.min(fx + 16, i * 8 + 8) - Math.max(fx, i * 8));
        const oy = Math.max(0, Math.min(fy + 16, j * 8 + 8) - Math.max(fy, j * 8));
        KW[(fy * 8 + fx) * 9 + j * 3 + i] = (ox * oy * 9) >> 4;
      }

// the share of a particle drawn sharp: fresh light sharp, old light on a 32 x 64 grid and smoothed back up, by age
// in 4-step units, wind and jets, Q8
const SHW = new Int32Array(128);
const SHV = new Int32Array(128); // a wisp's particles stay sharp longer
const SHJ = new Int32Array(128);
for (let g = 0; g < 128; g++) {
  SHW[g] = g < 4 ? 256 : g >= 20 ? 0 : Math.floor(((20 - g) * 256) / 16);
  SHV[g] = g < 25 ? 256 : g >= 70 ? 0 : Math.floor(((70 - g) * 256) / 45);
  SHJ[g] = g < 40 ? 256 : g >= 110 ? 0 : Math.floor(((110 - g) * 256) / 70);
}

const rnd32 = () => Math.floor(Math.random() * 4294967296) >>> 0;
function next(st) {
  let s = st.seed;
  s = (s ^ (s << 13)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  s = (s ^ (s << 5)) >>> 0;
  st.seed = s;
  return s;
}
const rndInt = (st, n) => ((next(st) >>> 16) * n) >>> 16;
// a draw near a bell curve, standard deviation 4096
function gauss(st) {
  const g = (next(st) >>> 20) + (next(st) >>> 20) + (next(st) >>> 20) + (next(st) >>> 20) - 8190;
  return (g * 1773) >> 10;
}

function newState() {
  return {
    seed: 1,
    // shocked wind: radius from the pulsar in Q12 LEDs (0 when gone), azimuth in the equator, height above it in
    // Q14 radians, weight, age in steps, speed in 128ths
    wr: new Int32Array(NW),
    wa: new Int16Array(NW),
    wz: new Int16Array(NW), // the sine of its latitude, Q14
    wc: new Int16Array(NW), // and the cosine
    ww: new Uint16Array(NW),
    wg: new Uint16Array(NW),
    wv: new Uint8Array(NW),
    wk: new Uint8Array(NW), // 1 for a wisp's particle
    wp: 0,
    // jets: distance along the axis in Q12 LEDs (0 when gone), side, sideways offsets in Q12 LEDs, weight, age, speed
    js: new Int32Array(NJ),
    jd: new Int8Array(NJ),
    jo1: new Int16Array(NJ),
    jo2: new Int16Array(NJ),
    jw: new Uint16Array(NJ),
    jg: new Uint16Array(NJ),
    jv: new Uint8Array(NJ),
    jp: 0,
    // knots on the ring: azimuth in 4096ths of a turn times 16, light, and the light it is heading for
    ka: new Int32Array(NK),
    kb: new Int32Array(NK),
    kt: new Int32Array(NK),
    // the wind's speed against the shock's, (rs / r)^1.5 in Q12, by r in sixteenths of an LED
    qt: new Int32Array(1024),
    qrs: -1,
    k1: 0,
    k2: 8192,
    k3: 0,
    k4: 245,
    // what the knobs make
    rs: 33792, // the shock's radius, Q12 LEDs
    beta: 115, // the shocked wind's speed at the shock, 256ths of light
    vs: 805, // the same in Q12 LEDs a step
    rx: 870, // how far out the torus reaches before its electrons have cooled, in 256ths of the shock's radius
    fj: 77, // the jets' share of the power, 256ths
    zs: 2130, // the torus's spread above and below the equator, as the sine of a latitude, Q14
    kap: 330, // the kink's sideways reach over the distance out, Q12
    tr: 0, // particles a step into the torus and the jets, 256ths
    wsc: 938, // the torus particles' weight for the size of the shock, 1024ths
    wws: 1023, // the wisps' weight for the torus's share of the power, 1024ths
    jr: 0,
    tacc8: 0,
    jacc8: 0,
    // a wisp: steps to the next, steps left, the arc's middle and half width, and its strength
    wt: Int32Array.from({ length: NWS }, (_, q) => 20 + q * 37), // steps until each source's next wisp
    wd: new Int32Array(NWS), // steps of the wisp it is making still to go
    wca: new Int32Array(NWS), // the wisp's arc: its middle, its half-width, particles a step
    wch: new Int32Array(NWS),
    wam: new Int32Array(NWS),
    wzc: new Int32Array(NWS), // and its height
    // the inner knot: light, the light it is heading for, the flare, steps to the next flare
    ik: 600,
    ikt: 600,
    fl: 0,
    fw: 2400,
    // the jet's slow wander, Q14 radians on two axes, and their drift; the kink's phase
    jx: 0,
    jy: 0,
    jvx: 0,
    jvy: 0,
    kp: 0, // the kink's two phases in 16ths of the 4096 to a turn, and their speeds a step, which wander
    kq: 0,
    kpv: 288,
    kqv: 96,
    n: 0,
    tacc: 0,
    cl: new Int32Array(2048),
    ct: new Int32Array(2048),
    cfill: false,
    init: false,
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(0, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(16384, Math.floor(kv[1] * 4096)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// what the knobs make, every step
function setWind(st) {
  st.rs = (33792 * (4096 + ((st.k3 * 1229) >> 12))) >> 12;
  st.beta = 115 + (st.k4 >= 0 ? (st.k4 * 120) >> 12 : (st.k4 * 108) >> 12);
  st.vs = st.beta * 7;
  st.rx = 870 + (st.k4 >= 0 ? (st.k4 * 700) >> 12 : (st.k4 * 300) >> 12);
  st.fj = 77;
  st.zs = 2130;
  st.kap = 330;
  // the same count of particles at any size of the shock: a bigger nebula spreads the same wind thinner
  st.tr = Math.floor((((400 * (256 - st.fj)) >> 8) * 36864) / st.rs);
  st.wsc = (st.rs * 455) >> 14;
  st.wws = ((256 - st.fj) * 1464) >> 8;
  st.jr = (512 * st.fj) >> 8;
  if (st.qrs !== st.rs) {
    st.qrs = st.rs;
    for (let i = 0; i < 1024; i++) {
      const r = i * 256 + 128; // Q12
      let q = Math.floor((st.rs * 4096) / r);
      if (q > 4096) q = 4096;
      st.qt[i] = (q * isqrt(q * 4096)) >> 12;
    }
  }
}

// a particle of the wind at angle a round the ring, weight w, its height z0 plus a spread of zs over 2^zsh
function addWind(st, a, w, kind, z0, zsh) {
  for (let n = 0; n < NW; n++) {
    const i = st.wp;
    st.wp = (st.wp + 1) % NW;
    if (st.wr[i] !== 0) continue;
    st.wr[i] = st.rs + ((st.rs * (rndInt(st, 129) - 64)) >> 11);
    st.wa[i] = a & 4095;
    const z = Math.max(-15000, Math.min(15000, z0 + ((gauss(st) * st.zs) >> zsh)));
    st.wz[i] = z;
    st.wc[i] = isqrt(268435456 - z * z);
    st.ww[i] = w;
    st.wg[i] = 0;
    // a wisp is one wave of compression and keeps together; the steady wind spreads
    st.wv[i] = kind ? 124 + rndInt(st, 9) : 112 + rndInt(st, 33);
    st.wk[i] = kind;
    return;
  }
}

function addJet(st, side, w) {
  for (let n = 0; n < NJ; n++) {
    const i = st.jp;
    st.jp = (st.jp + 1) % NJ;
    if (st.js[i] !== 0) continue;
    st.js[i] = (st.rs * 77) >> 8;
    st.jd[i] = side;
    st.jo1[i] = (gauss(st) * 1700) >> 12;
    st.jo2[i] = (gauss(st) * 1700) >> 12;
    st.jw[i] = w;
    st.jg[i] = 0;
    st.jv[i] = 104 + rndInt(st, 49);
    return;
  }
}

function step(st) {
  // wisps: each source now and then bursts the shock's output into one arc of the ring for a few steps. Four
  // of them at their own times keep the torus as bright as a whole while its arcs come and go
  for (let q = 0; q < NWS; q++) {
    if (st.wd[q] > 0) {
      st.wd[q]--;
      // spread along the arc a particle to each of wam equal parts, strongest in its middle
      const wam = st.wam[q];
      for (let k = 0; k < wam; k++) {
        const u = Math.floor(((2 * k) * 4096 + rndInt(st, 8192)) / (2 * wam)) - 2048;
        const taper = 4096 - ((u * u) >> 10);
        addWind(st, st.wca[q] + ((u * st.wch[q]) >> 11), ((300 + ((1400 * taper) >> 12)) * st.wws) >> 10, 1, st.wzc[q], 14);
      }
    } else {
      st.wt[q]--;
      if (st.wt[q] <= 0) {
        st.wca[q] = rndInt(st, 4096);
        st.wch[q] = 350 + rndInt(st, 650);
        st.wd[q] = 6 + rndInt(st, 8);
        st.wam[q] = 5 + rndInt(st, 6);
        st.wt[q] = ((60 + rndInt(st, 180)) * (4096 - ((st.k3 * 1600) >> 12))) >> 12;
        st.wzc[q] = (gauss(st) * st.zs) >> 12; // a wisp keeps to one latitude of the torus
      }
    }
  }
  // the steady wind into the ring
  st.tacc8 += st.tr;
  while (st.tacc8 >= 256) {
    st.tacc8 -= 256;
    addWind(st, rndInt(st, 4096), ((200 + rndInt(st, 160)) * st.wsc) >> 10, 0, 0, 12);
  }
  // and into the jets, the one toward us a little busier
  st.jacc8 += st.jr;
  while (st.jacc8 >= 256) {
    st.jacc8 -= 256;
    addJet(st, rndInt(st, 256) < 150 ? 1 : -1, 1000 + rndInt(st, 800));
  }
  // the wind runs out, slowing as (rs / r)^1.5
  const rmax = (st.rs * st.rx) >> 8;
  for (let i = 0; i < NW; i++) {
    const r = st.wr[i];
    if (r === 0) continue;
    const ix = r >> 8;
    const g = st.wg[i] + 1;
    if (ix >= 1024 || r >= rmax || g >= 480) {
      st.wr[i] = 0;
      continue;
    }
    const v = (st.vs * st.wv[i] * st.qt[ix]) >> 19;
    st.wr[i] = r + (v > 4 ? v : 4);
    st.wg[i] = g;
  }
  // the jets run out, slowing past one and a half shock radii
  const s0 = (st.rs * 3) >> 1;
  const smax = st.rs * 6;
  for (let i = 0; i < NJ; i++) {
    const s = st.js[i];
    if (s === 0) continue;
    const g = st.jg[i] + 1;
    if (s >= smax || g >= 3000) {
      st.js[i] = 0;
      continue;
    }
    const v = Math.floor((1434 * st.jv[i] * (s0 >> 4)) / (((s0 + s) >> 4) * 128));
    st.js[i] = s + v;
    st.jg[i] = g;
  }
  // the knots on the ring flicker toward new lights
  for (let k = 0; k < NK; k++) {
    if (rndInt(st, 24) === 0) st.kt[k] = rndInt(st, 256) < 70 ? 700 + rndInt(st, 1400) : rndInt(st, 400);
    st.kb[k] += (st.kt[k] - st.kb[k]) >> 3;
    st.ka[k] = (st.ka[k] + rndInt(st, 9) - 4 + 65536) & 65535;
  }
  // the inner knot flickers, and now and then flares
  if (rndInt(st, 12) === 0) st.ikt = 300 + rndInt(st, 900);
  st.ik += (st.ikt - st.ik) >> 3;
  st.fl -= st.fl >> 7;
  st.fw--;
  if (st.fw <= 0) {
    st.fw = 1800 + rndInt(st, 3600);
    st.fl = 30000;
    for (let k = 0; k < 12; k++) addJet(st, 1, 6000 + rndInt(st, 4000));
  }
  // the jet's wander: a slow drift on two axes, pulled back toward the axis
  st.jvx += ((gauss(st) * 8) >> 12) - ((st.jx + 1024) >> 11);
  st.jvy += ((gauss(st) * 8) >> 12) - ((st.jy + 1024) >> 11);
  st.jvx -= (st.jvx + 128) >> 8;
  st.jvy -= (st.jvy + 128) >> 8;
  st.jx = Math.max(-4096, Math.min(4096, st.jx + ((st.jvx + 16) >> 5)));
  st.jy = Math.max(-4096, Math.min(4096, st.jy + ((st.jvy + 16) >> 5)));
  // the kink's phases run at speeds that wander, so its shapes do not come round again
  st.kpv = Math.max(192, Math.min(384, st.kpv + rndInt(st, 9) - 4));
  st.kqv = Math.max(48, Math.min(160, st.kqv + rndInt(st, 9) - 4));
  st.kp = (st.kp + st.kpv) & 65535;
  st.kq = (st.kq + st.kqv) & 65535;
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  setWind(st);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    st.seed = (rnd32() | 1) >>> 0;
    for (let k = 0; k < NK; k++) {
      st.ka[k] = Math.floor((k * 65536) / NK) + rndInt(st, 1024);
      st.kb[k] = rndInt(st, 600);
      st.kt[k] = st.kb[k];
    }
    for (let k = 0; k < PRE; k++) {
      step(st);
      st.n = (st.n + 1) % 262144;
    }
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
    st.n = (st.n + 1) % 262144;
  }
}

const CROW = new Uint8Array(64); // which rows of the coarse grid hold light
let YLO = 0; // and the rows of LEDs the sharp light reached this frame
let YHI = -1;
const RL = new Int32Array(34); // one row of the coarse grid mixed for the LEDs, with an empty cell each end
const RT = new Int32Array(34);
const LL = new Int32Array(NPIX); // light
const LT = new Int32Array(NPIX); // light times freshness
// the same on 32 x 64 cells of 2 x 2 LEDs, kept in the state from frame to frame
let CL = null;
let CT = null;

function splat(X8, Y8, l, c) {
  const cx = (X8 >> 8) - 1;
  const cy = (Y8 >> 8) - 1;
  if (cx < -2 || cx > W || cy < -2 || cy > H) return;
  if (cy < YLO) YLO = cy < 0 ? 0 : cy;
  if (cy + 2 > YHI) YHI = cy + 2 >= H ? H - 1 : cy + 2;
  const kb = (((Y8 >> 5) & 7) * 8 + ((X8 >> 5) & 7)) * 9;
  for (let jy = 0; jy < 3; jy++) {
    const y = cy + jy;
    if (y < 0 || y >= H) continue;
    for (let jx = 0; jx < 3; jx++) {
      const x = cx + jx;
      if (x < 0 || x >= W) continue;
      const e = (l * KW[kb + jy * 3 + jx]) >> 8;
      if (e === 0) continue;
      LL[y * W + x] += e;
      LT[y * W + x] += e * c;
    }
  }
}

// a particle on the coarse grid: X8, Y8 in 256ths of an LED, the box two cells wide
function splatC(X8, Y8, l, c) {
  // the particle between the four cells round it, bilinear: cell cx's middle is at 512 cx + 256
  const gx = X8 - 256;
  const gy = Y8 - 256;
  const cx = gx >> 9;
  const cy = gy >> 9;
  if (cx < -1 || cx > 31 || cy < -1 || cy > 63) return;
  const fx = (gx >> 5) & 15;
  const fy = (gy >> 5) & 15;
  for (let j = 0; j < 2; j++) {
    const y = cy + j;
    if (y < 0 || y >= 64) continue;
    CROW[y] = 1;
    const ly = (l * (j === 0 ? 16 - fy : fy)) >> 4;
    for (let i = 0; i < 2; i++) {
      const x = cx + i;
      if (x < 0 || x >= 32) continue;
      const e = (ly * (i === 0 ? 16 - fx : fx)) >> 4;
      CL[y * 32 + x] += e;
      CT[y * 32 + x] += e * c;
    }
  }
}

// both: the sharp share on the LEDs, the rest on the coarse grid
function put(X8, Y8, l, c, sh) {
  const f = (l * sh) >> 8;
  if (f > 0) splat(X8, Y8, f, c);
  if (l - f > 0) splatC(X8, Y8, l - f, c);
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  LL.fill(0);
  LT.fill(0);
  CL = st.cl;
  CT = st.ct;
  // the coarse grid keeps three quarters of what it held, so its old light is an average over the last frames and
  // the grain of single particles smooths out; it holds four frames' worth, and goes down to nothing
  CROW.fill(0);
  if (st.cfill) {
    for (let y = 0; y < 64; y++) {
      let any = 0;
      for (let i = y * 32; i < y * 32 + 32; i++) {
        CL[i] -= (CL[i] + 3) >> 2;
        CT[i] -= (CT[i] + 3) >> 2;
        any |= CL[i];
      }
      CROW[y] = any !== 0 ? 1 : 0;
    }
  }
  YLO = H;
  YHI = -1;
  // the view: the axis at angle th to us, leaning LEAN on the panel. e1 lies in the sky across the axis, e2 in the
  // equator half toward us, n along the axis; their sky parts in Q14
  const th = 228 + ((st.k2 * 773) >> 14);
  const ct = COS(th);
  const sn = SIN[th];
  const cl = COS(LEAN);
  const sl = SIN[LEAN];
  const e1x = cl;
  const e1y = sl;
  const e2x = (-sl * ct) >> 14;
  const e2y = (cl * ct) >> 14;
  const nx = (-sl * sn) >> 14;
  const ny = (cl * sn) >> 14;
  const gs = GAM[st.beta];
  // a pulsar that moves sits higher, so its tail has room below
  const cy8 = CY8 - ((st.k1 * 3584) >> 12);
  // the wind
  for (let i = 0; i < NW; i++) {
    const r = st.wr[i];
    if (r === 0) continue;
    const a = st.wa[i];
    const ca = COS(a);
    const sa = SIN[a];
    const r8 = r >> 4; // Q8
    // on a sphere of radius r: round the axis by the cosine of its latitude, along it by the sine
    const rc = (r8 * st.wc[i]) >> 14;
    const h8 = (r8 * st.wz[i]) >> 14;
    const px = (ca * e1x + sa * e2x) >> 14;
    const py = (ca * e1y + sa * e2y) >> 14;
    // a moving pulsar's gas squeezes its tail: across the tail the wind closes in as it ages, to 0.4 at full kick
    const wsq = 4096 - ((st.k1 * (st.wg[i] < 256 ? st.wg[i] : 256) * 154) >> 16);
    const X8 = CX8 + (((((rc * px) >> 14) + ((h8 * nx) >> 14)) * wsq) >> 12);
    const wg0 = st.wg[i];
    const Y8 = cy8 - ((rc * py) >> 14) - ((h8 * ny) >> 14) + ((((wg0 * wg0) >> 8) * st.k1) >> 6);
    // toward us: -sin(a) sin(th); speed beta (rs / r)^1.5
    const q = st.qt[r >> 8];
    const b = (st.beta * q) >> 12;
    const mu = (-b * ((sa * sn) >> 14)) >> 14;
    const dop = (DOP[256 + mu] * GAM[b]) >> 12;
    const g = st.wg[i] >> 2;
    const l = (((st.ww[i] * AGEB[g]) >> 16) * dop) >> 8;
    let c = AGEC[g] + (mu >> 2);
    c = c < 0 ? 0 : c > 255 ? 255 : c;
    put(X8, Y8, l, c, g > 127 ? 0 : st.wk[i] ? SHV[g] : SHW[g]);
  }
  // the knots on the ring
  const rs8 = st.rs >> 4;
  for (let k = 0; k < NK; k++) {
    const a = st.ka[k] >> 4;
    const ca = COS(a);
    const sa = SIN[a];
    const px = (ca * e1x + sa * e2x) >> 14;
    const py = (ca * e1y + sa * e2y) >> 14;
    const mu = (-st.beta * ((sa * sn) >> 14)) >> 14;
    const dop = (DOP[256 + mu] * gs) >> 12;
    splat(CX8 + ((rs8 * px) >> 14), cy8 - ((rs8 * py) >> 14), (st.kb[k] * dop) >> 8, 235);
  }
  // the shock itself, a thin ring brightest on the side that comes toward us
  for (let k = 0; k < 128; k++) {
    const a = k * 32 + (st.n & 31);
    const ca = COS(a);
    const sa = SIN[a];
    const px = (ca * e1x + sa * e2x) >> 14;
    const py = (ca * e1y + sa * e2y) >> 14;
    const mu = (-st.beta * ((sa * sn) >> 14)) >> 14;
    const dop = (DOP[256 + mu] * gs) >> 12;
    splat(CX8 + ((rs8 * px) >> 14), cy8 - ((rs8 * py) >> 14), (260 * dop) >> 8, 225);
  }
  // the jets, kinked: each point sits off the axis by the kink's reach at its distance, turning as it goes out
  const mj = (ct * 128) >> 14; // beta 1/2 along the axis toward us, 256ths
  const dj1 = (DOP[256 + mj] * GAM[128]) >> 12;
  const dj2 = (DOP[256 - mj] * GAM[128]) >> 12;
  const kp = st.kp >> 4;
  const kq2 = st.kq >> 4;
  const kq = Math.floor(16777216 / (st.rs * 3)); // the kink's wavenumber, 4096ths of a turn per Q12 LED, times 4096
  for (let i = 0; i < NJ; i++) {
    const s = st.js[i];
    if (s === 0) continue;
    const side = st.jd[i];
    const ps = (s * kq) >> 12;
    const ph = (ps - kp + (side > 0 ? 0 : 1700)) & 4095;
    const ph2 = ((ps * 3) >> 3) - kq2 + (side > 0 ? 0 : 900);
    const amp = (((((s >> 4) * st.kap) >> 12) * (10240 + ((6144 * SIN[ph2 & 4095]) >> 14))) >> 14); // Q8 LEDs
    const grow = 256 + ((s >> 4) >> 6);
    const o1 = ((amp * COS(ph)) >> 14) + ((st.jo1[i] * grow) >> 12) + (((s >> 4) * st.jx) >> 14);
    const o2 = ((amp * SIN[ph]) >> 14) + ((st.jo2[i] * grow) >> 12) + (((s >> 4) * st.jy) >> 14);
    const s8 = (s >> 4) * side;
    const X8 = CX8 + ((s8 * nx) >> 14) + ((o1 * e1x) >> 14) + ((o2 * e2x) >> 14);
    const jg0 = st.jg[i];
    const Y8 = ((((jg0 * jg0) >> 8) * st.k1) >> 6) + cy8 - ((s8 * ny) >> 14) - ((o1 * e1y) >> 14) - ((o2 * e2y) >> 14);
    const g = st.jg[i] >> 2;
    const l = (((st.jw[i] * AGEB[g]) >> 16) * (side > 0 ? dj1 : dj2)) >> 8;
    put(X8, Y8, l, AGEC[g], g > 127 ? 0 : SHJ[g]);
  }
  // the inner knot, a short bar across the axis a quarter of the shock out toward the jet
  const ik8 = (st.rs >> 4) >> 2;
  const kx = CX8 + ((ik8 * nx) >> 14);
  const ky = cy8 - ((ik8 * ny) >> 14);
  const il = st.ik + st.fl;
  const ic = 220 + ((st.fl >> 9) > 35 ? 35 : st.fl >> 9);
  splat(kx - (e1x >> 7), ky + (e1y >> 7), il, ic);
  splat(kx + (e1x >> 7), ky - (e1y >> 7), il, ic);
  // the pulsar
  splat(CX8, cy8, 6000, 255);
  // the first frame fills the grid as if it had been held for long
  if (!st.cfill) {
    st.cfill = true;
    for (let i = 0; i < 2048; i++) {
      CL[i] *= 4;
      CT[i] *= 4;
    }
  }
  // the coarse grid back onto the LEDs, each LED from the four cells round it, 3/4 and 1/4 a side, and a cell's
  // four frames of light spread over its four LEDs: a sixteenth for the weights, a sixteenth for those
  for (let y = 0; y < H; y++) {
    const ya = (y - 1) >> 1;
    // a row with no light of either kind is dark
    if (!(ya >= 0 && CROW[ya]) && !(ya + 1 < 64 && CROW[ya + 1]) && (y < YLO || y > YHI)) continue;
    const wa = y & 1 ? 3 : 1; // the weight of cell row ya; row ya + 1 has 4 - wa
    // the two cell rows mixed into one, a cell of nothing at each end
    const r0 = ya >= 0 ? ya * 32 : -1;
    const r1 = ya + 1 < 64 ? (ya + 1) * 32 : -1;
    for (let cx = 0; cx < 32; cx++) {
      RL[cx + 1] = (r0 >= 0 ? CL[r0 + cx] * wa : 0) + (r1 >= 0 ? CL[r1 + cx] * (4 - wa) : 0);
      RT[cx + 1] = (r0 >= 0 ? CT[r0 + cx] * wa : 0) + (r1 >= 0 ? CT[r1 + cx] * (4 - wa) : 0);
    }
    // then along the row: LED x takes cell (x - 1) >> 1 by 3 or 1 and the next by the rest, and goes through
    // the tone and the ramp at once
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const i = (x + 1) >> 1;
      const ua = x & 1 ? 3 : 1;
      let v = LL[p];
      let tt = LT[p];
      const l = RL[i] * ua + RL[i + 1] * (4 - ua);
      if (l !== 0) {
        v += l >> 8;
        tt += (RT[i] * ua + RT[i + 1] * (4 - ua)) >> 8;
      }
      if (v <= 0) continue;
      const t0 = TONE[v >= 16380 ? 4095 : v >> 2];
      if (t0 < 8) continue;
      const c = Math.min(255, Math.floor(tt / v));
      const fl = FL[c];
      if (t0 < fl >> 1) continue;
      const t = t0 < fl ? fl : t0;
      display.setPixel(x, y, (RR[c] * t) >> 8, (RG[c] * t) >> 8, (RB[c] * t) >> 8);
    }
  }
}
