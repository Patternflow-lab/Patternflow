// ===== Patternflow pattern =====
// Title:   Plasma Globe
// Family:  plasmaglobe
// Idea:    The inside of a plasma globe close up: a white-hot electrode ball at the middle of the panel sends thin jagged discharge filaments out through violet haze, they fork, flicker and re-route every few tenths of a second, and where fingers touch the glass most of them bend over and merge into one thick bright bundle ending in a glowing pad.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the plasma globe or Tesla globe (Nikola Tesla's high-frequency discharge tubes of the 1890s, the toy by Bill Parker, 1971, from memory); the streamer picture after Townsend and Meek's streamer theory of breakdown (about 1940, from memory); the rendering is original
// Round:   331
// ===============================
// @matrix 64x128
// @knobs Fingers=1..4, Forks=0..1, Pressure=0..1, Gas=0..1
//
// Knob 1: Fingers. 1 to 4, opening at 1. How many fingers touch the glass: at 1 one bundle of filaments runs from the ball to one glowing pad, at 2 there are two pads and two bundles, at 4 four, and between whole numbers the next pad fades in while its pull on the filaments grows from nothing to full. A quarter of the filaments stay free at every setting, and at Pressure 0 three of ten are bound to the first finger.
// Knob 2: Forks. 0 to 1, opening at 1. How much each filament branches: at 0 every filament is a bare wire, at 0.5 two or three side branches of 18 to 52 LED hang off each, and at 1 there are five, with a short twig of 5 to 14 LED on each.
// Knob 3: Pressure. 0 to 1, opening at 0. The gas pressure: at 0 there are 9 to 11 fat, slow filaments that live 0.9 to 2.4 s, with a wide soft glow and a lot of haze; at 1 there are 24 to 32 hair-thin ones that live 0.16 to 0.44 s, with less than half the haze and about a third of the branches.
// Knob 4: Gas. 0 to 1, opening at 0.06. Which gas fills the globe: argon violet at 0, xenon blue-white at 0.33, helium pink at 0.67, neon orange at 1. Each gas also discharges in its own way, so the form moves with the colour: against argon, xenon filaments are 15 percent thinner, 15 percent more numerous and branch 20 percent more, helium ones 15 percent wider, 10 percent fewer and branch 15 percent less, neon ones 35 percent wider, 20 percent fewer and branch 30 percent less.
//
// The whole picture goes into one 16-bit accumulator of 64 by 128 LEDs, where 256 is 1.0, and a 1024-entry
// ramp turns it into colour at the end. The ramp runs from the gas's halo colour through its mid colour to its
// core colour as the sum rises, so a lone filament is violet with a pale centre and a bundle or a crossing goes
// white-hot. The haze is a radial table (27 LED, squashed to 0.8 along y) worth 26 units at Pressure 0 and 11 at
// 1, swelling by up to 13 percent on three clocks of 37, 73 and 23 s.
// Filaments: a pool of 9 to 36 (the count comes from Pressure, Gas and two slow clocks of 43 and 72 s). Each
// starts 3 LED from the ball (x 32, y 64) and is a polyline with a vertex every 3 LED. It runs to a free
// point 100 LED out in the direction that is the widest gap among the free filaments, best of six random
// tries weighted by how active the gas is that way (three slow waves round the ball), or, when it is bound to a
// finger, to that finger's pad. Its sideways offset is two sines of up to 5 LED (3 at Pressure 1) times a ramp
// that grows from the ball, plus a kink of up to 2.2 LED a vertex read from a table of fixed random bytes and
// eased over time; a bound filament also fans out between the ball and the pad and pinches into the pad. A
// filament lives 0.5 to 1.4 units, a unit lasts 1.7 s at Pressure 0 and 0.31 s at 1, and it fades out over
// 0.1 s while its replacement fades in over 0.09 s. Which finger a filament goes to comes from a ticket it is
// born with, so turning Fingers moves filaments at once. Each filament carries five forks whose places, sides,
// lengths and bends are fixed at birth by hashing its seed; fork j shows when Forks passes its threshold and
// grows to full length over a sixth of the knob.
// Strokes: a stroke is stepped along its long axis one LED at a time, and each step adds one row of a table
// of cross-sections, a core of 0.6 to 0.9 LED sigma with a glow of 1.2 to 3 and a skirt of 2.5 to 6.5, in ten
// widths and eight sub-LED positions. Pressure 1 picks the narrowest, Pressure 0 the glow of 1.8 to 2 LED.
// The fingers sit on a rim 26 LED from the middle across and 54 up and down, each wandering on four clocks
// of 17 to 109 s. A pad is a table sprite with a body and rings that travel outwards at 6 LED a second.
// The first update runs 21 steps of 1/30 s, so the globe is already going when the first frame is drawn.
// After setup everything is integer or table work, and the clocks are wrapping 32-bit phases, so
// plasma-globe.h draws the same picture from the same random draws.

const W = 64, H = 128, N = W * H, CX = 32, CY = 64, R0 = 3;
const NCLS = 10, NSF = 8, NTAP = 14, TAPOFF = 6;
const NV = 40, SPV = 3, MAXF = 64, NFK = 5, FPS = 16;
const IDX = 162.97466;            // table steps in one radian
const FO = 0.1, FI = 0.09;
const RG = 1.3;                   // gain from accumulator to the tone curve
const BASE = [-1.2, 1.95, 0.8, -2.3];
const { floor, exp, abs } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const sm = (a, b, x) => { const t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndf = () => (rnd32() >>> 8) / 16777216;

function hash2(a, b) {
  let h = (Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca6b)) | 0;
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return h >>> 0;
}
const hf = (a, b) => (hash2(a, b) >>> 8) / 16777216;

const _f = new Float32Array(1), _i = new Int32Array(_f.buffer);
function rsq(x) {
  _f[0] = x; _i[0] = 0x5f3759df - (_i[0] >> 1);
  let y = _f[0];
  y = y * (1.5 - 0.5 * x * y * y);
  return y * (1.5 - 0.5 * x * y * y);
}
// the angle of (dx, dy) in table steps, from a rational arctangent
function ang1024(dx, dy) {
  const ax = abs(dx), ay = abs(dy), mx = ax > ay ? ax : ay;
  if (mx < 1e-6) return 0;
  const a = (ax > ay ? ay : ax) / mx;
  let r = a * (0.9724 - 0.192 * a * a);
  if (ay > ax) r = 1.5708 - r;
  if (dx < 0) r = 3.14159 - r;
  if (dy < 0) r = -r;
  return r * IDX;
}

// ---- tables ---------------------------------------------------------------------------------
const SF = new Float32Array(1024);                       // sine, 1024 steps a turn
for (let i = 0; i < 1024; i++) SF[i] = Math.sin((i * 2 * Math.PI) / 1024);
const ENV = new Float32Array(128);                       // sideways swing, growing away from the ball
for (let i = 0; i < 128; i++) ENV[i] = 1 - Math.exp(-i / 12);
const SQ = new Float32Array(65), PADF = new Float32Array(65);
for (let i = 0; i <= 64; i++) { SQ[i] = Math.sqrt(1 - i / 64); const t = cl((i / 64 - 0.55) / 0.45, 0, 1); PADF[i] = t * t * (3 - 2 * t); }
const TMA = new Uint16Array(1025), TMB = new Uint16Array(1025);    // 1 - exp(-v) to the 1.05 and the 1.4
for (let i = 0; i <= 1024; i++) { const v = 1 - Math.exp(-i / 256); TMA[i] = Math.floor(65535 * Math.pow(v, 1.05) + 0.5); TMB[i] = Math.floor(65535 * Math.pow(v, 1.4) + 0.5); }
// the cross-section of a filament, a core with a glow and a skirt, per width class, eighth of an LED, tap
const PROF = new Uint8Array(NCLS * NSF * NTAP), LO = new Uint8Array(NCLS), HI = new Uint8Array(NCLS);
for (let c = 0; c < NCLS; c++) {
  const sc = 0.6 + 0.035 * c, sg = 1.2 + 0.2 * c, ss = 2.5 + 0.45 * c;
  let lo = NTAP, hi = 0;
  for (let s = 0; s < NSF; s++)
    for (let k = 0; k < NTAP; k++) {
      const d = k - TAPOFF + 0.5 - (s + 0.5) / 8;
      const v = (0.55 * Math.exp(-d * d / (2 * sc * sc)) + 0.36 * Math.exp(-d * d / (2 * sg * sg)) + 0.12 * Math.exp(-d * d / (2 * ss * ss))) / 1.03;
      const q = Math.floor(255 * v + 0.5);
      PROF[(c * NSF + s) * NTAP + k] = q;
      if (q >= 3) { if (k < lo) lo = k; if (k > hi) hi = k; }
    }
  LO[c] = lo; HI[c] = hi;
}
// a table of fixed random bytes, the kinks of a filament are read from it
const NZ = new Uint8Array(4096);
for (let i = 0; i < 4096; i++) NZ[i] = hash2(i, 0x7f4a7c15) >>> 24;
const HAZE = new Uint8Array(N);                          // the mist over the whole panel
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const rx = x + 0.5 - CX, ry = (y + 0.5 - CY) * 0.8;
  HAZE[y * W + x] = Math.floor(255 * Math.exp(-(rx * rx + ry * ry) / (2 * 27 * 27)) + 0.5);
}
// the electrode, 29 by 29 around the middle, in accumulator units where 256 is 1.0
const BH = 14, BW = 29;
const BALL = new Uint16Array(BW * BW);
for (let y = 0; y < BW; y++) for (let x = 0; x < BW; x++) {
  const dx = x - BH, dy = y - BH, r2 = dx * dx + dy * dy, r = Math.sqrt(r2), rb = 4.1;
  const disc = cl(rb + 0.5 - r, 0, 1);
  const hot = disc * (2.2 + 1.5 * (1 - cl(r / rb, 0, 1)));
  BALL[y * BW + x] = Math.floor(256 * (0.5 * hot + 0.5 * Math.exp(-r2 / (2 * 4 * 4)) + 0.2 * Math.exp(-r2 / (2 * 6 * 6))) + 0.5);
}
// a pad, 33 by 33: its body, the phase of a ring by radius, the strength of a ring by radius
const PH = 16, PW = 33;
const PADV = new Uint16Array(PW * PW), PADRI = new Uint8Array(PW * PW), RIPENV = new Uint8Array(PW * PW), RING = new Uint8Array(256);
for (let y = 0; y < PW; y++) for (let x = 0; x < PW; x++) {
  const dx = x - PH, dy = y - PH, r2 = dx * dx + dy * dy, r = Math.sqrt(r2), i = y * PW + x;
  PADV[i] = Math.floor(256 * (0.65 * Math.exp(-r2 / (2 * 2.8 * 2.8)) + 0.5 * Math.exp(-r2 / (2 * 4.2 * 4.2)) + 0.2 * Math.exp(-r2 / (2 * 8 * 8))) + 0.5);
  PADRI[i] = Math.floor(r * 256 / 7 + 0.5) & 255;
  const t = cl((r - 3) / 3, 0, 1);
  RIPENV[i] = Math.floor(255 * Math.exp(-r / 8) * t * t * (3 - 2 * t) + 0.5);
}
for (let k = 0; k < 256; k++) { const c = Math.max(0, Math.cos(k * 2 * Math.PI / 256)); RING[k] = Math.floor(128 * c * c + 0.5); }
// what each gas does to the discharge: width of the filaments, how many there are, how much they branch
const GW = [1.0, 0.85, 1.15, 1.35], GN = [1.0, 1.15, 0.9, 0.8], GK = [1.0, 1.2, 0.85, 0.7];
const BAY = [0, 2, 0, 2, 3, 1, 3, 1, 0, 2, 0, 2, 3, 1, 3, 1];

// gas colours, each [halo, mid, core]: argon, xenon, helium, neon
const GAS = [
  [[0.5, 0.1, 0.9], [0.8, 0.18, 1.0], [1.0, 0.82, 1.0]],
  [[0.08, 0.3, 0.9], [0.2, 0.55, 1.0], [0.85, 0.97, 1.0]],
  [[0.8, 0.16, 0.5], [1.0, 0.3, 0.62], [1.0, 0.92, 0.95]],
  [[0.9, 0.14, 0.03], [1.0, 0.3, 0.05], [1.0, 0.78, 0.5]],
];

// scratch for strokes: the main path, a fork, a twig
const MX = new Float32Array(NV), MY = new Float32Array(NV), MI = new Float32Array(NV), MS = new Float32Array(NV);
const FX = new Float32Array(24), FY = new Float32Array(24), FI_ = new Float32Array(24), FS = new Float32Array(24), FH = new Float32Array(24);
const TX = new Float32Array(16), TY = new Float32Array(16), TI = new Float32Array(16), TS = new Float32Array(16), TH = new Float32Array(16);

// ---- state ----------------------------------------------------------------------------------
function init(params) {
  const S = {
    acc: new Uint16Array(N), ramp: new Uint8Array(1024 * 3), rampG: -1, rampP: -1,
    fil: [], sc: 0, first: true,
    fing: [], sa: [0, 0, 0], sr: [0, 0, 0], sw: [0, 0, 0], fl: [0, 0], nm: [0, 0], rp: 0,
    wts: [1, 0, 0, 0], wsum: 1, fsh: 0.5, nT: 8, swell: 1, flick: 1,
    fv: 1, fk: 1, p: 0, g: 0.06,
    gn: 1, ampS: 1, fqS: 1, spS: 1, jA: 1, rate: 1, slots: 4, lenS: 1, sigC: 1, gi: 1, hz: 1, jr: 3,
    sS: [0, 0, 0], cS: [1, 1, 1],
  };
  for (let f = 0; f < 4; f++) {
    const ph = [rnd32(), rnd32(), rnd32(), rnd32()];
    const per = [41 + rndf() * 30, 67 + rndf() * 42, 17 + rndf() * 9, 53 + rndf() * 31];
    const rate = per.map((q) => floor(4294.967296 / q));
    const a1 = 0.42 + rndf() * 0.08, a2 = 0.26 + rndf() * 0.06;
    S.fing.push({ ph, rate, a1, a2, a3: 0.1, x: CX, y: CY, w: 0 });
  }
  S.rp = rnd32();
  for (let i = 0; i < 3; i++) S.sa[i] = rnd32();
  S.sr = [floor(4294.967296 / (31 + rndf() * 25)), -floor(4294.967296 / (21 + rndf() * 16)), floor(4294.967296 / (14 + rndf() * 10))];
  for (let i = 0; i < 3; i++) S.sw[i] = rnd32();
  for (let i = 0; i < 2; i++) S.nm[i] = rnd32();
  for (let i = 0; i < 2; i++) S.fl[i] = rnd32();
  params.S = S;
}

export function setup(params) { init(params); }

function weights(S) {
  const w = S.wts, fv = S.fv;
  w[0] = 1; w[1] = cl(fv - 1, 0, 1); w[2] = cl(fv - 2, 0, 1); w[3] = cl(fv - 3, 0, 1);
  S.wsum = w[0] + w[1] + w[2] + w[3];
}
// which finger a ticket goes to, -1 for none: the lowest tickets are free
function bindOf(S, u) {
  if (u < S.fsh) return -1;
  const q = (u - S.fsh) / (1 - S.fsh) * S.wsum;
  let cum = 0;
  for (let n = 0; n < 4; n++) { cum += S.wts[n]; if (q < cum) return n; }
  return 3;
}
// how active the gas is toward direction (ux, uy): three slow waves round the ball
function act(S, ux, uy) {
  const s2 = 2 * ux * uy, c2 = ux * ux - uy * uy, s3 = 3 * uy - 4 * uy * uy * uy, c3 = 4 * ux * ux * ux - 3 * ux;
  const v = 1 + 0.6 * (0.8 * (uy * S.cS[0] + ux * S.sS[0]) + 0.6 * (s2 * S.cS[1] + c2 * S.sS[1]) + 0.4 * (s3 * S.cS[2] + c3 * S.sS[2]));
  return v < 0.4 ? 0.4 : v > 1.45 ? 1.45 : v;
}

function spawn(S) {
  S.sc++;
  const u = rndf();
  const seed = rnd32();
  const left = 0.5 + 0.9 * rndf();
  const c = [rnd32() >>> 22, rnd32() >>> 22, rnd32() >>> 22, rnd32() >>> 22, rnd32() >>> 22, rnd32() >>> 22];
  let a = c[0];
  if (bindOf(S, u) < 0) {
    // a free filament takes the widest gap among the free ones, best of six tries
    let best = -1;
    for (let i = 0; i < 6; i++) {
      const cx = SF[(c[i] + 256) & 1023], cy = SF[c[i]];
      let m = -1;
      for (let j = 0; j < S.fil.length; j++) {
        const o = S.fil[j];
        if (o.dying >= 0 || o.fcur >= 0) continue;
        const d = cx * o.ux + cy * o.uy;
        if (d > m) m = d;
      }
      const sc = (1 - m) * act(S, cx, cy);
      if (sc > best) { best = sc; a = c[i]; }
    }
  }
  const h = (t) => hf(seed, t);
  let wy = (Math.imul(S.sc, 0x9e3779b9) >>> 8) / 16777216 + 0.05 * h(4);
  if (wy >= 1) wy -= 1;
  const f = {
    ux: SF[(a + 256) & 1023], uy: SF[a], u, seed, left, age: 0, dying: -1, clk: 0, jclk: h(14) * 64,
    wid: 0.88 + 0.3 * h(1), inten: 0.75 + 0.5 * h(2), reach: 55 + 70 * h(3), fan: (wy - 0.5) * 3, fcur: -1, blend: 0,
    amp0: 0.7 + 0.5 * h(5), amp1: 0.6 * (0.7 + 0.5 * h(6)), cyc0: 0.7 + 0.6 * h(7), cyc1: 1.6 + h(8),
    ph0: h(9), ph1: h(10),
    om0: (h(13) < 0.5 ? -1 : 1) * (0.9 + 0.6 * h(11)) / 6.2832, om1: (h(15) < 0.5 ? -1 : 1) * (1.7 + 0.8 * h(12)) / 6.2832,
    fp: new Float32Array(NFK * FPS),
  };
  for (let j = 0; j < NFK; j++) {
    const b = 32 + j * FPS, o = j * FPS;
    f.fp[o] = (j + 0.2 + 0.6 * h(b)) / NFK * 0.92;
    f.fp[o + 1] = 0.18 + 0.72 * h(b + 1);
    f.fp[o + 2] = h(b + 2) < 0.5 ? -1 : 1;
    f.fp[o + 3] = (0.35 + 0.65 * h(b + 3)) * IDX;
    f.fp[o + 4] = 18 + 34 * h(b + 4);
    f.fp[o + 5] = (h(b + 5) - 0.5) * 0.05 * IDX;
    f.fp[o + 6] = h(b + 6);
    f.fp[o + 7] = (h(b + 7) < 0.5 ? -1 : 1) * (1.2 + 1.8 * h(b + 8)) / 6.2832;
    f.fp[o + 8] = 0.5 + 0.45 * h(b + 9);
    f.fp[o + 9] = 0.3 + 0.5 * h(b + 10);
    f.fp[o + 10] = h(b + 11) < 0.5 ? -1 : 1;
    f.fp[o + 11] = (0.4 + 0.7 * h(b + 12)) * IDX;
    f.fp[o + 12] = 5 + 9 * h(b + 13);
    f.fp[o + 13] = (h(b + 14) - 0.5) * 0.05 * IDX;
    f.fp[o + 14] = h(b + 15);
  }
  return f;
}

// the contact point of a finger: on a rim 26 LED across and 54 up or down from the middle, scaled by rs
const _rim = [0, 0];
function rim(th, rs) {
  const i = floor(th * IDX);
  const c = SF[(i + 256) & 1023], s = SF[i & 1023];
  let d = 54 * rs;
  if (abs(c) > 1e-3) { const q = 26 * rs / abs(c); if (q < d) d = q; }
  if (abs(s) > 1e-3) { const q = 56 * rs / abs(s); if (q < d) d = q; }
  _rim[0] = CX + c * d; _rim[1] = CY + s * d;
}

// what Pressure and Forks make of the picture's constants
function derive(S) {
  const p = S.p;
  S.ampS = lerp(1, 0.6, p);
  S.fqS = lerp(0.85, 1.5, p);
  S.spS = lerp(0.5, 1.7, p);
  S.jA = lerp(0.9, 1.5, p);
  S.rate = lerp(0.59, 3.2, p * (1.2 - 0.2 * p));
  const g3 = S.g * 3, gk = g3 < 2 ? floor(g3) : 2, gf = sm(0, 1, g3 - gk);
  const gw = lerp(GW[gk], GW[gk + 1], gf), gkf = lerp(GK[gk], GK[gk + 1], gf);
  S.gn = lerp(GN[gk], GN[gk + 1], gf);
  S.slots = Math.min(NFK, NFK * gkf) - 3.4 * p;
  S.lenS = lerp(1, 0.5, p);
  S.sigC = lerp(0.92, 0.64, p) * gw;
  S.gi = lerp(1, 0.62, p);
  S.hz = lerp(26, 11, p);
  S.jr = lerp(3.2, 6.5, p);
}

function step(S, us) {
  const dt = us * 1e-6;
  for (let i = 0; i < 3; i++) S.sa[i] = (S.sa[i] + Math.imul(us, S.sr[i])) >>> 0;
  S.sw[0] = (S.sw[0] + Math.imul(us, 115)) >>> 0;
  S.sw[1] = (S.sw[1] + Math.imul(us, 59)) >>> 0;
  S.sw[2] = (S.sw[2] + Math.imul(us, 186)) >>> 0;
  S.nm[0] = (S.nm[0] + Math.imul(us, 99)) >>> 0;
  S.nm[1] = (S.nm[1] + Math.imul(us, 60)) >>> 0;
  S.fl[0] = (S.fl[0] + Math.imul(us, 8956)) >>> 0;
  S.fl[1] = (S.fl[1] + Math.imul(us, 20303)) >>> 0;
  S.rp = (S.rp + Math.imul(us, 3681)) >>> 0;
  for (let i = 0; i < 3; i++) { const j = S.sa[i] >>> 22; S.sS[i] = SF[j]; S.cS[i] = SF[(j + 256) & 1023]; }
  S.swell = 1 + 0.06 * SF[S.sw[0] >>> 22] + 0.04 * SF[S.sw[1] >>> 22] + 0.035 * SF[S.sw[2] >>> 22];
  S.flick = 1 + 0.05 * SF[S.fl[0] >>> 22] + 0.03 * SF[S.fl[1] >>> 22];

  weights(S);
  for (let f = 0; f < 4; f++) {
    const F = S.fing[f];
    for (let k = 0; k < 4; k++) F.ph[k] = (F.ph[k] + Math.imul(us, F.rate[k])) >>> 0;
    const th = BASE[f] + F.a1 * SF[F.ph[0] >>> 22] + F.a2 * SF[F.ph[1] >>> 22] + F.a3 * SF[F.ph[2] >>> 22];
    rim(th, 0.78 + 0.22 * SF[F.ph[3] >>> 22]);
    F.x = _rim[0]; F.y = _rim[1]; F.w = S.wts[f];
  }

  const p = S.p;
  let nT = floor((10 + 18 * p * (0.9 + 0.1 * p) + (1 + 2 * p) * 0.6 * (SF[S.nm[0] >>> 22] + SF[S.nm[1] >>> 22])) * S.gn + 0.5);
  nT = cl(nT, 6, 40);
  S.nT = nT;
  S.fsh = 1 - Math.min(0.75, (3 + 1.5 * p) * S.wsum / nT);

  const fil = S.fil;
  let live = 0;
  for (let i = 0; i < fil.length; i++) if (fil[i].dying < 0) live++;
  while (live < nT && fil.length < MAXF) { fil.push(spawn(S)); live++; }
  if (live > nT) {
    let extra = live - nT, tries = 0;
    while (extra > 0 && tries < 400) {
      const f = fil[rnd32() % fil.length]; tries++;
      if (f.dying < 0) { f.dying = 0; extra--; }
    }
  }
  const x6 = dt * 6, bl = x6 / (1 + x6);
  for (let i = fil.length - 1; i >= 0; i--) {
    const f = fil[i];
    f.age += dt;
    f.clk += dt * S.spS;
    f.jclk += dt * S.jr;
    if (f.dying < 0) {
      f.left -= dt * S.rate;
      if (f.left <= 0) f.dying = 0;
    } else {
      f.dying += dt;
      if (f.dying >= FO) { fil[i] = fil[fil.length - 1]; fil.pop(); continue; }
    }
    const fd = bindOf(S, f.u);
    let target = 0;
    if (fd === f.fcur && fd >= 0) target = S.wts[fd];
    if (f.age <= dt * 1.5 && f.blend === 0) { f.fcur = fd; f.blend = fd >= 0 ? S.wts[fd] : 0; }
    else {
      f.blend += (target - f.blend) * bl;
      if (f.blend < 0.02 && fd !== f.fcur) { f.fcur = fd; f.blend = 0; }
    }
  }
  live = 0;
  for (let i = 0; i < fil.length; i++) if (fil[i].dying < 0) live++;
  while (live < nT && fil.length < MAXF) { fil.push(spawn(S)); live++; }
}

export function update(dt, input, params) {
  if (!params.S) init(params);
  const S = params.S;
  dt = dt > 0.1 ? 0.1 : dt;
  const kv = (input && input.knobValues) || [1, 1, 0, 0.06];
  S.fv = cl(kv[0], 1, 4); S.fk = cl(kv[1], 0, 1); S.p = cl(kv[2], 0, 1); S.g = cl(kv[3], 0, 1);
  derive(S);
  const us = floor(dt * 1e6 + 0.5);
  if (S.first) {
    S.first = false;
    // the globe has been running for a while: stagger the filaments and let the clocks go round
    step(S, 33333);
    for (let i = 0; i < S.fil.length; i++) { const f = S.fil[i]; f.left *= rndf(); f.age = 1 + rndf(); }
    for (let i = 0; i < 20; i++) step(S, 33333);
  }
  step(S, us);
}

// ---- drawing --------------------------------------------------------------------------------
// one straight stretch of a filament, stepped along its long axis, one LED at a time
function seg(acc, x0, y0, x1, y1, i0, i1, sig) {
  const dx = x1 - x0, dy = y1 - y0;
  const adx = abs(dx), ady = abs(dy);
  if (adx < 1e-4 && ady < 1e-4) return;
  const xmaj = adx >= ady;
  // minor over major, squared, widens the section across a diagonal
  const sl = xmaj ? ady / adx : adx / ady;
  const sg = sig * (1 + 0.41 * sl * sl);
  let cls = floor((sg - 0.58) * 7.142857 + 0.5);
  cls = cls < 0 ? 0 : cls > NCLS - 1 ? NCLS - 1 : cls;
  const lo = LO[cls], hi = HI[cls], cb = cls * NSF * NTAP;
  let a0, b0, a1, b1;                   // along, across
  if (xmaj) { a0 = x0; b0 = y0; a1 = x1; b1 = y1; } else { a0 = y0; b0 = x0; a1 = y1; b1 = x1; }
  if (a1 < a0) { let t = a0; a0 = a1; a1 = t; t = b0; b0 = b1; b1 = t; t = i0; i0 = i1; i1 = t; }
  const da = a1 - a0, slope = (b1 - b0) / da, di = (i1 - i0) / da;
  const amax = xmaj ? W : H, bmax = xmaj ? H : W;
  let c0 = floor(a0 - 0.5) + 1, c1 = floor(a1 - 0.5) + 1;     // columns whose centre is in [a0, a1)
  if (c0 < 0) c0 = 0;
  if (c1 > amax) c1 = amax;
  const ast = xmaj ? 1 : W, bst = xmaj ? W : 1;
  for (let c = c0; c < c1; c++) {
    const t = c + 0.5 - a0;
    const m = b0 + t * slope;
    const ii = floor(i0 + t * di);
    if (ii <= 0) continue;
    const j0 = floor(m);
    const sf = floor((m - j0) * 8);
    const pr = cb + sf * NTAP;
    let jb = j0 - TAPOFF + lo;
    for (let k = lo; k <= hi; k++, jb++) {
      if (jb < 0 || jb >= bmax) continue;
      acc[c * ast + jb * bst] += (PROF[pr + k] * ii) >> 8;
    }
  }
}
function stroke(acc, X, Y, I, Sg, n, alpha) {
  for (let k = 0; k + 1 < n; k++) {
    const xa = X[k], ya = Y[k], xb = X[k + 1], yb = Y[k + 1];
    if ((xa < -8 && xb < -8) || (xa > W + 8 && xb > W + 8) || (ya < -8 && yb < -8) || (ya > H + 8 && yb > H + 8)) continue;
    seg(acc, xa, ya, xb, yb, I[k] * alpha, I[k + 1] * alpha, 0.5 * (Sg[k] + Sg[k + 1]));
  }
}
// a branch from (sx, sy) heading ha (table steps), len LED long; returns the vertex count
function branch(S, sx, sy, ha, len, curv, ph, om, clk, w0, i0, wob, seed, slot, ut, X, Y, I, Sg, Hd) {
  let m = floor(len / SPV) + 1;
  m = m < 2 ? 2 : m > X.length - 1 ? X.length - 1 : m;
  const st = len / m;
  let x = sx, y = sy;
  X[0] = x; Y[0] = y; I[0] = i0; Sg[0] = w0; Hd[0] = ha;
  for (let k = 1; k <= m; k++) {
    const d = k * st, u = k / m;
    const a = ha + curv * d + wob * SF[floor((ph + om * clk + 0.047 * d) * 1024) & 1023];
    const ai = floor(a);
    const cx = SF[(ai + 256) & 1023], cy = SF[ai & 1023];
    x += cx * st; y += cy * st;
    const ix = ((seed + Math.imul(k, 37) + Math.imul(slot, 1021)) >>> 0) & 4095, iy = ((seed + Math.imul(k, 37) + Math.imul(slot + 1, 1021)) >>> 0) & 4095;
    const j = (lerp(NZ[ix], NZ[iy], ut) * (1 / 127.5) - 1) * 1.5 * S.jA;
    X[k] = x - cy * j; Y[k] = y + cx * j;
    Sg[k] = w0 * (1 - 0.25 * u); I[k] = i0 * (1 - 0.7 * u); Hd[k] = a;
  }
  return m + 1;
}

function drawFilament(S, f, alpha) {
  const acc = S.acc, p = S.p;
  const bs = f.blend > 0 ? f.blend : 0;
  let ex = CX + 100 * f.ux, ey = CY + 100 * f.uy;
  if (f.fcur >= 0 && bs > 0) { const F = S.fing[f.fcur]; ex += (F.x - ex) * bs; ey += (F.y - ey) * bs; }
  const dx = ex - CX, dy = ey - CY, r2 = dx * dx + dy * dy, rs = rsq(r2);
  const Lt = r2 * rs, ux = dx * rs, uy = dy * rs, vx = -uy, vy = ux;
  // where the straight line leaves the panel
  let ext = 1e9;
  if (ux > 1e-4) ext = Math.min(ext, (W + 14 - CX) / ux); else if (ux < -1e-4) ext = Math.min(ext, (-14 - CX) / ux);
  if (uy > 1e-4) ext = Math.min(ext, (H + 14 - CY) / uy); else if (uy < -1e-4) ext = Math.min(ext, (-14 - CY) / uy);
  let Lv = Math.min(Lt, ext), limited = false;
  if (bs < 0.5 && f.reach < Lv) { Lv = f.reach; limited = true; }
  let n = floor((Lv - R0) / SPV) + 1;
  n = n < 3 ? 3 : n > NV - 2 ? NV - 2 : n;
  const stp = (Lv - R0) / n;
  const clk = f.clk, seed = f.seed;
  const A0 = 5 * S.ampS, a0 = f.amp0 * A0, a1 = f.amp1 * A0;
  const q0 = f.cyc0 * S.fqS * (1024 / 60), q1 = f.cyc1 * S.fqS * (1024 / 60);
  const t0 = floor((f.ph0 + f.om0 * clk) * 1024), t1 = floor((f.ph1 + f.om1 * clk) * 1024);
  const ac = act(S, ux, uy);
  const ibase = 256 * 0.82 * f.inten * S.gi * ac, sbase = S.sigC * f.wid;
  const slot = floor(f.jclk), ut0 = f.jclk - slot, ut = ut0 * ut0 * (3 - 2 * ut0);
  const fz = 1 + 0.3 * p, bq = 1 - 0.5 * bs * (1 - 0.6 * p);
  for (let k = 0; k <= n; k++) {
    const d = R0 + k * stp, s = d * rs;
    let sb = s * bs; sb = sb > 1 ? 1 : sb;
    const di = floor(d - R0);
    const sq = floor(sb * 64);
    const env = ENV[di > 127 ? 127 : di] * SQ[sq];
    const w = a0 * SF[(floor(d * q0) + t0) & 1023] + a1 * SF[(floor(d * q1) + t1) & 1023];
    const om = 1 - sb;
    const ix = ((seed + Math.imul(k, 37) + Math.imul(slot, 1021)) >>> 0) & 4095, iy = ((seed + Math.imul(k, 37) + Math.imul(slot + 1, 1021)) >>> 0) & 4095;
    const j = (lerp(NZ[ix], NZ[iy], ut) * (1 / 127.5) - 1) * 2.2 * S.jA * Math.min(1, (d - R0) * 0.125);
    const lat = env * w + bs * f.fan * fz * (d - R0) * om * om + j;
    MX[k] = CX + ux * d + vx * lat; MY[k] = CY + uy * d + vy * lat;
    const pad = PADF[sq];
    const nb = cl((d - R0) * (1 / 16), 0, 1), nbs = nb * nb * (3 - 2 * nb);
    let iv = ibase * bq * (1 - 0.45 * cl((d - 15) * (1 / 85), 0, 1)) * (1 + 0.2 * pad) * (1 - (0.3 + 0.3 * p) * (1 - nbs));
    if (limited) { const tp = (n - k) * (1 / (0.28 * n)); if (tp < 1) iv *= tp; }
    MI[k] = iv;
    MS[k] = sbase * (1 + 0.3 * pad) * (1 - 0.25 * Math.min(1, d * (1 / 90)));
  }
  const m = n + 1;
  stroke(acc, MX, MY, MI, MS, m, alpha);

  const fk = S.fk;
  if (fk > 0.001) {
    const ba = ang1024(ux, uy);
    for (let j = 0; j < NFK; j++) {
      const o = j * FPS, fp = f.fp;
      const k0 = cl(floor(fp[o + 1] * (m - 1) + 0.5), 2, m - 3);
      const a = cl((fk - fp[o]) * 6, 0, 1) * cl(S.slots - j, 0, 1) * (1 - sm(0.45, 0.8, (R0 + k0 * stp) * rs * bs)) * (1 - 0.7 * bs);
      if (a < 0.02) continue;
      const len = fp[o + 4] * S.lenS * (0.4 + 0.6 * a);
      const nb2 = branch(S, MX[k0], MY[k0], ba + fp[o + 2] * fp[o + 3], len, fp[o + 5], fp[o + 6], fp[o + 7], clk, MS[k0] * 0.85, MI[k0] * 0.7, 36, seed + j * 977, slot, ut, FX, FY, FI_, FS, FH);
      stroke(acc, FX, FY, FI_, FS, nb2, alpha * a);
      if (fk > 0.5) {
        const a2 = cl((fk - fp[o + 8]) * 5, 0, 1) * a * (1 - 0.8 * p);
        if (a2 >= 0.03) {
          const kq = cl(floor(fp[o + 9] * (nb2 - 1) + 0.5), 1, nb2 - 2);
          const len2 = fp[o + 12] * S.lenS * (0.4 + 0.6 * a2);
          const nt = branch(S, FX[kq], FY[kq], FH[kq] + fp[o + 10] * fp[o + 11], len2, fp[o + 13], fp[o + 14], 0.05, clk, FS[kq] * 0.9, FI_[kq] * 0.7, 32, seed + j * 977 + 31, slot, ut, TX, TY, TI, TS, TH);
          stroke(acc, TX, TY, TI, TS, nt, alpha * a * a2);
        }
      }
    }
  }
}

// the colour of every accumulator value, rebuilt when Gas or Pressure moves
function buildRamp(S, gq, pq) {
  const g = gq / 1024, wB = pq;
  const gs = g * 3, gi = gs < 2 ? floor(gs) : 2, gf = sm(0, 1, gs - gi);
  const col = [0, 1, 2].map((l) => [0, 1, 2].map((c) => lerp(GAS[gi][l][c], GAS[gi + 1][l][c], gf)));
  const R = S.ramp;
  for (let a = 0; a < 1024; a++) {
    const x = a / 256, w1 = sm(0.1, 0.8, x), w2 = sm(0.8, 2.4, x);
    for (let c = 0; c < 3; c++) {
      const mix = (col[0][c] * (1 - w1) + col[1][c] * w1) * (1 - w2) + col[2][c] * w2;
      let vi = floor(x * mix * RG * 256);
      vi = vi > 1024 ? 1024 : vi;
      const tm = (TMA[vi] * (256 - wB) + TMB[vi] * wB) >> 8;
      R[a * 3 + c] = (tm * 255 + 32768) >> 16;
    }
  }
  S.rampG = gq; S.rampP = pq;
}

export function draw(display, params) {
  if (!params.S) init(params);
  const S = params.S;
  const gq = floor(S.g * 1024), pq = floor(S.p * 256);
  if (S.rampG !== gq || S.rampP !== pq) buildRamp(S, gq, pq);
  const acc = S.acc;
  acc.fill(0);

  for (let i = 0; i < S.fil.length; i++) {
    const f = S.fil[i];
    let al = 1;
    if (f.age < FI) { const t = f.age / FI; al = t * t * (3 - 2 * t); }
    if (f.dying >= 0) { const t = f.dying / FO; al *= 1 - t * t * (3 - 2 * t); }
    if (al < 0.01) continue;
    drawFilament(S, f, al * S.swell);
  }

  // the electrode
  const fl = floor(256 * S.flick);
  for (let y = 0; y < BW; y++) {
    const row = (CY - BH + y) * W + CX - BH;
    for (let x = 0; x < BW; x++) acc[row + x] += (BALL[y * BW + x] * fl) >> 8;
  }
  // the pads
  const rpi = S.rp >>> 24;
  for (let f = 0; f < 4; f++) {
    const F = S.fing[f];
    if (F.w < 0.01) continue;
    const wq = floor(256 * F.w * S.swell);
    const px = floor(F.x + 0.5), py = floor(F.y + 0.5);
    for (let y = 0; y < PW; y++) {
      const gy = py - PH + y;
      if (gy < 0 || gy >= H) continue;
      for (let x = 0; x < PW; x++) {
        const gx = px - PH + x;
        if (gx < 0 || gx >= W) continue;
        const i = y * PW + x;
        acc[gy * W + gx] += ((PADV[i] + ((RING[(PADRI[i] - rpi) & 255] * RIPENV[i]) >> 8)) * wq) >> 8;
      }
    }
  }

  const R = S.ramp, hs = floor(S.hz * S.swell);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      let a = acc[i] + ((HAZE[i] * hs) >> 8) + BAY[((y & 3) << 2) | (x & 3)];
      a = a > 1023 ? 1023 : a;
      display.setPixel(x, y, R[a * 3], R[a * 3 + 1], R[a * 3 + 2]);
    }
}
