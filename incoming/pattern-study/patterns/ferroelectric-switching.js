// ===== Patternflow pattern =====
// Title:   Ferroelectric Switching
// Family:  ferroelectric
// Idea:    A ferroelectric film seen face on, amber where its polarisation points up and teal where it points down, is switched by an alternating field, and its tall domains stick on pinning sites and then jump sideways, each one outlined by a glowing white wall.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Landau-Ginzburg-Devonshire theory of a ferroelectric (Vitaly Ginzburg, 1945; Arthur Devonshire, 1949), polarisation switching and the hysteresis loop (Walter Merz, 1954), domain-wall creep and Barkhausen jumps in a field of pinning sites, and the depolarising field that cuts a film into stripe domains (Kittel's stripe domains, 1946), all from memory
// Round:   313
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Field=0..4, Bias=-1..1, Pinning=0..1
//
// Knob 1: Hue. Turns both colours once round the wheel over the range. At 0 the up domains run from amber to copper (hue 0.13 down to 0.03, mostly 0.07) and the down domains from teal to cobalt (0.45 to 0.62, mostly 0.55), and the walls are white with a hot rim. At 0.5 the up domains are blue and the down domains orange. Each kind of domain also has a colour clock of its own that moves its hue by about 0.03 and its brightness by about 25 percent, and patches of the film 20 LED across wander off the mean by about the same.
// Knob 2: Field. 0 to 4, opening at 2. How hard the alternating field drives. Its peak is 0.05 at 0, 0.25 at the opening and 0.45 at 4, swelling and falling by a fifth either way over 38 s, against a coercive field of 0.385 for a uniform film. At 0 the domains do not sweep, they only drift and breathe as the pinning wanders. At the opening the amber and teal areas swap the lead once a drive period, the walls running 5 to 15 LED sideways in jerks. At 4 the film flips almost whole each half period, in a second, and fine stripes nucleate again behind the sweep.
// Knob 3: Bias. -1 to 1, opening at 0. An imprint, a constant field of 0.16 times the knob added to the drive, with a slow wander of 0.03 on top. At 0 amber and teal cover about the same area over time. At -1 the film is mostly teal and at 1 mostly amber, and the other colour stands on the pinning sites as thin needles 3 to 5 LED wide and 10 to 40 tall, because the field seldom gets across far enough to flip them. The strong sites favour the minority colour by 3 to 1.
// Knob 4: Pinning. 0 to 1, opening at 0.06. How sticky the film is. The pinning field, strong sites counted, has a spread of 0.15 at 0, 0.21 at the opening and 0.35 at 1, and the part of its smooth share with a grain of 3 LED grows from 8 to 33 percent as the knob rises. There are 5 strong sites at 0 and 14 at 1, each a Gaussian 2.3 to 3.5 LED wide of strength 0.6 to 1.2. At 0 the walls glide, at the opening they hang on a site and then jump, at 1 the domains are fine and the sweeps break into many small avalanches.
//
// The model. Time-dependent Landau-Ginzburg on the LED grid itself, 64 by 128 cells, dP/dt = -G [ P^3 - P - kx Pxx - ky Pyy - E - h + g Pbar ] with G = 16 a second, 5 or 6 steps a frame. P is the polarisation, +1 up and -1 down. The cubic gives the two stable states and the gradient terms give the walls their width: kx = 0.6 makes a vertical wall 2 LED across and ky = 2.4 makes a horizontal wall 4 LED across. A vertical wall costs less energy than a horizontal one, so the domains stand as tall lamellae, and a needle grows along its length faster than it widens. E is the drive and h the pinning. Pbar is P blurred 4.5 LED across and 2 along, and g times it, g = 0.32 on average, is a screened depolarising field: a patch much wider than 10 LED feels a field against its own polarisation. That keeps the domains 5 to 12 LED wide and means a drive below g cannot flip the film whole. The depolarising strength wanders by a fifth over 57 s and 131 s, and rises by 15 percent for each unit of Field above 2. The edges are free and the pinning is up to 2.3 times stronger within 3 LED of them, so reverse domains start there too. A little noise, 0.17, is added where P is mid-way.
// The drive is E = E0 [ sin(2 pi t / T1) + 0.35 sin(2 pi t / T2 + 1.3) ] / 1.35 + bias. T1 is 7.4 s and wanders by a tenth over 53 s, T2 is 4.07 s and wanders by 8 percent over 71 s, so the two never close. The pinning has no return-point memory. The smooth part is two grids of values 4 and 3 LED apart, each value a random walk that forgets in 16 s and 11 s, joined smoothly, and each strong site lives 25 to 80 s, fades in and out, and is born again somewhere else. So the stripes that come back after a sweep stand in new places.
// The picture. A domain is lit by its colour and by how far P sits from +-1. An up domain with the field along it has P above 1 and shines, one with the field against it dims, and the same for down, so the domains breathe with the drive and show the pinning as soft texture. A light from the upper left bevels the walls. A wall is lit where P is mid-way and has a slope: a hot rim in the colour of the side it faces, a core near white, and a faint halo. The domain interiors are the big masses. They carry two colour clocks each, 97 s and 41 s for the hue of the amber, 72 s and 33 s for the teal, 62 s and 28 s, 43 s and 24 s for their brightness, and a tint grid of 22 LED that forgets in 13 s and 17 s, and none of these periods divides another.

const W = 64, H = 128, S = W + 2, N = W * H;
const { floor, min, max, abs, exp, sqrt, sin, cos, pow, PI, log } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, v) => { const t = cl((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const KX = 0.6, KY = 2.4;   // gradient terms: vertical walls 2 LED wide, horizontal walls 4 LED
const DTG = 0.1;            // G times the step, per sub-step; G = 16 a second, steps of 1/160 s
const SUBS = 160;           // sub-steps a second
const NSITE = 18;

function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function gauss(st) {
  const u = max(1e-6, rnd(st)), v = rnd(st);
  return cl(sqrt(-2 * log(u)) * cos(TAU * v), -2.8, 2.8);
}

// box blurs with the edge cells repeated, running sums
function boxH(src, dst, r) {
  const inv = 1 / (2 * r + 1);
  for (let y = 0; y < H; y++) {
    const row = y * W;
    let acc = 0;
    for (let k = -r; k <= r; k++) acc += src[row + cl(k, 0, W - 1)];
    for (let x = 0; x < W; x++) {
      dst[row + x] = acc * inv;
      acc += src[row + min(x + r + 1, W - 1)] - src[row + max(x - r, 0)];
    }
  }
}
function boxV(src, dst, r) {
  const inv = 1 / (2 * r + 1);
  for (let x = 0; x < W; x++) {
    let acc = 0;
    for (let k = -r; k <= r; k++) acc += src[cl(k, 0, H - 1) * W + x];
    for (let y = 0; y < H; y++) {
      dst[y * W + x] = acc * inv;
      acc += src[min(y + r + 1, H - 1) * W + x] - src[max(y - r, 0) * W + x];
    }
  }
}
// The smooth pinning is a pair of random fields that never stop wandering: values on a coarse grid
// (nodes 4 LED apart) and on a finer one (2 LED apart), each node an Ornstein-Uhlenbeck walk, joined by
// a smooth interpolation. Unlike a few fixed noise fields it has no favourite places to come back to.
const CGW = W / 4 + 1, CGH = H / 4 + 1, FGW = floor(W / 3) + 2, FGH = floor(H / 3) + 2;
function makeLattice(st, gw, gh, step) {
  const L = { gw, gh, v: new Float32Array(gw * gh), ix: new Int32Array(N), wx: new Float32Array(N), wy: new Float32Array(N) };
  for (let i = 0; i < L.v.length; i++) L.v[i] = gauss(st);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const fx = (x + 0.5) / step, fy = (y + 0.5) / step, ix = floor(fx), iy = floor(fy);
    const u = fx - ix, v = fy - iy;
    L.ix[y * W + x] = iy * gw + ix;
    L.wx[y * W + x] = u * u * (3 - 2 * u);
    L.wy[y * W + x] = v * v * (3 - 2 * v);
  }
  return L;
}
function walkLattice(st, L, dt, tau) {
  const k = 1 - dt / tau, q = sqrt(2 * dt / tau);
  const v = L.v;
  for (let i = 0; i < v.length; i++) v[i] = v[i] * k + q * (rnd(st) + rnd(st) + rnd(st) - 1.5) * 2;
}
function readLattice(L, i) {
  const v = L.v, j = L.ix[i], u = L.wx[i], w = L.wy[i];
  const a = v[j] + (v[j + 1] - v[j]) * u, b = v[j + L.gw] + (v[j + L.gw + 1] - v[j + L.gw]) * u;
  return a + (b - a) * w;
}

function spawnSite(st, k, fresh) {
  const S0 = st.site;
  S0.x[k] = rnd(st) * W;
  S0.y[k] = rnd(st) * H;
  S0.s[k] = rnd(st) < 0.5 - 0.28 * st.ks[2] ? 1 : -1;
  S0.m[k] = 0.7 + 0.5 * rnd(st);
  S0.r[k] = 2.3 + 1.2 * rnd(st);
  S0.life[k] = 25 + 55 * rnd(st);
  S0.age[k] = fresh ? rnd(st) * S0.life[k] : 0;
}

export function setup(params) {
  const st = {
    init: false, time: 0, rs: (Math.random() * 4294967296) >>> 0,
    k: [0, 2, 0, 0.06], ks: [0, 2, 0, 0.06],
    acc: 0, ph1: 0, ph2: 0, ph: [], fr: 0,
    P: new Float32Array(S * (H + 2)), Q: new Float32Array(S * (H + 2)),
    hf: new Float32Array(S * (H + 2)), base: new Float32Array(S * (H + 2)),
    gm: new Float32Array(S * (H + 2)),
    ta: new Float32Array(N), tb: new Float32Array(N), pb: new Float32Array(N),
    EB: new Float32Array(N), hm: new Float32Array(N),
    lc: null, lf: null, lu: null, ld: null,
    site: { x: new Float32Array(NSITE), y: new Float32Array(NSITE), s: new Float32Array(NSITE), m: new Float32Array(NSITE), r: new Float32Array(NSITE), life: new Float32Array(NSITE), age: new Float32Array(NSITE) },
    E: 0,
  };
  for (let i = 0; i < 16; i++) st.ph.push(rnd(st) * TAU);
  st.lc = makeLattice(st, CGW, CGH, 4);
  st.lf = makeLattice(st, FGW, FGH, 3);
  st.lu = makeLattice(st, 5, 8, 22);
  st.ld = makeLattice(st, 5, 8, 22);
  for (let k = 0; k < NSITE; k++) spawnSite(st, k, true);
  // the pinning is stronger near the free edges
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = min(min(x, W - 1 - x), min(y, H - 1 - y));
    st.EB[y * W + x] = 1 + 1.3 * exp(-d / 3);
  }
  // a start of tall domains: noise stretched in y, pushed to +-1
  const a = st.ta, b = st.tb;
  for (let i = 0; i < N; i++) a[i] = gauss(st);
  for (let p = 0; p < 3; p++) { boxH(a, b, 2); boxV(b, a, 9); }
  let v = 0;
  for (let i = 0; i < N; i++) v += a[i] * a[i];
  const sc = 3 / sqrt(v / N + 1e-9);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) st.P[(y + 1) * S + x + 1] = Math.tanh(a[y * W + x] * sc);
  ghosts(st.P);
  params.st = st;
}

function ghosts(P) {
  for (let y = 1; y <= H; y++) { P[y * S] = P[y * S + 1]; P[y * S + W + 1] = P[y * S + W]; }
  for (let x = 0; x < S; x++) { P[x] = P[S + x]; P[(H + 1) * S + x] = P[H * S + x]; }
}

// the pinning field h, from the two wandering grids and the strong sites
function renderPin(st, A, fm) {
  const { lc, lf, hm, EB, hf, site } = st;
  const ac = A * 1.35 * sqrt(1 - fm), af = A * 1.6 * sqrt(fm);
  for (let i = 0; i < N; i++) hm[i] = EB[i] * (ac * readLattice(lc, i) + af * readLattice(lf, i));
  // the strong sites
  const pk = cl(st.ks[3], 0, 1);
  const nAct = 5 + 9 * pow(pk, 0.55);
  const sm = 0.8 + 0.2 * pk;
  for (let k = 0; k < NSITE; k++) {
    const act = cl(nAct - k, 0, 1);
    if (act <= 0) continue;
    const ph = site.age[k] / site.life[k];
    const sn = sin(PI * ph);
    const amp = site.s[k] * site.m[k] * sm * sn * sn * act;
    if (abs(amp) < 0.02) continue;
    const r = site.r[k], rr = ceil3(r);
    const cx = site.x[k], cy = site.y[k];
    const x0 = max(0, floor(cx - rr)), x1 = min(W - 1, floor(cx + rr)), y0 = max(0, floor(cy - rr)), y1 = min(H - 1, floor(cy + rr));
    const i2 = 1 / (2 * r * r);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      hm[y * W + x] += amp * exp(-(dx * dx + dy * dy) * i2);
    }
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) hf[(y + 1) * S + x + 1] = hm[y * W + x];
}
const ceil3 = (r) => 3 * r + 1;

// one frame of the film: the slow things once, then the sub-steps
function frame(st, dt) {
  const ks = st.ks;
  st.time += dt;
  const t = st.time;
  const a = 1 - exp(-dt / 0.35);
  for (let i = 1; i < 4; i++) ks[i] += (st.k[i] - ks[i]) * a;
  ks[0] = st.k[0];
  const ph = st.ph;
  // the drive
  const T1 = 7.4 * (1 + 0.1 * sin(TAU * t / 53.3 + ph[0]));
  const T2 = 4.07 * (1 + 0.08 * sin(TAU * t / 71.1 + ph[1]));
  st.ph1 += TAU * dt / T1;
  st.ph2 += TAU * dt / T2;
  const E0 = (0.05 + 0.1 * ks[1]) * (1 + 0.2 * sin(TAU * t / 37.9 + ph[2]) + 0.17 * sin(TAU * t / 113.3 + ph[11]));
  const Eb = 0.16 * ks[2] + 0.04 * (sin(TAU * t / 173.7 + ph[0] * 2) + 0.7 * sin(TAU * t / 109.1 + ph[1] * 2)) * (0.3 + E0);
  const g = 0.32 * (1 + 0.15 * max(0, ks[1] - 2)) * (1 + 0.22 * sin(TAU * t / 57.3 + ph[3]) + 0.12 * sin(TAU * t / 131.3 + ph[0] + 1));
  const Es = (sin(st.ph1) + 0.35 * sin(st.ph2 + 1.3)) / 1.35;
  st.E = E0 * Es + Eb;
  // the pinning drifts: every node of the smooth fields is a random walk
  const pk = cl(ks[3], 0, 1);
  const A = 0.14 + 0.17 * sqrt(pk);
  const fm = 0.08 + 0.25 * pk;
  walkLattice(st, st.lc, dt, 16);
  walkLattice(st, st.lf, dt, 11);
  walkLattice(st, st.lu, dt, 13);
  walkLattice(st, st.ld, dt, 17);
  const S0 = st.site;
  for (let k = 0; k < NSITE; k++) {
    S0.age[k] += dt;
    if (S0.age[k] > S0.life[k]) spawnSite(st, k, false);
  }
  if ((st.fr++ & 1) === 0) renderPin(st, A, fm);
  // the screened depolarising field: P blurred over about 5 LED
  const { P, Q, hf, base, ta, tb, pb } = st;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) ta[y * W + x] = P[(y + 1) * S + x + 1];
  boxH(ta, tb, 5); boxV(tb, ta, 2); boxH(ta, tb, 5); boxV(tb, pb, 2);
  // a little noise at the walls
  const nz = 0.17;
  let rs = st.rs;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y + 1) * S + x + 1, p = P[i];
      rs = (rs + 0x6d2b79f5) >>> 0;
      let z = Math.imul(rs ^ (rs >>> 15), rs | 1);
      z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
      const u = (((z ^ (z >>> 14)) >>> 0) / 4294967296 - 0.5) * 3.46;
      const w = 1 - p * p;
      base[i] = hf[i] - g * pb[y * W + x] + nz * u * (0.04 + (w > 0 ? w : 0));
    }
  }
  st.rs = rs;
  // the sub-steps
  st.acc += dt * SUBS;
  const n = floor(st.acc);
  st.acc -= n;
  const E = st.E;
  let cur = P, oth = Q;
  for (let s = 0; s < n; s++) {
    for (let y = 1; y <= H; y++) {
      const row = y * S;
      for (let x = 1; x <= W; x++) {
        const i = row + x, p = cur[i];
        const lap = KX * (cur[i - 1] + cur[i + 1] - 2 * p) + KY * (cur[i - S] + cur[i + S] - 2 * p);
        oth[i] = p + DTG * (lap + p - p * p * p + base[i] + E);
      }
    }
    ghosts(oth);
    const sw = cur; cur = oth; oth = sw;
  }
  if (cur !== st.P) { st.Q = st.P; st.P = cur; }
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0, 4), cl(kv[2], -1, 1), cl(kv[3], 0, 1)];
  if (!st.init) {
    st.init = true;
    st.ks = st.k.slice();
    // the film has been driven for a while already
    for (let i = 0; i < 1000; i++) frame(st, 1 / 30);
  }
  frame(st, cl(dt || 0, 0, 0.1));
}

let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  cr = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  cg = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  cb = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const P = st.P, t = st.time, k1 = st.ks[0];
  // the slow colour clocks of the domain interiors, and a tint that drifts over the film
  const ph = st.ph;
  const clU = 0.7 * sin(TAU * t / 97.3 + ph[4]) + 0.5 * sin(TAU * t / 41.3 + ph[12]);
  const clD = 0.7 * sin(TAU * t / 71.9 + ph[5]) + 0.5 * sin(TAU * t / 33.1 + ph[13]);
  const vU = 1 + 0.17 * sin(TAU * t / 61.7 + ph[6]) + 0.12 * sin(TAU * t / 27.7 + ph[14]);
  const vD = 1 + 0.17 * sin(TAU * t / 43.3 + ph[7]) + 0.12 * sin(TAU * t / 23.9 + ph[15]);
  const hU0 = 0.084 + k1 + 0.022 * clU, hD0 = 0.52 + k1 + 0.03 * clD;
  // the slope of P, spread to its neighbours so that a small nucleus lights as one piece
  const gm = st.gm;
  for (let y = 1; y <= H; y++) for (let x = 1; x <= W; x++) {
    const i = y * S + x, gx = 0.5 * (P[i + 1] - P[i - 1]), gy = 0.5 * (P[i + S] - P[i - S]);
    gm[i] = sqrt(gx * gx + gy * gy);
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y + 1) * S + x + 1, p = P[i];
      const ap = p < 0 ? -p : p;
      // the tint of each big patch of film, a slow walk of its own
      const tu = cl(readLattice(st.lu, y * W + x), -1.5, 1.5), td = cl(readLattice(st.ld, y * W + x), -1.5, 1.5);
      // how far P sits from +-1: with the field along it, brighter
      const dep = cl(ap - 1, -0.3, 0.35);
      const gx = 0.5 * (P[i + 1] - P[i - 1]), gy = 0.5 * (P[i + S] - P[i - S]);
      // a wall is where P crosses, so it needs a slope as well as a mid-way P: a domain that is only weakened by the field is not lit as a wall
      const gl = max(max(gm[i], gm[i - 1] * 0.9), max(max(gm[i + 1] * 0.9, gm[i - S] * 0.9), gm[i + S] * 0.9));
      const w = (p * p < 1 ? 1 - p * p : 0) * sstep(0.04, 0.22, gl);
      const bev = cl(-0.7 * gx - 0.7 * gy, -0.7, 0.7);
      const mu = cl(0.5 + 0.5 * p / 0.55, 0, 1);
      // up domain: amber to copper
      const su = cl(0.68 + 1.3 * dep + 0.25 * bev, 0, 1);
      hsv(hU0 + 0.03 * tu - 0.05 * (1 - su), 0.9 - 0.08 * su, (0.5 + 0.4 * su) * vU * (1 + 0.17 * tu));
      const ur = cr, ug = cg, ub = cb;
      // down domain: teal to cobalt
      const sd = cl(0.72 + 1.3 * dep + 0.25 * bev, 0, 1);
      hsv(hD0 + 0.038 * td + 0.09 * (1 - sd), 0.92 - 0.1 * sd, (0.28 + 0.42 * sd) * vD * (1 + 0.19 * td));
      const dr = cr, dg = cg, db = cb;
      let r = dr + (ur - dr) * mu, g = dg + (ug - dg) * mu, b = db + (ub - db) * mu;
      // the wall: a hot rim in the colour of the side it faces, a white core
      hsv(mu > 0.5 ? 0.115 + k1 : 0.49 + k1, 0.85, 1);
      const rim = sstep(0.1, 0.7, w) * 0.9;
      r += (cr - r) * rim; g += (cg - g) * rim; b += (cb - b) * rim;
      const core = sstep(0.6, 0.95, w);
      r += (1 - r) * core; g += (0.97 - g) * core; b += (0.92 - b) * core;
      display.setPixel(x, y, (cl(r, 0, 1) * 255 + 0.5) | 0, (cl(g, 0, 1) * 255 + 0.5) | 0, (cl(b, 0, 1) * 255 + 0.5) | 0);
    }
  }
}
