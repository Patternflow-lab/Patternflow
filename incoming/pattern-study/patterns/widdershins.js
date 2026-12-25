// ===== Patternflow pattern =====
// Title:   Widdershins
// Family:  geometry
// Fabric:  spiral
// Idea:    Two whirlpools stand in one sheet of folded shells, rose, jade and orchid, and every arm that winds out of one winds into the other; they circle each other, and every ten seconds or so the whole sheet unwinds into a star and winds itself up the other way.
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
// Knob 4: Arms. How many there are, two at -1, five at 0 and fourteen at 1.
// Buttons: K1 tap lets the spring go: the sheet winds up tight, and swings through straight to the other hand and back before it is still.

const W = 64, H = 128;
const NX = 33, NY = 65, NODES = NX * NY; // the phase is worked out at every second LED and read between
const TICK = 16667; // microseconds, 60 ticks a second
const MOST = 8; // whirlpools
const MIDX = 504, MIDY = 1016; // the middle of the panel, 16ths of an LED
const CLOCKS = 12;
// how fast each clock runs, 2^32 to a turn
const RATE = [3300000, 1130000, 1710000, 2230000, 1370000, 3570000, 910000, 2470000, 2890000, 1930000, 1490000, 610000];
const PAINT = [
  [0x000000, 0x5a1838, 0xd8607c, 0xf8c0b0, 0xfff0e0],
  [0x000000, 0x0c3c34, 0x3c9c80, 0xa8e0c0, 0xf4fff0],
  [0x000000, 0x3c1840, 0x9c4c80, 0xe8a8c0, 0xffe8ec],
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
  const v = Math.max(0, i - 40);
  SHELL[i] = Math.min(255, (v * 128 + v * v) >> 8 >> 0);
}
// a pearl, by the square of how far an LED is from its middle: how far that is, and how high the pearl stands there
const AWAY = new Uint8Array(257), RISE = new Uint8Array(257);
for (let i = 0; i <= 256; i++) {
  AWAY[i] = root(i * 128 + 64);
  RISE[i] = root(Math.max(0, 14400 - i * 128) * 4);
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
    TH: new Int32Array(NODES), LN: new Int32Array(NODES), // the angle and the logarithm the whirlpools add up to at each node
    PART: new Uint8Array(1024), HUE: new Uint8Array(1024), // once round the phase: how far across its arm, and in which paint
    ph: new Uint32Array(CLOCKS), k: new Int32Array(4), px: new Int32Array(MOST), py: new Int32Array(MOST),
    n: 2, arms: 1280, turn: 0, run: 0, kick: 0, kv: 0, acc: 0,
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
  s.turn = (s.turn + 11500000) >>> 0;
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

// what every whirlpool adds at every node: the angle round it, and half the logarithm of its squared distance; the odd ones take away
function lay(s) {
  const { TH, LN, px, py } = s;
  TH.fill(0);
  LN.fill(0);
  for (let w = 0; w < s.n; w++) {
    for (let j = 0, n = 0; j < NY; j++) {
      const dy = j * 32 - py[w], ay = abs(dy);
      for (let i = 0; i < NX; i++, n++) {
        const dx = i * 32 - px[w], ax = abs(dx);
        let a = ax >= ay ? (ax ? ATAN[((ay << 10) / ax) | 0] : 0) : 16384 - ATAN[((ax << 10) / ay) | 0];
        if (dx < 0) a = 32768 - a;
        if (dy < 0) a = -a;
        const r = dx * dx + dy * dy + 64, e = 31 - Math.clz32(r), f = e > 16 ? r >> (e - 16) : r << (16 - e), m = (f >> 8) & 255;
        const l = (e * LOG[256] + LOG[m] + (((LOG[m + 1] - LOG[m]) * (f & 255)) >> 8)) >> 8;
        if (w & 1) TH[n] -= a, LN[n] -= l;
        else TH[n] += a, LN[n] += l;
      }
    }
  }
}

// Once round the phase, cut into arms. They swell and shrink a little, each in its own time, and one that is on its way in or out is a sliver.
function wrap(s) {
  const { PART, HUE, arms } = s, n = (arms + 255) >> 8, wide = [], a0 = s.ph[8] >>> 16;
  let all = 0;
  for (let j = 0; j < n; j++) {
    let w = 256 + ((sin(a0 + j * 25000) * 80) >> 14);
    if (j === n - 1) w = (w * (arms - j * 256)) >> 8;
    wide.push(w);
    all += w;
  }
  for (let j = 0, i = 0, sum = 0; j < n; j++) {
    const from = Math.floor((sum * 1024) / all);
    sum += wide[j];
    const to = Math.floor((sum * 1024) / all), by = to > from ? Math.floor(65280 / (to - from)) : 0;
    const hue = j === n - 1 && j % 3 === 0 ? 1 : j % 3;
    for (let p = by >> 1; i < to; i++, p += by) PART[i] = p >> 8, HUE[i] = hue;
  }
}

export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, a, b) => clip(Math.floor(v * 256), a, b) * 256;
  const want = [kn(kv[0], -256, 256), kn(kv[1], 0, 1024), kn(kv[2], -256, 256), kn(kv[3], -256, 256), 0];
  const k4 = want[3] >> 8, many = Math.max(0, want[0] >> 8);
  want[4] = Math.max(512, ((k4 < 0 ? 1280 + k4 * 3 : 1280 + k4 * 9) - many * 2 + 128) & -256);
  if (first) {
    for (let i = 0; i < 4; i++) s.k[i] = want[i];
    s.arms = want[4];
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.kv += s.kick + s.kv >= 0 ? 26000 : -26000;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s, want);
}

export function draw(display, params) {
  const s = params.st, { TH, LN, PART, HUE, ph } = s;
  const k1 = (s.k[0] + 128) >> 8, k2 = (s.k[1] + 128) >> 8, k3 = (s.k[2] + 128) >> 8;
  place(s, k1);
  lay(s);
  wrap(s);
  // how far the arms are wound, Q10: it swings from one hand to the other, and holds still only when wound tight
  const base = k2 < 512 ? (k2 * 1230) >> 9 : 1230 + (((k2 - 512) * 3400) >> 9), hold = clip(k2 - 512, 0, 512);
  let sway = clip(((sin((ph[1] >>> 16) + swing(s, 9, 6000)) * 3) >> 1), -16384, 16384);
  sway += (((14500 + swing(s, 9, 1800) - sway) * hold) >> 9);
  const wind = ((base * sway) >> 14) + (s.kick >> 6);
  // the lanes the arms straighten into, phase to an LED
  const lane = k1 < 0 ? -k1 : 0, la = 7000 + swing(s, 10, 5000), lx = (cos(la) * lane * 4) >> 14, ly = (sin(la) * lane * 4) >> 14;
  const turn = s.turn >>> 16;
  for (let j = 0, n = 0; j < NY; j++) for (let i = 0; i < NX; i++, n++) {
    const l = clip(LN[n], -200000, 200000);
    TH[n] += turn + (i * 2 - 32) * lx + (j * 2 - 64) * ly - ((l * wind) >> 10);
  }
  const wide = Math.floor(16777216 / s.arms), wire = k3 < 0 ? -k3 : 0, pearl = k3 > 0 ? k3 : 0;
  const beads = (s.arms * (1024 + (base >> 1))) >> 12, size = 180 - ((pearl * 62) >> 8), run = s.run >> 8;
  for (let j = 0; j < 64; j++) for (let i = 0, n = j * NX; i < 32; i++, n++) {
    const a = TH[n], dx = ((TH[n + 1] - a) << 16) >> 16, dy = ((TH[n + NX] - a) << 16) >> 16, dd = ((TH[n + NX + 1] - a) << 16) >> 16;
    const ax = abs(dx), ay = abs(dy), slope = ax > ay ? ax + ((3 * ay) >> 3) : ay + ((3 * ax) >> 3);
    const w = Math.min(4095, (wide * PER[slope >> 5]) >> 14); // how wide an arm is here, 16ths of an LED
    const lit = clip((w - 40) * 8, 0, 256); // down the whirlpool it goes dark
    if (!lit) continue;
    for (let q = 0; q < 4; q++) {
      const at = ((q === 0 ? a : q === 1 ? a + (dx >> 1) : q === 2 ? a + (dy >> 1) : a + ((dx + dy + dd) >> 2)) >> 6) & 1023;
      const f = PART[at], in_ = ((255 - f) * w) >> 8; // how far inside the lip
      let L = (SHELL[f] * clip(in_ + 8, 0, 16)) >> 4;
      if (wire) L += (((clip(in_ + 8, 0, 16) * clip(42 - in_, 0, 16)) - L) * wire) >> 8;
      else if (pearl) {
        const l0 = LN[n], l = q === 0 ? l0 : q === 1 ? (l0 + LN[n + 1]) >> 1 : q === 2 ? (l0 + LN[n + NX]) >> 1 : (l0 + LN[n + 1] + LN[n + NX] + LN[n + NX + 1]) >> 2;
        const u = ((((l >> 2) * beads) >> 14) + HUE[at] * 85 - run) & 255, v = f - 128, d = ((u - 128) * (u - 128) + v * v) >> 7;
        const cov = clip((((size - AWAY[d]) * w) >> 8) + 8, 0, 16), P = clip(((RISE[d] * 3) >> 2) + ((v * 3) >> 2), 24, 255);
        L = ((L + (((P - L) * pearl) >> 8)) * cov) >> 4;
      }
      const c = COL[HUE[at] * 64 + ((clip(L, 0, 255) * lit) >> 10)];
      if (c) display.setPixel(i * 2 + (q & 1), j * 2 + (q >> 1), c >> 16, (c >> 8) & 255, c & 255);
    }
  }
}
