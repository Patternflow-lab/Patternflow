// ===== Patternflow pattern =====
// Title:   Rimstone Dams
// Family:  rimstone
// Idea:    A hot-spring hillside seen from above, where a thin sheet of carbonate water builds curved cream-white travertine dams across the slope, each holding a pool behind its lip, and the dams creep, merge, breach and start anew without end.
// Author:  patternflow-lab
// Date:    2026-11-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: rimstone dams (gours) of travertine terraces, which grow where CO2 leaves a thin fast sheet at a lip and settle at a spacing of pool depth over slope (Hammer, Dysthe and Jamtveit, 2007; Goldenfeld, Chan and Veysey, 2006; both from memory, no formulas taken), pools by depression filling in sweeps (after Planchon and Darboux, year left out) and a weir law for the head over a lip; pattern round 281
// Round:   281
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Slope=0.4..3, Flow=-1..1, Supersaturation=-1..1
//
// Knob 1: Hue. Turns the whole palette once round: pale aqua shore, teal and navy deep water, cream lips, ochre and rust stains at 0; violet pools at 0.25, red at 0.5, lime green at 0.75.
// Knob 2: Slope. 0.4 to 3, opening at 2. The ground steepens at once and the dams close up: the spacing between lips aims at 14.5 rows at 0.4, 11 at the opening and 9 at 3, and a pool is as long as its depth over the slope, so at 0.4 there are few long deep pools (78% of the panel is water, 3.2 deep on average, at 8 s) and at 3 many short ones (52%, 2.1 deep). Pools change length at once, then dams merge or start anew to match.
// Knob 3: Flow. -1 to 1, opening at 0. The water supply is 2 to the power of the knob, 0.5 to 2. The sheet over the lowest point of a lip is 0.45 times supply to the 2/3 deep (weir law), 0.28 at -1, 0.45 at 0 and 0.71 at 1: the higher it is the wider and paler the dim sheet over lips and ledges and the faster its glints run. Growth goes as supply to the 1/2, so pools stand deeper (2.5 on average at -1, 3.0 at 0, 2.9 at 1), and a surge of 1.5 to 2.3 times the supply now and then cuts the lowest notch of a lip and lets the pool above drain.
// Knob 4: Supersaturation. -1 to 1, opening at 0.06. How much calcite each degassing sheet leaves: growth rate is 2 to the power of the knob, and a rim stops growing once the pool behind it is 2.6 times 2 to the half of the knob deep, 1.8 at -1 and 3.7 at 1. At -1 the pools are shallow (1.4 deep, 36% of the panel) with wide cream and ochre ledges; at 1 rims stand tall over deep dark pools (3.9 deep, 75%) and the water goes milky, a fifth mixed to pale aqua.
//
// The model. A grid of 64 by 174 cells (the panel's 128 rows with 36 rows of hillside above and 18 below) holds the height b of the calcite on ground that falls by a slope S per row. The slope is steeper in some stretches than others and the stretches drift down the hillside. Every 0.6 model seconds, 36 model seconds to each second on the panel (the spring is shown in time-lapse):
// 1. Pools. Every hollow fills to the lowest point of its rim (by sweeps; the bottom row drains), so a pool is level, spills at its lowest rim point and is as long as its depth over S.
// 2. Sheet. Water enters across the top row and runs down row by row. A cell is wet where the sheet surface above it is higher than its ground; over the lowest point of a rim the sheet is the head h0 deep, thinner over the higher parts of the crest, which stand dry. The flux there goes as (thickness / h0) to the 3/2 and spreads sideways as it falls.
// 3. Supersaturation is carried down with the sheet, loses a little to it and more to a deep pool, and is renewed 2% a row.
// 4. Growth. Calcite is laid at the degassing rate: full on a wet rim and its face, 8% on dry cells, 0.3 / (1 + depth / 3) of it on a pool floor, and deep hollows fill faster. A rim is throttled as the pool just above it nears a depth D* (set by hand, with Supersaturation). Growth is blurred a cell and its long-wave part taken away so the hillside keeps its shape, the long waves of the surface relax slowly, and the water smooths a dam sideways a little.
// 5. Weather. The supply breathes on two slow clocks (11 and 19 s), pulses 52 and 83 rows long run down the hillside at 5.5 and 3.4 rows a second and swing the head over the lips by up to 55%, and every 25 s on average a surge comes down; while the head is over 1.35 times its usual the lowest notch of a lip is cut, which drains the pool above. Now and then a seed ledge starts where the water is shallow or the sheet thin. Biofilm (the stain) takes to dry and splashed calcite and is buried by new growth.
// Drawn, not modelled: the bow of the contours (the model's dams are straight; the picture reads each row along a slowly shifting parabola), the light from the top left, ripples, glints on the sheet, three long waves of sun and shade over the whole panel (31, 43 and 20 s), and the colours.

const W = 64, H = 128, TOP = 36, BOT = 18, NY = H + TOP + BOT, N = W * NY;
const { floor, ceil, sqrt, exp, sin, cos, min, max, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const F32 = (n) => new Float32Array(n);
const MS = 36;     // model seconds per panel second: the spring is shown in time-lapse
const HDT = 0.6;   // model seconds per hydrology step

function hsv(h, s, v, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  o[0] = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  o[1] = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  o[2] = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

// smooth lattice noise over the model grid, about +-1
function noiseField(cx, cy) {
  const gx = ceil(W / cx) + 3, gy = ceil(NY / cy) + 3;
  const g = F32(gx * gy);
  for (let i = 0; i < g.length; i++) g[i] = Math.random() * 2 - 1;
  const o = F32(N);
  for (let y = 0; y < NY; y++) {
    const v = y / cy, j = floor(v), fv = v - j, sv = fv * fv * (3 - 2 * fv);
    for (let x = 0; x < W; x++) {
      const u = x / cx, i = floor(u), fu = u - i, su = fu * fu * (3 - 2 * fu);
      const a = g[j * gx + i] + (g[j * gx + i + 1] - g[j * gx + i]) * su;
      const c = g[(j + 1) * gx + i] + (g[(j + 1) * gx + i + 1] - g[(j + 1) * gx + i]) * su;
      o[y * W + x] = a + (c - a) * sv;
    }
  }
  return o;
}

// separable [1 2 1]/4 blur, n passes, edge replicate
function blur(src, dst, tmp, n) {
  let a = src;
  for (let p = 0; p < n; p++) {
    for (let y = 0; y < NY; y++) {
      const o = y * W;
      for (let x = 0; x < W; x++) {
        const l = a[o + (x > 0 ? x - 1 : 0)], r = a[o + (x < W - 1 ? x + 1 : W - 1)];
        tmp[o + x] = (l + 2 * a[o + x] + r) * 0.25;
      }
    }
    for (let y = 0; y < NY; y++) {
      const o = y * W, u = (y > 0 ? y - 1 : 0) * W, d = (y < NY - 1 ? y + 1 : NY - 1) * W;
      for (let x = 0; x < W; x++) dst[o + x] = (tmp[u + x] + 2 * tmp[o + x] + tmp[d + x]) * 0.25;
    }
    a = dst;
  }
}

// running mean along a line (a box), and its two-pass triangle form, which never goes negative in frequency
function boxLine(src, dst, n, r) {
  let acc = 0, lo = 0, hi = -1;
  for (let i = 0; i < n; i++) {
    const a = i - r < 0 ? 0 : i - r, c = i + r > n - 1 ? n - 1 : i + r;
    while (hi < c) acc += src[++hi];
    while (lo < a) acc -= src[lo++];
    dst[i] = acc / (c - a + 1);
  }
}
const LC = F32(NY), LT = F32(NY);
function triLine(v, n, r) { boxLine(v, LT, n, r); boxLine(LT, v, n, r); }
function triField(src, dst, tmp, ry, rx) {
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < NY; y++) LC[y] = src[y * W + x];
    triLine(LC, NY, ry);
    for (let y = 0; y < NY; y++) tmp[y * W + x] = LC[y];
  }
  for (let y = 0; y < NY; y++) {
    for (let x = 0; x < W; x++) LC[x] = tmp[y * W + x];
    triLine(LC, W, rx);
    for (let x = 0; x < W; x++) dst[y * W + x] = LC[x];
  }
}

export function setup(params) {
  for (let i = 0; i < 4; i++) Math.random();
  const S = {
    b: F32(N), z: F32(N), Wl: F32(N), te: F32(N), fm: F32(N), sg: F32(N), G: F32(N), st: F32(N),
    zy: F32(NY), h0y: F32(NY), tmp: F32(N), tmp2: F32(N), dev: F32(N), dup: F32(N), sf: F32(N), hs: F32(N),
    gx: F32(N), gy: F32(N), dd: F32(N), lp: F32(N), sts: F32(N), rock: F32(N), bn1: null, bn2: null, bnt: F32(N), rim: new Uint8Array(N),
    ry: F32(NY), cm: F32(W), rx: F32(W),
    t: 0, acc: 0, pt: 0, k: null, first: true, sweeps: 0, sv: 0,
    ph: [], wph: [],
  };
  for (let i = 0; i < 4; i++) S.ph.push(TAU * Math.random());
  for (let i = 0; i < 6; i++) S.wph.push(TAU * Math.random());
  const r1 = noiseField(9, 9), r2 = noiseField(4, 4);
  S.bn1 = noiseField(12, 7); S.bn2 = noiseField(7, 12);
  for (let y = 0; y < NY; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      S.rock[i] = 0.05 * r1[i] + 0.025 * r2[i];
    }
  params.s = S;
}

// level fill: the pool level of every cell, spilling over the lowest point of its rim; the bottom row drains
function fill(S) {
  const { z, Wl } = S;
  Wl.fill(1e9);
  for (let x = 0; x < W; x++) Wl[(NY - 1) * W + x] = z[(NY - 1) * W + x];
  let sweeps = 0, changed = true;
  while (changed && sweeps < 60) {
    changed = false;
    sweeps++;
    const dir = sweeps & 1;
    for (let yy = 0; yy < NY; yy++) {
      const y = dir ? yy : NY - 1 - yy;
      const o = y * W;
      for (let xx = 0; xx < W; xx++) {
        const x = (sweeps & 2) ? W - 1 - xx : xx;
        const i = o + x;
        const c = Wl[i], zi = z[i];
        if (c <= zi) continue;
        let m = 1e9;
        if (y > 0 && Wl[i - W] < m) m = Wl[i - W];
        if (y < NY - 1 && Wl[i + W] < m) m = Wl[i + W];
        if (x > 0 && Wl[i - 1] < m) m = Wl[i - 1];
        if (x < W - 1 && Wl[i + 1] < m) m = Wl[i + 1];
        const v = m > zi ? m : zi;
        if (v < c) { Wl[i] = v; changed = true; }
      }
    }
  }
  if (changed) for (let i = 0; i < N; i++) if (Wl[i] > 1e8) Wl[i] = z[i];
  S.sweeps = sweeps;
}

// a dam lies across the slope: a rim of height hd, a broad apron under the pool and a steep face
function plantRow(S, y0, hd) {
  const { b, bn1 } = S;
  const wy = floor(cl(y0, 0, NY - 1));
  for (let x = 0; x < W; x++) {
    const yc = y0 + 1.4 * bn1[wy * W + x];
    for (let y = max(0, floor(yc - 7)); y <= min(NY - 1, floor(yc + 5)); y++) {
      const dy = y - yc;
      const w = dy < 0 ? exp(-(dy * dy) / (2.4 * 2.4)) : exp(-(dy * dy) / (1.1 * 1.1));
      const v = hd * w * (0.9 + 0.1 * bn1[y * W + x]);
      if (v > b[y * W + x]) b[y * W + x] = v;
    }
  }
}

function plantDams(S, P) {
  let y0 = -4 + Math.random() * P.spacing;
  while (y0 < NY + 6) {
    plantRow(S, y0, P.dstar * (0.6 + 0.4 * Math.random()));
    y0 += P.spacing * (0.55 + 1.1 * Math.random());
  }
}

function params(k) {
  const q = pow(2, k[2]), sp = 14.5 - 5.5 * (k[1] - 0.4) / 2.6;
  return {
    slope: 4.8 / sp, spacing: sp, dstar: 2.6 * pow(2, 0.5 * k[3]),
    h0: 0.45 * pow(q, 2 / 3), q,
    A: 0.06 * pow(2, k[3]) * pow(q, 0.5), ds: 3,
    kf: 0.004, kp: 0.003, rs: 0.02, kst: 0.024, kb: 1.0,
    thE: 1.35, er: 0.02, relax: 0.05, dx: 0.15,
    surge: 1, breath: 1, bt: 1, seed: 1 / (14 * MS),
  };
}

// pulses of water travel down the hillside, 52 and 83 rows long, at 5.5 and 3.4 rows a second
function pulse(y, tp, ph) {
  return 0.6 * sin(TAU * (y - 5.5 * tp) / 52 + ph[2]) + 0.4 * sin(TAU * (y - 3.4 * tp) / 83 + ph[3]);
}

function hydro(S, tm, P) {
  const { b, z, Wl, te, fm, sg, G, st, zy, tmp, tmp2, dev, rock, bnt, sf, hs, rim, dup, h0y } = S;
  const sl = P.slope, Dc = P.dstar;
  S.t += tm;
  const t = S.t, ph = S.ph;
  // the supply breathes on slow clocks and now and then a surge comes down
  if (P.surge && Math.random() < tm / (25 * MS)) S.sv += 0.5 + 0.8 * Math.random();
  S.sv *= exp(-tm / (6 * MS));
  const fl = 1 + S.sv + P.breath * (0.16 * sin(TAU * t / (11 * MS) + ph[0]) + 0.1 * sin(TAU * t / (19 * MS) + ph[1]));
  const h0 = P.h0 * pow(fl > 0.3 ? fl : 0.3, 2 / 3);
  S.h0 = h0;
  for (let y = 0; y < NY; y++) { const f2 = fl * (1 + 0.55 * pulse(y, t / MS, ph)); h0y[y] = P.h0 * pow(f2 > 0.3 ? f2 : 0.3, 2 / 3); }
  const c1 = P.bt ? cos(TAU * t / (41 * MS) + ph[2]) : 1, c2 = P.bt ? sin(TAU * t / (67 * MS) + ph[3]) : 0;
  // the hillside is steeper in some stretches than in others, and the stretches slowly move
  let zacc = 0;
  for (let y = 0; y < NY; y++) {
    zy[y] = -zacc;
    zacc += 1 + 0.42 * sin(y / 23 + ph[0] + t / (5.4 * MS)) + 0.26 * sin(y / 9.7 + ph[1] - t / (3.4 * MS));
  }
  for (let i = 0; i < N; i++) { const y = (i / W) | 0; dev[i] = b[i] + rock[i]; z[i] = sl * zy[y] + dev[i]; bnt[i] = S.bn1[i] * c1 + S.bn2[i] * c2; }
  fill(S);
  blur(dev, tmp2, tmp, 2);
  for (let i = 0; i < N; i++) hs[i] = sl * zy[(i / W) | 0] + tmp2[i];
  // the sheet runs down the slope row by row: its surface level, flux, thickness and supersaturation
  for (let x = 0; x < W; x++) { fm[x] = 1; sg[x] = 0.7; dup[x] = 0.8 * Dc; sf[x] = z[x] + h0; te[x] = h0; rim[x] = 0; }
  for (let y = 1; y < NY; y++) {
    const o = y * W, u = o - W, h0 = h0y[y];
    for (let x = 0; x < W; x++) {
      const xl = x > 0 ? x - 1 : 0, xr = x < W - 1 ? x + 1 : W - 1;
      const i = o + x;
      const fs = 0.25 * fm[u + xl] + 0.5 * fm[u + x] + 0.25 * fm[u + xr];
      const ss = 0.2 * sg[u + xl] + 0.6 * sg[u + x] + 0.2 * sg[u + xr];
      let su = -1e9;
      if (fm[u + x] > 0.04 && sf[u + x] > su) su = sf[u + x];
      if (fm[u + xl] > 0.04 && sf[u + xl] > su) su = sf[u + xl];
      if (fm[u + xr] > 0.04 && sf[u + xr] > su) su = sf[u + xr];
      const du = Wl[u + x] - z[u + x], dl = Wl[u + xl] - z[u + xl], dr = Wl[u + xr] - z[u + xr];
      let dm = dup[u + x] * 0.85;
      if (du > dm) dm = du;
      if (dl * 0.9 > dm) dm = dl * 0.9;
      if (dr * 0.9 > dm) dm = dr * 0.9;
      dup[i] = dm;
      const d = Wl[i] - z[i];
      let f, dep, th, s1, rm = 0;
      if (d > 0.03) { f = 1; dep = P.kf + P.kp * d; th = d + h0; s1 = Wl[i] + h0; }
      else {
        th = su - z[i];
        if (th > h0) th = h0;
        if (th > 0) {
          f = fs * 0.97;
          if (du > 0.03 || dl > 0.03 || dr > 0.03) { const r = th >= h0 ? 1 : th / h0; f = r * sqrt(r); rm = 1; }
          s1 = z[i] + th; dep = P.kf * f;
        } else { th = 0; f = 0; dep = 0; s1 = -1e9; }
      }
      fm[i] = f; sf[i] = s1; te[i] = th; rim[i] = rm;
      const q1 = ss * exp(-dep); sg[i] = q1 + (1 - q1) * P.rs;
    }
  }
  // growth: degassing of the sheet, so the wet rim and its face grow at the full rate and a deep pool floor at a fraction of it
  const xs = h0 / P.h0 - P.thE, ero = xs > 0 ? P.er * xs : 0;
  for (let i = 0; i < N; i++) {
    const d = Wl[i] - z[i];
    let g;
    if (d > 0.03) g = 0.3 / (1 + d / P.ds) + 0.25 * sm(1.2 * Dc, 2.6 * Dc, d);
    else {
      g = (0.08 + 0.92 * fm[i]) * (1 - 0.96 * sm(0.45 * Dc, 1.05 * Dc, dup[i]));
      const r = te[i] / h0y[(i / W) | 0]; if (r < 1 && r > 0) g *= 0.5 + 0.5 * r;
    }
    let v = P.A * sg[i] * g * (1 + 0.45 * bnt[i]);
    if (rim[i] && ero > 0) v -= ero * fm[i] * fm[i];
    tmp[i] = v;
  }
  blur(tmp, G, tmp2, 1);
  // the hillside as a whole keeps its shape: only what is finer than about 30 rows down and 32 across grows
  const ry = S.ry, rx = S.rx;
  rx.fill(0);
  for (let y = 0; y < NY; y++) {
    let m = 0;
    for (let x = 0; x < W; x++) { const g = G[y * W + x]; m += g; rx[x] += g; }
    ry[y] = m / W;
  }
  let mr = 0; for (let y = 0; y < NY; y++) mr += ry[y]; mr /= NY;
  for (let x = 0; x < W; x++) rx[x] /= NY;
  triLine(ry, NY, 7);
  triLine(rx, W, 8);
  for (let y = 0; y < NY; y++) {
    const l = ry[y] - mr;
    for (let x = 0; x < W; x++) b[y * W + x] += (G[y * W + x] - l - (rx[x] - mr)) * tm;
  }
  // what the dams do not hold is let go: the long waves of the surface relax back to the hillside's own shape
  triField(b, tmp2, tmp, 7, 8);
  const k = 1 - exp(-P.relax * tm);
  for (let i = 0; i < N; i++) b[i] -= tmp2[i] * k;
  // the water ties a dam together along its length
  const c = P.dx * tm;
  for (let y = 0; y < NY; y++) {
    const o = y * W;
    for (let x = 0; x < W; x++) tmp[o + x] = b[o + (x > 0 ? x - 1 : 0)] - 2 * b[o + x] + b[o + (x < W - 1 ? x + 1 : W - 1)];
  }
  for (let i = 0; i < N; i++) b[i] += c * tmp[i];
  // nucleation: now and then a new ledge starts where the water is shallow or thin
  if (Math.random() < tm * P.seed) {
    const sx = 4 + 5 * Math.random(), sy = 0.9 + 0.5 * Math.random();
    for (let tries = 0; tries < 12; tries++) {
      const x0 = floor(Math.random() * W), y0 = TOP + 4 + floor(Math.random() * (H - 8)), i0 = y0 * W + x0;
      const d0 = Wl[i0] - z[i0];
      if (d0 > 2.2 || (d0 <= 0.03 && fm[i0] < 0.3)) continue;
      const amp = d0 > 0.03 ? 0.35 + 0.7 * d0 : 0.5 + 0.4 * Math.random();
      for (let y = max(0, floor(y0 - 3)); y <= min(NY - 1, y0 + 3); y++)
        for (let x = max(0, floor(x0 - 2 * sx)); x <= min(W - 1, floor(x0 + 2 * sx)); x++) {
          const ex = (x - x0) / sx, ey = (y - y0) / sy;
          b[y * W + x] += amp * exp(-ex * ex - ey * ey);
        }
      break;
    }
  }
  // stain: biofilm takes to dry and splashed calcite and is buried again by fresh white growth
  for (let i = 0; i < N; i++) {
    const d = Wl[i] - z[i];
    let sin_;
    if (d > 0.03) sin_ = 0;
    else { const f = fm[i]; sin_ = 0.55 * (1 - f) + 1.4 * f * (1 - f) + 0.08; }
    let v = st[i] + (1 - st[i]) * P.kst * tm * sin_ * (0.65 + 0.35 * bnt[i]);
    v -= v * (G[i] * P.kb + (d > 0.03 ? 0.006 : 0)) * tm;
    st[i] = v < 0 ? 0 : v > 1 ? 1 : v;
  }
  // what the picture reads: depth, and the slope of the smoothed surface for the light
  const { gx, gy, dd, lp } = S;
  for (let y = 0; y < NY; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      gx[i] = (hs[y * W + (x < W - 1 ? x + 1 : x)] - hs[y * W + (x > 0 ? x - 1 : x)]) * 0.5;
      gy[i] = (hs[(y < NY - 1 ? y + 1 : y) * W + x] - hs[(y > 0 ? y - 1 : y) * W + x]) * 0.5;
      dd[i] = Wl[i] - z[i];
    }
  // the lip: dry calcite just downhill of a pool
  for (let i = 0; i < N; i++) {
    const a = i >= W ? dd[i - W] : 0, c = i >= 2 * W ? dd[i - 2 * W] * 0.8 : 0;
    const pa = a > c ? a : c;
    tmp[i] = dd[i] > 0.03 ? 0 : sm(0.04, 0.35, pa);
  }
  blur(tmp, lp, tmp2, 1);
  blur(st, S.sts, tmp, 3);
}

export function update(dt, input, params0) {
  if (!params0.s) setup(params0);
  const S = params0.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) {
    S.k = [0, 2, 0, 0.06];
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] = kv[i];
  } else {
    const al = 1 - exp(-d / 0.25);
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  }
  const P = params(S.k);
  S.P = P;
  if (S.first) {
    S.first = false;
    plantDams(S, P);
    for (let i = 0; i < 400; i++) hydro(S, 2.5, P);
    S.t = 0;
  }
  S.acc += d * MS;
  while (S.acc >= HDT) { S.acc -= HDT; hydro(S, HDT, P); }
  S.pt += d;
}

const SNW = 32, SNH = 64;
function mkShim() {
  const g = F32(SNW * SNH);
  for (let i = 0; i < g.length; i++) g[i] = Math.random();
  const o = F32(SNW * SNH);
  for (let y = 0; y < SNH; y++)
    for (let x = 0; x < SNW; x++) {
      let v = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) v += g[((y + dy + SNH) % SNH) * SNW + ((x + dx + SNW) % SNW)] * (dx === 0 && dy === 0 ? 2 : 1);
      o[y * SNW + x] = v / 10;
    }
  return o;
}
let SHIM = null;
const dry = [0, 0, 0];
export function draw(display, params0) {
  const S = params0.s;
  if (!S || !S.P) return;
  if (!SHIM) SHIM = mkShim();
  const { fm, sts, G, dd, gx, gy, lp } = S;
  const hu = S.k[0];
  const milk = cl(0.5 + 0.5 * S.k[3], 0, 1);
  const tt = S.pt, wph = S.wph;
  const flow = pow(2, S.k[2]);
  const cream = [0, 0, 0], ochre = [0, 0, 0], rust = [0, 0, 0], milkc = [0, 0, 0], shc = [0, 0, 0];
  const wc = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
  hsv(0.115 + hu, 0.10, 0.98, cream); hsv(0.105 + hu, 0.62, 0.90, ochre); hsv(0.045 + hu, 0.74, 0.58, rust);
  // the water, pale at the shore and darker with depth down to near navy
  hsv(0.49 + hu, 0.30, 0.95, wc[0]); hsv(0.50 + hu, 0.66, 0.74, wc[1]); hsv(0.52 + hu, 0.86, 0.47, wc[2]);
  hsv(0.56 + hu, 0.92, 0.30, wc[3]); hsv(0.62 + hu, 0.95, 0.17, wc[4]);
  hsv(0.48 + hu, 0.34, 0.72, milkc); hsv(0.50 + hu, 0.18, 0.85, shc);
  for (let y = 0; y < H; y++) {
    // the contours of the hillside bow downhill; how much differs from dam to dam and drifts slowly
    const cv = 0.0042 * (1 + 0.45 * sin(y / 9.5 + wph[0] + tt / 41) + 0.3 * sin(y / 17 + wph[1] - tt / 67));
    const tl = 0.035 * sin(y / 13 + wph[2] + tt / 53);
    const pu = pulse(y + TOP, tt, S.ph);
    const l1 = 0.0805 * y - 0.2 * tt + wph[3], l2 = -0.043 * y + 0.145 * tt + wph[4], l3 = 0.031 * y + 0.319 * tt + wph[5];
    for (let x = 0; x < W; x++) {
      const dx = x - 31.5;
      let yy = y + TOP + cv * dx * dx + tl * dx;
      yy = yy < 0 ? 0 : yy > NY - 1.001 ? NY - 1.001 : yy;
      const j = floor(yy), fj = yy - j, i0 = j * W + x, i1 = i0 + W;
      const d = dd[i0] + (dd[i1] - dd[i0]) * fj;
      const f = fm[i0] + (fm[i1] - fm[i0]) * fj;
      const a = sts[i0] + (sts[i1] - sts[i0]) * fj;
      const gr = G[i0] + (G[i1] - G[i0]) * fj, lps = lp[i0] + (lp[i1] - lp[i0]) * fj;
      const gxs = gx[i0] + (gx[i1] - gx[i0]) * fj, gys = gy[i0] + (gy[i1] - gy[i0]) * fj;
      const gxd = gxs + (2 * cv * dx + tl) * gys;
      let shade = ((0.42 * gxd + 0.57 * gys + 0.7) / sqrt(1 + gxd * gxd + gys * gys)) / 0.7;
      shade = shade < 0.3 ? 0.3 : shade > 1.3 ? 1.3 : shade;
      const a1 = sm(0.08, 0.6, a) * 0.92, a2 = sm(0.55, 1.0, a) * 0.7;
      let r = cream[0] + (ochre[0] - cream[0]) * a1, g = cream[1] + (ochre[1] - cream[1]) * a1, bl = cream[2] + (ochre[2] - cream[2]) * a1;
      r += (rust[0] - r) * a2; g += (rust[1] - g) * a2; bl += (rust[2] - bl) * a2;
      const fresh = sm(0.01, 0.05, gr);
      r += (1 - r) * fresh * 0.18; g += (1 - g) * fresh * 0.18; bl += (0.97 - bl) * fresh * 0.18;
      const sc = 0.45 + 0.5 * shade, cool = 1 - (shade < 1 ? shade : 1);
      dry[0] = r * sc * (1 - 0.3 * cool); dry[1] = g * sc * (1 - 0.12 * cool); dry[2] = bl * sc;
      if (lps > 0.02) { const lq = lps * 0.9; dry[0] += (1.0 - dry[0]) * lq; dry[1] += (0.99 - dry[1]) * lq; dry[2] += (0.92 - dry[2]) * lq; }
      if (d > 0.004) {
        const fl = 0.55 + 0.3 * (shade > 1 ? 1 : shade);
        const k1 = sm(0.0, 0.7, d), k2 = sm(0.45, 1.8, d), k3 = sm(1.4, 3.4, d), k4 = sm(3.0, 5.5, d);
        let wr = wc[0][0], wg = wc[0][1], wb = wc[0][2];
        wr += (wc[1][0] - wr) * k1; wg += (wc[1][1] - wg) * k1; wb += (wc[1][2] - wb) * k1;
        wr += (wc[2][0] - wr) * k2; wg += (wc[2][1] - wg) * k2; wb += (wc[2][2] - wb) * k2;
        wr += (wc[3][0] - wr) * k3; wg += (wc[3][1] - wg) * k3; wb += (wc[3][2] - wb) * k3;
        wr += (wc[4][0] - wr) * k4; wg += (wc[4][1] - wg) * k4; wb += (wc[4][2] - wb) * k4;
        const tr = exp(-d / 0.5);
        r = r * fl * tr + wr * (1 - tr); g = g * fl * tr + wg * (1 - tr); bl = bl * fl * tr + wb * (1 - tr);
        const mk = milk * 0.22 * (1 - exp(-d / 1.0));
        r += (milkc[0] - r) * mk; g += (milkc[1] - g) * mk; bl += (milkc[2] - bl) * mk;
        const rip = 0.05 * sin(0.55 * x + 0.9 * sin(0.21 * y + tt * 0.37) + tt * 0.6) * sin(0.31 * y - tt * 0.5 + 0.4 * x) + 0.04 * sin(0.23 * x - 0.35 * y + tt * 0.8) * sin(0.17 * x + 0.29 * y - tt * 0.45);
        const rb = 1 + rip + 0.08 * pu;
        r *= rb; g *= rb; bl *= rb;
        const sh2 = sm(0.0, 0.22, d);
        r = dry[0] + (r - dry[0]) * sh2; g = dry[1] + (g - dry[1]) * sh2; bl = dry[2] + (bl - dry[2]) * sh2;
      } else {
        r = dry[0]; g = dry[1]; bl = dry[2];
        if (f > 0.04) {
          const u = x * 0.2, v = y * 0.13 - tt * (1.3 + 0.27 * flow);
          const uu = u - floor(u / SNW) * SNW, vv = v - floor(v / SNH) * SNH;
          const iu = floor(uu), iv = floor(vv), fu = uu - iu, fv = vv - iv;
          const a0 = SHIM[iv * SNW + iu], a1_ = SHIM[iv * SNW + (iu + 1) % SNW], b0 = SHIM[((iv + 1) % SNH) * SNW + iu], b1 = SHIM[((iv + 1) % SNH) * SNW + (iu + 1) % SNW];
          const sv = (a0 + (a1_ - a0) * fu) * (1 - fv) + (b0 + (b1 - b0) * fu) * fv;
          const gl = sm(0.45, 0.85, sv);
          const wv = f > 1 ? 1 : f;
          const al = wv * (0.2 + 0.07 * flow) * (1 + 0.6 * pu);
          r += (shc[0] * (0.85 + 0.3 * gl) - r) * al; g += (shc[1] * (0.85 + 0.3 * gl) - g) * al; bl += (shc[2] * (0.88 + 0.3 * gl) - bl) * al;
        }
      }
      // sun and shade drift over the hillside in two long waves, 78 and 146 LED across
      const lm = 0.96 + 0.12 * sin(0.0805 * x * 0.7 + l1) + 0.09 * sin(0.043 * x + l2) + 0.08 * sin(-0.057 * x + l3);
      r *= lm; g *= lm; bl *= lm;
      display.setPixel(x, y, r > 1 ? 255 : r < 0 ? 0 : (r * 255) | 0, g > 1 ? 255 : g < 0 ? 0 : (g * 255) | 0, bl > 1 ? 255 : bl < 0 ? 0 : (bl * 255) | 0);
    }
  }
}
