// ===== Patternflow pattern =====
// Title:   Only the Cloth Knows
// Family:  thrownsilk
// Idea:    A cloth has no shape of its own and takes the shape of whatever holds it up, so silk thrown over an empty pedestal finds something standing there that nobody can see, folds round it and follows it as it turns and stirs, and when the silk is whipped away there was never anything under it.
// Author:  patternflow-lab
// Date:    2026-12-23
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 671
// Round:   671
// ===============================
// @matrix 64x128
// @knobs Corners=-1..1, Hidden=1..5, Starch=-1..1, Haunt=-1..1
//
// Knob 1: Corners. What stands under the silk: at -1 round things, in the middle boxes, at 1 spires that hold it up like a tent.
// Knob 2: Hidden. How many of them there are, from one tall one to a crowd of five.
// Knob 3: Starch. How stiff the cloth is: at -1 it clings and falls in fine folds, at 1 it stands out in a few hard ones.
// Knob 4: Haunt. How restless they are: at -1 they stand still, at 1 they turn, lean and jump.
//
const W = 64, H = 128, N = 18, NN = N * N, TICK = 33333; // 30 ticks a second, and the frames between are drawn between
const LEN = 1470; // from thread to thread, 256 to a LED
const CP = 222, SP = 128; // we look down on it by 30 degrees
const YP = 131 * 256, RP = 23 * 256; // the pedestal: how far down its top is, and how wide
const clip = (v, a, b) => (v < a ? a : v > b ? b : v), iabs = (v) => (v < 0 ? -v : v), tdiv = (a, b) => (a / b) | 0;
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rnd = (s, m) => { let r = s.rs; r ^= r << 13; r ^= r >>> 17; r ^= r << 5; s.rs = r; return (r >>> 16) % m; };
function isqrt(n) { let r = 0, b = 1 << 30; while (b > n) b >>= 2; while (b) { if (n >= r + b) { n -= r + b; r = (r >> 1) + b; } else r >>= 1; b >>= 2; } return r; }
const SIN = new Int16Array(1024);
for (let i = 0; i < 512; i++) { const v = i * (512 - i), q = Math.min(256, tdiv(v * 4096, 1310720 - 4 * v)); SIN[i] = q; SIN[i + 512] = -q; }
const sin = (a) => SIN[a & 1023], cos = (a) => SIN[(a + 256) & 1023];
const mix = (a, b, k) => { const z = 256 - k; return ((((a & 0xff00ff) * z + (b & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((a & 0xff00) * z + (b & 0xff00) * k) >>> 8) & 0xff00); };

// How much of the way two threads go to each other, by the square of how far apart they are
const NF = 512, PULL = new Int16Array(NF), BEND = new Int16Array(NF), STIFF = new Int16Array(NF);
const together = (i, r) => Math.max(-1400, 2048 - isqrt(tdiv(r << 21, i * 2 + 1)) * 2);
for (let i = 0; i < NF; i++) PULL[i] = together(i, LEN * LEN >> 13);
// one over a root: a corner is round by the first, and a normal is made one long by the second
const RT = new Uint16Array(1024), NRM = new Uint16Array(1024);
for (let i = 0; i < 1024; i++) { RT[i] = Math.min(65535, tdiv(8388608, isqrt((i * 2 + 1) << 15))); NRM[i] = Math.min(65535, tdiv(16777216, isqrt((i * 2 + 1) << 16))); }
// how far two threads can be from each other, squared, by how many there are between, and how much of the way back
const REST = new Int32Array(600), BACK = new Int16Array(512);
for (let i = 0; i < 600; i++) REST[i] = i * ((LEN * LEN) >> 12);
for (let i = 128; i < 512; i++) BACK[i] = 4096 - isqrt(tdiv(256 << 20, i * 2 + 1)) * 4;

// ---- cloths: dark, body and light of a dye
const DYE = [
  [0x40000c, 0xe8102c, 0xffa090], [0x001448, 0x1450ff, 0x9cc8ff], [0x003018, 0x00b464, 0xb4ffc8], [0x280048, 0xa028ff, 0xe8b8ff], [0x482000, 0xff9c0a, 0xffec9c], [0x4c0028, 0xff2c88, 0xffc0dc],
  [0x003040, 0x0ac8dc, 0xc8fcff], [0x38304c, 0xf4ecff, 0xffffff], [0x3c0c00, 0xff5a14, 0xffc896], [0x0c1030, 0x2c3c78, 0x8ca0e0], [0x3c3000, 0xffdc1e, 0xfff8b4], [0x181028, 0x4a3468, 0xb090d8],
];
// the dyes of a cloth, its print, its hem and its lining, and then the wall behind it, far from the light and near, for each way round
const CUTS = [
  [0, 4, 7, 6, 0x031e3a, 0x670fbe, 0x3a3a03, 0x0d9e7a], [1, 7, 10, 5, 0x3a3a03, 0x9e0d9e, 0x03033a, 0x9e0d9e], [2, 10, 7, 8, 0x3a0303, 0x9e550d, 0x3a3a03, 0x3b0fbe], [3, 7, 6, 4, 0x1a030e, 0x9e0d31, 0x3a033a, 0x0d9e9e],
  [4, 0, 7, 1, 0x033a03, 0x0d9e9e, 0x1a030e, 0x1d095a], [5, 7, 10, 2, 0x033a03, 0x0f0fbe, 0x1a0303, 0x7a9e0d], [6, 1, 7, 0, 0x3a0303, 0x9e0d9e, 0x03033a, 0x358435], [7, 0, 1, 0, 0x03033a, 0x0d9e9e, 0x3a0303, 0x3b0fbe],
  [8, 7, 9, 6, 0x033a3a, 0x9e0d9e, 0x3a0303, 0x1d5a09], [10, 1, 5, 3, 0x033a03, 0x0b840b, 0x1e033a, 0x686674], [9, 8, 10, 8, 0x033a3a, 0x7a9e0d, 0x3a033a, 0x7a9e0d], [7, 5, 10, 2, 0x03033a, 0x0f0fbe, 0x3a3a03, 0x0f3bbe],
];
const NC = CUTS.length, TX = 64, ROW = 512, INK = 4; // a dye is a row of 512 lights
function shades(R, o, d) {
  for (let i = 0; i < ROW; i++) { const l = clip(i - 88, 0, 335); R[o + i] = l < 192 ? mix(d[0], d[1], tdiv(l * 4, 3)) : l < 272 ? mix(d[1], d[2], (l - 192) >> 1) : mix(mix(d[1], d[2], 40), d[2], (l - 272) * 4); }
}
function print(s, k) { // the cloth laid flat, 64 by 64
  const T = s.tex, flop = tdiv(s.nth, NC) & 1, dots = (v) => (v & 15) * 2 - 15;
  for (let j = 0; j < INK; j++) shades(s.ramp, j * ROW, DYE[CUTS[s.cut][j < 2 ? j ^ flop : j]]);
  for (let y = 0; y < TX; y++) for (let x = 0; x < TX; x++) {
    const ax = iabs(x * 2 - 63), ay = iabs(y * 2 - 63), m = Math.max(ax, ay); let q = 0;
    if (k === 0) q = m > 48 ? 1 : 0; // a border
    else if (k === 1) { const a = x % 11 < 2, b = y % 11 < 2; q = a && b ? 2 : a || b ? 1 : 0; } // a windowpane
    else if (k === 2) q = x % 8 < 3 ? 1 : 0; // stripes
    else if (k === 3) { const e = dots(x), f = dots(x & 16 ? y + 8 : y); q = e * e + f * f < 58 ? 1 : 0; } // dots
    else if (k === 4) { const h = isqrt(ax * ax + ay * ay); q = h < 12 ? 2 : h < 24 ? 0 : h < 32 ? 1 : h < 48 ? 0 : 1; } // a sun
    else { const d = ax + ay; q = d < 20 ? 2 : d < 30 ? 1 : d < 62 ? 0 : d < 74 ? 1 : 0; } // a scarf
    if (k && m > 57) q = 2; // a hem
    T[y * TX + x] = q * ROW;
  }
}

// ---- the pedestal and the room, a column at a time
const PED0 = 96, LOW = H - PED0, DEPTH = new Int32Array(W * LOW), PED = new Uint8Array(W * LOW); // how near the pedestal is, and how lit: 0 none, to 127 its top, from 128 its side
const near = (y, z) => ((z * CP - y * SP) >> 9) + 10240; // how near something is, 128 to a LED
for (let x = 0; x < W; x++) for (let k = 0; k < LOW; k++) {
  const dx = x * 2 - 63, h2 = 2116 - dx * dx, ey = (PED0 + k - ((YP * CP) >> 16)) * 2; if (h2 <= 0) continue;
  const h = isqrt(h2), d = h >> 1; if (ey < -d) continue;
  if (ey <= d) { PED[x * LOW + k] = 1 + (clip(236 - ((dx * dx) >> 4) - ey * 3, 40, 252) >> 1); DEPTH[x * LOW + k] = (near(YP, ey * 256) - 200) * 65536; }
  else { PED[x * LOW + k] = 128 + (clip(200 - (dx + 63) * 2, 20, 252) >> 1); DEPTH[x * LOW + k] = (near(YP + 4096, h * 128) - 200) * 65536; }
}
const LAMP = [[32, 150, 330, 21], [-20, 30, 330, 25], [32, 44, 300, 40], [84, 90, 330, 25], [32, -30, 330, 21]]; // where the light on the wall comes from, how strong, and how fast it dies away
function room(s) {
  const c = CUTS[s.cut], B = s.bg, p = s.lamp, flop = (tdiv(s.nth, NC) & 1) * 2, dim = c[4 + flop], lit = c[5 + flop], tint = mix(0xc8b8a8, lit, 90);
  for (let x = 0, o = 0; x < W; x++) for (let y = 0; y < H; y++, o++) {
    const e = y < PED0 ? 0 : PED[x * LOW + y - PED0], ax = x - LAMP[p][0], ay = y - LAMP[p][1], g = clip(LAMP[p][2] - (isqrt((ax * ax + ay * ay) << 6) * LAMP[p][3] >> 6), 0, 256);
    B[o] = e ? (e < 128 ? mix(0x20182c, tint, e * 2) : mix(0x100818, 0x80688c, (e - 128) * 2)) : mix(dim, lit, g);
  }
}

// ---- what stands under the cloth: where up to five are, how wide and how tall, in LEDs
const STAND = [[[0, 0, 19, 98]], [[-15, -1, 10, 104], [15, 1, 9, 96]], [[0, -4, 7, 104], [-19, 2, 7, 92], [19, 3, 7, 96]], [[-8, -4, 5, 102], [9, -2, 5, 98], [-23, 4, 5, 88], [23, 3, 5, 92]],
  [[0, -5, 5, 103], [-12, 0, 4, 95], [12, 0, 4, 98], [-24, 4, 4, 88], [24, 4, 4, 91]]];
function newState() {
  const a = () => new Int32Array(NN), b = () => new Int16Array(NN);
  const s = { init: 0, rs: 1, acc: 0, X: a(), Y: a(), Z: a(), OX: a(), OY: a(), OZ: a(), NX: b(), NY: b(), NZ: b(), S: b(), HOLD: new Uint8Array(NN), tex: new Uint16Array(TX * TX), ramp: new Uint32Array(INK * ROW), bg: new Uint32Array(W * H), old: new Uint32Array(W * H),
    t: 0, mid: 0, end: 0, how: 0, nth: 0, next: 0, cut: 0, lamp: 0, flip: 1, hx: 0, hy: 0, vx: 0, T: [], k1: 0, k2: 2, k3: 0, k4: 15, starch: 999 };
  for (let i = 0; i < 5; i++) s.T.push({ x: 0, y: 0, z: 0, w: 0, h: 0, a: 0, a0: 0, c: 256, s: 0, r: 0, tip: 0, ph: 0, turn: 0, k: 100, hop: 0, up: 0, low: 0, v: 0, pin: -1, mx: 0, my: 0, mz: 0, da: 0 });
  return s;
}
function others(s) { // whoever is there next
  s.flip = rnd(s, 2) ? 1 : -1;
  for (const t of s.T) { t.k = 92 + rnd(s, 15); t.a0 = t.a = rnd(s, 1024); t.turn = rnd(s, 1024); t.ph = rnd(s, 1024); t.hop = 60 + rnd(s, 60); t.w = t.h = t.up = t.v = 0; t.pin = -1; }
}
function thrown(s) {
  s.nth++; s.cut = s.nth * 5 % NC; s.lamp = s.nth * 2 % 5; print(s, s.next); s.old.set(s.bg); room(s); s.next = rnd(s, 6);
  s.t = 0; s.mid = 140 + rnd(s, 50); s.end = s.mid + 150 + rnd(s, 60); s.how = rnd(s, 3); others(s);
  const a = rnd(s, 1024), c = cos(a), n = sin(a), tx = rnd(s, 60) - 30, tz = rnd(s, 60) - 30, f = rnd(s, 1024), g = rnd(s, 1024);
  for (let j = 0, q = 0; j < N; j++) for (let i = 0; i < N; i++, q++) {
    const u = (i * 2 - N + 1) * (LEN >> 1), v = (j * 2 - N + 1) * (LEN >> 1), x = (u * c - v * n) >> 8, z = (u * n + v * c) >> 8;
    s.X[q] = s.OX[q] = 8192 + x; s.Z[q] = s.OZ[q] = z; s.HOLD[q] = 0;
    s.Y[q] = -4096 + ((x * tx + z * tz) >> 8) + (sin(i * 62 + f) + sin(j * 53 + g)) * 3; s.OY[q] = s.Y[q] - 700;
  }
}
function starch(s) { s.starch = s.k3; const k = s.k3 + 256, b = (k * k) >> 10; for (let i = 0; i < NF; i++) { const v = together(i, LEN * LEN * 9 >> 16), u = together(i, (LEN * LEN >> 8) * 25 >> 9); BEND[i] = v > 0 ? v : (v * b) >> 8; STIFF[i] = (Math.min(u, 0) * Math.max(s.k3, 0)) >> 8; } }
function stir(s) { // what they do
  const h = s.k4 + 256, P = STAND[s.k2 - 1], gone = (s.t >= s.mid && s.t < s.mid + 34) || (s.how === 2 && s.t > s.end - 44); // they can be gone before the cloth is
  if (s.t === s.mid) others(s);
  const wide = s.k1 < 0 ? -s.k1 >> 2 : 0, high = s.k1 > 0 ? s.k1 >> 3 : 0; // the round ones are stout, the spires tall
  const close = clip(520 - s.t * 3, 256, 380); // once the cloth is on them they draw together, so that it hangs between
  for (let i = 0; i < 5; i++) {
    const t = s.T[i], ox = t.x, oy = t.y, oz = t.z, p = i < s.k2 ? P[i] : null, w = p && !gone ? p[2] * (256 + wide) : 0, tall = p && !gone ? tdiv(p[3] * (256 + high) * t.k, 100) : 0;
    if (s.t === 1 || gone) { t.w = w; t.h = tall; }
    if (s.t === s.mid + 34) { t.w = w; t.h = t.low = tall; } // the next one gets up out of the pedestal
    t.low -= Math.min(560, (t.low >> 3) + 7 & -8);
    t.w += (w - t.w) >> 3; t.h += (tall - t.h) >> 3;
    t.ph += 7 + i;
    const sway = (sin(t.ph) * h) >> 8, nod = (sin(t.ph * 2 + 300) * h) >> 8, bob = (sin(t.ph + (t.ph >> 1) + 200) * h) >> 6;
    if (t.up > 0 || t.v < 0) { t.v += 70; t.up -= t.v; if (t.up <= 0) t.up = t.v = 0; } // it jumps
    else if (--t.hop < 0) { t.hop = 30 + rnd(s, 70); const v = 200 + rnd(s, 200); if (h > 200) { t.v = -((h * v) >> 8); t.up = 1; } }
    if (p) { t.x = 8192 + p[0] * s.flip * close + sway * 2; t.z = p[1] * 256 + nod * 2; }
    t.y = YP - (t.h >> 1) + t.low - t.up - bob;
    const a = t.a0 + ((sin(t.ph + t.turn) * h) >> 9); t.da = (a - t.a) * 3; t.a = a; t.c = cos(a); t.s = sin(a);
    t.mx = t.x - ox; t.my = t.y - oy; t.mz = t.z - oz;
    const e = s.k1, half = Math.min(t.w, t.h >> 1); t.r = (half * (56 - ((e * (e < 0 ? 200 : 20)) >> 8))) >> 8;
    t.tip = e > 0 && t.w > 900 ? (e * clip(256 - tdiv(900 * 256, t.w), 0, 230)) >> 8 : 0;
    if (t.h < 2048 || t.w < 512) t.pin = -1;
  }
}
// ---- the cloth
function pass(s, off, i0, i1, j1, sh, F) { // each thread and the one `off` on, two rows of them that do not touch at a time
  const { X, Y, Z } = s;
  for (let j = 0; j < j1; j++) for (let k = 0; k < 2; k++) for (let i = i0; i < i1; i++) {
    if (off < N - 1 ? (tdiv(i - i0, off) & 1) !== k : k) continue;
    const a = j * N + i, b = a + off, dx = X[b] - X[a], dy = Y[b] - Y[a], dz = Z[b] - Z[a], f = F[Math.min((dx * dx + dy * dy + dz * dz) >>> sh, NF - 1)];
    const mx = (dx * f) >> 12, my = (dy * f) >> 12, mz = (dz * f) >> 12;
    X[a] += mx; Y[a] += my; Z[a] += mz; X[b] -= mx; Y[b] -= my; Z[b] -= mz;
  }
}
function pins(s) { // the thread on the top of each thing stays there, and no other gets farther from it than there is cloth between them
  const { X, Y, Z } = s;
  for (const t of s.T) if (t.pin >= 0) {
    const p = t.pin, x = t.x, y = t.y - (t.h >> 1), z = t.z, pi = p % N, pj = tdiv(p, N);
    X[p] = x; Y[p] = y; Z[p] = z;
    for (let j = 0, q = 0; j < N; j++) for (let i = 0; i < N; i++, q++) {
      const dx = X[q] - x, dy = Y[q] - y, dz = Z[q] - z, m = (dx * dx + dy * dy + dz * dz) >> 12, e = REST[(i - pi) * (i - pi) + (j - pj) * (j - pj)];
      if (m <= e) continue;
      const f = BACK[Math.min(511, tdiv(m << 7, e))]; X[q] -= (dx * f) >> 12; Y[q] -= (dy * f) >> 12; Z[q] -= (dz * f) >> 12;
    }
  }
}
function touch(s, t, last) { // the threads that are inside it come out, and stay with it
  const { X, Y, Z, OX, OY, OZ, HOLD } = s, w = t.w, h = t.h >> 1, c = t.c, n = t.s, r = t.r, flat = w - r, hy = h - r, reach = w + (w >> 1), r2 = r * r, ir = tdiv(1 << 26, Math.max(1, r2 >> 8));
  if (h < 1024 || w < 512) return;
  const slope = tdiv(flat * t.tip, h >> 3); let best = t.pin < 0 && last ? 1200 : 0;
  for (let q = 0; q < NN; q++) {
    const dx = X[q] - t.x, dz = Z[q] - t.z, dy = Y[q] - t.y; if (dy > h || dy < -h || dx > reach || dx < -reach || dz > reach || dz < -reach) continue;
    let lx = (dx * c + dz * n) >> 8, lz = (dz * c - dx * n) >> 8, ly = dy;
    const wide = flat - ((((h - dy) >> 4) * slope) >> 8), ax = iabs(lx) - wide, az = iabs(lz) - wide, ay = iabs(ly) - hy; // a spire is narrower the higher
    if (ax >= r || az >= r || ay >= r) continue;
    if (ax <= 0 && ay <= 0 && az <= 0) { if (dy < 0 && ay + 2048 >= Math.max(ax, az)) ly = -h; else if (ax > az) lx = lx < 0 ? -wide - r : wide + r; else lz = lz < 0 ? -wide - r : wide + r; }
    else {
      const ex = Math.max(ax, 0), ey = Math.max(ay, 0), ez = Math.max(az, 0), d2 = ex * ex + ey * ey + ez * ez; if (d2 >= r2) continue;
      const k = RT[Math.min(1023, ((d2 >> 8) * ir) >> 16)]; // how far it is to go over how far it is, 1024 to one
      if (ex) { const e = wide + Math.min(r, (ex * k) >> 10); lx = lx < 0 ? -e : e; }
      if (ey) { const e = hy + Math.min(r, (ey * k) >> 10); ly = ly < 0 ? -e : e; }
      if (ez) { const e = wide + Math.min(r, (ez * k) >> 10); lz = lz < 0 ? -e : e; }
    }
    if (ly < -hy) { const m = Math.max(iabs(lx), iabs(lz)); if (m < best) { best = m; t.pin = q; } }
    let x = t.x + ((lx * c - lz * n) >> 8), z = t.z + ((lz * c + lx * n) >> 8), y = t.y + ly;
    if (HOLD[q]) { // it goes where the thing under it goes
      x += ((OX[q] + t.mx - ((dz * t.da) >> 9) - x) * 180) >> 8; y += ((OY[q] + t.my - y) * 180) >> 8; z += ((OZ[q] + t.mz + ((dx * t.da) >> 9) - z) * 180) >> 8;
    }
    X[q] = x; Y[q] = y; Z[q] = z; if (last) HOLD[q] = 2;
  }
}
function table(s) {
  const { X, Y, Z, OY, HOLD } = s;
  for (let q = 0; q < NN; q++) if (Y[q] > YP) {
    const dx = X[q] - 8192, dz = Z[q]; if (iabs(dx) >= RP || iabs(dz) >= RP) continue;
    const d2 = (dx * dx + dz * dz) >> 12; if (d2 >= (RP * RP) >> 12) continue;
    if (OY[q] < YP + 256) { Y[q] = YP; HOLD[q] = 2; } else { const k = RT[Math.min(1023, tdiv(d2 << 10, (RP * RP) >> 12))]; X[q] = 8192 + ((dx * k) >> 10); Z[q] = (dz * k) >> 10; }
  }
}
function normals(s) { // which way the cloth faces, and how lit that is: the lamp is up on the left, before it
  const { X, Y, Z, NX, NY, NZ, S } = s;
  for (let j = 0, q = 0; j < N; j++) for (let i = 0; i < N; i++, q++) {
    const a = i ? q - 1 : q, b = i < N - 1 ? q + 1 : q, c = j ? q - N : q, d = j < N - 1 ? q + N : q, su = i && i < N - 1 ? 0 : 1, sv = j && j < N - 1 ? 0 : 1;
    const ux = (X[b] - X[a]) << su, uy = (Y[b] - Y[a]) << su, uz = (Z[b] - Z[a]) << su, vx = (X[d] - X[c]) << sv, vy = (Y[d] - Y[c]) << sv, vz = (Z[d] - Z[c]) << sv;
    let nx = (uy * vz - uz * vy) >> 10, ny = (uz * vx - ux * vz) >> 10, nz = (ux * vy - uy * vx) >> 10;
    if (iabs(nx) + iabs(ny) + iabs(nz) > 40000) { nx >>= 6; ny >>= 6; nz >>= 6; } // pulled far out of shape
    let m = (nx * nx + ny * ny + nz * nz) >> 17; if (m > 1023) { nx >>= 2; ny >>= 2; nz >>= 2; m >>= 4; }
    const k = NRM[Math.min(m, 1023)];
    NX[q] = nx = (nx * k) >> 16; NY[q] = ny = (ny * k) >> 16; NZ[q] = nz = (nz * k) >> 16;
    S[q] = clip((nx * -152 + ny * -118 + nz * 154) >> 3, -8191, 8191);
  }
}
function tick(s) {
  s.t++;
  const { X, Y, Z, OX, OY, OZ, NX, NY, NZ, HOLD, T } = s, off = s.t >= s.end;
  if (s.starch !== s.k3) starch(s);
  stir(s);
  if (s.t === s.end) { s.hx = s.how === 1 ? rnd(s, 2) * (N - 1) : N >> 1; s.hy = s.how === 1 ? rnd(s, 2) * (N - 1) : N >> 1; s.vx = s.how === 1 ? (X[s.hy * N + s.hx] < 8192 ? -90 : 90) : 0; }
  if (off) for (const t of T) t.pin = -1;
  let low = -1;
  const M = (N >> 1) * N + (N >> 1), ax = off ? 0 : (T[0].x - X[M]) >> 5, az = off ? 0 : (T[0].z - Z[M]) >> 5; // it finds them
  for (let j = 0, q = 0; j < N; j++) for (let i = 0; i < N; i++, q++) {
    let vx = X[q] - OX[q], vy = Y[q] - OY[q], vz = Z[q] - OZ[q];
    const nx = NX[q], ny = NY[q], nz = NZ[q], d = (vx * nx + vy * ny + vz * nz) >> 10; // the air it has to push aside
    vx -= ((d * nx) >> 10) + (vx >> 5); vy -= ((d * ny) >> 8) + (vy >> 6); vz -= ((d * nz) >> 10) + (vz >> 5);
    if (HOLD[q]) { HOLD[q]--; vx >>= 1; vz >>= 1; }
    OX[q] = X[q] + ax; OY[q] = Y[q]; OZ[q] = Z[q] + az;
    if (off) { // it is whipped away, and the pull runs out through the cloth from the hand
      const far = Math.max(iabs(i - s.hx), iabs(j - s.hy)); HOLD[q] = 0;
      if (far < (s.t - s.end + 1) * 3) { vy = Math.max(vy - 300, -1100); vx = clip(vx + s.vx, -600, 600); }
    }
    X[q] = OX[q] + vx; Y[q] += vy + 84; Z[q] = OZ[q] + vz;
    low = Math.max(low, Y[q] * CP + Z[q] * SP);
  }
  for (let it = 0; it < 2; it++) {
    if (!it) { pass(s, 3, 0, N - 3, N, 16, BEND); pass(s, 3 * N, 0, N, N - 3, 16, BEND); }
    else if (s.k3 > 0) { pass(s, 5, 0, N - 5, N, 17, STIFF); pass(s, 5 * N, 0, N, N - 5, 17, STIFF); }
    if (!it) { if (s.t & 1) pass(s, N + 1, 0, N - 1, N - 1, 14, PULL); else pass(s, N - 1, 1, N, N - 1, 14, PULL); } // cornerwise, one way at a tick
    pass(s, 1, 0, N - 1, N, 13, PULL); pass(s, N, 0, N, N - 1, 13, PULL);
    if (it) { pins(s); for (const t of T) touch(s, t, it); table(s); }
  }
  normals(s);
  if (off && (low < 0 || s.t > s.end + 70)) { thrown(s); normals(s); } // the last of it has gone out at the top
}
export function setup() {}
export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06], kn = (v) => clip(Math.floor(v * 256 + 0.5), -256, 256);
  s.k1 = kn(kv[0]); s.k2 = clip(Math.floor(kv[1] + 0.5), 1, 5); s.k3 = kn(kv[2]); s.k4 = kn(kv[3]);
  if (!s.init) { s.init = 1; s.rs = rnd32() | 1; s.nth = rnd(s, 120); s.next = rnd(s, 6); thrown(s); normals(s); for (let i = 0; i < 40; i++) tick(s); }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}

// ---- drawing: the cloth is dotted on, close enough to leave no LED out, and every LED keeps the nearest dot: how near in the
// high bits, then which dye and how lit in the low eleven. There are 8 LEDs more all round, so that a dot need not ask where it is.
const EX = 8, COL = H + EX * 2, SEEN = new Int32Array((W + EX * 2) * COL), IN = new Int32Array(17), LINING = new Uint16Array(TX).fill(3 * ROW);
const SX = new Int32Array(NN), SY = new Int32Array(NN), SZ = new Int32Array(NN), LF = new Int32Array(NN), LB = new Int32Array(NN), AT = new Int32Array(NN);
for (let i = 1; i < 17; i++) IN[i] = tdiv(65536, i);
const CELL = tdiv((TX - 1) * 1024, N - 1); // of the print, 1024 to a dot of it
function patch(s, a, i, j) { // four threads, and the cloth between them
  const b = a + 1, c = a + N, d = c + 1, za = SZ[a], zb = SZ[b], zc = SZ[c], zd = SZ[d];
  if (AT[a] < 0 || AT[b] < 0 || AT[c] < 0 || AT[d] < 0) return;
  if (SEEN[AT[a]] >> 16 > za + 150 && SEEN[AT[b]] >> 16 > zb + 150 && SEEN[AT[c]] >> 16 > zc + 150 && SEEN[AT[d]] >> 16 > zd + 150) return; // behind something
  const xa = SX[a], ya = SY[a], ux = SX[b] - xa, uy = SY[b] - ya, vx = SX[c] - xa, vy = SY[c] - ya, tx = SX[d] - SX[c], ty = SY[d] - SY[c], ex = SX[d] - SX[b], ey = SY[d] - SY[b];
  const m = (Math.max(iabs(ux) + iabs(uy), iabs(tx) + iabs(ty)) + 180) >> 8, n = (Math.max(iabs(vx) + iabs(vy), iabs(ex) + iabs(ey)) + 180) >> 8; if (m > 16 || n > 16 || !m || !n) return;
  const face = Math.imul(ux + tx, vy + ey) - Math.imul(uy + ty, vx + ex) | 0, side = face < 0, back = (side ? 1400 : 0) + (iabs(face) < 1500000 ? 1400 : 0), L = side ? LB : LF, im = IN[m], jn = IN[n];
  // from dot to dot along the cloth and across it: where on the panel, how near, and where on the print and how lit
  const wx = (((tx - ux) * jn) >> 16) * im >> 16, wy = (((ty - uy) * jn) >> 16) * im >> 16, mx = (ux * im) >> 16, my = (uy * im) >> 16, nx = (vx * jn) >> 16, ny = (vy * jn) >> 16;
  const zu = ((zb - za + zd - zc) * im) >> 12, zv = ((zc - za + zd - zb) * jn) >> 12, la = L[a], lb = L[b], lc = L[c], ld = L[d], luv = ((((ld - lc - lb + la) * im) >> 12) * jn) >> 16, lv = (((lc - la) * jn) >> 12) + (luv >> 1);
  const cu = (CELL * im) >> 16, cv = (CELL * jn) >> 16, du = zu * 2048, dv = zv * 2048, dw = wx * 65536 + wy | 0, dn = nx * 65536 + ny | 0;
  let q = (xa + ((mx + nx) >> 1)) * 65536 + ya + ((my + ny) >> 1) | 0, step = (mx + (wx >> 1)) * 65536 + my + (wy >> 1) | 0, z = ((za * 3 + zb + zc - zd - back) * 8 + ((zu + zv) >> 1)) * 2048, lu = (((lb - la) * im) >> 12) + (luv >> 1), l = la * 16 + ((lu + lv) >> 1), v = j * CELL + 512 + (cv >> 1);
  const g0 = i * CELL + 512 + (cu >> 1);
  for (let k = 0; k < n; k++) {
    const T = side ? LINING : s.tex, row = side ? 0 : (v >> 10) * TX, dy = du + (lu >> 4);
    for (let e = 0, p = q, y = z + (l >> 4), g = g0; e < m; e++) {
      const o = (p >>> 24) * COL + ((p >> 8) & 255), t = y + T[row + (g >> 10)]; if (t > SEEN[o]) SEEN[o] = t;
      p = p + step | 0; y += dy; g += cu;
    }
    q = q + dn | 0; step = step + dw | 0; z += dv; l += lv; lu += luv; v += cv;
  }
}
export function draw(display, params) {
  const s = params.st, { X, Y, Z, OX, OY, OZ, S } = s, f = tdiv(s.acc * 256, TICK), R = s.ramp;
  SEEN.fill(0);
  for (let x = 0; x < W; x++) for (let k = 0; k < LOW; k++) SEEN[(x + EX) * COL + EX + PED0 + k] = DEPTH[x * LOW + k];
  for (let q = 0; q < NN; q++) {
    const x = OX[q] + (((X[q] - OX[q]) * f) >> 8), y = OY[q] + (((Y[q] - OY[q]) * f) >> 8), z = OZ[q] + (((Z[q] - OZ[q]) * f) >> 8), a = x + EX * 256, b = ((y * CP + z * SP) >> 8) + EX * 256;
    SX[q] = a; SY[q] = b; SZ[q] = near(y, z); AT[q] = a < 320 || a >= (W + EX * 2) * 256 - 320 || b < 320 || b >= COL * 256 - 320 ? -1 : (a >> 8) * COL + (b >> 8);
    LF[q] = clip((S[q] * 3 >> 6) + 74, 24, 496); LB[q] = clip((S[q] * -3 >> 6) + 60, 24, 496);
  }
  // the near end of it first, and then what that hides need not be drawn
  const fj = SZ[(N >> 1)] > SZ[NN - (N >> 1)] ? 0 : N - 2, fi = SZ[(N >> 1) * N] > SZ[(N >> 1) * N + N - 1] ? 0 : N - 2;
  for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { const u = iabs(fi - i), v = iabs(fj - j); patch(s, v * N + u, u, v); }
  for (let x = 0, o = 0; x < W; x++) for (let y = 0; y < H; y++, o++) {
    const B = iabs(x * 2 - 63) < s.t * 5 ? s.bg : s.old; // the last wall parts in the middle like a curtain, and the next is behind it
    const q = (x + EX) * COL + EX + y; let v = SEEN[q] & 2047;
    if (!v) { v = SEEN[q - 1] & 2047; if (!v || !(SEEN[q + 1] & 2047)) { v = SEEN[q - COL] & 2047; if (!(SEEN[q + COL] & 2047)) v = 0; } } // a gap of one LED in the cloth is closed
    else if (v >= 3 * ROW) { // and a lining one LED wide between the cloth and the wall is the cloth's
      const l = SEEN[q - COL] & 2047, r = SEEN[q + COL] & 2047, u = SEEN[q - 1] & 2047, d = SEEN[q + 1] & 2047;
      if (!r && l && l < 3 * ROW) v = l; else if (!l && r && r < 3 * ROW) v = r; else if (!u && d && d < 3 * ROW) v = d; else if (!d && u && u < 3 * ROW) v = u;
    }
    const c = v ? R[v] : B[o]; display.setPixel(x, y, c >>> 16, (c >> 8) & 255, c & 255);
  }
}
