// ===== Patternflow pattern =====
// Title:   Shell Crossing
// Family:  shell-crossing
// Idea:    The panel has 8192 LEDs and here it has 8192 lights, one for each.
//          None is ever made or put out, they are only carried somewhere else.
//          Three slow waves go over them one after the other, and each moves
//          what the one before has already moved. Where they thin out a light
//          stands by itself and the ground is a net of green specks. Where
//          those behind have run past those in front the sheet lies over
//          itself, three deep, then nine. It is gold there and you can see
//          through it, and along the fold where they turn back they crowd
//          into a white edge. The waves share one strength between them, so as
//          one fold opens another is laid somewhere else, and it does not come
//          round again.
//          (Matter that only drifts ends up in sheets and threads like these,
//          and the moment one layer runs through the next is called shell
//          crossing. From memory)
// Author:  patternflow-lab
// Date:    2027-01-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 818, sheet 820
// Round:   820
// ===============================
// @matrix 64x128
// @knobs Depth=-1..1, Folds=0..4, Slide=0..1, Few=0.06..1
// Buttons: K3 tap sends a ring through the sheet from the middle of the panel, and it pushes the lights ahead of it. Up to four run at once
//
// Knob 1: Depth. How far the waves carry the lights. Down here nobody passes anybody, and the sheet is whole, green, and only a little thicker here than there. From the first click it draws together into ridges, they tear open into gold bands, and up there the bands are so wide that they lie across one another over most of the panel
// Knob 2: Folds. How many waves there are. Down here one is left and it lays a single broad band across the panel. On the way up they come in one at a time, each across the ones before, until five have broken it up into a mesh of narrow ones
// Knob 3: Slide. Which way a wave pushes, along itself or sideways. Down here it pushes along, and that is what folds the sheet. On the way up it slides them past one another instead and further, the gold closes up into a line, and up there the sheet is flat and green again and the rows of lights lie in tight bent stripes
// Knob 4: Few. How many places the lights set out from. Down here each has its own. On the way up every sixteen draw together, until 512 bright specks are left and you can follow a single one through a fold
//
const W = 64, H = 128, N = W * H;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const LOW = [-1, 0, 0, 0.06], TOP = [1, 4, 1, 1]; // where the four knobs end
const GLIDE = 41; // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
const F = 5, T = 1024; // how many waves there are, and how finely a turn of one is written down
const WAY = [[3664, 1832], [0, 4096], [3664, -1832], [2896, 2896], [3974, -993]], LONG = [146, 326, 146, 115, 79]; // which way each of them runs, 4096 to one, and how far it carries a light when they first meet, 16 to an LED
const PACE = [1500, 3700, 2400, 5200, 6100], HOLD = 24000, SPEED = 3000; // how hard each is drawn back, how hard the strength they share is held, and how fast they go
const DEEP = [2600, 12000, 17000]; // how deep the folds are with K1 down, in the middle and up, 4096 where the lights first meet
const TURN = [2600, 13000], FURTHER = 2125; // how far the push is turned from the way the wave runs with K3 down and up, 65536 to a turn, and how much further it goes up there, 4096 to twice as far
const BEND = [6, 5], DRIFT = [368, 496]; // the whole sheet sways by this much across and down, in LEDs, so no fold is ever straight, and how fast, 1048576 to a turn in a 64th of a second
const RING = [12, 64, 7, 1300]; // how hard the ring pushes, how fast it runs and how wide it is, in LEDs, and how long it lasts, 1024 to a second
const FILL = [256, 1024, 350, 100, 176]; // how soon an LED is full, 65536 over this to fall to a third, 64 to a light: in all, for green, for gold and for white, and how much has to lie there before white begins
const FRONT = [16, 170, 104], BACK = [255, 185, 10], HOT = [255, 255, 235];
const LAST = 60; // how long an LED takes to follow, 1024 to a second
export function setup(params) {
  const s = params.st = { k: Int32Array.of(65536, 131072, 0, 0), on: 0, part: 0, left: 0, since: 0, any: 0, cx: 32, cy: 64,
    p: new Int32Array(F * 2), v: new Int32Array(F * 2), g: new Int32Array(F), sway: new Int32Array(2), ring: new Int32Array(4).fill(-1), push: new Int32Array(300),
    sin: new Int16Array(T), far: new Int32Array(F * T), across: new Int16Array(T), down: new Int16Array(T), col: new Int32Array(W), row: new Int32Array(H), dist: new Uint16Array(33 * 65),
    lie: new Uint32Array(N * 2), sum: [new Uint32Array(W), new Uint32Array(W), new Uint32Array(W)], turn: 0, lit: new Uint16Array(N), gilt: new Uint16Array(N), level: new Uint8Array(1024), ink: new Uint32Array(16 * 256) };
  for (let i = 0; i < T; i++) s.sin[i] = sine(i * 64);
  // What an LED shows is written down once, for every step of how much lies there and of how gold it is.
  for (let i = 0, full = 65536, a = 65536, b = 65536, c = 65536; i < 1024; i++) {
    const l = s.level[i] = ((65536 - full) * 255) >> 16, green = (65536 - a) >> 8, gold = (65536 - b) >> 8, white = (65536 - c) >> 8;
    for (let j = 0; j < 16; j++) {
      const e = green * (15 - j), f = gold * j, one = (k) => min(255, div(e * FRONT[k] + f * BACK[k], 3840) + ((white * HOT[k]) >> 8));
      for (let n = l; n < 256 && (n === l || i === 1023); n++) s.ink[j * 256 + n] = one(0) | (one(1) << 8) | (one(2) << 16);
    }
    full -= (full * FILL[0]) >> 16, a -= (a * FILL[1]) >> 16, b -= (b * FILL[2]) >> 16;
    if (i >= FILL[4]) c -= (c * FILL[3]) >> 16;
  }
  for (let y = 0; y <= 64; y++) for (let x = 0; x <= 32; x++) s.dist[y * 33 + x] = root((x * x + y * y) * 4096);
  let r = Math.floor(Math.random() * 4294967296) >>> 0;
  const deal = () => { r = (Math.imul(r, 1664525) + 1013904223) >>> 0; return r >>> 16; };
  for (let i = 0; i < F * 2; i++) s.p[i] = ((deal() & 4095) - 2048) * 24, s.v[i] = ((deal() & 4095) - 2048) * 24;
  for (let i = 0; i < 2; i++) s.sway[i] = deal() * 16;
  for (let i = 0; i < 640; i++) beat(s); // ten seconds, until they have found their strength
}
function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
function root(n) {
  let r = 0;
  for (let b = 32768; b; b >>= 1) if (r + b < 46341 && (r + b) * (r + b) <= n) r += b;
  return r;
}
// A 64th of a second. Each wave is two weights on springs, one for its sine and one for its cosine, so it can run either way, stand or die down.
// What all ten have together is held at one strength and their speed at one speed. Nothing else ties them, and that keeps them from ever settling.
function beat(s) {
  let much = 0, fast = 0;
  for (let i = 0; i < F * 2; i++) { const a = s.p[i] >> 6, b = s.v[i] >> 6; much += (a * a) >> 8, fast += (b * b) >> 8; }
  const pull = (HOLD * clip(much - 4096, -4096, 8192)) >> 12, give = clip(div(SPEED - fast, 2), -2048, 2048);
  for (let i = 0; i < F * 2; i++) s.v[i] += ((((s.v[i] >> 4) * give) >> 8) - (((s.p[i] >> 4) * (PACE[i >> 1] + pull)) >> 8)) >> 6;
  for (let i = 0; i < F * 2; i++) s.p[i] += s.v[i] >> 6;
  s.sway[0] = (s.sway[0] + DRIFT[0]) & 1048575, s.sway[1] = (s.sway[1] - DRIFT[1]) & 1048575;
}
export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [];
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625;
  for (let i = 0; i < 4; i++) {
    const w = Math.floor((clip(v[i] ?? [0, 2, 0, 0.06][i], LOW[i], TOP[i]) - LOW[i]) * 65536 + 0.5), to = i === 3 ? div(w * 512, 481) : w, d = to - s.k[i];
    if (d) s.k[i] = !s.on || mag(d) < 128 ? to : s.k[i] + div(d * t, t + GLIDE);
  }
  for (s.left += t; s.left >= 16; s.left -= 16) beat(s);
  lay(s);
  rings(s, t, input && input.btnPressed && input.btnPressed[2]);
  s.since = s.on ? min(s.since + t, 1 << 20) : 1 << 20, s.on = 1;
}
// Where a light is takes one whole number. Its upper half is how far across the panel it is and its lower half how far down, 65536 to the panel each, so to
// carry it is one addition and it comes in again at the other side by itself. This writes down for every wave what it adds to a light that stands at each
// place along it. The lowest bit is set where the wave turns the sheet over, and after all of them it says which side is up.
function lay(s) {
  const k2 = s.k[1] >> 4, k3 = s.k[2] >> 4, half = s.k[0] >> 16 ? 1 : 0, deep = DEEP[half] + (((DEEP[half + 1] - DEEP[half]) * ((s.k[0] - half * 65536) >> 4)) >> 12);
  const q = new Int32Array(F * 2);
  let all = 0;
  for (let k = 0; k < F; k++) {
    s.g[k] = k ? clip(k2 - (k - 1) * 4096, 0, 4096) : 4096;
    for (let i = 2 * k; i < 2 * k + 2; i++) q[i] = (s.p[i] + (((s.v[i] >> 6) * s.left) >> 4)) >> 4, all += (((q[i] * q[i]) >> 12) * s.g[k]) >> 12;
  }
  const have = max(2400, root(min(all, 524287) << 12)), turn = TURN[0] + (((TURN[1] - TURN[0]) * k3) >> 12), ct = sine(turn + 16384) >> 2, st = sine(turn) >> 2;
  for (let k = 0; k < F; k++) if (s.g[k]) {
    const far = (((div(deep * s.g[k], have) * LONG[k]) >> 8) * (4096 + ((k3 * FURTHER) >> 12))) >> 12, back = -LONG[k] * 65536;
    const a = clip((clip(q[2 * k], -16384, 16384) * far) >> 12, -23000, 23000), b = clip((clip(q[2 * k + 1], -16384, 16384) * far) >> 12, -23000, 23000);
    const dx = (WAY[k][0] * ct - WAY[k][1] * st) >> 12, dy = (WAY[k][0] * st + WAY[k][1] * ct) >> 12;
    for (let i = 0; i < T / 2; i++) { // the other half of the turn is the same the other way
      const x = s.sin[i], y = s.sin[i + T / 4], z = (a * x + b * y) >> 14, d = ((a * y - b * x) >> 14) * ct, u = (z * dx) >> 10, v = ((z * dy) >> 12) * 2;
      s.far[k * T + i] = (u * 65536 + v) | (d < back ? 1 : 0), s.far[k * T + T / 2 + i] = (-u * 65536 - v) | (d > -back ? 1 : 0);
    }
  }
  const i0 = (s.sway[0] + ((DRIFT[0] * s.left) >> 4)) >> 10, i1 = (s.sway[1] - ((DRIFT[1] * s.left) >> 4)) >> 10, few = s.k[3] >> 4;
  for (let i = 0; i < T; i++) s.across[i] = (s.sin[(i + i0) & (T - 1)] * BEND[0]) >> 4, s.down[i] = ((s.sin[(i + i1) & (T - 1)] * BEND[1]) >> 6) * 2;
  for (let i = 0; i < W; i++) s.col[i] = (i * 256 + ((((i & 60) * 256 + 384 - i * 256) * few) >> 12)) * 262144 | 0;
  for (let j = 0; j < H; j++) s.row[j] = (j * 256 + ((((j & 124) * 256 + 384 - j * 256) * few) >> 12)) * 2;
}
// The rings run through the sheet and not over the panel, so a fold bends them too.
function rings(s, t, hit) {
  s.any = 0;
  for (let j = 0; j < 4; j++) if (s.ring[j] >= 0) { s.ring[j] += t; if (s.ring[j] >= RING[3]) s.ring[j] = -1; else s.any = 1; }
  if (hit) {
    if (!s.any) middle(s);
    let j = 0;
    for (let i = 1; i < 4; i++) if (s.ring[j] >= 0 && (s.ring[i] < 0 || s.ring[i] > s.ring[j])) j = i;
    s.ring[j] = t, s.any = 1;
  }
  if (s.any) for (let i = 0; i < 300; i++) {
    let h = 0;
    for (let j = 0; j < 4; j++) if (s.ring[j] >= 0) {
      const c = 512 - mag(div((i * 16 + 8 - ((s.ring[j] * RING[1]) >> 4)) * 256, RING[2] * 64));
      if (c > 0) h += (div(((((c * c) >> 9) * (1536 - 2 * c)) >> 9) * min(256, 80 + s.ring[j] * 2), RING[3]) * (RING[3] - s.ring[j])) >> 8;
    }
    s.push[i] = div(h * RING[0] * 128, i * 16 + 136);
  }
}
// Where the light of LED i, j is now.
function land(s, i, j) {
  const { far, g } = s;
  let at = s.col[i] + s.row[j] | 0;
  if (s.any) {
    const u = ((i - s.cx + 96) & 63) - 32, v = ((j - s.cy + 192) & 127) - 64, h = s.push[s.dist[mag(v) * 33 + mag(u)] >> 4];
    at = at + u * h * 262144 + v * h * 2 | 0;
  }
  // how far along each wave it stands: one across and one down, one down, one across and one up, one across and two down, two across and one up
  at = at + far[((at >> 16) + at >> 6) & (T - 1)] | 0;
  if (g[1]) at = at + far[T + ((at >> 6) & (T - 1))] | 0;
  if (g[2]) at = at + far[2 * T + ((at >> 16) - at >> 6 & (T - 1))] | 0;
  if (g[3]) at = at + far[3 * T + ((at >> 16) + 2 * at >> 6 & (T - 1))] | 0;
  if (g[4]) at = at + far[4 * T + ((at >> 15) - at >> 6 & (T - 1))] | 0;
  at = at + s.across[(at >> 6) & (T - 1)] * 65536 | 0;
  return at + s.down[at >>> 22] | 0;
}
function middle(s) { // the light that stands nearest to the middle of the panel
  for (let j = 0, best = 1 << 30; j < H; j += 2) for (let i = 0; i < W; i += 2) {
    const at = land(s, i, j), x = (at >>> 26) - 32, y = ((at >> 9) & 127) - 64, d = x * x + y * y;
    if (d < best) best = d, s.cx = i, s.cy = j;
  }
}
function wide(s, y, to) { // Each LED takes in the next one across and the two below, so a light is never wider or narrower for where it stands between them.
  const { lie } = s, y1 = (y + W) & 8191;
  for (let x = 0; x < W; x++) to[x] = lie[y + x] + lie[y1 + x] + lie[N + y + x] + lie[N + y1 + x];
  const first = to[0];
  for (let x = 0; x < W; x++) to[x] += x < W - 1 ? to[x + 1] : first;
}
export function draw(display, params) {
  const s = params.st, { lie, lit, gilt, level, ink, sum } = s, on = div(s.since * 256, s.since + LAST);
  // One frame carries the lights of every other row and the next one the rest. Each half stays where it was for the frame between.
  for (let half = s.since >> 20 ? 2 : 1; half; half--) {
    const o = s.turn * N;
    lie.fill(0, o, o + N);
    for (let j = s.turn; j < H; j += 2) for (let i = 0; i < W; i++) {
      // A light lies across four LEDs, 64 in all. Face down it counts once more in the upper half, all on one LED.
      const at = land(s, i, j), x = at >>> 26, y = o + ((at >> 3) & 8128), x1 = (x + 1) & 63, y1 = o + ((y + 64) & 8191), u = (at >> 23) & 7, v = (at >> 6) & 7, w = u * v;
      lie[y + x] += (at & 1) * 4194304 + 64 - 8 * u - 8 * v + w, lie[y + x1] += 8 * u - w, lie[y1 + x] += 8 * v - w, lie[y1 + x1] += w;
    }
    s.turn ^= 1;
  }
  s.since = 0;
  wide(s, 0, sum[0]), sum[2].set(sum[0]);
  for (let y = 0; y < N; y += W) {
    const a = sum[(y >> 6) & 1], b = y + W < N ? sum[((y >> 6) + 1) & 1] : sum[2];
    if (y + W < N) wide(s, y + W, b);
    for (let x = 0, was = (a[63] >>> 16) + (b[63] >>> 16); x < W; x++) {
      const p = y + x, now = (a[x] >>> 16) + (b[x] >>> 16);
      lit[p] += ((level[min(1023, (a[x] & 65535) >> 2)] * 128 - lit[p]) * on) >> 8, gilt[p] += ((min(255, (was + now) * 2) * 128 - gilt[p]) * on) >> 8; // gold wherever some of what lies here or next to it is face down
      was = now;
      const c = ink[(gilt[p] >> 11) * 256 + ((lit[p] + 64) >> 7)];
      display.setPixel(x, y >> 6, c & 255, (c >> 8) & 255, c >> 16);
    }
  }
}
