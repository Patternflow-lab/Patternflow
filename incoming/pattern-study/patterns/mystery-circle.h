// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Mystery Circle
// Author:  patternflow-lab
// Lineage: original, pattern round 600; after the spawning circles of the white-spotted pufferfish, Torquigener albomaculosus (Kawase, Okata and Ito, 2013)
// Twin:    incoming/pattern-study/patterns/mystery-circle.js (the JavaScript is the source of truth)
//
// The device's copy of Mystery Circle, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a sine of 4096 steps, the
// angle and radius round a circle's middle for one quadrant, the furrow's
// profile across and down a spoke, the bank, the maze, the ripple, the
// caustic net's sharpness three ways and the tone curve; the quadrant and
// the tone curve come from PFMem, the rest is about 22 KB of statics. A tick
// moves five fish and their mates, forty clouds of sand and the clocks, and
// every eighth tick wears the abandoned circles down. A frame works down the
// panel a row at a time: the sand's height for the next row, from the
// ripple and, where a circle reaches, one quadrant lookup and a blend of
// three spokes, then for each LED of the row before it the slope against
// its neighbours, three sines for the net, and only the fish, clouds and
// shells listed for that row. No libm call runs after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace MysteryCircle {
const char* NAME = "Mystery Circle";
const char* const KNOB_LABELS[4] = {"Depth", "Fish", "Current", "Fins"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t TICK = 16667;
constexpr int32_t WARM = 7800;
constexpr int32_t NF = 5;
constexpr int32_t NN = 8;
constexpr int32_t NSP = 32;
constexpr int32_t NSH = 14;
constexpr int32_t NP = 40;
constexpr int32_t RO[5] = {27, 23, 19, 16, 14};
constexpr int32_t TMN = 4096;
constexpr int32_t KR = 112;
constexpr int32_t PALE = 200;
constexpr int32_t ATAN[14] = {8192, 4836, 2555, 1297, 651, 326, 163, 81, 41, 20, 10, 5, 3, 1};

constexpr int32_t K_SUN[3][3] = {{250, 236, 190}, {120, 205, 188}, {34, 118, 168}};
constexpr int32_t K_AMB[3][3] = {{26, 52, 58}, {10, 40, 58}, {4, 24, 54}};
constexpr int32_t K_CAU[3] = {1000, 460, 80};
constexpr int32_t K_SHD[3] = {170, 120, 40};
constexpr int32_t K_CFQ[3] = {400, 256, 150};
constexpr int32_t K_RIP[3] = {0, 18, 160};
constexpr int32_t K_RMV[3] = {0, 6, 30};
constexpr int32_t K_DRF[3] = {0, 4, 20};
constexpr int32_t K_ERO[3] = {5, 16, 60};
constexpr int32_t K_REL[3] = {36, 256, 600};
constexpr int32_t K_INC[3] = {64, 100, 136};
constexpr int32_t K_PEV[3] = {7, 4, 2};
constexpr int32_t K_PA[3] = {70, 120, 180};

constexpr int32_t ALB[3] = {236, 222, 186};
constexpr int32_t FAL[3] = {240, 176, 100};
constexpr int32_t FEM[3] = {236, 206, 160};
constexpr int32_t SPT[3] = {255, 250, 236};
constexpr int32_t SHL[3] = {255, 250, 240};

constexpr int32_t QN = 34;

static int16_t SN[4097];
static uint16_t* AQ = nullptr;
static uint16_t* RQ = nullptr;
static uint8_t* TM = nullptr;
// the sand's colour by its light, in steps of two
constexpr int32_t NLI = 1056;
static int16_t* LR = nullptr;
static int16_t* LG = nullptr;
static int16_t* LB = nullptr;
static int16_t PR[256];
static int16_t RP[257];
static int16_t BM[64];
static int8_t MZ[1024];
static int16_t RPL[256];
static uint16_t GR[256];
static uint16_t CAT[3][241];
static int32_t CAW[241];
static bool tablesBuilt = false;

struct Fish {
  int32_t on, leave, mode, t, nest;
  int32_t x, y, vx, vy, hd, wp, lift;
  int32_t k, rt, tx, ty, n, pe;
};
struct Nest {
  int32_t on, st, cx, cy, ro, ri, ro16, ri16, inv, n, rot;
  int32_t d[NSP];
  int32_t dm, krun, rrun, inc, runs, mz, egg;
  int32_t sx[NSH], sy[NSH];
  int32_t ns;
  int32_t hw[32];  // how far the circle reaches either side, row by row from its middle
};
struct Puff {
  int32_t on, x, y, vx, vy, r, a;
};
static Fish M[NF], F[NF];
static Nest N[NN];
static Puff P[NP];

static int32_t init = 0, accu = 0, nv = -1, pn = 0;
static uint32_t tk = 0;
static uint32_t rs = 1, cs = 1;
static int32_t dv = 0, cv = 0, fv = 0;
static int32_t tA = 0, tB = 0, tC = 0, tA2 = 0, tB2 = 0, tC2 = 0, rph = 0;
static int32_t cl = 256, clGo = 256, clN = 1800;
// the light of the sand's slope, kept from frame to frame: a quarter of the bands of sixteen rows is worked out again each frame
static uint8_t* SHB = nullptr;
static int32_t shp = -1;

float depthK = 0.0f, fishK = 2.0f, currentK = 0.0f, finsK = 0.06f;  // where the Lab opens them

// the exact integer square root, floor
static int32_t isqrt(int32_t n) {
  if (n <= 0) return 0;
  uint32_t v = (uint32_t)n, r = 0, bit = 1u << 30;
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
  return (int32_t)r;
}

static inline int32_t sinQ(int32_t a) {
  a &= 65535;
  const int32_t i = a >> 4;
  return SN[i] + (((SN[i + 1] - SN[i]) * (a & 15)) >> 4);
}
static inline int32_t cosQ(int32_t a) { return sinQ(a + 16384); }

static inline int32_t at3(const int32_t* A, int32_t v) {
  return v < 0 ? A[0] + (((A[1] - A[0]) * (v + 256)) >> 8) : A[1] + (((A[2] - A[1]) * v) >> 8);
}

// the angle of (x, y) in Q16 turns, by CORDIC
static int32_t angle(int32_t y, int32_t x) {
  int32_t a = 0;
  if (x < 0) {
    x = -x;
    y = -y;
    a = 32768;
  }
  for (int32_t i = 0; i < 14; i++) {
    const int32_t dx = x >> i, dy = y >> i;
    if (y > 0) {
      x += dy;
      y -= dx;
      a += ATAN[i];
    } else {
      x -= dy;
      y += dx;
      a -= ATAN[i];
    }
  }
  return a & 65535;
}

static void tables() {
  if (tablesBuilt) return;
  tablesBuilt = true;
  if (!AQ) AQ = (uint16_t*)PFMem::alloc(QN * QN * sizeof(uint16_t));
  if (!RQ) RQ = (uint16_t*)PFMem::alloc(QN * QN * sizeof(uint16_t));
  if (!TM) TM = (uint8_t*)PFMem::alloc(TMN);
  if (!SHB) SHB = (uint8_t*)PFMem::alloc(W * H);
  if (!LR) LR = (int16_t*)PFMem::alloc(NLI * sizeof(int16_t));
  if (!LG) LG = (int16_t*)PFMem::alloc(NLI * sizeof(int16_t));
  if (!LB) LB = (int16_t*)PFMem::alloc(NLI * sizeof(int16_t));
  for (int32_t i = 0; i < 2048; i++) {
    const int32_t v = i * (2048 - i);
    const int32_t q = (int32_t)(((int64_t)v * 65536) / (5242880 - v));
    SN[i] = (int16_t)q;
    SN[i + 2048] = (int16_t)(-q);
  }
  SN[4096] = SN[0];
  for (int32_t y = 0; y < QN; y++)
    for (int32_t x = 0; x < QN; x++) {
      AQ[y * QN + x] = (uint16_t)(x == 0 && y == 0 ? 0 : angle(y << 10, x << 10));
      RQ[y * QN + x] = (uint16_t)isqrt((x * x + y * y) * 256);
    }
  for (int32_t f = 0; f < 256; f++) {
    const int32_t s = sinQ(((f + 128) & 255) << 7);
    PR[f] = (int16_t)(128 - ((s * s) >> 20));
  }
  for (int32_t s = 0; s <= 256; s++) {
    const int32_t v = sinQ(3277 + ((29491 * s) >> 8)) >> 6;
    const int32_t ramp = s * 6 > 256 ? 256 : s * 6;
    RP[s] = (int16_t)(v < 0 ? 0 : (v * ramp) >> 8);
  }
  for (int32_t j = 0; j < 64; j++) BM[j] = (int16_t)(sinQ(j * 512) >> 6);
  {
    int32_t G[64];
    for (int32_t i = 0; i < 64; i++) {
      uint32_t h = (uint32_t)(i + 101) * 2654435761u;
      h ^= h >> 15;
      h *= 2246822519u;
      G[i] = (int32_t)(h >> 24) - 128;
    }
    for (int32_t y = 0; y < 32; y++)
      for (int32_t x = 0; x < 32; x++) {
        const int32_t gx = x >> 2, gy = y >> 2, fx = x & 3, fy = y & 3;
        const int32_t a = G[(gy & 7) * 8 + (gx & 7)], b = G[(gy & 7) * 8 + ((gx + 1) & 7)];
        const int32_t c = G[((gy + 1) & 7) * 8 + (gx & 7)], d = G[((gy + 1) & 7) * 8 + ((gx + 1) & 7)];
        const int32_t t = a * (4 - fx) + b * fx, u = c * (4 - fx) + d * fx;
        MZ[y * 32 + x] = (int8_t)((t * (4 - fy) + u * fy) >> 4);
      }
  }
  for (int32_t i = 0; i < 256; i++) RPL[i] = (int16_t)(((sinQ(i << 8) - ((sinQ(i << 9) * 3) >> 3)) * 13) >> 4);
  for (int32_t i = 0; i < 256; i++) {
    const int32_t d = i < 128 ? 128 - i : i - 128;
    GR[i] = (uint16_t)(d >= 24 ? 0 : ((24 - d) * (24 - d) * 256) / 576);
  }
  {
    const int32_t E[3] = {16, 8, 3};
    for (int32_t k = 0; k < 3; k++)
      for (int32_t i = 0; i <= 240; i++) {
        int32_t p = 32768;
        const int32_t b = (240 - i) * 32768 / 240;
        for (int32_t e = 0; e < E[k]; e++) p = (p * b) >> 15;
        CAT[k][i] = (uint16_t)(p >> 7);
      }
  }
  for (int32_t i = 0; i < TMN; i++) TM[i] = (uint8_t)(((int64_t)255 * i * i) / ((int64_t)i * i + KR * KR));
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

static void resetFish(Fish& f) {
  f.on = f.leave = f.mode = f.t = 0;
  f.nest = -1;
  f.x = f.y = f.vx = f.vy = f.hd = f.wp = f.lift = 0;
  f.k = f.rt = f.tx = f.ty = f.n = f.pe = 0;
}

// a point on a circle: its middle plus r (Q4 LEDs) along angle a, in Q8 LEDs
static inline int32_t ptx(const Nest& n, int32_t r16, int32_t a) { return (n.cx << 8) + 128 + ((r16 * cosQ(a)) >> 10); }
static inline int32_t pty(const Nest& n, int32_t r16, int32_t a) { return (n.cy << 8) + 128 + ((r16 * sinQ(a)) >> 10); }
// the middle angle of spoke k
static inline int32_t spokeA(const Nest& n, int32_t k) { return (n.rot + ((2 * k + 1) * 32768) / n.n) & 65535; }
// the angle of the ridge after spoke k
static inline int32_t ridgeA(const Nest& n, int32_t k) { return (n.rot + ((k + 1) * 65536) / n.n) & 65535; }

// how far apart two points are, Q8 in and Q4 out
static inline int32_t dist16(int32_t dx, int32_t dy) {
  dx >>= 4;
  dy >>= 4;
  return isqrt(dx * dx + dy * dy);
}

// find room for a new circle; the old ones count for as much as is left of them
static int32_t place(int32_t ro) {
  int32_t best = -9999, bx = 0, by = 0;
  const int32_t mx = (ro * 3) >> 2;
  for (int32_t t = 0; t < 16; t++) {
    const int32_t cx = mx + rndi(W - 2 * mx);
    const int32_t cy = mx + rndi(H - 2 * mx);
    int32_t c = 9999;
    for (int32_t j = 0; j < NN; j++) {
      const Nest& n = N[j];
      if (!n.on) continue;
      const int32_t dx = cx - n.cx, dy = cy - n.cy;
      const int32_t share = n.st == 0 ? 256 : n.dm;
      const int32_t g = isqrt(dx * dx + dy * dy) - ro - ((n.ro * share) >> 8);
      if (g < c) c = g;
    }
    if (c > best) {
      best = c;
      bx = cx;
      by = cy;
    }
  }
  if (best < 2) return -1;
  int32_t i = 0;
  while (i < NN && N[i].on) i++;
  if (i == NN) return -1;
  Nest& n = N[i];
  n.on = 1;
  n.st = 0;
  n.cx = bx;
  n.cy = by;
  n.ro = ro;
  n.ri = (ro * 11) >> 5;
  n.ro16 = ro << 4;
  n.ri16 = n.ri << 4;
  n.inv = (256 << 16) / (n.ro16 - n.ri16);
  n.n = 8 + ((ro * 11) >> 5) + rndi(3);
  if (n.n > NSP) n.n = NSP;
  n.rot = rndi(65536);
  for (int32_t k = 0; k < NSP; k++) n.d[k] = 0;
  n.dm = 0;
  n.krun = -1;
  n.rrun = 0;
  n.runs = 0;
  n.mz = 0;
  n.egg = 0;
  n.ns = 0;
  // the LEDs nearer the middle than ro + 4, exactly
  for (int32_t a = 0; a <= ro + 4; a++) n.hw[a] = a == ro + 4 ? -1 : isqrt((ro + 4) * (ro + 4) - a * a - 1);
  return i;
}

// a fish comes in from beyond the nearer side, level with the circle
static void enter(Fish& f, const Nest& n) {
  const bool left = n.cx < 32 ? (rndi(4) != 0) : (rndi(4) == 0);
  f.x = (left ? -8 : W + 8) << 8;
  f.y = (n.cy + rndi(41) - 20) << 8;
  f.vx = left ? 64 : -64;
  f.vy = 0;
  f.hd = left ? 0 : 32768;
}
static inline bool offside(const Fish& f) {
  return f.x < -12 * 256 || f.x > (W + 12) << 8 || f.y < -12 * 256 || f.y > (H + 12) << 8;
}

// swim toward (tx, ty) at up to sp, Q8 LEDs a tick, easing in the last two LEDs
static int32_t steer(Fish& f, int32_t tx, int32_t ty, int32_t sp) {
  const int32_t dx = tx - f.x, dy = ty - f.y;
  const int32_t d = dist16(dx, dy);
  int32_t wx = 0, wy = 0;
  if (d > 0) {
    const int32_t v = d < 32 ? (sp * d) >> 5 : sp;
    wx = ((dx >> 4) * v) / d;
    wy = ((dy >> 4) * v) / d;
  }
  f.vx += (wx - f.vx) >> 3;
  f.vy += (wy - f.vy) >> 3;
  f.x += f.vx;
  f.y += f.vy;
  const int32_t sp2 = f.vx * f.vx + f.vy * f.vy;
  if (sp2 > 64) {
    const int32_t a = angle(f.vy << 8, f.vx << 8);
    const int32_t dh = ((a - f.hd + 32768) & 65535) - 32768;
    f.hd = (f.hd + (dh >> 2)) & 65535;
  }
  f.wp = (f.wp + 900 + (isqrt(sp2) << 5)) & 65535;
  return d;
}

static void puff(const Fish& f, int32_t big) {
  Puff& p = P[pn];
  pn = (pn + 1) % NP;
  p.on = 1;
  p.x = f.x - ((cosQ(f.hd) * 3) >> 6) + rndi(257) - 128;
  p.y = f.y - ((sinQ(f.hd) * 3) >> 6) + rndi(257) - 128;
  p.vx = rndi(33) - 16;
  p.vy = rndi(33) - 16;
  p.r = 200 + rndi(100);
  p.a = (at3(K_PA, fv) * big) >> 8;
}

// the next spoke: the shallowest of three picked at random
static int32_t nextSpoke(const Nest& n) {
  int32_t k = rndi(n.n);
  for (int32_t t = 0; t < 2; t++) {
    const int32_t j = rndi(n.n);
    if (n.d[j] < n.d[k]) k = j;
  }
  return k;
}

static void male(int32_t i) {
  Fish& f = M[i];
  if (!f.on) return;
  Nest* np = f.nest >= 0 ? &N[f.nest] : nullptr;
  switch (f.mode) {
    case 1: {  // waiting to start a circle
      if (f.leave) {
        f.on = 0;
        return;
      }
      if (--f.t > 0) return;
      const int32_t j = place(RO[nv - 1]);
      if (j < 0) {
        f.t = 60;
        return;
      }
      f.nest = j;
      Nest& m = N[j];
      enter(f, m);
      f.k = rndi(m.n);
      f.mode = 2;
      f.lift = 256;
      return;
    }
    case 2: {  // swimming in to the first spoke
      Nest& n = *np;
      const int32_t a = spokeA(n, f.k), r = n.ro16 + 48;
      if (steer(f, ptx(n, r, a), pty(n, r, a), 110) < 24) {
        f.mode = 3;
        f.rt = r;
        n.krun = f.k;
        n.rrun = r;
        n.inc = at3(K_INC, fv);
      }
      f.lift += (256 - f.lift) >> 4;
      return;
    }
    case 3: {  // a run down the spoke, beating the sand
      Nest& n = *np;
      const int32_t a = spokeA(n, f.k);
      f.rt -= 5;
      steer(f, ptx(n, f.rt, a), pty(n, f.rt, a), 88);
      const int32_t r = dist16(f.x - (n.cx << 8) - 128, f.y - (n.cy << 8) - 128);
      if (r < n.rrun) n.rrun = r;
      f.lift += (40 - f.lift) >> 3;
      if (++f.pe >= at3(K_PEV, fv)) {
        f.pe = 0;
        puff(f, 256);
      }
      if (f.rt <= n.ri16 - 8) {
        int32_t d = n.d[f.k] + n.inc;
        if (d > 256) d = 256;
        n.d[f.k] = d;
        n.krun = -1;
        n.runs++;
        int32_t sum = 0;
        for (int32_t k = 0; k < n.n; k++) sum += n.d[k];
        n.dm = sum / n.n;
        if (n.runs >= 2 * n.n) {
          f.mode = 5;
          f.t = 420;
          f.tx = (n.cx << 8) + 128;
          f.ty = (n.cy << 8) + 128;
        } else {
          f.k = nextSpoke(n);
          f.mode = 4;
        }
      }
      return;
    }
    case 4: {  // back out to the rim, over the circle
      Nest& n = *np;
      const int32_t a = spokeA(n, f.k), r = n.ro16 + 48;
      f.lift += (256 - f.lift) >> 4;
      if (steer(f, ptx(n, r, a), pty(n, r, a), 140) < 32) {
        f.mode = 3;
        f.rt = r;
        n.krun = f.k;
        n.rrun = r;
        n.inc = at3(K_INC, fv);
      }
      return;
    }
    case 5: {  // working the middle into a maze
      Nest& n = *np;
      f.lift += (60 - f.lift) >> 3;
      if (steer(f, f.tx, f.ty, 56) < 16) {
        const int32_t a = rndi(65536);
        const int32_t r = rndi(n.ri16 - 16);
        f.tx = ptx(n, r, a);
        f.ty = pty(n, r, a);
      }
      if (n.mz < 256 && (f.t & 1)) n.mz++;
      if (++f.pe >= at3(K_PEV, fv) * 2) {
        f.pe = 0;
        puff(f, 140);
      }
      if (--f.t <= 0) {
        f.mode = 6;
        f.n = 8 + rndi(NSH - 7);
        f.t = 0;
        const int32_t a = rndi(65536);
        f.tx = ptx(n, n.ro16 + 112, a);
        f.ty = pty(n, n.ro16 + 112, a);
      }
      return;
    }
    case 6: {  // fetching shell for the ridges: out past the bank, then in to a ridge
      Nest& n = *np;
      f.lift += (200 - f.lift) >> 4;
      if (steer(f, f.tx, f.ty, 120) < 20) {
        if (f.t == 0) {
          const int32_t k = rndi(n.n);
          const int32_t a = ridgeA(n, k);
          const int32_t r = n.ri16 + 40 + rndi(n.ro16 - n.ri16 - 64);
          f.tx = ptx(n, r, a);
          f.ty = pty(n, r, a);
          f.t = 1;
        } else {
          if (n.ns < NSH) {
            n.sx[n.ns] = f.tx >> 8;
            n.sy[n.ns] = f.ty >> 8;
            n.ns++;
          }
          f.t = 0;
          if (--f.n <= 0) {
            f.mode = 7;
            f.t = 0;
            Fish& g = F[i];
            g.on = 1;
            g.mode = 1;
            g.nest = f.nest;
            g.lift = 256;
            enter(g, n);
          } else {
            const int32_t a = rndi(65536);
            f.tx = ptx(n, n.ro16 + 112, a);
            f.ty = pty(n, n.ro16 + 112, a);
          }
        }
      }
      return;
    }
    case 7:    // the female is coming: wait in the middle
    case 8: {  // and then guard it
      Nest& n = *np;
      f.lift += (70 - f.lift) >> 4;
      f.t++;
      const int32_t a = (f.t * 300 + i * 13000) & 65535;
      steer(f, ptx(n, 40, a), pty(n, 40, a), 48);
      if (f.mode == 8 && f.t > 480) {
        f.mode = 9;
        n.st = 1;
        const bool left = n.cx >= 32;
        f.tx = (left ? -16 : W + 16) << 8;
        f.ty = f.y + ((rndi(41) - 20) << 8);
      }
      return;
    }
    case 9: {  // leaving the circle for good
      f.lift += (256 - f.lift) >> 4;
      steer(f, f.tx, f.ty, 130);
      if (offside(f)) {
        f.nest = -1;
        f.mode = 1;
        f.t = 120 + rndi(300);
      }
      return;
    }
  }
}

static void female(int32_t i) {
  Fish& g = F[i];
  if (!g.on) return;
  Nest& n = N[g.nest];
  Fish& f = M[i];
  if (g.mode == 1) {
    if (steer(g, (n.cx << 8) + 128, (n.cy << 8) + 128, 100) < 40) {
      g.mode = 2;
      g.t = 0;
    }
    g.lift += (120 - g.lift) >> 4;
  } else if (g.mode == 2) {
    g.t++;
    const int32_t a = (g.t * 300 + i * 13000 + 32768) & 65535;
    steer(g, ptx(n, 40, a), pty(n, 40, a), 48);
    g.lift += (60 - g.lift) >> 4;
    if (n.egg < 256) n.egg++;
    if (g.t > 360) {
      g.mode = 3;
      const bool left = n.cx < 32;
      g.tx = (left ? -16 : W + 16) << 8;
      g.ty = g.y + ((rndi(41) - 20) << 8);
      f.mode = 8;
      f.t = 0;
    }
  } else {
    steer(g, g.tx, g.ty, 120);
    g.lift += (256 - g.lift) >> 4;
    if (offside(g)) {
      g.on = 0;
      g.mode = 0;
    }
  }
}

// set how many fish are about
static void count(int32_t nf) {
  nv = nf;
  for (int32_t i = 0; i < NF; i++) {
    Fish& f = M[i];
    if (i < nf) {
      if (!f.on) {
        resetFish(f);
        f.on = 1;
        f.mode = 1;
        f.t = 10 + rndi(90);
      }
      f.leave = 0;
    } else if (f.on) {
      f.leave = 1;
      if (f.mode >= 2 && f.mode <= 8) {
        if (f.mode == 7 && F[i].on) {
          F[i].mode = 3;
          F[i].tx = -16 * 256;
          F[i].ty = F[i].y;
        }
        Nest& n = N[f.nest];
        n.st = 1;
        n.krun = -1;
        f.mode = 9;
        f.tx = (n.cx >= 32 ? -16 : W + 16) << 8;
        f.ty = f.y;
      } else if (f.mode == 1) {
        f.on = 0;
      }
    }
  }
}

static void tick() {
  for (int32_t i = 0; i < NF; i++) {
    male(i);
    female(i);
  }
  // the lifted sand drifts with the current and settles
  const int32_t drift = at3(K_DRF, cv);
  for (int32_t i = 0; i < NP; i++) {
    Puff& p = P[i];
    if (!p.on) continue;
    p.vx += (drift - p.vx) >> 5;
    p.vy += ((drift >> 2) - p.vy) >> 5;
    p.x += p.vx;
    p.y += p.vy;
    p.r += 4;
    p.a -= 2;
    if (p.a <= 0 || p.x < -2048 || p.x > (W + 8) << 8) p.on = 0;
  }
  // the current wears the abandoned circles down
  tk++;
  if ((tk & 7) == 0) {
    const int32_t er = at3(K_ERO, cv);
    for (int32_t j = 0; j < NN; j++) {
      Nest& n = N[j];
      if (!n.on || n.st == 0) continue;
      int32_t top = 0, sum = 0;
      for (int32_t k = 0; k < n.n; k++) {
        int32_t d = n.d[k];
        d -= ((d * er) >> 12) + 1;
        if (d < 0) d = 0;
        n.d[k] = d;
        sum += d;
        if (d > top) top = d;
      }
      n.dm = sum / n.n;
      n.mz -= (n.mz * er) >> 12;
      if (n.mz > 0) n.mz--;
      n.egg -= (n.egg >> 5) + (n.egg > 0 ? 1 : 0);
      if (n.ns > 0 && rndi(4096) < er * 4) n.ns--;
      if (top < 6) n.on = 0;
    }
  }
  // the caustic net's clocks, and the ripples creeping with the current
  tA = (tA + 157) & 65535;
  tB = (tB - 119) & 65535;
  tC = (tC + 103) & 65535;
  tA2 = (tA2 + 67) & 65535;
  tB2 = (tB2 - 83) & 65535;
  tC2 = (tC2 + 51) & 65535;
  rph = (rph - at3(K_RMV, cv)) & 65535;
  // now and then a cloud over the sun
  if (--clN <= 0) {
    // the sky keeps its own dice, so the knobs never move a cloud
    const uint32_t c = rs;
    rs = cs;
    if (clGo == 256) {
      clGo = 170 + rndi(40);
      clN = 180 + rndi(240);
    } else {
      clGo = 256;
      clN = 1800 + rndi(2400);
    }
    cs = rs;
    rs = c;
  }
  cl += (clGo - cl) >> 5;
  if (cl > 250 && clGo == 256) cl = 256;
}

void setup() { tables(); }

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &depthK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &fishK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &currentK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &finsK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt) return;
  dv = knob256(depthK, -256, 256);
  int32_t nk = (knob256(fishK, 0, 1024) + 128) >> 8;
  if (nk > 4) nk = 4;
  cv = knob256(currentK, -256, 256);
  fv = knob256(finsK, -256, 256);
  if (!init) {
    init = 1;
    tk = 0;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    cs = rnd() | 1u;
    count(nk + 1);
    // the fish began their circles at different times, so the panel opens on circles of every age
    for (int32_t i = 0; i < NF; i++) M[i].t = 10 + i * 1900 + rndi(400);
    for (int32_t t = 0; t < WARM; t++) tick();
    // the sun is out when the panel opens
    cl = 256;
    clGo = 256;
    clN = 1200 + (int32_t)(cs & 1023u);
  }
  if (nk + 1 != nv) count(nk + 1);
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  accu += us;
  while (accu >= TICK) {
    accu -= TICK;
    tick();
  }
}

// ---- the picture ----

static int32_t HA[W + 1], HB[W + 1];  // the sand's height, this row and the next
static int32_t PA[W], PB[W];          // how much paler it is
static int32_t OA[H], OB[W], OC[W + H];  // the caustic net: a sine of each row, of each column, of each diagonal
static int32_t RW[H];  // the ripples' wander along each row
static int32_t RV[W];  // and the ripples on this row
static int32_t RPS[256];  // the ripple's profile at this frame's height
// per frame, things over the sand: fish and their shadows, clouds of sand
static int32_t FX[2 * NF], FY[2 * NF], FC[2 * NF], FS[2 * NF], FW[2 * NF], FO[2 * NF], FT[2 * NF];
static int32_t SXo[2 * NF], SYo[2 * NF];
static int32_t PI2[NP];
static int32_t LST[64];  // what crosses this row
static int32_t SUN[3], AMB[3], HZ[3], CA[3], CS[3], FA[3], FL[3];
// each circle's spoke depths with the first again at the end, and the same with the run in progress dug in
static int16_t DA[NN][NSP + 1], DB[NN][NSP + 1];
static int32_t HO[NN];
// along the row being shaded: the net, the slope's light, the shadow, the light, the colour
static int32_t CR[W], SF[W], LI[W], RR[W], GG[W], BB[W];

// how deep a spoke goes for its fish, 160..255 of what it dug
static inline int32_t JT(const Nest& n, int32_t k) {
  return 160 + (int32_t)(((((uint32_t)(n.rot + k * 977 + 1) * 2654435761u) >> 24) * 96) >> 8);
}

// the height of the sand along row y, before the shading
static void heightRow(int32_t y, int32_t* out, int32_t* pl, int32_t rel) {
  const int32_t ry = RW[y] + y * 900 + rph;
  for (int32_t x = 0; x < W; x++) {
    const int32_t g = (int32_t)(((uint32_t)(y * W + x + 1) * 2654435761u) >> 24);
    const int32_t rv = RPS[((ry + x * 7282) >> 8) & 255];
    RV[x] = rv;
    out[x] = rv + ((g & 7) - 4);
    pl[x] = 0;
  }
  for (int32_t j = 0; j < NN; j++) {
    const Nest& n = N[j];
    if (!n.on) continue;
    const int32_t dy = y - n.cy, ay = dy < 0 ? -dy : dy;
    if (ay > n.ro + 4) continue;
    int32_t x0 = n.cx - n.hw[ay], x1 = n.cx + n.hw[ay];
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    const int16_t* A = DA[j];
    const int16_t* B = DB[j];
    const int32_t rr = n.rrun, nn = n.n, r0 = HO[j], wph = (n.rot * 7) & 65535;
    const int32_t ro16 = n.ro16, ri16 = n.ri16, inv = n.inv, dm = n.dm, row = ay * QN;
    const int32_t mz = (n.mz * rel) >> 8, bk = (dm * rel) >> 8;
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t dx = x - n.cx;
      const int32_t qi = row + (dx < 0 ? -dx : dx);
      const int32_t r16 = RQ[qi];
      int32_t h = 0, cov = dm;
      if (r16 < ri16) {
        // the maze in the middle
        if (mz) h = -((mz * GR[MZ[((y & 31) << 5) | (x & 31)] + 128]) >> 9);
        // fine sand, paler once a third of the digging is done
        const int32_t e = ri16 - r16;
        pl[x] = (((PALE * (dm > 85 ? 256 : dm * 3)) >> 8) * (e > 32 ? 32 : e)) >> 5;
      } else {
        int32_t a = AQ[qi];
        if (dx < 0) a = 32768 - a;
        if (dy < 0) a = 65536 - a;
        a += (SN[((r16 * 300 + a * 3 + wph) >> 4) & 4095] * 700) >> 14;
        // between the middles of spoke k and spoke k + 1
        const int32_t u = ((a - r0) & 65535) * nn;
        const int32_t k = u >> 16, f = (u >> 8) & 255;
        if (r16 < ro16) {
          // behind a fish on its run the furrow is a run deeper already
          const int16_t* D = r16 >= rr ? B : A;
          const int32_t dd = D[k] + (((D[k + 1] - D[k]) * f) >> 8);
          h = (((dd * RP[((r16 - ri16) * inv) >> 16]) >> 8) * PR[f]) >> 7;
        } else {
          const int32_t b = r16 - ro16;
          h = (((bk * BM[b]) >> 8) * (150 + (PR[f] >> 3))) >> 8;
          cov = (dm * (64 - b)) >> 6;
        }
      }
      // the fish's sand has no ripples left in it
      out[x] += h - ((RV[x] * cov) >> 8);
    }
  }
  out[W] = out[W - 1];
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init) {
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  for (int32_t c = 0; c < 3; c++) {
    const int32_t As[3] = {K_SUN[0][c], K_SUN[1][c], K_SUN[2][c]};
    const int32_t Aa[3] = {K_AMB[0][c], K_AMB[1][c], K_AMB[2][c]};
    SUN[c] = (at3(As, dv) * cl) >> 8;
    AMB[c] = at3(Aa, dv);
    CA[c] = ALB[c] * AMB[c];
    CS[c] = ALB[c] * SUN[c];
  }
  // the fish swim nearer the light and keep more of their own colour
  {
    const int32_t sa = ((SUN[0] + SUN[1] + SUN[2]) * 85) >> 8, aa = ((AMB[0] + AMB[1] + AMB[2]) * 85) >> 8;
    for (int32_t c = 0; c < 3; c++) {
      FL[c] = (SUN[c] + sa) >> 1;
      FA[c] = (AMB[c] + aa) >> 1;
    }
  }
  for (int32_t i = 0; i < NLI; i++) {
    const int32_t l = i << 1;
    LR[i] = (int16_t)((CA[0] + ((CS[0] * l) >> 8)) >> 8);
    LG[i] = (int16_t)((CA[1] + ((CS[1] * l) >> 8)) >> 8);
    LB[i] = (int16_t)((CA[2] + ((CS[2] * l) >> 8)) >> 8);
  }
  // the net's sharpness for this depth, times how bright it is under the cloud
  const int32_t kc = (((at3(K_CAU, dv) * cl) >> 8) * cl) >> 8;
  {
    const int32_t w = dv < 0 ? dv + 256 : dv;
    const uint16_t* A = dv < 0 ? CAT[0] : CAT[1];
    const uint16_t* B = dv < 0 ? CAT[1] : CAT[2];
    for (int32_t i = 0; i <= 240; i++) CAW[i] = (((int32_t)A[i] + ((((int32_t)B[i] - (int32_t)A[i]) * w) >> 8)) * kc) >> 8;
  }
  const int32_t rel = at3(K_REL, fv), rip = at3(K_RIP, cv), shd = at3(K_SHD, dv);
  for (int32_t i = 0; i < 256; i++) RPS[i] = (rip * RPL[i]) >> 14;
  // the haze of lifted sand: the sand as the water lights it
  for (int32_t c = 0; c < 3; c++) HZ[c] = (ALB[c] * (AMB[c] + ((SUN[c] * 190) >> 8))) >> 8;
  // the net's mesh: fine and hard in the shallows, broad in deep water
  const int32_t fq = at3(K_CFQ, dv);
  const int32_t qA = (2399 * fq) >> 8, qB = (1982 * fq) >> 8, qC = (1356 * fq) >> 8;
  const int32_t qA2 = (1147 * fq) >> 8, qB2 = (1773 * fq) >> 8, qC2 = (939 * fq) >> 8;
  for (int32_t y = 0; y < H; y++) {
    OA[y] = (sinQ(y * qA2 + tA2) * 22946) >> 14;
    RW[y] = (sinQ(y * 1700 + 9000) * 14000 + sinQ(y * 4100 + 2000) * 6000) >> 14;
  }
  for (int32_t x = 0; x < W; x++) OB[x] = (sinQ(x * qB2 + tB2) * 20860) >> 14;
  for (int32_t j = 0; j < W + H - 1; j++) OC[j] = (sinQ((j - (H - 1)) * qC2 + tC2) * 18774) >> 14;
  // the circles' spokes as they stand this frame
  for (int32_t j = 0; j < NN; j++) {
    const Nest& n = N[j];
    if (!n.on) continue;
    int16_t* A = DA[j];
    int16_t* B = DB[j];
    const int32_t nn = n.n;
    for (int32_t k = 0; k < nn; k++) A[k] = B[k] = (int16_t)((((n.d[k] * rel) >> 8) * JT(n, k)) >> 8);
    if (n.krun >= 0) {
      const int32_t d = n.d[n.krun] + n.inc;
      B[n.krun] = (int16_t)(((((d > 256 ? 256 : d) * rel) >> 8) * JT(n, n.krun)) >> 8);
    }
    A[nn] = A[0];
    B[nn] = B[0];
    HO[j] = (n.rot + 32768 / nn) & 65535;
  }

  // the fish over the sand, and the shadows they throw down and to the right
  int32_t nfh = 0;
  for (int32_t pass = 0; pass < 2; pass++)
    for (int32_t i = 0; i < NF; i++) {
      const Fish& f = pass == 0 ? M[i] : F[i];
      if (!f.on) continue;
      FX[nfh] = f.x;
      FY[nfh] = f.y;
      FC[nfh] = cosQ(f.hd);
      FS[nfh] = sinQ(f.hd);
      FW[nfh] = (sinQ(f.wp) * 90) >> 14;
      FT[nfh] = pass;
      const int32_t lift = f.lift;
      SXo[nfh] = 200 + ((lift * 3) >> 1);
      SYo[nfh] = 300 + ((lift * 7) >> 2);
      FO[nfh] = 256 - (lift >> 2);
      nfh++;
    }
  for (int32_t i = 0; i < NP; i++) {
    const Puff& p = P[i];
    PI2[i] = p.on ? (65536 * 16) / ((p.r * p.r) >> 8) : 0;
  }

  // the sand's slope against the sun, two bands this frame, all of them the first time
  const bool full = shp < 0;
  shp = full ? 0 : (shp + 1) & 3;
  for (int32_t band = 0; band < (H >> 4); band++) {
    if (!full && (band & 3) != shp) continue;
    const int32_t y0 = band << 4;
    for (int32_t y = y0; y <= y0 + 16; y++) {
      // this row's height, and the slope of the row before it
      int32_t* cur = (y & 1) == 0 ? HA : HB;
      int32_t* prv = (y & 1) == 0 ? HB : HA;
      int32_t* pc = (y & 1) == 0 ? PA : PB;
      const int32_t* pp = (y & 1) == 0 ? PB : PA;
      if (y < H) heightRow(y, cur, pc, rel);
      else
        for (int32_t x = 0; x <= W; x++) cur[x] = prv[x];
      if (y == y0) continue;
      uint8_t* row = SHB + (y - 1) * W;
      for (int32_t x = 0; x < W; x++) {
        const int32_t h = prv[x];
        const int32_t sh = 256 + pp[x] + (((prv[x + 1] - h) + (cur[x] - h)) << 1);
        row[x] = (uint8_t)((sh < 24 ? 24 : sh > 480 ? 480 : sh) >> 1);
      }
    }
  }

  for (int32_t yy = 0; yy < H; yy++) {
    const int32_t yc = (yy << 8) + 128;
    const uint8_t* shr = SHB + yy * W;
    // the net, and the sand lit by it and by its slope
    const int32_t ab = yy * qC + tC, ay = yy * qB + tB, a0 = OA[yy] + tA, oc = H - 1 - yy;
    for (int32_t x = 0; x < W; x++) {
      int32_t sum = SN[((a0 + x * qA) >> 4) & 4095] + SN[((ay + OB[x]) >> 4) & 4095] + SN[((ab + x * qC + OC[x + oc]) >> 4) & 4095];
      if (sum < 0) sum = -sum;
      const int32_t cau = CAW[(sum * 5) >> 10];
      CR[x] = cau;
      const int32_t li = ((110 + cau) * shr[x]) >> 7, j = li >> 1;
      LI[x] = li;
      RR[x] = LR[j];
      GG[x] = LG[j];
      BB[x] = LB[j];
    }
    // shadows of the fish
    int32_t nl = 0;
    for (int32_t i = 0; i < nfh; i++) {
      const int32_t sy = FY[i] + SYo[i];
      if ((sy - yc < 1560 && yc - sy < 1560) || (FY[i] - yc < 1900 && yc - FY[i] < 1900)) LST[nl++] = i;
    }
    const int32_t fe = nl;
    if (fe > 0) {
      for (int32_t x = 0; x < W; x++) SF[x] = 256;
      int32_t s0 = W, s1 = -1;
      for (int32_t q = 0; q < fe; q++) {
        const int32_t i = LST[q];
        const int32_t py = yc - FY[i] - SYo[i];
        if (py > 1560 || py < -1560) continue;
        const int32_t cx = FX[i] + SXo[i], fc = FC[i], fs = FS[i], fo = FO[i];
        int32_t x0 = (cx - 1433) >> 8, x1 = (cx + 1432) >> 8;
        if (x0 < 0) x0 = 0;
        if (x1 > W - 1) x1 = W - 1;
        if (x0 < s0) s0 = x0;
        if (x1 > s1) s1 = x1;
        const int32_t pu = py * fs, pv = py * fc;
        for (int32_t x = x0; x <= x1; x++) {
          const int32_t px = (x << 8) + 128 - cx;
          const int32_t u = (px * fc + pu) >> 14, v = (pv - px * fs) >> 14;
          const int32_t e = (((u * u) >> 8) * 1960 + ((v * v) >> 8) * 3920) >> 16;
          if (e < 256) SF[x] -= ((((256 - e) * shd) >> 8) * fo) >> 8;
        }
      }
      for (int32_t x = s0; x <= s1; x++) {
        int32_t sf = SF[x];
        if (sf == 256) continue;
        if (sf < 40) SF[x] = sf = 40;
        const int32_t li = (LI[x] * sf) >> 8, j = li >> 1;
        LI[x] = li;
        RR[x] = LR[j];
        GG[x] = LG[j];
        BB[x] = LB[j];
      }
    }
    // shells on the ridges
    for (int32_t j = 0; j < NN; j++) {
      const Nest& n = N[j];
      if (!n.on) continue;
      for (int32_t k = 0; k < n.ns; k++) {
        if (n.sy[k] != yy) continue;
        for (int32_t x = n.sx[k]; x <= n.sx[k] + 1; x++) {
          if (x < 0 || x >= W) continue;
          const int32_t l2 = x == n.sx[k] ? LI[x] + 120 : LI[x];
          RR[x] = (SHL[0] * (AMB[0] + ((SUN[0] * l2) >> 8))) >> 8;
          GG[x] = (SHL[1] * (AMB[1] + ((SUN[1] * l2) >> 8))) >> 8;
          BB[x] = (SHL[2] * (AMB[2] + ((SUN[2] * l2) >> 8))) >> 8;
        }
      }
    }
    // clouds of lifted sand
    for (int32_t i = 0; i < NP; i++) {
      const Puff& p = P[i];
      if (!p.on) continue;
      const int32_t dy = yc - p.y;
      if (dy >= p.r || -dy >= p.r) continue;
      int32_t x0 = (p.x - p.r + 127) >> 8, x1 = (p.x + p.r - 128) >> 8;
      if (x0 < 0) x0 = 0;
      if (x1 > W - 1) x1 = W - 1;
      const int32_t dy2 = dy * dy, pi = PI2[i], pa = p.a;
      for (int32_t x = x0; x <= x1; x++) {
        const int32_t dx = (x << 8) + 128 - p.x;
        const int32_t e = (((dx * dx + dy2) >> 8) * pi) >> 12;
        if (e >= 256) continue;
        const int32_t al = ((256 - e) * pa) >> 8;
        RR[x] += ((HZ[0] - RR[x]) * al) >> 8;
        GG[x] += ((HZ[1] - GG[x]) * al) >> 8;
        BB[x] += ((HZ[2] - BB[x]) * al) >> 8;
      }
    }
    // the fish themselves
    for (int32_t q = 0; q < fe; q++) {
      const int32_t i = LST[q];
      const int32_t py = yc - FY[i];
      if (py > 1900 || py < -1900) continue;
      const int32_t fx = FX[i], fc = FC[i], fs = FS[i], fw = FW[i];
      int32_t x0 = (fx - 1773) >> 8, x1 = (fx + 1772) >> 8;
      if (x0 < 0) x0 = 0;
      if (x1 > W - 1) x1 = W - 1;
      const int32_t pu = py * fs, pv = py * fc;
      for (int32_t x = x0; x <= x1; x++) {
        const int32_t px = (x << 8) + 128 - fx;
        const int32_t u = (px * fc + pu) >> 14, v = (pv - px * fs) >> 14;
        int32_t al = 0, kind = 0;
        const int32_t e = (((u * u) >> 8) * 3000 + ((v * v) >> 8) * 6800) >> 16;
        if (e < 256) {
          al = 256;
          kind = e < 200 ? 1 : 4;
          // two eyes on top, toward the front
          const int32_t ex = u - 540, ey = (v < 0 ? -v : v) - 345;
          if (ex * ex + ey * ey < 31000) {
            kind = 3;
          } else {
            const uint32_t hh = ((uint32_t)(((u + 2048) >> 8) * 37 + ((v + 2048) >> 8)) * 2654435761u) >> 28;
            if (hh < 3 && FT[i] == 0) kind = 2;
          }
        } else if (u < -1060 && u > -1800) {
          // the tail, wagging
          const int32_t w = v - ((fw * (-u - 1060)) >> 8);
          const int32_t half = ((-u - 900) * 160) >> 8;
          if (w < half && -w < half) {
            al = 220;
            kind = 1;
          }
        }
        if (al == 0) continue;
        const int32_t* C = FT[i] == 1 ? FEM : kind == 2 ? SPT : FAL;
        const int32_t fl = (((290 + ((CR[x] * 3) >> 2)) * SF[x]) >> 8) + ((190 - e) >> 2);
        int32_t fr = (C[0] * (FA[0] + ((FL[0] * fl) >> 8))) >> 8;
        int32_t fg = (C[1] * (FA[1] + ((FL[1] * fl) >> 8))) >> 8;
        int32_t fb = (C[2] * (FA[2] + ((FL[2] * fl) >> 8))) >> 8;
        if (kind == 3) {
          fr = (fr * 60) >> 8;
          fg = (fg * 60) >> 8;
          fb = (fb * 70) >> 8;
        } else if (kind == 4) {
          // the rim, darker, so the fish stands off the net
          fr = (fr * 110) >> 8;
          fg = (fg * 110) >> 8;
          fb = (fb * 110) >> 8;
        }
        RR[x] += ((fr - RR[x]) * al) >> 8;
        GG[x] += ((fg - GG[x]) * al) >> 8;
        BB[x] += ((fb - BB[x]) * al) >> 8;
      }
    }
    // every value above stays inside 0..2400, so the tone curve needs no clamp
    for (int32_t x = 0; x < W; x++) PFCanvas::setPixel(x, yy, TM[RR[x]], TM[GG[x]], TM[BB[x]]);
  }
  PFCanvas::present();
}

}  // namespace MysteryCircle
