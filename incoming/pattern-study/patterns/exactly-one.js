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
// @knobs Stretch=-1..1, Glow=0..4, Comb=0..1, Swell=0.06..1
// Buttons: K1 tap sends a ring of heat through the lace. In the frame it is pressed it starts at the lit stick nearest the middle, runs out to the edges, and every stick it passes flares up and cools again, those that had gone dark too. A tap that comes soon after another has less to give
//
// Knob 1: Stretch. How long the sticks are. Down here each is drawn in to a single point that burns the whiter for it, and the lace is a field of stars. On the way up they cool and the light runs out of them along the sticks. It opens in the middle, where each just reaches the next. Up here they run on past their neighbours into the dark and cross one another like the threads of a cloth
// Knob 2: Glow. How long a stick goes on burning and how much it heats what lies beside it. Down here only the growing rim is lit and rings of it run through the dark. It opens in the middle, where the whitest sticks have a violet rim. From there up the rims fill the gaps between the sticks, and up here nothing goes out and the panel is one hot sheet with a few dark windows
// Knob 3: Comb. How much of the lace has been combed. It opens down here, where the sticks stand square to each other. On the way up the same sticks come up out of the dark turned about their middles, each running on into the next like hair, along curves that part and close round two spots. It begins in the middle and spreads to the top and the bottom, and the lace sinks away beneath it. Halfway one shows through the other. Up here all of it is hair
// Knob 4: Swell. How far the lace is pushed up from behind. It opens down here, where it hangs flat. On the way up a ball rises in the middle and grows until it fills the panel. The squares on top of it get as wide as a thumb and those at its rim are squeezed to hairs

const W = 64, H = 128, NX = 35, NY = 57, X0 = 17, Y0 = 28, SP = 192; // the sticks' middles stand on a grid, 192 to a step and 64 to an LED. X0, Y0 is the middle of the panel
const { max, min, abs, floor, imul, trunc } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => trunc(a / b);
const LOW = [-1, 0, 0, 0.06], HIGH = [1, 4, 1, 1];
const NONE = 255, OLD = [14, 44]; // a spot that never had a stick, and how old one gets before its place is free again, at least and at most
const RUSH = [224, 4096, 6]; // how fast the ends go, 65536 to a stick's half in a 1024th of a second: always so much, and so much shared by all the ends and six more
const CALM = [6, 12, 12]; // how many rounds after the last stick was laid another is, when fewer ends than the third are at it, and when there are more
const WAVES = 3, SPREAD = 215, RISE = 180, LAST = 460, REST = 900, SHINE = 244; // a ring of heat gets so far in a millisecond, 1024 to an LED, warms a stick for so many of them, is over after so many and has all its strength again after so many, and how hot it makes one
const BALL = [448, 3008], SWOLLEN = 96; // how far from the middle the lace is pushed up, 64 to an LED: so far at once, and so much more by the end of the turn. And how much wider the middle gets by then, 64 to as wide again
const SPOTS = [[-1100, 1700], [900, -2300]], WAY = 7186; // where the combed strokes part and close
const MORE = 260; // how far past its neighbour half a stick goes
const ENDS = 768; // as many as can grow at once
const INK = [[0, 0], [36, 0x080024], [87, 0x480054], [138, 0xc4004e], [189, 0xff3668], [230, 0xffc4c4], [255, 0xfffcf6]];
const GATHER = 216; // of 256, how near to white heat a stick gets when all of it is in one point, however old it is
const SOFT = 500; // how steeply the light falls off along a stick that is not all lit. This much takes two LEDs
const COMB = [2048, 10240, 218]; // how far from the middle the comb sets in, 64 to an LED, how far it is from where it starts on the lace to where it is done with it, and how much further the light gets along a stick that has been combed, 256 for twice as far
const DARK = 44; // of 256, what cannot be told from black yet. What a knob brings up starts from there, or its first clicks would show nothing

export function setup(params) {
  const n = NX * NY, s = params.st = {
    at: new Int32Array(4), on: 0, part: 0, seed: floor(Math.random() * 4294967296) >>> 0,
    age: new Uint8Array(n).fill(NONE), old: new Uint8Array(n).fill(NONE), comb: new Int8Array(n),
    ends: new Uint16Array(ENDS), count: 0, next: new Uint16Array(ENDS), f: 0, rate: 700 * 256, last: 0, seen: 1, glow: 7680, life: 30,
    wx: new Int32Array(WAVES), wy: new Int32Array(WAVES), wt: new Int32Array(WAVES).fill(-1), ws: new Int32Array(WAVES), wave: 0, rest: REST,
    tone: new Uint32Array(256), ease: new Uint16Array(65), key: new Uint8Array(W * H), wider: new Int32Array(129),
  };
  for (let i = 0, j = 1; i < 256; i++) {
    while (i > INK[j][0]) j++;
    const [a, from] = INK[j - 1], [b, into] = INK[j];
    s.tone[i] = mix(from, into, div((i - a) * 256, b - a));
  }
  for (let j = 0, o = 0; j < NY; j++) for (let i = 0; i < NX; i++, o++) { // the shortest way round from how a stick lies to how it is combed. A stick has no head, so half a turn is none
    const x = (i - X0) * SP, y = (j - Y0) * SP;
    const way = ((angle(x - SPOTS[0][0], y - SPOTS[0][1]) - angle(x - SPOTS[1][0], y - SPOTS[1][1])) >> 1) + WAY - ((i + j) & 1 ? 16384 : 0);
    s.comb[o] = (((way + 16384) & 32767) >> 7) - 128;
  }
  const down = deal(s, 25), o = (Y0 - 12 + down) * NX + X0 - 5 + deal(s, 11);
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
function root(n) { // the whole part of the square root of n, up to 65536
  let r = 0;
  for (let b = 256; b; b >>= 1) if ((r + b) * (r + b) <= n) r += b;
  return r;
}
function mix(a, b, f) { // two colours, 256 to all of the second
  const m = (n) => (((a >>> n) & 255) * (256 - f) + ((b >>> n) & 255) * f) >> 8;
  return m(16) * 65536 + m(8) * 256 + m(0);
}

function lay(s) { // a new stick where it has been dark the longest
  let best = -1, most = 0;
  for (let q = 0; q < 16; q++) {
    const i = X0 - 10 + deal(s, 21), j = Y0 - 19 + deal(s, 39), o = j * NX + i;
    let m = 80;
    for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) m = min(m, s.age[o + y * NX + x]);
    const v = m * 8 + deal(s, 48);
    if (m * 5 >= s.life * 4 && v > most) most = v, best = o;
  }
  if (best < 0 || s.count === ENDS) return;
  s.old[best] = s.age[best], s.age[best] = 0, s.ends[s.count++] = best, s.last = 0;
}
function round(s) { // every end that touches nothing gets a stick across it
  const { age, old, ends, next, life } = s;
  for (let o = 0; o < NX * NY; o++) if (age[o] < NONE - 1) age[o]++;
  let n = 0, seen = 0;
  for (let e = 0; e < s.count && n < ENDS - 1; e++) {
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
  const k2 = at[1], of = (k2 >> 3) & 16383; // seven and a half rounds at the bottom, thirty in the middle and 120 up here
  s.glow = ((1920 * (16384 + ((of * (36864 + ((of * 12288) >> 14))) >> 14))) >> 14) << (2 * (k2 >> 17));
  s.life = clip(s.glow >> 8, OLD[0], OLD[1]);
  for (let i = 0; i < WAVES; i++) if (s.wt[i] >= 0) s.wt[i] = s.wt[i] + ms > 1000 ? -1 : s.wt[i] + ms;
  s.rest = min(s.rest + ms, REST);
  if (input && input.btnPressed && input.btnPressed[0]) {
    let best = 1 << 30, i = s.wave;
    for (let y = -18; y <= 18; y++) for (let x = -9; x <= 9; x++) {
      const a = s.age[(Y0 + y) * NX + X0 + x], v = long(x * 64, y * 64) + (a < 8 ? 1024 : a < 160 ? 0 : 4096);
      if (v < best) best = v, s.wx[i] = x * SP, s.wy[i] = y * SP;
    }
    s.wt[i] = ms, s.ws[i] = div(256 * s.rest, REST), s.rest = 0, s.wave = (i + 1) % WAVES;
  }
  const want = (RUSH[0] + div(RUSH[1], s.seen + RUSH[2])) * 256;
  s.rate += ((want - s.rate) * min(ms, 64)) >> 8;
  s.f += div((s.rate >> 4) * ms * 64, 1000);
  while (s.f >= 65536) s.f -= 65536, round(s);
}

export function draw(display, params) {
  const s = params.st, { at, age, old, comb, ease, key, glow, wider } = s;
  const k1 = at[0], k3 = at[2] >> 1, k4 = min((max(at[3] - 3932, 0) * 1089) >> 12, 16384);
  const wide = (65536 + k1) >> 2, shut = max(16384 - wide, 0) >> 6, gather = (shut * shut * GATHER) >> 16; // how far the light has run out along the sticks, 16384 to where they meet and as much again to the end of the turn. How much of what it lacks to white heat one gets as it is drawn in
  const drawn = COMB[0] + (((k3 + ((k3 * (32768 - k3)) >> 17)) * ((H * 32 + COMB[1] - COMB[0]) >> 3)) >> 12), long_ = (min(wide, 32768 - wide) * COMB[2]) >> 8; // how far out the comb has been drawn, a quarter as fast again at first and a quarter slower at the end, and how much further the light gets along what it has passed, half of it while it passes and half by the end of the turn
  let beyond, near, past, dark;
  const f = s.f >> 8, cool = div(16711680, glow); // how much a stick cools in a round. Its end is a round younger than its middle, and that much warmer
  const lost = 255 - ((max(at[1] - 49152, 0) * 60) >> 16); // how much colder than a stick the LEDs beside it are
  const even = min(max(k4, k3 >> 1) >> 2, 256);
  for (let i = 0; i <= 64; i++) { // how bright an LED is that has i 64ths of a stick. As the lace is bent and its lines run between the LEDs, seven eighths for a half, or they would blink on their way from one to the next. The first clicks go easier on the one that has next to nothing of it
    const less = 256 - (((64 - i) * (64 - i)) >> 4), more = 256 - ((64 - i) ** 3 >> 10);
    ease[i] = less + (((more - less) * even) >> 8);
  }
  const more = root(k4 * 4) * SWOLLEN, ball = BALL[0] + ((k4 * BALL[1]) >> 14), flat = div(268435456, 16384 + more); // how much wider the middle is than it was, how far out that goes, and how close together the lines lie at its rim
  const reached = div(67108864, ball); // 1024 to the way out to the rim, and how much wider it is at every 128th of that
  for (let i = 0; k4 && i <= 128; i++) wider[i] = div((16384 + more) << 14, 16384 + ((more * i) >> 7));
  let struck = false;
  for (let i = 0; i < WAVES; i++) if (s.wt[i] >= 0) struck = true;
  key.fill(0);
  const put = (o, c, part) => { // where two sticks meet the brighter is seen
    const k = (c * ease[part]) >> 8;
    if (k > key[o]) key[o] = k;
  };
  let px = 0, py = 0, press = 16384;
  const ring = (x, y) => { // how hot the rings have made what lies here
    let hot = 0;
    for (let i = 0; i < WAVES; i++) {
      const t = s.wt[i] - div(long(x - s.wx[i], y - s.wy[i]) * 16, SPREAD);
      if (s.wt[i] < 0 || t <= 0 || t >= LAST) continue;
      const g = t < RISE ? div((RISE - t) * 256, RISE) : div((LAST - t) * 256, LAST - RISE), u = t < RISE ? 256 - ((g * g) >> 8) : g;
      hot = max(hot, (s.ws[i] * u) >> 8);
    }
    return hot;
  };
  const swell = () => { // where that is seen with the lace pushed up in the middle, and how close together the lines lie there, 16384 for not at all
    press = 16384;
    if (!k4) return;
    const q = (long(px, py) * reached) >> 16;
    if (q >= 1280) return;
    if (q >= 1024) { press = flat + (((16384 - flat) * (q - 1024)) >> 8); return; }
    const i = q >> 3, scale = wider[i] + (((wider[i + 1] - wider[i]) * (q & 7)) >> 3);
    px = (px * scale) >> 14, py = (py * scale) >> 14, press = (((scale >> 2) * (scale >> 2)) >> 14) * (flat >> 2) >> 8;
  };
  const stroke = (ax, ay, bx, by, len, dim, c0, heat, lean) => { // a line of light from a to b, shared out between the two LEDs it runs between
    const ex = bx - ax, ey = by - ay, tall = abs(ey) > abs(ex), e = (tall ? ey : ex) >> 1, g = (tall ? ex : ey) >> 1;
    const c = ((tall ? ay + by : ax + bx) >> 1) - 32, far = abs(e), slope = far ? div(g * 16384, e) : 0;
    const knee = beyond ? div(far * SP, max(len, SP)) : 32, warm = div(cool, max(beyond ? knee : far, 64)), less = div((near - past) * 256, max(far - knee, 64));
    const m0 = max((c - far) >> 6, 0), m1 = min((c + far + 63) >> 6, (tall ? H : W) - 1), most = (tall ? W : H) - 1;
    const step = tall ? W : 1, over = tall ? 1 : W;
    const c1 = (tall ? ax + bx : ay + by) >> 1, side = abs(g) + 64;
    if (c1 + side < 0 || c1 - side > (most + 1) * 64) return;
    const wane = beyond ? 6 : 5, edge = 1 << wane; // what the light has not reached goes dark within an LED past the neighbour, and within half of one next to the middle
    const tilt = div(e < 0 ? -lean * 128 : lean * 128, max(far, 64));
    for (let m = m0, d = m0 * 64 - c, v = (c1 - 32) * 256 + ((d * slope) >> 6), o = m0 * step; m <= m1; m++, d += 64, v += slope, o += step) {
      const n = v >> 14, b = (v >> 8) & 63, q = abs(d), part = min(64 + far - q, 64), out = q - knee;
      const bare = clip(c0 + ((q * warm) >> 8), 0, 255), own = bare + ((((255 - bare) * gather) >> 8) * min(bare * 4, 255) >> 8);
      const hot = heat ? clip(heat + ((d * tilt) >> 8), 0, 256) : 0;
      let h = (((own + ((max(SHINE - own, 0) * hot) >> 8)) * dim >> 8) * part) >> 6;
      if (out > 0) {
        const dull = clip(near - ((out * less) >> 8), dark, 256), seen = dull + ((dull * (256 - dull)) >> 9); // quick to leave the black and slow to get white
        h = (h * (256 - (((256 - seen) * min(out, edge)) >> wane))) >> 8;
      }
      if (n >= 0 && n <= most) put(o + n * over, h, 64 - b);
      if (b && n >= -1 && n < most) put(o + (n + 1) * over, h, b);
    }
  };
  const stick = (i, j, a, part) => {
    const c0 = 255 - ((a * cool) >> 16), across = (i + j) & 1, was = a >> 8;
    const x = (i - X0) * SP + 32, y = (j - Y0) * SP + 32;
    const turn = clip(div((drawn - clip(abs(y), COMB[0], H * 32)) * 256, COMB[1]), 0, 256); // how far the comb has got with this one
    for (let set = turn > 255 ? 1 : 0; set <= (turn ? 1 : 0); set++) { // under the comb a stick goes out as it lies in the lace, and comes up twice as fast as it is combed
      const far = set ? wide + ((long_ * (turn + (k3 >> 7))) >> 9) : wide, fall = (((beyond = far > 16384) ? MORE : SP - 32) * SOFT) >> 8, open = beyond ? far - 16384 : far; // how far the light has run along this one
      near = open ? DARK + ((open * (256 - DARK + fall)) >> 14) : 0, past = near - fall, dark = clip(past, 0, 256); // how bright it is next to its middle or past its neighbour, and at its end, 256 and over to all of it
      const len = a < 256 || !beyond ? (SP * part) >> 8 : SP + ((MORE * min(a - 256, 256)) >> 8);
      const born = set ? min(a >> 2, 256) : a > 255 ? 256 : beyond ? 256 : part + (((256 - part) * min(near, 256)) >> 8), lit = (born * (set ? DARK + (((256 - DARK) * min(turn, 128)) >> 7) : 256 - turn)) >> 8; // where the sticks are points a new one comes up slowly. A combed one takes four rounds, as it starts from no other's end
      let ux = across ? 0 : len, uy = across ? len : 0;
      if (set) {
        const way = (across ? 16384 : 0) + comb[j * NX + i] * 128;
        ux = (sine(way + 16384) * len) >> 14, uy = (sine(way) * len) >> 14;
      }
      const warm = struck && was < 160 ? min(160 - was, 128) : 0, heat = warm ? (ring(x - ux, y - uy) * warm) >> 7 : 0, hotter = warm ? (ring(x + ux, y + uy) * warm) >> 7 : 0; // at its two ends
      if (c0 + (cool >> 8) <= 0 && !heat && !hotter) continue;
      px = x - ux, py = y - uy;
      swell();
      const ax = px, ay = py, p0 = press;
      px = x + ux, py = y + uy;
      swell();
      stroke(2048 + ax, 4096 + ay, 2048 + px, 4096 + py, len, (min(112 + (((p0 + press) * 80) >> 14), 256) * lit) >> 8, c0, (heat + hotter) >> 1, hotter - heat);
    }
  };
  for (let j = Y0 - 23; j <= Y0 + 23; j++) {
    for (let i = X0 - 13; i <= X0 + 13; i++) {
      const o = j * NX + i, a = age[o];
      if (a === NONE) continue;
      if (!a && old[o] < NONE) stick(i, j, old[o] * 256 + f, 256);
      stick(i, j, a * 256 + f, a ? 256 : f);
    }
  }
  for (let o = 0, y = 0; y < H; y++) for (let x = 0; x < W; x++, o++) {
    let h = key[o];
    if (lost < 255) h = max(h, max(x ? key[o - 1] : 0, x < W - 1 ? key[o + 1] : 0, y ? key[o - W] : 0, y < H - 1 ? key[o + W] : 0) - lost);
    const c = s.tone[h];
    display.setPixel(x, y, c >>> 16, (c >> 8) & 255, c & 255);
  }
}
