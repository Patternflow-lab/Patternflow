// ===== Patternflow pattern =====
// Title:   Shell Crossing
// Family:  shell-crossing
// Idea:    The panel has 8192 LEDs and here it has 8192 lights, one for each.
//          None is ever made or put out, they are only carried somewhere else.
//          Three slow waves go over them one after the other, and each moves
//          what the one before has already moved. Where they thin out a light
//          stands nearly by itself and the ground is a net of dim jade beads.
//          Where those behind have run past those in front the sheet lies over
//          itself, three deep, then nine. It is copper there and you can see
//          through it, and where they turn back they crowd into a bright edge.
//          The waves share one strength between them, so as one fold opens
//          another is laid somewhere else, and it does not come round again.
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
// Buttons: K3 tap sends a ring out from the middle of the panel. It sweeps the lights up ahead of it and leaves the dark behind, and they drift back in. Up to four run at once
//
// Knob 1: Depth. How far the waves carry the lights. Down here the sheet is jade and nearly whole, with at most one bright line where the first of them have just run past the rest. On the way up the sheet slips to the right, the line opens into a copper band, others tear open beside it, and up there the bands are so wide that they lie across one another over most of the panel
// Knob 2: Folds. How many waves there are. Down here one is left and it lays a single broad band across the panel. On the way up they come in one at a time, each across the ones before, until five have broken it up into a mesh of narrow ones
// Knob 3: Slide. Which way a wave pushes, along itself or sideways. Down here it pushes along, and that is what folds the sheet. On the way up it slides the lights past one another instead and the whole sheet slips down. The copper closes up into a line, and up there the sheet is open and jade again and the rows of lights lie in tight bent stripes
// Knob 4: Few. How many threads the sheet is strung from. Down here every column of lights is its own. From the first click every four draw together, the threads set off across and the sheet comes up a little. From a third of the way up they close up in pairs as well, until eight are left with the dark between them and you can follow one of them in and out of a fold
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
const DEEP = [5600, 12000, 17000]; // how deep the folds are with K1 down, in the middle and up, 4096 where the lights first meet
const TURN = [2600, 13000], FURTHER = 1300; // how far the push is turned from the way the wave runs with K3 down and up, 65536 to a turn, and how much further it goes up there, 4096 to twice as far
const MOVE = [48, 72, -32, 32]; // how far the whole sheet slips to the right on the way up K1 and down on the way up K3 and K4, and how far K4 slips the threads across before they are folded, in LEDs, so that every click is seen at once
const BEND = [8, 6], DRIFT = [368, 496]; // the whole sheet sways by this much across and down, in LEDs, so no fold is ever straight, and how fast, 1048576 to a turn in a 64th of a second
const RING = [24, 72, 16, 1500]; // how hard the ring pushes, how fast it runs and how wide it is, in LEDs, and how long it lasts, 1024 to a second
const FILL = [256, 1300, 330, 110, 120]; // how soon an LED is full, 65536 over this to come two thirds of the way, 64 to a light: in all, for jade, for copper and for yellow, and how much has to lie there before the yellow begins
const FRONT = [0, 136, 124], BACK = [255, 142, 0], HOT = [200, 255, 170];
const LAST = 66, TINT = 90, COPPER = 128; // how long an LED takes to follow, and how long its colour does, 1024 to a second, and how little of what lies there has to be face down for all of it to be copper, 1024 over this to the whole
export function setup(params) {
  const s = params.st = { k: Int32Array.of(65536, 131072, 0, 0), on: 0, part: 0, left: 0, since: 0, any: 0,
    p: new Int32Array(F * 2), v: new Int32Array(F * 2), g: new Int32Array(F), sway: new Int32Array(2), ring: new Int32Array(4).fill(-1), push: new Int32Array(2561), away: new Uint16Array(2561),
    sin: new Int16Array(T), far: new Int32Array(F * T), across: new Int16Array(T), down: new Int16Array(T), col: new Int32Array(W),
    lie: new Uint32Array(N * 2), sum: [new Uint32Array(W), new Uint32Array(W), new Uint32Array(W)], turn: 0, lit: new Uint16Array(N), gilt: new Uint16Array(N), level: new Uint8Array(1024), tone: new Uint16Array(1024), ink: new Uint32Array(16 * 256) };
  for (let i = 0; i < T; i++) s.sin[i] = sine(i * 64);
  // What an LED shows is written down once, for every step of how much lies there and of how much of it is copper.
  for (let i = 0, full = 65536, a = 65536, b = 65536, c = 65536; i < 1024; i++) {
    const l = s.level[i] = ((65536 - full) * 255) >> 16, jade = (65536 - a) >> 8, copper = (65536 - b) >> 8, yellow = (65536 - c) >> 8;
    for (let j = 0; j < 16; j++) {
      const e = jade * (15 - j), f = copper * j, one = (k) => min(255, div(e * FRONT[k] + f * BACK[k], 3840) + div(yellow * HOT[k] * j, 3840));
      for (let n = l; n < 256 && (n === l || i === 1023); n++) s.ink[j * 256 + n] = one(0) | (one(1) << 8) | (one(2) << 16);
    }
    full -= (full * FILL[0]) >> 16, a -= (a * FILL[1]) >> 16, b -= (b * FILL[2]) >> 16;
    if (i >= FILL[4]) c -= (c * FILL[3]) >> 16;
  }
  for (let i = 0; i < 1024; i++) s.tone[i] = min(32640, div(COPPER * 32768, i * 32 + 16)); // what one light face down is worth, for how much lies there
  for (let i = 0; i < 2561; i++) s.away[i] = root((i * 512 + 256) * 16); // how far from the middle a light is, 64 to an LED, from the square of it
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
function soon(v, by) { // 0 to 4096, faster at first by that much, so that the first click of a knob is seen
  return v + ((((v * (4096 - v)) >> 12) * by) >> 12);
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
  const k1 = s.k[0] >> 4, k2 = s.k[1] >> 4, k3 = soon(s.k[2] >> 4, 3277), deep = k1 < 4096 ? DEEP[0] + (((DEEP[1] - DEEP[0]) * soon(k1, 2458)) >> 12) : DEEP[1] + (((DEEP[2] - DEEP[1]) * (k1 - 4096)) >> 12);
  const q = new Int32Array(F * 2);
  let all = 0;
  for (let k = 0; k < F; k++) {
    s.g[k] = k ? soon(clip(k2 - (k - 1) * 4096, 0, 4096), 4096) : 4096;
    for (let i = 2 * k; i < 2 * k + 2; i++) q[i] = (s.p[i] + (((s.v[i] >> 6) * s.left) >> 4)) >> 4, all += (((q[i] * q[i]) >> 12) * s.g[k]) >> 12;
  }
  const have = max(1900, root(min(all, 524287) << 12)), turn = TURN[0] + (((TURN[1] - TURN[0]) * k3) >> 12), ct = sine(turn + 16384) >> 2, st = sine(turn) >> 2;
  for (let k = 0; k < F; k++) if (s.g[k]) {
    const far = (((div(deep * s.g[k], have) * LONG[k]) >> 8) * (4096 + ((((k3 * k3) >> 12) * FURTHER) >> 12))) >> 12, back = -LONG[k] * 65536;
    const a = clip((clip(q[2 * k], -16384, 16384) * far) >> 12, -23000, 23000), b = clip((clip(q[2 * k + 1], -16384, 16384) * far) >> 12, -23000, 23000);
    const dx = (WAY[k][0] * ct - WAY[k][1] * st) >> 12, dy = (WAY[k][0] * st + WAY[k][1] * ct) >> 12;
    for (let i = 0; i < T / 2; i++) { // the other half of the turn is the same the other way
      const x = s.sin[i], y = s.sin[i + T / 4], z = (a * x + b * y) >> 14, d = ((a * y - b * x) >> 14) * ct, u = (z * dx) >> 10, v = ((z * dy) >> 12) * 2;
      s.far[k * T + i] = (u * 65536 + v) | (d < back ? 1 : 0), s.far[k * T + T / 2 + i] = (-u * 65536 - v) | (d > -back ? 1 : 0);
    }
  }
  const i0 = (s.sway[0] + ((DRIFT[0] * s.left) >> 4)) >> 10, i1 = (s.sway[1] - ((DRIFT[1] * s.left) >> 4)) >> 10, k4 = s.k[3] >> 4, rope = soon(min(4096, k4 * 2), 2048), pair = clip((k4 * 3 - 4096) >> 1, 0, 4096), by = (k4 * MOVE[3]) >> 4, side = (k1 * MOVE[0]) >> 3, slip = ((s.k[2] >> 4) * MOVE[1] + k4 * MOVE[2]) >> 4;
  for (let i = 0; i < T; i++) s.across[i] = ((s.sin[(i + i0) & (T - 1)] * BEND[0]) >> 4) + side, s.down[i] = (((s.sin[(i + i1) & (T - 1)] * BEND[1]) >> 6) + slip) * 2;
  // The columns of one thread stand an eighth of a row apart, so it stays whole where it is drawn out.
  for (let i = 0; i < W; i++) s.col[i] = (i * 256 + by + ((((i & 60) * 256 + 384 - i * 256) * rope + (i & 4 ? -512 : 512) * pair) >> 12)) * 262144 + ((((i & 3) * 64 + (i & 4) * 8) * rope) >> 12) * 2 | 0;
}
// Writes down how far the rings push a light, for every distance from the middle. The lowest bit is set where it has been pushed past those in front of it.
function rings(s, t, hit) {
  s.any = 0;
  for (let j = 0; j < 4; j++) if (s.ring[j] >= 0) { s.ring[j] += t; if (s.ring[j] >= RING[3]) s.ring[j] = -1; else s.any = 1; }
  if (hit) {
    let j = 0;
    for (let i = 1; i < 4; i++) if (s.ring[j] >= 0 && (s.ring[i] < 0 || s.ring[i] > s.ring[j])) j = i;
    s.ring[j] = t, s.any = 1;
  }
  if (s.any) for (let i = 0, last = 0; i < 2561; i++) {
    let h = 0;
    for (let j = 0; j < 4; j++) if (s.ring[j] >= 0) { // all that it has passed within its width is carried along, the nearer the front the further
      const c = ((s.ring[j] * RING[1]) >> 4) + RING[2] * 64 - s.away[i], w = c < 0 ? 0 : c < RING[2] * 64 ? div(c * 256, RING[2] * 64) : max(0, 256 - div((c - RING[2] * 64) * 64, RING[2] * 64));
      h += (div(w * min(256, 64 + s.ring[j]), RING[3]) * (RING[3] - s.ring[j])) >> 8;
    }
    const push = div(min(256, h) * RING[0] * 64, s.away[i] + 64), now = s.away[i] + ((s.away[i] * push) >> 8);
    s.push[i] = push * 2 + (now < last ? 1 : 0), last = now;
  }
}
// Where the light of LED i, j is now.
function land(s, i, j) {
  const { far, g } = s;
  let at = s.col[i] + j * 512 | 0;
  // how far along each wave it stands: one across and one down, one down, one across and one up, one across and two down, two across and one up
  at = at + far[((at >> 16) + at >> 6) & (T - 1)] | 0;
  if (g[1]) at = at + far[T + ((at >> 6) & (T - 1))] | 0;
  if (g[2]) at = at + far[2 * T + ((at >> 16) - at >> 6 & (T - 1))] | 0;
  if (g[3]) at = at + far[3 * T + ((at >> 16) + 2 * at >> 6 & (T - 1))] | 0;
  if (g[4]) at = at + far[4 * T + ((at >> 15) - at >> 6 & (T - 1))] | 0;
  at = at + s.across[(at >> 6) & (T - 1)] * 65536 | 0;
  at = at + s.down[at >>> 22] | 0;
  if (!s.any) return at;
  const u = (at >>> 22) - 512, v = ((at >> 5) & 2047) - 1024, h = s.push[(u * u + v * v) >> 9]; // 16 to an LED
  return at + ((u * (h >> 1)) >> 4) * 262144 + ((v * (h >> 1)) >> 4) * 2 + (h & 1) | 0;
}
function wide(s, y, to) { // Each LED takes in the next one across and the two below, so a light is never wider or narrower for where it stands between them.
  const { lie } = s, y1 = (y + W) & 8191;
  for (let x = 0; x < W; x++) to[x] = lie[y + x] + lie[y1 + x] + lie[N + y + x] + lie[N + y1 + x];
  const first = to[0];
  for (let x = 0; x < W; x++) to[x] += x < W - 1 ? to[x + 1] : first;
}
export function draw(display, params) {
  const s = params.st, { lie, lit, gilt, level, tone, ink, sum } = s, on = div(s.since * 256, s.since + LAST), dye = div(s.since * 256, s.since + TINT);
  // One frame carries the lights of every other row and the next one the rest. Each half stays where it was for the frame between.
  for (let half = s.since >> 20 ? 2 : 1; half; half--) {
    const o = s.turn * N;
    lie.fill(0, o, o + N);
    for (let j = s.turn; j < H; j += 2) for (let i = 0; i < W; i++) {
      // A light lies across four LEDs, 64 in all. Face down it counts once more above that, in the upper twelve bits.
      const at = land(s, i, j), x = at >>> 26, y = o + ((at >> 3) & 8128), x1 = (x + 1) & 63, y1 = o + ((y + 64) & 8191), u = (at >> 23) & 7, v = (at >> 6) & 7, w = u * v;
      lie[y + x] += (at & 1) * 1048576 + 64 - 8 * u - 8 * v + w, lie[y + x1] += 8 * u - w, lie[y1 + x] += 8 * v - w, lie[y1 + x1] += w;
    }
    s.turn ^= 1;
  }
  s.since = 0;
  wide(s, 0, sum[0]), sum[2].set(sum[0]);
  for (let y = 0; y < N; y += W) {
    const a = sum[(y >> 6) & 1], b = y + W < N ? sum[((y >> 6) + 1) & 1] : sum[2];
    if (y + W < N) wide(s, y + W, b);
    for (let x = 0, was = (a[63] >>> 20) + (b[63] >>> 20); x < W; x++) {
      const p = y + x, all = a[x] & 1048575, now = (a[x] >>> 20) + (b[x] >>> 20);
      lit[p] += ((level[min(1023, all >> 2)] * 128 - lit[p]) * on) >> 8, gilt[p] += ((min(32640, min(1023, was + now) * tone[min(1023, all >> 5)]) - gilt[p]) * dye) >> 8; // the more of what lies here and next to it is face down, the more copper
      was = now;
      const c = ink[(gilt[p] >> 11) * 256 + ((lit[p] + 64) >> 7)];
      display.setPixel(x, y >> 6, c & 255, (c >> 8) & 255, c >> 16);
    }
  }
}
