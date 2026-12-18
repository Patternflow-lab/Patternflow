// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Punched Tin
// Author:  patternflow-lab
// Lineage: original, pattern round 599
// Twin:    incoming/pattern-study/patterns/punched-tin.js (the JavaScript is the source of truth)
//
// The device's copy of Punched Tin, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer and nothing is allocated: the light for a
// column is summed in one small buffer and goes to the canvas as it is done.
// setup() builds a sine of 4096 steps, the soft edge, the falloff and the
// reach's height, the tone curve, the plaster, and the angle and cosine of a
// ray by its slope, 28 KB of tables in all. A tick walks the bearers, swings
// and turns the lanterns and stirs the flames. A frame reads, for each
// lantern and each column its light reaches, the angle and the line down the
// tin from two tables, then for each LED in reach takes one step down that
// line, a star and a dot from abs, max and min, and, only where a hole lets
// light through, the falloff and the glass. No libm call runs after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace PunchedTin {
const char* NAME = "Punched Tin";
const char* const KNOB_LABELS[4] = {"Pierce", "Lanterns", "Wick", "Lane"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t TICK = 16667;
constexpr int32_t WARM = 1800;
constexpr int32_t NL = 5;
constexpr int32_t R = 652;
constexpr int32_t NA = 16;
constexpr int32_t VLO = -6, VHI = 5;
constexpr int32_t BN = 1024;
constexpr int32_t RCAP[5] = {28 << 4, 28 << 4, 26 << 4, 24 << 4, 22 << 4};
constexpr int32_t KAP = 422;
constexpr int32_t TMN = 4096;
constexpr int32_t KR = 2400;
constexpr int32_t KI = 26000;
constexpr int32_t ATAN[14] = {8192, 4836, 2555, 1297, 651, 326, 163, 81, 41, 20, 10, 5, 3, 1};

constexpr int32_t K_R1[3] = {30, 50, 76};
constexpr int32_t K_R2[3] = {20, 26, 56};
constexpr int32_t K_RF[3] = {12, 40, 170};
constexpr int32_t K_FZ[3] = {12 << 8, 26 << 8, 36 << 8};
constexpr int32_t K_FL[3] = {210, 256, 300};
constexpr int32_t K_FLK[3] = {6, 14, 30};

constexpr int32_t GLASS[5][9] = {
    {255, 160, 70, 255, 140, 56, 255, 176, 96},
    {255, 40, 30, 255, 150, 30, 255, 190, 120},
    {50, 90, 255, 30, 200, 190, 210, 190, 160},
    {40, 220, 90, 255, 200, 40, 230, 200, 150},
    {255, 60, 150, 150, 70, 255, 240, 190, 170},
};

static int16_t SN[4097];
static uint16_t SOFT[256];
static uint16_t B[BN + 2];
static uint16_t HS[BN];
static uint8_t TM[TMN];
static uint8_t ALB[32 * 64];
static uint16_t AT[1025];
static uint32_t CS[1025];
static bool tablesBuilt = false;

struct Lantern {
  int32_t on, leave, swap;
  int32_t x12, y12, z12, ux, uy, uz;
  int32_t hx, hy, zf, g;
  int32_t st, sr;
  int32_t px, vx, pz, vz;
  int32_t th, om, rest, drift, kt;
  int32_t p1, p2, p3, r1, r2, r3, rw;
  int32_t lean;
  int32_t out, ot, fade, flare;
};
static Lantern L[NL];

struct Frame {
  int32_t cx, cy, cz, fy, rot, rf, S, RC, RC2, IRC, IFZ, RF, FX4, FY4, g;
};
static Frame LC[NL];
static int32_t ACC[H * 3];

static int32_t init = 0, accu = 0, n = 0, nv = -1;
static uint32_t rs = 1;
static int32_t pv = 0, wv = 0, hv = 0;
static int32_t gOn = 0, gX = 0, gDir = 1, gStr = 0, gSp = 0, gT = 0, gDoor = 0;

float pierceK = 0.0f, lanternsK = 2.0f, wickK = 0.0f, laneK = 0.06f;  // where the Lab opens them

// the exact integer square root, floor
static uint32_t isqrt64(uint64_t v) {
  uint64_t r = 0, bit = (uint64_t)1 << 62;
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
  return (uint32_t)r;
}

static inline int32_t floordiv(int32_t a, int32_t b) {
  int32_t q = a / b;
  if ((a % b != 0) && ((a < 0) != (b < 0))) q--;
  return q;
}

static int32_t angle(int32_t y, int32_t x);

static void tables() {
  if (tablesBuilt) return;
  tablesBuilt = true;
  for (int32_t i = 0; i < 2048; i++) {
    const int64_t v = (int64_t)i * (2048 - i);
    const int32_t q = (int32_t)((v * 65536) / (5242880 - v));
    SN[i] = (int16_t)q;
    SN[i + 2048] = (int16_t)(-q);
  }
  SN[4096] = SN[0];
  for (int32_t k = 0; k < 256; k++) SOFT[k] = (uint16_t)(((int64_t)k * k * (765 - 2 * k) * 256) / 16581375);
  for (int32_t j = 0; j < BN; j++) {
    const int64_t t = ((int64_t)(1024 - j) * 65536) / (1024 + ((j * 1536) >> 10));
    B[j] = (uint16_t)((t * isqrt64((uint64_t)t * 65536)) >> 17);
  }
  B[BN] = B[BN + 1] = 0;
  for (int32_t j = 0; j < BN; j++) HS[j] = (uint16_t)isqrt64((uint64_t)(1024 - j) * 1048576);
  for (int32_t i = 0; i < TMN; i++) TM[i] = (uint8_t)((255 * i * 8) / (i * 8 + KR));
  for (uint32_t i = 0; i < 32 * 64; i++) {
    uint32_t h = (i + 7919u) * 2654435761u;
    h ^= h >> 13;
    h = h * 1274126177u;
    h ^= h >> 16;
    ALB[i] = (uint8_t)(224 + (h & 31));
  }
  for (int32_t j = 0; j <= 1024; j++) {
    AT[j] = (uint16_t)angle(j << 8, 128 << 8);
    CS[j] = (uint32_t)(((uint64_t)128 * 67108864) / isqrt64((uint64_t)(16384 + j * j) * 1048576));
  }
}

static inline int32_t sinQ(int32_t a) {
  a &= 65535;
  const int32_t i = a >> 4;
  return SN[i] + (((SN[i + 1] - SN[i]) * (a & 15)) >> 4);
}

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
static inline int32_t rnds(int32_t m) { return rndi(2 * m + 1) - m; }

// someone lights a lantern where they stand, with whichever glass it has, and walks off
static void light(Lantern& l) {
  l.on = 1;
  l.leave = 0;
  l.swap = 0;
  l.x12 = (18 + rndi(29)) << 12;
  l.y12 = (26 + rndi(77)) << 12;
  l.z12 = (150 + rndi(210)) << 4;
  l.ux = (rndi(2) ? 1 : -1) * (40 + rndi(120));
  l.uy = rnds(60);
  l.uz = rnds(100);
  l.hx = l.x12 >> 4;
  l.hy = l.y12 >> 4;
  l.zf = l.z12 >> 4;
  l.g = rndi(5);
  l.sr = 1500 + rndi(600);
  l.st = rndi(65536);
  l.px = 0;
  l.pz = 0;
  l.vx = rnds(2000);
  l.vz = rnds(2000);
  l.kt = 500 + rndi(500);
  l.th = (int32_t)(rnd() & 0xffffffu);
  l.rest = l.th;
  l.om = 0;
  l.drift = rnds(3000);
  l.p1 = rndi(65536);
  l.p2 = rndi(65536);
  l.p3 = rndi(65536);
  l.r1 = 700 + rndi(500);
  l.r2 = 1500 + rndi(900);
  l.r3 = 2900 + rndi(1400);
  l.rw = 0;
  l.lean = 0;
  l.out = 0;
  l.ot = 0;
  l.fade = 0;
  l.flare = 120;
}

// as many lanterns as the knob asks for: the new ones are lit where they are, the rest put out
static void count(int32_t m) {
  n = m;
  nv = m;
  for (int32_t i = 0; i < NL; i++) {
    Lantern& l = L[i];
    if (i < m) {
      if (!l.on) {
        light(l);
      } else if (l.leave) {
        l.leave = 0;
        l.out = 0;
      }
    } else if (l.on && !l.leave) {
      l.leave = 1;
      l.out = 1;
    }
  }
}

static void kick(Lantern& l, int32_t str, int32_t dir, int32_t door) {
  l.vx += dir * str * 13;
  l.vz += rnds(str * 12);
  l.om += dir * str * (16 + rndi(16));
  l.lean = dir * str;
  if (door && !l.out && rndi(4) == 0) {
    int32_t lit = 0;
    for (int32_t i = 0; i < NL; i++)
      if (L[i].on && !L[i].out) lit++;
    if (lit > 1) {
      l.out = 1;
      l.ot = 180 + rndi(200);
    }
  }
}

static void tick() {
  if (gOn) {
    const int32_t g0 = gX;
    gX += gSp * gDir;
    for (int32_t i = 0; i < NL; i++) {
      Lantern& l = L[i];
      if (!l.on) continue;
      const bool cr = gDir > 0 ? (g0 < l.hx && gX >= l.hx) : (g0 > l.hx && gX <= l.hx);
      if (cr) kick(l, gStr, gDir, gDoor);
    }
    if (gX < -(24 << 8) || gX > (88 << 8)) gOn = 0;
  } else if (--gT <= 0) {
    gDoor = rndi(5) == 0 ? 1 : 0;
    gDir = rndi(2) ? 1 : -1;
    gX = gDir > 0 ? -(20 << 8) : (84 << 8);
    gStr = gDoor ? 600 + rndi(300) : 120 + rndi(260);
    gSp = 60 + rndi(60);
    gOn = 1;
    gT = 300 + rndi(600);
  }
  for (int32_t i = 0; i < NL; i++) {
    Lantern& a = L[i];
    if (!a.on) continue;
    for (int32_t j = i + 1; j < NL; j++) {
      Lantern& b = L[j];
      if (!b.on) continue;
      const int32_t dx = (a.x12 - b.x12) >> 12, dy = (a.y12 - b.y12) >> 12, d2 = dx * dx + dy * dy;
      if (d2 >= 1296) continue;
      const int32_t f = (1296 - d2) >> 8;
      const int32_t sx = dx > 0 ? f : dx < 0 ? -f : 0, sy = dy > 0 ? f : dy < 0 ? -f : 0;
      a.ux += sx;
      b.ux -= sx;
      a.uy += sy;
      b.uy -= sy;
    }
  }
  for (int32_t i = 0; i < NL; i++) {
    Lantern& l = L[i];
    if (!l.on) continue;
    l.ux += rnds(40) - (l.ux >> 6);
    l.uz += rnds(40) - (l.uz >> 6);
    l.uy += rnds(24) - (l.uy >> 6);
    if (l.y12 < (26 << 12))
      l.uy += 2;
    else if (l.y12 > (102 << 12))
      l.uy -= 2;
    l.y12 += l.uy;
    if (l.x12 < (22 << 12))
      l.ux += 3;
    else if (l.x12 > (42 << 12))
      l.ux -= 3;
    if (l.z12 < (150 << 4))
      l.uz += 3;
    else if (l.z12 > (360 << 4))
      l.uz -= 3;
    l.x12 += l.ux;
    l.z12 += l.uz >> 4;
    l.hx = l.x12 >> 4;
    l.hy = l.y12 >> 4;
    l.zf = l.z12 >> 4;
    const int32_t sp = (l.ux < 0 ? -l.ux : l.ux) + (l.uz < 0 ? -l.uz : l.uz);
    const int32_t st = l.st + ((l.sr * (sp > 160 ? 160 : sp)) >> 7);
    if (st > 65535) l.vx += (l.ux > 0 ? 1 : -1) * (200 + rndi(300));
    l.st = st & 65535;
    if (!l.swap && !l.leave && rndi(900) == 0) {
      l.swap = 1;
      l.out = 1;
    }
    l.vx += -((60 * l.px) >> 16) - ((l.vx * 60) >> 16) + rnds(40);
    l.px += l.vx;
    l.vz += -((60 * l.pz) >> 16) - ((l.vz * 60) >> 16) + rnds(40);
    l.pz += l.vz;
    if (rndi(600) == 0) l.drift = rnds(3000);
    l.rest += l.drift;
    l.om += -((((l.th - l.rest) >> 8) * l.kt) >> 16) - ((l.om * 20) >> 16);
    l.th += l.om;
    if (l.rest > (1 << 28)) {
      l.rest -= 1 << 28;
      l.th -= 1 << 28;
    } else if (l.rest < -(1 << 28)) {
      l.rest += 1 << 28;
      l.th += 1 << 28;
    }
    l.p1 = (l.p1 + l.r1) & 65535;
    l.p2 = (l.p2 + l.r2) & 65535;
    l.p3 = (l.p3 + l.r3) & 65535;
    l.rw += rnds(24) - (l.rw >> 4);
    if (l.lean > 0)
      l.lean -= (l.lean + 31) >> 5;
    else if (l.lean < 0)
      l.lean += (31 - l.lean) >> 5;
    if (l.out) {
      l.fade -= l.fade > 16 ? 16 : l.fade;
      if (l.leave) {
        if (l.fade == 0) {
          l.on = 0;
          l.leave = 0;
        }
      } else if (l.swap) {
        if (l.fade == 0) light(l);
      } else if (--l.ot <= 0) {
        l.out = 0;
        l.flare = 160;
      }
    } else if (l.fade < 256) {
      l.fade += l.fade > 240 ? 256 - l.fade : 16;
    }
    if (l.flare > 0) l.flare -= 1 + (l.flare >> 5);
  }
}

void setup() { tables(); }

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &pierceK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &lanternsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &wickK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &laneK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt) return;
  pv = knob256(pierceK, -256, 256);
  int32_t nk = (knob256(lanternsK, 0, 1024) + 128) >> 8;
  if (nk > 4) nk = 4;
  wv = knob256(wickK, -256, 256);
  hv = knob256(laneK, -256, 256);
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    gT = 120 + rndi(240);
    count(nk + 1);
    for (int32_t t = 0; t < WARM; t++) tick();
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

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init) {
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  const int32_t r1 = at3(K_R1, pv), r2 = at3(K_R2, pv);
  const int32_t rfK = at3(K_RF, wv), flK = at3(K_FL, wv), fkK = at3(K_FLK, wv);
  const int32_t fzK = at3(K_FZ, hv);
  int32_t m = 0;
  for (int32_t i = 0; i < NL; i++) {
    const Lantern& l = L[i];
    if (!l.on) continue;
    Frame& c = LC[m++];
    c.cx = l.hx + (l.px >> 8);
    c.cy = l.hy + ((sinQ(l.st) * 40) >> 14);
    int32_t cz = ((fzK * l.zf) >> 8) + (l.pz >> 8);
    if (cz < (6 << 8)) cz = 6 << 8;
    c.cz = cz;
    const int32_t s1 = sinQ(l.p1), s2 = sinQ(l.p2), s3 = sinQ(l.p3);
    const int32_t jit = 20 + fkK * 2;
    const int32_t al = l.lean < 0 ? -l.lean : l.lean;
    const int32_t fx = c.cx + ((s3 * jit) >> 14) + ((l.lean * 3) >> 4);
    c.fy = c.cy + ((s2 * jit) >> 15) + ((al * 3) >> 5);
    const int32_t fz = cz + ((s1 * jit) >> 14);
    c.rot = ((l.th >> 8) + ((fx - c.cx) << 4)) & 65535;
    int32_t fl = 256 + ((s1 * fkK + s2 * (fkK >> 1)) >> 14) + ((l.rw * fkK) >> 4) - (al >> 3);
    if (fl < 40) fl = 40;
    c.rf = (rfK * (192 + (fl >> 2))) >> 8;
    const int32_t phi = (((((flK * fl) >> 8) * l.fade) >> 8) * (256 + l.flare)) >> 8;
    const int32_t fz4 = fz >> 4;
    const int32_t S = (phi * KI) / fz4;
    c.S = S > 65535 ? 65535 : S;
    int32_t rc = (fz4 * KAP) >> 8;
    if (rc > RCAP[n - 1]) rc = RCAP[n - 1];
    c.RC = rc;
    c.RC2 = rc * rc;
    c.IRC = (BN * 65536) / c.RC2;
    c.IFZ = 16777216 / cz;
    c.RF = (R * 65536) / cz;
    c.FX4 = fx >> 4;
    c.FY4 = c.fy >> 4;
    c.g = l.g;
  }
  for (int32_t x = 0; x < W; x++) {
    for (int32_t i = 0; i < m; i++) {
      const Frame& c = LC[i];
      const int32_t ex = (x << 4) + 8 - c.FX4, ex2 = ex * ex;
      if (ex2 >= c.RC2) continue;
      const int32_t half = (c.RC * (int32_t)HS[(ex2 * c.IRC) >> 16]) >> 15;
      int32_t ya = -((half + 8 - c.FY4) >> 4), yb = (c.FY4 - 8 + half) >> 4;
      if (ya < 0) ya = 0;
      if (yb > H - 1) yb = H - 1;
      if (ya > yb) continue;
      const int32_t t = (((x << 8) + 128 - c.cx) * c.IFZ) >> 14;
      const int32_t ta = t < 0 ? -t : t, j = ta > 8191 ? 1023 : ta >> 3, fr = ta > 8191 ? 8 : ta & 7;
      const int32_t an = AT[j] + ((((int32_t)AT[j + 1] - (int32_t)AT[j]) * fr) >> 3);
      const int32_t cs = (int32_t)CS[j] + ((((int32_t)CS[j + 1] - (int32_t)CS[j]) * fr) >> 3);
      const int32_t tq = (cs * c.RF) >> 16;
      const int32_t cp = (((t < 0 ? -an : an) + c.rot) & 65535) * NA;
      const int32_t ui = cp >> 16;
      const int32_t lu = ((cp >> 8) & 255) - 128;
      const int32_t au = lu < 0 ? -lu : lu;
      const int32_t va = ((c.fy - c.cy) << 8) + (int32_t)(((int64_t)tq * (128 - c.fy)) >> 8);
      const int32_t y0 = -floordiv(va - VLO * 65536, tq);
      const int32_t y1 = floordiv((VHI + 1) * 65536 - 1 - va, tq);
      if (ya < y0) ya = y0;
      if (yb > y1) yb = y1;
      if (ya > yb) continue;
      int32_t w = (c.rf * (65536 - tq)) >> 16;
      if (w < 6) w = 6;
      const int32_t iw = 65536 / w;
      int32_t ga = (512 * r1) / (r1 + w), gb = (512 * r2) / (r2 + w);
      if (ga > 256) ga = 256;
      if (gb > 256) gb = 256;
      const int32_t sp = (65536 + iw - 1) / iw;
      const int32_t f1 = r1 + sp, f2 = r2 + sp;
      int32_t a1 = (f1 * 256 + 180) / 181 - au;
      if (au < f1 && a1 < f1) a1 = f1;
      const int32_t cu = 128 - au;
      int32_t a2 = 999;
      if (cu < f2) {
        const int32_t m = (f2 * 256 + 180) / 181 - cu;
        a2 = 129 - (m < f2 ? m : f2);
      }
      const int32_t S = c.S, irc = c.IRC;
      const int32_t* gl = GLASS[c.g];
      int32_t v = va + ya * tq, dy = (ya << 4) + 8 - c.FY4;
      for (int32_t y = ya; y <= yb; y++, v += tq, dy += 16) {
        const int32_t lv = ((v >> 8) & 255) - 128;
        const int32_t av = lv < 0 ? -lv : lv;
        int32_t la = 0, lb = 0;
        if (av < a1) {
          const int32_t m1 = au > av ? au : av, e1 = ((au + av) * 181) >> 8;
          const int32_t k = 128 - ((((m1 < e1 ? m1 : e1) - r1) * iw) >> 9);
          if (k > 0) la = (SOFT[k > 255 ? 255 : k] * ga) >> 8;
        }
        if (av >= a2) {
          const int32_t cv = 128 - av;
          const int32_t m2 = cu > cv ? cu : cv, e2 = ((cu + cv) * 181) >> 8;
          const int32_t k = 128 - ((((m2 > e2 ? m2 : e2) - r2) * iw) >> 9);
          if (k > 0) lb = (SOFT[k > 255 ? 255 : k] * gb) >> 8;
        }
        if ((la | lb) == 0) continue;
        const int32_t I = (S * (int32_t)B[((ex2 + dy * dy) * irc) >> 16]) >> 15;
        int32_t* ap = ACC + y * 3;
        // the same sums as the JavaScript's, with the hole that is shut left out
        if (lb == 0) {
          const int32_t sa = (I * la) >> 8;
          const int32_t* g = gl + (((v >> 16) + ui) & 1) * 3;
          ap[0] += (sa * g[0]) >> 8;
          ap[1] += (sa * g[1]) >> 8;
          ap[2] += (sa * g[2]) >> 8;
        } else if (la == 0) {
          const int32_t sb = (I * lb) >> 8;
          ap[0] += (sb * gl[6]) >> 8;
          ap[1] += (sb * gl[7]) >> 8;
          ap[2] += (sb * gl[8]) >> 8;
        } else {
          const int32_t sa = (I * la) >> 8, sb = (((I * lb) >> 8) * (256 - la)) >> 8;
          const int32_t* g = gl + (((v >> 16) + ui) & 1) * 3;
          ap[0] += (sa * g[0] + sb * gl[6]) >> 8;
          ap[1] += (sa * g[1] + sb * gl[7]) >> 8;
          ap[2] += (sa * g[2] + sb * gl[8]) >> 8;
        }
      }
    }
    for (int32_t y = 0; y < H; y++) {
      const int32_t al = ALB[((y >> 1) << 5) | (x >> 1)], p = y * 3;
      int32_t ir = (ACC[p] * al) >> 11, ig = (ACC[p + 1] * al) >> 11, ib = (ACC[p + 2] * al) >> 11;
      ACC[p] = ACC[p + 1] = ACC[p + 2] = 0;
      if (ir >= TMN) ir = TMN - 1;
      if (ig >= TMN) ig = TMN - 1;
      if (ib >= TMN) ib = TMN - 1;
      PFCanvas::setPixel(x, y, TM[ir], TM[ig], TM[ib]);
    }
  }
  PFCanvas::present();
}

}  // namespace PunchedTin
