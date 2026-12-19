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
// across the rope and across a strand, the lamp's glow, and takes 64 KB from
// the heap in one piece for the per-LED buffers a frame fills: the nearest
// link's distance, its side, the link and the arc along the rope, and the
// flour in the air. The statics come to about 16 KB. The rope moves at 30
// ticks a second: a tick is 38 Verlet steps and 20 rounds of 39 length
// constraints, each a table-free integer square root. A frame visits every
// LED within reach of each link once and keeps the nearest, then shades the
// panel with a few table reads and about a dozen multiplies an LED. The first
// update() pulls the rope for up to 1800 ticks before the panel opens. No
// libm call runs after setup().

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
constexpr int32_t Y0 = -3 * 256; // where the hands hold the ends, Q8: just above the panel
constexpr int32_t NP = 48;       // flour motes at most
constexpr uint32_t D1 = 600000u; // the lamp's warmth: a turn in 600 s, in ticks of 1/1000 s
constexpr uint32_t D2 = 137000u; // the lamp's flicker of brightness: a turn in 137 s

// the rope's half-width for each number of folds made, Q8
static const int32_t RW[8] = {920, 1060, 1230, 1400, 1580, 1760, 1930, 2090};
// the doughs: plain wheat, yolk yellow, spinach green, buckwheat
static const int32_t DOUGH[4][3] = {{236, 206, 150}, {248, 196, 86}, {140, 200, 106}, {184, 152, 126}};
static const int32_t FLW[3] = {246, 242, 232};  // flour
// gluten at -1, 0 and 1
static const int32_t T_REST[3] = {1920, 1700, 1440};  // each link at full stretch, Q8
static const int32_t T_STIFF[3] = {150, 205, 256};    // how much of a link's error a round takes back, of 256
static const int32_t T_DAMP[3] = {247, 250, 253};     // how much of its speed a point keeps a tick, of 256
static const int32_t T_BOB[3] = {1300, 1800, 2300};   // the swing's height, Q8
static const int32_t T_BOBP[3] = {46, 39, 32};        // and its length, ticks
static const int32_t T_SPRD[3] = {44, 50, 54};        // the hands' spread, LEDs
// the lamp up to the left, and the half-vector between it and the eye, Q8
constexpr int32_t LX = -115, LY = -141, LZ = 179;
constexpr int32_t HX = -62, HY = -76, HZ = 236;

float glutenK = 0.0f, foldsK = 2.0f, flourK = 0.0f, twistK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int16_t CYL[513], SQ[513];  // across the rope: how far round its face, Q12 of half a turn, and its depth, Q8
static uint16_t SQT[2176];  // square roots of squared distances inside the rope, Q8, by 2048ths
static int16_t SP[256];   // one strand's roundness across it
static int16_t SPEC[257]; // a glossy highlight, c to the 24th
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
static int32_t PX[M], PY[M], OX[M], OY[M];
static int32_t SA[M];  // the arc to each point, Q4 LEDs
static int32_t SD[M], SH[M];  // each link's side facing, Q8
static int32_t NX[M], NY[M], NOX[M], NOY[M];  // the doubled rope while it is made
static int32_t rest = 400, n = 1, kf = 0, kmax = 5;
static int32_t ax = 0, ay = 0, bx = 0, by = 0;  // the hands, Q8
static int32_t ph = 0, pt = 0, dur = 40;  // the step of the pull, ticks into it, and its length
static int32_t sx = 0, sy = 0;  // where the moving hand set off from
static int32_t cx = 32, sprd = 50;  // the middle of the hands and their spread, LEDs
static int32_t bob = 0, rest0 = 0, slap = 0;
static int32_t dg = 0;  // the dough
static uint32_t lt1 = 0, lt2 = 0;  // the lamp's two clocks, ms
static int32_t FX[NP], FY[NP], FVX[NP], FVY[NP], FL[NP];
static int32_t BFL[W];  // flour lying on the board per column, of 256
struct Geo {
  int32_t rest, stiff, damp, bobA, bobp, fla, bfl, rw;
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
  }
  for (int32_t i = 0; i < 2176; i++) SQT[i] = (uint16_t)isqrt((i << 11) + 1024);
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
  int32_t d = rndi(3);
  if (d >= dg) d++;
  dg = d;
  n = 1;
  kf = 0;
  cx = 28 + rndi(9);
  ax = (cx - 12) * 256;
  bx = (cx + 12) * 256;
  ay = by = Y0 - 70 * 256;
  rest = 640;
  for (int32_t i = 0; i < M; i++) {
    const int32_t u = i * 256 / (M - 1);
    PX[i] = OX[i] = ax + (((bx - ax) * u) >> 8);
    PY[i] = OY[i] = ay + ((((u * (256 - u)) >> 6) * 40 * 256) >> 8);
  }
  ph = 0;
  pt = 0;
  dur = 40;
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
  rest0 = rest;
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
    ay = by = Y0 - (((256 - e) * 70 * 256) >> 8);
    rest = 640 + ((e * 200) >> 8);
    if (pt >= dur) nextSwing();
  } else if (ph == 1) {
    // swing and spread, the dough lengthening under its weight
    const int32_t sp = (sprd * 256) >> 1;
    const int32_t hold = dur > 140 && pt < 40 ? 1 : 0;
    const int32_t e = ease(pt < 20 ? pt : 20, 20);
    const int32_t tx = cx * 256;
    ax += ((tx - sp - ax) * e) >> 10;
    bx += ((tx + sp - bx) * e) >> 10;
    if (!hold) bob = (bob + 4096 / G.bobp) & 4095;
    int32_t amp = G.bobA;
    if (slap && pt > 50 && pt < 50 + G.bobp) amp = amp * 3;
    const int32_t yb = Y0 + ((SIN[bob] * amp) >> 14);
    ay = by = yb;
    // the arms flex in and out with the swing
    const int32_t fl = (COS(bob) * 2 * 256) >> 14;
    ax -= fl >> 3;
    bx += fl >> 3;
    rest += ((G.rest - rest) * 7) >> 8;
    if (pt >= dur) {
      if (kf >= kmax) {
        ph = 4;
        pt = 0;
        dur = 44;
        sy = ay;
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
    const int32_t tx = (cx * 256) + ((sprd * 256) >> 1);
    bx = sx + (((tx - sx) * e) >> 8);
    by = sy + (((ay - sy) * e) >> 8);
    if (pt >= dur) nextSwing();
  } else {
    // lowered into the pot
    const int32_t e = pt * pt * 256 / (dur * dur);
    ay = by = sy + ((e * 200 * 256) >> 8);
    if (pt >= dur) newRope();
  }
}

static void tick() {
  script();
  // Verlet steps
  for (int32_t i = 1; i < M - 1; i++) {
    const int32_t vx = ((PX[i] - OX[i]) * G.damp) >> 8, vy = ((PY[i] - OY[i]) * G.damp) >> 8;
    OX[i] = PX[i];
    OY[i] = PY[i];
    PX[i] += vx;
    PY[i] += vy + 150;
  }
  PX[0] = OX[0] = ax;
  PY[0] = OY[0] = ay;
  PX[M - 1] = OX[M - 1] = bx;
  PY[M - 1] = OY[M - 1] = by;
  // each link pulled back toward its length, without a square root
  const int32_t r6 = rest >> 2, r2 = r6 * r6;
  for (int32_t it = 0; it < 20; it++) {
    for (int32_t i = 0; i < M - 1; i++) {
      const int32_t dx = PX[i + 1] - PX[i], dy = PY[i + 1] - PY[i];
      const int32_t ex = dx >> 2, ey = dy >> 2;
      const int32_t c = ((128 - r2 * 256 / (ex * ex + ey * ey + r2)) * G.stiff) >> 8;  // Q8 of the link to take back
      const int32_t ccx = (dx * c) >> 8, ccy = (dy * c) >> 8;
      if (i > 0) {
        PX[i] += ccx;
        PY[i] += ccy;
      } else {
        PX[i + 1] -= ccx;
        PY[i + 1] -= ccy;
      }
      if (i + 1 < M - 1) {
        PX[i + 1] -= ccx;
        PY[i + 1] -= ccy;
      } else {
        PX[i] += ccx;
        PY[i] += ccy;
      }
    }
  }
  // the board: the rope lies on it and pushes its flour aside, and a hard landing throws up a puff
  const int32_t top = (BY * 256) - G.rw;
  for (int32_t i = 1; i < M - 1; i++) {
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
}

static void geo() {
  G.rest = at3(T_REST, k1);
  G.stiff = at3(T_STIFF, k1);
  G.damp = at3(T_DAMP, k1);
  G.bobA = at3(T_BOB, k1);
  G.bobp = at3(T_BOBP, k1);
  G.fla = (k3 + 256) >> 1;
  G.bfl = 30 + ((((k3 + 256) >> 1) * 150) >> 8);
  G.rw = RW[kf > 7 ? 7 : kf];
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
  sprd = at3(T_SPRD, k1);
  geo();
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    dg = 3;
    newRope();
    dg = 0;  // the first rope is plain wheat
    for (int32_t x = 0; x < W; x++) BFL[x] = G.bfl;
    lt1 = rnd() % D1;
    lt2 = rnd() % D2;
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
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !GLOW) {
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  const int32_t R = RW[kf > 7 ? 7 : kf];
  const int32_t invR = 16777216 / R, R2 = R * R;
  for (int32_t p = 0; p < N; p++) D[p] = 32767;
  // the arc along the rope and each link's facing
  int32_t arc = 0;
  for (int32_t i = 0; i < M - 1; i++) {
    SA[i] = arc;
    const int32_t dx = PX[i + 1] - PX[i], dy = PY[i + 1] - PY[i];
    const int32_t len = isqrt(dx * dx + dy * dy);
    arc += len >> 4;
    int32_t ux = 0, uy = 4096;
    if (len > 0) {
      ux = dx * 4096 / len;
      uy = dy * 4096 / len;
    }
    // the normal across the link is (uy, -ux)
    SD[i] = (uy * LX - ux * LY) >> 12;
    SH[i] = (uy * HX - ux * HY) >> 12;
    // every LED within reach of the link keeps it if it is the nearest so far
    int32_t x0 = ((PX[i] < PX[i + 1] ? PX[i] : PX[i + 1]) - R) >> 8;
    int32_t x1 = ((PX[i] > PX[i + 1] ? PX[i] : PX[i + 1]) + R) >> 8;
    int32_t y0 = ((PY[i] < PY[i + 1] ? PY[i] : PY[i + 1]) - R) >> 8;
    int32_t y1 = ((PY[i] > PY[i + 1] ? PY[i] : PY[i + 1]) + R) >> 8;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (y0 < 0) y0 = 0;
    if (y1 > H - 1) y1 = H - 1;
    for (int32_t y = y0; y <= y1; y++) {
      const int32_t qy = y * 256 + 128 - PY[i];
      for (int32_t x = x0; x <= x1; x++) {
        const int32_t qx = x * 256 + 128 - PX[i];
        int32_t al = (qx * ux + qy * uy) >> 12;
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
  // the dough, coated by the flour of the folds so far
  const int32_t* dgc = DOUGH[dg];
  const int32_t coat = (G.fla * (40 + kf * 26)) >> 8;
  const int32_t br = dgc[0] + (((FLW[0] - dgc[0]) * coat) >> 8), bgc = dgc[1] + (((FLW[1] - dgc[1]) * coat) >> 8), bbc = dgc[2] + (((FLW[2] - dgc[2]) * coat) >> 8);
  const int32_t gloss = 256 - (G.fla > 200 ? 200 : G.fla) - (coat >> 1);
  // strands narrower than about an LED and a half blur into a sheen
  const int32_t sw = R * 2 / n;  // a strand's width, Q8
  const int32_t fine = sw >= 384 ? 0 : sw <= 96 ? 220 : (384 - sw) * 220 / 288;
  int32_t gsh = 0;
  while ((sw << gsh) < 256 && gsh < 6) gsh++;
  const int32_t TWK = k4 * 4096 / 1280;  // the strands' slant
  for (int32_t y = 0; y < H; y++) {
    for (int32_t x = 0; x < W; x++) {
      const int32_t p = y * W + x;
      int32_t r, g, b;
      if (y >= BY) {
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
        const int32_t gl = GLOW[p];
        r = 10 + ((gl * (52 + lw)) >> 6);
        g = 8 + ((gl * 34) >> 6);
        b = 7 + ((gl * (22 - (lw >> 1))) >> 6);
      }
      const int32_t dd = D[p];
      if (dd < R) {
        int32_t an = (A[p] * invR) >> 16;
        an = an < -256 ? -256 : an > 256 ? 256 : an;
        const int32_t i = SG[p], sq = SQ[an + 256];
        const int32_t ndl = ((SD[i] * an) >> 8) + ((LZ * sq) >> 8);
        const int32_t ndh = ((SH[i] * an) >> 8) + ((HZ * sq) >> 8);
        const int32_t c = (CYL[an + 256] + ((S[p] * TWK) >> 8)) * n;
        const int32_t j = c >> 12, f = (c >> 4) & 255;
        int32_t sp = SP[f];
        sp = sp + (((200 - sp) * fine) >> 8);
        const int32_t hv = HV[(j >> gsh) & 63];
        int32_t lum = 64 + (((ndl > 0 ? ndl : 0) * 200) >> 8);
        lum = (((lum * sp) >> 8) * hv) >> 8;
        const int32_t ea = an < 0 ? -an : an;
        if (ea > 226) lum = (lum * (256 - (ea - 226) * 5)) >> 8;
        lum = (lum * lb) >> 8;
        const int32_t spc = (((SPEC[ndh < 0 ? 0 : ndh > 256 ? 256 : ndh] * sp) >> 8) * gloss) >> 8;
        r = ((br * lum) >> 8) + ((spc * 250) >> 8);
        g = ((bgc * lum) >> 8) + ((spc * 238) >> 8);
        b = ((bbc * lum) >> 8) + ((spc * 214) >> 8);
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
