// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Burst Mode
// Author:  patternflow-lab
// Lineage: Nikola Tesla's resonant transformer (1891); the streamer-to-leader transition of long sparks, where a channel heated by one discharge carries the next one farther; the burst-mode interrupter of solid-state coils; original, pattern round 561
// Twin:    incoming/pattern-study/patterns/burst-mode.js (the JavaScript is the source of truth)
// Round:   561
//
// The device's copy of Burst Mode, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. The glow is two 16 KB planes of uint16
// from PFMem, the halo and the white core, and the room's objects one more
// 32 KB table. A tick fades both planes, 8192 multiplies each. A pulse moves
// at most a dozen sparks' tips two steps each, an isqrt or three a step, and
// then stamps every segment of every tree into the glow: up to 768 steps,
// a 5 x 5 halo of table reads per LED a segment crosses, two to three
// thousand stamps on a crowded pulse. A frame reads two tone tables a LED.
// No libm call runs after setup(), nothing is allocated after it.

#pragma once

#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace BurstMode {
const char* NAME = "Burst Mode";
const char* const KNOB_LABELS[4] = {"Breakout", "Pulses", "Rod", "Pitch"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NPX = W * H;
constexpr int32_t TICK = 16667;
constexpr int WARM = 300;
constexpr int NSPK = 12;
constexpr int NNODE = 768;
constexpr int NTIP = 8;
constexpr int32_t TXQ = 32 << 8;
constexpr int32_t TYQ = 102 << 8;
constexpr int32_t TRX = 20;
constexpr int32_t TRY = 5;
constexpr int SUB = 2;
constexpr int32_t HWAN = 24;

// knobs, opening where the Lab opens them
float breakoutK = 0.0f;
float pulsesK = 2.0f;
float rodK = 0.0f;
float pitchK = 0.06f;

static const int32_t PUL[5] = {4, 6, 8, 12, 18};
static const int32_t FN[13] = {0, 400, 360, 330, 304, 286, 272, 260, 250, 242, 236, 230, 226};
static const int32_t FA[13] = {0, 256, 236, 218, 204, 194, 186, 178, 172, 166, 160, 156, 152};
static const int32_t AP[7] = {0, 90, 160, 256, 300, 330, 350};
static const int32_t AW[4] = {70, 120, 180, 255};

static int16_t SIN[1025];
static uint16_t KH[16 * 25];
static uint8_t TONE[1024];

static uint16_t* HL = nullptr;  // halo glow
static uint16_t* CR = nullptr;  // white core
static uint8_t* OBJ = nullptr;  // r, g, b, kind (0 air, 1 toroid, 2 coil, 3 base)

static int32_t NX[NNODE], NY[NNODE];  // steps, Q8 LEDs
static int16_t NP[NNODE];             // the step before, -1 at the root
static uint8_t NW[NNODE];             // width 0..3
static uint8_t NA[NNODE];             // 1 on a struck arc
static uint8_t MK[NNODE];             // a step something grew from
static int16_t DX[NNODE], DY[NNODE];  // how far a kept step moves this burst
static int32_t NN[NSPK], PH[NSPK], HT[NSPK], AR[NSPK], TN[NSPK];
static int32_t TI[NSPK * NTIP], TDX[NSPK * NTIP], TDY[NSPK * NTIP], TW[NSPK * NTIP];

static int init = 0;
static int32_t acc = 0;
static int32_t n = 0, cap = 0;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;
static int32_t pulses = 0, pi = 0, wait = 0, env = 256, tg = 256, wx = 0, fl = 0;
static int32_t rac = 0, ray = 0, rax = 0, rnext = 0;
static int32_t RXA[48], RYA[48], rn = 0;  // the racing arc's path

static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t rndi(int32_t m) { return (int32_t)(((rnd32() >> 16) * (uint32_t)m) >> 16); }

static int32_t isqrt(int32_t v) {
  if (v <= 0) return 0;
  uint32_t nn = (uint32_t)v;
  uint32_t bit = 1u << ((31 - __builtin_clz(nn)) & ~1);
  uint32_t res = 0;
  while (bit) {
    if (nn >= res + bit) {
      nn -= res + bit;
      res = (res >> 1) + bit;
    } else {
      res >>= 1;
    }
    bit >>= 2;
  }
  return (int32_t)res;
}

static inline int32_t sinT(int32_t a) { return SIN[a & 1023]; }
static inline int32_t cosT(int32_t a) { return SIN[(a + 256) & 1023]; }
static inline int32_t cap16(int32_t v) { return v > 65535 ? 65535 : v; }

static void consts() {
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  SIN[1024] = SIN[0];
  // exp(-k/20) in Q16, a falloff in sixteenths of an LED squared
  static uint32_t EXQ[256];
  EXQ[0] = 65536;
  for (int k = 1; k < 256; k++) EXQ[k] = (EXQ[k - 1] * 60970u) >> 16;
  for (int fy = 0; fy < 4; fy++)
    for (int fx = 0; fx < 4; fx++)
      for (int dy = -2; dy <= 2; dy++)
        for (int dx = -2; dx <= 2; dx++) {
          const int32_t ex = dx * 4 - fx, ey = dy * 4 - fy;
          const int32_t d2 = ex * ex + ey * ey;
          KH[(fy * 4 + fx) * 25 + (dy + 2) * 5 + dx + 2] = (uint16_t)(d2 < 256 ? EXQ[d2] >> 8 : 0);
        }
  uint32_t p = 65536;
  for (int i = 0; i < 1024; i++) {
    TONE[i] = (uint8_t)((255u * (65536u - p)) >> 16);
    p = (p * 65128u) >> 16;
  }
}

static void objects() {
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int o = (y * W + x) * 4;
      const int32_t ex = x - 32, ey = y - 102;
      const int32_t e = ex * ex * TRY * TRY + ey * ey * TRX * TRX;
      const int32_t E = TRX * TRX * TRY * TRY;
      OBJ[o] = OBJ[o + 1] = OBJ[o + 2] = OBJ[o + 3] = 0;
      if (e < E) {
        const bool hole = ex * ex * 4 + (y - 101) * (y - 101) * 81 < 324;
        const int32_t lv = hole ? 22 : 150 - (ey + 5) * 11;
        OBJ[o] = (uint8_t)((lv * 88) >> 7);
        OBJ[o + 1] = (uint8_t)((lv * 92) >> 7);
        OBJ[o + 2] = (uint8_t)((lv * 104) >> 7);
        OBJ[o + 3] = 1;
      } else if (y >= 107 && y <= 124 && x >= 26 && x <= 38) {
        const int32_t sh = 256 - ex * ex * 6;
        const int32_t wd = (y & 1) ? 256 : 140;
        const int32_t lv = (sh * wd) >> 8;
        OBJ[o] = (uint8_t)((176 * lv) >> 8);
        OBJ[o + 1] = (uint8_t)((96 * lv) >> 8);
        OBJ[o + 2] = (uint8_t)((44 * lv) >> 8);
        OBJ[o + 3] = 2;
      } else if (y >= 125 && x >= 18 && x <= 46) {
        OBJ[o] = 70;
        OBJ[o + 1] = 62;
        OBJ[o + 2] = 60;
        OBJ[o + 3] = 3;
      }
    }
}

// ticks between the pulses of a burst, by Pitch: six at -1, three at the opening, two at 1
static inline int32_t gapFor(int32_t k) { return 2 + (((256 - k) * 4) >> 9); }

static inline int32_t sparksFor(int32_t k) { return 1 + (((k + 256) * (k + 256) * 11) >> 18); }

static inline void rimPoint(int j, int32_t& rx, int32_t& ry) {
  const int32_t a = PH[j];
  rx = TXQ + ((cosT(a) * TRX) >> 6);
  ry = TYQ - ((sinT(a) * TRY) >> 6);
}

static void reset(int32_t nn) {
  n = nn;
  cap = NNODE / nn;
  for (int j = 0; j < NSPK; j++) {
    NN[j] = 0;
    HT[j] = 0;
    AR[j] = 0;
    TN[j] = 0;
    PH[j] = nn == 1 ? 256 : nn < 6 ? 90 + ((2 * j + 1) * 332) / (2 * nn) : 40 + ((2 * j + 1) * 432) / (2 * nn);
  }
}

static void addTip(int j, int32_t i, int32_t dx, int32_t dy, int32_t w) {
  if (TN[j] >= NTIP) return;
  const int t = j * NTIP + TN[j]++;
  TI[t] = i;
  TDX[t] = dx;
  TDY[t] = dy;
  TW[t] = w;
}

// a new burst: each spark keeps what its heat allows of its old tree
static void burst() {
  const int32_t nn = sparksFor(k1);
  if (nn != n) reset(nn);
  // the player leans into the coil and eases off, a new aim every dozen seconds or so
  if (rndi(20) == 0) tg = 224 + rndi(177);
  env += ((tg - env) >> 3) + rndi(33) - 16;
  env = env < 224 ? 224 : env > 400 ? 400 : env;
  // a draught crosses the room one way and the other, and the hot channels lean with it
  wx += rndi(23) - 11 - (wx >> 5);
  wx = wx < -48 ? -48 : wx > 48 ? 48 : wx;
  const int32_t np = (PUL[(k2 + 128) >> 8] * env) >> 8;
  pulses = np < 2 ? 2 : np;
  pi = 0;
  const int32_t w0 = n == 1 ? 3 : n <= 4 ? 2 : 1;
  const int32_t lo = n == 1 ? 236 : n < 6 ? 90 : 40, hi = n == 1 ? 276 : n < 6 ? 422 : 472;
  for (int j = 0; j < n; j++) {
    if (n > 1 && rndi(16) == 0) {
      // now and then a spark lets go of its channel and breaks out somewhere else on the rim
      NN[j] = 0;
      PH[j] = lo + rndi(hi - lo + 1);
    } else {
      const int32_t ph = PH[j] + rndi(21) - 10;
      PH[j] = ph < lo ? lo : ph > hi ? hi : ph;
    }
    const int b = j * cap;
    int32_t rx, ry;
    rimPoint(j, rx, ry);
    AR[j] = 0;
    TN[j] = 0;
    // how far along its old channel this burst runs before it strikes out fresh
    const int32_t hh = (HT[j] >> 8) > 236 ? 236 : HT[j] >> 8;
    const int32_t keep = NN[j] ? (NN[j] * hh * (128 + rndi(129))) >> 16 : 0;
    if (keep >= 2) {
      NX[b] = rx;
      NY[b] = ry;
      DX[b] = 0;
      DY[b] = 0;
      for (int i = 1; i < keep; i++) {
        // the air bends the old channel, a little more at each step out from the root, and
        // lifts it, inside the panel's margin
        const int p = NP[b + i];
        DX[b + i] = (int16_t)(DX[p] + rndi(33) - 16);
        DY[b + i] = (int16_t)(DY[p] + rndi(33) - 16);
        const int32_t x = NX[b + i] + DX[b + i] + (wx >> 1);
        const int32_t y = NY[b + i] + DY[b + i] - 4;
        NX[b + i] = x < -2048 ? -2048 : x > 18431 ? 18431 : x;
        NY[b + i] = y < -2048 ? -2048 : y > 32255 ? 32255 : y;
        NA[b + i] = 0;
      }
      NA[b] = 0;
      NN[j] = keep;
      for (int i = 0; i < keep; i++) MK[b + i] = 0;
      for (int i = 1; i < keep; i++) MK[NP[b + i]] = 1;
      for (int i = keep - 1; i >= 1 && TN[j] < NTIP; i--) {
        if (MK[b + i]) continue;
        const int p = NP[b + i];
        int32_t dx = NX[b + i] - NX[p], dy = NY[b + i] - NY[p];
        const int32_t len = isqrt(dx * dx + dy * dy);
        if (len < 16) continue;
        dx = (dx * 16384) / len;
        dy = (dy * 16384) / len;
        addTip(j, b + i, dx, dy, NW[b + i]);
      }
    } else {
      NX[b] = rx;
      NY[b] = ry;
      NP[b] = -1;
      NW[b] = (uint8_t)w0;
      NA[b] = 0;
      NN[j] = 1;
      addTip(j, b, cosT(PH[j]), -sinT(PH[j]), w0);
    }
  }
}

// the stamp of one point into the glow, at Q8 LEDs
static void stamp(int32_t px, int32_t py, int32_t a, int32_t core) {
  const int32_t ix = px >> 8, iy = py >> 8;
  const int k = (((py >> 6) & 3) * 4 + ((px >> 6) & 3)) * 25;
  for (int dy = -2; dy <= 2; dy++) {
    const int32_t y = iy + dy;
    if (y < 0 || y >= H) continue;
    for (int dx = -2; dx <= 2; dx++) {
      const int32_t x = ix + dx;
      if (x < 0 || x >= W) continue;
      const int i = y * W + x;
      HL[i] = (uint16_t)cap16(HL[i] + ((a * KH[k + (dy + 2) * 5 + dx + 2]) >> 4));
    }
  }
  if (core && ix >= 0 && ix < W - 1 && iy >= 0 && iy < H - 1) {
    const int32_t fx = (px >> 6) & 3, fy = (py >> 6) & 3;
    const int i = iy * W + ix;
    const int32_t c = core * 80;
    CR[i] = (uint16_t)cap16(CR[i] + ((c * (4 - fx) * (4 - fy)) >> 4));
    CR[i + 1] = (uint16_t)cap16(CR[i + 1] + ((c * fx * (4 - fy)) >> 4));
    CR[i + W] = (uint16_t)cap16(CR[i + W] + ((c * (4 - fx) * fy) >> 4));
    CR[i + W + 1] = (uint16_t)cap16(CR[i + W + 1] + ((c * fx * fy) >> 4));
  }
}

static void segment(int32_t x0, int32_t y0, int32_t x1, int32_t y1, int32_t a, int32_t core) {
  const int32_t dx = x1 - x0, dy = y1 - y0;
  const int32_t ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
  const int32_t m = ax > ay ? ax : ay;
  const int32_t steps = (m >> 8) + 1;
  for (int32_t t = 0; t < steps; t++) stamp(x0 + (dx * t) / steps, y0 + (dy * t) / steps, a, core);
}

// one pulse: every tip steps on, then the whole tree flashes
static void pulse() {
  const int32_t l = (FN[n] * (256 - ((k4 * 112) >> 8))) >> 8;
  const int32_t jag = 70 + (((256 - k4) * 60) >> 9);
  const int32_t ap = AP[gapFor(k4)];
  const int32_t pb = 3000 + (((k4 + 256) * 7000) >> 9);
  const int32_t bx = 32 << 8, by = (-12 + (((k3 + 256) * 74) >> 9)) * 256;
  for (int j = 0; j < n; j++) {
    const int b = j * cap;
    HT[j] = HT[j] + 3600 > 65535 ? 65535 : HT[j] + 3600;
    if (!AR[j]) {
      const int32_t tn = TN[j];
      for (int k = 0; k < tn && !AR[j]; k++) {
        const int t = j * NTIP + k;
        int32_t p = TI[t], dx = TDX[t], dy = TDY[t];
        const int32_t w = TW[t];
        if (p < 0) continue;
        for (int st = 0; st < SUB; st++) {
          if (NN[j] >= cap) {
            p = -1;
            break;
          }
          // the heading wanders a little; each step jags off it and does not remember the jag
          const int32_t a = rndi(2 * HWAN + 1) - HWAN;
          const int32_t c = cosT(a), sn = sinT(a);
          int32_t ndx = (dx * c - dy * sn) >> 14;
          int32_t ndy = (dx * sn + dy * c) >> 14;
          const int32_t x = NX[p], y = NY[p];
          // the hot air lifts and drifts, the field pushes out from the toroid
          ndy -= 900;
          ndx += wx * 10;
          const int32_t ox = (x - TXQ) >> 5, oy = ((y - TYQ) * 4) >> 4;
          const int32_t ol = isqrt(ox * ox + oy * oy) + 1;
          const int32_t fo = (2000 * 384) / (384 + ol);  // weaker away from the toroid
          ndx += (ox * fo) / ol;
          ndy += (oy * fo) / ol;
          // the grounded ball draws a near tip
          const int32_t vx = bx - x, vy = by - y;
          const int32_t d = isqrt(vx * vx + vy * vy) + 1;
          if (d < (24 << 8)) {
            const int32_t pull = (((24 << 8) - d) * 9000) / (24 << 8);
            ndx += (vx * pull) / d;
            ndy += (vy * pull) / d;
          }
          const int32_t len = isqrt(ndx * ndx + ndy * ndy) + 1;
          dx = (ndx * 16384) / len;
          dy = (ndy * 16384) / len;
          const int32_t ja = rndi(2 * jag + 1) - jag;
          const int32_t jc = cosT(ja), js = sinT(ja);
          const int32_t sx0 = (dx * jc - dy * js) >> 14, sy0 = (dx * js + dy * jc) >> 14;
          const int32_t nx = x + ((sx0 * l) >> 14), ny = y + ((sy0 * l) >> 14);
          const int i = b + NN[j]++;
          NX[i] = nx;
          NY[i] = ny;
          NP[i] = (int16_t)p;
          NW[i] = (uint8_t)w;
          NA[i] = 0;
          p = i;
          if (w > 0 && (int32_t)(rnd32() >> 16) < pb) {
            const int32_t sg = rndi(2) ? 1 : -1;
            const int32_t turn = sg * (60 + rndi(100));
            const int32_t tc = cosT(turn), ts = sinT(turn);
            addTip(j, i, (dx * tc - dy * ts) >> 14, (dx * ts + dy * tc) >> 14, w - 1);
          }
          if (nx < -(8 << 8) || nx >= (72 << 8) || ny < -(8 << 8) || ny >= (126 << 8)) {
            p = -1;
            break;
          }
          // close enough to the ball to strike it
          const int32_t sx = bx - nx, sy = by - ny;
          if (sx * sx + sy * sy < ((4 + w) << 8) * ((4 + w) << 8)) {
            int q = i;
            for (int h = 0; h < 3 && NN[j] < cap; h++) {
              const int m = b + NN[j]++;
              NX[m] = NX[q] + ((bx - NX[q]) >> 1) + rndi(129) - 64;
              NY[m] = NY[q] + ((by - NY[q]) >> 1) + rndi(129) - 64;
              NP[m] = (int16_t)q;
              NW[m] = 3;
              NA[m] = 0;
              q = m;
            }
            for (int r = q; r >= 0; r = NP[r]) NA[r] = 1;
            AR[j] = 1;
            fl = 255;
            p = -1;
            break;
          }
        }
        TI[t] = p;
        TDX[t] = dx;
        TDY[t] = dy;
      }
      // drop the tips that stopped
      int m = 0;
      for (int k = 0; k < TN[j]; k++) {
        const int t = j * NTIP + k;
        if (TI[t] < 0) continue;
        const int u = j * NTIP + m++;
        TI[u] = TI[t];
        TDX[u] = TDX[t];
        TDY[u] = TDY[t];
        TW[u] = TW[t];
      }
      TN[j] = m;
    }
    // the flash of the whole tree
    const int32_t fa = (FA[n] * ap) >> 8;
    for (int i = b + 1; i < b + NN[j]; i++) {
      const int p = NP[i];
      if (NA[i]) {
        segment(NX[p], NY[p], NX[i], NY[i], 255, 255);
      } else {
        const int32_t a = (AW[NW[i]] * fa) >> 8;
        segment(NX[p], NY[p], NX[i], NY[i], AR[j] ? (a * 150) >> 8 : a, NW[i] >= 2 ? a : NW[i] == 1 ? a >> 1 : 0);
      }
    }
  }
  bool any = false;
  for (int j = 0; j < n; j++)
    if (AR[j]) any = true;
  if (any) fl = fl > 200 ? fl : 200;
}

static void racing() {
  // a white spark races down the outside of the winding, and all of its path flashes each tick
  if (rn < 48) {
    RXA[rn] = (rax + 26) << 8;
    RYA[rn] = ray;
    rn++;
  }
  rax += rndi(5) - 2;
  rax = rax < 0 ? 0 : rax > 12 ? 12 : rax;
  ray += 70 + rndi(60);
  for (int k = 1; k < rn; k++) segment(RXA[k - 1], RYA[k - 1], RXA[k], RYA[k], 160, 160);
  segment(RXA[rn - 1], RYA[rn - 1], (rax + 26) << 8, ray, 255, 255);
  fl = fl > 230 ? fl : 230;
}

static void tick() {
  for (int i = 0; i < NPX; i++) {
    HL[i] = (uint16_t)((HL[i] * 246) >> 8);
    CR[i] = (uint16_t)((CR[i] * 214) >> 8);
  }
  fl = (fl * 225) >> 8;
  for (int j = 0; j < NSPK; j++) HT[j] -= HT[j] >> 6;
  rnext--;
  if (rac > 0) {
    racing();
    if (--rac == 0 || ray >= (124 << 8)) {
      rac = 0;
      wait = 24;
    }
    return;
  }
  if (rnext <= 0 && pulses == 0) {
    rac = 40;
    ray = 107 << 8;
    rax = 6;
    rn = 0;
    rnext = 7200 + rndi(10800);
    return;
  }
  if (pulses > 0) {
    if (--pi <= 0) {
      pulse();
      pulses--;
      pi = gapFor(k4);
      if (pulses == 0) {
        wait = 8 + rndi(10);
      }
    }
  } else if (--wait <= 0) {
    burst();
  }
}

static void clearState() {
  for (int i = 0; i < NPX; i++) HL[i] = CR[i] = 0;
  for (int i = 0; i < NNODE; i++) {
    NX[i] = NY[i] = 0;
    NP[i] = 0;
    NW[i] = NA[i] = MK[i] = 0;
    DX[i] = DY[i] = 0;
  }
  for (int j = 0; j < NSPK; j++) NN[j] = PH[j] = HT[j] = AR[j] = TN[j] = 0;
  for (int t = 0; t < NSPK * NTIP; t++) TI[t] = TDX[t] = TDY[t] = TW[t] = 0;
  n = cap = 0;
  pulses = pi = wait = fl = 0;
  env = 256;
  tg = 256;
  wx = 0;
  rac = ray = rax = rnext = rn = 0;
}

void setup() {
  consts();
  if (!HL) HL = (uint16_t*)PFMem::alloc(NPX * 2);
  if (!CR) CR = (uint16_t*)PFMem::alloc(NPX * 2);
  if (!OBJ) OBJ = (uint8_t*)PFMem::alloc(NPX * 4);
  init = 0;
  acc = 0;
  if (HL && CR && OBJ) {
    objects();
    clearState();
  }
}

static bool ready() { return HL && CR && OBJ; }

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &breakoutK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &pulsesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &rodK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &pitchK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  k1 = knob256(breakoutK, -256, 256);
  k2 = knob256(pulsesK, 0, 1024);
  k3 = knob256(rodK, -256, 256);
  k4 = knob256(pitchK, -256, 256);
  if (!init) {
    init = 1;
    reset(sparksFor(k1));
    rnext = 7200 + rndi(10800);
    wait = 1;
    for (int t = 0; t < WARM; t++) tick();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !init) {
    PFCanvas::present();
    return;
  }
  const int32_t by = -12 + (((k3 + 256) * 74) >> 9);  // the ball's middle, LEDs
  const int32_t amb = 120 + ((fl * 150) >> 8);
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int i = y * W + x;
      const int32_t h = HL[i] >> 6, c = CR[i] >> 6;
      const int32_t th = TONE[h > 1023 ? 1023 : h], tc = TONE[c > 1023 ? 1023 : c];
      int32_t r = (th * 150 + tc * 255) >> 8;
      int32_t g = (th * 64 + tc * 228) >> 8;
      int32_t b = (th * 255 + tc * 255) >> 8;
      // the room, lit by the sparks
      r += (fl * 14) >> 8;
      g += (fl * 6) >> 8;
      b += (fl * 26) >> 8;
      const int o = i * 4;
      int32_t kind = OBJ[o + 3], orr = OBJ[o], og = OBJ[o + 1], ob = OBJ[o + 2];
      if (!kind) {
        // the rod and its ball
        const int32_t ex = x - 32, ey = y - by;
        if (ex * ex + ey * ey <= 10) {
          const int32_t lv = 200 - (ey * 22) + (ex * 10);
          orr = (lv * 120) >> 8;
          og = (lv * 124) >> 8;
          ob = (lv * 138) >> 8;
          kind = 4;
        } else if (y < by - 2 && (x == 31 || x == 32)) {
          orr = x == 31 ? 92 : 56;
          og = x == 31 ? 96 : 58;
          ob = x == 31 ? 108 : 66;
          kind = 4;
        }
      }
      if (kind == 1 && n == 1 && y >= 96 && y <= 97 && (x == 31 || x == 32)) {
        orr = 170;
        og = 174;
        ob = 190;
      }
      if (kind) {
        int32_t lit = amb + (h >> 1);
        lit = lit > 300 ? 300 : lit;
        r += (orr * lit) >> 8;
        g += (og * lit) >> 8;
        b += (ob * lit) >> 8;
      }
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
    }
  }
  PFCanvas::present();
}

}  // namespace BurstMode
