// ===== Patternflow pattern =====
// Title:   Ultrametric Balls
// Family:  padic
// Idea:    The p-adic integers drawn as a tree of nested discs, each ball holding its p children on a ring, while the camera falls for ever into one p-adic number whose digits are the Hensel lift of a square root.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: p-adic numbers and Hensel's lemma (Kurt Hensel, 1897) with Newton steps for the lift, the balls of Z_p as an ultrametric space, Descartes' circle theorem for the ornaments, all from memory, pattern round 303
// Round:   305
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Prime=2..7, Fall=-1..2, Twist=-1..1
//
// Knob 1: Hue. Turns every colour round the wheel, 1 is one full turn. The ground of the big balls is always a deep cool colour, ink indigo, violet or teal at V 0.14 to 0.27, and only the beads and rims carry the hue. At the opening value 0 a digit is one of teal, rose, indigo, green, magenta, azure and violet: p = 2 uses indigo and rose, p = 3 adds teal, p = 5 adds magenta and green, p = 7 uses all seven. At 0.25 the beads run through red, lime and orange on a blue-green ground, at 0.5 through green, yellow and blue on teal, at 0.75 through sky blue, violet and red on indigo. Every level of the tree also turns its palette by an amount of its own, up to 0.15 of a turn either way, and a slow wander of up to 0.16 (periods 97.1 and 53.9 s) sits on top.
// Knob 2: Prime. 2 to 7, opening at 2, and the tree is the one of p = 2 below 2.5, p = 3 up to 4, p = 5 up to 6 and p = 7 above, with 0.1 of play at each edge. Each ball holds p discs on a ring, each a share r = sin(pi/p) / (1 + sin(pi/p)) of its radius, 0.500, 0.464, 0.370 and 0.303, so the zoom from one level to the next is 2.00, 2.16, 2.70 and 3.30. At p = 2 five or six levels show at once as a chain of stacked discs, at p = 7 two levels show, as flowers of seven. A change of prime fades from the old tree to the new in 1.4 s.
// Knob 3: Fall. -1 to 2, opening at 0. The zoom in e-folds a second: 0.3 + 0.7 k below 0 and 0.3 + 0.35 k above, so -0.4 at -1 (the camera rises out of the tree), 0 at -0.43 (the picture stands and only the roll and the drift move), 0.3 at the opening value (a factor 1.35 a second, a new level every 2.3 s at p = 2 and every 4.0 s at p = 7) and 1.0 at 2. The speed breathes by 22 percent on 37.1 s and 12 percent on 89.3 s.
// Knob 4: Twist. -1 to 1, opening at 0.06. Radians of turn per e-fold of fall. The camera turns with the ring of the level it is in, at K4 times the zoom rate: 0.3 rad/s (17 degrees a second) at 1 with the opening Fall, the other way at -1, one degree a second at the opening value. Each ring is turned against its parent by K4 ln(1/r) plus a fixed amount of its own, up to 0.9 rad either way by the level's number, which is why the chain of balls meanders and, with a twist, winds into a spiral. A slow roll of 0.045 rad/s, a wander of up to 0.94 rad (periods 71.3, 127.9 and 43.7 s) and a pan of the view off the number by up to 20 LEDs across and 33 down (periods 83.1, 47.3, 109.7 and 61.9 s) are on at every setting.
//
// Exact: the tree of Z_p. The ball of radius p^-k round an integer a is the set of integers congruent to a mod p^k, and it splits into p balls of the next size by the next digit, so any two balls are nested or disjoint. Each ball is a disc with its p children on a ring, equal, touching each other and the parent from inside, which is the radius share r above (two side by side for p = 2). Every LED walks down that tree in closed form, choosing the child by angle, at most 40 levels, working in the frame of a ball a few levels above the camera so that the floats stay exact however deep the fall goes. The camera sits at the number whose digits d_k are the root of x^2 = a in Z_p, lifted by Hensel's lemma with BigInt Newton steps that double the correct digits: x^2 = 17 in Z_2, x^2 = -2 in Z_3, x^2 = -1 in Z_5, x^2 = 2 in Z_7 (digits 3, 1, 2, 6, 1, 2 and on for p = 7). The digits are exact to thousands of places, extended when the fall needs more. The zoom is 1/r a level, the white ringed discs are the real ancestors of the number, and above level 0, where Z_p has no parent, the chain goes on with the digits of the conjugate root -x so that a rise never retraces. Dressing: the colour of a ball (digit, a hash of its level, the wander), the split of every ball into a dark ground and the luminous beads, the lens shading, the glow just inside each rim, the rims, the thin guide circle through the children's centres and the deep tint a gap takes from the wedge it lies in. The ornaments are not balls of Z_p. The pearl in the hole of the ring and the p satellites that touch the parent and two neighbours (Descartes' circle theorem gives their size) fill the gaps with dim discs that carry the same ring again, so no stretch of the panel is flat. The turn of each level's ring by a hashed angle, the roll, the pan and the speed breathing are choices of picture, not of the tree.

const W = 64, H = 128, NP = W * H;
const { floor, ceil, min, max, abs, exp, log, pow, sqrt, sin, cos, atan2, random, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const PRIMES = [2, 3, 5, 7];
// the number fallen into, one per prime: the root of x^2 = a in Z_p
const RADICAND = [17, -2, -1, 2];
const S0 = 27; // LEDs: radius of the ball at the camera's own level, when the fractional level is 0
const NG = 6; // most levels above the camera that are climbed to find a ball that covers the whole panel
const COVER = 74; // LEDs from the middle to the farthest corner is 71.6, and the view pans off the number by up to 38 more
const WEDGE = 0.4; // how far a gap is mixed toward the deep colour of its wedge
const GLOW = 0.4; // how strongly a child's light spills into the gap round it
const GUIDE = 0.22; // opacity of the guide circle through the children's centres
const ORN_P = 0.55; // brightness of an ornament disc against the ground of a ball of Z_p
const ORN_K = 0.55; // and of the balls inside an ornament
const LEVEL_HUE = 0.3; // spread of the palette's turn from one level of the tree to the next, in turns
const JITTER = 0.9; // radians: how far each level's own turn of its ring may stray either way
const NR = 72;
const MINR = 0.5; // a ball smaller than this (radius in LEDs) is not drawn

// ---- the hand-made palette, one entry a digit: hue (turns), saturation, value of the luminous colour of a small ball ----
const PAL = [
  [0.5, 0.8, 0.95], [0.92, 0.66, 1], [0.655, 0.8, 1], [0.4, 0.7, 0.9], [0.81, 0.74, 1], [0.575, 0.75, 1], [0.765, 0.66, 1],
];
// which palette entries a prime uses, kept apart so neighbours on the ring differ
const PAL_OF = [[2, 1], [2, 0, 1], [2, 0, 1, 4, 3], [0, 1, 2, 3, 4, 5, 6]];

function hsv(h, s, v, o, k) {
  h -= floor(h);
  const i = floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f));
  const m = i % 6;
  o[k] = m === 0 || m === 5 ? v : m === 1 ? q : m === 2 || m === 3 ? p : t;
  o[k + 1] = m === 0 ? t : m === 1 || m === 2 ? v : m === 3 ? q : p;
  o[k + 2] = m === 0 || m === 1 ? p : m === 2 ? t : m === 3 || m === 4 ? v : q;
}

// ---- Hensel lifting with BigInt ----
const B0 = BigInt(0), B1 = BigInt(1), B2 = BigInt(2);
const bmod = (v, M) => {
  const r = v % M;
  return r < B0 ? r + M : r;
};
const bpow = (b, e) => {
  let r = B1, x = b;
  while (e > 0) {
    if (e & 1) r *= x;
    x *= x;
    e >>= 1;
  }
  return r;
};
// inverse of the unit u modulo p^k, by Newton steps that double the digits
function unitInv(u, p, k) {
  const P = BigInt(p);
  let y = B1;
  const um = bmod(u, P);
  while (bmod(um * y, P) !== B1) y += B1;
  let prec = 1;
  while (prec < k) {
    prec = min(2 * prec, k);
    y = bmod(y * (B2 - u * y), bpow(P, prec));
  }
  return y;
}
// the root of x^2 = a in Z_p, as an integer modulo p^n: Newton steps from a residue, each doubling the number of correct digits
function lift(p, a, n) {
  const P = BigInt(p), A = BigInt(a);
  let x = B1, prec = 1;
  if (p === 2) prec = 4; // 1 - 17 = -16, so 1 is a root modulo 2^4
  else while (bmod(x * x - A, P) !== B0) x += B1;
  while (prec < n) {
    if (p === 2) {
      // 2x is not a unit in Z_2: (a - x^2)/2 is exact, and x is odd
      prec = min(2 * prec - 2, n);
      x = bmod(x + ((A - x * x) / B2) * unitInv(x, 2, prec), bpow(P, prec));
    } else {
      prec = min(2 * prec, n);
      x = bmod(x - (x * x - A) * unitInv(B2 * x, p, prec), bpow(P, prec));
    }
  }
  return x;
}
function digitsOf(x, p, n) {
  const P = BigInt(p), out = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    out[i] = Number(x % P);
    x /= P;
  }
  return out;
}

// One tree: the geometry of its ring and the digits of the number.
function mkTree(i) {
  const p = PRIMES[i], sn = sin(PI / p), r = sn / (1 + sn), beta = -PI / 2;
  const cs = new Float64Array(p), ss = new Float64Array(p);
  for (let d = 0; d < p; d++) {
    cs[d] = cos(beta + (TAU * d) / p);
    ss[d] = sin(beta + (TAU * d) / p);
  }
  // the circle tangent to the parent and to two touching children (Descartes' circle theorem)
  const kc = 1 / r, rs = 1 / (-1 + 2 * kc + 2 * sqrt(max(0, kc * kc - 2 * kc)));
  const csS = new Float64Array(p), ssS = new Float64Array(p);
  for (let d = 0; d < p; d++) {
    csS[d] = cos(beta + (TAU * (d + 0.5)) / p);
    ssS[d] = sin(beta + (TAU * (d + 0.5)) / p);
  }
  return { i, p, r, rho: 1 - r, rc: 1 - 2 * r, rs, csS, ssS, lnr: -log(r), beta, cs, ss, D: new Uint8Array(0), E: new Uint8Array(0), n: 0, off: 0.3 + 0.7 * random(), L: 0, nterm: 0 };
}
// digits for levels up to need, above and below zero (below: the conjugate root, since Z_p has no parent ball)
function ensure(T, need) {
  if (T.n >= need) return;
  const n = max(need + 64, 2 * T.n, 300), p = T.p;
  const x = lift(p, RADICAND[T.i], n), M = bpow(BigInt(p), n);
  T.D = digitsOf(x, p, n);
  T.E = digitsOf(bmod(M - x, M), p, n);
  T.n = n;
}
// a fixed pseudo-random number in 0..1 for each whole level, so no pair of levels is a whole number of steps apart in colour
function lvh(l) {
  let a = Math.imul(l | 0, 0x9e3779b1) ^ 0x7f4a7c15;
  a ^= a >>> 15;
  a = Math.imul(a, 0x2c1b3c6d);
  a ^= a >>> 12;
  a = Math.imul(a, 0x297a2d39);
  a ^= a >>> 15;
  return (a >>> 0) / 4294967296;
}
const dg = (T, k) => (k >= 0 ? T.D[k] : T.E[-k - 1]);

export function setup(params) {
  const ph = () => TAU * random();
  params.s = {
    t: 0, init: false, U: 0, k: [0, 2, 0, 0.06], ks: [0, 2, 0, 0.06],
    trees: PRIMES.map((_, i) => mkTree(i)), cur: 0, prev: -1, fade: 1, v: 0.3, gam: 0,
    ph: [ph(), ph(), ph(), ph(), ph(), ph(), ph(), ph()],
    pal: new Float32Array(41 * 105), hue: 0, bufA: new Float32Array(NP * 3), bufB: new Float32Array(NP * 3),
    cd: new Uint8Array(64), rcA: new Float64Array(NR), rsA: new Float64Array(NR), angs: new Float64Array(NR), cxs: new Float64Array(NG + 1), cys: new Float64Array(NG + 1), bc: new Float64Array(3),
    om: 0, bri: 1, huew: 0, panx: 0, pany: 0,
  };
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kn = input.knobValues || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  const first = !S.init;
  S.init = true;
  S.t += d;
  const t = S.t, ph = S.ph;
  S.k = kn;
  const ka = first ? 1 : 1 - exp(-d / 0.12);
  for (let i = 0; i < 4; i++) S.ks[i] += (kn[i] - S.ks[i]) * ka;
  const k2 = cl(kn[1], 2, 7), k3 = cl(S.ks[2], -1, 2), k4 = cl(S.ks[3], -1, 1);

  // which prime: thresholds with a little hysteresis
  const bounds = [2.5, 4, 6];
  let ip = first ? 0 : S.cur;
  while (ip > 0 && k2 < bounds[ip - 1] - 0.1) ip--;
  while (ip < 3 && k2 > bounds[ip] + 0.1) ip++;
  if (first) S.cur = ip;
  else if (ip !== S.cur) {
    S.prev = S.cur;
    S.cur = ip;
    S.fade = 0;
  }
  if (S.fade < 1) {
    S.fade = min(1, S.fade + d / 1.4);
    if (S.fade >= 1) S.prev = -1;
  }

  // the fall, in nats of zoom a second (one nat is a factor of e); the speed itself breathes on two slow clocks
  const v0 = k3 < 0 ? 0.3 + 0.7 * k3 : 0.3 + 0.35 * k3;
  const v = v0 * (1 + 0.22 * sin((TAU * t) / 37.1 + ph[0]) + 0.12 * sin((TAU * t) / 89.3 + ph[1]));
  S.U += v * d;
  const gam = 1.0 * k4 + 0.08 * sin((TAU * t) / 61.7 + ph[2]);
  S.gam = gam;
  S.om = 0.045 * t + 0.5 * sin((TAU * t) / 71.3 + ph[3]) + 0.27 * sin((TAU * t) / 127.9 + ph[4]) + 0.17 * sin((TAU * t) / 43.7 + ph[5]);
  S.panx = 13 * sin((TAU * t) / 83.1 + ph[1]) + 7 * sin((TAU * t) / 47.3 + ph[4]);
  S.pany = 22 * sin((TAU * t) / 109.7 + ph[0]) + 11 * sin((TAU * t) / 61.9 + ph[5]);
  S.huew = 0.1 * sin((TAU * t) / 97.1 + ph[6]) + 0.06 * sin((TAU * t) / 53.9 + ph[7]);
  S.bri = 1 + 0.1 * sin((TAU * t) / 59.3 + ph[3]) + 0.06 * sin((TAU * t) / 31.1 + ph[6]);

  S.hue = cl(S.ks[0], 0, 1) + S.huew;
  const tr = S.trees[S.cur];
  tr.L = (S.U + tr.off * tr.lnr) / tr.lnr;
  renderTree(S, tr, gam, S.bufA);
  if (S.prev >= 0) {
    const tp = S.trees[S.prev];
    tp.L = (S.U + tp.off * tp.lnr) / tp.lnr;
    renderTree(S, tp, gam, S.bufB);
  }
}

// Five colours for each of the 7 palette entries: the luminous colour of a small ball, its pale rim, the white of the chain, the deep colour of the ground inside a big ball, and the light that glows into the ground. The ground's hue is folded into the arc 0.52 to 0.76 (teal, azure, indigo, violet), and the glow that spills into it takes that hue too, so a luminous orange or lime bead never muddies the ground, running slowly backward through it while the hue crosses the rest of the wheel, so a dark ground never turns brown, khaki or red; the luminous colours keep their own hue.
function paletteFor(S, hue, j, lvl) {
  const pal = S.pal, o = [0, 0, 0], b = j * 105;
  for (let e = 0; e < 7; e++) {
    let h = PAL[e][0] + hue, sa = PAL[e][1], vv = PAL[e][2];
    h -= floor(h);
    const yg = max(0, 1 - abs(h - 0.21) / 0.1), gr = max(0, 1 - abs(h - 0.36) / 0.09);
    const rd = max(0, 1 - min(h, 1 - h) / 0.05);
    sa *= (1 - 0.5 * yg) * (1 - 0.35 * gr) * (1 - 0.3 * rd);
    hsv(h, sa, vv, o, 0);
    const k = b + e * 15;
    pal[k] = o[0]; pal[k + 1] = o[1]; pal[k + 2] = o[2];
    hsv(h, sa * 0.5, 1, o, 0);
    pal[k + 3] = o[0]; pal[k + 4] = o[1]; pal[k + 5] = o[2];
    hsv(h, 0.1, 1, o, 0);
    pal[k + 6] = o[0]; pal[k + 7] = o[1]; pal[k + 8] = o[2];
    const gh = h >= 0.52 && h < 0.76 ? h : 0.76 - 0.3158 * (h >= 0.76 ? h - 0.76 : h + 0.24);
    const gg = gh + 0.07 * (2 * lvh(lvl * 7 + e + 31) - 1);
    hsv(gg, 0.82, 0.14 + 0.13 * lvh(lvl + 313), o, 0);
    pal[k + 9] = o[0]; pal[k + 10] = o[1]; pal[k + 11] = o[2];
    hsv(gg, 0.6, 0.8, o, 0);
    pal[k + 12] = o[0]; pal[k + 13] = o[1]; pal[k + 14] = o[2];
  }
}

// The picture of one tree at level L: find the ball A some levels above the camera that covers the panel, put the camera at the number in A's frame, and walk every LED down the tree.
function renderTree(S, T, gam, buf) {
  const L = T.L, p = T.p, r = T.r, rho = T.rho, alpha = gam * T.lnr, rcA = S.rcA, rsA = S.rsA, angs = S.angs;
  const m = floor(L), f = L - m;
  ensure(T, ceil(abs(L)) + 120);
  const cs = T.cs, ss = T.ss, cxs = S.cxs, cys = S.cys, cd = S.cd;
  // camera at the number, in the frame of the ball NG levels up: a sum of the ring offsets of its digits
  const sTop = S0 * pow(r, -(f + NG));
  const nterm = min(60, ceil(log(sTop / 0.01) / T.lnr)) + NG;
  const hTop = m - NG;
  // each level turns its ring by the twist plus a fixed amount of its own, by the level's number
  for (let i = 0; i < NR; i++) {
    angs[i] = alpha + JITTER * (2 * lvh(hTop + i + 4099) - 1);
    rcA[i] = cos(angs[i]);
    rsA[i] = sin(angs[i]);
  }
  let ux = 1, uy = 0, sx = 0, sy = 0;
  for (let i = 0; i < nterm; i++) {
    const dd = dg(T, hTop + i);
    sx += ux * cs[dd] - uy * ss[dd];
    sy += ux * ss[dd] + uy * cs[dd];
    const nx = r * (ux * rcA[i] - uy * rsA[i]), ny = r * (ux * rsA[i] + uy * rcA[i]);
    ux = nx; uy = ny;
  }
  cxs[0] = rho * sx; cys[0] = rho * sy; // frame of the ball NG levels up
  // peel one level at a time: c' = (c - rho e^{i phi_d}) / (r e^{i alpha})
  for (let g = 1; g <= NG; g++) {
    const dd = dg(T, hTop + g - 1);
    const px = cxs[g - 1] - rho * cs[dd], py = cys[g - 1] - rho * ss[dd];
    cxs[g] = (px * rcA[g - 1] + py * rsA[g - 1]) / r;
    cys[g] = (-px * rsA[g - 1] + py * rcA[g - 1]) / r;
  }
  // cxs[g] is the camera in the frame of the ball (NG - g) levels above the camera ball; choose the lowest that covers the panel
  let g = 1;
  for (; g < NG; g++) {
    const gg = NG - g;
    const sg = S0 * pow(r, -(f + gg));
    if ((1 - sqrt(cxs[g] * cxs[g] + cys[g] * cys[g])) * sg >= COVER + sqrt(S.panx * S.panx + S.pany * S.pany)) break;
  }
  const up = NG - g; // levels above the camera ball
  const h = m - up;
  const SA = S0 * pow(r, -(f + up));
  const cx = cxs[g], cy = cys[g];
  for (let j = 0; j < 40; j++) cd[j] = dg(T, h - 1 + j);
  let om = S.om + f * angs[NG];
  for (let j = 0; j < up; j++) om += angs[g + j];
  const co = cos(om), so = sin(om);
  const pal = S.pal, palOf = PAL_OF[T.i], bri = S.bri, bc = S.bc;
  // every level has its own turn of the palette, so the colour of a ball follows its digit and drifts with its depth
  for (let j = 0; j <= 40; j++) paletteFor(S, S.hue + LEVEL_HUE * (lvh(h + j) - 0.5), j, h + j);
  const panx = S.panx, pany = S.pany;
  const invTau = 1 / TAU, invr = 1 / r, beta = T.beta, rc = T.rc, pearls = rc > 0.02, invrc = 1 / rc, rs = T.rs, rhoS = 1 - rs, invrs = 1 / rs, csS = T.csS, ssS = T.ssS;
  for (let y = 0; y < H; y++) {
    const qy = y + 0.5 - H / 2 + pany;
    for (let x = 0; x < W; x++) {
      const qx = x + 0.5 - W / 2 + panx;
      let zx = cx + (qx * co - qy * so) / SA, zy = cy + (qx * so + qy * co) / SA;
      let s = SA, jj = 0, chain = 1, orn = 0, isP = 0, dk = cd[0], R = 0.05, G = 0.04, B = 0.1;
      for (;;) {
        const r2 = zx * zx + zy * zy, e = (1 - sqrt(r2)) * s, ci = g + jj, ca = rcA[ci], sa = rsA[ci];
        let cv = cl(0.5 + e, 0, 1);
        if (jj > 0) cv *= sm(1.2, 8, s);
        if (cv <= 0) break;
        const pe = jj * 105 + palOf[dk % palOf.length] * 15;
        // ball colour. A small ball is solid and luminous in its digit's colour. A big one is dark ground inside with a glow just inside its rim, and a ball on the chain keeps part of that light. Inside an ornament all the light is the cool glow colour. The rim is a band w wide inside the edge.
        const sg = sm(8, 11.5, s), rad = sqrt(r2), lens = 0.68 + 0.32 * (1 - r2), hx = zx + 0.3, hy = zy + 0.36, hl = max(0, 1 - sqrt(hx * hx + hy * hy) * 1.6);
        const lo = orn ? 12 : 0, lk = lens * (orn ? ORN_K : 1), lumK = isP ? 0 : 1 - sg;
        const gk = (isP ? ORN_P : 1) * (0.7 + 0.45 * (1 - r2)) * (1 - 0.4 * sm(40, 150, s));
        const gw = cl(0.09 * s, 2, 7), ig = (isP ? 0 : sg) * exp(-(e > 0 ? e : 0) / gw) * (chain ? 0.9 : orn ? 0.35 : 0.65);
        const w = cl(0.22 * s, 1.2, 2.2), rimK = sm(2, 5, s) * (isP ? 0.45 : 1);
        const rm = cl(w - e + 0.5, 0, 1) * rimK * (orn ? 0.6 : 1);
        const ro = chain ? 6 : orn ? 12 : 3, kr = chain ? 1 : orn ? 0.75 : 0.95;
        // a thin guide circle through the centres of the p children, strung with the beads that cover it
        const gl = GUIDE * sm(8, 20, s) * (1 - sm(0.3, 1.5, abs(rad - rho) * s));
        const mf = (1 - rm) * (1 - gl), cb = chain ? 0.45 * sg * (1 - sm(30, 90, s)) : 0, sp = lumK * hl * 0.5;
        for (let c = 0; c < 3; c++) {
          let v = pal[pe + lo + c] * lk * lumK + pal[pe + 9 + c] * gk * (1 - lumK);
          v += (pal[pe + 12 + c] - v) * cb;
          v += (pal[pe + 3 + c] - v) * sp;
          v += (pal[pe + 12 + c] - v) * ig;
          bc[c] = v * mf + pal[pe + ro + c] * kr * (1 - mf);
        }
        R += (bc[0] - R) * cv; G += (bc[1] - G) * cv; B += (bc[2] - B) * cv;
        if (s * r < MINR) break;
        // the child: the ring disc nearest in angle, which is the only one that can hold the point
        const qq = (atan2(zy, zx) - beta) * invTau * p + 0.5;
        let k = floor(qq);
        const fr = qq - k;
        k %= p;
        if (k < 0) k += p;
        const wx = zx - rho * cs[k], wy = zy - rho * ss[k];
        const sd = (r - sqrt(wx * wx + wy * wy)) * s;
        // the ornaments: the pearl in the hole of the ring, and the p satellites each tangent to the parent and to two neighbouring children
        const sdP = pearls ? (rc - sqrt(r2)) * s : -1e9;
        let ks = floor(qq - 0.5) % p;
        if (ks < 0) ks += p;
        const sx = zx - rhoS * csS[ks], sy = zy - rhoS * ssS[ks];
        const sdS = (rs - sqrt(sx * sx + sy * sy)) * s;
        if ((sdP > sd || sdS > sd) && (sdP > -0.75 || sdS > -0.75)) {
          let nx, ny, q;
          if (sdP >= sdS) {
            nx = zx; ny = zy; q = invrc; s *= rc;
          } else {
            nx = sx; ny = sy; q = invrs; s *= rs;
          }
          zx = (nx * ca + ny * sa) * q;
          zy = (-nx * sa + ny * ca) * q;
          jj++;
          orn = 1;
          isP = 1;
          chain = 0;
          if (jj >= 39) break;
          continue;
        }
        if (sd < -0.75) {
          // the gap takes the deep colour of the wedge it lies in, the wedge of its nearest child, blended over a wedge edge, and the nearest child's light spills into it
          const sz = sm(1.2, 8, s * r), hh = min(3, 0.08 * s * r) + 1, ga = GLOW * exp(sd / hh) * sz;
          const qb = (jj + 1) * 105, q = qb + palOf[k % palOf.length] * 15, q2 = qb + palOf[(fr < 0.5 ? (k + p - 1) % p : (k + 1) % p) % palOf.length] * 15;
          const bw = 0.5 * (1 - sm(0, 0.12, min(fr, 1 - fr))), wt = WEDGE * sz, kd = (isP ? ORN_P : 1) * 0.85 * (1 - 0.4 * sm(40, 150, s));
          R += ((pal[q + 9] + (pal[q2 + 9] - pal[q + 9]) * bw) * kd - R) * wt;
          G += ((pal[q + 10] + (pal[q2 + 10] - pal[q + 10]) * bw) * kd - G) * wt;
          B += ((pal[q + 11] + (pal[q2 + 11] - pal[q + 11]) * bw) * kd - B) * wt;
          if (ga > 0.004) {
            const kt = orn ? ORN_K : 1;
            R += (pal[q + 12] * kt - R) * ga;
            G += (pal[q + 13] * kt - G) * ga;
            B += (pal[q + 14] * kt - B) * ga;
          }
          break;
        }
        zx = (wx * ca + wy * sa) * invr;
        zy = (-wx * sa + wy * ca) * invr;
        s *= r;
        jj++;
        dk = k;
        isP = 0;
        if (jj >= 39) break;
        chain = chain && !orn && k === cd[jj] ? 1 : 0;
      }
      const o = (y * W + x) * 3;
      buf[o] = R * bri; buf[o + 1] = G * bri; buf[o + 2] = B * bri;
    }
  }
}

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const a = S.bufA, b = S.bufB, f = S.prev >= 0 ? S.fade * S.fade * (3 - 2 * S.fade) : 1;
  for (let p = 0; p < NP; p++) {
    const o = p * 3;
    let r = a[o], g = a[o + 1], bl = a[o + 2];
    if (f < 1) {
      r = b[o] + (r - b[o]) * f; g = b[o + 1] + (g - b[o + 1]) * f; bl = b[o + 2] + (bl - b[o + 2]) * f;
    }
    display.setPixel(p % W, (p / W) | 0, cl((r * 255 + 0.5) | 0, 0, 255), cl((g * 255 + 0.5) | 0, 0, 255), cl((bl * 255 + 0.5) | 0, 0, 255));
  }
}
