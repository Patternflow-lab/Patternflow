// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Silver Ball
// Author:  patternflow-lab
// Lineage: Pinball, whose parts the table borrows (the first flippers were Gottlieb's Humpty Dumpty, 1947, year from memory); textbook impulse collisions in integers; the table, the autopilot and the drawing original, pattern round 342
// Twin:    incoming/pattern-study/patterns/silver-ball.js (the JavaScript is the source of truth)
//
// The device's copy of Silver Ball, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The physics is integer arithmetic, 4 ms to a step: Q16 positions and
// velocities, a bit-by-bit integer square root run only on a contact, and 64-bit
// products where two Q16 numbers meet. A frame takes as many steps as the
// microseconds it was given add up to, at most twelve, so 30 and 60 frames a
// second play the same game. A step tests each ball against about 30 wall
// segments (most turned away by a bounding box), the bumpers and two flippers.
// Drawing starts from a row-and-column ground (its colour and lamp drifting on
// five phase clocks, plus an afterglow of 128 cells that the balls fill), adds
// 2300 to 2800 neon LEDs baked into a list by the layout, and then draws
// bumpers, rollover lights, flippers and balls into a 24 KB frame from PFMem,
// each from a small table indexed by squared distance, so no pixel takes a
// root. No libm call runs after setup(), nothing is allocated after it, and
// the statics come to about 15 KB. The wave along the neon and every other
// clock counts physics steps.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace SilverBall {
const char* NAME = "Silver Ball";
const char* const KNOB_LABELS[4] = {"Layout", "Tilt", "Kick", "Balls"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int NPX = FRAME_W * FRAME_H;
constexpr int STEP_US = 4000;
constexpr int MAX_STEPS = 12;
constexpr int RB = 163840;
constexpr int GRAV = 76;
constexpr int VMAX = 49000;
constexpr int TN = 20;
constexpr int MAXBUM = 12;
constexpr int MAXINS = 8;
constexpr int MAXSEG = 48;
constexpr uint32_t PHI[5] = {177112, 131144, 152716, 95977, 109426};
constexpr int AMB = 190;
constexpr int MAXLP = 3200;
constexpr int NF = 20;
constexpr int FR = 104858;
constexpr int FLEN = 851968;
constexpr int SLOW2 = 1500 * 1500;
constexpr int SLOW_STEPS = 375;
constexpr int KTHR = 700;
constexpr int DEP = 240;
constexpr int GLK = 12;
constexpr int ENTRY_X = 3833856;
constexpr int ENTRY_Y = 7962624;
constexpr int SSCALE = 30;
constexpr int INS_R = 235930;
constexpr int E_WALL = 45875;
constexpr int E_RUBBER = 39322;
constexpr int E_GATE = 32768;
constexpr int E_FLIP = 29491;
constexpr int E_PIN = 39322;
constexpr int E_BALL = 55000;

// knobs, opening where the Lab opens them
float layoutK = 1.0f;
float tiltK = 2.0f;
float kickK = 0.0f;
float ballsK = 1.0f;

// a quarter of a sine, Q14, 256 steps; the rest is mirrored from it
static const int16_t QS[257] = {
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
  16384,
};

int16_t SIN[1024];
uint8_t ISQ[2917];
uint8_t RINGP[24];
uint8_t FILLIN[41];
uint8_t AURAP[96];
uint8_t INSP[24];
uint8_t BALLP[530];
uint8_t BALLS[530];
uint8_t HLP[230];
uint8_t TAILP[450];
uint8_t CAPP[370];
uint8_t GLOWB[202];
uint8_t PALR[33], PALG[33], PALB[33];
int16_t AN[NF + 1];
static const int FPX[2] = {11 * 65536, 47 * 65536};
static const int FPY[2] = {114 * 65536, 114 * 65536};
int16_t FUX[2][NF + 1], FUY[2][NF + 1];
int FTX[2][NF + 1], FTY[2][NF + 1];
static const uint8_t HALO[12] = {190, 215, 255, 255, 190, 90, 90, 225, 215, 255, 120, 170};

// bumpers {x2, y2, r2, pin} in half LEDs (r2 is the cap radius), rollover lights {x2, y2},
// and guide walls {x1, y1, x2, y2} in LEDs
struct Bum { int16_t x2, y2, r2, pin; };
struct Lay { const Bum* bum; int nBum; const int16_t* ins; int nIns; const int16_t* gd; int nGd; };
static const Bum B1[] = {{36, 92, 9, 0}, {80, 92, 9, 0}, {58, 124, 9, 0}};
static const Bum B2[] = {{30, 80, 9, 0}, {86, 80, 9, 0}, {58, 104, 9, 0}, {30, 128, 9, 0}, {86, 128, 9, 0}};
static const Bum B3[] = {{58, 112, 13, 0}, {44, 60, 6, 0}, {72, 60, 6, 0}};
static const Bum B4[] = {{28, 76, 4, 1}, {58, 76, 4, 1}, {88, 76, 4, 1}, {43, 96, 4, 1}, {73, 96, 4, 1}, {28, 116, 4, 1},
                         {58, 116, 4, 1}, {88, 116, 4, 1}, {43, 136, 4, 1}, {73, 136, 4, 1}, {58, 156, 4, 1}};
static const Bum B5[] = {{58, 120, 7, 0}};
static const int16_t I1[] = {40, 26, 58, 20, 76, 26, 18, 128, 98, 128, 46, 186, 70, 186};
static const int16_t I2[] = {40, 26, 58, 20, 76, 26, 18, 104, 98, 104, 46, 186, 70, 186};
static const int16_t I3[] = {40, 26, 58, 20, 76, 26, 17, 104, 99, 104, 58, 156, 46, 186, 70, 186};
static const int16_t I4[] = {40, 26, 58, 20, 76, 26, 16, 96, 100, 96, 46, 186, 70, 186};
static const int16_t I5[] = {40, 26, 58, 20, 76, 26, 18, 120, 98, 120, 58, 156, 46, 186, 70, 186};
static const int16_t G3[] = {14, 36, 14, 70, 44, 36, 44, 70};
static const Lay LAY[5] = {
  {B1, 3, I1, 7, nullptr, 0},
  {B2, 5, I2, 7, nullptr, 0},
  {B3, 3, I3, 8, G3, 2},
  {B4, 11, I4, 7, nullptr, 0},
  {B5, 1, I5, 8, nullptr, 0},
};

// ---- state ----------------------------------------------------------------
int layoutNow = 0, nb = 0, tq = 0, kq = 32768, bumpAdd = 0, slingAdd = 0, ebump = 0, flashMax = 0;
int acc = 0, tick = 0, hh = 0;
int bx[4], by[4], vx[4], vy[4];
uint8_t bs[4];
int bw[4], slowN[4];
int hist[4 * TN * 2];
uint8_t bf[MAXBUM], ba[MAXBUM];
int il[MAXINS];
uint8_t sf[2];
int drainN = 0;
int fa[2], fp[2], fs[2], fw[2], fc[2];
int rip = 0, rclk = 0;
uint32_t ph[5];
int nSeg = 0, nStatic = 0, cum = 0, cumStatic = 0;
int sAx[MAXSEG], sAy[MAXSEG], sBx[MAXSEG], sBy[MAXSEG], sUx[MAXSEG], sUy[MAXSEG], sLen[MAXSEG], sS0[MAXSEG];
int sMinX[MAXSEG], sMaxX[MAXSEG], sMinY[MAXSEG], sMaxY[MAXSEG];
uint8_t sKind[MAXSEG], sGrp[MAXSEG], sWt[MAXSEG];
int nLP = 0;
uint8_t* fb = nullptr;      // the frame being built, 64 by 128 by 3, from PFMem
uint16_t* lpPos = nullptr;  // the neon LEDs: place, weight, wave position, colour, group; from PFMem
uint8_t* lpW = nullptr;
uint8_t* lpS = nullptr;
uint8_t* lpC = nullptr;
uint8_t* lpG = nullptr;
int colG[FRAME_W], tg[FRAME_W];
int gl[128], rv[8], gxa[FRAME_W], gxb[FRAME_W], gxf[FRAME_W];
int gnx = 0, gny = 0;

inline int fl16(int64_t v) { return (int)(v >> 16); }
inline int fl14(int64_t v) { return (int)(v >> 14); }
inline int imin(int a, int b) { return a < b ? a : b; }
inline int imax(int a, int b) { return a > b ? a : b; }

// integer square root, bit by bit
int isqrt(int n) {
  int r = 0;
  int bit = 1 << 30;
  while (bit > n) bit >>= 2;
  while (bit != 0) {
    if (n >= r + bit) {
      n -= r + bit;
      r = (r >> 1) + bit;
    } else {
      r >>= 1;
    }
    bit >>= 2;
  }
  return r;
}

// 255 up to lo, 0 from hi, a smooth step between
int sstep(int lo, int hi, int x) {
  if (x <= lo) return 255;
  if (x >= hi) return 0;
  const int t = ((hi - x) * 255) / (hi - lo);
  return (t * t * (765 - 2 * t)) / 65025;
}

void addSeg(int ax, int ay, int bx2, int by2, int kind, int grp, int wt) {
  const int k = nSeg++;
  const int dx = bx2 - ax;
  const int dy = by2 - ay;
  const int lq = isqrt((int)(((int64_t)dx * dx + (int64_t)dy * dy) >> 20));
  sAx[k] = ax;
  sAy[k] = ay;
  sBx[k] = bx2;
  sBy[k] = by2;
  sLen[k] = lq * 1024;
  sUx[k] = (dx * 16) / lq;
  sUy[k] = (dy * 16) / lq;
  sKind[k] = (uint8_t)kind;
  sGrp[k] = (uint8_t)grp;
  sWt[k] = (uint8_t)wt;
  sS0[k] = cum;
  cum += lq >> 2;
  sMinX[k] = imin(ax, bx2) - RB;
  sMaxX[k] = imax(ax, bx2) + RB;
  sMinY[k] = imin(ay, by2) - RB;
  sMaxY[k] = imax(ay, by2) + RB;
}

void addStatic() {
  constexpr int P = 65536;
  nSeg = 0;
  cum = 0;
  addSeg(11 * P, 114 * P, 3 * P, 104 * P, 0, 0, 255);  // left apron
  addSeg(3 * P, 104 * P, 3 * P, 34 * P, 0, 0, 255);    // left wall
  for (int i = 0; i < 16; i++) {
    const int t0 = 512 + 32 * i;
    const int t1 = t0 + 32;
    const int x0 = 2129920 + fl14((int64_t)1933312 * SIN[(t0 + 256) & 1023]);
    const int y0 = 34 * P + fl14((int64_t)1933312 * SIN[t0 & 1023]);
    const int x1 = 2129920 + fl14((int64_t)1933312 * SIN[(t1 + 256) & 1023]);
    const int y1 = 34 * P + fl14((int64_t)1933312 * SIN[t1 & 1023]);
    addSeg(x0, y0, x1, y1, 0, 0, 255);  // the ceiling
  }
  addSeg(62 * P, 34 * P, 62 * P, 124 * P, 0, 0, 255);  // right wall
  addSeg(62 * P, 124 * P, 55 * P, 124 * P, 0, 0, 255); // lane floor
  addSeg(55 * P, 124 * P, 55 * P, 50 * P, 0, 0, 255);  // lane inner wall
  addSeg(55 * P, 50 * P, 62 * P, 44 * P, 2, 0, 110);   // the one-way gate at the lane top
  addSeg(55 * P, 104 * P, 47 * P, 114 * P, 0, 0, 255); // right apron
  addSeg(3 * P, 84 * P, 16 * P, 102 * P, 1, 1, 255);   // left sling, rubber
  addSeg(3 * P, 102 * P, 16 * P, 102 * P, 0, 1, 255);  // and its base
  addSeg(55 * P, 84 * P, 42 * P, 102 * P, 1, 2, 255);  // right sling
  addSeg(55 * P, 102 * P, 42 * P, 102 * P, 0, 2, 255);
  nStatic = nSeg;
  cumStatic = cum;
}

// every still line of the table is rasterised once into a list of lit LEDs
void bake() {
  memset(fb, 0, NPX * 3);
  uint8_t* Wp = fb;
  uint8_t* Sp = fb + NPX;
  uint8_t* Gp = fb + NPX * 2;
  for (int k = 0; k < nSeg; k++) {
    const int ax = sAx[k] >> 12;
    const int ay = sAy[k] >> 12;
    const int bx2 = sBx[k] >> 12;
    const int by2 = sBy[k] >> 12;
    const int ex = bx2 - ax;
    const int ey = by2 - ay;
    const int len2 = ex * ex + ey * ey;
    const int lenQ4 = isqrt(len2);
    const int wt = sWt[k];
    const int s0 = sS0[k];
    int x0 = (imin(ax, bx2) >> 4) - 4;
    int x1 = (imax(ax, bx2) >> 4) + 4;
    int y0 = (imin(ay, by2) >> 4) - 4;
    int y1 = (imax(ay, by2) >> 4) + 4;
    if (x0 < 0) x0 = 0;
    if (y0 < 0) y0 = 0;
    if (x1 > FRAME_W - 1) x1 = FRAME_W - 1;
    if (y1 > FRAME_H - 1) y1 = FRAME_H - 1;
    for (int y = y0; y <= y1; y++)
      for (int x = x0; x <= x1; x++) {
        const int px = 16 * x + 8;
        const int py = 16 * y + 8;
        const int rx = px - ax;
        const int ry = py - ay;
        const int dot = rx * ex + ry * ey;
        int d2, a;
        if (dot <= 0) {
          d2 = rx * rx + ry * ry;
          a = 0;
        } else if (dot >= len2) {
          d2 = (px - bx2) * (px - bx2) + (py - by2) * (py - by2);
          a = lenQ4;
        } else {
          const int cr = rx * ey - ry * ex;
          d2 = (int)(((int64_t)cr * cr) / len2);
          a = dot / lenQ4;
        }
        if (d2 >= 2704) continue;
        const int d4 = isqrt(d2);
        const int core = sstep(12, 28, d4);
        const int halo = (sstep(28, 52, d4) * 70) >> 8;
        int w = core > halo ? core : halo;
        w = (w * wt) >> 8;
        if (w < 10) continue;
        const int i = y * FRAME_W + x;
        if (w > Wp[i]) {
          Wp[i] = (uint8_t)w;
          int s = (s0 + a) / SSCALE;
          if (s > 255) s = 255;
          Sp[i] = (uint8_t)s;
          Gp[i] = sGrp[k];
        }
      }
  }
  int n = 0;
  for (int i = 0; i < NPX; i++) {
    const int w = Wp[i];
    if (w == 0 || n >= MAXLP) continue;
    const int g = Gp[i];
    lpPos[n] = (uint16_t)i;
    lpW[n] = (uint8_t)w;
    lpS[n] = Sp[i];
    lpC[n] = (uint8_t)(g ? 32 : (i & 63) >> 1);
    lpG[n] = (uint8_t)g;
    n++;
  }
  nLP = n;
}

inline void queueBall(int i, int wait) {
  bs[i] = 0;
  bw[i] = wait;
  slowN[i] = 0;
}

void setLayout(int lay) {
  layoutNow = lay;
  const Lay& L = LAY[lay - 1];
  nSeg = nStatic;
  cum = cumStatic;
  for (int g = 0; g < L.nGd; g++) {
    const int16_t* q = L.gd + g * 4;
    addSeg(q[0] * 65536, q[1] * 65536, q[2] * 65536, q[3] * 65536, 0, 0, 255);
  }
  bake();
  memset(bf, 0, sizeof(bf));
  memset(ba, 255, sizeof(ba));
  memset(il, 0, sizeof(il));
  sf[0] = sf[1] = 0;
  drainN = 0;
  rip = 0;
  memset(gl, 0, sizeof(gl));
  for (int i = 0; i < 4; i++) {
    if (i < nb) queueBall(i, 60 + 70 * i);
    else bs[i] = 2;
  }
}

void launch(int i) {
  const uint32_t r1 = esp_random();
  const uint32_t r2 = esp_random();
  bx[i] = ENTRY_X;
  by[i] = ENTRY_Y;
  vx[i] = ((int)(r2 >> 20) - 2048) * 3;
  vy[i] = -(39000 + (int)(((uint32_t)(r1 >> 20) * 10000u) / 4096u));
  bs[i] = 1;
  slowN[i] = 0;
  for (int j = 0; j < TN; j++) {
    hist[(i * TN + j) * 2] = ENTRY_X;
    hist[(i * TN + j) * 2 + 1] = ENTRY_Y;
  }
}

bool laneClear() {
  for (int i = 0; i < nb; i++)
    if (bs[i] == 1 && bx[i] > 3640000 && by[i] > 3670000) return false;
  return true;
}

// ---- collisions -------------------------------------------------------------
// the ball i against a point at distance (dx, dy) from it, with the wall or bumper's radius rad;
// returns 0 for no contact, else 1 plus the speed of the impact along the normal
int contact(int i, int dx, int dy, int rad, int e16, int vsx, int vsy, int fnx, int fny) {
  const int64_t d2 = (int64_t)dx * dx + (int64_t)dy * dy;
  if (d2 >= (int64_t)rad * rad) return 0;
  const int dq = isqrt((int)(d2 >> 12));
  int nx, ny;
  if (dq == 0) {
    nx = fnx;
    ny = fny;
  } else {
    nx = (dx * 1024) / dq;
    ny = (dy * 1024) / dq;
  }
  const int pen = rad - dq * 64;
  bx[i] += fl16((int64_t)nx * pen);
  by[i] += fl16((int64_t)ny * pen);
  gnx = nx;
  gny = ny;
  const int vn = fl16((int64_t)(vx[i] - vsx) * nx + (int64_t)(vy[i] - vsy) * ny);
  if (vn < 0) {
    const int j = fl16((int64_t)vn * (65536 + e16));
    vx[i] -= fl16((int64_t)j * nx);
    vy[i] -= fl16((int64_t)j * ny);
    return 1 - vn;
  }
  return 1;
}

// the ball i against a segment from (ax, ay) along (ux, uy) Q14 for len, thickened by rad;
// dth is the segment's turn this step (Q16 radians) about its start, sg the turn's sign
int segContact(int i, int ax, int ay, int ux, int uy, int len, int bx2, int by2, int rad, int e16, int dth, int sg) {
  const int px = bx[i];
  const int py = by[i];
  const int rx = px - ax;
  const int ry = py - ay;
  int t = fl14((int64_t)rx * ux + (int64_t)ry * uy);
  int cx, cy;
  if (t <= 0) {
    t = 0;
    cx = ax;
    cy = ay;
  } else if (t >= len) {
    t = len;
    cx = bx2;
    cy = by2;
  } else {
    cx = ax + fl14((int64_t)t * ux);
    cy = ay + fl14((int64_t)t * uy);
  }
  int vsx = 0, vsy = 0;
  if (dth != 0) {
    const int m = fl16((int64_t)dth * t);
    vsx = fl14((int64_t)m * -uy * sg);
    vsy = fl14((int64_t)m * ux * sg);
  }
  return contact(i, px - cx, py - cy, rad, e16, vsx, vsy, uy * 4, -ux * 4);
}

inline void bumpHit(int k, int pin) {
  bf[k] = (uint8_t)(pin ? flashMax >> 1 : flashMax);
  ba[k] = 0;
  rip += pin ? 22 : 70;
  if (rip > 255) rip = 255;
}

bool ballInZone(int f) {
  const int sg = f == 0 ? 1 : -1;
  for (int i = 0; i < nb; i++) {
    if (bs[i] != 1) continue;
    const int a = (bx[i] - FPX[f]) * sg;
    const int h = FPY[f] - by[i];
    if (a > -65536 && a < 17 * 65536 && h > -131072 && h < 9 * 65536 && vy[i] > -6000) return true;
  }
  return false;
}

// the autopilot: when a ball comes down to a flipper it swings, a little late or not at all
void pilot(int f) {
  fp[f] = fa[f];
  switch (fs[f]) {
    case 0:
      if (fc[f] > 0) {
        fc[f]--;
      } else if (ballInZone(f)) {
        const uint32_t r = esp_random();
        if ((r & 3u) == 0) {
          fc[f] = 70;
        } else {
          fs[f] = 1;
          fw[f] = (int)((r >> 8) & 15u);
        }
      }
      break;
    case 1:
      if (--fw[f] <= 0) fs[f] = 2;
      break;
    case 2:
      fa[f]++;
      if (fa[f] >= NF) {
        fa[f] = NF;
        fs[f] = 3;
        fw[f] = 14;
      }
      break;
    case 3:
      if (--fw[f] <= 0) fs[f] = 4;
      break;
    default:
      fa[f] -= 2;
      if (fa[f] <= 0) {
        fa[f] = 0;
        fs[f] = 0;
        fc[f] = 14;
      }
  }
}

void step() {
  const Lay& L = LAY[layoutNow - 1];
  tick++;
  for (int f = 0; f < 2; f++) pilot(f);
  for (int i = 0; i < nb; i++)
    if (bs[i] == 0) {
      if (bw[i] > 0) bw[i]--;
      else if (laneClear()) launch(i);
    }
  const int gx = (tq * 40) >> 16;
  for (int i = 0; i < nb; i++) {
    if (bs[i] != 1) continue;
    int ux = vx[i] + gx;
    int uy = vy[i] + GRAV;
    ux -= ux >> 11;
    uy -= uy >> 11;
    ux = ux < -VMAX ? -VMAX : ux > VMAX ? VMAX : ux;
    uy = uy < -VMAX ? -VMAX : uy > VMAX ? VMAX : uy;
    vx[i] = ux;
    vy[i] = uy;
    bx[i] += ux;
    by[i] += uy;
  }
  // ball against ball
  for (int i = 0; i < nb; i++) {
    if (bs[i] != 1) continue;
    for (int j = i + 1; j < nb; j++) {
      if (bs[j] != 1) continue;
      const int dx = bx[j] - bx[i];
      const int dy = by[j] - by[i];
      if (dx >= 2 * RB || dx <= -2 * RB || dy >= 2 * RB || dy <= -2 * RB) continue;
      const int64_t d2 = (int64_t)dx * dx + (int64_t)dy * dy;
      if (d2 >= (int64_t)4 * RB * RB) continue;
      const int dq = isqrt((int)(d2 >> 12));
      int nx = 65536, ny = 0;
      if (dq != 0) {
        nx = (dx * 1024) / dq;
        ny = (dy * 1024) / dq;
      }
      const int half = (2 * RB - dq * 64) >> 1;
      const int sx = fl16((int64_t)nx * half);
      const int sy = fl16((int64_t)ny * half);
      bx[i] -= sx;
      by[i] -= sy;
      bx[j] += sx;
      by[j] += sy;
      const int rv = fl16((int64_t)(vx[j] - vx[i]) * nx + (int64_t)(vy[j] - vy[i]) * ny);
      if (rv < 0) {
        const int jn = fl16((int64_t)rv * (65536 + E_BALL)) >> 1;
        const int ix = fl16((int64_t)jn * nx);
        const int iy = fl16((int64_t)jn * ny);
        vx[j] -= ix;
        vy[j] -= iy;
        vx[i] += ix;
        vy[i] += iy;
      }
    }
  }
  // each ball against the table
  for (int i = 0; i < nb; i++) {
    if (bs[i] != 1) continue;
    for (int k = 0; k < nSeg; k++) {
      const int px = bx[i];
      const int py = by[i];
      if (px < sMinX[k] || px > sMaxX[k] || py < sMinY[k] || py > sMaxY[k]) continue;
      const int kind = sKind[k];
      if (kind == 2 && vy[i] <= 0) continue;
      const int e = kind == 1 ? E_RUBBER : kind == 2 ? E_GATE : E_WALL;
      const int imp = segContact(i, sAx[k], sAy[k], sUx[k], sUy[k], sLen[k], sBx[k], sBy[k], RB, e, 0, 1);
      if (imp > KTHR && kind == 1) {
        const int g = sGrp[k] - 1;
        vx[i] += fl16((int64_t)slingAdd * gnx);
        vy[i] += fl16((int64_t)slingAdd * gny);
        sf[g] = 255;
        rip += 50;
        if (rip > 255) rip = 255;
      }
    }
    for (int k = 0; k < L.nBum; k++) {
      const Bum& b = L.bum[k];
      const int pin = b.pin;
      const int rad = b.r2 * 32768 + RB;
      const int dx = bx[i] - b.x2 * 32768;
      const int dy = by[i] - b.y2 * 32768;
      if (dx >= rad || dx <= -rad || dy >= rad || dy <= -rad) continue;
      const int imp = contact(i, dx, dy, rad, pin ? E_PIN : ebump, 0, 0, 0, -65536);
      if (imp > KTHR) {
        if (!pin) {
          vx[i] += fl16((int64_t)bumpAdd * gnx);
          vy[i] += fl16((int64_t)bumpAdd * gny);
        }
        bumpHit(k, pin);
      }
    }
    for (int f = 0; f < 2; f++) {
      const int a = fa[f];
      const int dth = (AN[a] - AN[fp[f]]) * 402;
      segContact(i, FPX[f], FPY[f], FUX[f][a], FUY[f][a], FLEN, FTX[f][a], FTY[f][a], RB + FR, E_FLIP, dth, f == 0 ? 1 : -1);
    }
    // the speed limit, since a flipper or a kick can ask for more
    vx[i] = vx[i] < -VMAX ? -VMAX : vx[i] > VMAX ? VMAX : vx[i];
    vy[i] = vy[i] < -VMAX ? -VMAX : vy[i] > VMAX ? VMAX : vy[i];
  }
  // rollover lights, the drain, a ball that has stopped
  for (int i = 0; i < nb; i++) {
    if (bs[i] != 1) continue;
    for (int k = 0; k < L.nIns; k++) {
      const int dx = bx[i] - L.ins[k * 2] * 32768;
      const int dy = by[i] - L.ins[k * 2 + 1] * 32768;
      if (dx > -INS_R && dx < INS_R && dy > -INS_R && dy < INS_R && (int64_t)dx * dx + (int64_t)dy * dy < (int64_t)INS_R * INS_R) il[k] = 65535;
    }
    if (by[i] > 8355840 || by[i] < -524288 || bx[i] < 0 || bx[i] > 4194304) {
      const uint32_t r = esp_random();
      queueBall(i, 100 + (int)(r >> 25) * 3);
      drainN = 255;
      continue;
    }
    const int64_t sp2 = (int64_t)vx[i] * vx[i] + (int64_t)vy[i] * vy[i];
    if (sp2 < SLOW2) slowN[i]++;
    else slowN[i] = 0;
    if (slowN[i] >= SLOW_STEPS) {
      const uint32_t r1 = esp_random();
      const uint32_t r2 = esp_random();
      if (bx[i] > 3640000 && by[i] > 5898240) {
        vx[i] = ((int)(r2 >> 20) - 2048) * 3;
        vy[i] = -(39000 + (int)(((uint32_t)(r1 >> 20) * 10000u) / 4096u));
      } else {
        vx[i] += ((int)(r1 >> 20) - 2048) * 12;
        vy[i] -= (int)(r2 >> 20) * 10;
        rip += 120;
        if (rip > 255) rip = 255;
      }
      slowN[i] = 0;
    }
  }
  // the tail: every other step, each ball's place
  if ((tick & 1) == 0) {
    hh = (hh + 1) % TN;
    for (int i = 0; i < nb; i++) {
      if (bs[i] != 1) continue;
      hist[(i * TN + hh) * 2] = bx[i];
      hist[(i * TN + hh) * 2 + 1] = by[i];
    }
  }
  // the afterglow: 8 LED cells that fill where a ball is and empty over about half a minute
  for (int i = 0; i < nb; i++) {
    if (bs[i] != 1) continue;
    int cx = bx[i] >> 19;
    int cy = by[i] >> 19;
    cx = cx < 0 ? 0 : cx > 7 ? 7 : cx;
    cy = cy < 0 ? 0 : cy > 15 ? 15 : cy;
    const int g = gl[cy * 8 + cx] + DEP;
    gl[cy * 8 + cx] = g > 65535 ? 65535 : g;
  }
  if ((tick & 15) == 0)
    for (int c = 0; c < 128; c++) {
      const int g = gl[c];
      if (g > 0) gl[c] = g - (g >> 7) - 1;
    }
  // things fade
  for (int k = 0; k < L.nBum; k++) {
    const int f = bf[k];
    if (f > 0) {
      const int nf = f - (f >> 4) - 3;
      bf[k] = (uint8_t)(nf < 0 ? 0 : nf);
    }
    if (ba[k] < 255) ba[k]++;
  }
  for (int k = 0; k < L.nIns; k++) {
    const int v = il[k];
    if (v > 0) {
      const int nv = v - (v >> 8) - 16;
      il[k] = nv < 0 ? 0 : nv;
    }
  }
  for (int g = 0; g < 2; g++) {
    const int f = sf[g];
    if (f > 0) {
      const int nf = f - (f >> 4) - 3;
      sf[g] = (uint8_t)(nf < 0 ? 0 : nf);
    }
  }
  if (drainN > 0) drainN -= (drainN >> 5) + 1;
  if (rip > 0) rip -= (rip >> 7) + 1;
  rclk = (rclk + 12) & 1023;
  for (int i = 0; i < 5; i++) ph[i] += PHI[i];
}

void setup() {
  for (int i = 0; i < 1024; i++) SIN[i] = i < 256 ? QS[i] : i < 512 ? QS[512 - i] : i < 768 ? (int16_t)-QS[i - 512] : (int16_t)-QS[1024 - i];
  for (int n = 0; n < 2917; n++) ISQ[n] = (uint8_t)isqrt(16 * n);
  for (int d = 0; d < 24; d++) RINGP[d] = (uint8_t)sstep(8, 22, d);
  for (int u = 0; u < 41; u++) FILLIN[u] = (uint8_t)(255 - sstep(0, 16, u));
  for (int u = 0; u < 96; u++) AURAP[u] = (uint8_t)sstep(0, 96, u);
  for (int d = 0; d < 24; d++) INSP[d] = (uint8_t)sstep(14, 22, d);
  for (int n = 0; n < 530; n++) {
    const int d = isqrt(4 * n);
    BALLP[n] = (uint8_t)sstep(36, 46, d);
    BALLS[n] = (uint8_t)(d >= 40 ? 0 : 255 - (d * 255) / 40);
  }
  for (int n = 0; n < 230; n++) HLP[n] = (uint8_t)sstep(0, 30, isqrt(4 * n));
  for (int n = 0; n < 450; n++) TAILP[n] = (uint8_t)sstep(14, 42, isqrt(4 * n));
  for (int n = 0; n < 370; n++) CAPP[n] = (uint8_t)sstep(17, 38, isqrt(4 * n));
  for (int n = 0; n < 202; n++) GLOWB[n] = (uint8_t)sstep(0, 160, isqrt(128 * n));
  {
    static const int M[3] = {255, 36, 170}, V[3] = {150, 70, 255}, C[3] = {24, 206, 255}, A[3] = {255, 150, 18};
    for (int c = 0; c < 32; c++) {
      const int* from = c < 16 ? M : V;
      const int* to = c < 16 ? V : C;
      const int t = (c & 15) * 17;
      PALR[c] = (uint8_t)(from[0] + (((to[0] - from[0]) * t) >> 8));
      PALG[c] = (uint8_t)(from[1] + (((to[1] - from[1]) * t) >> 8));
      PALB[c] = (uint8_t)(from[2] + (((to[2] - from[2]) * t) >> 8));
    }
    PALR[32] = (uint8_t)A[0];
    PALG[32] = (uint8_t)A[1];
    PALB[32] = (uint8_t)A[2];
  }
  for (int f = 0; f <= NF; f++) AN[f] = (int16_t)(71 - (162 * f) / NF);
  for (int f = 0; f < 2; f++)
    for (int a = 0; a <= NF; a++) {
      const int c = SIN[(AN[a] + 256) & 1023];
      const int s = SIN[AN[a] & 1023];
      const int ux = f == 0 ? c : -c;
      FUX[f][a] = (int16_t)ux;
      FUY[f][a] = (int16_t)s;
      FTX[f][a] = FPX[f] + fl14((int64_t)FLEN * ux);
      FTY[f][a] = FPY[f] + fl14((int64_t)FLEN * s);
    }
  if (!fb) {
    fb = (uint8_t*)PFMem::alloc(NPX * 3);
    lpPos = (uint16_t*)PFMem::alloc(MAXLP * 2);
    lpW = (uint8_t*)PFMem::alloc(MAXLP);
    lpS = (uint8_t*)PFMem::alloc(MAXLP);
    lpC = (uint8_t*)PFMem::alloc(MAXLP);
    lpG = (uint8_t*)PFMem::alloc(MAXLP);
  }
  layoutNow = 0;
  nb = 0;
  kq = 32768;
  acc = 0;
  tick = 0;
  hh = 0;
  rip = 0;
  rclk = 0;
  for (int i = 0; i < 5; i++) ph[i] = 0;
  drainN = 0;
  for (int i = 0; i < 4; i++) {
    bx[i] = by[i] = vx[i] = vy[i] = bw[i] = slowN[i] = 0;
    bs[i] = 0;
  }
  memset(hist, 0, sizeof(hist));
  memset(bf, 0, sizeof(bf));
  memset(ba, 255, sizeof(ba));
  memset(il, 0, sizeof(il));
  sf[0] = sf[1] = 0;
  for (int f = 0; f < 2; f++) fa[f] = fp[f] = fs[f] = fw[f] = fc[f] = 0;
  addStatic();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &layoutK, 1.0f, 5.0f, 4.0f / 48.0f);
  PFParams::apply(input, 1, &tiltK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &kickK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &ballsK, 1.0f, 4.0f, 3.0f / 48.0f);
  int lay = PFMath::ifloor(layoutK + 0.5f);
  lay = lay < 1 ? 1 : lay > 5 ? 5 : lay;
  float tt = tiltK;
  tt = tt < 0.0f ? 0.0f : tt > 4.0f ? 4.0f : tt;
  float kk = kickK;
  kk = kk < -1.0f ? -1.0f : kk > 1.0f ? 1.0f : kk;
  int nn = PFMath::ifloor(ballsK + 0.5f);
  nn = nn < 1 ? 1 : nn > 4 ? 4 : nn;
  tq = PFMath::ifloor((tt - 2.0f) * 32768.0f + 0.5f);
  kq = PFMath::ifloor((kk + 1.0f) * 32768.0f + 0.5f);
  bumpAdd = fl16((int64_t)kq * 39322);
  slingAdd = fl16((int64_t)kq * 30000) + 4000;
  ebump = 29491 + fl16((int64_t)kq * 26214);
  flashMax = 110 + fl16((int64_t)kq * 145);

  if (nn != nb) {
    const int was = nb;
    nb = nn;
    if (layoutNow) {
      for (int i = 0; i < 4; i++) {
        if (i >= nn) bs[i] = 2;
        else if (i >= was) queueBall(i, 100 + 70 * (i - was));
      }
    }
  }
  if (lay != layoutNow) setLayout(lay);

  acc += (int)(dt * 1000000.0f + 0.5f);
  int steps = 0;
  while (acc >= STEP_US && steps < MAX_STEPS) {
    step();
    acc -= STEP_US;
    steps++;
  }
  if (acc > STEP_US) acc = STEP_US;
}

// ---- drawing ---------------------------------------------------------------
inline void add3(int o, int r, int g, int b) {
  int v = fb[o] + r;
  fb[o] = (uint8_t)(v > 255 ? 255 : v);
  v = fb[o + 1] + g;
  fb[o + 1] = (uint8_t)(v > 255 ? 255 : v);
  v = fb[o + 2] + b;
  fb[o + 2] = (uint8_t)(v > 255 ? 255 : v);
}

void drawBumper(int k, const Bum& b) {
  const int cx2 = b.x2;
  const int cy2 = b.y2;
  const int r8 = b.r2 * 4;
  const int pin = b.pin;
  const int f = bf[k];
  const int age = ba[k];
  const bool ringOn = age < 110;
  const int rr8 = r8 + ((age * 11) >> 3);
  const int extA = (r8 + (pin ? 56 : 100)) >> 3;
  const int extR = ringOn ? ((pin ? imin(rr8, r8 + 60) : rr8) + 24) >> 3 : 0;
  const int ext = extR > extA ? extR : extA;
  const int ringAmp = ringOn ? (((255 - age * 2) * flashMax) >> 8) >> (pin ? 1 : 0) : 0;
  const int x0 = imax(0, (cx2 >> 1) - ext - 1);
  const int x1 = imin(FRAME_W - 1, (cx2 >> 1) + ext + 1);
  const int y0 = imax(0, (cy2 >> 1) - ext - 1);
  const int y1 = imin(FRAME_H - 1, (cy2 >> 1) + ext + 1);
  // a bumper shows its kick: dull rubber at the bottom of the knob, a charged halo that beats at the top
  const int charge = pin ? 0 : kq >> 8;
  const int beat = 192 + ((SIN[(rclk * 2 + k * 171) & 1023] * 63) >> 14);
  const int AR = (pin ? 200 : 120 + (charge >> 2)) + (f >> 2);
  const int AF = (pin ? 230 : 20 + ((charge * 40) >> 8)) + (f >> 1);
  const int AA = (pin ? 6 : (charge * 130 * beat) >> 16) + (f >> 2);
  for (int y = y0; y <= y1; y++) {
    const int dy = 2 * y + 1 - cy2;
    for (int x = x0; x <= x1; x++) {
      const int dx = 2 * x + 1 - cx2;
      const int n = dx * dx + dy * dy;
      if (n >= 2917) continue;
      const int d8 = ISQ[n];
      int ring = 0, fill = 0, aura = 0;
      int e = d8 - r8;
      if (pin) fill = d8 < 24 ? INSP[d8] : 0;
      else if (e < 0) fill = FILLIN[-e > 40 ? 40 : -e];
      if (e < 0) e = -e;
      else if (e < 96 && !pin) aura = AURAP[e];
      const int ae = e < 0 ? -e : e;
      if (ae < 24 && !pin) ring = RINGP[ae];
      int amber = (ring * AR + fill * AF) >> 8;
      const int glow = (aura * AA) >> 8;
      const int white = ((ring + fill) * f) >> 9;
      int hit = 0;
      if (ringAmp > 0) {
        int q = d8 - rr8;
        if (q < 0) q = -q;
        if (q < 24) hit = (RINGP[q] * ringAmp) >> 8;
      }
      amber += hit;
      if (amber == 0 && white == 0 && glow == 0) continue;
      add3((y * FRAME_W + x) * 3, amber + white + glow, ((amber * 150 + white * 235) >> 8) + ((glow * 70) >> 8),
           ((amber * 16 + white * 200) >> 8) + ((glow * 95) >> 8));
    }
  }
}

void drawInsert(int k, int x2, int y2) {
  const int v = il[k] >> 8;
  const int c = k % 3 == 0 ? 32 : k % 3 == 1 ? 31 : 0;
  const int lvl = 56 + ((v * 190) >> 8);
  const int glow = (v * 90) >> 8;
  const int x0 = imax(0, (x2 >> 1) - 6);
  const int x1 = imin(FRAME_W - 1, (x2 >> 1) + 6);
  const int y0 = imax(0, (y2 >> 1) - 6);
  const int y1 = imin(FRAME_H - 1, (y2 >> 1) + 6);
  for (int y = y0; y <= y1; y++) {
    const int dy = 2 * y + 1 - y2;
    for (int x = x0; x <= x1; x++) {
      const int dx = 2 * x + 1 - x2;
      const int n = dx * dx + dy * dy;
      if (n >= 2917) continue;
      const int d8 = ISQ[n];
      int s = 0;
      if (d8 < 24) s = (INSP[d8] * lvl) >> 8;
      if (glow > 0 && d8 < 64) s += (AURAP[d8 + (d8 >> 1)] * glow) >> 8;
      if (s == 0) continue;
      add3((y * FRAME_W + x) * 3, (PALR[c] * s) >> 8, (PALG[c] * s) >> 8, (PALB[c] * s) >> 8);
    }
  }
}

void drawFlipper(int f) {
  const int a = fa[f];
  const int ax = FPX[f] >> 12;
  const int ay = FPY[f] >> 12;
  const int bx2 = FTX[f][a] >> 12;
  const int by2 = FTY[f][a] >> 12;
  const int ux = FUX[f][a];
  const int uy = FUY[f][a];
  const int len4 = FLEN >> 12;
  const int lvl = 190 + a * 3;
  const int x0 = imax(0, (imin(ax, bx2) >> 4) - 3);
  const int x1 = imin(FRAME_W - 1, (imax(ax, bx2) >> 4) + 3);
  const int y0 = imax(0, (imin(ay, by2) >> 4) - 3);
  const int y1 = imin(FRAME_H - 1, (imax(ay, by2) >> 4) + 3);
  for (int y = y0; y <= y1; y++)
    for (int x = x0; x <= x1; x++) {
      const int px = 16 * x + 8;
      const int py = 16 * y + 8;
      const int rx = px - ax;
      const int ry = py - ay;
      const int t = (rx * ux + ry * uy) >> 14;
      int d2;
      if (t <= 0) {
        d2 = rx * rx + ry * ry;
      } else if (t >= len4) {
        d2 = (px - bx2) * (px - bx2) + (py - by2) * (py - by2);
      } else {
        const int cr = (rx * uy - ry * ux) >> 14;
        d2 = cr * cr;
      }
      const int n = d2 >> 2;
      if (n >= 370) continue;
      const int v = (CAPP[n] * lvl) >> 8;
      if (v == 0) continue;
      add3((y * FRAME_W + x) * 3, v, (v * 222) >> 8, (v * 150) >> 8);
    }
}

// where a ball has just gone down, the gap between the flippers glows
void drawDrain() {
  for (int y = 112; y < FRAME_H; y++) {
    const int dy = 2 * y + 1 - 250;
    for (int x = 14; x < 46; x++) {
      const int dx = 2 * x + 1 - 58;
      const int n = dx * dx + dy * dy;
      if (n >= 2917) continue;
      const int d8 = ISQ[n];
      if (d8 >= 90) continue;
      const int v = (AURAP[d8 + 4] * drainN) >> 9;
      if (v == 0) continue;
      add3((y * FRAME_W + x) * 3, v, (v * 120) >> 8, (v * 60) >> 8);
    }
  }
}

void drawBall(int i, bool queued, int rank) {
  int bq = bx[i] >> 12;
  int cq = by[i] >> 12;
  if (queued) {
    bq = ENTRY_X >> 12;
    cq = (ENTRY_Y - rank * 360448) >> 12;
  }
  const int cx = bq >> 4;
  const int cy = cq >> 4;
  // the glow
  for (int y = imax(0, cy - 10); y <= imin(FRAME_H - 1, cy + 10); y++) {
    const int dy = 16 * y + 8 - cq;
    for (int x = imax(0, cx - 10); x <= imin(FRAME_W - 1, cx + 10); x++) {
      const int dx = 16 * x + 8 - bq;
      const int d2 = dx * dx + dy * dy;
      if (d2 >= 25600) continue;
      const int v = (GLOWB[d2 >> 7] * 255) >> 8;
      if (v == 0) continue;
      add3((y * FRAME_W + x) * 3, (v * HALO[i * 3]) >> 8, (v * HALO[i * 3 + 1]) >> 8, (v * HALO[i * 3 + 2]) >> 8);
    }
  }
  // the tail
  if (!queued)
    for (int j = 0; j < TN; j++) {
      const int hi = (i * TN + ((hh - j + TN) % TN)) * 2;
      const int tq2 = hist[hi] >> 12;
      const int uq = hist[hi + 1] >> 12;
      const int amp = (210 * (TN - j)) / TN;
      const int sc = 256 + 18 * j;
      const int tx = tq2 >> 4;
      const int ty = uq >> 4;
      for (int y = imax(0, ty - 3); y <= imin(FRAME_H - 1, ty + 3); y++) {
        const int dy = 16 * y + 8 - uq;
        for (int x = imax(0, tx - 3); x <= imin(FRAME_W - 1, tx + 3); x++) {
          const int dx = 16 * x + 8 - tq2;
          const int n = (((dx * dx + dy * dy) * sc) >> 8) >> 2;
          if (n >= 450) continue;
          const int v = (TAILP[n] * amp) >> 8;
          if (v == 0) continue;
          add3((y * FRAME_W + x) * 3, (v * 215) >> 8, (v * 228) >> 8, v);
        }
      }
    }
  // the body
  for (int y = imax(0, cy - 3); y <= imin(FRAME_H - 1, cy + 3); y++) {
    const int dy = 16 * y + 8 - cq;
    for (int x = imax(0, cx - 3); x <= imin(FRAME_W - 1, cx + 3); x++) {
      const int dx = 16 * x + 8 - bq;
      const int n = (dx * dx + dy * dy) >> 2;
      if (n >= 530) continue;
      const int cover = BALLP[n];
      if (cover == 0) continue;
      const int hx = dx + 14;
      const int hy = dy + 14;
      const int hn = (hx * hx + hy * hy) >> 2;
      const int hl = hn < 230 ? HLP[hn] : 0;
      const int lum = 128 + ((BALLS[n] * 56) >> 8) + ((hl * 71) >> 8);
      const int o = (y * FRAME_W + x) * 3;
      const int rr = (lum * 246) >> 8;
      const int gg = (lum * 250) >> 8;
      fb[o] = (uint8_t)(fb[o] + (((rr - fb[o]) * cover) >> 8));
      fb[o + 1] = (uint8_t)(fb[o + 1] + (((gg - fb[o + 1]) * cover) >> 8));
      fb[o + 2] = (uint8_t)(fb[o + 2] + (((lum - fb[o + 2]) * cover) >> 8));
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (layoutNow == 0 || !fb) {
    PFCanvas::present();
    return;
  }
  const Lay& L = LAY[layoutNow - 1];

  // the room light: the ground's colour and the place of the lamp over the board drift for ever
  const int sr = 22 * (256 + ((SIN[ph[0] >> 22] * AMB) >> 14));
  const int sg = 13 * (256 + ((SIN[ph[1] >> 22] * AMB) >> 14));
  const int sb = 54 * (256 + ((SIN[ph[2] >> 22] * AMB) >> 14));
  const int ox = (SIN[ph[3] >> 22] * 6) >> 14;
  const int oy = (SIN[ph[4] >> 22] * 10) >> 14;
  // the light by column: the board's lean and its vignette
  for (int x = 0; x < FRAME_W; x++) {
    int g = 256 + (((x - 32) * tq) >> 14);
    if (g < 40) g = 40;
    tg[x] = g;
    const int dx = x - 32 - ox;
    colG[x] = ((255 - ((dx * dx) >> 4)) * g) >> 8;
    // where the afterglow cells sit under this column, and how far between two of them
    const int u = x < 4 ? 0 : x > 60 ? 56 : x - 4;
    gxa[x] = u >> 3;
    gxb[x] = (u >> 3) < 7 ? (u >> 3) + 1 : 7;
    gxf[x] = (u & 7) * 32;
  }
  // the ground
  for (int y = 0; y < FRAME_H; y++) {
    const int dy = y - 72 - oy;
    const int gy = 230 - ((dy * dy) >> 5);
    const int uy = y < 4 ? 0 : y > 124 ? 120 : y - 4;
    const int cy0 = (uy >> 3) * 8;
    const int cy1 = (uy >> 3) < 15 ? cy0 + 8 : cy0;
    const int fy = (uy & 7) * 32;
    for (int c = 0; c < 8; c++) rv[c] = (gl[cy0 + c] * (256 - fy) + gl[cy1 + c] * fy) >> 8;
    int o = y * FRAME_W * 3;
    for (int x = 0; x < FRAME_W; x++) {
      const int fx = gxf[x];
      const int q = (rv[gxa[x]] * (256 - fx) + rv[gxb[x]] * fx) >> 16;
      const int v = ((gy * colG[x]) >> 8) + ((q * GLK) >> 3);
      fb[o++] = (uint8_t)((v * sr) >> 16);
      fb[o++] = (uint8_t)((v * sg) >> 16);
      fb[o++] = (uint8_t)((v * sb) >> 16);
    }
  }
  // the neon lines, rippled when the table is hit
  for (int k = 0; k < nLP; k++) {
    const int p = lpPos[k];
    const int c = lpC[k];
    const int g = lpG[k];
    int m = 196 + ((rip * SIN[(lpS[k] * 28 + rclk) & 1023] * 3) >> 16);
    m = m < 50 ? 50 : m > 440 ? 440 : m;
    m = (m * tg[p & 63]) >> 8;
    const int w = lpW[k];
    const int v = (w * m) >> 8;
    int r = (PALR[c] * v) >> 8;
    int gr = (PALG[c] * v) >> 8;
    int b = (PALB[c] * v) >> 8;
    if (g != 0) {
      const int wh = (w * sf[g - 1]) >> 8;
      r += wh;
      gr += (wh * 220) >> 8;
      b += (wh * 150) >> 8;
    }
    add3(p * 3, r, gr, b);
  }
  for (int k = 0; k < L.nIns; k++) drawInsert(k, L.ins[k * 2], L.ins[k * 2 + 1]);
  for (int k = 0; k < L.nBum; k++) drawBumper(k, L.bum[k]);
  drawFlipper(0);
  drawFlipper(1);
  if (drainN > 0) drawDrain();
  int rank = 0;
  for (int i = 0; i < nb; i++) {
    if (bs[i] == 1) drawBall(i, false, 0);
    else if (bs[i] == 0) drawBall(i, true, rank++);
  }
  int o = 0;
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++, o += 3) PFCanvas::setPixel(x, y, fb[o], fb[o + 1], fb[o + 2]);
  PFCanvas::present();
}
}  // namespace SilverBall
