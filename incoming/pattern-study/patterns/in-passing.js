// ===== Patternflow pattern =====
// Title:   In Passing
// Family:  glass
// Fabric:  limbs
// Idea:    Round glasses hang in the dark, one large one and a few small ones about it, and each is lit from one side only, so all that shows of it is a crescent that fades into nothing. The gold ones take the light from one side and the jade ones from the other. They go past in front of each other at their own pace, and where two rims cross the light adds up to a pale leaf.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 707
// Round:   707
// ===============================
// @matrix 64x128
// @knobs Edge=-1..1, Company=0..4, Order=-1..1, Depth=-1..1
//
// Knob 1: Edge. What each glass is cut to. At 0 a circle; at -1 a square pane, all of them turned the same way; at 1 a pointed leaf, and the leaves come together round one stem.
// Knob 2: Company. How many there are. At 0 two, a large gold one and a jade one; at 2 six; at 4 twenty-two small ones that gather in strings and clusters.
// Knob 3: Order. How they hang. At 0 each goes its own way; at -1 they lie one inside the next and slide to one side like the ribs of a shell; at 1 they climb in two columns, gold on one side and jade on the other, overlapping like scales.
// Knob 4: Depth. How much of a glass the light fills. At 0 a crescent; at -1 a hairline all the way round; at 1 the whole disc, so that the crossings turn to clear lenses.
// Buttons: K1 tap sends the light once round every rim.

const W = 64, H = 128;
const TICK = 16667; // microseconds, 60 ticks a second
const MOST = 24; // discs
const ROUND = 4672; // where the light a tap sends round has come to rest on the last disc
const FAR = 384; // the light of a disc is known out to here, 256 is its rim
const MANY = [512, 1000, 1792, 3000, 5632]; // how many, at the five whole settings of K2, Q8
const SIZE = [272, 264, 256, 186, 122]; // and how large they are then, Q8
const WIDE = [46, 27, 18, 36, 12, 21, 28, 15, 34, 19, 24, 14, 30, 18, 22, 13, 27, 20, 16, 31, 23, 14, 26, 19]; // half widths, LEDs
const BLUR = [290, 290, 280, 500, 280, 350, 300, 300, 600, 300, 300, 400, 330, 300, 500, 280, 330, 400, 300, 500, 330, 300, 400, 330]; // how soft each edge is, Q8 LED
const LIT = [310, 280, 240, 200, 256, 230, 230, 256, 200, 240, 256, 220, 230, 256, 200, 256, 230, 220, 256, 190, 240, 256, 220, 240]; // how strong each is, Q8
const OUT = [0, 230, 250, 300, 170, 290, 200, 320, 260, 180, 330, 240, 290, 210, 340, 270, 190, 310, 230, 350, 260, 300, 220, 330]; // how far each stands from the first one, Q8
const GO = [600000, 2300000, -2900000, 1700000, 3400000, -1900000, 2400000, -3200000]; // how fast it goes round it, 2^32ths of a turn a tick
// and the slow angles: the first disc's drift, the lamp, the shell's curl, the turn of the panes and leaves, the columns' climb
const SLOW = [2010000, 2470000, 2230000, 1510000, 970000, 2600000, 2190000, 3170000];
const PLACE = [203, 49, 187, 79, 144, 246, 251, 213, 17, 103, 193, 30, 142, 231, 80, 169, 11, 118, 206, 52, 143, 252, 92, 181]; // where each is when it starts, 256ths of a turn, give or take
const STAND = [21, 117, 195, 122, 125, 114, 163, 109];
const WARM = [0x000000, 0x281e0f, 0x745a32, 0xd0b474, 0xf6ecc6];
const COOL = [0x000000, 0x0a241c, 0x245a48, 0x68b290, 0xd2f0e0];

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
const LW = dye(WARM), LC = dye(COOL);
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
  const ct = cos(turn), st = sin(turn), bow = leaf * 10, du = (ct * per) >> 10, dv = (-st * per) >> 10;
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
  const fill = SOFT[clip(k4, 0, 256)], hair = SOFT[clip(-k4, 0, 256)];
  const many = Math.min(MOST * 256, some + ((some * chain) >> 8) + (((some < 1480 ? some >> 1 : 740 - (((some - 1480) * 154) >> 8)) * nest) >> 8));
  // how the light falls off from the lit side round to the other
  for (let i = 0; i < 512; i++) {
    const j = clip(i - 128, 0, 256), v = (j * (90 + ((j * 166) >> 8))) >> 8;
    SIDE[i] = mix(mix(mix(3 + ((v * 253) >> 8), 90 + ((v * 166) >> 8), square > leaf ? square : leaf), 70 + ((j * 186) >> 8), fill), 40 + ((v * 216) >> 8), hair);
  }
  L.fill(0);
  const lamp = (s.slow[2] >>> 16) + ((sin(sl(6)) * 3) >> 2);
  // the first disc, which the others go round
  const cx = 8064 + ((sin(sl(0)) * 13) >> 6), cy = 16256 + ((sin(sl(1)) * 22) >> 6);
  // one inside the next they all lie on each other, so there each holds less
  const deep = 256 + ((nest * (clip((many - 2220) >> 2, 0, 512) + fill * 2)) >> 8);
  const body = mix(mix(mix(Math.floor(61440 / deep), Math.floor(53760 / deep), fill), 150, chain), 0, hair), wall = mix(mix(360, 90, fill), 235, hair);
  for (let i = 0; i < MOST && i * 256 < many; i++) {
    let here = (Math.min(256, many - i * 256) * mix(LIT[i], 256, nest > chain ? nest : chain)) >> 8, off = (OUT[i] * (232 + ((size * 24) >> 8))) >> 8;
    const th = s.ph[i] >>> 16, spin = s.run < ROUND ? SOFT[clip((s.run >> 3) - i * 14, 0, 256)] << 8 : 0;
    let r = WIDE[i] * size + ((WIDE[i] * sin((th * 2 + i * 9000) & 65535)) >> 9), blur = BLUR[i], turn = sl(4);
    let x = cx + ((((cos(th) * 27) >> 6) * off) >> 8), y = cy + ((((sin(th) * 47) >> 6) * off) >> 8);
    if (leaf) {
      // the leaves stand round one stem, and close up into one bud where they hang inside each other
      turn += (turned(i * 25033) * (256 - nest)) >> 8;
      r += (r * leaf * 70) >> 16;
      x = mix(x, 8064 + ((sin(sl(0)) * 6) >> 6) + ((cos(turn) * r) >> 14), leaf), y = mix(y, 16256 + ((sin(sl(1)) * 12) >> 6) + ((sin(turn) * r) >> 14), leaf);
    }
    // which way its lit side looks; where a knob is half way it is the mean of two ways, and shorter
    const a = lamp + ((i & 1) << 15) + ((sin((th + i * 5000) & 65535) * 5) >> 3) + spin;
    let lx = cos(a), ly = sin(a);
    if (nest) {
      const u = Math.floor((i * 65536) / many), rr = mix(13824, 1280, u), way = sl(7) + ((u * (sin(sl(3)) + 4096)) >> 8), o = ((13824 - rr) * 210) >> 8;
      x = mix(x, 8064 + ((sin(sl(0)) * 5) >> 6) + ((mix(cos(way), cos(sl(4)), leaf) * o) >> 14), nest);
      y = mix(y, 16256 + ((sin(sl(1)) * 14) >> 6) + ((((mix(sin(way), sin(sl(4)), leaf) * o) >> 14) * 5) >> 2), nest);
      r = mix(r, rr, nest), blur = mix(blur, 330, nest);
      lx = mix(lx, -mix(cos(way + spin), cos(sl(4) + spin), leaf), nest), ly = mix(ly, -mix(sin(way + spin), sin(sl(4) + spin), leaf), nest);
    }
    if (chain) {
      const R = mix(5376, 3840, clip((some - 1280) >> 3, 0, 256)), span = 32768 + 2 * R, up = 49152 + ((sin(sl(3)) * 3) >> 2) + spin;
      const yy = ((Math.floor((i * 256 * span) / many) + (((s.slow[5] >>> 17) * span) >> 15)) % span) - R;
      x = mix(x, 8064 + (i & 1 ? -2900 : 2900) + ((sin(((yy >> 1) + sl(4)) & 65535) * 6) >> 6), chain), y = mix(y, yy, chain);
      r = mix(r, R, chain), blur = mix(blur, 330, chain);
      // one that leaves at the top comes back at the bottom, and is dark while it does
      here = (here * mix(256, clip(Math.min(yy + R, 32768 + R - yy) >> 3, 0, 256), Math.min(256, chain * 8))) >> 8;
      lx = mix(lx, cos(up), chain), ly = mix(ly, sin(up), chain);
    }
    if (square) r -= (r * square * 30) >> 16;
    // what an LED of it holds by how far out it is, in 256ths of the square of the way to the rim
    const steep = 256 + ((leaf * 160) >> 8), rs = Math.floor((r * 256) / steep), wide = Math.min(blur, rs >> 2), soft = Math.floor(65536 / wide), thin = Math.floor(100000 / (wide + 60));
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
      const o = l < 4096 ? 0 : 2, t = TONE[o ? 1023 : l >> 2], g = Math.min(256, ((n >> o) * PART[Math.min(1023, l >> (2 + o))]) >> 10), A = LC[t], B = LW[t];
      display.setPixel(x, y, mix(A >> 16, B >> 16, g), mix((A >> 8) & 255, (B >> 8) & 255, g), mix(A & 255, B & 255, g));
    }
}
