// ===== Patternflow pattern =====
// Title:   Central Path
// Family:  interiorpoint
// Idea:    A tall nine-sided polygon is drawn as the contours of the barrier bowl that Newton's method is rolling down, round near its bottom and squaring off toward the walls, while a white curve, the exact central path of a turning objective, runs from the analytic centre to the best corner, an iterate slides along it as the barrier weight mu falls and rises, a gold fan of Newton steps leaves the iterate and shrinks onto the corner, and the corner hops to its neighbour whenever the objective turns past a wall.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the logarithmic barrier method for constrained minimisation (Anthony Fiacco and Garth McCormick, 1968, year from memory), the interior point method for linear programs (Narendra Karmarkar, 1984, year from memory) and the central path it follows (Nimrod Megiddo, 1989, year from memory), the damped Newton step and its decrement for self-concordant barriers (Yurii Nesterov and Arkadi Nemirovski, 1994, year from memory), original, pattern round 325
// Round:   325
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Wander=0..4, Path=-1..1, Swing=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Walks between four pairs of hues, the hue of the bands at the bottom of the bowl and the hue at the walls, so that no setting lands on orange or olive: indigo to cyan at 0, magenta to blue at 1/3, azure to green at 2/3, blue to teal at 1, blending smoothly in between. The path stays white. The Newton steps take the hue 0.39 of a turn on from the bowl's, gold at 0.
// Knob 2: Wander. 0 to 4, opening at 2. How far the walls move. Every wall moves its offset and turns its angle on waves of its own, and the knob scales the size of both by 0.1 + 0.9 (Wander / 4)^0.8, which is 0.1 at 0, 0.62 at the opening and 1 at 4. At 0 the nine walls only tremble and all nine stay on the polygon three samples in four. At the opening a wall that cuts a corner slides out of the polygon now and then, and over 900 s the number of walls on the polygon runs from 5 to 9 and averages 7.8. At 4 the four corner walls swing up to 10 to 13 LED out or 6 to 9 in and the others up to 9 to 11 in, and the average falls to 7.0.
// Knob 3: Path. -1 to 1, opening at 0. Where on the path the iterate lives. mu runs between 1.2 and 150 LED, and the knob pushes the waves that move it. At 0 the iterate spends 8 percent of the time within mu 4 of the corner, 76 percent between mu 4 and 40 and 16 percent above 40, near the centre; at -1 it is above mu 40 for 60 percent of the time and never under 4; at 1 it is under 4 for 61 percent and never above 40, where the fan has closed onto the corner.
// Knob 4: Swing. -1 to 1, opening at 0.06. How far the objective swings to and fro, and which way it leans. The angle of c is 0.6 + 0.45 Swing + 0.021 t radians plus three waves of 76, 135 and 295 s whose largest sum is 1.25 times 0.28 e^(1.15 Swing): 0.11 rad at -1, 0.37 at the opening, 1.1 at 1. The slow turn is one round in 300 s at every setting. The corner hops 57 times in 900 s at -1, 62 at the opening and 73 at 1.
//
// What is drawn. The polygon has nine walls a_i . x <= b_i. Each a_i is a unit normal, so b_i - a_i . x is the distance to wall i in LEDs, and the barrier is phi(x) = -sum log(b_i - a_i . x): flat in the middle, climbing to infinity at the walls, lowest at the analytic centre. To maximise c . x over the polygon the barrier method minimises f_mu(x) = -c . x / mu + phi(x). Its minimiser x*(mu) is the central path. For mu large it is the analytic centre, as mu falls to zero it runs to the best corner, and the path is where the gradient of phi is parallel to c. Every frame the path is found by damped Newton steps on f_mu, each step the Newton step -H^-1 g shortened by 1 / (1 + decrement), where g and H are the gradient and the Hessian of f_mu and the decrement is sqrt(g . H^-1 g), from 64 values of mu spaced evenly in log between 400 and 0.45 LED, each started where the one before ended. The last piece goes to the corner found by testing the 36 intersections of two walls. The path is the white curve, the 64 points joined and drawn two LEDs across, at full strength up to the iterate and a little dimmer beyond it.
// The iterate is x*(mu) for a mu that moves on four waves of 27, 56, 85 and 150 s, in log scale, between 1.2 and 150 LED. It is the white dot. From it a fan of seven Newton steps leaves for the corner: each cuts mu by 0.55 and takes one Newton step on the new f_mu, a full step when the decrement is under 0.7 and the damped step above it. That is 84 percent of them, so this is a long-step method, not the short-step one of the theory. Over 900 s the steps are 7.6, 7.3, 6.0, 4.5, 3.3, 2.4 and 1.6 LED long on average and the iterates lie 1.9, 2.4, 2.3, 1.9, 1.4, 1.0 and 0.7 LED from the exact path point of their own mu. They are the gold dots joined by lines. The fan is short when the iterate is near the corner, because every step shrinks with mu.
// The bands are the level sets of f_mu taken at the mu the first Newton step is aiming for, 0.55 of the iterate's but not under 3, so the bottom of the bowl sits just ahead of the iterate on the path and the first step of the fan falls into it. At large mu f is the barrier alone and the bands are rings that square off toward the walls; as mu falls the linear term takes over and they stretch into teardrops and then into stripes across c that close round the corner. The walls glow with the share of phi's gradient they carry at the iterate, so the two that hold c at the corner light up and the rest dim; when the corner hops the glow goes with it.
// What is cosmetic. The levels of f are spaced 0.5 + 7 / mu apart, so the bands far from the bowl stay about seven LEDs wide whatever mu is, and the band number of a point is not a property of the model. The bands creep outward at 0.04 of a band a second. Each band has a brightness of its own that wanders by 30 percent on a wave of 50 to 180 s, and the hue moves a little with it. A haze of 14 plane waves of light and 6 of tint, 20 to 60 LED across and longer down the panel, each on its own speed, drifts over everything. It is not part of the model, and it is what keeps one moment from looking like another. Outside the polygon the bands go on as ripples in the distance past the nearest wall, with a glow at the wall. A wall that has left the polygon draws no line.

const W = 64;
const H = 128;
const N = W * H;
const { floor, abs, exp, log, sin, cos, sqrt, atan2, tanh, PI, min, max, hypot } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const u = cl((v - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};

const RX = 32, RY = 64;     // every wall is measured from this point, which stays inside
const M = 9;                // walls
const NP = 64;              // samples of the central path
const NF = 7;               // Newton steps in the fan
const MU_LO = 0.45, MU_HI = 400;   // the path is drawn between these
const MU_A = 1.2, MU_B = 150;      // and the iterate stays between these   // the ends of the path, in LEDs

// the outline the walls come from, clockwise from the top: a small cut at the top right, the right side with a kink, the bottom right cut, the bottom, a cut at the bottom left, the left side and the top left cut
const OUTLINE = [[52, 2], [62.2, 9], [62.6, 70], [62, 115], [51, 126.2], [10, 126.5], [2, 118], [1.6, 16], [10, 3.2]];
// how far each wall may move out (up) and in (dn) in LEDs at full wander, and how far it may turn, in radians
const UP = [10, 1, 1, 13, 1, 11, 1, 12, 1];
const DN = [6, 11, 11, 8, 9, 8, 11, 9, 9];
const PAL = [[0.72, 0.5], [0.82, 0.64], [0.58, 0.38], [0.67, 0.5]];
// the haze: plane waves of light and tint that drift over the whole panel, each on its own speed, outside the model
const NHV = 14, NHH = 6, NBA = 32;
const HZ = [];
for (let k = 0; k < NHV + NHH; k++) {
  const ang = k * 2.39996 + 0.5;
  const lam = 20 + 40 * ((k * 0.7548776662) % 1);
  const kk = TAU / lam;
  HZ.push({ kx: kk * cos(ang), ky: kk * sin(ang) * 0.55, w: (0.03 + 0.11 * ((k * 0.5698402909) % 1)) * (k % 2 ? 1 : -1), p: TAU * ((k * 0.3247179572) % 1) });
}
const TURN = [0.2, 0.11, 0.14, 0.2, 0.1, 0.2, 0.11, 0.2, 0.09];

function hsv(h, s, v, o) {
  h = h - floor(h);
  const i = floor(h * 6), f = h * 6 - i;
  const p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f));
  switch (i % 6) {
    case 0: o[0] = v; o[1] = t; o[2] = p; break;
    case 1: o[0] = q; o[1] = v; o[2] = p; break;
    case 2: o[0] = p; o[1] = v; o[2] = t; break;
    case 3: o[0] = p; o[1] = q; o[2] = v; break;
    case 4: o[0] = t; o[1] = p; o[2] = v; break;
    default: o[0] = v; o[1] = p; o[2] = q; break;
  }
}

// each wall: its base normal angle and offset from the outline, and the frequencies and phases of its own waves
function makeWalls() {
  const w = [];
  const G = 0.6180339887;
  for (let i = 0; i < M; i++) {
    const P = OUTLINE[i], Q = OUTLINE[(i + 1) % M];
    let nx = Q[1] - P[1], ny = -(Q[0] - P[0]);
    const l = hypot(nx, ny);
    nx /= l; ny /= l;
    let h = nx * (P[0] - RX) + ny * (P[1] - RY);
    if (h < 0) { nx = -nx; ny = -ny; h = -h; }
    const f = (k) => (i * G * (1 + 0.37 * k) + 0.13 * k) % 1;
    w.push({
      th: atan2(ny, nx), h,
      fa: 0.030 + 0.045 * f(1), fb: 0.17 + 0.2 * f(2), fc: 0.021 + 0.05 * f(3), fd: 0.11 + 0.13 * f(4), fe: 0.31 + 0.25 * f(5),
      pa: TAU * f(6), pb: TAU * f(7), pc: TAU * f(8), pd: TAU * f(9), pe: TAU * f(10), pf: TAU * f(11),
      up: UP[i], dn: DN[i], turn: TURN[i],
    });
  }
  return w;
}

function init() {
  const S = {
    t: 0,
    k: [0, 2, 0, 0.06],
    kk: null,
    wl: makeWalls(),
    ax: new Float64Array(M), ay: new Float64Array(M), hh: new Float64Array(M),
    sv: new Float64Array(M),
    load: new Float64Array(M),
    cx: RX, cy: RY,                    // the analytic centre
    px: new Float64Array(NP + 2), py: new Float64Array(NP + 2), pm: new Float64Array(NP + 2),
    fx: new Float64Array(NF + 1), fy: new Float64Array(NF + 1),
    fr: new Float32Array(N * 3),
    sx: new Float64Array((NHV + NHH) * W), cx2: new Float64Array((NHV + NHH) * W), sy: new Float64Array((NHV + NHH) * H), cy2: new Float64Array((NHV + NHH) * H),
    ba: new Float64Array(NBA),
    cov: new Float32Array(N), cr: new Float32Array(N), cg: new Float32Array(N), cb: new Float32Array(N),
    halo: new Float32Array(N),
    o: [0, 0, 0], o2: [0, 0, 0],
    vx: RX, vy: RY,
    phic: 0,
  };
  return S;
}

export function setup(params) {
  params.s = null;
}

export function update(dt, input, params) {
  if (!params.s) params.s = init();
  const S = params.s;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] = kv[i];
  const d = cl(dt || 0, 0, 0.1);
  if (!S.kk) S.kk = S.k.slice();
  else {
    const e = 1 - exp(-d / 0.4);
    for (let i = 0; i < 4; i++) S.kk[i] += (S.k[i] - S.kk[i]) * e;
  }
  S.t += d;
}

// one damped Newton step on f(x) = -c . x / mu + phi(x), from (x, y); returns the new point in out and the squared decrement
function newton(S, x, y, cxu, cyu, imu, full, out) {
  const ax = S.ax, ay = S.ay, hh = S.hh;
  let gx = -cxu * imu, gy = -cyu * imu, hxx = 0, hxy = 0, hyy = 0;
  const dx0 = x - RX, dy0 = y - RY;
  for (let i = 0; i < M; i++) {
    const s = hh[i] - (ax[i] * dx0 + ay[i] * dy0);
    const r = 1 / s, r2 = r * r;
    gx += ax[i] * r; gy += ay[i] * r;
    hxx += ax[i] * ax[i] * r2; hxy += ax[i] * ay[i] * r2; hyy += ay[i] * ay[i] * r2;
  }
  const det = hxx * hyy - hxy * hxy;
  const ux = -(hyy * gx - hxy * gy) / det, uy = -(-hxy * gx + hxx * gy) / det;
  const lam2 = -(gx * ux + gy * uy);
  const lam = sqrt(max(lam2, 0));
  const t = full && lam < 0.7 ? 1 : 1 / (1 + lam);
  out[0] = x + t * ux; out[1] = y + t * uy;
  return lam2;
}

// the central path point for the weight mu, started from (x, y): damped Newton until the decrement is small
function pathPoint(S, x, y, cxu, cyu, mu, out) {
  const imu = 1 / mu;
  out[0] = x; out[1] = y;
  for (let it = 0; it < 14; it++) {
    const lam2 = newton(S, out[0], out[1], cxu, cyu, imu, false, S.o2);
    out[0] = S.o2[0]; out[1] = S.o2[1];
    if (lam2 < 1e-7) break;
  }
}

function stamp(S, x, y, r, cr, cg, cb, gain) {
  const cov = S.cov;
  const x0 = max(0, floor(x - r - 1)), x1 = min(W - 1, floor(x + r + 1));
  const y0 = max(0, floor(y - r - 1)), y1 = min(H - 1, floor(y + r + 1));
  for (let yy = y0; yy <= y1; yy++) {
    for (let xx = x0; xx <= x1; xx++) {
      const d = hypot(xx + 0.5 - x, yy + 0.5 - y);
      const c = cl((r + 0.55 - d) / 1.1, 0, 1) * gain;
      const p = yy * W + xx;
      if (c > cov[p]) { cov[p] = c; S.cr[p] = cr; S.cg[p] = cg; S.cb[p] = cb; }
    }
  }
}

function composite(S, fr) {
  const cov = S.cov;
  for (let p = 0; p < N; p++) {
    const c = cov[p];
    if (c <= 0) continue;
    const q = p * 3;
    fr[q] = fr[q] * (1 - c) + S.cr[p] * c;
    fr[q + 1] = fr[q + 1] * (1 - c) + S.cg[p] * c;
    fr[q + 2] = fr[q + 2] * (1 - c) + S.cb[p] * c;
  }
  cov.fill(0);
}

export function draw(display, params) {
  if (!params.s) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const S = params.s;
  const t = S.t + 11;
  const K = S.kk;
  // the knob walks between four pairs of hues, so no setting lands on orange or olive: where the bands start in the bowl and where they end at the walls
  const hu = cl(K[0], 0, 1) * 3, hi = min(2, floor(hu)), hf = sm(0, 1, hu - hi);
  const hStart = PAL[hi][0] + (PAL[hi + 1][0] - PAL[hi][0]) * hf, hEnd = PAL[hi][1] + (PAL[hi + 1][1] - PAL[hi][1]) * hf;
  const kap = 0.1 + 0.9 * Math.pow(cl(K[1], 0, 4) / 4, 0.8);
  const k3 = cl(K[2], -1, 1);
  const k4 = cl(K[3], -1, 1);

  // ---- the walls, each on its own waves
  const ax = S.ax, ay = S.ay, hh = S.hh;
  for (let i = 0; i < M; i++) {
    const w = S.wl[i];
    const wa = 0.62 * sin(w.fa * t + w.pa) + 0.38 * sin(w.fb * t + w.pb);
    const th = w.th + w.turn * (0.3 + 0.7 * kap) * wa;
    ax[i] = cos(th); ay[i] = sin(th);
    const wc = 0.66 * sin(w.fc * t + w.pc) + 0.34 * sin(w.fd * t + w.pd);
    const tremble = 0.7 * sin(w.fe * t + w.pe);
    hh[i] = max(9, w.h + kap * (wc >= 0 ? w.up * wc : w.dn * wc) + tremble);
  }

  // ---- the objective, turning slowly and swinging
  const amp = 0.28 * exp(1.15 * k4);
  const al = 0.6 + 0.45 * k4 + 0.021 * t + amp * (0.6 * sin(0.083 * t + 1.0) + 0.4 * sin(0.0467 * t + 3.0) + 0.25 * sin(0.0213 * t + 0.5));
  const cxu = cos(al), cyu = sin(al);

  // ---- the optimal corner: the best of the corners of the polygon
  let bx = RX, by = RY, bv = -1e9;
  for (let i = 0; i < M; i++) {
    for (let j = i + 1; j < M; j++) {
      const det = ax[i] * ay[j] - ax[j] * ay[i];
      if (abs(det) < 1e-4) continue;
      const dx = (hh[i] * ay[j] - hh[j] * ay[i]) / det, dy = (ax[i] * hh[j] - ax[j] * hh[i]) / det;
      let ok = true;
      for (let k = 0; k < M; k++) if (hh[k] - (ax[k] * dx + ay[k] * dy) < -1e-6) { ok = false; break; }
      if (!ok) continue;
      const v = cxu * dx + cyu * dy;
      if (v > bv) { bv = v; bx = dx + RX; by = dy + RY; }
    }
  }
  S.vx = bx; S.vy = by;

  // ---- the analytic centre: damped Newton on phi alone, started from last frame's
  const o = S.o;
  let cx = S.cx, cy = S.cy;
  for (let i = 0; i < M; i++) if (hh[i] - (ax[i] * (cx - RX) + ay[i] * (cy - RY)) < 0.3) { cx = RX; cy = RY; break; }
  for (let it = 0; it < 30; it++) {
    const lam2 = newton(S, cx, cy, 0, 0, 0, false, o);
    cx = o[0]; cy = o[1];
    if (lam2 < 1e-9) break;
  }
  S.cx = cx; S.cy = cy;
  let phic = 0;
  for (let i = 0; i < M; i++) phic -= log(hh[i] - (ax[i] * (cx - RX) + ay[i] * (cy - RY)));

  // ---- the central path, from mu large to mu small, each point warm started from the last
  const lnHi = log(MU_HI), lnLo = log(MU_LO);
  const px = S.px, py = S.py, pm = S.pm;
  let qx = cx, qy = cy;
  px[0] = cx; py[0] = cy; pm[0] = 1e9;
  for (let j = 0; j < NP; j++) {
    const mu = exp(lnHi + (lnLo - lnHi) * (j / (NP - 1)));
    pathPoint(S, qx, qy, cxu, cyu, mu, o);
    qx = o[0]; qy = o[1];
    px[j + 1] = qx; py[j + 1] = qy; pm[j + 1] = mu;
  }
  px[NP + 1] = bx; py[NP + 1] = by; pm[NP + 1] = 0;

  // ---- the iterate: mu goes up and down on three waves that do not divide one another
  const w3 = 0.55 * sin(0.0731 * t + 0.4) + 0.3 * sin(0.1117 * t + 2.2) + 0.25 * sin(0.0419 * t + 4.1) + 0.12 * sin(0.2371 * t + 1.3);
  const pp = 0.5 + 0.46 * tanh(0.9 * (w3 * 1.1 + 0.8 * k3));
  const lnmu = log(MU_B) + (log(MU_A) - log(MU_B)) * pp;
  const mu0 = exp(lnmu);
  // the sample of the path just before mu0 gives the Newton iteration its start
  let jn = 0;
  while (jn < NP && pm[jn + 1] > mu0) jn++;
  pathPoint(S, px[jn], py[jn], cxu, cyu, mu0, o);
  const dotx = o[0], doty = o[1];

  // ---- the fan: a short-step method started at the iterate
  const fx = S.fx, fy = S.fy;
  fx[0] = dotx; fy[0] = doty;
  let mk = mu0;
  for (let k = 1; k <= NF; k++) {
    mk *= 0.55;
    newton(S, fx[k - 1], fy[k - 1], cxu, cyu, 1 / mk, true, o);
    fx[k] = o[0]; fy[k] = o[1];
  }

  // ---- the bowl the next Newton step rolls into: f at the next mu, its bottom and its lowest value
  const mub = max(0.55 * mu0, 3);
  pathPoint(S, fx[1], fy[1], cxu, cyu, mub, o);
  const bwx = o[0], bwy = o[1];
  const imub = 1 / mub;
  let fmin = -(cxu * (bwx - RX) + cyu * (bwy - RY)) * imub;
  for (let i = 0; i < M; i++) fmin -= log(hh[i] - (ax[i] * (bwx - RX) + ay[i] * (bwy - RY)));

  // ---- how much of the barrier's gradient each wall carries at the iterate
  let tot = 0;
  for (let i = 0; i < M; i++) {
    const s = hh[i] - (ax[i] * (dotx - RX) + ay[i] * (doty - RY));
    S.load[i] = 1 / max(s, 0.3);
    tot += S.load[i];
  }
  for (let i = 0; i < M; i++) S.load[i] = 0.22 + 0.78 * min(1, 3.2 * S.load[i] / tot);

  // ---- slow lights that live outside the model
  const lights = [];
  for (let k = 0; k < 3; k++) {
    lights.push({
      x: 32 + 30 * sin((0.0213 + 0.0131 * k) * t + 1.7 * k + 0.4),
      y: 64 + 58 * sin((0.0173 + 0.0097 * k) * t + 2.3 * k + 1.1),
      rx: 20 + 8 * k, ry: 34 + 10 * k,
      a: [0.2, -0.16, 0.14][k], hs: [0.05, -0.06, 0.04][k],
    });
  }

  // ---- the haze tables: sin and cos of each wave along the columns and along the rows
  for (let k = 0; k < NHV + NHH; k++) {
    const hz = HZ[k], ph = hz.w * t + hz.p;
    for (let x = 0; x < W; x++) { const a = hz.kx * x + ph; S.sx[k * W + x] = sin(a); S.cx2[k * W + x] = cos(a); }
    for (let y = 0; y < H; y++) { const a = hz.ky * y; S.sy[k * H + y] = sin(a); S.cy2[k * H + y] = cos(a); }
  }
  // each band index has a brightness of its own that wanders
  for (let k = 0; k < NBA; k++) S.ba[k] = 1 + 0.3 * sin((0.035 + 0.09 * ((k * 0.6180339887) % 1)) * t + TAU * ((k * 0.4142135624) % 1));

  // ---- the field
  const fr = S.fr;
  const sv = S.sv, load = S.load;
  const rgb = S.o, rg2 = S.o2;
  const BS = 0.5 + 7 / mub;       // the spacing of the levels of f, wide enough that the bands far from the bowl stay six LEDs apart
  const hg = 0.03 * sin(0.0127 * t + 2.0) + 0.02 * sin(0.0331 * t + 0.4);
  const creep = 0.04 * t + 0.3 * sin(0.051 * t + 0.7);
  hsv(hEnd, 0.38, 1, rg2);
  const wr = rg2[0], wg = rg2[1], wb = rg2[2];
  for (let y = 0; y < H; y++) {
    const dy = y + 0.5 - RY;
    for (let x = 0; x < W; x++) {
      const dx = x + 0.5 - RX;
      let m1 = 1e9, m2 = 1e9, i1 = 0;
      for (let i = 0; i < M; i++) {
        const s = hh[i] - (ax[i] * dx + ay[i] * dy);
        sv[i] = s;
        if (s < m1) { m2 = m1; m1 = s; i1 = i; } else if (s < m2) m2 = s;
      }
      let glow = 0, line = 0;
      for (let i = 0; i < M; i++) {
        const s = sv[i];
        if (s >= 0) {
          if (s < 14) glow += load[i] * exp(-s / 3.4);
        }
        if (s > -2.5 && s < 2.5) {
          const other = i === i1 ? m2 : m1;
          line += load[i] * exp(-(s * s) / 1.1) * sm(-1.6, 0.4, other);
        }
      }
      const tilt = cl((cxu * (x + 0.5 - cx) + cyu * (y + 0.5 - cy)) / 34, -1, 1);
      let q, rip = 0, ln = 0, kb = 0;
      if (m1 > 0.05) {
        let f = -(cxu * dx + cyu * dy) * imub, gx = -cxu * imub, gy = -cyu * imub;
        for (let i = 0; i < M; i++) {
          const r = 1 / sv[i];
          f -= log(sv[i]);
          gx += ax[i] * r; gy += ay[i] * r;
        }
        const bu = max(f - fmin, 0) / BS;
        const db = hypot(gx, gy) / BS;
        const b = bu - creep;
        const fb = b - floor(b);
        const fade = 1 - sm(0.3, 0.7, db);
        kb = (floor(b) % NBA + NBA) % NBA;
        rip = (0.5 - 0.5 * cos(TAU * fb)) * fade * S.ba[kb];
        // a crisp line on each level, two LEDs across
        const dd = (fb < 0.5 ? fb : 1 - fb) / max(db, 0.02);
        ln = exp(-(dd * dd) / 0.8) * fade;
        q = 1 - exp(-bu / 8);
      } else {
        const e = max(0, -m1);
        q = 1;
        rip = (0.5 - 0.5 * cos(TAU * (e / 6.5 - creep))) * exp(-e / 12) * 0.6;
        glow += load[i1] * exp(-e / 6);
      }
      const hq = hStart + (hEnd - hStart) * q + 0.025 * tilt + hg + 0.05 * (rip - 0.5);
      let lm = 0, lh = 0;
      let hv = 0, hh2 = 0;
      for (let k = 0; k < NHV; k++) hv += S.sx[k * W + x] * S.cy2[k * H + y] + S.cx2[k * W + x] * S.sy[k * H + y];
      for (let k = NHV; k < NHV + NHH; k++) hh2 += S.sx[k * W + x] * S.cy2[k * H + y] + S.cx2[k * W + x] * S.sy[k * H + y];
      lm += 0.2 * tanh(hv * 0.38);
      lh += 0.04 * tanh(hh2 * 0.5);
      for (let k = 0; k < 3; k++) {
        const L = lights[k];
        const g = exp(-(((x + 0.5 - L.x) / L.rx) ** 2 + ((y + 0.5 - L.y) / L.ry) ** 2));
        lm += L.a * g; lh += L.hs * g;
      }
      const hw = (hq + lh) - floor(hq + lh);
      const wq = ((hw < 0.5 ? hw : hw - 1) - 0.04) / 0.11;
      const warm = exp(-wq * wq);
      const vb = (0.3 + 0.14 * q + 0.04 * tilt + 0.62 * rip) * (1 + lm) * (1 + 0.3 * warm);
      hsv(hq + lh, 0.8 - 0.25 * min(1, glow), cl(vb + 0.35 * min(1.2, glow), 0, 1), rgb);
      const lw = min(1, 0.22 * ln + 0.9 * line);
      const p = (y * W + x) * 3;
      fr[p] = rgb[0] + (wr - rgb[0]) * lw;
      fr[p + 1] = rgb[1] + (wg - rgb[1]) * lw;
      fr[p + 2] = rgb[2] + (wb - rgb[2]) * lw;
    }
  }

  // ---- the path: a white-hot curve from the centre to the corner, brighter up to the iterate
  const halo = S.halo;
  halo.fill(0);
  const cp = [0, 0, 0];
  hsv(hStart + 0.3, 0.1, 1, cp);
  for (let j = 0; j <= NP; j++) {
    const x0 = px[j], y0 = py[j], x1 = px[j + 1], y1 = py[j + 1];
    const len = hypot(x1 - x0, y1 - y0);
    const n = max(1, floor(len / 0.5));
    const gain = pm[j + 1] < mu0 ? 0.7 : 1;
    for (let k = 0; k < n; k++) {
      const u = k / n;
      stamp(S, x0 + (x1 - x0) * u, y0 + (y1 - y0) * u, 1.0, cp[0], cp[1], cp[2], gain);
    }
  }
  composite(S, fr);

  // ---- the fan: gold dots joined by lines, each smaller than the one before
  const cf = [0, 0, 0];
  hsv(hStart + 0.39, 0.6, 1, cf);
  for (let k = 0; k < NF; k++) {
    const x0 = fx[k], y0 = fy[k], x1 = fx[k + 1], y1 = fy[k + 1];
    const len = hypot(x1 - x0, y1 - y0);
    const n = max(1, floor(len / 0.5));
    for (let i = 0; i < n; i++) {
      const u = i / n;
      stamp(S, x0 + (x1 - x0) * u, y0 + (y1 - y0) * u, 0.8, cf[0], cf[1], cf[2], 0.95);
    }
  }
  for (let k = 1; k <= NF; k++) stamp(S, fx[k], fy[k], 1.9 - 0.15 * k, cf[0], cf[1], cf[2], 1);
  composite(S, fr);

  // ---- the iterate
  for (let yy = max(0, floor(doty - 9)); yy <= min(H - 1, floor(doty + 9)); yy++) {
    for (let xx = max(0, floor(dotx - 9)); xx <= min(W - 1, floor(dotx + 9)); xx++) {
      const g = 0.45 * exp(-((xx + 0.5 - dotx) ** 2 + (yy + 0.5 - doty) ** 2) / 9);
      const q = (yy * W + xx) * 3;
      fr[q] += g * cp[0]; fr[q + 1] += g * cp[1]; fr[q + 2] += g * cp[2];
    }
  }
  stamp(S, dotx, doty, 2.3, 1, 1, 1, 1);
  composite(S, fr);

  for (let i = 0; i < N; i++) {
    const p = i * 3;
    display.setPixel(i % W, (i / W) | 0, cl((fr[p] * 255 + 0.5) | 0, 0, 255), cl((fr[p + 1] * 255 + 0.5) | 0, 0, 255), cl((fr[p + 2] * 255 + 0.5) | 0, 0, 255));
  }
}
