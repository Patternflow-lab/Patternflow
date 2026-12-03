// ===== Patternflow pattern =====
// Title:   Spalted Maple
// Family:  spalting
// Idea:    A pale maple board feeds slowly up through the frame while wood-decay fungi land as spores and spread through it, bleaching the wood and wherever two colonies meet walling themselves off with dark zone lines that outlive them as grey ghosts, some territories stained turquoise or salmon, the slabs matched like a guitar top and the figure shimmering under a swinging light.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: spalting and the zone lines between competing decay fungi (Sara Robinson's spalting studies, about 2011, year from memory); Eden's cluster growth (Murray Eden, 1961, year from memory); the board, the matching, the light and the drawing original, pattern round 338
// Round:   338
// ===============================
// @matrix 64x128
// @knobs Match=0..3, Colonies=0..4, Moisture=-1..1, Figure=0..1
//
// Knob 1: Match. How the slabs are laid: 0, the opening, one wide board with no seam; 1 a book-match, two slabs mirrored at a glue line down the middle, so the zone lines meet themselves at the seam and the figure lights on one side as it darkens on the other; 2 a slip-match, the same slab twice side by side with no mirror; 3 a quarter-match, four panels mirrored on both axes, the fresh wood coming in at the cross of the seams and leaving at the top and bottom.
// Knob 2: Colonies. How the wood is shared out: at 0, 0.4 spores a second and colonies sized around 360 cells, a few territories half the frame wide or more; at 2, the opening, 1.6 a second and about 90 cells, a dozen territories in view; at 4, 6.4 a second and about 40 cells, a dense net of small ones.
// Knob 3: Moisture. At -1 dry wood: colonies creep at two thirds of the opening's pace, the zone lines are crisp and 2 LED wide, the wood hardly bleaches and one colony in twenty carries pigment. At 0, the opening, lines 3 LED wide with a faint brown halo and one colony in seven pigmented. Towards 1 wet wood: growth 1.7 times the opening's, neighbours push their borders back and forth, both sides of a border darken so the lines grow to 5 or 6 LED and run together, the wood bleaches pale, one colony in four carries pigment and from 0.25 up the turquoise and salmon stains seep beyond their territories.
// Knob 4: Figure. The wood's figure: straight grain at 0, faint tiger stripes at 0.06, the opening, full curly tiger stripes from 0.3 to 0.55, then quilted pillows taking over to 1, their hollows down to about two fifths of the light. The shimmer grows with it: the stripes and pillows swap light and dark as the light swings.
//
// The board. A grid of 32 by 100 cells, 2 LED square: 66 rows under the 64 x 128 frame and 34 below it, where fresh wood comes in unseen. It travels up about 0.94 LED a second; a row comes in at the bottom every 2.1 s and the top row leaves, so the bottom of the frame is young wood and the top is old.
// The fungi. A spore that lands on open wood, two cells clear of any living colony, starts a colony with its own bleaching strength, its own size and a life of 40 to 120 s. Colonies grow by Eden's rule, a cell at a time into open neighbours, five times in eight along the grain. A colony stops at its size but still fills the cracks between territories, and a cell with three sides in another colony goes over to it, so borders stay smooth. Where two colonies touch, the cell on the left or upper side darkens to a zone line in about four seconds; when the border goes the line fades fast to grey, then over about twenty seconds, so the lines outlive their colonies. When a colony dies its cells open again and one or two tries at a new spore land in them. A colony that has reached its size along the bottom edge dies early, out of sight, so no flat line comes into the frame.
// The light. The figure is drawn per LED from sine tables in board coordinates: grain lines along the board, curl stripes across it with a wandering spacing, a lattice of pillows for quilt. A light swings over the board on 29 and 47 s clocks; its phase rolls the stripes, mirrored panels taking the opposite phase, and a soft gradient follows it across.
// Time and chance. Steps of 1/60 s; the colonies age and the lines darken fifteen times a second, and the cells are coloured fifteen times a second between those passes. 90 s of steps run in the first update, one xorshift seeded by one Math.random() draw, all integer, so spalted-maple.h, seeded from esp_random(), draws the same frames.

const W = 64;
const H = 128;
const CW = 32;
const CH = 100; // cell rows: 66 under the frame and 34 below it where fresh wood comes in unseen
const VH = 66;
const NC = CW * CH;
const VN = CW * VH;
const STEP = 16666; // us a step
const FEED = 4; // travel a step, 1/256 LED
const PRIME = 5400; // 90 s run ahead in the first update
const LMIN = 600; // colony life in layer passes (15 a second): 40 to 120 s
const LSPAN = 1200;
const ZUP = 4; // a zone line's darkening a layer pass, black in 4 s
const GREY = 140; // a line left alone fades fast to this grey, then slowly
const BMAX = 65280;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);

// sine in Q14 from an integer polynomial, so the twin builds the same table
const SIN = new Int32Array(1024);
for (let i = 0; i <= 256; i++) {
  const x = (i * 25736) >> 8;
  const x2 = (x * x) >> 14;
  let t = x;
  let s = x;
  for (let k = 2; k <= 8; k += 2) {
    t = -((((t * x2) >> 14) / (k * (k + 1))) | 0);
    s += t;
  }
  s = s > 16384 ? 16384 : s < 0 ? 0 : s;
  SIN[i] = s;
  SIN[512 - i] = s;
  SIN[(512 + i) & 1023] = -s;
  SIN[(1024 - i) & 1023] = -s;
}

// cream maple, honey streaks, bleached, turquoise and salmon stain, zone line
const CREAM = [226, 206, 160];
const HONEY = [200, 148, 86];
const PALE = [246, 240, 222];
const TEAL = [40, 150, 140];
const SALMON = [220, 130, 110];
const LINE = [34, 30, 28];

const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    primed: false, seed: 1, acc: 0, tick: 0,
    own: new Uint8Array(NC), Z: new Uint8Array(NC), B: new Uint16Array(NC), T: new Uint16Array(NC), P: new Uint16Array(NC),
    alive: new Uint8Array(256), dead: new Uint8Array(256), kind: new Uint8Array(256), blr: new Uint8Array(256),
    cnt: new Int32Array(256), life: new Int32Array(256), cap: new Int32Array(256), rp: new Int32Array(256),
    nextId: 1, pos: 8, wood: 0, rows: 0, sporeAcc: 0,
    mode: 0, att: 150, spr: 0, reseed: 0, capB: 90, fight: 0, weakCap: 0, bgain: 0, pTeal: 0, pSal: 0, sgain: 0, spread: 0,
    wq: -1, fq: -1, dirty: true,
    oA: 0x2545f491, oB: 0x9e3779b9, oD: 0x7f4a7c15,
    // drawing
    CR: new Uint8Array(VN), CG: new Uint8Array(VN), CB: new Uint8Array(VN), CL: new Uint8Array(VN),
    LC: new Int32Array(256), SHC: new Int32Array(1024), SHQ: new Int32Array(1024), GR: new Int32Array(1024),
    RI0: new Int32Array(H), RFY: new Int32Array(H), RPC: new Int32Array(H), RWB: new Int32Array(H), RG: new Int32Array(H),
    RQA: new Int32Array(H), RQB: new Int32Array(H), RLY: new Int32Array(H), RFL: new Int32Array(H),
    CX0: new Int32Array(W), CFX: new Int32Array(W), CWB: new Int32Array(W), CGX: new Int32Array(W),
    CQA: new Int32Array(W), CQB: new Int32Array(W), CLX: new Int32Array(W), CFL: new Int32Array(W),
  };
}

function rng(st) {
  let s = st.seed;
  s ^= s << 13;
  s ^= s >>> 17;
  s ^= s << 5;
  st.seed = s >>> 0;
  return st.seed;
}

// no living colony two cells away, so a spore never lands in a crack between colonies
function clear(st, c, dying) {
  const own = st.own, dead = st.dead, x = c & 31;
  let j;
  if (x > 1 && (j = own[c - 2]) && !(dying && dead[j])) return false;
  if (x < CW - 2 && (j = own[c + 2]) && !(dying && dead[j])) return false;
  if (c >= 2 * CW && (j = own[c - 2 * CW]) && !(dying && dead[j])) return false;
  if (c < NC - 2 * CW && (j = own[c + 2 * CW]) && !(dying && dead[j])) return false;
  return true;
}

// a new colony on open cell c, if an id is free
function spore(st, c) {
  const alive = st.alive;
  let id = st.nextId;
  for (let n = 0; n < 255 && alive[id]; n++) id = id === 255 ? 1 : id + 1;
  if (alive[id]) return;
  st.nextId = id === 255 ? 1 : id + 1;
  const r = rng(st);
  alive[id] = 1;
  st.cnt[id] = 1;
  st.own[c] = id;
  const p = r & 255;
  st.kind[id] = p < st.pTeal ? 1 : p < st.pTeal + st.pSal ? 2 : 0;
  st.blr[id] = 64 + ((((r >>> 8) & 255) * 192) >> 8);
  st.life[id] = LMIN + (((r >>> 16) * LSPAN) >>> 16);
  // how far it spreads: half to four and a half times the Colonies knob's size, most of them small, pigment fungi half that
  const u = rng(st) >>> 24;
  st.cap[id] = ((st.capB >> 1) + ((st.capB * u * u) >> 14)) >> (st.kind[id] ? 1 : 0);
}

// one Eden attempt: a random cell, if owned, reaches one neighbour, along the grain five times in eight
function grow(st) {
  const r = rng(st);
  const c = ((r >>> 16) * NC) >>> 16;
  const own = st.own;
  const k = own[c];
  if (!k) return;
  const full = st.cnt[k] >= st.cap[k];
  const d = r & 15;
  let n;
  if (d < 5) {
    if (c < CW) return;
    n = c - CW;
  } else if (d < 10) {
    if (c >= NC - CW) return;
    n = c + CW;
  } else if (d < 13) {
    if ((c & 31) === 0) return;
    n = c - 1;
  } else {
    if ((c & 31) === 31) return;
    n = c + 1;
  }
  const j = own[n];
  if (j === 0) {
    // a colony at its size still closes cracks: a cell with another owned side
    if (full) {
      const x = n & 31;
      let sides = 0;
      if (x > 0 && own[n - 1]) sides++;
      if (x < CW - 1 && own[n + 1]) sides++;
      if (n >= CW && own[n - CW]) sides++;
      if (n < NC - CW && own[n + CW]) sides++;
      if (sides < 2) return;
    }
    own[n] = k;
    st.cnt[k]++;
  } else if (j !== k) {
    // wet wood lets a border move
    if (((r >>> 4) & 255) < st.fight) {
      own[n] = k;
      st.cnt[k]++;
      if (--st.cnt[j] === 0) st.alive[j] = 0;
    }
  }
}

// the board moves up a cell: the top row leaves, fresh wood comes in below
function shift(st) {
  st.pos -= 512;
  st.rows++;
  st.dirty = true;
  const own = st.own;
  for (let c = 0; c < CW; c++) {
    const k = own[c];
    if (k && --st.cnt[k] === 0) st.alive[k] = 0;
  }
  own.copyWithin(0, CW);
  st.Z.copyWithin(0, CW);
  st.B.copyWithin(0, CW);
  st.T.copyWithin(0, CW);
  st.P.copyWithin(0, CW);
  for (let c = NC - CW; c < NC; c++) {
    own[c] = 0;
    st.Z[c] = 0;
    st.B[c] = 0;
    st.T[c] = 0;
    st.P[c] = 0;
  }
}

// stains seep into the cells round them in wet wood
function seep(st, L) {
  const sp = st.spread;
  for (let y = 0, c = 0; y < CH; y++)
    for (let x = 0; x < CW; x++, c++) {
      let v = L[c];
      if (x > 0) {
        const u = (L[c - 1] * sp) >> 8;
        if (u > v) v = u;
      }
      if (y > 0) {
        const u = (L[c - CW] * sp) >> 8;
        if (u > v) v = u;
      }
      L[c] = v;
    }
  for (let y = CH - 1, c = NC - 1; y >= 0; y--)
    for (let x = CW - 1; x >= 0; x--, c--) {
      let v = L[c];
      if (x < CW - 1) {
        const u = (L[c + 1] * sp) >> 8;
        if (u > v) v = u;
      }
      if (y < CH - 1) {
        const u = (L[c + CW] * sp) >> 8;
        if (u > v) v = u;
      }
      L[c] = v;
    }
}

// fifteen times a second: ages and deaths, zone lines, bleach and stain
function layers(st) {
  const own = st.own, Z = st.Z, B = st.B, T = st.T, P = st.P;
  const alive = st.alive, dead = st.dead, life = st.life;
  // a colony grown to its size along the bottom edge would leave a flat end there: it dies within 4 to 8 s, out of sight
  for (let c = NC - CW; c < NC; c++) {
    const k = own[c];
    if (k && st.cnt[k] >= st.cap[k] && life[k] > 120) life[k] = 60 + (k & 63);
  }
  let died = 0;
  for (let k = 1; k < 256; k++)
    if (alive[k] && --life[k] <= 0) {
      dead[k] = 1;
      died = 1;
      // about one new spore in the territory it leaves, wherever it lands clear of the neighbours
      st.rp[k] = st.cnt[k] > 0 ? (st.reseed / st.cnt[k]) | 0 : 0;
    }
  if (died) {
    for (let c = 0; c < NC; c++) {
      const k = own[c];
      if (k && dead[k]) {
        own[c] = 0;
        if (rng(st) >>> 16 < st.rp[k] && clear(st, c, 1)) spore(st, c);
      }
    }
    for (let k = 1; k < 256; k++)
      if (dead[k]) {
        dead[k] = 0;
        alive[k] = 0;
        st.cnt[k] = 0;
      }
  }
  // a cell with three sides in one other colony goes over to it, so borders stay smooth curves, not Eden's ragged fingers
  const cnt = st.cnt;
  for (let y = 0, c = 0; y < CH; y++)
    for (let x = 0; x < CW; x++, c++) {
      const k = own[c];
      if (!k) continue;
      const a = x > 0 ? own[c - 1] : k, b = x < CW - 1 ? own[c + 1] : k;
      const u = y > 0 ? own[c - CW] : k, d = y < CH - 1 ? own[c + CW] : k;
      let j = 0;
      if (a !== k && a && (a === b ? 1 : 0) + (a === u ? 1 : 0) + (a === d ? 1 : 0) >= 2) j = a;
      else if (b !== k && b && b === u && b === d) j = b;
      if (j) {
        own[c] = j;
        cnt[j]++;
        if (--cnt[k] === 0) alive[k] = 0;
      }
    }
  const cap = st.weakCap, bg = st.bgain, sg = st.sgain;
  const fade = (st.tick & 7) === 0 ? 1 : 0;
  const kind = st.kind, blr = st.blr;
  for (let y = 0, c = 0; y < CH; y++)
    for (let x = 0; x < CW; x++, c++) {
      const k = own[c];
      let z = Z[c];
      if (k) {
        // a border is drawn on the cell left of it or above it, the corner below right included so a slanting line stays joined;
        // wet wood draws it on the other side too
        let hi = 0, lo = 0, j;
        if (x < CW - 1 && (j = own[c + 1]) && j !== k) hi = 1;
        if (y < CH - 1) {
          if ((j = own[c + CW]) && j !== k) hi = 1;
          if (x < CW - 1 && (j = own[c + CW + 1]) && j !== k) hi = 1;
        }
        if (x > 0 && (j = own[c - 1]) && j !== k) lo = 1;
        if (y > 0) {
          if ((j = own[c - CW]) && j !== k) lo = 1;
          if (x > 0 && (j = own[c - CW - 1]) && j !== k) lo = 1;
        }
        if (hi) z = z + ZUP > 255 ? 255 : z + ZUP;
        else if (lo) {
          if (z < cap) z = z + ZUP > cap ? cap : z + ZUP;
          else if (z > cap) z -= z > GREY ? 2 : fade;
        } else if (z) z -= z > GREY ? 2 : fade;
        const b = B[c] + ((blr[k] * bg) >> 8);
        B[c] = b > BMAX ? BMAX : b;
        const kd = kind[k];
        if (kd === 1) {
          const t = T[c] + sg;
          T[c] = t > BMAX ? BMAX : t;
        } else if (kd === 2) {
          const t = P[c] + sg;
          P[c] = t > BMAX ? BMAX : t;
        }
      } else if (z) z -= z > GREY ? 2 : fade;
      Z[c] = z;
      // a stain left behind fades, half gone in about 12 s
      T[c] -= T[c] >> 8;
      P[c] -= P[c] >> 8;
    }
}

function step(st) {
  st.tick++;
  st.pos += FEED;
  st.wood = (st.wood + FEED) >>> 0;
  if (st.pos >= 512) shift(st);
  for (let a = 0; a < st.att; a++) grow(st);
  st.sporeAcc += st.spr;
  while (st.sporeAcc >= 65536) {
    st.sporeAcc -= 65536;
    const c = ((rng(st) >>> 16) * NC) >>> 16;
    if (!st.own[c] && clear(st, c, 0)) spore(st, c);
  }
  if ((st.tick & 3) === 0) layers(st);
  else if ((st.tick & 3) === 2) {
    // the cells are coloured afresh halfway between two layer passes, and when the board moves a row, which starts
    // 8/256 LED along so that falls on one of these steps too; in wet wood a stain seeps out on one of them
    st.dirty = true;
    if (st.spread) {
      if ((st.tick & 31) === 2) seep(st, st.T);
      else if ((st.tick & 31) === 18) seep(st, st.P);
    }
  }
}

// the line's darkness by the blurred line field: crisp and narrow dry, wide with a halo wet
function lineCurve(st, wq) {
  const lo = wq <= 512 ? 152 - ((wq * 12) >> 9) : 140 - (((wq - 512) * 24) >> 9);
  const hi = lo + 22 + ((wq * 16) >> 10);
  const halo = 6 + ((wq * 30) >> 10);
  const h0 = lo - 64;
  for (let z = 0; z < 256; z++) {
    let d;
    if (z < h0) d = 0;
    else if (z < lo) d = ((z - h0) * halo) >> 6;
    else if (z < hi) d = halo + ((((z - lo) * (232 - halo)) / (hi - lo)) | 0);
    else d = 232;
    st.LC[z] = d;
  }
}

// the figure's tables: grain, curl stripes and quilt pillows, each with its shimmer
function figureTables(st, fq) {
  let ac;
  if (fq < 64) ac = (fq * 28) >> 6;
  else if (fq < 320) ac = 28 + (((fq - 64) * 52) >> 8);
  else if (fq < 576) ac = 80;
  else ac = 80 - ((((fq - 576) * 40) / 448) | 0);
  const aq = fq < 512 ? 0 : ((fq - 512) * 156) >> 9;
  const ag = 10 - ((fq * 4) >> 10);
  for (let i = 0; i < 1024; i++) {
    const v = SIN[(i + 256) & 1023];
    const sharp = (v + ((v * (v < 0 ? -v : v)) >> 14)) >> 1;
    st.SHC[i] = (sharp * ac) >> 14;
    st.SHQ[i] = v > 0 ? (v * aq) >> 15 : (v * aq) >> 14;
    st.GR[i] = ((SIN[i] * ag) >> 14) + ((SIN[(i * 3 + 200) & 1023] * ag) >> 15);
  }
}

function derive(st, cq, wq, fq) {
  // spores a step in 2^16: 0.4 a second at 0, doubling each unit; a dead colony leaves 1.5 to 2.3 tries at new ones
  let s = 437 << (cq >> 8);
  s += (s * (cq & 255)) >> 8;
  st.spr = s;
  st.reseed = 98304 + cq * 48;
  // a colony's size in cells: 360 at 0, halving each unit to 90 at the opening, then down to 40 at 4
  let cb;
  if (cq <= 512) {
    cb = 360 >> (cq >> 8);
    cb -= (cb * (cq & 255)) >> 9;
  } else cb = 90 - (((cq - 512) * 50) >> 9);
  st.capB = cb;
  st.att = wq <= 512 ? 140 + ((wq * 85) >> 9) : 225 + (((wq - 512) * 155) >> 9);
  st.fight = wq <= 512 ? 0 : ((wq - 512) * 6) >> 9;
  st.weakCap = wq <= 512 ? 0 : ((wq - 512) * 255) >> 9;
  st.bgain = 16 + ((wq * 170) >> 10);
  st.pTeal = 6 + ((wq * 26) >> 10);
  st.pSal = 5 + ((wq * 22) >> 10);
  st.sgain = 30 + ((wq * 140) >> 10);
  st.spread = wq < 640 ? 0 : 150 + (((wq - 640) * 90) >> 10);
  if (wq !== st.wq) {
    st.wq = wq;
    lineCurve(st, wq);
  }
  if (fq !== st.fq) {
    st.fq = fq;
    figureTables(st, fq);
  }
}

function prime(st) {
  st.seed = (rnd32() | 1) >>> 0;
  for (let i = 0; i < PRIME; i++) step(st);
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = cl(kv[0], 0, 3);
  const k2 = cl(kv[1], 0, 4);
  const k3 = cl(kv[2], -1, 1);
  const k4 = cl(kv[3], 0, 1);
  let mode = Math.floor(k1 + 0.5);
  st.mode = mode > 3 ? 3 : mode;
  derive(st, Math.floor(k2 * 256), Math.floor((k3 + 1) * 512), Math.floor(k4 * 1024));
  if (!st.primed) {
    st.primed = true;
    prime(st);
  }
  let us = Math.round(dt * 1e6);
  us = us > 200000 ? 200000 : us < 0 ? 0 : us;
  st.oA = (st.oA + Math.imul(us, 147)) >>> 0;
  st.oB = (st.oB + Math.imul(us, 91)) >>> 0;
  st.oD = (st.oD + Math.imul(us, 61)) >>> 0;
  st.acc += us;
  while (st.acc >= STEP) {
    st.acc -= STEP;
    step(st);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.primed) update(0, null, params);
  const st = params.st;
  const mode = st.mode;
  const own = st.own, Z = st.Z, B = st.B, T = st.T, P = st.P;
  const CR = st.CR, CG = st.CG, CB = st.CB, CL = st.CL;

  // each cell's colour: cream or honey by slanting streaks in the board, then bleach, then stain; and the line field, blurred
  if (st.dirty) {
    st.dirty = false;
    for (let y = 0, c = 0; y < VH; y++) {
      const ra = st.rows + y;
      const up = y > 0 ? -CW : 0, dn = CW;
      for (let x = 0; x < CW; x++, c++) {
        let h = 60 + ((SIN[(x * 21 + ra * 4 + 300) & 1023] * 100 + SIN[(x * 47 - ra * 7) & 1023] * 70 + SIN[(ra * 3 + 77) & 1023] * 60) >> 14);
        h = h < 0 ? 0 : h > 230 ? 230 : h;
        let r = CREAM[0] + (((HONEY[0] - CREAM[0]) * h) >> 8);
        let g = CREAM[1] + (((HONEY[1] - CREAM[1]) * h) >> 8);
        let b = CREAM[2] + (((HONEY[2] - CREAM[2]) * h) >> 8);
        const wb = ((B[c] >> 8) * 150) >> 8;
        r += ((PALE[0] - r) * wb) >> 8;
        g += ((PALE[1] - g) * wb) >> 8;
        b += ((PALE[2] - b) * wb) >> 8;
        const wt = ((T[c] >> 8) * 220) >> 8;
        r += ((TEAL[0] - r) * wt) >> 8;
        g += ((TEAL[1] - g) * wt) >> 8;
        b += ((TEAL[2] - b) * wt) >> 8;
        const wp = ((P[c] >> 8) * 210) >> 8;
        r += ((SALMON[0] - r) * wp) >> 8;
        g += ((SALMON[1] - g) * wp) >> 8;
        b += ((SALMON[2] - b) * wp) >> 8;
        CR[c] = r;
        CG[c] = g;
        CB[c] = b;
        // a 3 x 3 blur at one and a half times its weight, never above the darkest cell round it
        const lf = x > 0 ? -1 : 0, rt = x < CW - 1 ? 1 : 0;
        const z0 = Z[c], zl = Z[c + lf], zr = Z[c + rt], zu = Z[c + up], zd = Z[c + dn];
        const z1 = Z[c + up + lf], z2 = Z[c + up + rt], z3 = Z[c + dn + lf], z4 = Z[c + dn + rt];
        let m = z0 > zl ? z0 : zl;
        if (zr > m) m = zr;
        if (zu > m) m = zu;
        if (zd > m) m = zd;
        if (z1 > m) m = z1;
        if (z2 > m) m = z2;
        if (z3 > m) m = z3;
        if (z4 > m) m = z4;
        const zb = ((z0 * 4 + (zl + zr + zu + zd) * 2 + z1 + z2 + z3 + z4) * 3) >> 5;
        CL[c] = zb > m ? m : zb;
      }
    }
  }

  // the light: its phase rolls the figure, mirrored panels take it backwards; a soft gradient follows it
  const sA = SIN[st.oA >>> 22], sB = SIN[st.oB >>> 22], sD = SIN[st.oD >>> 22];
  const phi = ((sA * 300) >> 14) + ((sB * 240) >> 14);
  const PH0 = phi & 1023, PH1 = -phi & 1023;
  const gx = (sA * 40) >> 14, gy = (sD * 36) >> 14;
  const seamed = mode !== 0;

  for (let x = 0; x < W; x++) {
    let sx = x, fl = 0;
    if (mode === 1 || mode === 3) {
      if (x >= 32) {
        sx = 63 - x;
        fl = 1;
      }
    } else if (mode === 2) sx = x & 31;
    let u = sx * 128 - 64;
    let i = u >> 8, f = u & 255;
    if (u < 0) { i = 0; f = 0; }
    if (i > CW - 2) { i = CW - 2; f = 255; }
    st.CX0[x] = i;
    st.CFX[x] = f;
    st.CFL[x] = fl;
    st.CWB[x] = sx * 24;
    st.CGX[x] = sx * 190 + ((SIN[(sx * 37) & 1023] * 300) >> 14);
    st.CQA[x] = sx * 43;
    st.CQB[x] = -sx * 29;
    st.CLX[x] = (((x - 32) * gx) >> 5) + (seamed && (x === 31 || x === 32) ? -44 : 0);
  }
  for (let y = 0; y < H; y++) {
    let sy = y, fl = 0;
    if (mode === 3) {
      if (y < 64) sy = y + 64;
      else {
        sy = 191 - y;
        fl = 1;
      }
    }
    const wy = sy * 256 + 128 + st.pos;
    const u = (wy - 256) >> 1;
    let i = u >> 8, f = u & 255;
    if (u < 0) { i = 0; f = 0; }
    st.RI0[y] = i * CW;
    st.RFY[y] = f;
    st.RFL[y] = fl;
    const wq = (st.wood + sy * 256 + 128) >>> 0;
    st.RPC[y] = ((Math.imul(wq, 150) >>> 8) + ((SIN[(Math.imul(wq, 22) >>> 8) & 1023] * 300) >> 14) + ((SIN[(Math.imul(wq, 9) >>> 8) & 1023] * 260) >> 14)) & 1023;
    st.RWB[y] = (Math.imul(wq, 3) >>> 8) & 1023;
    st.RG[y] = (SIN[(Math.imul(wq, 7) >>> 8) & 1023] * 150) >> 14;
    st.RQA[y] = (Math.imul(wq, 31) >>> 8) & 1023;
    st.RQB[y] = (Math.imul(wq, 47) >>> 8) & 1023;
    st.RLY[y] = (((y - 64) * gy) >> 6) + (mode === 3 && (y === 63 || y === 64) ? -44 : 0);
  }

  const LC = st.LC, SHC = st.SHC, SHQ = st.SHQ, GR = st.GR;
  const CX0 = st.CX0, CFX = st.CFX, CFL = st.CFL, CWB = st.CWB, CGX = st.CGX, CQA = st.CQA, CQB = st.CQB, CLX = st.CLX;
  for (let y = 0; y < H; y++) {
    const i0 = st.RI0[y], fy = st.RFY[y], rfl = st.RFL[y];
    const pcR = st.RPC[y], wbR = st.RWB[y], gR = st.RG[y], qaR = st.RQA[y], qbR = st.RQB[y], lyR = 256 + st.RLY[y];
    for (let x = 0; x < W; x++) {
      const a = i0 + CX0[x], b = a + CW, fx = CFX[x];
      const r0 = CR[a] + (((CR[a + 1] - CR[a]) * fx) >> 8), r1 = CR[b] + (((CR[b + 1] - CR[b]) * fx) >> 8);
      const g0 = CG[a] + (((CG[a + 1] - CG[a]) * fx) >> 8), g1 = CG[b] + (((CG[b + 1] - CG[b]) * fx) >> 8);
      const b0 = CB[a] + (((CB[a + 1] - CB[a]) * fx) >> 8), b1 = CB[b] + (((CB[b + 1] - CB[b]) * fx) >> 8);
      const l0 = CL[a] + (((CL[a + 1] - CL[a]) * fx) >> 8), l1 = CL[b] + (((CL[b + 1] - CL[b]) * fx) >> 8);
      let rr = r0 + (((r1 - r0) * fy) >> 8);
      let gg = g0 + (((g1 - g0) * fy) >> 8);
      let bb = b0 + (((b1 - b0) * fy) >> 8);
      const ll = l0 + (((l1 - l0) * fy) >> 8);
      const ph = CFL[x] ^ rfl ? PH1 : PH0;
      const wv = SIN[(CWB[x] + wbR) & 1023];
      const pc = (pcR + ((wv * 220) >> 14)) & 1023;
      const wq = (wv * 240) >> 14;
      const q = (((SIN[(CQA[x] + qaR + wq) & 1023] + SIN[(CQB[x] + qbR - wq) & 1023]) * 230) >> 14) & 1023;
      let s = lyR + CLX[x] + GR[(CGX[x] + gR) & 1023] + SHC[(pc + ph) & 1023] + SHQ[(q + ph) & 1023];
      if (s < 0) s = 0;
      rr = (rr * s) >> 8;
      gg = (gg * s) >> 8;
      bb = (bb * s) >> 8;
      if (rr > 255) rr = 255;
      if (gg > 255) gg = 255;
      if (bb > 255) bb = 255;
      const d = LC[ll];
      rr += ((LINE[0] - rr) * d) >> 8;
      gg += ((LINE[1] - gg) * d) >> 8;
      bb += ((LINE[2] - bb) * d) >> 8;
      display.setPixel(x, y, rr, gg, bb);
    }
  }
}
