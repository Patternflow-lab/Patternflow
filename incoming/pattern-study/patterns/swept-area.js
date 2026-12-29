// ===== Patternflow pattern =====
// Title:   Swept Area
// Family:  sweptarea
// Idea:    draft
// Author:  patternflow-lab
// Date:    2026-12-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 777, sheet 779
// Round:   779
// ===============================
// @matrix 64x128
// @knobs Bend=-1..1, Rods=0..4, Stay=-1..1, Flash=0..1
// Buttons: K1 tap turns every joint over at once
//
// Knob 1: draft
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, N = W * H, RODS = 9, ENDS = 5 * RODS + 1, KEPT = 10, TICK = 16667; // nine rods, the most points a line can have, how many swings are remembered, and sixty steps a second for the knobs
const SLOT = 620000, SCORE = [1, 0, 1, 1, 0, 1, 1, 0], SWING = 450, OVER = 900; // the beat: eight places of so many millionths of a second, the ones with a swing in them, and how many thousandths a swing takes, and the one a tap asks for
const EASE = [0, 58, 117, 178, 242, 307, 375, 445, 518, 594, 674, 757, 845, 938, 1037, 1142, 1256, 1380, 1516, 1668, 1842, 2048, 2307, 2676, 4096]; // when a swing has done each twenty-fourth of its way, 4096 for all of its time, fast at first and slow at the end
const BEND = [1820, 5461, 10194, 16384, 21845], LONG = [256, 256, 256, 350, 470], BRIEF = [256, 256, 256, 220, 170], BEYOND = 38400; // K1's, how far a joint is bent, 65536 to a turn, how long the line is, and for how much less a swing is seen where there is a lot of it, of 256, and how far the two ends run on out of the panel, 256 to an LED
const LENS = [[216, 66, 26, 11, 6, 3, 1, 1, 0], [120, 50, 54, 28, 34, 14, 14, 7, 9], [45, 25, 41, 31, 50, 29, 40, 25, 43], [45, 25, 41, 31, 50, 29, 40, 25, 43], [45, 25, 41, 31, 50, 29, 40, 25, 43]], ROUND = [0, 0, 0, 160, 256], CURL = [256, 256, 256, 320, 430]; // K2's, how many LEDs long each rod is, how much of a rod goes into its corners, and how much farther a joint is bent for that, of 256
const LIFE = [800, 2600, 4600, 6400, 8600]; // K3's, how many thousandths of a second a swing is seen for
const SHEET = [256, 190, 60, 0, 0], WIRES = [0, 130, 230, 256, 256], LIMP = [0, 1500, 5000, 9500, 14000]; // K4's, how bright the sheet a swing leaves is, and the wires in it, of 256, and how far the joints that do not turn give way halfway through a swing, 65536 to a turn
const FULL = 96, REST = 72, DWELL = 24576, NEAR = 90, FAINT = 1280, MOST = 15360; // how much light is one, how much of it a pose the line has rested in gets, how much a sheet gets for the time it took, how slow is as slow as it matters, and the least and the most a sheet can get
const INK = [[0, 0, 0, 44, 4, 36, 190, 20, 110, 255, 140, 180, 255, 245, 245], [0, 0, 0, 2, 26, 14, 10, 120, 60, 150, 235, 120, 250, 255, 235]], CORE = [255, 250, 240]; // the two lights, one for each way a rod turns, from none to the most, and the line itself
const GIVE = [0, 256, 170, 128, 102, 85, 73, 64]; // how much a joint gives way, by how many joints off the one that turns is, of 256
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256], FAST = [6, 12, 6, 4];
const { min, max, abs } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const pick = (stops, at, bits) => { const i = min(stops.length - 2, at >> bits); return stops[i] + (((stops[i + 1] - stops[i]) * (at - (i << bits))) >> bits); };
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[(i + 1) & 255] - z) * (a & 255)) >> 8); }; // 16384 for one
const dice = (s) => (s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0) >>> 16;
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = { lit: [new Uint8Array(N), new Uint8Array(N)], ink: [new Uint8Array(768), new Uint8Array(768)], sine: ints(256), rod: ints(RODS), bend: 0, round: 0, limp: 0, x: [ints(ENDS), ints(ENDS)], y: [ints(ENDS), ints(ENDS)], glow: ints(ENDS), from: ints(KEPT), to: ints(KEPT), share: ints(KEPT), age: ints(KEPT), lasts: ints(KEPT), k: ints(4), want: ints(4), joints: 0, rot: 0, last: 0, before: 0, slot: 0, us: 0, tick: 0, seed: 0, first: 1, ask: 0 };
  let x = 268435456, y = 0;
  for (let i = 0; i < 256; i++) { // a turn in 256 steps, by turning the last step on
    s.sine[i] = (y + 8192) >> 14;
    const u = Math.floor((x * 16772163 - y * 411733) / 16777216);
    y = Math.floor((y * 16772163 + x * 411733) / 16777216), x = u;
  }
  for (let v = 0, left = 65536; v < 256; v++) { // light that is added up tends to a most and never gets there
    const at = min(1023, ((65536 - left) * 1075) >> 16), j = at >> 8, f = at & 255;
    for (let l = 0; l < 2; l++) for (let z = 0; z < 3; z++) s.ink[l][v * 3 + z] = (INK[l][j * 3 + z] * (256 - f) + INK[l][j * 3 + 3 + z] * f) >> 8;
    left -= (left * 1016) >> 16;
  }
  s.seed = Math.floor(Math.random() * 4294967296) >>> 0;
  s.joints = dice(s) & 510, s.rot = dice(s); // every joint is bent one way or the other
  for (let i = 0; i < KEPT; i++) s.age[i] = 99000000;
}
// How the rods lie for these knobs
function shape(s, bend, rods, long, limp) {
  s.limp = limp, s.bend = (bend * pick(CURL, rods, 8)) >> 8, s.round = pick(ROUND, rods, 8);
  const i = min(3, rods >> 8), f = rods - (i << 8);
  for (let r = 0; r < RODS; r++) s.rod[r] = ((LENS[i][r] * (256 - f) + LENS[i + 1][r] * f) * long) >> 8;
}
const shaped = (s) => shape(s, pick(BEND, s.k[0] + 256, 7), s.k[1], pick(LONG, s.k[0] + 256, 7), pick(LIMP, s.k[3], 6));
// The line `e` of 4096 of the way from the one set of joints to the other, with its middle in the middle of the panel. It gives back how many points it has
function pose(s, from, to, rot, e, w) {
  const { rod, bend, round } = s, X = s.x[w], Y = s.y[w];
  const turn = from ^ to, one = turn & (turn - 1) ? 0 : turn, late = one && s.limp ? ((wave(s, e * 8) * s.limp) >> 14) * (to & turn ? -1 : 1) : 0; // while one joint turns, the rest give way to it, the near ones most
  let n = 1, x = 0, y = 0, h = rot, mx = 0, my = 0, all = 0, t = 0;
  X[0] = 0, Y[0] = 0;
  const go = (l, a) => {
    const x0 = x, y0 = y;
    x += (wave(s, a + 16384) * l) >> 14, y += (wave(s, a) * l) >> 14;
    mx += ((x0 + x) >> 3) * (l >> 6), my += ((y0 + y) >> 3) * (l >> 6), all += l >> 6, X[n] = x, Y[n++] = y;
  };
  for (let r = 0; r < RODS; r++) {
    let next = 0;
    if (r < RODS - 1) { const a = ((from >> (r + 1)) & 1) * 2 - 1, b = ((to >> (r + 1)) & 1) * 2 - 1; next = ((a * 4096 + (b - a) * e) * bend) >> 12; if (late && one !== 1 << (r + 1)) next += (late * GIVE[abs(r + 1 - (31 - Math.clz32(one)))]) >> 8; }
    h += t;
    if (!round) go(rod[r], h);
    else { const f = (rod[r] * round) >> 10; go(f, h - ((3 * t) >> 3)), go(f, h - (t >> 3)), go(rod[r] - 4 * f, h), go(f, h + (next >> 3)), go(f, h + ((3 * next) >> 3)); }
    t = next;
  }
  mx = W * 128 - ((mx / all) | 0) * 4, my = H * 128 - ((my / all) | 0) * 4;
  for (let i = 0; i < n; i++) X[i] += mx, Y[i] += my;
  X[0] -= (wave(s, rot + 16384) * BEYOND) >> 14, Y[0] -= (wave(s, rot) * BEYOND) >> 14, X[n - 1] += (wave(s, h + 16384) * BEYOND) >> 14, Y[n - 1] += (wave(s, h) * BEYOND) >> 14; // the two ends run on out of the panel
  return n;
}
const count = (v) => { let n = 0; for (; v; v >>= 1) n += v & 1; return n; };
const spun = (from, to) => 2 * (count(to & ~from) - count(from & ~to)); // how far a swing turns the far end against the near one, in bends
// A swing begins: the joints go to `to`, and the two sides of the line share the turn so that its ends come to stand over one another
function swing(s, to, age, lasts) {
  const { from, share } = s, bend = s.bend, D = spun(s.joints, to);
  shape(s, BEND[2], 512, 256, 0); // whatever the knobs say, the choice is made for the line as it opens
  let best = 128, cost = 1 << 30;
  for (let z = 40; z <= 216; z += 16) {
    const n = pose(s, to, to, s.rot - ((D * s.bend * z) >> 8), 0, 0), dx = abs(s.x[0][n - 1] - s.x[0][0]), dy = abs(s.y[0][n - 1] - s.y[0][0]), c = ((abs(2 * dx - dy) * 256) / (dx + dy + 1) | 0) + (abs(z - 128) >> 1);
    if (c < cost) cost = c, best = z;
  }
  shaped(s);
  for (let i = KEPT - 1; i; i--) from[i] = from[i - 1], s.to[i] = s.to[i - 1], share[i] = share[i - 1], s.age[i] = s.age[i - 1], s.lasts[i] = s.lasts[i - 1];
  from[0] = s.joints, s.to[0] = to, share[0] = best, s.age[0] = age, s.lasts[0] = lasts;
  s.joints = to, s.rot = (s.rot - ((D * bend * best) >> 8)) & 65535;
}
function beat(s, age) {
  shape(s, BEND[2], 512, 256, 0), pose(s, s.joints, s.joints, s.rot, 0, 0);
  let j = 0, near = 1 << 30;
  for (let i = 0; i < 3; i++) { // of three joints, the one nearest the middle, and never one of the last two
    let t = 1 + ((dice(s) * (RODS - 1)) >> 16);
    while (t === s.last || t === s.before) t = 1 + (t % (RODS - 1));
    const off = abs(s.x[0][t] - W * 128) + abs(s.y[0][t] - H * 128);
    if (off < near) near = off, j = t;
  }
  shaped(s);
  s.before = s.last, s.last = j;
  swing(s, s.joints ^ (1 << j), age, SWING);
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, { k, want } = s, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]); if (s.first) k[i] = want[i]; }
  if (s.first) { // the last few beats have already been
    s.first = 0, shaped(s);
    for (let t = 9; t >= 0; t--) { for (let i = 0; i < KEPT; i++) s.age[i] += 900000; beat(s, 0); }
    for (let i = 0; i < KEPT; i++) s.age[i] += 300000;
    s.slot = 1, s.us = 420000;
  }
  const us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  s.tick += us;
  while (s.tick >= TICK) { s.tick -= TICK; for (let i = 0; i < 4; i++) { const d = want[i] - k[i]; k[i] += clip(((d / 6) | 0) || Math.sign(d), -FAST[i], FAST[i]); } }
  shaped(s);
  for (let i = 0; i < KEPT; i++) s.age[i] = min(99000000, s.age[i] + us);
  if (input && input.btnPressed && input.btnPressed[0]) s.ask = 1;
  s.us += us;
  if (s.us >= SLOT) {
    s.us -= SLOT, s.slot = (s.slot + 1) & 7;
    if (SCORE[s.slot] && !s.ask && s.age[0] >= s.lasts[0] * 1000) beat(s, s.us);
  }
  if (s.ask && s.age[0] >= s.lasts[0] * 1000) s.ask = 0, swing(s, s.joints ^ 510, 0, OVER);
}
// Where the edge between two points crosses the middle of a row, the same whichever end it is told from
function cross(x0, y0, x1, y1, at) {
  if (y0 > y1) { let t = x0; x0 = x1, x1 = t, t = y0, y0 = y1, y1 = t; }
  return x0 + (((((x1 - x0) * 4096) / (y1 - y0) | 0) * (at - y0)) >> 12);
}
// The ground one rod goes over in one step, from a-b to d-c, with so much light at the one end and so much at the other
const qx = [0, 0, 0, 0], qy = [0, 0, 0, 0], at = [0, 0, 0, 0];
function sheet(lit, i0, i1) {
  if (max(i0, i1) < 256) return;
  const top = max(0, (min(qy[0], qy[1], qy[2], qy[3]) + 127) >> 8), end = min(H - 1, (max(qy[0], qy[1], qy[2], qy[3]) - 129) >> 8);
  if (top > end || max(qx[0], qx[1], qx[2], qx[3]) < 128 || min(qx[0], qx[1], qx[2], qx[3]) > W * 256) return;
  const dx = (qx[1] - qx[0]) >> 4, dy = (qy[1] - qy[0]) >> 4, far = (dx * dx + dy * dy) >> 4, gx = far > 63 ? (((i1 - i0) * dx) / far) | 0 : 0, gy = far > 63 ? (((i1 - i0) * dy) / far) | 0 : 0, lo = min(i0, i1), hi = max(i0, i1);
  for (let y = top; y <= end; y++) {
    const Y = y * 256 + 128;
    let n = 0;
    for (let e = 0; e < 4; e++) {
      const f = (e + 1) & 3;
      if (qy[e] <= Y !== qy[f] <= Y) { let c = cross(qx[e], qy[e], qx[f], qy[f], Y), j = n++; for (; j && at[j - 1] > c; j--) at[j] = at[j - 1]; at[j] = c; }
    }
    for (let j = 0; j < n; j += 2) {
      const a = max(0, (at[j] + 127) >> 8), b = min(W - 1, (at[j + 1] - 129) >> 8);
      let v = i0 + ((gx * (a * 256 + 128 - qx[0])) >> 8) + ((gy * (Y - qy[0])) >> 8);
      for (let x = a, p = y * W + a; x <= b; x++, p++, v += gx) lit[p] = min(255, lit[p] + (clip(v, lo, hi) >> 8));
    }
  }
}
// One rod as a wire, a light in every column of it or in every row
function wire(x0, y0, x1, y1, put) {
  const dx = x1 - x0, dy = y1 - y0;
  if (abs(dx) >= abs(dy)) {
    if (!dx) return;
    const m = ((dy * 4096) / dx) | 0, a = max(0, (min(x0, x1) + 127) >> 8), b = min(W - 1, (max(x0, x1) - 129) >> 8);
    for (let x = a; x <= b; x++) put(x, (y0 + ((m * (x * 256 + 128 - x0)) >> 12)) >> 8, 0);
  } else {
    const m = ((dx * 4096) / dy) | 0, a = max(0, (min(y0, y1) + 127) >> 8), b = min(H - 1, (max(y0, y1) - 129) >> 8);
    for (let y = a; y <= b; y++) put((x0 + ((m * (y * 256 + 128 - y0)) >> 12)) >> 8, y, 1);
  }
}
export function draw(display, params) {
  const s = params.st, { lit, k, x, y, glow, ink, bend } = s, life = (pick(LIFE, k[2] + 256, 7) * pick(BRIEF, k[0] + 256, 7)) >> 8;
  const thin = pick(SHEET, k[3], 6), thread = pick(WIRES, k[3], 6), parts = s.round ? 5 : 1;
  lit[0].fill(0), lit[1].fill(0);
  for (let i = 0, rot = s.rot; i < KEPT; i++) { // from the last swing back, each from how the line lay before it
    const D = spun(s.from[i], s.to[i]), age = (s.age[i] / 1000) | 0, back = (D * bend * s.share[i]) >> 8, start = rot + back;
    rot = start;
    if (age >= life) break;
    const fade = (((life - age) * 256) / life) | 0, w = (fade * fade) >> 8, u = age >= s.lasts[i] ? 4096 : ((age * 4096) / s.lasts[i]) | 0, over = s.lasts[i] === OVER ? 1 : 2;
    let m = 4096 - u, a = 0;
    const done = 4096 - ((((m * m) >> 12) * m) >> 12), n = pose(s, s.from[i], s.to[i], start, 0, 0), gone = (e) => start - ((back * e) >> 12);
    const side = (p) => { let v = 0; for (let r = 1; r <= p; r++) v += ((s.to[i] >> r) & 1) - ((s.from[i] >> r) & 1); return 512 * v > D * s.share[i] ? 1 : 0; };
    const wires = (v, q) => { if (v) for (let p = 0; p < n - 1; p++) { const to = lit[side((p / parts) | 0)]; wire(x[q][p], y[q][p], x[q][p + 1], y[q][p + 1], (c, r) => { if (c >= 0 && r >= 0 && c < W && r < H) to[r * W + c] = min(255, to[r * W + c] + v); }); } };
    wires((REST * w) >> 8, 0);
    for (let q = over; q <= 24; q += over) {
      const from = ((q - over) * 4096 / 24) | 0, whole = (q * 4096 / 24) | 0, e = min(done, whole);
      if (e <= from) break;
      const b = 1 - a;
      pose(s, s.from[i], s.to[i], gone(e), e, b);
      if (thin) {
        const took = ((EASE[q] - EASE[q - over]) * (e - from) / (whole - from)) | 0;
        for (let p = 0; p < n; p++) {
          const dx = abs(x[b][p] - x[a][p]), dy = abs(y[b][p] - y[a][p]);
          glow[p] = (clip((DWELL * took / (max(dx, dy) + ((min(dx, dy) * 3) >> 3) + NEAR)) | 0, FAINT, MOST) * ((w * thin) >> 8)) >> 8;
        }
        for (let p = 0; p < n - 1; p++) {
          qx[0] = x[a][p], qy[0] = y[a][p], qx[1] = x[a][p + 1], qy[1] = y[a][p + 1], qx[2] = x[b][p + 1], qy[2] = y[b][p + 1], qx[3] = x[b][p], qy[3] = y[b][p];
          sheet(lit[side((p / parts) | 0)], glow[p], glow[p + 1]);
        }
      }
      if (e === whole && q < 24 && !(q & 1)) wires((((thread * w) >> 8) * FULL) >> 8, b);
      a = b;
    }
  }
  for (let r = 0, p = 0; r < H; r++) for (let c = 0; c < W; c++, p++) {
    const a = lit[0][p] * 3, b = lit[1][p] * 3;
    display.setPixel(c, r, min(255, ink[0][a] + ink[1][b]), min(255, ink[0][a + 1] + ink[1][b + 1]), min(255, ink[0][a + 2] + ink[1][b + 2]));
  }
  const m = 4096 - min(4096, ((s.age[0] / 1000 | 0) * 4096 / s.lasts[0]) | 0), e = 4096 - ((((m * m) >> 12) * m) >> 12), back = (spun(s.from[0], s.to[0]) * bend * s.share[0]) >> 8, n = pose(s, s.from[0], s.to[0], s.rot + back - ((back * e) >> 12), e, 0);
  const put = (c, r, down) => { for (let t = 0; t < 2; t++) { const X = down ? c - t : c, Y = down ? r : r - t; if (X >= 0 && Y >= 0 && X < W && Y < H) display.setPixel(X, Y, CORE[0], CORE[1], CORE[2]); } };
  for (let p = 0; p < n - 1; p++) wire(x[0][p], y[0][p], x[0][p + 1], y[0][p + 1], put);
}
