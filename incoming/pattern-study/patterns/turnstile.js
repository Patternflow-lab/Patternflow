// ===== Patternflow pattern =====
// Title:   Turnstile
// Family:  wingtiles
// Fabric:  tiles
// Idea:    A wall of square tiles in three sizes. Each carries two quarter rings, and where a small tile meets a large one its ground runs into the large one's figure, so ribbons of light run unbroken across the whole wall between black channels. The wall stands still. Every few seconds a ring spreads from somewhere on it, and each tile the ring reaches swings a quarter or half turn into a new order: waves down the wall, rings inside rings, or a maze. A tile is brightest just after it turns and settles over seventeen seconds, and the colour runs from old gold on one side of the wall to rose on the other and comes round slowly.
// Author:  patternflow-lab
// Date:    2026-12-25
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 695; Truchet's tiles in Smith's quarter-circle form, in the multi-scale form of Christopher Carlson (2018), where a tile a level down swaps figure and ground and grows a disc at each corner; here each tile turns about its own centre when a ring reaches it, the ring leaves one of five orders behind it (every tile the same way, or turn and turn about, or by chance), and the figure is drawn from how far each LED lies inside an edge, taken from squared distances without a root
// Round:   695
// ===============================
// @matrix 64x128
// @knobs Order=-1..1, Split=0..4, Link=-1..1, Stroke=-1..1
//
// Knob 1: Order. What the wall is combed into. At 0 every ring leaves its own order behind it and the wall is a patchwork of them. Toward -1 more and more tiles are held facing one way, and at -1 every ribbon runs down the wall in waves. Toward 1 they are held turn and turn about, and at 1 the wall is rings inside rings. A tile the knob holds no longer turns when a ring passes; it only lights up.
// Knob 2: Split. How far the tiles are cut. At 0 two tiles of 64 LEDs and a ribbon as wide as a hand; at 2 tiles of 32 and of 16 side by side; at 4 thirty-two tiles of 16.
// Knob 3: Link. What a tile carries. At 0 two quarter rings. Toward -1 the tiles straighten one by one into bars and crosses and the discs at their corners square off, and at -1 the wall is a lattice. Toward 1 the arcs break into beads at the tile's sides, first one arc and then both, and at 1 the wall is dots and nothing on it turns.
// Knob 4: Stroke. How the figure is inked. At -1 a hairline and nothing inside it; at 0 a bright edge round a body lit to five eighths; at 1 the body as bright as its edge.
// Buttons: K1 tap sends a fast ring out from the middle of the wall. It turns every tile and brings the next of the five orders.

const W = 64, H = 128;
const TICK = 16667; // microseconds, 60 ticks a second
const NODES = 42; // 2 tiles of 64 LEDs, 8 of 32 and 32 of 16
const FIRST = [0, 2, 10], SIZE = [64, 32, 16], ACROSS = [1, 2, 4];
const RIPS = 3;
const HW = [22, 17, 14]; // half the bright edge's width on each size of tile, in 24ths of an LED
// what a ring leaves behind it: waves down to the right or down to the left, rings about every other crossing or about the others, a maze
const WAVE = 0, EVAW = 1, CIRC = 2, CRIC = 3, MAZE = 4;
const DIM = 8; // of 32: up to here an LED is the glow beside an edge, above it the body and then the edge
// the colours of the wall from one side to the other: gold, cream, blush, rose, raspberry
const HUES = [[255, 204, 48], [255, 224, 140], [255, 190, 190], [255, 112, 160], [240, 72, 124]];

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const SIN = new Int32Array(257); // Q12, Bhaskara's rational sine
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
// the whole part of a square root
const root = (n) => {
  let r = 0;
  for (let b = 1 << 12; b; b >>= 1) if ((r | b) * (r | b) <= n) r |= b;
  return r;
};

function newState() {
  const s = {
    seed: 1, acc: 0, now: 0, next: 12, split: -1, k1: 0, k3: -999, k4: -999, sq: 0, stale: 1, count: 0, taps: 0, hp: 0, hd: 0,
    lv: new Uint8Array(NODES), nx: new Uint8Array(NODES), ny: new Uint8Array(NODES), par: new Uint8Array(NODES),
    leaf: new Uint8Array(NODES), deep: new Uint8Array(2), salt: new Uint8Array(10),
    q: new Uint8Array(NODES), dom: new Uint8Array(NODES), rq: new Uint8Array(NODES), obey: new Uint8Array(NODES),
    bend: new Uint8Array(NODES), sort: new Uint8Array(NODES), kind: new Uint8Array(NODES),
    from: new Int32Array(NODES), to: new Int32Array(NODES), t0: new Int32Array(NODES), dur: new Int32Array(NODES), dirty: new Uint8Array(NODES),
    stamp: new Int32Array(NODES), lit: new Int32Array(NODES), glow: new Uint8Array(NODES),
    cell: new Uint8Array(32), // the leaf over each 16-LED square of the wall
    wings: new Uint8Array(32), // for each of those squares, which of its four corners carry a white disc (bits 0 to 3) and a black one (bits 4 to 7)
    post: new Uint8Array(32), // the same for each crossing of the 16-LED lines: 1 a white disc, 2 a black one
    was: new Uint8Array(64), // the two tables above as they stood before a cut
    V: new Uint8Array(W * H), // how bright each LED is, of 32
    F: new Int32Array(16), // how far inside the figure's edge each LED of the row in hand lies, in 24ths of an LED and no further than 127
    MAP: new Uint8Array(768), // what that distance shows as, of 32, for each size of tile
    rx: new Int32Array(RIPS), ry: new Int32Array(RIPS), r0: new Int32Array(RIPS), rp: new Int32Array(RIPS), rr: new Int32Array(RIPS),
    rt: new Int32Array(RIPS), rd: new Int32Array(RIPS), id: new Int32Array(RIPS), on: new Uint8Array(RIPS),
    RD: new Int32Array(RIPS * NODES), // how far each tile's middle is from where each ring began, in quarter LEDs
    LUT: new Int32Array(16 * 33), GX: new Int32Array(W), GY: new Int32Array(H),
  };
  for (let l = 0; l < 3; l++)
    for (let j = 0; j < ACROSS[l] * 2; j++)
      for (let i = 0; i < ACROSS[l]; i++) {
        const n = FIRST[l] + j * ACROSS[l] + i;
        s.lv[n] = l, s.nx[n] = i * SIZE[l] + (SIZE[l] >> 1), s.ny[n] = j * SIZE[l] + (SIZE[l] >> 1), s.par[n] = (i + j) & 1;
      }
  // Sixteen colours across the wall, and for each what a brightness of 0 to 32 shows as. The glow beside an edge is the colour deepened and
  // dim; from there the body pales toward the edge, which is the colour with a quarter of white in it.
  for (let row = 0; row < 16; row++) {
    const at = row * 4, k0 = (at / 15) | 0, f = at - k0 * 15, a = HUES[k0], b = HUES[k0 + 1 > 4 ? 4 : k0 + 1];
    for (let v = 0; v <= 32; v++) {
      let q = 0;
      for (let k = 0; k < 3; k++) {
        const c = ((a[k] * (15 - f) + b[k] * f) / 15) | 0, deep = k === 0 ? c : ((c * c) / 255) | 0, core = (c * 3 + 255) >> 2;
        const o = v <= DIM ? ((deep * 80 * v * v) / (255 * DIM * DIM)) | 0 : ((((deep * 80) / 255 | 0) * (32 - v) + core * (v - DIM)) / (32 - DIM)) | 0;
        q = (q << 8) | o;
      }
      s.LUT[row * 33 + v] = q;
    }
  }
  return s;
}

// How far inside a disc of radius r (24ths of an LED) the point (dx, dy) lies; inv is 65536 / 2r.
// It comes from the squared distance, which is right at the edge and needs no root.
const disc = (dx, dy, r, inv) => ((r * r - dx * dx - dy * dy) * inv) >> 16;
// How far inside the quarter ring about the corner at (dx, dy) = (0, 0), between a third and two thirds of the tile: the nearer of its two
// edges. r1s and r2s are the squares of those radii and inv is 65536 over twice the outer one, half what the inner one would take.
const ring = (dx, dy, r1s, r2s, inv) => {
  const d2 = dx * dx + dy * dy, inner = (d2 - r1s) * 2, outer = r2s - d2;
  return ((inner < outer ? inner : outer) * inv) >> 16;
};
// a disc drawn toward the square of the same width: sq of 256 is all the way
const block = (dx, dy, r, inv, sq) => {
  const round = disc(dx, dy, r, inv);
  if (!sq) return round;
  const ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
  return round + (((r - (ax > ay ? ax : ay) - round) * sq) >> 8);
};
// how white an LED is, of 32, that lies f inside an edge
const ink = (f) => clip(16 + ((f * 341) >> 8), 0, 32);

// which tiles are whole, and where their corner discs stand
function cut(s, split) {
  // Under 1.9 a tile of 64 may stand whole, and from 1 up a tile of 32 may be cut again. The knob sets the odds, and each tile's own number, which a ring deals again, says which.
  const p0 = clip(((split * 256) / 480) | 0, 0, 256), p1 = clip((((split - 256) * 256) / 700) | 0, 0, 256);
  for (let c = 0; c < 32; c++) s.was[c] = s.cell[c], s.was[32 + c] = s.wings[c];
  s.leaf.fill(0), s.post.fill(0);
  for (let n0 = 0; n0 < 2; n0++) s.deep[n0] = (mixed(s.seed + n0 * 7919 + s.salt[n0] * 131) & 255) < p0 ? 1 : 0;
  for (let j = 0; j < 2; j++) {
    if (!s.deep[j]) {
      s.leaf[j] = 1;
      for (let c = 0; c < 16; c++) s.cell[(j * 4 + (c >> 2)) * 4 + (c & 3)] = j;
      continue;
    }
    for (let m = 0; m < 4; m++) {
      const i1 = m & 1, j1 = j * 2 + (m >> 1), n1 = 2 + j1 * 2 + i1;
      // A tile is cut twice only where the tiles above and below it are cut once: a tile's discs mend the seam with a tile one size up, and no further.
      let twice = (mixed(s.seed + n1 * 7919 + s.salt[n1] * 131) & 255) < p1;
      if (!s.deep[((j1 + 3) & 3) >> 1] || !s.deep[((j1 + 1) & 3) >> 1]) twice = false;
      if (!twice) {
        s.leaf[n1] = 1;
        for (let c = 0; c < 4; c++) s.cell[(j1 * 2 + (c >> 1)) * 4 + i1 * 2 + (c & 1)] = n1;
        continue;
      }
      for (let c = 0; c < 4; c++) {
        const i2 = i1 * 2 + (c & 1), j2 = j1 * 2 + (c >> 1), n2 = 10 + j2 * 4 + i2;
        s.leaf[n2] = 1, s.cell[j2 * 4 + i2] = n2;
      }
    }
  }
  // A cut tile has a disc a third of its side across at each corner, in its ground's colour, and the disc lies over every larger tile it reaches.
  for (let n = 2; n < NODES; n++) {
    if (!s.leaf[n]) continue;
    const h = SIZE[s.lv[n]] >> 1;
    for (let c = 0; c < 4; c++) {
      const i = ((s.nx[n] + ((c & 1) ? h : -h)) >> 4) & 3, j = ((s.ny[n] + ((c >> 1) ? h : -h)) >> 4) & 7;
      s.post[j * 4 + i] |= s.lv[n];
    }
  }
  for (let j = 0; j < 8; j++)
    for (let i = 0; i < 4; i++) {
      let m = 0;
      for (let c = 0; c < 4; c++) {
        const at = s.post[((j + (c >> 1)) & 7) * 4 + ((i + (c & 1)) & 3)];
        if (at & 1) m |= 1 << c;
        if (at & 2) m |= 16 << c;
      }
      s.wings[j * 4 + i] = m;
    }
  // only the tiles whose squares changed hands or changed discs are drawn again
  for (let c = 0; c < 32; c++) if (s.was[c] !== s.cell[c] || s.was[32 + c] !== s.wings[c]) s.dirty[s.cell[c]] = 1;
}

// What a tile carries. Link under 0 straightens tiles one by one into bars (1) and crosses (3); over 0 it breaks their two arcs (0),
// first one (2) and then both (4), into beads.
const sortOf = (s, n) => {
  const k3 = s.k3, b = s.bend[n];
  return k3 < 0 ? (b < 256 + k3 ? 0 : s.sort[n] < 200 ? 1 : 3) : b < k3 ? 4 : b < 2 * k3 ? 2 : 0;
};
// Which way a tile faces, 0 or 1: the way the Order knob holds it, or the way the last ring left it.
const facing = (s, n) => {
  const k = s.k1 < 0 ? -s.k1 : s.k1, type = s.obey[n] < k ? (s.k1 < 0 ? WAVE : CIRC) : s.dom[n];
  return type === WAVE ? 0 : type === EVAW ? 1 : type === CIRC ? s.par[n] : type === CRIC ? s.par[n] ^ 1 : s.rq[n];
};
// where a tile stands in its turn, in 65536ths of a turn: eased from where it was to where it is going
const angle = (s, n) => {
  if (!s.dur[n]) return s.to[n];
  const u = clip((((s.now - s.t0[n]) * 256) / s.dur[n]) | 0, 0, 256);
  return s.from[n] + ((((s.to[n] - s.from[n]) >> 4) * ((u * u * (768 - 2 * u)) >> 10)) >> 10);
};
function turn(s, n, quarters, dur) {
  // a cross or four beads look the same a quarter on, so they are not seen to turn
  if (s.kind[n] > 2) s.to[n] = (s.to[n] + quarters * 16384) & 65535, s.from[n] = s.to[n], s.dur[n] = 0, s.dirty[n] = 1;
  else s.from[n] = angle(s, n), s.to[n] += quarters * 16384, s.t0[n] = s.now, s.dur[n] = dur;
}
// a ring from (x, y) at pace sixty-fourths of an LED a tick, out to reach LEDs
function send(s, i, x, y, pace, reach, type, dir) {
  s.rx[i] = x, s.ry[i] = y, s.r0[i] = s.now, s.rp[i] = pace, s.rr[i] = reach, s.rt[i] = type, s.rd[i] = dir, s.on[i] = 1, s.id[i] = ++s.count;
  for (let n = 0; n < NODES; n++) s.RD[i * NODES + n] = root(16 * ((s.nx[n] - x) * (s.nx[n] - x) + (s.ny[n] - y) * (s.ny[n] - y)));
}

export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, a, b) => clip(Math.floor(v * 256), a, b);
  const k1 = kn(kv[0], -256, 256), split = kn(kv[1], 0, 1024), k3 = kn(kv[2], -256, 256), k4 = kn(kv[3], -256, 256);
  s.k1 = k1;
  if (first) {
    s.seed = Math.floor(Math.random() * 4294967296) | 0;
    // The wall opens combed into waves, each tile somewhere along its seventeen seconds of settling.
    for (let n = 0; n < NODES; n++) {
      const h = mixed(s.seed + n * 31 + 5);
      s.lit[n] = -(((h >>> 2) & 15) << 6), s.rq[n] = h & 1, s.sort[n] = (h >>> 8) & 255, s.bend[n] = (h >>> 16) & 255, s.obey[n] = (h >>> 24) & 255, s.dom[n] = WAVE;
      s.q[n] = facing(s, n), s.to[n] = s.from[n] = s.q[n] * 16384;
    }
    const h = mixed(s.seed + 77);
    s.hp = h & 65535, s.hd = (h >>> 16) & 65535;
  }
  if (k3 !== s.k3 || k4 !== s.k4) {
    s.k3 = k3, s.k4 = k4, s.sq = k3 < 0 ? -k3 : 0, s.stale = 1;
    for (let n = 0; n < NODES; n++) s.kind[n] = sortOf(s, n), s.dirty[n] = 1;
  }
  if (split !== s.split) s.split = split, cut(s, split), s.dirty.fill(1);
  if (input && input.btnPressed && input.btnPressed[0]) {
    let old = 0;
    for (let i = 1; i < RIPS; i++) if (!s.on[i] || (s.on[old] && s.r0[i] < s.r0[old])) old = i;
    send(s, old, 32, 64, 48, 80, s.taps++ % 5, 1);
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) {
    s.acc -= TICK;
    s.now++;
    s.hp = (s.hp + 9) & 65535, s.hd = (s.hd + 5) & 65535;
    let again = 0;
    for (let i = 0; i < RIPS; i++) {
      if (!s.on[i]) continue;
      const f = ((s.now - s.r0[i]) * s.rp[i]) >> 4, held = s.k1 < 0 ? -s.k1 : s.k1;
      for (let n = 0; n < NODES; n++) {
        const d = s.RD[i * NODES + n];
        if (s.stamp[n] === s.id[i] || d > f || d > s.rr[i] * 4) continue;
        // The ring deals the tile again: its order, what it carries, and for the two larger sizes whether it is cut.
        const r = mixed(s.seed + s.id[i] * 131 + n);
        s.stamp[n] = s.id[i], s.lit[n] = s.now, s.dom[n] = s.rt[i], s.rq[n] = r & 1, s.bend[n] = (r >>> 8) & 255, s.sort[n] = (r >>> 16) & 255;
        s.kind[n] = sortOf(s, n), s.dirty[n] = 1;
        if (n < 10) s.salt[n] = r >>> 24, again = 1;
        // It turns a quarter into its new place, or half way round if it already stands there. A tile the Order knob holds stays as it is.
        const nq = facing(s, n);
        if (nq !== s.q[n]) turn(s, n, s.rd[i], 76);
        else if (s.obey[n] >= held) turn(s, n, 2 * s.rd[i], 108);
        s.q[n] = nq;
      }
      if (f > s.rr[i] * 4) s.on[i] = 0;
    }
    for (let n = 0; n < NODES; n++) {
      // the Order knob takes hold of a tile or lets it go: it swings a quarter and lights up
      const nq = facing(s, n);
      if (nq !== s.q[n]) s.q[n] = nq, s.lit[n] = s.now, turn(s, n, s.obey[n] & 1 ? 1 : -1, 30);
      // a tile is brightest when it has just turned, and settles to three quarters of that in seventeen seconds
      const g = clip((s.now - s.lit[n]) >> 6, 0, 15);
      if (g !== s.glow[n]) s.glow[n] = g, s.dirty[n] = 1;
      if (s.dur[n] && s.now - s.t0[n] >= s.dur[n]) s.dur[n] = 0, s.to[n] &= 65535, s.from[n] = s.to[n], s.dirty[n] = 1;
    }
    if (again) cut(s, s.split);
    if (s.now >= s.next) {
      const h = Math.floor(Math.random() * 4294967296) >>> 0, g = Math.floor(Math.random() * 4294967296) >>> 0;
      s.next = s.now + 150 + (h & 127);
      let free = -1;
      for (let i = 0; i < RIPS; i++) if (!s.on[i] && free < 0) free = i;
      // From somewhere on the wall, at 16 to 30 LEDs a second and out to 32 to 95 LEDs, a ring that brings another order than the one it starts in.
      if (free >= 0) {
        const x = (h >>> 8) & 63, y = (h >>> 14) & 127;
        send(s, free, x, y, 17 + ((h >>> 21) & 15), 32 + (g & 63), (s.dom[10 + (y >> 4) * 4 + (x >> 4)] + 1 + (((g >>> 8) & 255) % 4)) % 5, g & 0x10000 ? 1 : -1);
      }
    }
  }
}

// one tile into V, turned to ang
function paint(s, n, ang) {
  const { V, F, MAP, wings, sq } = s;
  const l = s.lv[n], size = SIZE[l], hh = size * 12, w = size * 4, kind = s.kind[n];
  const r1s = size * size * 64, r2s = size * size * 256, inv = (2048 / size) | 0, dot = (8192 / size) | 0;
  const cs = sin(ang + 16384), sn = sin(ang), da = cs * 24, db = sn * 24;
  const x0 = s.nx[n] - (size >> 1), y0 = s.ny[n] - (size >> 1), cells = size >> 4;
  const at = l * 256 + 127, gain = 256 - s.glow[n] * 4;
  for (let cj = 0; cj < cells; cj++)
    for (let ci = 0; ci < cells; ci++) {
      // White discs lie only on the largest tiles, black ones on those and the middle size.
      const c = ((y0 >> 4) + cj) * 4 + (x0 >> 4) + ci, m = l === 0 ? wings[c] : l === 1 ? wings[c] & 240 : 0;
      const lx = (ci * 16 - (size >> 1)) * 24 + 12;
      for (let yy = 0; yy < 16; yy++) {
        // along a row the LED's place in the tile's own turned frame is two sums kept running
        const ly = (cj * 16 + yy - (size >> 1)) * 24 + 12, ey = yy * 24 + 12;
        let ta = cs * lx + sn * ly, tb = cs * ly - sn * lx;
        for (let xx = 0; xx < 16; xx++, ta += da, tb -= db) {
          const rx = ta >> 12, ry = tb >> 12;
          let f;
          if (kind === 0) {
            // two quarter rings about opposite corners: only the nearer one can light this LED
            f = rx + ry > 0 ? ring(hh - rx, hh - ry, r1s, r2s, inv) : ring(rx + hh, ry + hh, r1s, r2s, inv);
          } else if (kind === 1) {
            const ax = rx < 0 ? -rx : rx, g = block(hh - ax, ry, w, dot, sq);
            f = w - ax;
            if (g > f) f = g;
          } else if (kind === 3) {
            const ax = rx < 0 ? -rx : rx, ay = ry < 0 ? -ry : ry;
            f = w - (ax < ay ? ax : ay);
          } else if (kind === 2) {
            f = ring(rx + hh, ry + hh, r1s, r2s, inv);
            const g = disc(hh - rx, ry, w, dot), e = disc(rx, hh - ry, w, dot);
            if (g > f) f = g;
            if (e > f) f = e;
          } else {
            const g = disc(hh - (rx < 0 ? -rx : rx), ry, w, dot);
            f = disc(rx, hh - (ry < 0 ? -ry : ry), w, dot);
            if (g > f) f = g;
          }
          // a tile a level down has figure and ground the other way round
          if (l & 1) f = -f;
          F[xx] = f < -127 ? -127 : f > 127 ? 127 : f;
        }
        // A smaller tile's corner disc joins what it lies on: the further inside of the two where the disc is white, the further outside where it is black.
        if (m)
          for (let k = 0; k < 4; k++) {
            const dy = k & 2 ? 384 - ey : ey, white = (m >> k) & 1 && dy < 292, black = (m >> k) & 16 && dy < 164;
            if (!white && !black) continue;
            for (let i = 0, dx = k & 1 ? 372 : 12; i < 16; i++, dx += k & 1 ? -24 : 24) {
              let v = F[i];
              if (white && dx < 292) {
                const d = block(dx, dy, 256, 128, sq);
                if (d > v) v = d > 127 ? 127 : d;
              }
              if (black && dx < 164) {
                const d = -block(dx, dy, 128, 256, sq);
                if (d < v) v = d < -127 ? -127 : d;
              }
              F[i] = v;
            }
          }
        const p = (y0 + cj * 16 + yy) * W + x0 + ci * 16;
        for (let i = 0; i < 16; i++) V[p + i] = (MAP[at + F[i]] * gain) >> 8;
      }
    }
}

export function draw(display, params) {
  const s = params.st, { V, MAP, LUT, GX, GY } = s;
  if (s.stale) {
    s.stale = 0;
    // What an LED shows that lies e inside the figure's edge: the edge is a bright line, heavier on a larger tile, with a glow beside it,
    // and inside it the body. The Lab opens Stroke a little past 0, and that is still 0.
    const k4 = s.k4, body = k4 <= 16 ? 160 + (((k4 < 0 ? k4 : 0) * 160) >> 8) : 160 + ((((k4 - 16) * 96) / 240) | 0);
    const thin = k4 < 0 ? (-k4 * 3) >> 8 : 0, soft = k4 < 0 ? 256 + k4 : 256;
    for (let l = 0; l < 3; l++)
      for (let e = -127; e <= 127; e++) {
        const a = e < 0 ? -e : e, line = clip(16 + (((HW[l] - thin - a) * 341) >> 8), 0, 32);
        const halo = a < 72 ? (((72 - a) * (72 - a) * 7 * soft) / (72 * 72 * 256)) | 0 : 0;
        let v = ((ink(e) * body) >> 8) + line;
        if (halo > v) v = halo;
        MAP[l * 256 + 127 + e] = v > 32 ? 32 : v;
      }
  }
  // only the tiles that are turning, or that changed since the last frame, are worked out again
  for (let n = 0; n < NODES; n++) {
    if (!s.leaf[n] || !(s.dirty[n] || s.dur[n])) continue;
    paint(s, n, angle(s, n));
    s.dirty[n] = 0;
  }
  // The colour runs across the wall. Which way it runs comes round in three and a half minutes, and where its middle lies swings between gold and rose in two.
  const gx = (sin(s.hd + 16384) * 3) >> 5, gy = (sin(s.hd) * 3) >> 6, base = 7 * 4096 + 2048 + sin(s.hp) * 5;
  for (let x = 0; x < W; x++) GX[x] = (x - 32) * gx;
  for (let y = 0; y < H; y++) GY[y] = base + (y - 64) * gy;
  for (let y = 0; y < H; y++) {
    const gy0 = GY[y];
    for (let x = 0; x < W; x++) {
      const v = V[y * W + x];
      if (!v) continue;
      const q = LUT[clip((gy0 + GX[x]) >> 12, 0, 15) * 33 + v];
      if (q) display.setPixel(x, y, q >> 16, (q >> 8) & 255, q & 255);
    }
  }
}
