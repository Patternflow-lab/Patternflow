// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Asteria
// Author:  patternflow-lab
// Lineage: asterism in star sapphire, where light scattered by rutile needles lying along the three a-axes of corundum gathers into a band across the cabochon for each set of needles; original code, pattern round 490.
// Twin:    incoming/pattern-study/patterns/asteria.js (the JavaScript is the source of truth)
//
// The device's copy of Asteria, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step, 60 a second, moves the hand, the lamps, the clouds, the flame
// and the torch: a few dozen operations. A frame clears the stars' light
// buffer, then for each lit lamp draws a small box round its pinpoint and
// walks each showing family's ray once across the stone, one column (or row)
// at a time: two projections find the crossing, usually without moving, and
// only the LEDs within a ray's width of it are touched, a multiply, two table
// reads and the three colour adds each. The glow under the lamps is worked out
// on a grid of 17 by 17 points and filled in along each row by adding a step.
// Then each LED reads its zone, height light, needle byte and the light
// buffer: five multiplies. setup() builds the sine, exp, ray and falloff
// tables and allocates 80 KB: the dome factor, the height light (the cloth's
// fold off the stone), coverage and zone, the needles at a nibble a family,
// and the light buffer. No libm call runs, and nothing is allocated after
// setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Asteria {
const char* NAME = "Asteria";
const char* const KNOB_LABELS[4] = {"Habit", "Silk", "Dome", "Zoning"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int32_t W = FRAME_W;
constexpr int32_t H = FRAME_H;
constexpr int32_t N = W * H;
constexpr int32_t TICK = 16667;  // microseconds a step, 60 a second
constexpr int32_t NF = 6;        // needle families: 0, 60, 120 degrees, then 30, 90, 150
constexpr int32_t BASEA = 150;   // the needles are turned this far from the panel's axes
constexpr int32_t NL = 4;        // bulb, window, flame, torch

static const int32_t FANG[NF] = {0, 683, 1365, 341, 1024, 1707};
static const int32_t LCOL[NL][3] = {{255, 206, 150}, {150, 192, 255}, {255, 146, 60}, {228, 236, 255}};
static const int32_t LW[NL] = {14, 18, 11, 12};
static const int32_t ZCOL[5][3] = {{12, 30, 120}, {4, 12, 72}, {84, 112, 212}, {112, 92, 26}, {36, 76, 224}};
static const int32_t ZSILK[5] = {256, 24, 440, 40, 200};
static const int32_t BODY[3] = {18, 40, 150};
static const int32_t MILK[3] = {96, 116, 160};
static const int32_t DOMES[10] = {120, 145, 174, 211, 256, 310, 375, 454, 550, 550};
static const int32_t FREQ[10] = {11, 7, 5, 13, 3, 4, 17, 9, 160, 113};

float habitK = 0.0f, silkK = 2.0f, domeK = 0.0f, zoningK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int16_t EX[1024];
constexpr int32_t RN = 128;  // past this the wings are under a two-hundredth of the ray
constexpr int32_t CN = 96;
static int16_t RAY[RN];
static int16_t FALL[512];
static int16_t CORE[CN];
static int16_t GLOW[512];
static int32_t NX[NF];
static int32_t NY[NF];

static uint16_t* INVS = nullptr;  // 4 over the dome's height, 1024ths
static uint8_t* RIM = nullptr;    // body light by height, 256ths; off the stone, the cloth's
static uint8_t* CZ = nullptr;     // coverage 0..16 and zone << 5
static uint8_t* NM = nullptr;     // needles, two families a byte, rank << 2 | glint
static uint8_t* LB = nullptr;     // the stars' light this frame, clamped at 255 as the LED is

static uint32_t built = 0;
static bool inited = false;
static uint32_t seed = 1;
static uint32_t stone = 1;
static int32_t tacc = 0;
static int32_t k1V = 0, k2V = 4096, k3V = 0, k4V = 245;
static int32_t tt = 0;
static int32_t hx = 0, hy = 0, vx = 0, vy = 0, tx = 0, ty = 0, ht = 0;
static uint32_t ph[10];
static int32_t wl = 150, wt = 150, wn = 300;
static int32_t fl = 256, ft = 256, fn = 0;
static int32_t tq = 0, tn = 0, ta = 0, tsx = 0, tsy = 0, tex = 0, tey = 0;
static int32_t lx[NL], ly[NL], li[NL];

static int32_t ACT[NF];
static int32_t AK[NF];
static int32_t LI[NL], LX[NL], LY[NL], LC[NL * 3];
static int32_t IW[NL];
static int32_t CX[NL], CY[NL];
static int32_t ZC[15];
static int32_t ZS[5];
static int32_t GV[16];
static int32_t SHT[5 * 256];
static int32_t WT[NF * 80];
static int32_t GA[17], GB[17], GR[17];
static int32_t D = 256;
static int32_t WS[NF] = {4096, 4096, 4096, 6554, 6554, 6554};  // how broad each family's rays are, 4096ths
static const int32_t TINT[NF * 3] = {256, 256, 256, 256, 256, 256, 256, 256, 256, 256, 204, 104, 256, 204, 104, 256, 204, 104};
static int32_t nl = 0;


static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t ex(int32_t i) { return i >= 1024 ? 0 : EX[i]; }
static inline uint32_t rnd32() { return esp_random(); }

static bool ready() { return INVS && RIM && CZ && NM && LB; }

static int32_t isqrt(int32_t n) {
  if (n <= 0) return 0;
  int32_t x = n;
  int32_t y = (x + 1) / 2;
  while (y < x) {
    x = y;
    y = (x + n / x) / 2;
  }
  return x;
}

static inline int32_t cloth(int32_t x, int32_t y) {
  return 200 + (SIN[(x * 70 + y * 23 + (SIN[(y * 37) & 4095] >> 6)) & 4095] >> 9);
}

static uint32_t hash(uint32_t a, int32_t b, int32_t c) {
  uint32_t h = a * 374761393u + (uint32_t)b * 668265263u + (uint32_t)c * 2246822507u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return h ^ (h >> 16);
}

static void build(uint32_t sd) {
  int32_t bounds[24];
  int32_t r = 0;
  for (int i = 0; i < 24; i++) {
    r += 48 + (int32_t)((hash(sd, i, 7) >> 20) % 120);
    bounds[i] = r;
  }
  int32_t zt[25];
  for (int i = 0; i < 25; i++) zt[i] = i == 0 ? 4 : (int32_t)((hash(sd, i, 11) >> 22) % 5);
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t p = y * W + x;
      int32_t inside = 0;
      for (int32_t sy = 0; sy < 4; sy++)
        for (int32_t sx = 0; sx < 4; sx++) {
          const int32_t u = (x * 8 + sx * 2 + 1 - 256) * 16;
          const int32_t v = (y * 8 + sy * 2 + 1 - 512) * 8;
          if (((u * u) >> 12) + ((v * v) >> 12) < 4096) inside++;
        }
      const int32_t u = (2 * x + 1 - 64) * 64;
      const int32_t v = (2 * y + 1 - 128) * 32;
      const int32_t r2 = ((u * u) >> 12) + ((v * v) >> 12);
      const int32_t s = r2 >= 4096 ? 0 : isqrt((4096 - r2) << 12);
      INVS[p] = (uint16_t)(16777216 / (s < 900 ? 900 : s));
      RIM[p] = (uint8_t)(36 + ((s * 100) >> 12));
      const int32_t X = 2 * x + 1 - 64;
      const int32_t Y = 2 * y + 1 - 128;
      int32_t d = 0;
      for (int k = 0; k < 3; k++) {
        int32_t m = (X * -NY[k] + Y * NX[k]) >> 11;
        if (m < 0) m = -m;
        if (m > d) d = m;
      }
      int32_t z = 0;
      while (z < 24 && d > bounds[z]) z++;
      CZ[p] = (uint8_t)(inside | (zt[z] << 5));
      if (!inside) RIM[p] = (uint8_t)cloth(x, y);
    }
  memset(NM, 0, 3 * N);
  for (int32_t k = 0; k < NF; k++) {
    const int32_t cx = NX[k];
    const int32_t cy = NY[k];
    for (int32_t y = 0; y < H; y++)
      for (int32_t x = 0; x < W; x++) {
        const int32_t a = (x * cx + y * cy) >> 10;
        const int32_t b = (y * cx - x * cy) >> 10;
        const int32_t row = (b + 8) >> 4;
        const int32_t off = (b + 8) & 15;
        const int32_t across = off < 8 ? off : 16 - off;
        if (across > 5) continue;
        const int32_t shift = (int32_t)(hash(sd, row, k * 31 + 3) >> 26) * 6;
        const int32_t ac = a + 4096 + shift;
        const int32_t cell = ac >> 7;
        const uint32_t h = hash(sd + (uint32_t)k, row, cell);
        const int32_t len = 40 + (int32_t)((h >> 8) & 31);
        const int32_t start = (int32_t)((h >> 16) & 63);
        const int32_t at = (ac & 127) - start;
        if (at < 0 || at > len) continue;
        const int32_t end = at < len - at ? at : len - at;
        int32_t gl = end >= 12 ? 3 : 1 + (end * 2) / 12;
        if (across > 2) gl--;
        if (gl <= 0) continue;
        const int32_t nib = (int32_t)((h >> 30) << 2) | gl;
        const int32_t q = (k >> 1) * N + y * W + x;
        NM[q] |= (uint8_t)((k & 1) ? nib << 4 : nib);
      }
  }
  built = sd;
}

static uint32_t next() {
  uint32_t s = seed;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  seed = s;
  return s;
}
static inline int32_t rndInt(int32_t n) { return (int32_t)(((next() >> 16) * (uint32_t)n) >> 16); }

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(habitK * 4096.0f)));
  k2V = imax(0, imin(8192, PFMath::ifloor(silkK * 2048.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(domeK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(zoningK * 4096.0f)));
}

static inline int32_t sn(uint32_t a) { return SIN[(a >> 12) & 4095]; }

static void lamps() {
  const int32_t gx = (hx >> 4) + ((sn(ph[8]) * 10) >> 14);
  const int32_t gy = (hy >> 4) + ((sn(ph[9]) * 14) >> 14);
  lx[0] = gx - 40 + ((sn(ph[0]) * 120 + sn(ph[1]) * 60) >> 14);
  ly[0] = gy - 30 + ((sn(ph[2]) * 230 + sn(ph[3]) * 90) >> 14);
  li[0] = 256;
  lx[1] = gx + 80 + ((sn(ph[4]) * 70) >> 14);
  ly[1] = gy - 300 + ((sn(ph[5]) * 90) >> 14);
  li[1] = wl;
  lx[2] = gx - 90 + ((sn(ph[6]) * 30) >> 14);
  ly[2] = gy + 250 + ((sn(ph[7]) * 40) >> 14);
  li[2] = (fl * 120) >> 8;
  if (tn > 0) {
    const int32_t f = (ta * 4096) / tn;
    lx[3] = gx + tsx + (((tex - tsx) * f) >> 12);
    ly[3] = gy + tsy + (((tey - tsy) * f) >> 12);
    li[3] = (SIN[(f >> 1) & 4095] * 300) >> 14;
  } else {
    li[3] = 0;
  }
}

static void step() {
  tt++;
  for (int i = 0; i < 10; i++) ph[i] += (uint32_t)(FREQ[i] * 977);
  if (--ht <= 0) {
    const int32_t r = rndInt(8);
    if (r == 0) {
      tx = hx;
      ty = hy;
    } else {
      const int32_t reach = r < 3 ? 4200 : 2000;
      tx = rndInt(2 * reach + 1) - reach;
      ty = rndInt(2 * reach * 2 + 1) - reach * 2;
    }
    ht = 120 + rndInt(400);
  }
  vx += ((tx - hx) >> 7) - ((vx * 20) >> 8);
  vy += ((ty - hy) >> 7) - ((vy * 20) >> 8);
  hx += vx >> 2;
  hy += vy >> 2;
  if (--fn <= 0) {
    ft = 150 + rndInt(130);
    fn = 3 + rndInt(7);
  }
  fl += (ft - fl) >> 2;
  if (--wn <= 0) {
    wt = 60 + rndInt(150);
    wn = 180 + rndInt(500);
  }
  wl += (wt - wl) >> 6;
  if (tn > 0) {
    if (++ta >= tn) {
      tn = 0;
      tq = 1500 + rndInt(2700);
    }
  } else if (--tq <= 0) {
    const int32_t side = rndInt(2) ? 1 : -1;
    tsx = side * (520 + rndInt(200));
    tex = -side * (520 + rndInt(200));
    tsy = rndInt(900) - 450;
    tey = rndInt(900) - 450;
    tn = 170 + rndInt(90);
    ta = 0;
  }
  lamps();
}

static void begin() {
  seed = rnd32() | 1u;
  stone = (next() >> 1) | 1u;
  for (int i = 0; i < 10; i++) ph[i] = next();
  ht = 120 + rndInt(300);
  tq = 600 + rndInt(1800);
  fn = 0;
  ph[0] = 0;
  ph[2] = 0;
  lamps();
}

void setup() {
  {
    const int64_t Q24 = 16777216;
    for (int i = 0; i <= 1024; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 1024;
      const int64_t x2 = (x * x) / Q24;
      int64_t t = Q24 - x2 / 72;
      t = Q24 - ((x2 * t) / Q24) / 42;
      t = Q24 - ((x2 * t) / Q24) / 20;
      t = Q24 - ((x2 * t) / Q24) / 6;
      SIN[i] = (int16_t)((((x * t) / Q24) + 512) / 1024);
    }
    for (int j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
    for (int j = 1; j < 2048; j++) SIN[2048 + j] = (int16_t)(-SIN[j]);
  }
  {
    int64_t e = 16777216;
    for (int i = 0; i < 1024; i++) {
      EX[i] = (int16_t)(e >> 12);
      e = (e * 16517109) / 16777216;
    }
  }
  for (int i = 0; i < RN; i++) {
    const int32_t g = ex((i * i) >> 5);
    const int32_t e = ex(i * 2);
    RAY[i] = (int16_t)((g * 2950 + e * 1146) >> 12);
  }
  for (int i = 0; i < 512; i++) FALL[i] = (int16_t)ex((i * 3) >> 3);
  for (int i = 0; i < CN; i++) CORE[i] = (int16_t)ex(i * 3);
  for (int i = 0; i < 512; i++) GLOW[i] = (int16_t)ex((i * 64) / 70);
  for (int k = 0; k < NF; k++) {
    NX[k] = SIN[(FANG[k] + BASEA + 1024) & 4095];
    NY[k] = SIN[(FANG[k] + BASEA) & 4095];
  }
  if (!INVS) INVS = (uint16_t*)PFMem::alloc(N * sizeof(uint16_t));
  if (!RIM) RIM = (uint8_t*)PFMem::alloc(N);
  if (!CZ) CZ = (uint8_t*)PFMem::alloc(N);
  if (!NM) NM = (uint8_t*)PFMem::alloc(3 * N);
  if (!LB) LB = (uint8_t*)PFMem::alloc(3 * N);
  built = 0;
  inited = false;
  tacc = 0;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &habitK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &silkK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &domeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &zoningK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    begin();
  }
  if (built != stone) build(stone);
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

static void glowRow(int32_t* dst, int32_t j) {
  const int32_t y = imin(8 * j, H - 1);
  const int32_t gyq = 16 * j - 127;
  for (int32_t b = 0; b < 17; b++) {
    const int32_t x = imin(4 * b, W - 1);
    const int32_t m = ((int32_t)INVS[y * W + x] * D) >> 8;
    const int32_t gx = ((8 * b - 63) * m) >> 10;
    const int32_t gy = (gyq * m) >> 10;
    int32_t glow = 0;
    for (int32_t i = 0; i < nl; i++) {
      const int32_t dx = gx - LX[i];
      const int32_t dy = gy - LY[i];
      int32_t d2 = dx * dx + dy * dy;
      if (d2 > 67108864) d2 = 67108864;
      const int32_t gi = d2 >> 9;
      if (gi < 512) glow += (GLOW[gi] * LI[i]) >> 8;
    }
    dst[b] = glow;
  }
}

static inline void addLight(int32_t p, int32_t v, int32_t fr, int32_t fg, int32_t fb) {
  uint8_t* q = LB + 3 * p;
  int32_t r = q[0] + ((v * fr) >> 16);
  q[0] = (uint8_t)(r > 255 ? 255 : r);
  r = q[1] + ((v * fg) >> 16);
  q[1] = (uint8_t)(r > 255 ? 255 : r);
  r = q[2] + ((v * fb) >> 16);
  q[2] = (uint8_t)(r > 255 ? 255 : r);
}

static inline int32_t clampi(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }

static void core(int32_t i) {
  int32_t X = 0, Y = 0;
  for (int r = 0; r < 3; r++) {
    const int32_t px = clampi((X + 63) >> 1, 0, W - 1);
    const int32_t py = clampi((Y + 127) >> 1, 0, H - 1);
    const int32_t m = ((int32_t)INVS[py * W + px] * D) >> 8;
    X = (LX[i] * 1024) / m;
    Y = (LY[i] * 1024) / m;
  }
  const int32_t cx = (X + 63) >> 1;
  const int32_t cy = (Y + 127) >> 1;
  CX[i] = cx;
  CY[i] = cy;
  const int32_t pc = clampi(cx, 0, W - 1) + clampi(cy, 0, H - 1) * W;
  const int32_t rad = 20480 / (((int32_t)INVS[pc] * D) >> 8) + 1;
  const int32_t lv = LI[i];
  const int32_t fr = (lv * LC[i * 3]) >> 5;
  const int32_t fg = (lv * LC[i * 3 + 1]) >> 5;
  const int32_t fb = (lv * LC[i * 3 + 2]) >> 5;
  const int32_t y0 = imax(0, cy - rad), y1 = imin(H - 1, cy + rad);
  const int32_t x0 = imax(0, cx - rad), x1 = imin(W - 1, cx + rad);
  for (int32_t y = y0; y <= y1; y++)
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t p = y * W + x;
      if ((CZ[p] & 31) == 0) continue;
      const int32_t m = ((int32_t)INVS[p] * D) >> 8;
      const int32_t dx = (((2 * x + 1 - 64) * m) >> 10) - LX[i];
      const int32_t dy = (((2 * y + 1 - 128) * m) >> 10) - LY[i];
      const int32_t ci = (dx * dx + dy * dy) >> 4;
      if (ci >= CN) continue;
      addLight(p, CORE[ci], fr, fg, fb);
    }
}

static inline int32_t proj(int32_t p, int32_t x, int32_t y, int32_t nx, int32_t ny, int32_t c) {
  const int32_t m = ((int32_t)INVS[p] * D) >> 8;
  return (((2 * x + 1 - 64) * m) >> 10) * nx + (((2 * y + 1 - 128) * m) >> 10) * ny - c;
}

static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }

static void ray(int32_t i, int32_t j) {
  const int32_t k = AK[j];
  const int32_t nx = NX[k];
  const int32_t ny = NY[k];
  const bool cols = iabs(ny) >= iabs(nx);
  const int32_t c = LX[i] * nx + LY[i] * ny;
  const int32_t iw = (IW[i] * 4096) / WS[k];
  const int32_t lim = ((((RN << 14) - 1) / iw) + 1) << 10;
  const int32_t lv = LI[i];
  const int32_t* wt = WT + j * 80;
  const uint8_t* plane = NM + (k >> 1) * N;
  const bool hi = (k & 1) != 0;
  const int32_t steps = cols ? W : H;
  const int32_t vmax = cols ? H - 1 : W - 1;
  const int32_t sv = cols ? W : 1;
  int32_t e = clampi(cols ? CY[i] : CX[i], 0, vmax - 1);
  for (int32_t u = 0; u < steps; u++) {
    const int32_t su = cols ? u : u * W;
    int32_t pa = cols ? proj(su + e * sv, u, e, nx, ny, c) : proj(su + e, e, u, nx, ny, c);
    int32_t pb = cols ? proj(su + (e + 1) * sv, u, e + 1, nx, ny, c) : proj(su + e + 1, e + 1, u, nx, ny, c);
    if (pa != 0 && (pa < 0) == (pb < 0)) {
      const bool down = iabs(pa) < iabs(pb);
      bool found = false;
      while (down ? e > 0 : e < vmax - 1) {
        if (down) {
          e--;
          pb = pa;
          pa = cols ? proj(su + e * sv, u, e, nx, ny, c) : proj(su + e, e, u, nx, ny, c);
          if (pa == 0 || (pa < 0) != (pb < 0)) {
            found = true;
            break;
          }
          if (iabs(pa) >= iabs(pb)) break;
        } else {
          e++;
          pa = pb;
          pb = cols ? proj(su + (e + 1) * sv, u, e + 1, nx, ny, c) : proj(su + e + 1, e + 1, u, nx, ny, c);
          if (pa == 0 || (pa < 0) != (pb < 0)) {
            found = true;
            break;
          }
          if (iabs(pb) >= iabs(pa)) break;
        }
      }
      if (!found) continue;
    }
    const int32_t pe = su + e * sv;
    const int32_t m = ((int32_t)INVS[pe] * D) >> 8;
    const int32_t dx = (((2 * (cols ? u : e) + 1 - 64) * m) >> 10) - LX[i];
    const int32_t dy = (((2 * (cols ? e : u) + 1 - 128) * m) >> 10) - LY[i];
    const int32_t fi = (dx * dx + dy * dy) >> 9;
    if (fi >= 512) continue;
    const int32_t fl = (FALL[fi] * lv) >> 8;
    const int32_t fr = (fl * ((LC[i * 3] * TINT[k * 3]) >> 8)) >> 8;
    const int32_t fg = (fl * ((LC[i * 3 + 1] * TINT[k * 3 + 1]) >> 8)) >> 8;
    const int32_t fb = (fl * ((LC[i * 3 + 2] * TINT[k * 3 + 2]) >> 8)) >> 8;
    const int32_t slope = pb - pa;
    for (int side = 0; side < 2; side++) {
      int32_t v = side ? e + 1 : e;
      int32_t pl = side ? pb : pa;
      for (int n = 0; n < 48 && v >= 0 && v <= vmax; n++) {
        const int32_t t = iabs(pl);
        if (t >= lim) break;
        const int32_t p = su + v * sv;
        const int32_t cz = CZ[p];
        if ((cz & 31) != 0) {
          const int32_t nb = plane[p];
          addLight(p, (RAY[((t >> 10) * iw) >> 14] * wt[(hi ? nb >> 4 : nb & 15) * 5 + (cz >> 5)]) >> 8, fr, fg, fb);
        }
        if (side) {
          v++;
          pl += slope;
        } else {
          v--;
          pl -= slope;
        }
      }
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited || built != stone) {
    PFCanvas::present();
    return;
  }
  const int32_t a1 = imin(4096, k1V + 4096);
  ACT[0] = 4096;
  ACT[1] = ACT[2] = a1;
  ACT[3] = ACT[4] = ACT[5] = imax(0, k1V);
  const int32_t tot = ACT[0] + ACT[1] + ACT[2];
  const int32_t gain = (4096 * 11264) / (tot + 3072);
  WS[0] = 4096 + ((imax(0, -k1V) * 18432) >> 12);
  for (int k = 0; k < NF; k++) ACT[k] = (ACT[k] * gain) >> 12;
  const int32_t silk = k2V;
  const int32_t dens = 256 + ((silk * 4096) >> 13);
  for (int n = 0; n < 16; n++) {
    int32_t w = dens - (n >> 2) * 1024;
    if (w < 0) w = 0;
    if (w > 1024) w = 1024;
    GV[n] = ((n & 3) * w * 80) >> 10;
  }
  const int32_t sheen = 16 + ((silk * 96) >> 13);
  const int32_t base = 6 + ((silk * 218) >> 13);
  const int32_t wide = 200 + ((silk * 112) >> 13);
  const int32_t milk = (silk * silk) >> 18;
  const int32_t dj = k3V + 4096;
  const int32_t di = dj >> 10;
  const int32_t df = dj & 1023;
  D = DOMES[di] + (((DOMES[di + 1] - DOMES[di]) * df) >> 10);
  const int32_t zq = (k4V + 4096) >> 5;
  const int32_t zon = (zq * zq) >> 8;
  const int32_t zon2 = (zon * zon) >> 8;
  for (int z = 0; z < 5; z++) {
    for (int c = 0; c < 3; c++) {
      const int32_t b = BODY[c] + (((MILK[c] - BODY[c]) * milk) >> 8);
      const int32_t zc = ZCOL[z][c] + (((MILK[c] - ZCOL[z][c]) * milk) >> 8);
      ZC[z * 3 + c] = b + (((zc - b) * ((z == 2 || z == 3) ? zon2 : zq)) >> 8);
    }
    ZS[z] = 256 + (((ZSILK[z] - 256) * zon) >> 8);
  }
  int32_t na = 0;
  for (int k = 0; k < NF; k++)
    if (ACT[k] > 0) AK[na++] = k;
  for (int b = 0; b < 256; b++) {
    const int32_t v = ((GV[b & 15] + ((GV[b >> 4] * a1) >> 12)) * sheen) >> 8;
    for (int z = 0; z < 5; z++) SHT[z * 256 + b] = (v * ZS[z]) >> 8;
  }
  for (int32_t j = 0; j < na; j++)
    for (int n = 0; n < 16; n++)
      for (int z = 0; z < 5; z++) WT[j * 80 + n * 5 + z] = ((base + ((GV[n] * ZS[z]) >> 8)) * ACT[AK[j]]) >> 12;
  memset(LB, 0, 3 * N);
  nl = 0;
  for (int32_t l = 0; l < NL; l++) {
    if (li[l] <= 0) continue;
    LX[nl] = lx[l];
    LY[nl] = ly[l];
    LI[nl] = li[l];
    LC[nl * 3] = LCOL[l][0];
    LC[nl * 3 + 1] = LCOL[l][1];
    LC[nl * 3 + 2] = LCOL[l][2];
    IW[nl] = (64 * 1024 * 256) / (LW[l] * wide);
    core(nl);
    for (int32_t j = 0; j < na; j++) ray(nl, j);
    nl++;
  }
  glowRow(GB, 0);
  for (int32_t y = 0; y < H; y++) {
    const int32_t fy = y & 7;
    if (fy == 0) {
      memcpy(GA, GB, sizeof(GA));
      glowRow(GB, (y >> 3) + 1);
    }
    for (int32_t b = 0; b < 17; b++) GR[b] = (GA[b] * (8 - fy) + GB[b] * fy) >> 3;
    int32_t gq = 0, gd = 0;
    for (int32_t x = 0; x < W; x++) {
      if ((x & 3) == 0) {
        gq = GR[x >> 2] << 2;
        gd = GR[(x >> 2) + 1] - GR[x >> 2];
      } else {
        gq += gd;
      }
      const int32_t p = y * W + x;
      const int32_t cz = CZ[p];
      const int32_t cov = cz & 31;
      int32_t R, G, B;
      if (cov > 0) {
        const int32_t z = cz >> 5;
        const int32_t glow = gq >> 2;
        const int32_t lit = RIM[p] + (glow >> 5);
        const int32_t sh = (SHT[((cz & 0xe0) << 3) | NM[p]] * (glow >> 4)) >> 10;
        uint8_t* q = LB + 3 * p;
        R = ((ZC[z * 3] * lit) >> 8) + ((sh * 5) >> 3) + q[0];
        G = ((ZC[z * 3 + 1] * lit) >> 8) + ((sh * 3) >> 2) + q[1];
        B = ((ZC[z * 3 + 2] * lit) >> 8) + ((sh * 7) >> 3) + q[2];
        if (cov < 16) {
          const int32_t c = cloth(x, y);
          const int32_t k = 16 - cov;
          R = (R * cov + ((c * 30) >> 8) * k) >> 4;
          G = (G * cov + ((c * 26) >> 8) * k) >> 4;
          B = (B * cov + ((c * 32) >> 8) * k) >> 4;
        }
      } else {
        const int32_t c = RIM[p];
        R = (c * 30) >> 8;
        G = (c * 26) >> 8;
        B = (c * 32) >> 8;
      }
      PFCanvas::setPixel(x, y, (uint8_t)(R > 255 ? 255 : R), (uint8_t)(G > 255 ? 255 : G), (uint8_t)(B > 255 ? 255 : B));
    }
  }
  PFCanvas::present();
}
}  // namespace Asteria
