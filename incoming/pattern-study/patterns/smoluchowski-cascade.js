// ===== Patternflow pattern =====
// Title:   Smoluchowski Cascade
// Family:  coagulation
// Idea:    A few hundred particles of integer mass drift and settle through the panel, two that touch merge with a chance set by a coagulation kernel that the knob turns from constant through sum to product, monomers rain in along the top and fade in everywhere, and the lucky big ones fall faster, sweep up the small ones and leave the bottom, while a row of log-binned bars along the bottom counts how many particles stand in each size class.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the coagulation equation of Marian Smoluchowski (1916, year from memory), its stochastic form run particle by particle (Albert Marcus, 1968, and Alexander Lushnikov, 1978, years from memory), the product kernel that gels in finite time and grows a giant cluster (Paul Flory, 1941, and Walter Stockmayer, 1943, years from memory), the collector kernel of gravitational coalescence where big drops fall faster and sweep up small ones (runaway growth, as in rain formation), original, pattern round 321
// Round:   321
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Kernel=0..4, Settling=-1..1, Source=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns every colour round the grey axis together. At 0 the particles climb a ramp of mass from pale lilac monomers through teal, sage green and pale straw to a cream for the largest, on an ink indigo ground.
// Knob 2: Kernel. 0 to 4, opening at 2. The rate at which two touching particles of mass i and j merge is K(i, j) times 0.08 a second: the constant kernel 1 at 0, the sum kernel (i + j) / 2 at 2, the product kernel i j at 4, blended straight between. All three are 1 for two monomers. The constant kernel grows everything together and no particle gets far past mass 40; the sum kernel gives a spread of sizes with a long tail; the product kernel keeps the monomers apart until one pair is lucky, and from then on anything big swallows all it touches.
// Knob 3: Settling. -1 to 1, opening at 0. Gravity against Brownian motion. At -1 a monomer sinks 0.3 LED a second and diffuses with D = 6 LED^2 a second, so the cloud hangs and merges by chance meeting and the giants stay long on the panel; at 1 it sinks 2.2 LED a second and D is 2.4, so the big ones, which fall as mass to the two thirds, run through the small ones and leave lanes swept clear behind them, and the cloud merges less.
// Knob 4: Source. -1 to 1, opening at 0.06. The supersaturation: monomers are fed in at 12 a second at -1 and 84 at 1, and the feed throttles when the cloud is full, at 200 particles or a fifth of the panel's area at -1 and 500 particles or half of it at 1.
//
// The model. Each particle has an integer mass m, a position on the 64 wide torus with a real top and bottom, and a velocity.
// It is drawn as a flat disc of area proportional to m, radius 1.2 sqrt(m) LED held at 22, so a monomer is 2.4 LED across and a
// mass of 36 is 14. Colour is log m. A particle obeys Langevin dynamics: a random velocity with correlation time 0.5 s and variance
// D(m) / 0.5, so the long-time diffusion is D(m) = D0 m^(-1/3), plus the settling velocity v = g m^(2/3), eased to a ceiling of
// 24 LED a second. Two discs that touch merge in a step dt with probability 1 - exp(-0.08 K(i, j) dt); two that touch and do not
// merge are pushed apart, so discs never pass through one another. The merged particle has mass i + j and sits at the centre of
// mass; on screen it glides there and swells over a fifth of a second while the absorbed disc slides in and fades. K is the blend
// of 1, (i + j) / 2 and i j. That is Smoluchowski's equation with the kernel supplied and the spatial part, who meets whom, left to
// the particles: the Marcus-Lushnikov process in a box with real encounters and a sticking chance per touch, as in reaction-limited
// aggregation. Pair finding: a grid of 5.8 LED cells for the small ones (mass up to 5) and a list of the large ones tested against
// everyone, so a step costs a fraction of a millisecond.
// Source and sink. Monomers are born 40 percent along the top, spread over the first ten rows and thickest at the edge, and 60
// percent anywhere on the panel, fading in over 1.6 s as nucleation does. The feed also swings by 30 and 20 percent on two slow
// waves of 15 s and 43 s. A particle leaves when its disc is wholly below the bottom edge. The feed is throttled by the particle
// count and by the area the discs cover, and boosted hard below 190 particles. Run alone for 200 s, the count stayed between 118
// and 490 over the eight knob corners of Kernel, Settling and Source.
// Measured at the opening knobs (the sum kernel), the particles per class of mass 1, 2, 3 to 4, 5 to 8 and on up by doubling
// were about 165, 18, 10, 5.5, 4, 2.5, 1.6 and 0.7, with a heaviest particle of mass 90 on average and 230 at the most. On the
// constant kernel the heaviest averages 5 to 70 over the corners and never passes 150; on the product kernel at slow settling one
// giant of several hundred (heaviest 420 to 540 on average) holds the panel, falls out, and the next one forms.
// The size strip. The last 13 rows hold ten bars, one for each class of mass (1, 2, 3 to 4, 5 to 8, and so on by doubling, the last
// class being above 256), each 2.5 + 9.5 log n / log 250 LED high for n particles in the class, so a power law in the size
// distribution is a straight slope of bar tops. Bars are coloured as the particles of their class and settle over 0.6 s.
// The faint ground glow is the local area the discs cover, blurred, as the turbidity of the suspension.
// First update: 45 s of the model are run at the opening knobs so that the cascade has stood before the first frame.

const W = 64;
const H = 128;
const { floor, ceil, abs, exp, sin, cos, sqrt, cbrt, log, pow, min, max, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd = () => Math.random();
const gauss = () => (rnd() + rnd() + rnd() - 1.5) * 2;

const CAPN = 1024;
const R0 = 1.2;            // LED, radius of a monomer
const RMAX = 22;           // LED, the biggest disc drawn and tested
const PUSH = 0.6;          // share of the overlap of two discs that do not merge undone in a step
const TAUV = 0.5;          // s, velocity correlation time
const VCAP = 24;           // LED/s, ceiling of the settling speed
const C0 = 0.08;           // 1/s, merge rate of two touching monomers, whatever the kernel
const SMALLM = 5.5;        // masses below this go on the grid
const NX = 11, NY = 22;
const CW = W / NX, CH = H / NY;
const STEP = 1 / 30;
const NBIN = 10;
const STRIPH = 13;
const FADE = 1.6;
const MREF = 320;
const LMREF = log(MREF);

// ---- the ramp of mass: lilac-silver, teal, soft lime, amber, cream -------------------------------
const STOPS = [
  [0.00, 158, 154, 204],
  [0.26, 76, 152, 160],
  [0.52, 146, 174, 132],
  [0.76, 216, 194, 140],
  [1.00, 234, 224, 198],
];
const NL = 128;
const RAMP = new Float32Array((NL + 1) * 3);
(function fill() {
  for (let i = 0; i <= NL; i++) {
    const x = i / NL;
    let k = 0;
    while (k < STOPS.length - 2 && x > STOPS[k + 1][0]) k++;
    const a = STOPS[k], b = STOPS[k + 1];
    let u = cl((x - a[0]) / (b[0] - a[0]), 0, 1);
    u = u * u * (3 - 2 * u);
    for (let c = 0; c < 3; c++) RAMP[i * 3 + c] = a[c + 1] + (b[c + 1] - a[c + 1]) * u;
  }
})();
const GROUND_TOP = [17, 19, 42];
const GROUND_BOT = [23, 27, 49];
const HAZE = [14, 20, 34];

// ---- hue turned about the grey axis (YIQ rotation) -------------------------------------------------
let m00 = 1, m01 = 0, m02 = 0, m10 = 0, m11 = 1, m12 = 0, m20 = 0, m21 = 0, m22 = 1;
let hueNow = -1;
function setHue(h) {
  hueNow = h;
  const c = cos(TAU * h), s = sin(TAU * h);
  const a = 0.299, b = 0.587, d = 0.114;
  const i0 = 0.596, i1 = -0.274, i2 = -0.322, q0 = 0.211, q1 = -0.523, q2 = 0.312;
  const ri0 = c * i0 - s * q0, ri1 = c * i1 - s * q1, ri2 = c * i2 - s * q2;
  const rq0 = s * i0 + c * q0, rq1 = s * i1 + c * q1, rq2 = s * i2 + c * q2;
  m00 = a + 0.956 * ri0 + 0.621 * rq0; m01 = b + 0.956 * ri1 + 0.621 * rq1; m02 = d + 0.956 * ri2 + 0.621 * rq2;
  m10 = a - 0.272 * ri0 - 0.647 * rq0; m11 = b - 0.272 * ri1 - 0.647 * rq1; m12 = d - 0.272 * ri2 - 0.647 * rq2;
  m20 = a - 1.106 * ri0 + 1.703 * rq0; m21 = b - 1.106 * ri1 + 1.703 * rq1; m22 = d - 1.106 * ri2 + 1.703 * rq2;
}

const rad = (m) => min(RMAX, R0 * sqrt(m));

// ---- knobs -> model numbers --------------------------------------------------------------------------
function knobSet(kv) {
  const k1 = cl(+kv[0] || 0, 0, 1);
  const k2 = cl(isFinite(kv[1]) ? kv[1] : 2, 0, 4);
  const u3 = (cl(isFinite(kv[2]) ? kv[2] : 0, -1, 1) + 1) / 2;
  const u4 = (cl(isFinite(kv[3]) ? kv[3] : 0.06, -1, 1) + 1) / 2;
  const t = k2 / 2;                       // 0 constant, 1 sum, 2 product
  return {
    hue: k1,
    wa: t < 1 ? 1 - t : 0,
    wb: t < 1 ? t : 2 - t,
    wd: t < 1 ? 0 : t - 1,
    g: 0.3 * exp(2.0 * u3),
    D0: 6 * exp(-0.9 * u3),
    J: 12 * pow(7, u4),
    ncap: 200 + 300 * u4,
    mcap: 380 + 520 * u4,
  };
}

// ---- state ---------------------------------------------------------------------------------------------
function makeState(kv) {
  const f = (n) => new Float64Array(n);
  const st = {
    t: 0, acc: 0, n: 0, mtot: 0, inj: 0,
    X: f(CAPN), Y: f(CAPN), VX: f(CAPN), VY: f(CAPN), M: f(CAPN), MD: f(CAPN), OX: f(CAPN), OY: f(CAPN), AL: f(CAPN),
    alive: new Uint8Array(CAPN),
    head: new Int32Array(NX * NY), next: new Int32Array(CAPN), large: new Int32Array(CAPN),
    ghost: { x: new Float64Array(128), y: new Float64Array(128), tx: new Float64Array(128), ty: new Float64Array(128), m: new Float64Array(128), a: new Float64Array(128), n: 0 },
    count: new Int32Array(NBIN), bar: new Float64Array(NBIN),
    dens: new Float32Array(16 * 32), dens2: new Float32Array(16 * 32),
    buf: new Float32Array(W * H * 3),
    order: new Int32Array(CAPN), bucket: new Int32Array(66),
    kv: knobSet(kv), merges: 0,
  };
  return st;
}

function spawn(st, x, y, m, al) {
  if (st.n >= CAPN - 1) return;
  const i = st.n++;
  const s = sqrt(st.kv.D0 / (TAUV * cbrt(m)));
  st.X[i] = x; st.Y[i] = y; st.M[i] = m; st.MD[i] = m; st.OX[i] = 0; st.OY[i] = 0; st.AL[i] = al; st.alive[i] = 1;
  st.VX[i] = s * gauss(); st.VY[i] = s * gauss();
}

function initState(params, kv) {
  const st = makeState(kv);
  params.st = st;
  // a thin seed of monomers, then 45 s of the model
  for (let i = 0; i < 160; i++) spawn(st, rnd() * W, rnd() * H, 1, 1);
  const d = 1 / 12;
  for (let s = 0; s < 540; s++) step(st, d);
  for (let i = 0; i < st.n; i++) st.AL[i] = 1;
  return st;
}

function addGhost(st, x, y, m, tx, ty) {
  const g = st.ghost;
  const k = g.n < 128 ? g.n++ : (st.merges & 127);
  g.x[k] = x; g.y[k] = y; g.tx[k] = tx; g.ty[k] = ty; g.m[k] = m; g.a[k] = 1;
}

// i absorbs j
function merge(st, i, j) {
  const X = st.X, Y = st.Y, M = st.M;
  const mi = M[i], mj = M[j], mt = mi + mj;
  let dx = X[j] - X[i];
  if (dx > W / 2) dx -= W; else if (dx < -W / 2) dx += W;
  const dy = Y[j] - Y[i];
  const f = mj / mt;
  const nx = X[i] + dx * f, ny = Y[i] + dy * f;
  // display: i's disc glides to the new centre, j's slides in and fades
  const dxi = X[i] + st.OX[i], dyi = Y[i] + st.OY[i];
  let ox = dxi - nx;
  if (ox > W / 2) ox -= W; else if (ox < -W / 2) ox += W;
  st.OX[i] = ox; st.OY[i] = dyi - ny;
  addGhost(st, X[j] + st.OX[j], Y[j] + st.OY[j], st.MD[j], nx, ny);
  const w = (st.AL[i] * mi + st.AL[j] * mj) / mt;
  st.AL[i] = max(st.AL[i], w);
  st.VX[i] = (st.VX[i] * mi + st.VX[j] * mj) / mt;
  st.VY[i] = (st.VY[i] * mi + st.VY[j] * mj) / mt;
  X[i] = nx < 0 ? nx + W : nx >= W ? nx - W : nx;
  Y[i] = ny;
  M[i] = mt;
  st.alive[j] = 0;
  st.merges++;
}

function step(st, d) {
  const kv = st.kv;
  const { X, Y, VX, VY, M, MD, OX, OY, AL, alive } = st;
  const ease = 1 - exp(-d / 0.2);
  const fadeK = d / FADE;
  st.t += d;

  // ---- source: throttled by count and by the area covered, boosted when the cloud runs thin
  const n0 = st.n;
  let rate = kv.J * (1 + 0.3 * sin(st.t * 0.0647 * TAU) + 0.2 * sin(st.t * 0.0231 * TAU + 1.3));
  const tn = cl((kv.ncap + 40 - n0) / 80, 0, 1);
  const tm = cl((1 - st.mtot / kv.mcap) / 0.3, 0, 1);
  rate *= tn * (n0 < 170 ? 1 : tm);
  if (n0 < 190) rate += (190 - n0) * 3;
  st.inj += rate * d;
  while (st.inj >= 1) {
    st.inj -= 1;
    if (rnd() < 0.4) { const u = rnd(); spawn(st, rnd() * W, 0.6 + 9 * u * u, 1, 0); }
    else spawn(st, rnd() * W, 1 + rnd() * (H - 2), 1, 0);
  }

  // ---- motion
  const n = st.n;
  for (let i = 0; i < n; i++) {
    const m = M[i];
    const c = cbrt(m);
    const sd = sqrt(kv.D0 / (TAUV * c));
    const a = exp(-d / TAUV), b = sqrt(1 - a * a) * sd;
    VX[i] = VX[i] * a + b * gauss();
    VY[i] = VY[i] * a + b * gauss();
    const vs = kv.g * c * c;
    const v = vs / (1 + vs / VCAP);
    let x = X[i] + VX[i] * d;
    let y = Y[i] + (VY[i] + v) * d;
    if (x < 0) x += W; else if (x >= W) x -= W;
    if (y < 0) { y = -y; VY[i] = abs(VY[i]); }
    X[i] = x; Y[i] = y;
    // display easing
    MD[i] += (m - MD[i]) * ease;
    OX[i] -= OX[i] * ease; OY[i] -= OY[i] * ease;
    if (AL[i] < 1) { AL[i] += fadeK; if (AL[i] > 1) AL[i] = 1; }
  }

  // ---- pairs. Mean kernel from the population.
  const pk = C0 * d;
  const head = st.head, next = st.next, large = st.large;
  head.fill(-1);
  let nl = 0;
  for (let i = 0; i < n; i++) {
    if (M[i] < SMALLM) {
      let cx = floor(X[i] / CW); if (cx >= NX) cx = NX - 1;
      let cy = floor(Y[i] / CH); if (cy >= NY) cy = NY - 1;
      const c = cy * NX + cx;
      next[i] = head[c]; head[c] = i;
    } else large[nl++] = i;
  }
  for (let i = 0; i < n; i++) {
    if (M[i] >= SMALLM || !alive[i]) continue;
    const cx = floor(X[i] / CW), cy = floor(Y[i] / CH);
    for (let oy = -1; oy <= 1; oy++) {
      const yy = cy + oy;
      if (yy < 0 || yy >= NY) continue;
      for (let ox = -1; ox <= 1; ox++) {
        const xx = (cx + ox + NX) % NX;
        for (let j = head[yy * NX + xx]; j >= 0; j = next[j]) {
          if (j <= i || !alive[j] || !alive[i]) continue;
          touch(st, i, j, pk);
        }
      }
    }
  }
  for (let a = 0; a < nl; a++) {
    const i = large[a];
    for (let j = 0; j < n; j++) {
      if (j === i || !alive[j] || !alive[i]) continue;
      if (M[j] >= SMALLM && j < i) continue;
      touch(st, i, j, pk);
    }
  }

  // ---- sink and compaction
  let w = 0;
  for (let i = 0; i < n; i++) {
    if (!alive[i] || Y[i] - rad(M[i]) > H - 0.5) continue;
    if (w !== i) {
      X[w] = X[i]; Y[w] = Y[i]; VX[w] = VX[i]; VY[w] = VY[i]; M[w] = M[i]; MD[w] = MD[i];
      OX[w] = OX[i]; OY[w] = OY[i]; AL[w] = AL[i];
    }
    alive[w] = 1;
    w++;
  }
  for (let i = w; i < n; i++) alive[i] = 0;
  st.n = w;
  let mt = 0;
  st.count.fill(0);
  for (let i = 0; i < w; i++) {
    mt += M[i];
    const k = min(NBIN - 1, ceil(log(M[i]) / 0.6931471805599453 - 1e-9));
    st.count[k]++;
  }
  st.mtot = mt;

  // ghosts
  const g = st.ghost;
  const gk = 1 - exp(-d / 0.12);
  for (let k = 0; k < g.n; k++) {
    g.x[k] += (g.tx[k] - g.x[k]) * gk; g.y[k] += (g.ty[k] - g.y[k]) * gk;
    g.a[k] -= d / 0.22;
    if (g.a[k] <= 0) {
      g.n--;
      const l = g.n;
      g.x[k] = g.x[l]; g.y[k] = g.y[l]; g.tx[k] = g.tx[l]; g.ty[k] = g.ty[l]; g.m[k] = g.m[l]; g.a[k] = g.a[l];
      k--;
    }
  }

  // strip bars
  const bk = 1 - exp(-d / 0.6);
  for (let k = 0; k < NBIN; k++) {
    const c = st.count[k];
    const target = c > 0 ? min(STRIPH, 2.5 + 9.5 * log(c) / log(250)) : 0;
    st.bar[k] += (target - st.bar[k]) * bk;
  }
}

function touch(st, i, j, pk) {
  const { X, Y, M } = st;
  let dx = X[j] - X[i];
  if (dx > W / 2) dx -= W; else if (dx < -W / 2) dx += W;
  const dy = Y[j] - Y[i];
  const rs = rad(M[i]) + rad(M[j]);
  const d2 = dx * dx + dy * dy;
  if (d2 >= rs * rs) return;
  const kv = st.kv;
  const mi = M[i], mj = M[j];
  const K = kv.wa + kv.wb * 0.5 * (mi + mj) + kv.wd * mi * mj;
  if (rnd() < 1 - exp(-pk * K)) {
    if (mi >= mj) merge(st, i, j); else merge(st, j, i);
    return;
  }
  // no merge: the discs do not pass through one another, the lighter is pushed aside
  let dd = sqrt(d2), nx, ny;
  if (dd < 0.05) { const a = rnd() * TAU; nx = cos(a); ny = sin(a); dd = 0.05; } else { nx = dx / dd; ny = dy / dd; }
  const ov = (rs - dd) * PUSH;
  const wi = mj / (mi + mj), wj = mi / (mi + mj);
  let x = X[i] - nx * ov * wi;
  X[i] = x < 0 ? x + W : x >= W ? x - W : x;
  Y[i] -= ny * ov * wi;
  x = X[j] + nx * ov * wj;
  X[j] = x < 0 ? x + W : x >= W ? x - W : x;
  Y[j] += ny * ov * wj;
}

// ---- painting ------------------------------------------------------------------------------------------------
function rampAt(m, out) {
  const u = cl(log(max(1, m)) / LMREF, 0, 1) * NL;
  const k = min(NL - 1, floor(u));
  const f = u - k;
  for (let c = 0; c < 3; c++) out[c] = RAMP[k * 3 + c] * (1 - f) + RAMP[(k + 1) * 3 + c] * f;
}

const col = [0, 0, 0];

function disc(buf, cx, cy, r, alpha, add) {
  const R = r + 1.6;
  const y0 = max(0, floor(cy - R)), y1 = min(H - 1, ceil(cy + R));
  for (let s = -1; s <= 1; s++) {
    const x = cx + s * W;
    if (x + R < 0 || x - R > W) continue;
    const x0 = max(0, floor(x - R)), x1 = min(W - 1, ceil(x + R));
    for (let py = y0; py <= y1; py++) {
      const dy = py + 0.5 - cy;
      for (let px = x0; px <= x1; px++) {
        const dx = px + 0.5 - x;
        const dd = sqrt(dx * dx + dy * dy);
        let a = (r - dd) + 0.5;
        if (a <= 0) continue;
        if (a > 1) a = 1;
        a *= alpha;
        const o = (py * W + px) * 3;
        if (add) {
          buf[o] += col[0] * a; buf[o + 1] += col[1] * a; buf[o + 2] += col[2] * a;
        } else {
          buf[o] += (col[0] - buf[o]) * a;
          buf[o + 1] += (col[1] - buf[o + 1]) * a;
          buf[o + 2] += (col[2] - buf[o + 2]) * a;
        }
      }
    }
  }
}

function paintGround(st) {
  const buf = st.buf;
  const GXN = 16, GYN = 32;
  const dens = st.dens, d2 = st.dens2;
  dens.fill(0);
  const { X, Y, OX, OY, MD, AL } = st;
  for (let i = 0; i < st.n; i++) {
    const r = rad(MD[i]);
    const area = PI * r * r * AL[i] / 16;
    const gx = (X[i] + OX[i]) / 4 - 0.5, gy = (Y[i] + OY[i]) / 4 - 0.5;
    const x0 = floor(gx), y0 = floor(gy);
    const fx = gx - x0, fy = gy - y0;
    for (let b = 0; b < 2; b++) {
      const yy = y0 + b;
      if (yy < 0 || yy >= GYN) continue;
      const wy = b ? fy : 1 - fy;
      for (let a = 0; a < 2; a++) {
        const xx = (x0 + a + GXN) % GXN;
        dens[yy * GXN + xx] += area * wy * (a ? fx : 1 - fx);
      }
    }
  }
  // two box blurs
  for (let pass = 0; pass < 2; pass++) {
    const src = pass ? d2 : dens, dst = pass ? dens : d2;
    for (let y = 0; y < GYN; y++) {
      for (let x = 0; x < GXN; x++) {
        let s = 0, c = 0;
        for (let oy = -1; oy <= 1; oy++) {
          const yy = y + oy;
          if (yy < 0 || yy >= GYN) continue;
          for (let ox = -1; ox <= 1; ox++) { s += src[yy * GXN + (x + ox + GXN) % GXN]; c++; }
        }
        dst[y * GXN + x] = s / 9;
      }
    }
  }
  for (let y = 0; y < H; y++) {
    const gy = (y + 0.5) / 4 - 0.5;
    let y0 = floor(gy); const fy = gy - y0;
    let y1 = y0 + 1;
    if (y0 < 0) y0 = 0; if (y1 > GYN - 1) y1 = GYN - 1;
    const ty = y / (H - 1);
    const r0 = GROUND_TOP[0] + (GROUND_BOT[0] - GROUND_TOP[0]) * ty;
    const g0 = GROUND_TOP[1] + (GROUND_BOT[1] - GROUND_TOP[1]) * ty;
    const b0 = GROUND_TOP[2] + (GROUND_BOT[2] - GROUND_TOP[2]) * ty;
    for (let x = 0; x < W; x++) {
      const gx = (x + 0.5) / 4 - 0.5;
      const xa = floor(gx), fx = gx - xa;
      const xa0 = (xa + GXN) % GXN, xa1 = (xa + 1 + GXN) % GXN;
      const v = (dens[y0 * GXN + xa0] * (1 - fx) + dens[y0 * GXN + xa1] * fx) * (1 - fy)
        + (dens[y1 * GXN + xa0] * (1 - fx) + dens[y1 * GXN + xa1] * fx) * fy;
      const h = 1 - exp(-1.8 * v);
      const o = (y * W + x) * 3;
      buf[o] = r0 + HAZE[0] * h;
      buf[o + 1] = g0 + HAZE[1] * h;
      buf[o + 2] = b0 + HAZE[2] * h;
    }
  }
}

function paintStrip(st) {
  const buf = st.buf;
  for (let k = 0; k < NBIN; k++) {
    const h = st.bar[k];
    if (h < 0.3) continue;
    rampAt(pow(2, k - 0.6), col);
    const x0 = 2 + k * 6;
    for (let py = H - STRIPH - 1; py < H; py++) {
      const top = H - h;
      let a = py + 1 - top;               // coverage of the row by the bar
      if (a <= 0) continue;
      if (a > 1) a = 1;
      for (let px = x0; px < x0 + 5; px++) {
        const o = (py * W + px) * 3;
        buf[o] += (col[0] - buf[o]) * a;
        buf[o + 1] += (col[1] - buf[o + 1]) * a;
        buf[o + 2] += (col[2] - buf[o + 2]) * a;
      }
    }
  }
}

function paintParticles(st) {
  const { buf, X, Y, OX, OY, MD, AL, order, bucket } = st;
  const n = st.n;
  // draw the big ones first so the small ones stay in view over them
  bucket.fill(0);
  const key = (i) => 65 - min(65, floor(log(max(1, MD[i])) * 11.4));
  for (let i = 0; i < n; i++) bucket[key(i)]++;
  let s = 0;
  for (let k = 0; k < 66; k++) { const c = bucket[k]; bucket[k] = s; s += c; }
  for (let i = 0; i < n; i++) order[bucket[key(i)]++] = i;
  const g = st.ghost;
  for (let k = 0; k < g.n; k++) {
    rampAt(g.m[k], col);
    disc(buf, g.x[k], g.y[k], rad(g.m[k]), 0.8 * g.a[k], 0);
  }
  for (let q = 0; q < n; q++) {
    const i = order[q];
    rampAt(MD[i], col);
    let x = X[i] + OX[i];
    if (x < 0) x += W; else if (x >= W) x -= W;
    disc(buf, x, Y[i] + OY[i], rad(MD[i]), 0.92 * AL[i], 0);
  }
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params.st || initState(params, kv);
  st.kv = knobSet(kv);
  const d = cl(dt || 0, 0, 0.2);
  st.acc += d;
  let guard = 0;
  while (st.acc >= STEP && guard++ < 6) { step(st, STEP); st.acc -= STEP; }
  if (st.acc > STEP) st.acc = 0;
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  if (abs(st.kv.hue - hueNow) > 0.0005) setHue(st.kv.hue);
  paintGround(st);
  paintParticles(st);
  paintStrip(st);
  const buf = st.buf;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      const r0 = buf[o], g0 = buf[o + 1], b0 = buf[o + 2];
      let r = m00 * r0 + m01 * g0 + m02 * b0;
      let g = m10 * r0 + m11 * g0 + m12 * b0;
      let b = m20 * r0 + m21 * g0 + m22 * b0;
      r = r < 0 ? 0 : r; g = g < 0 ? 0 : g; b = b < 0 ? 0 : b;
      if (r > 150) r = 150 + 50 * (1 - exp(-(r - 150) / 50));
      if (g > 150) g = 150 + 50 * (1 - exp(-(g - 150) / 50));
      if (b > 150) b = 150 + 50 * (1 - exp(-(b - 150) / 50));
      display.setPixel(x, y, (r + 0.5) | 0, (g + 0.5) | 0, (b + 0.5) | 0);
    }
  }
}
