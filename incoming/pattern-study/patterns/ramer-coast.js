// ===== Patternflow pattern =====
// Title:   Ramer Coast
// Family:  generalization
// Idea:    A tall coastline pans past with teal sea on one side and warm land on the other, while the Ramer-Douglas-Peucker algorithm really simplifies it every frame, drawing the kept vertices as importance-coloured dots joined by straight white-gold chords and lighting the land and sea the chords give away as a coral and amber sliver, as a slowly breathing tolerance lets vertices in and out strictly in order of importance.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Ramer-Douglas-Peucker line simplification (Urs Ramer, 1972; David Douglas and Thomas Peucker, 1973), pattern round 293
// Round:   293
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Pan=0.2..3, Tolerance=-1..1, Roughness=-1..1
//
// Knob 1: Hue. Turns the whole palette round the wheel. At 0 the sea is teal over a dark ink, the land sand fading to olive, the chords white gold, the land the chords give away coral and the sea they claim amber, and the vertex dots run from blue through violet to orange; at 0.25 the sea is purple over a sage land, at 0.5 brick red over a blue-grey land, at 0.75 green over a mauve one. The sea also leans 0.025 of the wheel either way on a beat of 97 s, so the hue you set is where it starts.
// Knob 2: Pan. How fast the coast scrolls down the panel, 5 LEDs a second per unit. At 0.2 it creeps at 1 LED a second, at 2 (where the Lab opens it) it moves 10 LEDs a second so a headland crosses the 128 rows in 13 s, and at 3 it runs at 15. The coast is an endless curve of hashed noise, so what comes in at the top has never been on the panel before.
// Knob 3: Tolerance. The base of epsilon, how far a vertex must stand off its chord to be kept: 0.5 LED at -1, 6 LEDs at 0 where the Lab opens it, 14 LEDs at 1. At -1 nearly every vertex is kept and the chords hug the shore as a string of blue beads, at 1 two or three long chords cross the panel and the coral and amber slivers they give away fill whole bays. Epsilon then breathes by a factor of 0.58 to 1.73 on two beats of 19.4 s and 31.7 s that never meet, and a vertex slides onto the chord or off it over a band of about 1.5 in epsilon, so the polygon moves in the order of importance without snapping.
// Knob 4: Roughness. How fast the coast's noise falls off from its 120 and 60 LED swells to its 7.5 LED notches. At -1 each finer octave is half as tall as the last, so the coast is a few sweeping bays that the chords turn into a few long runs. At 0.06, where the Lab opens it, each is about 0.7 as tall, coves and headlands of 10 to 20 LEDs. At 1 each is 0.9 as tall, a jagged fjord coast with spits and overhangs that fold back on themselves.

const W = 64, H = 128;
const { floor, round, min, max, abs, exp, log, sin, tanh, sqrt, random, PI } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
function fmix(h) {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}
function hsv(h, s, v, out) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const rgb = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i];
  out[0] = rgb[0] * 255;
  out[1] = rgb[1] * 255;
  out[2] = rgb[2] * 255;
}

// The coast is a curve (X(t), Y(t)) of an endless parameter t, five octaves of hashed gradient
// noise from a 160 LED swell down to a 10 LED notch, sampled every DU LEDs into vertices.
const DU = 2.5, BLK = 32, BL = DU * BLK, NBK = 9, NV = NBK * BLK + 1, LAM0 = 120, OCT = 5;
// RDP runs over fixed blocks of 32 vertices so a vertex's importance never changes as the coast scrolls.
// The window is 9 blocks (720 LEDs) for a panel of 128, so the ends are well off the panel.
const SS = 4, SH = H * SS, MAXC = 14;

function gn(seed, x) {
  const i = floor(x), f = x - i;
  const g0 = fmix((Math.imul(i, 0x9e3779b1) ^ seed) | 0) / 2147483648 - 1;
  const g1 = fmix((Math.imul(i + 1, 0x9e3779b1) ^ seed) | 0) / 2147483648 - 1;
  const u = f * f * f * (f * (f * 6 - 15) + 10);
  return 2 * (g0 * f * (1 - u) + g1 * (f - 1) * u);
}

export function setup(params) {
  const seeds = [];
  for (let o = 0; o <= OCT; o++) seeds.push([fmix(0x4a34 + o * 977) | 0, fmix(0x4b74 + o * 1319) | 0]);
  params.s = {
    k: [0, 2, 0, 0.06],
    top: floor(random() * 20000) + 5000, // world row at the top of the panel
    t: 0, ph1: random() * 6.2832, ph2: random() * 6.2832, ph3: random() * 6.2832, ph4: random() * 6.2832, ph5: random() * 6.2832,
    seeds,
    vx: new Float32Array(NV), vy: new Float32Array(NV), imp: new Float32Array(NV), w: new Float32Array(NV),
    px: new Float32Array(NV), py: new Float32Array(NV), ax: new Float32Array(NV), ay: new Float32Array(NV),
    pf: new Int32Array(NV), nf: new Int32Array(NV), stack: new Int32Array(3 * 64), stackC: new Float32Array(64),
    ord: new Int32Array(NV),
    crR: new Float32Array(SH * MAXC), cnR: new Uint8Array(SH),
    crS: new Float32Array(SH * MAXC), cnS: new Uint8Array(SH),
    covR: new Float32Array(W * H), covS: new Float32Array(W * H), dist: new Float32Array(W * H),
    lineA: new Float32Array(W * H), haloA: new Float32Array(W * H),
    nz: [new Float32Array(W * H), new Float32Array(W * H), new Float32Array(W * H)],
    rowA: new Float32Array(40), rowB: new Float32Array(40),
    pal: {}, c: [0, 0, 0], c2: [0, 0, 0], c3: [0, 0, 0],
    nvis: 0, nkeep: 0,
  };
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, d = cl(dt || 0, 0, 0.1);
  S.k = input.knobValues || S.k;
  S.t += d;
  // The coast moves down the panel: the top of the window walks towards smaller world rows.
  S.top -= d * 5 * cl(S.k[1], 0.2, 3);
}

// Fill the coast vertices of the window, then rank them by the RDP hierarchy.
function buildCoast(S, rough) {
  const kb0 = floor((S.top - 3 * BL) / BL), i0 = kb0 * BLK;
  const hurst = 0.95 - 0.8 * ((rough + 1) / 2);
  const g = 2 ** -hurst;
  // The two longest octaves (120 and 60 LEDs) are held level, the rest fall away by g each.
  const am = [0.75, 1, g, g * g, g * g * g];
  let sg = 0;
  for (let o = 0; o < OCT; o++) sg += am[o] * am[o];
  const A = 46 / sg ** 0.3, B = 0.5 * A;
  const { vx, vy, seeds } = S;
  for (let j = 0; j < NV; j++) {
    const t = (i0 + j) * DU;
    let sx = 0, sy = 0;
    for (let o = 0; o < OCT; o++) {
      const tt = t / (LAM0 / (1 << o)) + o * 17.31;
      sx += am[o] * gn(seeds[o][0], tt);
      sy += am[o] * gn(seeds[o][1], tt);
    }
    vx[j] = 32 + 24 * tanh((A * sx + 20 * gn(seeds[OCT][0], t / 330)) / 24);
    vy[j] = t + B * sy - S.top;
  }
}

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  let u = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  u = u < 0 ? 0 : u > 1 ? 1 : u;
  const ex = ax + u * dx - px, ey = ay + u * dy - py;
  return sqrt(ex * ex + ey * ey);
}

// Ramer-Douglas-Peucker over every block, with the farthest vertex of each chord picked at the
// distance it stands from that chord. A vertex is kept at tolerance e when it and every vertex it
// was picked under stand off by more than e, so the importance is the smallest pick on its chain.
function rank(S) {
  const { vx, vy, imp, stack, stackC } = S;
  for (let b = 0; b < NBK; b++) {
    const lo0 = b * BLK, hi0 = lo0 + BLK;
    let sp = 0;
    stack[0] = lo0;
    stack[1] = hi0;
    stackC[0] = 1e9;
    sp = 1;
    while (sp > 0) {
      sp--;
      const lo = stack[3 * sp], hi = stack[3 * sp + 1], cap = stackC[sp];
      if (hi - lo < 2) continue;
      let best = -1, bd = -1;
      for (let m = lo + 1; m < hi; m++) {
        const dd = segDist(vx[m], vy[m], vx[lo], vy[lo], vx[hi], vy[hi]);
        if (dd > bd) {
          bd = dd;
          best = m;
        }
      }
      const e = bd < cap ? bd : cap;
      imp[best] = e;
      stack[3 * sp] = lo;
      stack[3 * sp + 1] = best;
      stackC[sp] = e;
      sp++;
      stack[3 * sp] = best;
      stack[3 * sp + 1] = hi;
      stackC[sp] = e;
      sp++;
    }
  }
  // The block joints take their importance from the joints either side of them.
  imp[0] = 1e9;
  imp[NV - 1] = 1e9;
  for (let b = 1; b < NBK; b++) {
    const j = b * BLK;
    imp[j] = segDist(vx[j], vy[j], vx[j - BLK], vy[j - BLK], vx[j + BLK > NV - 1 ? NV - 1 : j + BLK], vy[j + BLK > NV - 1 ? NV - 1 : j + BLK]);
  }
}

// Which vertices count as kept at tolerance eps, and where a vertex stands while it is on its way
// in or out: slid along the chord of its kept neighbours towards its real place as eps falls
// through its importance, so the polygon changes shape smoothly in the order of importance.
function simplify(S, eps) {
  const { imp, w, vx, vy, px, py, pf, nf, ax, ay } = S;
  let last = 0;
  for (let j = 0; j < NV; j++) {
    const u = log(imp[j] / eps);
    w[j] = imp[j] >= 1e8 ? 1 : sm(-0.2, 0.2, u);
    if (w[j] >= 0.999) last = j;
    pf[j] = last;
  }
  last = NV - 1;
  for (let j = NV - 1; j >= 0; j--) {
    if (w[j] >= 0.999) last = j;
    nf[j] = last;
  }
  let n = 0;
  for (let j = 0; j < NV; j++) {
    const wj = w[j];
    if (wj <= 0.001) continue;
    if (wj >= 0.999) {
      px[j] = vx[j];
      py[j] = vy[j];
    } else {
      const a = pf[j], b = nf[j];
      const dx = vx[b] - vx[a], dy = vy[b] - vy[a], l2 = dx * dx + dy * dy;
      let u = l2 > 0 ? ((vx[j] - vx[a]) * dx + (vy[j] - vy[a]) * dy) / l2 : 0;
      u = cl(u, 0, 1);
      const fx = vx[a] + u * dx, fy = vy[a] + u * dy;
      px[j] = fx + wj * (vx[j] - fx);
      py[j] = fy + wj * (vy[j] - fy);
    }
    ax[n] = px[j];
    ay[n] = py[j];
    S.ord[n] = j;
    n++;
  }
  return n;
}

// Crossings of a polyline with the SS sub-rows of each pixel row, then the share of every pixel
// that lies right of an odd number of them (land) by the even-odd rule, so a bay that folds back
// on itself fills correctly.
function scan(xs, ys, n, cr, cn, cov) {
  cn.fill(0);
  for (let i = 0; i + 1 < n; i++) {
    const x0 = xs[i], y0 = ys[i] * SS, x1 = xs[i + 1], y1 = ys[i + 1] * SS;
    if (y0 === y1) continue;
    const lo = y0 < y1 ? y0 : y1, hi = y0 < y1 ? y1 : y0;
    let r0 = Math.ceil(lo - 0.5), r1 = Math.ceil(hi - 0.5) - 1;
    if (r0 < 0) r0 = 0;
    if (r1 > SH - 1) r1 = SH - 1;
    for (let r = r0; r <= r1; r++) {
      const c = cn[r];
      if (c >= MAXC) continue;
      cr[r * MAXC + c] = x0 + ((r + 0.5 - y0) / (y1 - y0)) * (x1 - x0);
      cn[r] = c + 1;
    }
  }
  cov.fill(0);
  const wgt = 1 / SS;
  for (let r = 0; r < SH; r++) {
    const c = cn[r];
    if (c === 0) continue;
    const base = r * MAXC;
    for (let a = 1; a < c; a++) {
      const v = cr[base + a];
      let b = a - 1;
      while (b >= 0 && cr[base + b] > v) {
        cr[base + b + 1] = cr[base + b];
        b--;
      }
      cr[base + b + 1] = v;
    }
    const row = (r / SS) | 0, o = row * W;
    for (let a = 0; a < c; a += 2) {
      let xa = cr[base + a], xb = a + 1 < c ? cr[base + a + 1] : 1e4;
      if (xb <= 0 || xa >= W) continue;
      if (xa < 0) xa = 0;
      if (xb > W) xb = W;
      const ia = floor(xa), ib = Math.ceil(xb);
      for (let x = ia; x < ib; x++) {
        const l = (x + 1 < xb ? x + 1 : xb) - (x > xa ? x : xa);
        cov[o + x] += wgt * l;
      }
    }
  }
}

// Distance of each pixel to the real shore, in LEDs (a two pass chamfer from the pixels it crosses).
function shoreDistance(S) {
  const { covR, dist } = S;
  for (let p = 0; p < W * H; p++) {
    const c = covR[p];
    dist[p] = c > 0.004 && c < 0.996 ? abs(c - 0.5) : 60;
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      let d = dist[p];
      if (x > 0 && dist[p - 1] + 1 < d) d = dist[p - 1] + 1;
      if (y > 0) {
        if (dist[p - W] + 1 < d) d = dist[p - W] + 1;
        if (x > 0 && dist[p - W - 1] + 1.414 < d) d = dist[p - W - 1] + 1.414;
        if (x < W - 1 && dist[p - W + 1] + 1.414 < d) d = dist[p - W + 1] + 1.414;
      }
      dist[p] = d;
    }
  for (let y = H - 1; y >= 0; y--)
    for (let x = W - 1; x >= 0; x--) {
      const p = y * W + x;
      let d = dist[p];
      if (x < W - 1 && dist[p + 1] + 1 < d) d = dist[p + 1] + 1;
      if (y < H - 1) {
        if (dist[p + W] + 1 < d) d = dist[p + W] + 1;
        if (x < W - 1 && dist[p + W + 1] + 1.414 < d) d = dist[p + W + 1] + 1.414;
        if (x > 0 && dist[p + W - 1] + 1.414 < d) d = dist[p + W - 1] + 1.414;
      }
      dist[p] = d;
    }
}

// Smooth lattice noise (0..1) over the panel in world coordinates, so it scrolls with the coast.
function field(S, out, seed, spx, spy, ox, oy) {
  const { rowA, rowB } = S;
  const nx = floor(W / spx) + 3;
  for (let y = 0; y < H; y++) {
    const gy = (y + oy) / spy, iy = floor(gy);
    let fy = gy - iy;
    fy = fy * fy * (3 - 2 * fy);
    for (let k = 0; k < nx; k++) {
      const ix = floor(ox / spx) + k;
      rowA[k] = fmix((Math.imul(ix, 0x9e3779b1) ^ Math.imul(iy, 0x85ebca6b) ^ seed) | 0) / 4294967296;
      rowB[k] = fmix((Math.imul(ix, 0x9e3779b1) ^ Math.imul(iy + 1, 0x85ebca6b) ^ seed) | 0) / 4294967296;
    }
    const o = y * W, x0 = ox / spx - floor(ox / spx);
    for (let x = 0; x < W; x++) {
      const gx = x / spx + x0, ix = floor(gx);
      let fx = gx - ix;
      fx = fx * fx * (3 - 2 * fx);
      const a = rowA[ix] + (rowA[ix + 1] - rowA[ix]) * fx, b = rowB[ix] + (rowB[ix + 1] - rowB[ix]) * fx;
      out[o + x] = a + (b - a) * fy;
    }
  }
}

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const k = S.k, hue = k[0], t = S.t;
  // Tolerance: base epsilon 0.5 to 14 LEDs, breathing on two beats that never meet.
  const tk = cl((k[2] + 1) / 2, 0, 1);
  const base = 0.5 * 28 ** (tk ** 0.42);
  const breath = 0.62 * sin((6.2832 * t) / 19.37 + S.ph1) + 0.38 * sin((6.2832 * t) / 31.71 + S.ph2);
  const eps = base * exp(0.55 * breath);
  const rough = cl(k[3], -1, 1);

  buildCoast(S, rough);
  rank(S);
  const n = simplify(S, eps);
  S.nkeep = n;

  // Real coast polyline (every vertex) and simplified polygon (those with weight).
  scan(S.vx, S.vy, NV, S.crR, S.cnR, S.covR);
  scan(S.ax, S.ay, n, S.crS, S.cnS, S.covS);
  shoreDistance(S);

  // Palette. Every hue is an offset from the Hue knob.
  const P = S.pal, c = S.c;
  // The light drifts on beats of 71.3, 97.1 and 113.7 s: the shelf of pale water breathes in width,
  // the sea leans a little in hue and the land trades olive for grey, so no far-apart frames match.
  const tideA = sin((6.2832 * t) / 71.3 + S.ph3), tideB = sin((6.2832 * t) / 97.1 + S.ph4), tideC = sin((6.2832 * t) / 113.7 + S.ph5);
  const shelfW = 13 * (1 + 0.45 * tideA), landLean = 0.35 * tideC;
  const seaH = 0.5 + hue + 0.025 * tideB, landH = 0.108 + hue;
  hsv(seaH, 0.78, 0.41, (P.shelf = P.shelf || [0, 0, 0]));
  hsv(seaH + 0.02, 0.85, 0.21, (P.deep = P.deep || [0, 0, 0]));
  hsv(landH - 0.005, 0.34, 0.57, (P.sand = P.sand || [0, 0, 0]));
  hsv(landH + 0.04, 0.36, 0.38, (P.olive = P.olive || [0, 0, 0]));
  hsv(landH + 0.09, 0.32, 0.36, (P.grey = P.grey || [0, 0, 0]));
  hsv(0.018 + hue, 0.66, 0.8, (P.coral = P.coral || [0, 0, 0]));
  hsv(0.115 + hue, 0.82, 0.8, (P.amber = P.amber || [0, 0, 0]));
  hsv(0.12 + hue, 0.16, 1, (P.chord = P.chord || [0, 0, 0]));
  hsv(0.11 + hue, 0.25, 1, (P.shore = P.shore || [0, 0, 0]));

  const { nz, covR, covS, dist, lineA, haloA } = S;
  const wy = S.top;
  field(S, nz[0], 0x51a3, 15, 26, t * 0.9, wy + t * 0.6);
  field(S, nz[1], 0x2b7d, 17, 21, 0, wy);
  field(S, nz[2], 0x6e21, 5, 6, 0, wy);

  // Chords: the simplified polygon as bright straight lines, 2.2 LEDs wide with a soft halo.
  lineA.fill(0);
  haloA.fill(0);
  const hw = 1.1, ax = S.ax, ay = S.ay;
  for (let i = 0; i + 1 < n; i++) {
    const x0 = ax[i], y0 = ay[i], x1 = ax[i + 1], y1 = ay[i + 1];
    const ya = min(y0, y1) - 3.5, yb = max(y0, y1) + 3.5;
    if (yb < 0 || ya > H) continue;
    const xa = min(x0, x1) - 3.5, xb = max(x0, x1) + 3.5;
    const ixa = max(0, floor(xa)), ixb = min(W - 1, Math.ceil(xb));
    const iya = max(0, floor(ya)), iyb = min(H - 1, Math.ceil(yb));
    for (let y = iya; y <= iyb; y++)
      for (let x = ixa; x <= ixb; x++) {
        const dd = segDist(x + 0.5, y + 0.5, x0, y0, x1, y1);
        const p = y * W + x;
        const l = cl(hw + 0.5 - dd, 0, 1);
        if (l > lineA[p]) lineA[p] = l;
        const hh = cl(1 - (dd - hw) / 2.4, 0, 1);
        const hv = hh * hh * 0.28;
        if (hv > haloA[p]) haloA[p] = hv;
      }
  }

  // Frame buffer.
  const buf = (S.buf = S.buf || new Float32Array(W * H * 3));
  const sea = [0, 0, 0], land = [0, 0, 0];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x, q = p * 3;
      const cR = covR[p], d = dist[p];
      const n0 = nz[0][p], n1 = nz[1][p], n2 = nz[2][p];
      let r = 0, g = 0, b = 0;
      if (cR < 0.999) {
        const u = 1 - exp(-d / shelfW);
        const f = (0.86 + 0.3 * n0) * (0.96 + 0.08 * n2) * (1 + 0.26 * tideB);
        sea[0] = (P.shelf[0] + (P.deep[0] - P.shelf[0]) * u) * f;
        sea[1] = (P.shelf[1] + (P.deep[1] - P.shelf[1]) * u) * f;
        sea[2] = (P.shelf[2] + (P.deep[2] - P.shelf[2]) * u) * f;
        r = sea[0] * (1 - cR);
        g = sea[1] * (1 - cR);
        b = sea[2] * (1 - cR);
      }
      if (cR > 0.001) {
        const u = 1 - exp(-d / 15), m = sm(0.25 + landLean, 0.75 + landLean, n1);
        const f = (0.9 + 0.16 * n1) * (0.97 + 0.06 * n2) * (1 + 0.2 * tideC);
        const fr0 = P.olive[0] + (P.grey[0] - P.olive[0]) * m, fr1 = P.olive[1] + (P.grey[1] - P.olive[1]) * m, fr2 = P.olive[2] + (P.grey[2] - P.olive[2]) * m;
        r += (P.sand[0] + (fr0 - P.sand[0]) * u) * f * cR;
        g += (P.sand[1] + (fr1 - P.sand[1]) * u) * f * cR;
        b += (P.sand[2] + (fr2 - P.sand[2]) * u) * f * cR;
      }
      // The true shoreline, faint.
      const sh = cl(1 - d / 1.1, 0, 1) * 0.3;
      r += (P.shore[0] - r) * sh;
      g += (P.shore[1] - g) * sh;
      b += (P.shore[2] - b) * sh;
      // What the chords give away: land the polygon leaves to the sea (coral), sea it claims (amber).
      const cS = covS[p], lost = cR - cS > 0 ? cR - cS : 0, gain = cS - cR > 0 ? cS - cR : 0;
      if (lost > 0.01) {
        const a = 0.82 * (lost > 1 ? 1 : lost);
        r += (P.coral[0] * 0.92 - r) * a;
        g += (P.coral[1] * 0.92 - g) * a;
        b += (P.coral[2] * 0.92 - b) * a;
      }
      if (gain > 0.01) {
        const a = 0.95 * (gain > 1 ? 1 : gain);
        r += (P.amber[0] * 0.9 - r) * a;
        g += (P.amber[1] * 0.9 - g) * a;
        b += (P.amber[2] * 0.9 - b) * a;
      }
      // Chords.
      const hv = haloA[p];
      if (hv > 0) {
        r += (P.chord[0] - r) * hv;
        g += (P.chord[1] - g) * hv;
        b += (P.chord[2] - b) * hv;
      }
      const la = lineA[p];
      if (la > 0) {
        r += (P.chord[0] - r) * la;
        g += (P.chord[1] - g) * la;
        b += (P.chord[2] - b) * la;
      }
      buf[q] = r;
      buf[q + 1] = g;
      buf[q + 2] = b;
    }

  // Vertex dots, the most important first, each at least 3.6 LEDs from one already placed.
  // Colour runs blue to violet to orange with importance, from 0.6 LED to 30 LEDs on a log scale.
  const { ord, w, imp } = S;
  const idx = [];
  for (let i = 0; i < n; i++) if (w[ord[i]] > 0.2 && ay[i] > -4 && ay[i] < H + 4) idx.push(i);
  idx.sort((a, b) => imp[ord[b]] - imp[ord[a]]);
  const placed = [];
  const lnLo = log(2), lnSpan = log(26) - lnLo;
  for (const i of idx) {
    const j = ord[i], cx = ax[i], cy = ay[i];
    let ok = true;
    for (const [qx, qy] of placed) {
      const dx = qx - cx, dy = qy - cy;
      if (dx * dx + dy * dy < 12.96) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    placed.push([cx, cy]);
    const tt = cl((log(max(imp[j], 2)) - lnLo) / lnSpan, 0, 1);
    hsv(0.58 + hue + tt * 0.5, 0.7 - 0.12 * tt, 1, c);
    const wj = sm(0.2, 1, w[j]);
    const rad = (1.5 + 0.9 * tt) * (0.5 + 0.5 * wj);
    const ixa = max(0, floor(cx - rad - 2)), ixb = min(W - 1, Math.ceil(cx + rad + 2));
    const iya = max(0, floor(cy - rad - 2)), iyb = min(H - 1, Math.ceil(cy + rad + 2));
    for (let y = iya; y <= iyb; y++)
      for (let x = ixa; x <= ixb; x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy, dd = sqrt(dx * dx + dy * dy);
        const q = (y * W + x) * 3;
        const ring = cl(rad + 1.3 - dd, 0, 1) * 0.6;
        if (ring > 0) {
          buf[q] *= 1 - ring;
          buf[q + 1] *= 1 - ring;
          buf[q + 2] *= 1 - ring;
        }
        const f = cl(rad + 0.5 - dd, 0, 1);
        if (f > 0) {
          buf[q] += (c[0] - buf[q]) * f;
          buf[q + 1] += (c[1] - buf[q + 1]) * f;
          buf[q + 2] += (c[2] - buf[q + 2]) * f;
        }
      }
  }

  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const q = (y * W + x) * 3;
      display.setPixel(x, y, cl(round(buf[q]), 0, 255), cl(round(buf[q + 1]), 0, 255), cl(round(buf[q + 2]), 0, 255));
    }
}
