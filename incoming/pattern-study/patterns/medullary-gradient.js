// ===== Patternflow pattern =====
// Title:   Medullary Gradient
// Family:  countercurrent
// Idea:    Five U-shaped tubes of different lengths hang in a field whose colour is the salt concentration between them, and a small pump on each rising leg, multiplied by the flow down and back up the tube, builds that concentration from pale teal at the top to amber and gold at the bottom while the flow and the pump drift, so the gradient sags and refills.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the countercurrent multiplier of the renal medulla, where a loop of Henle turns a small single effect into a large gradient (Werner Kuhn and Kuhn with Ryffel, about 1942; Wirz, Hargitay and Kuhn, about 1951; Robert Berliner and others on the kidney in the 1950s; names and years from memory), original drawing, pattern round 289
// Round:   289
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Flow=0.5..4, Pump=-1..1, Shorten=0..1
//
// Knob 1: Hue. Turns every colour once round the wheel about the grey axis, 0 to 1, opening at 0. At 0 the field runs from pale teal at the top through blue, violet and rose to amber and gold at the bottom, and the tubes are lighter versions of the colours beside them.
// Knob 2: Flow. 0.5 to 4, opening at 2. How fast the fluid runs through the tubes, 5.4 LED rows a second per unit before the drift: 2.7 at 0.5, 10.8 at the opening, 21.6 at 4, and the beads of light in the tubes run at that speed. A faster flow gives the pump less time at each row, so the gradient is washed out. The picture takes the new size of the gradient at once and the model's finer shape follows over about a minute.
// Knob 3: Pump. -1 to 1, opening at 0. The single effect, the most the pump on a rising leg can pull its fluid below the field around it: 205 x 1.8 ^ K3 in mOsm, 114 at -1, 205 at the opening, 369 at 1. The gradient grows in proportion to it, the glow beside each rising leg gets brighter, and at 1 the lower third of the panel is gold. The size follows the knob at once and the shape over about a minute.
// Knob 4: Shorten. 0 to 1, opening at 0.06. Every loop is cut to 1 - 0.24 K4 of its length: the longest loop bends at row 121 at the opening and at row 93 at 1, the shortest from row 44 to row 34. Below the deepest bend nothing multiplies, so the field there levels off at the tip's value. The U bends move with the knob at once and the field below them takes about a minute to settle again.
//
// The model. A column of 128 cells stands for depth, one LED row to a cell. In it the interstitium I(z) holds a concentration in mOsm, and five loops hang through it, each a descending leg D(z) that runs down to a bend and an ascending leg A(z) that runs back up. The lengths are 62, 100, 36, 84 and 50 percent of the longest.
// The fluid in a leg moves one way at v cells a second, by first-order upwind (v is 3.6 K2 times a slow drift, and each loop has its own factor, 0.92 to 1.12, and its own slow drift of 22 percent). Fluid enters the top of D at C_in, about 300 mOsm with a pulse riding on it, and the bend hands D(bend) to A(bend).
// A model step does four things. D relaxes to I at 1.5 a second (the descending leg is open to water, so it comes to the field's concentration). Each ascending cell with A above I - e gives x (1 - exp(-p dt)) of its content to I, where x = A - (I - e) and p is 1.5 a second; this is the pump, and it stops at the single effect e (205 mOsm times the knob and the drift, and each loop's own drift of 18 percent). I diffuses along z at 4 cells^2 a second and leaks to the blood value 300 at 0.03 (v / 8)^1.5 a second, since the blood takes the solute away faster when more fluid flows (my choice, so that a faster flow washes the gradient out). I(0) is held at 300.
// Below the deepest bend the leak is a fifth and the diffusion three times larger, so the field levels off at the tip's value, as the papilla does. Every exchange moves the same amount out of one place and into the other, so only the top of D, the leak and the pin at I(0) change the total.
// What the model does at the opening: D follows I with a short lag, A sits near I - e, and the fluid carries that difference down while the pump adds a fresh e at every row it passes. The rise per cell is limited to about p e / v, 43 mOsm at the opening, and the leak and the diffusion hold it to a third of that. I(z) climbs from 300 at the top to about 1900 at row 127, eight times the single effect. After a change it moves to the new shape with a time constant of about 65 model seconds, and the panel runs 1.5 model seconds a second, so about 43 s on the panel.
// Checks, run on the model of this file. (1) With the top of D fed by the top of A (a closed ring), no leak, no diffusion and no pin, the total over D, A and I stays at its start to 2e-15 of itself over 600 model seconds, so the cells and the exchanges lose nothing. (2) With the loops' own drifts switched off, I(110) - 300 comes out 674, 1351 and 2029 mOsm for e = 100, 200 and 300, a ratio of 1 : 2.01 : 3.01: the gradient is proportional to the single effect, as the equations say once the pump runs in every cell. (3) At p = 20 a second the pumped cells of one loop hold A within 0.6 percent of e of I - e, the single effect the text asks of them; at the opening's 1.5 it is 21 percent.
// What is drawn for the eye. The 128 rows are the model's 128 cells, but the loops hang at lateral places of my own choosing (centres at 6.8, 18.6, 31.4, 43.4 and 56.2 LED, drifting up to 2.5 LED sideways and never closer than 11.4 LED to each other), 5.4 LED between the two legs, and each leg wanders a little as it goes, so the five U's are never a comb. Beyond the model are: the palette (teal, blue, violet, rose, amber, gold along c = (I - 300) / 1650, with a soft ceiling at 1.2), the tubes drawn lighter and paler than the field and the rising leg paler still, the beads that run along them at the fluid's speed (a texture: D carries no beads, its own pulses are the small colour waves in the top rows of each descending leg), the dark rim round each tube, the glow beside each rising leg (denser inside the U, thinner beside the descending leg), and the slow shimmer of light that crosses the field.
// Knob 2 and Knob 3 also scale the drawn gradient by (the equilibrium of the knob's setting) / (the equilibrium the model has caught up with, which follows the knob with a 40 s lag). The equilibrium is e / (1 + (v / 9)^1.1), a fit of mine to the model, within 10 percent of it for v from 3 to 18. The drift of the flow and the pump is left out of that factor, so the slow readjustment one watches is the model's own.
// The flow and the pump drift by sums of three sines each, and C_in by two, with periods of 31 to 219 s on the panel, and each loop has two more of its own, and the shimmer and the sideways drift run on frequencies of their own as well, so no scene comes round twice. The model has run 150 model seconds, at the knobs it opens with, before the first frame.

const W = 64, H = 128, N = 128, NL = 5;
const { exp, sin, cos, sqrt, min, max, pow, atan2, abs, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const mx = (a, b, t) => a + (b - a) * t;

const TS = 1.5;        // model seconds per second on the panel
const DT = 1 / 30;     // model step, in model seconds
const CB = 300;        // cortex and blood concentration
const KW = 1.5;        // water exchange of a descending leg, a second
const KAP = 4;         // diffusion of the interstitium, cells^2 a second
const WASH = 0.03;     // leak to the blood at v = 8
const CSC = 1650;      // concentration step that spans the palette
const LX = [6.8, 18.6, 31.4, 43.4, 56.2];       // where the loops hang
const LF = [0.62, 1, 0.36, 0.84, 0.5];        // their lengths as a share of the longest
const LV = [0.92, 1, 1.12, 0.96, 1.06];       // their flow factors
const VW = [0.052, 0.067, 0.038, 0.081, 0.045];   // each loop's own slow drift of flow and pump, rad per model second
const EW = [0.061, 0.043, 0.074, 0.036, 0.057];
const SEP = 5.4, HW = 1.3;                   // legs apart, tube half width

// the palette along c, then its soft ceiling
const PAL = [
  [0.00, 0.10, 0.42, 0.46], [0.20, 0.10, 0.38, 0.60], [0.40, 0.24, 0.22, 0.64], [0.58, 0.44, 0.15, 0.58],
  [0.74, 0.62, 0.17, 0.36], [0.88, 0.78, 0.38, 0.07], [1.02, 0.80, 0.62, 0.08], [1.20, 0.84, 0.72, 0.24],
];
const NLUT = 601, LUT = new Float32Array(NLUT * 3);
for (let i = 0; i < NLUT; i++) {
  const c = i / 500;
  let j = 1;
  while (j < PAL.length - 1 && c > PAL[j][0]) j++;
  const a = PAL[j - 1], b = PAL[j], f = cl((c - a[0]) / (b[0] - a[0]), 0, 1);
  for (let k = 0; k < 3; k++) LUT[i * 3 + k] = mx(a[k + 1], b[k + 1], f);
}
const FG = 0.57;       // field gain
const cc = (x) => (x < 0 ? 0 : x < 0.95 ? x : 0.95 + 0.25 * (1 - exp(-(x - 0.95) / 0.25)));

// the fit of the equilibrium gradient to the flow, and the pump that scales it
const geq = (v) => 1 / (1 + pow(v / 9, 1.1));

export function setup(params) {
  const S = {
    first: true, rt: 0, mt: 0, acc: 0, U: 0, ring: false,
    k: null, v: 7.2, eps: 205, p: 1.5, cin: CB, reach: 1, gk: 1, gl: 1,
    I: new Float64Array(N), D: [], A: [], Q: [], b: new Int32Array(NL), u: new Float32Array(NL),
    cI: new Float32Array(N), cD: [], cA: [], ph: [],
  };
  for (let j = 0; j < NL; j++) {
    S.D.push(new Float64Array(N)); S.A.push(new Float64Array(N)); S.Q.push(new Float64Array(N));
    S.cD.push(new Float32Array(N)); S.cA.push(new Float32Array(N));
    S.u[j] = j * 17.3;
    S.ph.push([Math.random() * TAU, Math.random() * TAU, Math.random() * TAU, Math.random() * TAU]);
  }
  params.s = S;
}

const vj = (S, j) => LV[j] * (1 + 0.22 * sin(VW[j] * S.mt + S.ph[j][0]));

function drift(S) {
  const t = S.mt;
  const wv = exp(-0.12 + 0.5 * (0.55 * sin(0.0711 * t + 0.9) + 0.45 * sin(0.0293 * t + 2.2) + 0.25 * sin(0.1337 * t + 5)) / 1.25);
  const wp = exp(0.36 * (0.6 * sin(0.0517 * t + 3.3) + 0.4 * sin(0.0191 * t + 0.4) + 0.3 * sin(0.0877 * t + 1.9)) / 1.3);
  S.v = 3.6 * S.k[1] * wv;
  S.eps = 205 * pow(1.8, cl(S.k[2], -1, 1)) * wp;
  S.p = 1.5 * pow(wp, 0.7);
  S.cin = CB * (1 + 0.12 * (0.6 * sin(0.0637 * t + 1.7) + 0.4 * sin(0.0413 * t + 4.4)));
}

function bends(S) {
  S.reach = 1 - 0.24 * cl(S.k[3], 0, 1);
  for (let j = 0; j < NL; j++) {
    const nb = max(10, Math.round(LF[j] * S.reach * 123)), ob = S.b[j];
    S.b[j] = nb;
    // cells the loop has newly grown into start at the field's value, cells it has left are let go
    if (ob > 0 && nb > ob) for (let i = ob + 1; i <= nb; i++) { S.D[j][i] = S.I[i]; S.A[j][i] = S.I[i]; }
  }
}

// one model step of DT model seconds
function mStep(S) {
  const dt = DT, I = S.I, eps = S.eps, ring = S.ring;
  S.mt += dt;
  const pulse = pow((0.5 + 0.5 * sin(1.34 * S.mt)) * (0.5 + 0.5 * sin(0.83 * S.mt + 2)), 2);
  const cin = S.cin * (0.92 + 0.38 * pulse);
  const ke = 1 - exp(-KW * dt), kp = 1 - exp(-S.p * dt);
  let bmax = 0;
  for (let j = 0; j < NL; j++) {
    const d = S.D[j], a = S.A[j], q = S.Q[j], bj = S.b[j], f = min(1, S.v * vj(S, j) * dt), ej = eps * (1 + 0.18 * sin(EW[j] * S.mt + S.ph[j][1]));
    if (bj > bmax) bmax = bj;
    // flow: A first, from the old D at the bend, then D
    const a0 = a[0];
    for (let i = 0; i < bj; i++) a[i] += (a[i + 1] - a[i]) * f;
    a[bj] += (d[bj] - a[bj]) * f;
    for (let i = bj; i >= 1; i--) d[i] += (d[i - 1] - d[i]) * f;
    if (ring) d[0] += (a0 - d[0]) * f; else d[0] = cin;
    // the descending leg comes to the field, the ascending leg is pumped down towards I - e
    for (let i = 0; i <= bj; i++) {
      const e = (I[i] - d[i]) * ke;
      d[i] += e; I[i] -= e;
      const x = a[i] - (I[i] - ej);
      if (x > 0) { const y = x * kp; a[i] -= y; I[i] += y; q[i] += (x / ej - q[i]) * 0.05; } else q[i] -= q[i] * 0.05;
    }
  }
  // diffusion along z, the leak to the blood, and the cortex held at 300
  const w = ring ? 0 : WASH * pow(S.v / 8, 1.5), kd = ring ? 0 : 1;
  let pv = I[0];
  for (let i = 1; i < N - 1; i++) {
    const cur = I[i], k = (i > bmax ? 3 : 1) * KAP * dt * kd;
    I[i] = cur + k * (pv - 2 * cur + I[i + 1]) - (i > bmax ? 0.2 : 1) * w * (cur - CB) * dt;
    pv = cur;
  }
  I[N - 1] += (3 * KAP * dt * kd) * (pv - I[N - 1]) - 0.2 * w * (I[N - 1] - CB) * dt;
  if (!ring) I[0] = CB;
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) S.k = [0, 2, 0, 0.06];
  const al = S.first ? 1 : 1 - exp(-d / 0.35);
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  if (S.first) {
    S.first = false;
    // the field starts as a rough ramp and runs 150 model seconds, with the knobs it opens at, to take its shape
    for (let i = 0; i < N; i++) S.I[i] = CB + 1100 * pow(i / 123, 1.1);
    bends(S);
    for (let j = 0; j < NL; j++) for (let i = 0; i < N; i++) { S.D[j][i] = S.I[i]; S.A[j][i] = S.I[i] - 150; }
    for (let n = 0; n < 4500; n++) { drift(S); mStep(S); }
    S.gl = pow(1.8, cl(S.k[2], -1, 1)) * geq(3.6 * S.k[1]);
  }
  // the knob's own equilibrium, and the equilibrium the model has caught up with
  S.gk = pow(1.8, cl(S.k[2], -1, 1)) * geq(3.6 * S.k[1]);
  S.gl += (S.gk - S.gl) * (1 - exp(-d / 40));
  S.rt += d;
  S.U += S.v * TS * d;
  bends(S);
  S.acc += d * TS;
  let guard = 0;
  while (S.acc >= DT && guard++ < 12) { drift(S); mStep(S); S.acc -= DT; }
  // the bead phases run at the fluid's speed on the panel
  for (let j = 0; j < NL; j++) S.u[j] += S.v * vj(S, j) * TS * d;
}

// ---- the picture
const LAM = [19, 23, 16.5, 21, 15];   // bead spacing along each loop
const XC = [], SP = [];
for (let j = 0; j < NL; j++) { XC.push(new Float32Array(H)); SP.push(new Float32Array(H)); }
const COLK = new Float32Array(W * 8);    // per column terms of the shimmer
const _g = [0, 0];
const LXT = new Float32Array(NL);

const MF1 = [0.16, 0.19, 0.145, 0.175, 0.205], MF2 = [0.11, 0.13, 0.095, 0.145, 0.12];
const DF1 = [0.083, 0.071, 0.097, 0.064, 0.089], DF2 = [0.047, 0.059, 0.041, 0.053, 0.036];

function geom(S, j, y, t, out) {
  const p = S.ph[j];
  out[0] = LXT[j] + 0.8 * sin(0.045 * y + MF1[j] * t + p[0]) + 0.45 * sin(0.093 * y - MF2[j] * t + p[1]);
  out[1] = SEP + 0.5 * sin(0.07 * y + 0.13 * t + p[2]);
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const t = S.rt, K = S.k, I = S.I, cI = S.cI;
  const sc = cl(S.gk / S.gl, 0.4, 2.6) / CSC;
  for (let y = 0; y < H; y++) cI[y] = cc((I[y] - CB) * sc);
  // the loops drift sideways, never closer than 11.4 LED
  for (let j = 0; j < NL; j++) {
    const p = S.ph[j];
    LXT[j] = LX[j] + 1.5 * sin(DF1[j] * t + p[0] * 3) + 1 * sin(DF2[j] * t + p[1] * 2);
    if (j > 0 && LXT[j] < LXT[j - 1] + 11.4) LXT[j] = LXT[j - 1] + 11.4;
  }
  const yb = [], rb = [], xcb = [];
  for (let j = 0; j < NL; j++) {
    const bj = S.b[j], D = S.D[j], A = S.A[j], cD = S.cD[j], cA = S.cA[j];
    for (let i = 0; i <= bj; i++) { cD[i] = cc((D[i] - CB) * sc); cA[i] = cc((A[i] - CB) * sc); }
    for (let y = 0; y < H; y++) { geom(S, j, y + 0.5, t, _g); XC[j][y] = _g[0]; SP[j][y] = _g[1]; }
    geom(S, j, bj, t, _g);
    rb.push(_g[1] / 2);
    yb.push(bj - _g[1] / 2);
    geom(S, j, bj - _g[1] / 2, t, _g);
    xcb.push(_g[0]);
  }
  for (let x = 0; x < W; x++) {
    COLK[x * 8] = sin(0.07 * x + 0.31 * t); COLK[x * 8 + 1] = sin(-0.045 * x); COLK[x * 8 + 2] = cos(-0.045 * x);
    COLK[x * 8 + 3] = sin(0.08 * x); COLK[x * 8 + 4] = cos(0.08 * x); COLK[x * 8 + 5] = sin(-0.05 * x); COLK[x * 8 + 6] = cos(-0.05 * x);
  }
  const ang = K[0] * TAU, cs = cos(ang), sn = sin(ang), kk = (1 - cs) / 3, hh = sn / sqrt(3);
  const m00 = cs + kk, m01 = kk - hh, m02 = kk + hh, m10 = kk + hh, m12 = kk - hh, m20 = kk - hh, m21 = kk + hh;
  for (let y = 0; y < H; y++) {
    const a1 = 0.23 * y - 0.045 * S.U, a2 = 0.37 * y + 0.4 * t + 1.3, a3 = 0.11 * y - 0.03 * S.U + 4.1;
    const s2 = sin(a2), c2 = cos(a2), s3 = sin(a3), c3 = cos(a3), py = y + 0.5, a4 = 0.045 * y + 0.14 * t, s4 = sin(a4), c4 = cos(a4);
    for (let x = 0; x < W; x++) {
      const px = x + 0.5, o = x * 8;
      // the field: the interstitium's concentration, the glow beside the legs, the shimmer
      const sh = 0.075 * sin(a1 + 0.9 * COLK[o]) + 0.06 * (s2 * COLK[o + 2] + c2 * COLK[o + 1]) + 0.05 * (s3 * COLK[o + 4] + c3 * COLK[o + 3]) + 0.06 * (s4 * COLK[o + 6] + c4 * COLK[o + 5]);
      let c = cI[y] + 0.4 * sh;
      for (let j = 0; j < NL; j++) {
        const xc = XC[j][y], sp = SP[j][y], dd = px - xc;
        if (dd < -11 || dd > 11) continue;
        const q = S.Q[j][y > S.b[j] ? S.b[j] : y] * (1 - sm(S.b[j] - 8, S.b[j] + 4, y)), da = (px - xc - sp / 2) / 4.2, dn = (px - xc + sp / 2) / 4.2;
        c += 0.85 * q * (exp(-da * da * 0.5) - 0.4 * exp(-dn * dn * 0.5));
      }
      let ic = (cl(c, 0, 1.2) * 500) | 0;
      const fl = FG * (1 + 1.8 * sh) * (1 + 0.15 * sm(0.7, 1.05, c));
      let r = LUT[ic * 3] * fl, g = LUT[ic * 3 + 1] * fl, b = LUT[ic * 3 + 2] * fl;
      // the tubes
      for (let j = 0; j < NL; j++) {
        const bj = S.b[j], ybj = yb[j], rbj = rb[j];
        let d, s, ct, side;
        if (py <= ybj) {
          const xc = XC[j][y], sp = SP[j][y], dD = abs(px - xc + sp / 2), dA = abs(px - xc - sp / 2);
          if (min(dD, dA) > 4) continue;
          const i = y > bj ? bj : y;
          if (dD < dA) { d = dD; s = py; ct = S.cD[j][i]; side = 0; }
          else { d = dA; s = 2 * ybj + PI * rbj - py; ct = S.cA[j][i]; side = 1; }
        } else {
          const ddx = px - xcb[j], ddy = py - ybj;
          if (abs(ddx) > rbj + 4 || ddy > rbj + 4) continue;
          const rr = sqrt(ddx * ddx + ddy * ddy), an = atan2(ddx, ddy);
          d = abs(rr - rbj);
          if (d > 4) continue;
          s = ybj + rbj * (an + PI / 2);
          const f = cl((an + PI / 2) / PI, 0, 1);
          ct = mx(S.cD[j][bj], S.cA[j][bj], f); side = 2;
        }
        const al = 1 - sm(HW - 0.7, HW + 0.7, d);
        const ring = 1 - sm(HW + 0.2, HW + 2.6, d);
        const li = (cl(ct, 0, 1.2) * 500) | 0;
        const ph = (s - S.u[j]) / LAM[j] * TAU + 0.8 * sin(s * 0.13 + S.ph[j][3]);
        const bd = pow(0.5 + 0.5 * cos(ph), 2), gd = 0.22 * sm(0.5, 1, ct), lum = 0.66 + gd + (0.54 - gd) * bd;
        const pa = (side === 1 ? 0.28 : side === 2 ? 0.14 : 0) + 0.3 * sm(0.55, 1, ct), wh = 0.12 * bd;
        const tr = mx(cl(LUT[li * 3] * 1.12 + 0.04, 0, 1), 0.85, pa) * lum + wh, tg = mx(cl(LUT[li * 3 + 1] * 1.12 + 0.04, 0, 1), 0.85, pa) * lum + wh, tb = mx(cl(LUT[li * 3 + 2] * 1.12 + 0.04, 0, 1), 0.85, pa) * lum + wh;
        const dk = 1 - 0.46 * ring * (1 - al), gl = 0.06 * exp(-d * d / 4.5);
        r = mx(r * dk + tr * gl, tr, al); g = mx(g * dk + tg * gl, tg, al); b = mx(b * dk + tb * gl, tb, al);
      }
      let R2 = m00 * r + m01 * g + m02 * b, G2 = m10 * r + m00 * g + m12 * b, B2 = m20 * r + m21 * g + m00 * b;
      R2 = R2 < 0 ? 0 : R2 > 1 ? 1 : R2; G2 = G2 < 0 ? 0 : G2 > 1 ? 1 : G2; B2 = B2 < 0 ? 0 : B2 > 1 ? 1 : B2;
      display.setPixel(x, y, (R2 * 255) | 0, (G2 * 255) | 0, (B2 * 255) | 0);
    }
  }
}
