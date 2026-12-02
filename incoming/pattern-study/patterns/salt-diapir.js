// ===== Patternflow pattern =====
// Title:   Salt Diapir
// Family:  saltdiapir
// Idea:    A vertical cross-section of the crust, bold bands of sediment laid down one on another with a pale lilac layer of salt along the bottom, where the heavy overburden squeezes the weak salt sideways so it wells up as pillows and then pierces the strata as diapirs, arching the bands over its crest, fanning them steeply up its flanks, planing them off flat at the surface, while the basins between sink and take thickening wedges of new colour that onlap the flanks, and a slow supply of salt that wanders along the section keeps diapirs growing, welding and starting again.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: salt tectonics, or halokinesis: the salt domes of the Carpathian oil fields described by Ludwig Mrazec (1900s), the name halokinesis and the German school of Trusheim (1960), and the modern treatment of salt as a weak viscous layer under a heavier overburden by Hudec and Jackson (2007), where differential loading drives salt out from under the thick places into the thin ones and the mini-basins sink into it; the salt here is a thin-film flow with a smoothed load, from memory
// Round:   314
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Pace=0.5..6, Mobility=-1..1, Supply=0..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the whole palette round the wheel with its brightness kept. At 0 the bands are rose, rust, ochre, cream, olive, teal and slate, the salt is lilac-white and the sea is blue.
// Knob 2: Pace. 0.5 to 6 model seconds a second, opening at 2. How fast time runs in the section: how fast new bands are laid, how fast the salt flows and how long a diapir takes to reach the surface.
// Knob 3: Mobility. -1 to 1, opening at 0. How fluid the salt is. Low, it is stiff and slow and breaks into many thin stocks about ten LED apart; at 0 the stocks stand about sixteen apart; high, it flows fast and gathers into a few broad domes more than twenty apart.
// Knob 4: Supply. 0 to 1, opening at 0.06. How fast sediment is laid against how fast the salt moves. Low, the basins cannot keep up, fill slowly and hold sea in them while the stocks stand up bare through the surface; high, every low place fills at once and the sea is only a thin strip at the top.

const W = 64, H = 128;
const { floor, ceil, abs, exp, sqrt, sin, cos, min, max, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const D = 121;          // the datum: the surface cannot stand above this many rows over the bottom
const NB = 96;          // bands kept
const SUB = 4;          // samples a column across when drawing
const NZ = 17;          // colour field samples up a column
const RHO_S = 0.8;      // salt against sediment

// model rates, per model second
const V_SINK = 0.15;    // the overburden's base is eaten at this rate (the section slowly sinks)
const E_SALT = 0.12;    // salt left standing at the surface dissolves at this rate
const R_SUP = 0.035;    // how fast the salt layer is refilled toward its wandering target
const BAND_T = 20;      // model seconds a band lasts

// ---- palette ring, in RGB, turned round the wheel by Hue ------------------------
const RING = [
  [228, 88, 116],   // rose
  [204, 90, 42],    // rust
  [226, 166, 44],   // ochre
  [238, 222, 172],  // cream
  [146, 158, 52],   // olive
  [28, 164, 160],   // teal
  [84, 110, 168],   // slate
];
const NR = RING.length;
const NL = 256;
const lutR = new Float32Array(NL + 1), lutG = new Float32Array(NL + 1), lutB = new Float32Array(NL + 1);
const SALT = [218, 204, 246];
const SALT_B = [176, 190, 238];
let rr = 0, rg = 0, rb = 0, m00 = 1, m01 = 0, m02 = 0, m10 = 0, m11 = 1, m12 = 0, m20 = 0, m21 = 0, m22 = 1;
function setHue(h) {
  // rotation about the grey axis in YIQ: brightness is kept
  const c = cos(TAU * h), s = sin(TAU * h);
  const a = 0.299, b = 0.587, d = 0.114;
  // R,G,B -> Y,I,Q
  const i0 = 0.596, i1 = -0.274, i2 = -0.322, q0 = 0.211, q1 = -0.523, q2 = 0.312;
  // rotated I', Q'
  const ri0 = c * i0 - s * q0, ri1 = c * i1 - s * q1, ri2 = c * i2 - s * q2;
  const rq0 = s * i0 + c * q0, rq1 = s * i1 + c * q1, rq2 = s * i2 + c * q2;
  m00 = a + 0.956 * ri0 + 0.621 * rq0; m01 = b + 0.956 * ri1 + 0.621 * rq1; m02 = d + 0.956 * ri2 + 0.621 * rq2;
  m10 = a - 0.272 * ri0 - 0.647 * rq0; m11 = b - 0.272 * ri1 - 0.647 * rq1; m12 = d - 0.272 * ri2 - 0.647 * rq2;
  m20 = a - 1.106 * ri0 + 1.703 * rq0; m21 = b - 1.106 * ri1 + 1.703 * rq1; m22 = d - 1.106 * ri2 + 1.703 * rq2;
}
function rot(r, g, b) {
  rr = cl(m00 * r + m01 * g + m02 * b, 0, 255);
  rg = cl(m10 * r + m11 * g + m12 * b, 0, 255);
  rb = cl(m20 * r + m21 * g + m22 * b, 0, 255);
}

// sea and sky, by the elevation row, filled in with the palette
const wR = new Float32Array(H), wG = new Float32Array(H), wB = new Float32Array(H);
let saltR = 0, saltG = 0, saltB = 0, saltR2 = 0, saltG2 = 0, saltB2 = 0;
function buildLuts(hue) {
  setHue(hue);
  for (let i = 0; i <= NL; i++) {
    const x = (i / NL) * NR;
    const n = floor(x) % NR, u = x - floor(x);
    const p0 = RING[(n + NR - 1) % NR], p1 = RING[n], p2 = RING[(n + 1) % NR], p3 = RING[(n + 2) % NR];
    const v = [0, 0, 0];
    for (let c = 0; c < 3; c++) {
      v[c] = 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * u + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * u * u + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * u * u * u);
    }
    rot(v[0], v[1], v[2]);
    lutR[i] = rr; lutG[i] = rg; lutB[i] = rb;
  }
  rot(SALT[0], SALT[1], SALT[2]);
  saltR = rr; saltG = rg; saltB = rb;
  rot(SALT_B[0], SALT_B[1], SALT_B[2]);
  saltR2 = rr; saltG2 = rg; saltB2 = rb;
  // water: air above the datum, sea below it that darkens with depth
  for (let j = 0; j < H; j++) {
    let r, g, b;
    if (j >= D) {
      const t = cl((j - D) / 7, 0, 1);
      r = 150 + (46 - 150) * t; g = 205 + (92 - 205) * t; b = 225 + (156 - 225) * t;
    } else {
      const dd = D - j;
      const t = exp(-dd / 22);
      r = 26 + (104 - 26) * t; g = 74 + (178 - 74) * t; b = 132 + (208 - 132) * t;
    }
    rot(r, g, b);
    wR[j] = rr; wG[j] = rg; wB[j] = rb;
  }
}

// ---- a cheap hash for a band ---------------------------------------------------
function hash01(n) {
  let x = (n | 0) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  x = x ^ (x >>> 16);
  return (x >>> 0) / 4294967296;
}

function clampKnobs(kv) {
  return [cl(kv[0], 0, 1), cl(kv[1], 0.5, 6), cl(kv[2], -1, 1), cl(kv[3], 0, 1)];
}

// ---- the model -----------------------------------------------------------------
function kernelFor(st, sig) {
  if (abs(sig - st.kerSig) < 0.01) return;
  const R = ceil(3 * sig);
  const ker = new Float64Array(2 * R + 1);
  let s = 0;
  for (let j = -R; j <= R; j++) {
    const v = exp(-0.5 * (j * j) / (sig * sig));
    ker[j + R] = v;
    s += v;
  }
  for (let j = 0; j < ker.length; j++) ker[j] /= s;
  st.ker = ker;
  st.kerR = R;
  st.kerSig = sig;
}

// where the supply wants the salt layer to stand, in rows, along the section and with time
function supplyTarget(st, x, tm) {
  const a = sin(TAU * (2 * x / W - tm / 173) + st.pw[0]);
  const b = sin(TAU * (3 * x / W + tm / 127) + st.pw[1]);
  const c = sin(TAU * (5 * x / W - tm / 89) + st.pw[2]);
  const w = cl(0.5 + 0.3 * a + 0.28 * b + 0.14 * c, 0, 1);
  return 6 + 30 * w * w;
}

function modelStep(st, dt, kn) {
  const { h, ov, thick } = st;
  const sig = 3.4 * exp(0.4 * kn.mob);
  kernelFor(st, sig);
  const ker = st.ker, R = st.kerR;
  const phi = st.phiA, ps = st.phiB, q = st.q;
  for (let i = 0; i < W; i++) phi[i] = RHO_S * h[i] + ov[i];
  for (let i = 0; i < W; i++) {
    let s = 0;
    for (let j = -R; j <= R; j++) s += ker[j + R] * phi[(i + j + 4 * W) % W];
    ps[i] = s;
  }
  const mflux = kn.flux;
  for (let i = 0; i < W; i++) {
    const j = (i + 1) % W;
    const hm = 0.5 * (h[i] + h[j]);
    const hc = min(hm, 26) / 26;
    let f = -mflux * hc * hc * hc * (ps[j] - ps[i]);
    // never take more than a third of what a cell holds
    if (f > 0) f = min(f, (0.33 * h[i]) / dt);
    else f = max(f, (-0.33 * h[j]) / dt);
    q[i] = f;
  }
  for (let i = 0; i < W; i++) {
    const p = (i + W - 1) % W;
    h[i] += -(q[i] - q[p]) * dt;
  }
  // the supply refills the salt layer toward its wandering target
  for (let i = 0; i < W; i++) {
    const tg = supplyTarget(st, i, st.tm);
    if (h[i] < tg) h[i] += R_SUP * (tg - h[i]) * dt;
  }
  // salt that stands at the surface dissolves; nothing stands above the datum
  for (let i = 0; i < W; i++) {
    if (h[i] > D - 0.05) h[i] -= E_SALT * dt;
    if (h[i] < 0) h[i] = 0;
  }
  const top = st.gHi;
  for (let i = 0; i < W; i++) {
    // the surface is planed off at the datum, the youngest bands first
    let surf = h[i] + ov[i];
    if (surf > D) {
      let ex = surf - D;
      for (let g = top; g >= st.gLo && ex > 0; g--) {
        const ix = (g % NB) * W + i;
        const t = thick[ix];
        const take = t < ex ? t : ex;
        thick[ix] = t - take;
        ov[i] -= take;
        ex -= take;
      }
      if (ex > 0) h[i] = D;
      surf = h[i] + ov[i];
    }
    // the base of the overburden sinks away
    if (ov[i] > 0) {
      let c = V_SINK * dt;
      for (let g = st.gLo; g <= top && c > 0; g++) {
        const ix = (g % NB) * W + i;
        const t = thick[ix];
        if (t <= 0) continue;
        const take = t < c ? t : c;
        thick[ix] = t - take;
        ov[i] -= take;
        c -= take;
      }
      surf = h[i] + ov[i];
    }
    // sediment fills what sank, as fast as it can be laid
    if (surf < D) {
      const fill = min(D - surf, kn.sed * dt);
      thick[(top % NB) * W + i] += fill;
      ov[i] += fill;
    }
  }
  st.tm += dt;
  if (st.tm >= st.nextBand) {
    st.nextBand += BAND_T * (0.85 + 0.3 * hash01(st.gHi * 7 + st.seed));
    st.gHi++;
    const slot = (st.gHi % NB) * W;
    if (st.gHi - st.gLo >= NB) {
      // the oldest band is dropped
      const os = (st.gLo % NB) * W;
      for (let i = 0; i < W; i++) ov[i] -= thick[os + i];
      st.gLo++;
    }
    for (let i = 0; i < W; i++) thick[slot + i] = 0;
  }
}

function knobModel(ks) {
  const mob = ks[2];
  return {
    mob,
    flux: 1.7 * exp(0.9 * mob),
    sed: 0.22 + 2.8 * Math.pow(ks[3], 0.85),
  };
}

function initState(params, kv) {
  const k = clampKnobs(kv);
  const st = {
    rt: 0, tm: 0, k, ks: k.slice(), hue: -999,
    seed: floor(Math.random() * 1e6),
    h: new Float64Array(W), ov: new Float64Array(W), thick: new Float64Array(NB * W),
    gLo: 0, gHi: 0, nextBand: 0,
    pw: [TAU * Math.random(), TAU * Math.random(), TAU * Math.random()],
    pc: [], ker: null, kerR: 0, kerSig: -1,
    phiA: new Float64Array(W), phiB: new Float64Array(W), q: new Float64Array(W),
    E: new Float64Array((NB + 2) * W), nbn: 0,
    acc: new Float32Array(W * H * 3), dark: new Float32Array(W * H),
    dl: new Float32Array(W * NZ), br: new Float32Array(W * NZ),
    sa: new Float32Array(H), sb: new Float32Array(H),
  };
  for (let i = 0; i < 12; i++) st.pc.push(TAU * Math.random());
  // the starting salt: a layer with a few pillows already in it
  const ph = [], am = [];
  for (let n = 0; n < 5; n++) { ph.push(TAU * Math.random()); am.push(3 + 4 * Math.random()); }
  const bumps = [];
  for (let n = 0; n < 3; n++) bumps.push([W * Math.random(), 10 + 14 * Math.random(), 3 + 2.5 * Math.random()]);
  for (let i = 0; i < W; i++) {
    let v = 12;
    for (let n = 0; n < 5; n++) v += am[n] * sin(TAU * ((n + 2) * i / W) + ph[n]);
    for (const b of bumps) {
      let d = abs(i - b[0]);
      d = min(d, W - d);
      v += b[1] * exp(-0.5 * d * d / (b[2] * b[2]));
    }
    st.h[i] = cl(v, 3, 70);
  }
  // the starting stack: flat bands 2 to 4.5 rows thick up to the datum
  for (let i = 0; i < W; i++) {
    let left = D - st.h[i];
    let g = 0;
    while (left > 1e-6) {
      const tb = 2.2 + 2.6 * hash01(g * 13 + st.seed);
      const t = min(tb, left);
      st.thick[(g % NB) * W + i] = t;
      st.ov[i] += t;
      left -= t;
      g++;
    }
    st.gHi = max(st.gHi, g - 1);
  }
  st.nextBand = BAND_T * 0.5;
  params.st = st;
  // run the section forward so that the first frame already has arched bands
  const kn = knobModel(st.ks);
  for (let n = 0; n < 700; n++) modelStep(st, 0.1, kn);
  return st;
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params.st || initState(params, kv);
  const d = cl(dt || 0, 0, 0.1);
  st.k = clampKnobs(kv);
  const a = 1 - exp(-d / 0.3);
  st.ks[0] = st.k[0];
  for (let i = 1; i < 4; i++) st.ks[i] += (st.k[i] - st.ks[i]) * a;
  st.rt += d;
  const md = d * st.ks[1];
  const n = max(1, ceil(md / 0.08));
  const kn = knobModel(st.ks);
  for (let s = 0; s < n; s++) modelStep(st, md / n, kn);
  if (abs(st.ks[0] - st.hue) > 0.002) {
    buildLuts(st.ks[0]);
    st.hue = st.ks[0];
  }
}

// ---- drawing -------------------------------------------------------------------
function bandPos(st, g) {
  return (g * 3 + 1.0 * (hash01(g * 31 + st.seed) - 0.5) + 7000) % NR;
}
function bandBr(st, g) {
  return 0.9 + 0.2 * hash01(g * 17 + 5 + st.seed);
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  if (st.hue < -100) update(0, { knobValues: st.k }, params);
  const { h, thick, E, acc, dark, dl, br } = st;
  const rt = st.rt;
  const gLo = st.gLo, gHi = st.gHi;
  const nb = gHi - gLo + 1;
  const pc = st.pc;

  // slow fields over the section: which colour a band is read as, and how bright
  for (let i = 0; i < W; i++) {
    for (let k = 0; k < NZ; k++) {
      const z = k * 8;
      dl[i * NZ + k] =
        0.9 * sin(TAU * (rt / 97 + i / 120 + z / 150) + pc[0]) +
        0.7 * sin(TAU * (rt / 151 - i / 90 + z / 260) + pc[1]);
      br[i * NZ + k] =
        1 +
        0.14 * sin(TAU * (rt / 71 + z / 110 - i / 200) + pc[2]) +
        0.1 * sin(TAU * (rt / 113 + i / 64 + z / 400) + pc[3]);
    }
  }

  // elevations of every band boundary, column by column
  for (let i = 0; i < W; i++) {
    let z = h[i];
    E[i] = z;
    for (let n = 0; n < nb; n++) {
      z += thick[(((gLo + n) % NB) * W) + i];
      E[(n + 1) * W + i] = z;
    }
  }

  acc.fill(0);
  dark.fill(0);
  const wgt = 1 / SUB;
  const sa = st.sa;
  for (let x = 0; x < W; x++) {
    // salt colour by row for this column, made lazily
    let maxH = 0;
    for (let s = 0; s < 2; s++) { const v = E[((x + s + W - 1) % W)]; if (v > maxH) maxH = v; }
    for (let s = 0; s < SUB; s++) {
      const pos = x + (s + 0.5) / SUB - 0.5;
      const i0 = floor(pos), w = pos - i0;
      const c0 = (i0 + W) % W, c1 = (i0 + 1 + W) % W;
      let zl = E[c0] * (1 - w) + E[c1] * w;
      // salt
      if (zl > 0) paintSalt(st, acc, x, 0, zl, wgt, rt);
      for (let n = 0; n < nb; n++) {
        const za = zl;
        const zh = E[(n + 1) * W + c0] * (1 - w) + E[(n + 1) * W + c1] * w;
        zl = zh;
        if (zh - za <= 0.001) continue;
        const g = gLo + n;
        const zm = 0.5 * (za + zh);
        const kf = cl(zm, 0, 127.99) / 8, k0 = floor(kf), ku = kf - k0;
        const dd = dl[x * NZ + k0] * (1 - ku) + dl[x * NZ + k0 + 1] * ku;
        const bb = br[x * NZ + k0] * (1 - ku) + br[x * NZ + k0 + 1] * ku;
        let li = ((bandPos(st, g) + dd) % NR + NR) % NR;
        li = li * (NL / NR);
        const l0 = floor(li), lu = li - l0;
        const f = bandBr(st, g) * bb * wgt;
        const cr = (lutR[l0] * (1 - lu) + lutR[l0 + 1] * lu) * f;
        const cg = (lutG[l0] * (1 - lu) + lutG[l0 + 1] * lu) * f;
        const cb = (lutB[l0] * (1 - lu) + lutB[l0 + 1] * lu) * f;
        paintFlat(acc, x, za, zh, cr, cg, cb);
      }
      // water and air above the surface
      if (zl < H) paintWater(st, acc, x, zl, H, wgt, rt);
    }
  }

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      display.setPixel(x, y, cl(acc[p], 0, 255) | 0, cl(acc[p + 1], 0, 255) | 0, cl(acc[p + 2], 0, 255) | 0);
    }
  }
  void dark;
}

function paintFlat(acc, x, za, zb, r, g, b) {
  let j = floor(za);
  const jmax = min(H - 1, ceil(zb) - 1);
  for (; j <= jmax; j++) {
    const ov = min(zb, j + 1) - max(za, j);
    if (ov <= 0) continue;
    const p = ((H - 1 - j) * W + x) * 3;
    acc[p] += ov * r;
    acc[p + 1] += ov * g;
    acc[p + 2] += ov * b;
  }
}

function paintSalt(st, acc, x, za, zb, wgt, rt) {
  const jmax = min(H - 1, ceil(zb) - 1);
  for (let j = floor(za); j <= jmax; j++) {
    const ov = min(zb, j + 1) - max(za, j);
    if (ov <= 0) continue;
    // faint stringers that run up the stock, and a slow shimmer
    const s1 = 0.5 + 0.5 * sin(1.9 * x + 1.3 * sin(0.13 * j - 0.9 * rt) + 0.7 * sin(0.05 * j + 0.4 * rt));
    const s2 = 0.5 + 0.5 * sin(0.8 * x - 0.31 * j + 0.5 * rt + 2 * sin(0.11 * x + 0.07 * j - 0.3 * rt));
    const mix = 0.55 * s1 + 0.25 * s2;
    const f = (0.94 + 0.08 * sin(0.7 * rt + 0.2 * j + 0.3 * x)) * ov * wgt;
    const r = (saltR + (saltR2 - saltR) * mix) * f;
    const g = (saltG + (saltG2 - saltG) * mix) * f;
    const b = (saltB + (saltB2 - saltB) * mix) * f;
    const p = ((H - 1 - j) * W + x) * 3;
    acc[p] += r;
    acc[p + 1] += g;
    acc[p + 2] += b;
  }
}

function paintWater(st, acc, x, za, zb, wgt, rt) {
  const jmax = min(H - 1, ceil(zb) - 1);
  for (let j = floor(za); j <= jmax; j++) {
    const ov = min(zb, j + 1) - max(za, j);
    if (ov <= 0) continue;
    const sh = 1 + 0.07 * sin(0.9 * x + 0.35 * j + 1.7 * rt) + 0.05 * sin(0.4 * x - 0.8 * j - 1.1 * rt);
    const f = ov * wgt * sh;
    const p = ((H - 1 - j) * W + x) * 3;
    acc[p] += wR[j] * f;
    acc[p + 1] += wG[j] * f;
    acc[p + 2] += wB[j] * f;
  }
}
