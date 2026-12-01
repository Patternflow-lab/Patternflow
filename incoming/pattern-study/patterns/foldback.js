// ===== Patternflow pattern =====
// Title:   Foldback
// Family:  waveshaper
// Idea:    A wandering sum of unrelated sines is pushed through a transfer curve that slowly turns from clipping into sine and Chebyshev folds, drawn as a construction in three stacked boxes, so a light beam climbs from the newest input sample to the curve, runs sideways to the diagonal and climbs on to the output trace, and each fold the signal crosses throws a spark and kinks the output.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 301
// Round:   301
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Drive=0..4, Folds=3..8, Bias=-0.8..0.8
//
// Knob 1: Hue. Turns the whole palette round the wheel while the ground only sways about indigo; at 0 the curve is acid lime, the input trace magenta, the output trace pale cyan and the beam a warm white.
// Knob 2: Drive. 0 to 4, opening at 2. How large the input swings, from a trace that hugs the middle of the curve and comes out as a plain copy of itself to one that is thrown out to the walls and across every fold. A slow swell rides on top, so at the middle the beam still sweeps from a narrow wobble to the full width of the panel and back.
// Knob 3: Folds. 3 to 8, opening at 3 (the minimum). How many times the curve folds, and which curve it leans towards, from a clipped or saturating line at the low end to sine, triangle and Chebyshev folds that crowd together at the high end. The curve breathes about this value on its own and slides between kinds, so it never settles into one shape.
// Knob 4: Bias. -0.8 to 0.8, opening near the middle. A constant offset added to the input, which shifts the trace sideways and sends it through the lopsided half of the curve, so the output is squashed against one wall and the folds on that side come in pairs.

const W = 64, H = 128, NPX = W * H;
const { floor, min, max, abs, exp, sqrt, sin, cos, tanh, asin, acos, pow, PI } = Math;
const TAU = 2 * PI, HP = PI / 2;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const frac = (v) => v - floor(v);

// The curve box is 56 LEDs square, columns 4 to 59 and rows 36 to 91. A value v in -1..1 sits at column CX + v * HALF,
// and an output f sits at row CYM - f * HALF. The output trace rises from row 36, the input trace falls from row 92.
const CX = 32, HALF = 28, BY0 = 36, BY1 = 92, CYM = 64;
const SUB = 1 / 60;        // one step of the signal
const RPS = 22;            // rows of trace per second of signal
const NS = 128;            // ring of samples
const NTR = 100;           // samples a trace draws, which is 36 rows
const PRE = 3;             // seconds run before the first frame
const NC = 112;            // segments of the curve
const MAXSP = 16, SLIFE = 0.6;
const FREQ = [0.62, 1.01, 1.69];    // Hz, with no ratio between them
const WBASE = [0.5, 0.3, 0.2];
const FM = [0.037, 0.053, 0.071];   // how fast each frequency wanders
const WF = [0.021, 0.034, 0.047];   // how fast each partial's level swells

// ---- colour ---------------------------------------------------------------
function hsv(h, s, v, out, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  out[o] = (i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p) * 255;
  out[o + 1] = (i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p) * 255;
  out[o + 2] = (i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p) * 255;
}
// A dim colour on the red-orange-yellow stretch of the wheel reads brown, so it is lifted and paled there.
function dim(h, s, v, out, o) {
  const c = frac(h), b = c > 0.9 ? sstep(0.9, 0.97, c) : 1 - sstep(0.12, 0.2, c);
  hsv(h, s * (1 - 0.5 * b), min(1, v * (1 + 1.1 * b * (1 - v))), out, o);
}

// ---- state ----------------------------------------------------------------
export function setup(params) {
  const r = () => Math.random() * TAU;
  params.st = {
    t: -PRE, init: false, acc: 0, k: [0, 2, 3, 0.06], ks: [0, 2, 3, 0.06],
    ph: [r(), r(), r()], fmp: [r(), r(), r()], wp: [r(), r(), r()], pa: [r(), r(), r(), r(), r(), r()], pc: [r(), r(), r(), r()],
    kf: 3, w: new Float64Array(5), sgn: 0, lastSpark: -9,
    xin: new Float32Array(NS), fout: new Float32Array(NS), fl: new Float32Array(NS), head: 0,
    mem: new Float32Array(W), px: 0,
    sx: new Float32Array(MAXSP), sy: new Float32Array(MAXSP), sa: new Float32Array(MAXSP).fill(9),
    sang: new Float32Array(MAXSP * 4), sv: new Float32Array(MAXSP * 4), sn: 0,
    hue: -9, pal: new Float32Array(12), lin: new Float32Array(36 * 3), lout: new Float32Array(36 * 3),
    bgR: new Float32Array(NPX), bgG: new Float32Array(NPX), bgB: new Float32Array(NPX),
    Lc: new Float32Array(NPX), Li: new Float32Array(NPX), Lo: new Float32Array(NPX), Lb: new Float32Array(NPX), Lh: new Float32Array(NPX),
    R: new Float32Array(NPX), G: new Float32Array(NPX), B: new Float32Array(NPX),
    cx: new Float32Array(NC + 1), cy: new Float32Array(NC + 1),
  };
  const st = params.st;
  curveParams(st, 0);
}

// ---- the curve ------------------------------------------------------------
// Five kinds on a line, 0 hard clip, 1 tanh, 2 sine fold, 3 triangle fold, 4 Chebyshev. The position p along the line wanders
// on slow incommensurate sines, and each point of the curve is the blend of the two kinds beside p.
function curveParams(st, t) {
  const k3 = st.ks[2], pc = st.pc;
  st.kf = max(1.4, k3 + 0.9 * sin(TAU * 0.037 * t + pc[0]) + 0.6 * sin(TAU * 0.0171 * t + pc[1]));
  const p = cl(1.6 + 0.55 * (k3 - 3) + 1.6 * (0.6 * sin(TAU * 0.0233 * t + pc[2]) + 0.4 * sin(TAU * 0.0089 * t + pc[3])), 0, 4);
  for (let i = 0; i < 5; i++) st.w[i] = max(0, 1 - abs(p - i));
}
function fc(x, kf, w) {
  let f = 0;
  const z = HP * kf * x;
  if (w[0] > 0.001) f += w[0] * cl((0.35 * kf + 0.7) * x, -1, 1);
  if (w[1] > 0.001) {
    const g = 0.7 * kf;
    f += (w[1] * tanh(g * x)) / tanh(g);
  }
  if (w[2] > 0.001) f += w[2] * sin(z);
  if (w[3] > 0.001) f += w[3] * (2 / PI) * asin(sin(z));
  if (w[4] > 0.001) f += w[4] * cos(kf * acos(cl(x, -1, 1)));
  return f;
}
const lim = (z) => {
  const a = abs(z);
  if (a < 0.8) return z;
  const o = 0.8 + 0.2 * tanh((a - 0.8) / 0.2);
  return z < 0 ? -o : o;
};

function simStep(st) {
  const t = (st.t += SUB), ks = st.ks, pa = st.pa;
  // the input: three sines whose pitches and levels wander, a slow swell of the whole and a slow offset
  let sig = 0;
  for (let i = 0; i < 3; i++) {
    st.ph[i] += TAU * FREQ[i] * (1 + 0.14 * sin(TAU * FM[i] * t + st.fmp[i])) * SUB;
    sig += WBASE[i] * (1 + 0.45 * sin(TAU * WF[i] * t + st.wp[i])) * sin(st.ph[i]);
  }
  const sa = 0.6 * sin(TAU * 0.043 * t + pa[0]) + 0.4 * sin(TAU * 0.0277 * t + pa[1]);
  const sb = 0.6 * sin(TAU * 0.019 * t + pa[2]) + 0.4 * sin(TAU * 0.0113 * t + pa[3]);
  const A = (0.15 + 0.85 * (ks[1] / 4)) * 1.55 * (1 + 0.75 * sa);
  const x = lim(A * sig + ks[3] + 0.22 * sb);

  curveParams(st, t);
  const f = fc(x, st.kf, st.w);
  const d = fc(x + 0.012, st.kf, st.w) - fc(x - 0.012, st.kf, st.w);
  const sgn = d > 0.004 ? 1 : d < -0.004 ? -1 : 0;
  let flash = 0;
  if (sgn !== 0) {
    if (st.sgn !== 0 && sgn !== st.sgn && t - st.lastSpark > 0.06) {
      flash = 1;
      st.lastSpark = t;
      const n = st.sn;
      st.sn = (n + 1) % MAXSP;
      st.sx[n] = CX + x * HALF;
      st.sy[n] = CYM - f * HALF;
      st.sa[n] = 0;
      const a0 = Math.random() * TAU;
      for (let j = 0; j < 4; j++) {
        st.sang[n * 4 + j] = a0 + j * HP + (Math.random() - 0.5) * 0.9;
        st.sv[n * 4 + j] = 24 + Math.random() * 22;
      }
    }
    st.sgn = sgn;
  }
  for (let n = 0; n < MAXSP; n++) if (st.sa[n] < SLIFE) st.sa[n] += SUB;

  // where the beam has lately been on the curve
  const mem = st.mem, dec = exp(-SUB / 0.6);
  for (let c = 0; c < W; c++) mem[c] *= dec;
  const c0 = floor(CX + min(x, st.px) * HALF), c1 = floor(CX + max(x, st.px) * HALF);
  for (let c = max(0, c0 - 1); c <= min(W - 1, c1 + 1); c++) mem[c] = 1;
  st.px = x;

  st.head = (st.head + 1) & (NS - 1);
  st.xin[st.head] = x;
  st.fout[st.head] = f;
  st.fl[st.head] = flash;
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0, 4), cl(kv[2], 3, 8), cl(kv[3], -0.8, 0.8)];
  const d = cl(dt || 0, 0, 0.1);
  if (!st.init) {
    st.init = true;
    st.ks = st.k.slice();
    // Run the first seconds before the first frame, so both traces already fill their boxes.
    while (st.t < 0) simStep(st);
    st.sa.fill(9);
  }
  const a = 1 - exp(-d / 0.18);
  for (let i = 1; i < 4; i++) st.ks[i] += (st.k[i] - st.ks[i]) * a;
  st.ks[0] = st.k[0];
  st.acc += d;
  while (st.acc >= SUB) {
    simStep(st);
    st.acc -= SUB;
  }
}

// ---- drawing --------------------------------------------------------------
function buildPal(st, h) {
  const P = st.pal;
  hsv(0.2 + h, 0.8, 1, P, 0);     // the curve, acid lime
  hsv(0.145 + h, 0.4, 1, P, 3);   // the beam, a warm white
  hsv(0.19 + h, 0.5, 1, P, 6);    // sparks
  hsv(0.5 + h, 0.3, 1, P, 9);     // the output trace head
  for (let k = 0; k < 36; k++) {
    const b = 0.26 + 0.74 * exp(-k / 11);
    dim(0.865 + h, 0.85, b, st.lin, k * 3);
    dim(0.5 + h, 0.4, b, st.lout, k * 3);
  }
  // the ground: deep indigo that only sways with the knob, so it never goes brown; guide lines in a pale tone of it
  const bgh = 0.68 + 0.07 * sin(TAU * h), gl = [0, 0, 0], bg = [0, 0, 0];
  hsv(bgh - 0.02, 0.3, 1, gl, 0);
  for (let y = 0, o = 0; y < H; y++) {
    const py = y + 0.5;
    for (let x = 0; x < W; x++, o++) {
      const px = x + 0.5, inBox = x >= 4 && x < 60 && y >= BY0 && y < BY1;
      hsv(bgh, 0.88, 0.13 + (inBox ? 0.055 : 0) + 0.02 * (1 - abs(py - 64) / 64), bg, 0);
      let a = 0;
      const dAx = abs(px - CX), dRail = min(abs(px - (CX - HALF)), abs(px - (CX + HALF)));
      a = max(a, 0.17 * cl((1.2 - dAx) / 1.2, 0, 1));
      if (inBox) {
        a = max(a, 0.17 * cl((1.2 - abs(py - CYM)) / 1.2, 0, 1));
        const dd = abs(px - CX - (CYM - py)) * 0.7071;
        a = max(a, 0.3 * cl((1.5 - dd) / 1.1, 0, 1));
      }
      a = max(a, 0.2 * cl((1.2 - dRail) / 1.2, 0, 1));
      a = max(a, 0.2 * cl((1.2 - min(abs(py - BY0), abs(py - BY1))) / 1.2, 0, 1) * (px > 3 && px < 61 ? 1 : 0));
      st.bgR[o] = bg[0] + (gl[0] - bg[0]) * a;
      st.bgG[o] = bg[1] + (gl[1] - bg[1]) * a;
      st.bgB[o] = bg[2] + (gl[2] - bg[2]) * a;
    }
  }
}

// A stroke of the segment (x0, y0)-(x1, y1) into layer L: full inside hw - sf of its middle, nothing past hw + sf.
function seg(L, x0, y0, x1, y1, hw, sf, gain) {
  const ext = hw + sf;
  const xa = max(0, floor(min(x0, x1) - ext)), xb = min(W - 1, floor(max(x0, x1) + ext));
  const ya = max(0, floor(min(y0, y1) - ext)), yb = min(H - 1, floor(max(y0, y1) + ext));
  const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy, il = l2 > 1e-9 ? 1 / l2 : 0;
  const e2 = ext * ext, inv = 1 / (2 * sf);
  for (let y = ya; y <= yb; y++) {
    const py = y + 0.5 - y0;
    for (let x = xa, o = y * W + xa; x <= xb; x++, o++) {
      const px = x + 0.5 - x0;
      let tt = (px * dx + py * dy) * il;
      tt = tt < 0 ? 0 : tt > 1 ? 1 : tt;
      const ex = px - tt * dx, ey = py - tt * dy, d2 = ex * ex + ey * ey;
      if (d2 >= e2) continue;
      let a = (ext - sqrt(d2)) * inv;
      a = a > 1 ? 1 : a;
      a = a * a * (3 - 2 * a) * gain;
      if (a > L[o]) L[o] = a;
    }
  }
}

function over(R, G, B, o, r, g, b, a) {
  R[o] += (r - R[o]) * a;
  G[o] += (g - G[o]) * a;
  B[o] += (b - B[o]) * a;
}
function blob(st, cx, cy, rad, r, g, b, al) {
  const { R, G, B } = st, ext = rad + 0.9;
  const x0 = max(0, floor(cx - ext)), x1 = min(W - 1, floor(cx + ext)), y0 = max(0, floor(cy - ext)), y1 = min(H - 1, floor(cy + ext));
  for (let y = y0; y <= y1; y++) {
    const dy = y + 0.5 - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx, a = al * cl((rad + 0.9 - sqrt(dx * dx + dy * dy)) / 1.8, 0, 1);
      if (a > 0.004) over(R, G, B, y * W + x, r, g, b, a);
    }
  }
}
function glow(st, cx, cy, sg, r, g, b, al) {
  const { R, G, B } = st, ext = 2.6 * sg, is = 1 / (2 * sg * sg);
  const x0 = max(0, floor(cx - ext)), x1 = min(W - 1, floor(cx + ext)), y0 = max(0, floor(cy - ext)), y1 = min(H - 1, floor(cy + ext));
  for (let y = y0; y <= y1; y++) {
    const dy = y + 0.5 - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx, a = al * exp(-(dx * dx + dy * dy) * is);
      if (a > 0.004) over(R, G, B, y * W + x, r, g, b, a);
    }
  }
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  if (abs(st.k[0] - st.hue) > 1e-3) {
    st.hue = st.k[0];
    buildPal(st, st.hue);
  }
  const { R, G, B, Lc, Li, Lo, Lb, Lh, pal, xin, fout, fl, head, mem } = st;
  Lc.fill(0); Li.fill(0); Lo.fill(0); Lb.fill(0); Lh.fill(0);

  // the curve, brighter where the beam has lately been
  const kf = st.kf, w = st.w;
  for (let j = 0; j <= NC; j++) {
    const u = -1 + (2 * j) / NC;
    st.cx[j] = CX + u * HALF;
    st.cy[j] = CYM - cl(fc(u, kf, w), -1.04, 1.04) * HALF;
  }
  for (let j = 0; j < NC; j++) {
    const xm = (st.cx[j] + st.cx[j + 1]) * 0.5, m = mem[cl(floor(xm), 0, W - 1)];
    seg(Lc, st.cx[j], st.cy[j], st.cx[j + 1], st.cy[j + 1], 1.0, 0.55, 0.66 + 0.34 * m);
  }

  // the two traces, newest sample against the curve box, older ones further out; the polyline slides smoothly between steps
  const sh = st.acc * RPS, dy = SUB * RPS;
  let px0 = 0, py0 = 0, px1 = 0, py1 = 0;
  for (let i = 0; i < NTR; i++) {
    const s = (head - i) & (NS - 1), off = i === 0 ? 0 : i * dy + sh;
    const xi = CX + xin[s] * HALF, xo = CX + fout[s] * HALF, yi = BY1 + off, yo = BY0 - off;
    if (i > 0) {
      seg(Li, px0, py0, xi, yi, 1.0, 0.55, 1);
      seg(Lo, px1, py1, xo, yo, 1.0, 0.55, 1);
    }
    px0 = xi; py0 = yi; px1 = xo; py1 = yo;
  }

  // the beam: up from the newest input sample to the curve, sideways to the diagonal, up to the newest output sample
  const x = xin[head], f = fout[head];
  const bx = CX + x * HALF, by = CYM - f * HALF, bd = CX + f * HALF;
  seg(Lh, bx, BY1, bx, by, 2.4, 2.4, 0.2);
  seg(Lh, bx, by, bd, by, 2.4, 2.4, 0.2);
  seg(Lh, bd, by, bd, BY0, 2.4, 2.4, 0.2);
  seg(Lb, bx, BY1, bx, by, 1.0, 0.55, 0.92);
  seg(Lb, bx, by, bd, by, 1.0, 0.55, 0.92);
  seg(Lb, bd, by, bd, BY0, 1.0, 0.55, 0.92);

  // compose
  const { bgR, bgG, bgB, lin, lout } = st;
  const cr = pal[0], cg = pal[1], cb = pal[2], br = pal[3], bg = pal[4], bb = pal[5];
  for (let y = 0, o = 0; y < H; y++) {
    const ki = (y >= BY1 ? y - BY1 : 0) * 3, ko = (y < BY0 ? BY0 - 1 - y : 0) * 3;
    for (let xx = 0; xx < W; xx++, o++) {
      let r = bgR[o], g = bgG[o], b = bgB[o], a = Lc[o];
      if (a > 0) { r += (cr - r) * a; g += (cg - g) * a; b += (cb - b) * a; }
      a = Li[o];
      if (a > 0) { r += (lin[ki] - r) * a; g += (lin[ki + 1] - g) * a; b += (lin[ki + 2] - b) * a; }
      a = Lo[o];
      if (a > 0) { r += (lout[ko] - r) * a; g += (lout[ko + 1] - g) * a; b += (lout[ko + 2] - b) * a; }
      a = Lh[o];
      if (a > 0) { r += (br - r) * a; g += (bg - g) * a; b += (bb - b) * a; }
      a = Lb[o];
      if (a > 0) { r += (br - r) * a; g += (bg - g) * a; b += (bb - b) * a; }
      R[o] = r; G[o] = g; B[o] = b;
    }
  }

  // a dot on the output trace where a fold kinked it
  for (let i = 0; i < NTR; i++) {
    const s = (head - i) & (NS - 1);
    if (fl[s] > 0) {
      const age = i * SUB + st.acc, al = pow(max(0, 1 - age / 1.5), 1.2);
      if (al > 0.02) blob(st, CX + fout[s] * HALF, BY0 - age * RPS, 1.7, pal[9], pal[10], pal[11], 0.9 * al);
    }
  }

  // the points the beam touches
  glow(st, bx, by, 3.2, br, bg, bb, 0.6);
  blob(st, bx, by, 2.0, 255, 255, 235, 1);
  glow(st, bd, by, 2.2, br, bg, bb, 0.4);
  blob(st, bd, by, 1.4, 255, 255, 235, 0.9);
  blob(st, bx, BY1, 1.6, br, bg, bb, 0.9);
  blob(st, bd, BY0, 1.6, 245, 255, 255, 0.9);

  // sparks where a fold was crossed
  for (let n = 0; n < MAXSP; n++) {
    const a = st.sa[n];
    if (a >= SLIFE) continue;
    const sx = st.sx[n], sy = st.sy[n];
    if (a < 0.24) {
      const e = 1 - a / 0.24;
      glow(st, sx, sy, 2.2 + 5 * a, pal[6], pal[7], pal[8], 0.8 * e);
      blob(st, sx, sy, 1.9 * e + 0.6, 255, 255, 235, e);
    }
    const k = pow(1 - a / SLIFE, 1.4);
    for (let j = 0; j < 4; j++) {
      const v = st.sv[n * 4 + j], an = st.sang[n * 4 + j], rr = (v * (1 - exp(-a * 6))) / 6;
      blob(st, sx + cos(an) * rr, sy + sin(an) * rr, 1.0 + 0.5 * k, pal[6], pal[7], pal[8], 0.95 * k);
    }
  }

  for (let o = 0, y = 0; y < H; y++)
    for (let xx = 0; xx < W; xx++, o++) display.setPixel(xx, y, floor(min(255, R[o])), floor(min(255, G[o])), floor(min(255, B[o])));
}
