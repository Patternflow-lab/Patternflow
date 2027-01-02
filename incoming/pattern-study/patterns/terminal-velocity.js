// ===== Patternflow pattern =====
// Title:   Terminal Velocity
// Family:  terminal-velocity
// Idea:    You look straight down a shaft and sink into it slowly. It has no
//          walls of its own. What stands there are thick slabs, one below the
//          other, and each has one straight edge that stops short of the
//          middle. Each is turned on from the one above it, so the edges wind
//          down around the dark in the middle. Their top sides are black, and
//          all there is to see is the cut side of each slab, as a flat plane
//          of slate blue. The one turned to the light is nearly white. Every
//          three to five seconds something burning is dropped past your
//          shoulder. It sets the slab beside you on fire all over, orange on
//          one side and dark red on the other, and then the next one down and
//          the next, smaller and smaller, until it goes out at the bottom.
//          Once the air holds it, it falls no faster.
//          (A thing that falls through air speeds up only until the air pushes
//          back as hard as it is pulled. How far short of that speed it is
//          shrinks by the same share in every stretch of time. From memory)
// Author:  patternflow-lab
// Date:    2027-01-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 827, sheet 829
// Round:   829
// ===============================
// @matrix 64x128
// @knobs Wall=-1..1, Turn=0..4, Round=0..1, Split=0.06..1
// Buttons: K1 tap drops a light. In the frame it is pressed the nearest slab begins to burn, and the fire goes down from slab to slab. Another one can follow after 0.6 seconds, and a tap that comes sooner waits until then
//
// Knob 1: Wall. How thick the slabs are. Down here they are sheets, and the shaft is a drawing in thin bright lines on black. It opens halfway up. On the way to the top the cut sides grow down to the next slab and the one after it until there is no black left. Past the middle the top sides come up too, one slab after another from the bottom, and the nearest is the last
// Knob 2: Turn. How far each slab is turned on from the one above it. Down here hardly at all. They all stand on one side, the other half of the panel is empty, and you hang in front of a cliff. It opens halfway up, where four of them go round the shaft a little more than once. On the way to the top each one comes to lie across from the last, and they cross in long wedges
// Knob 3: Round. How much of its edge a slab bends round the shaft. Down here the edges are straight. On the way up they bow and close in on it, three of them make an eye, and up here they are rings that do not share a middle, one inside the other
// Knob 4: Split. How far a slab comes apart. Down here it is whole. On the way up three thin ones slide out of each and open like a hand of cards, and up here they stand at even angles all the way round and the shaft is a nest of thin rays

const W = 64, H = 128, TILE = [32, 16, 8, 4, 2];
const { max, min, abs, floor, imul, trunc } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => trunc(a / b);
const LOW = [-1, 0, 0, 0.06], SPAN = [32768, 16384, 65536, 69719]; // where the four knobs start, and what takes each from there to 65536
const GLIDE = 136; // the picture goes from one click of a knob to the next at one speed and gets there in this long, 1024 to a second. It sets off in the frame the knob moves
const LENS = 70, NEAR = 3277, EDGE = 4915200; // a thing one deep and one across is so many LEDs wide. Nothing nearer than this is drawn, 65536 to one deep. And how far off the panel a line may lie, 16384 to an LED
const SPLIT = 3, STEP = 28180, GAP = 9393, DOWN = 2460, BACK = 15, SLABS = 110; // one place in three has a slab, and on K4 it comes apart into three that open like a fan until each is in its own place. From one slab to the next, 65536 to one deep, and from one place to the next. How many places go by in a second, 1024 to one. How many are kept behind the eye, and in all
const DEEP = [53248, 26624, 12288]; // how deep the slabs go, 4096 to one, how much less deep with K4 all the way up, and how deep they come apart
const ROUND = 381774871, NEXT = 5825, SIDES = [24576, 40960, 16384], FACE = 10000, LOOSE = 3651; // how far round each place is from the one before, 2^32 to a round, and the same 65536 to a round: 32 degrees. How many slabs on, one stands on the same side again, 16384 to one, with K2 down, what the middle adds, and what the top takes back. How far off the light they face, and how crooked they stand, 65536 to a round
const REACH = [2540, 1393], ASIDE = [655, 901], ARC = 11141, PULL = 3277, LEAN = 5215; // how far from the middle a slab ends, 4096 to one, and how much farther some do. How far the eye sways. How much of its edge K3 bends round the middle, 16384 to all of it, and how far in that pulls it. And how much faster K3 and K4 go at either end than halfway
const LOOK = [504, 1016, 128, 320]; // where the bottom lies, 16 to an LED, and how far that wanders
const WALL = 1311, TOP = [84, 150], CLOSE = [76, 184]; // how thick a slab is with K1 down, 65536 to one. How light the top sides are, and how much lighter some. And how light a wall is right at the eye, and how much lighter two deep, 256 to one
const DROP = [[-1258291, 2560], [393216, 2560], 6144], LAST = 10485760, LAMPS = 12, AGAIN = 614, KINDLE = 82, WAIT = [3072, 2560]; // a light starts just behind the eye at a speed, and the air holds it to another, 2^20 to one deep and by the 1024th of a second. How deep it is seen, how many there may be, and how long until the next
const INK = [[1, 1, 7], [40, 40, 70], [112, 120, 156], [204, 206, 218], [255, 250, 234]], HOT = [[60, 8, 10], [150, 24, 16], [236, 76, 26], [255, 160, 64], [255, 240, 200]]; // a wall by day, from turned away to turned to the light, and with a light going by. The dark ones have as much red as green, or the few steps the panel has down there turn the navy purple and back

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), to: new Int32Array(4), left: new Int32Array(4), on: 0, part: 0, seed: floor(Math.random() * 4294967296) >>> 0,
    at: 20000, n: 0, sway: [0, 0, 0, 0, 0], next: 300, since: 1024, want: 0, lamp: [], two: new Int32Array(257), slab: [], near: TILE.map(() => []),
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
const cosine = (t) => sine(t + 16384), lean = (k) => k + ((sine(k) * LEAN) >> 14);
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
  const [k1, k2] = s.k, k3 = lean(s.k[2]), k4 = lean(s.k[3]);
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
  const apart = k2 + ((max(0, 32768 - k2) * 3) >> 4); // K2 all the way down still leaves them a little apart. Edges that lie quite side by side would all cross the empty half at once when K3 bends them
  const w = k1 < 32768 ? div(((k1 >> 1) * ((k1 + 65536) >> 1) >> 14) * 2, 3) : k1 - (((k1 - 32768) * 7) >> 4); // a wall far down looks no longer for being thicker, so it grows faster and faster up to the middle. After that there is less and less left to fill
  const gone = (GAP * (s.at >> 2)) >> 14, thick = WALL + (((((STEP * sides) >> 14) * (w >> 2)) >> 14) * two(s, -((k4 * 5) >> 2)) >> 14);
  const deep = DEEP[0] - ((DEEP[1] * (k4 >> 2)) >> 14), arc = (ARC * (k3 >> 2)) >> 14;
  const ca = (ASIDE[0] * sine(s.sway[0] >>> 16)) >> 14, cb = (ASIDE[1] * sine(s.sway[1] >>> 16)) >> 14, lx = cosine(s.sway[4] >>> 16), ly = sine(s.sway[4] >>> 16);
  s.mx = LOOK[0] + ((LOOK[2] * sine(s.sway[2] >>> 16)) >> 14), s.my = LOOK[1] + ((LOOK[3] * sine(s.sway[3] >>> 16)) >> 14); // 16 to an LED
  const sun = max(0, k1 - 32768) >> 1; // past the middle K1 lights the top sides too, the deep ones first and one after the other, so that none of them stays long in the dark steps of the panel
  s.slab.length = 0;
  for (let j = 0; j < SLABS; j++) {
    const n = (s.n + j) >>> 0, l = n % SPLIT, m = (n - l) >>> 0, first = (j - l - BACK + 1) * GAP - gone, open = l ? min(k4 >> 4, DEEP[2] - (first >> 4)) : 0; // which of the three it is, where the first of them is, and how far it has come away from that, 4096 to all the way
    const z = first + ((l * GAP * open) >> 12), under = z + thick, left = deep - (z >> 4);
    if (under < NEAR * 2 || left <= 0 || (l && open <= 0)) continue;
    const own = (i) => (deal(s.seed, imul(m, 2) + i) * (4096 - open) + deal(s.seed, imul(n, 2) + i) * open) >> 12;
    const a = (s.sway[4] >>> 16) + FACE + (((apart >> 1) * ((imul(m, ROUND) >> 16) + ((l * NEXT * open) >> 12))) >> 14) + (((own(0) - 32768) * LOOSE) >> 16), nx = cosine(a), ny = sine(a), r = ((REACH[0] + ((REACH[1] * own(1)) >> 16)) * (16384 - ((PULL * (k3 >> 2)) >> 14))) >> 14;
    const edge = (q) => { // how far from the middle it ends at that depth, 16384 to an LED, and the depth itself, 65536 to one over it
      const i = floor(4294967296 / q);
      return [floor((r - ((nx * ca + ny * cb) >> 14)) * i * LENS / 16384), i, div(floor(arc * q / 32768) * 16, LENS * r >> 6)];
    };
    const [d0, w0, a0] = edge(max(z, NEAR)), [d, v, a1] = edge(under), d1 = min(d, d0 - 16384), w1 = w0 - floor((w0 - v) * (65536 - k3) / 65536); // no wall is thinner than an LED
    const slope = min(4000, div((w0 - w1) * 16384, d0 - d1));
    const lit = ((((nx * lx + ny * ly) >> 14) + 16384) >> 7), zm = (max(0, z) >> 4) + min(2048, (thick * 26) >> 10); // 256 to turned to the light. 4096 to one deep
    const bare = clip((sun - clip(20480 - zm, 0, 12288)) * 4, 0, 16384);
    let hot = 0, above = 0;
    for (const q of s.lamp) { // it shines farther back than ahead
      const a = (zm - (q.z >> 8)) >> 2, x = (a * a) >> 8, g = max(0, 4096 - (a < 0 ? x >> 2 : (x * 3) >> 2)), on = (q.on * min(256, (LAST - q.z) >> 14)) >> 8;
      hot += (((g * g) >> 12) * on) >> 8;
      if (a > 0) { const f = max(0, 4096 - (x >> 2)); above += ((((f * f) >> 12) * on >> 8) * min(512, a)) >> 9; } // the top sides from above and from farther off, and not at all from below
    }
    hot = min(256, hot >> 4), above = min(256, above >> 4);
    const close = CLOSE[0] + ((min(8192, zm) * CLOSE[1]) >> 13), dim = (two(s, -zm * 3) * min(256, left >> 5)) >> 8, faint = (dim * close) >> 8; // 16384 to one
    const c = paint(((62 + ((194 * lit) >> 8)) * faint) >> 14, (41 + ((214 * lit) >> 8)) * (close + 256) >> 9, hot), flat = TOP[0] + ((TOP[1] * deal(s.seed, imul(n, 2) + 77)) >> 16), up = bare ? paint((((flat * ((faint + dim) >> 1)) >> 14) * bare) >> 14, 40 + (((50 + flat) * bare) >> 14), (above * bare) >> 14) : 0;
    const sx = (nx * (16384 - arc)) >> 14, sy = (ny * (16384 - arc)) >> 14;
    s.slab.push({ nx: sx, ny: sy, wide: abs(sx) + abs(sy), a0, a1, d0: z < NEAR ? 1e9 : clip(d0, -EDGE, EDGE), d1: clip(d1, -EDGE, EDGE), w0, w1: w1 + slope, slope, soft: div(4194304, slope + (slope >> 2) + 1), c, up }); // the first LED of a wall is as near as its top, so that a step is never thinner than that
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

const BRUSH = 12; // the slabs in a square times its size may be so many for it to be laid at once
export function draw(display, params) {
  for (let y = 0; y < H; y += TILE[0]) for (let x = 0; x < W; x += TILE[0]) square(display, params.st, x, y, 0, params.st.slab);
}
// Most of the picture is flat, so a whole square of LEDs is looked at first. What does not reach into it, or is hidden all over it, is left out. If one wall or one top side is all there is, the square is filled in one go. If each slab in it is clearly in front of the next, they are laid over one another, and how much of an LED one takes up is how far that is from its edge. If not, the square is cut in four, and in the smallest ones every LED has an order of its own.
function square(display, s, x0, y0, level, from) {
  const size = TILE[level], half = size * 8, cx = x0 * 16 + half - s.mx, cy = y0 * 16 + half - s.my, near = s.near[level];
  const ax = abs(cx), ay = abs(cy), ix = max(0, ax - half), iy = max(0, ay - half), ox = ax + half, oy = ay + half, in2 = (ix * ix + iy * iy) >> 4, out2 = (ox * ox + oy * oy) >> 4; // how near the middle it comes, and how far from it
  let cover = 0, many = 0;
  near.length = 0;
  for (const e of from) {
    if (e.w0 <= cover) break;
    const u = e.nx * cx + e.ny * cy, o = e.wide * half, hi = (u + o) >> 4, g = hi + ((e.a1 * out2) >> 3) - e.d1;
    if (g <= 0) continue;
    near.push(e);
    const lo = (u - o) >> 4, f = lo + ((e.a1 * in2) >> 3) - e.d1;
    if (lo + ((e.a0 * in2) >> 3) >= e.d0) { cover = e.w0, e.all = 2, e.top = 1, e.most = e.least = e.w0; break; }
    const top = hi + ((e.a0 * out2) >> 3) >= e.d0;
    e.most = top ? e.w0 : min(e.w0, e.w1 + ((min(262143, g >> 4) * e.slope) >> 10));
    e.all = 0, e.top = top, e.least = e.w1;
    if (f > 0) cover = max(cover, e.least = min(e.w0, e.w1 + ((min(262143, f >> 4) * e.slope) >> 10))), e.all = top ? 0 : 1;
  }
  for (const e of near) if (e.most >= cover) near[many++] = e;
  near.length = many;
  let back = 0, clear = 1;
  for (let i = many - 1; i >= 0; i--) { if (near[i].least < back) clear = 0; back = max(back, near[i].most); }
  const last = many ? near[many - 1] : null, base = last && last.all ? (last.all === 2 ? last.up : last.c) : 0, over = last && last.all ? many - 1 : many; // what is behind them all
  if (!clear ? size === 2 || (size === 4 && many === 2) : !over || size * over <= BRUSH || size === 2) {
    for (let y = y0; y < y0 + size; y++) for (let x = x0; x < x0 + size; x++) {
      const px = x * 16 + 8 - s.mx, py = y * 16 + 8 - s.my, far = (px * px + py * py) >> 4, line = [];
      let r = 0, g = 0, b = 0;
      const mix = (c, t) => { r += (((c >>> 20) - r) * t) >> 8, g += ((((c >>> 10) & 255) - g) * t) >> 8, b += (((c & 255) - b) * t) >> 8; };
      if (clear) mix(base, 256);
      for (let i = (clear ? over : many) - 1; i >= 0; i--) {
        const e = near[i], u = (e.nx * px + e.ny * py) >> 4, in1 = u + ((e.a1 * far) >> 3) - e.d1, wall = clip((in1 >> 6) + 128, 0, 256), top = e.top ? clip(((u + ((e.a0 * far) >> 3) - e.d0) >> 6) + 128, 0, 256) : 0;
        if (clear) mix(e.c, wall), mix(e.up, top);
        else if (wall) { // the nearer it is the later it comes
          const v = top >= 128 ? e.w0 + e.slope * 2 : e.w1 + ((min(262143, in1 >> 4) * e.slope) >> 10), w = min(e.w0, v);
          let j = line.length;
          while (j && line[j - 1].w > w) j--;
          line.splice(j, 0, { e, v, w, wall, top });
        }
      }
      for (let i = 0; i < line.length; i++) { // where two go through each other they share the LED
        const { e, v, wall, top } = line[i], q = line[i - 1], p = q && q.e.soft < e.soft ? q.e : e, r0 = r, g0 = g, b0 = b;
        const t = !q || q.wall < 256 ? wall : (wall * min(256, ((min(v - q.w, p.slope * 2) * p.soft) >> 14) + 128)) >> 8;
        r = e.c >>> 20, g = (e.c >>> 10) & 255, b = e.c & 255, mix(e.up, top);
        r = r0 + (((r - r0) * t) >> 8), g = g0 + (((g - g0) * t) >> 8), b = b0 + (((b - b0) * t) >> 8);
      }
      display.setPixel(x, y, r, g, b);
    }
    return;
  }
  const h = size >> 1;
  for (let i = 0; i < 4; i++) square(display, s, x0 + (i & 1) * h, y0 + (i >> 1) * h, level + 1, near);
}
