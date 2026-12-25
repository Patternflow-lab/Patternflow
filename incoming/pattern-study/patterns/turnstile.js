// ===== Patternflow pattern =====
// Title:   Turnstile
// Family:  wingtiles
// Fabric:  tiles
// Idea:    A wall of square tiles in three sizes, bone white on black, each carrying a pair of quarter rings, a bar between two dots or a ring and two dots, cut so that a small tile's ground runs into the figure of the larger one beside it and no seam shows; rings of quarter turns spread from one place after another and every tile they reach swings round, so loops open into snakes and snakes close into loops behind a green wake, and the whole wall is mirrored into a medallion that never holds the same face.
// Author:  patternflow-lab
// Date:    2026-12-25
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 695; Truchet's tiles in Smith's quarter-circle form, in the multi-scale form of Christopher Carlson (2018), where a tile a level down swaps figure and ground and grows a disc at each corner; each tile turned about its own centre by rings that reach only part of the wall, edges softened by the distance to each ring edge taken from squared distances without a root
// Round:   695
// ===============================
// @matrix 64x128
// @knobs Mirror=-1..1, Split=0..4, Stroke=-1..1, Bevel=0..1
//
// Knob 1: Mirror. How the wall is folded. At -1 it is not: one maze from edge to edge. Toward 0 a mirror comes in from the right and one from below until the wall is a medallion, the same in all four quarters. Past 0 the quarters fold again and again into a wallpaper of small repeats.
// Knob 2: Split. How far the tiles are cut up. At 0 eight great tiles, rings ten LEDs thick; at 2 three sizes side by side; at 4 a hundred and twenty-eight small ones, a fine lace.
// Knob 3: Stroke. How the figure is inked. At -1 only its outline, a drawing in white wire; at 0 solid; toward 1 it lifts off the wall and throws a green shadow down and to the right.
// Knob 4: Bevel. How the rings are cut. At 0 round, loops and bubbles; at 1 every quarter ring is a straight bar across the corner and every dot a diamond, so the wall is zigzags and lozenges.
// Buttons: K1 tap sends one fast ring out from the middle of the panel that turns every tile.

const W = 64, H = 128;
const TICK = 16667; // microseconds, 60 ticks a second
const NODES = 168; // 8 tiles of 32 LEDs, 32 of 16 and 128 of 8
const FIRST = [0, 8, 40], SIZE = [32, 16, 8], ACROSS = [2, 4, 8];
const TURN = 34; // ticks a quarter turn takes
const WAKE = 28; // ticks the green stays behind a ring
const RIPS = 4;
const BONE = [226, 230, 214], WAKE_INK = [24, 214, 112], SHADE = [0, 150, 84];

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

function newState() {
  const s = {
    seed: 1, acc: 0, now: 0, next: 12, split: -1, bevel: -1, a: 64, b: 128, k3: 0, leaves: 0,
    q: new Int8Array(NODES), kind: new Uint8Array(NODES), nx: new Uint8Array(NODES), ny: new Uint8Array(NODES), lv: new Uint8Array(NODES),
    cs: new Int32Array(NODES), sn: new Int32Array(NODES), leaf: new Uint8Array(NODES),
    cell: new Uint8Array(128), // the leaf over each 8-LED square
    wing: new Uint8Array(W * H), // how much of each LED a smaller tile's corner disc covers, and 64 more when that disc is white
    V: new Uint8Array(W * H), G: new Uint8Array(W * H), DIST: new Uint8Array(W * H),
    rx: new Int32Array(RIPS), ry: new Int32Array(RIPS), r0: new Int32Array(RIPS), rp: new Int32Array(RIPS), rr: new Int32Array(RIPS), rd: new Int32Array(RIPS), on: new Uint8Array(RIPS),
    FX: new Int32Array(W + 8), FY: new Int32Array(H + 8), LUT: new Int32Array(33 * 16), SHL: new Int32Array(33),
  };
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const n = x * x + y * y;
      let r = 0;
      while ((r + 1) * (r + 1) <= n) r++;
      s.DIST[y * W + x] = r;
    }
  for (let l = 0; l < 3; l++)
    for (let j = 0; j < ACROSS[l] * 2; j++)
      for (let i = 0; i < ACROSS[l]; i++) {
        const n = FIRST[l] + j * ACROSS[l] + i;
        s.lv[n] = l, s.nx[n] = i * SIZE[l] + (SIZE[l] >> 1), s.ny[n] = j * SIZE[l] + (SIZE[l] >> 1);
      }
  for (let v = 0; v <= 32; v++) {
    for (let g = 0; g < 16; g++) {
      const c = [0, 0, 0];
      for (let k = 0; k < 3; k++) c[k] = ((BONE[k] * (15 - g) + WAKE_INK[k] * g) * v) / (15 * 32) | 0;
      s.LUT[v * 16 + g] = (c[0] << 16) | (c[1] << 8) | c[2];
    }
    s.SHL[v] = (((SHADE[0] * v) >> 5) << 16) | (((SHADE[1] * v) >> 5) << 8) | ((SHADE[2] * v) >> 5);
  }
  return s;
}

// How far inside a disc of radius r (24ths of an LED) the point (dx, dy) lies, the disc cut toward a diamond by al of 256.
// inv is 65536 / 2r. The round part comes from the squared distance, which is exact at the edge and a little steep inside.
const disc = (dx, dy, r, inv, al) => {
  if (dx < 0) dx = -dx;
  if (dy < 0) dy = -dy;
  const round = ((r * r - dx * dx - dy * dy) * inv) >> 16, flat = ((r - dx - dy) * 181) >> 8;
  return ((256 - al) * round + al * flat) >> 8;
};
// How far inside the quarter ring about the corner at (dx, dy) = (0, 0): between a third and two thirds of the tile.
const ring = (dx, dy, size, al) => {
  if (dx < 0) dx = -dx;
  if (dy < 0) dy = -dy;
  const r1 = size * 8, r2 = size * 16, d2 = dx * dx + dy * dy, d1 = dx + dy;
  const inner = ((256 - al) * (((d2 - r1 * r1) * ((4096 / size) | 0)) >> 16) + al * (((d1 - r1) * 181) >> 8)) >> 8;
  const outer = ((256 - al) * (((r2 * r2 - d2) * ((2048 / size) | 0)) >> 16) + al * (((r2 - d1) * 181) >> 8)) >> 8;
  return inner < outer ? inner : outer;
};

// which tiles are whole, and what their corner discs cover
function cut(s, split, bevel) {
  const p0 = clip((split * 256) / 640 | 0, 0, 256), p1 = clip(((split - 230) * 256) / 790 | 0, 0, 256);
  s.leaf.fill(0), s.wing.fill(0);
  s.leaves = 0;
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < 2; i++) {
      const n0 = j * 2 + i;
      if ((mixed(s.seed + n0 * 7919) & 255) >= p0) {
        s.leaf[n0] = 1;
        for (let c = 0; c < 16; c++) s.cell[(j * 4 + (c >> 2)) * 8 + i * 4 + (c & 3)] = n0;
        continue;
      }
      for (let m = 0; m < 4; m++) {
        const i1 = i * 2 + (m & 1), j1 = j * 2 + (m >> 1), n1 = 8 + j1 * 4 + i1;
        if ((mixed(s.seed + n1 * 7919) & 255) >= p1) {
          s.leaf[n1] = 1;
          for (let c = 0; c < 4; c++) s.cell[(j1 * 2 + (c >> 1)) * 8 + i1 * 2 + (c & 1)] = n1;
          continue;
        }
        for (let c = 0; c < 4; c++) {
          const i2 = i1 * 2 + (c & 1), j2 = j1 * 2 + (c >> 1), n2 = 40 + j2 * 8 + i2;
          s.leaf[n2] = 1, s.cell[j2 * 8 + i2] = n2;
        }
      }
    }
  // a tile's four corner discs, a third of its side across, lie over every larger tile they reach
  for (let l = 1; l < 3; l++)
    for (let n = FIRST[l]; n < FIRST[l] + ACROSS[l] * ACROSS[l] * 2; n++) {
      if (!s.leaf[n]) continue;
      const size = SIZE[l], r = size * 8, inv = (4096 / size) | 0, reach = (size + 2) / 3 | 0;
      for (let c = 0; c < 4; c++) {
        const px = s.nx[n] + ((c & 1) ? size >> 1 : -(size >> 1)), py = s.ny[n] + ((c >> 1) ? size >> 1 : -(size >> 1));
        for (let y = Math.max(0, py - reach - 1); y < Math.min(H, py + reach + 1); y++)
          for (let x = Math.max(0, px - reach - 1); x < Math.min(W, px + reach + 1); x++) {
            if (s.lv[s.cell[(y >> 3) * 8 + (x >> 3)]] >= l) continue;
            const cov = clip(16 + ((disc((2 * x + 1 - 2 * px) * 12, (2 * y + 1 - 2 * py) * 12, r, inv, bevel) * 341) >> 8), 0, 32);
            if (cov) s.wing[y * W + x] = cov + (l === 1 ? 64 : 0);
          }
      }
    }
  for (let n = 0; n < NODES; n++) s.leaves += s.leaf[n];
}

// a ring that has run out leaves its quarter turn in every tile it reached
function settle(s, i) {
  for (let n = 0; n < NODES; n++) {
    const dx = s.nx[n] - s.rx[i], dy = s.ny[n] - s.ry[i];
    if (s.DIST[(dy < 0 ? -dy : dy) * W + (dx < 0 ? -dx : dx)] <= s.rr[i]) s.q[n] = (s.q[n] + s.rd[i]) & 3;
  }
  s.on[i] = 0;
}
function send(s, i, x, y, pace, reach, dir) {
  if (s.on[i]) settle(s, i);
  s.rx[i] = x, s.ry[i] = y, s.r0[i] = s.now, s.rp[i] = pace, s.rr[i] = reach, s.rd[i] = dir, s.on[i] = 1;
}

export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, a, b) => clip(Math.floor(v * 256), a, b);
  if (first) {
    s.seed = Math.floor(Math.random() * 4294967296) | 0;
    for (let n = 0; n < NODES; n++) {
      const h = mixed(s.seed + n * 31 + 5);
      s.q[n] = h & 3;
      // seven in ten carry two quarter rings, the rest a bar between two dots or one ring and two dots
      s.kind[n] = ((h >>> 8) & 255) < 180 ? 0 : ((h >>> 8) & 255) < 218 ? 1 : 2;
    }
  }
  const k1 = kn(kv[0], -256, 256), split = kn(kv[1], 0, 1024), bevel = kn(kv[3], 0, 256);
  s.k3 = kn(kv[2], -256, 256);
  s.a = k1 <= 0 ? 32 + ((-k1 * 32) >> 8) : 32 - ((k1 * 16) >> 8);
  s.b = k1 <= 0 ? 64 + ((-k1 * 64) >> 8) : 64 - ((k1 * 32) >> 8);
  if (split !== s.split || bevel !== s.bevel) s.split = split, s.bevel = bevel, cut(s, split, bevel);
  if (input && input.btnPressed && input.btnPressed[0]) {
    let old = 0;
    for (let i = 1; i < RIPS; i++) if (!s.on[i] || (s.on[old] && s.r0[i] < s.r0[old])) old = i;
    send(s, old, 32, 64, 110, 150, 1);
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) {
    s.acc -= TICK;
    s.now++;
    for (let i = 0; i < RIPS; i++) if (s.on[i] && (s.now - s.r0[i]) * 256 > s.rr[i] * s.rp[i] + (TURN > WAKE ? TURN : WAKE) * 256) settle(s, i);
    if (s.now >= s.next) {
      const h = Math.floor(Math.random() * 4294967296) >>> 0, g = Math.floor(Math.random() * 4294967296) >>> 0;
      s.next = s.now + 38 + (h & 63);
      let free = -1;
      for (let i = 0; i < RIPS; i++) if (!s.on[i] && free < 0) free = i;
      // somewhere on the part of the wall that shows, a ring that reaches 40 to 103 LEDs at 46 to 82 LEDs a second
      if (free >= 0) send(s, free, ((h >>> 8) & 63) % s.a, ((h >>> 14) & 127) % s.b, 186 + ((h >>> 21) & 127), 40 + (g & 63), g & 64 ? 1 : -1);
    }
  }
}

export function draw(display, params) {
  const s = params.st, { a, b, k3, V, G, FX, FY, LUT, SHL, wing, cell, DIST } = s, al = s.bevel;
  // where every tile stands in its turn
  for (let n = 0; n < NODES; n++) {
    if (!s.leaf[n]) continue;
    let ang = s.q[n] * 16384;
    for (let i = 0; i < RIPS; i++) {
      if (!s.on[i]) continue;
      const dx = s.nx[n] - s.rx[i], dy = s.ny[n] - s.ry[i], d = DIST[(dy < 0 ? -dy : dy) * W + (dx < 0 ? -dx : dx)];
      if (d > s.rr[i]) continue;
      const u = clip((((s.now - s.r0[i]) * 256 - d * s.rp[i]) / TURN) | 0, 0, 256);
      ang += s.rd[i] * ((u * u * (768 - 2 * u)) >> 10); // eased, 16384 at the end
    }
    s.cs[n] = sin(ang + 16384), s.sn[n] = sin(ang);
  }
  // the part of the wall that shows before it is mirrored: how white each LED is, of 32, and how green
  for (let y = 0; y < b; y++)
    for (let x = 0; x < a; x++) {
      const p = y * W + x, n = cell[(y >> 3) * 8 + (x >> 3)], l = s.lv[n], size = SIZE[l], hh = size * 12, w = size * 4;
      const lx = (2 * x + 1 - 2 * s.nx[n]) * 12, ly = (2 * y + 1 - 2 * s.ny[n]) * 12;
      const rx = (s.cs[n] * lx + s.sn[n] * ly) >> 12, ry = (s.cs[n] * ly - s.sn[n] * lx) >> 12;
      let f = ring(rx + hh, ry + hh, size, al);
      if (s.kind[n] === 0) {
        const g = ring(hh - rx, hh - ry, size, al);
        if (g > f) f = g;
      } else if (s.kind[n] === 1) {
        f = w - (rx < 0 ? -rx : rx);
        const g = disc(hh - (rx < 0 ? -rx : rx), ry, w, (8192 / size) | 0, al);
        if (g > f) f = g;
      } else {
        const g = disc(hh - rx, ry, w, (8192 / size) | 0, al), e = disc(rx, hh - ry, w, (8192 / size) | 0, al);
        if (g > f) f = g;
        if (e > f) f = e;
      }
      let v = clip(16 + ((f * 341) >> 8), 0, 32);
      if (l & 1) v = 32 - v;
      const wg = wing[p];
      if (wg) v = wg & 64 ? v + (((32 - v) * (wg & 63)) >> 5) : (v * (32 - (wg & 63))) >> 5;
      V[p] = v;
      let g = 0;
      if (v)
        for (let i = 0; i < RIPS; i++) {
          if (!s.on[i]) continue;
          const dx = x - s.rx[i], dy = y - s.ry[i], d = DIST[(dy < 0 ? -dy : dy) * W + (dx < 0 ? -dx : dx)];
          if (d > s.rr[i]) continue;
          const since = (s.now - s.r0[i]) * 256 - d * s.rp[i];
          if (since < 0 || since >= WAKE * 256) continue;
          // brightest just behind the ring, gone by its reach
          let e = (WAKE * 256 - since) >> 9; // 14 at the ring, falling
          e = (e * e) >> 4;
          const left = s.rr[i] - d;
          if (left < 12) e = (e * left) / 12 | 0;
          if (e > g) g = e;
        }
      G[p] = g;
    }
  for (let x = 0; x < W + 8; x++) {
    const m = x % (2 * a);
    FX[x] = m < a ? m : 2 * a - 1 - m;
  }
  for (let y = 0; y < H + 8; y++) {
    const m = y % (2 * b);
    FY[y] = (m < b ? m : 2 * b - 1 - m) * W;
  }
  const wire = k3 < 0 ? -k3 : 0, lift = k3 > 0 ? (k3 * 5 + 128) >> 8 : 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = FY[y] + FX[x];
      let v = V[p];
      if (wire) {
        // the outline: how far the whitest and the blackest of four neighbours are apart
        const r = V[FY[y] + FX[x + 1]], d = V[FY[y + 1] + FX[x]], c = V[FY[y + 1] + FX[x + 1]];
        let lo = v, hi = v;
        if (r < lo) lo = r;
        if (r > hi) hi = r;
        if (d < lo) lo = d;
        if (d > hi) hi = d;
        if (c < lo) lo = c;
        if (c > hi) hi = c;
        v = (v * (256 - wire) + (hi - lo) * wire) >> 8;
      }
      let q = LUT[v * 16 + G[p]];
      if (lift && v < 32 && x >= lift && y >= lift) q += SHL[(V[FY[y - lift] + FX[x - lift]] * (32 - v)) >> 5];
      if (q) display.setPixel(x, y, q >> 16, (q >> 8) & 255, q & 255);
    }
}
