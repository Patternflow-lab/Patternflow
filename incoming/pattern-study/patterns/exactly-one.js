// ===== Patternflow pattern =====
// Title:   Exactly One
// Family:  exactly-one
// Idea:    One stick of light lies in the dark. Wherever a stick ends and
//          touches nothing, a new one grows across its end. Where two ends
//          reach the same spot neither goes on. That is all there is to it,
//          and out of it comes lace, square inside square, with holes that
//          nobody left. A new stick is white. It cools through rose and
//          crimson to violet and goes out, oldest first, so every piece of
//          lace rots from its middle while it still grows at the rim, and the
//          next stick is laid in the hole. All the ends share one supply of
//          light. Four of them race, sixty of them crawl, and the count jumps
//          from many back to four each time a square is full, so it breathes
//          without being told to.
//          (The toothpick sequence of Applegate, Pol and Sloane, 2010, with
//          sticks that burn out. From memory)
// Author:  patternflow-lab
// Date:    2027-01-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 832, sheet 834
// Round:   834
// ===============================
// @matrix 64x128
// @knobs Stretch=-1..1, Glow=0..4, Comb=0..1, Floor=0.06..1
// Buttons: K1 tap strikes the lace from below. From the frame it is pressed a wave runs out from the lit stick nearest the middle, pushes the lace outward as it goes by and lets it back, and lights what had gone dark
//
// Knob 1: Stretch. How long the sticks are. Down here each is a single point and the lace is a field of dots. It opens in the middle, where each just reaches the next. Up here they run on past their neighbours into the dark and lie over one another like the threads of a cloth
// Knob 2: Glow. How long a stick goes on burning. Down here only the growing rim is lit and rings of it run through the dark. It opens in the middle. Up here nothing goes out and the whole panel is hot
// Knob 3: Comb. How far the sticks are turned out of the lace. It opens down here, where they stand square to each other. On the way up each swings round its own middle, and the lace comes apart into strokes. Up here they have all been combed one way, along curves that part and close round two spots
// Knob 4: Floor. How far the lace is laid down. It opens down here, where it hangs flat behind the glass. Up here it is a floor that runs away from you, with sticks as thick as a finger in front and hairs at the far end

const W = 64, H = 128, NX = 58, NY = 70, X0 = 29, Y0 = 46, SP = 192; // the sticks' middles stand on a grid, 192 to a step and 64 to an LED. This one is the middle of the panel
const { max, min, abs, floor, imul, trunc } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => trunc(a / b);
const LOW = [-1, 0, 0, 0.06], HIGH = [1, 4, 1, 1];
const NONE = 255, OLD = [14, 44]; // a spot that never had a stick, and how old one gets before its place is free again, at least and at most
const RUSH = [224, 4096, 6]; // how fast the ends go, 65536 to a stick's half in a 1024th of a second: always so much, and so much shared by all the ends and six more
const CALM = [6, 12, 12]; // how many rounds after the last stick was laid another is, when fewer ends than the third are at it, and when there are more
const WAVES = 3, SPREAD = 360, LAST = 330, FAR = 320, SHINE = 214; // a wave gets so far in a millisecond, 1024 to an LED, holds a spot for so many of them, and pushes it so far
const DEEP = 4480, LAID = 9075, BACK = 1280; // how far the eye is from the floor, how far it is laid down, 65536 to a turn, and how far it is moved up the panel meanwhile
const SPOTS = [[-1100, 1700], [900, -2300]], WAY = 3000; // where the combed strokes part and close
const INK = [[0, 0], [36, 0x080024], [87, 0x480054], [138, 0xc4004e], [189, 0xff3668], [230, 0xffc4c4], [255, 0xfffcf6]];

export function setup(params) {
  const n = NX * NY, s = params.st = {
    at: new Int32Array(4), on: 0, part: 0, seed: floor(Math.random() * 4294967296) >>> 0,
    age: new Uint8Array(n).fill(NONE), old: new Uint8Array(n).fill(NONE), comb: new Int16Array(n),
    ends: new Uint16Array(n), count: 0, next: new Uint16Array(n), f: 0, rate: 700 * 256, last: 0, seen: 1, glow: 7680, life: 30,
    wx: new Int32Array(WAVES), wy: new Int32Array(WAVES), wt: new Int32Array(WAVES).fill(-1), wave: 0,
    tone: new Uint32Array(256), key: new Uint16Array(W * H), hot: new Uint8Array(W * H),
  };
  for (let i = 0, j = 1; i < 256; i++) {
    while (i > INK[j][0]) j++;
    const [a, from] = INK[j - 1], [b, into] = INK[j];
    s.tone[i] = mix(from, into, div((i - a) * 256, b - a));
  }
  for (let j = 0, o = 0; j < NY; j++) for (let i = 0; i < NX; i++, o++) { // the shortest way round from how a stick lies to how it is combed. A stick has no head, so half a turn is none
    const x = (i - X0) * SP, y = (j - Y0) * SP;
    const way = ((angle(x - SPOTS[0][0], y - SPOTS[0][1]) - angle(x - SPOTS[1][0], y - SPOTS[1][1])) >> 1) + WAY - ((i + j) & 1 ? 16384 : 0);
    s.comb[o] = ((way + 16384) & 32767) - 16384;
  }
  const o = (Y0 - 12 + deal(s, 25)) * NX + X0 - 5 + deal(s, 11);
  s.age[o] = 0, s.ends[0] = o, s.count = 1;
}
function deal(s, n) { // chance, from 0 to n - 1
  let h = imul(s.seed ^ 5, 2654435761) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0, h = imul(h, 1274126177) >>> 0, h = (h ^ (h >>> 13)) >>> 0, s.seed = h;
  return floor((((h >>> 8) & 65535) * n) / 65536);
}
function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
function angle(x, y) { // 65536 to a turn
  const ax = abs(x), ay = abs(y), r = div(min(ax, ay) * 16384, max(ax, ay, 1));
  let a = (r * (8192 + ((2847 * (16384 - r)) >> 14))) >> 14;
  if (ay > ax) a = 16384 - a;
  if (x < 0) a = 32768 - a;
  return y < 0 ? 65536 - a : a;
}
function long(x, y) { // how long the way x, y is, to one in seventy
  const a = max(abs(x), abs(y)), b = min(abs(x), abs(y));
  return a ? a + ((div(b * b, a) * 106) >> 8) : 0;
}
function mix(a, b, f) { // two colours, 256 to all of the second
  const m = (n) => (((a >>> n) & 255) * (256 - f) + ((b >>> n) & 255) * f) >> 8;
  return m(16) * 65536 + m(8) * 256 + m(0);
}

function lay(s) { // a new stick where it has been dark the longest. Every fourth look is at the far end of the floor
  let best = -1, most = 0;
  for (let q = 0; q < 16; q++) {
    const far = (q & 3) === 3, i = X0 + (far ? deal(s, 45) - 22 : deal(s, 19) - 9), j = far ? 4 + deal(s, 18) : Y0 - 17 + deal(s, 35), o = j * NX + i;
    let m = 80;
    for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) m = min(m, s.age[o + y * NX + x]);
    const v = m * 8 + deal(s, 48) - (far ? 64 : 0);
    if (m * 5 >= s.life * 4 && v > most) most = v, best = o;
  }
  if (best < 0) return;
  s.old[best] = s.age[best], s.age[best] = 0, s.ends[s.count++] = best, s.last = 0;
}
function round(s) { // every end that touches nothing gets a stick across it
  const { age, old, ends, next, life } = s;
  for (let o = 0; o < NX * NY; o++) if (age[o] < NONE - 1) age[o]++;
  let n = 0, seen = 0;
  for (let e = 0; e < s.count; e++) {
    const o = ends[e], i = o % NX, j = div(o, NX), way = (i + j) & 1 ? NX : 1, over = NX + 1 - way;
    for (let side = -way; side <= way; side += 2 * way) { // what lies across this end can only be reached from the other side of it too
      const q = o + side, x = way === 1 ? i + side : i, y = way === 1 ? j : j + (side > 0 ? 1 : -1);
      if (x < 1 || y < 1 || x > NX - 2 || y > NY - 2 || age[q] < life || (age[q - way] < life && age[q + way] < life)) continue;
      next[n++] = q;
      if (abs(x - X0) < 12 && abs(y - Y0) < 23) seen++;
    }
  }
  for (let e = 0; e < n; e++) { const q = next[e]; ends[e] = q, old[q] = age[q], age[q] = 0; }
  s.count = n, s.last++, s.seen = seen;
  if (s.last >= (seen < CALM[2] ? CALM[0] : CALM[1])) lay(s);
}

export function update(dt, input, params) {
  const s = params.st, knob = (input && input.knobValues) || [], at = s.at;
  s.part += clip(floor(dt * 1000000 + 0.5), 0, 100000);
  const ms = div(s.part, 1000);
  s.part -= ms * 1000;
  for (let i = 0; i < 4; i++) {
    const to = floor(clip(knob[i] ?? [0, 2, 0, 0.06][i], LOW[i], HIGH[i]) * 65536 + 0.5), d = to - at[i];
    at[i] = !s.on || abs(d) < 128 ? to : at[i] + div(d * ms, ms + 40);
  }
  s.on = 1;
  const k2 = at[1];
  if (k2 < 131072) { const q = 16384 - (k2 >> 3); s.glow = 7680 - ((6144 * ((q * q) >> 14)) >> 14); }
  else { const q = (k2 - 131072) >> 3; s.glow = 7680 + ((q * (6000 + ((q * 19000) >> 14))) >> 14); }
  s.life = clip(s.glow >> 8, OLD[0], OLD[1]);
  for (let i = 0; i < WAVES; i++) if (s.wt[i] >= 0) s.wt[i] = s.wt[i] + ms > 1000 ? -1 : s.wt[i] + ms;
  if (input && input.btnPressed && input.btnPressed[0]) {
    let best = 1 << 30, i = s.wave;
    for (let y = -18; y <= 18; y++) for (let x = -9; x <= 9; x++) {
      const v = s.age[(Y0 + y) * NX + X0 + x] * 96 + long(x * 64, y * 64);
      if (v < best) best = v, s.wx[i] = x * SP, s.wy[i] = y * SP;
    }
    s.wt[i] = ms, s.wave = (i + 1) % WAVES;
  }
  const want = (RUSH[0] + div(RUSH[1], s.seen + RUSH[2])) * 256;
  s.rate += ((want - s.rate) * min(ms, 64)) >> 8;
  s.f += div((s.rate >> 4) * ms * 64, 1000) >> 2;
  while (s.f >= 65536) s.f -= 65536, round(s);
}

export function draw(display, params) {
  const s = params.st, { at, age, old, comb, key, hot, glow } = s;
  const k1 = at[0], comb3 = at[2], k4 = min((max(at[3] - 3932, 0) * 1089) >> 10, 65536);
  let half; // how long half a stick is, 64 to an LED
  if (k1 < 0) { const u = (65536 + k1) >> 2; half = (SP * ((u * (22118 - ((u * 5734) >> 14))) >> 14)) >> 14; }
  else { const u = k1 >> 2; half = SP + ((u * (230 + ((u * 270) >> 14))) >> 14); }
  const f = s.f >> 8, cool = div(16711680, glow), warm = div(cool, max(half, 64)); // how much a stick cools in a round, and how much warmer it is toward its end, since the end is younger
  const laid = k4 > 0, tip = (k4 * LAID) >> 16, sa = sine(tip), ca = sine(tip + 16384), up = 4096 - ((BACK * k4) >> 16);
  const waves = [];
  for (let i = 0; i < WAVES; i++) if (s.wt[i] >= 0) waves.push(i);
  const plain = !laid && !comb3, struck = waves.length > 0;
  key.fill(0);
  const put = (o, c, al) => { const k = c * al; if (k > key[o]) key[o] = k, hot[o] = c; };
  let px = 0, py = 0, lit = 0;
  const push = () => { // where the waves have moved a spot to, and how much they light it
    const x0 = px, y0 = py;
    for (const i of waves) {
      const x = x0 - s.wx[i], y = y0 - s.wy[i], r = long(x, y), t = s.wt[i] - div(r * 16, SPREAD);
      if (t <= 0 || t >= LAST) continue;
      const u = div(t * 16384, LAST), b = (u * (16384 - u)) >> 12, q = (b * b) >> 14, d = (FAR * q) >> 14; // up and down again, 16384 at the height of it
      lit = max(lit, q);
      if (r) px += div(x * d, max(r, 64)), py += div(y * d, max(r, 64));
    }
  };
  let scale = 16384;
  const lean = () => { // and where that is seen once the lace is laid down
    const z = 16384 - div(py * sa, DEEP);
    if (z < 4915) return false;
    scale = div(268435456, z), px = (px * scale) >> 14, py = (((py * ca) >> 14) * scale) >> 14;
    return true;
  };
  const stroke = (ax, ay, bx, by, wide, on, dim, c0, warm, heat) => { // a line of light from a to b with its edges shared out between LEDs
    const cx = (ax + bx) >> 1, cy = (ay + by) >> 1;
    let ex = (bx - ax) >> 1, ey = (by - ay) >> 1;
    const r = long(ex, ey), hl = r + on;
    if (r) ex = div(ex * 16384, r), ey = div(ey * 16384, r); else ex = 16384, ey = 0;
    const tall = abs(ey) > abs(ex), e = tall ? ey : ex, g = tall ? ex : ey, c = tall ? cy : cx, c1 = tall ? cx : cy; // along the way it runs the most, and across
    const ae = abs(e), reach = ((ae * hl + abs(g) * wide) >> 14) + 32, slope = div(g * 16384, e), thick = div((wide + 32) * 16384, ae);
    const m0 = max((c - reach + 31) >> 6, 0), m1 = min((c + reach - 32) >> 6, (tall ? H : W) - 1), most = (tall ? W : H) - 1;
    for (let m = m0; m <= m1; m++) {
      const d = m * 64 + 32 - c, mid = c1 + ((d * slope) >> 14);
      for (let n = max((mid - thick + 31) >> 6, 0), n1 = min((mid + thick - 32) >> 6, most); n <= n1; n++) {
        const v = n * 64 + 32 - c1, along = abs(d * e + v * g) >> 14, off = abs(v * e - d * g) >> 14;
        const al = (((clip(32 + hl - along, 0, 64) * clip(32 + wide - off, 0, 64)) >> 4) * dim) >> 8;
        if (al > 0) put(tall ? m * W + n : n * W + m, clip(c0 + ((along * warm) >> 8), heat, 255), al);
      }
    }
  };
  const stick = (i, j, a, part) => {
    let c0 = 255 - ((a * cool) >> 16);
    const x = (i - X0) * SP + 32, y = (j - Y0) * SP + 32, len = (half * part) >> 8, across = (i + j) & 1, was = a >> 8;
    if (c0 + (cool >> 8) <= 0 && !(struck && was < 160)) return;
    if (plain && !struck) { // the lace as it hangs stands right on the LEDs
      const cx = 32 + (i - X0) * 3, cy = 64 + (j - Y0) * 3, far = (len + 63) >> 6;
      for (let d = -far; d <= far; d++) {
        const u = cx + (across ? 0 : d), v = cy + (across ? d : 0), q = abs(d) * 64;
        if (u >= 0 && v >= 0 && u < W && v < H) put(v * W + u, clip(c0 + ((q * warm) >> 8), 0, 255), min(64 + len - q, 64) * 4);
      }
      return;
    }
    const way = (across ? 16384 : 0) + ((comb[j * NX + i] * (comb3 >> 2)) >> 14);
    let ux = across ? 0 : len, uy = across ? len : 0;
    if (comb3) ux = (sine(way + 16384) * len) >> 14, uy = (sine(way) * len) >> 14;
    lit = 0, px = x - ux, py = y - uy;
    if (struck) push();
    if (laid && !lean()) return;
    const ax = px, ay = py, s0 = scale;
    px = x + ux, py = y + uy;
    if (struck) push();
    if (laid && !lean()) return;
    const size = (s0 + scale) >> 1, heat = was < 160 ? (((SHINE * lit) >> 14) * (160 - was)) >> 7 : 0;
    if (c0 + (cool >> 8) <= 0 && !heat) return;
    stroke(2048 + ax, up + ay, 2048 + px, up + py, max((32 * size) >> 14, 18), min((32 * size) >> 14, 32), min((((size * size) >> 14) * 410) >> 14, 256), c0, laid ? div(warm * 16384, size) : warm, min(heat, 255));
  };
  const wide = laid ? X0 - 1 : 15, j0 = laid ? 1 : Y0 - 25;
  for (let j = j0; j < NY - 1; j++) for (let i = X0 - wide; i <= min(X0 + wide, NX - 2); i++) {
    const o = j * NX + i, a = age[o];
    if (a === NONE) continue;
    if (!a && old[o] < NONE) stick(i, j, old[o] * 256 + f, 256);
    stick(i, j, a * 256 + f, a ? 256 : f);
  }
  for (let o = 0, y = 0; y < H; y++) for (let x = 0; x < W; x++, o++) {
    let c = 0;
    if (key[o]) c = mix(0, s.tone[hot[o]], div(key[o], hot[o]));
    display.setPixel(x, y, c >>> 16, (c >> 8) & 255, c & 255);
  }
}
