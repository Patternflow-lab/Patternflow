// ===== Patternflow pattern =====
// Title:   After You
// Family:  light
// Fabric:  sheets
// Idea:    Sheets of plum-coloured light come up one after another, each in front of the last. A sheet is bright along its top edge and goes dark below it, until the next one covers the dark. They all rise from one place a little under the panel, so they are small and close together near the foot and wide by the time they leave at the top.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 708
// Round:   708
// ===============================
// @matrix 64x128
// @knobs Reach=-1..1, Sheets=0..4, Heart=-1..1, Cloth=-1..1
//
// Knob 1: Reach. How far an edge goes up and down. At -1 the edges lie nearly level, one long step of light over the next; at 0 they roll; at 1 they stand up in tall petals.
// Knob 2: Sheets. How many there are. At 0 three or four large ones; at 2 about nine; at 4 more than twenty.
// Knob 3: Heart. Where they come from. At -1 it is the middle of the panel, and they open round it like a rose; at 0 it is a little under the foot; at 1 it is so far down that they come up straight.
// Knob 4: Cloth. How much of a sheet holds light. At -1 only a thread along the edge; at 0 the edge and a glow under it; at 1 all of it, and the edge is a shadow.
// Buttons: K1 tap lets several sheets up at once; they rush past, brighter, and slow down again.

const W = 64, H = 128;
const TICK = 16667; // microseconds, 60 ticks a second
const MOST = 30, BINS = 256; // sheets on the panel at once, and places their edges are worked out at
const GAP = [2560, 1856, 1216, 800, 544]; // from one sheet to the next at the five whole settings of K2, in 64ths of an LED
const RISE = 1000; // how fast they come up, in 65536ths of an LED a tick, times 64
const HEART = [0, 9, 20, 32, 44, 55, 65, 74, 84, 98, 118, 146, 186, 246, 340, 480, 700]; // how far under the middle of the panel they come from, in LEDs, over the range of K3
const FAR = [0x000000, 0x120a20, 0x38205a, 0x6c4890, 0xb490c4, 0xf0e2f0];
const NEAR = [0x000000, 0x1e0a1a, 0x5a1c44, 0xa04870, 0xdc9cac, 0xfaeae4];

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
const root = (n) => Math.floor(Math.sqrt(n));
// the base-2 logarithm of 1 to 2, Q12, in 256 steps, by squaring
const LOG = new Int32Array(257);
for (let i = 0; i < 257; i++) {
  let v = 256 + i, l = 0; // Q8, doubled until it passes 2
  v *= 64; // Q14
  for (let b = 2048; b; b >>= 1) {
    v = Math.floor((v * v) / 16384);
    if (v >= 32768) v >>= 1, l += b;
  }
  LOG[i] = i === 256 ? 4096 : l;
}
const lg = (n) => {
  const k = 31 - Math.clz32(n), m = k >= 16 ? n >>> (k - 16) : n << (16 - k), i = (m >> 8) & 255;
  return k * 4096 + LOG[i] + (((LOG[i + 1] - LOG[i]) * (m & 255)) >> 8);
};
// the angle whose tangent is i/256, in 65536ths of a turn
const ATAN = new Int32Array(257);
for (let i = 0; i < 257; i++) ATAN[i] = (i * (2097152 + 2847 * (256 - i))) >> 16;
// which way (x, y) lies, in 65536ths of a turn from straight up, to the right
const way = (x, y) => {
  const a = x < 0 ? -x : x, b = y < 0 ? -y : y, big = a > b ? a : b;
  if (!big) return 0;
  const q = Math.floor(((a > b ? b : a) * 65536) / big), i = q >> 8, t = i > 255 ? ATAN[256] : ATAN[i] + (((ATAN[i + 1] - ATAN[i]) * (q & 255)) >> 8);
  const o = a > b ? 16384 - t : t, u = y < 0 ? 32768 - o : o;
  return x < 0 ? -u : u;
};
const PET = new Int32Array(257); // one petal from valley to valley, Q14, -1 to 1
for (let i = 0; i <= 256; i++) {
  const v = i < 128 ? i : 256 - i; // 0 at the valley, 128 at the tip
  const s = (v * (256 - v)) >> 6; // round at the tip, 0 to 256
  PET[i] = s * 128 - 16384;
}
const SHADES = 16, DEEP = 128;
const DYE = new Uint32Array(SHADES * DEEP);
for (let h = 0; h < SHADES; h++)
  for (let v = 0; v < DEEP; v++) {
    const p = v * 5, n = p >> 7, f = p & 127;
    let c = 0;
    for (let s = 16; s >= 0; s -= 8) {
      const a = mix((FAR[n] >> s) & 255, (NEAR[n] >> s) & 255, h * 17), b = mix((FAR[n + 1] >> s) & 255, (NEAR[n + 1] >> s) & 255, h * 17);
      c = c * 256 + a + (((b - a) * f) >> 7);
    }
    DYE[h * DEEP + v] = c;
  }

const rnd32 = () => Math.floor(Math.random() * 4294967296);
// what is a sheet's own, from its number
const own = (id, n) => {
  let r = (Math.imul(id, 0x9e3779b1) ^ Math.imul(n + 1, 0x85ebca6b)) >>> 0;
  r = Math.imul(r ^ (r >>> 15), 0x2c1b3c6d) >>> 0;
  r = Math.imul(r ^ (r >>> 13), 0x297a2d39) >>> 0;
  return (r ^ (r >>> 16)) & 65535;
};

function newState() {
  return {
    k: [0, 0, 0, 0], want: [0, 0, 0, 0], acc: 0, t: new Uint32Array(5), low: 0, id: 0, rush: 0, seen: -1,
    X: new Uint16Array(W * H), Y: new Int16Array(W * H), half: 32768, S: 46, near: 0, // where each LED lies: along the edges and up from the heart
    T: new Int16Array(MOST * (BINS + 1)), G: new Int32Array(MOST * 65), hue: new Int32Array(MOST), LOC: new Int32Array(320), LI: new Int32Array(257),
  };
}
const TURN = [2300000, 2900000, 1700000, 1300000, 900000]; // the slow angles, 2^32 to a turn: the two waves on an edge, the light along it, the sway of the petals, the breath of all of them
const gapOf = (k2) => {
  const at = Math.min(3, k2 >> 8);
  return mix(GAP[at], GAP[at + 1], k2 - at * 256);
};
function step(s) {
  for (let i = 0; i < 4; i++) s.k[i] += (s.want[i] - s.k[i]) >> 3;
  for (let i = 0; i < 5; i++) s.t[i] += TURN[i];
  s.rush -= s.rush >> 6;
  s.low += Math.floor((RISE * (256 + (s.rush >> 4)) * 4) / gapOf(s.k[1] >> 8)) >> 2;
  if (s.low >= 65536) s.low -= 65536, s.id = (s.id + 1) | 0;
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
    for (let i = 0; i < 5; i++) s.t[i] = rnd32();
    s.id = rnd32() & 0xffff;
    for (let i = 0; i < 4; i++) s.k[i] = s.want[i];
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.rush = 32768;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

// Where every LED lies when the heart is so far down: along an edge, and up. Only worked out again when K3 moves.
function chart(s, k3) {
  const { X, Y, LOC } = s, i = Math.min(15, (k3 + 256) >> 5), deep = HEART[i] * 16 + (((HEART[i + 1] - HEART[i]) * (k3 + 256 - i * 32)) >> 1); // Q4 LED
  const S = root(46 * 46 * 256 + deep * deep), ref = lg(30 * 30 * 256 + deep * deep), per = (S * 355) >> 8; // Q4 LED; Q12; and 64ths of an LED to one of the logarithm
  const half = deep > 66 * 16 ? way(33 * 16, deep - 1040) + 64 : 32768, bins = Math.floor((BINS * 65536) / (2 * half));
  for (let y = 0, p = 0; y < H; y++) {
    const dy = deep + 1016 - y * 16;
    for (let x = 0; x < W; x++, p++) {
      const dx = x * 16 - 504, l = lg(dx * dx + dy * dy + 40) - ref;
      Y[p] = clip((l * per) >> 12, -16000, 16000);
      X[p] = clip(((way(dx, dy) + half) * bins) >> 8, 0, BINS * 256 - 1);
    }
  }
  // how large an LED of height is on the panel there, Q8, by height in steps of one LED
  let at = 0;
  s.half = half, s.S = S, s.deep = deep;
  // the height is a logarithm, so this is its power: found by walking along it
  const e = Math.floor((root(30 * 30 * 256 + deep * deep) * 65536) / S); // Q16 at height 0
  const down = 65536 - Math.floor(1048576 / S), up = 65536 + Math.floor(1048576 / S);
  for (let j = 160, v = e; j < 320; j++) LOC[j] = clip(v >> 8, 4, 1024), v = Math.min(262144, Math.floor((v * up) / 65536));
  for (let j = 160, v = e; j >= 0; j--) LOC[j] = clip(v >> 8, 4, 1024), v = Math.floor((v * down) / 65536);
  s.near = at;
}

export function draw(display, params) {
  const s = params.st, { X, Y, T, G, LOC, LI, hue } = s, sl = (i) => s.t[i] >>> 16;
  const k1 = s.k[0] >> 8, k2 = s.k[1] >> 8, k3 = s.k[2] >> 8, k4 = s.k[3] >> 8;
  if (k3 !== s.seen) chart(s, k3), (s.seen = k3);
  const gap = gapOf(k2), gapLed = gap >> 6, deep = s.deep, half = s.half;
  // how many waves an edge has in a turn round the heart, Q8. Whole numbers while the heart is on the panel.
  const wide = Math.max(1024, deep), m0 = wide >> 2, m1 = (wide * 3) >> 2, m2 = (wide * 5) >> 2;
  const flat = clip(-k1, 0, 256), tall = clip(k1, 0, 256);
  const amp = mix(mix((gap * 160) >> 8, (gap * 20) >> 8, flat), (gap * 30) >> 8, tall), pet = (((gap * 230) >> 8) * tall) >> 8, stray = (gap * 60) >> 8;
  const most = ((amp * 290) >> 8) + pet + (stray >> 1) + 8;
  // the light by how far below the edge, in quarters of an LED
  const thread = clip(-k4, 0, 256), solid = clip(k4, 0, 256), fall = Math.max(6, (gapLed * 3) >> 1), fill = Math.max(5, gapLed);
  for (let i = 0; i <= 256; i++) {
    const q = Math.floor((i * 256) / (4 * fall)), z = Math.floor((i * 256) / (4 * fill));
    const soft = Math.floor(262144 / (256 + q + ((q * q) >> 8) + ((((q * q) >> 8) * q) >> 9))), body = 1024 - Math.floor((840 * 65536) / (65536 + z * 256 + ((z * z) << 0)));
    const line = i < 4 ? 1000 : clip(1000 - (i - 4) * 250, 0, 1000);
    LI[i] = mix(mix(soft, line, thread), body, solid);
  }
  // the lowest place on the panel, and the first sheet that can show there
  const floor = clip(Y[(H - 1) * W + 31], -9984, 9984), low = deep < 1100 ? -9600 : Math.min(Y[(H - 1) * W], floor);
  const under = Math.floor((low - most) / gap) - 1, base = under * gap + ((s.low * gap) >> 16);
  for (let j = 0; j < MOST; j++) {
    const id = (s.id - under - j) | 0, a1 = own(id, 0), a2 = own(id, 1), a3 = own(id, 2), side = (id & 1) * 32768 + ((own(id, 3) - 32768) >> 3);
    const top = base + j * gap + (((own(id, 4) - 32768) * stray) >> 16), o = j * (BINS + 1);
    for (let b = 0; b <= BINS; b++) {
      const an = ((b * half) >> 7) - half;
      let h = (sin(((an * m1) >> 8) + a1 + sl(0)) * 190 + sin(((an * m2) >> 8) + a2 - sl(1)) * 100) >> 8;
      h = (h * amp) >> 14;
      if (pet) h += (PET[((((an * m1) >> 8) + side + (sin(sl(3) + a3) >> 2)) >> 8) & 255] * pet) >> 14;
      T[o + b] = top + h;
    }
    const lit = 150 + (own(id, 5) >> 9);
    for (let b = 0; b <= 64; b++) {
      const an = ((b * half) >> 5) - half;
      G[j * 65 + b] = (lit * (190 + (sin(((an * m0) >> 8) + a3 + sl(2)) >> 8))) >> 8;
    }
    // warm near the heart, cool far from it
    hue[j] = clip(128 - (top >> 5) + ((own(id, 6) - 32768) >> 9), 0, 255) >> 4;
  }
  const per = Math.floor(16777216 / gap), bright = 256 + (s.rush >> 8);
  for (let y = 0, p = 0; y < H; y++)
    for (let x = 0; x < W; x++, p++) {
      const h = Y[p], u = X[p], b = u >> 8, f = u & 255, loc = LOC[clip((h >> 6) + 160, 0, 319)];
      let j = clip((((h - most - base) >> 2) * per) >> 22, 0, MOST - 1), open = 256, R = 0, V = 0, B = 0;
      for (; j < MOST; j++) {
        const o = j * (BINS + 1) + b, e = T[o] + (((T[o + 1] - T[o]) * f) >> 8) - h;
        if (e <= 0) continue;
        const d = (e * loc) >> 8, c = d < 64 ? d * 4 : 256, l = (LI[Math.min(256, d >> 4)] * G[j * 65 + (b >> 2)] * 1) >> 8;
        const w = DYE[hue[j] * DEEP + Math.min(DEEP - 1, (((l * bright) >> 8) * 36) >> 8)], part = (open * c) >> 8;
        R += (w >> 16) * part, V += ((w >> 8) & 255) * part, B += (w & 255) * part;
        open -= part;
        if (open < 8) break;
      }
      R >>= 8, V >>= 8, B >>= 8;
      if (R > 7 || V > 7 || B > 7) display.setPixel(x, y, R, V, B);
    }
}
