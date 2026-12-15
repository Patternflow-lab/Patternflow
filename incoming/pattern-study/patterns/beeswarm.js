// ===== Patternflow pattern =====
// Title:   Beeswarm
// Family:  beeswarm
// Idea:    Five groups of about 36 data points lie one under another as beeswarm plots, every point a disc at its value pushed up or down just far enough to clear its neighbours, so each swarm's outline is its distribution, while the values drift and the groups slide, widen, split in two and lean.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the beeswarm plot (from memory: the R package beeswarm by Aron Eklund, about 2010, after the dot plots of Leland Wilkinson, 1999) over a violin plot (Jerry Hintze and Ray Nelson, 1998); simplified: the layout is a damped relaxation in y and not the package's sorted placement, and the data come from a two-mode Gaussian mixture with a lean, not from a real sample
// Round:   329
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.4..3, Size=0..1, Split=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the five group colours round the wheel together. At 0 the lanes run cyan, pink, green, violet and amber from the top over an indigo wash; the wash swings between teal and magenta and never goes brown.
// Knob 2: Speed. 0.4 to 3, opening at 2. How fast the values and the group shapes drift. At 2 a point wanders on two periods of 5 to 16.5 s and a group's centre, spread and shape on periods of 17 to 83 s; at 0.4 all of it takes five times as long, at 3 two thirds.
// Knob 3: Size. 0 to 1, opening at 0. The radius of a disc, 1.6 LED at 0 and 3.4 LED at 1. The number of discs falls as they grow, from 36 a group to about 10, the others fading out, so a swarm keeps fitting its lane.
// Knob 4: Split. -1 to 1, opening at 0.06. How far apart the two modes of each group stand, added to the group's own wandering. At -1 every group is one spindle, at 1 every group is two separate clumps, near 0 some are one and some two.
//
// The picture. Five lanes of 25.6 LED lie down the panel and the value axis runs across it, 2 to 62 LED.
// Every point of a group is a disc exactly at its value in x. In y it sits as near the lane's centre line
// as the other discs let it, so a group with one peak is a spindle, one with two a dumbbell and a leaning
// one a comet. Behind each swarm its density glows as a dim band in the group's hue, a pale bar 2 LED wide
// stands at the median, and a disc is lighter near the group's centre and deeper in its tails.
// The data. A group is a mixture of two Gaussians: the distance of the modes (0 to 5.5 mode widths), the
// share in each (0.23 to 0.77), their width ratio, a lean exp(k x) with k up to 0.42, a centre that
// travels 21 LED and a spread, each on two sines of its own (29 to 83 s and 17 to 47 s at Speed 2). The
// mixture's distribution function is inverted 65 times a frame into a table from a normal score to a
// place. A point is a fixed normal score plus two small sines of its own, read through its group's table,
// so the points move together when the group changes shape and one by one all the time.
// The spread is held wide enough for the peak to fit the lane's 25 LED and narrow enough for the tails to
// stay on the panel. Every 2 to 8 s two to four points leave the group most cramped for the spread it is
// after, fly pale to the roomiest one and join it, so a group holds about 20 to 50 points. Every 5 to 14 s a
// group sends three to five outliers into the empty stretch past a tail for 7 to 16 s.
// The layout. 180 times a second each disc is pulled to the centre line (0.9 per s) and each pair of one
// group that overlaps is pushed apart in y by 0.44 of the overlap; two dead level part by index. The
// spacing is 4 LED for 3.2 LED discs. A Gaussian kernel estimate on the 64 columns gives the height the
// swarm wants; where that passes the lane, or a disc stays pressed into a neighbour, the discs shrink, to 1.16 LED radius at most. A disc is drawn 0.09 s behind the relaxation, so a hop is a glide.
// Under it all 20 soft lobes, sigma 13 to 27 LED and each on clocks of its own, wash the panel to its corners.

const W = 64, H = 128, N = W * H;
const { floor, ceil, abs, exp, sqrt, sin, min, max, PI, pow, asin, tanh, random } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sst = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const OPEN = [0, 2, 0, 0.06];
const NG = 5, NP = 36, NT = NG * NP; // five groups of 36 points at the start
const LANE = H / NG, LH = 12.6; // lane pitch 25.6 LED, half-height a swarm may take
const AK = 1.0; // LED^2 a packed disc takes, over the square of its spacing
const PRE = 40, SETTLE = 5; // the opening is 40 s into the clocks, the last 5 of them run
const KP = 80, KS = 0.9, SUB = 1 / 180; // push and spring rates per second, relaxation step
const GH = [0.51, 0.91, 0.31, 0.71, 0.12]; // group hues at Hue 0, top lane first
// where each group's six clocks stand at the opening, in -0.7..0.7:
// centre, spread, mode distance, share, width ratio of the modes, skew
const START = [
  [-0.25, -0.1, -0.7, 0.0, 0.0, 0.1],
  [0.1, 0.5, 0.7, 0.05, 0.1, 0.0],
  [-0.45, 0.3, -0.6, 0.2, 0.0, 0.7],
  [0.3, 0.3, 0.45, 0.6, -0.4, -0.1],
  [0.4, 0.6, -0.2, -0.3, 0.5, -0.6],
];

// ---- the normal distribution as tables -----------------------------------------------------------
const PHI = new Float32Array(602); // Phi(x) at x = -6 + 0.02 i
for (let i = 0; i < 602; i++) {
  const x = (-6 + 0.02 * i) / sqrt(2), a = abs(x), t = 1 / (1 + 0.3275911 * a);
  const e = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * exp(-a * a);
  PHI[i] = 0.5 * (1 + (x < 0 ? -e : e));
}
const phi = (x) => {
  const u = (cl(x, -6, 5.99) + 6) * 50, i = u | 0;
  return PHI[i] + (PHI[i + 1] - PHI[i]) * (u - i);
};
const NZ = 65, ZLO = -3.2; // a group's shape is a table over z = -3.2..3.2 in steps of 0.1
const UK = new Float32Array(NZ);
for (let k = 0; k < NZ; k++) UK[k] = phi(ZLO + 0.1 * k);
const MF = 128, FT = new Float32Array(MF + 1);

const hsv = (h, s, v, out) => {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const c = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i];
  out[0] = c[0] * 255; out[1] = c[1] * 255; out[2] = c[2] * 255;
};
const NC = 33; // disc colours per group, from the left tail over the centre to the right tail
const DCOL = new Float32Array(NG * NC * 3), VCOL = new Float32Array(NG * 3), MCOL = new Float32Array(NG * 3);
let palHue = -1;
const tmp = [0, 0, 0];
function buildPalette(h) {
  palHue = h;
  for (let g = 0; g < NG; g++) {
    for (let k = 0; k < NC; k++) {
      const t = (k / (NC - 1)) * 2 - 1, a = abs(t);
      hsv(h + GH[g] + 0.045 * t, 0.46 + 0.36 * a, 1 - 0.24 * a, tmp);
      DCOL.set(tmp, (g * NC + k) * 3);
    }
    // the violin's tint, lifted where the hue is warm: a dim orange is brown on the panel
    const warm = max(0, Math.cos(TAU * (h + GH[g] - 0.1)));
    hsv(h + GH[g], 0.78 - 0.12 * warm, (1 + 0.5 * warm * warm) / 255, tmp);
    VCOL.set(tmp, g * 3);
    hsv(h + GH[g], 0.1, 1, tmp);
    MCOL.set(tmp, g * 3);
  }
}

function knobs(kv) {
  const k = (i) => (kv[i] === undefined ? OPEN[i] : +kv[i] || 0);
  const size = cl(k(2), 0, 1);
  const r0 = 1.6 + 1.8 * size, D0 = 2 * r0 + 0.8 + 0.4 * size; // radius, and the spacing with its gap of 0.8 to 1.2 LED
  return {
    hue: ((k(0) % 1) + 1) % 1, rate: cl(k(1), 0.4, 3) / 2, split: cl(k(3), -1, 1),
    r0, D0, x0: 0.4 + r0, xw: 63.2 - 2 * r0, f: pow(4 / D0, 1.85), area: AK * D0 * D0, bw: 1.2 + 1.1 * r0,
  };
}

const clock = (target) => ({
  w1: TAU / (29 + 54 * random()), w2: TAU / (17 + 30 * random()),
  ph: random() < 0.5 ? asin(target / 0.72) : PI - asin(target / 0.72),
});
const tick = (c, tau) => 0.72 * sin(c.w1 * (tau - PRE) + c.ph) + 0.28 * sin(c.w2 * (tau - PRE));

function newState(kn) {
  const F = () => new Float32Array(NT);
  const st = {
    t: 0, tau: (PRE - SETTLE) * kn.rate, jt: 6.5, ot: 9,
    z0: F(), wa: F(), w1: F(), p1: F(), w2: F(), p2: F(), keep: F(),
    x: F(), y: F(), yd: F(), xs: F(), al: F(), cs: F(), rs: F(), fl: F(), xo: F(), oa: F(), oe: F(), om: F(),
    rc: F(), rd: F(), sq: F(), ov: F(), grp: new Uint8Array(NT), tr: new Uint8Array(NT), jn: new Uint8Array(NT),
    list: new Int16Array(NG * NT), cnt: new Int16Array(NG), G: [], lobes: [],
  };
  for (let g = 0; g < NG; g++) {
    st.G.push({ ck: START[g].map(clock), T: new Float32Array(NZ), A: new Float32Array(W), c: 0.5, S: 0.15, pr: 1, rl: 0, rh: 0, med: 32, mh: 6, on: 0 });
    for (let r = 0; r < NP; r++) {
      const i = g * NP + r, u = (r + 0.2 + 0.6 * random()) / NP;
      let lo = -4, hi = 4;
      for (let b = 0; b < 30; b++) {
        const m = (lo + hi) / 2;
        if (phi(m) < u) lo = m; else hi = m;
      }
      st.z0[i] = lo;
      st.keep[i] = (r * 0.618034 + 0.31 * g) % 1; // any share of a group kept is spread evenly over its quantiles
      st.wa[i] = 0.22 + 0.22 * random();
      st.w1[i] = TAU / (5 + 6 * random()); st.w2[i] = TAU / (9 + 7.5 * random());
      st.p1[i] = TAU * random(); st.p2[i] = TAU * random();
      st.grp[i] = g;
      st.y[i] = (g + 0.5) * LANE + 2 * random() - 1;
      st.al[i] = st.cs[i] = cl((kn.f * 1.05 - st.keep[i]) / 0.05, 0, 1);
      st.rs[i] = 1;
    }
  }
  for (let k = 0; k < 20; k++) {
    st.lobes.push({
      sig: 13 + 14 * random(), lv: 0.5 + 0.5 * random(), hf: 0.2 * (random() - 0.5),
      wx: TAU / (31 + 57 * random()), wy: TAU / (37 + 71 * random()), wl: TAU / (17 + 41 * random()),
      px: TAU * random(), py: TAU * random(), pl: TAU * random(), ax: 30 + 16 * random(), ay: 60 + 26 * random(),
    });
  }
  return st;
}

// A group's shape: the table T takes a point's normal score z to its place in units of the group's spread.
function shape(G, tau, kn, nEff) {
  const ck = G.ck, T = G.T;
  const dl = 5.5 * sst(0.2, 1, 0.5 + 0.5 * tick(ck[2], tau) + 1.1 * kn.split); // distance of the modes in mode widths
  const p = 0.5 + 0.27 * tick(ck[3], tau);
  const a = exp(0.28 * tick(ck[4], tau)), b = 1 / a;
  const kap = 0.42 * tick(ck[5], tau);
  const mA = -dl * (1 - p), mB = dl * p, sd = sqrt(p * a * a + (1 - p) * b * b + p * (1 - p) * dl * dl);
  const lo = min(mA - 4 * a, mB - 4 * b), hi = max(mA + 4 * a, mB + 4 * b), step = (hi - lo) / MF;
  for (let j = 0; j <= MF; j++) {
    const x = lo + j * step;
    FT[j] = p * phi((x - mA) / a) + (1 - p) * phi((x - mB) / b);
  }
  // invert the mixture's distribution function at the 65 normal quantiles, then lean it by exp(kap x)
  const ka = abs(kap) < 0.02 ? (kap < 0 ? -0.02 : 0.02) : kap, km = exp(ka * ka / 2);
  let j = 0, pk = 0;
  for (let k = 0; k < NZ; k++) {
    const u = UK[k];
    while (j < MF - 1 && FT[j + 1] < u) j++;
    const den = FT[j + 1] - FT[j];
    const x = (lo + (j + (den > 1e-9 ? cl((u - FT[j]) / den, 0, 1) : 0.5)) * step) / sd;
    T[k] = (exp(ka * x) - km) / ka;
    if (k > 0) pk = max(pk, (u - UK[k - 1]) / max(1e-4, T[k] - T[k - 1]));
  }
  // the spread wanders, but never so tight that the peak outgrows the lane nor so wide that the tails leave the panel
  const tl = T[10], th = T[54];
  const need = (1.12 * nEff * pk * kn.area) / (2 * LH * kn.xw), fit = 0.92 / (th - tl);
  const sw = min(fit, 0.165 * exp(0.6 * tick(ck[1], tau)));
  G.pr = need / sw; // above 1 the group is fuller than the spread it is after can hold
  G.S = min(max(sw, need), fit);
  G.c = cl(0.5 + 0.18 * tick(ck[0], tau), 0.04 - G.S * tl, 0.96 - G.S * th);
  // the empty stretch past each tail, in spreads: where outliers go
  G.rl = max(0, (G.c + G.S * T[9] - 0.03) / G.S);
  G.rh = max(0, (0.97 - G.c - G.S * T[55]) / G.S);
}

const SORT = new Float32Array(NT);

function advance(st, kn, dt) {
  st.t += dt;
  st.tau += dt * kn.rate;
  const tau = st.tau, ev = dt * (0.4 + 0.6 * kn.rate);
  const { x, y, yd, xs, al, cs, rs, sq, ov, fl, xo, oa, oe, om, rc, rd, grp, tr, jn, list, cnt, G } = st;
  const e = (tc) => 1 - exp(-dt / tc);
  const eA = e(0.5), eC = e(0.3), eR = e(0.35), eO = e(0.45), eM = e(0.3);

  // now and then two to four points leave the group most cramped for its spread and join the roomiest
  st.jt -= ev;
  if (st.jt <= 0) {
    st.jt = 2.2 + 5.5 * random();
    let A = -1, B = -1, hiP = -1, loP = 1e9;
    for (let g = 0; g < NG; g++) {
      const n = G[g].on / (NP * kn.f), pr = G[g].pr + 0.5 * random();
      if (n > 0.55 && pr > hiP) { hiP = pr; A = g; }
      if (n < 1.45 && pr < loP) { loP = pr; B = g; }
    }
    if (A >= 0 && B >= 0 && A !== B) {
      let m = max(1, Math.round((2 + 2.5 * random()) * sqrt(kn.f)));
      for (let tries = 0; tries < 40 && m > 0; tries++) {
        const i = list[A * NT + ((random() * cnt[A]) | 0)];
        if (grp[i] !== A || al[i] < 0.9 || tr[i] || om[i] > 0) continue;
        grp[i] = B; tr[i] = 1; jn[i] = 1; fl[i] = 1; cs[i] = 0; xo[i] = x[i];
        m--;
      }
    }
  }
  // and a group throws three to five outliers into the empty stretch past one of its tails for 7 to 16 s
  st.ot -= ev;
  if (st.ot <= 0) {
    st.ot = 5 + 9 * random();
    const g = (random() * NG) | 0, Gg = G[g];
    const side = Gg.rh > Gg.rl ? 1 : -1;
    let m = max(Gg.rh, Gg.rl) < 0.12 ? 0 : max(1, Math.round((3 + 2 * random()) * sqrt(kn.f)));
    for (let tries = 0; tries < 40 && m > 0; tries++) {
      const i = list[g * NT + ((random() * cnt[g]) | 0)];
      if (grp[i] !== g || al[i] < 0.9 || tr[i] || om[i] > 0) continue;
      oe[i] = side * (0.2 + 0.75 * random()); om[i] = 7 + 9 * random();
      m--;
    }
  }

  cnt.fill(0);
  for (let g = 0; g < NG; g++) G[g].on = 0;
  for (let i = 0; i < NT; i++) {
    const g = grp[i];
    al[i] += (cl((kn.f * 1.05 - st.keep[i]) / 0.05, 0, 1) - al[i]) * eA;
    cs[i] += ((tr[i] ? 0 : al[i]) - cs[i]) * eC;
    list[g * NT + cnt[g]++] = i;
    if (!tr[i]) G[g].on += al[i];
  }
  for (let g = 0; g < NG; g++) shape(G[g], tau, kn, G[g].on);

  // every point's value: its own wandering normal score through its group's table
  for (let i = 0; i < NT; i++) {
    const Gg = G[grp[i]], T = Gg.T;
    const z = cl(st.z0[i] + st.wa[i] * (sin(st.w1[i] * tau + st.p1[i]) + sin(st.w2[i] * tau + st.p2[i])), -3.19, 3.19);
    const u = (z - ZLO) * 10, k = u | 0;
    let s = T[k] + (T[k + 1] - T[k]) * (u - k);
    if (om[i] > 0) om[i] -= ev;
    oa[i] += ((om[i] > 0 ? 1 : 0) - oa[i]) * eO;
    if (oa[i] > 0.001) s += oa[i] * ((oe[i] > 0 ? T[55] + oe[i] * Gg.rh : T[9] + oe[i] * Gg.rl) - s);
    xs[i] = s;
    let d = Gg.c + Gg.S * s - 0.5;
    const ad = abs(d);
    if (ad > 0.44) d = (d < 0 ? -1 : 1) * (0.44 + 0.055 * tanh((ad - 0.44) / 0.055));
    const xn = kn.x0 + kn.xw * (0.5 + d);
    if (jn[i]) { jn[i] = 0; xo[i] -= xn; }
    xo[i] *= exp(-3.2 * dt);
    x[i] = xn + xo[i];
  }

  // the height each swarm wants at each of the 64 columns: a Gaussian kernel estimate, in LED
  const kb = 1 / (2 * kn.bw * kn.bw), kw = kn.area / (kn.bw * sqrt(TAU)), reach = ceil(3 * kn.bw);
  for (let g = 0; g < NG; g++) G[g].A.fill(0);
  for (let i = 0; i < NT; i++) {
    if (cs[i] < 0.02) continue;
    const A = G[grp[i]].A, c0 = floor(x[i]), wgt = cs[i] * kw;
    for (let c = max(0, c0 - reach), c1 = min(W - 1, c0 + reach); c <= c1; c++) {
      const d = c + 0.5 - x[i];
      A[c] += wgt * exp(-d * d * kb);
    }
  }
  // where the swarm would outgrow its lane the discs shrink, down to 0.78 of their spacing
  for (let i = 0; i < NT; i++) {
    const need = G[grp[i]].A[cl(floor(x[i]), 0, W - 1)];
    // and a disc still within 0.69 of the spacing of a neighbour after the pushes gives way further
    sq[i] = cl(sq[i] + (ov[i] > 0 ? 4 * ov[i] : -sq[i]) * dt, 0, 0.22);
    ov[i] = 0;
    rs[i] += (cl(sqrt((2 * LH) / (1.15 * need + 0.01)), 0.78, 1) - rs[i]) * eR;
    const r = max(0.78, rs[i] - sq[i]);
    rc[i] = 0.5 * kn.D0 * r * cs[i];
    rd[i] = kn.r0 - 0.5 * kn.D0 * (1 - r);
    if (tr[i]) {
      const cy = (grp[i] + 0.5) * LANE;
      y[i] += (cy - y[i]) * (1 - exp(-3.4 * dt));
      if (abs(y[i] - cy) < LH - rd[i]) tr[i] = 0;
    } else fl[i] *= exp(-dt / 0.7);
  }

  // the relaxation: a spring to the lane's centre line and a push in y out of every overlap
  const steps = cl(Math.round(dt / SUB), 1, 8), h = dt / steps;
  const kp = min(0.45, KP * h) * 0.5, ks = 1 - exp(-KS * h);
  for (let s = 0; s < steps; s++) {
    for (let g = 0; g < NG; g++) {
      const n = cnt[g], o = g * NT, cy = (g + 0.5) * LANE;
      for (let a = 0; a < n; a++) {
        const i = list[o + a], xi = x[i], ri = rc[i];
        if (tr[i] || ri < 0.05) continue;
        for (let b = a + 1; b < n; b++) {
          const j = list[o + b], D = ri + rc[j], dx = xi - x[j];
          if (dx >= D || dx <= -D || tr[j] || rc[j] < 0.05) continue;
          const q = 1 - (dx * dx) / (D * D), hr = D * sqrt(q * sqrt(q)), dy = y[i] - y[j], ady = abs(dy);
          if (ady >= hr) continue;
          // two discs dead level part by index, the lower index upward
          const ol = hr - ady, mv = ol * kp * (ady < 1e-4 ? -1 : dy > 0 ? 1 : -1);
          const d2 = (dx * dx + dy * dy) / (0.47 * D * D);
          if (d2 < 1 && s === steps - 1) { ov[i] = max(ov[i], 1 - d2); ov[j] = max(ov[j], 1 - d2); }
          y[i] += mv; y[j] -= mv;
        }
      }
      for (let a = 0; a < n; a++) {
        const i = list[o + a];
        if (tr[i]) continue;
        const lim = LH - rd[i];
        y[i] = cl(y[i] + (cy - y[i]) * ks, cy - lim, cy + lim);
      }
    }
  }

  // a disc is drawn 0.09 s behind its place in the relaxation, so a hop over a neighbour is a glide
  const eY = st.t <= dt ? 1 : e(0.09);
  for (let i = 0; i < NT; i++) yd[i] += (y[i] - yd[i]) * eY;

  // the median of each group and the swarm's height there
  for (let g = 0; g < NG; g++) {
    let m = 0;
    for (let a = 0; a < cnt[g]; a++) {
      const i = list[g * NT + a];
      if (al[i] > 0.5 && !tr[i]) SORT[m++] = x[i];
    }
    if (!m) continue;
    const v = SORT.subarray(0, m).sort(), md = (v[(m - 1) >> 1] + v[m >> 1]) / 2, Gg = G[g];
    const hh = cl(0.5 * Gg.A[cl(floor(md), 0, W - 1)] + 0.5 * kn.r0 + 2, 4, LH + 0.5);
    if (st.t <= dt) { Gg.med = md; Gg.mh = hh; }
    Gg.med += (md - Gg.med) * eM;
    Gg.mh += (hh - Gg.mh) * eM;
  }
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kn = knobs((input && input.knobValues) || OPEN);
  if (!params.st) {
    // the first update builds the swarm for these knobs and lets it settle for 5 s
    params.st = newState(kn);
    for (let s = 0; s < SETTLE * 30; s++) advance(params.st, kn, 1 / 30);
  }
  params.st.kn = kn;
  if (abs(kn.hue - palHue) > 0.0005) buildPalette(kn.hue);
  let left = cl(dt || 0, 0, 0.1);
  while (left > 1e-6) {
    const d = min(left, 0.04);
    advance(params.st, kn, d);
    left -= d;
  }
}

// ---- drawing ----------------------------------------------------------------------------------------
const R8 = new Float32Array(N), G8 = new Float32Array(N), B8 = new Float32Array(N);
const FX = 17, FY = 33;
const FR = new Float32Array(FX * FY), FG = new Float32Array(FX * FY), FB = new Float32Array(FX * FY);

function drawWash(st) {
  FR.fill(0); FG.fill(0); FB.fill(0);
  const t = 0.6 * st.t + 0.4 * st.tau, wh = 0.66 + 0.2 * sin(TAU * palHue); // the wash stays between teal and magenta
  for (const L of st.lobes) {
    const cx = 32 + L.ax * sin(L.wx * t + L.px), cy = 64 + L.ay * sin(L.wy * t + L.py);
    hsv(wh + L.hf, 0.72, 1 / 255, tmp);
    const k = 1 / (2 * L.sig * L.sig), amp = 36 * L.lv * (0.6 + 0.4 * sin(L.wl * t + L.pl));
    const x0 = max(0, floor((cx - 3 * L.sig) / 4)), x1 = min(FX - 1, ceil((cx + 3 * L.sig) / 4));
    const y0 = max(0, floor((cy - 3 * L.sig) / 4)), y1 = min(FY - 1, ceil((cy + 3 * L.sig) / 4));
    for (let yy = y0; yy <= y1; yy++) {
      const dy = yy * 4 - cy;
      for (let xx = x0; xx <= x1; xx++) {
        const dx = xx * 4 - cx, w = amp * exp(-(dx * dx + dy * dy) * k), i = yy * FX + xx;
        FR[i] += tmp[0] * w; FG[i] += tmp[1] * w; FB[i] += tmp[2] * w;
      }
    }
  }
  hsv(wh, 0.72, 32 / 255, tmp);
  for (let i = 0; i < FX * FY; i++) {
    FR[i] = tmp[0] + 58 * (1 - exp(-FR[i] / 58));
    FG[i] = tmp[1] + 58 * (1 - exp(-FG[i] / 58));
    FB[i] = tmp[2] + 58 * (1 - exp(-FB[i] / 58));
  }
  for (let yy = 0; yy < H; yy++) {
    const u = (yy + 0.5) / 4 - 0.5, iy = cl(floor(u), 0, FY - 2), fy = cl(u - iy, 0, 1);
    for (let xx = 0; xx < W; xx++) {
      const v = (xx + 0.5) / 4 - 0.5, ix = cl(floor(v), 0, FX - 2), fx = cl(v - ix, 0, 1);
      const a = iy * FX + ix, b = a + 1, c = a + FX, d = c + 1;
      const w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy), w2 = (1 - fx) * fy, w3 = fx * fy, p = yy * W + xx;
      R8[p] = FR[a] * w0 + FR[b] * w1 + FR[c] * w2 + FR[d] * w3;
      G8[p] = FG[a] * w0 + FG[b] * w1 + FG[c] * w2 + FG[d] * w3;
      B8[p] = FB[a] * w0 + FB[b] * w1 + FB[c] * w2 + FB[d] * w3;
    }
  }
}

function drawDisc(cx, cy, r, a, cr, cg, cb) {
  const R = r + 0.5, R2 = R * R, ir = 1 / (r * r);
  const x0 = max(0, floor(cx - R)), x1 = min(W - 1, floor(cx + R)), y0 = max(0, floor(cy - R)), y1 = min(H - 1, floor(cy + R));
  for (let py = y0; py <= y1; py++) {
    const dy = py + 0.5 - cy;
    for (let px = x0; px <= x1; px++) {
      const dx = px + 0.5 - cx, d2 = dx * dx + dy * dy;
      if (d2 >= R2) continue;
      // a paler core and a deeper rim, so touching discs still read as two
      const cov = min(1, R - sqrt(d2)) * a, q = max(0, 1 - d2 * ir), m = 0.2 * q, sh = (0.84 + 0.16 * q) * (1 - m), p = py * W + px;
      R8[p] += (cr * sh + 255 * m - R8[p]) * cov;
      G8[p] += (cg * sh + 255 * m - G8[p]) * cov;
      B8[p] += (cb * sh + 255 * m - B8[p]) * cov;
    }
  }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: OPEN }, params);
  const st = params.st, kn = st.kn;
  drawWash(st);
  // the violins: a soft band per lane whose half-height follows the density, and a faint axis under it
  for (let g = 0; g < NG; g++) {
    const A = st.G[g].A, cy = (g + 0.5) * LANE, vr = VCOL[g * 3], vg = VCOL[g * 3 + 1], vb = VCOL[g * 3 + 2];
    for (let yy = max(0, floor(cy - LH - 2)), y1 = min(H - 1, ceil(cy + LH + 1)); yy <= y1; yy++) {
      const ady = abs(yy + 0.5 - cy);
      for (let xx = 0; xx < W; xx++) {
        let w = (min(LH + 0.6, 0.5 * A[xx] + 1.6) - ady) / 3.4 + 0.5;
        if (w <= 0) continue;
        w = w >= 1 ? 1 : w * w * (3 - 2 * w);
        const lv = (40 + 34 * min(1, A[xx] / (1.5 * LH))) * w, p = yy * W + xx, k = 1 - 0.7 * w;
        R8[p] = R8[p] * k + vr * lv; G8[p] = G8[p] * k + vg * lv; B8[p] = B8[p] * k + vb * lv;
      }
    }
  }
  // the discs, the ones in flight between lanes last
  const { x, yd, xs, al, rd, fl, grp, tr } = st;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < NT; i++) {
      if (al[i] < 0.02 || tr[i] !== pass) continue;
      const c = (grp[i] * NC + Math.round((cl(xs[i] / 2.4, -1, 1) + 1) * 0.5 * (NC - 1))) * 3, f = min(1, fl[i]) * 0.85;
      drawDisc(x[i], yd[i], rd[i] * (0.55 + 0.45 * al[i]) * (1 + 0.2 * f), al[i],
        DCOL[c] + (255 - DCOL[c]) * f, DCOL[c + 1] + (250 - DCOL[c + 1]) * f, DCOL[c + 2] + (236 - DCOL[c + 2]) * f);
    }
  }
  // the median bars, 2 LED wide
  for (let g = 0; g < NG; g++) {
    const Gg = st.G[g], cy = (g + 0.5) * LANE, mr = MCOL[g * 3], mg = MCOL[g * 3 + 1], mb = MCOL[g * 3 + 2];
    for (let yy = max(0, floor(cy - Gg.mh - 1)), y1 = min(H - 1, ceil(cy + Gg.mh)); yy <= y1; yy++) {
      const wy = cl(Gg.mh + 0.5 - abs(yy + 0.5 - cy), 0, 1);
      for (let xx = max(0, floor(Gg.med - 1.5)), x1 = min(W - 1, floor(Gg.med + 1.5)); xx <= x1; xx++) {
        const w = cl(1.5 - abs(xx + 0.5 - Gg.med), 0, 1) * wy * 0.92, p = yy * W + xx;
        R8[p] += (mr - R8[p]) * w; G8[p] += (mg - G8[p]) * w; B8[p] += (mb - B8[p]) * w;
      }
    }
  }
  for (let i = 0; i < N; i++) {
    let r = R8[i], g = G8[i], b = B8[i];
    const mx = max(r, g, b);
    if (mx > 225) {
      const k = (225 + 30 * (1 - exp(-(mx - 225) / 30))) / mx;
      r *= k; g *= k; b *= k;
    }
    display.setPixel(i % W, (i / W) | 0, r | 0, g | 0, b | 0);
  }
}
