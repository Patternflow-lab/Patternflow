// ===== Patternflow pattern =====
// Title:   Added Mass
// Family:  added-mass
// Idea:    Almost five hundred dots fill the panel and push one another off, so
//          left alone they lie evenly, all as far apart as they can. Two blades
//          that nothing draws turn through them, one against the other, and the
//          dots have to make way. Each dot is drawn with the last of the way it
//          has come, and the harder it is pressed the brighter. So the blades
//          are only there in what they do. In front of them the dots crowd into
//          a bright nap that stands off the edge, round the ends they slip past
//          in curves, and behind them it is dark until the dots come back.
//          (The added mass of a body that moves through something is what it
//          has to push along with it. From memory)
// Author:  patternflow-lab
// Date:    2026-12-31
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 808, sheet 810
// Round:   810
// ===============================
// @matrix 64x128
// @knobs Whirl=0..1, Push=0..4, Wires=0..1, Blades=0.06..1
// Buttons: K2 tap sends a ring out from the blades
//
// Knob 1: Whirl. How far the blades drag the dots round with them. Down here a dot only steps out of the way and comes back. On the way up the holes close and the dots run round the blades, one one way and one the other, with longer and longer tails. Up there the whole panel is combed into long strands that bend round two places and stream between them
// Knob 2: Push. What the blades do to the dots. Down here they draw them in, and the dots gather into one or two bright clouds. A quarter of the way up they let go and the dots lie almost even. From there they push, and up there each clears a great dark hole and all the dots are packed between the two. A tap pushes once more, and that runs out from the blades as a bright ring and comes back within a second
// Knob 3: Wires. Whether the dots are threaded on wires. Down here they go where they like. On the way up they are drawn onto twenty level wires, and the tails shrink while each dot grows into a level dash. Up there they can only slide to the side, the dashes run into long lines, and a blade that goes by pushes the lines aside. Where it pushes them off their wires they fall apart into beads and are lines again on the next
// Knob 4: Blades. How many blades there are. Down here there are two long ones. On the way up they shrink and nine short ones grow one after another, three to a column. Up there the middle column sinks and the two beside it rise, and the dots are left as a net round nine small holes that pass one another
//
const W = 64, H = 128;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [0, 0, 0, 0.06], TOP = [1, 4, 1, 1]; // where the four knobs end
const GLIDE = 41; // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
const N = 456, RIM = 3, BW = W + 2 * RIM, BH = H; // how many dots there are, and the box they are in, which reaches a little past the panel on both sides and ends there in walls. What leaves it at the top comes in at the bottom
const WALL = 700; // how hard the walls push back
const STEP = 138; // the longest step they take, 4096 to a second
const KEPT = 8, EVERY = 1100; // how many of the places it has been are kept of each, and how long there is from one to the next
const REACH = 1600, CELLS = 232; // how far off two of them feel each other, 256 to an LED, and the cells they are sorted into
const WIRES = 20, TAUT = 6, GIVE = 2800; // how many wires they are threaded on with K3 up, how hard they are held there, and how much of what would push them off goes, 4096 to all
const HARD = 1075, EASE = 400, FAST = [11264, 28160]; // how hard they push each other off, how soon they come to rest and the fastest they may go, 256 to an LED a second, by themselves and just after a hand
const WARM = 8, BLUNT = 77; // how soon their light follows, and how much of it comes from the blades
const BIG = 2, SMALL = 9, M = BIG + SMALL; // the two long blades and the short ones that take their place with K4 up
const DRIFT = [[78000, 42], [106500, 22], [91500, 20], [72000, 20], [75000, 0], [-64500, 0], [124500, 6000], [100500, 6000]]; // how the two go up and down together, how they part, how each goes across, how each turns and how unevenly: how fast, 65536 to a sixteenth of a turn a second, and how far, LEDs or 65536 to a turn
const LONG = [1600, 1400], TAPER = 200, FLEX = [67000, 56000], BEND = 500; // half the length of each, 64 to an LED, how it thins toward its ends, 1024 to all, and how fast and how far it bends
const SHORT = 160, SLIM = 3100, PASS = 88000, SWAY = 5; // half the length of a short one, how thick it is, 4096 to as thick as a long one, how fast they go, down the middle and up on both sides, and how far they go across
const SEAT = [[2240, 0], [747, 4096], [3733, 1365], [2240, 5461], [747, 1365], [3733, 6826], [2240, 2731], [747, 6826], [3733, 4096]]; // where each of them starts from, 64 to an LED
const HOLE = [-256, 160, 520], SOFT = 576, PUSH = 250; // how thick they are with K2 down, a quarter of the way up and how much more for each quarter after that, and how far beyond that they are felt and how hard
const GROW = 2150, DRAWS = 18, PULL = 405, FAR = [4096, 2048]; // how hard they draw the dots in with K2 down, and how far off the hand is felt, 64 to an LED, from a long one and from a short one
const WHIRL = 2000, ROUND = [2560, 1300], SHUT = 3600, TWIST = 1800; // how hard they drag the dots round with K1 up, how far off, how much of the hole that closes, 4096 to all, and how far they take them round while it turns
const MOVE = 128, THROW = 90; // how much of what the hand does is in the place of a dot at once, and how much is in its speed, 256 to all
const SHOVE = 420, RISE = 1900, SWELL = 1200, FALL = 4000; // how far a tap pushes, how long it takes to and how long that takes to go
const OPEN = [1720, 800], DASH = [250, 70]; // how much of its way each is drawn with, 4096 to a second, and how much more with K1 up. With K3 up each is a level dash instead, so far to each side, 64 to an LED
const CALM = 36; // the light of one that nothing presses, 256 to all
const ACROSS = BW + 8; // a row of what is drawn, which has room for the strokes at the walls
const INK = [[0, 0, 0], [0, 60, 42], [16, 144, 100], [150, 232, 190], [255, 255, 246]];

export function setup(params) {
  const many = () => new Int32Array(N), blades = () => new Int32Array(M);
  const s = params.st = {
    k: new Int32Array(4), on: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, left: 0, clock: 0, tap: RISE, up: 0, since: 0, now: 0,
    x: many(), y: many(), vx: many(), vy: many(), l: many(), hx: new Int16Array(N * KEPT), hy: new Int16Array(N * KEPT), // where each is, 4096 to an LED, how fast it goes, how hard it is pressed, and where it was
    who: new Int16Array(N), px: many(), py: many(), ax: many(), ay: many(), p: many(), first: new Int16Array(CELLS), // the same in the order of the cells they are in
    f: new Int16Array(1024), roots: new Int16Array(1024), ink: new Uint32Array(256), kern: new Int16Array(256), b: new Uint8Array(ACROSS * H),
    fast: 0, sum: 0, pull: 0, rows: 0, stir: 0, tick: 0, beat: new Int32Array(64), wave: new Int32Array(64), jolt: new Int32Array(64),
    at: Array.from({ length: M }, () => new Int32Array(5)), thick: blades(), grow: blades(), half: blades(), whole: blades(), draw: blades(), spin: blades(), // where each blade is, how it lies and bends, how thick, how much thicker than a step ago, how long, how much of it there is, 4096 to all, and how hard it draws them in and drags them round
  };
  for (let i = 0; i < 1024; i++) for (let b = 512; b; b >>= 1) if ((s.roots[i] + b) * (s.roots[i] + b) <= i * 1024) s.roots[i] += b;
  for (let i = 0; i < 1023; i++) { // how hard two push each other, by the square of how far apart they are
    const r = max(737, root(s, (2 * i + 1) * 8192)), u = max(0, 4096 - r);
    s.f[i] = div(((HARD * ((u * u) >> 12)) >> 12) * 539, r);
  }
  for (let i = 0; i < 256; i++) s.ink[i] = tone(i), s.kern[i] = min(256, root(s, 1024 * max(0, 64 - mag(i - 128)))); // how a stroke falls off to the side, 64 to an LED
  for (let i = 0; i < N; i++) { // evenly, and none quite where it should be
    s.x[i] = (((i * 49472 + deal(s, 3000)) & 65535) * BW) >> 4, s.y[i] = (((i * 37345 + deal(s, 3000)) & 65535) * BH) >> 4;
    for (let z = i * KEPT; z < (i + 1) * KEPT; z++) s.hx[z] = s.x[i] >> 6, s.hy[z] = s.y[i] >> 6;
  }
  s.clock = deal(s, 32768) * 65536, s.tick = s.clock >> 6, s.k[1] = 131072;
  for (let i = 0; i < 90; i++) move(s, STEP); // they have found their places before anyone looks
}

const deal = (s, n) => { s.seed = mix(s.seed, 5); return Math.floor((((s.seed >>> 8) & 65535) * n) / 65536); }; // chance, from 0 to n - 1
function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
const turn = (s, rate) => Math.imul(s.clock, rate) >>> 16; // where something is that goes round so fast
function root(s, n) { // by its leading bits, so a little less where n is large
  if (n < 1024) return s.roots[n] >> 5;
  const up = (23 - Math.clz32(n)) >> 1;
  return (s.roots[n >> (2 * up)] << up) >> 5;
}
const soon = (s, k) => (3 * root(s, (k >> 4) * 4096) + 4096 - root(s, (4096 - (k >> 4)) * 4096)) >> 2; // a knob that does much of what it does in its first clicks and in its last, 4096 to all
const reach = (s, i, k) => (i === 1 ? k : i === 2 ? (soon(s, k) + soon(s, soon(s, k) << 4)) << 3 : soon(s, i ? min(65536, div(max(0, k - 3932) * 512, 481)) : k) << 4); // where each knob is in the picture, 65536 to all, and K2 to one
function tone(i) {
  const j = min(3, i >> 6), f = i * 4 - j * 256;
  let all = 0;
  for (let z = 0; z < 3; z++) all |= (INK[j][z] + (((INK[j + 1][z] - INK[j][z]) * f) >> 8)) << (8 * z);
  return all;
}

function press(s) { // how hard they push one another
  const { x, y, px, py, ax, ay, p, who, first, f } = s;
  const nx = div(BW * 256, REACH), ny = div(BH * 256, REACH), cells = nx * ny, inv = div(1 << 26, (REACH * REACH) >> 8);
  const cell = (i) => (((y[i] >> 4) * ny) >> 15) * nx + div((x[i] >> 4) * nx, BW * 256);
  for (let c = 0; c <= cells; c++) first[c] = 0;
  for (let i = 0; i < N; i++) first[cell(i)]++;
  for (let c = 1; c <= cells; c++) first[c] += first[c - 1];
  for (let i = N - 1; i >= 0; i--) {
    const q = --first[cell(i)];
    who[q] = i, px[q] = x[i] >> 4, py[q] = y[i] >> 4, ax[q] = ay[q] = p[q] = 0;
  }
  const pair = (i, from, to, over) => { // one of them and those that lie from here to there
    for (let j = from; j < to; j++) {
      const dx = px[i] - px[j], dy = py[i] + over - py[j], u = f[min(1023, (((dx * dx + dy * dy) >> 8) * inv) >> 16)];
      ax[i] += dx * u, ay[i] += dy * u, p[i] += u, ax[j] -= dx * u, ay[j] -= dy * u, p[j] += u;
    }
  };
  for (let cy = 0, c = 0; cy < ny; cy++) for (let cx = 0; cx < nx; cx++, c++) {
    const below = cy < ny - 1 ? c + nx : cx, over = cy < ny - 1 ? 0 : -BH * 256, left = cx ? 1 : 0, right = cx < nx - 1 ? 1 : 0;
    for (let i = first[c]; i < first[c + 1]; i++) pair(i, i + 1, first[c + 1 + right], 0), pair(i, first[below - left], first[below + right + 1], over);
  }
}

function move(s, h) {
  const k2 = s.k[1], stir = s.k[0] >> 4, rows = s.k[2] >> 4, many = s.k[3] >> 4;
  press(s);
  s.clock = (s.clock + h) & 0x7fffffff, s.up += div(((s.tap < RISE ? 4096 : 0) - s.up) * h, (s.tap < RISE ? SWELL : FALL) + h), s.tap = min(RISE, s.tap + h);
  const less = max(0, 65536 - k2) >> 8, pull = div(less * (128 + less), 384), draws = pull - s.pull, thread = div(max(0, rows - s.rows) * 4096, 4608 - s.rows), twist = ((3 * stir + ((stir * stir) >> 12)) >> 2) - s.stir;
  const hole = div((k2 < 65536 ? HOLE[0] + (((HOLE[1] - HOLE[0]) * (k2 >> 4)) >> 12) : HOLE[1] + ((((k2 - 65536) >> 4) * HOLE[2]) >> 12)) * (4096 - ((stir * SHUT) >> 12)), 4096);
  const { wave, jolt, beat, thick, grow, half, whole, draw, spin } = s, tick = s.clock >> 6, more = tick - s.tick, last = beat[s.tick & 63];
  for (let i = 1; i <= more; i++) beat[(s.tick + i) & 63] = last + div((s.up - last) * i, more);
  let felt = draws | twist;
  const shove = (SHOVE * (512 - pull)) >> 9; // half of it where they are drawn in
  for (let i = 0; i < 64; i++) { // how far a tap has pushed what lies so many LEDs off. It goes out by an LED 64 times a second
    const to = (((beat[(tick - i) & 63] * shove) >> 12) * (64 - i)) >> 6;
    jolt[i] = to - wave[i], wave[i] = to, felt |= jolt[i];
  }
  // where the blades are, which nothing draws
  const sway = (i) => (sine(turn(s, DRIFT[i][0])) * DRIFT[i][1]) >> 8;
  for (let e = 0; e < M; e++) {
    const o = s.at[e], z = e & 1, i = e - BIG, all = i < 0 ? 4096 - many : clip(many * 3 - i * 1024, 0, 4096);
    const th = turn(s, DRIFT[4 + z][0]) + e * 9000 + ((sine(turn(s, DRIFT[6 + z][0])) * DRIFT[6 + z][1]) >> 14);
    if (i < 0) o[0] = BW * 32 + sway(2 + e), o[1] = (e ? BH * 16 : BH * 48) + sway(0) + (e ? sway(1) : -sway(1)), o[4] = (sine(turn(s, FLEX[e]) + e * 11000) * BEND) >> 14;
    else o[0] = SEAT[i][0] + ((sine(turn(s, 90000 + i * 7000) + i * 20000) * SWAY) >> 8), o[1] = SEAT[i][1] + (SEAT[i][0] === 2240 ? turn(s, PASS) >> 3 : -(turn(s, PASS) >> 3));
    o[2] = sine(th + 16384), o[3] = sine(th);
    const to = -SOFT + (((SOFT + (i < 0 ? hole : (hole * SLIM) >> 12)) * all) >> 12);
    half[e] = i < 0 ? (LONG[e] * all) >> 12 : SHORT, grow[e] = whole[e] || all ? to - thick[e] : 0, thick[e] = to, whole[e] = all, felt |= grow[e];
    draw[e] = (PULL * ((pull * all) >> 12)) >> 8, spin[e] = div((stir * WHIRL) >> 4, ROUND[i < 0 ? 0 : 1]) * (z * 2 - 1);
  }
  const sum = k2 + s.k[0] + s.k[2] + s.k[3];
  s.fast = sum !== s.sum || s.tap < RISE ? FAST[1] : max(FAST[0], s.fast - h * 8), s.sum = sum, s.pull = pull, s.rows = rows, s.stir += twist, s.tick = tick, s.since += h;
  const keep = s.since >= EVERY;
  if (keep) s.since -= EVERY, s.now = (s.now + 1) & (KEPT - 1);
  const { x, y, vx, vy, l, px, py, ax, ay, p, who, fast } = s;
  for (let q = 0; q < N; q++) {
    const i = who[q], X = px[q], Y = py[q];
    let fx = ax[q] >> 6, fy = ay[q] >> 6, u = p[q] * 5, jx = 0, jy = 0;
    for (let e = 0; e < M; e++) {
      if (!whole[e]) continue;
      const o = s.at[e], long = half[e], z = e < BIG ? 0 : 1, edge = thick[e] + wave[0] + SOFT, to = felt || pull ? FAR[z] : stir ? max(edge, ROUND[z]) : edge;
      const wy = ((((Y >> 2) - o[1] + BH * 32) & (BH * 64 - 1)) - BH * 32), wx = (X >> 2) - o[0];
      if (mag(wy) >= long + to || mag(wx) >= long + to) continue;
      const a = (wx * o[2] + wy * o[3]) >> 14, on = min(mag(a), (long * 3) >> 1), b = ((wy * o[2] - wx * o[3]) >> 14) - ((((on * on) >> 10) * o[4]) >> 12), v = a - clip(a, -long, long); // along it, across from where it bends to, and beyond its end
      if (mag(b) >= to || mag(v) >= to) continue;
      const r = max(1, root(s, v * v + b * b)), d = min(1071, edge - r - ((on * TAPER) >> 10)), left = max(0, FAR[z] - r);
      const by = div(65536, r), nx = (((v * o[2] - b * o[3]) >> 14) * by) >> 6, ny = (((v * o[3] + b * o[2]) >> 14) * by) >> 6; // which way that is, 1024 to one
      let out = 0, round = 0;
      if (d > 0) { const n = (d * d * 514) >> 16; out = (n * PUSH) >> 8, u += (n * BLUNT) >> 8; }
      if (pull) out -= (((min(r, 896) * left) >> (12 - z)) * draw[e]) >> 8;
      if (stir) round = (max(0, ROUND[z] - r) * spin[e]) >> 8;
      fx += (nx * out - ny * round) >> 10, fy += (ny * out + nx * round) >> 10;
      if (felt) { // what the hand does is felt at once, and less the farther off
        const off = max(0, r - max(0, thick[e])), far = ((div(grow[e] * GROW, 1536 + off) + ((jolt[min(63, off >> 6)] * whole[e]) >> 12) - ((draws * DRAWS * min(r, 1536)) >> 12)) * left) >> (12 - z);
        const about = ((max(0, ROUND[z] - r) * ((((twist * whole[e]) >> 12) * TWIST) >> 12)) >> 11) * (e & 1 ? 1 : -1);
        jx += (nx * far - ny * about) >> 4, jy += (ny * far + nx * about) >> 4;
      }
    }
    fx += X < 256 ? ((256 - X) * WALL) >> 6 : X > (BW - 1) * 256 ? (((BW - 1) * 256 - X) * WALL) >> 6 : 0;
    if (rows) { // the nearest wire, and all the way there while K3 goes up
      const wire = div((((Y * WIRES) >> 15) * 2 + 1) * BH * 128, WIRES) - Y;
      fy = ((fy * (4096 - ((rows * GIVE) >> 12))) >> 12) + ((wire * TAUT * rows) >> 12), jy = ((jy * (4096 - rows)) >> 12) + ((wire * thread) >> 8);
    }
    jx = clip(jx, -65536, 65536), jy = clip(jy, -65536, 65536);
    const kx = vx[i] + ((fx * h + 32) >> 6) + ((jx * THROW) >> 8), ky = vy[i] + ((fy * h + 32) >> 6) + ((jy * THROW) >> 8);
    vx[i] = clip(kx - ((((kx * h) >> 6) * EASE + 2048) >> 12), -fast, fast), vy[i] = clip(ky - ((((ky * h) >> 6) * EASE + 2048) >> 12), -fast, fast);
    x[i] = clip(x[i] + ((jx * MOVE) >> 8) + ((vx[i] * h + 128) >> 8), 0, BW * 4096 - 1), y[i] = (y[i] + ((jy * MOVE) >> 8) + ((vy[i] * h + 128) >> 8)) & (BH * 4096 - 1);
    l[i] += ((u - l[i]) * h * WARM) >> 12;
    if (keep) s.hx[i * KEPT + s.now] = clip(x[i] - ((vx[i] * s.since) >> 8), 0, BW * 4096 - 1) >> 6, s.hy[i * KEPT + s.now] = ((y[i] - ((vy[i] * s.since) >> 8)) & (BH * 4096 - 1)) >> 6;
  }
}

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [], us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  s.part += us * 16;
  const t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625;
  for (let i = 0; i < 4; i++) {
    const to = reach(s, i, Math.floor(clip(v[i] ?? [0, 2, 0, 0.06][i], LOW[i], TOP[i]) * 65536 + 0.5)), d = to - s.k[i];
    if (d) s.k[i] = !s.on || mag(d) < 128 ? to : s.k[i] + div(d * t, t + GLIDE);
  }
  s.on = 1;
  if (input && input.btnPressed && input.btnPressed[1]) s.tap = 0;
  s.left += us * 64;
  let n = div(s.left, 15625); // 4096 to a second
  s.left -= n * 15625;
  for (let i = div(n + STEP - 1, STEP); i > 0; i--) { const h = div(n, i); n -= h, move(s, h); }
}

export function draw(display, params) { // each with the way it has come
  const s = params.st, { b, ink, kern, hx, hy, l, x, y } = s, rows = s.k[2] >> 4;
  const open = ((OPEN[0] + ((OPEN[1] * s.stir) >> 12)) * (4096 - rows)) >> 12, even = (DASH[0] * root(s, rows * 4096) + DASH[1] * ((rows * rows) >> 12)) >> 12; // how long a stroke is and how long a dash
  b.fill(0);
  const spot = (X, Y, v) => { // where a stroke starts, turns and ends
    const c = X >> 6, j = Y >> 6, e = kern[c * 64 - X + 128], g = kern[c * 64 + 64 - X + 128];
    for (let m = 0; m < 2; m++) { const u = (v * kern[(j + m) * 64 - Y + 128]) >> 8, o = ((j + m) & (H - 1)) * ACROSS + c + 4; b[o] = max(b[o], (u * e) >> 8), b[o + 1] = max(b[o + 1], (u * g) >> 8); }
  };
  const level = (from, to, Y, by, X, v) => { // every column it crosses
    for (let c = (from + 63) >> 6; c * 64 < to; c++) {
      const m = Y + (((c * 64 - X) * by) >> 10), j = m >> 6;
      for (let n = 0; n < 2; n++) { const o = ((j + n) & (H - 1)) * ACROSS + c + 4; b[o] = max(b[o], (v * kern[(j + n) * 64 - m + 128]) >> 8); }
    }
  };
  for (let i = 0; i < N; i++) { // the harder it is pressed the brighter
    const u = clip(l[i] >> 4, 0, 2048), v = min(255, ((CALM * min(1024, l[i])) >> 10) + div(u * u * 150, u * u + 5000) + div(u, 7));
    if (v <= 0) continue;
    let X = x[i] >> 6, Y = y[i] >> 6, left = open, len = s.since;
    spot(X, Y, v);
    if (rows) for (let off = mag((div((div(Y * WIRES, H * 64) * 2 + 1) * H * 32, WIRES)) - Y), dash = (even * ((i & 7) + 4) * max(0, 205 - ((off * 5) >> 2))) >> 11, c = max(-4, (X - dash + 63) >> 6), end = min(BW + 4, (X + dash + 63) >> 6), j = Y >> 6, by = div(65536, max(1, dash * dash)); c < end; c++) { // which fades toward both ends
      const m = c * 64 - X, u = v - ((((m * m * by) >> 8) * v) >> 8);
      for (let n = 0; n < 2; n++) { const o = ((j + n) & (H - 1)) * ACROSS + c + 4; b[o] = max(b[o], (u * kern[(j + n) * 64 - Y + 128]) >> 8); }
    }
    for (let z = 0; left > 0; z++) { // back along the way it came
      const q = i * KEPT + ((s.now - z) & (KEPT - 1));
      let dx = hx[q] - X, dy = ((hy[q] - Y + H * 32) & (H * 64 - 1)) - H * 32;
      if (len > left) dx = div(dx * left, len), dy = div(dy * left, len);
      left -= len, len = EVERY;
      if (mag(dx) > mag(dy)) level(min(X, X + dx), max(X, X + dx), Y, div(dy * 1024, dx), X, v);
      else if (dy) for (let j = (min(Y, Y + dy) + 63) >> 6, to = max(Y, Y + dy), by = div(dx * 1024, dy); j * 64 < to; j++) { // or every row
        const m = X + (((j * 64 - Y) * by) >> 10), c = m >> 6, o = (j & (H - 1)) * ACROSS + c + 4;
        for (let n = 0; n < 2; n++) b[o + n] = max(b[o + n], (v * kern[(c + n) * 64 - m + 128]) >> 8);
      }
      X += dx, Y += dy;
      spot(X, Y, v);
    }
  }
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) { const v = ink[b[r * ACROSS + c + 4 + RIM]]; display.setPixel(c, r, v & 255, (v >> 8) & 255, v >> 16); }
}
