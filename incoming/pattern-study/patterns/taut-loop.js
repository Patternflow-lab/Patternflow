// ===== Patternflow pattern =====
// Title:   Taut Loop
// Family:  activecontour
// Idea:    A closed loop of 110 beaded nodes, an elastic band blown up with a fixed amount of gas, is dragged through a drifting, morphing scene of a kidney, a bar, a horseshoe and a star: it hugs their edges, spans a notch until tension wins, jumps a narrow gap to the next shape, and drops afresh if it tangles.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: active contour models (snakes), Michael Kass, Andrew Witkin and Demetri Terzopoulos, 1987; the balloon force is Laurent Cohen, 1991
// Round:   299
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Tension=0..4, Pull=-1..1, Drift=-1..1
//
// Knob 1: Hue. Turns the palette round the wheel. At 0 the loop is gold where it bends outward, magenta where it bends in and pale where it runs straight, over slate-teal shapes on a deep teal ground; the ground only sways between teal and blue as the knob turns, so it never goes brown.
// Knob 2: Tension. 0 to 4, opening at 2. Elasticity against stiffness. At 0 the band is slack and stiff, so it lies along whatever it catches in smooth long curves and keeps hold of it; at 4 it is a taut elastic, round and small, that cuts straight across a notch and slips off a shape early.
// Knob 3: Pull. -1 to 1, opening at 0. The image force against the balloon. At -1 the gas wins: the loop swells into a big smooth ring and slides over the edges it meets; at 1 the edges win: it shrinks onto whatever it catches, follows it round and lets go late.
// Knob 4: Drift. -1 to 1, opening at the middle. How fast the shapes move, turn and morph, 0.4 times a base speed at -1, 1.4 times at the middle and 3.9 times at 1; fast drift drags the loop off its edges before it can settle.

const W = 64, H = 128, NPX = W * H;
const GW = 32, GH = 64, NG = GW * GH;
const N = 110;
const { floor, min, max, abs, exp, sqrt, sin, cos, tanh, atan2, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---- colour ---------------------------------------------------------------
function hsv(h, s, v, out, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  out[o] = (i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p) * 255;
  out[o + 1] = (i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p) * 255;
  out[o + 2] = (i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p) * 255;
}

// ---- the scene ------------------------------------------------------------
// Four soft-edged shapes, each wandering on periods (seconds at Drift 1) that share no factor, so the
// scene does not come round again. Per shape: x1 x2 y1 y2 rotation wobble size m1 m2 level x3 y3.
const BX = [24, 42, 24, 41], BY = [34, 46, 84, 96], AX = [15, 15, 15, 15], AY = [30, 30, 30, 30];
const PER = [
  [83.1, 47.3, 61.7, 109.3, 71.9, 37.7, 53.3, 41.9, 97.1, 59.3, 131.7, 23.9],
  [97.3, 43.7, 57.1, 127.9, 79.3, 33.1, 67.7, 51.3, 73.1, 89.9, 37.9, 113.3],
  [67.9, 53.9, 79.7, 41.3, 89.3, 47.9, 61.1, 71.3, 31.7, 103.7, 107.9, 27.7],
  [59.9, 73.3, 49.7, 91.1, 63.7, 39.1, 79.9, 29.3, 83.9, 69.7, 101.3, 35.3],
];
const NSH = 4;
const EDGE = 1.7;       // half width of a shape's soft edge, LEDs

function sceneAt(st, T) {
  const ph = st.ph, s = st.sh;
  for (let k = 0; k < NSH; k++) {
    const p = PER[k], o = k * 12;
    const w = (i, c) => sin((TAU * T) / p[i] + ph[o + c]);
    s.cx[k] = BX[k] + AX[k] * (0.5 * w(0, 0) + 0.3 * w(1, 1) + 0.2 * w(10, 10));
    s.cy[k] = BY[k] + AY[k] * (0.5 * w(2, 2) + 0.3 * w(3, 3) + 0.2 * w(11, 11));
    const th = ph[o + 4] + (TAU * T) / p[4] + 0.8 * w(5, 5);
    s.ct[k] = cos(th);
    s.sn[k] = sin(th);
    s.sz[k] = 1 + 0.22 * w(6, 6);
    s.m1[k] = w(7, 7);
    s.m2[k] = w(8, 8);
    s.lv[k] = 0.78 + 0.22 * w(9, 9);
  }
}

// signed distances, in the shape's own frame (qx, qy), negative inside
function smax(a, b, k) {
  const h = max(k - abs(a - b), 0) / k;
  return max(a, b) + h * h * k * 0.25;
}
const STAR_N = 7;
const AN = PI / STAR_N, ACX = cos(AN), ACY = sin(AN);
function sdKidney(qx, qy, sz, m) {
  const R = 14 * sz, ox = R * (0.78 + 0.3 * m), r2 = 0.58 * R;
  const d1 = sqrt(qx * qx + qy * qy) - R;
  const dx = qx - ox, d2 = sqrt(dx * dx + qy * qy) - r2;
  return smax(d1, -d2, 3);
}
function sdBar(qx, qy, sz, m1, m2) {
  const hl = 19 * sz, ht = 4.4 + 1.1 * m2, rr = min(ht, 3);
  const y = qy - 9 * m1 * (qx / hl) * (qx / hl);
  const ax = abs(qx) - (hl - rr), ay = abs(y) - (ht - rr);
  const ox = ax > 0 ? ax : 0, oy = ay > 0 ? ay : 0;
  return sqrt(ox * ox + oy * oy) + min(max(ax, ay), 0) - rr;
}
function sdHorse(qx, qy, sz, m) {
  const R = 12.5 * sz, t = 3.1 * sz, gw = 5.8 + 2.6 * m;
  const dr = abs(sqrt(qx * qx + qy * qy) - R) - t;
  const bx = abs(qx - R) - (t + 4), by = abs(qy) - gw * 0.5;
  const ox = bx > 0 ? bx : 0, oy = by > 0 ? by : 0;
  const dg = sqrt(ox * ox + oy * oy) + min(max(bx, by), 0);
  return smax(dr, -dg, 1.2);
}
function sdStar(qx, qy, sz, m) {
  const r = 15.5 * sz, mm = 3 + m, en = PI / mm, ecx = cos(en), ecy = sin(en);
  let a = atan2(qx, qy);
  a -= 2 * AN * floor(a / (2 * AN));
  const bn = a - AN, l = sqrt(qx * qx + qy * qy);
  let px = l * cos(bn) - r * ACX, py = l * abs(sin(bn)) - r * ACY;
  const c = cl(-(px * ecx + py * ecy), 0, (r * ACY) / ecy);
  px += ecx * c;
  py += ecy * c;
  const d = sqrt(px * px + py * py);
  return px > 0 ? d : -d;
}
const BRAD = [26, 28, 22, 20];

// The dim scene image on a 32 x 64 grid, two LEDs a cell, cell centres at 2i + 1.
function buildImage(st) {
  const I = st.I, s = st.sh;
  I.fill(0);
  for (let k = 0; k < NSH; k++) {
    const cx = s.cx[k], cy = s.cy[k], ct = s.ct[k], sn = s.sn[k], sz = s.sz[k], m1 = s.m1[k], m2 = s.m2[k], lv = s.lv[k];
    const br = BRAD[k] * sz + EDGE + 1;
    const i0 = max(0, floor((cx - br - 1) / 2)), i1 = min(GW - 1, floor((cx + br - 1) / 2) + 1);
    const j0 = max(0, floor((cy - br - 1) / 2)), j1 = min(GH - 1, floor((cy + br - 1) / 2) + 1);
    for (let j = j0; j <= j1; j++) {
      const py = 2 * j + 1 - cy;
      for (let i = i0; i <= i1; i++) {
        const px = 2 * i + 1 - cx;
        const qx = px * ct + py * sn, qy = -px * sn + py * ct;
        const d = k === 0 ? sdKidney(qx, qy, sz, m1) : k === 1 ? sdBar(qx, qy, sz, m1, m2) : k === 2 ? sdHorse(qx, qy, sz, m1) : sdStar(qx, qy, sz, m1);
        if (d > EDGE) continue;
        const v = lv * (1 - sstep(-EDGE, EDGE, d)), o = j * GW + i;
        if (v > I[o]) I[o] = v;
      }
    }
  }
}

// One pass of the binomial 1 4 6 4 1 over both axes, edges held.
function blur5(src, dst, tmp) {
  for (let j = 0; j < GH; j++) {
    const r = j * GW;
    for (let i = 0; i < GW; i++) {
      const a = src[r + max(0, i - 2)], b = src[r + max(0, i - 1)], c = src[r + i], d = src[r + min(GW - 1, i + 1)], e = src[r + min(GW - 1, i + 2)];
      tmp[r + i] = (a + 4 * b + 6 * c + 4 * d + e) * 0.0625;
    }
  }
  for (let j = 0; j < GH; j++) {
    const r0 = max(0, j - 2) * GW, r1 = max(0, j - 1) * GW, r2 = j * GW, r3 = min(GH - 1, j + 1) * GW, r4 = min(GH - 1, j + 2) * GW;
    for (let i = 0; i < GW; i++) dst[r2 + i] = (tmp[r0 + i] + 4 * tmp[r1 + i] + 6 * tmp[r2 + i] + 4 * tmp[r3 + i] + tmp[r4 + i]) * 0.0625;
  }
}

// G * I, the edge energy E^2 = |grad(G * I)|^2, and the force field F = grad E^2 per LED, scaled so that
// the pull on a clean edge is about 1.
const FNORM = 15;
function buildForce(st) {
  const { I, G, T1, Ex, Fx, Fy } = st;
  blur5(I, G, T1);
  for (let j = 0; j < GH; j++) {
    const ru = max(0, j - 1) * GW, rc = j * GW, rd = min(GH - 1, j + 1) * GW;
    for (let i = 0; i < GW; i++) {
      const gx = G[rc + min(GW - 1, i + 1)] - G[rc + max(0, i - 1)], gy = G[rd + i] - G[ru + i];
      Ex[rc + i] = gx * gx + gy * gy;
    }
  }
  const k = FNORM * 0.25;
  for (let j = 0; j < GH; j++) {
    const ru = max(0, j - 1) * GW, rc = j * GW, rd = min(GH - 1, j + 1) * GW;
    for (let i = 0; i < GW; i++) {
      Fx[rc + i] = (Ex[rc + min(GW - 1, i + 1)] - Ex[rc + max(0, i - 1)]) * k;
      Fy[rc + i] = (Ex[rd + i] - Ex[ru + i]) * k;
    }
  }
}
function sampleF(st, x, y, out) {
  const u = cl((x - 1) * 0.5, 0, GW - 1.001), v = cl((y - 1) * 0.5, 0, GH - 1.001);
  const i = floor(u), j = floor(v), fu = u - i, fv = v - j, o = j * GW + i;
  const { Fx, Fy } = st;
  const w00 = (1 - fu) * (1 - fv), w10 = fu * (1 - fv), w01 = (1 - fu) * fv, w11 = fu * fv;
  out[0] = Fx[o] * w00 + Fx[o + 1] * w10 + Fx[o + GW] * w01 + Fx[o + GW + 1] * w11;
  out[1] = Fy[o] * w00 + Fy[o + 1] * w10 + Fy[o + GW] * w01 + Fy[o + GW + 1] * w11;
}

// ---- the snake ------------------------------------------------------------
const KT = 0.06;            // how strongly the loop's centre follows its wandering target, per second
const R0 = 27;              // radius a free loop settles at, LEDs, where its gas pressure balances its tension (it wanders by a third)
const HSTEP = 1 / 30;

function reseed(st, why) {
  st.since = 0;
  const { X, Y } = st;
  const cx = 32 + 3 * (Math.random() - 0.5), cy = 64 + 6 * (Math.random() - 0.5);
  const a0 = Math.random() * TAU, rx = 30, ry = 36;
  for (let i = 0; i < N; i++) {
    const a = a0 + (TAU * i) / N;
    X[i] = cx + rx * cos(a);
    Y[i] = cy + ry * sin(a);
  }
  st.cool = 1.5;
  st.events++;
  st.why = why;
  resample(st);
}

const _tx = new Float64Array(N), _ty = new Float64Array(N);
function resample(st) {
  const { X, Y } = st;
  let per = 0;
  for (let i = 0; i < N; i++) {
    const j = i + 1 === N ? 0 : i + 1;
    st.sl[i] = sqrt((X[j] - X[i]) * (X[j] - X[i]) + (Y[j] - Y[i]) * (Y[j] - Y[i]));
    per += st.sl[i];
  }
  const step = per / N;
  let seg = 0, pos = 0;
  _tx[0] = X[0];
  _ty[0] = Y[0];
  for (let k = 1; k < N; k++) {
    const target = k * step;
    while (seg < N - 1 && pos + st.sl[seg] < target) {
      pos += st.sl[seg];
      seg++;
    }
    const j = seg + 1 === N ? 0 : seg + 1, f = st.sl[seg] > 1e-9 ? (target - pos) / st.sl[seg] : 0;
    _tx[k] = X[seg] + (X[j] - X[seg]) * f;
    _ty[k] = Y[seg] + (Y[j] - Y[seg]) * f;
  }
  X.set(_tx);
  Y.set(_ty);
}

function segsCross(ax, ay, bx, by, cx, cy, dx, dy) {
  const d1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax), d2 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
  if (d1 * d2 >= 0) return false;
  const d3 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx), d4 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
  return d3 * d4 < 0;
}
function selfCross(st) {
  const { X, Y } = st;
  for (let i = 0; i < N - 2; i++) {
    const i2 = i + 1;
    for (let j = i + 2; j < N; j++) {
      if (i === 0 && j === N - 1) continue;
      const j2 = j + 1 === N ? 0 : j + 1;
      if (segsCross(X[i], Y[i], X[i2], Y[i2], X[j], Y[j], X[j2], Y[j2])) return true;
    }
  }
  return false;
}

const COST = new Float64Array(N);
for (let m = 0; m < N; m++) COST[m] = cos((TAU * m) / N);
// The step solves (I + h(-a D2 + b D4)) v = rhs on the ring, a circulant system, by its inverse kernel.
function setKernel(st, h, a, b) {
  const { lam, ker } = st;
  for (let k = 0; k < N; k++) {
    const w = 2 - 2 * COST[k];
    lam[k] = 1 / (1 + h * (a * w + b * w * w));
  }
  for (let j = 0; j <= N >> 1; j++) {
    let s = 0;
    for (let k = 0; k < N; k++) s += COST[(k * j) % N] * lam[k];
    ker[j] = s / N;
    ker[N - j === N ? 0 : N - j] = s / N;
  }
}

const REP = 40, DMIN = 5.5, SKIP = 7;
const _f = [0, 0];
// Strands that the balloon squeezes together, as at the waist between two shapes, keep a gap instead of crossing.
function repel(st) {
  const { X, Y, gx, gy } = st;
  gx.fill(0);
  gy.fill(0);
  for (let i = 0; i < N; i++) {
    const xi = X[i], yi = Y[i];
    for (let j = i + SKIP; j < N; j++) {
      if (i + N - j < SKIP) continue;
      const dx = xi - X[j], dy = yi - Y[j];
      if (dx > DMIN || dx < -DMIN || dy > DMIN || dy < -DMIN) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 >= DMIN * DMIN) continue;
      const d = sqrt(d2) + 1e-6, f = (REP * (1 - d / DMIN)) / d;
      gx[i] += dx * f;
      gy[i] += dy * f;
      gx[j] -= dx * f;
      gy[j] -= dy * f;
    }
  }
}
function snakeStep(st, h) {
  const { X, Y, rx, ry } = st;
  const k = st.k;
  let per = 0, area = 0;
  for (let i = 0; i < N; i++) {
    const j = i + 1 === N ? 0 : i + 1;
    per += sqrt((X[j] - X[i]) * (X[j] - X[i]) + (Y[j] - Y[i]) * (Y[j] - Y[i]));
    area += X[i] * Y[j] - X[j] * Y[i];
  }
  area *= 0.5;
  st.area = area;
  st.per = per;
  const sg = area >= 0 ? 1 : -1, sp = per / N;
  const u = (k[1] - 2) * 0.5;
  const alpha = 8 * Math.pow(4, u), beta = 40 * Math.pow(3, -u);
  const kimg = 10 * Math.pow(2.4, k[2]);
  // a fixed amount of gas in the loop: the pressure falls as the area grows, so a free loop is a circle of radius R0 (a little more or less with Pull)
  const r0 = cl(R0 + st.wr, 15, 34);
  const mu = (PI * alpha * r0 * Math.pow(1.2, -k[2])) / max(abs(area), 200);
  setKernel(st, h, alpha / (sp * sp), beta / (sp * sp * sp * sp));
  const lim = 1.3;
  repel(st);
  for (let i = 0; i < N; i++) {
    const ip = i === 0 ? N - 1 : i - 1, inx = i + 1 === N ? 0 : i + 1;
    let tx = X[inx] - X[ip], ty = Y[inx] - Y[ip];
    const tl = sqrt(tx * tx + ty * ty) + 1e-9;
    tx /= tl;
    ty /= tl;
    sampleF(st, X[i], Y[i], _f);
    let fx = kimg * _f[0] + mu * sg * ty + st.gx[i], fy = kimg * _f[1] - mu * sg * tx + st.gy[i];
    const m = h * sqrt(fx * fx + fy * fy);
    if (m > lim) {
      fx *= lim / m;
      fy *= lim / m;
    }
    rx[i] = X[i] + h * fx;
    ry[i] = Y[i] + h * fy;
  }
  const ker = st.ker;
  for (let i = 0; i < N; i++) {
    let sx = 0, sy = 0;
    for (let j = 0; j < N; j++) {
      let d = i - j;
      if (d < 0) d += N;
      const c = ker[d];
      sx += c * rx[j];
      sy += c * ry[j];
    }
    st.nx[i] = sx;
    st.ny[i] = sy;
  }
  X.set(st.nx);
  Y.set(st.ny);
  // a soft tether leads the loop's centre toward a point that wanders about the panel by itself, so a loop that
  // nothing has caught still goes somewhere, and it cannot leave the panel
  let cx = 0, cy = 0;
  for (let i = 0; i < N; i++) {
    cx += X[i];
    cy += Y[i];
  }
  const tx = (32 + st.wx - cx / N) * KT * h, ty = (64 + st.wy - cy / N) * KT * h;
  for (let i = 0; i < N; i++) {
    X[i] += tx;
    Y[i] += ty;
  }
}

// ---- state ----------------------------------------------------------------
export function setup(params) {
  const ph = [];
  for (let i = 0; i < 64; i++) ph.push(Math.random() * TAU);
  const f64 = (n) => new Float64Array(n);
  params.st = {
    init: false, acc: 0, T: 0, wx: 0, wy: 0, wr: 0, k: [0, 2, 0, 0.06], dtl: 1 / 30, ph, events: 0, why: "", cool: 0, frame: 0,
    sh: { cx: f64(NSH), cy: f64(NSH), ct: f64(NSH), sn: f64(NSH), sz: f64(NSH), m1: f64(NSH), m2: f64(NSH), lv: f64(NSH) },
    I: new Float32Array(NG), G: new Float32Array(NG), T1: new Float32Array(NG), Ex: new Float32Array(NG), Fx: new Float32Array(NG), Fy: new Float32Array(NG),
    X: f64(N), Y: f64(N), gx: f64(N), gy: f64(N), rx: f64(N), ry: f64(N), nx: f64(N), ny: f64(N), sl: f64(N), lam: f64(N), ker: f64(N),
    area: 0, per: 0,
    hue: -9, col: new Float32Array(32),
    cr: new Float32Array(N + 1), cg: new Float32Array(N + 1), cb: new Float32Array(N + 1), tn: new Float32Array(N),
    D2: new Float32Array(NPX), SP: new Float32Array(NPX),
    GR: new Float32Array(NPX), GG: new Float32Array(NPX), GB: new Float32Array(NPX),
    FR: new Float32Array(NPX), FG: new Float32Array(NPX), FB: new Float32Array(NPX),
    ix0: new Int32Array(W), fxw: new Float32Array(W), iy0: new Int32Array(H), fyw: new Float32Array(H),
  };
  const st = params.st;
  for (let x = 0; x < W; x++) {
    const u = cl((x - 0.5) * 0.5, 0, GW - 1.001);
    st.ix0[x] = floor(u);
    st.fxw[x] = u - floor(u);
  }
  for (let y = 0; y < H; y++) {
    const v = cl((y - 0.5) * 0.5, 0, GH - 1.001);
    st.iy0[y] = floor(v);
    st.fyw[y] = v - floor(v);
  }
}

// One step of an Ornstein-Uhlenbeck wander: it relaxes to 0 with time constant tau and keeps a spread of sd, for ever.
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 2;
const ou = (v, h, tau, sd) => {
  const a = exp(-h / tau);
  return v * a + sd * sqrt(1 - a * a) * gauss();
};
function frameStep(st, h) {
  st.wx = ou(st.wx, h, 45, 7);
  st.wy = ou(st.wy, h, 60, 24);
  st.wr = ou(st.wr, h, 50, 4);
  st.T += h * st.drift;
  sceneAt(st, st.T);
  buildImage(st);
  buildForce(st);
  snakeStep(st, h * 0.5);
  snakeStep(st, h * 0.5);
  st.frame++;
  if (st.frame % 2 === 0) resample(st);
  st.cool -= h;
  st.since += h;
  if (st.frame % 3 === 0) {
    const { X, Y } = st;
    let cx = 0, cy = 0, far = false;
    for (let i = 0; i < N; i++) {
      cx += X[i];
      cy += Y[i];
      if (X[i] < -45 || X[i] > 109 || Y[i] < -45 || Y[i] > 173 || !(X[i] === X[i])) far = true;
    }
    cx /= N;
    cy /= N;
    if (far || cx < -6 || cx > 70 || cy < -6 || cy > 134) reseed(st, "off");
    else if (st.cool < 0) {
      if (abs(st.area) < 160 || st.per < 45) reseed(st, "collapse");
      else if (selfCross(st)) reseed(st, "cross");
    }
  }
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0, 4), cl(kv[2], -1, 1), cl(kv[3], -1, 1)];
  st.drift = 1.3 * Math.pow(3, st.k[3]);
  if (!st.init) {
    st.init = true;
    st.T = 0;
    reseed(st, "start");
    st.events = 0;
    // run until the loop has been on the scene for a while, so the first picture is a loop at work
    st.since = 0;
    for (let i = 0; i < 600 || (st.since < 9 && i < 1800); i++) frameStep(st, HSTEP);
  }
  st.dtl = cl(dt || 0, 0, 0.1);
  st.acc += st.dtl;
  while (st.acc >= HSTEP) {
    frameStep(st, HSTEP);
    st.acc -= HSTEP;
  }
}

// ---- drawing --------------------------------------------------------------
const H_CONVEX = 0.11, H_CONCAVE = 0.86;
function colours(st, hue) {
  const c = st.col, gs = 0.07 * sin(TAU * hue), gh = 0.55 + gs;
  hsv(gh, 0.9, 0.095, c, 0);              // ground
  hsv(gh + 0.01, 0.34, 0.31, c, 3);      // scene fill
  hsv(H_CONVEX + hue, 0.8, 1, c, 6);     // convex
  hsv(H_CONCAVE + hue, 0.78, 1, c, 9);   // concave
  hsv(gh - 0.03, 0.14, 1, c, 12);        // straight
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const hue = st.k[0];
  if (abs(hue - st.hue) > 1e-4) {
    st.hue = hue;
    colours(st, hue);
  }
  const { X, Y, col: c, cr, cg, cb, tn, D2, SP, GR, GG, GB, FR, FG, FB, I, ix0, fxw, iy0, fyw } = st;

  // curvature colour of each node: turning angle over the length of the segments, signed so that
  // convex is positive whichever way the loop runs, smoothed over a few nodes
  const sg = st.area >= 0 ? 1 : -1;
  for (let i = 0; i < N; i++) {
    const ip = i === 0 ? N - 1 : i - 1, inx = i + 1 === N ? 0 : i + 1;
    const ax = X[i] - X[ip], ay = Y[i] - Y[ip], bx = X[inx] - X[i], by = Y[inx] - Y[i];
    const la = sqrt(ax * ax + ay * ay) + 1e-6, lb = sqrt(bx * bx + by * by) + 1e-6;
    const turn = atan2(ax * by - ay * bx, ax * bx + ay * by);
    tn[i] = (sg * turn) / (0.5 * (la + lb));
  }
  for (let pass = 0; pass < 2; pass++) {
    let prev = tn[N - 1], first = tn[0];
    for (let i = 0; i < N; i++) {
      const cur = tn[i], nxt = i + 1 === N ? first : tn[i + 1];
      tn[i] = 0.25 * prev + 0.5 * cur + 0.25 * nxt;
      prev = cur;
    }
  }
  const sr = c[12], sgc = c[13], sb = c[14];
  for (let i = 0; i < N; i++) {
    const v = tanh(tn[i] * 18);
    const a = v > 0 ? v : -v, o = v > 0 ? 6 : 9;
    cr[i] = sr + (c[o] - sr) * a;
    cg[i] = sgc + (c[o + 1] - sgc) * a;
    cb[i] = sb + (c[o + 2] - sb) * a;
  }
  cr[N] = cr[0];
  cg[N] = cg[0];
  cb[N] = cb[0];

  // distance from every LED to the loop, and where along it
  D2.fill(1e9);
  const M = 4.5;
  for (let i = 0; i < N; i++) {
    const j = i + 1 === N ? 0 : i + 1;
    const ax = X[i], ay = Y[i], bx = X[j], by = Y[j], ex = bx - ax, ey = by - ay, l2 = ex * ex + ey * ey + 1e-9;
    const x0 = max(0, floor(min(ax, bx) - M)), x1 = min(W - 1, floor(max(ax, bx) + M)), y0 = max(0, floor(min(ay, by) - M)), y1 = min(H - 1, floor(max(ay, by) + M));
    for (let y = y0; y <= y1; y++) {
      const py = y + 0.5 - ay;
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5 - ax, t = cl((px * ex + py * ey) / l2, 0, 1), dx = px - t * ex, dy = py - t * ey, d2 = dx * dx + dy * dy, o = y * W + x;
        if (d2 < D2[o]) {
          D2[o] = d2;
          SP[o] = i + t;
        }
      }
    }
  }

  const dec = exp(-st.dtl / 0.9), dep = 1 - dec;
  const gr = c[0], gg = c[1], gb = c[2], fr = c[3] - gr, fgc = c[4] - gg, fbc = c[5] - gb;
  for (let y = 0; y < H; y++) {
    const r0 = iy0[y] * GW, r1 = min(GH - 1, iy0[y] + 1) * GW, wy = fyw[y];
    for (let x = 0; x < W; x++) {
      const o = y * W + x, a = ix0[x], b = min(GW - 1, a + 1), wx = fxw[x];
      const iv = (I[r0 + a] * (1 - wx) + I[r0 + b] * wx) * (1 - wy) + (I[r1 + a] * (1 - wx) + I[r1 + b] * wx) * wy;
      let r = gr + fr * iv, g = gg + fgc * iv, bl = gb + fbc * iv;
      const d2 = D2[o];
      let gR = GR[o] * dec, gG = GG[o] * dec, gB = GB[o] * dec;
      if (d2 < 20.25) {
        const d = sqrt(d2), core = 1 - sstep(0.7, 1.9, d), glow = 0.3 * exp(-d2 / 5.8), w = core + glow;
        const sp = SP[o], i = min(N - 1, floor(sp)), f = min(1, sp - i);
        const lr = cr[i] + (cr[i + 1] - cr[i]) * f, lg = cg[i] + (cg[i + 1] - cg[i]) * f, lb = cb[i] + (cb[i + 1] - cb[i]) * f;
        r += lr * w;
        g += lg * w;
        bl += lb * w;
        const dk = (core + 0.4 * glow) * dep * 0.6;
        gR += lr * dk;
        gG += lg * dk;
        gB += lb * dk;
      }
      GR[o] = gR;
      GG[o] = gG;
      GB[o] = gB;
      FR[o] = r + gR;
      FG[o] = g + gG;
      FB[o] = bl + gB;
    }
  }

  // a bead on every sixth node: a pale core in a ring of the loop's own colour, wider than the line
  for (let i = 0; i < N; i += 6) {
    const bx = X[i], by = Y[i], rr = cr[i], rg = cg[i], rb = cb[i];
    const x0 = max(0, floor(bx - 4)), x1 = min(W - 1, floor(bx + 4)), y0 = max(0, floor(by - 4)), y1 = min(H - 1, floor(by + 4));
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - by;
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - bx, d = sqrt(dx * dx + dy * dy), a = 1 - sstep(2.3, 3.2, d);
        if (a <= 0) continue;
        const w = 1 - sstep(0.9, 1.9, d), o = y * W + x;
        const tr = rr + (255 - rr) * w, tg = rg + (255 - rg) * w, tb = rb + (255 - rb) * w;
        FR[o] += (tr - FR[o]) * a;
        FG[o] += (tg - FG[o]) * a;
        FB[o] += (tb - FB[o]) * a;
      }
    }
  }

  for (let o = 0, y = 0; y < H; y++)
    for (let x = 0; x < W; x++, o++) display.setPixel(x, y, floor(min(255, FR[o])), floor(min(255, FG[o])), floor(min(255, FB[o])));
}
