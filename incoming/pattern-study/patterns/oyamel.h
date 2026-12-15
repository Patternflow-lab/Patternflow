// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Oyamel
// Author:  patternflow-lab
// Lineage: the overwintering colonies of the monarch butterfly (Danaus plexippus) on oyamel firs (Abies religiosa) in the mountains of Michoacán, where a monarch cannot fly below about 13 °C, so a colony takes to the air where the sun reaches it and settles where it does not (Brower and Calvert 1985; Masters, Malcolm and Brower 1988); original code, pattern round 502
// Twin:    incoming/pattern-study/patterns/oyamel.js (the JavaScript is the source of truth)
//
// The device's copy of Oyamel, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step, 60 a second, moves the weather and five shafts of sun and
// works out the sun on a quarter of a 16 by 32 grid, 128 cells, each reading
// up to five shafts and the noise twice. It then warms each bunch, up to 108,
// from the sun where it hangs, and moves up to 256 butterflies, each reading
// the grid once, or three times while it flies free. A frame draws again only
// the rows of far forest and shafts that lie under the quarter just lit, two
// LEDs to a value, and copies the rest from the frame before. The JavaScript
// draws the whole sky each frame, and the LEDs come out the same. The wet
// ground is drawn every frame. Then each bough's needles and the bunches
// under it go down a column at a time, three by three cells of scales, and
// each butterfly in the air or on the ground is a sprite of up to eleven
// LEDs. setup() builds the sine, the noise, the far forest and a table of
// which needles are new growth. The first update lays out the boughs and
// their curves. That is 28.0 KB of statics with the butterflies and the grid.
// setup() allocates the noise, the forest, the ground, the sun on each pair
// of LEDs, the sky and the frame, 104 KB in all, once. Before the first frame
// the roost runs ten seconds. No libm call runs, and nothing is allocated
// after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Oyamel {
const char* NAME = "Oyamel";
const char* const KNOB_LABELS[4] = {"Sun", "Boughs", "Spring", "Thirst"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int32_t W = FRAME_W;
constexpr int32_t H = FRAME_H;
constexpr int32_t N = W * H;
constexpr int32_t TICK = 16667;
constexpr int32_t PRESTEPS = 600;
constexpr int32_t LW = 16;
constexpr int32_t LH = 32;
constexpr int32_t MAXB = 9;
constexpr int32_t MAXS = 12;
constexpr int32_t NS = MAXB * MAXS;
constexpr int32_t NA = 256;
constexpr int32_t CAPN = 96;
constexpr int32_t PER = 20;
constexpr int32_t NBEAM = 5;
constexpr int32_t BASE = 70;
constexpr int32_t TH_OPEN = 112;
constexpr int32_t TH_LAND = 122;
constexpr int32_t SINB = 6918;
constexpr int32_t COSB = 14849;

static const int32_t WING[3] = {255, 116, 10};
static const int32_t WINGD[3] = {196, 70, 6};
static const int32_t VEIN[3] = {14, 8, 6};
static const int32_t SCALE[3] = {150, 116, 82};
static const int32_t SCALED[3] = {76, 58, 44};
static const int32_t NEEDLE[3] = {26, 58, 40};
static const int32_t NEEDLEL[3] = {70, 120, 54};
static const int32_t SUNC[3] = {255, 226, 168};

static const int32_t CLOUDT[11] = {236, 224, 206, 184, 158, 132, 104, 78, 56, 38, 24};
static const int32_t BEAMS[11] = {80, 110, 140, 170, 200, 226, 240, 250, 256, 256, 256};
static const int32_t BWID[11] = {520, 640, 760, 900, 1050, 1200, 1400, 1650, 1950, 2300, 2700};
static const int32_t FLYT[11] = {184, 176, 168, 160, 152, 144, 136, 128, 122, 116, 110};
static const int32_t ROAM[11] = {40, 60, 80, 110, 150, 200, 260, 330, 400, 480, 560};
static const int32_t WOO[11] = {0, 0, 0, 2, 5, 9, 16, 26, 40, 58, 80};
static const int32_t DRIFT[11] = {0, 0, 0, 0, 0, 0, 4, 9, 14, 20, 26};
static const int32_t GROUNDH[11] = {0, 0, 3, 6, 8, 10, 13, 16, 19, 22, 24};
static const int32_t REST[11] = {0, 0, 1, 1, 2, 3, 5, 8, 12, 17, 24};
static const int32_t THIRST[11] = {0, 0, 4, 8, 12, 18, 30, 46, 66, 90, 120};

static int16_t SIN[4096];
static int32_t BLT[CAPN + 1];
static uint8_t XA[W];
static int16_t XW[W];
static uint8_t YA[H];
static int16_t YW[H];
static int32_t SR[W];
static int32_t ZR[W];
static int32_t CR[W];
static int32_t BL[W];
static int16_t QU[MAXB * W];   // how far down its curve a bough is u LEDs out
static uint8_t TIPM[MAXB * W]; // which needles are new growth, by bough and column, a bit for each row
static int32_t BS[W];

static uint8_t* NZ = nullptr;
static uint8_t* BG = nullptr;
static uint8_t* GROUND = nullptr;  // 0 mud, 1 water, 2 stone
static int16_t* SUNY = nullptr;    // the sun on surfaces, a pair of LEDs to a value, for this frame
static int16_t* AMB = nullptr;     // the sky's light, the same way, 160..256
static uint8_t* FB = nullptr;
static uint8_t* SKY = nullptr;  // the far forest and its shafts, kept between frames
static uint32_t dirtyL = 0xFFFFFFFFu;  // light rows changed since the last frame, a bit each
static int32_t skyYg = -1;  // where the ground began when the sky was last drawn

static uint32_t seed = 1;
static bool inited = false;
static int32_t tacc = 0;
static int32_t steps = 0;
static int32_t k1V = 0, k2V = 4096, k3V = 0, k4V = 245;
static float sunK = 0.0f, boughsK = 2.0f, springK = 0.0f, thirstK = 0.06f;
static int32_t nb = 0, yg = H, lk2 = -1, lyg = -1;
static int32_t driftK = 0, roamK = 0, thirstP = 0, wooK = 0;  // the knobs' pull on a flight, read once a step
static int32_t w1 = 0, w2 = 0, w3 = 0, wou = 0, wx = 0, cox = 0, coy = 0, fox = 0;
static int32_t gust = 0;  // the wind in the canopy

static int32_t bp[NBEAM], bw[NBEAM], bs[NBEAM], bv[NBEAM], bph[NBEAM];
static int16_t sung[LW * LH];  // sun reaching a surface, 0..256
static int16_t hzg[LW * LH];   // sun lighting the air
static int16_t clg[LW * LH];   // the sky's light through the cloud

static int32_t side[MAXB], yr[MAXB], blen[MAXB], droop[MAXB], sag[MAXB], bj[MAXB], nsl[MAXB];
static int32_t swy[MAXB], swv[MAXB];  // how far the wind has a bough bobbing, 256ths
static int32_t cnt[NS], warm[NS];

static uint8_t as[NA];  // 0 none, 1 flying, 2 making for a bunch, 3 going to drink, 4 drinking, 5 a pair falling, 6 a pair resting, 7 a pair rising, 8 leaving, 9 a falling clump
static int32_t ax[NA], ay[NA], aw[NA], at[NA], atx[NA], aty[NA];
static int16_t avx[NA], avy[NA], ah[NA], aph[NA], agl[NA], atg[NA], au[NA];
static uint8_t atn[NA];

static int32_t wyc[W];

static bool ready() { return NZ && BG && GROUND && SUNY && AMB && FB && SKY; }

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t nextR() {
  uint32_t s = seed;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  seed = s;
  return s;
}
static inline int32_t rndInt(int32_t m) { return (int32_t)(((nextR() >> 16) * (uint32_t)m) >> 16); }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }

static int32_t isqrt(int32_t v) {
  int32_t r = 0;
  int32_t bit = 1 << 30;
  while (bit > v) bit >>= 2;
  while (bit) {
    if (v >= r + bit) {
      v -= r + bit;
      r = (r >> 1) + bit;
    } else {
      r >>= 1;
    }
    bit >>= 2;
  }
  return r;
}

static inline uint32_t hsh(int32_t x, int32_t y) {
  uint32_t h = (uint32_t)x * 374761393u + (uint32_t)y * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return h ^ (h >> 16);
}
static inline int32_t smooth(int32_t f) { return (f * f * (768 - 2 * f)) >> 16; }

static int32_t nzAt(int32_t x8, int32_t y8) {
  const int32_t x = x8 >> 8;
  const int32_t y = y8 >> 8;
  const int32_t fx = x8 & 255;
  const int32_t fy = y8 & 255;
  const int32_t a = NZ[(y & 127) * W + (x & 63)];
  const int32_t b = NZ[(y & 127) * W + ((x + 1) & 63)];
  const int32_t c = NZ[((y + 1) & 127) * W + (x & 63)];
  const int32_t d = NZ[((y + 1) & 127) * W + ((x + 1) & 63)];
  const int32_t t = a + (((b - a) * fx) >> 8);
  const int32_t u = c + (((d - c) * fx) >> 8);
  return t + (((u - t) * fy) >> 8);
}

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(sunK * 4096.0f)));
  k2V = imax(0, imin(8192, PFMath::ifloor(boughsK * 2048.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(springK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(thirstK * 4096.0f)));
}

static int32_t lerpK(const int32_t* tab, int32_t k) {
  const int32_t q = (k + 4096) * 10;
  const int32_t i = q >> 13;
  const int32_t f = q & 8191;
  if (i >= 10) return tab[10];
  return tab[i] + (((tab[i + 1] - tab[i]) * f) >> 13);
}

// -------- layout --------

static int32_t ycAt(int32_t j, int32_t u) {
  // the bough's middle line u LEDs from its root, 256ths
  const int32_t q = QU[j * W + u];  // ((u * u) << 8) / (L * L), kept from begin()
  return yr[j] + (((droop[j] + sag[j]) * q) >> 8) + ((swy[j] * q) >> 8);
}

static inline int32_t slotU(int32_t s) { return 8 + s * 6; }

static inline int32_t slotX(int32_t j, int32_t s) {
  const int32_t u = slotU(s);
  return side[j] ? W - 1 - u : u;
}

static int32_t freeAgent() {
  for (int32_t k = 0; k < 6; k++) {
    const int32_t i = rndInt(NA);
    if (!as[i]) return i;
  }
  for (int32_t i = 0; i < NA; i++)
    if (!as[i]) return i;
  return -1;
}

static void launch(int32_t a, int32_t x8, int32_t y8, int32_t wm) {
  as[a] = 1;
  ax[a] = x8;
  ay[a] = y8;
  avx[a] = (int16_t)(rndInt(81) - 40);
  avy[a] = (int16_t)(40 + rndInt(40));  // they drop before the first flap
  ah[a] = (int16_t)rndInt(4096);
  aw[a] = wm;
  aph[a] = (int16_t)rndInt(4096);
  agl[a] = 0;
  at[a] = 0;
  atg[a] = -1;
  au[a] = 1;
  atn[a] = (uint8_t)rndInt(256);
}

static void layout() {
  const int32_t nbn = 3 + ((k2V * 6 + 4096) >> 13);
  const int32_t gh = lerpK(GROUNDH, k4V);
  const int32_t ygn = H - gh;
  if (nbn == lk2 && ygn == lyg) return;
  // boughs that go send their butterflies off
  for (int32_t j = nbn; j < nb; j++) {
    for (int32_t s = 0; s < nsl[j]; s++) {
      const int32_t c = j * MAXS + s;
      while (cnt[c] > 0) {
        const int32_t a = freeAgent();
        if (a < 0) break;
        const int32_t x8 = slotX(j, s) * 256 + 128;
        const int32_t y8 = ycAt(j, slotU(s)) + 512 + rndInt(1024);
        launch(a, x8, y8, 200 << 8);
        cnt[c]--;
      }
      cnt[c] = 0;
      warm[c] = BASE << 8;
    }
  }
  nb = nbn;
  yg = ygn;
  lk2 = nbn;
  lyg = ygn;
  const int32_t top = 5;
  const int32_t bot = gh ? yg - 14 : H - 18;
  for (int32_t j = 0; j < nb; j++) {
    yr[j] = (top << 8) + ((((j * 2 + 1) * (bot - top)) << 8) / (2 * nb)) + ((bj[j] * (bot - top)) / (nb * 8));
    nsl[j] = imin(MAXS, (blen[j] - 12) / 6 + 1);
  }
  // the wet ground: mud, a winding trickle, stones
  if (gh) {
    for (int32_t x = 0; x < W; x++) {
      wyc[x] = (yg << 8) + gh * 150 + ((SIN[(x * 53 + 700) & 4095] * gh * 40) >> 14) + ((SIN[(x * 131 + 1900) & 4095] * gh * 14) >> 14);
    }
    for (int32_t y = yg; y < H; y++)
      for (int32_t x = 0; x < W; x++) {
        const int32_t i = y * W + x;
        const int32_t d = (y << 8) + 128 - wyc[x];
        const int32_t hw = 192 + gh * 26;
        if (d > -hw && d < hw) GROUND[i] = 1;
        else if (NZ[((y * 2) & 127) * W + ((x * 2 + 9) & 63)] > 200) GROUND[i] = 2;
        else GROUND[i] = 0;
      }
  }
}

// -------- the light --------

static void light(int32_t sb, int32_t part) {
  dirtyL |= 0xFFu << (part * 8);
  for (int32_t cy = part * 8; cy < part * 8 + 8; cy++)
    for (int32_t cx = 0; cx < LW; cx++) {
      const int32_t X8 = cx * 1024 + 384;
      const int32_t Y8 = cy * 1024 + 384;
      const int32_t p = (X8 * COSB - Y8 * SINB) >> 14;  // across the shafts
      const int32_t q = (X8 * SINB + Y8 * COSB) >> 14;  // down them
      int32_t beam = 0;
      for (int32_t b = 0; b < NBEAM; b++) {
        const int32_t w = bw[b];
        int32_t d = p - bp[b];
        if (d < 0) d = -d;
        if (d >= w) continue;
        const int32_t f = (d << 8) / w;
        const int32_t k = (bs[b] * (224 + ((SIN[bph[b]] * 32) >> 14))) >> 8;  // the canopy sways
        const int32_t f2 = (f * f) >> 8;
        beam += (k * (256 - ((f2 * f2) >> 8))) >> 8;  // flat across, falling off at the edges
      }
      if (beam > 256) beam = 256;
      const int32_t c = nzAt((X8 >> 2) + cox, (Y8 >> 2) + coy);
      int32_t cl = (c * 256 - wx) >> 6;  // through the cloud
      cl = cl < 0 ? 0 : cl > 256 ? 256 : cl;
      const int32_t hz = (((beam * (cl < 80 ? 80 : cl)) >> 8) * sb) >> 8;  // a thin cloud still lets a pale shaft through
      const int32_t n = nzAt(p + p + fox, (q >> 1) + 4000);
      int32_t fl = 120 + ((n * 180) >> 8);  // the canopy breaks a shaft into flecks
      if (fl > 256) fl = 256;
      const int32_t sv = (hz * fl) >> 7;
      sung[cy * LW + cx] = (int16_t)(sv > 256 ? 256 : sv);
      hzg[cy * LW + cx] = (int16_t)hz;
      clg[cy * LW + cx] = (int16_t)((cl + c) >> 1);  // thicker and thinner cloud, even when it covers the sun
    }
}

static int32_t sunAt(int32_t x8, int32_t y8) {
  int32_t fx = (x8 - 384) >> 2;
  int32_t fy = (y8 - 384) >> 2;
  if (fx < 0) fx = 0;
  if (fx > (LW - 1) * 256 - 1) fx = (LW - 1) * 256 - 1;
  if (fy < 0) fy = 0;
  if (fy > (LH - 1) * 256 - 1) fy = (LH - 1) * 256 - 1;
  const int32_t cx = fx >> 8;
  const int32_t cy = fy >> 8;
  const int32_t ux = fx & 255;
  const int32_t uy = fy & 255;
  const int32_t i = cy * LW + cx;
  const int32_t a = sung[i];
  const int32_t b = sung[i + 1];
  const int32_t c = sung[i + LW];
  const int32_t d = sung[i + LW + 1];
  const int32_t t = a + (((b - a) * ux) >> 8);
  const int32_t u = c + (((d - c) * ux) >> 8);
  return t + (((u - t) * uy) >> 8);
}

static void newBeam(int32_t b, int32_t from) {
  bw[b] = (lerpK(BWID, k1V) * (160 + rndInt(192))) >> 8;
  bs[b] = 150 + rndInt(107);
  bv[b] = 1 + rndInt(3);
  bph[b] = rndInt(4096);
  bp[b] = from;
}

// -------- butterflies --------

static void pickSlot(int32_t a) {
  int32_t best = -1;
  int32_t bsc = 1 << 30;
  const int32_t x = ax[a] >> 8;
  const int32_t y = ay[a] >> 8;
  for (int32_t k = 0; k < 8; k++) {
    const int32_t j = rndInt(nb);
    const int32_t s = rndInt(nsl[j]);
    const int32_t c = j * MAXS + s;
    if (cnt[c] + au[a] > CAPN) continue;
    const int32_t dx = slotX(j, s) - x;
    const int32_t dy = (ycAt(j, slotU(s)) >> 8) - y;
    const int32_t score = (dx < 0 ? -dx : dx) + (dy < 0 ? -dy : dy) - (cnt[c] >> 2);
    if (score < bsc) {
      bsc = score;
      best = c;
    }
  }
  atg[a] = (int16_t)best;
}

// steer toward a point at a pace
static int32_t steer(int32_t a, int32_t tx, int32_t ty, int32_t pace) {
  const int32_t dx = tx - ax[a];
  const int32_t dy = ty - ay[a];
  const int32_t dd = isqrt((dx >> 4) * (dx >> 4) + (dy >> 4) * (dy >> 4)) << 4;
  if (dd < 64) return dd;
  const int32_t vx = (dx * pace) / dd;
  const int32_t vy = (dy * pace) / dd;
  avx[a] = (int16_t)(avx[a] + ((vx - avx[a]) >> 3));
  avy[a] = (int16_t)(avy[a] + ((vy - avy[a]) >> 3));
  return dd;
}

static void flap(int32_t a, int32_t sunny) {
  if (agl[a] > 0) {
    agl[a]--;
    aph[a] = 0;
    return;
  }
  const int32_t old = aph[a];
  aph[a] = (int16_t)((old + 330 + (atn[a] & 63)) & 4095);
  if (aph[a] < old && rndInt(256) < 70 + (sunny >> 1)) agl[a] = (int16_t)(12 + rndInt(30));
}

static void stepAgent(int32_t a) {
  const int32_t s = as[a];
  const int32_t yg8 = yg << 8;
  if (s == 9) {
    // a clump torn from a bough: it falls, turning, and bursts
    avy[a] += 3;
    ax[a] += avx[a];
    ay[a] += avy[a];
    aph[a] = (int16_t)((aph[a] + 40) & 4095);
    at[a]--;
    if (at[a] <= 0 || ay[a] > yg8 - 512) {
      const int32_t x8 = ax[a];
      const int32_t y8 = ay[a];
      int32_t m = au[a];
      as[a] = 0;
      while (m > 0) {
        const int32_t b = freeAgent();
        if (b < 0) break;
        const int32_t lx = x8 + rndInt(1536) - 768;
        const int32_t ly = y8 + rndInt(1024) - 512;
        launch(b, lx, ly, 230 << 8);
        avy[b] = (int16_t)(-40 - rndInt(60));
        m--;
      }
    }
    return;
  }
  const int32_t sun = sunAt(ax[a], ay[a]);
  const int32_t tw = (BASE + ((sun * (255 - BASE)) >> 8)) << 8;
  aw[a] += (tw - aw[a]) >> 8;
  if (s == 4 || s == 6) {
    // sitting on the wet ground
    at[a]--;
    if (s == 4 && agl[a] > 0) agl[a]--;
    else if (s == 4 && rndInt(512) < 3 + (sun >> 5)) agl[a] = (int16_t)(20 + rndInt(60));  // a moment with the wings open
    if (at[a] <= 0 || yg >= H) {
      if (s == 6) {
        as[a] = 7;
        aw[a] = 200 << 8;
        pickSlot(a);
        avy[a] = -30;
      } else {
        as[a] = 1;
        aw[a] = 190 << 8;
        avy[a] = -60;
        ah[a] = (int16_t)(3072 + rndInt(512) - 256);
      }
    }
    return;
  }
  if (s == 5) {
    // a courting pair tumbling down
    aph[a] = (int16_t)((aph[a] + 90) & 4095);
    ax[a] += (SIN[aph[a]] * 3) >> 12;
    ay[a] += 70;
    if (yg < H && ay[a] >= aty[a]) {
      as[a] = 6;
      at[a] = 360 + rndInt(600);
      ay[a] = aty[a];
    } else if (ay[a] > (H - 3) << 8) {
      as[a] = 7;
      pickSlot(a);
    }
    if (ax[a] < 512) ax[a] = 512;
    if (ax[a] > (W - 3) << 8) ax[a] = (W - 3) << 8;
    return;
  }
  flap(a, sun);
  if (s == 1) {
    // flying: wander, drawn to the lit air, pulled north-east in spring
    int32_t h = ah[a] + rndInt(49) - 24;
    const int32_t ch = SIN[(h + 1024) & 4095];
    const int32_t sh = SIN[h & 4095];
    const int32_t l = sunAt(ax[a] + ((SIN[(h + 1324) & 4095] * 6) >> 6), ay[a] + ((SIN[(h + 300) & 4095] * 6) >> 6));
    const int32_t r = sunAt(ax[a] + ((SIN[(h + 724) & 4095] * 6) >> 6), ay[a] + ((SIN[(h - 300) & 4095] * 6) >> 6));
    if (l > r + 8) h += 14;
    else if (r > l + 8) h -= 14;
    const int32_t x = ax[a];
    const int32_t y = ay[a];
    // keep off the edges and out of the ground
    if (x < 1536 && ch < 0) h += sh > 0 ? -48 : 48;
    if (x > (W - 6) << 8 && ch > 0) h += sh > 0 ? 48 : -48;
    if (y < 1024 && sh < 0) h += ch > 0 ? 40 : -40;
    if (y > yg8 - 1536 && sh > 0) h += ch > 0 ? -40 : 40;
    const int32_t dr = driftK;
    if (dr) {
      // north-east is heading 3584
      const int32_t e = ((3584 - h + 2048) & 4095) - 2048;
      h += (e * dr) >> 11;
    }
    ah[a] = (int16_t)(h & 4095);
    const int32_t pace = 40 + (atn[a] >> 3) + (agl[a] > 0 ? 14 : 0);
    const int32_t vx = (SIN[(ah[a] + 1024) & 4095] * pace) >> 14;
    const int32_t vy = (SIN[ah[a]] * pace) >> 14;
    avx[a] = (int16_t)(avx[a] + ((vx - avx[a]) >> 3));
    avy[a] = (int16_t)(avy[a] + ((vy - avy[a]) >> 3));
    // the flight runs out when the air has cooled it
    at[a]++;
    if (aw[a] < TH_LAND << 8 && at[a] > roamK) {
      as[a] = 2;
      pickSlot(a);
    } else if (yg < H && rndInt(65536) < thirstP) {
      as[a] = 3;
      const int32_t gx = 3 + rndInt(W - 6);
      atx[a] = gx << 8;
      const int32_t sd = rndInt(2) ? 1 : -1;
      int32_t gy = wyc[gx] + sd * (384 + rndInt(512) + ((H - yg) << 3));
      if (gy < (yg << 8) + 384) gy = (yg << 8) + 384;
      if (gy > (H - 2) << 8) gy = (H - 2) << 8;
      aty[a] = gy;
    } else if (rndInt(65536) < wooK) {
      // a male catches a female close by
      for (int32_t k = 0; k < 6; k++) {
        const int32_t b = rndInt(NA);
        if (b == a || as[b] != 1) continue;
        const int32_t dx = ax[b] - x;
        const int32_t dy = ay[b] - y;
        if (dx > -1536 && dx < 1536 && dy > -1536 && dy < 1536) {
          as[b] = 0;
          as[a] = 5;
          au[a] = 2;
          aph[a] = (int16_t)rndInt(4096);
          const int32_t gy = yg < H ? (yg << 8) + 512 + rndInt(imax(1, ((H - yg - 3) << 8) + 1)) : H << 8;
          aty[a] = gy;
          break;
        }
      }
    }
  } else if (s == 2 || s == 7) {
    // making for a bunch; a pair flies slower
    if (aw[a] > (TH_LAND + 40) << 8 && s == 2) {
      as[a] = 1;
      at[a] = 0;
    } else {
      const int32_t c = atg[a];
      const int32_t j = c / MAXS;
      const int32_t sl = c - j * MAXS;
      if (c < 0 || j >= nb || cnt[c] + au[a] > CAPN) {
        pickSlot(a);
      } else {
        // it weaves a little on the way in
        ah[a] = (int16_t)((ah[a] + rndInt(49) - 24) & 4095);
        const int32_t tx = (slotX(j, sl) << 8) + 128 + ((SIN[(ah[a] + 1024) & 4095] * 640) >> 14);
        const int32_t ty = ycAt(j, slotU(sl)) + 640 + BLT[cnt[c]] + ((SIN[ah[a]] * 384) >> 14);
        const int32_t d = steer(a, tx, ty, s == 7 ? 34 : 48);
        if (d < 640) {
          cnt[c] += au[a];
          as[a] = 0;
          return;
        }
      }
    }
  } else if (s == 3) {
    if (yg >= H) {
      as[a] = 1;
    } else {
      const int32_t d = steer(a, atx[a], aty[a], 52);
      if (d < 300) {
        as[a] = 4;
        ax[a] = atx[a];
        ay[a] = aty[a];
        avx[a] = 0;
        avy[a] = 0;
        at[a] = 300 + rndInt(1200);
        agl[a] = 0;
        return;
      }
    }
  } else if (s == 8) {
    // leaving the roost by the nearest side
    steer(a, ax[a] < 32 << 8 ? -2048 : (W + 8) << 8, ay[a] - 2048, 56);
    if (ax[a] < -1024 || ax[a] > (W + 4) << 8) {
      as[a] = 0;
      return;
    }
  }
  // the beat of the wings lifts and drops it a little
  const int32_t bob = (SIN[aph[a]] * 10) >> 14;
  ax[a] += avx[a];
  ay[a] += avy[a] - bob;
  if (s != 8) {
    if (ax[a] < 512) ax[a] = 512;
    if (ax[a] > (W - 3) << 8) ax[a] = (W - 3) << 8;
  }
  if (ay[a] < 256) ay[a] = 256;
  if (ay[a] > (H - 2) << 8) ay[a] = (H - 2) << 8;
}

// -------- a step --------

static void step() {
  steps++;
  // weather: three slow waves that never line up, and a walk
  w1 = (w1 + 419) & 0xfffff;
  w2 = (w2 + 263) & 0xfffff;
  w3 = (w3 + 643) & 0xfffff;
  wou += rndInt(2773) - 1386 - (wou >> 11);
  const int32_t wave = (SIN[w1 >> 8] * 34 + SIN[w2 >> 8] * 22 + SIN[w3 >> 8] * 18) >> 14;
  const int32_t wxn = lerpK(CLOUDT, k1V) + wave + (wou >> 10);
  wx = (wxn < 8 ? 8 : wxn > 250 ? 250 : wxn) << 8;
  cox = (cox + 7) & 16383;
  coy = (coy + 2) & 32767;
  fox = (fox + 3) & 16383;
  // the shafts creep as the sun moves, and sway with the canopy
  const int32_t sb = lerpK(BEAMS, k1V);
  for (int32_t b = 0; b < NBEAM; b++) {
    bp[b] -= bv[b];
    bph[b] = (bph[b] + 7 + b) & 4095;
    if (bp[b] < -15360) newBeam(b, 17920);
  }
  light(sb, steps & 3);  // a quarter of the grid each step
  // the wind gusts through the canopy and the boughs bob, the tips most
  gust += rndInt(129) - 64 - (gust >> 8);
  for (int32_t j = 0; j < nb; j++) {
    swv[j] += ((gust - swy[j]) >> 5) - (swv[j] >> 4) + rndInt(33) - 16;
    swy[j] += swv[j] >> 2;
  }
  // boughs bow under their load
  if ((steps & 7) == 0)
    for (int32_t j = 0; j < nb; j++) {
      int32_t load = 0;
      for (int32_t s = 0; s < nsl[j]; s++) load += cnt[j * MAXS + s];
      const int32_t t = (load * 256) / 72;
      sag[j] += (t - sag[j]) >> 4;
    }
  // bunches warm in the sun and send off butterflies
  const int32_t fly = lerpK(FLYT, k3V);
  const int32_t rest = lerpK(REST, k3V);
  for (int32_t j = 0; j < nb; j++)
    for (int32_t s = 0; s < nsl[j]; s++) {
      const int32_t c = j * MAXS + s;
      const int32_t x8 = slotX(j, s) * 256 + 128;
      const int32_t y8 = ycAt(j, slotU(s)) + 640 + (BLT[cnt[c]] >> 1);
      const int32_t sun = sunAt(x8, y8);
      const int32_t tw = (BASE + ((sun * (255 - BASE)) >> 8)) << 8;
      warm[c] += (tw - warm[c]) >> 8;
      const int32_t over = (warm[c] >> 8) - fly;
      if (cnt[c] > 0 && rndInt(65536) < (over > 0 ? over * 22 : 0) + cnt[c] * rest) {
        const int32_t a = freeAgent();
        if (a >= 0) {
          cnt[c]--;
          const int32_t lx = x8 + rndInt(1024) - 512;
          const int32_t ly = y8 + rndInt(BLT[cnt[c]] + 256);
          launch(a, lx, ly, warm[c] + (10 << 8));
        }
      }
    }
  // now and then a heavy bunch tears loose
  if (nb && rndInt(4096) < 6) {
    const int32_t j = rndInt(nb);
    const int32_t s = rndInt(nsl[j]);
    const int32_t c = j * MAXS + s;
    if (cnt[c] > 44) {
      const int32_t a = freeAgent();
      if (a >= 0) {
        const int32_t m = (cnt[c] * (90 + rndInt(80))) >> 8;
        cnt[c] -= m;
        as[a] = 9;
        au[a] = (int16_t)m;
        ax[a] = slotX(j, s) * 256 + 128;
        ay[a] = ycAt(j, slotU(s)) + 640 + BLT[cnt[c]];
        avx[a] = (int16_t)(rndInt(41) - 20);
        avy[a] = 0;
        at[a] = 40 + rndInt(40);
        aph[a] = (int16_t)rndInt(4096);
      }
    }
  }
  driftK = lerpK(DRIFT, k3V);
  roamK = lerpK(ROAM, k3V);
  thirstP = lerpK(THIRST, k4V);
  wooK = lerpK(WOO, k3V);
  for (int32_t a = 0; a < NA; a++)
    if (as[a]) stepAgent(a);
  // the roost keeps its numbers: newcomers fly in, the extra fly out
  if (steps % 30 == 0) {
    int32_t slots = 0;
    int32_t u = 0;
    for (int32_t j = 0; j < nb; j++) {
      slots += nsl[j];
      for (int32_t s = 0; s < nsl[j]; s++) u += cnt[j * MAXS + s];
    }
    for (int32_t a = 0; a < NA; a++)
      if (as[a] && as[a] != 8) u += au[a];
    const int32_t target = slots * PER;
    if (u < target - 4) {
      int32_t n = (target - u) >> 5;
      if (n < 1) n = 1;
      if (n > 6) n = 6;
      while (n-- > 0) {
        const int32_t a = freeAgent();
        if (a < 0) break;
        const int32_t fromSide = rndInt(2);
        int32_t lx;
        if (fromSide) lx = rndInt(2) ? -512 : (W + 1) << 8;
        else lx = rndInt(W) << 8;
        const int32_t ly = fromSide ? (8 + rndInt(40)) << 8 : -512;
        launch(a, lx, ly, (TH_LAND + 20) << 8);
        ah[a] = (int16_t)(1024 + rndInt(1024) - 512);
      }
    } else if (u > target + 4) {
      for (int32_t k = 0; k < 4; k++) {
        const int32_t a = rndInt(NA);
        if (as[a] == 1) {
          as[a] = 8;
          break;
        }
      }
    }
  }
}

static void begin() {
  seed = rnd32() | 1u;
  for (int32_t j = 0; j < MAXB; j++) {
    side[j] = (j + 1) & 1;
    blen[j] = 44 + rndInt(16);
    droop[j] = (2 << 8) + rndInt(3 << 8);
    bj[j] = rndInt(9) - 4;
    sag[j] = 0;
    const int32_t LL = blen[j] * blen[j];
    for (int32_t u = 0; u < W; u++) QU[j * W + u] = (int16_t)(((u * u) << 8) / LL);
  }
  w1 = rndInt(4096) << 8;
  w2 = rndInt(4096) << 8;
  w3 = rndInt(4096) << 8;
  wou = -(40 << 10);  // the day opens with the sun out
  cox = rndInt(16384);
  coy = rndInt(32768);
  for (int32_t b = 0; b < NBEAM; b++) newBeam(b, -13000 + b * 6600 + rndInt(2000));
  layout();
  for (int32_t j = 0; j < nb; j++)
    for (int32_t s = 0; s < nsl[j]; s++) {
      const int32_t c = j * MAXS + s;
      cnt[c] = PER - 12 + rndInt(25);
      warm[c] = BASE << 8;
    }
  for (int32_t k = 0; k < PRESTEPS; k++) step();
}

template <typename T>
static T* grabMem(int32_t count) {
  return (T*)PFMem::alloc(count * (int32_t)sizeof(T));
}

void setup() {
  {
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
  }
  for (int32_t n = 0; n <= CAPN; n++) BLT[n] = (isqrt(n * 65536) * 563) >> 8;  // 2.2 sqrt(n)
  for (int32_t x = 0; x < W; x++) {
    const int32_t fx = x * 64 + 32 - 128;
    XA[x] = (uint8_t)(fx < 0 ? 0 : imin(LW - 2, fx >> 8));
    XW[x] = (int16_t)(fx < 0 ? 0 : (fx >> 8) >= LW - 1 ? 256 : fx & 255);
  }
  for (int32_t y = 0; y < H; y++) {
    const int32_t fy = y * 64 + 32 - 128;
    YA[y] = (uint8_t)(fy < 0 ? 0 : imin(LH - 2, fy >> 8));
    YW[y] = (int16_t)(fy < 0 ? 0 : (fy >> 8) >= LH - 1 ? 256 : fy & 255);
  }
  if (!NZ) NZ = grabMem<uint8_t>(N);
  if (!BG) BG = grabMem<uint8_t>(N * 3);
  if (!GROUND) GROUND = grabMem<uint8_t>(N);
  if (!SUNY) SUNY = grabMem<int16_t>(N / 2);
  if (!AMB) AMB = grabMem<int16_t>(N / 2);
  if (!FB) FB = grabMem<uint8_t>(N * 3);
  if (!SKY) SKY = grabMem<uint8_t>(N * 3);
  if (ready()) {
    // a smooth noise that wraps at 64 x 128, two octaves
    for (int32_t y = 0; y < H; y++)
      for (int32_t x = 0; x < W; x++) {
        int32_t v = 0;
        for (int32_t o = 0; o < 2; o++) {
          const int32_t c = o == 0 ? 8 : 4;
          const int32_t cw = W / c;
          const int32_t ch = H / c;
          const int32_t gx = x / c;
          const int32_t gy = y / c;
          const int32_t fx = smooth(((x - gx * c) * 256 + 128) / c);
          const int32_t fy = smooth(((y - gy * c) * 256 + 128) / c);
          const int32_t a = (int32_t)(hsh(gx + o * 101, gy + o * 211) & 255);
          const int32_t b = (int32_t)(hsh(((gx + 1) % cw) + o * 101, gy + o * 211) & 255);
          const int32_t cc = (int32_t)(hsh(gx + o * 101, ((gy + 1) % ch) + o * 211) & 255);
          const int32_t d = (int32_t)(hsh(((gx + 1) % cw) + o * 101, ((gy + 1) % ch) + o * 211) & 255);
          const int32_t top = a + (((b - a) * fx) >> 8);
          const int32_t bot = cc + (((d - cc) * fx) >> 8);
          v += (top + (((bot - top) * fy) >> 8)) * (o == 0 ? 2 : 1);
        }
        v = (v / 3 - 128) * 2 + 128;
        NZ[y * W + x] = (uint8_t)(v < 0 ? 0 : v > 255 ? 255 : v);
      }
    // the far forest behind the boughs: blue-green dark, trunks, a paler gap at the top
    static const int32_t TX[5] = {6, 19, 33, 46, 57};
    static const int32_t TWD[5] = {3, 2, 4, 2, 3};
    for (int32_t y = 0; y < H; y++)
      for (int32_t x = 0; x < W; x++) {
        const int32_t i = y * W + x;
        const int32_t n = NZ[i];
        const int32_t m = NZ[((y * 3) & 127) * W + ((x * 2 + 17) & 63)];
        int32_t r = 7 + ((n * 6) >> 8);
        int32_t g = 20 + ((n * 14) >> 8) + ((m * 6) >> 8);
        int32_t b = 26 + ((n * 12) >> 8);
        const int32_t top = y < 40 ? 40 - y : 0;  // the canopy thins toward the top
        r += (top * 9) >> 5;
        g += (top * 14) >> 5;
        b += (top * 18) >> 5;
        for (int32_t k = 0; k < 5; k++) {
          const int32_t wob = (SIN[(y * 23 + k * 700) & 4095] * 3) >> 15;
          const int32_t d = x - TX[k] - wob;
          if (d >= 0 && d < TWD[k]) {
            r = (r * 120) >> 8;
            g = (g * 110) >> 8;
            b = (b * 120) >> 8;
          }
        }
        BG[i * 3] = (uint8_t)((r * 208) >> 8);  // in the canopy's shade, whatever the cloud does
        BG[i * 3 + 1] = (uint8_t)((g * 208) >> 8);
        BG[i * 3 + 2] = (uint8_t)((b * 208) >> 8);
      }
    for (int32_t i = 0; i < N; i++) {
      GROUND[i] = 0;
    }
    for (int32_t j = 0; j < MAXB; j++)
      for (int32_t x = 0; x < W; x++) {
        uint8_t m = 0;
        for (int32_t dy = -3; dy <= 2; dy++)
          if (NZ[((x * 3 + dy * 7 + j * 11) & 127) * W + ((x * 5 + dy * 3 + j * 13) & 63)] > 150) m |= (uint8_t)(1 << (dy + 3));
        TIPM[j * W + x] = m;
      }
    for (int32_t i = 0; i < N / 2; i++) {
      SUNY[i] = 0;
      AMB[i] = 0;
    }
  }
  for (int32_t a = 0; a < NA; a++) {
    as[a] = 0;
    ax[a] = ay[a] = aw[a] = at[a] = atx[a] = aty[a] = 0;
    avx[a] = avy[a] = ah[a] = aph[a] = agl[a] = atg[a] = au[a] = 0;
    atn[a] = 0;
  }
  for (int32_t c = 0; c < NS; c++) {
    cnt[c] = 0;
    warm[c] = 0;
  }
  for (int32_t j = 0; j < MAXB; j++) side[j] = yr[j] = blen[j] = droop[j] = sag[j] = bj[j] = nsl[j] = swy[j] = swv[j] = 0;
  for (int32_t b = 0; b < NBEAM; b++) bp[b] = bw[b] = bs[b] = bv[b] = bph[b] = 0;
  for (int32_t i = 0; i < LW * LH; i++) sung[i] = hzg[i] = clg[i] = 0;
  for (int32_t x = 0; x < W; x++) wyc[x] = 0;
  steps = 0;
  driftK = roamK = thirstP = wooK = 0;
  nb = 0;
  yg = H;
  lk2 = -1;
  lyg = -1;
  w1 = w2 = w3 = wou = wx = cox = coy = fox = gust = 0;
  inited = false;
  tacc = 0;
  dirtyL = 0xFFFFFFFFu;
  skyYg = -1;
}

void update(float dtS, const InputFrame& input) {
  PFParams::apply(input, 0, &sunK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &boughsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &springK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &thirstK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dtS * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    begin();
  }
  layout();
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

// -------- drawing --------

static inline void put(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const int32_t o = (y * W + x) * 3;
  FB[o] = (uint8_t)(r > 255 ? 255 : r);
  FB[o + 1] = (uint8_t)(g > 255 ? 255 : g);
  FB[o + 2] = (uint8_t)(b > 255 ? 255 : b);
}

// a butterfly: open, half open or shut by its wing phase, lit by the sun where it is
static void butterfly(int32_t x, int32_t y, int32_t ph, int32_t glide, int32_t tone, int32_t lit) {
  const int32_t k = 150 + ((lit * 106) >> 8) + (tone & 31) - 16;
  const int32_t wr = (WING[0] * k) >> 8;
  const int32_t wg = ((WING[1] + ((tone >> 5) & 7) * 3 - 10) * k) >> 8;
  const int32_t wb = (WING[2] * k) >> 8;
  const int32_t dr = (WINGD[0] * k) >> 8;
  const int32_t dg = (WINGD[1] * k) >> 8;
  const int32_t db = (WINGD[2] * k) >> 8;
  const int32_t open = glide ? 32768 : SIN[(ph + 1024) & 4095] + 16384;  // 0..32768
  if (open > 21000) {
    // wings spread: two forewings, two hindwings, the body
    put(x - 2, y - 1, wr, wg, wb);
    put(x - 1, y - 1, wr, wg, wb);
    put(x + 1, y - 1, wr, wg, wb);
    put(x + 2, y - 1, wr, wg, wb);
    put(x - 2, y, VEIN[0], VEIN[1], VEIN[2]);
    put(x - 1, y, dr, dg, db);
    put(x, y, VEIN[0], VEIN[1], VEIN[2]);
    put(x + 1, y, dr, dg, db);
    put(x + 2, y, VEIN[0], VEIN[1], VEIN[2]);
    put(x - 1, y + 1, dr >> 1, dg >> 1, db >> 1);
    put(x + 1, y + 1, dr >> 1, dg >> 1, db >> 1);
  } else if (open > 9000) {
    put(x - 1, y - 1, wr, wg, wb);
    put(x + 1, y - 1, wr, wg, wb);
    put(x - 1, y, dr, dg, db);
    put(x, y, VEIN[0], VEIN[1], VEIN[2]);
    put(x + 1, y, dr, dg, db);
  } else {
    // wings closed over the back: the pale underside, edge on
    const int32_t sr = (SCALE[0] * k) >> 8;
    const int32_t sg = (SCALE[1] * k) >> 8;
    const int32_t sbb = (SCALE[2] * k) >> 8;
    put(x, y - 1, sr, sg, sbb);
    put(x + 1, y - 1, sr >> 1, sg >> 1, sbb >> 1);
    put(x, y, VEIN[0] + 20, VEIN[1] + 14, VEIN[2] + 10);
  }
}

static inline int32_t litAt(int32_t x, int32_t y) {
  return SUNY[((y < 0 ? 0 : y > H - 1 ? H - 1 : y) * W + (x < 0 ? 0 : x > W - 1 ? W - 1 : x)) >> 1];
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  // the far forest and the shafts in the air; a step relights a quarter of the grid,
  // so only the rows under it are drawn again, and the rest come from the last frame
  const bool all = skyYg != yg;
  skyYg = yg;
  for (int32_t y = 0; y < H; y++) {
    const int32_t ya = YA[y];
    if (!all && y < yg && !((dirtyL >> ya) & 3u)) continue;
    const int32_t yw = YW[y];
    for (int32_t cx = 0; cx < LW; cx++) {
      const int32_t a = sung[ya * LW + cx];
      SR[cx] = a + (((sung[(ya + 1) * LW + cx] - a) * yw) >> 8);
      const int32_t z = hzg[ya * LW + cx];
      ZR[cx] = z + (((hzg[(ya + 1) * LW + cx] - z) * yw) >> 8);
      const int32_t q = clg[ya * LW + cx];
      CR[cx] = q + (((clg[(ya + 1) * LW + cx] - q) * yw) >> 8);
    }
    const bool ground = y >= yg;
    for (int32_t x = 0; x < W; x += 2) {
      // the light changes slowly across, so two LEDs share it
      const int32_t s0 = SR[XA[x]];
      const int32_t sun = s0 + (((SR[XA[x] + 1] - s0) * XW[x]) >> 8);
      const int32_t z0 = ZR[XA[x]];
      const int32_t hz = z0 + (((ZR[XA[x] + 1] - z0) * XW[x]) >> 8);
      const int32_t q0 = CR[XA[x]];
      const int32_t amb = 160 + (((q0 + (((CR[XA[x] + 1] - q0) * XW[x]) >> 8)) * 3) >> 3);  // cloud shadows sweep over the roost
      const int32_t p = (y * W + x) >> 1;
      SUNY[p] = (int16_t)sun;
      AMB[p] = (int16_t)amb;
      if (!ground) {
        // the far forest, and the shafts lighting the air; none of these passes 255
        const int32_t hr = (SUNC[0] * hz) >> 9;
        const int32_t hg = (SUNC[1] * hz) >> 9;
        const int32_t hb = (SUNC[2] * hz) >> 9;
        uint8_t* f = SKY + p * 6;
        const uint8_t* bg = BG + p * 6;
        f[0] = (uint8_t)(bg[0] + hr);
        f[1] = (uint8_t)(bg[1] + hg);
        f[2] = (uint8_t)(bg[2] + hb);
        f[3] = (uint8_t)(bg[3] + hr);
        f[4] = (uint8_t)(bg[4] + hg);
        f[5] = (uint8_t)(bg[5] + hb);
        continue;
      }
      const int32_t m = 120 + ((sun * 300) >> 8);
      for (int32_t xx = x; xx < x + 2; xx++) {
        const int32_t i = y * W + xx;
        const int32_t o = i * 3;
        const int32_t t = GROUND[i];
        int32_t r, g, b;
        if (t == 1) {
          // water: the sky in it, the sun glinting
          r = (28 * amb) >> 8;
          g = (52 * amb) >> 8;
          b = (64 * amb) >> 8;
          if (sun > 60 && (int32_t)(hsh(xx * 7 + (steps >> 4), y) & 255) < (sun >> 2)) {
            r += 150;
            g += 140;
            b += 110;
          } else {
            r += (sun * 40) >> 8;
            g += (sun * 44) >> 8;
            b += (sun * 40) >> 8;
          }
        } else if (t == 2) {
          r = (70 * m) >> 8;
          g = (64 * m) >> 8;
          b = (58 * m) >> 8;
        } else {
          const int32_t n = NZ[i];
          r = ((34 + (n >> 4)) * m) >> 8;
          g = ((24 + (n >> 5)) * m) >> 8;
          b = ((18 + (n >> 5)) * m) >> 8;
        }
        FB[o] = (uint8_t)r;
        FB[o + 1] = (uint8_t)g;
        FB[o + 2] = (uint8_t)b;
      }
    }
  }
  dirtyL = 0;
  memcpy(FB, SKY, (size_t)yg * W * 3);
  // the boughs, top to bottom, each with its bunches hanging under it
  const int32_t open0 = TH_OPEN << 8;
  const int32_t stp = steps & 4095;
  for (int32_t j = 0; j < nb; j++) {
    const int32_t sd = side[j];
    const int32_t L = blen[j];
    // the bunches' length along the bough
    for (int32_t x = 0; x < W; x++) {
      BL[x] = 0;
      BS[x] = -1;
    }
    for (int32_t s = 0; s < nsl[j]; s++) {
      const int32_t c = j * MAXS + s;
      const int32_t n = cnt[c];
      if (!n) continue;
      const int32_t len = BLT[n];
      const int32_t sx = slotX(j, s);
      const int32_t hw0 = 320 + (len >> 3);  // half its width at the top, 256ths
      const int32_t hw = (hw0 + 255) >> 8;
      for (int32_t dx = -hw; dx <= hw; dx++) {
        const int32_t x = sx + dx;
        if (x < 0 || x >= W) continue;
        const int32_t e = hw0 - (dx < 0 ? -dx : dx) * 256;
        if (e <= 0) continue;
        // it narrows as it hangs, so the side columns stop short
        int32_t v = (((e * len) / hw0) * 5) / 3;
        if (v > len) v = len;
        if (v > BL[x]) {
          BL[x] = v;
          BS[x] = c;
        }
      }
    }
    for (int32_t u = 0; u <= L; u++) {
      const int32_t x = sd ? W - 1 - u : u;
      if (x < 0 || x >= W) continue;
      const int32_t yc = ycAt(j, u);
      const int32_t yi = yc >> 8;
      const int32_t th = u < L - 8 ? 3 : 2;  // the spray thins at its tip
      // needles
      for (int32_t dy = -th; dy <= th - 1; dy++) {
        const int32_t y = yi + dy;
        if (y < 0 || y >= H) continue;
        const int32_t i = y * W + x;
        if ((dy == -th || dy == th - 1) && NZ[((y * 5 + j * 13) & 127) * W + ((x * 3 + j * 7) & 63)] < 110) continue;  // ragged edges
        const int32_t sun = SUNY[i >> 1];
        const int32_t lit = ((160 + ((sun * 200) >> 8) + (dy < 0 ? 36 : 0)) * AMB[i >> 1]) >> 8;
        const bool tip = (TIPM[j * W + x] >> (dy + 3)) & 1;  // new growth, here and there
        const int32_t o = i * 3;
        int32_t r = ((tip ? NEEDLEL[0] : NEEDLE[0]) * lit) >> 8;
        int32_t g = ((tip ? NEEDLEL[1] : NEEDLE[1]) * lit) >> 8;
        int32_t b = ((tip ? NEEDLEL[2] : NEEDLE[2]) * lit) >> 8;
        if (u < 2) {
          r = (r * 3) >> 2;
          g = (g * 3) >> 2;
          b = (b * 3) >> 2;
        }
        FB[o] = (uint8_t)r;  // the brightest tip stays under 190
        FB[o + 1] = (uint8_t)g;
        FB[o + 2] = (uint8_t)b;
      }
      // the bunch hanging here: scales, one a butterfly, staggered
      const int32_t bl = BL[x];
      if (bl <= 0) continue;
      const int32_t c = BS[x];
      const int32_t wm = warm[c];
      const int32_t wo = wm > open0 ? (wm - open0) >> 8 : 0;  // a warm bunch shows its wings even out of the sun
      const int32_t bot = yi + 1 + (bl >> 8) + ((int32_t)(hsh(x, j) & 255) < (bl & 255) ? 1 : 0);
      const int32_t xx = x + 17 * j + 64;
      const int32_t col = xx / 3;
      const int32_t lx = xx - col * 3;
      int32_t hrow = -1;
      int32_t hb = 0;
      bool opn = false;
      int32_t tone = 0;
      int32_t red = 0;
      for (int32_t y = yi + 1; y <= bot; y++) {
        if (y < 0 || y >= H) continue;
        const int32_t rr = y - yi + (col & 1) + 2;
        const int32_t row = rr / 3;
        const int32_t ly = rr - row * 3;
        if (row != hrow) {
          // one scale, one butterfly: its threshold, its wingbeat, its tone
          hrow = row;
          const uint32_t h = hsh(col, row + j * 64);
          hb = (int32_t)(h & 255);
          opn = SIN[((int32_t)((h >> 8) & 4095) + ((stp * (3 + (int32_t)((h >> 20) & 7))) & 4095)) & 4095] > 2000;
          tone = 200 + (int32_t)((h >> 12) & 63) - 32;
          red = ((h >> 24) & 15) > 11 ? 18 : 0;
        }
        const int32_t i = y * W + x;
        const int32_t o = i * 3;
        const int32_t sun = SUNY[i >> 1];
        const int32_t lit = ((196 + ((sun * 200) >> 8)) * AMB[i >> 1]) >> 8;
        int32_t r, g, b;
        int32_t bask = sun > 32 ? ((sun - 32) * 3) >> 1 : 0;  // where a shaft lands they open to it
        bask += wo;
        if (opn && hb < (bask > 230 ? 230 : bask)) {
          // basking: the wings open to the sun
          if (ly == 2 && lx != 1) {
            r = VEIN[0];
            g = VEIN[1];
            b = VEIN[2];
          } else if (lx == 1 && ly == 1) {
            r = VEIN[0];
            g = VEIN[1];
            b = VEIN[2];
          } else {
            r = (WING[0] * lit) >> 8;
            g = (WING[1] * lit) >> 8;
            b = (WING[2] * lit) >> 8;
          }
        } else {
          int32_t k = ly == 0 ? 256 : ly == 1 ? 200 : 120;
          if (lx == 2) k -= 40;
          k = (k * tone) >> 8;
          r = ((SCALE[0] * k) >> 8) + red;
          g = (SCALE[1] * k) >> 8;
          b = (SCALE[2] * k) >> 8;
          if (y >= bot - 1) {
            r = (r + SCALED[0]) >> 1;
            g = (g + SCALED[1]) >> 1;
            b = (b + SCALED[2]) >> 1;
          }
          r = (r * lit) >> 8;
          g = (g * lit) >> 8;
          b = (b * lit) >> 8;
        }
        FB[o] = (uint8_t)(r > 255 ? 255 : r);
        FB[o + 1] = (uint8_t)(g > 255 ? 255 : g);
        FB[o + 2] = (uint8_t)(b > 255 ? 255 : b);
      }
    }
  }
  // butterflies on the ground, then falling clumps, then the flyers
  for (int32_t a = 0; a < NA; a++) {
    const int32_t s = as[a];
    if (s != 4 && s != 6) continue;
    const int32_t x = ax[a] >> 8;
    const int32_t y = ay[a] >> 8;
    const int32_t lit = litAt(x, y);
    if (s == 6) {
      butterfly(x - 1, y, 2048, 0, atn[a], lit >> 1);
      butterfly(x + 1, y, 2048, 0, atn[a] ^ 77, lit >> 1);
    } else {
      butterfly(x, y, agl[a] > 0 ? 0 : 2048, agl[a] > 0 ? 1 : 0, atn[a], lit);
    }
  }
  for (int32_t a = 0; a < NA; a++) {
    if (as[a] != 9) continue;
    const int32_t x = ax[a] >> 8;
    const int32_t y = ay[a] >> 8;
    const int32_t rr = 2 + (BLT[au[a] > CAPN ? CAPN : au[a]] >> 9);
    for (int32_t dy = -rr; dy <= rr; dy++)
      for (int32_t dx = -rr; dx <= rr; dx++) {
        if (dx * dx + dy * dy > rr * rr) continue;
        const uint32_t h = hsh(dx + (aph[a] >> 9), dy + a);
        const int32_t k = 110 + (int32_t)(h & 127);
        put(x + dx, y + dy, (SCALE[0] * k) >> 8, (SCALE[1] * k) >> 8, (SCALE[2] * k) >> 8);
      }
  }
  for (int32_t a = 0; a < NA; a++) {
    const int32_t s = as[a];
    if (!s || s == 4 || s == 6 || s == 9) continue;
    const int32_t x = ax[a] >> 8;
    const int32_t y = ay[a] >> 8;
    const int32_t lit = litAt(x, y);
    if (s == 5) {
      // a pair tumbling: two butterflies turning round each other
      const int32_t ox = (SIN[(aph[a] + 1024) & 4095] * 2) >> 14;
      const int32_t oy = (SIN[aph[a]] * 1) >> 14;
      butterfly(x + ox, y + oy, aph[a] * 3, 0, atn[a], lit);
      butterfly(x - ox, y - oy + 1, aph[a] * 3 + 1500, 0, atn[a] ^ 91, lit);
    } else if (s == 7) {
      // a pair rising joined, the female hanging under the male
      butterfly(x, y, aph[a], agl[a] > 0 ? 1 : 0, atn[a], lit);
      butterfly(x, y + 2, 2048, 0, atn[a] ^ 91, lit >> 1);
    } else {
      butterfly(x, y, aph[a], agl[a] > 0 ? 1 : 0, atn[a], lit);
    }
  }
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t k = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, FB[k], FB[k + 1], FB[k + 2]);
    }
  PFCanvas::present();
}

}  // namespace Oyamel
