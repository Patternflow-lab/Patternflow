// ===== Patternflow pattern =====
// Title:   Terminal Velocity
// Family:  terminal-velocity
// Idea:    x
// Author:  patternflow-lab
// Date:    2027-01-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 827, sheet 829
// Round:   829
// ===============================
// @matrix 64x128
// @knobs Wall=-1..1, Fan=0..4, Round=0..1, Fill=0.06..1
// Buttons: K1 tap drops a light

const W = 64, H = 128, TILE = 8;
const { max, min, abs, floor, imul, trunc } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => trunc(a / b);
const LOW = [-1, 0, 0, 0.06], SPAN = [32768, 16384, 65536, 69719]; // where the four knobs start, and what takes each from there to 65536
const GLIDE = 136; // the picture goes from one click of a knob to the next at one speed and gets there in this long, 1024 to a second. It sets off in the frame the knob moves
const LENS = 70, NEAR = 3277, EDGE = 4915200; // a thing one deep and one across is so many LEDs wide. Nothing nearer than this is drawn, 65536 to one deep. And how far off the panel a line may lie, 4096 to an LED
const GAP = 7045, DOWN = 3280, BACK = 20, SLABS = 150; // from one place for a slab to the next, 65536 to one deep. How many go by in a second, 1024 to one. How many are kept behind the eye, and in all
const DEEP = [57344, 26624, 40960, 26624], GROW = [0, 16000, 0, 16000], LATE = [0, 33000, 20000, 33000], SWIFT = 16536, OUT = 5000; // one place in four always has a slab and K4 fills the others. How deep each of the four is filled, 4096 to one. Where on K4 they begin to come and how much later some do, how much of K4 it takes one to come in, and from how far out it comes
const ROUND = 286331153, SIDES = [24576, 40960, 16384], FACE = 10000, LOOSE = 3651; // how far round each stands from the one before, 2^32 to a round: 24 degrees, and 96 for the one in four. How many slabs on, one stands on the same side again, 16384 to one, with K2 down, what the middle adds, and what the top takes back. How far off the light they face, and how crooked they stand, 65536 to a round
const REACH = [2540, 1393], ASIDE = [655, 901], ARC = 11469; // how far from the middle a slab ends, 4096 to one, and how much farther some do. How far the eye sways. And how much of its edge K3 bends round the middle, 16384 to all of it
const LOOK = [504, 1016, 128, 320]; // where the bottom lies, 16 to an LED, and how far that wanders
const WALL = 1311, TOP = [70, 120], CLOSE = [76, 184]; // how thick a slab is with K1 down, 65536 to one. How light the top sides are, and how much lighter some. And how light a wall is right at the eye, and how much lighter two deep, 256 to one
const DROP = [[-1258291, 2560], [393216, 2560], 6144], LAST = 10485760, LAMPS = 12, AGAIN = 614, KINDLE = 82, WAIT = [3072, 2560]; // a light starts just behind the eye at a speed, and the air holds it to another, 2^20 to one deep and by the 1024th of a second. How deep it is seen, how many there may be, and how long until the next
const INK = [[4, 4, 7], [38, 42, 70], [112, 120, 156], [204, 206, 218], [255, 250, 234]], HOT = [[60, 8, 10], [150, 24, 16], [236, 76, 26], [255, 160, 64], [255, 240, 200]]; // a wall by day, from turned away to turned to the light, and with a light going by

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), to: new Int32Array(4), left: new Int32Array(4), on: 0, part: 0, seed: floor(Math.random() * 4294967296) >>> 0,
    at: 20000, n: 0, sway: [0, 0, 0, 0, 0], next: 300, since: 1024, want: 0, lamp: [], two: new Int32Array(257), slab: [],
  };
  for (let i = 0, e = 16777216; i <= 256; i++) s.two[i] = e >> 9, e = floor(e * 16822703 / 16777216); // 2 to the i 256ths
  const r = s.seed;
  for (let i = 0; i < 5; i++) s.sway[i] = deal(r, 2 + i) * 65536;
}
function deal(seed, n) { // chance, 0 to 65535, the same for the same n
  let h = imul((seed ^ imul(n, 2654435761)) >>> 0, 1274126177) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0, h = imul(h, 2246822519) >>> 0, h = (h ^ (h >>> 13)) >>> 0;
  return (h >>> 8) & 65535;
}
function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
const cosine = (t) => sine(t + 16384);
function two(s, x) { // 2 to the x 65536ths, 16384 to one
  const i = x >> 16, f = (x >> 8) & 255, m = s.two[f] + (((s.two[f + 1] - s.two[f]) * (x & 255)) >> 8);
  return i > 0 ? m << (i - 1) : i < -30 ? 0 : m >> (1 - i);
}
const SWAY = [157000, 116000, 212000, 143000, 50000]; // how fast the eye sways and the daylight goes round, 2^32 to a round in a 1024th of a second

export function update(dt, input, params) {
  const s = params.st, knob = (input && input.knobValues) || [];
  s.part += clip(floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625;
  for (let i = 0; i < 4; i++) {
    const to = clip(floor(((knob[i] ?? [0, 2, 0, 0.06][i]) - LOW[i]) * SPAN[i] + 0.5), 0, 65536);
    if (to !== s.to[i]) s.to[i] = to, s.left[i] = GLIDE;
    if (to === s.k[i]) continue;
    s.k[i] += !s.on || t >= s.left[i] ? to - s.k[i] : div((to - s.k[i]) * t, s.left[i]), s.left[i] -= t;
  }
  s.on = 1;
  const [k1, k2, k3, k4] = s.k;
  s.at += (DOWN * t) >> 4; // 65536 to a place
  while (s.at >= 65536) s.at -= 65536, s.n = (s.n + 1) >>> 0;
  for (let i = 0; i < 5; i++) s.sway[i] = (s.sway[i] + SWAY[i] * t) >>> 0;
  s.next -= t, s.since = min(1024, s.since + t);
  if (input && input.btnPressed && input.btnPressed[0]) s.want = 1;
  const tapped = s.want && s.since >= AGAIN; // a tap too soon after the last one waits its turn
  for (const q of s.lamp) q.on = min(256, q.on + div(256 * t, KINDLE)), q.v += ((DROP[2] - q.v) * t) >> 9, q.z += q.v * t;
  s.lamp = s.lamp.filter((q) => q.z < LAST);
  if (tapped || s.next <= 0) {
    if (s.lamp.length === LAMPS) s.lamp.shift();
    const from = DROP[tapped ? 1 : 0]; // a hand throws it
    s.lamp.push({ z: from[0], v: from[1], on: tapped ? 77 : 256 });
    if (tapped) s.since = s.want = 0;
    s.next = s.next > 0 ? max(s.next, AGAIN) : WAIT[0] + ((deal(s.seed, s.n ^ 1431655765) * WAIT[1]) >> 16);
  }

  const sides = k2 < 32768 ? SIDES[0] + ((k2 * SIDES[1]) >> 15) : SIDES[0] + SIDES[1] - (((k2 - 32768) * SIDES[2]) >> 15); // how many slabs on, one stands on the same side again
  const gone = (GAP * (s.at >> 2)) >> 14, thick = WALL + (((((GAP * sides) >> 12) * (k1 >> 2)) >> 14) * two(s, -((k4 * 5) >> 2)) >> 14);
  const arc = (ARC * (k3 >> 2)) >> 14;
  const ca = (ASIDE[0] * sine(s.sway[0] >>> 16)) >> 14, cb = (ASIDE[1] * sine(s.sway[1] >>> 16)) >> 14, lx = cosine(s.sway[4] >>> 16), ly = sine(s.sway[4] >>> 16);
  s.mx = LOOK[0] + ((LOOK[2] * sine(s.sway[2] >>> 16)) >> 14), s.my = LOOK[1] + ((LOOK[3] * sine(s.sway[3] >>> 16)) >> 14); // 16 to an LED
  const up = max(0, k1 - 32768) >> 1, bare = (up * (32768 - up)) >> 14; // past the middle K1 lights the top sides too
  s.slab.length = 0;
  for (let j = 0; j < SLABS; j++) {
    const z = (j - BACK + 1) * GAP - gone, under = z + thick, n = (s.n + j) >>> 0, l = n & 3, left = DEEP[l] - (z >> 4);
    if (under < NEAR * 2 || left <= 0) continue;
    const grown = l ? min(clip(div((k4 - GROW[l] - ((deal(s.seed, imul(n, 2) + 91) * LATE[l]) >> 16)) * 4096, SWIFT), 0, 4096), left) : 4096;
    if (!grown) continue;
    const a = (s.sway[4] >>> 16) + FACE + (((k2 >> 1) * (imul(n, ROUND) >> 16)) >> 14) + (((deal(s.seed, imul(n, 2)) - 32768) * LOOSE) >> 16), nx = cosine(a), ny = sine(a), still = 4096 - grown, r = REACH[0] + ((REACH[1] * deal(s.seed, imul(n, 2) + 1)) >> 16) + ((((still * still) >> 12) * OUT) >> 12);
    const edge = (q) => { // how far from the middle it ends at that depth, 4096 to an LED, and the depth itself, 65536 to one over it
      const i = floor(4294967296 / q);
      return [floor((r - ((nx * ca + ny * cb) >> 14)) * i * LENS / 16384), i, div(floor(arc * q / 32768) * 16, LENS * r >> 6)];
    };
    const [d0, w0, a0] = edge(max(z, NEAR)), [d, v, a1] = edge(under), d1 = min(d, d0 - 16384), w1 = w0 - floor((w0 - v) * (65536 - k3) / 65536); // no wall is thinner than an LED
    const slope = min(4000, div((w0 - w1) * 16384, d0 - d1));
    const lit = ((((nx * lx + ny * ly) >> 14) + 16384) >> 7), zm = (max(0, z) >> 4) + min(2048, (thick * 26) >> 10); // 256 to turned to the light. 4096 to one deep
    let hot = 0, above = 0;
    for (const q of s.lamp) { // it shines farther back than ahead
      const a = (zm - (q.z >> 8)) >> 2, x = (a * a) >> 8, g = max(0, 4096 - (a < 0 ? x >> 2 : (x * 3) >> 2)), on = (q.on * min(256, (LAST - q.z) >> 14)) >> 8;
      hot += (((g * g) >> 12) * on) >> 8;
      if (a > 0) above += ((((g * g) >> 12) * on >> 8) * min(512, a)) >> 9; // from above, and not at all from below
    }
    hot = min(256, hot >> 4), above = min(256, above >> 4);
    const close = CLOSE[0] + ((min(8192, zm) * CLOSE[1]) >> 13), faint = (((two(s, -zm * 3) * min(256, left >> 5)) >> 8) * close) >> 8; // 16384 to one
    const c = paint(((62 + ((194 * lit) >> 8)) * faint) >> 14, (41 + ((214 * lit) >> 8)) * (close + 256) >> 9, hot), flat = TOP[0] + ((TOP[1] * deal(s.seed, imul(n, 2) + 77)) >> 16), up = bare ? paint((((flat * faint) >> 14) * bare) >> 14, 90 + flat, (above * bare) >> 14) : 0;
    s.slab.push({ nx: (nx * (16384 - arc)) >> 14, ny: (ny * (16384 - arc)) >> 14, a0, a1, d0: z < NEAR ? 1e9 : clip(d0, -EDGE, EDGE), d1: clip(d1, -EDGE, EDGE), w0, w1, slope, c, up });
  }
}
function paint(cold, warm, hot) { // ten bits a colour, so that four of them add up in one go
  const c = [0, 1, 2].map((i) => { const a = shade(INK, min(255, cold), i); return a + (((shade(HOT, min(255, warm), i) - a) * hot) >> 8); });
  return c[0] * 1048576 + c[1] * 1024 + c[2];
}
function shade(list, v, i) { // along the list, 0 to 255
  const j = v >> 6;
  return list[j][i] + (((list[j + 1][i] - list[j][i]) * (v & 63)) >> 6);
}

const SPOT = [[2, 6], [6, 14], [14, 10], [10, 2]]; // four looks at every LED, 16 to an LED
export function draw(display, params) {
  const s = params.st, near = [];
  for (let ty = 0; ty < H; ty += TILE) for (let tx = 0; tx < W; tx += TILE) {
    const cx = (tx + TILE / 2) * 16 - s.mx, cy = (ty + TILE / 2) * 16 - s.my, half = TILE * 8;
    const ax = abs(cx), ay = abs(cy), ix = max(0, ax - half), iy = max(0, ay - half), ox = ax + half, oy = ay + half, in2 = (ix * ix + iy * iy) >> 4, out2 = (ox * ox + oy * oy) >> 4; // how near the middle these 64 LEDs come, and how far from it
    let cover = 0;
    near.length = 0;
    for (const e of s.slab) { // only what reaches into them, and nothing behind what fills them
      if (e.w0 <= cover) break;
      const u = e.nx * cx + e.ny * cy, o = (abs(e.nx) + abs(e.ny)) * half, lo = (u - o) >> 4, hi = (u + o) >> 4;
      if (hi + ((e.a1 * out2) >> 3) <= e.d1) continue;
      near.push(e);
      if (lo + ((e.a0 * in2) >> 3) >= e.d0) break;
      const g = lo + ((e.a1 * in2) >> 3) - e.d1;
      if (g > 0) cover = max(cover, min(e.w0, e.w1 + ((min(262143, g >> 4) * e.slope) >> 10)));
    }
    for (let y = ty; y < ty + TILE; y++) for (let x = tx; x < tx + TILE; x++) {
      let sum = 0;
      for (const [a, b] of SPOT) {
        const px = x * 16 + a - s.mx, py = y * 16 + b - s.my;
        const far = (px * px + py * py) >> 4;
        let best = 0, c = 0;
        for (const e of near) {
          if (e.w0 <= best) break;
          const u = (e.nx * px + e.ny * py) >> 4, g = u + ((e.a1 * far) >> 3) - e.d1;
          if (g <= 0) continue;
          if (u + ((e.a0 * far) >> 3) >= e.d0) { best = e.w0, c = e.up; continue; }
          const w = min(e.w0, e.w1 + ((min(262143, g >> 4) * e.slope) >> 10));
          if (w > best) best = w, c = e.c;
        }
        sum += c;
      }
      display.setPixel(x, y, sum >>> 22, (sum >>> 12) & 255, (sum >>> 2) & 255);
    }
  }
}
