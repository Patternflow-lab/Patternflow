// ===== Patternflow pattern =====
// Title:   Not Quite Set
// Family:  jellytower
// Idea:    Jelly passes on whatever hits it: each one turned out of its mould drops onto the tower, squashes flat and hands the blow down to the jellies below, and every one of them swells, sways and twists in its own time and hands it back up, so the tower never falls and never stands still.
// Author:  patternflow-lab
// Date:    2026-12-22
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 664
// Round:   664
// ===============================
// @matrix 64x128
// @knobs Set=-1..1, Moulds=1..5, Jolt=-1..1, Fruit=-1..1
//
// Knob 1: Set. How far the gelatine has set: at -1 it slumps into wide soft puddings that slosh, at 1 it stands tall and shivers.
// Knob 2: Moulds. How many jellies stand on the panel: at 1 a single giant, at 5 a tall stack of small ones.
// Knob 3: Jolt. How hard they land and how hard the table is knocked: at -1 each is set down by hand, at 1 the whole tower hops apart.
// Knob 4: Fruit. What is set inside: at -1 one plain colour, in the middle poured layers, at 1 clear jelly full of fruit.
//
const W = 64, H = 128;
const TICK = 16667, SUB = 4; // 60 ticks a second, four steps of the springs in each
const NS = 7, NT = 12; // slices in a jelly, and jellies kept
const ONE = 16384; // a LED
const TILT = 36; // how far from above we look, of 256
const RP = 360; // rows of outline kept for one frame
const iabs = (v) => (v < 0 ? -v : v), clip = (v, a, b) => (v < a ? a : v > b ? b : v), tdiv = (a, b) => (a / b) | 0;
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rnd = (s, m) => { let r = s.rs; r ^= r << 13; r ^= r >>> 17; r ^= r << 5; s.rs = r; return (r >>> 16) % m; };
function isqrt(n) { let r = 0, b = 1 << 30; while (b > n) b >>= 2; while (b) { if (n >= r + b) { n -= r + b; r = (r >> 1) + b; } else r >>= 1; b >>= 2; } return r; }
// Bhaskara's sine, 1024 to the turn, Q8, and from it the angle whose sine is i/256
const SIN = new Int16Array(1024), COSU = new Uint8Array(257), ASIN = new Int16Array(257);
for (let i = 0; i < 512; i++) { const v = i * (512 - i), q = tdiv(v * 4096, 1310720 - 4 * v); SIN[i] = Math.min(256, q); SIN[i + 512] = -Math.min(256, q); }
for (let i = 0, a = 0; i <= 256; i++) { COSU[i] = Math.min(255, isqrt(65536 - i * i)); while (a < 256 && SIN[a] < i) a++; ASIN[i] = a; }
// how a wet surface shines by the way it faces round: a sharp light from the left, a sheen beside it, a soft one from the right
const bell = (x, w) => { const q = tdiv(x * x * 256, w * w); return tdiv(65536, 256 + q + tdiv(q * q, 300)); }; // 256 in the middle
const SPA = new Uint16Array(1024), SPC = new Uint16Array(1024);
for (let i = 0; i < 1024; i++) { const a = i - 512; const f = (v) => (v < 14 ? 0 : v); SPA[i] = f(bell(a + 104, 44)); SPC[i] = f(Math.min(256, ((bell(a + 104, 30) * 60) >> 8) + ((bell(a - 196, 44) * 80) >> 8))); }
// moulds: the outline from crown to foot in 16 steps (percent of the foot), how deep the flutes are, how many, how far they swirl, how tall
const MOULDS = [
  { p: [0, 36, 51, 60, 67, 73, 77, 81, 84, 87, 89, 91, 93, 95, 97, 99, 100], d: 240, n: 10, sw: 0, h: 100 },
  { p: [0, 44, 58, 66, 72, 77, 80, 83, 86, 88, 90, 92, 93, 95, 96, 98, 100], d: 256, n: 9, sw: 170, h: 96 },
  { p: [0, 36, 49, 57, 62, 64, 64, 61, 70, 84, 91, 95, 98, 100, 100, 100, 97], d: 220, n: 12, sw: 0, h: 118 },
  { p: [0, 40, 52, 55, 51, 60, 73, 78, 78, 72, 80, 92, 98, 100, 100, 97, 90], d: 0, n: 1, sw: 0, h: 112 },
  { p: [0, 58, 70, 74, 77, 79, 81, 83, 85, 87, 89, 90, 92, 94, 96, 98, 100], d: 0, n: 1, sw: 0, h: 86 },
  { p: [0, 50, 68, 75, 78, 80, 81, 82, 83, 84, 85, 86, 87, 88, 90, 94, 100], d: 256, n: 7, sw: 0, h: 122 },
  { p: [0, 34, 47, 52, 50, 56, 68, 74, 74, 70, 76, 88, 95, 98, 98, 95, 88], d: 230, n: 8, sw: 0, h: 104 },
];
const NM = 7;
// flavours: where the jelly is thin, in between, and deep
const FLAV = [
  [0xff8ca8, 0xff1440, 0x96001e], [0xffe08a, 0xffa000, 0xd25a00], [0xc8ff96, 0x3cdc32, 0x007828], [0x9cd8ff, 0x1478ff, 0x0a1eb4],
  [0xe0aaff, 0xaa28ff, 0x5a0096], [0xffc896, 0xff5a0a, 0xb41e00], [0xa0fff0, 0x00d2be, 0x006478], [0xffffff, 0xf4ecff, 0xa88cdc],
  [0xffb4e6, 0xff3cb4, 0xa00a78], [0xfff89a, 0xffe014, 0xf09600],
];
const NF = 10;
// what is poured into one mould, from the crown down
const POUR = [[0, 7, 0, 7], [3, 7, 3, 6], [2, 7, 8, 0], [0, 5, 1, 9], [4, 8, 7, 8], [6, 3, 4, 3], [5, 8, 7, 0], [9, 2, 6, 2], [8, 4, 3, 4], [1, 7, 5, 7], [2, 9, 7, 2], [0, 8, 4, 0], [7, 6, 7, 3], [4, 0, 5, 1]];
const NPO = 14;
const mix = (a, b, k) => { const z = 256 - k; return ((((a & 0xff00ff) * z + (b & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((a & 0xff00) * z + (b & 0xff00) * k) >>> 8) & 0xff00); };
// a flavour by how much jelly the light came through, in 64 steps; the clearer it is the more of the dark behind shows
const RAMP = new Uint32Array(NF * 64), GLOW = new Uint32Array(NF);
function flavours(clear) {
  for (let f = 0; f < NF; f++) {
    for (let i = 0; i < 64; i++) RAMP[f * 64 + i] = mix(i < 32 ? mix(FLAV[f][0], FLAV[f][1], i * 8) : mix(FLAV[f][1], FLAV[f][2], (i - 32) * 8), 0x180a30, (clear * i) >> 6);
    GLOW[f] = mix(FLAV[f][0], FLAV[f][1], 240);
  }
}
// how far up a slope faces, by how steep it is
const NYT = new Int16Array(1024);
for (let i = 0; i < 1024; i++) { const g = (i - 512) * 4; NYT[i] = bell(clip(tdiv(g * 256, isqrt(65536 + g * g)), -255, 255) - 150, 80); }
const SHADE = 960; // the foot stands in its own shade
// fruit, cut and whole, 16 x 16 with the cover in the top byte
const NFR = 6, FRUIT = new Uint32Array(NFR * 256);
for (let k = 0; k < NFR; k++) for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
  const dx = x * 2 - 15, dy = y * 2 - 15, r2 = dx * dx + dy * dy, r = isqrt(r2 * 256); // 16ths, 240 at the rim
  let c = 0, al = clip((236 - r) * 12, 0, 255);
  const ax = iabs(dx), ay = iabs(dy), dg = iabs(dx + dy), dh = iabs(dx - dy);
  if (k === 0) { const sp = Math.min(ax, ay, tdiv(dg * 3, 4), tdiv(dh * 3, 4)); c = r > 200 ? 0xff7a00 : r > 176 ? 0xffe6b0 : sp < 2 || r < 40 ? 0xffd890 : 0xff9614; }
  else if (k === 1) { const sp = Math.min(ax, ay, tdiv(dg * 3, 4), tdiv(dh * 3, 4)); c = r < 64 ? 0xf4ffd0 : r < 124 && sp < 2 ? 0x143c00 : r > 210 ? 0x50a000 : 0x8ce61e; }
  else if (k === 2) c = (dx + 5) * (dx + 5) + (dy + 5) * (dy + 5) < 14 ? 0xffffff : mix(0xff2846, 0x8c0014, clip((dx + dy + 14) * 8, 0, 256));
  else if (k === 3) { const h = dy < 0 ? r2 - ax * 5 : r2 + ax * ax - 20 + dy * 2; al = clip((172 - h) * 6, 0, 255); c = h > 96 ? 0xff143c : h > 40 ? 0xff7884 : 0xffe6e0; }
  else if (k === 4) c = r < 60 && (dx + dy) & 2 ? 0x141e64 : (dx + 5) * (dx + 5) + (dy + 5) * (dy + 5) < 14 ? 0xc8dcff : mix(0x4664f0, 0x1e1e82, clip((dx + dy + 14) * 8, 0, 256));
  else { const q = Math.min(ax + ay * 3, ay + ax * 3, 64); const e = Math.max(ax, ay) * 3 + Math.min(ax, ay) * 9; al = clip((64 - e) * 10, 0, 255); c = q < 10 ? 0xffffff : 0xfff0b4; }
  FRUIT[k * 256 + y * 16 + x] = ((al << 24) | c) >>> 0;
}
// the same mix for a colour with its cover in the top byte
const mixa = (a, b, k) => { const z = 256 - k; return (((((a & 0xff00ff) * z + (b & 0xff00ff) * k) >>> 8) & 0xff00ff) | (((((a >>> 8) & 0xff00ff) * z + ((b >>> 8) & 0xff00ff) * k) & 0xff00ff00) >>> 0)) >>> 0; };
const NB = 6; // pieces of fruit in one jelly
function newState() {
  const T = [];
  for (let i = 0; i < NT; i++) T.push({
    X: new Int32Array(NS), Y: new Int32Array(NS), A: new Int32Array(NS), VX: new Int32Array(NS), VY: new Int32Array(NS), VA: new Int32Array(NS),
    m: 0, rb: 0, h: 1, sl: 1, q: 256, on: 0, ox: 0, oa: 0, nl: 1, f: new Int32Array(4), thr: 0, turn: 0,
    bk: new Int32Array(NB), ba: new Int32Array(NB), bv: new Int32Array(NB), bd: new Int32Array(NB), bt: new Int32Array(NB), r0: 0, r1: -1, o: 0, head: 0, foot: 0,
  });
  return { init: 0, rs: 1, acc: 0, T, n: 0, cam: 0, camx: 0, next: 60, knock: 200, kt: 0, kdir: 1, kx: 0, ky: 0, lastf: 0, lastm: 0, k1: 0, k2: 512, k3: 0, k4: 15, clear: -1 };
}
const HGT = [88, 43, 32, 25, 20], WID = [31, 27, 24, 21, 18]; // LEDs, by how many are asked for
// a jelly is turned out with its foot at `foot`, on its way down
function spawn(s, foot, vy) {
  const t = s.T.pop(); s.T.unshift(t); if (s.n < NT) s.n++;
  let m; do m = rnd(s, NM); while (m === s.lastm); s.lastm = m; t.m = m;
  const q = clip(s.k2 - 256, 0, 1024), i = Math.min(3, q >> 8), fr = q - i * 256;
  const hh = HGT[i] * 256 + (HGT[i + 1] - HGT[i]) * fr, ww = WID[i] * 256 + (WID[i + 1] - WID[i]) * fr; // Q8
  t.h = tdiv(tdiv(hh * MOULDS[m].h, 100) * (86 + rnd(s, 34)), 100); t.rb = tdiv(ww * (86 + rnd(s, 16)), 100);
  t.sl = tdiv(t.h * 64, NS); // between two slices, Q14
  const u = t.sl >> 10; t.q = clip(tdiv(tdiv(256 * 7744, u * u) * (65 + rnd(s, 90)), 100), 16, 1400); // springs by the slice: 256 where slices are 5.5 LEDs apart
  t.nl = rnd(s, 7) ? 2 + rnd(s, 2) : 4; let bc = 99, bp = 0; // the pouring least like the last one
  for (let q = 0; q < 6; q++) {
    const c = (s.lastf + 1 + rnd(s, NPO - 1)) % NPO; let v = 0;
    for (let a = 0; a < t.nl; a++) for (let b = 0; b < 3; b++) if (POUR[c][a] === POUR[s.lastf][b]) v += b ? 1 : 2;
    if (v < bc) { bc = v; bp = c; }
  }
  s.lastf = bp; for (let j = 0; j < 4; j++) t.f[j] = POUR[bp][j];
  if (m === 4 && rnd(s, 2)) { t.f[0] = 5; t.f[1] = t.f[2] = t.f[3] = 7; t.nl = 4; } // a custard under its caramel
  t.thr = 66 + rnd(s, 184); t.on = 0; t.ox = 0; t.oa = 0; t.turn = rnd(s, 1024);
  for (let j = 0; j < NB; j++) { t.bk[j] = rnd(s, NFR); t.ba[j] = (j * 397 + rnd(s, 120)) & 1023; t.bv[j] = 300 + tdiv(((j * 5) % NB) * 560, NB - 1) + rnd(s, 70); t.bd[j] = 130 + rnd(s, 50); t.bt[j] = j * 45 - 30 + rnd(s, 40); }
  const x = s.T[1].X[0] - tdiv((s.T[1].X[0] - s.camx) * 3, 4) + (rnd(s, 201) - 100) * (30 + ((s.k3 + 256) >> 3)) * 4;
  const vx = (rnd(s, 201) - 100) * (2 + ((s.k3 + 256) >> 6));
  const va = (rnd(s, 201) - 100) * (4 + ((s.k3 + 256) >> 5));
  for (let j = 0; j < NS; j++) { t.X[j] = x; t.Y[j] = foot - (NS - 1 - j) * t.sl - (t.sl >> 1); t.VX[j] = vx; t.VY[j] = vy; t.A[j] = 0; t.VA[j] = va; }
}
function springs(s) {
  const T = s.T, n = s.n, set = s.k1;
  // Set: how fast a sideways shove and a squeeze travel, slices 5.5 LEDs apart
  const KX = 330 + ((set * 230) >> 8), KC = 1150 + ((set * 700) >> 8), DX = 40, DC = 130, G = 46;
  for (let i = 0; i < n; i++) {
    const t = T[i], X = t.X, Y = t.Y, A = t.A, VX = t.VX, VY = t.VY, VA = t.VA, kx = (KX * t.q) >> 8, kc = (KC * t.q) >> 8, half = t.sl >> 1;
    for (let j = 0; j < NS - 1; j++) {
      const c = t.sl - (Y[j + 1] - Y[j]);
      let fy = ((c * kc) >> 14) - (((VY[j + 1] - VY[j]) * DC) >> 14);
      if (c > half) fy += (c - half) >> 2;
      const fx = (((X[j + 1] - X[j]) * kx) >> 14) + (((VX[j + 1] - VX[j]) * DX) >> 14);
      const fa = (((A[j + 1] - A[j]) * kx) >> 14) + (((VA[j + 1] - VA[j]) * DX) >> 14);
      VY[j] -= fy; VY[j + 1] += fy; VX[j] += fx; VX[j + 1] -= fx; VA[j] += fa; VA[j + 1] -= fa;
    }
    const e = NS - 1;
    if (i < n - 1) { // what it stands on
      const u = T[i + 1], r = (t.sl + u.sl) >> 1, c = r - (u.Y[0] - Y[e]), q = (t.q + u.q) >> 1, k = (KX * q) >> 8;
      if (!t.on && c > 0) { t.on = 1; t.ox = X[e] - u.X[0]; t.oa = A[e] - u.A[0]; }
      if (t.on && c < -(ONE + (ONE >> 1))) t.on = 0;
      if (t.on) {
        let fy = ((c * ((KC * q) >> 8)) >> 14) - (((u.VY[0] - VY[e]) * DC) >> 14);
        if (c > r >> 1) fy += (c - (r >> 1)) >> 2;
        const fx = (((u.X[0] + t.ox - X[e]) * k) >> 14) + (((u.VX[0] - VX[e]) * DX) >> 14);
        const fa = (((u.A[0] + t.oa - A[e]) * k) >> 14) + (((u.VA[0] - VA[e]) * DX) >> 14);
        VY[e] -= fy; u.VY[0] += fy; VX[e] += fx; u.VX[0] -= fx; VA[e] += fa; u.VA[0] -= fa;
      }
    } else { VX[e] = s.kx; VY[e] = s.ky; VA[e] = 0; }
    const dy = t.on ? 90 : 0;
    for (let j = 0; j < NS; j++) {
      if (i < n - 1 || j < e) VY[j] += G - ((VY[j] * dy + 8192) >> 14);
      VX[j] -= (VX[j] * 24 + 8192) >> 14; VA[j] -= (VA[j] * 24 + 8192) >> 14;
      X[j] += VX[j]; Y[j] += VY[j]; A[j] += VA[j];
    }
  }
}
function tick(s) {
  s.next--; s.knock--;
  const T = s.T, hard = s.k3 + 256; // 0..512
  if (s.next <= 0) { spawn(s, T[0].Y[0] - 36 * ONE, 700 + hard * 18 + (rnd(s, 6) ? 0 : hard * 12)); s.next = 250 + rnd(s, 130) - (hard >> 2); }
  if (s.knock <= 0) { s.kt = 24; s.kdir = rnd(s, 2) ? 1 : -1; s.knock = 200 + rnd(s, 260) - (hard >> 2); }
  s.kx = s.ky = 0;
  if (s.kt) { s.kt--; const a = 700 + hard * 5; s.kx = s.kt >= 12 ? s.kdir * a : -s.kdir * a; s.ky = s.kt >= 12 ? -(a >> 1) : a >> 1; }
  for (let i = 0; i < SUB; i++) springs(s);
  const top = T[0].on ? T[0] : T[1];
  s.cam += (top.Y[0] - 30 * ONE - s.cam) >> 5; s.camx += (((top.X[0] + T[2].X[0]) >> 1) - s.camx) >> 5;
  while (s.n > 3 && T[s.n - 2].Y[NS - 1] - s.cam > (H + 6) * ONE) s.n--;
  if (s.cam < -(1 << 27)) { const d = s.cam; s.cam = 0; for (let i = 0; i < s.n; i++) for (let j = 0; j < NS; j++) T[i].Y[j] -= d; }
}
export function setup() {}
export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06], kn = (v, lo, hi) => clip(Math.floor(v * 256 + 0.5), lo, hi);
  s.k1 = kn(kv[0], -256, 256); s.k2 = kn(kv[1], 256, 1280); s.k3 = kn(kv[2], -256, 256); s.k4 = kn(kv[3], -256, 256);
  if (!s.init) {
    s.init = 1; s.rs = rnd32() | 1;
    for (let i = 0; i < 9; i++) spawn(s, s.n ? s.T[0].Y[0] - (s.T[0].sl >> 1) : 0, 0);
    s.cam = s.T[0].Y[0] - 30 * ONE;
    for (let i = 0; i < 260; i++) { s.next = 20; tick(s); }
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}
// the outlines of this frame, a row of a jelly's axis to an entry: the middle, half the width and its inverse, how far down the
// jelly, how far round, how it shines, how deep the flutes are, the flavour it starts in, and where in the row the next one begins
const CX = new Int32Array(RP), RR = new Int32Array(RP), IV = new Int32Array(RP), RV = new Int32Array(RP), RA = new Int32Array(RP), RS = new Int32Array(RP), RD = new Int32Array(RP), RL = new Int32Array(RP), RJ = new Int32Array(RP);
const HR = new Int32Array(H), HG = new Int32Array(H), HB = new Int32Array(H), ST = new Int32Array(NS), WALL = new Int32Array(W);
for (let x = 0; x < W; x++) WALL[x] = 190 - iabs(x * 3 - 95);
const PX = new Int32Array(NT * NB), PY = new Int32Array(NT * NB), PZ = new Int32Array(NT * NB), PS = new Int32Array(NT * NB); // where the fruit is, how far round, how big
const ROW = new Uint32Array(W), LS = new Int32Array(W);
function outline(s, t, o) {
  const M = MOULDS[t.m], Y = t.Y, X = t.X, A = t.A, sl = t.sl, cam = s.cam;
  const r0 = Math.max(((Y[0] - (sl >> 1) - cam) >> 14) + 1, -8), r1 = Math.min((Y[NS - 1] + (sl >> 1) - cam) >> 14, H);
  t.r0 = r0; t.r1 = r1; t.o = o; t.head = ((Y[0] - (sl >> 1) - cam) >> 6) - 128; t.foot = ((Y[NS - 1] + (sl >> 1) - cam) >> 6) + 128;
  if (r1 < r0 || o + r1 - r0 >= RP) { t.r1 = r0 - 1; return o; }
  for (let j = 0; j < NS; j++) { const a = j ? j - 1 : 0, b = j < NS - 1 ? j + 1 : j; ST[j] = clip(tdiv((b - a) * sl, Math.max(16, (Y[b] - Y[a]) >> 8)), 150, 640); } // 256 at rest, more where it is squashed
  const flute = 200 + ((s.k1 * 56) >> 8), slope = tdiv(t.rb * 1311, t.h); // Q8 of a rise over a run, with the hundred of the percent in it
  let j = 0, inv = 0, at = -1, lay = -1;
  for (let r = r0; r <= r1; r++, o++) {
    const y = r * ONE + cam;
    while (j < NS - 1 && Y[j + 1] <= y) j++;
    let x = X[j], a = A[j], st = ST[j], v = j * 256 + 128;
    if (at !== j) { at = j; inv = tdiv(1 << 22, Math.max(256, (j < NS - 1 ? Y[j + 1] - Y[j] : sl) >> 4)); }
    if (y < Y[0] || j === NS - 1) v += clip(tdiv(y - Y[j], sl >> 8), -128, 127);
    else { const k = clip((((y - Y[j]) >> 4) * inv) >> 14, 0, 256); v += k; x += ((X[j + 1] - X[j]) >> 8) * k; a += (((A[j + 1] - A[j]) >> 4) * k) >> 4; st += ((ST[j + 1] - st) * k) >> 8; }
    v = tdiv(v * 4, NS); // 0..1023 from the crown to the foot
    const i = v >> 6, p0 = M.p[i], dp = M.p[i + 1] - p0;
    const R = Math.max(200, tdiv(((t.rb * (p0 * 64 + dp * (v & 63))) >> 6) * (150 + ((st * 106) >> 8)), 25600)); // Q8
    CX[o] = 8192 + ((x - s.camx) >> 6); RR[o] = R; IV[o] = tdiv(1 << 24, R); RV[o] = v; RA[o] = ((a >> 6) + t.turn + ((M.sw * v) >> 10)) & 1023;
    RS[o] = NYT[clip(((dp * slope * st) >> 18) + 512, 0, 1023)]; RD[o] = (M.d * Math.min(256, v * 2) * flute) >> 16;
    const l = Math.min(t.nl - 1, (v * t.nl) >> 10);
    RL[o] = l; RJ[o] = 0;
    if (lay >= 0 && l !== lay) { // a new layer began between the last row and this one: it comes in over a row from there
      const v0 = RV[o - 1], b = tdiv((l << 10) + t.nl - 1, t.nl), k = clip(tdiv((b - v0) * 256, Math.max(1, v - v0)), 1, 256);
      RJ[o - 1] = k; RJ[o] = k - 256;
    }
    lay = l;
  }
  return o;
}
function pieces(s, t, b) {
  for (let j = 0; j < NB; j++) {
    PS[b + j] = 0;
    const big = Math.min(256, (s.k4 - t.bt[j]) * 6);
    if (big <= 0 || t.r1 < t.r0) continue;
    let e = t.o; const end = t.o + t.r1 - t.r0; while (e < end && RV[e] < t.bv[j]) e++;
    const a = t.ba[j] + RA[e], z = SIN[(a + 256) & 1023];
    if (z < -150) continue;
    const q = (RR[e] * t.bd[j]) >> 8;
    PX[b + j] = CX[e] + ((q * SIN[a & 1023]) >> 8); PY[b + j] = (t.r0 + e - t.o) * 256 + ((((q * z) >> 8) * TILT) >> 8); PZ[b + j] = z;
    PS[b + j] = (((t.rb * 72) >> 8) * big) >> 8; // half its width, Q8
  }
}
const layers = (s, t) => clip((t.thr - iabs(s.k4 - 15)) * 4, 0, 256);
// one row of one jelly
function body(s, t, i, y) {
  const M = MOULDS[t.m], r0 = t.r0, r1 = t.r1, base = t.o - r0, mn = M.n, y8 = y * 256, band = layers(s, t), F = t.f, f0 = F[0] * 64;
  // the outline is read a little higher than the row, since the front of the round shows lower than its axis
  const o = base + clip(y - 2, r0, r1), cx = CX[o], R = RR[o], iv = IV[o], sg = (R * TILT) >> 8;
  const xa = Math.max(0, (cx - R - 1) >> 8), xb = Math.min(W - 1, (cx + R - 1) >> 8), whole = y8 - sg - t.head >= 256 && t.foot - y8 >= 256;
  let d = xa * 256 + 128 - cx;
  for (let x = xa; x <= xb; x++, d += 256) {
    const ad = iabs(d), u = Math.min(256, (ad * iv) >> 16), cu = COSU[u], yy = y8 - ((sg * cu) >> 8);
    let cov = Math.min(256, R - ad + 128);
    if (!whole) cov = (cov * clip(Math.min(t.foot - yy, yy - t.head), 0, 256)) >> 8;
    LS[x] = 256;
    if (cov <= 0) continue;
    const e = base + Math.max(yy >> 8, r0), a = d < 0 ? -ASIN[u] : ASIN[u], v = RV[e], rd = RD[e];
    // how much jelly the light came through; what comes in at the upper left gathers at the lower right
    let na = a + 512, q = cu;
    if (rd) {
      const fs = (((a + RA[e]) * mn) & 1023) - 512, fb = (((RA[e] + 512 - a) * mn) & 1023) - 512;
      na += (fs * rd) >> 10;
      q = (cu * (256 - ((((fs * fs) >> 10) * rd) >> 9) - ((((fb * fb) >> 10) * rd) >> 10))) >> 8; // thinner in a groove, and in the flutes of the far side seen through it
    }
    q = clip(q - Math.max(0, (((d < 0 ? -u : u) * 130) >> 8) + (((v - 520) * 170) >> 10)), 0, 255) >> 2;
    let c = RAMP[f0 + q];
    if (band) { // the layer it is in, and at a join some of the one above or below
      const l = RL[e], j = RJ[e]; let h = RAMP[F[l] * 64 + q];
      if (j) { const k = (yy & 255) - j; if (j > 0) { if (k > 0) h = mix(h, RAMP[F[l + 1] * 64 + q], k); } else if (k < 256) h = mix(RAMP[F[l - 1] * 64 + q], h, k); }
      c = band < 256 ? mix(c, h, band) : h;
    }
    if (v > SHADE) c = mix(c, 0, v - SHADE);
    const sp = Math.min(256, ((SPA[na & 1023] * RS[e]) >> 8) + SPC[na & 1023]);
    LS[x] = sp;
    if (sp) c = mix(c, 0xffffff, sp);
    ROW[x] = cov < 256 ? mix(ROW[x], c, cov) : c;
  }
  for (let j = i * NB; j < i * NB + NB; j++) if (PS[j]) { // the fruit set in it
    const h = PS[j], fy = tdiv((y8 - PY[j]) * 2048, h) + 1920; // 256 to a sixteenth of it
    if (fy <= -256 || fy >= 4096) continue;
    const z = PZ[j], hw = (h * (150 + ((iabs(z) * 106) >> 8))) >> 8, fa = Math.max(xa + 1, (PX[j] - hw - 256) >> 8), fb = Math.min(xb - 1, (PX[j] + hw + 256) >> 8), step = tdiv(2048 * 256, hw);
    const iy = fy >> 8, wy = fy & 255, deep = 232 - ((256 - z) >> 2), B = t.bk[j - i * NB] * 256;
    let fx = tdiv((fa * 256 + 128 - PX[j]) * 2048, hw) + 1920;
    for (let x = fa; x <= fb; x++, fx += step) {
      if (LS[x] > 255 || fx < 0 || fx >= 3840) continue;
      const ix = fx >> 8, wx = fx & 255, at = B + ix;
      const c0 = iy < 0 ? 0 : mixa(FRUIT[at + iy * 16], FRUIT[at + iy * 16 + 1], wx), c1 = iy > 14 ? 0 : mixa(FRUIT[at + iy * 16 + 16], FRUIT[at + iy * 16 + 17], wx), c = mixa(c0, c1, wy);
      const k = ((((c >>> 24) * deep) >> 8) * (256 - LS[x])) >> 8; // jelly in front of it tints it, and the wet light lies over it
      if (k) ROW[x] = mix(ROW[x], c & 0xffffff, k);
    }
  }
}
export function draw(display, params) {
  const s = params.st, T = s.T, n = s.n;
  const clear = (Math.min(256, iabs(s.k4 - 15)) * 170) >> 8;
  if (clear !== s.clear) { s.clear = clear; flavours(clear); }
  let o = 0; for (let i = 0; i < n; i++) { o = outline(s, T[i], o); pieces(s, T[i], i * NB); }
  // the light the jellies throw on the wall, spread up and down
  HR.fill(0); HG.fill(0); HB.fill(0);
  for (let i = n - 1; i >= 0; i--) { const t = T[i], b = layers(s, t) > 128; for (let r = Math.max(0, t.r0); r <= Math.min(H - 1, t.r1); r++) { const c = GLOW[b ? t.f[RL[t.o + r - t.r0]] : t.f[0]]; HR[r] = (c >> 10) & 0x3fc0; HG[r] = (c >> 2) & 0x3fc0; HB[r] = (c & 255) << 6; } }
  let hr = 0, hg = 0, hb = 0;
  for (let y = 0; y < H; y++) { hr += (HR[y] - hr) >> 3; hg += (HG[y] - hg) >> 3; hb += (HB[y] - hb) >> 3; HR[y] = hr; HG[y] = hg; HB[y] = hb; }
  hr = hg = hb = 0;
  for (let y = H - 1; y >= 0; y--) { hr += (HR[y] - hr) >> 3; hg += (HG[y] - hg) >> 3; hb += (HB[y] - hb) >> 3; HR[y] = hr; HG[y] = hg; HB[y] = hb; }
  for (let y = 0; y < H; y++) {
    // the wall, where no jelly hides it
    let ha = W, hz = W;
    for (let i = 0; i < n; i++) { const t = T[i]; if (y >= t.r0 + 8 && y <= t.r1 - 1) { const e = t.o + y - 2 - t.r0; ha = clip((CX[e] - RR[e] + 512) >> 8, 0, W); hz = clip((CX[e] + RR[e] - 512) >> 8, ha, W); break; } }
    for (let x = 0; x < W; x++) {
      if (x === ha) x = hz;
      if (x < W) { const k = WALL[x]; ROW[x] = ((14 + ((HR[y] * k) >> 14)) << 16) | ((6 + ((HG[y] * k) >> 14)) << 8) | (28 + ((HB[y] * k) >> 14)); }
    }
    for (let i = n - 1; i >= 0; i--) { const t = T[i]; if (t.r1 >= t.r0 && y >= t.r0 && y <= t.r1 + 5) body(s, t, i, y); }
    for (let x = 0; x < W; x++) { const c = ROW[x]; display.setPixel(x, y, c >>> 16, (c >> 8) & 255, c & 255); }
  }
}
