// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Cane Pull
// Author:  patternflow-lab
// Lineage: original, pattern round 507; the reduce, cut and bundle loop of hard-candy and glass cane work, drawn as a cross-section that looks itself up again one level down
// Twin:    incoming/pattern-study/patterns/cane-pull.js (the JavaScript is the source of truth)
//
// The device's copy of Cane Pull, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A LED's radius and angle from the middle of the cane come from one
// table, RA, made in setup(): 64 columns by 2545 rows a sixteenth of a LED
// apart, so the cane slides up and down the panel by as much as sixteen LED
// with no root or arctangent in the frame. Only the top level is worked out
// for each LED: the soft sugar, the three bands of the sheet and which length
// the angle falls in. Inside a length the LED reads one texel of a picture of
// the level below, 128 texels across with mips of 64, 32 and 16, and that
// picture's own lengths were read from the picture before it. Two pictures
// are kept, the one on show and the next, which is baked two rows a frame
// from the moment the cane is half pulled and started again if a knob that
// shapes it moves. RA and the two pictures are 806 KB from PFMem::alloc in
// setup(). Nothing is allocated after it, no libm call runs, and the statics
// come to about 27 KB. A frame is about 5 ms on the board at the opening and
// under 7 ms at every knob setting the study measures. The clocks are 32-bit
// integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace CanePull {
const char* NAME = "Cane Pull";
const char* const KNOB_LABELS[4] = {"Pinch", "Pieces", "Twist", "Skin"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int DM = 8;
constexpr int NT[5] = {4, 5, 6, 8, 10};
constexpr int MT[5] = {4096, 4096, 4014, 2488, 1795};
constexpr int LC0 = 373584;
constexpr int LCR = 35880;
constexpr int VZ = 14;
constexpr int EXP2[65] = {65536, 66250, 66971, 67700, 68438, 69183, 69936, 70698, 71468, 72246, 73032, 73828, 74632, 75444, 76266, 77096, 77936, 78785, 79642, 80510, 81386, 82273, 83169, 84074, 84990, 85915, 86851, 87796, 88752, 89719, 90696, 91684, 92682, 93691, 94711, 95743, 96785, 97839, 98905, 99982, 101070, 102171, 103283, 104408, 105545, 106694, 107856, 109031, 110218, 111418, 112631, 113858, 115098, 116351, 117618, 118899, 120194, 121502, 122825, 124163, 125515, 126882, 128263, 129660, 131072};
constexpr int LOG2[65] = {0, 1466, 2909, 4331, 5732, 7112, 8473, 9814, 11136, 12440, 13727, 14996, 16248, 17484, 18704, 19909, 21098, 22272, 23433, 24579, 25711, 26830, 27936, 29029, 30109, 31178, 32234, 33279, 34312, 35334, 36346, 37346, 38336, 39316, 40286, 41246, 42196, 43137, 44068, 44990, 45904, 46809, 47705, 48593, 49472, 50344, 51207, 52063, 52911, 53751, 54584, 55410, 56229, 57040, 57845, 58643, 59434, 60219, 60997, 61769, 62534, 63294, 64047, 64794, 65536};
constexpr int CAT[16] = {8192, 4836, 2555, 1297, 651, 326, 163, 81, 41, 20, 10, 5, 3, 1, 1, 0};
constexpr int BOARD = 0x0d0c10;
constexpr int MR[4] = {64, 32, 16, 8};
constexpr int MO[4] = {0, 16384, 20480, 21504};
constexpr int TN = 21760;
constexpr int BR = 2;
constexpr int KR = 1272;
constexpr int P1 = 67000;
constexpr int P2 = 41000;
constexpr int PAL[12] = {0xeee6d8, 0xc42838, 0x46b48c, 0xecc846, 0xe87028, 0x7846a8,
                         0x4078c8, 0xe678a0, 0x281e24, 0xbe7832, 0x96be3c, 0x2896a0};
constexpr int NTH = 8;
constexpr int THEMES[NTH][2] = {{1, 2}, {4, 3}, {5, 7}, {6, 11}, {9, 1}, {7, 10}, {11, 3}, {8, 1}};

float pinch = 0.0f, pieces = 2.0f, twist = 0.0f, skin = 0.06f;  // where the Lab opens them

static int16_t ATAN[1025];
static int16_t SQ[1024];
static int32_t RCP[1025];
static int32_t CJT[110];
static int32_t CS[4096];
static bool built = false;
static int32_t* RA = nullptr;
static int32_t* TEX[2] = {nullptr, nullptr};
static int cur = 0;
static int rlo = 0, rhi = 0;

static uint32_t rs = 1;
static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static bool first = true;
static uint32_t tr = 0, tms = 0;
static int k1s = 0, k3s = 0, k4s = 0, ni = 2;
static int tp = 0, nl = 0, z = 0, z0 = 0, lc = 0, uu = 0, lt = 0, s8 = 0, theme = 0, par = 0;
static int d1 = 0, d2 = 0, oy = 0;
static int bk = -1, bs1 = 0, bs2 = 0, bs3 = 0, bs4 = 0;
static int Ln[DM], Lm[DM], Lim[DM], Lrr[DM], Lop[DM], LT[DM], Lit[DM], Lpe[DM], Ltw[DM], Lr0[DM];
static int Lb1[DM], Lb2[DM], Lfill[DM], Lc1[DM], Lc2[DM], Lc3[DM], Lcav[DM], Lpm[DM], Lpc[DM];
static int doff[10];
static int fr = 0, wa = 0, ws = 0;

// sine in Q14, 4096 steps a turn, from Bhaskara's rational approximation in integers
static int sinq(int k) {
  const int i = k & 2047;
  const int v = i * (2048 - i);
  const int q = (int)(((int64_t)v * 262144) / (20971520 - 4 * v));
  return k < 2048 ? q : -q;
}

static void buildTables() {
  for (int k = 0; k < 4096; k++) CS[k] = (int32_t)(((uint32_t)(uint16_t)sinq((k + 1024) & 4095) << 16) | (uint16_t)sinq(k));
  for (int t = 0; t <= 1024; t++) {
    int x = 1 << 20;
    int y = t << 10;
    int zz = 0;
    for (int i = 0; i < 16; i++) {
      const int xs = x >> i;
      const int ys = y >> i;
      if (y > 0) {
        x += ys;
        y -= xs;
        zz += CAT[i];
      } else {
        x -= ys;
        y += xs;
        zz -= CAT[i];
      }
    }
    ATAN[t] = (int16_t)zz;
  }
  for (int i = 0; i < 256; i++) SQ[i] = 0;
  for (int i = 256; i < 1024; i++) {
    const int v = i * 4096;
    int s = 0;
    for (int b = 1 << 15; b > 0; b >>= 1)
      if ((int64_t)(s + b) * (s + b) <= v) s += b;
    SQ[i] = (int16_t)s;
  }
  RCP[0] = 0;
  for (int i = 1; i <= 1024; i++) RCP[i] = 1048576 / i;
  for (int k = 0; k < 110; k++) CJT[k] = 0;
  for (int n = 1; n <= 10; n++)
    for (int j = 0; j < n; j++) CJT[n * 10 + j] = (j * 65536) / n;
}

static inline int atan2q(int y, int x) {
  const int ax = x < 0 ? -x : x;
  const int ay = y < 0 ? -y : y;
  if (ax == 0 && ay == 0) return 0;
  int a;
  if (ay > ax) a = 16384 - ATAN[(ax << 10) / ay];
  else a = ATAN[(ay << 10) / ax];
  if (x < 0) a = 32768 - a;
  if (y < 0) a = 65536 - a;
  return a & 65535;
}

static inline int isq(int v) {
  if (v <= 0) return 0;
  const int bl = 32 - __builtin_clz((unsigned)v);
  const int k = (bl - 21) >> 1;
  const int n = k >= 0 ? v >> (2 * k) : v << (-2 * k);
  const int s = SQ[n >> 12];
  return k >= 0 ? s << k : s >> -k;
}

static int lg2(int v) {
  const int bl = 31 - __builtin_clz((unsigned)v);
  const int n = bl >= 16 ? v >> (bl - 16) : v << (16 - bl);
  const int f = n - 65536;
  const int i = f >> 10;
  const int frc = f & 1023;
  const int l = LOG2[i] + (((LOG2[i + 1] - LOG2[i]) * frc) >> 10);
  return ((bl - 12) << 16) + l;
}

static int ex2(int zv) {
  const int e = zv >> 16;
  const int f = zv & 65535;
  const int i = f >> 10;
  const int frc = f & 1023;
  const int m = EXP2[i] + (((EXP2[i + 1] - EXP2[i]) * frc) >> 10);
  return e >= 8 ? m << (e - 8) : m >> (8 - e);
}

static inline int ss(int t) {
  if (t <= 0) return 0;
  if (t >= 4096) return 4096;
  return (((t * t) >> 12) * (12288 - 2 * t)) >> 12;
}

static inline int mix(int a, int b, int w) {
  if (w <= 0) return a;
  if (w >= 256) return b;
  const int ar = (a >> 16) & 255;
  const int ag = (a >> 8) & 255;
  const int ab = a & 255;
  const int r = ar + (((((b >> 16) & 255) - ar) * w) >> 8);
  const int g = ag + (((((b >> 8) & 255) - ag) * w) >> 8);
  const int bl = ab + ((((b & 255) - ab) * w) >> 8);
  return (r << 16) | (g << 8) | bl;
}

static void shape(int i, int k1, int nix, int k3, int k4) {
  const int n = NT[nix];
  Ln[i] = n;
  int m = MT[nix];
  if (k1 < 0) m = (m * (4096 + ((k1 * 1229) >> 12))) >> 12;
  Lm[i] = m;
  Lim[i] = 16777216 / m;
  Lpe[i] = k1 > 0 ? k1 : 0;
  Lrr[i] = 4096 + MT[nix];
  const int op = 4096 + 2 * MT[nix];
  Lop[i] = op;
  Ltw[i] = (k3 * 9830) >> 12;
  const int sk = k4 > -4096 ? ((k4 + 4096) * 450) >> 12 : 0;
  const int T = op + ((op * sk) >> 12);
  LT[i] = T;
  Lit[i] = 16777216 / T;
  Lb1[i] = op + (((T - op) * 901) >> 12);
  Lb2[i] = op + (((T - op) * 3195) >> 12);
}

static void make(int i, int child) {
  if (rnd() % 3u == 0u) theme = (int)(rnd() % (uint32_t)NTH);
  const int o = (int)(rnd() & 1u);
  const int A = PAL[THEMES[theme][o]];
  const int B = PAL[THEMES[theme][o ^ 1]];
  par ^= 1;
  int f = par ? A : PAL[0];
  if (child >= 0 && f == Lc3[child]) f = par ? B : PAL[3];
  Lfill[i] = f;
  Lc2[i] = par ? PAL[0] : A;
  Lc1[i] = B;
  Lc3[i] = par ? A : PAL[0];
  Lr0[i] = (int)(rnd() & 65535u);
  Lcav[i] = B;
  int pm = 0;
  for (int j = 1; j < 10; j++)
    if (rnd() % 3u == 0u) pm |= 1 << j;
  Lpm[i] = pm;
  Lpc[i] = mix(BOARD, B, 110);
}

void setup() {
  if (!built) {
    buildTables();
    built = true;
  }
  first = true;
  tr = 0;
  tms = 0;
  k1s = k3s = k4s = 0;
  ni = 2;
  tp = nl = z = uu = lt = s8 = 0;
  par = 0;
  fr = wa = ws = 0;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  theme = (int)(rnd() % (uint32_t)NTH);
  if (!RA) {
    RA = (int32_t*)PFMem::alloc(FRAME_W * (2 * KR + 1) * sizeof(int32_t));
    TEX[0] = (int32_t*)PFMem::alloc(TN * sizeof(int32_t));
    TEX[1] = (int32_t*)PFMem::alloc(TN * sizeof(int32_t));
  }
  cur = 0;
  bk = -1;
  bs1 = bs2 = bs3 = bs4 = 0;
  if (!RA || !TEX[0] || !TEX[1]) return;
  for (int k = 0; k <= 2 * KR; k++)
    for (int x = 0; x < FRAME_W; x++) {
      const int dx = (2 * x - 63) * 128;
      const int dy = (k - KR) * 16;
      RA[k * FRAME_W + x] = (isq(dx * dx + dy * dy) << 16) | atan2q(dy, dx);
    }
  d1 = (int)(rnd() % (uint32_t)P1);
  d2 = (int)(rnd() % (uint32_t)P2);
}

static bool ready() { return RA && TEX[0] && TEX[1]; }
static void bake(int i, const int32_t* src, int32_t* dst);
static void bakeRows(int i, const int32_t* src, int32_t* dst, int y0, int y1);
static void bakeMips(int32_t* dst);

static void making() {
  const int i = tp;
  const int n = Ln[i];
  const int u = uu;
  for (int j = 0; j < n; j++) {
    const int s0 = 300 + (j * 1700) / n;
    const int d = ss(((u - s0) * 4096) / 900);
    const int e = 4096 - d;
    doff[j] = (((e * e) >> 12) * 12288) >> 12;
    if (d == 0) doff[j] = 49152;
  }
  const int op = Lop[i];
  fr = 4096 + (((op - 4096) * ss(((u - 2200) * 4096) / 700)) >> 12);
  if (u < 2200) fr = 0;
  wa = ss(((u - 2900) * 4096) / 1000) * 16;
}

static void advance(float dt) {
  const float k1 = pinch < -1.0f ? -1.0f : pinch > 1.0f ? 1.0f : pinch;
  const float k2 = pieces < 0.0f ? 0.0f : pieces > 4.0f ? 4.0f : pieces;
  const float k3 = twist < -1.0f ? -1.0f : twist > 1.0f ? 1.0f : twist;
  const float k4 = skin < -1.0f ? -1.0f : skin > 1.0f ? 1.0f : skin;
  const int t1 = PFMath::ifloor(k1 * 4096.0f);
  const int n2 = PFMath::ifloor(k2 + 0.5f);
  const int t3 = PFMath::ifloor(k3 * 4096.0f);
  const int t4 = PFMath::ifloor(k4 * 4096.0f);
  tr += (uint32_t)(dt * 1000000.0f + 0.5f);
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
  const int ms = (int)msu;
  if (first) {
    first = false;
    k1s = t1;
    k3s = t3;
    k4s = t4;
    ni = n2;
    make(0, -1);
    shape(0, t1, n2, t3, t4);
    for (int i = 1; i < 5; i++) {
      make(i, i - 1);
      shape(i, t1, n2, t3, t4);
    }
    tp = 4;
    nl = 5;
    bake(0, nullptr, TEX[0]);
    for (int i = 1; i < 4; i++) bake(i, TEX[(i - 1) & 1], TEX[i & 1]);
    cur = 1;
    lt = lg2(LT[4]);
    z0 = LC0 + (int)(rnd() % (uint32_t)LCR);
    lc = LC0 + (int)(rnd() % (uint32_t)LCR);
    z = z0 - (((z0 - lc + lt) * 1500) >> 12);
    ws = (int)(rnd() & 65535u);
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
    ni = n2;
  }
  shape(tp, k1s, ni, k3s, k4s);
  lt = lg2(LT[tp]);
  z -= (VZ * ms * (2458 + ((3277 * uu) >> 12))) >> 12;
  int u = ((z0 - z) * 4096) / (z0 - lc + lt);
  const int D = 2 * MR[0];
  const bool same = bk >= 0 && bs1 == k1s && bs2 == ni && bs3 == k3s && bs4 == k4s;
  if (u >= 2048 && !same) {
    bk = 0;
    bs1 = k1s;
    bs2 = ni;
    bs3 = k3s;
    bs4 = k4s;
  }
  if (u >= 4096) {
    if (bk < D) {
      bakeRows(tp, TEX[cur], TEX[cur ^ 1], bk, D);
      bakeMips(TEX[cur ^ 1]);
    }
    bk = -1;
    cur ^= 1;
    z += lt;
    const int nt = (tp + 1) % DM;
    const int old = tp;
    tp = nt;
    if (nl < DM) nl++;
    make(nt, old);
    shape(nt, k1s, ni, k3s, k4s);
    lt = lg2(LT[nt]);
    ws = (int)(rnd() & 65535u);
    z0 = z;
    lc = LC0 + (int)(rnd() % (uint32_t)LCR);
    u = 0;
  } else if (u >= 2048 && bk < D) {
    const int y1 = bk + BR < D ? bk + BR : D;
    bakeRows(tp, TEX[cur], TEX[cur ^ 1], bk, y1);
    bk = y1;
    if (y1 == D) bakeMips(TEX[cur ^ 1]);
  }
  uu = u < 0 ? 0 : u;
  making();
  s8 = ex2(z);
  d1 = (d1 + ms) % P1;
  d2 = (d2 + ms) % P2;
  oy = (160 * (int16_t)(CS[(d1 * 4096) / P1] & 65535) + 96 * (int16_t)(CS[(d2 * 4096) / P2] & 65535)) >> 14;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &pinch, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &pieces, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &twist, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &skin, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  advance(dt);
}

static inline int look(const int32_t* tex, int cs, int qx, int qy, bool soft) {
  const int k = soft ? (cs >= 11585 ? 0 : cs >= 5793 ? 1 : cs >= 2896 ? 2 : 3) : cs >= 8192 ? 0 : cs >= 4096 ? 1 : cs >= 2048 ? 2 : 3;
  const int R = MR[k];
  const int e = 2 * R - 1;
  int tx = ((qx + 4096) * R) >> 12;
  int ty = ((qy + 4096) * R) >> 12;
  tx = tx < 0 ? 0 : tx > e ? e : tx;
  ty = ty < 0 ? 0 : ty > e ? e : ty;
  return tex[MO[k] + ty * 2 * R + tx];
}

static void ring(int i, bool top, int s) {
  const int ma = (512 << 12) / s;
  int dm = 0;
  if (top)
    for (int j = 0; j < Ln[i]; j++)
      if (doff[j] < 49152 && doff[j] > dm) dm = doff[j];
  rlo = Lrr[i] - Lm[i] - ma;
  rhi = Lrr[i] + dm + (Lpe[i] > 0 ? 2 : 1) * Lm[i] + 2 * ma;
}

static int base(int i, bool top, int r, int th, int s) {
  const int fill = Lfill[i];
  const int op = Lop[i];
  if (r < op) {
    if (!top || fr >= op) return fill;
    if (fr <= 0) return BOARD;
    const int d = ((fr - r) * s) >> 12;
    return d >= 128 ? fill : d <= -128 ? BOARD : mix(BOARD, fill, 128 + d);
  }
  int c;
  if (r < Lb1[i]) c = Lc1[i];
  else if (r < Lb2[i]) c = Lc2[i];
  else c = Lc3[i];
  const int d1 = ((r - Lb1[i]) * s) >> 12;
  if (d1 > -128 && d1 < 128) c = mix(Lc1[i], Lc2[i], 128 + d1);
  const int d2 = ((r - Lb2[i]) * s) >> 12;
  if (d2 > -128 && d2 < 128) c = mix(Lc2[i], Lc3[i], 128 + d2);
  const int d0 = ((r - op) * s) >> 12;
  if (d0 < 128) c = mix(fill, c, 128 + d0);
  if (top) {
    const int de = ((LT[i] - r) * s) >> 12;
    if (de < 128) c = mix(BOARD, c, 128 + de);
    if (wa < 65536) {
      const int a = (th - ws) & 65535;
      const int lead = ((((((wa - a) * r) >> 16) * s) >> 12) * 201) >> 5;
      c = lead <= -128 ? BOARD : lead >= 128 ? c : mix(BOARD, c, 128 + lead);
    }
  }
  return c;
}

static inline int shade(int i, bool top, int r, int th, int x, int y, int s, const int32_t* tex) {
  const int dc = ((4096 - r) * s) >> 12;
  if (dc >= 128) return tex ? look(tex, s, x, y, !top) : Lcav[i];
  if (dc > -128) return mix(base(i, top, r, th, s), tex ? look(tex, s, x, y, !top) : Lcav[i], 128 + dc);
  if (r < rlo || r > rhi) return base(i, top, r, th, s);
  const int n = Ln[i];
  const int t2 = (th - ((Ltw[i] * (r - 4096)) >> 12)) & 65535;
  const int a0 = (t2 - Lr0[i]) & 65535;
  int j = (a0 * n + 32768) >> 16;
  if (j >= n) j -= n;
  const int dl = ((a0 - CJT[n * 10 + j] + 32768) & 65535) - 32768;
  const int da = dl & 65535;
  const int rr = top ? Lrr[i] + doff[j] : Lrr[i];
  const int cs = CS[da >> 4];
  const int u = ((r * (cs >> 16)) >> 14) - rr;
  const int im = Lim[i];
  const int qu = (u * im) >> 12;
  if (qu > 8192 || qu < -8192) return base(i, top, r, th, s);
  const int v = (r * (int16_t)(cs & 65535)) >> 14;
  int qv = (v * im) >> 12;
  const int pe = Lpe[i];
  if (pe > 0) {
    int w = 4096 + ((pe * (((2355 * qu) >> 12) - 717)) >> 12);
    if (w < 820) w = 820;
    if (w > 16384) w = 16384;
    qv = (qv * RCP[w >> 4]) >> 12;
  }
  if (qv > 8192 || qv < -8192) return base(i, top, r, th, s);
  const int q2 = qu * qu + qv * qv;
  const int pl = (Lm[i] * s) >> 12;
  const int dp = (((16777216 - q2) >> 12) * pl) >> 13;
  if (dp <= -128) return base(i, top, r, th, s);
  const int cp = (Lpm[i] >> j) & 1 ? Lpc[i] : tex ? look(tex, pl, qu, qv, !top) : Lcav[i];
  return dp >= 128 ? cp : mix(base(i, top, r, th, s), cp, 128 + dp);
}

static void bakeRows(int i, const int32_t* src, int32_t* dst, int y0, int y1) {
  const int T = LT[i];
  const int D = 2 * MR[0];
  const int s = (MR[0] << 20) / T;
  ring(i, false, s);
  for (int ty = y0; ty < y1; ty++) {
    const int y = ((2 * ty + 1 - D) * T) / D;
    for (int tx = 0; tx < D; tx++) {
      const int x = ((2 * tx + 1 - D) * T) / D;
      dst[ty * D + tx] = shade(i, false, isq(x * x + y * y), atan2q(y, x), x, y, s, src);
    }
  }
}

static void bakeMips(int32_t* dst) {
  for (int k = 1; k < 4; k++) {
    const int R = MR[k];
    const int D2 = 2 * R;
    const int P = 4 * R;
    const int o = MO[k];
    const int q = MO[k - 1];
    for (int ty = 0; ty < D2; ty++)
      for (int tx = 0; tx < D2; tx++) {
        const int p = q + 2 * ty * P + 2 * tx;
        const int a = dst[p];
        const int b = dst[p + 1];
        const int c = dst[p + P];
        const int d = dst[p + P + 1];
        const int rr = (((a >> 16) & 255) + ((b >> 16) & 255) + ((c >> 16) & 255) + ((d >> 16) & 255)) >> 2;
        const int gg = (((a >> 8) & 255) + ((b >> 8) & 255) + ((c >> 8) & 255) + ((d >> 8) & 255)) >> 2;
        const int bb = ((a & 255) + (b & 255) + (c & 255) + (d & 255)) >> 2;
        dst[o + ty * D2 + tx] = (rr << 16) | (gg << 8) | bb;
      }
  }
}

static void bake(int i, const int32_t* src, int32_t* dst) {
  bakeRows(i, src, dst, 0, 2 * MR[0]);
  bakeMips(dst);
}

struct Top {
  int fill, op, b1, b2, c1, c2, c3, T, fr, wa, ws;
};

// base() for the top level, from numbers held for the frame
static inline int baseTop(const Top& B, int r, int th, int s) {
  if (r < B.op) {
    if (B.fr >= B.op) return B.fill;
    if (B.fr <= 0) return BOARD;
    const int d = ((B.fr - r) * s) >> 12;
    return d >= 128 ? B.fill : d <= -128 ? BOARD : mix(BOARD, B.fill, 128 + d);
  }
  int c;
  if (r < B.b1) c = B.c1;
  else if (r < B.b2) c = B.c2;
  else c = B.c3;
  const int d1 = ((r - B.b1) * s) >> 12;
  if (d1 > -128 && d1 < 128) c = mix(B.c1, B.c2, 128 + d1);
  const int d2 = ((r - B.b2) * s) >> 12;
  if (d2 > -128 && d2 < 128) c = mix(B.c2, B.c3, 128 + d2);
  const int d0 = ((r - B.op) * s) >> 12;
  if (d0 < 128) c = mix(B.fill, c, 128 + d0);
  const int de = ((B.T - r) * s) >> 12;
  if (de < 128) c = mix(BOARD, c, 128 + de);
  if (B.wa < 65536) {
    const int a = (th - B.ws) & 65535;
    const int lead = ((((((B.wa - a) * r) >> 16) * s) >> 12) * 201) >> 5;
    c = lead <= -128 ? BOARD : lead >= 128 ? c : mix(BOARD, c, 128 + lead);
  }
  return c;
}

static inline int mipOf(int cs) { return cs >= 8192 ? 0 : cs >= 4096 ? 1 : cs >= 2048 ? 2 : 3; }

static int MX[FRAME_W];
static int MY[FRAME_H];

// shade(tp, true, ...) for every LED, with the frame's numbers held in locals
void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready()) {
    PFCanvas::present();
    return;
  }
  if (nl == 0) advance(0.0f);
  const int s = s8;
  const int step = (1 << 28) / s;
  const int32_t* tex = TEX[cur];
  const int i = tp;
  ring(i, true, s);
  const int lo = rlo, hi = rhi;
  const Top B = {Lfill[i], Lop[i], Lb1[i], Lb2[i], Lc1[i], Lc2[i], Lc3[i], LT[i], fr, wa, ws};
  const int n = Ln[i], tw = Ltw[i], r0 = Lr0[i], im = Lim[i], pe = Lpe[i], pm = Lpm[i], pc = Lpc[i];
  const int pl = (Lm[i] * s) >> 12;
  int rrj[10];
  for (int j = 0; j < n; j++) rrj[j] = Lrr[i] + doff[j];
  const int32_t* cjt = CJT + n * 10;
  const int km = mipOf(s);
  const int mR = MR[km], mE = 2 * MR[km] - 1;
  const int32_t* tm = tex + MO[km];
  const int kp = mipOf(pl);
  const int pR = MR[kp], pE = 2 * MR[kp] - 1, pW = 2 * MR[kp];
  const int32_t* tq = tex + MO[kp];
  for (int x = 0; x < FRAME_W; x++) {
    const int px = ((2 * x - 63) * step) >> 9;
    int tx = ((px + 4096) * mR) >> 12;
    MX[x] = tx < 0 ? 0 : tx > mE ? mE : tx;
  }
  for (int y = 0; y < FRAME_H; y++) {
    const int py = ((16 * y - 1016 - oy) * step) >> 12;
    int ty = ((py + 4096) * mR) >> 12;
    MY[y] = (ty < 0 ? 0 : ty > mE ? mE : ty) * 2 * mR;
  }
  // the farthest LED radius (Q8) still wholly inside the middle piece
  int in8 = 0, out8 = 22528;
  while (out8 - in8 > 1) {
    const int mid = (in8 + out8) >> 1;
    const int r = ((mid >> 1) * step) >> 15;
    if ((((4096 - r) * s) >> 12) >= 128) in8 = mid;
    else out8 = mid;
  }
  // and the nearest past the middle piece's rim, and past the slab's edge and every length
  int rim8 = in8, past8 = 22528;
  while (past8 - rim8 > 1) {
    const int mid = (rim8 + past8) >> 1;
    const int r = ((mid >> 1) * step) >> 15;
    if ((((4096 - r) * s) >> 12) > -128) rim8 = mid;
    else past8 = mid;
  }
  int near8 = in8, far8 = 22528;
  while (far8 - near8 > 1) {
    const int mid = (near8 + far8) >> 1;
    const int r = ((mid >> 1) * step) >> 15;
    if (r > hi && (((B.T - r) * s) >> 12) <= -128) far8 = mid;
    else near8 = mid;
  }
  for (int y = 0; y < FRAME_H; y++) {
    const int my = MY[y];
    const int32_t* row = RA + (16 * y - 1016 - oy + KR) * FRAME_W;
    for (int x = 0; x < FRAME_W; x++) {
      const int ra = row[x];
      const int r8 = ra >> 16;
      int c;
      if (r8 <= in8) c = tm[my + MX[x]];
      else if (r8 >= far8) c = BOARD;
      else {
        const int r = ((r8 >> 1) * step) >> 15;
        const int th = ra & 65535;
        if (r8 < past8) c = mix(baseTop(B, r, th, s), tm[my + MX[x]], 128 + (((4096 - r) * s) >> 12));
        else if (r < lo || r > hi) c = baseTop(B, r, th, s);
        else {
          const int t2 = tw ? (th - ((tw * (r - 4096)) >> 12)) & 65535 : th;
          const int a0 = (t2 - r0) & 65535;
          int j = (a0 * n + 32768) >> 16;
          if (j >= n) j -= n;
          const int dl = ((a0 - cjt[j] + 32768) & 65535) - 32768;
          const int da = dl & 65535;
          const int cs = CS[da >> 4];  // cosine above, sine below
          const int u = ((r * (cs >> 16)) >> 14) - rrj[j];
          const int qu = (u * im) >> 12;
          if ((unsigned)(qu + 8192) > 16384u) c = baseTop(B, r, th, s);
          else {
            const int v = (r * (int16_t)(cs & 65535)) >> 14;
            int qv = (v * im) >> 12;
            if (pe > 0) {
              int w = 4096 + ((pe * (((2355 * qu) >> 12) - 717)) >> 12);
              if (w < 820) w = 820;
              if (w > 16384) w = 16384;
              qv = (qv * RCP[w >> 4]) >> 12;
            }
            if ((unsigned)(qv + 8192) > 16384u) c = baseTop(B, r, th, s);
            else {
              const int q2 = qu * qu + qv * qv;
              const int dp = (((16777216 - q2) >> 12) * pl) >> 13;
              if (dp <= -128) c = baseTop(B, r, th, s);
              else {
                int tx = ((qu + 4096) * pR) >> 12;
                int ty = ((qv + 4096) * pR) >> 12;
                tx = tx < 0 ? 0 : tx > pE ? pE : tx;
                ty = ty < 0 ? 0 : ty > pE ? pE : ty;
                const int cp = (pm >> j) & 1 ? pc : tq[ty * pW + tx];
                c = dp >= 128 ? cp : mix(baseTop(B, r, th, s), cp, 128 + dp);
              }
            }
          }
        }
      }
      PFCanvas::setPixel(x, y, (uint8_t)((c >> 16) & 255), (uint8_t)((c >> 8) & 255), (uint8_t)(c & 255));
    }
  }
  PFCanvas::present();
}
}  // namespace CanePull
