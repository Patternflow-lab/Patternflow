// ===== Patternflow pattern =====
// Title:   Boudin Chain
// Family:  boudinage
// Idea:    A stack of stiff rock layers is pulled out sideways through soft matrix, so each one grows pinches and swells, necks down, snaps, and the broken sausages spread apart with bright quartz fibres growing across every gap, while fresh layers keep arriving from the right.
// Author:  patternflow-lab
// Date:    2026-11-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: pinch-and-swell and boudinage of a competent layer in a ductile matrix (the name boudin is Max Lohest's, 1909; Hans Ramberg, 1955; R. B. Smith, 1977, all from memory), here a thin-layer force balance with matrix drag and a power-law layer; pattern round 280
// Round:   280
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Stretch=0.4..3, Contrast=-1..1, Veins=-1..1
//
// Knob 1: Hue. Turns the rock palette once round the wheel: cream, ochre, rust, slate and sage beds at 0, the same five stones a quarter of the way round at 0.25, and the start again at 1. The matrix only leans a little warmer or cooler, and the quartz stays pale gold.
// Knob 2: Stretch. 0.4 to 3, opening at 2. How far the stack has been pulled out by the time a bed reaches the left edge: 1.8 times its length at 0.4, 3.7 times at the opening and 5.8 times at 3. The pull is sped up to match, so the crossing takes about 24 seconds at any setting. Low, the beds only ripple and neck. High, each bed is a sparse chain of small blocks far apart.
// Knob 3: Contrast. -1 to 1, opening at 0. How much stiffer the beds are than the matrix. At -1 they stay soft, neck and draw down to a third of their thickness before they snap, and the thin ones mostly stay in one piece across the panel. At 1 they are rigid, snap at three quarters of their thickness, and every bed ends as a row of short slabs. The wobble a bed arrives with is also spaced up to 1.8 times wider in the stiff beds.
// Knob 4: Veins. -1 to 1, opening at 0.06. How much of each gap is filled with quartz: none at -1, a pale fringe on each wall a quarter of the gap wide at the opening with a dark median line left between, and the whole gap solid at 1.
//
// The model. Each of the eight beds is a row of about a hundred material points that the matrix carries from the right edge to the left. The matrix runs at a pure
// extension u = e (x - xa), the same rate e everywhere, so the stretch is 1 at the right edge and Stretch at the left. A bed is a thin layer of area A per
// element, so its thickness is A over the element's length. Its own speed differs from the matrix's by w, found every step from a force balance: the
// layer's tension T = Q R f h (strain rate) has d T / d x = w / hb, the drag of the matrix on its two faces, with the bed's resistance
// R f the stiffness times a power-law factor f = (rate / e) to the 1/n - 1, n = 4, so a neck that strains faster becomes softer and runs away.
// A tridiagonal solve per bed gives w. Q is the Contrast knob. A long block carries its peak tension in its middle, where it can neck again, and blocks over 20 to 30 LED are rare. A neck that is straining over twice the pull and thinner than rb times its bed's thickness snaps, and its element becomes
// a gap that the matrix stretches. Quartz fills a gap from both walls, as tall as the bed beside it. What is drawn and not modelled: the stratigraphy
// that arrives at the right edge (each bed's thickness, stiffness and tone drift on slow clocks of 60 to 340 seconds, with wobble along its length),
// the pull's slow pulses (periods 41, 97 and 163 seconds), the matrix streaks, and the shading.

const W = 64, H = 128, NL = 8, CAP = 700;
const { floor, sqrt, exp, log, sin, cos, min, max, abs, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));

function hsv(h, s, v, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  o[0] = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  o[1] = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  o[2] = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

// ---- constants
const XIN = 70;          // where new material enters, right of the panel (LED)
const XOUT = -6;         // where it is dropped, left of the panel
const TCROSS = 24;       // seconds one bed takes from the right edge to the left edge at any Stretch
const POWN = 4;        // power-law exponent of the layers: strain rate goes as stress to this power
const HRUP = 0.3;        // a neck thinner than this LED snaps
const PRE = 60;          // seconds of model time run before the first frame
const NXC = 512, NYC = 128;   // matrix streak table, cells

// ---- noise helpers
function sines(n, l0, l1) {
  const o = [];
  for (let i = 0; i < n; i++) {
    const wl = l0 * pow(l1 / l0, n > 1 ? i / (n - 1) : 0) * (0.85 + 0.3 * Math.random());
    o.push([TAU / wl, TAU * Math.random(), 1 / sqrt(n)]);
  }
  return o;
}
function ns(set, l) {
  let s = 0;
  for (let i = 0; i < set.length; i++) s += set[i][2] * sin(set[i][0] * l + set[i][1]);
  return s * 1.25; // about +-1
}

// matrix streak table: periodic along u, stretched along u (long streaks), fine across y
function streakTable() {
  const T = new Float32Array(NXC * NYC);
  const octs = [[10, 3.4, 1], [22, 6.5, 0.7], [5, 2.1, 0.4]];
  let mn = 1e9, mx = -1e9;
  const acc = new Float32Array(NXC * NYC);
  for (const [cu, cv, wgt] of octs) {
    const gu = floor(NXC / cu), gv = floor(NYC / cv) + 2;
    const g = new Float32Array(gu * gv);
    for (let k = 0; k < g.length; k++) g[k] = Math.random() * 2 - 1;
    for (let j = 0; j < NYC; j++) {
      const v = j / cv, j0 = floor(v), fv = v - j0, sv = fv * fv * (3 - 2 * fv);
      for (let i = 0; i < NXC; i++) {
        const u = (i / NXC) * gu, i0 = floor(u), fu = u - i0, su = fu * fu * (3 - 2 * fu);
        const ia = i0 % gu, ib = (i0 + 1) % gu;
        const a0 = g[j0 * gu + ia] + (g[j0 * gu + ib] - g[j0 * gu + ia]) * su;
        const a1 = g[(j0 + 1) * gu + ia] + (g[(j0 + 1) * gu + ib] - g[(j0 + 1) * gu + ia]) * su;
        acc[j * NXC + i] += wgt * (a0 + (a1 - a0) * sv);
      }
    }
  }
  for (let k = 0; k < acc.length; k++) { if (acc[k] < mn) mn = acc[k]; if (acc[k] > mx) mx = acc[k]; }
  for (let k = 0; k < acc.length; k++) T[k] = (acc[k] - mn) / (mx - mn);
  return T;
}

// ---- layers
function makeLayer(hb, yc, c0) {
  return {
    hb, yc, c0, n: 0, l: 0,
    X: new Float64Array(CAP), A: new Float64Array(CAP), R: new Float64Array(CAP), C: new Float32Array(CAP),
    Y: new Float32Array(CAP), F: new Float64Array(CAP).fill(1), Wv: new Float64Array(CAP),
    G: new Float64Array(CAP), Dl: new Float64Array(CAP), a: new Float64Array(CAP), cp: new Float64Array(CAP), dp: new Float64Array(CAP),
    nh: sines(4, 0.8 * hb, 2.2 * hb), nr: sines(3, 8, 40), nc: sines(2, 18, 60), ny: sines(3, 14, 60),
    pt: [60 + 140 * Math.random(), TAU * Math.random()], pr: [90 + 160 * Math.random(), TAU * Math.random()], pc: [140 + 200 * Math.random(), TAU * Math.random()],
    amp: 0.16 + 0.1 * Math.random(),
  };
}

export function setup(params) {
  // slots down the panel: thick beds get more room
  const hs = [], gs = [];
  let tot = 0;
  for (let i = 0; i < NL; i++) {
    const h = 7 * pow(16 / 7, Math.random());
    const g = 2.2 + 2.6 * Math.random();
    hs.push(h); gs.push(g); tot += h + g;
  }
  const sc = H / tot;
  const L = [];
  let y = 0;
  const cs = [];
  for (let i = 0; i < NL; i++) cs.push((i * 0.37 + Math.random() * 0.12) % 1);
  for (let i = 0; i < NL; i++) {
    const h = hs[i] * sc, g = gs[i] * sc;
    L.push(makeLayer(h, y + g / 2 + h / 2, cs[i]));
    y += h + g;
  }
  params.s = {
    L, t: 0, E: 0, k: null, eps: 0.04, xa: 80, le: 16, d0: 0.3,
    T: streakTable(),
    Hc: new Float32Array(NL * W), Cc: new Float32Array(NL * W), Yc: new Float32Array(NL * W), Vc: new Float32Array(NL * W), Vh: new Float32Array(NL * W),
    Vt: new Float32Array(NL * W),
    pw: [TAU * Math.random(), TAU * Math.random(), TAU * Math.random()],
    ln: new Float32Array(W), row: new Uint8Array(H),
    hbar: new Float32Array(NL * W), tmp: new Float32Array(W), wS: new Float32Array(W),
    rk: [0, 0, 0, 0], pal: [], first: true, rb: 8, fk: 1,
  };
  for (let y2 = 0; y2 < H; y2++) {
    let b = 0, bd = 1e9;
    for (let i = 0; i < NL; i++) { const d = abs(y2 + 0.5 - L[i].yc); if (d < bd) { bd = d; b = i; } }
    params.s.row[y2] = b;
  }
}

// what comes in at the right edge: the stratigraphy, a bed's thickness, stiffness, tone and wobble, drifting slowly with time
function strat(S, Ly, out) {
  const t = S.t, l = Ly.l;
  const tm = 0.5 + 0.5 * sin(TAU * t / Ly.pt[0] + Ly.pt[1]);
  out.h = max(0.9, Ly.hb * (0.66 + 0.34 * tm) * (1 + Ly.amp * ns(Ly.nh, l / S.fk)));
  out.R = max(0.35, 1 + 0.32 * ns(Ly.nr, l) + 0.25 * sin(TAU * t / Ly.pr[0] + Ly.pr[1]));
  out.c = Ly.c0 + 0.035 * ns(Ly.nc, l) + 0.09 * sin(TAU * t / Ly.pc[0] + Ly.pc[1]);
  out.y = 1.0 * ns(Ly.ny, l);
}
const IN = { h: 0, R: 0, c: 0, y: 0 };

function addPoint(S, Ly, d0) {
  const n = Ly.n;
  Ly.X[n] = n === 0 ? XIN : Ly.X[n - 1] + d0;
  if (n > 0) {
    strat(S, Ly, IN);
    const e = n - 1;
    Ly.A[e] = IN.h * d0; Ly.R[e] = IN.R; Ly.C[e] = IN.c; Ly.Y[e] = IN.y; Ly.F[e] = 1;
    Ly.l += d0;
  }
  Ly.Wv[n] = 0;
  Ly.n = n + 1;
}

function stepLayer(S, Ly, dt, Q, eps, xa, rb) {
  const n = Ly.n;
  if (n < 4) { for (let p = 0; p < n; p++) Ly.X[p] += eps * (Ly.X[p] - xa) * dt; return; }
  const { X, A, R, F, G, Dl, a, cp, dp, Wv } = Ly;
  const ne = n - 1;
  for (let e = 0; e < ne; e++) {
    const d = X[e + 1] - X[e];
    Dl[e] = d;
    const h = A[e] > 0 ? A[e] / d : 0;
    G[e] = Q * R[e] * F[e] * h;
    a[e] = G[e] / d;
  }
  const kap = 1 / Ly.hb;
  // tridiagonal for w at the interior points 1..n-2, w = 0 at both ends
  let prevC = 0, prevD = 0;
  for (let p = 1; p < n - 1; p++) {
    const sub = a[p - 1], sup = a[p], dia = -(a[p] + a[p - 1] + kap * 0.5 * (Dl[p - 1] + Dl[p]));
    const rhs = -eps * (G[p] - G[p - 1]);
    const den = dia - sub * prevC;
    cp[p] = sup / den;
    dp[p] = (rhs - sub * prevD) / den;
    prevC = cp[p]; prevD = dp[p];
  }
  Wv[n - 1] = 0; Wv[0] = 0;
  let w = 0;
  for (let p = n - 2; p >= 1; p--) { w = dp[p] - cp[p] * w; Wv[p] = w; }
  // move, then update the strain-rate factor and break the thin necks
  const tf = min(1, dt / 0.5);
  const rl = 1 / POWN - 1;
  for (let p = 0; p < n; p++) X[p] += (eps * (X[p] - xa) + Wv[p]) * dt;
  for (let p = 1; p < n; p++) if (X[p] < X[p - 1] + 1e-3) X[p] = X[p - 1] + 1e-3;   // the points never cross
  for (let e = 0; e < ne; e++) {
    const d = X[e + 1] - X[e];
    const ed = abs(eps + (Wv[e + 1] - Wv[e]) / Math.max(Dl[e], 1e-6));
    let ft = pow(Math.max(ed, 1e-4) / eps, rl);
    ft = ft < 0.04 ? 0.04 : ft > 8 ? 8 : ft;
    F[e] += (ft - F[e]) * tf;
    if (A[e] > 0 && d > 1e-6 && e > 1 && e < ne - 2) {
      const h = A[e] / d;
      if (h < HRUP) A[e] = 0;
      else if (ed > 2.2 * eps) {
        // a neck that is straining well above the pull snaps once it is thin enough against its neighbourhood
        let s1 = 0, m = 0;
        for (let q = max(0, e - 8); q <= min(ne - 1, e + 8); q++) if (A[q] > 0) { s1 += A[q] / (X[q + 1] - X[q]); m++; }
        if (h < rb * max(s1 / max(1, m), 0.6 * Ly.hb)) A[e] = 0;
      }
    }
  }
}

function simStep(S, dt) {
  const K = S.k;
  S.t += dt;
  // stretch pulses: the pull speeds up and eases off, so the zone where beds neck slides along the panel
  const pul = 1 + 0.32 * sin(TAU * S.t / 97 + S.pw[0]) + 0.2 * sin(TAU * S.t / 163 + S.pw[1]) + 0.1 * sin(TAU * S.t / 41 + S.pw[2]);
  const E = cl(0.4 + 0.45 * K[1], 0.4, 1.75);              // log of the stretch by the left edge
  const sx = exp(E);
  const le = 70 / (sx - 1);                                // length scale of the flow: the stretch is 1 at x = 64 and sx at x = -6
  S.le = le; S.xa = 64 + le;
  S.eps = (E / TCROSS) * pul;
  S.d0 = cl(1.25 / sx, 0.14, 0.7);
  S.E += S.eps * dt;
  const Q = 0.62 * exp(0.95 * K[2]);                       // stiffness length squared, in units of a bed's thickness
  S.fk = pow(Q / 0.62, 0.3);                               // the wobble a bed arrives with is spaced further apart in stiffer beds
  S.rb = 0.32 + 0.45 * sm(-1, 1, K[2]);                     // how thin a neck is against its bed when it snaps: soft beds draw down to a third first, rigid ones snap at three quarters
  for (let i = 0; i < NL; i++) {
    const Ly = S.L[i];
    stepLayer(S, Ly, dt, Q, S.eps, S.xa, S.rb);
    // drop what has left on the left
    let k = 0;
    while (k < Ly.n - 3 && Ly.X[k + 1] < XOUT) k++;
    if (k > 0) {
      const m = Ly.n - k;
      Ly.X.copyWithin(0, k, Ly.n); Ly.A.copyWithin(0, k, Ly.n); Ly.R.copyWithin(0, k, Ly.n); Ly.C.copyWithin(0, k, Ly.n);
      Ly.Y.copyWithin(0, k, Ly.n); Ly.F.copyWithin(0, k, Ly.n);
      Ly.n = m;
    }
    // take in new material on the right
    let guard = 0;
    while ((Ly.n === 0 || Ly.X[Ly.n - 1] + S.d0 <= XIN) && Ly.n < CAP - 2 && guard++ < 40) addPoint(S, Ly, S.d0);
  }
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
    S.t = 0;
    let a = PRE;
    while (a > 0) { simStep(S, 0.05); a -= 0.05; }
    S.t = 40 + 400 * Math.random();
  }
  let acc = d;
  while (acc > 1e-9) { const h = acc > 0.034 ? 0.034 : acc; simStep(S, h); acc -= h; }
}

// the palette: five stones, rotated by Hue, as RGB
const STONES = [[0.115, 0.30, 0.86], [0.095, 0.66, 0.74], [0.04, 0.70, 0.58], [0.575, 0.30, 0.56], [0.20, 0.32, 0.60]];

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const hue = S.k[0], vq = cl(0.5 + 0.5 * S.k[3], 0, 1);
  const pal = S.pal, C = [0, 0, 0];
  for (let i = 0; i < 5; i++) { hsv(STONES[i][0] + hue, STONES[i][1], STONES[i][2], C); pal[i] = [C[0], C[1], C[2]]; }
  const { Hc, Cc, Yc, Vc, Vh, Vt, hbar, T, row } = S;
  Hc.fill(0); Cc.fill(0); Yc.fill(0); Vc.fill(0); Vh.fill(0); Vt.fill(0);
  const wS = S.wS, tmp = S.tmp;     // solid length in each column
  for (let i = 0; i < NL; i++) {
    const Ly = S.L[i], { X, A, C: Cl, Y } = Ly, n = Ly.n, o = i * W;
    wS.fill(0);
    let e = 0;
    // pass 1: thickness, tone and wobble of solid beds, box-filtered one LED wide
    for (e = 0; e < n - 1; e++) {
      const xl = X[e], xr = X[e + 1];
      if (xr < -0.5 || xl > W - 0.5) continue;
      const solid = A[e] > 0, d = xr - xl;
      const h = solid ? A[e] / d : 0;
      let c0 = floor(xl + 0.5); if (c0 < 0) c0 = 0;
      let c1 = floor(xr + 0.5); if (c1 > W - 1) c1 = W - 1;
      for (let c = c0; c <= c1; c++) {
        const ov = min(xr, c + 0.5) - max(xl, c - 0.5);
        if (ov <= 0) continue;
        Hc[o + c] += h * ov;
        if (solid) { Cc[o + c] += Cl[e] * ov; Yc[o + c] += Y[e] * ov; wS[c] += ov; }
      }
    }
    for (let c = 0; c < W; c++) if (wS[c] > 1e-4) { Cc[o + c] /= wS[c]; Yc[o + c] /= wS[c]; }
    for (let c = 0; c < W; c++) tmp[c] = (Hc[o + max(0, c - 1)] + 2 * Hc[o + c] + Hc[o + min(W - 1, c + 1)]) * 0.25;
    for (let c = 0; c < W; c++) Hc[o + c] = tmp[c];
    // pass 2: the gaps. A run of broken elements is one gap; quartz grows in from both walls
    e = 0;
    while (e < n - 1) {
      if (A[e] > 0) { e++; continue; }
      let e1 = e;
      while (e1 + 1 < n - 1 && A[e1 + 1] <= 0) e1++;
      const xl = X[e], xr = X[e1 + 1];
      if (xr >= -0.5 && xl <= W - 0.5 && e > 0 && e1 < n - 2) {
        // the walls: the thickest bed within two LED of each side
        let hl = 0, hr = 0;
        for (let q = e - 1; q >= 0 && X[e] - X[q] < 2.2; q--) { const h = A[q] > 0 ? A[q] / (X[q + 1] - X[q]) : 0; if (h > hl) hl = h; }
        for (let q = e1 + 1; q < n - 1 && X[q + 1] - X[e1 + 1] < 2.2; q++) { const h = A[q] > 0 ? A[q] / (X[q + 1] - X[q]) : 0; if (h > hr) hr = h; }
        const hv = 0.92 * min(hl, hr);
        const wd = xr - xl, qw = vq * wd * 0.5;
        const tw = sm(0.5, 9, wd);
        let c0 = floor(xl + 0.5); if (c0 < 0) c0 = 0;
        let c1 = floor(xr + 0.5); if (c1 > W - 1) c1 = W - 1;
        for (let c = c0; c <= c1; c++) {
          const a0 = c - 0.5, a1 = c + 0.5;
          const ov = max(0, min(xl + qw, a1) - max(xl, a0)) + max(0, min(xr, a1) - max(xr - qw, a0));
          if (ov > 0) { Vc[o + c] = min(1, Vc[o + c] + ov); if (hv > Vh[o + c]) Vh[o + c] = hv; Vt[o + c] = tw; }
        }
      }
      e = e1 + 1;
    }
    // running mean of the thickness, for the way the flow lines swerve round a swell
    for (let c = 0; c < W; c++) {
      let s = 0, m = 0;
      for (let q = max(0, c - 7); q <= min(W - 1, c + 7); q++) { s += Hc[o + q]; m++; }
      hbar[o + c] = s / m;
    }
  }
  // streak coordinates: the material label of each column
  const ln = S.ln;
  for (let x = 0; x < W; x++) ln[x] = log(max(0.05, (S.xa - (x + 0.5)) / S.le));
  const E = S.E;
  const ph = S.t;
  for (let y = 0; y < H; y++) {
    const ri = row[y];
    const i0 = max(0, ri - 1), i1 = min(NL - 1, ri + 1);
    const yy = y + 0.5;
    for (let x = 0; x < W; x++) {
      // flow lines swerve round swells
      let warp = 0, ao = 0, halo = 0;
      for (let i = i0; i <= i1; i++) {
        const o = i * W + x, Ly = S.L[i];
        const hh = Hc[o];
        const dy = yy - (Ly.yc + Yc[o]);
        const ad = abs(dy);
        const ex = hh * 0.5;
        if (ad < 14) warp += (dy > 0 ? 1 : -1) * 0.5 * (hh - hbar[o]) * exp(-ad / 5);
        if (hh > 0.3) { const dOut = ad - ex; if (dOut > 0) ao += exp(-dOut / 1.7); }
        const vc0 = Vc[o];
        if (vc0 > 0.01) { const dv = ad - Vh[o] * 0.5; halo += vc0 * Vt[o] * (dv > 0 ? exp(-dv / 1.8) : 1); }
      }
      let u = (E - ln[x]) * 14;
      u = u - floor(u / NXC) * NXC;
      let v = yy + warp; v = v < 0 ? 0 : v > NYC - 1.001 ? NYC - 1.001 : v;
      const iu = floor(u), fu = u - iu, jv = floor(v), fv = v - jv;
      const iu1 = (iu + 1) % NXC;
      const t00 = T[jv * NXC + iu], t10 = T[jv * NXC + iu1], t01 = T[(jv + 1) * NXC + iu], t11 = T[(jv + 1) * NXC + iu1];
      const st = (t00 * (1 - fu) + t10 * fu) * (1 - fv) + (t01 * (1 - fu) + t11 * fu) * fv;
      // matrix: deep warm brown-grey with pale streaks
      hsv(0.07 + 0.03 * st + 0.05 * sin(TAU * hue), 0.36 - 0.12 * st, (0.17 + 0.17 * st) * (1 - 0.34 * (ao > 1 ? 1 : ao)), C);
      let r = C[0], g = C[1], b = C[2];
      if (halo > 0.01) { const hq = 0.3 * (halo > 1 ? 1 : halo); r += (0.70 - r) * hq; g += (0.50 - g) * hq; b += (0.26 - b) * hq; }
      for (let i = i0; i <= i1; i++) {
        const o = i * W + x, Ly = S.L[i];
        const hh = Hc[o];
        const dy = yy - (Ly.yc + Yc[o]);
        if (hh > 0.02) {
          const cov = cl(hh * 0.5 - abs(dy) + 0.5, 0, 1);
          if (cov > 0) {
            let cc = Cc[o]; cc = (cc - floor(cc)) * 5;
            const k0 = floor(cc) % 5, k1 = (k0 + 1) % 5, fk = cc - floor(cc);
            const p0 = pal[k0], p1 = pal[k1];
            const tt = hh > 1.2 ? dy / (hh * 0.5) : 0;
            const shade = 0.76 + 0.26 * (1 - tt * tt) + (tt < 0 ? -0.07 * tt : 0) + 0.07 * (st - 0.5);
            const lr = (p0[0] + (p1[0] - p0[0]) * fk) * shade, lg = (p0[1] + (p1[1] - p0[1]) * fk) * shade, lb = (p0[2] + (p1[2] - p0[2]) * fk) * shade;
            r += (lr - r) * cov; g += (lg - g) * cov; b += (lb - b) * cov;
          }
        }
        const vc = Vc[o];
        if (vc > 0.01) {
          const cov = vc * cl(Vh[o] * 0.5 - abs(dy) + 0.5, 0, 1);
          if (cov > 0) {
            const fib = 0.86 + 0.14 * sin(2.1 * yy + 0.9 * i) + 0.1 * (st - 0.5);
            const tw = Vt[o];
            const vr = (0.90 - 0.02 * tw) * fib, vg = (0.70 + 0.10 * tw) * fib, vb = (0.38 + 0.26 * tw) * fib;
            r += (vr - r) * cov; g += (vg - g) * cov; b += (vb - b) * cov;
          }
        }
      }
      display.setPixel(x, y, r > 1 ? 255 : r < 0 ? 0 : (r * 255) | 0, g > 1 ? 255 : g < 0 ? 0 : (g * 255) | 0, b > 1 ? 255 : b < 0 ? 0 : (b * 255) | 0);
    }
  }
}
