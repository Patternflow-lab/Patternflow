// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Sailing Stones
// Author:  patternflow-lab
// Lineage: original, pattern round 640; the sliding rocks of Racetrack Playa moved by wind-driven ice panels (Norris et al., 2014)
// Twin:    incoming/pattern-study/patterns/sailing-stones.js (the JavaScript is the source of truth)
// Round:   640
//
// The device's copy of Sailing Stones, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a Bhaskara sine and a smooth step
// and takes 80 KB from the heap in one piece: the frame, and for each LED the
// mud's height, the clay's plate, the low and high ground, the ice cover and
// three values kept between frames (the sun on its slope, the clay's tone and
// that tone seen through water). Those three are worked out again round a stone
// that ploughs, and everywhere when a flood softens the mud or the sun turns.
// The first update() lays the clay (each LED against 96 plate seeds, once) and
// runs four floods before the panel opens. A tick moves the weather and, while
// the ice moves, every panel and every stone on one; a stone ploughs its round
// groove each time it has gone half an LED. A frame stamps each panel's 2x2
// cells again only when a panel has moved a whole LED, builds the light tables
// again only when the sun's colour changes, then for each LED reads its kept
// slope and tone, one cloud value walked along the row and the ground's height
// for water and ice; the rain's rings and the stones are drawn last. No libm
// call runs after setup().

#pragma once
#include <Arduino.h>
#include <string.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace SailingStones {
const char* NAME = "Sailing Stones";
const char* const KNOB_LABELS[4] = {"Floe", "Stones", "Veer", "Mud"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t CW = 32, CH = 64, NC = CW * CH;  // the ice is cut on cells of 2 by 2 LEDs
constexpr int32_t NP = 24;       // panel slots
constexpr int32_t NST = 48;      // stone slots
constexpr int32_t NSEED = 96;    // the cracked plates of the dry clay
constexpr int32_t DRY = 0, WET = 1, FREEZE = 2, BREAK = 3, DRIFT = 4, MELT = 5;
constexpr int32_t PEAK = 12;     // the wind's top speed on the ice, Q8 LEDs a tick
static const int32_t COUNT[5] = {10, 16, 24, 34, 48};
// stone tones: dark dolomite, a rust-red one, a grey one, a near-black one
static const int32_t STONE[4][3] = {{92, 74, 60}, {124, 66, 46}, {96, 96, 98}, {58, 52, 50}};

static int16_t SIN[4096];
static int16_t SMOOTH[256];
static bool tablesBuilt = false;
static uint8_t* MEM = nullptr;
static uint8_t* F = nullptr;    // the frame
static int8_t* HG = nullptr;    // the mud: grooves below 0, their banks above
static uint8_t* CRK = nullptr;  // the dry clay's plates: tone, and 128 on a crack
static uint8_t* NZ = nullptr;   // low ground and high ground
static uint8_t* COV = nullptr;  // which panel covers each LED this frame
static int8_t* SH8 = nullptr;   // the sun on each LED's slope, kept until the mud or the sun moves
static uint8_t* TN = nullptr;   // the clay's tone at each LED, kept until the mud moves
static uint8_t* TWc = nullptr;  // and seen through water

static uint32_t rs = 1;
static int32_t init = 0, acc = 0, tk = 0;
static int32_t ph = DRY, pt = 0, plen = 0;  // the phase, its tick and its length
static int32_t w1 = 0, w2 = 0, w3 = 0;      // the weather's slow phases
static int32_t cx = 0, cy = 0;              // how far the cloud shadows have blown, Q8 LEDs
static int32_t wl = 0, il = 0, cr = 0;      // water, ice and crack levels, 0 to 256
static int32_t wa0 = 0, wa = 0, v1 = 0, v2 = 0, ws = 0, wsh = 0, wjump = 0;  // the wind on the ice
static int32_t great = 0, events = 0;
static int32_t wmax = 300;          // how high this flood comes
static int32_t tx = 0, ty = 0;      // how the wind tilts this flood's water, per LED across and down
static int32_t storm = 70;          // how much cloud the storm brings
static int32_t TXT[64];             // the tilt along a row
static uint8_t SHD[256];            // cloud value to shade
static int32_t shdCC = -9999;
static int32_t np = 0;
static int32_t PX[NP], PY[NP];              // how far each panel has gone, Q8 LEDs
static int32_t PS[NP], PO[NP], PA[NP];      // speed, heading and area
static int32_t IX[NP], IY[NP], PT[NP];
static int32_t CIX[NP], CIY[NP], covMode = -1, covEvents = -1, covNp = -1;  // where the cover was last stamped
static int16_t LR[488], LG[488], LB[488], LRW[488], LGW[488], LBW[488], WSR[86], WSG[86], WSB[86];
static int32_t SX[NST], SY[NST], SR[NST], ST[NST];
static int32_t QX[NST], QY[NST];            // where each stone last ploughed, Q8 before wrapping
static int32_t BX[NST], BY[NST], SP[NST];
static uint8_t LAB[NC];                     // which panel each cell of ice went to
static uint8_t EDG[NC];                     // 1 where the cell to its right went to another panel, 2 where the cell below did
static int32_t LAT[6 * 10], CL[6];          // the cloud lattice and one row of it
static int32_t SDX[NSEED], SDY[NSEED];      // the clay's plate seeds
static uint8_t L1[8 * 16], L2[16 * 32];     // the ground's two lattices
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;

float floeK = 0.0f, stonesK = 2.0f, veerK = 0.0f, mudK = 0.06f;  // where the Lab opens them

static inline int32_t sn(int32_t a) { return SIN[a & 4095]; }
static inline int32_t cs(int32_t a) { return SIN[(a + 1024) & 4095]; }
static inline uint32_t ihash(uint32_t x) {
  x = (x ^ (x >> 16)) * 0x45d9f3bu;
  x = (x ^ (x >> 16)) * 0x45d9f3bu;
  return x ^ (x >> 16);
}
static int32_t isqrt(int32_t n) {
  int32_t r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else
      r >>= 1;
    b >>= 2;
  }
  return r;
}
static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}

static void tables() {
  if (tablesBuilt) return;
  for (int32_t a = 0; a < 4096; a++) {
    const int32_t p = a & 2047, q = p * (2048 - p);
    const int32_t v = (int32_t)(((int64_t)16 * q * 16384) / (20971520 - 4 * q));
    SIN[a] = (int16_t)(a < 2048 ? v : -v);
  }
  for (int32_t t = 0; t < 256; t++) SMOOTH[t] = (int16_t)((t * t * (768 - 2 * t)) >> 16);
  if (!MEM) MEM = (uint8_t*)PFMem::alloc(N * 3 + N * 7);
  if (!MEM) return;
  F = MEM;
  HG = (int8_t*)(MEM + N * 3);
  CRK = MEM + N * 4;
  NZ = MEM + N * 5;
  COV = MEM + N * 6;
  SH8 = (int8_t*)(MEM + N * 7);
  TN = MEM + N * 8;
  TWc = MEM + N * 9;
  memset(HG, 0, N);
  tablesBuilt = true;
}

static int32_t shLX = 0, shLY = 0, lutR = -1, lutG = -1, lutB = -1;
static bool shAll = true;
static inline void slopeAt(int32_t p) {
  const int32_t x = p & (W - 1), row = p - x;
  const int32_t hp = HG[p];
  int32_t sh = -((((HG[row + ((x + 1) & (W - 1))] - hp) * 2) * shLX + ((HG[(p + W) & (N - 1)] - hp) * 2) * shLY) >> 12);
  SH8[p] = (int8_t)(sh < -115 ? -115 : sh > 115 ? 115 : sh);
  const int32_t cv = CRK[p];
  TN[p] = (uint8_t)(216 + (cv & 31) - ((cv & 128) >> 3) + (hp < 0 ? hp : 0));
  // seen through water the plates blur together, and the grooves hold more water and go dark
  const int32_t tw = 216 + ((cv & 31) >> 2) + (hp < 0 ? hp * 4 : 0);
  TWc[p] = (uint8_t)(tw < 0 ? 0 : tw);
}
static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}
static inline int32_t rndi(int32_t k) { return (int32_t)(((rnd() >> 16) * (uint32_t)k) >> 16); }

static inline int32_t count() { return COUNT[(k2 + 128) >> 8]; }
// the softness of the mud, 0 firm to 256 soft, already fairly soft where the knob opens
static inline int32_t soft() {
  const int32_t f = 256 - ((k4 + 256) >> 1);
  return 256 - ((f * f) >> 8);
}

// value noise on a wrapping lattice of cw by ch cells of 2^sh LEDs
static int32_t vnoise(const uint8_t* L, int32_t cw, int32_t ch, int32_t x, int32_t y, int32_t sh) {
  const int32_t m = (1 << sh) - 1;
  const int32_t ix = x >> sh, iy = y >> sh;
  const int32_t fx = SMOOTH[((x & m) << 8) >> sh], fy = SMOOTH[((y & m) << 8) >> sh];
  const int32_t i0 = iy * cw, i1 = ((iy + 1) % ch) * cw, j1 = (ix + 1) % cw;
  const int32_t a = L[i0 + ix] + (((L[i0 + j1] - L[i0 + ix]) * fx) >> 8);
  const int32_t b = L[i1 + ix] + (((L[i1 + j1] - L[i1 + ix]) * fx) >> 8);
  return a + (((b - a) * fy) >> 8);
}

// the ground: plates of dry clay split by cracks, and a smooth map of low and high ground
static void ground() {
  for (int32_t i = 0; i < NSEED; i++) {
    SDX[i] = rndi(W << 4);
    SDY[i] = rndi(H << 4);
  }
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      int32_t d1 = 1 << 30, d2 = 1 << 30, b = 0;
      const int32_t px = (x << 4) + 8, py = (y << 4) + 8;
      for (int32_t i = 0; i < NSEED; i++) {
        int32_t dx = px - SDX[i], dy = py - SDY[i];
        if (dx < 0) dx = -dx;
        if (dy < 0) dy = -dy;
        if (dx > W << 3) dx = (W << 4) - dx;
        if (dy > H << 3) dy = (H << 4) - dy;
        const int32_t d = dx * dx + dy * dy;
        if (d < d1) {
          d2 = d1;
          d1 = d;
          b = i;
        } else if (d < d2)
          d2 = d;
      }
      // the gap between the nearest two, in sixteenths of an LED, against their sum
      const int32_t g = (d2 - d1) / (isqrt(d1) + isqrt(d2) + 1);
      CRK[y * W + x] = (uint8_t)((ihash((uint32_t)(b * 7919 + 17)) >> 27) + (g < 12 ? 128 : 0));
    }
  // low and high ground: two octaves of value noise that wrap round the panel
  for (int32_t i = 0; i < 8 * 16; i++) L1[i] = (uint8_t)rndi(256);
  for (int32_t i = 0; i < 16 * 32; i++) L2[i] = (uint8_t)rndi(256);
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t a = vnoise(L1, 8, 16, x, y, 3), b = vnoise(L2, 16, 32, x, y, 2);
      NZ[y * W + x] = (uint8_t)((a * 3 + b) >> 2);
    }
}

static void stones() {
  for (int32_t i = 0; i < NST; i++) {
    SX[i] = rndi(W << 8);
    SY[i] = rndi(H << 8);
    // most stones are small, a few are boulders
    const int32_t a = rndi(440);
    SR[i] = 400 + ((a * rndi(256)) >> 8);
    ST[i] = rndi(4);
    SP[i] = 255;
  }
}

static void weather() {
  w1 = (w1 + 9973) & 0x0fffffff;
  w2 = (w2 + 31337) & 0x0fffffff;
  w3 = (w3 + 57041) & 0x0fffffff;
  // the cloud shadows drift with the wind on the ice, and slowly otherwise
  const int32_t a = ph == DRIFT ? wa : 2900 + (sn(w1 >> 16) >> 5);
  const int32_t v = ph == DRIFT ? 14 + ws : 10;
  cx += (cs(a) * v) >> 14;
  cy += (sn(a) * v) >> 14;
}

// the ice breaks: seeds spread over the wrapping bed, and every cell goes to the nearest
static void breakIce() {
  const int32_t t = (256 - k1) >> 1;  // 0 at Floe 1, 256 at -1
  int32_t n = 2 + ((t * t * 18) >> 16);
  if (great) n = 1 + rndi(2);
  np = n;
  int32_t qx[NP], qy[NP], qw[NP];
  for (int32_t k = 0; k < n; k++) {
    qx[k] = rndi(CW << 4);
    qy[k] = rndi(CH << 4);
    qw[k] = rndi(1200);
    PA[k] = 0;
    PX[k] = 0;
    PY[k] = 0;
    // one sheet goes with the wind; small floes each go a little their own way
    PS[k] = n == 1 ? 256 : 216 + rndi(80);
    PO[k] = n == 1 ? 0 : rndi(240) - 120;
  }
  const uint32_t seed = rnd();
  for (int32_t ccy = 0; ccy < CH; ccy++)
    for (int32_t ccx = 0; ccx < CW; ccx++) {
      const int32_t c = ccy * CW + ccx;
      const int32_t px = (ccx << 4) + 8, py = (ccy << 4) + 8;
      const int32_t jit = (int32_t)(ihash((uint32_t)c ^ seed) >> 25) * 6;
      int32_t best = 1 << 30, b = 0;
      for (int32_t k = 0; k < n; k++) {
        int32_t dx = px - qx[k], dy = py - qy[k];
        if (dx < 0) dx = -dx;
        if (dy < 0) dy = -dy;
        if (dx > CW << 3) dx = (CW << 4) - dx;
        if (dy > CH << 3) dy = (CH << 4) - dy;
        const int32_t d = dx * dx + dy * dy - qw[k] + jit;
        if (d < best) {
          best = d;
          b = k;
        }
      }
      LAB[c] = (uint8_t)b;
      PA[b]++;
    }
  for (int32_t c = 0; c < NC; c++) {
    const int32_t ccx = c & (CW - 1), ccy = c >> 5, k = LAB[c];
    EDG[c] = (uint8_t)((LAB[ccy * CW + ((ccx + 1) & (CW - 1))] != k ? 1 : 0) | (LAB[((ccy + 1) & (CH - 1)) * CW + ccx] != k ? 2 : 0));
  }
  // each stone joins the panel over it if the panel is big enough to shove it
  for (int32_t i = 0; i < NST; i++) {
    const int32_t c = (SY[i] >> 9) * CW + (SX[i] >> 9);
    const int32_t k = LAB[c];
    const int32_t m = (SR[i] >> 4) * (SR[i] >> 4);
    // a stone on ground the flood did not reach stays where it is
    const int32_t sx = SX[i] >> 8, sy = SY[i] >> 8;
    const bool dry = NZ[sy * W + sx] + (((sx - 32) * tx + (sy - 64) * ty) >> 5) + 8 >= wmax;
    SP[i] = (!dry && (great || PA[k] * 12 >= m)) ? k : 255;
    BX[i] = SX[i];
    BY[i] = SY[i];
    QX[i] = SX[i];
    QY[i] = SY[i];
  }
}

// the flood softens the grooves; firm clay loses them faster
static void soften() {
  shAll = true;
  for (int32_t p = 0; p < N; p++) {
    const int32_t h = HG[p];
    if (h > 0)
      HG[p] = (int8_t)(h - 1);
    else if (h < 0)
      HG[p] = (int8_t)(h + 1);
  }
}

// a stone ploughs: a round groove under it and a bank pushed up round its rim
static void plough(int32_t i) {
  const int32_t r = SR[i];
  const int32_t so = soft();
  const int32_t dep = ((24 + (r >> 4)) * (64 + so)) >> 8;  // up to about 70
  const int32_t rim = dep >> 2;
  const int32_t re = r + 300;
  const int32_t x0 = (SX[i] - re) >> 8, x1 = (SX[i] + re) >> 8;
  const int32_t y0 = (SY[i] - re) >> 8, y1 = (SY[i] + re) >> 8;
  const int32_t r2 = (r >> 4) * (r >> 4), e2 = (re >> 4) * (re >> 4);
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy = ((y << 8) + 128 - SY[i]) >> 4;
    const int32_t row = (y & (H - 1)) * W;
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t dx = ((x << 8) + 128 - SX[i]) >> 4;
      const int32_t d2 = dx * dx + dy * dy;
      if (d2 >= e2) continue;
      const int32_t p = row + (x & (W - 1));
      if (d2 < r2) {
        const int32_t g = -dep + (dep * d2) / (r2 << 1);
        if (g < HG[p]) HG[p] = (int8_t)g;
      } else if (HG[p] > -6 && HG[p] < rim)
        HG[p] = (int8_t)(HG[p] + ((rim - HG[p] + 3) >> 2));
    }
  }
  if (shAll) return;
  for (int32_t y = y0 - 1; y <= y1; y++) {
    const int32_t row = (y & (H - 1)) * W;
    for (int32_t x = x0 - 1; x <= x1; x++) slopeAt(row + (x & (W - 1)));
  }
}

static void startPhase(int32_t p) {
  ph = p;
  pt = 0;
  if (p == DRY)
    plen = 600 + rndi(600);
  else if (p == WET) {
    plen = 300;
    events++;
    // one flood in five freezes into great sheets, but none of the four the bed holds when the panel opens
    great = (rndi(5) == 0 && events > 4) ? 1 : 0;
    // the first floods and the great ones cover the whole bed; the rest only the low ground,
    // each to its own depth, and the high ground stays dry as islands
    const int32_t fl = rndi(256);
    wmax = (events < 5 || great) ? 340 : 130 + ((fl * 140) >> 8);
    // the wind piles the water up at one end of the bed, a different end each flood
    tx = rndi(49) - 24;
    ty = rndi(49) - 24;
    storm = 20 + rndi(120);
  } else if (p == FREEZE)
    plen = 180;
  else if (p == BREAK) {
    plen = 90;
    breakIce();
  } else if (p == DRIFT) {
    plen = 720 + rndi(420);
    wa0 = rndi(4096);
    v1 = rndi(4096);
    v2 = rndi(4096);
    wsh = 120 + rndi(plen - 240);
    const int32_t sg = rndi(2) ? 1 : -1;
    wjump = sg * (500 + rndi(600));
  } else
    plen = 420;
}

static void tick() {
  weather();
  pt++;
  if (ph == DRY) {
    wl = 0;
    il = 0;
    cr = 0;
    if (pt >= plen) startPhase(WET);
  } else if (ph == WET) {
    wl = (pt * wmax) / plen;
    // firm clay goes soft and smooth under the water; soft mud keeps its shape
    const int32_t so = soft();
    const int32_t step = 3 + ((so * so * so) >> 19);
    if (pt % step == 0) soften();
    if (pt >= plen) startPhase(FREEZE);
  } else if (ph == FREEZE) {
    il = (pt * 256) / plen;
    if (pt >= plen) startPhase(BREAK);
  } else if (ph == BREAK) {
    cr = (pt * 256) / plen;
    if (pt >= plen) startPhase(DRIFT);
  } else if (ph == DRIFT) {
    // the wind rises and falls, and swings as Veer allows
    const int32_t veer = (k3 + 256) >> 1;
    v1 = (v1 + 9) & 4095;
    v2 = (v2 + 23) & 4095;
    if (pt == wsh && veer > 128) wa0 += (wjump * (veer - 128)) >> 7;
    wa = wa0 + ((veer * ((sn(v1) * 700 + sn(v2) * 260) >> 14)) >> 8);
    ws = (PEAK * sn((pt * 2048) / plen)) >> 14;
    for (int32_t k = 0; k < np; k++) {
      const int32_t a = wa + PO[k], v = (ws * PS[k]) >> 8;
      PX[k] += (cs(a) * v) >> 14;
      PY[k] += (sn(a) * v) >> 14;
    }
    const int32_t n = count();
    for (int32_t i = 0; i < n; i++) {
      const int32_t k = SP[i];
      if (k == 255) continue;
      const int32_t ux = BX[i] + PX[k], uy = BY[i] + PY[k];
      SX[i] = ux & ((W << 8) - 1);
      SY[i] = uy & ((H << 8) - 1);
      // it ploughs each time it has gone half an LED
      const int32_t ex = ux - QX[i], ey = uy - QY[i];
      if (ex > 127 || ex < -127 || ey > 127 || ey < -127) {
        QX[i] = ux;
        QY[i] = uy;
        plough(i);
      }
    }
    if (pt >= plen) startPhase(MELT);
  } else {
    // the ice melts, then the water dries off the high ground first
    const int32_t h = plen >> 1;
    if (pt < h)
      il = 256 - (pt * 256) / h;
    else {
      il = 0;
      wl = wmax - ((pt - h) * wmax) / (plen - h);
    }
    if (pt >= plen) {
      for (int32_t i = 0; i < NST; i++) SP[i] = 255;
      np = 0;
      startPhase(DRY);
    }
  }
  tk++;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &floeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &stonesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &veerK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &mudK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt) return;
  k1 = knob256(floeK, -256, 256);
  k2 = knob256(stonesK, 0, 1024);
  k3 = knob256(veerK, -256, 256);
  k4 = knob256(mudK, -256, 256);
  if (!init) {
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    w1 = rndi(4096) << 16;
    w2 = rndi(4096) << 16;
    w3 = rndi(4096) << 16;
    ground();
    stones();
    init = 1;
    // the bed already carries the grooves of four floods, and the panel opens on it dry,
    // halfway to the next flood, each stone at the head of its trail
    startPhase(DRY);
    plen = 1;
    while (events < 4 || ph != DRY || pt * 2 < plen) tick();
  }
  int32_t us = PFMath::ifloor(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

static void ring(int32_t rcx, int32_t rcy, int32_t R, int32_t fade) {
  int32_t x0 = (rcx - R - 128) >> 8, x1 = (rcx + R + 128) >> 8, y0 = (rcy - R - 128) >> 8, y1 = (rcy + R + 128) >> 8;
  if (x0 < 0) x0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  const int32_t lo = ((R - 128) >> 4) * ((R - 128) >> 4), hi = ((R + 128) >> 4) * ((R + 128) >> 4);
  const int32_t add = fade * 5;
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy = ((y << 8) + 128 - rcy) >> 4;
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t dx = ((x << 8) + 128 - rcx) >> 4;
      const int32_t d2 = dx * dx + dy * dy;
      if ((R > 128 && d2 < lo) || d2 >= hi) continue;
      uint8_t* q = F + (y * W + x) * 3;
      const int32_t r = q[0] + add, g = q[1] + add, b = q[2] + add;
      q[0] = (uint8_t)(r > 255 ? 255 : r);
      q[1] = (uint8_t)(g > 255 ? 255 : g);
      q[2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
}

static void disc(int32_t ccx, int32_t ccy, int32_t R, int32_t tone, int32_t LX, int32_t LY, int32_t lit) {
  const int32_t x0 = (ccx - R) >> 8, x1 = (ccx + R) >> 8, y0 = (ccy - R) >> 8, y1 = (ccy + R) >> 8;
  const int32_t r2 = (R >> 4) * (R >> 4);
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy = ((y << 8) + 128 - ccy) >> 4;
    const int32_t row = (y & (H - 1)) * W;
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t dx = ((x << 8) + 128 - ccx) >> 4;
      const int32_t d2 = dx * dx + dy * dy;
      if (d2 >= r2) continue;
      const int32_t o = (row + (x & (W - 1))) * 3;
      if (!lit) {
        F[o] = (uint8_t)((F[o] * 150) >> 8);
        F[o + 1] = (uint8_t)((F[o + 1] * 154) >> 8);
        F[o + 2] = (uint8_t)((F[o + 2] * 168) >> 8);
        continue;
      }
      // a dome lit from the sun's side
      int32_t l = 100 + ((((dx * LX + dy * LY) >> 6) / (R >> 4)) * 14) / 4;
      l = l < 24 ? 24 : l > 480 ? 480 : l;
      const int32_t* c = STONE[tone];
      const int32_t q0 = (c[0] * l) >> 8, q1 = (c[1] * l) >> 8, q2 = (c[2] * l) >> 8;
      F[o] = (uint8_t)(q0 > 255 ? 255 : q0);
      F[o + 1] = (uint8_t)(q1 > 255 ? 255 : q1);
      F[o + 2] = (uint8_t)(q2 > 255 ? 255 : q2);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!tablesBuilt || !init) {
    for (int32_t p = 0; p < N; p++) PFCanvas::setPixel(p & 63, p >> 6, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  // the sun, low and wandering round the sky; its colour drifts from pale to gold to rose
  const int32_t az = (2560 + ((700 * sn(w1 >> 16) + 360 * sn((w2 >> 16) + 700)) >> 14)) & ~15;
  const int32_t LX = cs(az), LY = sn(az);
  const int32_t gold = (sn(w2 >> 16) + 16384) >> 7;          // 0 to 256
  const int32_t rose = (sn((w3 >> 16) + 1500) + 16384) >> 8;  // 0 to 128
  const int32_t SRc = 250 + ((5 * gold) >> 8);
  const int32_t SGc = 230 - ((70 * gold + 40 * rose) >> 8);
  const int32_t SBc = 205 - ((130 * gold - 10 * rose) >> 8);
  // storms darken the sky over the flood
  int32_t cc = 150 + ((80 * sn(w3 >> 16)) >> 14);
  if (ph == WET || ph == FREEZE) cc -= storm;
  // the cloud lattice for this frame, 16 LEDs a cell
  const int32_t lx0 = cx >> 12, ly0 = cy >> 12;
  for (int32_t r = 0; r < 10; r++)
    for (int32_t c = 0; c < 6; c++)
      LAT[r * 6 + c] = (int32_t)(ihash((uint32_t)((lx0 + c) & 0xffff) * 7349u + (uint32_t)((ly0 + r) & 0xffff) * 104729u + 5u) >> 24);
  const int32_t fxc = (cx >> 4) & 255;
  // the ice this frame: each panel's cells moved by its offset
  const bool ice = il > 0;
  if (ice && ph >= BREAK && ph <= MELT && np > 0) {
    bool moved = covMode != 2 || covEvents != events || covNp != np;
    for (int32_t k = 0; k < np; k++) {
      IX[k] = (PX[k] + 128) >> 8;
      IY[k] = (PY[k] + 128) >> 8;
      if (IX[k] != CIX[k] || IY[k] != CIY[k]) moved = true;
    }
    // the cover is stamped again only when a panel has moved a whole LED
    if (moved) {
      covMode = 2;
      covEvents = events;
      covNp = np;
      memset(COV, 255, N);
      for (int32_t k = 0; k < np; k++) {
        CIX[k] = IX[k];
        CIY[k] = IY[k];
      }
      for (int32_t c = 0; c < NC; c++) {
        const int32_t k = LAB[c];
        const int32_t x = ((c & (CW - 1)) * 2 + IX[k]) & (W - 1);
        const int32_t y = ((c >> 5) * 2 + IY[k]) & (H - 1);
        const int32_t y2 = (y + 1) & (H - 1), x2 = (x + 1) & (W - 1);
        // the LEDs along a broken edge carry 64 beside their panel
        const int32_t e = EDG[c];
        COV[y * W + x] = (uint8_t)k;
        COV[y * W + x2] = (uint8_t)(e & 1 ? k | 64 : k);
        COV[y2 * W + x] = (uint8_t)(e & 2 ? k | 64 : k);
        COV[y2 * W + x2] = (uint8_t)(e ? k | 64 : k);
      }
    }
  } else if (covMode != (ice ? 0 : 1)) {
    covMode = ice ? 0 : 1;
    memset(COV, ice ? 0 : 255, N);
  }
  const int32_t crack = ph == BREAK ? cr : ph >= DRIFT ? 256 : 0;
  // the sun on the slopes is kept from frame to frame; the sun turns in steps of 16 to the turn
  if (shAll || LX != shLX || LY != shLY) {
    shLX = LX;
    shLY = LY;
    shAll = false;
    for (int32_t p = 0; p < N; p++) slopeAt(p);
  }
  for (int32_t x = 0; x < W; x++) TXT[x] = ((x - 32) * tx) >> 5;
  // how far each cloud value dims the sun, built again when the cloud cover moves
  if (cc != shdCC) {
    shdCC = cc;
    for (int32_t v = 0; v < 256; v++) {
      const int32_t sd = v - cc;
      SHD[v] = (uint8_t)(sd < 0 ? 0 : sd > 85 ? 85 : sd);
    }
  }
  // new ice is milky with rime; the sun clears it once the ice is moving
  const int32_t rime = (ph == FREEZE || ph == BREAK) ? 56 : (ph == DRIFT && pt < 448) ? 56 - (pt >> 3) : 0;
  for (int32_t k = 0; k < NP; k++) {
    const int32_t v = ((int32_t)(ihash((uint32_t)(k * 977 + events)) >> 26) - 16) * 2 + (il >> 4) + rime;
    PT[k] = v < -18 ? -18 : v;  // never darker than the water under it, so no LED goes below zero
  }
  // the light on dry clay and on water for each brightness, built again when the sun's colour moves
  if (SRc != lutR || SGc != lutG || SBc != lutB) {
    lutR = SRc;
    lutG = SGc;
    lutB = SBc;
    for (int32_t v = 0; v < 488; v++) {
      LR[v] = (int16_t)((232 * (((SRc * v) >> 9) + 58)) >> 8);
      LG[v] = (int16_t)((204 * (((SGc * v) >> 9) + 66)) >> 8);
      LB[v] = (int16_t)((172 * (((SBc * v) >> 9) + 92)) >> 8);
      LRW[v] = (int16_t)((LR[v] * 112) >> 8);
      LGW[v] = (int16_t)((LG[v] * 112) >> 8);
      LBW[v] = (int16_t)((LB[v] * 112) >> 8);
    }
    const int32_t WR = 8 + (SRc >> 4), WG = 20 + (SGc >> 4), WB = 44 + (SBc >> 4);
    for (int32_t v = 0; v < 86; v++) {
      WSR[v] = (int16_t)((((WR * (256 - v * 2)) >> 8) * 19) >> 4);
      WSG[v] = (int16_t)((((WG * (256 - v * 2)) >> 8) * 19) >> 4);
      WSB[v] = (int16_t)((((WB * (256 - v * 2)) >> 8) * 19) >> 4);
    }
  }
  for (int32_t y = 0; y < H; y++) {
    // the cloud lattice column values at this row, then a straight walk along it
    const int32_t Y = (y << 8) + cy;
    const int32_t ry = (Y >> 12) - ly0, fy = SMOOTH[(Y >> 4) & 255];
    for (int32_t c = 0; c < 6; c++) {
      const int32_t a = LAT[ry * 6 + c], b = LAT[(ry + 1) * 6 + c];
      CL[c] = a + (((b - a) * fy) >> 8);
    }
    int32_t fx = fxc, j = 0, va = CL[0], ve = CL[1] - va;
    // the cloud along the row in 1/256ths, stepped rather than multiplied: the same values
    int32_t cq = (va << 8) + ve * fx;
    const int32_t row = y * W, tyl = ((y - 64) * ty) >> 5;
    for (int32_t x = 0; x < W; x++) {
      const int32_t p = row + x;
      const int32_t shade = SHD[cq >> 8];
      fx += 16;
      cq += ve << 4;
      if (fx >= 256) {
        fx -= 256;
        j++;
        va = CL[j];
        ve = CL[j + 1] - va;
        cq = (va << 8) + ve * fx;
      }
      // light: the sun on the slopes of the mud, dimmed under cloud
      const int32_t sh = SH8[p] * 2;
      const int32_t sun = ((256 + sh) * (256 - shade * 2)) >> 8;
      const int32_t lo = NZ[p] + (TXT[x] + tyl), wd = wl - lo;
      int32_t r, g, b;
      if (wd > 32) {
        // water lies on the low ground first; it is dark mud with the sky in it, darker where it is deeper
        const int32_t tw = TWc[p];
        r = (tw * (LRW[sun] + WSR[shade])) >> 8;
        g = (tw * (LGW[sun] + WSG[shade])) >> 8;
        b = (tw * (LBW[sun] + WSB[shade])) >> 8;
      } else {
        // the clay: plates of slightly different tone, darker in the cracks and the grooves
        const int32_t tone = TN[p];
        r = (tone * LR[sun]) >> 8;
        g = (tone * LG[sun]) >> 8;
        b = (tone * LB[sun]) >> 8;
        if (wd > 0) {
          const int32_t dep = wd << 3, tw = TWc[p];
          r += ((((tw * (LRW[sun] + WSR[shade])) >> 8) - r) * dep) >> 8;
          g += ((((tw * (LGW[sun] + WSG[shade])) >> 8) - g) * dep) >> 8;
          b += ((((tw * (LBW[sun] + WSB[shade])) >> 8) - b) * dep) >> 8;
        }
      }
      // ice: a pale skin over the water, thickest on the low ground, cracked into panels
      const int32_t k = COV[p];
      if (ice && k != 255 && wd > 0 && 255 - lo < il + 40) {
        // each panel lies at its own slight tilt, so each throws back its own share of the sky
        const int32_t sp = PT[k & 63] + (lo & 3) * 4;
        r += (18 + sp) >> 1;
        g += (28 + sp) >> 1;
        b += (40 + sp) >> 1;
        // a broken edge catches the light; open water shows dark beside it
        if (crack > 0 && (k & 64) && (int32_t)(NZ[p] ^ 0x5a) < crack) {
          r += (200 - r) >> 1;
          g += (224 - g) >> 1;
          b += (236 - b) >> 1;
        }
      } else if (ice && k == 255 && wd > 0) {
        r = (r * 150) >> 8;
        g = (g * 160) >> 8;
        b = (b * 176) >> 8;
      }
      const int32_t o = p * 3;
      F[o] = (uint8_t)(r > 255 ? 255 : r);
      F[o + 1] = (uint8_t)(g > 255 ? 255 : g);
      F[o + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
  // rain on the flood: each tick three drops, each a ring that widens for a quarter second
  // where it lands on water; on the dry islands it leaves nothing
  if (ph == WET) {
    for (int32_t a = 0; a < 16 && a < pt; a++) {
      const int32_t fade = 16 - a;
      for (int32_t j = 0; j < 3; j++) {
        const uint32_t hv = ihash((uint32_t)((pt - a) * 3 + j + events * 7919));
        const int32_t rcx = (int32_t)((hv & 0x3fffu) % (uint32_t)(W << 8)), rcy = (int32_t)((hv >> 14) % (uint32_t)(H << 8));
        const int32_t px = rcx >> 8, py = rcy >> 8;
        const int32_t lo = NZ[py * W + px] + ((((px - 32) * tx) >> 5) + (((py - 64) * ty) >> 5));
        if (lo < wl) ring(rcx, rcy, a * 40 + 40, fade);
      }
    }
  }
  // the stones last: a long shadow away from the low sun, then the stone lit from it
  const int32_t n = count();
  for (int32_t i = 0; i < n; i++) {
    const int32_t R = SR[i];
    const int32_t ox = SX[i] - ((LX * R) >> 14), oy = SY[i] - ((LY * R) >> 14);
    disc(ox, oy, R, 0, 0, 0, 0);
    disc(ox - ((LX * R) >> 14), oy - ((LY * R) >> 14), R, 0, 0, 0, 0);
  }
  for (int32_t i = 0; i < n; i++) disc(SX[i], SY[i], SR[i], ST[i], LX, LY, 1);
  for (int32_t p = 0; p < N; p++) {
    const int32_t o = p * 3;
    PFCanvas::setPixel(p & 63, p >> 6, F[o], F[o + 1], F[o + 2]);
  }
  PFCanvas::present();
}

void setup() { tables(); }
}  // namespace SailingStones
