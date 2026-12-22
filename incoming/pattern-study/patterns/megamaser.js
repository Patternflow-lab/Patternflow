// ===== Patternflow pattern =====
// Title:   Megamaser
// Family:  maserdisk
// Idea:    A thin, warped disk of gas clouds circles a black hole edge-on to us and stays almost dark, each cloud a dim ember coloured by how fast it comes toward us or runs away, except where a cloud sits on a line of sight that runs a long way through gas moving at its own speed: there its water amplifies the light by thousands, so a string of blue-white beads flares and dies along the midline where the near half of the disk turns toward us, a string of red beads on the half that turns away, and a small knot of pale beads drifts down across the middle in front of the black hole, where the clouds also amplify the faint radio light behind them, and once in a minute or so that light flares and the knot flares with it.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 467; the water masers of NGC 4258 as the VLBA maps them, the high-velocity spots on the disk's midline that trace a Keplerian fall of speed with radius and the systemic spots in front of the black hole that drift across it (Miyoshi and others, 1995; Herrnstein and others, 1999), the warp that bends the disk into a shallow bowl and an S on the sky, and the velocity-coherent path that sets a maser's gain, all from memory
// Round:   467
// ===============================
// @matrix 64x128
// @knobs Warp=-1..1, Tilt=0..4, Thickness=-1..1, X-rays=-1..1
//
// Knob 1: Warp. How much the disk is bent. At -1 it is flat and lies on one straight line; at 0 it bends like NGC 4258's into a
// shallow S; at 1 its inner and outer rings lean so far apart that only one ring at a time is edge-on to us.
// Knob 2: Tilt. Our line of sight against the disk. At 2 its middle ring is edge-on; either way the masers go to the ring that is
// still edge-on, and past it they go out, leaving the open ellipse of dim clouds.
// Knob 3: Thickness. How thick the disk is. Thin, it is a fine line and only a ring that is exactly edge-on mases; thick, it
// puffs into a band and a line of sight runs far enough through it even where the ring leans a little.
// Knob 4: X-rays. How hard the middle shines in X-rays. Inside a radius they set, the gas is too hot for water and the disk
// goes dark: low, it glows and mases nearly to the inner edge where the clouds turn fast; high, only its slow outer rim is left.

const W = 64;
const H = 128;
const NPIX = W * H;
const TICK = 16667; // microseconds a step, 60 steps a second
const PRE = 600; // steps run before the first frame, 10 s
const CX8 = 32 * 256; // the black hole on the panel, in 256ths of an LED
const CY8 = 64 * 256;
const NC = 1280; // clouds
const RIN = 1638; // the disk's inner edge, 0.4 of its outer, Q12
const SCL = 14848; // the outer edge's radius on the panel, 58 LEDs in 256ths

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

// orbital speed against the inner edge's, sqrt(RIN / r), Q12, by r in sixteenths of the Q12 radius
const VEL = new Int32Array(257);
for (let i = 0; i <= 256; i++) VEL[i] = isqrt(Math.floor((RIN * 16777216) / Math.max(RIN, i * 16 + 8)));
// e^(k / 128) in Q16, k from 0 to 1023, by multiplying up: the gain of a path k / 128 optical depths long
const EXQ = new Int32Array(1024);
{
  let e = 65536;
  for (let k = 0; k < 1024; k++) {
    EXQ[k] = e;
    e = Math.floor((e * 66050) / 65536);
  }
}
// how long a line of sight stays at one speed through a cloud on the midline, by |sin| of its azimuth in 1024ths
const COH = new Int32Array(1025);
// and through a cloud in front of the black hole, by |cos|, a little narrower, so the knot there breaks into beads
const COHS = new Int32Array(1025);
for (let q = 0; q <= 1024; q++) {
  COH[q] = Math.floor((4096 * 10816) / (10816 + q * q));
  COHS[q] = Math.floor((4096 * 4900) / (4900 + q * q));
}
// how far a line of sight runs inside the disk, by how far the ring there is from edge-on over the disk's thickness:
// 4096ths of a turn for the thickness the Lab opens at
const EDGE = new Int32Array(512);
for (let d = 0; d < 512; d++) {
  const t = Math.floor((4096 * 4900) / (4900 + d * d));
  EDGE[d] = (t * t) >> 12;
}
// the radio light behind the middle that the clouds in front amplify, by distance from the core in half LEDs
const SEED = new Int32Array(64);
for (let j = 0; j < 64; j++) {
  const t = Math.floor((4096 * 64) / (64 + j * j));
  SEED[j] = (t * t) >> 12;
}

// the tone: the square root of the light over the light plus a knee, so the dim clouds show beside the beads
const TONE = new Uint8Array(4096);
for (let i = 0; i < 4096; i++) TONE[i] = Math.floor((240 * isqrt(Math.floor((65536 * i) / (i + 110)))) / 256);
// the water line's light by its shift: coming toward us blue, at rest a pale straw, going away red
const RR = new Uint8Array(256);
const RG = new Uint8Array(256);
const RB = new Uint8Array(256);
{
  const st = [
    [0, 40, 70, 255],
    [50, 50, 150, 255],
    [100, 130, 220, 245],
    [128, 235, 240, 205],
    [156, 255, 210, 120],
    [205, 255, 120, 50],
    [255, 255, 40, 35],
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
// a cloud is a box two LEDs wide centred on it: its share of the nine LEDs round it, for its place in eighths
const KW = new Int32Array(64 * 9);
for (let fy = 0; fy < 8; fy++)
  for (let fx = 0; fx < 8; fx++)
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 3; i++) {
        const ox = Math.max(0, Math.min(fx + 16, i * 8 + 8) - Math.max(fx, i * 8));
        const oy = Math.max(0, Math.min(fy + 16, j * 8 + 8) - Math.max(fy, j * 8));
        KW[(fy * 8 + fx) * 9 + j * 3 + i] = (ox * oy * 9) >> 4;
      }

// a bright maser's bloom on the LEDs round the one it sits on, 9 x 9, Q8 of its light: 1 / (1 + (d / 2)^2)^2
// over 30, nothing at the middle
const BLOOM = new Int32Array(81);
for (let j = 0; j < 9; j++)
  for (let i = 0; i < 9; i++) {
    const d2 = (i - 4) * (i - 4) + (j - 4) * (j - 4);
    const t = Math.floor((4096 * 64) / (64 + d2 * 16));
    BLOOM[j * 9 + i] = d2 === 0 ? 0 : Math.floor(((t * t) >> 12) / 120);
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

function newState() {
  return {
    seed: 1,
    // a cloud: radius Q12, azimuth in 2^24ths of a turn and its step, height off the disk, its luck Q12 (the
    // share of the full gain its path gets)
    cr: new Int32Array(NC),
    cp: new Int32Array(NC),
    cw: new Int32Array(NC),
    cz: new Int32Array(NC), // in the disk's thickness, -4096 to 4096
    cl: new Int32Array(NC),
    ct: new Int32Array(NC), // the luck it is heading for, which a flare kicks up and which sinks back
    // the radio core behind the black hole: how much it has flared, Q12 over its quiet light, the flare it is heading
    // for, and the steps until the next
    cf: 0,
    cft: 0,
    cfw: 0,
    // the masing zone, by r in sixteenths of the Q12 radius, Q12, and the middle it was made for
    zone: new Int32Array(257),
    zr: -1,
    k1: 0,
    k2: 8192,
    k3: 0,
    k4: 245,
    n: 0,
    tacc: 0,
    init: false,
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(16384, Math.floor(kv[1] * 4096)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

function step(st) {
  // once in 40 to 100 s the core flares: it rises in half a second and fades over four, and the beads in front of
  // it amplify the extra light with it
  st.cfw--;
  if (st.cfw <= 0) {
    st.cft = 16384 + rndInt(st, 16384);
    st.cfw = 2400 + rndInt(st, 3600);
  }
  st.cf += (st.cft - st.cf) >> 5;
  st.cft -= st.cft >> 8;
  for (let i = 0; i < NC; i++) st.cp[i] = (st.cp[i] + st.cw[i]) & 16777215;
  // each cloud's luck follows its target in half a second; the target sinks back to the quiet level, 0.35, over
  // four seconds, and about once in thirteen seconds a flare kicks it up by 1.5. A quarter of the clouds a step
  for (let i = st.n & 3; i < NC; i += 4) {
    let t = st.ct[i];
    t -= (t - 1434) >> 6;
    if (rndInt(st, 200) === 0) t += 6144;
    st.ct[i] = t;
    st.cl[i] += ((t - st.cl[i]) >> 3) + rndInt(st, 33) - 16;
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
    for (let i = 0; i < NC; i++) {
      const r = RIN + rndInt(st, 4096 - RIN);
      st.cr[i] = r;
      st.cp[i] = (next(st) >>> 8) & 16777215;
      const v = VEL[r >> 4];
      // Kepler: a turn in 40 s at the inner edge, (RIN / r)^1.5 of that farther out
      st.cw[i] = (6990 * ((((v * v) >> 12) * v) >> 12)) >> 12;
      st.cz[i] = rndInt(st, 8193) - 4096;
      st.cl[i] = 1434;
      st.ct[i] = 1434;
    }
    st.cfw = 900 + rndInt(st, 1800); // the first flare comes 5 to 35 s after the opening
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

const LL = new Int32Array(NPIX); // light
const LT = new Int32Array(NPIX); // light times shift
// each ring of the disk this frame, by r in sixteenths of the Q12 radius: the sine and cosine of its lean and of its
// turn on the sky, the speed toward us at the midline, and its path length for edge-on and the masing zone together
const RSI = new Int32Array(257);
const RCI = new Int32Array(257);
const RCP = new Int32Array(257);
const RSP = new Int32Array(257);
const RVS = new Int32Array(257);
const REZ = new Int32Array(257);

function splat(X8, Y8, l, c) {
  const cx = (X8 >> 8) - 1;
  const cy = (Y8 >> 8) - 1;
  if (cx < -2 || cx > W || cy < -2 || cy > H) return;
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

function bloom(X8, Y8, l, c) {
  const cx = (X8 >> 8) - 4;
  const cy = (Y8 >> 8) - 4;
  for (let j = 0; j < 9; j++) {
    const y = cy + j;
    if (y < 0 || y >= H) continue;
    for (let i = 0; i < 9; i++) {
      const x = cx + i;
      if (x < 0 || x >= W) continue;
      const e = (l * BLOOM[j * 9 + i]) >> 8;
      if (e === 0) continue;
      LL[y * W + x] += e;
      LT[y * W + x] += e * c;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  LL.fill(0);
  LT.fill(0);
  // the warp: 0 to 4096 of the full bend
  const wq = (st.k1 + 4096) >> 1;
  const psl = (wq * 1304) >> 12; // the turn on the sky per unit of radius, 4096ths of a turn
  const isl = (wq * 600) >> 12; // the lean per unit of radius
  const ti = ((st.k2 - 8192) * 182) >> 13; // our line of sight, up to 16 degrees either way
  // the disk's half thickness, Q12 of the outer radius, and how far from edge-on a ring may lean and still mase
  const hz = 64 + (st.k3 < 0 ? (st.k3 * 52) >> 12 : (st.k3 * 384) >> 12);
  const rec = Math.floor(4194304 / hz);
  // the X-rays from the middle: the molecules survive, and the water glows and mases, only outside a radius that
  // moves out the harder they shine. Inside it the light dies off within 0.04 of the radius
  const rz = 2253 + (st.k4 < 0 ? (st.k4 * 1229) >> 12 : (st.k4 * 1740) >> 12);
  if (rz !== st.zr) {
    st.zr = rz;
    for (let k = 0; k <= 256; k++) {
      const d = k * 16 + 8 - rz;
      const t = d < 0 ? Math.floor((4096 * 26896) / (26896 + d * d)) : 4096;
      st.zone[k] = (t * t) >> 12;
    }
  }
  // the rings: each turned on the sky by ps and leaning to us by inc
  for (let k = 0; k <= 256; k++) {
    const r = k * 16 + 8;
    const ps = (psl * (r - 2867)) >> 12;
    const inc = 1024 + ti + ((isl * (r - 2458)) >> 12);
    const si = SIN[inc & 4095];
    RSI[k] = si;
    RCI[k] = COS(inc);
    RCP[k] = COS(ps & 4095);
    RSP[k] = SIN[ps & 4095];
    RVS[k] = (VEL[k] * si) >> 14;
    // the path at one speed runs long only through a ring near edge-on
    let di = inc - 1024;
    if (di < 0) di = -di;
    di = (di * rec) >> 16;
    REZ[k] = (EDGE[di > 511 ? 511 : di] * st.zone[k]) >> 12;
  }
  for (let i = 0; i < NC; i++) {
    const r = st.cr[i];
    const k = r >> 4;
    const a = st.cp[i] >> 12;
    const ca = COS(a);
    const sa = SIN[a];
    const si = RSI[k];
    const ci = RCI[k];
    const rl = (r * SCL) >> 12;
    const A8 = (rl * ca) >> 14;
    const B8 = (rl * sa) >> 14;
    const Z8 = (((st.cz[i] * hz) >> 12) * SCL) >> 12;
    const X8 = ((B8 * ci) >> 14) - ((Z8 * si) >> 14);
    const cp = RCP[k];
    const sp = RSP[k];
    const Xs = ((X8 * cp) >> 14) - ((A8 * sp) >> 14);
    const Ys = ((X8 * sp) >> 14) + ((A8 * cp) >> 14);
    // its speed toward us: the near half of the orbit at the top comes toward us
    const vl = (RVS[k] * ca) >> 14;
    let c = 128 - ((vl * 127) >> 12);
    c = c < 0 ? 0 : c > 255 ? 255 : c;
    // the path at one speed: long on the midline, and in front of the middle where the bowl turns along our sight
    let cm = COH[(sa < 0 ? -sa : sa) >> 4];
    let seed = 0;
    if (sa > 0) {
      const cs = COHS[(ca < 0 ? -ca : ca) >> 4];
      if (cs > cm) cm = cs;
      const j = ((Xs < 0 ? -Xs : Xs) >> 7) + ((Ys < 0 ? -Ys : Ys) >> 7);
      seed = SEED[j > 63 ? 63 : j];
    }
    const len = (REZ[k] * cm) >> 12;
    let tq = (len * st.cl[i]) >> 13; // optical depth, Q8, 8 at the most on a path of one
    tq >>= 1;
    if (tq > 1023) tq = 1023;
    const amp = Math.floor(((EXQ[tq] - 65536) * (4096 + (((20480 + st.cf) * seed) >> 12))) / 4096);
    const lm = Math.floor((32000 * amp) / (amp + 10485760));
    const px = CX8 + Xs;
    const py = CY8 - Ys;
    splat(px, py, ((96 * st.zone[k]) >> 12) + lm, c);
    // a bright maser blooms over the LEDs round it
    if (lm > 1500) bloom(px, py, lm, c);
  }
  // the radio core, faint until it flares
  splat(CX8, CY8, 160 + (st.cf >> 6), 128);
  for (let p = 0; p < NPIX; p++) {
    const v = LL[p];
    if (v <= 0) continue;
    const t0 = TONE[v >= 16380 ? 4095 : v >> 2];
    if (t0 < 8) continue;
    const c = Math.min(255, Math.floor(LT[p] / v));
    const fl = FL[c];
    if (t0 < fl >> 1) continue;
    const t = t0 < fl ? fl : t0;
    display.setPixel(p & 63, p >> 6, (RR[c] * t) >> 8, (RG[c] * t) >> 8, (RB[c] * t) >> 8);
  }
}
