// ===== Patternflow pattern =====
// Title:   Stability Lobes
// Family:  odestability
// Idea:    The complex plane stands up the tall panel and is painted by one number at every LED, how much a Runge-Kutta step multiplies a mode by: calm blue-violet that darkens toward the centre where the step shrinks it, ember red to amber that brightens with the growth where it blows up, a bold line between them, and the nested regions of orders 1 to 4 drawn as pastel contours, while a cloud of eigenvalues, an advection-diffusion spectrum bent into a parabola, is scaled by a step size that breathes and every glowing node turns hot with a streak the moment it leaves the region.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: absolute stability of ODE solvers: Germund Dahlquist tested a method on y' = lambda y (1963), so that one step of a one-step method multiplies the mode by a function R(h lambda) and the method is stable where |R| < 1. For the explicit Runge-Kutta methods of order 1 to 4 (Euler, Heun, and the classical four-stage method) R is the exponential series cut after the term of that order, 1 + z + z^2/2 + ..., so the stability regions are a disc, a lens, a taller lobe and a four-lobed clover that reaches -2.785 on the real axis and 2.935 up the imaginary axis (measured here). The eigenvalue cloud is the spectrum of a discretised advection-diffusion operator, lambda_k = -nu k^2 + i c k. Simplified to a continuous order made by weighting the last terms of the series.
// Round:   300
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Step=0.8..3.4, Order=-1..1, Advection=-1..1
//
// Knob 1: Hue. A turn added to every hue of the picture, ground, lines and nodes together. At 0 the inside runs from lavender (hue 0.76) at the line to deep indigo (0.66) at the roots of R, the outside from crimson (0.975) to orange (0.06), the nodes are cyan (0.5) turning cream, and the four order contours are mint (0.42), sky (0.55), lilac (0.78) and rose (0.92). At 0.25 the inside is maroon and the outside lime green, at 0.5 olive and teal, at 0.75 a teal inside and violet outside.
// Knob 2: Step. The mean step size, 0.8 to 3.4, opening at 2. The twelve nodes (k = 1 to 6 and their conjugates) sit at |z| up to h = 1.3 x Step x e^s, with the breathing s described below swinging between -0.74 and 0.74, so h runs 0.48 to 2.1 times its mean. Over 300 s the number of nodes past the line averages 0 at 0.8, 1.7 at 2 and 5.0 at 3.4, and at least one is out for 0, 59 and 96 percent of the time: at the lowest setting the cloud is a bead chain that never leaves the region, at the highest the outer nodes burn almost all the time.
// Knob 3: Order. The order p of the method, 1 at -1, 3 at 0 and 4 at 1 (p = 3 + 2 K3 below 0, 3 + K3 above), continuous in between: the terms of 1 + z + z^2/2 + z^3/6 + z^4/24 past the order are weighted by the fraction, so p = 2.5 is Heun with half of the cubic term. The region has 1124 LED at p = 1, 2124 at 2, 3298 at 3 and 4582 at 4, and swells past both neighbours between them (3724 at 1.5, 4610 at 2.6, 5612 at 3.6) before the next term folds it in, always as one piece. A wander of 0.08 and 0.05 on two slow rates moves the lobes by a LED or two when the knob is still.
// Knob 4: Advection. How the spectrum lies, from diffusion to advection, as the angle psi = 0.80 + 0.66 K4 between the largest eigenvalue and the negative real axis: 0.14 (8 degrees) at -1, where the nodes lie in a row along the real axis and leave through the left tip of the region, 0.84 (48 degrees) at the opening, and 1.46 (84 degrees) at 1, where they climb the imaginary axis in a column and leave through the top and bottom, which orders 1 and 2 hold hardly any of. psi wanders by 0.11 and 0.07 on two rates of its own.
//
// The plane. Pixel (x, y) is z = ((x + 0.5 - 58) + i (64 - y - 0.5)) / 19, 19 LED to a unit, so the origin is 6 LED from the right edge. The real axis runs across the 64 columns from -3.05 to 0.32 and the imaginary axis up the 128 rows from -3.37 to 3.37. The order 4 region, the widest of the four, ends 5 LED from the left edge and 8 from the top and bottom.
// The method. R(z) = 1 + z + w2 z^2/2 + w2 w3 z^3/6 + w2 w3 w4 z^4/24 with w2 = clamp(p - 1), w3 = clamp(p - 2), w4 = clamp(p - 3), evaluated for every LED together with R'(z) in closed form. |R| is the factor one step multiplies a mode by. Inside (|R| < 1) the colour follows the decay -ln|R| from lavender at the line to deep indigo at the roots (value 0.84 down to 0.38), outside it follows the growth ln|R| from crimson to orange (value 0.44 up to 0.96). Rings of ln|R| in steps of 0.45 flow away from the line on both sides, inward on the decay side and outward on the growth side, and fade out as they come closer than 6.5 LED, gone at 3.5. They shift the colour along its own ramp, so a ring is a deeper or a lighter shade and never a muddier one.
// The lines. (|R| - 1) / |R'| is the distance to the line to first order, so the bold boundary is about 2.4 LED wide with a soft edge everywhere, cream over a soft light of its own. For the four whole orders |R_k'| = |R_(k-1)|, and each boundary |R_k| = 1 is a 1.8 LED line in its own pastel (mint, sky, lilac, rose) at 70 percent, so the nested lobes read as shapes and the live region is seen moving through them.
// The spectrum. lambda_k = -nu k^2 + i c k for k = +-1 to +-6, written z = h (-cos(psi) (k/6)^2 + i sin(psi) k/6). The breathing is s = 0.34 sin(0.1571 t + 0.5) + 0.22 sin(0.2630 t + 2.1) + 0.12 sin(0.4419 t + 4.0) + 0.06 sin(0.7137 t + 1.0), and no ratio of its rates is a whole number. A node is a soft 3 LED disc with a dark halo under it, cyan while |R| < 1. Its heat follows ln|R|: it rises within a quarter second of the crossing, to cream with a red halo and a streak that keeps 4 s of its path, and falls back over a second after it returns; a ring runs out at every crossing, amber when it leaves the region and cyan when it comes back. A node that stays out for about a second grows an amber flare up to 10 LED across and sends a pale ring out every 0.6 to 1 s. A faint curve through the nodes draws the whole parabola.
// The heat. The mean heat of the twelve nodes tints the whole ground, so that the growth ramp runs 1.5 times as fast outside and the inside dims by 12 percent when most nodes are out, and the outer rings flow up to 4 times faster. Step and Advection move the picture through this as well as through the nodes.
// The weather. Twenty-four travelling waves of 18 to 49 LED, with their own directions, rates (0.08 to 0.48 rad/s) and phases, are summed on a 2 LED grid, squashed to 1.5 tanh(n / 1.5), and shift the colour ramp (0.18 inside, 0.26 outside), the value (0.1) and a little of the hue. It is the one part of the picture with many independent parts, and the reason recur is above 0.4: the step, the order and the tilt alone are four numbers, and a picture of four numbers comes back.
// Why it does not come back. The step, the order, the tilt and the ring phase run on rates that share no period, the heat, flares and streaks are the history of the path, and the weather has twenty-four phases. Everything that accumulates is clamped: heat and flare to 0..1, a ring lives 0.9 s, a streak 4 s. The clock starts 78.5 s into the breathing, rising, so the first frame already has two nodes out with a streak behind them. A 240 s run at the five test places gives recur of 0.54 at the opening, 0.49 at all minimum, 0.48 at all maximum and 0.43 and 0.51 at two random places.

const W = 64, H = 128, NP = W * H;
const SC = 19, X0 = 58, Y0 = 64;
const NM = 6, NN = 2 * NM;
const TL = 40, TDT = 0.1;
const NW = 24, GW = 33, GH = 65;
const { floor, sqrt, sin, cos, exp, log, min, max, abs, PI } = Math;
const TP = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));

function hsv(h, s, v, out) {
  h = h - floor(h);
  for (let i = 0; i < 3; i++) {
    const k = (5 - 2 * i + h * 6) % 6;
    out[i] = v - v * s * max(0, min(k, 4 - k, 1));
  }
}

export function setup(params) {
  const S = {
    T: 0, hue: 0, warm: false, lutHue: -9, phIn: 0, phOut: 0, heat: 0, tAcc: 0,
    stepK: 2, pk: 3, psiK: 0.8,
    hs: 2, p: 3, psi: 0.8, w2: 1, w3: 1, w4: 0,
    nx: new Float32Array(NN), ny: new Float32Array(NN), nhot: new Float32Array(NN), namp: new Float32Array(NN), ntm: new Float32Array(NN), nin: new Uint8Array(NN),
    tx: new Float32Array(NN * TL), ty: new Float32Array(NN * TL), th: new Float32Array(NN * TL), thead: 0,
    rings: [],
    lin: new Float32Array(256 * 3), lout: new Float32Array(256 * 3),
    gcol: new Float32Array(12), tmp: [0, 0, 0], tmp2: [0, 0, 0],
    rgb: new Float32Array(NP * 3), out: new Uint8Array(NP * 3),
    curve: new Float32Array(2 * 49), curveHot: new Float32Array(49),
    nz: new Float32Array(GW * GH), nz2: new Float32Array(GW * GH),
    wa: new Float32Array(NW), wk: new Float32Array(NW * 2), ww: new Float32Array(NW), wp: new Float32Array(NW),
    cA: new Float32Array(NW * GW), sA: new Float32Array(NW * GW), cB: new Float32Array(NW * GH), sB: new Float32Array(NW * GH),
  };
  // the ground's weather: NW travelling waves of 18 to 49 LED, each with its own direction, rate and phase
  let aa = 0;
  for (let w = 0; w < NW; w++) {
    const fr = (v) => v - floor(v);
    const lam = 18 * Math.pow(2.7, fr(0.7548777 * (w + 1)));
    const th = TP * fr(0.6180340 * (w + 1) + 0.1);
    S.wk[w * 2] = TP / lam * cos(th);
    S.wk[w * 2 + 1] = TP / lam * sin(th);
    S.ww[w] = (0.08 + 0.4 * fr(0.5698403 * (w + 1) + 0.3)) * (w % 2 ? 1 : -1);
    S.wp[w] = TP * fr(0.4142136 * (w + 1) + 0.2);
    S.wa[w] = 1;
    aa += S.wa[w] * S.wa[w] / 2;
  }
  for (let w = 0; w < NW; w++) {
    S.wa[w] /= sqrt(aa);
    for (let i = 0; i < GW; i++) {
      const a = S.wk[w * 2] * 2 * i;
      S.cA[w * GW + i] = cos(a);
      S.sA[w * GW + i] = sin(a);
    }
  }
  params.s = S;
}

// The palette for one hue turn: two lookup tables on the decay and the growth, the four contour colours.
function palette(S) {
  const h0 = S.hue, c = S.tmp;
  for (let i = 0; i < 256; i++) {
    const u = i / 255;
    S.lin[i * 3] = 0.76 - 0.10 * u + h0;
    S.lin[i * 3 + 1] = 0.46 + 0.40 * u;
    S.lin[i * 3 + 2] = 0.84 - 0.46 * u;
    S.lout[i * 3] = 0.975 + 0.085 * u * u + h0;
    S.lout[i * 3 + 1] = 0.93 - 0.05 * u;
    S.lout[i * 3 + 2] = 0.44 + 0.52 * Math.pow(u, 0.8);
  }
  const gh = [0.42, 0.55, 0.78, 0.92];
  for (let k = 0; k < 4; k++) {
    hsv(gh[k] + h0, 0.5, 0.97, c);
    S.gcol[k * 3] = c[0]; S.gcol[k * 3 + 1] = c[1]; S.gcol[k * 3 + 2] = c[2];
  }
  S.lutHue = h0;
}

// Step, order and tilt at clock T, each a few sines whose rates share no period.
function params_at(S, T) {
  const sS = 0.34 * sin(0.1571 * T + 0.5) + 0.22 * sin(0.2630 * T + 2.1) + 0.12 * sin(0.4419 * T + 4.0) + 0.06 * sin(0.7137 * T + 1.0);
  S.hs = 1.3 * S.stepK * exp(sS);
  let p = S.pk + 0.08 * sin(0.0931 * T + 1.3) + 0.05 * sin(0.1789 * T + 3.7);
  if (p < 1) p = 2 - p;
  if (p > 4) p = 8 - p;
  S.p = p;
  S.w2 = cl(p - 1, 0, 1);
  S.w3 = cl(p - 2, 0, 1);
  S.w4 = cl(p - 3, 0, 1);
  S.psi = cl(S.psiK + 0.11 * sin(0.0617 * T + 0.9) + 0.07 * sin(0.1303 * T + 2.9), 0.10, 1.47);
}

// ln|R(z)| for the live order.
function lnR(S, zr, zi) {
  const z2r = zr * zr - zi * zi, z2i = 2 * zr * zi;
  const z3r = z2r * zr - z2i * zi, z3i = z2r * zi + z2i * zr;
  const z4r = z2r * z2r - z2i * z2i, z4i = 2 * z2r * z2i;
  const a2 = 0.5 * S.w2, a3 = S.w2 * S.w3 / 6, a4 = S.w2 * S.w3 * S.w4 / 24;
  const Rr = 1 + zr + a2 * z2r + a3 * z3r + a4 * z4r, Ri = zi + a2 * z2i + a3 * z3i + a4 * z4i;
  return 0.5 * log(Rr * Rr + Ri * Ri + 1e-12);
}

function nodePos(S, j, out) {
  const k = (j >> 1) + 1, sg = j & 1 ? -1 : 1, ka = k / NM;
  const zr = -S.hs * cos(S.psi) * ka * ka, zi = sg * S.hs * sin(S.psi) * ka;
  out[0] = zr;
  out[1] = zi;
}

const POS = [0, 0];

// One step of the nodes' heat, trail and crossing rings.
function advance(S, dt, quiet) {
  S.T += dt;
  params_at(S, S.T);
  for (let j = 0; j < NN; j++) {
    nodePos(S, j, POS);
    const f = lnR(S, POS[0], POS[1]);
    const x = X0 + SC * POS[0], y = Y0 - SC * POS[1];
    S.nx[j] = x;
    S.ny[j] = y;
    const target = cl(f / 0.2, 0, 1);
    const rate = target > S.nhot[j] ? 4 : 1;
    S.nhot[j] += (target - S.nhot[j]) * (1 - exp(-rate * dt));
    S.namp[j] = cl(S.namp[j] + dt * (f > 0 ? 0.35 + 2.2 * cl(f, 0, 0.5) : -0.45), 0, 1);
    if (!quiet && S.nhot[j] > 0.6) {
      S.ntm[j] += dt * (0.7 + 0.9 * S.namp[j]);
      if (S.ntm[j] >= 1) {
        S.ntm[j] -= 1;
        if (S.rings.length < 40) S.rings.push({ x, y, age: 0, hot: 2 });
      }
    } else if (S.nhot[j] < 0.2) S.ntm[j] = 0.5;
    const inside = S.nin[j];
    if (f > 0.012 && inside === 1) {
      S.nin[j] = 0;
      if (!quiet && S.rings.length < 40) S.rings.push({ x, y, age: 0, hot: 1 });
    } else if (f < -0.012 && inside === 0) {
      S.nin[j] = 1;
      if (!quiet && S.rings.length < 40) S.rings.push({ x, y, age: 0, hot: 0 });
    }
  }
  S.tAcc += dt;
  if (S.tAcc >= TDT) {
    S.tAcc -= TDT;
    S.thead = (S.thead + 1) % TL;
    for (let j = 0; j < NN; j++) {
      const q = j * TL + S.thead;
      S.tx[q] = S.nx[j];
      S.ty[q] = S.ny[j];
      S.th[q] = S.nhot[j];
    }
  }
  for (let i = S.rings.length - 1; i >= 0; i--) {
    S.rings[i].age += dt;
    if (S.rings[i].age > 0.9) S.rings.splice(i, 1);
  }
  let hs = 0;
  for (let j = 0; j < NN; j++) hs += S.nhot[j];
  const ht = cl(hs / NN * 2.2, 0, 1);
  S.heat += (ht - S.heat) * (1 - exp(-1.6 * dt));
  const wob = 1 + 0.25 * sin(0.083 * S.T + 0.4) + 0.12 * sin(0.151 * S.T + 2.2);
  S.phIn += dt * 0.5 * wob;
  S.phOut += dt * (0.35 + 1.1 * S.heat) * wob;
}

// The weather: two unit-variance sums of the waves, the second with the sign of every other pair flipped so that the two are nearly independent, on a grid of 2 LED into S.nz and S.nz2.
function weather(S) {
  const T = S.T, nz = S.nz, nz2 = S.nz2, cA = S.cA, sA = S.sA, cB = S.cB, sB = S.sB, wa = S.wa;
  for (let w = 0; w < NW; w++) {
    const ky = S.wk[w * 2 + 1], o = S.ww[w] * T - S.wp[w];
    for (let j = 0; j < GH; j++) {
      const b = ky * 2 * j - o;
      cB[w * GH + j] = cos(b);
      sB[w * GH + j] = sin(b);
    }
  }
  for (let j = 0; j < GH; j++) {
    for (let i = 0; i < GW; i++) {
      let v = 0, v2 = 0;
      for (let w = 0; w < NW; w++) {
        const t = wa[w] * (cA[w * GW + i] * cB[w * GH + j] - sA[w * GW + i] * sB[w * GH + j]);
        v += t;
        if (w & 2) v2 -= t; else v2 += t;
      }
      nz[j * GW + i] = v;
      nz2[j * GW + i] = v2;
    }
  }
}

// The field: base colour from ln|R|, rings, the four whole orders and the live boundary.
function field(S) {
  const rgb = S.rgb, lin = S.lin, lout = S.lout, gc = S.gcol, nz = S.nz, nz2 = S.nz2, cp = S.tmp2;
  const w2 = S.w2, a2 = 0.5 * w2, a3 = w2 * S.w3 / 6, a4 = w2 * S.w3 * S.w4 / 24;
  const b1 = w2, b2 = 0.5 * w2 * S.w3, b3 = w2 * S.w3 * S.w4 / 6;
  const phi = S.phIn * TP, pho = S.phOut * TP, DL = 0.45, HT = S.heat;
  const gk = 0.9 * (0.8 + 0.4 * HT), vi = 1 - 0.12 * HT;
  const h0 = S.hue, cr = S.tmp;
  hsv(0.12 + h0, 0.18, 1, cr);
  const cr0 = cr[0], cr1 = cr[1], cr2 = cr[2];
  for (let y = 0; y < H; y++) {
    const zi = (Y0 - (y + 0.5)) / SC;
    const gy = (y + 0.5) * 0.5, j0 = floor(gy), fy = gy - j0, rw = j0 * GW;
    for (let x = 0; x < W; x++) {
      const zr = (x + 0.5 - X0) / SC;
      const gx = (x + 0.5) * 0.5, i0 = floor(gx), fx = gx - i0, q = rw + i0;
      const nwr = (nz[q] * (1 - fx) + nz[q + 1] * fx) * (1 - fy) + (nz[q + GW] * (1 - fx) + nz[q + GW + 1] * fx) * fy;
      const nw2r = (nz2[q] * (1 - fx) + nz2[q + 1] * fx) * (1 - fy) + (nz2[q + GW] * (1 - fx) + nz2[q + GW + 1] * fx) * fy;
      const nw = 1.5 * Math.tanh(nwr / 1.5), nw2 = 1.5 * Math.tanh(nw2r / 1.5);
      const z2r = zr * zr - zi * zi, z2i = 2 * zr * zi;
      const z3r = z2r * zr - z2i * zi, z3i = z2r * zi + z2i * zr;
      const z4r = z2r * z2r - z2i * z2i, z4i = 2 * z2r * z2i;
      const Rr = 1 + zr + a2 * z2r + a3 * z3r + a4 * z4r, Ri = zi + a2 * z2i + a3 * z3i + a4 * z4i;
      const Dr = 1 + b1 * zr + b2 * z2r + b3 * z3r, Di = b1 * zi + b2 * z2i + b3 * z3i;
      const m2 = Rr * Rr + Ri * Ri + 1e-12, m = sqrt(m2), dm = sqrt(Dr * Dr + Di * Di);
      const f = 0.5 * log(m2);
      // rings of ln|R|, flowing away from the line on both sides; they shift the colour along its ramp, so a ring is a deeper or a lighter shade and never a muddier one
      const gap = DL * SC * m / (dm + 1e-6);
      const fade = cl((gap - 3.5) / 3, 0, 1);
      let r, g, b;
      if (f < 0) {
        const u = cl(1 - exp(1.1 * f) + 0.09 * fade * cos(TP * f / DL + phi) + 0.18 * nw, 0, 1);
        const i3 = (u * 255 | 0) * 3;
        hsv(lin[i3] + 0.02 * nw2, lin[i3 + 1], lin[i3 + 2] * vi * (1 + 0.11 * nw), cp);
        r = cp[0]; g = cp[1]; b = cp[2];
      } else {
        const u = cl(1 - exp(-gk * f) + 0.16 * fade * cos(TP * f / DL - pho) + 0.26 * nw, 0, 1);
        const i3 = (u * 255 | 0) * 3;
        hsv(lout[i3] + 0.01 * nw2, lout[i3 + 1], lout[i3 + 2] * (1 + 0.1 * nw), cp);
        r = cp[0]; g = cp[1]; b = cp[2];
      }
      // the four whole orders
      const R1r = 1 + zr, R1i = zi;
      const R2r = R1r + 0.5 * z2r, R2i = R1i + 0.5 * z2i;
      const R3r = R2r + z3r / 6, R3i = R2i + z3i / 6;
      const R4r = R3r + z4r / 24, R4i = R3i + z4i / 24;
      const q1 = R1r * R1r + R1i * R1i, q2 = R2r * R2r + R2i * R2i, q3 = R3r * R3r + R3i * R3i, q4 = R4r * R4r + R4i * R4i;
      for (let k = 0; k < 4; k++) {
        const q = k === 0 ? q1 : k === 1 ? q2 : k === 2 ? q3 : q4;
        if (q < 0.4 || q > 2.6) continue;
        const dd = k === 0 ? 1 : sqrt(k === 1 ? q1 : k === 2 ? q2 : q3);
        const d = (sqrt(q) - 1) * SC / max(dd, 0.08);
        const cv = cl((0.9 - abs(d)) / 0.8 + 0.5, 0, 1) * 0.7;
        if (cv > 0) {
          r += (gc[k * 3] - r) * cv; g += (gc[k * 3 + 1] - g) * cv; b += (gc[k * 3 + 2] - b) * cv;
        }
      }
      // the live boundary
      const d = (m - 1) * SC / max(dm, 0.08);
      const ad = abs(d);
      if (ad < 7) {
        const gl = 0.22 * exp(-ad * ad / 11);
        r += cr0 * gl; g += cr1 * gl; b += cr2 * gl;
        const cv = cl((1.2 - ad) / 1.0 + 0.5, 0, 1);
        if (cv > 0) {
          r += (cr0 - r) * cv; g += (cr1 - g) * cv; b += (cr2 - b) * cv;
        }
      }
      const o = (y * W + x) * 3;
      rgb[o] = r; rgb[o + 1] = g; rgb[o + 2] = b;
    }
  }
}

// A soft capsule from (x0, y0) to (x1, y1), half width hw, mixed in at alpha a.
function seg(S, x0, y0, x1, y1, hw, c0, c1, c2, a) {
  const R = hw + 1.2;
  if (max(x0, x1) < -R || min(x0, x1) > W + R || max(y0, y1) < -R || min(y0, y1) > H + R) return;
  const rgb = S.rgb;
  const xa = max(0, floor(min(x0, x1) - R)), xb = min(W - 1, floor(max(x0, x1) + R));
  const ya = max(0, floor(min(y0, y1) - R)), yb = min(H - 1, floor(max(y0, y1) + R));
  const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy + 1e-9;
  for (let y = ya; y <= yb; y++) {
    const qy = y + 0.5 - y0;
    for (let x = xa; x <= xb; x++) {
      const qx = x + 0.5 - x0;
      let t = (qx * dx + qy * dy) / l2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = qx - t * dx, ey = qy - t * dy;
      const d = sqrt(ex * ex + ey * ey);
      const cv = cl((hw - d) / 0.9 + 0.5, 0, 1) * a;
      if (cv <= 0) continue;
      const o = (y * W + x) * 3;
      rgb[o] += (c0 - rgb[o]) * cv; rgb[o + 1] += (c1 - rgb[o + 1]) * cv; rgb[o + 2] += (c2 - rgb[o + 2]) * cv;
    }
  }
}

function overlay(S) {
  const rgb = S.rgb, h0 = S.hue, c = S.tmp;
  // the whole spectrum as a faint curve through the nodes
  const cur = S.curve, ch = S.curveHot;
  for (let i = 0; i < 49; i++) {
    const ka = (i - 24) / 24;
    const zr = -S.hs * cos(S.psi) * ka * ka, zi = S.hs * sin(S.psi) * ka;
    cur[i * 2] = X0 + SC * zr;
    cur[i * 2 + 1] = Y0 - SC * zi;
    ch[i] = cl(lnR(S, zr, zi) / 0.2, 0, 1);
  }
  for (let i = 0; i < 48; i++) {
    const hot = 0.5 * (ch[i] + ch[i + 1]);
    hsv((hot > 0.5 ? 0.09 : 0.58) + h0, 0.12 + 0.5 * hot, 1, c);
    seg(S, cur[i * 2], cur[i * 2 + 1], cur[i * 2 + 2], cur[i * 2 + 3], 1.0, c[0], c[1], c[2], 0.2 + 0.2 * hot);
  }
  // streaks: the last 4 s of each node's path, hot where it was past the line
  for (let j = 0; j < NN; j++) {
    for (let i = 0; i < TL - 1; i++) {
      const q0 = j * TL + ((S.thead - i + TL) % TL), q1 = j * TL + ((S.thead - i - 1 + TL * 2) % TL);
      const a = i / (TL - 1), fa = Math.pow(1 - a, 1.3);
      const hot = S.th[q1];
      const al = (0.18 + 0.8 * hot) * fa;
      if (al < 0.03) continue;
      if (hot > 0.15) {
        const e = cl(a * 1.3, 0, 1);
        hsv(0.14 - 0.1 * e + h0, 0.3 + 0.6 * e, 1, c);
      } else hsv(0.53 + h0, 0.4, 1, c);
      seg(S, S.tx[q0], S.ty[q0], S.tx[q1], S.ty[q1], 1.25 * (1 - 0.4 * a), c[0], c[1], c[2], al);
    }
  }
  // the flare of a node that has been blowing up for a while
  hsv(0.06 + h0, 0.85, 1, c);
  const fl0 = c[0], fl1 = c[1], fl2 = c[2];
  for (let j = 0; j < NN; j++) {
    const e = S.namp[j];
    if (e < 0.02) continue;
    const x = S.nx[j], y = S.ny[j], rad = 3 + 7 * e, rr = rad * 1.9;
    if (x < -rr || x > W + rr || y < -rr || y > H + rr) continue;
    const x0 = max(0, floor(x - rr)), x1 = min(W - 1, floor(x + rr)), y0 = max(0, floor(y - rr)), y1 = min(H - 1, floor(y + rr));
    for (let yy = y0; yy <= y1; yy++) {
      const dy = yy + 0.5 - y;
      for (let xx = x0; xx <= x1; xx++) {
        const dx = xx + 0.5 - x;
        const a = 0.5 * e * exp(-(dx * dx + dy * dy) / (rad * rad));
        const o = (yy * W + xx) * 3;
        rgb[o] += fl0 * a; rgb[o + 1] += fl1 * a; rgb[o + 2] += fl2 * a;
      }
    }
  }
  // shadows under the nodes, then halos and cores
  for (let j = 0; j < NN; j++) {
    const x = S.nx[j], y = S.ny[j];
    if (x < -6 || x > W + 6 || y < -6 || y > H + 6) continue;
    const hot = sm(0.08, 0.6, S.nhot[j]), heatv = S.nhot[j];
    const x0 = max(0, floor(x - 6)), x1 = min(W - 1, floor(x + 6)), y0 = max(0, floor(y - 6)), y1 = min(H - 1, floor(y + 6));
    hsv(0.5 + h0, 0.28, 1, c);
    const k0 = c[0], k1 = c[1], k2 = c[2];
    hsv(0.12 + h0, 0.16, 1, c);
    const g0 = c[0], g1 = c[1], g2 = c[2];
    hsv(0.5 + h0, 0.75, 0.95, c);
    const hc0 = c[0], hc1 = c[1], hc2 = c[2];
    hsv(0.035 + h0, 0.92, 1, c);
    const ho0 = c[0], ho1 = c[1], ho2 = c[2];
    const rad = 2.3 + 2.6 * heatv;
    for (let yy = y0; yy <= y1; yy++) {
      const dy = yy + 0.5 - y;
      for (let xx = x0; xx <= x1; xx++) {
        const dx = xx + 0.5 - x, r2 = dx * dx + dy * dy, r = sqrt(r2);
        const o = (yy * W + xx) * 3;
        const sh = 0.55 * cl((4.8 - r) / 2.6, 0, 1);
        rgb[o] *= 1 - sh; rgb[o + 1] *= 1 - sh; rgb[o + 2] *= 1 - sh;
        const hg = exp(-r2 / (rad * rad)) * (0.3 + 0.45 * heatv);
        const mr = hc0 + (ho0 - hc0) * hot, mg = hc1 + (ho1 - hc1) * hot, mb = hc2 + (ho2 - hc2) * hot;
        rgb[o] += (mr - rgb[o]) * hg; rgb[o + 1] += (mg - rgb[o + 1]) * hg; rgb[o + 2] += (mb - rgb[o + 2]) * hg;
        const cv = cl((2.0 + 0.4 * hot + 0.8 * S.namp[j] - r) / 1.1, 0, 1);
        if (cv > 0) {
          const cr = k0 + (g0 - k0) * hot, cg = k1 + (g1 - k1) * hot, cb = k2 + (g2 - k2) * hot;
          rgb[o] += (cr - rgb[o]) * cv; rgb[o + 1] += (cg - rgb[o + 1]) * cv; rgb[o + 2] += (cb - rgb[o + 2]) * cv;
        }
      }
    }
  }
  // crossing rings, and the pulses a burning node sends out
  for (let i = 0; i < S.rings.length; i++) {
    const rg = S.rings[i], u = rg.age / 0.9;
    const kind = rg.hot;
    const rad = (kind === 2 ? 3.4 : 2.6) + (kind === 2 ? 10 : 9) * Math.pow(u, 0.7);
    const al = (1 - u) * (1 - u) * (kind === 1 ? 0.9 : kind === 0 ? 0.6 : 0.5);
    if (kind === 1) hsv(0.07 + h0, 0.7, 1, c); else if (kind === 2) hsv(0.1 + h0, 0.25, 1, c); else hsv(0.5 + h0, 0.45, 1, c);
    const x0 = max(0, floor(rg.x - rad - 3)), x1 = min(W - 1, floor(rg.x + rad + 3)), y0 = max(0, floor(rg.y - rad - 3)), y1 = min(H - 1, floor(rg.y + rad + 3));
    for (let yy = y0; yy <= y1; yy++) {
      const dy = yy + 0.5 - rg.y;
      for (let xx = x0; xx <= x1; xx++) {
        const dx = xx + 0.5 - rg.x, d = abs(sqrt(dx * dx + dy * dy) - rad);
        const cv = cl((1.1 - d) / 0.9 + 0.5, 0, 1) * al;
        if (cv <= 0) continue;
        const o = (yy * W + xx) * 3;
        rgb[o] += (c[0] - rgb[o]) * cv; rgb[o + 1] += (c[1] - rgb[o + 1]) * cv; rgb[o + 2] += (c[2] - rgb[o + 2]) * cv;
      }
    }
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, k = input.knobValues || [0, 2, 0, 0.06];
  S.hue = k[0];
  S.stepK = cl(k[1], 0.8, 3.4);
  const k3 = cl(k[2], -1, 1);
  S.pk = k3 < 0 ? 3 + 2 * k3 : 3 + k3;
  S.psiK = 0.80 + 0.66 * cl(k[3], -1, 1);
  if (!S.warm) {
    S.warm = true;
    S.T = 78.5 - 3.2;
    for (let n = 0; n < 96; n++) advance(S, 1 / 30, true);
  }
  advance(S, cl(dt || 0, 0, 0.1), false);
  if (S.lutHue !== S.hue) palette(S);
  weather(S);
  field(S);
  overlay(S);
  const o = S.out, rgb = S.rgb;
  for (let i = 0; i < NP * 3; i++) {
    const v = rgb[i];
    o[i] = v <= 0 ? 0 : v >= 1 ? 255 : (v * 255) | 0;
  }
}

const GAIN = 0.76;
export function draw(display, params) {
  const S = params.s;
  if (!S || !S.warm) return;
  const out = S.out;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, (out[o] * GAIN) | 0, (out[o + 1] * GAIN) | 0, (out[o + 2] * GAIN) | 0);
    }
  }
}
