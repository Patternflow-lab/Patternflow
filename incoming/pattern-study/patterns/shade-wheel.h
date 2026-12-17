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
// builds the same ones. The crown's 60 leaf clumps, their heights, normals and
// leaf gaps, and the breeze's field of gusts are built once when the pattern
// starts, the grass again when a knob changes it. A tick moves the sun, at most
// four clouds and 21 cows, each cow testing the tree's shadow and the clouds at
// its own place and pushing off the others with one division a pair, and
// presses the grass under each cow. A frame marks the clouds' shadows puff by
// puff, an add and a table read an LED; draws the tree's shadow inside the box
// that holds it (a bilinear read of the crown's opacity an LED) and the crown's
// light in a clear sky only when the sun has gone two steps of the sine table,
// the two on alternate steps; copies the tree's shadow and lays each cow's on
// it inside its own box; lights the ground with one read of the gusts (the two
// rows added once a row, each row 192 long so the read never wraps), and blends
// their sheen only where the sun is strong; draws each cow inside the box round
// it as it stands; and lays the crown over it, the colour worked out again only
// under a cloud. The frame, the grass, the light at each LED, the two shadows,
// the pressed grass, the gusts and the crown are 144 KB from PFMem in setup();
// the crown's clumps are built in the frame's memory before the first frame.
// No libm call runs after setup() and nothing is allocated after it.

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
const char* const KNOB_LABELS[4] = {"Sward", "Herd", "Heat", "Clouds"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int32_t TICK = 16667;
constexpr int WARM = 3600;
constexpr uint32_t PHS = 198842;
constexpr int NC = 21;
constexpr int32_t COUNTS[5] = {3, 5, 8, 13, 21};
constexpr int32_t ZS[5] = {352, 304, 256, 212, 176};
constexpr int NK = 4;
constexpr int NPF = 3;
constexpr int NCL = 60;
constexpr int CN = 64;
constexpr int CH = 32;
constexpr int32_t TPL = 426;
constexpr int32_t CAMY = -3584;
constexpr int32_t STRICT = 320;
constexpr int32_t COATS[16] = {1, 1, 1, 0, 0, 3, 3, 3, 2, 2, 4, 4, 5, 5, 0, 1};
constexpr int32_t PAL[21] = {232, 218, 186, 242, 238, 230, 168, 74, 42, 44, 40, 40, 104, 80, 76, 200, 152, 96, 120, 86, 56};

// knobs, opening where the Lab opens them
float swardK = 0.0f;
float herdK = 2.0f;
float heatK = 0.0f;
float cloudsK = 0.06f;

static int16_t SN[4096];
static int32_t PALF[84];  // the palette again for the body, the head, the ears and the tail
static int32_t ATN[257];
static int32_t SQ[257];

// from PFMem in setup()
static uint8_t* FB = nullptr;   // the frame
static uint8_t* ALB = nullptr;  // the grass's colour
static uint8_t* LIT = nullptr;  // how much sky and sun the clouds leave each LED
static uint8_t* SHD = nullptr;  // how much of the sun the tree takes
static uint8_t* CSH = nullptr;  // the tree's shadow with the cows' laid on it, this frame
static uint8_t* TR = nullptr;   // the pressed grass
static uint8_t* GW = nullptr;   // the gusts, 128 x 128, each row 192 long so a read of 64 never wraps
static int16_t GS[W];           // the two reads added, along one row
static uint8_t* OP = nullptr;   // the crown: opacity to the sun
static uint8_t* CA = nullptr;   //            coverage seen from above
static uint8_t* LV = nullptr;   //            brightness of the leaves
static int8_t* NXc = nullptr;   //            normals, Q7
static int8_t* NYc = nullptr;
static int8_t* NZc = nullptr;
static uint8_t* ND = nullptr;   // the crown in full sky, kept from one step of the sun to the next
static uint8_t* CR = nullptr;
static uint8_t* CG = nullptr;
static uint8_t* CB = nullptr;

static int init = 0;
static int32_t accu = 0;
static uint32_t rs = 1;
static int32_t n = 8, sd = 0;
static uint32_t ph = 0;
static int32_t sw = 256, hv = 256, cv = 256, ni = -1, swOld = -1, hvOld = -1;
// where we stand
static int32_t zm = 256, iz = 256, xl = 0, xr = 0, yt = 0, yb = 0;
static int32_t WX[W], WY[H];
static int32_t CU[W], CV[W];  // a cow's box, column by column
static uint8_t CT[256];        // a cloud's shade at each depth into a puff
static int32_t shk = -1;      // the sun's step the tree's shadow was drawn for
static int32_t crk = -1;
// the sun this tick
static int32_t axh = 0;
static int32_t ax = 0, ay = 0, d8 = 0, h8 = 0, hgt = 0, sinE = 0, cosE = 0;
static int32_t LOB[4];
// the cows
static int32_t PX[NC], PY[NC], VX[NC], VY[NC], HD[NC], HT[NC], RK[NC], CC[NC];
static uint32_t PM[NC];
static int32_t ST[NC], TM[NC], HU[NC], HL[NC], TL[NC], GZ[NC], MV[NC], SL[NC];
// the clouds
static int32_t KX[NK], KY[NK], KV[NK], KD[NK], KON[NK];
static int32_t PFX[NK * NPF], PFY[NK * NPF], PRX[NK * NPF], PRY[NK * NPF];
static int32_t knext = 0;
static int32_t trow = 0;
static int32_t g1x = 0, g1y = 0, g2x = 0, g2y = 0, gv1 = 0, gv2 = 0;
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
  static const int32_t FF[4] = {256, 236, 210, 150};
  for (int32_t f = 0; f < 4; f++)
    for (int32_t j = 0; j < 21; j++) PALF[f * 21 + j] = (PAL[j] * FF[f]) >> 8;
}

// ---- where we stand ----

static void setZoom(int32_t k) {
  shk = -1;
  ni = k;
  zm = ZS[k];
  iz = 65536 / zm;
  for (int32_t x = 0; x < W; x++) WX[x] = ((x * 256 + 128 - 8192) * iz) >> 8;
  for (int32_t y = 0; y < H; y++) WY[y] = (((y * 256 + 128 - 16384) * iz) >> 8) + CAMY;
  xl = (-8192 * iz) >> 8;
  xr = (8192 * iz) >> 8;
  yt = ((-16384 * iz) >> 8) + CAMY;
  yb = ((16384 * iz) >> 8) + CAMY;
}
static inline int32_t sxOf(int32_t wx) { return ((wx * zm) >> 8) + 8192; }
static inline int32_t syOf(int32_t wy) { return (((wy - CAMY) * zm) >> 8) + 16384; }

// ---- the tree ----

static int32_t rimAt(int32_t th) {
  int32_t r = 5632;
  r += (sinF(3 * th + LOB[0]) * 520) >> 14;
  r += (sinF(5 * th + LOB[1]) * 330) >> 14;
  r += (sinF(2 * th + LOB[2]) * 380) >> 14;
  r += (sinF(7 * th + LOB[3]) * 180) >> 14;
  return r;
}

static void crown() {
  for (int k = 0; k < 4; k++) LOB[k] = (int32_t)(rnd() & 65535);
  // the clumps' heights and edges, built in the frame's memory before the first frame
  int16_t* HZ = (int16_t*)FB;
  int16_t* ED = (int16_t*)(FB + CN * CN * 2);
  for (int o = 0; o < CN * CN; o++) {
    HZ[o] = -1;
    ED[o] = -32000;
  }
  for (int c = 0; c < NCL; c++) {
    int32_t cx = 0, cy = 0, rc = 768;
    for (int t = 0; t < 12; t++) {
      const int32_t dx = rndi(14336) - 7168;
      const int32_t dy = rndi(14336) - 7168;
      const int32_t r = rimAt(iatan2(dy, dx));
      const int32_t q = 1024 + rndi(896);
      const int32_t d = isqrt(dx * dx + dy * dy);
      if (d + ((q * 3) >> 2) < r) {
        cx = dx;
        cy = dy;
        rc = q;
        break;
      }
    }
    const int32_t rr = rimAt(iatan2(cy, cx));
    const int32_t dc = isqrt(cx * cx + cy * cy);
    const int32_t e = dc >= rr ? 256 : (dc * dc) / ((rr * rr) >> 8);
    const int32_t hb = (SQ[e > 256 ? 256 : e] * 224) >> 8;
    const int32_t i0 = ((cx - rc) >> 8) + CH - 1, i1 = ((cx + rc) >> 8) + CH + 1;
    const int32_t j0 = ((cy - rc) >> 8) + CH - 1, j1 = ((cy + rc) >> 8) + CH + 1;
    for (int32_t j = j0 < 0 ? 0 : j0; j <= (j1 > CN - 1 ? CN - 1 : j1); j++)
      for (int32_t i = i0 < 0 ? 0 : i0; i <= (i1 > CN - 1 ? CN - 1 : i1); i++) {
        const int32_t dx = (i - CH) * 256 + 128 - cx, dy = (j - CH) * 256 + 128 - cy;
        const int32_t d2 = dx * dx + dy * dy;
        if (d2 >= (rc + 256) * (rc + 256)) continue;
        const int32_t d = isqrt(d2);
        const int32_t o = j * CN + i;
        if (rc - d > ED[o]) ED[o] = (int16_t)(rc - d);
        if (d < rc) {
          const int32_t h = hb + ((isqrt(rc * rc - d2) * 13) >> 8);
          if (h > HZ[o]) HZ[o] = (int16_t)h;
        }
      }
  }
  for (int32_t j = 0; j < CN; j++)
    for (int32_t i = 0; i < CN; i++) {
      const int32_t o = j * CN + i;
      int32_t al = ED[o] + 128;
      al = al < 0 ? 0 : al > 255 ? 255 : al;
      CA[o] = (uint8_t)al;
      if (!al) {
        OP[o] = 0;
        continue;
      }
      const int32_t hz = HZ[o] < 0 ? 0 : HZ[o];
      const int32_t hl = i > 0 && HZ[o - 1] > 0 ? HZ[o - 1] : 0, hr = i < CN - 1 && HZ[o + 1] > 0 ? HZ[o + 1] : 0;
      const int32_t hu = j > 0 && HZ[o - CN] > 0 ? HZ[o - CN] : 0, hd = j < CN - 1 && HZ[o + CN] > 0 ? HZ[o + CN] : 0;
      const int32_t nx = (hl - hr) * 2, ny = (hu - hd) * 2, nz = 64;
      int32_t nl = isqrt(nx * nx + ny * ny + nz * nz);
      if (!nl) nl = 1;
      NXc[o] = (int8_t)((nx * 127) / nl);
      NYc[o] = (int8_t)((ny * 127) / nl);
      NZc[o] = (int8_t)((nz * 127) / nl);
      const uint32_t hh = hash2(i, j, 7);
      int32_t cav = hz * 4 - hl - hr - hu - hd;
      cav = cav < -40 ? -40 : cav > 40 ? 40 : cav;
      int32_t lv = 70 + cav * 2 + ((hz * 3) >> 3) + ((int32_t)(hh & 63) - 32);
      lv = lv < 0 ? 0 : lv > 255 ? 255 : lv;
      LV[o] = (uint8_t)lv;
      int32_t op = 255;
      if (((hh >> 8) & 255) < 22) op = 150;
      if (ED[o] < 256) op = (op * (160 + (ED[o] > 0 ? (ED[o] * 95) >> 8 : 0))) >> 8;
      OP[o] = (uint8_t)((al * op) >> 8);
    }
}

static void gusts() {
  for (int32_t y = 0; y < 128; y++)
    for (int32_t x = 0; x < 128; x++) {
      int32_t v = 0;
      for (int32_t oc = 0; oc < 2; oc++) {
        const int32_t sh = 4 - oc, m = (8 << oc) - 1;
        const int32_t ix = x >> sh, iy = y >> sh, fx = ((x << (8 - sh)) & 255), fy = ((y << (8 - sh)) & 255);
        const int32_t h00 = (int32_t)(hash2(ix & m, iy & m, sd + 9 + oc) & 255), h10 = (int32_t)(hash2((ix + 1) & m, iy & m, sd + 9 + oc) & 255);
        const int32_t h01 = (int32_t)(hash2(ix & m, (iy + 1) & m, sd + 9 + oc) & 255), h11 = (int32_t)(hash2((ix + 1) & m, (iy + 1) & m, sd + 9 + oc) & 255);
        const int32_t a = h00 * (256 - fx) + h10 * fx, b = h01 * (256 - fx) + h11 * fx;
        v += ((a * (256 - fy) + b * fy) >> 16) * (oc ? 1 : 2);
      }
      GW[y * 192 + x] = (uint8_t)(v / 3);
      if (x < 64) GW[y * 192 + 128 + x] = (uint8_t)(v / 3);
    }
  gv1 = rndi(25) - 12;
  gv2 = rndi(25) - 12;
}

static void sunSet() {
  const int32_t a = (int32_t)(ph >> 16);
  const int32_t c = cosF(a), sn = sinF(a);
  ax = sn;
  ay = -c;
  axh = iatan2(ay, ax);
  d8 = 3830 + ((2314 * c) >> 14) + ((738 * ((c * c) >> 14)) >> 14);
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
  const int32_t wx = (uu * ax - v * ay) >> 14, wy = (uu * ay + v * ax) >> 14;
  const int32_t px = ((wx * TPL) >> 8) + (CH << 8) - 128, py = ((wy * TPL) >> 8) + (CH << 8) - 128;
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
    if (av < 320) {
      const int32_t t = 255 - (av * 255) / 320;
      if (t > sh) sh = t;
    }
  }
  return sh;
}

static inline int32_t shadeAt(int32_t x8, int32_t y8) { return shadeUV((x8 * ax + y8 * ay) >> 14, (y8 * ax - x8 * ay) >> 14); }

// ---- the clouds ----

static void newCloud(int k) {
  KON[k] = 1;
  KD[k] = 96 + rndi(48) + ((cv * 48) >> 9);
  const int32_t big = 16 + ((cv * 12) >> 9);
  KV[k] = 20 + rndi(14);
  KY[k] = yt + rndi((yb - yt) >> 8) * 256;
  int32_t ext = 0;
  for (int p = 0; p < NPF; p++) {
    const int q = k * NPF + p;
    PRX[q] = (big + rndi(big)) * 256;
    PRY[q] = (12 + rndi(big)) * 256;
    PFX[q] = (rndi(3 * big) - big) * 256;
    PFY[q] = (rndi(2 * big) - big) * 256;
    const int32_t e = PFX[q] + PRX[q];
    if (e > ext) ext = e;
  }
  KX[k] = xl - ext - 256;
}

static int32_t cloudGap(int32_t c) {
  const int32_t g = 880000 / c - 1120;
  return g < 300 ? 300 : g > 20000 ? 20000 : g;
}

static int32_t cloudDark(int k) { return cv >= 128 ? KD[k] : (KD[k] * cv) >> 7; }

static int32_t cloudAt(int32_t x8, int32_t y8) {
  int32_t best = 0;
  for (int k = 0; k < NK; k++) {
    if (!KON[k]) continue;
    const int32_t kd = cloudDark(k);
    for (int p = 0; p < NPF; p++) {
      const int q = k * NPF + p;
      const int32_t dx = (x8 - KX[k] - PFX[q]) >> 4, dy = (y8 - KY[k] - PFY[q]) >> 4;
      const int32_t rx = PRX[q] >> 4, ry = PRY[q] >> 4;
      if (dx >= rx || dx <= -rx || dy >= ry || dy <= -ry) continue;
      const int32_t e = ((dx * dx) << 6) / ((rx * rx) >> 6) + ((dy * dy) << 6) / ((ry * ry) >> 6);
      if (e >= 4096) continue;
      int32_t c = ((4096 - e) * 3) >> 1;
      if (c > 4096) c = 4096;
      c = (c * kd) >> 12;
      if (c > best) best = c;
    }
  }
  return best;
}

// ---- the herd ----

static void cowAt(int i, int edge) {
  if (edge) {
    PX[i] = (rndi(2) ? xl - 1536 : xr + 1536) * 16;
    PY[i] = (yt + 4096 + rndi((yb - yt - 8192) >> 8) * 256) * 16;
  } else {
    PX[i] = (xl + 1536 + rndi((xr - xl - 3072) >> 8) * 256) * 16;
    PY[i] = (yt + 1536 + rndi((yb - yt - 3072) >> 8) * 256) * 16;
  }
  VX[i] = 0;
  VY[i] = 0;
  HD[i] = (int32_t)(rnd() & 65535);
  HT[i] = HD[i];
  RK[i] = rndi(256);
  CC[i] = COATS[rndi(16)];
  PM[i] = rnd();
  ST[i] = 1;
  TM[i] = 0;
  HU[i] = rndi(3000);
  HL[i] = 0;
  TL[i] = rndi(600);
  GZ[i] = (int32_t)(rnd() & 65535);
  MV[i] = 0;
  SL[i] = rndi(1640) - 820;
}

static void press(int32_t sx, int32_t sy, int32_t r, int32_t amt) {
  int32_t x0 = (sx - r) >> 8, x1 = (sx + r) >> 8, y0 = (sy - r) >> 8, y1 = (sy + r) >> 8;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  const int32_t r2 = r * r;
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy = y * 256 + 128 - sy;
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t dx = x * 256 + 128 - sx;
      if (dx * dx + dy * dy >= r2) continue;
      const int32_t o = y * W + x;
      const int32_t t = TR[o] + amt;
      TR[o] = (uint8_t)(t > 255 ? 255 : t);
    }
  }
}

static void tick() {
  ph += PHS;
  sunSet();
  g1x = (g1x + 31) & 32767;
  g1y = (g1y + gv1) & 32767;
  g2x = (g2x + 19) & 32767;
  g2y = (g2y + gv2) & 32767;
  for (int k = 0; k < NK; k++) {
    if (!KON[k]) continue;
    KX[k] += KV[k];
    int gone = 1;
    for (int p = 0; p < NPF; p++) {
      const int q = k * NPF + p;
      if (KX[k] + PFX[q] - PRX[q] < xr) gone = 0;
    }
    if (gone) KON[k] = 0;
  }
  if (cv > 0) {
    const int32_t gap = cloudGap(cv);
    if (knext >= 2 * gap) knext = 2 * gap - 1;
    if (knext > 0) {
      knext--;
    } else {
      for (int k = 0; k < NK; k++)
        if (!KON[k]) {
          newCloud(k);
          break;
        }
      knext = gap + rndi(gap);
    }
  } else if (knext > 0) {
    knext--;
  }
  const int32_t want = hv >> 1;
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
        if (stress > 48) {
          if (++TM[i] > 45) st = 1;
        } else {
          TM[i] = 0;
        }
      }
    }
    int32_t dvx = 0, dvy = 0;
    if (st == 1) {
      int32_t u = (x8 * ax + y8 * ay) >> 14;
      const int32_t lo = d8 - h8 - 1229, hi = d8 + h8 + 1229;
      u = u < lo ? lo : u > hi ? hi : u;
      const int32_t v = SL[i] + 1024;
      const int32_t tx = (u * ax - v * ay) >> 14, ty = (u * ay + v * ax) >> 14;
      const int32_t dx = (tx - x8) >> 2, dy = (ty - y8) >> 2;
      const int32_t d = isqrt(dx * dx + dy * dy);
      if (d < 192 || lit < 90) {
        st = 0;
        TM[i] = 0;
      } else {
        int32_t sp = stress > 140 && d > 1280 ? 240 : 160;
        if (d < 256) sp = (sp * d) >> 8;
        dvx = (dx * sp) / d;
        dvy = (dy * sp) / d;
      }
    } else if (st == 2) {
      if (MV[i] > 0) {
        MV[i]--;
        dvx = (cosF(GZ[i]) * 56) >> 14;
        dvy = (sinF(GZ[i]) * 56) >> 14;
      } else if (rndi(90) == 0) {
        MV[i] = 40 + rndi(120);
        GZ[i] = (GZ[i] + rndi(24576) - 12288) & 65535;
      }
    } else if (st == 3) {
      dvx = VX[i];
      dvy = VY[i];
    }
    const int32_t r0 = 2048 + ((STRICT * 256) >> 9);
    for (int j = 0; j < n; j++) {
      if (j == i) continue;
      const int32_t dx = x8 - (PX[j] >> 4), dy = y8 - (PY[j] >> 4);
      if (dx > 4096 || dx < -4096 || dy > 4096 || dy < -4096) continue;
      int32_t rr = r0;
      const int32_t dr = RK[j] - RK[i];
      if (dr > 0) rr += (r0 * ((dr * STRICT) >> 10)) >> 8;
      const int32_t d2 = dx * dx + dy * dy, r2 = rr * rr;
      if (d2 >= r2) continue;
      // pushed off, hardest a third of the way in and nothing at the edge: no square root
      const int32_t t = (((r2 - d2) >> 8) << 10) / (((r2 >> 8) * rr) >> 10);
      dvx += (dx * t * 830) >> 20;
      dvy += (dy * t * 830) >> 20;
      if (dr > 90 && st != 3 && d2 < (rr - 384) * (rr - 384) && rndi(4096) == 0) {
        int32_t d = isqrt(d2);
        if (!d) d = 1;
        st = 3;
        TM[i] = 50 + rndi(60);
        VX[i] = (dx * 320) / d;
        VY[i] = (dy * 320) / d;
      }
    }
    const int32_t m = 5 << 8;
    if (x8 < xl + m) dvx += (xl + m - x8) >> 2;
    if (x8 > xr - m) dvx -= (x8 - xr + m) >> 2;
    if (y8 < yt + m) dvy += (yt + m - y8) >> 2;
    if (y8 > yb - m) dvy -= (y8 - yb + m) >> 2;
    if (x8 < 1024 && x8 > -1024 && y8 < 1024 && y8 > -1024) {
      dvx += x8 >> 3;
      dvy += y8 >> 3;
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
    const int32_t v2 = vx * vx + vy * vy;
    if (st != 0) {
      if (v2 > 900) HT[i] = iatan2(vy, vx);
    } else {
      // lying in the shade it turns to lie along the shadow, each a little its own way
      int32_t t = (axh + SL[i] * 4) & 65535;
      const int32_t dt = ((t - HD[i] + 32768) & 65535) - 32768;
      if (dt > 16384 || dt < -16384) t = (t + 32768) & 65535;
      HT[i] = t;
    }
    const int32_t dh = ((HT[i] - HD[i] + 32768) & 65535) - 32768;
    HD[i] = (HD[i] + (dh >> 4)) & 65535;
    HL[i] = st == 2 ? 1 : 0;
    if (--TL[i] < 0) TL[i] = 120 + rndi(400);
    const int32_t sx = sxOf(PX[i] >> 4), sy = syOf(PY[i] >> 4);
    if (st == 0) press(sx, sy, (666 * zm) >> 8, 2);
    else if (v2 > 900) press(sx, sy, (358 * zm) >> 8, 1);
  }
  for (int32_t o = trow * W, e = o + 4 * W; o < e; o++)
    if (TR[o]) TR[o]--;
  trow = (trow + 4) & 127;
}

// ---- the knobs ----

static void grass() {
  const int32_t amp = 6 + ((sw * 26) >> 9);
  const int32_t seed = (sw * 60) >> 9;
  const int32_t patch = 4 + ((sw * 72) >> 9);
  const int32_t tus = 512 - sw;
  const int32_t dens = (tus * tus * 115) >> 18;
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t gx = WX[x] + 65536, gy = WY[y] + 65536;
      int32_t ix = gx >> 11, iy = gy >> 11, fx = (gx >> 3) & 255, fy = (gy >> 3) & 255;
      int32_t h00 = (int32_t)(hash2(ix, iy, sd) & 255), h10 = (int32_t)(hash2(ix + 1, iy, sd) & 255);
      int32_t h01 = (int32_t)(hash2(ix, iy + 1, sd) & 255), h11 = (int32_t)(hash2(ix + 1, iy + 1, sd) & 255);
      int32_t a = h00 * (256 - fx) + h10 * fx, b = h01 * (256 - fx) + h11 * fx;
      const int32_t lo = (a * (256 - fy) + b * fy) >> 16;
      ix = gx >> 10;
      iy = gy >> 10;
      fx = (gx >> 2) & 255;
      fy = (gy >> 2) & 255;
      h00 = (int32_t)(hash2(ix, iy, sd + 4) & 255);
      h10 = (int32_t)(hash2(ix + 1, iy, sd + 4) & 255);
      h01 = (int32_t)(hash2(ix, iy + 1, sd + 4) & 255);
      h11 = (int32_t)(hash2(ix + 1, iy + 1, sd + 4) & 255);
      a = h00 * (256 - fx) + h10 * fx;
      b = h01 * (256 - fx) + h11 * fx;
      const int32_t mid = (a * (256 - fy) + b * fy) >> 16;
      const uint32_t hf = hash2(x, y, sd + 1);
      const int32_t fine = (((int32_t)(hf & 255) - 128) * amp) >> 7;
      int32_t dry = hv - 128 + ((lo - 128) >> 1);
      dry = dry < 0 ? 0 : dry > 512 ? 512 : dry;
      const int32_t pm = ((mid - 128) * patch) >> 7;
      int32_t r = 104 + ((dry * 98) >> 9) + pm + fine;
      int32_t g = 150 + ((dry * 8) >> 9) + pm + fine;
      int32_t b2 = 52 + ((dry * 22) >> 9) + ((pm + fine) >> 1);
      if ((int32_t)((hf >> 8) & 255) < seed) {
        r += (226 - r) >> 1;
        g += (212 - g) >> 1;
        b2 += (168 - b2) >> 1;
      }
      // a hot day scorches the field in patches, bleached on the rises and burnt brown in the hollows
      if (hv > 256) {
        const int32_t d = lo - 128 + ((mid - 128) >> 1);
        int32_t k = ((d < 0 ? -d : d) * (hv - 256)) >> 7;
        k = k > 200 ? 200 : k;
        if (d > 0) {
          r += ((236 - r) * k) >> 8;
          g += ((214 - g) * k) >> 8;
          b2 += ((150 - b2) * k) >> 8;
        } else {
          r += ((112 - r) * k) >> 8;
          g += ((84 - g) * k) >> 8;
          b2 += ((52 - b2) * k) >> 8;
        }
      }
      // grazed short: dark rank tussocks where old dung lay, and earth trodden bare
      const uint32_t ht = hash2(gx >> 11, gy >> 11, sd + 5);
      if ((int32_t)(ht & 255) < dens) {
        const int32_t ox = 660 + ((((int32_t)((ht >> 8) & 255)) * 728) >> 8);
        const int32_t oy = 660 + ((((int32_t)((ht >> 16) & 255)) * 728) >> 8);
        const int32_t dx = (gx & 2047) - ox, dy = (gy & 2047) - oy;
        const int32_t d2 = ((dx * dx + dy * dy) >> 8) + ((int32_t)((hf >> 4) & 255) << 1) - 256;
        const int32_t rr = 700 + (int32_t)((ht >> 24) & 255) * 3;
        if (d2 < rr) {
          int32_t k = ((rr - d2) << 9) / rr;
          k = k > 230 ? 230 : k;
          r += ((46 - r) * k) >> 8;
          g += ((84 - g) * k) >> 8;
          b2 += ((28 - b2) * k) >> 8;
        }
      }
      int32_t bare = ((lo - 176) * 6 * tus) >> 9;
      bare = bare < 0 ? 0 : bare > 200 ? 200 : bare;
      if (bare) {
        bare = (bare * (192 + (int32_t)((hf >> 24) & 63))) >> 8;
        r += ((128 - r) * bare) >> 8;
        g += ((100 - g) * bare) >> 8;
        b2 += ((70 - b2) * bare) >> 8;
      }
      const int32_t wx = WX[x], wy = WY[y];
      const int32_t dd = isqrt(wx * wx + wy * wy) >> 8;
      int32_t worn = (15 - dd) * 30 + ((lo - 128) >> 1) + ((int32_t)((hf >> 16) & 63) - 32);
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
  if (!SHD) SHD = (uint8_t*)PFMem::alloc((size_t)W * H);
  if (!CSH) CSH = (uint8_t*)PFMem::alloc((size_t)W * H);
  if (!TR) TR = (uint8_t*)PFMem::alloc((size_t)W * H);
  if (!GW) GW = (uint8_t*)PFMem::alloc((size_t)128 * 192);
  if (!OP) OP = (uint8_t*)PFMem::alloc((size_t)CN * CN * 10);
  if (OP) {
    CA = OP + CN * CN;
    LV = OP + CN * CN * 2;
    NXc = (int8_t*)(OP + CN * CN * 3);
    NYc = (int8_t*)(OP + CN * CN * 4);
    NZc = (int8_t*)(OP + CN * CN * 5);
    ND = OP + CN * CN * 6;
    CR = OP + CN * CN * 7;
    CG = OP + CN * CN * 8;
    CB = OP + CN * CN * 9;
  }
  init = 0;
  accu = 0;
  ni = -1;
  shk = -1;
  crk = -1;
  swOld = -1;
  hvOld = -1;
  trow = 0;
  g1x = g1y = g2x = g2y = 0;
  for (int k = 0; k < NK; k++) KON[k] = 0;
  if (TR) memset(TR, 0, (size_t)W * H);
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

static inline bool ready() { return FB && ALB && LIT && SHD && CSH && TR && GW && OP; }

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &swardK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &herdK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &heatK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &cloudsK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  sw = knob256(swardK, -256, 256) + 256;
  hv = knob256(heatK, -256, 256) + 256;
  cv = knob256(cloudsK, -256, 256) + 256;
  int32_t k = (knob256(herdK, 0, 1024) + 128) >> 8;
  if (k > 4) k = 4;
  const int32_t nn = COUNTS[k];
  int fresh = 0;
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    sd = rndi(4096);
    ph = (uint32_t)(rndi(14336) - 7168 - 9362) << 16;
    setZoom(k);
    crown();
    gusts();
    n = nn;
    for (int i = 0; i < NC; i++) cowAt(i, 0);
    knext = rndi(cloudGap(cv > 0 ? cv : 1));
    for (int i = 0; i < WARM; i++) tick();
    fresh = 1;
  }
  if (k != ni) {
    setZoom(k);
    memset(TR, 0, (size_t)W * H);
    for (int i = n; i < nn; i++) cowAt(i, 1);
    n = nn;
    fresh = 1;
  }
  if (fresh || hv != hvOld || sw != swOld) {
    hvOld = hv;
    swOld = sw;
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
  const int32_t f = 90 + ((hv * 166) >> 9);
  const int32_t sr = ((236 + ((hgt * 14) >> 8)) * f) >> 8, sg = ((168 + ((hgt * 66) >> 8)) * f) >> 8, sb = ((96 + ((hgt * 100) >> 8)) * f) >> 8;
  const int32_t ar = 112 - ((hv * 64) >> 9), ag = 122 - ((hv * 62) >> 9), ab = 116 - ((hv * 20) >> 9);
  for (int32_t k = 0; k < 32; k++) {
    L[k] = ar + (sr * k) / 31;
    L[32 + k] = ag + (sg * k) / 31;
    L[64 + k] = ab + (sb * k) / 31;
  }
}

static inline int32_t coat(int i, int32_t u, int32_t v, int part) {
  const int32_t c = CC[i];
  if (part == 2) return c == 3 || c == 4 ? 3 : 4;
  if (c == 0) return 0;
  if (c == 3) return 3;
  if (c == 5) return part ? 6 : 5;
  if (c == 2) return part ? 1 : 2;
  if (c == 4) return (u < 0 ? -u : u) < 380 && !part ? 1 : 3;
  if (part) return 1;
  int32_t cu = ((u + 1536) * 171) >> 16, cv2 = ((v + 768) * 171) >> 16;
  cu = cu < 0 ? 0 : cu > 7 ? 7 : cu;
  cv2 = cv2 < 0 ? 0 : cv2 > 3 ? 3 : cv2;
  return (PM[i] >> (cv2 * 8 + cu)) & 1 ? 3 : 1;
}

static void drawCow(int i) {
  const int32_t cx = PX[i] >> 4, cy = PY[i] >> 4;
  const int32_t ch = cosF(HD[i]), sh = sinF(HD[i]);
  // the box round the cow as it stands
  const int32_t ach = ch < 0 ? -ch : ch, ash = sh < 0 ? -sh : sh;
  const int32_t mx = cx + ((256 * ch) >> 14), my = cy + ((256 * sh) >> 14);
  const int32_t ex = (2048 * ach + 640 * ash) >> 14, ey = (2048 * ash + 640 * ach) >> 14;
  int32_t x0 = sxOf(mx - ex) >> 8, x1 = (sxOf(mx + ex) >> 8) + 1;
  int32_t y0 = syOf(my - ey) >> 8, y1 = (syOf(my + ey) >> 8) + 1;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  if (x0 > x1 || y0 > y1) return;
  for (int32_t x = x0; x <= x1; x++) {
    const int32_t dx = WX[x] - cx;
    CU[x] = dx * ch;
    CV[x] = dx * sh;
  }
  const int32_t tree = shadeAt(cx, cy), cl = cloudAt(cx, cy);
  const int32_t lit = 255 - (tree > cl ? tree : cl);
  const int32_t su = (-ax * ch - ay * sh) >> 14, sv = (ax * sh - ay * ch) >> 14;
  const int32_t cE = cosE, sE = sinE;
  const int32_t hx = HL[i] ? 1720 : 1500;
  const int32_t tl = TL[i];
  const int32_t tsw = tl < 40 ? (sinF(tl * 1638) * 360) >> 14 : 0;
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy = WY[y] - cy;
    const int32_t yu = dy * sh, yv = dy * ch;
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t u = (CU[x] + yu) >> 14;
      if (u >= 2304 || u <= -1792) continue;
      const int32_t v = (yv - CV[x]) >> 14;
      if (v >= 640 || v <= -640) continue;
      const int32_t uu = (u * u) >> 8, vv = (v * v) >> 8;
      const int32_t eu = (uu * 152) >> 8, ev = (vv * 655) >> 8;
      const int32_t e = ((eu * eu) >> 12) + ev;
      int32_t k = 0, nu = 0, nv = 0, z = 0, part = 0, f = 0;
      if (e < 4096) {
        k = ((4096 - e) * 3) >> 4;
        z = SQ[e >> 4];
        nu = (u * 230) / 1331;
        nv = (v * 230) / 640;
      } else if (u > 900) {
        // the head, an egg narrowing to the muzzle
        const int32_t hu = u - hx;
        int32_t vk = 2983 + hu * 2;
        vk = vk < 1500 ? 1500 : vk;
        const int32_t hq = ((((hu * hu) >> 8) * 856) >> 8) + ((vv * vk) >> 8);
        if (hq < 4096) {
          k = ((4096 - hq) * 255) / 1100;
          z = SQ[hq >> 4];
          nu = (hu * 180) / 560;
          nv = (v * 180) / 300;
          part = hu > 300 ? 2 : 1; // the muzzle
          f = 21;
        } else {
          // the ears, out to each side behind it
          const int32_t eu2 = u - hx + 300, ev2 = (v < 0 ? -v : v) - 430;
          const int32_t ed = ((eu2 * eu2) >> 8) * 53 + ((ev2 * ev2) >> 8) * 24;
          if (ed < 4096) {
            k = 220;
            z = 150;
            part = 1;
            f = 42;
          }
        }
      } else if (u < -1280) {
        // the tail, hanging straight or swishing
        int32_t t = -1300 - u;
        t = t < 0 ? 0 : t;
        const int32_t vt = (tsw * t * 146) >> 16;
        const int32_t dv = v > vt ? v - vt : vt - v;
        if (dv < (t > 330 ? 140 : 80)) {
          k = 200;
          z = 100;
          f = 63;
        }
      }
      if (k <= 0) continue;
      if (k > 255) k = 255;
      const int32_t c3 = f + coat(i, u, v, part) * 3;
      int32_t ndl = (((((nu * su) >> 14) + ((nv * sv) >> 14)) * cE) >> 8) + ((z * sE) >> 8);
      ndl = ndl < 0 ? 0 : ndl > 256 ? 256 : ndl;
      const int32_t sunk = (lit * ndl) >> 11;
      const int32_t amb = 150 + ((z * 106) >> 8);
      int32_t r = (PALF[c3] * (((L[0] * amb) >> 8) + L[sunk] - L[0])) >> 8;
      int32_t g = (PALF[c3 + 1] * (((L[32] * amb) >> 8) + L[32 + sunk] - L[32])) >> 8;
      int32_t b = (PALF[c3 + 2] * (((L[64] * amb) >> 8) + L[64 + sunk] - L[64])) >> 8;
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (b > 255) b = 255;
      const int32_t o = (y * W + x) * 3;
      if (k == 255) {
        FB[o] = (uint8_t)r;
        FB[o + 1] = (uint8_t)g;
        FB[o + 2] = (uint8_t)b;
      } else {
        FB[o] = (uint8_t)(FB[o] + (((r - FB[o]) * k) >> 8));
        FB[o + 1] = (uint8_t)(FB[o + 1] + (((g - FB[o + 1]) * k) >> 8));
        FB[o + 2] = (uint8_t)(FB[o + 2] + (((b - FB[o + 2]) * k) >> 8));
      }
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !ready()) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  // the clouds' shadows
  memset(LIT, 255, (size_t)W * H);
  for (int k = 0; k < NK; k++) {
    if (!KON[k]) continue;
    const int32_t kd = cloudDark(k);
    for (int32_t i = 0; i < 256; i++) {
      int32_t c = ((4096 - (i << 4)) * 3) >> 1;
      if (c > 4096) c = 4096;
      CT[i] = (uint8_t)(255 - ((c * kd) >> 12));
    }
    for (int p = 0; p < NPF; p++) {
      const int q = k * NPF + p;
      const int32_t pcx = KX[k] + PFX[q], pcy = KY[k] + PFY[q];
      const int32_t rx = PRX[q] >> 4, ry = PRY[q] >> 4;
      int32_t x0 = sxOf(pcx - PRX[q]) >> 8, x1 = sxOf(pcx + PRX[q]) >> 8;
      int32_t y0 = syOf(pcy - PRY[q]) >> 8, y1 = syOf(pcy + PRY[q]) >> 8;
      if (x0 < 0) x0 = 0;
      if (y0 < 0) y0 = 0;
      if (x1 > W - 1) x1 = W - 1;
      if (y1 > H - 1) y1 = H - 1;
      const int32_t qx = 67108864 / (rx * rx != 0 ? rx * rx : 1), qy = 67108864 / (ry * ry != 0 ? ry * ry : 1);
      for (int32_t x = x0; x <= x1; x++) {
        const int32_t dx = (WX[x] - pcx) >> 4;
        CU[x] = dx >= rx || dx <= -rx ? 4096 : (dx * dx * qx) >> 14;
      }
      for (int32_t y = y0; y <= y1; y++) {
        const int32_t dy = (WY[y] - pcy) >> 4;
        if (dy >= ry || dy <= -ry) continue;
        const int32_t ey = (dy * dy * qy) >> 14;
        uint8_t* row = LIT + y * W;
        for (int32_t x = x0; x <= x1; x++) {
          const int32_t e = CU[x] + ey;
          if (e >= 4096) continue;
          const uint8_t c = CT[e >> 4];
          if (c < row[x]) row[x] = c;
        }
      }
    }
  }
  // the crown's shadow, inside the box that holds the crown drawn out along the shadow's line;
  // drawn again only when the sun has gone a step of the sine table
  if ((int32_t)(ph >> 21) != shk) {
  shk = (int32_t)(ph >> 21);
  memset(SHD, 0, (size_t)W * H);
  const int32_t ccx = (d8 * ax) >> 14, ccy = (d8 * ay) >> 14;
  const int32_t ex = 4710 + ((h8 * (ax < 0 ? -ax : ax)) >> 14), ey = 4710 + ((h8 * (ay < 0 ? -ay : ay)) >> 14);
  int32_t bx0 = sxOf(ccx - ex) >> 8, bx1 = sxOf(ccx + ex) >> 8;
  int32_t by0 = syOf(ccy - ey) >> 8, by1 = syOf(ccy + ey) >> 8;
  if (bx0 < 0) bx0 = 0;
  if (by0 < 0) by0 = 0;
  if (bx1 > W - 1) bx1 = W - 1;
  if (by1 > H - 1) by1 = H - 1;
  for (int32_t y = by0; y <= by1; y++) {
    const int32_t qy = WY[y];
    for (int32_t x = bx0; x <= bx1; x++) {
      const int32_t qx = WX[x];
      SHD[y * W + x] = (uint8_t)shadeUV((qx * ax + qy * ay) >> 14, (qy * ax - qx * ay) >> 14);
    }
  }
  // the trunk's shadow
  const int32_t tl = d8 - h8;
  const int32_t tex = (tl * ax) >> 14, tey = (tl * ay) >> 14;
  bx0 = sxOf((tex < 0 ? tex : 0) - 384) >> 8;
  bx1 = sxOf((tex > 0 ? tex : 0) + 384) >> 8;
  by0 = syOf((tey < 0 ? tey : 0) - 384) >> 8;
  by1 = syOf((tey > 0 ? tey : 0) + 384) >> 8;
  if (bx0 < 0) bx0 = 0;
  if (by0 < 0) by0 = 0;
  if (bx1 > W - 1) bx1 = W - 1;
  if (by1 > H - 1) by1 = H - 1;
  for (int32_t y = by0; y <= by1; y++) {
    const int32_t qy = WY[y];
    for (int32_t x = bx0; x <= bx1; x++) {
      const int32_t qx = WX[x];
      const int32_t u = (qx * ax + qy * ay) >> 14;
      if (u <= 0 || u >= tl) continue;
      int32_t v = (qy * ax - qx * ay) >> 14;
      if (v < 0) v = -v;
      if (v >= 320) continue;
      const int32_t t = 255 - (v * 255) / 320;
      const int32_t o = y * W + x;
      if (t > SHD[o]) SHD[o] = (uint8_t)t;
    }
  }
  }
  // the cows' shadows, each inside its own box
  memcpy(CSH, SHD, (size_t)W * H);
  const int32_t so = (d8 * 37) >> 8;
  for (int i = 0; i < n; i++) {
    const int32_t cx = (PX[i] >> 4) + ((so * ax) >> 14), cy = (PY[i] >> 4) + ((so * ay) >> 14);
    const int32_t ch = cosF(HD[i]), sh = sinF(HD[i]);
    const int32_t ach = ch < 0 ? -ch : ch, ash = sh < 0 ? -sh : sh;
    const int32_t ex = (1331 * ach + 640 * ash) >> 14, ey = (1331 * ash + 640 * ach) >> 14;
    int32_t x0 = sxOf(cx - ex) >> 8, x1 = (sxOf(cx + ex) >> 8) + 1;
    int32_t y0 = syOf(cy - ey) >> 8, y1 = (syOf(cy + ey) >> 8) + 1;
    if (x0 < 0) x0 = 0;
    if (y0 < 0) y0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (y1 > H - 1) y1 = H - 1;
    if (x0 > x1 || y0 > y1) continue;
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t dx = WX[x] - cx;
      CU[x] = dx * ch;
      CV[x] = dx * sh;
    }
    for (int32_t y = y0; y <= y1; y++) {
      const int32_t dy = WY[y] - cy;
      const int32_t yu = dy * sh, yv = dy * ch;
      for (int32_t x = x0; x <= x1; x++) {
        const int32_t u = (CU[x] + yu) >> 14;
        if (u >= 1331 || u <= -1331) continue;
        const int32_t v = (yv - CV[x]) >> 14;
        if (v >= 640 || v <= -640) continue;
        const int32_t e = ((((u * u) >> 8) * 152) >> 8) + ((((v * v) >> 8) * 655) >> 8);
        if (e < 4096 && CSH[y * W + x] < 200) CSH[y * W + x] = 200;
      }
    }
  }
  // the ground
  lights();
  const int32_t vis = 30 + ((sw * 150) >> 9);
  const int32_t tr = 128 - ((sw * 40) >> 9), tg = 112 - ((sw * 20) >> 9), tb = 70 - ((sw * 26) >> 9);
  const int32_t gamp = 30 + ((sw * 330) >> 9);
  const int32_t a1x = g1x >> 8, a1y = g1y >> 8, a2x = g2x >> 8, a2y = g2y >> 8;
  for (int32_t y = 0; y < H; y++) {
   const uint8_t* r1 = GW + (((y >> 1) + a1y) & 127) * 192 + ((128 - a1x) & 127);
   const uint8_t* r2 = GW + ((y + a2y + 64) & 127) * 192 + ((64 - a2x) & 127);
   for (int32_t x = 0; x < W; x++) GS[x] = (int16_t)(r1[x] + r2[x] - 285);
   for (int32_t x = 0, o = y * W; x < W; x++, o++) {
    const int32_t p = o * 3;
    const int32_t lit = (LIT[o] * (255 - CSH[o])) >> 8;
    const int32_t k = lit >> 3;
    int32_t r = ALB[p], g = ALB[p + 1], b = ALB[p + 2];
    const int32_t t = (TR[o] * vis) >> 8;
    if (t) {
      r += ((tr - r) * t) >> 8;
      g += ((tg - g) * t) >> 8;
      b += ((tb - b) * t) >> 8;
    }
    if (lit > 96) {
      int32_t gu = GS[x];
      if (gu > 0) {
        gu = (((gu * gamp) >> 6) * lit) >> 8;
        if (gu > 210) gu = 210;
        r += ((228 - r) * gu) >> 8;
        g += ((222 - g) * gu) >> 8;
        b += ((180 - b) * gu) >> 8;
      }
    }
    r = (r * L[k]) >> 8;
    g = (g * L[32 + k]) >> 8;
    b = (b * L[64 + k]) >> 8;
    FB[p] = (uint8_t)(r > 255 ? 255 : r);
    FB[p + 1] = (uint8_t)(g > 255 ? 255 : g);
    FB[p + 2] = (uint8_t)(b > 255 ? 255 : b);
   }
  }
  for (int i = 0; i < n; i++) drawCow(i);
  // the crown
  if ((int32_t)((ph + 1048576u) >> 21) * 1024 + hv != crk) {
    // each leaf's light in a clear sky, worked out again when the sun has gone a step or the day turned warmer
    crk = (int32_t)((ph + 1048576u) >> 21) * 1024 + hv;
    const int32_t sx = (-ax * cosE) >> 8, sy = (-ay * cosE) >> 8, sz = sinE << 6;
    for (int32_t o = 0; o < CN * CN; o++) {
      if (!CA[o]) continue;
      int32_t ndl = (((NXc[o] * sx + NYc[o] * sy + NZc[o] * sz) >> 13) * 3) >> 1;
      ndl = ndl < 0 ? 0 : ndl > 255 ? 255 : ndl;
      ND[o] = (uint8_t)ndl;
      const int32_t lv = LV[o];
      const int32_t sk = (ndl * 255 * 31) >> 16;
      const int32_t amb = 96 + (lv >> 1);
      const int32_t r = ((30 + ((lv * 3) >> 3)) * (((L[0] * amb) >> 8) + L[sk] - L[0])) >> 8;
      const int32_t g = ((64 + ((lv * 5) >> 3)) * (((L[32] * amb) >> 8) + L[32 + sk] - L[32])) >> 8;
      const int32_t b = ((18 + (lv >> 2)) * (((L[64] * amb) >> 8) + L[64 + sk] - L[64])) >> 8;
      CR[o] = (uint8_t)(r > 255 ? 255 : r);
      CG[o] = (uint8_t)(g > 255 ? 255 : g);
      CB[o] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
  const int32_t crad = 18 << 8;
  int32_t cx0 = sxOf(-crad) >> 8, cx1 = sxOf(crad) >> 8, cy0 = syOf(-crad) >> 8, cy1 = syOf(crad) >> 8;
  if (cx0 < 0) cx0 = 0;
  if (cy0 < 0) cy0 = 0;
  if (cx1 > W - 1) cx1 = W - 1;
  if (cy1 > H - 1) cy1 = H - 1;
  for (int32_t y = cy0; y <= cy1; y++) {
    const int32_t j = (((WY[y] * TPL) >> 8) + (CH << 8)) >> 8;
    if (j < 0 || j >= CN) continue;
    for (int32_t x = cx0; x <= cx1; x++) {
      const int32_t i = (((WX[x] * TPL) >> 8) + (CH << 8)) >> 8;
      if (i < 0 || i >= CN) continue;
      const int32_t o = j * CN + i;
      const int32_t al = CA[o];
      if (!al) continue;
      const int32_t q = y * W + x;
      const int32_t p = q * 3;
      int32_t r = CR[o], g = CG[o], b = CB[o];
      if (LIT[q] != 255) {
        // under a cloud
        const int32_t lv = LV[o];
        const int32_t sk = (ND[o] * LIT[q] * 31) >> 16;
        const int32_t amb = 96 + (lv >> 1);
        r = ((30 + ((lv * 3) >> 3)) * (((L[0] * amb) >> 8) + L[sk] - L[0])) >> 8;
        g = ((64 + ((lv * 5) >> 3)) * (((L[32] * amb) >> 8) + L[32 + sk] - L[32])) >> 8;
        b = ((18 + (lv >> 2)) * (((L[64] * amb) >> 8) + L[64 + sk] - L[64])) >> 8;
        if (r > 255) r = 255;
        if (g > 255) g = 255;
        if (b > 255) b = 255;
      }
      if (al == 255) {
        FB[p] = (uint8_t)r;
        FB[p + 1] = (uint8_t)g;
        FB[p + 2] = (uint8_t)b;
      } else {
        FB[p] = (uint8_t)(FB[p] + (((r - FB[p]) * al) >> 8));
        FB[p + 1] = (uint8_t)(FB[p + 1] + (((g - FB[p + 1]) * al) >> 8));
        FB[p + 2] = (uint8_t)(FB[p + 2] + (((b - FB[p + 2]) * al) >> 8));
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
