// ===== Patternflow pattern =====
// Title:   Kelvin Streams
// Family:  electrostatic
// Idea:    Two streams of beads drip down the panel, each through a ring wired to the pool under the other stream, so every bead that lands charges a pool that charges the other ring; the charge builds from nothing and bends the beads aside until they miss, then sparks across and starts again with either sign.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Kelvin's water dropper, William Thomson (Lord Kelvin), 1867; its charge feedback is a Lorenz-type system whose polarity reverses unpredictably.
// Round:   299
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Drip=1..4, Leak=0..1, Reach=-1..1
//
// Knob 1: Hue. Turns the two charge colours round the wheel together, half a wheel apart; at 0 the positive charge is coral and the negative charge azure, on a deep indigo ground.
// Knob 2: Drip. 1 to 4, opening at 2. How fast each nozzle drips, from 3 to 12 beads a second, and with it the gain of the feedback: a faster drip builds the charge sooner and sparks more often.
// Knob 3: Leak. 0 to 1, opening at 0. How fast charge bleeds off the pools and how soon the corona clamps it. At 0 the potential climbs until the beads are thrown wide and a spark jumps; turned up, the charge settles lower and fewer beads are bent to a miss, but the sign still flips.
// Knob 4: Reach. -1 to 1, opening in the middle. The spacing of the two streams and rings, 20 LEDs apart at -1 and 31 at 1, and how hard the beads are bent: narrow and stiff at -1, wide and loose at 1.

const W = 64, H = 128, NPX = W * H;
const { floor, ceil, min, max, abs, exp, sqrt, sin, tanh, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const frac = (v) => v - floor(v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 2;
// One step of an Ornstein-Uhlenbeck wander: relaxes to 0 with time constant tau, stationary spread sd.
const ouStep = (v, d, tau, sd) => {
  const a = exp(-d / tau);
  return v * a + sd * sqrt(1 - a * a) * gauss();
};

// ---- colour ---------------------------------------------------------------
function hsv(h, s, v, out, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  out[o] = (i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p) * 255;
  out[o + 1] = (i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p) * 255;
  out[o + 2] = (i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p) * 255;
}
// A colour on the red-orange-yellow stretch of the wheel reads brown when it is dim, so it is paled there.
function pale(h, s, v, out, o) {
  const c = frac(h), b = c > 0.92 ? sstep(0.92, 0.98, c) : 1 - sstep(0.1, 0.18, c);
  hsv(h, s * (1 - 0.45 * b), min(1, v * (1 + 0.5 * b)), out, o);
}

// ---- the apparatus, in LEDs and seconds ------------------------------------
const NB = 56;              // beads on the panel at most
const NH = 5;               // positions kept for the wake
const SPN = 3, SPP = 12;    // sparks alive at once, points in one
const NSP = 18;             // splashes alive at once
const YN = 3;               // where a bead breaks off its nozzle
const YR = 40;              // the rings
const RX = 8, RY = 3.2;     // half width and half height of a ring
const YW = 117;             // the pool surfaces
const PX = 9.5, PY = 4;     // half width and half height of a pool
const GRAV = 24;            // LEDs a second squared
const SUB = 1 / 60;

const GAM = 0.033;          // volts a bead of charge 1 adds to the pool it lands in
const DTH = 1.0;            // |Va - Vb| scale of the spark
const KC = 40, KP = 26000, KR = 26000, KBB = 17000, EP = 8, ER = 7, EB = 3.2;

function setup(params) {
  params.st = {
    t: 0, init: false, acc: 0, k: [0, 2, 0, 0.06],
    V: [0.03 * gauss(), 0.03 * gauss()], flash: 0, xs: [20, 44],
    n: 0, bx: new Float32Array(NB), by: new Float32Array(NB), bvx: new Float32Array(NB), bvy: new Float32Array(NB),
    bq: new Float32Array(NB), bm: new Float32Array(NB), br: new Float32Array(NB), bs: new Uint8Array(NB),
    bax: new Float32Array(NB), bay: new Float32Array(NB),
    hx: new Float32Array(NB * NH), hy: new Float32Array(NB * NH), hacc: 0,
    tn: [0.3, 0.3 + 0.5 / 4], fm: [0, 0], ic: [0, 0], wa: [0.5 * gauss(), 0.5 * gauss(), 0.5 * gauss()], wp: [6 * Math.random(), 6 * Math.random(), 6 * Math.random()],
    spN: 0, spAge: new Float32Array(SPN), spX: new Float32Array(SPN * SPP), spY: new Float32Array(SPN * SPP), spC: new Uint8Array(SPN), spJ: new Float32Array(SPN),
    sN: 0, sx: new Float32Array(NSP), sy: new Float32Array(NSP), sa: new Float32Array(NSP), sw: new Float32Array(NSP), sk: new Float32Array(NSP),
    fl: new Float32Array(W), hue: -9, col: new Float32Array(32), mc: new Float32Array(3), rowR: new Float32Array(H), rowG: new Float32Array(H), rowB: new Float32Array(H),
    R: new Float32Array(NPX), G: new Float32Array(NPX), B: new Float32Array(NPX),
  };
}

// ---- beads ----------------------------------------------------------------
function dripRate(st) { return 3 * st.k[1]; }
function addBead(st, s) {
  if (st.n >= NB) return;
  const i = st.n++;
  const V = st.V, ring = V[1 - s];
  const q = -1.3 * tanh(ring / 1.3) + 0.035 * gauss();
  const m = 0.8 + 0.55 * Math.random();
  st.bx[i] = st.xs[s] + 0.6 * gauss();
  st.by[i] = YN;
  st.bvx[i] = 1.8 * gauss();
  st.bvy[i] = 38 + 6 * Math.random();
  st.bq[i] = q;
  st.bm[i] = m;
  st.br[i] = 2.2 * pow(m, 0.33) + 0.1 * Math.random();
  st.bs[i] = s;
  for (let h = 0; h < NH; h++) {
    st.hx[i * NH + h] = st.bx[i];
    st.hy[i * NH + h] = st.by[i] - 0.1 * h;
  }
}
function removeBead(st, i) {
  const l = --st.n;
  if (i === l) return;
  st.bx[i] = st.bx[l]; st.by[i] = st.by[l]; st.bvx[i] = st.bvx[l]; st.bvy[i] = st.bvy[l];
  st.bq[i] = st.bq[l]; st.bm[i] = st.bm[l]; st.br[i] = st.br[l]; st.bs[i] = st.bs[l];
  for (let h = 0; h < NH; h++) {
    st.hx[i * NH + h] = st.hx[l * NH + h];
    st.hy[i * NH + h] = st.hy[l * NH + h];
  }
}
function addSplash(st, x, y, q, a, kind) {
  if (st.sN >= NSP) return;
  const i = st.sN++;
  st.sx[i] = x; st.sy[i] = y; st.sa[i] = 0; st.sw[i] = 0.5 + 0.5 * tanh(q / 0.25); st.sk[i] = a * kind;
}

// ---- sparks ---------------------------------------------------------------
function makeSpark(st, i) {
  const xa = st.xs[0] + RX - 1, xb = st.xs[1] - RX + 1;
  const gap = max(1, xb - xa), n = cl(round(gap / 2.6) + 1, 3, SPP - 1);
  const jit = min(3.6, 1.6 + gap * 0.2);
  const y0 = YR + 1 + 2.5 * gauss() * 0.5;
  st.spC[i] = n + 1;
  for (let j = 0; j <= n; j++) {
    const u = j / n;
    st.spX[i * SPP + j] = xa + (xb - xa) * u + (j > 0 && j < n ? 1.3 * gauss() : 0);
    st.spY[i * SPP + j] = y0 + (j > 0 && j < n ? jit * gauss() : 0.6 * gauss());
  }
}
function round(v) { return floor(v + 0.5); }
function spark(st) {
  const V = st.V;
  const al = 0.32 + 0.46 * Math.random();
  const a = V[0], b = V[1];
  V[0] = a + al * (b - a) + 0.02 * gauss();
  V[1] = b + al * (a - b) + 0.02 * gauss();
  if (st.spN < SPN) {
    const i = st.spN++;
    st.spAge[i] = 0;
    st.spJ[i] = 0;
    makeSpark(st, i);
  }
  st.flash = 1;
}

// ---- one physics step -----------------------------------------------------
function simStep(st, d) {
  const k = st.k, V = st.V, xs = st.xs;
  const u3 = cl(k[2], 0, 1), u4 = cl((k[3] + 1) / 2, 0, 1);
  const s = 10 + 5.5 * u4;
  xs[0] = 32 - s;
  xs[1] = 32 + s;
  const r = dripRate(st), g = GAM * r;
  const lam = 0.01 + 0.055 * u3 * u3;
  const kc = 0.9 * g * (1 + 0.8 * u3);
  const bend = 0.7 + 0.9 * u4;
  st.t += d;

  // Air in the room: a slow draft sways both streams, and each nozzle's drip rate wanders on its own.
  const wa = st.wa;
  wa[0] = ouStep(wa[0], d, 9, 1.6);
  wa[1] = ouStep(wa[1], d, 5.5, 1.4);
  wa[2] = ouStep(wa[2], d, 3.5, 1.0);
  // Beads break off the nozzles, a little unevenly.
  for (let sI = 0; sI < 2; sI++) {
    st.fm[sI] = ouStep(st.fm[sI], d, 7, 0.4);
    st.tn[sI] -= d;
    if (st.tn[sI] <= 0) {
      addBead(st, sI);
      st.tn[sI] += (1 / (r * exp(st.fm[sI]))) * (0.78 + 0.44 * Math.random());
    }
  }

  // Forces on every bead.
  const n = st.n, X = st.bx, Y = st.by, VX = st.bvx, VY = st.bvy, Q = st.bq, M = st.bm, AX = st.bax, AY = st.bay, R = st.br;
  for (let i = 0; i < n; i++) {
    const qi = Q[i], xi = X[i], yi = Y[i];
    let fx = 0, fy = GRAV * M[i];
    for (let p = 0; p < 2; p++) {
      // The pool under stream p, charged V[p].
      let dx = xi - xs[p], dy = yi - YW, d2 = dx * dx + dy * dy + EP * EP;
      let f = (KP * bend * qi * V[p]) / (d2 * sqrt(d2));
      fx += f * dx;
      fy += f * dy;
      // The ring round stream p, wired to the other pool.
      dx = xi - xs[p];
      dy = yi - YR;
      d2 = dx * dx + dy * dy + ER * ER;
      f = (KR * bend * qi * V[1 - p]) / (d2 * sqrt(d2));
      fx += f * dx;
      fy += f * dy;
    }
    AX[i] = fx;
    AY[i] = fy;
  }
  // Bead on bead: like charges repel, unlike attract.
  for (let i = 0; i < n; i++) {
    const qi = Q[i], xi = X[i], yi = Y[i];
    for (let j = i + 1; j < n; j++) {
      const dx = xi - X[j], dy = yi - Y[j], d2 = dx * dx + dy * dy + EB * EB;
      if (d2 > 1600) continue;
      const qq = qi * Q[j];
      let f = (KBB * bend * qq * (qq < 0 ? 0.6 : 1)) / (d2 * sqrt(d2));
      const rs = R[i] + R[j] + 0.4, dd2 = dx * dx + dy * dy;
      // a bead is not a point: when two touch they push apart
      if (dd2 < rs * rs) f += (KC * (rs - sqrt(dd2))) / (sqrt(dd2) + 0.3);
      AX[i] += f * dx; AY[i] += f * dy;
      AX[j] -= f * dx; AY[j] -= f * dy;
    }
  }
  // Move.
  for (let i = n - 1; i >= 0; i--) {
    const yy = Y[i];
    let ax = AX[i] / M[i] + wa[0] * sin(0.039 * yy + st.wp[0]) + wa[1] * sin(0.079 * yy + st.wp[1]) + wa[2] * sin(0.14 * yy + st.wp[2]), ay = AY[i] / M[i];
    const am = sqrt(ax * ax + ay * ay);
    if (am > 90) { ax *= 90 / am; ay *= 90 / am; }
    VX[i] += (ax - 0.12 * VX[i]) * d;
    VY[i] += (ay - 0.05 * VY[i]) * d;
    if (VY[i] < 3) VY[i] = 3;
    X[i] += VX[i] * d;
    Y[i] += VY[i] * d;
  }
  // Landings and misses.
  for (let i = st.n - 1; i >= 0; i--) {
    const x = X[i], y = Y[i];
    if (y >= YW) {
      let land = -1;
      for (let p = 0; p < 2; p++) if (abs(x - xs[p]) <= PX) land = p;
      if (land >= 0) {
        V[land] += GAM * Q[i];
        addSplash(st, x, YW, Q[i], 1, 1);
        removeBead(st, i);
      } else if (y >= 125) {
        addSplash(st, x, 124, Q[i], 0.5, 0.6);
        const fx = cl(floor(x), 0, W - 1);
        for (let dx = -3; dx <= 3; dx++) {
          const xx = fx + dx;
          if (xx >= 0 && xx < W) st.fl[xx] += Q[i] * 0.55 * exp(-(dx * dx) / 3.5);
        }
        removeBead(st, i);
      }
    } else if (x < -5 || x > W + 5) {
      removeBead(st, i);
    }
  }
  // The pools: a stray current that wanders on its own, leak, corona and a little noise, so that nothing sits at zero for good.
  for (let p = 0; p < 2; p++) {
    const v = V[p];
    st.ic[p] = ouStep(st.ic[p], d, 10, 0.07);
    V[p] = v + (st.ic[p] - lam * v - kc * v * v * v) * d + 0.014 * sqrt(d) * gauss();
  }
  // A spark jumps when the potential difference is large.
  const D = (abs(V[0] - V[1]) * pow(bend, 0.8)) / DTH;
  if (D > 0.12) {
    const Dm = min(D, 1.8), hz = 0.045 * pow(Dm / 1.0, 8) + 0.007 * pow(bend / 1.18, 3) * (Dm / 0.5) * (Dm / 0.5);
    if (Math.random() < hz * d) spark(st);
  }
  // Wake positions.
  st.hacc += d;
  if (st.hacc >= 0.035) {
    st.hacc -= 0.035;
    for (let i = 0; i < st.n; i++) {
      const o = i * NH;
      for (let h = NH - 1; h > 0; h--) {
        st.hx[o + h] = st.hx[o + h - 1];
        st.hy[o + h] = st.hy[o + h - 1];
      }
      st.hx[o] = X[i];
      st.hy[o] = Y[i];
    }
  }
  // Splashes and sparks age.
  for (let i = st.sN - 1; i >= 0; i--) {
    st.sa[i] += d;
    if (st.sa[i] > 0.7) {
      const l = --st.sN;
      st.sx[i] = st.sx[l]; st.sy[i] = st.sy[l]; st.sa[i] = st.sa[l]; st.sw[i] = st.sw[l]; st.sk[i] = st.sk[l];
    }
  }
  for (let i = st.spN - 1; i >= 0; i--) {
    st.spAge[i] += d;
    st.spJ[i] += d;
    if (st.spJ[i] > 0.05) {
      st.spJ[i] = 0;
      makeSpark(st, i);
    }
    if (st.spAge[i] > 0.2) {
      const l = --st.spN;
      if (i !== l) {
        st.spAge[i] = st.spAge[l]; st.spJ[i] = st.spJ[l]; st.spC[i] = st.spC[l];
        for (let j = 0; j < SPP; j++) { st.spX[i * SPP + j] = st.spX[l * SPP + j]; st.spY[i * SPP + j] = st.spY[l * SPP + j]; }
      }
    }
  }
  st.flash *= exp(-d / 0.18);
  const fk = exp(-d / 30);
  for (let x = 0; x < W; x++) st.fl[x] *= fk;
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 1, 4), cl(kv[2], 0, 1), cl(kv[3], -1, 1)];
  if (!st.init) {
    st.init = true;
    // The panel opens already charged: 60 s of the model before the first frame.
    for (let i = 0; i < 1800; i++) simStep(st, 1 / 30);
    // If the charge is at a low ebb after the minute, carry on until it is not.
    for (let i = 0; i < 900 && abs(st.V[0] - st.V[1]) < 0.4; i++) simStep(st, 1 / 30);
    st.spN = 0;
    st.sN = 0;
    st.flash = 0;
  }
  st.acc += cl(dt || 0, 0, 0.1);
  while (st.acc >= SUB) {
    simStep(st, SUB);
    st.acc -= SUB;
  }
}

// ---- drawing --------------------------------------------------------------
// The charge colours run from azure (negative) through lilac to coral (positive), the short way round the wheel through
// violet and magenta, so a neutral bead or pool is lilac and never a grey-green. st.col: 0 warm, 3 cool, 6 spark halo.
function palette(st, hue) {
  const c = st.col;
  mixc(st, 1, 0);
  c[0] = st.mc[0]; c[1] = st.mc[1]; c[2] = st.mc[2];
  mixc(st, 0, 0);
  c[3] = st.mc[0]; c[4] = st.mc[1]; c[5] = st.mc[2];
  for (let i = 0; i < 3; i++) c[6 + i] = 0.4 * (c[i] + c[3 + i]) + 90;
  const hg = 0.69 + 0.045 * sin(TAU * hue), g = new Float32Array(3);
  hsv(hg, 0.86, 0.24, g, 0);
  for (let y = 0; y < H; y++) {
    const k = 0.78 + 0.42 * (y / (H - 1));
    st.rowR[y] = g[0] * k;
    st.rowG[y] = g[1] * k;
    st.rowB[y] = g[2] * k;
  }
}
const wOf = (v) => 0.5 + 0.5 * tanh(v / 0.1);
const mixc = (st, w, o) => {
  const mc = st.mc;
  pale(st.hue + 0.55 + 0.45 * w, 0.8 - 0.14 * w - 0.2 * w * (1 - w) * 4 * 0.5, 1, mc, 0);
};

function glow(st, cx, cy, rx, ry, r, g, b, a) {
  const { R, G, B } = st;
  const x0 = max(0, floor(cx - rx)), x1 = min(W - 1, ceil(cx + rx)), y0 = max(0, floor(cy - ry)), y1 = min(H - 1, ceil(cy + ry));
  const irx = 1 / rx, iry = 1 / ry;
  for (let y = y0; y <= y1; y++) {
    const dy = (y + 0.5 - cy) * iry, dy2 = dy * dy;
    for (let x = x0; x <= x1; x++) {
      const dx = (x + 0.5 - cx) * irx, t = dx * dx + dy2;
      if (t >= 1) continue;
      const w = (1 - t) * (1 - t) * a, o = y * W + x;
      R[o] += r * w;
      G[o] += g * w;
      B[o] += b * w;
    }
  }
}

// An ellipse seen from a little above. mode 0: soft halo, additive. 1: crisp stroke, laid over, half 0 the far side
// (above the middle), half 1 the near side. 2: thin ripple, additive.
function ellipse(st, cx, cy, rx, ry, r, g, b, a, mode, half) {
  const { R, G, B } = st;
  const pad = mode === 0 ? 6 : 2;
  const x0 = max(0, floor(cx - rx - pad)), x1 = min(W - 1, ceil(cx + rx + pad)), y0 = max(0, floor(cy - ry - pad)), y1 = min(H - 1, ceil(cy + ry + pad));
  const rx2 = rx * rx, ry2 = ry * ry;
  for (let y = y0; y <= y1; y++) {
    const dy = y + 0.5 - cy;
    if (mode === 1 && (half === 0 ? dy > 0.6 : dy <= 0.6)) continue;
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx, e = sqrt((dx * dx) / rx2 + (dy * dy) / ry2);
      let gr = sqrt((dx * dx) / (rx2 * rx2) + (dy * dy) / (ry2 * ry2)) / (e + 1e-6);
      if (gr < 1e-6) gr = 1e-6;
      const dist = (e - 1) / gr, o = y * W + x;
      if (mode === 0) {
        if (dist > 6 || dist < -6) continue;
        const w = a * 0.42 * exp(-(dist * dist) / 5);
        R[o] += r * w;
        G[o] += g * w;
        B[o] += b * w;
      } else if (mode === 1) {
        const cov = cl(1.5 - abs(dist), 0, 1) * a;
        if (cov <= 0) continue;
        const hi = 0.3 * cl(1 - abs(dist) * 1.4, 0, 1);
        R[o] += (r + (255 - r) * hi - R[o]) * cov;
        G[o] += (g + (255 - g) * hi - G[o]) * cov;
        B[o] += (b + (255 - b) * hi - B[o]) * cov;
      } else {
        const cov = cl(1.3 - abs(dist), 0, 1) * a;
        if (cov <= 0) continue;
        R[o] += r * cov;
        G[o] += g * cov;
        B[o] += b * cov;
      }
    }
  }
}

function poolBody(st, cx, cy, rx, ry, r, g, b, k) {
  const { R, G, B } = st;
  const x0 = max(0, floor(cx - rx - 1)), x1 = min(W - 1, ceil(cx + rx + 1)), y0 = max(0, floor(cy - ry - 1)), y1 = min(H - 1, ceil(cy + ry + 1));
  for (let y = y0; y <= y1; y++) {
    const dy = (y + 0.5 - cy) / ry;
    for (let x = x0; x <= x1; x++) {
      const dx = (x + 0.5 - cx) / rx, e = sqrt(dx * dx + dy * dy), cov = cl((1 - e) * 3.4, 0, 1);
      if (cov <= 0) continue;
      const o = y * W + x;
      const sh = k * (0.72 + 0.28 * (dy < 0 ? 1 : 1 - 0.5 * dy)), rim = exp(-(((e - 0.86) / 0.11) ** 2)) * (dy < 0.3 ? 0.55 : 0.2);
      R[o] += (r * sh + (255 - r * sh) * rim - R[o]) * cov;
      G[o] += (g * sh + (255 - g * sh) * rim - G[o]) * cov;
      B[o] += (b * sh + (255 - b * sh) * rim - B[o]) * cov;
    }
  }
}

let segT = 0;
function segDist(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay, wx = px - ax, wy = py - ay, l2 = vx * vx + vy * vy;
  segT = l2 > 1e-9 ? cl((wx * vx + wy * vy) / l2, 0, 1) : 0;
  const qx = wx - segT * vx, qy = wy - segT * vy;
  return sqrt(qx * qx + qy * qy);
}

function paintBeads(st) {
  const { R, G, B, bx, by, br, bq, hx, hy, n, mc } = st;
  for (let i = 0; i < n; i++) {
    const cx = bx[i], cy = by[i], r = br[i], o0 = i * NH;
    mixc(st, wOf(bq[i]), 0);
    const mr = mc[0], mg = mc[1], mb = mc[2];
    let minx = cx, maxx = cx, miny = cy, maxy = cy;
    for (let h = 0; h < NH; h++) {
      const x = hx[o0 + h], y = hy[o0 + h];
      if (x < minx) minx = x;
      if (x > maxx) maxx = x;
      if (y < miny) miny = y;
      if (y > maxy) maxy = y;
    }
    const x0 = max(0, floor(minx - r - 3)), x1 = min(W - 1, ceil(maxx + r + 3)), y0 = max(0, floor(miny - r - 3)), y1 = min(H - 1, ceil(maxy + r + 3));
    for (let y = y0; y <= y1; y++) {
      const py = y + 0.5;
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5, dx = px - cx, dy = py - cy, d0 = sqrt(dx * dx + dy * dy), o = y * W + x;
        // The wake: a stroke that tapers and fades back along the path.
        let wk = 0, ax = cx, ay = cy;
        for (let h = 0; h < NH; h++) {
          const qx = hx[o0 + h], qy = hy[o0 + h];
          const sd = segDist(px, py, ax, ay, qx, qy), sp = (h + segT) / NH;
          const c = cl(r * (0.92 - 0.55 * sp) + 0.5 - sd, 0, 1) * 0.85 * (1 - sp) * (1 - sp);
          if (c > wk) wk = c;
          ax = qx;
          ay = qy;
        }
        if (d0 > r + 3.2 && wk <= 0.003) continue;
        const halo = d0 > r ? 0.45 * exp(-((d0 - r) * (d0 - r)) / 3.4) : 0.45;
        const add = halo + wk;
        R[o] += mr * add;
        G[o] += mg * add;
        B[o] += mb * add;
        const cov = cl(r + 0.5 - d0, 0, 1);
        if (cov > 0) {
          const hl = 0.28 * exp(-((px - cx + 0.35 * r) ** 2 + (py - cy + 0.35 * r) ** 2) / (0.45 * r * r));
          const u = d0 / r, k = 1 - 0.16 * u * u;
          R[o] += (mr * k + (255 - mr) * hl - R[o]) * cov;
          G[o] += (mg * k + (255 - mg) * hl - G[o]) * cov;
          B[o] += (mb * k + (255 - mb) * hl - B[o]) * cov;
        }
      }
    }
  }
}

function paintSparks(st) {
  const { R, G, B, col: c } = st;
  for (let i = 0; i < st.spN; i++) {
    const f = st.spAge[i] / 0.2, amp = pow(max(0, 1 - f), 0.6) * (0.78 + 0.22 * (floor(st.spAge[i] / 0.05) % 2));
    const o0 = i * SPP, n = st.spC[i];
    for (let j = 0; j + 1 < n; j++) {
      const ax = st.spX[o0 + j], ay = st.spY[o0 + j], bx = st.spX[o0 + j + 1], by = st.spY[o0 + j + 1];
      const x0 = max(0, floor(min(ax, bx) - 5)), x1 = min(W - 1, ceil(max(ax, bx) + 5)), y0 = max(0, floor(min(ay, by) - 5)), y1 = min(H - 1, ceil(max(ay, by) + 5));
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const d = segDist(x + 0.5, y + 0.5, ax, ay, bx, by), o = y * W + x;
          const hl = 0.4 * exp(-(d * d) / 4.5) * amp, core = cl(1.35 - d, 0, 1) * amp;
          R[o] += c[6] * hl;
          G[o] += c[7] * hl;
          B[o] += c[8] * hl;
          if (core > 0) {
            R[o] += (255 - R[o]) * core;
            G[o] += (250 - G[o]) * core;
            B[o] += (255 - B[o]) * core;
          }
        }
    }
  }
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const hue = st.k[0];
  if (abs(hue - st.hue) > 1e-4) {
    st.hue = hue;
    palette(st, hue);
  }
  const { R, G, B, V, xs, mc } = st;
  for (let o = 0, y = 0; y < H; y++) {
    const rr = st.rowR[y], gg = st.rowG[y], bb = st.rowB[y];
    for (let x = 0; x < W; x++, o++) {
      R[o] = rr;
      G[o] = gg;
      B[o] = bb;
    }
  }
  const fl = st.flash;
  // glows round the pools and the rings
  for (let p = 0; p < 2; p++) {
    const v = V[p], vr = V[1 - p];
    mixc(st, wOf(v), 0);
    glow(st, xs[p], YW - 3, 24, 16, mc[0], mc[1], mc[2], 0.5 * tanh(abs(v) / 0.5) * (1 + 0.5 * fl) + 0.03);
    mixc(st, wOf(vr), 0);
    glow(st, xs[p], YR, 16, 10, mc[0], mc[1], mc[2], 0.2 * tanh(abs(vr) / 0.5) * (1 + 0.7 * fl) + 0.02);
  }
  // Charge that beads left on the floor where they missed, and that fades over half a minute.
  for (let x = 0; x < W; x++) {
    const f = st.fl[x], a = 0.3 * tanh(abs(f) / 0.7);
    if (a < 0.01) continue;
    mixc(st, wOf(f), 0);
    for (let y = 118; y < H; y++) {
      const wy = (y - 117) / 10, w = a * wy * wy, o = y * W + x;
      R[o] += mc[0] * w;
      G[o] += mc[1] * w;
      B[o] += mc[2] * w;
    }
  }
  for (let p = 0; p < 2; p++) {
    const v = V[p], ch = tanh(abs(v) / 0.5);
    mixc(st, wOf(v), 0);
    // a pool with no charge is a muted lilac; the charge brings its colour and its light
    const m = 0.5 * (1 - ch);
    poolBody(st, xs[p], YW + 0.5, PX, PY, mc[0] + (150 - mc[0]) * m, mc[1] + (130 - mc[1]) * m, mc[2] + (200 - mc[2]) * m, 0.62 + 0.38 * ch);
  }
  for (let p = 0; p < 2; p++) {
    const vr = V[1 - p];
    mixc(st, wOf(vr), 0);
    const b = 0.38 + 0.62 * tanh(abs(vr) / 0.5);
    ellipse(st, xs[p], YR, RX, RY, mc[0], mc[1], mc[2], b, 0, 0);
    ellipse(st, xs[p], YR, RX, RY, mc[0], mc[1], mc[2], min(1, b), 1, 0);
  }
  for (let i = 0; i < st.sN; i++) {
    const a = st.sa[i] / 0.7, rx = 2 + 10 * pow(a, 0.6), amp = st.sk[i] * (1 - a) * (1 - a) * 0.9;
    mixc(st, st.sw[i], 0);
    ellipse(st, st.sx[i], st.sy[i], rx, rx * 0.36, mc[0], mc[1], mc[2], amp, 2, 0);
  }
  paintBeads(st);
  for (let p = 0; p < 2; p++) {
    const vr = V[1 - p];
    mixc(st, wOf(vr), 0);
    const b = 0.38 + 0.62 * tanh(abs(vr) / 0.5);
    ellipse(st, xs[p], YR, RX, RY, mc[0], mc[1], mc[2], min(1, b) * 0.95, 1, 1);
  }
  paintSparks(st);
  for (let o = 0, y = 0; y < H; y++)
    for (let x = 0; x < W; x++, o++) display.setPixel(x, y, floor(min(255, R[o])), floor(min(255, G[o])), floor(min(255, B[o])));
}
