// ===== Patternflow pattern =====
// Title:   Rainflow Count
// Family:  rainflow
// Idea:    A random load history scrolls up the panel as a zigzag of stress against time and the rainflow count runs on it live: each closed hysteresis loop draws a chord of its range, the reversals not yet closed stay as a bright zigzag, and a column of bars keeps Miner's damage sum for each size of cycle, where a few rare overloads outweigh thousands of small ones.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: rainflow cycle counting (Tatsuo Endo and Masanori Matsuishi, 1968, year from memory) in the three-point form of ASTM E1049, the damage sum of Arvid Palmgren (1924) and Milton Miner (1945), Basquin's power law of the stress range (Olin Basquin, 1910, year from memory), the load history as a narrow-band Gaussian process, original, pattern round 321
// Round:   321
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.7..4, Bandwidth=-1..1, Overload=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the palette round the grey axis once. At 0 small cycles are deep teal, middling ones steel and pale blue-grey, big ones pale gold, the biggest soft rose, and the open zigzag is ice white.
// Knob 2: Speed. 0.7 to 4, opening at 2. How fast the load history runs. At 2 the page moves 12 LED a second and the main swing takes 1.9 s; at 0.7 it moves 4 LED a second and at 4 it moves 24, and chords come twice as often at 4 as at 2.
// Knob 3: Bandwidth. -1 to 1, opening at 0. How wide the spectrum of the load is. At -1 it is one resonance with a close neighbour, almost a sine whose size beats and wanders, and about 0.7 cycles close a second; at 1 two faster resonances ride on it and 2.1 close a second, most of them small and sitting on big ones.
// Knob 4: Overload. -1 to 1, opening at 0.06. How often a one-sided overload hits and how far the mean drifts. At -1 there are no hits and the mean wanders 0.4 standard deviations; at the opening a hit comes about every 24 s and the mean wanders 0.7; at 1 a hit comes every 4.5 s, the mean wanders 1.05 and one size takes most of the ledger.
//
// What is drawn. Time runs up the panel: the present is the bottom row and a point 12 LED up is one second old. Across the chart the position is the stress s, 13 LED to one standard deviation of the resonances up to 1.25 and bent softly toward the edges beyond.
// The load. s = mean + L (x1 + x2 + x3 + x4) + overloads. Each x_k is a resonance driven by white noise, x'' + 2 z w x' + w^2 x = q n(t), with q^2 = 4 z w^3 v_k so its variance is v_k, at 0.52, 1.3, 2.7 and 0.7 Hz. The variance shares are (0.77, 0.025, 0.005, 0.2) at Bandwidth -1 and (0.48, 0.28, 0.12, 0.12) at 1, and the damping z runs from 0.04 to 0.14, 0.05 to 0.22, 0.08 to 0.30 and 0.045 to 0.14, so the bandwidth of the main line runs from about 8% to 28% of its frequency. The 0.7 Hz line beats against the 0.52 Hz one every 5.6 s. L = 1 + 0.4 tanh(g) is the level of the load breathing, g a slow noise with 10 s of memory. The mean is two waves of 37 s and 23 s plus a random part with 18 s of memory. An overload is a Gaussian hump 0.4 to 0.7 s wide and (1.3 + 2.3 u + 0.8 e) standard deviations high, u the Overload knob taken 0 to 1 and e an exponential draw, three out of four of them upward, arriving at random at 0.22 u^2.6 a second.
// The count. Peaks and valleys are taken from the signal with a gate of 0.2. Each one goes onto a stack by the three-point rule of ASTM E1049: with the newest range X and the one before it Y, if X is at least Y the range Y is a closed cycle and the two points that made it leave the stack; if Y contains the first point of the stack it is a half cycle and only that first point leaves. The code was checked on the standard's example, -2 1 -3 5 -1 3 -4 4 -2, which gives range 3 half a time, 4 one and a half, 6 half, 8 once and 9 half with the residue counted as halves, and on two thousand random sequences, where the counted ranges add up to half the total variation.
// The chords. A closed cycle is a horizontal bar from its valley to its peak at the row of the reversal that closed it. Its colour and thickness follow the range on a log scale from 0.3 to 12 standard deviations, deep teal and 2.3 LED thick at the bottom and soft rose and 5.5 LED thick at the top, with a glow, brighter ends and a flash while new. It fades to a third toward the top of the panel and a half cycle is drawn a quarter weaker. The faint blue line is every reversal in order. The ice-white zigzag is the stack itself, the residue, straight from one open reversal to the next, so the loops that closed are cut out of it and left as chords.
// The ledger. Twelve bars on the right, one for each size on the same log scale, smallest at the top. Each cycle adds range^3 (Basquin's exponent 3, a full cycle 1 and a half cycle 0.5) to its bar and every bar forgets with a time constant of 80 s of load, so the ledger never fills and never resets. A bar is drawn at (damage / the largest bar)^0.7 of the column, which shows which size does the harm and not the total, and a row lights when a cycle of its size closes. A pale notch on the left of a row marks each range still open on the stack, which would count as half cycles if the history stopped now, and a needle slides over the rows with the range of the swing in progress.
// A slow exposure holds the mean of the frame near 54 with 15 s of memory, so a quiet stretch of load is not a dim one, and the palette sways up to 18 degrees either side of the Hue knob over a minute or two.
// The first update runs 240 s of the load at the opening knobs, so the ledger and the stack are developed. Knobs move the shares, the damping, the mean and the overload rate with half a second of lag and rescale the state, so a turn shows at once.

const W = 64;
const H = 128;
const { floor, ceil, abs, exp, log, sqrt, sin, cos, pow, tanh, PI, min, max } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);

const LW = 10;                 // the ledger column, LED
const XC = W - LW - 1;         // the chart is columns 0 to XC - 1, one dark column between
const CX = XC * 0.5;
const HALF = 25;               // LED from the centre to the edge of the axis
const KNEE = 1.25;             // stress where the axis starts to bend
const EDGE = 1.92;             // and the stress it bends toward the edge
const V = 12;                  // LED per second of load at Speed 2
const YH = H - 1.6;            // the row of the present
const HSUB = 0.01;             // seconds of load per generator step
const GATE = 0.2;              // a reversal smaller than this is not one
const NB = 12;                 // bars in the ledger
const R0 = 0.3, RHI = 12;     // ranges the bars span, in standard deviations
const LOGR = log(RHI / R0);
const MBAS = 3;                // Basquin's exponent
const TAUF = 80;               // the ledger forgets with this memory, seconds of load
const PREROLL = 240;
const TM = 18;                 // memory of the random part of the slow mean, seconds
const PM1 = 37, PM2 = 23;      // periods of its two waves, seconds
const SMMIN = 0.4, SMMAX = 1.05;   // its spread at Overload -1 and 1
const TG = 10, SG = 0.55;      // memory and spread of g, the breathing of the load level
const LAMMAX = 0.22;           // overloads a second at Overload 1
const SWAY1 = 0.03, SWAY2 = 0.02;    // the palette sway, in turns of the hue wheel
const LUMT = 54, TLUM = 15;     // the exposure holds the frame mean here, with this memory in seconds
const CAP = 196;               // the strongest channel is held under this
const NOS = 4;                 // resonances
const FREQ = [0.52, 1.3, 2.7, 0.7];
const OMG = FREQ.map((f) => TAU * f);
const ZN = [0.04, 0.05, 0.08, 0.045];   // damping at Bandwidth -1
const ZW = [0.14, 0.22, 0.3, 0.14];     // and at 1

// ---- colours -------------------------------------------------------------------------
const GROUND = [4, 7, 11];
const ICE = [218, 234, 244];
const RAWC = [66, 102, 128];
const STOPS = [
  [0.00, 22, 84, 104],
  [0.26, 46, 130, 146],
  [0.46, 148, 176, 192],
  [0.66, 224, 194, 124],
  [0.94, 228, 124, 142],
];
const NL = 128;
const LUT = new Float32Array((NL + 1) * 3);
(function fill() {
  for (let i = 0; i <= NL; i++) {
    const x = i / NL;
    let k = 0;
    while (k < STOPS.length - 2 && x > STOPS[k + 1][0]) k++;
    const a = STOPS[k], b = STOPS[k + 1];
    const u = cl((x - a[0]) / (b[0] - a[0]), 0, 1);
    for (let c = 0; c < 3; c++) LUT[i * 3 + c] = a[c + 1] + (b[c + 1] - a[c + 1]) * u;
  }
})();
let lr = 0, lg = 0, lb = 0;
function ramp(f) {
  const i = ((cl(f, 0, 1) * NL + 0.5) | 0) * 3;
  lr = LUT[i]; lg = LUT[i + 1]; lb = LUT[i + 2];
}

// hue turned about the grey axis (YIQ rotation)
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

function knobSet(kv) {
  return {
    hue: cl(+kv[0] || 0, 0, 1),
    sp: cl(isFinite(kv[1]) ? kv[1] : 2, 0.7, 4) / 2,
    u3: (cl(isFinite(kv[2]) ? kv[2] : 0, -1, 1) + 1) / 2,
    u4: (cl(isFinite(kv[3]) ? kv[3] : 0.06, -1, 1) + 1) / 2,
  };
}

// ---- rainflow (ASTM E1049 three-point rule, streaming) -----------------------------------
// S.stack holds {s, t}; S.onCycle(lo, hi, t, half) is called for each cycle that closes.
function rfPush(S, s, t) {
  const k = S.stack;
  k.push({ s, t });
  while (k.length >= 3) {
    const n = k.length;
    const X = abs(k[n - 1].s - k[n - 2].s);
    const Y = abs(k[n - 2].s - k[n - 3].s);
    if (X < Y) break;
    const lo = min(k[n - 2].s, k[n - 3].s), hi = max(k[n - 2].s, k[n - 3].s);
    if (n === 3) {
      S.onCycle(lo, hi, t, true);
      k.shift();
    } else {
      S.onCycle(lo, hi, t, false);
      const top = k.pop();
      k.length = n - 3;
      k.push(top);
    }
  }
}
// ---- end rainflow ----

// ---- the load ------------------------------------------------------------------------
function gauss() {
  let u = Math.random();
  if (u < 1e-12) u = 1e-12;
  return sqrt(-2 * log(u)) * cos(TAU * Math.random());
}

function addCycle(st, lo, hi, t, half) {
  const r = hi - lo;
  const f = cl(log(max(r, 1e-6) / R0) / LOGR, 0, 1);
  const b = min(NB - 1, floor(f * NB));
  st.led[b] += (half ? 0.5 : 1) * pow(r, MBAS);
  st.fl[b] = min(1.5, st.fl[b] + (half ? 0.4 : 0.8));
  st.chords.push({ t, lo, hi, f, half });
}

function emit(st, s, t) {
  st.hist.push({ s, t });
  rfPush(st, s, t);
}

function detect(st, s, t) {
  if (st.dir === 0) {
    if (s > st.hi) st.hi = s;
    if (s < st.lo) st.lo = s;
    if (st.hi - s >= GATE) { emit(st, st.hi, st.hiT); st.dir = -1; st.ext = s; st.extT = t; }
    else if (s - st.lo >= GATE) { emit(st, st.lo, st.loT); st.dir = 1; st.ext = s; st.extT = t; }
    if (s >= st.hi) st.hiT = t;
    if (s <= st.lo) st.loT = t;
  } else if (st.dir > 0) {
    if (s >= st.ext) { st.ext = s; st.extT = t; }
    else if (st.ext - s >= GATE) { emit(st, st.ext, st.extT); st.dir = -1; st.ext = s; st.extT = t; }
  } else if (s <= st.ext) { st.ext = s; st.extT = t; }
  else if (s - st.ext >= GATE) { emit(st, st.ext, st.extT); st.dir = 1; st.ext = s; st.extT = t; }
}

// the coefficients the knobs set, with the state rescaled to match
function prep(st) {
  const u3 = st.ks.u3, u4 = st.ks.u4;
  const w2 = 0.025 + 0.255 * u3, w3 = 0.005 + 0.115 * u3, w4 = 0.2 - 0.08 * u3;
  const sh = [1 - w2 - w3 - w4, w2, w3, w4];
  for (let k = 0; k < NOS; k++) {
    const sg = sqrt(sh[k]);
    const r = st.sg[k] > 0 ? sg / st.sg[k] : 1;
    st.x[k] *= r; st.v[k] *= r;
    st.sg[k] = sg;
    const z = ZN[k] + (ZW[k] - ZN[k]) * u3;
    st.ca[k] = 2 * z * OMG[k];
    st.cb[k] = OMG[k] * OMG[k];
    st.cq[k] = sqrt(4 * z * OMG[k] * OMG[k] * OMG[k]) * sg * sqrt(HSUB);
  }
  const sm = SMMIN + (SMMAX - SMMIN) * pow(u4, 1.3);
  st.m *= st.sm > 0 ? sm / st.sm : 1;
  st.sm = sm;
  st.lam = LAMMAX * pow(u4, 2.6);
  st.amp = 1.3 + 2.3 * u4;
}

function step(st) {
  const h = HSUB;
  let o = 0;
  for (let k = 0; k < NOS; k++) {
    st.v[k] += (-st.ca[k] * st.v[k] - st.cb[k] * st.x[k]) * h + st.cq[k] * gauss();
    st.x[k] += st.v[k] * h;
    o += st.x[k];
  }
  let s = st.sm * (0.85 * sin(TAU * st.tau / PM1 + st.ph1) + 0.65 * sin(TAU * st.tau / PM2 + st.ph2)) + st.m + o * (1 + 0.4 * tanh(st.gl));
  st.m += -st.m / TM * h + 0.5 * st.sm * sqrt(2 * h / TM) * gauss();
  st.gl += -st.gl / TG * h + SG * sqrt(2 * h / TG) * gauss();
  st.tau += h;
  const t = st.tau;
  if (st.lam > 0 && Math.random() < st.lam * h) {
    const w = 0.4 + 0.3 * Math.random();
    const a = (st.amp + 0.8 * -log(1 - Math.random() * 0.999)) * (Math.random() < 0.75 ? 1 : -1);
    st.pulses.push({ t0: t + 3.2 * w, w, a });
  }
  for (let i = st.pulses.length - 1; i >= 0; i--) {
    const p = st.pulses[i];
    const d = (t - p.t0) / p.w;
    if (d > 3.4) { st.pulses.splice(i, 1); continue; }
    s += p.a * exp(-0.5 * d * d);
  }
  st.s = s;
  for (let b = 0; b < NB; b++) st.led[b] *= st.decay;
  detect(st, s, t);
}

function trim(st, now) {
  const yOf = (t) => YH - (now - t) * V;
  const c = st.chords;
  let i = 0;
  while (i < c.length && yOf(c[i].t) < -16) i++;
  if (i) c.splice(0, i);
  const h = st.hist;
  i = 0;
  while (i < h.length - 2 && yOf(h[i + 1].t) < -30) i++;
  if (i) h.splice(0, i);
  if (st.stack.length > 160) st.stack.splice(0, st.stack.length - 160);
}

function initState(kv) {
  const kn = knobSet(kv);
  const st = {
    kn, ks: { hue: kn.hue, sp: kn.sp, u3: kn.u3, u4: kn.u4 },
    tau: 0, acc: 0, clock: 0, lum: LUMT, lumE: LUMT, gain: 1, hp1: TAU * Math.random(), hp2: TAU * Math.random(),
    x: new Float64Array(NOS), v: new Float64Array(NOS), sg: new Float64Array(NOS),
    ca: new Float64Array(NOS), cb: new Float64Array(NOS), cq: new Float64Array(NOS),
    m: 0, sm: 0, gl: 0, ph1: TAU * Math.random(), ph2: TAU * Math.random(), lam: 0, amp: 2, pulses: [], s: 0,
    dir: 0, ext: 0, extT: 0, hi: 0, hiT: 0, lo: 0, loT: 0,
    hist: [], stack: [], chords: [],
    led: new Float64Array(NB), bl: new Float64Array(NB), fl: new Float64Array(NB),
    decay: exp(-HSUB / TAUF),
    buf: new Float32Array(W * H * 3),
    onCycle: null,
  };
  st.onCycle = (lo, hi, t, half) => addCycle(st, lo, hi, t, half);
  prep(st);
  for (let k = 0; k < NOS; k++) { st.x[k] = st.sg[k] * gauss(); st.v[k] = st.sg[k] * OMG[k] * gauss(); }
  st.m = 0.5 * st.sm * gauss();
  st.gl = SG * gauss();
  const n = (PREROLL / HSUB) | 0;
  for (let i = 0; i < n; i++) step(st);
  trim(st, st.tau);
  let mx = 1;
  for (let b = 0; b < NB; b++) if (st.led[b] > mx) mx = st.led[b];
  for (let b = 0; b < NB; b++) st.bl[b] = pow(st.led[b] / mx, 0.7);
  st.fl.fill(0);
  return st;
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params.st || (params.st = initState(kv));
  st.kn = knobSet(kv);
  const d = cl(dt || 0, 0, 0.1);
  if (d <= 0) return;
  const ks = st.ks, kn = st.kn;
  const a = 1 - exp(-d / 0.5), as = 1 - exp(-d / 0.25);
  ks.hue = kn.hue;
  ks.u3 += (kn.u3 - ks.u3) * a;
  ks.u4 += (kn.u4 - ks.u4) * a;
  ks.sp += (kn.sp - ks.sp) * as;
  st.clock += d;
  st.lumE += (st.lum - st.lumE) * (1 - exp(-d / TLUM));
  st.gain = cl(pow(LUMT / max(st.lumE, 5), 0.8), 0.7, 1.5);
  prep(st);
  st.acc += d * ks.sp;
  while (st.acc >= HSUB) { step(st); st.acc -= HSUB; }
  trim(st, st.tau);
  let mx = 1;
  for (let b = 0; b < NB; b++) if (st.led[b] > mx) mx = st.led[b];
  const ab = 1 - exp(-d / 0.12), af = exp(-d / 0.35);
  for (let b = 0; b < NB; b++) {
    st.bl[b] += (pow(st.led[b] / mx, 0.7) - st.bl[b]) * ab;
    st.fl[b] *= af;
  }
}

// ---- drawing -------------------------------------------------------------------------
let buf = null;
function over(i, r, g, b, a) {
  const k = 1 - a;
  buf[i] = buf[i] * k + r * a;
  buf[i + 1] = buf[i + 1] * k + g * a;
  buf[i + 2] = buf[i + 2] * k + b * a;
}

// stress to column, straight up to KNEE, then bent toward the edge
function sx(s) {
  const a = abs(s);
  const u = a <= KNEE ? a : KNEE + (EDGE - KNEE) * tanh((a - KNEE) / (EDGE - KNEE));
  return CX + (s < 0 ? -u : u) / EDGE * HALF;
}

// a line of width wd from a to b covered by area, blended over or added
function seg(ax, ay, bx, by, wd, r, g, b, a, add, rowFade) {
  const vx = bx - ax, vy = by - ay;
  const l2 = vx * vx + vy * vy + 1e-9;
  const half = wd * 0.5;
  const x0 = max(0, floor(min(ax, bx) - half - 1)), x1 = min(XC - 1, floor(max(ax, bx) + half + 1));
  const y0 = max(0, floor(min(ay, by) - half - 1)), y1 = min(H - 1, floor(max(ay, by) + half + 1));
  for (let y = y0; y <= y1; y++) {
    const py = y + 0.5;
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5;
      let u = ((px - ax) * vx + (py - ay) * vy) / l2;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const dx = px - (ax + u * vx), dy = py - (ay + u * vy);
      let c = half + 0.5 - sqrt(dx * dx + dy * dy);
      if (c <= 0) continue;
      c = (c > 1 ? 1 : c) * a;
      if (rowFade) c *= 0.4 + 0.6 * pow(py / YH > 1 ? 1 : py / YH, 1.3);
      const i = (y * W + x) * 3;
      if (add) { buf[i] += r * c; buf[i + 1] += g * c; buf[i + 2] += b * c; }
      else over(i, r, g, b, c);
    }
  }
}

function disc(cx, cy, rad, r, g, b, a, halo) {
  const reach = rad + (halo > 0 ? 6 : 1.5);
  const x0 = max(0, floor(cx - reach)), x1 = min(XC - 1, floor(cx + reach));
  const y0 = max(0, floor(cy - reach)), y1 = min(H - 1, floor(cy + reach));
  for (let y = y0; y <= y1; y++) {
    const py = y + 0.5 - cy;
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5 - cx;
      const d2 = px * px + py * py;
      const i = (y * W + x) * 3;
      if (halo > 0) {
        const hh = halo * exp(-d2 / (2 * 7));
        buf[i] += r * hh; buf[i + 1] += g * hh; buf[i + 2] += b * hh;
      }
      const c = rad + 0.5 - sqrt(d2);
      if (c > 0) over(i, r, g, b, (c > 1 ? 1 : c) * a);
    }
  }
}

const fadeAt = (y) => 0.36 + 0.64 * pow(cl(y / YH, 0, 1), 1.1);

function drawChord(c, now) {
  const y = YH - (now - c.t) * V;
  if (y < -14) return;
  const xl = sx(c.lo), xr = sx(c.hi);
  const f = c.f;
  const th = 2.3 + 3.2 * f;
  const fade = fadeAt(y);
  const flash = exp(-(now - c.t) / 0.45);
  ramp(f);
  const mid = 0.5 * (xl + xr);
  const hw = max(0.5 * (xr - xl), 1.7);
  const wt = c.half ? 0.75 : 1;
  const aBar = (0.6 + 0.3 * f + 0.3 * flash) * fade * wt;
  const aHalo = (0.3 + 0.12 * f + 0.3 * flash) * fade * wt;
  const sh = th * 0.5 + 2.2;
  const x0 = max(0, floor(mid - hw - 7)), x1 = min(XC - 1, ceil(mid + hw + 7));
  const y0 = max(0, floor(y - th * 0.5 - 8)), y1 = min(H - 1, ceil(y + th * 0.5 + 8));
  const cr = lr, cg = lg, cb = lb;
  for (let py = y0; py <= y1; py++) {
    const dy = abs(py + 0.5 - y);
    const vc = cl(th * 0.5 + 0.5 - dy, 0, 1);
    const hv = exp(-dy * dy / (2 * sh * sh));
    for (let px = x0; px <= x1; px++) {
      const along = (px + 0.5 - mid) / hw;
      const dx = abs(px + 0.5 - mid) - hw;
      const i = (py * W + px) * 3;
      const o = dx > 0 ? dx : 0;
      const hh = aHalo * hv * exp(-o * o / (2 * 2.4 * 2.4));
      buf[i] += cr * hh; buf[i + 1] += cg * hh; buf[i + 2] += cb * hh;
      const cap = cl(0.5 - dx, 0, 1) * vc;
      if (cap > 0) {
        const al = abs(along) > 1 ? 1 : abs(along);
        const e = 0.8 + 0.5 * al * al * al;
        over(i, min(255, cr * e), min(255, cg * e), min(255, cb * e), cap * aBar);
      }
    }
  }
}

function drawLedger(st) {
  const BH = H / NB;
  const x0 = W - LW;
  for (let k = 0; k < NB; k++) {
    ramp((k + 0.5) / NB);
    const cr = lr * 1.25, cg = lg * 1.25, cb = lb * 1.25;
    const len = max(1.6, st.bl[k] * LW);
    const fl = st.fl[k];
    const xs = W - len;
    const y0 = floor(k * BH), y1 = min(H - 1, ceil((k + 1) * BH));
    for (let y = y0; y <= y1; y++) {
      const loc = y + 0.5 - k * BH;
      if (loc < 0 || loc > BH) continue;
      const vc = cl(min(loc, BH - loc) - 0.9, 0, 1);
      if (vc <= 0) continue;
      const mid = 1 - abs(loc - BH * 0.5) / (BH * 0.5);
      for (let x = x0; x < W; x++) {
        const i = (y * W + x) * 3;
        over(i, cr, cg, cb, (0.34 + 0.4 * (fl > 1 ? 1 : fl)) * vc);
        const c = cl(x + 0.5 - xs, 0, 1);
        if (c <= 0) continue;
        const tip = cl(1 - (x + 0.5 - xs) / 2.4, 0, 1);
        const lum = (0.78 + 0.2 * mid + 0.4 * fl);
        const rr = (cr + (ICE[0] - cr) * 0.55 * tip) * lum;
        const gg = (cg + (ICE[1] - cg) * 0.55 * tip) * lum;
        const bb = (cb + (ICE[2] - cb) * 0.55 * tip) * lum;
        over(i, rr, gg, bb, c * vc * 0.92);
      }
    }
  }
  // a notch for each range open on the stack, a needle at the range of the swing in progress
  const k = st.stack;
  for (let j = 1; j < k.length; j++) {
    const r = abs(k[j].s - k[j - 1].s);
    const b = min(NB - 1, floor(cl(log(max(r, 1e-6) / R0) / LOGR, 0, 1) * NB));
    const ya = b * BH + 1.6, yb = (b + 1) * BH - 1.6;
    for (let y = max(0, floor(ya)); y <= min(H - 1, floor(yb)); y++) {
      const c = cl(min(y + 1 - ya, yb - y), 0, 1) * 0.5;
      for (let x = x0; x < x0 + 2; x++) over((y * W + x) * 3, ICE[0], ICE[1], ICE[2], c);
    }
  }
  if (k.length) {
    const r = abs(st.s - k[k.length - 1].s);
    const yc = cl(cl(log(max(r, 1e-6) / R0) / LOGR, 0, 1) * H, 1.8, H - 1.8);
    const ya = max(0, floor(yc - 4)), yb = min(H - 1, ceil(yc + 4));
    for (let y = ya; y <= yb; y++) {
      const d = y + 0.5 - yc;
      const c = 0.5 * exp(-d * d / (2 * 1.2 * 1.2));
      for (let x = x0; x < W; x++) over((y * W + x) * 3, ICE[0], ICE[1], ICE[2], c);
    }
  }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  buf = st.buf;
  const now = st.tau + st.acc;

  // ground
  for (let y = 0; y < H; y++) {
    const k = y / H;
    const r = GROUND[0] + 3 * k, g = GROUND[1] + 4 * k, b = GROUND[2] + 6 * k;
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      buf[i] = r; buf[i + 1] = g; buf[i + 2] = b;
    }
  }

  drawLedger(st);

  // every reversal in order, faint
  const h = st.hist;
  for (let i = 1; i < h.length; i++) {
    const ya = YH - (now - h[i - 1].t) * V, yb = YH - (now - h[i].t) * V;
    if (yb < -8 && ya < -8) continue;
    const f = fadeAt(0.5 * (ya + yb));
    seg(sx(h[i - 1].s), ya, sx(h[i].s), yb, 2.0, RAWC[0], RAWC[1], RAWC[2], 0.62 * f, false);
  }
  if (h.length) {
    const l = h[h.length - 1];
    const ya = YH - (now - l.t) * V;
    seg(sx(l.s), ya, sx(st.s), YH, 2.0, RAWC[0], RAWC[1], RAWC[2], 0.62, false);
  }

  // closed cycles, oldest first
  for (let i = 0; i < st.chords.length; i++) drawChord(st.chords[i], now);

  // the residue: the stack, straight from one open reversal to the next, then the present
  const k = st.stack;
  const px = [], py = [];
  for (let i = 0; i < k.length; i++) { px.push(sx(k[i].s)); py.push(YH - (now - k[i].t) * V); }
  px.push(sx(st.s)); py.push(YH);
  for (let i = 1; i < px.length; i++) {
    if (py[i] < -6 && py[i - 1] < -6) continue;
    seg(px[i - 1], py[i - 1], px[i], py[i], 6, ICE[0], ICE[1], ICE[2], 0.06, true, true);
    seg(px[i - 1], py[i - 1], px[i], py[i], 2.4, ICE[0], ICE[1], ICE[2], 0.9, false, true);
  }
  for (let i = 0; i < k.length; i++) {
    if (py[i] < -4) continue;
    const f = 0.7 + 0.3 * cl(py[i] / YH, 0, 1);
    disc(px[i], py[i], 1.9, ICE[0], ICE[1], ICE[2], 0.95 * f, 0.18);
  }
  disc(px[px.length - 1], YH, 2.2, 255, 250, 244, 0.95, 0.3);

  let ls = 0;
  for (let i = 0; i < buf.length; i++) ls += buf[i];
  st.lum = ls / buf.length;
  const gain = st.gain;
  // the palette sways a little round the Hue knob, two slow waves of 71 s and 113 s
  setHue(st.ks.hue + SWAY1 * sin(TAU * st.clock / 71 + st.hp1) + SWAY2 * sin(TAU * st.clock / 113 + st.hp2));
  const knee = 120, span = CAP - knee;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      const r0 = buf[i] * gain, g0 = buf[i + 1] * gain, b0 = buf[i + 2] * gain;
      let r = m00 * r0 + m01 * g0 + m02 * b0;
      let g = m10 * r0 + m11 * g0 + m12 * b0;
      let b = m20 * r0 + m21 * g0 + m22 * b0;
      if (r > knee) r = knee + span * (1 - exp(-(r - knee) / span));
      if (g > knee) g = knee + span * (1 - exp(-(g - knee) / span));
      if (b > knee) b = knee + span * (1 - exp(-(b - knee) / span));
      display.setPixel(x, y, r < 0 ? 0 : (r + 0.5) | 0, g < 0 ? 0 : (g + 0.5) | 0, b < 0 ? 0 : (b + 0.5) | 0);
    }
  }
}
