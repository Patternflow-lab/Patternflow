// ===== Patternflow pattern =====
// Title:   Mixture Fit
// Family:  mixturemodel
// Idea:    Dots stream out of four hidden Gaussian blobs that wander, turn, stretch and brush past each other, and expectation-maximisation keeps fitting K coloured ellipses to the last few hundred of them, a step or two a frame, so every dot takes the blend of the ellipse colours it is responsible to, and the 2-sigma and 1-sigma contours slide, turn and stretch round the blobs, share one blob between two ellipses when K is too big and cover two blobs with one when it is too small.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 304; after the EM algorithm for Gaussian mixtures (Arthur Dempster, Nan Laird and Donald Rubin, 1977), run online on a sliding window of points
// Round:   306
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Components=0..5, Drift=0.6..3, Spread=0.04..0.1
//
// Knob 1: Hue. Turns the five colours of the ellipses round the wheel together. At 0 they are teal, lime, amber, magenta and violet, and a dot between two ellipses is the blend of the two.
// Knob 2: Components. 0 to 5, opening at 2. How many Gaussians the fit has, K = 2 plus the knob rounded, so 2 to 7 and 4 at the opening. The blobs the dots come from number four, so with K at 2 an ellipse has to cover two of them, at 4 each has its own, and above 4 a blob is shared between two ellipses. A new ellipse grows where the dots are worst explained and the weakest one fades out when K goes down.
// Knob 3: Drift. 0.6 to 3, opening at the bottom. How fast the hidden blobs wander, turn and stretch, and how far they roam. At 0.6 they glide about their own corners of the panel, at 3 they roam far enough to cross over each other every few seconds and the fit has to chase them, trailing behind.
// Knob 4: Spread. 0.04 to 0.1, opening at 0.06. The size of the blobs and so of the scatter of the dots. At 0.04 they are small tight knots with small ellipses, at 0.1 they are wide and overlap, and the ellipses grow into each other until the colours run together.

const W = 64, H = 128, NPX = W * H;
const { floor, ceil, min, max, abs, exp, log, sqrt, sin, cos, atan2, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
// a limit that is straight in the middle and holds near +-lim
const soft = (v, lim) => v / pow(1 + pow(abs(v / lim), 4), 0.25);

const NB = 4;            // hidden blobs the dots come from
const KM = 7;            // most ellipses the fit can hold
const NP = 360;          // dots kept in the ring buffer
const SM = 110;          // LEDs of blob size for a Spread of 1
const SIG_LO = 1.8;      // the smallest sigma an ellipse may have along an axis, which keeps the covariance regular
const SIG_HI = 26;       // the largest
const EM_RATE = 45;      // EM steps a second
const HOMES = [[19, 24], [45, 46], [45, 86], [19, 106]];

// five colours the ellipses take: hue, saturation, value, and how much brighter its dots are lit to look as bright as the teal ones.
// Teal, lime, amber, magenta, violet.
const PAL = [[0.49, 0.92, 0.95, 1], [0.235, 0.88, 0.9, 1.12], [0.095, 0.95, 1, 1.35], [0.885, 0.85, 1, 1.15], [0.735, 0.72, 1, 1.3]];
const NCOL = PAL.length;

// ---- random ---------------------------------------------------------------
function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const gs = (st) => sqrt(-2 * log(rnd(st) + 1e-12)) * cos(TAU * rnd(st));
// one step of a unit-variance Ornstein-Uhlenbeck process whose memory is tau seconds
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

export function setup(params) {
  const f64 = (n) => new Float64Array(n);
  const st = {
    init: false, t: 0, rs: (Math.random() * 4294967296) >>> 0,
    k: [0, 2, 0.6, 0.06], ks: [0, 2, 0.6, 0.06], kc: 2, sp: 0.06 * SM,
    // the hidden blobs: home, wandering offsets, turning, size, weight, and the geometry they have now
    hx: f64(NB), hy: f64(NB), ox: f64(NB), oy: f64(NB), oa: f64(NB), oma: f64(NB), omb: f64(NB), ow: f64(NB), ang: f64(NB),
    bcx: f64(NB), bcy: f64(NB), bsa: f64(NB), bsb: f64(NB), bw: f64(NB), orate: 0,
    // the ring buffer of dots: where, the centre of the blob they came from, when
    px: f64(NP), py: f64(NP), bx: f64(NP), by: f64(NP), pt: f64(NP), pw: f64(NP), dens: f64(NP),
    wi: 0, n: 0, acc: 0, emAcc: 0,
    // the fit
    act: new Uint8Array(KM), al: f64(KM), w: f64(KM), mx: f64(KM), my: f64(KM), ca: f64(KM), cb: f64(KM), cc: f64(KM),
    nk: f64(KM), born: f64(KM), ci: new Int8Array(KM),
    D: new Float32Array(NPX * 3), G: new Float32Array(NPX * 3), L: new Float32Array(NPX * 3),
  };
  for (let j = 0; j < NB; j++) {
    st.hx[j] = HOMES[j][0] + (rnd(st) - 0.5) * 10;
    st.hy[j] = HOMES[j][1] + (rnd(st) - 0.5) * 10;
    st.ox[j] = gs(st); st.oy[j] = gs(st); st.oa[j] = gs(st);
    st.oma[j] = gs(st); st.omb[j] = gs(st); st.ow[j] = gs(st);
    st.ang[j] = rnd(st) * PI;
  }
  st.orate = gs(st);
  params.st = st;
}

// ---- the hidden blobs and the dots ----------------------------------------
function blobGeometry(st, m, S) {
  const amp = 0.8 + 0.3 * m;
  let sw = 0;
  for (let j = 0; j < NB; j++) {
    st.bcx[j] = 32 + soft(st.hx[j] - 32 + 9 * amp * st.ox[j], 24);
    st.bcy[j] = 64 + soft(st.hy[j] - 64 + 12 * amp * st.oy[j], 56);
    st.bsa[j] = 1.3 * S * exp(0.3 * st.oma[j]);
    st.bsb[j] = 0.62 * S * exp(0.3 * st.omb[j]);
    st.bw[j] = exp(0.6 * st.ow[j]);
    sw += st.bw[j];
  }
  for (let j = 0; j < NB; j++) st.bw[j] /= sw;
}

function spawn(st) {
  let r = rnd(st), j = 0;
  while (j < NB - 1 && r > st.bw[j]) { r -= st.bw[j]; j++; }
  const a = st.bsa[j] * gs(st), b = st.bsb[j] * gs(st), c = cos(st.ang[j]), s = sin(st.ang[j]);
  const i = st.wi;
  st.px[i] = st.bcx[j] + c * a - s * b;
  st.py[i] = st.bcy[j] + s * a + c * b;
  st.bx[i] = st.bcx[j]; st.by[i] = st.bcy[j];
  st.pt[i] = st.t;
  st.dens[i] = 1e9;
  st.wi = (i + 1) % NP;
  if (st.n < NP) st.n++;
}

// time moves on for the blobs, and a few dots come out of them
function stepWorld(st, d) {
  const m = st.ks[2], S = SM * st.ks[3];
  st.t += d;
  // the Spread knob scales the dots already out as well, each about the blob it came from
  const ratio = S / st.sp;
  if (abs(ratio - 1) > 1e-6) {
    for (let i = 0; i < st.n; i++) {
      st.px[i] = st.bx[i] + (st.px[i] - st.bx[i]) * ratio;
      st.py[i] = st.by[i] + (st.py[i] - st.by[i]) * ratio;
    }
    st.sp = S;
  }
  for (let j = 0; j < NB; j++) {
    const dm = d * m, tj = 1 + 0.12 * j;
    st.ox[j] = ou(st, st.ox[j], dm, 8 * tj);
    st.oy[j] = ou(st, st.oy[j], dm, 9 * tj);
    st.oa[j] = ou(st, st.oa[j], dm, 12 * tj);
    st.oma[j] = ou(st, st.oma[j], dm, 7 * tj);
    st.omb[j] = ou(st, st.omb[j], dm, 6.5 * tj);
    st.ow[j] = ou(st, st.ow[j], dm, 10 * tj);
    st.ang[j] += 0.32 * st.oa[j] * dm;
  }
  st.orate = ou(st, st.orate, d, 14);
  blobGeometry(st, m, S);
  st.acc += d * cl(32 * (1 + 0.22 * st.orate), 20, 40);
  while (st.acc >= 1) { st.acc -= 1; spawn(st); }
}

// ---- the fit ---------------------------------------------------------------
const tmpA = new Float64Array(KM), tmpIa = new Float64Array(KM), tmpIb = new Float64Array(KM), tmpIc = new Float64Array(KM);
const tmpLw = new Float64Array(KM), tmpE = new Float64Array(KM);
const sN = new Float64Array(KM), sX = new Float64Array(KM), sY = new Float64Array(KM);
const sXX = new Float64Array(KM), sXY = new Float64Array(KM), sYY = new Float64Array(KM);
const slot = new Int32Array(KM);
let eg = 0, eh = 0, ek = 0;       // out of eig: the clamped covariance

// keeps both axes of a covariance between SIG_LO and SIG_HI
function clampCov(a, b, c) {
  const mn = 0.5 * (a + c), df = 0.5 * (a - c), rr = sqrt(df * df + b * b);
  let l1 = mn + rr, l2 = mn - rr;
  const lo = SIG_LO * SIG_LO, hi = SIG_HI * SIG_HI;
  if (l2 >= lo && l1 <= hi) { eg = a; eh = b; ek = c; return; }
  l1 = cl(l1, lo, hi); l2 = cl(l2, lo, hi);
  const th = 0.5 * atan2(2 * b, a - c), cs = cos(th), sn = sin(th);
  eg = l1 * cs * cs + l2 * sn * sn;
  ek = l1 * sn * sn + l2 * cs * cs;
  eh = (l1 - l2) * cs * sn;
}

// how strongly an ellipse takes part in the fit: one that is arriving or leaving counts for less
const influence = (st, k) => (st.act[k] ? 0.2 + 0.8 * st.al[k] : st.al[k] * st.al[k]);

// the colour that is least used among the ellipses now up, and of those the one whose nearest like-coloured ellipse is farthest
function pickColour(st, k) {
  let best = 0, bs = -1e9;
  for (let c = 0; c < NCOL; c++) {
    let cnt = 0, near = 1e4;
    for (let o = 0; o < KM; o++) {
      if (o === k || !(st.act[o] || st.al[o] > 0.05) || st.ci[o] !== c) continue;
      cnt++;
      near = min(near, (st.mx[o] - st.mx[k]) ** 2 + (st.my[o] - st.my[k]) ** 2);
    }
    const sc = -cnt * 1e6 + near;
    if (sc > bs) { bs = sc; best = c; }
  }
  return best;
}

function seedAt(st, k, i) {
  const s0 = max(3.5, 0.9 * st.sp);
  st.mx[k] = st.px[i]; st.my[k] = st.py[i];
  st.ca[k] = st.cc[k] = s0 * s0; st.cb[k] = 0;
  st.w[k] = 0.04; st.nk[k] = 10; st.al[k] = 0; st.act[k] = 1; st.born[k] = st.t;
  st.ci[k] = pickColour(st, k);
}

// where the fit explains the dots worst: among the recent dots, the one whose neighbours within 7 LEDs are explained worst on average,
// so a stray dot far from everything is not taken for a blob. The next ellipse in the same call stands at least 12 LEDs from it.
const skipDot = new Uint8Array(NP);
function reseed(st, list) {
  skipDot.fill(0);
  const n = st.n;
  for (const k of list) {
    let bi = -1, bd = 1e18;
    for (let i = 0; i < n; i++) {
      if (skipDot[i] || (st.wi - 1 - i + NP) % NP > 0.6 * NP) continue;
      let sum = 0, cnt = 0;
      for (let j = 0; j < n; j++) {
        const dx = st.px[j] - st.px[i], dy = st.py[j] - st.py[i];
        if (dx * dx + dy * dy < 49) { sum += st.dens[j]; cnt++; }
      }
      if (cnt < 4) continue;
      sum /= cnt;
      if (sum < bd) { bd = sum; bi = i; }
    }
    if (bi < 0) bi = floor(rnd(st) * n);
    for (let i = 0; i < n; i++) {
      const dx = st.px[i] - st.px[bi], dy = st.py[i] - st.py[bi];
      if (dx * dx + dy * dy < 144) skipDot[i] = 1;
    }
    seedAt(st, k, bi);
  }
}

// K up: new ellipses where the dots are worst explained; K down: the weakest ones start to leave
function setCount(st, kc) {
  let cnt = 0;
  for (let k = 0; k < KM; k++) if (st.act[k]) cnt++;
  const add = [];
  while (cnt < kc) {
    let sl = -1, ba = 9;
    for (let k = 0; k < KM; k++) if (!st.act[k] && add.indexOf(k) < 0 && st.al[k] < ba) { ba = st.al[k]; sl = k; }
    if (sl < 0) break;
    add.push(sl);
    cnt++;
  }
  if (add.length) reseed(st, add);
  while (cnt > kc) {
    let sl = -1, bw = 9;
    for (let k = 0; k < KM; k++) if (st.act[k] && st.w[k] < bw) { bw = st.w[k]; sl = k; }
    if (sl < 0) break;
    st.act[sl] = 0;
    cnt--;
  }
}

// one E step and one M step over the dots, each dot weighted by how fresh it is
function emStep(st) {
  const n = st.n;
  if (n < 12) return;
  let na = 0;
  for (let k = 0; k < KM; k++) if (st.act[k] || st.al[k] > 0.01) slot[na++] = k;
  if (!na) return;
  for (let a = 0; a < na; a++) {
    const k = slot[a], det = max(st.ca[k] * st.cc[k] - st.cb[k] * st.cb[k], 1e-6);
    tmpIa[a] = st.cc[k] / det; tmpIb[a] = -st.cb[k] / det; tmpIc[a] = st.ca[k] / det;
    tmpLw[a] = log(max(st.w[k] * influence(st, k), 1e-9)) - 0.5 * log(det);
    sN[a] = sX[a] = sY[a] = sXX[a] = sXY[a] = sYY[a] = 0;
  }
  let tot = 0;
  for (let i = 0; i < n; i++) {
    const x = st.px[i], y = st.py[i], ago = (st.wi - 1 - i + NP) % NP;
    const om = 1 - 0.85 * sstep(0.55, 1, ago / NP);
    st.pw[i] = om;
    tot += om;
    let lmax = -1e18;
    for (let a = 0; a < na; a++) {
      const k = slot[a], dx = x - st.mx[k], dy = y - st.my[k];
      const l = tmpLw[a] - 0.5 * (tmpIa[a] * dx * dx + 2 * tmpIb[a] * dx * dy + tmpIc[a] * dy * dy);
      tmpE[a] = l;
      if (l > lmax) lmax = l;
    }
    let s = 0;
    for (let a = 0; a < na; a++) { const e = exp(tmpE[a] - lmax); tmpE[a] = e; s += e; }
    st.dens[i] = lmax + log(s);
    const f = om / s;
    for (let a = 0; a < na; a++) {
      const r = tmpE[a] * f;
      sN[a] += r; sX[a] += r * x; sY[a] += r * y;
      sXX[a] += r * x * x; sXY[a] += r * x * y; sYY[a] += r * y * y;
    }
  }
  const s0 = max(3.5, 0.9 * st.sp), prior = 2.5, eta = 0.16;
  for (let a = 0; a < na; a++) {
    const k = slot[a], nk = sN[a];
    st.nk[k] = nk;
    const wn = (nk + 0.4) / (tot + 0.4 * na);
    const mxn = (sX[a] + 0.5 * st.mx[k]) / (nk + 0.5), myn = (sY[a] + 0.5 * st.my[k]) / (nk + 0.5);
    // the scatter about the new mean, with a little isotropic prior so a component on a handful of dots keeps a shape
    let a2 = (sXX[a] - 2 * mxn * sX[a] + mxn * mxn * nk + prior * s0 * s0) / (nk + prior);
    let b2 = (sXY[a] - mxn * sY[a] - myn * sX[a] + mxn * myn * nk) / (nk + prior);
    let c2 = (sYY[a] - 2 * myn * sY[a] + myn * myn * nk + prior * s0 * s0) / (nk + prior);
    clampCov(a2, b2, c2);
    if (!isFinite(eg + eh + ek + mxn + myn + wn)) { st.nk[k] = 0; st.born[k] = -9; continue; }
    st.w[k] += eta * (wn - st.w[k]);
    st.mx[k] += eta * (mxn - st.mx[k]); st.my[k] += eta * (myn - st.my[k]);
    st.ca[k] += eta * (eg - st.ca[k]); st.cb[k] += eta * (eh - st.cb[k]); st.cc[k] += eta * (ek - st.cc[k]);
  }
  // the ones that have run dry, or have become a copy of another, are set up again at the worst-explained dots
  const dead = [];
  for (let a = 0; a < na; a++) {
    const k = slot[a];
    if (!st.act[k] || st.t - st.born[k] < 1.6) continue;
    if (st.nk[k] < 2.4 || st.w[k] < 0.007) { dead.push(k); continue; }
    for (let b = 0; b < na; b++) {
      const o = slot[b];
      if (o === k || !st.act[o] || st.t - st.born[o] < 1.6) continue;
      const dx = st.mx[k] - st.mx[o], dy = st.my[k] - st.my[o];
      if (dx * dx + dy * dy < 1 && abs(log(st.ca[k] * st.cc[k] / (st.ca[o] * st.cc[o]))) < 0.4 && (st.w[k] < st.w[o] || (st.w[k] === st.w[o] && k < o))) {
        dead.push(k);
        break;
      }
    }
  }
  if (dead.length) reseed(st, dead);
}

// ---- state ----------------------------------------------------------------
function seedAll(st) {
  // the first ellipses stand on dots that are far from one another
  const n = st.n, first = floor(rnd(st) * n), chosen = [first];
  for (let c = 1; c < st.kc; c++) {
    let bi = 0, bd = -1;
    for (let i = 0; i < n; i++) {
      let near = 1e18;
      for (const o of chosen) near = min(near, (st.px[i] - st.px[o]) ** 2 + (st.py[i] - st.py[o]) ** 2);
      if (near > bd) { bd = near; bi = i; }
    }
    chosen.push(bi);
  }
  for (let c = 0; c < st.kc; c++) {
    seedAt(st, c, chosen[c]);
    st.al[c] = 1; st.born[c] = -9; st.w[c] = 1 / st.kc;
  }
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0.6, 0.06];
  st.k = [cl(kv[0], 0, 1), 2 + cl(kv[1], 0, 5), cl(kv[2], 0.6, 3), cl(kv[3], 0.04, 0.1)];
  const d = cl(dt || 0, 0, 0.1);
  if (!st.init) {
    st.init = true;
    st.ks = st.k.slice();
    st.sp = SM * st.ks[3];
    st.kc = cl(Math.round(st.k[1]), 2, 7);
    // the first picture has been fitting for a while: the buffer is filled, then the fit is run on it as the blobs move
    const h = 1 / 30;
    for (let f = 0; f < 400; f++) stepWorld(st, h);
    seedAll(st);
    for (let f = 0; f < 420; f++) {
      stepWorld(st, h);
      const steps = f < 40 ? 5 : 2;
      for (let s = 0; s < steps; s++) emStep(st);
    }
    st.emAcc = 0;
  }
  const a = 1 - exp(-d / 0.25);
  st.ks[0] = st.k[0];
  st.ks[1] = st.k[1];
  st.ks[2] += (st.k[2] - st.ks[2]) * a;
  st.ks[3] += (st.k[3] - st.ks[3]) * a;
  // K follows the knob once it is past the middle of the next whole number
  if (abs(st.k[1] - st.kc) > 0.62) {
    st.kc = cl(Math.round(st.k[1]), 2, 7);
    setCount(st, st.kc);
  }
  stepWorld(st, d);
  for (let k = 0; k < KM; k++) st.al[k] = cl(st.al[k] + (st.act[k] ? d / 1.3 : -d / 2), 0, 1);
  st.emAcc += EM_RATE * d;
  for (let s = 0; s < 3 && st.emAcc >= 1; s++) { emStep(st); st.emAcc -= 1; }
  if (st.emAcc > 3) st.emAcc = 0;
}

// ---- drawing ---------------------------------------------------------------
const crgb = new Float64Array(KM * 3), cmax = new Float64Array(KM), cgn = new Float64Array(KM);
const rl = new Float64Array(KM);
const DOT = 0.68;        // brightness of a dot at its centre
const LINE2 = 0.92, LINE1 = 0.34, FILL = 0.13;

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const { D, G, L } = st;
  D.fill(0); G.fill(0); L.fill(0);

  // the colour of each ellipse
  for (let k = 0; k < KM; k++) {
    const p = PAL[st.ci[k]];
    hsv(p[0] + st.ks[0], p[1], p[2]);
    crgb[k * 3] = cr; crgb[k * 3 + 1] = cg; crgb[k * 3 + 2] = cb;
    cmax[k] = max(cr, cg, cb);
    cgn[k] = p[3];
  }

  // ---- the ellipses: a faint fill, the 1-sigma contour and the 2-sigma contour
  let na = 0, kEff = 0;
  for (let k = 0; k < KM; k++) if (st.act[k] || st.al[k] > 0.01) { slot[na++] = k; kEff += st.al[k]; }
  // with many ellipses up the contours are drawn fainter, the inner one most of all, so the picture does not fill with lines
  const l2s = 1 - 0.28 * sstep(4, 7, kEff), l1s = 1 - 0.85 * sstep(4.5, 6.5, kEff);
  for (let a = 0; a < na; a++) {
    const k = slot[a], w = st.w[k];
    const vis = st.al[k] * (0.5 + 0.5 * sstep(0.02, 0.1, w)) * sstep(0.004, 0.02, w);
    if (vis < 0.01) continue;
    const ca = st.ca[k], cbb = st.cb[k], cc2 = st.cc[k], det = max(ca * cc2 - cbb * cbb, 1e-6);
    const ia = cc2 / det, ib = -cbb / det, ic = ca / det;
    const mn = 0.5 * (ca + cc2) - sqrt(0.25 * (ca - cc2) ** 2 + cbb * cbb);
    const f1 = sstep(2.4, 3.6, sqrt(max(mn, 0)));
    const hx = 3 * sqrt(ca) + 3, hy = 3 * sqrt(cc2) + 3;
    const x0 = max(0, floor(st.mx[k] - hx)), x1 = min(W - 1, ceil(st.mx[k] + hx));
    const y0 = max(0, floor(st.my[k] - hy)), y1 = min(H - 1, ceil(st.my[k] + hy));
    const R = crgb[k * 3], Gc = crgb[k * 3 + 1], B = crgb[k * 3 + 2];
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - st.my[k];
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - st.mx[k];
        const gx = ia * dx + ib * dy, gy = ib * dx + ic * dy;
        const q = gx * dx + gy * dy;
        const dd = sqrt(q);
        const o = (y * W + x) * 3;
        const fill = FILL * vis * exp(-q * 0.155);
        G[o] += fill * R; G[o + 1] += fill * Gc; G[o + 2] += fill * B;
        if (dd < 0.2) continue;
        const gm = sqrt(gx * gx + gy * gy) / dd;
        const e2 = (dd - 2) / gm;
        let ln = 0;
        if (e2 * e2 < 9) ln = LINE2 * l2s * exp(-(e2 * e2) / 1.5);
        if (f1 > 0.01) {
          const e1 = (dd - 1) / gm;
          if (e1 * e1 < 9) ln += LINE1 * l1s * f1 * exp(-(e1 * e1) / 1.1);
        }
        ln *= vis;
        if (ln > 0.002) { L[o] += ln * R; L[o + 1] += ln * Gc; L[o + 2] += ln * B; }
      }
    }
  }

  // ---- the dots: each lit softly over about 2 x 2 LEDs, in the colour of the ellipses it belongs to
  const n = st.n;
  const lw = tmpLw;
  for (let a = 0; a < na; a++) {
    const k = slot[a], det = max(st.ca[k] * st.cc[k] - st.cb[k] * st.cb[k], 1e-6);
    tmpIa[a] = st.cc[k] / det; tmpIb[a] = -st.cb[k] / det; tmpIc[a] = st.ca[k] / det;
    lw[a] = log(max(st.w[k] * influence(st, k), 1e-9)) - 0.5 * log(det);
  }
  for (let i = 0; i < n; i++) {
    const x = st.px[i], y = st.py[i];
    if (x < -2.5 || x > W + 2.5 || y < -2.5 || y > H + 2.5) continue;
    const ago = (st.wi - 1 - i + NP) % NP;
    const age = st.t - st.pt[i];
    const om = 1 - 0.85 * sstep(0.55, 1, ago / NP);
    let lmax = -1e18;
    for (let a = 0; a < na; a++) {
      const k = slot[a], dx = x - st.mx[k], dy = y - st.my[k];
      const l = lw[a] - 0.5 * (tmpIa[a] * dx * dx + 2 * tmpIb[a] * dx * dy + tmpIc[a] * dy * dy);
      rl[a] = l;
      if (l > lmax) lmax = l;
    }
    let s = 0;
    for (let a = 0; a < na; a++) { const e = exp(rl[a] - lmax); rl[a] = e; s += e; }
    // the responsibilities are sharpened a little before they colour the dot, so a dot that is clearly one ellipse's keeps its colour
    // and only a dot that is torn between two goes the colour between them
    let s2 = 0;
    for (let a = 0; a < na; a++) { const e = pow(rl[a] / s, 1.6); rl[a] = e; s2 += e; }
    let r = 0, g = 0, b = 0, tg = 0, gn = 0;
    for (let a = 0; a < na; a++) {
      const k = slot[a], f = rl[a] / s2;
      r += f * crgb[k * 3]; g += f * crgb[k * 3 + 1]; b += f * crgb[k * 3 + 2];
      tg += f * cmax[k]; gn += f * cgn[k];
    }
    const mm = max(r, g, b, 1e-6), sc = tg / mm;
    const amp = DOT * gn * om * (1 + 0.7 * exp(-age / 0.45)) * sstep(0, 0.12, age);
    const lift = 0.1 * tg, kr = (r * sc + lift) * amp, kg = (g * sc + lift) * amp, kb = (b * sc + lift) * amp;
    const p0 = max(0, ceil(x - 2.2)), p1 = min(W - 1, floor(x + 1.2));
    const q0 = max(0, ceil(y - 2.2)), q1 = min(H - 1, floor(y + 1.2));
    for (let yy = q0; yy <= q1; yy++) {
      const ey = yy + 0.5 - y;
      for (let xx = p0; xx <= p1; xx++) {
        const ex = xx + 0.5 - x, r2 = ex * ex + ey * ey;
        if (r2 > 2.9) continue;
        const kk = exp(-r2 / 1.04), o = (yy * W + xx) * 3;
        D[o] += kr * kk; D[o + 1] += kg * kk; D[o + 2] += kb * kk;
      }
    }
  }

  // ---- put the layers together. The dots saturate into their own colour and never into white,
  // and the contours are screened over them so they stay brighter than the crowd of dots
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      let dr = D[o], dg = D[o + 1], db = D[o + 2];
      const m = max(dr, dg, db);
      if (m > 0.55) {
        const mp = 0.55 + 0.25 * (1 - exp(-(m - 0.55) / 0.25));
        const s = mp / m;
        dr *= s; dg *= s; db *= s;
      }
      const fr = min(G[o], 0.5), fg = min(G[o + 1], 0.5), fb = min(G[o + 2], 0.5);
      const lr = min(L[o], 1), lg = min(L[o + 1], 1), lb = min(L[o + 2], 1);
      const R = 1 - (1 - dr) * (1 - fr) * (1 - lr);
      const Gc = 1 - (1 - dg) * (1 - fg) * (1 - lg);
      const B = 1 - (1 - db) * (1 - fb) * (1 - lb);
      display.setPixel(x, y, Math.round(R * 255), Math.round(Gc * 255), Math.round(B * 255));
    }
}
