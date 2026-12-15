// ===== Patternflow pattern =====
// Title:   Gibbs Staircase
// Family:  gibbssampler
// Idea:    Seven Gibbs-sampler chains walk axis-aligned staircases over a drifting landscape of four tilted Gaussian ridges, each move an exact redraw of one coordinate from its conditional density, so the steps are tiny along a narrow slanted ridge, and now and then a chain draws one long straight leg across the empty gap into another ridge, while its visits slowly paint a warm glow into the landscape.
// Author:  patternflow-lab
// Date:    2026-11-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Gibbs sampler (Stuart Geman and Donald Geman, 1984, named for the Gibbs distribution of J. Willard Gibbs's statistical mechanics; Alan Gelfand and Adrian Smith, 1990, brought it to general Bayesian computation), the exact conditionals of a bivariate Gaussian mixture, original code, pattern round 281
// Round:   281
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Pace=0.4..3, Tilt=-1..1, Gap=-1..1
//
// Knob 1: Hue. Turns the whole palette once round the wheel: indigo through violet and rose to amber for the landscape, and gold, aqua, pink, lime, sky, orange and green for the seven chains, at 0; the same set a quarter of the way round at 0.25; the start again at 1.
// Knob 2: Pace. 0.4 to 3, opening at 2. Steps a second for each chain: 0.34 at 0.4, 1.7 at the opening, 2.55 at 3, before the bursts that lift a chain to up to 3.4 times its rate for a second or two. A step is two moves, one horizontal and one vertical, so the opening draws about 3.4 segments a second per chain, each segment drawn in over at most 0.2 s.
// Knob 3: Tilt. -1 to 1, opening at 0. The largest correlation between x and y that a ridge reaches, which sets how elongated and slanted the ridges are and how small the stairs along them. 0.10 at -1 (nearly round ridges, a step redraws its coordinate with a spread of 3.1 LED across and 5.7 down), 0.80 at the opening (ridges 3.7 times longer than wide at their fullest tilt, spreads of 1.9 across and 3.4 down) and 0.95 at 1 (thin slanted slivers, spreads of 1.0 and 1.8). Every ridge swings between its own two slants and through upright on a clock of 93 to 174 seconds, so the sign of each tilt turns over now and then.
// Knob 4: Gap. -1 to 1, opening at 0.06. How far apart the four ridges stand. Their spacing is scaled by 0.32 at -1 (they run together into one lump and the chains cross it freely, about 4 leaps of 20 LED or more a second among the seven), 0.96 at the opening and 1 from 0.13 up (the full panel: x slots 17 LED apart, y slots 29), and from 0.1 up the ridges also narrow, to 0.74 of their width at 1, until clear dark gaps stand between them and a chain leaves its ridge about once in 45 seconds. At the opening about 0.7 leaps of 20 LED or more a second happen among the seven chains, 0.3 at 0.5 and 0.16 at 1.
//
// The model. The target is a mixture of four bivariate Gaussians with weights w, means m, widths sx and sy and correlations rho, in LED units on the 64 x 128 panel, and each of seven chains
// is a systematic-scan Gibbs sampler on it. A horizontal move redraws x from p(x | y). For a mixture that is again a mixture of Gaussians: ridge k is chosen with probability proportional to
// w_k N(y; my_k, sy_k), then x ~ N(mx_k + rho_k sx_k / sy_k (y - my_k), sx_k^2 (1 - rho_k^2)). The vertical move is the same with the axes swapped. Both draws are exact, and a draw that would leave
// the panel is made again, so the target is the mixture cut off at the panel edge. This is why the ridges stand where they do: Gibbs moves along an axis, so a chain leaps freely between two modes that
// share any part of an x range or a y range, however far apart they are the other way, and only modes that differ by about five widths on both axes are isolated. On a panel 64 wide that leaves four ridges
// about 3.5 LED wide, which is also why the Gap knob can only narrow them once they stand at their widest spacing. A chain takes a move at random intervals (mean 1 / (2 x steps a second), times a burst clock
// of two sines on periods that do not divide each other), and the move is drawn in as a 2 LED line. Every vertex of a staircase is itself a draw from the target, so each one drops a Gaussian blob of 1.7 LED,
// weighted by the time the chain stays there, on a visit map that decays with a 30 s time constant. A chain lives 40 to 110 seconds and then a new one starts from a fresh draw of the mixture, from the ridge that
// holds the fewest chains for its weight, so no ridge stays empty for long. What is drawn and not sampled: the landscape (log density, a wider glow of it and its square root, blended, with faint level lines),
// the beads, the trails (a short step fades in half a second, a long leap lingers for two) and the glow made from the visit map. The target itself drifts: means, widths, weights and correlations
// ride sines with periods of 47 to 180 seconds that do not divide each other, so the scene does not come round again.

const W = 64, H = 128, NC = 7, NK = 4;
const { floor, sqrt, exp, log, sin, cos, min, max, abs, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));

function hsv(h, s, v, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  o[0] = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  o[1] = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  o[2] = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

function randn() {
  let u = Math.random();
  if (u < 1e-9) u = 1e-9;
  return sqrt(-2 * log(u)) * cos(TAU * Math.random());
}

// ---- constants
const PRE = 45;            // seconds of model time run before the first frame
const TV = 30;             // visit map decay, seconds
const SIGB = 1.7;          // visit blob, LED
const TRAIL = 1.0;         // trail fade, seconds
const R_LOG = 4.5;         // log-density range shown, e-folds below the peak
const R_HALO = 5, HALO = 0.11;   // the wider glow: the same log taken with the squared distance scaled by 0.11
const GAIN = 2.2;          // visit map to glow
const MARGIN = 1;          // chains stay this far from the edges

// ridge k: base position in panel halves, widths, and the periods and phases of its drift (seconds). The x slots sit 15 LED apart and the y slots 28,
// the narrowest that keeps two ridges from sharing an axis range, because Gibbs steps along an axis and a chain leaps freely between modes that overlap on either one.
const COMP = [
  { bx: 0.33,  by: -0.78, sx: 3.4, sy: 6.6, fr: 1.02,  pr: 93.3,  px1: 83.1,  fx1: 0.4, px2: 47.3, fx2: 2.1, py1: 101.9, fy1: 1.3, py2: 61.7, fy2: 4.0, pw: 73.7,  fw: 0.9, ps: 131.3, fs: 0.7 },
  { bx: -0.97, by: -0.26, sx: 3.8, sy: 6.2, fr: -1.0,  pr: 109.7, px1: 97.7,  fx1: 1.9, px2: 53.9, fx2: 5.2, py1: 117.1, fy1: 3.3, py2: 67.3, fy2: 0.8, pw: 91.3,  fw: 3.7, ps: 149.9, fs: 2.9 },
  { bx: 0.97,  by: 0.26,  sx: 3.2, sy: 6.8, fr: 1.1,   pr: 127.1, px1: 113.3, fx1: 3.4, px2: 61.7, fx2: 0.3, py1: 127.3, fy1: 5.5, py2: 73.1, fy2: 2.2, pw: 109.1, fw: 5.1, ps: 163.7, fs: 4.4 },
  { bx: -0.33, by: 0.78,  sx: 3.6, sy: 6.4, fr: -1.05, pr: 151.3, px1: 131.9, fx1: 5.0, px2: 71.9, fx2: 3.9, py1: 139.7, fy1: 0.1, py2: 79.9, fy2: 5.9, pw: 127.7, fw: 2.4, ps: 113.9, fs: 6.0 },
];

// the seven chains' colours: hue offsets from the Hue knob, and saturation
const CHUE = [0.12, 0.45, 0.88, 0.22, 0.55, 0.03, 0.33];
const CSAT = [0.72, 0.68, 0.62, 0.72, 0.62, 0.8, 0.7];

function newMix() {
  const f = () => new Float64Array(NK);
  return {
    w: f(), mx: f(), my: f(), sx: f(), sy: f(), rho: f(), rx: f(), ry: f(), sdx: f(), sdy: f(),
    ca: f(), cb: f(), cc: f(), A: f(), r: f(),
  };
}

// the mixture at model time tm for the knob positions in S.k
function mixture(S, tm) {
  const M = S.M, kv = S.k;
  const rmax = kv[2] < 0 ? 0.8 + 0.7 * kv[2] : 0.8 + 0.15 * kv[2];
  const ps = cl(0.92 + 0.6 * kv[3], 0.32, 1), wsc = 0.88 - 0.16 * max(0, kv[3] - 0.1);
  let ws = 0;
  for (let k = 0; k < NK; k++) {
    const c = COMP[k];
    const px = c.bx + 0.08 * sin(TAU * tm / c.px1 + c.fx1) + 0.04 * sin(TAU * tm / c.px2 + c.fx2);
    const py = c.by + 0.07 * sin(TAU * tm / c.py1 + c.fy1) + 0.04 * sin(TAU * tm / c.py2 + c.fy2);
    M.mx[k] = 32 + 26 * ps * px;
    M.my[k] = 64 + 56 * ps * py;
    M.sx[k] = wsc * c.sx * (1 + 0.15 * sin(TAU * tm / c.ps + c.fs));
    M.sy[k] = wsc * c.sy * (1 + 0.15 * sin(TAU * tm / c.ps * 1.37 + c.fs + 2));
    const r = cl(1.25 * sin(TAU * tm / c.pr + c.fr), -1, 1) * rmax;
    M.rho[k] = r;
    M.w[k] = exp(0.42 * sin(TAU * tm / c.pw + c.fw));
    ws += M.w[k];
  }
  for (let k = 0; k < NK; k++) {
    M.w[k] /= ws;
    const r = M.rho[k], sx = M.sx[k], sy = M.sy[k], q = 1 - r * r, sq = sqrt(q);
    M.rx[k] = r * sx / sy; M.ry[k] = r * sy / sx;
    M.sdx[k] = sx * sq; M.sdy[k] = sy * sq;
    M.ca[k] = 1 / (2 * q * sx * sx);
    M.cb[k] = r / (q * sx * sy);
    M.cc[k] = 1 / (2 * q * sy * sy);
    M.A[k] = M.w[k] / (TAU * sx * sy * sq);
  }
}

// one exact Gibbs move. axis 0: v is y, return a fresh x from p(x | y). axis 1: v is x, return a fresh y from p(y | x).
function gibbs(M, axis, v) {
  const lim = axis === 0 ? W : H, r = M.r;
  let o = 0;
  for (let tries = 0; tries < 12; tries++) {
    let tot = 0;
    for (let k = 0; k < NK; k++) {
      const d = axis === 0 ? (v - M.my[k]) / M.sy[k] : (v - M.mx[k]) / M.sx[k];
      const q = M.w[k] * exp(-0.5 * d * d) / (axis === 0 ? M.sy[k] : M.sx[k]);
      r[k] = q; tot += q;
    }
    let u = Math.random() * tot, k = 0;
    while (k < NK - 1 && u > r[k]) { u -= r[k]; k++; }
    o = axis === 0 ? M.mx[k] + M.rx[k] * (v - M.my[k]) + M.sdx[k] * randn() : M.my[k] + M.ry[k] * (v - M.mx[k]) + M.sdy[k] * randn();
    if (o > MARGIN && o < lim - MARGIN) return o;
  }
  return cl(o, MARGIN, lim - MARGIN);
}

// the ridge a point sits in: the one with the largest weighted density there
function nearest(M, x, y) {
  let b = 0, bv = -1e9;
  for (let k = 0; k < NK; k++) {
    const dx = x - M.mx[k], dy = y - M.my[k];
    const lp = log(M.A[k]) - (M.ca[k] * dx * dx - M.cb[k] * dx * dy + M.cc[k] * dy * dy);
    if (lp > bv) { bv = lp; b = k; }
  }
  return b;
}

// a chain begins, or begins again after its 40 to 110 seconds: a fresh draw from the mixture, from the ridge that holds the fewest chains for its weight,
// so the walks keep spreading over every ridge even though a chain seldom leaves its own
function restart(S, c, t, skip) {
  const M = S.M, n = S.occ.fill(0);
  for (let i = 0; i < NC; i++) if (S.ch[i] !== c && !(skip >= 0 && i >= skip)) n[nearest(M, S.ch[i].x, S.ch[i].y)]++;
  let tot = 0;
  for (let k = 0; k < NK; k++) { M.r[k] = M.w[k] / (1 + 2.5 * n[k] * n[k]); tot += M.r[k]; }
  let u = Math.random() * tot, k = 0;
  while (k < NK - 1 && u > M.r[k]) { u -= M.r[k]; k++; }
  let x = 32, y = 64;
  for (let tries = 0; tries < 10; tries++) {
    const z1 = randn(), z2 = randn(), r = M.rho[k];
    x = M.mx[k] + M.sx[k] * z1; y = M.my[k] + M.sy[k] * (r * z1 + sqrt(1 - r * r) * z2);
    if (x > 3 && x < W - 3 && y > 3 && y < H - 3) break;
  }
  if (t > 0 || c.born > -1e8) S.ghosts.push({ x: c.x, y: c.y, i: c.i, t });
  c.x = cl(x, 3, W - 3); c.y = cl(y, 3, H - 3);
  c.axis = Math.random() < 0.5 ? 0 : 1;
  c.born = t; c.until = t + 40 + 70 * Math.random();
  if (c.next < t + 0.45) c.next = t + 0.45;
}

export function setup(params) {
  const ch = [];
  for (let i = 0; i < NC; i++) {
    ch.push({
      i, x: 32, y: 64, axis: i & 1, next: -PRE - Math.random(), segs: [], born: -1e9, until: 0,
      b1: 31 + 23 * Math.random() + 6 * i, b2: 47 + 29 * Math.random() + 4 * i, f1: TAU * Math.random(), f2: TAU * Math.random(),
      col: [1, 1, 1],
    });
  }
  params.s = {
    k: null, first: true, t: -PRE, M: newMix(), ch,
    V: new Float32Array(W * H), ghosts: [], occ: new Int32Array(NK),
    bR: new Float32Array(W * H), bG: new Float32Array(W * H), bB: new Float32Array(W * H),
    rr: new Float32Array(256), rg: new Float32Array(256), rb: new Float32Array(256),
    dyk: new Float64Array(NK), eyk: new Float64Array(NK),
  };
}

// drop a visit of weight a at (x, y)
function deposit(S, x, y, a) {
  const V = S.V, k = a / (TAU * SIGB * SIGB), s2 = 1 / (2 * SIGB * SIGB);
  const x0 = max(0, floor(x - 5)), x1 = min(W - 1, floor(x + 5)), y0 = max(0, floor(y - 5)), y1 = min(H - 1, floor(y + 5));
  for (let py = y0; py <= y1; py++) {
    const dy = py + 0.5 - y, ey = dy * dy;
    for (let px = x0; px <= x1; px++) {
      const dx = px + 0.5 - x;
      V[py * W + px] += k * exp(-(dx * dx + ey) * s2);
    }
  }
}

// the burst clock of a chain: 0 most of the time, up to 1 for a second or two
function burst(c, t) {
  const u = sin(TAU * t / c.b1 + c.f1) * sin(TAU * t / c.b2 + c.f2);
  return u > 0 ? u * u * 1.6 > 1 ? 1 : u * u * 1.6 : 0;
}

function step(S, dt) {
  S.t += dt;
  const t = S.t, M = S.M;
  mixture(S, t);
  const steps = 0.85 * S.k[1];
  while (S.ghosts.length && S.ghosts[0].t < t - 1) S.ghosts.shift();
  const V = S.V, dec = exp(-dt / TV);
  for (let i = 0; i < V.length; i++) V[i] *= dec;
  for (let i = 0; i < NC; i++) {
    const c = S.ch[i];
    if (t >= c.until) restart(S, c, t, -1);
    const rate = 2 * steps * (1 + 2.4 * burst(c, t));
    while (c.next <= t) {
      const intv = (0.65 + 0.7 * Math.random()) / rate;
      const t0 = c.next;
      let x1 = c.x, y1 = c.y;
      if (c.axis === 0) x1 = gibbs(M, 0, c.y);
      else y1 = gibbs(M, 1, c.x);
      const len = abs(x1 - c.x) + abs(y1 - c.y);
      const big = sm(12, 36, len), lg = sm(5, 30, len);
      c.segs.push({ x0: c.x, y0: c.y, x1, y1, t0, dur: min(0.2, 0.8 * intv), al: 1 + 0.25 * big, tau: TRAIL * (0.5 + 2.2 * lg) });
      c.x = x1; c.y = y1; c.axis ^= 1;
      c.next += intv;
      deposit(S, x1, y1, intv);
    }
    // forget what has faded
    while (c.segs.length && t - c.segs[0].t0 - c.segs[0].dur > 3.4 * c.segs[0].tau) c.segs.shift();
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) {
    S.k = [0, 2, 0, 0.06];
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] = kv[i];
  } else {
    const al = 1 - exp(-d / 0.2);
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  }
  if (S.first) {
    S.first = false;
    S.t = -PRE;
    mixture(S, S.t);
    for (let i = 0; i < NC; i++) { restart(S, S.ch[i], S.t, i); S.ch[i].until = S.t + 8 + 90 * Math.random(); }
    // run the chains forward so the first frame already has trails, a visit map and chains spread over the ridges
    let a = PRE;
    while (a > 1e-9) { const h = a > 1 / 30 ? 1 / 30 : a; step(S, h); a -= h; }
    S.t = 0;
  }
  let acc = d;
  while (acc > 1e-9) { const h = acc > 1 / 30 ? 1 / 30 : acc; step(S, h); acc -= h; }
}

// the landscape ramp: five stops of (t, hue, saturation, value), hue as a turn from the Hue knob
const STOPS = [[0, 0.68, 0.82, 0.25], [0.3, 0.73, 0.84, 0.3], [0.6, 0.81, 0.8, 0.4], [0.83, 0.94, 0.72, 0.6], [1, 1.09, 0.62, 0.8]];

// a line of one axis-aligned segment from (xa, ya) to (xb, yb): a 2 LED core laid over what is there, and a faint skirt added
function line(S, xa, ya, xb, yb, col, al) {
  const bR = S.bR, bG = S.bG, bB = S.bB;
  const lx = min(xa, xb), hx = max(xa, xb), ly = min(ya, yb), hy = max(ya, yb);
  const x0 = max(0, floor(lx - 4.5)), x1 = min(W - 1, floor(hx + 4.5)), y0 = max(0, floor(ly - 4.5)), y1 = min(H - 1, floor(hy + 4.5));
  const a1 = min(1, al);
  for (let py = y0; py <= y1; py++) {
    const cy = py + 0.5, ey = cy < ly ? ly - cy : cy > hy ? cy - hy : 0, ey2 = ey * ey;
    for (let px = x0; px <= x1; px++) {
      const cx = px + 0.5, ex = cx < lx ? lx - cx : cx > hx ? cx - hx : 0;
      const d = sqrt(ex * ex + ey2);
      if (d > 4.2) continue;
      const core = d < 0.5 ? 1 : d < 1.5 ? 1.5 - d : 0;
      const sk = 1 - d / 4.2, g = 0.2 * sk * sk * al, i = py * W + px, m = core * a1 * 0.92;
      bR[i] += (col[0] - bR[i]) * m + col[0] * g;
      bG[i] += (col[1] - bG[i]) * m + col[1] * g;
      bB[i] += (col[2] - bB[i]) * m + col[2] * g;
    }
  }
}

// a bead: a bright core with a halo, white-hot at its middle
function bead(S, x, y, col, al) {
  const bR = S.bR, bG = S.bG, bB = S.bB;
  const x0 = max(0, floor(x - 6)), x1 = min(W - 1, floor(x + 6)), y0 = max(0, floor(y - 6)), y1 = min(H - 1, floor(y + 6));
  for (let py = y0; py <= y1; py++) {
    const dy = py + 0.5 - y;
    for (let px = x0; px <= x1; px++) {
      const dx = px + 0.5 - x, r = sqrt(dx * dx + dy * dy);
      if (r > 6) continue;
      const core = r < 1 ? 1 : r < 2.2 ? (2.2 - r) / 1.2 : 0;
      const halo = 0.42 * exp(-r * r / 6);
      const i = py * W + px, wh = core * core * 0.55, cr = core * al, hl = halo * al;
      bR[i] += (col[0] + (1 - col[0]) * wh - bR[i]) * cr + col[0] * hl;
      bG[i] += (col[1] + (1 - col[1]) * wh - bG[i]) * cr + col[1] * hl;
      bB[i] += (col[2] + (1 - col[2]) * wh - bB[i]) * cr + col[2] * hl;
    }
  }
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const M = S.M, t = S.t, hk = S.k[0];
  const { bR, bG, bB, rr, rg, rb, V } = S;
  const C = [0, 0, 0];
  for (let i = 0; i < 256; i++) {
    const u = i / 255;
    let s = 0;
    while (s < STOPS.length - 2 && u > STOPS[s + 1][0]) s++;
    const a = STOPS[s], b = STOPS[s + 1], f = cl((u - a[0]) / (b[0] - a[0]), 0, 1);
    hsv(hk + a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, a[3] + (b[3] - a[3]) * f, C);
    rr[i] = C[0]; rg[i] = C[1]; rb[i] = C[2];
  }
  const glow = [0, 0, 0];
  hsv(hk + 1.08, 0.75, 1, glow);
  // landscape: the density seen three ways (its log, a wider log that fills the panel with halo, its square root for bright cores), faint level lines, the visit glow on top
  let pk = 0;
  for (let k = 0; k < NK; k++) if (M.A[k] > pk) pk = M.A[k];
  const ipk = 1 / pk, ca = M.ca, cb = M.cb, cc = M.cc, A = M.A, mx = M.mx, my = M.my;
  const dyk = S.dyk, eyk = S.eyk;
  for (let py = 0; py < H; py++) {
    const cy = py + 0.5;
    for (let k = 0; k < NK; k++) { dyk[k] = cy - my[k]; eyk[k] = cc[k] * dyk[k] * dyk[k]; }
    for (let px = 0; px < W; px++) {
      const cx = px + 0.5;
      let f = 0, fh = 0;
      for (let k = 0; k < NK; k++) {
        const dx = cx - mx[k], q = ca[k] * dx * dx - cb[k] * dx * dyk[k] + eyk[k];
        f += A[k] * exp(-q);
        fh += A[k] * exp(-HALO * q);
      }
      f *= ipk; fh *= ipk;
      const l1 = cl(1 + log(f + 1e-9) / R_LOG, 0, 1), lh = cl(1 + log(fh + 1e-9) / R_HALO, 0, 1), l2 = sqrt(f > 1 ? 1 : f);
      const lv = 0.3 * l1 + 0.36 * lh + 0.34 * l2;
      const cr = cos(TAU * 6 * l1), ring = 1 + (cr > 0.8 ? 0.55 * (cr - 0.8) : 0) * l1;
      const i = py * W + px, idx = floor(Math.pow(cl(lv, 0, 1), 0.72) * 255);
      const vd = 1 - exp(-V[i] * GAIN);
      bR[i] = rr[idx] * ring + glow[0] * 0.4 * vd;
      bG[i] = rg[idx] * ring + glow[1] * 0.4 * vd;
      bB[i] = rb[idx] * ring + glow[2] * 0.4 * vd;
    }
  }
  // chains: trails, then beads
  for (let i = 0; i < NC; i++) {
    const c = S.ch[i];
    hsv(hk + CHUE[i], CSAT[i], 1, c.col);
    const segs = c.segs;
    let hx = c.x, hy = c.y;
    for (let s = 0; s < segs.length; s++) {
      const g = segs[s];
      const p = cl((t - g.t0) / g.dur, 0, 1);
      const xe = g.x0 + (g.x1 - g.x0) * p, ye = g.y0 + (g.y1 - g.y0) * p;
      const age = t - g.t0 - g.dur;
      const al = (age <= 0 ? 1 : exp(-age / g.tau)) * g.al;
      if (s === segs.length - 1) { hx = xe; hy = ye; }
      if (al < 0.03) continue;
      line(S, g.x0, g.y0, xe, ye, c.col, al);
    }
    bead(S, hx, hy, c.col, sm(0, 0.8, t - c.born));
  }
  for (let i = 0; i < S.ghosts.length; i++) {
    const g = S.ghosts[i], al = 1 - (t - g.t) / 0.5;
    if (al > 0) bead(S, g.x, g.y, S.ch[g.i].col, al);
  }
  // out, with a soft shoulder
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      let r = bR[i], g = bG[i], b = bB[i];
      const m = max(r, g, b);
      if (m > 0.85) { const q = (0.85 + 0.15 * (1 - exp(-(m - 0.85) / 0.15))) / m; r *= q; g *= q; b *= q; }
      display.setPixel(x, y, (r * 255) | 0, (g * 255) | 0, (b * 255) | 0);
    }
  }
}
