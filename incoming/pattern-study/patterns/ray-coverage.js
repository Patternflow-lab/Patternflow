// ===== Patternflow pattern =====
// Title:   Ray Coverage
// Family:  tomography
// Idea:    Seismic rays run one at a time from quake sources on the bottom and side edges to stations on the top edge, and after each pulse arrives the picture is corrected along its straight path by the travel-time error it brought (the algebraic reconstruction technique), so a hidden slow-and-fast ground of drifting blobs and a tilted slab shows up as streaks smeared along the rays that sharpen where many directions cross, while the true ground keeps moving and the reconstruction keeps chasing it.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 304; after the algebraic reconstruction technique (Stefan Kaczmarz 1937; Richard Gordon, Robert Bender and Gabor Herman 1970), as seismic travel-time tomography took it up
// Round:   306
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Relax=0.1..3, Coverage=3..12, Noise=0..0.5
//
// Knob 1: Hue. Turns the pair of opposite colours that paint the picture one full turn over the range, the fast ground in one and the slow ground in the other, with the rays and stations in pale tints of the same pair. At 0 the fast ground is cyan and blue and the slow ground is amber and magenta.
// Knob 2: Relax. 0.1 to 3, opening at 2. How much of each ray's travel-time error is put back into the picture, from 0.29 of it at 0.1, which is smooth and lags the ground, to 1.2 times it at 3, which is quick, rough and flickering.
// Knob 3: Coverage. 3 to 12, opening at 3. How many quakes send rays, each to all sixteen stations. Three quakes leave a few directions of streaks and corners that no ray reaches, and twelve spread round the edges cross every streak with the others and sharpen the blobs.
// Knob 4: Noise. 0 to 0.5, opening near 0.06. The error in every measured travel time. At 0 the streaks are clean, and as it grows each ray leaves a grain and a false line of its own that the others slowly wear away.

const W = 64, H = 128, NPX = W * H;
const GW = 32, GH = 64, NG = GW * GH;               // the model: 2 x 2 LED cells
const NREC = 16, MAXS = 12;                          // stations on the top edge, quakes at most
const NBIG = 7, NBL = 13;                            // blobs in the hidden ground: seven broad, six small and quick
const { floor, min, max, abs, exp, log, sqrt, sin, cos, tanh, pow, ceil, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const SPEED = 620;                                   // LEDs a second the pulse runs at
const LEAK = 40;                                     // seconds the picture takes to forget where no ray passes
const TAU_FAST = 0.035, TAU_SLOW = 1.5;               // the bright tail of a pulse and the faint net behind it
const NL = 1024, MR = 1.5;                           // colour table: slowness anomaly -MR..MR

// ---- the wanderers ---------------------------------------------------------
// Ornstein-Uhlenbeck values, each followed by a lag of half its memory so the paths are smooth.
const SL = NBL * 5, SH = SL + 5, RT = SH + MAXS, HB = RT + 1, NW = HB + 1;   // slab, quake drifts, rate, colour breath
const BX0 = [], BY0 = [], BW0 = [], BQ = [], BA0 = [], BB = [];

// where the sources sit, as a fraction of the way round the U of the left, bottom and right edges
const SLOT_U = [0.5, 0.17, 0.83, 0.33, 0.67, 0.42, 0.58, 0.08, 0.92, 0.25, 0.75, 0.46];
const ARC_L = 93, ARC_B = 62, ARC_T = 248;

function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const gs = (st) => (rnd(st) + rnd(st) + rnd(st) - 1.5) * 2;
const gauss = (st) => sqrt(-2 * log(1 - rnd(st) * 0.999999)) * cos(TAU * rnd(st));

export function setup(params) {
  const st = {
    init: false, t: 0, rs: (Math.random() * 4294967296) >>> 0,
    k: [0, 2, 0, 0.06], ks: [0, 2, 0, 0.06],
    z: new Float64Array(NW), q: new Float64Array(NW), tau: new Float64Array(NW),
    model: new Float32Array(NG), acc: new Float32Array(NG), seen: new Int32Array(NG), tch: new Int32Array(NG), stamp: 0,
    gain: 2.5, perm: new Int32Array(MAXS * NREC), np: 0, pc: 0, ns: 0, ra: 0,
    pl: [], fast: new Float32Array(NPX), slow: new Float32Array(NPX),
    sf: new Float32Array(MAXS), sw: new Float32Array(MAXS), rf: new Float32Array(NREC),
    lut: new Float32Array(NL * 3), lutH: -9,
    i0: new Uint16Array(NPX), fx: new Float32Array(NPX), fy: new Float32Array(NPX),
    outR: new Float32Array(NPX), outG: new Float32Array(NPX), outB: new Float32Array(NPX),
  };
  for (let i = 0; i < NW; i++) {
    st.tau[i] = (i >= NBIG * 5 && i < SL ? 4 : 5) + (i >= NBIG * 5 && i < SL ? 4 : 6) * rnd(st);
    st.z[i] = gs(st);
    st.q[i] = st.z[i] * 0.8;
  }
  // blobs start on a loose grid and wander from there, half of them slow and half fast
  const cells = [];
  for (const x of [17, 47]) for (const y of [16, 44, 72, 100, 124]) cells.push([x, y]);
  for (let i = cells.length - 1; i > 0; i--) {
    const j = floor(rnd(st) * (i + 1));
    const c = cells[i]; cells[i] = cells[j]; cells[j] = c;
  }
  const bias = [0.35, 0.35, 0.35, 0.35, -0.35, -0.35, -0.35];
  for (let i = bias.length - 1; i > 0; i--) {
    const j = floor(rnd(st) * (i + 1));
    const c = bias[i]; bias[i] = bias[j]; bias[j] = c;
  }
  for (let b = NBIG; b < NBL; b++) bias.push(b % 2 ? 0.35 : -0.35);
  for (let b = 0; b < NBL; b++) {
    const big = b < NBIG;
    BX0[b] = big ? cells[b][0] + 6 * gs(st) : 6 + 52 * rnd(st);
    BY0[b] = big ? cells[b][1] + 6 * gs(st) : 8 + 112 * rnd(st);
    BW0[b] = big ? 8.5 + 4 * rnd(st) : 4.5 + 2 * rnd(st);
    BQ[b] = 0.5 + 0.5 * rnd(st);
    BA0[b] = rnd(st) * PI;
    BB[b] = bias[b];
  }
  // pixel -> model cell, once
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const gx = cl(x * 0.5 - 0.25, 0, GW - 1.0001), gy = cl(y * 0.5 - 0.25, 0, GH - 1.0001);
      const i = gx | 0, j = gy | 0, p = y * W + x;
      st.i0[p] = j * GW + i; st.fx[p] = gx - i; st.fy[p] = gy - j;
    }
  params.st = st;
}

// ---- the hidden ground -----------------------------------------------------
const bcx = new Float64Array(NBL), bcy = new Float64Array(NBL), bca = new Float64Array(NBL), bsa = new Float64Array(NBL);
const biu = new Float64Array(NBL), biv = new Float64Array(NBL), bam = new Float64Array(NBL);
let slx = 0, sly = 0, slux = 0, sluy = 0, slih = 0, sliw = 0, slam = 0;

function wander(st, d) {
  const { z, q, tau } = st;
  for (let i = 0; i < NW; i++) {
    const a = d / tau[i];
    z[i] += -z[i] * a + sqrt(2 * a) * gs(st);
    q[i] += (z[i] - q[i]) * min(1, 2 * a);
  }
}

// the slow-and-fast ground at this moment: elliptical blobs of either sign and one tilted slab of fast rock
function ground(st) {
  const q = st.q;
  for (let b = 0; b < NBL; b++) {
    const o = b * 5;
    const x = BX0[b] + 15 * 1.22 * q[o], y = BY0[b] + 26 * 1.22 * q[o + 1];
    bcx[b] = 32 + 44 * tanh((x - 32) / 44);
    bcy[b] = 64 + 80 * tanh((y - 64) / 80);
    const w = BW0[b] * exp(0.25 * 1.22 * q[o + 2]), ang = BA0[b] + 0.7 * 1.22 * q[o + 4];
    bca[b] = cos(ang); bsa[b] = sin(ang);
    biu[b] = 1 / (2 * w * w);
    biv[b] = 1 / (2 * w * w * BQ[b] * BQ[b]);
    bam[b] = (b < NBIG ? 1.15 : 0.8) * tanh(1.5 * (1.22 * q[o + 3] + BB[b]));
  }
  slx = 32 + 16 * 1.22 * q[SL]; sly = 64 + 30 * 1.22 * q[SL + 1];
  const ang = 1.15 + 0.4 * 1.22 * q[SL + 2];
  slux = cos(ang); sluy = sin(ang);
  slih = 1 / (38 * 38);
  const th = 4.4 * exp(0.2 * 1.22 * q[SL + 4]);
  sliw = 1 / (2 * th * th);
  slam = -1.0 * tanh(1.8 * (1.22 * q[SL + 3] + 0.35));
}

// ---- the rays --------------------------------------------------------------
let spx = 0, spy = 0;
function sourceAt(st, slot) {
  let u = SLOT_U[slot] + 0.13 * tanh(1.6 * st.q[SH + slot]);
  // fold it back into the arc so two sources never pile up at an end
  u = (u - 0.03) / 0.94;
  u = abs(((u % 2) + 2) % 2 - 1);
  u = 1 - u;
  u = 0.03 + 0.94 * u;
  const a = u * ARC_T;
  if (a < ARC_L) { spx = 1; spy = 34 + a; }
  else if (a < ARC_L + ARC_B) { spx = 1 + (a - ARC_L); spy = 127; }
  else { spx = 63; spy = 127 - (a - ARC_L - ARC_B); }
}

// One ray: the true travel time through the hidden ground (plus the measuring error), against the time the
// picture gives it, and the difference put back along the path, each cell by its share of the ray's length.
function applyRay(st, sx, sy, rx, ry, lam, sigma) {
  const dx = rx - sx, dy = ry - sy, L = sqrt(dx * dx + dy * dy);
  const n = max(2, ceil(L));
  const ds = (L / n) * 0.5;
  const { model, acc, seen, tch } = st;
  const stamp = ++st.stamp;
  let nt = 0, tt = 0;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, x = sx + dx * t, y = sy + dy * t;
    let s = 0;
    for (let b = 0; b < NBL; b++) {
      const ex = x - bcx[b], ey = y - bcy[b];
      const u = ex * bca[b] + ey * bsa[b], v = ey * bca[b] - ex * bsa[b];
      s += bam[b] * exp(-(u * u * biu[b] + v * v * biv[b]));
    }
    const ex = x - slx, ey = y - sly;
    const al = ex * slux + ey * sluy, ac = ey * slux - ex * sluy, r2 = al * al * slih;
    s += slam * exp(-ac * ac * sliw - r2 * r2);
    tt += s * ds;
    const gx = cl(x * 0.5 - 0.5, 0, GW - 1.0001), gy = cl(y * 0.5 - 0.5, 0, GH - 1.0001);
    const i0 = gx | 0, j0 = gy | 0, fx = gx - i0, fy = gy - j0, k = j0 * GW + i0;
    const w0 = ds * (1 - fx) * (1 - fy), w1 = ds * fx * (1 - fy), w2 = ds * (1 - fx) * fy, w3 = ds * fx * fy;
    if (seen[k] !== stamp) { seen[k] = stamp; acc[k] = 0; tch[nt++] = k; }
    acc[k] += w0;
    if (seen[k + 1] !== stamp) { seen[k + 1] = stamp; acc[k + 1] = 0; tch[nt++] = k + 1; }
    acc[k + 1] += w1;
    if (seen[k + GW] !== stamp) { seen[k + GW] = stamp; acc[k + GW] = 0; tch[nt++] = k + GW; }
    acc[k + GW] += w2;
    if (seen[k + GW + 1] !== stamp) { seen[k + GW + 1] = stamp; acc[k + GW + 1] = 0; tch[nt++] = k + GW + 1; }
    acc[k + GW + 1] += w3;
  }
  let pred = 0, nn = 0;
  for (let j = 0; j < nt; j++) {
    const c = tch[j], a = acc[c];
    pred += a * model[c];
    nn += a * a;
  }
  const f = (lam * (tt + sigma * gauss(st) - pred)) / max(nn, 1e-6);
  for (let j = 0; j < nt; j++) {
    const c = tch[j];
    model[c] += f * acc[c];
  }
}

// the order the rays are taken in: every quake-station pair once in a shuffled order, then a fresh shuffle when the list runs out
function nextPair(st, ns) {
  if (st.ns !== ns || st.pc >= st.np) {
    if (st.ns !== ns) { st.ns = ns; st.np = ns * NREC; }
    const p = st.perm;
    for (let i = 0; i < st.np; i++) p[i] = i;
    for (let i = st.np - 1; i > 0; i--) {
      const j = floor(rnd(st) * (i + 1)), c = p[i];
      p[i] = p[j]; p[j] = c;
    }
    st.pc = 0;
  }
  return st.perm[st.pc++];
}

// a pulse leaves a bright tail that dies in a few frames and a faint trace that stays for seconds
function deposit(st, x0, y0, x1, y1, d) {
  const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy;
  if (l2 < 1e-9) return;
  const xa = max(0, floor(min(x0, x1) - 1.6)), xb = min(W - 1, ceil(max(x0, x1) + 1.6));
  const ya = max(0, floor(min(y0, y1) - 1.6)), yb = min(H - 1, ceil(max(y0, y1) + 1.6));
  const f = exp(-d / TAU_FAST), { fast, slow } = st;
  for (let y = ya; y <= yb; y++)
    for (let x = xa; x <= xb; x++) {
      const px = x + 0.5, py = y + 0.5;
      const t = ((px - x0) * dx + (py - y0) * dy) / l2;
      if (t < 0 || t >= 1) continue;
      const ex = x0 + t * dx - px, ey = y0 + t * dy - py;
      const dd = sqrt(ex * ex + ey * ey);
      if (dd > 1.5) continue;
      const w = sstep(1.5, 0.5, dd), p = y * W + x;
      fast[p] += w * pow(f, 1 - t);
      slow[p] += w * 0.1;
    }
}

// ---- state ----------------------------------------------------------------
const lamOf = (k) => 0.28 + 0.1 * k + 0.07 * k * k;

function advance(st, d, live) {
  st.t += d;
  wander(st, d);
  ground(st);
  const ks = st.ks;
  const lam = lamOf(ks[1]), sigma = 32 * ks[3];
  const ns = cl(Math.round(ks[2]), 3, MAXS);
  const model = st.model, leak = 1 - d / LEAK;
  // the colour scale follows the picture, as a seismologist rescales a colour bar: it is turned until about a sixth
  // of the picture is bright, whatever the size of what the rays have drawn
  let sum = 0;
  const g2 = 2 * st.gain;
  for (let i = 0; i < NG; i++) {
    const m = (model[i] *= leak);
    sum += 1 - exp(-pow(abs(m) * g2, 2.6));
  }
  st.gain = cl(st.gain * exp(0.6 * (0.17 - sum / NG) * d), 0.25, 6);
  const rate = (22 + 2.6 * ns) * (1 + 0.15 * 1.22 * st.q[RT]);
  st.ra += rate * d;
  const nl = floor(st.ra);
  st.ra -= nl;
  for (let j = 0; j < nl; j++) {
    const pair = nextPair(st, ns), slot = (pair / NREC) | 0, rec = pair % NREC;
    sourceAt(st, slot);
    const rx = 2 + 4 * rec;
    if (live) {
      const L = sqrt((rx - spx) * (rx - spx) + (0.5 - spy) * (0.5 - spy));
      st.pl.push({ sx: spx, sy: spy, rx, ry: 0.5, tr: L / SPEED, age: (nl - 1 - j) / rate, slot, rec });
      st.sf[slot] = 1;
    } else applyRay(st, spx, spy, rx, 0.5, lam, sigma);
  }
  if (!live) return;
  const { pl, fast, slow } = st;
  const kf = exp(-d / TAU_FAST), ksl = exp(-d / TAU_SLOW);
  for (let p = 0; p < NPX; p++) { fast[p] *= kf; slow[p] *= ksl; }
  for (let i = pl.length - 1; i >= 0; i--) {
    const p = pl[i], u0 = min(1, p.age / p.tr);
    p.age += d;
    const u1 = min(1, p.age / p.tr);
    if (u1 > u0) deposit(st, p.sx + (p.rx - p.sx) * u0, p.sy + (p.ry - p.sy) * u0, p.sx + (p.rx - p.sx) * u1, p.sy + (p.ry - p.sy) * u1, d);
    if (p.age >= p.tr) {
      sourceAt(st, p.slot);
      applyRay(st, p.sx, p.sy, p.rx, p.ry, lam, sigma);
      st.rf[p.rec] = 1;
      pl.splice(i, 1);
    }
  }
  const kd = exp(-d / 0.22), sa = 1 - exp(-d / 0.4);
  for (let i = 0; i < MAXS; i++) {
    st.sf[i] *= kd;
    st.sw[i] += ((i < ns ? 1 : 0) - st.sw[i]) * sa;
  }
  for (let i = 0; i < NREC; i++) st.rf[i] *= kd;
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0.1, 3), cl(kv[2], 3, MAXS), cl(kv[3], 0, 0.5)];
  const d = cl(dt || 0, 0, 0.1);
  if (!st.init) {
    st.init = true;
    st.ks = st.k.slice();
    // run the ground and the rays on for a while at these knobs, so the first picture is one that has been chased
    const secs = cl(20 / lamOf(st.ks[1]), 40, 150);
    for (let i = 0; i < secs * 10; i++) advance(st, 0.1, false);
    for (let i = 0; i < 60; i++) advance(st, 1 / 30, true);
    for (let i = 0; i < MAXS; i++) st.sw[i] = i < Math.round(st.ks[2]) ? 1 : 0;
  }
  const a = 1 - exp(-d / 0.18);
  for (let i = 1; i < 4; i++) st.ks[i] += (st.k[i] - st.ks[i]) * a;
  st.ks[0] = st.k[0];
  if (d > 0) advance(st, d, true);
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

// slow ground runs magenta to amber and fast ground runs blue to cyan, dark where the anomaly is near zero
function buildLut(st, h0) {
  const lut = st.lut;
  for (let i = 0; i < NL; i++) {
    const m = (i / (NL - 1) * 2 - 1) * MR, mag = abs(m);
    const u = 1 - exp(-pow(mag / 0.5, 2.6));
    // dim colours turn to brown and olive on a dark ground whatever the hue, so the weak anomalies are washed grey
    const ws = 0.45 + 0.55 * sstep(0.08, 0.5, u);
    if (m > 0) hsv(h0 + 0.105 - 0.215 * (1 - sstep(0.25, 0.7, u)), ws * (0.9 - 0.2 * u * u), pow(u, 0.7));
    else hsv(h0 + 0.47 + 0.17 * (1 - u), ws * (0.95 - 0.25 * u * u), 0.95 * pow(u, 0.9));
    lut[i * 3] = cr; lut[i * 3 + 1] = cg; lut[i * 3 + 2] = cb;
  }
}

const screen = (a, b) => 1 - (1 - a) * (1 - b);

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const h0 = st.ks[0] + 0.03 * 1.22 * st.q[HB];
  buildLut(st, h0);
  const { model, lut, i0, fx, fy, fast, slow, outR, outG, outB } = st;
  const sc = (NL - 1) / (2 * MR);
  const gain = st.gain;
  hsv(h0 + 0.13, 0.2, 1);
  const pr = cr, pg = cg, pb = cb;
  for (let p = 0; p < NPX; p++) {
    const k = i0[p], x = fx[p], y = fy[p];
    const m = (model[k] * (1 - x) + model[k + 1] * x) * (1 - y) + (model[k + GW] * (1 - x) + model[k + GW + 1] * x) * y;
    const li = (cl(m * gain, -MR, MR) + MR) * sc;
    const l = ((li + 0.5) | 0) * 3;
    let r = lut[l], g = lut[l + 1], b = lut[l + 2];
    const a = min(1, 0.7 * fast[p] + 0.25 * (1 - exp(-slow[p] * 2.2)));
    r = screen(r, a * pr); g = screen(g, a * pg); b = screen(b, a * pb);
    outR[p] = r; outG[p] = g; outB[p] = b;
  }
  // stations on the top edge
  hsv(h0 + 0.5, 0.3, 1);
  const qr = cr, qg = cg, qb = cb;
  for (let i = 0; i < NREC; i++) {
    const a = 0.3 + 0.7 * st.rf[i], x0 = 1 + 4 * i;
    for (let y = 0; y < 3; y++)
      for (let x = x0; x < x0 + 2; x++) {
        const p = y * W + x;
        outR[p] = screen(outR[p], a * qr); outG[p] = screen(outG[p], a * qg); outB[p] = screen(outB[p], a * qb);
      }
  }
  // quakes on the other three edges
  hsv(h0 + 0.1, 0.3, 1);
  const sr = cr, sg = cg, sb = cb;
  for (let i = 0; i < MAXS; i++) {
    if (st.sw[i] < 0.02) continue;
    sourceAt(st, i);
    const a = (0.35 + 0.65 * st.sf[i]) * st.sw[i];
    const xa = max(0, floor(spx - 3)), xb = min(W - 1, ceil(spx + 3)), ya = max(0, floor(spy - 3)), yb = min(H - 1, ceil(spy + 3));
    for (let y = ya; y <= yb; y++)
      for (let x = xa; x <= xb; x++) {
        const dd = sqrt((x + 0.5 - spx) * (x + 0.5 - spx) + (y + 0.5 - spy) * (y + 0.5 - spy));
        const w = a * sstep(2.4, 1.1, dd), p = y * W + x;
        outR[p] = screen(outR[p], w * sr); outG[p] = screen(outG[p], w * sg); outB[p] = screen(outB[p], w * sb);
      }
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      display.setPixel(x, y, (outR[p] * 255 + 0.5) | 0, (outG[p] * 255 + 0.5) | 0, (outB[p] * 255 + 0.5) | 0);
    }
}
