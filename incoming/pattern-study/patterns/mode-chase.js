// ===== Patternflow pattern =====
// Title:   Mode Chase
// Family:  adversarial
// Idea:    Real data is a ring of Gaussian lumps drawn as white rings on the panel, a discriminator field of D = real / (real + fake) lies over the whole panel from dark indigo where it trusts nothing to apricot where it trusts a lump nobody imitates, and forty-eight generator points all run for the lump with the highest D, so the flock piles onto one ring, darkens the field under itself, and hops to the next lump once the late discriminator finds out.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: generative adversarial networks, the discriminator D = p_data / (p_data + p_g) of the minimax game, and mode collapse on a ring of Gaussians (Ian Goodfellow and others, 2014, year from memory); mode hopping of a generator that chases a lagging discriminator (Luke Metz and others, "Unrolled GANs", 2016, year from memory); the flock, the kernel field and the drawing original, pattern round 334
// Round:   334
// ===============================
// @matrix 64x128
// @knobs Modes=3..12, Greed=0.5..4, Lag=1..8, Roll=-1..1
//
// Knob 1: Modes. How many Gaussian lumps the real data has, 3 to 12, rounded. The lumps stand evenly on an oval ring and the ring reshuffles when the count changes: the old lumps slide to their new places and a new one fades in, and the flock heads for it at once, since nobody stands on it. 3 lumps are three big warm islands a long hop apart; 12 are a ring of small ones where a hop is a short step along it.
// Knob 2: Greed. How hard each point chases D. Small, a point picks its lump almost by lot and the flock stays spread over all of them, drifting slowly; at the opening 2 every point picks the lump D likes best and the whole flock piles onto it; at 4 the pick is a certainty and the flock crosses the panel fast, so a lump is occupied or empty and nothing in between.
// Knob 3: Lag. How late the discriminator follows the generator, from 1 to 8 (a delay of about 3 seconds to 14 at the ends). Short, it notices the pile within a second or two and the flock hops again quickly; long, the flock sits on one ring for ten seconds, the field under it dark only slowly, until the field finds out and it leaves all at once.
// Knob 4: Roll. A drift round the ring, -1 to 1, opening at about 0. Not zero, the points favour the lump just ahead of them round the ring over the one behind, so the chase turns into a roll: a stream of points with tails running one way round the ring, clockwise above 0 and anti-clockwise below.
//
// The field. Each cell of a 16 by 32 grid holds D = real / (real + 7 fake + 0.02). Real is the sum of the lumps' Gaussians, each spread 7.5 LED. Fake is the points splatted with a Gaussian spread 4.5 LED and passed through three smoothings in a row, so it follows the flock like a late echo, not at once. D runs from 0 (dark indigo, the discriminator trusts nothing there) through violet and magenta to 1 (apricot, a lump with no fake on it), and every LED reads the grid with a cubic through four nodes each way.
// The rings. Each lump is marked by a white ring 6 LED in radius; the ring is bright where D is high (nobody is there) and dim where the flock covers it. The ring slowly turns round the panel (one turn in about 10 minutes) so no lump keeps a place.
// The flock. Forty-eight points, each a bright 3 LED dot with a halo and a short tail. Each point picks a lump now and then, with odds that rise sharply with how much higher that lump's D is than the others' (Greed sets how sharply), a little for the nearer lumps, and a shared wobble of the field so the order of lumps is never the same. It runs there, settles on a spot of its own near the ring, and picks again about every half second. Now and then a third of the flock scatters wide round its lump and gathers again.
//
// The device twin, mode-chase.h, draws the same frames: the flock is a few thousand multiplies a frame, the field is 512 cells, the Gaussians are tables built at load, and every random number is a draw from one xorshift generator that is seeded once.

const W = 64;
const H = 128;
const GW = 16;
const GH = 32;
const NC = GW * GH;
const N = 48;
const MAXK = 12;
const CX = 32;
const CY = 64;
const RX = 21;
const RY = 46;
const SG = 4.5;
const SR = 7.5;
const CG = 7;
const EPS = 0.02;
const RR = 6;
const SO = 4.5;
const NS = 1.1;
const NZ = 0.035;
const NT = 3;
const PD = 0.002;
const ROLLK = 6;
const TV = 0.18;
const KK = 3.2;
const REDEC = 500000;
const PREWARM = 150;
const RING_R = 238, RING_G = 234, RING_B = 255;
const HALO_R = 24, HALO_G = 150, HALO_B = 165, HALO_A = 150;
const CORE_R = 215, CORE_G = 255, CORE_B = 245;

// the Gaussian of the fake kernel, 1/16 LED a step; of the real lumps, r squared in steps of 4; exp(-i/16)
const G1 = new Float32Array(256);
for (let t = 0; t < 256; t++) G1[t] = Math.exp(-(t * t) / (256 * 2 * SG * SG));
const GR = new Float32Array(256);
for (let t = 0; t < 256; t++) GR[t] = Math.exp(-(t * 4) / (2 * SR * SR));
const EXN = new Float32Array(512);
for (let i = 0; i < 512; i++) EXN[i] = Math.exp(-i / 16);

// the ring, 256 stops a turn spaced by arc length, as a point (U, V) on the unit circle that is stretched by RX, RY
const UT = new Float32Array(257);
const VT = new Float32Array(257);
{
  const M = 4096;
  const cum = new Float64Array(M + 1);
  let ax = 0;
  let ay = -RY;
  for (let i = 1; i <= M; i++) {
    const phi = -Math.PI / 2 + (2 * Math.PI * i) / M;
    const bx = RX * Math.cos(phi);
    const by = RY * Math.sin(phi);
    cum[i] = cum[i - 1] + Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay));
    ax = bx;
    ay = by;
  }
  let k = 0;
  for (let t = 0; t < 256; t++) {
    const want = (cum[M] * t) / 256;
    while (k < M - 1 && cum[k + 1] <= want) k++;
    const f = (want - cum[k]) / (cum[k + 1] - cum[k]);
    const phi = -Math.PI / 2 + (2 * Math.PI * (k + f)) / M;
    UT[t] = Math.cos(phi);
    VT[t] = Math.sin(phi);
  }
  UT[256] = UT[0];
  VT[256] = VT[0];
}

const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
// a ring 6 LED in radius, about 2.6 LED thick, by r squared in halves
const RINGT = new Uint8Array(160);
for (let i = 0; i < 160; i++) {
  const d = Math.abs(Math.sqrt(i / 2) - RR);
  RINGT[i] = Math.round(255 * smooth(1 - (d - 0.7) / 1.6));
}
// a point: a core 3 LED across and a halo 6 LED across, by r squared in eighths
const CT = new Uint8Array(96);
const HT = new Uint8Array(96);
for (let i = 0; i < 96; i++) {
  const r = Math.sqrt(i / 8);
  CT[i] = Math.round(255 * smooth((2.1 - r) / 1.2));
  HT[i] = Math.round(255 * smooth((3.3 - r) / 3.3) * smooth((3.3 - r) / 3.3));
}
// D to colour: dark indigo, violet, magenta, coral, apricot
const PAL = new Uint8Array(256 * 3);
{
  const S = [
    [0, 6, 4, 26],
    [0.12, 18, 8, 56],
    [0.3, 62, 14, 100],
    [0.5, 128, 22, 122],
    [0.7, 196, 42, 122],
    [0.88, 232, 96, 114],
    [1, 246, 160, 108],
  ];
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let s = 0;
    while (s < S.length - 2 && t > S[s + 1][0]) s++;
    const f = (t - S[s][0]) / (S[s + 1][0] - S[s][0]);
    for (let c = 0; c < 3; c++) PAL[i * 3 + c] = Math.round(S[s][1 + c] + (S[s + 1][1 + c] - S[s][1 + c]) * f);
  }
}
// where an LED reads the 16 by 32 grid: four nodes a row (the grid's edge repeated) and a Catmull-Rom weight for each, in 256ths
const IX = new Uint8Array(W * 4);
const FX = new Int16Array(W * 4);
const JY = new Uint8Array(H * 4);
const FY = new Int16Array(H * 4);
function taps(n, size, idx, wts) {
  for (let q = 0; q < n; q++) {
    const u = (q - 1.5) / 4;
    const i = Math.floor(u);
    const t = u - i;
    const t2 = t * t;
    const t3 = t2 * t;
    const w = [-0.5 * t3 + t2 - 0.5 * t, 1.5 * t3 - 2.5 * t2 + 1, -1.5 * t3 + 2 * t2 + 0.5 * t, 0.5 * t3 - 0.5 * t2];
    let sum = 0;
    for (let k = 0; k < 4; k++) {
      const v = Math.round(w[k] * 256);
      wts[q * 4 + k] = v;
      sum += v;
      const m = i - 1 + k;
      idx[q * 4 + k] = m < 0 ? 0 : m > size - 1 ? size - 1 : m;
    }
    wts[q * 4 + 1] += 256 - sum;
  }
}
taps(W, GW, IX, FX);
taps(H, GH, JY, FY);

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  const st = {
    rs: rnd32() || 1,
    warm: 0, kN: 0, greed: 2, lag: 1, roll: 0.06,
    phU: 0, scT: 3000000, step: 0,
    wgt: new Float32Array(MAXK), ang: new Float32Array(MAXK),
    mx: new Float32Array(MAXK), my: new Float32Array(MAXK), mu: new Float32Array(MAXK), mv: new Float32Array(MAXK),
    dj: new Float32Array(MAXK), on: new Float32Array(MAXK),
    pr: new Float32Array(NC), pg: new Float32Array(NC),
    l1: new Float32Array(NC), l2: new Float32Array(NC), l3: new Float32Array(NC),
    dq: new Uint8Array(NC), dd: new Float32Array(NC),
    px: new Float32Array(N), py: new Float32Array(N), vx: new Float32Array(N), vy: new Float32Array(N),
    ox: new Float32Array(N), oy: new Float32Array(N), sc: new Float32Array(N), sp: new Float32Array(N),
    cd: new Int32Array(N), tg: new Int32Array(N),
    fb: new Uint8Array(W * H * 3), vrow: new Int32Array(GW),
  };
  return st;
}

function r01(st) {
  let x = st.rs;
  x = (x ^ (x << 13)) >>> 0;
  x = (x ^ (x >>> 17)) >>> 0;
  x = (x ^ (x << 5)) >>> 0;
  st.rs = x;
  return (x >>> 8) / 16777216;
}
const gs = (st) => (r01(st) + r01(st) + r01(st) + r01(st) - 2) * 1.7320508;

function seedFlock(st) {
  for (let p = 0; p < N; p++) {
    st.px[p] = CX + gs(st) * 12;
    st.py[p] = CY + gs(st) * 26;
    st.vx[p] = 0;
    st.vy[p] = 0;
    st.ox[p] = gs(st) * SO;
    st.oy[p] = gs(st) * SO;
    st.sc[p] = 1;
    st.sp[p] = 0.8 + 0.4 * r01(st);
    st.cd[p] = Math.floor(Math.fround(r01(st) * REDEC));
    st.tg[p] = -1;
  }
}

// the lumps: how many are meant, where each stands and how loud, then the real field they make
function lumps(st, dts) {
  const n = st.kN;
  const ph = (st.phU >>> 8) / 16777216;
  for (let j = 0; j < MAXK; j++) {
    const tw = j < n ? 1 : 0;
    let w = st.wgt[j];
    if (w < tw) w = Math.min(tw, w + dts * 1.2);
    else if (w > tw) w = Math.max(tw, w - dts * 1.2);
    st.wgt[j] = w;
    let t = ph + j / n;
    t -= Math.floor(t);
    let a = st.ang[j];
    if (j < n) {
      let d = t - a;
      d -= Math.floor(d + 0.5);
      const lim = 0.5 * dts;
      a += d < -lim ? -lim : d > lim ? lim : d;
    } else if (w <= 0) a = t;
    a -= Math.floor(a);
    st.ang[j] = a;
    const f = a * 256;
    const k = Math.floor(f);
    const fr = f - k;
    const u = UT[k] + (UT[k + 1] - UT[k]) * fr;
    const v = VT[k] + (VT[k + 1] - VT[k]) * fr;
    st.mu[j] = u;
    st.mv[j] = v;
    st.mx[j] = CX + RX * u;
    st.my[j] = CY + RY * v;
  }
}

function realField(st) {
  for (let gy = 0; gy < GH; gy++) {
    const Y = 4 * gy + 2;
    for (let gx = 0; gx < GW; gx++) {
      const X = 4 * gx + 2;
      let s = 0;
      for (let j = 0; j < MAXK; j++) {
        const w = st.wgt[j];
        if (w > 0.001) {
          const dx = X - st.mx[j];
          const dy = Y - st.my[j];
          const t = Math.floor((dx * dx + dy * dy) * 0.25);
          if (t < 256) s += w * GR[t];
        }
      }
      st.pr[gy * GW + gx] = s;
    }
  }
}

// the fake field: each point a Gaussian on the grid, three late smoothings, then D
function discriminate(st, dts) {
  const pg = st.pg;
  pg.fill(0);
  const wx = [0, 0, 0, 0, 0, 0, 0, 0];
  const wy = [0, 0, 0, 0, 0, 0, 0, 0];
  const ix = [0, 0, 0, 0, 0, 0, 0, 0];
  const iy = [0, 0, 0, 0, 0, 0, 0, 0];
  for (let p = 0; p < N; p++) {
    const x = st.px[p];
    const y = st.py[p];
    const i0 = Math.floor((x - 2) * 0.25);
    const j0 = Math.floor((y - 2) * 0.25);
    for (let a = 0; a < 8; a++) {
      const i = i0 - 3 + a;
      const t = Math.floor(Math.abs(4 * i + 2 - x) * 16);
      wx[a] = i < 0 || i >= GW || t >= 256 ? 0 : G1[t];
      ix[a] = i < 0 ? 0 : i >= GW ? GW - 1 : i;
      const j = j0 - 3 + a;
      const u = Math.floor(Math.abs(4 * j + 2 - y) * 16);
      wy[a] = j < 0 || j >= GH || u >= 256 ? 0 : G1[u];
      iy[a] = j < 0 ? 0 : j >= GH ? GH - 1 : j;
    }
    for (let b = 0; b < 8; b++) {
      const row = iy[b] * GW;
      const w = wy[b];
      for (let a = 0; a < 8; a++) pg[row + ix[a]] += w * wx[a];
    }
  }
  const al = dts / (st.lag / 3 + dts);
  const inv = 1 / N;
  for (let c = 0; c < NC; c++) {
    const a1 = st.l1[c] + (pg[c] * inv - st.l1[c]) * al;
    const a2 = st.l2[c] + (a1 - st.l2[c]) * al;
    const a3 = st.l3[c] + (a2 - st.l3[c]) * al;
    st.l1[c] = a1;
    st.l2[c] = a2;
    st.l3[c] = a3;
    const r = st.pr[c];
    const d = r / (r + CG * a3 + EPS);
    st.dd[c] = d;
    st.dq[c] = Math.floor(d * 255 + 0.5);
  }
}

// D where a lump stands, read off the grid
function beliefs(st, dts) {
  const sq = Math.sqrt((2 * dts) / NT);
  for (let j = 0; j < MAXK; j++) {
    let u = (st.mx[j] - 2) * 0.25;
    let v = (st.my[j] - 2) * 0.25;
    u = u < 0 ? 0 : u > GW - 1.001 ? GW - 1.001 : u;
    v = v < 0 ? 0 : v > GH - 1.001 ? GH - 1.001 : v;
    const i = Math.floor(u);
    const k = Math.floor(v);
    const fu = u - i;
    const fv = v - k;
    const a = k * GW + i;
    const d = st.dd;
    st.dj[j] = (d[a] * (1 - fu) + d[a + 1] * fu) * (1 - fv) + (d[a + GW] * (1 - fu) + d[a + GW + 1] * fu) * fv;
    st.on[j] += -st.on[j] * (dts / NT) + NZ * sq * (r01(st) - 0.5) * 3.4641016;
  }
}

const scr = new Float32Array(MAXK);

// one point picks the lump it runs for next
function decide(st, p, gam) {
  const x = st.px[p];
  const y = st.py[p];
  let cu = 0;
  let sv = 0;
  let rk = 0;
  if (st.roll > 0.01 || st.roll < -0.01) {
    const u = (x - CX) / RX;
    const v = (y - CY) / RY;
    const n2 = u * u + v * v;
    if (n2 > 0.04) {
      const inv = 1 / Math.sqrt(n2);
      cu = u * inv;
      sv = v * inv;
      rk = ROLLK * st.roll;
    }
  }
  let smax = -1e9;
  for (let j = 0; j < MAXK; j++) {
    if (st.wgt[j] < 0.5) {
      scr[j] = -1e9;
      continue;
    }
    const dx = st.mx[j] - x;
    const dy = st.my[j] - y;
    const s = gam * (st.dj[j] + st.on[j] - PD * Math.sqrt(dx * dx + dy * dy)) + rk * (st.mv[j] * cu - st.mu[j] * sv);
    scr[j] = s;
    if (scr[j] > smax) smax = scr[j];
  }
  let sum = 0;
  for (let j = 0; j < MAXK; j++) {
    const i = Math.floor((smax - scr[j]) * 16);
    const w = i < 512 ? EXN[i] : 0;
    scr[j] = w;
    sum += w;
  }
  let q = r01(st) * sum;
  let j = 0;
  while (j < MAXK - 1) {
    q -= scr[j];
    if (q <= 0) break;
    j++;
  }
  if (j !== st.tg[p]) {
    st.tg[p] = j;
    st.ox[p] = gs(st) * SO;
    st.oy[p] = gs(st) * SO;
  } else {
    st.ox[p] = 0.5 * st.ox[p] + 0.866 * SO * gs(st);
    st.oy[p] = 0.5 * st.oy[p] + 0.866 * SO * gs(st);
  }
  st.cd[p] = Math.floor(Math.fround(Math.fround(0.5 + r01(st)) * REDEC));
}

function flock(st, us, dts) {
  const g = st.greed;
  const gam = 6 * g * g;
  const vm = 28 + 20 * g;
  const sq = Math.sqrt(dts);
  const kv = dts / TV;
  for (let p = 0; p < N; p++) {
    st.cd[p] -= us;
    if (st.cd[p] <= 0 || st.tg[p] < 0 || st.wgt[st.tg[p]] < 0.5) decide(st, p, gam);
    const t = st.tg[p];
    const s = st.sc[p];
    const lim = vm * st.sp[p];
    let tx = (st.mx[t] + st.ox[p] * s - st.px[p]) * KK * st.sp[p];
    let ty = (st.my[t] + st.oy[p] * s - st.py[p]) * KK * st.sp[p];
    tx = tx < -lim ? -lim : tx > lim ? lim : tx;
    ty = ty < -lim ? -lim : ty > lim ? lim : ty;
    st.vx[p] += (tx - st.vx[p]) * kv;
    st.vy[p] += (ty - st.vy[p]) * kv;
    let x = st.px[p] + st.vx[p] * dts + NS * sq * (r01(st) - 0.5) * 3.4641016;
    let y = st.py[p] + st.vy[p] * dts + NS * sq * (r01(st) - 0.5) * 3.4641016;
    x = x < 1.5 ? 1.5 : x > 62.5 ? 62.5 : x;
    y = y < 1.5 ? 1.5 : y > 126.5 ? 126.5 : y;
    st.px[p] = x;
    st.py[p] = y;
    st.sc[p] += (1 - s) * (dts / 2.2);
  }
  // now and then a third of the flock scatters wide round its lump
  st.scT -= us;
  if (st.scT <= 0) {
    st.scT = Math.floor(Math.fround(Math.fround(5 + 8 * r01(st)) * 1000000));
    for (let p = 0; p < N; p++)
      if (r01(st) < 0.34) {
        st.sc[p] = 3 + 2 * r01(st);
        st.vx[p] += (r01(st) - 0.5) * 120;
        st.vy[p] += (r01(st) - 0.5) * 120;
      }
  }
}

function advance(st, us) {
  const dts = us * 1e-6;
  st.phU = (st.phU + Math.imul(us, 7)) >>> 0;
  lumps(st, dts);
  if ((st.step & 3) === 0) realField(st);
  discriminate(st, dts);
  beliefs(st, dts);
  flock(st, us, dts);
  st.step++;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [3, 2, 1, 0.06];
  let n = Math.floor(kv[0] + 0.5);
  n = n < 3 ? 3 : n > 12 ? 12 : n;
  const g = kv[1] < 0.5 ? 0.5 : kv[1] > 4 ? 4 : kv[1];
  const lg = kv[2] < 1 ? 1 : kv[2] > 8 ? 8 : kv[2];
  st.greed = g;
  st.lag = 3 * Math.pow(lg, 0.75);
  st.roll = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  if (!st.warm) {
    st.warm = 1;
    st.kN = n;
    for (let j = 0; j < MAXK; j++) {
      st.wgt[j] = j < n ? 1 : 0;
      st.ang[j] = j / n;
    }
    seedFlock(st);
    for (let i = 0; i < PREWARM; i++) advance(st, 33333);
  }
  st.kN = n;
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  if (us > 0) advance(st, us);
}

export function draw(display, params) {
  if (!params.st || !params.st.warm) update(0, null, params);
  const st = params.st;
  const fb = st.fb;
  const dq = st.dq;
  const vrow = st.vrow;

  // the field, read off the grid with a cubic through four nodes each way
  for (let y = 0; y < H; y++) {
    const q = y * 4;
    const r0 = JY[q] * GW;
    const r1 = JY[q + 1] * GW;
    const r2 = JY[q + 2] * GW;
    const r3 = JY[q + 3] * GW;
    const w0 = FY[q];
    const w1 = FY[q + 1];
    const w2 = FY[q + 2];
    const w3 = FY[q + 3];
    for (let i = 0; i < GW; i++) vrow[i] = dq[r0 + i] * w0 + dq[r1 + i] * w1 + dq[r2 + i] * w2 + dq[r3 + i] * w3;
    let o = y * W * 3;
    for (let x = 0; x < W; x++) {
      const m = x * 4;
      let v = (vrow[IX[m]] * FX[m] + vrow[IX[m + 1]] * FX[m + 1] + vrow[IX[m + 2]] * FX[m + 2] + vrow[IX[m + 3]] * FX[m + 3]) >> 16;
      v = v < 0 ? 0 : v > 255 ? 255 : v;
      const k = v * 3;
      fb[o++] = PAL[k];
      fb[o++] = PAL[k + 1];
      fb[o++] = PAL[k + 2];
    }
  }

  // a ring on every lump, brighter where D is high
  for (let j = 0; j < MAXK; j++) {
    const w = st.wgt[j];
    if (w <= 0.001) continue;
    const b = Math.floor(256 * w * (0.3 + 0.7 * st.dj[j]));
    const cx = st.mx[j];
    const cy = st.my[j];
    const y0 = Math.max(0, Math.floor(cy - 9));
    const y1 = Math.min(H - 1, Math.floor(cy + 9));
    const x0 = Math.max(0, Math.floor(cx - 9));
    const x1 = Math.min(W - 1, Math.floor(cx + 9));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        const t = Math.floor((dx * dx + dy * dy) * 2);
        if (t >= 160) continue;
        const a = (RINGT[t] * b) >> 8;
        if (a === 0) continue;
        const o = (y * W + x) * 3;
        fb[o] += ((RING_R - fb[o]) * a) >> 8;
        fb[o + 1] += ((RING_G - fb[o + 1]) * a) >> 8;
        fb[o + 2] += ((RING_B - fb[o + 2]) * a) >> 8;
      }
  }

  // the flock: every halo first, then each point's tail of three fainter cores and its core on top
  for (let p = 0; p < N; p++) {
    const cx = st.px[p];
    const cy = st.py[p];
    const y0 = Math.max(0, Math.floor(cy - 3.4));
    const y1 = Math.min(H - 1, Math.floor(cy + 3.4));
    const x0 = Math.max(0, Math.floor(cx - 3.4));
    const x1 = Math.min(W - 1, Math.floor(cx + 3.4));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        const t = Math.floor((dx * dx + dy * dy) * 8);
        if (t >= 96) continue;
        const a = (HT[t] * HALO_A) >> 8;
        const o = (y * W + x) * 3;
        fb[o] += ((HALO_R - fb[o]) * a) >> 8;
        fb[o + 1] += ((HALO_G - fb[o + 1]) * a) >> 8;
        fb[o + 2] += ((HALO_B - fb[o + 2]) * a) >> 8;
      }
  }
  for (let p = 0; p < N; p++) {
    const vx = st.vx[p];
    const vy = st.vy[p];
    const fast = vx * vx + vy * vy > 100;
    for (let s = fast ? 3 : 0; s >= 0; s--) {
      const amp = s === 0 ? 256 : s === 1 ? 170 : s === 2 ? 100 : 50;
      const cx = st.px[p] - vx * 0.03 * s;
      const cy = st.py[p] - vy * 0.03 * s;
      const y0 = Math.max(0, Math.floor(cy - 2.2));
      const y1 = Math.min(H - 1, Math.floor(cy + 2.2));
      const x0 = Math.max(0, Math.floor(cx - 2.2));
      const x1 = Math.min(W - 1, Math.floor(cx + 2.2));
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const dx = x + 0.5 - cx;
          const dy = y + 0.5 - cy;
          const t = Math.floor((dx * dx + dy * dy) * 8);
          if (t >= 40) continue;
          const a = (CT[t] * amp) >> 8;
          const o = (y * W + x) * 3;
          fb[o] += ((CORE_R - fb[o]) * a) >> 8;
          fb[o + 1] += ((CORE_G - fb[o + 1]) * a) >> 8;
          fb[o + 2] += ((CORE_B - fb[o + 2]) * a) >> 8;
        }
    }
  }

  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, fb[o], fb[o + 1], fb[o + 2]);
    }
}
