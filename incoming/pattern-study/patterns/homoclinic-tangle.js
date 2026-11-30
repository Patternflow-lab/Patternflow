// ===== Patternflow pattern =====
// Title:   Homoclinic Tangle
// Family:  homoclinic
// Idea:    The stable and unstable manifolds of the saddle point of a kicked rotor are grown from the saddle and drawn as glowing curves, ember and gold for the unstable ones and ice and cyan for the stable ones, that cross each other again and again and flash white where they meet, while the kick strength swells the picture from one thin lobe to a thick weave of interleaved lobes.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the homoclinic tangle (Henri Poincare, 1890, in his prize essay on the three-body problem), the horseshoe inside it (Stephen Smale, 1960s), the kicked rotor or standard map (Boris Chirikov and John Taylor, about 1969), growing a one-dimensional manifold by mapping a short segment and refining it (Bernd Krauskopf and Hinke Osinga with others, 1990s), the finite-time Lyapunov exponent (1990s), all from memory, pattern round 295
// Round:   297
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Kick=0..4, Growth=-2..2, Twist=-0.5..0.45
//
// Knob 1: Hue. Turns every colour round the grey axis, so the white crossings stay white. At the opening value 0 the unstable curves run from gold at the saddle to ember orange at their far ends, the stable ones from pale cyan to azure, on a navy ground; at 0.25 they are magenta and green on a plum ground, at 0.5 the ends swap sides and the ground turns brown.
// Knob 2: Kick. The centre of the kick strength K, which is how far the saddle stretches (its trace is 2 + K): 1.2 at 0, 1.74 at 1, 2.03 at the opening value 2, 2.45 at 4. K wanders by up to 0.22 on a 71 s beat and 0.16 on a 114 s beat round that centre and is held between 0.97 and 2.7. Near 1 the two families hug each other in one thin lobe round the island; past 2 the lobes stretch into fingers that interleave and fold.
// Knob 3: Growth. How far the manifolds have grown: the length of curve drawn from the saddle, all four branches together, 400 LEDs at -2, 894 at the opening value 0, 2000 at +2 (about 6 map iterations to 11 at K near 2). At large K the length is cut by (2.1 / K) to the power 1.8, 0.63 of it at K 2.7, so the weave stays readable. A stretch that runs within 2 LEDs of an older stretch of its own family is dimmed.
// Knob 4: Twist. Adds a second kick to the angle step, x' = x + p' + (c / 2 pi) sin(2 pi p'), with c the knob: -0.5 to 0.45, 0.06 at the opening value. K at the saddle does not change with it. Negative values tear the island open and send long elliptical loops across the whole panel, 0 is the plain standard map, positive values grow the island and calm the picture to a narrow tangle round one S curve (K is raised by 1 + c / 2 above zero to keep a tangle).

const W = 64, H = 128, NPX = W * H;
const { floor, sin, cos, sqrt, abs, min, max, exp, log, pow, random } = Math;
const TAU = 6.283185307179586;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// How it works. The map is p1 = p + f(x), x1 = x + g(p1) on the torus (x and p taken mod 1, drawn 64 LEDs for x and 128 for p, so the whole torus is the panel and the picture wraps at every edge). The kick f is (K/2pi) times sin(2 pi x) plus a second harmonic of amplitude 0.16 +- 0.12 (89.7 s) whose phase turns once in 157.3 s; g(p) = p + (c/2pi) sin(2 pi p). Both maps are area preserving and have exact inverses. The saddle is the zero of f that rises. Each of the four branches (two unstable, two stable) is grown from a 0.0012 long segment along the eigenvector of the saddle, by mapping the polyline once per level and inserting points, interpolated on the previous level and mapped once, wherever a chord grows longer than 0.6 LED; the unstable ones with the map, the stable ones with its inverse. That is exact up to the 0.0012 segment being straight. Checked offline: the image of a point of a branch lies on the branch within 0.03 LED, and for the plain map the stable branches equal the unstable ones under R(x, p) = (-x, p + f(x)) within 0.01 LED. Cosmetic: the colours, the beads of light that run out along the unstable curves and in along the stable ones (10 LED/s), the halo, the ground, the wandering soft lights, and the slow drift of the view over the torus (0.5 and 0.6 LED/s). The ground is the finite-time Lyapunov exponent of the same map over 5 iterations, stretched between the 10th and 92nd percentile of the panel, so chaotic regions are lit and islands are dark.

// ---- the map -------------------------------------------------------------
// p1 = p + f(x);  x1 = x + g(p1).  f is the kick, g the twist. Both live on the torus (x and p mod 1).
let FA = 0.3, A2 = 0, CPH = 1, SPH = 0, CT = 0, CTT = 0, XS = 0;
let RX = 0, RY = 0;

function kick(x) {
  const s = sin(TAU * x), c = cos(TAU * x);
  return FA * (s + A2 * (2 * s * c * CPH + (1 - 2 * s * s) * SPH));
}
function stepF(x, p) {
  const p1 = p + kick(x);
  RX = x + (CT !== 0 ? p1 + CTT * sin(TAU * p1) : p1);
  RY = p1;
}
function stepB(x, p) {
  const x0 = x - (CT !== 0 ? p + CTT * sin(TAU * p) : p);
  RY = p - kick(x0);
  RX = x0;
}

// ---- growing a manifold --------------------------------------------------
const NMAX = 14000;
const BUF = [0, 1].map(() => ({ x: new Float64Array(NMAX), y: new Float64Array(NMAX), n: 0 }));
const THR2 = 0.6 * 0.6; // chords longer than 0.6 LED are split
let OUT = BUF[0], PREV = BUF[1], CUM = 0, LT = 0, STOP = false;

function emit(x, y) {
  const n = OUT.n;
  if (n >= NMAX) { STOP = true; return; }
  if (n > 0) {
    const dx = (x - OUT.x[n - 1]) * W, dy = (y - OUT.y[n - 1]) * H;
    CUM += sqrt(dx * dx + dy * dy);
  }
  OUT.x[n] = x; OUT.y[n] = y; OUT.n = n + 1;
  if (CUM >= LT) STOP = true;
}
// Split the interval a-b of the previous level (images ia, ib) until every chord of the new level is short.
let STEP = stepF;
function refine(ax, ay, bx, by, iax, iay, ibx, iby, depth) {
  const dx = (ibx - iax) * W, dy = (iby - iay) * H;
  if (dx * dx + dy * dy <= THR2 || depth > 13 || STOP) return;
  const mx = 0.5 * (ax + bx), my = 0.5 * (ay + by);
  STEP(mx, my);
  const imx = RX, imy = RY;
  refine(ax, ay, mx, my, iax, iay, imx, imy, depth + 1);
  if (STOP) return;
  emit(imx, imy);
  refine(mx, my, bx, by, imx, imy, ibx, iby, depth + 1);
}

// Grow W^u (forward = true) or W^s (inverse map) from the saddle until it is lt LEDs long.
// The seed is a segment seed long along the eigenvector (vx, vp); each level maps the previous polyline once and adds points where the image stretched.
function grow(forward, vx, vp, seed, lt) {
  STEP = forward ? stepF : stepB;
  LT = lt;
  PREV = BUF[0]; OUT = BUF[1];
  PREV.x[0] = XS; PREV.y[0] = 0;
  PREV.x[1] = XS + seed * vx; PREV.y[1] = seed * vp;
  PREV.n = 2;
  for (let lev = 0; lev < 20; lev++) {
    OUT.n = 0; CUM = 0; STOP = false;
    STEP(PREV.x[0], PREV.y[0]);
    let iax = RX, iay = RY;
    emit(iax, iay);
    for (let i = 0; i + 1 < PREV.n && !STOP; i++) {
      STEP(PREV.x[i + 1], PREV.y[i + 1]);
      const ibx = RX, iby = RY;
      refine(PREV.x[i], PREV.y[i], PREV.x[i + 1], PREV.y[i + 1], iax, iay, ibx, iby, 0);
      if (!STOP) emit(ibx, iby);
      iax = ibx; iay = iby;
    }
    const t = PREV; PREV = OUT; OUT = t;
    if (CUM >= lt) break;
  }
  return PREV; // the finished polyline
}

// ---- the faint ground: finite-time Lyapunov exponent of the same map -------
function ftle(x, p, n) {
  let a = 1, b = 0, c = 0, d = 1;
  for (let i = 0; i < n; i++) {
    const th = TAU * x, s = sin(th), co = cos(th);
    const cs2 = 1 - 2 * s * s, sn2 = 2 * s * co;
    const f = FA * (s + A2 * (sn2 * CPH + cs2 * SPH));
    const fp = FA * TAU * (co + 2 * A2 * (cs2 * CPH - sn2 * SPH));
    const p1 = p + f;
    let gp = 1;
    if (CT !== 0) {
      x = x + p1 + CTT * sin(TAU * p1);
      gp = 1 + CT * cos(TAU * p1);
    } else x = x + p1;
    p = p1;
    // M = J M with J = [[1 + g' f', g'], [f', 1]]
    const j11 = 1 + gp * fp, j12 = gp, j21 = fp;
    const na = j11 * a + j12 * c, nb = j11 * b + j12 * d, nc = j21 * a + c, nd = j21 * b + d;
    a = na; b = nb; c = nc; d = nd;
  }
  const F = a * a + b * b + c * c + d * d;
  const s2 = 0.5 * (F + sqrt(max(0, F * F - 4)));
  return 0.5 * log(s2) / n;
}

const PER = [71.3, 113.9, 89.7, 157.3, 61.1, 131.9, 97.1];
// Soft lights that wander over the torus: [x turns per second, y turns per second, radius in LEDs]; periods 28 to 72 s, none dividing another.
const BL = [[1 / 37.1, 1 / 51.3, 11], [-1 / 43.9, 1 / 33.7, 14], [1 / 29.3, -1 / 41.9, 10], [-1 / 53.3, 1 / 67.1, 13], [1 / 61.7, -1 / 27.7, 15], [-1 / 31.7, 1 / 59.9, 12], [1 / 47.3, 1 / 38.3, 16], [-1 / 71.9, -1 / 45.1, 11]];
const EXX = new Float32Array(W), EYY = new Float32Array(H);
function wander(S, t, out) {
  out.fill(0);
  for (let b = 0; b < BL.length; b++) {
    const cx = W * (S.ph[8 + b] / TAU + BL[b][0] * t), cy = H * (S.ph[16 + b] / TAU + BL[b][1] * t), sx = BL[b][2], sy = 1.7 * BL[b][2];
    for (let x = 0; x < W; x++) {
      let d = abs(x + 0.5 - cx) % W; if (d > W / 2) d = W - d;
      EXX[x] = exp(-d * d / (2 * sx * sx));
    }
    for (let y = 0; y < H; y++) {
      let d = abs(y + 0.5 - cy) % H; if (d > H / 2) d = H - d;
      EYY[y] = exp(-d * d / (2 * sy * sy));
    }
    for (let y = 0; y < H; y++) { const e = EYY[y]; if (e < 0.01) continue; for (let x = 0; x < W; x++) out[y * W + x] += e * EXX[x]; }
  }
  for (let i = 0; i < NPX; i++) out[i] = 1 - exp(-1.3 * out[i]);
}

function wob(S, i) { return sin(TAU * S.t / PER[i] + S.ph[i]); }

export function setup(params) {
  const ph = [];
  for (let i = 0; i < 24; i++) ph.push(random() * TAU);
  params.s = {
    t: 0, k: [0, 2, 0, 0.06], ph,
    bU: new Float32Array(NPX), bS: new Float32Array(NPX), hU: new Float32Array(NPX), hS: new Float32Array(NPX), qU: new Float32Array(NPX), qS: new Float32Array(NPX), gU: new Float32Array(NPX), gS: new Float32Array(NPX), uU: new Float32Array(NPX), iU: new Float32Array(NPX), uS: new Float32Array(NPX), iS: new Float32Array(NPX), tmp: new Float32Array(NPX), gb: new Float32Array(NPX),
    gr: new Float32Array(NPX), hist: new Int32Array(60), lastT: 0, lo: -1, hi: -1, wd: new Float32Array(NPX), cv: [0, 1, 2, 3].map(() => ({ x: new Float64Array(NMAX), y: new Float64Array(NMAX), n: 0 })),
  };
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s;
  S.t += cl(dt || 0, 0, 0.1);
  S.k = input.knobValues || [0, 2, 0, 0.06];
}

// Draw one polyline of a manifold into an intensity buffer b (and the colour parameter in h).
function paint(P, b, h, q, ub, ib, cid, ox, oy, lt, dirOut, t, fd, phs) {
  const n = P.n, R0 = 0.5, R1 = 1.4;
  let u = 0;
  let xa = (P.x[0] - XS + ox) * W, ya = (oy - P.y[0]) * H;
  for (let i = 1; i < n; i++) {
    const xb = (P.x[i] - XS + ox) * W, yb = (oy - P.y[i]) * H;
    const ex = xb - xa, ey = yb - ya, len2 = ex * ex + ey * ey, len = sqrt(len2);
    const f = u / lt;
    u += len;
    if (len2 > 1e-9) {
      const wx = W * floor(xa / W), wy = H * floor(ya / H);
      const ax = xa - wx, ay = ya - wy, bx = xb - wx, by = yb - wy;
      // brightness along the curve: pulses run out along W^u and in along W^s
      const pu = pow(0.5 + 0.5 * cos(TAU * (u / 85 - dirOut * t / 8.5 + phs)), 4);
      // a stretch that would run within about 2 LEDs of an older stretch of the same family is dimmed, so close bundles of filaments thin out to their oldest line
      const mx = floor(0.5 * (ax + bx)), my = floor(0.5 * (ay + by));
      let nc = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const r = ((my + dy) & 127) * W;
        for (let dx = -1; dx <= 1; dx++) {
          const kk = r + ((mx + dx) & 63);
          if (b[kk] > 0.5 && (ib[kk] !== cid || abs(ub[kk] - u) > 14)) nc++;
        }
      }
      const br = (0.68 + 0.32 * pu) * (0.4 + 0.6 * sm(0, 45, u)) * (1 - fd * sm(0.5, 1, f)) * sm(1.0, 0.92, f) * (1 - 0.7 * min(1, nc / 3));
      const x0 = floor(min(ax, bx) - R1), x1 = floor(max(ax, bx) + R1), y0 = floor(min(ay, by) - R1), y1 = floor(max(ay, by) + R1);
      for (let iy = y0; iy <= y1; iy++) {
        const cy = iy + 0.5, row = (iy & 127) * W;
        for (let ix = x0; ix <= x1; ix++) {
          const cx = ix + 0.5;
          let tt = ((cx - ax) * ex + (cy - ay) * ey) / len2;
          tt = tt < 0 ? 0 : tt > 1 ? 1 : tt;
          const dx = ax + tt * ex - cx, dy = ay + tt * ey - cy, dd = dx * dx + dy * dy;
          if (dd < R1 * R1) {
            const d = sqrt(dd);
            const v = (d < R0 ? 1 : 1 - sm(R0, R1, d)) * br;
            const k = row + (ix & 63);
            if (v > b[k]) { b[k] = v; h[k] = f; q[k] = pu; ub[k] = u; ib[k] = cid; }
          }
        }
      }
    }
    xa = xb; ya = yb;
  }
}

// A soft halo: the line buffer blurred twice with [1 2 1] across and down (wrapping, as the torus does).
function glow(src, dst, tmp, passes) {
  for (let pass = 0; pass < passes; pass++) {
    const a = pass === 0 ? src : dst;
    for (let y = 0; y < H; y++) {
      const r = y * W;
      for (let x = 0; x < W; x++) tmp[r + x] = 0.25 * a[r + ((x + W - 1) & 63)] + 0.5 * a[r + x] + 0.25 * a[r + ((x + 1) & 63)];
    }
    for (let y = 0; y < H; y++) {
      const r = y * W, up = ((y + H - 1) & 127) * W, dn = ((y + 1) & 127) * W;
      for (let x = 0; x < W; x++) dst[r + x] = 0.25 * tmp[up + x] + 0.5 * tmp[r + x] + 0.25 * tmp[dn + x];
    }
  }
}

// Set the map for one frame and return the unit eigenvectors of the saddle, [unstable x, p, stable x, p].
// K is the trace excess of the saddle (its trace is 2 + K) whatever the twist and the harmonic are, so it always means the same thing.
function configure(K, a2, phi, c) {
  A2 = a2; CPH = cos(phi); SPH = sin(phi); CT = c; CTT = c / TAU;
  let th = 0;
  for (let i = 0; i < 8; i++) {
    const f = sin(th) + A2 * sin(2 * th + phi), fd = cos(th) + 2 * A2 * cos(2 * th + phi);
    th -= f / fd;
  }
  XS = th / TAU; // the saddle sits at (XS, 0), where the kick is zero and rising
  const G = 1 + CT, F0 = cos(th) + 2 * A2 * cos(2 * th + phi);
  FA = K / (G * F0) / TAU;
  const Fp = K / G; // f'(XS)
  const tr = 2 + G * Fp, lam = 0.5 * (tr + sqrt(tr * tr - 4)), lams = 1 / lam;
  // J = [[1 + G F, G], [F, 1]] has the eigenvectors (G, lambda - 1 - G F)
  let ux = G, up = lam - 1 - G * Fp, sx = G, sp = lams - 1 - G * Fp;
  const nu = sqrt(ux * ux + up * up), ns = sqrt(sx * sx + sp * sp);
  return [ux / nu, up / nu, sx / ns, sp / ns];
}

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const t = S.t, kn = S.k;
  // ---- slow variables
  const kc = 1.2 + 1.25 * pow(cl(kn[1], 0, 4) / 4, 0.6);
  const c = cl(kn[3], -0.5, 0.45);
  // a positive twist leaves less of the torus chaotic, so the kick is raised with it
  const K = cl(kc + 0.22 * wob(S, 0) + 0.16 * wob(S, 1), 0.97, 2.7) * (1 + 0.5 * max(0, c));
  const a2 = 0.16 + 0.12 * wob(S, 2);
  const phi = TAU * t / PER[3] + S.ph[3];
  const px = 0.5 + 0.0078 * t + 0.05 * wob(S, 4), py = 0.5 + 0.0048 * t + 0.04 * wob(S, 5);
  const E = configure(K, a2, phi, c), ux = E[0], up = E[1], sx = E[2], sp = E[3];

  // the visible length of all four branches together: 400 LEDs at -2 to 2000 at +2, drawn shorter when K is large so the tangle stays readable
  const lt = 400 * pow(5, (cl(kn[2], -2, 2) + 2) / 4) * min(1, pow(2.1 / K, 1.8));
  // both branches of both manifolds, each a little more than half the length asked for
  const lb = 0.28 * lt;
  const bU = S.bU, bS = S.bS, hU = S.hU, hS = S.hS, qU = S.qU, qS = S.qS;
  bU.fill(0); bS.fill(0);
  const fd = 0.2 + 0.25 * sm(1.9, 2.7, K);
  for (let k = 0; k < 4; k++) {
    const fwd = k < 2, sg = k & 1 ? -1 : 1;
    const P = grow(fwd, sg * (fwd ? ux : sx), sg * (fwd ? up : sp), 1.2e-3, lb);
    const C = S.cv[k], n = P.n;
    C.x.set(P.x.subarray(0, n)); C.y.set(P.y.subarray(0, n)); C.n = n;
    if (fwd) paint(C, bU, hU, qU, S.uU, S.iU, k, px, py, lb, 1, t, fd, 0.5 * (k & 1));
    else paint(C, bS, hS, qS, S.uS, S.iS, k, px, py, lb, -1, t, fd, 0.5 * (k & 1));
  }
  glow(bU, S.gU, S.tmp, 2); glow(bS, S.gS, S.tmp, 2);

  // ground: the finite-time Lyapunov exponent over 5 iterations, stretched between its 10th and 92nd percentile over the panel
  const gr = S.gr, hist = S.hist;
  hist.fill(0);
  for (let iy = 0; iy < H; iy++) {
    const p = py - (iy + 0.5) / H;
    for (let ix = 0; ix < W; ix++) {
      const x = XS + (ix + 0.5) / W - px;
      const l = ftle(x, p, 5);
      gr[iy * W + ix] = l;
      if (((ix + iy) & 3) === 0) hist[cl((l * 60) | 0, 0, 59)]++;
    }
  }
  let acc = 0, q1 = 0, q2 = 0;
  const tot = (NPX / 4) | 0;
  for (let b = 0; b < 60; b++) {
    acc += hist[b];
    if (q1 === 0 && acc >= 0.1 * tot) q1 = b / 60;
    if (q2 === 0 && acc >= 0.92 * tot) q2 = (b + 1) / 60;
  }
  const dtF = max(0, t - S.lastT); S.lastT = t;
  if (S.lo < 0) { S.lo = q1; S.hi = max(q2, q1 + 0.16); }
  const ka = 1 - exp(-dtF / 1.5);
  S.lo += (q1 - S.lo) * ka; S.hi += (max(q2, q1 + 0.16) - S.hi) * ka;
  const lo = S.lo, inv = 1 / max(0.12, S.hi - S.lo);
  for (let i = 0; i < NPX; i++) { const v = (gr[i] - lo) * inv; gr[i] = v < 0 ? 0 : v > 1 ? 1 : v * v * (3 - 2 * v); }
  glow(gr, S.gb, S.tmp, 1);

  const wd = S.wd, gU = S.gU, gS = S.gS, gb = S.gb;
  wander(S, t, wd);
  // hue knob: a rotation about the grey axis, so greys and the white-hot crossings stay white
  const ang = TAU * kn[0], ca = cos(ang), sa = sin(ang), k3 = 0.5773503 * sa, om = (1 - ca) / 3;
  const m00 = ca + om, m01 = om - k3, m02 = om + k3, m10 = om + k3, m11 = ca + om, m12 = om - k3, m20 = om - k3, m21 = om + k3, m22 = ca + om;
  for (let i = 0; i < NPX; i++) {
    const wl = wd[i], g = gb[i], gw = 0.35 + 0.85 * wl, lg = 0.5 + 0.5 * wl;
    const u = bU[i], s = bS[i], hu = hU[i], hs = hS[i], qu = qU[i], qs = qS[i];
    // W^u: gold at the saddle to ember at its far end; W^s: cyan to azure; the beads run towards white
    const ur = 1, ug = 0.82 - 0.38 * hu + 0.15 * qu, ub = 0.18 - 0.14 * hu + 0.45 * qu;
    const sr = 0.35 - 0.27 * hs + 0.5 * qs, sg = 0.95 - 0.4 * hs + 0.05 * qs, sb = 1;
    const dn = gU[i] + gS[i], m = max(u, s) * lg, wu = m > 0 ? sm(0.3, 0.7, u / (u + s)) : 0, cr = u * s, w = cr * cr * 0.7 + cr * 0.1;
    const gk = (1 - min(1, m)) * gw;
    const hl = 0.26 * lg * (1 - 0.9 * sm(0.3, 0.8, dn));
    let r = (0.05 * g * g) * gk + m * (wu * ur + (1 - wu) * sr) + w + hl * (gU[i] * 1 + gS[i] * 0.15);
    let gg = (0.03 + 0.11 * g) * gk + m * (wu * ug + (1 - wu) * sg) + w + hl * (gU[i] * 0.5 + gS[i] * 0.65);
    let b = (0.11 + 0.16 * g) * gk + m * (wu * ub + (1 - wu) * sb) + w + hl * (gU[i] * 0.08 + gS[i] * 1);
    const rr = m00 * r + m01 * gg + m02 * b, g2 = m10 * r + m11 * gg + m12 * b, bb = m20 * r + m21 * gg + m22 * b;
    display.setPixel(i & 63, i >> 6, cl(rr, 0, 1) * 255 | 0, cl(g2, 0, 1) * 255 | 0, cl(bb, 0, 1) * 255 | 0);
  }
}
