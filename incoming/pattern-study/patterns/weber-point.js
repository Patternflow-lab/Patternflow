// ===== Patternflow pattern =====
// Title:   Weber Point
// Family:  weberpoint
// Idea:    The panel is the cost map of a Weber problem: seven demand points of changing weight drift about, every spot on the panel is charged the weighted mean of its distances to them raised to a power p, that cost is lit from the upper left as terraced ground with cream contour lines, a ring sits at the one spot where the cost is least, and a chain of Weiszfeld steps leaps from the plain average of the points towards that spot, so that at p near 1 a point which swells heavy enough swallows the ring and holds it until its weight falls back.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the location problem of Alfred Weber (1909), the three-point case of Fermat and Torricelli (about 1640, year from memory), Weiszfeld's iteration (Endre Weiszfeld, 1937), its convergence and the condition at a demand point (Harold Kuhn, 1973), the Vardi-Zhang step that does not divide by zero (Yehuda Vardi and Cun-Hui Zhang, 2000, year from memory), the Varignon frame of strings and weights (Pierre Varignon, 1687, year from memory), original, pattern round 319
// Round:   319
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Drift=0.6..3, Exponent=-0.7..2.5, Heaviness=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the whole picture round the grey axis once; at 0 the low ground is plum and climbs through magenta and rose, the contour lines and the ring are cream, the demand points are pale aqua and the chain of steps is gold.
// Knob 2: Drift. 0.6 to 3, opening at 2. How fast the seven points wander, each on its own path of three slow waves; at 0.6 a point crosses the panel in about two minutes, at 3 in about twenty seconds. The weights keep their own pace.
// Knob 3: Exponent. -0.7 to 2.5, opening at 0, which is p = 1.5. The power of the distances is p = 1.5 plus the knob, held at 1 below -0.5, so from 1 at the left end to 4 at the right. At 1 the cost is the plain sum of distances and a heavy point holds the ring; at 2 the ground is a round bowl whose bottom is the average and the chain gets there in one step; towards 4 the bowl is pulled round to the circle that just holds every point.
// Knob 4: Heaviness. -1 to 1, opening at 0.06. How unequal the weights are. At -1 every point weighs the same and the ring stays among them; higher, every few seconds one point swells to many times the rest, and where it outweighs the pull of the others at p near 1 it takes the ring.
//
// What the picture is. Seven demand points p_i, each with a weight w_i, drift over the panel, and every pixel x is charged
// C(x) = sum w_i |x - p_i|^p. What is drawn is not C but M = (C / sum w)^(1/p), the power mean of the distances in LED. It has
// the unit of a length and a slope never above 1, so a contour line keeps its spacing when p moves. Lines are drawn at
// every 6.5 LED of M on the absolute value, so a new loop is born round the ring each time the minimum climbs through a
// multiple of it. Where the ground is gentle and the lines would stand more than 5.5 LED apart, a second tier of lines half that
// far apart fades in between them, as on a survey map. The width of a line is divided by the slope of M, which keeps it
// near two LED wide whether the ground is steep or flat. The ground colour climbs from plum with the height of M above its
// own minimum, and it is shaded as relief lit from the upper left, so a cone at a demand point shows as a dimple.
// The low point of the map is x*, the Weber point. It is found by Weiszfeld's iteration, started where it stopped on the
// last frame and run twenty steps a frame: each step moves x to the mean of the demand points weighted by w_i |x - p_i|^(p-2).
// For p = 2 that is one step to the centroid. For p above 2 the step is shortened by 1/(p - 1), or it overshoots and rings
// (on two points at p = 4 the plain step is -2 times the error, so it grows). Where x lands on a demand point the weight
// is infinite, so the squared distance has 0.25 added before the power. That is the cost with the cone at every point
// rounded off by half an LED, and it is the only place the iteration differs from Weiszfeld's. The consequence is
// that at p = 1 the minimum sits within an LED of a point that holds it and never exactly on it. This is a small epsilon,
// not the Vardi-Zhang step, which would stand on the point and test the condition there. A point holds the ring when its
// weight is at least the length of the pull of all the others, w_i >= |sum_j w_j (p_j - p_i) / |p_j - p_i||. That is the exact form of
// "heavier than the rest put together", Kuhn's condition for the optimum to be a demand point; the picture does not test it,
// the iteration finds it.
// The chain: every 2 to 5 seconds a run starts at the weighted centroid, the p = 2 answer, marked by a gold ring, and takes a
// Weiszfeld step every 0.2 s, a gold dot at each landing and a line between dots, brighter for the newer, until a step is under
// 0.15 LED or it has taken thirteen. It lands in a step or two where the optimum is in the open and crawls where a point
// nearly holds it, each step being about |sum| / w_i of the last. Thin strings run from every point to the ring, brighter
// for the one that pulls harder, w_i |x - p_i|^(p - 1), which at p = 1 is only the weight: the Varignon frame with
// the weights hanging through holes.
// Weights: w_i = b_i (1 + A s_i). b_i breathes between 0.4 and 2.5 times itself at the top of the Heaviness knob and stays 1 at
// the bottom. A is 20 times the square of the knob's share, so 0 at -1, about 5.6 at the opening and 20 at the top. s_i is a surge: every 9 to
// 25 s one point is chosen, rises over 2.5 s, holds for 4 to 10 s and falls over 4 s, so one is heavy about half the time and sometimes two.
// The paths are three waves a point and axis with periods that do not divide one another, and the weights and surges run on
// their own clock, so the picture does not come back.

const W = 64;
const H = 128;
const { floor, abs, exp, sin, cos, sqrt, pow, PI, min, max } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (v) => { v = v < 0 ? 0 : v > 1 ? 1 : v; return v * v * (3 - 2 * v); };

const N = 7;
const EPS2 = 0.25;             // the squared half LED that rounds the cone at a demand point
const STEP = 0.2;              // seconds between the chain's steps
const MAXHOP = 13;
const CAP = 196;               // the strongest channel is held under this
const SPACING = 6.5;           // LED of M between the first tier of contour lines
const RELIEF = 0.32, LX = -0.62, LY = -0.78;   // the ground is lit from the upper left
const TIERS = 2;
const GMAX = [9, 0.59, 0.295, 0.148];   // the steepest slope at which each tier keeps its lines 5.5 LED apart
const TIERA = [0.42, 0.34, 0.28, 0.22];
const LS = 120;                 // M above its minimum at which the colour ramp ends
const RING = 4.9;

// ---- the ground: plum, magenta, rose, apricot, by how far the cost is above its minimum ------------
const STOPS = [
  [0.00, 56, 22, 84],
  [0.28, 94, 30, 108],
  [0.55, 134, 44, 114],
  [0.80, 164, 78, 112],
  [1.00, 184, 112, 108],
];
const NL = 256;
const LUT = new Float32Array((NL + 1) * 3);
(function fill() {
  for (let i = 0; i <= NL; i++) {
    const x = i / NL;
    let k = 0;
    while (k < STOPS.length - 2 && x > STOPS[k + 1][0]) k++;
    const a = STOPS[k], b = STOPS[k + 1];
    const u = cl((x - a[0]) / (b[0] - a[0]), 0, 1);
    LUT[i * 3] = a[1] + (b[1] - a[1]) * u;
    LUT[i * 3 + 1] = a[2] + (b[2] - a[2]) * u;
    LUT[i * 3 + 2] = a[3] + (b[3] - a[3]) * u;
  }
})();
const LINE = [214, 196, 172];   // contour lines and the ring: cream
const DOT = [126, 214, 206];    // the demand points: pale aqua
const CORE = [226, 244, 236];
const GOLD = [214, 168, 100];   // the chain of steps and the point it starts from

// ---- hue turned about the grey axis (YIQ rotation) --------------------------------------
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
  const k3 = cl(isFinite(kv[2]) ? kv[2] : 0, -0.7, 2.5);
  return {
    hue: cl(+kv[0] || 0, 0, 1),
    speed: cl(isFinite(kv[1]) ? kv[1] : 2, 0.6, 3),
    p: max(1, 1.5 + k3),
    h: (cl(isFinite(kv[3]) ? kv[3] : 0.06, -1, 1) + 1) / 2,
  };
}

// ---- state ---------------------------------------------------------------------------
function initState(kv) {
  const kn = knobSet(kv);
  const st = {
    kn, t: 0, s: 0,
    hx: new Float64Array(N), hy: new Float64Array(N),
    ax: new Float64Array(N * 3), ay: new Float64Array(N * 3),
    wx: new Float64Array(N * 3), wy: new Float64Array(N * 3),
    fx: new Float64Array(N * 3), fy: new Float64Array(N * 3),
    px: new Float64Array(N), py: new Float64Array(N),
    w: new Float64Array(N).fill(1),
    gp: new Float64Array(N * 4),            // the breathing of each weight: two waves, frequency and phase
    sph: new Int8Array(N), stm: new Float64Array(N), shold: new Float64Array(N), sv: new Float64Array(N),
    nextSurge: 3,
    xs: 32, ys: 64,
    chain: [], chT: 0, chRest: 0, chPhase: 2, chLife: 0,
    tmp: [0, 0],
    buf: new Float32Array(W * H * 3),
    dx2: new Float64Array(N * W), dy2: new Float64Array(N * H),
    dxc: new Float64Array(N * W), dyc: new Float64Array(N * H),
    wsum: 1, wmax: 1, F: new Float64Array(N),
  };
  // homes in rows of 2, 3 and 2, so the panel is covered from the start
  const rows = [[16, 48], [10, 32, 54], [16, 48]];
  let n = 0;
  for (let r = 0; r < 3; r++) for (let c = 0; c < rows[r].length; c++, n++) {
    st.hx[n] = rows[r][c] + (Math.random() - 0.5) * 8;
    st.hy[n] = (r + 0.5) * (H / 3) + (Math.random() - 0.5) * 14;
  }
  const mix = [0.55, 0.3, 0.15], fr = [0.7, 1.2, 1.9];
  for (let i = 0; i < N; i++) {
    for (let k = 0; k < 3; k++) {
      const j = i * 3 + k;
      st.ax[j] = 15 * mix[k] * (0.7 + 0.6 * Math.random());
      st.ay[j] = 30 * mix[k] * (0.7 + 0.6 * Math.random());
      st.wx[j] = 0.045 * (1 + 2.6 * Math.random()) * fr[k];
      st.wy[j] = 0.045 * (1 + 2.6 * Math.random()) * fr[k];
      st.fx[j] = TAU * Math.random();
      st.fy[j] = TAU * Math.random();
    }
    st.gp[i * 4] = 0.052 * (0.8 + 0.8 * Math.random());
    st.gp[i * 4 + 1] = TAU * Math.random();
    st.gp[i * 4 + 2] = 0.083 * (0.8 + 0.8 * Math.random());
    st.gp[i * 4 + 3] = TAU * Math.random();
  }
  st.s = 40 * Math.random();
  placePoints(st);
  for (let i = 0; i < 400; i++) surgeStep(st, 0.1);     // the surges are already under way when the first frame comes
  st.t = 0;
  weigh(st);
  // the optimum, found from the centroid by plenty of steps
  centroid(st, st.tmp);
  st.xs = st.tmp[0]; st.ys = st.tmp[1];
  for (let i = 0; i < 160; i++) wstep(st, kn.p, st.xs, st.ys, st.tmp), (st.xs = st.tmp[0], st.ys = st.tmp[1]);
  return st;
}

function placePoints(st) {
  const s = st.s;
  for (let i = 0; i < N; i++) {
    let x = st.hx[i], y = st.hy[i];
    for (let k = 0; k < 3; k++) {
      const j = i * 3 + k;
      x += st.ax[j] * sin(st.wx[j] * s + st.fx[j]);
      y += st.ay[j] * sin(st.wy[j] * s + st.fy[j]);
    }
    st.px[i] = x; st.py[i] = y;
  }
}

function surgeStep(st, dt) {
  st.nextSurge -= dt;
  if (st.nextSurge <= 0) {
    const free = [];
    for (let i = 0; i < N; i++) if (st.sph[i] === 0) free.push(i);
    if (free.length) {
      const i = free[floor(Math.random() * free.length)];
      st.sph[i] = 1; st.stm[i] = 0; st.shold[i] = 4 + 6 * Math.random();
    }
    st.nextSurge = 9 + 16 * Math.random();
  }
  for (let i = 0; i < N; i++) {
    const ph = st.sph[i];
    if (ph === 0) { st.sv[i] = 0; continue; }
    st.stm[i] += dt;
    if (ph === 1) {
      st.sv[i] = sstep(st.stm[i] / 2.5);
      if (st.stm[i] >= 2.5) { st.sph[i] = 2; st.stm[i] = 0; }
    } else if (ph === 2) {
      st.sv[i] = 1;
      if (st.stm[i] >= st.shold[i]) { st.sph[i] = 3; st.stm[i] = 0; }
    } else {
      st.sv[i] = 1 - sstep(st.stm[i] / 4);
      if (st.stm[i] >= 4) { st.sph[i] = 0; st.sv[i] = 0; }
    }
  }
}

function weigh(st) {
  const h = st.kn.h;
  const A = 20 * h * h;
  let sw = 0, mx = 0;
  for (let i = 0; i < N; i++) {
    const g = 0.6 * sin(st.gp[i * 4] * st.t + st.gp[i * 4 + 1]) + 0.4 * sin(st.gp[i * 4 + 2] * st.t + st.gp[i * 4 + 3]);
    const w = exp(0.92 * h * g) * (1 + A * st.sv[i]);
    st.w[i] = w;
    sw += w;
    if (w > mx) mx = w;
  }
  st.wsum = sw; st.wmax = mx;
}

function centroid(st, out) {
  let sx = 0, sy = 0, sw = 0;
  for (let i = 0; i < N; i++) { sx += st.w[i] * st.px[i]; sy += st.w[i] * st.py[i]; sw += st.w[i]; }
  out[0] = sx / sw; out[1] = sy / sw;
}

// one Weiszfeld step for the cost with exponent p, from (x, y) into out
function wstep(st, p, x, y, out) {
  const q = 0.5 * (p - 2);
  let sx = 0, sy = 0, sw = 0;
  for (let i = 0; i < N; i++) {
    const dx = x - st.px[i], dy = y - st.py[i];
    const om = st.w[i] * pow(dx * dx + dy * dy + EPS2, q);
    sx += om * st.px[i]; sy += om * st.py[i]; sw += om;
  }
  const rho = p > 2 ? 1 / (p - 1) : 1;
  out[0] = x + rho * (sx / sw - x);
  out[1] = y + rho * (sy / sw - y);
}

function advance(st, dt) {
  const kn = st.kn;
  st.t += dt;
  st.s += dt * kn.speed;
  placePoints(st);
  surgeStep(st, dt);
  weigh(st);
  // the optimum
  for (let i = 0; i < 20; i++) {
    wstep(st, kn.p, st.xs, st.ys, st.tmp);
    st.xs = st.tmp[0]; st.ys = st.tmp[1];
  }
  // the chain of steps from the centroid
  const ch = st.chain;
  if (st.chPhase === 2) {
    st.chRest -= dt;
    st.chLife = cl(st.chRest / 1.2, 0, 1);
    if (st.chRest <= 0) {
      centroid(st, st.tmp);
      ch.length = 0;
      ch.push([st.tmp[0], st.tmp[1]]);
      st.chT = 0; st.chPhase = 1; st.chLife = 1;
    }
  } else {
    st.chT += dt;
    while (st.chT >= STEP && st.chPhase === 1) {
      st.chT -= STEP;
      const last = ch[ch.length - 1];
      wstep(st, kn.p, last[0], last[1], st.tmp);
      const hop = sqrt((st.tmp[0] - last[0]) ** 2 + (st.tmp[1] - last[1]) ** 2);
      ch.push([st.tmp[0], st.tmp[1]]);
      if (hop < 0.15 || ch.length > MAXHOP) { st.chPhase = 2; st.chRest = 1.6 + 3 * Math.random(); }
    }
  }
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params.st || (params.st = initState(kv));
  st.kn = knobSet(kv);
  const d = cl(dt || 0, 0, 0.1);
  if (d > 0) advance(st, d);
}

// ---- painting ---------------------------------------------------------------------------
let buf = null;
function blend(i, r, g, b, a) {
  const k = 1 - a;
  buf[i] = buf[i] * k + r * a;
  buf[i + 1] = buf[i + 1] * k + g * a;
  buf[i + 2] = buf[i + 2] * k + b * a;
}

// a soft disc of radius r, covered by area at its edge, with an additive halo of the same colour
function disc(cx, cy, r, col, a, halo) {
  const reach = r + (halo > 0 ? 7 : 1.5);
  const x0 = max(0, floor(cx - reach)), x1 = min(W - 1, floor(cx + reach));
  const y0 = max(0, floor(cy - reach)), y1 = min(H - 1, floor(cy + reach));
  for (let y = y0; y <= y1; y++) {
    const py = y + 0.5 - cy;
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5 - cx;
      const d = sqrt(px * px + py * py);
      const i = (y * W + x) * 3;
      if (halo > 0) {
        const hh = halo * exp(-d * d / (2 * 9 + r * r * 0.4));
        buf[i] += col[0] * hh; buf[i + 1] += col[1] * hh; buf[i + 2] += col[2] * hh;
      }
      const c = r + 0.5 - d;
      if (c > 0) blend(i, col[0], col[1], col[2], (c > 1 ? 1 : c) * a);
    }
  }
}

function ring(cx, cy, R, half, col, a) {
  const reach = R + half + 1.5;
  const x0 = max(0, floor(cx - reach)), x1 = min(W - 1, floor(cx + reach));
  const y0 = max(0, floor(cy - reach)), y1 = min(H - 1, floor(cy + reach));
  for (let y = y0; y <= y1; y++) {
    const py = y + 0.5 - cy;
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5 - cx;
      const c = half + 0.5 - abs(sqrt(px * px + py * py) - R);
      if (c > 0) blend((y * W + x) * 3, col[0], col[1], col[2], (c > 1 ? 1 : c) * a);
    }
  }
}

// a line of width wd from a to b, covered by area
function seg(ax, ay, bx, by, wd, col, a) {
  const vx = bx - ax, vy = by - ay;
  const l2 = vx * vx + vy * vy + 1e-9;
  const half = wd * 0.5;
  const x0 = max(0, floor(min(ax, bx) - half - 1)), x1 = min(W - 1, floor(max(ax, bx) + half + 1));
  const y0 = max(0, floor(min(ay, by) - half - 1)), y1 = min(H - 1, floor(max(ay, by) + half + 1));
  for (let y = y0; y <= y1; y++) {
    const py = y + 0.5;
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5;
      let u = ((px - ax) * vx + (py - ay) * vy) / l2;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const dx = px - (ax + u * vx), dy = py - (ay + u * vy);
      const c = half + 0.5 - sqrt(dx * dx + dy * dy);
      if (c > 0) blend((y * W + x) * 3, col[0], col[1], col[2], (c > 1 ? 1 : c) * a);
    }
  }
}

function paintGround(st) {
  const p = st.kn.p;
  const hp = 0.5 * p, ip = 1 / p;
  const { px, py, w, dx2, dy2, wsum } = st;
  for (let i = 0; i < N; i++) {
    for (let x = 0; x < W; x++) { const d = x + 0.5 - px[i]; dx2[i * W + x] = d * d + EPS2; }
    for (let y = 0; y < H; y++) { const d = y + 0.5 - py[i]; dy2[i * H + y] = d * d; }
  }
  // the minimum of M, to colour the climb from it
  let sMin = 0;
  for (let i = 0; i < N; i++) {
    const dx = st.xs - px[i], dy = st.ys - py[i];
    sMin += w[i] * pow(dx * dx + dy * dy + EPS2, hp);
  }
  const mMin = pow(sMin / wsum, ip);
  const iw = 1 / wsum;
  const iLS = 1 / LS;
  const iSP = 1 / SPACING;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let S = 0, Gx = 0, Gy = 0;
      for (let i = 0; i < N; i++) {
        const d2 = dx2[i * W + x] + dy2[i * H + y];
        const t = w[i] * pow(d2, hp);
        S += t;
        const tg = t / d2;
        Gx += tg * (x + 0.5 - px[i]);
        Gy += tg * (y + 0.5 - py[i]);
      }
      S *= iw;
      const M = pow(S, ip);
      const gk = (M / S) * iw;
      const mx = gk * Gx, my = gk * Gy;                      // the slope of M, each part and its length, 0 to 1
      const g = sqrt(mx * mx + my * my);
      let D = M - mMin;
      D = D < 0 ? 0 : D;
      let u = pow(D * iLS, 0.65);
      u = u > 1 ? 1 : u;
      const li = (u * NL) | 0;
      let r = LUT[li * 3], gg = LUT[li * 3 + 1], b = LUT[li * 3 + 2];
      // contour lines: one every SPACING of M everywhere, and in flat ground, where those would stand far apart,
      // lines half that far apart, then a quarter, then an eighth, each tier shown only where the slope keeps its
      // lines 5.5 LED or more from one another; every fourth line of the first tier is stronger
      const lv0 = M * iSP;
      const sh = 1 - RELIEF * (mx * LX + my * LY);
      r *= sh; gg *= sh; b *= sh;
      let a = 0;
      const gs = g > 0.04 ? g : 0.04;
      for (let t = 0; t < TIERS; t++) {
        const vis = t === 0 ? 1 : (GMAX[t] * 1.15 - g) / (GMAX[t] * 0.4);
        if (vis <= 0) break;
        const lv = lv0 * (1 << t);
        const kk = floor(lv + 0.5);
        if (kk < 1 || (t > 0 && (kk & 1) === 0)) continue;
        const major = t === 0 && kk % 4 === 0;
        const dled = abs(lv - kk) * SPACING / (gs * (1 << t));
        let c = (major ? 1.25 : t === 0 ? 0.95 : 0.8) + 0.5 - dled;
        c = c < 0 ? 0 : c > 1 ? 1 : c;
        const ca = c * (vis > 1 ? 1 : vis) * (major ? 0.62 : TIERA[t]);
        if (ca > a) a = ca;
      }
      const i = (y * W + x) * 3;
      buf[i] = r + (LINE[0] - r) * a;
      buf[i + 1] = gg + (LINE[1] - gg) * a;
      buf[i + 2] = b + (LINE[2] - b) * a;
    }
  }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  buf = st.buf;
  const kn = st.kn;
  const { px, py, w, xs, ys } = st;
  paintGround(st);

  // strings from every point to the ring, a little brighter for the harder pull
  let fs = 0;
  const F = st.F;
  for (let i = 0; i < N; i++) {
    const dx = xs - px[i], dy = ys - py[i];
    F[i] = w[i] * pow(dx * dx + dy * dy + EPS2, 0.5 * (kn.p - 1));
    fs += F[i];
  }
  for (let i = 0; i < N; i++) seg(px[i], py[i], xs, ys, 1.5, LINE, 0.1 + 0.3 * sqrt(F[i] / fs));

  // the chain of steps
  const ch = st.chain;
  if (ch.length) {
    const life = st.chLife;
    for (let k = 1; k < ch.length; k++) {
      const a = (0.25 + 0.75 * k / (ch.length - 1)) * life;
      seg(ch[k - 1][0], ch[k - 1][1], ch[k][0], ch[k][1], 1.5, GOLD, 0.16 * a);
    }
    for (let k = 1; k < ch.length; k++) {
      const a = (0.3 + 0.7 * k / (ch.length - 1)) * life;
      disc(ch[k][0], ch[k][1], 1.5, GOLD, 0.95 * a, 0);
    }
    ring(ch[0][0], ch[0][1], 2.6, 0.9, GOLD, 0.95 * life);
  }

  // the demand points
  for (let i = 0; i < N; i++) {
    const r = 1.8 + 1.9 * pow(w[i] / st.wmax, 0.6);
    disc(px[i], py[i], r, DOT, 0.95, 0.35);
    disc(px[i], py[i], r * 0.45, CORE, 0.9, 0);
  }

  // the Weber point
  ring(xs, ys, RING, 1.0, LINE, 0.95);
  disc(xs, ys, RING - 1.2, LINE, 0.0, 0.16);

  setHue(kn.hue);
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
