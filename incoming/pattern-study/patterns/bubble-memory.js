// ===== Patternflow pattern =====
// Title:   Bubble Memory
// Family:  bubblememory
// Idea:    A close view of a magnetic bubble memory chip, where cyan bubbles in a garnet film step one gold permalloy period per turn of the in-plane field round vertical minor loops while a generator writes random bits across the major track and transfer gates swap them in and out, and lowering the bias lets the bubbles run out into strip domains that wander into a labyrinth while raising it makes them shrink and blink out.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Magnetic bubble memory (Andrew Bobeck, Bell Labs, 1967; chips sold through the 1970s, years from memory); the chip layout, the strip-domain walk and the drawing original, pattern round 337
// Round:   337
// ===============================
// @matrix 64x128
// @knobs Bias=-1..1, Track=0..3, Data=-1..1, Loops=3..12
//
// Knob 1: Bias. The field that keeps the bubbles round: below -0.35 they run out into strip domains that wander and pack into a labyrinth over the tracks (longest and densest at -1, and the data is lost), from -0.35 to 0.35 round bubbles step in their loops (0, the opening), and above 0.35 they shrink and collapse, so at 1 a bubble from the generator lives about two seconds.
// Knob 2: Track. The permalloy element: T-bars at 0 (the path dips into each stem), chevrons at 1 (a straight path), contiguous disks at 2, the opening (a chain of rings with the bubbles scalloping over their outer rims), Y-bars at 3 (a zigzag between the arms).
// Knob 3: Data. How full the loops are and how the bits go in: below -0.33 sparse single bits, a tenth to a third full, swapped in at random gates; up to 0.33 (0, the opening, about 0.57 full) bits written in four-turn blocks through every gate of a bank at once; above that long runs of bubbles and long gaps, 0.6 to 0.9 full, written serially into one loop at a time. What is written drifts denser and sparser by up to an eighth on clocks of 41 and 67 s.
// Knob 4: Loops. How many minor loops the chip holds, three to a bank under each major track: 3 tall loops at the opening, 4 to 6 in two banks, 7 to 9 in three, 10 to 12 in four short banks.
//
// The chip. A dark garnet film with a soft grain, gold permalloy elements every 8 LED along each track, cyan-white bubbles about 4 LED across with a soft rim. Each bank has a major track across its top, a copper generator pad at its left end that nucleates a bubble for every 1 bit, a striped detector at the right end where bubbles shrink away, and a copper gate between the major track and the top of each minor loop. The in-plane field turns 3.125 times a second; each quarter turn every bubble eases to the next pole, and the pole that holds the bubbles glows brighter, so the stepping reads.
//
// Strip domains. Below the working range a bubble may run out into a strip, and the film breaks into strips of its own accord at up to five a second wherever there is room: a chain of cells on a 2 LED grid whose head takes a random walk and steps only where no other domain lies within two cells, crawling (the tail follows) once it is as long as the bias allows. A strip that cannot move turns round and tries from its other end. Each lives 5 to 16 s and then shrinks away, so the labyrinth keeps rearranging; raising the bias pulls the strips back to nothing.
//
// The device twin, bubble-memory.h, draws the same frames: every number below is an integer or fixed point on tables built at load, the clocks count microseconds, and every random number is one 32-bit draw, so a .h that draws esp_random() where this draws Math.random() matches it frame for frame.

const W = 64;
const H = 128;
const N = W * H;
const QUARTER_US = 80000; // a quarter turn of the in-plane field
const SSTEP_US = 50000; // a step of the strip domains
const PRIME_US = 8000000; // run ahead before the first frame
const MAXSLOT = 128;
const MAXTRACK = 16;
const MAXGATE = 12;
const MAXS = 48; // strip domains at most
const MAXSEG = 48; // cells a strip at most
const GW = 32;
const GH = 64;
const RS = 384; // a strip's half width, Q8 LED

// directions of travel, and the left of travel (into a minor loop)
const DX = [1, 0, -1, 0];
const DY = [0, 1, 0, -1];
const LX = [0, 1, 0, -1];
const LY = [-1, 0, 1, 0];
const D8X = [1, 1, 0, -1, -1, -1, 0, 1];
const D8Y = [0, 1, 1, 1, 0, -1, -1, -1];
const DIR8 = [5, 6, 7, 4, 0, 0, 3, 2, 1]; // (dy + 1) * 3 + dx + 1 to a direction

// elements, 8 LED along the travel by 7 across (top row outside the loop, bottom row inside);
// a digit is the pole it belongs to, a letter the same pole drawn softer
const SPR = [
  ["........", "0022.33.", "0022.33.", ".11.....", ".11.....", ".bb.....", "........"], // T-bar and I-bar
  [".00.....", "..11....", "...22...", "....33..", "...22...", "..11....", ".00....."], // chevron
  ["..1122..", ".011223.", "00....33", "00....33", ".011223.", "..1122..", "........"], // contiguous disk
  [".....22.", "....22..", "000111..", "000111..", "....33..", ".....33.", "........"], // Y-bar
];
const GEN = ["........", ".gGGg...", "gGGGGg..", "gGGGGg..", ".gGGg...", "........", "........"];
const DET = ["........", "DDddDDdd", "DDddDDdd", "DDddDDdd", "DDddDDdd", "DDddDDdd", "........"];
// where a bubble sits under each of the four poles, (along, across) in 1/16 LED
const POLES = [
  [8, -24, 24, 24, 48, -24, 88, -24],
  [16, 0, 48, 0, 80, 0, 112, 0],
  [-8, -32, 24, -48, 56, -56, 88, -48],
  [16, -8, 56, -8, 88, -40, 88, 24],
];

// square roots: SQ[i] = 64 sqrt(i), the distance in Q8 LED for 16 d^2
const SQ = new Int32Array(1024);
{
  let r = 0;
  for (let i = 0; i < 1024; i++) {
    while ((r + 1) * (r + 1) <= i * 4096) r++;
    SQ[i] = r;
  }
}
// a strip cell: a soft disc of half width RS round the middle of a 2 x 2 cell, 6 x 6 LED
const STRIPE = new Uint8Array(36);
for (let j = 0; j < 6; j++)
  for (let a = 0; a < 6; a++) {
    const dx = (a - 2) * 16 - 8, dy = (j - 2) * 16 - 8;
    let v = ((RS + 128 - SQ[(dx * dx + dy * dy) >> 4]) * 213) >> 8;
    STRIPE[j * 6 + a] = v < 0 ? 0 : v > 255 ? 255 : v;
  }
// a domain's colour by its coverage: cyan at the rim, white-cyan in the core
const BR = new Uint8Array(256), BG = new Uint8Array(256), BB = new Uint8Array(256), BA = new Uint8Array(256);
for (let v = 0; v < 256; v++) {
  BR[v] = 20 + (((225 - 20) * v) >> 8);
  BG[v] = 175 + (((255 - 175) * v) >> 8);
  BB[v] = 215 + (((252 - 215) * v) >> 8);
  BA[v] = v < 128 ? v * 2 : 255;
}
// the film: value noise in two octaves, 8 and 3 LED, to 0..127
function hash(x, y) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) & 255;
}
function vnoise(x, y, c, o) {
  const gx = (x / c) | 0, gy = (y / c) | 0;
  const fx = (((x - gx * c) * 256) / c) | 0, fy = (((y - gy * c) * 256) / c) | 0;
  const a = hash(gx + o, gy), b = hash(gx + 1 + o, gy), cc = hash(gx + o, gy + 1), d = hash(gx + 1 + o, gy + 1);
  const t = a + (((b - a) * fx) >> 8), u = cc + (((d - cc) * fx) >> 8);
  return t + (((u - t) * fy) >> 8);
}
const TEX = new Uint8Array(N);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) TEX[y * W + x] = (vnoise(x, y, 8, 0) * 3 + vnoise(x, y, 3, 97)) >> 3;
// colours: garnet film by grain, then element classes 0..3 poles, 4 gate, 5 generator, 6 detector, 7 spare
const FILM = new Uint8Array(128 * 3);
for (let t = 0; t < 128; t++) {
  FILM[t * 3] = 60 + ((t * 30) >> 7);
  FILM[t * 3 + 1] = 10 + ((t * 10) >> 7);
  FILM[t * 3 + 2] = 26 + ((t * 18) >> 7);
}
const CLO = [150, 104, 30, 150, 104, 30, 150, 104, 30, 150, 104, 30, 160, 72, 34, 176, 80, 38, 150, 112, 44, 140, 62, 30];
const CHI = [235, 178, 64, 235, 178, 64, 235, 178, 64, 235, 178, 64, 255, 160, 96, 255, 224, 176, 150, 255, 236, 140, 62, 30];

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  const pal = new Uint8Array(256 * 3);
  pal.set(FILM);
  return {
    primed: false, type: -1, n: -1, nb: 0, map: new Uint8Array(N), dom: new Uint8Array(N), pal,
    ns: 0, ax: new Int16Array(MAXSLOT), ay: new Int16Array(MAXSLOT), dir: new Uint8Array(MAXSLOT),
    pos: new Int16Array(MAXSLOT * 10), bits: new Uint8Array(MAXSLOT), xfer: new Int16Array(MAXSLOT),
    nt: 0, tStart: new Int16Array(MAXTRACK), tLen: new Int16Array(MAXTRACK), tOpen: new Uint8Array(MAXTRACK),
    ng: 0, gTop: new Int16Array(MAXGATE), gMaj: new Int16Array(MAXGATE),
    bMaj: new Int16Array(4), bG0: new Int16Array(4), bGn: new Int16Array(4), burst: new Int16Array(4), sel: new Int16Array(4), prev: new Uint8Array(4),
    q: 0, qacc: 0, sacc: 0, gen: 0, fired: 0, det: 0, c1: 0x2545f491, c2: 0x9e3779b9, wob: 0,
    p16: 0, stay16: 0, mode: 0, ps16: 0, pc16: 0, lmax: 0, rq8: 475, s16: 0,
    son: new Uint8Array(MAXS), sst: new Int16Array(MAXS), slen: new Int16Array(MAXS), sfwd: new Uint8Array(MAXS),
    sdir: new Uint8Array(MAXS), stf: new Int16Array(MAXS), slife: new Int16Array(MAXS), sfirst: new Uint16Array(MAXS),
    scell: new Int16Array(MAXS * MAXSEG), occ: new Uint8Array(GW * GH), oseq: new Uint16Array(GW * GH),
  };
}

// knobs to the model, all integer
function derive(st, bq, dq) {
  const B1 = 21299, B2 = 44237; // bias -0.35 and 0.35
  const s16 = bq < B1 ? Math.floor(((B1 - bq) * 65536) / B1) : 0;
  const c16 = bq > B2 ? Math.floor(((bq - B2) * 65536) / (65536 - B2)) : 0;
  st.lmax = s16 ? 4 + ((s16 * 44) >> 16) : 0;
  st.ps16 = s16 ? 1500 + ((s16 * 18000) >> 16) : 0;
  const cc = ((c16 >> 1) * (c16 >> 1)) >> 14;
  st.pc16 = c16 ? 300 + ((cc * 2700) >> 16) : 0;
  st.s16 = s16;
  if (bq <= B1) st.rq8 = 620 - Math.floor((bq * 60) / B1);
  else if (bq <= B2) st.rq8 = 560 - Math.floor(((bq - B1) * 120) / (B2 - B1));
  else st.rq8 = 440 - Math.floor(((bq - B2) * 150) / (65536 - B2));
  st.mode = dq < 21846 ? 0 : dq < 43691 ? 1 : 2;
  if (st.mode === 0) st.p16 = 6554 + Math.floor((dq * 16384) / 21846);
  else if (st.mode === 1) st.p16 = 29491 + Math.floor(((dq - 21846) * 16384) / 21845);
  else st.p16 = 39322 + Math.floor(((dq - 43691) * 19661) / 21845);
  st.stay16 = st.mode === 2 ? 49152 + Math.floor(((dq - 43691) * 11141) / 21845) : 0;
}

function addSlot(st, x, y, d) {
  const s = st.ns++;
  st.ax[s] = x;
  st.ay[s] = y;
  st.dir[s] = d;
}

function stampSprite(st, spr, x, y, d) {
  for (let v = -3; v <= 3; v++) {
    const row = spr[v + 3];
    for (let u = 0; u < 8; u++) {
      const ch = row.charCodeAt(u);
      if (ch === 46) continue; // '.'
      let cls, lvl;
      if (ch >= 48 && ch <= 51) { cls = ch - 48; lvl = 15; }
      else if (ch >= 97 && ch <= 100) { cls = ch - 97; lvl = 9; }
      else if (ch === 71) { cls = 5; lvl = 15; }
      else if (ch === 103) { cls = 5; lvl = 9; }
      else if (ch === 68) { cls = 6; lvl = 15; }
      else { cls = 6; lvl = 9; }
      const px = x + u * DX[d] + v * LX[d], py = y + u * DY[d] + v * LY[d];
      if (px < 0 || px >= W || py < 0 || py >= H) continue;
      st.map[py * W + px] = 128 | (cls << 4) | lvl;
    }
  }
}

// the chip for one element shape and one number of minor loops
function build(st, type, n) {
  st.type = type;
  st.n = n;
  const nb = ((n + 2) / 3) | 0;
  st.nb = nb;
  st.map.set(TEX);
  st.ns = 0;
  st.nt = 0;
  st.ng = 0;
  for (let b = 0; b < nb; b++) {
    const yb = ((b * H) / nb) | 0, hb = ((((b + 1) * H) / nb) | 0) - yb;
    const cnt = ((n / nb) | 0) + (b < n % nb ? 1 : 0);
    const m = ((hb - 16) / 8) | 0;
    st.bMaj[b] = st.ns;
    st.tStart[st.nt] = st.ns;
    st.tOpen[st.nt] = 1;
    for (let k = 0; k < 8; k++) addSlot(st, 8 * k, yb + 3, 0);
    st.tLen[st.nt] = st.ns - st.tStart[st.nt];
    st.nt++;
    st.bG0[b] = st.ng;
    st.bGn[b] = cnt;
    for (let i = 0; i < cnt; i++) {
      const cx = (((2 * i + 1) * W) / (2 * cnt)) | 0, xl = cx - 4, xr = cx + 4, y0 = yb + 12;
      st.tStart[st.nt] = st.ns;
      st.tOpen[st.nt] = 0;
      for (let j = 0; j < m; j++) addSlot(st, xl, y0 + 8 * j, 1);
      addSlot(st, xl, y0 + 8 * m, 0);
      for (let j = 0; j < m; j++) addSlot(st, xr, y0 + 8 * m - 8 * j, 3);
      addSlot(st, xr, y0, 2);
      st.tLen[st.nt] = st.ns - st.tStart[st.nt];
      st.nt++;
      let k = cx >> 3;
      k = k < 1 ? 1 : k > 6 ? 6 : k;
      st.gTop[st.ng] = st.ns - 1;
      st.gMaj[st.ng] = st.bMaj[b] + k;
      st.ng++;
      // the gate's conductor, across the gap between the major track and the loop
      for (let y = yb + 7; y <= yb + 8; y++)
        for (let x = xl - 1; x <= xr + 1; x++) st.map[y * W + x] = 128 | (4 << 4) | (x === xl - 1 || x === xr + 1 ? 9 : 15);
    }
  }
  const P = POLES[type];
  for (let t = 0; t < st.nt; t++) {
    const s0 = st.tStart[t], L = st.tLen[t], open = st.tOpen[t];
    for (let k = 0; k < L; k++) {
      const s = s0 + k, d = st.dir[s], bx = st.ax[s] * 16 + 8, by = st.ay[s] * 16 + 8;
      for (let q = 0; q < 4; q++) {
        st.pos[s * 10 + q * 2] = bx + P[q * 2] * DX[d] + P[q * 2 + 1] * LX[d];
        st.pos[s * 10 + q * 2 + 1] = by + P[q * 2] * DY[d] + P[q * 2 + 1] * LY[d];
      }
      stampSprite(st, open && k === 0 ? GEN : open && k === L - 1 ? DET : SPR[type], st.ax[s], st.ay[s], d);
    }
    for (let k = 0; k < L; k++) {
      const s = s0 + k;
      if (open && k === L - 1) {
        const d = st.dir[s];
        st.pos[s * 10 + 8] = st.pos[s * 10] + 128 * DX[d];
        st.pos[s * 10 + 9] = st.pos[s * 10 + 1] + 128 * DY[d];
      } else {
        const nx = k === L - 1 ? s0 : s + 1;
        st.pos[s * 10 + 8] = st.pos[nx * 10];
        st.pos[s * 10 + 9] = st.pos[nx * 10 + 1];
      }
    }
  }
  // the new chip opens already holding data
  let run = 0;
  for (let s = 0; s < st.ns; s++) {
    const r = rnd32();
    run = r >>> 16 < st.stay16 ? run : (r & 0xffff) < st.p16 ? 1 : 0;
    st.bits[s] = run ? 255 : 0;
    st.xfer[s] = 0;
  }
  for (let b = 0; b < 4; b++) {
    st.burst[b] = 0;
    st.sel[b] = 0;
    st.prev[b] = 0;
  }
}

// a strip domain may step onto a cell when no other domain, and no part of itself but its neck, lies within two cells
function free(st, gx, gy, id) {
  if (gx < 2 || gx >= GW - 2 || gy < 2 || gy >= GH - 2) return false;
  const len = st.slen[id], fwd = st.sfwd[id], first = st.sfirst[id];
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++) {
      if ((dx === 2 || dx === -2) && (dy === 2 || dy === -2)) continue;
      const c = (gy + dy) * GW + gx + dx;
      const o = st.occ[c];
      if (!o) continue;
      if (o !== id + 1) return false;
      const k = (st.oseq[c] - first) & 0xffff;
      if (fwd ? k + 4 < len : k > 3) return false;
    }
  return true;
}

function pushHead(st, i, c) {
  const base = i * MAXSEG;
  if (st.sfwd[i]) {
    st.scell[base + ((st.sst[i] + st.slen[i]) % MAXSEG)] = c;
    st.oseq[c] = (st.sfirst[i] + st.slen[i]) & 0xffff;
  } else {
    st.sst[i] = (st.sst[i] + MAXSEG - 1) % MAXSEG;
    st.scell[base + st.sst[i]] = c;
    st.sfirst[i] = (st.sfirst[i] + 0xffff) & 0xffff;
    st.oseq[c] = st.sfirst[i];
  }
  st.occ[c] = i + 1;
  st.slen[i]++;
}

function popTail(st, i) {
  const base = i * MAXSEG;
  let c;
  if (st.sfwd[i]) {
    c = st.scell[base + st.sst[i]];
    st.sst[i] = (st.sst[i] + 1) % MAXSEG;
    st.sfirst[i] = (st.sfirst[i] + 1) & 0xffff;
  } else {
    c = st.scell[base + ((st.sst[i] + st.slen[i] - 1) % MAXSEG)];
  }
  st.occ[c] = 0;
  st.slen[i]--;
}

// a bubble runs out into a strip at cell (gx, gy), if a strip is free and the cell is clear
function spawn(st, gx, gy) {
  let i = 0;
  while (i < MAXS && st.son[i]) i++;
  if (i === MAXS) return false;
  st.slen[i] = 0;
  st.sfwd[i] = 1;
  st.sfirst[i] = 0;
  st.sst[i] = 0;
  if (!free(st, gx, gy, i)) return false;
  const r = rnd32();
  st.son[i] = 1;
  pushHead(st, i, gy * GW + gx);
  st.sdir[i] = r & 7;
  st.stf[i] = 128 + ((r >>> 3) & 127);
  st.slife[i] = 100 + (((r >>> 16) * 220) >>> 16);
  return true;
}

function stripStep(st) {
  // at low bias the film also breaks into strips of its own accord, wherever there is room
  if (st.s16) {
    const r = rnd32();
    if (r >>> 16 < st.s16 >> 2) spawn(st, 2 + (((r & 255) * 28) >> 8), 2 + ((((r >>> 8) & 255) * 60) >> 8));
  }
  for (let i = 0; i < MAXS; i++) {
    if (!st.son[i]) continue;
    if (st.slife[i] > 0) st.slife[i]--;
    const tgt = st.slife[i] > 0 ? (st.lmax * st.stf[i]) >> 8 : 0;
    if (st.slen[i] > tgt) {
      popTail(st, i);
      if (st.slen[i] > tgt + 6) popTail(st, i);
      if (st.slen[i] === 0) st.son[i] = 0;
      continue;
    }
    const base = i * MAXSEG, len = st.slen[i];
    const hc = st.sfwd[i] ? st.scell[base + ((st.sst[i] + len - 1) % MAXSEG)] : st.scell[base + st.sst[i]];
    const hx = hc & (GW - 1), hy = hc >> 5;
    const r = rnd32();
    const t = r >>> 30;
    const d = (st.sdir[i] + (t === 2 ? 1 : t === 3 ? 7 : 0)) & 7;
    const sg = (r >>> 29) & 1 ? 1 : 7;
    let ok = false;
    for (let j = 0; j < 5; j++) {
      const off = j === 0 ? 0 : j === 1 ? sg : j === 2 ? 8 - sg : j === 3 ? (2 * sg) & 7 : (16 - 2 * sg) & 7;
      const dd = (d + off) & 7;
      const nx = hx + D8X[dd], ny = hy + D8Y[dd];
      if (free(st, nx, ny, i)) {
        pushHead(st, i, ny * GW + nx);
        st.sdir[i] = dd;
        if (st.slen[i] > tgt) popTail(st, i);
        ok = true;
        break;
      }
    }
    if (!ok) {
      // stuck: turn round and lead with the other end
      st.sfwd[i] ^= 1;
      const l2 = st.slen[i];
      if (l2 > 1) {
        const a = st.sfwd[i] ? st.scell[base + ((st.sst[i] + l2 - 1) % MAXSEG)] : st.scell[base + st.sst[i]];
        const b = st.sfwd[i] ? st.scell[base + ((st.sst[i] + l2 - 2) % MAXSEG)] : st.scell[base + ((st.sst[i] + 1) % MAXSEG)];
        let ddx = (a & (GW - 1)) - (b & (GW - 1)), ddy = (a >> 5) - (b >> 5);
        ddx = ddx < -1 ? -1 : ddx > 1 ? 1 : ddx;
        ddy = ddy < -1 ? -1 : ddy > 1 ? 1 : ddy;
        st.sdir[i] = DIR8[(ddy + 1) * 3 + ddx + 1];
      } else st.sdir[i] = (st.sdir[i] + 4) & 7;
    }
  }
}

function fire(st, g) {
  const a = st.gTop[g], b = st.gMaj[g];
  const t = st.bits[a];
  st.bits[a] = st.bits[b];
  st.bits[b] = t;
  st.xfer[a] = b + 1;
  st.xfer[b] = a + 1;
  st.fired = 1;
}

// a full turn of the field: every bubble one period on, the generators write, the gates swap
function step(st) {
  for (let s = 0; s < st.ns; s++) st.xfer[s] = 0;
  st.gen = 0;
  st.fired = 0;
  st.det = 0;
  for (let t = 0; t < st.nt; t++) {
    const s0 = st.tStart[t], L = st.tLen[t];
    const last = st.bits[s0 + L - 1];
    for (let k = L - 1; k > 0; k--) st.bits[s0 + k] = st.bits[s0 + k - 1];
    st.bits[s0] = st.tOpen[t] ? 0 : last;
  }
  for (let b = 0; b < st.nb; b++) {
    const m0 = st.bMaj[b];
    const r = rnd32();
    const bit = r >>> 16 < st.stay16 ? st.prev[b] : (r & 0xffff) < st.p16 + st.wob ? 1 : 0;
    st.prev[b] = bit;
    if (bit) {
      st.bits[m0] = 255;
      st.gen = 1;
    }
    if (st.bits[m0 + 7]) st.det = 1;
    const g0 = st.bG0[b], gn = st.bGn[b];
    if (st.mode === 0) {
      for (let g = g0; g < g0 + gn; g++) if (rnd32() >>> 16 < 19661) fire(st, g);
    } else if (st.mode === 1) {
      if (st.burst[b] > 0) {
        st.burst[b]--;
        for (let g = g0; g < g0 + gn; g++) fire(st, g);
      } else if (rnd32() >>> 16 < 13107) {
        st.burst[b] = 3;
        for (let g = g0; g < g0 + gn; g++) fire(st, g);
      }
    } else {
      if (st.burst[b] > 0) {
        st.burst[b]--;
        fire(st, g0 + st.sel[b]);
      } else {
        const r2 = rnd32();
        if (r2 >>> 16 < 16384) {
          st.sel[b] = ((r2 & 0xffff) * gn) >>> 16;
          st.burst[b] = 7 + ((r2 >>> 16) & 7);
          fire(st, g0 + st.sel[b]);
        }
      }
    }
  }
}

// a quarter turn: bubbles collapse at high bias or run out into strips at low bias
function phaseTick(st) {
  st.q = (st.q + 1) & 3;
  if (st.q === 0) step(st);
  const q = st.q;
  for (let s = 0; s < st.ns; s++) {
    const v = st.bits[s];
    if (!v) continue;
    if (v < 255) {
      st.bits[s] = v - 1;
      continue;
    }
    if (st.pc16) {
      if (rnd32() >>> 16 < st.pc16) st.bits[s] = 4;
    } else if (st.ps16) {
      if (rnd32() >>> 16 < st.ps16 && spawn(st, st.pos[s * 10 + q * 2] >> 5, st.pos[s * 10 + q * 2 + 1] >> 5)) st.bits[s] = 0;
    }
  }
}

function advance(st, us) {
  // what the generators write drifts denser and sparser on two slow clocks, 41 s and 67 s
  st.c1 = (st.c1 + Math.imul(us, 105)) >>> 0;
  st.c2 = (st.c2 + Math.imul(us, 64)) >>> 0;
  const t1 = st.c1 >>> 16, t2 = st.c2 >>> 16;
  st.wob = ((t1 < 32768 ? t1 : 65535 - t1) + (t2 < 32768 ? t2 : 65535 - t2) - 32767) >> 2;
  st.qacc += us;
  st.sacc += us;
  for (;;) {
    const qd = st.qacc >= QUARTER_US, sd = st.sacc >= SSTEP_US;
    if (!qd && !sd) break;
    if (qd && (!sd || st.qacc - QUARTER_US >= st.sacc - SSTEP_US)) {
      st.qacc -= QUARTER_US;
      phaseTick(st);
    } else {
      st.sacc -= SSTEP_US;
      stripStep(st);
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
  const bias = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const track = kv[1] < 0 ? 0 : kv[1] > 3 ? 3 : kv[1];
  const data = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const loops = kv[3] < 3 ? 3 : kv[3] > 12 ? 12 : kv[3];
  derive(st, Math.floor((bias + 1) * 32768), Math.floor((data + 1) * 32768));
  let type = Math.floor(track + 0.5);
  type = type > 3 ? 3 : type;
  let n = Math.floor(loops + 0.5);
  n = n > 12 ? 12 : n;
  if (type !== st.type || n !== st.n) build(st, type, n);
  if (!st.primed) {
    st.primed = true;
    advance(st, PRIME_US);
  }
  let us = Math.round(dt * 1e6);
  us = us > 200000 ? 200000 : us < 0 ? 0 : us;
  advance(st, us);
}

// a bubble: a soft disc of radius r (Q8 LED) at (cx, cy) in 1/16 LED
function stamp(dom, cx, cy, r) {
  if (r <= 0) return;
  const reach = (r + 383) >> 8;
  const xc = cx >> 4, yc = cy >> 4;
  const x0 = xc - reach < 0 ? 0 : xc - reach, x1 = xc + reach > W - 1 ? W - 1 : xc + reach;
  const y0 = yc - reach < 0 ? 0 : yc - reach, y1 = yc + reach > H - 1 ? H - 1 : yc + reach;
  for (let y = y0; y <= y1; y++) {
    const dy = y * 16 + 8 - cy, dy2 = dy * dy;
    for (let x = x0; x <= x1; x++) {
      const dx = x * 16 + 8 - cx;
      const i2 = (dx * dx + dy2) >> 4;
      if (i2 >= 1024) continue;
      let v = ((r + 128 - SQ[i2]) * 213) >> 8;
      if (v <= 0) continue;
      if (v > 255) v = 255;
      const i = y * W + x;
      if (v > dom[i]) dom[i] = v;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.primed) update(0, null, params);
  const st = params.st;
  const q = st.q;
  const f = ((st.qacc * 256) / QUARTER_US) | 0;
  const e = (f * f * (768 - 2 * f)) >> 16;
  const ph = q * 256 + f;

  // this quarter's palette: the pole holding the bubbles and the next one share the glow
  const glow = [0, 0, 0, 0, st.fired ? (1024 - ph) >> 2 : 0, st.gen ? (1024 - ph) >> 2 : 0, st.det ? 256 - (ph >> 3) : 0, 0];
  glow[q] = 256 - e;
  glow[(q + 1) & 3] = e;
  const pal = st.pal;
  for (let c = 0; c < 8; c++) {
    const g = glow[c];
    for (let ch = 0; ch < 3; ch++) {
      const lo = CLO[c * 3 + ch];
      const col = lo + (((CHI[c * 3 + ch] - lo) * g) >> 8);
      for (let l = 0; l < 16; l++) pal[(128 + c * 16 + l) * 3 + ch] = (col * l * 17) >> 8;
    }
  }

  const dom = st.dom;
  dom.fill(0);
  // bubbles, eased from pole to pole; one that came through a gate this turn eases across from the other track
  for (let t = 0; t < st.nt; t++) {
    const s0 = st.tStart[t], L = st.tLen[t], open = st.tOpen[t];
    for (let k = 0; k < L; k++) {
      const s = s0 + k, v = st.bits[s];
      if (!v) continue;
      let sc = v < 255 ? (v - 1) * 256 + 256 - f : 1024;
      if (open && k === 0) sc = (sc * (384 + ((ph * 5) >> 3))) >> 10;
      else if (open && k === L - 1) sc = (sc * (1024 - ph)) >> 10;
      const p = s * 10 + q * 2;
      let ax = st.pos[p], ay = st.pos[p + 1];
      if (q === 0 && st.xfer[s]) {
        const o = (st.xfer[s] - 1) * 10;
        ax = st.pos[o];
        ay = st.pos[o + 1];
      }
      stamp(dom, ax + (((st.pos[p + 2] - ax) * e) >> 8), ay + (((st.pos[p + 3] - ay) * e) >> 8), (st.rq8 * sc) >> 10);
    }
  }
  // strip domains, a soft disc on every cell
  for (let i = 0; i < MAXS; i++) {
    if (!st.son[i]) continue;
    const base = i * MAXSEG, len = st.slen[i], s0 = st.sst[i];
    for (let k = 0; k < len; k++) {
      const c = st.scell[base + ((s0 + k) % MAXSEG)];
      const x0 = (c & (GW - 1)) * 2 - 2, y0 = (c >> 5) * 2 - 2;
      for (let j = 0; j < 6; j++) {
        const row = (y0 + j) * W + x0;
        for (let a = 0; a < 6; a++) {
          const v = STRIPE[j * 6 + a];
          if (v > dom[row + a]) dom[row + a] = v;
        }
      }
    }
  }

  const map = st.map;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x, k = map[i] * 3, v = dom[i];
      let r = pal[k], g = pal[k + 1], b = pal[k + 2];
      if (v) {
        const a = BA[v];
        r += ((BR[v] - r) * a) >> 8;
        g += ((BG[v] - g) * a) >> 8;
        b += ((BB[v] - b) * a) >> 8;
      }
      display.setPixel(x, y, r, g, b);
    }
}
