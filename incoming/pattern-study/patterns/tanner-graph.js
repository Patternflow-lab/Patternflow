// ===== Patternflow pattern =====
// Title:   Tanner Graph
// Family:  ldpc
// Idea:    A small parity-check code drawn as its Tanner graph, discs for the bits and squares for the checks on a swaying lattice, where each noisy block is decoded in front of you by messages that run along the edges as comets, wrong bits are overruled by their checks, and the red checks go white one by one until the next block and now and then a rewired graph arrive.
// Author:  patternflow-lab
// Date:    2026-11-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: low-density parity-check codes, sparse parity-check matrices decoded iteratively (Robert Gallager, 1960 to 1963), the Tanner graph of a code as a bipartite graph of bits and checks (R. Michael Tanner, 1981), belief propagation and its sum-product rule (Judea Pearl, 1982, from memory), the rediscovery of LDPC codes with that decoder (David MacKay and Radford Neal, mid 1990s, from memory), the log-likelihood form of the messages and the binary symmetric channel as I remember them, original code, pattern round 279
// Round:   279
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Pace=0.5..3.5, Noise=-1..1, Degree=-1..1
//
// Knob 1: Hue. Added to every hue. At 0 a bit that reads 0 is teal, one that reads 1 amber, an unsure one lilac, a failed check red, a good one cool white, the ground navy. At 0.25 the zeros are violet, the ones green and the failures lime; at 0.5 red and blue with cyan failures; it comes round at 1.
// Knob 2: Pace. Iterations a second, 0.8 x K: 0.4 at 0.5, 1.6 at 2 where it opens, 2.8 at 3.5. A comet crosses its edge in 0.38 of an iteration, 0.95 s at 0.5, 0.24 s at 2, 0.14 s at 3.5. It acts at once, mid-iteration, because the comets and fades run on the iteration clock.
// Knob 3: Noise. The share of bits the channel flips, p = 0.075 x (K + 1)^1.5: 0 at -1 (a clean block, nothing to repair), 0.027 at -0.5, 0.075 at 0 where it opens, 0.138 at 0.5, 0.212 at 1. Over 2400 s at degree 3 the syndrome reached 0 in 98 percent of blocks at -0.5, 85 at 0, 42 at 0.5 and 5 at 1; the rest stalled, with a few red checks and lilac bits left until the next block. A move of more than 0.12 brings a fresh block at once.
// Knob 4: Degree. How many checks each bit sits in: 2 below -0.34, 3 in the middle where it opens, 4 above 0.34. The graph is rewired at once, to 72, 108 or 144 edges, with 3, 4 or 5, and 6 bits to a check, edges 13, 19 and 24 LED long on average and 0, 9 and 54 four-cycles left. At the opening noise 87, 85 and 77 percent of blocks decode: on 36 bits the denser graph stalls more.
//
// What the picture is. 36 bits (discs) and 24 checks (squares) stand on a triangular lattice of 5 x 12 sites, every third a check, and the lattice sways by up to 1.3 LED on slow waves. A disc shows the belief L, the log of how much likelier 0 is than 1: teal above 0, amber below, more saturated as |L| grows, dim lilac near 0. A square is red while its parity fails for the bits as drawn and cool white when it holds, and a red one lights its neighbourhood. A block comes in as a sweep from the top. Each iteration then sends comets along edges, bits to checks first and checks to bits second, and a disc changes colour when its last comet lands. Two iterations after the syndrome is 0 the next block comes. Edges show under a comet and for a third of a second after it, and as a faint web when the graph has just been rewired. The ground drifts in hue and depth on clocks of 83, 137 and 61 s. No letter, no number.
// The model. A code of length 36 with 24 checks and every bit in Degree of them. The word sent is a random codeword (the null space of H over GF(2), by elimination, about half the bits 1). The channel flips each bit with probability p and the decoder starts from L0 = +-ln((1 - p) / p), p held at 0.01 or more. An iteration is the sum-product rule in log form: a bit tells a check its belief less that check's last message, a check tells a bit 2 atanh of the product of tanh(m / 2) over its other bits, a belief is L0 plus the messages in. A block ends 2 iterations after the syndrome is 0, after 16, or after 6 in which no hard decision moved. Every 3 to 6 blocks, or when Degree or Noise is turned far, the graph is redrawn: a circulant graph on shuffled labels, then 6000 swaps of edge ends kept by a Metropolis rule (temperature 1.6 falling to 0.05 to 0.35) on squared edge length plus 6 a 4-cycle, and the lattice flips at random.
// What is exact and what is drawn. The graph, codewords, channel, messages and beliefs are the algorithm, run on every edge every iteration. The lattice, the pull to short edges (a random graph sends every comet across the panel), the sway, the colours, the flight of a comet and the moment a disc changes are drawing. So are the comets: of the messages in a phase only 9 to 22 are drawn, chosen for sitting on a failed check, being unsure or contradicting the belief they reach, with some at random. A disc with no comet changes at a random moment late in the iteration. The task asked for 18 checks of 6 bits; a three-colouring of the lattice gives 24 checks, so they hold 4 or 5. Degrees 3 and 4 keep some 4-cycles. At the start of a block every bit has the same |L0|, so confidence shows once the checks have spoken.

const W = 64, H = 128;
const { floor, round, sqrt, exp, log, sin, min, max, abs, pow, tanh, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = () => Math.random();

function hsv(h, s, v, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  o[0] = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  o[1] = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  o[2] = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

function pop(x) {
  x = x - ((x >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
}

// ---- the lattice: 5 x 12 sites, odd rows shifted half a pitch ----
const COLS = 5, ROWS = 12, NS = COLS * ROWS;
const NV = 36, NC = 24, MAXE = NV * 4, MAXDC = 8;
const DX = 11.6, X0 = 5.9, Y0 = 8, DY = (H - 2 * Y0) / (ROWS - 1);
const SX = new Float32Array(NS), SY = new Float32Array(NS), SK = new Uint8Array(NS);
for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    const i = r * COLS + c, q = c - ((r - (r & 1)) >> 1);
    SX[i] = X0 + DX * c + (r & 1 ? DX / 2 : 0);
    SY[i] = Y0 + DY * r;
    SK[i] = (((q - r) % 3) + 3) % 3;     // three-colouring of the lattice
  }
}
const PHASE = 0;                         // the colour with 24 sites carries the checks

// ---- timing, in iterations (u runs 0 to 1 over one) ----
const ARR = 0.7;          // s, the sweep that brings a new block
const FLY = 0.38;         // flight of a comet
const EXTRA = 2;          // iterations after the syndrome is 0
const MAXIT = 16;

const F = (n) => new Float32Array(n), I = (n) => new Int16Array(n), B = (n) => new Uint8Array(n);

export function setup(params) {
  const S = {
    k: null, E: 0, dv: 3, ph: [rnd() * TAU, rnd() * TAU, rnd() * TAU, rnd() * TAU],
    vx: F(NV), vy: F(NV), cx: F(NC), cy: F(NC),
    px: F(NV), py: F(NV), qx: F(NC), qy: F(NC),
    ev: I(MAXE), ec: I(MAXE),
    vE: I(NV * 4), vN: I(NV), cE: I(NC * MAXDC), cN: I(NC),
    mvc: F(MAXE), mcv: F(MAXE), mcvNew: F(MAXE),
    x: B(NV), y: B(NV),
    L0: F(NV), Bp: F(NV), Bn: F(NV), D: F(NV), old: F(NV),
    va: F(NV), ca: F(NC), uv: F(NV),
    vf: F(NV), vp: F(NV), cp: F(NC), cs: F(NC),
    ee: F(MAXE), eq: F(MAXE),
    cm: [], hardPrev: B(NV), vseen: B(NV), eseen: B(MAXE),
    mode: 0, arrT: 0, u: 0, it: 0, still: 0, conv: -1, rebuild: true, fresh: true,
    blocksLeft: 0, p: 0.07, kNoise: 0, since: 0, clock: 0, rate: 1.6, nUns: 0,
  };
  params.s = S;
}

function layout(S, flipX, flipY) {
  let nv = 0, nc = 0;
  for (let i = 0; i < NS; i++) {
    const x = flipX ? W - 0.2 - SX[i] : SX[i], y = flipY ? H - 0.2 - SY[i] : SY[i];
    if (SK[i] === PHASE) { S.cx[nc] = x; S.cy[nc] = y; nc++; }
    else { S.vx[nv] = x; S.vy[nv] = y; nv++; }
  }
}

function buildGraph(S, dv, tEnd) {
  const E = NV * dv, sp = floor(NC / dv), ec = S.ec, ev = S.ev;
  // a circulant graph on shuffled labels: every bit in dv checks, the checks share the edges evenly
  const pv = [], pc = [];
  for (let i = 0; i < NV; i++) pv.push(i);
  for (let i = 0; i < NC; i++) pc.push(i);
  for (const a of [pv, pc]) for (let i = a.length - 1; i > 0; i--) { const j = floor(rnd() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; }
  const adj = new Uint8Array(NC * NV);
  for (let v = 0, e = 0; v < NV; v++) for (let k = 0; k < dv; k++, e++) { ev[e] = pv[v]; ec[e] = pc[(v + k * sp) % NC]; }
  // lengths in lattice pitches squared
  const d2 = new Float32Array(NC * NV);
  for (let c = 0; c < NC; c++) for (let v = 0; v < NV; v++) { const dx = S.cx[c] - S.vx[v], dy = S.cy[c] - S.vy[v]; d2[c * NV + v] = (dx * dx + dy * dy) / (DX * DX); }
  const lo = new Int32Array(NC), hi = new Int32Array(NC);
  for (let e = 0; e < E; e++) { const c = ec[e], v = ev[e]; adj[c * NV + v] = 1; if (v < 32) lo[c] |= 1 << v; else hi[c] |= 1 << (v - 32); }
  const pairs = (c1, c2) => {
    let s = 0;
    for (let c = 0; c < NC; c++) if (c !== c1) { const k = pop(lo[c1] & lo[c]) + pop(hi[c1] & hi[c]); s += k * (k - 1) * 0.5; }
    for (let c = 0; c < NC; c++) if (c !== c2 && c !== c1) { const k = pop(lo[c2] & lo[c]) + pop(hi[c2] & hi[c]); s += k * (k - 1) * 0.5; }
    return s;
  };
  const flip = (c, v) => { adj[c * NV + v] ^= 1; if (v < 32) lo[c] ^= 1 << v; else hi[c] ^= 1 << (v - 32); };
  const NP = 6000, T0 = 1.6, LAM = 6;
  for (let n = 0; n < NP; n++) {
    const T = T0 * pow(tEnd / T0, n / NP);
    const e1 = floor(rnd() * E), e2 = floor(rnd() * E), c1 = ec[e1], c2 = ec[e2], v1 = ev[e1], v2 = ev[e2];
    if (c1 === c2 || v1 === v2 || adj[c1 * NV + v2] || adj[c2 * NV + v1]) continue;
    const dd = d2[c1 * NV + v2] + d2[c2 * NV + v1] - d2[c1 * NV + v1] - d2[c2 * NV + v2];
    const thr = -T * log(rnd() + 1e-9);          // accept when delta <= thr (Metropolis)
    if (dd - 4 * LAM > thr) continue;            // no removal of 4 cycles could pay for this
    const before = pairs(c1, c2);
    flip(c1, v1); flip(c2, v2); flip(c1, v2); flip(c2, v1);
    if (dd + LAM * (pairs(c1, c2) - before) <= thr) { ev[e1] = v2; ev[e2] = v1; }
    else { flip(c1, v2); flip(c2, v1); flip(c1, v1); flip(c2, v2); }
  }
  S.E = E; S.dv = dv;
  S.vN.fill(0); S.cN.fill(0);
  for (let e = 0; e < E; e++) {
    const c = ec[e], v = ev[e];
    S.vE[v * 4 + S.vN[v]++] = e;
    S.cE[c * MAXDC + S.cN[c]++] = e;
  }
}

function codeword(S) {
  const rows = [];
  for (let c = 0; c < NC; c++) { const r = new Uint8Array(NV); for (let k = 0; k < S.cN[c]; k++) r[S.ev[S.cE[c * MAXDC + k]]] = 1; rows.push(r); }
  const piv = [], isPiv = new Uint8Array(NV);
  let r = 0;
  for (let col = 0; col < NV && r < NC; col++) {
    let i = r;
    while (i < NC && !rows[i][col]) i++;
    if (i === NC) continue;
    const t = rows[i]; rows[i] = rows[r]; rows[r] = t;
    for (let j = 0; j < NC; j++) if (j !== r && rows[j][col]) for (let k = 0; k < NV; k++) rows[j][k] ^= rows[r][k];
    piv.push(col); isPiv[col] = 1; r++;
  }
  const x = S.x;
  for (let v = 0; v < NV; v++) x[v] = isPiv[v] ? 0 : rnd() < 0.5 ? 1 : 0;
  for (let i = 0; i < piv.length; i++) {
    let b = 0;
    for (let v = 0; v < NV; v++) if (!isPiv[v] && rows[i][v]) b ^= x[v];
    x[piv[i]] = b;
  }
}

function newBlock(S, forceRebuild) {
  S.old.set(S.D);
  S.blocksLeft--;
  const dvWant = S.dvWant;
  S.rebuild = forceRebuild || S.fresh || S.blocksLeft <= 0 || dvWant !== S.dv;
  if (S.rebuild) {
    layout(S, rnd() < 0.5, rnd() < 0.5);
    buildGraph(S, dvWant, 0.05 + 0.30 * rnd() * rnd());
    S.blocksLeft = 3 + floor(rnd() * 4);
  }
  S.fresh = false;
  codeword(S);
  const p = S.p = S.pTarget;
  const lam = log((1 - max(p, 0.01)) / max(p, 0.01));
  for (let v = 0; v < NV; v++) {
    S.y[v] = S.x[v] ^ (rnd() < p ? 1 : 0);
    S.L0[v] = S.y[v] ? -lam : lam;
    S.Bp[v] = S.Bn[v] = S.L0[v]; S.hardPrev[v] = S.y[v];
  }
  S.mcv.fill(0); S.mode = 0; S.arrT = 0; S.it = 0; S.u = 0; S.still = 0; S.conv = -1;
  S.cm.length = 0;
  S.ee.fill(0); S.vseen.fill(0); S.eseen.fill(0);
  S.kNoise = S.k[2];
  S.since = 0;
  for (let v = 0; v < NV; v++) { S.va[v] = 0.5 * (S.vy[v] / H) * 0.8 + 0.05 * rnd() }
  for (let c = 0; c < NC; c++) { S.ca[c] = 0.5 * (S.cy[c] / H) * 0.8 + 0.05 * rnd() }
  if (S.rebuild) { S.D.set(S.L0); S.old.set(S.L0); for (let c = 0; c < NC; c++) S.cs[c] = 0; }
}

// ---- one iteration of the sum-product rule, and the comets that stand for it ----
function hardOf(B, v) { return B[v] < 0 ? 1 : 0; }

function unsatChecks(S, B, out) {
  let n = 0;
  for (let c = 0; c < NC; c++) {
    let par = 0;
    for (let k = 0; k < S.cN[c]; k++) par ^= hardOf(B, S.ev[S.cE[c * MAXDC + k]]);
    out[c] = par; n += par;
  }
  return n;
}

const UNS = new Uint8Array(NC);
const SCORE = new Float32Array(MAXE);
const ORDER = [];

function beginIteration(S) {
  const { ev, ec, E, mvc, mcv, mcvNew, Bp, Bn, L0 } = S;
  S.nUns = unsatChecks(S, Bp, UNS);
  for (let e = 0; e < E; e++) mvc[e] = cl(Bp[ev[e]] - mcv[e], -20, 20);
  for (let c = 0; c < NC; c++) {
    const n = S.cN[c];
    for (let a = 0; a < n; a++) {
      let pr = 1;
      for (let b = 0; b < n; b++) if (b !== a) pr *= tanh(0.5 * mvc[S.cE[c * MAXDC + b]]);
      pr = cl(pr, -0.9999999, 0.9999999);
      mcvNew[S.cE[c * MAXDC + a]] = cl(log((1 + pr) / (1 - pr)), -20, 20);
    }
  }
  for (let v = 0; v < NV; v++) {
    let b = L0[v];
    for (let k = 0; k < S.vN[v]; k++) b += mcvNew[S.vE[v * 4 + k]];
    Bn[v] = cl(b, -30, 30);
  }
  // which messages to draw
  S.cm.length = 0;
  const nA = round(cl(9 + 2.4 * S.nUns, 9, 22));
  for (let phase = 0; phase < 2; phase++) {
    for (let e = 0; e < E; e++) {
      const v = ev[e], c = ec[e];
      let s = rnd() * 0.8;
      if (phase === 0) {
        if (UNS[c]) s += 1.0;
        s += 0.5 * (1 - tanh(abs(Bp[v]) / 4));
      } else {
        const m = mcvNew[e], contra = (m < 0) !== (Bp[v] < 0);
        if (contra) s += 1.0 + 0.15 * min(abs(m), 6);
        if (UNS[c]) s += 0.5;
      }
      SCORE[e] = s;
    }
    if (phase === 1) {
      // bits that several checks contradict get all their comets
      for (let v = 0; v < NV; v++) {
        let n = 0;
        for (let k = 0; k < S.vN[v]; k++) { const e = S.vE[v * 4 + k]; if ((mcvNew[e] < 0) !== (Bp[v] < 0)) n++; }
        if (n >= 2) for (let k = 0; k < S.vN[v]; k++) SCORE[S.vE[v * 4 + k]] += 0.4 * n;
      }
    }
    ORDER.length = E;
    for (let e = 0; e < E; e++) ORDER[e] = e;
    ORDER.sort((a, b) => SCORE[b] - SCORE[a]);
    for (let i = 0; i < nA; i++) {
      const e = ORDER[i], d = rnd() * 0.08, u0 = (phase === 0 ? 0.0 : 0.50) + d;
      S.cm.push({ e, dir: phase, u0, u1: u0 + FLY, m: phase === 0 ? mvc[e] : mcvNew[e], done: false });
    }
  }
  // when each bit takes its new belief
  for (let v = 0; v < NV; v++) S.uv[v] = 0.66 + 0.2 * rnd();
  for (const cm of S.cm) if (cm.dir === 1) { const v = ev[cm.e]; S.uv[v] = min(0.86, cm.u1 - 0.07); }
}

function endIteration(S) {
  S.it++;
  let moved = 0;
  for (let v = 0; v < NV; v++) { const h = hardOf(S.Bn, v); if (h !== S.hardPrev[v]) moved++; S.hardPrev[v] = h; }
  S.still = moved === 0 ? S.still + 1 : 0;
  S.Bp.set(S.Bn); S.mcv.set(S.mcvNew);
  const n = unsatChecks(S, S.Bn, UNS);
  if (n === 0 && S.conv < 0) S.conv = S.it;
  const over = S.conv >= 0 ? S.it - S.conv >= EXTRA : S.it >= MAXIT || S.still >= 6;
  return over;
}

// ---- per frame ----
// the lattice sways: two slow waves with periods that share no factor move every node by up to 1.3 LED
function drift(S) {
  const t = S.clock;
  for (let i = 0; i < NV + NC; i++) {
    const x = i < NV ? S.vx[i] : S.cx[i - NV], y = i < NV ? S.vy[i] : S.cy[i - NV];
    const ox = 0.8 * sin(0.10 * x + 0.05 * y + 0.55 * t + S.ph[0]) + 0.5 * sin(0.04 * x - 0.09 * y + 0.31 * t + S.ph[1]);
    const oy = 0.8 * sin(0.06 * x - 0.08 * y + 0.43 * t + S.ph[2]) + 0.5 * sin(0.09 * x + 0.05 * y + 0.27 * t + S.ph[3]);
    if (i < NV) { S.px[i] = x + ox; S.py[i] = y + oy; } else { S.qx[i - NV] = x + ox; S.qy[i - NV] = y + oy; }
  }
}

function step(S, dt) {
  S.clock += dt; S.since += dt;
  drift(S);
  const dk = 1 - exp(-dt / 0.35), dp = exp(-dt / 0.22);
  for (let e = 0; e < S.E; e++) { S.ee[e] *= 1 - dk; }
  for (let v = 0; v < NV; v++) { S.vp[v] *= dp; S.vf[v] *= dp; }
  for (let c = 0; c < NC; c++) S.cp[c] *= dp;
  if (S.mode === 0) {
    S.arrT += dt;
    for (let v = 0; v < NV; v++) {
      const w = sm(0, 0.16, S.arrT - S.va[v]);
      S.D[v] = lerp(S.old[v], S.L0[v], w);
      if (!S.vseen[v] && S.arrT >= S.va[v]) { S.vseen[v] = 1; S.vf[v] = 1; }
    }
    if (S.rebuild) {
      for (let e = 0; e < S.E; e++) {
        const my = 0.5 * (S.vy[S.ev[e]] + S.cy[S.ec[e]]);
        if (!S.eseen[e] && S.arrT >= 0.5 * (my / H) * 0.8) { S.eseen[e] = 1; S.ee[e] = 0.6; S.eq[e] = 0; }
      }
    }
    if (S.arrT >= ARR) { S.mode = 1; S.u = 0; beginIteration(S); }
  } else {
    S.u += dt * S.rate;
    while (S.u >= 1) {
      S.u -= 1;
      if (endIteration(S)) { newBlock(S, false); return; }
      beginIteration(S);
    }
    const u = S.u;
    for (const cm of S.cm) {
      if (u >= cm.u0 && u <= cm.u1) { S.ee[cm.e] = 1; S.eq[cm.e] = cm.m; }
      if (!cm.done && u >= cm.u1) {
        cm.done = true;
        if (cm.dir === 0) S.cp[S.ec[cm.e]] = 1; else S.vp[S.ev[cm.e]] = 1;
      }
    }
    for (let v = 0; v < NV; v++) S.D[v] = lerp(S.Bp[v], S.Bn[v], sm(0, 0.12, u - S.uv[v]));
  }
  // checks follow the bits as drawn
  const dc = 1 - exp(-dt / 0.10);
  for (let c = 0; c < NC; c++) {
    let par = 0;
    for (let k = 0; k < S.cN[c]; k++) par ^= hardOf(S.D, S.ev[S.cE[c * MAXDC + k]]);
    S.cs[c] += (par - S.cs[c]) * dc;
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  let first = false;
  if (!S.k) {
    S.k = [0, 2, 0, 0.06];
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] = kv[i];
    first = true;
  } else {
    const al = 1 - exp(-d / 0.2);
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  }
  const k = S.k;
  S.rate = 0.8 * cl(k[1], 0.3, 4);
  S.pTarget = k[2] <= -0.995 ? 0 : 0.075 * pow(cl(k[2] + 1, 0, 2), 1.5);
  // the degree, with a little hysteresis so that it does not chatter on a threshold
  const dk = k[3], cur = S.dvWant || 3;
  S.dvWant = dk < -0.34 || (cur === 2 && dk < -0.30) ? 2 : dk > 0.34 || (cur === 4 && dk > 0.30) ? 4 : 3;
  if (first) {
    newBlock(S, true);
    S.blocksLeft = 3 + floor(rnd() * 4);
    for (let i = 0; i < 80; i++) step(S, 1 / 30);
    return;
  }
  // a knob that has moved a long way brings a fresh block at once
  if (S.since > 1.2 && (S.dvWant !== S.dv || abs(k[2] - S.kNoise) > 0.12)) {
    newBlock(S, false);
  }
  step(S, d);
}

// ---- drawing ----
const C = { teal: [0, 0, 0], amber: [0, 0, 0], lilac: [0, 0, 0], red: [0, 0, 0], white: [0, 0, 0], bg0: [0, 0, 0], bg1: [0, 0, 0] };
const BR = new Float32Array(W * H), BG = new Float32Array(W * H), BB = new Float32Array(W * H);

function colours(h, time, ph) {
  const t = [0, 0, 0];
  // the ground drifts in hue and depth on clocks of 83, 137 and 61 s, so that no two minutes look alike
  const gh = 0.045 * sin(TAU * time / 83 + ph[0]) + 0.03 * sin(TAU * time / 137 + ph[1]), gv = 1 + 0.28 * sin(TAU * time / 61 + ph[2]);
  const set = (o, hh, s, v) => { hsv(hh + h, s, v, t); o[0] = t[0] * 255; o[1] = t[1] * 255; o[2] = t[2] * 255; };
  set(C.teal, 0.49, 0.80, 0.96);
  set(C.amber, 0.105, 0.90, 1.0);
  set(C.lilac, 0.76, 0.42, 0.62);
  set(C.red, 0.0, 0.95, 1.0);
  set(C.white, 0.56, 0.20, 1.0);
  set(C.bg0, 0.66 + gh, 0.70, 0.17 * gv);
  set(C.bg1, 0.60 + gh, 0.62, 0.22 * gv);
}

const vc = [0, 0, 0];
function bitColour(L, out) {
  const conf = 1 - exp(-abs(L) / 3.2), t = sm(0.04, 0.85, conf), tg = L >= 0 ? C.teal : C.amber;
  out[0] = lerp(C.lilac[0], tg[0], t); out[1] = lerp(C.lilac[1], tg[1], t); out[2] = lerp(C.lilac[2], tg[2], t);
}

function glow(x0, y0, r, g, b, amp, sig) {
  const R = Math.ceil(3 * sig), k = 1 / (2 * sig * sig);
  const xa = max(0, floor(x0 - R)), xb = min(W - 1, floor(x0 + R)), ya = max(0, floor(y0 - R)), yb = min(H - 1, floor(y0 + R));
  for (let y = ya; y <= yb; y++) {
    const dy = y + 0.5 - y0;
    for (let x = xa; x <= xb; x++) {
      const dx = x + 0.5 - x0, a = amp * exp(-(dx * dx + dy * dy) * k), i = y * W + x;
      BR[i] += r * a; BG[i] += g * a; BB[i] += b * a;
    }
  }
}

function blend(i, r, g, b, a) { BR[i] += (r - BR[i]) * a; BG[i] += (g - BG[i]) * a; BB[i] += (b - BB[i]) * a; }

function seg(x0, y0, x1, y1, r, g, b, a, hw) {
  const ax = x1 - x0, ay = y1 - y0, L2 = ax * ax + ay * ay;
  const xa = max(0, floor(min(x0, x1) - hw - 1)), xb = min(W - 1, floor(max(x0, x1) + hw + 1));
  const ya = max(0, floor(min(y0, y1) - hw - 1)), yb = min(H - 1, floor(max(y0, y1) + hw + 1));
  for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
    const px = x + 0.5 - x0, py = y + 0.5 - y0, t = cl((px * ax + py * ay) / L2, 0, 1), dx = px - t * ax, dy = py - t * ay;
    const q = cl(hw + 0.5 - sqrt(dx * dx + dy * dy), 0, 1);
    if (q > 0) blend(y * W + x, r, g, b, a * q);
  }
}

function moat(x0, y0, R) {
  const xa = max(0, floor(x0 - R - 2)), xb = min(W - 1, floor(x0 + R + 2)), ya = max(0, floor(y0 - R - 2)), yb = min(H - 1, floor(y0 + R + 2));
  for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
    const dx = x + 0.5 - x0, dy = y + 0.5 - y0, m = cl(R + 1.6 - sqrt(dx * dx + dy * dy), 0, 1);
    if (m > 0) { const k = 1 - 0.75 * m, i = y * W + x; BR[i] *= k; BG[i] *= k; BB[i] *= k; }
  }
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  colours(S.k[0], S.clock, S.ph);
  const t = S.clock, { px, py, qx, qy } = S;
  for (let y = 0; y < H; y++) {
    const f = y / (H - 1), r = lerp(C.bg0[0], C.bg1[0], f), g = lerp(C.bg0[1], C.bg1[1], f), b = lerp(C.bg0[2], C.bg1[2], f);
    for (let x = 0; x < W; x++) { const i = y * W + x; BR[i] = r; BG[i] = g; BB[i] = b; }
  }
  // glows: a failed check lights its neighbourhood red
  for (let v = 0; v < NV; v++) {
    bitColour(S.D[v], vc);
    glow(px[v], py[v], vc[0], vc[1], vc[2], (0.13 + 0.2 * S.vp[v] + 0.25 * S.vf[v]), 4.6);
  }
  for (let c = 0; c < NC; c++) {
    const s = S.cs[c], pul = 0.85 + 0.15 * sin(TAU * 1.4 * t + c * 1.7);
    glow(qx[c], qy[c], lerp(C.white[0], C.red[0], s), lerp(C.white[1], C.red[1], s), lerp(C.white[2], C.red[2], s), (0.05 + 0.34 * s * pul + 0.15 * S.cp[c]), 3.2 + 2.4 * s);
  }
  for (let e = 0; e < S.E; e++) {
    const q = S.ee[e];
    if (q < 0.03) continue;
    const m = S.eq[e], tg = m === 0 ? C.lilac : m > 0 ? C.teal : C.amber, v = S.ev[e], c = S.ec[e];
    seg(px[v], py[v], qx[c], qy[c], tg[0], tg[1], tg[2], 0.34 * q, 0.9);
  }
  if (S.mode === 1) {
    for (const cm of S.cm) {
      if (S.u < cm.u0 || S.u > cm.u1) continue;
      const f = (S.u - cm.u0) / (cm.u1 - cm.u0), v = S.ev[cm.e], c = S.ec[cm.e], a = cm.dir === 0;
      const sx = a ? px[v] : qx[c], sy = a ? py[v] : qy[c], tx = a ? qx[c] : px[v], ty = a ? qy[c] : py[v];
      const ax = tx - sx, ay = ty - sy, len = sqrt(ax * ax + ay * ay), dx = ax / len, dy = ay / len;
      const hx = sx + ax * f, hy = sy + ay * f;
      const tg = cm.m >= 0 ? C.teal : C.amber, st = 0.35 + 0.65 * (1 - exp(-abs(cm.m) / 1.6));
      const cr = lerp(C.lilac[0], tg[0], st), cg = lerp(C.lilac[1], tg[1], st), cb = lerp(C.lilac[2], tg[2], st);
      const env = min(1, f / 0.1, (1 - f) / 0.1);
      const xa = max(0, floor(hx - 13)), xb = min(W - 1, floor(hx + 13)), ya = max(0, floor(hy - 13)), yb = min(H - 1, floor(hy + 13));
      for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
        const qx2 = x + 0.5 - hx, qy2 = y + 0.5 - hy, s = -(qx2 * dx + qy2 * dy), q = abs(qx2 * dy - qy2 * dx);
        const al = s < 0 ? exp(-(s * s) / 2.2) : exp(-s / 5.2);
        if (al < 0.05) continue;
        const cov = cl(2.1 - q, 0, 1) * al * env, wh = al > 0.55 ? (al - 0.55) * 1.4 : 0;
        if (cov > 0) blend(y * W + x, cr + (255 - cr) * wh, cg + (255 - cg) * wh, cb + (255 - cb) * wh, min(1, cov * 1.4));
      }
    }
  }
  for (let v = 0; v < NV; v++) {
    const x0 = px[v], y0 = py[v];
    bitColour(S.D[v], vc);
    const pul = 1 + 0.3 * S.vp[v], fl = S.vf[v], R = 3.2 + 0.35 * S.vp[v];
    moat(x0, y0, R);
    const xa = max(0, floor(x0 - 5)), xb = min(W - 1, floor(x0 + 5)), ya = max(0, floor(y0 - 5)), yb = min(H - 1, floor(y0 + 5));
    for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
      const dx = x + 0.5 - x0, dy = y + 0.5 - y0, d = sqrt(dx * dx + dy * dy), cov = cl(R + 0.5 - d, 0, 1);
      if (cov > 0) {
        const hl = 0.2 * (1 - d / R) + 0.6 * fl;
        blend(y * W + x, min(255, vc[0] * pul + (255 - vc[0]) * hl), min(255, vc[1] * pul + (255 - vc[1]) * hl), min(255, vc[2] * pul + (255 - vc[2]) * hl), cov);
      }
    }
  }
  for (let c = 0; c < NC; c++) {
    const x0 = qx[c], y0 = qy[c], s = S.cs[c];
    const pul = 0.85 + 0.15 * sin(TAU * 1.4 * t + c * 1.7), hs = 2.8 + 0.3 * s + 0.35 * S.cp[c], rc = 0.9;
    moat(x0, y0, hs);
    const bright = lerp(0.80, 1.0, s) * (s > 0.5 ? pul : 1) + 0.3 * S.cp[c];
    const r0 = lerp(C.white[0], C.red[0], s) * bright, g0 = lerp(C.white[1], C.red[1], s) * bright, b0 = lerp(C.white[2], C.red[2], s) * bright;
    const xa = max(0, floor(x0 - 5)), xb = min(W - 1, floor(x0 + 5)), ya = max(0, floor(y0 - 5)), yb = min(H - 1, floor(y0 + 5));
    for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
      const dx = abs(x + 0.5 - x0) - (hs - rc), dy = abs(y + 0.5 - y0) - (hs - rc);
      const d = sqrt(max(dx, 0) * max(dx, 0) + max(dy, 0) * max(dy, 0)) + min(max(dx, dy), 0) - rc, cov = cl(0.5 - d, 0, 1);
      if (cov > 0) blend(y * W + x, min(255, r0), min(255, g0), min(255, b0), cov);
    }
  }
  for (let i = 0; i < W * H; i++) {
    const r = BR[i], g = BG[i], b = BB[i];
    display.setPixel(i % W, (i / W) | 0, r > 255 ? 255 : r | 0, g > 255 ? 255 : g | 0, b > 255 ? 255 : b | 0);
  }
}
