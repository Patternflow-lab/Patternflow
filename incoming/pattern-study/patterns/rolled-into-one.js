// ===== Patternflow pattern =====
// Title:   Rolled into One
// Family:  glass
// Fabric:  nest
// Idea:    Five oval glasses lie one inside the next in the dark, gold and jade in turn, and each rests against the wall of the one round it. They roll, the small ones a little after the large ones, so the place where they all touch swings from side to side, lingers at the foot, and now and then goes over the top. All that shows of a glass is its rim and a glow that fades before the middle. That leaves crescents, wide on one side and closing to a pale point on the other.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 707
// Round:   707
// ===============================
// @matrix 64x128
// @knobs Edge=-1..1, Company=0..4, Apart=0..1, Body=-1..1
//
// Knob 1: Edge. What each glass is cut to. At 0 an oval; at -1 a square pane, and they stand upright like door frames one behind the other down a hall; at 1 a leaf with two points, and together they are a flame.
// Knob 2: Company. How many there are. At 0 two, a small one rolling round a dark one; at 2 five; at 4 eight, and they fill the panel.
// Knob 3: Apart. How far they have come out of each other. At 0 one inside the next; at 1 round and all of one size in two columns that climb side by side, jade on the left and gold on the right.
// Knob 4: Body. What a glass is made of. At 0 thin glass, dark in the middle; at -1 a hairline of wire; at 1 a solid plate that hides what lies under it.
// Buttons: K1 tap sends the light once round every rim, the largest first.

const W = 64, H = 128;
const TICK = 16667; // microseconds, 60 ticks a second
const MOST = 16; // glasses
const ROUND = 3744; // where the light a tap sends round has come to rest on the last one
const FAR = 384; // the light of a glass is known out to here, 256 is its rim
const MANY = [512, 896, 1280, 1664, 2048]; // how many, at the five whole settings of K2, Q8
const BIG = 10100, PUFF = 1300; // half width of the largest, Q8 LED, and how much it grows and shrinks
const TALL = 184; // how they are stretched to stand on a tall panel: a width over a height, Q8
const PANE = 7600; // and of the largest square one
const SMALL = 1500; // and where the row of them ends
const UNEVEN = 95; // how far a width strays from its place in the row, in 256ths of the step between two
const LAG = 3400, CURL = 5200; // how far a glass rolls behind the one round it, in 65536ths of a turn, and how much that goes up and down
const DWELL = 4200; // how much longer they stay at the foot and at the top than at the sides
const ROCK = 7000; // how far they swing to and fro as they go
// the slow angles: the drift to the side and up, the light on the columns, which widths stray, the bend of the columns, their climb, the way round, and the swing
const SLOW = [2010000, 1370000, 1510000, 3700000, 970000, 2600000, 1900000, 6600000];
const STAND = [0, 95, 156, 245, 150, 127, 72, 24]; // where each starts, 256ths of a turn, give or take
const WARM = [0x000000, 0x2a200e, 0x765f2d, 0xd2b96e, 0xf6eec4];
const COOL = [0x000000, 0x0a241c, 0x245a48, 0x68b290, 0xd2f0e0];
const BOTH = [0x000000, 0x1c251a, 0x5c6451, 0xc4c8a8, 0xfcf8e6]; // where gold and jade lie on each other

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
for (let i = 0; i <= 256; i++) SOFT[i] = (i * i * (768 - 2 * i)) >> 16, BOWL[i] = i < 48 ? 0 : ((i - 48) * (i - 48) * 388) >> 16;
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
const rnd32 = () => Math.floor(Math.random() * 4294967296);
// for the glass being drawn: its light by how far out an LED is, how much of what lies under it still shows, and its light by which way the LED lies
const T = new Int32Array(FAR + 1), UNDER = new Int32Array(FAR + 1), SIDE = new Int32Array(512);

function newState() {
  return { k: [0, 0, 0, 0], want: [0, 0, 0, 0], slow: new Uint32Array(8), run: ROUND, acc: 0, L: new Uint32Array(W * H) };
}
function step(s) {
  for (let i = 0; i < 4; i++) s.k[i] += (s.want[i] - s.k[i]) >> 3;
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
  s.want[2] = kn(kv[2], 0, 256);
  s.want[3] = kn(kv[3], -256, 256);
  if (first) {
    for (let i = 0; i < 8; i++) s.slow[i] = STAND[i] * 16777216 + (rnd32() >>> 7);
    for (let i = 0; i < 4; i++) s.k[i] = s.want[i];
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.run = 0;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

// One glass, or what K1 has cut it to: its middle and half width, Q8 LED, which way it is turned, which way its lit side looks, and where its light ends.
function disc(L, x, y, r, turn, ca, sa, square, leaf, tall, reach, end, warm, solid) {
  const x0 = clip((x - reach + 255) >> 8, 0, W), x1 = clip((x + reach) >> 8, -1, W - 1), high = Math.floor((reach * 256) / tall), y0 = clip((y - high + 255) >> 8, 0, H), y1 = clip((y + high) >> 8, -1, H - 1);
  const per = Math.floor(16777216 / r), dl = (ca * per) >> 10, dx = x0 * 256 - x, round = !square && !leaf;
  // an oval needs only the square of the distance, which goes from one LED to the next by two adds
  const over = Math.floor(268435456 / ((r * r) >> 8));
  const ct = cos(turn), st = sin(turn), bow = leaf * 3, du = (ct * per) >> 10, dv = (-st * per) >> 10;
  if (x0 > x1) return;
  for (let j = y0; j <= y1; j++) {
    const dy = ((j * 256 - y) * tall) >> 8;
    let l = (((dx * ca + dy * sa) >> 14) * per) >> 4, D = dx * dx + dy * dy, e = dx * 512 + 65536;
    let u = (((dx * ct + dy * st) >> 14) * per) >> 4, v = (((dy * ct - dx * st) >> 14) * per) >> 4;
    for (let i = x0, p = j * W + x0; i <= x1; i++, p++, D += e, e += 131072, u += du, v += dv, l += dl) {
      let z;
      if (round) z = ((D >> 8) * over) >> 20;
      else {
        const a = u >> 10, q = v < 0 ? -v >> 10 : v >> 10, A = a * a, B = q * q;
        z = (A + B - ((square * (A < B ? A : B)) >> 8) + bow * q) >> 12;
      }
      if (z >= end) continue;
      const w = (T[z] * SIDE[(l >> 13) + 256]) >> 8, o = L[p], m = UNDER[z];
      L[p] = solid ? ((((o >>> 16) * m) >> 8) + w) * 65536 + (((o & 65535) * m) >> 8) + (warm ? w : 0) : o + w * 65536 + (warm ? w : 0);
    }
  }
}

export function draw(display, params) {
  const s = params.st, { L } = s, sl = (i) => s.slow[i] >>> 16;
  const k1 = s.k[0] >> 8, k2 = s.k[1] >> 8, k3 = s.k[2] >> 8, k4 = s.k[3] >> 8;
  const at = Math.min(3, k2 >> 8), some = mix(MANY[at], MANY[at + 1], k2 - at * 256);
  const square = SOFT[clip(-k1, 0, 256)], leaf = SOFT[clip(k1, 0, 256)], chain = SOFT[clip(k3, 0, 256)];
  const fill = SOFT[clip(((k4 - 16) * 274) >> 8, 0, 256)], hair = SOFT[clip(-k4, 0, 256)];
  const many = Math.min(MOST * 256, some + ((some * chain) >> 8));
  // how the light falls off from the lit side round to the other
  for (let i = 0; i < 512; i++) {
    const j = clip(i - 128, 0, 256), v = (j * (90 + ((j * 166) >> 8))) >> 8;
    SIDE[i] = mix(mix(80 + ((v * 176) >> 8), 14 + ((v * 242) >> 8), fill), 60 + ((v * 196) >> 8), hair);
  }
  L.fill(0);
  // the more there are the more they lie on each other, so each holds less. Two are nearly all rim, so the small one rolls in the dark.
  const deep = 256 + (clip(some - 1280, 0, 768) >> 2), few = clip(1280 - some, 0, 768) >> 2;
  const body = mix(mix(mix(Math.floor((46080 - few * 100) / deep), 230, fill), 150, chain), 0, hair), wall = mix(mix(Math.floor(92160 / deep), 150, fill), 290, hair);
  // and the more there are the more room they take
  const big = mix(BIG + (some - 1280) * 2 + ((sin(sl(5)) * PUFF) >> 14), PANE, square), tall = mix(mix(TALL, 154, square), 256, chain), uneven = (Math.floor(((big - SMALL) * 256) / many) * UNEVEN) >> 8;
  let cx = 8064 + ((sin(sl(0)) * mix(6, 0, square)) >> 6), cy = 16256 + ((sin(sl(1)) * 20) >> 6), last = big;
  for (let i = 0; i < MOST && i * 256 < many; i++) {
    let here = Math.min(256, many - i * 256);
    // the light a tap sends round, and how much brighter the glass is while it goes
    const gone = clip((s.run >> 3) - i * 14, 0, 256), spin = SOFT[gone] << 8, flare = 256 + ((gone * (256 - gone)) >> 7);
    // which way it lies in the one round it; the leaves all lie one way
    const lag = mix(i * (LAG + ((sin(sl(4)) * CURL) >> 14)), 0, leaf), over = sl(6) - lag;
    const way = over + ((sin(over * 2) * DWELL) >> 14) + ((sin(sl(7) - lag * 2) * ROCK) >> 14);
    let r = mix(big, SMALL, Math.floor((i * 65536) / many)) + ((sin(sl(3) - i * 21000) * uneven) >> 14);
    // it touches the wall there, so its middle is as far off as its width is less
    if (i) cx += (mix(cos(way), 0, square) * (last - r)) >> 14, cy += (sin(way) * Math.floor(((last - r) * 256) / tall)) >> 14;
    last = r;
    let x = cx, y = cy, lx = mix(-cos(way + spin), (sin(way) * sin(spin)) >> 14, square), ly = mix(-sin(way + spin), -((sin(way) * cos(spin)) >> 14), square);
    const turn = square ? 0 : way;
    if (chain) {
      const R = mix(5376, 3840, clip((some - 1280) >> 2, 0, 256)), span = 32768 + 2 * R, up = 53248 + ((sin(sl(2)) * 3) >> 3) + spin;
      const yy = ((Math.floor((i * 256 * span) / many) + (((s.slow[5] >>> 17) * span) >> 15)) % span) - R;
      const bend = 2900 - ((sin((yy >> 1) + sl(4)) * 5) >> 6), left = i & 1;
      x = mix(x, 8064 + (left ? -bend : bend), chain), y = mix(y, yy, chain);
      r = mix(r, R, chain);
      // one that leaves at the top comes back at the bottom, and is dark while it does
      here = (here * mix(256, clip(Math.min(yy + R, 32768 + R - yy) >> 3, 0, 256), Math.min(256, chain * 48))) >> 8;
      lx = mix(lx, left ? -cos(up) : cos(up), chain), ly = mix(ly, sin(up), chain);
    }
    // what an LED of it holds by how far out it is, in 256ths of the square of the way to the rim
    const steep = 256 + ((leaf * 70) >> 8), rs = Math.floor((r * 256) / steep), wide = Math.min(330, rs >> 2), soft = Math.floor(65536 / wide), thin = Math.floor(100000 / (wide + 60)), lit = (here * flare) >> 8;
    let end = 0;
    for (; end <= FAR; end++) {
      const e = ((256 - end) * rs) >> 9, c = ((e + ((wide * 5) >> 3)) * soft) >> 8;
      if (c <= 0) break;
      // a bright line at the rim, a darker one just inside it, and then the glow, which is how thick glass lit from its edge looks
      const k = end < 256 ? end : 256, shade = SOFT[clip(e < 620 ? 620 - e : e - 620, 0, 512) >> 1], g = (e * thin) >> 12, edge = SOFT[c < 256 ? c : 256];
      const b = (mix(BOWL[k], 70 + ((186 * k) >> 8), fill) * (90 + ((166 * shade) >> 8))) >> 8;
      UNDER[end] = 256 - ((((fill * edge) >> 8) * here) >> 8);
      T[end] = (edge * (((((body * b) >> 8) + ((wall * RIM[clip(g, 0, 255)]) >> 8)) * lit) >> 8)) >> 8;
    }
    const far = r + (((end - 256) * r) >> 9) + 256;
    disc(L, x, y, r, turn, lx, ly, square, leaf, tall, far + ((square * far * 106) >> 16), end, !(i & 1), fill > 0);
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
