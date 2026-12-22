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
// in two halves, each half traced along 16 sides and filled between two lines. The first update runs 100 ticks at
// once, so the panel opens in a gust. No libm call runs after setup().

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
constexpr int32_t M = 16;           // corners down one side of an outline
constexpr int32_t EYE = 150 * 256;  // how far off the eye is, 256ths of a LED
constexpr int32_t GAP = 230;        // the width of the cut between two rings
constexpr int32_t HUES = 64, LIGHTS = 64;
// how many sets of colours, and how many ticks each stays. One row of the ramp goes over to the next set SPREAD ticks
// after the last
constexpr int32_t SETS = 6, SET = 2700, SPREAD = 40;
// the outlines: half the width of the plate at 17 heights, -cos(pi j / 16) down it, 4096 the widest
static const int16_t CUTS[5][M + 1] = {
    {0, 79, 312, 690, 1200, 1820, 2529, 3297, 4096, 3297, 2529, 1820, 1200, 690, 312, 79, 0},
    {0, 242, 857, 1637, 2423, 3115, 3648, 3982, 4096, 3982, 3648, 3115, 2423, 1637, 857, 242, 0},
    {0, 799, 1567, 2276, 2896, 3406, 3784, 4017, 4096, 4017, 3784, 3406, 2896, 2276, 1567, 799, 0},
    {0, 111, 357, 702, 1123, 1600, 2115, 2646, 3164, 3625, 3964, 4096, 3934, 3416, 2534, 1352, 0},
    {0, 800, 2000, 2800, 2700, 1600, 2800, 3800, 4096, 3800, 2800, 1600, 2700, 2800, 2000, 800, 0},
};
// how the plates hang: across, down, rings in each
static const int8_t LAYS[5][3] = {{1, 1, 8}, {1, 2, 7}, {1, 3, 6}, {2, 2, 5}, {2, 3, 5}};
// The colours the metal goes through, four at a time: rim to middle on the one face, then on the other, what each goes
// to out of the light, and the evening behind it: above, below, and its glow
static const uint32_t TINTS[SETS][13] = {
    {0xffc83c, 0xff5a28, 0xdc1e64, 0x5a28c8, 0x96f5e1, 0x28d2c8, 0x1478e6, 0x3228a0, 0x780a5a, 0x1e149b, 0x0c1038, 0x32103c, 0x5a2878},
    {0xffa0c8, 0xf03c96, 0x9628d2, 0x3c28be, 0xfae65a, 0x78d23c, 0x149678, 0x0a508c, 0x46148c, 0x0a3264, 0x061e34, 0x0c2850, 0x146e82},
    {0xfff082, 0xf5a01e, 0xe63c1e, 0x96144b, 0xc8a0ff, 0x7850f0, 0x3c32c8, 0x141e82, 0x6e0a32, 0x28147d, 0x1e0a32, 0x3c0f28, 0x78325a},
    {0xb4fa78, 0x32d28c, 0x0a8cb4, 0x283cbe, 0xffbe50, 0xff6e3c, 0xdc2878, 0x7828aa, 0x0a3c82, 0x6e0a50, 0x0a1432, 0x1e1446, 0x32508c},
    {0xffe1b4, 0xff8c50, 0xc83c32, 0x64143c, 0x82ffb4, 0x1eb478, 0x0a6e78, 0x142d6e, 0x500a28, 0x0a2850, 0x04161e, 0x0a2828, 0x1e5a46},
    {0xc8e6ff, 0x5aaaff, 0x3c50e6, 0x46149b, 0xffd26e, 0xff5078, 0xbe1e78, 0x5a148c, 0x140a64, 0x500a3c, 0x12082a, 0x2d0a32, 0x6e2350},
};

float cutK = 0.0f, platesK = 2.0f, twistK = 0.0f, windK = 0.06f;  // where the Lab opens them

static uint32_t* BUF = nullptr;
static uint32_t RAMP[HUES * LIGHTS];
static int16_t SINE[1024], GLINT[512];
static int32_t XO[HH], XI[HH], GX[W], outline[M + 1];
static int32_t ang[48], vel[48], wind[6];
static uint32_t rs = 1, t = 0;
static int32_t acc = 0, k1 = 0, k3 = 0, k4 = 0, lay = 1, np = 2, nr = 7, want = 0, dir = 1, wait = 1;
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
static uint32_t tint(int32_t i, int32_t h) {
  const int32_t at = (int32_t)(t % (uint32_t)(SETS * SET)) + SETS * SET + 1200 - h * SPREAD, n = at / SET;
  return mix(TINTS[n % SETS][i], TINTS[(n + 1) % SETS][i], (uint32_t)clip(at - (n + 1) * SET + 256, 0, 256));
}
// one row of the ramp: a hue from its shade through itself to the white of the lamp in it
static void shades(int32_t h) {
  const int32_t face = h >> 5, q = h & 31, u = 768 - iabs(q * 48 - 768), i = imin(u >> 8, 2);  // through the four and back, 32 rows round
  const uint32_t c = mix(tint(face * 4 + i, q), tint(face * 4 + i + 1, q), (uint32_t)(u - i * 256)), dark = mix(c, tint(8 + face, q), 150);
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
  for (int32_t i = 0; i < 512; i++) GLINT[i] = (int16_t)(27 * 220 / (220 + i * i));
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
      want = dir * (full / 100 * (50 + rnd(100)));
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
    init = true;
    for (int32_t i = 0; i < 100; i++) tick();  // the first gust has them open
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

// One side of an outline a by b, turned (c, si): where it crosses each half row from r to end, into X, and cx where it
// doesn't. An outline is taken twice in a row of LEDs, so what runs level is as smooth as what stands up.
static void trace(int32_t* X, int32_t r, int32_t end, int32_t a, int32_t b, int32_t sd, int32_t c, int32_t si, int32_t cx, int32_t cy) {
  int32_t x0 = 0, y0 = 0;
  for (int32_t j = 0; j <= M; j++) {
    const int32_t x = ((a * outline[j]) >> 12) * sd, y = (b * -SINE[(j * 32 + 256) & 1023]) >> 14;
    const int32_t m = EYE * 4096 / (EYE - ((x * si) >> 14));
    const int32_t x1 = cx + ((((x * c) >> 14) * m) >> 12), y1 = cy + ((y * m) >> 12);
    if (j && y1 > y0) {
      const int32_t to = imin((y1 + 63) >> 7, end);
      if (r < to) {
        for (const int32_t from = (y0 + 63) >> 7; r < from; r++) X[r] = cx;
        const int32_t sl = (x1 - x0) * 256 / (y1 - y0);
        for (int32_t e = (r * 128 + 64 - y0) * sl; r < to; r++, e += sl * 128) X[r] = x0 + (e >> 8);
      }
    }
    x0 = x1;
    y0 = y1;
  }
  for (; r < end; r++) X[r] = cx;
}
static inline int32_t over(int32_t lo, int32_t hi, int32_t X) { return imax(imin(hi, X + 256) - imax(lo, X), 0); }
// a row of a ring, from lo to hi in its upper half and from lp to hp in its lower. What lies past B is the thickness of
// the plate, le bright
static void fill(uint32_t* p, int32_t lo, int32_t hi, int32_t lp, int32_t hp, int32_t B, bool past, const uint32_t* row, int32_t l, int32_t le, int32_t xh, int32_t gl) {
  int32_t X = imax(imin(lo, lp), 0) & ~255;
  const int32_t end = imin(imax(hi, hp), W * 256), way = past ? 256 : -256;
  p += X >> 8;
  for (int32_t t = past ? X + 256 - B : B - X; X < end; X += 256, t += way, p++) {
    const int32_t cov = (over(lo, hi, X) + over(lp, hp, X)) >> 1;
    const int32_t a = imin(l + ((GLINT[iabs(X + 128 - xh) >> 6] * gl) >> 8), LIGHTS - 1);
    *p = mix(*p, row[a + (((le - a) * clip(t, 0, 256)) >> 8)], (uint32_t)cov);
  }
}
// one side of ring k of a plate at (cx, cy), A by B and turned g
static void half(int32_t k, int32_t sd, int32_t g, int32_t cx, int32_t cy, int32_t A, int32_t B, int32_t px, int32_t py, int32_t run) {
  const int32_t si = SINE[(g >> 14) & 1023], c = SINE[((g >> 14) + 256) & 1023];
  const bool near = sd * si >= 0, front = c >= 0;
  const int32_t r0 = imax((cy - B - 600) >> 8, 0), r1 = imin((cy + B + 600) >> 8, H);  // rows it can reach
  if (k < nr - 1) trace(XI, r0 * 2, r1 * 2, A - px + GAP, B - py + GAP, sd, c, si, cx, cy);
  else
    for (int32_t r = r0 * 2; r < r1 * 2; r++) XI[r] = cx;
  trace(XO, r0 * 2, r1 * 2, A, B, sd, c, si, cx, cy);
  // the lamp hangs up to the left. The face turned to us has its light, and its picture where the plate throws it back
  const int32_t nx = front ? -si : si, nz = iabs(c);
  const int32_t l = 17 + clip((nx * -9 + nz * 25) >> 14, 0, 40);
  const int32_t xh = cx + ((nx * 14 + nz * 7) >> 5);  // how far this is from throwing it straight at the eye
  const int32_t face = front ? 0 : 32, hue = k * 16 * 2048 / (nr - 1) + (front ? run : (run * 3) >> 2) + 128 - cy;  // 2048 a row of the ramp
  const bool right = c * sd >= 0;
  // how thick it is: outside the line on the near half, and seen through the cut on the far one
  const int32_t least = (nz * 340) >> 14, thick = (iabs(si) * 330) >> 14, inner = near ? 0 : thick, outer = near ? thick : 0;
  const bool past = near == right;
  const int32_t le = near ? 46 : 34;
  const int32_t *E = near ? XO : XI, *L = right ? XI : XO, *R = right ? XO : XI;
  for (int32_t r = r0; r < r1; r++) {
    int32_t lo = L[r * 2], hi = R[r * 2], lp = L[r * 2 + 1], hp = R[r * 2 + 1];
    if (lo == hi && lp == hp) continue;
    // where the line has a waist the next one in would cut through it, so there is always this much
    if (right) {
      if (lo != cx) lo = imax(imin(lo, hi - least) - inner, cx);
      if (lp != cx) lp = imax(imin(lp, hp - least) - inner, cx);
      if (hi != cx) hi += outer;
      if (hp != cx) hp += outer;
    } else {
      if (hi != cx) hi = imin(imax(hi, lo + least) + inner, cx);
      if (hp != cx) hp = imin(imax(hp, lp + least) + inner, cx);
      if (lo != cx) lo -= outer;
      if (lp != cx) lp -= outer;
    }
    const int32_t h = face + (((hue + r * 256) >> 11) & 31);
    fill(BUF + r * W, lo, hi, lp, hp, (E[r * 2] + E[r * 2 + 1]) >> 1, past, RAMP + h * LIGHTS, l, le, xh, imax(256 - iabs((r - 40) * 3), 0));
  }
}
static inline int32_t bell(int32_t d) { return 256 * 500 / (500 + d * d); }

void draw() {
  if (!BUF) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t gx = 32 + ((22 * SINE[(t >> 3) & 1023u]) >> 14), gy = 64 + ((40 * SINE[((t * 5u) >> 6) & 1023u]) >> 14);
  const uint32_t c0 = tint(10, 16), c1 = tint(11, 16), c2 = tint(12, 16);
  for (int32_t x = 0; x < W; x += 2) GX[x] = bell(x - gx);
  for (int32_t y = 0; y < H; y += 2) {
    const uint32_t c = mix(c0, c1, (uint32_t)(y * 2));
    const int32_t g = bell((y - gy) >> 1);
    uint32_t* p = BUF + y * W;
    for (int32_t x = 0; x < W; x += 2) p[x] = p[x + 1] = mix(c, c2, (uint32_t)((GX[x] * g) >> 8));
    for (int32_t x = 0; x < W; x++) p[x + W] = p[x];
  }
  // what is behind the wires is drawn from the rim in, and what is in front from the middle out
  const int32_t nx = LAYS[lay][0], ny = LAYS[lay][1], a = W * 128 / nx - 200, b = H * 128 / ny - 200;
  const int32_t px = a * 10 / (nr * 10 + 5), py = b * 10 / (nr * 10 + 5);
  for (int32_t q = 0; q < np; q++) {
    const int32_t cx = W * 128 * (2 * (q % nx) + 1) / nx, cy = H * 128 * (2 * (q / nx) + 1) / ny;
    const int32_t* A = ang + q * 8;
    const int32_t run = (int32_t)(t & 0xfffffu) * (-29 - 12 * (q & 3));  // the colours come in along the rings, at a pace of its own on each plate
    for (int32_t k = 0; k < nr; k++) half(k, SINE[(A[k] >> 14) & 1023] < 0 ? 1 : -1, A[k], cx, cy, a - k * px, b - k * py, px, py, run);
    for (int32_t k = nr - 1; k >= 0; k--) half(k, SINE[(A[k] >> 14) & 1023] < 0 ? -1 : 1, A[k], cx, cy, a - k * px, b - k * py, px, py, run);
  }
  const uint32_t* p = BUF;
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++, p++) PFCanvas::setPixel(x, y, (uint8_t)(*p >> 16), (uint8_t)(*p >> 8), (uint8_t)*p);
  PFCanvas::present();
}
}  // namespace RimFirst
