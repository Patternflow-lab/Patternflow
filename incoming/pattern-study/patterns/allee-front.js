// ===== Patternflow pattern =====
// Title:   Allee Front
// Family:  allee
// Idea:    A population with an Allee threshold spreads over a drifting landscape of good and bad habitat: fronts surge along corridors where the threshold is low, stall and pin where it climbs, and retreat where it passes one half, while colonists arrive at random and storms wipe discs clean.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Allee effect (W. C. Allee 1931) in the bistable cubic reaction-diffusion equation (J. Nagumo, S. Arimoto and S. Yoshizawa 1962; P. C. Fife and J. B. McLeod 1977), pushed fronts and propagation failure (J. P. Keener 1987), a population keeping pace with a moving habitat (H. Berestycki, O. Diekmann, C. J. Nagelkerke and P. A. Zegeling 2009, from memory); simplified: explicit finite differences on the panel grid with a drifting threshold landscape
// Round:   324
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Threshold=0..4, Colonists=0.3..3, Patchiness=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns every colour round the wheel with its brightness kept; at 0 the good habitat is deep indigo, the poor habitat dim maroon, the population runs ember to gold to cream, advancing fronts glow coral and retreating ones cyan.
// Knob 2: Threshold. 0 to 4, opening at 2. Shifts the whole threshold landscape at once, its median from 0.32 at 0 through 0.47 at the opening to 0.57 at 4; at 0 nearly every front advances and the population sweeps the panel between storms, at 4 most fronts turn cyan and the colonies shrivel into the last good pockets, which they hold only while the wind lets them keep pace.
// Knob 3: Colonists. 0.3 to 3, opening at 0.3. How many colonists land per ten seconds, each a round patch of radius 3 to 5 LED that settles in the better of two random places; turning it up also drops one at once, and a patch in poor habitat shrinks and vanishes while one in a good corridor grows.
// Knob 4: Patchiness. -1 to 1, opening at 0.06. The contrast of the landscape, 0.26 x 3.2^K4 times a tanh of the field: at -1 the threshold is nearly the same everywhere (and sits a little lower, about 0.4, so the panel stays alive) and fronts run round circles, at the opening it spans about 0.2 to 0.75, at 1 it splits into sharp good and bad regions where fronts pin on the borders.
//
// The model. u(x, y) in 0..1 is the population density on the 64 x 128 grid, h = 1 LED:
//   u_t = D lap(u) + r u (u - a) (1 - u),  D = 10 LED^2/s, r = 12.8 /s,
// so a flat front has the tanh profile of width sqrt(2D/r) = 1.25 LED and moves at
// (1 - 2a) sqrt(D r / 2) = 8 (1 - 2a) LED/s: forward where a < 1/2, backward where a > 1/2.
// A round patch of radius R also feels its curvature, c - D/R, so a colonist smaller than
// D / c dies even in habitat where a large front would advance. Explicit Euler, substeps of at
// most 1/60 s (D dt = 0.17), mirror edges. The threshold a(x, y, t) is a sum of 48 Gaussians
// (sigma 5 to 11 LED) of random sign that wander, swell and fade on lifetimes of one to three
// minutes and are reborn elsewhere, all carried by a wind whose heading and speed (0.15 to
// 1.45 LED/s) wander on periods of one to four minutes; the field is centred on its median over
// the panel, scaled by its quartiles and passed through tanh, so half the panel lies on either
// side of the median threshold whatever the Gaussians do. Colonies in that moving habitat
// advance on the downwind side and give ground upwind, and one in marginal habitat cannot keep
// pace and dies. Storms clear a disc every 4 to 12 s, more often the more of the panel is
// populated, which holds the mean density in a band; colonists drop at random. Simplified: no
// demographic noise, the landscape is drawn rather than measured, and the front velocity used
// for colour is the smoothed u_t divided by |grad u|.

const W = 64, H = 128, N = W * H;
const { floor, abs, exp, sqrt, sin, cos, min, max, tanh, PI, ceil, log } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd = () => Math.random();
const sstep = (e0, e1, v) => {
  const t = cl((v - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

const D = 10; // diffusion, LED^2 per second
const RR = 12.8; // reaction rate per second
const SUB = 1 / 60; // longest Euler substep
const NG = 48; // Gaussians in the threshold landscape
const PRERUN = 60; // seconds run before the first frame
const OPEN = [0, 2, 0.3, 0.06];

// ---- colours (Hue turns them all round the wheel, luma kept) ---------------------------
const BG_GOOD = [22, 18, 78]; // deep indigo, low threshold
const BG_BAD = [76, 26, 32]; // dim maroon-brown, high threshold
const EMBER = [150, 46, 16];
const GOLD = [222, 148, 72];
const CREAM = [228, 210, 172]; // u = 1 in good habitat
const AMBER = [224, 176, 98]; // u = 1 where the habitat is marginal
const CORAL = [255, 98, 104]; // advancing rim
const CYAN = [60, 186, 255]; // retreating rim
const PINNED = [200, 142, 232]; // a rim that does not move
const STORM = [150, 206, 255];
const SPARK = [255, 220, 150];

let m00 = 1, m01 = 0, m02 = 0, m10 = 0, m11 = 1, m12 = 0, m20 = 0, m21 = 0, m22 = 1;
function setHue(h) {
  const c = cos(TAU * h), s = sin(TAU * h);
  const i0 = 0.596, i1 = -0.274, i2 = -0.322, q0 = 0.211, q1 = -0.523, q2 = 0.312;
  const ri0 = c * i0 - s * q0, ri1 = c * i1 - s * q1, ri2 = c * i2 - s * q2;
  const rq0 = s * i0 + c * q0, rq1 = s * i1 + c * q1, rq2 = s * i2 + c * q2;
  m00 = 0.299 + 0.956 * ri0 + 0.621 * rq0; m01 = 0.587 + 0.956 * ri1 + 0.621 * rq1; m02 = 0.114 + 0.956 * ri2 + 0.621 * rq2;
  m10 = 0.299 - 0.272 * ri0 - 0.647 * rq0; m11 = 0.587 - 0.272 * ri1 - 0.647 * rq1; m12 = 0.114 - 0.272 * ri2 - 0.647 * rq2;
  m20 = 0.299 - 1.106 * ri0 + 1.703 * rq0; m21 = 0.587 - 1.106 * ri1 + 1.703 * rq1; m22 = 0.114 - 1.106 * ri2 + 1.703 * rq2;
}
const rot = (v) => [
  cl(m00 * v[0] + m01 * v[1] + m02 * v[2], 0, 255),
  cl(m10 * v[0] + m11 * v[1] + m12 * v[2], 0, 255),
  cl(m20 * v[0] + m21 * v[1] + m22 * v[2], 0, 255),
];

// the population ramp by u: weight of the population colour over the ground, its colour,
// and how much of the top colour (cream or amber by habitat) it carries
const LN = 256;
const PA = new Float32Array(LN), PR = new Float32Array(LN), PG = new Float32Array(LN), PB = new Float32Array(LN), PT = new Float32Array(LN);
let P = null;
function buildPalette(h) {
  setHue(h);
  P = {
    bg0: rot(BG_GOOD), bg1: rot(BG_BAD), top0: rot(CREAM), top1: rot(AMBER),
    coral: rot(CORAL), cyan: rot(CYAN), pin: rot(PINNED), storm: rot(STORM), spark: rot(SPARK),
  };
  const em = rot(EMBER), go = rot(GOLD);
  for (let k = 0; k < LN; k++) {
    const u = k / (LN - 1);
    PA[k] = sstep(0.06, 0.42, u);
    let c;
    if (u < 0.45) c = em;
    else if (u < 0.75) {
      const f = (u - 0.45) / 0.3;
      c = [em[0] + (go[0] - em[0]) * f, em[1] + (go[1] - em[1]) * f, em[2] + (go[2] - em[2]) * f];
    } else c = go;
    const tw = sstep(0.72, 0.97, u);
    PT[k] = tw;
    PR[k] = c[0] * (1 - tw);
    PG[k] = c[1] * (1 - tw);
    PB[k] = c[2] * (1 - tw);
  }
}

// ---- the threshold landscape --------------------------------------------------------------
// Gaussians live on a torus 30 LED wider than the panel on every side, so one that wraps
// round is far enough out (sigma at most 11) that its jump does not show. They all ride a
// common wind whose heading and speed wander, which moves the habitat under the population:
// colonies must advance on the downwind side and give ground on the upwind side to keep up.
const GX0 = -30, GXS = 124, GY0 = -30, GYS = 188;
function spawnG(g, fresh) {
  g.x = GX0 + GXS * rnd();
  g.y = GY0 + GYS * rnd();
  g.hd = TAU * rnd();
  g.sp = 0.15 + 0.45 * rnd();
  g.om = (rnd() - 0.5) * 0.14;
  g.sg = 5 + 6 * rnd();
  g.sn = (rnd() < 0.5 ? -1 : 1) * (0.7 + 0.6 * rnd());
  g.life = 60 + 120 * rnd();
  g.age = fresh ? 0 : rnd() * g.life;
}
function moveG(st, dt) {
  const t = st.t, ph = st.ph;
  st.wb += (rnd() - 0.5) * 0.3 * sqrt(dt);
  const wa = st.wb + 1.3 * sin((TAU * t) / 173 + ph[3]) + 0.9 * sin((TAU * t) / 263 + ph[4]);
  const ws = 0.8 + 0.45 * sin((TAU * t) / 97 + ph[5]) + 0.2 * sin((TAU * t) / 59 + ph[6]);
  const wx = cos(wa) * ws, wy = sin(wa) * ws;
  for (const g of st.gs) {
    g.hd += g.om * dt + (rnd() - 0.5) * 0.4 * sqrt(dt);
    g.x += (cos(g.hd) * g.sp + wx) * dt;
    g.y += (sin(g.hd) * g.sp + wy) * dt;
    if (g.x < GX0) g.x += GXS;
    else if (g.x >= GX0 + GXS) g.x -= GXS;
    if (g.y < GY0) g.y += GYS;
    else if (g.y >= GY0 + GYS) g.y -= GYS;
    g.age += dt;
    if (g.age > g.life) spawnG(g, true);
  }
}
const EX = new Float32Array(W), EY = new Float32Array(H), QS = new Float32Array(N / 4);
function landscape(st, kn, blend) {
  const F = st.F;
  F.fill(0);
  for (const g of st.gs) {
    const e = sin((PI * g.age) / g.life);
    const wgt = g.sn * e * e;
    const k = -0.5 / (g.sg * g.sg), reach = 4.3 * g.sg;
    if (g.x + reach < 0 || g.x - reach > W - 1 || g.y + reach < 0 || g.y - reach > H - 1) continue;
    for (let x = 0; x < W; x++) EX[x] = exp(k * (x - g.x) * (x - g.x));
    for (let y = 0; y < H; y++) EY[y] = wgt * exp(k * (y - g.y) * (y - g.y));
    for (let y = 0; y < H; y++) {
      const wy = EY[y];
      if (wy > -1e-4 && wy < 1e-4) continue;
      const row = y * W;
      for (let x = 0; x < W; x++) F[row + x] += wy * EX[x];
    }
  }
  // centre on the median and scale by the spread between the quartiles, read from every
  // other LED, so the share of the panel below any threshold does not swing with whichever
  // Gaussian happens to sit on it
  let n = 0;
  for (let y = 0; y < H; y += 2) for (let x = (y >> 1) & 1; x < W; x += 2) QS[n++] = F[y * W + x];
  QS.sort();
  const m = QS[n >> 1], sd = max(1e-4, (QS[(n * 3) >> 2] - QS[n >> 2]) / 1.35);
  if (st.fm === null) { st.fm = m; st.fs = sd; }
  st.fm += (m - st.fm) * blend;
  st.fs += (sd - st.fs) * blend;
  // a slow breathing of the whole landscape on periods that do not divide each other
  const t = st.t;
  const drift = 0.012 * sin((TAU * t) / 47 + st.ph[0]) + 0.01 * sin((TAU * t) / 83 + st.ph[1]) + 0.007 * sin((TAU * t) / 131 + st.ph[2]);
  const mid = 0.47 + (kn.th < 2 ? 0.075 : 0.05) * (kn.th - 2) + drift - 0.1 * max(0, 1 - kn.con / 1.05);
  const amp = 0.25 * kn.con, gain = kn.gain / st.fs, fm = st.fm;
  const A = st.a;
  for (let i = 0; i < N; i++) A[i] = cl(mid + amp * tanh(gain * (F[i] - fm)), 0.02, 0.95);
}

// ---- the reaction-diffusion step ----------------------------------------------------------
function step(st, dt) {
  const u = st.u, v = st.v, A = st.a;
  const dD = D * dt, dR = RR * dt;
  for (let y = 0; y < H; y++) {
    const row = y * W, up = y > 0 ? row - W : row, dn = y < H - 1 ? row + W : row;
    for (let x = 0; x < W; x++) {
      const i = row + x, c = u[i];
      const l = x > 0 ? u[i - 1] : c, r = x < W - 1 ? u[i + 1] : c;
      const n = l + r + u[up + x] + u[dn + x] - 4 * c;
      v[i] = c + dD * n + dR * c * (c - A[i]) * (1 - c);
    }
  }
  st.u = v;
  st.v = u;
}

// ---- events -------------------------------------------------------------------------------
// a patch of colonists: a plateau of u = 0.92 with a soft edge, written into the previous
// frame too so the arrival itself does not read as front motion
function colonise(st, x, y, R) {
  const u = st.u, up = st.up;
  const x0 = max(0, floor(x - R - 3)), x1 = min(W - 1, ceil(x + R + 3));
  const y0 = max(0, floor(y - R - 3)), y1 = min(H - 1, ceil(y + R + 3));
  for (let yy = y0; yy <= y1; yy++)
    for (let xx = x0; xx <= x1; xx++) {
      const d = sqrt((xx - x) * (xx - x) + (yy - y) * (yy - y));
      const p = 0.92 / (1 + exp((d - R) / 0.8));
      const i = yy * W + xx;
      if (p > u[i]) { up[i] += p - u[i]; u[i] = p; }
    }
  st.fx.push({ x, y, r: R, age: 0, kind: 1 });
}
// a storm: a disc cleared to zero with a soft rim
function storm(st, x, y, R) {
  const u = st.u, up = st.up, ut = st.ut;
  const x0 = max(0, floor(x - R - 2)), x1 = min(W - 1, ceil(x + R + 2));
  const y0 = max(0, floor(y - R - 2)), y1 = min(H - 1, ceil(y + R + 2));
  for (let yy = y0; yy <= y1; yy++)
    for (let xx = x0; xx <= x1; xx++) {
      const d = sqrt((xx - x) * (xx - x) + (yy - y) * (yy - y));
      const k = cl((d - R + 2) / 3, 0, 1);
      if (k >= 1) continue;
      const i = yy * W + xx;
      up[i] -= u[i] * (1 - k);
      u[i] *= k;
      ut[i] *= k;
    }
  st.fx.push({ x, y, r: R, age: 0, kind: 0 });
}
// colonists look at a few places spread over the whole panel and settle in the one with
// the lowest threshold: two when the population is alive, five when it has nearly died
function settle(st, tries, R) {
  let bx = 0, by = 0, ba = 9;
  for (let k = 0; k < tries; k++) {
    const x = 3 + 58 * rnd(), y = 3 + 122 * rnd();
    const aa = st.a[floor(y) * W + floor(x)];
    if (aa < ba) { ba = aa; bx = x; by = y; }
  }
  colonise(st, bx, by, R);
}
function events(st, kn, dt) {
  const cov = st.cov;
  // storms: a clock that runs faster the more of the panel is populated
  const f = Math.pow(cl((cov - 0.15) / 0.22, 0, 3.2), 1.6);
  st.sc += dt * f;
  if (st.sc >= st.sn) {
    st.sc = 0;
    st.sn = 4 + 8 * rnd();
    // it lands on the first of three random places that is populated, or else on the
    // most populated of them, so it bites colonies at the edge as often as in the middle
    let bx = 0, by = 0, bu = -1;
    for (let k = 0; k < 3 && bu < 0.3; k++) {
      const x = 2 + 60 * rnd(), y = 2 + 124 * rnd();
      const uu = st.u[floor(y) * W + floor(x)];
      if (uu > bu) { bu = uu; bx = x; by = y; }
    }
    storm(st, bx, by, (8 + 14 * rnd()) * (1 + 1.6 * cl(cov - 0.6, 0, 0.3)));
  }
  // colonists: a Poisson stream, faster when everything has died
  const rescue = cov < 0.12;
  st.cc += dt * (kn.col / 10 + (rescue ? 0.2 : 0));
  while (st.cc >= st.cn) {
    st.cc -= st.cn;
    st.cn = -log(1 - rnd() * 0.999);
    settle(st, rescue ? 5 : 2, rescue ? 5 + 2 * rnd() : 3 + 2 * rnd());
  }
  for (let k = st.fx.length - 1; k >= 0; k--) {
    st.fx[k].age += dt;
    if (st.fx[k].age > 1.5) st.fx.splice(k, 1);
  }
}

// ---- state --------------------------------------------------------------------------------
function knobs(kv) {
  const th = cl(+kv[1] || 0, 0, 4);
  const p = cl(+kv[3] || 0, -1, 1);
  return {
    hue: (((+kv[0] || 0) % 1) + 1) % 1,
    th,
    col: cl(+kv[2] || 0.3, 0.3, 3),
    con: 1.05 * Math.pow(3.2, p),
    gain: 0.75 + 0.35 * p,
  };
}
function initState(kn) {
  const st = {
    u: new Float32Array(N), v: new Float32Array(N), up: new Float32Array(N), ut: new Float32Array(N),
    a: new Float32Array(N), F: new Float32Array(N),
    gs: [], fx: [], t: 0, fm: null, fs: 1, cov: 0,
    sc: 0, sn: 4 + 8 * rnd(), cc: 0, cn: -log(1 - rnd() * 0.999),
    ph: [0, 0, 0, 0, 0, 0, 0].map(() => TAU * rnd()), wb: TAU * rnd(),
    hue: -1, colK: kn.col, lt: 0,
  };
  for (let k = 0; k < NG; k++) {
    const g = {};
    spawnG(g, false);
    st.gs.push(g);
  }
  landscape(st, kn, 1);
  for (let k = 0; k < 9; k++) colonise(st, 6 + 52 * rnd(), 6 + 116 * rnd(), 6 + 4 * rnd());
  st.up.set(st.u);
  st.fx.length = 0;
  // run the story for a minute so the first frame is in the middle of it
  for (let f = 0; f < PRERUN * 30; f++) advance(st, kn, 1 / 30, f % 6 === 0);
  return st;
}
function advance(st, kn, dt, land) {
  st.t += dt;
  moveG(st, dt);
  if (land) landscape(st, kn, 0.2);
  events(st, kn, dt);
  st.up.set(st.u);
  const n = max(1, ceil(dt / SUB - 1e-6));
  for (let k = 0; k < n; k++) step(st, dt / n);
  const u = st.u, up = st.up, ut = st.ut;
  const kk = 1 - exp(-dt / 0.3), inv = 1 / dt;
  let s = 0;
  for (let i = 0; i < N; i++) {
    const c = u[i];
    ut[i] += ((c - up[i]) * inv - ut[i]) * kk;
    s += c;
  }
  st.cov = s / N;
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || OPEN;
  const kn = knobs(kv);
  if (!params.st) params.st = initState(kn);
  const st = params.st;
  st.kn = kn;
  if (abs(kn.hue - st.hue) > 0.001) {
    buildPalette(kn.hue);
    st.hue = kn.hue;
  }
  // turning Colonists up drops a patch at once for every 0.3 turned
  if (kn.col > st.colK + 0.3) {
    st.colK = kn.col;
    settle(st, 2, 3 + 2 * rnd());
  } else if (kn.col < st.colK) st.colK = kn.col;
  const d = cl(dt || 0, 0, 0.1);
  if (d > 0) advance(st, kn, d, true);
}

// ---- drawing ------------------------------------------------------------------------------
const R8 = new Float32Array(N), G8 = new Float32Array(N), B8 = new Float32Array(N);
function rings(st) {
  for (const e of st.fx) {
    const storm0 = e.kind === 0;
    const life = storm0 ? 1.3 : 0.8;
    if (e.age > life) continue;
    const f = 1 - e.age / life, fade = f * f;
    const rr = e.r + (storm0 ? 2 + 5 * e.age : 1 + 6 * e.age);
    const col = storm0 ? P.storm : P.spark;
    const wash = storm0 ? 0.3 * cl(1 - e.age / 0.45, 0, 1) : 0;
    const x0 = max(0, floor(e.x - rr - 3)), x1 = min(W - 1, ceil(e.x + rr + 3));
    const y0 = max(0, floor(e.y - rr - 3)), y1 = min(H - 1, ceil(e.y + rr + 3));
    const amp = storm0 ? 0.95 : 0.6;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const d = sqrt((x - e.x) * (x - e.x) + (y - e.y) * (y - e.y));
        const ring = cl(1 - abs(d - rr) / 1.6, 0, 1);
        let w = amp * fade * ring;
        if (d < rr) w = max(w, wash);
        if (w <= 0) continue;
        const i = y * W + x;
        R8[i] += (col[0] - R8[i]) * w;
        G8[i] += (col[1] - G8[i]) * w;
        B8[i] += (col[2] - B8[i]) * w;
      }
  }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: OPEN }, params);
  const st = params.st;
  if (!P) buildPalette(st.kn ? st.kn.hue : 0);
  const u = st.u, A = st.a, ut = st.ut;
  const b0 = P.bg0, b1 = P.bg1, t0 = P.top0, t1 = P.top1, co = P.coral, cy = P.cyan, pn = P.pin;
  for (let y = 0; y < H; y++) {
    const row = y * W, up = y > 0 ? row - W : row, dn = y < H - 1 ? row + W : row;
    for (let x = 0; x < W; x++) {
      const i = row + x;
      const uu = u[i], aa = A[i];
      // ground: habitat quality
      const q = sstep(0.3, 0.62, aa);
      let r = b0[0] + (b1[0] - b0[0]) * q, g = b0[1] + (b1[1] - b0[1]) * q, b = b0[2] + (b1[2] - b0[2]) * q;
      // population
      const k = uu <= 0 ? 0 : uu >= 1 ? LN - 1 : (uu * (LN - 1)) | 0;
      const al = PA[k];
      if (al > 0) {
        const tw = PT[k], q2 = cl((aa - 0.14) * 2.6, 0, 1);
        const pr = PR[k] + tw * (t0[0] + (t1[0] - t0[0]) * q2);
        const pg = PG[k] + tw * (t0[1] + (t1[1] - t0[1]) * q2);
        const pb = PB[k] + tw * (t0[2] + (t1[2] - t0[2]) * q2);
        r += (pr - r) * al; g += (pg - g) * al; b += (pb - b) * al;
      }
      // the front: a rim where the slope is steep, coloured by which way it moves
      const gx = ((x < W - 1 ? u[i + 1] : uu) - (x > 0 ? u[i - 1] : uu)) * 0.5;
      const gy = (u[dn + x] - u[up + x]) * 0.5;
      const gm = sqrt(gx * gx + gy * gy);
      const rw = sstep(0.035, 0.13, gm);
      if (rw > 0) {
        const s = cl(ut[i] / (gm + 0.02) / 1.3, -1, 1);
        const as = abs(s), c2 = s > 0 ? co : cy;
        const cr = pn[0] + (c2[0] - pn[0]) * as, cg = pn[1] + (c2[1] - pn[1]) * as, cb = pn[2] + (c2[2] - pn[2]) * as;
        const w = rw * (0.5 + 0.45 * as);
        r += (cr - r) * w; g += (cg - g) * w; b += (cb - b) * w;
      }
      R8[i] = r; G8[i] = g; B8[i] = b;
    }
  }
  rings(st);
  for (let i = 0; i < N; i++) display.setPixel(i % W, (i / W) | 0, cl(R8[i], 0, 255) | 0, cl(G8[i], 0, 255) | 0, cl(B8[i], 0, 255) | 0);
}
