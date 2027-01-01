// ===== Patternflow pattern =====
// Title:   Unicursal
// Family:  unicursal
// Idea:    There is one line on the panel. It goes through every place once,
//          never crosses itself and comes back to where it began. Twelve lights
//          crawl along it, nearly white in front, and what they have passed
//          cools through orange and scarlet to black. The line turns back on
//          itself so often that a light comes down right beside where it went
//          up, so slats of every warmth pile up next to one another with a
//          thin dark seam between. Where no light has been for a while the line
//          is laid anew in the dark, and it is still one line then. Where it
//          runs to the side more and where it runs up and down more drifts
//          slowly. All the lights go at one speed, because they are on one
//          line, and they go faster while more of the lit line leads down.
//          (A tree that joins all the posts of a grid and closes no ring has
//          one line round it, and that line passes every cell beside the posts
//          once. Hang one post on another rail and both are still true. From
//          memory)
// Author:  patternflow-lab
// Date:    2027-01-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 820, sheet 822
// Round:   822
// ===============================
// @matrix 64x128
// @knobs Bend=-1..1, Stand=0..4, Long=-1..1, Thin=-1..3
// Buttons: K2 tap lets light into the line near the middle. From the frame it is pressed it runs both ways along the line and lights up what had gone dark, and the twelve run faster for a moment
//
// Knob 1: Bend. How far the panel is bent round a point to the left of it. Down here the line lies level and plumb, in blocks. It opens in the middle, where the blocks fan out. On the way up the point comes close, and they sweep round it in rings and spokes
// Knob 2: Stand. Which way the line likes to run. Down here it runs out from the point in long rays. It opens in the middle with both. Up here it runs round the point in rings. The lights run while it is turned, and lay it the new way behind them
// Knob 3: Long. How far the light lasts behind each of the twelve. Down here they are sparks in the dark. It opens in the middle. Up here nothing gets time to go out, and the whole panel is one warm pavement
// Knob 4: Thin. How thin the line is. Down here it fills its place and the slats touch. It opens near there with a hair of dark between. On the way up it shrinks to a wire, and the way it winds can be followed with a finger
//
const W = 64, H = 128;
const NX = 16, NY = 32, NODES = NX * NY, SX = NX * 2, SY = NY * 2, CELLS = SX * SY, ONE = 4096; // the posts, across and down, and four cells round each. Whatever leaves on one side comes in on the other. 4096 to a cell
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const LOW = [-1, 0, -1, -1], SPAN = [65536, 32768, 65536, 32768]; // where the four knobs start, and what takes each from there to 131072
const GLIDE = 136; // how long the picture takes from one click of a knob to the next, 1024 to a second. It sets off in the frame the knob moves and goes at one speed all the way, so a hand that goes on turning meets no steps
const HEADS = 12; // as many lights
const MIX = 14000, TIES = 4000, MOST = 180; // how often a post is asked to let go of its rail before the first frame, then in a second, and in one frame at most
const LONG = 10; // how many cells stay lit behind a light with K3 down. It is twice as many at every seventh of the way up
const ACROSS = [620, 800, 1000, 1140, 1255], DOWN = [1255, 1140, 1000, 800, 620]; // how much of a cell an LED is across and down in the middle of the panel, for K2 down, a quarter of the way up and so on
const UPRIGHT = [-26000, -5000, 1000, 18000, 28000], ZONES = 15360, DRIFT = 1100; // how much rather a post takes a rail up or down than one to the side then, how much of that hangs on where it is, and how fast that drifts
const BEND = [0, 5800, 11000, 15200, 18600], SLACK = 2600; // 2^20 over how many LEDs off the middle the point is that the panel is bent round, K1. From SLACK down it stays there, and the bend is laid over the straight panel by less and less
const BIG = [4096, 4000, 3900, 3700, 3500]; // and how much of a cell an LED is then, 4096 to one
const ROLL = [0, 2400, 4000, 5000, 5700]; // and how far the line has gone round the point then, 256 to an LED, so that every place moves from the first click on
const LEAN = [3850, 1401]; // which way the point lies, a twentieth of a turn up from the left, 4096 to one
const WIDE = [5300, 3960, 2700, 1600, 800]; // how broad the line is, K4, 4096 to its place. Past that the seam goes too
const PACE = 88, PULL = 7, SLOW = 26, FAST = 320, LAZY = 460, CALM = 1500, RUSH = 200; // how fast the lights go, 4 to a cell and a second, how much the weight of the lit line does to that, the slowest and the fastest, how long they take to get there, how long they hurry after K2, and how much faster they can go while K3 is turned up
const KICK = 80, FRONTS = 3, AGAIN = 720; // what a tap adds to that, how many taps there is room for, and how soon one more only adds speed, 1024 to a second
const RUN = 300, GONE = 330, RISE = 50, FALL = 110, SHOWS = 620; // how many cells a second its light runs, how far it gets, how many cells it takes to come and to go, and how far behind a light it can still bring the line back
const INK = [[0, 0, 0], [66, 0, 22], [214, 14, 22], [255, 112, 48], [255, 238, 204]]; // from dark to where a light is

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), to: new Int32Array(4), left: new Int32Array(4), on: 0, part: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0,
    up: new Int16Array(NODES), ways: new Uint8Array(NODES), dir: new Uint8Array(CELLS), back: new Uint16Array(CELLS), is: new Uint8Array(CELLS), head: new Int16Array(HEADS), front: new Int16Array(HEADS), gap: new Int16Array(HEADS),
    pos: 0, pace: PACE, pull: 0, owed: 0, drift: 0, lean: 0, calm: 0, long: 0, size: [1000, 1000], hits: new Int32Array(FRONTS), at: new Int16Array(FRONTS), glow: new Int16Array(CELLS), busy: 0,
    ln: new Int32Array(1025), arc: new Int32Array(513), one: new Int32Array(130), ink: new Uint32Array(1024), x: new Int32Array(153), y: new Int32Array(153),
  };
  for (let i = 0, v = 0; i <= 1024; i++) s.ln[i] = (v + 128) >> 8, v += div(1073741824 * 2, 2048 + 2 * i + 1);
  for (let i = 0, v = 0; i <= 512; i++) s.arc[i] = (v + 128) >> 8, v += div(1073741824 * 2048, 1048576 + (2 * i + 1) * (2 * i + 1));
  for (let i = 0; i < 130; i++) s.one[i] = div(1048576, i * 64 + 32);
  for (let i = 0; i < 1024; i++) s.ink[i] = tone(i);
  s.drift = deal(s, 65536) * 1024;
  for (let a = 0; a < NODES; a++) s.up[a] = a >= NX ? a - NX : a - 1;
  for (let a = 1; a < NODES; a++) for (let d = 0; d < 4; d++) if (beside(a, d) === s.up[a]) s.ways[a] |= 1 << d, s.ways[s.up[a]] |= 1 << (d ^ 2);
}
function begin(s) { // the first line, laid as the second knob stands
  for (let i = 0; i < MIX; i++) tie(s, -1);
  for (let a = 0; a < NODES; a++) lay(s, a);
  for (let h = 0, k = 0, n = 0; h < HEADS; h++) {
    for (const to = div(h * CELLS, HEADS) + deal(s, 120); n < to; n++) k = next(k, s.dir[k] >> 2);
    s.head[h] = k;
  }
}
function deal(s, n) { // chance, from 0 to n - 1
  let h = Math.imul(s.seed ^ 5, 2654435761);
  h ^= h >>> 15, h = Math.imul(h, 1274126177), h ^= h >>> 13, s.seed = h >>> 0;
  return Math.floor((((s.seed >>> 8) & 65535) * n) / 65536);
}
function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
function five(v, k) { // what a knob says, between five places
  const i = min(3, k >> 15);
  return v[i] + (((v[i + 1] - v[i]) * ((k - i * 32768) >> 3)) >> 12);
}
function behind(k) { // how many cells of light a head leaves, twice as many at every seventh of the knob
  const e = k * 7, f = (e & 131071) >> 5;
  return (((LONG * (4096 + ((f * (2689 + ((f * 1407) >> 12))) >> 12))) << (e >> 17)) + 2048) >> 12;
}
function tone(i) {
  const f = div(i * 3 + ((i * i * 2) >> 10), 5) + 1, j = min(3, f >> 8), g = min(256, f - j * 256);
  let all = 0;
  for (let c = 0; c < 3; c++) all |= (INK[j][c] + (((INK[j + 1][c] - INK[j][c]) * g) >> 8)) << (8 * c);
  return all;
}
function beside(a, d) { // the post next to this one. 0 is right, 1 down, 2 left and 3 up
  return d & 1 ? (a + (d === 1 ? NX : NODES - NX)) & (NODES - 1) : (a & ~(NX - 1)) | ((a + (d ? NX - 1 : 1)) & (NX - 1));
}
function next(k, d) { // the cell next to this one
  return d & 1 ? (k + (d === 1 ? SX : CELLS - SX)) & (CELLS - 1) : (k & ~(SX - 1)) | ((k + (d ? SX - 1 : 1)) & (SX - 1));
}
function cell(a, q) { // the four cells round a post, clockwise from the upper left
  return ((a >> 4) * 2 + (q >> 1)) * SX + (a & 15) * 2 + ((q ^ (q >> 1)) & 1);
}
function lay(s, a) { // which way the line comes into the four cells round this post, and which way it goes out. It keeps the post on its right, and follows a rail wherever there is one
  for (let q = 0; q < 4; q++) {
    const l = (q + 3) & 3;
    s.dir[cell(a, q)] = ((s.ways[a] >> ((q + 2) & 3)) & 1 ? q : l) | (((s.ways[a] >> l) & 1 ? l : q) << 2);
  }
}
function tie(s, dark) { // one post lets go of the rail it hangs on and takes another. The rails never close a ring and never leave a post out, so the line round them is always one
  const a = deal(s, NODES), level = deal(s, 32768) - 16384 < ((sine(((a >> 4) << 11) + (s.drift >> 10)) * ZONES) >> 14) - s.lean, d = (level ? 0 : 1) | (deal(s, 2) << 1), b = beside(a, d), o = s.up[a];
  if (o < 0 || (s.ways[a] >> d) & 1) return;
  if (dark >= 0) for (let q = 0; q < 4; q++) if (s.back[cell(a, q)] < dark || s.back[cell(b, q)] < dark || s.back[cell(o, q)] < dark) return;
  for (let p = b; p >= 0; p = s.up[p]) if (p === a) return;
  let e = 0;
  while (beside(a, e) !== o) e++;
  s.ways[a] ^= (1 << e) | (1 << d), s.ways[o] ^= 1 << (e ^ 2), s.ways[b] ^= 1 << (d ^ 2), s.up[a] = b;
  if (dark >= 0) lay(s, a), lay(s, b), lay(s, o);
}
function walk(s, long) { // once round the whole line, backward, to say how far behind a light every cell is
  s.is.fill(0);
  for (let h = 0; h < HEADS; h++) s.is[s.head[h]] = 1;
  let n = 0, pull = 0;
  for (let i = 0, j = 0, k = s.head[0]; i < CELLS; i++) {
    const d = s.dir[k], p = next(k, (d & 3) ^ 2);
    if (n < long && d & 4) pull += d & 8 ? n - long : long - n; // where it goes down it pulls, and where it goes up it holds back
    if (s.is[p]) s.front[j] = k, s.gap[j++] = n + 1, n = 0; // the cell a light is just coming into, and how far that is behind the next one
    else n++;
    s.back[k] = n, k = p;
  }
  s.pull = div(pull * 16, long);
}
function shine(s) { // the light of the taps, which runs along the line both ways from where it was let in
  s.glow.fill(0);
  for (let h = 0; h < FRONTS; h++) {
    if (!s.hits[h]) continue;
    const n = (s.hits[h] * RUN) >> 10, all = clip(div((GONE - n) * 8192, GONE), 0, 4096);
    for (let e = n, k = s.at[h], l = k; e > 0; e--) {
      if (e < RISE + FALL) {
        const g = ((e < RISE ? div(e * 4096, RISE) : div((RISE + FALL - e) * 4096, FALL)) * all) >> 12;
        s.glow[k] = max(s.glow[k], g), s.glow[l] = max(s.glow[l], g);
      }
      k = next(k, s.dir[k] >> 2), l = next(l, (s.dir[l] & 3) ^ 2);
    }
  }
}
function log(s, v) { // 4194304 to one
  const e = 31 - Math.clz32(v), m = (v << (31 - e)) >>> 0, i = (m >>> 21) & 1023, f = (m >>> 9) & 4095;
  return e * 2907270 + s.ln[i] + (((s.ln[i + 1] - s.ln[i]) * f) >> 12);
}
function arc(s, y, x) { // the angle, 4194304 to one. x is never below zero
  const a = mag(y), turn = a > x, f = div(min(a, x) * 65536 * 8, max(a, x, 1)), i = f >> 10;
  const v = s.arc[i] + (((s.arc[min(512, i + 1)] - s.arc[i]) * (f & 1023)) >> 10), r = turn ? 6588397 - v : v;
  return y < 0 ? -r : r;
}

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [];
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625;
  for (let i = 0; i < 4; i++) {
    const to = clip(Math.floor(((v[i] ?? [0, 2, 0, 0.06][i]) - LOW[i]) * SPAN[i] + 0.5), 0, 131072), d = to - s.k[i];
    if (to !== s.to[i]) s.to[i] = to, s.left[i] = GLIDE;
    s.k[i] += !s.on || t >= s.left[i] ? d : div(d * t, s.left[i]), s.left[i] = max(0, s.left[i] - t);
  }
  const [k1, k2, k3] = s.k, long = behind(k3);
  s.lean = five(UPRIGHT, k2);
  if (!s.on) begin(s), walk(s, long), s.calm = k2, s.long = long;
  s.on = 1;
  let busy = 0;
  for (let h = 0; h < FRONTS; h++) if (s.hits[h]) (s.hits[h] += t) * RUN > GONE * 1024 ? (s.hits[h] = 0) : (busy = 1);
  if (input && input.btnPressed && input.btnPressed[1]) {
    let h = 0, young = 0;
    for (let i = 0; i < FRONTS; i++) if (s.hits[i] && s.hits[i] < AGAIN) young = 1;
    while (h < FRONTS - 1 && s.hits[h]) h++;
    if (!young && !s.hits[h]) {
      const seed = s.seed;
      s.hits[h] = 70 + t, s.at[h] = (26 + deal(s, 12)) * SX + 13 + deal(s, 6), s.seed = seed, busy = 1;
    }
    s.pace = min(FAST, s.pace + KICK);
  }
  if (!busy) { // where no light has been for a while. It waits while the light of a tap is there to see it
    s.owed = min(MOST * 1024, s.owed + t * TIES);
    for (; s.owed >= 1024; s.owed -= 1024) tie(s, long + 7);
  }
  s.calm += div((k2 - s.calm) * t, t + CALM); // while the second knob is ahead of the line, the light runs and lays it anew
  s.pace += div((clip(PACE + ((s.pull * PULL) >> 4) + (mag(k2 - s.calm) >> 7), SLOW, FAST) - s.pace) * t, t + LAZY);
  s.pos += s.pace * t + clip((long - s.long) * ONE, 0, RUSH * t), s.long = long; // while the third knob goes up a light lasts longer because it runs ahead, as far as it can
  for (; s.pos >= ONE; s.pos -= ONE) for (let h = 0; h < HEADS; h++) s.head[h] = next(s.head[h], s.dir[s.head[h]] >> 2);
  s.drift = (s.drift + t * DRIFT) & 0x3ffffff;
  walk(s, long);
  s.busy = busy;
  if (busy) shine(s);
  // where the panel lies over the cells, every eight LEDs
  const wide = (five(ACROSS, k2) * five(BIG, k1)) >> 12, tall = (five(DOWN, k2) * five(BIG, k1)) >> 12, bend = five(BEND, k1), roll = five(ROLL, k1), a = max(bend, SLACK), mix = min(4096, div(bend * 4096, SLACK)), r = div(268435456, a); // 256 to an LED
  s.size[0] = wide, s.size[1] = tall;
  const home = log(s, (r >> 2) * (r >> 2));
  for (let j = 0, i = 0; j < 17; j++) for (let l = 0; l < 9; l++, i++) {
    const x = (l * 8 - 32) * 256 + 128, y = (j * 8 - 64) * 256 + 128;
    let p = (x * LEAN[0] + y * LEAN[1]) >> 12, q = (y * LEAN[0] - x * LEAN[1]) >> 12;
    if (mix) {
      const g = max(1, r + p), m = Math.floor((r * (log(s, max(1, (g >> 2) * (g >> 2) + (q >> 2) * (q >> 2))) - home)) / 8388608), n = Math.floor((r * arc(s, q, g)) / 4194304);
      p += ((m - p) * mix) >> 12, q += ((n - q) * mix) >> 12;
    }
    q += roll;
    s.x[i] = ((((p * LEAN[0] - q * LEAN[1]) >> 12) * wide) >> 8) + 16 * ONE, s.y[i] = ((((p * LEAN[1] + q * LEAN[0]) >> 12) * tall) >> 8) + 32 * ONE;
  }
}

export function draw(display, params) {
  const { dir, back, one, ink } = params.st, s = params.st, ph = s.pos, long = behind(s.k[2]), inv = div(1023 * 256, long), whole = long * ONE;
  const half = five(WIDE, s.k[3]) >> 1, show = div(1023 * 256, SHOWS), all = SHOWS * ONE, glow = s.glow, busy = s.busy;
  for (let y = 0; y < H; y++) {
    const j = (y >> 3) * 9, f = y & 7;
    for (let b = 0; b < 8; b++) {
      const i = j + b, xl = s.x[i] * 8 + (s.x[i + 9] - s.x[i]) * f, xr = s.x[i + 1] * 8 + (s.x[i + 10] - s.x[i + 1]) * f, yl = s.y[i] * 8 + (s.y[i + 9] - s.y[i]) * f, yr = s.y[i + 1] * 8 + (s.y[i + 10] - s.y[i + 1]) * f;
      let px = xl >> 3, py = yl >> 3;
      const dx = (xr - xl) >> 6, dy = (yr - yl) >> 6, e0 = div(mag(dx) * 4096, s.size[0]), e1 = div(mag(dy) * 4096, s.size[1]), led = max(e0, e1) + (min(e0, e1) >> 2); // how much finer or broader than in the middle it is here
      const ax = max(64, (led * s.size[0]) >> 12), ay = max(64, (led * s.size[1]) >> 12), cut = [div(1048576, ax), div(1048576, ay)], wide = [max(half, (ax * 5) >> 3), max(half, (ay * 5) >> 3)];
      for (let n = 0; n < 8; n++, px += dx, py += dy) {
        const x = b * 8 + n, k = ((py >> 12) & 63) * SX + ((px >> 12) & 31), u = px & 4095, v = py & 4095, d = dir[k], di = d & 3, go = d >> 2;
        const p = di & 1 ? (di & 2 ? 4095 - v : v) : di & 2 ? 4095 - u : u;
        let c = p, side, a = (di & 1) ^ 1;
        if (di === go) side = mag((di & 1 ? u : v) - 2048);
        else {
          const q = go & 1 ? (go & 2 ? v : 4095 - v) : go & 2 ? u : 4095 - u;
          c = min(4095, (p * one[(p + q) >> 6]) >> 8), side = mag(max(p, q) - 2048), a = (p > q ? di : go) & 1;
        }
        let l = back[k] * ONE + ph - c; // how far behind a light it is
        if (l < 0) l += s.gap[s.front.indexOf(k)] * ONE;
        let w = l < whole ? 1023 - (((l >> 4) * inv) >> 16) : 0;
        if (busy && glow[k] && l < all) {
          const g = 1023 - (((l >> 4) * show) >> 16);
          if (g > w) w += ((g - w) * glow[k]) >> 12;
        }
        let o = ink[w];
        if (w) {
          const m = clip((((wide[a] - side) * cut[a]) >> 12) + 128, 0, 256);
          o = (((o & 255) * m) >> 8) | (((((o >> 8) & 255) * m) >> 8) << 8) | (((((o >> 16) & 255) * m) >> 8) << 16);
        }
        display.setPixel(x, y, o & 255, (o >> 8) & 255, (o >> 16) & 255);
      }
    }
  }
}
