// ===== Patternflow pattern =====
// Title:   Lens Graph
// Family:  proximity
// Idea:    Amber points drift over a dark indigo panel and two are joined by a mint line whenever no third point lies inside the lens the pair makes, each line carrying its faint violet lens, so a point that wanders into a lens makes it flare and the line fade out, and one that leaves lets the line grow back.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the beta-skeleton (David Kirkpatrick and John Radke, 1985, year from memory), with the Gabriel graph at beta 1 (K. Ruben Gabriel and Robert Sokal, 1969, year from memory) and the relative neighbourhood graph at beta 2 (Godfried Toussaint, 1980, year from memory); the walk of the points and the drawing original, pattern round 334
// Round:   334
// ===============================
// @matrix 64x128
// @knobs Lens=-0.15..1.6, Sites=1.5..4.5, Relax=-1..1, Reach=-1..1
//
// Knob 1: Lens. How fat the lens is that has to stay empty for two points to be joined, beta = 2 to the power of the knob. At the bottom beta is 0.9 and 16 points are joined by about 35 lines. At the opening, 0, beta is 1, the Gabriel graph, the lens being the disc with the pair as its diameter: about 25 lines. At 1 beta is 2, the relative neighbourhood graph, two discs of the pair's own length around its two ends: 16 lines. At the top beta is 3, a fat vesica, and about 12 lines are left, close to a spanning tree broken in places.
// Knob 2: Sites. How many points: 8 times the knob, so 12 at the bottom, 16 at the opening and 36 at the top. A new point goes to the emptiest of eight random spots and fades in over 0.4 s; the last one fades out over the same time, its lines with it.
// Knob 3: Relax. How the points treat each other. Up from 0, the opening, they push apart from further away, from half the average spacing to 0.95 of it, and harder, until at 1 they settle into an even lattice where the lines make a triangulation. Down from 0 four hidden centres on slow paths pull each point toward the nearest one, until at -1 the points gather in clumps joined by long bridges. Points closer than 10 LED, or than half the average spacing if that is more, are always pushed apart.
// Knob 4: Reach. How lopsided distance is. At 0 the lens is round. Up from 0 a step sideways counts for more and more, four steps along the panel at 1, so the lens stands tall and narrow and the lines run top to bottom. Down from 0 a step along the panel counts for more, and the lines run across the panel.
//
// The graph. Two points are joined when no third point lies inside their lens. From beta 1 up the lens is the part shared by two discs of radius beta/2 times the pair's length, each with one end of the pair on its rim and its centre on the pair's line. Below 1 it is the part shared by two discs of radius 1/(2 beta) times the length, both with the pair on their rim and their centres either side of the line. The graph is rebuilt 15 times a second. A point found in the way is remembered, so a blocked pair costs one test. A joined pair gives way only when that point is 3% inside the rim and a blocked one joins only when it is 3% outside, so a point on a rim does not make a line flicker. Lines fade in over 0.2 s and out over 0.25 s.
//
// The picture. Under every line its lens is filled with a faint violet, which deepens where lenses overlap. The nearer a point comes to a lens's rim, the brighter the lens and the paler its line, until a thin lilac outline shows round the lens and the point's halo swells: that point is holding the line up, or has just cut it. With more than 56 lines only the lenses with a point near the rim are filled, and from 50 lines on the lines are drawn dimmer. The points are amber with a soft halo.
//
// The walk. Each point is kicked at random 30 times a second and slowed by friction, so it wanders on a path that never closes, about 1.5 LED a second with 16 points. Pairs closer than a share of the average spacing push apart, harder as Relax goes up. A point that is not shown does not move. The first frame starts from 13 s of the walk already done at the knobs as they are.
//
// The device twin, lens-graph.h, draws the same frames: integer arithmetic on small tables built at load, one 32-bit seed drawn once, clocks in microseconds.

const W = 64;
const H = 128;
const N = 40;
const TICK_US = 33333;
const PRE_TICKS = 400;
const MARG = 768; // 3 LED, Q8

// ---- tables -------------------------------------------------------------
const SM = new Uint8Array(256); // smoothstep for the fades
for (let i = 0; i < 256; i++) {
  const t = i / 255;
  SM[i] = Math.round(255 * t * t * (3 - 2 * t));
}
const CIRC = new Uint16Array(257); // 256 * sqrt(1 - (k / 256)^2)
for (let k = 0; k <= 256; k++) CIRC[k] = Math.round(256 * Math.sqrt(Math.max(0, 1 - (k / 256) * (k / 256))));
const BETA = new Int16Array(256); // Q8 beta over the Lens knob
for (let i = 0; i < 256; i++) BETA[i] = Math.round(256 * Math.pow(2, -0.15 + (1.75 * i) / 255));
const HC = new Int16Array(128); // for beta Q8 128..255: 256 * sqrt(1 / beta^2 - 1) / 2
for (let i = 0; i < 128; i++) {
  const b = (128 + i) / 256;
  HC[i] = Math.round(128 * Math.sqrt(Math.max(0, 1 / (b * b) - 1)));
}
const SPC = new Int32Array(N + 1); // the average spacing for n points, Q8 LED
for (let n = 1; n <= N; n++) SPC[n] = isqrt(Math.floor(440401920 / n)); // 256 * sqrt(6720 / n)
const PN = 48;
const PROF = new Uint8Array(PN); // a line's cross-section, 32 steps a LED
for (let k = 0; k < PN; k++) {
  const d = k / 32;
  let t = (1.45 - d) / 0.8;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  PROF[k] = Math.round(255 * t * t * (3 - 2 * t));
}
const DN = 400;
const DOT = new Uint8Array(DN); // a point's profile by squared distance, 8 steps a LED squared
for (let k = 0; k < DN; k++) {
  const r = Math.sqrt(k / 8);
  let c = (3.0 - r) / 1.1;
  c = c < 0 ? 0 : c > 1 ? 1 : c;
  c = c * c * (3 - 2 * c);
  let h = 1 - r / 6.5;
  h = h < 0 ? 0 : h;
  DOT[k] = Math.round(255 * Math.max(c, 0.34 * h * h));
}
// colour ramps: violet for the lens, teal to mint for the lines, amber for the points
const LUT_L = new Uint8Array(768);
const LUT_E = new Uint8Array(768);
const LUT_D = new Uint8Array(768);
for (let i = 0; i < 256; i++) {
  const lv = Math.pow(Math.min(1, i / 110), 0.9);
  LUT_L[i * 3] = Math.round(104 * lv);
  LUT_L[i * 3 + 1] = Math.round(70 * lv);
  LUT_L[i * 3 + 2] = Math.round(196 * lv);
  const t = i / 255;
  const m = t * t;
  const ev = Math.pow(t, 0.75);
  LUT_E[i * 3] = Math.round((0 + 96 * m) * ev);
  LUT_E[i * 3 + 1] = Math.round((150 + 92 * m) * ev);
  LUT_E[i * 3 + 2] = Math.round((156 + 30 * m) * ev);
  const dv = Math.pow(t, 0.6);
  let h = (t - 0.82) / 0.18;
  h = h < 0 ? 0 : h > 1 ? 1 : h;
  const u = Math.pow(t, 0.7);
  LUT_D[i * 3] = Math.round(((120 + 135 * u) * (1 - h) + 255 * h) * dv);
  LUT_D[i * 3 + 1] = Math.round(((48 + 128 * u) * (1 - h) + 196 * h) * dv);
  LUT_D[i * 3 + 2] = Math.round(((6 + 34 * u) * (1 - h) + 96 * h) * dv);
}

// a sine in Q14, 1024 steps a turn, for the four drifting centres that pull the points together when Relax is below 0
const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);
// their paths: a turn takes this many seconds on x and on y, none of them a multiple of another
const PERIOD_X = [61, 83, 47, 71];
const PERIOD_Y = [53, 97, 67, 79];
const PH_INC = new Uint32Array(8); // phase added per step, 2^32 per turn
for (let k = 0; k < 4; k++) {
  PH_INC[k] = Math.floor(4294967296 / (PERIOD_X[k] * 30));
  PH_INC[4 + k] = Math.floor(4294967296 / (PERIOD_Y[k] * 30));
}

const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    ready: 0, n: 0, B: 256, K16: 0, hc: 0, wx: 16, wy: 16, rel: 0,
    px: new Int32Array(N), py: new Int32Array(N), vx: new Int32Array(N), vy: new Int32Array(N),
    ax: new Int32Array(N), ay: new Int32Array(N), Xw: new Int32Array(N), Yw: new Int32Array(N),
    vis: new Uint8Array(N), heat: new Uint8Array(N),
    ex: new Uint8Array(N * N), al: new Uint8Array(N * N), blk: new Uint8Array(N * N).fill(255),
    prs: new Uint8Array(N * N), prb: new Uint8Array(N * N),
    cnt: 0, rng: 0, acc: 0, tick: 0, ph: new Uint32Array(8), cx: new Int32Array(4), cy: new Int32Array(4),
    L: new Uint8Array(W * H), E: new Uint8Array(W * H), D: new Uint8Array(W * H),
    g: new Int32Array(6),
  };
}

// xorshift32
function rnd(st) {
  let s = st.rng;
  s ^= s << 13;
  s ^= s >>> 17;
  s ^= s << 5;
  st.rng = s >>> 0;
  return st.rng;
}

function isqrt(v) {
  if (v <= 0) return 0;
  let res = 0;
  let bit = 1 << 30;
  while (bit > v) bit >>= 2;
  while (bit !== 0) {
    if (v >= res + bit) {
      v -= res + bit;
      res = (res >> 1) + bit;
    } else res >>= 1;
    bit >>= 2;
  }
  return res;
}

// the emptiest of eight random spots among the first cnt points
function place(st, i, cnt) {
  let bx = 0;
  let by = 0;
  let bd = -1;
  for (let c = 0; c < 8; c++) {
    const x = MARG + (((rnd(st) >>> 16) * (W * 256 - 2 * MARG)) >> 16);
    const y = MARG + (((rnd(st) >>> 16) * (H * 256 - 2 * MARG)) >> 16);
    let m = 0x7fffffff;
    for (let j = 0; j < cnt; j++) {
      if (j === i) continue;
      const dx = st.px[j] - x;
      const dy = st.py[j] - y;
      const d = dx * dx + dy * dy;
      if (d < m) m = d;
    }
    if (m > bd) {
      bd = m;
      bx = x;
      by = y;
    }
  }
  st.px[i] = bx;
  st.py[i] = by;
  const k = SPC[st.n] >> 4;
  st.vx[i] = ((((rnd(st) >>> 16) * (2 * k + 1)) >> 16) - k) * 2;
  st.vy[i] = ((((rnd(st) >>> 16) * (2 * k + 1)) >> 16) - k) * 2;
}

function weigh(st) {
  const wx = st.wx;
  const wy = st.wy;
  for (let i = 0; i < N; i++) {
    st.Xw[i] = (st.px[i] * wx) >> 8;
    st.Yw[i] = (st.py[i] * wy) >> 8;
  }
}

// the lens of points i and j in the weighted plane (Q4): two centres and the squared radius
function lensOf(st, i, j, g) {
  const px = st.Xw[i];
  const py = st.Yw[i];
  const dx = st.Xw[j] - px;
  const dy = st.Yw[j] - py;
  const d2 = dx * dx + dy * dy;
  const B = st.B;
  if (B >= 256) {
    const tB = B >> 1;
    const tA = 256 - tB;
    g[0] = px + ((tA * dx) >> 8);
    g[1] = py + ((tA * dy) >> 8);
    g[2] = px + ((tB * dx) >> 8);
    g[3] = py + ((tB * dy) >> 8);
    g[4] = Math.floor((d2 * (B * B)) / 262144);
  } else {
    const mx = px + (dx >> 1);
    const my = py + (dy >> 1);
    const ox = (st.hc * -dy) >> 8;
    const oy = (st.hc * dx) >> 8;
    g[0] = mx + ox;
    g[1] = my + oy;
    g[2] = mx - ox;
    g[3] = my - oy;
    g[4] = Math.floor((d2 * st.K16) / 65536);
  }
  g[5] = d2;
}

// Rebuild the graph: a pair is joined when no other point is inside its lens.
function buildGraph(st) {
  const n = st.n;
  const g = st.g;
  const ex = st.ex;
  const blk = st.blk;
  weigh(st);
  for (let j = n; j < N; j++) for (let i = 0; i < j; i++) ex[i * N + j] = 0;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const idx = i * N + j;
      const was = ex[idx];
      lensOf(st, i, j, g);
      const R2 = g[4];
      if (g[5] < 256) {
        ex[idx] = 0;
        continue;
      }
      // a joined pair gives way 3% inside the rim, a blocked one joins 3% outside it
      const T = was ? R2 - (R2 >> 5) : R2 + (R2 >> 5);
      const c1x = g[0];
      const c1y = g[1];
      const c2x = g[2];
      const c2y = g[3];
      const b = blk[idx];
      if (b < n && b !== i && b !== j) {
        const ax = st.Xw[b] - c1x;
        const ay = st.Yw[b] - c1y;
        const bx = st.Xw[b] - c2x;
        const by = st.Yw[b] - c2y;
        const e1 = ax * ax + ay * ay;
        const e2 = bx * bx + by * by;
        if ((e1 > e2 ? e1 : e2) < T) {
          ex[idx] = 0;
          continue;
        }
      }
      let best = 0x7fffffff;
      let bestR = -1;
      let hit = 0;
      for (let r = 0; r < n; r++) {
        if (r === i || r === j) continue;
        const ax = st.Xw[r] - c1x;
        const ay = st.Yw[r] - c1y;
        const bx = st.Xw[r] - c2x;
        const by = st.Yw[r] - c2y;
        const e1 = ax * ax + ay * ay;
        const e2 = bx * bx + by * by;
        const m = e1 > e2 ? e1 : e2;
        if (m < T) {
          blk[idx] = r;
          hit = 1;
          break;
        }
        if (m < best) {
          best = m;
          bestR = r;
        }
      }
      if (hit) {
        ex[idx] = 0;
        continue;
      }
      ex[idx] = 1;
      st.prb[idx] = bestR < 0 ? 255 : bestR;
      let p = 0;
      if (bestR >= 0) {
        const u = R2 >> 6;
        if (u > 0 && best < R2 + (R2 >> 1)) {
          p = ((3 * u - 2 * (best >> 6)) * 255) / u;
          p = p < 0 ? 0 : p > 255 ? 255 : p | 0;
        }
      }
      st.prs[idx] = p;
    }
  }
}

// One step of the walk, 1/30 s.
function step(st) {
  const n = st.n;
  const rel = st.rel;
  const s = SPC[n];
  const relP = rel > 0 ? rel : 0;
  const relN = rel < 0 ? -rel : 0;
  let Rr = (s * (128 + ((115 * relP) >> 8))) >> 8;
  if (Rr < 2560) Rr = 2560;
  const Kr = (2048 * (256 + ((384 * relP) >> 8))) >> 8;
  const ax = st.ax;
  const ay = st.ay;
  for (let i = 0; i < n; i++) {
    ax[i] = 0;
    ay[i] = 0;
  }
  // the four centres drift on paths that never close
  for (let k = 0; k < 8; k++) st.ph[k] = (st.ph[k] + PH_INC[k]) >>> 0;
  for (let k = 0; k < 4; k++) {
    st.cx[k] = 8192 + ((5632 * SIN[st.ph[k] >>> 22]) >> 14);
    st.cy[k] = 16384 + ((12800 * SIN[st.ph[4 + k] >>> 22]) >> 14);
  }
  const Rr2 = Rr * Rr;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      let dx = st.px[j] - st.px[i];
      const dy = st.py[j] - st.py[i];
      let d2 = dx * dx + dy * dy;
      if (d2 >= Rr2) continue;
      if (d2 === 0) {
        dx = 1;
        d2 = 1;
      }
      const d = isqrt(d2) || 1;
      const f = Math.floor((Kr * (Rr - d)) / Rr);
      const fx = Math.trunc((f * dx) / d);
      const fy = Math.trunc((f * dy) / d);
      ax[i] -= fx;
      ay[i] -= fy;
      ax[j] += fx;
      ay[j] += fy;
    }
  }
  if (relN > 0) {
    const kc = (64 * relN) >> 8;
    for (let i = 0; i < n; i++) {
      let bd = 0x7fffffff;
      let bk = 0;
      for (let k = 0; k < 4; k++) {
        const dx = st.cx[k] - st.px[i];
        const dy = st.cy[k] - st.py[i];
        const d = dx * dx + dy * dy;
        if (d < bd) {
          bd = d;
          bk = k;
        }
      }
      ax[i] += ((st.cx[bk] - st.px[i]) * kc) >> 10;
      ay[i] += ((st.cy[bk] - st.py[i]) * kc) >> 10;
    }
  }
  const K = (s * 15) >> 9;
  const xmax = W * 256 - MARG;
  const ymax = H * 256 - MARG;
  for (let i = 0; i < n; i++) {
    let vx = st.vx[i];
    let vy = st.vy[i];
    vx += (ax[i] * 1092) >> 15;
    vy += (ay[i] * 1092) >> 15;
    vx += (((rnd(st) >>> 16) * (2 * K + 1)) >> 16) - K;
    vy += (((rnd(st) >>> 16) * (2 * K + 1)) >> 16) - K;
    vx -= Math.trunc((vx * 41) / 1024);
    vy -= Math.trunc((vy * 41) / 1024);
    let x = st.px[i] + ((vx * 1092) >> 15);
    let y = st.py[i] + ((vy * 1092) >> 15);
    if (x < MARG) {
      x = 2 * MARG - x;
      vx = vx < 0 ? -vx : vx;
    } else if (x > xmax) {
      x = 2 * xmax - x;
      vx = vx > 0 ? -vx : vx;
    }
    if (y < MARG) {
      y = 2 * MARG - y;
      vy = vy < 0 ? -vy : vy;
    } else if (y > ymax) {
      y = 2 * ymax - y;
      vy = vy > 0 ? -vy : vy;
    }
    st.px[i] = x;
    st.py[i] = y;
    st.vx[i] = vx;
    st.vy[i] = vy;
  }
}

function tickOnce(st) {
  step(st);
  st.tick++;
  if ((st.tick & 1) === 0) buildGraph(st);
}

function knobs(st, kv) {
  const k0 = kv[0] < -0.15 ? -0.15 : kv[0] > 1.6 ? 1.6 : kv[0];
  let bi = Math.floor((k0 + 0.15) * (255 / 1.75) + 0.5);
  bi = bi < 0 ? 0 : bi > 255 ? 255 : bi;
  st.B = BETA[bi];
  if (st.B < 256) {
    st.K16 = Math.floor(1073741824 / (st.B * st.B));
    st.hc = HC[st.B - 128];
  }
  const k1 = kv[1] < 1.5 ? 1.5 : kv[1] > 4.5 ? 4.5 : kv[1];
  const n = Math.floor(k1 * 8 + 0.5);
  const k2 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  st.rel = Math.floor(k2 * 256);
  const k3 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  const re = Math.floor(k3 * 256);
  st.wx = 16 + (re > 0 ? (re * 48) >> 8 : 0);
  st.wy = 16 + (re < 0 ? (-re * 48) >> 8 : 0);
  return n;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const n = knobs(st, kv);
  const us = Math.round(dt * 1e6);

  if (!st.ready) {
    st.ready = 1;
    st.rng = rnd32() >>> 0 || 0x9e3779b9;
    st.n = n;
    for (let k = 0; k < 8; k++) st.ph[k] = rnd(st);
    for (let i = 0; i < N; i++) place(st, i, i < n ? i : n);
    for (let i = 0; i < n; i++) st.vis[i] = 255;
    for (let t = 0; t < PRE_TICKS; t++) step(st);
    buildGraph(st);
    let cnt = 0;
    for (let i = 0; i < N; i++)
      for (let j = i + 1; j < N; j++) {
        st.al[i * N + j] = st.ex[i * N + j] ? 255 : 0;
        cnt += st.ex[i * N + j];
      }
    st.cnt = cnt;
    return;
  }

  if (n > st.n) {
    for (let i = st.n; i < n; i++) if (st.vis[i] === 0) place(st, i, i);
  }
  st.n = n;

  st.acc += us > 100000 ? 100000 : us;
  let ticks = 0;
  while (st.acc >= TICK_US && ticks < 4) {
    st.acc -= TICK_US;
    tickOnce(st);
    ticks++;
  }
  if (ticks === 4 && st.acc >= TICK_US) st.acc = 0;

  const inc = (us * 1337) >> 20;
  const dec = (us * 1050) >> 20;
  const vi = (us * 667) >> 20;
  for (let i = 0; i < N; i++) {
    const v = st.vis[i];
    if (i < n) st.vis[i] = v + vi > 255 ? 255 : v + vi;
    else st.vis[i] = v - vi < 0 ? 0 : v - vi;
  }
  let cnt = 0;
  for (let i = 0; i < N; i++) {
    for (let j = i + 1; j < N; j++) {
      const idx = i * N + j;
      const a = st.al[idx];
      if (st.ex[idx]) st.al[idx] = a + inc > 255 ? 255 : a + inc;
      else if (a > 0) st.al[idx] = a - dec < 0 ? 0 : a - dec;
      if (st.al[idx]) cnt++;
    }
  }
  st.cnt = cnt;
}

// Add v along one row of the lens plane, from column a to b.
function bump(L, o, a, b, v) {
  for (let x = a; x <= b; x++) {
    const t = L[o + x] + v;
    L[o + x] = t > 255 ? 255 : t;
  }
}

// Fill the lens whose centres and squared radius are in g (weighted plane, Q4) into L: `add` inside, `rim` along its outline.
function paintLens(st, g, add, rim) {
  const L = st.L;
  const wx = st.wx;
  const wy = st.wy;
  const R = isqrt(g[4]);
  if (R <= 0) return;
  const cx1 = Math.trunc((g[0] * 256) / wx);
  const cy1 = Math.trunc((g[1] * 256) / wy);
  const cx2 = Math.trunc((g[2] * 256) / wx);
  const cy2 = Math.trunc((g[3] * 256) / wy);
  const Rx = Math.trunc((R * 256) / wx);
  const Ry = Math.trunc((R * 256) / wy);
  if (Ry < 1) return;
  const IRy = Math.floor(16777216 / Ry);
  const top = (cy1 > cy2 ? cy1 : cy2) - Ry;
  const bot = (cy1 < cy2 ? cy1 : cy2) + Ry;
  let y0 = (top + 127) >> 8;
  let y1 = ((bot + 127) >> 8) - 1;
  y0 = y0 < 0 ? 0 : y0;
  y1 = y1 > H - 1 ? H - 1 : y1;
  let pl = -1;
  let pr = -1;
  let lastY = -1;
  let lastS = 0;
  let lastE = 0;
  for (let y = y0; y <= y1; y++) {
    const yc = y * 256 + 128;
    let a1 = yc - cy1;
    a1 = a1 < 0 ? -a1 : a1;
    let a2 = yc - cy2;
    a2 = a2 < 0 ? -a2 : a2;
    if (a1 >= Ry || a2 >= Ry) continue;
    const h1 = (Rx * CIRC[(a1 * IRy) >> 16]) >> 8;
    const h2 = (Rx * CIRC[(a2 * IRy) >> 16]) >> 8;
    const l1 = cx1 - h1;
    const l2 = cx2 - h2;
    const r1 = cx1 + h1;
    const r2 = cx2 + h2;
    const xl = l1 > l2 ? l1 : l2;
    const xr = r1 < r2 ? r1 : r2;
    if (xl >= xr) continue;
    let xs = (xl + 127) >> 8;
    let xe = ((xr + 127) >> 8) - 1;
    const cutL = xs < 0;
    const cutR = xe > W - 1;
    xs = xs < 0 ? 0 : xs;
    xe = xe > W - 1 ? W - 1 : xe;
    if (xs > xe) continue;
    const row = y * W;
    bump(L, row, xs, xe, add);
    if (rim > 0) {
      if (pl < 0) bump(L, row, xs, xe, rim);
      else {
        if (!cutL) bump(L, row, pl < xs ? pl : xs, pl < xs ? xs : pl, rim);
        if (!cutR) bump(L, row, pr < xe ? pr : xe, pr < xe ? xe : pr, rim);
      }
    }
    pl = xs;
    pr = xe;
    lastY = y;
    lastS = xs;
    lastE = xe;
  }
  if (rim > 0 && lastY >= 0) bump(L, lastY * W, lastS, lastE, rim);
}

// A line about 2 LED thick with soft shoulders, from (x0, y0) to (x1, y1) in Q8 LED, strength a, kept as the brightest of what is already there.
function stroke(st, x0, y0, x1, y1, a) {
  const E = st.E;
  const dx = x1 - x0;
  const dy = y1 - y0;
  const adx = dx < 0 ? -dx : dx;
  const ady = dy < 0 ? -dy : dy;
  if (adx === 0 && ady === 0) return;
  const len = isqrt(dx * dx + dy * dy);
  if (adx >= ady) {
    let ax = x0;
    let ay = y0;
    let bx = x1;
    let by = y1;
    if (ax > bx) {
      ax = x1;
      ay = y1;
      bx = x0;
      by = y0;
    }
    const cosq = Math.trunc((adx * 256) / len);
    const slope = Math.trunc(((by - ay) * 32768) / (bx - ax));
    const reach = Math.floor(95027 / cosq); // 1.45 LED across the line, as a distance along the column, Q8
    let i0 = ax >> 8;
    let i1 = bx >> 8;
    i0 = i0 < 0 ? 0 : i0;
    i1 = i1 > W - 1 ? W - 1 : i1;
    for (let ix = i0; ix <= i1; ix++) {
      let u = ix * 256 + 128;
      u = u < ax ? ax : u > bx ? bx : u;
      const m = ay + (((u - ax) * slope) >> 15);
      const j1 = (m + reach) >> 8;
      for (let iy = (m - reach) >> 8; iy <= j1; iy++) {
        if (iy < 0 || iy > H - 1) continue;
        let v = iy * 256 + 128 - m;
        v = v < 0 ? -v : v;
        if (v > reach) continue;
        const pd = (v * cosq) >> 11;
        if (pd >= PN) continue;
        const val = (PROF[pd] * a) >> 8;
        const k = iy * W + ix;
        if (val > E[k]) E[k] = val;
      }
    }
  } else {
    let ax = x0;
    let ay = y0;
    let bx = x1;
    let by = y1;
    if (ay > by) {
      ax = x1;
      ay = y1;
      bx = x0;
      by = y0;
    }
    const sinq = Math.trunc((ady * 256) / len);
    const slope = Math.trunc(((bx - ax) * 32768) / (by - ay));
    const reach = Math.floor(95027 / sinq);
    let j0 = ay >> 8;
    let j1 = by >> 8;
    j0 = j0 < 0 ? 0 : j0;
    j1 = j1 > H - 1 ? H - 1 : j1;
    for (let iy = j0; iy <= j1; iy++) {
      let u = iy * 256 + 128;
      u = u < ay ? ay : u > by ? by : u;
      const m = ax + (((u - ay) * slope) >> 15);
      const i1 = (m + reach) >> 8;
      for (let ix = (m - reach) >> 8; ix <= i1; ix++) {
        if (ix < 0 || ix > W - 1) continue;
        let v = ix * 256 + 128 - m;
        v = v < 0 ? -v : v;
        if (v > reach) continue;
        const pd = (v * sinq) >> 11;
        if (pd >= PN) continue;
        const val = (PROF[pd] * a) >> 8;
        const k = iy * W + ix;
        if (val > E[k]) E[k] = val;
      }
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const L = st.L;
  const E = st.E;
  const D = st.D;
  L.fill(0);
  E.fill(0);
  D.fill(0);
  st.heat.fill(0);
  weigh(st);
  const g = st.g;
  // a dense graph is drawn dimmer, so that a tangle of lines does not glare
  let over = st.cnt - 50;
  over = over < 0 ? 0 : over > 70 ? 70 : over;
  const gain = 256 - ((over * 3) >> 1);
  const sc = 256 + (((st.n - 12) * 96) / 24 | 0);

  for (let i = 0; i < N; i++) {
    for (let j = i + 1; j < N; j++) {
      const idx = i * N + j;
      const a0 = st.al[idx];
      if (a0 === 0) continue;
      const vm = st.vis[i] < st.vis[j] ? st.vis[i] : st.vis[j];
      const a = (SM[a0] * vm) >> 8;
      if (a === 0) continue;
      lensOf(st, i, j, g);
      let p;
      let hot;
      if (st.ex[idx]) {
        p = (st.prs[idx] * a) >> 8;
        hot = st.prb[idx];
      } else {
        p = a;
        hot = st.blk[idx];
      }
      if (hot < N && p > st.heat[hot]) st.heat[hot] = p;
      const add = (10 * (256 + p) * a) >> 16;
      const rim = p > 60 ? (56 * (p - 60) * a) >> 16 : 0;
      if ((add > 0 || rim > 0) && (st.cnt <= 56 || p >= 40)) paintLens(st, g, add, rim);
      stroke(st, st.px[i], st.py[i], st.px[j], st.py[j], ((a - ((a * p) >> 10)) * gain) >> 8);
    }
  }

  for (let i = 0; i < N; i++) {
    const vis = st.vis[i];
    if (vis === 0) continue;
    const x = st.px[i];
    const y = st.py[i];
    const sh = ((256 - (st.heat[i] >> 2)) * sc) >> 8;
    const cx = x >> 8;
    const cy = y >> 8;
    for (let iy = cy - 7; iy <= cy + 6; iy++) {
      if (iy < 0 || iy > H - 1) continue;
      const ddy = iy * 256 + 128 - y;
      for (let ix = cx - 7; ix <= cx + 6; ix++) {
        if (ix < 0 || ix > W - 1) continue;
        const ddx = ix * 256 + 128 - x;
        const k = ((ddx * ddx + ddy * ddy) >> 13);
        const q = (k * sh) >> 8;
        if (q >= DN) continue;
        const v = (DOT[q] * vis) >> 8;
        const o = iy * W + ix;
        if (v > D[o]) D[o] = v;
      }
    }
  }

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const k = y * W + x;
      const l = L[k];
      const e = E[k];
      const d = D[k];
      let r = 3;
      let gg = 5;
      let b = 22;
      if (l) {
        r += LUT_L[l * 3];
        gg += LUT_L[l * 3 + 1];
        b += LUT_L[l * 3 + 2];
      }
      if (e) {
        const ee = d ? (e * (255 - d)) >> 8 : e;
        r += LUT_E[ee * 3];
        gg += LUT_E[ee * 3 + 1];
        b += LUT_E[ee * 3 + 2];
      }
      if (d) {
        r += LUT_D[d * 3];
        gg += LUT_D[d * 3 + 1];
        b += LUT_D[d * 3 + 2];
      }
      display.setPixel(x, y, r > 255 ? 255 : r, gg > 255 ? 255 : gg, b > 255 ? 255 : b);
    }
  }
}
