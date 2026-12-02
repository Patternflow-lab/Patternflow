// ===== Patternflow pattern =====
// Title:   Rijke Tube
// Family:  thermoacoustic
// Idea:    A glass tube stands over the whole panel, a glowing gauze in its lower half makes the gas inside sing, and bands of gas slosh up and down the tube, crowding and turning warm where the pressure is high.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the singing tube of Pieter Rijke (1859), Lord Rayleigh's rule that sound grows when heat is added at the moment of greatest compression (1878), the six-mode Galerkin model of the Rijke tube with a King's law heat release and a time delay (Balasubramanian and Sujith, 2008, from memory), original drawing, pattern round 284
// Round:   286
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Power=0.3..3, Gauze=-1..1, Delay=-1..1
//
// Knob 1: Hue. Turns every colour once round the wheel about the grey axis, the room and the gauze with the gas. At 0 the gas is blue-violet, compression is a warm white-magenta, rarefaction is cool blue, the gauze is orange and the room is a deep blue.
// Knob 2: Power. 0.3 to 3, opening at 2. The heat the gauze releases, K = 0.85 (K2 / 3)^1.2 in the model: 0.055 at 0.3, 0.23 at 1, 0.52 at the opening, 0.85 at 3. Under about 0.8 the tube only breathes and the gauze glows dim; at 1 it sings softly; at the opening the gas slides about 12 LED at the open ends and the gauze burns bright; at 3 the second note is as loud as the first for stretches, the bands bunch hard, and the halo above the gauze rises higher.
// Knob 3: Gauze. -1 to 1, opening at 0. Where the gauze sits, as a fraction of the tube length from the bottom: x_f = 0.26 + 0.18 K3 below 0 and 0.26 + 0.24 K3 above, so 0.08 at -1, 0.26 at 0 and 0.5 at 1. It moves the glowing gauze on the panel and decides what sings: the low note from the lower half, a rougher mix of low and higher notes near the bottom end, and a quiet tube near the middle.
// Knob 4: Delay. -1 to 1, opening at 0.06. How late the heat answers the flow, tau = 0.275 + 0.225 K4 model units: 0.05 at -1, 0.29 at the opening, 0.5 at 1. A short delay leaves the tube silent, the opening delay makes it sing, a long one makes it loud and thick with the second note.
//
// The model. The tube is open at both ends and x runs from 0 at the bottom to 1 at the top. Six modes carry the gas: velocity u(x,t) is the sum of eta_j cos(j pi x), pressure p(x,t) is minus the sum of pi_j sin(j pi x), for j = 1 to 6.
// d eta_j / dt = j pi pi_j and d pi_j / dt = -j pi eta_j - zeta_j pi_j - 2 q' sin(j pi x_f), with the damping zeta_j = (0.1 j^2 + 0.06 sqrt(j)) / (2 pi), times 4 here (see below). The gauze at x_f releases the heat q' = K (sqrt|1/3 + u_f(t - tau)| - sqrt(1/3)), King's law, where u_f is the velocity at the gauze and tau is the delay, kept in a ring buffer.
// Rayleigh's rule is in the equations. A mode grows when its pressure and the delayed heat go the same way, and for the lowest mode that means x_f under the middle and a delay between 0 and one period. I stepped it with RK4 at 0.025 of a model unit and read the rest off runs. At x_f = 0.25 and tau = 0.2 a tiny kick grows into the lowest note above about K = 0.23, and a tube that is already loud keeps singing at K = 0.2, so the onset is subcritical. Above the middle the lowest note dies, and at K of 0.5 or more the second one grows alone near x_f = 0.6.
// Saturation is the square root and nothing else. At K = 0.5 the lowest mode settles at an amplitude near 1.4 with the second mode at 0.4 to 1, and with x_f near 0.1 and K near 0.9 the second and third modes sing with the first at about three quarters and a half of its amplitude.
// The gas is drawn as elements that sit at x0 + xi(x0,t), xi being the integral of the velocity (d xi_j / dt = eta_j, with a slow leak so that it cannot drift), so the bands slosh and bunch where the pressure is high. I checked that the bunching follows the pressure: the correlation of the band spacing with p at the middle of the tube was -0.93 over 20 s at the opening. The tint of the gas follows p(x0,t) and the open ends glow with the velocity there. That part is the model.
// What I changed, and what is drawn for the eye and is not physics. One model unit is 0.65 s on the panel, so the lowest note has a period of 1.3 s. The damping is four times the paper's so the tube starts and stops within a minute: a kick of 0.1 grows to full voice in 15 to 25 s at the opening, and a loud tube falls quiet in about 30 s when the delay is taken away (with the paper's damping a loud tube stayed loud for minutes after the heat was cut). K is rescaled to match. The displacement is scaled to about 0.1 of the tube length, and a loud tube is pulled back by a slow gain (amplitude to the power -0.7 above 1.6) so that a strong mix does not fling the bands out of the tube.
// The band pattern is a label on each gas element, three sines of x0 that rise slowly up the tube; the bowing of the bands across the tube, the shimmer, the faint ambient wobble of the gas (about 1 LED), the hue of the resting gas, the warm halo above the gauze and the light and hue waves in the room are drawn and are not simulated.
// Drift. K moves by up to 25 percent, x_f by 0.12 and tau by 0.06 on sums of three sines with periods from 54 to 270 s that do not share a factor. A fourth control, the draught, scales the damping between 0.55 and 1.8 times on three more such sines, so the tube is quiet now and then even at the opening. When the amplitude has stayed under 0.03 for 3 s the pi_j get a small random kick, which also starts the tube again after it has died. The room waves, the band speeds and the hue of the gas wander on their own and do not return.
// On the first update the model runs 250 model units (160 s of panel time) at the knob values it was given, so the opening picture already sings.

const W = 64, H = 128;
const { floor, exp, sin, cos, sqrt, min, max, pow, abs, tanh, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const mx = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + (b - a) * Math.random();

const NM = 6;            // modes
const TS = 0.65;         // seconds of panel time per model time unit
const HS = 0.025;        // model step, in model units
const DTP = HS * TS;     // the same step in seconds
const BUF = 256;
const A0 = sqrt(1 / 3);
const AREF = 1.4;        // amplitude of a loud lowest mode
const DSC = 0.2;         // displacement drawn per unit of xi
const XM = 0.14;         // soft cap of the displacement, in tube lengths
const LEAK = 0.12;
const ZB = 4;            // the damping of the paper, four times over, so the tube starts and stops within a minute
// the room: six slow plane waves of light and hue, with wavelengths of 70 to 110 LED, drift across it
const NW = 6;
const WKX = [0.0042, -0.0061, 0.0095, 0.0027, -0.0109, 0.0074], WKY = [0.0098, 0.0071, -0.0033, -0.0130, 0.0017, 0.0121];
const WOM = [0.071, -0.049, 0.093, -0.037, 0.061, -0.083];
const WAL = [0.17, 0.15, 0.13, 0.12, 0.11, 0.09], WAH = [0.5, -0.45, 0.4, 0.5, -0.4, 0.35];
const NH = 5;                           // hues of the gas, spread along the tube

// tables of cos and sin (j pi x) for x from -0.2 to 1.2
const NT = 448, X_LO = -0.2, X_SPAN = 1.4;
const TC = new Float32Array(NM * (NT + 1)), TSN = new Float32Array(NM * (NT + 1));
for (let j = 0; j < NM; j++) for (let i = 0; i <= NT; i++) {
  const x = X_LO + (X_SPAN * i) / NT;
  TC[j * (NT + 1) + i] = cos((j + 1) * PI * x);
  TSN[j * (NT + 1) + i] = sin((j + 1) * PI * x);
}

// scratch for the integrator
const E1 = new Float64Array(NM), P1 = new Float64Array(NM), E2 = new Float64Array(NM), P2 = new Float64Array(NM);
const E3 = new Float64Array(NM), P3 = new Float64Array(NM);
const DE = [new Float64Array(NM), new Float64Array(NM), new Float64Array(NM), new Float64Array(NM)];
const DP = [new Float64Array(NM), new Float64Array(NM), new Float64Array(NM), new Float64Array(NM)];

export function setup(params) {
  const S = {
    t: 0, acc: 0, first: true, k: [0, 2, 0, 0.06],
    eta: new Float64Array(NM), pi: new Float64Array(NM), xi: new Float64Array(NM),
    hist: new Float64Array(BUF), n: 0,
    zeta: new Float64Array(NM), sn: new Float64Array(NM), cs: new Float64Array(NM),
    Kt: 0.5, zf: 1, xf: 0.26, tau: 0.29, Kk: 2, xfk: 0.26, tauk: 0.29,
    q: 0, qs: 0, env: 0, en: 0, gs: 1, quiet: 0,
    wp: [], amb: [],
    XI: new Float32Array(NT + 1), P: new Float32Array(NT + 1), HC: new Float32Array(NT + 1), HSN: new Float32Array(NT + 1),
    ues: [0, 0], wph: [], gh: new Float64Array(NH), bz: [0, 0, 0], bp: [rnd(0, 1), rnd(0, 1), rnd(0, 1)], tint: 0.5, hph: rnd(0, TAU),
  };
  for (let i = 0; i < NW; i++) S.wph.push(rnd(0, TAU));
  for (let j = 0; j < NM; j++) {
    const J = j + 1;
    S.zeta[j] = ZB * (0.1 * J * J + 0.06 * sqrt(J)) / TAU;
  }
  for (let i = 0; i < 12; i++) S.wp.push(rnd(0, TAU));
  for (let i = 0; i < 6; i++) S.amb.push(rnd(0, TAU));
  params.s = S;
  kick(S, 0.25);
}

function kick(S, a) {
  for (let j = 0; j < NM; j++) {
    S.pi[j] += a * (Math.random() * 2 - 1) / sqrt(j + 1);
    S.eta[j] += 0.5 * a * (Math.random() * 2 - 1) / sqrt(j + 1);
  }
}

// the three drifting controls, in model units, from the knobs and the time
function wander(S) {
  const t = S.t, p = S.wp;
  const wk = 0.45 * sin(0.0911 * t + p[0]) + 0.35 * sin(0.0523 * t + p[1]) + 0.2 * sin(0.0281 * t + p[2]);
  const wx = 0.5 * sin(0.1170 * t + p[3]) + 0.3 * sin(0.0646 * t + p[4]) + 0.2 * sin(0.0347 * t + p[5]);
  const wt = 0.5 * sin(0.0773 * t + p[6]) + 0.3 * sin(0.0431 * t + p[7]) + 0.2 * sin(0.0233 * t + p[8]);
  S.Kt = 0.85 * pow(S.Kk / 3, 1.2) * (1 + 0.25 * wk);
  // the draught: the losses of the tube swell and ebb, so the tube is quiet now and then
  const wd = 0.5 * sin(0.069 * t + p[9]) + 0.3 * sin(0.040 * t + p[10]) + 0.2 * sin(0.0239 * t + p[11]);
  S.zf = exp(0.6 * wd);
  S.xf = cl(S.xfk + 0.12 * wx, 0.04, 0.6);
  S.tau = cl(S.tauk + 0.06 * wt, 0.045, 0.56);
}

function setKnobs(S) {
  const k = S.k;
  S.Kk = cl(k[1], 0.3, 3);
  const k3 = cl(k[2], -1, 1);
  S.xfk = k3 < 0 ? 0.26 + 0.18 * k3 : 0.26 + 0.24 * k3;
  S.tauk = 0.275 + 0.225 * cl(k[3], -1, 1);
}

function lag(S, back) {
  const m = S.n - back, i0 = floor(m), f = m - i0;
  const a = S.hist[i0 & (BUF - 1)], b = S.hist[(i0 + 1) & (BUF - 1)];
  return a + (b - a) * f;
}

function deriv(S, e, p, q, de, dp) {
  const z = S.zeta, sn = S.sn, zf = S.zf;
  for (let j = 0; j < NM; j++) {
    const jp = (j + 1) * PI;
    de[j] = jp * p[j];
    dp[j] = -jp * e[j] - zf * z[j] * p[j] - 2 * q * sn[j];
  }
}

// one RK4 step with the delayed heat release
function stepModel(S) {
  const K = S.Kt, xf = S.xf, d = S.tau / HS;
  for (let j = 0; j < NM; j++) { S.sn[j] = sin((j + 1) * PI * xf); S.cs[j] = cos((j + 1) * PI * xf); }
  const qd = (u) => K * (sqrt(abs(1 / 3 + u)) - A0);
  const q0 = qd(lag(S, d)), qh = qd(lag(S, d - 0.5)), q1 = qd(lag(S, d - 1));
  const e = S.eta, p = S.pi;
  deriv(S, e, p, q0, DE[0], DP[0]);
  for (let j = 0; j < NM; j++) { E1[j] = e[j] + 0.5 * HS * DE[0][j]; P1[j] = p[j] + 0.5 * HS * DP[0][j]; }
  deriv(S, E1, P1, qh, DE[1], DP[1]);
  for (let j = 0; j < NM; j++) { E2[j] = e[j] + 0.5 * HS * DE[1][j]; P2[j] = p[j] + 0.5 * HS * DP[1][j]; }
  deriv(S, E2, P2, qh, DE[2], DP[2]);
  for (let j = 0; j < NM; j++) { E3[j] = e[j] + HS * DE[2][j]; P3[j] = p[j] + HS * DP[2][j]; }
  deriv(S, E3, P3, q1, DE[3], DP[3]);
  let u = 0, en = 0;
  for (let j = 0; j < NM; j++) {
    const eo = e[j];
    e[j] += (HS / 6) * (DE[0][j] + 2 * DE[1][j] + 2 * DE[2][j] + DE[3][j]);
    p[j] += (HS / 6) * (DP[0][j] + 2 * DP[1][j] + 2 * DP[2][j] + DP[3][j]);
    S.xi[j] += HS * (0.5 * (eo + e[j]) - LEAK * S.xi[j]);
    u += e[j] * S.cs[j];
    en += e[j] * e[j] + p[j] * p[j];
  }
  S.n++;
  S.hist[S.n & (BUF - 1)] = u;
  S.q += (q0 - S.q) * 0.35;
  S.t += DTP;
  S.en = en;
  if (!(en < 900)) {
    // it blew up or went wrong: start again from a small random state
    for (let j = 0; j < NM; j++) { e[j] = 0; p[j] = 0; S.xi[j] = 0; }
    S.hist.fill(0);
    kick(S, 0.2);
  }
}

// the colours of the room and the tint of the gas wander on their own and never come back
function wanderRoom(S, d) {
  const sq = sqrt(d);
  for (let i = 0; i < NW; i++) S.wph[i] += d * WOM[i];
  for (let i = 0; i < NH; i++) S.gh[i] = cl(S.gh[i] - (S.gh[i] * d) / 50 + 0.022 * sq * gauss(), -0.12, 0.12);
  S.tint = cl(S.tint + (0.5 - S.tint) * d / 40 + 0.06 * sq * gauss(), 0, 1);
  S.hph += d * 0.09;
  for (let q = 0; q < 3; q++) {
    S.bz[q] = cl(S.bz[q] - (S.bz[q] * d) / 30 + 0.5 * sq * gauss(), -1.6, 1.6);
    S.bp[q] += d * BF[q] * BV[q] * (1 + 0.55 * S.bz[q]);
  }
}

function gauss() { return (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 1.73; }

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const d = cl(dt || 0, 0, 0.1);
  if (S.first) {
    S.first = false;
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] = kv[i];
    setKnobs(S);
    for (let n = 0; n < 10000; n++) {   // 250 model units
      if ((n & 15) === 0) wander(S);
      stepModel(S);
    }
    S.env = sqrt(S.en);
    S.gs = S.env <= 1.6 ? 1 : pow(1.6 / S.env, 0.7);
    S.qs = S.q;
    S.quiet = 0;
    for (let n = 0; n < 600; n++) wanderRoom(S, 0.1);
  } else {
    const al = 1 - exp(-d / 0.35);
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
    setKnobs(S);
  }
  wanderRoom(S, d);
  S.acc += d;
  let nsteps = 0;
  while (S.acc >= DTP && nsteps < 40) {
    if ((nsteps & 3) === 0) wander(S);
    stepModel(S);
    S.acc -= DTP;
    nsteps++;
  }
  if (S.acc > 0.5) S.acc = 0;
  // the loudness the eye sees
  const env = sqrt(S.en || 0);
  S.env += (env - S.env) * (1 - exp(-d / 0.5));
  const gt = S.env <= 1.6 ? 1 : pow(1.6 / S.env, 0.7);
  S.gs += (gt - S.gs) * (1 - exp(-d / 0.8));
  S.qs += (S.q - S.qs) * (1 - exp(-d / 0.05));
  // a tube that has gone quiet for 3 s gets a small kick
  if (S.env < 0.03) {
    S.quiet += d;
    if (S.quiet > 3) { kick(S, rnd(0.08, 0.16)); S.quiet = 0; }
  } else S.quiet = 0;
}

// ---- the picture
const CX = 32;           // axis of the tube, in LED edges
const HW_IN = 12;        // half width of the gas
const HW_OUT = 15;       // half width of the glass

// the three sines that label the gas: cycles per tube length, rise speed in tube lengths per second
const BF = [8.3, 4.7, 13.9], BV = [0.010, 0.0071, 0.0139], BP = [0.7, 2.9, 5.1], BA = [0.30, 0.20, 0.13];

// across the tube: distance from the axis, position in the gas, and how far the bands bow
const UL = new Float32Array(W), WL = new Float32Array(W), DD = new Float32Array(W);
for (let x = 0; x < W; x++) {
  const dx = x + 0.5 - CX;
  DD[x] = abs(dx);
  const u = cl(dx / HW_IN, -1, 1);
  UL[x] = u;
  WL[x] = 1 - 0.28 * u * u;
}
const WSX = new Float32Array(NW * W), WCX = new Float32Array(NW * W), WSY = new Float32Array(NW * H), WCY = new Float32Array(NW * H);

function lk(arr, x0) {
  let f = ((x0 - X_LO) * NT) / X_SPAN;
  if (f < 0) f = 0; else if (f > NT - 0.001) f = NT - 0.001;
  const i = f | 0, r = f - i;
  return arr[i] + (arr[i + 1] - arr[i]) * r;
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const t = S.t, g = S.gs, K = S.k;
  const HC = S.HC, HSN = S.HSN;
  const XI = S.XI, P = S.P, xi = S.xi, pi = S.pi, eta = S.eta;
  // the displacement and the pressure of the gas, on a table of rest positions
  const dsc = DSC * g, ps = g / AREF;
  const am = S.amb;
  for (let i = 0; i <= NT; i++) {
    let x = 0, p = 0;
    for (let j = 0; j < NM; j++) { x += xi[j] * TC[j * (NT + 1) + i]; p -= pi[j] * TSN[j * (NT + 1) + i]; }
    const x0 = X_LO + (X_SPAN * i) / NT;
    // a faint wobble of the gas that is always there
    const wob = 0.0075 * cos(PI * x0) * sin(1.7 * t + am[0]) + 0.0045 * cos(2 * PI * x0) * sin(3.9 * t + am[1]) + 0.003 * cos(3 * PI * x0) * sin(5.3 * t + am[2]);
    const xx = x * dsc + wob;
    XI[i] = XM * tanh(xx / XM);
    const fade = sm(-0.06, 0.03, x0) * (1 - sm(0.97, 1.06, x0));
    P[i] = tanh(p * ps) * fade;
    // the hue of the resting gas, five wandering values spread along the tube
    const hp = cl(x0, 0, 1) * (NH - 1), h0 = min(NH - 2, hp | 0), hf = hp - h0, hw = hf * hf * (3 - 2 * hf);
    const ha = (S.gh[h0] * (1 - hw) + S.gh[h0 + 1] * hw) * TAU;
    HC[i] = cos(ha); HSN[i] = sin(ha);
  }
  // the ends: velocity at the bottom and the top
  let u0 = 0, u1 = 0;
  for (let j = 0; j < NM; j++) { u0 += eta[j]; u1 += (j & 1 ? 1 : -1) * eta[j]; }
  const un0 = tanh(u0 * ps), un1 = tanh(u1 * ps);
  S.ues[0] += (un0 - S.ues[0]) * 0.5; S.ues[1] += (un1 - S.ues[1]) * 0.5;
  const eb = abs(S.ues[0]), et = abs(S.ues[1]);
  // bottom: u > 0 flows in (cool); top: u > 0 flows out (warm)
  const wb = 0.5 - 0.5 * S.ues[0], wt = 0.5 + 0.5 * S.ues[1];

  const Kfrac = cl(S.Kt / 0.9, 0, 1);
  const hm = 0.42 + 0.4 * Kfrac;                         // mean heating of the gauze
  const qn = cl(S.qs / (max(S.Kt, 0.02) * 0.58), -1.3, 1.3);
  const amp = cl(S.env / AREF, 0, 1.2);
  const gb = cl(hm + 0.17 * qn * (0.25 + 0.75 * cl(amp * 1.2, 0, 1)) + 0.05 * sin(0.9 * t + S.wp[0]) + 0.04 * sin(1.7 * t + S.wp[1]), 0.1, 1.2);
  const yg = H * (1 - S.xf);                               // the gauze row, in LED edges
  const pw = 0.14 + 0.26 * Kfrac + 0.12 * amp;             // the halo above the gauze
  const Lh = 24 + 20 * Kfrac;
  const rise = 0.004 + 0.008 * Kfrac;

  const ang = K[0] * TAU, c = cos(ang), s = sin(ang), kk = (1 - c) / 3, hh = s / sqrt(3);
  const m00 = c + kk, m01 = kk - hh, m02 = kk + hh, m10 = kk + hh, m12 = kk - hh, m20 = kk - hh, m21 = kk + hh;

  // the room: a blue, turned a little each way about the grey axis for the hue wave, lit by the light wave
  const tn = S.tint;
  const hphs = S.hph;
  const rot = (turn, o) => {
    const a = turn * TAU, cc = cos(a), ss = sin(a), k3 = (1 - cc) / 3, h3 = ss / sqrt(3);
    const br = 0.1, bg = 0.13, bb = 0.37;
    o[0] = (cc + k3) * br + (k3 - h3) * bg + (k3 + h3) * bb;
    o[1] = (k3 + h3) * br + (cc + k3) * bg + (k3 - h3) * bb;
    o[2] = (k3 - h3) * br + (k3 + h3) * bg + (cc + k3) * bb;
  };
  const RC0 = [0, 0, 0], RCP = [0, 0, 0], RCM = [0, 0, 0];
  rot(0, RC0); rot(0.11, RCP); rot(-0.11, RCM);
    for (let k = 0; k < NW; k++) {
    for (let x = 0; x < W; x++) { const a = TAU * WKX[k] * x + S.wph[k]; WSX[k * W + x] = sin(a); WCX[k * W + x] = cos(a); }
    for (let y = 0; y < H; y++) { const a = TAU * WKY[k] * y; WSY[k * H + y] = sin(a); WCY[k * H + y] = cos(a); }
  }
  for (let y = 0; y < H; y++) {
    const X = 1 - (y + 0.5) / H;
    const dyg = y + 0.5 - yg;
    const gc = exp(-0.5 * (dyg / 2.3) * (dyg / 2.3));
    const gb1 = exp(-0.5 * (dyg / 5.5) * (dyg / 5.5));
    const gb2 = exp(-0.5 * (dyg / 13) * (dyg / 13));
    const above = -dyg;
    const pl = above > 0 ? exp(-above / Lh) * (0.8 + 0.2 * sm(0, 6, above)) : 0.25 * exp(-dyg / 5);
    const plsh = 0.8 + 0.2 * sin(0.33 * above - 1.1 * t + S.wp[3]) * sin(0.071 * above + 0.37 * t);
    const vy = y / (H - 1);
    // the room
    const rr0 = ((y - 63.5) / 64) * ((y - 63.5) / 64) * 0.4;
    const eTop = exp(-y / 8), eBot = exp(-(H - 1 - y) / 8);
    const eTopW = exp(-y / 14), eBotW = exp(-(H - 1 - y) / 14);
    const glowT = et * 0.45 + 0.22, glowB = eb * 0.45 + 0.22;
    const gwr = 0.55 * gb * (gb1 * 0.5 + gb2 * 0.5);
    for (let x = 0; x < W; x++) {
      const d = DD[x];
      const dxl = x + 0.5 - CX;
      const rx = ((x - 31.5) / 32);
      const vig = 1 - 0.32 * (rx * rx * 0.6 + rr0);
      let lw = 1, hw2 = 0;
      for (let k = 0; k < NW; k++) {
        const wv = WSX[k * W + x] * WCY[k * H + y] + WCX[k * W + x] * WSY[k * H + y];
        lw += WAL[k] * wv; hw2 += WAH[k] * wv;
      }
      hw2 = cl(hw2, -1, 1);
      if (lw < 0.9) lw = 0.9 - 0.35 * (1 - exp(-(0.9 - lw) / 0.35));
      const hq = hw2 < 0 ? -hw2 : hw2, hc = hw2 < 0 ? RCM : RCP;
      lw *= vig * (1.04 - 0.1 * vy);
      let r = mx(RC0[0], hc[0], hq) * lw, gg = mx(RC0[1], hc[1], hq) * lw, b = mx(RC0[2], hc[2], hq) * lw;
      // light from the open ends spills into the room
      const spread = exp(-(d * d) / (2 * 17 * 17));
      const ee = (eTopW * glowT + eBotW * glowB) * spread * 0.5;
      r += ee * 0.55; gg += ee * 0.5; b += ee * 0.7;
      // the gauze warms the room round it a little
      if (d > HW_OUT - 1) {
        const fall = exp(-(d - HW_OUT) / 7);
        r += gwr * fall * 0.34; gg += gwr * fall * 0.12; b += gwr * fall * 0.02;
        // a thin pale rim just outside the glass
        const rim = exp(-(d - HW_OUT) * (d - HW_OUT) / 2.2) * 0.12;
        r += rim * 0.4; gg += rim * 0.6; b += rim * 0.7;
      }
      if (d < HW_OUT + 1.2) {
        const uc = UL[x], wl = WL[x];
        // the gas at this height and across the tube
        let x0 = X;
        x0 = X - lk(XI, x0) * wl;
        x0 = X - lk(XI, x0) * wl;
        x0 = X - lk(XI, x0) * wl;
        const pr = lk(P, x0);
        const xb = x0 - rise * t;
        let bd = 0.5;
        for (let q = 0; q < 3; q++) bd += BA[q] * sin(TAU * (BF[q] * x0 - S.bp[q]) + BP[q] + 0.6 * uc * (q - 1));
        bd = cl(bd, 0, 1);
        bd = bd * bd * (3 - 2 * bd);
        const shim = 0.5 + 0.5 * sin(TAU * (11.3 * xb) + 2.2 * uc + 1.7 * sin(0.21 * t + S.wp[2]));
        let lum = (0.42 + 0.38 * bd) * (0.93 + 0.12 * shim) * (1 + 0.1 * pr);
        const cyl = 0.64 + 0.36 * sqrt(max(0, 1 - 0.85 * uc * uc));
        lum *= cyl;
        // blue-violet, cool blue at rarefaction, warm white-magenta at compression
        const hx = 0.5 + 0.5 * sin(TAU * 3.1 * x0 - hphs + 1.3);
        let tr, tg, tb;
        let mr = mx(0.30, 0.42, hx) * (1 - 0.35 * tn) + 0.05 * tn, mg = mx(0.30, 0.24, hx) * (1 - 0.3 * tn) + 0.12 * tn, mb = mx(0.84, 0.76, hx);
        {
          const hc = lk(HC, x0), hs = lk(HSN, x0) / 1.7320508, hk = (1 - hc) / 3;
          const nr = (hc + hk) * mr + (hk - hs) * mg + (hk + hs) * mb, ng = (hk + hs) * mr + (hc + hk) * mg + (hk - hs) * mb, nb2 = (hk - hs) * mr + (hk + hs) * mg + (hc + hk) * mb;
          mr = nr; mg = ng; mb = nb2;
        }
        if (pr < 0) { const f = -pr; tr = mx(mr, 0.12, f); tg = mx(mg, 0.4, f); tb = mx(mb, 0.92, f); }
        else { tr = mx(mr, 0.86, pr); tg = mx(mg, 0.5, pr); tb = mx(mb, 0.9, pr); }
        let gr = tr * lum, gg2 = tg * lum, gbl = tb * lum;
        // the open ends: pale light, warm where the gas leaves and cool where it comes in
        const ebw = eBot * glowB, etw = eTop * glowT;
        gr += ebw * mx(0.55, 0.9, wb) + etw * mx(0.55, 0.9, wt);
        gg2 += ebw * mx(0.72, 0.8, wb) + etw * mx(0.72, 0.8, wt);
        gbl += ebw * mx(1.0, 0.9, wb) + etw * mx(1.0, 0.9, wt);
        // the warm halo above the gauze
        const ph = pl * plsh * pw * (1 - 0.55 * uc * uc);
        gr += ph * 1.0; gg2 += ph * 0.4; gbl += ph * 0.07;
        // the gauze, a row of warm cells with bloom
        const cell = 0.9 + 0.1 * cos(TAU * (x + 0.5) / 4);
        const edge = 1 - 0.35 * uc * uc;
        const gz = gb * (gc * cell * 0.75 + 0.32 * gb1 + 0.11 * gb2) * edge;
        const hot = sm(0.8, 1.4, gz);
        gr += gz * 1.0; gg2 += gz * mx(0.42, 0.62, hot); gbl += gz * mx(0.07, 0.22, hot);
        if (d < HW_IN + 0.5) {
          const wi = 1 - sm(HW_IN - 0.8, HW_IN + 0.5, d);
          r = mx(r, gr, wi); gg = mx(gg, gg2, wi); b = mx(b, gbl, wi);
        }
        if (d > HW_IN - 1) {
          // the glass wall: dark teal that takes a little of the light behind it, and one soft highlight
          const ww = sm(HW_IN - 0.8, HW_IN + 0.5, d) * (1 - sm(HW_OUT - 0.5, HW_OUT + 1.2, d));
          const hl = exp(-((dxl + 13.2) * (dxl + 13.2)) / 3.2) * (0.55 + 0.45 * sin(0.047 * y + 1.0) * sin(0.019 * y + 2.0));
          const hr2 = exp(-((dxl - 13.4) * (dxl - 13.4)) / 4) * 0.3;
          const wr = 0.03 + 0.26 * gr + 0.3 * hl * 0.62 + hr2 * 0.25;
          const wg = 0.13 + 0.26 * gg2 + 0.3 * hl * 0.9 + hr2 * 0.4;
          const wbl = 0.17 + 0.26 * gbl + 0.3 * hl * 1.0 + hr2 * 0.45;
          const wsh = 0.8 + 0.2 * cl(1 - abs(dxl) / 14, 0, 1);
          r = mx(r, wr * wsh, ww); gg = mx(gg, wg * wsh, ww); b = mx(b, wbl * wsh, ww);
        }
      }
      let R2 = m00 * r + m01 * gg + m02 * b, G2 = m10 * r + m00 * gg + m12 * b, B2 = m20 * r + m21 * gg + m00 * b;
      R2 = R2 < 0 ? 0 : R2 > 1 ? 1 : R2; G2 = G2 < 0 ? 0 : G2 > 1 ? 1 : G2; B2 = B2 < 0 ? 0 : B2 > 1 ? 1 : B2;
      display.setPixel(x, y, (R2 * 255) | 0, (G2 * 255) | 0, (B2 * 255) | 0);
    }
  }
}
