// ===== Patternflow pattern =====
// Title:   Wave Pinning
// Family:  wavepinning
// Idea:    DRAFT
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: DRAFT
// Round:   321
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Mass=0..3.6, Stimulus=-1..1, Noise=-1..1
//
// Knob 1: DRAFT
// Knob 2: DRAFT
// Knob 3: DRAFT
// Knob 4: DRAFT

const W = 64;
const H = 128;
const { floor, abs, exp, sin, cos, sqrt, atan2, tanh, log, PI, min, max } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (v) => { v = v < 0 ? 0 : v > 1 ? 1 : v; return v * v * (3 - 2 * v); };

// ---- the model: a(theta) active and b(theta) inactive on a ring of N points -----------------
const N = 96;
const LEN = 10;                 // membrane length, dimensionless, as in the paper
const DX = LEN / N;
const DT = 0.03;                // model time per sub-step
const RATE = 4.5;               // model time units per second on the panel
const KSAT = 1;                 // K^2 in the feedback a^2 / (K^2 + a^2)
const DELTA = 1;                // inactivation rate
const NM = 5;                   // angular modes of the reaction noise

// the three cells: centre, radius, and each its own constants
const CELLS = [
  { cx: 31, cy: 20, r0: 14.0, Da: 0.100, Db: 10, k0: 0.067, gam: 1.00, off: 0.00 },
  { cx: 34, cy: 64, r0: 15.4, Da: 0.115, Db: 7, k0: 0.075, gam: 0.97, off: 0.06 },
  { cx: 31, cy: 108, r0: 14.4, Da: 0.090, Db: 14, k0: 0.060, gam: 1.03, off: -0.05 },
];

// ---- the chemoattractant: three sources that wander and now and then move to a new place ---
const NS = 3;
const ELL = 20;                 // width of a source, LED
const KAPPA = 1.6;              // how steeply a relative difference across the cell becomes a signal

// ---- colour (the open state, before the hue knob turns it) -----------------------------------
const GROUND_A = [24, 28, 40];
const GROUND_B = [30, 27, 42];
const CYT_LO = [40, 50, 72];
const CYT_HI = [62, 76, 106];
const MEM = [
  [0.00, 44, 100, 112],
  [0.35, 70, 128, 156],
  [0.70, 150, 150, 208],
  [1.00, 228, 216, 246],
];
const ORCHID = [162, 90, 174];
const GLOW = [150, 126, 196];
const HAZE = [108, 84, 150];
const CAP = 196;

const ARC = 1.2;                // the hue knob turns the colours through 69 degrees, from ice-blue and orchid towards violet and rose
let m00 = 1, m01 = 0, m02 = 0, m10 = 0, m11 = 1, m12 = 0, m20 = 0, m21 = 0, m22 = 1;
function setHue(h) {
  const ang = -ARC * h;
  const c = cos(ang), s = sin(ang);
  const a = 0.299, b = 0.587, d = 0.114;
  const i0 = 0.596, i1 = -0.274, i2 = -0.322, q0 = 0.211, q1 = -0.523, q2 = 0.312;
  const ri0 = c * i0 - s * q0, ri1 = c * i1 - s * q1, ri2 = c * i2 - s * q2;
  const rq0 = s * i0 + c * q0, rq1 = s * i1 + c * q1, rq2 = s * i2 + c * q2;
  m00 = a + 0.956 * ri0 + 0.621 * rq0; m01 = b + 0.956 * ri1 + 0.621 * rq1; m02 = d + 0.956 * ri2 + 0.621 * rq2;
  m10 = a - 0.272 * ri0 - 0.647 * rq0; m11 = b - 0.272 * ri1 - 0.647 * rq1; m12 = d - 0.272 * ri2 - 0.647 * rq2;
  m20 = a - 1.106 * ri0 + 1.703 * rq0; m21 = b - 1.106 * ri1 + 1.703 * rq1; m22 = d - 1.106 * ri2 + 1.703 * rq2;
}

const rnd = () => Math.random();
const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.7320508;

function knobSet(kv) {
  const k2 = cl(isFinite(kv[1]) ? kv[1] : 2, 0, 3.6);
  const k3 = cl(isFinite(kv[2]) ? kv[2] : 0, -1, 1);
  const k4 = cl(isFinite(kv[3]) ? kv[3] : 0.06, -1, 1);
  const n = (k4 + 1) / 2;
  return {
    hue: cl(+kv[0] || 0, 0, 1),
    mass: 2.0 + 0.225 * k2,
    stim: 0.1 * Math.pow(6, k3),
    sk: (k3 + 1) / 2,
    noise: n,
    kickRate: 0.07 + 0.5 * Math.pow(n, 1.3),
    nzAmp: 0.02 + 0.2 * n * n,
  };
}

// ---- one cell ----------------------------------------------------------------------------
function makeCell(p, i) {
  const c = {
    p, i,
    a: new Float64Array(N), b: new Float64Array(N),
    t1: new Float64Array(N), t2: new Float64Array(N),
    gm: new Float64Array(N), u: new Float64Array(N), nz: new Float64Array(N),
    mc: new Float64Array(NM * 2), mph: new Float64Array(NM * 2),
    an: new Float64Array(N), rr: new Float64Array(N), tmp: new Float64Array(N),
    kt: 0.5 + rnd() * 2,
    ph1: rnd() * TAU, ph2: rnd() * TAU, ph3: rnd() * TAU,
    bmean: 1.8,
  };
  // the implicit solve of b: (1 + 2r) x_i - r x_(i-1) - r x_(i+1) = d_i on a ring, by Sherman-Morrison
  const r = p.Db * DT / (DX * DX);
  const diag = 1 + 2 * r, off = -r, gam = -diag;
  c.so = off; c.sg = gam;
  c.cpr = new Float64Array(N); c.minv = new Float64Array(N); c.z = new Float64Array(N);
  let m = diag - gam;
  c.minv[0] = 1 / m; c.cpr[0] = off / m; c.z[0] = gam / m;
  for (let k = 1; k < N; k++) {
    const bi = k === N - 1 ? diag - off * off / gam : diag;
    m = bi - off * c.cpr[k - 1];
    c.minv[k] = 1 / m; c.cpr[k] = off / m;
    c.z[k] = ((k === N - 1 ? off : 0) - off * c.z[k - 1]) / m;
  }
  for (let k = N - 2; k >= 0; k--) c.z[k] -= c.cpr[k] * c.z[k + 1];
  c.den = 1 + c.z[0] + off * c.z[N - 1] / gam;
  return c;
}

function solveB(c, d, x) {
  const { cpr, minv, z } = c;
  const off = c.so, gam = c.sg;
  x[0] = d[0] * minv[0];
  for (let k = 1; k < N; k++) x[k] = (d[k] - off * x[k - 1]) * minv[k];
  for (let k = N - 2; k >= 0; k--) x[k] -= cpr[k] * x[k + 1];
  const f = (x[0] + off * x[N - 1] / gam) / c.den;
  let sx = 0, sd = 0;
  for (let k = 0; k < N; k++) { x[k] -= f * z[k]; sx += x[k]; sd += d[k]; }
  const fix = (sx - sd) / N;           // the solve conserves the sum; this removes its rounding
  for (let k = 0; k < N; k++) x[k] -= fix;
}

function cellStep(c) {
  const { a, b, t1, t2, gm, p } = c;
  const ra = p.Da * DT / (DX * DX);
  const k0 = p.k0;
  for (let j = 0; j < N; j++) {
    const aj = a[j];
    const f = b[j] * (k0 + gm[j] * aj * aj / (KSAT + aj * aj)) - DELTA * aj;
    const jm = j === 0 ? N - 1 : j - 1, jp = j === N - 1 ? 0 : j + 1;
    t1[j] = aj + ra * (a[jm] - 2 * aj + a[jp]) + DT * f;
    t2[j] = b[j] - DT * f;
  }
  for (let j = 0; j < N; j++) a[j] = t1[j];
  solveB(c, t2, b);
}

function totalOf(c) {
  let s = 0;
  for (let j = 0; j < N; j++) s += c.a[j] + c.b[j];
  return s / N;
}

// move the mean of a + b to target by changing the cytoplasm, and the membrane if the cytoplasm would run dry
function setMass(c, target) {
  const d = target - totalOf(c);
  if (d === 0) return;
  if (d > 0) { for (let j = 0; j < N; j++) c.b[j] += d; return; }
  let sb = 0;
  for (let j = 0; j < N; j++) sb += c.b[j];
  sb /= N;
  const take = min(-d, max(0, sb - 0.05));
  for (let j = 0; j < N; j++) c.b[j] -= take;
  const rest = -d - take;
  if (rest > 0) {
    let sa = 0;
    for (let j = 0; j < N; j++) sa += c.a[j];
    sa /= N;
    const k = sa > 1e-9 ? max(0, (sa - rest) / sa) : 0;
    for (let j = 0; j < N; j++) c.a[j] *= k;
    // what the scaling did not take sits in the cytoplasm so the sum is exact
    const d2 = target - totalOf(c);
    for (let j = 0; j < N; j++) c.b[j] += d2;
  }
}

// a conversion of b into a, a bump about angle th: the event that seeds a patch
function kick(c, th, amp, w) {
  for (let j = 0; j < N; j++) {
    let d = j / N * TAU - th;
    d = atan2(sin(d), cos(d));
    const q = amp * exp(-d * d / (2 * w * w));
    const add = min(c.b[j] * 0.92, q);
    c.a[j] += add; c.b[j] -= add;
  }
}

// ---- state ---------------------------------------------------------------------------------
function initState(kv) {
  const kn = knobSet(kv);
  const st = { t: 0, acc: 0, kn, cells: [], msm: kn.mass, src: [] };
  for (let i = 0; i < CELLS.length; i++) {
    const c = makeCell(CELLS[i], i);
    const m = kn.mass + CELLS[i].off;
    for (let j = 0; j < N; j++) { c.a[j] = 0.15 + 0.01 * rnd(); c.b[j] = m - c.a[j]; }
    st.cells.push(c);
  }
  const base = [[32, 40], [32, 92], [32, 64]];
  for (let k = 0; k < NS; k++) {
    st.src.push({
      bx: base[k][0], by: base[k][1],
      ax: 22 + 12 * rnd(), ay: 26 + 22 * rnd(),
      w1: 0.05 + 0.05 * rnd(), w2: 0.04 + 0.05 * rnd(), w3: 0.071 + 0.05 * rnd(), w4: 0.061 + 0.04 * rnd(),
      p1: rnd() * TAU, p2: rnd() * TAU, p3: rnd() * TAU, p4: rnd() * TAU,
      x: 0, y: 0, wt: 1, state: 0, ft: 0, jt: 6 + rnd() * 18,
    });
  }
  st.bg = new Float32Array(17 * 33 * 2);
  st.buf = new Float32Array(W * H * 3);
  return st;
}

function moveSources(st, dt) {
  const t = st.t;
  for (let k = 0; k < NS; k++) {
    const s = st.src[k];
    s.x = s.bx + s.ax * sin(s.w1 * t + s.p1) + 0.5 * s.ax * sin(s.w3 * t + s.p3);
    s.y = s.by + s.ay * sin(s.w2 * t + s.p2) + 0.5 * s.ay * sin(s.w4 * t + s.p4);
    s.jt -= dt;
    if (s.state === 0 && s.jt <= 0) { s.state = 1; s.ft = 1; }
    else if (s.state === 1) {
      s.ft -= dt / 1.4;
      if (s.ft <= 0) {
        s.state = 2; s.ft = 0;
        s.bx = -10 + 84 * rnd(); s.by = -10 + 148 * rnd();
      }
    } else if (s.state === 2) {
      s.ft += dt / 1.4;
      if (s.ft >= 1) { s.state = 0; s.ft = 1; s.jt = 10 + rnd() * 22; }
    }
    s.wt = s.state === 0 ? 1 : sstep(s.ft);
  }
}

function concentration(st, x, y) {
  let c = 0;
  for (let k = 0; k < NS; k++) {
    const s = st.src[k];
    const dx = x - s.x, dy = y - s.y;
    c += s.wt / (1 + (dx * dx + dy * dy) / (ELL * ELL));
  }
  return c;
}

function advance(st, dt) {
  const kn = st.kn;
  st.t += dt;
  moveSources(st, dt);
  st.msm += (kn.mass - st.msm) * (1 - exp(-dt / 1.2));
  if (abs(kn.mass - st.msm) < 1e-9) st.msm = kn.mass;
  const nsteps = (() => { st.acc += dt * RATE; const n = floor(st.acc / DT); st.acc -= n * DT; return n; })();
  const o = exp(-dt / 1.6), os = sqrt(1 - o * o);
  for (let ci = 0; ci < st.cells.length; ci++) {
    const c = st.cells[ci], p = c.p;
    // the signal: the chemoattractant where each membrane point sits, against its mean over the membrane
    let cs = 0;
    const cj = c.tmp;
    for (let j = 0; j < N; j++) {
      const th = j / N * TAU;
      cj[j] = concentration(st, p.cx + p.r0 * cos(th), p.cy + p.r0 * sin(th));
      cs += cj[j];
    }
    cs /= N;
    for (let j = 0; j < N; j++) c.u[j] = tanh(KAPPA * (cj[j] - cs) / (cs + 1e-9));
    // reaction noise: a few angular modes that each wander on their own
    const nm = kn.nzAmp;
    for (let k = 0; k < NM * 2; k++) c.mc[k] = c.mc[k] * o + os * gauss();
    for (let j = 0; j < N; j++) {
      const th = j / N * TAU;
      let v = 0;
      for (let k = 0; k < NM; k++) v += (c.mc[2 * k] * cos((k + 1) * th) + c.mc[2 * k + 1] * sin((k + 1) * th)) / sqrt(k + 1);
      c.nz[j] = nm * v * 0.55;
    }
    for (let j = 0; j < N; j++) c.gm[j] = p.gam * max(0.2, 1 + kn.stim * c.u[j] + c.nz[j]);
    // seeds
    c.kt -= dt;
    if (c.kt <= 0) {
      c.kt = -log(1 - rnd()) / kn.kickRate;
      kick(c, rnd() * TAU, 0.9 + 0.5 * rnd(), 0.22 + 0.5 * rnd());
    }
    setMass(c, st.msm + p.off);
    for (let s = 0; s < nsteps; s++) cellStep(c);
  }
}

export function setup(params) {
  params.st = null;
}

const PREROLL = 26;
export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  let st = params.st;
  if (!st) {
    st = params.st = initState(kv);
    for (let i = 0; i < PREROLL * 10; i++) advance(st, 0.1);
  }
  st.kn = knobSet(kv);
  const d = cl(dt || 0, 0, 0.1);
  if (d > 0) advance(st, d);
}

// ---- painting ---------------------------------------------------------------------------
function ramp(stops, x, out) {
  let k = 0;
  while (k < stops.length - 2 && x > stops[k + 1][0]) k++;
  const a = stops[k], b = stops[k + 1];
  const u = cl((x - a[0]) / (b[0] - a[0]), 0, 1);
  out[0] = a[1] + (b[1] - a[1]) * u;
  out[1] = a[2] + (b[2] - a[2]) * u;
  out[2] = a[3] + (b[3] - a[3]) * u;
}

const memc = [0, 0, 0];

function paintBackdrop(st) {
  const buf = st.buf, bg = st.bg, t = st.t;
  const sk = st.kn.sk;
  const hz = 0.3 + 0.7 * sk;
  // texture and chemoattractant on a 4 LED grid
  for (let gy = 0; gy <= 32; gy++) {
    for (let gx = 0; gx <= 16; gx++) {
      const x = gx * 4, y = gy * 4;
      const tex = 0.5 * sin(0.093 * x + 0.041 * y + 0.21 * t) + 0.35 * sin(0.052 * x - 0.087 * y + 0.17 * t + 1.3) + 0.25 * sin(0.031 * x + 0.12 * y - 0.13 * t + 2.1);
      const c = concentration(st, x, y);
      const k = (gy * 17 + gx) * 2;
      bg[k] = tex;
      bg[k + 1] = c / (c + 0.5);
    }
  }
  for (let y = 0; y < H; y++) {
    const fy = (y + 0.5) / 4, gy = min(31, floor(fy)), ty = fy - gy;
    const vg = y / (H - 1);
    const r0 = GROUND_A[0] + (GROUND_B[0] - GROUND_A[0]) * vg;
    const g0 = GROUND_A[1] + (GROUND_B[1] - GROUND_A[1]) * vg;
    const b0 = GROUND_A[2] + (GROUND_B[2] - GROUND_A[2]) * vg;
    for (let x = 0; x < W; x++) {
      const fx = (x + 0.5) / 4, gx = min(15, floor(fx)), tx = fx - gx;
      const k00 = (gy * 17 + gx) * 2, k10 = k00 + 2, k01 = k00 + 34, k11 = k01 + 2;
      const tex = (bg[k00] * (1 - tx) + bg[k10] * tx) * (1 - ty) + (bg[k01] * (1 - tx) + bg[k11] * tx) * ty;
      const cz = (bg[k00 + 1] * (1 - tx) + bg[k10 + 1] * tx) * (1 - ty) + (bg[k01 + 1] * (1 - tx) + bg[k11 + 1] * tx) * ty;
      const i = (y * W + x) * 3;
      const tx2 = tex * 3.2, hh = cz * 0.8 * hz;
      buf[i] = r0 + tx2 + HAZE[0] * hh;
      buf[i + 1] = g0 + tx2 + HAZE[1] * hh;
      buf[i + 2] = b0 + tx2 * 1.3 + HAZE[2] * hh;
    }
  }
}

function paintCell(st, c) {
  const buf = st.buf, p = c.p, t = st.t;
  const { a, b, an, rr } = c;
  let bm = 0;
  for (let j = 0; j < N; j++) bm += b[j];
  bm /= N;
  c.bmean = bm;
  const breath = 0.04 * sin(0.9 * t + c.ph1);
  let rmax = 0;
  for (let j = 0; j < N; j++) an[j] = cl((a[j] - 0.16) / 0.92, 0, 1.15);
  // radius: a little breathing, two slow modes, and a bulge where a is high
  const sm = c.tmp;
  for (let j = 0; j < N; j++) sm[j] = an[j];
  for (let pass = 0; pass < 3; pass++) {
    for (let j = 0; j < N; j++) {
      const jm = j === 0 ? N - 1 : j - 1, jp = j === N - 1 ? 0 : j + 1;
      c.t1[j] = 0.25 * sm[jm] + 0.5 * sm[j] + 0.25 * sm[jp];
    }
    for (let j = 0; j < N; j++) sm[j] = c.t1[j];
  }
  for (let j = 0; j < N; j++) {
    const th = j / N * TAU;
    const r = p.r0 * (1 + breath + 0.026 * cos(2 * th - 0.37 * t + c.ph2) + 0.02 * cos(3 * th + 0.23 * t + c.ph3) + 0.11 * min(1, sm[j]));
    rr[j] = r;
    if (r > rmax) rmax = r;
  }
  const reach = rmax + 11;
  const x0 = max(0, floor(p.cx - reach)), x1 = min(W - 1, floor(p.cx + reach));
  const y0 = max(0, floor(p.cy - reach)), y1 = min(H - 1, floor(p.cy + reach));
  const NK = N / TAU;
  for (let y = y0; y <= y1; y++) {
    const dy = y + 0.5 - p.cy;
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - p.cx;
      const r = sqrt(dx * dx + dy * dy);
      let th = atan2(dy, dx);
      if (th < 0) th += TAU;
      const uu = th * NK;
      let j0 = floor(uu);
      const fr = uu - j0;
      if (j0 >= N) j0 = 0;
      const j1 = j0 === N - 1 ? 0 : j0 + 1;
      const R = rr[j0] * (1 - fr) + rr[j1] * fr;
      const d = r - R;
      if (d > 11) continue;
      const aN = an[j0] * (1 - fr) + an[j1] * fr;
      const i = (y * W + x) * 3;
      if (d > 0) {
        // outside: a faint orchid halo round the patch
        const hh = aN * aN * exp(-d / 4.2) * 0.55;
        buf[i] += ORCHID[0] * hh; buf[i + 1] += ORCHID[1] * hh; buf[i + 2] += ORCHID[2] * hh;
      }
      const hw = 1.45 + 0.75 * min(1, aN);
      const cov = cl(hw + 0.5 - abs(d), 0, 1);
      // inside: the cytoplasm, shaded by the inactive pool b
      let cr = 0, cg = 0, cb = 0, ca = 0;
      if (d < 0.5) {
        const bj = b[j0] * (1 - fr) + b[j1] * fr;
        const near = cl(r / p.r0, 0, 1);
        const tone = cl(0.35 + (bm - 1.3) * 0.55 + (bj - bm) * 6 * near, 0, 1);
        const lit = 0.8 + 0.2 * near * near;
        cr = (CYT_LO[0] + (CYT_HI[0] - CYT_LO[0]) * tone) * lit;
        cg = (CYT_LO[1] + (CYT_HI[1] - CYT_LO[1]) * tone) * lit;
        cb = (CYT_LO[2] + (CYT_HI[2] - CYT_LO[2]) * tone) * lit;
        const gl = aN * aN * exp(d / 3) * 0.3;
        cr += GLOW[0] * gl; cg += GLOW[1] * gl; cb += GLOW[2] * gl;
        ca = d < -0.5 ? 1 : 0.5 - d;
      }
      if (ca > 0) {
        buf[i] = buf[i] * (1 - ca) + cr * ca;
        buf[i + 1] = buf[i + 1] * (1 - ca) + cg * ca;
        buf[i + 2] = buf[i + 2] * (1 - ca) + cb * ca;
      }
      if (cov > 0) {
        ramp(MEM, aN, memc);
        buf[i] = buf[i] * (1 - cov) + memc[0] * cov;
        buf[i + 1] = buf[i + 1] * (1 - cov) + memc[1] * cov;
        buf[i + 2] = buf[i + 2] * (1 - cov) + memc[2] * cov;
      }
    }
  }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  const buf = st.buf;
  paintBackdrop(st);
  for (let i = 0; i < st.cells.length; i++) paintCell(st, st.cells[i]);
  setHue(st.kn.hue);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      const r0 = buf[i], g0 = buf[i + 1], b0 = buf[i + 2];
      let r = m00 * r0 + m01 * g0 + m02 * b0;
      let g = m10 * r0 + m11 * g0 + m12 * b0;
      let b = m20 * r0 + m21 * g0 + m22 * b0;
      const mx = r > g ? (r > b ? r : b) : (g > b ? g : b);
      if (mx > CAP) { const k = CAP / mx; r *= k; g *= k; b *= k; }
      display.setPixel(x, y, r < 0 ? 0 : (r + 0.5) | 0, g < 0 ? 0 : (g + 0.5) | 0, b < 0 ? 0 : (b + 0.5) | 0);
    }
  }
}
