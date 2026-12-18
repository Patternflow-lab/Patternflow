// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Dinner Service
// Author:  patternflow-lab
// Lineage: original, pattern round 602; after the plate-spinning act of the variety stage, and the gyroscope: a fast plate holds itself level and a slow one precesses ever wider until it falls
// Twin:    incoming/pattern-study/patterns/dinner-service.js (the JavaScript is the source of truth)
//
// Cost. The act runs on a 60 Hz integer clock: up to eleven plates, each a spin, a tilt, a
// precession and a cane tip on a spring, one performer, 56 shards and four billows in the curtain.
// A frame lights a quarter of the stage's rows again from its colours, the billows and the wash and
// floods by column, and keeps the rest from the frames before; it copies that and lights the LEDs the
// follow spot reaches afresh, row by row out from the spot's column. Each plate then throws a glow
// onto the curtain over its own box, the canes are drawn a row at a time, and each plate is drawn
// over the rows its tilted disc can reach: four samples a LED against the inverse of the disc's two
// screen axes, an arctangent table for the painted rim, and a sine read for the rim's glint. The
// performer is drawn from the top of the hat down over a 27-LED-wide box, each row twice: once to
// find what of the figure is at each LED and once to colour it, so the side facing the spot can
// light its edge. setup() builds a 4097-step sine (Q14), a 257-step arctangent, the rim motif
// smeared sixteen ways, two falloffs, and the stage's colours, beside three more 24 KB frames: the
// frame, the stage's colours this frame, and the stage lit without the spot.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace DinnerService {
const char* NAME = "Dinner Service";
const char* const KNOB_LABELS[4] = {"Peril", "Plates", "Canes", "Spot"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t TICK = 16667;
constexpr int32_t WARM = 1800;
constexpr int32_t NPX = 11;
constexpr int32_t NS = 56;
constexpr int32_t NB = 4;
constexpr int32_t PB = 92;
constexpr int32_t HZ = 99;
constexpr int32_t FL = 103;
constexpr int32_t GY1 = 76, GY2 = 82;
constexpr int32_t SY = 70;
constexpr int32_t SPINK = 3277;
constexpr int32_t OMC = 62000;
constexpr int32_t SE = 5604, CE = 15396;
constexpr int32_t RADS[5] = {2176, 2048, 1856, 1664, 1536};

struct Plate {
  int32_t m, om, ang, ph, tl, dec, wt;
  int32_t cx, cz, vx, vz;
  int32_t fx, fy, fvx, fvy, fl, flr, ly;
};
struct Shard {
  int32_t on, x, y, vx, vy, ry, k, n, mv;
};
struct Billow {
  int32_t x, y, r, amp, L, a, vx;
};

static int16_t SN[4097];
static int32_t ATN[257];
static uint8_t MOT[16 * 256];
static int32_t SPOTT[256];
static int32_t SOFT[256];
static int32_t LFALL[W];
static int32_t FOLD[W], SWAG[W];
static uint8_t FLR[H];
static uint8_t* ALB = nullptr;
static uint8_t* FB = nullptr;
static uint8_t* ALBF = nullptr;
static uint8_t* BASE = nullptr;
static int32_t fc = 0;
static bool tablesBuilt = false;

static Plate P[NPX];
static Shard S[NS];
static Billow B[NB];
static int32_t BX[NPX], TY[NPX];
static int32_t init = 0, accu = 0, n = 7, sh = 0;
static uint32_t rs = 1;
static int32_t pv = 0, nv = 2, cv = 0, sv = 0;
static int32_t px = 32 << 8, pvx = 0, tg = -1, pm = 0, pw = 0, sp = 0, st = 0;
static int32_t sx = 32 << 8, wx = 0, wy = 0, wtx = 0, wty = 0, wn = 0;
static int32_t lf = 0, rf = 0, ltf = 0, rtf = 0, fn = 0;
static int32_t flx = 0, fly = 0, flt = 0;
static int32_t LIT[3];
static int32_t LWI = 0, LSG = 0, LINV = 0, LSX = 0, LSY = SY;
static int32_t COL[W * 3];
static int32_t CF[9 * 14];
static int32_t RV[9];
static int32_t BE[NB], BI[NB];
static int32_t ROW[W];
static int32_t ARM[12];

float perilK = 0.0f, platesK = 2.0f, canesK = 0.0f, spotK = 0.06f;  // where the Lab opens them

static inline int32_t sinQ(int32_t a) {
  a &= 65535;
  const int32_t i = a >> 4;
  return SN[i] + (((SN[i + 1] - SN[i]) * (a & 15)) >> 4);
}
static inline int32_t cosQ(int32_t a) { return sinQ(a + 16384); }

static inline uint32_t hash(uint32_t i) {
  uint32_t h = (i + 7919u) * 2654435761u;
  h ^= h >> 13;
  h = h * 1274126177u;
  h ^= h >> 16;
  return h;
}

static inline int32_t atan2Q(int32_t y, int32_t x) {
  const int32_t ax = x < 0 ? -x : x, ay = y < 0 ? -y : y;
  if (ax == 0 && ay == 0) return 0;
  int32_t a;
  if (ax >= ay)
    a = ATN[(ay << 8) / ax];
  else
    a = 16384 - ATN[(ax << 8) / ay];
  if (x < 0) a = 32768 - a;
  if (y < 0) a = -a;
  return a & 65535;
}

static inline bool standAt(int32_t x, int32_t y) { return y >= PB - 1 && y < FL && x >= 2 && x <= 61; }

static void tables() {
  if (tablesBuilt) return;
  if (!ALB) ALB = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  if (!FB) FB = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  if (!ALBF) ALBF = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  if (!BASE) BASE = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  if (!ALB || !FB || !ALBF || !BASE) return;
  tablesBuilt = true;
  for (int32_t i = 0; i < 2048; i++) {
    const int64_t v = (int64_t)i * (2048 - i);
    const int32_t q = (int32_t)((v * 65536) / (5242880 - v));
    SN[i] = (int16_t)q;
    SN[i + 2048] = (int16_t)(-q);
  }
  SN[4096] = SN[0];
  {
    int32_t a = 0;
    for (int32_t t = 0; t <= 256; t++) {
      while (a < 8192 && sinQ(a) * 256 < t * cosQ(a)) a++;
      ATN[t] = a;
    }
  }
  {
    int32_t base[256];
    for (int32_t i = 0; i < 256; i++) {
      int32_t m = 0;
      if (i < 92)
        m = 255 - (((i - 46) * (i - 46)) >> 3);
      else if (i >= 140 && i < 172)
        m = 210;
      else if (i >= 196 && i < 206)
        m = 120;
      base[i] = m < 0 ? 0 : m;
    }
    for (int32_t l = 0; l < 16; l++) {
      const int32_t w = 1 + l * 17;
      for (int32_t i = 0; i < 256; i++) {
        int32_t s = 0;
        for (int32_t k = 0; k < w; k++) s += base[(i - k) & 255];
        MOT[l * 256 + i] = (uint8_t)(s / w);
      }
    }
  }
  for (int32_t i = 0; i < 256; i++) {
    const int32_t t = (i * i) >> 8;
    const int32_t u = 255 - t;
    SPOTT[i] = (u * u) >> 8;
  }
  for (int32_t i = 0; i < 256; i++) SOFT[i] = ((255 - i) * (255 - i)) >> 8;
  for (int32_t x = 0; x < W; x++) LFALL[x] = ((63 - x) * (63 - x) * 256) / 3969;
  for (int32_t x = 0; x < W; x++) {
    const int32_t f = sinQ(x * 2900) + (sinQ(x * 1130 + 9000) >> 1) + (sinQ(x * 6100 + 3000) >> 2);
    FOLD[x] = 150 + ((f * 105) >> 15);
    const int32_t s = (x & 15) - 8;
    SWAG[x] = 6 - ((s * s * 3) >> 6);
  }
  for (int32_t y = 0; y < H; y++) {
    FLR[y] = y >= HZ ? 1 : 0;
    for (int32_t x = 0; x < W; x++) {
      int32_t ar, ag, ab;
      if (standAt(x, y)) {
        if (y < PB + 1) {
          ar = 96;
          ag = 84;
          ab = 80;
        } else if (y == PB + 2 || y == FL - 2) {
          ar = 210;
          ag = 160;
          ab = 70;
        } else {
          const int32_t gl = 30 + ((int32_t)(hash((uint32_t)(x * 17 + y)) & 7) << 1);
          ar = gl;
          ag = gl - 4;
          ab = gl;
        }
      } else if (y < HZ) {
        const int32_t sw = SWAG[x];
        if (y < sw) {
          const int32_t v = 150 + y * 16;
          ar = (150 * v) >> 8;
          ag = (26 * v) >> 8;
          ab = (40 * v) >> 8;
        } else if (y == sw) {
          ar = 220;
          ag = 160;
          ab = 60;
        } else {
          const int32_t f = FOLD[x] - ((y < 30 ? 30 - y : 0) << 1);
          ar = (170 * f) >> 8;
          ag = (30 * f) >> 8;
          ab = (46 * f) >> 8;
        }
      } else {
        const int32_t yy = y - HZ;
        const bool seam = yy == 2 || yy == 5 || yy == 9 || yy == 14 || yy == 20 || yy == 27;
        const int32_t grain = (int32_t)(hash((uint32_t)(y * 131 + (x >> 3))) & 15) - 8;
        ar = seam ? 40 : 92 + grain;
        ag = seam ? 24 : 58 + (grain >> 1);
        ab = seam ? 16 : 36;
      }
      const int32_t o = (y * W + x) * 3;
      ALB[o] = (uint8_t)ar;
      ALB[o + 1] = (uint8_t)ag;
      ALB[o + 2] = (uint8_t)ab;
    }
  }
}

// ---- the act ----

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

static void layout() {
  for (int32_t i = 0; i < n; i++) {
    BX[i] = n == 1 ? 32 << 8 : (6 << 8) + (52 * 256 * i) / (n - 1);
    const uint32_t h = hash((uint32_t)(i * 31 + n));
    const int32_t odd = i & 1;
    const int32_t tidy = odd ? 68 : 58;
    const int32_t mixed = odd ? 38 + (int32_t)(h % 11) : 15 + (int32_t)((h >> 8) % 12);
    const int32_t wild = odd ? 16 + (int32_t)((h >> 4) % 24) : 3 + (int32_t)((h >> 12) % 12);
    int32_t t;
    if (cv <= 0)
      t = (mixed << 8) + (tidy - mixed) * -cv;
    else
      t = (mixed << 8) + (wild - mixed) * cv;
    TY[i] = t;
  }
}

static inline int32_t flexOf(int32_t c) { return c <= 0 ? 1280 + ((896 * c) >> 8) : 1280 + ((1536 * c) >> 8); }
static inline int32_t springOf(int32_t c) { return c <= 0 ? 22 - ((26 * c) >> 8) : 22 - ((15 * c) >> 8); }
static inline int32_t decOf(int32_t p) { return p <= 0 ? 44 + ((30 * p) >> 8) : 44 + ((40 * p) >> 8); }
static inline int32_t runOf(int32_t p) { return p <= 0 ? 160 + ((80 * p) >> 8) : 160 + ((64 * p) >> 8); }
static inline int32_t bend(int32_t tl) {
  const int32_t u = tl > 65535 ? 65535 : tl;
  return ((u >> 2) * ((131072 - u) >> 2)) >> 12;
}

static void startPlate(int32_t i) {
  Plate& p = P[i];
  p.m = 0;
  p.om = 5000 + rndi(4000);
  p.tl = 26000 + rndi(8000);
  p.ang = rndi(65536);
  p.ph = rndi(65536);
  p.dec = (decOf(pv) * (190 + rndi(140))) >> 8;
  p.wt = 0;
}
static void startFall(int32_t i) {
  Plate& p = P[i];
  p.m = 1;
  p.fx = BX[i] + p.cx;
  p.fy = TY[i] - 256;
  p.fvx = (cosQ(p.ph) * 70) >> 14;
  p.fvy = -36 - rndi(24);
  p.fl = (bend(p.tl) * 7282) >> 16;
  p.flr = 900 + rndi(900);
  p.ly = (FL + 2 + rndi(20)) << 8;
}
static void crash(int32_t i) {
  Plate& p = P[i];
  const int32_t cnt = 8 + rndi(5);
  for (int32_t k = 0; k < cnt; k++) {
    Shard& q = S[sh];
    sh = (sh + 1) % NS;
    q.on = 1;
    q.mv = 1;
    q.x = p.fx + (rndi(7) - 3) * 256;
    q.y = p.ly - (rndi(3) << 8);
    q.vx = rndi(420) - 210;
    q.vy = -(30 + rndi(100));
    const int32_t r = rndi(10);
    q.k = r < 6 ? 0 : r < 9 ? 1 : 2;
    q.n = rndi(3) == 0 ? 2 : 1;
    int32_t ry = (p.ly >> 8) + rndi(11) - 4;
    if (ry < FL) ry = FL;
    if (ry > 126) ry = 126;
    q.ry = ry << 8;
  }
  flx = p.fx;
  fly = p.ly;
  flt = 10;
  p.m = 2;
  p.wt = 0;
  p.om = 0;
  p.tl = 0;
}

static void pick() {
  int32_t best = -1, bv = -2147483647;
  for (int32_t i = 0; i < n; i++) {
    const Plate& p = P[i];
    int32_t u;
    if (p.m == 0)
      u = p.tl * 2 + (p.om < 60000 ? (60000 - p.om) * 2 : 0);
    else if (p.m == 2)
      u = 40000 + (p.wt * 80 < 60000 ? p.wt * 80 : 60000);
    else
      continue;
    int32_t d = (BX[i] - px) >> 8;
    if (d < 0) d = -d;
    u -= d * 700;
    if (i == tg) u -= 30000;
    if (u > bv) {
      bv = u;
      best = i;
    }
  }
  tg = best;
  pm = 0;
}

static inline int32_t standX(int32_t x) { return x < 10 << 8 ? 10 << 8 : x > 54 << 8 ? 54 << 8 : x; }
static inline int32_t besideOf(int32_t i) { return standX(BX[i] + (px < BX[i] ? -(5 << 8) : 5 << 8)); }

static void newBillow(Billow& b, bool first) {
  b.x = (rndi(80) - 8) << 8;
  b.y = (14 + rndi(72)) << 8;
  b.r = 12 + rndi(13);
  b.amp = 50 + rndi(60);
  if (rndi(2)) b.amp = -b.amp;
  b.L = 720 + rndi(1440);
  b.a = first ? rndi(b.L) : 0;
  b.vx = rndi(9) - 4;
}

static void tick() {
  const int32_t flex = flexOf(cv), K = springOf(cv);
  const bool working = pm == 1 && tg >= 0 && tg < n;
  for (int32_t i = 0; i < n; i++) {
    Plate& p = P[i];
    int32_t tx = 0, tz = 0;
    if (p.m == 0) {
      p.om -= p.dec;
      if (p.om < 0) p.om = 0;
      p.ang = (p.ang + ((p.om * SPINK) >> 16)) & 65535;
      p.ph = (p.ph + 655 + (((65536 - p.om) * 3900) >> 16)) & 65535;
      if (p.om < OMC)
        p.tl += ((OMC - p.om) * 420) >> 16;
      else
        p.tl -= (p.tl >> 6) + 40;
      if (p.tl < 0) p.tl = 0;
      const int32_t lean = (bend(p.tl) * flex) >> 16;
      tx = (cosQ(p.ph) * lean) >> 14;
      tz = (sinQ(p.ph) * lean) >> 14;
      if (p.tl >= 65536) startFall(i);
    } else if (p.m == 1) {
      p.fvy += 20;
      p.fx += p.fvx;
      p.fy += p.fvy;
      p.fl = (p.fl + p.flr) & 65535;
      p.ang = (p.ang + ((p.om * SPINK) >> 16)) & 65535;
      if (p.fy >= p.ly) crash(i);
    } else
      p.wt++;
    if (working && i == tg) {
      const int32_t a = (100 * (PB - (TY[i] >> 8))) / (PB - GY2 + 3);
      tx += (cosQ(sp) * a) >> 14;
      tz += (sinQ(sp) * a) >> 14;
    }
    p.vx += (((tx - p.cx) * K) >> 8) - ((p.vx * 22) >> 8);
    p.vz += (((tz - p.cz) * K) >> 8) - ((p.vz * 22) >> 8);
    p.cx += p.vx;
    p.cz += p.vz;
  }
  // the performer
  if (tg >= n || (tg >= 0 && P[tg].m == 1)) pick();
  if (tg < 0) pick();
  if (tg >= 0) {
    Plate& p = P[tg];
    if (pm == 0) {
      const int32_t tx = besideOf(tg);
      const int32_t run = runOf(pv);
      int32_t want = (tx - px) >> 3;
      if (want > run) want = run;
      if (want < -run) want = -run;
      int32_t dv = want - pvx;
      if (dv > 14) dv = 14;
      if (dv < -14) dv = -14;
      pvx += dv;
      px += pvx;
      st = (st + ((pvx < 0 ? -pvx : pvx) * 14)) & 65535;
      const int32_t d = tx - px;
      if (d > -64 && d < 64 && pvx > -40 && pvx < 40) {
        pm = 1;
        pvx = 0;
        pw = 46 + rndi(30);
        if (p.m == 2) {
          startPlate(tg);
          pw += 40;
        }
      }
    } else {
      sp = (sp + 4300) & 65535;
      if (p.m == 0) {
        p.om += 1100;
        if (p.om > 65536) p.om = 65536;
        p.tl -= (p.tl >> 4) + 220;
        if (p.tl < 0) p.tl = 0;
      }
      pw--;
      if ((pw <= 0 && p.om > 60000 && p.tl < 3000) || pw < -90 || p.m != 0) {
        p.dec = (decOf(pv) * (190 + rndi(140))) >> 8;
        pick();
      }
    }
  }
  sx += (px - sx) >> 5;
  if (--wn <= 0) {
    wtx = (rndi(15) - 7) << 8;
    wty = (rndi(13) - 6) << 8;
    wn = 60 + rndi(120);
  }
  wx += (wtx - wx) >> 6;
  wy += (wty - wy) >> 6;
  if (--fn <= 0) {
    ltf = rndi(65537);
    rtf = rndi(65537);
    fn = 240 + rndi(600);
  }
  lf += (ltf - lf) >> 7;
  rf += (rtf - rf) >> 7;
  // the shards
  for (int32_t k = 0; k < NS; k++) {
    Shard& q = S[k];
    if (!q.on || !q.mv) continue;
    q.vy += 22;
    q.x += q.vx;
    q.y += q.vy;
    if (q.x < 256) {
      q.x = 256;
      q.vx = -q.vx;
    }
    if (q.x > 62 << 8) {
      q.x = 62 << 8;
      q.vx = -q.vx;
    }
    if (q.y >= q.ry && q.vy > 0) {
      q.y = q.ry;
      q.vy = -((q.vy * 80) >> 8);
      q.vx = (q.vx * 150) >> 8;
      if (q.vy > -40) {
        q.vy = 0;
        q.vx = (q.vx * 170) >> 8;
        if (q.vx > -12 && q.vx < 12) q.mv = 0;
      }
    }
  }
  if (flt > 0) flt--;
  for (int32_t j = 0; j < NB; j++) {
    Billow& b = B[j];
    b.a++;
    b.x += b.vx;
    if (b.a >= b.L) newBillow(b, false);
  }
}

static void reset() {
  init = 0;
  accu = 0;
  n = 7;
  sh = 0;
  for (int32_t i = 0; i < NPX; i++) {
    P[i] = Plate{2, 0, 0, 0, 0, 44, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0};
    BX[i] = 0;
    TY[i] = 0;
  }
  for (int32_t k = 0; k < NS; k++) S[k] = Shard{0, 0, 0, 0, 0, 0, 0, 1, 0};
  for (int32_t j = 0; j < NB; j++) B[j] = Billow{0, 0, 16, 0, 1, 0, 0};
  px = 32 << 8;
  pvx = 0;
  tg = -1;
  pm = 0;
  pw = 0;
  sp = 0;
  st = 0;
  sx = 32 << 8;
  wx = wy = wtx = wty = wn = 0;
  lf = rf = ltf = rtf = fn = 0;
  flx = fly = flt = 0;
  fc = 0;
}

void setup() {
  tables();
  reset();
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &perilK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &platesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &canesK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &spotK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt) return;
  pv = knob256(perilK, -256, 256);
  int32_t nk = (knob256(platesK, 0, 1024) + 128) >> 8;
  if (nk > 4) nk = 4;
  cv = knob256(canesK, -256, 256);
  sv = knob256(spotK, -256, 256);
  nv = nk;
  const int32_t nn = 3 + 2 * nk;
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    n = nn;
    nv = nk;
    layout();
    for (int32_t i = 0; i < n; i++) {
      startPlate(i);
      P[i].om = 30000 + rndi(35000);
      P[i].tl = 0;
    }
    for (int32_t j = 0; j < NB; j++) newBillow(B[j], true);
    px = standX(BX[n >> 1]);
    sx = px;
    for (int32_t t = 0; t < WARM; t++) tick();
  }
  if (nn != n) {
    for (int32_t i = n; i < nn; i++) {
      Plate& p = P[i];
      p.m = 2;
      p.wt = 0;
      p.om = 0;
      p.tl = 0;
      p.cx = p.cz = p.vx = p.vz = 0;
    }
    n = nn;
    if (tg >= n) tg = -1;
  }
  layout();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  accu += us;
  while (accu >= TICK) {
    accu -= TICK;
    tick();
  }
}

// ---- the picture ----

static void lightFrame() {
  LWI = sv <= 0 ? 140 - ((70 * sv) >> 8) : 140 - ((124 * sv) >> 8);
  LSG = sv <= 0 ? 80 + ((80 * sv) >> 8) : 80 + ((180 * sv) >> 8);
  const int32_t r = sv <= 0 ? 26 : 26 - ((13 * sv) >> 8);
  LINV = 16777216 / (r * r * 256);
  LSX = (sx + wx) >> 4;
  LSY = SY + (sv > 0 ? (14 * sv) >> 8 : 0) + (wy >> 8);
  const int32_t fg = sv <= 0 ? 150 : 150 - ((130 * sv) >> 8);
  const int32_t lfv = ((lf >> 8) * fg) >> 8, rfv = ((rf >> 8) * fg) >> 8;
  for (int32_t x = 0; x < W; x++) {
    const int32_t l = (lfv * LFALL[x]) >> 8, rr = (rfv * LFALL[63 - x]) >> 8;
    COL[x * 3] = (LWI * 236 + l * 255 + rr * 110) >> 8;
    COL[x * 3 + 1] = (LWI * 230 + l * 110 + rr * 150) >> 8;
    COL[x * 3 + 2] = (LWI * 250 + l * 150 + rr * 255) >> 8;
  }
}
static inline void lightAt(int32_t x, int32_t y, int32_t floor) {
  const int32_t dx = (x << 4) - LSX;
  const int32_t dy = floor ? (y - 114) * 44 : (y - LSY) * 11;
  const int32_t i = ((dx * dx + dy * dy) * LINV) >> 16;
  const int32_t spv = i < 256 ? (SPOTT[i] * LSG) >> 8 : 0;
  const int32_t c = (x < 0 ? 0 : x > 63 ? 63 : x) * 3;
  LIT[0] = COL[c] + ((spv * 255) >> 8);
  LIT[1] = COL[c + 1] + ((spv * 222) >> 8);
  LIT[2] = COL[c + 2] + ((spv * 176) >> 8);
}

static inline void blend(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b, int32_t a) {
  if (x < 0 || x >= W || y < 0 || y >= H || a <= 0) return;
  const int32_t o = (y * W + x) * 3;
  if (r > 255) r = 255;
  if (g > 255) g = 255;
  if (b > 255) b = 255;
  if (a >= 256) {
    FB[o] = (uint8_t)r;
    FB[o + 1] = (uint8_t)g;
    FB[o + 2] = (uint8_t)b;
    return;
  }
  const int32_t ia = 256 - a;
  FB[o] = (uint8_t)((FB[o] * ia + r * a) >> 8);
  FB[o + 1] = (uint8_t)((FB[o + 1] * ia + g * a) >> 8);
  FB[o + 2] = (uint8_t)((FB[o + 2] * ia + b * a) >> 8);
}

static void billows() {
  for (int32_t j = 0; j < NB; j++) {
    const Billow& b = B[j];
    BE[j] = (sinQ((b.a * 32768) / b.L) * b.amp) >> 14;
    BI[j] = 16777216 / (b.r * b.r * 256);
  }
  for (int32_t gy = 0; gy < 14; gy++)
    for (int32_t gx = 0; gx < 9; gx++) {
      int32_t v = 0;
      for (int32_t j = 0; j < NB; j++) {
        const Billow& b = B[j];
        const int32_t dx = gx * 128 - (b.x >> 4), dy = (gy * 128 - (b.y >> 4)) >> 2;
        const int32_t i = ((dx * dx + dy * dy) * BI[j]) >> 16;
        if (i < 256) v += (BE[j] * SPOTT[i]) >> 8;
      }
      CF[gy * 9 + gx] = v;
    }
}

static inline bool spotAt(int32_t x, int32_t y, int32_t dy2) {
  const int32_t dx = (x << 4) - LSX;
  const int32_t i = ((dx * dx + dy2) * LINV) >> 16;
  if (i >= 256) return false;
  const int32_t spv = (SPOTT[i] * LSG) >> 8;
  const int32_t c = x * 3, o = (y * W + x) * 3;
  const int32_t lr = COL[c] + ((spv * 255) >> 8), lg = COL[c + 1] + ((spv * 222) >> 8), lb = COL[c + 2] + ((spv * 176) >> 8);
  const int32_t r = (ALBF[o] * lr) >> 8, g = (ALBF[o + 1] * lg) >> 8, b = (ALBF[o + 2] * lb) >> 8;
  FB[o] = (uint8_t)(r > 255 ? 255 : r);
  FB[o + 1] = (uint8_t)(g > 255 ? 255 : g);
  FB[o + 2] = (uint8_t)(b > 255 ? 255 : b);
  return true;
}

// the stage's colours this frame with the billows in them, and the same lit by the wash and the
// floods alone: a quarter of the rows are worked out again each frame, all of them on the first
static void background() {
  const bool all = fc == 0;
  const int32_t ph = fc & 3;
  for (int32_t y = 0; y < H; y++) {
    if (!all && (y & 3) != ph) continue;
    const int32_t gy = y >> 3, fy = y & 7;
    if (y < HZ)
      for (int32_t gx = 0; gx < 9; gx++) {
        const int32_t a = CF[gy * 9 + gx];
        RV[gx] = a + (((CF[(gy + 1) * 9 + gx] - a) * fy) >> 3);
      }
    const int32_t top = y < 30 ? (30 - y) << 1 : 0;
    for (int32_t x = 0; x < W; x++) {
      const int32_t o = (y * W + x) * 3;
      int32_t ar = ALB[o], ag = ALB[o + 1], ab = ALB[o + 2];
      if (y < HZ && y > SWAG[x] && !standAt(x, y)) {
        const int32_t gx = x >> 3;
        const int32_t bv = RV[gx] + (((RV[gx + 1] - RV[gx]) * (x & 7)) >> 3);
        const int32_t f = FOLD[x] - top;
        int32_t v = 150 + (((f - 150) * (256 - bv)) >> 8) + (bv > 0 ? bv >> 1 : bv >> 2);
        if (v < 0) v = 0;
        if (v > 255) v = 255;
        ar = (170 * v) >> 8;
        ag = (30 * v) >> 8;
        ab = (46 * v) >> 8;
      }
      ALBF[o] = (uint8_t)ar;
      ALBF[o + 1] = (uint8_t)ag;
      ALBF[o + 2] = (uint8_t)ab;
      const int32_t c = x * 3;
      const int32_t r = (ar * COL[c]) >> 8, g = (ag * COL[c + 1]) >> 8, b = (ab * COL[c + 2]) >> 8;
      BASE[o] = (uint8_t)(r > 255 ? 255 : r);
      BASE[o + 1] = (uint8_t)(g > 255 ? 255 : g);
      BASE[o + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
  memcpy(FB, BASE, (size_t)W * H * 3);
  for (int32_t y = 0; y < H; y++) {
    const int32_t dyc = (y - LSY) * 11, dyf = (y - 114) * 44;
    const int32_t dyc2 = dyc * dyc, dyf2 = dyf * dyf;
    const bool floorRow = FLR[y] != 0;
    if (((dyc2 * LINV) >> 16) >= 256 && (!floorRow || ((dyf2 * LINV) >> 16) >= 256)) continue;
    if (floorRow && y < FL) {
      for (int32_t x = 0; x < W; x++) spotAt(x, y, standAt(x, y) ? dyc2 : dyf2);
    } else {
      const int32_t dy2 = floorRow ? dyf2 : dyc2;
      int32_t xc = LSX >> 4;
      xc = xc < 0 ? 0 : xc > 63 ? 63 : xc;
      for (int32_t x = xc; x >= 0 && spotAt(x, y, dy2); x--) {
      }
      for (int32_t x = xc + 1; x < W && spotAt(x, y, dy2); x++) {
      }
    }
  }
}

static void canes() {
  for (int32_t i = 0; i < n; i++) {
    const Plate& p = P[i];
    const int32_t bx = BX[i], ty = TY[i] >> 8;
    const int32_t len = PB - ty;
    if (len <= 0) continue;
    for (int32_t y = ty; y < PB; y++) {
      const int32_t u = ((PB - y) << 8) / len;
      const int32_t xq = bx + ((p.cx * ((u * u) >> 8)) >> 8);
      const int32_t x0 = xq >> 8, fr = xq & 255;
      lightAt(x0, y, 0);
      const bool node = (PB - y) % 9 == 0;
      const int32_t cr = node ? 150 : 206, cg = node ? 120 : 176, cb = node ? 70 : 112;
      const int32_t r = (cr * LIT[0]) >> 8, g = (cg * LIT[1]) >> 8, b = (cb * LIT[2]) >> 8;
      blend(x0, y, r, g, b, 256 - fr);
      blend(x0 + 1, y, r, g, b, fr);
    }
  }
}

static void plate(int32_t cx, int32_t cy, int32_t R, int32_t th, int32_t ph, int32_t ang, int32_t om) {
  const int32_t st_ = sinQ(th), ct = cosQ(th), sp_ = sinQ(ph), cp = cosQ(ph);
  const int32_t a = sp_, c = (-cp * SE) >> 14;
  const int32_t b = (-ct * cp) >> 14;
  const int32_t d = ((-st_ * CE) >> 14) - ((((ct * sp_) >> 14) * SE) >> 14);
  int32_t det = (a * d - b * c) >> 14;
  if (det > -500 && det < 500) det = det < 0 ? -500 : 500;
  const int32_t ia = (d * 1024) / det, ib = (-b * 1024) / det, ic = (-c * 1024) / det, id = (a * 1024) / det;
  const int32_t nY = ct, nZ = (st_ * sp_) >> 14;
  const int32_t facing = (nY * SE + nZ * CE) >> 14;
  const int32_t nL = (nY * 9830 + nZ * 13107) >> 14;
  const int32_t nH = (nY * 7799 + nZ * 14401) >> 14;
  const int32_t UH = (-cp * 14401) >> 14;
  const int32_t VH = ((st_ * 7799) >> 14) - ((((ct * sp_) >> 14) * 14401) >> 14);
  lightAt(cx >> 8, cy >> 8, 0);
  const int32_t shade = 150 + ((nL * 106) >> 14);
  const int32_t lr = (LIT[0] * shade) >> 8, lg = (LIT[1] * shade) >> 8, lb = (LIT[2] * shade) >> 8;
  int32_t gl = (nH - 11000) >> 4;
  if (gl < 0) gl = 0;
  if (gl > 230) gl = 230;
  int32_t lv = (om * 15) >> 16;
  if (lv > 15) lv = 15;
  const int32_t R2 = (R * R) >> 8;
  const int32_t inv = 16777216 / R2;
  const int32_t ri = (R >> 8) + 1;
  int32_t ey = (((R >> 4) * ((c < 0 ? -c : c) + (d < 0 ? -d : d))) >> 18) + 2;
  if (ey > ri) ey = ri;
  const int32_t x0 = (cx >> 8) - ri, x1 = (cx >> 8) + ri, y0 = (cy >> 8) - ey, y1 = (cy >> 8) + ey;
  for (int32_t y = y0; y <= y1; y++) {
    if (y < 0 || y >= H) continue;
    for (int32_t x = x0; x <= x1; x++) {
      if (x < 0 || x >= W) continue;
      int32_t cov = 0;
      for (int32_t k = 0; k < 4; k++) {
        const int32_t dx = (x << 8) + 64 + ((k & 1) << 7) - cx, dy = (y << 8) + 64 + ((k >> 1) << 7) - cy;
        const int32_t p = (ia * dx + ib * dy) >> 10, q = (ic * dx + id * dy) >> 10;
        if (p > -8192 && p < 8192 && q > -8192 && q < 8192 && ((p * p + q * q) >> 8) < R2) cov++;
      }
      if (!cov) continue;
      const int32_t dx = (x << 8) + 128 - cx, dy = (y << 8) + 128 - cy;
      int32_t p = (ia * dx + ib * dy) >> 10, q = (ic * dx + id * dy) >> 10;
      if (p > 8191) p = 8191;
      if (p < -8191) p = -8191;
      if (q > 8191) q = 8191;
      if (q < -8191) q = -8191;
      int32_t rr = (((p * p + q * q) >> 8) * inv) >> 16;
      if (rr > 255) rr = 255;
      int32_t r, g, bb;
      if (facing >= 0) {
        const int32_t al = atan2Q(q, p);
        int32_t m = 0;
        if (rr >= 92 && rr < 176)
          m = MOT[lv * 256 + (((((al - ang) & 65535) * 8) >> 8) & 255)];
        else if (rr >= 40 && rr < 54)
          m = 190;
        else if (rr < 7)
          m = 150;
        r = 236 - ((m * 204) >> 8);
        g = 234 - ((m * 172) >> 8);
        bb = 226 - ((m * 60) >> 8);
        r = (r * lr) >> 8;
        g = (g * lg) >> 8;
        bb = (bb * lb) >> 8;
        int32_t h = gl;
        if (rr > 176) {
          const int32_t rn = (9397 * nH + 13421 * ((cosQ(al) * UH + sinQ(al) * VH) >> 14)) >> 14;
          const int32_t rg = (rn - 14700) >> 3;
          if (rg > 0) h += rg > 200 ? 200 : rg;
        }
        if (h > 0) {
          const int32_t hl = (h * (LIT[1] + 40)) >> 8;
          r += hl;
          g += hl;
          bb += hl;
        }
      } else {
        const bool foot = rr >= 110 && rr < 150;
        r = foot ? 120 : 176;
        g = foot ? 104 : 160;
        bb = foot ? 84 : 132;
        r = (r * lr) >> 9;
        g = (g * lg) >> 9;
        bb = (bb * lb) >> 9;
      }
      blend(x, y, r, g, bb, cov << 6);
    }
  }
}

static void reflections() {
  const int32_t R = RADS[nv];
  const int32_t rx = (R * 6) >> 10, ry = (R * 4) >> 10;
  const int32_t ix = 65536 / (rx * rx), iy = 65536 / (ry * ry);
  for (int32_t i = 0; i < n; i++) {
    const Plate& p = P[i];
    if (p.m != 0) continue;
    const int32_t px0 = BX[i] + p.cx, py0 = TY[i] - 256;
    lightAt(px0 >> 8, py0 >> 8, 0);
    const int32_t lr = (LIT[0] * 700) >> 8, lg = (LIT[1] * 700) >> 8, lb = (LIT[2] * 700) >> 8;
    const int32_t th = (bend(p.tl) * 7282) >> 16;
    const int32_t off = (th * 400) >> 8;
    const int32_t cx = px0 + ((cosQ(p.ph) * off) >> 14);
    const int32_t cy = py0 - (15 << 8) - ((sinQ(p.ph) * off) >> 14);
    const int32_t x0 = (cx >> 8) - rx, x1 = (cx >> 8) + rx, y0 = (cy >> 8) - ry, y1 = (cy >> 8) + ry;
    for (int32_t y = y0; y <= y1; y++) {
      if (y < 0 || y >= HZ) continue;
      const int32_t dy = (y << 8) + 128 - cy;
      const int32_t qy = (((dy >> 4) * (dy >> 4)) * iy) >> 8;
      for (int32_t x = x0; x <= x1; x++) {
        if (x < 0 || x >= W || y <= SWAG[x] || standAt(x, y)) continue;
        const int32_t dx = (x << 8) + 128 - cx;
        const int32_t k = (qy + ((((dx >> 4) * (dx >> 4)) * ix) >> 8)) >> 8;
        if (k >= 256) continue;
        const int32_t f = SOFT[k], f2 = (f * f) >> 8;
        const int32_t o = (y * W + x) * 3;
        const int32_t r = FB[o] + ((((ALB[o] * lr) >> 8) * f) >> 8) + ((lr * f2) >> 10);
        const int32_t g = FB[o + 1] + ((((ALB[o + 1] * lg) >> 8) * f) >> 8) + ((lg * f2) >> 10);
        const int32_t b = FB[o + 2] + ((((ALB[o + 2] * lb) >> 8) * f) >> 8) + ((lb * f2) >> 10);
        FB[o] = (uint8_t)(r > 255 ? 255 : r);
        FB[o + 1] = (uint8_t)(g > 255 ? 255 : g);
        FB[o + 2] = (uint8_t)(b > 255 ? 255 : b);
      }
    }
  }
}

static void plates() {
  const int32_t R = RADS[nv];
  for (int32_t i = 0; i < n; i++) {
    const Plate& p = P[i];
    if (p.m == 0) {
      const int32_t cx = BX[i] + p.cx;
      const int32_t cy = TY[i] - 256 + ((p.cz * SE) >> 14);
      plate(cx, cy, R, (bend(p.tl) * 7282) >> 16, p.ph, p.ang, p.om);
    }
  }
  for (int32_t i = 0; i < n; i++) {
    const Plate& p = P[i];
    if (p.m == 1) plate(p.fx, p.fy, R, p.fl, p.ph, p.ang, p.om);
  }
}

static void shards() {
  for (int32_t k = 0; k < NS; k++) {
    const Shard& q = S[k];
    if (!q.on) continue;
    const int32_t x = q.x >> 8, y = q.y >> 8;
    if (y < 0 || y >= H) continue;
    lightAt(x, y, 1);
    int32_t r = q.k == 1 ? 50 : q.k == 2 ? 220 : 236, g = q.k == 1 ? 74 : q.k == 2 ? 170 : 232,
            b = q.k == 1 ? 180 : q.k == 2 ? 80 : 222;
    const int32_t tw = (int32_t)(hash((uint32_t)(k * 7 + (q.x >> 6))) & 63) + 192;
    r = (((r * LIT[0]) >> 8) * tw) >> 8;
    g = (((g * LIT[1]) >> 8) * tw) >> 8;
    b = (((b * LIT[2]) >> 8) * tw) >> 8;
    blend(x, y, r, g, b, 256);
    if (q.n == 2) blend(x + 1, y, (r * 3) >> 2, (g * 3) >> 2, (b * 3) >> 2, 256);
  }
  if (flt > 0) {
    const int32_t x = flx >> 8, y = fly >> 8, v = flt * 24;
    blend(x, y, 255, 250, 240, 256);
    blend(x - 1, y, 255, 250, 240, v);
    blend(x + 1, y, 255, 250, 240, v);
    blend(x, y - 1, 255, 250, 240, v);
    blend(x, y + 1, 255, 250, 240, v >> 1);
  }
}

static int32_t PART[W + 2];

static int32_t bodyAt(int32_t yy, int32_t adx) {
  if (yy < 2) return adx < (yy ? 563 : 461) ? 4 : 0;
  int32_t hw;
  if (yy < 5)
    hw = yy == 2 ? 1024 : yy == 3 ? 1536 : 1843;
  else if (yy < 11)
    hw = 1946 - (yy - 5) * 43;
  else if (yy < 17)
    hw = 1638 - (yy - 11) * 34;
  else if (yy < 20)
    hw = 1434 + (yy - 17) * 34;
  else if (yy < 31) {
    hw = 1536 + (yy - 20) * 15;
    const int32_t gap = 128 + (yy - 20) * 46;
    if (adx < gap) return 6;
    return adx < hw ? 1 : 0;
  } else
    return adx >= 128 && adx < 768 ? 6 : 0;
  return adx < hw ? 1 : 0;
}

static void performer() {
  const int32_t bx = px;
  const bool run = pm == 0 && (pvx > 20 || pvx < -20);
  const int32_t bob = run ? (sinQ(st << 1) * 256) >> 14 : 0;
  const int32_t hy = (87 << 8) + (bob > 0 ? bob : -bob);
  int32_t g1x, g1y, g2x, g2y;
  if (pm == 1 && tg >= 0 && tg < n) {
    const Plate& p = P[tg];
    const int32_t ty = TY[tg] >> 8, len = PB - ty;
    const int32_t u1 = ((PB - GY1) << 8) / len, u2 = ((PB - GY2) << 8) / len;
    g1x = BX[tg] + ((p.cx * ((u1 * u1) >> 8)) >> 8);
    g2x = BX[tg] + ((p.cx * ((u2 * u2) >> 8)) >> 8);
    g1y = GY1 << 8;
    g2y = GY2 << 8;
  } else {
    const int32_t sw = run ? (sinQ(st) * 640) >> 14 : 0;
    g1x = bx - (8 << 8);
    g1y = (104 << 8) + sw;
    g2x = bx + (8 << 8);
    g2y = (104 << 8) - sw;
  }
  const bool lft = g1x < g2x;
  const int32_t lx = lft ? g1x : g2x, ly = lft ? g1y : g2y, rx = lft ? g2x : g1x, ry = lft ? g2y : g1y;
  for (int32_t k = 0; k < 2; k++) {
    const int32_t ax = bx + (k ? 6 << 8 : -(6 << 8)), ay = 94 << 8;
    const int32_t vx = ((k ? rx : lx) - ax) >> 4, vy = ((k ? ry : ly) - ay) >> 4;
    int32_t l2 = vx * vx + vy * vy;
    if (l2 < 1) l2 = 1;
    ARM[k * 6] = ax;
    ARM[k * 6 + 1] = ay;
    ARM[k * 6 + 2] = vx;
    ARM[k * 6 + 3] = vy;
    ARM[k * 6 + 4] = (1 << 24) / l2;
    ARM[k * 6 + 5] = l2;
  }
  const int32_t xa = (bx >> 8) - 13, xb = (bx >> 8) + 13;
  const int32_t sxl = LSX >> 4, bxl = bx >> 8;
  const bool rr = sxl >= bxl - 2, rl = sxl <= bxl + 2;
  for (int32_t x = 0; x < W; x++) ROW[x] = 0;
  const int32_t hatTop = (hy >> 8) - 12, brim = (hy >> 8) - 5;
  const int32_t gtop = ((g1y < g2y ? g1y : g2y) >> 8) - 2;
  for (int32_t y = hatTop < gtop ? hatTop : gtop; y < H; y++) {
    for (int32_t x = xa - 1; x <= xb + 1; x++)
      if (x >= -1 && x <= W) PART[x + 1] = 0;
    for (int32_t x = xa; x <= xb; x++) {
      if (x < 0 || x >= W) continue;
      const int32_t qx0 = (x << 8) + 128, qy0 = (y << 8) + 128;
      int32_t part = 0;
      const int32_t ox = qx0 - bx;
      {
        const int32_t ax = (qx0 - g1x) >> 4, ay = (qy0 - g1y) >> 4, bx2 = (qx0 - g2x) >> 4, by = (qy0 - g2y) >> 4;
        if (ax * ax + ay * ay < 760 || bx2 * bx2 + by * by < 760) part = 5;
      }
      if (!part && y >= hatTop && y <= brim) {
        if (y == brim ? (ox > -(5 << 8) - 64 && ox < (5 << 8) + 64) : (ox > -(3 << 8) - 64 && ox < (3 << 8) + 64)) part = 2;
      }
      if (!part) {
        const int32_t hx = ox >> 4, hh = (qy0 - hy) >> 4;
        if (hx * hx * 4489 + hh * hh * 2916 < 13089924) part = 3;
      }
      if (!part && y >= 90) part = bodyAt(y - 90, ox < 0 ? -ox : ox);
      if (!part) {
        for (int32_t k = 0; k < 2; k++) {
          const int32_t wx = (qx0 - ARM[k * 6]) >> 4, wy = (qy0 - ARM[k * 6 + 1]) >> 4;
          const int32_t vx = ARM[k * 6 + 2], vy = ARM[k * 6 + 3];
          const int32_t dot = wx * vx + wy * vy;
          const int32_t t = dot <= 0 ? 0 : dot >= ARM[k * 6 + 5] ? 256 : (dot * ARM[k * 6 + 4]) >> 16;
          const int32_t qx = wx - ((vx * t) >> 8), qy = wy - ((vy * t) >> 8);
          if (qx * qx + qy * qy < 620) {
            part = 1;
            break;
          }
        }
      }
      PART[x + 1] = part;
    }
    for (int32_t x = xa; x <= xb; x++) {
      if (x < 0 || x >= W) continue;
      const int32_t part = PART[x + 1];
      if (!part) {
        ROW[x] = 0;
        continue;
      }
      lightAt(x, y, 0);
      int32_t r, g, b;
      if (part == 5) {
        r = 240;
        g = 238;
        b = 230;
      } else if (part == 4) {
        r = 220;
        g = 218;
        b = 210;
      } else if (part == 6) {
        r = 34;
        g = 32;
        b = 40;
      } else if ((rr && PART[x + 2] == 0) || (rl && PART[x] == 0)) {
        r = 190;
        g = 140;
        b = 128;
      } else if (!ROW[x]) {
        r = part == 3 ? 70 : 96;
        g = part == 3 ? 54 : 88;
        b = part == 3 ? 44 : 96;
      } else if (part == 2) {
        r = y == hatTop + 4 ? 70 : 26;
        g = y == hatTop + 4 ? 20 : 24;
        b = y == hatTop + 4 ? 24 : 30;
      } else if (part == 3) {
        r = 40;
        g = 28;
        b = 22;
      } else {
        r = 64;
        g = 52;
        b = 78;
      }
      ROW[x] = 1;
      blend(x, y, (r * LIT[0]) >> 8, (g * LIT[1]) >> 8, (b * LIT[2]) >> 8, 256);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !tablesBuilt) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  lightFrame();
  billows();
  background();
  fc++;
  reflections();
  canes();
  plates();
  shards();
  performer();
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t o = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, FB[o], FB[o + 1], FB[o + 2]);
    }
  PFCanvas::present();
}
}  // namespace DinnerService
