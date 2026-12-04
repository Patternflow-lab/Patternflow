// ===== Patternflow pattern =====
// Title:   Winnow
// Family:  winnowing
// Idea:    Seen from the side at dusk, handfuls of harvested grain are thrown up again and again from an unseen basket at the upper left into a wind from the left, and chaff, husk, grain, grit and clods of earth, each with its own mass and air drag, draw different curves and part into a fan: gold chaff dust drifts far on the wind, amber grain falls half way, grit and clods drop near the thrower's feet, and each kind builds its own strata in heaps on the beaten ground that slide down their flanks at the angle of repose and are shovelled from the top so that they never fill the floor.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: winnowing, the old threshing-floor way of separating grain from chaff in a wind; the fixed-point drag model, the heaps and the drawing original, pattern round 343
// Round:   343
// ===============================
// @matrix 64x128
// @knobs Mix=-2..1, Gust=0..4, Fan=-1..2, Repose=-1..1
//
// Knob 1: Mix. What is in the basket, as a count of kinds, rounded: -2 is two (chaff and grain), -1 three (husk added), 0, the opening, four (grit added) and 1 five (clods of earth added). Every kind has its own mass and drag, so each one added is one more branch of the fan in the air and one more heap on the ground. The shares of a throw are chaff 40, grain 26, husk 16, grit 12 and clods 8, and a throw carries more particles the more kinds it holds (41 to 141 at four kinds).
// Knob 2: Gust. How rough the wind is, 0 to 4, opening 2. At 0 it is one straight stream, a little slower near the ground, and each kind falls in its own smooth curve. Raised, the wind swells and drops in puffs (by three quarters of its strength at 4) and eddies that travel with it, as strong as the wind at 4, bend the stream into loops and pull the chaff cloud into knots that gather and let go.
// Knob 3: Fan. How hard the fan blows, -1 to 2, opening 0: 1.2 LED/s at -1, 10.3 at the opening and 28.5 at 2. A kind's drag pulls it towards the wind's speed, so the light ones go with it and the heavy ones hardly feel it. At -1 everything lands within a few LED of the thrower and the heaps pile on one another; at 2 the grain flies half across the panel, the husk further and the chaff clears the right edge.
// Knob 4: Repose. The angle of repose of every heap, -1 to 1, opening 0.06: a column may stand 12/64 of an LED above its neighbour at -1 (11 degrees, the heaps spread into a low flat sheet that runs off the edges), 40/64 at the opening (32 degrees) and 202/64 at 1 (72 degrees, steep towers that slump in sudden slides until the shovel takes their tops at 35 LED). The shovel also works slower on a steeper heap, so the steeper the angle the more stands.
//
// The picture. A violet dusk sky going to a low warm band at the horizon, a half sun at the right edge and a floor of beaten earth. Chaff is straw gold and shows as a short streak along its path, the grain amber, the husk a rusty tan, the grit slate and the clods umber. The light kinds glint as they turn and shine brighter the nearer the sun they pass. The heaps keep their kinds in strata (clods and grit at the bottom, then grain, husk and chaff), they are lit from the right so the slopes that face the sun are bright and the others dark, and each pixel takes its kind a little out of line with the strata so the edges between layers are grainy.
//
// The throws. A throw is a handful of particles sprayed over a fifth to three quarters of a second, at gaps of 0.8 to 2.2 s drawn at random, and its strength follows two slow clocks (15.8 and 7.3 s) so that no two throws match. The wind has puff clocks of 12.6 and 22.3 s, and the phases of the eddies ride on the wind itself, so the picture never comes back the same. Each particle's drag is 0.7 to 1.3 times its kind's, which is what spreads a thrown clump into a streak.
//
// The heaps. Every column holds a height for each kind in 1/64 LED. A particle that reaches the surface adds its volume to its column and a quarter of it to each neighbour. A column higher than a neighbour by more than the repose slides the top kind it holds down to that neighbour, 12/64 LED a step at most, and the two edges of the panel are cliffs, so what reaches them is gone. A shovel takes a bite from the peak of one kind in turn every 0.16 s, about a thirty-seventh of that kind's volume at the opening, and anything over 35 LED is cut off the top, which holds a steady state however hard the throws are. When the picture opens the world is first run 125 s ahead, in steps of an eighth of a second, so the heaps are already standing.
//
// The device twin, winnow.h, draws the same frames: the particles are 32-bit fixed point stepped 64 times a second with a 1024-step sine made of integers, the wind is a sum of three travelling sines read from the table, nothing in a LED costs a library call, and every random number is one 32-bit draw, so a .h that draws esp_random() where this draws Math.random() matches it frame for frame.

const W = 64;
const H = 128;
const GY = 113; // first row of earth; the heaps stand on it
const NP = 380;
const STEP_US = 15625; // the world runs at 64 steps a second
const PRE_TICKS = 1000;
const PRE_SUB = 8;
const SCOOP_EVERY = 10;
const QMAX = 12;

// kinds: 0 chaff, 1 grain, 2 husk, 3 grit, 4 clods; the heaps stack bottom to top as 4, 3, 1, 2, 0
const DRAG = [288, 58, 154, 13, 5]; // a step, Q12
const GRAV = [300, 360, 340, 360, 360]; // Q8 LED/s a step
const VOL = [14, 48, 44, 50, 62]; // 1/64 LED of one column a particle
const WEIGHT = [40, 26, 16, 12, 8];
const WIDTH = [512, 512, 640, 512, 768]; // Q8 LED
const TRAIL = [80, 10, 24, 6, 4]; // Q8 seconds of streak
const TRAILMAX = [4, 2, 2, 1, 1];
const LCOL = [236, 196, 104, 226, 124, 22, 184, 118, 76, 132, 142, 170, 150, 82, 50];
const PCOL = [255, 180, 36, 255, 134, 16, 214, 120, 70, 146, 154, 182, 206, 116, 70];

// sine in Q14, 1024 steps a turn: a parabola lifted by the 0.225 correction, integers only so the twin's table is the same table
const SIN = new Int16Array(1024);
for (let i = 0; i < 1024; i++) {
  const h = i & 511, t = (h * (512 - h)) >> 2;
  const y = t + ((((t * (t - 16384)) >> 14) * 3686) >> 14);
  SIN[i] = i < 512 ? y : -y;
}

// wind by row, Q8: slower near the ground
const PROF = new Int16Array(128);
for (let y = 0; y < 128; y++) PROF[y] = y >= GY ? 192 : 192 + (((GY - y) * 115 / GY) | 0);

// the sky: rows above the earth
const SKY = new Uint8Array(GY * 3);
{
  const S = [[0, 10, 8, 44], [40, 22, 14, 66], [74, 44, 24, 92], [96, 84, 40, 110], [106, 128, 58, 112], [112, 176, 84, 104]];
  for (let y = 0; y < GY; y++) {
    let s = 0;
    while (s < S.length - 2 && y > S[s + 1][0]) s++;
    const a = S[s], b = S[s + 1];
    const span = b[0] - a[0], d = y - a[0];
    for (let c = 0; c < 3; c++) SKY[y * 3 + c] = a[c + 1] + (((b[c + 1] - a[c + 1]) * d / span) | 0);
  }
}
// the sun's glow, a product of a column curve and a row curve, Q8
const GLX = new Uint8Array(W);
for (let x = 0; x < W; x++) {
  const d = x > 50 ? x - 50 : 50 - x;
  let q = 255 - ((d * d * 255 / 676) | 0);
  q = q < 0 ? 0 : q;
  GLX[x] = (q * q) >> 8;
}
const GLY = new Uint8Array(GY);
for (let y = 0; y < GY; y++) {
  const d = y > 109 ? y - 109 : 109 - y;
  let q = 255 - ((d * 255 / 44) | 0);
  q = q < 0 ? 0 : q;
  GLY[y] = (q * q) >> 8;
}

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    ready: false, n: 0,
    px: new Int32Array(NP), py: new Int32Array(NP), vx: new Int32Array(NP), vy: new Int32Array(NP),
    kind: new Uint8Array(NP), seed: new Uint8Array(NP),
    hk: new Uint16Array(5 * W), tot: new Uint16Array(W), vol: new Int32Array(5),
    fb: new Uint8Array(W * H * 3),
    acc: 0, wait: 300000, pend: 0, spd: 256, flip: 0, sc: 0, sk: 0,
    nk: 4, wsum: 96, uq: 1900, gq: 2048, T: 11,
    p1: 0x2f1d3a55, p2: 0x91c0be07, p3: 0x5b7e2c91, pA: 0x13579bdf, pB: 0xa0c8e4f1, tS1: 0x6a09e667, tS2: 0xbb67ae85, tg: 0x3c6ef372,
  };
}

function emit(st) {
  const r1 = rnd32(), r2 = rnd32();
  let r = ((r1 >>> 16) * st.wsum) >>> 16;
  let k = 0;
  while (r >= WEIGHT[k]) r -= WEIGHT[k++];
  const i = st.n++;
  st.px[i] = 6144 + (((r2 & 255) - 128) * 16);
  st.py[i] = 38912 + ((((r2 >>> 8) & 255) - 128) * 12);
  st.vx[i] = ((((r1 & 255) * 7) * st.spd) >> 8);
  st.vy[i] = -(((9800 + ((r1 >>> 8) & 255) * 80) * st.spd) >> 8);
  st.kind[i] = k;
  st.seed[i] = (r2 >>> 16) & 255;
}

// a particle's volume lands on its column and a quarter of it on each neighbour
function deposit(st, k, x) {
  const v = VOL[k], side = v >> 2;
  const hk = st.hk, tot = st.tot;
  let c = v;
  if (x > 0) { hk[k * W + x - 1] += side; tot[x - 1] += side; c -= side; }
  if (x < W - 1) { hk[k * W + x + 1] += side; tot[x + 1] += side; c -= side; }
  hk[k * W + x] += c;
  tot[x] += c;
  st.vol[k] += v;
}

// every particle for sub steps of the world: wind, drag, gravity, landing
function flight(st, sub) {
  const { px, py, vx, vy, kind, tot } = st;
  const uq = st.uq, gq = st.gq;
  // the wind's puffs, then the eddies' size
  const puff = (SIN[st.pA >>> 22] + SIN[st.pB >>> 22]) >> 1;
  const um = uq + (((uq * ((gq * puff) >> 14)) * 3) >> 14);
  const au = ((uq + 512) * gq) >> 12;
  const av = (au * 3) >> 2;
  const i1 = st.p1 >>> 22, i2 = st.p2 >>> 22, i3 = st.p3 >>> 22;
  for (let i = 0; i < st.n; i++) {
    const k = kind[i];
    const x6 = px[i] >> 4, y6 = py[i] >> 4;
    let row = y6 >> 6;
    row = row < 0 ? 0 : row > 127 ? 127 : row;
    const s1 = SIN[(((x6 * 22 + y6 * 7) >> 6) - i1) & 1023];
    const s2 = SIN[(((x6 * 35 - y6 * 19) >> 6) - i2) & 1023];
    const s3 = SIN[(((x6 * 14 + y6 * 31) >> 6) - i3) & 1023];
    const wx = ((um * PROF[row]) >> 8) + ((au * (s1 * 5 + s2 * 3)) >> 17);
    const wy = (av * (s3 * 5 - s2 * 3)) >> 17;
    const D = (((DRAG[k] * (180 + ((st.seed[i] * 154) >> 8))) >> 8) | 0) * sub;
    let vxi = vx[i], vyi = vy[i];
    vxi += ((wx - vxi) * D + 2048) >> 12;
    vyi += ((wy - vyi) * D + 2048) >> 12;
    vyi += GRAV[k] * sub;
    vx[i] = vxi;
    vy[i] = vyi;
    const nx = px[i] + ((vxi * sub) >> 4);
    const ny = py[i] + ((vyi * sub) >> 4);
    px[i] = nx;
    py[i] = ny;
    const cx = nx >> 10;
    let gone = false;
    if (cx >= 0 && cx < W && ny >= GY * 1024 - tot[cx] * 16) {
      deposit(st, k, cx);
      gone = true;
    } else if (nx < -4096 || nx > 72 * 1024 || ny > (GY + 1) * 1024) gone = true;
    if (gone) {
      const l = --st.n;
      px[i] = px[l]; py[i] = py[l]; vx[i] = vx[l]; vy[i] = vy[l]; kind[i] = kind[l]; st.seed[i] = st.seed[l];
      i--;
    }
  }
}

// the top kind of a column, lightest first
const TOPS = [0, 2, 1, 3, 4];
const CAP = 2240; // 35 LED

// take up to q from the top of a column
function shave(st, x, q) {
  for (let t = 0; t < 5; t++) {
    const k = TOPS[t];
    const have = st.hk[k * W + x];
    if (have === 0) continue;
    const m = have < q ? have : q;
    st.hk[k * W + x] -= m;
    st.tot[x] -= m;
    st.vol[k] -= m;
    return;
  }
}

function topple(st) {
  const { hk, tot, vol } = st;
  const T = st.T;
  st.flip ^= 1;
  for (let j = 0; j < W; j++) {
    const x = st.flip ? j : W - 1 - j;
    if (tot[x] > CAP) shave(st, x, (tot[x] - CAP + 1) >> 1);
    for (let s = 0; s < 2; s++) {
      const d = (s ^ st.flip) ? 1 : -1;
      const nb = x + d;
      const inside = nb >= 0 && nb < W;
      const diff = tot[x] - (inside ? tot[nb] : 0);
      if (diff <= T) continue;
      let q = (diff - T + 1) >> 1;
      if (q > QMAX) q = QMAX;
      for (let t = 0; t < 5; t++) {
        const k = TOPS[t];
        const have = hk[k * W + x];
        if (have === 0) continue;
        const m = have < q ? have : q;
        hk[k * W + x] -= m;
        tot[x] -= m;
        if (inside) {
          hk[k * W + nb] += m;
          tot[nb] += m;
        } else vol[k] -= m;
        break;
      }
    }
  }
}

// a bite from the peak of one kind
function scoop(st, k) {
  const { hk, tot, vol } = st;
  const V = vol[k];
  if (V < 64) return;
  let xm = 0, best = 0;
  for (let x = 0; x < W; x++) {
    const h = hk[k * W + x];
    if (h > best) { best = h; xm = x; }
  }
  const bite = ((V * (260 - st.T)) >> 13) + 1;
  for (let s = -1; s <= 1; s++) {
    const x = xm + s;
    if (x < 0 || x >= W) continue;
    let take = s === 0 ? bite >> 1 : bite >> 2;
    const have = hk[k * W + x];
    if (take > have) take = have;
    hk[k * W + x] -= take;
    tot[x] -= take;
    vol[k] -= take;
  }
}

// the world for sub steps of 1/64 s
function tick(st, sub) {
  const us = sub * STEP_US;
  st.p1 = (st.p1 + Math.imul((st.uq + 256) * 22 * 256, sub)) >>> 0;
  st.p2 = (st.p2 + Math.imul((st.uq + 256) * 35 * 256, sub)) >>> 0;
  st.p3 = (st.p3 + Math.imul((st.uq + 256) * 14 * 256, sub)) >>> 0;
  st.pA = (st.pA + Math.imul(us, 340)) >>> 0;
  st.pB = (st.pB + Math.imul(us, 193)) >>> 0;
  st.tS1 = (st.tS1 + Math.imul(us, 271)) >>> 0;
  st.tS2 = (st.tS2 + Math.imul(us, 587)) >>> 0;
  st.tg = (st.tg + Math.imul(us, 5640)) >>> 0;

  // a throw
  st.wait -= us;
  if (st.pend === 0 && st.wait <= 0) {
    const s = (SIN[st.tS1 >>> 22] * 5 + SIN[st.tS2 >>> 22] * 3) >> 3;
    const sq = 160 + (s >> 7);
    st.pend = ((20 + ((sq * 70) >> 8)) * st.wsum) >> 6;
    st.spd = 200 + (sq >> 2);
    st.wait = 800000 + (rnd32() >>> 16) * 22;
  }
  if (st.pend > 0) {
    let e = 3 * sub;
    if (e > st.pend) e = st.pend;
    st.pend -= e;
    for (let j = 0; j < e && st.n < NP; j++) emit(st);
  }

  flight(st, sub);
  for (let s = 0; s < sub; s++) {
    topple(st);
    if (++st.sc >= SCOOP_EVERY) {
      st.sc = 0;
      st.sk = st.sk === 4 ? 0 : st.sk + 1;
      scoop(st, st.sk);
    }
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  let nk = 4 + Math.floor(kv[0] + 0.5);
  nk = nk < 2 ? 2 : nk > 5 ? 5 : nk;
  let gq = Math.floor(kv[1] * 1024 + 0.5);
  gq = gq < 0 ? 0 : gq > 4096 ? 4096 : gq;
  let fq = Math.floor((kv[2] + 1) * 1365.3333 + 0.5);
  fq = fq < 0 ? 0 : fq > 4096 ? 4096 : fq;
  let rq = Math.floor((kv[3] + 1) * 2048 + 0.5);
  rq = rq < 0 ? 0 : rq > 4096 ? 4096 : rq;
  st.nk = nk;
  let ws = 0;
  for (let k = 0; k < nk; k++) ws += WEIGHT[k];
  st.wsum = ws;
  st.gq = gq;
  st.uq = 307 + ((fq * 7000) >> 12);
  st.T = 12 + (((((rq * rq) >> 12) * rq >> 12) * 190) >> 12);

  if (!st.ready) {
    st.ready = true;
    for (let i = 0; i < PRE_TICKS; i++) tick(st, PRE_SUB);
  }

  st.acc += Math.round(dt * 1e6);
  let steps = 0;
  while (st.acc >= STEP_US && steps < 6) {
    tick(st, 1);
    st.acc -= STEP_US;
    steps++;
  }
  if (st.acc > STEP_US) st.acc = STEP_US;
}

// ---- drawing ---------------------------------------------------------------
const hash2 = (a, b) => (Math.imul(a + 0x3a1f, 0x9e3779b1) ^ Math.imul(b + 0x7f4a7c15, 0x85ebca6b)) >>> 0;

// a box w (Q8 LED) wide centred on cx, cy (Q8 LED), r g b added (mode 0) or laid over (mode 1) by weight a (Q8)
const ox = new Int32Array(4), oy = new Int32Array(4);
function stamp(fb, cx, cy, wid, r, g, b, a, mode) {
  const ax = cx - (wid >> 1), ay = cy - (wid >> 1);
  const ix = ax >> 8, iy = ay >> 8;
  for (let i = 0; i < 4; i++) {
    let lo = (ix + i) * 256, hi = lo + 256;
    let l = ax > lo ? ax : lo, h = ax + wid < hi ? ax + wid : hi;
    ox[i] = h > l ? h - l : 0;
    lo = (iy + i) * 256; hi = lo + 256;
    l = ay > lo ? ay : lo; h = ay + wid < hi ? ay + wid : hi;
    oy[i] = h > l ? h - l : 0;
  }
  for (let j = 0; j < 4; j++) {
    const y = iy + j;
    if (y < 0 || y >= H || oy[j] === 0) continue;
    for (let i = 0; i < 4; i++) {
      const x = ix + i;
      if (x < 0 || x >= W || ox[i] === 0) continue;
      const w = (((ox[i] * oy[j]) >> 8) * a) >> 8;
      const o = (y * W + x) * 3;
      if (mode === 0) {
        // screen: the lit dust adds to the sky and never passes white
        const cr = (r * w) >> 8, cg = (g * w) >> 8, cb = (b * w) >> 8;
        fb[o] += ((255 - fb[o]) * cr) >> 8;
        fb[o + 1] += ((255 - fb[o + 1]) * cg) >> 8;
        fb[o + 2] += ((255 - fb[o + 2]) * cb) >> 8;
      } else {
        fb[o] += ((r - fb[o]) * w) >> 8;
        fb[o + 1] += ((g - fb[o + 1]) * w) >> 8;
        fb[o + 2] += ((b - fb[o + 2]) * w) >> 8;
      }
    }
  }
}

function drawScene(st) {
  const fb = st.fb;
  // sky, glow and earth
  for (let y = 0; y < GY; y++) {
    const sr = SKY[y * 3], sg = SKY[y * 3 + 1], sb = SKY[y * 3 + 2], gy = GLY[y];
    let o = y * W * 3;
    for (let x = 0; x < W; x++) {
      const gl = (GLX[x] * gy) >> 8;
      const r = sr + ((100 * gl) >> 8), g = sg + ((52 * gl) >> 8), b = sb + ((10 * gl) >> 8);
      fb[o++] = r > 255 ? 255 : r;
      fb[o++] = g > 255 ? 255 : g;
      fb[o++] = b > 255 ? 255 : b;
    }
  }
  // the low sun: a half disc on the horizon at the right
  for (let y = 103; y < GY; y++)
    for (let x = 46; x < W; x++) {
      const d2 = (x - 56) * (x - 56) + (y - GY) * (y - GY);
      if (d2 >= 100) continue;
      let a = (100 - d2) * 6;
      a = a > 150 ? 150 : a;
      const o = (y * W + x) * 3;
      fb[o] += ((255 - fb[o]) * a) >> 8;
      fb[o + 1] += ((206 - fb[o + 1]) * a) >> 8;
      fb[o + 2] += ((120 - fb[o + 2]) * a) >> 8;
    }
  for (let y = GY; y < H; y++) {
    const d = y - GY;
    const fade = 256 - d * 9;
    let o = y * W * 3;
    for (let x = 0; x < W; x++) {
      const hh = hash2(x, y);
      let lum = 200 + ((hh >>> 24) >> 2);
      if (((hh >>> 8) & 255) < 7) lum += 70;
      if (d === 0) lum += 90;
      lum = (lum * fade) >> 8;
      fb[o++] = (66 * lum) >> 8;
      fb[o++] = (44 * lum) >> 8;
      fb[o++] = (38 * lum) >> 8;
    }
  }

  // heaps
  const hk = st.hk, tot = st.tot;
  for (let x = 0; x < W; x++) {
    const t = tot[x];
    if (t < 24) continue;
    const tl = (x > 1 ? tot[x - 2] : 0) + (x > 0 ? tot[x - 1] : 0), tr = (x < W - 1 ? tot[x + 1] : 0) + (x < W - 2 ? tot[x + 2] : 0);
    let sh = 200 + (((tl - tr) * 3) >> 2);
    sh = sh < 90 ? 90 : sh > 330 ? 330 : sh;
    const rows = (t + 63) >> 6;
    const b0 = hk[4 * W + x], b1 = b0 + hk[3 * W + x], b2 = b1 + hk[W + x], b3 = b2 + hk[2 * W + x];
    for (let r = 0; r < rows; r++) {
      const hh = hash2(x, r);
      let c = r * 64 + 32 + ((hh >>> 24) - 128) * 3;
      if (c >= t) c = t - 1;
      const k = c < b0 ? 4 : c < b1 ? 3 : c < b2 ? 1 : c < b3 ? 2 : 0;
      const depth = rows - 1 - r;
      let lum = (sh * (200 + ((hh >>> 16) & 63))) >> 8;
      lum = (lum * (256 - (depth > 12 ? 12 : depth) * 7)) >> 8;
      if (depth < 2) lum += 70 - depth * 30;
      let a = 256;
      if (depth === 0) {
        a = (t - r * 64) * 4;
        a = a > 256 ? 256 : a;
      }
      let cr = (LCOL[k * 3] * lum) >> 8, cg = (LCOL[k * 3 + 1] * lum) >> 8, cb = (LCOL[k * 3 + 2] * lum) >> 8;
      cr = cr > 255 ? 255 : cr; cg = cg > 255 ? 255 : cg; cb = cb > 255 ? 255 : cb;
      const o = ((GY - 1 - r) * W + x) * 3;
      fb[o] += ((cr - fb[o]) * a) >> 8;
      fb[o + 1] += ((cg - fb[o + 1]) * a) >> 8;
      fb[o + 2] += ((cb - fb[o + 2]) * a) >> 8;
    }
  }

  // particles
  const fr = ((st.acc << 8) / STEP_US) | 0;
  const tg = st.tg >>> 22;
  for (let i = 0; i < st.n; i++) {
    const k = st.kind[i];
    const vx = st.vx[i], vy = st.vy[i];
    const ex = (st.px[i] + ((vx * fr) >> 12)) >> 2;
    const ey = (st.py[i] + ((vy * fr) >> 12)) >> 2;
    const ax = vx < 0 ? -vx : vx, ay = vy < 0 ? -vy : vy;
    const m = (ax > ay ? ax : ay) + 1;
    let n = (m * TRAIL[k]) >> 16;
    n = n > TRAILMAX[k] ? TRAILMAX[k] : n;
    n += 1;
    const sx = -((vx * 256) / m | 0), sy = -((vy * 256) / m | 0);
    const lx = ex >> 8, ly = ey >> 8;
    const gl = lx >= 0 && lx < W && ly >= 0 && ly < GY ? (GLX[lx] * GLY[ly]) >> 8 : 0;
    const glint = k >= 3 ? 224 : 80 + ((SIN[(tg + st.seed[i] * 5) & 1023] + 16384) >> 8);
    const lum = (glint * (256 + (gl >> 2))) >> 8;
    let r = (PCOL[k * 3] * lum) >> 8, g = (PCOL[k * 3 + 1] * lum) >> 8, b = (PCOL[k * 3 + 2] * lum) >> 8;
    r = r > 255 ? 255 : r; g = g > 255 ? 255 : g; b = b > 255 ? 255 : b;
    const mode = k >= 3 ? 1 : 0;
    for (let j = 0; j < n; j++) {
      const a = 200 - ((j * 150) / n | 0);
      stamp(fb, ex + sx * j, ey + sy * j, WIDTH[k], r, g, b, a, mode);
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  drawScene(st);
  const fb = st.fb;
  let o = 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++, o += 3) display.setPixel(x, y, fb[o], fb[o + 1], fb[o + 2]);
}
