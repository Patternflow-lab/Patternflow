// ===== Patternflow pattern =====
// Title:   Sight Lines
// Family:  visibility
// Idea:    A time series stands as twenty-odd bars that drift left while new ones grow in at the right, and every pair of bars whose tops can see each other over everything between them is joined by a thin sight line, warm amber for near pairs and cool teal for far ones, so a net of cables hangs over a dark skyline, the tall hub bars glow at their caps, the lines come and go as the bars move, and a knob roughens the series from a smooth swell to a jagged one.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 304; after the natural visibility graph (Lucas Lacasa, Bartolo Luque, Fernando Ballesteros, Jordi Luque and Juan Carlos Nuno, 2008) and its limited penetrable variant (Tongfeng Zhou, Ningde Jin, Zhongke Gao and Yuebin Luo, 2012), the series a sum of Ornstein-Uhlenbeck processes whose scale tau has amplitude tau^H
// Round:   306
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Roughness=0..3, Blockers=0..3, Pace=0..0.12
//
// Knob 1: Hue. Turns the arc of colours, near lines to far lines, bodies and ground together, one full turn over the range. At 0 it runs from amber to teal over a navy ground.
// Knob 2: Roughness. 0 to 3, opening at 2. The Hurst exponent H of the series, 0.9 at 0 and 0.1 at 3. At 0 the bars rise and fall in long smooth swells, most bars see most others, and a fan of long lines fills the sky. At 3 each bar jumps from the last, the skyline breaks up and the net thins out.
// Knob 3: Blockers. 0 to 3, opening at 0. How many bars a sight line may pass through and still count. At 0 it is the plain visibility graph, and each step lets lines through one more bar, faint where they go behind the bodies, so the net thickens at the whole numbers.
// Knob 4: Pace. 0 to 0.12, opening at 0.06. How fast the series drifts left, from a bar every five and a half seconds to a bar a second. The bars keep breathing up and down at the slow end.

const W = 64, H = 128, NPX = W * H;
const { floor, min, max, abs, exp, sqrt, cos, pow, PI } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---- the bars --------------------------------------------------------------
// A bar is 2 LEDs wide on a pitch of 3. The newest is born with its centre at XR and the row drifts left; a bar is kept
// until its centre is 9 LEDs past the edge, so lines to a bar leaving the panel fade out instead of popping.
const PITCH = 3, XR = 63, XGONE = -9;
const NBR = 32;                              // slots of the ring the bars live in
const HLO = 8, HHI = 124;                    // the LED height a bar can have, floor to cap
const CAPH = 2;

// ---- the series ------------------------------------------------------------
// One bar of the series is one step of a bank of Ornstein-Uhlenbeck processes, one for each time scale tau (in bars,
// each octave from half a bar to 32), and a bar's value is the sum of the processes with the scale tau weighted by
// tau^H. Each bar keeps the seven numbers of its step, so the weighting is done when it is drawn and the Roughness knob
// reshapes every bar on the panel at once. New bars are new steps of the bank, nothing is made ahead and nothing repeats.
const NS = 7;
const TAUS = [0.5, 1, 2, 4, 8, 16, 32];
const OA = TAUS.map((t) => exp(-1 / t));
const OB = OA.map((a) => sqrt(1 - a * a));
const R2MAX = 3, PMAX = 0.12;

// ---- the edges -------------------------------------------------------------
// a pair d bars apart is drawn the stronger the farther apart it is; the pairs next to each other always see each other
// and are left out
const WD = [0, 0, 0.6, 0.8, 1];
const MARGIN = 1.2;                          // LEDs of clearance over a bar before it stops counting as in the way
const N0 = 34;                               // how many lines of 25 LEDs at full strength before the ink is spread thinner

// slow smooth swells, cosines over the width of the panel, that bend the whole skyline and keep it from settling
const NM = 6, MA = 0.5;
const MT = [14, 12, 10, 9, 8, 7];
// wanderers, each with its own memory time in seconds: the pace, the hue of the arc, the height of the skyline's
// swing, its centre, the hue and brightness of the bodies and the strength of the ink
const NOU = 7;
const OUT = [30, 16, 22, 26, 14, 12, 20];
const MGX = 8, MGY = 16, MGS = 8, A_MIST = 70;   // mist nodes, their spacing in LEDs, and how bright the mist gets

// the four nodes of the mist and their Catmull-Rom weights for each LED column and row
function nodeTable(n, count, idx, wt) {
  for (let p = 0; p < n; p++) {
    const g = (p + 0.5) / MGS - 0.5, i = floor(g), t = g - i, t2 = t * t, t3 = t2 * t;
    for (let k = 0; k < 4; k++) idx[p * 4 + k] = cl(i - 1 + k, 0, count - 1);
    wt[p * 4] = (-t3 + 2 * t2 - t) / 2;
    wt[p * 4 + 1] = (3 * t3 - 5 * t2 + 2) / 2;
    wt[p * 4 + 2] = (-3 * t3 + 4 * t2 + t) / 2;
    wt[p * 4 + 3] = (t3 - t2) / 2;
  }
}
const XI = new Int32Array(W * 4), XW = new Float32Array(W * 4), YI = new Int32Array(H * 4), YW = new Float32Array(H * 4);
nodeTable(W, MGX, XI, XW);
nodeTable(H, MGY, YI, YW);

// ---- random ---------------------------------------------------------------
function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const gs = (st) => (rnd(st) + rnd(st) + rnd(st) + rnd(st) - 2) * 1.7320508;

export function setup(params) {
  const st = {
    init: false, t: 0, rs: (Math.random() * 4294967296) >>> 0,
    k: [0, 2, 0, 0.06], ks: [0, 2, 0, 0.06],
    ou: new Float64Array(NOU), md: new Float64Array(NM), bank: new Float64Array(NS),
    u: 0, first: 0, last: -1, n: 0, scale: 1, S: 0,
    ord: new Int32Array(NBR),
    bcomp: new Float32Array(NBR * NS), bage: new Float32Array(NBR), bwob: new Float32Array(NBR),
    bgl: new Float32Array(NBR), bbd: new Float32Array(NBR * 3), bx: new Float32Array(NBR), bh: new Float32Array(NBR), bg: new Float32Array(NBR), bvis: new Float32Array(NBR),
    bdeg: new Float32Array(NBR), bcr: new Float32Array(NBR), bcg: new Float32Array(NBR), bcb: new Float32Array(NBR),
    E: new Float32Array(NBR * NBR), sh: new Float32Array(NBR * NBR),
    amp: new Float64Array(NS), warm: [1, 0.6, 0.2], cold: [0.2, 0.9, 0.9], ground: [0.02, 0.04, 0.1], mist: [0.1, 0.2, 1],
    hx: new Float32Array(MGY * W), ml: new Float64Array(MGX * MGY), mt: new Float32Array(MGX * MGY), mg: new Float32Array(MGX * MGY),
    R: new Float32Array(NPX), G: new Float32Array(NPX), B: new Float32Array(NPX),
    LR: new Float32Array(NPX), LG: new Float32Array(NPX), LB: new Float32Array(NPX),
  };
  for (let i = 0; i < NOU; i++) st.ou[i] = gs(st);
  for (let i = 0; i < NM; i++) st.md[i] = gs(st);
  for (let i = 0; i < MGX * MGY; i++) { st.ml[i] = gs(st); st.mt[i] = 9 + 11 * rnd(st); }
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

// ---- bars -----------------------------------------------------------------
function bankStep(st) {
  const x = st.bank;
  for (let i = 0; i < NS; i++) x[i] = OA[i] * x[i] + OB[i] * gs(st);
}

function birth(st, id, age) {
  const s = id & (NBR - 1);
  bankStep(st);
  for (let i = 0; i < NS; i++) st.bcomp[s * NS + i] = st.bank[i];
  st.bage[s] = age;
  st.bwob[s] = gs(st);
  st.bgl[s] = gs(st);
  st.bh[s] = 0;
  st.bg[s] = 0;
  // the lines this slot had in its last life are gone
  for (let j = 0; j < NBR; j++) { st.E[s * NBR + j] = 0; st.E[j * NBR + s] = 0; st.sh[s * NBR + j] = gs(st); st.sh[j * NBR + s] = gs(st); }
}

function start(st) {
  st.init = true;
  st.ks = st.k.slice();
  for (let i = 0; i < NS; i++) st.bank[i] = gs(st);
  const n0 = 25;
  for (let id = 0; id < n0; id++) birth(st, id, 5);
  st.first = 0; st.last = n0 - 1; st.u = n0 - 1;
}

// ---- state ----------------------------------------------------------------
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0, R2MAX), cl(kv[2], 0, 3), cl(kv[3], 0, PMAX)];
  const d = cl(dt || 0, 0, 0.1);
  if (!st.init) start(st);
  const a = 1 - exp(-d / 0.25);
  for (let i = 1; i < 4; i++) st.ks[i] += (st.k[i] - st.ks[i]) * a;
  st.ks[0] = st.k[0];
  st.t += d;
  const ou = st.ou;
  for (let i = 0; i < NOU; i++) ou[i] += (-ou[i] * d) / OUT[i] + sqrt((2 * d) / OUT[i]) * gs(st);
  for (let i = 0; i < NM; i++) st.md[i] += (-st.md[i] * d) / MT[i] + sqrt((2 * d) / MT[i]) * gs(st);

  // ---- the roughness: H runs from 0.9 (smooth) at the bottom of the knob to 0.1 (rough) at the top
  const ru = cl(st.ks[1] / R2MAX, 0, 1), Hu = 0.9 - 0.8 * ru;
  for (let i = 0; i < NS; i++) st.amp[i] = pow(TAUS[i], Hu);

  // ---- the drift
  const pu = cl(st.ks[3] / PMAX, 0, 1);
  const v = max(0.05, (0.18 + 0.9 * pow(pu, 1.3)) * (1 + 0.14 * cl(ou[0], -2, 2)));
  st.u += v * d;
  while (floor(st.u) > st.last) birth(st, ++st.last, 0);
  while (st.first < st.last - 2 && XR - (st.u - st.first) * PITCH < XGONE) st.first++;
  const first = st.first, n = st.last - first + 1;
  st.n = n;

  // ---- the series, its window statistics and the heights
  const ord = st.ord, amp = st.amp, bcomp = st.bcomp;
  const sv = bufS;
  let sw = 0, sm = 0;
  for (let i = 0; i < n; i++) {
    const id = first + i, s = id & (NBR - 1);
    ord[i] = s;
    const xc = XR - (st.u - id) * PITCH;
    st.bx[s] = xc;
    st.bage[s] += d;
    const gr = cl(st.bage[s] / 1.1, 0, 1);
    st.bg[s] = 1 - (1 - gr) * (1 - gr) * (1 - gr);
    st.bvis[s] = sstep(-8, 2, xc);
    let x = 0;
    for (let j = 0; j < NS; j++) x += amp[j] * bcomp[s * NS + j];
    sv[i] = x;
    const w = sstep(-6, 8, xc) * st.bg[s];
    sw += w; sm += w * x;
    bufW[i] = w;
  }
  const mu = sm / max(sw, 1e-6);
  // the straight-line trend of the window is taken out of the series: a visibility graph does not change when a
  // line is added to the series, and the picture would otherwise be a ramp up or down most of the time
  let sx = 0, sxx = 0, sxs = 0;
  for (let i = 0; i < n; i++) { const xx = st.bx[ord[i]], w = bufW[i]; sx += w * xx; sxx += w * xx * xx; sxs += w * xx * sv[i]; }
  const xm = sx / max(sw, 1e-6), slope = (sxs / max(sw, 1e-6) - xm * mu) / max(sxx / max(sw, 1e-6) - xm * xm, 1e-6);
  let vr = 0;
  for (let i = 0; i < n; i++) { sv[i] -= slope * (st.bx[ord[i]] - xm); }
  for (let i = 0; i < n; i++) vr += bufW[i] * (sv[i] - mu) * (sv[i] - mu);
  const sd = sqrt(vr / max(sw, 1e-6)) + 1e-6;
  // the bars keep breathing: each has a slow wander of its own, larger the rougher the series
  // and the whole skyline sways in a few broad swells, which a rough series has less need of
  const wa = 0.3 + 0.3 * ru, ma = MA * (1 - 0.65 * ru), wd = exp(-d / 7), wq = sqrt(1 - wd * wd);
  const gain = cl(0.8 + 0.08 * ou[2], 0.62, 0.95), mid = 0.5 + 0.025 * cl(ou[3], -2, 2);
  for (let i = 0; i < n; i++) {
    const s = ord[i];
    st.bwob[s] = st.bwob[s] * wd + wq * gs(st);
    let sw2 = 0;
    const uu = (st.bx[s] + 9) * (PI / 72);
    for (let m = 0; m < NM; m++) sw2 += st.md[m] * cos((m + 1) * uu) / sqrt(m + 1);
    const z = (sv[i] - mu) / sd + wa * st.bwob[s] + ma * sw2;
    const q = z / 2.2, sq = q / pow(1 + q * q * q * q, 0.25);
    st.bh[s] = (HLO + (HHI - HLO) * (mid + 0.5 * gain * sq)) * st.bg[s];
  }

  // ---- the colours: an arc from near to far, and the body and ground that go with it
  const h0 = 0.105 + st.ks[0] + 0.02 * cl(ou[1], -2, 2), hb = h0 + 0.03 * cl(ou[4], -2, 2), bv = 1 + 0.08 * cl(ou[5], -2, 2);
  hsv(h0 - 0.015, 0.85, 1); st.warm[0] = cr; st.warm[1] = cg; st.warm[2] = cb;
  hsv(h0 + 0.41, 0.82, 0.95); st.cold[0] = cr; st.cold[1] = cg; st.cold[2] = cb;
  hsv(hb + 0.53, 0.88, 0.085 * bv); st.ground[0] = cr; st.ground[1] = cg; st.ground[2] = cb;
  hsv(hb + 0.56, 0.6, 1); st.mist[0] = cr; st.mist[1] = cg; st.mist[2] = cb;
  // each body has a slow glow and tint of its own
  const gd = exp(-d / 11), gq = sqrt(1 - gd * gd);
  for (let i = 0; i < n; i++) {
    const s = ord[i], g = cl(st.bgl[s] = st.bgl[s] * gd + gq * gs(st), -2, 2);
    hsv(hb + 0.5 + 0.06 * g, 0.56, 0.28 * bv * cl(1 + 0.6 * g, 0.35, 1.9));
    st.bbd[s * 3] = cr; st.bbd[s * 3 + 1] = cg; st.bbd[s * 3 + 2] = cb;
  }

  // ---- the edges
  const Ls = st.ks[2], Leff = floor(Ls) + sstep(0.3, 0.7, Ls - floor(Ls)), lim = Leff + 1;
  const E = st.E, sh = st.sh, bh = st.bh, bvis = st.bvis, ae = 1 - exp(-d / 0.1), shd = exp(-d / 8), shq = sqrt(1 - shd * shd);
  const deg = st.bdeg, ccr = st.bcr, ccg = st.bcg, ccb = st.bcb;
  for (let i = 0; i < n; i++) { const s = ord[i]; deg[s] = 0; ccr[s] = 0; ccg[s] = 0; ccb[s] = 0; }
  const warm = st.warm, cold = st.cold;
  let S = 0;
  for (let i = 0; i < n; i++) {
    const sa = ord[i], ha = bh[sa];
    for (let j = i + 1; j < n; j++) {
      const sb = ord[j], dd = j - i, slope = (bh[sb] - ha) / dd;
      let blk = 0;
      // a bar is 2 LEDs wide, so on a steep line the lower side of the bar sits higher than the line at its centre
      const sl = abs(slope) / PITCH;
      for (let c = 1; c < dd && blk < lim; c++) {
        const clr = ha + slope * c - bh[ord[i + c]] - sl;
        const t = cl(0.5 - clr / (2 * MARGIN), 0, 1);
        blk += t * t * (3 - 2 * t);
      }
      let tg = 0;
      if (blk < lim) tg = (cl(lim - blk, 0, 1) / (1 + 0.35 * blk)) * WD[dd < 4 ? dd : 4] * min(bvis[sa], bvis[sb]);
      const key = sa * NBR + sb;
      const e = (E[key] += (tg - E[key]) * ae);
      if (e > 0.003) {
        S += e * sqrt(dd * dd * 9 + (bh[sb] - ha) * (bh[sb] - ha)) * (1 / 25);
        sh[key] = sh[key] * shd + shq * gs(st);
        if (dd > 1) {
          const t = sstep(2, 13, dd), w = e * (dd > 2 ? 1 : 0.6);
          const r = warm[0] + (cold[0] - warm[0]) * t, g = warm[1] + (cold[1] - warm[1]) * t, b = warm[2] + (cold[2] - warm[2]) * t;
          deg[sa] += e; deg[sb] += e;
          ccr[sa] += w * r; ccg[sa] += w * g; ccb[sa] += w * b;
          ccr[sb] += w * r; ccg[sb] += w * g; ccb[sb] += w * b;
        }
      }
    }
  }
  // many lines share the ink: past N0 of them each gets fainter, so the lines that cross still outshine the rest
  st.scale += (min(1, pow(N0 / max(S, 1e-3), 0.85)) - st.scale) * (1 - exp(-d / 0.5));
  st.S = S;

  // ---- the mist: a lattice of slow lights behind the bars, each node with a wander of its own
  const ml = st.ml, mt = st.mt, mg = st.mg;
  for (let i = 0; i < MGX * MGY; i++) {
    ml[i] += (-ml[i] * d) / mt[i] + sqrt((2 * d) / mt[i]) * gs(st);
    mg[i] = sstep(-0.7, 2, ml[i]);
  }
}

const bufS = new Float64Array(NBR), bufW = new Float64Array(NBR);

// ---- the line -------------------------------------------------------------
// add colour (r, g, b) times the coverage of a line of thickness th from (x0, y0) to (x1, y1) to the buffers
function seg(LR, LG, LB, x0, y0, x1, y1, th, r, g, b) {
  const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
  if (len < 1e-3) return;
  const nx = -dy / len, ny = dx / len, ux = dx / len, uy = dy / len, hw = th * 0.5 + 0.5;
  if (abs(dx) >= abs(dy)) {
    const m = dy / dx, reach = hw * sqrt(1 + m * m) + 0.5;
    const xa = max(0, floor(min(x0, x1) - 1)), xb = min(W - 1, floor(max(x0, x1) + 1));
    for (let x = xa; x <= xb; x++) {
      const xs = x + 0.5, yl = y0 + m * (xs - x0);
      const ya = max(0, floor(yl - reach)), yb = min(H - 1, floor(yl + reach));
      for (let y = ya; y <= yb; y++) {
        const px = xs - x0, py = y + 0.5 - y0;
        const c = cl(hw - abs(px * nx + py * ny), 0, 1) * cl(px * ux + py * uy + 0.5, 0, 1) * cl(len - (px * ux + py * uy) + 0.5, 0, 1);
        if (c > 0) { const o = y * W + x; LR[o] += r * c; LG[o] += g * c; LB[o] += b * c; }
      }
    }
  } else {
    const m = dx / dy, reach = hw * sqrt(1 + m * m) + 0.5;
    const ya = max(0, floor(min(y0, y1) - 1)), yb = min(H - 1, floor(max(y0, y1) + 1));
    for (let y = ya; y <= yb; y++) {
      const ys = y + 0.5, xl = x0 + m * (ys - y0);
      const xa = max(0, floor(xl - reach)), xb = min(W - 1, floor(xl + reach));
      for (let x = xa; x <= xb; x++) {
        const px = x + 0.5 - x0, py = ys - y0;
        const c = cl(hw - abs(px * nx + py * ny), 0, 1) * cl(px * ux + py * uy + 0.5, 0, 1) * cl(len - (px * ux + py * uy) + 0.5, 0, 1);
        if (c > 0) { const o = y * W + x; LR[o] += r * c; LG[o] += g * c; LB[o] += b * c; }
      }
    }
  }
}

// ---- draw -----------------------------------------------------------------
export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const { R, G, B, LR, LG, LB, ord, bx, bh, E } = st, n = st.n;
  const g0 = st.ground, warm = st.warm, cold = st.cold, mg = st.mg, mc = st.mist;

  // the ground: a faint glow rising from the floor, and the mist, its nodes joined by cubic curves so the lights are round
  const hx = st.hx;
  for (let r = 0; r < MGY; r++) {
    for (let x = 0; x < W; x++) {
      const q = x * 4;
      hx[r * W + x] = mg[r * MGX + XI[q]] * XW[q] + mg[r * MGX + XI[q + 1]] * XW[q + 1] + mg[r * MGX + XI[q + 2]] * XW[q + 2] + mg[r * MGX + XI[q + 3]] * XW[q + 3];
    }
  }
  for (let y = 0, o = 0; y < H; y++) {
    const yf = (y + 0.5) / H, gl = 0.55 + 1.6 * yf * yf * yf, q = y * 4;
    const r0 = YI[q] * W, r1 = YI[q + 1] * W, r2 = YI[q + 2] * W, r3 = YI[q + 3] * W, w0 = YW[q], w1 = YW[q + 1], w2 = YW[q + 2], w3 = YW[q + 3];
    for (let x = 0; x < W; x++, o++) {
      const m = A_MIST * cl(hx[r0 + x] * w0 + hx[r1 + x] * w1 + hx[r2 + x] * w2 + hx[r3 + x] * w3, 0, 1.1);
      R[o] = 255 * g0[0] * gl + mc[0] * m;
      G[o] = 255 * g0[1] * gl + mc[1] * m;
      B[o] = 255 * g0[2] * gl + mc[2] * m;
      LR[o] = 0; LG[o] = 0; LB[o] = 0;
    }
  }

  // the lines
  const sc = st.scale * 0.8 * (1 + 0.2 * cl(st.ou[6], -2, 2));
  for (let i = 0; i < n; i++) {
    const sa = ord[i], xa = bx[sa], ya = H - bh[sa] + 0.7;
    for (let j = i + 1; j < n; j++) {
      const sb = ord[j], e = E[sa * NBR + sb];
      if (e < 0.012) continue;
      const dd = j - i, t = sstep(2, 13, dd), a = e * sc * (1 + 0.4 * cl(st.sh[sa * NBR + sb], -1.6, 1.6));
      seg(LR, LG, LB, xa, ya, bx[sb], H - bh[sb] + 0.7, 1.55, a * (warm[0] + (cold[0] - warm[0]) * t), a * (warm[1] + (cold[1] - warm[1]) * t), a * (warm[2] + (cold[2] - warm[2]) * t));
    }
  }
  for (let o = 0; o < NPX; o++) {
    const lr = LR[o], lg = LG[o], lb = LB[o];
    if (lr + lg + lb > 0) { R[o] += 255 * (1 - exp(-lr)); G[o] += 255 * (1 - exp(-lg)); B[o] += 255 * (1 - exp(-lb)); }
  }

  // the bodies, over the lines: a line that goes through a blocker is seen only faintly behind it
  for (let i = 0; i < n; i++) {
    const s = ord[i], xc = bx[s], h = bh[s];
    if (h < 0.4) continue;
    const top = H - h, x0 = max(0, floor(xc - 1)), x1 = min(W - 1, floor(xc + 1 - 1e-6));
    const hub = sstep(0.4, 6, st.bdeg[s]), br0 = st.bbd[s * 3] * 255, bg0 = st.bbd[s * 3 + 1] * 255, bb0 = st.bbd[s * 3 + 2] * 255;
    for (let x = x0; x <= x1; x++) {
      const cv = cl(min(xc + 1, x + 1) - max(xc - 1, x), 0, 1);
      if (cv <= 0) continue;
      const ytop = max(0, floor(top));
      for (let y = ytop; y < H; y++) {
        const cy = cl(y + 1 - top, 0, 1), dp = (y + 0.5 - top) / max(h, 1);
        const lt = (1 + 0.25 * hub) * (1 - 0.55 * dp);
        const o = y * W + x, al = cv * cy * 0.9;
        R[o] += (br0 * lt - R[o]) * al;
        G[o] += (bg0 * lt - G[o]) * al;
        B[o] += (bb0 * lt - B[o]) * al;
      }
    }
  }

  // the caps, and a soft glow round the hubs
  for (let i = 0; i < n; i++) {
    const s = ord[i], xc = bx[s], h = bh[s];
    if (h < 0.4) continue;
    const top = H - h, dg = st.bdeg[s], hub = sstep(0.4, 6, dg), wsum = max(dg, 0.05);
    let r = 0, g = 0, b = 0;
    if (dg > 0.05) { r = st.bcr[s] / wsum; g = st.bcg[s] / wsum; b = st.bcb[s] / wsum; } else { r = cold[0]; g = cold[1]; b = cold[2]; }
    const lift = 0.45 * hub, br = (0.7 + 0.3 * hub) * 255;
    r = (r + (1 - r) * lift) * br; g = (g + (1 - g) * lift) * br; b = (b + (1 - b) * lift) * br;
    const x0 = max(0, floor(xc - 1)), x1 = min(W - 1, floor(xc + 1 - 1e-6));
    for (let x = x0; x <= x1; x++) {
      const cv = cl(min(xc + 1, x + 1) - max(xc - 1, x), 0, 1);
      for (let y = max(0, floor(top)); y < min(H, floor(top) + CAPH + 1); y++) {
        const cy = cl(min(top + CAPH, y + 1) - max(top, y), 0, 1), al = cv * cy;
        if (al <= 0) continue;
        const o = y * W + x;
        R[o] += (r - R[o]) * al; G[o] += (g - G[o]) * al; B[o] += (b - B[o]) * al;
      }
    }
    // glow
    const gi = 0.5 * hub * hub + 0.04, rr = 5, cy0 = top + 1;
    const gx0 = max(0, floor(xc - rr)), gx1 = min(W - 1, floor(xc + rr)), gy0 = max(0, floor(cy0 - rr)), gy1 = min(H - 1, floor(cy0 + rr));
    for (let y = gy0; y <= gy1; y++) {
      for (let x = gx0; x <= gx1; x++) {
        const dx = x + 0.5 - xc, dy = y + 0.5 - cy0, q = 1 - sqrt(dx * dx + dy * dy) / rr;
        if (q <= 0) continue;
        const f = q * q * gi, o = y * W + x;
        R[o] += r * f * 0.5; G[o] += g * f * 0.5; B[o] += b * f * 0.5;
      }
    }
  }

  for (let y = 0, o = 0; y < H; y++) {
    for (let x = 0; x < W; x++, o++) {
      display.setPixel(x, y, cl(R[o], 0, 255) + 0.5 | 0, cl(G[o], 0, 255) + 0.5 | 0, cl(B[o], 0, 255) + 0.5 | 0);
    }
  }
}
