// ===== Patternflow pattern =====
// Title:   Single File
// Family:  singlefile
// Idea:    A line of dancers seen from the front is one dancer, because the first hides all the others; then every one of them moves a beat after the one ahead, and the one opens into a flower of arms, and when they have all caught up there is only one of them again.
// Author:  patternflow-lab
// Date:    2026-12-23
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 673
// Round:   673
// ===============================
// @matrix 64x128
// @knobs Dance=-1..1, Line=0..4, Late=-1..1, Stand=-1..1
//
// Knob 1: Dance. What the first one does and the rest copy: held poses with square elbows and a straight skirt at -1, long soft arms at 0, arms that go right round like a mill over a skirt that stands out at 1.
// Knob 2: Line. How many stand in the line: one alone at 0, five more behind her with every two steps, and eleven at 4.
// Knob 3: Late. How long each waits before she copies the one ahead: next to nothing at -1, so all the arms are one thick wing, and over half a second at 1, so that the last is still on the dance before.
// Knob 4: Stand. Where the others are: one step up behind each other at -1, so the line is a tower, right behind her at 0, and out to the left and right by turns at 1.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const MOST = 11; // dancers
const GOWN = 8 * 32; // shades of a skirt, in 8 steps from cloth to hem
const HL = 512, CH = 10; // ticks the line remembers, and numbers to a tick
const UP = 0, FORE = 1, HAND = 2, SWAY = 6, SKIRT = 7, SPIN = 8, PEEK = 9; // what they are; 3, 4 and 5 are the other arm
const LEAN = 180; // how long they lean out to see, ticks
const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const i16 = (v) => (v << 16) >> 16;
function isqrt(v) {
  let r = 0;
  for (let b = 1 << 15; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return r;
}
const SIN = new Int32Array(1024); // Bhaskara's sine, 1024 to the turn, Q14
for (let a = 0; a < 1024; a++) {
  const p = a & 511, q = p * (512 - p), v = tdiv(65536 * q, 327680 - q);
  SIN[a] = a < 512 ? v : -v;
}
const sin = (a) => SIN[(a >> 6) & 1023], cos = (a) => SIN[((a >> 6) + 256) & 1023]; // 65536 to the turn
const FAR = new Int32Array(1024); // how far off the middle, 256 at the rim, by the square of it
for (let i = 0; i < 1024; i++) FAR[i] = isqrt(i * 256);
const FACE = new Int32Array(1024); // and how light a round thing is there
for (let i = 0; i < 1024; i++) FACE[i] = i < 256 ? 9 + tdiv(isqrt(65536 - i * i) * 30, 256) : 9;
// across a dress, 64 for its left edge and 192 for its right: which way its pleats face, how light it is and how far its hem hangs
const PLEAT = new Int32Array(257), BODY = new Int32Array(257), HANG = new Int32Array(257);
for (let i = 0, a = 0; i <= 128; i++) {
  while (a < 512 && SIN[(a + 256) & 1023] > (64 - i) * 256) a++; // the angle there, 1024 to the turn
  PLEAT[64 + i] = (a * 8) & 1023;
  BODY[64 + i] = 16 + ((SIN[a & 1023] * 34) >> 14) - (i >> 3);
  HANG[64 + i] = (isqrt(65536 - Math.min((i - 64) * (i - 64), 4095) * 16) >> 1) * 5;
}
for (const T of [PLEAT, BODY, HANG]) T.fill(T[64], 0, 64), T.fill(T[192], 193); // its rim, half an LED more
const WAIST = 15 * 256, WIDES = 1536;
const WIDE = new Int32Array(WIDES); // how wide a dress is, by eighths of an LED down from the shoulders and four LEDs above them
for (let i = 0; i < WIDES; i++) {
  const v = i * 32 - 1024, d = (v - WAIST) >> 4;
  WIDE[i] = v < 0 ? 1380 + ((v * 3) >> 1) - ((v * v) >> 11) : v < WAIST ? 1380 - tdiv(v * 560, WAIST) : 820 + ((d * 64) >> 4) + tdiv(d * d, 1000);
}
const PER = new Int32Array(512), PER2 = new Int32Array(512); // one over how thick a limb is, Q16, and over the square of it, Q28, by fours
for (let i = 0; i < 512; i++) (PER[i] = tdiv(65536, i * 4 + 2)), (PER2[i] = i < 16 ? 65535 : tdiv(268435456, (i * 4 + 2) * (i * 4 + 2)));
const RAD = new Uint8Array(N); // how far an LED is from the middle of the light behind them
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) RAD[y * W + x] = Math.min(isqrt((x * 2 - 63) * (x * 2 - 63) + (y * 2 - 100) * (y * 2 - 100)), 255); // half LEDs
const deg = (d) => tdiv(d * 65536, 360);
// poses: upper arm, forearm and hand, degrees up from level. Soft, and the same thing said square
const SOFT = [[-58, -34, 8], [54, 96, 128], [2, 66, 104], [26, 4, 44], [62, 58, 44], [-36, 24, 70], [22, -42, -80], [82, 84, 88], [-74, -60, -20], [40, 78, 20]];
const SQUARE = [[-45, 45, 45], [45, 135, 180], [0, 90, 90], [0, 0, 90], [90, 90, 0], [0, -90, -90], [45, -45, 0], [90, 90, 180], [-90, 0, 0], [0, 90, 0]];
const POSES = SOFT.length;
// what they wear, from the first of the line to the last, and the light behind them
const RAMPS = [
  [255, 196, 44, 255, 104, 16, 240, 30, 56, 196, 20, 140, 96, 40, 235],
  [120, 250, 220, 0, 176, 232, 40, 84, 250, 130, 40, 230, 226, 30, 150],
  [255, 70, 40, 255, 140, 16, 255, 220, 50, 70, 200, 100, 0, 140, 190],
  [255, 236, 205, 255, 130, 150, 236, 34, 96, 160, 16, 110, 90, 24, 170],
  [60, 110, 255, 0, 200, 230, 120, 240, 160, 250, 220, 50, 255, 110, 20],
  [226, 240, 60, 70, 210, 60, 0, 170, 150, 10, 96, 220, 90, 40, 210],
  [255, 40, 150, 170, 40, 230, 50, 80, 250, 0, 190, 235, 120, 245, 190],
  [20, 220, 110, 230, 230, 50, 255, 140, 16, 240, 40, 50, 150, 16, 100],
  [226, 170, 255, 255, 80, 200, 255, 76, 70, 255, 164, 20, 240, 226, 70],
  [255, 130, 20, 255, 80, 100, 230, 30, 160, 130, 40, 230, 30, 100, 250],
  [215, 235, 255, 70, 180, 255, 40, 90, 250, 110, 40, 235, 200, 30, 170],
  [150, 70, 255, 220, 40, 190, 250, 50, 60, 255, 140, 20, 255, 220, 70],
];
const BACK = [ // the disc of light behind them, and what is round it
  [10, 40, 170, 44, 0, 70],
  [150, 8, 60, 10, 16, 84],
  [0, 116, 74, 0, 26, 74],
  [116, 20, 160, 0, 52, 66],
  [168, 60, 0, 60, 4, 44],
  [0, 104, 136, 34, 6, 84],
  [96, 0, 90, 84, 26, 0],
  [14, 24, 120, 104, 6, 30],
  [124, 88, 0, 0, 44, 52],
  [0, 112, 104, 84, 0, 40],
  [140, 0, 40, 0, 56, 34],
  [58, 20, 160, 0, 56, 104],
];
const BEHIND = [0, 10, 3, 1, 6, 4, 9, 8, 7, 5, 1, 11, 10, 8, 2, 6, 3, 10, 5, 2, 8, 0, 7, 11, 1, 7, 9, 11, 2, 5, 3, 5, 9, 4, 10, 11]; // three of those go with each, and none that goes with another set as like it
const SKIN = [255, 214, 176], GOLD = [255, 206, 70];

const rnd32 = () => Math.floor(Math.random() * 4294967296);
function rnd(s, m) {
  let r = s.rs;
  r ^= r << 13;
  r ^= r >>> 17;
  r ^= r << 5;
  s.rs = r >>> 0;
  return (s.rs >>> 16) % m;
}
const ease = (t) => (((t * t) >> 8) * (768 - 2 * t)) >> 8; // 0 to 256
// the next pose, and whether the other arm does the same
function nextKey(s) {
  s.kt = 0;
  const q = Math.max(-s.k1, 0), soft = 256 - q;
  s.kl = ((78 + rnd(s, 46)) * soft + (34 + rnd(s, 3) * 17) * q) >> 8;
  let p = rnd(s, POSES);
  const T = q > 128 ? SQUARE : SOFT, far = (a) => iabs(T[a][0] - T[s.pose][0]) * 2 + iabs(T[a][1] - T[s.pose][1]);
  for (let k = 0; k < POSES && far(p) < 150; k++) p = (p + 1) % POSES; // a long way from this one, so that the copies fan out
  s.pose = p;
  if (--s.same < 0) {
    s.pair = rnd(s, 5) < 3 ? 0 : 1 + rnd(s, 2);
    s.same = 2 + rnd(s, 4);
  }
  const other = s.pair === 0 ? p : s.pair === 1 ? (p + 3) % POSES : s.last;
  s.last = p;
  for (let j = 0; j < 3; j++) {
    s.from[j] = s.now[j];
    s.from[j + 3] = s.now[j + 3];
    s.to[j] = deg(tdiv(SOFT[p][j] * soft + SQUARE[p][j] * q, 256));
    s.to[j + 3] = deg(tdiv(SOFT[other][j] * soft + SQUARE[other][j] * q, 256));
  }
}
// one tick of the first dancer's dance, written down for the others
function dance(s) {
  const q = Math.max(-s.k1, 0), w = Math.max(s.k1, 0);
  if (s.kt >= s.kl) nextKey(s);
  s.kt++;
  const run = Math.max(tdiv(s.kl * (256 - ((q * 150) >> 8)), 256), 1), e = ease(Math.min(tdiv(s.kt * 256, run), 256));
  for (let j = 0; j < 6; j++) s.now[j] = s.from[j] + tdiv((s.to[j] - s.from[j]) * e, 256);
  // the mill: what is left of the pose rides on arms that go round
  if (w > 0) s.mill = (s.mill + ((w * 520) >> 8)) & 65535;
  else if (s.mill) s.mill = s.mill < 32768 ? Math.max(s.mill - 500, 0) : (s.mill + Math.min(500, 65536 - s.mill)) & 65535;
  const h = s.t & (HL - 1), A = s.hist, o = h * CH, keep = 256 - ((w * 220) >> 8);
  for (let a = 0; a < 2; a++) {
    // the forearm follows the upper arm and the hand the forearm, each a little behind
    const j = a * 3, lag = 40 + ((q * 160) >> 8), up = (s.now[j] * keep) >> 8, fore = (s.now[j + 1] * keep) >> 8, hand = (s.now[j + 2] * keep) >> 8;
    s.arm[j] += ((up - s.arm[j]) * (90 + (q >> 1))) >> 8;
    s.arm[j + 1] += ((fore - s.arm[j + 1]) * lag) >> 8;
    s.arm[j + 2] += ((hand - s.arm[j + 2]) * (lag - 12)) >> 8;
    const m = s.mill;
    A[o + j] = i16(s.arm[j] + m);
    A[o + j + 1] = i16(s.arm[j + 1] + m - ((w * 2600) >> 8));
    A[o + j + 2] = i16(s.arm[j + 2] + m - ((w * 6000) >> 8));
  }
  const sway = (sin(s.t * 291) * 5 + sin(s.t * 177 + 9000) * 4) >> 6; // 256ths of an LED
  A[o + SWAY] = sway >> 1;
  s.sk += ((sway * 5 - s.sk) * 9) >> 8;
  A[o + SKIRT] = s.sk;
  s.sp = (s.sp + ((sin(s.t * 61) * 5 + sin(s.t * 143) * 3) >> 9) + ((w * 90) >> 8)) & 65535;
  A[o + SPIN] = i16(s.sp);
  A[o + PEEK] = ease(clip(Math.min(s.peek * 5, (LEAN - s.peek) * 5), 0, 256));
  if (s.peek > 0) s.peek--;
}
// what they wear next: nothing they wore in the last eight scenes, and when it does come again, before another light
function nextRamp(s) {
  let k = rnd(s, 12);
  s.scene++;
  while (s.worn[k] && s.scene - s.worn[k] <= 8) k = (k + 5) % 12;
  s.worn[k] = s.scene; // when each set was last worn
  return k * 3 + ((k + s.times[k]++) % 3);
}
// together, apart and together again
function cue(s) {
  s.q++;
  if (s.q < 50) s.late = 256 - ease(tdiv(s.q * 256, 50)); // they catch up
  else if (s.q < 50 + s.alone) {
    s.late = 0;
    if (s.q === 60) {
      s.p0 = s.p1;
      s.p1 = nextRamp(s);
      s.dye = 0;
      s.z0 = s.zoom; // and we see them from nearer or from further off
      s.x0 = s.shift;
      s.z1 = 184 + ((s.z0 - 184 + 34 + rnd(s, 46)) % 104);
      s.x1 = (rnd(s, 11) - 5) * 256;
      s.g0 = s.ring; // with a small light behind them or a big one
      s.size = (s.size + 1 + rnd(s, 3)) % 5;
      s.g1 = (20 + s.size * 6) * 256;
    }
  } else s.late = ease(Math.min(tdiv((s.q - 50 - s.alone) * 256, 90), 256));
  if (s.q >= 60 && s.q <= 160) {
    const e = ease(tdiv((s.q - 60) * 256, 100));
    s.zoom = s.z0 + (((s.z1 - s.z0) * e) >> 8);
    s.shift = s.x0 + (((s.x1 - s.x0) * e) >> 8);
    s.ring = s.g0 + (((s.g1 - s.g0) * e) >> 8);
  }
  if (s.dye < 256) s.dye = Math.min(s.dye + 4, 256);
  if (s.q === s.look) s.peek = LEAN;
  if (s.q < s.end) return;
  s.q = 0;
  s.alone = 50 + rnd(s, 40);
  s.end = 640 + rnd(s, 420);
  s.look = rnd(s, 2) ? 330 + rnd(s, 160) : 0;
}
function tick(s) {
  cue(s);
  dance(s);
  s.t = (s.t + 1) >>> 0;
}
function newState() {
  return { rs: 1, t: 0, acc: 0, init: false, k1: 0, n: 6, k3: 0, k4: 0, kt: 0, kl: 0, pose: 0, pair: 0, same: 3, last: 0, now: new Int32Array(6), from: new Int32Array(6), to: new Int32Array(6), arm: new Int32Array(6), mill: 0, sk: 0, sp: 0, peek: 0, q: 160, alone: 60, end: 700, look: 0, late: 256, p0: 0, p1: 0, scene: 0, worn: new Int32Array(12), times: new Int32Array(12), z0: 240, z1: 240, zoom: 240, x0: 0, x1: 0, shift: 0, size: 1, g0: 26 * 256, g1: 26 * 256, ring: 26 * 256, lx: 0, ly: 0, dye: 256, back: null, hist: new Int16Array(HL * CH), P: new Int32Array(CH), px: new Uint32Array(N), free: new Uint8Array(N), glow: new Uint32Array(256), cloth: new Uint32Array(MOST * 64), gown: new Uint32Array(MOST * GOWN), skin: new Uint32Array(MOST * 64), gold: new Uint32Array(MOST * 64), dark: new Uint32Array(64).fill(0x380c24), lips: new Uint32Array(64).fill(0xdc1e32) };
}
export function setup() {}
export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v) => clip(Math.floor(v * 256), -256, 256);
  s.k1 = kn(kv[0]);
  s.n = clip(Math.floor(kv[1] * 2.5 + 1.5), 1, MOST);
  s.k3 = kn(kv[2]);
  s.k4 = kn(kv[3]);
  if (!s.init) {
    s.init = true;
    s.rs = rnd32() || 1;
    s.t = rnd(s, 65536);
    s.p0 = s.p1 = nextRamp(s);
    s.end = 560 + rnd(s, 200);
    nextKey(s);
    for (let i = 0; i < HL; i++) dance(s), (s.t = (s.t + 1) >>> 0);
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

const rgb = (r, g, b) => (r << 16) | (g << 8) | b;
function mix(a, b, k) {
  const z = 256 - k;
  return ((((a & 0xff00ff) * z + (b & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((a & 0xff00) * z + (b & 0xff00) * k) >>> 8) & 0xff00);
}
// 64 steps of one colour from its shade to its shine
function shades(L, o, c, back) {
  for (let i = 0; i < 64; i++) {
    const k = Math.min(i * 6, 256), hi = Math.max(i - 46, 0) * 9, sh = Math.max(20 - i, 0) * 5; // the darkest of it takes the colour of the light behind
    const f = (j) => clip(((c[j] * k) >> 8) + (((255 - c[j]) * hi) >> 8) + ((back[j] * sh) >> 8), 0, 255);
    L[o + i] = rgb(f(0), f(1), f(2));
  }
}
const half = new Uint32Array(64);
// everybody's colours
function dye(s) {
  // the light changes first, and then the new colour soaks up from her hem
  const lit = ease(Math.min(s.dye * 2, 256)), low = ease(clip(s.dye * 2 - 64, 0, 256)), up = ease(clip(s.dye * 2 - 256, 0, 256));
  const B0 = BACK[BEHIND[s.p0]], B1 = BACK[BEHIND[s.p1]], R0 = RAMPS[tdiv(s.p0, 3)], R1 = RAMPS[tdiv(s.p1, 3)], RGB = [0, 1, 2];
  const back = (s.back = B0.map((v, c) => (v * (256 - lit) + B1[c] * lit) >> 8));
  const ramp = (x, c, b) => { // x: 0 for the first of the line, 1024 for the last
    const j = Math.min(x >> 8, 3), f = x - j * 256, of = (R) => (R[j * 3 + c] * (256 - f) + R[j * 3 + 3 + c] * f) >> 8;
    return (of(R0) * (256 - b) + of(R1) * b) >> 8;
  };
  for (let i = 0; i < s.n; i++) {
    const x = s.n > 1 ? tdiv(i * 1024, s.n - 1) : 0, far = x >> 4, own = 30 + far * 2, c = RGB.map((k) => ramp(x, k, up)), E = i * GOWN;
    const tint = (T, m) => RGB.map((k) => (T[k] * (256 - m) + c[k] * m) >> 8);
    shades(s.cloth, i * 64, c, back);
    shades(s.skin, i * 64, tint(SKIN, own), back);
    shades(s.gold, i * 64, tint(GOLD, far), back);
    shades(half, 0, RGB.map((k) => (ramp(Math.min(x + 300, 1024), k, low) * 200) >> 8), back); // her hem is dyed with the colour of those behind
    for (let j = 0; j < 8; j++) for (let k = 0; k < 32; k++) s.gown[E + j * 32 + k] = j < 7 ? mix(s.cloth[i * 64 + k * 2], half[k * 2], tdiv(j * 256, 7)) : half[k * 2];
  }
}
// One LED of something, a of 256 of it covered. Everything is drawn from the
// nearest back, over the light that is there already. free is how much of an
// LED nearer things leave, 128 for all of it.
const part = (v, k) => ((((v & 0xff00ff) * k) >>> 7) & 0xff00ff) + ((((v & 0xff00) * k) >>> 7) & 0xff00);
function put(s, p, v, a) {
  const k = (s.free[p] * Math.min(a, 256)) >> 8;
  s.free[p] -= k;
  s.px[p] += part(v, k) - part(s.glow[RAD[p]], k);
}
// a round limb from x, y along c, n for len, r0 thick at one end and r1 at the other, all 256ths of an LED. Lit from the upper left
function limb(s, x, y, c, n, len, r0, r1, L, o, band, grown) {
  const R0 = r0 + 128, R1 = r1 + 128, R = Math.max(R0, R1), ex = x + ((c * len) >> 14), ey = y + ((n * len) >> 14);
  const xa = clip((Math.min(x, ex) - R + 255) >> 8, 0, W), xb = clip(((Math.max(x, ex) + R) >> 8) + 1, 0, W), ya = clip((Math.min(y, ey) - R + 255) >> 8, 0, H), yb = clip(((Math.max(y, ey) + R) >> 8) + 1, 0, H);
  if (xa >= xb || ya >= yb) return;
  const taper = tdiv((r1 - r0) * 256, len), lit = (n * 9 - c * 15) >> 6;
  // where its two sides cross a row, and its two ends
  const steep = iabs(n) > 6000, flat = iabs(c) > 6000, kc = (taper * c) >> 8, kn = (taper * n) >> 8;
  const m0 = steep ? tdiv((c + kn) * 4096, n - kc) : 0, b0 = steep ? x + tdiv(R0 * 16384, n - kc) : 0, m1 = steep ? tdiv((c - kn) * 4096, n + kc) : 0, b1 = steep ? x - tdiv(R0 * 16384, n + kc) : 0;
  const m2 = flat ? tdiv(-n * 4096, c) : 0, b2 = flat ? x + (grown ? 0 : tdiv(-R0 * 16384, c)) : 0, b3 = flat ? x + tdiv((len + R1) * 16384, c) : 0;
  for (let py = ya; py < yb; py++) {
    const dy = py * 256 - y;
    let a0 = xa, a1 = xb;
    if (steep) {
      const e0 = b0 + ((dy * m0) >> 12), e1 = b1 + ((dy * m1) >> 12);
      a0 = Math.max(a0, (Math.min(e0, e1) + 239) >> 8);
      a1 = Math.min(a1, (Math.max(e0, e1) + 272) >> 8);
    }
    if (flat) {
      const m = (dy * m2) >> 12;
      a0 = Math.max(a0, (Math.min(b2, b3) + m + 239) >> 8);
      a1 = Math.min(a1, (Math.max(b2, b3) + m + 272) >> 8);
    }
    for (let px = a0, p = py * W + a0; px < a1; px++, p++) {
      if (!s.free[p]) continue;
      const dx = px * 256 - x, t = (dx * c + dy * n) >> 14;
      let a, l;
      if (t >= 0 && t <= len) {
        const w = (dx * n - dy * c) >> 14, r = r0 + ((t * taper) >> 8), e = (w * PER[r >> 2]) >> 8;
        a = r + 128 - iabs(w);
        if (a <= 0) continue;
        l = FACE[iabs(e)] - ((e * lit) >> 16);
      } else { // a round end
        if (t < 0 && grown) continue; // it goes on from the limb before it
        const r = t < 0 ? r0 : r1, ox = px * 256 - (t < 0 ? x : ex), oy = py * 256 - (t < 0 ? y : ey), f = FAR[Math.min((((ox * ox + oy * oy) >> 4) * PER2[r >> 2]) >>> 16, 1023)];
        a = ((r * (256 - f)) >> 8) + 128;
        if (a <= 0) continue;
        l = Math.min(FACE[f] - (((ox * 9 + oy * 15) * PER[r >> 2]) >> 16), 63);
      }
      l = Math.max(l, 0);
      put(s, p, band && t >= band && t < band + 420 ? s.gold[o + l + 8] : L[o + l], a);
    }
  }
}
// everything of one dancer but her arms and her head, from the neck down off the foot of the panel
function dress(s, i, x, y, sc) {
  const o = i * 64, spin = s.P[SPIN] >> 3, inv = tdiv(65536, sc), flare = 256 + ((s.k1 * (s.k1 < 0 ? 130 : 90)) >> 8); // a skirt hangs straight on one who holds still and stands out on one who goes round
  for (let py = clip((y - 900) >> 8, 0, H); py < H; py++) {
    const v = ((py * 256 - y) * inv) >> 8, wide = WIDE[clip((v + 1024) >> 5, 0, WIDES - 1)], hw = ((v < WAIST ? wide : 820 + (((wide - 820) * flare) >> 8)) * sc) >> 8; // how far down her, 256ths of an LED, and how wide she is there
    if (hw < 200) continue;
    const d = v < WAIST ? 0 : (v - WAIST) >> 4, cx = x + ((s.P[SKIRT] * d) >> 10), xa = clip((cx - hw + 128) >> 8, 0, W), xb = clip((cx + hw + 383) >> 8, 0, W);
    const per = tdiv(4194304, hw), deep = Math.min(d, 256) * 13, belt = v >= WAIST - 380 && v < WAIST + 500, T = i * GOWN + clip((d - 100) >> 6, 0, 7) * 32;
    for (let px = xa, p = py * W + xa; px < xb; px++, p++) {
      if (!s.free[p]) continue;
      const u = px * 256 - cx, j = (u * per + (128 << 16)) >> 16;
      let l = BODY[j];
      if (deep) l = Math.max(l + ((SIN[(PLEAT[j] + spin) & 1023] * deep) >> 22), 0);
      const b = v + HANG[j]; // hems hang round
      put(s, p, belt ? s.gold[o + l + 6] : (b > 13900 && b < 14500) || (b > 15100 && b < 15500) ? s.gold[o + l] : s.gown[T + (l >> 1)], hw + 128 - iabs(u));
    }
  }
}
// her hands first and her dress last, because the nearest thing is drawn first
function dancer(s, i) {
  const P = s.P, A = s.hist, k3 = s.k3;
  // where the first one was when this one is
  const wait = 4400 + ((k3 * (k3 < 0 ? 3500 : 4300)) >> 8), ago = Math.min(((wait * s.late) >> 8) * i, (HL - 3) * 256);
  const h0 = (s.t - 1 - (ago >> 8)) & (HL - 1), h1 = (h0 - 1) & (HL - 1), f = ago & 255;
  for (let j = 0; j < CH; j++) {
    const a = A[h0 * CH + j];
    P[j] = a + ((i16(A[h1 * CH + j] - a) * f) >> 8);
  }
  const sc = tdiv(s.zoom * 256, 256 + i * 5), side = i & 1 ? 1 : -1, rank = (i + 1) >> 1, st = s.k4 > 18 ? s.k4 - 18 : s.k4 < -18 ? s.k4 + 18 : 0;
  let x = 32 * 256 - 128 + s.shift + (P[SWAY] >> 1), y = 57 * 256 + (s.zoom - 196) * 20;
  if (i) x += side * P[PEEK] * (9 + rank);
  if (st > 0) {
    x += (side * rank * tdiv(st * 2900, 238) * s.zoom) >> 8;
    y -= rank * tdiv(st * 700, 238);
  } else if (st < 0) y += tdiv(-st * (s.n > 1 ? 24 * 256 : 0), 238) - i * tdiv(-st * tdiv(60 * 256, Math.max(s.n - 1, 7)), 238);
  const S = (v) => (v * sc) >> 8, o = i * 64, a1 = S(4200), a2 = S(4000);
  for (let a = 1; a >= 0; a--) {
    const sd = a ? -1 : 1, C = (j) => cos(P[a * 3 + j] & 65535) * sd, D = (j) => -sin(P[a * 3 + j] & 65535);
    const x0 = x + sd * S(1150), y0 = y + S(260), x1 = x0 + ((C(UP) * a1) >> 14), y1 = y0 + ((D(UP) * a1) >> 14), x2 = x1 + ((C(FORE) * a2) >> 14), y2 = y1 + ((D(FORE) * a2) >> 14);
    limb(s, x2, y2, C(HAND), D(HAND), S(1800), S(430), S(160), s.skin, o, 0, true);
    limb(s, x1, y1, C(FORE), D(FORE), a2, S(560), S(400), s.cloth, o, S(3300), true);
    limb(s, x0, y0, C(UP), D(UP), a1, S(720), S(560), s.cloth, o, 0, false);
  }
  // face, crown, hair and neck; of one right behind another only the crown and the hair can be seen
  const near = i && iabs(x - s.lx) + iabs(y - s.ly) < 300;
  s.lx = x;
  s.ly = y;
  if (!near && sc > 170) {
    limb(s, x - S(100), (y - S(1450)) & -256, 16384, 0, S(200), 130, 130, s.lips, 0, 0, false); // on a row of LEDs, or two rows are half dark
    for (let a = -1; a < 2; a += 2) limb(s, x + a * S(580) - S(170), (y - S(2300)) & -256, 16384, 0, S(340), 130, 130, s.dark, 0, 0, false);
  }
  limb(s, x, y - S(4500), 0, -16384, S(1700), S(620), S(110), s.gold, o, 0, false);
  if (!near) limb(s, x, y - S(2500), 0, 16384, S(900), S(1090), S(700), s.skin, o, 0, false);
  limb(s, x, y - S(3250), 0, 16384, S(500), S(1380), S(1290), s.cloth, o, 0, false);
  if (!near) limb(s, x, y - S(900), 0, 16384, S(500), S(400), S(470), s.skin, o, 0, false);
  dress(s, i, x, y, sc);
}
export function draw(display, params) {
  const s = params.st, F = s.px, G = s.glow;
  dye(s);
  // the disc of light behind them is small round the one and opens as they do
  const rim = ((s.ring + s.late * 15 + (sin(s.t * 83) >> 7)) * s.zoom) >> 8, bowl = tdiv(tdiv(838860800, rim), rim >> 7);
  for (let i = 0; i < 256; i++) {
    const d = i * 128 - rim, a = clip(d + 128, 0, 256);
    const v = (84 + Math.min((i * i * bowl) >> 16, 110) + clip(tdiv(d + 900, 10), 0, 90)) * (256 - a), u = clip(300 - (d >> 5), 90, 300) * a; // brightest just inside the rim
    const c = (j) => Math.min((s.back[j] * v + s.back[j + 3] * u) >> 16, 255);
    G[i] = rgb(c(0), c(1), c(2));
  }
  for (let p = 0; p < N; p++) F[p] = G[RAD[p]];
  s.free.fill(128);
  for (let i = 0; i < s.n; i++) dancer(s, i);
  for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) display.setPixel(x, y, F[p] >> 16, (F[p] >> 8) & 255, F[p] & 255);
}
