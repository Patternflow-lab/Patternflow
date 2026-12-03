// ===== Patternflow pattern =====
// Title:   Interferometer Mesh
// Family:  photonicmesh
// Idea:    Light of one colour enters eight waveguides at the top with drifting strengths and phases, and a brick lattice of 53 interferometers, each steering both of its beams into the output on the side of a target guide, gathers it into one bright guide at the bottom, while every interferometer follows its ideal setting with a lag, so each phase jump and each move of the target spills stray beams that run down the mesh and are cleaned up layer by layer.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the triangular mesh of beam splitters and phase shifters that builds any unitary (M. Reck, A. Zeilinger and others, 1994, from memory), the self-configuring mesh that gathers an unknown input into one output by nulling one detector at a time (D. A. B. Miller, 2013, from memory), the rectangular layout (W. R. Clements and others, 2016, from memory); simplified: ideal lossless 2x2 blocks with a phase shifter on each input and one mixing angle, a loop that knows both input amplitudes exactly and relaxes toward the closed-form setting, no detectors, no dither, no wavelength, and a colour that is the phase and not the wavelength of the light
// Round:   329
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Drift=0.2..3, Lag=0..1, Target=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns every colour round the wheel together. At 0 the gathered beam is cyan to blue, a beam a quarter turn ahead of it in phase is a quarter of the wheel further on, the substrate glows teal to violet and the heater bars are amber.
// Knob 2: Drift. 0.2 to 3, opening at 2. How fast the eight inputs change: their strengths and phases run on clocks of 11 to 70 s divided by the knob, one input's phase jumps every 2.3 s on average at 2 (every 14 s at 0.2, every 1.7 s at 3), and the target leaves its guide about every 19 s at 2.
// Knob 3: Lag. 0 to 1, opening at 0. The time constant of the control loop, 0.4 s at 0, 1.5 s at 0.5 and 6 s at 1. At 0 the funnel is clean and frays for a second or two after each jump; at 1 no interferometer keeps up and stray light fills the lattice.
// Knob 4: Target. -1 to 1, opening at 0.06. The home of the output guide, round(3.5 + 3.5 K4): guide 0 at the left edge at -1, guide 7 at the right edge at 1, guide 4 at the opening. Now and then the target steps one or two guides aside for 3.6 s on average and comes home.
//
// The picture. Eight guides run down the panel 8 LED apart, each drawn 2 LED wide. The lattice
// starts on row 2 and has 15 layers of 8 rows: in a layer each guide runs straight for a row, leans
// 2 LED toward its partner over 2.5 rows, stays 2 LED from it for the 2 rows of the coupler and leans
// back. Even layers pair guides (0,1)(2,3)(4,5)(6,7), odd layers (1,2)(3,4)(5,6), 53 interferometers.
// Rows 122 to 127 hold eight output pads, lit by what leaves each guide.
// The model. Each guide carries a complex amplitude, 16 values down the panel, worked out exactly on
// every frame. An interferometer with inputs (a, b) turns them by its two phase shifters to
// a' = e^{i fa} a and b' = e^{i fb} b and mixes them by an angle q:
//   left = cos q a' + sin q b',   right = -sin q a' + cos q b'.
// With d = arg b - arg a and P = |a|^2 + |b|^2, all of P leaves on the left when fa = d |b|^2 / P,
// fb = -d |a|^2 / P and q = atan2(|b|, |a|), and on the right when fa has pi more and
// q = atan2(|a|, |b|); the side is the one the target is on. Sharing d out this way turns the
// stronger beam least, so the gathered beam keeps its phase when a faint one joins it. The stored
// (fa, fb, q) relax toward that with the Lag time constant, phases the short way round; where one
// beam is under 0.17 % of the other in power the shifters fall back to rest instead. A layer sees
// the errors of the layers above, so a disturbance at the top is a puff of stray light that moves
// down about one layer per time constant. Each arm also has a thermal phase of its own,
// 0.45 sin + 0.28 sin rad on clocks of 17 to 61 s, which the loop has to follow and which shades
// the gathered beam from layer to layer.
// The input. Amplitude 0.62 + 0.22 sin + 0.15 sin (never below 0.25) and phase 1.4 sin + 0.9 sin on
// four clocks per guide, periods drawn between 11 and 70 s at Drift 1, plus steps of 0.7 to 2.7 rad
// at random moments that add up over the run. The target stays home for 9 s plus an exponential
// wait of mean 10 s, then steps aside by 1 guide (6 times in 10) or 2 for 1.6 s plus a wait of
// mean 2 s, folded back at the panel edge; these waits and the jumps scale with (Drift / 2)^0.8.
// The first update locks every interferometer, runs 6 s at the knob settings with the target at
// home, and schedules a phase jump 0.35 s and the first step aside 1.5 s into the run.
// Drawing. Level is (power / 1.9)^0.45, 1.9 being 0.55 of the mean total, so 1 % of the light is
// still a visible beam. Hue is the phase measured against the brightest guide of segments 5 to 15,
// summed as phasors and followed over 0.5 s, plus a carrier that wanders 0.09 of the wheel on
// clocks of 61.3, 37.1 and 23.3 s. A bright guide grows a halo of sigma 1.45 LED and pales toward
// white. Three ripples run down every guide: 20 % at 29 rows long and 31 rows a second, 12 % at
// 13.7 rows and 23, 8 % at 5.3 rows and 14. Each coupler has a glow 2 LED across: sin 2q times the
// level passing, bright where two beams are being mixed and dark where one passes. Each
// interferometer has an amber bar 2 by 3 LED left of its left guide whose level follows
// |dfa/dt| + |dfb/dt| + 2 |dq/dt| over 0.12 s, dimmed where little light passes. Unlit guides are
// a line at level 41, and 20 lobes of substrate glow, sigma 11 to 22 LED, move and swell on clocks
// of their own under everything.

const W = 64, H = 128, N = W * H;
const { floor, ceil, abs, exp, sqrt, sin, cos, min, max, PI, log, atan2, pow, random } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap = (a) => a - TAU * floor((a + PI) / TAU);
const sstep = (u) => { u = cl(u, 0, 1); return u * u * (3 - 2 * u); };

const OPEN = [0, 2, 0, 0.06];
const NG = 8, NL = 15, LP = 8, Y0 = 2, OFF = 2, YE = Y0 + NL * LP;
const PRERUN = 6;
const PREF = 1.9; // the power drawn at level 1: 0.55 of the mean total, 8 (0.62^2 + 0.22^2 / 2 + 0.15^2 / 2)

// ---- the lattice --------------------------------------------------------------------------------
// which way guide g leans in layer L: 1 right, -1 left, 0 straight
const dirOf = (g, L) => {
  if (L < 0 || L >= NL) return 0;
  if (!(L & 1)) return g & 1 ? -1 : 1;
  return g === 0 || g === NG - 1 ? 0 : g & 1 ? 1 : -1;
};
const bump = (v) => (v < 4 ? sstep((v - 1) / 2.5) : sstep((7 - v) / 2.5));
const lineX = (g, yc) => {
  const q = (yc - Y0) / LP, L = floor(q);
  return 8 * g + 4 + dirOf(g, L) * OFF * bump((q - L) * LP);
};
const MG = [], ML = [], MOFF = [0];
for (let L = 0; L < NL; L++) {
  for (let g = L & 1; g < NG - 1; g += 2) { MG.push(g); ML.push(L); }
  MOFF.push(MG.length);
}
const NM = MG.length; // 53

// ---- per-LED tables -----------------------------------------------------------------------------
const PG0 = new Int8Array(N).fill(-1), PG1 = new Int8Array(N).fill(-1);
const PC0 = new Float32Array(N), PC1 = new Float32Array(N), PW0 = new Float32Array(N), PW1 = new Float32Array(N);
const SIL = new Float32Array(N);
const MI = new Int8Array(N).fill(-1), MW = new Float32Array(N);
const HI = new Int8Array(N).fill(-1), HW = new Float32Array(N);
const PADG = new Int8Array(N).fill(-1), PADW = new Float32Array(N);
const SEGROW = new Uint8Array(H), FROW = new Float32Array(H);
const GLOW_S = 1.45;
(function build() {
  for (let y = 0; y < H; y++) {
    const q = (y + 0.5 - Y0) / LP, L = floor(q);
    if (L < 0) SEGROW[y] = 0;
    else if (L >= NL) SEGROW[y] = NL;
    else { SEGROW[y] = L; FROW[y] = sstep(((q - L) * LP - 3) / 2); }
    for (let x = 0; x < W; x++) {
      const p = y * W + x, px = x + 0.5, py = y + 0.5;
      let g0 = -1, d0 = 99, g1 = -1, d1 = 99;
      for (let g = 0; g < NG; g++) {
        if (abs(px - (8 * g + 4)) > 7.5) continue;
        let d2 = 1e9;
        for (let k = -28; k <= 28; k++) {
          const dx = px - lineX(g, py + k / 8), dy = k / 8;
          d2 = min(d2, dx * dx + dy * dy);
        }
        const d = sqrt(d2);
        if (d < d0) { g1 = g0; d1 = d0; g0 = g; d0 = d; }
        else if (d < d1) { g1 = g; d1 = d; }
      }
      const core = (d) => cl(1.55 - d, 0, 1);
      const glow = (d) => (d < 4.2 ? exp(-(d * d) / (2 * GLOW_S * GLOW_S)) : 0);
      if (g0 >= 0 && d0 < 4.2) { PG0[p] = g0; PC0[p] = core(d0); PW0[p] = glow(d0); }
      if (g1 >= 0 && d1 < 4.2) { PG1[p] = g1; PC1[p] = core(d1); PW1[p] = glow(d1); }
      SIL[p] = max(PC0[p], PC1[p]);
      // output pads
      if (y >= YE) {
        const g = cl(floor(x / 8), 0, NG - 1), dx = px - (8 * g + 4), dy = py - (YE + 3.2);
        const w = min(1, 1.7 * exp(-(dx * dx) / 6.5 - (dy * dy) / 5.5));
        if (w > 0.04) { PADG[p] = g; PADW[p] = w; }
      }
    }
  }
  for (let m = 0; m < NM; m++) {
    const cx = 8 * MG[m] + 8, cy = Y0 + LP * ML[m] + 4;
    for (let y = cy - 2; y < cy + 2; y++)
      for (let x = cx - 2; x < cx + 2; x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
        const w = exp(-(dx * dx + dy * dy) / 2.4);
        if (w > 0.3) { MI[y * W + x] = m; MW[y * W + x] = w; }
      }
    // the heater bar: 2 LED wide, left of the left guide, on the straight run above the bend
    const hy = Y0 + LP * ML[m];
    for (let k = -1; k <= 1; k++)
      for (let x = 8 * MG[m]; x < 8 * MG[m] + 2; x++) {
        const y = hy + k;
        if (y < 0) continue;
        HI[y * W + x] = m; HW[y * W + x] = k === 0 ? 1 : 0.75;
      }
  }
})();

// ---- colour -------------------------------------------------------------------------------------
function hsv(h, s, v, o, k) {
  h = (h - floor(h)) * 6;
  const i = floor(h), f = h - i, p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  let r, g, b;
  if (i === 0) { r = v; g = t; b = p; }
  else if (i === 1) { r = q; g = v; b = p; }
  else if (i === 2) { r = p; g = v; b = t; }
  else if (i === 3) { r = p; g = q; b = v; }
  else if (i === 4) { r = t; g = p; b = v; }
  else { r = v; g = p; b = q; }
  o[k] = r; o[k + 1] = g; o[k + 2] = b;
}

function knobs(kv) {
  const hue = (((+kv[0] || 0) % 1) + 1) % 1;
  const drift = cl(kv[1] === undefined ? 2 : +kv[1], 0.2, 3);
  const lag = cl(+kv[2] || 0, 0, 1);
  const tg = cl(kv[3] === undefined ? 0.06 : +kv[3], -1, 1);
  return { hue, drift, tau: 0.4 * pow(15, lag), tg };
}

// ---- state --------------------------------------------------------------------------------------
const NS = NL + 1;
const AR = new Float64Array(NS * NG), AI = new Float64Array(NS * NG);
const TH = new Float64Array(NM), PA = new Float64Array(NM), PB = new Float64Array(NM), HEAT = new Float64Array(NM), MIX = new Float64Array(NM), MP = new Float64Array(NM);

function newState(kn) {
  const st = { t: 0, td: 23 * kn.drift, T: 4, hop: 0, nj: 1, nh: 1e9, ref: 0, ptot: 1, kn, inp: [], lobes: [], flow: [] };
  const per = () => TAU / (11 + 59 * random());
  for (let g = 0; g < NG; g++) {
    st.inp.push({ w1: per(), w2: per(), w3: per(), w4: per(), p1: TAU * random(), p2: TAU * random(), p3: TAU * random(), p4: TAU * random(), j: TAU * random() });
    st.flow.push(TAU * random(), TAU * random());
  }
  st.dw = new Float64Array(NM * 4); st.dp = new Float64Array(NM * 4);
  for (let i = 0; i < NM * 4; i++) { st.dw[i] = TAU / (17 + 44 * random()); st.dp[i] = TAU * random(); }
  for (let k = 0; k < 20; k++) {
    st.lobes.push({
      sig: 11 + 11 * random(),
      wx: TAU / (29 + 42 * random()), wy: TAU / (31 + 47 * random()), wl: TAU / (17 + 36 * random()), wh: TAU / (41 + 53 * random()),
      px: TAU * random(), py: TAU * random(), pl: TAU * random(), ph: TAU * random(),
      ax: 28 + 22 * random(), ay: 60 + 30 * random(), lv: 0.6 + 0.4 * random(), hf: 0.36 * random(), hd: 0.08 * (random() - 0.5) * 2,
    });
  }
  return st;
}

function targetOf(st, kn, snap) {
  let u = 3.5 + 3.5 * kn.tg + st.hop;
  // folded back at the edges
  if (u < -0.45) u = -0.9 - u;
  if (u > 7.45) u = 14.9 - u;
  u = cl(u, -0.45, 7.45);
  if (snap || abs(u - st.T) > 0.62) st.T = cl(Math.round(u), 0, NG - 1);
}

function inputs(st) {
  const t = st.td;
  let P = 0;
  for (let g = 0; g < NG; g++) {
    const I = st.inp[g];
    const A = 0.62 + 0.22 * sin(I.w1 * t + I.p1) + 0.15 * sin(I.w2 * t + I.p2);
    const ph = 1.4 * sin(I.w3 * t + I.p3) + 0.9 * sin(I.w4 * t + I.p4) + I.j;
    AR[g] = A * cos(ph); AI[g] = A * sin(ph);
    P += A * A;
  }
  st.ptot = P;
}

function mesh(st, dt, lock) {
  const k = lock ? 1 : 1 - exp(-dt / st.kn.tau);
  const ki = lock ? 1 : 1 - exp(-dt / (0.3 + st.kn.tau));
  const kh = lock ? 0 : 1 - exp(-dt / 0.12);
  const T = st.T, pref = PREF, pfloor = 2e-4 * st.ptot, t = st.t, dw = st.dw, dp = st.dp;
  for (let L = 0; L < NL; L++) {
    const o = L * NG, n = o + NG;
    for (let g = 0; g < NG; g++) { AR[n + g] = AR[o + g]; AI[n + g] = AI[o + g]; }
    for (let m = MOFF[L]; m < MOFF[L + 1]; m++) {
      const g = MG[m];
      // each arm's own slow thermal phase, on two clocks
      const q = m * 4;
      const ua = 0.45 * sin(dw[q] * t + dp[q]) + 0.28 * sin(dw[q + 1] * t + dp[q + 1]);
      const ub = 0.45 * sin(dw[q + 2] * t + dp[q + 2]) + 0.28 * sin(dw[q + 3] * t + dp[q + 3]);
      const cua = cos(ua), sua = sin(ua), cub = cos(ub), sub = sin(ub);
      const ar = cua * AR[o + g] - sua * AI[o + g], ai = cua * AI[o + g] + sua * AR[o + g];
      const br = cub * AR[o + g + 1] - sub * AI[o + g + 1], bi = cub * AI[o + g + 1] + sub * AR[o + g + 1];
      const ma = sqrt(ar * ar + ai * ai), mb = sqrt(br * br + bi * bi), P = ma * ma + mb * mb;
      const right = T > g;
      const thI = right ? atan2(ma, mb) : atan2(mb, ma);
      const rest = right ? PI : 0;
      const gp = P / (P + pfloor);
      const gf = min(1, (24 * ma * mb) / (P + 1e-12)) * gp;
      // the phase b leads a by, shared out so the stronger beam is turned least
      const dl = gf > 0 ? wrap(atan2(bi, br) - atan2(ai, ar)) : 0, wa = (mb * mb) / (P + 1e-30);
      const paI = rest + dl * wa, pbI = -dl * (1 - wa);
      let th = TH[m], pa = PA[m], pb = PB[m];
      if (lock) { th = thI; pa = wrap(gf > 0.5 ? paI : rest); pb = gf > 0.5 ? pbI : 0; }
      else {
        const dth = (thI - th) * k * gp;
        const da = wrap(paI - pa) * k * gf + wrap(rest - pa) * ki * (1 - gf);
        const db = wrap(pbI - pb) * k * gf + wrap(-pb) * ki * (1 - gf);
        th += dth; pa = wrap(pa + da); pb = wrap(pb + db);
        HEAT[m] += (((abs(da) + abs(db) + 2 * abs(dth)) * sqrt(gp)) / dt - HEAT[m]) * kh;
      }
      TH[m] = th; PA[m] = pa; PB[m] = pb;
      const c = cos(th), s = sin(th), ca = cos(pa), sa = sin(pa), cb = cos(pb), sb = sin(pb);
      const er = ca * ar - sa * ai, ei = ca * ai + sa * ar, fr = cb * br - sb * bi, fi = cb * bi + sb * br;
      AR[n + g] = c * er + s * fr; AI[n + g] = c * ei + s * fi;
      AR[n + g + 1] = -s * er + c * fr; AI[n + g + 1] = -s * ei + c * fi;
      MP[m] = min(1, pow(P / pref, 0.45));
      MIX[m] = 2 * s * c * MP[m];
    }
  }
  // the phase all hues are measured against: the brightest guide of each segment from the fifth
  // down, summed as phasors, followed over 0.5 s
  let sr = 0, si = 0;
  for (let q = 5; q < NS; q++) {
    let best = 0, bp = -1;
    for (let g = 0; g < NG; g++) {
      const i = q * NG + g, p = AR[i] * AR[i] + AI[i] * AI[i];
      if (p > bp) { bp = p; best = i; }
    }
    sr += AR[best]; si += AI[best];
  }
  const ang = atan2(si, sr);
  st.ref = lock ? ang : wrap(st.ref + wrap(ang - st.ref) * (1 - exp(-dt / 0.5)));
}

const expo = () => -log(1 - 0.999999 * random());

function advance(st, kn, dt) {
  st.kn = kn;
  st.t += dt;
  st.td += kn.drift * dt;
  const ev = pow(kn.drift / 2, 0.8) * dt;
  st.nj -= ev;
  if (st.nj <= 0) {
    st.inp[floor(random() * NG) % NG].j += (random() < 0.5 ? -1 : 1) * (0.7 + 2 * random());
    st.nj = 0.5 + 1.8 * expo();
  }
  st.nh -= ev;
  if (st.nh <= 0) {
    // an excursion of one or two guides, then home again
    if (st.hop) { st.hop = 0; st.nh = 9 + 10 * expo(); }
    else {
      st.hop = st.first ? st.first : (random() < 0.5 ? -1 : 1) * (random() < 0.6 ? 1 : 2);
      st.first = 0;
      st.nh = 1.6 + 2 * expo();
    }
  }
  targetOf(st, kn, false);
  inputs(st);
  mesh(st, dt, false);
}

function initState(kn) {
  const st = newState(kn);
  targetOf(st, kn, true);
  inputs(st);
  mesh(st, 0, true);
  for (let i = 0; i < PRERUN * 30; i++) advance(st, kn, 1 / 30);
  // the opening: a phase jump at once and the target stepping one guide toward the middle soon after
  st.nj = 0.35 * pow(kn.drift / 2, 0.8);
  st.nh = 1.5 * pow(kn.drift / 2, 0.8);
  st.hop = 0;
  st.first = st.T >= 4 ? -1 : 1;
  return st;
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || OPEN;
  const kn = knobs(kv);
  if (!params.st) params.st = initState(kn);
  const st = params.st;
  st.kn = kn;
  let left = cl(dt || 0, 0, 0.1);
  while (left > 1e-6) {
    const d = min(left, 0.04);
    advance(st, kn, d);
    left -= d;
  }
}

// ---- drawing ------------------------------------------------------------------------------------
const R8 = new Float32Array(N), G8 = new Float32Array(N), B8 = new Float32Array(N);
const FX = 17, FY = 33;
const FR = new Float32Array(FX * FY), FG = new Float32Array(FX * FY), FB = new Float32Array(FX * FY);
const fcol = [0, 0, 0];
const SC = new Float32Array(NS * NG * 6); // per segment and guide: core rgb, halo rgb
const RC = new Float32Array(H * NG * 6); // the same per row, with the ripple on it
const MC = new Float32Array(NM * 3), HC = new Float32Array(NM);
const K0 = TAU / 29, K1 = TAU / 13.7, K2 = TAU / 5.3, W0 = K0 * 31, W1 = K1 * 23, W2 = K2 * 14;

function drawWash(st, hue) {
  FR.fill(0); FG.fill(0); FB.fill(0);
  const t = st.t;
  for (const L of st.lobes) {
    const cx = 32 + L.ax * sin(L.wx * t + L.px), cy = 64 + L.ay * sin(L.wy * t + L.py);
    const lv = L.lv * (0.5 + 0.5 * sin(L.wl * t + L.pl));
    hsv(hue + 0.52 + L.hf + L.hd * sin(L.wh * t + L.ph), 0.78, 1, fcol, 0);
    const k = 1 / (2 * L.sig * L.sig), amp = 72 * lv;
    const x0 = max(0, floor((cx - 3 * L.sig) / 4)), x1 = min(FX - 1, ceil((cx + 3 * L.sig) / 4));
    const y0 = max(0, floor((cy - 3 * L.sig) / 4)), y1 = min(FY - 1, ceil((cy + 3 * L.sig) / 4));
    for (let y = y0; y <= y1; y++) {
      const dy = y * 4 - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x * 4 - cx, w = amp * exp(-(dx * dx + dy * dy) * k), i = y * FX + x;
        FR[i] += fcol[0] * w; FG[i] += fcol[1] * w; FB[i] += fcol[2] * w;
      }
    }
  }
  // where lobes pile up the glow is bent over toward 70 and it never falls under 14
  for (let i = 0; i < FX * FY; i++) {
    FR[i] = 96 * (1 - exp(-(FR[i] + 7) / 96));
    FG[i] = 96 * (1 - exp(-(FG[i] + 5) / 96));
    FB[i] = 96 * (1 - exp(-(FB[i] + 14) / 96));
  }
  for (let y = 0; y < H; y++) {
    const u = (y + 0.5) / 4 - 0.5, iy = cl(floor(u), 0, FY - 2), fy = cl(u - iy, 0, 1);
    for (let x = 0; x < W; x++) {
      const v = (x + 0.5) / 4 - 0.5, ix = cl(floor(v), 0, FX - 2), fx = cl(v - ix, 0, 1);
      const a = iy * FX + ix, b = a + 1, c = a + FX, d = c + 1;
      const w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy), w2 = (1 - fx) * fy, w3 = fx * fy;
      const p = y * W + x;
      R8[p] = FR[a] * w0 + FR[b] * w1 + FR[c] * w2 + FR[d] * w3;
      G8[p] = FG[a] * w0 + FG[b] * w1 + FG[c] * w2 + FG[d] * w3;
      B8[p] = FB[a] * w0 + FB[b] * w1 + FB[c] * w2 + FB[d] * w3;
    }
  }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: OPEN }, params);
  const st = params.st, kn = st.kn, t = st.t;
  drawWash(st, kn.hue);
  const carrier = kn.hue + 0.5 + 0.04 * sin((TAU * t) / 61.3 + 0.7) + 0.03 * sin((TAU * t) / 37.1 + 2.1) + 0.02 * sin((TAU * t) / 23.3);
  const pref = PREF;
  // colours per segment and guide: the core, paler as it brightens, and the halo
  for (let s = 0; s < NS; s++)
    for (let g = 0; g < NG; g++) {
      const i = s * NG + g, re = AR[i], im = AI[i], P = re * re + im * im, k = i * 6;
      const L = pow(P / pref, 0.45), v = min(1, L);
      const h = carrier + (P > 1e-12 ? wrap(atan2(im, re) - st.ref) / TAU : 0);
      hsv(h, 0.84 - 0.44 * v * v, 215 * v, SC, k);
      hsv(h, 0.86, 215 * (0.1 * L + 0.52 * min(L, 1.4) * min(L, 1.4)), SC, k + 3);
    }
  // per row: three ripples on the level
  for (let y = 0; y < H; y++) {
    const s = SEGROW[y], f = FROW[y];
    for (let g = 0; g < NG; g++) {
      const a = (s * NG + g) * 6, b = a + NG * 6, k = (y * NG + g) * 6, f0 = st.flow[2 * g], f1 = st.flow[2 * g + 1];
      const fl = 1 + 0.2 * sin(K0 * y - W0 * t + f0 + f1) + 0.12 * sin(K1 * y - W1 * t + f0) + 0.08 * sin(K2 * y - W2 * t + f1);
      if (f > 0) for (let c = 0; c < 6; c++) RC[k + c] = (SC[a + c] + (SC[b + c] - SC[a + c]) * f) * fl;
      else for (let c = 0; c < 6; c++) RC[k + c] = SC[a + c] * fl;
    }
  }
  // coupler glows and heater bars
  for (let m = 0; m < NM; m++) {
    const o = ((ML[m] + 1) * NG + MG[m]) * 6;
    const a = SC[o] + SC[o + 6], b = SC[o + 1] + SC[o + 7], c = SC[o + 2] + SC[o + 8], mx = max(a, b, c, 1);
    const lv = 215 * MIX[m] / mx;
    MC[m * 3] = (0.55 * a + 0.45 * mx) * lv; MC[m * 3 + 1] = (0.55 * b + 0.45 * mx) * lv; MC[m * 3 + 2] = (0.55 * c + 0.45 * mx) * lv;
    HC[m] = pow(1 - exp(-HEAT[m] / 2.2), 1.5) * min(1, 1.6 * MP[m]);
  }
  hsv(kn.hue + 0.6, 0.3, 41, fcol, 0);
  const dr = fcol[0], dg = fcol[1], db = fcol[2];
  const amb = [0, 0, 0];
  hsv(kn.hue + 0.085, 0.82, 225, amb, 0);
  const e = NL * NG * 6;
  for (let y = 0, p = 0; y < H; y++) {
    const ro = y * NG * 6;
    for (let x = 0; x < W; x++, p++) {
      const sl = SIL[p];
      let r = R8[p] + sl * dr, g = G8[p] + sl * dg, b = B8[p] + sl * db;
      let gi = PG0[p];
      if (gi >= 0) {
        const k = ro + gi * 6, wc = PC0[p], wg = PW0[p];
        r += wc * RC[k] + wg * RC[k + 3]; g += wc * RC[k + 1] + wg * RC[k + 4]; b += wc * RC[k + 2] + wg * RC[k + 5];
        gi = PG1[p];
        if (gi >= 0) {
          const k2 = ro + gi * 6, wc2 = PC1[p], wg2 = PW1[p];
          r += wc2 * RC[k2] + wg2 * RC[k2 + 3]; g += wc2 * RC[k2 + 1] + wg2 * RC[k2 + 4]; b += wc2 * RC[k2 + 2] + wg2 * RC[k2 + 5];
        }
      }
      const mi = MI[p];
      if (mi >= 0) { const w = MW[p]; r += w * MC[mi * 3]; g += w * MC[mi * 3 + 1]; b += w * MC[mi * 3 + 2]; }
      const hi = HI[p];
      if (hi >= 0) { const w = HW[p] * HC[hi]; r += w * amb[0]; g += w * amb[1]; b += w * amb[2]; }
      const pg = PADG[p];
      if (pg >= 0) {
        const w = PADW[p], k = e + pg * 6;
        r += w * (dr + 0.8 * SC[k] + 0.5 * SC[k + 3]); g += w * (dg + 0.8 * SC[k + 1] + 0.5 * SC[k + 4]); b += w * (db + 0.8 * SC[k + 2] + 0.5 * SC[k + 5]);
      }
      const mx = max(r, g, b);
      if (mx > 215) {
        const kk = (215 + 40 * (1 - exp(-(mx - 215) / 40))) / mx;
        r *= kk; g *= kk; b *= kk;
      }
      display.setPixel(x, y, r | 0, g | 0, b | 0);
    }
  }
}
