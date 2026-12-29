// ===== Patternflow pattern =====
// Title:   Swept Area
// Family:  sweptarea
// Idea:    One line, as wide as the wall and longer, that has never been cut. It is nine straight rods end to end, and every joint between two of them is bent to one side or to the other by the same angle. On a beat of eight places with five blows in it, one joint goes over to its other side. Everything on the one side of it turns one way and everything on the other side turns the other way, so a small change in the middle carries the ends across the whole panel. The line itself is thin. What fills the panel is the ground each rod went over, which stays lit after it, most where the rod was slow and hardly at all where it was quick, so by the joint a sheet is thick and out at the end it is a veil. Rods that turned one way leave pink and rods that turned the other way leave amber. Sheets from the last few beats lie over one another and go out one by one. The line is white near the joint that has just turned and takes the colour of its sheets farther off.
// Author:  patternflow-lab
// Date:    2026-12-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 777, sheet 779; the pivot move used to stir models of polymer chains, one joint turned and everything beyond it carried round (M. Lal, 1969; N. Madras and A. D. Sokal, 1988), on a chain whose joints may each stand in two ways only; and long exposure photographs of a moving lamp
// Round:   779
// ===============================
// @matrix 64x128
// @knobs Bend=-1..2, Rods=0..4, Stay=-3..1, Near=-1..1
// Buttons: K1 tap turns every joint over to its other side at once, a slower and wider swing than the beat makes
//
// Knob 1: how far each joint is bent. All the way down that is ten degrees, so the line is almost straight, every swing is a narrow one and the sheets lie on top of one another in a slim ribbon with dark on both sides. In the middle, where it opens, it is fifty six. All the way up it is a right angle and the line is longer, and the swings lay big square cornered planes across each other to the edges of the panel
// Knob 2: how the length is shared out between the rods. All the way down the first rod has most of it, so two long beams cross and the swings open like fans. By the middle, where it opens, the nine rods are all of a size. From there the corners grow round and the joints bend farther, until all the way up there is no straight piece left and the line curls into loops
// Knob 3: how long the ground stays lit. All the way down it begins to fade at once and is gone in under two seconds, so the line is nearly alone on black. In the middle, where it opens, it takes a little over four seconds. All the way up it is not much longer, but it keeps its full light for three quarters of that and then goes, so the sheets of four or five swings are there together and the panel is full
// Knob 4: how near the line is. In the middle, where it opens, three or four rods reach from the top of the panel to the bottom. All the way down the whole line is seen from far off, folded up small in the middle, and its two ends run out of the panel and sweep it in wide fans. All the way up it is so near that one bend fills the panel and a sheet is a wall of light. What was left behind comes nearer and goes farther along with it. A knob that is turned very fast is followed at a slower pace, and the ground behind the line dims until the line has caught up
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, N = W * H, RODS = 9, ENDS = 3 * RODS + 1, KEPT = 40, TICK = 16667; // nine rods, the most points a line can have, how many stretches of time are remembered, and sixty steps a second for the knobs
const SLOT = 620000, SCORE = [1, 0, 1, 1, 0, 1, 1, 0], SWING = 450, OVER = 900, HAND = 120000; // the beat: eight places of so many millionths of a second, the ones with a swing in them, how many thousandths a swing takes, and the one a tap asks for, and how long the hand moves the line before what it went over is put down
const EASE = [0, 58, 117, 178, 242, 307, 375, 445, 518, 594, 674, 757, 845, 938, 1037, 1142, 1256, 1380, 1516, 1668, 1842, 2048, 2307, 2676, 4096]; // when a swing has done each twenty-fourth of its way, 4096 for all of its time, fast at first and slow at the end
const BEND = [1820, 10194, 13600, 16384], LONG = [256, 256, 290, 330], BRIEF = [230, 230, 200, 160], BEYOND = 38400; // K1's, how far a joint is bent, 65536 to a turn, how long the line is, and for how much less a swing is seen where there is a lot of it, of 256, and how far the two ends run on out of the panel, 256 to an LED
const LENS = [[216, 66, 26, 11, 6, 3, 1, 1, 0], [120, 50, 54, 28, 34, 14, 14, 7, 9], [45, 25, 41, 31, 50, 29, 40, 25, 43], [45, 25, 41, 31, 50, 29, 40, 25, 43], [45, 25, 41, 31, 50, 29, 40, 25, 43]], ROUND = [0, 0, 0, 110, 190], CURL = [256, 256, 256, 320, 430], BUSY = [230, 230, 230, 190, 124], SHUT = 16800; // K2's, how many LEDs long each rod is, how much of a rod goes into its corners, how much farther a joint is bent for that, of 256, for how much less a swing is seen, and as far as a joint is ever bent
const LIFE = [1600, 2300, 3300, 4600, 5200], HOLD = [256, 270, 300, 360, 1100]; // K3's, how many thousandths of a second a swing is seen for, and how long it keeps its light before it fades, 256 for not at all
const SCALE = [84, 160, 256, 370, 580], DEEP = 44; // K4's, how near the line is, 256 for as it opens, and how fast what was left goes back into the panel, 256 for as deep in 1024 thousandths of a second as makes it half as large
const REST = 40, THREAD = 8, DWELL = 24576, NEAR = 90, FAINT = 2048, MOST = 12000, EVEN = [5200, -3600], THIN = 150, RUSH = 220; // how much light a pose the line has rested in gets, and one it went through, how much a sheet gets for the time it took, how slow is as slow as it matters, the least and the most a sheet can get, how much closer the two are where K1 is far up, and how much a swing dims while K2 is turned and while a knob is far from where the hand has put it, of 256
const BLINK = 20, BLUR = 70000, BARE = 44, HOT = 320, FALL = 1536, COOL = 150, THICK = 90, EDGE = 120, LOST = 50; // the line: how many thousandths back it is seen to be quick by, how much light that leaves it, and at least, how white it is by the joint that turned, how much of that it loses for an LED away, 256 for one, how much as it rests, from how white it is two LEDs thick or three, how bright it is where it is not white, and how much of it is seen there, of 256
const INK = [[0, 0, 0, 44, 4, 36, 190, 20, 110, 255, 140, 180, 255, 245, 245], [0, 0, 0, 34, 18, 0, 205, 120, 8, 255, 212, 96, 255, 250, 225]], CORE = [255, 250, 240]; // the two lights, one for each way a rod turns, from none to the most, and the line where it is white
const LOW = [-256, 0, -768, -256], HIGH = [512, 1024, 256, 256], FAST = [7, 8, 8, 3];
const { min, max, abs } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const pick = (stops, at, bits) => { const i = min(stops.length - 2, at >> bits); return stops[i] + (((stops[i + 1] - stops[i]) * (at - (i << bits))) >> bits); };
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[(i + 1) & 255] - z) * (a & 255)) >> 8); }; // 16384 for one
const dice = (s) => (s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0) >>> 16;
const TIME = ["from", "to", "rot", "back", "hue", "a0", "a1", "b0", "b1", "age", "lasts"]; // what is remembered of a stretch of time: the joints before and after, how the first rod lay and how far it turned, which way each rod turned, K1 and K2 before and after, how long ago it began, and how long a swing takes, or 0 for the time between two of them
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = { lit: [new Uint8Array(N), new Uint8Array(N)], ink: [new Uint8Array(768), new Uint8Array(768)], sine: ints(256), rod: ints(RODS), bend: 0, round: 0, scale: 256, x: [ints(ENDS), ints(ENDS)], y: [ints(ENDS), ints(ENDS)], glow: ints(ENDS), heat: ints(ENDS), k: ints(4), want: ints(4), joints: 0, rot: 0, hue: 0, pin: -1, since: 0, last: 0, before: 0, slot: 0, us: 0, tick: 0, moved: 0, wait: ints(2).fill(1000000), seen: 0, seed: 0, first: 1, ask: 0, calm: 0, rush: 0 };
  for (const name of TIME) s["r_" + name] = ints(KEPT);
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
  s.r_age.fill(99000000);
}
// How the rods lie for these two knobs
function lie(s, bend, rods) {
  const i = min(3, rods >> 8), f = rods - (i << 8), long = pick(LONG, bend + 256, 8);
  s.bend = min(SHUT, (pick(BEND, bend + 256, 8) * pick(CURL, rods, 8)) >> 8), s.round = pick(ROUND, rods, 8);
  for (let r = 0; r < RODS; r++) s.rod[r] = ((LENS[i][r] * (256 - f) + LENS[i + 1][r] * f) * long) >> 8;
}
// The line `e` of 4096 of the way from the one set of joints to the other, `ago` thousandths of a second ago, with its middle in the middle of the panel
function pose(s, from, to, rot, e, w, ago, parts) {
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
    if (parts === 1) go(rod[r], h);
    else { const f = (rod[r] * round) >> 9; go(f, h - (t >> 2)), go(rod[r] - 2 * f, h), go(f, h + (next >> 2)); }
    t = next;
  }
  mx = ((mx / all) | 0) * 4, my = ((my / all) | 0) * 4;
  const near = ((s.scale * 256) / (256 + ((DEEP * ago) >> 10))) | 0; // it has gone back a little since then
  for (let i = 0; i < n; i++) X[i] = W * 128 + (((X[i] - mx) * near) >> 8), Y[i] = H * 128 + (((Y[i] - my) * near) >> 8);
  X[0] -= (wave(s, rot + 16384) * BEYOND) >> 14, Y[0] -= (wave(s, rot) * BEYOND) >> 14, X[n - 1] += (wave(s, h + 16384) * BEYOND) >> 14, Y[n - 1] += (wave(s, h) * BEYOND) >> 14; // the two ends run on out of the panel
}
const count = (v) => { let n = 0; for (; v; v >>= 1) n += v & 1; return n; };
// A stretch of time begins, and the one before it is over
function begin(s, to, back, age, lasts) {
  for (const name of TIME) s["r_" + name].copyWithin(1, 0, KEPT - 1);
  s.r_from[0] = s.joints, s.r_to[0] = to, s.r_rot[0] = s.rot, s.r_back[0] = back, s.r_hue[0] = s.hue, s.r_a0[0] = s.r_b0[0] = s.k[0], s.r_a1[0] = s.r_b1[0] = s.k[1], s.r_age[0] = age, s.r_lasts[0] = lasts;
  s.joints = to, s.rot = (s.rot - back) & 65535, s.moved = 0, s.seen = 0;
}
// A swing begins: the joints go to `to`, and the two sides of the line share the turn so that its ends come to stand over one another
function swing(s, to, age, lasts) {
  const D = 2 * (count(to & ~s.joints) - count(s.joints & ~to)); // how far the far end turns against the near one, in bends
  s.scale = 256, lie(s, 0, 512); // whatever the knobs say, the choice is made for the line as it opens
  let best = 128, cost = 1 << 30;
  for (let z = 40; z <= 216; z += 16) {
    pose(s, to, to, s.rot - ((D * s.bend * z) >> 8), 0, 0, 0, 1);
    const dx = abs(s.x[0][RODS] - s.x[0][0]), dy = abs(s.y[0][RODS] - s.y[0][0]), c = ((abs(2 * dx - dy) * 256) / (dx + dy + 1) | 0) + (abs(z - 128) >> 1);
    if (c < cost) cost = c, best = z;
  }
  s.scale = pick(SCALE, s.k[3] + 256, 7), lie(s, s.k[0], s.k[1]), s.hue = 0;
  for (let r = 0, v = 0; r < RODS; r++) { if (r) v += ((to >> r) & 1) - ((s.joints >> r) & 1); if (512 * v > D * best) s.hue |= 1 << r; }
  const turned = s.joints ^ to;
  s.pin = turned & (turned - 1) ? -1 : 31 - Math.clz32(turned), s.since = age;
  begin(s, to, (D * s.bend * best) >> 8, age, lasts);
}
function beat(s, age) {
  s.scale = 256, lie(s, 0, 512), pose(s, s.joints, s.joints, s.rot, 0, 0, 0, 1);
  let j = 0, near = 1 << 30;
  for (let i = 0; i < 4; i++) { // of four joints, the one nearest the middle, and never one of the last two
    let t = 1 + ((dice(s) * (RODS - 1)) >> 16);
    while (t === s.last || t === s.before) t = 1 + (t % (RODS - 1));
    let off = abs(s.x[0][t] - W * 128) + abs(s.y[0][t] - H * 128);
    for (let v = s.joints ^ (1 << t), r = 2, run = 1; r < RODS; r++) run = ((v >> r) & 1) === ((v >> (r - 1)) & 1) ? run + 1 : 1, off += run > 3 ? 40000 : 0; // and not one that would close the line into a ring
    if (off < near) near = off, j = t;
  }
  s.before = s.last, s.last = j;
  swing(s, s.joints ^ (1 << j), age, SWING);
}
// So much time goes by
function pass(s, us) {
  const { k } = s;
  for (let i = 0; i < KEPT; i++) s.r_age[i] = min(99000000, s.r_age[i] + us);
  s.since = min(99000000, s.since + us), s.r_b0[0] = k[0], s.r_b1[0] = k[1];
  if (s.r_lasts[0]) { if (s.r_age[0] >= s.r_lasts[0] * 1000) begin(s, s.joints, 0, s.r_age[0] - s.r_lasts[0] * 1000, 0); }
  else if (s.r_a0[0] !== k[0] || s.r_a1[0] !== k[1]) { s.moved += us; if (s.moved >= HAND) begin(s, s.joints, 0, 0, 0); }
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, { k, want } = s, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]); if (s.first) k[i] = want[i]; }
  if (s.first) { // the last few beats have already been
    s.first = 0;
    for (let t = 0; t < 8; t++) beat(s, 0), pass(s, 450000), pass(s, 450000);
    s.slot = 1, s.us = 420000;
  }
  const us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  s.tick += us;
  while (s.tick >= TICK) { s.tick -= TICK; const lag = max(abs(want[0] - k[0]), abs(want[1] - k[1]) >> 1, abs(want[2] - k[2]) >> 1, abs(want[3] - k[3])); s.rush += clip(clip((lag - 30) * 5, 0, RUSH) - s.rush, -2, 40), s.calm = clip(s.calm + (k[0] !== want[0] || k[1] !== want[1] || k[3] !== want[3] ? 32 : -4), 0, 256); for (let i = 0; i < 4; i++) { const d = want[i] - k[i]; k[i] += clip(((d / 6) | 0) || Math.sign(d), -FAST[i], FAST[i]); } }
  s.scale = pick(SCALE, k[3] + 256, 7);
  pass(s, us);
  for (let l = 0; l < 2; l++) s.wait[l] = min(1000000, s.wait[l] + us);
  if (input && input.btnPressed && input.btnPressed[0]) s.ask = 1;
  s.us += us;
  if (s.us >= SLOT) {
    s.us -= SLOT, s.slot = (s.slot + 1) & 7;
    if ((SCORE[s.slot] || k.some((v, i) => v !== want[i])) && !s.ask && !s.r_lasts[0]) beat(s, s.us); // and in the empty places too while a knob is turned
  }
  if (s.ask && !s.r_lasts[0]) s.ask = 0, swing(s, s.joints ^ 510, 0, OVER);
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
// One rod as a wire, a light in every column of it or in every row, and how far along it that is, of 256
function wire(x0, y0, x1, y1, put) {
  const dx = x1 - x0, dy = y1 - y0;
  if (abs(dx) >= abs(dy)) {
    if (!dx) return;
    const m = ((dy * 4096) / dx) | 0, g = (1048576 / dx) | 0, a = max(0, (min(x0, x1) + 127) >> 8), b = min(W - 1, (max(x0, x1) - 129) >> 8);
    for (let x = a; x <= b; x++) { const t = x * 256 + 128 - x0; put(x, (y0 + ((m * t) >> 12)) >> 8, (g * t) >> 12, 0); }
  } else {
    const m = ((dx * 4096) / dy) | 0, g = (1048576 / dy) | 0, a = max(0, (min(y0, y1) + 127) >> 8), b = min(H - 1, (max(y0, y1) - 129) >> 8);
    for (let y = a; y <= b; y++) { const t = y * 256 + 128 - y0; put((x0 + ((m * t) >> 12)) >> 8, y, (g * t) >> 12, 1); }
  }
}
// How far a swing is so many thousandths of a second after it began, 4096 for all the way
function along(ms, lasts) { const m = 4096 - ((clip(ms, 0, lasts) * 4096 / lasts) | 0); return 4096 - ((((m * m) >> 12) * m) >> 12); }
export function draw(display, params) {
  const s = params.st, { lit, k, x, y, glow, heat, ink } = s, life = (pick(LIFE, k[2] + 768, 8) * min(pick(BRIEF, k[0] + 256, 8), pick(BUSY, k[1], 8))) >> 8;
  const hold = pick(HOLD, k[2] + 768, 8), even = max(0, k[0]) >> 1, faint = FAINT + ((EVEN[0] * even) >> 8), most = MOST + ((EVEN[1] * even) >> 8), ribs = (((THREAD * max(0, 256 - 3 * even) * (256 - s.calm)) >> 12) * min(256, 128 + (k[1] >> 2))) >> 8;
  const turn = s.wait[1] > s.wait[0] ? 1 : 0, fresh = s.wait[1 - turn] > 90000 ? 3 : 1 << turn; // the two lights are drawn afresh by turns, and the one whose turn it is not only gets what is new
  for (let l = 0; l < 2; l++) if ((fresh >> l) & 1) lit[l].fill(0), s.wait[l] = 0;
  for (let i = 0, next = 0; i < KEPT; i++) { // from the last stretch of time back
    const from = s.r_from[i], to = s.r_to[i], rot = s.r_rot[i], back = s.r_back[i], hue = s.r_hue[i], a0 = s.r_a0[i], a1 = s.r_a1[i], d0 = s.r_b0[i] - a0, d1 = s.r_b1[i] - a1, age = (s.r_age[i] / 1000) | 0, lasts = s.r_lasts[i];
    if (age >= life) break;
    const fade = min(256, ((((life - age) * 256) / life | 0) * hold) >> 8), w = ((fade * (fade + 96)) / 352 | 0) * (256 - max(s.rush, min(THIN, abs(d1)))) >> 8, parts = max(a1, a1 + d1) > 512 ? 3 : 1, n = 1 + RODS * parts;
    const wires = (v, q, which) => { if (v) for (let p = 0; p < n - 1; p++) { const l = (hue >> ((p / parts) | 0)) & 1, to = lit[l]; if ((which >> l) & 1) wire(x[q][p], y[q][p], x[q][p + 1], y[q][p + 1], (c, r) => { if (c >= 0 && r >= 0 && c < W && r < H) to[r * W + c] = min(255, to[r * W + c] + v); }); } };
    const dwell = (DWELL * s.scale) >> 8, between = (took, a, b, which) => { // the ground between two poses, for the time it took
      for (let p = 0; p < n; p++) {
        const dx = abs(x[b][p] - x[a][p]), dy = abs(y[b][p] - y[a][p]);
        glow[p] = (clip((dwell * took / (max(dx, dy) + ((min(dx, dy) * 3) >> 3) + NEAR)) | 0, faint, most) * w) >> 8;
      }
      for (let p = 0; p < n - 1; p++) {
        const l = (hue >> ((p / parts) | 0)) & 1;
        if (!((which >> l) & 1)) continue;
        qx[0] = x[a][p], qy[0] = y[a][p], qx[1] = x[a][p + 1], qy[1] = y[a][p + 1], qx[2] = x[b][p + 1], qy[2] = y[b][p + 1], qx[3] = x[b][p], qy[3] = y[b][p];
        sheet(lit[l], glow[p], glow[p + 1]);
      }
    };
    if (!lasts) { // between two swings the line lies still, and only the hand moves it, but what it left goes on
      const rest = age - next, hand = d0 || d1;
      if (rest > 0) {
        lie(s, a0, a1), pose(s, to, to, rot, 0, 0, age, parts);
        if (hand) wires((ribs * w) >> 12, 0, fresh), lie(s, a0 + d0, a1 + d1);
        pose(s, to, to, rot, 0, 1, next, parts), between(((hand ? min(rest, d1 ? 60 : 240) : rest) * 4096 / SWING) | 0, 0, 1, fresh);
      }
      next = age;
      continue;
    }
    next = age;
    const done = along(i ? lasts : age, lasts), over = lasts === OVER ? 1 : 2;
    const at = (e, b, ago) => { if (d0 || d1) { const f = done ? (e * 4096 / done) | 0 : 0; lie(s, a0 + ((d0 * f) >> 12), a1 + ((d1 * f) >> 12)); } pose(s, from, to, rot - ((back * e) >> 12), e, b, ago, parts); };
    const go = (was, ago, which) => { // the swing from there on
      let a = 0;
      at(was, 0, ago);
      if (!was) wires((REST * w * w) >> 16, 0, which);
      for (let q = over; q <= 24; q += over) {
        const start = ((q - over) * 4096 / 24) | 0, whole = (q * 4096 / 24) | 0, e = min(done, whole), f = max(start, was), b = 1 - a, all = EASE[q] - EASE[q - over];
        if (whole <= was) continue;
        if (e <= f) break;
        at(e, b, max(0, age - (((EASE[q - over] + ((all * (e - start) / (whole - start)) | 0)) * lasts) >> 12)));
        between((all * (e - f) / (whole - start)) | 0, a, b, which);
        if (e === whole && q < 24) wires((ribs * w) >> 12, b, which);
        a = b;
      }
    };
    lie(s, a0, a1), go(0, age, fresh);
    if (!i && fresh !== 3) go(along(s.seen, lasts), age - s.seen, 3 - fresh);
  }
  for (let r = 0, p = 0; r < H; r++) for (let c = 0; c < W; c++, p++) {
    const a = lit[0][p] * 3, b = lit[1][p] * 3;
    display.setPixel(c, r, min(255, ink[0][a] + ink[1][b]), min(255, ink[0][a + 1] + ink[1][b + 1]), min(255, ink[0][a + 2] + ink[1][b + 2]));
  }
  // The line itself, white by the joint that turned, and thinner and in the colour of what it leaves farther off
  const now = s.seen = (s.r_age[0] / 1000) | 0, quick = s.r_lasts[0], parts = k[1] > 512 ? 3 : 1, n = 1 + RODS * parts, line = (e, q) => pose(s, s.r_from[0], s.r_to[0], s.r_rot[0] - ((s.r_back[0] * e) >> 12), e, q, 0, parts);
  lie(s, k[0], k[1]), line(quick ? along(now, quick) : 0, 0);
  if (quick) line(along(now - BLINK, quick), 1);
  const wide = s.scale > 400 ? 3 : 2, pin = s.pin * parts, cool = clip(((s.since / 1000 | 0) - SWING) >> 2, 0, COOL);
  for (let p = 0; p < n; p++) {
    const dx = pin < 0 ? 0 : abs(x[0][p] - x[0][pin]) >> 8, dy = pin < 0 ? 0 : abs(y[0][p] - y[0][pin]) >> 8;
    glow[p] = quick ? clip((BLUR / (abs(x[1][p] - x[0][p]) + abs(y[1][p] - y[0][p]) + 1)) | 0, BARE, 256) : 256; // a rod that is quick is a blur
    heat[p] = (clip(HOT - ((max(dx, dy) + ((min(dx, dy) * 3) >> 3)) * FALL / s.scale | 0) - cool, 0, 256) * glow[p]) >> 8;
  }
  for (let p = 0; p < n - 1; p++) {
    const l = (s.hue >> ((p / parts) | 0)) & 1;
    wire(x[0][p], y[0][p], x[0][p + 1], y[0][p + 1], (c, r, f, down) => {
      const v = glow[p] + (((glow[p + 1] - glow[p]) * f) >> 8), hot = heat[p] + (((heat[p + 1] - heat[p]) * f) >> 8);
      for (let t = 0; t < (hot > THICK ? wide : 1); t++) {
        const X = down ? c - t : c, Y = down ? r : r - t;
        if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
        const a = lit[0][Y * W + X] * 3, b = lit[1][Y * W + X] * 3, seen = (v * min(256, hot + LOST)) >> 8, mix = (z) => { const u = min(255, ink[0][a + z] + ink[1][b + z]), e = ink[l][EDGE * 3 + z], o = e + (((CORE[z] - e) * hot) >> 8); return u + (((max(u, o) - u) * seen) >> 8); };
        display.setPixel(X, Y, mix(0), mix(1), mix(2));
      }
    });
  }
}
