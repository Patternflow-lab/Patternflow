// ===== Patternflow pattern =====
// Title:   Foldback
// Family:  waveshaper
// Idea:    A wandering sum of unrelated sines is pushed through a transfer curve that slowly turns from clipping into sine folds and then into the sharper triangle and Chebyshev kinds, drawn as a construction in three stacked boxes, so a pale beam climbs from the newest input sample to the curve, runs sideways to the diagonal and climbs on to the output trace, and every fold the signal crosses throws a spark and kinks the output.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 301
// Round:   301
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Drive=0..4, Folds=4..9, Bias=-0.4..0.4
//
// Knob 1: Hue. Turns the whole palette round the wheel while the ground only sways about indigo; at 0 the curve is acid lime and the input trace magenta. The output trace is pale cyan and the beam a warm white. Each hue also drifts a little on its own, so the lime leans yellow and then green over a minute or so.
// Knob 2: Drive. 0 to 4, opening at 2. How hard the input is driven into the curve. At 0 the trace swings only part of the way out from where the bias sits, so the beam works the middle stretch of the curve; at 4 it is thrown against the walls and reflected back, so the beam sweeps the full width of the panel and crosses every fold. A slow swell and a random drift ride on top of either, and the beam never stays in one place for long.
// Knob 3: Folds. 4 to 9, opening at 4 (the minimum). How many times the curve folds, and which kind it leans towards. The left half and the right half of the curve each wander on their own from a saturating line to sine folds and on to the sharper triangle and Chebyshev kinds, and the whole curve ripples and slides sideways, so it breathes about this count and is seldom the same twice. At 9 the folds crowd and the output trace turns into a dense zigzag.
// Knob 4: Bias. -0.4 to 0.4, opening near the middle (0.06). A constant offset added to the input, which slides the trace sideways and sends it through the lopsided half of the curve, so the output is squashed towards one wall and the folds on that side come in pairs. A slow random drift moves the offset on top of the knob.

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
const PRE = 14;            // seconds run before the first frame
const HN = 28, TAUH = 22;  // the afterglow of the curve box: 28 x 28 cells of 2 LEDs, fading with this time constant in seconds
const NC = 112;            // segments of the curve
const MAXSP = 16, SLIFE = 0.5;
const FREQ = [0.71, 1.13, 1.87, 0.37, 2.71];    // Hz, with no ratio between them
const WBASE = [0.55, 0.3, 0.15, 0.25, 0.05];
const FM = [0.037, 0.053, 0.071, 0.0443, 0.0617];   // how fast each frequency wanders
const WF = [0.021, 0.034, 0.047, 0.0269, 0.0391];   // how fast each partial's level swells
const OUT = [3.5, 7, 7, 9, 9];       // time constants, in seconds, of the random drifts
const OUS = [0.3, 0.9, 0.9, 0.6, 0.6]; // and how far each strays
const RR = [7.4, 3.1, 11.3];        // the three ripples of the curve, in radians across half the box
const RA = [0.24, 0.2, 0.12];      // how deep each can get
const RF = [0.0391, 0.0287, 0.0523]; // how fast its depth swells
const RD = [0.0917, 0.0641, 0.1213];    // how fast it slides along the curve, in turns a second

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
    t: -PRE, init: false, acc: 0, k: [0, 2, 4, 0.06], ks: [0, 2, 4, 0.06],
    ph: [r(), r(), r(), r(), r()], fmp: [r(), r(), r(), r(), r()], wp: [r(), r(), r(), r(), r()], pa: [r(), r(), r(), r(), r(), r()], pc: Array.from({ length: 18 }, r), pd: [r(), r(), r(), r(), r(), r(), r(), r()],
    c: { kfL: 4, kfR: 4, wL: new Float64Array(5), wR: new Float64Array(5), ph: 0, sh: 0, gl: 1, rp: new Float64Array(3), rq: new Float64Array(3) }, sgn: 0, lastSpark: -9, o1: 0, ou: new Float64Array(5),
    xin: new Float32Array(NS), fout: new Float32Array(NS), fl: new Float32Array(NS), head: 0,
    mem: new Float32Array(W), px: 0, heat: new Float32Array(HN * HN),
    sx: new Float32Array(MAXSP), sy: new Float32Array(MAXSP), sa: new Float32Array(MAXSP).fill(9),
    sang: new Float32Array(MAXSP * 4), sv: new Float32Array(MAXSP * 4), sn: 0,
    hue: -9, pal: new Float32Array(15), lin: new Float32Array(36 * 3), lout: new Float32Array(36 * 3),
    bgR: new Float32Array(NPX), bgG: new Float32Array(NPX), bgB: new Float32Array(NPX),
    Lc: new Float32Array(NPX), Li: new Float32Array(NPX), Lo: new Float32Array(NPX), Lb: new Float32Array(NPX), Lh: new Float32Array(NPX), Lg: new Float32Array(NPX), Fi: new Float32Array(NPX), Fo: new Float32Array(NPX),
    R: new Float32Array(NPX), G: new Float32Array(NPX), B: new Float32Array(NPX),
    cx: new Float32Array(NC + 1), cy: new Float32Array(NC + 1),
  };
  const st = params.st;
  curveParams(st, 0);
}

// ---- the curve ------------------------------------------------------------
// Five kinds on a line, 0 hard clip, 1 tanh, 2 sine fold, 3 triangle fold, 4 Chebyshev. The position p along the line wanders
// on slow incommensurate sines, and each point of the curve is the blend of the two kinds beside p. Four more slow wanderers
// shift the fold pattern sideways, tilt its phase, lower its reach and ripple it, so the curve is seldom the same twice.
function curveParams(st, t) {
  const k3 = st.ks[2], pc = st.pc, c = st.c;
  c.kfL = max(2, k3 + 0.7 + st.ou[1] + 1.15 * sin(TAU * 0.0887 * t + pc[0]) + 0.75 * sin(TAU * 0.0413 * t + pc[1]));
  c.kfR = max(2, k3 + 0.7 + st.ou[2] + 1.15 * sin(TAU * 0.0763 * t + pc[14]) + 0.75 * sin(TAU * 0.0359 * t + pc[15]));
  const c0 = 2.5 + 0.35 * (k3 - 4);
  const pL = cl(c0 + st.ou[3] + 1.3 * (0.6 * sin(TAU * 0.0571 * t + pc[2]) + 0.4 * sin(TAU * 0.0217 * t + pc[3])), 0, 4);
  const pR = cl(c0 + st.ou[4] + 1.3 * (0.6 * sin(TAU * 0.0489 * t + pc[16]) + 0.4 * sin(TAU * 0.0253 * t + pc[17])), 0, 4);
  for (let i = 0; i < 5; i++) {
    c.wL[i] = max(0, 1 - abs(pL - i));
    c.wR[i] = max(0, 1 - abs(pR - i));
  }
  c.ph = 0.8 * sin(TAU * 0.0479 * t + pc[4]) + 0.5 * sin(TAU * 0.0197 * t + pc[5]);
  c.sh = 0.2 * sin(TAU * 0.0337 * t + pc[6]);
  c.gl = 0.86 + 0.14 * sin(TAU * 0.0269 * t + pc[7]);
  for (let j = 0; j < 3; j++) {
    c.rp[j] = RA[j] * (0.5 + 0.5 * sin(TAU * RF[j] * t + pc[8 + j]));
    c.rq[j] = pc[11 + j] + TAU * RD[j] * t;
  }
}
// One side of the curve, the blend of the kinds beside its position p.
function side(x, xs, kf, w, c) {
  const z = HP * kf * xs + c.ph;
  let f = 0;
  if (w[0] > 0.001) f += w[0] * cl((0.35 * kf + 0.7) * (x + c.sh), -1, 1);
  if (w[1] > 0.001) {
    const g = 0.7 * kf;
    f += (w[1] * tanh(g * (x + c.sh))) / tanh(g);
  }
  if (w[2] > 0.001) f += w[2] * sin(z);
  if (w[3] > 0.001) f += w[3] * (2 / PI) * asin(sin(z));
  if (w[4] > 0.001) f += w[4] * cos(kf * acos(xs) + c.ph);
  return f;
}
// The left half and the right half of the curve each have a kind and a fold count of their own, joined round the middle.
function fc(x, c) {
  const xs = cl(x + c.sh, -1, 1), m = sstep(-0.3, 0.3, xs);
  let f = 0;
  if (m < 0.999) f += (1 - m) * side(x, xs, c.kfL, c.wL, c);
  if (m > 0.001) f += m * side(x, xs, c.kfR, c.wR, c);
  let rs = 0, ra = 1;
  for (let j = 0; j < 3; j++) {
    rs += c.rp[j] * sin(RR[j] * xs + c.rq[j]);
    ra += c.rp[j];
  }
  return (c.gl * (f + rs)) / ra;
}
// The input is folded back at the walls of the box, with rounded corners, so a large swing reflects instead of sticking.
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 2;
const RC = 0.97, IRC = 1 / Math.asin(RC);
const lim = (z) => Math.asin(RC * sin(HP * z)) * IRC;

function simStep(st) {
  const t = (st.t += SUB), ks = st.ks, pa = st.pa;
  // the input: three sines whose pitches and levels wander, a slow swell of the whole and a slow offset
  let sig = 0;
  for (let i = 0; i < 5; i++) {
    st.ph[i] += TAU * FREQ[i] * (1 + 0.14 * sin(TAU * FM[i] * t + st.fmp[i])) * SUB;
    sig += WBASE[i] * (1 + 0.7 * sin(TAU * WF[i] * t + st.wp[i])) * sin(st.ph[i]);
  }
  const sa = 0.6 * sin(TAU * 0.0813 * t + pa[0]) + 0.4 * sin(TAU * 0.0507 * t + pa[1]);
  const sb = 0.6 * sin(TAU * 0.0396 * t + pa[2]) + 0.4 * sin(TAU * 0.0243 * t + pa[3]);
  const A = (0.56 + 0.44 * (ks[1] / 4)) * 1.7 * max(0.35, 1 + 0.45 * sa + st.ou[0]);
  // a slow random wobble rides on the offset, the way a real input never sits quite still
  const a1 = exp(-SUB / 0.8);
  st.o1 = st.o1 * a1 + 0.4 * sqrt(1 - a1 * a1) * gauss();
  const x = lim(A * sig + ks[3] + 0.3 * sb + st.o1);

  // random drifts under the sines: the swell of the input and where each half of the curve sits between kinds and fold counts
  for (let i = 0; i < 5; i++) {
    const a = exp(-SUB / OUT[i]);
    st.ou[i] = st.ou[i] * a + OUS[i] * sqrt(1 - a * a) * gauss();
  }
  curveParams(st, t);
  const f = fc(x, st.c);
  const d = fc(x + 0.012, st.c) - fc(x - 0.012, st.c);
  const sgn = d > 0.004 ? 1 : d < -0.004 ? -1 : 0;
  let flash = 0;
  if (sgn !== 0) {
    if (st.sgn !== 0 && sgn !== st.sgn && t - st.lastSpark > 0.13) {
      flash = 1;
      st.lastSpark = t;
      const n = st.sn;
      st.sn = (n + 1) % MAXSP;
      st.sx[n] = CX + x * HALF;
      st.sy[n] = CYM - f * HALF;
      st.sa[n] = 0;
      const a0 = Math.random() * TAU;
      for (let j = 0; j < 3; j++) {
        st.sang[n * 4 + j] = a0 + j * 2.1 + (Math.random() - 0.5) * 0.9;
        st.sv[n * 4 + j] = 38 + Math.random() * 40;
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

  // the afterglow remembers where on the curve the beam has been, so earlier shapes of the curve fade out behind it
  const heat = st.heat, hd = exp(-SUB / TAUH);
  for (let i = 0; i < HN * HN; i++) heat[i] *= hd;
  const hx = (x + 1) * 14 - 0.5, hy = (1 - f) * 14 - 0.5;
  for (let j = max(0, floor(hy) - 1); j <= min(HN - 1, floor(hy) + 2); j++)
    for (let i = max(0, floor(hx) - 1); i <= min(HN - 1, floor(hx) + 2); i++) {
      const ex = i - hx, ey = j - hy;
      heat[j * HN + i] += 2.4 * SUB * exp(-(ex * ex + ey * ey) / 1.1);
    }

  st.head = (st.head + 1) & (NS - 1);
  st.xin[st.head] = x;
  st.fout[st.head] = f;
  st.fl[st.head] = flash;
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0, 4), cl(kv[2], 4, 9), cl(kv[3], -0.4, 0.4)];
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
// The four hues each drift a little way on their own on slow incommensurate sines, so the lime leans yellow and then green,
// the magenta leans violet and then rose, and no two minutes wear quite the same palette.
const HDA = [0.06, 0.06, 0.05, 0.04], HDF = [0.0231, 0.0193, 0.0263, 0.0171], HDG = [0.0137, 0.0113, 0.0157, 0.0097];
function palette(st, h) {
  const P = st.pal, t = st.t, pd = st.pd;
  const dr = (i) => HDA[i] * (0.6 * sin(TAU * HDF[i] * t + pd[2 * i]) + 0.4 * sin(TAU * HDG[i] * t + pd[2 * i + 1]));
  const hl = h + dr(0), hm = h + dr(1), hc = h + dr(2), hb = h + dr(3);
  hsv(0.2 + hl, 0.8, 1, P, 0);     // the curve, acid lime
  hsv(0.16 + hb, 0.24, 1, P, 3);   // the beam, a warm white
  hsv(0.17 + hl, 0.3, 1, P, 6);    // sparks
  hsv(0.5 + hc, 0.3, 1, P, 9);     // the output trace head
  hsv(0.27 + hl, 0.85, 0.8, P, 12); // the afterglow of the curve
  for (let k = 0; k < 36; k++) {
    const b = 0.36 + 0.64 * exp(-k / 13);
    dim(0.865 + hm, 0.85, b, st.lin, k * 3);
    dim(0.5 + hc, 0.4, b, st.lout, k * 3);
  }
}
function buildBg(st, h) {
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
    buildBg(st, st.hue);
  }
  palette(st, st.hue);
  const { R, G, B, Lc, Li, Lo, Lb, Lh, pal, xin, fout, fl, head, mem } = st;
  Lc.fill(0); Li.fill(0); Lo.fill(0); Lb.fill(0); Lh.fill(0);

  // the afterglow, interpolated from its cells to the LEDs of the curve box
  const { Lg, heat } = st;
  for (let y = BY0; y < BY1; y++) {
    const v = (y - BY0 + 0.5) / 2 - 0.5, j0 = floor(v), fy = v - j0, r0 = cl(j0, 0, HN - 1) * HN, r1 = cl(j0 + 1, 0, HN - 1) * HN;
    for (let x = CX - HALF; x < CX + HALF; x++) {
      const u = (x - (CX - HALF) + 0.5) / 2 - 0.5, i0 = floor(u), fx = u - i0, a0 = cl(i0, 0, HN - 1), a1 = cl(i0 + 1, 0, HN - 1);
      const h = (heat[r0 + a0] * (1 - fx) + heat[r0 + a1] * fx) * (1 - fy) + (heat[r1 + a0] * (1 - fx) + heat[r1 + a1] * fx) * fy;
      Lg[y * W + x] = (0.62 * h) / (h + 1.4);
    }
  }

  // the curve, brighter where the beam has lately been
  for (let j = 0; j <= NC; j++) {
    const u = -1 + (2 * j) / NC;
    st.cx[j] = CX + u * HALF;
    st.cy[j] = CYM - cl(fc(u, st.c), -1.04, 1.04) * HALF;
  }
  for (let j = 0; j < NC; j++) {
    const xm = (st.cx[j] + st.cx[j + 1]) * 0.5, m = mem[cl(floor(xm), 0, W - 1)];
    seg(Lc, st.cx[j], st.cy[j], st.cx[j + 1], st.cy[j + 1], 1.0, 0.55, 0.66 + 0.34 * m);
  }

  // the fill between the middle line and each trace, row by row
  const { Fi, Fo } = st, dyr = SUB * RPS, shr = st.acc * RPS;
  Fi.fill(0); Fo.fill(0);
  for (let k = 0; k < 36; k++) {
    const idx = max(0, (k + 0.5 - shr) / dyr), i0 = floor(idx), fr = idx - i0;
    const s0 = (head - i0) & (NS - 1), s1 = (head - i0 - 1) & (NS - 1);
    const xi = CX + (xin[s0] + (xin[s1] - xin[s0]) * fr) * HALF, xo = CX + (fout[s0] + (fout[s1] - fout[s0]) * fr) * HALF;
    const yi = BY1 + k, yo = BY0 - 1 - k;
    const li = min(CX, xi), hi = max(CX, xi), lo = min(CX, xo), ho = max(CX, xo);
    for (let x = 0; x < W; x++) {
      const xc = x + 0.5;
      Fi[yi * W + x] = 0.26 * cl(min(xc - li, hi - xc) + 0.5, 0, 1);
      Fo[yo * W + x] = 0.26 * cl(min(xc - lo, ho - xc) + 0.5, 0, 1);
    }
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
  seg(Lh, bx, BY1, bx, by, 2.2, 2.2, 0.08);
  seg(Lh, bx, by, bd, by, 2.2, 2.2, 0.08);
  seg(Lh, bd, by, bd, BY0, 2.2, 2.2, 0.08);
  seg(Lb, bx, BY1, bx, by, 0.9, 0.4, 0.94);
  seg(Lb, bx, by, bd, by, 0.9, 0.4, 0.94);
  seg(Lb, bd, by, bd, BY0, 0.9, 0.4, 0.94);

  // compose
  const { bgR, bgG, bgB, lin, lout } = st;
  const cr = pal[0], cg = pal[1], cb = pal[2], br = pal[3], bg = pal[4], bb = pal[5], gr = pal[12], gg = pal[13], gb = pal[14];
  for (let y = 0, o = 0; y < H; y++) {
    const ki = (y >= BY1 ? y - BY1 : 0) * 3, ko = (y < BY0 ? BY0 - 1 - y : 0) * 3;
    for (let xx = 0; xx < W; xx++, o++) {
      let r = bgR[o], g = bgG[o], b = bgB[o], a = Lg[o];
      if (a > 0) { r += (gr - r) * a; g += (gg - g) * a; b += (gb - b) * a; }
      a = Lc[o];
      if (a > 0) { r += (cr - r) * a; g += (cg - g) * a; b += (cb - b) * a; }
      a = Fi[o];
      if (a > 0) { r += (lin[ki] - r) * a; g += (lin[ki + 1] - g) * a; b += (lin[ki + 2] - b) * a; }
      a = Fo[o];
      if (a > 0) { r += (lout[ko] - r) * a; g += (lout[ko + 1] - g) * a; b += (lout[ko + 2] - b) * a; }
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
    const k = 1 - a / SLIFE;
    if (k < 0.4) continue;
    for (let j = 0; j < 3; j++) {
      const v = st.sv[n * 4 + j], an = st.sang[n * 4 + j], rr = (v * (1 - exp(-a * 5))) / 5;
      blob(st, sx + cos(an) * rr, sy + sin(an) * rr, 1.0 + 0.5 * k, pal[6], pal[7], pal[8], 0.95 * min(1, k * 1.5));
    }
  }

  for (let o = 0, y = 0; y < H; y++)
    for (let xx = 0; xx < W; xx++, o++) display.setPixel(xx, y, floor(min(255, R[o])), floor(min(255, G[o])), floor(min(255, B[o])));
}
