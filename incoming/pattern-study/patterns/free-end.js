// ===== Patternflow pattern =====
// Title:   Free End
// Family:  free-end
// Idea:    Fifteen blocks lie on one another down the panel. Nothing holds them
//          together but a light load on both ends. Every second or two a block
//          gets a blow on its end and is thrown away from its neighbour. The
//          light is the pressure that runs through them then, petrol where a
//          block is hardly squeezed and ice white where it is squeezed hard.
//          Where two blocks touch it goes over into the next, and some of it
//          comes back when one is heavier than the other. Where the end of a
//          block is free there is nothing to push against. The pressure turns
//          into pull there and runs back red, and the joint stands open and
//          black until the load has brought the two together again. The right
//          of the panel hears of every blow later than the left, so a front
//          stands on it as a bent slanting edge, and the fronts on their way
//          down cut those on their way up into facets.
//          (Waves of stress in a stack of bars, followed along their
//          characteristics, with joints that can push and cannot pull. From
//          memory)
// Author:  patternflow-lab
// Date:    2027-01-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 821, sheet 823
// Round:   823
// ===============================
// @matrix 64x128
// @knobs Late=-1..1, Size=0..4, Fold=0..1, Turn=0..1
// Buttons: K3 tap is a blow by hand. From the frame it is pressed the open joints are thrown wider for a moment, and a glow grows out of the middle block and runs up and down from there and out over the ends. It makes what it passes brighter, blue to ice and red to amber. One soon after it is much weaker
//
// Knob 1: Late. How much later one side hears of a blow than the other. At the bottom the whole width hears it at once, and the panel is straight bands with a slight slope. It opens in the middle, where the fronts slant and bend. On the way up they get steeper, and the place that hears first moves in from the left edge, until the fronts stand up as peaks
// Knob 2: Size. How big the blocks are. Down here all fifteen are small and lie close, they climb to the right, and the light lies along them in long thin bands. It opens in the middle, where they slope down to the right. Up here one block and its two joints fill the panel, and a facet is as wide as a hand
// Knob 3: Fold. It opens at the bottom, where the panel is flat and the fronts run from edge to edge in one bend. On the way up it is folded along an upright crease near the middle, which goes down while both edges come up, until at halfway every joint and every front is one deep V. From there on its right arm breaks as well, and at the top the panel is folded three times and everything in it zigzags
// Knob 4: Turn. How far the stack is laid over. It opens near the bottom, where the blocks lie on one another. Every click turns all of it two degrees more and lets it slide a little along itself, and at the top they stand side by side, the light runs across the panel and the fronts hang down it
//
const W = 64, H = 128, WAY = 128, HIST = 32; // the blocks are worked out at so many places across them, two to an LED while the stack stands upright, and the last so many steps are kept, for the places that hear late
const { max, min, abs } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const LOW = [-1, 0, 0, 0], SPAN = [65536, 32768, 131072, 131072]; // where the four knobs start, and what takes each from there to 131072
const GLIDE = 136; // the picture goes from one click of a knob to the next. It sets off in the frame the knob moves and gets there in this long, 1024 to a second, at one speed all the way, so a hand that goes on turning meets no steps
const BAR = [ // the blocks from the top down. How many steps the light takes through one, how far it gets in a step, 16 to an LED, and how heavy it is. Their lengths are whole steps, so a front is always at the end of a block when a step is over, and a facet never gets smaller than a step
  [3, 132, 15], [2, 168, 22], [3, 144, 16], [2, 116, 26], [3, 160, 13],
  [4, 128, 19], [2, 176, 11], [3, 112, 22], [3, 144, 16], [2, 184, 24],
  [4, 136, 14], [2, 120, 20], [3, 152, 17], [3, 136, 13], [3, 160, 21],
];
const N = BAR.length, M = BAR.reduce((a, b) => a + b[0], 0), MID = 6, TOP = -26 * 256; // MID is the block that stays where it is, with its top this far from the middle of the panel, 256 to an LED. The others are moved by the joints between
const PLACE = BAR.map((_, k) => BAR.slice(0, k).reduce((a, b) => a + b[0], 0)); // where the pieces of each begin
const PACE = 11; // steps in four seconds. In every step one front on its way down passes an LED and one on its way up, so the seventh comes three whole steps after the first, and that is more than a second
const HARD = 4700, REST = 620, KEEP = 223; // how hard a blow is, how hard the load on both ends, and how much of what is not the load is left after a step, 256 to all of it
const PULL = -80, OPEN = 53, WIDE = 64 * 44; // a joint that is pulled harder than this comes open, this is how fast it does, and it is never wider than this, 64 to an LED before the size
const WAIT = [2, 4], LONG = [3, 2]; // how many steps from one blow to the next, and up to how many more, and the same for how long it lasts
const LATE = [0, 720, 1800, 2300, 2500], LATEST = 4600; // how much later the far edge hears of it, for K1 at the bottom, a quarter of the way up and so on, 256 to a step, and no later than this
const FIRST = [0, 0, 0, 7000, 11776]; // how far from the left edge it is heard first, 256 to an LED
const TILT = [-280, 190, 410, 720, 960]; // and how far the whole stack leans, 1024 to an LED down for an LED across
const SIZE = [760, 960, 1300, 1900, 2600], ROOM = [70, 150, 256, 300, 340], CLIMB = [-1000, -480, 0, 200, 400], HEAR = [440, 750, 1024, 700, 512]; // how big the blocks are, K2, 1024 to one, how wide the open joints between them, 256 to one, how much more the stack leans, and how much of Late they hear, 1024 to all of it. Small blocks lie close, climb the other way and hear nearly at once, so that the light lies along them in long bands
const EDGE = [0, 56, 104, 128], FOLD = [[0, -3072, -4608, 0, 4096], [0, 5120, 8704, 13824, 18432], [0, 0, -512, 2048, 4096], [0, -3072, -4608, 2048, 9728]], SLIDE = [-1050, 3328, 7168, 10752, 13312]; // the panel is folded at these places with K3, and this is how far each of them goes down the stack, 256 to an LED, for five places of the knob, with straight slopes between. Halfway it is one crease, and from there on the right arm breaks as well while all of it goes down, and how far Turn lets the stack slide along itself. Wherever a knob is, a click takes the middle of the panel an LED or so along, and more than that where they open
const UPRIGHT = 7864; // where K4 opens. The stack stands upright there, and at the top it lies on its side
const KNOCK = 60000, KICK = 160, LOAD = 40, DRAG = 8; // a tap throws the joints that are open wider, so hard for so long, 1024 to a second, and the load pushes them shut
const TAPS = 3, RUN = 32, BAND = 6400, GONE = 1000; // as many taps at once, how far the light of one goes in a 1024th of a second, 256 to an LED, how broad it gets, and when it is out
const HOT = [[0, 10, 18, 30], [410, 6, 44, 70], [1400, 20, 104, 130], [2400, 96, 196, 196], [3800, 222, 246, 226], [5200, 255, 255, 250], [6000, 255, 255, 255]]; // how hard it is squeezed, and its ink
const COLD = [[0, 10, 18, 30], [700, 80, 14, 8], [2200, 232, 66, 10], [4000, 255, 140, 40], [6000, 255, 220, 160]]; // and how hard it is pulled

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), to: new Int32Array(4), left: new Int32Array(4), on: 0, part: 0, time: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0,
    now: 0, wait: 2, blow: 0, where: 4, side: 0, // the last step, how many until the next blow, how many it still lasts, its joint, and whether it hits the block above or the one below
    down: new Int32Array(HIST * M), up: new Int32Array(HIST * M), gap: new Int32Array(HIST * N), // what runs down and what runs up in every piece of a block, and how far each joint is open, for the last steps
    hits: new Int32Array(TAPS).fill(9999), much: new Int32Array(TAPS), last: 0, hard: HARD * 2, push: 0, jolt: 0, fast: 0,
    ink: new Uint32Array(1024), late: new Int32Array(WAY), from: new Int32Array(WAY), bend: new Int32Array(WAY), lean: new Int32Array(WAY), ends: new Int32Array(WAY * N * 2), high: new Int32Array(N), over: new Int32Array(N), sn: 0, cs: 0,
  };
  for (let i = 0; i < 1024; i++) s.ink[i] = tone((i - 512) * 16);
  for (let i = 0; i < M; i++) s.down[i] = s.up[i] = REST >> 1;
  for (let i = 0; i < HIST * 2; i++) step(s); // so that there is light in them when it is switched on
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
function tone(v) { // the ink for so much push, or for so much pull below 0
  const C = v < 0 ? COLD : HOT, a = min(abs(v), 5999);
  let i = 0, all = 0;
  while (a >= C[i + 1][0]) i++;
  for (let c = 1; c < 4; c++) all |= (C[i][c] + div((C[i + 1][c] - C[i][c]) * (a - C[i][0]), C[i + 1][0] - C[i][0])) << (8 * c - 8);
  return all;
}
function step(s) { // everything in the blocks goes one piece on
  const { down, up, gap } = s, a = s.now & 31, b = (s.now + 1) & 31, A = a * M, B = b * M, half = REST >> 1;
  if (s.blow > 0) s.blow--;
  else if (--s.wait < 0) s.wait = WAIT[0] + deal(s, WAIT[1]), s.blow = LONG[0] + deal(s, LONG[1]), s.where = 4 + ((s.where - 3 + deal(s, 4)) % 5), s.side = s.where < MID ? 1 : 0; // never where it was, always on the panel, and towards the middle of it. The same blow falls five joints farther down, which is below the panel until the blocks are small
  for (let k = 0, i = 0; k < N; k++) {
    const e = i + BAR[k][0] - 1;
    for (let j = i; j < e; j++) down[B + j + 1] = down[A + j], up[B + j] = up[A + j + 1];
    if (!k) down[B] = REST - up[A]; // the two ends of the stack always feel the load
    if (k === N - 1) up[B + e] = REST - down[A + e];
    else {
      const p = BAR[k][2], q = BAR[k + 1][2], x = down[A + e], y = up[A + e + 1], both = div(2 * (q * x + p * y), p + q); // what comes to the joint from above and from below, and how hard the two press on one another if they touch
      const blow = s.blow && (s.where === k || s.where + 5 === k), was = gap[a * N + k];
      let above = both, below = both, open = 0;
      if (blow || was > 0 || both < PULL) above = blow && !s.side ? HARD : 0, below = blow && s.side ? HARD : 0, open = clip(was + (((div(16 * (below - 2 * y), q) + div(16 * (above - 2 * x), p)) * OPEN) >> 10), 0, WIDE); // they do not touch, so an end feels the blow or nothing, and both ends move
      gap[b * N + k] = open, up[B + e] = above - x, down[B + e + 1] = below - y;
    }
    i = e + 1;
  }
  for (let j = B; j < B + M; j++) down[j] = (((down[j] - half) * KEEP) >> 8) + half, up[j] = (((up[j] - half) * KEEP) >> 8) + half;
  s.now = (s.now + 1) & 0xfffff;
}

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [];
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625;
  for (let i = 0; i < 4; i++) {
    const to = clip(Math.floor(((v[i] ?? [0, 2, 0, 0.06][i]) - LOW[i]) * SPAN[i] + 0.5), 0, 131072), d = to - s.k[i];
    if (to !== s.to[i]) s.to[i] = to, s.left[i] = GLIDE;
    if (!d) continue;
    s.k[i] += !s.on || t >= s.left[i] ? d : div(d * t, s.left[i]), s.left[i] -= t;
  }
  s.on = 1;
  if (input && input.btnPressed && input.btnPressed[2]) s.push = KICK, s.last = (s.last + 1) % TAPS, s.hits[s.last] = 0, s.much[s.last] = s.hard >> 1, s.hard >>= 5;
  for (let i = 0; i < TAPS; i++) s.hits[i] = min(9999, s.hits[i] + t);
  s.hard = min(HARD * 2, s.hard + t);
  for (let n = t; n > 0; n -= 16) { // a 64th of a second at a time, so that it is the same at every frame rate
    const h = min(16, n), e = min(h, s.push);
    s.fast = clip(s.fast + ((e * KNOCK - (s.jolt * LOAD + s.fast * DRAG) * h) >> 10), -16000, 16000), s.push -= e;
    s.jolt += (s.fast * h) >> 10;
    if (s.jolt < 0) s.jolt = s.fast = 0;
  }
  s.time += t * PACE;
  while (s.time >= 4096) s.time -= 4096, step(s);
  const size = five(SIZE, s.k[1]), late = min(LATEST, (five(LATE, s.k[0]) * five(HEAR, s.k[1])) >> 10), first = five(FIRST, s.k[0]);
  const tilt = five(TILT, s.k[0]) + five(CLIMB, s.k[1]), now = (s.now - 1) * 256 + (s.time >> 4);
  const turn = ((s.k[3] - UPRIGHT) * 17) >> 7, slide = s.slide = five(SLIDE, s.k[3]), lift = FOLD.map((v) => five(v, s.k[2])), room = five(ROOM, s.k[1]), wider = 1024 + s.jolt;
  s.sn = sine(turn), s.cs = sine(turn + 16384);
  for (let k = 0; k < N; k++) s.high[k] = (BAR[k][1] * size) >> 6, s.over[k] = div(16777216, s.high[k]); // how tall a piece of it is, 256 to an LED
  for (let i = 0, n = 0; i < WAY; i++) {
    if (i >= EDGE[n + 1]) n++;
    const fold = lift[n] + div((lift[n + 1] - lift[n]) * (i - EDGE[n]), EDGE[n + 1] - EDGE[n]); // how far down the fold takes it here
    const z = abs(i * 128 - first), after = max(0, div(late * ((((z * z) >> 8) * 41 + z * 1024) >> 8), 227000) + ((fold * 6) >> 8)); // later and later the farther it is, so the fronts bend
    const T = now - after, w = T & 255, G = ((T >> 8) & 31) * N, Q = (((T >> 8) + 1) & 31) * N, from = TOP - slide + (((i * 128 - 4096) * tilt) >> 10) + fold, e = i * N * 2;
    s.late[i] = after, s.from[i] = from;
    const space = (k) => (((((s.gap[G + k] + (((s.gap[Q + k] - s.gap[G + k]) * w) >> 8)) * room) >> 8) * wider) >> 8); // how wide the joint below a block is here
    let y = from;
    for (let k = MID - 1; k >= 0; k--) y -= space(k) + s.high[k] * BAR[k][0];
    for (let k = 0; k < N; k++) s.ends[e + k * 2] = y, y += s.high[k] * BAR[k][0], s.ends[e + k * 2 + 1] = y, y += k < N - 1 ? space(k) : 0;
  }
  for (let i = 0; i < WAY; i++) {
    const a = max(0, i - 1), b = min(WAY - 1, i + 1);
    s.bend[i] = s.late[b] - s.late[a], s.lean[i] = s.from[b] - s.from[a]; // how much later and lower it gets from the place before to the place after
  }
}

export function draw(display, params) {
  const s = params.st, { down, up, ink, high, over, ends, sn, cs } = s, now = (s.now - 1) * 256 + (s.time >> 4), wide = div(4194304, (W * 128 * cs + H * 128 * abs(sn)) >> 14);
  const mid = ((high[MID] * BAR[MID][0]) >> 1) + s.slide; // the light of a tap leaves from inside the middle block, or from where that was before the stack slid
  let k = MID;
  for (let y = 0; y < H; y++) {
    const Y = y * 256 + 128 - H * 128;
    for (let x = 0; x < W; x++) {
      const X = x * 256 + 128 - W * 128, q = ((((X * cs + Y * sn) >> 14) * wide) >> 8) + 16384, i = (q + 120) >> 8, side = q - i * 256, e = i * N * 2; // the place across the stack it is nearest to, and how far beside that, 256 to the next
      const v0 = ((Y * cs - X * sn) >> 14) - ((s.lean[i] * side) >> 9), beside = (s.bend[i] * side) >> 9; // how far along the stack, and how much later it hears than the place itself
      while (k < N - 1 && ends[e + k * 2 + 2] < v0 + 128) k++;
      while (k > 0 && ends[e + k * 2] >= v0 + 128) k--;
      let R = 0, V = 0, L = 0;
      for (let b = k; b >= 0 && ends[e + b * 2 + 1] > v0 - 128; b--) {
        const top = ends[e + b * 2], end = ends[e + b * 2 + 1], c = min(v0 + 128, end) - max(v0 - 128, top);
        if (c <= 0) continue;
        const T = now - s.late[i], u = (T & 255) - beside, h = high[b], z = clip(((v0 - top) * over[b]) >> 16, 0, BAR[b][0] * 256 - 1), m = PLACE[b] + (z >> 8), f = z & 255; // which piece of it, and how far down that
        const A = ((T >> 8) & 31) * M + m, B = (((T >> 8) + 1) & 31) * M + m, p = down[B], q = up[B];
        let v = p + q + (((down[A] - p) * clip((((f - u) * h) >> 8) + 128, 0, 256)) >> 8) + (((up[A] - q) * clip((((256 - f - u) * h) >> 8) + 128, 0, 256)) >> 8); // in front of a front is what was there the step before
        let more = 256;
        for (let j = 0; j < TAPS; j++) {
          const g = s.hits[j] - (s.late[i] >> 4);
          if (g <= 0 || g >= GONE) continue;
          const d = g * RUN - abs(v0 - s.from[i] - mid);
          more += (((s.much[j] * (GONE - g)) >> 12) * clip(min(d, BAND - d) >> 3, 0, 256)) >> 8; // the light of a tap is no light of its own. It makes what it passes so much brighter, and red turns amber. It grows out of a line there, and opens when it is as broad as it gets
        }
        v = (v * more) >> 8;
        const o = ink[clip((v >> 4) + 512, 0, 1023)];
        R += (o & 255) * c, V += ((o >> 8) & 255) * c, L += (o >> 16) * c;
      }
      display.setPixel(x, y, min(255, R >> 8), min(255, V >> 8), min(255, L >> 8));
    }
  }
}
