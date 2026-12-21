// ===== Patternflow pattern =====
// Title:   Apocentre
// Family:  phasewrap
// Idea:    A small galaxy falls straight through the middle of a giant elliptical and is torn apart as it passes, and its stars, swinging back and forth through the core on long radial orbits, bunch up wherever they turn back: sharp arcs of starlight stand on alternate sides of the core, the outer ones creeping outward while new ones rise from inside, finer and more numerous the longer they wrap, until the next small galaxy drops in from the edge of the panel.
// Author:  patternflow-lab
// Date:    2026-12-13
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 462; the shell galaxies David Malin and David Carter found by unsharp masking (1980) and the phase wrapping of radial debris that Peter Quinn showed makes them (1984), from memory
// Round:   462
// ===============================
// @matrix 64x128
// @knobs Tear=-1..1, Fan=0..4, Swing=0..1, Nucleus=0..1
//
// Knob 1: Tear. How wide a spread of energies the small galaxy's stars leave with: at -1 they stay close to its own orbit and a few thick shells stand near the edge of the panel; at 0 the shells reach a third of the way in; at 1 the debris runs from the core to the edge and the shells crowd into a fine comb.
// Knob 2: Fan. How wide a cone the debris leaves in, from a narrow beam at 0, where each shell is a short bar across the axis, to almost half the sky at 4, where the shells become wide crescents that nearly close into rings.
// Knob 3: Swing. How far the small galaxy misses the core: at 0 it falls straight through and the shells stand on one axis; turned up, the orbits open into thin loops that turn as they wrap, and the shells shear into the overlapping rings and loops of a rosette.
// Knob 4: Nucleus. How much of the small galaxy survives its first pass: at 0 it is torn apart at once; turned up, a bright heart keeps swinging through the core on a shrinking orbit and sheds a fresh spray of stars at every pass.

const W = 64;
const H = 128;
const CX8 = 8064; // the core, at LED 31.5, 63.5, in 256ths of an LED
const CY8 = 16256;
const P = 2048; // bundles of stars torn from the small galaxies
const TICK = 16667; // microseconds a step, 60 steps a second
const PRE = 9000; // steps run before the first frame, 150 seconds
const AMAXQ = 960; // the farthest a bundle turns back, 60 LEDs, in sixteenths of an LED
const ADW = 1248; // where a new small galaxy starts its fall, 78 LEDs out
const NWT = 1280;
const QUARTER = 1073741824; // a quarter turn of phase
const GAIN = 3800;
const NKL = 1700;
const NA = 64; // the light is gathered on a polar grid: 64 ways round the core
const NRB = 148; // and 148 steps out from it, each half an LED
const EMAX = (NRB - 2) * 256;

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
// the angle whose tangent is i / 1024, for i up to 1024, in 65536ths of a turn, read off the sine table
const ATN = new Uint16Array(1025);
{
  let a = 0;
  for (let i = 0; i <= 1024; i++) {
    while (a < 512 && SIN[a] * 1024 < i * COS(a)) a++;
    ATN[i] = a * 16;
  }
}
// the angle of a point, in 65536ths of a turn
function atan2i(y, x) {
  const ax = x < 0 ? -x : x;
  const ay = y < 0 ? -y : y;
  if (ax === 0 && ay === 0) return 0;
  let a = ay <= ax ? ATN[((ay * 1024) / ax) | 0] : 16384 - ATN[((ax * 1024) / ay) | 0];
  if (x < 0) a = 32768 - a;
  if (y < 0) a = 65536 - a;
  return a & 65535;
}

// the floor of a square root; exact below 2^52, and the twin's integer root gives the same
const isqrt = (n) => (n > 0 ? Math.floor(Math.sqrt(n)) : 0);

// how far a bundle's phase turns in a step for each amplitude in sixteenths of an LED, in 2^32 of a turn: a radial
// orbit in a cored logarithmic potential, flat rotation speed 18 LEDs a second and a core of 3 LEDs, whose period
// is close to sqrt((5.01 A)^2 + (2 pi 3)^2) / 18 seconds, so wider orbits take longer and the debris wraps
const WT = new Uint32Array(NWT);
for (let a = 0; a < NWT; a++) {
  const s = isqrt((501 * a) * (501 * a) + 30159 * 30159);
  WT[a] = Math.floor(2061584302080 / s);
}

// each LED's place on the polar grid, packed: the cell in and out of which it reads (14 bits), how far it sits
// toward the next cell out (8 bits) and toward the next way round (8 bits), and whether that next way is the first
const LP = new Uint32Array(W * H);
// how far out along each way any LED reads, in cells; past it the sum is never looked at
const KN = new Int32Array(NA);
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const dx = 2 * x - 63;
    const dy = 2 * y - 127;
    const pa = atan2i(dy, dx) >> 2;
    let pr = isqrt((dx * dx + dy * dy) * 65536) - 128;
    if (pr < 0) pr = 0;
    LP[y * W + x] = ((pa >> 8) * NRB + (pr >> 8)) | ((pr & 255) << 14) | ((pa & 255) << 22) | (pa >> 8 === 63 ? 1 << 30 : 0);
    const k = (pr >> 8) + 2;
    if (k > KN[pa >> 8]) KN[pa >> 8] = k;
    if (k > KN[((pa >> 8) + 1) & 63]) KN[((pa >> 8) + 1) & 63] = k;
  }

// a bundle's light by its age, in 64-step ticks: rising over its first 20 seconds, so the thick first shell of a new
// small galaxy does not cover the older ones, full until its first minute is out, then down to under a third by five
const LUM = new Int32Array(512);
for (let i = 0; i < 512; i++) LUM[i] = Math.min(96 + i * 8, 256, Math.max(77, 320 - ((i * 233) >> 8)));
// half the spread of phase inside a bundle by its age, in steps of the sine table: it grows as its stars, a little
// apart in energy, drift apart along their orbit
const DLS = new Int32Array(512);
const DLC = new Int32Array(512);
for (let i = 0; i < 512; i++) {
  const d = Math.min(521, 81 + ((i * 978) >> 10));
  DLS[i] = SIN[d];
  DLC[i] = 16384 - COS(d);
}
// where the samples of a bundle's arc sit across it, in steps of the sine table, for 1 to 16 samples
const DOFF = new Int32Array(17 * 16);
for (let n = 1; n <= 16; n++) for (let k = 0; k < n; k++) DOFF[n * 16 + k] = ((65 * (2 * k + 1 - n)) / n) | 0;
// a bundle's light a step out of the grid, by the length of its stretch in sixteenths of an LED: spread over the
// stretch and dimmed again by it, so the bundles falling through fade and the ones turning back stand out
const KL = new Uint32Array(NKL);
for (let j = 0; j < NKL; j++) {
  const lc = j * 16 + 8;
  KL[j] = Math.floor((GAIN * 16777216) / (lc * (lc > 256 ? lc : 256)));
}
// and by its distance out in eighths of an LED, since round the core it spreads over a width that grows with r
const IR = new Uint16Array(512);
for (let k = 0; k < 512; k++) {
  const rc = k * 32 + 16;
  IR[k] = Math.floor(16777216 / (rc > 512 ? rc : 512));
}
// the tone: light over the floor to a level, then a ramp of one old starlight from grey-brown to pale gold
const TONE = new Uint8Array(4096);
for (let i = 0; i < 4096; i++) TONE[i] = Math.floor((255 * i) / (i + 700));
const PR = new Uint8Array(256);
const PG = new Uint8Array(256);
const PB = new Uint8Array(256);
{
  const st = [
    [0, 0, 0, 0],
    [30, 44, 32, 20],
    [90, 112, 88, 56],
    [160, 176, 148, 102],
    [220, 208, 192, 150],
    [255, 218, 208, 176],
  ];
  for (let k = 0; k < st.length - 1; k++) {
    const a = st[k];
    const b = st[k + 1];
    for (let t = a[0]; t <= b[0]; t++) {
      const f = Math.floor(((t - a[0]) * 256) / (b[0] - a[0]));
      PR[t] = a[1] + (((b[1] - a[1]) * f) >> 8);
      PG[t] = a[2] + (((b[2] - a[2]) * f) >> 8);
      PB[t] = a[3] + (((b[3] - a[3]) * f) >> 8);
    }
  }
}
// the floor the debris has to rise over, by the step out of the grid, higher near the middle where the elliptical's
// glare would hide it
const FLR = new Int32Array(NRB);
for (let k = 0; k < NRB; k++) FLR[k] = 1625 + Math.floor(100000 / (k + 8));
// and the elliptical's own small bright core
const HOST = new Int32Array(W * H);
let HY0 = H; // the rows the core's glow reaches
let HY1 = -1;
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const dx = 2 * x - 63;
    const dy = 2 * y - 127;
    const r4 = dx * dx + dy * dy;
    const den = 256 + Math.floor((r4 * 256) / 25);
    const host = Math.floor((Math.floor((5625 * 256) / den) * 256) / den);
    HOST[y * W + x] = host;
    if (host > 0) {
      if (y < HY0) HY0 = y;
      if (y > HY1) HY1 = y;
    }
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
    q: new Uint16Array(P), // where in the spread of energies a bundle sits, 0 the outermost
    u: new Int16Array(P), // its way out of the axis, in units of the fan, standard deviation 4096
    ax: new Uint16Array(P), // the axis it left along, in 65536ths of a turn
    tp: new Uint16Array(P), // the farthest its small galaxy's stars turn back, in sixteenths of an LED
    th: new Uint32Array(P), // its phase on its orbit: the far turning point at 0, the core at a quarter
    ps: new Int32Array(P), // how far its orbit has turned, in 2^32 of a turn
    s0: new Int16Array(P), // a little turning of its own, from a small miss
    born: new Int32Array(P).fill(-1), // the step it was torn off, -1 for none yet
    // for each phase, how far out a bundle stands as a share of its amplitude and how far its way is turned from the
    // axis, which the Swing sets; built again when the Swing moves
    rt: new Uint16Array(4096),
    phi: new Uint16Array(4096),
    k3t: -1,
    nxt: 0,
    n: 0, // steps so far
    // the small galaxy now falling, if any (dl): amplitude in sixteenths of an LED, phase, axis, passes so far
    dl: 0,
    dA: ADW,
    dth: 0,
    dax: 0,
    dtp: AMAXQ, // its size, its cone, its mass and its turning, which each bundle torn from it keeps
    dfan: 4096,
    dms: 4096,
    dps: 0,
    pass: 0,
    wait: 0,
    k1: 0,
    k2: 8192,
    k3: 0,
    k4: 245,
    tacc: 0,
    init: false,
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(16384, Math.floor(kv[1] * 4096)));
  st.k3 = Math.max(0, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(0, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// the spread of energies, in sixteenths of an LED of amplitude
const spreadOf = (st) => 416 + ((288 * st.k1) >> 12);

// a burst of bundles torn off as the small galaxy passes the core, leaving along its way with its phase
function burst(st, count) {
  for (let j = 0; j < count; j++) {
    const i = st.nxt;
    st.nxt = st.nxt + 1 === P ? 0 : st.nxt + 1;
    st.q[i] = next(st) >>> 16;
    st.u[i] = (gauss(st) * st.dfan) >> 12;
    st.s0[i] = ((gauss(st) * 197) >> 12) + st.dps;
    st.ax[i] = st.dax;
    st.tp[i] = st.dtp;
    st.th[i] = st.dth;
    st.ps[i] = 0;
    st.born[i] = st.n;
  }
}

// a new small galaxy at the far end of an axis within 30 degrees of the panel's long way, from above or below
function newDwarf(st) {
  const side = next(st) >>> 31 ? 16384 : 49152;
  st.dax = (side + rndInt(st, 10923) - 5461) & 65535;
  // each small galaxy its own size, its own cone, its own mass, and its own slow turning, a degree or a few each
  // orbit, as debris turns in an elliptical that is not quite round, so no two leave the same shells
  st.dtp = AMAXQ - rndInt(st, 193);
  st.dfan = 2867 + rndInt(st, 2459);
  st.dms = 2048 + rndInt(st, 4097);
  st.dps = (200 + rndInt(st, 500)) * (next(st) >>> 31 ? 1 : -1);
  st.dA = ADW;
  st.dth = 0;
  st.dl = 1;
  st.pass = 0;
  // the next one waits on this one's light: about 33 seconds for an average galaxy, longer after a heavy, small or
  // narrow one, whose shells shine brighter, so the sky holds about the same light from one quarter hour to the next
  const lt = 3084 + (((AMAXQ - st.dtp) * 2885) >> 8);
  const lf = 4446 - (((st.dfan - 2867) * 1255) >> 12);
  st.wait = (((((st.dms * lt) >> 12) * lf) >> 12) * 1980) >> 12;
}

// the small galaxy and its heart: one step down its orbit, and a burst at each pass through the core
function stepDwarf(st) {
  st.wait--;
  if (st.wait <= 0) newDwarf(st);
  if (!st.dl) return;
  const old = st.dth;
  st.dth = (st.dth + WT[st.dA]) >>> 0;
  if (((old - QUARTER) >>> 31) !== ((st.dth - QUARTER) >>> 31)) {
    const k4 = st.k4;
    const share = st.pass === 0 ? 1024 - ((614 * k4) >> 12) : (246 * k4) >> 12;
    burst(st, (((P * share) >> 12) * st.dms) >> 12);
    st.pass++;
    st.dA = (st.dA * 13107) >> 14;
    if ((st.pass === 1 && k4 < 205) || st.pass > 6) st.dl = 0;
  }
}

// every bundle one step along its orbit
function stepBundles(st) {
  const S = spreadOf(st);
  const RS = (10486 * st.k3) >> 12;
  for (let i = 0; i < P; i++) {
    if (st.born[i] < 0) continue;
    const w = WT[st.tp[i] - ((S * st.q[i]) >> 16)];
    st.th[i] = (st.th[i] + w) >>> 0;
    st.ps[i] = (st.ps[i] + (((w >>> 8) * (RS + st.s0[i])) >> 8)) | 0;
  }
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    st.seed = (rnd32() | 1) >>> 0;
    // two and a half minutes before the first frame: the small galaxies step by step, and every bundle's phase,
    // which only adds a fixed amount a step while the knobs hold, in one go at the end
    st.wait = 1;
    for (let k = 0; k < PRE; k++) {
      stepDwarf(st);
      st.n++;
    }
    const S = spreadOf(st);
    const RS = (10486 * st.k3) >> 12;
    for (let i = 0; i < P; i++) {
      if (st.born[i] < 0) continue;
      const m = PRE - 1 - st.born[i];
      const w = WT[st.tp[i] - ((S * st.q[i]) >> 16)];
      st.th[i] = (st.th[i] + Math.imul(w, m)) >>> 0;
      st.ps[i] = (st.ps[i] + Math.imul(((w >>> 8) * (RS + st.s0[i])) >> 8, m)) | 0;
    }
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    stepBundles(st);
    stepDwarf(st);
    st.n++;
  }
}

const LF = new Uint32Array(W * H); // the small galaxy's own light at each LED
const G = new Int32Array(NA * NRB); // the debris's light on the polar grid, as steps up and down
const GV = new Uint16Array(NA * NRB); // and the sums less the floor, as the LEDs read them

// a point of light on the LEDs, its place in 256ths of an LED, shared among the four nearest
function dot(X, Y, l) {
  const ix = X >> 8;
  const iy = Y >> 8;
  if (ix < -1 || iy < -1 || ix >= W || iy >= H) return;
  const fx = X & 255;
  const fy = Y & 255;
  const a = (l * (256 - fx)) >> 8;
  const b = l - a;
  const l00 = (a * (256 - fy)) >> 8;
  const l01 = (b * (256 - fy)) >> 8;
  const l10 = a - l00;
  const l11 = b - l01;
  if (iy >= 0) {
    const o = iy * W + ix;
    if (ix >= 0) LF[o] += l00;
    if (ix + 1 < W) LF[o + 1] += l01;
  }
  if (iy + 1 < H) {
    const o = (iy + 1) * W + ix;
    if (ix >= 0) LF[o] += l10;
    if (ix + 1 < W) LF[o + 1] += l11;
  }
}

// a stretch of light along one way round the grid, from S to E in 256ths of a step out, as steps up and down that
// the sum outward turns into the stretch
function streak(base, q, is, fs, ie, fe) {
  const d0 = (q * (256 - fs)) >> 8;
  G[base + is] += d0;
  G[base + is + 1] += q - d0;
  const e0 = (q * (256 - fe)) >> 8;
  G[base + ie] -= e0;
  G[base + ie + 1] -= q - e0;
}

function shape(st) {
  if (st.k3t === st.k3) return;
  st.k3t = st.k3;
  for (let t = 0; t < 4096; t++) {
    const c = COS(t);
    const ky = (st.k3 * SIN[t]) >> 13;
    st.phi[t] = atan2i(ky, c);
    st.rt[t] = isqrt(c * c + ky * ky);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  shape(st);
  G.fill(0);
  const S = spreadOf(st);
  const fanT = 834 + ((1669 * st.k2) >> 12);
  for (let i = 0; i < P; i++) {
    if (st.born[i] < 0) continue;
    const A8 = (st.tp[i] - ((S * st.q[i]) >> 16)) << 4;
    const ti = st.th[i] >>> 20;
    // the phase runs from the far turning point: the bundle stands A cos out along its axis and b sin across it
    const r8 = (A8 * st.rt[ti]) >> 14;
    const s = SIN[ti];
    const age = st.n - st.born[i];
    const ai = age >> 6 > 511 ? 511 : age >> 6;
    // the length of road the bundle's stars spread over: long while it falls through, short where it turns back
    const as = s < 0 ? -s : s;
    const lr = ((((A8 * as) >> 14) * DLS[ai]) >> 13) + ((A8 * DLC[ai]) >> 14) + 154;
    let S0 = (r8 - lr) * 2;
    if (S0 < 0) S0 = 0;
    if (S0 >= EMAX) continue;
    let E0 = r8 * 2;
    if (E0 > EMAX) E0 = EMAX;
    const j = lr >> 4 < NKL ? lr >> 4 : NKL - 1;
    const dens = (((LUM[ai] * KL[j]) >> 13) * IR[r8 >> 5]) >> 11;
    if (dens < 16) continue;
    const ang = (st.ax[i] + ((fanT * st.u[i]) >> 12) + (st.ps[i] >> 16) + st.phi[ti]) & 65535;
    const ia = ang >> 10;
    const fa = (ang >> 2) & 255;
    const q0 = (dens * (256 - fa)) >> 8;
    streak(ia * NRB, q0, S0 >> 8, S0 & 255, E0 >> 8, E0 & 255);
    streak(((ia + 1) & 63) * NRB, dens - q0, S0 >> 8, S0 & 255, E0 >> 8, E0 & 255);
  }
  // the sum outward along each way, less the floor; each step is shared a quarter to each neighbouring way first,
  // so an arc is not a row of beads
  for (let a = 0; a < NA; a++) {
    const o0 = a * NRB;
    const op = ((a + NA - 1) & 63) * NRB;
    const on = ((a + 1) & 63) * NRB;
    const kn = KN[a];
    let run = 0;
    for (let k = 0; k < kn; k++) {
      run += (G[op + k] + 2 * G[o0 + k] + G[on + k]) >> 2;
      const v = run - FLR[k];
      GV[o0 + k] = v < 0 ? 0 : v > 65535 ? 65535 : v;
    }
  }
  // the small galaxy on its way in, a soft knot; after its first pass, the heart that the Nucleus keeps
  let ky0 = 1;
  let ky1 = 0;
  if (st.dl) {
    const rd = ((st.dA << 4) * COS(st.dth >>> 20)) >> 14;
    const ai = st.dax >> 4;
    const X = CX8 + ((rd * COS(ai)) >> 14);
    const Y = CY8 + ((rd * SIN[ai]) >> 14);
    const l = st.pass === 0 ? 3750 : (st.k4 * 18) >> 6;
    if (l > 0) {
      ky0 = (Y >> 8) - 1;
      ky1 = (Y >> 8) + 2;
      dot(X, Y, l);
      dot(X - 256, Y, l >> 1);
      dot(X + 256, Y, l >> 1);
      dot(X, Y - 256, l >> 1);
      dot(X, Y + 256, l >> 1);
      dot(X - 256, Y - 256, l >> 2);
      dot(X + 256, Y - 256, l >> 2);
      dot(X - 256, Y + 256, l >> 2);
      dot(X + 256, Y + 256, l >> 2);
    }
  }
  for (let y = 0; y < H; y++) {
    const hr = y >= HY0 && y <= HY1;
    const kr = y >= ky0 && y <= ky1;
    for (let x = 0; x < W; x++) {
      const o = y * W + x;
      const p = LP[o];
      const g0 = p & 16383;
      const g1 = g0 + (p & 1073741824 ? -63 * NRB : NRB);
      const c00 = GV[g0];
      const c01 = GV[g0 + 1];
      const c10 = GV[g1];
      const c11 = GV[g1 + 1];
      let v = 0;
      if ((c00 | c01 | c10 | c11) !== 0) {
        const fr = (p >> 14) & 255;
        const a0 = c00 + (((c01 - c00) * fr) >> 8);
        const a1 = c10 + (((c11 - c10) * fr) >> 8);
        v = a0 + (((a1 - a0) * ((p >> 22) & 255)) >> 8);
      }
      if (hr) v += HOST[o];
      if (kr) {
        v += LF[o];
        LF[o] = 0;
      }
      if (v <= 0) continue;
      const t = TONE[v >= 16384 ? 4095 : v >> 2];
      if (t === 0) continue;
      display.setPixel(x, y, PR[t], PG[t], PB[t]);
    }
  }
}
