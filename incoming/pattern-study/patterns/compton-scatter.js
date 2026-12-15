// ===== Patternflow pattern =====
// Title:   Compton Scatter
// Family:  compton
// Idea:    Gamma photons fall down a few vertical beams and strike electrons at rest, each one flashing at its vertex before the photon glides away at a Klein-Nishina angle in a colour pushed from violet toward red by the energy it gave up and the electron curls off in lime along the magnetic field, while the bottom third piles up every electron's energy as a Compton continuum that always ends in its edge.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Compton scattering (Arthur Compton, 1923), the Klein-Nishina cross section (Oskar Klein and Yoshio Nishina, 1929), the Compton edge of gamma spectroscopy, pattern round 308
// Round:   310
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Energy=0.03..6, Rate=12..40, Field=-1..1
//
// Knob 1: Hue. Turns every colour round the wheel together; at 0 the incoming photon is violet-blue, a photon that gave up half its energy is teal, one that gave up most is amber to red, and the electron is lime.
// Knob 2: Energy. 0.03 to 6, opening at 2. The photon's energy in units of the electron's rest energy 0.511 MeV, on a bent scale so that the opening 2 is one unit and the top is six. At the bottom the scatter is nearly the same forwards and backwards (Thomson), every photon keeps its violet and the electron tracks are specks; at the top the fan closes toward the beam, photons come out red, the tracks are long, and the continuum leans to low energy with a bump at its edge.
// Knob 3: Rate. 12 to 40 events a second, opening at the bottom. How often a photon strikes. It also sets how many beams there are, two at the bottom and four at the top, and how long a trail lasts, so a slow source leaves long ghosts of a few events and a hot one a busy fan of short ones.
// Knob 4: Field. -1 to 1, opening at 0.06. A magnetic field through the panel. The sign is the way the electrons turn and the size is how tightly: straight at 0, hooks near 0.5 and curls near the ends, with the spark at the end of each track growing and the track lasting longer as the field rises.

const W = 64, H = 128;
const { floor, ceil, min, max, abs, exp, sqrt, sin, cos, atan2, log, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const SH = 93;                              // the scene is rows 0..92, the spectrum is the rows below
const HT = 96, HB = 127;                    // the spectrum's top and its baseline
const NBIN = 32;                            // bars, each two LEDs wide
const EDGE = 0.87;                          // where the Compton edge stands along the spectrum, as a share of its width
const NEV = 28;                             // events alive at once, at most; the oldest is reused when the source is hot
const CPH = 360;                            // LEDs a second a photon travels, so a beam drops the panel in about a quarter second
const CEL = 170;                            // LEDs a second an electron's track is drawn at
const HALF = 10;                            // half-life of the counts in the spectrum, in seconds
const PRE = 40;                             // seconds the source has been running before the first frame

// ---- random ---------------------------------------------------------------
function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const gs = (st) => sqrt(-2 * log(rnd(st) + 1e-12)) * cos(TAU * rnd(st));

// ---- colour ---------------------------------------------------------------
let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  cr = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  cg = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  cb = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}
// energy kept by the photon (1 = all of it, 0.1 = a tenth) to a hue: violet, azure, teal, then a quick turn through
// the greens to amber, orange and red, so no photon is ever the lime of an electron
const HU = [0, 0.2, 0.42, 0.55, 0.78, 1], HH = [0.76, 0.6, 0.43, 0.17, 0.07, 0.0];
function photonHue(r) {
  const u = cl(log(1 / max(r, 0.05)) / 2.302585, 0, 1);
  let k = 0;
  while (k < 4 && u > HU[k + 1]) k++;
  return HH[k] + (HH[k + 1] - HH[k]) * ((u - HU[k]) / (HU[k + 1] - HU[k]));
}

// ---- kernels ----------------------------------------------------------------
// a gaussian read by the squared distance, for the thin core of a track at full resolution
// and for the broad glow, which is drawn at half resolution and read back with bilinear taps
const KN = 256, CORE_S = 0.85, CORE_R2 = 7.0, GLOW_S = 2.7, GLOW_R2 = 42;
const KC = new Float32Array(KN + 1), KG = new Float32Array(KN + 1);
for (let i = 0; i <= KN; i++) {
  KC[i] = exp(-(i / KN) * CORE_R2 / (2 * CORE_S * CORE_S));
  KG[i] = exp(-(i / KN) * GLOW_R2 / (2 * GLOW_S * GLOW_S));
}
const KCI = KN / CORE_R2, KGI = KN / GLOW_R2;

export function setup(params) {
  const f32 = (n) => new Float32Array(n);
  const st = {
    init: false, t: 0, rs: (Math.random() * 4294967296) >>> 0,
    k: [0, 2, 12, 0.06], ks: [0, 2, 12, 0.06],
    R: f32(W * H), G: f32(W * H), B: f32(W * H),
    GR: f32(32 * 64), GG: f32(32 * 64), GB: f32(32 * 64),
    // bilinear taps from the half-resolution glow
    gxi: new Int16Array(W), gxf: f32(W), gyi: new Int16Array(H), gyf: f32(H),
    tn: 0,                                       // the time the next photon arrives
    ev: [],
    hist: new Float64Array(NBIN), hmax: 1,
    sx: new Float64Array(4), tx: new Float64Array(4), sw: new Float64Array(4),
  };
  for (let x = 0; x < W; x++) {
    const h = x / 2 - 0.25, i = floor(h);
    st.gxi[x] = cl(i, 0, 30); st.gxf[x] = cl(h - st.gxi[x], 0, 1);
  }
  for (let y = 0; y < H; y++) {
    const h = y / 2 - 0.25, j = floor(h);
    st.gyi[y] = cl(j, 0, 62); st.gyf[y] = cl(h - st.gyi[y], 0, 1);
  }
  for (let i = 0; i < NEV; i++) st.ev.push({ on: false });
  st.sx.set([32, 32, 32, 32]);
  params.st = st;
}

// ---- the beams --------------------------------------------------------------
const OM = [0.063, 0.047, 0.081, 0.055], PH = [0.5, 2.1, 4.0, 5.3];
function beams(st, rate, d) {
  const n = cl(floor(1.6 + 2.4 * (rate - 12) / 28 + 0.45), 1, 4);
  const a = 1 - exp(-d / 0.6), aw = 1 - exp(-d / 0.5);
  for (let k = 0; k < 4; k++) {
    const base = W * (k + 0.5) / n, amp = 0.1 * W / n;
    if (k < n) st.tx[k] = base + amp * sin(OM[k] * st.t + PH[k]);
    st.sx[k] += (st.tx[k] - st.sx[k]) * a;
    st.sw[k] += ((k < n ? 1 : 0) - st.sw[k]) * aw;
  }
}

// ---- one event --------------------------------------------------------------
function spawn(st, t0) {
  let e = null, oldest = null;
  for (let i = 0; i < NEV; i++) {
    const c = st.ev[i];
    if (!c.on) { e = c; break; }
    if (!oldest || c.t0 < oldest.t0) oldest = c;
  }
  if (!e) e = oldest;
  const eps = st.eps, B = st.bs, ab = abs(B), rate = st.ks[2];
  // the angle: cos theta is drawn flat and kept with the Klein-Nishina weight, which is dsigma/dOmega times sin theta
  let c = 1, P = 1;
  for (let i = 0; i < 300; i++) {
    c = 2 * rnd(st) - 1;
    P = 1 / (1 + eps * (1 - c));
    if (rnd(st) * 2 < P * P * (P + 1 / P - (1 - c * c))) break;
  }
  const sg = rnd(st) < 0.5 ? -1 : 1, s = sqrt(max(0, 1 - c * c));
  const T = eps * (1 - P), Tmax = 2 * eps * eps / (1 + 2 * eps);
  // the beam it falls down
  let tot = 0;
  for (let k = 0; k < 4; k++) tot += st.sw[k];
  let pick = rnd(st) * max(tot, 1e-6), k = 0;
  while (k < 3 && pick > st.sw[k]) { pick -= st.sw[k]; k++; }
  const x0 = cl(st.sx[k] + 0.7 * gs(st), 1, W - 1), y0 = 10 + rnd(st) * 68;
  e.on = true; e.t0 = t0; e.x = x0; e.y = y0; e.tv = t0 + (y0 + 2) / CPH;
  // the photon that leaves, out to the edge of the scene
  const dx = sg * s, dy = c;
  let L = 1e9;
  if (dx > 1e-4) L = min(L, (W - x0) / dx); else if (dx < -1e-4) L = min(L, -x0 / dx);
  if (dy > 1e-4) L = min(L, (SH - y0) / dy); else if (dy < -1e-4) L = min(L, -y0 / dy);
  e.dx = dx; e.dy = dy; e.len = L + 2;
  e.hue = photonHue(P); e.sat = 0.9;
  // how long the ghosts stay: long when few arrive
  e.Tp = cl(1.8 - 0.033 * rate, 0.55, 1.5);
  // the electron: it leaves opposite the photon, and bends by its momentum p and the field
  const pex = -eps * P * dx, pey = eps - eps * P * dy, pm = sqrt(pex * pex + pey * pey);
  e.a0 = atan2(pey, pex);
  let Le = 3 + 13 * Math.pow(min(1, T / 0.9), 0.6);
  let kap = 0;
  if (ab > 0.02) {
    const Rr = max(1.5, 3.3 * pm / ab);
    Le = min(Le, 8 * Rr);
    kap = (B > 0 ? 1 : -1) / Rr;
  }
  e.Le = Le; e.kap = kap; e.ab = ab;
  // a slow electron leaves a short faint track, and a busy source makes many of them
  e.we = (0.45 + 0.55 * min(1, (Le - 3) / 6)) * (1 - 0.4 * cl((rate - 12) / 28, 0, 1));
  e.Te = e.Tp * (0.8 + 0.6 * ab);
  e.end = e.tv + Le / CEL + max(e.Tp, e.Te) + 0.05;
  // the count goes in the spectrum with the detector's blur
  const xb = (Tmax > 1e-9 ? T / Tmax : 0) * EDGE * NBIN;
  for (let i = max(0, floor(xb - 3)); i <= min(NBIN - 1, ceil(xb + 3)); i++) {
    const dd = i + 0.5 - xb;
    st.hist[i] += exp(-dd * dd / (2 * 0.8 * 0.8));
  }
}

// ---- the world: time, knobs, events, spectrum -------------------------------
function step(st, d) {
  const a = 1 - exp(-d / 0.3);
  st.ks[0] = st.k[0];
  st.ks[1] += (st.k[1] - st.ks[1]) * a;
  st.eps = 6 * Math.pow(st.ks[1] / 6, 1.63);
  st.ks[2] += (st.k[2] - st.ks[2]) * a;
  const bt = (st.k[3] < 0 ? -1 : 1) * Math.pow(abs(st.k[3]), 0.6);
  st.bs += (bt - st.bs) * a;
  st.t += d;
  beams(st, st.ks[2], d);
  const dec = exp(-d * 0.693147 / HALF);
  for (let i = 0; i < NBIN; i++) st.hist[i] *= dec;
  while (st.tn <= st.t) {
    spawn(st, st.tn);
    // gaps are 0.4 of the mean fixed plus an exponential for the other 0.6: random, but not as clumped as a pure Poisson stream
    st.tn += (0.4 - 0.6 * log(rnd(st) + 1e-9)) / st.ks[2];
  }
  let m = 0;
  for (let i = 0; i < NBIN; i++) if (st.hist[i] > m) m = st.hist[i];
  st.hmax += (max(m, 1e-3) * 1.1 - st.hmax) * (1 - exp(-d / 3));
  for (let i = 0; i < NEV; i++) if (st.ev[i].on && st.t > st.ev[i].end) st.ev[i].on = false;
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 12, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0.03, 6), cl(kv[2], 12, 40), cl(kv[3], -1, 1)];
  const d = cl(dt || 0, 0, 0.1);
  if (!st.init) {
    st.init = true;
    st.ks = st.k.slice();
    st.eps = 6 * Math.pow(st.ks[1] / 6, 1.63);
    st.bs = (st.k[3] < 0 ? -1 : 1) * Math.pow(abs(st.k[3]), 0.6);
    for (let k = 0; k < 4; k++) st.sw[k] = k < 1 ? 1 : 0;
    beams(st, st.ks[2], 10);
    st.tn = 0.2;
    // the source has been running a while before the first frame
    for (let f = 0; f < PRE * 30; f++) step(st, 1 / 30);
  }
  step(st, d);
}

// ---- drawing ----------------------------------------------------------------
// the glow at the end of the scene fades out, so a ray that reaches the spectrum does not seem to land on it
const fadeY = (y) => 1 - sstep(76, SH - 1, y);
const fade = (a, T) => {
  if (a < 0 || a >= T) return 0;
  const u = 1 - a / T;
  return u * sqrt(u) + 0.75 * exp(-a * 16);
};

function core(st, px, py, wr, wg, wb) {
  const x0 = max(0, floor(px - 2.6)), x1 = min(W - 1, floor(px + 2.6));
  const y0 = max(0, floor(py - 2.6)), y1 = min(SH - 1, floor(py + 2.6));
  for (let y = y0; y <= y1; y++) {
    const dy = y + 0.5 - py, dy2 = dy * dy;
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - px, r2 = dx * dx + dy2;
      if (r2 >= CORE_R2) continue;
      const k = KC[(r2 * KCI) | 0], o = y * W + x;
      st.R[o] += wr * k; st.G[o] += wg * k; st.B[o] += wb * k;
    }
  }
}
function glow(st, px, py, wr, wg, wb) {
  const hx = px / 2 - 0.5, hy = py / 2 - 0.5;
  const i0 = max(0, floor(hx - 3.2)), i1 = min(31, ceil(hx + 3.2));
  const j0 = max(0, floor(hy - 3.2)), j1 = min(46, ceil(hy + 3.2));
  for (let j = j0; j <= j1; j++) {
    const dy = 2 * j + 1 - py, dy2 = dy * dy;
    for (let i = i0; i <= i1; i++) {
      const dx = 2 * i + 1 - px, r2 = dx * dx + dy2;
      if (r2 >= GLOW_R2) continue;
      const k = KG[(r2 * KGI) | 0], o = j * 32 + i;
      st.GR[o] += wr * k; st.GG[o] += wg * k; st.GB[o] += wb * k;
    }
  }
}

// a straight track: the head runs out at speed spd from time ts, and the trail behind it fades over T
let GSC = 1;                                // glow scale, lower as the source gets busier
const DSC = 1.2, DSG = 3.0;
const CW = DSC / (CORE_S * 2.5066), GW = DSG / (GLOW_S * 2.5066);
function ray(st, px, py, dx, dy, len, ts, spd, T, rr, gg, bb, ac, ag, dec) {
  const head = (st.t - ts) * spd;
  if (head <= 0) return;
  const s1 = min(len, head), s0 = max(0, head - spd * T);
  if (s1 <= s0) return;
  const n = ceil((s1 - s0) / DSC);
  for (let i = 0; i < n; i++) {
    const s = s0 + (i + 0.5) * (s1 - s0) / n;
    const qx = px + dx * s, qy = py + dy * s;
    if (qx < -3 || qx > W + 3 || qy < -3) continue;
    const I = fade((head - s) / spd, T) * fadeY(qy) * (1 - dec * min(1, s / 80));
    if (I <= 0.003) continue;
    const wc = CW * ac * I * ((s1 - s0) / n / DSC);
    core(st, qx, qy, rr * wc, gg * wc, bb * wc);
  }
  const m = ceil((s1 - s0) / DSG);
  for (let i = 0; i < m; i++) {
    const s = s0 + (i + 0.5) * (s1 - s0) / m;
    const qx = px + dx * s, qy = py + dy * s;
    if (qx < -6 || qx > W + 6 || qy < -6) continue;
    const I = fade((head - s) / spd, T) * fadeY(qy) * (1 - dec * min(1, s / 80));
    if (I <= 0.003) continue;
    const wg = GW * ag * GSC * min(1, I) * min(1, I) * 1.25 * ((s1 - s0) / m / DSG);
    glow(st, qx, qy, rr * wg, gg * wg, bb * wg);
  }
}

function arc(st, e, T, rr, gg, bb, ac, ag) {
  const head = (st.t - e.tv) * CEL;
  if (head <= 0) return;
  const s1 = min(e.Le, head), s0 = max(0, head - CEL * T);
  if (s1 <= s0) return;
  const a0 = e.a0, k = e.kap, sa = sin(a0), ca = cos(a0);
  const pos = (s) => {
    if (abs(k) < 1e-4) return [e.x + ca * s, e.y + sa * s];
    return [e.x + (sin(a0 + k * s) - sa) / k, e.y - (cos(a0 + k * s) - ca) / k];
  };
  const n = ceil((s1 - s0) / 1.0);
  for (let i = 0; i < n; i++) {
    const s = s0 + (i + 0.5) * (s1 - s0) / n, q = pos(s);
    const I = fade((head - s) / CEL, T) * fadeY(q[1]);
    if (I <= 0.003) continue;
    const wc = (1.0 / (CORE_S * 2.5066)) * ac * I * ((s1 - s0) / n);
    core(st, q[0], q[1], rr * wc, gg * wc, bb * wc);
    if (i % 3 === 0) {
      const wg = (3.0 / (GLOW_S * 2.5066)) * ag * GSC * I * ((s1 - s0) / n);
      glow(st, q[0], q[1], rr * wg, gg * wg, bb * wg);
    }
  }
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const hue = st.ks[0];
  GSC = 1.4 - 0.85 * cl((st.ks[2] - 12) / 28, 0, 1);
  const R = st.R, G = st.G, B = st.B;
  R.fill(0); G.fill(0); B.fill(0);
  st.GR.fill(0); st.GG.fill(0); st.GB.fill(0);
  // the beams, dim until a photon runs down them
  hsv(0.74 + hue, 0.5, 1);
  const bcr = cr, bcg = cg, bcb = cb;
  for (let k = 0; k < 4; k++) {
    if (st.sw[k] < 0.02) continue;
    ray(st, st.sx[k], -2, 0, 1, SH + 2, st.t - 1, 1e6, 10, bcr, bcg, bcb, 0.13 * st.sw[k], 0.07 * st.sw[k], 0);
  }
  for (let i = 0; i < NEV; i++) {
    const e = st.ev[i];
    if (!e.on) continue;
    // the incoming photon
    ray(st, e.x, -2, 0, 1, e.y + 2, e.t0, CPH, min(e.Tp, 0.5), bcr, bcg, bcb, 0.85, 0.12, 0);
    // the scattered photon
    hsv(e.hue + hue, e.sat, 1);
    ray(st, e.x, e.y, e.dx, e.dy, e.len, e.tv, CPH, e.Tp, cr, cg, cb, 0.95, 0.27, 0.8);
    // the flash at the vertex
    const fa = st.t - e.tv;
    if (fa > 0 && fa < 0.5) {
      const f = exp(-fa * 9);
      hsv(0.7 + hue, 0.35, 1);
      core(st, e.x, e.y, cr * 0.9 * f, cg * 0.9 * f, cb * 0.9 * f);
      glow(st, e.x, e.y, cr * 0.7 * f, cg * 0.7 * f, cb * 0.7 * f);
    }
    // the electron, lime, and the spark at the end of its track
    hsv(0.24 + hue, 0.8, 1);
    arc(st, e, e.Te, cr, cg, cb, 0.85 * e.we, (0.1 + 0.16 * e.ab) * e.we);
    const ta = st.t - e.tv - e.Le / CEL;
    if (ta > 0) {
      const I = fade(ta, e.Te) * 0.6 * e.we;
      if (I > 0.004) {
        const s = e.Le, a0 = e.a0, k = e.kap;
        const q = abs(k) < 1e-4 ? [e.x + cos(a0) * s, e.y + sin(a0) * s] : [e.x + (sin(a0 + k * s) - sin(a0)) / k, e.y - (cos(a0 + k * s) - cos(a0)) / k];
        const sz = 0.7 + 0.8 * e.ab;
        hsv(0.2 + hue, 0.55, 1);
        core(st, q[0], q[1], cr * I * 1.2, cg * I * 1.2, cb * I * 1.2);
        glow(st, q[0], q[1], cr * I * 0.5 * sz, cg * I * 0.5 * sz, cb * I * 0.5 * sz);
      }
    }
  }
  // the glow, read back at full resolution
  for (let y = 0; y < SH; y++) {
    const j = st.gyi[y], fy = st.gyf[y];
    for (let x = 0; x < W; x++) {
      const i = st.gxi[x], fx = st.gxf[x], o = j * 32 + i;
      const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
      const p = y * W + x;
      R[p] += st.GR[o] * w00 + st.GR[o + 1] * w10 + st.GR[o + 32] * w01 + st.GR[o + 33] * w11;
      G[p] += st.GG[o] * w00 + st.GG[o + 1] * w10 + st.GG[o + 32] * w01 + st.GG[o + 33] * w11;
      B[p] += st.GB[o] * w00 + st.GB[o + 1] * w10 + st.GB[o + 32] * w01 + st.GB[o + 33] * w11;
    }
  }

  // the spectrum of recoil electrons, with its edge
  const hh = HB - HT + 1;
  for (let b = 0; b < NBIN; b++) {
    const v = cl(st.hist[b] / st.hmax, 0, 1), hf = v * (hh - 2);
    const hu = 0.24 - 0.14 * sstep(0, EDGE * NBIN, b + 0.5) + hue;
    for (let j = 0; j < hh; j++) {
      const over = j - hf + 0.5, cov = cl(-over + 1, 0, 1);
      const up = j / max(hf, 1), cap = sstep(2.6, 0.4, hf - j);
      hsv(hu, 0.85 - 0.25 * cap, 0.62 + 0.15 * up + 0.22 * cap);
      // above the bar its light bleeds up and thins out
      const k = cov > 0 ? cov : over > 0 ? 0.3 * exp(-over / 3.5) : 0;
      if (k < 0.01) { if (over > 14) break; continue; }
      for (let q = 0; q < 2; q++) {
        const p = (HB - j) * W + 2 * b + q;
        R[p] += cr * k; G[p] += cg * k; B[p] += cb * k;
      }
    }
  }
  {
    // the Compton edge: a thin pale tick the full height of the spectrum
    hsv(0.12 + hue, 0.4, 0.62);
    const ex = EDGE * W;
    for (let y = HT - 2; y <= HB; y++)
      for (let x = floor(ex - 2); x <= ceil(ex + 2); x++) {
        const dx = x + 0.5 - ex, k = exp(-dx * dx / (2 * 0.7 * 0.7)), p = y * W + x;
        R[p] += cr * k; G[p] += cg * k; B[p] += cb * k;
      }
  }

  hsv(0.7 + hue, 0.9, 0.06);
  const gr = cr, gg2 = cg, gb = cb;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      let r = R[p] + gr, g = G[p] + gg2, b = B[p] + gb;
      const m = max(r, g, b);
      if (m > 0.5) {
        const k = (0.5 + 0.28 * (1 - exp(-(m - 0.5) / 0.28))) / m;
        r *= k; g *= k; b *= k;
      }
      display.setPixel(x, y, Math.round(255 * r), Math.round(255 * g), Math.round(255 * b));
    }
}
