// ===== Patternflow pattern =====
// Title:   Dazzle Plates
// Family:  dazzle
// Idea:    The panel is cut by a binary space partition into convex plates, each filled with bold parallel stripes of its own angle, width and pair of colours, and the cuts glide one way while the stripes inside each plate flow another, so the cuts and the stripes seem to travel in different directions.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: dazzle camouflage (Norman Wilkinson, 1917, year from memory); binary space partitioning (Fuchs, Kedem and Naylor, 1980, year from memory); the aperture problem of motion (Hans Wallach, 1935, year from memory); the drawing original, pattern round 334
// Round:   334
// ===============================
// @matrix 64x128
// @knobs Rake=-1..1, Plates=1..4, Offset=-1..1, Taper=0..1
//
// Knob 1: Rake. How far the stripes of neighbouring plates turn away from each other. At -1 every plate carries one stripe angle and one width, so the picture is a single striped sheet cut by lines and told apart only by colour and by where the stripes stand. At 0, the opening, the two sides of a cut turn up to 70 degrees apart and their stripe widths differ by up to a fifth either way; at 1 up to 140 degrees and nearly half either way, and every plate is its own.
// Knob 2: Plates. How many times the panel is cut, from 1, two big plates, to 4, sixteen small ones; the opening 2 is four. The count is not a whole number. A cut a little deeper than the whole ones opens as a thin plate sliding in from the edge of the plate it splits, and the depth breathes by a third of a cut every 40 seconds, so some cut is always part way to being made or unmade.
// Knob 3: Offset. How far the flow of the stripes is turned from the way the cut beside them slides: 0 degrees at -1, a right angle at 0, the opening, and 180 at 1. The stripes themselves turn half as far, 45 degrees either way. A stripe shows only the part of its flow that is across it, so a plate whose stripes lie along its flow seems to stand still while the cut slides past, and one whose stripes lie across it runs fastest, which is the aperture problem drawn: the cuts and the stripes seem to go different ways.
// Knob 4: Taper. How much the stripes of a plate crowd toward one end, bending as they go, from a slight fan at 0 to stripes a sixth as wide at one end of the panel as at the other at 1; the opening, 0.06, is nearly straight. Each plate crowds toward its own end, so some fans open upward and some downward.
//
// The picture. Cream, ink, Prussian blue and vermilion. Each plate takes two of them as its stripe pair, the pair being fixed by the plate's place in the tree, so a plate keeps its colours while its shape changes. The edge of a plate is one LED soft, and so is the edge of a stripe.
//
// The cuts. Fifteen lines make the tree: one cuts the panel, two cut the halves, four the quarters and eight the eighths. Each line turns slowly and slides to and fro along its own normal inside the plate it cuts, at up to about 7 LED a second. A cut deeper than the Plates knob gives lies along the edge of its plate and cuts nothing; as the depth grows it slides in. The clocks are 102 counters of microseconds, each at a rate of its own, from 29 to 139 seconds a turn, with the stripe angle drifting a turn in 10 minutes, so the same plates never come back the same.
//
// The stripes. Every plate has its own angle (the shared drift, plus what Rake adds along the plate's path in the tree), width, share of each colour and flow. The flow runs along the cut beside the plate, turned by Offset, at up to about 6 LED a second, and the phase is a running sum of it, so a plate whose angle or width changes does not jump. Taper multiplies the phase by a factor that grows along the stripe, which narrows the stripes toward one end and bends them.
//
// The device twin, dazzle-plates.h, draws the same frames: the cut lines are found once a frame by clipping fifteen small polygons, a row is cut into spans by the lines before its LEDs are drawn, and the per-LED work is integer arithmetic and one table read, with the LEDs within half a LED of a cut tested one by one and mixed with the plate across.

const W = 64;
const H = 128;
const SEED = 0x2f6e2b1d;

// sine in Q14, 1024 steps a turn
const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);
// smoothstep 0..255 to 0..15
const SMOOTH = new Uint8Array(256);
for (let i = 0; i < 256; i++) SMOOTH[i] = ((i * i * (765 - 2 * i)) / 65025 >> 0) >> 4;

// the four tones, and the six pairs they make: [stripe, ground]
const CREAM = [244, 232, 200], INK = [8, 10, 20], BLUE = [10, 72, 134], RED = [232, 64, 28];
const PAIRS = [[CREAM, INK], [CREAM, BLUE], [CREAM, RED], [RED, INK], [RED, BLUE], [BLUE, INK]];
// every pair at every ramp step 0..255, packed r << 16 | g << 8 | b, through sixteen levels of smoothstep
const COLT = new Uint32Array(6 * 256);
for (let p = 0; p < 6; p++)
  for (let r = 0; r < 256; r++) {
    const w = SMOOTH[r], v = [0, 0, 0];
    for (let c = 0; c < 3; c++) v[c] = ((PAIRS[p][1][c] * (15 - w) + PAIRS[p][0][c] * w) / 15) | 0;
    COLT[p * 256 + r] = (v[0] << 16) | (v[1] << 8) | v[2];
  }

// which pair each of the sixteen leaves takes, chosen so that the leaves that stay when the tree is cut to 1, 2 or 3 levels differ
const PAIR = [1, 4, 2, 5, 0, 2, 3, 1, 3, 0, 4, 2, 4, 3, 0, 5];
// which end of its stripes each leaf narrows toward
const TS = [1, -1, -1, 1, 1, 1, -1, -1, -1, 1, 1, -1, 1, -1, -1, 1];
// level of each node (1..15) and the normal angle each cut starts at, 1024 to a turn
const LVL = [0, 0, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3];
const BASEN = [0, 132, 410, 150, 330, 40, 470, 215, 120, 380, 60, 300, 450, 190, 90, 350];
const WOB = 64;

const mix32 = (x) => {
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
};
// clocks: 1..15 cut angle, 17..31 cut position, 33..47 cut rake, 48..63 leaf width, 64..79 leaf share,
// 80..95 leaf stripe phase (a running sum of the flow, no rate of its own), 96 and 97 stripe angle, 98 its drift,
// 99 depth breath, 100 flow speed, 101 stripe width
const NCLK = 102;
const RATE = new Int32Array(NCLK);
RATE[96] = 53; RATE[97] = 83; RATE[98] = 7; RATE[99] = 107; RATE[100] = 59; RATE[101] = 31;
// each clock takes a rate (microsecond steps of a 32-bit turn) no other clock has
{
  const taken = new Uint8Array(512);
  for (const i of [96, 97, 98, 99, 100, 101]) taken[RATE[i]] = 1;
  for (let i = 1; i < 80; i++) {
    const r = mix32(Math.imul(i + 3, 0x7f4a7c15));
    let v = 0;
    if (i <= 15) v = 44 + (r % 66);
    else if (i >= 17 && i <= 31) v = 61 + (r % 90);
    else if (i >= 33 && i <= 47) v = 40 + (r % 56);
    else if (i >= 48 && i <= 63) v = 33 + (r % 50);
    else if (i >= 64) v = 43 + (r % 60);
    if (!v) continue;
    while (taken[v]) v++;
    taken[v] = 1;
    RATE[i] = v;
  }
}

function newState() {
  const st = {
    clk: new Uint32Array(NCLK), AN: new Int32Array(16),
    cx: new Int32Array(16), sx: new Int32Array(16), fQ: new Int32Array(16), Pq: new Int32Array(16),
    sh: new Int32Array(16), tq: new Int32Array(16), pQ: new Int32Array(16),
    A: new Int32Array(16), B: new Int32Array(16), C: new Int32Array(16),
    PX: new Float64Array(16 * 8), PY: new Float64Array(16 * 8), PN: new Int32Array(16),
    spread: 128, offA: 256, tauQ: 45, plates: 2, depth: 2, ready: false,
  };
  for (let i = 0; i < NCLK; i++) st.clk[i] = mix32(Math.imul(i + 1, 0x9e3779b1) ^ SEED);
  return st;
}

const clampf = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const rake = clampf(kv[0], -1, 1);
  const plates = clampf(kv[1], 1, 4);
  const off = clampf(kv[2], -1, 1);
  const taper = clampf(kv[3], 0, 1);
  st.spread = Math.floor((rake + 1) * 128);
  st.offA = Math.floor(256 + off * 256 + 0.5);
  st.tauQ = Math.floor(256 * (0.1 + 0.55 * taper) + 0.5);

  const us = Math.round(dt * 1e6);
  const clk = st.clk;
  for (let i = 0; i < NCLK; i++) clk[i] = (clk[i] + Math.imul(us, RATE[i])) >>> 0;

  // the depth of the cutting, breathing a third of a cut either way
  const depth = clampf(plates + (SIN[clk[99] >>> 22] * 0.35) / 16384, 0.55, 4);
  st.depth = depth;
  let lp = Math.floor(depth + 0.5) - 1;
  lp = lp < 0 ? 0 : lp > 3 ? 3 : lp;

  for (let n = 1; n < 16; n++) st.AN[n] = (BASEN[n] + ((WOB * SIN[clk[n] >>> 22]) >> 14)) & 1023;

  const gA = (60 + ((90 * SIN[clk[96] >>> 22]) >> 14) + ((50 * SIN[clk[97] >>> 22]) >> 14) + (clk[98] >>> 22)) & 1023;
  const pg = 22 - 2 * (depth - 1) + (3.5 * SIN[clk[101] >>> 22]) / 16384;
  const vs = 4 + (1.5 * SIN[clk[100] >>> 22]) / 16384;
  const spreadK = st.spread / 256;
  for (let l = 0; l < 16; l++) {
    let rs = 0;
    for (let L = 0; L < 4; L++) {
      const n = (16 + l) >> (4 - L);
      const r = SIN[clk[32 + n] >>> 22];
      rs += ((16 + l) >> (3 - L)) & 1 ? r : -r;
    }
    const t = (rs * st.spread) >> 8;
    const ang = (gA + ((t * 200) >> 14) + ((st.offA - 256) >> 1)) & 1023;
    st.cx[l] = SIN[(ang + 256) & 1023];
    st.sx[l] = SIN[ang];
    const P = pg * (1 + (0.45 * spreadK * SIN[clk[48 + l] >>> 22]) / 16384);
    st.Pq[l] = Math.floor(P * 256 + 0.5);
    st.fQ[l] = Math.floor(65536 / P + 0.5);
    st.sh[l] = 128 + ((SIN[clk[64 + l] >>> 22] * 60) >> 14);
    st.tq[l] = TS[l] * st.tauQ;
    // the flow: along the cut beside the plate, turned by Offset; only the part across the stripes shows
    const psi = (st.AN[(16 + l) >> (4 - lp)] + st.offA) & 1023;
    const across = SIN[(psi - ang + 256) & 1023];
    const v = ((vs + (0.8 * SIN[clk[64 + l] >>> 22]) / 16384) * across) / 16384;
    let inc = Math.floor((v / P) * 4294.967296 + 0.5);
    inc = inc < -2000000 ? -2000000 : inc > 2000000 ? 2000000 : inc;
    clk[80 + l] = (clk[80 + l] + Math.imul(us, inc)) >>> 0;
    st.pQ[l] = clk[80 + l] >>> 16;
  }
  st.ready = true;
}

// the part of polygon src on one side of the line, into dst
function clip(st, src, dst, nx, ny, m, sgn) {
  const PX = st.PX, PY = st.PY;
  const cnt = st.PN[src];
  let out = 0;
  for (let i = 0; i < cnt; i++) {
    const j = i + 1 === cnt ? 0 : i + 1;
    const xi = PX[src * 8 + i], yi = PY[src * 8 + i], xj = PX[src * 8 + j], yj = PY[src * 8 + j];
    const di = sgn * (m - (nx * xi + ny * yi));
    const dj = sgn * (m - (nx * xj + ny * yj));
    if (di >= 0) {
      PX[dst * 8 + out] = xi;
      PY[dst * 8 + out] = yi;
      out++;
    }
    if (di >= 0 !== dj >= 0) {
      const f = di / (di - dj);
      PX[dst * 8 + out] = xi + (xj - xi) * f;
      PY[dst * 8 + out] = yi + (yj - yi) * f;
      out++;
    }
  }
  st.PN[dst] = out;
}

// the fifteen cut lines for this frame, as integer line tests
function lines(st) {
  const depth = st.depth;
  const PX = st.PX, PY = st.PY;
  st.PN[1] = 4;
  PX[8] = -32; PY[8] = -64;
  PX[9] = 32; PY[9] = -64;
  PX[10] = 32; PY[10] = 64;
  PX[11] = -32; PY[11] = 64;
  for (let n = 1; n < 16; n++) {
    const a = st.AN[n];
    const nx = SIN[(a + 256) & 1023] / 16384, ny = SIN[a] / 16384;
    const cnt = st.PN[n];
    let m0 = 1e9, m1 = -1e9;
    for (let i = 0; i < cnt; i++) {
      const d = nx * PX[n * 8 + i] + ny * PY[n * 8 + i];
      if (d < m0) m0 = d;
      if (d > m1) m1 = d;
    }
    if (cnt < 3) m0 = m1 = 0;
    const fq = 0.5 + (0.28 * SIN[st.clk[16 + n] >>> 22]) / 16384;
    const al = clampf(depth - LVL[n], 0, 1);
    // an uncut plate has its positive side empty; the cut slides in from that edge
    const m = m0 + (1 - al * (1 - fq)) * (m1 - m0);
    const A = Math.floor(nx * 256 + 0.5), B = Math.floor(ny * 256 + 0.5);
    st.A[n] = A;
    st.B[n] = B;
    st.C[n] = Math.floor(m * 256 + 31.5 * A + 63.5 * B + 0.5);
    if (n < 8) {
      clip(st, n, 2 * n, nx, ny, m, 1);
      clip(st, n, 2 * n + 1, nx, ny, m, -1);
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  lines(st);
  const A = st.A, B = st.B, C = st.C, cx = st.cx, sx = st.sx, fQ = st.fQ, Pq = st.Pq, sh = st.sh, tq = st.tq, pQ = st.pQ;

  // one LED of leaf l: the colour packed as r << 16 | g << 8 | b
  const shade = (l, X, Y) => {
    const aq = (X * cx[l] + Y * sx[l]) >> 6;
    const bq = (Y * cx[l] - X * sx[l]) >> 6;
    const den = 256 + ((bq * tq[l]) >> 14);
    const u = (((((aq * fQ[l]) >> 8) * den) >> 8) + pQ[l]) & 0xffff;
    const tv = (u < 32768 ? u : 65535 - u) >> 7;
    let r = 128 + (((tv - sh[l]) * Pq[l]) >> 9);
    r = r < 0 ? 0 : r > 255 ? 255 : r;
    return COLT[(PAIR[l] << 8) | r];
  };

  for (let y = 0; y < H; y++) {
    const Y = y - 63;
    for (let x = 0; x < W; x++) {
      const X = x - 31;
      let n = 1, best = 128, bn = 0, bb = 0, bl = 0;
      for (let L = 0; L < 4; L++) {
        const s = A[n] * x + B[n] * y - C[n];
        const as = s < 0 ? -s : s;
        const bit = s > 0 ? 1 : 0;
        if (as < best) {
          best = as;
          bn = n;
          bb = bit;
          bl = L;
        }
        n = 2 * n + bit;
      }
      let col = shade(n - 16, X, Y);
      if (bn) {
        // within half an LED of a cut: mix in the plate on its other side
        let m = 2 * bn + (1 - bb);
        for (let L = bl + 1; L < 4; L++) m = 2 * m + (A[m] * x + B[m] * y - C[m] > 0 ? 1 : 0);
        const alt = shade(m - 16, X, Y);
        const wa = 128 - best, wo = 256 - wa;
        const r = ((col >> 16) * wo + (alt >> 16) * wa) >> 8;
        const g = (((col >> 8) & 255) * wo + ((alt >> 8) & 255) * wa) >> 8;
        const b = ((col & 255) * wo + (alt & 255) * wa) >> 8;
        col = (r << 16) | (g << 8) | b;
      }
      display.setPixel(x, y, col >> 16, (col >> 8) & 255, col & 255);
    }
  }
}
