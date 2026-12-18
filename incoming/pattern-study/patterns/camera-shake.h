// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Camera Shake
// Author:  patternflow-lab
// Lineage: camera-shake and camera-toss photography, long exposures of night lights taken with the camera moved on purpose; original, pattern round 605
// Twin:    incoming/pattern-study/patterns/camera-shake.js (the JavaScript is the source of truth)
//
// The device's copy of Camera Shake, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a sine of 4096 steps, the
// minimum-jerk and bow profiles, a four-tap point kernel, fourteen
// out-of-focus discs, a square-root table and the film's tone curve, and
// takes 91 KB from the heap there: the film (sixteen bits a channel), the
// last photograph, and the tables too large to keep as statics. A tick moves
// the camera, splits the tick into as many substeps as keep the fastest sharp
// light under three quarters of an LED a step, and stamps each of the up to
// 56 lights into the film once a substep, or a disc every second or third
// substep when it is far out of focus. A frame reads the film through the
// tone curve, mixes in what is left of the last photograph and adds the
// lights where they are now. No libm call runs after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace CameraShake {
const char* NAME = "Camera Shake";
const char* const KNOB_LABELS[4] = {"Throw", "Flicks", "Grip", "Focus"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t TICK = 16667;
constexpr int32_t CXQ = 8064, CYQ = 16256;
constexpr int32_t NL = 56;
constexpr int32_t FADE = 140;
constexpr int32_t FM = 41506;
constexpr int32_t FBK = 983;
constexpr int32_t MAINS_D = 29491, MAINS_LO = 30;
constexpr int32_t BEAC_D = 19661;
constexpr int32_t T1 = 7973, T2 = 12998, T3 = 9503, T4 = 14309;
constexpr int32_t E0 = 1100, EBLK = 48;
constexpr int32_t WP[5] = {40, 64, 256, 16, 90};
constexpr int32_t WR[5] = {64, 256, 0, 0, 230};
constexpr int32_t WZ[5] = {256, 0, 0, 0, 0};
constexpr int32_t WS[5] = {0, 0, 0, 256, 256};
constexpr int32_t WB[5] = {256, 256, 256, 256, 560};
constexpr int32_t GL[3] = {640, 3584, 11776};
constexpr int32_t GT[3] = {40, 80, 150};
constexpr int32_t GD[3] = {34, 28, 22};
constexpr int32_t GA[3] = {256, 256, 420};
constexpr int32_t FOC[3] = {3800, 900, 0};
constexpr int32_t SEXP[5] = {225, 400, 191, 261, 358};
constexpr int32_t COLS[12][3] = {
    {255, 118, 22},  {205, 222, 255}, {255, 196, 120}, {255, 30, 46}, {255, 46, 170}, {52, 96, 255},
    {30, 226, 220},  {60, 255, 90},   {255, 22, 12},   {255, 150, 0}, {30, 255, 150}, {255, 16, 16},
};
constexpr int32_t K_STEADY = 0, K_MAINS = 1, K_BEACON = 2, K_SIGNAL = 3;
constexpr int32_t NQ = 14, ND = 80;

static int16_t SN[4097];
static int32_t MJ[257], BW[257];
static int32_t KX[64];
static uint8_t* SQ = nullptr;     // 6400
static int32_t* DW = nullptr;     // NQ * ND
static uint8_t* TL = nullptr;     // 4096
static uint8_t* WL = nullptr;     // 4096
static uint16_t* FILM = nullptr;  // W * H * 3
static uint8_t* PHOTO = nullptr;  // W * H * 3
static bool tablesBuilt = false;

// the street
static int32_t init = 0, accu = 0;
static uint32_t rs = 1;
static int32_t fv = 0, nkv = 2, gv = 0, cv = 0;
static int32_t n = 0;
static int32_t bx[NL], by[NL], iz[NL], amp[NL], col[NL], kind[NL], ph[NL], stm[NL];
static int32_t coc[NL], lx[NL], ly[NL], eacc[NL], cnt[NL];
static int32_t stype = -1, slen = 0, expN = 0, shots = 0;
static int32_t mode = 0, tt = 0, holdD = 0, seg = 0, segT = 0, segD = 0, done = 0, fadeT = FADE, hv = 0;
static int32_t b0[6];
static int32_t phi = 0, bow = 0, rsg = 1, zsg = 1;
static int32_t gc = 0, bc = 0, t1 = 0, t2 = 0, t3 = 0, t4 = 0;
static int32_t DD[10];
static int32_t CAM[7];
static int32_t PX[NL], PY[NL];
static int32_t TC[3];
static int32_t RB[W * 3];
static int32_t HF[H], HN[NL * 4], HXA[NL * 4], HA[NL * 4 * 3];

float throwK = 0.0f, flicksK = 2.0f, gripK = 0.0f, focusK = 0.06f;  // where the Lab opens them

static inline int32_t sinQ(int32_t a) {
  a &= 65535;
  const int32_t i = a >> 4;
  return SN[i] + (((SN[i + 1] - SN[i]) * (a & 15)) >> 4);
}
static inline int32_t cosQ(int32_t a) { return sinQ(a + 16384); }

static inline int32_t at3(const int32_t* A, int32_t v) {
  return v < 0 ? A[0] + (((A[1] - A[0]) * (v + 256)) >> 8) : A[1] + (((A[2] - A[1]) * v) >> 8);
}
static inline int32_t at5(const int32_t* A, int32_t v) {
  const int32_t t = v + 256, i = t >> 7;
  if (i >= 4) return A[4];
  return A[i] + (((A[i + 1] - A[i]) * (t & 127)) >> 7);
}

// floor(sqrt(n)), bit by bit
static uint32_t isqrt(uint64_t v) {
  uint64_t r = 0, b = (uint64_t)1 << 62;
  while (b > v) b >>= 2;
  while (b) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else
      r >>= 1;
    b >>= 2;
  }
  return (uint32_t)r;
}

// floor division by a positive divisor, as the JavaScript's Math.floor
static inline int64_t fdiv(int64_t a, int64_t b) {
  int64_t q = a / b;
  if ((a % b) != 0 && a < 0) q--;
  return q;
}

static inline int32_t prof(const int32_t* T, int32_t u) {
  const int32_t i = u >> 8;
  if (i >= 256) return T[256];
  return T[i] + (((T[i + 1] - T[i]) * (u & 255)) >> 8);
}

static inline int32_t discProf(int32_t r3, int32_t d) {
  if (d < r3 - 8) return 64;
  if (d < r3) return 256;
  if (d < r3 + 8) return (256 * (r3 + 8 - d)) >> 3;
  return 0;
}

static void tables() {
  if (tablesBuilt) return;
  if (!SQ) SQ = (uint8_t*)PFMem::alloc(6400);
  if (!DW) DW = (int32_t*)PFMem::alloc(NQ * ND * sizeof(int32_t));
  if (!TL) TL = (uint8_t*)PFMem::alloc(4096);
  if (!WL) WL = (uint8_t*)PFMem::alloc(4096);
  if (!FILM) FILM = (uint16_t*)PFMem::alloc(W * H * 3 * sizeof(uint16_t));
  if (!PHOTO) PHOTO = (uint8_t*)PFMem::alloc(W * H * 3);
  if (!SQ || !DW || !TL || !WL || !FILM || !PHOTO) return;
  tablesBuilt = true;
  for (int32_t i = 0; i < 2048; i++) {
    const int64_t v = (int64_t)i * (2048 - i);
    const int32_t q = (int32_t)((v * 65536) / (5242880 - v));
    SN[i] = (int16_t)q;
    SN[i + 2048] = (int16_t)(-q);
  }
  SN[4096] = SN[0];
  for (int32_t i = 0; i <= 256; i++) {
    const int64_t c = (int64_t)i * i * i;
    MJ[i] = (int32_t)((c * (655360 - 3840 * i + 6 * i * i)) / 67108864);
    BW[i] = (i * i * (256 - i) * (256 - i)) >> 14;
  }
  for (int32_t i = 0; i < 16; i++) {
    const int32_t a = 16 - i;
    const int32_t w0 = (a * a * a * 256) / 24576;
    const int32_t w3 = (i * i * i * 256) / 24576;
    const int32_t w2 = ((-3 * i * i * i + 48 * i * i + 768 * i + 4096) * 256) / 24576;
    KX[i * 4] = w0;
    KX[i * 4 + 1] = 256 - w0 - w2 - w3;
    KX[i * 4 + 2] = w2;
    KX[i * 4 + 3] = w3;
  }
  for (int32_t i = 0; i < 6400; i++) SQ[i] = (uint8_t)isqrt((uint64_t)i);
  for (int32_t q = 0; q < NQ; q++) {
    const int32_t r3 = 8 + 4 * q, R = (r3 >> 3) + 2;
    int32_t sum = 0;
    for (int32_t j = -R; j <= R; j++)
      for (int32_t i = -R; i <= R; i++) {
        const int32_t d2 = 64 * (i * i + j * j);
        if (d2 < 6400) sum += discProf(r3, SQ[d2]);
      }
    for (int32_t d = 0; d < ND; d++) DW[q * ND + d] = (discProf(r3, d) * 65536) / sum;
  }
  for (int32_t i = 0; i < 4096; i++) {
    int64_t e = (int64_t)i * 16 + 8 - EBLK;
    if (e < 0) e = 0;
    const int64_t x = (e * 65536) / (e + E0);
    TL[i] = (uint8_t)(((int64_t)isqrt((uint64_t)(x * 65536)) * 255 + 32768) >> 16);
    const int32_t wv = (int32_t)fdiv((int64_t)(i * 16 - 9000) * 256, 30000);
    WL[i] = (uint8_t)(wv < 0 ? 0 : wv > 230 ? 230 : wv);
  }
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
static inline int32_t rndi(int32_t k) { return (int32_t)(((rnd() >> 16) * (uint32_t)k) >> 16); }
static inline int32_t pm() { return rndi(2) ? 1 : -1; }

static void addLight(int32_t x, int32_t y, int32_t z, int32_t a, int32_t c, int32_t k) {
  if (n >= NL) return;
  const int32_t i = n++;
  bx[i] = x;
  by[i] = y;
  iz[i] = z < 64 ? 64 : z > 4000 ? 4000 : z;
  amp[i] = a;
  col[i] = c;
  kind[i] = k;
  if (k == K_MAINS)
    ph[i] = rndi(3) * 21845;
  else if (k == K_BEACON)
    ph[i] = rndi(65536);
  else
    ph[i] = 0;
  stm[i] = k == K_SIGNAL ? 60 + rndi(480) : 0;
}

// a row of n lights between two ends given on the panel with their nearness, evenly spaced in depth
static void row(int32_t ax, int32_t ay, int32_t aiz, int32_t ex, int32_t ey, int32_t biz, int32_t cn, int32_t a, int32_t c, int32_t k) {
  const int32_t za = 1048576 / aiz, zb = 1048576 / biz;
  for (int32_t j = 0; j < cn; j++) {
    const int32_t l = (j * 256) / (cn - 1);
    const int32_t z = za + (((zb - za) * l) >> 8);
    const int32_t x = (int32_t)fdiv((int64_t)ax * za * (256 - l) + (int64_t)ex * zb * l, (int64_t)z * 256);
    const int32_t y = (int32_t)fdiv((int64_t)ay * za * (256 - l) + (int64_t)ey * zb * l, (int64_t)z * 256);
    const int32_t zz = 1048576 / z;
    addLight(x, y, zz, (a * (96 + ((zz * 160) >> 12))) >> 8, c, k);
  }
}

static void sign(int32_t x, int32_t y, int32_t z) {
  const int32_t c1 = 3 + rndi(5);
  const int32_t c2 = rndi(3) == 0 ? 3 + rndi(5) : c1;
  const int32_t k = 2 + rndi(3);
  const int32_t shape = rndi(3);
  const int32_t sp = ((3 + rndi(3)) * z) >> 3;
  const int32_t kd = rndi(10) < 7 ? K_MAINS : K_STEADY;
  for (int32_t j = 0; j < k; j++) {
    const int32_t dx = shape == 1 ? 0 : j * sp, dy = shape == 0 ? 0 : shape == 1 ? j * sp : (j & 1) * sp;
    addLight(x + dx, y + dy, z, 200, (j & 1) ? c2 : c1, kd);
  }
}

static void scatter(int32_t k, int32_t vy) {
  for (int32_t j = 0; j < k; j++) {
    const int32_t rx = rndi(60);
    const int32_t ry = rndi(100);
    const int32_t c = rndi(3);
    const int32_t rz = rndi(600);
    const int32_t ra = rndi(60);
    int32_t y = (vy >> 8) - 50 + ry;
    y = y < 4 ? 4 : y > 124 ? 124 : y;
    addLight((2 + rx) * 256, y * 256, 140 + rz, 120 + ra, c, c == 0 ? K_MAINS : K_STEADY);
  }
}

// a lane of cars from near the panel's edge to the vanishing point, each a pair of lights
static void cars(int32_t ax, int32_t ay, int32_t vx, int32_t vy, int32_t cn, int32_t c) {
  const int32_t za = 437, zb = 3496;
  for (int32_t j = 0; j < cn; j++) {
    const int32_t l = (j * 256) / cn + rndi(20);
    const int32_t z = za + (((zb - za) * l) >> 8);
    const int32_t x = (int32_t)fdiv((int64_t)ax * za * (256 - l) + (int64_t)vx * zb * l, (int64_t)z * 256);
    const int32_t y = (int32_t)fdiv((int64_t)ay * za * (256 - l) + (int64_t)vy * zb * l, (int64_t)z * 256);
    const int32_t zz = 1048576 / z, w = (zz * 3) >> 3;
    const int32_t a = (200 * (96 + ((zz * 160) >> 12))) >> 8;
    addLight(x - w, y, zz, a, c, K_STEADY);
    addLight(x + w, y, zz, a, c, K_STEADY);
  }
}

static int32_t lamps() {
  const int32_t r = rndi(20);
  return r < 12 ? 0 : r < 17 ? 2 : 1;
}

static void newScene() {
  int32_t t = stype < 0 ? 0 : rndi(4);
  if (stype >= 0 && t >= stype) t++;
  stype = t;
  n = 0;
  int32_t a, b, c, d, e, f;
  if (t == 0 || t == 4) {
    const int32_t vx = (20 + rndi(24)) * 256;
    const int32_t vy = (58 + rndi(20)) * 256;
    const bool quiet = t == 4;
    const int32_t l1 = lamps();
    const int32_t l2 = rndi(10) < 7 ? l1 : lamps();
    const int32_t nn = quiet ? 4 + rndi(3) : 5 + rndi(4);
    a = rndi(20);
    b = rndi(20);
    c = rndi(800);
    d = rndi(4);
    e = rndi(300);
    row(vx - (34 + a) * 256, (b - 6) * 256, 3000 + c, vx - (4 + d) * 256, vy - 6 * 256, 480 + e, nn, 230, l1, l1 == 0 ? K_MAINS : K_STEADY);
    if (!quiet || rndi(2)) {
      a = rndi(20);
      b = rndi(20);
      c = rndi(800);
      d = rndi(4);
      e = rndi(300);
      row(vx + (34 + a) * 256, (b - 6) * 256, 3000 + c, vx + (4 + d) * 256, vy - 6 * 256, 480 + e, nn, 230, l2, l2 == 0 ? K_MAINS : K_STEADY);
    }
    a = rndi(12);
    b = rndi(3);
    cars(vx - (16 + a) * 256, 126 * 256, vx - 256, vy + 2 * 256, quiet ? 2 + b : 3 + b, 8);
    if (!quiet) {
      a = rndi(12);
      b = rndi(3);
      cars(vx + (16 + a) * 256, 126 * 256, vx + 256, vy + 2 * 256, 2 + b, 2);
      const int32_t sg = 1 + rndi(2);
      for (int32_t j = 0; j < sg; j++) {
        a = pm();
        b = rndi(8);
        c = rndi(8);
        d = rndi(700);
        addLight(vx + a * (5 + b) * 256, vy - (2 + c) * 256, 900 + d, 220, 8, K_SIGNAL);
      }
      const int32_t ns = 1 + rndi(3);
      for (int32_t j = 0; j < ns; j++) {
        a = pm();
        b = rndi(22);
        c = rndi(30);
        d = rndi(1800);
        int32_t x = (vx >> 8) + a * (10 + b);
        x = x < 2 ? 2 : x > 58 ? 58 : x;
        sign(x * 256, vy - (6 + c) * 256, 1200 + d);
      }
    } else {
      a = rndi(52);
      b = rndi(30);
      c = rndi(200);
      addLight((6 + a) * 256, (8 + b) * 256, 220 + c, 240, 11, K_BEACON);
    }
    const int32_t k = quiet ? 6 + rndi(5) : 4 + rndi(5);
    scatter(k, vy - 10 * 256);
  } else if (t == 3) {
    const int32_t vx = (20 + rndi(24)) * 256;
    const int32_t vy = (10 + rndi(18)) * 256;
    const int32_t nn = 7 + rndi(4);
    a = rndi(20);
    b = rndi(16);
    c = rndi(600);
    row(vx - (30 + a) * 256, (108 + b) * 256, 3200 + c, vx - 7 * 256, vy + 4 * 256, 420, nn, 230, 0, K_MAINS);
    a = rndi(20);
    b = rndi(16);
    c = rndi(600);
    row(vx + (30 + a) * 256, (106 + b) * 256, 3200 + c, vx + 7 * 256, vy + 4 * 256, 420, nn, 230, 0, K_MAINS);
    if (rndi(2)) {
      a = rndi(10);
      row(vx + (a - 5) * 256, 132 * 256, 3600, vx, vy + 6 * 256, 420, nn - 2, 200, 1, K_STEADY);
    }
    a = rndi(8);
    b = rndi(3);
    cars(vx - (22 + a) * 256, 132 * 256, vx - 3 * 256, vy + 6 * 256, 3 + b, 8);
    a = rndi(8);
    b = rndi(3);
    cars(vx + (22 + a) * 256, 132 * 256, vx + 3 * 256, vy + 6 * 256, 2 + b, 2);
    const int32_t k = 6 + rndi(5);
    scatter(k, vy + 46 * 256);
    if (rndi(2)) {
      a = rndi(52);
      b = rndi(10);
      addLight((6 + a) * 256, (2 + b) * 256, 260, 240, 11, K_BEACON);
    }
  } else if (t == 1) {
    const int32_t vy = (40 + rndi(30)) * 256;
    const int32_t c0 = rndi(2) ? 2 : 1;
    a = rndi(20);
    b = rndi(16);
    c = rndi(1000);
    d = rndi(20);
    e = rndi(300);
    f = rndi(8);
    row(-(10 + a) * 256, vy + (10 + b) * 256, 2600 + c, (74 + d) * 256, vy + 2 * 256, 350 + e, 10 + f, 220, c0, K_STEADY);
    a = rndi(14);
    b = rndi(12);
    c = rndi(4);
    row(-12 * 256, (104 + a) * 256, 3600, 76 * 256, (96 + b) * 256, 2400, 5 + c, 210, 0, K_MAINS);
    const int32_t k = 7 + rndi(7);
    scatter(k, vy - 4 * 256);
    const int32_t nb = 1 + rndi(2);
    for (int32_t j = 0; j < nb; j++) {
      a = rndi(52);
      b = rndi(30);
      c = rndi(300);
      addLight((6 + a) * 256, vy - (20 + b) * 256, 200 + c, 240, 11, K_BEACON);
    }
  } else {
    const int32_t ns = 5 + rndi(4);
    for (int32_t j = 0; j < ns; j++) {
      a = rndi(54);
      b = rndi(15);
      c = rndi(2300);
      sign((2 + a) * 256, (6 + (j * 116) / ns + b) * 256, 1500 + c);
    }
    const int32_t ya = 10 + rndi(30);
    a = rndi(20);
    b = rndi(1000);
    c = rndi(6);
    row(-6 * 256, ya * 256, 3400, 70 * 256, (ya + a) * 256, 1500 + b, 8 + c, 150, 2, K_STEADY);
    const int32_t yb = 70 + rndi(30);
    a = rndi(20);
    b = rndi(1000);
    c = rndi(6);
    row(70 * 256, yb * 256, 3000, -6 * 256, (yb + a) * 256, 1200 + b, 7 + c, 140, 2, K_STEADY);
  }
  // a fuller street lights each lamp a little less, so every photograph carries about the same light
  int32_t g = (int32_t)isqrt((uint64_t)((24 * 65536) / n));
  if (g > 420) g = 420;
  for (int32_t i = 0; i < n; i++) {
    const int32_t v = (amp[i] * g) >> 8;
    amp[i] = v > 256 ? 256 : v;
  }
  slen = 3 + rndi(4);
  expN = 0;
}

// the camera at a moment: q is the time into the segment, Q8 ticks; k and m the substep
static void camAt(int32_t q, int32_t k, int32_t m) {
  int32_t px = b0[0], py = b0[1], ro = b0[2], zm = b0[3], sx = b0[4], sy = b0[5];
  if (seg == 1) {
    int32_t u = (q * 256) / segD;
    if (u > 65536) u = 65536;
    const int32_t mj = prof(MJ, u), w = prof(BW, u);
    px += ((DD[0] * mj) >> 14) + ((DD[6] * w) >> 14);
    py += ((DD[1] * mj) >> 14) + ((DD[7] * w) >> 14);
    ro += (DD[2] * mj) >> 14;
    zm += (DD[3] * mj) >> 14;
    sx += ((DD[4] * mj) >> 14) + ((DD[8] * w) >> 14);
    sy += ((DD[5] * mj) >> 14) + ((DD[9] * w) >> 14);
  }
  const int32_t ta = at3(GT, gv);
  const int32_t a1 = t1 + (T1 * k) / m, a2 = t2 + (T2 * k) / m;
  const int32_t a3 = t3 + (T3 * k) / m, a4 = t4 + (T4 * k) / m;
  px += (ta * (sinQ(a1) + ((sinQ(a2) * 5) >> 3))) >> 14;
  py += (ta * (sinQ(a3) + ((sinQ(a4) * 5) >> 3))) >> 14;
  CAM[0] = px;
  CAM[1] = py;
  CAM[2] = cosQ(ro);
  CAM[3] = sinQ(ro);
  CAM[4] = 4096 + zm;
  CAM[5] = sx;
  CAM[6] = sy;
}

static void place() {
  const int32_t c = CAM[2], s = CAM[3];
  int32_t z = CAM[4];
  z = z < 1600 ? 1600 : z > 12000 ? 12000 : z;
  for (int32_t i = 0; i < n; i++) {
    const int32_t dx = bx[i] - CXQ, dy = by[i] - CYQ;
    const int32_t rx = (((dx * c - dy * s) >> 14) * z) >> 12;
    const int32_t ry = (((dx * s + dy * c) >> 14) * z) >> 12;
    PX[i] = CXQ + rx + CAM[0] + ((CAM[5] * iz[i]) >> 12);
    PY[i] = CYQ + ry + CAM[1] + ((CAM[6] * iz[i]) >> 12);
  }
}

static void startExposure() {
  if (expN >= slen) newScene();
  expN++;
  mode = 0;
  tt = 0;
  seg = 0;
  segT = 0;
  segD = 14 + rndi(10);
  done = 0;
  fadeT = 0;
  b0[0] = (rndi(20) - 10) * 256;
  b0[1] = (rndi(20) - 10) * 256;
  b0[2] = 0;
  b0[3] = 0;
  b0[4] = 0;
  b0[5] = 0;
  phi = (int32_t)(rnd() & 65535);
  rsg = pm();
  zsg = pm();
  camAt(0, 0, 1);
  place();
  for (int32_t i = 0; i < n; i++) {
    lx[i] = PX[i];
    ly[i] = PY[i];
  }
}

// how far this flick carries each part of the camera's move, from the knobs as they are now
static void flickD() {
  const int32_t L = at3(GL, gv);
  const int32_t Lb = (L * at5(WB, fv)) >> 8;
  const int32_t dp = (Lb * at5(WP, fv)) >> 8;
  const int32_t ds = ((Lb * at5(WS, fv)) >> 8) * 3;
  const int32_t c = cosQ(phi), s = sinQ(phi);
  DD[0] = (dp * c) >> 14;
  DD[1] = (dp * s) >> 14;
  DD[2] = rsg * ((((Lb * at5(WR, fv)) >> 8) * 290) >> 8);
  DD[3] = zsg * ((((Lb * at5(WZ, fv)) >> 8) * 114) >> 8);
  DD[4] = (ds * c) >> 14;
  DD[5] = (ds * s) >> 14;
  DD[6] = (((-dp * s) >> 14) * bow) >> 8;
  DD[7] = (((dp * c) >> 14) * bow) >> 8;
  DD[8] = (((-ds * s) >> 14) * bow) >> 8;
  DD[9] = (((ds * c) >> 14) * bow) >> 8;
}

static void newFlick() {
  const int32_t r = rndi(100);
  if (r < 45)
    phi += 32768 + rndi(12000) - 6000;
  else if (r < 80) {
    const int32_t t = pm() * 16384;
    phi += t + rndi(8000) - 4000;
  } else
    phi += rndi(10000) - 5000;
  phi &= 65535;
  bow = rndi(231) - 115;
  // turn back towards the middle when the camera has wandered
  const int32_t L = at3(GL, gv);
  const int32_t lim = (L >> 4) + 96;
  const int32_t qx = b0[0] >> 4, qy = b0[1] >> 4, rx = b0[4] >> 4, ry = b0[5] >> 4;
  const int32_t c = cosQ(phi), s = sinQ(phi);
  if ((qx * qx + qy * qy > lim * lim && qx * c + qy * s > 0) || (rx * rx + ry * ry > 4 * lim * lim && rx * c + ry * s > 0)) phi = (phi + 32768) & 65535;
  if ((b0[2] > 9000 && rsg > 0) || (b0[2] < -9000 && rsg < 0))
    rsg = -rsg;
  else if (rndi(4) == 0)
    rsg = -rsg;
  if ((b0[3] > 1800 && zsg > 0) || (b0[3] < -1400 && zsg < 0)) zsg = -zsg;
  seg = 1;
  segT = 0;
  const int32_t d = at3(GD, gv) + rndi(16) - 8;
  segD = d < 12 ? 12 : d;
}

// how much of [p, p + d) a light is lit for, of a cycle 65536 long lit for its first D
static inline int32_t onTime(int32_t p, int32_t d, int32_t D) {
  const int32_t e = p + d;
  int32_t t = 0;
  int32_t a = p > 0 ? p : 0, b = e < D ? e : D;
  if (b > a) t += b - a;
  a = p > 65536 ? p : 65536;
  b = e < 65536 + D ? e : 65536 + D;
  if (b > a) t += b - a;
  return t;
}

static inline void addFilm(int32_t q, int32_t v, int32_t cr, int32_t cg, int32_t cb) {
  int32_t t = FILM[q] + ((v * cr) >> 11);
  FILM[q] = (uint16_t)(t > 65535 ? 65535 : t);
  t = FILM[q + 1] + ((v * cg) >> 11);
  FILM[q + 1] = (uint16_t)(t > 65535 ? 65535 : t);
  t = FILM[q + 2] + ((v * cb) >> 11);
  FILM[q + 2] = (uint16_t)(t > 65535 ? 65535 : t);
}

static void stamp(int32_t i, int32_t x, int32_t y, int32_t e) {
  if (e <= 0) return;
  const int32_t* C = COLS[col[i]];
  const int32_t cr = C[0], cg = C[1], cb = C[2];
  const int32_t r = coc[i];
  if (r < 16) {
    const int32_t ix = x >> 8, iy = y >> 8, fx = ((x >> 4) & 15) * 4, fy = ((y >> 4) & 15) * 4;
    for (int32_t b = 0; b < 4; b++) {
      const int32_t yy = iy - 1 + b;
      if (yy < 0 || yy >= H) continue;
      const int32_t wy = KX[fy + b];
      for (int32_t a = 0; a < 4; a++) {
        const int32_t xx = ix - 1 + a;
        if (xx < 0 || xx >= W) continue;
        const int32_t v = (e * KX[fx + a] * wy) >> 12;
        addFilm((yy * W + xx) * 3, v, cr, cg, cb);
      }
    }
    return;
  }
  int32_t qd = (r - 12) >> 3;
  if (qd >= NQ) qd = NQ - 1;
  const int32_t r3 = 8 + 4 * qd, R = (r3 >> 3) + 2, lim = (r3 + 8) * (r3 + 8);
  const int32_t cx = x >> 5, cy = y >> 5, ix = x >> 8, iy = y >> 8, base = qd * ND;
  for (int32_t yy = iy - R; yy <= iy + R + 1; yy++) {
    if (yy < 0 || yy >= H) continue;
    const int32_t dy = yy * 8 - cy, dy2 = dy * dy;
    if (dy2 >= lim) continue;
    for (int32_t xx = ix - R; xx <= ix + R + 1; xx++) {
      if (xx < 0 || xx >= W) continue;
      const int32_t dx = xx * 8 - cx, d2 = dx * dx + dy2;
      if (d2 >= lim) continue;
      const int32_t v = (e * DW[base + SQ[d2]]) >> 12;
      if (v == 0) continue;
      addFilm((yy * W + xx) * 3, v, cr, cg, cb);
    }
  }
}

// the film read as the panel will show it
static inline void tone(int32_t q) {
  const int32_t fr = FILM[q], fg = FILM[q + 1], fb = FILM[q + 2];
  int32_t r = TL[fr >> 4], g = TL[fg >> 4], b = TL[fb >> 4];
  const int32_t m = fr > fg ? (fr > fb ? fr : fb) : fg > fb ? fg : fb;
  const int32_t wv = WL[m >> 4];
  if (wv) {
    r += ((255 - r) * wv) >> 8;
    g += ((255 - g) * wv) >> 8;
    b += ((255 - b) * wv) >> 8;
  }
  TC[0] = r;
  TC[1] = g;
  TC[2] = b;
}

static int32_t fadeOf() {
  if (mode == 1) return 256;
  if (fadeT >= FADE) return 0;
  const int32_t v = (fadeT * 256) / FADE;
  return 256 - ((v * v * (768 - 2 * v)) >> 16);
}

static void closeShutter() {
  const int32_t f = fadeOf();
  for (int32_t q = 0; q < W * H * 3; q += 3) {
    tone(q);
    for (int32_t c = 0; c < 3; c++) {
      const int32_t v = TC[c] + ((PHOTO[q + c] * f) >> 8);
      PHOTO[q + c] = (uint8_t)(v > 255 ? 255 : v);
    }
  }
  memset(FILM, 0, W * H * 3 * sizeof(uint16_t));
  mode = 1;
  tt = 0;
  holdD = shots == 0 ? 100 : 64 + rndi(36);
  shots++;
}

static void tick() {
  // the lens and the signals
  const int32_t fz = at3(FOC, cv);
  for (int32_t i = 0; i < n; i++) {
    const int32_t d = iz[i] - fz;
    coc[i] = ((d < 0 ? -d : d) * 84) >> 12;
    if (kind[i] == K_SIGNAL && --stm[i] <= 0) {
      const int32_t c = col[i];
      col[i] = c == 8 ? 10 : c == 10 ? 9 : 8;
      stm[i] = c == 10 ? 90 : 300 + rndi(240);
    }
  }
  const int32_t target = 1 + nkv;
  if (mode == 1) {
    if (++tt >= holdD) startExposure();
  } else {
    tt++;
    if (fadeT < FADE) fadeT++;
    if (seg == 1) flickD();
    // as many substeps as keep the fastest sharp light under three quarters of an LED a step
    camAt((segT + 1) << 8, 1, 1);
    place();
    int32_t md = 0;
    for (int32_t i = 0; i < n; i++) {
      if (coc[i] >= 32) continue;
      int32_t d = PX[i] - lx[i];
      if (d < 0) d = -d;
      if (d > md) md = d;
      d = PY[i] - ly[i];
      if (d < 0) d = -d;
      if (d > md) md = d;
    }
    const int32_t gl = (at3(GA, gv) * SEXP[stype]) >> 8;
    int32_t m = (md + 191) / 192;
    m = m < 1 ? 1 : m > 20 ? 20 : m;
    for (int32_t i = 0; i < n; i++) {
      eacc[i] = 0;
      cnt[i] = 0;
    }
    for (int32_t k = 1; k <= m; k++) {
      camAt((segT << 8) + (k * 256) / m, k, m);
      place();
      const int32_t wk = (k * 256) / m - ((k - 1) * 256) / m;
      const int32_t ga = gc + (FM * (k - 1)) / m, gb = gc + (FM * k) / m;
      const int32_t ba = bc + (FBK * (k - 1)) / m, bb = bc + (FBK * k) / m;
      for (int32_t i = 0; i < n; i++) {
        int32_t fl = 256;
        const int32_t kd = kind[i];
        if (kd == K_MAINS)
          fl = MAINS_LO + ((256 - MAINS_LO) * onTime((ga + ph[i]) & 65535, gb - ga, MAINS_D)) / (gb - ga);
        else if (kd == K_BEACON)
          fl = (256 * onTime((ba + ph[i]) & 65535, bb - ba, BEAC_D)) / (bb - ba);
        eacc[i] += (((((amp[i] * fl) >> 8) * wk) >> 8) * gl) >> 8;
        const int32_t every = 1 + (coc[i] >> 5);
        if (++cnt[i] >= every || k == m) {
          stamp(i, PX[i], PY[i], eacc[i]);
          eacc[i] = 0;
          cnt[i] = 0;
        }
      }
    }
    for (int32_t i = 0; i < n; i++) {
      lx[i] = PX[i];
      ly[i] = PY[i];
    }
    // the lights themselves come up as the shutter opens and go as the last rest ends
    int32_t h = tt * 24;
    if (seg == 0 && done >= target && done > 0) {
      const int32_t r = 256 - (segT * 256) / segD;
      if (r < h) h = r;
    }
    hv = h > 256 ? 256 : h < 0 ? 0 : h;
    // the timeline
    if (++segT >= segD) {
      if (seg == 1) {
        for (int32_t j = 0; j < 6; j++) b0[j] += DD[j];
        done++;
        seg = 0;
        segT = 0;
        segD = done >= target ? 14 + rndi(10) : 8 + rndi(18);
      } else if (done < target)
        newFlick();
      else
        closeShutter();
    }
  }
  gc = (gc + FM) & 65535;
  bc = (bc + FBK) & 65535;
  t1 = (t1 + T1) & 65535;
  t2 = (t2 + T2) & 65535;
  t3 = (t3 + T3) & 65535;
  t4 = (t4 + T4) & 65535;
}

void setup() { tables(); }

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &throwK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &flicksK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &gripK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &focusK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt) return;
  fv = knob256(throwK, -256, 256);
  int32_t nk = (knob256(flicksK, 0, 1024) + 128) >> 8;
  nkv = nk > 4 ? 4 : nk;
  gv = knob256(gripK, -256, 256);
  cv = knob256(focusK, -256, 256);
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    t1 = (int32_t)(rnd() & 65535);
    t2 = (int32_t)(rnd() & 65535);
    t3 = (int32_t)(rnd() & 65535);
    t4 = (int32_t)(rnd() & 65535);
    newScene();
    startExposure();
    // the first photograph is all but taken when the panel opens: run to halfway through its last flick
    for (int32_t t = 0; t < 2000; t++) {
      if (seg == 1 && done + 1 >= 1 + nkv && segT * 2 >= segD) break;
      tick();
    }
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
  if (!init) {
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  // the lights where they are now, sorted into the rows they touch
  for (int32_t y = 0; y < H; y++) HF[y] = -1;
  int32_t ne = 0;
  if (mode == 0 && hv > 0) {
    for (int32_t i = 0; i < n; i++) {
      const int32_t r = coc[i];
      if (r >= 48) continue;
      int32_t hi = (amp[i] * hv) >> 8;
      if (kind[i] == K_BEACON && ((bc + ph[i]) & 65535) >= BEAC_D) hi = 0;
      if (r > 24) hi = (hi * 24) / r;
      if (hi <= 0) continue;
      const int32_t* C = COLS[col[i]];
      const int32_t x = lx[i], y = ly[i], ix = x >> 8, iy = y >> 8, fx = (x >> 4) & 15, fy = (y >> 4) & 15;
      for (int32_t b = 0; b < 2; b++) {
        const int32_t yy = iy + b;
        if (yy < 0 || yy >= H) continue;
        for (int32_t a = 0; a < 2; a++) {
          const int32_t xx = ix + a;
          if (xx < 0 || xx >= W) continue;
          const int32_t w = (a ? fx : 16 - fx) * (b ? fy : 16 - fy);
          const int32_t v = (hi * w) >> 8;
          HXA[ne] = xx;
          HA[ne * 3] = (((C[0] + 255) >> 1) * v) >> 8;
          HA[ne * 3 + 1] = (((C[1] + 255) >> 1) * v) >> 8;
          HA[ne * 3 + 2] = (((C[2] + 255) >> 1) * v) >> 8;
          HN[ne] = HF[yy];
          HF[yy] = ne++;
        }
      }
    }
  }
  const int32_t f = fadeOf();
  for (int32_t y = 0; y < H; y++) {
    int32_t e = HF[y];
    const bool heads = e >= 0;
    if (heads) {
      for (int32_t i = 0; i < W * 3; i++) RB[i] = 0;
      while (e >= 0) {
        const int32_t o = HXA[e] * 3;
        RB[o] += HA[e * 3];
        RB[o + 1] += HA[e * 3 + 1];
        RB[o + 2] += HA[e * 3 + 2];
        e = HN[e];
      }
    }
    for (int32_t x = 0; x < W; x++) {
      const int32_t q = (y * W + x) * 3;
      tone(q);
      int32_t r = TC[0], g = TC[1], b = TC[2];
      if (f) {
        r += (PHOTO[q] * f) >> 8;
        g += (PHOTO[q + 1] * f) >> 8;
        b += (PHOTO[q + 2] * f) >> 8;
      }
      if (heads) {
        r += RB[x * 3];
        g += RB[x * 3 + 1];
        b += RB[x * 3 + 2];
      }
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
    }
  }
  PFCanvas::present();
}

}  // namespace CameraShake
