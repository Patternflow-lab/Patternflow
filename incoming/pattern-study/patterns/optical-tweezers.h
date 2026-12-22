// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Optical Tweezers
// Author:  patternflow-lab
// Lineage: optical tweezers (Arthur Ashkin, first trapped particles 1970, Nobel prize 2018, years from memory) and holographic trap arrays; the bead and trap simulation and the drawing original, pattern round 348
// Twin:    incoming/pattern-study/patterns/optical-tweezers.js (the JavaScript is the source of truth)
//
// The device's copy of Optical Tweezers, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The simulation is integers at 1/256 LED, 60 steps a second from a
// microsecond clock: 28 beads against up to 24 traps (672 distance tests a
// step), 378 bead pairs, and 57 random words, two a bead and one for the
// knock. The trap positions are 24 slots of a formation evaluated from a
// sine table, glided to the next formation slot by slot. The frame is a 24 KB
// buffer from PFMem: the field is copied in from an 8 KB one-byte-a-LED
// table, then each trap lays a halo, each bead a sprite read from a table by
// squared distance (about 200 LEDs a bead, a third of them skipped as
// outside), each trap a cross read from two one-dimensional tables, and the
// buffer goes out through setPixel. A LED in a sprite costs two multiplies for
// the distance, one table read and three multiplies for the colour. libm runs
// only in setup(), to build the sprite tables; the sine and the field are
// integer sums. Nothing is allocated after setup(), and the statics come to
// about 15 KB. The first update places the beads and the traps (a few
// thousand integer tests, once); nothing runs ahead after that.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace OpticalTweezers {
const char* NAME = "Optical Tweezers";
const char* const KNOB_LABELS[4] = {"Traps", "Stiffness", "Swirl", "Reshape"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64, H = 128;
constexpr int NB = 28;  // beads
constexpr int NT = 24;  // trap slots
constexpr int STEP_US = 16666;
constexpr int XMAX = W * 256, YMAX = H * 256;
constexpr int RL = 1152;  // a trap is linear to 4.5 LEDs
constexpr int CAPR = 3456;  // and reaches 13.5
constexpr int CAPR2 = CAPR * CAPR;
constexpr int KICKP = 48;  // knocks, of 4096 a step
constexpr int FLOWK = 21;  // the drift of the water: 1.2 LEDs a second at its strongest
constexpr int32_t ONE = 16777216;

// knobs, opening where the Lab opens them
float traps = 8.0f;
float stiffness = 2.0f;
float swirl = 0.0f;
float reshape = 0.06f;

static const int RADQ[3] = {640, 832, 1024};  // bead radius, Q8
static const int MU[3] = {333, 256, 208};  // mobility of the three sizes, Q8
static const int SIGK[3] = {825, 724, 652};  // thermal kick, summed bytes to Q8 LED, over 1024
static const int LEN[4] = {1103, 1311, 1537, 126};
static const int OFF[4] = {0, 1103, 2414, 3951};
static const int R16[4] = {133, 145, 157, 45};
static const float PRAD[4] = {8.3f, 9.05f, 9.8f, 2.8f};
static const float BRAD[4] = {2.5f, 3.25f, 4.0f, 0.0f};
constexpr int TBL = 3951 + 126;
constexpr int HLEN = 1475;
static const int HRAD[5] = {133, 145, 157, 45, 154};
static const int HLN[5] = {1103, 1311, 1537, 126, 1475};
static const int HOFF[5] = {0, 134, 280, 438, 484};
static const uint8_t COLS[4][3] = {{20, 225, 255}, {70, 255, 80}, {255, 40, 205}, {255, 165, 18}};
static const int TRAIL_A[4] = {150, 110, 76, 48};

int16_t QS[1025];  // a quadrant of a sine, Q14
int HX[NT], HY[NT];  // hexagonal lattice, nearest first, in spacings Q8
int SQ[NT];  // sqrt(i + 0.5), Q8
uint8_t ROWI[NT];
uint8_t BA[TBL], BK[TBL], BW[TBL];  // bead sprites: how much colour, how bright, how much white
uint8_t HALO[HLEN];
uint8_t ARMT[128], THIK[64];
uint8_t HWT[639];  // for each sprite and row of it, its widest reach plus one, in sixteenths of a LED (0: none)
uint8_t* BGL = nullptr;  // the field, one byte a LED, from PFMem
uint8_t* FB = nullptr;  // the frame being built, from PFMem

// the state
bool ready = false;
int acc = 0;
int kn[4] = {0, 0, 128, 0};
int nT = 2048, nEff = 2048, kStep = 0, sw = 0, spread = 0;
int kA = 0, kB = 0, alpha = 0, hold = 0;
bool morphing = false;
uint32_t th = 0, f1 = 0x3c1d5e77u, f2 = 0x7a2b9d01u, f3 = 0xc4e86f13u;
uint32_t p1 = 0x13579bdfu, p2 = 0x2468ace0u, p3 = 0x0f1e2d3cu, p4 = 0x9abcdef0u, p5 = 0x55aa33ccu, p6 = 0x71c3e5a7u;
int bx[NB], by[NB];
uint8_t bsz[NB], bcol[NB], held[NB], flashT[NB], cool[NB];
int trx[NB * 5], tryy[NB * 5];
int trN = 0;
int tx[NT], ty[NT], tw[NT];
int qa[NT * 2], qb[NT * 2];
int na = 0;
int8_t bt[NB];
int bd[NB];
int8_t occ[NT];
int occD[NT];

// ---- helpers -------------------------------------------------------------------

static inline int32_t mulq(int32_t a, int32_t b) { return (int32_t)(((int64_t)a * b) >> 24); }
static inline int isqrt(int32_t n) {
  uint32_t x = (uint32_t)n, r = 0, b = 1u << 30;
  while (b > x) b >>= 2;
  while (b) {
    if (x >= r + b) {
      x -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return (int)r;
}
// sine of i, 4096 steps a turn
static inline int sinI(int i) {
  i &= 4095;
  const bool neg = i >= 2048;
  int q = neg ? i - 2048 : i;
  if (q > 1024) q = 2048 - q;
  return neg ? -QS[q] : QS[q];
}
static inline int SINT(int a) { return sinI(a >> 4); }  // a in Q16 turns
static inline int COST(int a) { return sinI((a >> 4) + 1024); }
static inline uint32_t rnd32() { return esp_random(); }
// four bytes summed: mean 510, spread 148
static inline int gauss(uint32_t r) { return (int)(r & 255) + (int)((r >> 8) & 255) + (int)((r >> 16) & 255) + (int)(r >> 24) - 510; }
static inline float clamp01f(float v) { return v < 0.0f ? 0.0f : (v > 1.0f ? 1.0f : v); }
static inline int q256(float v, float lo, float hi) {
  const int u = PFMath::ifloor((v - lo) * (256.0f / (hi - lo)) + 0.5f);
  return u < 0 ? 0 : (u > 256 ? 256 : u);
}

// ---- the formation ----------------------------------------------------------------

// The slots of one formation, in LEDs from its centre (Q8), for nq traps (Q8 count).
void formation(int kind, int nq, int* out, int n) {
  const int cn = nq < 2048 ? 2048 : (nq > 4608 ? 4608 : nq);
  const int s = 3584 - ((cn - 2048) >> 1);  // spacing: 14 LEDs at 8 traps down to 9 at 18
  if (kind == 0) {
    // concentric rings: up to 18 on the outer, the rest inside
    const int no = nq < 4608 ? nq : 4608;
    int Ro = (((s * no) >> 8) * 10430) >> 16;
    if (Ro < 1152) Ro = 1152;
    const int ni = nq > 4608 ? nq - 4608 : 256;
    int Ri = (((2304 * ni) >> 8) * 10430) >> 16;
    if (Ri < 1152) Ri = 1152;
    for (int i = 0; i < n; i++) {
      int a, R;
      if (i < 18) {
        a = (i * 16777216) / no;
        R = Ro;
      } else {
        a = ((2 * (i - 18) + 1) * 8388608) / ni;
        R = Ri;
      }
      out[2 * i] = (R * COST(a)) >> 14;
      out[2 * i + 1] = (R * SINT(a)) >> 14;
    }
  } else if (kind == 1) {
    for (int i = 0; i < n; i++) {
      out[2 * i] = (HX[i] * s) >> 8;
      out[2 * i + 1] = (HY[i] * s) >> 8;
    }
  } else if (kind == 2) {
    const int sr = s < 2560 ? s : 2560;
    const int rowsQ = nq / 6;
    const int ry = (sr * 222) >> 8;
    for (int i = 0; i < n; i++) {
      const int r = ROWI[i];
      const int c = i - r * 6;
      out[2 * i] = (((c * 256 - 640) * sr) >> 8) + ((r & 1) ? (sr >> 2) : -(sr >> 2));
      out[2 * i + 1] = (((r * 256 - ((rowsQ - 256) >> 1)) * ry) >> 8);
    }
  } else if (kind == 3) {
    const int rs = (s * 134) >> 8;
    for (int i = 0; i < n; i++) {
      const int rr = (SQ[i] * rs) >> 8;
      const int a = (i * 25031) & 65535;
      out[2 * i] = (rr * COST(a)) >> 14;
      out[2 * i + 1] = (rr * SINT(a)) >> 14;
    }
  } else {
    const int nout = (nq + 256) >> 1;
    const int nin = nq >> 1;
    int Ri = (((s * nin) >> 8) * 10430) >> 16;
    if (Ri < 1152) Ri = 1152;
    int Ro = (((s * nout) >> 8) * 10430) >> 16;
    const int Rm = Ri + ((s * 230) >> 8);
    if (Ro < Rm) Ro = Rm;
    for (int i = 0; i < n; i++) {
      const int k = i >> 1;
      int a, R;
      if (i & 1) {
        a = ((2 * k + 1) * 8388608) / nin;
        R = Ri;
      } else {
        a = (k * 16777216) / nout;
        R = Ro;
      }
      out[2 * i] = (R * COST(a)) >> 14;
      out[2 * i + 1] = (R * SINT(a)) >> 14;
    }
  }
}

void computeTraps() {
  const int nq = nEff;
  const int n = ((nq + 255) >> 8) < NT ? ((nq + 255) >> 8) : NT;
  na = n;
  formation(kA, nq, qa, n);
  int* q = qa;
  if (morphing) {
    formation(kB, nq, qb, n);
    const int al = alpha;
    for (int i = 0; i < n; i++) {
      int e16 = ((al * 435) >> 8) - i * 1911;
      e16 = e16 < 0 ? 0 : (e16 > 65536 ? 65536 : e16);
      const int s8 = e16 >> 8;
      const int e = (s8 * s8 * (768 - 2 * s8)) >> 16;
      const int ax = q[2 * i], ay = q[2 * i + 1];
      const int dx = qb[2 * i] - ax, dy = qb[2 * i + 1] - ay;
      const int bump = SINT(e * 128);
      q[2 * i] = ax + ((dx * e) >> 8) + ((((-dy * bump) >> 14) * 52) >> 8);
      q[2 * i + 1] = ay + ((dy * e) >> 8) + ((((dx * bump) >> 14) * 52) >> 8);
    }
  }
  int maxR2 = 0;
  for (int i = 0; i < n; i++) {
    const int r2 = q[2 * i] * q[2 * i] + q[2 * i + 1] * q[2 * i + 1];
    if (r2 > maxR2) maxR2 = r2;
  }
  const int Rf = isqrt(maxR2);
  int Ax = 8192 - Rf - 1280;
  if (Ax < 0) Ax = 0;
  int Ay = 16384 - ((Rf * 371) >> 8) - 1280;
  if (Ay < 0) Ay = 0;
  const int m1 = (sinI((int)(p1 >> 20)) * 11469 + sinI((int)(p3 >> 20)) * 4915) >> 14;
  const int m2 = (sinI((int)(p2 >> 20)) * 12288 + sinI((int)(p4 >> 20)) * 4096) >> 14;
  const int cx = 8192 + ((Ax * m1) >> 14);
  const int cy = 16384 + ((Ay * m2) >> 14);
  const int sway = ((sinI((int)(p5 >> 20)) * 3000) >> 14) + ((sinI((int)(p6 >> 20)) * 1300) >> 14);
  const int ang = (int)((th >> 16) + (uint32_t)sway) & 65535;
  const int c = COST(ang), sn = SINT(ang);
  for (int i = 0; i < NT; i++) {
    const int w = nq - i * 256;
    tw[i] = w < 0 ? 0 : (w > 256 ? 256 : w);
    if (i >= n) continue;
    const int qx = q[2 * i], qy = q[2 * i + 1];
    const int rx = (qx * c - qy * sn) >> 14;
    const int ry = (qx * sn + qy * c) >> 14;
    int px = cx + rx;
    int py = cy + ((ry * 371) >> 8);
    px = px < 1024 ? 1024 : (px > XMAX - 1024 ? XMAX - 1024 : px);
    py = py < 1024 ? 1024 : (py > YMAX - 1024 ? YMAX - 1024 : py);
    tx[i] = px;
    ty[i] = py;
  }
}

static inline int holdTime(int k4) {
  const int u = 256 - k4;
  const int u2 = (u * u) >> 8;
  const int u4 = (u2 * u2) >> 8;
  return 2500000 + u4 * 546875;
}

// ---- the beads ---------------------------------------------------------------------

void init() {
  // sizes and colours first, then the traps and the beads they hold
  for (int b = 0; b < NB; b++) {
    const uint32_t r = rnd32();
    bcol[b] = (uint8_t)((r >> 28) & 3);
    const int z = (int)((r >> 20) & 7);
    bsz[b] = z < 3 ? 0 : (z < 6 ? 1 : 2);
    held[b] = 0;
    flashT[b] = 0;
    cool[b] = 0;
  }
  kA = (int)((rnd32() >> 16) % 5u);
  kB = kA;
  nEff = nT;
  th = 0;
  morphing = false;
  alpha = 0;
  computeTraps();
  {
    const uint32_t r = rnd32();
    const int f = 51 + (((int)(r >> 24) * 128) >> 8);
    int h = (holdTime(kn[3]) >> 8) * f;
    const int capH = 6000000 + (int)((r >> 16) & 255) * 31250;
    if (h > capH) h = capH;
    hold = h;
  }
  int nb = 0;
  for (int t = 0; t < na && nb < NB; t++) {
    const uint32_t r = rnd32();
    if ((r & 3) == 0) continue;
    const int gx = gauss(rnd32());
    const int gy = gauss(rnd32());
    bx[nb] = tx[t] + ((gx * spread) >> 10);
    by[nb] = ty[t] + ((gy * spread) >> 10);
    held[nb] = (uint8_t)(t + 1);
    nb++;
  }
  for (int b = nb; b < NB; b++) {
    const int m = RADQ[bsz[b]] + 256;
    int x = 0, y = 0;
    for (int tries = 0; tries < 30; tries++) {
      const uint32_t rx = rnd32();
      const uint32_t ry = rnd32();
      x = m + (int)((rx >> 8) % (uint32_t)(XMAX - 2 * m));
      y = m + (int)((ry >> 8) % (uint32_t)(YMAX - 2 * m));
      bool ok = true;
      for (int c = 0; c < b && ok; c++) {
        const int dx = bx[c] - x, dy = by[c] - y;
        if (dx * dx + dy * dy < 3072 * 3072) ok = false;
      }
      for (int t = 0; t < na && ok; t++) {
        const int dx = tx[t] - x, dy = ty[t] - y;
        if (dx * dx + dy * dy < 1792 * 1792) ok = false;
      }
      if (ok) break;
    }
    bx[b] = x;
    by[b] = y;
  }
  for (int b = 0; b < NB; b++)
    for (int k = 0; k < 5; k++) {
      trx[b * 5 + k] = bx[b];
      tryy[b * 5 + k] = by[b];
    }
  ready = true;
}

void step() {
  th += (uint32_t)((int32_t)STEP_US * (sw * 15));
  p1 += (uint32_t)STEP_US * 81u;
  p2 += (uint32_t)STEP_US * 48u;
  p3 += (uint32_t)STEP_US * 148u;
  p4 += (uint32_t)STEP_US * 105u;
  p5 += (uint32_t)STEP_US * 139u;
  p6 += (uint32_t)STEP_US * 75u;
  f1 += (uint32_t)STEP_US * 70u;
  f2 += (uint32_t)STEP_US * 91u;
  f3 += (uint32_t)STEP_US * 59u;
  const int fa1 = sinI((int)(f1 >> 20)), fa2 = sinI((int)(f2 >> 20)), fa3 = sinI((int)(f3 >> 20));

  // the count of traps slews toward the knob, 3 a second
  if (nEff < nT) nEff = (nEff + 13 < nT) ? nEff + 13 : nT;
  else if (nEff > nT) nEff = (nEff - 13 > nT) ? nEff - 13 : nT;

  // the formation: wait, then glide to another
  const int T = holdTime(kn[3]);
  if (!morphing) {
    const int cap = T + (T >> 1);
    if (hold > cap) hold = cap;
    hold -= STEP_US;
    if (hold <= 0) {
      const uint32_t r = rnd32();
      kB = (kA + 1 + (int)((r >> 8) % 4u)) % 5;
      morphing = true;
      alpha = 0;
      const int f = 141 + (int)(((r & 255) * 230) >> 8);
      hold = (T >> 8) * f;
    }
  } else {
    const int tm = 4200000 - kn[3] * 10547;
    alpha += (65536 * STEP_US) / tm;
    if (alpha >= 65536) {
      kA = kB;
      morphing = false;
      alpha = 0;
    }
  }
  computeTraps();

  // a knock now and then
  const uint32_t rK = rnd32();
  if ((int)(rK & 4095) < KICKP) {
    const int kb = (int)((rK >> 12) & 31);
    if (kb < NB) {
      const int a = (int)(rK >> 20) << 4;
      const int mag = 1280 + (int)((rK >> 17) & 7) * 307;
      bx[kb] += (mag * COST(a)) >> 14;
      by[kb] += (mag * SINT(a)) >> 14;
    }
  }

  // who is nearest to whom
  for (int t = 0; t < na; t++) {
    occ[t] = -1;
    occD[t] = CAPR2;
  }
  for (int b = 0; b < NB; b++) {
    bt[b] = -1;
    int best = CAPR2;
    const int x = bx[b], y = by[b];
    for (int t = 0; t < na; t++) {
      if (tw[t] < 64) continue;
      const int dx = tx[t] - x;
      if (dx >= CAPR || dx <= -CAPR) continue;
      const int dy = ty[t] - y;
      if (dy >= CAPR || dy <= -CAPR) continue;
      const int d2 = dx * dx + dy * dy;
      if (d2 >= CAPR2) continue;
      if (d2 < best) {
        best = d2;
        bt[b] = (int8_t)t;
      }
      if (d2 < occD[t]) {
        occD[t] = d2;
        occ[t] = (int8_t)b;
      }
    }
    bd[b] = best;
  }

  const int kS = kStep;
  for (int b = 0; b < NB; b++) {
    const int sz = bsz[b];
    int x = bx[b], y = by[b];
    const int t = bt[b];
    if (t >= 0 && occ[t] == b) {
      const int dx = tx[t] - x, dy = ty[t] - y;
      const int d = isqrt(bd[b]);
      int ks = (kS * MU[sz]) >> 8;
      if (ks > 60000) ks = 60000;
      ks = (ks * tw[t]) >> 8;
      int fx = (dx * ks) >> 16;
      int fy = (dy * ks) >> 16;
      if (d > RL) {
        const int taper = 65536 - ((d - RL) * 32768) / RL;
        const int g = (RL * taper) / d;
        fx = (fx * g) >> 16;
        fy = (fy * g) >> 16;
      }
      x += fx;
      y += fy;
      if (held[b] == 0) {
        if (d < 666) {
          held[b] = (uint8_t)(t + 1);
          if (cool[b] == 0) {
            flashT[b] = 24;
            cool[b] = 90;
          }
        }
      } else if (d > 1664) {
        held[b] = 0;
        if (cool[b] == 0) {
          flashT[b] = 24;
          cool[b] = 90;
        }
      } else {
        held[b] = (uint8_t)(t + 1);
      }
    } else if (held[b] != 0) {
      held[b] = 0;
      if (cool[b] == 0) {
        flashT[b] = 24;
        cool[b] = 90;
      }
    }
    // the water drifts slowly in three stream modes that fade in and out and turn over
    const int sx1 = SINT(2 * x), cx1 = COST(2 * x), sx2 = SINT(4 * x), cx2 = COST(4 * x);
    const int sy1 = SINT(y), cy1 = COST(y), sy2 = SINT(2 * y), cy2 = COST(2 * y);
    const int fu = ((((sx1 * cy1) >> 14) * fa1) >> 14) + ((((sx1 * cy2) >> 14) * fa2) >> 14) + ((((sx2 * cy1) >> 14) * fa3) >> 14);
    const int fv = ((((cx1 * sy1) >> 14) * fa1) >> 13) + ((((cx1 * sy2) >> 14) * fa2) >> 14) + ((((cx2 * sy1) >> 14) * fa3) >> 12);
    x += (fu * FLOWK + 32768) >> 16;
    y -= (fv * FLOWK + 32768) >> 16;
    const int g1 = gauss(rnd32());
    const int g2 = gauss(rnd32());
    x += (g1 * SIGK[sz] + 512) >> 10;
    y += (g2 * SIGK[sz] + 512) >> 10;
    bx[b] = x;
    by[b] = y;
  }

  // beads push each other apart
  for (int b = 0; b < NB - 1; b++) {
    for (int c = b + 1; c < NB; c++) {
      const int dmin = ((RADQ[bsz[b]] + RADQ[bsz[c]]) * 15) >> 4;
      int dx = bx[c] - bx[b];
      if (dx >= dmin || dx <= -dmin) continue;
      int dy = by[c] - by[b];
      if (dy >= dmin || dy <= -dmin) continue;
      const int d2 = dx * dx + dy * dy;
      if (d2 >= dmin * dmin) continue;
      int d = isqrt(d2);
      if (d == 0) {
        dx = 1;
        dy = 0;
        d = 1;
      }
      const int push = ((dmin - d) * 80) >> 8;
      const int px = (dx * push) / d;
      const int py = (dy * push) / d;
      bx[b] -= px;
      by[b] -= py;
      bx[c] += px;
      by[c] += py;
    }
  }

  // walls reflect, flashes fade, trails take a sample every fourth step
  trN = (trN + 1) & 3;
  for (int b = 0; b < NB; b++) {
    const int m = RADQ[bsz[b]] + 256;
    int x = bx[b], y = by[b];
    if (x < m) x = 2 * m - x;
    else if (x > XMAX - m) x = 2 * (XMAX - m) - x;
    if (y < m) y = 2 * m - y;
    else if (y > YMAX - m) y = 2 * (YMAX - m) - y;
    x = x < m ? m : (x > XMAX - m ? XMAX - m : x);
    y = y < m ? m : (y > YMAX - m ? YMAX - m : y);
    bx[b] = x;
    by[b] = y;
    if (flashT[b] > 0) flashT[b]--;
    if (cool[b] > 0) cool[b]--;
    if (trN == 0) {
      const int o = b * 5;
      for (int k = 4; k > 0; k--) {
        trx[o + k] = trx[o + k - 1];
        tryy[o + k] = tryy[o + k - 1];
      }
      trx[o] = x;
      tryy[o] = y;
    }
  }
}

// ---- setup -----------------------------------------------------------------------

void setup() {
  // sine in Q14 from an integer series: x - x^3/6 + ..., x in Q24 over a quadrant
  for (int i = 0; i <= 1024; i++) {
    const int32_t x = (int32_t)(((int64_t)i * 26353589) / 1024);
    const int32_t x2 = mulq(x, x);
    int32_t t = ONE;
    t = ONE - mulq(x2, t) / 110;
    t = ONE - mulq(x2, t) / 72;
    t = ONE - mulq(x2, t) / 42;
    t = ONE - mulq(x2, t) / 20;
    t = ONE - mulq(x2, t) / 6;
    QS[i] = (int16_t)((mulq(x, t) + 512) >> 10);
  }
  // hexagonal lattice in units of the spacing, nearest the centre first
  {
    int kd[121], ky[121], kx[121];
    int n = 0;
    for (int b = -5; b <= 5; b++)
      for (int a = -5; a <= 5; a++) {
        const int x = a * 256 + b * 128;
        const int y = b * 222;
        int j = n++;
        const int d = x * x + y * y;
        while (j > 0 && (kd[j - 1] > d || (kd[j - 1] == d && (ky[j - 1] > y || (ky[j - 1] == y && kx[j - 1] > x))))) {
          kd[j] = kd[j - 1];
          ky[j] = ky[j - 1];
          kx[j] = kx[j - 1];
          j--;
        }
        kd[j] = d;
        ky[j] = y;
        kx[j] = x;
      }
    for (int i = 0; i < NT; i++) {
      HX[i] = kx[i];
      HY[i] = ky[i];
    }
  }
  for (int i = 0; i < NT; i++) {
    SQ[i] = isqrt((2 * i + 1) * 32768);
    ROWI[i] = (uint8_t)(i / 6);
  }
  // bead profiles: body, rim, two diffraction rings and a halo, and the white of the core and the rim
  for (int s = 0; s < 4; s++) {
    const float r = BRAD[s];
    for (int i = 0; i < LEN[s]; i++) {
      const float d = sqrtf(((float)i + 0.5f) / 16.0f);
      float A, K, Wt;
      if (s < 3) {
        const float a = clamp01f(r + 0.5f - d);
        const float rim = d / r;
        const float inner = 0.74f + 0.26f * rim * rim * rim;
        const float e1 = (d - (r + 2.3f)) / 1.05f;
        const float e2 = (d - (r + 4.6f)) / 1.15f;
        const float ring1 = 0.26f * expf(-(e1 * e1));
        const float ring2 = 0.12f * expf(-(e2 * e2));
        const float halo = d >= r ? 0.17f * expf(-(d - r) / 1.3f) : 0.0f;
        const float win = clamp01f((PRAD[s] - d) / 1.4f);
        const float out = clamp01f(ring1 + ring2 + halo) * win;
        A = a + (1.0f - a) * out;
        K = A > 0.0f ? (a * inner + (1.0f - a) * out) / A : 0.0f;
        const float c0 = d / (0.4f * r);
        const float c1 = (d - (r - 0.5f)) / 0.6f;
        Wt = 0.5f * expf(-(c0 * c0)) + 0.26f * expf(-(c1 * c1)) * a;
      } else {
        const float v = clamp01f(1.0f - d / 2.7f);
        A = v * v;
        K = 1.0f;
        Wt = 0.0f;
      }
      BA[OFF[s] + i] = (uint8_t)PFMath::ifloor(255.0f * (A > 1.0f ? 1.0f : A) + 0.5f);
      BK[OFF[s] + i] = (uint8_t)PFMath::ifloor(255.0f * (K > 1.0f ? 1.0f : K) + 0.5f);
      BW[OFF[s] + i] = (uint8_t)PFMath::ifloor(255.0f * (Wt > 1.0f ? 1.0f : Wt) + 0.5f);
    }
  }
  // trap: blue halo with a broad cone of glow, and the cross, arm length and arm thickness
  for (int i = 0; i < HLEN; i++) {
    const float d2 = ((float)i + 0.5f) / 16.0f;
    const float win = 1.0f - d2 / (9.6f * 9.6f);
    const float v = (0.46f * expf(-d2 / (2.0f * 2.1f * 2.1f)) + 0.24f * expf(-d2 / (2.0f * 4.2f * 4.2f))) * win * win;
    HALO[i] = (uint8_t)PFMath::ifloor(255.0f * v + 0.5f);
  }
  for (int i = 0; i < 128; i++) {
    const float t = (float)i / 16.0f;
    ARMT[i] = t < 1.3f ? 255 : (t >= 7.0f ? 0 : (uint8_t)PFMath::ifloor(255.0f * powf(1.0f - (t - 1.3f) / 5.7f, 1.25f) + 0.5f));
  }
  for (int i = 0; i < 64; i++) {
    const float x = (float)i / 16.0f / 1.8f;
    THIK[i] = x >= 1.0f ? 0 : (uint8_t)PFMath::ifloor(255.0f * (1.0f - x * x) * (1.0f - x * x) + 0.5f);
  }
  for (int p = 0; p < 5; p++)
    for (int dy = 0; dy <= HRAD[p]; dy++) {
      const int v = HLN[p] * 16 - dy * dy - 1;
      HWT[HOFF[p] + dy] = (uint8_t)(v < 0 ? 0 : isqrt(v) + 1);
    }
  // the field: blue-black, round vignette, soft static blobs
  BGL = (uint8_t*)PFMem::alloc((size_t)(W * H));
  FB = (uint8_t*)PFMem::alloc((size_t)(W * H * 3));
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int dx = 2 * x + 1 - W;
      const int dy = 2 * y + 1 - H;
      const int v = 256 - (((dx * dx + dy * dy) * 56) >> 14);
      BGL[y * W + x] = (uint8_t)((28 * v) >> 8);
    }
  uint32_t s = 0x2545f491u;
  for (int k = 0; k < 18; k++) {
    s = s * 1664525u + 1013904223u;
    const int cx = 2 * (int)((s >> 16) % (uint32_t)W);
    s = s * 1664525u + 1013904223u;
    const int cy = 2 * (int)((s >> 16) % (uint32_t)H);
    s = s * 1664525u + 1013904223u;
    const int R = 5 + (int)((s >> 16) % 7u);
    s = s * 1664525u + 1013904223u;
    const int amp = 24 + (int)((s >> 16) % 40u);
    const int R2 = 4 * R * R;
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++) {
        const int dx = 2 * x + 1 - cx;
        const int dy = 2 * y + 1 - cy;
        const int d2 = dx * dx + dy * dy;
        if (d2 >= R2) continue;
        const int f = ((R2 - d2) * 256) / R2;  // 0..256
        const int w = (f * f * amp) >> 16;
        const int v = BGL[y * W + x] + w;
        BGL[y * W + x] = (uint8_t)(v > 255 ? 255 : v);
      }
  }
}

// ---- update ----------------------------------------------------------------------

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &traps, 8.0f, 24.0f, 16.0f / 48.0f);
  PFParams::apply(input, 1, &stiffness, 0.5f, 6.5f, 6.0f / 48.0f);
  PFParams::apply(input, 2, &swirl, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &reshape, 0.0f, 1.0f, 1.0f / 48.0f);
  const int k1 = q256(traps, 8.0f, 24.0f);
  const int k2 = q256(stiffness, 0.5f, 6.5f);
  const int k3 = q256(swirl, -1.0f, 1.0f);
  const int k4 = q256(reshape, 0.0f, 1.0f);
  kn[0] = k1;
  kn[1] = k2;
  kn[2] = k3;
  kn[3] = k4;
  nT = 2048 + k1 * 16;
  sw = k3 - 128;
  const int v = 128 + 6 * k2;  // stiffness, Q8
  const int kap = (v * v * 410) >> 16;  // spring rate a second, Q8
  kStep = (kap * 4369) >> 10;  // a step, Q16
  // spread of a held bead, sqrt(D / k) in Q8 LEDs, scaled to gauss units: D = 5
  spread = (isqrt(83886080 / kap) * 1024) / 148;
  if (!ready) init();
  const int us = (int)(dt * 1000000.0f + 0.5f);
  acc += us;
  int n = 0;
  while (acc >= STEP_US && n < 4) {
    acc -= STEP_US;
    step();
    n++;
  }
  if (acc >= STEP_US) acc = 0;
}

// ---- drawing ---------------------------------------------------------------------

static inline void put(uint8_t* f, int v) { *f = (uint8_t)(v > 255 ? 255 : v); }

void splatBead(int px, int py, int s, int cr, int cg, int cb, int wm, int fa, int am) {
  const int R = R16[s];
  int y0 = (py - R - 8 + 15) >> 4, y1 = (py + R - 8) >> 4;
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  const int off = OFF[s], ho = HOFF[s];
  for (int y = y0; y <= y1; y++) {
    const int dy = y * 16 + 8 - py;
    const int hw1 = HWT[ho + (dy < 0 ? -dy : dy)];
    if (hw1 == 0) continue;
    int x0 = (px - hw1 + 1 - 8 + 15) >> 4, x1 = (px + hw1 - 1 - 8) >> 4;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    const int dy2 = dy * dy;
    for (int x = x0; x <= x1; x++) {
      const int dx = x * 16 + 8 - px;
      const int idx = (dx * dx + dy2) >> 4;
      const int A = (BA[off + idx] * am) >> 8;
      if (A == 0) continue;
      const int K = BK[off + idx];
      const int Wh = ((BW[off + idx] * wm) >> 8) + ((A * fa) >> 8);
      uint8_t* p = FB + (y * W + x) * 3;
      int t = (cr * K) >> 8;
      put(p, p[0] + (((t - p[0]) * A) >> 8) + Wh);
      t = (cg * K) >> 8;
      put(p + 1, p[1] + (((t - p[1]) * A) >> 8) + Wh);
      t = (cb * K) >> 8;
      put(p + 2, p[2] + (((t - p[2]) * A) >> 8) + Wh);
    }
  }
}

void splatHalo(int px, int py, int w) {
  const int R = 154;
  int y0 = (py - R - 8 + 15) >> 4, y1 = (py + R - 8) >> 4;
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  for (int y = y0; y <= y1; y++) {
    const int dy = y * 16 + 8 - py;
    const int hw1 = HWT[HOFF[4] + (dy < 0 ? -dy : dy)];
    if (hw1 == 0) continue;
    int x0 = (px - hw1 + 1 - 8 + 15) >> 4, x1 = (px + hw1 - 1 - 8) >> 4;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    const int dy2 = dy * dy;
    for (int x = x0; x <= x1; x++) {
      const int dx = x * 16 + 8 - px;
      const int idx = (dx * dx + dy2) >> 4;
      const int h = (HALO[idx] * w) >> 8;
      if (h == 0) continue;
      uint8_t* p = FB + (y * W + x) * 3;
      p[0] = (uint8_t)(p[0] + ((((h * 50) >> 8) * (255 - p[0])) >> 8));
      p[1] = (uint8_t)(p[1] + ((((h * 118) >> 8) * (255 - p[1])) >> 8));
      p[2] = (uint8_t)(p[2] + ((h * (255 - p[2])) >> 8));
    }
  }
}

// the cross is nonzero only within 28 sixteenths of LED of either arm's axis
void splatCross(int px, int py, int w) {
  const int R = 120;
  int y0 = (py - R - 8 + 15) >> 4, y1 = (py + R - 8) >> 4;
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  int n0 = (px - 28 - 8 + 15) >> 4, n1 = (px + 28 - 8) >> 4;
  if (n0 < 0) n0 = 0;
  if (n1 > W - 1) n1 = W - 1;
  int w0 = (px - R - 8 + 15) >> 4, w1 = (px + R - 8) >> 4;
  if (w0 < 0) w0 = 0;
  if (w1 > W - 1) w1 = W - 1;
  for (int y = y0; y <= y1; y++) {
    int dy = y * 16 + 8 - py;
    if (dy < 0) dy = -dy;
    const int a_y = ARMT[dy], t_y = dy < 64 ? THIK[dy] : 0;
    const int xa = dy <= 28 ? w0 : n0, xb = dy <= 28 ? w1 : n1;
    for (int x = xa; x <= xb; x++) {
      int dx = x * 16 + 8 - px;
      if (dx < 0) dx = -dx;
      const int c1 = ARMT[dx] * t_y;
      const int c2 = a_y * (dx < 64 ? THIK[dx] : 0);
      const int c = (((c1 > c2 ? c1 : c2) >> 8) * w) >> 8;
      if (c == 0) continue;
      uint8_t* p = FB + (y * W + x) * 3;
      p[0] = (uint8_t)(p[0] + ((((c * 240) >> 8) * (255 - p[0])) >> 8));
      p[1] = (uint8_t)(p[1] + ((((c * 248) >> 8) * (255 - p[1])) >> 8));
      p[2] = (uint8_t)(p[2] + ((c * (255 - p[2])) >> 8));
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready) {
    PFCanvas::present();
    return;
  }
  for (int i = 0, p = 0; i < W * H; i++, p += 3) {
    const int L = BGL[i];
    FB[p] = (uint8_t)((L * 3) >> 4);
    FB[p + 1] = (uint8_t)((L * 7) >> 4);
    FB[p + 2] = (uint8_t)L;
  }
  for (int t = 0; t < na; t++) {
    if (tw[t] == 0) continue;
    splatHalo(tx[t] >> 4, ty[t] >> 4, tw[t]);
  }
  for (int b = 0; b < NB; b++) {
    const int px = bx[b] >> 4, py = by[b] >> 4;
    const int sz = bsz[b];
    const uint8_t* col = COLS[bcol[b]];
    const bool isHeld = held[b] != 0;
    // a loose bead on the move drags a trail
    if (!isHeld) {
      const int o = b * 5;
      const int dx = bx[b] - trx[o + 3], dy = by[b] - tryy[o + 3];
      if (dx * dx + dy * dy > 768 * 768) {
        for (int k = 0; k < 4; k++)
          splatBead(trx[o + k] >> 4, tryy[o + k] >> 4, 3, col[0], col[1], col[2], 0, 0, TRAIL_A[k]);
      }
    }
    const int fl = flashT[b];
    const int bm = (isHeld ? 282 : 236) + fl * 5;
    splatBead(px, py, sz, (col[0] * bm) >> 8, (col[1] * bm) >> 8, (col[2] * bm) >> 8, 256 + fl * 8, fl * 3, 256);
  }
  for (int t = 0; t < na; t++) {
    if (tw[t] == 0) continue;
    splatCross(tx[t] >> 4, ty[t] >> 4, tw[t]);
  }
  for (int y = 0, p = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++, p += 3) PFCanvas::setPixel(x, y, FB[p], FB[p + 1], FB[p + 2]);
  PFCanvas::present();
}
}  // namespace OpticalTweezers
