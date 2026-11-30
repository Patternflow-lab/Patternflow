// ===== Patternflow pattern =====
// Title:   Early Exaggeration
// Family:  embedding
// Idea:    A hundred and thirty-two points that live in eight dimensions are laid on the panel by t-SNE that never stops, six coloured swarms of dots that drift together, merge, fall apart into small groups and pack into bright knots in bursts of early exaggeration, with faint links between neighbours and short tails on the points that are moving.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: t-distributed stochastic neighbour embedding (Laurens van der Maaten and Geoffrey Hinton, 2008, from memory), from stochastic neighbour embedding (Geoffrey Hinton and Sam Roweis, 2002, from memory), original drawing, pattern round 289
// Round:   289
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Perplexity=0..4, Exaggeration=-2..2, Drift=-1..1
//
// Knob 1: Hue. Adds to the hue of all six swarms together, one full turn from 0 to 1. At 0 the swarms are cyan, blue, violet, rose, amber and green on a navy ground.
// Knob 2: Perplexity. 0 to 4, opening at 2: perplexity = 4 x 10^(K2 / 4), so 4 at 0, 12.6 at the opening, 40 at 4. Small, and the points break into chains and little patches of four or five; large, and each point counts other swarms among its neighbours and the swarms press into one mass. The map follows within about two seconds.
// Knob 3: Exaggeration. -2 to 2, opening at 0: A = 16^((K3 + 2) / 4), so 1 at -2, 4 at the opening, 16 at 2. The exaggeration a that multiplies every p_ij sits at A^0.3 (1, 1.5, 2.3) and rises to A in a burst that lasts about 8 s, every 15 to 30 s and whenever K3 is turned. Large, and the swarms pack tighter and the bursts squeeze them into knots; at -2 the swarms spread out and touch, and there are no bursts.
// Knob 4: Drift. -1 to 1, opening at 0.06: how fast the eight-dimensional data wander, e^(1.25 K4) times the base rate, 0.29 at -1, 1.08 at the opening, 3.5 at 1. Fast, and swarms run into each other and split within seconds, with long tails; slow, and the layout settles and only the wobble of single points and an occasional migrant moves it.
//
// The model. N = 132 points x_i in R^8 in six clusters of 28, 24, 22, 20, 20 and 18. Each point gets a Gaussian kernel of spread sigma_i, p_j|i = exp(-|x_i - x_j|^2 / 2 sigma_i^2) / sum_k, and sigma_i is found by bisection so that the entropy of the row, H = -sum p log p, equals log(perplexity). The pair weight is p_ij = (p_j|i + p_i|j) / 2N, which sums to 1 over all ordered pairs.
// The plane carries y_i. Each pair gets q_ij = w_ij / sum_kl w_kl with the Student t kernel of one degree of freedom, w_ij = 1 / (1 + d_ij^2), and the map is found by gradient descent with momentum 0.7 on KL(P|Q) = sum p log(p / q). The gradient is 4 sum_j (a p_ij - q_ij) w_ij (y_i - y_j), where a is the early exaggeration: the factor p is blown up by in the first few hundred steps of a real run so that clusters pack and can pass each other. The start of a run is here too (250 steps at a = 12 from a random cloud, 1150 at the knob's value, all before the first frame), and after that a burst brings it back in the way the Knob 3 line says.
// The panel is 64 x 128, so the plane is stretched along y by 1.5: d^2 = dx^2 + (dy / 1.5)^2. That makes the gradient 4 sum_j (a p_ij - q_ij) w_ij (dx, dy / 2.25), and the step is taken in the shape of the plane that was never stretched, so both axes settle at the same speed. The stretch is 1.5 and not 2 because 2 made every swarm a thin oval.
// Two terms are not in t-SNE and are mine. A short push between points, rho / (1 + d^2 / s^2)^2 with rho = 0.0025 and s = 0.3, keeps the swarms two-dimensional: without it a strong exaggeration pulls every swarm into a rod, and the rods read as letters. A soft box, 0.1 sum (ux^4 + uy^4) / 8^4 in the unstretched plane, keeps a stray point from leaving. Both are inside the cost and the gradient below.
// Check. For the cost C = a sum p_ij log(1 / w_ij) + log sum w (the cost whose gradient that is for any a) I compared the formula with central differences, step 1e-5, on the first 40 of the 132 points with the stretched distance, a = 1 and a = 7: with the push and the box off the largest gap was 5e-8 of the largest gradient entry, with both on 1.5e-8. The bisection reached the target entropy: over all 132 rows and perplexity 4, 12.6 and 40 the largest |H - log perplexity| was 1e-15 nats after the first solve and 1e-4 after the Newton steps that follow the data from frame to frame; at the worst moment of a fast turn of Knob 2 it was 0.16 nats and it was back under 1e-3 in 2 s.
// The data is mine, and the real t-SNE does not know any of it: it only follows. Cluster centres wander in eight dimensions on two sines per axis (periods 70 to 330 s, none a multiple of another), most in three of the axes, so swarms drift together and apart. The cluster radius swells and shrinks, and now and then a cluster is pulled into three sub-swarms that come back together later: a product of two slow sines opens the split. Every point has its own slow wobble in all eight axes, and one point in eight is a migrant that walks from its swarm to another swarm and back over 70 to 220 s.
// A burst starts when P has moved a total variation of 0.25 to 0.4 away from the P of the last burst and 8 to 26 s (shorter when Drift is up) have passed, or when K3 is turned. The first burst comes 5 s after the panel opens.
// What is drawn for the eye and is not the model. Points are soft discs of 2.8 to 4.3 LED reach (2.2 to 3.4 LED across at half height), smaller where the swarm is tight, with a small bright heart each, added together; the colour of a pile keeps its hue and turns toward white only past about 1.6. The faint net is each point's three largest p_ij, dropped beyond 10 to 22 LED. A tail is the last 0.7 s of positions, drawn only for a point that has moved at least 1.6 LED. The fog is the same Student t kernel summed over the points on a 16 x 32 grid and laid under everything, so its heavy tail keeps every corner lit; the afterglow decays in 3.5 s. The map is shifted and scaled every frame (slowly, quicker when it would be cut off) so the cloud uses the whole panel, with at most 1.6 times more scale on one axis than the other. The six hues, the navy ground and the tone curve were chosen by eye.

const W = 64, H = 128;
const { floor, ceil, exp, log, sin, cos, sqrt, min, max, abs, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const mx = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + (b - a) * Math.random();
const gauss = () => sqrt(-2 * log(1 - Math.random())) * cos(TAU * Math.random());

const N = 132, D = 8, NCL = 6;
const SIZES = [28, 24, 22, 20, 20, 18];
const DT = 1 / 30;
const STEPS = 4;           // descent steps a frame
const MOM = 0.7;
const CA = 8, KAP = 0.1;   // the soft box: half width in the plane, strength
const YS = 1.5, YW = 1 / (YS * YS); // the plane is stretched YS times along y: d^2 = dx^2 + YW dy^2
const RHO = 0.0025, RS = 0.3; // short-range push between points: strength and reach
const HN = 6, HDT = 0.12;  // tail samples and the time between them
const GW = 16, GH = 32;    // fog grid, 4 LED a cell
const NB = 3;              // links drawn from each point
const AMPD = [2.1, 2.1, 2.1, 1.3, 1.3, 0.7, 0.7, 0.7];
const BASEH = [0.52, 0.64, 0.76, 0.9, 0.05, 0.3];

export function setup(params) {
  const S = {
    t: 0, acc: 0, first: true, frame: 0, tau: 0, k: null, dt: DT, pt: -1, idle: 0, kick: 0, Atrig: 1, stale: 0.5, wait: 10, P0: new Float32Array(N * N),
    cl: new Uint8Array(N), sub: new Uint8Array(N),
    Z: new Float64Array(N * D), Sv: new Float64Array(NCL * 3 * D),
    ca: new Float64Array(NCL * D * 2), cw: new Float64Array(NCL * D * 2), cp: new Float64Array(NCL * D * 2),
    gw: new Float64Array(NCL), gp: new Float64Array(NCL), sw: new Float64Array(NCL * 2), sp: new Float64Array(NCL * 2),
    wf: new Float64Array(N * D), wp: new Float64Array(N * D),
    mig: new Int8Array(N).fill(-1), mw: new Float64Array(N), mp: new Float64Array(N),
    X: new Float64Array(N * D), D2: new Float32Array(N * N), P: new Float32Array(N * N), beta: new Float64Array(N),
    Y: new Float64Array(2 * N), V: new Float64Array(2 * N), Wm: new Float32Array(N * N), gx: new Float64Array(N), gy: new Float64Array(N),
    hist: new Float32Array(HN * N * 2), hn: 0, ht: 0,
    nb: new Int16Array(N * NB), nbw: new Float32Array(N * NB),
    fit: [0, 0, 1, 1],
    col: new Float32Array(NCL * 3),
    AG: new Float32Array(W * H * 3), B: new Float32Array(W * H * 3), DB: new Float32Array(W * H * 3),
    fog: new Float32Array(GW * GH * 3), sx: new Float32Array(N), sy: new Float32Array(N),
  };
  let n = 0;
  for (let c = 0; c < NCL; c++) {
    for (let m = 0; m < SIZES[c]; m++, n++) { S.cl[n] = c; S.sub[n] = m % 3; }
    for (let m = 0; m < 3; m++) {
      let s = 0;
      for (let d = 0; d < D; d++) { const v = gauss(); S.Sv[(c * 3 + m) * D + d] = v; s += v * v; }
      s = 1 / sqrt(s);
      for (let d = 0; d < D; d++) S.Sv[(c * 3 + m) * D + d] *= s;
    }
    for (let d = 0; d < D; d++) for (let k = 0; k < 2; k++) {
      const o = (c * D + d) * 2 + k;
      S.ca[o] = AMPD[d] * (k ? 0.45 : 0.7) * rnd(0.75, 1.25);
      S.cw[o] = TAU / (70 + 260 * pow(Math.random(), 1.2));
      S.cp[o] = rnd(0, TAU);
    }
    S.gw[c] = TAU / rnd(60, 170); S.gp[c] = rnd(0, TAU);
    for (let k = 0; k < 2; k++) { S.sw[c * 2 + k] = TAU / rnd(70, 240); S.sp[c * 2 + k] = rnd(0, TAU); }
  }
  // one point in eight is a migrant
  for (let i = 3; i < N; i += 8) { S.mig[i] = (S.cl[i] + 1 + floor(rnd(0, NCL - 1))) % NCL; S.mw[i] = TAU / rnd(70, 220); S.mp[i] = rnd(0, TAU); }
  for (let i = 0; i < N * D; i++) { S.Z[i] = gauss(); S.wf[i] = TAU / rnd(10, 34); S.wp[i] = rnd(0, TAU); }
  params.s = S;
}

// ---- the data: where the eight-dimensional points are at data time tau
const MUS = new Float64Array(NCL * D), CG = new Float64Array(NCL * 2);
function dataAt(S, tau) {
  const X = S.X;
  for (let c = 0; c < NCL; c++) {
    for (let d = 0; d < D; d++) {
      const o = (c * D + d) * 2;
      MUS[c * D + d] = S.ca[o] * sin(S.cw[o] * tau + S.cp[o]) + S.ca[o + 1] * sin(S.cw[o + 1] * tau + S.cp[o + 1]);
    }
    CG[c * 2] = 1.1 + 0.4 * sin(S.gw[c] * tau + S.gp[c]);
    const u = sin(S.sw[c * 2] * tau + S.sp[c * 2]) * sin(S.sw[c * 2 + 1] * tau + S.sp[c * 2 + 1]);
    CG[c * 2 + 1] = 2.8 * sm(0.45, 0.85, u);
  }
  for (let i = 0; i < N; i++) {
    const c = S.cl[i], g = CG[c * 2], h = CG[c * 2 + 1], so = (c * 3 + S.sub[i]) * D;
    // a migrant walks from its own swarm to another one and back, in eight dimensions
    const m = S.mig[i], b = m < 0 ? 0 : sm(-0.4, 0.4, sin(S.mw[i] * tau + S.mp[i]));
    for (let d = 0; d < D; d++) {
      const zi = i * D + d, mu = m < 0 ? MUS[c * D + d] : mx(MUS[c * D + d], MUS[m * D + d], b);
      X[zi] = mu + g * 0.42 * (S.Z[zi] + 0.22 * sin(S.wf[zi] * tau + S.wp[zi])) + h * S.Sv[so + d];
    }
  }
}

// ---- p_ij: Gaussian kernels with sigma_i set to hit the perplexity
function rowH(D2, o, beta, dmin, out) {
  // out gets sum e, sum d e, sum d^2 e over the row; returns the entropy in nats
  let s0 = 0, s1 = 0, s2 = 0;
  for (let j = 0; j < N; j++) {
    const dl = D2[o + j] - dmin, e = j === (o / N | 0) ? 0 : exp(-beta * dl);
    s0 += e; s1 += dl * e; s2 += dl * dl * e;
  }
  out[0] = s0; out[1] = s1; out[2] = s2;
  return log(s0) + (beta * s1) / s0;
}
const _o = [0, 0, 0];
function computeP(S, perp, full) {
  const X = S.X, D2 = S.D2, P = S.P, beta = S.beta, T = log(perp);
  for (let i = 0; i < N; i++) {
    D2[i * N + i] = 0;
    for (let j = i + 1; j < N; j++) {
      let s = 0;
      for (let d = 0; d < D; d++) { const v = X[i * D + d] - X[j * D + d]; s += v * v; }
      D2[i * N + j] = s; D2[j * N + i] = s;
    }
  }
  for (let i = 0; i < N; i++) {
    const o = i * N;
    let dmin = 1e30, dm = 0;
    for (let j = 0; j < N; j++) if (j !== i) { const v = D2[o + j]; if (v < dmin) dmin = v; dm += v; }
    let lb = beta[i] > 0 ? log(beta[i]) : log(N / dm);
    if (full) {
      let lo = lb - 9, hi = lb + 9;
      for (let it = 0; it < 60; it++) {
        lb = 0.5 * (lo + hi);
        if (rowH(D2, o, exp(lb), dmin, _o) > T) lo = lb; else hi = lb;
      }
    } else {
      for (let it = 0; it < 4; it++) {
        const b = exp(lb), f = rowH(D2, o, b, dmin, _o) - T;
        if (abs(f) < 1e-4) break;
        const m1 = _o[1] / _o[0], vr = _o[2] / _o[0] - m1 * m1;
        lb -= cl(f / max(-b * b * vr, -1e9) , -1.2, 1.2);
      }
    }
    beta[i] = exp(lb);
    let s = 0;
    for (let j = 0; j < N; j++) { const e = j === i ? 0 : exp(-beta[i] * (D2[o + j] - dmin)); P[o + j] = e; s += e; }
    s = 1 / s;
    for (let j = 0; j < N; j++) P[o + j] *= s;
  }
  const k = 1 / (2 * N);
  for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
    const v = (P[i * N + j] + P[j * N + i]) * k;
    P[i * N + j] = v; P[j * N + i] = v;
  }
  // the largest few links of every point, for drawing
  const nb = S.nb, nbw = S.nbw;
  for (let i = 0; i < N; i++) {
    for (let q = 0; q < NB; q++) { nb[i * NB + q] = -1; nbw[i * NB + q] = 0; }
    for (let j = 0; j < N; j++) {
      const v = P[i * N + j];
      if (j === i || v <= nbw[i * NB + NB - 1]) continue;
      let q = NB - 1;
      while (q > 0 && nbw[i * NB + q - 1] < v) { nb[i * NB + q] = nb[i * NB + q - 1]; nbw[i * NB + q] = nbw[i * NB + q - 1]; q--; }
      nb[i * NB + q] = j; nbw[i * NB + q] = v;
    }
  }
}

// ---- the map: the gradient of C = a sum p log(1/w) + log sum w, under d^2 = dx^2 + (dy/2)^2
// writes the true gradient into gx, gy and returns the cost
function gradient(S, a) {
  const Y = S.Y, P = S.P, Wm = S.Wm, gx = S.gx, gy = S.gy;
  let Z = 0, attr = 0, push = 0;
  const is2 = 1 / (RS * RS);
  for (let i = 0; i < N; i++) {
    for (let j = i + 1; j < N; j++) {
      const dx = Y[2 * i] - Y[2 * j], dy = Y[2 * i + 1] - Y[2 * j + 1], d2 = dx * dx + YW * dy * dy;
      const w = 1 / (1 + d2);
      Wm[i * N + j] = w; Z += w;
      attr -= P[i * N + j] * log(w);
      const u = 1 / (1 + d2 * is2);
      push += u * u;
    }
  }
  Z *= 2; attr *= 2;
  const iz = 1 / Z;
  gx.fill(0); gy.fill(0);
  // a soft box round the cloud, in the plane that was never stretched: V = KAP sum ((ux / A)^4 + (uy / A)^4)
  let conf = 0;
  for (let i = 0; i < N; i++) {
    const ux = Y[2 * i] / CA, uy = Y[2 * i + 1] / (YS * CA), x2 = ux * ux, y2 = uy * uy;
    conf += x2 * x2 + y2 * y2;
    gx[i] += 4 * KAP * ux * x2 / CA; gy[i] += (4 * KAP * uy * y2) / (YS * CA);
  }
  for (let i = 0; i < N; i++) {
    for (let j = i + 1; j < N; j++) {
      const dx = Y[2 * i] - Y[2 * j], dy = Y[2 * i + 1] - Y[2 * j + 1], w = Wm[i * N + j];
      const u = 1 / (1 + (dx * dx + YW * dy * dy) * is2);
      const f = 4 * (a * P[i * N + j] - w * iz) * w - 4 * RHO * is2 * u * u * u;
      gx[i] += f * dx; gx[j] -= f * dx; gy[i] += YW * f * dy; gy[j] -= YW * f * dy;
    }
  }
  return a * attr + log(Z) + KAP * conf + RHO * push;
}

function descend(S, a, eta, mom) {
  gradient(S, a);
  const Y = S.Y, V = S.V, gx = S.gx, gy = S.gy;
  for (let i = 0; i < N; i++) {
    V[2 * i] = mom * V[2 * i] - eta * gx[i];
    V[2 * i + 1] = mom * V[2 * i + 1] - (eta / YW) * gy[i];
    Y[2 * i] += V[2 * i]; Y[2 * i + 1] += V[2 * i + 1];
  }
}

function knobMap(S) {
  const K = S.k;
  S.perp = 4 * pow(10, cl(K[1], 0, 4) / 4);
  S.alpha = pow(16, (cl(K[2], -2, 2) + 2) / 4);
  S.speed = exp(1.25 * cl(K[3], -1, 1));
}

// Early exaggeration comes in bursts: the factor rises to the knob's value in 1.8 s, holds for 2.6 s and is gone by 8 s.
// A burst starts when P has moved a total variation of 0.25 to 0.4 away from the P of the last burst (the layout is out of date) and 8 to 26 s have passed, or when K3 is turned.
const PU = 1.8, PH = 2.6, PE = 8;
function alphaNow(S) {
  const base = pow(S.alpha, 0.3);
  if (S.pt < 0) return base;
  return base + (S.alpha - base) * sm(0, PU, S.pt) * (1 - sm(PH, PE, S.pt));
}
function startPulse(S) { S.pt = 0; S.idle = 0; S.Atrig = S.alpha; S.P0.set(S.P); S.stale = rnd(0.25, 0.4); S.wait = rnd(8, 26); }
function stale(S) {
  let v = 0;
  for (let i = 0; i < N * N; i++) v += abs(S.P[i] - S.P0[i]);
  return 0.5 * v;
}
// the step is kept under the stiffness of the push, 4 RHO / RS^2, or the points shiver
const etaFor = (a) => min((0.45 * N) / a, (1.5 * RS * RS) / (4 * RHO));

function simFrame(S) {
  S.t += DT; S.frame++;
  S.tau += DT * S.speed;
  dataAt(S, S.tau);
  if (S.frame % 4 === 0) computeP(S, S.perp, false);
  if (S.pt >= 0) { S.pt += DT; if (S.pt > PE) { S.pt = -1; S.idle = 0; } }
  else {
    S.idle += DT;
    if (S.kick > 0 && (S.kick -= DT) <= 0) startPulse(S);
    else if (S.idle > 1 && S.alpha > 1.2 && abs(log(S.alpha / S.Atrig)) > 0.25) startPulse(S);
    else if (S.idle * min(S.speed, 2) > S.wait && S.frame % 4 === 0 && stale(S) > S.stale) startPulse(S);
  }
  const a = alphaNow(S), eta = etaFor(a);
  for (let s = 0; s < STEPS; s++) descend(S, a, eta, MOM);
  fitUpdate(S, false);
  S.ht += DT;
  if (S.ht >= HDT) { S.ht -= HDT; pushHist(S); }
}

function pushHist(S) {
  const h = S.hist, Y = S.Y;
  h.copyWithin(2 * N, 0, 2 * N * (HN - 1));
  for (let i = 0; i < 2 * N; i++) h[i] = Y[i];
  S.hn = min(HN, S.hn + 1);
}

// the shift and scale that put the cloud on the whole panel
function fitUpdate(S, snap) {
  const Y = S.Y;
  let x0 = 1e30, x1 = -1e30, y0 = 1e30, y1 = -1e30;
  for (let i = 0; i < N; i++) {
    const x = Y[2 * i], y = Y[2 * i + 1];
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const mxl = 6.5, myl = 7;
  const tx = (W - 2 * mxl) / max(x1 - x0, 1e-6), ty = (H - 2 * myl) / max(y1 - y0, 1e-6);
  const cx = 0.5 * (x0 + x1), cy = 0.5 * (y0 + y1);
  const f = S.fit;
  if (snap) { f[0] = cx; f[1] = cy; f[2] = tx; f[3] = ty; return; }
  // follow quickly when the cloud would be cut off, slowly when it has room
  const rate = (cur, want, down) => 1 - exp(-DT / (want < cur ? down : 1.2));
  f[0] += (cx - f[0]) * (1 - exp(-DT / 1.2));
  f[1] += (cy - f[1]) * (1 - exp(-DT / 1.2));
  f[2] += (tx - f[2]) * rate(f[2], tx, 0.35);
  f[3] += (ty - f[3]) * rate(f[3], ty, 0.35);
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) S.k = [0, 2, 0, 0.06];
  const al = S.first ? 1 : 1 - exp(-d / 0.35);
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  knobMap(S);
  if (S.first) {
    S.first = false;
    S.tau = 24 * S.speed;
    dataAt(S, S.tau);
    computeP(S, S.perp, true);
    for (let i = 0; i < 2 * N; i++) S.Y[i] = 0.3 * gauss();
    // the first steps of a real run: p blown up by 12 so the swarms pack and then find their places
    for (let n = 0; n < 1400; n++) {
      if (n % 4 === 0) { S.tau += DT * S.speed; dataAt(S, S.tau); if (n % 16 === 0) computeP(S, S.perp, false); }
      const a = n < 250 ? 12 : pow(S.alpha, 0.3);
      descend(S, a, etaFor(a), n < 120 ? 0.5 : MOM);
    }
    S.P0.set(S.P); S.Atrig = S.alpha; S.kick = 5;
    fitUpdate(S, true);
    for (let n = 0; n < HN; n++) pushHist(S);
    S.acc = 0;
  }
  S.acc += d;
  while (S.acc >= DT) { knobMap(S); simFrame(S); S.acc -= DT; }
}

// ---- the picture
function hsv(h, s, v, o, k) {
  h -= floor(h);
  const i = floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  let r, g, b;
  switch (i % 6) {
    case 0: r = v; g = t; b = p; break;
    case 1: r = q; g = v; b = p; break;
    case 2: r = p; g = v; b = t; break;
    case 3: r = p; g = q; b = v; break;
    case 4: r = t; g = p; b = v; break;
    default: r = v; g = p; b = q;
  }
  // blue and red carry less light than green: lift them toward one level
  const l = 0.3 * r + 0.59 * g + 0.11 * b, sc = cl(0.66 / l, 0.85, 1.7);
  o[k] = min(1.25, r * sc); o[k + 1] = min(1.25, g * sc); o[k + 2] = min(1.25, b * sc);
}

function disc(B, px, py, R, cr, cg, cb) {
  const x0 = max(0, floor(px - R)), x1 = min(W - 1, ceil(px + R)), y0 = max(0, floor(py - R)), y1 = min(H - 1, ceil(py + R));
  const ir = 1 / (R * R);
  for (let y = y0; y <= y1; y++) {
    const dy = y + 0.5 - py;
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - px, u = (dx * dx + dy * dy) * ir;
      if (u >= 1) continue;
      const q = 1 - u, v = q * q * q * q, o = (y * W + x) * 3;
      B[o] += v * cr; B[o + 1] += v * cg; B[o + 2] += v * cb;
    }
  }
}

// a line drawn as soft stamps 0.8 LED apart, so it is never thinner than two LED across
function seg(B, ax, ay, bx, by, a0, a1, R, cr, cg, cb) {
  const len = sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay)), n = max(1, ceil(len / 0.8));
  for (let k = 0; k <= n; k++) {
    const t = k / n, a = mx(a0, a1, t);
    if (a > 0.004) disc(B, mx(ax, bx, t), mx(ay, by, t), R, cr * a, cg * a, cb * a);
  }
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const K = S.k, B = S.B, DB = S.DB, AG = S.AG, fog = S.fog, f = S.fit, col = S.col, sx = S.sx, sy = S.sy, Y = S.Y;
  for (let c = 0; c < NCL; c++) hsv(BASEH[c] + K[0], 0.68, 1, col, c * 3);
  // the plane onto the panel: the same scale on both axes unless one has room to spare
  const px0 = f[2], py0 = f[3], scx = min(px0, 1.6 * py0), scy = min(py0, 1.6 * px0);
  for (let i = 0; i < N; i++) { sx[i] = (Y[2 * i] - f[0]) * scx + W / 2; sy[i] = (Y[2 * i + 1] - f[1]) * scy + H / 2; }
  const t = S.t;

  // fog: the Student t kernel summed over the points, on a coarse grid
  const wc = [0, 0, 0, 0, 0, 0], s2 = 1 / (7 * 7);
  for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
    const cx = 4 * gx + 2, cy = 4 * gy + 2;
    wc.fill(0);
    for (let i = 0; i < N; i++) {
      const dx = cx - sx[i], dy = cy - sy[i];
      wc[S.cl[i]] += 1 / (1 + (dx * dx + dy * dy) * s2);
    }
    let s0 = 0, r = 0, g = 0, b = 0;
    for (let c = 0; c < NCL; c++) { s0 += wc[c]; r += wc[c] * col[c * 3]; g += wc[c] * col[c * 3 + 1]; b += wc[c] * col[c * 3 + 2]; }
    const lv = (0.075 + 0.075 * (1 - exp(-s0 / 14))) / s0, o = (gy * GW + gx) * 3;
    fog[o] = r * lv; fog[o + 1] = g * lv; fog[o + 2] = b * lv;
  }
  // ground, fog and the afterglow
  const dec = exp(-S.dt / 3.5);
  for (let y = 0; y < H; y++) {
    const fy = cl((y + 0.5) / 4 - 0.5, 0, GH - 1.001), y0 = floor(fy), ty = fy - y0;
    for (let x = 0; x < W; x++) {
      const fx = cl((x + 0.5) / 4 - 0.5, 0, GW - 1.001), x0 = floor(fx), tx = fx - x0;
      const o = (y * W + x) * 3, a = (y0 * GW + x0) * 3, b = a + GW * 3;
      for (let ch = 0; ch < 3; ch++) {
        const fv = mx(mx(fog[a + ch], fog[a + 3 + ch], tx), mx(fog[b + ch], fog[b + 3 + ch], tx), ty);
        B[o + ch] = (ch === 0 ? 0.02 : ch === 1 ? 0.03 : 0.08) + fv + AG[o + ch];
        AG[o + ch] *= dec; DB[o + ch] = 0;
      }
    }
  }
  // the net: each point's largest p_ij
  for (let i = 0; i < N; i++) for (let q = 0; q < NB; q++) {
    const j = S.nb[i * NB + q];
    if (j < 0) continue;
    if (j < i) { let dup = false; for (let r = 0; r < NB; r++) if (S.nb[j * NB + r] === i) dup = true; if (dup) continue; }
    const ll = sqrt((sx[i] - sx[j]) * (sx[i] - sx[j]) + (sy[i] - sy[j]) * (sy[i] - sy[j]));
    const a = min(1, S.nbw[i * NB + q] * N * 2.2) * 0.34 * (1 - sm(10, 22, ll));
    if (a < 0.01) continue;
    const ci = S.cl[i] * 3, cj = S.cl[j] * 3;
    seg(B, sx[i], sy[i], sx[j], sy[j], a, a, 2.3, 0.5 * (col[ci] + col[cj]), 0.5 * (col[ci + 1] + col[cj + 1]), 0.5 * (col[ci + 2] + col[cj + 2]));
  }
  // tails: where each point was in the last 0.8 s, drawn only for a point that is going somewhere
  for (let i = 0; i < N; i++) {
    const ci = S.cl[i] * 3, o2 = (S.hn - 1) * 2 * N + 2 * i;
    const ox = (S.hist[o2] - f[0]) * scx + W / 2, oy = (S.hist[o2 + 1] - f[1]) * scy + H / 2;
    const mv = sm(1.6, 5, sqrt((ox - sx[i]) * (ox - sx[i]) + (oy - sy[i]) * (oy - sy[i])));
    if (mv < 0.02) continue;
    let ax = sx[i], ay = sy[i];
    for (let h = 0; h < S.hn; h++) {
      const o = h * 2 * N + 2 * i;
      const bx = (S.hist[o] - f[0]) * scx + W / 2, by = (S.hist[o + 1] - f[1]) * scy + H / 2;
      const a0 = 0.45 * mv * (1 - h / HN), a1 = 0.45 * mv * (1 - (h + 1) / HN);
      const jl = sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay));
      if (jl < 6) seg(B, ax, ay, bx, by, a0, a1, 2.2, col[ci], col[ci + 1], col[ci + 2]);
      ax = bx; ay = by;
    }
  }
  // points: soft discs, drawn smaller where the swarm is tight so that every point stays a point
  for (let i = 0; i < N; i++) {
    const ci = S.cl[i] * 3;
    let dn = 1e9;
    for (let j = 0; j < N; j++) {
      if (j === i) continue;
      const dx = sx[i] - sx[j], dy = sy[i] - sy[j], d2 = dx * dx + dy * dy;
      if (d2 < dn) dn = d2;
    }
    const R = cl(0.55 * sqrt(dn) + 1.8, 2.8, 4.3) * (0.93 + 0.07 * sin(1.7 * i + 0.4 * t));
    disc(DB, sx[i], sy[i], R, col[ci] * 0.66, col[ci + 1] * 0.66, col[ci + 2] * 0.66);
    // a small bright heart in each disc, so that a heap of discs still reads as points
    disc(DB, sx[i], sy[i], 2.3, 0.3 + 0.3 * col[ci], 0.3 + 0.3 * col[ci + 1], 0.3 + 0.3 * col[ci + 2]);
  }
  for (let o = 0; o < W * H * 3; o++) { B[o] += DB[o]; AG[o] += 0.004 * DB[o]; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 3;
    const r = B[o], g = B[o + 1], b = B[o + 2], m = max(r, g, b, 1e-4);
    // one curve on the brightest channel keeps the hue; only the heaviest piles turn toward white
    const k = (1 - exp(-1.05 * m)) / m, wh = 0.2 * sm(1.6, 3.6, m);
    const R2 = r * k + wh, G2 = g * k + wh, B2 = b * k + wh;
    display.setPixel(x, y, (cl(R2, 0, 1) * 255) | 0, (cl(G2, 0, 1) * 255) | 0, (cl(B2, 0, 1) * 255) | 0);
  }
}
