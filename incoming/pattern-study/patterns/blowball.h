// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Blowball
// Author:  patternflow-lab
// Lineage: original, pattern round 481.
// Twin:    incoming/pattern-study/patterns/blowball.js (the JavaScript is the source of truth)
//
// The device's copy of Blowball, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Two steps a frame at 30 frames a second. A step moves the wind, the
// stalk springs and at most 512 free seeds, and tests each seed still on a
// clock against its hold, at most 360 a clock; a clock whose weakest hold is
// stronger than the strongest pull the wind can make is skipped. Drawing lays
// the sky, the fluff of each clock LED by LED inside one and a quarter radii,
// read from a shell table, a column table made once a clock and an 8 by 8
// grid of how full the clock still is, and a dot for each seed. The seed and
// LED arrays are allocated once in setup().
// Everything is integers, so this copy and the JavaScript draw the same LEDs.
// No libm call runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Blowball {
const char* NAME = "Blowball";
const char* const KNOB_LABELS[4] = {"Ripe", "Clocks", "Float", "Sway"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPIX = W * H;
constexpr int32_t TICK = 16667;  // microseconds a step, 60 steps a second
constexpr int MAXH = 12;         // clocks, the ones asked for and the ones going bare
constexpr int MAXS = 360;        // seeds a clock
constexpr int MAXF = 512;        // free seeds, in the air or lying in the grass
constexpr int NG = 8;            // a clock's fluff is counted on an 8 by 8 grid over its disc
constexpr int32_t PRE = 360;     // steps run before the first frame, 6 s
constexpr int GROUND = 120;      // the grass line

float ripeK = 0.0f, clocksK = 2.0f, floatK = 0.0f, swayK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int16_t SHELL[401];
static int16_t SKY[H * 3];
static int16_t CNT[MAXH * NG * NG];   // seeds left by cell
static int16_t CNT0[MAXH * NG * NG];  // and at the start
static int32_t FULL[(NG + 2) * (NG + 2)];
static int32_t CDX[W];  // a clock's columns: offset from its middle in 8ths, grid cells and the blend between
static int32_t CFX[W];
static int32_t CC0[W];
static int32_t CC1[W];
static int32_t FX[MAXF];
static int32_t FY[MAXF];
static int32_t FVX[MAXF];
static int32_t FVY[MAXF];
static int32_t FPH[MAXF];
static uint8_t FON[MAXF];

static int16_t* SDX = nullptr;
static int16_t* SDY = nullptr;
static int16_t* SDZ = nullptr;
static int16_t* SHO = nullptr;  // hold
static uint8_t* SGC = nullptr;  // the grid cell a seed's tuft falls in
static uint8_t* SON = nullptr;
static int16_t* AR = nullptr;
static int16_t* AG = nullptr;
static int16_t* AB = nullptr;

static uint32_t seed = 1;
static bool inited = false;
static int32_t tacc = 0;
static int32_t k1V = 0, k2V = 4096, k3V = 0, k4V = 245;
static int32_t wph1 = 0, wph2 = 0, side = 1, gust = 0, gtar = 0, gfy = 0, baseW = 0, wnd = 0;
static int32_t gap = 0;  // steps until another bud may rise
static int32_t stage[MAXH];
static int32_t timer[MAXH];
static int32_t bxS[MAXH];
static int32_t cxS[MAXH];
static int32_t cyS[MAXH];
static int32_t rad[MAXH];
static int32_t ox[MAXH];
static int32_t ov[MAXH];
static int32_t nsS[MAXH];
static int32_t vig[MAXH];  // how fast its holds loosen, 64ths
static int32_t left[MAXH];

static const int32_t RLO[7] = {0, 17, 14, 12, 10, 9, 8};
static const int32_t RHI[7] = {0, 21, 17, 14, 13, 11, 10};

static bool ready() { return SDX && SDY && SDZ && SHO && SGC && SON && AR && AG && AB; }

static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t sinA(int32_t a) { return SIN[(a >> 4) & 4095]; }
static inline int32_t cosA(int32_t a) { return SIN[((a >> 4) + 1024) & 4095]; }

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t nextR() {
  uint32_t s = seed;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  seed = s;
  return s;
}
static inline int32_t rndInt(int32_t n) { return (int32_t)(((nextR() >> 16) * (uint32_t)n) >> 16); }

static int32_t isqrt(int32_t n) {
  if (n <= 0) return 0;
  int32_t lo = 0;
  int32_t hi = 1;
  while (hi * hi <= n) hi *= 2;
  while (hi - lo > 1) {
    const int32_t m = (lo + hi) >> 1;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(ripeK * 4096.0f)));
  k2V = imax(0, imin(8192, PFMath::ifloor(clocksK * 2048.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(floatK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(swayK * 4096.0f)));
}

static inline int32_t nClocks() { return 1 + ((k2V * 5 + 4096) >> 13); }  // one to six, four at the opening

// a new clock at a free place, its seeds laid on the sphere
static void spawn(int h) {
  const int32_t n = nClocks();
  const int32_t r = RLO[n] + rndInt(RHI[n] - RLO[n] + 1);
  int32_t best = 0;
  int32_t bx = 0;
  int32_t by = 0;
  for (int k = 0; k < 4; k++) {
    const int32_t x = r - 4 + rndInt(W + 8 - 2 * r);
    const int32_t y = r + 6 + rndInt(96 - r);
    int32_t d = 1 << 30;
    for (int j = 0; j < MAXH; j++) {
      if (j == h || stage[j] < 0) continue;
      const int32_t dx = x - (cxS[j] >> 8);
      const int32_t dy = y - (cyS[j] >> 8);
      const int32_t q = dx * dx + dy * dy - (r + rad[j]) * (r + rad[j]);
      if (q < d) d = q;
    }
    if (k == 0 || d > best) {
      best = d;
      bx = x;
      by = y;
    }
  }
  cxS[h] = bx << 8;
  cyS[h] = by << 8;
  bxS[h] = (bx + rndInt(9) - 4) << 8;
  rad[h] = r;
  ox[h] = 0;
  ov[h] = 0;
  const int32_t ns = imin(MAXS, (r * r * 3) >> 1);
  nsS[h] = ns;
  left[h] = ns;
  const int base = h * MAXS;
  for (int c = 0; c < NG * NG; c++) CNT[h * NG * NG + c] = 0;
  for (int i = 0; i < ns; i++) {
    const int32_t z = rndInt(32769) - 16384;
    const int32_t a = nextR() & 65535;
    const int32_t s = isqrt(268435456 - z * z);
    const int32_t dx = (s * cosA(a)) >> 14;
    const int32_t dy = (s * sinA(a)) >> 14;
    SDX[base + i] = (int16_t)dx;
    SDY[base + i] = (int16_t)dy;
    SDZ[base + i] = (int16_t)z;
    SHO[base + i] = (int16_t)(2400 + rndInt(1600));
    const int32_t gx = (dx + 16384) >> 12 > 7 ? 7 : (dx + 16384) >> 12;
    const int32_t gy = (dy + 16384) >> 12 > 7 ? 7 : (dy + 16384) >> 12;
    SGC[base + i] = (uint8_t)(gy * NG + gx);
    CNT[h * NG * NG + gy * NG + gx]++;
    SON[base + i] = 1;
  }
  for (int c = 0; c < NG * NG; c++) CNT0[h * NG * NG + c] = CNT[h * NG * NG + c];
  vig[h] = 128 + rndInt(161);
  stage[h] = 0;
  timer[h] = 0;
}

static void launch(int32_t x, int32_t y, int32_t vx, int32_t vy) {
  const int32_t ph = nextR() & 65535;  // drawn first, so a full sky does not change what the clocks do
  for (int k = 0; k < MAXF; k++) {
    if (!FON[k]) {
      FON[k] = 1;
      FX[k] = x;
      FY[k] = y;
      FVX[k] = vx;
      FVY[k] = vy;
      FPH[k] = ph;
      return;
    }
  }
}

static void step() {
  // the wind: a wander, a side that turns now and then, and gusts
  wph1 = (wph1 + 23) & 65535;
  wph2 = (wph2 + 61) & 65535;
  baseW = 900 + ((sinA(wph1) * 350 + sinA(wph2) * 200) >> 14);
  if (rndInt(2400) == 0) side = -side;
  if (rndInt(170) == 0) {
    const int32_t a = rndInt(4096);
    const int32_t b = rndInt(4096);
    const int32_t c = rndInt(4096);
    gtar = 300 + ((((a * b) >> 12) * c) >> 10);
    gfy = rndInt(28160);
  }
  gust += (gtar - gust) >> 4;
  gtar -= gtar >> 7;
  wnd = side * (baseW + gust);
  // clocks
  const int32_t n = nClocks();
  const int32_t kk = 90 - (((k4V + 4096) * 70) >> 13);  // stiffness
  const int32_t ff = 3 + ((k4V + 4096) >> 11);          // drive
  const int32_t ripe = 7168 - (((k1V + 4096) * 6144) >> 13);  // hold scale, 4096ths
  // as many full clocks as asked for: a bud starts when a clock is half bare, and a knob turned down
  // sends the newest away
  int32_t fresh = 0;
  for (int h = 0; h < MAXH; h++) {
    const int32_t s = stage[h];
    if (s == 0 || s == 1 || (s == 2 && left[h] * 2 >= nsS[h])) {
      fresh++;
      if (fresh > n) {
        stage[h] = s == 0 ? -1 : 3;
        timer[h] = 0;
      }
    }
  }
  // buds come up one at a time, a second or more apart
  if (gap > 0) gap--;
  if (fresh < n && gap <= 0) {
    for (int h = 0; h < MAXH; h++) {
      if (stage[h] < 0) {
        spawn(h);
        gap = 60 + rndInt(120);
        break;
      }
    }
  }
  for (int h = 0; h < MAXH; h++) {
    if (stage[h] < 0) continue;
    timer[h]++;
    // the head on its spring
    const int32_t acc = ((-kk * ox[h]) >> 8) - (ov[h] >> 3) + ((wnd * ff) >> 8);
    ov[h] += acc;
    ox[h] += ov[h] >> 4;
    const int32_t stg = stage[h];
    if (stg == 0 && timer[h] >= 140) {
      stage[h] = 1;
      timer[h] = 0;
    } else if (stg == 1 && timer[h] >= 120) {
      stage[h] = 2;
      timer[h] = 0;
    } else if (stg == 2) {
      if (left[h] * 5 < nsS[h]) {
        stage[h] = 3;
        timer[h] = 0;
      }
    } else if (stg == 3 && timer[h] >= 180) {
      stage[h] = -1;
      continue;
    }
    if (stage[h] != 2 && stage[h] != 3) continue;
    // seeds let go
    const int32_t age = stage[h] == 2 && timer[h] < 4000 ? timer[h] : 4000;
    const int32_t lt = (age * vig[h]) >> 6;
    const int32_t loose = 4096 - (lt > 3800 ? 3800 : lt);
    // a clock just opened holds firmly, four times at the opening ripeness, easing over 13 seconds
    const int32_t firm = age < 768 ? 4096 + ((((768 - age) << 4) * ripe) >> 12) : 4096;
    const int32_t hs = (((ripe * loose) >> 12) * firm) >> 12;
    const int32_t whip = (ov[h] < 0 ? -ov[h] : ov[h]) * 3;
    // nothing can go while the strongest pull falls short of the weakest hold
    const int32_t most = ((baseW * 5632) >> 12) + (((gust * 5632) >> 12) * 4096 >> 12) + whip;
    if (stage[h] == 2 && most <= (2400 * hs) >> 12) continue;
    const int32_t r = rad[h];
    const int32_t hx = cxS[h] + ox[h];
    const int32_t hy = cyS[h];
    const int base = h * MAXS;
    for (int i = 0; i < nsS[h]; i++) {
      if (!SON[base + i]) continue;
      const int32_t e = side > 0 ? -SDX[base + i] : SDX[base + i];
      const int32_t ex = 1536 + (e > 0 ? e >> 2 : 0);
      // a gust strikes one band of the panel hardest
      int32_t df = hy + ((SDY[base + i] * r) >> 6) - gfy;
      if (df < 0) df = -df;
      const int32_t foc = df >= 3072 ? 1024 : 4096 - df;
      const int32_t pull = ((baseW * ex) >> 12) + ((((gust * ex) >> 12) * foc) >> 12) + whip;
      const int32_t hold = stage[h] == 3 ? 0 : (SHO[base + i] * hs) >> 12;  // the last few all go
      if (pull > hold && (nextR() & 7) == 0) {
        SON[base + i] = 0;
        left[h]--;
        CNT[h * NG * NG + SGC[base + i]]--;
        const int32_t tx = hx + ((SDX[base + i] * r) >> 6);
        const int32_t ty = hy + ((SDY[base + i] * r) >> 6);
        launch(tx, ty, (SDX[base + i] >> 9) + ((wnd * 60) >> 12), (SDY[base + i] >> 9) - 8);
      }
    }
  }
  // free seeds
  // heavy seeds drop fast and straight; light ones hang on the air, lift a little and waver
  const int32_t fall = 24 - ((k3V * (k3V < 0 ? 44 : 32)) >> 12);
  const int32_t tvx0 = (wnd * 70) >> 12;
  const int32_t wob = k3V + 8192;
  for (int k = 0; k < MAXF; k++) {
    if (!FON[k]) continue;
    if (FON[k] == 2) {
      // lying in the grass; FVY counts down
      if (--FVY[k] <= 0) FON[k] = 0;
      continue;
    }
    FPH[k] = (FPH[k] + 300 + (k & 63)) & 65535;
    // each parachute catches the air its own amount, so a bite pulls out into a stream
    const int32_t cat = 160 + ((k * 37) & 191);
    const int32_t tvx = ((tvx0 * cat) >> 8) + ((sinA(FPH[k]) * wob) >> 23);
    const int32_t tvy = ((fall * (448 - cat)) >> 8) + ((sinA((FPH[k] * 3 + 9000) & 65535) * wob) >> 23);
    FVX[k] += (tvx - FVX[k]) >> 5;
    FVY[k] += (tvy - FVY[k]) >> 5;
    FX[k] += FVX[k];
    FY[k] += FVY[k];
    if (FX[k] < -1536 || FX[k] > (W << 8) + 1536 || FY[k] < -1536) FON[k] = 0;
    else if (FY[k] >= GROUND << 8) {
      FON[k] = 2;
      FY[k] = (GROUND << 8) + (((k * 5) & 3) << 8) + 128;
      FVY[k] = 300;
    }
  }
}

static void begin() {
  seed = rnd32() | 1;
  wph1 = nextR() & 65535;
  wph2 = nextR() & 65535;
  side = (nextR() & 1) ? 1 : -1;
  gust = 0;
  gtar = 0;
  gfy = 0;
  gap = 0;
  for (int h = 0; h < MAXH; h++) stage[h] = -1;
  const int32_t n = nClocks();
  for (int h = 0; h < n; h++) {
    spawn(h);
    stage[h] = 2;
    timer[h] = h * 150 + rndInt(150);  // young clocks of different ages
  }
  for (int i = 0; i < MAXF; i++) FON[i] = 0;
  for (int32_t k = 0; k < PRE; k++) step();
}

void setup() {
  // sine in Q14 from a Taylor series in Q24 integers, the same steps as the JavaScript
  const int64_t Q24 = 16777216;
  for (int i = 0; i <= 1024; i++) {
    const int64_t x = ((int64_t)i * 26353590) / 1024;
    const int64_t x2 = (x * x) / Q24;
    int64_t tt = Q24 - x2 / 72;
    tt = Q24 - ((x2 * tt) / Q24) / 42;
    tt = Q24 - ((x2 * tt) / Q24) / 20;
    tt = Q24 - ((x2 * tt) / Q24) / 6;
    SIN[i] = (int16_t)((((x * tt) / Q24) + 512) / 1024);
  }
  for (int j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
  for (int j = 1; j < 2048; j++) SIN[2048 + j] = (int16_t)(-SIN[j]);
  // the light through the shell of fluff, by the distance from the centre squared over the radius
  // squared in 256ths, up to 400: the path through a shell whose inside is at 0.80 of the radius, a
  // little light scattered into the middle, and a glow outside it to 1.25 radii
  for (int32_t i = 0; i <= 400; i++) {
    if (i <= 256) SHELL[i] = (int16_t)(isqrt(65536 - 256 * i) - isqrt(i < 164 ? 41984 - 256 * i : 0) + (((256 - i) * 25) >> 8));
    else SHELL[i] = (int16_t)(((400 - i) * (400 - i) * 20) >> 14);
  }
  // the sky by row: deep blue above, rose low down, warm near the grass where the sun is
  for (int32_t y = 0; y < H; y++) {
    const int32_t g = y << 1;
    const int32_t g2 = (g * g) >> 8;
    const int32_t g4 = (g2 * g2) >> 8;
    SKY[y * 3] = (int16_t)(3 + ((g2 * 22) >> 8) + ((g4 * 30) >> 8));
    SKY[y * 3 + 1] = (int16_t)(5 + ((g2 * 4) >> 8) + ((g4 * 14) >> 8));
    SKY[y * 3 + 2] = (int16_t)(20 + ((g * 16) >> 8) + ((g4 * 6) >> 8));
  }
  if (!SDX) {
    SDX = (int16_t*)PFMem::alloc(MAXH * MAXS * sizeof(int16_t));
    SDY = (int16_t*)PFMem::alloc(MAXH * MAXS * sizeof(int16_t));
    SDZ = (int16_t*)PFMem::alloc(MAXH * MAXS * sizeof(int16_t));
    SHO = (int16_t*)PFMem::alloc(MAXH * MAXS * sizeof(int16_t));
    SGC = (uint8_t*)PFMem::alloc(MAXH * MAXS);
    SON = (uint8_t*)PFMem::alloc(MAXH * MAXS);
    AR = (int16_t*)PFMem::alloc(NPIX * sizeof(int16_t));
    AG = (int16_t*)PFMem::alloc(NPIX * sizeof(int16_t));
    AB = (int16_t*)PFMem::alloc(NPIX * sizeof(int16_t));
  }
  inited = false;
  tacc = 0;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &ripeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &clocksK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &floatK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &swayK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    begin();
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

// add a dot at (x, y) in 256ths of an LED, split bilinearly over four LEDs
static void dot(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b) {
  const int32_t xi = x >> 8;
  const int32_t yi = y >> 8;
  const int32_t fx = x & 255;
  const int32_t fy = y & 255;
  const int32_t w00 = ((256 - fx) * (256 - fy)) >> 8;
  const int32_t w10 = (fx * (256 - fy)) >> 8;
  const int32_t w01 = ((256 - fx) * fy) >> 8;
  const int32_t w11 = (fx * fy) >> 8;
  if (yi >= 0 && yi < H) {
    if (xi >= 0 && xi < W) {
      const int i = yi * W + xi;
      AR[i] += (r * w00) >> 8;
      AG[i] += (g * w00) >> 8;
      AB[i] += (b * w00) >> 8;
    }
    if (xi + 1 >= 0 && xi + 1 < W) {
      const int i = yi * W + xi + 1;
      AR[i] += (r * w10) >> 8;
      AG[i] += (g * w10) >> 8;
      AB[i] += (b * w10) >> 8;
    }
  }
  if (yi + 1 >= 0 && yi + 1 < H) {
    if (xi >= 0 && xi < W) {
      const int i = (yi + 1) * W + xi;
      AR[i] += (r * w01) >> 8;
      AG[i] += (g * w01) >> 8;
      AB[i] += (b * w01) >> 8;
    }
    if (xi + 1 >= 0 && xi + 1 < W) {
      const int i = (yi + 1) * W + xi + 1;
      AR[i] += (r * w11) >> 8;
      AG[i] += (g * w11) >> 8;
      AB[i] += (b * w11) >> 8;
    }
  }
}

static inline void put(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const int i = y * W + x;
  AR[i] += r;
  AG[i] += g;
  AB[i] += b;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  for (int y = 0; y < H; y++) {
    const bool ground = y >= GROUND;
    const int16_t r0 = ground ? 5 : SKY[y * 3];
    const int16_t g0 = ground ? 8 : SKY[y * 3 + 1];
    const int16_t b0 = ground ? 6 : SKY[y * 3 + 2];
    for (int x = 0; x < W; x++) {
      const int i = y * W + x;
      AR[i] = r0;
      AG[i] = g0;
      AB[i] = b0;
    }
  }
  for (int h = 0; h < MAXH; h++) {
    const int32_t stg = stage[h];
    if (stg < 0) continue;
    const int32_t tm = timer[h];
    // how far the stalk has risen and the clock opened, 256ths
    const int32_t rise = stg == 0 ? (tm * 256) / 140 : 256;
    const int32_t open = stg == 0 ? 0 : stg == 1 ? (tm * 256) / 120 : 256;
    const int32_t fade = stg == 3 ? 256 - ((tm * 256) / 180) : 256;
    const int32_t top = cyS[h] >> 8;
    const int32_t ty = GROUND - (((GROUND - top) * rise) >> 8);
    const int32_t hx = cxS[h] + ox[h];
    const int32_t bx = bxS[h];
    // the stalk, bending most near the head
    const int32_t span = GROUND - ty;
    for (int32_t y = ty; y < GROUND; y++) {
      const int32_t u = span > 0 ? ((GROUND - y) << 8) / span : 256;  // 0 at the ground, 256 at the head
      const int32_t u2 = (u * u) >> 8;
      const int32_t sx = bx + (((cxS[h] - bx) * u) >> 8) + ((ox[h] * u2) >> 8);
      const int32_t xi = sx >> 8;
      put(xi, y, (26 * fade) >> 8, (36 * fade) >> 8, (22 * fade) >> 8);
      put(xi + 1, y, (10 * fade) >> 8, (14 * fade) >> 8, (9 * fade) >> 8);
    }
    const int32_t hy = (ty << 8) + 128;
    const int32_t r = rad[h];
    if (stg <= 1) {
      // a closed bud, giving way to the clock as it opens
      const int32_t bw = 256 - open;
      const int32_t bxi = hx >> 8;
      for (int32_t k = -3; k < 3; k++) put(bxi, ty + k, (30 * bw) >> 8, (46 * bw) >> 8, (24 * bw) >> 8);
      put(bxi, ty - 3, (70 * bw) >> 8, (70 * bw) >> 8, (60 * bw) >> 8);
      if (stg == 0) continue;
    }
    // how full each cell of the disc still is; a corner cell with no seeds takes the clock's whole
    // fullness, and the border copies the cell inside it so the glow goes where the seeds went
    const int32_t frac = (left[h] << 8) / nsS[h];
    const int hb = h * NG * NG;
    constexpr int NP = NG + 2;
    for (int gy = 0; gy < NG; gy++) {
      for (int gx = 0; gx < NG; gx++) {
        const int32_t c0 = CNT0[hb + gy * NG + gx];
        FULL[(gy + 1) * NP + gx + 1] = c0 > 0 ? ((int32_t)CNT[hb + gy * NG + gx] << 8) / c0 : frac;
      }
      FULL[(gy + 1) * NP] = FULL[(gy + 1) * NP + 1];
      FULL[(gy + 1) * NP + NG + 1] = FULL[(gy + 1) * NP + NG];
    }
    for (int gx = 0; gx < NP; gx++) {
      FULL[gx] = FULL[NP + gx];
      FULL[(NG + 1) * NP + gx] = FULL[NG * NP + gx];
    }
    const int32_t rr = (r * open) >> 8;  // radius now, LEDs
    const int32_t rq = (r * open) >> 2;  // and in 64ths
    const int32_t rt = (rq * 236) >> 8;  // where the tufts sit, a little inside the fluff's edge
    if (rr > 0) {
      const int32_t lit = (open * fade) >> 8;
      const int32_t R = (rr * 5) >> 2;  // the glow reaches 1.25 radii
      const int32_t R2 = R * R * 64;
      const int32_t r2 = rr * rr * 64;  // 8ths of an LED, squared
      const int32_t kg = (128 << 12) / rr;  // grid 256ths of a cell per 8th of an LED, 4096ths
      const int32_t kr = 16777216 / r2;  // so that (d2 * kr) >> 16 is d2 over r2 in 256ths, with no division per LED
      const int32_t cxi = hx >> 8;
      const int32_t cyi = hy >> 8;
      const int32_t fxo = (hx >> 5) & 7;
      const int32_t fyo = (hy >> 5) & 7;
      const int32_t x0 = cxi - R < 0 ? 0 : cxi - R;
      const int32_t x1 = cxi + R > W - 1 ? W - 1 : cxi + R;
      const int32_t y0 = cyi - R < 0 ? 0 : cyi - R;
      const int32_t y1 = cyi + R > H - 1 ? H - 1 : cyi + R;
      // each column's offset and grid cells, once for the clock
      for (int32_t x = x0; x <= x1; x++) {
        const int32_t dx8 = ((x - cxi) << 3) + 4 - fxo;
        const int32_t uq = (((dx8 + rr * 8) * kg) >> 12) - 128;
        const int32_t ux = uq >> 8;
        CDX[x] = dx8;
        CFX[x] = uq & 255;
        CC0[x] = ux < -1 ? 0 : ux > NG - 1 ? NG : ux + 1;
        CC1[x] = ux + 1 < -1 ? 0 : ux + 1 > NG - 1 ? NG : ux + 2;
      }
      for (int32_t y = y0; y <= y1; y++) {
        const int32_t dy8 = ((y - cyi) << 3) + 4 - fyo;
        const int32_t dy2 = dy8 * dy8;
        const int32_t vq = (((dy8 + rr * 8) * kg) >> 12) - 128;
        const int32_t vy = vq >> 8;
        const int32_t fy = vq & 255;
        const int32_t row = (vy < -1 ? 0 : vy > NG - 1 ? NG : vy + 1) * (NG + 2);
        const int32_t row2 = (vy + 1 < -1 ? 0 : vy + 1 > NG - 1 ? NG : vy + 2) * (NG + 2);
        for (int32_t x = x0; x <= x1; x++) {
          const int32_t dx8 = CDX[x];
          const int32_t d2 = dx8 * dx8 + dy2;
          if (d2 >= R2) continue;
          const int i = y * W + x;
          // the shell and its glow, as full as the cells round it
          const int32_t si = (d2 * kr) >> 16;
          int32_t cr = 0;
          int32_t cg = 0;
          int32_t cb = 0;
          if (si <= 400) {
            const int32_t fx = CFX[x];
            const int32_t c0 = CC0[x];
            const int32_t c1 = CC1[x];
            const int32_t a0 = FULL[row + c0];
            const int32_t top = a0 + (((FULL[row + c1] - a0) * fx) >> 8);
            const int32_t b0 = FULL[row2 + c0];
            const int32_t bot = b0 + (((FULL[row2 + c1] - b0) * fx) >> 8);
            const int32_t fu = top + (((bot - top) * fy) >> 8);
            const int32_t v = (((SHELL[si] * fu) >> 8) * lit) >> 8;
            cr += (v * 310) >> 8;
            cg += (v * 287) >> 8;
            cb += (v * 252) >> 8;
          }
          // fluff over fluff lets light through rather than adding to it
          const int32_t ar = AR[i];
          const int32_t ag = AG[i];
          const int32_t ab = AB[i];
          AR[i] = (int16_t)(ar >= 256 ? ar : ar + cr - ((ar * cr) >> 8));
          AG[i] = (int16_t)(ag >= 256 ? ag : ag + cg - ((ag * cg) >> 8));
          AB[i] = (int16_t)(ab >= 256 ? ab : ab + cb - ((ab * cb) >> 8));
        }
      }
    }
    // seeds, faint while the clock is still opening and they are crowded at its middle
    const int32_t op2 = (open * open) >> 8;
    const int base = h * MAXS;
    for (int i = 0; i < nsS[h]; i++) {
      if (!SON[base + i]) continue;
      const int32_t dz = SDZ[base + i] < 0 ? -SDZ[base + i] : SDZ[base + i];
      const int32_t e = 256 - (dz >> 6);
      const int32_t b = ((((30 + ((e * e * 90) >> 16)) * fade) >> 8) * op2) >> 8;
      const int32_t dx = SDX[base + i];
      const int32_t dy = SDY[base + i];
      const int32_t tx = (dx * rt) >> 12;
      const int32_t ty2 = (dy * rt) >> 12;
      dot(hx + tx, hy + ty2, b, (b * 236) >> 8, (b * 206) >> 8);
      // a point on its beak, somewhere between a quarter and three quarters of the way out
      const int32_t f = 64 + ((i * 37) & 127);
      const int32_t sb = (b * 3) >> 4;
      put((hx + ((tx * f) >> 8)) >> 8, (hy + ((ty2 * f) >> 8)) >> 8, sb, sb, (sb * 7) >> 3);
    }
    // the receptacle
    const int32_t cbr = (((fade * 50) >> 8) * op2) >> 8;
    dot(hx - 128, hy - 128, cbr, (cbr * 3) >> 2, cbr >> 1);
  }
  // free seeds: the pappus, as wide as the seed is light, with the seed hanging under it
  const int32_t pap = ((k3V + 4096) * (k3V + 4096)) >> 19;
  for (int k = 0; k < MAXF; k++) {
    if (!FON[k]) continue;
    const int32_t tw = 150 + ((sinA((FPH[k] * 5) & 65535) * 90) >> 14);
    if (FON[k] == 2) {
      const int32_t g = (tw * FVY[k]) / 400;
      dot(FX[k], FY[k], g, (g * 236) >> 8, (g * 206) >> 8);
      continue;
    }
    dot(FX[k], FY[k], tw, (tw * 236) >> 8, (tw * 206) >> 8);
    const int32_t pw = (tw * pap) >> 8;
    if (pw > 0) {
      // its hairs, one LED out to each side and above
      const int32_t px = (FX[k] + 128) >> 8;
      const int32_t py = (FY[k] + 128) >> 8;
      const int32_t pg = (pw * 236) >> 8;
      const int32_t pb = (pw * 206) >> 8;
      put(px - 1, py - 1, pw, pg, pb);
      put(px + 1, py - 1, pw, pg, pb);
      put(px, py - 1, (pw * 3) >> 2, (pg * 3) >> 2, (pb * 3) >> 2);
    }
    put(FX[k] >> 8, (FY[k] >> 8) + 2, 26, 18, 10);
  }
  for (int i = 0; i < NPIX; i++) {
    const int32_t r = AR[i] > 255 ? 255 : AR[i];
    const int32_t g = AG[i] > 255 ? 255 : AG[i];
    const int32_t b = AB[i] > 255 ? 255 : AB[i];
    PFCanvas::setPixel(i & 63, i >> 6, (uint8_t)r, (uint8_t)g, (uint8_t)b);
  }
  PFCanvas::present();
}
}  // namespace Blowball
