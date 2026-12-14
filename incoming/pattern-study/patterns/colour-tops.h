// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Colour Tops
// Author:  patternflow-lab
// Lineage: James Clerk Maxwell's colour top (1855), whose spinning discs mix their painted sectors in the eye; the sleeping, wobbling and falling of a spinning top; original code, pattern round 482.
// Twin:    incoming/pattern-study/patterns/colour-tops.js (the JavaScript is the source of truth)
//
// The device's copy of Colour Tops, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step, 60 a second, moves at most seven tops and tries each pair for
// a touch. A frame copies the felt, darkens each top's shadow, and then for
// each LED a face covers turns the LED into the face's own polar coordinates
// through one 81 by 81 table and, in the painted rings, averages the paint
// over the arc the eye held with two piecewise linear sums and a multiply by
// the ring's reciprocal. setup() builds the tables and allocates the felt and
// the frame, 48 KB, once. No libm call runs, and nothing is allocated after
// setup(). work.ts puts the opening at about 7.5 ms on the board and seven
// tops at about 9.3 ms.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace ColourTops {
const char* NAME = "Colour Tops";
const char* const KNOB_LABELS[4] = {"Tops", "Spin", "Arms", "Linger"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int32_t W = FRAME_W;
constexpr int32_t H = FRAME_H;
constexpr int32_t TICK = 16667;  // microseconds a step, 60 a second
constexpr int32_t MAXT = 7;      // tops at most
constexpr int32_t S = 40;        // the polar table's half width
constexpr int32_t PW = 2 * S + 1;
constexpr int32_t EDGE = 200;    // the rim's radius in the polar table's radius units
constexpr int32_t HUB = 20;       // under the stem's knob
constexpr int32_t BAND = 188;    // where the lacquer band starts
constexpr int32_t NR = 16;       // painted rings
constexpr int32_t WC = 820;      // the critical spin, 65536ths of a turn a step
constexpr int32_t FALL = 7300;   // the lean a top falls at
constexpr int32_t REST = 10900;  // the lean a fallen top lies at
constexpr int32_t PRE = 300;     // steps run before the first frame
constexpr int32_t LX = -6881, LY = -8192, LZ = 12452;  // the lamp, Q14
constexpr int32_t HX = -3670, HY = -4358, HZ = 15352;  // the half vector toward the eye
constexpr int32_t NPAL = 8;

float topsK = 0.0f, spinK = 2.0f, armsK = 0.0f, lingerK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int16_t ATN[257];
static uint8_t POLR[PW * PW];
static uint8_t POLA[PW * PW];
static uint8_t RING[256];
static int32_t SPOT[65];

// paints: a strong colour, a light one and a dark one for the face, the lacquer band and the stem's knob
static const int32_t PAL[NPAL][15] = {
    {196, 40, 32, 246, 234, 204, 24, 22, 28, 232, 176, 48, 196, 150, 72},
    {30, 64, 180, 250, 226, 70, 14, 18, 44, 200, 40, 40, 210, 170, 90},
    {24, 130, 76, 240, 240, 232, 66, 12, 20, 238, 220, 180, 200, 160, 80},
    {180, 30, 110, 250, 222, 232, 38, 14, 58, 30, 150, 150, 190, 140, 70},
    {220, 110, 20, 250, 232, 160, 50, 26, 14, 36, 70, 180, 150, 110, 60},
    {200, 32, 32, 244, 242, 236, 20, 20, 24, 236, 226, 200, 210, 170, 90},
    {24, 150, 160, 224, 246, 240, 12, 36, 52, 240, 120, 40, 200, 160, 80},
    {104, 50, 176, 228, 216, 250, 28, 12, 38, 240, 236, 226, 196, 150, 72},
};
static const int32_t PERM[6] = {1, 0, 2, 2, 0, 1};  // the strong colour is always the middle run, so the light and the dark never share a ring's blend
static const int32_t RADII[8] = {0, 7168, 6144, 4864, 3840, 3712, 3456, 3200};
static const int32_t SLOTX[7][7] = {
    {32}, {30, 34}, {20, 44, 20}, {19, 45, 19, 45}, {16, 48, 16, 48, 16}, {15, 49, 15, 49, 15, 49}, {14, 50, 14, 50, 14, 50, 14},
};

static uint8_t* BG = nullptr;  // the felt under the lamp
static uint8_t* FB = nullptr;  // this frame

struct Top {
  int32_t mode, tm, wait;
  int32_t x, y, vx, vy, r8;
  int32_t w, ph, th, ps, hd, wf, nut, nph, al;
  int32_t pal, perm, flip, kx, twq, tsg, hard, k, tw;
  int32_t bA[NR], bB[NR];
};
static Top tops[MAXT];

static uint32_t seed = 1;
static bool inited = false;
static int32_t tacc = 0;
static int32_t nTops = 0;
static int32_t clackT = 0, clackX = 0, clackY = 0;
static int32_t w0 = 0;
static int32_t k1V = 0, k2V = 4096, k3V = 0, k4V = 245, k3Was = -99999;
static int32_t FC[9];
static int32_t INV[NR];
static int32_t SPN[NR];
static int32_t SHF[NR];

static bool ready() { return BG && FB; }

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
static inline int32_t sinA(int32_t a) { return SIN[(a >> 4) & 4095]; }
static inline int32_t cosA(int32_t a) { return SIN[((a >> 4) + 1024) & 4095]; }

static int32_t isqrt(int32_t n) {
  if (n <= 0) return 0;
  int32_t lo = 0;
  int32_t hi = 1;
  while (hi * hi <= n) hi *= 2;
  while (hi - lo > 1) {
    const int32_t m = (lo + hi) / 2;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

// the angle of (x, y) in 65536ths of a turn, counted from +x toward +y
static int32_t iatan2(int32_t y, int32_t x) {
  const int32_t ax = x < 0 ? -x : x;
  const int32_t ay = y < 0 ? -y : y;
  if (ax == 0 && ay == 0) return 0;
  int32_t a;
  if (ax >= ay) a = ATN[(ay * 256) / ax] << 4;
  else a = 16384 - (ATN[(ax * 256) / ay] << 4);
  if (x < 0) a = 32768 - a;
  if (y < 0) a = -a;
  return a & 65535;
}

// dark felt, lighter in the lamp's pool, with a faint nap
static void makeFelt() {
  for (int32_t y = 0; y < H; y++) {
    for (int32_t x = 0; x < W; x++) {
      const int32_t dx = x - 18;
      const int32_t dy = y - 34;
      const int32_t d = dx * dx + ((dy * dy * 3) >> 2);
      int32_t p = 256 - (d * 256) / 9000;
      if (p < 0) p = 0;
      p = (p * p) >> 8;
      const int32_t nap = (int32_t)((((uint32_t)(x * 73 + y * 151) * 2654435761u) >> 24) & 7u) - 3;
      const int32_t k = (y * W + x) * 3;
      BG[k] = (uint8_t)(12 + ((26 * p) >> 8) + nap);
      BG[k + 1] = (uint8_t)(30 + ((50 * p) >> 8) + nap);
      BG[k + 2] = (uint8_t)(38 + ((48 * p) >> 8) + nap);
    }
  }
}

void setup() {
  {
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
  }
  {
    int32_t k = 0;
    for (int32_t t = 0; t <= 256; t++) {
      while (k < 512 && SIN[k] * 256 < t * SIN[1024 - k]) k++;
      ATN[t] = (int16_t)k;
    }
  }
  for (int32_t v = -S; v <= S; v++) {
    for (int32_t u = -S; u <= S; u++) {
      const int32_t k = (v + S) * PW + (u + S);
      const int32_t d2 = u * u + v * v;
      const int32_t r = (isqrt(d2 * 100) + 1) >> 1;
      POLR[k] = (uint8_t)(r > 255 ? 255 : r);
      POLA[k] = (uint8_t)((iatan2(v, u) >> 8) & 255);
    }
  }
  for (int32_t r = 0; r < 256; r++) RING[r] = (uint8_t)(r < HUB ? 254 : r >= BAND ? 255 : ((r - HUB) * NR) / (BAND - HUB));
  for (int32_t i = 0; i <= 64; i++) {
    const int32_t t = 64 - i;
    SPOT[i] = (t * t * t) / 1024;
  }
  if (!BG) BG = (uint8_t*)PFMem::alloc(W * H * 3);
  if (!FB) FB = (uint8_t*)PFMem::alloc(W * H * 3);
  if (!ready()) return;
  makeFelt();
  inited = false;
  tacc = 0;
  nTops = 0;
}

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(topsK * 4096.0f)));
  k2V = imax(0, imin(8192, PFMath::ifloor(spinK * 2048.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(armsK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(lingerK * 4096.0f)));
}

static inline int32_t countOf() { return 1 + (((k1V + 4096) * 6 + 4096) >> 13); }
static inline int32_t handOf() { return 880 + (k2V * 2833) / 8192; }
static inline int32_t eyeOf() { return k4V < 0 ? 192 + ((k4V * 176) >> 12) : 192 + ((k4V * 832) >> 12); }

// the paint of one top: its arms, twist and the runs of its three colours in each ring
static void paint(Top& t) {
  const int32_t a = k3V;
  const int32_t kb = 1 + (((a + 4096) * 5) >> 13);
  t.k = kb == 1 ? 1 : kb + t.kx;
  const int32_t tw = a < 0 ? ((a + 4096) * 115) >> 12 : 115 + ((a * 278) >> 12);
  t.tw = ((tw * t.twq) >> 8) * t.tsg;
  for (int32_t r = 0; r < NR; r++) {
    const int32_t q = t.flip ? NR - 1 - r : r;
    const int32_t u = (q * 2 + 1) * 2048;
    int32_t hA = 32768;
    int32_t hB = 65536;
    if (q == 9 || q == 10) {
      hA = 0;
      hB = 0;
    }
    const int32_t pA = 40632 - ((u * 32768) >> 16);
    const int32_t pB = pA + 11796 + ((u * 20972) >> 16);
    const int32_t band = (q / 3) & 1;
    const int32_t dA = band ? 6554 : 55706;
    const int32_t dB = band ? 6554 : 65536;
    int32_t fA, fB;
    if (a < 0) {
      const int32_t m = a + 4096;
      fA = hA + (((pA - hA) * m) >> 12);
      fB = hB + (((pB - hB) * m) >> 12);
    } else {
      fA = pA + (((dA - pA) * a) >> 12);
      fB = pB + (((dB - pB) * a) >> 12);
    }
    if (fA < 0) fA = 0;
    if (fB < fA) fB = fA;
    if (fB > 65536) fB = 65536;
    t.bA[r] = fA;
    t.bB[r] = fB;
  }
}

static bool place(int32_t i) {
  Top& t = tops[i];
  for (int32_t tries = 0; tries < 16; tries++) {
    const int32_t r = t.r8 >> 8;
    int32_t x, y;
    if (tries < 4) {
      x = (SLOTX[nTops - 1][i] - 3 + rndInt(7)) * 4096;
      x += rndInt(4096);
      y = (((i * 2 + 1) * H) / (nTops * 2) - 3 + rndInt(7)) * 4096;
      y += rndInt(4096);
    } else {
      x = (r + 1 + rndInt(W - 2 * r - 2)) * 4096;
      x += rndInt(4096);
      y = (r + 1 + rndInt(H - 2 * r - 2)) * 4096;
      y += rndInt(4096);
    }
    const int32_t lo = (r + 1) << 12;
    if (x < lo) x = lo;
    if (x > (W << 12) - lo) x = (W << 12) - lo;
    if (y < lo) y = lo;
    if (y > (H << 12) - lo) y = (H << 12) - lo;
    bool ok = true;
    for (int32_t j = 0; j < nTops; j++) {
      const Top& o = tops[j];
      if (j == i || o.mode == 0) continue;
      const int32_t dx = (o.x - x) >> 4;
      const int32_t dy = (o.y - y) >> 4;
      const int32_t rr = o.r8 + t.r8 + 512;
      if (dx * dx + dy * dy < rr * rr) {
        ok = false;
        break;
      }
    }
    if (ok) {
      t.x = x;
      t.y = y;
      return true;
    }
  }
  return false;
}

// a fresh top drops onto the table, spun
static void launch(int32_t i) {
  Top& t = tops[i];
  t.r8 = (RADII[nTops] * (226 + rndInt(46))) >> 8;
  if (!place(i)) {
    t.mode = 0;
    t.wait = 30;
    return;
  }
  t.pal = rndInt(NPAL);
  t.perm = rndInt(2);
  t.flip = rndInt(2);
  t.kx = rndInt(2);
  t.twq = 200 + rndInt(112);
  t.tsg = rndInt(2) ? 1 : -1;
  t.hard = 218 + rndInt(76);
  if (rndInt(8) == 0) t.hard = 372;
  paint(t);
  t.mode = 1;
  t.tm = 0;
  t.vx = 0;
  t.vy = 0;
  {
    const int32_t m = (w0 * t.hard) >> 8;
    t.w = m * (rndInt(2) ? 1 : -1);
  }
  t.ph = rndInt(65536);
  t.th = 1500 + rndInt(1500);
  t.ps = rndInt(65536);
  t.hd = rndInt(65536);
  t.nut = 900;
  t.nph = 0;
  t.al = 0;
}

static void step();

static void begin() {
  seed = rnd32() | 1u;
  nTops = countOf();
  w0 = handOf();
  k3Was = k3V;
  clackT = 0;
  for (int32_t i = 0; i < MAXT; i++) {
    tops[i].mode = 0;
    tops[i].wait = 0;
  }
  const int32_t off = rndInt(nTops);
  for (int32_t i = 0; i < nTops; i++) {
    launch(i);
    Top& t = tops[i];
    if (t.mode != 1) continue;
    t.mode = 2;
    t.al = 256;
    t.th = 300;
    t.nut = 200;
    const int32_t life = ((((i + off) % nTops) * 256) + rndInt(256)) / nTops;
    const int32_t sg = t.w < 0 ? -1 : 1;
    const int32_t top = (w0 * t.hard) >> 8;
    const int32_t low = (WC * 300) >> 8;
    const int32_t aw = top - (((top - low) * life) >> 8);
    t.w = sg * (aw > 60 ? aw : 60);
    if (aw < WC) t.th = 300 + (WC - aw) * 9;
  }
  for (int32_t s = 0; s < PRE; s++) step();
}

static void setCount() {
  if (countOf() == nTops) return;
  begin();
}

static void setPaint() {
  if (k3V == k3Was) return;
  k3Was = k3V;
  for (int32_t i = 0; i < nTops; i++)
    if (tops[i].mode != 0) paint(tops[i]);
}

static void setSpin() {
  const int32_t nw0 = handOf();
  if (nw0 == w0) return;
  for (int32_t i = 0; i < nTops; i++) {
    Top& t = tops[i];
    if (t.mode == 1 || t.mode == 2) t.w = (t.w * nw0) / w0;
  }
  w0 = nw0;
}

static void step() {
  const int32_t n = nTops;
  for (int32_t i = 0; i < n; i++) {
    Top& t = tops[i];
    t.tm++;
    if (t.mode == 0) {
      if (t.wait > 0) t.wait--;
      else launch(i);
      continue;
    }
    const int32_t aw = t.w < 0 ? -t.w : t.w;
    const int32_t sg = t.w < 0 ? -1 : 1;
    if (t.mode == 1 || t.mode == 2) {
      if (t.mode == 1) {
        t.al += 16;
        if (t.al >= 256) {
          t.al = 256;
          t.mode = 2;
          t.tm = 0;
        }
      }
      t.wf += aw * 44;
      int32_t nw = aw - (t.wf >> 16) - (t.th >> 10);
      t.wf &= 65535;
      if (nw < 0) nw = 0;
      t.w = sg * nw;
      if (aw > WC) {
        t.th -= (t.th >> 7) + 1;
        if (t.th < 0) t.th = 0;
      } else t.th += ((WC - aw) >> 4) + (t.th >> 9) + 2;
      t.nut -= (t.nut >> 7) + (t.nut > 0 ? 1 : 0);
      if (t.nut < 0) t.nut = 0;
      int32_t pr = 520000 / (aw + 200);
      if (pr > 1100) pr = 1100;
      t.ps = (t.ps + sg * pr) & 65535;
      t.nph = (t.nph + ((aw * 3) >> 1) + 400) & 65535;
      const int32_t roll = (t.th * aw) >> 13;
      // and no tip is quite sharp: a top creeps on a slow curve, faster the faster it spins
      t.hd = (t.hd + rndInt(1025) - 512) & 65535;
      const int32_t creep = aw >> 6;
      t.vx += ((((-sinA(t.ps)) * roll) >> 14) * sg + ((cosA(t.hd) * creep) >> 14) - t.vx) >> 4;
      t.vy += (((cosA(t.ps) * roll) >> 14) * sg + ((sinA(t.hd) * creep) >> 14) - t.vy) >> 4;
      t.vx += rndInt(9) - 4;
      t.vy += rndInt(9) - 4;
      if (t.mode == 2 && t.th >= FALL) {
        t.mode = 3;
        t.tm = 0;
      }
    } else if (t.mode == 3) {
      t.th += (REST - t.th) >> 3;
      t.w = aw < 16 ? 0 : sg * ((aw * 15) >> 4);
      const int32_t pr = (aw * 3) >> 2;
      t.ps = (t.ps + sg * pr) & 65535;
      t.nut = 0;
      if (t.tm > 40) {
        t.mode = 4;
        t.tm = 0;
        t.wait = 150 + rndInt(180);
      }
    } else if (t.mode == 4) {
      t.th = REST;
      t.w = aw < 16 ? 0 : sg * ((aw * 7) >> 3);
      if (--t.wait <= 0) {
        t.mode = 5;
        t.tm = 0;
      }
    } else if (t.mode == 5) {
      t.al -= 12;
      if (t.al <= 0) {
        t.al = 0;
        t.mode = 0;
        t.wait = 30 + rndInt(150);
      }
    }
    t.ph = (t.ph + t.w) & 65535;
    t.vx -= t.vx >> 5;
    t.vy -= t.vy >> 5;
    t.x += t.vx;
    t.y += t.vy;
    const int32_t lo = (t.r8 + 256) << 4;
    if (t.x < lo) {
      t.x = lo;
      if (t.vx < 0) t.vx = (-t.vx) >> 1;
      if (cosA(t.hd) < 0) t.hd = (32768 - t.hd) & 65535;
    }
    if (t.x > (W << 12) - lo) {
      t.x = (W << 12) - lo;
      if (t.vx > 0) t.vx = (-t.vx) >> 1;
      if (cosA(t.hd) > 0) t.hd = (32768 - t.hd) & 65535;
    }
    if (t.y < lo) {
      t.y = lo;
      if (t.vy < 0) t.vy = (-t.vy) >> 1;
      if (sinA(t.hd) < 0) t.hd = (-t.hd) & 65535;
    }
    if (t.y > (H << 12) - lo) {
      t.y = (H << 12) - lo;
      if (t.vy > 0) t.vy = (-t.vy) >> 1;
      if (sinA(t.hd) > 0) t.hd = (-t.hd) & 65535;
    }
  }
  // tops that touch clack apart
  for (int32_t i = 0; i < n; i++) {
    Top& a = tops[i];
    if (a.mode < 2 || a.mode > 4) continue;
    for (int32_t j = i + 1; j < n; j++) {
      Top& b = tops[j];
      if (b.mode < 2 || b.mode > 4) continue;
      const int32_t dx = (b.x - a.x) >> 4;
      const int32_t dy = (b.y - a.y) >> 4;
      const int32_t rr = a.r8 + b.r8;
      const int32_t d2 = dx * dx + dy * dy;
      if (d2 >= rr * rr) continue;
      int32_t d = isqrt(d2);
      if (d == 0) d = 1;
      const int32_t nx = (dx * 4096) / d;
      const int32_t ny = (dy * 4096) / d;
      const int32_t push = ((rr - d) << 4) >> 1;
      a.x -= (nx * push) >> 12;
      a.y -= (ny * push) >> 12;
      b.x += (nx * push) >> 12;
      b.y += (ny * push) >> 12;
      const int32_t vn = (((b.vx - a.vx) * nx) >> 12) + (((b.vy - a.vy) * ny) >> 12);
      if (vn < 0) {
        const int32_t imp = ((-vn) * 13) >> 4;
        a.vx -= (nx * imp) >> 12;
        a.vy -= (ny * imp) >> 12;
        b.vx += (nx * imp) >> 12;
        b.vy += (ny * imp) >> 12;
      }
      const int32_t rub = ((a.w * (a.r8 >> 8)) + (b.w * (b.r8 >> 8))) >> 9;
      const int32_t kick = rub > 96 ? 96 : rub < -96 ? -96 : rub;
      a.vx += (ny * kick) >> 12;
      a.vy -= (nx * kick) >> 12;
      b.vx -= (ny * kick) >> 12;
      b.vy += (nx * kick) >> 12;
      if (vn < -40) {
        if (a.mode == 2) {
          a.nut = 1800;
          a.th += 400;
          a.w -= a.w >> 5;
        }
        if (b.mode == 2) {
          b.nut = 1800;
          b.th += 400;
          b.w -= b.w >> 5;
        }
        clackT = 9;
        clackX = (a.x >> 4) + ((nx * a.r8) >> 12);
        clackY = (a.y >> 4) + ((ny * a.r8) >> 12);
      }
    }
  }
  if (clackT > 0) clackT--;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &topsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &spinK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &armsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &lingerK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    begin();
  }
  setCount();
  setSpin();
  setPaint();
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

// -------- drawing --------

// lays a colour over one LED of the frame, a in 256ths
static inline void blend(uint8_t* px, int32_t cr, int32_t cg, int32_t cb, int32_t a) {
  if (a == 256) {
    px[0] = (uint8_t)cr;
    px[1] = (uint8_t)cg;
    px[2] = (uint8_t)cb;
    return;
  }
  px[0] = (uint8_t)(px[0] + (((cr - px[0]) * a) >> 8));
  px[1] = (uint8_t)(px[1] + (((cg - px[1]) * a) >> 8));
  px[2] = (uint8_t)(px[2] + (((cb - px[2]) * a) >> 8));
}

static void shadow(const Top& t) {
  int32_t hf = 256;
  if (t.mode == 1 || t.mode == 5) hf = 256 + (((256 - t.al) * 384) >> 8);
  const int32_t fh = (t.r8 * 115) >> 8;
  const int32_t lean = (fh * sinA(t.th)) >> 14;
  const int32_t up = (((fh * cosA(t.th)) >> 14) * hf) >> 8;
  const int32_t sx = (t.x >> 4) + ((lean * cosA(t.ps)) >> 14) + ((up * 9045) >> 14);
  const int32_t sy = (t.y >> 4) + ((lean * sinA(t.ps)) >> 14) + ((up * 10770) >> 14);
  const int32_t r = t.r8 + (((hf - 256) * t.r8) >> 9);
  const int32_t r2 = (r >> 4) * (r >> 4);
  const int32_t soft = (((r + 512) >> 4) * ((r + 512) >> 4)) - r2;
  int32_t dark = (150 * t.al) >> 8;
  if (hf > 256) dark = (dark * 256) / hf;
  // where the face will cover its own shadow whole, the shadow is not worked out
  int32_t core2 = -1, fx = 0, fy = 0;
  if (t.al == 256) {
    int32_t th = t.th + ((t.nut * sinA(t.nph)) >> 14);
    if (th < 0) th = 0;
    if (th > 12000) th = 12000;
    const int32_t fl = (((t.r8 * 115) >> 8) * sinA(th)) >> 14;
    fx = (t.x >> 4) + ((fl * cosA(t.ps)) >> 14);
    fy = (t.y >> 4) + ((fl * sinA(t.ps)) >> 14);
    const int32_t rc = ((((t.r8 * cosA(th)) >> 14) * 215) >> 8) >> 4;
    core2 = rc * rc;
  }
  uint8_t* const fb = FB;
  const int32_t x0 = imax(0, (sx - r - 512) >> 8);
  const int32_t x1 = imin(W - 1, (sx + r + 512) >> 8);
  const int32_t y0 = imax(0, (sy - r - 512) >> 8);
  const int32_t y1 = imin(H - 1, (sy + r + 512) >> 8);
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy = ((y << 8) + 128 - sy) >> 4;
    const int32_t fdy = ((y << 8) + 128 - fy) >> 4;
    const int32_t fdy2 = fdy * fdy;
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t dx = ((x << 8) + 128 - sx) >> 4;
      const int32_t d2 = dx * dx + dy * dy;
      if (d2 >= r2 + soft) continue;
      const int32_t fdx = ((x << 8) + 128 - fx) >> 4;
      if (fdx * fdx + fdy2 < core2) continue;
      int32_t f = dark;
      if (d2 > r2) f = (dark * (r2 + soft - d2)) / soft;
      uint8_t* px = fb + (y * W + x) * 3;
      px[0] = (uint8_t)((px[0] * (256 - f)) >> 8);
      px[1] = (uint8_t)((px[1] * (256 - f)) >> 8);
      px[2] = (uint8_t)((px[2] * (256 - f)) >> 8);
    }
  }
}

static void face(const Top& t) {
  const int32_t r8 = t.r8;
  int32_t th = t.th + ((t.nut * sinA(t.nph)) >> 14);
  if (th < 0) th = 0;
  if (th > 12000) th = 12000;
  const int32_t sT = sinA(th);
  const int32_t cT = cosA(th);
  const int32_t cP = cosA(t.ps);
  const int32_t sP = sinA(t.ps);
  const int32_t fh = (r8 * 115) >> 8;
  const int32_t lean = (fh * sT) >> 14;
  const int32_t cx = (t.x >> 4) + ((lean * cP) >> 14);
  const int32_t cy = (t.y >> 4) + ((lean * sP) >> 14);
  const int32_t kU = (int32_t)(((int64_t)S << 30) / ((int64_t)r8 * cT));
  const int32_t kV = (S * 65536) / r8;
  const int32_t side = ((sT * 6554) / cT) >> 10;
  const int32_t aaM = (r8 * 65536) / 200;
  const int32_t nx = (sT * cP) >> 14;
  const int32_t ny = (sT * sP) >> 14;
  const int32_t nL = ((nx * LX) >> 14) + ((ny * LY) >> 14) + ((cT * LZ) >> 14);
  const int32_t shade = 150 + ((nL * 106) >> 14);
  int32_t nH = ((nx * HX) >> 14) + ((ny * HY) >> 14) + ((cT * HZ) >> 14);
  if (nH < 0) nH = 0;
  for (int32_t i = 0; i < 5; i++) nH = (nH * nH) >> 14;
  const int32_t gloss = (nH * 200) >> 14;
  const int32_t spx = cx + ((r8 * -98) >> 8) - ((nx * r8 * 2) >> 14);
  const int32_t spy = cy + ((r8 * -117) >> 8) - ((ny * r8 * 2) >> 14);
  const int32_t sr = (r8 * 150) >> 8;
  int32_t sr2 = (sr >> 4) * (sr >> 4);
  if (sr2 == 0) sr2 = 1;
  const int32_t spK = (64 * 65536) / sr2;
  const int32_t aw = t.w < 0 ? -t.w : t.w;
  const int32_t k = t.k;
  const int32_t span = (aw * eyeOf() * k) >> 4;
  for (int32_t r = 0; r < NR; r++) {
    const int32_t rho = HUB + ((r * 2 + 1) * (BAND - HUB)) / (NR * 2);
    int32_t mn = (int32_t)(((int64_t)k * 10430 * 200 * 256) / ((int64_t)rho * r8));
    if (mn > 65536 * k) mn = 65536 * k;
    const int32_t e = span > mn ? span : mn;
    SPN[r] = e;
    int32_t sh = 0;
    while ((e >> sh) > 65535) sh++;
    SHF[r] = sh;
    INV[r] = 16777216 / (e >> sh);
  }
  const int32_t* rim = PAL[t.pal];
  for (int32_t c = 0; c < 3; c++) {
    const int32_t o = PERM[t.perm * 3 + c] * 3;
    FC[c * 3] = rim[o];
    FC[c * 3 + 1] = rim[o + 1];
    FC[c * 3 + 2] = rim[o + 2];
  }
  const int32_t al = t.al;
  const int32_t ext = r8 + ((((r8 * 41) >> 8) * sT) >> 14) + 384;
  const int32_t x0 = imax(0, (cx - ext) >> 8);
  const int32_t x1 = imin(W - 1, (cx + ext) >> 8);
  const int32_t y0 = imax(0, (cy - ext) >> 8);
  const int32_t y1 = imin(H - 1, (cy + ext) >> 8);
  const int32_t base = (t.ps - t.ph) & 65535;
  // the polar table's coordinates step by these for each LED across, in 65536ths of a table unit
  const int32_t dTU = (cP * kU) >> 6;
  const int32_t dTV = (-sP * kV) >> 6;
  // the loop's reads held in locals: a store into the frame may alias any global, and the compiler would read them again
  int32_t rA[NR], rL[NR], rE[NR], rI[NR], rS[NR];
  for (int32_t r = 0; r < NR; r++) {
    rA[r] = t.bA[r];
    rL[r] = t.bB[r] - t.bA[r];
    rE[r] = SPN[r];
    rI[r] = INV[r];
    rS[r] = SHF[r];
  }
  const int32_t tw = t.tw;
  const bool fwd = t.w >= 0;
  // the face's colours in the lamp's light
  const int32_t c6 = (FC[6] * shade) >> 8, c7 = (FC[7] * shade) >> 8, c8 = (FC[8] * shade) >> 8;
  const int32_t aR = ((FC[0] * shade) >> 8) - c6, aG = ((FC[1] * shade) >> 8) - c7, aB = ((FC[2] * shade) >> 8) - c8;
  const int32_t bR = ((FC[3] * shade) >> 8) - c6, bG = ((FC[4] * shade) >> 8) - c7, bB2 = ((FC[5] * shade) >> 8) - c8;
  const int32_t hubR = ((rim[12] >> 1) * shade) >> 8, hubG = ((rim[13] >> 1) * shade) >> 8, hubB = ((rim[14] >> 1) * shade) >> 8;
  const int32_t bandR = (rim[9] * shade) >> 8, bandG = (rim[10] * shade) >> 8, bandB = (rim[11] * shade) >> 8;
  const int32_t sideR = (rim[9] * 96) >> 8, sideG = (rim[10] * 96) >> 8, sideB = (rim[11] * 96) >> 8;
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy = (y << 8) + 128 - cy;
    const int32_t ey = ((y << 8) + 128 - spy) >> 4;
    const int32_t eyy = ey * ey;
    const bool gRow = gloss > 0 && eyy * spK < 4194304;  // the lacquer's spot reaches this row
    const int32_t dx0 = (x0 << 8) + 128 - cx;
    int32_t TU = ((dx0 * cP + dy * sP) >> 14) * kU;
    int32_t TV = ((dy * cP - dx0 * sP) >> 14) * kV;
    uint8_t* row = FB + (y * W) * 3;
    for (int32_t x = x0; x <= x1; x++, TU += dTU, TV += dTV) {
      const int32_t tv = TV >> 16;
      if (tv < -S || tv > S) continue;
      const int32_t tu = TU >> 16;
      int32_t rq = 255;
      int32_t ia = 0;
      if (tu >= -S && tu <= S) {
        const int32_t idx = (tv + S) * PW + tu + S;
        rq = POLR[idx];
        ia = POLA[idx];
      }
      int32_t cr, cg, cb, a;
      if (rq <= EDGE + 3) {
        const int32_t ring = RING[rq];
        if (ring == 254) {
          cr = hubR;
          cg = hubG;
          cb = hubB;
        } else if (ring == 255) {
          cr = bandR;
          cg = bandG;
          cb = bandB;
        } else {
          // the paint that passed this LED while the eye held it
          const int32_t ang = ((ia << 8) + base - rq * tw) & 65535;
          const int32_t A0 = ang * k;
          const int32_t e = rE[ring];
          const int32_t s0 = fwd ? A0 : A0 - e;
          const int32_t s1 = s0 + e;
          const int32_t bA = rA[ring];
          const int32_t lb = rL[ring];
          // each colour's share of the arc: whole periods crossed, then the two ends' partial runs
          const int32_t dq = (s1 >> 16) - (s0 >> 16);
          const int32_t r0 = s0 & 65535;
          const int32_t r1 = s1 & 65535;
          const int32_t gb0 = r0 - bA;
          const int32_t gb1 = r1 - bA;
          const int32_t nA = dq * bA + (r1 < bA ? r1 : bA) - (r0 < bA ? r0 : bA);
          const int32_t nB = dq * lb + (gb1 < 0 ? 0 : gb1 > lb ? lb : gb1) - (gb0 < 0 ? 0 : gb0 > lb ? lb : gb0);
          const int32_t wv = rI[ring];
          const int32_t sh = rS[ring];
          const int32_t wA = ((nA >> sh) * wv) >> 16;
          const int32_t wB = ((nB >> sh) * wv) >> 16;
          // the rest is the third colour: (wA A + wB B + (256 - wA - wB) C) / 256
          cr = c6 + ((wA * aR + wB * bR) >> 8);
          cg = c7 + ((wA * aG + wB * bG) >> 8);
          cb = c8 + ((wA * aB + wB * bB2) >> 8);
        }
        if (gRow) {
          const int32_t ex = ((x << 8) + 128 - spx) >> 4;
          const int32_t si = ((ex * ex + eyy) * spK) >> 16;
          if (si < 64) {
            const int32_t g = (SPOT[si] * gloss) >> 8;
            cr += (g * 255) >> 8;
            cg += (g * 244) >> 8;
            cb += (g * 220) >> 8;
          }
        }
        a = rq >= EDGE - 12 ? 128 + (((EDGE - rq) * aaM) >> 16) : 256;
      } else if (side > 0) {
        // the side of the disc, under the face where it leans down
        const int32_t tu2 = tu + side;
        if (tu2 < -S || tu2 > S) continue;
        const int32_t rq2 = POLR[(tv + S) * PW + tu2 + S];
        if (rq2 > EDGE + 3) continue;
        cr = sideR;
        cg = sideG;
        cb = sideB;
        a = rq2 >= EDGE - 12 ? 128 + (((EDGE - rq2) * aaM) >> 16) : 256;
      } else continue;
      if (a <= 0) continue;
      if (a > 256) a = 256;
      if (al != 256) a = (a * al) >> 8;
      if (cr > 255) cr = 255;
      if (cg > 255) cg = 255;
      if (cb > 255) cb = 255;
      uint8_t* px = row + x * 3;
      if (a == 256) {
        px[0] = (uint8_t)cr;
        px[1] = (uint8_t)cg;
        px[2] = (uint8_t)cb;
      } else {
        px[0] = (uint8_t)(px[0] + (((cr - px[0]) * a) >> 8));
        px[1] = (uint8_t)(px[1] + (((cg - px[1]) * a) >> 8));
        px[2] = (uint8_t)(px[2] + (((cb - px[2]) * a) >> 8));
      }
    }
  }
  // the stem's brass knob, higher than the face, so it swings wider as the top leans
  const int32_t sh = fh + ((r8 * 51) >> 8);
  const int32_t sl = (sh * sT) >> 14;
  const int32_t kx = (t.x >> 4) + ((sl * cP) >> 14);
  const int32_t ky = (t.y >> 4) + ((sl * sP) >> 14);
  int32_t kr = (r8 * 33) >> 8;
  if (kr < 420) kr = 420;
  const int32_t kr2 = (kr >> 4) * (kr >> 4);
  const int32_t ke = (((kr + 256) >> 4) * ((kr + 256) >> 4)) - kr2;
  const int32_t gx = kx - ((kr * 98) >> 8);
  const int32_t gy = ky - ((kr * 117) >> 8);
  const int32_t gr = ((kr * 150) >> 8) >> 4;
  int32_t gr2 = gr * gr;
  if (gr2 == 0) gr2 = 1;
  uint8_t* const fb = FB;
  const int32_t ya = imax(0, (ky - kr - 256) >> 8), yb = imin(H - 1, (ky + kr + 256) >> 8);
  const int32_t xa = imax(0, (kx - kr - 256) >> 8), xb = imin(W - 1, (kx + kr + 256) >> 8);
  for (int32_t y = ya; y <= yb; y++) {
    for (int32_t x = xa; x <= xb; x++) {
      const int32_t dx = ((x << 8) + 128 - kx) >> 4;
      const int32_t dy = ((y << 8) + 128 - ky) >> 4;
      const int32_t d2 = dx * dx + dy * dy;
      if (d2 >= kr2 + ke) continue;
      int32_t a = d2 <= kr2 ? 256 : ((kr2 + ke - d2) * 256) / ke;
      a = (a * al) >> 8;
      const int32_t ex = ((x << 8) + 128 - gx) >> 4;
      const int32_t ey = ((y << 8) + 128 - gy) >> 4;
      int32_t g = 256 - ((ex * ex + ey * ey) * 256) / gr2;
      if (g < 0) g = 0;
      const int32_t lit = 120 + (136 * (d2 < kr2 ? kr2 - d2 : 0)) / kr2;
      int32_t cr = ((rim[12] * lit) >> 8) + ((g * 200) >> 8);
      int32_t cg = ((rim[13] * lit) >> 8) + ((g * 190) >> 8);
      int32_t cb = ((rim[14] * lit) >> 8) + ((g * 160) >> 8);
      if (cr > 255) cr = 255;
      if (cg > 255) cg = 255;
      if (cb > 255) cb = 255;
      blend(fb + (y * W + x) * 3, cr, cg, cb, a);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  memcpy(FB, BG, W * H * 3);
  const int32_t n = nTops;
  for (int32_t i = 0; i < n; i++)
    if (tops[i].mode != 0) shadow(tops[i]);
  // lying tops first, then the spinning ones, then any in the hand
  for (int32_t pass = 0; pass < 3; pass++) {
    for (int32_t i = 0; i < n; i++) {
      const int32_t m = tops[i].mode;
      const int32_t p = (m == 3 || m == 4) ? 0 : m == 2 ? 1 : m == 0 ? -1 : 2;
      if (p == pass) face(tops[i]);
    }
  }
  // the clack's glint
  if (clackT > 0) {
    const int32_t g = clackT * 28;
    for (int32_t y = imax(0, (clackY >> 8) - 1); y <= imin(H - 1, (clackY >> 8) + 1); y++) {
      for (int32_t x = imax(0, (clackX >> 8) - 1); x <= imin(W - 1, (clackX >> 8) + 1); x++) {
        const int32_t dx = ((x << 8) + 128 - clackX) >> 4;
        const int32_t dy = ((y << 8) + 128 - clackY) >> 4;
        int32_t f = 256 - (((dx * dx + dy * dy) * 256) >> 10);
        if (f <= 0) continue;
        f = (f * g) >> 8;
        const int32_t kk = (y * W + x) * 3;
        FB[kk] = (uint8_t)(FB[kk] + (((255 - FB[kk]) * f) >> 8));
        FB[kk + 1] = (uint8_t)(FB[kk + 1] + (((250 - FB[kk + 1]) * f) >> 8));
        FB[kk + 2] = (uint8_t)(FB[kk + 2] + (((230 - FB[kk + 2]) * f) >> 8));
      }
    }
  }
  const uint8_t* px = FB;
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++, px += 3) PFCanvas::setPixel(x, y, px[0], px[1], px[2]);
  PFCanvas::present();
}

}  // namespace ColourTops
