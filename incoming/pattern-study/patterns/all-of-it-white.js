// ===== Patternflow pattern =====
// Title:   All of It White
// Family:  combedcream
// Idea:    Every bit of it is the same white cream, and the colours all belong to the lamps standing round it, so whatever side of a ridge faces a lamp takes that lamp's colour, and a comb that only turns the cream a little is enough to repaint it. When the plain light comes on the colours are gone, and nothing was ever painted.
// Author:  patternflow-lab
// Date:    2026-12-23
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 672
// Round:   672
// ===============================
// @matrix 64x128
// @knobs Wrist=-1..1, Teeth=0..5, Linger=-1..1, Lamps=-1..1
//
// Knob 1: Wrist. How the hand turns as it combs: straight pulls at -1, long bends at 0, whole turns that leave rings at 1.
// Knob 2: Teeth. How many teeth the comb has, from a bare blade that leaves one fat fold to five that leave six ridges.
// Knob 3: Linger. How long a stroke lasts: at -1 the cream sinks level in a few seconds, at 0 it stands until it is combed over, at 1 it still shows through what is combed over it.
// Knob 4: Lamps. Where the lamps stand: all in one place at -1, where their colours add up to white, spread right round at 0, and down low at 1, where only what faces them is lit.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const HW = 13 * 256; // half the comb, 256ths of an LED
const TURN = 386, REACH = 13; // as tight as the hand turns, 65536ths of a turn to the half LED, and how far off that puts the middle of the turn, LEDs
const LEFT = 140; // of 256, how much of what was there shows through the next stroke at the most
const LAMPS = 4, LOW = 4, TOP = 60; // nothing leans further than the slopes between these
const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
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
const INV = new Int32Array(4096); // one over the length of a face's normal, Q12, by its slope in 16ths each way
for (let j = 0; j < 64; j++)
  for (let i = 0; i < 64; i++) INV[j * 64 + i] = tdiv(1048576, isqrt((256 + (i - 32) * (i - 32) + (j - 32) * (j - 32)) * 256));
const SPEC = new Int32Array(257); // how wet it looks
for (let i = 0; i <= 256; i++) {
  let v = i;
  for (let k = 0; k < 4; k++) v = (v * v) >> 8; // to the 16th
  SPEC[i] = v;
}
const DOME = new Int32Array(65); // a ridge from its top to the cut beside it, 1024 to -1024
for (let i = 0; i <= 64; i++) DOME[i] = 1024 - tdiv(i * (i * 3 + 64) * 2048, 64 * 256);
const TONE = new Uint8Array(1024);
for (let i = 0; i < 1024; i++) TONE[i] = i < 176 ? i : 255 - tdiv(80 * 80, i - 176 + 80);
const GELS = [ // a lamp and the one across from it: the two together are white. Round the wheel, and a set is two that lie side by side
  [255, 70, 48, 0, 180, 205],
  [255, 140, 8, 0, 112, 250],
  [255, 205, 0, 20, 60, 255],
  [140, 225, 0, 120, 50, 255],
  [0, 205, 150, 255, 50, 95],
];
const ORDER = [200, 320, 260, 380]; // when each comes back after the plain light, ticks

const rnd32 = () => Math.floor(Math.random() * 4294967296);
function rnd(s, m) {
  let r = s.rs;
  r ^= r << 13;
  r ^= r >>> 17;
  r ^= r << 5;
  s.rs = r >>> 0;
  return (s.rs >>> 16) % m;
}
// the comb for one stroke: how high it leaves the cream, every quarter LED across it, 1024 to the LED
function cutComb(s) {
  const n = s.k2 + 1, C = s.comb, amp = tdiv(26 * 1024 * 19, n * 100);
  for (let i = 0; i <= 104; i++) {
    const t = i * n, r = Math.min(tdiv(t, 104), n - 1), d = iabs((t - r * 104) * 2 - 104); // 0 on a ridge's top, 104 in the cut
    C[i] = (DOME[(d * 64 / 104) | 0] * amp) >> 10;
  }
}
// which way the hand is turning, 65536ths of a turn to the half LED
function bend(s, i) {
  const wave = (TURN * sin(i * s.wl + s.ph)) >> 14, a = iabs(s.k1);
  return s.k1 < 0 ? (wave * (256 - a)) >> 8 : (wave * (256 - a) + s.dir * TURN * a) >> 8;
}
const off = (s, m) => s.X < -(m << 12) || s.X > ((W + m) << 12) || s.Y < -(m << 12) || s.Y > ((H + m) << 12);
function newStroke(s) {
  // it goes where the cream has stood longest
  let best = 0, old = 1 << 30;
  const o = rnd(s, 32), round = Math.max(s.k1, 0);
  for (let k = 0; k < 32; k++) {
    const c = (k + o) & 31;
    if (s.age[c] < old) (old = s.age[c]), (best = c);
  }
  s.n++;
  s.dir = rnd(s, 2) ? 1 : -1;
  s.wl = 256 + rnd(s, 200);
  s.ph = rnd(s, 65536);
  s.h = (s.h + 12000 + rnd(s, 20000)) & 65535;
  let x = (best & 3) * 16 + 4 + rnd(s, 8), y = (best >> 2) * 16 + 4 + rnd(s, 8);
  x += ((clip(x, 20, 44) - x) * round) >> 8;
  s.X = (x << 12) + ((sin(s.h) * s.dir * REACH * round) >> 10);
  s.Y = (y << 12) - ((cos(s.h) * s.dir * REACH * round) >> 10);
  // and it starts far enough back to be at full stretch there
  s.i = 0;
  while (s.i > round - 260 && !off(s, 15)) {
    s.X -= cos(s.h) >> 3;
    s.Y -= sin(s.h) >> 3;
    s.h = (s.h - bend(s, --s.i)) & 65535;
  }
  s.go = 0;
  s.end = s.i + 230 + rnd(s, 120) + ((rnd(s, 160) * (256 - round)) >> 8);
  cutComb(s);
  if (s.k3 > 0) s.U.set(s.Z); // what this one is combed over
}
function stamp(s) {
  const c = cos(s.h), n = sin(s.h), X = s.X >> 4, Y = s.Y >> 4, Z = s.Z, C = s.comb, U = s.U, left = Math.max(s.k3, 0) * LEFT, own = 65536 - (left >> 2);
  const rx = ((iabs(n) * (HW + 1024)) >> 14) + ((iabs(c) * 1500) >> 14) + 256, ry = ((iabs(c) * (HW + 1024)) >> 14) + ((iabs(n) * 1500) >> 14) + 256;
  const deep = Math.min(s.go, s.end - s.i); // it goes in a little at a time and comes out the same way
  const bow = Math.min(s.go * 24, 2600, (s.end - s.i) * 60 + 500);
  const y0 = clip((Y - ry) >> 8, 0, H), y1 = clip((Y + ry) >> 8, 0, H), x0 = clip((X - rx) >> 8, 0, W), x1 = clip((X + rx) >> 8, 0, W);
  for (let y = y0; y < y1; y++)
    for (let x = x0, p = y * W + x0; x < x1; x++, p++) {
      const dx = x * 256 - X, dy = y * 256 - Y, f = (dx * c + dy * n) >> 14, u = (dy * c - dx * n) >> 14;
      if (f < -512 || f > 1400) continue;
      const e = iabs(u) - HW;
      if (e < 0) {
        if (f < 128) {
          const h = (C[(u + HW) >> 6] * own + U[p] * left) >> 16;
          Z[p] = deep < 16 ? Z[p] + (((h - Z[p]) * deep) >> 4) : h;
        }
        else {
          const h = (bow * (1400 - f)) >> 11;
          if (h > Z[p]) Z[p] = h;
        }
      } else if (e < 1024 && f < 128 && deep > 15) {
        const h = C[0] + e * 5;
        if (h < Z[p]) Z[p] = h;
      }
    }
}
function stroke(s) {
  if (s.i & 1) stamp(s);
  s.go++;
  const cx = s.X >> 16, cy = s.Y >> 16;
  if (cx >= 0 && cx < 4 && cy >= 0 && cy < 8) s.age[cy * 4 + cx] = s.n;
  s.h = (s.h + bend(s, s.i++)) & 65535;
  s.X += cos(s.h) >> 3;
  s.Y += sin(s.h) >> 3;
  if (s.i < s.end && (s.i <= 0 || !off(s, 15))) return false;
  // off the cream, and over to where the next one starts
  s.fx = s.X;
  s.fy = s.Y;
  const from = s.h;
  newStroke(s);
  s.wait = s.fly = 10 + rnd(s, 14) + (Math.max(iabs(s.X - s.fx), iabs(s.Y - s.fy)) >> 15);
  s.th = ((s.h - from + 16384) & 32767) - 16384; // a comb is the same comb the other way round
  return true;
}
// where the comb is: its middle in 256ths of an LED, which way it faces, and how far off the cream
function pose(s, P) {
  if (!s.wait) {
    P.x = s.X >> 4;
    P.y = s.Y >> 4;
    P.a = s.h;
    P.up = 0;
    return;
  }
  const t = 256 - tdiv(s.wait * 256, s.fly), k = (t * t * (768 - 2 * t)) >> 16;
  P.x = (s.fx >> 4) + ((((s.X - s.fx) >> 6) * k) >> 6);
  P.y = (s.fy >> 4) + ((((s.Y - s.fy) >> 6) * k) >> 6);
  P.a = s.h - s.th + ((s.th * k) >> 8);
  P.up = (t * (256 - t) * 7) >> 8;
}
// the lamps: a while of colour, then the plain light, then the next colours one lamp at a time
function lamps(s) {
  if (++s.q === 130) {
    s.g0 = (s.g0 + 2 + rnd(s, 2)) % GELS.length;
    s.g1 = (s.g0 + 1) % GELS.length;
  }
  if (s.q <= s.act) return;
  s.q = 0;
  s.act = 2700 + rnd(s, 1800);
}
// how far the cream sinks in one go, or in several at once
function sink(s, first, step, times) {
  const b = Math.min((s.k3 >= 0 ? 620 - ((s.k3 * 620) >> 8) : 620 + ((s.k3 * s.k3 * 5000) >> 16)) * times, 12000);
  const Z = s.Z;
  for (let y = first; y < H; y += step)
    for (let x = 0, p = y * W; x < W; x++, p++) {
      const z = Z[p], m = (Z[x ? p - 1 : p] + Z[x < W - 1 ? p + 1 : p] + Z[y ? p - W : p] + Z[y < H - 1 ? p + W : p]) >> 2;
      Z[p] = z + (((m * 4 - z * 5) * b + 32768) >> 16);
    }
}
function tick(s) {
  s.t = (s.t + 1) >>> 0;
  lamps(s);
  const hurry = s.rush > 0 ? 3 : off(s, 2) ? 2 : 1; // a turned knob is combed in at once, and nobody waits for a comb that is out of sight
  if (s.rush > 0) s.rush--;
  if (s.wait > 0) s.wait = Math.max(s.wait - hurry, 0);
  else {
    s.v += Math.min(s.go * 5 + 260, 860, (s.end - s.i) * 7 + 300) * hurry;
    while (s.v >= 256) {
      s.v -= 256;
      if (!stroke(s)) continue;
      s.v = 0;
      break;
    }
  }
  if (s.k3 < 256) sink(s, s.t & 15, 16, 1);
}
function newState() {
  return { rs: 1, t: 0, acc: 0, init: false, k1: 0, k2: 2, k3: 0, k4: 0, n: 0, dir: 1, wl: 0, ph: 0, X: 0, Y: 0, h: 0, i: 0, go: 0, end: 0, v: 0, wait: 0, fly: 1, fx: 0, fy: 0, th: 0, rush: 0, q: 700, act: 0, g0: 0, g1: 0, Z: new Int16Array(N), U: new Int16Array(N), age: new Int32Array(32), comb: new Int32Array(105), f: 0, all: 0, lut: new Uint32Array(4096), tint: new Uint32Array(4096), M: new Uint8Array(N), P: { x: 0, y: 0, a: 0, up: 0 }, box: [W, H, 0, 0], col: new Int32Array(12), lx: new Int32Array(4), ly: new Int32Array(4), lz: 0 };
}
export function setup() {}
export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v) => clip(Math.floor(v * 256), -256, 256);
  const k1 = kn(kv[0]), k2 = clip(Math.floor(kv[1] + 0.5), 0, 5), k3 = kn(kv[2]);
  const recut = k2 !== s.k2;
  if (s.init && (recut || k1 !== s.k1 || k3 !== s.k3)) s.rush = 90;
  s.k1 = k1;
  s.k2 = k2;
  s.k3 = k3;
  const k4 = kn(kv[3]);
  if (k4 !== s.k4) s.all = LAMPS;
  if (!s.init) s.all = LAMPS * 2 - 1; // all four before the first frame, and one a frame after that
  s.k4 = k4;
  if (!s.init) {
    s.init = true;
    s.rs = rnd32() || 1;
    s.h = rnd(s, 65536);
    s.act = 2100 + rnd(s, 900);
    s.g0 = rnd(s, GELS.length);
    s.g1 = (s.g0 + 1) % GELS.length;
    newStroke(s);
    for (let k = 0; k < 12; k++) {
      while (!stroke(s));
      if (s.k3 < 256) for (let j = 0; j < 2; j++) sink(s, 0, 1, 5);
    }
    s.wait = 0;
    while (s.go < 60) stroke(s);
  } else if (recut) cutComb(s);
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
  s.f = (s.f + 1) & 15;
  light(s);
}

const ramp = (t, a, n) => clip(tdiv((t - a) * 256, n), 0, 256);
// how much of lamp l a face catches by the way it leans, a byte a lamp, every step-th row of slopes
function facing(s, l, first, step) {
  const lx = s.lx[l], ly = s.ly[l], lz = s.lz, kh = tdiv(262144, isqrt((2048 + 2 * lz) * 1024)), keep = ~(255 << (l * 8)); // kh: one over the length of lamp and eye together, Q8
  for (let j = LOW + first; j < TOP; j += step) {
    let a = (32 - LOW) * lx - (j - 32) * ly + 16 * lz;
    for (let i = LOW, q = j * 64 + LOW; i < TOP; i++, q++, a -= lx) {
      let e = 0;
      if (a > 0) {
        const v = INV[q];
        e = Math.min((((a * v) >> 18) * 210 >> 8) + (SPEC[Math.min((((a + 16384) * v) >> 18) * kh >> 8, 256)] >> 1), 255);
      }
      s.lut[q] = (s.lut[q] & keep) | (e << (l * 8));
    }
  }
}
// the four lamps on a face that leans the way q says, m what the comb keeps off it; a steep one lies in its neighbour's shade
function lit(s, q, m) {
  const v = s.lut[q], w = (INV[q] >> 4) - 16;
  let r = 1500, g = 1500, b = 2500;
  for (let l = 0; l < LAMPS; l++) {
    const e = ((v >>> (l * 8)) & 255) * (4 - ((m >> (l * 2)) & 3));
    r += s.col[l * 3] * e;
    g += s.col[l * 3 + 1] * e;
    b += s.col[l * 3 + 2] * e;
  }
  r = (r * w) >> 18;
  g = (g * w) >> 18;
  b = (b * w) >> 18;
  const o = Math.max(r, g, b) - 230; // more than a colour can be goes to white
  if (o > 0) {
    r += (o * 7) >> 4;
    g += (o * 7) >> 4;
    b += (o * 7) >> 4;
  }
  return (TONE[Math.min(r, 1023)] << 16) | (TONE[Math.min(g, 1023)] << 8) | TONE[Math.min(b, 1023)];
}
// where the lamps are and how bright, and a part of the slopes looked at again: they are slow, so sixteen frames see to all of them
function light(s) {
  const el = s.k4 > 0 ? 3600 - ((s.k4 * 2400) >> 8) : 3600, ch = cos(el), spread = s.k4 < 0 ? 256 + s.k4 : 256;
  const wa = 165 + ((110 * sin(s.t * 23 + 9000)) >> 14), house = s.q < 260 ? Math.min(ramp(s.q, 30, 40), 256 - ramp(s.q, 200, 60)) : 0;
  s.lz = sin(el) >> 4;
  for (let l = 0; l < LAMPS; l++) {
    const g = GELS[l & 1 ? s.g1 : s.g0], o = l & 2 ? 3 : 0, own = l & 1 ? 330 - wa : wa;
    const w = ((240 + (((own - 240) * ramp(s.q, 440, 240)) >> 8)) * (s.q < 130 ? 256 - ramp(s.q, l * 14, 40) : ramp(s.q, ORDER[l], 60))) >> 8;
    for (let k = 0; k < 3; k++) s.col[l * 3 + k] = (g[o + k] * w * 2 + (l ? 120 : 560) * house) >> 8;
    const az = s.t * 14 + (((l - 1) * 16384 * spread) >> 8);
    s.lx[l] = (cos(az) * ch) >> 18;
    s.ly[l] = (sin(az) * ch) >> 18;
  }
  const step = s.all || s.q < 440 ? 1 : s.q < 700 ? 4 : 16;
  if (s.all) do facing(s, --s.all & 3, 0, 1); while (s.all >= LAMPS);
  else facing(s, s.f >> 2, s.f & 3, 4);
  for (let j = LOW + (s.f & (step - 1)); j < TOP; j += step) for (let q = j * 64 + LOW; q < j * 64 + TOP; q++) s.tint[q] = lit(s, q, 0);
}
const dim = (c, k) => ((((c & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((c & 0xff00) * k) >>> 8) & 0xff00);
function mix(a, b, k) {
  const z = 256 - k;
  return ((((a & 0xff00ff) * z + (b & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((a & 0xff00) * z + (b & 0xff00) * k) >>> 8) & 0xff00);
}
// which way the cream leans at x, y, as a place in the tables: the lamps are near, so one side of the panel sees them from another side
const NEAR = 14, BAY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
function slope(Z, x, y) {
  const p = y * W + x, d = BAY[(y & 3) * 4 + (x & 3)] * 8;
  const i = clip((Z[x < W - 1 ? p + 1 : p] - Z[x ? p - 1 : p] + 4096 + d - (x - 32) * NEAR) >> 7, LOW, TOP - 1), j = clip((Z[y < H - 1 ? p + W : p] - Z[y ? p - W : p] + 4096 + d - (y - 64) * NEAR) >> 7, LOW, TOP - 1);
  return j * 64 + i;
}
const more = (v, k) => Math.min((v * k) >> 8, 255), bright = (c, k) => (more(c >> 16, k) << 16) | (more((c >> 8) & 255, k) << 8) | more(c & 255, k); // it is up nearer the lamps
const DEEP = new Int32Array(1024); // how much light gets down to where it lies, in 32nds of an LED from -16
for (let i = 0; i < 1024; i++) DEEP[i] = clip(205 + (((i - 512) * 21) >> 3), 45, 256);
export function draw(display, params) {
  const s = params.st, P = s.P, Z = s.Z, M = s.M;
  const put = (x, y, v) => display.setPixel(x, y, v >> 16, (v >> 8) & 255, v & 255);
  const see = (x, y) => dim(M[y * W + x] ? lit(s, slope(Z, x, y), M[y * W + x]) : s.tint[slope(Z, x, y)], DEEP[(Z[y * W + x] >> 5) + 512]);
  for (let y = s.box[1]; y < s.box[3]; y++) M.fill(0, y * W + s.box[0], y * W + s.box[2]);
  s.box = [W, H, 0, 0];
  pose(s, P);
  const lz = Math.max(s.lz, 200);
  for (let l = 0; l < LAMPS; l++) shade(s, P, l, tdiv(-s.lx[l] * 256, lz), tdiv(-s.ly[l] * 256, lz));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) put(x, y, see(x, y));
  // the comb leans the way it goes, and is as white as the cream
  const c = cos(P.a), n = sin(P.a), X = P.x + ((c * 640) >> 14), Y = P.y + ((n * 640) >> 14);
  const rx = ((iabs(n) * HW + iabs(c) * 900) >> 14) + 256, ry = ((iabs(c) * HW + iabs(n) * 900) >> 14) + 256;
  const lean = (k) => s.tint[(32 + ((n * k) >> 14)) * 64 + 32 + ((c * k) >> 14)], k = 1400 - s.lz * 3, top = bright(lean(0), k), face = lean(9), back = lean(-22);
  for (let y = clip((Y - ry) >> 8, 0, H); y < clip(((Y + ry) >> 8) + 1, 0, H); y++)
    for (let x = clip((X - rx) >> 8, 0, W); x < clip(((X + rx) >> 8) + 1, 0, W); x++) {
      const ax = x * 256 - X, ay = y * 256 - Y, u = iabs((ay * c - ax * n) >> 14), t = (ax * c + ay * n) >> 14, e = Math.min(HW + 256 - u, 900 - iabs(t), 256);
      if (e <= 0) continue;
      const v = t > 560 ? back : t < -560 ? face : top;
      put(x, y, e < 256 ? mix(see(x, y), v, e) : v);
    }
}
// what the comb keeps off the cream of one lamp: a slanted patch from its teeth to its back
const TALL = 5;
function shade(s, P, l, dx, dy) {
  const c = cos(P.a), n = sin(P.a), of = ((dx * c + dy * n) >> 14) * TALL, ou = ((dy * c - dx * n) >> 14) * TALL;
  if (iabs(of) < 256) return;
  // where the patch starts, if the comb is in the air
  const X = P.x + ((dx * P.up) >> 8), Y = P.y + ((dy * P.up) >> 8), rec = tdiv(65536, of), fx = dx * TALL, fy = dy * TALL;
  const rx = (iabs(n) * HW) >> 14, ry = (iabs(c) * HW) >> 14;
  const x0 = clip((X + Math.min(fx, 0) - rx) >> 8, 0, W), x1 = clip(((X + Math.max(fx, 0) + rx) >> 8) + 2, 0, W), y0 = clip((Y + Math.min(fy, 0) - ry) >> 8, 0, H), y1 = clip(((Y + Math.max(fy, 0) + ry) >> 8) + 2, 0, H);
  if (x0 >= x1 || y0 >= y1) return;
  s.box = [Math.min(s.box[0], x0), Math.min(s.box[1], y0), Math.max(s.box[2], x1), Math.max(s.box[3], y1)];
  for (let y = y0; y < y1; y++)
    for (let x = x0, p = y * W + x0; x < x1; x++, p++) {
      const ax = x * 256 - X, ay = y * 256 - Y, t = (((ax * c + ay * n) >> 14) * rec) >> 8; // 256 at the far edge
      if (t < 0 || t > 280) continue;
      const u = HW - iabs(((ay * c - ax * n) >> 14) - ((t * ou) >> 8));
      if (u <= 0) continue;
      s.M[p] |= Math.min(Math.min(u >> 7, (t >> 4) + 1, (280 - t) >> 4), 3) << (l * 2);
    }
}
