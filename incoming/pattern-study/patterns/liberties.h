// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Liberties
// Author:  patternflow-lab
// Lineage: the capture rule of Go (weiqi, baduk), played by two rule-of-thumb players; original code, pattern round 501.
// Twin:    incoming/pattern-study/patterns/liberties.js (the JavaScript is the source of truth)
//
// The device's copy of Liberties, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step, 60 a second, counts down each point's landing and lifting.
// A move, every 12 to 90 steps, labels the groups and their liberties with one
// flood fill over at most 512 points, sums each colour's stones into a table so
// that the stones within two points of any point take four reads, and scores
// every empty point once. A frame reads, for each of the 8192 LEDs, the wood's
// grain and colour, the lamp's light from a table by squared distance, the
// point nearest the LED and the one nearest its shadow from row and column
// tables, and the stone's cover and colour at that offset from a 13 by 13
// table built when the ruling changes. The first update plays the first two
// fifths of a game, up to 204 moves, before anything is drawn. setup() builds
// the sine, wood and light tables and allocates the neighbour table and the
// two move clocks, 8 KB, once. No libm call runs, and nothing is allocated
// after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Liberties {
const char* NAME = "Liberties";
const char* const KNOB_LABELS[4] = {"Contact", "Lines", "Height", "Handicap"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int32_t W = FRAME_W;
constexpr int32_t H = FRAME_H;
constexpr int32_t TICK = 16667;  // microseconds a step, 60 a second
constexpr int32_t NMAX = 512;    // points at most (16 by 32)
constexpr int32_t LIFT = 30;     // steps a taken stone takes to fade off
constexpr int32_t LAND = 18;     // steps a new stone glints
constexpr int32_t COUNT = 150;   // steps the count is shown
constexpr int32_t BAND = 86;     // a cleared band's share of the rows, in 256ths
constexpr int32_t PASS = 3;      // a move scoring below this, before chance, is not worth playing
constexpr int32_t KOBAN = 12;    // moves a ko's taken stone may not be retaken by its own colour
constexpr int32_t SPAN = 13;     // the stone tables reach 6 LEDs each way
static const int32_t PITCH[5] = {10, 8, 6, 5, 4};

float contactK = 0.0f, linesK = 2.0f, heightK = 0.0f, handicapK = 0.06f;  // where the Lab opens them

// ---- tables ----
static int16_t SIN[1024];
static uint8_t GRAIN[256];
static int16_t WOB[H];
static uint8_t WOOD[256 * 3];
static uint8_t LT[256];

// ---- the scratch the rules use ----
static int16_t GID[NMAX];
static uint8_t GCOL[NMAX];
static int16_t GSIZE[NMAX];
static int16_t GLIBS[NMAX];
static int16_t STK[NMAX];
static int16_t MK[NMAX];
static int16_t SAT[2 * 17 * 33];
static int32_t DX2[W];

// ---- the game ----
static int32_t L_ = -1, P_ = 6, NX = 10, NY = 21, N_ = 210, MX = 5, MY = 4;
static int8_t COLX[72], DXT[72], ROWY[136], DYT[136];
static uint8_t STAR[NMAX];
static int16_t COV[SPAN * SPAN], SHD[SPAN * SPAN], SPK[SPAN * SPAN];
static uint8_t SBK[SPAN * SPAN * 3], SWH[SPAN * SPAN * 3];
static uint8_t b_[NMAX], land_[NMAX], lift_[NMAX], banC_[NMAX], liftC_[NMAX], terr_[NMAX];
static int16_t liftD_[NMAX];
static uint8_t* MEMB = nullptr;  // NBR, ban and age, allocated once
static int16_t* NBR = nullptr;
static int32_t* ban_ = nullptr;
static int32_t* age_ = nullptr;

static int32_t turn = 1, ply = 0, last = -1, passes = 0, moves = 0;
static int32_t phase = 0, phaseT = 0, wait_ = 0;
static int32_t k1V = 0, k2V = 4096, k3V = 0, k4V = 245;
static int32_t tacc = 0;
static bool inited = false;
static uint32_t lA = 0x2c1b3c6du, lB = 0x91e10da5u;
static uint32_t rs = 1;
static int32_t cap_ = 0, top_ = 0;
static bool hot_ = false;

static bool ready() { return MEMB != nullptr; }
static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t clampI(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }
// division rounding toward minus infinity, as Math.floor of a quotient does
static inline int32_t fdiv(int32_t a, int32_t b) {
  int32_t q = a / b;
  if ((a % b != 0) && ((a < 0) != (b < 0))) q--;
  return q;
}

static int32_t isqrt(int32_t n) {
  if (n <= 0) return 0;
  uint32_t v = (uint32_t)n;
  int32_t res = 0;
  int32_t bit = 1 << ((31 - __builtin_clz(v)) & ~1);
  while (bit != 0) {
    if (n >= res + bit) {
      n -= res + bit;
      res = (res >> 1) + bit;
    } else
      res >>= 1;
    bit >>= 2;
  }
  return res;
}

static void readKnobs() {
  k1V = clampI(PFMath::ifloor(contactK * 4096.0f), -4096, 4096);
  k2V = clampI(PFMath::ifloor(linesK * 2048.0f), 0, 8192);
  k3V = clampI(PFMath::ifloor(heightK * 4096.0f), -4096, 4096);
  k4V = clampI(PFMath::ifloor(handicapK * 4096.0f), -4096, 4096);
}

static inline int32_t linesOf() { return (k2V + 1024) >> 11; }

// ---- the board's geometry and the stone tables, at one ruling ----

static void stoneTables(int32_t P) {
  const int32_t R = (P * 16 * 47 + 50) / 100;  // radius in 16ths of an LED
  const int32_t RS = R + 6;
  for (int32_t v = -6; v <= 6; v++)
    for (int32_t u = -6; u <= 6; u++) {
      const int32_t k = (v + 6) * SPAN + u + 6;
      const int32_t ux = u * 16, vy = v * 16;
      const int32_t d = isqrt(ux * ux + vy * vy);
      COV[k] = (int16_t)clampI((R + 8 - d) * 16, 0, 256);
      SHD[k] = (int16_t)clampI((RS + 16 - d) * 8, 0, 256);
      int32_t dif = 0, spc = 0;
      if (d < R + 8) {
        const int32_t dd = d < R ? d : R - 1;
        const int32_t z = (isqrt(R * R - dd * dd) * 150) >> 8;
        int32_t nl = isqrt(ux * ux + vy * vy + z * z);
        if (nl == 0) nl = 1;
        dif = clampI(fdiv(-108 * ux - 133 * vy + 189 * z, nl), 0, 256);
        int32_t nh = clampI(fdiv(-58 * ux - 71 * vy + 239 * z, nl), 0, 256);
        nh = (nh * nh) >> 8;
        nh = (nh * nh) >> 8;
        nh = (nh * nh) >> 8;
        spc = nh;
      }
      SPK[k] = (int16_t)spc;
      SBK[k * 3] = (uint8_t)clampI(16 + ((dif * 26) >> 8) + ((spc * 120) >> 8), 0, 255);
      SBK[k * 3 + 1] = (uint8_t)clampI(16 + ((dif * 26) >> 8) + ((spc * 122) >> 8), 0, 255);
      SBK[k * 3 + 2] = (uint8_t)clampI(20 + ((dif * 30) >> 8) + ((spc * 130) >> 8), 0, 255);
      SWH[k * 3] = (uint8_t)clampI(132 + ((dif * 118) >> 8) + ((spc * 30) >> 8), 0, 255);
      SWH[k * 3 + 1] = (uint8_t)clampI(128 + ((dif * 118) >> 8) + ((spc * 30) >> 8), 0, 255);
      SWH[k * 3 + 2] = (uint8_t)clampI(116 + ((dif * 112) >> 8) + ((spc * 28) >> 8), 0, 255);
    }
}

static void geometry(int32_t L) {
  const int32_t P = PITCH[L];
  L_ = L;
  P_ = P;
  NX = 64 / P;
  NY = 128 / P;
  N_ = NX * NY;
  MX = (64 - (NX - 1) * P) >> 1;
  MY = (128 - (NY - 1) * P) >> 1;
  for (int32_t i = 0; i < 72; i++) {
    const int32_t v = i - 4 - MX + (P >> 1);
    const int32_t c = clampI(v >= 0 ? v / P : -1, 0, NX - 1);
    COLX[i] = (int8_t)c;
    DXT[i] = (int8_t)clampI(i - 4 - (MX + c * P), -6, 6);
  }
  for (int32_t i = 0; i < 136; i++) {
    const int32_t v = i - 4 - MY + (P >> 1);
    const int32_t r = clampI(v >= 0 ? v / P : -1, 0, NY - 1);
    ROWY[i] = (int8_t)r;
    DYT[i] = (int8_t)clampI(i - 4 - (MY + r * P), -6, 6);
  }
  for (int32_t p = 0; p < N_; p++) {
    const int32_t x = p % NX, y = p / NX;
    NBR[p * 4] = (int16_t)(y > 0 ? p - NX : -1);
    NBR[p * 4 + 1] = (int16_t)(x < NX - 1 ? p + 1 : -1);
    NBR[p * 4 + 2] = (int16_t)(y < NY - 1 ? p + NX : -1);
    NBR[p * 4 + 3] = (int16_t)(x > 0 ? p - 1 : -1);
    STAR[p] = 0;
  }
  const int32_t sx = NX >= 12 ? 3 : 2;
  const int32_t sy = NY >= 12 ? 3 : 2;
  const int32_t xs3[3] = {sx, NX - 1 - sx, NX >> 1};
  const int32_t ys5[5] = {sy, NY - 1 - sy, NY >> 1, (sy + (NY >> 1)) >> 1, (NY - 1 - sy + (NY >> 1) + 1) >> 1};
  const int32_t nxs = NX >= 9 ? 3 : 2;
  const int32_t nys = NY >= 19 ? 5 : NY >= 9 ? 3 : 2;
  for (int32_t i = 0; i < nxs; i++)
    for (int32_t j = 0; j < nys; j++) STAR[ys5[j] * NX + xs3[i]] = 1;
  stoneTables(P);
}

// ---- the rules ----

static void label() {
  for (int32_t p = 0; p < N_; p++) {
    GID[p] = -1;
    MK[p] = 0;
  }
  int32_t ng = 0;
  for (int32_t p = 0; p < N_; p++) {
    if (b_[p] == 0 || GID[p] >= 0) continue;
    const uint8_t c = b_[p];
    int32_t sp = 0, size = 0, libs = 0;
    GID[p] = (int16_t)ng;
    STK[sp++] = (int16_t)p;
    while (sp > 0) {
      const int32_t q = STK[--sp];
      size++;
      for (int32_t k = 0; k < 4; k++) {
        const int32_t n = NBR[q * 4 + k];
        if (n < 0) continue;
        if (b_[n] == 0) {
          if (MK[n] != ng + 1) {
            MK[n] = (int16_t)(ng + 1);
            libs++;
          }
        } else if (b_[n] == c && GID[n] < 0) {
          GID[n] = (int16_t)ng;
          STK[sp++] = (int16_t)n;
        }
      }
    }
    GCOL[ng] = c;
    GSIZE[ng] = (int16_t)size;
    GLIBS[ng] = (int16_t)libs;
    ng++;
  }
  const int32_t S = NX + 1;
  for (int32_t i = 0; i < S; i++) {
    SAT[i] = 0;
    SAT[561 + i] = 0;
  }
  for (int32_t y = 0; y < NY; y++) {
    int32_t rb = 0, rw = 0;
    SAT[(y + 1) * S] = 0;
    SAT[561 + (y + 1) * S] = 0;
    for (int32_t x = 0; x < NX; x++) {
      const uint8_t v = b_[y * NX + x];
      if (v == 1)
        rb++;
      else if (v == 2)
        rw++;
      SAT[(y + 1) * S + x + 1] = (int16_t)(SAT[y * S + x + 1] + rb);
      SAT[561 + (y + 1) * S + x + 1] = (int16_t)(SAT[561 + y * S + x + 1] + rw);
    }
  }
}

static inline int32_t around(int32_t x, int32_t y, int32_t c) {
  const int32_t S = NX + 1, o = c == 1 ? 0 : 561;
  const int32_t x0 = x > 2 ? x - 2 : 0, y0 = y > 2 ? y - 2 : 0;
  const int32_t x1 = x + 3 < NX ? x + 3 : NX, y1 = y + 3 < NY ? y + 3 : NY;
  return SAT[o + y1 * S + x1] - SAT[o + y0 * S + x1] - SAT[o + y1 * S + x0] + SAT[o + y0 * S + x0];
}

static inline uint32_t xs() {
  uint32_t s = rs;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  rs = s;
  return s;
}

static int32_t choose(int32_t c) {
  const int32_t o = 3 - c;
  const int32_t k1 = k1V, k3 = k3V, k4 = k4V;
  const int32_t con = (k1 * 12) >> 12;
  const int32_t atk = 6 + (((k1 + 4096) * 10) >> 13);
  const int32_t keep = ((4096 - k1) * 4) >> 13;
  const int32_t wall = ((4096 - k1) * 8) >> 13;
  const int32_t cut = k1 > 0 ? (k1 * 14) >> 12 : 0;
  const int32_t join = k1 < 0 ? -2 + ((-k1 * 6) >> 12) : -2 - ((k1 * 3) >> 12);
  const int32_t half = (NX < NY ? NX : NY) >> 1;
  const int32_t lp = 1 + (((k3 + 4096) * (half - 1) + 4096) >> 13);
  const int32_t weak = c == 1 ? (k4 < 0 ? -k4 : 0) : k4 > 0 ? k4 : 0;
  const uint32_t jit = (uint32_t)(6 + ((weak * 60) >> 12));
  const bool late = moves > (N_ >> 1);
  const bool opening = moves < (N_ >> 4);
  const int32_t lm = last;
  const bool answer = lm >= 0 && (xs() & 3u) != 0;
  const int32_t lx = lm >= 0 ? lm % NX : 0, lyy = lm >= 0 ? lm / NX : 0;
  int32_t best = -1, bs = -1000000, top = -1000000;
  int32_t gs[4] = {0, 0, 0, 0};
  for (int32_t p = 0; p < N_; p++) {
    if (b_[p] != 0 || (ban_[p] > ply && banC_[p] == c)) continue;
    int32_t empty = 0, own = 0, opp = 0, edge = 0, cap = 0, save = 0, att = 0, est = 0, ng = 0, oppG = 0;
    for (int32_t k = 0; k < 4; k++) {
      const int32_t n = NBR[p * 4 + k];
      if (n < 0) {
        edge++;
        continue;
      }
      const int32_t v = b_[n];
      if (v == 0) {
        empty++;
        continue;
      }
      if (v == c)
        own++;
      else
        opp++;
      const int32_t g = GID[n];
      bool seen = false;
      for (int32_t i = 0; i < ng; i++)
        if (gs[i] == g) seen = true;
      if (seen) continue;
      gs[ng++] = g;
      if (GCOL[g] == o) {
        oppG++;
        if (GLIBS[g] == 1)
          cap += GSIZE[g];
        else if (GLIBS[g] == 2)
          att += GSIZE[g];
      } else {
        est += GLIBS[g] - 1;
        if (GLIBS[g] == 1) save += GSIZE[g];
      }
    }
    est += empty;
    if (cap > 0) est++;
    if (est <= 0 && cap == 0) continue;
    if (own + edge == 4 && cap == 0) continue;
    int32_t s = 0;
    if (cap > 0) s += 48 + cap * 64;
    if (save > 0 && est >= 2) s += 24 + save * 40;
    if (est == 1 && cap == 0) s -= 70 + own * 10;
    if (att > 0 && est >= 2) s += att * atk;
    s += opp * con + own * join;
    if (oppG >= 2) s += cut;
    const int32_t x = p % NX, y = p / NX;
    int32_t dOwn = 0, dOpp = 0;
    if (y > 0) {
      if (x > 0) dOwn += b_[p - NX - 1] == c ? 1 : 0, dOpp += b_[p - NX - 1] == o ? 1 : 0;
      if (x < NX - 1) dOwn += b_[p - NX + 1] == c ? 1 : 0, dOpp += b_[p - NX + 1] == o ? 1 : 0;
    }
    if (y < NY - 1) {
      if (x > 0) dOwn += b_[p + NX - 1] == c ? 1 : 0, dOpp += b_[p + NX - 1] == o ? 1 : 0;
      if (x < NX - 1) dOwn += b_[p + NX + 1] == c ? 1 : 0, dOpp += b_[p + NX + 1] == o ? 1 : 0;
    }
    s -= dOpp * keep;
    if (own == 0 && opp == 0 && dOpp == 0) {
      int32_t jump = 0;
      for (int32_t k = 0; k < 4; k++) {
        const int32_t n = NBR[p * 4 + k];
        if (n < 0 || b_[n] != 0) continue;
        const int32_t n2 = NBR[n * 4 + k];
        if (n2 >= 0 && b_[n2] == c) jump = 1;
      }
      if (jump)
        s += wall;
      else if (dOwn > 0)
        s += wall >> 1;
    }
    const int32_t nOwn = around(x, y, c), nOpp = around(x, y, o);
    if (nOpp == 0 && nOwn >= 3)
      s -= 26;
    else if (nOwn == 0 && nOpp >= 4)
      s -= 12;
    else if (nOwn == 0 && nOpp == 0)
      s += 6;
    if (answer) {
      const int32_t ax = x > lx ? x - lx : lx - x, ay = y > lyy ? y - lyy : lyy - y;
      const int32_t dl = ax > ay ? ax : ay;
      if (dl <= 3) s += dl == 1 ? 8 : dl == 2 ? 6 : 3;
    }
    int32_t ln = x < NX - 1 - x ? x : NX - 1 - x;
    const int32_t ly = y < NY - 1 - y ? y : NY - 1 - y;
    if (ly < ln) ln = ly;
    const int32_t off = ln > lp ? ln - lp : lp - ln;
    s -= off * (late ? 1 : 3);
    if (ln == 0) s -= 10;
    if (opening && nOwn == 0 && nOpp == 0) {
      const int32_t cx = x < NX - 1 - x ? x : NX - 1 - x, cy = ly;
      if (cx <= 4 && cy <= 4 && cx >= 2 && cy >= 2) s += 8;
    }
    if (s > top) top = s;
    s += (int32_t)(xs() % jit);
    if (s > bs) {
      bs = s;
      best = p;
      cap_ = cap;
      hot_ = cap > 0 || save > 0 || att > 0;
    }
  }
  top_ = top;
  return top >= PASS ? best : -1;
}

static int32_t place(int32_t p, bool animate) {
  const int32_t c = turn, o = 3 - c;
  b_[p] = (uint8_t)c;
  age_[p] = ply;
  land_[p] = animate ? LAND : 0;
  lift_[p] = 0;
  int32_t taken = 0, lastTaken = -1;
  for (int32_t k = 0; k < 4; k++) {
    const int32_t n = NBR[p * 4 + k];
    if (n < 0 || b_[n] != o) continue;
    const int32_t g = GID[n];
    if (GLIBS[g] != 1) continue;
    for (int32_t q = 0; q < N_; q++) {
      if (GID[q] == g && b_[q] == o) {
        b_[q] = 0;
        land_[q] = 0;
        if (animate) {
          lift_[q] = LIFT;
          liftD_[q] = (int16_t)(taken * 3);
          liftC_[q] = (uint8_t)o;
        }
        taken++;
        lastTaken = q;
      }
    }
  }
  if (taken == 1) {
    int32_t libs = 0, mates = 0;
    for (int32_t k = 0; k < 4; k++) {
      const int32_t n = NBR[p * 4 + k];
      if (n < 0) continue;
      if (b_[n] == 0)
        libs++;
      else if (b_[n] == c)
        mates++;
    }
    if (libs == 1 && mates == 0) {
      ban_[lastTaken] = ply + KOBAN;
      banC_[lastTaken] = (uint8_t)o;
    }
  }
  last = p;
  moves++;
  passes = 0;
  return taken;
}

static int32_t move(bool animate) {
  label();
  rs = rnd32() | 1u;
  const int32_t c = turn;
  const int32_t p = choose(c);
  int32_t taken = 0;
  if (p < 0)
    passes++;
  else
    taken = place(p, animate);
  ply++;
  turn = 3 - c;
  const int32_t r = (int32_t)(xs() % 18u);
  if (p < 0)
    wait_ = 24;
  else if (taken >= 3)
    wait_ = 60 + r;
  else if (hot_)
    wait_ = 12 + r;
  else if (top_ < 4)
    wait_ = 10 + (r >> 1);
  else
    wait_ = 18 + r;
  return p;
}

static void handicap(int32_t x0, int32_t y0, int32_t x1, int32_t y1) {
  const int32_t k4 = k4V;
  const int32_t n = ((k4 < 0 ? -k4 : k4) * 6 + 2048) >> 12;
  if (n == 0) return;
  const int32_t c = k4 > 0 ? 1 : 2;
  int32_t put = 0;
  for (int32_t p = 0; p < N_ && put < n; p++) {
    const int32_t x = p % NX, y = p / NX;
    if (!STAR[p] || b_[p] != 0 || x < x0 || x > x1 || y < y0 || y > y1) continue;
    b_[p] = (uint8_t)c;
    land_[p] = 0;
    put++;
  }
  turn = 3 - c;
}

static void begin() {
  geometry(linesOf());
  for (int32_t p = 0; p < NMAX; p++) {
    b_[p] = 0;
    land_[p] = 0;
    lift_[p] = 0;
    terr_[p] = 0;
    ban_[p] = 0;
    age_[p] = 0;
  }
  turn = 1;
  ply = 0;
  last = -1;
  passes = 0;
  moves = 0;
  phase = 0;
  handicap(0, 0, NX - 1, NY - 1);
  const int32_t pre = (N_ * 2) / 5;
  for (int32_t i = 0; i < pre; i++) {
    move(false);
    if (passes >= 2) break;
  }
  passes = 0;
  wait_ = 20;
}

static void count() {
  for (int32_t p = 0; p < N_; p++) {
    terr_[p] = 0;
    GID[p] = -1;
  }
  for (int32_t p = 0; p < N_; p++) {
    if (b_[p] != 0 || GID[p] >= 0) continue;
    int32_t sp = 0, touch = 0, n0 = 0;
    GID[p] = 0;
    STK[sp++] = (int16_t)p;
    const int32_t start = n0;
    MK[n0++] = (int16_t)p;
    while (sp > 0) {
      const int32_t q = STK[--sp];
      for (int32_t k = 0; k < 4; k++) {
        const int32_t n = NBR[q * 4 + k];
        if (n < 0) continue;
        if (b_[n] == 0) {
          if (GID[n] < 0) {
            GID[n] = 0;
            STK[sp++] = (int16_t)n;
            MK[n0++] = (int16_t)n;
          }
        } else
          touch |= b_[n];
      }
    }
    const uint8_t owner = (uint8_t)(touch == 1 || touch == 2 ? touch : 0);
    for (int32_t i = start; i < n0; i++) terr_[MK[i]] = owner;
  }
}

static int32_t oldness(int32_t x0, int32_t y0, int32_t x1, int32_t y1) {
  int32_t sum = 0;
  for (int32_t y = y0; y <= y1; y++)
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t p = y * NX + x;
      if (b_[p] != 0) {
        const int32_t a = ply - age_[p];
        sum += (a > 4095 ? 4095 : a) + 1;
      }
    }
  return (sum * 16) / ((x1 - x0 + 1) * (y1 - y0 + 1));
}

static void sweep() {
  const int32_t band = (NY * BAND) >> 8;
  int32_t x0 = 0, y0 = 0, x1 = NX - 1, y1 = NY - 1, dir = 0, best = -1;
  for (int32_t r = 0; r < 7; r++) {
    int32_t a0 = 0, b0 = 0, a1 = NX - 1, b1 = NY - 1;
    if (r < 5) {
      b0 = ((NY - band) * r) >> 2;
      b1 = b0 + band - 1;
    } else if (r == 5)
      a1 = (NX >> 1) - 1;
    else
      a0 = NX >> 1;
    const int32_t o = oldness(a0, b0, a1, b1) * 8 + (int32_t)(rnd32() & 7u);
    if (o > best) {
      best = o;
      x0 = a0;
      y0 = b0;
      x1 = a1;
      y1 = b1;
      dir = r >= 5 ? 1 : 0;
    }
  }
  for (int32_t p = 0; p < N_; p++) {
    terr_[p] = 0;
    const int32_t x = p % NX, y = p / NX;
    if (x < x0 || x > x1 || y < y0 || y > y1 || b_[p] == 0) continue;
    lift_[p] = LIFT;
    liftC_[p] = b_[p];
    liftD_[p] = (int16_t)(dir ? (x - x0) * 6 + (y & 1) * 2 : (y - y0) * 5 + (x & 1) * 2);
    b_[p] = 0;
    land_[p] = 0;
  }
  passes = 0;
  moves = 0;
  last = -1;
  handicap(x0, y0, x1, y1);
  phase = 2;
  phaseT = 90;
}

static void step() {
  for (int32_t p = 0; p < N_; p++) {
    if (land_[p] > 0) land_[p]--;
    if (lift_[p] > 0) {
      if (liftD_[p] > 0)
        liftD_[p]--;
      else
        lift_[p]--;
    }
  }
  lA += 1008208u;  // 2^32 / (71 * 60) per step
  lB += 633476u;   // 2^32 / (113 * 60)
  if (phase == 1) {
    if (--phaseT <= 0) sweep();
    return;
  }
  if (phase == 2) {
    if (--phaseT <= 0) {
      phase = 0;
      wait_ = 10;
    }
    return;
  }
  if (--wait_ > 0) return;
  move(true);
  if (passes >= 2 || moves >= N_ * 2) {
    count();
    phase = 1;
    phaseT = COUNT;
  }
}

void setup() {
  {
    const int64_t Q24 = 16777216;
    for (int i = 0; i <= 256; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 256;
      const int64_t x2 = (x * x) / Q24;
      int64_t t = Q24 - x2 / 72;
      t = Q24 - ((x2 * t) / Q24) / 42;
      t = Q24 - ((x2 * t) / Q24) / 20;
      t = Q24 - ((x2 * t) / Q24) / 6;
      SIN[i] = (int16_t)((((x * t) / Q24) + 512) / 1024);
    }
    for (int j = 1; j < 256; j++) SIN[256 + j] = SIN[256 - j];
    for (int j = 1; j < 512; j++) SIN[512 + j] = (int16_t)(-SIN[j]);
  }
  for (int32_t i = 0; i < 256; i++) {
    const int32_t a = SIN[(i * 7) & 1023] + (SIN[(i * 19 + 300) & 1023] >> 1) + (SIN[(i * 53 + 77) & 1023] >> 2);
    const int32_t v = (a + 28672) >> 8;
    GRAIN[i] = (uint8_t)clampI(v > 150 ? (v - 150) * 3 : 0, 0, 255);
  }
  for (int32_t y = 0; y < H; y++) WOB[y] = (int16_t)((SIN[(y * 9) & 1023] * 22 + SIN[(y * 23 + 500) & 1023] * 9) >> 14);
  for (int32_t g = 0; g < 256; g++) {
    WOOD[g * 3] = (uint8_t)(178 - ((g * 40) >> 8));
    WOOD[g * 3 + 1] = (uint8_t)(142 - ((g * 40) >> 8));
    WOOD[g * 3 + 2] = (uint8_t)(92 - ((g * 30) >> 8));
  }
  for (int32_t i = 0; i < 256; i++) LT[i] = (uint8_t)(150 + (105 * 3000) / (3000 + 100 * i));
  if (!MEMB) MEMB = (uint8_t*)PFMem::alloc(NMAX * 4 * 2 + NMAX * 4 * 2);
  if (MEMB) {
    NBR = (int16_t*)MEMB;
    ban_ = (int32_t*)(MEMB + NMAX * 4 * 2);
    age_ = (int32_t*)(MEMB + NMAX * 4 * 2 + NMAX * 4);
  }
  inited = false;
  tacc = 0;
  L_ = -1;
  lA = 0x2c1b3c6du;
  lB = 0x91e10da5u;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &contactK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &linesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &heightK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &handicapK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited || linesOf() != L_) {
    inited = true;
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
  const int32_t P = P_;
  const int32_t so = P >= 8 ? 2 : 1;
  const int32_t x0 = MX, x1 = MX + (NX - 1) * P, y0 = MY, y1 = MY + (NY - 1) * P;
  const int32_t lx = 128 + ((SIN[lA >> 22] * 44) >> 14);
  const int32_t ly = 256 + ((SIN[lB >> 22] * 140) >> 14);
  for (int32_t x = 0; x < W; x++) {
    const int32_t d = x * 4 + 2 - lx;
    DX2[x] = d * d;
  }
  const int32_t counting = phase == 1 ? COUNT - phaseT : 0;
  const int32_t mk = P >= 8 ? 2 : P >= 5 ? 1 : 0;
  const int32_t starR = P >= 6 ? 1 : 0;
  for (int32_t y = 0; y < H; y++) {
    const int32_t ry = ROWY[y + 4], dy = DYT[y + 4];
    const int32_t ryS = ROWY[y + 4 - so], dyS = DYT[y + 4 - so];
    const int32_t rowB = ry * NX, rowS = ryS * NX;
    const int32_t wob = WOB[y];
    const int32_t dly = y * 4 + 2 - ly;
    const int32_t dy2 = dly * dly;
    const bool onRow = dy == 0 && y >= y0 && y <= y1;
    const bool inY = y >= y0 && y <= y1;
    for (int32_t x = 0; x < W; x++) {
      const int32_t cx = COLX[x + 4], dx = DXT[x + 4];
      const int32_t pt = rowB + cx;
      const int32_t g = GRAIN[(((x << 4) + wob) >> 2) & 255] * 3;
      const int32_t li = LT[(dy2 + DX2[x]) >> 11];
      int32_t r = WOOD[g], gg = WOOD[g + 1], bb = WOOD[g + 2];
      if ((onRow && x >= x0 && x <= x1) || (dx == 0 && inY && x >= x0 && x <= x1) || (STAR[pt] && dx * dx + dy * dy <= starR)) {
        r = (r * 112) >> 8;
        gg = (gg * 100) >> 8;
        bb = (bb * 92) >> 8;
      }
      const int32_t ps = rowS + COLX[x + 4 - so];
      if (b_[ps] != 0 || lift_[ps] > 0) {
        int32_t sa = SHD[(dyS + 6) * SPAN + DXT[x + 4 - so] + 6];
        if (b_[ps] == 0) sa = (sa * lift_[ps]) / LIFT;
        r -= (r * sa) >> 9;
        gg -= (gg * sa) >> 9;
        bb -= (bb * sa) >> 9;
      }
      if (counting > 0 && b_[pt] == 0 && terr_[pt] != 0 && dx >= -mk && dx <= mk && dy >= -mk && dy <= mk) {
        const int32_t a = counting * 16 > 256 ? 256 : counting * 16;
        const int32_t mr = terr_[pt] == 1 ? 26 : 236;
        const int32_t mb = terr_[pt] == 1 ? 32 : 222;
        r += ((mr - r) * a) >> 8;
        gg += ((mr - gg) * a) >> 8;
        bb += ((mb - bb) * a) >> 8;
      }
      const int32_t s = b_[pt] != 0 ? b_[pt] : lift_[pt] > 0 ? liftC_[pt] : 0;
      if (s != 0) {
        const int32_t k = (dy + 6) * SPAN + dx + 6;
        int32_t a = COV[k];
        if (a > 0) {
          const uint8_t* T = s == 1 ? SBK : SWH;
          int32_t cr = T[k * 3], cg = T[k * 3 + 1], cb = T[k * 3 + 2];
          if (b_[pt] == 0) {
            const int32_t f = lift_[pt];
            a = (a * f) / LIFT;
            const int32_t up = ((LIFT - f) * 40) / LIFT;
            cr += up;
            cg += up;
            cb += up;
          } else if (land_[pt] > 0) {
            const int32_t gl = (SPK[k] * land_[pt] * 5) / LAND;
            cr += gl >> 2;
            cg += gl >> 2;
            cb += gl >> 2;
          }
          r += ((cr - r) * a) >> 8;
          gg += ((cg - gg) * a) >> 8;
          bb += ((cb - bb) * a) >> 8;
        }
      }
      r = (r * li) >> 8;
      gg = (gg * li) >> 8;
      bb = (bb * li) >> 8;
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(gg > 255 ? 255 : gg), (uint8_t)(bb > 255 ? 255 : bb));
    }
  }
  PFCanvas::present();
}

}  // namespace Liberties
