// ===== Patternflow pattern =====
// Title:   Thrust Line
// Family:  masonryarch
// Idea:    Two stacked stone arches, a pointed one over a semicircular one, each of twenty or so sandstone voussoirs on its own piers, carry a thread of light that is the arch's real line of thrust, found every frame from the weight of every stone and of a heavy block and a light one wandering across the top, glowing magenta where it presses on a face of the ring, while the piers drift apart and sink until the thread no longer fits inside the ring, and then four hinges open at once and that arch shears and sags as a mechanism until the blocks move on or the piers come back.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Heyman's safe theorem for masonry arches (Jacques Heyman, 1966), after the hanging chain (Robert Hooke, 1675); pattern round 306
// Round:   308
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Ring=0..4, Load=1..2.2, Spread=0.35..1
//
// Knob 1: Hue. Turns the stone, the night, the thread, the hinges and the blocks round the wheel together. At 0 the stone is sandstone, ochre and rose-grey on a blue-grey night, the thread white-gold and the hinges magenta.
// Knob 2: Ring. How thick the ring of stones is, from about 6 LEDs at 0 to 9 at 4, and 7 where it opens at 2. The thread has to fit inside the ring. At 0 it cannot, and both arches sway on four hinges nearly all the time. Around 1 they fall into the mechanism whenever a block is off the crown, at 2 now and then, and from 3 up the thread only brushes a face.
// Knob 3: Load. The size and weight of the blocks, 1 to 2.2, opening at 1. At 1 the big block is 9 LEDs long and weighs about a fifth of the ring, and the small one is 4 long. At 2.2 they are 20 and 15 long, the big one nearly as heavy as the ring itself, the thread thickens and presses on the faces, and the arches spend most of their time in the mechanism.
// Knob 4: Spread. How far and how fast the piers settle apart and down, 0.35 to 1, opening at the bottom. At 0.35 each foot gives 2 LEDs of span at most and sinks 1, and wanders slowly. At 1 it gives 4 to 5 and sinks 2, and wanders faster. The rise drops, the joints open and the ring has less room for the thread, so the top of the knob sends the arches into the mechanism where the bottom leaves them standing.

const W = 64, H = 128;
const { floor, ceil, min, max, abs, exp, log, sqrt, sin, cos, atan2, acos, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---- the two arches --------------------------------------------------------
// kind 0 is a circular arc (semicircle when the rise is half the span), kind 1 two arcs meeting at a point.
// S span at the springing, h rise, n stones, ys the springing line, hp pier height, kap how much of the ring's room a LED of spread eats,
// drop how much the crown sinks per LED of spread, tw thickness factor, range how far along the top the blocks go (fraction of half span),
// loads the blocks: size against the Load knob, speed in LEDs a second, and the part of the range each keeps to, dmax the most each pier gives, tau the pier's time scale
const SPEC = [
  { kind: 1, S: 44, h: 33, n: 20, ys: 48, hp: 13, kap: 0.4, drop: 0.6, tw: 1.0, range: 0.6, loads: [{ sc: 1, sc1: 1.1, spd: 2.3, lo: -1, hi: 0.3 }, { sc: 0.42, sc1: 0.82, spd: 1.5, lo: -0.3, hi: 1 }], dmax: 5.2, tau: 17 },
  { kind: 0, S: 52, h: 26, n: 19, ys: 103, hp: 17, kap: 0.5, drop: 0.55, tw: 0.92, range: 0.62, loads: [{ sc: 1, sc1: 1.1, spd: 1.8, lo: -1, hi: 0.3 }, { sc: 0.45, sc1: 0.85, spd: 2.6, lo: -0.3, hi: 1 }], dmax: 4, tau: 14 },
];
const NA = SPEC.length;
const MAXN = 20;
const CX0 = 32;
const DENS = 3.4;          // the block is heavier than stone, per LED squared
const INSET = 0.6;         // half a joint
const DV = 0.085;          // how far a stone's brightness drifts, as a fraction
const DS = 2.6;            // how far a course of the pier slides, in LEDs
const DSAT = 0.19;        // its saturation
const DH = 0.008;          // and its hue
const PHI = 4.4;           // LEDs a link sags at most in a mechanism

// ---- random ---------------------------------------------------------------
function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const gs = (st) => sqrt(-2 * log(rnd(st) + 1e-12)) * cos(TAU * rnd(st));
const ou = (st, z, d, tau) => {
  const a = exp(-d / tau);
  return z * a + sqrt(1 - a * a) * gs(st);
};

// ---- colour ---------------------------------------------------------------
let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  cr = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  cg = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  cb = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

// four stone tones: hue offset, saturation, value (sandstone, ochre, rose-grey, tan)
const TONE = [[0, 0.46, 0.8], [0.04, 0.7, 0.72], [-0.045, 0.22, 0.78], [0.015, 0.32, 0.88]];

// ---- one arch ------------------------------------------------------------
const f64 = (n) => new Float64Array(n);
function newArch(sp, st) {
  const N = sp.n, M = N + 1;
  const a = {
    sp, N,
    Ix: f64(M), Iy: f64(M), Ex: f64(M), Ey: f64(M),        // the ring's joints, inner and outer end, local LEDs with y up
    ix: f64(M), iy: f64(M), ex: f64(M), ey: f64(M),        // the same joints with the thickness the thread has to fit in
    w: f64(N), cx: f64(N),
    fr: f64(M), V: f64(M), hs: f64(M), sc: f64(M), tp: f64(M),
    tone: new Uint8Array(N), hj: f64(N), vj: f64(N), sv: f64(N), sh: f64(N), ss: f64(N), svt: f64(N),
    u: [0.4, 6, 6], res: { ex: 0 },
    // settling piers
    wl: gs(st), wr: gs(st), sl: 0.3, sr: 0.3, vl: gs(st), vr: gs(st), gx: gs(st), ga: gs(st), gx2: gs(st), ga2: gs(st), gh: gs(st), th: gs(st), ts: gs(st), sk0: 0, sk1: 0, xl: 0, xr: 1,
    // the block
    ld: [],
    // the mechanism
    amt: 0, sig: 0, mh: false, hjn: [0, 0, 0, 0], hsd: [0, 0, 0, 0], link: new Int8Array(N),
    lc: f64(5), ls: f64(5), lox: f64(5), loy: f64(5), ltx: f64(5), lty: f64(5),
    // current numbers
    S: sp.S, h: sp.h, t: 4, tS: 4, dl: 0, dr: 0, ccx: CX0,
    // thread points
    qx: f64(M), qy: f64(M), qi: f64(M),
    // piers: block widths per course
    pw: [[], []],
  };
  for (let i = 0; i < N; i++) {
    a.tone[i] = floor(rnd(st) * 4);
    a.hj[i] = (rnd(st) - 0.5) * 0.03;
    a.vj[i] = (rnd(st) - 0.5) * 0.3;
    a.sv[i] = gs(st); a.sh[i] = gs(st); a.ss[i] = gs(st);
    a.svt[i] = 7 + rnd(st) * 7;
  }
  for (let j = 0; j < M; j++) a.tp[j] = gs(st);
  for (let side = 0; side < 2; side++) {
    for (let c = 0; c < 5; c++) {
      const row = [];
      let x = -(2 + rnd(st) * 4.5);
      for (let k = 0; k < 8; k++) {
        const wd = 4.6 + rnd(st) * 3;
        row.push({ x0: x, x1: x + wd, tone: floor(rnd(st) * 4), vj: (rnd(st) - 0.5) * 0.2, hj: (rnd(st) - 0.5) * 0.03, sv: gs(st), sh: gs(st), ss: gs(st), svt: 7 + rnd(st) * 7 });
        x += wd;
      }
      row.off = gs(st); row.ot = 8 + rnd(st) * 6;
      a.pw[side].push(row);
    }
  }
  for (let l = 0; l < sp.loads.length; l++) {
    const lo = sp.loads[l], z = lo.lo + rnd(st) * (lo.hi - lo.lo);
    a.ld.push({ hu: gs(st), z0: z, z1: z, tt: 1, dur: 4, dwell: rnd(st) * 2, z, x: 0, P: 0, Ls: 7, Hs: 3, sc: lo.sc, sc1: lo.sc1, spd: lo.spd, lo: lo.lo, hi: lo.hi });
  }
  return a;
}

// the ring's joints for the current span, rise and thickness
function buildRing(a) {
  const N = a.N, S = a.S, h = a.h, t = a.t, { Ix, Iy, Ex, Ey } = a;
  if (a.sp.kind === 0) {
    const R = (S * S / 4 + h * h) / (2 * h), cy = h - R, al = atan2(S / 2, R - h), dl = 2 * al / N;
    for (let j = 0; j <= N; j++) {
      const g = -al + j * dl, sg = sin(g), cg2 = cos(g);
      Ix[j] = R * sg; Iy[j] = cy + R * cg2; Ex[j] = (R + t) * sg; Ey[j] = cy + (R + t) * cg2;
    }
  } else {
    const r = max((h * h + S * S / 4) / S, S / 2 + 0.6), cx = r - S / 2, rc = r + t / 2, M = N / 2;
    const bc = acos(-cx / rc), dl = (PI - bc) / M;
    for (let j = 0; j < M; j++) {
      const b = PI - j * dl, c1 = cos(b), s1 = sin(b);
      Ix[j] = cx + r * c1; Iy[j] = r * s1; Ex[j] = cx + (r + t) * c1; Ey[j] = (r + t) * s1;
    }
    Ix[M] = 0; Iy[M] = sqrt(r * r - cx * cx); Ex[M] = 0; Ey[M] = sqrt((r + t) * (r + t) - cx * cx);
    for (let j = 0; j < M; j++) {
      Ix[N - j] = -Ix[j]; Iy[N - j] = Iy[j]; Ex[N - j] = -Ex[j]; Ey[N - j] = Ey[j];
    }
  }
}

// weight (area) and centre across of each stone
function stoneProps(a) {
  const N = a.N, { Ix, Iy, Ex, Ey } = a;
  for (let i = 0; i < N; i++) {
    const xs0 = Ix[i], xs1 = Ix[i + 1], xs2 = Ex[i + 1], xs3 = Ex[i];
    const ys0 = Iy[i], ys1 = Iy[i + 1], ys2 = Ey[i + 1], ys3 = Ey[i];
    const c0 = xs0 * ys1 - xs1 * ys0, c1 = xs1 * ys2 - xs2 * ys1, c2 = xs2 * ys3 - xs3 * ys2, c3 = xs3 * ys0 - xs0 * ys3;
    const A2 = c0 + c1 + c2 + c3;
    a.w[i] = abs(A2) * 0.5;
    a.cx[i] = ((xs0 + xs1) * c0 + (xs1 + xs2) * c1 + (xs2 + xs3) * c2 + (xs3 + xs0) * c3) / (3 * A2);
  }
}

// ---- the line of thrust ---------------------------------------------------------
// Every joint is a cut across the ring. The thread is the funicular polygon of the weights of the stones and of the block, y = chord + M0 / H,
// where M0 is the bending moment the weights make on a beam of the same span and the chord joins the two ends of the thread at the springings.
// H, and the two ends, are the three numbers a line of thrust is free to take. The arch is an elastic ring that cannot hold tension, so the
// three are those that make the moments about the joint centres least, M = H * (the thread's height above the centreline), while the thread stays
// between the faces: a quadratic penalty on the thread crossing a face stands for the crack that opens when it would.
const MAXF = (MAXN + 1) * 3 + 1;
const Fm = new Float64Array(MAXF * 4), Fw = new Float64Array(MAXF), Ft = new Uint8Array(MAXF);
const lxs = new Float64Array(MAXN + 6), lws = new Float64Array(MAXN + 6);
const RHO = 60;

function evalF(nf, u0, u1, u2) {
  let f = 0;
  for (let k = 0; k < nf; k++) {
    const o = k * 4, r = Fm[o] * u0 + Fm[o + 1] * u1 + Fm[o + 2] * u2 + Fm[o + 3];
    if (Ft[k] === 0) f += 0.5 * Fw[k] * r * r;
    else if (r < 0) f += 0.5 * RHO * r * r;
  }
  return f;
}

function solveThrust(a) {
  const N = a.N, { ix, iy, ex, ey, w, cx } = a, u = a.u;
  let n = 0;
  for (let k = 0; k < N; k++) { lxs[n] = cx[k]; lws[n] = w[k]; n++; }
  for (const l of a.ld) {
    let i = n++;
    while (i > 0 && lxs[i - 1] > l.x) { lxs[i] = lxs[i - 1]; lws[i] = lws[i - 1]; i--; }
    lxs[i] = l.x; lws[i] = l.P;
  }
  let Wt = 0;
  for (let i = 0; i < n; i++) Wt += lws[i];
  const xa = (ix[0] + ex[0]) / 2, xb = (ix[N] + ex[N]) / 2, L = xb - xa;
  let RL = 0;
  for (let i = 0; i < n; i++) RL += lws[i] * (xb - lxs[i]) / L;
  const M0 = (x) => {
    let m = RL * (x - xa);
    for (let i = 0; i < n && lxs[i] < x; i++) m -= lws[i] * (x - lxs[i]);
    return m / Wt;
  };
  let nf = 0;
  const form = (type, wt, cH, ca, cb2, d) => {
    const o = nf * 4;
    Fm[o] = cH; Fm[o + 1] = ca; Fm[o + 2] = cb2; Fm[o + 3] = d; Ft[nf] = type; Fw[nf] = wt; nf++;
  };
  for (let j = 0; j <= N; j++) {
    const xc = (ix[j] + ex[j]) / 2, yc = (iy[j] + ey[j]) / 2, sc = (xc - xa) / L, sI = (ix[j] - xa) / L, sE = (ex[j] - xa) / L;
    form(0, j === 0 || j === N ? 0.5 : 1, -yc, 1 - sc, sc, M0(xc));
    form(1, 1, -iy[j], 1 - sI, sI, M0(ix[j]));
    form(1, 1, ey[j], -(1 - sE), -sE, -M0(ex[j]));
  }
  form(1, 1, 1, 0, 0, -0.03);
  let u0 = u[0], u1 = u[1], u2 = u[2], f = evalF(nf, u0, u1, u2);
  for (let it = 0; it < 24; it++) {
    let g0 = 0, g1 = 0, g2 = 0, h00 = 1e-9, h01 = 0, h02 = 0, h11 = 1e-9, h12 = 0, h22 = 1e-9;
    for (let k = 0; k < nf; k++) {
      const o = k * 4, c0 = Fm[o], c1 = Fm[o + 1], c2 = Fm[o + 2], r = c0 * u0 + c1 * u1 + c2 * u2 + Fm[o + 3];
      const om = Ft[k] === 0 ? Fw[k] : r < 0 ? RHO : 0;
      if (om === 0) continue;
      const or = om * r;
      g0 += or * c0; g1 += or * c1; g2 += or * c2;
      h00 += om * c0 * c0; h01 += om * c0 * c1; h02 += om * c0 * c2; h11 += om * c1 * c1; h12 += om * c1 * c2; h22 += om * c2 * c2;
    }
    const det = h00 * (h11 * h22 - h12 * h12) - h01 * (h01 * h22 - h12 * h02) + h02 * (h01 * h12 - h11 * h02);
    if (abs(det) < 1e-18) break;
    const i00 = (h11 * h22 - h12 * h12) / det, i01 = (h02 * h12 - h01 * h22) / det, i02 = (h01 * h12 - h02 * h11) / det;
    const i11 = (h00 * h22 - h02 * h02) / det, i12 = (h01 * h02 - h00 * h12) / det, i22 = (h00 * h11 - h01 * h01) / det;
    const d0 = -(i00 * g0 + i01 * g1 + i02 * g2), d1 = -(i01 * g0 + i11 * g1 + i12 * g2), d2 = -(i02 * g0 + i12 * g1 + i22 * g2);
    let s = 1, nfv = f, ok = false;
    for (let ls = 0; ls < 8; ls++) {
      nfv = evalF(nf, u0 + s * d0, u1 + s * d1, u2 + s * d2);
      if (nfv <= f) { ok = true; break; }
      s *= 0.5;
    }
    if (!ok) break;
    u0 += s * d0; u1 += s * d1; u2 += s * d2; f = nfv;
    if (abs(s * d0) + abs(s * d1) + abs(s * d2) < 1e-6) break;
  }
  if (!isFinite(u0 + u1 + u2)) { u0 = 0.4; u1 = 6; u2 = 6; }
  u[0] = u0; u[1] = u1; u[2] = u2;
  const p = max(u0, 1e-3);
  let ex2 = 0, fmax = 0;
  let cumw = 0, k = 0;
  for (let j = 0; j <= N; j++) {
    const o1 = (j * 3 + 1) * 4, o2 = (j * 3 + 2) * 4;
    const A = Fm[o1] * u0 + Fm[o1 + 1] * u1 + Fm[o1 + 2] * u2 + Fm[o1 + 3];
    const B = Fm[o2] * u0 + Fm[o2 + 1] * u1 + Fm[o2 + 2] * u2 + Fm[o2 + 3];
    const fr = A / (A + B + 1e-9);
    a.fr[j] = fr;
    if (-fr > ex2) ex2 = -fr;
    if (fr - 1 > ex2) ex2 = fr - 1;
    // the vertical shear across the cut, for the pressure along the thread
    const xc = (ix[j] + ex[j]) / 2;
    while (k < n && lxs[k] < xc) { cumw += lws[k]; k++; }
    const V = (RL - cumw) / Wt;
    a.V[j] = sqrt(p * p + V * V);
    if (a.V[j] > fmax) fmax = a.V[j];
  }
  for (let j = 0; j <= N; j++) a.V[j] /= fmax;
  a.res.ex = ex2;
}

// ---- the mechanism ------------------------------------------------------------
// four hinges split the ring into three rigid links between the two feet, a four-bar linkage with one way to move
function circleHit(x0, y0, r0, x1, y1, r1, rx, ry, out) {
  const dx = x1 - x0, dy = y1 - y0, d = sqrt(dx * dx + dy * dy);
  if (d > r0 + r1 - 1e-6 || d < abs(r0 - r1) + 1e-6 || d < 1e-9) return false;
  const aa = (r0 * r0 - r1 * r1 + d * d) / (2 * d), hh = sqrt(max(0, r0 * r0 - aa * aa));
  const mx = x0 + aa * dx / d, my = y0 + aa * dy / d;
  const px = mx + hh * dy / d, py = my - hh * dx / d, qx = mx - hh * dy / d, qy = my + hh * dx / d;
  const dp = (px - rx) ** 2 + (py - ry) ** 2, dq = (qx - rx) ** 2 + (qy - ry) ** 2;
  if (dp < dq) { out[0] = px; out[1] = py; } else { out[0] = qx; out[1] = qy; }
  return true;
}
const hit = [0, 0];

function identityLinks(a) {
  for (let l = 0; l < 5; l++) { a.lc[l] = 1; a.ls[l] = 0; a.lox[l] = 0; a.loy[l] = 0; a.ltx[l] = 0; a.lty[l] = 0; }
}

const pvx = [0, 0, 0, 0], pvy = [0, 0, 0, 0];
function setLinks(a) {
  identityLinks(a);
  const amt = a.amt;
  if (!a.mh || amt < 0.004) return;
  for (let m = 0; m < 4; m++) {
    const j = a.hjn[m];
    pvx[m] = a.hsd[m] ? a.Ex[j] : a.Ix[j];
    pvy[m] = a.hsd[m] ? a.Ey[j] : a.Iy[j];
  }
  const [x1, x2, x3, x4] = pvx, [y1, y2, y3, y4] = pvy;
  const l1 = sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2), lc = sqrt((x3 - x2) ** 2 + (y3 - y2) ** 2), l3 = sqrt((x4 - x3) ** 2 + (y4 - y3) ** 2);
  const sag = PHI * amt * abs(a.sig);
  let bx = x2, by = y2, qx = x3, qy = y3, ok = false;
  for (let tries = 0; tries < 10 && !ok; tries++) {
    const k = pow(0.62, tries), ang = sag * k / max(l1, 3) * 1.25, angc = sag * k / max(l3, 3) * 1.25;
    let nbx = x2, nby = y2, nqx = x3, nqy = y3, good = false;
    if (a.sig >= 0) {
      // the left link sags: B goes down
      const r1 = (x2 - x1) * sin(0.1) + (y2 - y1) * cos(0.1), r2 = -(x2 - x1) * sin(0.1) + (y2 - y1) * cos(0.1);
      const th = (r1 < r2 ? 1 : -1) * ang, c = cos(th), s = sin(th);
      nbx = x1 + c * (x2 - x1) - s * (y2 - y1); nby = y1 + s * (x2 - x1) + c * (y2 - y1);
      if (circleHit(nbx, nby, lc, x4, y4, l3, x3, y3, hit)) { nqx = hit[0]; nqy = hit[1]; good = true; }
    } else {
      const r1 = (x3 - x4) * sin(0.1) + (y3 - y4) * cos(0.1), r2 = -(x3 - x4) * sin(0.1) + (y3 - y4) * cos(0.1);
      const th = (r1 < r2 ? 1 : -1) * angc, c = cos(th), s = sin(th);
      nqx = x4 + c * (x3 - x4) - s * (y3 - y4); nqy = y4 + s * (x3 - x4) + c * (y3 - y4);
      if (circleHit(nqx, nqy, lc, x1, y1, l1, x2, y2, hit)) { nbx = hit[0]; nby = hit[1]; good = true; }
    }
    if (good && max(sqrt((nbx - x2) ** 2 + (nby - y2) ** 2), sqrt((nqx - x3) ** 2 + (nqy - y3) ** 2)) <= sag * 1.15 + 0.05) {
      bx = nbx; by = nby; qx = nqx; qy = nqy; ok = true;
    }
  }
  if (!ok) return;
  const t1 = atan2(by - y1, bx - x1) - atan2(y2 - y1, x2 - x1);
  const t3 = atan2(qy - y4, qx - x4) - atan2(y3 - y4, x3 - x4);
  const t2 = atan2(qy - by, qx - bx) - atan2(y3 - y2, x3 - x2);
  a.lc[1] = cos(t1); a.ls[1] = sin(t1); a.lox[1] = x1; a.loy[1] = y1; a.ltx[1] = x1; a.lty[1] = y1;
  a.lc[2] = cos(t2); a.ls[2] = sin(t2); a.lox[2] = x2; a.loy[2] = y2; a.ltx[2] = bx; a.lty[2] = by;
  a.lc[3] = cos(t3); a.ls[3] = sin(t3); a.lox[3] = x4; a.loy[3] = y4; a.ltx[3] = x4; a.lty[3] = y4;
}

const tp = [0, 0];
function xf(a, l, x, y) {
  const dx = x - a.lox[l], dy = y - a.loy[l];
  tp[0] = a.ltx[l] + a.lc[l] * dx - a.ls[l] * dy;
  tp[1] = a.lty[l] + a.ls[l] * dx + a.lc[l] * dy;
}

// which four joints the thread presses hardest on: the local peaks of how close it is to a face
function pickHinges(a) {
  const N = a.N, sc = a.sc;
  for (let j = 0; j <= N; j++) sc[j] = max(0.1 - a.fr[j], a.fr[j] - 0.9);
  const cand = [];
  for (let j = 0; j <= N; j++) {
    if (sc[j] < -0.12 || (j > 0 && sc[j - 1] > sc[j]) || (j < N && sc[j + 1] > sc[j])) continue;
    cand.push(j);
  }
  cand.sort((p, q) => sc[q] - sc[p]);
  const pick = [];
  for (const j of cand) {
    if (pick.every((o) => abs(o - j) >= 2)) pick.push(j);
    if (pick.length === 4) break;
  }
  if (pick.length < 4) return false;
  pick.sort((p, q) => p - q);
  for (let m = 0; m < 4; m++) { a.hjn[m] = pick[m]; a.hsd[m] = a.fr[pick[m]] > 0.5 ? 1 : 0; }
  for (let i = 0; i < N; i++) a.link[i] = i < pick[0] ? 0 : i < pick[1] ? 1 : i < pick[2] ? 2 : i < pick[3] ? 3 : 4;
  return true;
}

// ---- the world --------------------------------------------------------------
function stepArch(st, a, d) {
  const sp = a.sp, k = st.ks;
  // thickness follows the knob
  const tgt = (5.8 + 0.8 * k[1]) * sp.tw;
  a.tS += (tgt - a.tS) * (1 - exp(-d / 0.3));
  a.t = a.tS;
  // the piers settle
  const kv = 0.3 + k[3];
  a.wl = ou(st, a.wl, d * kv, sp.tau * 0.8);
  a.wr = ou(st, a.wr, d * kv, sp.tau * 1.17);
  const dm = sp.dmax * (0.1 + 0.9 * k[3]);
  a.sl = 1 / (1 + exp(-1.7 * a.wl));
  a.sr = 1 / (1 + exp(-1.7 * a.wr));
  a.dl = dm * a.sl; a.dr = dm * a.sr;
  // and the feet sink a little, one more than the other
  a.vl = ou(st, a.vl, d * kv, sp.tau * 0.9);
  a.vr = ou(st, a.vr, d * kv, sp.tau * 1.3);
  const dy = 0.2 + 2 * k[3];
  a.sk0 = dy / (1 + exp(-1.7 * a.vl)); a.sk1 = dy / (1 + exp(-1.7 * a.vr));
  const spread = a.dl + a.dr;
  a.S = sp.S + spread;
  a.h = sp.h - sp.drop * spread;
  a.ccx = CX0 + (a.dr - a.dl) / 2;
  // the blocks wander, each in its own part of the top, at its own speed
  const half = sp.range * sp.S / 2, kl = k[2];
  for (const l of a.ld) {
    if (l.dwell > 0) l.dwell -= d;
    else {
      l.tt += d / l.dur;
      if (l.tt >= 1) {
        l.tt = 1; l.z0 = l.z1;
        let z = l.z0;
        for (let tries = 0; tries < 8 && abs(z - l.z0) < 0.4; tries++) z = l.lo + rnd(st) * (l.hi - l.lo);
        l.z1 = z;
        l.dur = max(2.2, abs(l.z1 - l.z0) * half * 1.35 / l.spd);
        l.tt = 0;
        l.dwell = 0.2 + rnd(st) * rnd(st) * 3.5;
      }
    }
    const e = l.tt * l.tt * (3 - 2 * l.tt);
    l.z = l.z0 + (l.z1 - l.z0) * e;
    l.x = l.z * half;
    l.hu = ou(st, l.hu, d, 12 + l.spd * 3);
    const sc = l.sc + (l.sc1 - l.sc) * (kl - 1) / 1.2;
    l.Ls = (2.4 + 7 * kl) * sc;
    l.Hs = (1.4 + 2.3 * kl) * sc;
    l.P = DENS * l.Ls * l.Hs;
  }
  // two blocks do not overlap: the one behind is pushed along
  if (a.ld.length > 1) {
    const l0 = a.ld[0], l1 = a.ld[1], gap = (l0.Ls + l1.Ls) / 2 + 1.4, ov = gap - (l1.x - l0.x);
    if (ov > 0) { l0.x -= ov / 2; l1.x += ov / 2; }
  }
  // the dusk behind the arch brightens and slides about
  a.gx = ou(st, a.gx, d, 13 + a.N % 5); a.ga = ou(st, a.ga, d, 9 + a.N % 4);
  a.gx2 = ou(st, a.gx2, d, 11 + a.N % 3); a.ga2 = ou(st, a.ga2, d, 12 + a.N % 5); a.gh = ou(st, a.gh, d, 17); a.th = ou(st, a.th, d, 11 + a.N % 4); a.ts = ou(st, a.ts, d, 14);
  // the pressure along the thread is never even
  for (let j = 0; j <= a.N; j++) a.tp[j] = ou(st, a.tp[j], d, 5 + (j % 5));
  // each stone's tone drifts about its own mean, slowly and by its own amount
  for (let i = 0; i < a.N; i++) { a.sv[i] = ou(st, a.sv[i], d, a.svt[i]); a.sh[i] = ou(st, a.sh[i], d, a.svt[i] * 1.3); a.ss[i] = ou(st, a.ss[i], d, a.svt[i] * 0.9); }
  for (let side = 0; side < 2; side++) for (const row of a.pw[side]) { row.off = ou(st, row.off, d, row.ot); for (const bk of row) { bk.sv = ou(st, bk.sv, d, bk.svt); bk.sh = ou(st, bk.sh, d, bk.svt * 1.3); bk.ss = ou(st, bk.ss, d, bk.svt * 0.9); } }
}

function computeArch(st, a) {
  buildRing(a);
  stoneProps(a);
  const N = a.N, sp = a.sp;
  a.xl = a.ccx + a.Ix[0]; a.xr = a.ccx + a.Ix[N];
  // the thickness the thread has to fit in is smaller the more the piers have spread
  const spread = a.dl + a.dr;
  const q = cl((a.t * 0.82 - sp.kap * spread) / a.t, 0.15, 1);
  for (let j = 0; j <= N; j++) {
    const mx = (a.Ix[j] + a.Ex[j]) / 2, my = (a.Iy[j] + a.Ey[j]) / 2, hx = (a.Ex[j] - a.Ix[j]) / 2 * q, hy = (a.Ey[j] - a.Iy[j]) / 2 * q;
    a.ix[j] = mx - hx; a.iy[j] = my - hy; a.ex[j] = mx + hx; a.ey[j] = my + hy;
  }
  // the block rests on the top of the ring: its weight acts along the vertical through its middle
  solveThrust(a);
}

function updateArch(st, a, d) {
  computeArch(st, a);
  // hinges glow where the thread is on a face; of a run of joints it leans on, only the one it presses hardest on
  const N = a.N, ra = 1 - exp(-d / 0.07), rb = 1 - exp(-d / 0.35), sc = a.sc;
  for (let j = 0; j <= N; j++) sc[j] = max(0.1 - a.fr[j], a.fr[j] - 0.9);
  for (let j = 0; j <= N; j++) {
    const c = sc[j], top = (j === 0 || c > sc[j - 1] + 1e-9) && (j === N || c >= sc[j + 1]);
    const s = sstep(0.035, 0.1, c) * (top ? 1 : 0.25);
    a.hs[j] += (s - a.hs[j]) * (s > a.hs[j] ? ra : rb);
  }
  // the mechanism
  const ex = a.res.ex;
  let target = sstep(0.012, 0.07, ex);
  if (a.amt < 0.01 && target > 0.02) a.mh = pickHinges(a);
  if (!a.mh) target = 0;
  const rate = target > a.amt ? 1 - exp(-d / 0.55) : 1 - exp(-d / 1.5);
  a.amt += (target - a.amt) * rate;
  if (a.amt < 0.004 && target === 0) { a.amt = 0; a.mh = false; }
  let wx = 0, wt = 0;
  for (const l of a.ld) { wx += l.x * l.P; wt += l.P; }
  const sg = cl(wx / wt / (0.35 * a.sp.range * a.sp.S / 2), -1, 1);
  a.sig += (sg - a.sig) * (1 - exp(-d / 0.5));
  setLinks(a);
}

function stepWorld(st, d) {
  st.t += d;
  for (const g of st.gl) { g.x = ou(st, g.x, d, g.tx); g.y = ou(st, g.y, d, g.ty); g.a = ou(st, g.a, d, g.ta); }
  for (let i = 0; i < NA; i++) {
    stepArch(st, st.arch[i], d);
    updateArch(st, st.arch[i], d);
  }
}

export function setup(params) {
  const st = { init: false, t: 0, rs: (Math.random() * 4294967296) >>> 0, k: [0, 2, 1, 0.35], ks: [0, 2, 1, 0.35], arch: [], gl: [], scov: new Float32Array(W * H), buf: new Float32Array(W * H * 3), thr: new Float32Array(W * H), hal: new Float32Array(W * H), glo: new Float32Array(W * H), gli: new Float32Array(W * H) };
  for (let i = 0; i < NA; i++) st.arch.push(newArch(SPEC[i], st));
  for (let i = 0; i < 6; i++) st.gl.push({ x: gs(st), y: gs(st), a: gs(st), tx: 14 + rnd(st) * 8, ty: 17 + rnd(st) * 8, ta: 10 + rnd(st) * 7 });
  params.st = st;
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 1, 0.35];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0, 4), cl(kv[2], 1, 2.2), cl(kv[3], 0.35, 1)];
  const d = cl(dt || 0, 0, 0.1);
  if (!st.init) {
    st.init = true;
    st.ks = st.k.slice();
    for (let i = 0; i < NA; i++) {
      const a = st.arch[i];
      a.tS = (5.8 + 0.8 * st.k[1]) * a.sp.tw;
    }
    // the first picture has been standing, loaded and settling, for a while
    for (let f = 0; f < 600; f++) stepWorld(st, 1 / 30);
  }
  const ka = 1 - exp(-d / 0.35);
  for (let i = 1; i < 4; i++) st.ks[i] += (st.k[i] - st.ks[i]) * ka;
  st.ks[0] = st.k[0];
  stepWorld(st, d);
}

// ---- drawing ---------------------------------------------------------------
const PX = new Float64Array(8), PY = new Float64Array(8), NX = new Float64Array(8), NY = new Float64Array(8);

// a convex polygon of n corners as antialiased coverage with a dark joint of 2 * inset round it, blended into buf
function fillPoly(buf, sc, n, r, g, b, inset, cyS, hh, topAmt) {
  let area = 0, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let k = 0; k < n; k++) {
    const k2 = k + 1 === n ? 0 : k + 1;
    area += PX[k] * PY[k2] - PX[k2] * PY[k];
    if (PX[k] < x0) x0 = PX[k];
    if (PX[k] > x1) x1 = PX[k];
    if (PY[k] < y0) y0 = PY[k];
    if (PY[k] > y1) y1 = PY[k];
  }
  const sg = area > 0 ? 1 : -1;
  for (let k = 0; k < n; k++) {
    const k2 = k + 1 === n ? 0 : k + 1, ex = PX[k2] - PX[k], ey = PY[k2] - PY[k], len = sqrt(ex * ex + ey * ey) + 1e-9;
    NX[k] = -ey / len * sg; NY[k] = ex / len * sg;
  }
  const ya = max(0, floor(y0)), yb = min(H - 1, ceil(y1)), xa = max(0, floor(x0)), xb = min(W - 1, ceil(x1));
  for (let y = ya; y <= yb; y++) {
    const py = y + 0.5;
    for (let x = xa; x <= xb; x++) {
      const px = x + 0.5;
      let d = 1e9;
      for (let k = 0; k < n; k++) {
        const e = (px - PX[k]) * NX[k] + (py - PY[k]) * NY[k];
        if (e < d) d = e;
      }
      const cov = cl(d - inset + 0.5, 0, 1);
      if (cov <= 0) continue;
      const sh = (0.93 + 0.07 * sstep(0, 1.8, d - inset)) * (1 + topAmt * cl((cyS - py) / hh, -1, 1));
      const o = (y * W + x) * 3;
      if (cov > sc[y * W + x]) sc[y * W + x] = cov;
      buf[o] += (r * sh - buf[o]) * cov;
      buf[o + 1] += (g * sh - buf[o + 1]) * cov;
      buf[o + 2] += (b * sh - buf[o + 2]) * cov;
    }
  }
}

// a soft segment of thread, kept as the largest coverage
function splatSeg(st, x0, y0, v0, x1, y1, v1, wd) {
  const R = 2.4 * wd, thr = st.thr, hal = st.hal;
  const xa = max(0, floor(min(x0, x1) - R)), xb = min(W - 1, ceil(max(x0, x1) + R)), ya = max(0, floor(min(y0, y1) - R)), yb = min(H - 1, ceil(max(y0, y1) + R));
  const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy + 1e-9;
  for (let y = ya; y <= yb; y++) {
    const py = y + 0.5;
    for (let x = xa; x <= xb; x++) {
      const px = x + 0.5, t = cl(((px - x0) * dx + (py - y0) * dy) / l2, 0, 1);
      const ex = px - (x0 + t * dx), ey = py - (y0 + t * dy), d = sqrt(ex * ex + ey * ey);
      if (d > R) continue;
      const v = v0 + (v1 - v0) * t, o = y * W + x;
      const core = (1 - sstep(0.35 * wd, 1.15 * wd, d)) * v, ha = (1 - sstep(0.9 * wd, 2 * wd, d)) * (0.4 + 0.6 * v);
      if (core > thr[o]) thr[o] = core;
      if (ha > hal[o]) hal[o] = ha;
    }
  }
}

function splatGlow(st, x, y, s) {
  const R = 4.6, glo = st.glo, gli = st.gli;
  const xa = max(0, floor(x - R)), xb = min(W - 1, ceil(x + R)), ya = max(0, floor(y - R)), yb = min(H - 1, ceil(y + R));
  for (let yy = ya; yy <= yb; yy++) {
    const py = yy + 0.5 - y;
    for (let xx = xa; xx <= xb; xx++) {
      const px = xx + 0.5 - x, r2 = px * px + py * py;
      if (r2 > R * R) continue;
      const o = yy * W + xx;
      glo[o] += s * exp(-r2 / 4.2);
      gli[o] += s * exp(-r2 / 0.9);
    }
  }
}

function extAt(a, x) {
  const N = a.N, Ex = a.Ex, Ey = a.Ey;
  if (x <= Ex[0]) return Ey[0];
  if (x >= Ex[N]) return Ey[N];
  let j = 0;
  while (j < N - 1 && Ex[j + 1] <= x) j++;
  const f = (x - Ex[j]) / (Ex[j + 1] - Ex[j] + 1e-9);
  return Ey[j] + (Ey[j + 1] - Ey[j]) * f;
}

const sinkAt = (a, X) => a.sk0 + (a.sk1 - a.sk0) * cl((X - a.xl) / (a.xr - a.xl), 0, 1);

function intAt(a, x) {
  const N = a.N, Ix = a.Ix, Iy = a.Iy;
  if (x <= Ix[0]) return Iy[0];
  if (x >= Ix[N]) return Iy[N];
  let j = 0;
  while (j < N - 1 && Ix[j + 1] <= x) j++;
  const f = (x - Ix[j]) / (Ix[j + 1] - Ix[j] + 1e-9);
  return Iy[j] + (Iy[j + 1] - Iy[j]) * f;
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const buf = st.buf, thr = st.thr, hal = st.hal, glo = st.glo, gli = st.gli;
  const H0 = st.ks[0] + 0.075;

  // the night: a little lighter low down, with a few broad pale glows drifting through it, as cloud lit from behind
  const gl = st.gl;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let v = 0.085 + 0.03 * (y / H);
      for (let i = 0; i < gl.length; i++) {
        const g = gl[i], gx = (x + 0.5 - (32 + 24 * cl(g.x, -2, 2))) / 14, gy = (y + 0.5 - (64 + 56 * cl(g.y, -2, 2))) / 21;
        v += 0.15 / (1 + exp(-1.5 * g.a)) * exp(-(gx * gx + gy * gy));
      }
      hsv(H0 + 0.53, 0.45, v);
      const o = (y * W + x) * 3;
      buf[o] = cr * 255; buf[o + 1] = cg * 255; buf[o + 2] = cb * 255;
    }
  }
  thr.fill(0); hal.fill(0); glo.fill(0); gli.fill(0); st.scov.fill(0);
  // the dusk seen through each arch, lighter low down
  for (let ai = 0; ai < NA; ai++) {
    const a = st.arch[ai], sp = a.sp;
    const top = sp.ys - a.Ey[a.N >> 1] - 1, bot = sp.ys + sp.hp - 0.4;
    for (let y = max(0, floor(top)); y < min(H, ceil(bot)); y++) {
      const tt = cl((y + 0.5 - top) / (bot - top), 0, 1);
      const gc = a.ccx + 10 * cl(a.gx, -2, 2), gb = 0.3 + 0.7 / (1 + exp(-1.6 * a.ga));
      const gc2 = a.ccx + 10 * cl(a.gx2, -2, 2), gb2 = 0.3 + 0.7 / (1 + exp(-1.6 * a.ga2)), gh = H0 + 0.55 + 0.04 * cl(a.gh, -2, 2);
      for (let x = 0; x < W; x++) {
        const lx = x + 0.5 - a.ccx, ly = sp.ys + sinkAt(a, x + 0.5) - (y + 0.5);
        if (lx <= a.Ix[0] || lx >= a.Ix[a.N] || (ly > 0 && ly >= intAt(a, lx))) continue;
        const gg = (x + 0.5 - gc) / 12, g2 = (x + 0.5 - gc2) / 12;
        hsv(gh, 0.5, (0.06 + 0.17 * tt * tt) * (0.45 + 0.75 * gb * exp(-gg * gg) + 0.75 * gb2 * exp(-g2 * g2)));
        const o = (y * W + x) * 3;
        buf[o] = cr * 255; buf[o + 1] = cg * 255; buf[o + 2] = cb * 255;
      }
    }
  }

  for (let ai = 0; ai < NA; ai++) {
    const a = st.arch[ai], sp = a.sp, N = a.N, ys = sp.ys, ccx = a.ccx;
    const baseY = ys + sp.hp;
    // the plinth every pier stands on
    hsv(H0 + 0.5, 0.34, 0.24);
    for (let y = floor(baseY); y < ceil(baseY + 2.2); y++) {
      if (y < 0 || y >= H) continue;
      const cv = cl(min(y + 1 - baseY, baseY + 2.2 - y), 0, 1);
      for (let x = 0; x < W; x++) {
        const o = (y * W + x) * 3;
        buf[o] += (cr * 255 - buf[o]) * cv; buf[o + 1] += (cg * 255 - buf[o + 1]) * cv; buf[o + 2] += (cb * 255 - buf[o + 2]) * cv;
      }
    }
    // the piers: courses of blocks, moving with the foot of the ring
    for (let side = 0; side < 2; side++) {
      const dir = side === 0 ? -1 : 1, jj = side === 0 ? 0 : N;
      const face = ccx + a.Ix[jj], nc = max(2, Math.round(sp.hp / 4.2)), sk = side === 0 ? a.sk0 : a.sk1, ch = (sp.hp - sk) / nc;
      for (let c = 0; c < nc; c++) {
        const y0 = ys + sk + c * ch, y1 = ys + sk + (c + 1) * ch, row = a.pw[side][c], sh = DS * cl(row.off, -2, 2);
        for (let k = 0; k < row.length; k++) {
          const bk = row[k], xin = face + dir * bk.x0 + sh, xout = face + dir * bk.x1 + sh;
          if (dir * (xout - face) < 0.9) continue;
          const tn = TONE[bk.tone];
          hsv(H0 + tn[0] + bk.hj + DH * cl(bk.sh, -2.2, 2.2), cl(tn[1] + DSAT * cl(bk.ss, -2.2, 2.2), 0.05, 0.9), tn[2] * (0.74 + bk.vj) * (1 + DV * cl(bk.sv, -2.2, 2.2)));
          PX[0] = xin; PY[0] = y0; PX[1] = xout; PY[1] = y0; PX[2] = xout; PY[2] = y1; PX[3] = xin; PY[3] = y1;
          fillPoly(buf, st.scov, 4, cr * 255, cg * 255, cb * 255, INSET, (y0 + y1) / 2, ch / 2, 0.05);
        }
      }
      // the skewback under a ring whose first joint leans
      const lean = a.Ey[jj] - a.Iy[jj];
      if (lean > 0.3) {
        const bk = a.pw[side][0][0], tn = TONE[bk.tone];
        hsv(H0 + tn[0] + bk.hj, tn[1], tn[2] * (0.74 + bk.vj));
        PX[0] = face; PY[0] = ys + sk - a.Iy[jj]; PX[1] = ccx + a.Ex[jj]; PY[1] = ys + sk - a.Ey[jj]; PX[2] = ccx + a.Ex[jj]; PY[2] = ys + sk - a.Iy[jj];
        fillPoly(buf, st.scov, 3, cr * 255, cg * 255, cb * 255, INSET, ys + sk, 2, 0.05);
      }
    }
    // the ring
    for (let i = 0; i < N; i++) {
      const tn = TONE[a.tone[i]], l = a.mh ? a.link[i] : 0;
      hsv(H0 + tn[0] + a.hj[i] + DH * cl(a.sh[i], -2.2, 2.2), cl(tn[1] + DSAT * cl(a.ss[i], -2.2, 2.2), 0.05, 0.9), tn[2] * (1 + a.vj[i]) * (1 + DV * cl(a.sv[i], -2.2, 2.2)));
      const R = cr * 255, G = cg * 255, B = cb * 255;
      let sy = 0;
      for (let m = 0; m < 4; m++) {
        const jx = m < 2 ? i + m : i + 3 - m;
        const x = m === 0 || m === 1 ? a.Ix[jx] : a.Ex[jx], y = m === 0 || m === 1 ? a.Iy[jx] : a.Ey[jx];
        xf(a, l, x, y);
        PX[m] = ccx + tp[0]; PY[m] = ys - tp[1] + sinkAt(a, PX[m]); sy += PY[m];
      }
      fillPoly(buf, st.scov, 4, R, G, B, INSET + 0.045 * (a.dl + a.dr), sy / 4, a.t * 0.5, 0.15);
    }
    // the thread of thrust, thicker the more load it carries
    const twd = 0.85 + 0.32 * (st.ks[2] - 1);
    const qx = a.qx, qy = a.qy, qi = a.qi;
    for (let j = 0; j <= N; j++) {
      const f = cl(a.fr[j], -0.03, 1.03);
      const x = a.Ix[j] + (a.Ex[j] - a.Ix[j]) * f, y = a.Iy[j] + (a.Ey[j] - a.Iy[j]) * f;
      xf(a, a.mh ? a.link[min(j, N - 1)] : 0, x, y);
      qx[j] = ccx + tp[0]; qy[j] = ys - tp[1] + sinkAt(a, qx[j]); qi[j] = min(1, (0.8 + 0.22 * a.V[j]) * (1 + 0.1 * cl(a.tp[j], -2, 2)));
    }
    for (let j = 0; j < N; j++) splatSeg(st, qx[j], qy[j], qi[j], qx[j + 1], qy[j + 1], qi[j + 1], twd);
    // it runs on down into the piers
    for (let side = 0; side < 2; side++) {
      const j0 = side === 0 ? 0 : N, j1 = side === 0 ? 1 : N - 1;
      let dx = qx[j0] - qx[j1], dy = qy[j0] - qy[j1];
      const dl = sqrt(dx * dx + dy * dy) + 1e-9;
      dx /= dl; dy /= dl;
      if (dy > 0.15) {
        const len = min(sp.hp / dy, 11);
        splatSeg(st, qx[j0], qy[j0], qi[j0], qx[j0] + dx * len, qy[j0] + dy * len, 0, twd);
      }
    }
    // hinges
    for (let j = 0; j <= N; j++) {
      let s = a.hs[j];
      if (a.mh && a.amt > 0.05) for (let m = 0; m < 4; m++) if (a.hjn[m] === j) s = max(s, a.amt);
      if (s < 0.03) continue;
      splatGlow(st, qx[j], qy[j], s);
    }
  }
  // thread over the stone, each arch's a slightly different white-gold
  const tc = [];
  for (let ai = 0; ai < NA; ai++) {
    const a = st.arch[ai];
    hsv(H0 + 0.05 + 0.045 * cl(a.th, -2, 2), cl(0.32 + 0.16 * cl(a.ts, -2, 2), 0.08, 0.62), 1);
    tc.push(cr, cg, cb);
  }
  for (let o = 0, p = 0; p < W * H; p++, o += 3) {
    const hl = hal[p], tt = thr[p];
    if (hl > 0) {
      const dk = 1 - 0.28 * hl * (1 - tt);
      buf[o] *= dk; buf[o + 1] *= dk; buf[o + 2] *= dk;
    }
    if (tt > 0) {
      const ci = p < 64 * W ? 0 : 3, tt2 = tt * (0.3 + 0.7 * st.scov[p]);
      buf[o] = 255 * (1 - (1 - buf[o] / 255) * (1 - tc[ci] * tt2));
      buf[o + 1] = 255 * (1 - (1 - buf[o + 1] / 255) * (1 - tc[ci + 1] * tt2));
      buf[o + 2] = 255 * (1 - (1 - buf[o + 2] / 255) * (1 - tc[ci + 2] * tt2));
    }
  }
  // the blocks
  for (let ai = 0; ai < NA; ai++) {
    const a = st.arch[ai], ys = a.sp.ys;
    for (const l of a.ld) {
      const Ls = l.Ls, Hs = l.Hs, x = l.x, yE = extAt(a, x), dxs = 0.35 * Ls;
      const th = atan2(extAt(a, x + dxs) - extAt(a, x - dxs), 2 * dxs), ct = cos(th), sn = sin(th), tn = sn / ct;
      let lift = 0;
      for (let m = -2; m <= 2; m++) {
        const xs = x + m * Ls * 0.25 * ct;
        lift = max(lift, extAt(a, xs) - (yE + tn * (xs - x)));
      }
      let cxm = x - sn * Hs / 2, cym = yE + lift + ct * Hs / 2, th2 = th;
      if (a.mh) {
        let k = 0;
        for (let i = 0; i < a.N; i++) if ((a.Ix[i] + a.Ix[i + 1]) / 2 <= x) k = i;
        const lk = a.link[k];
        xf(a, lk, cxm, cym);
        cxm = tp[0]; cym = tp[1];
        th2 += atan2(a.ls[lk], a.lc[lk]);
      }
      const tilt = th2 - atan2(a.sk1 - a.sk0, a.xr - a.xl);
      const Cx = a.ccx + cxm, Cy = ys - cym + sinkAt(a, a.ccx + cxm), c2 = cos(tilt), s2 = sin(tilt);
      const rr = 0.9, hx = Ls / 2, hy = Hs / 2;
      const rad = hx + hy + 1;
      hsv(H0 + 0.55 + 0.035 * cl(l.hu, -2, 2), 0.16, 0.8);
      const sr = cr * 255, sg2 = cg * 255, sb = cb * 255;
      const xa = max(0, floor(Cx - rad)), xb = min(W - 1, ceil(Cx + rad)), ya = max(0, floor(Cy - rad)), yb = min(H - 1, ceil(Cy + rad));
      for (let y = ya; y <= yb; y++) {
        for (let xx = xa; xx <= xb; xx++) {
          const px = xx + 0.5 - Cx, py = y + 0.5 - Cy;
          const u = px * c2 - py * s2, v = -px * s2 - py * c2;
          const qxx = abs(u) - (hx - rr), qyy = abs(v) - (hy - rr);
          const sd = sqrt(max(qxx, 0) ** 2 + max(qyy, 0) ** 2) + min(max(qxx, qyy), 0) - rr;
          const cv = cl(0.5 - sd, 0, 1);
          if (cv <= 0) continue;
          const sh = 0.8 + 0.2 * sstep(-hy, hy, v);
          const o = (y * W + xx) * 3;
          buf[o] += (sr * sh - buf[o]) * cv; buf[o + 1] += (sg2 * sh - buf[o + 1]) * cv; buf[o + 2] += (sb * sh - buf[o + 2]) * cv;
        }
      }
    }
  }
  // hinge glow
  hsv(H0 + 0.84, 0.78, 1);
  const mr = cr, mg = cg, mb = cb;
  for (let o = 0, p = 0; p < W * H; p++, o += 3) {
    const g1 = glo[p], g2 = gli[p];
    if (g1 < 0.004 && g2 < 0.004) continue;
    const a1 = min(g1, 1) * 0.9, a2 = min(g2, 1) * 0.85;
    let r = 1 - (1 - buf[o] / 255) * (1 - mr * a1), g = 1 - (1 - buf[o + 1] / 255) * (1 - mg * a1), b = 1 - (1 - buf[o + 2] / 255) * (1 - mb * a1);
    r = 1 - (1 - r) * (1 - a2 * 0.95); g = 1 - (1 - g) * (1 - a2 * 0.75); b = 1 - (1 - b) * (1 - a2 * 0.95);
    buf[o] = r * 255; buf[o + 1] = g * 255; buf[o + 2] = b * 255;
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, Math.round(cl(buf[o], 0, 255)), Math.round(cl(buf[o + 1], 0, 255)), Math.round(cl(buf[o + 2], 0, 255)));
    }
}
