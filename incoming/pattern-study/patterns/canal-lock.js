// ===== Patternflow pattern =====
// Title:   Canal Lock
// Family:  canallock
// Idea:    A staircase flight of canal locks cut open to show the water, in daylight: narrowboats climb and drop through chambers whose levels rise and fall as paddles open, each flow running at the square root of the level difference and each gate opening only when the two sides are level, so boats in several chambers at once wait on the water in a rhythm that never repeats.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the canal staircase lock, as at Bingley Five Rise and Foxton (English narrow canals, 1770s to 1810s, from memory); Torricelli's law for the flow through a paddle (Evangelista Torricelli, 1643, year from memory); the keeper's rules and the drawing original, pattern round 347
// Round:   347
// ===============================
// @matrix 64x128
// @knobs Flight=-1..2, Gauge=0..4, Fall=-1..1, Cutting=-1..1
//
// Knob 1: Flight. How many chambers the staircase has, 1 to 4, opening at 2. At 1 the panel holds one deep chamber and large boats; at 4 the flight steps down the whole height of the panel in four small chambers with boats 6 to 10 LED long. Turning it rebuilds the flight and runs the pre-roll again.
// Knob 2: Gauge. How wide a chamber is, and so how long a boat it takes, 0 to 4, opening at 2. With two chambers it runs from 10 LED across, with a boat of 7, to 28, with a boat of 25. Wide chambers hold more water, so they fill slowly and the jets run long.
// Knob 3: Fall. How far the water drops in one chamber, -1 to 1, opening at 0. With two chambers it runs from 24 LED to 40, a flight that climbs most of the panel with a tall face of brick at each step. A bigger step is a bigger head, and a longer jet.
// Knob 4: Cutting. How high the banks stand above the towpath, -1 to 1, opening at 0.06. At -1 they are level fields with the sky open all round; at 1 the flight sits at the foot of a cutting up to 40 LED deep, as far as the panel has room, and the earth fills the sky above it.
//
// The model. Each chamber k holds a level u[k], 0 to 65536, between the water of the chamber below it (0) and of the chamber above (65536); the top pound and the bottom pound never move. A paddle in each gate moves water between two neighbouring bodies at the square root of the difference in level (Torricelli), by a table of 64 times the root of i built from integers and scaled by the chamber's size, so a big chamber fills slowly. A gate may open only when the water on its two sides is within 0.3 LED, so a boat only moves between levels that match. The keeper serves the flight one way at a time, three boats at most, then turns it round if somebody waits at the other end. A paddle is not started beside an open gate or a running paddle, which would leave a chamber half full, and water is asked for only when a boat is waiting for it. Boats arrive at the two ends at random, every 56 s on average for one chamber to 32 s for four, each wait 0.5 to 1.5 times that; three queue at each end and 12 are alive at most. The first update runs 20 simulated seconds from a random state, and up to 80 s in all until a boat is in a chamber while a paddle runs, so the first frame already has a boat mid-flight and a jet.
//
// The picture. The flight is cut open from the side: a sky from deep blue to pale at the horizon, a sun, five clouds on their own clocks, two ranges of hills; then grass, earth in wide diagonal strata that follow the slope and darken with depth, a stone coping and running-bond brick for the chamber walls. Water is teal over deep blue with two bright rows at the surface, and its ripple grows with the paddle that runs into it. A gate is a post on the coping with a white balance beam, black at the tip, that shortens as the gate opens, and a timber leaf that sinks into the floor. A paddle is a jet, a bright parabola with foam where it lands. Boats are red, green, cream or navy with a cabin, a roof and, when long enough, a chimney, and foam at the bow while they move. The lock-keeper's cottage stands on the left bank with a lit window, a drift of smoke and a bollard on the towpath; a tree stands on the right.
//
// The device twin, canal-lock.h, draws the same frames: the model is integers, the sine and the root are tables built at load, and every random number is one 32-bit draw in the same order as here.

const W = 64;
const H = 128;
const P = 65536; // one chamber and its gate, in the boats' own units
const TICK_US = 20000; // 50 model ticks a second
const GW = 2; // a gate, in LED
const D = 9; // depth of a chamber below its lowest water
const HB = 3; // wall above the full water
const MB = 12;
const QMAX = 3;
const CAP = 3;
const PRE = 1000;
const PRE_MAX = 4000;
const FULL = P - 8;
const EMPTY = 8;
const GATE_RATE = 9;

const CWLO = [0, 14, 10, 9, 9];
const CWHI = [0, 38, 28, 18, 13];
const SLO = [0, 36, 24, 18, 14];
const SHI = [0, 70, 40, 30, 22];

// sine in Q14, 1024 steps a turn
const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);

// 64 times the root of i, by integers: the flow through a paddle goes as the root of the head
const SQ = new Uint16Array(1024);
{
  let r = 0;
  for (let i = 0; i < 1024; i++) {
    const m = i * 4096;
    while ((r + 1) * (r + 1) <= m) r++;
    SQ[i] = r;
  }
}

const isqrt = (n) => {
  let v = n, r = 0, b = 1 << 30;
  while (b > v) b >>= 2;
  while (b) {
    if (v >= r + b) { v -= r + b; r = (r >> 1) + b; } else r >>= 1;
    b >>= 2;
  }
  return r;
};

// the sky, row by row
const SKY = new Uint8Array(H * 3);
for (let y = 0; y < H; y++) {
  const t = y * 255; // 127 times the position down the panel, in 255ths
  const a = [58, 128, 232], b = [118, 190, 246], c = [190, 226, 250];
  for (let k = 0; k < 3; k++) SKY[y * 3 + k] = t < 16256 ? a[k] + (((b[k] - a[k]) * t / 16256) | 0) : b[k] + (((c[k] - b[k]) * (t - 16256) / 16129) | 0);
}

// water by depth below the surface: two bright rows, then teal into deep blue
const WTR = new Uint8Array(32 * 3);
for (let i = 0; i < 32; i++) {
  const s0 = [176, 246, 238], s1 = [100, 224, 222], a = [36, 196, 192], z = [10, 104, 146];
  for (let k = 0; k < 3; k++) {
    if (i === 0) WTR[k] = s0[k];
    else if (i === 1) WTR[3 + k] = s1[k];
    else WTR[i * 3 + k] = a[k] + ((((z[k] - a[k]) * (i - 2)) / 29) | 0);
  }
}

// masonry: four brick shades and the mortar; earth in four bands
const BRK = [184, 84, 54, 198, 96, 62, 170, 76, 50, 190, 90, 68, 100, 50, 40];
const EAR = [132, 92, 60, 112, 78, 52, 140, 100, 66, 100, 72, 48];
// boats: hull, cabin and roof for red, green, cream and navy
const HUL = [218, 44, 44, 30, 150, 70, 244, 226, 160, 36, 56, 150];
const CAB = [248, 238, 200, 248, 238, 200, 46, 80, 160, 250, 246, 230];
const ROF = [40, 40, 60, 200, 50, 40, 200, 50, 40, 230, 170, 40];

// clouds: a base row, then three ellipses each (dx, dy, rx, ry)
const CLY = [10, 28, 47, 66, 88];
const CLE = [
  0, 0, 9, 3, -7, 1, 5, 2, 7, 1, 6, 2,
  0, 0, 7, 3, -5, 1, 4, 2, 6, 0, 5, 2,
  0, 0, 10, 3, -8, 1, 5, 2, 8, 1, 6, 2,
  0, 0, 6, 2, -4, 1, 4, 2, 5, 1, 4, 2,
  0, 0, 8, 3, -6, 1, 5, 2, 7, 0, 5, 2,
];

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    n: 0, cw: 0, s: 0, hc: 0, per: 0, xA: 0, yT: 0, g0: 0, hl: 0, ov: 0, vs: 0, spg: 0, qg: 0, tol: 0, fl: 0, lb: 0, sOffL: 0, sOffR: 0,
    colKind: new Uint8Array(W), colIdx: new Uint8Array(W),
    u: new Int32Array(6), opn: new Int32Array(6), jet: new Int32Array(6), pad: new Uint8Array(6), req: new Uint8Array(6), gn: new Uint8Array(6),
    lvl: new Int32Array(6), turb: new Int32Array(6), bank: new Int32Array(W),
    tm: new Int32Array(2), seq: 0, mode: 0, served: 0,
    bAct: new Uint8Array(MB), bDir: new Int8Array(MB), bSt: new Uint8Array(MB), bKind: new Uint8Array(MB), bMv: new Uint8Array(MB),
    bS: new Int32Array(MB), bSeq: new Int32Array(MB), bNd: new Int32Array(MB), bRk: new Int32Array(MB),
    acc: 0, tick: 0,
    oC: new Uint32Array([0x2545f491, 0x4a7c1597, 0x6d2b79f5, 0x1b873593, 0x85ebca6b]), oR1: 0x3c6ef372, oR2: 0x510e527f, oL: 0x1f83d9ab, oS: 0x6a09e667,
    fb: new Uint8Array(W * H * 3),
  };
}

// ---- the geometry ----------------------------------------------------------

function layout(st, n, gq, fq, hq) {
  const cw = CWLO[n] + (((CWHI[n] - CWLO[n]) * gq + 128) >> 8);
  const s = SLO[n] + (((SHI[n] - SLO[n]) * fq + 128) >> 8);
  const per = cw + GW;
  st.n = n; st.cw = cw; st.s = s; st.hc = (hq * 40) >> 8; st.per = per; st.lb = cw - 3;
  st.xA = (W - (GW * (n + 1) + n * cw)) >> 1;
  st.yT = 119 - D - n * s;
  st.g0 = st.xA * 16 + GW * 8;
  st.hl = (((cw - 3) * (P >> 1)) / per) | 0;
  st.ov = ((7 * P) / (4 * per)) | 0;
  st.vs = (8192 / per) | 0;
  st.spg = ((13 * P) / (4 * per)) | 0;
  st.qg = ((2 * P) / per) | 0;
  st.tol = (19661 / s) | 0;
  st.fl = ((53000 + ((cw * s) >> 1)) / (cw * s)) | 0;
  const lb = st.lb;
  st.sOffL = ((((-(lb * 8) - 16) - st.g0) * P) / (per * 16)) | 0;
  st.sOffR = ((((W * 16 + lb * 8 + 16) - st.g0) * P) / (per * 16)) | 0;
  for (let x = 0; x < W; x++) {
    let kd, ix = 0;
    if (x < st.xA) kd = 0;
    else {
      const r = x - st.xA, k = (r / per) | 0, q = r - k * per;
      if (k > n) kd = 3;
      else if (q < GW) { kd = 2; ix = k; }
      else if (k < n) { kd = 1; ix = k + 1; }
      else kd = 3;
    }
    st.colKind[x] = kd;
    st.colIdx[x] = ix;
  }
}

// where the boat at the head of an end's queue waits (rank 0), and the ones behind it
function spot(st, e, rank) {
  const d = st.spg + st.hl + rank * (2 * st.hl + st.qg);
  return e === 0 ? -d : st.n * P + d;
}

// ---- the keeper ------------------------------------------------------------

const nodeOf = (st, s) => (s < 0 ? 0 : s >= st.n * P ? st.n + 1 : (s >> 16) + 1);

function chamberFree(st, c) {
  for (let b = 0; b < MB; b++) if (st.bAct[b] && st.bSt[b] === 1 && st.bNd[b] === c) return false;
  return true;
}

// a gate may open only when the water on its two sides is level
function levelled(st, k) {
  const u = st.u, n = st.n;
  const d = k === 0 ? P - u[1] : k === n ? u[n] : P + u[k] - u[k + 1];
  return d <= st.tol;
}

function lively(st) {
  let boat = false, pad = false;
  for (let b = 0; b < MB; b++) if (st.bAct[b] && st.bSt[b] === 1) boat = true;
  for (let k = 0; k <= st.n; k++) if (st.pad[k]) pad = true;
  return boat && pad;
}

function step(st) {
  const n = st.n, hl = st.hl, ov = st.ov, vs = st.vs, S = st.s;
  const u = st.u, opn = st.opn, bS = st.bS, bDir = st.bDir, bSt = st.bSt, bNd = st.bNd, bRk = st.bRk, gn = st.gn, req = st.req;
  st.tick++;

  // boats arrive at the two ends
  for (let e = 0; e < 2; e++) {
    if (st.tm[e] > 0) { st.tm[e]--; continue; }
    let len = 0, slot = -1;
    for (let b = 0; b < MB; b++) {
      if (!st.bAct[b]) { if (slot < 0) slot = b; continue; }
      if (bSt[b] === 0 && (bDir[b] > 0) === (e === 0)) len++;
    }
    if (len < QMAX && slot >= 0) {
      const kind = rnd32() >>> 30;
      const sp = spot(st, e, len);
      st.bAct[slot] = 1; bDir[slot] = e === 0 ? 1 : -1; bSt[slot] = 0; st.bKind[slot] = kind; st.bSeq[slot] = ++st.seq; st.bMv[slot] = 0;
      bS[slot] = e === 0 ? Math.min(sp, st.sOffL) : Math.max(sp, st.sOffR);
    }
    st.tm[e] = ((3200 - 400 * n) * (2048 + (rnd32() >>> 20))) >> 12; // a boat every 56 s at an end for one chamber, 32 s for four
  }

  // where each boat is, its place in its queue, and who is at the head
  let head0 = -1, head1 = -1, busy = false;
  for (let b = 0; b < MB; b++) {
    if (!st.bAct[b]) continue;
    bNd[b] = nodeOf(st, bS[b]);
    if (bSt[b] === 1) busy = true;
    if (bSt[b] !== 0) continue;
    let r = 0;
    for (let c = 0; c < MB; c++) if (c !== b && st.bAct[c] && bSt[c] === 0 && bDir[c] === bDir[b] && st.bSeq[c] < st.bSeq[b]) r++;
    bRk[b] = r;
    if (r === 0) { if (bDir[b] > 0) head0 = b; else head1 = b; }
  }
  const w0 = head0 >= 0 && Math.abs(bS[head0] - spot(st, 0, 0)) <= vs;
  const w1 = head1 >= 0 && Math.abs(bS[head1] - spot(st, 1, 0)) <= vs;

  // the flight runs one way at a time, and turns round when it is empty
  if (!busy) {
    const cur = st.mode;
    let nm = cur;
    if (cur > 0) { if (!w0 || (st.served >= CAP && w1)) nm = w1 ? -1 : cur; }
    else if (cur < 0) { if (!w1 || (st.served >= CAP && w0)) nm = w0 ? 1 : cur; }
    else nm = w0 ? 1 : w1 ? -1 : 0;
    if (nm !== cur) { st.mode = nm; st.served = 0; }
  }
  const el0 = w0 && st.mode > 0 && chamberFree(st, 1) && (st.served < CAP || !w1);
  const el1 = w1 && st.mode < 0 && chamberFree(st, n) && (st.served < CAP || !w0);

  // which gates somebody wants open
  gn.fill(0);
  if (el0) gn[0] = 1;
  if (el1) gn[n] = 1;
  for (let b = 0; b < MB; b++) {
    if (!st.bAct[b] || bSt[b] !== 1) continue;
    const m = bNd[b], dr = bDir[b];
    const a = dr > 0 ? (m <= n ? m : -1) : m >= 1 ? m - 1 : -1;
    if (a < 0) continue;
    if (m === 0 || m === n + 1) { gn[a] = 1; continue; }
    const c = ((2 * m - 1) * P) >> 1;
    if (Math.abs(bS[b] - c) <= vs) {
      const free = dr > 0 ? m === n || chamberFree(st, m + 1) : m === 1 || chamberFree(st, m - 1);
      if (free) gn[a] = 1;
    } else if (opn[a] >= 255) gn[a] = 1;
  }
  for (let k = 0; k <= n; k++) {
    let near = false;
    for (let b = 0; b < MB; b++) if (st.bAct[b] && Math.abs(bS[b] - k * P) < hl + ov) near = true;
    const want = levelled(st, k) && (gn[k] || near);
    opn[k] = want ? Math.min(255, opn[k] + GATE_RATE) : Math.max(0, opn[k] - GATE_RATE);
  }
  if (el0 && opn[0] >= 255) { bSt[head0] = 1; st.served++; }
  if (el1 && opn[n] >= 255) { bSt[head1] = 1; st.served++; }

  // what the water has to do for the boats at rest and the boats at the gate
  req.fill(0);
  for (let b = 0; b < MB; b++) {
    if (!st.bAct[b] || bSt[b] !== 1) continue;
    const m = bNd[b];
    if (m < 1 || m > n) continue;
    if (Math.abs(bS[b] - (((2 * m - 1) * P) >> 1)) > vs) continue;
    if (bDir[b] > 0) req[m] = 1; else req[m - 1] = 1;
  }
  if (el0 && u[1] <= FULL) req[0] = 1;
  if (el1 && u[n] > EMPTY) req[n] = 1;
  for (let it = 0; it <= n + 1; it++)
    for (let k = 0; k <= n; k++) {
      if (!req[k]) continue;
      if (k >= 1 && k < n && u[k] < FULL) req[k - 1] = 1;
      if (k < n && !(k === 0 ? u[1] <= FULL : u[k + 1] <= EMPTY)) req[k + 1] = 1;
    }

  // the paddles: a swap between two chambers, the fill at the top and the drain at the bottom
  for (let k = 0; k <= n; k++) {
    let target = 0;
    if (!st.pad[k] && req[k]) {
      const pre = k === 0 ? u[1] <= FULL : k === n ? u[n] > EMPTY : u[k] >= FULL && u[k + 1] <= EMPTY;
      let settled = opn[k] === 0;
      if (k >= 1 && opn[k - 1] !== 0) settled = false;
      if (k < n && opn[k + 1] !== 0) settled = false;
      if ((k >= 1 && st.pad[k - 1]) || (k < n && st.pad[k + 1])) settled = false;
      if (pre && settled) st.pad[k] = 1;
    }
    if (st.pad[k]) {
      const d = k === 0 ? P - u[1] : k === n ? u[n] : P + u[k] - u[k + 1];
      let i = (S * d) >> 14;
      if (i > 1023) i = 1023;
      let x = (SQ[i] * st.fl) >> 8;
      if (x < 40) x = 40;
      target = SQ[i] >> 3;
      if (k === 0) {
        if (x >= d - 24) { u[1] = P; st.pad[k] = 0; } else u[1] += x;
      } else if (k === n) {
        if (x >= d - 24) { u[n] = 0; st.pad[k] = 0; } else u[n] -= x;
      } else if (x * 2 >= d - 48) {
        const c = u[k] + u[k + 1];
        u[k] = (c - P) >> 1;
        u[k + 1] = c - u[k];
        st.pad[k] = 0;
      } else {
        u[k] -= x;
        u[k + 1] += x;
      }
    }
    const j = st.jet[k];
    if (target > j) st.jet[k] = j + ((target - j + 3) >> 2);
    else st.jet[k] = j > 3 ? j - ((j + 3) >> 2) : 0;
  }

  // the boats
  for (let b = 0; b < MB; b++) {
    if (!st.bAct[b]) continue;
    const s = bS[b], dr = bDir[b], sg = bSt[b], m = bNd[b];
    let goal;
    if (sg === 0) goal = spot(st, dr > 0 ? 0 : 1, bRk[b]);
    else if (sg === 2 || (dr > 0 ? m > n : m < 1)) goal = dr > 0 ? st.sOffR : st.sOffL;
    else {
      const chm = m < 1 ? 1 : m > n ? n : m;
      const a = dr > 0 ? m : m - 1;
      if (m >= 1 && m <= n && opn[a] >= 255) goal = dr > 0 ? (m < n ? ((2 * m + 1) * P) >> 1 : st.sOffR) : m > 1 ? ((2 * m - 3) * P) >> 1 : st.sOffL;
      else goal = ((2 * chm - 1) * P) >> 1;
    }
    let move = dr > 0 ? goal - s : s - goal;
    if (move < 0) move = 0;
    if (move > vs) move = vs;
    if (dr > 0) {
      const c = s < 0 ? 0 : (s >> 16) + 1;
      if (c <= n && opn[c] < 255) {
        const room = c * P - ov - hl - s;
        if (move > room) move = room > 0 ? room : 0;
      }
      bS[b] = s + move;
    } else {
      const c = s > n * P ? n : s >> 16;
      if (c >= 0 && opn[c] < 255) {
        const room = s - (c * P + ov + hl);
        if (move > room) move = room > 0 ? room : 0;
      }
      bS[b] = s - move;
    }
    st.bMv[b] = move > 0 ? 1 : 0;
    if (sg === 1) {
      if (dr > 0 ? bS[b] - hl > n * P + ov : bS[b] + hl < -ov) bSt[b] = 2;
    } else if (sg === 2) {
      if (dr > 0 ? bS[b] >= st.sOffR : bS[b] <= st.sOffL) st.bAct[b] = 0;
    }
  }
}

function reset(st) {
  const n = st.n;
  st.u.fill(0); st.opn.fill(0); st.jet.fill(0); st.pad.fill(0);
  for (let k = 1; k <= n; k++) st.u[k] = rnd32() >>> 31 ? P : 0;
  st.bAct.fill(0);
  st.seq = 0; st.mode = 0; st.served = 0;
  st.tm[0] = 40 + (rnd32() >>> 25) * 4;
  st.tm[1] = 40 + (rnd32() >>> 25) * 4;
  for (let i = 0; i < PRE; i++) step(st);
  for (let i = PRE; i < PRE_MAX && !lively(st); i++) step(st);
  st.acc = 0;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const fl = kv[0] < -1 ? -1 : kv[0] > 2 ? 2 : kv[0];
  const n = 2 + Math.floor(fl + 0.5);
  const gq = Math.floor((kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1]) * 64 + 0.5);
  const fq = Math.floor(((kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2]) + 1) * 128 + 0.5);
  const hq = Math.floor(((kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3]) + 1) * 128 + 0.5);
  const fresh = n !== st.n;
  layout(st, n, gq, fq, hq);
  if (fresh) reset(st);

  const us = Math.round(dt * 1e6);
  st.oC[0] = (st.oC[0] + Math.imul(us, 83)) >>> 0;
  st.oC[1] = (st.oC[1] + Math.imul(us, 61)) >>> 0;
  st.oC[2] = (st.oC[2] + Math.imul(us, 97)) >>> 0;
  st.oC[3] = (st.oC[3] + Math.imul(us, 53)) >>> 0;
  st.oC[4] = (st.oC[4] + Math.imul(us, 71)) >>> 0;
  st.oR1 = (st.oR1 + Math.imul(us, 1718)) >>> 0;
  st.oR2 = (st.oR2 - Math.imul(us, 1093)) >>> 0;
  st.oL = (st.oL + Math.imul(us, 716)) >>> 0;
  st.oS = (st.oS + Math.imul(us, 613)) >>> 0;
  st.acc += us;
  while (st.acc >= TICK_US) {
    st.acc -= TICK_US;
    step(st);
  }
}

// ---- the picture -----------------------------------------------------------

const hash3 = (a, b, c) => (Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca6b) ^ Math.imul(c, 0xc2b2ae35)) >>> 29;

function put(fb, x, y, r, g, bl) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const p = (y * W + x) * 3;
  fb[p] = r; fb[p + 1] = g; fb[p + 2] = bl;
}

function box(fb, x0, x1, y0, y1, r, g, b) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) put(fb, x, y, r, g, b);
}

// a patch of foam, in 2 by 2 LED cells so it reads as foam and not as noise
function foam(st, fb, x0, x1, y0, y1, dense) {
  const t = st.tick >> 2;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const h = hash3(x >> 1, y >> 1, t);
      if (h < dense) put(fb, x, y, 246, 252, 250);
      else if (h < dense + 2) put(fb, x, y, 150, 236, 236);
    }
}

export function draw(display, params) {
  if (!params.st || !params.st.n) update(0, null, params);
  const st = params.st, fb = st.fb;
  const n = st.n, S = st.s, cw = st.cw, per = st.per, xA = st.xA, yT = st.yT, lvl = st.lvl, turb = st.turb, jet = st.jet;

  // the level of every stretch of water, in sixteenths of a LED
  lvl[0] = yT * 16;
  for (let m = 1; m <= n; m++) lvl[m] = (yT + m * S) * 16 - (((st.u[m] * S) * 16) >> 16);
  lvl[n + 1] = (yT + n * S) * 16;
  turb[0] = 0;
  for (let m = 1; m <= n; m++) turb[m] = Math.max(jet[m - 1], jet[m]);
  turb[n + 1] = jet[n];
  const ph1 = st.oR1 >>> 22, ph2 = st.oR2 >>> 22, phl = st.oL >>> 27;

  // sky, hills and clouds
  for (let y = 0; y < H; y++) {
    const r = SKY[y * 3], g = SKY[y * 3 + 1], b = SKY[y * 3 + 2];
    for (let x = 0; x < W; x++) put(fb, x, y, r, g, b);
  }
  for (let x = 0; x < W; x++) {
    const h2 = 66 + ((SIN[(x * 11 + 100) & 1023] * 5) >> 14) + ((SIN[(x * 4 + 640) & 1023] * 4) >> 14);
    const h1 = 80 + ((SIN[(x * 13) & 1023] * 6) >> 14) + ((SIN[(x * 5 + 300) & 1023] * 5) >> 14);
    for (let y = h2; y < H; y++) put(fb, x, y, 150, 206, 196);
    for (let y = h1; y < H; y++) put(fb, x, y, 92, 176, 104);
  }
  for (let y = -7; y <= 7; y++)
    for (let x = -7; x <= 7; x++) {
      const d2 = x * x + y * y;
      if (d2 <= 25) put(fb, 51 + x, 15 + y, 255, 208, 58);
      else if (d2 <= 50) put(fb, 51 + x, 15 + y, 255, 240, 160);
    }
  for (let c = 0; c < 5; c++) {
    const cx = (((st.oC[c] >>> 16) * (W + 48)) >> 16) - 24;
    for (let pass = 0; pass < 2; pass++)
      for (let e = 0; e < 3; e++) {
        const q = (c * 3 + e) * 4;
        let rx = CLE[q + 2], ry = CLE[q + 3];
        const ex = cx + CLE[q], ey = CLY[c] + CLE[q + 1] - pass;
        if (pass) { rx -= 1; ry = ry > 2 ? ry - 1 : ry; }
        const rx2 = rx * rx, ry2 = ry * ry;
        for (let y = -ry; y <= ry; y++)
          for (let x = -rx; x <= rx; x++)
            if (x * x * ry2 + y * y * rx2 <= rx2 * ry2) {
              if (pass) put(fb, ex + x, ey + y, 250, 252, 255);
              else put(fb, ex + x, ey + y, 200, 218, 244);
            }
      }
  }

  // the cut: grass, earth, coping, the far wall, the water, the gates, and brick and earth under it all
  const bw = 12 * per, inv = ((1 << 20) / bw) | 0, kb = 64 * S;
  const bank = st.bank;
  for (let x = 0; x < W; x++) {
    const kd = st.colKind[x], ix = st.colIdx[x];
    const yc = kd === 0 ? yT - HB : kd === 3 ? yT + n * S - HB : ix === 0 ? yT - HB : yT + (ix - 1) * S - HB;
    const room = yc - (x < 14 ? 24 : 8);
    bank[x] = yc - (st.hc < room ? st.hc : room > 0 ? room : 0);
  }
  for (let x = 0; x < W; x++) {
    const kd = st.colKind[x], ix = st.colIdx[x];
    let node, ycop, yfl;
    if (kd === 0) { node = 0; ycop = yT - HB; yfl = yT + D; }
    else if (kd === 3) { node = n + 1; ycop = yT + n * S - HB; yfl = yT + n * S + D; }
    else if (kd === 1) { node = ix; ycop = yT + (ix - 1) * S - HB; yfl = yT + ix * S + D; }
    else { node = ix; ycop = ix === 0 ? yT - HB : yT + (ix - 1) * S - HB; yfl = ix === 0 ? yT + D : yT + ix * S + D; }
    const A1 = 3 + ((turb[node] * 13) >> 8), A2 = 2 + ((turb[node] * 9) >> 8);
    const rip = ((SIN[(x * 53 + ph1) & 1023] * A1) >> 14) + ((SIN[(x * 29 - ph2) & 1023] * A2) >> 14);
    const ysf = (lvl[node] + rip + 7) >> 4;
    let slab = 9999;
    if (kd === 2) slab = ycop + 2 + (((yfl - 2 - (ycop + 2)) * st.opn[ix]) >> 8);
    const gx = kd === 2 ? x - (xA + ix * per) : 0;
    const gtop = bank[x] - 3 - (((x * 7 + (x >> 2) * 3) % 5) === 0 ? 1 : 0);
    for (let y = gtop; y < H; y++) {
      let r, g, b;
      if (y < bank[x]) {
        if (y === gtop) { r = 110; g = 210; b = 70; } else if (y === gtop + 1) { r = 70; g = 176; b = 56; } else { r = 52; g = 140; b = 48; }
      } else if (y < ycop) {
        const band = (((y * per - x * S + kb) * inv) >> 20) & 3;
        r = EAR[band * 3]; g = EAR[band * 3 + 1]; b = EAR[band * 3 + 2];
      } else if (y < ycop + 2) {
        if (y === ycop) { r = 232; g = 220; b = 188; } else { r = 176; g = 164; b = 140; }
      } else if (y >= slab && y < yfl) {
        if (y < slab + 2) { r = 214; g = 158; b = 82; } else if (gx === 0) { r = 176; g = 116; b = 54; } else { r = 112; g = 68; b = 30; }
      } else if (y >= ysf && y < yfl) {
        let dd = y - ysf;
        if (dd > 31) dd = 31;
        r = WTR[dd * 3]; g = WTR[dd * 3 + 1]; b = WTR[dd * 3 + 2];
        if (dd >= 2 && ((x * 3 + y * 2 + phl) & 31) < 3) { r += 14; g += 18; b += 16; }
        if (yfl - y <= 2) { r = (r * 190) >> 8; g = (g * 190) >> 8; b = (b * 190) >> 8; }
      } else if (y >= yfl && y >= yfl + 3 && kd !== 2) {
        // earth in bands that run down the slope of the flight
        const band = (((y * per - x * S + kb) * inv) >> 20) & 3;
        const f = 256 - Math.min(96, (y - yfl) * 3);
        r = (EAR[band * 3] * f) >> 8; g = (EAR[band * 3 + 1] * f) >> 8; b = (EAR[band * 3 + 2] * f) >> 8;
      } else {
        // masonry: the far wall above the water, the lining under the floor
        const yy = y + 3, c = (yy / 6) | 0, rr = yy - c * 6;
        const xo = x + (c & 1) * 5, jx = xo % 10;
        let q = 12;
        if (rr >= 2 && jx >= 2) q = ((c * 5 + ((xo / 10) | 0) * 3 + (c >> 1)) & 3) * 3;
        r = BRK[q]; g = BRK[q + 1]; b = BRK[q + 2];
        if (y >= yfl) { r = (r * 200) >> 8; g = (g * 200) >> 8; b = (b * 200) >> 8; }
        else if (ysf - y <= 3) { r = (r * 190) >> 8; g = (g * 190) >> 8; b = (b * 190) >> 8; }
      }
      put(fb, x, y, r, g, b);
    }
  }

  // surface glints
  for (let x = 0; x < W; x++) {
    const kd = st.colKind[x], ix = st.colIdx[x];
    if (kd === 2) continue;
    const node = kd === 0 ? 0 : kd === 3 ? n + 1 : ix;
    if (((x * 5 + ph1 * 3 + (x >> 3) * 11) & 15) < 2) {
      const A1 = 3 + ((turb[node] * 13) >> 8), A2 = 2 + ((turb[node] * 9) >> 8);
      const rip = ((SIN[(x * 53 + ph1) & 1023] * A1) >> 14) + ((SIN[(x * 29 - ph2) & 1023] * A2) >> 14);
      put(fb, x, (lvl[node] + rip + 7) >> 4, 238, 252, 248);
    }
  }

  // the gates' posts and balance beams
  for (let k = 0; k <= n; k++) {
    const xg = xA + k * per;
    const yc = k === 0 ? yT - HB : yT + (k - 1) * S - HB;
    const len = 8 - ((st.opn[k] * 5) >> 8);
    box(fb, xg, xg, yc - 6, yc - 1, 176, 116, 54);
    box(fb, xg + 1, xg + 1, yc - 6, yc - 1, 112, 68, 30);
    for (let j = 0; j < len; j++) {
      const tip = j >= len - 2;
      box(fb, xg + 2 + j, xg + 2 + j, yc - 6, yc - 5, tip ? 40 : 250, tip ? 38 : 248, tip ? 46 : 238);
    }
  }

  // the lock-keeper's cottage, its smoke, and a bollard on the towpath
  {
    const yc = st.bank[6];
    box(fb, 1, 12, yc - 9, yc - 1, 238, 224, 178);
    for (let r = 0; r < 6; r++) box(fb, r, 13 - r, yc - 10 - r, yc - 10 - r, 190, 70, 46);
    box(fb, 9, 10, yc - 18, yc - 13, 128, 72, 54);
    box(fb, 2, 4, yc - 7, yc - 5, 255, 198, 86);
    box(fb, 9, 11, yc - 7, yc - 5, 255, 198, 86);
    box(fb, 6, 7, yc - 5, yc - 1, 112, 62, 30);
    for (let i = 0; i < 3; i++) {
      const f = ((st.oS >>> 16) + i * 21845) & 65535;
      const sz = 2 + ((f * 3) >> 16);
      const px = 8 + ((f * 9) >> 16) + ((SIN[(f >> 5) & 1023] * 2) >> 14);
      const py = yc - 19 - ((f * 16) >> 16);
      box(fb, px, px + sz - 1, py, py + sz - 1, 236, 240, 248);
    }
    if (xA >= 5) {
      const yk = st.bank[xA - 3];
      box(fb, xA - 4, xA - 3, yk - 4, yk - 1, 52, 50, 62);
      box(fb, xA - 4, xA - 3, yk - 4, yk - 4, 150, 150, 164);
    }
    // a tree on the far bank
    const xr = xA + n * per + GW;
    if (W - xr >= 8) {
      const tx = (xr + W) >> 1, yb = st.bank[tx];
      box(fb, tx - 1, tx, yb - 5, yb - 1, 112, 70, 34);
      for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) if (x * x + y * y <= 17) put(fb, tx + x, yb - 9 + y, y < -1 ? 96 : 52, y < -1 ? 196 : 150, y < -1 ? 62 : 48);
    }
  }

  // the water through the paddles: a jet that falls as a parabola, and the foam where it lands
  for (let k = 0; k <= n; k++) {
    const J = jet[k];
    if (J < 14) continue;
    const xr = xA + k * per + GW;
    const yo = (k === 0 ? yT + D : yT + k * S + D) - 2;
    const yu = lvl[k] >> 4, yl = (lvl[k + 1] + 8) >> 4;
    let h = yo - yu;
    if (h < 3) h = 3;
    const dy = yl - yo;
    let len = dy > 0 ? 2 * isqrt(h * dy) : 3 + 2 * isqrt(h);
    const lim = k < n ? cw - 1 : 20;
    if (len > lim) len = lim;
    if (len < 3) len = 3;
    const th = 2 + (J >> 7);
    for (let j = 0; j < len; j++) {
      const yy = yo + (dy > 0 ? ((j * j) / (4 * h)) | 0 : ((j * j) / (8 * h)) | 0);
      const lit = ((j + (st.tick >> 1)) & 3) < 2;
      box(fb, xr + j, xr + j, yy - 1, yy - 2 + th, lit ? 240 : 150, lit ? 255 : 236, lit ? 255 : 240);
    }
    const xe = dy > 0 ? xr + len : xr + (len >> 1), fw = 2 + (J >> 6);
    foam(st, fb, xe - fw, xe + fw, yl - 1, yl + 1, 5);
    foam(st, fb, xr, xr + 3, yl - 1, yl + 1, 3);
  }

  // the boats, queued ones first so a boat passing in front of one is drawn over it
  const dr2 = 1 + (D >> 2);
  for (let pass = 0; pass < 2; pass++)
    for (let b = 0; b < MB; b++) {
      if (!st.bAct[b] || (st.bSt[b] === 0) !== (pass === 0)) continue;
      const dr = st.bDir[b], lb = st.lb, kind = st.bKind[b];
      const nd = nodeOf(st, st.bS[b]);
      const x16 = st.g0 + ((st.bS[b] * per * 16) >> 16);
      const x0 = (x16 - lb * 8 + 8) >> 4;
      const yl = (lvl[nd] + 8) >> 4;
      const hf = 2 + (lb >> 3), ch = 2 + (lb >> 3);
      const j1 = lb - 1 - ((lb + 3) >> 2);
      for (let j = 0; j < lb; j++) {
        const x = dr > 0 ? x0 + j : x0 + lb - 1 - j;
        const top = j === lb - 1 ? yl - hf + 1 : yl - hf;
        box(fb, x, x, top, yl - 1, HUL[kind * 3], HUL[kind * 3 + 1], HUL[kind * 3 + 2]);
        const bot = j === lb - 1 || j === 0 ? yl + dr2 - 1 : yl + dr2;
        for (let y = yl; y < bot; y++) {
          if (x < 0 || x >= W || y < 0 || y >= H) continue;
          const p = (y * W + x) * 3;
          fb[p] = (fb[p] + HUL[kind * 3]) >> 1; fb[p + 1] = (fb[p + 1] + HUL[kind * 3 + 1]) >> 1; fb[p + 2] = (fb[p + 2] + HUL[kind * 3 + 2]) >> 1;
        }
        if (j >= 1 && j <= j1) {
          box(fb, x, x, yl - hf - ch, yl - hf - ch, ROF[kind * 3], ROF[kind * 3 + 1], ROF[kind * 3 + 2]);
          box(fb, x, x, yl - hf - ch + 1, yl - hf - 1, CAB[kind * 3], CAB[kind * 3 + 1], CAB[kind * 3 + 2]);
        }
      }
      if (lb >= 9) {
        const x = dr > 0 ? x0 + 3 : x0 + lb - 5;
        box(fb, x, x + 1, yl - hf - ch - 2, yl - hf - ch - 1, 50, 50, 58);
      }
      if (st.bMv[b]) {
        const bx = dr > 0 ? x0 + lb : x0 - 2;
        foam(st, fb, bx, bx + 1, yl - 1, yl, 6);
      }
    }

  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      display.setPixel(x, y, fb[p], fb[p + 1], fb[p + 2]);
    }
}
