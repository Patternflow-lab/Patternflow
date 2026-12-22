// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Samara Fall
// Author:  patternflow-lab
// Lineage: the autorotating descent of winged fruit, maple samaras seen from the side; names and years from memory; the drawing, the wing tables and the gusts original, pattern round 339
// Twin:    incoming/pattern-study/patterns/samara-fall.js (the JavaScript is the source of truth)
//
// The device's copy of Samara Fall, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. No libm call runs anywhere: the sine comes from an integer polynomial
// and the wing tables are counted out in integers when the Wing knob lands on
// a slot (the signed distance of 1792 cells to a 56-edge outline, once, never
// per frame). A frame lays the background down (a gradient, 32 to 37 bokeh
// discs that walk only the LEDs their circle reaches, 4 to 8 shafts of light
// summed in a plane of half the rows and half the columns), then for each
// fruit works out its 3-D frame once per blur sample (up to four), and walks
// only the LEDs inside that fruit's box, 32 by 32 at the widest, reading the
// wing table through an inverse 2 by 2 matrix: an add a LED for each of the
// two table coordinates, one to three table reads, a blend. Far fruit go
// first, near ones last. Worst case is Shower 1, all 30 fruit in the air and
// 37 gaps open: about 11 ms on the board; the opening frame is about 7.6 ms.
// Two buffers from PFMem in setup(), the frame at 24 KB and the discs' light
// at 8 KB. Statics come to 21.7 KB. The clocks are 32-bit integers in
// microseconds and wrap by themselves; every position is 1/256 LED, every
// phase 1/4294967296 of a turn.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace SamaraFall {
const char* NAME = "Samara Fall";
const char* const KNOB_LABELS[4] = {"Wing", "Gust", "Cone", "Shower"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int NF = 30;    // fruit slots
constexpr int TA = 56;    // wing table, cells along the span
constexpr int TB = 32;    // and across it
constexpr int NBK = 40;   // bokeh discs
constexpr int SE = 8192;  // sin 30 degrees, Q14: the camera looks down on the fall at 30 degrees
constexpr int CE = 14189;
constexpr int XM = 14;    // a fruit may be born this far outside the panel's sides

// knobs, opening where the Lab opens them
float wing = 0.0f;
float gust = 2.0f;
float cone = 18.0f;
float shower = 0.06f;

int16_t SIN[1024];  // Q14, 1024 steps a turn

// layers: 0 far, 1 middle, 2 near. Slot i lives in LAYER_OF[i % 9] so every count of fruits has all three.
static const uint8_t LAYER_OF[9] = {1, 2, 0, 1, 2, 0, 1, 0, 0};
static const int L_CS[3] = {100, 170, 256};
static const int L_FALL[3] = {1792, 3328, 5632};
static const int L_SPIN[3] = {3400, 5200, 7600};
static const int L_OP[3] = {190, 232, 252};
static const int L_EDGE[3] = {30, 19, 16};
static const int L_GROW[3] = {5, 2, 0};
static const int L_SGROW[3] = {10, 6, 0};
static const int L_RESP[3] = {150, 205, 256};
static const int L_HAZE[3] = {96, 24, 0};
static const int L_BR[3] = {226, 232, 232};
// wing types: maple, ash, double maple, elm
static const int T_CS[4] = {144, 122, 138, 148};
static const int T_SPIN[4] = {256, 380, 218, 0};
static const int T_FALL[4] = {256, 300, 235, 190};
static const int T_PITCH[4] = {28, 18, 28, 0};
static const int WKN[6] = {256, 256, 188, 150, 124, 105};
static const int TREE_R[4] = {256, 168, 290, 340};
static const uint8_t CLS8[8] = {0, 2, 1, 2, 2, 1, 2, 2};  // big, mid and small gaps, mixed so that any count of them has some of each

// colours: film from amber to lime (stops of index, red, green, blue)
static const int FS[16] = {0, 255, 192, 52, 22, 255, 220, 84, 42, 234, 238, 104, 63, 182, 232, 92};
static const int VF[3][4] = {{256, 250, 242, 232}, {256, 242, 224, 200}, {256, 236, 208, 172}};
static const int HAZE[3] = {176, 184, 64};
static const int SEED_D[3] = {86, 46, 18};
static const int SEED_L[3] = {168, 104, 44};

// state
int ready = 0, type = -1, count = 0, gk = 0, beta = 0, us = 0;
uint32_t clk = 0;
int gPhase = 0, gWait = 300000, gAge = 0, gDur = 1, gAmp = 0, gGap = 3000000, gEnv = 0;
int32_t X[NF], Y[NF], VX[NF];
uint32_t PHA[NF], WP[NF];
int32_t WF[NF], SZ[NF], SP[NF];
uint8_t ALIVE[NF], order[NF];
int ac = 0, bc = 0, aLo = 0, aHi = 0, bLo = 0, bHi = 0;
int8_t TD[TA * TB], TS[TA * TB];
uint8_t TM[TA * TB];
uint8_t PAL[3 * 256 * 3], SPAL[3 * 2 * 3];
uint8_t LUB[(FRAME_W * FRAME_H) >> 2];  // the shafts' light, half the rows and half the columns
int32_t SR[FRAME_W];  // the shafts' light of one row pair, a LED a place
int32_t LX0[FRAME_H >> 1], LX1[FRAME_H >> 1];  // the cells of each row a shaft touched
int32_t BX[NBK], BY[NBK], BR[NBK], BA[NBK], BWX[NBK], BWY[NBK], BF1[NBK], BF2[NBK], BF3[NBK], BS[NBK];
uint32_t BP1[NBK], BP2[NBK], BP3[NBK];
uint8_t BPS[NBK];
int32_t BK[257], DXK[FRAME_W];
uint16_t SQ[257];
int32_t ROW[FRAME_H * 3], HM[FRAME_W];
uint8_t* FB = nullptr;  // FRAME_W * FRAME_H * 3
uint8_t* LD = nullptr;  // the discs' light, FRAME_W * FRAME_H

// polygons for the signed-distance tables, in 1/8 cell
int32_t PX[160], PY[160];
int PN = 0;
int32_t QX[40], QY[40];
int QN = 0;

// The JavaScript's Math.random() draws, in the same order, as 32-bit draws.
inline uint32_t rnd32() { return esp_random(); }
inline int32_t rndN(int32_t n) { return (int32_t)(((uint64_t)rnd32() * (uint32_t)n) >> 32); }

inline uint32_t hash(uint32_t n) {
  uint32_t h = (n ^ 0x2c1b3c6du) * 0x9e3779b1u;
  h ^= h >> 15;
  h *= 0x85ebca6bu;
  h ^= h >> 13;
  return h;
}

inline int isqrt(int n) {
  int r = 0;
  int b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}

// ---- tables ----------------------------------------------------------------
// signed distance from (px, py) to a polygon, 1/8 cell, positive inside
int sdf(const int32_t* XS, const int32_t* YS, int n, int px, int py) {
  int best = 0x7fffffff;
  int inside = 0;
  for (int i = 0; i < n; i++) {
    const int j = i + 1 == n ? 0 : i + 1;
    const int ex = XS[j] - XS[i], ey = YS[j] - YS[i];
    const int wx = px - XS[i], wy = py - YS[i];
    const int ee = ex * ex + ey * ey;
    if (ee == 0) continue;
    const int dot = wx * ex + wy * ey;
    int d2;
    if (dot <= 0) {
      d2 = wx * wx + wy * wy;
    } else if (dot >= ee) {
      const int vx = px - XS[j], vy = py - YS[j];
      d2 = vx * vx + vy * vy;
    } else {
      const int cr = wx * ey - wy * ex;
      d2 = (int)(((int64_t)cr * cr) / ee);
    }
    if (d2 < best) best = d2;
    const int c = ex * wy - wx * ey;
    if (YS[j] > YS[i] ? (YS[i] <= py && py < YS[j] && c > 0) : (YS[j] <= py && py < YS[i] && c < 0)) inside ^= 1;
  }
  const int d = isqrt(best);
  return inside ? d : -d;
}

// an ellipse of 32 vertices round (cx, cy), radii rx, ry in 1/8 cell, tilted tilt (Q10)
int ellipse(int32_t* XS, int32_t* YS, int cx, int cy, int rx, int ry, int tilt, int notch) {
  const int st = SIN[tilt & 1023], ct = SIN[(tilt + 256) & 1023];
  for (int k = 0; k < 32; k++) {
    const int th = k * 32;
    int sc = 256;
    if (notch) {
      const int dk = k < 16 ? k : 32 - k;
      if (dk == 0) sc = 200;
      else if (dk == 1) sc = 232;
    }
    const int ex = (((rx * SIN[(th + 256) & 1023]) >> 14) * sc) >> 8;
    const int ey = (((ry * SIN[th & 1023]) >> 14) * sc) >> 8;
    XS[k] = cx + ((ex * ct - ey * st) >> 14);
    YS[k] = cy + ((ex * st + ey * ct) >> 14);
  }
  return 32;
}

// a wing outline: a leading edge at b0 from a0 to a1 and a trailing edge a half egg wmax wide; sym puts the egg on both sides of b0
void wingOutline(int a0, int a1, int b0, int wmax, int sym) {
  PN = 0;
  int32_t topA[29], topB[29], botA[29], botB[29];
  for (int s = 0; s <= 28; s++) {
    const int sq = 256 - ((s * 256 / 28) | 0);
    const int t = 256 - ((sq * sq) >> 8);
    const int u = (t * (102 + ((154 * t) >> 8))) >> 8;
    const int w = (wmax * 8 * isqrt(4 * u * (256 - u))) >> 8;
    const int a = a0 * 8 + (((a1 - a0) * 8 * t) >> 8);
    topA[s] = a;
    topB[s] = b0 * 8 - (sym ? w : 0);
    botA[s] = a;
    botB[s] = b0 * 8 + w;
  }
  for (int s = 0; s <= 28; s++) {
    PX[PN] = topA[s];
    PY[PN] = topB[s];
    PN++;
  }
  for (int s = 27; s >= 1; s--) {
    PX[PN] = botA[s];
    PY[PN] = botB[s];
    PN++;
  }
}

void buildWing(int tp) {
  if (tp == 3) {
    PN = ellipse(PX, PY, 28 * 8, 16 * 8, 108, 98, 0, 1);
    QN = ellipse(QX, QY, 28 * 8, 16 * 8, 30, 26, 0, 0);
    ac = 28;
    bc = 16;
  } else if (tp == 1) {
    wingOutline(11, 52, 16, 4, 1);
    QN = ellipse(QX, QY, 60, 128, 48, 22, 0, 0);
    ac = 14;
    bc = 16;
  } else {
    wingOutline(7, 41, 8, 16, 0);
    QN = ellipse(QX, QY, 66, 78, 30, 25, 20, 0);
    ac = tp == 2 ? 6 : 11;
    bc = tp == 2 ? 10 : 11;
  }
  int lo_a = TA, hi_a = -1, lo_b = TB, hi_b = -1;
  for (int ib = 0; ib < TB; ib++) {
    for (int ia = 0; ia < TA; ia++) {
      const int px = ia * 8 + 4, py = ib * 8 + 4;
      int d = sdf(PX, PY, PN, px, py);
      int s = sdf(QX, QY, QN, px, py);
      d = d < -127 ? -127 : d > 127 ? 127 : d;
      s = s < -127 ? -127 : s > 127 ? 127 : s;
      const int idx = ib * TA + ia;
      TD[idx] = (int8_t)d;
      TS[idx] = (int8_t)s;
      // the film's colour index and how dark the veins and rims make it, 0 to 3
      int g = 0, v = 0;
      if (tp == 3) {
        const int da = px - 224, db = py - 128;
        const int r8 = isqrt(da * da + db * db);
        g = 14 + ((r8 * 30) / 104);
        if (d < 5) v = 1;
        if (r8 > 36) {
          // ten radial veins from the seed
          for (int k = 0; k < 10; k++) {
            const int th = ((k * 1024) / 10) + 20;
            int dist = (da * SIN[th & 1023] - db * SIN[(th + 256) & 1023]) >> 14;
            const int along = (da * SIN[(th + 256) & 1023] + db * SIN[th & 1023]) >> 14;
            dist = dist < 0 ? -dist : dist;
            const int lv = dist < 4 ? 2 : dist < 10 ? 1 : 0;
            if (along > 0 && lv > v) v = lv;
          }
        }
      } else if (tp == 1) {
        int db = py - 128;
        g = (((px - 88) * 3 + (db < 0 ? -db : db) * 8) >> 5);
        if (d < 6) v = 2;
        else if (d < 14) v = 1;
        db = db < 0 ? -db : db;
        const int lv = db < 5 ? 3 : db < 11 ? 2 : db < 17 ? 1 : 0;
        if (px > 112 && lv > v) v = lv;
      } else {
        g = (((px - 56) * 3 + (py - 64) * 8) >> 5);
        if (py < 83) v = 2;
        else if (d < 6) v = 2;
        else if (d < 14) v = 1;
        // four veins fan out from the seed
        for (int k = 0; k < 4; k++) {
          const int th = k == 0 ? 23 : k == 1 ? 63 : k == 2 ? 108 : 159;
          const int da = px - 76, db = py - 75;
          int dist = (da * SIN[th & 1023] - db * SIN[(th + 256) & 1023]) >> 14;
          const int along = (da * SIN[(th + 256) & 1023] + db * SIN[th & 1023]) >> 14;
          dist = dist < 0 ? -dist : dist;
          const int lv = dist < 5 ? 3 : dist < 11 ? 2 : dist < 17 ? 1 : 0;
          if (along > 32 && lv > v) v = lv;
        }
      }
      if (g < 0) g = 0;
      if (g > 63) g = 63;
      if (d <= 0) v = 0;
      TM[idx] = (uint8_t)((g << 2) | v);
      if (d > -12 || s > -12) {
        if (ia < lo_a) lo_a = ia;
        if (ia > hi_a) hi_a = ia;
        if (ib < lo_b) lo_b = ib;
        if (ib > hi_b) hi_b = ib;
      }
    }
  }
  aLo = lo_a;
  aHi = hi_a + 1;
  bLo = lo_b;
  bHi = hi_b + 1;
}

void buildPalettes() {
  for (int lay = 0; lay < 3; lay++) {
    const int* vf = VF[lay];
    const int hz = L_HAZE[lay];
    for (int g = 0; g < 64; g++) {
      int k = 0;
      while (k < 2 && g > FS[(k + 1) * 4]) k++;
      const int a = k * 4, b = a + 4;
      const int f = ((g - FS[a]) * 256) / (FS[b] - FS[a]);
      for (int v = 0; v < 4; v++) {
        for (int c = 0; c < 3; c++) {
          int col = FS[a + 1 + c] + (((FS[b + 1 + c] - FS[a + 1 + c]) * f) >> 8);
          col = (col * vf[v]) >> 8;
          if (v >= 2 && c == 1) col = (col * 236) >> 8;
          if (v >= 2 && c == 2) col = (col * 205) >> 8;
          col += ((HAZE[c] - col) * hz) >> 8;
          PAL[(lay * 256 + ((g << 2) | v)) * 3 + c] = (uint8_t)col;
        }
      }
    }
    for (int c = 0; c < 3; c++) {
      SPAL[lay * 6 + c] = (uint8_t)(SEED_D[c] + (((HAZE[c] - SEED_D[c]) * hz) >> 8));
      SPAL[lay * 6 + 3 + c] = (uint8_t)(SEED_L[c] + (((HAZE[c] - SEED_L[c]) * hz) >> 8));
    }
  }
}

// the canopy's gaps: each tree lets its own light through
void buildBokeh(int tp) {
  const int tr = TREE_R[tp];
  const uint32_t salt = (uint32_t)(tp * 131);
  for (int k = 0; k < NBK; k++) {
    const int cls = CLS8[k & 7];
    const uint32_t kk = (uint32_t)(k * 11);
    BX[k] = (int32_t)(((hash(kk + 1 + salt) & 0xffff) * 16384) >> 16);
    BY[k] = (int32_t)(((hash(kk + 2 + salt) & 0xffff) * 16384) >> 15);
    const uint32_t h3 = hash(kk + 3 + salt);
    int r = cls == 0 ? 208 + (int)(h3 % 65) : cls == 1 ? 112 + (int)(h3 % 49) : 56 + (int)(h3 % 25);
    r = (r * tr) >> 8;
    BR[k] = r;
    BA[k] = (cls == 0 ? 44 : cls == 1 ? 58 : 74) + (int)(hash(kk + 4 + salt) & 15);
    BWX[k] = cls == 0 ? 1536 : 1792;
    BWY[k] = cls == 0 ? 1024 : 1280;
    BPS[k] = (uint8_t)(cls == 0 ? 10 : cls == 1 ? 9 : 7);
    BF1[k] = 40 + (int)(hash(kk + 5) % 90);
    BF2[k] = 40 + (int)(hash(kk + 6) % 90);
    BF3[k] = 30 + (int)(hash(kk + 7) % 70);
    BP1[k] = hash(kk + 8);
    BP2[k] = hash(kk + 9);
    BP3[k] = hash(kk + 10);
    BS[k] = cls == 0 ? 256 : cls == 1 ? 200 : 150;
  }
  // a bokeh disc by the square of its radius share: flat in the middle, a soft edge with a faint bright rim
  for (int k = 0; k <= 256; k++) {
    const int rho = isqrt(k * 256);
    SQ[k] = rho;
    int v = 210;
    if (rho > 184) {
      const int t = ((rho - 184) * 256) / 72;
      const int tt = t > 256 ? 256 : t;
      const int s = (((tt * tt) >> 8) * (768 - 2 * tt)) >> 8;
      v = (210 * (256 - s)) >> 8;
    }
    const int rd = rho > 226 ? rho - 226 : 226 - rho;
    if (rd < 14) v += (14 - rd) * 3;
    BK[k] = v > 255 ? 255 : v;
  }
}

void setup() {
  for (int i = 0; i < 1024; i++) {
    const int q = i >> 8;
    const int f = i & 255;
    const int t = ((q & 1) ? 256 - f : f) << 6;
    const int t2 = (t * t) >> 14;
    int s = (t * (25733 - ((t2 * (10538 - ((t2 * 1191) >> 14))) >> 14))) >> 14;
    if (s > 16384) s = 16384;
    SIN[i] = (int16_t)(q >= 2 ? -s : s);
  }
  if (!FB) FB = (uint8_t*)PFMem::alloc(FRAME_W * FRAME_H * 3);
  if (!LD) LD = (uint8_t*)PFMem::alloc(FRAME_W * FRAME_H);
  ready = 0;
  type = -1;
  count = 0;
  gk = 0;
  beta = 0;
  us = 0;
  clk = 0;
  gPhase = 0;
  gWait = 300000;
  gAge = 0;
  gDur = 1;
  gAmp = 0;
  gGap = 3000000;
  gEnv = 0;
  for (int i = 0; i < NF; i++) {
    X[i] = 0;
    Y[i] = 0;
    VX[i] = 0;
    PHA[i] = 0;
    WP[i] = 0;
    WF[i] = 0;
    SZ[i] = 0;
    SP[i] = 0;
    ALIVE[i] = 0;
    order[i] = 0;
  }
  buildPalettes();
}

// ---- the fall ---------------------------------------------------------------
void spawn(int i, int scatter) {
  const int sz = 232 + rndN(48);
  const int sp = 224 + rndN(64);
  const int x = rndN((FRAME_W + 2 * XM) * 256) - XM * 256;
  const int ry = rndN(160 * 256);
  const uint32_t wp = rnd32();
  const uint32_t ph = rnd32();
  const int wf = 2400 + 300 * rndN(8);
  SZ[i] = sz;
  SP[i] = sp;
  X[i] = x;
  Y[i] = scatter ? ry - 20 * 256 : -(18 * 256) - ((ry * 30) / 160);
  WP[i] = wp;
  PHA[i] = ph;
  WF[i] = wf;
  VX[i] = 0;
  ALIVE[i] = 1;
}

void stepGust(int usv) {
  if (gPhase == 0) {
    gWait -= usv;
    if (gWait <= 0) {
      const int sign = (int)(rnd32() >> 31);
      const int mag = 9000 + rndN(7385);
      const int dur = 1400000 + rndN(1000001);
      const int gap = 2400000 + rndN(3200001);
      gAmp = sign ? -mag : mag;
      gDur = dur;
      gGap = gap;
      gAge = 0;
      gPhase = 1;
    }
  }
  if (gPhase == 1) {
    gAge += usv;
    if (gAge >= gDur) {
      gPhase = 0;
      gWait = gGap;
      gEnv = 0;
    } else {
      const int s = SIN[(int)(((int64_t)gAge * 512) / gDur)];
      gEnv = (((s * s) >> 14) * gAmp) >> 14;
    }
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &wing, 0.0f, 3.0f, 3.0f / 48.0f);
  PFParams::apply(input, 1, &gust, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &cone, 18.0f, 66.0f, 48.0f / 48.0f);
  PFParams::apply(input, 3, &shower, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!FB || !LD) return;
  int tp = PFMath::ifloor(wing + 0.5f);
  tp = tp < 0 ? 0 : tp > 3 ? 3 : tp;
  float gu = gust;
  gu = gu < 0.0f ? 0.0f : gu > 4.0f ? 4.0f : gu;
  float co = cone;
  co = co < 18.0f ? 18.0f : co > 66.0f ? 66.0f : co;
  float sh = shower;
  sh = sh < -1.0f ? -1.0f : sh > 1.0f ? 1.0f : sh;
  gk = PFMath::ifloor(gu * 1700.0f + 0.5f);
  beta = PFMath::ifloor((co * 1024.0f) / 360.0f + 0.5f);
  const int tq = PFMath::ifloor((sh + 1.0f) * 2048.0f + 0.5f);
  const int t2 = (tq * tq) >> 12;
  int cnt = 6 + ((t2 * 24) >> 12);
  cnt = cnt > NF ? NF : cnt;
  if (tp != type) {
    type = tp;
    buildWing(tp);
    buildBokeh(tp);
  }
  uint32_t u = (uint32_t)(dt * 1000000.0f + 0.5f);
  if (u > 100000u) u = 100000u;
  us = (int)u;
  clk = clk + u;
  count = cnt;
  if (!ready) {
    ready = 1;
    for (int i = 0; i < cnt; i++) spawn(i, 1);
  } else {
    for (int i = 0; i < cnt; i++)
      if (!ALIVE[i]) spawn(i, 0);
  }
  stepGust(us);
  const int kq = (us * 6) >> 6;
  for (int i = 0; i < NF; i++) {
    if (!ALIVE[i]) continue;
    const int lay = LAYER_OF[i % 9];
    int vy = (L_FALL[lay] * SP[i]) >> 8;
    vy = (vy * T_FALL[type]) >> 8;
    Y[i] += (vy * us) / 1000000;
    const int target = (((gk * gEnv) >> 14) * L_RESP[lay]) >> 8;
    VX[i] += ((target - VX[i]) * kq) >> 16;
    X[i] += (VX[i] * us) / 1000000;
    int rate = (L_SPIN[lay] * T_SPIN[type]) >> 8;
    if (type == 3) rate = 3221;
    rate = (rate * SP[i]) >> 8;
    PHA[i] = PHA[i] + (uint32_t)us * (uint32_t)rate;
    if (Y[i] > (FRAME_H + 24) * 256 || X[i] < -34 * 256 || X[i] > (FRAME_W + 34) * 256) {
      if (i < count) spawn(i, 0);
      else ALIVE[i] = 0;
    }
  }
}

// ---- drawing ------------------------------------------------------------------
int vsx = 0, vsy = 0, vcx = 0, vcy = 0, vsd = 0, vglow = 0, vunder = 0;
// the wing's span and chord after spin p, cone b, pitch a, lean lz about the line of sight and lx about the span of the view, all Q10 turns
void frameVec(int p, int b, int a, int lz, int lx) {
  const int sp = SIN[p & 1023], cp = SIN[(p + 256) & 1023];
  const int sb = SIN[b & 1023], cb = SIN[(b + 256) & 1023];
  const int sa = SIN[a & 1023], ca = SIN[(a + 256) & 1023];
  int sx = (cb * cp) >> 14, sy = sb, sz = -((cb * sp) >> 14);
  const int t1 = (sa * sb) >> 14;
  int cx = ((t1 * cp) >> 14) + ((ca * sp) >> 14);
  int cy = -((sa * cb) >> 14);
  int cz = -((t1 * sp) >> 14) + ((ca * cp) >> 14);
  const int slx = SIN[lx & 1023], clx = SIN[(lx + 256) & 1023];
  int ty = (sy * clx - sz * slx) >> 14;
  sz = (sy * slx + sz * clx) >> 14;
  sy = ty;
  ty = (cy * clx - cz * slx) >> 14;
  cz = (cy * slx + cz * clx) >> 14;
  cy = ty;
  const int slz = SIN[lz & 1023], clz = SIN[(lz + 256) & 1023];
  int tx = (sx * clz - sy * slz) >> 14;
  sy = (sx * slz + sy * clz) >> 14;
  sx = tx;
  tx = (cx * clz - cy * slz) >> 14;
  cy = (cx * slz + cy * clz) >> 14;
  cx = tx;
  vsx = sx;
  vsy = (sz * SE - sy * CE) >> 14;
  vcx = cx;
  vcy = (cz * SE - cy * CE) >> 14;
  vsd = (sy * SE + sz * CE) >> 14;
  // the wing's normal against the light that comes from behind and above, and which face the camera sees
  const int ny = (sz * cx - sx * cz) >> 14;
  const int nz = (sx * cy - sy * cx) >> 14;
  const int dot = (ny * 8192 - nz * 14254) >> 14;
  vglow = (dot < 0 ? -dot : dot) >> 6;
  vunder = ((ny * SE + nz * CE) >> 14) > 0 ? 1 : 0;
}

// one wing sample's place on the panel
int gAx = 0, gAy = 0, gBx = 0, gBy = 0, gSx = 0, gSy = 0;
int gLay = 0, gOp = 0, gGk = 0, gGrow = 0, gBr = 0, gSgk = 0, gSgrow = 0;

void render(int seed) {
  int Ax = gAx, Ay = gAy, Bx = gBx, By = gBy;
  int det = Ax * By - Bx * Ay;
  const int DMIN = 2400;
  if (det < DMIN && det > -DMIN) {
    const int want = det < 0 ? -DMIN : DMIN;
    const int a2 = Ax * Ax + Ay * Ay, b2 = Bx * Bx + By * By;
    if (a2 >= b2) {
      const int k = ((want - det) * 256) / (a2 > 64 ? a2 : 64);
      Bx += (k * -Ay) >> 8;
      By += (k * Ax) >> 8;
    } else {
      const int k = ((want - det) * 256) / (b2 > 64 ? b2 : 64);
      Ax += (k * By) >> 8;
      Ay += (k * -Bx) >> 8;
    }
    det = Ax * By - Bx * Ay;
    if (det < DMIN && det > -DMIN) det = det < 0 ? -DMIN : DMIN;
  }
  const int cxa = (By * 65536) / det, cya = (-Bx * 65536) / det;
  const int cxb = (-Ay * 65536) / det, cyb = (Ax * 65536) / det;
  // the box the wing's table covers
  const int aL = aLo - ac, aH = aHi - ac, bL = bLo - bc, bH = bHi - bc;
  int mnx = 0x7fffffff, mxx = -0x7fffffff, mny = 0x7fffffff, mxy = -0x7fffffff;
  for (int k = 0; k < 4; k++) {
    const int ca = k & 1 ? aH : aL, cb = k & 2 ? bH : bL;
    const int px = gSx + ca * Ax + cb * Bx, py = gSy + ca * Ay + cb * By;
    if (px < mnx) mnx = px;
    if (px > mxx) mxx = px;
    if (py < mny) mny = py;
    if (py > mxy) mxy = py;
  }
  int x0 = (mnx >> 8) - 1, x1 = (mxx >> 8) + 1, y0 = (mny >> 8) - 1, y1 = (mxy >> 8) + 1;
  x0 = x0 < 0 ? 0 : x0;
  y0 = y0 < 0 ? 0 : y0;
  x1 = x1 > FRAME_W - 1 ? FRAME_W - 1 : x1;
  y1 = y1 > FRAME_H - 1 ? FRAME_H - 1 : y1;
  if (x0 > x1 || y0 > y1) return;
  const int a00 = (ac << 8) + ((cxa * (128 - gSx) + cya * (128 - gSy)) >> 8);
  const int b00 = (bc << 8) + ((cxb * (128 - gSx) + cyb * (128 - gSy)) >> 8);
  const int gkk = gGk, grow = gGrow, op = gOp, br = gBr, lay = gLay;
  const int dcut = -grow - (32768 / gkk) - 1;
  const int sgk = gSgk, sgrow = gSgrow;
  const int pbase = lay * 256 * 3;
  const int sr0 = SPAL[lay * 6], sg0 = SPAL[lay * 6 + 1], sb0 = SPAL[lay * 6 + 2];
  const int sr1 = SPAL[lay * 6 + 3], sg1 = SPAL[lay * 6 + 4], sb1 = SPAL[lay * 6 + 5];
  for (int y = y0; y <= y1; y++) {
    int a = a00 + x0 * cxa + y * cya;
    int b = b00 + x0 * cxb + y * cyb;
    int o = (y * FRAME_W + x0) * 3;
    for (int x = x0; x <= x1; x++, a += cxa, b += cxb, o += 3) {
      const int ia = a >> 8, ib = b >> 8;
      if (ia < 0 || ia >= TA || ib < 0 || ib >= TB) continue;
      const int idx = ib * TA + ia;
      const int d = TD[idx];
      if (d > dcut) {
        int al = 128 + (((d + grow) * gkk) >> 8);
        if (al > 255) al = 255;
        al = (al * op) >> 8;
        if (al > 0) {
          const int pm = pbase + TM[idx] * 3;
          const int r = (PAL[pm] * br) >> 8, g = (PAL[pm + 1] * br) >> 8, bl = (PAL[pm + 2] * br) >> 8;
          FB[o] = (uint8_t)(FB[o] + (((r - FB[o]) * al) >> 8));
          FB[o + 1] = (uint8_t)(FB[o + 1] + (((g - FB[o + 1]) * al) >> 8));
          FB[o + 2] = (uint8_t)(FB[o + 2] + (((bl - FB[o + 2]) * al) >> 8));
        }
      }
      if (seed) {
        const int s = TS[idx];
        int al = 128 + (((s + sgrow) * sgk) >> 8);
        if (al > 0) {
          if (al > 255) al = 255;
          int hi = s * 14;
          hi = hi < 0 ? 0 : hi > 255 ? 255 : hi;
          const int r = ((sr0 + (((sr1 - sr0) * hi) >> 8)) * br) >> 8;
          const int g = ((sg0 + (((sg1 - sg0) * hi) >> 8)) * br) >> 8;
          const int bl = ((sb0 + (((sb1 - sb0) * hi) >> 8)) * br) >> 8;
          FB[o] = (uint8_t)(FB[o] + (((r - FB[o]) * al) >> 8));
          FB[o + 1] = (uint8_t)(FB[o + 1] + (((g - FB[o + 1]) * al) >> 8));
          FB[o + 2] = (uint8_t)(FB[o + 2] + (((bl - FB[o + 2]) * al) >> 8));
        }
      }
    }
  }
}

// a soft disc of light into the light plane: centre (Q8 LED), radii (LED x 16), strength (Q8)
void disc(int cx, int cy, int rx, int ry, int amp) {
  ry = ry < 16 ? 16 : ry;
  const int ix = (1 << 24) / (rx * rx), iy = (1 << 24) / (ry * ry);
  const int cxq = cx >> 4, cyq = cy >> 4;
  const int rlx = (rx >> 4) + 2, rly = (ry >> 4) + 2;
  int x0 = (cxq >> 4) - rlx, x1 = (cxq >> 4) + rlx, y0 = (cyq >> 4) - rly, y1 = (cyq >> 4) + rly;
  x0 = x0 < 0 ? 0 : x0;
  y0 = y0 < 0 ? 0 : y0;
  x1 = x1 > FRAME_W - 1 ? FRAME_W - 1 : x1;
  y1 = y1 > FRAME_H - 1 ? FRAME_H - 1 : y1;
  for (int x = x0; x <= x1; x++) {
    const int dx = (x << 4) + 8 - cxq;
    DXK[x] = (dx * dx * ix) >> 16;
  }
  for (int y = y0; y <= y1; y++) {
    const int dy = (y << 4) + 8 - cyq;
    const int ky = (dy * dy * iy) >> 16;
    if (ky >= 256) continue;
    // only the LEDs the circle can reach at this height, with a LED to spare
    const int hq = (rx * SQ[256 - ky]) >> 8;
    int xa = (cxq - hq - 24) >> 4, xb = (cxq + hq + 8) >> 4;
    xa = xa < x0 ? x0 : xa;
    xb = xb > x1 ? x1 : xb;
    int o = y * FRAME_W + xa;
    for (int x = xa; x <= xb; x++, o++) {
      const int kk = DXK[x] + ky;
      if (kk >= 256) continue;
      const int v = LD[o] + ((BK[kk] * amp) >> 8);
      LD[o] = (uint8_t)(v > 255 ? 255 : v);
    }
  }
}

// the soft edge of a shaft: cells xs..xe of a row, o the index of the first
void ramp(int o, int xs, int xe, int cxq, int lim, int ek, int gm) {
  for (int x = xs; x <= xe; x++, o++) {
    int dx = (x << 5) + 16 - cxq;
    dx = dx < 0 ? -dx : dx;
    const int e = lim - dx;
    if (e <= 0) continue;
    int a = (e * ek) >> 8;
    a = a > 256 ? 256 : a;
    const int v = LUB[o] + ((a * gm) >> 8);
    LUB[o] = (uint8_t)(v > 255 ? 255 : v);
  }
}

// a shaft of light from a gap above the panel: a wedge opening downwards as wide as the cone angle says, the same light spread thinner as it widens.
// They are summed in a plane of half the rows and columns; past the soft edge a cell just takes the strength.
void beam(int cx, int r, int amp) {
  const int half = beta >> 1;
  const int tq = (SIN[half & 1023] * 256) / SIN[(half + 256) & 1023];
  const int cxq = cx >> 4;
  const int hw0 = (r >> 2) + 48;
  for (int y2 = 0; y2 < FRAME_H >> 1; y2++) {
    const int dy = (y2 << 5) + 16;
    const int hw = hw0 + ((dy * tq * 3) >> 9);
    const int fade = 236 - ((dy * 9) >> 7);
    const int gm = (((2 * hw0 * fade) / (hw0 + hw)) * amp) >> 8;
    if (gm == 0) continue;
    const int edge = 48 + (hw >> 2);
    const int ek = 65536 / edge;
    const int lim = hw + edge;
    int x0 = (cxq - lim) >> 5, x1 = (cxq + lim) >> 5;
    x0 = x0 < 0 ? 0 : x0;
    x1 = x1 > (FRAME_W >> 1) - 1 ? (FRAME_W >> 1) - 1 : x1;
    if (x0 > x1) continue;
    if (x0 < LX0[y2]) LX0[y2] = x0;
    if (x1 > LX1[y2]) LX1[y2] = x1;
    const int o0 = y2 * (FRAME_W >> 1);
    // within pm of the middle the edge's ramp has reached 256
    const int pm = hw - ((edge * edge) >> 15) - 2;
    int pl = x1 + 1, pr = x1;
    if (pm >= 0) {
      pl = (cxq - 16 - pm + 31) >> 5;
      pr = (cxq - 16 + pm) >> 5;
      pl = pl < x0 ? x0 : pl > x1 + 1 ? x1 + 1 : pl;
      pr = pr > x1 ? x1 : pr < pl - 1 ? pl - 1 : pr;
    }
    ramp(o0 + x0, x0, pl - 1, cxq, lim, ek, gm);
    for (int x = pl, o = o0 + pl; x <= pr; x++, o++) {
      const int v = LUB[o] + gm;
      LUB[o] = (uint8_t)(v > 255 ? 255 : v);
    }
    ramp(o0 + pr + 1, pr + 1, x1, cxq, lim, ek, gm);
  }
}

// the gaps in the canopy: discs and shafts of light, summed into their planes
void light() {
  // the wind in the leaves: all the gaps slide together, the more the harder it blows
  const int sw = (((SIN[(int)(((clk * 810u) >> 22) + 800u) & 1023] * 7 + SIN[(int)(((clk * 1385u) >> 22) + 300u) & 1023] * 3) / 10) * (gk >> 1)) >> 14;
  // a heavier shower shakes more gaps open
  const int nb = 32 + (((count - 6) * 5) / 24);
  const int ns = 4 + (((count - 6) * 4) / 24);
  // and opens them wider
  const int rs = 232 + (((count - 6) * 88) / 24);
  memset(LD, 0, FRAME_W * FRAME_H);
  memset(LUB, 0, sizeof(LUB));
  for (int i = 0; i < FRAME_H >> 1; i++) {
    LX0[i] = 999;
    LX1[i] = -1;
  }
  for (int k = 0; k < nb; k++) {
    const int sx = SIN[(clk * (uint32_t)BF1[k] + BP1[k]) >> 22];
    const int sy = SIN[(clk * (uint32_t)BF2[k] + BP2[k]) >> 22];
    const int cx = BX[k] + ((sx * BWX[k]) >> 14) + ((sw * BS[k]) >> 8);
    const int cy = BY[k] + ((sy * BWY[k]) >> 14);
    const int pulse = 200 + (SIN[(clk * (uint32_t)BF3[k] + BP3[k]) >> 22] >> BPS[k]);
    const int amp = (BA[k] * pulse) >> 8;
    const int rad = (BR[k] * rs) >> 8;
    disc(cx, cy, rad, rad, amp);
    if (k < ns) beam(cx - (((sx * BWX[k]) >> 14) >> 1), rad, (amp * 14) / (ns + 2));
  }
}

// the frame: the gradient and its swells, with the light of the planes laid over it, a row pair at a time
void sky() {
  const uint32_t p1 = (clk * 57u) >> 22, p2 = (clk * 91u) >> 22;
  const uint32_t p3 = (clk * 131u) >> 22, p4 = (clk * 73u) >> 22;
  for (int y = 0; y < FRAME_H; y++) {
    const int t = y * 2;
    const int sw = ((SIN[(y * 7 + (int)p1) & 1023] + SIN[(y * 3 + (int)p2) & 1023]) * 12) >> 15;
    ROW[y * 3] = 96 + (((56 - 96) * t) >> 8) + sw;
    ROW[y * 3 + 1] = 132 + (((92 - 132) * t) >> 8) + sw;
    ROW[y * 3 + 2] = 38 + (((34 - 38) * t) >> 8) + (sw >> 1);
  }
  for (int x = 0; x < FRAME_W; x++) HM[x] = ((SIN[(x * 13 + (int)p3) & 1023] + SIN[(x * 5 + (int)p4) & 1023]) * 9) >> 15;
  const int WH = FRAME_W >> 1;
  for (int y2 = 0; y2 < FRAME_H >> 1; y2++) {
    // the shafts at this row pair, slid half a cell sideways between the two columns of a cell
    for (int x = 0; x < FRAME_W; x++) SR[x] = 0;
    const int lo = LX0[y2], hi = LX1[y2];
    if (lo <= hi) {
      const int l0 = y2 * WH;
      int xa = lo * 2 - 1, xb = hi * 2 + 2;
      xa = xa < 0 ? 0 : xa;
      xb = xb > FRAME_W - 1 ? FRAME_W - 1 : xb;
      for (int x = xa; x <= xb; x++) {
        const int c = x >> 1;
        int n = (x & 1) ? c + 1 : c - 1;
        n = n < 0 ? 0 : n > WH - 1 ? WH - 1 : n;
        SR[x] = (3 * LUB[l0 + c] + LUB[l0 + n]) >> 2;
      }
    }
    for (int yy = 0; yy < 2; yy++) {
      const int y = y2 * 2 + yy;
      const int r = ROW[y * 3], g = ROW[y * 3 + 1], b = ROW[y * 3 + 2];
      int o = y * FRAME_W * 3, l = y * FRAME_W;
      for (int x = 0; x < FRAME_W; x++, o += 3, l++) {
        int a = LD[l] + SR[x];
        a = a > 255 ? 255 : a;
        const int m = HM[x];
        int v = r + m + ((255 * a) >> 8);
        FB[o] = (uint8_t)(v > 255 ? 255 : v);
        v = g + m + ((236 * a) >> 8);
        FB[o + 1] = (uint8_t)(v > 255 ? 255 : v);
        FB[o + 2] = (uint8_t)(b + m + ((150 * a) >> 8));
      }
    }
  }
}

// one sample of one wing
void sample(int lay, int cs0, int sxq, int syq, int p, int b, int a, int lz, int lx, int n, int last) {
  frameVec(p, b, a, lz, lx);
  const int per = 256 + ((vsd * 52) >> 14);
  const int cs = (cs0 * per) >> 8;
  gAx = (cs * vsx) >> 14;
  gAy = (cs * vsy) >> 14;
  gBx = (cs * vcx) >> 14;
  gBy = (cs * vcy) >> 14;
  gSx = sxq;
  gSy = syq;
  const int front = 232 + ((vsd * 24) >> 14);
  int br = (((L_BR[lay] * (216 + ((vglow * 40) >> 8))) >> 8) * front) >> 8;
  if (vunder) br = (br * 232) >> 8;
  gBr = br;
  gOp = (L_OP[lay] * WKN[n]) >> 8;
  gLay = lay;
  gGk = (cs * 512) / L_EDGE[lay];
  gGrow = (L_GROW[lay] * 128) / cs;
  gSgk = gGk;
  gSgrow = (L_SGROW[lay] * 128) / cs;
  render(last);
}

void drawFruit(int i) {
  const int lay = LAYER_OF[i % 9];
  const int cs0 = (((T_CS[type] * L_CS[lay]) >> 8) * SZ[i]) >> 8;
  // the sway of the fall, a pure function of the clock
  const int wph = (int)((clk * (uint32_t)WF[i] + WP[i]) >> 22);
  int sxq = X[i];
  const int syq = Y[i];
  const int ge = gEnv < 0 ? -gEnv : gEnv;
  const int wa = 10 + (((gk >> 6) * (96 + (ge >> 7))) >> 8);
  const int mu = (SIN[wph] * wa) >> 14;
  const int lz = -((VX[i] * 7) >> 9);
  const int phq = (int)(PHA[i] >> 22);
  if (type == 3) {
    // an elm wafer flutters: it tilts to one side and the other and swings the opposite way
    const int amp = 104 + ((beta * 120) >> 8);
    const int tau = (SIN[phq] * amp) >> 14;
    const int psi = (int)((clk * 700u + WP[i]) >> 22);
    sxq += (SIN[(phq + 256) & 1023] * (L_CS[lay] * 5)) >> 14;
    sample(lay, cs0, sxq, syq, psi, tau, 0, lz, mu, 1, 1);
    return;
  }
  sxq += (SIN[(wph + 256) & 1023] * (L_CS[lay] * 3)) >> 15;
  const int rate = (((L_SPIN[lay] * T_SPIN[type]) >> 8) * SP[i]) >> 8;
  const int delta = (int)(((uint32_t)us * (uint32_t)rate) >> 22);
  int n = 1 + (delta >> 5);
  n = n > 4 ? 4 : n;
  const int pitch = T_PITCH[type];
  if (type == 2) {
    // two wings, the nearer one drawn last
    frameVec(phq, beta, pitch, lz, mu);
    const int first = vsd >= 0 ? 512 : 0;
    for (int w = 0; w < 2; w++) {
      const int off = w == 0 ? first : first ^ 512;
      for (int k = 0; k < n; k++) {
        const int p = phq - (n > 1 ? (delta * (n - 1 - k)) / (n - 1) : 0) + off;
        sample(lay, cs0, sxq, syq, p, beta, pitch, lz, mu, n, k == n - 1 ? 1 : 0);
      }
    }
    return;
  }
  for (int k = 0; k < n; k++) {
    const int p = phq - (n > 1 ? (delta * (n - 1 - k)) / (n - 1) : 0);
    sample(lay, cs0, sxq, syq, p, beta, pitch, lz, mu, n, k == n - 1 ? 1 : 0);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!FB || !LD || !ready) {
    PFCanvas::present();
    return;
  }
  light();
  sky();
  // far to near, a layer then its size, slot order for ties
  int m = 0;
  for (int i = 0; i < NF; i++) {
    if (!ALIVE[i]) continue;
    const int key = LAYER_OF[i % 9] * 1024 + SZ[i];
    int j = m;
    while (j > 0) {
      const int o = order[j - 1];
      if (LAYER_OF[o % 9] * 1024 + SZ[o] <= key) break;
      order[j] = (uint8_t)o;
      j--;
    }
    order[j] = (uint8_t)i;
    m++;
  }
  for (int k = 0; k < m; k++) drawFruit(order[k]);
  int o = 0;
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++, o += 3) PFCanvas::setPixel(x, y, FB[o], FB[o + 1], FB[o + 2]);
  PFCanvas::present();
}
}  // namespace SamaraFall
