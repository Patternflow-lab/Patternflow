// ===== Patternflow pattern =====
// Title:   Growing Gas
// Family:  neuralgas
// Idea:    A growing neural gas, a net of glowing nodes and soft edges, keeps fitting itself to a cloud of data that wanders over the panel, so it grows where the fit is poor, tears where the data has left and knits itself together again behind it.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the growing neural gas (Bernd Fritzke, 1995, year from memory) on the neural gas (Thomas Martinetz and Klaus Schulten, 1991, year from memory) and competitive Hebbian learning (Martinetz and Schulten, 1994, year from memory), with the utility rule that lets the net follow a distribution that moves (GNG-U, Fritzke, 1997, year from memory); simplified: a linear search for the two nearest nodes, a step of 0.12 for the winner and 0.008 for its neighbours where I remember 0.2 and 0.006, an insertion every 40 samples where I remember 100, a node cap set by Resolution, and the utility test run every 10 samples instead of at each insertion; the data cloud (an arc, a bar, two blobs and dust) and everything drawn are original to this pattern; pattern round 296
// Round:   296
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Pace=0.4..3, Resolution=-1..1, Shape=-1..1
//
// Knob 1: Hue. An offset added to every hue, one turn over the knob. At 0 the nodes are coral (255, 100, 66) and flash gold when they win, and the edges run from pale lilac rose (254, 186, 255) when fresh to violet (87, 54, 158) when old, on an indigo ground; at 0.25 the edges are pale peach fading to crimson and the nodes lime; at 0.5 pale green edges and cyan nodes; at 0.75 pale blue edges and violet nodes. The ground and haze swing only 0.16 of a turn either way, so they never turn olive or brown.
// Knob 2: Pace. How fast the net learns and the data moves, together: 150 samples a second for each unit, so 60 at 0.4, 300 at the opening 2 and 450 at 3, and the data's own clocks run at Pace over 2 of their speed. At 2 the bar turns once in 26 s, the opening of the arc goes round in 17 s, one blob circles in 32 s and the other circles the other way in 46 s, so the net is always chasing. At 0.4 all of that is five times slower and a node is born every 3 to 5 s; at 2 it is 2 to 4 a second (measured over 240 s).
// Knob 3: Resolution. The most nodes the net may hold: 16 at -1, 26 at -0.5, 44 at 0, 65 at 0.5 and 97 at 1. At -1 it is a few big triangles with discs 5 LED across, at 1 a fine mesh with discs 4 across, and the edges are 2 to 2.5 LED wide at both. Raising the knob grows the net in about a second (a node every 8 samples while it is under 90 percent of its cap) and lowering it retires the least useful nodes at once, each fading out in about half a second. Nodes born a second at the cap, measured over 240 s: 0.1 to 0.4 at -1, 2 to 4 at 0, 10 to 16 at 1.
// Knob 4: Shape. The mix of the data, as the share of samples on the arc, the bar, the first blob and the second blob: at -1 88 percent on the arc, a ring that opens and closes; at the opening 0.06 33, 29, 24 and 2; at 0.5 18, 25, 29 and 17; at 1 none on the arc, 19 on the bar and 35 on each blob. The other 12 percent is dust over the whole panel at every setting. The faint indigo haze draws the same mixture and answers at once; while the knob moves the net learns four times as fast, so it has re-grown into the new shape in a second or two.
//
// The model. Per sample x the nearest node s1 and the second nearest s2 are found. The squared distance to s1 is added to its error, and that to s2 minus that to s1 to its utility. s1 moves 0.12 of the way to x and its neighbours 0.008. The edge s1 to s2 is made or set to age 0, the other edges of s1 age by 1, an edge older than 50 is cut and a node left with no edge goes. Every 40 samples (8 while the net is under 90 percent of its cap) a node is put halfway between the node of largest error and its neighbour of largest error, and both errors are halved. Errors decay by 0.995 and utilities by 0.998 a sample. Every 10 samples the node of least utility goes if the largest error is over 4 times its utility, and over the cap the least useful node goes every second sample. The samples come from a mixture that moves on clocks sharing no period: a tall arc whose centre, size, tilt and opening wander, a bar that turns, two blobs on slow orbits and uniform dust. The first update runs 30 s of model time, so the opening frame is a developed net.
// The picture. An edge is 2 LED wide, brightest at age 0 and 12 percent of that at age 30 or more, its colour fading the same way; a short edge is dimmer, so a crowded patch stays a net. A node is a soft disc, gold for about 0.1 s after a win and flaring for a second after its birth. One sample in six leaves a lilac spark for about 0.4 s. The drawn nodes follow the real ones with a time constant of 0.09 s.

const W = 64, H = 128, M = 160, GX = 32, GY = 64, NS = 64, GH = 640;
const { floor, sqrt, sin, cos, exp, abs, min, max, pow, random, PI, atan2, round } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const mix = (a, b, t) => a + (b - a) * t;

const TSC = 1.4;            // the data's clocks against model seconds
const SPS = 300;            // samples a second of model time
const EB = 0.12, EN = 0.008; // winner and neighbour step
const AMAX = 50;            // an edge older than this is cut
const ALPHA = 0.5, DEC = 0.995;
const UDEC = 0.998, KU = 4; // utility decay; error to utility ratio that retires a node
const AGE_SHOWN = 30;       // edge age at which the drawn edge is as faded as it gets
const EDGE = 0.7;           // brightest edge, so the nodes carry the light
const LAM = 40, LAMF = 8;   // samples between insertions, and while far under the cap

// Weights of arc, bar, blob, second blob and dust at Shape -1, 0 and 1.
const KEY = [
  [1.0, 0.0, 0.0, 0.0, 0.13],
  [0.4, 0.34, 0.26, 0.0, 0.13],
  [0.0, 0.22, 0.39, 0.39, 0.13],
];

function hsv(h, s, v, out) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  out[0] = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  out[1] = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  out[2] = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

export function setup(params) {
  const S = {
    warm: false, tm: 0, clock: 0, hue: 0, pace: 2, cap: 64, res: 0, shape: 0, shapeT: 0, prevT: 0, sr: 0, acc: 0, since: 0, cnt: 0, births: 0, deaths: 0, sx: 0, sy: 0,
    ph: new Float32Array(24), n: 0,
    px: new Float32Array(M), py: new Float32Array(M), dx: new Float32Array(M), dy: new Float32Array(M),
    err: new Float32Array(M), util: new Float32Array(M), flash: new Float32Array(M), born: new Float32Array(M), alive: new Uint8Array(M),
    age: new Int16Array(M * M).fill(-1), deg: new Uint8Array(M), eb: new Float32Array(M * M),
    ge: new Float32Array(GH * 6), gn: 0, gnode: new Float32Array(GH * 3), gm: 0,
    sp: new Float32Array(NS * 4), spn: 0,
    G: { w: new Float32Array(5), wc: new Float32Array(5) },
    coarse: new Float32Array(GX * GY * 3), B: new Float32Array(W * H * 3), E: new Float32Array(W * H * 3),
    cF: [0, 0, 0], cO: [0, 0, 0], cN: [0, 0, 0], cG: [0, 0, 0], cS: [0, 0, 0],
    gl: [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]], hz: [0, 0, 0], ground: [0, 0, 0],
  };
  for (let i = 0; i < S.ph.length; i++) S.ph[i] = random() * TAU;
  params.s = S;
}

const fit = (c, lo, hi) => (lo > hi ? 0.5 * (lo + hi) : cl(c, lo, hi));

function geom(S, t, sh) {
  const G = S.G, p = S.ph;
  t *= TSC;
  G.rcx = 32 + 9 * sin(0.131 * t + p[0]) + 3.5 * sin(0.337 * t + p[1]);
  G.rcy = 64 + 20 * sin(0.089 * t + p[2]) + 7 * sin(0.251 * t + p[3]);
  G.rx = min(18.5 + 3.5 * sin(0.173 * t + p[4]) + 1.5 * sin(0.41 * t + p[5]), 29 - abs(G.rcx - 32));
  G.ry = min(G.rx * (1.85 + 0.2 * sin(0.109 * t + p[6])), 60 - abs(G.rcy - 64));
  const psi = 0.3 * sin(0.071 * t + p[7]);
  G.rc = cos(psi);
  G.rs = sin(psi);
  G.rsg = 4.8 + 1.0 * sin(0.23 * t + p[8]);
  G.a0 = 0.27 * t + p[9];
  G.span = TAU * min(1, 0.78 + 0.28 * sin(0.097 * t + p[10]));
  G.hl = 21 + 6 * sin(0.151 * t + p[11]);
  const beta = 0.173 * t + 0.7 * sin(0.061 * t + p[12]) + p[13];
  G.bc = cos(beta);
  G.bs = sin(beta);
  const ex = G.hl * abs(G.bc), ey = G.hl * abs(G.bs);
  G.bx = fit(32 + 18 * sin(0.101 * t + p[14]), 3 + ex, 61 - ex);
  G.by = fit(64 + 44 * sin(0.067 * t + p[15]), 3 + ey, 125 - ey);
  G.bsg = 3.4 + 0.8 * sin(0.19 * t + p[16]);
  const oa = 0.141 * t + p[17], ob = -0.097 * t + p[18];
  G.ax = 32 + 22 * cos(oa) + 4 * sin(0.31 * t + p[19]);
  G.ay = 64 + 48 * sin(oa) + 6 * sin(0.083 * t + p[20]);
  G.asg = 7 + 1.5 * sin(0.19 * t + p[21]);
  G.cx = 32 + 21 * cos(ob) + 4 * sin(0.27 * t + p[22]);
  G.cy = 64 + 47 * sin(ob + 1) + 5 * sin(0.113 * t + p[23]);
  G.csg = 6 + 1.2 * sin(0.23 * t + p[3]);
  const a = (sh + 1) * 0.5, f = a < 0.5 ? a * 2 : a * 2 - 1, k0 = a < 0.5 ? KEY[0] : KEY[1], k1 = a < 0.5 ? KEY[1] : KEY[2];
  let tot = 0;
  for (let i = 0; i < 5; i++) tot += G.w[i] = mix(k0[i], k1[i], f);
  let c = 0;
  for (let i = 0; i < 5; i++) {
    G.w[i] /= tot;
    G.wc[i] = c += G.w[i];
  }
}

const gs = () => (random() + random() + random() + random() - 2) * 1.732;

function sample(S) {
  const G = S.G, wc = G.wc;
  for (let tries = 0; tries < 4; tries++) {
    const u = random();
    let x, y;
    if (u < wc[0]) {
      const th = G.a0 + G.span * random(), g = gs() * G.rsg;
      const ex = (G.rx + g) * cos(th), ey = (G.ry + g) * sin(th);
      x = G.rcx + ex * G.rc - ey * G.rs;
      y = G.rcy + ex * G.rs + ey * G.rc;
    } else if (u < wc[1]) {
      const s = (2 * random() - 1) * G.hl, t = gs() * G.bsg;
      x = G.bx + s * G.bc - t * G.bs;
      y = G.by + s * G.bs + t * G.bc;
    } else if (u < wc[2]) {
      x = G.ax + gs() * G.asg;
      y = G.ay + gs() * G.asg * 1.25;
    } else if (u < wc[3]) {
      x = G.cx + gs() * G.csg;
      y = G.cy + gs() * G.csg * 1.25;
    } else {
      x = 0.5 + random() * (W - 1);
      y = 0.5 + random() * (H - 1);
    }
    if (x > 0.5 && x < W - 0.5 && y > 0.5 && y < H - 0.5) {
      S.sx = x;
      S.sy = y;
      return;
    }
  }
  S.sx = 0.5 + random() * (W - 1);
  S.sy = 0.5 + random() * (H - 1);
}

function ghostEdge(S, i, j) {
  if (S.gn >= GH) return;
  const g = S.ge, k = S.gn++ * 6, lo = i < j ? i : j, hi = i < j ? j : i;
  g[k] = S.dx[i];
  g[k + 1] = S.dy[i];
  g[k + 2] = S.dx[j];
  g[k + 3] = S.dy[j];
  g[k + 4] = S.eb[lo * M + hi];
  g[k + 5] = min(1, max(0, S.age[i * M + j]) / AGE_SHOWN);
}

function dropEdge(S, i, j, ghost) {
  if (ghost) ghostEdge(S, i, j);
  S.age[i * M + j] = -1;
  S.age[j * M + i] = -1;
  S.deg[i]--;
  S.deg[j]--;
}

function linkNodes(S, i, j, bri) {
  if (S.age[i * M + j] < 0) {
    S.deg[i]++;
    S.deg[j]++;
    S.eb[(i < j ? i : j) * M + (i < j ? j : i)] = bri;
  }
  S.age[i * M + j] = 0;
  S.age[j * M + i] = 0;
}

// A node leaves with its edges, and any neighbour left with none goes too.
function killNode(S, i) {
  let loose = null;
  for (let j = 0; j < M; j++) {
    if (S.age[i * M + j] < 0) continue;
    dropEdge(S, i, j, true);
    if (S.deg[j] === 0) (loose || (loose = [])).push(j);
  }
  S.alive[i] = 0;
  S.n--;
  S.deaths++;
  if (S.gm < GH) {
    const k = S.gm++ * 3;
    S.gnode[k] = S.dx[i];
    S.gnode[k + 1] = S.dy[i];
    S.gnode[k + 2] = min(1, S.born[i] / 0.4);
  }
  if (loose) for (const j of loose) if (S.alive[j]) killNode(S, j);
}

// Two nodes and an edge: the start, and the restart should the net ever fall to one node.
function seedNet(S) {
  for (let i = 0; i < M; i++) if (S.alive[i]) killNode(S, i);
  for (let i = 0; i < 2; i++) {
    S.alive[i] = 1;
    S.px[i] = S.dx[i] = 8 + 48 * random();
    S.py[i] = S.dy[i] = 16 + 96 * random();
    S.err[i] = S.util[i] = S.flash[i] = S.born[i] = 0;
  }
  S.n = 2;
  linkNodes(S, 0, 1, 1);
}

function learn(S, x, y) {
  const { px, py, err, util, alive, age, deg } = S;
  let s1 = -1, s2 = -1, d1 = 1e30, d2 = 1e30;
  for (let i = 0; i < M; i++) {
    if (!alive[i]) continue;
    err[i] *= DEC;
    util[i] *= UDEC;
    const ex = px[i] - x, ey = py[i] - y, d = ex * ex + ey * ey;
    if (d < d1) {
      d2 = d1;
      s2 = s1;
      d1 = d;
      s1 = i;
    } else if (d < d2) {
      d2 = d;
      s2 = i;
    }
  }
  if (s2 < 0) return;
  err[s1] += d1;
  util[s1] += d2 - d1;
  S.flash[s1] = 1;
  px[s1] += EB * (x - px[s1]);
  py[s1] += EB * (y - py[s1]);
  const row = s1 * M;
  for (let j = 0; j < M; j++) {
    if (age[row + j] < 0) continue;
    px[j] += EN * (x - px[j]);
    py[j] += EN * (y - py[j]);
    age[row + j]++;
    age[j * M + s1]++;
  }
  linkNodes(S, s1, s2, 0);
  for (let j = 0; j < M; j++) {
    if (age[row + j] > AMAX) {
      dropEdge(S, s1, j, true);
      if (deg[j] === 0) killNode(S, j);
    }
  }
}

function insertNode(S) {
  const { err, util, px, py, alive, age } = S;
  let q = -1, eq = -1;
  for (let i = 0; i < M; i++) if (alive[i] && err[i] > eq) (eq = err[i]), (q = i);
  if (q < 0) return;
  let f = -1, ef = -1;
  for (let j = 0; j < M; j++) if (age[q * M + j] >= 0 && err[j] > ef) (ef = err[j]), (f = j);
  if (f < 0) return;
  let r = 0;
  while (alive[r]) r++;
  if (r >= M) return;
  const old = S.eb[(q < f ? q : f) * M + (q < f ? f : q)];
  dropEdge(S, q, f, false);
  px[r] = 0.5 * (px[q] + px[f]);
  py[r] = 0.5 * (py[q] + py[f]);
  S.dx[r] = 0.5 * (S.dx[q] + S.dx[f]);
  S.dy[r] = 0.5 * (S.dy[q] + S.dy[f]);
  alive[r] = 1;
  S.n++;
  S.births++;
  S.born[r] = 0;
  S.flash[r] = 0;
  linkNodes(S, q, r, old);
  linkNodes(S, r, f, old);
  err[q] *= ALPHA;
  err[f] *= ALPHA;
  err[r] = err[q];
  util[r] = 0.5 * (util[q] + util[f]);
}

function retire(S, force) {
  const { err, util, alive } = S;
  let k = -1, uk = 1e30, em = 0;
  for (let i = 0; i < M; i++) {
    if (!alive[i]) continue;
    if (util[i] < uk) (uk = util[i]), (k = i);
    if (err[i] > em) em = err[i];
  }
  if (S.n > 4 && k >= 0 && (force || em > KU * max(uk, 1e-6))) killNode(S, k);
}

function step(S) {
  if (S.n < 2) seedNet(S);
  sample(S);
  learn(S, S.sx, S.sy);
  S.cnt++;
  S.since++;
  if (S.n < S.cap && S.since >= (S.n < 0.9 * S.cap ? LAMF : LAM)) {
    insertNode(S);
    S.since = 0;
  }
  if (S.n > S.cap) {
    if ((S.cnt & 1) === 0) retire(S, true);
  } else if (S.cnt % 10 === 0) retire(S, false);
  if (S.cnt % 6 === 0) {
    const k = (S.spn++ % NS) * 4;
    S.sp[k] = S.sx;
    S.sp[k + 1] = S.sy;
    S.sp[k + 2] = 0;
    S.sp[k + 3] = 0.35 + 0.15 * random();
  }
}

function animate(S, dt) {
  const { alive, age, eb, dx, dy, px, py, flash, born } = S;
  const kp = 1 - exp(-dt / 0.09), kf = exp(-dt / 0.11), up = 1 - exp(-dt / 0.2), dn = 1 - exp(-dt / 0.5);
  for (let i = 0; i < M; i++) {
    if (!alive[i]) continue;
    dx[i] += (px[i] - dx[i]) * kp;
    dy[i] += (py[i] - dy[i]) * kp;
    flash[i] *= kf;
    born[i] += dt;
    const row = i * M;
    for (let j = i + 1; j < M; j++) {
      const a = age[row + j];
      if (a < 0) continue;
      const f = min(1, a / AGE_SHOWN), tg = 0.12 + 0.88 * pow(1 - f, 1.6), e = eb[row + j];
      eb[row + j] = e + (tg - e) * (tg > e ? up : dn);
    }
  }
  const kg = exp(-dt / 0.18);
  for (let g = S.gn - 1; g >= 0; g--) {
    S.ge[g * 6 + 4] *= kg;
    if (S.ge[g * 6 + 4] < 0.03) {
      S.gn--;
      if (g < S.gn) S.ge.copyWithin(g * 6, S.gn * 6, S.gn * 6 + 6);
    }
  }
  for (let g = S.gm - 1; g >= 0; g--) {
    S.gnode[g * 3 + 2] *= kg;
    if (S.gnode[g * 3 + 2] < 0.03) {
      S.gm--;
      if (g < S.gm) S.gnode.copyWithin(g * 3, S.gm * 3, S.gm * 3 + 3);
    }
  }
  for (let k = 0; k < NS; k++) S.sp[k * 4 + 2] += dt;
}

// Edges run from pale lilac rose to violet with age, nodes from coral to gold on a win.
function palette(S) {
  const h = S.hue;
  hsv(0.83 + h, 0.27, 1.0, S.cF);
  hsv(0.72 + h, 0.66, 0.62, S.cO);
  hsv(0.03 + h, 0.74, 1.0, S.cN);
  hsv(0.115 + h, 0.52, 1.0, S.cG);
  hsv(0.8 + h, 0.22, 1.0, S.cS);
  const c = 0.16 * sin(TAU * h);
  hsv(0.67 + c, 0.88, 0.08, S.ground);
  hsv(0.7 + c, 0.8, 0.27, S.hz);
  hsv(0.68 + c, 0.9, 0.1, S.gl[0]);
  hsv(0.79 + c, 0.8, 0.09, S.gl[1]);
  hsv(0.62 + c, 0.9, 0.095, S.gl[2]);
  hsv(0.74 + c, 0.8, 0.09, S.gl[3]);
}

// A faint haze that draws the data, and four slow glows that belong to the room.
function backdrop(S) {
  const G = S.G, w = G.w, c = S.coarse, t = S.clock, p = S.ph;
  const gx = [32 + 30 * sin(0.043 * t + p[0]), 32 + 30 * sin(0.037 * t + p[5]), 32 + 28 * sin(0.061 * t + p[9]), 32 + 30 * sin(0.027 * t + p[13])];
  const gy = [64 + 60 * sin(0.031 * t + p[2]), 64 + 60 * sin(0.053 * t + p[7]), 64 + 58 * sin(0.029 * t + p[11]), 64 + 60 * sin(0.047 * t + p[15])];
  const gr = [34, 30, 38, 32];
  const vr = min(1, w[0] * 2.2), vb = min(1, w[1] * 2.2), va = min(1, w[2] * 2.2), vc = min(1, w[3] * 2.2);
  const hz = S.hz, gd = S.ground;
  const hl = G.hl;
  for (let j = 0; j < GY; j++) {
    const y = 2 * j + 1;
    for (let i = 0; i < GX; i++) {
      const x = 2 * i + 1;
      let r = gd[0], g = gd[1], b = gd[2];
      for (let k = 0; k < 4; k++) {
        const ex = x - gx[k], ey = y - gy[k], q = exp(-(ex * ex + ey * ey) / (2 * gr[k] * gr[k]));
        const gc = S.gl[k];
        r += gc[0] * q;
        g += gc[1] * q;
        b += gc[2] * q;
      }
      let d = 0;
      if (vr > 0.01) {
        const ux = x - G.rcx, uy = y - G.rcy, u = (ux * G.rc + uy * G.rs) / G.rx, v = (-ux * G.rs + uy * G.rc) / G.ry;
        const rr = sqrt(u * u + v * v) || 1e-6;
        const rl = sqrt((G.rx * u) ** 2 + (G.ry * v) ** 2) / rr;
        const dist = (rr - 1) * rl / G.rsg;
        let ph = atan2(v, u) - G.a0;
        ph -= TAU * floor(ph / TAU);
        const win = G.span >= TAU - 0.01 ? 1 : sm(0, 0.35, ph) * sm(0, 0.35, G.span - ph);
        d += vr * win * exp(-0.5 * dist * dist);
      }
      if (vb > 0.01) {
        const ux = x - G.bx, uy = y - G.by, s = ux * G.bc + uy * G.bs, t2 = -ux * G.bs + uy * G.bc;
        const along = max(0, abs(s) - hl);
        d += vb * exp(-0.5 * (t2 * t2 / (G.bsg * G.bsg) + along * along / 9)) * (1 - 0.5 * sm(hl * 0.7, hl, abs(s)));
      }
      if (va > 0.01) d += va * exp(-0.5 * (((x - G.ax) / G.asg) ** 2 + ((y - G.ay) / (G.asg * 1.25)) ** 2));
      if (vc > 0.01) d += vc * exp(-0.5 * (((x - G.cx) / G.csg) ** 2 + ((y - G.cy) / (G.csg * 1.25)) ** 2));
      d = d > 1 ? 1 : d;
      const o = (j * GX + i) * 3;
      c[o] = r + hz[0] * d;
      c[o + 1] = g + hz[1] * d;
      c[o + 2] = b + hz[2] * d;
    }
  }
}

function upsample(S) {
  const c = S.coarse, B = S.B;
  for (let y = 0; y < H; y++) {
    const v = cl((y + 0.5) / 2 - 0.5, 0, GY - 1), j0 = min(GY - 2, floor(v)), fy = v - j0;
    for (let x = 0; x < W; x++) {
      const u = cl((x + 0.5) / 2 - 0.5, 0, GX - 1), i0 = min(GX - 2, floor(u)), fx = u - i0;
      const a = (j0 * GX + i0) * 3, b = a + 3, d = a + GX * 3, e = d + 3, o = (y * W + x) * 3;
      for (let k = 0; k < 3; k++) {
        B[o + k] = (c[a + k] * (1 - fx) + c[b + k] * fx) * (1 - fy) + (c[d + k] * (1 - fx) + c[e + k] * fx) * fy;
      }
    }
  }
}

function line(E, x0, y0, x1, y1, cr, cg, cb, hw) {
  const pad = hw, ymin = max(0, floor(min(y0, y1) - pad)), ymax = min(H - 1, floor(max(y0, y1) + pad));
  const vx = x1 - x0, vy = y1 - y0, vv = vx * vx + vy * vy || 1e-6, p2 = pad * pad;
  for (let y = ymin; y <= ymax; y++) {
    const yc = y + 0.5;
    let xa = min(x0, x1), xb = max(x0, x1);
    if (abs(vy) >= 1e-3) {
      const ta = cl((yc - pad - y0) / vy, 0, 1), tb = cl((yc + pad - y0) / vy, 0, 1);
      xa = x0 + min(ta, tb) * vx;
      xb = x0 + max(ta, tb) * vx;
      if (xa > xb) [xa, xb] = [xb, xa];
    }
    const xs = max(0, floor(xa - pad)), xe = min(W - 1, floor(xb + pad));
    for (let x = xs; x <= xe; x++) {
      const qx = x + 0.5 - x0, qy = yc - y0, t = cl((qx * vx + qy * vy) / vv, 0, 1), ex = qx - t * vx, ey = qy - t * vy, d2 = ex * ex + ey * ey;
      if (d2 >= p2) continue;
      const cv = cl(pad - sqrt(d2), 0, 1), o = (y * W + x) * 3;
      E[o] = max(E[o], cr * cv);
      E[o + 1] = max(E[o + 1], cg * cv);
      E[o + 2] = max(E[o + 2], cb * cv);
    }
  }
}

function disc(P, cx, cy, R, cr, cg, cb) {
  const xs = max(0, floor(cx - R)), xe = min(W - 1, floor(cx + R)), ys = max(0, floor(cy - R)), ye = min(H - 1, floor(cy + R)), r2 = R * R;
  for (let y = ys; y <= ye; y++) {
    for (let x = xs; x <= xe; x++) {
      const ex = x + 0.5 - cx, ey = y + 0.5 - cy, d2 = ex * ex + ey * ey;
      if (d2 >= r2) continue;
      const q = 1 - d2 / r2, cv = q * q, o = (y * W + x) * 3;
      for (let k = 0; k < 3; k++) {
        const c = (k === 0 ? cr : k === 1 ? cg : cb) * cv;
        P[o + k] += c - P[o + k] * c;
      }
    }
  }
}

function render(S) {
  const { E, B, alive, age, eb, dx, dy, flash, born, cF, cO, cN, cG, cS } = S;
  backdrop(S);
  upsample(S);
  // sparks under the net
  for (let k = 0; k < NS; k++) {
    const age0 = S.sp[k * 4 + 2], life = S.sp[k * 4 + 3];
    if (age0 >= life) continue;
    const a = pow(1 - age0 / life, 1.5) * 0.6;
    disc(B, S.sp[k * 4], S.sp[k * 4 + 1], 3.0, cS[0] * a, cS[1] * a, cS[2] * a);
  }
  E.fill(0);
  const rs = cl((S.res + 1) * 0.5, 0, 1), hw = mix(1.75, 1.5, rs), nr = mix(4.7, 3.6, rs);
  for (let g = 0; g < S.gn; g++) {
    const k = g * 6, f = S.ge[k + 5], b = S.ge[k + 4] * EDGE;
    line(E, S.ge[k], S.ge[k + 1], S.ge[k + 2], S.ge[k + 3], mix(cF[0], cO[0], f) * b, mix(cF[1], cO[1], f) * b, mix(cF[2], cO[2], f) * b, hw);
  }
  for (let i = 0; i < M; i++) {
    if (!alive[i]) continue;
    const row = i * M;
    for (let j = i + 1; j < M; j++) {
      const a = age[row + j];
      if (a < 0) continue;
      const f = min(1, a / AGE_SHOWN), ex = dx[i] - dx[j], ey = dy[i] - dy[j];
      // a short edge between close nodes is dimmer, so a crowded patch stays a net and not a pink mass
      const b = eb[row + j] * EDGE * (0.5 + 0.5 * sm(3, 11, sqrt(ex * ex + ey * ey)));
      line(E, dx[i], dy[i], dx[j], dy[j], mix(cF[0], cO[0], f) * b, mix(cF[1], cO[1], f) * b, mix(cF[2], cO[2], f) * b, hw);
    }
  }
  for (let g = 0; g < S.gm; g++) {
    const b = S.gnode[g * 3 + 2];
    disc(E, S.gnode[g * 3], S.gnode[g * 3 + 1], nr * (0.7 + 0.3 * b), cN[0] * 0.8 * b, cN[1] * 0.8 * b, cN[2] * 0.8 * b);
  }
  for (let i = 0; i < M; i++) {
    if (!alive[i]) continue;
    const fl = flash[i], bn = min(1, born[i] / 0.4), hot = fl * fl, fresh = max(0, 1 - born[i] / 1.2);
    const w = max(hot, fresh * 0.8);
    const v = (0.78 + 0.3 * w) * (0.3 + 0.7 * bn);
    const r = mix(cN[0], cG[0], w) * v, g = mix(cN[1], cG[1], w) * v, b = mix(cN[2], cG[2], w) * v;
    disc(E, dx[i], dy[i], nr * (0.9 + 0.3 * w) * (0.55 + 0.45 * bn), min(1, r), min(1, g), min(1, b));
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, k = input.knobValues || [0, 2, 0, 0.06];
  S.hue = k[0];
  S.pace = cl(k[1], 0.4, 3);
  S.res = cl(k[2], -1, 1);
  S.cap = round(S.res < 0 ? 44 * pow(2.8, S.res) : 44 * pow(2.2, S.res));
  S.shapeT = cl(k[3], -1, 1);
  palette(S);
  dt = cl(dt || 0, 0, 0.1);
  if (!S.warm) {
    S.warm = true;
    S.shape = S.prevT = S.shapeT;
    S.tm = 0;
    seedNet(S);
    // thirty seconds of model time, so the first frame is a net that has already been chasing the data
    for (let s = 0; s < 600; s++) {
      S.tm += 0.05;
      geom(S, S.tm, S.shape);
      for (let q = 0; q < 15; q++) step(S);
    }
    for (let i = 0; i < M; i++) {
      if (!S.alive[i]) continue;
      S.dx[i] = S.px[i];
      S.dy[i] = S.py[i];
      S.born[i] = 5;
      for (let j = i + 1; j < M; j++) if (S.age[i * M + j] >= 0) S.eb[i * M + j] = 0.12 + 0.88 * pow(1 - min(1, S.age[i * M + j] / AGE_SHOWN), 1.6);
    }
    S.gn = 0;
    S.gm = 0;
    S.spn = 0;
    S.sp.fill(0);
    for (let q = 0; q < NS; q++) S.sp[q * 4 + 2] = 9;
  }
  // While Shape is being turned the net learns up to four times as fast, so it re-grows in a second or two.
  S.sr += (abs(S.shapeT - S.prevT) / max(dt, 1e-3) - S.sr) * (1 - exp(-dt / 0.3));
  S.prevT = S.shapeT;
  const md = dt * S.pace * 0.5, boost = 1 + 3 * min(1, S.sr / 0.6);
  S.shape += (S.shapeT - S.shape) * (1 - exp(-dt / 0.25));
  S.tm += md;
  S.clock += dt;
  geom(S, S.tm, S.shape);
  S.acc += SPS * md * boost;
  const n = floor(S.acc);
  S.acc -= n;
  for (let q = 0; q < n; q++) step(S);
  animate(S, dt);
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.warm) return;
  render(S);
  const B = S.B, E = S.E;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      const b0 = min(1, B[o]), b1 = min(1, B[o + 1]), b2 = min(1, B[o + 2]);
      const e0 = E[o], e1 = E[o + 1], e2 = E[o + 2];
      display.setPixel(x, y, (255 * (b0 + e0 - b0 * e0)) | 0, (255 * (b1 + e1 - b1 * e1)) | 0, (255 * (b2 + e2 - b2 * e2)) | 0);
    }
  }
}
