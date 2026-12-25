// ===== Patternflow pattern =====
// Title:   Late Light
// Family:  light
// Fabric:  gobo
// Idea:    Light from a long row of windows slides over a dark floor, the way a lit train throws its windows on the ground at night. Each pane falls small and clear close to the wall and long and soft far out, copper in its middle and deep teal where it gives out.
// Author:  patternflow-lab
// Date:    2026-12-25
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 705; the light of one lamp through a pierced wall on a slanting plane (central projection), with a half shadow that widens as it falls
// Round:   705
// ===============================
// @matrix 64x128
// @knobs Cut=-1..1, Panes=0..4, Leaves=0..1, Fall=-1..1
//
// Knob 1: Cut. What is cut out of the wall. At -1 long slats, so bars of light lie one behind the other; at 0 windows with square panes; past the middle the panes go round, and at 1 the windows are big round ones, each with a cross of bars.
// Knob 2: Panes. How finely a window is divided. At 0 it is one sheet of glass and one broad beam; at 2 a few panes with wide bars; at 4 a close lattice.
// Knob 3: Leaves. The windows give way to leaves. First leaf shadows stir on the panes, then the bars and the wall between the windows go, and at 1 the light comes through the gaps of a tree and lies about in round spots that stir.
// Knob 4: Fall. What the light falls on. At -1 it stands upright on a wall facing the windows and every pane keeps its size; at 0 it lies on the floor; at 1 the lamp is low and the panes run out long and faint.
// Buttons: K1 tap swings the lamp. The light flares, the whole floor of it sways to one side and back, and it settles in a few seconds.

const W = 64, H = 128;
const TICK = 16667; // microseconds, 60 ticks a second
const NZ = 704; // how far down the floor it goes, quarter LEDs
const NV = 736; // eighths of a LED up the wall
const ROW = [20, 14, 24, 18, 22, 15, 27, 15, 20, 23, 13, 22, 18, 24, 15, 14]; // LEDs of glass in the sixteen windows of the wall: 512 LEDs with the wall after each
const WALL = 13;
const HIGH = [54, 54, 54, 45, 54, 36, 54, 54, 54, 54, 45, 54, 54, 54, 45, 54]; // and how high each one is
const GLIDE = 215; // how far the lamp goes by in a tick, 2048ths of a LED
const PANE = [80, 18, 10, 7, 5]; // LEDs across one pane
const BAR = [122, 110, 88, 64, 42]; // half a bar between two, 64ths of a LED
const FIRST = [213, 36, 39, 115, 31, 19, 91, 208]; // where the eight slow angles start, 256ths of a turn
const OPEN = 279500; // and which windows are there then
const DYE = [0x000000, 0x07151a, 0x1c4c54, 0x846a68, 0xe8ae7c, 0xfcecd4];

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
  return { k: [0, 0, 0, 0], want: [0, 0, 0, 0], ph: new Uint32Array(8), off: 0, lap: 0, px: 0, pv: 0, flare: 0, acc: 0, DU: new Int16Array(4096), DV: new Int16Array(NV), GU: new Uint8Array(4096), GV: new Uint8Array(NV), TP: new Int16Array(512), HP: new Int16Array(512), hv: 0, busy: 0, LF: new Uint8Array(8192), SH: new Int16Array(256), F: new Int32Array(NZ + 1), V: new Int32Array(NZ + 1), I: new Int32Array(NZ + 1), R: new Int32Array(NZ + 1), T: new Int32Array(NZ + 1) };
}
// The windows, as how far inside a pane each place along the wall and up it is, Q6 LED, less than nothing on the bars.
function glaze(s, hard) {
  const k1 = s.k[0] >> 8, k2 = clip(((s.k[1] >> 8) + 128) >> 8, 0, 4), k3 = s.k[2] >> 8, slats = k1 < -128 ? 1 : 0;
  const bare = clip((k3 - 80) * 2, 0, 256), melt = 256 - bare, set = (T, i, d) => (T[i] = hard ? d : T[i] + ((d - T[i]) >> 2));
  const thin = k1 < 0 ? 256 + k1 : 256 - (k1 >> 1), gu = slats ? 64 : (((BAR[k2] * thin) >> 8) * melt) >> 8;
  const tall = 256 + clip(-(s.k[3] >> 8), 0, 256);
  const big = k1 > 128 ? 400 : 256, up = slats ? [960, 576, 320, 240, 192][k2] : ([2880, 960, 576, 411, 288][k2] * big) >> 8, gv = ((slats ? up >> 2 : k1 > 0 ? (BAR[k2] * thin) >> 8 : BAR[k2]) * melt) >> 8; // Q6, one pane and the bar over it
  const wall = WALL - ((k1 < 0 ? -k1 * 12 : k1 * 7) >> 8);
  for (let j = 0, i = 0; j < 16; j++) {
    const own = ROW[j] + WALL - wall, wide = own * 64, cols = slats ? 1 : Math.max(1, ((((own * 256) / big | 0) + (PANE[k2] >> 1)) / PANE[k2]) | 0), pane = ((wide / cols) >> 3) << 3;
    // a window gets another height while it is out of sight, half a lap away
    const high = HIGH[(j + (((s.lap * 16 + (s.off >> 16) + 8 - j) >> 4) * 5)) & 15] * 64, top = mix((Math.max(1, ((high + (up >> 1)) / up) | 0) * (up >> 3) * tall) >> 8, 1000, bare);
    for (let u = 0; u < ROW[j] + WALL; u++) set(s.TP, ((i >> 3) + u - (wall >> 1)) & 511, top), set(s.HP, (i >> 3) + u, mix((pane >> 1) - gu, 600, bare)); // it ends halfway along the wall, so the soft edge of the next one ends where that one does
    let w = 0, side = 256 - ((((j * 5) % 7) * 10 * (256 - bare)) >> 8);
    for (let u = 0; u < wide; u += 8, i++, w += 8) {
      if (w >= pane && u + pane <= wide) w -= pane;
      set(s.DU, i, mix((w < pane - w ? w : pane - w) - gu, 300, bare));
      set(s.GU, i, mix(((255 - ((((w * 256) / pane) | 0) * 100 >> 8)) * side) >> 8, 180, bare));
    }
    for (let u = 0; u < wall * 64; u += 8, i++) set(s.DU, i, mix(-Math.min(u, wall * 64 - u) - gu, 300, bare)), set(s.GU, i, 200);
  }
  s.hv = mix((up >> 1) - gv, 600, bare); // how far in the middle of a pane is, where a round window has its cross
  for (let i = 0, w = 0; i < NV; i++, w += 8) {
    if (w >= up) w -= up;
    set(s.DV, i, mix(Math.min(w, up - w) - gv, 300, bare));
    set(s.GV, i, mix(255 - ((((w * 256) / up) | 0) * 80 >> 8), 220, bare));
  }
}
const GO = [1431655, 2008417, 995211, 1318007, 1154000, 640000, 3009721, 2263823]; // how far each slow angle goes in a tick, 2^32ths of a turn: 50, 36, 72, 54, 62, 112, 24 and 32 seconds round
function step(s) {
  const { k, want, ph } = s, by = s.off >> 16;
  for (let i = 0; i < 4; i++) {
    const d = (want[i] - k[i]) >> 2;
    if (d) k[i] += d, s.busy = 40;
  }
  for (let i = 0; i < 8; i++) ph[i] += GO[i];
  s.off += GLIDE;
  if (s.off >= 1048576) s.off -= 1048576, s.lap++;
  // a push sets the lamp swinging, and it comes to rest
  s.pv += (-s.px * 5 - s.pv * 3) >> 9;
  s.px += s.pv;
  if (s.flare) s.flare--;
  // the windows are worked out again while a knob moves and when another one goes by
  if (s.off >> 16 !== by) s.busy = 40;
  if (s.busy) s.busy--, glaze(s, 0);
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
    s.off = OPEN + (rnd32() >>> 19);
    for (let i = 0; i < 4; i++) s.k[i] = s.want[i];
    grow(s.LF);
    glaze(s, 1);
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.pv += s.px < 0 ? 900 : -900, s.flare = 150;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

// Down the floor, every quarter LED: how much of a LED there is one at the window (F, Q10), how high up the wall its light came through (V), how bright it is (I), how sharp its edges (R), and where among the leaves (T).
function cast(s) {
  const { F, V, I, R, T, ph } = s, sw = (i) => sin(ph[i] >>> 16), k4 = s.k[3] >> 8;
  const up = 66 * 256 + ((sw(2) * 3800) >> 14) - (k4 > 0 ? (k4 * 8200) >> 8 : 0), z = 68 * 256 + ((sw(3) * 6000) >> 14); // the lamp, how high and how far behind the wall, Q8 LED
  const tilt = 256 + (k4 > 0 ? (k4 * 180) >> 8 : k4), rise = k4 < 0 ? -k4 : 0; // 256 is a floor, 0 a wall that faces the windows
  const k3 = s.k[2] >> 8, lit = 256 + s.flare, nod = up * 2 + (sin((ph[7] >>> 16) + 9000) >> 6);
  let f = 0, next = 0, sharp = 0;
  for (let i = 0; i <= NZ; i++) {
    const at = i * 64;
    if (i & 1) f = (f + next) >> 1;
    else {
      f = i ? next : Math.floor((z * 16384) / (z + 1536 + rise * 16));
      next = Math.floor((z * 16384) / (z + 1536 + (((at + 128) * tilt) >> 8) + rise * 16));
      sharp = Math.floor(16384 / ((((16384 - f) * 380) >> 14) + ((f * 270) >> 14)));
    }
    F[i] = f >> 4;
    V[i] = clip((((up * (15180 - f)) >> 14) + (rise ? (((20500 - ((at * rise) >> 8)) * rise) >> 8) * f >> 14 : 0)) >> 5, 0, NV - 1);
    I[i] = (((lit * (200 + ((f * 240) >> 14))) >> 8) * Math.min(256, i * 12)) >> 8; // it comes up out of the dark over the first five LEDs
    R[i] = sharp;
    if (k3) T[i] = (nod - ((up * F[i] * 3) >> 11)) & 16383;
  }
}

export function draw(display, params) {
  const s = params.st, { F, V, I, R, T, DU, GU, DV, GV, TP, HP, SH, LF, ph } = s, sw = (i) => sin(ph[i] >>> 16);
  const k1 = s.k[0] >> 8, k3 = s.k[2] >> 8, cut = Math.min(k3 * 4 - 40, 118 + ((k3 * 86) >> 8)), bare = clip((k3 - 80) * 2, 0, 256), round = 40 + (k1 > 0 ? (k1 * 460 * (256 - bare)) >> 16 : 0), cross = k1 > 96 ? 1 : 0, half = (((k1 - 96) * 5) >> 2) - 160, hv = s.hv;
  for (let i = 0; i < 256; i++) SH[i] = SOFT[clip((((i - cut) * (256 + k3)) >> 7) + 128, 0, 256)];
  cast(s);
  const lx = ((sw(0) * 1800 + sw(1) * 1200) >> 14) + s.px, lean = (sw(4) * 6000 + sw(5) * 3000) >> 14, ca = cos(lean), sa = sin(lean);
  const base = (s.off >> 4) + (lx >> 1), wave = (s.off >> 5) + lx + ((sw(6) * 300 + sw(7) * 200) >> 14);
  for (let y = 0; y < H; y++) {
    // along the wall and away from it, Q14 LED, turned about a place under the middle of the panel's top edge
    let X = -32 * ca + (y - 56) * sa, Z = 32 * sa + (y + 2) * ca + 98304;
    for (let x = 0; x < W; x++, X += ca, Z -= sa) {
      const i = Z >> 12;
      if (i < 0 || i >= NZ) continue;
      const v = V[i], f = F[i] + (((F[i + 1] - F[i]) * ((Z >> 4) & 255)) >> 8);
      const q = (((X >> 6) - lx) * f) >> 11, u = ((base + q) >> 4) & 4095, a = DU[u];
      if (a < -140) continue;
      const t = (TP[u >> 3] - v) * 8 - 64, b = t < DV[v] ? t : DV[v];
      if (b < -140) continue;
      let d = a < round && b < round ? round - quick((round - a) * (round - a) + (round - b) * (round - b)) : a < b ? a : b;
      if (cross) d = Math.min(d, HP[u >> 3] - a - half, hv - b - half);
      const c = 128 + ((d * R[i]) >> 6);
      if (c <= 0) continue;
      let gap = 256;
      if (k3) {
        const g = wave + q * 3, j = (g >> 8) & 127, j1 = (j + 1) & 127, r0 = (T[i] >> 8) * 128, r1 = (r0 + 128) & 8191, m = g & 255;
        gap = SH[mix(mix(LF[r0 + j], LF[r0 + j1], m), mix(LF[r1 + j], LF[r1 + j1], m), T[i] & 255)];
        if (!gap) continue;
      }
      let w = ((((c >= 256 ? I[i] : (SOFT[c] * I[i]) >> 8) * GU[u]) >> 8) * GV[v]) >> 8;
      if (k3) w = (w * gap) >> 8;
      const l = LUT[w < 255 ? w : 255];
      if (l) display.setPixel(x, y, l >> 16, (l >> 8) & 255, l & 255);
    }
  }
}
