// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Prime Time
// Author:  patternflow-lab
// Lineage: original, pattern round 601
// Twin:    incoming/pattern-study/patterns/prime-time.js (the JavaScript is the source of truth)
//
// The device's copy of Prime Time, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a sine of 4096 steps and lays
// the block out once: for each LED the window it belongs to and where in it,
// and the window whose light the wall round it takes, 24 KB taken from the
// heap there and never again. A tick runs five channels, twenty-four
// households and eight stair chases. A frame works out the light of each of
// the 84 windows once, then gives each LED its window's light through the
// cloth, the slats or the bare glass, with two sines for the glass of a dark
// room and three for the sky. No libm call runs after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace PrimeTime {
const char* NAME = "Prime Time";
const char* const KNOB_LABELS[4] = {"Ratings", "Channels", "Breaks", "Blinds"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t TICK = 16667;
constexpr int32_t WARM = 2400;
constexpr int32_t NF = 12;
constexpr int32_t NFL = 24;
constexpr int32_t NW = 84;
constexpr int32_t NC = 5;
constexpr int32_t FY0 = 18;
constexpr int32_t NCH = 8;

constexpr int32_t COLX[7] = {1, 18, 23, 30, 36, 42, 48};
constexpr int32_t COLW[7] = {15, 4, 5, 4, 5, 4, 15};
constexpr int32_t COLK[7] = {0, 1, 2, 3, 2, 1, 0};
constexpr int32_t COLS[7] = {0, 0, 0, -1, 1, 1, 1};
constexpr int32_t ROWY[4] = {1, 1, 1, 4};
constexpr int32_t ROWH[4] = {6, 4, 5, 4};

constexpr int32_t LAMP[4][3] = {{255, 150, 64}, {255, 176, 96}, {246, 196, 140}, {255, 132, 52}};
constexpr int32_t KIT[3][3] = {{176, 236, 214}, {210, 240, 236}, {255, 190, 110}};
constexpr int32_t BED[3][3] = {{230, 120, 52}, {200, 110, 150}, {255, 160, 80}};
constexpr int32_t FAB[6][3] = {{214, 52, 40},  {226, 164, 52},  {118, 160, 60},
                               {44, 150, 140}, {238, 214, 168}, {160, 60, 122}};

// what each channel shows: shots as r, g, b, low and high brightness, weight
constexpr int32_t SHOTS[6][4][6] = {
    // the news
    {{80, 136, 255, 196, 232, 10}, {206, 170, 150, 176, 220, 6}, {150, 200, 120, 120, 200, 2}, {230, 230, 236, 200, 236, 2}},
    // the match
    {{56, 210, 84, 180, 230, 14}, {210, 150, 120, 140, 210, 3}, {120, 110, 150, 100, 170, 2}, {226, 232, 255, 200, 240, 1}},
    // a drama
    {{236, 150, 72, 110, 200, 6}, {44, 64, 170, 50, 120, 5}, {220, 216, 196, 160, 226, 4}, {150, 40, 40, 60, 130, 2}},
    // cartoons
    {{255, 220, 30, 216, 255, 4}, {40, 196, 255, 216, 255, 4}, {255, 70, 150, 206, 255, 4}, {110, 255, 70, 206, 255, 4}},
    // the music show
    {{240, 50, 220, 90, 255, 5}, {30, 226, 255, 90, 255, 5}, {140, 70, 255, 70, 230, 4}, {250, 250, 250, 160, 255, 1}},
    // advertisements, on any channel
    {{255, 255, 255, 220, 255, 3}, {255, 56, 56, 220, 255, 3}, {255, 220, 40, 220, 255, 3}, {50, 150, 255, 220, 255, 3}},
};
constexpr int32_t SHOTLO[6] = {180, 120, 100, 50, 30, 50};
constexpr int32_t SHOTHI[6] = {540, 420, 360, 140, 100, 150};
constexpr int32_t POP[5] = {8, 9, 6, 4, 4};
constexpr int32_t KFL[6] = {5, 4, 3, 7, 3, 5};

constexpr int32_t GOODS[8][3] = {{255, 80, 60},   {255, 210, 60}, {60, 170, 255}, {80, 220, 110},
                                 {240, 240, 240}, {255, 120, 200}, {140, 90, 255}, {255, 150, 40}};

constexpr uint8_t K_WALL = 128, K_SLAB = 129, K_RAIL = 130, K_SKY = 131, K_ROOF = 132, K_SHOP = 133, K_LOBBY = 134,
                  K_SHUT = 135, K_PAVE = 136, K_AV = 137, K_CANOPY = 138, K_SIGN = 139;

static int16_t SN[4097];
static uint8_t* PW = nullptr;  // the window an LED belongs to, or 128 and up for the rest of the block
static uint8_t* PL = nullptr;  // a window LED's column and row inside it, x + 16 y
static uint8_t* HW = nullptr;  // the window a wall LED takes light from, or 255
static int32_t WX[NW], WY[NW], WWd[NW], WHt[NW], WKIND[NW], WFLAT[NW], WFLOOR[NW], WU[NW], WCK[NW], WFAB[NW];
static int32_t WALLV[H];
static uint8_t SHELF[22 * 10];
static bool tablesBuilt = false;

struct Flat {
  int32_t home, lv, kt, bd, tv, ch;
  int32_t nt, pa;
  int32_t kp, kq, ko, kc, kf;
  int32_t lw, zo, wk, wd;
  int32_t hh, lamp, kl, bl;
};
struct Channel {
  int32_t g, r, gg, b, lv, lt, st, mt, br, pt, bt, gl, gt;
};
struct Chase {
  int32_t on, f, to, d, t;
};
static Flat F[NFL];
static Channel C[NC];
static Chase CH[NCH];
static int32_t SL[NF];

static int32_t init = 0, accu = 0, tk = 0, nch = 3, rv = 0, bv = 0, cv = 0, lob = 0;
static uint32_t rs = 1, rc = 1;
static int32_t c1 = 0, c2 = 0, c3 = 0, c4 = 0;
static int32_t sw = -1, swd = 1, swt = 600;
static int32_t cx = -999, cv2 = 0, ct = 120;

static int32_t sweep[W];
static int32_t LR[NW], LG[NW], LB[NW], LCOV[NW], LSIT[NW], LWK[NW], LTV[NW];

float ratingsK = 0.0f, channelsK = 2.0f, breaksK = 0.0f, blindsK = 0.06f;  // where the Lab opens them

static inline uint32_t hash(uint32_t i) {
  uint32_t h = (i + 7919u) * 2654435761u;
  h ^= h >> 13;
  h = h * 1274126177u;
  h ^= h >> 16;
  return h;
}

static inline int32_t sinQ(int32_t a) {
  a &= 65535;
  const int32_t i = a >> 4;
  return SN[i] + (((SN[i + 1] - SN[i]) * (a & 15)) >> 4);
}

static void roof(int32_t x0, int32_t y0, int32_t x1, int32_t y1) {
  for (int32_t y = y0; y <= y1; y++)
    for (int32_t x = x0; x <= x1; x++) PW[y * W + x] = K_ROOF;
}

static void tables() {
  if (tablesBuilt) return;
  if (!PW) PW = (uint8_t*)PFMem::alloc(W * H);
  if (!PL) PL = (uint8_t*)PFMem::alloc(W * H);
  if (!HW) HW = (uint8_t*)PFMem::alloc(W * H);
  if (!PW || !PL || !HW) return;
  tablesBuilt = true;
  for (int32_t i = 0; i < 2048; i++) {
    const int64_t v = (int64_t)i * (2048 - i);
    const int32_t q = (int32_t)((v * 65536) / (5242880 - v));
    SN[i] = (int16_t)q;
    SN[i + 2048] = (int16_t)(-q);
  }
  SN[4096] = SN[0];
  for (int32_t y = 0; y < H; y++) WALLV[y] = 20 + ((y * y * 28) >> 14);
  for (int32_t p = 0; p < W * H; p++) {
    PW[p] = K_WALL;
    PL[p] = 0;
    HW[p] = 255;
  }
  for (int32_t y = 0; y < FY0 - 1; y++)
    for (int32_t x = 0; x < W; x++) PW[y * W + x] = K_SKY;
  // the roof: a parapet, the stair hut, the water tank, two aerials and a dish
  roof(0, FY0 - 1, W - 1, FY0 - 1);
  roof(26, 12, 37, 16);
  roof(43, 8, 54, 16);
  roof(45, 7, 52, 7);
  roof(9, 4, 9, 16);
  roof(6, 6, 12, 6);
  roof(7, 9, 11, 9);
  roof(8, 12, 10, 12);
  roof(20, 8, 20, 16);
  roof(17, 10, 23, 10);
  roof(18, 13, 22, 13);
  roof(57, 13, 59, 15);
  roof(56, 14, 56, 14);
  roof(58, 16, 58, 16);
  PW[2 * W + 9] = K_AV;
  PW[2 * W + 10] = K_AV;
  PW[3 * W + 9] = K_AV;
  PW[3 * W + 10] = K_AV;
  // the floors
  for (int32_t f = 0; f < NF; f++) {
    const int32_t y0 = FY0 + f * 8;
    for (int32_t x = 0; x < W; x++) PW[y0 * W + x] = K_SLAB;
    for (int32_t c = 0; c < 7; c++) {
      const int32_t id = f * 7 + c, k = COLK[c];
      WX[id] = COLX[c];
      WY[id] = y0 + ROWY[k];
      WWd[id] = COLW[c];
      WHt[id] = ROWH[k];
      WKIND[id] = k;
      WFLAT[id] = COLS[c] < 0 ? -1 : f * 2 + COLS[c];
      WFLOOR[id] = f;
      const uint32_t h = hash((uint32_t)id);
      WU[id] = (int32_t)(h & 255);
      WCK[id] = k == 1 ? 1 : k == 3 ? 0 : ((h >> 8) & 3) < 2 ? 1 : 2;
      WFAB[id] = (int32_t)(((h >> 12) & 255) % 6);
      for (int32_t ly = 0; ly < WHt[id]; ly++)
        for (int32_t lx = 0; lx < WWd[id]; lx++) {
          const int32_t p = (WY[id] + ly) * W + WX[id] + lx;
          PW[p] = (uint8_t)id;
          PL[p] = (uint8_t)(lx + 16 * ly);
        }
      // the balcony rail under a living room
      if (k == 0)
        for (int32_t lx = -1; lx <= WWd[id]; lx++) {
          const int32_t p = (y0 + 7) * W + WX[id] + lx;
          PW[p] = K_RAIL;
          HW[p] = (uint8_t)id;
        }
    }
  }
  // the wall round each window takes a little of its light
  for (int32_t id = 0; id < NW; id++)
    for (int32_t ly = -1; ly <= WHt[id]; ly++)
      for (int32_t lx = -1; lx <= WWd[id]; lx++) {
        const int32_t x = WX[id] + lx, y = WY[id] + ly;
        if (x < 0 || x >= W) continue;
        const int32_t p = y * W + x;
        if (PW[p] == K_WALL || PW[p] == K_SLAB) HW[p] = (uint8_t)id;
      }
  // the street: a shop, the lobby, a shutter and the pavement
  for (int32_t x = 0; x < W; x++) {
    PW[114 * W + x] = K_CANOPY;
    PW[126 * W + x] = K_PAVE;
    PW[127 * W + x] = K_PAVE;
  }
  for (int32_t x = 2; x <= 23; x++) PW[115 * W + x] = K_SIGN;
  for (int32_t y = 116; y <= 125; y++) {
    for (int32_t x = 2; x <= 23; x++) PW[y * W + x] = K_SHOP;
    for (int32_t x = 28; x <= 35; x++) PW[y * W + x] = K_LOBBY;
    for (int32_t x = 40; x <= 61; x++) PW[y * W + x] = K_SHUT;
  }
  for (int32_t i = 0; i < 22 * 10; i++) SHELF[i] = (uint8_t)(hash((uint32_t)(i + 4000)) & 7);
}

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return rs;
}
static inline int32_t rndi(int32_t m) { return (int32_t)(((rnd() >> 16) * (uint32_t)m) >> 16); }
// the channels' own generator, so the knobs never change what is on
static inline uint32_t rndc() {
  uint32_t x = rc;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rc = x;
  return rc;
}
static inline int32_t rndci(int32_t m) { return (int32_t)(((rndc() >> 16) * (uint32_t)m) >> 16); }

static void newFlat(int32_t i) {
  const uint32_t h = hash((uint32_t)(i + 1000));
  Flat& f = F[i];
  f.home = f.lv = f.kt = f.bd = f.tv = f.ch = 0;
  f.nt = f.pa = 0;
  f.kp = f.kq = f.ko = 0;
  f.kc = -1;
  f.kf = 0;
  f.lw = 0;
  f.zo = -1;
  f.wk = -1;
  f.wd = 1;
  f.hh = 1 + (int32_t)((h >> 4) % 3);
  f.lamp = (int32_t)((h >> 8) & 3);
  f.kl = (int32_t)(((h >> 12) & 255) % 3);
  f.bl = (int32_t)(((h >> 20) & 255) % 3);
}

static void reset() {
  for (int32_t i = 0; i < NFL; i++) newFlat(i);
  for (int32_t i = 0; i < NC; i++) C[i] = Channel{0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0};
  for (int32_t i = 0; i < NCH; i++) CH[i] = Chase{0, 0, 0, 0, 0};
  for (int32_t f = 0; f < NF; f++) SL[f] = 0;
  init = 0;
  rs = rc = 1;
  accu = tk = 0;
  nch = 3;
  rv = bv = cv = 0;
  lob = 0;
  c1 = c2 = c3 = c4 = 0;
  sw = -1;
  swd = 1;
  swt = 600;
  cx = -999;
  cv2 = 0;
  ct = 120;
}

// ---- the channels ----

static void newShot(int32_t c, int32_t g) {
  Channel& ch = C[c];
  const int32_t(*T)[6] = SHOTS[g];
  int32_t tot = 0;
  for (int32_t i = 0; i < 4; i++) tot += T[i][5];
  int32_t k = rndci(tot), i = 0;
  while (k >= T[i][5]) {
    k -= T[i][5];
    i++;
  }
  const int32_t* e = T[i];
  // each shot its own cast round its kind
  ch.r = e[0] + rndci(41) - 20;
  ch.gg = e[1] + rndci(41) - 20;
  ch.b = e[2] + rndci(41) - 20;
  if (ch.r < 0) ch.r = 0;
  if (ch.r > 255) ch.r = 255;
  if (ch.gg < 0) ch.gg = 0;
  if (ch.gg > 255) ch.gg = 255;
  if (ch.b < 0) ch.b = 0;
  if (ch.b > 255) ch.b = 255;
  ch.lt = e[3] + rndci(e[4] - e[3] + 1);
  ch.st = SHOTLO[g] + rndci(SHOTHI[g] - SHOTLO[g] + 1);
}

// ticks between breaks and the length of a break, by the Breaks knob
static int32_t breakGap() {
  const int32_t b = bv;
  const int32_t lo = b < 0 ? 7200 + ((-b * 7200) >> 8) : 7200 - ((b * 4500) >> 8);
  return lo + rndci(lo);
}
static int32_t breakLen() { return 1200 + rndci(1200 + ((bv + 256) * 3)); }

static void startBreak(int32_t c);
static void endBreak(int32_t c);

static void tickChannel(int32_t c) {
  Channel& ch = C[c];
  const int32_t g = ch.br ? 5 : c;
  if (--ch.st <= 0) newShot(c, g);
  // a small unsteadiness in the picture, every eighth of a second
  if (--ch.mt <= 0) {
    ch.mt = 8;
    ch.g = ch.lt + rndci(41) - 20;
  }
  // the match: a goal now and then, a flash and then the replays
  if (c == 1 && !ch.br) {
    if (ch.gl > 0) {
      ch.gl--;
      if (ch.gl > 560) ch.g = 255;
    } else if (--ch.gt <= 0) {
      ch.gt = 9000 + rndci(12600);
      ch.gl = 600;
      ch.r = 236;
      ch.gg = 255;
      ch.b = 236;
      ch.st = 40;
    }
  }
  int32_t t = ch.g;
  if (t < 0) t = 0;
  if (t > 255) t = 255;
  ch.lv += (t - ch.lv) >> 2;
  // the breaks
  if (bv <= -240) {
    if (ch.br) {
      ch.br = 0;
      endBreak(c);
    }
    return;
  }
  if (ch.br) {
    if (--ch.bt <= 0) {
      ch.br = 0;
      ch.pt = breakGap();
      newShot(c, c);
      endBreak(c);
    }
  } else if (--ch.pt <= 0) {
    ch.br = 1;
    ch.bt = breakLen();
    newShot(c, 5);
    startBreak(c);
  }
}

// ---- the households ----

static int32_t pickChannel(int32_t no) {
  int32_t tot = 0;
  for (int32_t c = 0; c < nch; c++)
    if (c != no && !C[c].br) tot += POP[c];
  if (tot == 0) {
    for (int32_t c = 0; c < nch; c++)
      if (c != no) tot += POP[c];
    if (tot == 0) return 0;
    int32_t k = rndi(tot);
    for (int32_t c = 0; c < nch; c++) {
      if (c == no) continue;
      if (k < POP[c]) return c;
      k -= POP[c];
    }
    return 0;
  }
  int32_t k = rndi(tot);
  for (int32_t c = 0; c < nch; c++) {
    if (c == no || C[c].br) continue;
    if (k < POP[c]) return c;
    k -= POP[c];
  }
  return 0;
}

static inline bool livingLit(const Flat& f) { return f.home && (f.lv || f.tv); }

// a person walks across the living room when it changes
static void cross(Flat& f, bool was) {
  if (!livingLit(f) && !was) return;
  f.wd = rndi(2) ? 1 : -1;
  f.wk = f.wd > 0 ? -32 : 15 * 16 + 16;
}

static void activity(Flat& f) {
  const bool was = livingLit(f);
  f.kp = f.kq = f.ko = 0;
  f.kc = -1;
  // more people find something to watch when more is on
  int32_t tvp = ((118 + ((rv * 120) >> 8)) * (176 + nch * 32)) >> 8;
  tvp = tvp < 12 ? 12 : tvp > 236 ? 236 : tvp;
  f.lv = 0;
  f.kt = 0;
  f.bd = 0;
  f.tv = 0;
  if (rndi(256) < tvp) {
    f.tv = 1;
    f.lv = rndi(256) < 100 ? 1 : 0;
    f.ch = pickChannel(-1);
    // someone else in the house is elsewhere
    const int32_t o = f.hh > 1 ? rndi(256) : 255;
    if (o < 60) {
      f.kt = 1;
      f.kf = 27;
    } else if (o < 110)
      f.bd = 1;
    f.nt = 900 + rndi(2700);
  } else {
    const int32_t k = rndi(256);
    if (k < 110)
      f.lv = 1;
    else if (k < 174) {
      f.kt = 1;
      f.kf = 27;
    } else if (k < 244)
      f.bd = 1;
    f.nt = 480 + rndi(1920);
  }
  f.zo = -1;
  cross(f, was);
}

static int32_t chase(int32_t fl, bool up) {
  for (int32_t i = 0; i < NCH; i++) {
    Chase& c = CH[i];
    if (c.on) continue;
    c.on = 1;
    c.d = up ? -1 : 1;
    c.f = up ? NF : fl;
    c.to = up ? fl : NF;
    c.t = 0;
    if (up) lob = 900;
    return 50 * (NF - fl) + 20;
  }
  return 20;
}

static void tickFlat(int32_t i) {
  Flat& f = F[i];
  // a switcher whose channel went off air
  if (f.tv && f.ch >= nch) f.ch = pickChannel(-1);
  if (f.zo >= nch) f.zo = -1;
  if (f.pa > 0) {
    if (--f.pa == 0) {
      f.home = 1;
      activity(f);
    }
  } else if (--f.nt <= 0) {
    // nobody changes their evening in the middle of a break
    if (f.kc >= 0)
      f.nt = 60;
    else if (f.home) {
      int32_t out = 30 - ((rv * 22) >> 8);
      out = out < 6 ? 6 : out > 64 ? 64 : out;
      if (rndi(256) < out) {
        const bool was = livingLit(f);
        f.home = 0;
        f.lv = f.kt = f.bd = f.tv = 0;
        f.kp = f.kq = f.ko = 0;
        f.kc = -1;
        f.zo = -1;
        if (was) cross(f, true);
        chase(i >> 1, false);
        f.nt = 600 + rndi(2400);
      } else
        activity(f);
    } else {
      f.pa = chase(i >> 1, true);
    }
  }
  // the kitchen during a break
  if (f.kq > 0 && --f.kq == 0) {
    f.kp = 1;
    if (!f.kt) f.kf = 27;
    // whoever gets up puts the big light on and crosses the room to the kitchen
    f.lw = f.lv;
    f.lv = 1;
    cross(f, true);
  }
  if (f.ko > 0 && --f.ko == 0) {
    f.kp = 0;
    f.kc = -1;
    f.lv = f.lw;
  }
  if (f.kf > 0) f.kf--;
  // now and then a viewer flicks to another channel
  if (f.tv && nch > 1 && f.zo < 0 && f.kc < 0 && rndi(3000) == 0) f.ch = pickChannel(f.ch);
  if (f.wk > -64) {
    f.wk += f.wd * 3;
    if (f.wk < -40 || f.wk > 15 * 16 + 24) f.wk = -64;
  } else if (livingLit(f) && rndi(2400) == 0)
    cross(f, true);
}

static void startBreak(int32_t c) {
  int32_t pk = 150 + ((bv * 96) >> 8);
  pk = pk < 10 ? 10 : pk;
  for (int32_t i = 0; i < NFL; i++) {
    Flat& f = F[i];
    if (!f.home || !f.tv || f.ch != c || f.kc >= 0) continue;
    const int32_t r = rndi(256);
    if (r < pk) {
      f.kc = c;
      f.kq = 60 + rndi(540);
      f.ko = 0;
    } else if (r < pk + 60 && nch > 1) {
      f.zo = c;
      f.ch = pickChannel(c);
    }
  }
}

static void endBreak(int32_t c) {
  for (int32_t i = 0; i < NFL; i++) {
    Flat& f = F[i];
    if (f.kc == c) {
      if (f.kq > 0) {
        f.kq = 0;
        f.kc = -1;
      } else if (f.ko == 0)
        f.ko = 30 + rndi(400);
    }
    if (f.zo == c) {
      if (f.tv && rndi(256) < 160) f.ch = c;
      f.zo = -1;
    }
  }
}

static void tick() {
  tk = tk == 96 ? 0 : tk + 1;
  for (int32_t c = 0; c < NC; c++) tickChannel(c);
  for (int32_t i = 0; i < NFL; i++) tickFlat(i);
  // the stair lights
  for (int32_t f = 0; f < NF; f++)
    if (SL[f] > 0) SL[f]--;
  if (lob > 0) lob--;
  for (int32_t i = 0; i < NCH; i++) {
    Chase& c = CH[i];
    if (!c.on) continue;
    if (c.t-- > 0) continue;
    c.t = 50;
    if (c.f >= 0 && c.f < NF) SL[c.f] = 80;
    if (c.f == c.to) {
      c.on = 0;
      if (c.to == NF) lob = 900;
      continue;
    }
    c.f += c.d;
  }
  // the clouds drift and the shop has a customer now and then
  c1 = (c1 + 7) & 65535;
  c2 = (c2 + 3) & 65535;
  c3 = (c3 + 11) & 65535;
  c4 = (c4 - 8) & 65535;
  if (cx > -999) {
    cx += cv2;
    if (cx < -40 * 16 || cx > (W + 40) * 16) cx = -999;
  } else if (--ct <= 0) {
    ct = 240 + rndi(720);
    cv2 = (rndi(2) ? 1 : -1) * (12 + rndi(10));
    cx = cv2 > 0 ? -40 * 16 : (W + 40) * 16;
  }
  if (sw > -64) {
    sw += swd * 2;
    if (sw < -40 || sw > 22 * 16 + 24) sw = -64;
  } else if (--swt <= 0) {
    swt = 900 + rndi(2400);
    swd = rndi(2) ? 1 : -1;
    sw = swd > 0 ? -32 : 22 * 16 + 16;
  }
}

static void count(int32_t n) {
  nch = n;
  for (int32_t c = n; c < NC; c++) {
    if (C[c].br) endBreak(c);
  }
}

void setup() {
  tables();
  reset();
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &ratingsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &channelsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &breaksK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &blindsK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt) return;
  rv = knob256(ratingsK, -256, 256);
  int32_t nk = (knob256(channelsK, 0, 1024) + 128) >> 8;
  if (nk > 4) nk = 4;
  bv = knob256(breaksK, -256, 256);
  cv = knob256(blindsK, -256, 256);
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rc = rnd32() | 1u;
    nch = nk + 1;
    for (int32_t c = 0; c < NC; c++) {
      newShot(c, c);
      C[c].lv = C[c].lt;
      C[c].pt = 1 + rndci(breakGap());
      C[c].gt = 3000 + rndci(9000);
    }
    c1 = rndci(65536);
    c2 = rndci(65536);
    c3 = rndci(65536);
    c4 = rndci(65536);
    for (int32_t i = 0; i < NFL; i++) {
      Flat& f = F[i];
      if (rndi(256) < 216) {
        f.home = 1;
        activity(f);
        f.wk = -64;
        f.kf = 0;
      } else
        f.nt = 1 + rndi(4800);
      f.nt = 1 + rndi(f.nt);
    }
    for (int32_t t = 0; t < WARM; t++) tick();
  }
  if (nk + 1 != nch) count(nk + 1);
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  accu += us;
  while (accu >= TICK) {
    accu -= TICK;
    tick();
  }
}

// ---- the picture ----

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init) {
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  const int32_t cth = 128 + (cv >> 1);
  for (int32_t id = 0; id < NW; id++) {
    const int32_t k = WKIND[id];
    int32_t r = 0, g = 0, b = 0, sit = 0, wk = -99, tvs = 0;
    if (k == 3) {
      int32_t l = SL[WFLOOR[id]];
      if (l > 0) {
        l = l > 32 ? 200 : l * 6;
        r = (170 * l) >> 8;
        g = (186 * l) >> 8;
        b = (160 * l) >> 8;
      }
    } else {
      const Flat& f = F[WFLAT[id]];
      if (f.home && k == 0 && (f.lv || f.tv)) {
        if (f.lv) {
          const int32_t* L = LAMP[f.lamp];
          r = (L[0] * 180) >> 8;
          g = (L[1] * 180) >> 8;
          b = (L[2] * 180) >> 8;
        }
        if (f.tv) {
          // screen light on the walls: the picture's colour over the cold white of the screen
          const Channel& ch = C[f.ch];
          const int32_t lv = (ch.lv * 250) >> 8;
          r += (((ch.r * 3 + 120) >> 2) * lv) >> 8;
          g += (((ch.gg * 3 + 168) >> 2) * lv) >> 8;
          b += (((ch.b * 3 + 255) >> 2) * lv) >> 8;
          sit = f.hh > 1 ? 2 : 1;
          tvs = f.ch + 1;
          if (f.ch == 1 && ch.gl > 480 && ch.gl < 590) sit += 4;
        } else
          sit = 1;
        wk = f.wk > -64 ? f.wk >> 4 : -99;
      } else if (f.home && k == 1 && (f.kt || f.kp)) {
        int32_t on = 1;
        if (f.kf > 0) {
          int32_t t = 27 - f.kf, j = 0;
          while (j < 6 && t >= KFL[j]) {
            t -= KFL[j];
            j++;
          }
          on = j < 6 ? ((j & 1) ? 0 : 1) : 1;
        }
        if (on) {
          const int32_t* L = KIT[f.kl];
          r = (L[0] * 216) >> 8;
          g = (L[1] * 216) >> 8;
          b = (L[2] * 216) >> 8;
          sit = 1;
        }
      } else if (f.home && k == 2 && f.bd) {
        const int32_t* L = BED[f.bl];
        r = (L[0] * 176) >> 8;
        g = (L[1] * 176) >> 8;
        b = (L[2] * 176) >> 8;
      }
    }
    LR[id] = r;
    LG[id] = g;
    LB[id] = b;
    LCOV[id] = k == 3 || WU[id] >= cth ? 0 : WCK[id];
    LSIT[id] = sit;
    LWK[id] = wk;
    LTV[id] = tvs;
  }
  const bool avOn = tk < 40;
  // a passing car's headlights wash the foot of the block
  for (int32_t x = 0; x < W; x++) {
    int32_t w = 0;
    if (cx > -999) {
      int32_t d = (x * 16 + 8 - cx) >> 4;
      d = d < 0 ? -d : d;
      w = d < 18 ? (18 - d) * 14 : 0;
    }
    sweep[x] = w;
  }
  const int32_t lobL = 120 + (lob > 0 ? (lob > 60 ? 110 : (lob * 110) / 60) : 0);
  for (int32_t y = 0; y < H; y++) {
    const int32_t wv = WALLV[y];
    for (int32_t x = 0; x < W; x++) {
      const int32_t p = y * W + x;
      const int32_t id = PW[p];
      int32_t r, g, b;
      if (id < NW) {
        const int32_t lx = PL[p] & 15, ly = PL[p] >> 4, k = WKIND[id];
        r = LR[id];
        g = LG[id];
        b = LB[id];
        int32_t v = 256;
        const int32_t cov = LCOV[id];
        if (cov == 2) {
          // curtains: the light comes through the cloth, in folds, a gap in the middle
          const int32_t* fb = FAB[WFAB[id]];
          const bool mid = k == 0 && lx == 7;
          if (!mid) {
            const int32_t lu = ((r * 77 + g * 150 + b * 29) >> 9) + wv + (wv >> 1) + 16;
            r = ((fb[0] * lu) >> 7) + (r >> 3);
            g = ((fb[1] * lu) >> 7) + (g >> 3);
            b = ((fb[2] * lu) >> 7) + (b >> 3);
            v = ((lx >> 1) & 1) ? 120 : 200;
          }
        } else if (cov == 1) {
          // slats, pale from the street when the room is dark
          v = (ly & 1) ? 28 : 200;
          if (!(ly & 1)) {
            r += 48;
            g += 46;
            b += 42;
          }
        } else {
          // bare: the room's depth, the sofa and the people on it, a person crossing
          if (k == 0) {
            v = ly == 0 ? 210 : ly == 5 ? 120 : 256;
            const int32_t sit = LSIT[id];
            const int32_t side = WFLAT[id] & 1;
            if (sit & 3) {
              const int32_t st = sit & 4;
              for (int32_t q = 0; q < (sit & 3); q++) {
                const int32_t hx = side ? (q == 0 ? 9 : 4) : q == 0 ? 4 : 9;
                if ((lx == hx || lx == hx + 1) && (st ? ly >= 2 && ly <= 4 : ly == 4)) v = 40;
              }
            }
            const int32_t wk = LWK[id];
            if (wk > -99 && (lx == wk || lx == wk + 1) && ly >= 1) v = 34;
            // the screen itself, side on against the far wall
            const int32_t tv = LTV[id];
            if (tv && ly >= 2 && ly <= 3 && (side ? lx == 1 || lx == 2 : lx == 12 || lx == 13)) {
              const Channel& ch = C[tv - 1];
              const int32_t lv = (ch.lv * 280) >> 8;
              r = (ch.r * lv) >> 8;
              g = (ch.gg * lv) >> 8;
              b = (ch.b * lv) >> 8;
              v = 256;
            }
          } else if (k == 1) {
            if (ly == 0)
              v = 170;
            else if (LSIT[id] && lx == 1 + (WFLAT[id] & 1))
              v = 50;
          } else if (k == 2) {
            v = 256 - ((WFLAT[id] & 1) ? (4 - lx) * 22 : lx * 22);
          } else {
            if (lx + ly == 3) v = 120;
          }
        }
        // the window bars
        if ((k == 0 && lx == 7 && cov != 2) || (k == 2 && lx == 2)) v = (v * 70) >> 8;
        r = (r * v) >> 8;
        g = (g * v) >> 8;
        b = (b * v) >> 8;
        // the glass gives back the clouds over the street, where the room is dim enough to let it
        const int32_t m = r > g ? (r > b ? r : b) : g > b ? g : b;
        if (cov == 0 && m < 160) {
          int32_t n = ((sinQ(x * 900 + y * 520 + c3) + sinQ(x * 1300 - y * 760 + c4)) >> 7) + 90;
          n = n < 0 ? 0 : (n * (160 - m)) >> 7;
          r += 3 + ((n * 30) >> 8);
          g += 4 + ((n * 28) >> 8);
          b += 7 + ((n * 48) >> 8);
        } else {
          r += 3;
          g += 4;
          b += 7;
        }
      } else if (id == K_WALL || id == K_SLAB) {
        const int32_t vv = (id == K_SLAB ? wv + 8 : wv) + (y > 60 ? (sweep[x] * (y - 60)) >> 9 : 0);
        r = vv + (vv >> 3);
        g = vv;
        b = vv - (vv >> 3);
        const int32_t h = HW[p];
        if (h != 255) {
          r += LR[h] >> 4;
          g += LG[h] >> 4;
          b += LB[h] >> 4;
        }
      } else if (id == K_RAIL) {
        const int32_t h = HW[p];
        const int32_t vv = wv + 4;
        r = vv + (LR[h] >> 3);
        g = vv + (LG[h] >> 3);
        b = vv + (LB[h] >> 3);
        if ((x & 1) == 0) {
          r = (r * 3) >> 2;
          g = (g * 3) >> 2;
          b = (b * 3) >> 2;
        }
      } else if (id == K_SKY) {
        const int32_t n = (sinQ(x * 1100 + y * 2600 + c1) + sinQ(x * 700 - y * 1500 + c2) + sinQ(x * 2300 + 900 * y - c1)) >> 6;
        int32_t c = n - 200 + y * 10;
        c = c < 0 ? 0 : c;
        r = 8 + y * 4 + ((c * 20) >> 8);
        g = 8 + y * 2 + (y >> 1) + ((c * 11) >> 8);
        b = 26 + y + ((c * 15) >> 8);
      } else if (id == K_ROOF) {
        r = 2;
        g = 2;
        b = 3;
      } else if (id == K_AV) {
        r = avOn ? 255 : 30;
        g = avOn ? 24 : 2;
        b = avOn ? 16 : 2;
      } else if (id == K_SHOP) {
        const int32_t lx = x - 2, ly = y - 116;
        r = 104;
        g = 124;
        b = 128;
        if (ly == 2 || ly == 3 || ly == 6 || ly == 7) {
          const int32_t* gd = GOODS[SHELF[(ly >> 2) * 8 + (lx + (ly >> 2)) / 3]];
          r = (gd[0] * 104) >> 8;
          g = (gd[1] * 104) >> 8;
          b = (gd[2] * 104) >> 8;
          if (ly == 3 || ly == 7) {
            r = (r * 3) >> 2;
            g = (g * 3) >> 2;
            b = (b * 3) >> 2;
          }
        } else if (ly == 9) {
          r = 90;
          g = 104;
          b = 110;
        }
        const int32_t s = sw > -64 ? sw >> 4 : -99;
        if ((lx == s || lx == s + 1) && ly >= 3) {
          r = 30;
          g = 34;
          b = 40;
        }
        if (ly == 3 && (lx == s || lx == s + 1) && s > -99) {
          r = 46;
          g = 40;
          b = 40;
        }
      } else if (id == K_SIGN) {
        const int32_t z = ((x - 2) >> 2) % 3;
        r = z == 0 ? 40 : z == 1 ? 255 : 30;
        g = z == 0 ? 210 : z == 1 ? 130 : 120;
        b = z == 0 ? 90 : z == 1 ? 30 : 255;
      } else if (id == K_LOBBY) {
        const int32_t lx = x - 28;
        r = (230 * lobL) >> 8;
        g = (186 * lobL) >> 8;
        b = (124 * lobL) >> 8;
        if (lx == 3 || lx == 4 || y == 116) {
          r >>= 2;
          g >>= 2;
          b >>= 2;
        }
      } else if (id == K_SHUT) {
        const int32_t vv = wv + ((y & 1) ? 0 : 8) + ((sweep[x] * (y - 60)) >> 9);
        r = vv;
        g = vv;
        b = vv + 2;
      } else if (id == K_CANOPY) {
        r = 44 + (sweep[x] >> 3);
        g = 42 + (sweep[x] >> 3);
        b = 42 + (sweep[x] >> 3);
      } else {
        // the wet pavement, with the shop's light in it
        r = 16;
        g = 16;
        b = 18;
        if (x >= 2 && x <= 23) {
          r += 24;
          g += 30;
          b += 32;
        } else if (x >= 28 && x <= 35) {
          r += (lobL * 40) >> 8;
          g += (lobL * 30) >> 8;
          b += (lobL * 18) >> 8;
        }
        if (y == 127) {
          r >>= 1;
          g >>= 1;
          b >>= 1;
        }
      }
      PFCanvas::setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
  PFCanvas::present();
}

}  // namespace PrimeTime
