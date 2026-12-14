// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Flinch
// Author:  patternflow-lab
// Lineage: the shadow reflex of serpulid tube worms such as the Christmas tree worm Spirobranchus giganteus, which pull their crowns in when the light dims suddenly; habituation and its undoing by a strong stimulus as Thompson and Spencer set them out (Psychological Review, 1966); original code, pattern round 491
// Twin:    incoming/pattern-study/patterns/flinch.js (the JavaScript is the source of truth)
//
// The device's copy of Flinch, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step, 60 a second, moves up to eighteen fish by the sign of a cross
// product and lets each of up to 104 worms add up the shade every swimming
// fish casts on its crowns, a rotation and two squared distances against
// reciprocals kept per fish. A frame copies the lit coral (lit again only
// when the sunlight changes, every half second or so), stamps each fish's
// shadow into its own box with the rotation carried along each row and darkens
// the coral under it there, and draws each worm's two crowns row by row inside
// their cones, about 3,000 LEDs at the opening, with one division a crown and
// a reciprocal table for each row's width; the bands come from a sharpened
// sine table. setup() builds the sine, shadow-edge, band and reciprocal
// tables, about 25 KB of statics with the state, and allocates the coral, the
// lit coral, the shade and the frame, 80 KB, once.
// No libm call runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Flinch {
const char* NAME = "Flinch";
const char* const KNOB_LABELS[4] = {"Wary", "Tubes", "Shoal", "Memory"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int32_t W = FRAME_W;
constexpr int32_t H = FRAME_H;
constexpr int32_t N = W * H;
constexpr int32_t TICK = 16667;
constexpr int32_t PRESTEPS = 1800;
constexpr int32_t NWM = 112;
constexpr int32_t NRES = 14;
constexpr int32_t NF = 18;
constexpr int32_t RAY = 17;

static const int32_t WCOUNT[16] = {16, 19, 23, 27, 32, 38, 44, 52, 59, 66, 74, 82, 90, 98, 104, 104};
static const int32_t FCOUNT[12] = {1, 1, 2, 3, 3, 4, 5, 7, 9, 11, 14, 14};
static const int32_t T0S[11] = {118, 98, 82, 68, 56, 46, 37, 29, 22, 17, 13};
static const int32_t HOLDS[11] = {16, 22, 30, 42, 58, 76, 98, 124, 152, 180, 200};
static const int32_t OPENS[11] = {100, 130, 160, 200, 240, 290, 340, 390, 440, 490, 540};
static const int32_t INCS[11] = {0, 120, 400, 800, 1300, 2000, 2600, 3100, 3500, 3800, 4000};
static const int32_t DECS[11] = {700, 420, 260, 160, 100, 48, 32, 22, 15, 10, 7};
static const int32_t SQ[14] = {256, 362, 443, 512, 572, 627, 677, 724, 768, 810, 849, 887, 923, 958};
static const int32_t PB[8][3] = {{255, 104, 14}, {255, 192, 22}, {22, 82, 255}, {208, 212, 226}, {226, 22, 28}, {148, 48, 255}, {14, 196, 176}, {168, 44, 18}};
static const int32_t PD[8][3] = {{255, 214, 84}, {255, 250, 176}, {196, 228, 255}, {255, 255, 255}, {255, 196, 176}, {255, 172, 236}, {196, 255, 228}, {255, 150, 64}};
static const int32_t PWEIGHT[8] = {3, 5, 8, 10, 12, 13, 14, 15};
static const int32_t TIER[4] = {12, 32, 62, 112};
static const int32_t TIERR[4] = {225, 110, 56, 31};
static const int32_t TIERS[4] = {2176, 1920, 1728, 1152};

static int16_t SIN[4096];
static int16_t SHP[512];
static int32_t ACT[NF];    // the fish swimming this step
static int16_t EDGE[257];
static uint16_t RCP[1024];   // 65536 / n, for a crown row's half width
static uint8_t BANDS[4096];  // a crown's bands, 0 (base colour) .. 64 (band colour)  // a crown's light across it, 256 at the middle
static int16_t LROW[H];

static uint8_t* ALB = nullptr;  // the coral
static uint8_t* SHD = nullptr;  // shade this frame
static uint8_t* FB = nullptr;   // the frame
static uint8_t* BGC = nullptr;  // the coral in this light, unshaded
static int32_t bgLg = -1;       // the light BGC was lit with

static uint32_t seed = 1;
static bool inited = false;
static int32_t tacc = 0;
static int32_t k1V = 0, k2V = 4096, k3V = 0, k4V = 245;
static float waryK = 0.0f, tubesK = 2.0f, shoalK = 0.0f, memoryK = 0.06f;
static int32_t pl1 = 0, pl2 = 0, ps1 = 0, ps2 = 0, sens = 0, sct = 0, rct = 0;

static int32_t wx[NWM], wy[NWM], ws[NWM], wp[NWM], wph[NWM], wr[NWM], wo[NWM], wst[NWM], whold[NWM], wb[NWM], whab[NWM], wpres[NWM], ord[NWM];
static int32_t fon[NF], ffade[NF], fx[NF], fy[NF], fa[NF], fv[NF], fl[NF], fdk[NF], fra[NF], frf[NF], frr[NF], frta[NF], frtb[NF];
static int32_t fk[NF], ftx[NF], fty[NF], ftt[NF], fhx[NF], fhy[NF], fhvx[NF], fhvy[NF], fout[NF];
static int32_t shx = 0, shy = 0, shvx = 0, shvy = 0, shtx = 0, shty = 0, shtt = 0;

static bool ready() { return ALB && SHD && FB && BGC; }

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
static inline int32_t between(int32_t lo, int32_t hi) { return lo + rndInt(hi - lo + 1); }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }

static inline uint32_t hash2(int32_t x, int32_t y) {
  uint32_t h = (uint32_t)x * 374761393u + (uint32_t)y * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  h ^= h >> 16;
  return h;
}

static int32_t vnoise(int32_t x, int32_t y, int32_t s, int32_t salt) {
  const int32_t ix = x / s;
  const int32_t iy = y / s;
  int32_t fxq = ((x - ix * s) * 256) / s;
  int32_t fyq = ((y - iy * s) * 256) / s;
  fxq = (fxq * fxq * (768 - 2 * fxq)) >> 16;
  fyq = (fyq * fyq * (768 - 2 * fyq)) >> 16;
  const int32_t a = (int32_t)(hash2(ix + salt, iy) >> 24);
  const int32_t b = (int32_t)(hash2(ix + 1 + salt, iy) >> 24);
  const int32_t c = (int32_t)(hash2(ix + salt, iy + 1) >> 24);
  const int32_t d = (int32_t)(hash2(ix + 1 + salt, iy + 1) >> 24);
  const int32_t top = a + (((b - a) * fxq) >> 8);
  const int32_t bot = c + (((d - c) * fxq) >> 8);
  return top + (((bot - top) * fyq) >> 8);
}

static void makeCoral() {
  for (int32_t y = 0; y < H; y++) LROW[y] = (int16_t)(256 - (y * 70) / 127);
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t m1 = vnoise(x, y, 23, 5);
      const int32_t m2 = vnoise(x, y, 17, 91);
      const int32_t lump = (vnoise(x, y, 7, 33) * 5 + vnoise(x, y, 3, 71) * 3) >> 3;
      int32_t r = 96;
      int32_t g = 116;
      int32_t b = 114;
      if (m1 > 128) {
        const int32_t k = imin(256, (m1 - 128) * 3);
        r += ((132 - r) * k) >> 8;
        g += ((100 - g) * k) >> 8;
        b += ((128 - b) * k) >> 8;
      }
      if (m2 > 150) {
        const int32_t k = imin(256, (m2 - 150) * 3);
        r += ((118 - r) * k) >> 8;
        g += ((116 - g) * k) >> 8;
        b += ((76 - b) * k) >> 8;
      }
      const int32_t t = 150 + ((lump * 106) >> 8);
      const int32_t i = (y * W + x) * 3;
      ALB[i] = (uint8_t)((r * t * 160) >> 16);
      ALB[i + 1] = (uint8_t)((g * t * 168) >> 16);
      ALB[i + 2] = (uint8_t)((b * t * 176) >> 16);
    }
  bgLg = -1;
}

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(waryK * 4096.0f)));
  k2V = imax(0, imin(8192, PFMath::ifloor(tubesK * 2048.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(shoalK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(memoryK * 4096.0f)));
}

static int32_t lerpK(const int32_t* tab, int32_t k) {
  const int32_t q = (k + 4096) * 10;
  const int32_t i = q >> 13;
  const int32_t f = q & 8191;
  if (i >= 10) return tab[10];
  return tab[i] + (((tab[i + 1] - tab[i]) * f) >> 13);
}

static inline int32_t wormCount() { return WCOUNT[(k2V * 15) >> 13]; }
static inline int32_t fishCount() { return FCOUNT[((k3V + 4096) * 11) >> 13]; }
static inline int32_t fishHalf() { return 3840 - (((k3V + 4096) * 3072) >> 13); }
static inline int32_t fishSpeed() { return 58 + (((k3V + 4096) * 54) >> 13); }
static inline int32_t cohesion() { return k3V > 0 ? k3V >> 4 : 0; }

static int32_t aim(int32_t dx, int32_t dy) {
  int32_t best = 0;
  int32_t bv = -2147483647;
  for (int32_t j = 0; j < 64; j++) {
    const int32_t a = j * 64;
    const int32_t v = ((SIN[(a + 1024) & 4095] * (dx >> 4)) >> 8) + ((SIN[a] * (dy >> 4)) >> 8);
    if (v > bv) {
      bv = v;
      best = a;
    }
  }
  return best;
}

static void prep(int32_t k) {
  const int32_t a4 = fl[k] >> 4;
  fra[k] = 16777216 / (a4 * a4);
  if (fk[k] == 2) {
    frf[k] = 65536 / a4;
    frr[k] = 65536 / ((a4 * 3) >> 1);
  } else {
    const int32_t bf = (a4 * 92) >> 8;
    const int32_t br = (a4 * 58) >> 8;
    const int32_t ta = (a4 * 64) >> 8;
    const int32_t tb = (a4 * 26) >> 8;
    frf[k] = 16777216 / (bf * bf + 1);
    frr[k] = 16777216 / (br * br + 1);
    frta[k] = 16777216 / (ta * ta + 1);
    frtb[k] = 16777216 / (tb * tb + 1);
  }
}

static inline int32_t reachOf(int32_t k) { return fk[k] == 2 ? (fl[k] * 7) >> 2 : (fl[k] * 5) >> 2; }

static inline int32_t shapeAt(int32_t k, int32_t u4, int32_t v4) {
  const int32_t a4 = fl[k] >> 4;
  if (fk[k] == 2) {
    const int32_t l1 = (((u4 < 0 ? -u4 : u4) * frf[k]) >> 8) + (((v4 < 0 ? -v4 : v4) * frr[k]) >> 8);
    int32_t d = (l1 * l1) >> 8;
    if (d > 511) d = 511;
    return SHP[d];
  }
  const int32_t av = v4 < 0 ? -v4 : v4;
  if (av * 2 > a4) return 0;
  int32_t d = ((u4 * u4 * fra[k]) >> 16) + ((v4 * v4 * (u4 >= 0 ? frf[k] : frr[k])) >> 16);
  if (d > 511) d = 511;
  int32_t val = SHP[d];
  const int32_t tu = u4 + ((a4 * 270) >> 8);
  if (tu > -a4 && tu < a4) {
    const int32_t tv = av - ((a4 * 52) >> 8) - ((tu < 0 ? -tu : 0) >> 1);
    int32_t e = ((tu * tu * frta[k]) >> 16) + ((tv * tv * frtb[k]) >> 16);
    if (e > 511) e = 511;
    if (SHP[e] > val) val = SHP[e];
  }
  return val;
}

static int32_t shadeOf(int32_t k, int32_t px, int32_t py) {
  const int32_t dx = px - fx[k];
  const int32_t dy = py - fy[k];
  const int32_t R = reachOf(k);
  if (dx > R || dx < -R || dy > R || dy < -R) return 0;
  const int32_t c = SIN[(fa[k] + 1024) & 4095];
  const int32_t s = SIN[fa[k]];
  const int32_t val = shapeAt(k, (dx * c + dy * s) >> 18, (dy * c - dx * s) >> 18);
  return (((val * fdk[k]) >> 8) * ffade[k]) >> 8;
}

static void stamp(int32_t k, int32_t lg) {
  const int32_t R = reachOf(k);
  int32_t x0 = (fx[k] - R) >> 8;
  int32_t x1 = (fx[k] + R) >> 8;
  int32_t y0 = (fy[k] - R) >> 8;
  int32_t y1 = (fy[k] + R) >> 8;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  const int32_t c = SIN[(fa[k] + 1024) & 4095];
  const int32_t s = SIN[fa[k]];
  const int32_t dk = fdk[k];
  const int32_t fd = ffade[k];
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy = y * 256 + 128 - fy[k];
    if (dy > R || dy < -R) continue;
    const int32_t fr = (LROW[y] * lg) >> 8;
    int32_t dx = x0 * 256 + 128 - fx[k];
    int32_t U = dx * c + dy * s;
    int32_t V = dy * c - dx * s;
    int32_t i = y * W + x0;
    for (int32_t x = x0; x <= x1; x++) {
      if (dx <= R && dx >= -R) {
        const int32_t val = shapeAt(k, U >> 18, V >> 18);
        if (val > 0) {
          const int32_t v = (((val * dk) >> 8) * fd) >> 8;
          if (v > SHD[i]) {
            SHD[i] = (uint8_t)v;
            const int32_t f = (fr * (256 - v)) >> 8;
            const int32_t q = i * 3;
            FB[q] = (uint8_t)((ALB[q] * f) >> 8);
            FB[q + 1] = (uint8_t)((ALB[q + 1] * f) >> 8);
            FB[q + 2] = (uint8_t)((ALB[q + 2] * f) >> 8);
          }
        }
      }
      dx += 256;
      U += c * 256;
      V -= s * 256;
      i++;
    }
  }
}

static int32_t enter(int32_t k, int32_t kind, int32_t a) {
  const int32_t R = kind == 2 ? (a * 7) >> 2 : (a * 5) >> 2;
  const int32_t e = rndInt(4);
  if (e == 0) {
    fx[k] = -R;
    fy[k] = between(16, 112) * 256;
  } else if (e == 1) {
    fx[k] = W * 256 + R;
    fy[k] = between(16, 112) * 256;
  } else if (e == 2) {
    fx[k] = between(8, 56) * 256;
    fy[k] = -R;
  } else {
    fx[k] = between(8, 56) * 256;
    fy[k] = H * 256 + R;
  }
  fon[k] = 1;
  fk[k] = kind;
  fl[k] = a;
  fout[k] = 0;
  ffade[k] = 256;
  ftt[k] = 0;
  return e;
}

static void newResident(int32_t k, bool inside) {
  const int32_t a = fishHalf();
  if (inside) {
    fon[k] = 1;
    fk[k] = 0;
    fl[k] = a;
    fout[k] = 0;
    ffade[k] = 256;
    ftt[k] = 0;
    fx[k] = between(6, 58) * 256;
    fy[k] = between(10, 118) * 256;
    fa[k] = rndInt(4096);
  } else {
    enter(k, 0, a);
  }
  fhx[k] = between(14, 50) * 256;
  fhy[k] = between(22, 106) * 256;
  fhvx[k] = rndInt(7) - 3;
  fhvy[k] = rndInt(7) - 3;
  if (!inside) fa[k] = aim(fhx[k] - fx[k], fhy[k] - fy[k]);
  fdk[k] = 156 - (((a - 768) * 64) >> 12);
  fv[k] = fishSpeed();
  prep(k);
}

static void newStranger(int32_t k) {
  const int32_t a = between(2400, 3300);
  const int32_t e = enter(k, 1, a);
  int32_t tx;
  int32_t ty;
  if (e == 0) {
    tx = W * 256 + 4096;
    ty = between(0, 128) * 256;
  } else if (e == 1) {
    tx = -4096;
    ty = between(0, 128) * 256;
  } else if (e == 2) {
    tx = between(0, 64) * 256;
    ty = H * 256 + 4096;
  } else {
    tx = between(0, 64) * 256;
    ty = -4096;
  }
  fa[k] = aim(tx - fx[k], ty - fy[k]);
  fdk[k] = 200;
  fv[k] = (fishSpeed() * 330) >> 8;
  prep(k);
}

static void newRay() {
  const int32_t k = RAY;
  const int32_t e = enter(k, 2, 5120);
  int32_t tx;
  if (e == 0) tx = W * 256 + 8192;
  else if (e == 1) tx = -8192;
  else tx = between(0, 64) * 256;
  int32_t ty;
  if (e == 2) ty = H * 256 + 8192;
  else if (e == 3) ty = -8192;
  else ty = between(0, 128) * 256;
  fa[k] = aim(tx - fx[k], ty - fy[k]);
  fdk[k] = 200;
  fv[k] = 74;
  prep(k);
}

static bool outside(int32_t k) {
  const int32_t R = reachOf(k) + 512;
  return fx[k] < -R || fx[k] > W * 256 + R || fy[k] < -R || fy[k] > H * 256 + R;
}

static void stepFish() {
  const int32_t nf = fishCount();
  const int32_t a = fishHalf();
  const int32_t coh = cohesion();
  const int32_t tr = 16 + (((k3V + 4096) * 30) >> 13);
  if ((nextR() & 63) == 0) {
    shvx += rndInt(3) - 1;
    shvy += rndInt(3) - 1;
    if (shvx > 3) shvx = 3;
    if (shvx < -3) shvx = -3;
    if (shvy > 3) shvy = 3;
    if (shvy < -3) shvy = -3;
  }
  shx += shvx;
  shy += shvy;
  if (shx < 14 * 256 || shx > 50 * 256) shvx = -shvx;
  if (shy < 24 * 256 || shy > 104 * 256) shvy = -shvy;
  if (--shtt <= 0) {
    shtx = shx + (rndInt(49) - 24) * 256;
    shty = shy + (rndInt(81) - 40) * 256;
    shtt = between(100, 240);
  }
  for (int32_t k = 0; k < NRES; k++) {
    if (!fon[k]) {
      if (k < nf) newResident(k, false);
      continue;
    }
    if (k >= nf && !fout[k]) fout[k] = 1;
    if (k < nf && fout[k]) fout[k] = 0;
    if (fout[k]) {
      ffade[k] -= 3;
      if (ffade[k] <= 0) {
        ffade[k] = 0;
        fon[k] = 0;
        continue;
      }
    } else if (ffade[k] < 256) {
      ffade[k] = imin(256, ffade[k] + 3);
    }
    fl[k] += (a - fl[k]) >> 6;
    fv[k] += (fishSpeed() - fv[k]) >> 5;
    fdk[k] = 156 - (((fl[k] - 768) * 64) >> 12);
    prep(k);
    if ((nextR() & 63) == 0) {
      fhvx[k] += rndInt(3) - 1;
      fhvy[k] += rndInt(3) - 1;
      if (fhvx[k] > 3) fhvx[k] = 3;
      if (fhvx[k] < -3) fhvx[k] = -3;
      if (fhvy[k] > 3) fhvy[k] = 3;
      if (fhvy[k] < -3) fhvy[k] = -3;
    }
    fhx[k] += fhvx[k];
    fhy[k] += fhvy[k];
    if (fhx[k] < 14 * 256 || fhx[k] > 50 * 256) fhvx[k] = -fhvx[k];
    if (fhy[k] < 22 * 256 || fhy[k] > 106 * 256) fhvy[k] = -fhvy[k];
    int32_t dx = ftx[k] - fx[k];
    int32_t dy = fty[k] - fy[k];
    if (--ftt[k] <= 0 || ((dx >> 8) * (dx >> 8) + (dy >> 8) * (dy >> 8) < 16 && coh < 128)) {
      if (rndInt(6) == 0) {
        ftx[k] = between(4, 60) * 256;
        fty[k] = between(8, 120) * 256;
      } else {
        ftx[k] = fhx[k] + (rndInt(25) - 12) * 256;
        fty[k] = fhy[k] + (rndInt(33) - 16) * 256;
      }
      ftt[k] = between(90, 240);
    }
    const int32_t oa = (k * 1566) & 4095;
    const int32_t orad = (fl[k] * SQ[k] * 2) >> 8;
    const int32_t sx = shtx + ((SIN[(oa + 1024) & 4095] * (orad >> 4)) >> 10);
    const int32_t sy = shty + ((SIN[oa] * (orad >> 4)) >> 10);
    const int32_t tx = ftx[k] + (((sx - ftx[k]) * coh) >> 8);
    const int32_t ty = fty[k] + (((sy - fty[k]) * coh) >> 8);
    dx = (tx - fx[k]) >> 4;
    dy = (ty - fy[k]) >> 4;
    const int32_t c = SIN[(fa[k] + 1024) & 4095];
    const int32_t s = SIN[fa[k]];
    const int32_t cross = (c * dy - s * dx) >> 14;
    const int32_t dot = (c * dx + s * dy) >> 14;
    int32_t turn = dot < 0 ? (cross < 0 ? -tr : tr) : cross >> 2;
    if (turn > tr) turn = tr;
    if (turn < -tr) turn = -tr;
    const int32_t jit = rndInt(9) - 4;
    fa[k] = (fa[k] + turn + jit) & 4095;
    fx[k] += (c * fv[k]) >> 14;
    fy[k] += (s * fv[k]) >> 14;
  }
  if (--sct <= 0) {
    for (int32_t k = NRES; k < RAY; k++)
      if (!fon[k]) {
        newStranger(k);
        break;
      }
    sct = between(240, 600) + (k3V < 0 ? (-k3V * 1800) >> 12 : 0);
  }
  for (int32_t k = NRES; k < RAY; k++) {
    if (!fon[k]) continue;
    const int32_t jit = rndInt(7) - 3;
    fa[k] = (fa[k] + jit) & 4095;
    fx[k] += (SIN[(fa[k] + 1024) & 4095] * fv[k]) >> 14;
    fy[k] += (SIN[fa[k]] * fv[k]) >> 14;
    if (outside(k)) fon[k] = 0;
  }
  if (--rct <= 0) {
    if (!fon[RAY]) newRay();
    rct = between(4200, 9000);
  }
  if (fon[RAY]) {
    const int32_t k = RAY;
    const int32_t jit = rndInt(5) - 2;
    fa[k] = (fa[k] + jit) & 4095;
    fx[k] += (SIN[(fa[k] + 1024) & 4095] * fv[k]) >> 14;
    fy[k] += (SIN[fa[k]] * fv[k]) >> 14;
    if (fx[k] > 0 && fx[k] < W * 256 && fy[k] > 0 && fy[k] < H * 256) sens = 65536;
    if (outside(k)) fon[RAY] = 0;
  }
}

static void stepWorms() {
  const int32_t n = wormCount();
  const int32_t t0 = lerpK(T0S, k1V);
  const int32_t hold = lerpK(HOLDS, k1V);
  const int32_t rate = 65536 / lerpK(OPENS, k1V);
  const int32_t inc = lerpK(INCS, k4V);
  const int32_t dec = lerpK(DECS, k4V);
  const int32_t tb = (t0 * (256 - (((sens >> 8) * 150) >> 8))) >> 8;
  // after the ray it forgets what it was used to
  const int32_t keep = 256 - (((sens >> 8) * 200) >> 8);
  int32_t na = 0;
  for (int32_t k = 0; k < NF; k++)
    if (fon[k]) ACT[na++] = k;
  for (int32_t i = 0; i < NWM; i++) {
    const bool here = i < n;
    if (here) {
      if (wpres[i] < 256) wpres[i] = imin(256, wpres[i] + 6);
    } else if (wpres[i] > 0 && wo[i] == 0) {
      wpres[i] = imax(0, wpres[i] - 6);
    }
    if (wpres[i] == 0) continue;
    const int32_t px = wx[i] * 256 + 128;
    const int32_t py = wy[i] * 256 - ((ws[i] * 150) >> 8);
    int32_t sh = 0;
    int32_t ray = 0;
    for (int32_t a = 0; a < na; a++) {
      const int32_t k = ACT[a];
      const int32_t v = shadeOf(k, px, py);
      sh += v;
      if (k == RAY) ray = v;
    }
    if (sh > 256) sh = 256;
    wb[i] += ((sh << 8) - wb[i]) >> 7;
    const int32_t stim = sh - (wb[i] >> 8);
    // it flinches only at a shade darker than the ones it is used to
    int32_t tf = (((whab[i] >> 4) * keep) >> 8) + (tb >> 1) + 8;
    if (tf < tb) tf = tb;
    if (stim > tb) {
      if ((stim << 4) > whab[i]) whab[i] += (((stim << 4) - whab[i]) * inc) >> 16;
      if (stim > tf && here) {
        if (!wst[i] && wo[i] > 8192 && ray > 0 && ray * 2 >= sh) whab[i] >>= 2;
        if (!wst[i]) {
          wst[i] = 1;
          whold[i] = hold + rndInt((hold >> 1) + 1);
        } else if (whold[i] < hold >> 1) {
          whold[i] = hold >> 1;
        }
      }
    }
    whab[i] -= (whab[i] * dec) >> 16;
    if (!here) {
      wo[i] -= 11000;
      if (wo[i] < 0) wo[i] = 0;
    } else if (wst[i]) {
      wo[i] -= 11000;
      if (wo[i] < 0) wo[i] = 0;
      if (--whold[i] <= 0) wst[i] = 0;
    } else if (wo[i] < 65536) {
      wo[i] = imin(65536, wo[i] + ((rate * wr[i]) >> 8));
    }
  }
}

static void step() {
  pl1 = (pl1 + 372) & 1048575;
  pl2 = (pl2 + 238) & 1048575;
  ps1 = (ps1 + 2608) & 1048575;
  ps2 = (ps2 + 1603) & 1048575;
  sens -= (sens * 63) >> 16;
  stepFish();
  stepWorms();
}

static void begin() {
  seed = rnd32() | 1u;
  int32_t tier = 0;
  for (int32_t i = 0; i < NWM; i++) {
    while (i >= TIER[tier]) tier++;
    int32_t bx = 0;
    int32_t by = 0;
    int32_t bd = -1;
    for (int32_t t = 0; t < 160; t++) {
      const int32_t x = between(4, 59);
      const int32_t y = between(12, 125);
      int32_t dmin = 1 << 30;
      for (int32_t j = 0; j < i; j++) {
        const int32_t d = (wx[j] - x) * (wx[j] - x) + (((wy[j] - y) * (wy[j] - y) * 3) >> 2);
        if (d < dmin) dmin = d;
      }
      if (dmin > bd) {
        bd = dmin;
        bx = x;
        by = y;
      }
      if (dmin >= TIERR[tier]) break;
    }
    wx[i] = bx;
    wy[i] = by;
    ws[i] = TIERS[tier] + rndInt(257) - 128;
    const int32_t pw = rndInt(15);
    int32_t p = 0;
    while (pw >= PWEIGHT[p]) p++;
    wp[i] = p;
    wph[i] = rndInt(4096);
    wr[i] = between(200, 316);
    wo[i] = 65536;
    wpres[i] = 256;
    whab[i] = 0;
    wst[i] = 0;
    whold[i] = 0;
    wb[i] = 0;
  }
  for (int32_t i = 0; i < NWM; i++) ord[i] = i;
  for (int32_t i = 1; i < NWM; i++) {
    const int32_t v = ord[i];
    int32_t j = i - 1;
    while (j >= 0 && wy[ord[j]] > wy[v]) {
      ord[j + 1] = ord[j];
      j--;
    }
    ord[j + 1] = v;
  }
  for (int32_t k = 0; k < NF; k++) {
    fon[k] = 0;
    ffade[k] = 0;
    fout[k] = 0;
  }
  pl1 = pl2 = ps1 = ps2 = 0;
  sens = 0;
  shx = between(20, 44) * 256;
  shy = between(30, 98) * 256;
  shvx = rndInt(7) - 3;
  shvy = rndInt(7) - 3;
  shtt = 0;
  const int32_t nf = fishCount();
  for (int32_t k = 0; k < nf; k++) newResident(k, true);
  sct = PRESTEPS - 120 + (k3V < 0 ? (-k3V * 1800) >> 12 : 0);
  rct = PRESTEPS + between(2700, 6000);
  for (int32_t s = 0; s < PRESTEPS; s++) step();
}

static inline void blend(int32_t i, int32_t r, int32_t g, int32_t b, int32_t cov) {
  const int32_t k = i * 3;
  FB[k] = (uint8_t)(FB[k] + (((r - FB[k]) * cov) >> 8));
  FB[k + 1] = (uint8_t)(FB[k + 1] + (((g - FB[k + 1]) * cov) >> 8));
  FB[k + 2] = (uint8_t)(FB[k + 2] + (((b - FB[k + 2]) * cov) >> 8));
}

static void drawWorm(int32_t i, int32_t lg) {
  const int32_t x0 = wx[i];
  const int32_t y0 = wy[i];
  const int32_t o8 = wo[i] >> 8;
  const int32_t pres = wpres[i];
  if (pres > 0) {
    const int32_t f = (((LROW[y0] * lg) >> 8) * (256 - SHD[y0 * W + x0])) >> 8;
    const int32_t lr = (170 * f) >> 8;
    const int32_t lgr = (158 * f) >> 8;
    const int32_t lb = (124 * f) >> 8;
    if (x0 > 0) blend(y0 * W + x0 - 1, lr, lgr, lb, pres);
    if (x0 < W - 1) blend(y0 * W + x0 + 1, lr, lgr, lb, pres);
    if (o8 < 160) blend(y0 * W + x0, (40 * f) >> 8, (26 * f) >> 8, (22 * f) >> 8, pres);
    else blend(y0 * W + x0, lr, lgr, lb, pres);
    if (o8 < 128 && y0 >= 2) {
      const int32_t lid = ((128 - o8) * 2 * pres) >> 8;
      const int32_t cr = (226 * f) >> 8;
      const int32_t cg = (212 * f) >> 8;
      const int32_t cb = (184 * f) >> 8;
      for (int32_t ly = y0 - 2; ly < y0; ly++) {
        if (x0 > 0) blend(ly * W + x0 - 1, (cr * 200) >> 8, (cg * 200) >> 8, (cb * 200) >> 8, lid);
        blend(ly * W + x0, cr, cg, cb, lid);
        if (x0 < W - 1) blend(ly * W + x0 + 1, (cr * 200) >> 8, (cg * 200) >> 8, (cb * 200) >> 8, lid);
      }
    }
  }
  if (o8 == 0) return;
  const int32_t s = ws[i];
  const int32_t oh = o8 >= 176 ? 256 : (o8 * 372) >> 8;
  const int32_t ow = 96 + ((o8 * 160) >> 8);
  const int32_t hc = (((s * 380) >> 8) * oh) >> 8;
  if (hc < 64) return;
  const int32_t wbase = (((s * 92) >> 8) * ow) >> 8;
  const int32_t sep = (s * 72) >> 8;
  int32_t sw = (SIN[((ps1 >> 8) - y0 * 61 + wph[i]) & 4095] * 230 + SIN[((ps2 >> 8) + y0 * 37 + (wph[i] >> 1)) & 4095] * 120) >> 14;
  sw = (sw * oh) >> 8;
  const int32_t* pb = PB[wp[i]];
  const int32_t* pd = PD[wp[i]];
  const int32_t rows = (hc + 255) >> 8;
  const int32_t ihc = 16777216 / hc;
  for (int32_t side = -1; side <= 1; side += 2) {
    const int32_t cx = x0 * 256 + 128 + side * sep;
    for (int32_t r = 0; r < rows; r++) {
      const int32_t y = y0 - r;
      if (y < 0) break;
      int32_t t = ((r * 256 + 128) * ihc) >> 16;
      if (t > 256) t = 256;
      int32_t rowcov = hc - r * 256;
      if (rowcov > 256) rowcov = 256;
      const int32_t hw = (wbase * (256 - t)) >> 8;
      const int32_t xc = cx + ((sw * t) >> 8);
      int32_t xa = (xc - hw - 128) >> 8;
      int32_t xb = (xc + hw + 128) >> 8;
      if (xa < 0) xa = 0;
      if (xb > W - 1) xb = W - 1;
      const int32_t ihw = RCP[hw + 96];
      const int32_t phase = t * 76 + wph[i] * 3;
      const int32_t tone = 216 + ((t * 40) >> 8);
      const int32_t frt = (((LROW[y] * lg) >> 8) * tone) >> 8;
      const int32_t row = y * W;
      int32_t dx = xa * 256 + 128 - xc;
      int32_t bi = phase + ((side * dx * 3) >> 1);
      for (int32_t x = xa; x <= xb; x++, dx += 256, bi += side * 384) {
        const int32_t adx = dx < 0 ? -dx : dx;
        int32_t cov = hw + 128 - adx;
        if (cov <= 0) continue;
        if (cov > 256) cov = 256;
        cov = (cov * rowcov) >> 8;
        int32_t e = (adx * ihw) >> 8;
        if (e > 256) e = 256;
        const int32_t band = BANDS[bi & 4095];
        const int32_t idx = row + x;
        const int32_t sd = SHD[idx];
        const int32_t g = (EDGE[e] * (sd == 0 ? frt : (frt * (256 - sd)) >> 8)) >> 8;
        int32_t cr, cg, cb;
        if (band == 0) {
          cr = pb[0];
          cg = pb[1];
          cb = pb[2];
        } else if (band == 64) {
          cr = pd[0];
          cg = pd[1];
          cb = pd[2];
        } else {
          cr = pb[0] + (((pd[0] - pb[0]) * band) >> 6);
          cg = pb[1] + (((pd[1] - pb[1]) * band) >> 6);
          cb = pb[2] + (((pd[2] - pb[2]) * band) >> 6);
        }
        if (cov == 256) {
          const int32_t q = idx * 3;
          FB[q] = (uint8_t)((cr * g) >> 8);
          FB[q + 1] = (uint8_t)((cg * g) >> 8);
          FB[q + 2] = (uint8_t)((cb * g) >> 8);
        } else {
          blend(idx, (cr * g) >> 8, (cg * g) >> 8, (cb * g) >> 8, cov);
        }
      }
    }
  }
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
  for (int32_t d = 0; d < 512; d++) {
    if (d <= 120) SHP[d] = 256;
    else if (d >= 400) SHP[d] = 0;
    else {
      const int32_t f = ((400 - d) * 256) / 280;
      SHP[d] = (int16_t)((f * f * (768 - 2 * f)) >> 16);
    }
  }
  for (int32_t e = 0; e <= 256; e++) EDGE[e] = (int16_t)(256 - ((e * e * 150) >> 16));
  for (int32_t n = 1; n < 1024; n++) RCP[n] = (uint16_t)imin(65535, 65536 / n);
  for (int32_t j = 0; j < 4096; j++) {
    const int32_t b = 128 + ((SIN[j] * 128) >> 14);
    BANDS[j] = (uint8_t)(b < 96 ? 0 : b > 160 ? 64 : b - 96);
  }
  if (!ALB) ALB = grabMem<uint8_t>(N * 3);
  if (!SHD) SHD = grabMem<uint8_t>(N);
  if (!FB) FB = grabMem<uint8_t>(N * 3);
  if (!BGC) BGC = grabMem<uint8_t>(N * 3);
  inited = false;
  tacc = 0;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &waryK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &tubesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &shoalK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &memoryK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    makeCoral();
    begin();
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  const int32_t lg = 232 + ((SIN[pl1 >> 8] * 14) >> 14) + ((SIN[pl2 >> 8] * 9) >> 14);
  for (int32_t i = 0; i < N; i++) SHD[i] = 0;
  if (lg != bgLg) {
    bgLg = lg;
    for (int32_t y = 0; y < H; y++) {
      const int32_t fr = (LROW[y] * lg) >> 8;
      for (int32_t k = y * W * 3; k < (y + 1) * W * 3; k++) BGC[k] = (uint8_t)((ALB[k] * fr) >> 8);
    }
  }
  memcpy(FB, BGC, N * 3);
  for (int32_t k = 0; k < NF; k++)
    if (fon[k]) stamp(k, lg);
  for (int32_t j = 0; j < NWM; j++) {
    const int32_t i = ord[j];
    if (wo[i] == 0 && wpres[i] == 0) continue;
    drawWorm(i, lg);
  }
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t k = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, FB[k], FB[k + 1], FB[k + 2]);
    }
  PFCanvas::present();
}

}  // namespace Flinch
