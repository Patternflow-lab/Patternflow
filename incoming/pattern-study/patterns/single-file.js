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
// Knob 1: Dance. What the first one does and the rest copy: held poses with square elbows at -1, long soft arms at 0, arms that go right round like a mill at 1.
// Knob 2: Line. How many stand in the line: one alone at 0, and four more behind her with every step.
// Knob 3: Late. How long each waits before she copies the one ahead: next to nothing at -1, so all the arms are one thick wing, and at 1 so long that the last is still on the dance before.
// Knob 4: Stand. Where the others are: one step up behind each other at -1, so the line is a tower, right behind her at 0, and out to the left and right by turns at 1.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const MOST = 17; // dancers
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
const ROUND = new Int32Array(1024); // and how much of a round thing faces us there
for (let i = 0; i < 1024; i++) ROUND[i] = i < 256 ? isqrt((256 - i) * 256) : 0;
const ARC = new Int32Array(129); // the angle across a round thing, 1024 to the turn, by where it is seen from -64 to 64
for (let i = 0, a = 0; i <= 128; i++) {
  while (a < 512 && SIN[(a + 256) & 1023] > (64 - i) * 256) a++;
  ARC[i] = a;
}
const PER = new Int32Array(512), PER2 = new Int32Array(512); // one over how thick a limb is, Q16, and over the square of it, Q28, by fours
for (let i = 0; i < 512; i++) (PER[i] = tdiv(65536, i * 4 + 2)), (PER2[i] = i < 16 ? 65535 : tdiv(268435456, (i * 4 + 2) * (i * 4 + 2)));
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
  s.sp = (s.sp + ((sin(s.t * 61) * 5 + sin(s.t * 143) * 3) >> 9)) & 65535;
  A[o + SPIN] = i16(s.sp);
  A[o + PEEK] = ease(clip(Math.min(s.peek * 5, (LEAN - s.peek) * 5), 0, 256));
  if (s.peek > 0) s.peek--;
}
// what they wear next: all twelve before one comes again, and then before another light
function nextRamp(s) {
  let k = rnd(s, 12);
  if (s.worn === 4095) (s.worn = 0), (s.round = (s.round + 1) % 3);
  while ((s.worn >> k) & 1 || tdiv(s.p1, 3) === k) k = (k + 5) % 12;
  s.worn |= 1 << k;
  return k * 3 + (k + s.round) % 3;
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
      s.z1 = 196 + ((s.z0 - 196 + 34 + rnd(s, 46)) % 110);
      s.x1 = (rnd(s, 11) - 5) * 256;
    }
  } else s.late = ease(Math.min(tdiv((s.q - 50 - s.alone) * 256, 90), 256));
  if (s.q >= 60 && s.q <= 160) {
    const e = ease(tdiv((s.q - 60) * 256, 100));
    s.zoom = s.z0 + (((s.z1 - s.z0) * e) >> 8);
    s.shift = s.x0 + (((s.x1 - s.x0) * e) >> 8);
  }
  if (s.dye < 256) s.dye = Math.min(s.dye + 8, 256);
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
  return { rs: 1, t: 0, acc: 0, init: false, k1: 0, n: 9, k3: 0, k4: 0, kt: 0, kl: 0, pose: 0, pair: 0, same: 3, last: 0, now: new Int32Array(6), from: new Int32Array(6), to: new Int32Array(6), arm: new Int32Array(6), mill: 0, sk: 0, sp: 0, peek: 0, q: 160, alone: 60, end: 700, look: 0, late: 256, p0: 0, p1: 0, worn: 0, round: 0, z0: 256, z1: 256, zoom: 256, x0: 0, x1: 0, shift: 0, dye: 256, hist: new Int16Array(HL * CH), px: new Uint32Array(N), lutd: new Uint32Array(MOST * 64), luts: new Uint32Array(MOST * 64), lutg: new Uint32Array(MOST * 64), P: new Int32Array(CH), lutn: new Uint32Array(128), skirt: new Uint32Array(MOST * 64) };
}
export function setup() {}
export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v) => clip(Math.floor(v * 256), -256, 256);
  s.k1 = kn(kv[0]);
  s.n = clip(Math.floor(kv[1] * 4 + 1.5), 1, MOST);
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
function shades(L, o, r, g, b, br, bg, bb) {
  for (let i = 0; i < 64; i++) {
    const k = Math.min(i * 6, 256), hi = Math.max(i - 46, 0) * 9, sh = Math.max(20 - i, 0) * 5; // the darkest of it takes the colour of the light behind
    const f = (c, d) => clip(((c * k) >> 8) + (((255 - c) * hi) >> 8) + ((d * sh) >> 8), 0, 255);
    L[o + i] = rgb(f(r, br), f(g, bg), f(b, bb));
  }
}
function dye(s) {
  s.lutn.fill(rgb(56, 12, 36), 0, 64);
  s.lutn.fill(rgb(220, 30, 50), 64);
  const ramp = (p, x, c) => { // x: 0 for the first of the line, 1024 for the last
    const R = RAMPS[p], j = Math.min(x >> 8, 3), f = x - j * 256;
    return (R[j * 3 + c] * (256 - f) + R[j * 3 + 3 + c] * f) >> 8;
  };
  const B = [0, 1, 2, 3, 4, 5].map((c) => (BACK[BEHIND[s.p0]][c] * (256 - s.dye) + BACK[BEHIND[s.p1]][c] * s.dye) >> 8);
  s.back = B;
  for (let i = 0; i < s.n; i++) {
    const x = s.n > 1 ? tdiv(i * 1024, s.n - 1) : 0, c = [0, 1, 2].map((k) => (ramp(tdiv(s.p0, 3), x, k) * (256 - s.dye) + ramp(tdiv(s.p1, 3), x, k) * s.dye) >> 8), far = x >> 4;
    shades(s.lutd, i * 64, c[0], c[1], c[2], B[0], B[1], B[2]);
    const h = [0, 1, 2].map((k) => (ramp(tdiv(s.p0, 3), Math.min(x + 300, 1024), k) * (256 - s.dye) + ramp(tdiv(s.p1, 3), Math.min(x + 300, 1024), k) * s.dye) >> 8); // her hem is dyed with the colour of those behind
    shades(s.skirt, i * 64, (h[0] * 200) >> 8, (h[1] * 200) >> 8, (h[2] * 200) >> 8, B[0], B[1], B[2]);
    const tint = (k, m) => (k[0] * (256 - m) + c[0] * m) >> 8;
    shades(s.luts, i * 64, tint(SKIN, 30 + far * 2), (SKIN[1] * (226 - far * 2) + c[1] * (30 + far * 2)) >> 8, (SKIN[2] * (226 - far * 2) + c[2] * (30 + far * 2)) >> 8, B[0], B[1], B[2]);
    shades(s.lutg, i * 64, (GOLD[0] * (256 - far) + c[0] * far) >> 8, (GOLD[1] * (256 - far) + c[1] * far) >> 8, (GOLD[2] * (256 - far) + c[2] * far) >> 8, B[0], B[1], B[2]);
  }
}
// a round limb from x, y along c, n for len, r0 thick at one end and r1 at the other, all 256ths of an LED. Lit from the upper left
function limb(s, x, y, c, n, len, r0, r1, L, o, band, grown) {
  const R = Math.max(r0, r1) + 200, ex = x + ((c * len) >> 14), ey = y + ((n * len) >> 14);
  const xa = clip((Math.min(x, ex) - R + 255) >> 8, 0, W), xb = clip(((Math.max(x, ex) + R) >> 8) + 1, 0, W), ya = clip((Math.min(y, ey) - R + 255) >> 8, 0, H), yb = clip(((Math.max(y, ey) + R) >> 8) + 1, 0, H);
  const taper = len ? tdiv((r1 - r0) * 256, len) : 0, F = s.px;
  for (let py = ya; py < yb; py++)
    for (let px = xa, p = py * W + xa; px < xb; px++, p++) {
      const dx = px * 256 - x, dy = py * 256 - y, at = (dx * c + dy * n) >> 14, t = clip(at, 0, len);
      if (grown && at < 0) continue; // it goes on from the limb before it
      const ox = dx - ((t * c) >> 14), oy = dy - ((t * n) >> 14), r = r0 + ((t * taper) >> 8);
      if (iabs(ox) > r + 200 || iabs(oy) > r + 200) continue;
      const q = (((ox * ox + oy * oy) >> 2) * PER2[r >> 2]) >>> 18;
      if (q > 1023) continue;
      const a = ((r * (256 - FAR[q])) >> 8) + 128;
      if (a <= 0) continue;
      const l = clip(9 + (ROUND[q] * 30 >> 8) - (((ox * 9 + oy * 15) * PER[r >> 2]) >> 16), 0, 63);
      const v = band && t >= band && t < band + 420 ? s.lutg[(o & ~63) + Math.min(l + 8, 63)] : L[o + l];
      F[p] = a >= 256 ? v : mix(F[p], v, a);
    }
}
const WAIST = 15 * 256;
// everything of one dancer but her arms, from the neck down off the foot of the panel
function dress(s, i, x, y, sc, P) {
  const F = s.px, o = i * 64;
  for (let py = clip((y - 900) >> 8, 0, H); py < H; py++) {
    const v = tdiv((py * 256 - y) * 256, sc); // how far down her, 256ths of an LED
    let hw, off = 0, deep = 0, hem = 0;
    if (v < 0) hw = 1380 + ((v * 3) >> 1) - ((v * v) >> 11);
    else if (v < WAIST) hw = 1380 - tdiv(v * 560, WAIST);
    else {
      const d = (v - WAIST) >> 4; // 16 to the LED
      hw = 820 + ((d * 64) >> 4) + tdiv(d * d, 1000);
      off = (P[SKIRT] * d) >> 10;
      deep = Math.min(d >> 1, 256);
      hem = clip((d - 120) >> 1, 0, 256);
    }
    hw = (hw * sc) >> 8;
    if (hw < 200) continue;
    const per = tdiv(4194304, hw), cx = x + off, xa = clip((cx - hw - 128 + 255) >> 8, 0, W), xb = clip(((cx + hw + 128) >> 8) + 1, 0, W);
    for (let px = xa, p = py * W + xa; px < xb; px++, p++) {
      const u = px * 256 - cx, a = Math.min(hw + 128 - iabs(u), 256);
      if (a <= 0) continue;
      const e = clip(((u * per) >> 16) + 64, 0, 128), g = ARC[e];
      let l = 8 + ((sin(g << 6) * 34) >> 14) - ((e - 64) >> 3);
      if (deep) l += (sin((g << 6) * 8 + P[SPIN] * 8) * deep * 13) >> 22;
      let T = s.lutd;
      if (v >= WAIST - 380 && v < WAIST + 500) (T = s.lutg), (l += 6);
      l = clip(l, 0, 63);
      let c = T[o + l];
      if (hem > 0 && T === s.lutd) {
        const b = v + ((ROUND[(((e - 64) * (e - 64)) >> 4) & 255] * 5) >> 1); // hems hang round
        c = (b > 13900 && b < 14500) || (b > 15100 && b < 15500) ? s.lutg[o + l] : mix(c, s.skirt[o + l], hem);
      }
      F[p] = a >= 256 ? c : mix(F[p], c, a);
    }
  }
}
function dancer(s, i) {
  const P = s.P, A = s.hist, k3 = s.k3;
  // where the first one was when this one is
  const wait = k3 < 0 ? 2900 + ((k3 * 2300) >> 8) : 2900 + ((k3 * 2800) >> 8), back = Math.min((((wait * s.late) >> 8) * i), (HL - 3) * 256);
  const h0 = (s.t - 1 - (back >> 8)) & (HL - 1), h1 = (h0 - 1) & (HL - 1), f = back & 255;
  for (let j = 0; j < CH; j++) {
    const a = A[h0 * CH + j];
    P[j] = a + ((i16(A[h1 * CH + j] - a) * f) >> 8);
  }
  const sc = tdiv(s.zoom * 256, 256 + i * 5), side = i & 1 ? 1 : -1, rank = (i + 1) >> 1, st = s.k4 > 18 ? s.k4 - 18 : s.k4 < -18 ? s.k4 + 18 : 0;
  let x = 32 * 256 - 128 + s.shift + (P[SWAY] >> 1), y = 57 * 256 + (s.zoom - 196) * 20;
  if (i) x += side * P[PEEK] * (9 + rank);
  if (st > 0) {
    x += (side * rank * tdiv(st * 1900, 238) * s.zoom) >> 8;
    y -= rank * tdiv(st * 700, 238);
  } else if (st < 0) y += tdiv(-st * (s.n > 1 ? 24 * 256 : 0), 238) - i * tdiv(-st * tdiv(60 * 256, Math.max(s.n - 1, 7)), 238);
  const S = (v) => (v * sc) >> 8, o = i * 64;
  dress(s, i, x, y, sc, P);
  // neck, hair, face and crown
  limb(s, x, y - S(900), 0, 16384, S(500), S(400), S(470), s.luts, o, 0, false);
  limb(s, x, y - S(3250), 0, 16384, S(500), S(1380), S(1290), s.lutd, o, 0, false);
  limb(s, x, y - S(2500), 0, 16384, S(900), S(1090), S(700), s.luts, o, 0, false);
  limb(s, x, y - S(4500), 0, -16384, S(1700), S(620), S(110), s.lutg, o, 0, false);
  if (sc > 170) {
    for (let a = -1; a < 2; a += 2) limb(s, x + a * S(580) - S(170), (y - S(2300)) & -256, 16384, 0, S(340), 130, 130, s.lutn, 0, 0, false); // on a row of LEDs, or two rows are half dark
    limb(s, x - S(100), (y - S(1450)) & -256, 16384, 0, S(200), 130, 130, s.lutn, 64, 0, false);
  }
  for (let a = 0; a < 2; a++) {
    const sd = a ? -1 : 1, j = a * 3;
    let ax = x + sd * S(1150), ay = y + S(260);
    const leg = (g, len, r0, r1, L, band, grown) => {
      const c = cos(P[j + g] & 65535) * sd, n = -sin(P[j + g] & 65535);
      limb(s, ax, ay, c, n, S(len), S(r0), S(r1), L, o, band, grown);
      ax += (c * S(len)) >> 14;
      ay += (n * S(len)) >> 14;
    };
    leg(UP, 4200, 720, 560, s.lutd, 0, false);
    leg(FORE, 4000, 560, 400, s.lutd, S(3300), true);
    leg(HAND, 1800, 430, 160, s.luts, 0, true);
  }
}
const RAD = new Uint8Array(N); // how far an LED is from the middle of the light behind them
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) RAD[y * W + x] = Math.min(isqrt((x * 2 - 63) * (x * 2 - 63) + (y * 2 - 100) * (y * 2 - 100)), 255); // half LEDs
export function draw(display, params) {
  const s = params.st, F = s.px, G = [];
  dye(s);
  // the disc of light behind them is small round the one and opens as they do
  const rim = ((27 * 256 + s.late * 15 + (sin(s.t * 83) >> 7)) * s.zoom) >> 8;
  for (let i = 0; i < 256; i++) {
    const d = i * 128 - rim, a = clip(d + 128, 0, 256);
    const v = 84 + Math.min(tdiv(tdiv(i * i * 128, rim) * 100, rim >> 7), 110) + clip(tdiv((d + 900) * 90, 900), 0, 90), u = clip(300 - (d >> 5), 90, 300); // brightest just inside the rim
    const c = (j) => clip((s.back[j] * v * (256 - a) + s.back[j + 3] * u * a) >> 16, 0, 255);
    G[i] = rgb(c(0), c(1), c(2));
  }
  for (let p = 0; p < N; p++) F[p] = G[RAD[p]];
  for (let i = s.n - 1; i >= 0; i--) dancer(s, i);
  for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) display.setPixel(x, y, F[p] >> 16, (F[p] >> 8) & 255, F[p] & 255);
}
