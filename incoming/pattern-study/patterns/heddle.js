// ===== Patternflow pattern =====
// Title:   Heddle
// Family:  automata
// Fabric:  automaton
// Idea:    A cloth of crimson, amber and cream on indigo is woven a row at a time, each row worked out from the one before, and runs up the panel without end; every seed dropped into it opens a triangle in another yarn and another weave that grows until it has taken the whole width, so great diamonds slide by with smaller ones inside them, and a turn of Rule weaves all of it over again at once.
// Author:  patternflow-lab
// Date:    2026-12-24
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 694; elementary cellular automata (Wolfram's rules), each cloth spreading from one seed at a cell a row and overgrowing the one before it, the gaps between its threads coloured by how wide they were when they opened
// Round:   694
// ===============================
// @matrix 64x128
// @knobs Rule=-1..1, Cell=0..4, Fold=-1..1, Slack=-1..1
//
// Knob 1: Rule. How a row follows from the one before it, one rule for each of the three yarns, and they change one after another along the knob. At -1 fine checks and herringbone; at 0 triangles inside triangles; at 1 broad wedges between thin bars. All the cloth in sight is woven over again at once.
// Knob 2: Cell. How coarse the thread is. At 0 ten LEDs, a few big blocks; at 2 three; at 4 two, a fine lace.
// Knob 3: Fold. How the cloth is folded. At -1 it is pleated into narrow repeats, bands of teeth; at 0 it is folded once, down the middle; at 1 it is folded both ways into a square medallion that opens from the centre.
// Knob 4: Slack. How tight the cloth is held. At -1 it is stretched until its gaps have come open and only the threads are left, on black; at 0 it hangs straight; at 1 it is let go and great waves roll across it.

const W = 64, H = 128;
const NC = 40, NR = 128; // cells woven from the fold outward, rows kept
const TICK = 16667; // microseconds, 60 ticks a second
const NAP = 48, STRAY = 48; // LEDs from one seed to the next, and how far it strays
const DEEP = 208; // how far back the picture looks, in LEDs
// Wolfram's numbers, eleven sets of three, one for each yarn: the deep cloths, the amber ones and the cream ones. The knob goes from set
// to set a yarn at a time.
const RULES = [
  57, 122, 57, // checks
  54, 122, 54, // bricks
  131, 54, 131, // herringbone
  109, 73, 54, // frets
  73, 129, 109,
  126, 129, 90, // triangles inside triangles
  90, 22, 150, // lace
  150, 165, 122,
  30, 109, 30, // stripes down the warp
  165, 161, 129,
  129, 161, 129, // wedges between bars
];
const CELL = [160, 48, 32]; // sixteenths of an LED to a cell, with Cell at 0, 2 and 4
const INK = [0x000000, 0x261858, 0x8e2348, 0xdc9236, 0xe0c4a8];
// A colourway: the ink of its thread, then of its gaps from the narrowest to the widest. Eight deep ones and eight light, used by turns.
const WAYS = [
  0, 2, 2, 3, 1,  1, 4, 4, 2, 0,  2, 0, 1, 4, 1,  1, 2, 2, 3, 0,
  0, 1, 1, 4, 2,  1, 3, 3, 2, 4,  2, 1, 1, 3, 0,  1, 2, 2, 4, 0,
  3, 1, 1, 2, 0,  4, 2, 2, 1, 0,  3, 0, 2, 1, 4,  4, 0, 1, 3, 2,
  3, 2, 2, 4, 0,  4, 1, 1, 2, 3,  3, 1, 1, 4, 2,  4, 2, 2, 3, 1,
];
const BARE = [2, 2, 2, 2, 2, 2, 2, 2, 3, 4, 3, 4, 3, 4, 3, 4]; // the ink of its thread when the gaps are open

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const SIN = new Int32Array(257); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 128; i++) {
  const v = i * (128 - i), q = Math.floor((v * 65536) / (81920 - 4 * v));
  SIN[i] = q;
  SIN[i + 128] = -q;
}
// the sine of an angle in 65536ths of a turn
const sin = (a) => {
  const i = (a >> 8) & 255;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 255)) >> 8);
};
const mixed = (a) => {
  a = Math.imul(a ^ (a >>> 16), 0x7feb352d);
  a = Math.imul(a ^ (a >>> 15), 0x5bd1e995);
  return (a ^ (a >>> 14)) >>> 0;
};

function newState() {
  return {
    seed: 1, y: 8192, f: 0, e: 0, g: 0, id: 0, turn: 0, edge: 0, blank: 0, pick: 8, acc: 0, c: 0, half: 0, rule: -1, k3: 0, k4: 0, tight: -1, ph: new Uint32Array(3),
    v: new Uint8Array(NC), v2: new Uint8Array(NC), o: new Int32Array(NC), o2: new Int32Array(NC), k: new Uint8Array(NC), k2: new Uint8Array(NC),
    way: new Uint8Array(32), law: new Uint8Array(32), cell: new Uint8Array(NC * NR), LUT: new Int32Array(128), ROW: new Int32Array(DEEP), CX: new Int32Array(W), LX: new Int32Array(W), RX: new Int32Array(W), CY: new Int32Array(W), LY: new Int32Array(H),
  };
}
// the LED of cloth where seed e is dropped
const at = (s, e) => e * NAP + (mixed(Math.imul(e, 7) + s.seed) % STRAY);
function drop(s, p) {
  s.v2[p] = 1;
  s.o2[p] = s.id;
}
// One row of cloth. A cell belongs to the newest seed that has reached it, and looks only at neighbours of its own cloth.
function weave(s) {
  const { c, half, v, o, k, v2, o2, k2 } = s, g = s.g++, to = (g & (NR - 1)) * NC;
  for (let i = 0; i < NC; i++) {
    const l = i ? i - 1 : 1, r = i < NC - 1 ? i + 1 : i - 1;
    let w = o[i];
    if (o[l] > w) w = o[l];
    if (o[r] > w) w = o[r];
    o2[i] = w;
    v2[i] = (s.law[w & 31] >> ((o[l] === w ? v[l] << 2 : 0) + (o[i] === w ? v[i] << 1 : 0) + (o[r] === w ? v[r] : 0))) & 1;
  }
  // a seed is due, or the cloth has gone blank from side to side and needs one
  let same = 1, due = 0;
  for (let i = 1; i <= half - (half >> 2); i++) if (v2[i] !== v2[0] || o2[i] !== o2[0]) same = 0;
  s.blank = same ? s.blank + 1 : 0;
  while (at(s, s.e) * 16 < (g + 1) * c) s.e++, due = 1;
  if (due) s.id = s.e * 8;
  else if (s.blank > 2) s.id++, due = 1;
  if (due) {
    const h = mixed(s.id + s.seed), aside = c > 80 ? 0 : (h >>> 12) & 3;
    s.blank = 0;
    s.turn++;
    const light = s.turn & 1, cream = (s.turn >> 1) & 1;
    let pick = 8 + ((h >>> 8) & 3) * 2 + cream;
    if (!light) {
      // the first deep one from a random place whose thread is not the ink of the last cloth's wide gaps, nor its wide gaps the next cloth's thread
      const last = s.pick * 5, next = 3 + (((s.turn + 1) >> 1) & 1), from = (h >>> 8) & 7;
      pick = from;
      for (let i = 7; i >= 0; i--) {
        const q = (from + i) & 7, w = q * 5;
        if (WAYS[w] !== WAYS[last + 3] && WAYS[w] !== WAYS[last + 4] && WAYS[w + 3] !== next && WAYS[w + 4] !== next) pick = q;
      }
    }
    s.way[s.id & 31] = s.pick = pick;
    const yarn = light ? 1 + cream : 0;
    s.law[s.id & 31] = RULES[Math.floor((s.rule + 2 - yarn) / 3) * 3 + yarn];
    // at the fold and at the edge by turns, up to three cells aside, and now and then at both
    if (s.edge) drop(s, aside), s.edge = 0;
    else {
      drop(s, half + aside), s.edge = 1;
      if (!(h & 3)) drop(s, 0);
    }
  }
  // a gap keeps the colour it opened with, and that goes by its width
  for (let a = 0, b = 0; a < NC; a = b) {
    const on = v2[a], w = o2[a];
    for (b = a + 1; b < NC && v2[b] === on && o2[b] === w; ) b++;
    let z = 0;
    if (!on) {
      const n = a ? b - a : 2 * b - 1, m = a ? (a + b - 1) >> 1 : 0, l = m ? m - 1 : 1, r = m < NC - 1 ? m + 1 : m;
      if (!v[m] && o[m] === w && ((!v[l] && o[l] === w) || (!v[r] && o[r] === w))) z = k[m];
      else z = n < 3 ? 1 : n < 7 ? 2 : n < 15 ? 3 : 4;
    }
    for (let i = a; i < b; i++) k2[i] = z, s.cell[to + i] = z + s.way[w & 31] * 8;
  }
  s.v = v2, s.v2 = v, s.o = o2, s.o2 = o, s.k = k2, s.k2 = k;
}
// everything in sight, woven over again from the same seeds
function again(s) {
  const from = s.y - 360;
  s.half = Math.floor(512 / s.c);
  s.g = Math.floor((from * 16) / s.c);
  s.v.fill(0), s.o.fill(0), s.k.fill(0);
  s.e = Math.floor(from / NAP) - 1;
  while (at(s, s.e) * 16 < s.g * s.c) s.e++;
  s.id = s.e * 8, s.turn = s.e, s.edge = s.blank = 0, s.pick = 8;
}

export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, a, b) => clip(Math.floor(v * 256), a, b);
  if (first) {
    s.seed = Math.floor(Math.random() * 4294967296) | 0;
    for (let i = 0; i < 3; i++) s.ph[i] = mixed(s.seed + 11 + i);
  }
  s.k3 = kn(kv[2], -256, 256);
  s.k4 = kn(kv[3], -256, 256);
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) {
    s.acc -= TICK;
    // the cloth does not run evenly: it is drawn on and let rest
    s.ph[0] += 11930465, s.ph[1] += 27682471, s.ph[2] += 30000000;
    s.f += 102 + ((sin(s.ph[0] >>> 16) * 30 + sin(s.ph[1] >>> 16) * 20) >> 14);
    s.y += s.f >> 8;
    s.f &= 255;
  }
  const rule = ((kn(kv[0], -256, 256) + 256) * 15) >> 8, k2 = kn(kv[1], 0, 1024), n = k2 >> 9 ? 1 : 0, c = CELL[n] + (((CELL[n + 1] - CELL[n]) * (k2 - 512 * n)) >> 9);
  if (s.y >= 1 << 26) s.y -= (1 << 26) - 8192, s.c = 0; // once in some weeks the cloth is cut and begun again
  if (c !== s.c || rule !== s.rule) s.c = c, s.rule = rule, again(s);
  while (s.g * s.c <= s.y * 16 + 15) weave(s);
}

export function draw(display, params) {
  const s = params.st, { c, k3, k4, cell, LUT, ROW, CX, LX, RX, CY, LY } = s;
  const tight = k4 < -24 ? -24 - k4 : 0, slack = k4 > 24 ? k4 - 24 : 0; // to 232
  if (tight !== s.tight) {
    s.tight = tight;
    for (let i = 0; i < 128; i++) {
      // the gaps come open one after another, first those that are the colour the thread turns
      const w = i >> 3, z = Math.min(4, i & 7), ink = WAYS[w * 5 + z], open = tight * 33 > ((w * 13 + z * 8) & 31) * 232 || (tight && ink === BARE[w]);
      LUT[i] = INK[!z && tight ? BARE[w] : z && open ? 0 : ink];
    }
  }
  // the pleat in cells, the line the cloth is folded along from top to bottom, and how far round the corner it goes
  const pleat = k3 < -12 ? Math.max(2, s.half + Math.floor(Math.floor(((k3 + 12) * 92) / 61) / c)) : 99;
  const mid = k3 > 12 ? Math.max(64, 128 - (((k3 - 12) * 71) >> 7)) : 128, round = k3 > 128 ? k3 - 128 : 0;
  const wave = (u) => (slack * (((16384 + sin((s.ph[2] >>> 16) + u * 1000)) * 5) >> 9)) >> 10;
  const place = (u) => {
    const i = Math.floor((u * 16 + (c >> 1)) / c);
    if (i <= pleat) return i;
    const j = i % (2 * pleat);
    return j > pleat ? 2 * pleat - j : j;
  };
  for (let x = 0; x < W; x++) {
    const u = x < 32 ? 31 - x : x - 32;
    CX[x] = place(u), LX[x] = wave(x - 32), RX[x] = (u * round) >> 7;
    CY[x] = place(x);
  }
  for (let y = 0; y < H; y++) LY[y] = wave(y - mid);
  const g0 = Math.floor((s.y * 16) / c), rest = s.y * 16 - g0 * c + (s.f >> 4);
  for (let d = 0; d < DEEP; d++) ROW[d] = ((g0 + Math.floor((rest - d * 16) / c)) & (NR - 1)) * NC;
  for (let y = 0; y < H; y++) {
    const d = y < mid ? mid - 1 - y : y - mid;
    for (let x = 0; x < W; x++) {
      const q = LUT[RX[x] > d ? cell[ROW[RX[x] + LY[y]] + CY[d]] : cell[ROW[d + LX[x]] + CX[x]]];
      if (q) display.setPixel(x, y, q >> 16, (q >> 8) & 255, q & 255);
    }
  }
}
