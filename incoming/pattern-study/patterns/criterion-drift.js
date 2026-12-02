// ===== Patternflow pattern =====
// Title:   Criterion Drift
// Family:  detection
// Idea:    An observer answers yes or no to faint signals in noise trial after trial: a white dot is drawn from a noise curtain or a signal curtain (blue and gold bells d-prime apart) and falls to its evidence value, lands as hit, miss, false alarm or correct rejection against a wandering criterion line, the four regions under the curves glow with a forgetting tally of those outcomes, and a square ROC plane below shows the true ROC arc for the d-prime in force with the measured (false-alarm rate, hit rate) as a comet scattering round it.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Signal detection theory and the receiver operating characteristic (Wilson Tanner and John Swets, 1954; David Green and John Swets, 1966), pattern round 293
// Round:   293
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Rate=0..2.7, Sensitivity=-1..1, Bias=0..1
//
// Knob 1: Hue. Turns the palette round the wheel. At 0 the noise curtain is azure over an indigo core, the signal curtain gold over a rose one, the false-alarm tail coral, the criterion line cream and the ROC arc pale blue-white; at 0.5 noise is amber and signal is cyan-blue. The ground stays navy at every setting (it only leans between indigo and teal), because a dark yellow ground reads as brown on the LEDs.
// Knob 2: Rate. Trials per second on an exponential scale: 0.5 a second at 0, 5.2 at the opening value 2, 12 at 2.7. The forgetting window is 18 s at every rate, so the tally holds about 9 trials at 0.5 a second, 95 at 5 and 220 at 12. The measured point scatters round its true place on the arc by about 9 LEDs at the slow end and hops on each trial, 3 to 4 LEDs at the opening value, 2 to 3 at the fast end, and at 12 a second about ten white dots are in the air at once.
// Knob 3: Sensitivity. The d-prime, the distance between the curtain centres in units of their common standard deviation: 0.3 at -1 (the curtains almost coincide and the arc lies on the chance diagonal), 1.8 at 0 (the opening value, curtains 14 LEDs apart), 3.5 at 1 (two separate hills 28 LEDs apart and an arc bowing into the top-left corner). The value also wanders on a 40 to 60 s scale, between about 1 and 3 over 15 minutes at the opening setting, so the arc breathes.
// Knob 4: Bias. How far and how fast the criterion line wanders, from nearly fixed at 0 (within 1 LED of the centre) to swinging across both curtains at 1 (9 in 10 seconds within 15 to 18 LEDs of the centre, out to 25, and a shift of up to 19 LEDs in one second). The opening value 0.06 moves the line about 5 LEDs either side. A shift also changes how common signals are, so a curtain grows or shrinks by up to a third.

const W = 64, H = 128;
const { floor, round, min, max, abs, exp, log, sqrt, sin, cos, random } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// Decision axis: evidence u is measured from the midpoint of the two centres (so the
// noise centre is at u = -d'/2 and the signal centre at +d'/2), 8 LEDs to the unit,
// panel centre x = 32 at u = 0. The criterion c is on the same scale (Macmillan and
// Creelman's c), so: hit rate = Phi(d'/2 - c), false-alarm rate = Phi(-d'/2 - c),
// and the ROC arc is hit = Phi(d' + z(false alarm)).
const HAZE = 0.16, SHIM = 0.4; // strength of the ground's drifting clouds, of the curtain shimmer
const OUTH = [0.115, 0.09, 0.012, 0.585]; // the hues of the four outcomes at Hue 0
const DEEPH = [0.965, 0.99, 0.925, 0.665], DEEPS = [0.8, 0.85, 0.8, 0.85]; // and of the deeper tone each turns to inside its curtain
const SC = 8, CX = 32, YB = 76, PK = 46;
// ROC plane: a 46 LED square, false-alarm rate across, hit rate up.
const RX = 9, RY = 81, RS = 46;
const TOU = 16, SHMIN = 16, SHVAR = 30; // criterion wander time constant, gap between shifts
const TAU = 18; // forgetting time constant of the tally, seconds
const BEAD = 9; // seconds a landed trial keeps a bead on the axis
const FALL = 0.85; // seconds a dot takes to fall to the axis
const NT = 150, TSTEP = 0.07; // comet: 150 points a 0.07 s apart, about 10 s

function gauss() {
  return sqrt(-2 * log(1 - random())) * cos(6.283185307 * random());
}
// Standard normal CDF (Abramowitz and Stegun 7.1.26, error under 1.5e-7).
function Phi(x) {
  const z = abs(x) / 1.4142135624, t = 1 / (1 + 0.3275911 * z);
  const e = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * exp(-z * z);
  return x >= 0 ? 0.5 + 0.5 * e : 0.5 - 0.5 * e;
}
// Slow swells on a lattice, each node on its own beat (6 to 20 s), read back with a smooth bilinear blend.
// Shimmer lattice: a node every 8 LEDs. Cloud lattice: a node every 12 LEDs.
const GX = 9, GY = 17, GS = 8, CXN = 7, CYN = 12, CS = 12;
function swells(T, seed, out, n) {
  for (let i = 0; i < n; i++) {
    const h = fmix(i * 7919 + seed);
    out[i] = sin(6.2832 * ((0.05 + 0.11 * ((h & 255) / 255)) * T + ((h >>> 8) & 255) / 255));
  }
}
function fmix(h) {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}
function lat(a, cols, cell, x, y) {
  const gx = x / cell, gy = y / cell, ix = floor(gx), iy = floor(gy);
  let fx = gx - ix, fy = gy - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const q = iy * cols + ix;
  return (a[q] * (1 - fx) + a[q + 1] * fx) * (1 - fy) + (a[q + cols] * (1 - fx) + a[q + cols + 1] * fx) * fy;
}
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  return [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i];
}

export function setup(params) {
  params.s = {
    k: [0, 2, 0, 0.06], t: 0, warm: false,
    w: 0, w2: 0, dp: 1.8, ou: 0, tgt: 0, tc: 0, sh: 8, c: 0, pr: 0.5, prT: 0.5, pw: 0, of: 0,
    tn: 0.3, dots: [], flash: [],
    acc: new Float32Array(2 * W), nH: 0, nM: 0, nF: 0, nC: 0, // forgetting tallies: hit, miss, false alarm, correct rejection
    pulse: [0, 0, 0, 0], g: [0.5, 0.2, 0.2, 0.5],
    ex: 0.2, ey: 0.8, tr: 0, th: 0, tx: new Float32Array(NT), ty: new Float32Array(NT), tn_: 0,
    buf: new Float32Array(W * H * 3),
    dmin: new Float32Array(RS * RS),
    arcX: new Float32Array(1400), arcY: new Float32Array(1400),
    hz: new Float32Array(W * H), col: new Float32Array(W * 18), sb: new Float32Array(GX * GY), sc: new Float32Array(CXN * CYN),
  };
}

function land(S, dot) {
  // The decision is made when the evidence arrives, against the line where it stands then.
  const yes = dot.u > S.c;
  const o = dot.cls ? (yes ? 0 : 1) : yes ? 2 : 3; // 0 hit, 1 miss, 2 false alarm, 3 correct rejection
  if (o === 0) S.nH += 1;
  else if (o === 1) S.nM += 1;
  else if (o === 2) S.nF += 1;
  else S.nC += 1;
  S.pulse[o] = min(0.45, S.pulse[o] + 0.16);
  // The landing also lights its own column of the curtain it came from (a 1.7 LED wide kernel that sums to 1).
  const a = S.acc, base = dot.cls * W, kx = dot.x;
  for (let x = max(0, floor(kx - 6)); x <= min(W - 1, floor(kx + 6)); x++) {
    const dx = x + 0.5 - kx;
    a[base + x] += exp(-(dx * dx) / 5.78) * 0.2339;
  }
  S.flash.push({ x: dot.x, o, a: 0 });
}

function sim(S, d, kn) {
  S.t += d;
  const rate = 0.5 * exp((log(24) * cl(kn[1], 0, 2.7)) / 2.7);
  const v = cl(kn[2], -1, 1);
  const dBase = v >= 0 ? 1.8 * exp(log(3.5 / 1.8) * v) : 1.8 * exp(log(0.3 / 1.8) * -v);
  const A = 0.03 + 1.4 * sqrt(cl(kn[3], 0, 1));
  // d' wanders slowly round the knob's value.
  S.w += (-S.w * d) / 42 + sqrt((2 * d) / 42) * gauss();
  S.w2 += (-S.w2 * d) / 55 + sqrt((2 * d) / 55) * gauss();
  S.dp = cl(dBase * exp(0.18 * S.w) + 0.15 * S.w2, 0.15, 4.2);
  // The criterion: a slow wander, and now and then a quick shift to a new setting that relaxes back.
  S.ou += (-S.ou * d) / TOU + sqrt((2 * d) / TOU) * gauss();
  S.sh -= d;
  if (S.sh <= 0) {
    // New expectations: signals turn rarer or commoner, and the observer leans the way that pays, conservative when they are rare.
    const rare = random() < 0.5;
    S.prT = cl(0.5 + (rare ? -1 : 1) * (0.05 + 0.08 * random()), 0.25, 0.75);
    S.tgt = (rare ? 1 : -1) * (0.4 + 0.9 * random());
    S.sh = SHMIN + SHVAR * random();
  }
  S.tgt *= exp(-d / 30);
  S.prT += (0.5 - S.prT) * (1 - exp(-d / 45));
  S.pw += (-S.pw * d) / 38 + sqrt((2 * d) / 38) * gauss();
  S.pr += (cl(S.prT + 0.05 * S.pw, 0.25, 0.75) - S.pr) * (1 - exp(-d / 1.3));
  S.tc += (S.tgt - S.tc) * (1 - exp(-d / 0.4));
  S.of += (-S.of * d) / 7 + sqrt((2 * d) / 7) * gauss();
  const raw = A * (0.9 * S.ou + 0.28 * S.of + S.tc);
  S.c = 3.4 * Math.tanh(raw / 3.4);
  // Trials: one sample of evidence from noise or from signal plus noise, even odds.
  S.tn -= d;
  while (S.tn <= 0) {
    S.tn += (0.45 + 0.55 * -log(1 - random())) / rate;
    const cls = random() < S.pr ? 1 : 0;
    const u = (cls ? S.dp / 2 : -S.dp / 2) + gauss();
    S.dots.push({ u, cls, x: cl(CX + u * SC, 1.5, W - 1.5), a: 0 });
  }
  for (let i = S.dots.length - 1; i >= 0; i--) {
    const dot = S.dots[i];
    dot.a += d;
    if (dot.a >= FALL) {
      land(S, dot);
      S.dots.splice(i, 1);
    }
  }
  const f = exp(-d / TAU);
  S.nH *= f; S.nM *= f; S.nF *= f; S.nC *= f;
  for (let i = 0; i < 2 * W; i++) S.acc[i] *= f;
  for (let i = S.flash.length - 1; i >= 0; i--) {
    S.flash[i].a += d;
    if (S.flash[i].a > BEAD) S.flash.splice(i, 1);
  }
  const fp = exp(-d / 0.45);
  for (let i = 0; i < 4; i++) S.pulse[i] *= fp;
  // The observer's measured rates, from the tallies alone (a quarter of a count added to each cell so an empty cell does not divide by nothing).
  const fa = (S.nF + 0.25) / (S.nF + S.nC + 0.5), hit = (S.nH + 0.25) / (S.nH + S.nM + 0.5);
  const ea = 1 - exp(-d / 0.15);
  S.ex += (fa - S.ex) * ea;
  S.ey += (hit - S.ey) * ea;
  const tot = S.nH + S.nM + S.nF + S.nC + 1e-6, ga = 1 - exp(-d / 0.3);
  const sh = [S.nH / tot, S.nM / tot, S.nF / tot, S.nC / tot];
  for (let i = 0; i < 4; i++) S.g[i] += (0.3 + 0.7 * cl(sh[i] / 0.4, 0, 1) - S.g[i]) * ga;
  S.tr += d;
  while (S.tr >= TSTEP) {
    S.tr -= TSTEP;
    S.tx[S.th] = S.ex;
    S.ty[S.th] = S.ey;
    S.th = (S.th + 1) % NT;
    if (S.tn_ < NT) S.tn_++;
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kn = input.knobValues || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  S.k = kn;
  if (!S.warm) {
    // Run 45 s of trials before the first frame so the tallies and the comet already mean something.
    S.warm = true;
    const A = 0.03 + 1.4 * sqrt(cl(kn[3], 0, 1));
    S.ou = gauss() * 0.7;
    S.w = gauss() * 0.6;
    S.tgt = (random() < 0.5 ? -1 : 1) * 0.6 * min(1, A);
    S.tc = S.tgt;
    for (let i = 0; i < 45 * 30; i++) sim(S, 1 / 30, kn);
  }
  sim(S, d, kn);
}

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const buf = S.buf, k0 = S.k[0];
  // Palette, rotated by Hue. Each row is a colour at full strength.
  const T = S.t;
  const pal = (h, s, v) => hsv(h + k0, s, v);
  // The ground stays in the blue family at every Hue (a dark yellow ground reads as brown on the LEDs): it only leans between indigo and teal.
  const lean = 0.09 * sin(6.2832 * k0), GROUND = hsv(0.645 + lean, 0.9, 1), BLUE = pal(0.585, 0.8, 1), GOLD = pal(0.115, 0.88, 1);
  const AMBER = pal(0.09, 0.92, 1), CORAL = pal(0.012, 0.72, 1), ARC = pal(0.58, 0.16, 1);
  const CREAM = pal(0.12, 0.1, 1), WHITE = pal(0.6, 0.06, 1), PLANE = hsv(0.6 + lean, 0.7, 1);
  const outCol = [GOLD, AMBER, CORAL, BLUE];
  const gl = [S.g[0] + S.pulse[0], S.g[1] + S.pulse[1], S.g[2] + S.pulse[2], S.g[3] + S.pulse[3]];
  // Dim orange, yellow and olive read as brown on the LEDs, so a body whose hue has turned into that band is lit half as strong again.
  const lift = (h0, g) => {
    const hh = (h0 + k0) % 1;
    return g * (1 + 0.55 * sm(0.03, 0.09, hh) * (1 - sm(0.22, 0.32, hh)));
  };
  const gb = gl.map((g, o) => lift(OUTH[o], g)), gd = gl.map((g, o) => lift(DEEPH[o], g));
  const dp = S.dp, c = S.c, xc = CX + c * SC;

  // Ground: navy with slow clouds of light drifting over it, the noise floor the evidence sits on.
  swells(T * 0.9, 977, S.sb, GX * GY);
  swells(T, 13, S.sc, CXN * CYN);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const hz = 0.5 + 0.5 * lat(S.sc, CXN, CS, x, y);
      S.hz[y * W + x] = hz;
      const gv = (y < 78 ? 0.115 + 0.02 * (y / 76) : 0.1) + HAZE * hz * hz;
      const p = (y * W + x) * 3;
      buf[p] = GROUND[0] * gv;
      buf[p + 1] = GROUND[1] * gv;
      buf[p + 2] = GROUND[2] * gv;
    }
  }

  // ---- Decision axis: two curtains ----
  // Left of the criterion a curtain shows its "no" outcome (noise: correct rejection, signal: miss),
  // right of it its "yes" outcome (noise: false alarm, signal: hit), each lit by that outcome's tally.
  // A curtain is its outcome colour at the rim and turns to a deeper tone (gold to rose, azure to indigo)
  // as it falls away from it, so dim bodies read as clean dark colour and not as brown.
  const DEEP = DEEPH.map((h, o) => pal(h, DEEPS[o], 1));
  const cc = S.col;
  for (let x = 0; x < W; x++) {
    const u = (x + 0.5 - CX) / SC, wR = sm(xc - 1.5, xc + 1.5, x + 0.5);
    for (let j = 0; j < 2; j++) {
      const mu = j ? dp / 2 : -dp / 2, hh = PK * 2 * (j ? S.pr : 1 - S.pr) * exp(-0.5 * (u - mu) * (u - mu));
      const slope = (hh * abs(u - mu)) / SC, o = x * 18 + j * 9;
      cc[o] = YB - hh;
      cc[o + 1] = 1 / sqrt(1 + slope * slope);
      // Where the recent trials of this class landed, against where the curve says they should: the body glows more in columns that were hit.
      const nj = (j ? S.nH + S.nM : S.nC + S.nF) + 1e-3, fl = 0.006 * nj;
      const ex = (nj * exp(-0.5 * (u - mu) * (u - mu)) * 0.3989) / SC;
      cc[o + 2] = 0.5 + 0.5 * min(2, (S.acc[j * W + x] + fl) / (ex + fl));
      const L = j ? 1 : 3, R = j ? 0 : 2, gL = gb[L], gR = gb[R], dL = gd[L], dR = gd[R];
      for (let ch = 0; ch < 3; ch++) {
        cc[o + 3 + ch] = (1 - wR) * outCol[L][ch] * gL + wR * outCol[R][ch] * gR; // body near the rim
        cc[o + 6 + ch] = (1 - wR) * DEEP[L][ch] * dL + wR * DEEP[R][ch] * dR; // body far from it
      }
    }
  }
  for (let x = 0; x < W; x++) {
    const wR = sm(xc - 1.5, xc + 1.5, x + 0.5);
    const o0 = x * 18, o1 = o0 + 9;
    const rcol = [0, 0, 0, 0, 0, 0];
    for (let j = 0; j < 2; j++) {
      const L = j ? 1 : 3, R = j ? 0 : 2;
      const mL = 0.4 + 0.6 * min(1, gl[L]), mR = 0.4 + 0.6 * min(1, gl[R]);
      for (let ch = 0; ch < 3; ch++) rcol[j * 3 + ch] = (1 - wR) * outCol[L][ch] * mL + wR * outCol[R][ch] * mR;
    }
    for (let y = 0; y <= YB + 1; y++) {
      const yc = y + 0.5, p = (y * W + x) * 3;
      let br = 0, bg = 0, bb = 0, ar = 0, ag = 0, ab = 0;
      const shm = 1 + SHIM * lat(S.sb, GX, GS, x, y);
      for (let j = 0; j < 2; j++) {
        const o = j ? o1 : o0, dy = yc - cc[o], sd = dy * cc[o + 1];
        let body = 0, halo = 0, tone = 0;
        if (sd >= -0.5) {
          const cov = sd >= 0.5 ? 1 : sd + 0.5;
          body = (0.4 * exp(-dy / 15) + 0.11 + 0.13 * exp(-(YB - yc) / 5)) * cov;
          if (yc > YB + 1) body *= max(0, YB + 2 - yc);
          tone = 1 - exp(-dy / 11);
        }
        const q = sd < 0 ? sd : sd * 0.8, rim = 0.85 * exp(-q * q * 0.692);
        if (sd < 0) halo = 0.2 * exp(sd / 3.2) + 0.06 * exp(sd / 12);
        // bodies combine by taking the stronger channel, so where the curtains overlap the colours mix to lilac instead of sinking to grey
        const bt = body * cc[o + 2];
        br = max(br, (cc[o + 3] + tone * (cc[o + 6] - cc[o + 3])) * bt);
        bg = max(bg, (cc[o + 4] + tone * (cc[o + 7] - cc[o + 4])) * bt);
        bb = max(bb, (cc[o + 5] + tone * (cc[o + 8] - cc[o + 5])) * bt);
        ar += rcol[j * 3] * rim + (rcol[j * 3] * 0.55 + 0.3 * ARC[0]) * halo;
        ag += rcol[j * 3 + 1] * rim + (rcol[j * 3 + 1] * 0.55 + 0.3 * ARC[1]) * halo;
        ab += rcol[j * 3 + 2] * rim + (rcol[j * 3 + 2] * 0.55 + 0.3 * ARC[2]) * halo;
      }
      buf[p] += br * shm + ar;
      buf[p + 1] += bg * shm + ag;
      buf[p + 2] += bb * shm + ab;
    }
  }
  // The axis: a soft two-LED line under the curtains.
  for (let y = YB + 1; y <= YB + 3; y++) {
    const a = 0.3 * exp(-((y + 0.5 - (YB + 2)) ** 2) / 1.2);
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      buf[p] += ARC[0] * a;
      buf[p + 1] += ARC[1] * a;
      buf[p + 2] += ARC[2] * a;
    }
  }

  // Landing flares, in the outcome's colour, then a bead that stays on the axis for a few seconds.
  for (const f of S.flash) {
    const col = outCol[f.o], q = min(1, f.a / 0.8), br = (f.o === 1 ? 0.7 : f.o === 3 ? 0.85 : 1.1) * (1 - q) * (1 - q);
    const sx = 1.6 + 3.5 * q, sup = 2 + 7 * (1 - q);
    const x0 = max(0, floor(f.x - 3 * sx)), x1 = min(W - 1, floor(f.x + 3 * sx));
    if (br > 0.004)
      for (let y = max(0, floor(YB - 3 * sup)); y <= YB + 3; y++) {
        const dy = y + 0.5 - (YB + 1), ey = dy < 0 ? dy / sup : dy / 1.3;
        for (let x = x0; x <= x1; x++) {
          const ex = (x + 0.5 - f.x) / sx, g = exp(-0.5 * (ex * ex + ey * ey)) * br;
          const w = f.a < 0.12 ? 0.45 : 0.1, p = (y * W + x) * 3;
          buf[p] += (col[0] + w) * g;
          buf[p + 1] += (col[1] + w) * g;
          buf[p + 2] += (col[2] + w) * g;
        }
      }
    const lf = 1 - f.a / BEAD, bb = (f.o === 1 ? 0.7 : 1.0) * lf * lf;
    const bx0 = max(0, floor(f.x - 4)), bx1 = min(W - 1, floor(f.x + 4));
    for (let y = YB - 2; y <= YB + 3; y++)
      for (let x = bx0; x <= bx1; x++) {
        const dx = x + 0.5 - f.x, dy = y + 0.5 - (YB + 1), g = exp(-(dx * dx) / 2.6 - (dy * dy) / 2.2) * bb, p = (y * W + x) * 3;
        buf[p] += col[0] * g;
        buf[p + 1] += col[1] * g;
        buf[p + 2] += col[2] * g;
      }
  }

  // The criterion line: a bright two-LED core with a soft glow.
  {
    const x0 = max(0, floor(xc - 14)), x1 = min(W - 1, floor(xc + 14));
    for (let y = 0; y <= YB + 3; y++) {
      const fy = min(1, (y + 1) / 5) * (y > YB ? 0.6 : 1);
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - xc, a = (0.58 * exp(-(dx * dx) / 1.55) + 0.12 * exp(-abs(dx) / 2.8)) * fy;
        const p = (y * W + x) * 3;
        buf[p] += CREAM[0] * a;
        buf[p + 1] += CREAM[1] * a;
        buf[p + 2] += CREAM[2] * a;
      }
    }
  }

  // Falling dots: white, with a short tail above, a streak long enough to cover one frame's travel.
  for (const dot of S.dots) {
    const q = dot.a / FALL, y = (0.35 * q + 0.65 * q * q) * (YB + 1);
    const x0 = max(0, floor(dot.x - 6)), x1 = min(W - 1, floor(dot.x + 6));
    for (let py = max(0, floor(y - 16)); py <= min(YB + 3, floor(y + 5)); py++) {
      const dy = py + 0.5 - y, w = dy < 0 ? exp(dy / 6) : exp(-(dy * dy) / 2.8);
      for (let px = x0; px <= x1; px++) {
        const dx = px + 0.5 - dot.x, a = (1.0 * exp(-(dx * dx) / 1.8) + 0.18 * exp(-(dx * dx) / 9)) * w, p = (py * W + px) * 3;
        buf[p] += WHITE[0] * a;
        buf[p + 1] += WHITE[1] * a;
        buf[p + 2] += WHITE[2] * a;
      }
    }
  }

  // ---- ROC plane ----
  // The true arc for the d' in force: z = z(false alarm), hit = Phi(z + d'). Resampled to even steps along its length.
  const ax = S.arcX, ay = S.arcY, dmin = S.dmin;
  let np = 0;
  {
    const z0 = -dp - 4.2, z1 = 4.2, nf = 1200;
    let px = RS * Phi(z0), py = RS * (1 - Phi(z0 + dp)), acc = 0;
    ax[np] = px; ay[np] = py; np++;
    for (let i = 1; i <= nf; i++) {
      const z = z0 + ((z1 - z0) * i) / nf, qx = RS * Phi(z), qy = RS * (1 - Phi(z + dp));
      acc += sqrt((qx - px) * (qx - px) + (qy - py) * (qy - py));
      px = qx; py = qy;
      if (acc >= 0.5 && np < 1390) { ax[np] = px; ay[np] = py; np++; acc = 0; }
    }
  }
  dmin.fill(1e9);
  const RR = 12;
  for (let i = 0; i < np; i++) {
    const x0 = max(0, floor(ax[i] - RR)), x1 = min(RS - 1, floor(ax[i] + RR));
    const y0 = max(0, floor(ay[i] - RR)), y1 = min(RS - 1, floor(ay[i] + RR));
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - ay[i];
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - ax[i], d2 = dx * dx + dy * dy, q = y * RS + x;
        if (d2 < dmin[q]) dmin[q] = d2;
      }
    }
  }
  // Which side of the arc a pixel is on: compare hit rate to the arc's at that column (columns from the arc points).
  const colH = new Float32Array(RS);
  {
    let j = 0;
    for (let ix = 0; ix < RS; ix++) {
      const X = ix + 0.5;
      while (j < np - 1 && ax[j + 1] < X) j++;
      const j2 = min(np - 1, j + 1), dxx = ax[j2] - ax[j];
      const t = dxx > 1e-6 ? cl((X - ax[j]) / dxx, 0, 1) : 0;
      colH[ix] = ay[j] + (ay[j2] - ay[j]) * t; // arc's y (down) at this column
    }
  }
  const tr = new Float32Array(RS * RS);
  // The comet: each stretch between two points fades with age and tapers.
  {
    const n = S.tn_;
    for (let i = 1; i < n; i++) {
      const i0 = (S.th - 1 - i + 2 * NT) % NT, i1 = (S.th - i + 2 * NT) % NT; // i1 is newer
      const age = i / n, wgt = (1 - age) ** 1.4 * 1.1, sg = 0.8 + 0.8 * (1 - age);
      const x0 = S.tx[i0] * RS, y0 = (1 - S.ty[i0]) * RS, x1 = S.tx[i1] * RS, y1 = (1 - S.ty[i1]) * RS;
      const rad = ceil3(sg);
      const bx0 = max(0, floor(min(x0, x1) - rad)), bx1 = min(RS - 1, floor(max(x0, x1) + rad));
      const by0 = max(0, floor(min(y0, y1) - rad)), by1 = min(RS - 1, floor(max(y0, y1) + rad));
      const sx = x1 - x0, sy = y1 - y0, sl = sx * sx + sy * sy;
      for (let y = by0; y <= by1; y++)
        for (let x = bx0; x <= bx1; x++) {
          const qx = x + 0.5 - x0, qy = y + 0.5 - y0;
          const t = sl > 1e-9 ? cl((qx * sx + qy * sy) / sl, 0, 1) : 0;
          const ex = qx - t * sx, ey = qy - t * sy, d2 = ex * ex + ey * ey;
          const a = wgt * exp(-d2 / (2 * sg * sg)), q = y * RS + x;
          if (a > tr[q]) tr[q] = a;
        }
    }
  }
  const hx = S.ex * RS, hy = (1 - S.ey) * RS;
  const tpx = Phi(-dp / 2 - c) * RS, tpy = (1 - Phi(dp / 2 - c)) * RS; // the true point of this moment, on the arc
  for (let iy = 0; iy < RS; iy++)
    for (let ix = 0; ix < RS; ix++) {
      const x = RX + ix, y = RY + iy, p = (y * W + x) * 3, q = iy * RS + ix;
      const X = ix + 0.5, Y = iy + 0.5;
      const e = min(ix, RS - 1 - ix, iy, RS - 1 - iy);
      let r = 0, g = 0, b = 0;
      // the plane itself: a slightly lighter pane with a soft two-LED rim
      let pv = 0.085 + 0.1 * exp(-(e * e) / 2.4) + HAZE * S.hz[y * W + x] * S.hz[y * W + x];
      const dist = sqrt(dmin[q]);
      // area under the arc: a mist that thickens toward the arc
      if (Y > colH[ix]) {
        pv += 0.04 + 0.2 * (dist < RR ? (1 - dist / RR) * (1 - dist / RR) : 0);
      }
      r += PLANE[0] * pv; g += PLANE[1] * pv; b += PLANE[2] * pv;
      // chance diagonal
      const dd = (X + Y - RS) * 0.70710678;
      const da = 0.24 * exp(-(dd * dd) / 1.4);
      r += ARC[0] * da; g += ARC[1] * da; b += ARC[2] * da;
      // the arc
      const d2 = dmin[q];
      if (d2 < 150) {
        const aa = exp(-d2 / 1.28) + 0.22 * exp(-d2 / 13.5);
        r += ARC[0] * aa; g += ARC[1] * aa; b += ARC[2] * aa;
      }
      // the true point of this moment: a dim pale bead on the arc
      {
        const dx = X - tpx, dy = Y - tpy, a = 0.42 * exp(-(dx * dx + dy * dy) / 1.5);
        r += ARC[0] * a; g += ARC[1] * a; b += ARC[2] * a;
      }
      // comet trail
      const ta = tr[q];
      if (ta > 0.003) {
        r += (GOLD[0] * 0.9 + 0.1) * ta; g += (GOLD[1] * 0.85 + 0.1) * ta; b += (GOLD[2] * 0.7 + 0.1) * ta;
      }
      // the measured point: a bright head with a halo
      {
        const dx = X - hx, dy = Y - hy, d2h = dx * dx + dy * dy;
        if (d2h < 80) {
          const a = 1.05 * exp(-d2h / 2.2) + 0.3 * exp(-d2h / 11);
          r += (CREAM[0] * 0.8 + GOLD[0] * 0.2) * a; g += (CREAM[1] * 0.8 + GOLD[1] * 0.2) * a; b += (CREAM[2] * 0.7 + GOLD[2] * 0.2) * a;
        }
      }
      buf[p] = r; buf[p + 1] = g; buf[p + 2] = b;
    }

  // ---- out: a soft knee so overlaps stay luminous instead of clipping ----
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      const r = knee(buf[p]), g = knee(buf[p + 1]), b = knee(buf[p + 2]);
      display.setPixel(x, y, round(r * 255), round(g * 255), round(b * 255));
    }
}

function ceil3(s) {
  return Math.ceil(3 * s);
}
function knee(v) {
  if (v <= 0) return 0;
  return v < 0.62 ? v : 0.62 + 0.38 * (1 - exp(-(v - 0.62) / 0.38));
}
