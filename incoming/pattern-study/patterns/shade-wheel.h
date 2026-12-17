// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Shade Wheel
// Author:  patternflow-lab
// Lineage: original, pattern round 584; after cattle that follow the shade of a single field
//          tree through a hot day
// Twin:    incoming/pattern-study/patterns/shade-wheel.js (the JavaScript is the source of truth)
//
// The device's copy of Shade Wheel, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a sine of 4096 steps from
// Bhaskara's approximation, an arctangent of 257 steps from a quadratic and a
// sphere's height of 257 steps by bit-by-bit square roots, so the JavaScript
// builds the same ones; the crown's lobes, normals and leaf gaps are built once
// when the pattern starts. A tick moves the sun, at most four clouds and 16
// cows, each cow testing the tree's shadow and the clouds at its own place and
// pushing off the others within 16 LEDs. A frame marks the tree's shadow inside
// the box that holds it, each LED walking two sums along and across the shadow
// and reading the crown's opacity with one bilinear sample; marks the clouds'
// shadows puff by puff and the cows' shadows inside their boxes; lights the
// ground with one table read and three multiplies an LED; draws each cow as a
// rounded box and a head in a 15 LED box; and lays the crown over it, 2304
// texels each lit by one dot product. The frame, the grass's colour and the
// light at each LED are 56 KB from PFMem in setup(). No libm call runs after
// setup() and nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace ShadeWheel {
const char* NAME = "Shade Wheel";
const char* const KNOB_LABELS[4] = {"Rank", "Herd", "Heat", "Clouds"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int32_t TICK = 16667;
constexpr int WARM = 3600;
constexpr uint32_t PHS = 170433;
constexpr int NC = 16;
constexpr int32_t COUNTS[5] = {3, 5, 8, 12, 16};
constexpr int NK = 4;
constexpr int NPF = 3;
constexpr int CN = 48;
constexpr int CO = 24;
constexpr int32_t TX = 32 << 8, TY = 64 << 8;
constexpr int CX0 = 32 - CO, CY0 = 64 - CO;
constexpr int32_t PAL[18] = {236, 222, 190, 244, 240, 230, 206, 158, 100, 160, 86, 52, 186, 160, 126, 52, 46, 44};

// knobs, opening where the Lab opens them
float rankK = 0.0f;
float herdK = 2.0f;
float heatK = 0.0f;
float cloudsK = 0.06f;

static int16_t SN[4096];
static int32_t ATN[257];
static int32_t SQ[257];

static uint8_t* FB = nullptr;   // the frame, from PFMem
static uint8_t* ALB = nullptr;  // the grass's colour
static uint8_t* LIT = nullptr;  // how much direct sun reaches each LED

static int init = 0;
static int32_t accu = 0;
static uint32_t rs = 1;
static int32_t n = 8, sd = 0;
static uint32_t ph = 0;
static int32_t rk = 256, hv = 256, cv = 256, hvOld = -1;
// the sun this tick
static int32_t ax = 0, ay = 0, d8 = 0, h8 = 0, hgt = 0, sinE = 0, cosE = 0;
// the crown
static uint8_t OP[CN * CN], CA[CN * CN], LV[CN * CN], CU[CN * CN];
static int8_t NXc[CN * CN], NYc[CN * CN], NZc[CN * CN];
static int32_t LOB[8];
// the cows
static int32_t PX[NC], PY[NC], VX[NC], VY[NC], HD[NC], HT[NC], RK[NC], CC[NC];
static int32_t ST[NC], TM[NC], HU[NC], HL[NC], TL[NC], GZ[NC], MV[NC], SL[NC];
// the clouds
static int32_t KX[NK], KY[NK], KV[NK], KD[NK], KON[NK];
static int32_t PFX[NK * NPF], PFY[NK * NPF], PRX[NK * NPF], PRY[NK * NPF];
static int32_t knext = 0;
static int32_t L[96];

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
static inline int32_t cosF(int32_t a) { return SN[((a >> 4) + 1024) & 4095]; }

static int32_t isqrt(int32_t v) {
  if (v <= 0) return 0;
  uint32_t nn = (uint32_t)v, res = 0, bit = 1u << 30;
  while (bit > nn) bit >>= 2;
  while (bit != 0) {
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

static int32_t iatan2(int32_t y, int32_t x) {
  if (x == 0 && y == 0) return 0;
  const int32_t aax = x < 0 ? -x : x, aay = y < 0 ? -y : y;
  int32_t a;
  if (aax >= aay) a = ATN[(aay * 256) / aax];
  else a = 16384 - ATN[(aax * 256) / aay];
  if (x < 0) a = 32768 - a;
  if (y < 0) a = 65536 - a;
  return a & 65535;
}

static inline uint32_t hash2(int32_t x, int32_t y, int32_t k) {
  uint32_t h = (uint32_t)x * 374761393u + (uint32_t)y * 668265263u + (uint32_t)k * 2246822519u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return h ^ (h >> 16);
}

static void consts() {
  for (int32_t i = 0; i < 2048; i++) {
    const int32_t v = i * (2048 - i);
    const int32_t q = (int32_t)(((int64_t)v * 65536) / (5242880 - v));
    SN[i] = (int16_t)q;
    SN[i + 2048] = (int16_t)-q;
  }
  for (int32_t t = 0; t <= 256; t++) ATN[t] = ((8192 * t) >> 8) + ((2847 * t * (256 - t)) >> 16);
  for (int32_t e = 0; e <= 256; e++) SQ[e] = isqrt((256 - e) * 256);
}

// ---- the tree ----

static void crown() {
  for (int k = 0; k < 4; k++) LOB[k] = (int32_t)(rnd() & 65535);
  static uint8_t CLt[18 * 18];
  for (int i = 0; i < 18 * 18; i++) CLt[i] = (uint8_t)rndi(256);
  for (int32_t j = 0; j < CN; j++)
    for (int32_t i = 0; i < CN; i++) {
      const int32_t gx = i * 85, gy = j * 85;
      const int32_t ix = gx >> 8, iy = gy >> 8, fx = gx & 255, fy = gy & 255;
      const int32_t a = CLt[iy * 18 + ix] * (256 - fx) + CLt[iy * 18 + ix + 1] * fx;
      const int32_t b = CLt[(iy + 1) * 18 + ix] * (256 - fx) + CLt[(iy + 1) * 18 + ix + 1] * fx;
      CU[j * CN + i] = (uint8_t)((a * (256 - fy) + b * fy) >> 16);
    }
  for (int32_t j = 0; j < CN; j++)
    for (int32_t i = 0; i < CN; i++) {
      const int32_t o = j * CN + i;
      const int32_t dx = ((i - CO) << 8) + 128, dy = ((j - CO) << 8) + 128;
      const int32_t th = iatan2(dy, dx);
      int32_t r = 3328;
      r += (sinF(3 * th + LOB[0]) * 280) >> 14;
      r += (sinF(5 * th + LOB[1]) * 190) >> 14;
      r += (sinF(2 * th + LOB[2]) * 160) >> 14;
      r += (sinF(7 * th + LOB[3]) * 110) >> 14;
      const int32_t d = isqrt(dx * dx + dy * dy);
      const int32_t hh = (int32_t)(hash2(i, j, 7) & 255);
      int32_t al = r - d + 128 + ((hh - 128) >> 1);
      al = al < 0 ? 0 : al > 255 ? 255 : al;
      CA[o] = (uint8_t)al;
      const int32_t e = d >= r ? 256 : (d * d) / ((r * r) >> 8);
      const int32_t z = SQ[e > 256 ? 256 : e];
      const int32_t cu = CU[o];
      const int32_t gxx = i > 0 && i < CN - 1 ? CU[o + 1] - CU[o - 1] : 0;
      const int32_t gyy = j > 0 && j < CN - 1 ? CU[o + CN] - CU[o - CN] : 0;
      const int32_t nx = (dx * 160) / r - gxx * 2, ny = (dy * 160) / r - gyy * 2, nz = 60 + ((z * 140) >> 8);
      int32_t nl = isqrt(nx * nx + ny * ny + nz * nz);
      if (!nl) nl = 1;
      NXc[o] = (int8_t)((nx * 127) / nl);
      NYc[o] = (int8_t)((ny * 127) / nl);
      NZc[o] = (int8_t)((nz * 127) / nl);
      int32_t op = 255;
      if (cu < 70) op = 120 + cu + (hh >> 2);
      if (op > 255) op = 255;
      OP[o] = (uint8_t)((al * op) >> 8);
      LV[o] = (uint8_t)((cu >> 1) + (hh >> 2));
    }
}

static void sunSet() {
  const int32_t a = (int32_t)(ph >> 16);
  const int32_t c = cosF(a), sn = sinF(a);
  ax = sn;
  ay = -c;
  d8 = 3584 + ((3456 * c) >> 14) + ((3712 * ((c * c) >> 14)) >> 14);
  h8 = (d8 * 5) / 28;
  hgt = (16384 - c) >> 7;
  sinE = 75 + ((hgt * 130) >> 8);
  cosE = isqrt(65536 - sinE * sinE);
}

static int32_t shadeUV(int32_t u, int32_t v) {
  int32_t uu = u - d8;
  if (uu > h8) uu -= h8;
  else if (uu < -h8) uu += h8;
  else uu = 0;
  const int32_t px = ((uu * ax - v * ay) >> 14) + (CO << 8) - 128;
  const int32_t py = ((uu * ay + v * ax) >> 14) + (CO << 8) - 128;
  int32_t sh = 0;
  const int32_t ix = px >> 8, iy = py >> 8;
  if (ix >= 0 && iy >= 0 && ix < CN - 1 && iy < CN - 1) {
    const int32_t fx = px & 255, fy = py & 255, o = iy * CN + ix;
    const int32_t a = OP[o] * (256 - fx) + OP[o + 1] * fx;
    const int32_t b = OP[o + CN] * (256 - fx) + OP[o + CN + 1] * fx;
    sh = (a * (256 - fy) + b * fy) >> 16;
  }
  if (u > 0 && u < d8 - h8) {
    const int32_t av = v < 0 ? -v : v;
    if (av < 400) {
      const int32_t t = 255 - (av * 255) / 400;
      if (t > sh) sh = t;
    }
  }
  return sh;
}

static int32_t shadeAt(int32_t x8, int32_t y8) {
  const int32_t qx = x8 - TX, qy = y8 - TY;
  return shadeUV((qx * ax + qy * ay) >> 14, (qy * ax - qx * ay) >> 14);
}

// ---- the clouds ----

static void newCloud(int k) {
  KON[k] = 1;
  KD[k] = 120 + rndi(60) + ((cv * 50) >> 9);
  const int32_t big = 10 + ((cv * 12) >> 9);
  KV[k] = 14 + rndi(10);
  KY[k] = rndi(H) << 8;
  int32_t ext = 0;
  for (int p = 0; p < NPF; p++) {
    const int q = k * NPF + p;
    PRX[q] = (big + rndi(big)) << 8;
    PRY[q] = (8 + rndi(big)) << 8;
    PFX[q] = (rndi(3 * big) - big) * 256;
    PFY[q] = (rndi(2 * big) - big) * 256;
    const int32_t e = PFX[q] + PRX[q];
    if (e > ext) ext = e;
  }
  KX[k] = -ext - 256;
}

static int32_t cloudAt(int32_t x8, int32_t y8) {
  int32_t best = 0;
  for (int k = 0; k < NK; k++) {
    if (!KON[k]) continue;
    for (int p = 0; p < NPF; p++) {
      const int q = k * NPF + p;
      const int32_t dx = (x8 - KX[k] - PFX[q]) >> 4, dy = (y8 - KY[k] - PFY[q]) >> 4;
      const int32_t rx = PRX[q] >> 4, ry = PRY[q] >> 4;
      if (dx >= rx || dx <= -rx || dy >= ry || dy <= -ry) continue;
      const int32_t e = ((dx * dx) << 6) / ((rx * rx) >> 6) + ((dy * dy) << 6) / ((ry * ry) >> 6);
      if (e >= 4096) continue;
      int32_t c = ((4096 - e) * 5) >> 1;
      if (c > 4096) c = 4096;
      c = (c * KD[k]) >> 12;
      if (c > best) best = c;
    }
  }
  return best;
}

// ---- the herd ----

static void cowAt(int i, int edge) {
  if (edge) {
    PX[i] = (rndi(2) ? -6 : W + 6) * 4096;
    PY[i] = (16 + rndi(H - 32)) << 12;
  } else {
    PX[i] = (6 + rndi(W - 12)) << 12;
    PY[i] = (8 + rndi(H - 16)) << 12;
  }
  VX[i] = 0;
  VY[i] = 0;
  HD[i] = (int32_t)(rnd() & 65535);
  HT[i] = HD[i];
  RK[i] = rndi(256);
  const int32_t c = rndi(16);
  CC[i] = c < 4 ? 0 : c < 7 ? 1 : c < 10 ? 2 : c < 13 ? 3 : c < 15 ? 4 : 5;
  ST[i] = 1;
  TM[i] = 0;
  HU[i] = rndi(3000);
  HL[i] = 0;
  TL[i] = rndi(600);
  GZ[i] = (int32_t)(rnd() & 65535);
  MV[i] = 0;
  SL[i] = rndi(1536) - 768;
}

static void tick() {
  ph += PHS;
  sunSet();
  for (int k = 0; k < NK; k++) {
    if (!KON[k]) continue;
    KX[k] += KV[k];
    int gone = 1;
    for (int p = 0; p < NPF; p++) {
      const int q = k * NPF + p;
      if (KX[k] + PFX[q] - PRX[q] < (W << 8)) gone = 0;
    }
    if (gone) KON[k] = 0;
  }
  if (knext > 0) {
    knext--;
  } else if (cv > 0) {
    for (int k = 0; k < NK; k++)
      if (!KON[k]) {
        newCloud(k);
        break;
      }
    const int32_t gap = 6000 - ((cv * 5400) >> 9);
    knext = gap + rndi(gap);
  }
  const int32_t want = hv >> 1;
  const int32_t strict = rk;
  for (int i = 0; i < n; i++) {
    const int32_t x8 = PX[i] >> 4, y8 = PY[i] >> 4;
    const int32_t tree = shadeAt(x8, y8), cl = cloudAt(x8, y8);
    const int32_t lit = 255 - (tree > cl ? tree : cl);
    const int32_t stress = (lit * want) >> 8;
    const int32_t field = ((255 - cl) * want) >> 8;
    int32_t st = ST[i];
    if (st == 3) {
      if (--TM[i] <= 0) st = 1;
    } else if (st == 2) {
      TM[i]--;
      if (TM[i] <= 0) {
        if (field > 70) st = 1;
        else TM[i] = 600 + rndi(900);
      } else if (stress > 170) {
        st = 1;
      }
    } else {
      HU[i]++;
      if (field < 45 && rndi(64) == 0) {
        st = 2;
        TM[i] = 600 + rndi(900);
      } else if (HU[i] > 2400 + ((want * want) >> 3)) {
        st = 2;
        HU[i] = rndi(600);
        TM[i] = 600 + rndi(900);
        GZ[i] = (HD[i] + 32768 + rndi(16384) - 8192) & 65535;
      } else if (st == 0) {
        if (stress > 110) {
          if (++TM[i] > 45) st = 1;
        } else {
          TM[i] = 0;
        }
      }
    }
    int32_t dvx = 0, dvy = 0;
    if (st == 1) {
      const int32_t qx = x8 - TX, qy = y8 - TY;
      int32_t u = (qx * ax + qy * ay) >> 14;
      const int32_t lo = d8 - h8 - 1024, hi = d8 + h8 + 1024;
      u = u < lo ? lo : u > hi ? hi : u;
      const int32_t v = SL[i];
      const int32_t tx = TX + ((u * ax - v * ay) >> 14), ty = TY + ((u * ay + v * ax) >> 14);
      const int32_t dx = (tx - x8) >> 2, dy = (ty - y8) >> 2;
      const int32_t d = isqrt(dx * dx + dy * dy);
      if (d < 160 || (lit < 60 && d < 640)) {
        st = 0;
        TM[i] = 0;
      } else {
        int32_t sp = stress > 140 && d > 1280 ? 200 : 136;
        if (d < 256) sp = (sp * d) >> 8;
        dvx = (dx * sp) / d;
        dvy = (dy * sp) / d;
      }
    } else if (st == 2) {
      if (MV[i] > 0) {
        MV[i]--;
        dvx = (cosF(GZ[i]) * 48) >> 14;
        dvy = (sinF(GZ[i]) * 48) >> 14;
      } else if (rndi(90) == 0) {
        MV[i] = 40 + rndi(120);
        GZ[i] = (GZ[i] + rndi(24576) - 12288) & 65535;
      }
    } else if (st == 3) {
      dvx = VX[i];
      dvy = VY[i];
    }
    const int32_t r0 = 1536 - 128 + ((strict * 256) >> 9);
    for (int j = 0; j < n; j++) {
      if (j == i) continue;
      const int32_t dx = x8 - (PX[j] >> 4), dy = y8 - (PY[j] >> 4);
      if (dx > 4096 || dx < -4096 || dy > 4096 || dy < -4096) continue;
      int32_t rr = r0;
      const int32_t dr = RK[j] - RK[i];
      if (dr > 0) rr += (r0 * ((dr * strict) >> 9)) >> 8;
      if (dx * dx + dy * dy >= rr * rr) continue;
      int32_t d = isqrt(dx * dx + dy * dy);
      if (!d) d = 1;
      const int32_t push = ((rr - d) * 160) / rr;
      dvx += (dx * push) / d;
      dvy += (dy * push) / d;
      if (dr > 60 && strict > 256 && st != 3 && d < rr - 256 && rndi(4096) < ((strict - 256) >> 7)) {
        st = 3;
        TM[i] = 50 + rndi(60);
        VX[i] = (dx * 300) / d;
        VY[i] = (dy * 300) / d;
      }
    }
    const int32_t m = 5 << 8;
    if (x8 < m) dvx += (m - x8) >> 2;
    if (x8 > (W << 8) - m) dvx -= (x8 - (W << 8) + m) >> 2;
    if (y8 < m) dvy += (m - y8) >> 2;
    if (y8 > (H << 8) - m) dvy -= (y8 - (H << 8) + m) >> 2;
    {
      const int32_t dx = x8 - TX, dy = y8 - TY;
      if (dx < 768 && dx > -768 && dy < 768 && dy > -768) {
        dvx += dx >> 3;
        dvy += dy >> 3;
      }
    }
    ST[i] = st;
    if (st == 3) {
      VX[i] = (VX[i] * 250) >> 8;
      VY[i] = (VY[i] * 250) >> 8;
    } else {
      VX[i] += (dvx - VX[i]) >> 3;
      VY[i] += (dvy - VY[i]) >> 3;
    }
    PX[i] += VX[i];
    PY[i] += VY[i];
    const int32_t vx = VX[i], vy = VY[i];
    if (vx * vx + vy * vy > 900) HT[i] = iatan2(vy, vx);
    else if (st == 0 && rndi(500) == 0) HT[i] = (HD[i] + rndi(24576) - 12288) & 65535;
    const int32_t dh = ((HT[i] - HD[i] + 32768) & 65535) - 32768;
    HD[i] = (HD[i] + (dh >> 4)) & 65535;
    HL[i] = st == 2 ? 1 : 0;
    if (--TL[i] < 0) TL[i] = 120 + rndi(400);
  }
}

// ---- the knobs ----

static void grass() {
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t gx = x * 32, gy = y * 32;
      const int32_t ix = gx >> 8, iy = gy >> 8, fx = gx & 255, fy = gy & 255;
      const int32_t h00 = (int32_t)(hash2(ix, iy, sd) & 255), h10 = (int32_t)(hash2(ix + 1, iy, sd) & 255);
      const int32_t h01 = (int32_t)(hash2(ix, iy + 1, sd) & 255), h11 = (int32_t)(hash2(ix + 1, iy + 1, sd) & 255);
      const int32_t a = h00 * (256 - fx) + h10 * fx, b = h01 * (256 - fx) + h11 * fx;
      const int32_t lo = (a * (256 - fy) + b * fy) >> 16;
      const uint32_t hf = hash2(x, y, sd + 1);
      const int32_t fine = (int32_t)(hash2(x >> 1, y >> 1, sd + 2) & 31) - 16 + (int32_t)(hf & 15) - 8;
      int32_t dry = hv - 128 + ((lo - 128) >> 1);
      dry = dry < 0 ? 0 : dry > 512 ? 512 : dry;
      int32_t r = 104 + ((dry * 98) >> 9) + (fine >> 1);
      int32_t g = 150 + ((dry * 8) >> 9) + (fine >> 1);
      int32_t b2 = 52 + ((dry * 22) >> 9) + (fine >> 2);
      if ((hash2(x >> 1, y >> 1, sd + 3) & 255) < 12) {
        r = (r * 180) >> 8;
        g = (g * 190) >> 8;
        b2 = (b2 * 170) >> 8;
      }
      const int32_t dx = (x << 8) + 128 - TX, dy = (y << 8) + 128 - TY;
      const int32_t dd = isqrt(dx * dx + dy * dy) >> 8;
      int32_t worn = (22 - dd) * 30 + ((lo - 128) >> 1) + ((int32_t)((hf >> 16) & 63) - 32);
      worn = worn < 0 ? 0 : worn > 220 ? 220 : worn;
      r += ((150 - r) * worn) >> 8;
      g += ((122 - g) * worn) >> 8;
      b2 += ((86 - b2) * worn) >> 8;
      const int32_t o = (y * W + x) * 3;
      ALB[o] = (uint8_t)(r < 0 ? 0 : r > 255 ? 255 : r);
      ALB[o + 1] = (uint8_t)(g < 0 ? 0 : g > 255 ? 255 : g);
      ALB[o + 2] = (uint8_t)(b2 < 0 ? 0 : b2 > 255 ? 255 : b2);
    }
}

void setup() {
  consts();
  if (!FB) FB = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  if (!ALB) ALB = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  if (!LIT) LIT = (uint8_t*)PFMem::alloc((size_t)W * H);
  init = 0;
  accu = 0;
  hvOld = -1;
  for (int k = 0; k < NK; k++) KON[k] = 0;
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &rankK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &herdK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &heatK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &cloudsK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!FB || !ALB || !LIT) return;
  rk = knob256(rankK, -256, 256) + 256;
  hv = knob256(heatK, -256, 256) + 256;
  cv = knob256(cloudsK, -256, 256) + 256;
  int32_t ni = (knob256(herdK, 0, 1024) + 128) >> 8;
  if (ni > 4) ni = 4;
  const int32_t nn = COUNTS[ni];
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    sd = rndi(4096);
    ph = (uint32_t)(rndi(14336) - 7168 - 9362) << 16;
    crown();
    n = nn;
    for (int i = 0; i < NC; i++) cowAt(i, 0);
    knext = 600 + rndi(1800);
    for (int i = 0; i < WARM; i++) tick();
  }
  if (nn != n) {
    for (int i = n; i < nn; i++) cowAt(i, 1);
    n = nn;
  }
  if (hv != hvOld) {
    hvOld = hv;
    grass();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  accu += us;
  while (accu >= TICK) {
    accu -= TICK;
    tick();
  }
}

// ---- the picture ----

static void lights() {
  const int32_t sr = 236 + ((hgt * 14) >> 8), sg = 168 + ((hgt * 66) >> 8), sb = 96 + ((hgt * 100) >> 8);
  const int32_t ar = 54, ag = 70, ab = 128;
  for (int32_t k = 0; k < 32; k++) {
    L[k] = ar + (sr * k) / 31;
    L[32 + k] = ag + (sg * k) / 31;
    L[64 + k] = ab + (sb * k) / 31;
  }
}

static void drawCow(int i) {
  const int32_t cx = PX[i] >> 4, cy = PY[i] >> 4;
  const int32_t ch = cosF(HD[i]), sh = sinF(HD[i]);
  const int32_t tree = shadeAt(cx, cy), cl = cloudAt(cx, cy);
  const int32_t lit = 255 - (tree > cl ? tree : cl);
  const int32_t su = (-ax * ch - ay * sh) >> 14, sv = (ax * sh - ay * ch) >> 14;
  const int32_t cE = cosE, sE = sinE;
  const int32_t c3 = CC[i] * 3;
  const int32_t hx = HL[i] ? 1408 : 1254;
  const int32_t tl = TL[i];
  const int32_t tsw = tl < 40 ? (sinF(tl * 1638) * 300) >> 14 : 0;
  const int32_t x0 = (cx >> 8) - 7, y0 = (cy >> 8) - 7;
  for (int32_t y = y0; y <= y0 + 14; y++) {
    if (y < 0 || y >= H) continue;
    for (int32_t x = x0; x <= x0 + 14; x++) {
      if (x < 0 || x >= W) continue;
      const int32_t dx = (x << 8) + 128 - cx, dy = (y << 8) + 128 - cy;
      const int32_t u = (dx * ch + dy * sh) >> 14, v = (dy * ch - dx * sh) >> 14;
      const int32_t uu = (u * u) >> 8, vv = (v * v) >> 8;
      const int32_t eu = (uu * 211) >> 8, ev = (vv * 773) >> 8;
      const int32_t e = ((eu * eu) >> 12) + ev;
      int32_t k = 0, nu = 0, nv = 0, z = 0, f = 256;
      if (e < 4096) {
        k = ((4096 - e) * 3) >> 4;
        z = SQ[e >> 4];
        nu = (u * 230) / 1101;
        nv = (v * 230) / 589;
      } else {
        const int32_t hu = u - hx, hd = ((hu * hu) >> 8) + vv;
        if (hd < 430) {
          k = ((430 - hd) * 255) / 180;
          z = SQ[(hd * 256) / 430];
          nu = (hu * 180) / 330;
          nv = (v * 180) / 330;
          f = 225;
        } else {
          const int32_t eu2 = u - hx + 330, ev2 = (v < 0 ? -v : v) - 470;
          const int32_t ed = ((eu2 * eu2) >> 8) + ((ev2 * ev2) >> 8);
          if (ed < 120) {
            k = 200;
            z = 160;
            f = 200;
          } else {
            const int32_t tu = u + 1190, tv = v - tsw;
            const int32_t td = ((tu * tu) >> 8) + ((tv * tv) >> 8);
            if (td < 100) {
              k = 180;
              z = 120;
              f = 140;
            }
          }
        }
      }
      if (k <= 0) continue;
      if (k > 255) k = 255;
      int32_t ndl = (((((nu * su) >> 14) + ((nv * sv) >> 14)) * cE) >> 8) + ((z * sE) >> 8);
      ndl = ndl < 0 ? 0 : ndl > 256 ? 256 : ndl;
      const int32_t sunk = (lit * ndl) >> 11;
      const int32_t amb = 150 + ((z * 106) >> 8);
      const int32_t o = (y * W + x) * 3;
      for (int c = 0; c < 3; c++) {
        const int32_t base = (PAL[c3 + c] * f) >> 8;
        const int32_t Lc = ((L[c * 32] * amb) >> 8) + L[c * 32 + sunk] - L[c * 32];
        int32_t col = (base * Lc) >> 8;
        col = col > 255 ? 255 : col;
        FB[o + c] = (uint8_t)(FB[o + c] + (((col - FB[o + c]) * k) >> 8));
      }
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !FB || !ALB || !LIT) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  memset(LIT, 255, (size_t)W * H);
  const int32_t ex = d8 + h8;
  const int32_t ccx = TX + ((ex * ax) >> 14), ccy = TY + ((ex * ay) >> 14);
  const int32_t rad = 19 << 8;
  int32_t bx0 = (ccx < TX ? ccx : TX) - rad, bx1 = (ccx > TX ? ccx : TX) + rad;
  int32_t by0 = (ccy < TY ? ccy : TY) - rad, by1 = (ccy > TY ? ccy : TY) + rad;
  bx0 = bx0 < 0 ? 0 : bx0 >> 8;
  by0 = by0 < 0 ? 0 : by0 >> 8;
  bx1 = bx1 >> 8;
  by1 = by1 >> 8;
  if (bx1 > W - 1) bx1 = W - 1;
  if (by1 > H - 1) by1 = H - 1;
  for (int32_t y = by0; y <= by1; y++) {
    const int32_t qy = (y << 8) + 128 - TY;
    const int32_t qx = (bx0 << 8) + 128 - TX;
    int32_t U = qx * ax + qy * ay, V = qy * ax - qx * ay;
    const int32_t du = 256 * ax, dv = -256 * ay;
    for (int32_t x = bx0; x <= bx1; x++) {
      const int32_t sh = shadeUV(U >> 14, V >> 14);
      LIT[y * W + x] = (uint8_t)(255 - sh);
      U += du;
      V += dv;
    }
  }
  for (int k = 0; k < NK; k++) {
    if (!KON[k]) continue;
    for (int p = 0; p < NPF; p++) {
      const int q = k * NPF + p;
      const int32_t pcx = KX[k] + PFX[q], pcy = KY[k] + PFY[q];
      const int32_t rx = PRX[q] >> 4, ry = PRY[q] >> 4;
      int32_t x0 = (pcx - PRX[q]) >> 8, x1 = (pcx + PRX[q]) >> 8;
      int32_t y0 = (pcy - PRY[q]) >> 8, y1 = (pcy + PRY[q]) >> 8;
      if (x0 < 0) x0 = 0;
      if (y0 < 0) y0 = 0;
      if (x1 > W - 1) x1 = W - 1;
      if (y1 > H - 1) y1 = H - 1;
      int32_t irx = (rx * rx) >> 6, iry = (ry * ry) >> 6;
      if (!irx) irx = 1;
      if (!iry) iry = 1;
      for (int32_t y = y0; y <= y1; y++) {
        const int32_t dy = ((y << 8) + 128 - pcy) >> 4;
        if (dy >= ry || dy <= -ry) continue;
        const int32_t ey = ((dy * dy) << 6) / iry;
        for (int32_t x = x0; x <= x1; x++) {
          const int32_t dx = ((x << 8) + 128 - pcx) >> 4;
          if (dx >= rx || dx <= -rx) continue;
          const int32_t e = ((dx * dx) << 6) / irx + ey;
          if (e >= 4096) continue;
          int32_t c = ((4096 - e) * 5) >> 1;
          if (c > 4096) c = 4096;
          c = (c * KD[k]) >> 12;
          const int32_t o = y * W + x;
          if (255 - c < LIT[o]) LIT[o] = (uint8_t)(255 - c);
        }
      }
    }
  }
  const int32_t so = (d8 * 26) >> 8;
  for (int i = 0; i < n; i++) {
    const int32_t cx = (PX[i] >> 4) + ((so * ax) >> 14), cy = (PY[i] >> 4) + ((so * ay) >> 14);
    const int32_t ch = cosF(HD[i]), sh = sinF(HD[i]);
    const int32_t x0 = (cx >> 8) - 6, y0 = (cy >> 8) - 6;
    for (int32_t y = y0; y <= y0 + 12; y++) {
      if (y < 0 || y >= H) continue;
      for (int32_t x = x0; x <= x0 + 12; x++) {
        if (x < 0 || x >= W) continue;
        const int32_t dx = (x << 8) + 128 - cx, dy = (y << 8) + 128 - cy;
        const int32_t u = (dx * ch + dy * sh) >> 14, v = (dy * ch - dx * sh) >> 14;
        const int32_t e = ((((u * u) >> 8) * 211) >> 8) + ((((v * v) >> 8) * 773) >> 8);
        if (e < 4096) {
          const int32_t o = y * W + x;
          const int32_t l = (LIT[o] * 60) >> 8;
          if (l < LIT[o]) LIT[o] = (uint8_t)l;
        }
      }
    }
  }
  lights();
  for (int32_t o = 0, p = 0; o < W * H; o++, p += 3) {
    const int32_t k = LIT[o] >> 3;
    const int32_t r = (ALB[p] * L[k]) >> 8, g = (ALB[p + 1] * L[32 + k]) >> 8, b = (ALB[p + 2] * L[64 + k]) >> 8;
    FB[p] = (uint8_t)(r > 255 ? 255 : r);
    FB[p + 1] = (uint8_t)(g > 255 ? 255 : g);
    FB[p + 2] = (uint8_t)(b > 255 ? 255 : b);
  }
  for (int i = 0; i < n; i++) drawCow(i);
  const int32_t sx = (-ax * cosE) >> 8, sy = (-ay * cosE) >> 8, sz = sinE << 6;
  for (int32_t j = 0; j < CN; j++) {
    const int32_t y = CY0 + j;
    for (int32_t i = 0; i < CN; i++) {
      const int32_t o = j * CN + i;
      const int32_t al = CA[o];
      if (!al) continue;
      const int32_t x = CX0 + i;
      int32_t ndl = (((NXc[o] * sx + NYc[o] * sy + NZc[o] * sz) >> 13) * 3) >> 1;
      ndl = ndl < 0 ? 0 : ndl > 256 ? 256 : ndl;
      const int32_t lv = LV[o];
      const int32_t p = (y * W + x) * 3;
      const int32_t sk = (ndl * 31) >> 8;
      const int32_t lr = 44 + (lv >> 1), lg = 86 + (lv >> 1), lb = 26 + (lv >> 2);
      for (int c = 0; c < 3; c++) {
        const int32_t base = c == 0 ? lr : c == 1 ? lg : lb;
        const int32_t Lc = ((L[c * 32] * 150) >> 8) + L[c * 32 + sk] - L[c * 32];
        int32_t col = (base * Lc) >> 8;
        col = col > 255 ? 255 : col;
        FB[p + c] = (uint8_t)(FB[p + c] + (((col - FB[p + c]) * al) >> 8));
      }
    }
  }
  for (int32_t y = 0; y < FRAME_H; y++)
    for (int32_t x = 0; x < FRAME_W; x++) {
      const int32_t o = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, FB[o], FB[o + 1], FB[o + 2]);
    }
  PFCanvas::present();
}
}  // namespace ShadeWheel
