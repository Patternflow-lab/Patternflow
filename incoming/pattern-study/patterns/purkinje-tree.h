// ===== Patternflow pattern =====
// Title:   Purkinje Tree
// Family:  entoptic
// Idea:    The blood vessels that lie in front of the retina cast a tree of shadow the eye never sees, because a shadow that stays on the same cells fades from sight, so the tree shows only while the lamp held up to the eye moves or the eye itself jumps: it rises dark on the edges it moves toward with a pale ghost on the edges it leaves, slides across the field with every jump of the gaze, sinks back into the glow while the hand rests and stands up whole after each blink, seen through a tear film whose lumps drift down and thicken until the next blink lays it smooth.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Purkinje tree, the entoptic shadow of the retinal vessels Jan Evangelista Purkyne described in 1823; Troxler fading, Ignaz Troxler 1804; the blue field entoptic phenomenon, Richard Scheerer 1924; the tear film's lumps and the afterimage of a light; original, pattern round 555
// Round:   555
// ===============================
// @matrix 64x128
// @knobs Sweep=-1..1, Vessels=0..4, Linger=-1..1, Lamp=-1..1
//
// Twin of purkinje-tree.js: the same integers in the same order, so the panel
// shows the frames the Lab does. See the JS for what the knobs and the picture do.
//
// Cost: the tree is grown once into a map of its shadow, and again when
// Vessels turns. A frame samples that map shifted under each LED and keeps
// the shadow each LED has had. The light, its afterimage and the tear film's
// two grids of lumps are worked out once for each block of 2 by 2 LEDs, and
// rows the lid does not cross take a shorter path, and an LED with no vessel
// under it and almost none remembered a shorter one still. Then the white
// cells are splatted. Buffers: the shadow map, the two memories, the block light, the
// frame and the stack the tree grows from, 113 KB from PFMem.
#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace PurkinjeTree {
const char* NAME = "Purkinje Tree";
const char* const KNOB_LABELS[4] = {"Sweep", "Vessels", "Linger", "Lamp"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NPX = W * H;
constexpr int BW = W >> 1, BH = H >> 1, NBK = BW * BH;
constexpr int M = 34;
constexpr int32_t GXR = 12, GYR = 22;
constexpr int32_t SLIM = 10 << 8;
constexpr int32_t FREE = 65535;
constexpr int VW = W + 2 * M, VH = H + 2 * M;
constexpr int32_t TICK = 16667;
constexpr int WARM = 90;
constexpr int32_t FX = 37 << 8, FY = 62 << 8;
constexpr int32_t EYS = 196;
constexpr int32_t DX = 3 << 8, DY = 78 << 8;
constexpr int32_t FAZ = 7 << 8;
constexpr int32_t CX = 32 << 8, CY = 64 << 8;
constexpr int NSTK = 1024;
constexpr int NP = 24, PL = 32;
constexpr int NS = 56;
constexpr int NR = 1024;
constexpr int32_t C1 = 12, G1W = 8, G1H = 16, C2 = 5, G2W = 16, G2H = 40;
constexpr int32_t TAMP = 260;
constexpr int32_t SHIFT = 200;
constexpr int32_t SHC = 40;
constexpr int32_t PEAK = 205;
constexpr int32_t RES = 72;
constexpr int32_t KA = 300;
constexpr int32_t ARC = 0, TRUNK = 1, OUTB = 2, INB = 3;

static const int32_t CANDLE[3] = {255, 120, 40};
static const int32_t TORCH[3] = {255, 240, 222};
static const int32_t BLUE[3] = {64, 120, 255};
static const int32_t LENC[3] = {60, 34, 25};
static const int32_t GENS[5] = {0, 1, 2, 3, 5};
static const int32_t WMIN[5] = {400, 330, 270, 220, 180};
static const int32_t BRSTEP[5] = {28, 22, 17, 13, 10};

static int16_t SIN[1024];
static int16_t ATAN[257];
static int16_t EXPD[1024];
static int16_t PROF[257];
static int16_t PULSE[1024];
static int16_t SM[257];
static bool tabled = false;

static uint8_t* V = nullptr;    // VW * VH, the vessels' shadow
static uint16_t* A = nullptr;   // NPX, what each LED remembers of its shadow, Q8
static uint16_t* B = nullptr;   // NBK, what each block remembers of the light on it, Q8
static int16_t* GK = nullptr;   // NBK * 3, each block's light gains, Q8
static uint8_t* OUT = nullptr;  // NPX * 3, the frame
static int32_t* STK = nullptr;  // NSTK * 8, vessels waiting to grow

static int16_t RAMP[NR * 3];
static int16_t RL[NR];
static int16_t PX[NP * PL], PY[NP * PL];
static int8_t G1[G1W * G1H], G2[G2W * G2H];
static int32_t C1X[BW * 3], C2X[BW * 3];
static int32_t SU[NS], SP[NS], SV[NS];
static int32_t DX2[W];
static int32_t COL1[G1W], COL2[G2W];

float sweepK = 0.0f;
float vesselsK = 2.0f;
float lingerK = 0.0f;
float lampK = 0.06f;

static int init = 0;
static int32_t acc = 0, tk = 0, pend = 0;
static uint32_t sr = 1, seed = 1;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15, nv = -1, rk4 = -9999, fresh = 1;
static int32_t t1x = 0, t1y = 0, t2x = 0, t2y = 0, tsb = 0;
static int32_t ph1 = 0, ph2 = 0, ph3 = 0, ph4 = 0, hcx = CX, hcy = CY;
static int32_t hold = 0, sdir = 0, sgn = 1, htx = CX, hty = CY, bx = CX, by = CY;
static int32_t q1 = 0, q2 = 0, q3 = 0, hx = CX, hy = CY;
static int32_t gx = 0, gy = 0, gtx = 0, gty = 0, gjump = 0, sacN = 200, micN = 60, lid = -1, blinkN = 1800;
static int32_t beat = 0, beatLen = 56, pul = 0, pvel = 0;
static int32_t sx = 0, sy = 0, tx = 0, ty = 0, btx = 0, bty = 0;

static inline int32_t clampi(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }
static inline int32_t COS(int32_t a) { return SIN[(a + 256) & 1023]; }
static inline uint32_t rnd32() { return esp_random(); }
static int32_t isqrt(int32_t n0) {
  if (n0 <= 0) return 0;
  uint32_t v = (uint32_t)n0;
  uint32_t bit = 1u << ((31 - __builtin_clz(v)) & ~1);
  uint32_t res = 0;
  while (bit) {
    if (v >= res + bit) {
      v -= res + bit;
      res = (res >> 1) + bit;
    } else {
      res >>= 1;
    }
    bit >>= 2;
  }
  return (int32_t)res;
}
static inline uint32_t xr() {
  uint32_t x = sr;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  sr = x;
  return x;
}
static inline int32_t rr(int32_t m) { return (int32_t)(((xr() >> 16) * (uint32_t)m) >> 16); }

static int32_t iatan2(int32_t y, int32_t x) {
  if (x == 0 && y == 0) return 0;
  const int32_t ax = iabs(x), ay = iabs(y);
  int32_t a = ay <= ax ? ATAN[(ay * 256) / ax] : 256 - ATAN[(ax * 256) / ay];
  if (x < 0) a = 512 - a;
  return y < 0 ? -a : a;
}
static inline int32_t wrapA(int32_t a) { return ((a + 512) & 1023) - 512; }
static inline int32_t len8(int32_t x, int32_t y) { return isqrt((x >> 4) * (x >> 4) + (y >> 4) * (y >> 4)) << 4; }

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  {
    int32_t a = 0;
    for (int k = 0; k <= 256; k++) {
      while (a < 128 && (int32_t)SIN[a] * 256 < k * (int32_t)SIN[a + 256]) a++;
      ATAN[k] = (int16_t)a;
    }
  }
  {
    int32_t e = 1 << 24;
    for (int i = 0; i < 1024; i++) {
      EXPD[i] = (int16_t)((e + 2048) >> 12);
      e = (int32_t)(((int64_t)e * 16128) / 16384);
    }
  }
  for (int q = 0; q <= 256; q++) {
    const int32_t u = 256 - q;
    PROF[q] = (int16_t)((255 * isqrt(u * u * u)) >> 12);
  }
  for (int i = 0; i < 1024; i++) {
    if (i < 96) PULSE[i] = (int16_t)((i * 256) / 96);
    else PULSE[i] = (int16_t)((256 * EXPD[clampi(((i - 96) * 64) / 170, 0, 1023)]) >> 12);
  }
  for (int f = 0; f <= 256; f++) SM[f] = (int16_t)((f * f * (768 - 2 * f)) >> 16);
  tabled = true;
}

// one step of shadow, a soft disc of radius w (Q8) at (x, y) (Q8), kept where it is darkest
static void stamp(int32_t x, int32_t y, int32_t w) {
  const int32_t R = w + 160;
  const int32_t R2 = (R * R) >> 8;
  const int32_t shade = imin(255, 120 + ((w * 100) >> 8));
  const int32_t x0 = (x - R) >> 8, x1 = (x + R) >> 8, y0 = (y - R) >> 8, y1 = (y + R) >> 8;
  for (int32_t yy = y0; yy <= y1 + 1; yy++) {
    const int32_t Y = yy + M;
    if (Y < 0 || Y >= VH) continue;
    const int32_t dy = yy * 256 - y;
    for (int32_t xx = x0; xx <= x1 + 1; xx++) {
      const int32_t X = xx + M;
      if (X < 0 || X >= VW) continue;
      const int32_t dx = xx * 256 - x;
      const int32_t d2 = (dx * dx + dy * dy) >> 8;
      const int32_t q = (d2 << 8) / R2;
      if (q >= 256) continue;
      const int32_t v = (PROF[q] * shade) >> 8;
      const int o = Y * VW + X;
      if (v > V[o]) V[o] = (uint8_t)v;
    }
  }
}

static int push(int n, int32_t x, int32_t y, int32_t a, int32_t w, int32_t g, int32_t len, int32_t kind, int32_t side) {
  if (n >= NSTK) return n;
  int32_t* K = STK + n * 8;
  K[0] = x;
  K[1] = y;
  K[2] = a;
  K[3] = w;
  K[4] = g;
  K[5] = len;
  K[6] = kind;
  K[7] = side;
  return n + 1;
}

static void buildTree() {
  memset(V, 0, VW * VH);
  const int32_t G = GENS[nv], wmin = WMIN[nv], brs = BRSTEP[nv];
  const uint32_t keep = sr;
  sr = seed ^ 0x9e3779b9u;
  if (!sr) sr = 1;
  int n = 0;
  n = push(n, DX, DY, -200, 760, 0, 400, ARC, 1);
  n = push(n, DX, DY - 300, -176, 590, 0, 400, ARC, 1);
  n = push(n, DX, DY, 196, 740, 0, 400, ARC, -1);
  n = push(n, DX, DY + 300, 172, 580, 0, 400, ARC, -1);
  n = push(n, DX, DY, -286, 600, 0, 300, TRUNK, 1);
  n = push(n, DX, DY, 290, 610, 0, 300, TRUNK, -1);
  n = push(n, DX, DY, -340, 470, 0, 260, TRUNK, 1);
  n = push(n, DX, DY, 350, 460, 0, 260, TRUNK, -1);
  while (n > 0) {
    n--;
    const int32_t* K = STK + n * 8;
    int32_t x = K[0], y = K[1], a = K[2], w = K[3];
    const int32_t g = K[4], kind = K[6], side = K[7];
    int32_t len = K[5];
    int32_t kap = 0;
    int32_t nextBr = (brs >> 1) + rr(brs);
    int32_t bside = (rr(2) << 1) - 1;
    int32_t a0 = a;
    int32_t swept = 0, angp = iatan2(((y - FY) * EYS) >> 8, x - FX);
    const int32_t R = kind == ARC ? (w > 650 ? 23 << 8 : 20 << 8) : 0;
    while (len-- > 0) {
      const int32_t rx = x - FX, ry = y - FY;
      const int32_t r = len8(rx, ry);
      const int32_t ang = iatan2(ry, rx);
      int32_t want;
      if (kind == ARC) {
        const int32_t eyv = (ry * EYS) >> 8;
        const int32_t re = len8(rx, eyv), ae = iatan2(eyv, rx);
        swept += wrapA(ae - angp);
        angp = ae;
        const int32_t pull = clampi(((re - R) * 12) >> 8, -170, 170);
        if ((swept < 0 ? -swept : swept) < 290) {
          const int32_t t = (ae + side * 256 + side * pull) & 1023;
          want = iatan2((SIN[t] * 256) / EYS, COS(t));
        } else {
          want = a;
        }
      } else if (kind == TRUNK) {
        want = iatan2(y - DY, x - DX);
      } else if (kind == OUTB) {
        want = a0 + (wrapA(ang - a0) >> 2);
        if (x > FX && ((side > 0 && y > FY - (5 << 8)) || (side < 0 && y < FY + (5 << 8)))) want = ang - side * 120;
      } else {
        want = ang + 512;
      }
      const int32_t turn = clampi(wrapA(want - a) >> 3, -6, 6);
      kap = clampi(kap + rr(5) - 2, -7, 7);
      a = (a + turn + (kap >> 1)) & 1023;
      x += (COS(a) * 128) >> 14;
      y += (SIN[a] * 128) >> 14;
      int32_t sw = kind == INB ? (w * clampi((r - FAZ) >> 4, 64, 256)) >> 8 : w;
      // and every vessel thins to a point over the last eight LEDs before the line to the right of the centre
      if (x > FX + (2 << 8)) sw = (sw * clampi((side > 0 ? FY - (4 << 8) - y : y - FY - (4 << 8)) >> 3, 64, 256)) >> 8;
      stamp(x, y, sw);
      if (x < -((M - 2) << 8) || x > ((W + M - 2) << 8) || y < -((M - 2) << 8) || y > ((H + M - 2) << 8)) break;
      if (r < FAZ + (kind == INB ? 256 : 768)) break;
      if (x > FX + (2 << 8) && (side > 0 ? y > FY - (4 << 8) : y < FY + (4 << 8))) break;
      if ((len & 15) == 0) w = (w * 250) >> 8;
      if (g == 0 && w < 300) w = 300;
      if (w < wmin) break;
      if (--nextBr <= 0) {
        nextBr = (brs >> 1) + rr(brs + (brs >> 1));
        if (g < G) {
          if (rr(3)) bside = -bside;
          const int32_t da = 80 + rr(110);
          const int32_t ca = (a + bside * da) & 1023;
          int32_t cw = (w * (150 + rr(44))) >> 8;
          const bool toward = COS(ca) * (-rx >> 8) + SIN[ca] * (-ry >> 8) > 0;
          const int32_t ck = toward && r < (34 << 8) ? INB : OUTB;
          if (ck == INB) cw = (cw * 200) >> 8;
          if (cw >= wmin) n = push(n, x, y, ca, cw, g + 1, ck == INB ? (r - FAZ) >> 7 : 60 + ((cw * 120) >> 8), ck, side);
          w = (w * (g == 0 ? 246 : 236)) >> 8;
          // the vessel gives way to its branch: an arcade or a trunk kinks a little, a branch forks
          const int32_t kink = g == 0 ? da >> 3 : da >> 1;
          a = (a - bside * kink) & 1023;
          a0 = (a0 - bside * kink) & 1023;
        }
      }
    }
  }
  sr = keep;
}

static void buildPaths() {
  const uint32_t keep = sr;
  sr = seed ^ 0x7f4a7c15u;
  if (!sr) sr = 1;
  for (int p = 0; p < NP; p++) {
    const int32_t th0 = (p * 1024) / NP + rr(40);
    const int32_t dth = (50 + rr(70)) * ((p & 1) ? 1 : -1);
    const int32_t rout = (13 << 8) + rr(9 << 8);
    const int32_t rin = FAZ + 256 + rr(3 << 8);
    const int32_t ph = rr(1024);
    for (int i = 0; i < PL; i++) {
      int32_t r, th;
      if (i < 10) {
        r = rout + ((rin - rout) * i) / 10;
        th = th0 + (dth * 2 * i) / 100;
      } else if (i < 22) {
        r = rin;
        th = th0 + (dth * (20 + ((i - 10) * 60) / 12)) / 100;
      } else {
        r = rin + ((rout - rin) * (i - 21)) / 10;
        th = th0 + (dth * (80 + ((i - 21) * 20) / 10)) / 100;
      }
      r += (SIN[(ph + i * 97) & 1023] * 150) >> 14;
      th &= 1023;
      PX[p * PL + i] = (int16_t)(FX + ((COS(th) * (r >> 4)) >> 10));
      PY[p * PL + i] = (int16_t)(FY + ((SIN[th] * (r >> 4)) >> 10));
    }
  }
  for (int j = 0; j < NS; j++) {
    SU[j] = rr((PL - 1) << 8);
    SP[j] = rr(NP);
    SV[j] = 150 + rr(210);
  }
  sr = keep;
}

static void film() {
  for (int i = 0; i < G1W * G1H; i++) G1[i] = (int8_t)(rr(256) - 128);
  for (int i = 0; i < G2W * G2H; i++) G2[i] = (int8_t)(rr(256) - 128);
  tsb = 0;
}

static void tick() {
  tk++;
  const int32_t move = k1 + 256;
  if (--hold <= 0) {
    const int32_t base = move < 256 ? 50 + (((256 - move) * 330) >> 8) : 50 - (((move - 256) * 34) >> 8);
    hold = base + rr(base + 20);
    if (rr(65536) < (((512 - move) * (512 - move)) >> 4)) hold += 90 + rr(60 + ((512 - move) >> 1));
    sdir = (sdir + rr(161) - 80) & 1023;
    sgn = -sgn;
    const int32_t amp = (((6 << 8) + rr(8 << 8) + ((move * (6 << 8)) >> 9)) * 128) >> 8;
    htx = hcx + ((sgn * COS(sdir) * (amp >> 4)) >> 10);
    hty = hcy + ((sgn * SIN[sdir] * (amp >> 4)) >> 10);
  }
  ph1 = (ph1 + 23) & 0xfffff;
  ph2 = (ph2 + 15) & 0xfffff;
  ph3 = (ph3 + 9) & 0xfffff;
  ph4 = (ph4 + 31) & 0xfffff;
  hcx = CX + ((SIN[(ph1 >> 10) & 1023] * 14) >> 6) + ((SIN[(ph3 >> 10) & 1023] * 8) >> 6);
  hcy = CY + ((SIN[((ph2 >> 10) + 300) & 1023] * 30) >> 6) + ((SIN[(ph4 >> 10) & 1023] * 10) >> 6);
  const int32_t sp = 24 + ((move * 40) >> 9);
  bx += ((htx - bx) * sp) >> 8;
  by += ((hty - by) * sp) >> 8;
  q1 = (q1 + 22) & 1023;
  q2 = (q2 + 47) & 1023;
  q3 = (q3 + 61) & 1023;
  const int32_t tw = (move * move) >> 9;
  hx = bx + (((SIN[q1] + SIN[q3]) * tw) >> 13);
  hy = by + (((SIN[(q2 + 200) & 1023] + SIN[q1]) * tw) >> 13);
  if (--sacN <= 0) {
    sacN = 180 + rr(240);
    gtx = (rr(2 * GXR + 1) - GXR) * 256;
    gty = (rr(2 * GYR + 1) - GYR) * 256;
    gjump = 3;
  } else if (--micN <= 0) {
    micN = 30 + rr(60);
    gtx = clampi(gtx + rr(257) - 128, -(GXR << 8), GXR << 8);
    gty = clampi(gty + rr(257) - 128, -(GYR << 8), GYR << 8);
    gjump = 2;
  }
  if (gjump > 0) {
    gx += (gtx - gx) / gjump;
    gy += (gty - gy) / gjump;
    gjump--;
  }
  if (lid >= 0) {
    lid++;
    if (lid == 7) film();
    if (lid > 20) lid = -1;
  } else if (--blinkN <= 0) {
    blinkN = 1500 + rr(2100);
    lid = 0;
  }
  t1y = (t1y + 5) % ((G1H * C1) << 8);
  t1x = (t1x + 1) % ((G1W * C1) << 8);
  t2y = (t2y + 9) % ((G2H * C2) << 8);
  t2x = (t2x + ((G2W * C2) << 8) - 2) % ((G2W * C2) << 8);
  if (tsb < 100000) tsb++;
  beat += (1024 << 8) / beatLen;
  if (beat >= (1024 << 8)) {
    beat -= 1024 << 8;
    beatLen = 50 + rr(12);
  }
  const int32_t bp = beat >> 8;
  pul = PULSE[bp];
  pvel = bp < 96 ? 256 : 0;
  const int32_t v = 60 + ((pul * 3) >> 2) + pvel;
  for (int j = 0; j < NS; j++) {
    SU[j] += (v * SV[j]) >> 8;
    if (SU[j] >= ((PL - 1) << 8)) {
      SU[j] -= (PL - 1) << 8;
      SP[j] = rr(NP);
      SV[j] = 150 + rr(210);
    }
  }
  pend++;
}

static void ramp() {
  if (k4 == rk4) return;
  rk4 = k4;
  int32_t lamp[3];
  for (int c = 0; c < 3; c++)
    lamp[c] = k4 < 0 ? TORCH[c] + (((CANDLE[c] - TORCH[c]) * -k4) >> 8) : TORCH[c] + (((BLUE[c] - TORCH[c]) * k4) >> 8);
  for (int i = 0; i < NR; i++) {
    const int32_t d = isqrt((i * 16 + 8) << 8);
    for (int c = 0; c < 3; c++) {
      const int32_t e = EXPD[imin(1023, (d * 4) / LENC[c])];
      RAMP[i * 3 + c] = (int16_t)((lamp[c] * ((PEAK * (30 + ((226 * e) >> 12))) >> 8)) >> 8);
    }
    RL[i] = (int16_t)((RAMP[i * 3] * 3 + RAMP[i * 3 + 1] * 4 + RAMP[i * 3 + 2]) >> 3);
  }
}

static void reset() {
  init = 0;
  acc = 0;
  tk = 0;
  pend = 0;
  nv = -1;
  rk4 = -9999;
  fresh = 1;
  t1x = t1y = t2x = t2y = tsb = 0;
  ph1 = ph2 = ph3 = ph4 = 0;
  hcx = CX;
  hcy = CY;
  hold = 0;
  sdir = 0;
  sgn = 1;
  htx = bx = hx = CX;
  hty = by = hy = CY;
  q1 = q2 = q3 = 0;
  gx = gy = gtx = gty = gjump = 0;
  sacN = 200;
  micN = 60;
  lid = -1;
  blinkN = 1800;
  beat = 0;
  beatLen = 56;
  pul = pvel = 0;
  sx = sy = tx = ty = btx = bty = 0;
  memset(A, 0, NPX * sizeof(uint16_t));
  memset(B, 0, NBK * sizeof(uint16_t));
  memset(GK, 0, NBK * 3 * sizeof(int16_t));
  memset(OUT, 0, NPX * 3);
}

void setup() {
  if (!tabled) tables();
  if (!V) V = (uint8_t*)PFMem::alloc(VW * VH);
  if (!A) A = (uint16_t*)PFMem::alloc(NPX * sizeof(uint16_t));
  if (!B) B = (uint16_t*)PFMem::alloc(NBK * sizeof(uint16_t));
  if (!GK) GK = (int16_t*)PFMem::alloc(NBK * 3 * sizeof(int16_t));
  if (!OUT) OUT = (uint8_t*)PFMem::alloc(NPX * 3);
  if (!STK) STK = (int32_t*)PFMem::alloc(NSTK * 8 * sizeof(int32_t));
  if (V && A && B && GK && OUT && STK) reset();
}

static bool ready() { return V && A && B && GK && OUT && STK; }

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

static int32_t follow(int32_t n, int32_t mul) {
  const int32_t tau = (mul * 12 * 4096) / EXPD[((k3 + 256) * 3) >> 3];
  const int32_t step = 4096 / tau;
  int32_t keep = 4096;
  for (int32_t i = 0; i < n; i++) keep -= (keep * step) >> 12;
  return 4096 - keep;
}

static void scroll(uint16_t* Q, int32_t w, int32_t h, int32_t dx, int32_t dy) {
  const int32_t y0 = dy > 0 ? h - 1 : 0, y1 = dy > 0 ? -1 : h, ys = dy > 0 ? -1 : 1;
  const int32_t x0 = dx > 0 ? w - 1 : 0, x1 = dx > 0 ? -1 : w, xs = dx > 0 ? -1 : 1;
  for (int32_t y = y0; y != y1; y += ys) {
    const int32_t syy = y - dy;
    for (int32_t x = x0; x != x1; x += xs) {
      const int32_t sxx = x - dx;
      Q[y * w + x] = sxx >= 0 && sxx < w && syy >= 0 && syy < h ? Q[syy * w + sxx] : (uint16_t)FREE;
    }
  }
}

static void cell(int32_t p, int32_t u, int32_t k, int32_t sign) {
  if (u < 0) return;
  const int32_t i = u >> 8, fu = u & 255;
  const int32_t b = p * PL + i;
  const int32_t px = PX[b] + (((PX[b + 1] - PX[b]) * fu) >> 8) + tx * 256;
  const int32_t py = PY[b] + (((PY[b + 1] - PY[b]) * fu) >> 8) + ty * 256;
  const int32_t x0 = px >> 8, y0 = py >> 8, fx = px & 255, fy = py & 255;
  for (int32_t dy = 0; dy < 2; dy++)
    for (int32_t dx = 0; dx < 2; dx++) {
      const int32_t x = x0 + dx, y = y0 + dy;
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      const int32_t wgt = ((dx ? fx : 256 - fx) * (dy ? fy : 256 - fy)) >> 8;
      const int32_t g = (k * wgt) >> 8;
      const int32_t mm = sign > 0 ? 256 + g : 256 - g;
      const int q = (y * W + x) * 3;
      OUT[q] = (uint8_t)imin(255, (OUT[q] * mm) >> 8);
      OUT[q + 1] = (uint8_t)imin(255, (OUT[q + 1] * mm) >> 8);
      OUT[q + 2] = (uint8_t)imin(255, (OUT[q + 2] * mm) >> 8);
    }
}

static void paint() {
  const int32_t n = imin(pend, 8);
  pend = 0;
  const int32_t f = follow(n, 1), fl = follow(n, 5);
  sx = clampi(-(((hx - hcx) * SHIFT + (hcx - CX - gx) * SHC) >> 8), -SLIM, SLIM);
  sy = clampi(-(((hy - hcy) * SHIFT + (hcy - CY - gy) * SHC) >> 8), -SLIM, SLIM);
  const int32_t ntx = (gx + 128) >> 8, nty = (gy + 128) >> 8;
  if (ntx != tx || nty != ty) {
    scroll(A, W, H, ntx - tx, nty - ty);
    tx = ntx;
    ty = nty;
  }
  const int32_t kbx = tx >> 1, kby = ty >> 1;
  if (kbx != btx || kby != bty) {
    scroll(B, BW, BH, kbx - btx, kby - bty);
    btx = kbx;
    bty = kby;
  }
  ramp();
  const int32_t blue = k4 > 0 ? k4 : 0;
  const int32_t gD = 330 + ((blue * 80) >> 8) - (k4 < 0 ? (-k4 * 90) >> 8 : 0), gB = 150;
  const int32_t sw = 256 + ((pul * 18) >> 8);
  const int32_t ox = sx >> 8, oy = sy >> 8, fx = sx & 255, fy = sy & 255;
  const int32_t w00 = (256 - fx) * (256 - fy), w01 = fx * (256 - fy), w10 = (256 - fx) * fy, w11 = fx * fy;
  int32_t lidY = -(4 << 8);
  if (lid >= 0) {
    const int32_t L = lid;
    lidY = L < 5 ? ((L * (H + 8)) << 8) / 5 : L < 9 ? (H + 8) << 8 : (((20 - L) * (H + 8)) << 8) / 11;
  }
  const int32_t ex4 = hx >> 4, ey4 = hy >> 4;
  for (int bx = 0; bx < BW; bx++) {
    const int32_t X1 = ((bx << 9) + t1x) % ((G1W * C1) << 8), X2 = ((bx << 9) + t2x) % ((G2W * C2) << 8);
    const int32_t c1 = X1 / (C1 << 8), c2 = X2 / (C2 << 8);
    C1X[bx * 3] = c1;
    C1X[bx * 3 + 1] = SM[(X1 % (C1 << 8)) / C1];
    C1X[bx * 3 + 2] = (c1 + 1) % G1W;
    C2X[bx * 3] = c2;
    C2X[bx * 3 + 1] = SM[(X2 % (C2 << 8)) / C2];
    C2X[bx * 3 + 2] = (c2 + 1) % G2W;
  }
  const int32_t tc = 150 + imin(106, (tsb * 106) / 900);
  const int32_t fbl = fresh ? 4096 : fl;
  fresh = 0;
  const int32_t kz = 256 + ((k4 * (k4 < 0 ? 140 : 50)) >> 8);
  for (int by = 0; by < BH; by++) {
    const int32_t y = by << 1;
    const int32_t lr = clampi(((lidY - (y << 8)) * 43) >> 8, 0, 256);
    const int32_t open = 256 - lr;
    const int32_t fy2 = ((y << 4) + 8 - ey4) * ((y << 4) + 8 - ey4);
    const int32_t Y1 = ((y << 8) - t1y + ((G1H * C1) << 8)) % ((G1H * C1) << 8);
    const int32_t Y2 = ((y << 8) - t2y + ((G2H * C2) << 8)) % ((G2H * C2) << 8);
    const int32_t r1 = Y1 / (C1 << 8), f1 = SM[(Y1 % (C1 << 8)) / C1];
    const int32_t r2 = Y2 / (C2 << 8), f2 = SM[(Y2 % (C2 << 8)) / C2];
    const int32_t a1 = r1 * G1W, b1 = ((r1 + 1) % G1H) * G1W, a2 = r2 * G2W, b2 = ((r2 + 1) % G2H) * G2W;
    // the film blended down each of its columns for this row of blocks; a bilinear blend is the same either way round
    for (int c = 0; c < G1W; c++) COL1[c] = G1[a1 + c] * 256 + (G1[b1 + c] - G1[a1 + c]) * f1;
    for (int c = 0; c < G2W; c++) COL2[c] = G2[a2 + c] * 256 + (G2[b2 + c] - G2[a2 + c]) * f2;
    for (int bx = 0; bx < BW; bx++) {
      const int j = by * BW + bx;
      const int32_t dxl = (bx << 5) + 8 - ex4;
      const int32_t d2 = (((dxl * dxl + fy2) >> 8) * kz) >> 8;
      const int32_t kb = (d2 >> 4) > NR - 1 ? NR - 1 : d2 >> 4;
      const int32_t L = RL[kb];
      int32_t bm = B[j];
      if (bm == FREE) bm = L << 8;
      const int32_t g = clampi(256 + (((L - (bm >> 8)) * KA) >> 8), 40, 420);
      B[j] = (uint16_t)(bm + (((((L * open) >> 8) << 8) - bm) * fbl >> 12));
      int32_t gr = g, gg = g, gb = g;
      if (g < 256) {
        const int32_t t = 256 - g;
        gr = imax(0, 256 - ((t * 300) >> 8));
        gb = 256 - ((t * 140) >> 8);
      }
      const int32_t c1 = C1X[bx * 3], e1 = C1X[bx * 3 + 1], n1 = C1X[bx * 3 + 2];
      const int32_t c2 = C2X[bx * 3], e2 = C2X[bx * 3 + 1], n2 = C2X[bx * 3 + 2];
      const int32_t T = ((COL1[c1] * 256 + (COL1[n1] - COL1[c1]) * e1) >> 16) + (((COL2[c2] * 256 + (COL2[n2] - COL2[c2]) * e2) >> 16) >> 2);
      const int32_t tf = 256 + ((((T * tc) >> 8) * TAMP) >> 8);
      GK[j * 3] = (int16_t)((RAMP[kb * 3] * ((gr * tf) >> 8)) >> 8);
      GK[j * 3 + 1] = (int16_t)((RAMP[kb * 3 + 1] * ((gg * tf) >> 8)) >> 8);
      GK[j * 3 + 2] = (int16_t)((RAMP[kb * 3 + 2] * ((gb * tf) >> 8)) >> 8);
    }
  }
  if (lid >= 0)
    for (int x = 0; x < W; x++) {
      const int32_t dxl = (x << 4) - ex4;
      DX2[x] = dxl * dxl;
    }
  const int32_t tgtk = 256 - (RES + ((k3 * 56) >> 8)); // the longer the eye lingers, the more of a still tree it keeps
  for (int y = 0; y < H; y++) {
    const int32_t lr = clampi(((lidY - (y << 8)) * 43) >> 8, 0, 256);
    const int32_t fy2 = ((y << 4) - ey4) * ((y << 4) - ey4);
    const uint8_t* vr = V + (y - ty + M + oy) * VW + M - tx + ox;
    const int16_t* gkr = GK + (y >> 1) * BW * 3;
    uint16_t* ar = A + y * W;
    uint8_t* orow = OUT + y * W * 3;
    if (!lr) {
      // the lid is not on this row: the light as it is and the memory following the shadow.
      // The shift's blend is done down each column first, and a column serves the LED either side of it
      int32_t colR = vr[0] * (256 - fy) + vr[VW] * fy;
      for (int x = 0; x < W; x++) {
        const int32_t colL = colR;
        colR = vr[x + 1] * (256 - fy) + vr[x + 1 + VW] * fy;
        if (!(colL | colR)) {
          int32_t a = ar[x];
          if (a == FREE) a = 0;
          if (a < 256) {
            // no vessel over this LED and less than one step of one remembered: the light as it comes
            ar[x] = (uint16_t)(a + ((-a * f) >> 12));
            const int16_t* g = gkr + (x >> 1) * 3;
            uint8_t* q = orow + x * 3;
            q[0] = (uint8_t)(g[0] > 255 ? 255 : g[0]);
            q[1] = (uint8_t)(g[1] > 255 ? 255 : g[1]);
            q[2] = (uint8_t)(g[2] > 255 ? 255 : g[2]);
            continue;
          }
        }
        int32_t S = (colL * (256 - fx) + colR * fx) >> 16;
        S = (S * sw) >> 8;
        const int32_t tgt = S * tgtk;
        int32_t a = ar[x];
        if (a == FREE) a = tgt;
        const int32_t c = S - (a >> 8);
        int32_t m = c > 0 ? 256 - ((c * gD) >> 8) : 256 + ((-c * gB) >> 8);
        m = m < 24 ? 24 : m > 400 ? 400 : m;
        ar[x] = (uint16_t)(a + (((tgt - a) * f) >> 12));
        const int16_t* g = gkr + (x >> 1) * 3;
        uint8_t* q = orow + x * 3;
        const int32_t r0 = (g[0] * m) >> 8, r1 = (g[1] * m) >> 8, r2 = (g[2] * m) >> 8;
        q[0] = (uint8_t)(r0 > 255 ? 255 : r0);
        q[1] = (uint8_t)(r1 > 255 ? 255 : r1);
        q[2] = (uint8_t)(r2 > 255 ? 255 : r2);
      }
      continue;
    }
    const int32_t open = 256 - lr;
    const int32_t fo = lr > 128 ? 900 : f;
    for (int x = 0; x < W; x++) {
      const uint8_t* o = vr + x;
      int32_t S = (o[0] * w00 + o[1] * w01 + o[VW] * w10 + o[VW + 1] * w11) >> 16;
      S = (S * sw) >> 8;
      int32_t a = ar[x];
      if (a == FREE) a = S * tgtk;
      const int32_t c = S - (a >> 8);
      int32_t m = c > 0 ? 256 - ((c * gD) >> 8) : 256 + ((-c * gB) >> 8);
      m = clampi(m, 24, 400);
      m = (m * open) >> 8;
      const int32_t tgt = lr > 128 ? 0 : S * tgtk;
      ar[x] = (uint16_t)(a + (((tgt - a) * fo) >> 12));
      const int32_t d2 = (DX2[x] + fy2) >> 8;
      const int16_t* rp = RAMP + ((d2 >> 4) > NR - 1 ? NR - 1 : d2 >> 4) * 3;
      const int16_t* g = gkr + (x >> 1) * 3;
      uint8_t* q = orow + x * 3;
      q[0] = (uint8_t)imin(255, ((g[0] * m) >> 8) + ((rp[0] * lr * 115) >> 16));
      q[1] = (uint8_t)imin(255, ((g[1] * m) >> 8) + ((rp[1] * lr * 20) >> 16));
      q[2] = (uint8_t)imin(255, ((g[2] * m) >> 8) + ((rp[2] * lr * 8) >> 16));
    }
  }
  if (blue > 0) {
    const int32_t mac = (blue * 70) >> 8;
    const int32_t mx = (FX >> 8) + tx, my = (FY >> 8) + ty;
    for (int32_t y = my - 6; y <= my + 6; y++)
      for (int32_t x = mx - 6; x <= mx + 6; x++) {
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        const int32_t dxm = (x - mx) * 256, dym = (y - my) * 256;
        const int32_t qq = ((dxm * dxm + dym * dym) >> 8) / 36;
        if (qq >= 256) continue;
        const int32_t k = (PROF[qq] * mac) >> 8;
        const int q = (y * W + x) * 3;
        OUT[q] = (uint8_t)((OUT[q] * (256 - (k >> 1))) >> 8);
        OUT[q + 1] = (uint8_t)((OUT[q + 1] * (256 - (k >> 1))) >> 8);
        OUT[q + 2] = (uint8_t)((OUT[q + 2] * (256 - k)) >> 8);
      }
  }
  const int32_t vis = clampi(((k4 + 200) * 256) / 456, 0, 256);
  if (vis > 0 && lid < 0) {
    for (int j = 0; j < NS; j++) {
      const int32_t p = SP[j];
      cell(p, SU[j], (vis * 400) >> 8, 1);
      cell(p, SU[j] - 400, (vis * 110) >> 8, -1);
      cell(p, SU[j] - 800, (vis * 70) >> 8, -1);
    }
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &sweepK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &vesselsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &lingerK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &lampK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  k1 = knob256(sweepK, -256, 256);
  k2 = knob256(vesselsK, 0, 1024);
  k3 = knob256(lingerK, -256, 256);
  k4 = knob256(lampK, -256, 256);
  const int32_t nv0 = nv;
  nv = clampi((k2 + 128) >> 8, 0, 4);
  if (!init) {
    init = 1;
    sr = rnd32() | 1u;
    seed = xr();
    buildPaths();
    film();
    for (int t = 0; t < WARM; t++) tick();
  }
  if (nv != nv0) buildTree();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
  paint();
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !init) {
    PFCanvas::present();
    return;
  }
  const uint8_t* q = OUT;
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++, q += 3) PFCanvas::setPixel(x, y, q[0], q[1], q[2]);
  PFCanvas::present();
}
}  // namespace PurkinjeTree
