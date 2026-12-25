// ===== Patternflow pattern =====
// Title:   Widdershins
// Family:  geometry
// Fabric:  spiral
// Idea:    Two whirlpools stand in one sheet of folded shells, rose, jade and orchid, and every arm that winds out of one winds into the other; they circle each other, and twice a minute the whole sheet unwinds into a star and winds itself up the other way.
// Author:  patternflow-lab
// Date:    2026-12-25
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 696; the phase of a product of poles and zeros in the complex plane, wound by its own logarithm, with one strip of shaded arms wrapped along it
// Round:   696
// ===============================
// @matrix 64x128
// @knobs Poles=-1..1, Wind=0..4, Cut=-1..1, Arms=-1..1
//
// Knob 1: Poles. How many whirlpools. At -1 they have left the panel and the arms are straight lanes; at 0 there are two; at 1 there are eight, each turning against its neighbours, and the arms close into stars between them.
// Knob 2: Wind. How tightly an arm is wound. At 0 it is not, and the arms are fans that meet in two points; at 2 they wind and unwind; at 4 they lie round the whirlpools in rings.
// Knob 3: Cut. What an arm is made of. At -1 only its lip is left, a bent wire on black; at 0 it is a whole shell; at 1 it is cut into pearls that shrink towards the whirlpools.
// Knob 4: Arms. How many there are, two at -1, six at 0 and fourteen at 1.
// Buttons: K1 tap lets the spring go: the sheet winds up tight, and swings through straight to the other hand and back before it is still.

const W = 64, H = 128;
const NX = 33, NY = 65, NODES = NX * NY; // the phase is worked out at every second LED and read between
const TICK = 16667; // microseconds, 60 ticks a second
const MOST = 8; // whirlpools
const MIDX = 504, MIDY = 1016; // the middle of the panel, 16ths of an LED
const CLOCKS = 12;
const SLOTS = 512;
// how fast each clock runs, 2^32 to a turn
const RATE = [2300000, 1130000, 1710000, 2230000, 1370000, 3570000, 910000, 2470000, 2890000, 1930000, 1490000, 610000];
const PAINT = [
  [0x000000, 0x5a1838, 0xd8607c, 0xf8c0b0, 0xfff0e0],
  [0x000000, 0x0c3c34, 0x3c9c80, 0xa8e0c0, 0xf4fff0],
  [0x000000, 0x40185c, 0xa858b8, 0xe8acdc, 0xfff0f8],
];

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const abs = (v) => (v < 0 ? -v : v);
const SIN = new Int32Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) {
  const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// the sine and cosine of an angle in 65536ths of a turn
const sin = (a) => {
  const i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
};
const cos = (a) => sin(a + 16384);
// the angle whose tangent is i / 1024, 65536ths of a turn, summed up slope by slope
const ATAN = new Int32Array(1025);
for (let i = 0, v = 2048; i <= 1024; i++) {
  ATAN[i] = v >> 12;
  v += Math.floor((41722 * 4194304) / (4194304 + (2 * i + 1) * (2 * i + 1)));
}
// half the logarithm of 1 + i / 256, Q8, in the unit that makes a turn of angle and a turn of logarithm the same length
const LOG = new Int32Array(257);
for (let i = 0; i < 256; i++) LOG[i + 1] = LOG[i] + Math.floor(2670177 / (513 + 2 * i));
const PER = new Int32Array(1440); // one over a slope
for (let i = 0; i < 1440; i++) PER[i] = Math.floor(524288 / (32 * i + 16));
// the root of n, bit by bit
const root = (n) => {
  let r = 0;
  for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= n) r += b;
  return r;
};
// an arm from its dark side to its lip
const SHELL = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  const v = Math.max(0, i - 80);
  SHELL[i] = Math.floor((v * (175 + v) * 255) / 61250);
}
// a pearl, by the square of how far an LED is from its middle: how far that is, and how high the pearl stands there
const AWAY = new Uint8Array(257), RISE = new Uint8Array(257);
for (let i = 0; i <= 256; i++) {
  AWAY[i] = root(i * 128 + 64);
  RISE[i] = (root(Math.max(0, 14400 - i * 128) * 4) * 3) >> 2;
}
const COL = new Int32Array(192);
for (let i = 0; i < 192; i++) {
  const P = PAINT[i >> 6], l = i & 63, k = Math.min(3, l >> 4), f = l - 16 * k;
  let c = 0, most = 0;
  for (let s = 16; s >= 0; s -= 8) {
    const a = (P[k] >> s) & 255, b = (P[k + 1] >> s) & 255, v = a + (((b - a) * f) >> 4);
    c |= v << s;
    if (v > most) most = v;
  }
  COL[i] = most < 20 ? 0 : c;
}

const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  const s = {
    TH: new Int16Array(NODES), LN: new Int32Array(NODES), // the angle and the logarithm the whirlpools add up to at each node
    // for each 512th of a turn of the phase: where its arm ends, how far across the arm it is, how light the arm is there, which paint, and what a pearl needs
    END: new Int32Array(SLOTS), ACROSS: new Uint8Array(SLOTS), LIGHT: new Uint8Array(SLOTS), HUE: new Uint8Array(SLOTS), ALONG: new Int32Array(SLOTS),
    ph: new Uint32Array(CLOCKS), k: new Int32Array(4), px: new Int32Array(MOST), py: new Int32Array(MOST),
    n: 2, arms: 1536, turn: 0, run: 0, kick: 0, kv: 0, acc: 0,
  };
  for (let i = 0; i < CLOCKS; i++) s.ph[i] = rnd32();
  s.turn = rnd32() >>> 0;
  s.ph[1] = 1073741824 + (s.ph[1] >>> 4) + (s.ph[1] & 1) * 2147483648; // it opens wound up, one way or the other
  return s;
}
const swing = (s, i, by) => (sin(s.ph[i] >>> 16) * by) >> 14;

function step(s, want) {
  const { ph, k } = s;
  for (let i = 0; i < CLOCKS; i++) ph[i] += RATE[i];
  for (let i = 0; i < 4; i++) k[i] += (want[i] - k[i]) >> 3;
  const arms = want[4];
  s.arms += (arms - s.arms) >> 3;
  if (abs(arms - s.arms) < 8) s.arms = arms;
  s.turn = (s.turn + 2600000) >>> 0;
  s.run = (s.run + 520) & 0xffffff;
  s.kv -= (s.kick >> 8) + (s.kv >> 5);
  s.kick += s.kv;
}

// Where the whirlpools stand. Two circle each other. Turned down, they part until both are out of sight. Turned up, three pairs
// more are born, each in one point, where its two undo each other, and all eight walk to their places.
function place(s, k1) {
  const { ph, px, py } = s, o = (ph[0] >>> 16) + swing(s, 2, 9000), far = k1 < 0 ? (((k1 * k1) >> 8) * 2900) >> 8 : 0;
  const rx = 272 + swing(s, 3, 70), ry = 560 + swing(s, 4, 170), mx = MIDX + swing(s, 5, 60), my = MIDY + swing(s, 6, 150);
  px[0] = mx + ((cos(o) * (rx + far)) >> 14);
  py[0] = my + ((sin(o) * (ry + far)) >> 14);
  px[1] = mx - ((cos(o) * (rx + ((far * 3) >> 2))) >> 14);
  py[1] = my - ((sin(o) * (ry + ((far * 3) >> 2))) >> 14);
  s.n = 2;
  if (k1 <= 0) return;
  const e = (k1 * k1 * (768 - 2 * k1)) >> 16;
  for (let r = 0, i = 2; r < 4; r++) {
    const y = MIDY - 768 + r * 512, left = r & 1 ? 1 : 0; // which of the row stands on the left
    for (let c = 0; c < 2; c++) {
      const g = r === 1 ? c : i++, a = (ph[7] >>> 16) + r * 14000 + c * 30000;
      const tx = MIDX + (c === left ? -256 : 256) + ((sin(a) * 64) >> 14), ty = y + ((cos(a) * 80) >> 14);
      const bx = r === 1 ? px[c] : MIDX, by = r === 1 ? py[c] : y;
      px[g] = bx + (((tx - bx) * e) >> 8);
      py[g] = by + (((ty - by) * e) >> 8);
    }
  }
  s.n = 8;
}

// What the row Y of nodes needs: the product of the arrows from a node to four whirlpools is a polynomial, so along a row it is known
// from its first five values, and each next one is four additions. The numbers are whole and stay under 2^47.
const RE = [0, 0, 0, 0, 0], IM = [0, 0, 0, 0, 0], RB = [0, 0, 0, 0, 0], IB = [0, 0, 0, 0, 0];
function lead(s, w0, Y, re, im) {
  for (let i = 0; i < 5; i++) {
    let x = 1, y = 0;
    for (let w = w0; w < MOST; w += 2) {
      const dx = i * 32 - s.px[w], dy = Y - s.py[w], t = x * dx - y * dy;
      y = x * dy + y * dx, x = t;
    }
    re[i] = x, im[i] = y;
  }
  for (let d = 1; d < 5; d++) for (let i = 4; i >= d; i--) re[i] -= re[i - 1], im[i] -= im[i - 1];
}
const next = (v) => {
  v[0] += v[1], v[1] += v[2], v[2] += v[3], v[3] += v[4];
};
const bits = (v) => (v >= 4294967296 ? 64 - Math.clz32(Math.floor(v / 4294967296)) : 32 - Math.clz32(v));

// The angle and the logarithm at every node. The arrows from the node back to the whirlpools are multiplied as complex numbers, the
// even ones into a and the odd ones into b, eight of them brought down to fourteen bits; the angle and the logarithm are those of a / b.
function lay(s) {
  const { TH, LN, px, py } = s, half = LOG[256], many = s.n > 2;
  for (let j = 0, n = 0; j < NY; j++) {
    const Y = j * 32;
    if (many) lead(s, 0, Y, RE, IM), lead(s, 1, Y, RB, IB);
    for (let i = 0; i < NX; i++, n++) {
      const X = i * 32;
      let ax = X - px[0], ay = Y - py[0], bx = X - px[1], by = Y - py[1], e = 0;
      if (many) {
        const c = bits(Math.max(1, Math.abs(RE[0]), Math.abs(IM[0]))) - 14, d = bits(Math.max(1, Math.abs(RB[0]), Math.abs(IB[0]))) - 14;
        ax = Math.floor(RE[0] * 2 ** -c), ay = Math.floor(IM[0] * 2 ** -c), bx = Math.floor(RB[0] * 2 ** -d), by = Math.floor(IB[0] * 2 ** -d), e = (c - d) * 2;
        next(RE), next(IM), next(RB), next(IB);
      }
      const x0 = ax * bx + ay * by, y0 = ay * bx - ax * by, z = Math.clz32(abs(x0) | abs(y0) | 1) - 2, x = (x0 << z) >> 9, y = (y0 << z) >> 9, u = abs(x), v = abs(y);
      let a = u >= v ? ATAN[((v << 10) / (u | 1)) | 0] : 16384 - ATAN[((u << 10) / v) | 0];
      if (x < 0) a = 32768 - a;
      if (y < 0) a = -a;
      const p = ax * ax + ay * ay + 1, q = bx * bx + by * by + 1, g = Math.clz32(p), h = Math.clz32(q);
      const f = (p << g) >>> 15, k = (q << h) >>> 15, m = (f >> 8) & 255, o = (k >> 8) & 255;
      TH[n] = a;
      LN[n] = ((e + h - g) * half + LOG[m] - LOG[o] + (((LOG[m + 1] - LOG[m]) * (f & 255) - (LOG[o + 1] - LOG[o]) * (k & 255)) >> 8)) >> 8;
    }
  }
}

// Once round the phase, cut into arms. They swell and shrink a little, each in its own time, and one that is on its way in or out is a sliver.
function wrap(s, wind) {
  const { END, ACROSS, LIGHT, HUE, ALONG, arms } = s, n = (arms + 255) >> 8, a0 = s.ph[8] >>> 16, run = s.run >> 8;
  const width = (j) => {
    const w = 256 + ((sin(a0 + j * 25000) * 80) >> 14);
    return j === n - 1 ? (w * (arms - j * 256)) >> 8 : w;
  };
  let all = 0, i = 0;
  for (let j = 0; j < n; j++) all += width(j);
  for (let j = 0, sum = 0, from = 0; j < n; j++) {
    sum += width(j);
    const to = Math.floor((sum * 65536) / all), inv = Math.floor(16777216 / Math.max(1, to - from)), hue = j === n - 1 && j % 3 === 0 ? 1 : j % 3;
    for (; i * 128 < to; i++) {
      const f = ((i * 128 - from) * inv) >> 16;
      END[i] = to, ACROSS[i] = f, LIGHT[i] = SHELL[f], HUE[i] = hue * 64, ALONG[i] = ((f * wind) >> 10) + j * 128 - run;
    }
    from = to;
  }
}

export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  const kn = (v, a, b) => clip(Math.floor(v * 256), a, b) * 256;
  const want = [kn(kv[0], -256, 256), kn(kv[1], 0, 1024), kn(kv[2], -256, 256), kn(kv[3], -256, 256), 0];
  const k4 = want[3] >> 8, many = Math.max(0, want[0] >> 8);
  want[4] = Math.max(512, ((k4 < 0 ? 1536 + k4 * 4 : 1536 + k4 * 8) - many + 128) & -256);
  if (first) {
    for (let i = 0; i < 4; i++) s.k[i] = want[i];
    s.arms = want[4];
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.kv = clip(s.kv + (s.kick + s.kv >= 0 ? 26000 : -26000), -52000, 52000);
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s, want);
}

export function draw(display, params) {
  const s = params.st, { TH, LN, END, ACROSS, LIGHT, HUE, ALONG, ph } = s;
  const k1 = (s.k[0] + 128) >> 8, k2 = (s.k[1] + 128) >> 8, k3 = (s.k[2] + 128) >> 8;
  place(s, k1);
  lay(s);
  // how far the arms are wound, Q10: it swings from one hand to the other, and holds still only when wound tight
  const base = k2 < 512 ? (k2 * 1230) >> 9 : 1230 + (((k2 - 512) * 2050) >> 9), hold = clip(k2 - 512, 0, 512);
  let sway = clip(((sin((ph[1] >>> 16) + swing(s, 9, 6000)) * 3) >> 1), -16384, 16384);
  sway += (((14500 + swing(s, 9, 1800) - sway) * hold) >> 9);
  const wind = clip(((base * sway) >> 14) + (s.kick >> 6), -9000, 9000);
  wrap(s, wind);
  // the lanes the arms straighten into, phase to an LED
  const lane = k1 < 0 ? -k1 : 0, la = 7000 + swing(s, 10, 5000), lx = (cos(la) * lane * 4) >> 14, ly = (sin(la) * lane * 4) >> 14;
  const turn = s.turn >>> 16;
  for (let j = 0, n = 0; j < NY; j++) for (let i = 0; i < NX; i++, n++)
    TH[n] += turn + (i * 2 - 32) * lx + (j * 2 - 64) * ly - ((clip(LN[n], -200000, 200000) * wind) >> 10);
  const wide = Math.floor(16777216 / s.arms), wire = k3 < 0 ? -k3 : 0, pearl = k3 > 0 ? k3 : 0, size = 180 - ((pearl * 72) >> 8);
  // how far along its arm a node is, 256 to a pearl
  const beads = (s.arms * (1024 + (Math.min(12000000, wind * wind) >> 10))) >> 12;
  if (pearl) for (let n = 0; n < NODES; n++) LN[n] = ((LN[n] >> 2) * beads) >> 12;
  for (let j = 0; j < 64; j++) for (let i = 0, n = j * NX; i < 32; i++, n++) {
    const a = TH[n], dx = ((TH[n + 1] - a) << 16) >> 16, dy = ((TH[n + NX] - a) << 16) >> 16, dd = ((TH[n + NX + 1] - a) << 16) >> 16;
    const ax = abs(dx), ay = abs(dy), slope = ax > ay ? ax + ((3 * ay) >> 3) : ay + ((3 * ax) >> 3);
    const per = PER[slope >> 5], w = Math.min(4095, (wide * per) >> 14); // how wide an arm is here, 16ths of an LED
    const lit = clip((w - 28) * 8, 0, 256); // down the whirlpool it goes dark
    if (!lit) continue;
    for (let q = 0; q < 4; q++) {
      const p = (q === 0 ? a : q === 1 ? a + (dx >> 1) : q === 2 ? a + (dy >> 1) : a + ((dx + dy + dd) >> 2)) & 65535, k = p >> 7;
      if (p >= END[k]) continue; // the first of the next arm's dark side
      const in_ = ((END[k] - p) * per) >> 14, edge = Math.min(16, in_ + 4); // how far inside its lip
      let L = (LIGHT[k] * edge) >> 4;
      if (wire) L += ((Math.max(clip(46 - in_, 0, 16) * edge, clip(150 - in_, 0, 112)) - L) * wire) >> 8;
      else if (pearl) {
        const l = q === 0 ? LN[n] : q === 1 ? (LN[n] + LN[n + 1]) >> 1 : q === 2 ? (LN[n] + LN[n + NX]) >> 1 : (LN[n] + LN[n + 1] + LN[n + NX] + LN[n + NX + 1]) >> 2;
        const u = ((l + ALONG[k]) & 255) - 128, f = ACROSS[k], d = (u * u + (f - 128) * (f - 128)) >> 7;
        const cov = clip((((size - AWAY[d]) * w) >> 8) + 8, 0, 16), P = clip(RISE[d] + ((f + u - 100) >> 1), 30, 255);
        L = ((L + (((P - L) * pearl) >> 8)) * cov) >> 4;
      }
      const c = COL[HUE[k] + ((Math.min(L, 255) * lit) >> 10)];
      if (c) display.setPixel(i * 2 + (q & 1), j * 2 + (q >> 1), c >> 16, (c >> 8) & 255, c & 255);
    }
  }
}
