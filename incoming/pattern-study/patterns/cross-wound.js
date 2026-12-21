// ===== Patternflow pattern =====
// Title:   Cross Wound
// Family:  ribboning
// Idea:    A thread is wound onto a turning spool by a guide that runs up and down beside it, so each run lays a helix that crosses the ones before into a diamond net; as the package fattens the spool turns fewer times for each run of the guide, and every time that ratio passes a simple fraction the thread comes back onto its own track and the net closes into broad ribbons with deep gaps between, until the ratio moves on and the net covers them again.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: random cross winding of yarn packages, where a drum drives the package by its surface and a cam drives the traverse, so the wind ratio falls as the package grows and ribbons form wherever it passes a simple fraction; original code, pattern round 478.
// Round:   478
// ===============================
// @matrix 64x128
// @knobs Turns=-1..1, Stroke=0..4, Taper=-1..1, Breaker=-1..1
//
// Knob 1: Turns. How long the guide takes for one run up and back, and so how many times the spool turns in it. At -1 a quick guide and steep helices that cross in tall open diamonds; at the opening about two and a half turns a run; at 1 a slow guide and flat helices close to a coil, crossing in a fine twill.
// Knob 2: Stroke. How far the guide runs. At 0 a short run that winds a narrow cake round the middle of a long bare tube and fills it fast; at the opening most of the tube; at 4 the whole tube, end to end.
// Knob 3: Taper. The shape of the tube, and so of the package wound on it. At -1 a cone that stands on its narrow end, its top half again as wide as its foot; at the opening a straight tube, which winds a cheese; at 1 a cone wide at the foot, the way yarn comes on cones for a knitting machine.
// Knob 4: Breaker. How hard the ribbon breaker shakes the guide's speed. At -1 none, so the ribbons stack sharp and deep when the ratio passes a fraction; at the opening a little, which frays their edges; at 1 a strong shake that bends every helix into a wave and never lets a ribbon form.
//
// What the picture is. A package of thread stands upright on a dark spindle and turns, its front sliding to the left. A guide rides up and down a rail on the right and feeds the thread onto the package's edge, where it comes round onto the front as a fresh helix lying over the older ones. The newest thread is bright and the older layers sink darker under it, so the crossing runs read as a net with depth. As the package fattens it turns more slowly for the same run of the guide; whenever the number of turns a run passes a simple fraction, each run lands beside or on the last one in the same place, and the net closes into a few broad ribbons, bright, raised and lit on their left flanks, with dark grooves where the old layers show. The ratio keeps falling, the ribbons slide apart and the net covers them. When the package is full the spool stops, the package drops off the spindle, an empty tube comes down in its place and winding starts again in a new dye lot.
// The model. A drum drives the package at a fixed surface speed, so the spool turns at that speed over its radius, and a cam drives the guide at a fixed period, so the wind ratio, turns a double run, falls as one over the radius. The package's surface is a map of 256 cells round by 116 rows. The thread is a disc 2.2 LEDs across, moved over the map at the lay point each step, and every cell it touches takes the thread's colour, its direction and the number of the run. A row's radius grows by a fixed amount for every cell that a run reaches for the first time, so a short stroke fills fast and the ends, which the stroke leaves as the package grows, bevel; Taper adds a slope to the tube's radius row by row. A cell's depth is how many runs ago it was laid, and a cell that the thread comes back onto the same way within four runs counts a pile, up to three, that stands brighter and glossier.
// What is not exact. The thread has no thickness of its own on the map, the drum does not show, the guide's reversals are sharp, and the light is a key from the upper left with a sheen read along the thread for each of the two directions.

const W = 64;
const H = 128;
const TICK = 16667; // microseconds a step, 60 steps a second
const NU = 256; // cells round the package
const PY0 = 6; // the first row of the package
const NR = 116; // rows of the package
const RC8 = 9 << 8; // the tube's radius, 256ths of an LED
const RMAX8 = 27 << 8; // the package is doffed at this radius
const V8 = 192; // the drum's surface speed, 256ths of an LED a step
const RADT = 2670177; // a radian in 2^24ths of a turn
const TR2 = 282 * 282; // the thread's half width squared, 256ths of an LED
const GROW = 3; // 256ths of an LED of radius for each cell a run reaches
const MIDR = 58; // the row the drum reads the radius at
const PRE = 6000; // steps wound before the first frame, 100 s
const BFR = 254; // the breaker's step, 65536ths of its cycle (4.3 s)

// sine in Q14, 4096 steps a turn, from the Taylor series in integers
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
// angles are 65536ths of a turn
const sinA = (a) => SIN[(a >> 4) & 4095];

// the arcsine of s in 1024ths, as 4096ths of a turn
const AI = new Int32Array(1025);
{
  let i = 0;
  for (let s = 0; s <= 1024; s++) {
    const t = s << 4;
    while (i < 1024 && SIN[i] < t) i++;
    AI[s] = i;
  }
}

// the sheen along a thread, (1 - x^2)^12, x in 256ths
const SPEC = new Int32Array(257);
for (let j = 0; j <= 256; j++) {
  const b = 4096 - ((j * j) >> 4);
  let r = 4096;
  for (let k = 0; k < 12; k++) r = (r * b) >> 12;
  SPEC[j] = (r * 255) >> 12;
}

// how a layer darkens with the runs laid over it, 256ths
const AGE = new Int32Array(48);
{
  let g = 32768;
  for (let a = 0; a < 48; a++) {
    AGE[a] = 60 + ((196 * g) >> 15);
    g = (g * 28836) >> 15;
  }
}

// the thread's round section: the middle bright, the edges in shadow, 256ths
const PROF = [256, 236, 196, 132];

// how fast the thread's colour runs along it, 65536ths of a step of the dye ring a step: a step in 3 s
const DRATE = 357;

// dye lots: four colours each, the thread's dye running round them in sixteen steps
const LOTS = [
  [240, 96, 72, 244, 180, 60, 246, 150, 110, 226, 90, 130],
  [32, 176, 160, 80, 166, 236, 128, 128, 230, 110, 214, 160],
  [140, 70, 190, 220, 70, 160, 244, 130, 60, 190, 50, 80],
  [160, 210, 60, 70, 170, 80, 40, 190, 180, 230, 220, 90],
  [236, 226, 200, 214, 186, 140, 170, 170, 170, 210, 214, 226],
  [70, 80, 200, 60, 130, 230, 60, 200, 230, 190, 220, 250],
];
const NLOT = 6;
const PAL = new Int32Array(48); // the sixteen steps of this package's lot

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

// the package's surface: the dye step (bits 0-3), the direction (bit 4), how far from the thread's middle (bits 5-6), 128 for the bare tube; and the run that laid it
const MC = new Uint8Array(NR * NU);
const MP = new Uint8Array(NR * NU);
const AMT = new Int32Array(NR); // cells reached, row by row
// a frame's rows: radius and its inverse
const RS = new Int32Array(NR);
const INVR = new Int32Array(NR);
const TP = new Int32Array(NR); // the cone's offset
const DX = new Int32Array(W);
for (let x = 0; x < W; x++) DX[x] = (x << 8) + 128 - (32 << 8);

function newState() {
  return {
    seed: 1,
    init: false,
    tacc: 0,
    phi: 0, // the spool's turn, 2^24ths
    tp: 0, // the guide's double run, 2^24ths
    half: 0,
    pass: 0, // runs laid, mod 64
    bph: 0,
    lot: 0,
    dye: 0, // where the thread is in the dye ring, 65536ths of a step
    dye0: 0, // the step the package began at
    sp: 256, // how fast the drum turns, 256ths
    mode: 0, // 0 winding, 1 doffing
    timer: 0,
    yoff: 0, // the package's drop, 256ths of an LED
    yg: 64 << 8, // the guide's row, 256ths
    k1: 0,
    k2: 4096,
    k3: 0,
    k4: 245,
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(8192, Math.floor(kv[1] * 2048)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// steps for one run up and back
const tsteps = (st) => 196 + (((st.k1 + 4096) * 468) >> 13);

function resetMap(st) {
  MC.fill(128);
  MP.fill((st.pass + 32) & 63);
  AMT.fill(0);
}

function setLot(st, lot) {
  st.lot = lot;
  const c = LOTS[lot];
  for (let k = 0; k < 16; k++) {
    const a = k >> 2;
    const b = (a + 1) & 3;
    const f = k & 3;
    for (let j = 0; j < 3; j++) PAL[k * 3 + j] = (c[a * 3 + j] * (4 - f) + c[b * 3 + j] * f) >> 2;
  }
}

const radiusMid = () => RC8 + AMT[MIDR] * GROW;
// how much wider than the middle the cone is at row r, 256ths of an LED, from Taper
const tapOf = (st, r) => ((r - MIDR) * st.k3 * 24) >> 12;
// and at its wider end
const tapEnd = (st) => (MIDR * (st.k3 < 0 ? -st.k3 : st.k3) * 24) >> 12;

// lay the thread at u (65536ths of a cell) and row y (256ths) of the map
function stamp(st, u, y, cb) {
  const ry = y >> 8;
  const cw = ((radiusMid() + tapOf(st, ry)) * 25736) >> 16; // a cell's width, 4096ths of an LED
  const fy = y & 255;
  const ui = u >> 16;
  const fu = (u >> 8) & 255;
  for (let dy = -1; dy <= 1; dy++) {
    const r = ry + dy;
    if (r < 0 || r >= NR) continue;
    const ddy = (dy << 8) + 128 - fy;
    const y2 = ddy * ddy;
    if (y2 >= TR2) continue;
    for (let du = -6; du <= 6; du++) {
      const ddu = ((((du << 8) + 128 - fu) * cw) >> 12);
      const d2 = y2 + ddu * ddu;
      if (d2 >= TR2) continue;
      // how far from the thread's middle, in quarters of its half width squared
      const q = Math.floor((d2 * 4) / TR2) << 5;
      const i = r * NU + ((ui + du) & 255);
      const m = MP[i];
      if ((m & 63) !== st.pass) {
        // laid on its own track, the same way, within the last four runs: the pile grows
        const c0 = MC[i];
        let pl = m >> 6;
        if (c0 !== 128 && ((st.pass - m) & 63) <= 4 && (c0 & 16) === (cb & 16)) {
          if (pl < 3) pl++;
        } else pl = 0;
        MP[i] = st.pass | (pl << 6);
        AMT[r]++;
        MC[i] = cb | q;
      } else if ((MC[i] & 96) > q || (MC[i] & 31) !== cb) MC[i] = cb | (q < (MC[i] & 96) ? q : MC[i] & 96);
    }
  }
}

function strokeRows(st, rm) {
  const d = 8192 - st.k2;
  const s8 = 28672 - ((((d * d) >> 12) * 82) >> 6);
  return s8 - Math.floor((((s8 * 77) >> 8) * (rm - RC8)) / (RMAX8 - RC8));
}

function wind(st) {
  const rm = radiusMid();
  const sp = st.sp;
  st.phi = (st.phi + ((Math.floor((V8 * RADT) / rm) * sp) >> 8)) & 0xffffff;
  let dtp = Math.floor(16777216 / tsteps(st));
  st.bph = (st.bph + BFR) & 65535;
  const amp = ((st.k4 + 4096) * 700) >> 13;
  dtp += (dtp * ((amp * sinA(st.bph)) >> 14)) >> 12;
  dtp = (dtp * sp) >> 8;
  st.tp = (st.tp + dtp) & 0xffffff;
  const p = st.tp >> 8;
  const half = p >> 15;
  if (half !== st.half) {
    st.half = half;
    st.pass = (st.pass + 1) & 63;
    // every 16 runs, cells laid more than 40 runs ago are held at 40, so the count never wraps onto them
    if ((st.pass & 15) === 0) {
      const old = (st.pass - 40) & 63;
      for (let i = 0; i < NR * NU; i++) if (((st.pass - MP[i]) & 63) > 40) MP[i] = (MP[i] & 192) | old;
    }
  }
  const t16 = half ? (65536 - p) << 1 : p << 1;
  const s8 = strokeRows(st, rm);
  const y8 = (64 << 8) - (s8 >> 1) - (PY0 << 8) + ((s8 * t16) >> 16);
  st.yg = y8 + (PY0 << 8);
  if (sp <= 0) return;
  st.dye = (st.dye + ((DRATE * sp) >> 8)) & 0xfffff;
  stamp(st, (st.phi + (64 << 16)) & 0xffffff, y8, (st.dye >> 16) | ((1 - half) << 4));
}

function newPackage(st) {
  setLot(st, (st.lot + 1 + rndInt(st, NLOT - 1)) % NLOT);
  st.dye = rndInt(st, 16) << 16;
  st.dye0 = st.dye >> 16;
  resetMap(st);
}

function doff(st) {
  const t = ++st.timer;
  if (t <= 45) st.sp = 256 - ((t * 256) / 45 | 0);
  else if (t < 60) st.sp = 0;
  else if (t <= 150) st.yoff = (t - 60) * (t - 60) * 4;
  if (t === 150) {
    newPackage(st);
    st.yoff = -(130 << 8);
  }
  if (t > 150 && t <= 210) st.yoff = -(((210 - t) * (210 - t) * 2367) >> 8);
  if (t > 240 && t <= 285) st.sp = ((t - 240) * 256) / 45 | 0;
  if (t >= 285) {
    st.sp = 256;
    st.mode = 0;
    st.timer = 0;
  }
}

function step(st) {
  if (st.mode === 0 && radiusMid() + tapEnd(st) >= RMAX8) {
    st.mode = 1;
    st.timer = 0;
  }
  if (st.mode === 1) doff(st);
  wind(st);
}

function begin(st) {
  st.seed = (rnd32() | 1) >>> 0;
  setLot(st, rndInt(st, NLOT));
  st.phi = next(st) & 0xffffff;
  st.tp = next(st) & 0xffffff;
  st.half = st.tp >> 23;
  st.bph = rndInt(st, 65536);
  st.dye = rndInt(st, 16) << 16;
  st.dye0 = st.dye >> 16;
  resetMap(st);
  for (let k = 0; k < PRE; k++) wind(st);
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    begin(st);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

// -------- drawing --------

// the light: a key from the upper left, Q14, and the half vector for the sheen
const LX = -9011;
const LZ = 13107;
const HX = -4891;
const HY = 4001;
const HZ = 15116;
const AMB = 4915;

// the package's face, by s, an LED's offset from the axis over the radius in 1024ths, from -1024 at index 0:
// the angle round from the front (65536ths of a turn), the normal's depth (Q14), the key's diffuse and the light with the ambient
const FTH = new Int32Array(2049);
const FNZ = new Int32Array(2049);
const FDIF = new Int32Array(2049);
const FLIT = new Int32Array(2049);
for (let k = 0; k <= 2048; k++) {
  const s = k - 1024;
  const i = AI[s < 0 ? -s : s];
  const nz = SIN[1024 - i];
  let dif = ((s << 4) * LX + nz * LZ) >> 14;
  if (dif < 0) dif = 0;
  FTH[k] = s < 0 ? -(i << 4) : i << 4;
  FNZ[k] = nz;
  FDIF[k] = dif;
  FLIT[k] = AMB + ((dif * 200) >> 8);
}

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

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  const pass = st.pass;
  const yo = st.yoff >> 8;
  // the rows' radii, smoothed over five rows
  for (let r = 0; r < NR; r++) {
    const a = AMT[r < 2 ? 0 : r - 2] + 2 * AMT[r < 1 ? 0 : r - 1] + 2 * AMT[r] + 2 * AMT[r > NR - 2 ? NR - 1 : r + 1] + AMT[r > NR - 3 ? NR - 1 : r + 2];
    TP[r] = tapOf(st, r);
    RS[r] = RC8 + TP[r] + ((a * GROW) >> 3);
    INVR[r] = Math.floor(67108864 / RS[r]);
  }
  // the sheen's terms for this helix angle
  const rm = radiusMid();
  const gq = Math.floor((strokeRows(st, rm) * 32) / tsteps(st));
  const len = isqrt(gq * gq + 3072 * 3072);
  const cps = Math.floor((3072 * 16384) / len);
  const sps = Math.floor((gq * 16384) / len);
  const SA = (cps * HX) >> 14;
  const SB = -((cps * HZ) >> 14);
  const SC = (sps * HY) >> 14;
  const ph = st.phi >> 8;
  const ygr = st.yg >> 8;
  for (let y = 0; y < H; y++) {
    const r = y - yo - PY0;
    const inMap = r >= 0 && r < NR;
    const inTube = r >= -3 && r < NR + 3;
    const ir = inMap ? INVR[r] : Math.floor(67108864 / (RC8 + tapOf(st, r < 0 ? 0 : NR - 1)));
    const bgr = 5 + (y >> 5);
    const bgg = 4 + (y >> 6);
    const bgb = 9 - (y >> 5);
    for (let x = 0; x < W; x++) {
      let cr = bgr;
      let cg = bgg;
      let cb = bgb;
      const s = inTube ? (DX[x] * ir) >> 16 : 4096;
      if (s > -1024 && s < 1024) {
        const k = s + 1024;
        const nz = FNZ[k];
        const s14 = s << 4;
        const dif = FDIF[k];
        const lit = FLIT[k];
        let c = 128;
        let idx = 0;
        if (inMap) {
          const u = ((ph + FTH[k] + 65536) >> 8) & 255;
          idx = r * NU + u;
          c = MC[idx];
        }
        if (c === 128 && (!inMap || RS[r] - TP[r] < RC8 + 384)) {
          // the bare tube, grey plastic with a darker lip at each end
          const lip = r === -3 || r === NR + 2 ? 150 : 256;
          const sh = (lit * lip) >> 14;
          cr = (84 * sh) >> 8;
          cg = (88 * sh) >> 8;
          cb = (100 * sh) >> 8;
        } else if (c === 128) {
          // thread laid before any run this map remembers: deep and dark, in the colour the lot began with
          const d = st.dye0;
          const sh = (lit * AGE[47]) >> 14;
          cr = (PAL[d * 3] * sh) >> 8;
          cg = (PAL[d * 3 + 1] * sh) >> 8;
          cb = (PAL[d * 3 + 2] * sh) >> 8;
        } else {
          const d = c & 15;
          const up = (c >> 4) & 1;
          const mp = MP[idx];
          let a = (pass - mp) & 63;
          if (a > 47) a = 47;
          const pl = mp >> 6;
          const ro = r * NU;
          const u = idx - ro;
          let al = (pass - MP[ro + ((u + 255) & 255)]) & 63;
          let ar = (pass - MP[ro + ((u + 1) & 255)]) & 63;
          let au = r > 0 ? (pass - MP[idx - NU]) & 63 : a;
          let ad = r < NR - 1 ? (pass - MP[idx + NU]) & 63 : a;
          if (al > 12) al = 12;
          if (ar > 12) ar = 12;
          if (au > 12) au = 12;
          if (ad > 12) ad = 12;
          const sl = (al - ar + au - ad) * 9;
          // a pile of thread on its own track stands up into the light
          let f = ((AGE[a] * PROF[(c >> 5) & 3]) >> 8) + sl + ((pl * AGE[a] * 12) >> 6);
          if (f < 40) f = 40;
          const sh = (lit * f) >> 14;
          const pr = PAL[d * 3];
          const pg = PAL[d * 3 + 1];
          const pb = PAL[d * 3 + 2];
          cr = (pr * sh) >> 8;
          cg = (pg * sh) >> 8;
          cb = (pb * sh) >> 8;
          let td = ((SA * nz + SB * s14) >> 14) + (up ? SC : -SC);
          if (td < 0) td = -td;
          td >>= 6;
          if (td > 256) td = 256;
          const spc = (((((SPEC[td] * dif) >> 14) * AGE[a]) >> 8) * (4 + 2 * pl)) >> 2;
          cr += (spc * (pr + 120)) >> 10;
          cg += (spc * (pg + 120)) >> 10;
          cb += (spc * (pb + 120)) >> 10;
        }
      } else if (x === 31 || x === 32) {
        // the spindle
        cr = x === 31 ? 92 : 46;
        cg = x === 31 ? 94 : 48;
        cb = x === 31 ? 104 : 56;
      }
      if (x === 62) {
        cr = 34;
        cg = 34;
        cb = 40;
      }
      if (cr > 255) cr = 255;
      if (cg > 255) cg = 255;
      if (cb > 255) cb = 255;
      display.setPixel(x, y, cr, cg, cb);
    }
  }
  // the guide and the thread it feeds
  if (st.mode === 0 || st.timer < 45) {
    const r = ygr - PY0;
    const re = r >= 0 && r < NR ? RS[r] : RC8 + tapOf(st, r < 0 ? 0 : NR - 1);
    const x0 = 32 + ((re + 255) >> 8);
    const d = st.dye >> 16;
    for (let x = x0; x < 61; x++) display.setPixel(x, ygr, PAL[d * 3], PAL[d * 3 + 1], PAL[d * 3 + 2]);
  }
  for (let dy = 0; dy < 2; dy++) {
    const yy = ygr + dy;
    if (yy >= 0 && yy < H) {
      display.setPixel(61, yy, 220, 222, 214);
      display.setPixel(62, yy, 150, 152, 150);
    }
  }
}
