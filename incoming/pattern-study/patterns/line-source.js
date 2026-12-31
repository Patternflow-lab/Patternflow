// ===== Patternflow pattern =====
// Title:   Line Source
// Family:  line-source
// Idea:    Two long lamps hang in front of a white wall, one the colour of
//          apricot and one deep blue. Between them and the wall hang four
//          boards that are never seen. All there is to see is their shadows.
//          Where both lamps reach the wall it is white. Where a board stands
//          in the way of one, the colour of the other is left, and where it
//          stands in the way of both the wall is black. A lamp that is a line
//          does not throw one kind of shadow. An edge that lies along the lamp
//          comes out as sharp as a cut, and one that lies across it melts over
//          half the panel. The boards and the two lamps hang on one twisted
//          cord and turn against each other, so an edge draws together, stands
//          sharp for a moment and melts again.
//          (The penumbra of a line source, half as wide as the lamp is long
//          times how far off the wall the board hangs times how much of the
//          lamp lies across the edge. From memory)
// Author:  patternflow-lab
// Date:    2026-12-31
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 803, sheet 805
// Round:   805
// ===============================
// @matrix 64x128
// @knobs Tube=-1..1, Broad=0..4, Order=0..1, Lift=-1..1
// Buttons: K1 tap knocks the two lamps apart, and they swing back
//
// Knob 1: Tube. How long the lamps are. Down here they are two points, and every shadow is cut with a knife. Up there they are far longer than the panel, the shadows melt into one another, and an edge is sharp only while a lamp lies along it
// Knob 2: Broad. How broad the boards are. Down here they are laths, and the wall is white with thin coloured lines on it. Up there they nearly close, and the light comes through the gaps that are left
// Knob 3: Order. How the boards hang. Down here each has a way of its own and they cross, up there all four lie the same way, side by side, and the panel is stripes
// Knob 4: Lift. How far off the wall the boards hang. Down here they lie on it, both lamps throw the same shadow and the picture is black on white. The further they come away, the further the two shadows part, and all of it turns to colour
//
const W = 64, H = 128;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const wide = (a, b, k) => Math.floor((a * b) / 2 ** k); // a product too large for 32 bits, and down again
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [-1, 0, 0, -1], TOP = [1, 4, 1, 1];
const GLIDE = 41;
const N = 4, STEP = 8;
const BOARD = [ // dir (degrees), a point on it x y, half width, how far off the wall (256), slot, half width in order
  [-26, 7, 13, 2560, 120, -1, 1500], [66, -46, 20, 6144, 320, 3, 1100], [-62, -11, -6, 760, 235, 1, 640], [8, 6, -46, 1000, 60, -3, 1000],
];
const LEAN = 62, GAP = 2700;
const LONG = [80, 3840, 10000];
const LIFT = 340;
const THIN = 400, FULL = [3000, 2350];
const HANG = [[-15, 7], [15, -7]];
const TURN = [6144, 14000], TWIST = [34, 80, 120, 50], SWING = [1130, 760, 910, 640];
const KEEP = [2200, 240], KNOCK = [48000, 620000, 3200, 380];
const SHARP = 140;
const INK = [
  [[0, 0, 0, 0], [90, 84, 14, 40], [180, 214, 88, 52], [255, 255, 196, 132]],
  [[0, 0, 0, 0], [90, 10, 12, 96], [180, 30, 52, 190], [255, 62, 96, 240]],
];

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), on: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, left: 0, rest: 999, push: 0, apart: 0, fly: 0,
    a: new Int32Array(N), d: new Int32Array(N), lean: 0, q: new Int32Array(3), w: new Int32Array(3), x: new Int32Array(4), v: new Int32Array(4),
    nx: new Int32Array(N), ny: new Int32Array(N), off: new Int32Array(N), half: new Int32Array(N), far: new Int32Array(N), sway: new Int32Array(N), dir: new Int32Array(N), long: 0,
    sum: new Int32Array(1025), tone: new Uint32Array(2050), lit: [new Int32Array(W), new Int32Array(W)],
  };
  for (let o = 0; o < 2; o++) for (let i = 0, a = 0; i <= 1024; i++) {
    const v = min(255, (i * root(i * 1024)) >> 12);
    while (v > INK[o][a + 1][0]) a++;
    const c = INK[o][a], e = INK[o][a + 1];
    for (let z = 1; z < 4; z++) s.tone[1025 * o + i] |= (c[z] + div((e[z] - c[z]) * (v - c[0]), e[0] - c[0])) << (10 * z - 10);
  }
  let all = 0; // how much of a lamp is hidden, by how far along it a board's edge has come. It dims towards its ends
  for (let i = 0; i < 1024; i++) s.sum[i] = all, all += 1024 - ((768 * (((i - 512) * (i - 512)) >> 8)) >> 10);
  s.sum[1024] = all;
  for (let i = 0; i <= 1024; i++) s.sum[i] = div(s.sum[i] * 1024, all);
  const fx = deal(s, 2), fy = deal(s, 2), flip = (a) => { if (fx) a = 32768 - a; if (fy) a = -a; return a; };
  s.lean = flip(div(LEAN * 65536, 360));
  for (let i = 0; i < N; i++) {
    const b = BOARD[i], a = div((b[0] + 90) * 65536, 360) + deal(s, 2184) - 1092, x = b[1] * 256 + deal(s, 2048) - 1024, y = b[2] * 256 + deal(s, 2048) - 1024;
    s.d[i] = (sine(a + 16384) * x + sine(a) * y) >> 14;
    let t = (flip(a) - s.lean) & 65535;
    if (t >= 49152) t -= 65536; else if (t >= 16384) t -= 32768, s.d[i] = -s.d[i];
    s.a[i] = t;
  }
  s.q[0] = (deal(s, 2400) - 1200) * 1024, s.q[1] = (3200 + deal(s, 2600)) * 1024, s.q[2] = -(2000 + deal(s, 2600)) * 1024, s.w[0] = deal(s, 2) ? 800000 : -800000, s.w[1] = 700000, s.w[2] = -900000;
  for (let i = 0; i < 4; i++) s.x[i] = (deal(s, 25) - 12) * 65536, s.v[i] = (deal(s, 2) ? 9 : -9) * 65536;
}

const deal = (s, n) => { s.seed = mix(s.seed, 5); return Math.floor((((s.seed >>> 8) & 65535) * n) / 65536); };
function root(v) { let r = 0; for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; }
const sine = (t) => { const h = (t & 32767) >> 2, p = (h * (8192 - h)) >> 12, r = div(262144 * p, 81920 - 4 * p); return t & 32768 ? -r : r; }; // 65536 to a turn, 16384 to one

function tune(s) {
  const a = s.k[0] >> 4, b = s.k[1] >> 6, o = s.k[2] >> 4, c = s.k[3] >> 4; // -4096..4096, 0..4096, 0..4096, -4096..4096
  const u = a + 4096, up = max(0, a), dn = c + 4096;
  s.long = a < 0 ? LONG[0] + (((LONG[1] - LONG[0]) * ((u * (1638 + ((2458 * u) >> 12))) >> 12)) >> 12) : LONG[1] + ((LONG[2] * ((up * (1024 + ((3072 * up) >> 12))) >> 12)) >> 12);
  const lift = c < 0 ? (dn * (1638 + ((2458 * dn) >> 12))) >> 12 : 4096 + ((LIFT * c) >> 8);
  for (let i = 0; i < N; i++) {
    const t = s.lean + ((s.a[i] * (4096 - o)) >> 12), w = BOARD[i][3] + (((BOARD[i][6] - BOARD[i][3]) * o) >> 12), full = max(FULL[0] + (((FULL[1] - FULL[0]) * o) >> 12), w + 2300), g = (BOARD[i][4] * lift) >> 12;
    s.dir[i] = t, s.far[i] = g, s.sway[i] = (BOARD[i][4] * (c < 0 ? lift : 4096 + ((lift - 4096) >> 3))) >> 12;
    s.off[i] = (s.d[i] * (4096 - o) + BOARD[i][5] * GAP * o) >> 12;
    const h = b < 2048 ? THIN + (((w - THIN) * ((b * (1024 + ((3072 * b) >> 11))) >> 12)) >> 11) : w + (((full - w) * (b - 2048)) >> 11);
    s.half[i] = h + ((((h * g) >> 10) * min(2048, 4096 - b)) >> 11);
  }
}

function step(s) {
  if (s.push) s.push--, s.w[1] += KNOCK[0], s.w[2] -= KNOCK[0], s.fly += KNOCK[1];
  s.fly -= ((s.apart >> 6) * KNOCK[2] + (s.fly >> 6) * KNOCK[3]) >> 7, s.apart += s.fly >> 7; // knocked apart, they come back at once
  const a = s.q[0] >> 10, b = s.q[1] >> 10, c = s.q[2] >> 10, hold = (b - a) * TWIST[1], tie = (c - b) * TWIST[2]; // how hard each cord is wound
  s.w[0] += ((hold >> 3) - a * TWIST[0]) >> 7; // the boards are eight times as heavy to turn as a tube
  s.w[1] += (tie - hold) >> 7, s.w[2] -= (tie + c * TWIST[3]) >> 7;
  let e = 0;
  for (let i = 0; i < 3; i++) { const w = s.w[i] >> 14, q = s.q[i] >> 14; e += (((w * w) >> 4) + ((q * q) >> 6)) << (i ? 0 : 2); }
  const slow = clip(KEEP[0] - e, -5000, 200);
  for (let i = 0; i < 3; i++) s.w[i] += ((s.w[i] >> 12) * slow) >> 11, s.q[i] += s.w[i] >> 7;
  for (let i = 0; i < 4; i++) {
    s.v[i] -= ((s.x[i] >> 10) * SWING[i]) >> 7;
    const v = s.v[i] >> 12, x = s.x[i] >> 12;
    s.v[i] += ((s.v[i] >> 10) * clip(KEEP[1] - ((v * v + ((x * x * SWING[i]) >> 10)) >> 8), -500, 60)) >> 7, s.x[i] += s.v[i] >> 7;
  }
}

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [];
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625);
  s.part -= t * 15625, s.rest = min(999, s.rest + t);
  let moved = !s.on;
  for (let i = 0; i < 4; i++) {
    const to = Math.floor(clip(v[i] ?? [0, 2, 0, 0.06][i], LOW[i], TOP[i]) * 65536 + 0.5), d = to - s.k[i];
    if (d) s.k[i] = !s.on || mag(d) < 128 ? to : s.k[i] + div(d * t, t + GLIDE), moved = true;
  }
  s.on = 1;
  if (moved) tune(s);
  if (input && input.btnPressed && input.btnPressed[0] && s.rest > 500) s.rest = 0, s.push = 18;
  for (s.left += t; s.left >= STEP; s.left -= STEP) step(s);
}

export function draw(display, params) {
  const s = params.st, C = s.sum, M = 1048576, job = [], away = (s.apart + (s.fly >> 10) * s.left) >> 8, round = (s.q[0] + (s.w[0] >> 10) * s.left) >> 8;
  for (let i = 0; i < N; i++) s.nx[i] = sine(s.dir[i] + round + 16384), s.ny[i] = sine(s.dir[i] + round);
  const ax = (away * sine(s.lean + round + 24576)) >> 14, ay = (away * sine(s.lean + round + 8192)) >> 14;
  for (let k = 0; k < 2; k++) {
    const turn = ((s.q[k + 1] + (s.w[k + 1] >> 10) * s.left) >> 8) + TURN[k] - round, cx = ((s.x[2 * k] + (s.v[2 * k] >> 10) * s.left) >> 8) + (k ? ax : -ax), cy = ((s.x[2 * k + 1] + (s.v[2 * k + 1] >> 10) * s.left) >> 8) + (k ? ay : -ay);
    for (let i = 0; i < N; i++) {
      const g = s.far[i], nx = s.nx[i], ny = s.ny[i], along = mag(sine(turn - s.dir[i] + 16384)); // how much of the tube's length lies across the board
      const blur = max(SHARP, wide(g * s.long, along, 22)), r = div(134217728, blur), sx = -wide(nx, r, 14), sy = -wide(ny, r, 14);
      const at = s.off[i] - ((g * ((nx * HANG[k][0] + ny * HANG[k][1]) >> 6) + s.sway[i] * ((nx * cx + ny * cy) >> 14)) >> 8), h = s.half[i]; // where the middle of its shadow lies
      const a = 524288 + wide(at - h, r, 8) - ((63 * sx) >> 1) - ((127 * sy) >> 1);
      job.push([k, a, wide(2 * h, r, 8), sx, sy]);
    }
  }
  for (let y = 0; y < H; y++) {
    s.lit[0].fill(16384), s.lit[1].fill(16384);
    for (const j of job) {
      const to = s.lit[j[0]], sx = j[3];
      let a = j[1] + y * j[4], b = a + j[2], x = 0, end = W;
      if (sx > 0) x = b < 0 ? div(-b, sx) : 0, end = a < M ? min(W, div(M - a, sx) + 1) : 0;
      else if (sx < 0) x = a > M ? div(a - M, -sx) : 0, end = b > 0 ? min(W, div(b, -sx) + 1) : 0;
      else if (b <= 0 || a >= M) end = 0;
      for (a += x * sx, b += x * sx; x < end; x++, a += sx, b += sx) to[x] = (to[x] * (1024 - C[clip(b >> 10, 0, 1024)] + C[clip(a >> 10, 0, 1024)])) >> 10;
    }
    for (let x = 0; x < W; x++) {
      const t = s.tone[s.lit[0][x] >> 4] + s.tone[1025 + (s.lit[1][x] >> 4)];
      display.setPixel(x, y, min(255, t & 1023), min(255, (t >> 10) & 1023), min(255, (t >> 20) & 1023));
    }
  }
}
