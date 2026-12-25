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
const NV = 736; // eighths of a LED up the wall
const ROW = [18, 12, 22, 16, 20, 13, 25, 13, 18, 21, 11, 20, 16, 22, 13, 12]; // LEDs of glass in the sixteen windows of the wall: 512 LEDs with the wall after each
const WALL = 15;
const HIGH = [45, 27, 45, 36, 45, 18, 45, 36, 45, 45, 27, 45, 36, 45, 18, 45]; // and how high each one is
const GLIDE = 200; // how far the lamp goes by in a tick, 2048ths of a LED
const PANE = [80, 18, 10, 7, 5]; // LEDs across one pane
const BAR = [120, 120, 120, 72, 42]; // half a bar between two, 64ths of a LED
const FIRST = [213, 36, 39, 115, 31, 19, 91, 208];
const OPEN = 7.6;
const DYE = [0x000000, 0x091516, 0x28443e, 0x8a8260, 0xdcc08c, 0xfcf0d4];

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
// Leaves, one tile of them, 128 by 64: how near each place is to the nearest gap between them, 255 in the middle of a gap.
function grow(LF) {
  const N = new Int32Array(384);
  for (let i = 0; i < 128; i++) {
    const r = rnd32();
    N[i * 3] = 64 + ((r & 255) >> 1), N[i * 3 + 1] = 64 + (((r >>> 8) & 255) >> 1), N[i * 3 + 2] = 18 + ((r >>> 16) & 15);
  }
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 128; x++) {
      let most = 0;
      for (let b = -1; b < 2; b++)
        for (let a = -1; a < 2; a++) {
          const c = (x >> 3) + a, r = (y >> 3) + b, n = ((r & 7) * 16 + (c & 15)) * 3, dx = x * 32 - c * 256 - N[n], dy = y * 32 - r * 256 - N[n + 1];
          most = Math.max(most, 255 - ((quick(dx * dx + dy * dy) * N[n + 2]) >> 5));
        }
      LF[y * 128 + x] = most;
    }
}

function newState() {
  return { A: new Uint8Array(W * H), k: [0, 0, 0, 0], want: [0, 0, 0, 0], ph: new Uint32Array(8), off: 0, lap: 0, px: 0, pv: 0, flare: 0, acc: 0, DU: new Int16Array(4096), DV: new Int16Array(NV), GU: new Int16Array(4096), GV: new Int16Array(NV), TP: new Int16Array(4096), LF: new Uint8Array(8192), SH: new Int16Array(256), F: new Int32Array(NZ + 1), V: new Int32Array(NZ + 1), I: new Int32Array(NZ + 1), R: new Int32Array(NZ + 1), T: new Int32Array(NZ + 1) };
}
// The windows, as how far inside a pane each place along the wall and up it is, Q6 LED, less than nothing on the bars.
function glaze(s, hard) {
  const k1 = s.k[0] >> 8, k2 = clip(((s.k[1] >> 8) + 128) >> 8, 0, 4), k3 = s.k[2] >> 8, slats = k1 < -128 ? 1 : 0;
  const melt = 256 - Math.min(256, k3 * 2), bare = clip((k3 - 96) * 2, 0, 256), set = (T, i, d) => (T[i] = hard ? d : T[i] + ((d - T[i]) >> 2));
  const thin = k1 < 0 ? 256 + k1 : 256 - (k1 >> 1), gu = (((BAR[k2] * thin) >> 8) * melt) >> 8;
  const tall = 256 + clip(-(s.k[3] >> 8), 0, 256);
  const up = slats ? [960, 576, 320, 240, 192][k2] : [2880, 960, 576, 411, 288][k2], gv = ((slats ? up >> 2 : k1 > 0 ? (BAR[k2] * thin) >> 8 : BAR[k2]) * melt) >> 8; // Q6, one pane and the bar over it
  const wall = WALL - ((k1 < 0 ? -k1 * 12 : k1 * 7) >> 8);
  for (let j = 0, i = 0; j < 16; j++) {
    const own = ROW[j] + WALL - wall, wide = own * 64, cols = slats ? 1 : Math.max(1, ((own + (PANE[k2] >> 1)) / PANE[k2]) | 0), pane = (wide / cols) | 0;
    // a window gets another height while it is out of sight, half a lap away
    const high = HIGH[(j + (((s.lap * 16 + (s.off >> 16) + 8 - j) >> 4) * 5)) & 15] * 64, top = mix((Math.max(1, ((high + (up >> 1)) / up) | 0) * (up >> 3) * tall) >> 8, 1000, bare);
    for (let u = 0; u < (ROW[j] + WALL) * 8; u++) set(s.TP, i + u, top);
    let w = 0, side = 256 - ((((j * 5) % 7) * 10 * (256 - bare)) >> 8);
    for (let u = 0; u < wide; u += 8, i++, w += 8) {
      if (w >= pane && u + pane <= wide) w -= pane;
      set(s.DU, i, mix((w < pane - w ? w : pane - w) - (slats ? 64 : gu), 300, bare));
      set(s.GU, i, mix(((256 - ((((w * 256) / pane) | 0) * 100 >> 8)) * side) >> 8, 220, bare));
    }
    for (let u = 0; u < wall * 64; u += 8, i++) set(s.DU, i, mix(-Math.min(u, wall * 64 - u) - 64, 300, bare)), set(s.GU, i, 200);
  }
  for (let i = 0, w = 0; i < NV; i++, w += 8) {
    if (w >= up) w -= up;
    set(s.DV, i, mix(Math.min(w, up - w) - gv, 300, bare));
    set(s.GV, i, mix(256 - ((((w * 256) / up) | 0) * 80 >> 8), 220, bare));
  }
}
const GO = [1431655, 2008417, 995211, 1318007, 795364, 451003, 3009721, 2263823]; // how far each slow angle goes in a tick, 2^32ths of a turn: 50, 36, 72, 54, 90, 159, 24 and 32 seconds round
function step(s, hard) {
  const { k, want, ph } = s;
  for (let i = 0; i < 4; i++) k[i] += (want[i] - k[i]) >> 2;
  for (let i = 0; i < 8; i++) ph[i] += GO[i];
  s.off += GLIDE;
  if (s.off >= 1048576) s.off -= 1048576, s.lap++;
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
    // it opens near the same windows each time, with the light leaning in from the right
    for (let i = 0; i < 8; i++) s.ph[i] = (FIRST[i] << 24) + (rnd32() >>> 6);
    s.off = OPEN * 65536 + (rnd32() >>> 18);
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
  const { A, F, V, I, R, T, DU, GU, DV, GV, TP, ph } = s, sw = (i) => sin(ph[i] >>> 16);
  const k1 = s.k[0] >> 8, k4 = s.k[3] >> 8;
  const lx = ((sw(0) * 1800 + sw(1) * 1200) >> 14) + s.px, up = 66 * 256 + ((sw(2) * 3800) >> 14) - (k4 > 0 ? (k4 * 8200) >> 8 : 0), z = 68 * 256 + ((sw(3) * 6000) >> 14);
  const lean = (sw(4) * 6000 + sw(5) * 3000) >> 14, ca = cos(lean), sa = sin(lean), lit = 256 + s.flare;
  // tilt: 256 is a floor, 0 a wall that faces the window
  const tilt = 256 + (k4 > 0 ? (k4 * 180) >> 8 : k4), rise = 256 - clip(tilt, 0, 256);
  const round = 40 + (k1 > 0 ? (k1 * 220) >> 8 : 0);
  for (let i = 0; i <= NZ; i++) {
    const s8 = i * 64, deep = 6 * 256 + ((s8 * tilt) >> 8) + rise * 32, f = Math.floor((z * 16384) / (z + deep)); // Q14
    F[i] = f >> 4; // Q10
    // Q8 LED up the wall from the sill
    V[i] = clip((((up * (15180 - f)) >> 14) + ((((20500 - ((s8 * rise) >> 8)) * rise) >> 8) * f >> 14)) >> 5, 0, NV - 1);
    const e = (((16384 - f) * 380) >> 14) + ((f * 270) >> 14); // Q6, the half shadow
    R[i] = Math.floor(16384 / e);
    I[i] = (lit * (200 + ((f * 240) >> 14))) >> 8;
  }
  const base = (s.off >> 4) + (lx >> 1), k3 = s.k[2] >> 8, SH = s.SH, LF = s.LF;
  const wave = (s.off >> 3) + lx * 2 + ((sin(ph[6] >>> 16) * 300 + sin(ph[7] >>> 16) * 200) >> 14), nod = up * 2 + (sin((ph[7] >>> 16) + 9000) >> 6);
  if (k3) for (let i = 0; i <= NZ; i++) T[i] = (nod - ((up * F[i] * 3) >> 11)) & 16383; // Q8, a tile of 64
  for (let y = 0; y < H; y++) {
    let p = y * W, X = -32 * ca + (y + 2) * sa - 58 * sa, Z = 32 * sa + (y + 2) * ca + 6 * 16384;
    for (let x = 0; x < W; x++, p++, X += ca, Z -= sa) {
      if (Z < 0) continue;
      const i = Z >> 12;
      if (i >= NZ) continue;
      const v = V[i];
            const f = F[i] + (((F[i + 1] - F[i]) * ((Z >> 4) & 255)) >> 8);
      const q = (((X >> 6) - lx) * f) >> 11, u = (((base + q) >> 4)) & 4095, a = DU[u], t = (TP[u] - v) * 8 - 64, b = t < DV[v] ? t : DV[v];
      if (a < -140 || b < -140) continue;
      const d = a < round && b < round ? round - quick((round - a) * (round - a) + (round - b) * (round - b)) : a < b ? a : b;
      const c = 128 + ((d * R[i]) >> 6);
      if (c <= 0) continue;
      let w = ((((c >= 256 ? 256 : SOFT[c]) * I[i]) >> 8) * GU[u] >> 8) * GV[v] >> 8;
      if (k3) {
        const g = wave + q * 3, j = (g >> 8) & 127, j1 = (j + 1) & 127, r0 = (T[i] >> 8) * 128, r1 = (r0 + 128) & 8191, m = g & 255, n = T[i] & 255;
        w = (w * SH[mix(mix(LF[r0 + j], LF[r0 + j1], m), mix(LF[r1 + j], LF[r1 + j1], m), n)]) >> 8;
      }
      A[p] = Math.min(255, w);
    }
  }
}

export function draw(display, params) {
  const s = params.st, { A } = s;
  A.fill(0);
  const k3 = s.k[2] >> 8, cut = 30 + ((k3 * 150) >> 8);
  for (let i = 0; i < 256; i++) s.SH[i] = SOFT[clip(((i - cut) * 4) + 128, 0, 256)];
  cast(s);
  for (let y = 0, p = 0; y < H; y++)
    for (let x = 0; x < W; x++, p++) if (A[p]) display.setPixel(x, y, LUT[A[p]] >> 16, (LUT[A[p]] >> 8) & 255, LUT[A[p]] & 255);
}
