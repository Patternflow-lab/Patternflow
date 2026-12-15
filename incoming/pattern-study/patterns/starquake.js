// ===== Patternflow pattern =====
// Title:   Starquake
// Family:  magnetosphere
// Idea:    A magnetar turns on a black sky inside its own magnetic field, and only the field lines a starquake has twisted carry current and glow, so every quake throws up a bundle of loops drawn by streams of light that run from one foot to the other, lean as they twist, dim and straighten as the twist drains away, and now and then swell past breaking and blow off the star as an expanding shell that leaves a trapped fireball pulsing with the spin.
// Author:  patternflow-lab
// Date:    2026-12-13
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 451; a dipole field line is r = L sin^2(theta), and only the twisted lines carry the current that lights a magnetar's magnetosphere, after the twisted magnetospheres of Christopher Thompson, Maxim Lyutikov and Shrinivas Kulkarni (2002) and the untwisting current bundles of Andrei Beloborodov (2009); the loops swelling past breaking, the expanding shell and the fireball pulsing with the spin follow the giant flare of SGR 1806-20 on 27 December 2004
// Round:   451
// ===============================
// @matrix 64x128
// @knobs Twist=-1..1, Lean=0..4, Reach=-1..1, Spin=0..1
//
// Knob 1: Twist. How hard each quake shears the field: at -1 the loops stand as plain, faint arches and nothing breaks; at 0 they lean and now and then one winds up past breaking; at 1 they come up wrung into tall S curves that keep winding until they blow off.
// Knob 2: Lean. The angle between the magnetic axis and the spin axis: at 0 the loops wheel round the star like spokes on an axle; at 2 they tumble; at 4 the magnetic poles sweep through the line of sight and the loops open toward you as a flower.
// Knob 3: Reach. Where the quakes strike: at -1 near the magnetic equator, a tight knot of small loops round the star; at 0 loops a third of the panel tall; at 1 near the poles, loops so wide they leave the panel.
// Knob 4: Spin. How fast the star turns: at 0 once in sixteen seconds; at 1 every two seconds, when the light cylinder closes in and the outer loops are torn open into a swept wind.

const W = 64;
const H = 128;
const NPIX = W * H;
const N = 1800; // beads of light
const NB = 6; // current bundles
const NS = 5; // strands a bundle, at most
const NST = NB * NS;
const NQ = 4; // quake flashes
const TICK = 33333; // microseconds a step
const WARM = 1350; // steps run before the first frame: 45 s
const PH = 1048576; // a phase turn
const HALF = PH >> 1;
const RAD = 166886; // a radian in phase
const TWC = 2 * RAD; // the twist past which a bundle swells and breaks
const CX = 32 << 8; // the star, in 256ths of an LED
const CY = 64 << 8;
const RS = 512; // its radius, 2 LEDs
const RS2 = RS * RS;
const FREE = 255;
const FLY = 254;

// sine in Q14, 4096 steps a turn, from a Taylor series in Q24 integers, so the twin builds the same table
const SIN = new Int32Array(4096);
{
  const ONE = 16777216;
  for (let i = 0; i <= 1024; i++) {
    const x = Math.floor((i * 26353590) / 1024);
    const x2 = Math.floor((x * x) / ONE);
    let t = ONE - Math.floor(x2 / 72);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 42);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 20);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 6);
    SIN[i] = Math.floor((Math.floor((x * t) / ONE) + 512) / 1024);
  }
  for (let j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
  for (let j = 1; j < 2048; j++) SIN[2048 + j] = -SIN[j];
}
const sinP = (p) => SIN[(p >> 8) & 4095];
const cosP = (p) => SIN[((p >> 8) + 1024) & 4095];

function isqrt(n) {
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

// where a field line of equatorial radius L LEDs leaves the star: sin^2 of it is RS / L
const TH0 = new Int32Array(128);
for (let q = 0; q < 128; q++) {
  if (q < 3) {
    TH0[q] = PH >> 3;
    continue;
  }
  const target = Math.floor(536870912 / q);
  let i = 0;
  while (i < 1024 && SIN[i] * SIN[i] < target) i++;
  TH0[q] = i << 8;
}
// a bead's step along a line of radius L LEDs, in 65536ths of the line: 0.7 LEDs a step on a line about 2.6 L long
const DUT = new Int32Array(128);
for (let q = 0; q < 128; q++) DUT[q] = Math.floor(17644 / Math.max(6, q));

// the light's colour and brightness by distance from the star in LEDs: white at the star, ice blue, then deep blue and violet far out
const COLR = new Int32Array(64);
const COLG = new Int32Array(64);
const COLB = new Int32Array(64);
const RADW = new Int32Array(64);
{
  const stops = [
    [0, 250, 248, 255],
    [5, 220, 236, 255],
    [12, 150, 200, 255],
    [22, 95, 150, 255],
    [34, 80, 100, 255],
    [48, 110, 80, 250],
    [63, 120, 70, 240],
  ];
  for (let k = 0; k < 64; k++) {
    let s = 0;
    while (stops[s + 1][0] < k) s++;
    const a = stops[s];
    const b = stops[s + 1];
    const t = Math.floor(((k - a[0]) * 256) / (b[0] - a[0]));
    COLR[k] = a[1] + (((b[1] - a[1]) * t) >> 8);
    COLG[k] = a[2] + (((b[2] - a[2]) * t) >> 8);
    COLB[k] = a[3] + (((b[3] - a[3]) * t) >> 8);
    RADW[k] = Math.max(90, 256 - Math.floor((k * 166) / 60));
  }
}
// a round glow by squared distance in 64ths of an LED squared, 5 LEDs out
const GLO = new Int32Array(1600);
for (let d = 0; d < 1600; d++) {
  const q = 1600 - d;
  GLO[d] = (((q * q) >> 10) * q) >> 12;
}
// a hard core an LED and a half across
const CORE = new Int32Array(1600);
for (let d = 0; d < 1600; d++) CORE[d] = d < 100 ? 1024 : d < 220 ? 1024 - Math.floor(((d - 100) * 1024) / 120) : 0;
// light to the LED, 0..4095 to 0..255, straight at first and bending over so a flare does not clip
const TONE = new Uint8Array(4096);
for (let i = 0; i < 4096; i++) TONE[i] = Math.floor((i * 255 * 4496) / (4096 * (i + 400)));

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

function newState() {
  return {
    seed: 1,
    // bundles: 0 off, 1 lit, 2 swelling to break; twist, its hand, which way the beads run, swelling in 256ths, beads wanted and held, middle azimuth, strands, winding up
    bon: new Int32Array(NB),
    btw: new Int32Array(NB),
    bsg: new Int32Array(NB),
    bdir: new Int32Array(NB),
    binf: new Int32Array(NB),
    bwant: new Int32Array(NB),
    bhave: new Int32Array(NB),
    bphi: new Int32Array(NB),
    bns: new Int32Array(NB),
    bgrow: new Int32Array(NB),
    bcap: new Int32Array(NB),
    bage: new Int32Array(NB),
    // strands: equatorial radius in 256ths of an LED, azimuth
    sL: new Int32Array(NST),
    sp: new Int32Array(NST),
    // beads: strand or FREE or FLY; along the line in 65536ths (or x); y when flying; brightness; azimuth jitter (or vx); radius jitter (or vy)
    es: new Uint8Array(N),
    eu: new Int32Array(N),
    ey: new Int32Array(N),
    ew: new Int32Array(N),
    ej: new Int32Array(N),
    ek: new Int32Array(N),
    // quake flashes: field line radius, azimuth, brightness
    qL: new Int32Array(NQ),
    qp: new Int32Array(NQ),
    qb: new Int32Array(NQ),
    flash: 0, // the giant flare at the star
    fb: 0, // the trapped fireball
    fphi: 0,
    beta: 0, // spin phase
    pa: 0, // the slow free precession: the spin axis swings across the sky and nods toward you
    pb: 0,
    qwait: 0,
    cursor: 0,
    k1: 0,
    k2: 8192,
    k3: 0,
    k4: 245,
    tacc: 0,
    init: false,
  };
}

function init(st) {
  st.seed = (rnd32() | 1) >>> 0;
  st.es.fill(FREE);
  st.beta = rndInt(st, 1024) << 10;
  st.pa = rndInt(st, 1024) << 10;
  st.pb = rndInt(st, 1024) << 10;
  st.qwait = 20;
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(16384, Math.floor(kv[1] * 4096)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(0, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// the smallest distance between two azimuths, 0..HALF
function adist(a, b) {
  const d = (a - b) & (PH - 1);
  return d > HALF ? PH - d : d;
}

// a quake twists the field lines rooted in one patch of crust into a new bundle
function quake(st) {
  let b = -1;
  for (let j = 0; j < NB; j++)
    if (!st.bon[j]) {
      b = j;
      break;
    }
  if (b < 0) return;
  // of three places, the one farthest from the bundles already lit
  let best = 0;
  let bestD = -1;
  for (let c = 0; c < 3; c++) {
    const p = rndInt(st, 1024) << 10;
    let d = HALF;
    for (let j = 0; j < NB; j++) if (st.bon[j]) d = Math.min(d, adist(p, st.bphi[j]));
    if (d > bestD) {
      bestD = d;
      best = p;
    }
  }
  const k1 = st.k1 + 4096; // 0..8192
  const k3 = st.k3 + 4096;
  // the twist it gets: a fifth of a radian at -1, 0.8 at 0, 1.4 at 1
  const base = 33000 + Math.floor((k1 * 200000) / 8192);
  let tw = base + ((base * (rndInt(st, 256) - 102)) >> 8);
  // now and then the crust keeps shearing and the bundle winds up past breaking
  const pOver = ((k1 * k1) >> 19) + (k1 > 2048 ? 10 : 0); // in 256ths: 0 at -1, 42 at 0, 138 at 1
  const grow = rndInt(st, 256) < pOver ? 1 : 0;
  if (grow) tw = Math.max(tw, (TWC * 3) >> 2);
  st.bon[b] = 1;
  st.btw[b] = tw;
  st.bsg[b] = rndInt(st, 2) ? 1 : -1;
  st.bdir[b] = rndInt(st, 2) ? 1 : -1;
  st.binf[b] = 256;
  st.bhave[b] = 0;
  st.bwant[b] = 0;
  st.bphi[b] = best;
  st.bgrow[b] = grow;
  st.bage[b] = 0;
  const ns = 3 + rndInt(st, 3);
  st.bns[b] = ns;
  // the loops' sizes by where the quake struck: the smallest 8 LEDs at -1, 19 at 0 and 30 at 1, the rest 3.5 to 6.5 LEDs apart
  // most quakes are small and a few are large, as the crust's are: the loops grow 0.9 to 2.7 times, past 1.5 one quake in seven
  const mag = 176 + Math.floor(12288 / (24 + rndInt(st, 232)));
  const L1 = (((8 << 8) + Math.floor((k3 * 11) / 16) + rndInt(st, 6 << 8)) * mag) >> 8;
  const gap = ((896 + Math.floor((k3 * 3) / 32)) * mag) >> 8;
  let cap = 0;
  for (let k = 0; k < NS; k++) {
    const s = b * NS + k;
    st.sL[s] = Math.min(120 << 8, L1 + k * gap + rndInt(st, 2 << 8));
    st.sp[s] = (best + (rndInt(st, 512) << 8) - (256 << 8)) & (PH - 1);
    // a bead every LED or so along a line about 2.6 L long
    if (k < ns) cap += (st.sL[s] * 5) >> 9;
  }
  st.bcap[b] = cap;
  // a flash at its feet
  let q = 0;
  for (let k = 1; k < NQ; k++) if (st.qb[k] < st.qb[q]) q = k;
  st.qL[q] = st.sL[b * NS];
  st.qp[q] = st.sp[b * NS];
  st.qb[q] = 900;
}

// the rotation from the magnetic frame to the sky, Q14: tilted by Lean about x, turned by the spin, then the spin axis laid
// across the sky, tipped toward you by 10 to 42 degrees and swung 34 degrees either way of level by the precession
const M = new Int32Array(9);
function frame(st) {
  const al = st.k2 << 4; // 0..90 degrees
  const ca = cosP(al);
  const sa = sinP(al);
  const cb = cosP(st.beta);
  const sb = sinP(st.beta);
  const io = 75734 + ((sinP(st.pb) * 46603) >> 14);
  const ci = cosP(io);
  const si = sinP(io);
  const ps = (sinP(st.pa) * 100132) >> 14;
  const cp = cosP(ps);
  const sw = sinP(ps);
  const cbca = (cb * ca) >> 14;
  const cbsa = (cb * sa) >> 14;
  const a0 = -((si * sb) >> 14);
  const a1 = -((si * cbca) >> 14) + ((ci * sa) >> 14);
  const a2 = ((si * cbsa) >> 14) + ((ci * ca) >> 14);
  const b0 = cb;
  const b1 = -((sb * ca) >> 14);
  const b2 = (sb * sa) >> 14;
  M[0] = (cp * a0 - sw * b0) >> 14;
  M[1] = (cp * a1 - sw * b1) >> 14;
  M[2] = (cp * a2 - sw * b2) >> 14;
  M[3] = (sw * a0 + cp * b0) >> 14;
  M[4] = (sw * a1 + cp * b1) >> 14;
  M[5] = (sw * a2 + cp * b2) >> 14;
  M[6] = (ci * sb) >> 14;
  M[7] = ((ci * cbca) >> 14) + ((si * sa) >> 14);
  M[8] = -((ci * cbsa) >> 14) + ((si * ca) >> 14);
}

// where a bead is: on strand s of bundle b, u along it; out: X, Y on the panel in 256ths, Z toward you, r from the star
const P = { x: 0, y: 0, z: 0, r: 0 };
function place(st, b, s, u, jp, jl) {
  const leff = ((st.sL[s] * st.binf[b]) >> 8) + jl;
  const th0 = TH0[Math.min(127, Math.max(0, leff >> 8))];
  const span = HALF - 2 * th0;
  const uu = st.bdir[b] > 0 ? u : 65535 - u;
  const th = th0 + (((uu >> 4) * (span >> 7)) >> 5);
  const s1 = sinP(th);
  const c1 = cosP(th);
  const r = (((leff * s1) >> 14) * s1) >> 14;
  const tw = st.btw[b] >> 2;
  const phi = st.sp[s] + jp + st.bsg[b] * ((tw * ((uu >> 8) - 128)) >> 6);
  const rho = (r * s1) >> 14;
  const mx = (rho * cosP(phi)) >> 14;
  const my = (rho * sinP(phi)) >> 14;
  const mz = (r * c1) >> 14;
  P.x = CX + ((M[0] * mx + M[1] * my + M[2] * mz) >> 14);
  P.y = CY - ((M[3] * mx + M[4] * my + M[5] * mz) >> 14);
  P.z = (M[6] * mx + M[7] * my + M[8] * mz) >> 14;
  P.r = r;
}

// a bead leaves its line and flies straight out from the star across the panel
function launch(st, i, x, y, spd) {
  const dx = x - CX;
  const dy = y - CY;
  const n = Math.max(64, isqrt(dx * dx + dy * dy));
  st.es[i] = FLY;
  st.eu[i] = x;
  st.ey[i] = y;
  st.ej[i] = Math.trunc((dx * spd) / n);
  st.ek[i] = Math.trunc((dy * spd) / n);
}

// the bundle swelled past breaking: its beads blow off as a shell, a flare at the star, and a fireball stays
function snap(st, b) {
  frame(st);
  for (let i = 0; i < N; i++) {
    const s = st.es[i];
    if (s >= FLY || ((s / NS) | 0) !== b) continue;
    place(st, b, s, st.eu[i], st.ej[i], st.ek[i]);
    launch(st, i, P.x, P.y, 200 + rndInt(st, 200));
    st.ew[i] = Math.min(255, st.ew[i] + 80);
  }
  st.bon[b] = 0;
  st.bhave[b] = 0;
  st.flash = 1000;
  st.fb = 1000;
  st.fphi = st.bphi[b];
}

const OPEN = new Uint8Array(NST);

function step(st) {
  // the star turns: 16 s a turn at 0, 2 s at 1
  const per = 480 - ((st.k4 * 420) >> 12);
  st.beta = (st.beta + Math.floor(PH / per)) & (PH - 1);
  // the precession: 97 s and 151 s
  st.pa = (st.pa + 360) & (PH - 1);
  st.pb = (st.pb + 231) & (PH - 1);
  let lit = 0;
  for (let b = 0; b < NB; b++) if (st.bon[b] && st.btw[b] >= RAD >> 3) lit++;
  // quakes: one every few seconds, sooner when fewer than three bundles are lit
  if (lit < 3 && st.qwait > 30 + lit * 30) st.qwait = 30 + lit * 30;
  if (--st.qwait <= 0) {
    quake(st);
    st.qwait = 120 + rndInt(st, 240);
  }
  // bundles: the twist drains away, or winds up and the bundle swells and breaks
  for (let b = 0; b < NB; b++) {
    if (!st.bon[b]) continue;
    st.bage[b]++;
    let tw = st.btw[b];
    tw -= (tw >> 9) + 16;
    if (st.bgrow[b]) tw += Math.floor(TWC / 300);
    if (tw < 0) tw = 0;
    st.btw[b] = tw;
    if (st.bon[b] === 1 && tw > TWC) st.bon[b] = 2;
    if (st.bon[b] === 2) {
      st.binf[b] += 6;
      if (st.binf[b] >= 512) {
        snap(st, b);
        continue;
      }
    } else {
      // twist puffs the loops up a little
      const q = Math.min(256, Math.floor((tw * 256) / TWC));
      st.binf[b] = 256 + ((q * q) >> 10);
    }
    st.bwant[b] = tw < RAD >> 3 ? 0 : st.bcap[b];
    if (st.bwant[b] === 0 && st.bhave[b] === 0) {
      st.bon[b] = 0;
      continue;
    }
    // beads pour out of the first foot
    let emit = 10;
    let scan = 0;
    while (st.bhave[b] < st.bwant[b] && emit > 0 && scan < N) {
      const i = st.cursor;
      st.cursor = st.cursor + 1 >= N ? 0 : st.cursor + 1;
      scan++;
      if (st.es[i] !== FREE) continue;
      st.es[i] = b * NS + rndInt(st, st.bns[b]);
      st.eu[i] = rndInt(st, 2048);
      st.ew[i] = 120 + rndInt(st, 136);
      st.ej[i] = (rndInt(st, 256) - 128) << 6;
      st.ek[i] = rndInt(st, 160) - 80;
      st.bhave[b]++;
      emit--;
    }
  }
  // the light cylinder, where corotating at the spin would outrun light: 127 LEDs out at 16 s a turn, 16 at 2 s; a loop reaching past it is torn open
  const rlc = per * 68;
  let open = 0;
  for (let s = 0; s < NST; s++) {
    const b = (s / NS) | 0;
    OPEN[s] = st.bon[b] && (st.sL[s] * st.binf[b]) >> 8 > rlc ? 1 : 0;
    open |= OPEN[s];
  }
  if (open) frame(st);
  // beads run along their lines and fly when loose
  for (let i = 0; i < N; i++) {
    const s = st.es[i];
    if (s === FREE) continue;
    if (s === FLY) {
      const x = (st.eu[i] += st.ej[i]);
      const y = (st.ey[i] += st.ek[i]);
      st.ew[i] -= (st.ew[i] >> 5) + 2;
      if (st.ew[i] <= 0 || x < -1024 || x > (W + 4) << 8 || y < -1024 || y > (H + 4) << 8) st.es[i] = FREE;
      continue;
    }
    const b = (s / NS) | 0;
    let u = st.eu[i] + DUT[Math.min(127, st.sL[s] >> 8)];
    if (u >= 65536) {
      if (st.bhave[b] > st.bwant[b]) {
        st.es[i] = FREE;
        st.bhave[b]--;
        continue;
      }
      u -= 65536;
      st.es[i] = b * NS + rndInt(st, st.bns[b]);
      st.ej[i] = (rndInt(st, 256) - 128) << 6;
      st.ek[i] = rndInt(st, 160) - 80;
    }
    st.eu[i] = u;
    // on an open line a bead on its way out leaves at the light cylinder as wind
    const s2 = st.es[i];
    if (OPEN[s2] && u < 32768) {
      place(st, b, s2, u, st.ej[i], st.ek[i]);
      if (P.r > rlc) {
        launch(st, i, P.x, P.y, 260);
        st.bhave[b]--;
      }
    }
  }
  for (let q = 0; q < NQ; q++) if (st.qb[q] > 0) st.qb[q] -= (st.qb[q] >> 3) + 4;
  if (st.flash > 0) st.flash -= (st.flash >> 4) + 4;
  if (st.fb > 0) st.fb -= (st.fb >> 8) + 1;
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
    for (let k = 0; k < WARM; k++) step(st);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

const LR = new Uint16Array(NPIX);
const LG = new Uint16Array(NPIX);
const LB = new Uint16Array(NPIX);

// add light c (r, g, b, about 0..1000) at (x, y) in 256ths of an LED, shared by the four LEDs round it
function splat(x, y, cr, cg, cb) {
  const u = x - 128;
  const v = y - 128;
  const ix = u >> 8;
  const iy = v >> 8;
  if (ix < -1 || ix >= W || iy < -1 || iy >= H) return;
  const fx = u & 255;
  const fy = v & 255;
  const w00 = ((256 - fx) * (256 - fy)) >> 8;
  const w10 = (fx * (256 - fy)) >> 8;
  const w01 = ((256 - fx) * fy) >> 8;
  const w11 = (fx * fy) >> 8;
  if (iy >= 0) {
    const o = iy * W + ix;
    if (ix >= 0) {
      LR[o] += (cr * w00) >> 8;
      LG[o] += (cg * w00) >> 8;
      LB[o] += (cb * w00) >> 8;
    }
    if (ix + 1 < W) {
      LR[o + 1] += (cr * w10) >> 8;
      LG[o + 1] += (cg * w10) >> 8;
      LB[o + 1] += (cb * w10) >> 8;
    }
  }
  if (iy + 1 < H) {
    const o = (iy + 1) * W + ix;
    if (ix >= 0) {
      LR[o] += (cr * w01) >> 8;
      LG[o] += (cg * w01) >> 8;
      LB[o] += (cb * w01) >> 8;
    }
    if (ix + 1 < W) {
      LR[o + 1] += (cr * w11) >> 8;
      LG[o + 1] += (cg * w11) >> 8;
      LB[o + 1] += (cb * w11) >> 8;
    }
  }
}

// a round glow from a profile table by squared distance in 64ths of an LED squared, times sz/256: past 256 the glow is smaller
function sprite(T, x, y, rad, b, cr, cg, cb, sz) {
  const x0 = Math.max(0, (x - rad) >> 8);
  const x1 = Math.min(W - 1, (x + rad) >> 8);
  const y0 = Math.max(0, (y - rad) >> 8);
  const y1 = Math.min(H - 1, (y + rad) >> 8);
  for (let yy = y0; yy <= y1; yy++) {
    const dy = (yy * 256 + 128 - y) >> 5;
    for (let xx = x0; xx <= x1; xx++) {
      const dx = (xx * 256 + 128 - x) >> 5;
      const d = ((dx * dx + dy * dy) * sz) >> 8;
      if (d >= 1600) continue;
      const v = (T[d] * b) >> 10;
      const o = yy * W + xx;
      LR[o] += (cr * v) >> 8;
      LG[o] += (cg * v) >> 8;
      LB[o] += (cb * v) >> 8;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  LR.fill(0);
  LG.fill(0);
  LB.fill(0);
  frame(st);
  // each bundle's light: its current, and brighter as it swells to break
  const bb = [0, 0, 0, 0, 0, 0];
  let cur = 0;
  for (let b = 0; b < NB; b++) {
    if (!st.bon[b]) continue;
    const q = Math.min(320, Math.floor((st.btw[b] * 256) / TWC));
    bb[b] = 150 + q + (q >> 1) + (st.bon[b] === 2 ? (st.binf[b] - 256) * 3 : 0);
    cur += q;
  }
  for (let i = 0; i < N; i++) {
    const s = st.es[i];
    if (s === FREE) continue;
    if (s === FLY) {
      const w = st.ew[i] * 3;
      splat(st.eu[i], st.ey[i], (200 * w) >> 8, (225 * w) >> 8, (255 * w) >> 8);
      continue;
    }
    const b = (s / NS) | 0;
    place(st, b, s, st.eu[i], st.ej[i], st.ek[i]);
    if (P.z < 0) {
      const dx = P.x - CX;
      const dy = P.y - CY;
      if (dx * dx + dy * dy < RS2) continue;
    }
    const rk = Math.min(63, P.r >> 8);
    // where every bundle's feet cross in front of the star, each bead gives less
    const ddx = (P.x - CX) >> 4;
    const ddy = (P.y - CY) >> 4;
    const d2 = ddx * ddx + ddy * ddy;
    const gm = d2 >= 12544 ? 256 : 40 + Math.floor((d2 * 216) / 12544);
    const w = (((((st.ew[i] * RADW[rk]) >> 8) * bb[b]) >> 6) * gm) >> 8;
    splat(P.x, P.y, (COLR[rk] * w) >> 8, (COLG[rk] * w) >> 8, (COLB[rk] * w) >> 8);
  }
  // the star: a white core in a pale halo that brightens with the current
  sprite(GLO, CX, CY, 1280, 300 + (cur >> 1), 170, 205, 255, 256);
  sprite(CORE, CX, CY, 512, 1000, 255, 255, 255, 256);
  // quake flashes at the feet of new bundles
  for (let q = 0; q < NQ; q++) {
    if (st.qb[q] <= 0) continue;
    const L = st.qL[q];
    const th0 = TH0[Math.min(127, L >> 8)];
    const s1 = sinP(th0 + 4096);
    const r = (((L * s1) >> 14) * s1) >> 14;
    const rho = (r * s1) >> 14;
    const mx = (rho * cosP(st.qp[q])) >> 14;
    const my = (rho * sinP(st.qp[q])) >> 14;
    const mz = (r * cosP(th0 + 4096)) >> 14;
    const x = CX + ((M[0] * mx + M[1] * my + M[2] * mz) >> 14);
    const y = CY - ((M[3] * mx + M[4] * my + M[5] * mz) >> 14);
    sprite(GLO, x, y, 1280, st.qb[q], 255, 250, 240, 384);
  }
  // the giant flare and the fireball it leaves, brighter on the side toward you
  if (st.flash > 0) sprite(GLO, CX, CY, 2560, st.flash, 230, 240, 255, 64);
  if (st.fb > 0) {
    const r = 5 << 8;
    const mx = (r * cosP(st.fphi)) >> 14;
    const my = (r * sinP(st.fphi)) >> 14;
    const x = CX + ((M[0] * mx + M[1] * my) >> 14);
    const y = CY - ((M[3] * mx + M[4] * my) >> 14);
    const z = (M[6] * mx + M[7] * my) >> 14;
    const vis = Math.max(40, Math.min(256, 148 + (z >> 3)));
    sprite(GLO, x, y, 1600, (st.fb * vis) >> 8, 255, 236, 220, 180);
  }
  // most of the panel is black sky, already clear, so only lit LEDs are written
  for (let y = 0; y < H; y++) {
    const o = y * W;
    for (let x = 0; x < W; x++) {
      if ((LR[o + x] | LG[o + x] | LB[o + x]) === 0) continue;
      const r = Math.min(4095, LR[o + x]);
      const g = Math.min(4095, LG[o + x]);
      const b = Math.min(4095, LB[o + x]);
      display.setPixel(x, y, TONE[r], TONE[g], TONE[b]);
    }
  }
}
