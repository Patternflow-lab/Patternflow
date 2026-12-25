// ===== Patternflow pattern =====
// Title:   Late Light
// Family:  light
// Fabric:  gobo
// Idea:    A dark room at night, seen as nothing but the light that comes into it: a lamp goes by outside and throws the window across the floor, small and sharp near the sill, long and soft at the far end, and the whole fan of panes swings slowly round as the lamp passes, until the next one comes the other way in another colour.
// Author:  patternflow-lab
// Date:    2026-12-25
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 704; the shadow of a flat screen on a slanting plane from a small lamp (central projection), with the half shadow as wide as the lamp makes it
// Round:   704
// ===============================
// @matrix 64x128
// @knobs Cut=-1..1, Panes=0..4, Leaves=0..1, Low=-1..1
//
// Knob 1: Cut.
// Knob 2: Panes.
// Knob 3: Leaves.
// Knob 4: Low.
// Buttons: K1 tap sends a fast bright lamp past.

const W = 64, H = 128;
const TICK = 16667; // microseconds, 60 ticks a second
const NZ = 704; // quarter LEDs down the floor
const PER = 48; // LEDs from one window to the next
const SU = 1365; // 65536ths of that in one LED
const WIDE = 36; // LEDs of glass in it
const TALL = 33;
const DYE = [0x000000, 0x0b1a1c, 0x28443e, 0x8a8260, 0xdcc08c, 0xfcf0d4];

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
const root = (n) => {
  let r = 0;
  for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= n) r += b;
  return r;
};
const NEAR = new Int32Array(1024); // the root of the top bits of a number, Q8
for (let i = 0; i < 1024; i++) NEAR[i] = root(i * 65536);
const quick = (n) => {
  const s = n < 1024 ? 0 : (23 - Math.clz32(n)) & ~1;
  return (NEAR[n >> s] << (s >> 1)) >> 8;
};
const SOFT = new Int32Array(257); // how much of the lamp shows past an edge, Q8
for (let i = 0; i <= 256; i++) SOFT[i] = (i * i * (768 - 2 * i)) >> 16;
const LUT = new Int32Array(256);
for (let v = 0; v < 256; v++) {
  const g = Math.min(4, Math.floor(v / 51)), f = v - g * 51;
  for (let s = 16; s >= 0; s -= 8) {
    const a = (DYE[g] >> s) & 255, b = (DYE[g + 1] >> s) & 255;
    LUT[v] |= (a + (((b - a) * f * 5) >> 8)) << s;
  }
}
const rnd32 = () => Math.floor(Math.random() * 4294967296);
// Foliage, one tile of it, 128 by 64: smooth noise of two sizes.
function grow(LF) {
  const N = new Uint8Array(128 + 512);
  for (let i = 0; i < 640; i++) N[i] = rnd32() >>> 24;
  const ease = (f, n) => Math.floor((f * f * (3 * n - 2 * f) * 256) / (n * n * n));
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 128; x++) {
      const at = (o, cols, rows, sz) => {
        const i = (x / sz) | 0, j = (y / sz) | 0, fx = ease(x - i * sz, sz), fy = ease(y - j * sz, sz), i1 = (i + 1) % cols, j1 = (j + 1) % rows;
        return mix(mix(N[o + j * cols + i], N[o + j * cols + i1], fx), mix(N[o + j1 * cols + i], N[o + j1 * cols + i1], fx), fy);
      };
      LF[y * 128 + x] = (at(0, 16, 8, 8) * 7 + at(128, 32, 16, 4)) >> 3;
    }
}

function newState() {
  return { A: new Uint8Array(W * H), k: [0, 0, 0, 0], want: [0, 0, 0, 0], ph: new Uint32Array(8), off: 0, px: 0, pv: 0, flare: 0, acc: 0, DU: new Int32Array(1024), DV: new Int32Array(512), GU: new Int32Array(1024), GV: new Int32Array(512), LF: new Uint8Array(8192), SH: new Int32Array(256), F: new Int32Array(NZ + 1), V: new Int32Array(NZ + 1), I: new Int32Array(NZ + 1), R: new Int32Array(NZ + 1), T: new Int32Array(NZ + 1) };
}
// The window, as how far inside a pane each place across it and up it is, Q6 LED, less than nothing on the bars.
function glaze(s, hard) {
  const k1 = s.k[0] >> 8, k2 = s.k[1] >> 8, blind = k1 < 0 ? -k1 : 0, disc = k1 > 0 ? k1 : 0;
  const melt = 256 - Math.min(256, (s.k[2] >> 8) * 2), bare = clip(((s.k[2] >> 8) - 96) * 2, 0, 256);
  const cols = [1, 2, 3, 4, 6][clip((k2 + 128) >> 8, 0, 4)], rows = blind > 128 ? cols * 3 + 1 : [1, 2, 4, 5, 7][clip((k2 + 128) >> 8, 0, 4)];
  const pu = Math.floor((WIDE * 64) / cols), pv = Math.floor((TALL * 64) / rows);
  const gu = ((blind ? 78 - ((blind * 78) >> 8) : 78) * melt) >> 8, gv = ((blind > 128 ? pv >> 2 : 70) * melt) >> 8;
  for (let i = 0; i < 1024; i++) {
    const u = i * 3; // Q6
    let d;
    if (u >= WIDE * 64) d = mix(-Math.min(u - WIDE * 64, PER * 64 - u) - 64, 300, bare), s.GU[i] = 200;
    else {
      const j = Math.min(cols - 1, Math.floor(u / pu)), w = u - j * pu;
      s.GU[i] = blind > 128 ? 256 - Math.floor((u * 110) / (WIDE * 64)) : 256 - Math.floor((w * 110) / pu);
      d = mix(Math.min(w, pu - w) - gu, 300, bare), s.GU[i] = mix(s.GU[i], 220, bare);
      if (blind > 128) d = Math.min(u, WIDE * 64 - u) - 64;
    }
    s.DU[i] = hard ? d : s.DU[i] + ((d - s.DU[i]) >> 2);
  }
  for (let i = 0; i < 512; i++) {
    const v = i * 8 - 512;
    let d;
    if (v < 0) d = v - 64;
    else if (v >= TALL * 64) d = TALL * 64 - v - 64;
    else {
      const j = Math.min(rows - 1, Math.floor(v / pv)), w = v - j * pv;
      s.GV[i] = 256 - Math.floor((w * 90) / pv);
      d = Math.min(w, pv - w) - gv;
    }
    s.DV[i] = hard ? d : s.DV[i] + ((d - s.DV[i]) >> 2);
  }
}
const GO = [1431655, 2008417, 995211, 1318007, 795364, 451003, 3009721, 2263823]; // how far each slow angle goes in a tick, 2^32ths of a turn: 50, 36, 72, 54, 90, 159, 24 and 32 seconds round
function step(s, hard) {
  const { k, want, ph } = s;
  for (let i = 0; i < 4; i++) k[i] += (want[i] - k[i]) >> 2;
  for (let i = 0; i < 8; i++) ph[i] += GO[i] * (i < 2 ? 5 : 1);
  s.off = (s.off + 40) & 65535;
  // a push sets the lamp swinging, and it comes to rest
  s.pv += (-s.px * 5 - s.pv * 3) >> 9;
  s.px += s.pv;
  if (s.flare) s.flare--;
  if (!hard) glaze(s, 0);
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
    for (let i = 0; i < 8; i++) s.ph[i] = rnd32();
    s.off = rnd32() >>> 16;
    for (let i = 0; i < 4; i++) s.k[i] = s.want[i];
    grow(s.LF);
    glaze(s, 1);
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.pv += s.px < 0 ? 900 : -900, s.flare = 150;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s, 0);
}

// Where the light falls. Down the floor, every quarter LED: how much of a LED there is one at the window (F), how high up the window its light came through (V), how bright it is (I) and how sharp its edges (R).
function cast(s) {
  const { A, F, V, I, R, DU, DV, ph } = s, sw = (i) => sin(ph[i] >>> 16);
  const k1 = s.k[0] >> 8, k4 = s.k[3] >> 8;
  const lx = ((sw(0) * 8200 + sw(1) * 3600) >> 14) + s.px, up = 44 * 256 + ((sw(2) * 1100) >> 14) - (k4 > 0 ? (k4 * 4700) >> 8 : 0), z = 58 * 256 + ((sw(3) * 2600) >> 14);
  const lean = (sw(4) * 6000 + sw(5) * 3000) >> 14, ca = cos(lean), sa = sin(lean), lit = 256 + s.flare;
  // tilt: 256 is a floor, 0 a wall that faces the window
  const tilt = clip(256 + k4, 24, 512), rise = 256 - clip(tilt, 0, 256);
  const round = 40 + (k1 > 0 ? (k1 * 330) >> 8 : 0);
  for (let i = 0; i <= NZ; i++) {
    const s8 = i * 64, deep = 6 * 256 + ((s8 * tilt) >> 8) + rise * 20, f = Math.floor((z * 16384) / (z + deep)); // Q14
    F[i] = (f * SU) >> 11; // Q3 of 65536ths of a period for each LED
    const y = 9000 - ((s8 * rise) >> 8) * 1; // how high the place itself is, Q8
    const h = up + (((rise ? mix(0, y, rise) : 0) - ((up * f) >> 14)) | 0) + (rise ? 0 : 0);
    const v = rise ? ((up * (16384 - f)) >> 14) + ((((y * rise) >> 8) * f) >> 14) : (up * (16384 - f)) >> 14; // Q8
    V[i] = clip((v - 2 * 256 + 2048) >> 5, 0, 511);
    const e = (((16384 - f) * 210) >> 14) + ((f * 60) >> 14) + 4; // Q6, the half shadow
    R[i] = Math.floor(16384 / e);
    I[i] = (((lit * (80 + ((f * 290) >> 14))) >> 8) * s.GV[V[i]]) >> 8;
  }
  const base = s.off + ((lx * SU) >> 8), k3 = s.k[2] >> 8, SH = s.SH, LF = s.LF;
  const wave = ((lx * SU) >> 8) + ((sin(s.ph[2] >>> 16) * 900 + sin(s.ph[3] >>> 16) * 700) >> 14) + s.off;
  const nod = (up * 2 + (sin((s.ph[3] >>> 16) + 9000) >> 6)) | 0;
  if (k3) for (let i = 0; i <= NZ; i++) s.T[i] = nod - ((up * F[i] * 2) >> 14) & 16383; // Q8, a tile of 64
  for (let y = 0; y < H; y++) {
    let p = y * W, X = -32 * ca + (y + 2) * sa - 58 * sa, Z = 32 * sa + (y + 2) * ca + 6 * 16384;
    for (let x = 0; x < W; x++, p++, X += ca, Z -= sa) {
      if (Z < 0) continue;
      const i = Z >> 12;
      if (i >= NZ) continue;
      const b = DV[V[i]];
      if (b < -140) continue;
      const f = F[i] + (((F[i + 1] - F[i]) * ((Z >> 4) & 255)) >> 8);
      const q = (((X >> 6) - lx) * f) >> 11, u = ((base + q) >> 6) & 1023, a = DU[u];
      if (a < -140) continue;
      const d = a < round && b < round ? round - quick((round - a) * (round - a) + (round - b) * (round - b)) : a < b ? a : b;
      const c = 128 + ((d * R[i]) >> 6);
      if (c <= 0) continue;
      let w = (((c >= 256 ? 256 : SOFT[c]) * I[i]) >> 8) * s.GU[u] >> 8;
      if (k3) {
        const g = wave + ((q * 192) >> 8), j = (g >> 9) & 127, j1 = (j + 1) & 127, r0 = (s.T[i] >> 8) * 128, r1 = (r0 + 128) & 8191, m = (g >> 1) & 255, n = s.T[i] & 255;
        w = (w * SH[mix(mix(LF[r0 + j], LF[r0 + j1], m), mix(LF[r1 + j], LF[r1 + j1], m), n)]) >> 8;
      }
      A[p] = Math.min(255, w);
    }
  }
}

export function draw(display, params) {
  const s = params.st, { A } = s;
  A.fill(0);
  const k3 = s.k[2] >> 8, cut = 40 + ((k3 * 88) >> 8);
  for (let i = 0; i < 256; i++) s.SH[i] = SOFT[clip(((i - cut) * 4) + 128, 0, 256)];
  cast(s);
  for (let y = 0, p = 0; y < H; y++)
    for (let x = 0; x < W; x++, p++) if (A[p]) display.setPixel(x, y, LUT[A[p]] >> 16, (LUT[A[p]] >> 8) & 255, LUT[A[p]] & 255);
}
