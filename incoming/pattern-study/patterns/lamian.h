// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Lamian
// Author:  patternflow-lab
// Lineage: hand-pulled noodles (lamian), stretched and folded by hand; original, pattern round 620
// Twin:    incoming/pattern-study/patterns/lamian.js (the JavaScript is the source of truth)
// Round:   620
//
// The device's copy of Lamian, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a Bhaskara sine, the tables
// across the rope and across a strand, the lamp's glow, and takes 72 KB from
// the heap in one piece for the per-LED buffers a frame fills: the nearest
// link's distance, its side, the link and the arc along the rope, the glow
// and the flour in the air. The statics come to about 30 KB. The rope moves
// at 30 ticks a second: a tick is 38 Verlet steps and 20 rounds of 39 length
// constraints without a square root, with a push against sharp folds every
// other round, and a finished hank being carried off gets the same. A frame
// visits the LEDs within reach of each link's own stretch once and keeps the
// nearest, then shades the rope with a few table reads and under twenty
// multiplies an LED. The wall and its steam come from a table of 65 glows
// built each frame and a steam grid four LEDs apart, and only where no rope
// covers them. Estimated on the board: 10.1 ms a frame at the opening knobs.
// The first update() pulls the rope for up to 1800 ticks before the panel
// opens. No libm call runs after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Lamian {
const char* NAME = "Lamian";
const char* const KNOB_LABELS[4] = {"Gluten", "Folds", "Flour", "Twist"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 33333;  // 30 ticks a second
constexpr int32_t M = 40;        // points on the rope
constexpr int32_t PRE = 1800;    // ticks of pulling before the panel opens at most: a minute
constexpr int32_t BY = 119;      // the board's top row
constexpr int32_t Y0 = -3 * 256; // the lowest the hands hold the ends, Q8: just above the panel
constexpr int32_t NP = 48;       // flour motes at most
constexpr int32_t NS = 24;       // puffs of steam from the pot at most
constexpr uint32_t D1 = 600000u; // the lamp's warmth: a turn in 600 s, in ticks of 1/1000 s
constexpr uint32_t D2 = 137000u; // the lamp's flicker of brightness: a turn in 137 s
constexpr uint32_t D3 = 371000u; // the daylight from the window behind: a turn in 371 s

// the rope's half-width for each number of folds made, Q8
static const int32_t RW[8] = {920, 1060, 1230, 1400, 1580, 1760, 1930, 2090};
// that for a rope thickened by tk of 256 and drawn tighter by twisting to tw of 256
static inline int32_t rwOf(int32_t k, int32_t tk, int32_t tw) { return (((RW[k > 7 ? 7 : k] * tk) >> 8) * tw) >> 8; }
// the doughs: plain wheat, yolk yellow, spinach green, buckwheat, beetroot, pumpkin
static const int32_t DOUGH[6][3] = {{236, 206, 150}, {248, 196, 86}, {140, 200, 106}, {176, 140, 116}, {214, 104, 124}, {242, 156, 72}};
static const int32_t FLW[3] = {246, 242, 232};  // flour
// gluten at -1, 0 and 1
static const int32_t T_REST[3] = {1920, 1700, 1440};  // each link at full stretch, Q8
static const int32_t T_STIFF[3] = {150, 205, 256};    // how much of a link's error a round takes back, of 256
static const int32_t T_BEND[3] = {96, 160, 224};     // how hard a fold sharper than about 74 degrees is pushed open, of 256
static const int32_t T_DAMP[3] = {247, 250, 253};     // how much of its speed a point keeps a tick, of 256
static const int32_t T_BOB[3] = {1300, 1800, 2300};   // the swing's height, Q8
static const int32_t T_BOBP[3] = {46, 39, 32};        // and its length, ticks
static const int32_t T_SPRD[3] = {44, 50, 54};        // the hands' spread, LEDs
static const int32_t T_GAP[3] = {-512, 1536, 2560};   // how far above the board the cook folds the loop, Q8
// the lamp up to the left, and the half-vector between it and the eye, Q8
constexpr int32_t LX = -115, LY = -141, LZ = 179;
constexpr int32_t HX = -62, HY = -76, HZ = 236;

float glutenK = 0.0f, foldsK = 2.0f, flourK = 0.0f, twistK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int16_t CYL[513], SQ[513];  // across the rope: how far round its face, Q12 of half a turn, and its depth, Q8
static int16_t EDG[513];  // the rope's edge darkening across it, Q8
static uint16_t SQT[2816];  // square roots of squared distances inside the rope, Q8, by 2048ths
static int16_t SP[256];   // one strand's roundness across it
static int16_t SPEC[257]; // a glossy highlight, c to the 24th
static int16_t SPF[512];  // each rope's strand roundness for the frame, blurred to a sheen where its strands are fine
static int16_t HV[64];    // each strand a shade lighter or darker
static int16_t GRN[64 * 9];  // the board's grain
static uint8_t* GLOW = nullptr;  // the heap block: the dark behind the rope,
static int16_t* D = nullptr;     // each LED's distance to the nearest link,
static int16_t* A = nullptr;     // the same with its side,
static int16_t* S = nullptr;     // the arc along the rope there, Q4,
static uint8_t* SG = nullptr;    // the link,
static uint8_t* FB = nullptr;    // and the flour in the air
static bool tablesBuilt = false;

static int32_t init = 0, acc = 0;
static uint32_t rs = 1;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;
// two ropes: the one in the hands, points 0..39, and the finished hank on its way to the pot, 40..79
static int32_t PX[2 * M], PY[2 * M], OX[2 * M], OY[2 * M];
static int32_t SA[2 * M];  // the arc to each point, Q4 LEDs
static int32_t SD[2 * M], SH[2 * M];  // each link's side facing, Q8
static int16_t LUX[2 * M], LUY[2 * M];  // each link's direction, Q12
static int32_t LLN[2 * M], LEJ[2 * M];  // each link's length, and how far past each joint it reaches
static int32_t NX[M], NY[M], NOX[M], NOY[M];  // the doubled rope while it is made
static int32_t rest = 400, n = 1, kf = 0, kmax = 5;
static int32_t ax = 0, ay = 0, bx = 0, by = 0;  // the hands, Q8
static int32_t ph = 0, pt = 0, dur = 40;  // the step of the pull, ticks into it, and its length
static int32_t sx = 0, sy = 0;  // where the moving hand set off from
// the hank going to the pot
static int32_t gon = 0, gax = 0, gay = 0, gbx = 0, gby = 0, gsx = 0, gsx2 = 0, gsy = 0, gsy2 = 0, gpt = 0, grest = 0, gn = 1, gk = 0, gdir = 1;
static int32_t cx = 32, sprd = 50;  // the middle of the hands and their spread, LEDs
static int32_t bob = 0, slap = 0;
static int32_t dg = 0;  // the dough
static int32_t DC[6];   // each rope's colour
static uint32_t lt1 = 0, lt2 = 0, lt3 = 0;  // the lamp's two clocks and the daylight's, ms
static int32_t FX[NP], FY[NP], FVX[NP], FVY[NP], FL[NP];
static int32_t BFL[W];  // flour lying on the board per column, of 256
// the steam: each puff's place and rise, Q8, its size, Q8 LEDs, and its life left and at the start, ticks
static int32_t SXs[NS], SYs[NS], SVs[NS], SRs[NS], SLs[NS], SL0s[NS];
static int32_t wt = 0, bt = 0, boil = 128;
static int32_t sdv = 0, hy = 0, tl = 0, tk = 256, lf = 256, gtk = 256, cs = 32, ss = 0;
static int32_t tw = 256, roll = 0;  // how much the twist draws the rope in, and how far the hands have rolled the plies
static int32_t STM[17 * 33], STR[17];  // the steam on a grid four LEDs apart, and one row of it
static int16_t BGL[195], STL[195];  // a frame's wall colour for each glow, and how far the steam moves it
static int32_t RP[16];  // each rope's look for the frame
struct Geo {
  int32_t rest, stiff, bend, damp, bobA, bobp, fla, bfl, rw, gap;
};
static Geo G;

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
// a knob between three anchors at -1, 0 and 1 (v is Q8, -256..256)
static inline int32_t at3(const int32_t* T, int32_t v) {
  return v < 0 ? T[0] + (T[1] - T[0]) * (v + 256) / 256 : T[1] + (T[2] - T[1]) * v / 256;
}
static inline int32_t COS(int32_t a) { return SIN[(a + 1024) & 4095]; }

static int32_t isqrt(int32_t n) {
  int32_t r = 0, b = 1 << 30;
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

// a hash, 0..255
static int32_t hsh(int32_t i, int32_t s) {
  uint32_t h = ((uint32_t)i * 0x27d4eb2du) ^ ((uint32_t)s * 0x9e3779b9u);
  h = (h ^ (h >> 15)) * 0x2c1b3c6du;
  h = (h ^ (h >> 12)) * 0x297a2d39u;
  return (int32_t)((h ^ (h >> 15)) & 255u);
}

static void tables() {
  if (tablesBuilt) return;
  if (!GLOW) {
    uint8_t* m = (uint8_t*)PFMem::alloc((size_t)N * 2 * 3 + (size_t)N * 3);
    if (!m) return;
    D = (int16_t*)m;
    A = D + N;
    S = A + N;
    GLOW = (uint8_t*)(S + N);
    SG = GLOW + N;
    FB = SG + N;
  }
  // Bhaskara's sine, 4096 to the turn, Q14
  for (int32_t a = 0; a < 4096; a++) {
    const int32_t p = a & 2047, q = p * (2048 - p);
    const int32_t v = (int32_t)((int64_t)16 * q * 16384 / (20971520 - 4 * q));
    SIN[a] = (int16_t)(a < 2048 ? v : -v);
  }
  for (int32_t i = 0, a = 0; i <= 256; i++) {
    while (a < 1024 && SIN[a] < i * 64) a++;
    CYL[256 + i] = (int16_t)((1024 + a) * 2);
    CYL[256 - i] = (int16_t)((1024 - a) * 2);
    SQ[256 + i] = SQ[256 - i] = (int16_t)isqrt(65536 - i * i);
    // the last tenth of the way round darkens into the rope's edge
    EDG[256 + i] = EDG[256 - i] = (int16_t)(i > 226 ? 256 - (i - 226) * 5 : 256);
  }
  for (int32_t i = 0; i < 2816; i++) SQT[i] = (uint16_t)isqrt((i << 11) + 1024);
  for (int32_t f = 0; f < 256; f++) {
    const int32_t x = 2 * f - 255;
    SP[f] = (int16_t)isqrt(65536 - x * x * 256 / 255);
  }
  for (int32_t c = 0; c <= 256; c++) {
    const int32_t c2 = (c * c) >> 8, c4 = (c2 * c2) >> 8, c8 = (c4 * c4) >> 8, c16 = (c8 * c8) >> 8;
    SPEC[c] = (int16_t)((c16 * c8) >> 8);
  }
  for (int32_t j = 0; j < 64; j++) HV[j] = (int16_t)(212 + ((hsh(j, 5) * 44) >> 8));
  for (int32_t y = 0; y < 9; y++)
    for (int32_t x = 0; x < 64; x++) GRN[y * 64 + x] = (int16_t)((hsh(x * 3 + (y >> 1) * 197, 9) >> 4) + (hsh(x >> 2, y + 30) >> 5));
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t dx = x + 14, dy = y + 30, d = isqrt(dx * dx + dy * dy * 2);
      const int32_t v = 64 - ((d * 50) >> 7);
      GLOW[y * W + x] = (uint8_t)(v < 0 ? 0 : v);
    }
  tablesBuilt = true;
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
static inline int32_t rndi(int32_t k) { return (int32_t)(((rnd() >> 16) * (uint32_t)k) >> 16); }

void setup() { tables(); }

// a burst of flour motes at (x, y), Q8, moving out at up to sp and up by up, Q8 a tick
static void flour(int32_t x, int32_t y, int32_t cnt, int32_t sp, int32_t up) {
  for (int32_t i = 0; i < NP && cnt > 0; i++) {
    if (FL[i] > 0) continue;
    cnt--;
    FX[i] = x + rndi(1024) - 512;
    FY[i] = y + rndi(512) - 256;
    FVX[i] = (rndi(512) - 256) * sp / 256;
    FVY[i] = -up + rndi(64) - 32;
    FL[i] = 160 + rndi(96);
  }
}

// a fresh rope, hanging short between the hands above the panel
static void newRope() {
  int32_t d = rndi(5);
  if (d >= dg) d++;
  dg = d;
  const int32_t e = rndi(6), t = rndi(112);
  for (int32_t c = 0; c < 3; c++) DC[c] = DOUGH[d][c] + (((DOUGH[e][c] - DOUGH[d][c]) * t) >> 8);
  n = 1;
  kf = 0;
  cx = 20 + rndi(25);
  sdv = rndi(17) - 8;
  hy = Y0 - rndi(20) * 256;
  tk = 208 + rndi(81);
  lf = 224 + rndi(65);
  cs = cx;
  ss = 0;
  ax = (cx - 12) * 256;
  bx = (cx + 12) * 256;
  ay = by = hy - 52 * 256;
  rest = 640;
  for (int32_t i = 0; i < M; i++) {
    const int32_t u = i * 256 / (M - 1);
    PX[i] = OX[i] = ax + (((bx - ax) * u) >> 8);
    PY[i] = OY[i] = ay + ((((u * (256 - u)) >> 6) * 40 * 256) >> 8);
  }
  ph = 0;
  pt = 0;
  dur = 32;
}

// smoothstep of t over d, Q8
static inline int32_t ease(int32_t t, int32_t d) {
  const int32_t u = t * 256 / d;
  return (u * u * (768 - 2 * u)) >> 16;
}

static void nextSwing() {
  ph = 1;
  pt = 0;
  dur = 100 + rndi(50);
  tl = rndi(13) - 6;
  cs = cx + rndi(15) - 7;
  ss = rndi(11) - 5;
  slap = kf >= 2 && rndi(5) == 0 ? 1 : 0;
  // now and then the cook holds the rope still for a moment before swinging
  if (rndi(6) == 0) dur += 40;
}

// the ends meet: the rope hangs doubled, half as long with twice the strands
static void fold() {
  for (int32_t i = 0; i < M; i++) {
    const int32_t a = i >> 1, b = M - 1 - a;
    if (i & 1) {
      NX[i] = (PX[a] + PX[a + 1] + PX[b] + PX[b - 1]) >> 2;
      NY[i] = (PY[a] + PY[a + 1] + PY[b] + PY[b - 1]) >> 2;
      NOX[i] = (OX[a] + OX[a + 1] + OX[b] + OX[b - 1]) >> 2;
      NOY[i] = (OY[a] + OY[a + 1] + OY[b] + OY[b - 1]) >> 2;
    } else {
      NX[i] = (PX[a] + PX[b]) >> 1;
      NY[i] = (PY[a] + PY[b]) >> 1;
      NOX[i] = (OX[a] + OX[b]) >> 1;
      NOY[i] = (OY[a] + OY[b]) >> 1;
    }
  }
  for (int32_t i = 0; i < M; i++) {
    PX[i] = NX[i];
    PY[i] = NY[i];
    OX[i] = NOX[i];
    OY[i] = NOY[i];
  }
  rest >>= 1;
  n <<= 1;
  kf++;
  bx = PX[M - 1];
  by = PY[M - 1];
  sx = bx;
  sy = by;
  ph = 3;
  pt = 0;
  dur = 22;
  // a dusting over the hank
  const int32_t cnt = (G.fla * 14) >> 8;
  flour(ax + 2048, 4 * 256, cnt, 180, 0);
}

// the hands' moves for one tick
static void script() {
  pt++;
  if (ph == 0) {
    // the fresh rope comes down from above
    const int32_t e = ease(pt, dur);
    ay = by = hy - (((256 - e) * 52 * 256) >> 8);
    rest = 640 + ((e * 200) >> 8);
    if (pt >= dur) nextSwing();
  } else if (ph == 1) {
    // swing and spread, the dough lengthening under its weight
    const int32_t sp = ((sprd + ss) * 256) >> 1;
    const int32_t hold = dur > 140 && pt < 40 ? 1 : 0;
    const int32_t e = ease(pt < 20 ? pt : 20, 20);
    const int32_t tx = cs * 256;
    ax += ((tx - sp - ax) * e) >> 10;
    bx += ((tx + sp - bx) * e) >> 10;
    if (!hold) bob = (bob + 4096 / G.bobp) & 4095;
    int32_t amp = G.bobA;
    if (slap && pt > 50 && pt < 50 + 2 * G.bobp) {
      // a slap: the swing swells over two beats to three times as deep, but no deeper than lets the hands
      // drop at six tenths of the rope's fall, and back
      const int32_t cap = (G.bobp * G.bobp * 17) >> 3;
      const int32_t top = amp * 3 < cap ? amp * 3 : cap > amp ? cap : amp;
      amp += ((top - amp) * SIN[(pt - 50) * 2048 / (2 * G.bobp)]) >> 14;
    }
    const int32_t yb = hy + ((SIN[bob] * amp) >> 14);
    const int32_t tlt = tl * 128 * (pt < 30 ? pt : 30) / 30;
    ay = yb + tlt;
    by = yb - tlt;
    // the arms flex in and out with the swing
    const int32_t fl = (COS(bob) * 2 * 256) >> 14;
    ax -= fl >> 3;
    bx += fl >> 3;
    rest += ((((G.rest * lf) >> 8) - rest) * 7) >> 8;
    // the cook folds once the loop comes down near the board, unless this swing is a slap
    if (pt > 40 && !(slap && pt < 50 + 2 * G.bobp)) {
      int32_t lo = 0;
      for (int32_t i = 1; i < M - 1; i++)
        if (PY[i] > lo) lo = PY[i];
      if (lo > BY * 256 - G.rw - G.gap) dur = pt;
    }
    if (pt >= dur) {
      if (kf >= kmax) {
        // the hank is done: it goes to the pot on its own while a fresh rope comes down
        for (int32_t i = 0; i < M; i++) {
          PX[M + i] = PX[i];
          PY[M + i] = PY[i];
          OX[M + i] = OX[i];
          OY[M + i] = OY[i];
        }
        gon = 1;
        gpt = 0;
        gsx = gax = ax;
        gsx2 = gbx = bx;
        gsy = gay = ay;
        gsy2 = gby = by;
        grest = rest;
        gn = n;
        gk = kf;
        gtk = tk;
        DC[3] = DC[0];
        DC[4] = DC[1];
        DC[5] = DC[2];
        gdir = cx < 32 ? -1 : 1;
        newRope();
      } else {
        ph = 2;
        pt = 0;
        dur = 16;
        sx = bx;
        sy = by;
      }
    }
  } else if (ph == 2) {
    // the hands come together
    const int32_t e = ease(pt, dur);
    bx = sx + ((((ax + 600) - sx) * e) >> 8);
    by = sy + (((ay - sy) * e) >> 8);
    if (pt >= dur) fold();
  } else if (ph == 3) {
    // the free hand pulls the bottom of the loop out to the right
    const int32_t e = ease(pt, dur);
    const int32_t tx = (cs * 256) + (((sprd + ss) * 256) >> 1);
    bx = sx + (((tx - sx) * e) >> 8);
    by = sy + (((ay - sy) * e) >> 8);
    if (pt >= dur) nextSwing();
  }
}

// one rope's step: points o..o+39, held at its two ends, its links pulled toward rest, lying on the board
static void phys(int32_t o, int32_t rst, int32_t pax, int32_t pay, int32_t pbx, int32_t pby, int32_t rw) {
  const int32_t e = o + M - 1;
  // Verlet steps
  for (int32_t i = o + 1; i < e; i++) {
    const int32_t vx = ((PX[i] - OX[i]) * G.damp) >> 8, vy = ((PY[i] - OY[i]) * G.damp) >> 8;
    OX[i] = PX[i];
    OY[i] = PY[i];
    PX[i] += vx;
    PY[i] += vy + 150;
  }
  PX[o] = OX[o] = pax;
  PY[o] = OY[o] = pay;
  PX[e] = OX[e] = pbx;
  PY[e] = OY[e] = pby;
  // each link pulled back toward its length, without a square root
  const int32_t r6 = rst >> 2, r2 = r6 * r6, q6 = (rst * 410) >> 10, q2 = q6 * q6;
  for (int32_t it = 0; it < 20; it++) {
    if (it & 1) {
      // dough will not fold sharp: two links apart, points closer than 1.6 links are pushed apart, so a
      // pushed rope bows into a curve instead of a zigzag, and nothing shortens a link to do it
      for (int32_t i = o; i < e - 1; i++) {
        const int32_t dx = PX[i + 2] - PX[i], dy = PY[i + 2] - PY[i];
        const int32_t ex = dx >> 2, ey = dy >> 2, dd = ex * ex + ey * ey;
        if (dd >= q2) continue;
        const int32_t c = ((128 - q2 * 256 / (dd + q2)) * G.bend) >> 8;
        const int32_t ccx = (dx * c) >> 8, ccy = (dy * c) >> 8;
        if (i > o) {
          PX[i] += ccx;
          PY[i] += ccy;
        }
        if (i + 2 < e) {
          PX[i + 2] -= ccx;
          PY[i + 2] -= ccy;
        }
      }
    }
    // every other round from the other end, so the stretch does not gather at one hand
    for (int32_t j = o; j < e; j++) {
      const int32_t i = (it & 1) ? e - 1 - (j - o) : j;
      const int32_t dx = PX[i + 1] - PX[i], dy = PY[i + 1] - PY[i];
      const int32_t ex = dx >> 2, ey = dy >> 2;
      const int32_t c = ((128 - r2 * 256 / (ex * ex + ey * ey + r2)) * G.stiff) >> 8;  // Q8 of the link to take back
      const int32_t ccx = (dx * c) >> 8, ccy = (dy * c) >> 8;
      if (i > o) {
        PX[i] += ccx;
        PY[i] += ccy;
      } else {
        PX[i + 1] -= ccx;
        PY[i + 1] -= ccy;
      }
      if (i + 1 < e) {
        PX[i + 1] -= ccx;
        PY[i + 1] -= ccy;
      } else {
        PX[i] += ccx;
        PY[i] += ccy;
      }
    }
  }
  // the board: the rope lies on it and pushes its flour aside, and a hard landing throws up a puff
  const int32_t top = (BY * 256) - rw;
  for (int32_t i = o + 1; i < e; i++) {
    if (PY[i] > top) {
      const int32_t vy = PY[i] - OY[i];
      PY[i] = top;
      OY[i] = top + (vy >> 2);
      OX[i] = PX[i] - (((PX[i] - OX[i]) * 160) >> 8);
      const int32_t x = PX[i] >> 8;
      if (x >= 0 && x < W) {
        if (vy > 500 && G.fla > 0) flour(PX[i], BY * 256, 1 + ((G.fla * vy) >> 17), 400, 220);
        if (BFL[x] > 8) {
          BFL[x] -= 3;
          if (x > 0) BFL[x - 1]++;
          if (x < W - 1) BFL[x + 1]++;
        }
      }
    }
  }
}

static void tick() {
  script();
  // the hands roll the ends as they swing, so the plies of a twisted hank wind along it
  roll = (roll + ((k4 * 3) >> 3)) & 4095;
  phys(0, rest, ax, ay, bx, by, G.rw);
  if (gon) {
    // the finished hank is carried off to the pot at the side with more room, trailing
    gpt++;
    const int32_t e = gpt * gpt * 256 / (40 * 40);
    const int32_t mv = ((e * 110 * 256) >> 8) * gdir;
    gax = gsx + mv;
    gbx = gsx2 + mv;
    gay = gsy - ((e * 24 * 256) >> 8);
    gby = gsy2 - ((e * 24 * 256) >> 8);
    phys(M, grest, gax, gay, gbx, gby, rwOf(gk, gtk, tw));
    if (gpt >= 40) gon = 0;
  }
  // the flour motes drift down and settle on the board
  for (int32_t i = 0; i < NP; i++) {
    if (FL[i] <= 0) continue;
    FVY[i] += 5;
    FVX[i] = (FVX[i] * 244) >> 8;
    FVY[i] = (FVY[i] * 244) >> 8;
    FX[i] += FVX[i];
    FY[i] += FVY[i];
    FL[i] -= 2;
    if (FY[i] >= BY * 256) {
      const int32_t x = FX[i] >> 8;
      if (x >= 0 && x < W && BFL[x] < 250) BFL[x] += 6;
      FL[i] = 0;
    }
  }
  // the board's flour is spread back a little by the cook's hand
  for (int32_t x = 0; x < W; x++) BFL[x] += (G.bfl - BFL[x]) >> 7;
  // steam from the pot behind the board rises, spreads and thins, and a slow draught leans it
  wt = (wt + 1) % 7919;
  const int32_t wind = (SIN[wt * 4096 / 7919] * 3 + SIN[(wt % 2903) * 4096 / 2903] * 2) >> 13;  // Q8 a tick
  // the pot comes to a rolling boil and settles back, on two clocks of 5.5 and 2.4 minutes
  bt = (bt + 1) % 9973;
  boil = 128 + ((SIN[bt * 4096 / 9973] * 5 + SIN[(bt % 4271) * 4096 / 4271] * 3) >> 13);
  for (int32_t i = 0; i < NS; i++) {
    if (SLs[i] <= 0) {
      if (rndi(1024) < boil) {
        SXs[i] = rndi(W) * 256;
        SYs[i] = (BY + 6) * 256;
        SVs[i] = 130 + rndi(130);
        SRs[i] = 2048 + rndi(1536);
        SL0s[i] = SLs[i] = 300 + rndi(200);
      }
      continue;
    }
    SLs[i]--;
    SYs[i] -= SVs[i];
    SVs[i] = (SVs[i] * 255) >> 8;
    SXs[i] += wind + ((SIN[((SYs[i] >> 6) + i * 397) & 4095] * 24) >> 14);
    SRs[i] += 12;
  }
}

static void geo() {
  G.rest = at3(T_REST, k1);
  G.stiff = at3(T_STIFF, k1);
  G.bend = at3(T_BEND, k1);
  G.damp = at3(T_DAMP, k1);
  G.bobA = at3(T_BOB, k1);
  G.bobp = at3(T_BOBP, k1);
  G.fla = (k3 + 256) >> 1;
  G.bfl = 30 + ((((k3 + 256) >> 1) * 150) >> 8);
  G.rw = rwOf(kf, tk, tw);
  G.gap = at3(T_GAP, k1);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &glutenK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &foldsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &flourK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &twistK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt || !GLOW) return;
  k1 = knob256(glutenK, -256, 256);
  k2 = knob256(foldsK, 0, 1024);
  k3 = knob256(flourK, -256, 256);
  k4 = knob256(twistK, -256, 256);
  kmax = 3 + ((k2 + 128) >> 8);
  tw = 256 - ((iabs(k4) * 3) >> 4);
  // a twisted hank winds its two sides round each other and draws the hands in
  sprd = ((at3(T_SPRD, k1) + sdv) * (256 - ((iabs(k4) * 9) >> 4))) >> 8;
  geo();
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    dg = 3;
    newRope();
    dg = 0;  // the first rope is plain wheat
    for (int32_t c = 0; c < 3; c++) DC[c] = DOUGH[0][c];
    for (int32_t x = 0; x < W; x++) BFL[x] = G.bfl;
    lt1 = rnd() % D1;
    lt2 = rnd() % D2;
    lt3 = rnd() % D3;
    // the panel opens partway through a rope, two folds short of the pot
    const int32_t ko = kmax - 2;
    for (int32_t t = 0; t < PRE; t++) {
      tick();
      geo();
      if (kf >= ko && ph == 1 && pt >= 30) break;
    }
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
    geo();
    lt1 += 33;
    if (lt1 >= D1) lt1 -= D1;
    lt2 += 33;
    if (lt2 >= D2) lt2 -= D2;
    lt3 += 33;
    if (lt3 >= D3) lt3 -= D3;
  }
}

// every LED within reach of one rope's links keeps the link nearest it so far: points o..o+39, half-width R.
// Each link covers its own stretch of rope, reaching past each joint only as far as the joint's outside
// corner needs (the half-angle's tangent of the turn, times R), and rounded off there by the joint's circle,
// so the rope is the same chain of capsules as before at about a third of the LEDs looked at.
static void raster(int32_t o, int32_t R) {
  const int32_t R2 = R * R, e = o + M - 1;
  int32_t arc = 0;
  for (int32_t i = o; i < e; i++) {
    SA[i] = arc;
    const int32_t dx = PX[i + 1] - PX[i], dy = PY[i + 1] - PY[i];
    const int32_t len = isqrt(dx * dx + dy * dy);
    arc += len >> 4;
    int32_t ux = 0, uy = 4096;
    if (len > 0) {
      ux = dx * 4096 / len;
      uy = dy * 4096 / len;
    }
    LUX[i] = (int16_t)ux;
    LUY[i] = (int16_t)uy;
    LLN[i] = len;
    // the normal across the link is (uy, -ux)
    SD[i] = (uy * LX - ux * LY) >> 12;
    SH[i] = (uy * HX - ux * HY) >> 12;
  }
  for (int32_t i = o + 1; i < e; i++) {
    const int32_t dot = (LUX[i - 1] * LUX[i] + LUY[i - 1] * LUY[i]) >> 12;
    const int32_t cr = (LUX[i - 1] * LUY[i] - LUY[i - 1] * LUX[i]) >> 12;
    const int32_t t = dot <= 0 ? R : R * (cr < 0 ? -cr : cr) / (4096 + dot) + 32;
    LEJ[i] = t < R ? t : R;
  }
  LEJ[o] = R;
  LEJ[e] = R;
  for (int32_t i = o; i < e; i++) {
    const int32_t ux = LUX[i], uy = LUY[i], len = LLN[i], eb = LEJ[i], ea = LEJ[i + 1];
    const int32_t dx = PX[i + 1] - PX[i], dy = PY[i + 1] - PY[i];
    const int32_t ax = PX[i] - ((eb * ux) >> 12), ay = PY[i] - ((eb * uy) >> 12);
    const int32_t bx = PX[i + 1] + ((ea * ux) >> 12), by = PY[i + 1] + ((ea * uy) >> 12);
    const int32_t rx = ((R * (uy < 0 ? -uy : uy)) >> 12) + 64, ry = ((R * (ux < 0 ? -ux : ux)) >> 12) + 64;
    int32_t x0 = ((ax < bx ? ax : bx) - rx) >> 8, x1 = ((ax > bx ? ax : bx) + rx) >> 8;
    int32_t y0 = ((ay < by ? ay : by) - ry) >> 8, y1 = ((ay > by ? ay : by) + ry) >> 8;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (y0 < 0) y0 = 0;
    if (y1 > H - 1) y1 = H - 1;
    for (int32_t y = y0; y <= y1; y++) {
      const int32_t qy = y * 256 + 128 - PY[i];
      for (int32_t x = x0; x <= x1; x++) {
        const int32_t qx = x * 256 + 128 - PX[i];
        int32_t al = (qx * ux + qy * uy) >> 12;
        if (al < -eb || al > len + ea) continue;
        const int32_t pr = (qx * uy - qy * ux) >> 12;
        int32_t dd;
        if (al < 0) {
          const int32_t d2 = qx * qx + qy * qy;
          if (d2 >= R2) continue;
          dd = SQT[d2 >> 11];
          al = 0;
        } else if (al > len) {
          const int32_t ex = qx - dx, ey = qy - dy, d2 = ex * ex + ey * ey;
          if (d2 >= R2) continue;
          dd = SQT[d2 >> 11];
          al = len;
        } else
          dd = pr < 0 ? -pr : pr;
        if (dd >= R) continue;
        const int32_t p = y * W + x;
        if (dd < D[p]) {
          D[p] = (int16_t)dd;
          A[p] = (int16_t)(pr < 0 ? -dd : dd);
          SG[p] = (uint8_t)i;
          S[p] = (int16_t)(SA[i] + (al >> 4));
        }
      }
    }
  }
}

// rope q's look into RP[q * 8 ..]: strands, 2^24 over its half-width, its colour, gloss, sheen and strand shift
static void look(int32_t q, int32_t nn, int32_t k, int32_t tkk) {
  const int32_t o = q * 8, R = rwOf(k, tkk, tw), d = q * 3;
  const int32_t coat = (G.fla * (40 + k * 26)) >> 8;
  RP[o] = nn;
  RP[o + 1] = 16777216 / R;
  for (int32_t c = 0; c < 3; c++) RP[o + 2 + c] = DC[d + c] + (((FLW[c] - DC[d + c]) * coat) >> 8);
  RP[o + 5] = 256 - (G.fla > 200 ? 200 : G.fla) - (coat >> 1);
  // strands narrower than about an LED and a half blur into a sheen
  const int32_t sw = R * 2 / nn;  // a strand's width, Q8
  const int32_t fine = sw >= 384 ? 0 : sw <= 96 ? 220 : (384 - sw) * 220 / 288;
  RP[o + 6] = fine;
  for (int32_t f = 0; f < 256; f++) SPF[q * 256 + f] = (int16_t)(SP[f] + (((200 - SP[f]) * fine) >> 8));
  int32_t gsh = 0;
  while ((sw << gsh) < 256 && gsh < 6) gsh++;
  RP[o + 7] = gsh;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !GLOW) {
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  for (int32_t p = 0; p < N; p++) D[p] = 32767;
  if (gon) raster(M, rwOf(gk, gtk, tw));
  raster(0, rwOf(kf, tk, tw));
  // flour in the air
  for (int32_t p = 0; p < N; p++) FB[p] = 0;
  for (int32_t i = 0; i < NP; i++) {
    if (FL[i] <= 0) continue;
    const int32_t fx = FX[i] >> 8, fy = FY[i] >> 8, l = FL[i];
    for (int32_t dy = -1; dy <= 1; dy++) {
      const int32_t y = fy + dy;
      if (y < 0 || y >= H) continue;
      for (int32_t dx = -1; dx <= 1; dx++) {
        const int32_t x = fx + dx;
        if (x < 0 || x >= W) continue;
        const int32_t w = (dx == 0 ? 2 : 1) * (dy == 0 ? 2 : 1);  // 4 in the middle, 1 at the corners
        const int32_t p = y * W + x;
        const int32_t v = FB[p] + ((l * w) >> 3);
        FB[p] = (uint8_t)(v > 255 ? 255 : v);
      }
    }
  }
  // the lamp warms and cools slowly, and breathes a little brighter and dimmer
  const int32_t lw = SIN[(int32_t)((lt1 * 4096u) / D1) & 4095] >> 9;  // -32..32
  const int32_t lb = 232 + (SIN[(int32_t)((lt2 * 4096u) / D2) & 4095] >> 10);  // 216..248
  const int32_t dl = 192 + (SIN[(int32_t)((lt3 * 4096u) / D3) & 4095] >> 8);  // 128..256, of 256
  for (int32_t v = 0; v <= 64; v++) {
    const int32_t gl = (v * dl) >> 8, sl = 96 + gl * 2, q = v * 3;
    BGL[q] = (int16_t)(10 + ((gl * (52 + lw)) >> 6));
    BGL[q + 1] = (int16_t)(8 + ((gl * 34) >> 6));
    BGL[q + 2] = (int16_t)(7 + ((gl * (22 - (lw >> 1))) >> 6));
    // the steam is lit more where the lamp's glow is
    STL[q] = (int16_t)(sl + (lw >> 1) - BGL[q]);
    STL[q + 1] = (int16_t)(sl - 4 - BGL[q + 1]);
    STL[q + 2] = (int16_t)(sl - 10 - (lw >> 2) - BGL[q + 2]);
  }
  const int32_t lbd = (lb * (192 + (dl >> 2))) >> 8;  // the lamp on the rope
  // each rope's look
  look(0, n, kf, tk);
  if (gon) look(1, gn, gk, gtk);
  const int32_t TWK = k4 * 4096 / 1280;  // the strands' slant
  // twisted, the hank winds into two plies with a groove between them
  const int32_t TWP = k4 * 28, wpl = iabs(k4);
  // the steam, each puff a soft round heap on the grid, thickest in the middle of its life
  for (int32_t c = 0; c < 17 * 33; c++) STM[c] = 0;
  for (int32_t i = 0; i < NS; i++) {
    const int32_t l = SLs[i];
    if (l <= 0) continue;
    const int32_t age = SL0s[i] - l;
    const int32_t amp = (((age < 40 ? age * 6 : 240) * l / SL0s[i]) * (boil + 64)) >> 8;
    const int32_t r = SRs[i] >> 4, r2 = r * r, ir = 16777216 / r2;  // Q4
    const int32_t qx = SXs[i] >> 4, qy = SYs[i] >> 4;
    int32_t c0 = (qx - r) >> 6, c1 = (qx + r) >> 6, r0 = (qy - r) >> 6, r1 = (qy + r) >> 6;
    if (c0 < 0) c0 = 0;
    if (c1 > 16) c1 = 16;
    if (r0 < 0) r0 = 0;
    if (r1 > 32) r1 = 32;
    for (int32_t gy = r0; gy <= r1; gy++) {
      const int32_t dy = gy * 64 - qy, w2 = r2 - dy * dy;
      if (w2 <= 0) continue;
      // the row's reach, from the root table rounded up, so the test below seldom fails
      const int32_t sw = SQT[(w2 >> 11) + 1];
      int32_t g0 = (qx - sw + 63) >> 6, g1 = (qx + sw) >> 6;
      if (g0 < c0) g0 = c0;
      if (g1 > c1) g1 = c1;
      for (int32_t gx = g0; gx <= g1; gx++) {
        const int32_t dx = gx * 64 - qx, d2 = dx * dx + dy * dy;
        if (d2 >= r2) continue;
        STM[gy * 17 + gx] += (amp * (256 - ((d2 * ir) >> 16))) >> 8;
      }
    }
  }
  for (int32_t y = 0; y < H; y++) {
    {
      const int32_t fy = y & 3, gy = y >> 2;
      for (int32_t c = 0; c <= 16; c++) STR[c] = (STM[gy * 17 + c] * (4 - fy) + STM[(gy + 1) * 17 + c] * fy) >> 2;
    }
    for (int32_t x = 0; x < W; x++) {
      const int32_t p = y * W + x;
      int32_t r, g, b;
      if (D[p] != 32767) {
        const int32_t i = SG[p], o = i >= M ? 8 : 0;
        const int32_t nn = RP[o], gloss = RP[o + 5], gsh = RP[o + 7];
        const int32_t an = (A[p] * RP[o + 1]) >> 16;  // inside -256..256, as |A| < R
        const int32_t sq = SQ[an + 256];
        const int32_t ndl = ((SD[i] * an) >> 8) + ((LZ * sq) >> 8);
        const int32_t ndh = ((SH[i] * an) >> 8) + ((HZ * sq) >> 8);
        const int32_t c = (CYL[an + 256] + ((S[p] * TWK) >> 8)) * nn;
        const int32_t j = c >> 12, f = (c >> 4) & 255;
        const int32_t sp = SPF[(o << 5) + f];
        const int32_t hv = HV[(j >> gsh) & 63];
        int32_t lum = 64 + (((ndl > 0 ? ndl : 0) * 200) >> 8);
        lum = (((lum * sp) >> 8) * hv) >> 8;
        lum = (lum * EDG[an + 256]) >> 8;
        lum = (lum * lbd) >> 8;
        int32_t spc = (((SPEC[ndh < 0 ? 0 : ndh > 256 ? 256 : ndh] * sp) >> 8) * gloss) >> 8;
        if (wpl >= 26) {
          const int32_t cp = CYL[an + 256] + ((S[p] * TWP) >> 8) + roll;
          const int32_t pl = 256 - ((wpl * (196 - ((SP[(cp >> 4) & 255] * 196) >> 8))) >> 8);
          lum = (lum * pl) >> 8;
          spc = (spc * pl) >> 8;
        }
        r = ((RP[o + 2] * lum) >> 8) + ((spc * 250) >> 8);
        g = ((RP[o + 3] * lum) >> 8) + ((spc * 238) >> 8);
        b = ((RP[o + 4] * lum) >> 8) + ((spc * 214) >> 8);
      } else if (y >= BY) {
        // the board, dusted
        const int32_t gr = GRN[(y - BY) * 64 + x];
        const int32_t f = BFL[x] + ((GRN[((y - BY + 4) % 9) * 64 + ((x * 7) & 63)] - 24) * 2);
        const int32_t fc = f < 0 ? 0 : f > 255 ? 255 : f;
        r = 92 + gr;
        g = 60 + (gr >> 1);
        b = 38 + (gr >> 2);
        if (y == BY) {
          r += 30;
          g += 22;
          b += 14;
        }
        r += ((220 - r) * fc) >> 8;
        g += ((214 - g) * fc) >> 8;
        b += ((204 - b) * fc) >> 8;
      } else {
        const int32_t v = GLOW[p] * 3;
        r = BGL[v];
        g = BGL[v + 1];
        b = BGL[v + 2];
        // the steam
        const int32_t fx = x & 3, c = x >> 2;
        int32_t st = (STR[c] * 4 + fx * (STR[c + 1] - STR[c])) >> 2;
        if (st > 0) {
          if (st > 360) st = 360;
          r += (STL[v] * st) >> 9;
          g += (STL[v + 1] * st) >> 9;
          b += (STL[v + 2] * st) >> 9;
        }
      }
      const int32_t fb = FB[p];
      if (fb > 0) {
        r += ((FLW[0] - r) * fb) >> 8;
        g += ((FLW[1] - g) * fb) >> 8;
        b += ((FLW[2] - b) * fb) >> 8;
      }
      PFCanvas::setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
  PFCanvas::present();
}
}  // namespace Lamian
