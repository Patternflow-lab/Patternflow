// ===== Patternflow pattern =====
// Title:   Conformal Star
// Family:  conformalmap
// Idea:    The polar net of a disk, rings and rays that meet at right angles, is carried by a Schwarz-Christoffel map into a star with three to seven points, so the rings become nested rounded stars that open out into the points and crowd into the notches, the rays fan into every point, and the star slowly sharpens, blunts and twists as its corner angles drift.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 304; after the Schwarz-Christoffel formula (Elwin Christoffel 1867, Hermann Schwarz 1869), integrated numerically along the rays the way Lloyd Trefethen's SCPACK does (1980; Toby Driscoll and Trefethen, 2002)
// Round:   304
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Points=0..3, Order=-2..2, Twist=-1..1
//
// Knob 1: Hue. Turns the arc of colours that runs round the star one full turn over the range, so the rings, the rays, the rim and the faint mist in the ground change colour together. At 0 the colours are mostly blue, cyan and violet.
// Knob 2: Points. 0 to 3, opening at 2. How sharp the star is, which is how small its corner angles are. At 0 the corners are nearly alike and the star is a blunt ten-sided figure with a round net, at 2 the points are about 60 degrees wide, and at 3 they are 23-degree needles over deep notches. The sharpness also drifts a little by itself.
// Knob 3: Order. -2 to 2, opening at 0. How many points the star has, 5 plus the knob rounded: 3, 4, 5, 6 or 7, with 9, 8, 10, 12 or 14 rays in the net. Each step dips the picture for a moment and lands on a new star with its own net.
// Knob 4: Twist. -1 to 1, opening near 0. Slides the notches along the rim away from halfway between two points, up to a third of the way from one point to the next at either end, and leans the whole star 8 degrees the way it winds, so the star turns into a pinwheel one way or the other. The twist also drifts a little by itself.

const W = 64, H = 128, NPX = W * H;
const CXP = 32, CYP = 64;
const { floor, min, max, abs, exp, log, sqrt, sin, cos, atan2, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const smoother = (u) => u * u * u * (u * (6 * u - 15) + 10);

// ---- the map ---------------------------------------------------------------
// f'(z) = (1 - z^m)^(a - 1) (1 + e^(-i tau) z^m)^(b - 1) sends the unit disk onto a star
// with m points of interior angle a pi and m notches of interior angle b pi, a + b = 2 - 2/m,
// the notches shifted by tau / m round the rim. f(z) is tabulated on a polar mesh of one
// wedge, rings in rows and rays in columns, and the other wedges are turned copies.
const NH = 8, NC = 2 * NH + 1;
const RO = [];
for (let i = 0; i < 15; i++) RO.push(i * 0.0625);
for (let j = 0, d = 0.0625; j < 11; j++, d *= 0.5) RO.push(1 - d);
RO.push(1);
const NR = RO.length;
const NN = NR * NC;

// the bloom: the picture averaged in 4 x 4 blocks and blurred, lit softly onto the dark ground round the star
const BX = 16, BY = 32, BN = BX * BY;

// ---- random ---------------------------------------------------------------
function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const gs = (st) => (rnd(st) + rnd(st) + rnd(st) - 1.5) * 2;

// wanderers: unit-variance Ornstein-Uhlenbeck processes, each with its own memory time in seconds.
// They steer the sharpness and the twist of the star, the size of the net, its speeds and the colour waves.
const OUT = [20, 22, 18, 16, 16, 24, 20, 23, 17, 15, 19, 18];
const NOU = OUT.length;
const NHP = 5;
const HRATE = [0.16, -0.23, 0.31, -0.19, 0.27];     // radians a second at which the hue waves turn round the star
const HW = [0.5, 0.34, 0.2, 0.1, 0.05];
// how far the slow lights of the rings, rays, rim and cells reach
const A_BAND = 0.1, A_RHUE = 0.03, A_JHUE = 0.03, A_RIM = 0.25, A_CELL = 0.07;
// the mist: a lattice of slow lights behind the star, MX x MY nodes MS LEDs apart
const MS = 12.8, MX = 6, MY = 11, NMIST = MX * MY, A_MIST = 0.26;
const NRG = 16, NRAY = 24;                           // rings and rays that have a light of their own

export function setup(params) {
  const st = {
    init: false, t: 0, rs: (Math.random() * 4294967296) >>> 0,
    k: [0, 2, 0, 0.06], ks: [0, 2, 0, 0.06], m: 5, mt: 5, gain: 1, sg: [1, 1, 1],
    ou: new Float64Array(NOU), roff: 0, thoff: 0, bp: 0, hp: new Float64Array(NHP),
    PX: new Float32Array(NN), PY: new Float32Array(NN), LN: new Float32Array(NN), TH: new Float32Array(NC),
    SX: new Float32Array(NN), SY: new Float32Array(NN),
    rho: new Float32Array(NPX), tht: new Float32Array(NPX), lnp: new Float32Array(NPX), cov: new Uint8Array(NPX),
    R: new Float32Array(NPX), G: new Float32Array(NPX), B: new Float32Array(NPX),
    bl: new Float32Array(BN * 3), bt: new Float32Array(BN * 3), mw: new Float32Array(NMIST * 4), mc: new Float32Array(NMIST * 3),
    // each ring, ray and cell has slow lights of its own: a rate and a phase for each
    rw: new Float32Array(NRG * 6 * 2), jw: new Float32Array(NRAY * 6 * 2), cw: new Float32Array(NRG * NRAY * 2 * 2),
    rt: new Float32Array(NRG * 3), jt: new Float32Array(NRAY * 4), ct: new Float32Array(NRG * NRAY * 2),
  };
  for (let i = 0; i < NOU; i++) st.ou[i] = gs(st);
  // the first picture is a sharp, nearly straight star that drifts from there
  st.ou[0] = 0.5 + 0.2 * st.ou[0];
  st.ou[1] = 0.2 * st.ou[1];
  st.sg = st.sg.map(() => (rnd(st) < 0.5 ? -1 : 1));
  st.roff = rnd(st) * 4; st.thoff = rnd(st) * TAU; st.bp = rnd(st);
  for (let i = 0; i < NHP; i++) st.hp[i] = rnd(st) * TAU;
  for (let i = 0; i < st.rw.length; i += 2) { st.rw[i] = 0.12 + 0.4 * rnd(st); st.rw[i + 1] = rnd(st) * TAU; }
  for (let i = 0; i < st.jw.length; i += 2) { st.jw[i] = 0.12 + 0.4 * rnd(st); st.jw[i + 1] = rnd(st) * TAU; }
  for (let i = 0; i < st.mw.length; i += 2) { st.mw[i] = 0.07 + 0.3 * rnd(st); st.mw[i + 1] = rnd(st) * TAU; }
  for (let i = 0; i < st.cw.length; i += 2) { st.cw[i] = 0.1 + 0.4 * rnd(st); st.cw[i + 1] = rnd(st) * TAU; }
  params.st = st;
}

// ---- colour ---------------------------------------------------------------
let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  cr = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  cg = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  cb = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

// ---- state ----------------------------------------------------------------
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0, 3), cl(kv[2], -2, 2), cl(kv[3], -1, 1)];
  const d = cl(dt || 0, 0, 0.1);
  if (!st.init) {
    st.init = true;
    st.ks = st.k.slice();
    st.m = st.mt = cl(Math.round(5 + st.k[2]), 3, 7);
  }
  const a = 1 - exp(-d / 0.18);
  for (let i = 1; i < 4; i++) st.ks[i] += (st.k[i] - st.ks[i]) * a;
  st.ks[0] = st.k[0];
  // the order changes only once the knob is past the middle of the next step, so a knob resting between two steps does not flip back and forth
  if (abs(st.k[2] - (st.mt - 5)) > 0.62) st.mt = cl(Math.round(5 + st.k[2]), 3, 7);
  // a change of order dips the picture and swaps the star, then lets it back
  if (st.mt !== st.m) {
    st.gain -= d / 0.12;
    if (st.gain <= 0) { st.gain = 0; st.m = st.mt; }
  } else if (st.gain < 1) st.gain = min(1, st.gain + d / 0.3);
  st.t += d;
  for (let i = 0; i < NOU; i++) st.ou[i] += (-st.ou[i] * d) / OUT[i] + sqrt((2 * d) / OUT[i]) * gs(st);
  const o = st.ou, sg = st.sg;
  // each of these keeps one direction, with a wandering speed, so the net never doubles back
  st.roff += sg[0] * (0.017 + 0.01 * o[3]) * d;
  st.thoff += sg[1] * (0.04 + 0.025 * o[4]) * d;
  st.bp += sg[2] * (0.02 + 0.01 * o[10]) * d;
  for (let i = 0; i < NHP; i++) st.hp[i] += HRATE[i] * (1 + 0.3 * o[5 + (i % 3)]) * d;
}

// ---- the mesh -------------------------------------------------------------
const colTh = new Float64Array(NC);
// per ring of one ray: u = 1 - z^m and v = 1 + e^(-i tau) z^m, how far each is from zero, the powers u^a and
// v^b that the integral steps along, and the integrand's own factors u^(a-1) and v^(b-1)
const uR = new Float64Array(NR), uI = new Float64Array(NR), vR = new Float64Array(NR), vI = new Float64Array(NR);
const mA = new Float64Array(NR), mB = new Float64Array(NR), lnn = new Float64Array(NR);
const UAr = new Float64Array(NR), UAi = new Float64Array(NR), VBr = new Float64Array(NR), VBi = new Float64Array(NR);
const GAr = new Float64Array(NR), GAi = new Float64Array(NR), GBr = new Float64Array(NR), GBi = new Float64Array(NR);

// f(z) on the mesh, in the unit disk's own scale. Along each ray the integral is taken from ring to ring with
// the factor that is closer to its corner done exactly, as u^a or v^b over its own step, and the other factor
// taken at the mean of its two ends, which is how the corners' infinite stretch is kept from spoiling the sum.
function buildMesh(st, m, a, b, tau) {
  const w = TAU / m, thB = (PI + tau) / m;
  for (let j = 0; j < NC; j++) colTh[j] = j <= NH ? thB * smoother(j / NH) : thB + (w - thB) * smoother((j - NH) / NH);
  const { PX, PY, LN, TH } = st;
  const RM = [];
  for (let i = 0; i < NR; i++) RM.push(Math.pow(RO[i], m));
  for (let j = 0; j < NC; j++) {
    const th = colTh[j], mt = m * th, cm = cos(mt), sm = sin(mt), cb2 = cos(mt - tau), sb2 = sin(mt - tau);
    TH[j] = th;
    for (let i = 0; i < NR; i++) {
      const x = RM[i];
      const ur = 1 - x * cm, ui = -x * sm, vr = 1 + x * cb2, vi = x * sb2;
      const la = 0.5 * log(ur * ur + ui * ui + 1e-30), aa = atan2(ui, ur);
      const lb = 0.5 * log(vr * vr + vi * vi + 1e-30), ab = atan2(vi, vr);
      uR[i] = ur; uI[i] = ui; vR[i] = vr; vI[i] = vi;
      mA[i] = ur * ur + ui * ui; mB[i] = vr * vr + vi * vi;
      let g = exp(a * la);
      UAr[i] = g * cos(a * aa); UAi[i] = g * sin(a * aa);
      g = exp((a - 1) * la);
      GAr[i] = g * cos((a - 1) * aa); GAi[i] = g * sin((a - 1) * aa);
      g = exp(b * lb);
      VBr[i] = g * cos(b * ab); VBi[i] = g * sin(b * ab);
      g = exp((b - 1) * lb);
      GBr[i] = g * cos((b - 1) * ab); GBi[i] = g * sin((b - 1) * ab);
      // at a corner the stretch is unbounded, so it is cut off where the cells are already far bigger than the panel
      lnn[i] = (a - 1) * max(la, -9.2) + (b - 1) * max(lb, -9.2);
    }
    const ec = cos(th), es = sin(th);
    let tr = 0, ti = 0;
    for (let i = 0; i < NR; i++) {
      if (i > 0) {
        const h = RO[i] - RO[i - 1];
        let fr, fi, gr, gi;
        const useA = min(mA[i], mA[i - 1]) <= min(mB[i], mB[i - 1]);
        const dr = useA ? uR[i] - uR[i - 1] : vR[i] - vR[i - 1], di = useA ? uI[i] - uI[i - 1] : vI[i] - vI[i - 1], dd = dr * dr + di * di;
        if (dd > 1e-20) {
          const e = useA ? a : b;
          const nr = useA ? UAr[i] - UAr[i - 1] : VBr[i] - VBr[i - 1], ni = useA ? UAi[i] - UAi[i - 1] : VBi[i] - VBi[i - 1];
          fr = (nr * dr + ni * di) / (e * dd);
          fi = (ni * dr - nr * di) / (e * dd);
          // the other factor, at the mean of its ends
          gr = 0.5 * ((useA ? GBr[i] + GBr[i - 1] : GAr[i] + GAr[i - 1]));
          gi = 0.5 * ((useA ? GBi[i] + GBi[i - 1] : GAi[i] + GAi[i - 1]));
        } else {
          // a step too small to divide by: the mean of the whole integrand at its ends
          fr = 0.5 * (GAr[i] * GBr[i] - GAi[i] * GBi[i] + GAr[i - 1] * GBr[i - 1] - GAi[i - 1] * GBi[i - 1]);
          fi = 0.5 * (GAr[i] * GBi[i] + GAi[i] * GBr[i] + GAr[i - 1] * GBi[i - 1] + GAi[i - 1] * GBr[i - 1]);
          gr = 1; gi = 0;
        }
        tr += h * (fr * gr - fi * gi);
        ti += h * (fr * gi + fi * gr);
      }
      const o = i * NC + j;
      PX[o] = tr * ec - ti * es;
      PY[o] = tr * es + ti * ec;
      LN[o] = lnn[i];
    }
  }
  // the last ray is the first turned by one wedge, so the wedges meet exactly
  const c = cos(w), s = sin(w);
  for (let i = 0; i < NR; i++) {
    const o = i * NC;
    PX[o + NC - 1] = PX[o] * c - PY[o] * s;
    PY[o + NC - 1] = PX[o] * s + PY[o] * c;
    LN[o + NC - 1] = LN[o];
  }
}

// ---- drawing --------------------------------------------------------------
function triangle(st, x0, y0, x1, y1, x2, y2, r0, r1, r2, t0, t1, t2, l0, l1, l2) {
  const det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
  if (det < 1e-5 && det > -1e-5) return;
  const inv = 1 / det;
  const xa = max(0, floor(min(x0, x1, x2) - 0.5)), xb = min(W - 1, floor(max(x0, x1, x2) + 0.5));
  const ya = max(0, floor(min(y0, y1, y2) - 0.5)), yb = min(H - 1, floor(max(y0, y1, y2) + 0.5));
  const { rho, tht, lnp, cov } = st;
  const eps = -2e-3;
  for (let y = ya; y <= yb; y++) {
    const py = y + 0.5 - y0;
    for (let x = xa; x <= xb; x++) {
      const px = x + 0.5 - x0;
      const l1b = (px * (y2 - y0) - (x2 - x0) * py) * inv;
      if (l1b < eps) continue;
      const l2b = ((x1 - x0) * py - px * (y1 - y0)) * inv;
      if (l2b < eps) continue;
      const l0b = 1 - l1b - l2b;
      if (l0b < eps) continue;
      const p = y * W + x;
      rho[p] = l0b * r0 + l1b * r1 + l2b * r2;
      tht[p] = l0b * t0 + l1b * t1 + l2b * t2;
      lnp[p] = l0b * l0 + l1b * l1 + l2b * l2;
      cov[p] = 1;
    }
  }
}

// the lights of the net at time t: every ring, every ray and every cell has its own slow lights
function lights(st, t, nRay) {
  const { rw, jw, cw, rt, jt, ct } = st;
  for (let i = 0; i < NRG; i++) {
    const q = i * 12;
    rt[i * 3] = 0.76 + 0.24 * sin(rw[q] * t + rw[q + 1]);                                // how bright the line is
    rt[i * 3 + 1] = 0.5 + A_BAND * sin(rw[q + 2] * t + rw[q + 3]);                       // how bright the band round it is
    rt[i * 3 + 2] = A_RHUE * sin(rw[q + 4] * t + rw[q + 5]);                             // how far its hue is turned
  }
  for (let j = 0; j < nRay; j++) {
    const q = j * 12;
    jt[j * 4] = 0.76 + 0.24 * sin(jw[q] * t + jw[q + 1]);
    jt[j * 4 + 1] = 0.5 + A_BAND * sin(jw[q + 2] * t + jw[q + 3]);
    jt[j * 4 + 2] = A_JHUE * sin(jw[q + 4] * t + jw[q + 5]);
    jt[j * 4 + 3] = 1 - A_RIM + A_RIM * sin(jw[q + 6] * t + jw[q + 7]);                  // the rim there
  }
  for (let i = 0; i < NRG; i++)
    for (let j = 0; j < nRay; j++) {
      const q = (i * NRAY + j) * 2, c = (i * NRAY + j) * 2;
      ct[c] = 0.5 + 0.5 * sin(cw[q * 2] * t + cw[q * 2 + 1]);
      ct[c + 1] = 0.5 + 0.5 * sin(cw[q * 2 + 2] * t + cw[q * 2 + 3]);
    }
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const ks = st.ks, o = st.ou, m = st.m;

  // ---- the star
  const u = cl(Math.pow(ks[1] / 3, 1.5) + 0.11 * o[0], 0, 1);
  const aHi = 0.93 * (1 - 1 / m), aLo = 0.13;
  const a = aHi + (aLo - aHi) * u, b = 2 - 2 / m - a;
  const tau = cl(2.3 * ks[3] + 0.9 * o[1], -2.6, 2.6);
  buildMesh(st, m, a, b, tau);
  const { PX, PY, LN, TH, SX, SY } = st;
  let rmax = 0;
  for (let j = 0; j < NC; j++) {
    const q = (NR - 1) * NC + j;
    rmax = max(rmax, PX[q] * PX[q] + PY[q] * PY[q]);
  }
  const S = (30.9 + 0.8 * sin(st.t * 0.083) + 0.6 * sin(st.t * 0.131 + 1)) / sqrt(rmax);
  const lnS = log(S);

  const { rho, tht, lnp, cov } = st;
  cov.fill(0);
  const w = TAU / m;
  // one point up, and the twist leans the whole star a few degrees the way it winds
  const psi = -PI / 2 + 0.14 * ks[3];
  for (let k = 0; k < m; k++) {
    const ph = psi + k * w, c = cos(ph), s = sin(ph), off = k * w;
    for (let q = 0; q < NN; q++) {
      SX[q] = CXP + S * (PX[q] * c - PY[q] * s);
      SY[q] = CYP + S * (PX[q] * s + PY[q] * c);
    }
    for (let i = 0; i < NR - 1; i++)
      for (let j = 0; j < NC - 1; j++) {
        const q0 = i * NC + j, q1 = q0 + NC, q2 = q0 + 1, q3 = q1 + 1;
        triangle(st, SX[q0], SY[q0], SX[q1], SY[q1], SX[q2], SY[q2], RO[i], RO[i + 1], RO[i], TH[j] + off, TH[j] + off, TH[j + 1] + off, LN[q0], LN[q1], LN[q2]);
        triangle(st, SX[q1], SY[q1], SX[q3], SY[q3], SX[q2], SY[q2], RO[i + 1], RO[i + 1], RO[i], TH[j] + off, TH[j + 1] + off, TH[j + 1] + off, LN[q1], LN[q3], LN[q2]);
      }
  }

  // ---- the net and the colours
  // the rings are about 6 LEDs apart at the middle whatever the star, so a sharp star with a small body has fewer rings
  const dr = cl((6 + 0.7 * o[9]) / S, 0.2, 0.42), roff = st.roff, nW = m === 3 ? 3 : 2, nRay = nW * m;
  const dth = w / nW, thoff = st.thoff;
  const H0 = 0.58 + ks[0] + 0.04 * o[5], sp = 0.36 + 0.04 * o[7], hr = 0.1 * o[11];
  const bp = st.bp, t = st.t, hp = st.hp;
  const { R, G, B, rt, jt, ct } = st;
  lights(st, t, nRay);
  const hc = [0, 0, 0, 0, 0], hs = [0, 0, 0, 0, 0];
  for (let n = 0; n < NHP; n++) { hc[n] = cos(hp[n]); hs[n] = sin(hp[n]); }
  const gain = st.gain, { mw, mc } = st;
  for (let i = 0; i < NMIST; i++) {
    const q = i * 4, v = 0.5 + 0.5 * sin(mw[q] * t + mw[q + 1]), h = 0.5 + 0.5 * sin(mw[q + 2] * t + mw[q + 3]);
    hsv(H0 - 0.08 + 0.34 * h, 0.9, A_MIST * v * v);
    mc[i * 3] = cr; mc[i * 3 + 1] = cg; mc[i * 3 + 2] = cb;
  }
  for (let p = 0; p < NPX; p++) {
    if (!cov[p]) { R[p] = G[p] = B[p] = 0; continue; }
    const rh = rho[p], th = tht[p];
    const e = exp(lnp[p] + lnS);
    // the hue round the star: a few waves of angle, each turning at its own speed
    const c1 = cos(th), s1 = sin(th);
    let cn = c1, sn = s1, hh = 0;
    for (let n = 0; n < NHP; n++) {
      hh += HW[n] * (sn * hc[n] + cn * hs[n]);
      const cx = cn * c1 - sn * s1;
      sn = sn * c1 + cn * s1;
      cn = cx;
    }
    const hue = H0 + sp * hh + hr * rh;
    // blue lines on the indigo ground would vanish, so they turn pale; dim red and orange read brown, so they stay bright
    let hd = hue - floor(hue) - 0.67;
    hd = abs(hd - Math.round(hd));
    const bw = exp(-(hd * hd) / 0.012);
    let wd = hue - floor(hue) - 0.06;
    wd = abs(wd - Math.round(wd));
    const warm = 0.75 * exp(-(wd * wd) / 0.012);
    // rings
    const gr = rh / dr - roff, f0 = floor(gr), fr = gr - f0, kn = fr < 0.5 ? f0 : f0 + 1;
    const sr = dr * e, dring = min(fr, 1 - fr) * sr;
    const wr = sstep(3.6, 6.5, sr);
    const ri = (((kn % NRG) + NRG) % NRG) * 3;
    const lpR = 1 - sstep(0.6, 1.9, dring), sg2 = 3, haloR = exp(-(dring * dring) / (sg2 * sg2));
    const rv = rt[ri] + (1 - rt[ri]) * warm, rb = rt[ri + 1];
    const ringT = wr * (lpR * 0.95 * rv + haloR * 0.22 * (0.5 + rb) * rv) + (1 - wr) * min(0.4, 2.6 / sr) * (0.5 + 0.5 * rb);
    // rays
    const gt = (th - thoff) / dth, g0 = floor(gt), ft = gt - g0, kt = ft < 0.5 ? g0 : g0 + 1;
    const st2 = dth * rh * e, dray = min(ft, 1 - ft) * st2;
    const wt = sstep(3.4, 6.0, st2);
    const jk = ((kt % nRay) + nRay) % nRay, ji = jk * 4;
    const lpT = 1 - sstep(0.35, 1.45, dray), haloT = exp(-(dray * dray) / 5.5);
    const jv = jt[ji] + (1 - jt[ji]) * warm, jb = jt[ji + 1];
    const rayT = wt * (lpT * 0.8 * jv + haloT * 0.14 * (0.5 + jb) * jv) + (1 - wt) * min(0.22, 1.4 / max(st2, 0.1)) * sstep(0.12, 0.4, rh) * (0.5 + 0.5 * jb);
    // the cell the LED is in
    const cj = ((floor(gt) % nRay) + nRay) % nRay, ci = ((((floor(gr) % NRG) + NRG) % NRG) * NRAY + cj) * 2;
    const band = 0.5 + 0.5 * sin(TAU * (rh * 1.4 + bp));
    hsv(0.6 + 0.2 * ct[ci + 1] + 0.02 * s1, 0.95, 0.045 + 0.03 * band + A_CELL * ct[ci] * ct[ci]);
    let r = cr, g = cg, bl = cb;
    hsv(hue + rt[ri + 2], 0.92 - 0.42 * bw, 1);
    r += cr * ringT; g += cg * ringT; bl += cb * ringT;
    hsv(hue + 0.04 + jt[ji + 2], 0.8 - 0.35 * bw, 1);
    const rayK = rayT * (0.55 + 0.45 * rh + 0.3 * warm);
    r += cr * rayK; g += cg * rayK; bl += cb * rayK;
    // the rim: a bright thin line and a glow, brighter in some places than in others
    const db = (1 - rh) * e;
    if (db < 5) {
      const rim = (1 - sstep(0.5, 1.7, db)) * 0.8 + 0.35 * exp(-(db * db) / 7);
      const fs = gt - floor(gt), sm = fs * fs * (3 - 2 * fs), j2 = (jk + 1) % nRay;
      const rb2 = jt[ji + 3] + (jt[j2 * 4 + 3] - jt[ji + 3]) * sm;
      const rh2 = jt[ji + 2] + (jt[j2 * 4 + 2] - jt[ji + 2]) * sm;
      hsv(hue + 2 * rh2, 0.45, 1);
      const rk = rim * rb2;
      r += cr * rk; g += cg * rk; bl += cb * rk;
    }
    R[p] = r; G[p] = g; B[p] = bl;
  }
  // bloom
  const { bl: bA, bt: bB } = st;
  bA.fill(0);
  for (let p = 0; p < NPX; p++) {
    const q = ((p >> 8) * BX + ((p & 63) >> 2)) * 3;
    bA[q] += min(R[p], 1) / 16; bA[q + 1] += min(G[p], 1) / 16; bA[q + 2] += min(B[p], 1) / 16;
  }
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < BY; y++)
      for (let x = 0; x < BX; x++)
        for (let c = 0; c < 3; c++) {
          const q = (y * BX + x) * 3 + c;
          bB[q] = 0.5 * bA[q] + 0.25 * (bA[(y * BX + max(0, x - 1)) * 3 + c] + bA[(y * BX + min(BX - 1, x + 1)) * 3 + c]);
        }
    for (let y = 0; y < BY; y++)
      for (let x = 0; x < BX; x++)
        for (let c = 0; c < 3; c++) {
          const q = (y * BX + x) * 3 + c;
          bA[q] = 0.5 * bB[q] + 0.25 * (bB[(max(0, y - 1) * BX + x) * 3 + c] + bB[(min(BY - 1, y + 1) * BX + x) * 3 + c]);
        }
  }
  for (let p = 0; p < NPX; p++) {
    const x = p & 63, y = p >> 6;
    const gx = (x + 0.5) / 4 - 0.5, gy = (y + 0.5) / 4 - 0.5;
    const x0 = max(0, min(BX - 2, floor(gx))), y0 = max(0, min(BY - 2, floor(gy)));
    const fx = cl(gx - x0, 0, 1), fy = cl(gy - y0, 0, 1);
    const q = (y0 * BX + x0) * 3, bw = cov[p] ? 0.1 : 0.55;
    let r = R[p], g = G[p], bl = B[p];
    if (!cov[p]) {
      const mx = x / MS, my = y / MS, ix = min(MX - 2, floor(mx)), iy = min(MY - 2, floor(my)), mfx = mx - ix, mfy = my - iy;
      const n0 = (iy * MX + ix) * 3, n1 = n0 + 3, n2 = n0 + MX * 3, n3 = n2 + 3;
      const w0 = (1 - mfx) * (1 - mfy), w1 = mfx * (1 - mfy), w2 = (1 - mfx) * mfy, w3 = mfx * mfy;
      r += mc[n0] * w0 + mc[n1] * w1 + mc[n2] * w2 + mc[n3] * w3;
      g += mc[n0 + 1] * w0 + mc[n1 + 1] * w1 + mc[n2 + 1] * w2 + mc[n3 + 1] * w3;
      bl += mc[n0 + 2] * w0 + mc[n1 + 2] * w1 + mc[n2 + 2] * w2 + mc[n3 + 2] * w3;
    }
    for (let c = 0; c < 3; c++) {
      const v = (bA[q + c] * (1 - fx) + bA[q + 3 + c] * fx) * (1 - fy) + (bA[q + BX * 3 + c] * (1 - fx) + bA[q + BX * 3 + 3 + c] * fx) * fy;
      if (c === 0) r += v * bw; else if (c === 1) g += v * bw; else bl += v * bw;
    }
    const mx = max(r, g, bl);
    if (mx > 0.88) {
      const k = (0.88 + 0.1 * (1 - exp(-(mx - 0.88) / 0.1))) / mx;
      r *= k; g *= k; bl *= k;
    }
    r *= gain; g *= gain; bl *= gain;
    display.setPixel(p % W, (p / W) | 0, (r * 255 + 0.5) | 0, (g * 255 + 0.5) | 0, (bl * 255 + 0.5) | 0);
  }
}
