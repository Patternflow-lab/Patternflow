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
const P = 3072; // bundles of stars torn from the small galaxies
const TICK = 16667; // microseconds a step, 60 steps a second
const PRE = 9000; // steps run before the first frame, 150 seconds
const AMAXQ = 960; // the farthest a bundle turns back, 60 LEDs, in sixteenths of an LED
const ADW = 1248; // where a new small galaxy starts its fall, 78 LEDs out
const NWT = 1280;
const QUARTER = 1073741824; // a quarter turn of phase
const GAIN = 262144;
const WMIN = 900; // a bundle's light per sample below which it is not drawn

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

// a bundle's light by its age, in 64-step ticks: full for its first minute, then down to under a third by five
const LUM = new Int32Array(512);
for (let i = 0; i < 512; i++) LUM[i] = Math.min(256, Math.max(77, 320 - ((i * 233) >> 8)));
// half the spread of phase inside a bundle by its age, in steps of the sine table: it grows as its stars, a little
// apart in energy, drift apart along their orbit
const DLS = new Int32Array(512);
const DLC = new Int32Array(512);
for (let i = 0; i < 512; i++) {
  const d = Math.min(521, 81 + ((i * 1956) >> 10));
  DLS[i] = SIN[d];
  DLC[i] = 16384 - COS(d);
}
// where the samples of a bundle's arc sit across it, in steps of the sine table, for 1 to 16 samples
const DOFF = new Int32Array(17 * 16);
for (let n = 1; n <= 16; n++) for (let k = 0; k < n; k++) DOFF[n * 16 + k] = ((65 * (2 * k + 1 - n)) / n) | 0;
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
// the floor the debris has to rise over, higher near the middle where the elliptical's glare would hide it, and the
// elliptical's own small bright core
const FLR = new Int32Array(W * H);
const HOST = new Int32Array(W * H);
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const dx = 2 * x - 63;
    const dy = 2 * y - 127;
    const r4 = dx * dx + dy * dy;
    const den = 256 + Math.floor((r4 * 256) / 25);
    const host = Math.floor((Math.floor((90000 * 256) / den) * 256) / den);
    FLR[y * W + x] = 26000 + Math.floor(1600000 / (isqrt(r4) + 8));
    HOST[y * W + x] = host;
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
    th: new Uint32Array(P), // its phase on its orbit: the far turning point at 0, the core at a quarter
    ps: new Int32Array(P), // how far its orbit has turned, in 2^32 of a turn
    s0: new Int16Array(P), // a little turning of its own, from a small miss
    born: new Int32Array(P).fill(-1), // the step it was torn off, -1 for none yet
    nxt: 0,
    n: 0, // steps so far
    // the small galaxy now falling, if any (dl): amplitude in sixteenths of an LED, phase, axis, passes so far
    dl: 0,
    dA: ADW,
    dth: 0,
    dax: 0,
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
    st.u[i] = gauss(st);
    st.s0[i] = (gauss(st) * 197) >> 12;
    st.ax[i] = st.dax;
    st.th[i] = st.dth;
    st.ps[i] = 0;
    st.born[i] = st.n;
  }
}

// a new small galaxy at the far end of an axis within 31 degrees of the panel's long way, from above or below
function newDwarf(st) {
  const side = next(st) >>> 31 ? 16384 : 49152;
  st.dax = (side + rndInt(st, 11469) - 5734) & 65535;
  st.dA = ADW;
  st.dth = 0;
  st.dl = 1;
  st.pass = 0;
  st.wait = (80 + rndInt(st, 40)) * 60;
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
    const share = st.pass === 0 ? 2253 - ((1229 * k4) >> 12) : (492 * k4) >> 12;
    burst(st, (P * share) >> 12);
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
    const w = WT[AMAXQ - ((S * st.q[i]) >> 16)];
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
      const w = WT[AMAXQ - ((S * st.q[i]) >> 16)];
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

const LF = new Uint32Array(W * H); // light at each LED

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

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  const S = spreadOf(st);
  const fanT = 834 + ((1669 * st.k2) >> 12);
  const k3 = st.k3;
  for (let i = 0; i < P; i++) {
    if (st.born[i] < 0) continue;
    const A8 = (AMAXQ - ((S * st.q[i]) >> 16)) << 4;
    const ti = st.th[i] >>> 20;
    // the phase runs from the far turning point, so the bundle's place along its axis is A cos and across it b sin
    const c = COS(ti);
    const s = SIN[ti];
    const dir = (st.ax[i] + ((fanT * st.u[i]) >> 12) + (st.ps[i] >> 16)) & 65535;
    const cd = COS(dir >> 4);
    const sd = SIN[dir >> 4];
    const rc = (A8 * c) >> 14;
    const bs = (((A8 * k3) >> 13) * s) >> 14;
    const px = (rc * cd - bs * sd) >> 14;
    const py = (rc * sd + bs * cd) >> 14;
    const r8 = isqrt(px * px + py * py);
    const age = st.n - st.born[i];
    const ai = age >> 6 > 511 ? 511 : age >> 6;
    // the length of road the bundle's stars spread over: long while it falls through, short where it turns back
    const as = s < 0 ? -s : s;
    const lr = ((((A8 * as) >> 14) * DLS[ai]) >> 13) + ((A8 * DLC[ai]) >> 14) + 154;
    let nt = (r8 * 51 + 32768) >> 16;
    if (nt < 1) nt = 1;
    if (nt > 16) nt = 16;
    let nr = (lr + 256) >> 9;
    if (nr > 3) nr = 3;
    if (nr < 1) nr = 1;
    const wq = Math.floor((LUM[ai] * GAIN) / (nt * (lr > 256 ? lr : 256)));
    if (wq < WMIN) continue;
    let ex = 16384;
    let ey = 0;
    if (r8 > 0) {
      ex = ((px * 16384) / r8) | 0;
      ey = ((py * 16384) / r8) | 0;
    }
    for (let k = 0; k < nt; k++) {
      const off = DOFF[nt * 16 + k] & 4095;
      const co = COS(off);
      const so = SIN[off];
      const ux = (ex * co - ey * so) >> 14;
      const uy = (ex * so + ey * co) >> 14;
      for (let m = 0; m < nr; m++) {
        let rr = r8 - (((lr * (2 * m + 1)) / (4 * nr)) | 0);
        if (rr < 0) rr = 0;
        dot(CX8 + ((rr * ux) >> 14), CY8 + ((rr * uy) >> 14), wq);
      }
    }
  }
  // the small galaxy on its way in, a soft knot; after its first pass, the heart that the Nucleus keeps
  if (st.dl) {
    const rd = ((st.dA << 4) * COS(st.dth >>> 20)) >> 14;
    const ai = st.dax >> 4;
    const X = CX8 + ((rd * COS(ai)) >> 14);
    const Y = CY8 + ((rd * SIN[ai]) >> 14);
    const l = st.pass === 0 ? 60000 : (st.k4 * 18) >> 2;
    if (l > 0) {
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
    for (let x = 0; x < W; x++) {
      const o = y * W + x;
      let v = LF[o] - FLR[o];
      LF[o] = 0;
      if (v < 0) v = 0;
      v += HOST[o];
      if (v <= 0) continue;
      const t = TONE[v >= 262144 ? 4095 : v >> 6];
      if (t === 0) continue;
      display.setPixel(x, y, PR[t], PG[t], PB[t]);
    }
  }
}
