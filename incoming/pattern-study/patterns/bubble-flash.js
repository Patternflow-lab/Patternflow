// ===== Patternflow pattern =====
// Title:   Bubble Flash
// Family:  sonoluminescence
// Idea:    One gas bubble held in a round flask by a standing sound wave swells and collapses to the Rayleigh-Plesset equation solved live, flashing blue-white at each hard collapse with a shock ring running out across the pressure rings, while a record strip below writes its radius and the rhythm of its flashes as the drive wanders between a glow on every beat and flashes on every second, third or fifth beat.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Rayleigh-Plesset equation (Lord Rayleigh, 1917; Milton Plesset, 1949, from memory), the bifurcations of a driven gas bubble (Werner Lauterborn, 1976, from memory), a single bubble held in a standing sound wave that flashes once a cycle (D. Felipe Gaitan, Lawrence Crum and colleagues, early 1990s, from memory), original code and drawing, pattern round 282
// Round:   282
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Pace=1..3.3, Drive=-1..1, Ringing=-1..1
//
// Knob 1: Hue. Turns the whole palette once round the wheel: blue water, pale cyan glass, a blue-white flash with a violet skirt at 0; the same set a quarter of the way round at 0.25; the start again at 1. A drift of up to 0.07 either way (periods 97 s and 168 s) and the clouds' own turn of up to 0.09 of a wheel move it as well.
// Knob 2: Pace. 1 to 3.3, opening at 2. How fast the sound turns over on the panel: one acoustic period takes 2 / Pace seconds, 2.0 s at 1, 1.0 s at the opening, 0.6 s at 3.3, so a bubble that collapses every beat flashes 0.5, 1 or 1.7 times a second. The record strip scrolls with it, 11 LED to a period (5.3 periods across) and the bars under it 2 LED to a period (29 periods across).
// Knob 3: Drive. -1 to 1, opening at 0. The centre of the sound pressure the bubble is driven with, 0.87 atm at -1, 1.62 atm at the opening and 2.37 atm at 1, carried up and down by three slow sines of 0.62 atm (61.7 s), 0.40 atm (137.3 s) and 0.12 atm (29.3 s), so it ranges about 1.1 atm either way. From rest the bubble only glows once a beat below about 2.1 atm, at strength 0.05 at 0.6 atm and 0.13 at 1.7 (the bubble 4 to 8 LED across); crossing 2.1 atm it ignites and then collapses to a point every second to fifth beat with a flash of 0.3 to 1, and it stays lit on the way back down until the jitter in the drive lets it fall off. At -1 it mostly glows; at 1 it is mostly lit, the bubble 20 to 35 LED across between collapses.
// Knob 4: Ringing. -1 to 1, opening at 0.06. The standing wave in the flask: 2.2 pressure rings from the middle to the wall at -1, 4.7 at the opening and 7.0 at 1, faint and broad at -1 (strength 0.1) and thin and bright at 1 (up to 1), and the water itself 0.72 as bright at -1 and 1.32 at 1.

// The model. A gas bubble in water, R(t) its radius, is driven by the sound pressure P_a sin(2 pi f t) at the middle of the flask, and
//   R R'' + 3/2 R'^2 = (1/rho) [ p_g(R) - p_0 - P_a sin(2 pi f t) - 4 mu R'/R - 2 sigma/R ],   p_g = p_g0 (R0 / R)^(3 gamma).
// That is the Rayleigh-Plesset equation for incompressible water and a polytropic gas, as it stands, with nothing added to it: no hard core, no sound radiated away, no heat
// leaving the gas. rho = 998 kg/m3, p_0 = 1 atm, sigma = 0.0725 N/m, mu = 0.001 Pa s, gamma = 1.4, R0 = 10 um at rest, f = 350 kHz. It is solved in dimensionless form
// (x = R / R0, time in acoustic periods) with the adaptive Dormand-Prince Runge-Kutta pair, local error 3e-7, steps from 1e-9 to 0.02 of a period: about 50 steps
// in a quiet period and 170 to 290 in one with a collapse, where the wall speed passes 100 R0 f and sometimes 10,000.
// 10 um at 350 kHz is not the experiment (single-bubble sonoluminescence is run at about 4.5 um and 26 kHz; 10 um at 26 kHz gave expansions to 50 R0 and nothing to draw). The numbers were
// found by scanning for a place where this equation shows bifurcations: the bubble's own resonance is near 330 kHz, and with f a little above it a gentle swelling gives way, as the drive passes
// about 2.1 atm, to a large bubble that rings once every second to fifth period (the period-three ranges of Lauterborn's diagrams among them). The equation has many such
// rhythms at one pressure and which one it sits in depends on how it got there, so a slow sweep up and down gives different ones, and the drive's amplitude is jittered by 4 per
// cent (rms) from one period to the next so that it hops between them and does not lock into one for a quarter of an hour. Without that jitter it stays on the five-beat rhythm from
// 2.5 atm to 0.3 atm, because the model has no damping to speak of. A clean cascade of flashes (every beat, then every second beat, then every fourth, then no rule) did not turn up
// as the pressure rises: what a sweep shows is the glow, the ignition, rhythms of 2 to 5 beats and gaps of mixed length.
// A collapse is the moment R' turns from negative to positive. Its flash strength is read from the speed the wall had on the way in, |R'| in units of R0 f, s = smoothstep(0.2, 3.8,
// log10 |R'|): 0.05 to 0.13 for the glow of a bubble that only swells, 0.3 to 0.5 at |R'| of 100 to 300, 0.9 at 1000 and 1 above 10,000. It is a rank for the picture and not a
// luminosity: the incompressible equation lets the wall go supersonic and a real bubble would radiate that away. A collapse that takes R below 0.002 R0 (once in about
// a quarter of an hour at the fastest Pace and highest Drive) is drawn as a flash of 1 and the bubble starts again from rest.
// What the picture adds, and the model does not have. The sound field is a spherical standing wave drawn as cos(k r) over a slowly falling envelope, signed by the
// drive and kept 0.24 to 1 of its size by the sin(2 pi f t) of the equation, so the rings breathe in step with the pressure the bubble feels and never vanish; the ring count,
// the centre of the rings and f itself wander on sines of 37 to 211 s (f by 4 per cent, which moves the bifurcations and keeps the sweep from coming round again). The bubble is
// drawn at r = 5.0 R^0.62 LED so that R from 0.002 to 9 fits between a dot and the flask, and on a frame where a collapse happened at the smallest radius of that frame, so the pinch shows.
// The shock ring (36 LED a second, gone in 1.1 s), the violet skirt of the flash, the glass of the flask, the clouds, and the record strip are drawing.
// The clouds: two grids of 6 x 11 slow random variables (each forgets itself in 15 s), smoothly interpolated over the whole panel, one lifting the brightness by up to 0.4 and one turning
// the colour round the grey axis by up to 0.09 of a wheel. They exist so that a frame never comes round again whatever rhythm the bubble is in.
// Below, the record strip: R(t) on a log scale from 0.11 to 9 as a 2 LED line (the dim band across it is the radius at rest), a pale bar through it at each flash, and under it a bar
// for every acoustic period, as tall as the strongest flash in that period and a short stub where there was none, so a flash on every second beat reads as tall, stub, tall, stub.
// The bar at the right edge is the pressure now, from 0.2 atm at the foot to 3.2 atm at the top.

const W = 64, H = 128;
const { floor, sqrt, exp, log, log10, sin, cos, min, max, abs, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const fr = (v) => v - floor(v);

function hsv(h, s, v, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  o[0] = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  o[1] = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  o[2] = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

// ---- the physics (SI, then made dimensionless in setCoefs)
const R0 = 10e-6, F0 = 350e3;
const RHO = 998, P0 = 101325, SIG = 0.0725, MU = 0.001, GAM = 1.4;
const NZ = 0.04;                               // the drive's amplitude jitter from one period to the next
const RTOL = 3e-7, HMAX = 0.02, HMIN = 1e-9;
const XFLOOR = 2e-3;

// ---- the drawing
const CX = 31.5, CY = 31.5, RF = 29;          // the flask
const RB0 = 5.0, RBP = 0.62, RBCAP = 25;       // bubble radius in LED = RB0 R^RBP
const TX0 = 0, TX1 = 58, TY0 = 67, TY1 = 106;  // the trace
const CPP = 11;                                // trace columns to an acoustic period
const BPP = 66;                                // fine bins to a period (6 to a column)
const NBIN = BPP * 8;
const HY0 = 109, HY1 = 126;                    // the bar strip (rows)
const NCYC = 64;
const DX0 = 59, DX1 = 62;                      // the pressure bar (columns)
const DY0 = 67, DY1 = 126;
const LN_LO = log(0.11), LN_HI = log(9);
const PA_LO = 0.2, PA_HI = 3.2;
const SPEED_SHOCK = 36, LIFE_SHOCK = 1.1, LIFE_FLASH = 0.22;
const PRE = 40;                                // seconds of panel time run before the first frame
const T0 = 72;                                 // where the slow drive sines stand at that first frame

const yR = (R) => TY1 - ((log(R) - LN_LO) / (LN_HI - LN_LO)) * (TY1 - TY0);

// Clouds of light and colour on the whole panel. Two grids of 6 x 11 nodes, 12.7 LED apart, each node a slow random variable of unit
// spread (it forgets itself in 15 s and is smoothed over 3 s), run through smooth interpolation: one grid lifts the brightness, the other turns
// the colour round the grey axis, which leaves the brightness alone. Frames more than 20 s apart differ in about 130 independent numbers.
const NXN = 6, NYN = 11, NNODE = NXN * NYN, TAU_C = 15, TAU_S = 3;
const GNX = 17, GNY = 33, HUE_TURN = 0.07, LFB = 0.40;
function stepClouds(S, d) {
  const a = exp(-d / TAU_C), sg = sqrt(1 - a * a), sk = 1 - exp(-d / TAU_S);
  for (let i = 0; i < 2 * NNODE; i++) {
    S.cu[i] = S.cu[i] * a + sg * randn();
    S.cv[i] += (S.cu[i] - S.cv[i]) * sk;
  }
}
function cloudAt(arr, off, x, y) {
  const fx = cl(x / 12.7, 0, NXN - 1.001), fy = cl(y / 12.7, 0, NYN - 1.001);
  const ix = floor(fx), iy = floor(fy);
  let u = fx - ix, v = fy - iy;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const i = off + iy * NXN + ix;
  return (arr[i] * (1 - u) + arr[i + 1] * u) * (1 - v) + (arr[i + NXN] * (1 - u) + arr[i + NXN + 1] * u) * v;
}
function buildField(S) {
  for (let gy = 0; gy < GNY; gy++)
    for (let gx = 0; gx < GNX; gx++) {
      const i = gy * GNX + gx;
      S.gl[i] = cl(cloudAt(S.cv, 0, gx * 4, gy * 4), -2.2, 2.2);
      const hn = cloudAt(S.cv, NNODE, gx * 4, gy * 4);
      const a = TAU * HUE_TURN * 1.3 * Math.tanh(hn / 1.3);
      S.gc[i] = cos(a);
      S.gs[i] = sin(a);
    }
}
const FS = [0, 0, 0];
function sampleField(S, x, y) {
  const fx = (x + 0.5) / 4, fy = (y + 0.5) / 4;
  const gx = min(floor(fx), GNX - 2), gy = min(floor(fy), GNY - 2), u = fx - gx, v = fy - gy;
  const i = gy * GNX + gx;
  const w00 = (1 - u) * (1 - v), w10 = u * (1 - v), w01 = (1 - u) * v, w11 = u * v;
  FS[0] = S.gl[i] * w00 + S.gl[i + 1] * w10 + S.gl[i + GNX] * w01 + S.gl[i + GNX + 1] * w11;
  FS[1] = S.gc[i] * w00 + S.gc[i + 1] * w10 + S.gc[i + GNX] * w01 + S.gc[i + GNX + 1] * w11;
  FS[2] = S.gs[i] * w00 + S.gs[i + 1] * w10 + S.gs[i + GNX] * w01 + S.gs[i + GNX + 1] * w11;
}
// a turn of (r, g, b) by the angle whose cosine and sine are c and s, round the grey axis; the mean of the three stays
const HR = [0, 0, 0];
function hueTurn(r, g, b, c, s) {
  const a = (1 - c) / 3, q = 0.5773503 * s;
  HR[0] = r * (c + a) + g * (a - q) + b * (a + q);
  HR[1] = r * (a + q) + g * (c + a) + b * (a - q);
  HR[2] = r * (a - q) + g * (a + q) + b * (c + a);
}

function setCoefs(S, f, pa) {
  const Pi = RHO * R0 * R0 * f * f;
  S.pg0 = (P0 + (2 * SIG) / R0) / Pi;
  S.p0 = P0 / Pi;
  S.vis = (4 * MU * f) / Pi;
  S.sur = (2 * SIG) / (R0 * Pi);
  S.pan = (pa * P0) / Pi;
}

function acc(S, x, v, tau) {
  const pg = S.pg0 * pow(x, -3 * GAM);
  const p = pg - S.p0 - S.pan * S.nz * sin(TAU * tau) - (S.vis * v) / x - S.sur / x;
  return (p - 1.5 * v * v) / x;
}

// Dormand-Prince 5(4): the coefficients
const A21 = 1 / 5;
const A31 = 3 / 40, A32 = 9 / 40;
const A41 = 44 / 45, A42 = -56 / 15, A43 = 32 / 9;
const A51 = 19372 / 6561, A52 = -25360 / 2187, A53 = 64448 / 6561, A54 = -212 / 729;
const A61 = 9017 / 3168, A62 = -355 / 33, A63 = 46732 / 5247, A64 = 49 / 176, A65 = -5103 / 18656;
const B1 = 35 / 384, B3 = 500 / 1113, B4 = 125 / 192, B5 = -2187 / 6784, B6 = 11 / 84;
const E1 = 5179 / 57600, E3 = 7571 / 16695, E4 = 393 / 640, E5 = -92097 / 339200, E6 = 187 / 2100, E7 = 1 / 40;

function randn() {
  let u = Math.random();
  if (u < 1e-9) u = 1e-9;
  return sqrt(-2 * log(u)) * cos(TAU * Math.random());
}

// A collapse that runs the radius down to 0.002 R0 (it takes a drive over 2 atm, once in a quarter of an hour of running at 3.3) is drawn as a full flash,
// and the bubble starts again from its rest radius as a new nucleus.
function resetBubble(S) {
  S.x = 1;
  S.v = 0;
  S.h = 1e-3;
  S.vin = 0;
  S.resets++;
  S.ev.push({ t: S.T, s: 1, x: XFLOOR });
  S.evLog.push({ tau: S.tau, s: 1 });
  S.cyc[floor(S.tau) % NCYC] = 1;
  S.fflash = 1;
}

function binPut(S, k, a, b) {
  const i = ((k % NBIN) + NBIN) % NBIN;
  if (S.binId[i] !== k) {
    S.binId[i] = k;
    S.binLo[i] = 1e9;
    S.binHi[i] = -1e9;
  }
  const lo = a < b ? a : b, hi = a < b ? b : a;
  if (lo < S.binLo[i]) S.binLo[i] = lo;
  if (hi > S.binHi[i]) S.binHi[i] = hi;
}

// one accepted step from (t0, x0, v0) to (t1, x1, v1): bins, collapse events, period bookkeeping
function accepted(S, t0, x0, v0, t1, x1, v1) {
  // the trace bins
  const k0 = floor(t0 * BPP), k1 = floor(t1 * BPP);
  if (k0 === k1) binPut(S, k0, x0, x1);
  else {
    for (let k = k0; k <= k1; k++) {
      const ta = max(t0, k / BPP), tb = min(t1, (k + 1) / BPP);
      const u = (t1 - t0) > 0 ? 1 / (t1 - t0) : 0;
      binPut(S, k, x0 + (x1 - x0) * (ta - t0) * u, x0 + (x1 - x0) * (tb - t0) * u);
    }
  }
  // frame minimum, for the pinch
  if (x1 < S.fmin) S.fmin = x1;
  // the extrema of R: R' crosses zero
  if (v0 >= 0 && v1 < 0) {
    S.vin = 0;
    S.rmaxc = x0;
  }
  if (v1 < S.vin) S.vin = v1;
  if (v0 < 0 && v1 >= 0) {
    const sp = log10(-S.vin + 1e-6);
    const s = sm(0.2, 3.8, sp);
    if (s > 0.03) {
      S.ev.push({ t: S.T, s, x: min(x0, x1) });
      if (S.ev.length > 10) S.ev.shift();
      S.evLog.push({ tau: t1, s });
      if (s > S.cyc[floor(t0) % NCYC]) S.cyc[floor(t0) % NCYC] = s;
      S.fflash = max(S.fflash, s);
    }
    S.vin = 0;
  }
  // a new period begins
  if (floor(t1) > floor(t0)) {
    S.nz = 1 + NZ * randn();
    S.cycN = floor(t1);
    S.cyc[S.cycN % NCYC] = 0;
  }
}

// advance the bubble from its tau to tauEnd
function advance(S, tauEnd) {
  let guard = 0;
  while (S.tau < tauEnd - 1e-12) {
    if (++guard > 6000) {
      S.tau = tauEnd;
      resetBubble(S);
      break;
    }
    const t = S.tau, x = S.x, v = S.v;
    let h = min(S.h, tauEnd - t, HMAX);
    let done = false;
    for (let tries = 0; tries < 45 && !done; tries++) {
      const lastTry = tries === 44;
      const k1x = v, k1v = acc(S, x, v, t);
      const x2 = x + h * A21 * k1x, v2 = v + h * A21 * k1v;
      if (x2 < XFLOOR) { h *= 0.3; continue; }
      const k2x = v2, k2v = acc(S, x2, v2, t + h / 5);
      const x3 = x + h * (A31 * k1x + A32 * k2x), v3 = v + h * (A31 * k1v + A32 * k2v);
      if (x3 < XFLOOR) { h *= 0.3; continue; }
      const k3x = v3, k3v = acc(S, x3, v3, t + h * 0.3);
      const x4 = x + h * (A41 * k1x + A42 * k2x + A43 * k3x), v4 = v + h * (A41 * k1v + A42 * k2v + A43 * k3v);
      if (x4 < XFLOOR) { h *= 0.3; continue; }
      const k4x = v4, k4v = acc(S, x4, v4, t + h * 0.8);
      const x5 = x + h * (A51 * k1x + A52 * k2x + A53 * k3x + A54 * k4x), v5 = v + h * (A51 * k1v + A52 * k2v + A53 * k3v + A54 * k4v);
      if (x5 < XFLOOR) { h *= 0.3; continue; }
      const k5x = v5, k5v = acc(S, x5, v5, t + h * 8 / 9);
      const x6 = x + h * (A61 * k1x + A62 * k2x + A63 * k3x + A64 * k4x + A65 * k5x), v6 = v + h * (A61 * k1v + A62 * k2v + A63 * k3v + A64 * k4v + A65 * k5v);
      if (x6 < XFLOOR) { h *= 0.3; continue; }
      const k6x = v6, k6v = acc(S, x6, v6, t + h);
      const xn = x + h * (B1 * k1x + B3 * k3x + B4 * k4x + B5 * k5x + B6 * k6x), vn = v + h * (B1 * k1v + B3 * k3v + B4 * k4v + B5 * k5v + B6 * k6v);
      if (!(xn >= XFLOOR) || !isFinite(vn)) {
        if (lastTry) { resetBubble(S); done = true; break; }
        h *= 0.3;
        continue;
      }
      const k7v = acc(S, xn, vn, t + h);
      const ex = h * abs((B1 - E1) * k1x + (B3 - E3) * k3x + (B4 - E4) * k4x + (B5 - E5) * k5x + (B6 - E6) * k6x - E7 * vn);
      const ev = h * abs((B1 - E1) * k1v + (B3 - E3) * k3v + (B4 - E4) * k4v + (B5 - E5) * k5v + (B6 - E6) * k6v - E7 * k7v);
      const err = max(ex / (1e-9 + RTOL * max(abs(xn), 1e-3)), ev / (1e-6 + RTOL * max(abs(vn), 1)));
      if (err <= 1 || h < HMIN * 4 || lastTry) {
        const tn = t + h >= tauEnd - 1e-11 ? tauEnd : t + h;
        S.tau = tn;
        S.x = xn;
        S.v = vn;
        S.h = h * cl(0.9 * pow(max(err, 1e-10), -0.2), 0.2, 4);
        accepted(S, t, x, v, tn, xn, vn);
        done = true;
      } else {
        h *= cl(0.9 * pow(max(err, 1e-10), -0.2), 0.2, 0.9);
      }
    }
    if (!done) {
      resetBubble(S);
    }
  }
}

// the slow wander: pressure in atm, frequency in Hz, as functions of panel time (seconds)
function drivePa(S, T, centre) {
  return centre + 0.62 * sin(TAU * T / 61.7 + 0.9) + 0.40 * sin(TAU * T / 137.3 + 3.6) + 0.12 * sin(TAU * T / 29.3 + 5.2);
}
function driveF(T) {
  return F0 * (1 + 0.04 * sin(TAU * T / 83.1 + 1.7));
}

export function setup(params) {
  params.s = {
    T: T0, tau: 0, x: 1, v: 0, h: 1e-3, vin: 0, rmaxc: 1, fmin: 1, fflash: 0, resets: 0,
    pg0: 0, p0: 0, vis: 0, sur: 0, pan: 0, nz: 1,
    binLo: new Float32Array(NBIN).fill(1e9), binHi: new Float32Array(NBIN).fill(-1e9), binId: new Int32Array(NBIN).fill(-1e9),
    cyc: new Float32Array(NCYC), cycN: 0,
    th: [0.3, 2.1], cu: new Float64Array(2 * NNODE), cv: new Float64Array(2 * NNODE), gl: new Float32Array(GNX * GNY), gc: new Float32Array(GNX * GNY), gs: new Float32Array(GNX * GNY), ev: [], evLog: [], fh: 0, pa: 1.6, k: null, first: true, xd: 1, tw: 0,
  };
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) {
    S.k = [0, 2, 0, 0.06];
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] = kv[i];
  } else {
    const al = 1 - exp(-d / 0.25);
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  }
  if (S.first) {
    S.first = false;
    S.T = T0 - PRE;
    for (let a = 0; a < PRE; a += 1 / 30) step(S, 1 / 30);
  }
  step(S, d);
}

function step(S, d) {
  S.T += d;
  for (let i = 0; i < 2; i++) S.th[i] += (TAU * d) / (i === 0 ? 97.3 : 167.9) + 0.12 * sqrt(d) * randn();
  stepClouds(S, d);
  const k = S.k;
  const centre = 1.62 + 0.75 * cl(k[2], -1, 1);
  const pa = max(0.05, drivePa(S, S.T, centre));
  S.pa = pa;
  setCoefs(S, driveF(S.T), pa);
  const period = 2 / cl(k[1], 0.5, 6);
  S.fmin = S.x;
  S.fflash = 0;
  S.fh = 0.05 * sin(TAU * S.T / 47.3 + 0.4) + 0.04 * sin(TAU * S.T / 113.9 + 2.9);
  if (d > 0) advance(S, S.tau + d / period);
  // drop what has flown
  while (S.ev.length && S.T - S.ev[0].t > LIFE_SHOCK) S.ev.shift();
  while (S.evLog.length && S.tau - S.evLog[0].tau > 8) S.evLog.shift();
  // the radius to draw: the pinch if there was a flash this frame
  S.xd = S.fflash > 0 ? min(S.x, S.fmin * 1.05) : S.x;
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const T = S.T, tau = S.tau, k = S.k;
  const Hh = fr(0.6 + k[0] + 0.045 * sin(S.th[0]) + 0.025 * sin(S.th[1]));
  const c = {};
  const mk = (name, dh, s, v) => {
    c[name] = [0, 0, 0];
    hsv(Hh + dh, s, v, c[name]);
  };
  mk("water", 0, 0.88, 0.27);
  mk("wcen", -0.01, 0.76, 0.40);
  mk("out", 0.04, 0.80, 0.20);
  mk("crest", -0.04, 0.34, 1.0);
  mk("rim", -0.08, 0.50, 1.0);
  mk("body", -0.03, 0.62, 0.40);
  mk("core", -0.01, 0.10, 1.0);
  mk("halo", 0.15 + S.fh, 0.62, 1.0);
  mk("shock", 0.06, 0.34, 1.0);
  mk("glass", -0.06, 0.45, 0.80);
  mk("low", 0.03, 0.84, 0.27);
  mk("win", 0.01, 0.80, 0.37);
  mk("hist", 0.02, 0.80, 0.34);
  mk("ref", -0.01, 0.55, 0.60);
  mk("line", -0.07, 0.50, 0.84);
  mk("bar", 0.04, 0.22, 1.0);
  mk("barlo", -0.03, 0.66, 0.72);
  mk("barhi", 0.20, 0.55, 1.0);
  mk("tick", -0.01, 0.60, 0.50);

  buildField(S);
  const ph = TAU * tau;
  const sinp = sin(ph);
  const swing = 0.62 + 0.38 * sinp;
  // the standing wave
  const sharp = 0.5 + 0.5 * cl(k[3], -1, 1);
  const nring = 4.6 + 2.4 * cl(k[3], -1, 1);
  const wob = 1 + 0.12 * sin(TAU * T / 53.7 + 1.1) + 0.07 * sin(TAU * T / 127.1 + 4.2);
  const kk = (TAU * nring * wob) / RF;
  const wx = CX + 1.8 * sin(TAU * T / 37.3 + 0.7), wy = CY + 1.8 * sin(TAU * T / 52.9 + 2.1);
  const dr = cl((S.pa - PA_LO) / (PA_HI - PA_LO), 0, 1);
  const ringGain = (0.7 + 0.3 * dr) * (0.10 + 0.90 * sharp);
  const rexp = 1.5 + 1.7 * sharp;
  const wf = 0.72 + 0.6 * sharp;
  const rb = min(RBCAP, RB0 * pow(S.xd, RBP));
  const ev = S.ev;
  const nev = ev.length;
  // the flashes' envelopes
  const evA = new Float64Array(nev), evR = new Float64Array(nev), evS = new Float64Array(nev), evH = new Float64Array(nev);
  let fl = 0;
  for (let i = 0; i < nev; i++) {
    const age = T - ev[i].t;
    evS[i] = ev[i].s;
    evA[i] = age < 0 ? 0 : (age < 0.03 ? 1 : exp(-(age - 0.03) / 0.045)) * (age < LIFE_FLASH ? 1 : 0);
    evR[i] = rb0(ev[i]) + SPEED_SHOCK * max(age, 0);
    evH[i] = exp(-age / 0.5) * sm(LIFE_SHOCK, LIFE_SHOCK * 0.55, age);
    if (evA[i] > fl) fl = evA[i] * ev[i].s;
  }
  function rb0(e) {
    return RB0 * pow(e.x, RBP) + 1;
  }

  const wc = c.water, wcn = c.wcen, ot = c.out;
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < W; x++) {
      const px = x + 0.5 - CX - 0.5, py = y + 0.5 - CY - 0.5;
      const dd = sqrt(px * px + py * py);
      let r, g, b;
      if (dd < RF + 1.2) {
        // water, brighter near the middle
        const t = sm(0, RF, dd);
        const tex = 0.06 * sin(0.21 * x + T / 9.7) * sin(0.17 * y - T / 13.3 + 1.3) + 0.04 * sin(0.11 * (x + y) + T / 17.9);
        sampleField(S, x, y);
        const lf = FS[0];
        const e = (1 - t * 0.38 + tex + LFB * lf) * wf;
        r = (wcn[0] * (1 - t) + wc[0] * t) * e;
        g = (wcn[1] * (1 - t) + wc[1] * t) * e;
        b = (wcn[2] * (1 - t) + wc[2] * t) * e;
        // the pressure rings
        const wdx = x + 0.5 - wx, wdy = y + 0.5 - wy;
        const wd = sqrt(wdx * wdx + wdy * wdy);
        const q = cos(kk * wd) * (0.32 + 0.68 / (1 + wd / 11)) * swing;
        const L = pow(0.5 + 0.5 * q, rexp) * ringGain * (1 - 0.35 * t);
        r += (c.crest[0] - r) * L;
        g += (c.crest[1] - g) * L;
        b += (c.crest[2] - b) * L;
        // shock rings
        for (let i = 0; i < nev; i++) {
          if (evH[i] <= 0.002) continue;
          const ds = dd - evR[i];
          if (ds > 4 || ds < -4) continue;
          const a = 0.95 * (0.1 + 0.9 * pow(evS[i], 0.9)) * evH[i] * exp(-(ds * ds) / 3.4) * (1 + 2.2 * L);
          r += c.shock[0] * a;
          g += c.shock[1] * a;
          b += c.shock[2] * a;
        }
        // the flash: a core and a violet skirt, and a lift of the water round it
        for (let i = 0; i < nev; i++) {
          const A = evA[i];
          if (A <= 0.003) continue;
          const s = evS[i], rc = 2.0 + 3.2 * s, se = 0.1 + 0.9 * pow(s, 0.9);
          const u = dd / rc;
          const core = A * se * exp(-u * u * 0.8);
          const skirt = A * se * 0.8 * exp(-(dd * dd) / ((3.6 * rc) * (3.6 * rc)));
          const lift = A * se * 0.3 * exp(-(dd * dd) / 300);
          r += c.core[0] * core * 1.1 + c.halo[0] * skirt + c.halo[0] * lift;
          g += c.core[1] * core * 1.1 + c.halo[1] * skirt + c.halo[1] * lift;
          b += c.core[2] * core * 1.1 + c.halo[2] * skirt + c.halo[2] * lift;
        }
        // the bubble: a glass sphere
        const cov = cl(rb - dd + 0.5, 0, 1);
        if (cov > 0) {
          const u = dd / max(rb, 0.5);
          const rim = pow(sm(0.55, 1.0, u), 1.4);
          const hx = (px + rb * 0.38) / (rb * 0.3 + 0.4), hy = (py + rb * 0.38) / (rb * 0.3 + 0.4);
          const spec = exp(-(hx * hx + hy * hy)) * (rb > 2.2 ? 1 : 0.4);
          let br = c.body[0] * (1 - 0.4 * rim) + c.rim[0] * rim * 0.95 + spec * 0.9;
          let bg = c.body[1] * (1 - 0.4 * rim) + c.rim[1] * rim * 0.95 + spec * 0.9;
          let bb = c.body[2] * (1 - 0.4 * rim) + c.rim[2] * rim * 0.95 + spec * 0.9;
          // a flash lights the bubble from inside
          br += c.core[0] * fl * 0.6;
          bg += c.core[1] * fl * 0.6;
          bb += c.core[2] * fl * 0.6;
          r = r * (1 - cov) + br * cov;
          g = g * (1 - cov) + bg * cov;
          b = b * (1 - cov) + bb * cov;
        }
        // the glass wall of the flask
        const wl = exp(-((dd - RF) * (dd - RF)) / 1.3);
        const gl = wl * (0.5 + 0.5 * sin(0.9 + Math.atan2(py, px)));
        r += c.glass[0] * gl * 0.75;
        g += c.glass[1] * gl * 0.75;
        b += c.glass[2] * gl * 0.75;
        // soft edge into the outside
        const outside = sm(RF + 0.2, RF + 1.6, dd);
        if (outside > 0) {
          r = r * (1 - outside) + ot[0] * outside * (0.8 + 0.4 * sm(40, 22, dd));
          g = g * (1 - outside) + ot[1] * outside * (0.8 + 0.4 * sm(40, 22, dd));
          b = b * (1 - outside) + ot[2] * outside * (0.8 + 0.4 * sm(40, 22, dd));
        }
      } else {
        sampleField(S, x, y);
        const sh = 0.75 + 0.5 * sm(44, 30, dd) + 0.05 * sin(0.13 * x - T / 11.3) * sin(0.15 * y + T / 15.1) + LFB * FS[0];
        r = ot[0] * sh;
        g = ot[1] * sh;
        b = ot[2] * sh;
      }
      hueTurn(r, g, b, FS[1], FS[2]);
      display.setPixel(x, y, to8(HR[0]), to8(HR[1]), to8(HR[2]));
    }
  }

  // ---- the record strip
  // trace columns: the range of R each column covers
  const NCOL = TX1 - TX0;
  const yTop = new Float64Array(NCOL), yBot = new Float64Array(NCOL), flashCol = new Float64Array(NCOL + 4);
  const bin0 = floor(tau * BPP);
  for (let ci = 0; ci < NCOL; ci++) {
    const ta = tau - (TX1 - (TX0 + ci) + 0.5) / CPP, tb = tau - (TX1 - (TX0 + ci) - 1 - 0.5) / CPP;
    let lo = 1e9, hi = -1e9;
    const ka = floor(ta * BPP), kb = min(floor(tb * BPP), bin0);
    for (let kq = ka; kq <= kb; kq++) {
      const i = ((kq % NBIN) + NBIN) % NBIN;
      if (S.binId[i] !== kq) continue;
      if (S.binLo[i] < lo) lo = S.binLo[i];
      if (S.binHi[i] > hi) hi = S.binHi[i];
    }
    if (hi < lo) {
      yTop[ci] = 9999;
      yBot[ci] = -9999;
    } else {
      yTop[ci] = yR(max(hi, 0.11)) - 1;
      yBot[ci] = yR(max(lo, 0.11)) + 1;
    }
  }
  // the collapses of the last few periods, each a pale bar through the trace
  for (let ci = 0; ci < NCOL + 4; ci++) flashCol[ci] = 0;
  for (let i = 0; i < S.evLog.length; i++) {
    const e = S.evLog[i];
    const xc = TX1 - (tau - e.tau) * CPP;
    if (xc < TX0 - 2 || xc > TX1 + 1) continue;
    for (let ci = 0; ci < NCOL; ci++) {
      const dxp = TX0 + ci + 0.5 - xc;
      const a = cl(1 - abs(dxp) / 1.5, 0, 1) * (0.25 + 0.75 * e.s);
      if (a > flashCol[ci]) flashCol[ci] = a;
    }
  }

  // the pressure bar
  const dfrac = cl((S.pa - PA_LO) / (PA_HI - PA_LO), 0, 1);
  const dyL = DY1 + 1 - dfrac * (DY1 + 1 - DY0);

  for (let y = 64; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let r, g, b;
      sampleField(S, x, y);
      const lfl = FS[0];
      const lowShade = 0.85 + 0.3 * sm(64, 127, y) + 0.06 * sin(0.17 * x + T / 14.1) * sin(0.2 * y - T / 9.3) + LFB * lfl;
      r = c.low[0] * lowShade;
      g = c.low[1] * lowShade;
      b = c.low[2] * lowShade;
      if (x >= TX0 && x < TX1 && y >= TY0 && y <= TY1) {
        const ci = x - TX0;
        const wsh = 0.9 + 0.12 * sm(TY0, TY1, y) + LFB * 0.9 * lfl;
        r = c.win[0] * wsh;
        g = c.win[1] * wsh;
        b = c.win[2] * wsh;
        // the rest radius, a dim band
        const yr = yR(1);
        const bd = exp(-((y - yr) * (y - yr)) / 2.2);
        r += c.ref[0] * bd * 0.30;
        g += c.ref[1] * bd * 0.30;
        b += c.ref[2] * bd * 0.30;
        // the flash bars
        const fb = flashCol[ci];
        if (fb > 0) {
          r += c.bar[0] * fb * 0.62;
          g += c.bar[1] * fb * 0.62;
          b += c.bar[2] * fb * 0.62;
        }
        // the R(t) line, 2 LED at least
        const cov = cl(min(y + 0.5, yBot[ci]) - max(y - 0.5, yTop[ci]), 0, 1);
        const gw = yTop[ci] < 9000 ? exp(-max(0, max(yTop[ci] - y, y - yBot[ci])) / 1.8) * 0.22 : 0;
        const a = max(cov, gw);
        if (a > 0) {
          const hot = min(1, flashCol[ci] * 1.2);
          const lr = c.line[0] + (c.core[0] - c.line[0]) * hot * 0.5;
          const lg = c.line[1] + (c.core[1] - c.line[1]) * hot * 0.5;
          const lb = c.line[2] + (c.core[2] - c.line[2]) * hot * 0.5;
          r = r * (1 - a) + lr * a;
          g = g * (1 - a) + lg * a;
          b = b * (1 - a) + lb * a;
        }
      } else if (x >= TX0 && x < TX1 && y >= HY0 && y <= HY1) {
        // the bars, one per acoustic period, 2 LED across, scrolling
        r = c.hist[0] * (1 + LFB * 0.9 * lfl);
        g = c.hist[1] * (1 + LFB * 0.9 * lfl);
        b = c.hist[2] * (1 + LFB * 0.9 * lfl);
        const ta = tau - (TX1 - x) / 2, tb = tau - (TX1 - x - 1) / 2;
        let acc = 0, wsum = 0;
        const ca = floor(ta), cb = floor(tb);
        for (let cc = ca; cc <= cb; cc++) {
          if (cc < 0 || cc > S.cycN) continue;
          const w = min(tb, cc + 1) - max(ta, cc);
          if (w <= 0) continue;
          acc += w * S.cyc[cc % NCYC];
          wsum += w;
        }
        if (wsum > 0) {
          const s = acc / wsum;
          const hgt = 2 + 14.2 * pow(s, 0.6);
          const top = HY1 + 1 - hgt;
          const cv = cl(y + 1 - top, 0, 1);
          if (cv > 0) {
            const m = sm(0, 1, s);
            const kr = c.tick[0] + (c.core[0] * 0.95 + c.halo[0] * 0.12 - c.tick[0]) * m;
            const kg = c.tick[1] + (c.core[1] * 0.95 + c.halo[1] * 0.12 - c.tick[1]) * m;
            const kb = c.tick[2] + (c.core[2] * 0.95 + c.halo[2] * 0.12 - c.tick[2]) * m;
            r = r * (1 - cv) + kr * cv;
            g = g * (1 - cv) + kg * cv;
            b = b * (1 - cv) + kb * cv;
          }
        }
      } else if (x >= DX0 && x <= DX1 && y >= DY0 && y <= DY1) {
        // the pressure bar: a track, a fill up to the level, a bright cap
        const yy = y + 0.5;
        const hf = (DY1 + 1 - yy) / (DY1 + 1 - DY0);
        r = c.win[0] * 0.8;
        g = c.win[1] * 0.8;
        b = c.win[2] * 0.8;
        const fill = cl(yy - dyL + 0.5, 0, 1);
        if (fill > 0) {
          const m = sm(0, 1, hf);
          const fr_ = c.barlo[0] + (c.barhi[0] - c.barlo[0]) * m, fg = c.barlo[1] + (c.barhi[1] - c.barlo[1]) * m, fb = c.barlo[2] + (c.barhi[2] - c.barlo[2]) * m;
          const edge = x === DX0 || x === DX1 ? 0.8 : 1;
          r = r * (1 - fill) + fr_ * fill * 0.8 * edge;
          g = g * (1 - fill) + fg * fill * 0.8 * edge;
          b = b * (1 - fill) + fb * fill * 0.8 * edge;
        }
        const cap = exp(-((yy - dyL) * (yy - dyL)) / 1.6);
        r += c.bar[0] * cap * 0.7;
        g += c.bar[1] * cap * 0.7;
        b += c.bar[2] * cap * 0.7;
      }
      hueTurn(r, g, b, FS[1], FS[2]);
      display.setPixel(x, y, to8(HR[0]), to8(HR[1]), to8(HR[2]));
    }
  }
}

function to8(v) {
  v = v * 255;
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}
