// ===== Patternflow pattern =====
// Title:   Chiasma
// Family:  meiosis
// Idea:    Three bivalents of banded rods stand side by side up the panel, each on its own clock: two homologs, rose and teal, slide in from opposite ends, a pale synaptonemal zipper closes them together, crossovers are laid down spaced out by interference and twist the pair into X-shaped chiasmata while the tails swap colours, then the zipper opens, the homologs bow apart held at the X, the bivalent fades and a fresh pair slides in.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: crossing over and the chiasma (Frans Janssens, 1909; Thomas Hunt Morgan, 1911), the synaptonemal complex (Montrose Moses, 1956), crossover interference (Hermann Muller, 1916), years from memory; pattern round 306
// Round:   308
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Crossovers=1..4, Interference=0.3..1, Coil=0..1
//
// Knob 1: Hue. Turns the maternal and paternal colours round the wheel together, keeping them about half a turn apart. At 0 they are rose and teal.
// Knob 2: Crossovers. 1 to 4, opening at 2. How many crossovers each bivalent gets, scaled a little by the length of its chromosome, and never fewer than the one that every pair must have. Each one is a nodule, an X, and a tail that takes the other parent's colour.
// Knob 3: Interference. 0.3 to 1, opening at the bottom. How strongly a crossover keeps its neighbours away. At 0.3 they land nearly where chance puts them, at 1 they are spaced evenly along the rod, and the pale ripple a new nodule sends along the zipper reaches farther.
// Knob 4: Coil. 0 to 1, opening at 0.06. How tightly the chromatids coil. At 0 each rod is two straight sister chromatids with flat bands, at 1 the sisters wind round each other every 19 LEDs and the bands run slanted across them.

const W = 64, H = 128;
const { floor, min, max, abs, exp, sqrt, sin, cos, tanh, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const NS = 3;                              // bivalents across the panel
const SLOT_X = [10.7, 32, 53.3];
const LEN0 = [110, 120, 96];               // chromosome length in LEDs, a little different each round
const RATE0 = [1, 0.83, 1.19];             // each slot runs on its own clock
const NX = 4;                              // most crossovers on one bivalent
const LQ = 1.5;                            // a sister chromatid sits this far from the middle of its rod
const LHW = 1.3;                           // half the width of a sister chromatid
const P2 = 3.7;                            // half the gap between paired rods, centre to centre
const DU = 6.4;                            // the same for rods that are apart
const FRONT = 27;                          // LEDs a second at which a crossover's twist and swap run along the tail
const GAP = 0.17;                          // nearest two crossovers may come, as a fraction of the length
const GROUND = [0.045, 0.02, 0.1];
const ZC = [0.72, 0.88, 1];                // the pale cool light of the zipper

// ---- random ---------------------------------------------------------------
function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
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
// the colour of a chromatid whose code is c, 0 maternal and 1 paternal; between the two the hue goes the short way round, paling as it passes
const HSEP = 0.46;
function parentColour(hueM, c) {
  hsv(hueM - HSEP * c, (0.6 + 0.2 * c) * (1 - 0.5 * 4 * c * (1 - c)), 1 - 0.05 * c);
}

// ---- one bivalent ------------------------------------------------------------
// The G-band pattern of a chromosome: light and dark runs 3 to 9 LEDs long, blurred a little
function makeBands(st, L) {
  const n = L + 12, raw = new Float32Array(n);
  let u = 0, dark = rnd(st) < 0.5;
  while (u < n) {
    const w = 3 + floor(rnd(st) * 7), v = dark ? 0.02 + 0.4 * rnd(st) : 0.68 + 0.32 * rnd(st);
    for (let k = 0; k < w && u + k < n; k++) raw[u + k] = v;
    u += w;
    dark = !dark;
  }
  const out = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    let s = 0;
    for (let d = -2; d <= 2; d++) s += raw[cl(k + d, 0, n - 1)] * (3 - abs(d) * 0.8);
    out[k] = s / 10.2;
  }
  return out;
}

function newSlot(st, i, first) {
  const s = first ? (st.slots[i] = { i }) : st.slots[i];
  s.L = Math.round(LEN0[i] * (0.9 + 0.2 * rnd(st)));
  s.top = cl(Math.round((H - s.L) / 2 + (rnd(st) - 0.5) * 10 + (i === 2 ? 4 : 0)), 3, H - s.L - 3);
  s.bands = makeBands(st, s.L);
  s.uc = s.L * (0.34 + 0.16 * rnd(st));
  s.sideA = rnd(st) < 0.5 ? -1 : 1;          // rod A starts on this side
  s.aM = rnd(st) < 0.5 ? 0 : 1;              // rod A is the maternal one or the paternal one
  s.rate = RATE0[i] * (0.93 + 0.14 * rnd(st));
  s.dIn = 5.6 + 1.8 * rnd(st);
  s.dZip = 9 + 3 * rnd(st);
  s.dOpen = 12 + 3.5 * rnd(st);
  s.dDip = 7 + 4 * rnd(st);
  s.dFade = 2.8;
  s.mid = s.L * (0.4 + 0.2 * rnd(st));
  s.jit = (rnd(st) - 0.5) * 1.1;
  s.ph = [rnd(st) * TAU, rnd(st) * TAU, rnd(st) * TAU];
  s.r = new Float64Array(NX); s.kap = new Float64Array(NX); s.tp = new Float64Array(NX);
  s.pr = new Float64Array(NX);
  s.cx = new Float64Array(NX); s.a = new Float64Array(NX); s.sf = new Float64Array(NX);
  s.on = new Uint8Array(NX);
  for (let j = 0; j < NX; j++) {
    s.r[j] = 0.12 + 0.76 * rnd(st);
    s.kap[j] = rnd(st);
    s.pr[j] = rnd(st);
    s.tp[j] = 0.7 + 1.75 * j + 0.35 * rnd(st);
    s.cx[j] = s.L * 0.5; s.a[j] = 0; s.sf[j] = 0; s.on[j] = 0;
  }
  s.stage = 0; s.t = 0; s.dPach = 10;
  s.inP = 0; s.zp = 0; s.op = 0; s.alpha = 0; s.EA = s.L + s.top + 8; s.EB = H - s.top + 8;
  s.cut = 0;
  return s;
}

const countOf = (s, k2) => cl(Math.round(k2 * s.L / 100 + s.jit), 1, NX);

// where the n crossovers want to be, in LEDs from the top: chance with interference pulling them towards even spacing
const tmpPos = new Float64Array(NX), tmpBase = new Float64Array(NX);
function crossTargets(s, n, q, out) {
  for (let j = 0; j < n; j++) tmpBase[j] = s.r[j];
  for (let a = 1; a < n; a++) for (let b = a; b > 0 && tmpBase[b] < tmpBase[b - 1]; b--) { const t = tmpBase[b]; tmpBase[b] = tmpBase[b - 1]; tmpBase[b - 1] = t; }
  for (let m = 0; m < n; m++) {
    const even = 0.11 + 0.78 * (m + 0.5) / n;
    tmpPos[m] = tmpBase[m] + (even - tmpBase[m]) * q;
  }
  for (let pass = 0; pass < 5; pass++) {
    for (let m = 1; m < n; m++) {
      const d = tmpPos[m] - tmpPos[m - 1];
      if (d < GAP) { const k = 0.5 * (GAP - d); tmpPos[m] += k; tmpPos[m - 1] -= k; }
    }
    for (let m = 0; m < n; m++) tmpPos[m] = cl(tmpPos[m], 0.1, 0.9);
  }
  for (let j = 0; j < n; j++) {
    let rk = 0;
    for (let k = 0; k < n; k++) if (s.kap[k] < s.kap[j]) rk++;
    let c = tmpPos[rk] * s.L;
    // a crossover keeps off the waist, where the sisters are held together
    if (abs(c - s.uc) < 7) c = s.uc + (c < s.uc ? -7 : 7);
    out[j] = c;
  }
}

const tgt = new Float64Array(NX);
function stepSlot(st, s, dt) {
  const d = dt * s.rate, n = countOf(s, st.ks[1]);
  s.t += d;
  if (s.stage === 0) {
    s.inP = min(1, s.t / s.dIn);
    if (s.t >= s.dIn + 0.3) { s.stage = 1; s.t = 0; }
  } else if (s.stage === 1) {
    s.zp = min(1, s.t / s.dZip);
    if (s.t >= s.dZip) { s.stage = 2; s.t = 0; s.dPach = max(8.5, s.tp[n - 1] + 6.2); }
  } else if (s.stage === 2) {
    if (s.t >= s.dPach) { s.stage = 3; s.t = 0; }
  } else if (s.stage === 3) {
    s.op = min(1, s.t / s.dOpen);
    if (s.t >= s.dOpen) { s.stage = 4; s.t = 0; }
  } else if (s.stage === 4) {
    if (s.t >= s.dDip) { s.stage = 5; s.t = 0; }
  } else if (s.stage === 5) {
    if (s.t >= s.dFade) { s.stage = 6; s.t = 0; }
  } else if (s.t >= 0.4) {
    newSlot(st, s.i, false);
    return;
  }
  // the fade of the whole bivalent
  const fin = sstep(0, 1.2, s.stage === 0 ? s.t : 9);
  const fout = s.stage === 5 ? 1 - sstep(0, s.dFade, s.t) : s.stage === 6 ? 0 : 1;
  s.alpha = fin * fout;
  // sliding in: rod A from above, rod B from below, easing to rest
  const e = s.stage === 0 ? 0.3 * s.inP + 0.7 * sstep(0, 1, s.inP) : 1;
  s.EA = (s.L + s.top + 8) * (1 - e);
  s.EB = (H - s.top + 8) * (1 - e);
  // the crossovers
  crossTargets(s, n, st.ks[2], tgt);
  for (let j = 0; j < NX; j++) {
    const want = j < n && (s.stage > 2 || (s.stage === 2 && s.t >= s.tp[j])) && s.stage < 6;
    if (want && !s.on[j]) { s.on[j] = 1; s.cx[j] = tgt[j]; s.sf[j] = 0; s.a[j] = 0; }
    if (!want && s.on[j] && s.a[j] < 0.02) { s.on[j] = 0; s.sf[j] = 0; }
    if (s.on[j]) {
      s.a[j] += ((want ? 1 : 0) - s.a[j]) * (1 - exp(-d / (want ? 0.18 : 0.5)));
      s.cx[j] += (tgt[j] - s.cx[j]) * (1 - exp(-d / 0.8));
      if (want) s.sf[j] += FRONT * d;
    }
  }
}

// ---- geometry along a bivalent ------------------------------------------------
const evU = new Float64Array(2 * NX + 2), nodeU = new Float64Array(NX), nodeJ = new Int8Array(NX);
const nodePa = new Int8Array(NX), nodePb = new Int8Array(NX), code4 = new Float64Array(4), cand = new Int8Array(4);
let nEv = 0, nNode = 0;
function collectNodes(s) {
  nNode = 0; nEv = 0;
  for (let j = 0; j < NX; j++) if (s.on[j] && s.a[j] > 0.02) {
    nodeU[nNode] = s.cx[j]; nodeJ[nNode] = j; nNode++;
    evU[nEv++] = s.cx[j];
    if (s.sf[j] < s.L - s.cx[j] + 6) evU[nEv++] = s.cx[j] + s.sf[j];
  }
  for (let a = 1; a < nEv; a++) for (let b = a; b > 0 && evU[b] < evU[b - 1]; b--) { const t = evU[b]; evU[b] = evU[b - 1]; evU[b - 1] = t; }
  for (let a = 1; a < nNode; a++) for (let b = a; b > 0 && nodeU[b] < nodeU[b - 1]; b--) {
    const t = nodeU[b]; nodeU[b] = nodeU[b - 1]; nodeU[b - 1] = t;
    const m = nodeJ[b]; nodeJ[b] = nodeJ[b - 1]; nodeJ[b - 1] = m;
  }
  // each crossover swaps one chromatid of rod A with one of rod B, chosen among the pairs that now differ in colour so the swap shows
  code4[0] = code4[1] = s.aM ? 0 : 1; code4[2] = code4[3] = s.aM ? 1 : 0;
  for (let k = 0; k < nNode; k++) {
    let n = 0;
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) if (code4[a] !== code4[2 + b]) cand[n++] = a * 2 + b;
    if (!n) { nodePa[k] = -1; continue; }
    const pick = cand[floor(s.pr[nodeJ[k]] * n)];
    nodePa[k] = pick >> 1; nodePb[k] = pick & 1;
    const x = code4[nodePa[k]]; code4[nodePa[k]] = code4[2 + nodePb[k]]; code4[2 + nodePb[k]] = x;
  }
}
// distance to the nearest settled crossover
function nodeDist(s, u) {
  let dm = 1e3;
  for (let k = 0; k < nNode; k++) {
    const w = s.a[nodeJ[k]];
    if (w > 0.4) dm = min(dm, abs(u - nodeU[k]));
  }
  return dm;
}
// how far paired the rods are at u: 0 apart, 1 side by side with the zipper shut
function zipAt(s, u, dn) {
  if (s.stage === 0) return 0;
  if (s.stage === 1) {
    const ft = -10 + (s.mid + 12 + 10) * s.zp, fb = s.L + 10 - (s.L + 10 - (s.mid - 12)) * s.zp;
    return max(sstep(-8, 8, ft - u), sstep(-8, 8, u - fb));
  }
  if (s.stage === 2) return 1;
  const a = 0.8 * (1 - min(dn / 24, 1)), o = s.op * 1.35;
  return 1 - sstep(a, a + 0.3, o);
}
// the sign of the rods' side: each crossover flips it, from its X down to its front and, once the front has run off the end, to the end
function sideAt(s, u) {
  const w = 3.6;
  let g = 1;
  for (let k = 0; k < nNode; k++) {
    const j = nodeJ[k], c = nodeU[k];
    const gj = tanh((u - c) / w) * tanh((u - c - s.sf[j]) / w);
    g *= 1 + (gj - 1) * s.a[j];
  }
  return g;
}

const bandAt = (s, v) => {
  const k = cl(v, 0, s.bands.length - 2), i = floor(k), f = k - i;
  return s.bands[i] + (s.bands[i + 1] - s.bands[i]) * f;
};

// ---- state ----------------------------------------------------------------
export function setup(params) {
  params.st = null;
}

function initState(params, kv) {
  const st = {
    rs: (Math.random() * 4294967296) >>> 0, t: 0, slots: [],
    k: [0, 2, 0.3, 0.06], ks: [0, 2, 0.3, 0.06],
    fb: new Float32Array(W * H * 3),
  };
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 1, 4), cl(kv[2], 0.3, 1), cl(kv[3], 0, 1)];
  st.ks = st.k.slice();
  for (let i = 0; i < NS; i++) newSlot(st, i, true);
  // the first picture is mid-story: one pair zipping, one laying crossovers, one opening out
  const start = [[2, 3.6], [1, 5.2], [3, 6]];
  for (let i = 0; i < NS; i++) {
    const s = st.slots[i], tg = start[i];
    for (let f = 0; f < 6000 && !(s.stage > tg[0] || (s.stage === tg[0] && s.t >= tg[1])); f++) stepSlot(st, s, 1 / 30 / s.rate);
    for (let f = 0; f < 90; f++) stepSlot(st, s, 1e-4);
  }
  params.st = st;
  return st;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0.3, 0.06];
  const st = params.st || initState(params, kv);
  const d = cl(dt || 0, 0, 0.1);
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 1, 4), cl(kv[2], 0.3, 1), cl(kv[3], 0, 1)];
  const a = 1 - exp(-d / 0.3);
  st.ks[0] = st.k[0];
  st.ks[1] += (st.k[1] - st.ks[1]) * (1 - exp(-d / 0.12));
  st.ks[2] += (st.k[2] - st.ks[2]) * a;
  st.ks[3] += (st.k[3] - st.ks[3]) * a;
  st.t += d;
  for (let i = 0; i < NS; i++) stepSlot(st, st.slots[i], d);
}

// ---- drawing ---------------------------------------------------------------
// lane scratch for one row: centre, half width, colour, rod coordinate, depth
const lx = new Float64Array(4), lh = new Float64Array(4), lu = new Float64Array(4);
const lr = new Float64Array(4), lg = new Float64Array(4), lb = new Float64Array(4);
const lc = new Float64Array(4), lo = new Int8Array(4), order = new Int8Array(4);

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0.3, 0.06] }, params);
  const st = params.st, fb = st.fb, K = st.ks, t = st.t;
  const hueM = 0.95 + K[0];
  const coil = 0.12 + 0.88 * K[3];
  const mCoil = 0.8 * pow8(K[3]);
  const lam = 44 - 25 * K[3];
  const tilt = 3 * K[3] + 0.3;

  for (let y = 0; y < H; y++) {
    const gy = (y + 0.5) / H, v = 0.8 + 0.4 * (1 - abs(gy - 0.5) * 2);
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3, gx = 1 - abs((x + 0.5) / W - 0.5) * 0.6;
      fb[o] = GROUND[0] * v * gx; fb[o + 1] = GROUND[1] * v * gx; fb[o + 2] = GROUND[2] * v * gx;
    }
  }

  for (let si = 0; si < NS; si++) {
    const s = st.slots[si];
    if (s.stage === 6 || s.alpha < 0.01) continue;
    collectNodes(s);
    const L = s.L, al = s.alpha, paired = s.stage >= 1;
    for (let y = 0; y < H; y++) {
      const u = y + 0.5 - s.top, uA = u + s.EA, uB = u - s.EB;
      const inA = uA > -2.5 && uA < L + 2.5, inB = uB > -2.5 && uB < L + 2.5;
      if (!inA && !inB && !(paired && u > -22 && u < L + 22)) continue;
      const sway = 0.8 * sin(TAU * u / 83 + 0.31 * t * (1 + 0.17 * si) + s.ph[0]) + 0.5 * sin(TAU * u / 29 - 0.47 * t + s.ph[1]);
      const x0 = SLOT_X[si] + sway;
      const dn = nodeDist(s, u);
      const z = zipAt(s, u, dn);
      const G = nNode ? sideAt(s, u) : 1;
      const breath = 1 + 0.05 * sin(0.9 * t + u / 17 + s.ph[2]);
      const openAmp = nNode ? DU * (0.4 + 0.6 * sstep(0, 22, dn)) : DU;
      const off = (openAmp + (P2 - openAmp) * z) * G * breath;
      const xA = x0 + s.sideA * off, xB = x0 - s.sideA * off;
      // the rod that is over at this X
      let ev = 0;
      if (nEv) {
        let bd = 1e9;
        for (let k = 0; k < nEv; k++) { const dd = abs(evU[k] - u); if (dd < bd) { bd = dd; ev = k; } }
      }
      const aTop = (ev & 1) === 0;
      // the colour code of each chromatid here, 0 maternal and 1 paternal, after the swaps above it
      lc[0] = lc[1] = s.aM ? 0 : 1; lc[2] = lc[3] = s.aM ? 1 : 0;
      if (paired) {
        for (let n2 = 0; n2 < nNode; n2++) {
          const pa = nodePa[n2];
          if (pa < 0) continue;
          const j = nodeJ[n2], c = nodeU[n2];
          const w = s.a[j] * sstep(c - 0.8, c + 0.8, u) * cl((c + s.sf[j] - u) / 2.4 + 0.5, 0, 1);
          const x = lc[pa], y = lc[2 + nodePb[n2]];
          lc[pa] = x + w * (y - x); lc[2 + nodePb[n2]] = y + w * (x - y);
        }
      }
      // lanes: 0, 1 in rod A and 2, 3 in rod B
      for (let rod = 0; rod < 2; rod++) {
        const uR = rod === 0 ? uA : uB, xr = rod === 0 ? xA : xB;
        const dEnd = min(uR, L - uR);
        const cap = dEnd <= 0 ? 0 : sqrt(1 - (1 - min(dEnd / 2.4, 1)) ** 2);
        const wst = exp(-(((uR - s.uc) / 2.8) ** 2));
        const waist = 1 - 0.3 * wst, pinch = 1 - 0.3 * wst;
        const phi = TAU * uR / lam + s.ph[0] + rod * 1.3;
        const sph = sin(phi), cph = cos(phi);
        const q = LQ * pinch * ((1 - mCoil) + mCoil * cph);
        for (let k = 0; k < 2; k++) {
          const li = rod * 2 + k, sg = k === 0 ? -1 : 1;
          lx[li] = xr + sg * q;
          lh[li] = LHW * waist * cap * (1 + 0.16 * mCoil * sg * sph);
          lu[li] = uR;
          parentColour(hueM, lc[li]);
          lr[li] = cr; lg[li] = cg; lb[li] = cb;
          // which lane of the rod is in front, the one the coil turns towards us
          lo[li] = sg * sph > 0 ? 1 : 0;
        }
      }
      // draw order: the rod that is under first, back lane of each rod first
      if (aTop) { order[0] = 2; order[1] = 3; order[2] = 0; order[3] = 1; } else { order[0] = 0; order[1] = 1; order[2] = 2; order[3] = 3; }
      for (let rod = 0; rod < 2; rod++) {
        const base = order[rod * 2];
        if (lo[base] === 1) { const a0 = order[rod * 2]; order[rod * 2] = order[rod * 2 + 1]; order[rod * 2 + 1] = a0; }
      }
      const px0 = max(0, floor(x0 - 13)), px1 = min(W - 1, floor(x0 + 13));
      const xm = 0.5 * (xA + xB);
      // zipper strength on this row
      let zz = 0;
      if (paired && z > 0.02 && s.EA < 0.5 && u > 0 && u < L) {
        const bead = 0.64 + 0.36 * cos(PI * u / 4.6) ** 2;
        zz = z * z * bead * (0.92 + 0.08 * sin(2.1 * t - u / 5)) * al * sstep(0, 3.5, min(u, L - u));
      }
      for (let x = px0; x <= px1; x++) {
        const o = (y * W + x) * 3, xc = x + 0.5;
        let pr = fb[o], pg = fb[o + 1], pb = fb[o + 2];
        // halo of the lanes
        for (let li = 0; li < 4; li++) {
          const ad = abs(xc - lx[li]), hw = lh[li];
          if (hw <= 0.05) continue;
          const e = max(0, ad - hw), gl = 0.2 * exp(-e * e / 2.6) * al * min(1, hw / 1.1);
          pr += lr[li] * gl * 0.55; pg += lg[li] * gl * 0.55; pb += lb[li] * gl * 0.55;
        }
        // the zipper lies between the rods, under them
        if (zz > 0.004) {
          const dx = xc - xm, c1 = exp(-dx * dx / 1.5) * zz, c2 = exp(-dx * dx / 14) * zz * 0.22;
          const zi = min(1, c1 * 0.95 + c2);
          pr += (ZC[0] - pr) * zi; pg += (ZC[1] - pg) * zi; pb += (ZC[2] - pb) * zi;
        }
        for (let oi = 0; oi < 4; oi++) {
          const li = order[oi], hw = lh[li];
          if (hw <= 0.05) continue;
          const dxl = xc - lx[li], ad = abs(dxl);
          const cov = cl((hw - ad) * 1.15 + 0.5, 0, 1) * al;
          if (cov <= 0.003) continue;
          const bv = bandAt(s, lu[li] + tilt * dxl * (1 + 0.5 * coil));
          const tube = 1 - 0.4 * (dxl / hw) ** 2;
          const f = (0.3 + 0.7 * bv) * tube;
          pr += (lr[li] * f - pr) * cov; pg += (lg[li] * f - pg) * cov; pb += (lb[li] * f - pb) * cov;
        }
        fb[o] = pr; fb[o + 1] = pg; fb[o + 2] = pb;
      }
    }

    // ---- lights over the rods: the zipper's slider, the nodules, the ripple, the twist front
    if (s.EA < 0.5) light(st, s, si, K, t);
  }

  for (let o = 0; o < W * H * 3; o += 3) {
    const p = (o / 3) | 0, x = p % W, y = (p / W) | 0;
    display.setPixel(x, y, tone(fb[o]), tone(fb[o + 1]), tone(fb[o + 2]));
  }
}

const pow8 = (k) => k * k * (3 - 2 * k) * 0.9 + k * 0.1;
const tone = (v) => {
  const w = v < 0.82 ? v : 0.82 + 0.18 * (1 - exp(-(v - 0.82) / 0.18));
  return Math.round(cl(w, 0, 1) * 255);
};

// a soft pale blob over the frame buffer
function blob(fb, cx, cy, rx, ry, amp) {
  const x0 = max(0, floor(cx - 3 * rx)), x1 = min(W - 1, floor(cx + 3 * rx));
  const y0 = max(0, floor(cy - 3 * ry)), y1 = min(H - 1, floor(cy + 3 * ry));
  for (let y = y0; y <= y1; y++) {
    const dy = (y + 0.5 - cy) / ry;
    for (let x = x0; x <= x1; x++) {
      const dx = (x + 0.5 - cx) / rx, g = exp(-(dx * dx + dy * dy) * 0.5) * amp;
      const o = (y * W + x) * 3;
      fb[o] += (ZC[0] - fb[o]) * min(1, g); fb[o + 1] += (ZC[1] - fb[o + 1]) * min(1, g); fb[o + 2] += (ZC[2] - fb[o + 2]) * min(1, g);
    }
  }
}
function centreAt(s, si, u, t) {
  const sway = 0.8 * sin(TAU * u / 83 + 0.31 * t * (1 + 0.17 * si) + s.ph[0]) + 0.5 * sin(TAU * u / 29 - 0.47 * t + s.ph[1]);
  return SLOT_X[si] + sway;
}
function light(st, s, si, K, t) {
  const fb = st.fb, al = s.alpha;
  const reach = 16 + 38 * (K[2] - 0.3) / 0.7;
  // the slider where the zipper is closing
  if (s.stage === 1 && s.zp > 0.01 && s.zp < 0.995) {
    const ft = -10 + (s.mid + 12 + 10) * s.zp, fbt = s.L + 10 - (s.L + 10 - (s.mid - 12)) * s.zp;
    const k = sstep(0, 0.08, s.zp) * (1 - sstep(0.93, 1, s.zp));
    if (ft > 2 && ft < s.L - 2) blob(fb, centreAt(s, si, ft - 4, t), s.top + ft - 4 + 0.5, 1.9, 2.8, 0.85 * k * al);
    if (fbt > 2 && fbt < s.L - 2) blob(fb, centreAt(s, si, fbt + 4, t), s.top + fbt + 4 + 0.5, 1.9, 2.8, 0.85 * k * al);
  }
  for (let j = 0; j < NX; j++) {
    if (!s.on[j] || s.a[j] < 0.02) continue;
    const c = s.cx[j], a = s.a[j], tr = s.sf[j] / FRONT;
    const xc = centreAt(s, si, c, t), yc = s.top + c + 0.5;
    // the nodule: bright as it lands, a quiet mark after
    const flash = exp(-tr / 1.1);
    blob(fb, xc, yc, 2.4 + 1.4 * flash, 3 + 1.8 * flash, a * al * (0.42 + 0.55 * flash));
    // the interference ripple along the zipper, both ways, out to its reach
    const rho = tr * 34;
    if (rho < reach && s.stage <= 3) {
      const k = (1 - rho / reach) ** 1.3 * a * al * (s.stage === 3 ? 1 - s.op : 1);
      for (let sg = -1; sg <= 1; sg += 2) {
        const uu = c + sg * rho;
        if (uu > 1 && uu < s.L - 1) blob(fb, centreAt(s, si, uu, t), s.top + uu + 0.5, 2.6, 1.7, 0.55 * k);
      }
    }
    // the front of the twist and swap running down the tail
    const uf = c + s.sf[j];
    if (uf < s.L - 1) {
      const k = a * al * (0.55 - 0.25 * min(1, s.sf[j] / 100));
      blob(fb, centreAt(s, si, uf, t), s.top + uf + 0.5, 3.4, 1.6, k * 0.8);
    }
  }
}
