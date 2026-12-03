// ===== Patternflow pattern =====
// Title:   MCTS Icicle
// Family:  mcts
// Idea:    A Monte Carlo tree search plays a hidden game and the whole panel is the icicle chart of its tree, the root a band across the top and every node's children splitting the band under it by their visit counts, each band coloured by its mean reward and the most visited chain framed in gold, and every few seconds the search commits to its most visited child, whose band opens to the full width while the root's row closes, so the chart refills from below and never comes back to a scene.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Monte Carlo tree search with the UCT rule (Levente Kocsis and Csaba Szepesvari, 2006, year from memory; Remi Coulom named Monte Carlo tree search the same year, from memory); the icicle plot of a hierarchy (Joseph Kruskal and James Landwehr, 1983, year from memory); the hidden game and the drawing original, pattern round 333
// Round:   333
// ===============================
// @matrix 64x128
// @knobs Explore=-1..1, Branch=2..5, Prune=0..5, Noise=0..1
//
// Knob 1: Explore. The UCT exploration constant c, 0.1 at -1, 0.9 at the opening 0 and 2.5 at 1, in 48 even steps on a log scale. Low, the search keeps taking the child that looks best, so every row is one wide band on the gold chain with slivers beside it, a needle down the panel; high, every child gets its share, the top rows split evenly and the deep rows thin into dust.
// Knob 2: Branch. Children per node, 2 at the opening to 5, rounded. Turning it starts a new game on the new branching, and 1200 playouts on top of the clock's, 200 a frame, grow the new tree in a few frames. At 2 the bands halve down the panel; at 5 the tree is a broad bush with two or three rows of bands over rows of dust.
// Knob 3: Prune. Levels cut off the eight the search may reach, 0 at the opening to 5, rounded: eight rows at 0, three tall rows at 5. It also sets the stretch between commits, 500 + 220 playouts a level, about 5 s at eight levels and 2.6 s at three, and each commit takes 0.8 s to open.
// Knob 4: Noise. How much noise each playout's reward carries, a triangular draw up to the whole reward range at 1 and 6 percent of it at the opening 0.06. Low, the rewards follow the game, the means spread over the whole ramp and the gold chain runs down through the warm bands; high, the rewards are mostly noise, the means bunch, the visits spread wide and the chain changes course from one commit to the next.
//
// The game. Every node is a position with a 32-bit hash; its k-th child's hash is an integer mix of it and k. A move's quality is three quarters of the one before plus a delta from its hash, even over plus or minus 1024, except that one move in 64 is a jackpot of 2600 and one a trap of -2600, so a branch that looks poor near the top can hide a fine line deep down. A playout's reward, 0 to 4095, is 2048 plus 6/16 of the mean quality of its moves from the root to two levels past the deepest row (past the tree, moves come from a hash of the leaf and a playout count), plus the noise, one 32-bit random draw a playout.
//
// The search. 450 playouts a second by an integer accumulator of the time the Lab passes. Each walks down by UCT, mean plus c times the square root of ln N over n read from tables, takes an unvisited child first, gives a leaf played twice all its children at once from a pool of 2047 nodes, plays out and adds the reward along its path. When the stretch is spent or the pool is full, the search commits to the root's child on the gold chain, the most visited or one within a sixteenth of it: the other branches go back to the pool, the child becomes the root, every count is halved and the reward its move added comes out of its subtree's sums.
//
// The chart. Each row is a level, the root's half as tall as the rest, a row of dust only under a fifth and a row the tree has not reached a sliver, easing to new heights over half a second. A node takes a share of its parent's band by its visits, with a dark LED at its right and under it. A band under four LEDs wide is dust: a faint run in the cool half of the ramp on its level, fading over the two below, merged with like dust beside it. Colour is the mean reward against the root's, 64/4096 worth 40 steps of a ramp from deep indigo through blue, teal and mint to cream, amber and near white. An edge moves to the next LED only once its share is most of the way there and a colour only after three steps, so an edge on half an LED does not shimmer. The most visited chain has a gold edge and a dark ring inside it. While a commit opens, the chosen band widens to the panel, the others fade, the root's row closes and the colours slide to the child's mean.
//
// The device twin, mcts-icicle.h, draws the same frames: integer arithmetic on tables built at load, microsecond clocks, and one 32-bit draw per random number, esp_random() there for Math.random() here.

const W = 64;
const H = 128;
const QW = (W + 1) * 256; // the width the bands share in 1/256 LED; the gap of the last falls off the panel
const NMAX = 2048; // node pool, node 0 is the root
const DMAX = 8; // levels the panel can show
const US_PER_PLAYOUT = 2222; // 450 playouts a second
const TRANS_US = 800000; // the commit: the chosen band widens and the rows rise
const EASE_US = 500000; // how fast a row grows or shrinks to its share
const EXPAND_N = 2; // a leaf grows its children on the visit after this many
const MINW = 4 * 256; // a band narrower than this is dust
const ENTRY_CAP = 96; // drawn entries a level holds
const CGAIN = 40; // colour steps for a mean 64/4096 above or below the root's
const DUST = 112; // brightness of dust, of 256
const RGAIN = 6; // reward per mean quality, of 16
// row shares: the root, a level with bands, a level of dust only, a level the tree has not reached
const ROOTW = 8 * 256, BANDW = 16 * 256, FOGW = 3 * 256, EMPTYW = 128;

// ln N in Q12 for N < 1024 and the square roots of 0..1023 in Q4, both by
// integer steps so the twin builds the same numbers
const LN = new Int32Array(1024);
const SQ = new Int32Array(1024);
const LN2 = 2839;
{
  for (let i = 1; i < 1024; i++) {
    let e = 0;
    while (i >> (e + 1)) e++;
    let y = (i << 15) >> e; // i / 2^e in Q15, 1 <= y < 2
    let f = 0;
    for (let b = 0; b < 12; b++) {
      y = Math.floor((y * y) / 32768);
      f <<= 1;
      if (y >= 65536) {
        y >>= 1;
        f |= 1;
      }
    }
    LN[i] = ((((e << 12) + f) * LN2) / 4096) | 0;
  }
  let r = 0;
  for (let i = 0; i < 1024; i++) {
    while ((r + 1) * (r + 1) <= i * 256) r++;
    SQ[i] = r;
  }
}
// 2^15 / sqrt(n) for 0 < n < 1024, by integer steps
const RS = new Int32Array(1024);
{
  RS[0] = 32768;
  let r = 0;
  for (let n = 1; n < 1024; n++) {
    while ((r + 1) * (r + 1) <= n * 65536) r++;
    RS[n] = Math.floor(8388608 / r);
  }
}
const rsq = (n) => {
  if (n < 1024) return RS[n];
  const s = (23 - Math.clz32(n)) >> 1;
  return RS[n >> (2 * s)] >> s;
};

// ln N and the square root of x for any size: shifted into the tables by their bit length
const lnq = (n) => {
  if (n < 1024) return LN[n];
  const s = 22 - Math.clz32(n);
  return LN[n >> s] + s * LN2;
};
const sqrtq = (x) => {
  if (x < 1024) return SQ[x] >> 4;
  const s = (23 - Math.clz32(x)) >> 1;
  return (SQ[x >> (2 * s)] << s) >> 4;
};

// the exploration constant in Q12 for the 49 knob steps: 0.1 at -1, 0.9 at the opening 0, 2.5 at 1
const CEXP = new Int32Array(49);
{
  CEXP[24] = 3686;
  for (let i = 23; i >= 0; i--) CEXP[i] = (CEXP[i + 1] * 59802) >> 16;
  for (let i = 25; i <= 48; i++) CEXP[i] = (CEXP[i - 1] * 68386) >> 16;
}

// value ramp: deep indigo, blue, teal, mint, cream, amber, near white
const RAMP = new Uint8Array(256 * 3);
{
  const stops = [[0, 26, 10, 72], [56, 46, 30, 150], [100, 18, 96, 172], [135, 0, 150, 156], [165, 56, 200, 150],
    [188, 232, 214, 120], [212, 255, 160, 30], [238, 255, 214, 140], [255, 255, 244, 224]];
  for (let s = 0; s < stops.length - 1; s++) {
    const a = stops[s], b = stops[s + 1];
    for (let i = a[0]; i <= b[0]; i++) {
      const t = (((i - a[0]) * 256) / (b[0] - a[0])) | 0;
      for (let c = 0; c < 3; c++) RAMP[i * 3 + c] = a[c + 1] + (((b[c + 1] - a[c + 1]) * t) >> 8);
    }
  }
}
const GOLD = [255, 186, 36];

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function mix(h, k) {
  let x = (h ^ Math.imul(k + 1, 0x9e3779b9)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}
// what a move adds to the quality it inherits: mostly small, now and then a jackpot or a trap
function delta(h) {
  const t = h & 63;
  if (t === 0) return 2600;
  if (t === 1) return -2600;
  return (((h >>> 8) & 0xffff) - 32768) >> 5;
}

function newState() {
  const E = (DMAX + 1) * ENTRY_CAP;
  return {
    // the node pool: visits, reward sums and means (Q12), hashes, child block, subtree height
    nv: new Int32Array(NMAX), sv: new Int32Array(NMAX), mm: new Int32Array(NMAX), hh: new Uint32Array(NMAX),
    ch: new Int16Array(NMAX), ht: new Uint8Array(NMAX), fnext: new Int16Array(NMAX), fhead: -1,
    B: 0, D: 0, c12: 0, nzAmp: 0, budget: 0,
    acc: 0, since: 0, ctr: 0, full: false, pend: 0,
    trans: false, tus: 0, pick: 0, e: 0, ref: 2048,
    path: new Int16Array(16), stack: new Int16Array(256), walk: new Int16Array(256), lev: new Int16Array(256),
    // this frame's bands: per level, left to right
    ex0: new Int32Array(E), ex1: new Int32Array(E), eci: new Uint8Array(E), ekd: new Uint8Array(E), ebr: new Int32Array(E),
    ecount: new Int32Array(DMAX + 1), chainNode: new Int32Array(DMAX + 1), wq: new Int32Array(DMAX + 1),
    dstk: new Int32Array(64 * 5 * 2),
    // last frame's edges in LEDs and colours, per entry
    hx0: new Int8Array(E), hx1: new Int8Array(E), hci: new Uint8Array(E), hcount: new Int32Array(DMAX + 1),
    // drawing
    cx0: new Int32Array(DMAX + 1), cx1: new Int32Array(DMAX + 1), cf: new Int32Array(DMAX + 1),
    yb: new Int32Array(DMAX + 2), line: new Uint8Array((DMAX + 1) * W * 3),
  };
}

function restart(st, B) {
  st.B = B;
  const nb = Math.floor((NMAX - 1) / B);
  for (let b = 0; b < nb; b++) st.fnext[b] = b + 1 < nb ? b + 1 : -1;
  st.fhead = 0;
  st.nv[0] = st.sv[0] = st.mm[0] = st.ht[0] = st.since = 0;
  st.hh[0] = rnd32();
  st.ch[0] = -1;
  st.full = st.trans = false;
}

// the children of node i, all at once, from the free list
function expand(st, i, L) {
  if (st.fhead < 0) {
    st.full = true;
    return false;
  }
  const b = st.fhead, B = st.B;
  st.fhead = st.fnext[b];
  st.ch[i] = b;
  const base = 1 + b * B;
  for (let k = 0; k < B; k++) {
    const j = base + k;
    st.nv[j] = st.sv[j] = st.mm[j] = st.ht[j] = 0;
    st.hh[j] = mix(st.hh[i], k);
    st.ch[j] = -1;
  }
  for (let d = 0; d <= L; d++) {
    const p = st.path[d];
    if (st.ht[p] < L + 1 - d) st.ht[p] = L + 1 - d;
  }
  return true;
}

function freeSubtree(st, i) {
  const stack = st.stack, B = st.B;
  let sp = 0;
  stack[sp++] = i;
  while (sp > 0) {
    const n = stack[--sp];
    const b = st.ch[n];
    if (b < 0) continue;
    const base = 1 + b * B;
    for (let k = 0; k < B; k++) if (st.ch[base + k] >= 0) stack[sp++] = base + k;
    st.ch[n] = -1;
    st.fnext[b] = st.fhead;
    st.fhead = b;
  }
}

// one playout: select by UCT, grow a leaf, play the game out, back the reward up
function playout(st) {
  const { nv, sv, mm, hh, ch, path } = st;
  const B = st.B, D = st.D, HZ = D + 2;
  // a move's quality is three quarters of the one before it plus its own delta, from 0 at the root
  let node = 0, L = 0, sum = 0, q = 0;
  path[0] = 0;
  while (L < D - 1) {
    if (ch[node] < 0 && !(nv[node] >= EXPAND_N && expand(st, node, L))) break;
    const base = 1 + ch[node] * B;
    // UCT: mean + c sqrt(ln N) / sqrt(n), the first factor once a level, the second from a table
    const cs = (st.c12 * sqrtq(lnq(nv[node]) << 12)) >> 12;
    let best = base, bestU = -2147483647;
    for (let k = 0; k < B; k++) {
      const j = base + k, n = nv[j];
      if (n === 0) {
        best = j;
        break;
      }
      const u = mm[j] + ((cs * rsq(n)) >> 15);
      if (u > bestU) {
        bestU = u;
        best = j;
      }
    }
    node = best;
    L++;
    path[L] = node;
    q = ((3 * q) >> 2) + delta(hh[node]);
    sum += q;
    if (nv[node] === 0) break;
  }
  // the rest of the game, two levels past the deepest row, by moves drawn from a hash of the leaf and the playout count
  let h = hh[node], r = mix(h, st.ctr);
  for (let l = L + 1; l <= HZ; l++) {
    r = mix(r, l);
    h = mix(h, ((r >>> 16) * B) >>> 16);
    q = ((3 * q) >> 2) + delta(h);
    sum += q;
  }
  const r32 = rnd32();
  const tri = (r32 & 0xffff) + (r32 >>> 16) - 65535;
  let reward = 2048 + (((sum * RGAIN) / (HZ * 16)) | 0) + ((tri * st.nzAmp) >> 16);
  reward = reward < 0 ? 0 : reward > 4095 ? 4095 : reward;
  for (let d = 0; d <= L; d++) {
    const p = path[d];
    nv[p]++;
    sv[p] += reward;
    mm[p] = (sv[p] / nv[p]) | 0;
  }
  st.since++;
  st.ctr = (st.ctr + 1) >>> 0;
}

// the child of n the gold chain goes through: the most visited (the first of
// equals), unless the one it went through last frame trails it by no more than
// one visit and a sixteenth, so near-equal siblings do not trade the gold
function chainChild(st, n, prev) {
  const { nv, ch, B } = st;
  if (ch[n] < 0) return -1;
  const base = 1 + ch[n] * B;
  let best = -1;
  for (let k = 0; k < B; k++) if (nv[base + k] > (best < 0 ? 0 : nv[best])) best = base + k;
  if (best >= 0 && prev >= base && prev < base + B && nv[prev] + 2 + (nv[best] >> 4) > nv[best]) return prev;
  return best;
}

// the search commits to child c: its subtree becomes the tree and the rows move up one
function reroot(st, c) {
  const b0 = st.ch[0], base = 1 + b0 * st.B, B = st.B;
  for (let k = 0; k < B; k++) if (base + k !== c) freeSubtree(st, base + k);
  for (const a of [st.nv, st.sv, st.mm, st.hh, st.ch, st.ht]) a[0] = a[c];
  st.fnext[b0] = st.fhead;
  st.fhead = b0;
  // what the move made added to every playout through it comes out, and every count is
  // halved, so old knowledge weighs less and a late branch can still overtake
  const HZ = st.D + 2;
  let f = 4096, tot = 0;
  for (let l = 0; l < HZ; l++) {
    tot += f;
    f = (3 * f) >> 2;
  }
  const off = ((((delta(st.hh[0]) * tot) >> 12) * RGAIN) / (HZ * 16)) | 0;
  const stack = st.stack;
  let sp = 0;
  stack[sp++] = 0;
  while (sp > 0) {
    const n = stack[--sp];
    const v = st.nv[n];
    if (v > 0) {
      let m = ((st.sv[n] - v * off) / v) | 0;
      m = m < 0 ? 0 : m;
      const v2 = (v + 1) >> 1;
      st.nv[n] = v2;
      st.sv[n] = m * v2;
      st.mm[n] = m;
    }
    const b = st.ch[n];
    if (b >= 0) for (let k = 0; k < B; k++) stack[sp++] = 1 + b * B + k;
  }
  const wq = st.wq;
  wq[0] = ROOTW;
  for (let L = 1; L < st.D - 1; L++) wq[L] = wq[L + 1];
  wq[st.D - 1] = EMPTYW;
  st.since = 0;
  st.full = false;
}

// the levels below a new, smaller depth go back to the pool
function prune(st) {
  const B = st.B, D = st.D, walk = st.walk, lev = st.lev;
  let sp = 0;
  walk[sp] = 0;
  lev[sp++] = 0;
  while (sp > 0) {
    sp--;
    const n = walk[sp], L = lev[sp], b = st.ch[n];
    if (b < 0) continue;
    if (L >= D - 1) {
      freeSubtree(st, n);
      st.ht[n] = 0;
      continue;
    }
    if (st.ht[n] > D - 1 - L) st.ht[n] = D - 1 - L;
    for (let k = 0; k < B; k++) {
      walk[sp] = 1 + b * B + k;
      lev[sp++] = L + 1;
    }
  }
}

// count playouts; a commit waits for its band to open unless instant
function search(st, count, instant) {
  for (let i = 0; i < count; i++) {
    if (st.trans) return;
    playout(st);
    if (st.since >= st.budget || st.full) {
      const c = chainChild(st, 0, st.chainNode[1]);
      if (c < 0) {
        st.since = 0;
        st.full = false;
      } else if (instant) reroot(st, c);
      else {
        st.pick = c;
        st.trans = true;
        st.tus = 0;
      }
    }
  }
}

// an edge at r (1/256 LED) drawn last frame at LED p stays there while r is
// within 200/256 of it, so an edge on half an LED does not shimmer
function stick(r, p) {
  const d = r - p * 256;
  return d > -200 && d < 200 ? p : (r + 128) >> 8;
}

// walk the tree once, left to right, into a list of bands per level, and say
// how tall each level's row wants to be. kind 0 dust, 1 band, 2 band on the
// chain, +4 outside the band a commit opens
function layout(st, us, snap) {
  const { nv, mm, ch, ht, ex0, ex1, eci, ekd, ebr, ecount, chainNode, dstk, wq } = st;
  const B = st.B, D = st.D;
  let e = 0;
  if (st.trans) {
    let s = ((st.tus * 256) / TRANS_US) | 0;
    s = s > 256 ? 256 : s;
    e = (s * s * (768 - 2 * s)) >> 16;
  }
  st.e = e;
  // colours are measured from the root's mean, and from the chosen child's as a commit opens
  let ref = nv[0] > 0 ? mm[0] : 2048;
  if (st.trans && nv[st.pick] > 0) ref += ((mm[st.pick] - ref) * e) >> 8;
  st.ref = ref;

  let n = 0;
  for (let L = 0; L < D; L++) {
    chainNode[L] = n;
    ecount[L] = 0;
    n = n >= 0 ? chainChild(st, n, chainNode[L + 1]) : -1;
  }
  const pick = st.trans ? st.pick : -1;
  dstk[0] = 0;
  dstk[1] = 0;
  dstk[2] = QW;
  dstk[3] = 0;
  dstk[4] = st.trans ? 4 : 0;
  let sp = 5;
  while (sp > 0) {
    sp -= 5;
    const i = dstk[sp], a = dstk[sp + 1], w = dstk[sp + 2], L = dstk[sp + 3], out = dstk[sp + 4];
    const mean = nv[i] > 0 ? mm[i] : ref;
    let ci = 128 + (((mean - ref) * CGAIN) >> 6);
    ci = ci < 0 ? 0 : ci > 255 ? 255 : ci;
    if (w >= MINW) {
      if (ecount[L] < ENTRY_CAP) {
        const k = L * ENTRY_CAP + ecount[L]++;
        ex0[k] = a;
        ex1[k] = a + w;
        eci[k] = ci;
        ekd[k] = (i === chainNode[L] ? 2 : 1) | out;
      }
      const b = ch[i];
      if (b < 0 || L >= D - 1) continue;
      const base = 1 + b * B;
      let T = 0;
      for (let k = 0; k < B; k++) T += nv[base + k];
      let cum = T;
      for (let k = B - 1; k >= 0 && T > 0; k--) {
        const j = base + k, c0 = cum - nv[j];
        if (nv[j] > 0) {
          const x0 = a + (((w * c0) / T) | 0);
          dstk[sp] = j;
          dstk[sp + 1] = x0;
          dstk[sp + 2] = a + (((w * cum) / T) | 0) - x0;
          dstk[sp + 3] = L + 1;
          dstk[sp + 4] = L === 0 && st.trans ? (j === pick ? 0 : 4) : out;
          sp += 5;
        }
        cum = c0;
      }
    } else if (nv[i] > 0) {
      // dust: a faint run on this level and on each level its subtree reaches,
      // half as bright a level down, merged with dust of a like colour beside it
      let Lend = L + ht[i];
      if (Lend > L + 2) Lend = L + 2;
      if (Lend > D - 1) Lend = D - 1;
      let br = DUST;
      for (let M = L; M <= Lend; M++) {
        const c = ecount[M];
        const last = M * ENTRY_CAP + c - 1;
        const d = c > 0 ? eci[last] - ci : 0;
        if (c > 0 && ekd[last] === out && ebr[last] === br && ex1[last] >= a - 8 && d < 64 && d > -64) ex1[last] = a + w;
        else if (c < ENTRY_CAP) {
          const k = M * ENTRY_CAP + ecount[M]++;
          ex0[k] = a;
          ex1[k] = a + w;
          ekd[k] = out;
          eci[k] = ci;
          ebr[k] = br;
        }
        br >>= 1;
      }
    }
  }

  // edges stick (above) and colours hold until they move three steps
  const { hx0, hx1, hci, hcount } = st;
  for (let L = 0; L < D; L++) {
    const c = ecount[L], hc = snap || st.trans ? 0 : hcount[L];
    hcount[L] = st.trans ? 0 : c;
    if (st.trans) continue;
    let lastRaw = -1, lastPix = 0;
    for (let q = 0; q < c; q++) {
      const k = L * ENTRY_CAP + q;
      const r0 = ex0[k], r1 = ex1[k];
      const p0 = r0 === lastRaw ? lastPix : stick(r0, q < hc ? hx0[k] : -100);
      const p1 = stick(r1, q < hc ? hx1[k] : -100);
      lastRaw = r1;
      lastPix = p1;
      hx0[k] = p0;
      hx1[k] = p1;
      ex0[k] = p0 * 256;
      ex1[k] = p1 * 256;
      const d = eci[k] - hci[k];
      if (q < hc && d < 3 && d > -3) eci[k] = hci[k];
      hci[k] = eci[k];
    }
  }

  // each row grows toward its share: tall where there are bands, thin where only dust
  if (st.trans) return;
  const k8 = ((us * 256) / EASE_US) | 0;
  for (let L = 0; L < D; L++) {
    let tgt = EMPTYW;
    if (L === 0) tgt = ROOTW;
    else
      for (let q = 0; q < ecount[L]; q++) {
        const kd = ekd[L * ENTRY_CAP + q] & 3;
        if (kd) {
          tgt = BANDW;
          break;
        }
        tgt = FOGW;
      }
    wq[L] = snap ? tgt : wq[L] + (((tgt - wq[L]) * k8) >> 8);
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const ex = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  let B = Math.floor(kv[1] + 0.5);
  B = B < 2 ? 2 : B > 5 ? 5 : B;
  let D = DMAX - Math.floor(kv[2] + 0.5);
  D = D < 3 ? 3 : D > DMAX ? DMAX : D;
  const nz = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.c12 = CEXP[Math.floor((ex + 1) * 24 + 0.5)];
  st.nzAmp = Math.floor(nz * 48 + 0.5) * 85;
  const first = st.B === 0;
  let snap = false;
  if (D !== st.D) {
    st.D = D;
    st.budget = 500 + 220 * D;
    snap = true;
    if (!first) {
      st.trans = false;
      prune(st);
    }
  }
  // a new branching starts a new game: 600 playouts at once on the first frame and
  // 600 more over the next three, and after a turn 1200 more than the clock gives, 200 a frame
  if (B !== st.B) {
    restart(st, B);
    st.pend = first ? 600 : 1200;
    if (first) search(st, 600, true);
    snap = true;
  }
  if (st.pend > 0) {
    const n = st.pend < 200 ? st.pend : 200;
    st.pend -= n;
    search(st, n, true);
    snap = true;
  }

  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  if (st.trans) {
    st.tus += us;
    if (st.tus >= TRANS_US) {
      st.trans = false;
      reroot(st, st.pick);
    }
  } else {
    st.acc += us;
    const n = Math.floor(st.acc / US_PER_PLAYOUT);
    st.acc -= n * US_PER_PLAYOUT;
    search(st, n, false);
  }
  layout(st, us, snap);
}

export function draw(display, params) {
  if (!params.st || !params.st.B) update(0, null, params);
  const st = params.st;
  const { ex0, ex1, eci, ekd, ebr, ecount, cx0, cx1, cf, line, yb, wq, nv, ch } = st;
  const B = st.B, D = st.D, e = st.e, trans = st.trans;

  // the commit's zoom: the chosen band [ca, ca + cw) opens to the full width
  let A = 0, sc = 4096;
  if (trans) {
    const base = 1 + ch[0] * B;
    let T = 0, cum = 0;
    for (let k = 0; k < B; k++) T += nv[base + k];
    for (let k = 0; base + k < st.pick; k++) cum += nv[base + k];
    const ca = ((QW * cum) / T) | 0;
    const cw = (((QW * (cum + nv[st.pick])) / T) | 0) - ca;
    A = (ca * e) >> 8;
    sc = ((QW << 12) / (QW + (((cw - QW) * e) >> 8))) | 0;
  }
  const fade = 256 - e;

  // each level's bands into one line of LEDs; the last LED of a band is its gap, dust has none
  for (let L = 0; L < D; L++) {
    const lb = L * W * 3;
    cx0[L] = cx1[L] = 0;
    for (let x = 0; x < W * 3; x++) line[lb + x] = 0;
    for (let q = 0; q < ecount[L]; q++) {
      const k = L * ENTRY_CAP + q;
      let x0 = ex0[k], x1 = ex1[k];
      if (trans) {
        x0 = ((x0 - A) * sc) >> 12;
        x1 = ((x1 - A) * sc) >> 12;
      }
      const kd = ekd[k] & 3;
      let p0 = (x0 + 128) >> 8, p1 = (x1 + 128) >> 8;
      if (kd) p1--;
      if (p1 - p0 < (kd ? 1 : 2)) continue;
      p0 = p0 < 0 ? 0 : p0;
      p1 = p1 > W ? W : p1;
      if (p1 <= p0) continue;
      // bands outside the chosen one fade as it opens
      let f = ekd[k] & 4 ? fade : 256;
      if (!kd) f = (f * ebr[k]) >> 8;
      // dust takes the cool half of the ramp, so it never browns
      const ci = (kd ? eci[k] : 40 + (eci[k] >> 1)) * 3;
      const r = (RAMP[ci] * f) >> 8, g = (RAMP[ci + 1] * f) >> 8, b = (RAMP[ci + 2] * f) >> 8;
      for (let x = p0; x < p1; x++) {
        line[lb + x * 3] = r;
        line[lb + x * 3 + 1] = g;
        line[lb + x * 3 + 2] = b;
      }
      if (kd === 2) {
        cx0[L] = p0;
        cx1[L] = p1;
        cf[L] = f;
      }
    }
  }

  // the rows by their shares; as a commit opens, the root's row closes, the chosen
  // child's shrinks to a root's and a new empty row comes in at the foot
  let total = 0;
  for (let L = 0; L <= D; L++) {
    let w = L < D ? wq[L] : 0;
    if (trans) {
      if (L === 0) w = (w * fade) >> 8;
      else if (L === 1) w += ((ROOTW - w) * e) >> 8;
      else if (L === D) w = (EMPTYW * e) >> 8;
    }
    yb[L] = total;
    total += w;
  }
  for (let L = 0; L <= D; L++) yb[L] = (((H + 1) * yb[L]) / total) | 0;
  yb[D + 1] = H + 1;

  let L = 0;
  for (let y = 0; y < H; y++) {
    while (L <= D && y >= yb[L + 1]) L++;
    const top = yb[L], bot = yb[L + 1];
    if (L >= D || y >= bot - 1) {
      for (let x = 0; x < W; x++) display.setPixel(x, y, 0, 0, 0);
      continue;
    }
    const lb = L * W * 3;
    const g = 256 - ((((y - top) * 70) / (bot - top)) | 0);
    // the chain's band: a gold edge, and a dark ring inside it where the band is big enough
    const c0 = cx0[L], c1 = cx1[L], f = cf[L];
    const edge = y === top || y === bot - 2;
    const mat = bot - top >= 7 && (y === top + 1 || y === bot - 3);
    const wide = c1 - c0 >= 6;
    const gr = (GOLD[0] * f) >> 8, gg = (GOLD[1] * f) >> 8, gb = (GOLD[2] * f) >> 8;
    for (let x = 0; x < W; x++) {
      const p = lb + x * 3;
      if (x >= c0 && x < c1) {
        if (edge || x === c0 || x === c1 - 1) {
          display.setPixel(x, y, gr, gg, gb);
          continue;
        }
        if (mat || (wide && (x === c0 + 1 || x === c1 - 2))) {
          display.setPixel(x, y, (line[p] * g) >> 10, (line[p + 1] * g) >> 10, (line[p + 2] * g) >> 10);
          continue;
        }
      }
      display.setPixel(x, y, (line[p] * g) >> 8, (line[p + 1] * g) >> 8, (line[p + 2] * g) >> 8);
    }
  }
}
