// ===== Patternflow pattern =====
// Title:   Drum Record
// Family:  drumrecord
// Idea:    A synthetic seismometer writes one unbroken trace line by line on a slowly advancing drum page, so that a quiet wobble of ocean noise is broken at random by small, middling and clipped earthquakes, each a first small P arrival, a stronger S wave some columns later and a long dispersive ring of surface waves, and the ink runs from cool white-cyan through amber to hot pink-white as the trace grows.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the drum seismogram of a station with a pen (drum recorders, first half of the twentieth century on, from memory)
// Round:   320
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Gain=0.4..4, Pace=-1..1, Storm=0..1
//
// Knob 1: placeholder.
// Knob 2: placeholder.
// Knob 3: placeholder.
// Knob 4: placeholder.

const W = 64, H = 128;
const { floor, ceil, abs, exp, sin, cos, sqrt, pow, log, log10, max, min, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);

const COLS = 64;                 // columns of time in a lane
const LANE_H = 4;                // LED rows in a lane
const LANES = 32;                // lanes on the page
const BUF = 36;                  // lanes kept: the page, and what the ring and glow of its top lanes reach
const SPC = 24;                  // signal samples in a column
const LANE_SEC = 900;            // record seconds in a lane
const DTS = LANE_SEC / COLS / SPC;   // record seconds between samples
const COL_RATE = 5;              // columns a second at pace 1
const CLIP = 5;                  // the trace clips at this many LED from the centre line
const SCROLL = 0.4;              // seconds the page takes to move up one lane
const PRE_COLS = 44;             // columns of the newest lane already written at the start

const AMIN = 0.5;                // weakest earthquake the station keeps, in LED at gain 1
const ALPHA = 0.8;               // amplitude grows as ten to this power of the magnitude
const RATE = 0.7;                // earthquakes a lane at pace 1

// ---- hue turned by YIQ rotation, brightness kept ---------------------------------
let m00 = 1, m01 = 0, m02 = 0, m10 = 0, m11 = 1, m12 = 0, m20 = 0, m21 = 0, m22 = 1;
function setHue(h) {
  const c = cos(TAU * h), s = sin(TAU * h);
  const a = 0.299, b = 0.587, d = 0.114;
  const i0 = 0.596, i1 = -0.274, i2 = -0.322, q0 = 0.211, q1 = -0.523, q2 = 0.312;
  const ri0 = c * i0 - s * q0, ri1 = c * i1 - s * q1, ri2 = c * i2 - s * q2;
  const rq0 = s * i0 + c * q0, rq1 = s * i1 + c * q1, rq2 = s * i2 + c * q2;
  m00 = a + 0.956 * ri0 + 0.621 * rq0; m01 = b + 0.956 * ri1 + 0.621 * rq1; m02 = d + 0.956 * ri2 + 0.621 * rq2;
  m10 = a - 0.272 * ri0 - 0.647 * rq0; m11 = b - 0.272 * ri1 - 0.647 * rq1; m12 = d - 0.272 * ri2 - 0.647 * rq2;
  m20 = a - 1.106 * ri0 + 1.703 * rq0; m21 = b - 1.106 * ri1 + 1.703 * rq1; m22 = d - 1.106 * ri2 + 1.703 * rq2;
}
// The panel raises saturation by 1.62 about luma, so colours are written as they should look on the
// panel and go out with their chroma divided by 1.62.
const PRE = 1 / 1.62;
function pre(c) {
  const y = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  return [y + (c[0] - y) * PRE, y + (c[1] - y) * PRE, y + (c[2] - y) * PRE];
}
function rot(c) {
  const p = pre(c);
  return [
    cl(m00 * p[0] + m01 * p[1] + m02 * p[2], 0, 255),
    cl(m10 * p[0] + m11 * p[1] + m12 * p[2], 0, 255),
    cl(m20 * p[0] + m21 * p[1] + m22 * p[2], 0, 255),
  ];
}

// ---- the ink, from a faint trace to a clipped one ----------------------------------
const INK = [
  [0.00, 150, 224, 255],
  [0.12, 210, 242, 255],
  [0.26, 255, 228, 150],
  [0.38, 255, 184, 90],
  [0.56, 255, 140, 70],
  [0.76, 255, 110, 160],
  [1.00, 255, 218, 240],
];
const NLUT = 256;
function buildInk(st, hue) {
  setHue(hue);
  const lut = st.lut;
  for (let i = 0; i <= NLUT; i++) {
    const x = i / NLUT;
    let k = 0;
    while (k < INK.length - 2 && x > INK[k + 1][0]) k++;
    const a = INK[k], b = INK[k + 1];
    const u = cl((x - a[0]) / (b[0] - a[0]), 0, 1);
    const c = rot([a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, a[3] + (b[3] - a[3]) * u]);
    lut[i * 3] = c[0]; lut[i * 3 + 1] = c[1]; lut[i * 3 + 2] = c[2];
  }
  st.hueNow = hue;
}
// the paper, two lanes in turn, and the minute ticks printed along each lane's top edge
const PAPER0 = pre([16, 30, 80]);
const PAPER1 = pre([21, 40, 102]);
const TICK = pre([22, 44, 84]);
const TICK_COL = [];
for (let k = 0; k < 15; k++) TICK_COL.push(floor(k * COLS / 15 + 0.5));

// ---- the station -------------------------------------------------------------------
const normal = () => (Math.random() + Math.random() + Math.random() - 1.5) * 2;

function initState() {
  return {
    micLo: new Float32Array(BUF * COLS), micHi: new Float32Array(BUF * COLS),
    resLo: new Float32Array(BUF * COLS), resHi: new Float32Array(BUF * COLS),
    lut: new Float32Array((NLUT + 1) * 3), hueNow: -1,
    N: 0, col: 0, sIn: 0, acc: 0, n: 0,
    y1: 0, y2: 0, pm: 0, pr: 0,
    ev: [], tNext: 0,
    sc0: 0, scAge: 9,
    kh: 0, kg: 2, kp: 0, ks: 0.06,
    prerolling: true,
  };
}

// An earthquake arrives at the station. Its distance comes first, from a few hundred kilometres to the
// far side of the Earth, then its magnitude from the Gutenberg-Richter law with b = 1 above the weakest
// one the station would still see at that distance.
function newEvent(st, tP) {
  const u = Math.random();
  const D = u < 0.4 ? 90 + 560 * pow(Math.random(), 1.3) : u < 0.7 ? 650 + 2400 * Math.random() : 3100 + 6300 * Math.random();
  const dk = D / 1000;
  const sU = 0.42 * pow(dk, -1.3);
  const rU = 1.5 * pow(dk, -1.1) * (1 - exp(-D / 450));
  const m0 = 5 + log10(AMIN / max(sU, rU)) / ALPHA;
  let M = m0 - log10(1 - Math.random());
  if (M > 8.4) M = 8.1 + Math.random() * 0.3;
  const k = pow(10, ALPHA * (M - 5));
  const aS = min(14, sU * k), aR = min(14, rU * k), aP = 0.3 * aS;
  const tSP = 0.11 * D / (1 + D / 9000);
  const fT = cl(0.35 + D / 3000, 0.35, 1);
  const TA = 52 * fT, T0 = 160 * fT;
  const rR0 = 1.15 * tSP + 12, Ltr = 0.6 * tSP + 50;
  const tauC = 20 * pow(10, 0.3 * (M - 5));
  const tauS = 12 * pow(10, 0.2 * (M - 5));
  const tauR = 90 * pow(10, 0.4 * (M - 6)) + 40;
  const life = max(
    tSP + tauC * log(max(1.001, 0.3 * aS / 0.05)),
    rR0 + Ltr + tauR * log(max(1.001, aR / 0.05)),
    20,
  );
  st.ev.push({
    t0: tP, aP, aS, aR, tSP, rR0, Ltr, TA, dT: T0 - TA, T0, tauC, tauS, tauR, life,
    ph: Math.random() * TAU, ph2: Math.random() * TAU, ph3: Math.random() * TAU, ph4: Math.random() * TAU,
  });
}

function eventSum(st, t) {
  let v = 0;
  for (let i = st.ev.length - 1; i >= 0; i--) {
    const e = st.ev[i];
    const r = t - e.t0;
    if (r < 0) continue;
    if (r > e.life) { st.ev.splice(i, 1); continue; }
    // P
    v += e.aP * (1 - exp(-r / 1.4)) * exp(-r / 9) * sin(TAU * 0.9 * r + e.ph);
    // S and its coda
    const x = r - e.tSP;
    if (x > 0) {
      const ramp = 1 - exp(-x / 1.2);
      v += e.aS * ramp * exp(-x / e.tauS) * sin(TAU * 0.45 * x + e.ph2);
      v += 0.3 * e.aS * ramp * exp(-x / e.tauC) * normal() * 0.8;
    }
    // surface waves: a chirp from the long periods to the Airy phase, then the ring
    const y = r - e.rR0;
    if (y > 0) {
      const u = y / e.Ltr;
      let env, ph;
      if (u < 1) {
        const rp = u < 0.3 ? sin(PI / 2 * u / 0.3) : 1;
        env = rp * rp * (0.5 + 0.5 * u * u * u);
        ph = (TAU * e.Ltr / e.dT) * log(e.T0 / (e.TA + e.dT * (1 - u)));
      } else {
        env = exp(-(y - e.Ltr) / e.tauR);
        ph = (TAU * e.Ltr / e.dT) * log(e.T0 / e.TA) + TAU * (y - e.Ltr) / e.TA;
      }
      const beat = 1 + 0.25 * sin(TAU * r / 97 + e.ph3) + 0.15 * sin(TAU * r / 53 + e.ph4);
      v += e.aR * env * beat * sin(ph + e.ph);
    }
  }
  return v;
}

// how loud the ocean is: a slow storm in record time
function swell(t) {
  return max(0.3, 1 + 0.45 * sin(TAU * t / 5300 + 0.6) + 0.30 * sin(TAU * t / 2150 + 2.2) + 0.2 * sin(TAU * t / 877 + 4.1));
}
// where the microseism band stands, between 0.15 and 0.3 Hz
function micFreq(t) {
  return 0.225 + 0.05 * sin(TAU * t / 3100 + 1.7) + 0.025 * sin(TAU * t / 1370 + 3.4);
}
// the cultural noise, which swells and fades
function culture(t) {
  const q = sin(TAU * t / 1900 + 1.3) + 0.6 * sin(TAU * t / 713 + 4.2) - 0.2;
  return q > 0 ? pow(q, 1.5) : 0;
}
function drift(t) {
  return 0.07 * sin(TAU * t / 1250 + 0.4) + 0.05 * sin(TAU * t / 487 + 2.9);
}

function pushSample(st) {
  const t = st.n * DTS;
  st.n++;
  while (st.tNext <= t) {
    newEvent(st, st.tNext);
    st.tNext += -log(1 - Math.random()) * LANE_SEC / (RATE * pow(st.kp, 0.5));
  }
  // microseism: narrow-band noise, a damped resonator driven by white noise
  const th = TAU * micFreq(t) * DTS;
  const r = 0.93, a1 = 2 * r * cos(th), a2 = -r * r;
  const vf = (1 - a2) / ((1 + a2) * ((1 - a2) * (1 - a2) - a1 * a1));
  const y = a1 * st.y1 + a2 * st.y2 + normal() / sqrt(vf);
  st.y2 = st.y1; st.y1 = y;
  const mv = y * swell(t);
  const rv = eventSum(st, t) + 0.08 * culture(t) * normal() + drift(t);
  const slot = (st.N % BUF) * COLS + st.col;
  if (st.sIn === 0) {
    st.micLo[slot] = st.micHi[slot] = st.pm;
    st.resLo[slot] = st.resHi[slot] = st.pr;
  }
  if (mv < st.micLo[slot]) st.micLo[slot] = mv; else if (mv > st.micHi[slot]) st.micHi[slot] = mv;
  if (rv < st.resLo[slot]) st.resLo[slot] = rv; else if (rv > st.resHi[slot]) st.resHi[slot] = rv;
  st.pm = mv; st.pr = rv;
  if (++st.sIn === SPC) {
    st.sIn = 0;
    if (++st.col === COLS) {
      st.col = 0;
      st.N++;
      if (!st.prerolling) { st.sc0 = scrollNow(st) + LANE_H; st.scAge = 0; }
    }
  }
}
function scrollNow(st) {
  if (st.scAge >= SCROLL) return 0;
  const x = st.scAge / SCROLL;
  return st.sc0 * (1 - x * x * (3 - 2 * x));
}

// ---- hooks -------------------------------------------------------------------------
export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  let st = params.st;
  if (!st) {
    st = params.st = initState();
    st.kh = cl(kv[0], 0, 1); st.kg = cl(kv[1], 0.4, 4); st.kp = pow(3, cl(kv[2], -1, 1)); st.ks = cl(kv[3], 0, 1);
    buildInk(st, st.kh);
    st.tNext = -log(1 - Math.random()) * LANE_SEC / (RATE * pow(st.kp, 0.5));
    const total = (LANES - 1) * COLS * SPC + PRE_COLS * SPC;
    for (let i = 0; i < total; i++) pushSample(st);
    st.prerolling = false;
    return;
  }
  const d = cl(dt || 0, 0, 0.1);
  const sm = 1 - exp(-d / 0.12);
  st.kh = cl(kv[0], 0, 1);
  st.kg += (cl(kv[1], 0.4, 4) - st.kg) * sm;
  st.kp += (pow(3, cl(kv[2], -1, 1)) - st.kp) * sm;
  st.ks += (cl(kv[3], 0, 1) - st.ks) * sm;
  if (abs(st.kh - st.hueNow) > 0.002) buildInk(st, st.kh);
  st.scAge += d;
  st.acc += d * COL_RATE * SPC * st.kp;
  let n = floor(st.acc);
  if (n > 400) n = 400;
  st.acc -= floor(st.acc);
  for (let i = 0; i < n; i++) pushSample(st);
}

// ---- drawing -----------------------------------------------------------------------
const CAP = 222;
const KNEE = 150;
const CORE = 0.85;       // half thickness of the trace in LED: 2 LED at its thinnest
const FLOOR = 0.42;       // ink inside a tall stroke, away from its two ends
const GLOW = 0.14;
const GLOW_W = 0.9;

const bufR = new Float32Array(W * H), bufG = new Float32Array(W * H), bufB = new Float32Array(W * H);
const lowV = new Float32Array(COLS), highV = new Float32Array(COLS), ampS = new Float32Array(COLS);

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  const N = st.N;
  const sc = scrollNow(st);
  const gain = st.kg;
  const sMic = 0.012 + 0.4 * pow(st.ks, 1.15);
  const lut = st.lut;

  // paper and ticks
  for (let y = 0; y < H; y++) {
    const u = y - sc;
    const L0 = floor(u / LANE_H), L1 = floor((u + 0.999) / LANE_H);
    const wa = L1 === L0 ? 1 : LANE_H * (L0 + 1) - u;
    const pa = ((L0 + N - LANES + 1) & 1) ? PAPER1 : PAPER0, pb = ((L1 + N - LANES + 1) & 1) ? PAPER1 : PAPER0;
    let tw = max(0, min(u + 1, LANE_H * L0 + 1) - max(u, LANE_H * L0));
    if (L1 !== L0) tw += max(0, min(u + 1, LANE_H * L1 + 1) - max(u, LANE_H * L1));
    const pr = pa[0] * wa + pb[0] * (1 - wa), pg = pa[1] * wa + pb[1] * (1 - wa), pbl = pa[2] * wa + pb[2] * (1 - wa);
    const o = y * W;
    for (let x = 0; x < W; x++) { bufR[o + x] = pr; bufG[o + x] = pg; bufB[o + x] = pbl; }
    if (tw > 0) {
      for (let k = 0; k < 15; k++) {
        const x0 = TICK_COL[k];
        for (let x = x0; x < x0 + 2; x++) { bufR[o + x] += TICK[0] * tw; bufG[o + x] += TICK[1] * tw; bufB[o + x] += TICK[2] * tw; }
      }
    }
  }

  // the lanes, oldest first
  let penY = 0, penX = 0;
  for (let k = N - LANES - 2; k <= N; k++) {
    const yc = LANE_H * (k - N + LANES - 1) + sc + LANE_H / 2;
    if (yc < -CLIP - 6 || yc > H + CLIP + 6) continue;
    const last = k === N ? st.col + (st.sIn > 0 ? 1 : 0) : COLS;
    if (last <= 0) continue;
    const base = (((k % BUF) + BUF) % BUF) * COLS;
    for (let c = 0; c < last; c++) {
      const i = base + c;
      let lo = gain * (st.resLo[i] + sMic * st.micLo[i]);
      let hi = gain * (st.resHi[i] + sMic * st.micHi[i]);
      lo = cl(lo, -CLIP, CLIP); hi = cl(hi, -CLIP, CLIP);
      lowV[c] = lo; highV[c] = hi;
      ampS[c] = max(abs(lo), abs(hi));
    }
    for (let c = 0; c < last; c++) {
      const a = 0.5 * ampS[c] + 0.25 * (ampS[c > 0 ? c - 1 : c] + ampS[c < last - 1 ? c + 1 : c]);
      let m = a / CLIP;
      if (m > 1) m = 1;
      const li = ((m * NLUT) | 0) * 3;
      const cr = lut[li], cg = lut[li + 1], cb = lut[li + 2];
      const top = yc - highV[c], bot = yc - lowV[c];
      let y0 = floor(top - 3.5), y1 = ceil(bot + 3.5);
      if (y0 < 0) y0 = 0;
      if (y1 > H - 1) y1 = H - 1;
      const boost = k === N ? 1 + 0.7 * exp(-(st.col + st.sIn / SPC - c) / 2.5) : 1;
      for (let y = y0; y <= y1; y++) {
        const p = y + 0.5;
        let ink;
        if (p < top || p > bot) {
          const dd = p < top ? top - p : p - bot;
          const core = cl(CORE + 0.5 - dd, 0, 1);
          ink = core + (1 - core) * GLOW / (1 + (dd / GLOW_W) * (dd / GLOW_W));
        } else {
          const de = p - top < bot - p ? p - top : bot - p;
          ink = FLOOR + (1 - FLOOR) * cl(CORE + 0.5 - de, 0, 1);
        }
        ink *= boost;
        const o = y * W + c;
        bufR[o] += cr * ink; bufG[o] += cg * ink; bufB[o] += cb * ink;
      }
    }
    if (k === N) {
      penX = st.col + st.sIn / SPC;
      penY = yc - cl(gain * (st.pr + sMic * st.pm), -CLIP, CLIP);
    }
  }

  // the pen: a bright head
  {
    const px = penX, py = penY;
    for (let y = max(0, floor(py - 3)); y <= min(H - 1, ceil(py + 3)); y++) {
      for (let x = max(0, floor(px - 3)); x <= min(W - 1, ceil(px + 2)); x++) {
        const dx = x + 0.5 - px, dy = y + 0.5 - py;
        const f = exp(-(dx * dx + dy * dy) / 1.6);
        const o = y * W + x;
        bufR[o] += 250 * f; bufG[o] += 246 * f; bufB[o] += 240 * f;
      }
    }
  }

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = y * W + x;
      let r = bufR[o], g = bufG[o], b = bufB[o];
      const mx = r > g ? (r > b ? r : b) : (g > b ? g : b);
      if (mx > KNEE) {
        const q = (mx - KNEE) / (CAP - KNEE);
        const s = (KNEE + (CAP - KNEE) * (q / (1 + q))) / mx;
        r *= s; g *= s; b *= s;
      }
      display.setPixel(x, y, (r + 0.5) | 0, (g + 0.5) | 0, (b + 0.5) | 0);
    }
  }
}
