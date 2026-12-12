// ===== Patternflow pattern =====
// Title:   Edgewise
// Family:  selfassembly
// Idea:    A crowd of round robots that only know their neighbours rebuilds itself into a new shape one robot at a time: robots leave the far side of the crowd and walk single file round its edge, and each one stops inside the shape where its next step would leave the shape or pass a robot of its own layer, so the shape fills ring by ring out of a seed, and the finished shape becomes the crowd the next one is built from.
// Author:  patternflow-lab
// Date:    2026-12-12
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 444; edge-following and gradient self-assembly from programmable self-assembly in a thousand-robot swarm (Michael Rubenstein, Alejandro Cornejo and Radhika Nagpal, 2014)
// Round:   444
// ===============================
// @matrix 64x128
// @knobs Branch=-1..1, Stream=0..4, Layers=-1..1, Pace=-1..1
//
// Knob 1: Branch. The shape the crowd builds: at -1 a broad spine from the crowd to the far end of the panel, at 0 a spine with three arms, at 1 a thinner spine with six arms that fork.
// Knob 2: Stream. How many robots walk at once: three at 0, ten at 2 and sixteen at 4, in a close file.
// Knob 3: Layers. When a walker stops: at 1 before it would pass a robot of its own layer, so the shape fills in even rings; at -1 it may run three layers past its own, so fingers of robots push ahead along the edge and the rings come in ragged.
// Knob 4: Pace. How fast the robots walk, six cells a second at -1, ten at 0 and twenty at 1.

const W = 64;
const H = 128;
const N = W * H;
const TICK = 16667; // microseconds a step, 60 a second
const NI = 16; // cells a row (odd rows have 15)
const NJ = 36; // rows
const NC = NI * NJ;
const ROBOTS = 96;
const MAXW = 16;
const PH_BUILD = 0;
const PH_BLOOM = 1;
const PH_HOLD = 2;
const PH_TURN = 3;
const HOLD = 100;
const STALL = 240 * 256; // cells walked, in 1/256, without a robot stopping before a shape is called done
const TURN = 70;
const BLOOM_STEP = 4; // ticks a layer as the finished shape lights up
const PERIOD = 18; // layers a turn of the palette

// three colours a shape runs through, layer by layer, and back
// prettier-ignore
const PAL = [
  255, 214, 110, 255, 84, 120, 150, 76, 255,
  120, 255, 214, 60, 168, 255, 120, 84, 255,
  255, 128, 84, 255, 60, 168, 96, 128, 255,
  196, 255, 110, 60, 222, 168, 50, 140, 255,
  150, 205, 255, 204, 120, 255, 255, 90, 160,
  100, 255, 150, 255, 246, 120, 255, 120, 70,
  255, 110, 200, 255, 200, 96, 120, 236, 255,
  240, 240, 255, 120, 180, 255, 255, 120, 220,
];
const NPAL = 8;
const WALK = [255, 244, 214];
const CROWD = [10, 14, 26];
const CROWD_MIX = 128;
const TRAIL = 6; // how fast the glow a walker leaves behind fades, in 1/256 a step
const GHOST = 64; // how bright the shape's plan shows before robots fill it, out of 256

// walk speed in 1/256 cell a tick, at Pace -1, -0.75, ... 1
const SPD = [24, 28, 33, 38, 44, 52, 61, 72, 85, 85];

// lattice: cell centres in 1/256 LED, neighbours in the order E, NE, NW, W, SW, SE
const XQ = new Int32Array(NC);
const YQ = new Int32Array(NC);
const VALID = new Uint8Array(NC);
const NB = new Int32Array(NC * 6);
const INNER = new Uint8Array(NC); // not on the panel's edge, where a robot may stand
for (let j = 0; j < NJ; j++) {
  for (let i = 0; i < NI; i++) {
    const c = j * NI + i;
    const odd = j & 1;
    VALID[c] = odd && i === NI - 1 ? 0 : 1;
    XQ[c] = (2 + 4 * i + 2 * odd) * 256;
    YQ[c] = 640 + j * 896;
  }
}
{
  const at = (i, j) => (i < 0 || j < 0 || i >= NI || j >= NJ || !VALID[j * NI + i] ? -1 : j * NI + i);
  for (let j = 0; j < NJ; j++) {
    for (let i = 0; i < NI; i++) {
      const c = j * NI + i;
      const o = j & 1;
      NB[c * 6] = at(i + 1, j);
      NB[c * 6 + 1] = at(i + o, j - 1);
      NB[c * 6 + 2] = at(i - 1 + o, j - 1);
      NB[c * 6 + 3] = at(i - 1, j);
      NB[c * 6 + 4] = at(i - 1 + o, j + 1);
      NB[c * 6 + 5] = at(i + o, j + 1);
    }
  }
  for (let c = 0; c < NC; c++) {
    INNER[c] = VALID[c];
    for (let d = 0; d < 6; d++) if (NB[c * 6 + d] < 0) INNER[c] = 0;
  }
}

// sprites by where the centre falls within an LED, in eighths: a disc 3.5 LEDs across (6 by 6)
// and a soft halo 8.4 across (10 by 10), from 4 by 4 samples an LED
const DISC = new Uint8Array(64 * 36);
const HALO = new Uint8Array(64 * 100);
{
  const R2 = 56 * 56;
  const H2 = 134 * 134;
  const HN = Math.floor((H2 * H2) / 256);
  for (let fy = 0; fy < 8; fy++) {
    for (let fx = 0; fx < 8; fx++) {
      const s = fy * 8 + fx;
      for (let py = 0; py < 6; py++) {
        for (let px = 0; px < 6; px++) {
          let n = 0;
          for (let sy = 0; sy < 4; sy++) {
            for (let sx = 0; sx < 4; sx++) {
              const dx = (px - 2) * 32 + 4 + 8 * sx - fx * 4;
              const dy = (py - 2) * 32 + 4 + 8 * sy - fy * 4;
              if (dx * dx + dy * dy < R2) n++;
            }
          }
          DISC[s * 36 + py * 6 + px] = Math.min(255, n * 16);
        }
      }
      for (let py = 0; py < 10; py++) {
        for (let px = 0; px < 10; px++) {
          let v = 0;
          for (let sy = 0; sy < 4; sy++) {
            for (let sx = 0; sx < 4; sx++) {
              const dx = (px - 4) * 32 + 4 + 8 * sx - fx * 4;
              const dy = (py - 4) * 32 + 4 + 8 * sy - fy * 4;
              const q = H2 - dx * dx - dy * dy;
              if (q > 0) v += Math.floor((q * q) / HN);
            }
          }
          HALO[s * 100 + py * 10 + px] = Math.min(255, v >> 4);
        }
      }
    }
  }
}

// smoothstep in 1/256, for the gait between two cells
const EASE = new Int32Array(257);
for (let i = 0; i <= 256; i++) EASE[i] = (i * i * (768 - 2 * i)) >> 16;

// sine in Q14, 4096 steps a turn, from a Taylor series in integers so the twin builds the same table
const SIN = new Int32Array(4096);
{
  const ONE = 16777216;
  for (let i = 0; i <= 1024; i++) {
    const x = Math.floor((i * 26353590) / 1024);
    const x2 = Math.floor((x * x) / ONE);
    let t = ONE - Math.floor(x2 / 72);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 42);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 20);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 6);
    SIN[i] = Math.min(16384, Math.floor((Math.floor((x * t) / ONE) + 512) / 1024));
  }
  for (let j = 1; j < 1024; j++) SIN[1024 + j] = SIN[1024 - j];
  for (let j = 1; j < 2048; j++) SIN[2048 + j] = -SIN[j];
}
const sin14 = (a) => SIN[a & 4095];
const cos14 = (a) => SIN[(a + 1024) & 4095];
// the direction of (dx, dy) in 4096ths of a turn, by walking the sine table
function angleOf(dx, dy) {
  let best = 0;
  let bv = -2147483647;
  for (let a = 0; a < 4096; a += 16) {
    const v = cos14(a) * dx + sin14(a) * dy;
    if (v > bv) {
      bv = v;
      best = a;
    }
  }
  return best;
}

const rnd32 = () => Math.floor(Math.random() * 4294967296) >>> 0;

function next(st) {
  let s = st.seed;
  s = (s ^ (s << 13)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  s = (s ^ (s << 5)) >>> 0;
  st.seed = s;
  return s;
}
const rndInt = (st, n) => ((next(st) >>> 16) * n) >>> 16;
function nextS(st) {
  let s = st.rs;
  s = (s ^ (s << 13)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  s = (s ^ (s << 5)) >>> 0;
  st.rs = s;
  return s;
}
const rndS = (st, n) => ((nextS(st) >>> 16) * n) >>> 16;

function newState() {
  return {
    seed: 1,
    rs: 1,
    init: false,
    tacc: 0,
    tick: 0,
    k1: 0,
    k2: 8192,
    k3: 0,
    k4: 0,
    kind: new Uint8Array(NC), // 0 free, 1 crowd, 2 built, 3 a walker
    grad: new Uint8Array(NC), // layers from the seed
    mark: new Uint8Array(NC), // 1 built in this shape, 2 fading into the crowd
    cr: new Uint8Array(NC),
    cg: new Uint8Array(NC),
    cb: new Uint8Array(NC),
    born: new Int32Array(NC), // the tick a robot stopped
    target: new Uint8Array(NC),
    plan: new Uint8Array(NC), // steps from the seed inside the shape, the layer a robot will take there
    trail: new Uint8Array(NC), // the glow where a walker has just been
    out: new Uint8Array(NC), // free and reachable from the panel's edge
    order: new Int32Array(NC),
    seen: new Uint8Array(NC),
    nw: 0,
    wc: new Int32Array(MAXW),
    wp: new Int32Array(MAXW),
    wd: new Int32Array(MAXW),
    wf: new Int32Array(MAXW),
    ws: new Int32Array(MAXW),
    ww: new Int32Array(MAXW),
    wr: new Int32Array(MAXW),
    wg: new Int32Array(MAXW),
    wb: new Int32Array(MAXW),
    phase: PH_BUILD,
    pt: 0,
    gen: 0,
    pal: 0,
    seedCell: 0,
    a0: 1024,
    ax: 0,
    ay: 0,
    shape: 1,
    shapeK: 0,
    left: 0,
    crowd: 0,
    cool: 0,
    still: 0,
    maxG: 0,
    OUT: new Uint8Array(N * 3),
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(16384, Math.floor(kv[1] * 4096)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

const walkers = (st) => 3 + ((st.k2 * 13 + 8192) >> 14);
function speed(st) {
  const u = st.k4 + 4096;
  const i = u >> 10;
  const f = u & 1023;
  return SPD[i] + (((SPD[i + 1] - SPD[i]) * f) >> 10);
}
// how many layers past its own a walker lets itself run before it stops, 0 to 3
const slack = (st) => ((4096 - st.k3) * 3) >> 13;

// the colour of layer g in palette p
function layerColour(st, p, g, rgb) {
  const ph = Math.floor(((g % PERIOD) * 3 * 4096) / PERIOD);
  const k = ph >> 12;
  const f = ph & 4095;
  const a = p * 9 + k * 3;
  const b = p * 9 + (k === 2 ? 0 : k * 3 + 3);
  for (let c = 0; c < 3; c++) {
    let v = PAL[a + c] + (((PAL[b + c] - PAL[a + c]) * f) >> 12);
    if (g & 1) v = (v * 212) >> 8;
    rgb[c] = v;
  }
}

const isStill = (k) => k === 1 || k === 2;
function touches(st, n) {
  for (let d = 0; d < 6; d++) {
    const m = NB[n * 6 + d];
    if (m >= 0 && isStill(st.kind[m])) return true;
  }
  return false;
}

// free cells reachable from the panel's edge, walkers counting as free
function flood(st) {
  const kind = st.kind;
  const out = st.out;
  const q = st.order;
  out.fill(0);
  let h = 0;
  let t = 0;
  for (let c = 0; c < NC; c++) {
    if (!VALID[c] || (kind[c] !== 0 && kind[c] !== 3)) continue;
    let edge = false;
    for (let d = 0; d < 6; d++) if (NB[c * 6 + d] < 0) edge = true;
    if (edge) {
      out[c] = 1;
      q[t++] = c;
    }
  }
  while (h < t) {
    const c = q[h++];
    for (let d = 0; d < 6; d++) {
      const n = NB[c * 6 + d];
      if (n >= 0 && !out[n] && (kind[n] === 0 || kind[n] === 3)) {
        out[n] = 1;
        q[t++] = n;
      }
    }
  }
}
function onEdge(st, c) {
  for (let d = 0; d < 6; d++) {
    const n = NB[c * 6 + d];
    if (n >= 0 && st.out[n]) return true;
  }
  return false;
}

// the shape: a spine from the seed to the far side of the free ground and arms off it, as
// capsules in 1/16 LED
const CAP = 24;
const CA = new Int32Array(CAP * 5); // ax, ay, bx, by, r
function capsule(n, ax, ay, bx, by, r) {
  CA[n * 5] = ax;
  CA[n * 5 + 1] = ay;
  CA[n * 5 + 2] = bx;
  CA[n * 5 + 3] = by;
  CA[n * 5 + 4] = r;
}
// exact in whole numbers: the products stay below 2^53 here and in 64 bits in the twin
function inCapsule(n, px, py) {
  const ax = CA[n * 5];
  const ay = CA[n * 5 + 1];
  const dx = CA[n * 5 + 2] - ax;
  const dy = CA[n * 5 + 3] - ay;
  const r2 = CA[n * 5 + 4] * CA[n * 5 + 4];
  const vx = px - ax;
  const vy = py - ay;
  const t = vx * dx + vy * dy;
  if (t <= 0) return vx * vx + vy * vy <= r2;
  const l2 = dx * dx + dy * dy;
  if (t >= l2) {
    const ex = vx - dx;
    const ey = vy - dy;
    return ex * ex + ey * ey <= r2;
  }
  const cr = vx * dy - vy * dx;
  return cr * cr <= r2 * l2;
}

function buildCapsules(st, scale) {
  st.rs = st.shape;
  const bb = (st.shapeK + 4096) >> 1;
  const arms = (bb * 6 + 2048) >> 12; // 0 to 6
  const half = (((208 - ((120 * bb) >> 12)) * scale) >> 8) + rndS(st, 16);
  const sx = XQ[st.seedCell] >> 4;
  const sy = YQ[st.seedCell] >> 4;
  const ex = st.ax;
  const ey = st.ay;
  // the spine, from the seed to the far side of the free ground
  capsule(0, sx, sy, ex, ey, half);
  let n = 1;
  const pair = rndS(st, 2);
  const lean = rndS(st, 3) * 200;
  const flip = rndS(st, 2) * 2 - 1;
  const slots = pair ? (arms + 1) >> 1 : arms;
  for (let i = 0; i < 6; i++) {
    const tj = rndS(st, 33) - 16;
    const len = ((256 + rndS(st, 160)) * scale) >> 8;
    const rr = (half * (176 + rndS(st, 64))) >> 8;
    const fork = rndS(st, 2) * 2 - 1;
    if (i >= arms) continue;
    // the arms come off the spine at even steps, in pairs or by turns from side to side
    const slot = pair ? i >> 1 : i;
    const t = 80 + Math.floor(((slot + 1) * 176) / (slots + 1)) + tj;
    const side = i & 1 ? flip : -flip;
    const ox = sx + (((ex - sx) * t) >> 8);
    const oy = sy + (((ey - sy) * t) >> 8);
    const a = st.a0 + side * (1024 - lean);
    const tx = ox + ((cos14(a) * len) >> 14);
    const ty = oy + ((sin14(a) * len) >> 14);
    capsule(n++, ox, oy, tx, ty, rr);
    if (bb > 2900) {
      // past three quarters each arm forks two thirds of the way out
      const mx = ox + (((tx - ox) * 170) >> 8);
      const my = oy + (((ty - oy) * 170) >> 8);
      const b = a + fork * 640;
      const bl = (len * 120) >> 8;
      capsule(n++, mx, my, mx + ((cos14(b) * bl) >> 14), my + ((sin14(b) * bl) >> 14), (rr * 220) >> 8);
    }
  }
  return n;
}

// mark the cells of the shape. It grows from small until it holds about as many cells as there
// are robots, and the cells nearest the seed are kept.
function makeTarget(st) {
  const kind = st.kind;
  const q = st.order;
  const seen = st.seen;
  const robots = ROBOTS;
  let scale = 112;
  let count = 0;
  for (let attempt = 0; attempt < 14; attempt++) {
    const caps = buildCapsules(st, scale);
    seen.fill(0);
    let h = 0;
    let t = 0;
    q[t++] = st.seedCell;
    seen[st.seedCell] = 1;
    st.plan[st.seedCell] = 0;
    while (h < t && t < robots) {
      const c = q[h++];
      for (let d = 0; d < 6 && t < robots; d++) {
        const n = NB[c * 6 + d];
        if (n < 0 || seen[n] || kind[n] === 1 || !INNER[n]) continue;
        seen[n] = 1;
        // a cell beside the crowd is left out, but for the seed's own neighbours: the shape
        // stands one cell off the crowd and joins it only at the seed
        let crowded = false;
        let bySeed = false;
        for (let e = 0; e < 6; e++) {
          const m = NB[n * 6 + e];
          if (m < 0) continue;
          if (kind[m] === 1) crowded = true;
          if (m === st.seedCell) bySeed = true;
        }
        if (crowded && !bySeed) continue;
        const px = XQ[n] >> 4;
        const py = YQ[n] >> 4;
        let inside = false;
        for (let k = 0; k < caps && !inside; k++) inside = inCapsule(k, px, py);
        if (inside) {
          st.plan[n] = st.plan[c] + 1;
          q[t++] = n;
        }
      }
    }
    count = t;
    if (count * 8 >= robots * 7) break;
    scale = (scale * 9) >> 3;
  }
  st.target.fill(0);
  st.left = 0;
  for (let k = 0; k < count; k++) {
    st.target[q[k]] = 1;
    if (kind[q[k]] !== 2) st.left++;
  }
}

// whether the still robots round c still hang together without it: a walk over still robots from
// one of its neighbours that reaches the others
function holds(st, c) {
  const kind = st.kind;
  const seen = st.seen;
  const q = st.order;
  let runs = 0;
  let first = -1;
  for (let d = 0; d < 6; d++) {
    const n = NB[c * 6 + d];
    const p = NB[c * 6 + ((d + 5) % 6)];
    if (n >= 0 && isStill(kind[n]) && !(p >= 0 && isStill(kind[p]))) {
      runs++;
      if (first < 0) first = n;
    }
  }
  if (runs <= 1) return true;
  seen.fill(0);
  seen[c] = 1;
  seen[first] = 1;
  let want = 0;
  for (let d = 0; d < 6; d++) {
    const n = NB[c * 6 + d];
    if (n >= 0 && isStill(kind[n]) && n !== first) want++;
  }
  let h = 0;
  let t = 0;
  q[t++] = first;
  while (h < t && want > 0) {
    const a = q[h++];
    for (let d = 0; d < 6; d++) {
      const n = NB[a * 6 + d];
      if (n < 0 || seen[n] || !isStill(kind[n])) continue;
      seen[n] = 1;
      q[t++] = n;
      for (let e = 0; e < 6; e++) if (NB[c * 6 + e] === n) want--;
    }
  }
  return want === 0;
}

function launch(st) {
  flood(st);
  const kind = st.kind;
  const sx = XQ[st.seedCell] >> 8;
  const sy = YQ[st.seedCell] >> 8;
  // the farthest robot from the seed that can leave without splitting the group
  let best = -1;
  let pick = -1;
  for (let c = 0; c < NC; c++) {
    if (kind[c] !== 1 || !onEdge(st, c)) continue;
    const dx = (XQ[c] >> 8) - sx;
    const dy = (YQ[c] >> 8) - sy;
    const v = dx * dx + dy * dy + (Math.imul(c * 977 + st.tick, 40503) >>> 26);
    if (v > best && holds(st, c)) {
      best = v;
      pick = c;
    }
  }
  if (pick < 0) return false;
  let dir = -1;
  for (let d = 0; d < 6 && dir < 0; d++) {
    const n = NB[pick * 6 + d];
    const l = NB[pick * 6 + ((d + 1) % 6)];
    if (n >= 0 && st.out[n] && l >= 0 && isStill(kind[l])) dir = d;
  }
  for (let d = 0; d < 6 && dir < 0; d++) {
    const n = NB[pick * 6 + d];
    if (n >= 0 && st.out[n]) dir = d;
  }
  if (dir < 0) return false;
  const w = st.nw++;
  st.wc[w] = pick;
  st.wp[w] = pick;
  st.wd[w] = dir;
  st.wf[w] = 256;
  st.ws[w] = 0;
  st.ww[w] = 0;
  st.wr[w] = st.cr[pick];
  st.wg[w] = st.cg[pick];
  st.wb[w] = st.cb[pick];
  kind[pick] = 3;
  st.crowd--;
  return true;
}

// whether a robot stopping at c would shut some of the shape's empty cells off from the walkers
function seals(st, c) {
  st.kind[c] = 2;
  flood(st);
  st.kind[c] = 3;
  for (let n = 0; n < NC; n++) if (st.target[n] && st.kind[n] === 0 && !st.out[n]) return true;
  return false;
}

const RGB = [0, 0, 0];
function settle(st, c, g) {
  st.kind[c] = 2;
  st.grad[c] = g;
  st.mark[c] = 1;
  st.born[c] = st.tick;
  layerColour(st, st.pal, g, RGB);
  st.cr[c] = RGB[0];
  st.cg[c] = RGB[1];
  st.cb[c] = RGB[2];
  if (g > st.maxG) st.maxG = g;
  if (st.target[c]) st.left--;
  st.still = 0;
}

function drop(st, w) {
  for (let k = w; k < st.nw - 1; k++) {
    st.wc[k] = st.wc[k + 1];
    st.wp[k] = st.wp[k + 1];
    st.wd[k] = st.wd[k + 1];
    st.wf[k] = st.wf[k + 1];
    st.ws[k] = st.ws[k + 1];
    st.ww[k] = st.ww[k + 1];
    st.wr[k] = st.wr[k + 1];
    st.wg[k] = st.wg[k + 1];
    st.wb[k] = st.wb[k + 1];
  }
  st.nw--;
}

// a walker that has reached its cell looks for the next: left hand on the group
function decide(st, w) {
  const kind = st.kind;
  const c = st.wc[w];
  let g = 255;
  for (let d = 0; d < 6; d++) {
    const n = NB[c * 6 + d];
    if (n >= 0 && kind[n] === 2 && st.grad[n] + 1 < g) g = st.grad[n] + 1;
  }
  // sweep from the left: the first open cell with a still robot just to its left
  let go = -1;
  let gd = 0;
  let wait = false;
  for (let k = 2; k >= -3; k--) {
    const dd = (st.wd[w] + k + 6) % 6;
    const n = NB[c * 6 + dd];
    if (n < 0 || isStill(kind[n])) continue;
    const l = NB[c * 6 + ((dd + 1) % 6)];
    if (l < 0 || !isStill(kind[l])) continue;
    if (kind[n] === 3) {
      if (st.ww[w] < 24) {
        wait = true;
        break;
      }
      continue;
    }
    go = n;
    gd = dd;
    break;
  }
  // the robot it was keeping to has left: any open cell beside the group
  for (let k = 2; k >= -3 && go < 0 && !wait; k--) {
    const dd = (st.wd[w] + k + 6) % 6;
    const n = NB[c * 6 + dd];
    if (n >= 0 && kind[n] === 0 && touches(st, n)) {
      go = n;
      gd = dd;
    }
  }
  // out of touch with the group altogether: head for the seed until it is met again
  const lost = !touches(st, c);
  if (go < 0 && !wait && lost) {
    const sx = XQ[st.seedCell] >> 8;
    const sy = YQ[st.seedCell] >> 8;
    let bd = ((XQ[c] >> 8) - sx) * ((XQ[c] >> 8) - sx) + ((YQ[c] >> 8) - sy) * ((YQ[c] >> 8) - sy);
    for (let d = 0; d < 6; d++) {
      const n = NB[c * 6 + d];
      if (n < 0 || kind[n] !== 0) continue;
      const dx = (XQ[n] >> 8) - sx;
      const dy = (YQ[n] >> 8) - sy;
      if (dx * dx + dy * dy < bd) {
        bd = dx * dx + dy * dy;
        go = n;
        gd = d;
      }
    }
  }
  if (st.target[c] && g < 255 && st.ws[w] > 0) {
    let stop = go >= 0 && !st.target[go];
    const s = slack(st);
    if (!stop && go >= 0) {
      for (let d = 0; d < 6; d++) {
        const m = NB[go * 6 + d];
        if (m >= 0 && kind[m] === 2 && st.grad[m] >= g + s) stop = true;
      }
    }
    // a walker that has gone round long enough takes any place by the shape
    if ((stop || st.ww[w] > 120 || st.ws[w] > 100) && !seals(st, c)) {
      settle(st, c, g);
      drop(st, w);
      return;
    }
  }
  if (go < 0) {
    if (st.ww[w] < 1000) st.ww[w]++;
    if (st.ww[w] > 300 && !lost) {
      kind[c] = 1;
      st.cr[c] = st.wr[w];
      st.cg[c] = st.wg[w];
      st.cb[c] = st.wb[w];
      st.mark[c] = 0;
      st.crowd++;
      drop(st, w);
    }
    return;
  }
  kind[c] = 0;
  kind[go] = 3;
  st.trail[c] = 255;
  st.wp[w] = c;
  st.wc[w] = go;
  st.wd[w] = gd;
  st.wf[w] = 0;
  st.ws[w]++;
  st.ww[w] = 0;
}

function newShape(st) {
  const kind = st.kind;
  st.gen++;
  let n = 0;
  for (let c = 0; c < NC; c++) {
    st.mark[c] = 0;
    if (kind[c] === 1) n++;
  }
  // the new shape runs from the crowd towards some point of the panel's far third
  let cy = 0;
  for (let c = 0; c < NC; c++) if (kind[c] === 1) cy += YQ[c] >> 8;
  const top = cy < n * 64;
  st.ax = 224 + rndInt(st, 577);
  st.ay = top ? 1832 - rndInt(st, 481) : 216 + rndInt(st, 481);
  const ax = st.ax >> 4;
  const ay = st.ay >> 4;
  flood(st);
  let best = 2147483647;
  let pick = -1;
  for (let c = 0; c < NC; c++) {
    if (kind[c] !== 1 || !onEdge(st, c)) continue;
    const dx = (XQ[c] >> 8) - ax;
    const dy = (YQ[c] >> 8) - ay;
    const v = (dx * dx + dy * dy) * 16 + (Math.imul(c, 2654435761) >>> 28);
    if (v < best) {
      best = v;
      pick = c;
    }
  }
  for (let c = 0; c < NC && pick < 0; c++) if (kind[c] === 1) pick = c;
  st.a0 = angleOf(st.ax - (XQ[pick] >> 4), st.ay - (YQ[pick] >> 4));
  st.pal = (st.pal + 1 + rndInt(st, NPAL - 1)) % NPAL;
  st.shape = next(st) | 1;
  st.shapeK = st.k1;
  st.crowd = n - 1;
  st.maxG = 0;
  st.seedCell = pick;
  settle(st, pick, 0);
  makeTarget(st);
  st.phase = PH_BUILD;
  st.pt = 0;
  st.cool = 0;
  st.still = 0;
}

function step(st) {
  st.tick++;
  for (let c = 0; c < NC; c++) st.trail[c] = st.trail[c] > TRAIL ? st.trail[c] - TRAIL : 0;
  if (st.phase === PH_BUILD) {
    if (Math.abs(st.k1 - st.shapeK) > 256) {
      st.shapeK = st.k1;
      makeTarget(st);
    }
    const spd = speed(st);
    for (let w = 0; w < st.nw; ) {
      const nw = st.nw;
      st.wf[w] += spd;
      if (st.wf[w] >= 256) {
        st.wf[w] = 256;
        decide(st, w);
      }
      if (st.nw === nw) w++;
    }
    if (st.cool > 0) st.cool--;
    if (st.cool === 0 && st.nw < walkers(st) && st.left > st.nw && st.crowd > 0) {
      st.cool = launch(st) ? Math.floor((256 * 3 + spd - 1) / spd) : 30;
    }
    st.still += spd;
    if ((st.left <= 0 || st.crowd <= 0 || st.still > STALL) && st.nw === 0) {
      st.phase = PH_BLOOM;
      st.pt = 0;
    } else if (st.still > STALL) {
      // nobody has stopped for a long walk: the walkers join the crowd where they are
      while (st.nw > 0) {
        const c = st.wc[0];
        st.kind[c] = 1;
        st.cr[c] = st.wr[0];
        st.cg[c] = st.wg[0];
        st.cb[c] = st.wb[0];
        st.crowd++;
        drop(st, 0);
      }
    }
  } else if (st.phase === PH_BLOOM) {
    st.pt++;
    if (st.pt >= (st.maxG + 6) * BLOOM_STEP) {
      st.phase = PH_HOLD;
      st.pt = 0;
    }
  } else if (st.phase === PH_HOLD) {
    st.pt++;
    if (st.pt >= HOLD) {
      for (let c = 0; c < NC; c++) {
        if (st.kind[c] === 2) {
          st.kind[c] = 1;
          st.mark[c] = 2;
        }
      }
      st.phase = PH_TURN;
      st.pt = 0;
    }
  } else {
    st.pt++;
    if (st.pt >= TURN) newShape(st);
  }
}

function init(st) {
  st.seed = (rnd32() | 1) >>> 0;
  // the first crowd: a round heap in the top half, coloured as if it had been built
  const q = st.order;
  const seen = st.seen;
  const i0 = 6 + rndInt(st, 4);
  const j0 = 6 + rndInt(st, 3);
  const s0 = j0 * NI + i0;
  st.pal = rndInt(st, NPAL);
  seen.fill(0);
  let h = 0;
  let t = 0;
  q[t++] = s0;
  seen[s0] = 1;
  const lay = st.grad;
  lay.fill(0);
  while (h < t && t < ROBOTS) {
    const c = q[h++];
    for (let d = 0; d < 6 && t < ROBOTS; d++) {
      const n = NB[c * 6 + d];
      if (n < 0 || seen[n] || !INNER[n]) continue;
      seen[n] = 1;
      lay[n] = lay[c] + 1;
      q[t++] = n;
    }
  }
  for (let k = 0; k < t; k++) {
    const c = q[k];
    st.kind[c] = 1;
    layerColour(st, st.pal, lay[c], RGB);
    st.cr[c] = RGB[0];
    st.cg[c] = RGB[1];
    st.cb[c] = RGB[2];
  }
  newShape(st);
  // twenty seconds of work before the first frame
  for (let i = 0; i < 1200; i++) step(st);
}

function blendDisc(OUT, xq, yq, r, g, b) {
  const bx = (xq >> 8) - 2;
  const by = (yq >> 8) - 2;
  const s = (((yq >> 5) & 7) * 8 + ((xq >> 5) & 7)) * 36;
  for (let py = 0; py < 6; py++) {
    const y = by + py;
    if (y < 0 || y >= H) continue;
    for (let px = 0; px < 6; px++) {
      const x = bx + px;
      if (x < 0 || x >= W) continue;
      const a = DISC[s + py * 6 + px];
      if (a === 0) continue;
      const p = (y * W + x) * 3;
      OUT[p] += ((r - OUT[p]) * a) >> 8;
      OUT[p + 1] += ((g - OUT[p + 1]) * a) >> 8;
      OUT[p + 2] += ((b - OUT[p + 2]) * a) >> 8;
    }
  }
}
function addHalo(OUT, xq, yq, r, g, b) {
  const bx = (xq >> 8) - 4;
  const by = (yq >> 8) - 4;
  const s = (((yq >> 5) & 7) * 8 + ((xq >> 5) & 7)) * 100;
  for (let py = 0; py < 10; py++) {
    const y = by + py;
    if (y < 0 || y >= H) continue;
    for (let px = 0; px < 10; px++) {
      const x = bx + px;
      if (x < 0 || x >= W) continue;
      const a = HALO[s + py * 10 + px];
      if (a === 0) continue;
      const p = (y * W + x) * 3;
      const vr = OUT[p] + ((r * a) >> 8);
      const vg = OUT[p + 1] + ((g * a) >> 8);
      const vb = OUT[p + 2] + ((b * a) >> 8);
      OUT[p] = vr > 255 ? 255 : vr;
      OUT[p + 1] = vg > 255 ? 255 : vg;
      OUT[p + 2] = vb > 255 ? 255 : vb;
    }
  }
}

function render(st) {
  const OUT = st.OUT;
  OUT.fill(0);
  const kind = st.kind;
  const tick = st.tick;
  const bloom = st.phase === PH_BLOOM ? st.pt * 64 : -100000; // the lit layer, in 1/256
  const fade = st.phase === PH_TURN ? Math.floor((st.pt * 256) / TURN) : 256;
  // halos under the built shape and the walkers
  for (let c = 0; c < NC; c++) {
    if (kind[c] !== 2 && !(kind[c] === 1 && st.mark[c] === 2)) continue;
    let k = 40;
    if (kind[c] === 1) k = (40 * (256 - fade)) >> 8;
    if (bloom > -100000) {
      const d = Math.abs(st.grad[c] * 256 - bloom);
      if (d < 768) k += (768 - d) >> 3;
    }
    addHalo(OUT, XQ[c], YQ[c], (st.cr[c] * k) >> 8, (st.cg[c] * k) >> 8, (st.cb[c] * k) >> 8);
  }
  for (let w = 0; w < st.nw; w++) {
    const e = EASE[st.wf[w] > 256 ? 256 : st.wf[w]];
    const a = st.wp[w];
    const b = st.wc[w];
    const x = XQ[a] + (((XQ[b] - XQ[a]) * e) >> 8);
    const y = YQ[a] + (((YQ[b] - YQ[a]) * e) >> 8);
    addHalo(OUT, x, y, 120, 108, 86);
  }
  // the shape the robots carry in mind, faint in the colours its layers will take
  if (st.phase === PH_BUILD) {
    for (let c = 0; c < NC; c++) {
      if (!st.target[c] || kind[c] !== 0) continue;
      layerColour(st, st.pal, st.plan[c], RGB);
      blendDisc(OUT, XQ[c], YQ[c], (RGB[0] * GHOST) >> 8, (RGB[1] * GHOST) >> 8, (RGB[2] * GHOST) >> 8);
    }
  }
  // where the walkers have just been: a fading glow along the edge
  for (let c = 0; c < NC; c++) {
    const v = st.trail[c];
    if (v === 0 || kind[c] !== 0) continue;
    const a = (v * v) >> 8;
    blendDisc(OUT, XQ[c], YQ[c], (WALK[0] * a) >> 8, (WALK[1] * a) >> 8, (WALK[2] * a) >> 8);
  }
  for (let c = 0; c < NC; c++) {
    const k = kind[c];
    if (k === 1) {
      // the resting crowd: a little of its colour over slate
      let r = CROWD[0] + ((st.cr[c] * CROWD_MIX) >> 8);
      let g = CROWD[1] + ((st.cg[c] * CROWD_MIX) >> 8);
      let b = CROWD[2] + ((st.cb[c] * CROWD_MIX) >> 8);
      if (st.mark[c] === 2) {
        r = st.cr[c] + (((r - st.cr[c]) * fade) >> 8);
        g = st.cg[c] + (((g - st.cg[c]) * fade) >> 8);
        b = st.cb[c] + (((b - st.cb[c]) * fade) >> 8);
      }
      blendDisc(OUT, XQ[c], YQ[c], r, g, b);
    } else if (k === 2) {
      let r = st.cr[c];
      let g = st.cg[c];
      let b = st.cb[c];
      const age = tick - st.born[c];
      let wv = age < 30 ? (30 - age) * 8 : 0;
      if (bloom > -100000) {
        const d = Math.abs(st.grad[c] * 256 - bloom);
        if (d < 512) wv += (512 - d) >> 2;
      }
      if (wv > 0) {
        if (wv > 255) wv = 255;
        r += ((255 - r) * wv) >> 8;
        g += ((255 - g) * wv) >> 8;
        b += ((255 - b) * wv) >> 8;
      }
      blendDisc(OUT, XQ[c], YQ[c], r, g, b);
    }
  }
  for (let w = 0; w < st.nw; w++) {
    const e = EASE[st.wf[w] > 256 ? 256 : st.wf[w]];
    const a = st.wp[w];
    const b = st.wc[w];
    const x = XQ[a] + (((XQ[b] - XQ[a]) * e) >> 8);
    const y = YQ[a] + (((YQ[b] - YQ[a]) * e) >> 8);
    blendDisc(OUT, x, y, WALK[0], WALK[1], WALK[2]);
  }
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    init(st);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
  render(st);
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const OUT = params.st.OUT;
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const p = (row + x) * 3;
      display.setPixel(x, y, OUT[p], OUT[p + 1], OUT[p + 2]);
    }
  }
}
