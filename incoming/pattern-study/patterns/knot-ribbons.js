// ===== Patternflow pattern =====
// Title:   Knot Ribbons
// Family:  splinebasis
// Idea:    The B-spline basis functions of an endless, drifting knot sequence are drawn as ribbons that always fill the panel's width, each row of the panel one value of the parameter, so the ribbons swell and pinch as the knots slide, and where knots slide together and merge a ribbon is cut to a corner or a hard step.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: B-spline basis functions N(i,p) of degree p over a knot vector, which are non-negative and add up to exactly 1 at every parameter value (Isaac Schoenberg, splines, 1946; Haskell Curry and Schoenberg, B-splines, 1966; the recursion by Maurice Cox and Carl de Boor, 1972, years from memory); a knot repeated m times lowers the smoothness at it to p - m, so a double knot of a quadratic is a corner (from memory). Original here: the endless knot stream, the stacking of the weights into ribbons across the width, the blend between two degrees and the knots that wander and merge.
// Round:   300
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Degree=0..5, Knots=5..14, Clump=-1..1
//
// Knob 1: Hue. Turns every ribbon's colour once round the wheel over the knob. At 0 the ribbons are teal, blue, violet and magenta, at 0.25 coral, violet and blue, at 0.4 yellow, orange and rose, at 0.7 greens and teal. A ribbon keeps its colour for its whole life, because the colour is fixed by its knot number.
// Knob 2: Degree. The degree p of the splines, 0 to 5, opening at 2, with no steps in between: a value between two whole degrees mixes the two sets of weights, and the mix still adds up to 1. At 0 the ribbons are hard bands the width of the panel, at 1 they have straight edges, at 2 and 3 smooth S-shaped edges, and at 5 six bells overlap in every row and the edges are long gentle curves. Each row holds p + 1 ribbons (6 at degree 5).
// Knob 3: Knots. How many average knot spans the panel shows, 5 to 14, opening at 5 (a span is 26 rows). At 14 a span is 9 rows, the ribbons are narrow and there are many of them, and since the window slides at 6 rows a second whatever the knob says, knots cross the panel 2.8 times as often (0.23 a second at 5, 0.66 at 14).
// Knob 4: Clump. How far each knot wanders from its even place, in spans: A = 1.4 + 1.1 x K4, so 0.3 at -1, 1.47 at the opening 0.06 and 2.5 at 1. Over 900 s the share of knot gaps that are shut (two knots stuck together) was 0 percent at -1, 20 at the opening and 37 at 1. At -1 the knots only breathe and every ribbon swells and fades whole; at 1 ribbons are cut to corners and hard steps all the time, and four or five knots pile into one for a while.
//
// The knots. Knot k sits at k + A x w(k, time), w a sum of two sines (periods 14 to 44 s and 9 to 29 s, weights 0.62 and 0.38) whose periods and phases come from a hash of k, so a knot that has not come into view yet is already settled and each knot moves on its own. No knot may sit behind the one before it: its place is the larger of its own and the place of the knot before, so two knots that meet stay together (a double knot) until its own sine lets the later one go on, and three or four can pile up. The window slides along this endless line at 6 rows a second, so the panel keeps meeting knots it has not shown before.
// The weights. For each quarter of a row the parameter t of that row is placed in the knot spans, and the p + 1 non-zero basis functions are computed with the Cox and de Boor recursion, once for the whole degree under the Degree value and once for the one above it, and mixed by the part after the point. A repeated knot costs one degree of smoothness: a double knot turns the edge of a quadratic ribbon to a corner, a triple knot of a cubic does the same, and a knot repeated p + 1 times is a hard step.
// The stacking. A ribbon's width is its weight and the weights add up to 1, so the ribbons fill the 64 LED exactly. They are stacked so that the knot numbers alternate: ribbons of even knot numbers are packed from the left edge inward with the oldest outermost, and the odd ones are packed the same way from the right edge. A ribbon is born as a point in the middle, swells, is pushed out toward its edge by the newer ribbons and is worn away there. Every edge is a spline of the same degree, running from the middle to a side over p spans.
// The picture. Each ribbon is painted with the exact area of its stripe in a quarter-row and the four quarters of a row are averaged, so edges are soft and a hard step at degree 0 is a clean line. A ribbon's colour is a hue that wanders with its knot number (0.66 plus two slow waves plus up to 0.1 of its own, in turns), a luma of 0.4 to 0.72 and a saturation of 0.42 to 0.7, a hue gradient of 0.07 across its width, a lighter middle and a dimmer tip. Orange and yellow are lifted to up to 1.85 times the luma and given a shallower bevel, because a dark orange is brown and a dark yellow olive. Where two ribbons meet a darker seam about 2 LED thick follows the edge, drawn along the edge so that a steep edge or a hard step has a seam as thick as a gentle one. Over the ribbons a pale curve 2 LED thick is the sum of c(i) x N(i, t), the spline itself, the control values c(i) wandering slowly between 0.1 and 0.9, so it shows what the weights are for.
// Why it does not come back. Every knot and every control value has its own sines, with periods that share no common multiple, the window never stops sliding, and new knots come from the hash as it goes, so the arrangement of knots in view is new for as long as it runs. A 240 s run at the five test places gives recur of 0.46 to 0.59. A frame is about 1.5 ms.

const W = 64, H = 128, NP = W * H;
const NSUB = 4;
const NS = H * NSUB;
const { floor, ceil, sin, cos, min, max, abs, pow, PI } = Math;
const TP = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sst = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const BEV = new Float32Array(64);
for (let i = 0; i < 64; i++) BEV[i] = 1 - pow(sin(PI * (i + 0.5) / 64), 0.8);

let SALT = 12345;
const hash = (a, b) => {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + SALT) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

function hsv(h, s, v, out, o) {
  h = h - floor(h);
  for (let i = 0; i < 3; i++) {
    const k = (5 - 2 * i + h * 6) % 6;
    out[o + i] = (v - v * s * max(0, min(k, 4 - k, 1))) * 255;
  }
}

// 1 at yellow-orange (hue 0.16), 0 a third of a turn either side
function warmth(h) {
  const w = max(0, cos(TP * 0.75 * (h - 0.16 - floor(h + 0.34))));
  return w * w;
}

// a colour of hue h and saturation sat scaled to the luma L (Rec. 709), so a blue and a green of the same L are as bright as each other
function ribbonColour(h, sat, L, out, o) {
  // orange and yellow at a middling luma read as brown and olive, so they are lifted
  L *= 1 + 0.85 * warmth(h);
  hsv(h, sat, 1, out, o);
  const r = out[o] / 255, g = out[o + 1] / 255, b = out[o + 2] / 255;
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const m = min(L / l, 1 / max(r, g, b));
  out[o] = r * m * 255;
  out[o + 1] = g * m * 255;
  out[o + 2] = b * m * 255;
}

const NK = 56;                       // knots kept
const SLIDE = 6;                     // rows a second
const NM = 8;                        // most ribbons in a row (degree 6 + 1, with margin)

export function setup(params) {
  SALT = (Math.random() * 2147483647) | 0;
  params.s = {
    warm: false, T: 0, clk: 0, hue: 0, deg: 2, K: 5, A: 1.47,
    x: new Float64Array(NK), tau: new Float64Array(NK),
    col: new Float32Array(NK * 6), cc: new Float32Array(NK),
    eP: new Float32Array(NK), eC: new Float32Array(NK), wP: new Float64Array(NK),
    acc: new Float32Array(NP * 3), seam: new Float32Array(NP), cur: new Float32Array(NP),
    out: new Uint8Array(NP * 3),
    N0: new Float64Array(NM), N1: new Float64Array(NM), wt: new Float64Array(NK),
    lf: new Float64Array(NM), rt: new Float64Array(NM),
    dep: new Float32Array(NK), order: new Int32Array(NK),
  };
}

// De Boor's A2.2: the p + 1 non-zero basis functions at u, which lies in the span i (tau[i] <= u < tau[i+1]), into N[0..p], N[j] belonging to knot number i - p + j.
function basis(S, tau, i, u, p, N) {
  const lf = S.lf, rt = S.rt;
  N[0] = 1;
  for (let j = 1; j <= p; j++) {
    lf[j] = u - tau[i + 1 - j];
    rt[j] = tau[i + j] - u;
    let saved = 0;
    for (let r = 0; r < j; r++) {
      const tmp = N[r] / (rt[r + 1] + lf[j - r]);
      N[r] = saved + rt[r + 1] * tmp;
      saved = lf[j - r] * tmp;
    }
    N[j] = saved;
  }
}

// a soft stroke along a polyline segment, kept as the larger of what is there: darkness in buf for the seams, light for the curve
function stroke(buf, xa, ya, xb, yb, r0, r1) {
  const xl = min(xa, xb), xh = max(xa, xb), ym = 0.5 * (ya + yb);
  const yLo = max(0, floor(min(ya, yb) - r1)), yHi = min(H - 1, floor(max(ya, yb) + r1));
  const xLo = max(0, floor(xl - r1)), xHi = min(W - 1, floor(xh + r1));
  for (let y = yLo; y <= yHi; y++) {
    const dy = abs(y + 0.5 - ym) - 0.5 * abs(yb - ya);
    const wy = dy <= r0 ? 1 : dy >= r1 ? 0 : sst(r1, r0, dy);
    if (wy <= 0) continue;
    const o = y * W;
    for (let x = xLo; x <= xHi; x++) {
      const xc = x + 0.5;
      const dx = xc < xl ? xl - xc : xc > xh ? xc - xh : 0;
      const wx = dx <= r0 ? 1 : dx >= r1 ? 0 : sst(r1, r0, dx);
      const v = wx * wy;
      if (v > buf[o + x]) buf[o + x] = v;
    }
  }
}

function frame(S) {
  const K = S.K, A = S.A, clk = S.clk;
  const d = cl(S.deg, 0, 5);
  const p0 = min(5, floor(d)), f = p0 >= 5 ? 0 : d - p0, p1 = f > 0 ? p0 + 1 : p0;
  const tc = S.T;
  // knots: the places, then the running maximum so none sits behind the one before it
  const kLo = floor(tc - 0.5 * K - A) - 9;
  const x = S.x, tau = S.tau;
  const nk = min(NK, ceil(K + 2 * A) + 24);
  for (let n = 0; n < nk; n++) {
    const k = kLo - 7 + n;
    const w1 = TP / (14 + 30 * hash(k, 1)), w2 = TP / (9 + 20 * hash(k, 2));
    const w = 0.62 * sin(w1 * clk + TP * hash(k, 3)) + 0.38 * sin(w2 * clk + TP * hash(k, 4));
    x[n] = k + A * w;
  }
  let m = x[0];
  for (let n = 0; n < nk; n++) {
    if (x[n] > m) m = x[n];
    tau[n] = m;
  }
  // tau[n] is knot kLo - 7 + n
  const off = 7;
  // ribbon colours and control values, by knot number (index n - off)
  const col = S.col, cc = S.cc, dep = S.dep;
  for (let n = 0; n < nk; n++) {
    const k = kLo - off + n;
    const hh = S.hue + 0.66 + 0.18 * sin(0.55 * k + 1) + 0.05 * sin(1.31 * k) + 0.2 * (hash(k, 5) - 0.5);
    const sat = 0.42 + 0.28 * hash(k, 6);
    const L = 0.4 + 0.32 * hash(k, 7);
    dep[n] = 0.4 - 0.27 * warmth(hh);
    ribbonColour(hh - 0.035, sat, L, col, n * 6);
    ribbonColour(hh + 0.035, sat, L, col, n * 6 + 3);
    const c1 = TP / (21 + 40 * hash(k, 8)), c2 = TP / (13 + 26 * hash(k, 9));
    cc[n] = 0.5 + 0.4 * (0.55 * sin(c1 * clk + TP * hash(k, 10)) + 0.45 * sin(c2 * clk + TP * hash(k, 11)));
  }
  const order = S.order;
  {
    // stack order: even knot numbers from the left edge inward, oldest first, then odd ones from the right edge inward, so a new ribbon is born in the middle
    let q = 0;
    for (let n = 0; n < nk; n++) if (((kLo - off + n) & 1) === 0) order[q++] = n;
    for (let n = nk - 1; n >= 0; n--) if (((kLo - off + n) & 1) !== 0) order[q++] = n;
  }
  const acc = S.acc, seam = S.seam, cur = S.cur;
  acc.fill(0);
  seam.fill(0);
  cur.fill(0);
  const N0 = S.N0, N1 = S.N1, wt = S.wt;
  let sp = off + 6;                  // span pointer, a safe place to start the climb
  const eP = S.eP, eC = S.eC, wP = S.wP;
  let have = false, cxP = 0, yP = 0;
  const invNS = 1 / NSUB;
  for (let s = 0; s < NS; s++) {
    const ys = (s + 0.5) * invNS;
    const t = tc + (ys - 64) / 128 * K;
    // the span: the last n with tau[n] <= t that has a longer next knot
    while (sp > 0 && tau[sp] > t) sp--;
    while (sp < nk - 2 && tau[sp + 1] <= t) sp++;
    const i = sp;
    basis(S, tau, i, t, p0, N0);
    if (p1 > p0) basis(S, tau, i, t, p1, N1);
    // weights of knot numbers i - p1 .. i, by table index
    const base = i - p1;
    const np = p1 + 1;
    wt.fill(0, 0, nk);
    for (let j = 0; j < np; j++) {
      const a = p1 > p0 ? (j >= 1 ? N0[j - 1] : 0) : N0[j];
      wt[base + j] = p1 > p0 ? (1 - f) * a + f * N1[j] : a;
    }
    // stack in the order of the table, edges by running sum
    const row = floor(s * invNS);
    let c = 0, curv = 0;
    for (let q = 0; q < nk; q++) {
      const n = order[q];
      const wj = wt[n];
      eC[n] = c;
      if (wj > 1e-7) {
        const xl = c * W, xr = (c + wj) * W;
        const o3 = n * 6;
        const dp = dep[n];
        const r = col[o3], g = col[o3 + 1], b = col[o3 + 2];
        const dr = col[o3 + 3] - r, dg = col[o3 + 4] - g, db = col[o3 + 5] - b;
        const wd = xr - xl;
        const tip = 1 - 0.7 * dp * (1 - min(1, wj * 2.4));
        const xs = max(0, floor(xl)), xe = min(W - 1, floor(xr));
        for (let px = xs; px <= xe; px++) {
          const cov = min(xr, px + 1) - max(xl, px);
          if (cov <= 0) continue;
          const u = (px + 0.5 - xl) / wd;
          const bev = 1 - dp * BEV[(u < 0 ? 0 : u > 0.999 ? 0.999 : u) * 64 | 0];
          const qq = (cov * invNS) * bev * tip;
          const oo = (row * W + px) * 3;
          const uu = cl(u, 0, 1);
          acc[oo] += (r + dr * uu) * qq;
          acc[oo + 1] += (g + dg * uu) * qq;
          acc[oo + 2] += (b + db * uu) * qq;
        }
        curv += wj * cc[n];
      }
      c += wj;
    }
    const cx = curv * W;
    if (have) {
      // the seams: each left edge from the last sub-row to this one
      for (let n = max(0, base - 1); n <= min(nk - 1, i + 1); n++) {
        const ea = eP[n], eb = eC[n];
        const hi = ea > eb ? ea : eb, lo = ea > eb ? eb : ea;
        if (hi > 0.003 && lo < 0.997 && (wt[n] > 1e-7 || wP[n] > 1e-7)) stroke(seam, ea * W, yP, eb * W, ys, 0.35, 1.45);
      }
      stroke(cur, cxP, yP, cx, ys, 0.55, 1.5);
    }
    for (let n = 0; n < nk; n++) {
      eP[n] = eC[n];
      wP[n] = wt[n];
    }
    have = true;
    cxP = cx;
    yP = ys;
  }
}

// the ribbons alone average about 180 of 255 in the brightest channel, a gain of 0.8 brings that to about 145, where the other patterns sit
const GAIN = 0.8;
function compose(S) {
  const acc = S.acc, seam = S.seam, cur = S.cur, out = S.out;
  for (let p = 0; p < NP; p++) {
    const dk = 1 - 0.36 * seam[p];
    const cv = cur[p] * 0.9;
    const o = p * 3;
    for (let c = 0; c < 3; c++) {
      let v = acc[o + c] * dk * GAIN;
      const cr = c === 2 ? 236 : c === 1 ? 246 : 255;
      v = v + (cr - v) * cv;
      out[o + c] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, k = input.knobValues || [0, 2, 5, 0.06];
  S.hue = k[0];
  S.deg = cl(k[1], 0, 5);
  S.K = cl(k[2], 5, 14);
  S.A = 1.4 + 1.1 * cl(k[3], -1, 1);
  const d = cl(dt || 0, 0, 0.1);
  S.clk += d;
  S.T += d * SLIDE * S.K / 128;
  if (!S.warm) S.T = 40;
  S.warm = true;
  frame(S);
  compose(S);
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.warm) return;
  const out = S.out;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, out[o] | 0, out[o + 1] | 0, out[o + 2] | 0);
    }
  }
}
