// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Saltation
// Author:  patternflow-lab
// Lineage: original, pattern round 587; saltation and its splash feedback after R. A. Bagnold, The Physics of Blown Sand and Desert Dunes (1941)
// Twin:    incoming/pattern-study/patterns/saltation.js (the JavaScript is the source of truth)
//
// The device's copy of Saltation, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a sine of 4096 steps, a
// streamer's section padded with zeros to 512, the inverse squares of its half
// widths, the square roots of the flux, the glints and the soft knee to the
// panel. A tick writes the gust that leaves the dune into a ring of 256 and
// reads each row's gust from it. Every eighth tick it rebuilds the stones'
// shelter and the dry map, where the dry floor Wet asks for, the dune foot and
// the tails all go, inside each stone's own box. Every second tick it walks
// each of at most 16 streaks down the 128 rows: two sine reads for where it
// is, three multiplies for its growth, a shelter read, and an add to a stone's
// sand where it drops some in a lee. It then turns the dust devil's 40 grains
// and lets the 48 stones' sand blow away. A frame goes to the panel one row at
// a time with no frame buffer: each streak lays its section over only the
// columns it reaches, one multiply and a table read an LED, and then every LED
// of the row adds its sheen and the sand in flight with a glint from an
// integer hash. Only an LED the dry map reaches reads a sine for its ripple,
// and only one a stone's face or shadow reaches is changed by it, from two
// maps built when Stones moves. The devil's grains are 2 by 2 LEDs. The
// shelter, the stone each LED is in the lee of, the dry map and the two stone
// maps are 8 KB each and the streaks' strength over 256 ticks 4 KB, 44 KB from
// PFMem in setup(). No libm call runs after setup() and nothing is allocated
// after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Saltation {
const char* NAME = "Saltation";
const char* const KNOB_LABELS[4] = {"Wet", "Stones", "Gust", "Veer"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int32_t TICK = 16667;
constexpr int NL = 16;
constexpr int NS = 48;
constexpr int ND = 40;
constexpr int32_t STONES[5] = {0, 6, 12, 24, 48};
constexpr int WARM = 900;
constexpr int32_t CQ = 341;
constexpr int32_t VG = 300;
constexpr int32_t DIE = 170;
constexpr int32_t ACT[3] = {6, 10, 16};
constexpr int32_t BASE[3] = {100, 160, 220};
constexpr int32_t GAMP[3] = {30, 130, 160};
constexpr int32_t GGAP[3] = {240, 150, 70};
constexpr int32_t AGR[3] = {52, 40, 22};
constexpr int32_t LOSS[3] = {0, 2, 9};
constexpr int32_t DROP[3] = {40, 64, 120};
constexpr int32_t FEED[3] = {48, 32, 12};
constexpr int32_t SNAKE[3] = {60, 256, 520};
constexpr int32_t SWING[3] = {0, 1400, 5400};
constexpr int32_t DEVIL[3] = {9000, 5400, 3000};
constexpr int32_t SHEET[3] = {20, 34, 60};
constexpr int32_t FLR[3] = {104, 30, 20};
constexpr int32_t FLG[3] = {84, 36, 26};
constexpr int32_t FLB[3] = {60, 48, 40};
constexpr int32_t SHR[3] = {6, 12, 26};
constexpr int32_t SHG[3] = {6, 16, 34};
constexpr int32_t SHB[3] = {6, 22, 46};
constexpr int32_t DSR = 172, DSG = 148, DSB = 114;
constexpr int32_t WSR = 96, WSG = 76, WSB = 54;
constexpr int32_t AIR[3] = {300, 236, 150};

// knobs, opening where the Lab opens them
float wetK = 0.0f;
float stonesK = 2.0f;
float gustK = 0.0f;
float veerK = 0.06f;

static int16_t SN[4096];
static int16_t PROF[512];
static int32_t INVW[160];
static uint8_t TM[1024];
static uint16_t GT[256];
static uint16_t FQ[2048];

static uint8_t* LEE = nullptr;  // the stones' shelter, from PFMem
static uint8_t* LID = nullptr;  // the stone whose lee each LED is in, from PFMem
static uint8_t* TL = nullptr;   // the stones' tails, from PFMem
static uint8_t* LH = nullptr;   // each streak's strength over the last 256 ticks, from PFMem
static uint8_t* SK = nullptr;   // a stone face's weight at each LED, from PFMem
static uint8_t* SV = nullptr;   // half a stone face's light, or a shadow's darkening, from PFMem

static int init = 0;
static int32_t accu = 0;
static uint32_t rs = 1;
static int32_t T = 0;
static int32_t wv = 0, ni = 2, gv = 0, vv = 15;
static int32_t LA[NL], LT[NL], LX[NL], LV[NL], LP1[NL], LP2[NL], LK1[NL], LK2[NL];
static int32_t LW1[NL], LW2[NL], LA1[NL], LA2[NL], LWD[NL], LL[NL], LQ[NL];
static int16_t FL[NL * H], XC[NL * H];
static int32_t SX[NS], SY[NS], SR[NS], SL[NS], ns = 0;
static int32_t GB[256], GY[H], GI[H];
static int32_t gp = 0, gt = 60, ang = 0, ws = 0, fm = 0;
static int32_t sp1 = 0, sp2 = 0, sv1 = 23, sv2 = 17;
static int32_t dtm = 5400, da = 0, dx = 0, dy = 0, dvx = 0, dvy = 0, dage = 0, dlife = 0;
static int32_t DA[ND], DRR[ND], DW[ND];
static int32_t FOOT[W];
static int32_t CO[W * 4];  // per column: the sheen's red, green and blue, then the sand in flight
static int32_t R0[W], R1[W], R2[W], DPX[ND], DPY[ND];

static inline uint32_t rnd32() { return esp_random(); }

static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}
static inline int32_t rndi(int32_t m) { return (int32_t)(((rnd() >> 16) * (uint32_t)m) >> 16); }
static inline int32_t sinF(int32_t a) { return SN[(a >> 4) & 4095]; }
// a product or a sum that may pass 32 bits wraps the way the JavaScript's does
static inline int32_t mulw(int32_t a, int32_t b) { return (int32_t)((uint32_t)a * (uint32_t)b); }
static inline int32_t addw(int32_t a, int32_t b) { return (int32_t)((uint32_t)a + (uint32_t)b); }

static void tables() {
  for (int32_t i = 0; i < 2048; i++) {
    const int64_t v = (int64_t)i * (2048 - i);
    const int32_t q = (int32_t)((v * 65536) / (5242880 - v));
    SN[i] = (int16_t)q;
    SN[i + 2048] = (int16_t)-q;
  }
  for (int32_t u = 0; u < 512; u++) PROF[u] = (int16_t)(u < 256 ? ((255 - u) * (255 - u) * (255 - u)) >> 16 : 0);
  INVW[0] = 0;
  for (int32_t i = 1; i < 160; i++) INVW[i] = 16777216 / (i * i);
  for (int32_t v = 0; v < 1024; v++) TM[v] = (uint8_t)(v < 176 ? v : 176 + (((v - 176) * 79) / (v - 176 + 79)));
  for (int32_t g = 0; g < 256; g++) GT[g] = (uint16_t)(176 + (g > 232 ? 300 : g >> 2));
  for (int32_t i = 0, r = 0; i < 2048; i++) {
    while ((r + 1) * (r + 1) <= i * 256) r++;
    FQ[i] = (uint16_t)r;
  }
}

static inline int32_t at3(const int32_t* A, int32_t v) {
  return v < 0 ? A[0] + (((A[1] - A[0]) * (v + 256)) >> 8) : A[1] + (((A[2] - A[1]) * v) >> 8);
}

static void spawnLane(int32_t i) {
  int32_t best = 0, bx = 0;
  for (int32_t c = 0; c < 4; c++) {
    const int32_t x = -2048 + rndi(20480);
    int32_t nearest = 1 << 30;
    for (int32_t j = 0; j < NL; j++) {
      if (j == i || LA[j] == 0) continue;
      const int32_t d = x > LX[j] ? x - LX[j] : LX[j] - x;
      if (d < nearest) nearest = d;
    }
    if (nearest > best) {
      best = nearest;
      bx = x;
    }
  }
  LX[i] = bx;
  LV[i] = rndi(9) - 4;
  LT[i] = 110 + rndi(147);
  LL[i] = 900 + rndi(1800);
  LP1[i] = rndi(65536);
  LP2[i] = rndi(65536);
  LK1[i] = 700 + rndi(900);
  LK2[i] = 2600 + rndi(2600);
  LW1[i] = 180 + rndi(240);
  LW2[i] = 900 + rndi(900);
  LA1[i] = 400 + rndi(1000);
  LA2[i] = 120 + rndi(260);
  LWD[i] = 26 + rndi(18);
}

static void placeStones(int32_t n) {
  ns = n;
  for (int32_t i = 0; i < NS; i++) {
    SX[i] = 768 + rndi(15360);
    SY[i] = 6400 + rndi(24064);
    SR[i] = 480 + rndi(560);
  }
}

static void shelter() {
  // how dry the sand lies at each LED: a dry floor when Wet is turned down, the dune foot, the tails
  const int32_t dry0 = wv < 0 ? (wv < -255 ? 255 : -wv) : 0;
  memset(LEE, 255, (size_t)W * H);
  memset(TL, dry0, (size_t)W * H);
  for (int32_t y = 0; y < fm + 2; y++) {
    for (int32_t x = 0, p = y * W; x < W; x++, p++) {
      const int32_t fo = y < FOOT[x] ? 255 : y < FOOT[x] + 2 ? 140 : 0;
      if (fo > TL[p]) TL[p] = (uint8_t)fo;
    }
  }
  for (int32_t i = 0; i < ns; i++) {
    const int32_t cx = SX[i], cy = SY[i], r = SR[i];
    int32_t load = SL[i] >> 7;
    if (load > 256) load = 256;
    const int32_t len = (r * 8) >> 8;
    const int32_t tlen = r + (((len * 256 - r) * load) >> 8);
    const int32_t y0 = (cy - r) >> 8;
    for (int32_t k = 0; k <= len + (r >> 8) + 1; k++) {
      const int32_t y = y0 + k;
      if (y < 0 || y >= H) continue;
      const int32_t ddy = y * 256 + 128 - cy;
      const int32_t mx = cx + (ddy > 0 ? (ddy * ws) >> 8 : 0);
      int32_t hw, v;
      if (ddy < 0) {
        hw = r;
        v = 200;
      } else {
        const int32_t back = ddy;
        const int32_t L = len * 256;
        hw = r - (r * back) / L;
        if (hw <= 0) continue;
        v = 230 - (226 * back) / L;
      }
      const int32_t x0 = (mx - hw) >> 8, x1 = (mx + hw) >> 8;
      int32_t th = 0, tv = 0, invt = 0;
      if (ddy >= 0 && ddy < tlen) {
        th = ddy <= r ? r : (r * (tlen - ddy)) / (tlen - r);
        if (th < 1) th = 1;
        tv = ((tlen - ddy) * 768) / tlen;
        if (tv > 256) tv = 256;
        invt = 16777216 / (th * th);
      }
      for (int32_t x = x0 < 0 ? 0 : x0; x <= x1 && x < W; x++) {
        const int32_t p = y * W + x;
        if (v < LEE[p]) {
          LEE[p] = (uint8_t)v;
          LID[p] = (uint8_t)i;
        }
        if (tv > 0) {
          const int32_t ax = x * 256 + 128 - mx;
          if (ax < th && ax > -th) {
            int32_t t = (tv * (256 - ((((ax * ax) >> 8) * invt) >> 8))) >> 7;
            if (t > 255) t = 255;
            if (t > TL[p]) TL[p] = (uint8_t)t;
          }
        }
      }
    }
  }
}

static void stoneMap() {
  memset(SK, 0, (size_t)W * H);
  memset(SV, 0, (size_t)W * H);
  for (int32_t i = 0; i < ns; i++) {
    const int32_t cx = SX[i], cy = SY[i], r = SR[i];
    const int32_t rr = (r * r) >> 8;
    const int32_t sl = (r * 5) >> 1;
    const int32_t reach = (sl * 181) >> 8;
    for (int32_t y = (cy - r) >> 8; y <= (cy + r + reach + 256) >> 8; y++) {
      if (y < 0 || y >= H) continue;
      const int32_t ddy = y * 256 + 128 - cy;
      for (int32_t x = (cx - r) >> 8; x <= (cx + r + reach + 256) >> 8; x++) {
        if (x < 0 || x >= W) continue;
        const int32_t p = y * W + x;
        const int32_t ddx = x * 256 + 128 - cx;
        const int32_t d2 = (ddx * ddx + ddy * ddy) >> 8;
        if (d2 < rr + 96) {
          const int32_t lit = 256 - ((ddx + ddy) * 128) / r;
          int32_t k = rr + 96 - d2;
          k = k > 192 ? 255 : (k * 4) / 3;
          if (k < 1) k = 1;
          SK[p] = (uint8_t)k;
          SV[p] = (uint8_t)(lit >> 1);
        } else if (SK[p] == 0) {
          const int32_t t = ((ddx + ddy) * 181) >> 8;
          if (t <= 0) continue;
          const int32_t q = ((ddx - ddy) * 181) >> 8;
          const int32_t e = t > sl ? t - sl : 0;
          if (((q * q + e * e) >> 8) < rr) {
            const int32_t sh = 96 + (128 * t) / (sl + r);
            SV[p] = (uint8_t)(SV[p] ? (SV[p] * sh) >> 8 : sh);
          }
        }
      }
    }
  }
}

static void gustTick() {
  const int32_t g = gv;
  if (--gt <= 0) {
    gt = at3(GGAP, g) + rndi(2 * at3(GGAP, g));
    const int32_t a = at3(GAMP, g);
    const int32_t peak = (a >> 1) + rndi(a);
    if (peak > gp) gp = peak;
  }
  gp -= (gp >> 6) + 1;
  if (gp < 0) gp = 0;
  const int32_t base = at3(BASE, g);
  const int32_t sw = (sinF(mulw(T, 37)) + sinF(addw(mulw(T, 23), 20000))) >> 10;
  int32_t v = base + gp + sw;
  if (v < 0) v = 0;
  GB[T & 255] = v;
}

static void windTick() {
  const int32_t sw = at3(SWING, vv);
  ang = (sw * (sinF(mulw(T, 11)) + (sinF(addw(mulw(T, 26), 9000)) >> 1))) >> 14;
  ws = sinF(ang) >> 6;
}

static void devilTick() {
  if (!da) {
    if (--dtm > 0) return;
    da = 1;
    dage = 0;
    dlife = 300 + rndi(240);
    const int32_t side = rndi(2);
    dx = side ? -1024 : 17408;
    dy = 5120 + rndi(20480);
    dvx = (side ? 1 : -1) * (40 + rndi(30));
    dvy = 20 + rndi(40);
    for (int32_t i = 0; i < ND; i++) {
      DA[i] = rndi(65536);
      DRR[i] = 40 + rndi(216);
      DW[i] = 1500 + rndi(1500);
    }
    return;
  }
  dage++;
  dx += dvx;
  dy += dvy;
  for (int32_t i = 0; i < ND; i++) DA[i] = (DA[i] + DW[i] + ((DW[i] * (256 - DRR[i])) >> 8)) & 65535;
  for (int32_t i = 0; i < ns; i++) {
    const int32_t ex = SX[i] - dx, ey = SY[i] - dy;
    if (ex > -1280 && ex < 1280 && ey > -1280 && ey < 2560) SL[i] -= SL[i] >> 4;
  }
  if (dage >= dlife || dx < -2048 || dx > 18432 || dy > 34816) {
    da = 0;
    dtm = at3(DEVIL, gv) + rndi(5400);
  }
}

static void lane(int32_t i) {
  const int32_t o = i * H, hb = i * 256;
  if (LA[i] <= 0 && LQ[i] > DIE) {
    for (int32_t y = 0; y < H; y++) FL[o + y] = 0;
    return;
  }
  const int32_t sn = at3(SNAKE, vv);
  const int32_t a1 = (LA1[i] * sn) >> 8, a2 = (LA2[i] * sn) >> 8;
  const int32_t agr = at3(AGR, wv), loss = at3(LOSS, wv), drop = at3(DROP, wv);
  const int32_t dry0 = wv < 0 ? -wv : 0;
  const int32_t wet = wv > 0 ? wv : 0;
  int32_t f = 0;
  int32_t p1 = LP1[i], p2 = LP2[i];
  const int32_t k1 = LK1[i], k2 = LK2[i];
  for (int32_t y = 0; y < H; y++) {
    int32_t xc = LX[i] + ((a1 * sinF(p1)) >> 14) + ((a2 * sinF(p2)) >> 14) + ((y - 64) * ws);
    p1 = addw(p1, k1);
    p2 = addw(p2, k2);
    if (xc < -4096) xc = -4096;
    if (xc > 20480) xc = 20480;
    XC[o + y] = (int16_t)(xc >> 2);
    const int32_t xi = xc >> 8;
    if (xi < 0 || xi >= W) {
      FL[o + y] = (int16_t)f;
      continue;
    }
    const int32_t p = y * W + xi;
    const int32_t la = LH[hb + GI[y]];
    const int32_t cap = (((GY[y] * la) >> 8) * LEE[p]) >> 8;
    const int32_t dry = y < FOOT[xi] ? 256 : dry0;
    f += (((agr * f) >> 8) * (cap - f)) >> 8;
    f += (cap * dry) >> 12;
    f -= (f * loss + wet) >> 8;
    if (f > cap) {
      const int32_t ex = ((f - cap) * drop) >> 8;
      f -= ex;
      if (LEE[p] < 255) {
        const int32_t j = LID[p];
        SL[j] += ex << 1;
        if (SL[j] > 65535) SL[j] = 65535;
      }
    }
    if (f < 0) f = 0;
    if (f > 4000) f = 4000;
    FL[o + y] = (int16_t)f;
  }
}

static void tick() {
  T++;
  sp1 = (sp1 + sv1) & 65535;
  sp2 = (sp2 + sv2) & 65535;
  if ((T & 63) == 0) {
    sv1 += rndi(7) - 3;
    sv1 = sv1 < 8 ? 8 : sv1 > 40 ? 40 : sv1;
    sv2 += rndi(7) - 3;
    sv2 = sv2 < 6 ? 6 : sv2 > 32 ? 32 : sv2;
  }
  gustTick();
  windTick();
  for (int32_t y = 0; y < H; y++) {
    GI[y] = (T - ((y * CQ) >> 8)) & 255;
    GY[y] = GB[GI[y]];
  }
  if ((T & 7) == 0) shelter();
  const int32_t act = at3(ACT, gv);
  for (int32_t i = 0; i < NL; i++) {
    if (i >= act || LL[i] <= 0)
      LT[i] = 0;
    else
      LL[i]--;
    if (LA[i] < LT[i])
      LA[i] = LA[i] + 2 > LT[i] ? LT[i] : LA[i] + 2;
    else if (LA[i] > LT[i])
      LA[i] = LA[i] - 8 < LT[i] ? LT[i] : LA[i] - 8;
    if (LA[i] == 0)
      LQ[i]++;
    else
      LQ[i] = 0;
    if (LA[i] == 0 && LT[i] == 0 && LQ[i] > DIE && i < act) spawnLane(i);
    LH[i * 256 + (T & 255)] = (uint8_t)(LA[i] > 255 ? 255 : LA[i]);
    LX[i] += LV[i];
    if (LX[i] < -2048 || LX[i] > 18432) LV[i] = -LV[i];
    if ((T & 255) == (i << 4)) LV[i] = rndi(9) - 4;
    LP1[i] = (int32_t)((uint32_t)LP1[i] - (uint32_t)LW1[i]);
    LP2[i] = (int32_t)((uint32_t)LP2[i] - (uint32_t)LW2[i]);
    if ((T & 1) == 0) lane(i);
  }
  devilTick();
  const int32_t feed = at3(FEED, wv);
  for (int32_t i = 0; i < NS; i++) {
    if (i < ns) {
      const int32_t y = SY[i] >> 8;
      SL[i] += (GY[y < 0 ? 0 : y >= H ? H - 1 : y] * feed) >> 8;
    }
    SL[i] -= (SL[i] >> 9) + (SL[i] > 0 ? 1 : 0);
  }
}

void setup() {
  tables();
  if (!LEE) LEE = (uint8_t*)PFMem::alloc((size_t)W * H);
  if (!LID) LID = (uint8_t*)PFMem::alloc((size_t)W * H);
  if (!TL) TL = (uint8_t*)PFMem::alloc((size_t)W * H);
  if (!LH) LH = (uint8_t*)PFMem::alloc((size_t)NL * 256);
  if (!SK) SK = (uint8_t*)PFMem::alloc((size_t)W * H);
  if (!SV) SV = (uint8_t*)PFMem::alloc((size_t)W * H);
  if (LID) memset(LID, 0, (size_t)W * H);
  if (LH) memset(LH, 0, (size_t)NL * 256);
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &wetK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &stonesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &gustK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &veerK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!LEE || !LID || !TL || !LH || !SK || !SV) return;
  wv = knob256(wetK, -256, 256);
  int32_t nk = (knob256(stonesK, 0, 1024) + 128) >> 8;
  if (nk > 4) nk = 4;
  gv = knob256(gustK, -256, 256);
  vv = knob256(veerK, -256, 256);
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    ni = nk;
    placeStones(STONES[nk]);
    int32_t f = 2560, fv = 0;
    for (int32_t x = 0; x < W; x++) {
      fv += rndi(97) - 48;
      if (fv > 120) fv = 120;
      if (fv < -120) fv = -120;
      f += fv;
      if (f < 1536) {
        f = 1536;
        fv = -fv;
      }
      if (f > 3840) {
        f = 3840;
        fv = -fv;
      }
      FOOT[x] = f >> 8;
      if (FOOT[x] > fm) fm = FOOT[x];
    }
    for (int32_t i = 0; i < NL; i++) {
      spawnLane(i);
      LA[i] = LT[i];
      LL[i] = rndi(2400) + 300;
    }
    sp1 = rndi(65536);
    sp2 = rndi(65536);
    T = rndi(4096) + 256;
    gt = 20;
    dtm = 3600 + rndi(5400);
    windTick();
    shelter();
    stoneMap();
    for (int t = 0; t < WARM; t++) tick();
  }
  if (nk != ni) {
    ni = nk;
    ns = STONES[nk];
    shelter();
    stoneMap();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  accu += us;
  while (accu >= TICK) {
    accu -= TICK;
    tick();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !TL || !SK || !SV) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  const int32_t fr = at3(FLR, wv), fg = at3(FLG, wv), fb = at3(FLB, wv);
  const int32_t hr = at3(SHR, wv), hg = at3(SHG, wv), hb = at3(SHB, wv);
  const int32_t wet = wv > 0 ? wv : 0;
  const int32_t dr = DSR + (((WSR - DSR) * wet) >> 8), dg = DSG + (((WSG - DSG) * wet) >> 8),
                db = DSB + (((WSB - DSB) * wet) >> 8);
  const int32_t sheet = wv < 0 ? (-wv * at3(SHEET, gv)) >> 8 : 0;
  const int32_t kry = (14000 * sinF(ang + 16384)) >> 14, krx = (14000 * sinF(ang)) >> 14;
  int32_t dfade = 0, dy0 = H, dy1 = -1;
  if (da) {
    const int32_t age = dage, life = dlife;
    dfade = age < 60 ? age * 4 : life - age < 60 ? (life - age) * 4 : 240;
    const int32_t rad = 900 + (age * 1100) / life;
    for (int32_t i = 0; i < ND; i++) {
      const int32_t rr = (rad * DRR[i]) >> 8;
      DPX[i] = dx + ((rr * sinF(DA[i] + 16384)) >> 14);
      DPY[i] = dy + ((rr * sinF(DA[i])) >> 14);
      const int32_t y = DPY[i] >> 8;
      if (y < dy0) dy0 = y;
      if (y + 1 > dy1) dy1 = y + 1;
    }
  }
  for (int32_t x = 0; x < W; x++) {
    const int32_t sx = sinF(x * 1500 + sp2) >> 9;
    CO[x * 4] = (hr * sx) >> 6;
    CO[x * 4 + 1] = (hg * sx) >> 6;
    CO[x * 4 + 2] = (hb * sx) >> 6;
  }
  for (int32_t y = 0; y < FRAME_H; y++) {
    const int32_t gs = (GY[y] * sheet) >> 8;
    for (int32_t x = 0; x < W; x++) CO[x * 4 + 3] = gs;
    for (int32_t i = 0; i < NL; i++) {
      const int32_t f = FL[i * H + y];
      if (f < 6) continue;
      const int32_t xc = (int32_t)XC[i * H + y] * 4;
      int32_t hw = LWD[i] + (f >> 3);
      if (hw > 159) hw = 159;
      const int32_t inv = INVW[hw];
      const int32_t a = FQ[f > 2047 ? 2047 : f];
      const int32_t x0 = (xc - hw * 16) >> 8, x1 = (xc + hw * 16) >> 8;
      for (int32_t x = x0 < 0 ? 0 : x0; x <= x1 && x < W; x++) {
        const int32_t ddx = (x * 256 + 128 - xc) >> 4;
        const int32_t u = (ddx * ddx * inv) >> 16;
        CO[x * 4 + 3] += (PROF[u] * a) >> 8;
      }
    }
    const int32_t sh = 32 + (sinF(y * 1100 + sp1) >> 9);
    const int32_t rb = fr + ((hr * sh) >> 6), gb = fg + ((hg * sh) >> 6), bb = fb + ((hb * sh) >> 6);
    const int32_t ry = (int32_t)((uint32_t)(y * kry) - (uint32_t)T * 40u);
    const int32_t gyc = (int32_t)((uint32_t)(y << 8) - (uint32_t)T * (uint32_t)VG) >> 8;
    const uint32_t gh = (uint32_t)gyc * 19349663u;
    const bool devil = da != 0 && y >= dy0 && y <= dy1;
    if (devil) {
      for (int32_t x = 0; x < W; x++) R0[x] = R1[x] = R2[x] = 0;
      for (int32_t i = 0; i < ND; i++) {
        const int32_t py = DPY[i], y0 = py >> 8;
        if (y != y0 && y != y0 + 1) continue;
        const int32_t px = DPX[i], x0 = px >> 8;
        const int32_t fx = px & 255, fy = py & 255;
        const int32_t wy = y == y0 ? 256 - fy : fy;
        for (int32_t kx = 0; kx < 2; kx++) {
          const int32_t x = x0 + kx;
          if (x < 0 || x >= W) continue;
          const int32_t v = ((((kx ? fx : 256 - fx) * wy) >> 8) * dfade) >> 8;
          R0[x] += (AIR[0] * v) >> 8;
          R1[x] += (AIR[1] * v) >> 8;
          R2[x] += (AIR[2] * v) >> 8;
        }
      }
    }
    const uint8_t* const tlr = TL + y * W;
    const uint8_t* const svr = SV + y * W;
    const uint8_t* const skr = SK + y * W;
    uint32_t xa = 0;
    for (int32_t x = 0; x < W; x++) {
      const int32_t* const c = CO + x * 4;
      int32_t r = rb + c[0], g = gb + c[1], b = bb + c[2];
      const int32_t dv = tlr[x];
      if (dv > 0) {
        const int32_t rip = 224 + (sinF(addw(ry, x * krx)) >> 9);
        r += ((((dr * rip) >> 8) - r) * dv) >> 8;
        g += ((((dg * rip) >> 8) - g) * dv) >> 8;
        b += ((((db * rip) >> 8) - b) * dv) >> 8;
      }
      const int32_t k = (c[3] * GT[((xa ^ gh) * 0x27d4eb2du) >> 24]) >> 8;
      xa += 73856093u;
      r += (AIR[0] * k) >> 8;
      g += (AIR[1] * k) >> 8;
      b += (AIR[2] * k) >> 8;
      const int32_t sv = svr[x];
      if (sv) {
        const int32_t sk = skr[x];
        if (sk) {
          const int32_t w = sk == 255 ? 256 : sk, lv = sv << 1;
          r += ((((96 * lv) >> 8) - r) * w) >> 8;
          g += ((((90 * lv) >> 8) - g) * w) >> 8;
          b += ((((84 * lv) >> 8) - b) * w) >> 8;
        } else {
          r = (r * sv) >> 8;
          g = (g * sv) >> 8;
          b = (b * sv) >> 8;
        }
      }
      if (devil) {
        r += R0[x];
        g += R1[x];
        b += R2[x];
      }
      PFCanvas::setPixel(x, y, TM[r > 1023 ? 1023 : r], TM[g > 1023 ? 1023 : g], TM[b > 1023 ? 1023 : b]);
    }
  }
  PFCanvas::present();
}
}  // namespace Saltation
