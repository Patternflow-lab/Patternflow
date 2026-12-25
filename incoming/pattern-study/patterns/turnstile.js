// ===== Patternflow pattern =====
// Title:   Turnstile
// Family:  wingtiles
// Fabric:  tiles
// Idea:    A wall of square tiles in three sizes, cut so that a small tile's ground runs into the figure of the larger one beside it and no seam shows. Most tiles carry bent wire, a pair of quarter rings drawn in a bone line. The rest carry a straight bar or a cross, and those are panes of green glass. The wall slides under two mirrors that fold it into a medallion, and every second or two a ring spreads over it from somewhere: each tile it reaches swings a quarter turn, so loops open into snakes and a bar that lay across stands up, and the ring's own green runs along the lines behind it.
// Author:  patternflow-lab
// Date:    2026-12-25
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 695; Truchet's tiles in Smith's quarter-circle form, in the multi-scale form of Christopher Carlson (2018), where a tile a level down swaps figure and ground and grows a disc at each corner; here each tile is turned about its own centre by rings that reach only part of the wall, the wall is a torus that drifts under the mirrors, straight tiles share it with bent ones, and the line is drawn from how far each LED lies inside an edge, taken from squared distances without a root
// Round:   695
// ===============================
// @matrix 64x128
// @knobs Fold=-1..1, Split=0..4, Bend=-1..1, Stroke=-1..1
//
// Knob 1: Fold. How the wall is mirrored. At 0 one mirror stands upright and one lies level, and the wall is a medallion, the same in all four quarters. Toward -1 the upright one leaves and the level ones crowd to 8 LEDs apart: one strip repeated down the panel, which reads as chains hanging side by side. Toward 1 the level one leaves and the upright ones crowd instead, and the wall is bands lying one over another.
// Knob 2: Split. How far the tiles are cut up. At 0 eight great tiles in a heavy line; at 2 three sizes side by side; at 4 a hundred and twenty-eight small ones, a fine mesh.
// Knob 3: Bend. How many tiles are bent. At 1 all of them: wire curls and nothing else. At 0 one in seven is straight, a glass bar or a cross among the curls. At -1 every tile is straight, the discs at the corners are squares and the glass is pale: a lattice window.
// Knob 4: Stroke. How the figure is inked. At -1 a bare line and no glass. At 0 the line, and glass in the straight tiles. By 0.5 the line has filled into solid bone, and from there to 1 the figure lifts off the wall and throws a green shadow down and to the right.
// Buttons: K1 tap sends one fast ring out from where the mirrors cross, and it turns every tile.

const W = 64, H = 128;
const TICK = 16667; // microseconds, 60 ticks a second
const NODES = 168; // 8 tiles of 32 LEDs, 32 of 16 and 128 of 8
const FIRST = [0, 8, 40], SIZE = [32, 16, 8], ACROSS = [2, 4, 8];
const TURN = 30; // ticks a quarter turn takes
const RIPS = 4;
const BAND = 96; // the green behind a ring's front is this deep, in 8ths of an LED
const HW = [20, 15, 12]; // half the line's width on each size of tile, in 24ths of an LED
const DRIFT = 82, SWING = 123; // The wall slides one way at 0.8 LEDs a second and swings round that at 1.2, in 6144ths of an LED a tick,
const VEER = 9; // and the swing comes round once in two minutes (65536ths of a turn a tick), so the slide never comes back to where it was.
const BONE = [226, 230, 214], GLASS = [0, 96, 60], LIVE = [24, 222, 116], SHADE = [0, 150, 84];
const DIM = 8; // of 32: an LED this bright is glass, and above it the glass pales into bone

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
    seed: 1, acc: 0, now: 0, next: 12, split: -1, a: 32, b: 64, share: 220, sq: 0, k4: 0, ox: 0, oy: 0, head: 0, vx: 0, vy: 0,
    q: new Uint8Array(NODES), bend: new Uint8Array(NODES), sort: new Uint8Array(NODES), kind: new Uint8Array(NODES),
    nx: new Uint8Array(NODES), ny: new Uint8Array(NODES), lv: new Uint8Array(NODES),
    cs: new Int32Array(NODES), sn: new Int32Array(NODES), leaf: new Uint8Array(NODES), deep: new Uint8Array(8), salt: new Uint8Array(32),
    cell: new Uint8Array(128), // the leaf over each 8-LED square of the wall
    wings: new Uint8Array(128), // for each of those squares, which of its four corners carry a white disc (bits 0 to 3) and a black one (bits 4 to 7)
    post: new Uint8Array(128), // the same for each crossing of the 8-LED lines: 1 a white disc, 2 a black one
    V: new Uint8Array(W * H), G: new Uint8Array(W * H),
    F: new Int32Array(W), // how far inside the figure's edge each LED of the row in hand lies, in 24ths of an LED and no further than 127
    MAP: new Uint8Array(1536), // what that distance shows as, of 32, for each size of tile, bent and then straight
    DIST: new Uint16Array(33 * 65), // how far it is across and down, in 8ths of an LED
    rx: new Int32Array(RIPS), ry: new Int32Array(RIPS), r0: new Int32Array(RIPS), rp: new Int32Array(RIPS), rr: new Int32Array(RIPS), rd: new Int32Array(RIPS), on: new Uint8Array(RIPS),
    front: new Int32Array(RIPS), amp: new Int32Array(RIPS), PROF: new Uint8Array(BAND), RI: new Int32Array(RIPS), RB: new Int32Array(RIPS),
    XW: new Int32Array(W), XC: new Int32Array(W), XL: new Int32Array(W), YW: new Int32Array(H), YC: new Int32Array(H), YL: new Int32Array(H),
    FX: new Int32Array(W), FY: new Int32Array(H), LUT: new Int32Array(33 * 16), SHL: new Int32Array(33),
  };
  for (let y = 0; y <= 64; y++) {
    let r = 8 * y;
    for (let x = 0; x <= 32; x++) {
      const n = 64 * (x * x + y * y);
      while ((r + 1) * (r + 1) <= n) r++;
      s.DIST[y * 33 + x] = r;
    }
  }
  // behind the front: full within an LED of it, then falling away over eleven more
  for (let k = 0; k < BAND; k++) s.PROF[k] = k < 8 ? (k * 15 + 4) / 8 | 0 : ((BAND - k) * 15 / (BAND - 8)) | 0;
  for (let l = 0; l < 3; l++)
    for (let j = 0; j < ACROSS[l] * 2; j++)
      for (let i = 0; i < ACROSS[l]; i++) {
        const n = FIRST[l] + j * ACROSS[l] + i;
        s.lv[n] = l, s.nx[n] = i * SIZE[l] + (SIZE[l] >> 1), s.ny[n] = j * SIZE[l] + (SIZE[l] >> 1);
      }
  for (let v = 0; v <= 32; v++) {
    for (let g = 0; g < 16; g++) {
      const c = [0, 0, 0];
      // Dim light is green glass and bright light is bone. Behind a ring's front both turn the ring's green, and the glass brightens.
      const lit = clip(v + 3 * (v < 4 ? v : 4), 0, 32);
      for (let k = 0; k < 3; k++) {
        const base = v <= DIM ? (GLASS[k] * v * v) / (DIM * DIM) | 0 : (GLASS[k] * (32 - v) + BONE[k] * (v - DIM)) / (32 - DIM) | 0;
        c[k] = (base * (15 - g) + ((LIVE[k] * lit) >> 5) * g) / 15 | 0;
      }
      s.LUT[v * 16 + g] = (c[0] << 16) | (c[1] << 8) | c[2];
    }
    s.SHL[v] = (((SHADE[0] * v) >> 5) << 16) | (((SHADE[1] * v) >> 5) << 8) | ((SHADE[2] * v) >> 5);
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
  const p0 = clip((split * 256) / 640 | 0, 0, 256), p1 = clip(((split - 230) * 256) / 790 | 0, 0, 256);
  s.leaf.fill(0), s.post.fill(0);
  for (let n0 = 0; n0 < 8; n0++) s.deep[n0] = (mixed(s.seed + n0 * 7919) & 255) < p0 ? 1 : 0;
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < 2; i++) {
      const n0 = j * 2 + i;
      if (!s.deep[n0]) {
        s.leaf[n0] = 1;
        for (let c = 0; c < 16; c++) s.cell[(j * 4 + (c >> 2)) * 8 + i * 4 + (c & 3)] = n0;
        continue;
      }
      for (let m = 0; m < 4; m++) {
        const i1 = i * 2 + (m & 1), j1 = j * 2 + (m >> 1), n1 = 8 + j1 * 4 + i1;
        // A tile is cut twice only where every tile along its sides is cut once: a tile's discs mend the seam with a tile one size up, and no further.
        // The wall has no edge, so the tile past the last one is the first.
        let twice = (mixed(s.seed + n1 * 7919 + s.salt[n1 - 8] * 131) & 255) < p1;
        if (!s.deep[(j1 >> 1) * 2 + (((i1 + 3) & 3) >> 1)] || !s.deep[(j1 >> 1) * 2 + (((i1 + 1) & 3) >> 1)]) twice = false;
        if (!s.deep[(((j1 + 7) & 7) >> 1) * 2 + (i1 >> 1)] || !s.deep[(((j1 + 1) & 7) >> 1) * 2 + (i1 >> 1)]) twice = false;
        if (!twice) {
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
  // A cut tile has a disc a third of its side across at each corner, in its ground's colour, and the disc lies over every larger tile it reaches.
  for (let n = 8; n < NODES; n++) {
    if (!s.leaf[n]) continue;
    const h = SIZE[s.lv[n]] >> 1;
    for (let c = 0; c < 4; c++) {
      const i = ((s.nx[n] + ((c & 1) ? h : -h)) >> 3) & 7, j = ((s.ny[n] + ((c >> 1) ? h : -h)) >> 3) & 15;
      s.post[j * 8 + i] |= s.lv[n];
    }
  }
  for (let j = 0; j < 16; j++)
    for (let i = 0; i < 8; i++) {
      let m = 0;
      for (let c = 0; c < 4; c++) {
        const at = s.post[((j + (c >> 1)) & 15) * 8 + ((i + (c & 1)) & 7)];
        if (at & 1) m |= 1 << c;
        if (at & 2) m |= 16 << c;
      }
      s.wings[j * 8 + i] = m;
    }
}

// how far a place on the wall is from where a ring began, the short way round, in 8ths of an LED
const far = (s, i, x, y) => {
  let dx = x - s.rx[i], dy = y - s.ry[i];
  if (dx < 0) dx = -dx;
  if (dx > 32) dx = 64 - dx;
  if (dy < 0) dy = -dy;
  if (dy > 64) dy = 128 - dy;
  return s.DIST[dy * 33 + dx];
};
// a ring that has run out leaves its quarter turn in every tile it reached
function settle(s, i) {
  for (let n = 0; n < NODES; n++) if (far(s, i, s.nx[n], s.ny[n]) <= s.rr[i] * 8) s.q[n] = (s.q[n] + s.rd[i]) & 3;
  s.on[i] = 0;
}
// a ring from the place on the wall that shows x and y LEDs into the panel
function send(s, i, x, y, pace, reach, dir) {
  if (s.on[i]) settle(s, i);
  s.rx[i] = (((x * 24 + (s.ox >> 8)) / 24) | 0) & 63, s.ry[i] = (((y * 24 + (s.oy >> 8)) / 24) | 0) & 127;
  s.r0[i] = s.now, s.rp[i] = pace, s.rr[i] = reach, s.rd[i] = dir, s.on[i] = 1;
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
      s.q[n] = h & 3, s.sort[n] = (h >>> 8) & 255, s.bend[n] = (h >>> 16) & 255;
    }
    const h = mixed(s.seed + 77);
    s.head = h & 65535, s.ox = ((h >>> 16) & 63) * 6144, s.oy = ((h >>> 22) & 127) * 6144;
    const way = mixed(s.seed + 78) & 65535;
    s.vx = (sin(way + 16384) * DRIFT) >> 12, s.vy = (sin(way) * DRIFT) >> 12;
  }
  const k1 = kn(kv[0], -256, 256), split = kn(kv[1], 0, 1024), k3 = kn(kv[2], -256, 256);
  s.k4 = kn(kv[3], -256, 256);
  // how far apart the upright mirrors stand, and the level ones
  s.a = k1 <= 0 ? 32 + ((-k1 * 32) >> 8) : 32 - ((k1 * 24) >> 8);
  s.b = k1 <= 0 ? 64 - ((-k1 * 56) >> 8) : 64 + ((k1 * 64) >> 8);
  // how many tiles in 256 are bent, and how square the discs are
  s.share = k3 < 0 ? ((256 + k3) * 220) >> 8 : 220 + ((k3 * 36) >> 8);
  s.sq = k3 < 0 ? -k3 : 0;
  if (split !== s.split) s.split = split, cut(s, split);
  if (input && input.btnPressed && input.btnPressed[0]) {
    let old = 0;
    for (let i = 1; i < RIPS; i++) if (!s.on[i] || (s.on[old] && s.r0[i] < s.r0[old])) old = i;
    send(s, old, s.a < 64 ? s.a : 32, s.b < 128 ? s.b : 64, 110, 80, 1);
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) {
    s.acc -= TICK;
    s.now++;
    s.head = (s.head + VEER) & 65535;
    s.ox += s.vx + ((sin(s.head + 16384) * SWING) >> 12), s.oy += s.vy + ((sin(s.head) * SWING) >> 12);
    if (s.ox < 0) s.ox += 393216;
    if (s.ox >= 393216) s.ox -= 393216;
    if (s.oy < 0) s.oy += 786432;
    if (s.oy >= 786432) s.oy -= 786432;
    for (let i = 0; i < RIPS; i++) if (s.on[i] && (s.now - s.r0[i]) * 256 > s.rr[i] * s.rp[i] + TURN * 256) settle(s, i);
    if (s.now >= s.next) {
      const h = Math.floor(Math.random() * 4294967296) >>> 0, g = Math.floor(Math.random() * 4294967296) >>> 0;
      s.next = s.now + 70 + (h & 63);
      let free = -1;
      for (let i = 0; i < RIPS; i++) if (!s.on[i] && free < 0) free = i;
      // somewhere on the part of the wall that shows, a ring at 23 to 38 LEDs a second that reaches up to two thirds of the way round that part
      if (free >= 0) send(s, free, ((h >>> 8) & 63) % s.a, ((h >>> 14) & 127) % s.b, 400 + ((h >>> 21) & 255), 20 + (((g & 63) * (s.a + s.b)) >> 7), g & 64 ? 1 : -1);
      // Eight tiles are looked at, and any of them that is out of sight with three LEDs to spare is dealt again: its figure, its quarter,
      // and for a tile of the middle size whether it is cut once more. What slides back into view is not what slid out.
      const sx = ((s.ox >> 8) / 24) | 0, sy = ((s.oy >> 8) / 24) | 0;
      let again = 0;
      for (let k = 0; k < 8; k++) {
        const r = mixed(g + k * 977 + 1), n = r % NODES, size = SIZE[s.lv[n]];
        const dx = (s.nx[n] - (size >> 1) - 3 - sx) & 63, dy = (s.ny[n] - (size >> 1) - 3 - sy) & 127;
        if (!((dx > s.a && dx + size + 6 <= 64) || (dy > s.b && dy + size + 6 <= 128))) continue;
        s.q[n] = (r >>> 8) & 3, s.sort[n] = (r >>> 10) & 255, s.bend[n] = mixed(r + 0x51ed27) & 255;
        if (n >= 8 && n < 40) s.salt[n - 8] = (r >>> 18) & 255, again = 1;
      }
      if (again) cut(s, s.split);
    }
  }
}

export function draw(display, params) {
  const s = params.st, { a, b, sq, V, G, F, MAP, FX, FY, LUT, SHL, wings, cell, DIST, PROF, front, amp, RI, RB, XW, XC, XL, YW, YC, YL } = s;
  // Where every tile stands in its turn, and what it carries: a bent tile two quarter rings (0) or one ring and two dots (2),
  // a straight one a bar between two dots (1) or a cross (3).
  for (let n = 0; n < NODES; n++) {
    if (!s.leaf[n]) continue;
    s.kind[n] = s.bend[n] < s.share ? (s.sort[n] < 232 ? 0 : 2) : s.sort[n] < 128 ? 1 : 3;
    let ang = s.q[n] * 16384;
    for (let i = 0; i < RIPS; i++) {
      if (!s.on[i]) continue;
      const d = far(s, i, s.nx[n], s.ny[n]);
      if (d > s.rr[i] * 8) continue;
      const u = clip((((s.now - s.r0[i]) * 256 - ((d * s.rp[i]) >> 3)) / TURN) | 0, 0, 256);
      ang += s.rd[i] * ((u * u * (768 - 2 * u)) >> 10); // eased, 16384 at the end
    }
    s.cs[n] = sin(ang + 16384), s.sn[n] = sin(ang);
  }
  // How the figure is inked: how much of its body shows and how much of its edge. The Lab opens the knob a little past 0, and that is still 0.
  const k4 = s.k4, body = k4 <= 16 ? 0 : k4 >= 128 ? 256 : (((k4 - 16) * 256) / 112) | 0, edge = 256 - body, lift = k4 > 128 ? ((k4 - 128) * 6 + 128) >> 8 : 0;
  // A straight tile is glass behind its line, paler the straighter the wall is, and at the bottom of Stroke the glass is gone.
  let glass = 64 + ((sq * 80) >> 8);
  if (k4 < 0) glass = (glass * (256 + k4)) >> 8;
  if (glass < body) glass = body;
  // what an LED shows that lies e inside the figure's edge: the edge is a line, heavier on a larger tile
  for (let l = 0; l < 6; l++)
    for (let e = -127; e <= 127; e++) {
      const line = clip(16 + (((HW[l % 3] - (e < 0 ? -e : e)) * 341) >> 8), 0, 32), both = (ink(e) * (l < 3 ? body : glass) + line * edge) >> 8;
      MAP[l * 256 + 127 + e] = both > 32 ? 32 : both;
    }
  // How far each ring has come, in 8ths of an LED, and how strong its green still is: it thins out over the ring's last 16 LEDs,
  // and on a solid figure it is held to three eighths.
  const gain = 96 + ((160 * edge) >> 8);
  let live = 0;
  for (let i = 0; i < RIPS; i++) {
    amp[i] = 0;
    if (!s.on[i]) continue;
    front[i] = (((s.now - s.r0[i]) * 2048) / s.rp[i]) | 0;
    amp[i] = (clip(s.rr[i] * 8 - front[i], 0, 128) * gain) >> 11;
    if (amp[i]) live = 1;
  }
  // where on the wall each column and row of the panel looks: in 24ths of an LED, which 8-LED square, which LED
  for (let x = 0; x < a; x++) {
    let at = x * 24 + 12 + (s.ox >> 8);
    if (at >= 1536) at -= 1536;
    XW[x] = at, XC[x] = (at / 192) | 0, XL[x] = (at / 24) | 0;
  }
  for (let y = 0; y < b; y++) {
    let at = y * 24 + 12 + (s.oy >> 8);
    if (at >= 3072) at -= 3072;
    YW[y] = at, YC[y] = (at / 192) | 0, YL[y] = (at / 24) | 0;
  }
  // The part of the wall that shows before it is mirrored: how bright each LED is, of 32, and how much of a ring's green lies on it.
  // A row is taken a tile at a time, and along it the LED's place in the tile's own turned frame is two sums kept running.
  for (let y = 0; y < b; y++) {
    const cj = YC[y] * 8, yw = YW[y], ey = yw - YC[y] * 192;
    // the rings whose green crosses this row
    let nr = 0;
    if (live)
      for (let i = 0; i < RIPS; i++) {
        if (!amp[i]) continue;
        let dy = YL[y] - s.ry[i];
        if (dy < 0) dy = -dy;
        if (dy > 64) dy = 128 - dy;
        if (front[i] < DIST[dy * 33] || front[i] - BAND >= DIST[dy * 33 + 32]) continue;
        RI[nr] = i, RB[nr] = dy * 33, nr++;
      }
    let x = 0;
    while (x < a) {
      const cx = XC[x], c = cj + cx, n = cell[c], l = s.lv[n], size = SIZE[l], hh = size * 12, w = size * 4, kind = s.kind[n];
      const r1s = size * size * 64, r2s = size * size * 256, inv = (2048 / size) | 0, dot = (8192 / size) | 0;
      const lx = XW[x] - s.nx[n] * 24, ly = yw - s.ny[n] * 24, da = s.cs[n] * 24, db = s.sn[n] * 24;
      let ta = s.cs[n] * lx + s.sn[n] * ly, tb = s.cs[n] * ly - s.sn[n] * lx;
      const from = x, ex = XW[x] - cx * 192;
      let end = x + 1;
      while (end < a && XC[end] === cx) end++;
      for (; x < end; x++, ta += da, tb -= db) {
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
        } else {
          f = ring(rx + hh, ry + hh, r1s, r2s, inv);
          const g = disc(hh - rx, ry, w, dot), e = disc(rx, hh - ry, w, dot);
          if (g > f) f = g;
          if (e > f) f = e;
        }
        // a tile a level down has figure and ground the other way round
        if (l & 1) f = -f;
        F[x] = f < -127 ? -127 : f > 127 ? 127 : f;
        let g = 0;
        for (let k = 0; k < nr; k++) {
          const i = RI[k];
          let dx = XL[x] - s.rx[i];
          if (dx < 0) dx = -dx;
          if (dx > 32) dx = 64 - dx;
          const back = front[i] - DIST[RB[k] + dx];
          if (back < 0 || back >= BAND) continue;
          const e = (PROF[back] * amp[i]) >> 4;
          if (e > g) g = e;
        }
        G[y * W + x] = g;
      }
      // A smaller tile's corner disc joins what it lies on: the further inside of the two where the disc is white, the further outside
      // where it is black. White discs lie only on the largest tiles, black ones on those and the middle size.
      const m = l === 0 ? wings[c] : l === 1 ? wings[c] & 240 : 0;
      if (m)
        for (let k = 0; k < 4; k++) {
          const dy = k & 2 ? 192 - ey : ey, white = (m >> k) & 1 && dy < 164, black = (m >> k) & 16 && dy < 100;
          if (!white && !black) continue;
          for (let i = from, dx = k & 1 ? 192 - ex : ex; i < end; i++, dx += k & 1 ? -24 : 24) {
            let v = F[i];
            if (white && dx < 164) {
              const d = block(dx, dy, 128, 256, sq);
              if (d > v) v = d > 127 ? 127 : d;
            }
            if (black && dx < 100) {
              const d = -block(dx, dy, 64, 512, sq);
              if (d < v) v = d < -127 ? -127 : d;
            }
            F[i] = v;
          }
        }
      for (let i = from, at = (kind & 1 ? l + 3 : l) * 256 + 127; i < end; i++) V[y * W + i] = MAP[at + F[i]];
    }
  }
  for (let x = 0; x < W; x++) {
    const m = x % (2 * a);
    FX[x] = m < a ? m : 2 * a - 1 - m;
  }
  for (let y = 0; y < H; y++) {
    const m = y % (2 * b);
    FY[y] = (m < b ? m : 2 * b - 1 - m) * W;
  }
  for (let y = 0; y < H; y++) {
    const fy = FY[y];
    if (!lift || y < lift) {
      // nothing but the two layers and their colour
      for (let x = 0; x < W; x++) {
        const p = fy + FX[x], q = LUT[V[p] * 16 + G[p]];
        if (q) display.setPixel(x, y, q >> 16, (q >> 8) & 255, q & 255);
      }
      continue;
    }
    // the shadow: what stands lift LEDs up and to the left, on the LEDs the figure leaves dark
    const up = FY[y - lift];
    for (let x = 0; x < W; x++) {
      const p = fy + FX[x], v = V[p];
      let q = LUT[v * 16 + G[p]];
      if (v < 32 && x >= lift) q += SHL[(V[up + FX[x - lift]] * (32 - v)) >> 5];
      if (q) display.setPixel(x, y, q >> 16, (q >> 8) & 255, q & 255);
    }
  }
}
