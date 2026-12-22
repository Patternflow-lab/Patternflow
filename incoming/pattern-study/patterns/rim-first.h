// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Rim First
// Author:  patternflow-lab
// Lineage: original, pattern round 667
// Twin:    incoming/pattern-study/patterns/rim-first.js (the JavaScript is the source of truth)
// Round:   667
//
// The device's copy of Rim First, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() takes one 32 KB frame from the heap, and the 16 KB of colours stay in the
// module. A tick is at most forty rings on their wires and one row of 64 colours. A frame is the sky, then every ring
// in two halves, each half traced along 32 sides and filled between two lines. The first update runs about 800 ticks
// at once, so the panel opens in a gust. No libm call runs after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace RimFirst {
const char* NAME = "Rim First";
const char* const KNOB_LABELS[4] = {"Cut", "Plates", "Twist", "Wind"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H, HH = H * 2;
constexpr int32_t TICK = 16667;     // 60 ticks a second
constexpr int32_t M = 32;           // corners down one side of an outline
constexpr int32_t EYE = 150 * 256;  // how far off the eye is, 256ths of a LED
constexpr int32_t GAP = 230;        // the width of the cut between two rings
constexpr int32_t HUES = 64, LIGHTS = 64;
constexpr int32_t HOLD = 2400, FADE = 1024;  // ticks a set of colours stays, and takes to give way to the next
// the outlines: half the width of the plate at 33 heights, -cos(pi j / 32) down it, 4096 the widest
static const int16_t CUTS[5][M + 1] = {
    {0, 20, 79, 176, 312, 484, 690, 930, 1200, 1498, 1820, 2165, 2529, 2907, 3297, 3695, 4096, 3695, 3297, 2907, 2529, 2165, 1820, 1498, 1200, 930, 690, 484, 312, 176, 79, 20, 0},
    {0, 63, 242, 516, 857, 1237, 1637, 2037, 2423, 2785, 3115, 3404, 3648, 3841, 3982, 4067, 4096, 4067, 3982, 3841, 3648, 3404, 3115, 2785, 2423, 2037, 1637, 1237, 857, 516, 242, 63, 0},
    {0, 401, 799, 1189, 1567, 1931, 2276, 2598, 2896, 3166, 3406, 3612, 3784, 3920, 4017, 4076, 4096, 4076, 4017, 3920, 3784, 3612, 3406, 3166, 2896, 2598, 2276, 1931, 1567, 1189, 799, 401, 0},
    {0, 34, 111, 220, 357, 519, 702, 904, 1123, 1356, 1600, 1854, 2115, 2380, 2646, 2909, 3164, 3405, 3625, 3814, 3964, 4061, 4096, 4057, 3934, 3722, 3416, 3018, 2534, 1974, 1352, 687, 0},
    {0, 129, 260, 413, 633, 984, 1515, 2191, 2826, 3117, 2827, 2057, 1348, 1362, 2290, 3526, 4096, 3526, 2290, 1362, 1348, 2057, 2827, 3117, 2826, 2191, 1515, 984, 633, 413, 260, 129, 0},
};
// how the plates hang: across, down, rings in each
static const int8_t LAYS[5][3] = {{1, 1, 8}, {1, 2, 8}, {1, 3, 6}, {2, 2, 5}, {2, 3, 5}};
// The colours the metal goes through, four at a time: rim to middle on the one face, then on the other, what each goes
// to out of the light, and the evening behind it: above, below, and its glow
static const uint32_t TINTS[4][13] = {
    {0xffc83c, 0xff5a28, 0xdc1e64, 0x5a28c8, 0x96f5e1, 0x28d2c8, 0x1478e6, 0x3228a0, 0x780a5a, 0x1e149b, 0x0c1038, 0x32103c, 0x5a2878},
    {0xffa0c8, 0xf03c96, 0x9628d2, 0x3c28be, 0xfae65a, 0x78d23c, 0x149678, 0x0a508c, 0x46148c, 0x0a3264, 0x061e34, 0x0c2850, 0x146e82},
    {0xfff082, 0xf5a01e, 0xe63c1e, 0x96144b, 0xc8a0ff, 0x7850f0, 0x3c32c8, 0x141e82, 0x6e0a32, 0x28147d, 0x1e0a32, 0x3c0f28, 0x78325a},
    {0xb4fa78, 0x32d28c, 0x0a8cb4, 0x283cbe, 0xffbe50, 0xff6e3c, 0xdc2878, 0x7828aa, 0x0a3c82, 0x6e0a50, 0x0a1432, 0x1e1446, 0x32508c},
};

float cutK = 0.0f, platesK = 2.0f, twistK = 0.0f, windK = 0.06f;  // where the Lab opens them

static uint32_t* BUF = nullptr;
static uint32_t RAMP[HUES * LIGHTS];
static int16_t SINE[1024], GLINT[128];
static int32_t XO[HH], XI[HH], GX[W], outline[M + 1];
static int32_t ang[48], vel[48], wind[6];
static uint32_t rs = 1, t = 0;
static int32_t acc = 0, k1 = 0, k3 = 0, k4 = 0, lay = 1, np = 2, nr = 8, want = 0, dir = 1, wait = 60;
static bool init = false, blow = false;

static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static int32_t knob256(float v, int32_t lo, int32_t hi) { return clip(PFMath::ifloor(v * 256.0f), lo, hi); }
static int32_t rnd(int32_t m) {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return (int32_t)(rs >> 16) % m;
}
static inline uint32_t mix(uint32_t a, uint32_t b, uint32_t k) {
  const uint32_t z = 256u - k;
  return ((((a & 0xff00ffu) * z + (b & 0xff00ffu) * k) >> 8) & 0xff00ffu) | ((((a & 0xff00u) * z + (b & 0xff00u) * k) >> 8) & 0xff00u);
}
static uint32_t tint(int32_t i) {
  const int32_t q = (int32_t)(t % (HOLD + FADE));
  const uint32_t n = t / (HOLD + FADE);
  return mix(TINTS[n & 3][i], TINTS[(n + 1) & 3][i], (uint32_t)(clip(q - HOLD, 0, FADE) >> 2));
}
// one row of the ramp: a hue from its shade through itself to the white of the lamp in it
static void shades(int32_t h) {
  const int32_t face = h >> 5, u = (h & 31) * 24, i = face * 4 + (u >> 8);  // 0 to 744 over the three steps
  const uint32_t c = mix(tint(i), tint(i + 1), (uint32_t)(u & 255)), dark = mix(c, tint(8 + face), 150);
  uint32_t* row = RAMP + h * LIGHTS;
  for (int32_t l = 0; l < LIGHTS; l++) {
    const int32_t up = l - 40;
    row[l] = up < 0 ? mix(mix(0, dark, (uint32_t)imin(110 + l * 5, 256)), c, (uint32_t)(l * l * 256 / 1600)) : mix(c, 0xffffffu, (uint32_t)(up * up * 256 / 529));
  }
}

void setup() {
  if (BUF) return;
  BUF = (uint32_t*)PFMem::alloc(N * 4);
  // Bhaskara's sine, 1024 to the turn, Q14
  for (int32_t a = 0; a < 1024; a++) {
    const int32_t p = a & 511, q = p * (512 - p), v = (int32_t)((int64_t)65536 * q / (327680 - q));
    SINE[a] = (int16_t)(a < 512 ? v : -v);
  }
  for (int32_t i = 0; i < 128; i++) GLINT[i] = (int16_t)(27 * 220 / (220 + i * i));
}

static void tick() {
  t++;
  shades((int32_t)(t & 63u));  // the colours drift too slowly to be worth more than one row a tick
  const int32_t n = nr, k = k4 + 256;  // 0..512
  if (--wait <= 0) {
    blow = !blow;
    if (blow) {
      if (rnd(100) < 30) dir = -dir;
      const int32_t full = 40000 + k * 570;  // 16.7 million to the turn, a tick
      want = dir * (full / 100 * (70 + rnd(60)));
      wait = 190 + rnd(190);
    } else {
      want = 0;
      wait = 200 - (k >> 2) + rnd(110);
    }
  }
  wind[0] += (want - wind[0]) >> 5;
  for (int32_t p = 1; p < np; p++) wind[p] += (wind[p - 1] - wind[p]) >> (np < 3 ? 6 : 5);  // it comes down the panel, not everywhere at once
  const int32_t stiff = n * n * 86 / 128, step = k3 * 6000;  // the wire between two rings, and what it is set to
  for (int32_t p = 0; p < np; p++) {
    int32_t *a = ang + p * 8, *s = vel + p * 8;
    const int32_t w = p & 1 ? -wind[p] : wind[p];
    const int32_t calm = clip(256 - (iabs(w) >> 8), 0, 256);
    for (int32_t i = 0; i < n; i++) {
      int32_t f = 0;
      if (i) f += a[i - 1] - a[i] + step;
      if (i < n - 1) f += a[i + 1] - a[i] - step;
      int32_t v = s[i] + (((f >> 8) * stiff) >> 4);
      if (!i) {
        v += ((w - v) >> 8) * 40;
        // flat to us is where it rests, and edge on is where it can't stay
        const int32_t g = SINE[(a[0] >> 13) & 1023] - (SINE[(a[0] >> 12) & 1023] >> 2);
        v -= ((((g * 705) >> 14) * calm) >> 8) * n;
      }
      s[i] = v - (((v >> 4) * 90) >> 8);
    }
    for (int32_t i = 0; i < n; i++) a[i] += s[i];
    const int32_t far = a[0] >> 28;  // whole turns that would run out of room
    if (far > 0 || far < -1)
      for (int32_t i = 0; i < n; i++) a[i] -= far * (1 << 28);
  }
}
// other plates, other rings: each new one starts as one that was there hangs
static void hang(int32_t to) {
  const int32_t op = np, on = nr;
  lay = to;
  np = LAYS[to][0] * LAYS[to][1];
  nr = LAYS[to][2];
  for (int32_t p = 0; p < np; p++) {
    const int32_t q = p % op, sg = (p ^ q) & 1 ? -1 : 1;
    wind[p] = wind[q];
    for (int32_t k = 0; k < nr; k++) {
      const int32_t i = q * 8 + imin(k, on - 1);
      ang[p * 8 + k] = ang[i] * sg;
      vel[p * 8 + k] = vel[i] * sg;
    }
  }
}

void update(float dt, const InputFrame& input) {
  if (!BUF) return;
  PFParams::apply(input, 0, &cutK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &platesK, 1.0f, 5.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &twistK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &windK, -1.0f, 1.0f, 2.0f / 48.0f);
  k1 = knob256(cutK, -256, 256);
  k3 = knob256(twistK, -256, 256);
  k4 = knob256(windK, -256, 256);
  const int32_t to = clip(PFMath::ifloor(platesK + 0.5f), 1, 5) - 1;
  if (!init) {
    rs = esp_random();
    if (!rs) rs = 1;
  }
  if (to != lay) hang(to);
  if (!init) {
    for (int32_t h = 0; h < HUES; h++) shades(h);
    wait = 1;
    init = true;
    for (int32_t i = 0; i < 700; i++) tick();
    while (!blow) tick();
    for (int32_t i = 0; i < 75; i++) tick();
  }
  // the outline, between the two nearest
  const int32_t c = (k1 + 256) * 2, i = imin(c >> 8, 3), f = c - i * 256;
  for (int32_t j = 0; j <= M; j++) outline[j] = (CUTS[i][j] * (256 - f) + CUTS[i + 1][j] * f) >> 8;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// One side of an outline a by b, turned (c, si): where it crosses each half row, into X, and cx where it doesn't. An
// outline is taken twice in a row of LEDs, so what runs level is as smooth as what stands up.
static void trace(int32_t* X, int32_t a, int32_t b, int32_t sd, int32_t c, int32_t si, int32_t cx, int32_t cy) {
  int32_t x0 = 0, y0 = 0;
  for (int32_t r = 0; r < HH; r++) X[r] = cx;
  for (int32_t j = 0; j <= M; j++) {
    const int32_t x = ((a * outline[j]) >> 12) * sd, y = (b * -SINE[(j * 16 + 256) & 1023]) >> 14;
    const int32_t m = EYE * 4096 / (EYE - ((x * si) >> 14));
    const int32_t x1 = cx + ((((x * c) >> 14) * m) >> 12), y1 = cy + ((y * m) >> 12);
    if (j && y1 > y0) {
      const int32_t sl = (x1 - x0) * 256 / (y1 - y0);
      for (int32_t r = imax((y0 + 63) >> 7, 0); r < HH && r * 128 + 64 < y1; r++) X[r] = x0 + (((r * 128 + 64 - y0) * sl) >> 8);
    }
    x0 = x1;
    y0 = y1;
  }
}
static inline int32_t over(int32_t lo, int32_t hi, int32_t X) { return imax(imin(hi, X + 256) - imax(lo, X), 0); }
// a row of LEDs between two lines, from lo to hi in its upper half and from lp to hp in its lower
static void fill(uint32_t* p, int32_t lo, int32_t hi, int32_t lp, int32_t hp, const uint32_t* row, int32_t l, int32_t xh, int32_t gl) {
  lo = clip(lo, 0, W * 256);
  hi = clip(hi, 0, W * 256);
  lp = clip(lp, 0, W * 256);
  hp = clip(hp, 0, W * 256);
  const int32_t e = (imax(hi, hp) + 255) >> 8, in = imax(lo, lp), out = imin(hi, hp) - 256;
  for (int32_t x = imin(lo, lp) >> 8, X = x * 256; x < e; x++, X += 256) {
    const int32_t cov = X >= in && X <= out ? 256 : (over(lo, hi, X) + over(lp, hp, X)) >> 1;
    if (!cov) continue;
    const int32_t g = iabs(X + 128 - xh) >> 6;
    const uint32_t col = row[imin(l + (g < 128 ? (GLINT[g] * gl) >> 8 : 0), LIGHTS - 1)];
    p[x] = cov > 254 ? col : mix(p[x], col, (uint32_t)cov);
  }
}
// one side of ring k of a plate at (cx, cy), A by B and turned g
static void half(int32_t k, int32_t sd, int32_t g, int32_t cx, int32_t cy, int32_t A, int32_t B, int32_t px, int32_t py) {
  const int32_t si = SINE[(g >> 14) & 1023], c = SINE[((g >> 14) + 256) & 1023];
  const bool near = sd * si >= 0, front = c >= 0;
  if (k < nr - 1) trace(XI, A - px + GAP, B - py + GAP, sd, c, si, cx, cy);
  else
    for (int32_t r = 0; r < HH; r++) XI[r] = cx;
  trace(XO, A, B, sd, c, si, cx, cy);
  // the lamp hangs up to the left. The face turned to us has its light, and its picture where the plate throws it back
  const int32_t nx = front ? -si : si, nz = iabs(c);
  const int32_t l = 17 + clip((nx * -9 + nz * 25) >> 14, 0, 40);
  const int32_t xh = cx + ((nx * 14 + nz * 7) >> 5);  // how far this is from throwing it straight at the eye
  const int32_t face = front ? 0 : 32, hue = 4 + k * 22 / (nr - 1);
  const bool right = c * sd >= 0;
  // how thick it is: outside the line on the near half, and seen through the cut on the far one
  const int32_t edge = (iabs(si) * 330) >> 14, e0 = near == right ? 0 : -edge, e1 = e0 + edge, le = near ? 46 : 34;
  const int32_t* E = near ? XO : XI;
  const int32_t to = imin((cy + B + 600) >> 8, H);
  for (int32_t r = imax((cy - B - 600) >> 8, 0); r < to; r++) {
    const int32_t q = r * 2, a = XO[q], b = XI[q], d = XO[q + 1], e = XI[q + 1];
    const uint32_t* row = RAMP + (face + clip(hue + ((r * 256 + 128 - cy) >> 11), 0, 31)) * LIGHTS;
    uint32_t* p = BUF + r * W;
    fill(p, imin(a, b), imax(a, b), imin(d, e), imax(d, e), row, l, xh, 256 - iabs((r - 40) * 3));
    const int32_t u = E[q], v = E[q + 1];
    fill(p, u == cx ? 0 : u + e0, u == cx ? 0 : u + e1, v == cx ? 0 : v + e0, v == cx ? 0 : v + e1, row, le, 0, 0);
  }
}
static inline int32_t bell(int32_t d) { return 256 * 500 / (500 + d * d); }

void draw() {
  if (!BUF) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t gx = 32 + ((22 * SINE[(t >> 3) & 1023u]) >> 14), gy = 64 + ((40 * SINE[((t * 5u) >> 6) & 1023u]) >> 14);
  const uint32_t c0 = tint(10), c1 = tint(11), c2 = tint(12);
  for (int32_t x = 0; x < W; x++) GX[x] = bell(x - gx);
  uint32_t* p = BUF;
  for (int32_t y = 0; y < H; y++) {
    const uint32_t c = mix(c0, c1, (uint32_t)(y * 2));
    const int32_t g = bell((y - gy) >> 1);
    for (int32_t x = 0; x < W; x++) *p++ = mix(c, c2, (uint32_t)((GX[x] * g) >> 8));
  }
  // what is behind the wires is drawn from the rim in, and what is in front from the middle out
  const int32_t nx = LAYS[lay][0], ny = LAYS[lay][1], a = W * 128 / nx - 200, b = H * 128 / ny - 200;
  const int32_t px = a * 10 / (nr * 10 + 5), py = b * 10 / (nr * 10 + 5);
  for (int32_t q = 0; q < np; q++) {
    const int32_t cx = W * 128 * (2 * (q % nx) + 1) / nx, cy = H * 128 * (2 * (q / nx) + 1) / ny;
    const int32_t* A = ang + q * 8;
    for (int32_t k = 0; k < nr; k++) half(k, SINE[(A[k] >> 14) & 1023] < 0 ? 1 : -1, A[k], cx, cy, a - k * px, b - k * py, px, py);
    for (int32_t k = nr - 1; k >= 0; k--) half(k, SINE[(A[k] >> 14) & 1023] < 0 ? -1 : 1, A[k], cx, cy, a - k * px, b - k * py, px, py);
  }
  p = BUF;
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++, p++) PFCanvas::setPixel(x, y, (uint8_t)(*p >> 16), (uint8_t)(*p >> 8), (uint8_t)*p);
  PFCanvas::present();
}
}  // namespace RimFirst
