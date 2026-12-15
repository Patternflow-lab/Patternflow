// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Waterglass
// Author:  patternflow-lab
// Lineage: the chemical garden, first described by Johann Rudolf Glauber in Furni Novi Philosophici (1646): a salt crystal in sodium silicate grows a semipermeable gel membrane, osmosis bursts it and the rising jet gels into tube; bubble-guided straight tubes after Thouvenel-Romans and Steinbock (2003); original, pattern round 524
// Twin:    incoming/pattern-study/patterns/waterglass.js (the JavaScript is the source of truth)
//
// The device's copy of Waterglass, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste
// it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. The gel is a grid of one byte each for salt,
// place across the tube, age and whose plant it is, so a frame reads four
// bytes for each LED, a colour from a 64-step age ramp of its salt and a
// 17-step shade across the tube, and multiplies three times. A lit cell also
// looks at its four neighbours: where another plant stands in front, it
// darkens to a seam. A growing tip lays the length from
// its last node to itself into the grid each step, a box a few LEDs on a
// side with one integer square root and one division for the length. The
// whole grid is laid again from the nodes only when a tube snaps, lands or
// crumbles away, every few seconds. The falling piece is painted
// straight into the light for the second it takes to fall. No libm call
// runs after setup(); setup() takes 107 KB from PFMem (the gel, the light,
// and the nodes of forty tubes).

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Waterglass {
const char* NAME = "Waterglass";
const char* const KNOB_LABELS[4] = {"Silicate", "Seeds", "Bubbles", "Metals"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int STEP = 20;
constexpr int SURF = 6;
constexpr int FLOOR = 120;
constexpr int MAXT = 40;
constexpr int MAXN = 48;
constexpr int MAXS = 16;
constexpr int MAXR = 160;
constexpr int MAXF = 200;
constexpr int NP = 72;
constexpr int NODE = 3 << 8;
constexpr int PREFILL = 7500;
constexpr int TICK = 2000;
constexpr int UP = 12288;
constexpr int NS = 6;

// the salts, coolest first: base colour, radius Q8, ms between bursts, jet Q8, wobble, forks of 256, warmth Q12
static const int SALT[NS][9] = {
    {52, 135, 330, 560, 1500, 700, 900, 14, -4096},   // copper sulfate: thick sky-blue glass
    {68, 245, 100, 460, 1100, 420, 1300, 24, -2458},  // nickel: green, short beaded lengths
    {185, 62, 310, 360, 950, 520, 1800, 48, -819},    // cobalt: violet fronds that fork
    {250, 250, 242, 240, 800, 1000, 1400, 32, 819},   // calcium: thin white hairs
    {305, 138, 168, 660, 1900, 520, 700, 10, 2458},   // manganese: fat rose stubs
    {335, 122, 30, 300, 650, 900, 2600, 18, 4096},    // iron: fast rust-orange wanderers
};

// across a tube, from its lit wall (0) through the core (8) to the far wall (16), of 256
static const int SH[17] = {278, 242, 156, 165, 198, 129, 72, 60, 56, 54, 55, 57, 61, 70, 86, 126, 131};

float silicate = 0.0f;
float seeds = 2.0f;
float bubbles = 0.0f;
float metals = 0.06f;

int16_t SIN[1024];
uint8_t TM[1024];
uint8_t TEX[256];
uint8_t AB[256];
int16_t CR[NS * 64], CG[NS * 64], CB[NS * 64];

uint8_t* CS = nullptr;  // the gel, 64 x 128 each, from PFMem
uint8_t* CQ = nullptr;
uint8_t* CA = nullptr;
uint8_t* CT = nullptr;  // whose gel: the plant a tube grew from, or the fall a length came down in
uint16_t* R = nullptr;  // the light
uint16_t* G = nullptr;
uint16_t* B = nullptr;
int32_t* NX = nullptr;  // the nodes of the tubes
int32_t* NY = nullptr;
int16_t* NR = nullptr;
int32_t* NB = nullptr;

uint32_t rs = 1u;
bool built = false, first = true, filled = false;
uint32_t tr = 0u;
int acc = 0;
int k1s = 0, k2s = 0, k3s = 0, k4s = 0;
int tk = 0, tms = 0, dropT = 0;
int TST[MAXT], TSALT[MAXT], TSEED[MAXT], TPAR[MAXT], TPN[MAXT], TN[MAXT];
int32_t TX[MAXT], TY[MAXT], TA[MAXT], TR[MAXT], TP[MAXT], TJET[MAXT], TJV[MAXT], TB[MAXT];
int32_t TLAST[MAXT], TAGE[MAXT], TBRK[MAXT], TSPR[MAXT], TSN[MAXT];
int SST[MAXS], SX[MAXS], SSALT[MAXS];
int32_t SY[MAXS], SVY[MAXS], SSUP[MAXS], SSUP0[MAXS], SWAIT[MAXS];
int32_t RX0[MAXR], RY0[MAXR], RX1[MAXR], RY1[MAXR], RB[MAXR], RE[MAXR], RG[MAXR];
int lg = 0;
int16_t RR[MAXR], RS[MAXR];
int fon = 0, fn = 0;
int32_t FX[MAXF], FY[MAXF], FB[MAXF];
int16_t FR[MAXF], FS[MAXF];
uint8_t FL[MAXF];
int32_t fpx = 0, fpy = 0, fsg = 1, fphi = 0, fom = 0;
int PK[NP];
int32_t PX[NP], PY[NP], PVX[NP], PVY[NP], PAGE[NP], PLIFE[NP], PS[NP];

static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static inline int rmod(int n) { return (int)(rnd() % (uint32_t)n); }

static inline int sinq(int a) { return SIN[(a >> 4) & 1023]; }
static inline int cosq(int a) { return SIN[((a >> 4) + 256) & 1023]; }
static inline int wrapA(int a) { return ((a + 8192) & 16383) - 8192; }

static int isqrt(int n) {
  int r = 0;
  int b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else
      r >>= 1;
    b >>= 2;
  }
  return r;
}

static void buildTables() {
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int i = 0; i < 1024; i++) {
    const int v = i < 140 ? i : 140 + ((i - 140) * 130) / (i - 140 + 200);
    TM[i] = (uint8_t)(v > 255 ? 255 : v);
  }
  for (int i = 0; i < 256; i++) TEX[i] = (uint8_t)((((uint32_t)i * 2654435761u) >> 24) & 15u);
  for (int a = 0; a < 256; a++) {
    const int v = 16 + ((a - 16) >> 2);
    AB[a] = (uint8_t)(a < 16 ? a : (v < 63 ? v : 63));
  }
  for (int s = 0; s < NS; s++) {
    for (int b = 0; b < 64; b++) {
      const int f = b < 10 ? (10 - b) * 26 : 0;
      int d = 0;
      if (b > 34) {
        d = (b - 34) * 9;
        if (d > 256) d = 256;
      }
      int r = SALT[s][0];
      int g = SALT[s][1];
      int bl = SALT[s][2];
      r = ((r * (256 - (f >> 1))) >> 8) + ((330 * f) >> 8);
      g = ((g * (256 - (f >> 1))) >> 8) + ((330 * f) >> 8);
      bl = ((bl * (256 - (f >> 1))) >> 8) + ((330 * f) >> 8);
      const int m = (r + g + bl) / 3;
      r = ((r * (256 - ((d * 110) >> 8))) >> 8) + ((((m * 3) >> 2) * ((d * 40) >> 8)) >> 8);
      g = ((g * (256 - ((d * 110) >> 8))) >> 8) + ((((m * 3) >> 2) * ((d * 40) >> 8)) >> 8);
      bl = ((bl * (256 - ((d * 110) >> 8))) >> 8) + ((((m * 3) >> 2) * ((d * 40) >> 8)) >> 8);
      CR[s * 64 + b] = (int16_t)r;
      CG[s * 64 + b] = (int16_t)g;
      CB[s * 64 + b] = (int16_t)bl;
    }
  }
}

static void spawn(int kind, int x, int y, int vx, int vy, int life, int s) {
  for (int k = 0; k < NP; k++) {
    if (PLIFE[k] > 0) continue;
    PK[k] = kind;
    PX[k] = x;
    PY[k] = y;
    PVX[k] = vx;
    PVY[k] = vy;
    PAGE[k] = 0;
    PLIFE[k] = life;
    PS[k] = s;
    return;
  }
}

// lay a length of tube into the gel, unless a newer length is already there
static void rast(int ax, int ay, int bx, int by, int r, int s, int age, int id) {
  if (r < 160) r = 160;
  const int dx = bx - ax;
  const int dy = by - ay;
  const int L = isqrt(dx * dx + dy * dy);
  int ux = 0;
  int uy = -4096;
  if (L > 0) {
    ux = (dx * 4096) / L;
    uy = (dy * 4096) / L;
  }
  int qx = -uy;
  int qy = ux;
  if (qx + qy < 0) {
    qx = -qx;
    qy = -qy;
  }
  const int rinv = (8 << 16) / r;
  const int r2 = r * r;
  int x0 = ((ax < bx ? ax : bx) - r) >> 8;
  int x1 = ((ax > bx ? ax : bx) + r) >> 8;
  int y0 = ((ay < by ? ay : by) - r) >> 8;
  int y1 = ((ay > by ? ay : by) + r) >> 8;
  if (x0 < 0) x0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y0 < SURF + 1) y0 = SURF + 1;
  if (y1 > FLOOR - 1) y1 = FLOOR - 1;
  for (int y = y0; y <= y1; y++) {
    const int cy = (y << 8) + 128 - ay;
    for (int x = x0; x <= x1; x++) {
      const int cx = (x << 8) + 128 - ax;
      const int along = (cx * ux + cy * uy) >> 12;
      const int perp = (cx * qx + cy * qy) >> 12;
      int d2;
      if (along < 0)
        d2 = cx * cx + cy * cy;
      else if (along > L) {
        const int ex = cx - dx;
        const int ey = cy - dy;
        d2 = ex * ex + ey * ey;
      } else
        d2 = perp * perp;
      if (d2 > r2) continue;
      const int p = y * W + x;
      int q = (perp * rinv) >> 16;
      if (q < -8) q = -8;
      if (q > 8) q = 8;
      if (CS[p] != 0) {
        if (CT[p] == id) {
          // one plant is one body of gel: the length this cell lies deeper inside wins, so walls stand only on the outside
          const int qo = CQ[p] - 8;
          if ((qo < 0 ? -qo : qo) <= (q < 0 ? -q : q)) continue;
        } else if (CA[p] < age)
          continue;
      }
      CS[p] = (uint8_t)(s + 1);
      CQ[p] = (uint8_t)(q + 8);
      CA[p] = (uint8_t)age;
      CT[p] = (uint8_t)id;
    }
  }
}

static inline int ageOf(int b) {
  const int a = tk - b;
  return a > 255 ? 255 : a < 0 ? 0 : a;
}

// the plant a tube belongs to: the tube it branched from, back to the one that rose from the crystal
static int plantOf(int t) {
  int r = t;
  for (int i = 0; i < MAXT && TPAR[r] >= 0; i++) r = TPAR[r];
  return r + 1;
}

static void rebuild() {
  for (int p = 0; p < W * H; p++) {
    CS[p] = 0;
    CQ[p] = 0;
    CA[p] = 0;
    CT[p] = 0;
  }
  for (int i = 0; i < MAXR; i++) {
    if (RS[i] < 0) continue;
    rast(RX0[i], RY0[i], RX1[i], RY1[i], RR[i], RS[i], ageOf(RB[i]), RG[i]);
  }
  for (int t = 0; t < MAXT; t++) {
    if (TST[t] == 0) continue;
    const int o = t * MAXN;
    const int n = TN[t];
    const int id = plantOf(t);
    for (int k = 1; k < n; k++) rast(NX[o + k - 1], NY[o + k - 1], NX[o + k], NY[o + k], NR[o + k], TSALT[t], ageOf(NB[o + k]), id);
    if (TST[t] == 1 && n > 0) rast(NX[o + n - 1], NY[o + n - 1], TX[t], TY[t], TR[t], TSALT[t], 0, id);
  }
}

static bool addNode(int t) {
  const int n = TN[t];
  if (n >= MAXN) return false;
  const int o = t * MAXN + n;
  NX[o] = TX[t];
  NY[o] = TY[t];
  NR[o] = (int16_t)TR[t];
  NB[o] = tk;
  TN[t] = n + 1;
  TLAST[t] = 0;
  return true;
}

static int radiusFor(int s) {
  const int rm = 256 + ((k1s * 96) >> 12);
  int r = (((SALT[s][3] * rm) >> 8) * (208 + rmod(96))) >> 8;
  if (r < 200) r = 200;
  return r;
}

static int freeTube() {
  for (int t = 0; t < MAXT; t++)
    if (TST[t] == 0) return t;
  return -1;
}

static int startTube(int s, int seed, int par, int pn, int x, int y, int a, int r) {
  const int t = freeTube();
  if (t < 0) return -1;
  TST[t] = 1;
  TSALT[t] = s;
  TSEED[t] = seed;
  TPAR[t] = par;
  TPN[t] = pn;
  TN[t] = 0;
  TX[t] = x;
  TY[t] = y;
  TA[t] = a & 16383;
  TR[t] = r;
  TP[t] = 65536;
  TJET[t] = 0;
  TJV[t] = 0;
  TB[t] = 0;
  TLAST[t] = 0;
  TAGE[t] = 0;
  TBRK[t] = 0;
  TSPR[t] = 0;
  TSN[t] = 0;
  addNode(t);
  return t;
}

static int aliveOf(int seed) {
  int n = 0;
  for (int t = 0; t < MAXT; t++)
    if (TST[t] != 0 && TSEED[t] == seed) n++;
  return n;
}

static void seal(int t) {
  if (TST[t] != 1) return;
  if (TN[t] < MAXN && TLAST[t] > 0) addNode(t);
  if (TB[t] > 0) {
    spawn(1, TX[t], TY[t] - TR[t], 0, -(18 + (TB[t] >> 5)), 9000, TB[t]);
    TB[t] = 0;
  }
  TST[t] = 2;
  TJET[t] = 0;
  TAGE[t] = 0;
  const int km = 256 + ((k1s * 110) >> 12);
  TBRK[t] = ((8000 + rmod(30000)) * km) >> 8;
}

static int pickSalt() {
  int w[NS];
  int sum = 0;
  for (int s = 0; s < NS; s++) {
    int d = SALT[s][8] - k4s;
    if (d < 0) d = -d;
    int v = 256 - ((d * 150) >> 12);
    if (v < 6) v = 6;
    w[s] = v;
    sum += v;
  }
  int u = rmod(sum);
  for (int s = 0; s < NS; s++) {
    if (u < w[s]) return s;
    u -= w[s];
  }
  return NS - 1;
}

static void dropCrystal() {
  int s = -1;
  for (int i = 0; i < MAXS; i++)
    if (SST[i] == 0) {
      s = i;
      break;
    }
  if (s < 0) return;
  int bx = 32;
  int bd = -1;
  for (int k = 0; k < 8; k++) {
    const int x = 4 + rmod(56);
    int md = 99;
    for (int j = 0; j < MAXS; j++) {
      if (SST[j] == 0 || j == s) continue;
      const int d = SX[j] > x ? SX[j] - x : x - SX[j];
      if (d < md) md = d;
    }
    if (md > bd) {
      bd = md;
      bx = x;
    }
  }
  SST[s] = 1;
  SX[s] = bx;
  SY[s] = (SURF + 1) << 8;
  SVY[s] = 0;
  SSALT[s] = pickSalt();
  SSUP[s] = 18000 + rmod(30000);
  SSUP0[s] = SSUP[s];
  SWAIT[s] = 0;
}

static void breakTube(int t) {
  const int n = TN[t];
  int lim = n - 1;
  if (lim > 6) lim = 6;
  const int kb = lim > 0 ? rmod(lim) : 0;
  uint8_t inF[MAXT];
  for (int c = 0; c < MAXT; c++) inF[c] = 0;
  inF[t] = 1;
  bool grew = true;
  while (grew) {
    grew = false;
    for (int c = 0; c < MAXT; c++) {
      if (TST[c] == 0 || inF[c] != 0) continue;
      const int p = TPAR[c];
      if (p < 0 || inF[p] == 0) continue;
      if (p == t && TPN[c] < kb) continue;
      inF[c] = 1;
      grew = true;
    }
  }
  const int o = t * MAXN;
  fpx = NX[o + kb];
  fpy = NY[o + kb];
  int m = 0;
  for (int k = kb; k < n && m < MAXF; k++) {
    FX[m] = NX[o + k];
    FY[m] = NY[o + k];
    FR[m] = NR[o + k];
    FS[m] = (int16_t)TSALT[t];
    FB[m] = NB[o + k];
    FL[m] = k == kb ? 0 : 1;
    m++;
  }
  const int tx = NX[o + n - 1];
  for (int c = 0; c < MAXT; c++) {
    if (inF[c] == 0 || c == t) continue;
    const int oc = c * MAXN;
    for (int k = 0; k < TN[c] && m < MAXF; k++) {
      FX[m] = NX[oc + k];
      FY[m] = NY[oc + k];
      FR[m] = NR[oc + k];
      FS[m] = (int16_t)TSALT[c];
      FB[m] = NB[oc + k];
      FL[m] = k == 0 ? 0 : 1;
      m++;
    }
    TST[c] = 0;
  }
  fn = m;
  const int lean = tx - fpx;
  if (lean > 256)
    fsg = 1;
  else if (lean < -256)
    fsg = -1;
  else
    fsg = rmod(2) == 0 ? 1 : -1;
  fphi = 0;
  fom = 0;
  fon = fn > 1 ? 1 : 0;
  if (kb > 0) {
    // the stump stands on alone, its crystal free to send up another tube
    TN[t] = kb + 1;
    TSEED[t] = -1;
    TAGE[t] = 0;
    TBRK[t] = 15000 + rmod(45000);
  } else
    TST[t] = 0;
  rebuild();
}

static inline int fallX(int k, int c, int s) {
  const int dx = FX[k] - fpx;
  const int dy = FY[k] - fpy;
  return fpx + ((dx * c - dy * s) >> 14);
}
static inline int fallY(int k, int c, int s) {
  const int dx = FX[k] - fpx;
  const int dy = FY[k] - fpy;
  return fpy + ((dx * s + dy * c) >> 14);
}

static void land() {
  const int a = fsg * fphi;
  const int c = cosq(a);
  const int s = sinq(a);
  int low = -(1 << 30);
  for (int k = 0; k < fn; k++) {
    const int y = fallY(k, c, s) + FR[k];
    if (y > low) low = y;
  }
  const int drop = (FLOOR << 8) - low;
  const int life = 20 + rmod(25);
  lg = (lg + 1) & 127;
  // room on the sand: if the lengths will not all fit, the pieces that were to crumble soonest go now, whole
  int need = 0;
  for (int k = 0; k < fn; k++)
    if (FL[k] != 0) need++;
  for (int n = 0; n < MAXR; n++) {
    int room = 0;
    int soon = -1;
    for (int i = 0; i < MAXR; i++) {
      if (RS[i] < 0)
        room++;
      else if (soon < 0 || RE[i] < RE[soon])
        soon = i;
    }
    if (room >= need || soon < 0) break;
    const int g = RG[soon];
    for (int i = 0; i < MAXR; i++)
      if (RS[i] >= 0 && RG[i] == g) RS[i] = -1;
  }
  int prevx = 0;
  int prevy = 0;
  for (int k = 0; k < fn; k++) {
    int x = fallX(k, c, s);
    int y = fallY(k, c, s) + (drop > 0 ? drop : 0);
    const int r = FR[k];
    if (x < r) x = r;
    if (x > (W << 8) - r) x = (W << 8) - r;
    if (y > (FLOOR << 8) - r) y = (FLOOR << 8) - r;
    if (FL[k] != 0) {
      for (int i = 0; i < MAXR; i++) {
        if (RS[i] >= 0) continue;
        RX0[i] = prevx;
        RY0[i] = prevy;
        RX1[i] = x;
        RY1[i] = y;
        RR[i] = (int16_t)r;
        RS[i] = FS[k];
        RB[i] = FB[k];
        // it crumbles from the top down, so nothing is left hanging: raised lengths go first, the highest soonest
        int hl = ((FLOOR << 8) - (prevy < y ? prevy : y)) >> 10;
        if (hl > 8) hl = 8;
        RE[i] = tk + life + 8 - hl + (hl == 0 ? (k & 7) : 0);
        RG[i] = 64 + lg;
        break;
      }
    }
    if ((k & 3) == 1) {
      const int vx = rmod(97) - 48;
      const int vy = -(30 + rmod(40));
      spawn(2, x, (FLOOR << 8) - 128, vx, vy, 900, 0);
    }
    prevx = x;
    prevy = y;
  }
  fon = 0;
  fn = 0;
  rebuild();
}

static void stepFall() {
  fom += 1 + (fphi >> 9);
  fphi += fom;
  const int a = fsg * fphi;
  const int c = cosq(a);
  const int s = sinq(a);
  bool hit = fphi >= 5000;
  for (int k = 0; k < fn && !hit; k++) {
    const int y = fallY(k, c, s) + FR[k];
    const int x = fallX(k, c, s);
    if (y >= FLOOR << 8 || x < 0 || x > W << 8) hit = true;
  }
  if (hit) land();
}

static void growTube(int t, int ms) {
  const int s = TSALT[t];
  const int sil = k1s;
  const int o = t * MAXN;
  bool moved = false;
  if (TSPR[t] != 0) {
    const int v = 20;
    TX[t] += TSPR[t] * v;
    TSN[t] -= v;
    TLAST[t] += v;
    moved = true;
    const int r = TR[t];
    if (TSN[t] <= 0 || TX[t] < r + 256 || TX[t] > (W << 8) - r - 256) {
      seal(t);
      return;
    }
  } else if (TB[t] > 0) {
    const int v = (26 * (256 - ((sil * 60) >> 12))) >> 8;
    const int rel = wrapA(TA[t] - UP);
    TA[t] = (UP + ((rel * 250) >> 8)) & 16383;
    TX[t] += (cosq(TA[t]) * v) >> 14;
    TY[t] += (sinq(TA[t]) * v) >> 14;
    TLAST[t] += v;
    moved = true;
    const int b = (k3s + 4096) >> 5;
    const int dc = 400 - ((b * 290) >> 8);
    if (rmod(65536) < dc) {
      const int vx = rmod(9) - 4;
      spawn(1, TX[t], TY[t] - TR[t], vx, -(18 + (TB[t] >> 5)), 9000, TB[t]);
      TB[t] = 0;
      if (addNode(t)) TR[t] = (TR[t] * 230) >> 8;
      TP[t] = rmod(30000);
    }
  } else if (TJET[t] > 0) {
    int v = TJV[t];
    if (v > TJET[t]) v = TJET[t];
    TX[t] += (cosq(TA[t]) * v) >> 14;
    TY[t] += (sinq(TA[t]) * v) >> 14;
    TJET[t] -= v;
    TLAST[t] += v;
    moved = true;
    if ((rnd() & 3u) == 0u) {
      const int vx = rmod(33) - 16;
      const int vy = -(30 + rmod(50));
      const int lf = 400 + rmod(500);
      spawn(0, TX[t], TY[t] - TR[t], vx, vy, lf, s);
    }
    if (TJET[t] <= 0) {
      if (!addNode(t)) {
        seal(t);
        return;
      }
    }
  } else {
    const int pm = 256 - ((sil * 120) >> 12);
    TP[t] += (((1310720 / SALT[s][4]) * pm) >> 8) * (ms / STEP);
    if (TP[t] >= 65536) {
      TP[t] = rmod(16000);
      const int wm = 256 - ((sil * 150) >> 12);
      const int lm = 256 - ((sil * 100) >> 12);
      const int bm = 256 - ((sil * 160) >> 12);
      int rel = wrapA(TA[t] - UP);
      rel += ((((rmod(2049) - 1024) * SALT[s][6]) >> 10) * wm) >> 8;
      rel = (rel * 200) >> 8;
      if (rel > 4551) rel = 4551;
      if (rel < -4551) rel = -4551;
      TA[t] = (UP + rel) & 16383;
      const int L = ((((SALT[s][5] * lm) >> 8) * (160 + rmod(192))) >> 8) + 64;
      TJET[t] = L;
      TJV[t] = L / (5 + rmod(8));
      if (TJV[t] < 24) TJV[t] = 24;
      if (TN[t] > 0 && TLAST[t] > 0) addNode(t);
      TR[t] = radiusFor(s);
      for (int k = 0; k < 3; k++) {
        const int vx = rmod(49) - 24;
        const int vy = -(40 + rmod(60));
        const int lf = 300 + rmod(500);
        spawn(0, TX[t], TY[t] - TR[t], vx, vy, lf, s);
      }
      const int b = (k3s + 4096) >> 5;
      if (rmod(256) < ((b * b) >> 8)) TB[t] = (TR[t] * 300) >> 8;
      if (TN[t] >= 3 && rmod(256) < ((SALT[s][7] * bm) >> 8) && aliveOf(TSEED[t]) < 5) {
        const int n = TN[t];
        int span = n - 1;
        if (span > 5) span = 5;
        const int k = n - 1 - rmod(span);
        const int side = rmod(2) == 0 ? 1 : -1;
        int cr = (TR[t] * 180) >> 8;
        if (cr < 200) cr = 200;
        const int a = UP + side * (2000 + rmod(1800));
        startTube(s, TSEED[t], t, k, NX[o + k], NY[o + k], a, cr);
      }
    }
  }
  if (!moved) return;
  const int r = TR[t];
  if (TX[t] < r + 256 || TX[t] > (W << 8) - r - 256) {
    if (TX[t] < r + 256) TX[t] = r + 256;
    if (TX[t] > (W << 8) - r - 256) TX[t] = (W << 8) - r - 256;
    TA[t] = (8192 - TA[t]) & 16383;
    if (TJET[t] > 0 && TN[t] < MAXN) addNode(t);
  }
  if (TY[t] > (FLOOR << 8) - r) TY[t] = (FLOOR << 8) - r;
  if (TSPR[t] == 0 && TY[t] - r <= (SURF + 1) << 8) {
    TY[t] = ((SURF + 1) << 8) + r;
    if (TN[t] < MAXN) addNode(t);
    if (rmod(2) == 0) {
      seal(t);
      return;
    }
    TSPR[t] = rmod(2) == 0 ? 1 : -1;
    TA[t] = TSPR[t] > 0 ? 0 : 8192;
    TSN[t] = (2 + rmod(7)) << 8;
    TB[t] = 0;
    TJET[t] = 0;
  }
  if (TLAST[t] >= NODE) {
    if (!addNode(t)) {
      seal(t);
      return;
    }
  }
  const int n = TN[t];
  rast(NX[o + n - 1], NY[o + n - 1], TX[t], TY[t], TR[t], s, 0, plantOf(t));
}

static void step(int ms) {
  const int tgt = 2 + ((k2s * 7) >> 14);
  int act = 0;
  for (int i = 0; i < MAXS; i++)
    if (SST[i] >= 1 && SST[i] <= 3) act++;
  dropT -= ms;
  if (act < tgt && dropT <= 0) {
    dropCrystal();
    dropT = act < tgt - 2 ? 700 + rmod(900) : 2500 + rmod(5000);
  }
  for (int i = 0; i < MAXS; i++) {
    const int ss = SST[i];
    if (ss == 1) {
      SVY[i] += 3;
      if (SVY[i] > 110) SVY[i] = 110;
      SY[i] += SVY[i];
      if ((rnd() & 7u) == 0u) {
        const int vx = rmod(17) - 8;
        const int vy = -(6 + rmod(10));
        const int lf = 700 + rmod(600);
        spawn(0, (SX[i] << 8) + 128, SY[i] - 384, vx, vy, lf, SSALT[i]);
      }
      if (SY[i] >= (FLOOR - 1) << 8) {
        SY[i] = (FLOOR - 1) << 8;
        SST[i] = 2;
        SWAIT[i] = 1200 + rmod(2500);
        for (int k = 0; k < 4; k++) {
          const int vx = rmod(129) - 64;
          const int vy = -(20 + rmod(40));
          spawn(2, (SX[i] << 8) + 128, (FLOOR << 8) - 128, vx, vy, 800, 0);
        }
      }
    } else if (ss == 2) {
      SWAIT[i] -= ms;
      if (SWAIT[i] <= 0) SST[i] = 3;
    } else if (ss == 3) {
      SSUP[i] -= ms;
      int grow = 0;
      int alive = 0;
      for (int t = 0; t < MAXT; t++) {
        if (TST[t] != 0 && TSEED[t] == i) alive++;
        if (TST[t] == 1 && TSEED[t] == i) grow++;
      }
      if (SSUP[i] <= 0) {
        SST[i] = 4;
        for (int t = 0; t < MAXT; t++)
          if (TST[t] == 1 && TSEED[t] == i) seal(t);
      } else if (grow == 0 && alive < 4 && (SWAIT[i] -= ms) <= 0) {
        SWAIT[i] = 3000 + rmod(7000);
        const int s = SSALT[i];
        const int x = (SX[i] << 8) + 128 + (rmod(5) - 2) * 128;
        const int a = UP + (rmod(1025) - 512) * 2;
        const int r = radiusFor(s);
        startTube(s, i, -1, 0, x, (FLOOR << 8) - 128, a, r);
      }
    }
  }
  for (int t = 0; t < MAXT; t++)
    if (TST[t] == 1) growTube(t, ms);
  if (fon == 0) {
    for (int t = 0; t < MAXT; t++) {
      if (TST[t] != 2) continue;
      TAGE[t] += ms;
      if (TAGE[t] >= TBRK[t]) {
        breakTube(t);
        break;
      }
    }
  } else
    stepFall();
  for (int k = 0; k < NP; k++) {
    if (PLIFE[k] <= 0) continue;
    PAGE[k] += ms;
    if (PAGE[k] >= PLIFE[k]) {
      PLIFE[k] = 0;
      continue;
    }
    const int kind = PK[k];
    if (kind == 0) {
      PVY[k] = (PVY[k] * 245) >> 8;
      PVX[k] = (PVX[k] * 235) >> 8;
    } else if (kind == 1) {
      PVX[k] = sinq(PAGE[k] * 9 + k * 3000) >> 11;
      if (PY[k] - PS[k] <= (SURF + 1) << 8) {
        PLIFE[k] = 0;
        continue;
      }
    } else {
      PVY[k] += 5;
      if (PY[k] > (FLOOR << 8) - 64 && PVY[k] > 0) {
        PLIFE[k] = 0;
        continue;
      }
    }
    PX[k] += PVX[k];
    PY[k] += PVY[k];
  }
  tms += ms;
  if (tms >= TICK) {
    tms -= TICK;
    tk++;
    for (int p = 0; p < W * H; p++)
      if (CS[p] != 0 && CA[p] < 255) CA[p]++;
    bool gone = false;
    for (int i = 0; i < MAXR; i++)
      if (RS[i] >= 0 && tk >= RE[i]) {
        RS[i] = -1;
        gone = true;
      }
    for (int i = 0; i < MAXS; i++) {
      if (SST[i] != 4) continue;
      bool any = false;
      for (int t = 0; t < MAXT; t++)
        if (TST[t] != 0 && TSEED[t] == i) any = true;
      if (!any) SST[i] = 0;
    }
    if (gone) rebuild();
  }
}

static void prefill() {
  for (int k = 0; k < PREFILL; k++) step(STEP);
  filled = true;
}

void setup() {
  if (!CS) CS = (uint8_t*)PFMem::alloc((size_t)W * H);
  if (!CQ) CQ = (uint8_t*)PFMem::alloc((size_t)W * H);
  if (!CA) CA = (uint8_t*)PFMem::alloc((size_t)W * H);
  if (!CT) CT = (uint8_t*)PFMem::alloc((size_t)W * H);
  if (!R) R = (uint16_t*)PFMem::alloc((size_t)W * H * 2);
  if (!G) G = (uint16_t*)PFMem::alloc((size_t)W * H * 2);
  if (!B) B = (uint16_t*)PFMem::alloc((size_t)W * H * 2);
  if (!NX) NX = (int32_t*)PFMem::alloc((size_t)MAXT * MAXN * 4);
  if (!NY) NY = (int32_t*)PFMem::alloc((size_t)MAXT * MAXN * 4);
  if (!NR) NR = (int16_t*)PFMem::alloc((size_t)MAXT * MAXN * 2);
  if (!NB) NB = (int32_t*)PFMem::alloc((size_t)MAXT * MAXN * 4);
  if (!CS || !CQ || !CA || !CT || !R || !G || !B || !NX || !NY || !NR || !NB) return;
  buildTables();
  first = true;
  filled = false;
  tr = 0u;
  acc = 0;
  k1s = k2s = k3s = k4s = 0;
  tk = tms = dropT = 0;
  for (int p = 0; p < W * H; p++) {
    CS[p] = CQ[p] = CA[p] = CT[p] = 0;
    R[p] = G[p] = B[p] = 0;
  }
  for (int i = 0; i < MAXT * MAXN; i++) {
    NX[i] = NY[i] = NB[i] = 0;
    NR[i] = 0;
  }
  for (int t = 0; t < MAXT; t++) {
    TST[t] = TSALT[t] = TSEED[t] = TPAR[t] = TPN[t] = TN[t] = 0;
    TX[t] = TY[t] = TA[t] = TR[t] = TP[t] = TJET[t] = TJV[t] = TB[t] = 0;
    TLAST[t] = TAGE[t] = TBRK[t] = TSPR[t] = TSN[t] = 0;
  }
  for (int i = 0; i < MAXS; i++) {
    SST[i] = SX[i] = SSALT[i] = 0;
    SY[i] = SVY[i] = SSUP[i] = SSUP0[i] = SWAIT[i] = 0;
  }
  for (int i = 0; i < MAXR; i++) {
    RX0[i] = RY0[i] = RX1[i] = RY1[i] = RB[i] = RE[i] = RG[i] = 0;
    RR[i] = 0;
    RS[i] = -1;
  }
  fon = fn = 0;
  lg = 0;
  fpx = fpy = fphi = fom = 0;
  fsg = 1;
  for (int k = 0; k < NP; k++) {
    PK[k] = 0;
    PX[k] = PY[k] = PVX[k] = PVY[k] = PAGE[k] = PLIFE[k] = PS[k] = 0;
  }
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  built = true;
}

static void advance(float dt) {
  if (!built) return;
  const float k1 = silicate < -1.0f ? -1.0f : silicate > 1.0f ? 1.0f : silicate;
  const float k2 = seeds < 0.0f ? 0.0f : seeds > 4.0f ? 4.0f : seeds;
  const float k3 = bubbles < -1.0f ? -1.0f : bubbles > 1.0f ? 1.0f : bubbles;
  const float k4 = metals < -1.0f ? -1.0f : metals > 1.0f ? 1.0f : metals;
  tr += (uint32_t)(dt * 1000000.0f + 0.5f);
  uint32_t msu = tr / 1000u;
  if (msu > 100u) msu = 100u;
  tr -= (tr / 1000u) * 1000u;
  const int ms = (int)msu;
  const int t1 = PFMath::ifloor(k1 * 4096.0f);
  const int t2 = PFMath::ifloor(k2 * 4096.0f);
  const int t3 = PFMath::ifloor(k3 * 4096.0f);
  const int t4 = PFMath::ifloor(k4 * 4096.0f);
  if (first) {
    first = false;
    k1s = t1;
    k2s = t2;
    k3s = t3;
    k4s = t4;
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k2s += ((t2 - k2s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
  }
  if (!filled) prefill();
  acc += ms;
  while (acc >= STEP) {
    acc -= STEP;
    step(STEP);
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &silicate, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &seeds, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &bubbles, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &metals, -1.0f, 1.0f, 2.0f / 48.0f);
  advance(dt);
}

static inline void addp(int x, int y, int a, int r, int g, int b) {
  if (x < 0 || y < 0 || x >= W || y >= H || a <= 0) return;
  const int p = y * W + x;
  R[p] = (uint16_t)(R[p] + ((r * a) >> 8));
  G[p] = (uint16_t)(G[p] + ((g * a) >> 8));
  B[p] = (uint16_t)(B[p] + ((b * a) >> 8));
}

static void splat(int x, int y, int a, int r, int g, int b) {
  const int xi = x >> 8;
  const int yi = y >> 8;
  const int fx = x & 255;
  const int fy = y & 255;
  addp(xi, yi, ((256 - fx) * (256 - fy) * a) >> 16, r, g, b);
  addp(xi + 1, yi, (fx * (256 - fy) * a) >> 16, r, g, b);
  addp(xi, yi + 1, ((256 - fx) * fy * a) >> 16, r, g, b);
  addp(xi + 1, yi + 1, (fx * fy * a) >> 16, r, g, b);
}

static void bubble(int cx, int cy, int rb, int a) {
  if (rb < 160) rb = 160;
  const int x0 = (cx - rb) >> 8;
  const int x1 = (cx + rb) >> 8;
  const int y0 = (cy - rb) >> 8;
  const int y1 = (cy + rb) >> 8;
  const int ro = rb * rb;
  const int ri = (rb - 200) * (rb - 200);
  for (int y = y0; y <= y1; y++) {
    const int dy = (y << 8) + 128 - cy;
    for (int x = x0; x <= x1; x++) {
      const int dx = (x << 8) + 128 - cx;
      const int d2 = dx * dx + dy * dy;
      if (d2 > ro) continue;
      if (rb > 200 && d2 < ri)
        addp(x, y, a, 40, 46, 52);
      else
        addp(x, y, a, 230, 240, 250);
    }
  }
  addp((cx - (rb >> 1)) >> 8, (cy - (rb >> 1)) >> 8, a, 300, 300, 300);
}

static void paint(int ax, int ay, int bx, int by, int r, int s, int age) {
  if (r < 160) r = 160;
  const int dx = bx - ax;
  const int dy = by - ay;
  const int L = isqrt(dx * dx + dy * dy);
  int ux = 0;
  int uy = -4096;
  if (L > 0) {
    ux = (dx * 4096) / L;
    uy = (dy * 4096) / L;
  }
  int qx = -uy;
  int qy = ux;
  if (qx + qy < 0) {
    qx = -qx;
    qy = -qy;
  }
  const int rinv = (8 << 16) / r;
  const int r2 = r * r;
  int x0 = ((ax < bx ? ax : bx) - r) >> 8;
  int x1 = ((ax > bx ? ax : bx) + r) >> 8;
  int y0 = ((ay < by ? ay : by) - r) >> 8;
  int y1 = ((ay > by ? ay : by) + r) >> 8;
  if (x0 < 0) x0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y0 < 0) y0 = 0;
  if (y1 > FLOOR - 1) y1 = FLOOR - 1;
  const int ci = s * 64 + AB[age];
  for (int y = y0; y <= y1; y++) {
    const int cy = (y << 8) + 128 - ay;
    for (int x = x0; x <= x1; x++) {
      const int cx = (x << 8) + 128 - ax;
      const int along = (cx * ux + cy * uy) >> 12;
      const int perp = (cx * qx + cy * qy) >> 12;
      int d2;
      if (along < 0)
        d2 = cx * cx + cy * cy;
      else if (along > L) {
        const int ex = cx - dx;
        const int ey = cy - dy;
        d2 = ex * ex + ey * ey;
      } else
        d2 = perp * perp;
      if (d2 > r2) continue;
      int q = (perp * rinv) >> 16;
      if (q < -8) q = -8;
      if (q > 8) q = 8;
      const int sh = SH[q + 8];
      const int p = y * W + x;
      R[p] = (uint16_t)((CR[ci] * sh) >> 8);
      G[p] = (uint16_t)((CG[ci] * sh) >> 8);
      B[p] = (uint16_t)((CB[ci] * sh) >> 8);
    }
  }
}

// whether a neighbouring cell belongs to another plant or fall that stands in front of this one
static inline bool front(int q, int id, int a) {
  return CS[q] != 0 && CT[q] != id && (CA[q] < a || (CA[q] == a && CT[q] < id));
}

static inline bool behind(int p, int x, int y) {
  const int id = CT[p];
  const int a = CA[p];
  return (x > 0 && front(p - 1, id, a)) || (x < W - 1 && front(p + 1, id, a)) || (y > 0 && front(p - W, id, a)) || (y < H - 1 && front(p + W, id, a));
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !CS || !R) {
    PFCanvas::present();
    return;
  }
  if (!filled) advance(0.0f);
  const int haze = (k1s + 4096) >> 7;
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int p = y * W + x;
      int r, g, b;
      if (y < SURF) {
        r = 3;
        g = 3;
        b = 5;
      } else if (y == SURF) {
        const int e = x < 4 ? 4 - x : x > 59 ? x - 59 : 0;
        r = 70 + e * 20;
        g = 80 + e * 20;
        b = 92 + e * 20;
      } else if (y < FLOOR) {
        const int lx = x < 24 ? 24 - x : 0;
        r = 8 + (lx >> 2) + ((haze * 6) >> 6);
        g = 11 + (lx >> 2) + ((haze * 4) >> 6);
        b = 15 + (lx >> 2);
        if (y == SURF + 1) {
          r += 22;
          g += 26;
          b += 30;
        }
      } else {
        const int tx = TEX[(x * 7 + y * 31) & 255];
        const int d = (y - FLOOR) * 3;
        r = 92 + tx * 3 - d;
        g = 84 + tx * 3 - d;
        b = 70 + tx * 2 - d;
        if (y == FLOOR) {
          r += 18;
          g += 16;
          b += 12;
        }
      }
      const int s = CS[p];
      if (s != 0) {
        const int ci = (s - 1) * 64 + AB[CA[p]];
        int sh = SH[CQ[p]];
        // where another plant stands in front, a thin dark seam
        if (behind(p, x, y)) sh = (sh * 80) >> 8;
        r += (CR[ci] * sh) >> 8;
        g += (CG[ci] * sh) >> 8;
        b += (CB[ci] * sh) >> 8;
      }
      R[p] = (uint16_t)r;
      G[p] = (uint16_t)g;
      B[p] = (uint16_t)b;
    }
  }
  if (fon != 0) {
    const int a = fsg * fphi;
    const int c = cosq(a);
    const int s = sinq(a);
    int px = 0;
    int py = 0;
    for (int k = 0; k < fn; k++) {
      const int x = fallX(k, c, s);
      const int y = fallY(k, c, s);
      if (FL[k] != 0) paint(px, py, x, y, FR[k], FS[k], ageOf(FB[k]));
      px = x;
      py = y;
    }
  }
  for (int t = 0; t < MAXT; t++) {
    if (TST[t] != 1 || TB[t] <= 0) continue;
    const int rb = TB[t];
    const int cx = TX[t] + ((cosq(TA[t]) * ((rb * 3) >> 2)) >> 14);
    const int cy = TY[t] + ((sinq(TA[t]) * ((rb * 3) >> 2)) >> 14);
    bubble(cx, cy, rb, 200);
  }
  for (int i = 0; i < MAXS; i++) {
    const int ss = SST[i];
    if (ss == 0) continue;
    const int sl = SSALT[i];
    const int sup = ss == 4 ? 0 : ss == 3 ? (SSUP[i] << 8) / SSUP0[i] : 256;
    const int hw = 1 + ((sup * 2) >> 8);
    const int hh = 1 + ((sup * 2) >> 8);
    const int cx = SX[i];
    const int by = SY[i] >> 8;
    for (int dy = 0; dy < hh; dy++) {
      const int w = hw - (dy >> 1);
      for (int dx = -w; dx <= w; dx++) {
        const int lit = dx < 0 ? 330 : dx == 0 ? 260 : 170;
        const int x = cx + dx;
        const int y = by - dy;
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        const int p = y * W + x;
        R[p] = (uint16_t)((SALT[sl][0] * lit) >> 8);
        G[p] = (uint16_t)((SALT[sl][1] * lit) >> 8);
        B[p] = (uint16_t)((SALT[sl][2] * lit) >> 8);
      }
    }
  }
  for (int k = 0; k < NP; k++) {
    if (PLIFE[k] <= 0) continue;
    const int f = 256 - (PAGE[k] << 8) / PLIFE[k];
    const int kind = PK[k];
    if (kind == 0) {
      const int sl = PS[k];
      splat(PX[k], PY[k], (f * 110) >> 8, SALT[sl][0], SALT[sl][1], SALT[sl][2]);
    } else if (kind == 1)
      bubble(PX[k], PY[k], PS[k], 150);
    else
      splat(PX[k], PY[k], f, 150, 136, 112);
  }
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int p = y * W + x;
      int r = R[p];
      int g = G[p];
      int b = B[p];
      if (r > 1023) r = 1023;
      if (g > 1023) g = 1023;
      if (b > 1023) b = 1023;
      PFCanvas::setPixel(x, y, TM[r], TM[g], TM[b]);
    }
  }
  PFCanvas::present();
}
}  // namespace Waterglass
