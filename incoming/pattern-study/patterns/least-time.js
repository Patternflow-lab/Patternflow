// ===== Patternflow pattern =====
// Title:   Least Time
// Family:  leasttime
// Idea:    Light leaves one place on the rim and gets to every LED by the way that takes the least time. Walls nobody draws stand in between, and it has to go round their ends. An LED is hottest in the frame the light gets there and cools from then on, so the two sides of a wall are hot at different times and the wall shows. The last place on the rim it gets to is where the next light leaves from, and by then the walls stand somewhere else
// Author:  patternflow-lab
// Date:    2026-12-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 793, sheet 795. Fermat wrote in 1662 that light takes the way of least time, and Huygens that every place it reaches sends it on (Traite de la lumiere, 1690). From memory
// Round:   795
// ===============================
// @matrix 64x128
// @knobs Places=0..1, Walls=0..4, Lean=-1..1, Echo=0..1
// Buttons: K3 tap sends the next light at once
//
// Knob 1: how many places light leaves from. One, and a bright front spreads into the dark. More and more of them round the rim, until light comes in from all of it at once and it is the dark that shrinks
// Knob 2: how far the walls reach. None at one end, and the light crosses the panel in one piece. A maze at the other
// Knob 3: which way the light runs easily, across the panel or up and down it
// Knob 4: how soon more light follows from the same place. One front with a long glow behind it, or one front after another
// Tap K3 and the walls stand somewhere else in that same frame, with a new light leaving from the last place the old one would have got to
const W = 64, H = 128, N = W * H, FAR = 65534, WALL = 65535; // the panel, a place light has not got to, and a wall
const { max, min, imul } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = imul(h ^ v, 2654435761), h ^= h >>> 15, h = imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const MANY = 3; // how many lights follow the first from the same place
const PLACES = 7; // how many more places light can leave from
const LOW = [0, 0, -256, 0], HIGH = [256, 1024, 256, 256]; // the ends of the four knobs, 256 to one
const INK = [[0, 0, 0], [0, 22, 50], [0, 60, 110], [20, 92, 156], [156, 172, 210], [255, 216, 150]]; // from an LED gone cold to one the light has just got to

export function setup(params) {
  const s = params.st = {
    k: Int32Array.of(0, 512, 0, 15), did: new Int32Array(3), seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, run: 0, cold: 0, rest: 999, from: 0, last: 0, lean: 0, gap: FAR, cool: 116,
    walls: 0, wall: new Int32Array(24), low: new Uint8Array(2 * H), high: new Uint8Array(2 * H), more: new Int32Array(PLACES), way: new Uint16Array(N), both: new Uint8Array(129), old: new Uint8Array(N).fill(255), tone: new Uint32Array(256),
  };
  for (let i = 0; i < 256; i++) {
    const v = 256 - i, u = i < 4 ? 1279 : min(1279, (((v * v) >> 8) * (115 + ((141 * v) >> 8)) * 5) >> 8), a = u >> 8;
    for (let z = 0; z < 3; z++) s.tone[i] |= (INK[a][z] + (((INK[a + 1][z] - INK[a][z]) * (u & 255)) >> 8)) << (8 * z);
  }
  s.from = deal(s, W) + (deal(s, 2) ? N - W : 0);
  stand(s), reach(s);
}

const deal = (s, n) => { s.seed = mix(s.seed, 5); return (((s.seed >>> 8) & 65535) * n) >>> 16; }; // chance, from 0 to n - 1

function put(s, x, y, dx, dy, long, longer) { s.wall.set([x, y, dx, dy, long, longer], 6 * s.walls++); } // where a wall starts, which way it goes, and how long it is with the knob at half and at the end

const rim = (e) => (e < 64 ? e : e < 192 ? (e - 64) * W + W - 1 : e < 256 ? N - 1 - (e - 192) : (383 - e) * W);

function stand(s) { // new walls, and a new light on its way
  s.walls = 0, s.run = 640 * 256, s.cold = 0, s.did[0] = 999, s.lean = deal(s, 129) - 64;
  const f = s.from, at = f < W ? f : f >= N - W ? 255 - (f & 63) : f & 63 ? 64 + (f >> 6) : 383 - (f >> 6); // how far round the rim it is, 384 to a turn
  for (let i = 0; i < PLACES; i++) s.more[i] = rim((at + 48 * (((i + 1) * 5) & 7) + deal(s, 25) + 372) % 384); // round it in eight, and one after another they come far from the last
  const kind = deal(s, 3), side = f < N / 2 ? 1 : 0, r = (f & 63) < 32 ? 1 : 0, sign = side ? 1 : -1;
  if (kind === 0) { // a shelf that leaves a slit at the side away from the light, and one past it with a way round each end
    const y = 36 + deal(s, 18), x = 3 + deal(s, 4), z = 74 + deal(s, 14), near = side ? y : H - 1 - y, far = side ? z : H - 1 - z, to = r ? -1 : 1;
    put(s, r ? W - 1 - x : x, near, to, 0, 36 + deal(s, 8), 64), put(s, r ? W - 1 : 0, far, to, 0, 0, 34);
    put(s, r ? 0 : W - 1, far + 24 * sign, -to, 0, 0, 40);
  } else if (kind === 1) { // one that comes from the end the light is at and goes most of the way, and a shelf on either side of it
    const x = 22 + deal(s, 20), long = 60 + deal(s, 24), y = 20 + deal(s, 20);
    put(s, x, side ? 0 : H - 1, 0, sign, long, 88), put(s, r ? W - 1 : 0, side ? y : H - 1 - y, r ? -1 : 1, 0, 0, r ? W - 11 - x : x - 10);
    put(s, r ? 0 : W - 1, side ? 40 + y : H - 41 - y, r ? 1 : -1, 0, 0, r ? x - 10 : W - 11 - x);
  } else { // a corner that shuts the light out on its own side, and it has to go down past the other end of it
    const x = 20 + deal(s, 24), y = 30 + deal(s, 20), long = 30 + deal(s, 24), near = side ? y : H - 1 - y, to = r ? -1 : 1, room = r ? W - 1 - x : x;
    put(s, x, near, 0, sign, long, long), put(s, x, near, to, 0, 50, 50), put(s, x, near + long * sign, -to, 0, 0, room - 11);
    put(s, r ? 0 : W - 1, near + (long + 22) * sign, -to, 0, 0, 40);
  }
}

function build(s, up) { // the walls go up before the ways are worked out, and come down after
  const { way, wall, k } = s, open = min(512, k[1]), grow = open * 2 - ((open * open) >> 9), shut = max(0, k[1] - 512);
  for (let q = 0; q < 6 * s.walls; q += 6) {
    const beside = wall[q + 3] ? 1 : W, n = ((wall[q + 4] * grow) >> 9) + (((wall[q + 5] - wall[q + 4]) * shut) >> 9);
    for (let i = 0; i < n; i++) {
      const x = wall[q] + wall[q + 2] * i, y = wall[q + 1] + wall[q + 3] * i, p = y * W + x;
      if (x < 0 || x >= W || y < 0 || y >= H) break;
      if (up) way[p] = WALL;
      else if (way[p] === WALL) way[p] = way[p - beside] < WALL ? way[p - beside] : way[p + beside] < WALL ? way[p + beside] : way[p - W - 1]; // a wall is as thin as nothing, and its LEDs go with the ones on one side of it
    }
  }
}

function reach(s) { // how long the light takes to every LED, 64 to an LED on the average. What comes along the row and what comes down the column make one round front between them
  const { way, low, high, both, k } = s, g = (clip(k[2] + s.lean, -256, 256) * 44) >> 8, a = 64 + g, b = 64 - g;
  for (let d = 1 - a, t = 1; d < b; d++) { while (imul((t - d) * b, (t - d) * b) + imul(t * a, t * a) < imul(a * b, a * b)) t++; both[d + a] = t; } // how long after the one in the column, when the one in the row is d behind it
  const tell = (i, x, end) => { low[i] = min(low[i], x), high[i] = max(high[i], end); };
  const row = (y, down) => { // to the right and back, from the first LED the row before has something for to the last
    const go = down ? 1 : -1, z = y - go, i = z + (down ? 0 : H), o = y * W, q = z * W, after = y + go >= 0 && y + go < H ? q + 2 * go * W : o, from = low[i], to = high[i];
    if (from > to) return false;
    low[i] = W, high[i] = 0;
    let first = W, end = 0, x = from, back = W, last = 0, own = W, most = 0;
    for (let u = x ? way[o + x - 1] : WALL, got = true; x < W && (got || x <= to); x++) { // u is the one beside it and n the one in the row before, and one no sooner than this LED has nothing for it
      const v = way[o + x], n = way[q + x], d = u - n, w = n >= v || d <= -a ? u + a : u >= v || d >= b ? n + b : n + both[d + a];
      got = w < v && v < WALL;
      if (got) way[o + x] = u = w, first = min(first, x), end = x;
      else u = v;
    }
    x--;
    for (let u = x < W - 1 ? way[o + x + 1] : WALL, got = true; x >= 0 && (got || x >= from - 1); x--) {
      const v = way[o + x], n = way[q + x], d = u - n, w = n >= v || d <= -a ? u + a : u >= v || d >= b ? n + b : n + both[d + a];
      got = w < v && v < WALL;
      if (got) way[o + x] = u = w, first = min(first, x), end = max(end, x);
      else u = v;
      if (u < n) back = x, last = max(last, x);
      if (way[after + x] < u) own = x, most = max(most, x);
    }
    if (first === W) return false;
    tell(i + go, first, end); // what this row has for the one after it, and on the way back for the one before it, and what the one after it has for this one
    back = max(back, first), last = min(last, end), own = max(own, first - 1), most = min(most, end + 1);
    if (back <= last) tell(y + (down ? H : 0), back, last);
    if (own <= most) tell(y + go + (down ? H : 0), own, most);
    return true;
  };
  way.fill(FAR), low.fill(W), high.fill(0), build(s, true), way[s.from] = 1;
  if (k[0]) for (let i = 0; i < PLACES; i++) if (way[s.more[i]] === FAR) way[s.more[i]] = 1 + (((3000 + 1700 * i) * (256 - k[0])) >> 8); // the further up the knob the sooner each of them leaves, and at the end they all leave at once
  for (let i = 0; i <= PLACES; i++) { // each goes along its own row first
    const p = i < PLACES ? s.more[i] : s.from, y = p >> 6;
    if (way[p] >= FAR) continue;
    for (let z = p - 1, v = way[p] + a; z >= y * W && way[z] < WALL && way[z] > v; z--, v += a) way[z] = v;
    for (let z = p + 1, v = way[p] + a; z < y * W + W && way[z] < WALL && way[z] > v; z++, v += a) way[z] = v;
    tell(y, 0, W - 1), tell(y + H, 0, W - 1);
  }
  for (let round = s.from < N / 2 ? 0 : 1, n = 0, more = true; more || n < 2; round++, n++) { // away from the light and back again until nothing gets any shorter
    more = false;
    for (let y = 1; y < H; y++) more = row(round & 1 ? H - 1 - y : y, !(round & 1)) || more;
  }
  build(s, false), s.last = 0;
  for (let p = 0; p <= W; p++) s.last = max(s.last, way[p], way[N - 1 - p]);
  for (let p = W + 1, side = way[W]; p < N - W - 1; p++) { // the one row and the one column that get there straight are a little ahead of all the rest
    const v = way[p];
    way[p] = max(v, min(side, way[p + 1]) - 6, min(way[p - W], way[p + W]) - 6), s.last = max(s.last, way[p]), side = v;
  }
}

function age(s, p) { // 0 where the light has just got to, 255 where it is cold. Ahead of the front the light before this one is still going out
  const e = (s.run >> 8) - s.way[p];
  return e < 0 ? min(255, s.old[p] + (s.cold >> 3)) : min(255, ((e - min(MANY, div(e, s.gap)) * s.gap) * s.cool) >> 12);
}

function pace(s) { // how far apart the lights are that follow one another, 64 to an LED, and how fast one goes cold
  const k = s.k[3];
  s.gap = k < 8 ? FAR : div(588800, (3 * k - ((k * k) >> 8)) >> 1), s.cool = div(1044480, min(9000, s.gap));
}

function next(s) { // the light leaves again, from the last place it got to on the rim
  let most = 0;
  for (let p = 0; p < N; p++) s.old[p] = age(s, p);
  for (let p = 0; p < N; p++) {
    if (p >= W && p < N - W && (p & 63) > 0 && (p & 63) < W - 1) continue;
    if (s.way[p] < FAR && s.way[p] > most) most = s.way[p], s.from = p;
  }
  stand(s);
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, { k, did } = s, knobs = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) k[i] = clip(Math.floor(knobs[i] * 256 + 0.5), LOW[i], HIGH[i]);
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625, s.cold += t, s.rest = min(999, s.rest + t), s.run += t * min(1600 - ((k[3] * 7) >> 1), max(320, div(s.last, 6))), pace(s); // 100 LEDs a second, and no light is across in less than a second and a half
  const tap = input && input.btnPressed && input.btnPressed[2] && s.rest > 410; // a finger that drums is heard five times in two seconds
  if (tap || (s.cold > 1300 && (s.run >> 8) > s.last)) next(s);
  if (did[0] !== k[0] || did[1] !== k[1] || did[2] !== k[2]) did[0] = k[0], did[1] = k[1], did[2] = k[2], reach(s);
  if (tap) s.rest = 0, s.run = min(2000, max(640, s.last >> 2)) * 256; // and the light a tap sends is up to 31 LEDs out in that same frame
}

export function draw(display, params) {
  if (!params.st) setup(params);
  const s = params.st;
  for (let p = 0; p < N; p++) { const c = s.tone[age(s, p)]; display.setPixel(p & 63, p >> 6, c & 255, (c >> 8) & 255, (c >> 16) & 255); }
}
