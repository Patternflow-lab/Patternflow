// ===== Patternflow pattern =====
// Title:   Criterion Drift
// Family:  detection
// Idea:    An observer says yes or no to faint signals in noise, trial after trial: two overlapping glowing bell curtains (noise in blue, signal in gold) stand d-prime apart over a bright criterion line that wanders, a white dot is drawn from one of them every few moments and falls to its evidence value, lands as hit, miss, false alarm or correct rejection, and the four regions under the curves glow with a forgetting tally of those outcomes, while below them a square ROC plane shows the true ROC arc for the d-prime in force and the observer's measured (false-alarm rate, hit rate) as a comet that scatters round that arc.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Signal detection theory and the receiver operating characteristic (Wilson Tanner and John Swets, 1954; David Green and John Swets, 1966), pattern round 293
// Round:   293
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Rate=0..2.7, Sensitivity=-1..1, Bias=0..1
//
// Knob 1: Hue. Turns the whole palette round the wheel. At 0 the ground is navy, noise is azure, signal is gold, the false-alarm tail is coral and the arc is pale blue-white; at 0.33 the same roles are carried by violet, green and cyan hues, and so on round.
// Knob 2: Rate. Trials per second on an exponential scale: 0.5 a second at 0, 5.2 at the opening value 2, 12 at 2.7. The forgetting window stays 18 s whatever the rate, so slow means about 9 trials in the window and a measured point that hops 6 to 8 LEDs on each trial, fast means about 200 trials and a point that sits within 1 or 2 LEDs of the arc.
// Knob 3: Sensitivity. The d-prime, the distance between the two curtain centres in units of their common standard deviation: 0.3 at -1 (the curtains almost coincide and the arc lies on the chance diagonal), 1.8 at 0 (the opening value, curtains 14 LEDs apart), 3.5 at 1 (two separate hills 28 LEDs apart and an arc bowing into the top-left corner). It also drifts by about a fifth either way on a 30 s scale, so the arc breathes.
// Knob 4: Bias. How far and how fast the criterion line wanders, from nearly fixed at 0 (under 1 LED of movement) to swinging across both curtains at 1 (up to 27 LEDs either side of centre, with quick shifts of 10 LEDs or more). The opening value 0.06 already moves the line 4 to 8 LEDs.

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
const SC = 8, CX = 32, YB = 76, PK = 50;
// ROC plane: a 46 LED square, false-alarm rate across, hit rate up.
const RX = 9, RY = 81, RS = 46;
const TAU = 18; // forgetting time constant of the tally, seconds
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
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  return [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i];
}

export function setup(params) {
  params.s = {
    k: [0, 2, 0, 0.06], t: 0, warm: false,
    w: 0, dp: 1.8, ou: 0, tgt: 0, tc: 0, sh: 8, c: 0,
    tn: 0.3, dots: [], flash: [],
    nH: 0, nM: 0, nF: 0, nC: 0, // forgetting tallies: hit, miss, false alarm, correct rejection
    pulse: [0, 0, 0, 0], g: [0.5, 0.2, 0.2, 0.5],
    ex: 0.2, ey: 0.8, tr: 0, th: 0, tx: new Float32Array(NT), ty: new Float32Array(NT), tn_: 0,
    buf: new Float32Array(W * H * 3),
    dmin: new Float32Array(RS * RS),
    arcX: new Float32Array(1400), arcY: new Float32Array(1400),
    col: new Float32Array(W * 12),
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
  S.pulse[o] = min(0.55, S.pulse[o] + 0.22);
  S.flash.push({ x: dot.x, o, a: 0 });
}

function sim(S, d, kn) {
  S.t += d;
  const rate = 0.5 * exp((log(24) * cl(kn[1], 0, 2.7)) / 2.7);
  const v = cl(kn[2], -1, 1);
  const dBase = v >= 0 ? 1.8 * exp(log(3.5 / 1.8) * v) : 1.8 * exp(log(0.3 / 1.8) * -v);
  const A = 0.03 + 2.3 * sqrt(cl(kn[3], 0, 1));
  // d' wanders slowly round the knob's value.
  S.w += (-S.w * d) / 30 + sqrt((2 * d) / 30) * gauss();
  S.dp = cl(dBase * exp(0.2 * S.w), 0.2, 4.2);
  // The criterion: a slow wander, and now and then a quick shift to a new setting that relaxes back.
  S.ou += (-S.ou * d) / 11 + sqrt((2 * d) / 11) * gauss();
  S.sh -= d;
  if (S.sh <= 0) {
    S.tgt = (random() < 0.5 ? -1 : 1) * (0.5 + 0.9 * random());
    S.sh = 12 + 26 * random();
  }
  S.tgt *= exp(-d / 17);
  S.tc += (S.tgt - S.tc) * (1 - exp(-d / 0.4));
  const raw = A * (0.8 * S.ou + S.tc);
  S.c = 3.4 * Math.tanh(raw / 3.4);
  // Trials: one sample of evidence from noise or from signal plus noise, even odds.
  S.tn -= d;
  while (S.tn <= 0) {
    S.tn += (0.45 + 0.55 * -log(1 - random())) / rate;
    const cls = random() < 0.5 ? 1 : 0;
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
  for (let i = S.flash.length - 1; i >= 0; i--) {
    S.flash[i].a += d;
    if (S.flash[i].a > 0.8) S.flash.splice(i, 1);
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
  for (let i = 0; i < 4; i++) S.g[i] += (0.14 + 0.86 * cl(sh[i] / 0.4, 0, 1) - S.g[i]) * ga;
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
    const A = 0.03 + 2.3 * sqrt(cl(kn[3], 0, 1));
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
  const pal = (h, s, v) => hsv(h + k0, s, v);
  const GROUND = pal(0.645, 0.9, 1), BLUE = pal(0.585, 0.8, 1), GOLD = pal(0.115, 0.88, 1);
  const AMBER = pal(0.09, 0.92, 1), CORAL = pal(0.012, 0.72, 1), ARC = pal(0.58, 0.16, 1);
  const CREAM = pal(0.12, 0.1, 1), WHITE = pal(0.6, 0.06, 1), PLANE = pal(0.6, 0.55, 1);
  const outCol = [GOLD, AMBER, CORAL, BLUE];
  const gl = [S.g[0] + S.pulse[0], S.g[1] + S.pulse[1], S.g[2] + S.pulse[2], S.g[3] + S.pulse[3]];
  const dp = S.dp, c = S.c, xc = CX + c * SC;

  // Ground: navy, a touch lighter toward the axis.
  for (let y = 0; y < H; y++) {
    const gv = y < 78 ? 0.085 + 0.03 * (y / 76) : 0.075;
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      buf[p] = GROUND[0] * gv;
      buf[p + 1] = GROUND[1] * gv;
      buf[p + 2] = GROUND[2] * gv;
    }
  }

  // ---- Decision axis: two curtains ----
  // Per column and curtain: the top edge, the edge slope factor, and the colours of its body and rim.
  // Left of the criterion a curtain shows its "no" outcome (noise: correct rejection, signal: miss),
  // right of it its "yes" outcome (noise: false alarm, signal: hit), each lit by that outcome's tally.
  const cc = S.col;
  for (let x = 0; x < W; x++) {
    const u = (x + 0.5 - CX) / SC, wR = sm(xc - 1.5, xc + 1.5, x + 0.5);
    for (let j = 0; j < 2; j++) {
      const mu = j ? dp / 2 : -dp / 2, hh = PK * exp(-0.5 * (u - mu) * (u - mu));
      const slope = (hh * abs(u - mu)) / SC, o = x * 12 + j * 6;
      cc[o] = YB - hh;
      cc[o + 1] = 1 / sqrt(1 + slope * slope);
      const L = j ? 1 : 3, R = j ? 0 : 2, lc = outCol[L], rc = outCol[R];
      const gL = gl[L], gR = gl[R];
      cc[o + 3] = (1 - wR) * lc[0] * gL + wR * rc[0] * gR;
      cc[o + 4] = (1 - wR) * lc[1] * gL + wR * rc[1] * gR;
      cc[o + 5] = (1 - wR) * lc[2] * gL + wR * rc[2] * gR;
    }
  }
  for (let x = 0; x < W; x++) {
    const wR = sm(xc - 1.5, xc + 1.5, x + 0.5);
    // rim colours: the outcome colour at full strength, scaled by the rim strength
    const o0 = x * 12, o1 = o0 + 6;
    const rcol = [0, 0, 0, 0, 0, 0];
    for (let j = 0; j < 2; j++) {
      const L = j ? 1 : 3, R = j ? 0 : 2, lc = outCol[L], rc = outCol[R];
      const mL = 0.4 + 0.6 * min(1, gl[L]), mR = 0.4 + 0.6 * min(1, gl[R]);
      for (let ch = 0; ch < 3; ch++) rcol[j * 3 + ch] = (1 - wR) * lc[ch] * mL + wR * rc[ch] * mR;
    }
    for (let y = 0; y <= YB + 1; y++) {
      const yc = y + 0.5, p = (y * W + x) * 3;
      let br = 0, bg = 0, bb = 0, ar = 0, ag = 0, ab = 0;
      for (let j = 0; j < 2; j++) {
        const o = j ? o1 : o0, dy = yc - cc[o], sd = dy * cc[o + 1];
        let body = 0, halo = 0;
        if (sd >= -0.5) {
          const cov = sd >= 0.5 ? 1 : sd + 0.5;
          body = (0.5 * exp(-dy / 15) + 0.14 + 0.16 * exp(-(YB - yc) / 5)) * cov;
          if (yc > YB + 1) body *= max(0, YB + 2 - yc);
        }
        const q = sd < 0 ? sd : sd * 0.8, rim = 0.85 * exp(-q * q * 0.692);
        if (sd < 0) halo = 0.2 * exp(sd / 3.2) + 0.06 * exp(sd / 12);
        const edge = rim + halo;
        // bodies combine by taking the stronger channel, so where the curtains overlap the colours mix to lilac instead of sinking to grey
        br = max(br, cc[o + 3] * body);
        bg = max(bg, cc[o + 4] * body);
        bb = max(bb, cc[o + 5] * body);
        ar += rcol[j * 3] * edge;
        ag += rcol[j * 3 + 1] * edge;
        ab += rcol[j * 3 + 2] * edge;
      }
      buf[p] += br + ar;
      buf[p + 1] += bg + ag;
      buf[p + 2] += bb + ab;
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

  // Landing flares, in the outcome's colour.
  for (const f of S.flash) {
    const col = outCol[f.o], q = f.a / 0.8, br = (f.o === 1 ? 0.7 : f.o === 3 ? 0.85 : 1.1) * (1 - q) * (1 - q);
    const sx = 1.6 + 3.5 * q, sup = 2 + 7 * (1 - q);
    const x0 = max(0, floor(f.x - 3 * sx)), x1 = min(W - 1, floor(f.x + 3 * sx));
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
  }

  // The criterion line: a bright two-LED core with a soft glow.
  {
    const x0 = max(0, floor(xc - 14)), x1 = min(W - 1, floor(xc + 14));
    for (let y = 0; y <= YB + 3; y++) {
      const fy = min(1, (y + 1) / 5) * (y > YB ? 0.6 : 1);
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - xc, a = (0.95 * exp(-(dx * dx) / 1.55) + 0.3 * exp(-abs(dx) / 3.2)) * fy;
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
    const x0 = max(0, floor(dot.x - 4)), x1 = min(W - 1, floor(dot.x + 4));
    for (let py = max(0, floor(y - 12)); py <= min(YB + 3, floor(y + 4)); py++) {
      const dy = py + 0.5 - y, w = dy < 0 ? exp(dy / 4.5) * 0.85 : exp(-(dy * dy) / 2.4);
      for (let px = x0; px <= x1; px++) {
        const dx = px + 0.5 - dot.x, a = exp(-(dx * dx) / 1.8) * w, p = (py * W + px) * 3;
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
      let pv = 0.05 + 0.1 * exp(-(e * e) / 2.4);
      const dist = sqrt(dmin[q]);
      // area under the arc: a mist that thickens toward the arc
      if (Y > colH[ix]) {
        pv += 0.05 + 0.2 * (dist < RR ? (1 - dist / RR) * (1 - dist / RR) : 0);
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
