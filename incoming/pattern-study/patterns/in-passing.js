// ===== Patternflow pattern =====
// Title:   In Passing
// Family:  glass
// Fabric:  limbs
// Idea:    Six round glasses hang on one line in the dark and slide along it, up and down, each at its own pace, so that they are always passing in front of one another. The gold ones are lit from above and the jade ones from below, and all that shows of one is its rim and a glow that fades before the middle. Where two of them cross, the light adds up to a pale lens. The line stands upright for a while, leans over and comes back.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 707
// Round:   707
// ===============================
// @matrix 64x128
// @knobs Edge=-1..1, Company=0..4, Order=-1..1, Depth=-1..1
//
// Knob 1: Edge. What each glass is cut to. At 0 a circle; at -1 a square pane that hangs straight on the line; at 1 a round petal, and the petals stand about one stem and stir.
// Knob 2: Company. How many there are. At 0 two large ones, gold and jade; at 2 six; at 4 fifteen of one size on three lines side by side, linked like a loose chain.
// Knob 3: Order. How they hang. At 0 along the line; at -1 one inside the next, all pushed to one side like the ribs of a shell; at 1 in two columns that climb side by side, jade on the left and gold on the right, like the two halves of a braid.
// Knob 4: Depth. How much of a glass the light fills. At 0.06 the rim and a glow; at -1 a hairline all the way round; at 1 the whole disc, so that every crossing is a clear pale lens.
// Buttons: K1 tap sends the light once round every rim.

const W = 64, H = 128;
const TICK = 16667; // microseconds, 60 ticks a second
const MOST = 24; // discs
const ROUND = 4672; // where the light a tap sends round has come to rest on the last disc
const FAR = 384; // the light of a disc is known out to here, 256 is its rim
const MANY = [512, 1000, 1536, 2700, 3840]; // how many, at the five whole settings of K2, Q8
const SIZE = [272, 264, 256, 200, 140]; // and how large they are then, Q8
const WIDE = [42, 36, 26, 28, 16, 20, 30, 12, 34, 19, 24, 14, 30, 18, 22, 13, 27, 20, 16, 31, 23, 14, 26, 19]; // half widths, LEDs
const BLUR = [290, 290, 280, 500, 280, 350, 300, 300, 600, 300, 300, 400, 330, 300, 500, 280, 330, 400, 300, 500, 330, 300, 400, 330]; // how soft each edge is, Q8 LED
const LIT = [320, 310, 280, 260, 270, 270, 230, 256, 200, 240, 256, 220, 230, 256, 200, 256, 230, 220, 256, 190, 240, 256, 220, 240]; // how strong each is, Q8
const REACH = [10, 44, 52, 58, 50, 56, 47, 60, 54, 42, 57, 49, 61, 45, 53, 59, 48, 55, 43, 60, 51, 46, 58, 50]; // how far along the line it goes to either side of the middle, LEDs
const GO = [800000, 2600000, -3300000, 2000000, 3900000, -2300000, 2800000, -3700000]; // how fast it goes up and down, 2^32ths of a turn a tick
// and the slow angles: the stem's drift to the side and up, the swing of the light, the lean of the line, the turn of the petals, the climb of the columns, and how far the shell curls and which way it lies
const SLOW = [2010000, 2470000, 2230000, 1510000, 970000, 2600000, 2190000, 3170000];
const PLACE = [150, 47, 122, 105, 153, 177, 40, 213, 17, 103, 193, 30, 142, 231, 80, 169, 11, 118, 206, 52, 143, 252, 92, 181]; // where each is when it starts, 256ths of a turn, give or take
const STAND = [0, 95, 156, 245, 166, 127, 252, 87];
const WARM = [0x000000, 0x281e0f, 0x745a32, 0xd0b474, 0xf6ecc6];
const COOL = [0x000000, 0x0a241c, 0x245a48, 0x68b290, 0xd2f0e0];
const BOTH = [0x000000, 0x1a261a, 0x586450, 0xbec6a4, 0xfaf8e4]; // where gold and jade lie on each other

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const SIN = new Int32Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) {
  const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sin = (a) => {
  const i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
};
const cos = (a) => sin(a + 16384);
const SOFT = new Int32Array(257), BOWL = new Int32Array(257), RIM = new Int32Array(256);
for (let i = 0; i <= 256; i++) SOFT[i] = (i * i * (768 - 2 * i)) >> 16, BOWL[i] = (i * i) >> 8;
for (let i = 0, v = 16777216; i < 256; i++) RIM[i] = v >> 16, v = Math.floor(v / 1024) * 970;
const TONE = new Uint8Array(1024), PART = new Int32Array(1024);
for (let i = 0; i < 1024; i++) TONE[i] = Math.min(255, Math.floor((i * 4 * 315) / (i * 4 + 135))), PART[i] = Math.floor(262144 / (i * 4 + 2));
const dye = (D) => {
  const L = new Int32Array(256);
  for (let v = 0; v < 256; v++) {
    const n = v >> 6, f = v & 63;
    for (let s = 16; s >= 0; s -= 8) L[v] |= (((D[n] >> s) & 255) + (((((D[n + 1] >> s) & 255) - ((D[n] >> s) & 255)) * f) >> 6)) << s;
  }
  return L;
};
const LW = dye(WARM), LC = dye(COOL), LB = dye(BOTH);
const turned = (a) => ((a & 65535) ^ 32768) - 32768; // the short way round, half a turn either way
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const T = new Int32Array(FAR + 1), SIDE = new Int32Array(512);

function newState() {
  return { k: [0, 0, 0, 0], want: [0, 0, 0, 0], ph: new Uint32Array(MOST), slow: new Uint32Array(8), run: ROUND, acc: 0, L: new Uint32Array(W * H) };
}
function step(s) {
  for (let i = 0; i < 4; i++) s.k[i] += (s.want[i] - s.k[i]) >> 3;
  for (let i = 0; i < MOST; i++) s.ph[i] += GO[i & 7];
  for (let i = 0; i < 8; i++) s.slow[i] += SLOW[i];
  if (s.run < ROUND) s.run += 24;
}
export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, a, b) => clip(Math.floor(v * 256 + 0.5), a, b) * 256;
  s.want[0] = kn(kv[0], -256, 256);
  s.want[1] = kn(kv[1], 0, 1024);
  s.want[2] = kn(kv[2], -256, 256);
  s.want[3] = kn(kv[3], -256, 256);
  if (first) {
    for (let i = 0; i < MOST; i++) s.ph[i] = PLACE[i] * 16777216 + (rnd32() >>> 7);
    for (let i = 0; i < 8; i++) s.slow[i] = STAND[i] * 16777216 + (rnd32() >>> 7);
    for (let i = 0; i < 4; i++) s.k[i] = s.want[i];
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.run = 0;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

// One disc, or what K1 has cut it to: its middle and half width, Q8 LED, which way it is turned, which way its lit side looks, and where its light ends.
function disc(L, x, y, r, turn, ca, sa, square, leaf, reach, end, warm) {
  const x0 = clip((x - reach + 255) >> 8, 0, W), x1 = clip((x + reach) >> 8, -1, W - 1), y0 = clip((y - reach + 255) >> 8, 0, H), y1 = clip((y + reach) >> 8, -1, H - 1);
  const per = Math.floor(16777216 / r), dl = (ca * per) >> 10, dx = x0 * 256 - x, round = !square && !leaf;
  // a disc needs only the square of the distance, which goes from one LED to the next by two adds
  const over = Math.floor(268435456 / ((r * r) >> 8));
  const ct = cos(turn), st = sin(turn), bow = leaf * 3, du = (ct * per) >> 10, dv = (-st * per) >> 10;
  if (x0 > x1) return;
  for (let j = y0; j <= y1; j++) {
    const dy = j * 256 - y;
    let l = (((dx * ca + dy * sa) >> 14) * per) >> 4, i = x0, p = j * W + x0;
    if (round) {
      let D = dx * dx + dy * dy, e = dx * 512 + 65536;
      for (; i <= x1 && ((D >> 8) * over) >> 20 >= end; i++) p++, D += e, e += 131072, l += dl;
      for (; i <= x1; i++, p++, D += e, e += 131072, l += dl) {
        const z = ((D >> 8) * over) >> 20;
        if (z >= end) break;
        const w = (T[z] * SIDE[(l >> 13) + 256]) >> 8;
        L[p] += w * 65536 + (warm ? w : 0);
      }
      continue;
    }
    let u = (((dx * ct + dy * st) >> 14) * per) >> 4, v = (((dy * ct - dx * st) >> 14) * per) >> 4, on = 0;
    for (; i <= x1; i++, p++, u += du, v += dv, l += dl) {
      const a = u >> 10, q = v < 0 ? -v >> 10 : v >> 10, A = a * a, B = q * q;
      const z = (A + B - ((square * (A < B ? A : B)) >> 8) + bow * q) >> 12;
      if (z >= end) {
        if (on) break;
        continue;
      }
      on = 1;
      const w = (T[z] * SIDE[(l >> 13) + 256]) >> 8;
      L[p] += w * 65536 + (warm ? w : 0);
    }
  }
}

export function draw(display, params) {
  const s = params.st, { L } = s, sl = (i) => s.slow[i] >>> 16;
  const k1 = s.k[0] >> 8, k2 = s.k[1] >> 8, k3 = s.k[2] >> 8, k4 = s.k[3] >> 8;
  const at = Math.min(3, k2 >> 8), f = k2 - at * 256, some = mix(MANY[at], MANY[at + 1], f), size = mix(SIZE[at], SIZE[at + 1], f);
  const square = SOFT[clip(-k1, 0, 256)], leaf = SOFT[clip(k1, 0, 256)], nest = SOFT[clip(-k3, 0, 256)], chain = SOFT[clip(k3, 0, 256)];
  // full glasses inside each other would all run to one colour, so in the shell they fill only by a quarter
  const full = SOFT[clip(k4, 0, 256)], fill = mix(full, full >> 2, nest), hair = SOFT[clip(-k4, 0, 256)];
  const heads = Math.min(MOST * 256, some + ((some * chain) >> 8) + (((some < 1480 ? some >> 1 : 740 - (((some - 1480) * 196) >> 8)) * nest) >> 8)), many = mix(heads, Math.min(heads, 3072), leaf);
  // how the light falls off from the lit side round to the other
  for (let i = 0; i < 512; i++) {
    const j = clip(i - 128, 0, 256), v = (j * (90 + ((j * 166) >> 8))) >> 8;
    SIDE[i] = mix(mix(mix(3 + ((v * 253) >> 8), 90 + ((v * 166) >> 8), square > leaf ? square : leaf), 70 + ((j * 186) >> 8), fill), 40 + ((v * 216) >> 8), hair);
  }
  L.fill(0);
  // one inside the next they all lie on each other, so there each holds less
  const deep = 256 + ((nest * (clip((many - 2220) >> 2, 0, 512) + fill * 2)) >> 8);
  const body = mix(mix(mix(Math.floor(61440 / deep), Math.floor(36864 / deep), fill), 150, chain), 0, hair), wall = mix(mix(360, 160, fill), 235, hair);
  // all of them hang on one line, which stands upright for a while, leans over and comes back
  const lean = sin(sl(3)), lie = (((((lean * lean) >> 14) * lean) >> 14) * 6500) >> 14, axis = 49152 + lie, ax = cos(axis), ay = sin(axis);
  // many of them hang on three lines side by side, evenly, and only bob
  const crowd = SOFT[clip((some - 1536) >> 3, 0, 256)];
  for (let i = 0; i < MOST && i * 256 < many; i++) {
    let here = (Math.min(256, many - i * 256) * mix(LIT[i], 256, nest > chain ? nest : chain)) >> 8;
    const th = s.ph[i] >>> 16, spin = s.run < ROUND ? SOFT[clip((s.run >> 3) - i * 14, 0, 256)] << 8 : 0;
    let r = WIDE[i] * size + ((WIDE[i] * sin((th * 2 + i * 9000) & 65535)) >> 9), blur = BLUR[i], turn = square ? axis : sl(4);
    const lane = i % 3 === 2 ? -1 : i % 3, row = Math.floor(i / 3);
    const slot = (row & 1 ? -(row + 1) >> 1 : row >> 1) * 6912 + (lane ? 3456 : 0), by = lane * crowd * 21;
    const go = mix((sin(th) * REACH[i]) >> 6, slot + ((sin(th) * 13) >> 6), crowd);
    r = mix(r, 3500 + WIDE[i] * 40, crowd);
    let x = 8064 + ((ax * go - ay * by) >> 14), y = 16256 + ((sin(sl(1)) * 8) >> 6) + ((ay * go + ax * by) >> 14);
    if (leaf) {
      // the leaves stand round one stem, and close up into one bud where they hang inside each other
      turn += (turned(Math.floor((i * 16777216) / Math.max(many, 256))) * (256 - nest)) >> 8;
      turn += ((sin(th) * leaf) >> 8) >> 3;
      r = mix(r, (i & 1 ? 6300 : 8000) + ((sin((th + 9000) & 65535) * 3) >> 6), leaf);
      x = mix(x, 8064 + ((sin(sl(0)) * 6) >> 6) + ((cos(turn) * r) >> 14), leaf), y = mix(y, 16256 + ((sin(sl(1)) * 12) >> 6) + ((sin(turn) * r) >> 14), leaf);
    }
    // which way its lit side looks; where a knob is half way it is the mean of two ways, and shorter
    const a = axis + ((i & 1) << 15) + ((sin(sl(2)) * 1500) >> 14) + spin;
    let lx = cos(a), ly = sin(a);
    if (nest) {
      const u = Math.floor((i * 65536) / many), rr = mix(13824, 1280, u), way = sl(7) + ((u * (sin(sl(6)) + 4096)) >> 8), o = ((13824 - rr) * 210) >> 8;
      x = mix(x, 8064 + ((sin(sl(0)) * 5) >> 6) + ((mix(cos(way), cos(sl(4)), leaf) * o) >> 14), nest);
      y = mix(y, 16256 + ((sin(sl(1)) * 14) >> 6) + ((((mix(sin(way), sin(sl(4)), leaf) * o) >> 14) * 5) >> 2), nest);
      r = mix(r, rr, nest), blur = mix(blur, 330, nest);
      lx = mix(lx, -mix(cos(way + spin), cos(sl(4) + spin), leaf), nest), ly = mix(ly, -mix(sin(way + spin), sin(sl(4) + spin), leaf), nest);
    }
    if (chain) {
      const R = mix(5376, 3840, clip((some - 1280) >> 3, 0, 256)), span = 32768 + 2 * R, up = 53248 + ((sin(sl(2)) * 3) >> 3) + spin;
      const yy = ((Math.floor((i * 256 * span) / many) + (((s.slow[5] >>> 17) * span) >> 15)) % span) - R;
      x = mix(x, 8064 + (i & 1 ? -2900 : 2900) + (((sin(((yy >> 1) + sl(4)) & 65535) * 5) >> 6) * (i & 1 ? -1 : 1)), chain), y = mix(y, yy, chain);
      r = mix(r, R, chain), blur = mix(blur, 330, chain);
      // one that leaves at the top comes back at the bottom, and is dark while it does
      here = (here * mix(256, clip(Math.min(yy + R, 32768 + R - yy) >> 3, 0, 256), Math.min(256, chain * 8))) >> 8;
      lx = mix(lx, i & 1 ? -cos(up) : cos(up), chain), ly = mix(ly, sin(up), chain);
    }
    if (square) r -= (r * square * 30) >> 16;
    // what an LED of it holds by how far out it is, in 256ths of the square of the way to the rim
    const steep = 256 + ((leaf * 70) >> 8), rs = Math.floor((r * 256) / steep), wide = Math.min(blur, rs >> 2), soft = Math.floor(65536 / wide), thin = Math.floor(100000 / (wide + 60));
    let end = 0;
    for (; end <= FAR; end++) {
      const e = ((256 - end) * rs) >> 9, c = ((e + ((wide * 5) >> 3)) * soft) >> 8;
      if (c <= 0) break;
      // a bright line at the rim, a darker one just inside it, and then the glow, which is how thick glass lit from its edge looks
      const k = end < 256 ? end : 256, in_ = SOFT[clip(e < 620 ? 620 - e : e - 620, 0, 512) >> 1], g = (e * thin) >> 12;
      const b = (mix(BOWL[k], 70 + ((186 * k) >> 8), fill) * (90 + ((166 * in_) >> 8))) >> 8;
      T[end] = (SOFT[c < 256 ? c : 256] * ((((body * b) >> 8) + ((wall * RIM[clip(g, 0, 255)]) >> 8)) * here >> 8)) >> 8;
    }
    const far = r + (((end - 256) * r) >> 9) + 256;
    disc(L, x, y, r, turn, lx, ly, square, leaf, far + ((square * far * 106) >> 16), end, !(i & 1));
  }
  for (let y = 0, i = 0; y < H; y++)
    for (let x = 0; x < W; x++, i++) {
      const l = L[i] >>> 16, n = L[i] & 65535;
      if (l < 6) continue;
      const o = l < 4096 ? 0 : 2, t = TONE[o ? 1023 : l >> 2], gold = Math.min(256, ((n >> o) * PART[Math.min(1023, l >> (2 + o))]) >> 10);
      const g = gold < 128 ? gold * 2 : gold * 2 - 256, A = gold < 128 ? LC[t] : LB[t], B = gold < 128 ? LB[t] : LW[t];
      display.setPixel(x, y, mix(A >> 16, B >> 16, g), mix((A >> 8) & 255, (B >> 8) & 255, g), mix(A & 255, B & 255, g));
    }
}
