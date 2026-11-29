// ===== Patternflow pattern =====
// Title:   Leavitt Law
// Family:  cepheid
// Idea:    Fifty-six pulsating stars hang along one diagonal band of the period-luminosity diagram, each breathing between hot blue-white and cool amber at its own period, and neighbouring periods beat against each other and send brightness waves drifting up the band.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the period-luminosity relation of Cepheid variables, longer period and brighter star (Henrietta Swan Leavitt, 1908 and 1912, from memory), roughly M = -2.4 log10(P / 10 d) - 4 (from memory), the saw-tooth light curve, the radius that swings against the light and the temperature that peaks near maximum light (from memory), original drawing, pattern round 284
// Round:   286
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Slope=0.5..2.5, Scatter=-1..1, Tempo=-1..1
//
// Knob 1: Hue. Turns every colour once round the wheel about the grey axis (the sum of the channels stays put). At 0 a star at maximum light is blue-white, at minimum light amber, and the wash behind them blue-violet.
// Knob 2: Slope. 0.5 to 2.5, opening at 2. The line the stars lie along reaches 9 x Slope LED to either side of the panel's middle at its two ends: 4.5 LED at 0.5 (the band stands almost upright), 18 at the opening, 22.5 at 2.5 (nearly corner to corner). Period still climbs up the panel. The stars glide to the new line with a time constant of 0.45 s.
// Knob 3: Scatter. -1 to 1, opening at 0. How far the stars lie off the line, 0.1 to 1.0 of the band width, 0.1 + 0.9 (K3 + 1) / 2. One standard deviation of the scatter is 13 LED x that: 1.3 LED at -1 (a string of beads), 7.2 at the opening, 13 at 1 (a cloud that fills the width). The haze behind widens with it, 9 + 10 x scatter LED of standard deviation.
// Knob 4: Tempo. -1 to 1, opening at 0.06. How fast every star pulses, as a factor on its rate: 0.5 at -1, 1 at 0.06, 2.5 at 1, each side of 0.06 stepping on a log scale. At 1 the periods run from 1.2 s at the bottom to 20 s at the top, so at 2.5 the bottom star pulses twice a second.
//
// The model. 56 stars sit at log-period positions u from 0 (period 1.2 s, bottom of the panel) to 1 (20 s, top), one in each slot of a jittered stratified draw. A star's period is P = 1.2 (20 / 1.2)^u, wandered by up to 3 percent by two slow sines of its own, and a phase advances at 2 pi / P. The phases start as a spread of waves along the band plus noise.
// The mean light of a star comes from the Leavitt relation itself. Flux goes as 10^(-0.4 M) with M = -2.4 log10(P / 10 d) - 4, which is about P, and the LED brightness takes that flux to the power 0.3: 0.44 for the 1.2 s star and 1 for the 20 s star. The glow follows it fully, the disc keeps 0.66 of full light and takes the other 0.34 from it. The disc is 3.4 LED across at the bottom and 5 at the top before it breathes.
// The light curve is three Fourier harmonics, cos(phi) + 0.5 cos(2 phi + pi/6) + 0.2 cos(3 phi + pi/4), put through a table with the maximum at phase 0. It rises over about 27 percent of the period and falls over the rest, and the maximum is about four times as sharp as the minimum. How deep it goes grows with the period, as the amplitude of a Cepheid does: the disc swings 20 to 42 percent of its light, the glow 50 to 80 percent.
// The radius is the light curve cut to its two lowest harmonics, turned upside down and a quarter of a cycle late, and it moves the disc by 20 percent either way. The temperature is the curve a little early (0.3 rad), so a star is blue-white at maximum light and amber at minimum, and long-period stars are on the whole a little cooler than short-period ones.
// Not physics: stars do not talk to each other. Each phase is pulled by its two neighbours along the band, d phi_i / dt = omega_i (1 + g [sin(phi_i-1 - phi_i) + sin(phi_i+1 - phi_i)]) with g = 0.09 at the bottom easing to 0.036 at the top, a Kuramoto chain. Without the pull, neighbouring phases drift apart faster and faster and the waves shrink to noise. With it, runs of a few stars lock and pulse together, the runs slip past each other, and a front of brightness climbs the band toward the slow stars.
// Every 30 to 60 s one star switches mode (the first one comes 14 to 26 s after the opening). Its period is multiplied by 3/2, 2, 4/3, 2/3, 1/2 or 3/4, gliding over about 4 s, its light by 1.3 if the period grew and 0.7 if it shrank, and it flares while a soft ring, 4 LED wide, leaves it for 3 s. A star that has switched goes back at a later event. At most five are away from their mode at once.
// Drawn for the eye and not physics: the wash, which is blue-violet and a little brighter toward the corners; the haze along the line, brightened by two slow waves of its own that run along the band at speeds unrelated to any star; the glow and the wide halo round each star; the ring; the speed-up of the periods (a real 1.2 d Cepheid is not 1.2 s); the colour ramp; the sideways drift of 1.4 LED over some minutes; and the soft wall that keeps a star inside the panel.
// A star's place is its spot on the line plus its own standard normal scatter, which drifts by a quarter of itself, and the discs stand in front of the haze and of the stars drawn before them. The slow end of the band lies on the top rows, so the biggest and brightest stars breathe slowest.

const W = 64, H = 128;
const { floor, exp, log, sin, cos, sqrt, min, max, pow, abs, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const mx = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + (b - a) * Math.random();

const N = 56;                 // stars
const DT = 1 / 30;            // model step
const P_LO = 1.2, P_HI = 20;  // periods in seconds at Tempo 1
const LPR = log(P_HI / P_LO);
const Y_TOP = 6, Y_BOT = 122; // rows of the 20 s and the 1.2 s star
const SPAN = 9;            // half-span of the line in LED per unit of Slope
const SIGX = 13;              // LED of standard deviation at Scatter 1
const G = 0.09;               // phase pull from each neighbour, as a share of the star's own rate
const MODES = [3 / 2, 2, 4 / 3, 2 / 3, 1 / 2, 3 / 4];

// ---- the light curve, a table of 512 phases with the maximum at 0
const LCN = 512;
const LC = new Float32Array(LCN + 1), TT = new Float32Array(LCN + 1), RR = new Float32Array(LCN + 1);
(function build() {
  const A = [1, 0.5, 0.2], T = [0, PI / 6, PI / 4];
  const f = (p, w) => { let s = 0; for (let k = 0; k < 3; k++) s += w[k] * A[k] * cos((k + 1) * p + T[k]); return s; };
  const full = [1, 1, 1], low = [1, 0.35, 0];
  let best = -1e9, pm = 0;
  for (let i = 0; i < 4096; i++) { const v = f(TAU * i / 4096, full); if (v > best) { best = v; pm = TAU * i / 4096; } }
  const tab = (w, shift, sign) => {
    const out = new Float32Array(LCN + 1);
    let lo = 1e9, hi = -1e9;
    for (let i = 0; i < LCN; i++) { const v = sign * f(pm + TAU * i / LCN - shift, w); out[i] = v; if (v < lo) lo = v; if (v > hi) hi = v; }
    for (let i = 0; i < LCN; i++) out[i] = (out[i] - lo) / (hi - lo);
    out[LCN] = out[0];
    return out;
  };
  LC.set(tab(full, 0, 1));          // light, 1 at maximum
  TT.set(tab([1, 0.7, 0.25], -0.3, 1)); // temperature, a little before the light
  RR.set(tab(low, PI / 2, -1));     // radius, against the light and a quarter of a cycle late
})();
function lut(tab, ph) {
  let p = ph / TAU; p -= floor(p);
  const q = p * LCN, i = q | 0, fr = q - i;
  return tab[i] + (tab[i + 1] - tab[i]) * fr;
}

// ---- colour of a star by temperature: amber, gold, cream, pale blue, blue-white
const RAMP = [[0, 1.0, 0.68, 0.2], [0.2, 1.0, 0.8, 0.36], [0.42, 1.0, 0.84, 0.74], [0.66, 0.84, 0.86, 1.0], [1, 0.5, 0.68, 1.0]];
const _c = [0, 0, 0];
function ramp(t) {
  t = cl(t, 0, 1);
  let j = 1;
  while (j < RAMP.length - 1 && t > RAMP[j][0]) j++;
  const a = RAMP[j - 1], b = RAMP[j], f = (t - a[0]) / (b[0] - a[0]);
  _c[0] = mx(a[1], b[1], f); _c[1] = mx(a[2], b[2], f); _c[2] = mx(a[3], b[3], f);
}

// the inverse of the normal distribution, for a stratified scatter
function invnorm(p) {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  if (p < 0.02425) { const q = sqrt(-2 * log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (p > 1 - 0.02425) { const q = sqrt(-2 * log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  const q = p - 0.5, r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

export function setup(params) {
  const S = {
    t: 0, acc: 0, first: true, k: null, tempo: 1, slope: 2, scat: 0.55, hue: 0, nextEv: 30,
    u: new Float32Array(N), sc: new Float32Array(N), qa: new Float32Array(N), qb: new Float32Array(N),
    ph: new Float32Array(N), w0: new Float32Array(N), dph: new Float32Array(N),
    wa: new Float32Array(N), wb: new Float32Array(N), wc: new Float32Array(N), wd: new Float32Array(N),
    lr: new Float32Array(N), lrT: new Float32Array(N), lum: new Float32Array(N), lumT: new Float32Array(N),
    fl: new Float32Array(N), ag: new Float32Array(N), lm: new Float32Array(N), rb: new Float32Array(N), am: new Float32Array(N),
    px: new Float32Array(N), py: new Float32Array(N),
    rings: [], buf: new Float32Array(W * H * 3),
    gx1: new Float32Array(W), gy1: new Float32Array(H), gx2: new Float32Array(W), gy2: new Float32Array(H),
  };
  // positions along the band, one in each slot, and a stratified normal scatter shuffled so that
  // neighbours along the band do not sit on top of each other
  const z = [];
  for (let i = 0; i < N; i++) z.push(cl(invnorm((i + 0.5) / N), -2.1, 2.1));
  for (let i = N - 1; i > 0; i--) { const j = floor(Math.random() * (i + 1)); const t = z[i]; z[i] = z[j]; z[j] = t; }
  for (let i = 0; i < N; i++) S.u[i] = cl((i + 0.5 + rnd(-0.3, 0.3)) / N, 0.01, 0.99);
  const cost = () => {
    let c = 0;
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N && j < i + 7; j++) {
      const dy = (S.u[j] - S.u[i]) * 116, dx = (z[j] - z[i]) * 7 + (S.u[j] - S.u[i]) * 44;
      c += exp(-(dx * dx + dy * dy) / 18);
    }
    return c;
  };
  let cur = cost();
  for (let n = 0; n < 1500; n++) {
    const i = floor(Math.random() * N), j = floor(Math.random() * N);
    if (i === j) continue;
    let t = z[i]; z[i] = z[j]; z[j] = t;
    const c = cost();
    if (c < cur) cur = c; else { t = z[i]; z[i] = z[j]; z[j] = t; }
  }
  for (let i = 0; i < N; i++) {
    const u = S.u[i];
    S.sc[i] = z[i];
    S.qa[i] = rnd(0.012, 0.045); S.qb[i] = rnd(0, TAU);
    S.w0[i] = TAU / (P_LO * exp(LPR * u));
    S.wa[i] = rnd(0.011, 0.03); S.wb[i] = rnd(0, TAU); S.wc[i] = rnd(0.017, 0.043); S.wd[i] = rnd(0, TAU);
    // the phases start as a spread of waves along the band, with a little noise
    S.ph[i] = rnd(0, TAU) * 0.6 + i * 0.55;
    S.lr[i] = 0; S.lrT[i] = 0; S.lum[i] = 1; S.lumT[i] = 1; S.fl[i] = 0;
    const P = P_LO * exp(LPR * u);
    // the Leavitt relation: M = -2.4 log10(P / 10) - 4, flux 10^(-0.4 M), LED brightness flux^0.42
    const M = -2.4 * Math.log10(P / 10) - 4, Mhi = -2.4 * Math.log10(P_HI / 10) - 4;
    S.lm[i] = pow(10, -0.4 * (M - Mhi) * 0.3);
    S.rb[i] = 1.7 + 0.8 * u;
    S.am[i] = 0.2 + 0.22 * u; S.ag[i] = 0.5 + 0.3 * u;
  }
  params.s = S;
}

function applyKnobs(S, jump, d) {
  const K = S.k;
  const sl = cl(K[1], 0.5, 2.5), sc = 0.1 + 0.9 * (cl(K[2], -1, 1) + 1) / 2;
  const v = cl(K[3], -1, 1);
  const tp = v < 0.06 ? pow(0.5, (0.06 - v) / 1.06) : pow(2.5, (v - 0.06) / 0.94);
  const a = jump ? 1 : 1 - exp(-d / 0.45);
  S.slope += (sl - S.slope) * a;
  S.scat += (sc - S.scat) * a;
  S.tempo += (tp - S.tempo) * (jump ? 1 : 1 - exp(-d / 0.25));
  S.hue += (K[0] - S.hue) * (jump ? 1 : 1 - exp(-d / 0.3));
}

function fire(S) {
  const alt = [];
  for (let i = 0; i < N; i++) if (abs(S.lrT[i]) > 0.01) alt.push(i);
  let i;
  if (alt.length >= 5 || (alt.length > 0 && Math.random() < 0.4)) {
    i = alt[floor(Math.random() * alt.length)];
    S.lrT[i] = 0; S.lumT[i] = 1;
  } else {
    do { i = floor(Math.random() * N); } while (abs(S.lrT[i]) > 0.01);
    const m = MODES[floor(Math.random() * MODES.length)];
    S.lrT[i] = log(m); S.lumT[i] = m > 1 ? 1.3 : 0.7;
  }
  S.fl[i] = 1;
  S.rings.push({ i, age: 0 });
}

function stepSim(S) {
  const t = (S.t += DT), n = N;
  const { ph, w0, dph, wa, wb, wc, wd, lr, lrT, lum, lumT, fl } = S;
  const kr = 1 - exp(-DT / 1.6), kl = 1 - exp(-DT / 1.0), kf = exp(-DT / 1.1);
  for (let i = 0; i < n; i++) {
    lr[i] += (lrT[i] - lr[i]) * kr;
    lum[i] += (lumT[i] - lum[i]) * kl;
    fl[i] *= kf;
    const wan = 0.6 * sin(wa[i] * t + wb[i]) + 0.4 * sin(wc[i] * t + wd[i]);
    const w = w0[i] / (exp(lr[i]) * (1 + 0.03 * wan));
    let pull = 0;
    if (i > 0) pull += sin(ph[i - 1] - ph[i]);
    if (i < n - 1) pull += sin(ph[i + 1] - ph[i]);
    dph[i] = w * (1 + G * (1 - 0.6 * S.u[i]) * pull);
  }
  const tp = S.tempo;
  for (let i = 0; i < n; i++) ph[i] += tp * dph[i] * DT;
  S.nextEv -= DT;
  if (S.nextEv <= 0) { fire(S); S.nextEv = rnd(30, 60); }
  for (let q = S.rings.length - 1; q >= 0; q--) { const r = S.rings[q]; r.age += DT; if (r.age > 3) S.rings.splice(q, 1); }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) S.k = [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] = kv[i];
  if (S.first) {
    S.first = false;
    applyKnobs(S, true, 0);
    for (let n = 0; n < 1500; n++) stepSim(S);
    S.rings.length = 0;
    S.nextEv = rnd(14, 26);
    S.acc = 0;
  } else applyKnobs(S, false, d);
  S.acc += d;
  while (S.acc >= DT) { stepSim(S); S.acc -= DT; }
}

// ---- the picture
export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const t = S.t, buf = S.buf, A = SPAN * S.slope, sig = SIGX * S.scat;
  const { gx1, gy1, gx2, gy2, px, py } = S;
  // the wash and the haze along the line
  const ws = 1 + 0.07 * sin(0.021 * t + 1) + 0.05 * sin(0.0137 * t + 2);
  const sh = 9 + 10 * S.scat, ish = 1 / (2 * sh * sh);
  for (let y = 0; y < H; y++) {
    const u = (Y_BOT - y - 0.5) / (Y_BOT - Y_TOP), cx = 32 + A * (2 * u - 1);
    const hz = (0.3 + 0.1 * cl(u, 0, 1)) * (1 + 0.14 * sin(4.1 * u - 0.37 * t) + 0.1 * sin(2.3 * u + 0.23 * t + 1)), cy = (y + 0.5 - 64) / 64;
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3, cxn = (x + 0.5 - 32) / 32, corner = 0.5 * (cxn * cxn + cy * cy);
      const w = ws * (0.8 + 0.5 * corner), dx = x + 0.5 - cx, h = hz * exp(-dx * dx * ish);
      const xr = cxn * 0.5 + 0.5;
      buf[o] = (0.075 + 0.05 * xr) * w + 0.5 * h;
      buf[o + 1] = 0.07 * w + 0.3 * h;
      buf[o + 2] = (0.22 - 0.03 * xr) * w + 0.8 * h;
    }
  }
  // the stars
  for (let i = 0; i < N; i++) {
    const u = S.u[i], ph = S.ph[i];
    const sc = S.sc[i] + 0.25 * sin(S.qa[i] * t + S.qb[i]);
    let x = 32 + A * (2 * u - 1) + sc * sig + 1.4 * sin(S.qb[i] * 0.6 + S.qa[i] * 0.8 * t);
    // a soft wall keeps the star inside the panel
    if (x < 11) x = 11 - 8 * (1 - exp(-(11 - x) / 8)); else if (x > 53) x = 53 + 8 * (1 - exp(-(x - 53) / 8));
    const y = Y_BOT - u * (Y_BOT - Y_TOP);
    px[i] = x; py[i] = y;
    const g = lut(LC, ph), tau = lut(TT, ph), rr = lut(RR, ph);
    // the disc keeps most of its light and the glow round it carries the deeper swing
    const bc = (0.66 + 0.34 * S.lm[i]) * S.lum[i] * (1 - S.am[i] * (1 - g)) * (1 + 0.5 * S.fl[i]);
    const bg = S.lm[i] * S.lum[i] * (1 - S.ag[i] * (1 - g)) * (1 + 0.5 * S.fl[i]);
    const r = S.rb[i] * (1 + 0.2 * (2 * rr - 1)) * (1 + 0.15 * S.fl[i]);
    ramp(0.1 + 0.84 * tau + 0.14 * (0.5 - u));
    const wh = 0.22 * g + 0.5 * S.fl[i];
    const cr = mx(_c[0], 1, wh), cg = mx(_c[1], 1, wh), cb = mx(_c[2], 1, wh);
    // separable glow and halo
    const s1 = 0.7 * r + 1.2, s2 = 7.5;
    const R1 = 3 * s1, R2 = 2.6 * s2;
    const x0 = max(0, floor(x - R2)), x1 = min(W - 1, floor(x + R2)), y0 = max(0, floor(y - R2)), y1 = min(H - 1, floor(y + R2));
    for (let xx = x0; xx <= x1; xx++) { const dx = xx + 0.5 - x; gx1[xx] = exp(-dx * dx / (2 * s1 * s1)); gx2[xx] = exp(-dx * dx / (2 * s2 * s2)); }
    for (let yy = y0; yy <= y1; yy++) { const dy = yy + 0.5 - y; gy1[yy] = exp(-dy * dy / (2 * s1 * s1)); gy2[yy] = exp(-dy * dy / (2 * s2 * s2)); }
    const a1 = 0.62 * bg * bg, a2 = 0.06 * bg * bg * (1 + S.fl[i]), rin = r - 0.9, rout = r + 0.9, rc = r + 0.9 + 0.01;
    for (let yy = y0; yy <= y1; yy++) {
      const dy = yy + 0.5 - y, dy2 = dy * dy;
      for (let xx = x0; xx <= x1; xx++) {
        const dx = xx + 0.5 - x;
        let v = a1 * gx1[xx] * gy1[yy] + a2 * gx2[xx] * gy2[yy];
        const d2 = dx * dx + dy2, o = (yy * W + xx) * 3;
        if (d2 < rc * rc) {
          // the disc stands in front of the haze and of the stars below it
          const dd = sqrt(d2), cov = 1 - sm(rin, rout, dd), oc = 1 - 0.8 * cov;
          buf[o] *= oc; buf[o + 1] *= oc; buf[o + 2] *= oc;
          v += bc * cov * (0.76 + 0.24 * (1 - dd / r));
        }
        buf[o] += cr * v; buf[o + 1] += cg * v; buf[o + 2] += cb * v;
      }
    }
  }
  // the rings of a mode switch
  for (const rg of S.rings) {
    const e = rg.age / 3, rad = S.rb[rg.i] + 2 + 12 * (1 - (1 - e) * (1 - e)), amp = 0.8 * (1 - e) * (1 - e) * sm(0, 0.06, e);
    const x = px[rg.i], y = py[rg.i], R = rad + 5;
    const x0 = max(0, floor(x - R)), x1 = min(W - 1, floor(x + R)), y0 = max(0, floor(y - R)), y1 = min(H - 1, floor(y + R));
    for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
      const dd = sqrt((xx + 0.5 - x) * (xx + 0.5 - x) + (yy + 0.5 - y) * (yy + 0.5 - y)) - rad, v = amp * exp(-dd * dd / 5);
      const o = (yy * W + xx) * 3;
      buf[o] += 0.9 * v; buf[o + 1] += 0.85 * v; buf[o + 2] += v;
    }
  }
  // tone map, hue about the grey axis, out
  const ang = S.hue * TAU, c = cos(ang), s = sin(ang), kk = (1 - c) / 3, hh = s / sqrt(3);
  const m00 = c + kk, m01 = kk - hh, m02 = kk + hh, m10 = kk + hh, m12 = kk - hh, m20 = kk - hh, m21 = kk + hh;
  const tm = (v) => (v < 0.6 ? v : 0.6 + 0.4 * (1 - exp(-(v - 0.6) / 0.4)));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 3;
    let r = buf[o], g = buf[o + 1], b = buf[o + 2];
    const mm = r > g ? (r > b ? r : b) : (g > b ? g : b);
    if (mm > 0.6) { const f = tm(mm) / mm; r *= f; g *= f; b *= f; }
    let R2 = m00 * r + m01 * g + m02 * b, G2 = m10 * r + m00 * g + m12 * b, B2 = m20 * r + m21 * g + m00 * b;
    R2 = R2 < 0 ? 0 : R2 > 1 ? 1 : R2; G2 = G2 < 0 ? 0 : G2 > 1 ? 1 : G2; B2 = B2 < 0 ? 0 : B2 > 1 ? 1 : B2;
    display.setPixel(x, y, (R2 * 255) | 0, (G2 * 255) | 0, (B2 * 255) | 0);
  }
}
