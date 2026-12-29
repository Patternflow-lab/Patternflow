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
// @knobs Bend=-1..1, Rods=0..4, Stay=-1..1, Drift=-1..1
// Buttons: K1 tap turns every joint over at once
//
// Knob 1: draft
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, N = W * H, RODS = 9, ENDS = 3 * RODS + 1, KEPT = 9, TICK = 16667; // nine rods, the most points a line can have, how many swings are remembered, and sixty steps a second for the knobs
const SLOT = 620000, SCORE = [1, 0, 1, 1, 0, 1, 1, 0], SWING = 450, OVER = 900; // the beat: eight places of so many millionths of a second, the ones with a swing in them, and how many thousandths a swing takes, and the one a tap asks for
const EASE = [0, 58, 117, 178, 242, 307, 375, 445, 518, 594, 674, 757, 845, 938, 1037, 1142, 1256, 1380, 1516, 1668, 1842, 2048, 2307, 2676, 4096]; // when a swing has done each twenty-fourth of its way, 4096 for all of its time, fast at first and slow at the end
const BEND = [1820, 5461, 10194, 13300, 16384], LONG = [256, 256, 256, 290, 330], BRIEF = [256, 256, 256, 200, 140], BEYOND = 38400; // K1's, how far a joint is bent, 65536 to a turn, how long the line is, and for how much less a swing is seen where there is a lot of it, of 256, and how far the two ends run on out of the panel, 256 to an LED
const LENS = [[216, 66, 26, 11, 6, 3, 1, 1, 0], [120, 50, 54, 28, 34, 14, 14, 7, 9], [45, 25, 41, 31, 50, 29, 40, 25, 43], [45, 25, 41, 31, 50, 29, 40, 25, 43], [45, 25, 41, 31, 50, 29, 40, 25, 43]], ROUND = [0, 0, 0, 110, 190], CURL = [256, 256, 256, 320, 430], BUSY = [256, 256, 256, 190, 100], SHUT = 16800; // K2's, how many LEDs long each rod is, how much of a rod goes into its corners, and how much farther a joint is bent for that, of 256
const LIFE = [1600, 2900, 4600, 4900, 5200], HOLD = [256, 290, 360, 560, 1000]; // K3's, how many thousandths of a second a swing is seen for
const DRIFT = [0, 0, 0, 4200, 8800], TOWARD = [-229, -115], DEEP = [520, 220, 44, 0, 0], AWAY = [164, 138, 230, 200, 240]; // K4's, how far what a swing left has gone in 1024 thousandths of a second, 256 to an LED, which way, across and down, 256 for all of it, and how fast it goes back into the panel, 256 for as deep in that time as makes it half as large
const REST = 60, THREAD = 8, DWELL = 24576, NEAR = 90, FAINT = 2048, MOST = 13000, EVEN = [5200, -3600], BLINK = 20, BLUR = 70000, BARE = 44; // how much light is one, how much of it a pose the line has rested in gets, how much a sheet gets for the time it took, how slow is as slow as it matters, and the least and the most a sheet can get
const INK = [[0, 0, 0, 44, 4, 36, 190, 20, 110, 255, 140, 180, 255, 245, 245], [0, 0, 0, 34, 18, 0, 205, 120, 8, 255, 212, 96, 255, 250, 225]], CORE = [255, 250, 240]; // the two lights, one for each way a rod turns, from none to the most, and the line itself
const LOW = [-256, 0, -256, -256], HIGH = [256, 1024, 256, 256], FAST = [6, 12, 6, 5], SHY = [112, 30, 0, 36], LEAST = 245;
const { min, max, abs } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const pick = (stops, at, bits) => { const i = min(stops.length - 2, at >> bits); return stops[i] + (((stops[i + 1] - stops[i]) * (at - (i << bits))) >> bits); };
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[(i + 1) & 255] - z) * (a & 255)) >> 8); }; // 16384 for one
const dice = (s) => (s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0) >>> 16;
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = { lit: [new Uint8Array(N), new Uint8Array(N)], ink: [new Uint8Array(768), new Uint8Array(768)], sine: ints(256), rod: ints(RODS), bend: 0, round: 0, drift: 0, deep: 0, x: [ints(ENDS), ints(ENDS)], y: [ints(ENDS), ints(ENDS)], glow: ints(ENDS), from: ints(KEPT), to: ints(KEPT), share: ints(KEPT), age: ints(KEPT), lasts: ints(KEPT), k: ints(4), want: ints(4), joints: 0, rot: 0, last: 0, before: 0, slot: 0, us: 0, tick: 0, loose: 0, wait: ints(2).fill(1000000), seen: 0, seed: 0, first: 1, ask: 0 };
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
function shape(s, bend, rods, long) {
  s.bend = min(SHUT, (bend * pick(CURL, rods, 8)) >> 8), s.round = pick(ROUND, rods, 8);
  const i = min(3, rods >> 8), f = rods - (i << 8);
  for (let r = 0; r < RODS; r++) s.rod[r] = ((LENS[i][r] * (256 - f) + LENS[i + 1][r] * f) * long) >> 8;
}
const shaped = (s) => shape(s, pick(BEND, s.k[0] + 256, 7), s.k[1], pick(LONG, s.k[0] + 256, 7));
// The line `e` of 4096 of the way from the one set of joints to the other, with its middle in the middle of the panel. It gives back how many points it has
function pose(s, from, to, rot, e, w, ago) {
  const { rod, bend, round } = s, X = s.x[w], Y = s.y[w];
  let n = 1, x = 0, y = 0, h = rot, mx = 0, my = 0, all = 0, t = 0;
  X[0] = 0, Y[0] = 0;
  const go = (l, a) => {
    const x0 = x, y0 = y;
    x += (wave(s, a + 16384) * l) >> 14, y += (wave(s, a) * l) >> 14;
    mx += ((x0 + x) >> 3) * (l >> 6), my += ((y0 + y) >> 3) * (l >> 6), all += l >> 6, X[n] = x, Y[n++] = y;
  };
  for (let r = 0; r < RODS; r++) {
    let next = 0;
    if (r < RODS - 1) { const a = ((from >> (r + 1)) & 1) * 2 - 1, b = ((to >> (r + 1)) & 1) * 2 - 1; next = ((a * 4096 + (b - a) * e) * bend) >> 12; }
    h += t;
    if (!round) go(rod[r], h);
    else { const f = (rod[r] * round) >> 9; go(f, h - (t >> 2)), go(rod[r] - 2 * f, h), go(f, h + (next >> 2)); }
    t = next;
  }
  mx = ((mx / all) | 0) * 4, my = ((my / all) | 0) * 4;
  const gone = (s.drift * ago) >> 10, near = (65536 / (256 + ((s.deep * ago) >> 10))) | 0, cx = W * 128 + ((gone * TOWARD[0]) >> 8), cy = H * 128 + ((gone * TOWARD[1]) >> 8); // since then it has gone this far, across or back
  X[0] -= (wave(s, rot + 16384) * BEYOND) >> 14, Y[0] -= (wave(s, rot) * BEYOND) >> 14, X[n - 1] += (wave(s, h + 16384) * BEYOND) >> 14, Y[n - 1] += (wave(s, h) * BEYOND) >> 14; // the two ends run on out of the panel
  for (let i = 0; i < n; i++) X[i] = cx + (((X[i] - mx) * near) >> 8), Y[i] = cy + (((Y[i] - my) * near) >> 8);
  return n;
}
const count = (v) => { let n = 0; for (; v; v >>= 1) n += v & 1; return n; };
const spun = (from, to) => 2 * (count(to & ~from) - count(from & ~to)); // how far a swing turns the far end against the near one, in bends
// A swing begins: the joints go to `to`, and the two sides of the line share the turn so that its ends come to stand over one another
function swing(s, to, age, lasts) {
  const { from, share } = s, bend = s.bend, D = spun(s.joints, to);
  shape(s, BEND[2], 512, 256); // whatever the knobs say, the choice is made for the line as it opens
  let best = 128, cost = 1 << 30;
  for (let z = 40; z <= 216; z += 16) {
    const n = pose(s, to, to, s.rot - ((D * s.bend * z) >> 8), 0, 0, 0), dx = abs(s.x[0][n - 1] - s.x[0][0]), dy = abs(s.y[0][n - 1] - s.y[0][0]), c = ((abs(2 * dx - dy) * 256) / (dx + dy + 1) | 0) + (abs(z - 128) >> 1);
    if (c < cost) cost = c, best = z;
  }
  shaped(s);
  for (let i = KEPT - 1; i; i--) from[i] = from[i - 1], s.to[i] = s.to[i - 1], share[i] = share[i - 1], s.age[i] = s.age[i - 1], s.lasts[i] = s.lasts[i - 1];
  from[0] = s.joints, s.to[0] = to, share[0] = best, s.age[0] = age, s.lasts[0] = lasts, s.seen = 0;
  s.joints = to, s.rot = (s.rot - ((D * bend * best) >> 8)) & 65535;
}
function beat(s, age) {
  shape(s, BEND[2], 512, 256), pose(s, s.joints, s.joints, s.rot, 0, 0, 0);
  let j = 0, near = 1 << 30;
  for (let i = 0; i < 3; i++) { // of three joints, the one nearest the middle, and never one of the last two
    let t = 1 + ((dice(s) * (RODS - 1)) >> 16);
    while (t === s.last || t === s.before) t = 1 + (t % (RODS - 1));
    let off = abs(s.x[0][t] - W * 128) + abs(s.y[0][t] - H * 128);
    for (let v = s.joints ^ (1 << t), r = 2, run = 1; r < RODS; r++) run = ((v >> r) & 1) === ((v >> (r - 1)) & 1) ? run + 1 : 1, off += run > 3 ? 40000 : 0; // and not one that would close the line into a ring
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
  while (s.tick >= TICK) {
    s.tick -= TICK;
    let hand = 0;
    for (let i = 0; i < 4; i++) { const d = want[i] - k[i], go = clip(((d / 6) | 0) || Math.sign(d), -FAST[i], FAST[i]); k[i] += go, hand += abs(go) * SHY[i]; }
    s.loose += (min(LEAST, hand) * 16 - s.loose) >> (min(LEAST, hand) * 16 > s.loose ? 3 : 5); // while a hand turns a knob that moves all of them, what the swings left steps back and the line stands out
  }
  shaped(s), s.drift = pick(DRIFT, k[3] + 256, 7), s.deep = pick(DEEP, k[3] + 256, 7);
  for (let i = 0; i < KEPT; i++) s.age[i] = min(99000000, s.age[i] + us);
  for (let l = 0; l < 2; l++) s.wait[l] = min(1000000, s.wait[l] + us);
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
  const dx = (qx[1] - qx[0]) >> 4, dy = (qy[1] - qy[0]) >> 4, far = (dx * dx + dy * dy) >> 4, flat = far < 64 || abs(i1 - i0) < 192, gx = flat ? 0 : (((i1 - i0) * dx) / far) | 0, gy = flat ? 0 : (((i1 - i0) * dy) / far) | 0, v0 = flat ? (i0 + i1) >> 1 : i0, lo = min(i0, i1), hi = max(i0, i1);
  for (let y = top; y <= end; y++) {
    const Y = y * 256 + 128;
    let n = 0;
    for (let e = 0; e < 4; e++) {
      const f = (e + 1) & 3;
      if (qy[e] <= Y !== qy[f] <= Y) { let c = cross(qx[e], qy[e], qx[f], qy[f], Y), j = n++; for (; j && at[j - 1] > c; j--) at[j] = at[j - 1]; at[j] = c; }
    }
    for (let j = 0; j < n; j += 2) {
      const a = max(0, (at[j] + 127) >> 8), b = min(W - 1, (at[j + 1] - 129) >> 8);
      let v = v0 + ((gx * (a * 256 + 128 - qx[0])) >> 8) + ((gy * (Y - qy[0])) >> 8);
      for (let x = a, p = y * W + a; x <= b; x++, p++, v += gx) lit[p] = min(255, lit[p] + (clip(v, lo, hi) >> 8));
    }
  }
}
// One rod as a wire, a light in every column of it or in every row, so bright at the one end and so bright at the other
function wire(x0, y0, x1, y1, v0, v1, put) {
  const dx = x1 - x0, dy = y1 - y0;
  if (abs(dx) >= abs(dy)) {
    if (!dx) return;
    const m = ((dy * 4096) / dx) | 0, g = (((v1 - v0) * 65536) / dx) | 0, a = max(0, (min(x0, x1) + 127) >> 8), b = min(W - 1, (max(x0, x1) - 129) >> 8);
    for (let x = a; x <= b; x++) { const t = x * 256 + 128 - x0; put(x, (y0 + ((m * t) >> 12)) >> 8, v0 + ((g * (t >> 4)) >> 12), 0); }
  } else {
    const m = ((dx * 4096) / dy) | 0, g = (((v1 - v0) * 65536) / dy) | 0, a = max(0, (min(y0, y1) + 127) >> 8), b = min(H - 1, (max(y0, y1) - 129) >> 8);
    for (let y = a; y <= b; y++) { const t = y * 256 + 128 - y0; put((x0 + ((m * t) >> 12)) >> 8, y, v0 + ((g * (t >> 4)) >> 12), 1); }
  }
}
// How far a swing is so many thousandths of a second after it began, 4096 for all the way
function along(ms, lasts) { const m = 4096 - ((clip(ms, 0, lasts) * 4096 / lasts) | 0); return 4096 - ((((m * m) >> 12) * m) >> 12); }
export function draw(display, params) {
  const s = params.st, { lit, k, x, y, glow, ink, bend } = s, life = (pick(LIFE, k[2] + 256, 7) * min(pick(BRIEF, k[0] + 256, 7), pick(BUSY, k[1], 8), pick(AWAY, k[3] + 256, 7))) >> 8, parts = s.round ? 3 : 1, hold = pick(HOLD, k[2] + 256, 7), even = min(256, abs(k[3]) + max(0, k[0])), faint = FAINT + ((EVEN[0] * even) >> 8), most = MOST + ((EVEN[1] * even) >> 8), ribs = (THREAD * (256 - even)) >> 4;
  const turn = s.wait[1] > s.wait[0] ? 1 : 0, fresh = s.wait[1 - turn] > 90000 || s.drift > 2500 || s.deep > 100 ? 3 : 1 << turn; // the two lights are drawn afresh by turns, and the one whose turn it is not only gets what is new
  for (let l = 0; l < 2; l++) if ((fresh >> l) & 1) lit[l].fill(0), s.wait[l] = 0;
  for (let i = 0, rot = s.rot, next = 0; i < KEPT; i++) { // from the last swing back, each from how the line lay before it
    const D = spun(s.from[i], s.to[i]), age = (s.age[i] / 1000) | 0, lasts = s.lasts[i], back = (D * bend * s.share[i]) >> 8, start = rot + back;
    rot = start;
    if (age >= life) break;
    const fade = min(256, ((((life - age) * 256) / life | 0) * hold) >> 8), w = (((fade * (fade + 96)) / 352 | 0) * (4096 - s.loose)) >> 12, over = lasts === OVER ? 1 : 2;
    const done = along(i ? lasts : age, lasts), n = 1 + RODS * parts;
    const side = (q) => { const p = (q / parts) | 0; let v = 0; for (let r = 1; r <= p; r++) v += ((s.to[i] >> r) & 1) - ((s.from[i] >> r) & 1); return 512 * v > D * s.share[i] ? 1 : 0; };
    const wires = (v, q, which) => { if (v) for (let p = 0; p < n - 1; p++) { const l = side(p), to = lit[l]; if ((which >> l) & 1) wire(x[q][p], y[q][p], x[q][p + 1], y[q][p + 1], 0, 0, (c, r) => { if (c >= 0 && r >= 0 && c < W && r < H) to[r * W + c] = min(255, to[r * W + c] + v); }); } };
    const between = (took, a, b, which) => { // the ground between two poses, for the time it took
      for (let p = 0; p < n; p++) {
        const dx = abs(x[b][p] - x[a][p]), dy = abs(y[b][p] - y[a][p]);
        glow[p] = (clip((DWELL * took / (max(dx, dy) + ((min(dx, dy) * 3) >> 3) + NEAR)) | 0, faint, most) * w) >> 8;
      }
      for (let p = 0; p < n - 1; p++) {
        const l = side(p);
        if (!((which >> l) & 1)) continue;
        qx[0] = x[a][p], qy[0] = y[a][p], qx[1] = x[a][p + 1], qy[1] = y[a][p + 1], qx[2] = x[b][p + 1], qy[2] = y[b][p + 1], qx[3] = x[b][p], qy[3] = y[b][p];
        sheet(lit[l], glow[p], glow[p + 1]);
      }
    };
    const go = (was, ago, which) => { // the swing from there on, and it gives back which of the two the last pose is in
      let a = 0;
      pose(s, s.from[i], s.to[i], start - ((back * was) >> 12), was, 0, ago);
      if (!was) wires((REST * w) >> 8, 0, which);
      for (let q = over; q <= 24; q += over) {
        const from = ((q - over) * 4096 / 24) | 0, whole = (q * 4096 / 24) | 0, e = min(done, whole), f = max(from, was), b = 1 - a, all = EASE[q] - EASE[q - over];
        if (whole <= was) continue;
        if (e <= f) break;
        pose(s, s.from[i], s.to[i], start - ((back * e) >> 12), e, b, max(0, age - (((EASE[q - over] + ((all * (e - from) / (whole - from)) | 0)) * lasts) >> 12)));
        between((all * (e - f) / (whole - from)) | 0, a, b, which);
        if (e === whole && q < 24) wires((ribs * w) >> 12, b, which);
        a = b;
      }
      return a;
    };
    const a = go(0, age, fresh), rest = age - lasts - next; // and then it lay still until the next one, and what it left went on
    if ((s.drift || s.deep) && rest > 0) pose(s, s.to[i], s.to[i], start - back, 0, 1 - a, next), between(((rest * 4096) / 450) | 0, a, 1 - a, fresh);
    if (!i && fresh !== 3) go(along(s.seen, lasts), age - s.seen, 3 - fresh);
    next = age;
  }
  for (let r = 0, p = 0; r < H; r++) for (let c = 0; c < W; c++, p++) {
    const a = lit[0][p] * 3, b = lit[1][p] * 3;
    display.setPixel(c, r, min(255, ink[0][a] + ink[1][b]), min(255, ink[0][a + 1] + ink[1][b + 1]), min(255, ink[0][a + 2] + ink[1][b + 2]));
  }
  s.seen = (s.age[0] / 1000) | 0;
  const now = (s.age[0] / 1000) | 0, back = (spun(s.from[0], s.to[0]) * bend * s.share[0]) >> 8, line = (e, q) => pose(s, s.from[0], s.to[0], s.rot + back - ((back * e) >> 12), e, q, 0);
  const n = line(along(now, s.lasts[0]), 0), fast = now < s.lasts[0] + BLINK;
  if (fast) line(along(now - BLINK, s.lasts[0]), 1);
  for (let p = 0; p < n; p++) glow[p] = fast ? clip((BLUR / (abs(x[1][p] - x[0][p]) + abs(y[1][p] - y[0][p]) + 1)) | 0, BARE, 256) : 256; // a rod that is quick is a blur
  const put = (c, r, v, down) => { for (let t = 0; t < 2; t++) { const X = down ? c - t : c, Y = down ? r : r - t; if (X >= 0 && Y >= 0 && X < W && Y < H) { const a = lit[0][Y * W + X] * 3, b = lit[1][Y * W + X] * 3, mix = (z) => { const u = min(255, ink[0][a + z] + ink[1][b + z]); return u + (((((CORE[z] * (z ? 128 + (v >> 1) : 256)) >> 8) - u) * v) >> 8); }; display.setPixel(X, Y, mix(0), mix(1), mix(2)); } } };
  for (let p = 0; p < n - 1; p++) wire(x[0][p], y[0][p], x[0][p + 1], y[0][p + 1], glow[p], glow[p + 1], put);
}
