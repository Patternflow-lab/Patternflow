// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Wimshurst
// Author:  patternflow-lab
// Lineage: the Wimshurst influence machine (James Wimshurst, 1880s, years from memory); the sector charge model and the drawing original, pattern round 351
// Twin:    incoming/pattern-study/patterns/wimshurst.js (the JavaScript is the source of truth)
//
// The device's copy of Wimshurst, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A model step is 1/61 s and touches at most 24 sectors a disc: two bar
// inductions, four comb pulls, one neighbour pass and one leakage pass, all on
// small integers, and now and then one trace. A spark adds a fade over its
// 64 by 66 LED layers every step while it lives, about 0.6 s a strike. A frame
// colours each LED of the discs' ring from one table of its angle and radius,
// two sector reads and no division, then draws the two bar lines, the soft
// glows, two jars, two brass balls and the spark into a 24 KB frame, and copies
// it out. setup() builds the palette with integers and the ring table with
// sqrtf and atan2f once, and takes the ring table and the frame from PFMem; the
// sine is a quarter table written out as numbers, so no libm call runs after
// setup() and the statics come to about 13 KB. The first update runs 14 s of
// model steps (856) so the opening has history; the clocks are 32-bit integers
// that wrap by themselves, and every random number is one esp_random() in the
// order the JavaScript draws Math.random().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Wimshurst {
const char* NAME = "Wimshurst";
const char* const KNOB_LABELS[4] = {"Sectors", "Crossbar", "Gap", "Jars"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int STEP_US = 16384;  // one model step, 1/61 s
constexpr int MAXSTEP = 6;
constexpr int PRE_STEPS = 856;  // 14 s
constexpr int NMAX = 24;
constexpr int CX = 32, CY = 34;  // disc centre, LED
constexpr int RIN8 = 92, ROUT8 = 228;  // foil band, Q3 LED
constexpr int LO = 11141, HI = 65536 - 11141;  // foil edges inside a sector, of 65536
constexpr int GAM = 12743;  // each bar's angle from the comb axis at the symmetric position, 70 degrees
constexpr int SY0 = 62;  // the spark's rows start here
constexpr int SH = H - SY0;
constexpr int YG = 84;  // the gap's row
constexpr int BALL8 = 666;  // brass ball radius, Q8 LED
constexpr int JY0 = 88, JY1 = 121;  // jar glass rows
constexpr int JXL = 3, JXR = 51, JW = 10;  // jar glass columns

// knobs, opening where the Lab opens them
float sectors = 8.0f;
float crossbar = 2.0f;
float gapLen = 9.0f;
float jarsK = 0.06f;

// a quarter of the sine, Q14, written out
const int16_t QS[257] = {
    0, 101, 201, 302, 402, 503, 603, 704, 804, 904, 1005, 1105, 1205, 1306, 1406, 1506,
    1606, 1706, 1806, 1906, 2006, 2105, 2205, 2305, 2404, 2503, 2603, 2702, 2801, 2900, 2999, 3098,
    3196, 3295, 3393, 3492, 3590, 3688, 3786, 3883, 3981, 4078, 4176, 4273, 4370, 4467, 4563, 4660,
    4756, 4852, 4948, 5044, 5139, 5235, 5330, 5425, 5520, 5614, 5708, 5803, 5897, 5990, 6084, 6177,
    6270, 6363, 6455, 6547, 6639, 6731, 6823, 6914, 7005, 7096, 7186, 7276, 7366, 7456, 7545, 7635,
    7723, 7812, 7900, 7988, 8076, 8163, 8250, 8337, 8423, 8509, 8595, 8680, 8765, 8850, 8935, 9019,
    9102, 9186, 9269, 9352, 9434, 9516, 9598, 9679, 9760, 9841, 9921, 10001, 10080, 10159, 10238, 10316,
    10394, 10471, 10549, 10625, 10702, 10778, 10853, 10928, 11003, 11077, 11151, 11224, 11297, 11370, 11442, 11514,
    11585, 11656, 11727, 11797, 11866, 11935, 12004, 12072, 12140, 12207, 12274, 12340, 12406, 12472, 12537, 12601,
    12665, 12729, 12792, 12854, 12916, 12978, 13039, 13100, 13160, 13219, 13279, 13337, 13395, 13453, 13510, 13567,
    13623, 13678, 13733, 13788, 13842, 13896, 13949, 14001, 14053, 14104, 14155, 14206, 14256, 14305, 14354, 14402,
    14449, 14497, 14543, 14589, 14635, 14680, 14724, 14768, 14811, 14854, 14896, 14937, 14978, 15019, 15059, 15098,
    15137, 15175, 15213, 15250, 15286, 15322, 15357, 15392, 15426, 15460, 15493, 15525, 15557, 15588, 15619, 15649,
    15679, 15707, 15736, 15763, 15791, 15817, 15843, 15868, 15893, 15917, 15941, 15964, 15986, 16008, 16029, 16049,
    16069, 16088, 16107, 16125, 16143, 16160, 16176, 16192, 16207, 16221, 16235, 16248, 16261, 16273, 16284, 16295,
    16305, 16315, 16324, 16332, 16340, 16347, 16353, 16359, 16364, 16369, 16373, 16376, 16379, 16381, 16383, 16384,
    16384
};
int16_t SIN[1024];
const int CAPS[10] = {26, 34, 46, 62, 82, 104, 130, 160, 190, 190};
uint8_t PAL[256 * 3];
const int SHADE[8] = {150, 200, 235, 255, 255, 235, 200, 150};
int HB[19];

// the discs' LED: where they are, their angle in 65536 a turn, their radius in eighths and the radial cover
int discN = 0;
uint16_t* discIdx = nullptr;  // from PFMem
uint16_t* discAng = nullptr;
uint8_t* discR8 = nullptr;
uint8_t* discRA = nullptr;
uint8_t* fb = nullptr;  // from PFMem

bool ready = false;
int acc = 0;
int ns = 0;
int32_t QA[NMAX], QB[NMAX], TA[NMAX], TB[NMAX];
int JL = 0, JR = 0;
uint32_t oA = 0x2f3a1c55u, oB = 0x9c41e7a3u;
int dA = 0, dB = 0;
uint32_t cs1 = 0x1b873593u, cs2 = 0x5bd1e995u, cs3 = 0x85ebca6bu, cs4 = 0xc2b2ae35u;
int dq = 0, gq = 0, cap = 11;
int gain = 563, qm = 1000, jit = 256, lockN = 0, flash = 0;
int flow[6];
int live = 0, restrike = -1;
int px[17], py[17];
int nb = 0, bx[9], by[9];
uint8_t core[W * SH];
uint8_t halo[W * SH];
int vthr = 1;

static inline int clampi(int v, int a, int b) { return v < a ? a : v > b ? b : v; }
static inline int maxi(int a, int b) { return a > b ? a : b; }
static inline int mini(int a, int b) { return a < b ? a : b; }
static inline int absi(int a) { return a < 0 ? -a : a; }

// a ramp of colour stops {r, g, b, brightness}
static int ramp(const int (*st)[4], int n, int b, int c) {
  for (int s = 1; s < n; s++)
    if (b <= st[s][3]) return st[s - 1][c] + (((st[s][c] - st[s - 1][c]) * (b - st[s - 1][3])) / (st[s][3] - st[s - 1][3]));
  return st[n - 1][c];
}

static void reset() {
  ready = false;
  acc = 0;
  ns = 0;
  for (int i = 0; i < NMAX; i++) QA[i] = QB[i] = TA[i] = TB[i] = 0;
  JL = JR = 0;
  oA = 0x2f3a1c55u;
  oB = 0x9c41e7a3u;
  dA = dB = 0;
  cs1 = 0x1b873593u;
  cs2 = 0x5bd1e995u;
  cs3 = 0x85ebca6bu;
  cs4 = 0xc2b2ae35u;
  dq = gq = 0;
  cap = 11;
  gain = 563;
  qm = 1000;
  jit = 256;
  lockN = 0;
  flash = 0;
  for (int k = 0; k < 6; k++) flow[k] = 0;
  live = 0;
  restrike = -1;
  nb = 0;
  for (int i = 0; i < 17; i++) px[i] = py[i] = 0;
  for (int i = 0; i < 9; i++) bx[i] = by[i] = 0;
  for (int i = 0; i < W * SH; i++) core[i] = halo[i] = 0;
  vthr = 1;
}

void setup() {
  for (int i = 0; i < 1024; i++) {
    const int q = i >> 8, j = i & 255;
    SIN[i] = q == 0 ? QS[j] : q == 1 ? QS[256 - j] : q == 2 ? -QS[j] : -QS[256 - j];
  }
  for (int d = 0; d < 19; d++) HB[d] = maxi(0, 255 - 21 * d);
  // charge palette: index 128 is none, up is positive amber, down is negative ice-blue
  static const int AM[5][4] = {{34, 24, 18, 0}, {112, 64, 10, 60}, {255, 160, 24, 165}, {255, 212, 100, 232}, {255, 240, 196, 255}};
  static const int BL[5][4] = {{24, 30, 46, 0}, {14, 60, 130, 70}, {40, 150, 255, 170}, {140, 215, 255, 235}, {225, 245, 255, 255}};
  static const int NEUTRAL[3] = {26, 30, 40};
  for (int i = 0; i < 256; i++) {
    const int k = i >= 128 ? i - 128 : 128 - i;
    const int b = (k * (254 - k) * 255) / 16129;  // 1 - (1 - v)^2 of v = k/127
    const int (*st)[4] = i >= 128 ? AM : BL;
    for (int c = 0; c < 3; c++) PAL[i * 3 + c] = (uint8_t)(k == 0 ? NEUTRAL[c] : ramp(st, 5, b, c));
  }
  // the ring of LED the discs cover
  int n = 0;
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const float dx = (float)x + 0.5f - (float)CX, dy = (float)y + 0.5f - (float)CY;
      const int r8 = PFMath::ifloor(sqrtf(dx * dx + dy * dy) * 8.0f + 0.5f);
      if (r8 > RIN8 - 8 && r8 < ROUT8 + 8) n++;
    }
  if (!discIdx) {
    discIdx = (uint16_t*)PFMem::alloc(n * 2);
    discAng = (uint16_t*)PFMem::alloc(n * 2);
    discR8 = (uint8_t*)PFMem::alloc(n);
    discRA = (uint8_t*)PFMem::alloc(n);
  }
  if (!fb) fb = (uint8_t*)PFMem::alloc(W * H * 3);
  discN = n;
  n = 0;
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const float dx = (float)x + 0.5f - (float)CX, dy = (float)y + 0.5f - (float)CY;
      const int r8 = PFMath::ifloor(sqrtf(dx * dx + dy * dy) * 8.0f + 0.5f);
      if (r8 > RIN8 - 8 && r8 < ROUT8 + 8) {
        discIdx[n] = (uint16_t)(y * W + x);
        discAng[n] = (uint16_t)(PFMath::ifloor((atan2f(dy, dx) / 6.2831853f) * 65536.0f + 0.5f) & 65535);
        discR8[n] = (uint8_t)r8;
        discRA[n] = (uint8_t)((clampi((r8 - (RIN8 - 8)) * 16, 0, 255) * clampi((ROUT8 + 8 - r8) * 16, 0, 255)) >> 8);
        n++;
      }
    }
  reset();
}

// ---- the model ----

// a neutraliser bar over disc Q, whose sectors turn with phase ph in direction dir (+1 or -1), facing the sectors of Qo
static void bar(int32_t* Q, int ph, int dir, const int32_t* Qo, int pho, int diro, int e1, int e2, int k) {
  const int p1 = ((e1 - dir * ph) & 65535) * ns, p2 = ((e2 - dir * ph) & 65535) * ns;
  const int u1 = p1 & 65535, u2 = p2 & 65535;
  if (u1 < LO || u1 >= HI || u2 < LO || u2 >= HI) return;  // a brush off the foil
  const int i1 = p1 >> 16, i2 = p2 >> 16;
  const int j1 = (((e1 - diro * pho) & 65535) * ns) >> 16, j2 = (((e2 - diro * pho) & 65535) * ns) >> 16;
  const int S = Q[i1] + Q[i2];
  const int D = Qo[j1] - Qo[j2];
  const int T1 = (S * 256 - gain * D) / 512;
  const int d1 = (T1 - Q[i1]) / 2;
  Q[i1] += d1;
  Q[i2] -= d1;
  const int a = absi(d1);
  if (a > flow[k]) flow[k] = a;
}

// a comb at angle e takes from disc Q's sector, to jar charge J
static int comb(int32_t* Q, int ph, int dir, int e, int J) {
  const int C = cap;
  const int p = ((e - dir * ph) & 65535) * ns;
  const int u = p & 65535;
  if (u < LO || u >= HI) return J;
  const int i = p >> 16;
  const int t = (Q[i] * C - J) / (4 * C);
  Q[i] -= t;
  return J + t;
}

// each sector gives a share of the difference to its two neighbours round the ring, from Q into T
static void creep(const int32_t* Q, int32_t* T, int dv) {
  for (int i = 0; i < ns; i++) {
    const int l = Q[i == 0 ? ns - 1 : i - 1], r = Q[i == ns - 1 ? 0 : i + 1];
    T[i] = Q[i] + ((l + r - 2 * Q[i]) / dv);
  }
}

static void tip(int x16, int y16, int a) {
  const int cx = x16 >> 4, cy = y16 >> 4;
  for (int dy = -3; dy <= 3; dy++)
    for (int dx = -3; dx <= 3; dx++) {
      const int x = cx + dx, y = cy + dy;
      if (x < 0 || x >= W || y < SY0 || y >= H) continue;
      const int v = (HB[dx * dx + dy * dy] * a) >> 9;
      const int i = (y - SY0) * W + x;
      halo[i] = (uint8_t)mini(255, halo[i] + v);
    }
}

static void seg(int x0, int y0, int x1, int y1, int a, int ha) {
  const int ax = x1 - x0, ay = y1 - y0;
  const int n = (maxi(absi(ax), absi(ay)) >> 3) + 1;  // a sample every half LED
  for (int s = 0; s <= n; s++) {
    const int x = x0 + (ax * s) / n, y = y0 + (ay * s) / n;
    // core: a bilinear splat, keep the brightest
    const int tx = x - 8, ty = y - 8;
    const int xi = tx >> 4, yi = ty >> 4, fx = tx & 15, fy = ty & 15;
    for (int k = 0; k < 4; k++) {
      const int qx = xi + (k & 1), qy = yi + (k >> 1);
      if (qx < 0 || qx >= W || qy < SY0 || qy >= H) continue;
      const int w = mini(255, ((k & 1 ? fx : 16 - fx) * (k >> 1 ? fy : 16 - fy) * a) >> 8);
      const int i = (qy - SY0) * W + qx;
      if (w > core[i]) core[i] = (uint8_t)w;
    }
    // halo: a soft blob every other sample
    if (!(s & 1)) {
      const int cx = x >> 4, cy = y >> 4;
      for (int dy = -3; dy <= 3; dy++)
        for (int dx = -3; dx <= 3; dx++) {
          const int qx = cx + dx, qy = cy + dy;
          if (qx < 0 || qx >= W || qy < SY0 || qy >= H) continue;
          const int v = (HB[dx * dx + dy * dy] * ha) >> 8;
          if (v == 0) continue;
          const int i = (qy - SY0) * W + qx;
          halo[i] = (uint8_t)mini(255, halo[i] + ((v * a) >> 8));
        }
    }
  }
}

// draw the stored path into the spark layers at strength a of 256
static void strike(int a) {
  for (int s = 0; s < 16; s++) seg(px[s], py[s], px[s + 1], py[s + 1], a, 24);
  for (int b = 0; b < nb; b++) {
    const int o = b * 3;
    seg(bx[o], by[o], bx[o + 1], by[o + 1], (a * 190) >> 8, 26);
    seg(bx[o + 1], by[o + 1], bx[o + 2], by[o + 2], (a * 140) >> 8, 20);
  }
  // the ball tips flash
  tip(px[0], py[0], a);
  tip(px[16], py[16], a);
}

// one midpoint of the path, displaced by a third to the whole of amp
static void mid(int a, int b, int c, int amp) {
  const uint32_t r = esp_random();
  const int v = (int)(r >> 16);
  const int m = (((v & 32767) + 16384) * amp) / 49152;
  px[b] = ((px[a] + px[c]) >> 1) + ((((int)(r & 65535u) - 32768) * (amp >> 1)) >> 15);
  py[b] = ((py[a] + py[c]) >> 1) + ((v & 32768) ? m : -m);
}

static void fire() {
  const int C = cap;
  const uint32_t r1 = esp_random(), r2 = esp_random(), r3 = esp_random();
  jit = 205 + (int)(((r1 >> 24) * 102u) >> 8);
  // the jars keep a few percent, the discs keep less the more energy the spark carried
  const int resJ = (int)(((r2 >> 24) * 38u) >> 8);
  JL = (JL * resJ) / 256;
  JR = (JR * resJ) / 256;
  const int en = (C * gq * gq) >> 12;  // capacity times gap squared
  int keep = (250 * 120) / (120 + en);
  keep = (keep * (160 + (int)((r3 >> 24) >> 1))) >> 8;  // a spread of 0.62 to 1.12
  const int flip = (int)((r3 >> 8) & 255u) < 52 ? -1 : 1;
  for (int i = 0; i < ns; i++) {
    QA[i] = (QA[i] * keep * flip) / 256;
    QB[i] = (QB[i] * keep * flip) / 256;
  }
  lockN = 26 + (int)((r1 >> 8) & 31u);
  flash = 255;
  // the path: a ball surface each side, sixteen segments, displaced by halves
  const int gap = gq;  // Q4 LED
  const int x0 = (32 * 16) - (gap >> 1), x1 = (32 * 16) + (gap >> 1), yc = YG * 16 + 8;
  px[0] = x0;
  py[0] = yc;
  px[16] = x1;
  py[16] = yc;
  int amp = (gap * 66) >> 8;  // Q4 LED
  for (int span = 8; span >= 1; span >>= 1) {
    for (int a = 0; a < 16; a += span * 2) mid(a, a + span, a + span * 2, amp);
    amp = (amp * 5) >> 3;
  }
  // forks
  const int nfk = gap >= 27 * 16 ? 3 : gap >= 22 * 16 ? 2 : gap >= 15 * 16 ? 1 : 0;
  nb = nfk;
  for (int b = 0; b < nfk; b++) {
    const uint32_t r = esp_random();
    const int k = 1 + (int)(r & 255u) % 15;
    const int up = (r >> 8) & 1u ? -1 : 1;
    const int len = 56 + (int)(((r >> 9) & 63u) << 1);  // Q4, 3.5 to 7.5 LED
    const int sx = (int)((r >> 16) & 255u) - 128;  // sideways drift, Q4
    bx[b * 3] = px[k];
    by[b * 3] = py[k];
    bx[b * 3 + 1] = px[k] + (sx >> 1) + (((int)(r >> 24) - 128) >> 1);
    by[b * 3 + 1] = py[k] + up * (len >> 1);
    bx[b * 3 + 2] = bx[b * 3 + 1] + sx + (((int)((r >> 20) & 15u) - 8) * 6);
    by[b * 3 + 2] = by[b * 3 + 1] + up * (len >> 1) + 8;
  }
  strike(256);
  restrike = 6;
  live = 1;
}

static void step() {
  // clocks
  cs1 += (uint32_t)STEP_US * 91u;  // 47 s
  cs2 += (uint32_t)STEP_US * 52u;  // 83 s
  cs3 += (uint32_t)STEP_US * 70u;  // 61 s
  cs4 += (uint32_t)STEP_US * 39u;  // 109 s
  const int wA = 256 + ((SIN[cs1 >> 22] * 18) >> 14) + ((SIN[cs2 >> 22] * 12) >> 14);
  const int wB = 256 + ((SIN[cs3 >> 22] * 16) >> 14) + ((SIN[cs4 >> 22] * 14) >> 14);
  dA = ((((STEP_US * 2147) >> 4) * wA) >> 4);
  dB = ((((STEP_US * 1847) >> 4) * wB) >> 4);
  oA += (uint32_t)dA;
  oB += (uint32_t)dB;
  qm = 880 + ((SIN[((cs2 >> 22) ^ 0x155u) & 1023u] * 70) >> 14) + ((SIN[((cs4 >> 22) ^ 0x2aau) & 1023u] * 50) >> 14);
  gain = 563 + ((SIN[((cs3 >> 22) ^ 0x0f0u) & 1023u] * 50) >> 14);

  const int pa = (int)(oA >> 16), pb = (int)(oB >> 16);
  const int F1 = (GAM + dq) & 65535, F2 = (F1 + 32768) & 65535;
  const int R1 = (32768 - GAM + dq) & 65535, R2 = (R1 + 32768) & 65535;

  // the traces: a chance charge on some sector
  const uint32_t r = esp_random();
  if ((r & 7u) == 0) {
    const uint32_t r2 = esp_random();
    const int s = (int)((r2 >> 4) & 4095u) % ns;
    const int amp = 40 + (int)((r2 >> 16) % 140u);
    const int v = (r2 >> 1) & 1u ? amp : -amp;
    if (r2 & 1u) QA[s] += v;
    else QB[s] += v;
  }

  // the neutraliser bars: the front one joins two sectors of disc A, the rear one two of disc B
  bar(QA, pa, 1, QB, pb, -1, F1, F2, 0);
  bar(QB, pb, -1, QA, pa, 1, R1, R2, 2);

  // the combs, on the axis: right at 0, left at half a turn
  JR = comb(QA, pa, 1, 0, JR);
  JR = comb(QB, pb, -1, 0, JR);
  JL = comb(QA, pa, 1, 32768, JL);
  JL = comb(QB, pb, -1, 32768, JL);

  // charge creeps across the glass between neighbouring sectors: the fewer the sectors, the slower
  const int dv = maxi(10, (16 * 144) / (ns * ns));
  creep(QA, TA, dv);
  creep(QB, TB, dv);

  // leakage and the corona cap
  for (int i = 0; i < ns; i++) {
    int a = TA[i], b = TB[i];
    a -= a / 64;
    b -= b / 64;
    QA[i] = a > qm ? qm : a < -qm ? -qm : a;
    QB[i] = b > qm ? qm : b < -qm ? -qm : b;
  }
  for (int k = 0; k < 6; k++) flow[k] -= flow[k] >> 3;

  flash -= flash >> 3;

  // the spark fades
  if (live) {
    if (restrike >= 0 && --restrike == 0) strike(150);
    int any = 0;
    for (int i = 0; i < W * SH; i++) {
      const int c = core[i], h = halo[i];
      if (c | h) {
        core[i] = (uint8_t)((c * 196) >> 8);
        halo[i] = (uint8_t)((h * 232) >> 8);
        any = 1;
      }
    }
    if (!any && restrike < 0) live = 0;
  }
  // the gap
  if (lockN > 0) lockN--;
  else {
    const int V = JR - JL;
    const int c = 416 + (((gq - 144) * 40) >> 4);  // 0.10 of the cap at 9 LED, 0.31 at 30
    const int vb = (((qm * c) >> 12) * jit) >> 8;
    vthr = vb * cap;
    if (absi(V) >= vthr) fire();
  }
}

static void retune() {
  const int n = clampi(PFMath::ifloor(sectors + 0.5f), 6, NMAX);
  const float deg = PFMath::clamp(crossbar, -45.0f, 45.0f);
  const float gap = PFMath::clamp(gapLen, 9.0f, 30.0f);
  const float jars = PFMath::clamp(jarsK, 0.0f, 1.0f);
  dq = PFMath::ifloor(deg * 182.0444f + 0.5f);
  gq = PFMath::ifloor(gap * 16.0f + 0.5f);
  const int ju = PFMath::ifloor(jars * 8.0f * 256.0f);
  const int ji = ju >> 8, jf = ju & 255;
  cap = CAPS[ji] + (((CAPS[ji + 1] - CAPS[ji]) * jf) >> 8);
  if (n != ns) {
    ns = n;
    for (int i = 0; i < NMAX; i++) QA[i] = QB[i] = 0;
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &sectors, 8.0f, 24.0f, 16.0f / 48.0f);
  PFParams::apply(input, 1, &crossbar, -45.0f, 45.0f, 90.0f / 48.0f);
  PFParams::apply(input, 2, &gapLen, 9.0f, 30.0f, 21.0f / 48.0f);
  PFParams::apply(input, 3, &jarsK, 0.0f, 1.0f, 1.0f / 48.0f);
  retune();
  if (!ready) {
    ready = true;
    for (int i = 0; i < PRE_STEPS; i++) step();
  }
  acc += (int)(dt * 1000000.0f + 0.5f);
  int n = 0;
  while (acc >= STEP_US && n < MAXSTEP) {
    acc -= STEP_US;
    step();
    n++;
  }
  if (acc >= STEP_US) acc = 0;
}

// ---- the picture ----

// additive soft disc: centre (cx8, cy8) and radius r8 in Q8 LED, colour, strength amt of 256
static void glow(int cx8, int cy8, int r8, int cr, int cg, int cb, int amt) {
  if (amt <= 0) return;
  const int r2 = (r8 * r8) >> 8;
  const int iv = (1 << 24) / r2;
  const int x0 = maxi(0, (cx8 - r8) >> 8), x1 = mini(W - 1, (cx8 + r8) >> 8);
  const int y0 = maxi(0, (cy8 - r8) >> 8), y1 = mini(H - 1, (cy8 + r8) >> 8);
  for (int y = y0; y <= y1; y++) {
    const int dy = (y << 8) + 128 - cy8;
    for (int x = x0; x <= x1; x++) {
      const int dx = (x << 8) + 128 - cx8;
      const int d2 = (dx * dx + dy * dy) >> 8;
      if (d2 >= r2) continue;
      const int u = 256 - ((d2 * iv) >> 16);
      const int a = (((u * u) >> 8) * amt) >> 8;
      const int p = (y * W + x) * 3;
      const int r = fb[p] + ((cr * a) >> 8), g = fb[p + 1] + ((cg * a) >> 8), b = fb[p + 2] + ((cb * a) >> 8);
      fb[p] = (uint8_t)(r > 255 ? 255 : r);
      fb[p + 1] = (uint8_t)(g > 255 ? 255 : g);
      fb[p + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
}

// a thin line through the disc centre at angle ang (65536 a turn), a bilinear splat every half LED
static void line(int ang, int cr, int cg, int cb, int amt) {
  const int idx = ang >> 6;
  const int c = SIN[(idx + 256) & 1023], s = SIN[idx];
  for (int t = -62; t <= 62; t++) {
    const int x8 = CX * 256 + ((c * t * 128) >> 14) - 128, y8 = CY * 256 + ((s * t * 128) >> 14) - 128;
    const int xi = x8 >> 8, yi = y8 >> 8, fx = x8 & 255, fy = y8 & 255;
    for (int k = 0; k < 4; k++) {
      const int qx = xi + (k & 1), qy = yi + (k >> 1);
      if (qx < 0 || qx >= W || qy < 0 || qy >= H) continue;
      const int w = ((((k & 1 ? fx : 256 - fx) * (k >> 1 ? fy : 256 - fy)) >> 8) * amt) >> 9;
      const int p = (qy * W + qx) * 3;
      const int r = fb[p] + ((cr * w) >> 8), g = fb[p + 1] + ((cg * w) >> 8), b = fb[p + 2] + ((cb * w) >> 8);
      fb[p] = (uint8_t)(r > 255 ? 255 : r);
      fb[p + 1] = (uint8_t)(g > 255 ? 255 : g);
      fb[p + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
}

// a glass jar at column x0 filled to f of 256 with charge J
static void jar(int x0, int J, int f, int fl) {
  const int hin = JY1 - JY0 - 1;
  const int hh = f * hin;  // Q8 rows
  const int sgn = J >= 0 ? 1 : -1;
  for (int y = JY0; y <= JY1; y++) {
    const int ri = JY1 - 1 - y;  // rows up from the floor
    for (int x = x0; x < x0 + JW; x++) {
      const bool wall = x == x0 || x == x0 + JW - 1 || y == JY1;
      if ((y == JY1) && (x == x0 || x == x0 + JW - 1)) continue;
      const int p = (y * W + x) * 3;
      int r = 0, g = 0, b = 0;
      if (wall) {
        r = 34;
        g = 50;
        b = 70;
      } else {
        const int cov = clampi(hh - ri * 256, 0, 256);
        if (cov > 0) {
          const int v = 40 + ((ri * 87) / hin);
          const int k = 128 + sgn * clampi(v, 0, 127);
          const int sh = SHADE[x - x0 - 1];
          r = (PAL[k * 3] * sh * cov) >> 16;
          g = (PAL[k * 3 + 1] * sh * cov) >> 16;
          b = (PAL[k * 3 + 2] * sh * cov) >> 16;
          if (cov < 256 || (ri + 1) * 256 > hh) {
            // the surface
            r += (90 * cov) >> 8;
            g += (90 * cov) >> 8;
            b += (90 * cov) >> 8;
          }
        }
      }
      if (fl > 4) {
        r += (fl * 150) >> 10;
        g += (fl * 110) >> 10;
        b += (fl * 255) >> 10;
      }
      fb[p] = (uint8_t)(r > 255 ? 255 : r);
      fb[p + 1] = (uint8_t)(g > 255 ? 255 : g);
      fb[p + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
}

static void put(int x, int y, int r, int g, int b, int fl) {
  const int p = (y * W + x) * 3;
  r += (fl * 150) >> 9;
  g += (fl * 110) >> 9;
  b += (fl * 255) >> 9;
  fb[p] = (uint8_t)mini(255, fb[p] + r);
  fb[p + 1] = (uint8_t)mini(255, fb[p + 1] + g);
  fb[p + 2] = (uint8_t)mini(255, fb[p + 2] + b);
}

// the brass wire from a jar's knob up to the gap's row and along it to a ball
static void rod(int xk, int xb, int fl) {
  const int lo = mini(xk, xb), hi = maxi(xk, xb);
  for (int y = YG; y < JY0; y++) put(xk, y, 84, 60, 22, fl);
  for (int x = lo; x <= hi; x++) put(x, YG, 84, 60, 22, fl);
}

// a brass ball of radius 2.6 LED, lit from the upper left
static void ball(int cx8, int cy8, int fl) {
  const int r8 = BALL8;
  const int r2 = (r8 * r8) >> 8;
  const int iv = (128 << 16) / r8;
  const int x0 = maxi(0, (cx8 - r8 - 256) >> 8), x1 = mini(W - 1, (cx8 + r8 + 256) >> 8);
  const int y0 = maxi(0, (cy8 - r8 - 256) >> 8), y1 = mini(H - 1, (cy8 + r8 + 256) >> 8);
  for (int y = y0; y <= y1; y++) {
    const int dy = (y << 8) + 128 - cy8;
    for (int x = x0; x <= x1; x++) {
      const int dx = (x << 8) + 128 - cx8;
      const int d2 = (dx * dx + dy * dy) >> 8;
      const int cov = clampi((((r2 - d2) * iv) >> 16) + 128, 0, 256);
      if (cov == 0) continue;
      const int q = ((-(3 * dx + 4 * dy)) * 51) / r8;
      const int sh = clampi(175 + ((q * 85) >> 8), 70, 300);
      int r = (215 * sh) >> 8, g = (160 * sh) >> 8, b = (70 * sh) >> 8;
      if (q > 170) {
        const int sp = (q - 170) >> 1;
        r += sp;
        g += sp;
        b += sp;
      }
      r = (r * cov) >> 8;
      g = (g * cov) >> 8;
      b = (b * cov) >> 8;
      r += (fl * 150) >> 9;
      g += (fl * 110) >> 9;
      b += (fl * 255) >> 9;
      const int p = (y * W + x) * 3;
      fb[p] = (uint8_t)mini(255, fb[p] + r);
      fb[p + 1] = (uint8_t)mini(255, fb[p + 1] + g);
      fb[p + 2] = (uint8_t)mini(255, fb[p + 2] + b);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready) {
    PFCanvas::present();
    return;
  }
  for (int i = 0; i < W * H * 3; i++) fb[i] = 0;
  int frac = (acc * 256) / STEP_US;
  if (frac > 255) frac = 255;
  const int pa = (int)((oA + (uint32_t)((dA >> 8) * frac)) >> 16) & 65535;
  const int pb = (int)((oB + (uint32_t)((dB >> 8) * frac)) >> 16) & 65535;

  // each sector's colour this frame
  int ca[NMAX * 3], cb[NMAX * 3];
  for (int i = 0; i < ns; i++) {
    const int ia = 128 + clampi((QA[i] * 130) >> 10, -127, 127);
    const int ib = 128 + clampi((QB[i] * 130) >> 10, -127, 127);
    for (int c = 0; c < 3; c++) {
      ca[i * 3 + c] = PAL[ia * 3 + c];
      cb[i * 3 + c] = (PAL[ib * 3 + c] * 120) >> 8;
    }
  }

  // arc scale: LED along a sector's width, per unit of 65536, times r8
  const int K = (51472 + (ns >> 1)) / ns;
  for (int e = 0; e < discN; e++) {
    const int ang = discAng[e], r8 = discR8[e], ra = discRA[e];
    const int pA = ((ang - pa) & 65535) * ns, pB = ((ang + pb) & 65535) * ns;
    const int uA = pA & 65535, uB = pB & 65535;
    const int duA = uA - LO < HI - uA ? uA - LO : HI - uA;
    const int duB = uB - LO < HI - uB ? uB - LO : HI - uB;
    const int eA = (((duA * r8) >> 7) * K) >> 17, eB = (((duB * r8) >> 7) * K) >> 17;
    const int aA = (clampi(eA + 128, 0, 255) * ra) >> 8;
    const int aB = (clampi(eB + 128, 0, 255) * ra) >> 8;
    const int iA = (pA >> 16) * 3, iB = (pB >> 16) * 3;
    const int p = discIdx[e] * 3;
    const int back = (aB * (255 - aA)) >> 8;
    fb[p] = (uint8_t)((ca[iA] * aA + cb[iB] * back) >> 8);
    fb[p + 1] = (uint8_t)((ca[iA + 1] * aA + cb[iB + 1] * back) >> 8);
    fb[p + 2] = (uint8_t)((ca[iA + 2] * aA + cb[iB + 2] * back) >> 8);
  }

  // the neutraliser bars: front bright, rear fainter
  const int F1 = (GAM + dq) & 65535, R1 = (32768 - GAM + dq) & 65535;
  line(F1, 200, 212, 235, 150);
  line(R1, 128, 136, 160, 110);
  // the brushes: where charge is moving, a glow at the end of each bar
  const int ends[4] = {F1, (F1 + 32768) & 65535, R1, (R1 + 32768) & 65535};
  for (int k = 0; k < 4; k++) {
    const int idx = ends[k] >> 6;
    const int gx = CX * 256 + ((SIN[(idx + 256) & 1023] * 27 * 256) >> 14), gy = CY * 256 + ((SIN[idx] * 27 * 256) >> 14);
    const int amt = mini(255, 50 + ((flow[k & 2] * 3) >> 2));
    glow(gx, gy, 3 * 256 + 128, 255, 214, 160, amt);
  }
  // the hub
  glow(CX * 256, CY * 256, 2 * 256 + 128, 220, 200, 160, 150);
  // the combs on the rim, at the right and the left
  const int jl = JL / cap, jr = JR / cap;
  for (int s = 0; s < 2; s++) {
    const int x = s ? 1 : 62;
    const int pot = s ? jl : jr;
    const int k = 128 + clampi((pot * 130) >> 10, -127, 127);
    const int rr = PAL[k * 3], rg = PAL[k * 3 + 1], rb = PAL[k * 3 + 2];
    for (int dy = -3; dy <= 3; dy++) {
      const int p = ((CY + dy) * W + x) * 3;
      fb[p] = (uint8_t)(70 + (rr >> 1));
      fb[p + 1] = (uint8_t)(76 + (rg >> 1));
      fb[p + 2] = (uint8_t)(92 + (rb >> 1));
      if ((dy & 1) == 0) {
        const int q = p + (s ? 3 : -3);
        fb[q] = (uint8_t)(120 + (rr >> 1));
        fb[q + 1] = (uint8_t)(126 + (rg >> 1));
        fb[q + 2] = (uint8_t)(140 + (rb >> 1));
      }
    }
    glow(x * 256 + 128, CY * 256 + 128, 4 * 256, rr, rg, rb, mini(255, (absi(pot) * 255) / 500));
  }

  // below: the jars, the rods, the brass balls and the gap
  const int half = vthr >> 1;
  const int fL = half > 0 ? mini(256, (absi(JL) * 256) / half) : 0;
  const int fR = half > 0 ? mini(256, (absi(JR) * 256) / half) : 0;
  jar(JXL, JL, fL, flash);
  jar(JXR, JR, fR, flash);
  const int tipL = 8192 - gq * 8, tipR = 8192 + gq * 8;  // the ball surfaces facing the gap, Q8
  const int bxL = tipL - BALL8, bxR = tipR + BALL8;
  const int byc = YG * 256 + 128;
  rod(JXL + 4, bxL >> 8, flash);
  rod(JXR + 4, bxR >> 8, flash);
  ball(bxL, byc, flash);
  ball(bxR, byc, flash);
  // corona on the balls as the voltage nears breakdown, a flash as it breaks
  const int ratio = vthr > 0 ? mini(256, (absi(JR - JL) * 256) / vthr) : 0;
  if (ratio > 150) {
    const int c = ((ratio - 150) * (ratio - 150)) >> 6;
    glow(tipL, byc, 4 * 256, 150, 80, 255, mini(255, c));
    glow(tipR, byc, 4 * 256, 150, 80, 255, mini(255, c));
  }
  if (flash > 8) {
    glow(tipL, byc, 4 * 256, 170, 120, 255, flash >> 2);
    glow(tipR, byc, 4 * 256, 170, 120, 255, flash >> 2);
  }
  // the spark itself
  if (live) {
    for (int y = SY0; y < H; y++)
      for (int x = 0; x < W; x++) {
        const int i = (y - SY0) * W + x;
        const int c = core[i], h = halo[i];
        if ((c | h) == 0) continue;
        const int p = (y * W + x) * 3;
        const int r = fb[p] + ((150 * h) >> 8) + ((255 * c) >> 8);
        const int g = fb[p + 1] + ((70 * h) >> 8) + ((248 * c) >> 8);
        const int b = fb[p + 2] + ((255 * h) >> 8) + ((255 * c) >> 8);
        fb[p] = (uint8_t)(r > 255 ? 255 : r);
        fb[p + 1] = (uint8_t)(g > 255 ? 255 : g);
        fb[p + 2] = (uint8_t)(b > 255 ? 255 : b);
      }
  }

  int o = 0;
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++, o += 3) PFCanvas::setPixel(x, y, fb[o], fb[o + 1], fb[o + 2]);
  PFCanvas::present();
}
}  // namespace Wimshurst
