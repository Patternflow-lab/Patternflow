// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Sema
// Author:  patternflow-lab
// Lineage: original, pattern round 516; the whirling ceremony of the Mevlevi order in its four selams, and a skirt that opens as it turns faster, the hem held out where the turning outweighs gravity
// Twin:    incoming/pattern-study/patterns/sema.js (the JavaScript is the source of truth)
//
// The device's copy of Sema, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste
// it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The floor, the lamps and the sheikh are drawn once in setup() into a
// packed RGB buffer; a frame copies it, darkens a disc under each dervish
// for its shadow (a squared-distance test, no angle) and draws each skirt in
// the box round it. Each LED inside the box's circle gets its angle and
// distance from one division and two table reads (an arctangent table of 257
// and a table of lengths of 257), then one hem place pair is read and
// blended, and the hem's waves and its lean are two more table reads. The dervishes step 20 ms at a time in Q8
// integers: a hem of 32 places a dervish, sprung, damped and pushed in two
// passes so no place reads a neighbour already moved. Buffers come from
// PFMem, 72 KB; the statics come to about 10 KB. No libm call runs after
// setup(), and setup() itself uses none.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Sema {
const char* NAME = "Sema";
const char* const KNOB_LABELS[4] = {"Whirl", "Dancers", "Orbit", "Hem"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int STEP = 20;
constexpr int MAXD = 13;
constexpr int NB = 32;
constexpr int PREFILL = 500;
constexpr int32_t TR = 140;
constexpr int32_t TO = 160;
constexpr int32_t TC = 220;

// knobs, opening where the Lab opens them
float whirlK = 0.0f;
float dancersK = 2.0f;
float orbitK = 0.0f;
float hemK = 0.06f;

static int32_t SIN[1024];
static int32_t AT[257];
static int32_t SQ[257];

static int32_t X[MAXD], Y[MAXD], U[MAXD], PH[MAXD], OM[MAXD], LG[MAXD], WP[MAXD], HW[MAXD], OA[MAXD], LN[MAXD], OX[MAXD], OY[MAXD], RC[MAXD];
static int32_t OMI[MAXD], OS[MAXD], SZ[MAXD], TN[MAXD], AR[MAXD], AL[MAXD];
static int32_t HR[MAXD * NB], HV[MAXD * NB];
static int32_t HA[NB];
static int32_t PO[2];

uint32_t* FL = nullptr; // the floor and the sheikh on his post, packed RGB
uint8_t* LP = nullptr;  // how much of the lamps reaches each place
uint32_t* FB = nullptr; // the frame

static uint32_t rs = 1;
static bool built = false, first = true, filled = false, tabled = false;
static uint32_t tr = 0;
static int32_t acc = 0;
static int32_t now = 0;
static int32_t k1s = 0, k2s = 2048, k3s = 0, k4s = 0;
static int32_t sc = 0, tw = 2000;

static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}
static inline int32_t sinA(int32_t a) { return SIN[(a >> 6) & 1023]; }
static inline int32_t cosA(int32_t a) { return SIN[((a >> 6) + 256) & 1023]; }

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int32_t t = 0; t <= 256; t++) {
    AT[t] = 32 * t + (int32_t)(((int64_t)t * (256 - t) * (2552 * 256 + 692 * t)) / (65536LL * 256));
    const int32_t n = 65536 + t * t;
    int32_t r = 256;
    while ((r + 1) * (r + 1) <= n) r++;
    SQ[t] = r;
  }
  tabled = true;
}

static uint32_t hash(uint32_t n) {
  uint32_t x = n * 2654435761u;
  x ^= x >> 15;
  x *= 2246822519u;
  x ^= x >> 13;
  return x;
}

// the hall's floor: boards running down the hall under a pool of lamplight, the red sheepskin post at
// the head, and the sheikh standing on it in black
static void buildFloor() {
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int i = (y << 6) | x;
      const int32_t dx = x * 2 + 1 - 64;
      const int32_t dy = y * 2 + 1 - 136;
      const int32_t d2 = dx * dx * 4 + dy * dy;
      int32_t lp = 255 - (d2 * 75) / 20000;
      if (lp < 180) lp = 180;
      LP[i] = (uint8_t)lp;
      const int32_t board = (x + 2) / 7;
      const int32_t tone = (int32_t)(hash((uint32_t)(board * 131 + ((y + (int32_t)(hash((uint32_t)board) & 63u)) >> 5))) & 15u);
      int32_t r = 30 + tone;
      int32_t g = 17 + (tone >> 1);
      int32_t b = 8 + (tone >> 2);
      if ((x + 2) % 7 == 0) {
        r = 26;
        g = 13;
        b = 6;
      }
      r = (r * lp) >> 8;
      g = (g * lp) >> 8;
      b = (b * lp) >> 8;
      if (y >= 3 && y <= 9 && x >= 25 && x <= 38) {
        r = 104;
        g = 22;
        b = 16;
        if (y == 3 || y == 9 || x == 25 || x == 38) {
          r = 72;
          g = 14;
          b = 10;
        }
      }
      const int32_t sx = x * 4 + 2 - 128;
      const int32_t sy = y * 4 + 2 - 26;
      const int32_t s2 = sx * sx + sy * sy;
      if (s2 < 110) {
        r = 160;
        g = 112;
        b = 64;
      } else if (s2 < 140) {
        r = 96;
        g = 66;
        b = 38;
      } else if (s2 < 520) {
        r = 26;
        g = 24;
        b = 28;
      }
      FL[i] = ((uint32_t)r << 16) | ((uint32_t)g << 8) | (uint32_t)b;
    }
  }
}

static bool ready() { return built && FL && LP && FB; }

void setup() {
  if (!FL) FL = (uint32_t*)PFMem::alloc(W * H * sizeof(uint32_t));
  if (!LP) LP = (uint8_t*)PFMem::alloc(W * H);
  if (!FB) FB = (uint32_t*)PFMem::alloc(W * H * sizeof(uint32_t));
  if (!FL || !LP || !FB) return;
  if (!tabled) tables();
  first = true;
  filled = false;
  tr = 0;
  acc = 0;
  now = 0;
  k1s = 0;
  k2s = 2048;
  k3s = 0;
  k4s = 0;
  for (int i = 0; i < MAXD; i++) {
    X[i] = Y[i] = U[i] = PH[i] = OM[i] = LG[i] = WP[i] = HW[i] = OA[i] = LN[i] = OX[i] = OY[i] = RC[i] = 0;
    OMI[i] = OS[i] = SZ[i] = TN[i] = AR[i] = AL[i] = 0;
  }
  for (int i = 0; i < MAXD * NB; i++) HR[i] = HV[i] = 0;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  buildFloor();
  for (int i = 0; i < MAXD; i++) {
    U[i] = (((i * 65536) / 7) + (int32_t)(rnd() % 2000u) - 1000) & 65535;
    PH[i] = (int32_t)(rnd() & 65535u);
    OMI[i] = 236 + (int32_t)(rnd() % 40u);
    OS[i] = 210 + (int32_t)(rnd() % 92u);
    SZ[i] = 228 + (int32_t)(rnd() % 56u);
    TN[i] = (int32_t)(rnd() % 13u) - 6;
    X[i] = 32 << 8;
    Y[i] = 64 << 8;
    AL[i] = 0;
    for (int k = 0; k < NB; k++) HR[i * NB + k] = 768;
  }
  tw = 1700 + (int32_t)(rnd() % 800u);
  sc = TR + TO - 120;
  built = true;
}

// how far a skirt opens at a turn of om a step: 0 hanging, 256 flat
static inline int32_t flare(int32_t om) {
  const int32_t w2 = (om * om) >> 8;
  return (w2 * 256) / (w2 + 3164);
}

static inline int32_t reach(int i, int32_t sk) {
  return ((((768 + ((1664 * flare(OM[i])) >> 8)) * SZ[i]) >> 8) * sk) >> 12;
}

// the angle of (dx, dy) in 65536 a turn, screen axes, and its length, both from two table reads
static void polar(int32_t dx, int32_t dy) {
  const int32_t ax = dx < 0 ? -dx : dx;
  const int32_t ay = dy < 0 ? -dy : dy;
  if (ax == 0 && ay == 0) {
    PO[0] = 0;
    PO[1] = 0;
    return;
  }
  int32_t a;
  int32_t r;
  if (ax >= ay) {
    const int32_t t = (ay << 8) / ax;
    a = AT[t];
    r = (ax * SQ[t]) >> 8;
  } else {
    const int32_t t = (ax << 8) / ay;
    a = 16384 - AT[t];
    r = (ay * SQ[t]) >> 8;
  }
  if (dx < 0) a = 32768 - a;
  if (dy < 0) a = -a;
  PO[0] = a & 65535;
  PO[1] = r;
}

static void step() {
  now++;
  const int32_t n = 1 + ((k2s * 12 + 2048) >> 12);
  const int32_t k1 = k1s;
  const int32_t omT = 1180 + ((k1 * (k1 > 0 ? 1179 : 787)) >> 12);
  const int32_t k3 = k3s;
  const int32_t oms = k3 < 0 ? (16 * (4096 + k3)) >> 12 : 16 + ((k3 * 50) >> 12);
  const int32_t bl = k3 < 0 ? -k3 : 0;
  const int32_t k4 = (k4s + 4096) >> 1;
  const int32_t kd = 60 - ((k4 * 36) >> 12);
  const int32_t kt = 60 - ((k4 * 30) >> 12);
  const int32_t ks = 30 - ((k4 * 12) >> 12);
  const int32_t na = (k4 * 10) >> 12;

  sc++;
  const int32_t end = TR + TO + tw + TC;
  if (sc >= end) {
    sc = 0;
    tw = 1700 + (int32_t)(rnd() % 800u);
    for (int i = 0; i < MAXD; i++) {
      OMI[i] = 236 + (int32_t)(rnd() % 40u);
      OS[i] = 210 + (int32_t)(rnd() % 92u);
    }
  }

  const int32_t rows = (n + 1) >> 1;
  const int32_t sk = ((4915 - ((k4 * 1840) >> 12)) * (n > 5 ? 4096 - (n - 5) * 170 : 4096)) >> 12;
  for (int i = 0; i < MAXD; i++) RC[i] = AL[i] ? reach(i, sk) : 0;
  for (int i = 0; i < MAXD; i++) {
    if (!RC[i]) continue;
    for (int j = i + 1; j < MAXD; j++) {
      if (!RC[j]) continue;
      const int32_t dm = RC[i] + RC[j] + 384;
      const int32_t ex = X[j] - X[i];
      const int32_t ey = Y[j] - Y[i];
      if (ex >= dm || ex <= -dm || ey >= dm || ey <= -dm) continue;
      polar(ex, ey);
      const int32_t d = PO[1];
      if (d >= dm) continue;
      const int32_t push = (dm - d) >> 3;
      const int32_t px = (ex * push) / (d + 1);
      const int32_t py = (ey * push) / (d + 1);
      OX[i] -= px;
      OY[i] -= py;
      OX[j] += px;
      OY[j] += py;
    }
  }
  for (int i = 0; i < MAXD; i++) {
    const bool on = i < n;
    if (on) {
      if (AL[i] == 0) {
        // a dervish steps in behind the one before it
        const int j = i == 0 ? n - 1 : i - 1;
        if (AL[j]) U[i] = (U[j] - 65536 / n) & 65535;
        X[i] = 32 << 8;
        Y[i] = 6 << 8;
        OX[i] = 0;
        OY[i] = 0;
      }
      AL[i] = AL[i] + 6 > 256 ? 256 : AL[i] + 6;
    } else if (AL[i] > 0) {
      AL[i] = AL[i] - 6 < 0 ? 0 : AL[i] - 6;
    }
    if (AL[i] == 0) continue;
    const int32_t lag = n > 1 ? 560 / n : 0;
    int32_t lt = sc - i * lag;
    if (lt < 0) lt += end;
    int32_t g = 0;
    if (lt < TR) g = 0;
    else if (lt < TR + TO) g = ((lt - TR) * 256) / TO;
    else if (lt < TR + TO + tw) g = 256;
    else if (lt < TR + TO + tw + TC) g = 256 - ((lt - TR - TO - tw) * 256) / TC;
    AR[i] += (g - AR[i]) >> 3;
    const int32_t target = (((omT * OMI[i]) >> 8) * g) >> 8;
    const int32_t dom = target - OM[i];
    OM[i] += dom >> 3;
    LG[i] += (dom * 6 - LG[i]) >> 4;
    PH[i] = (PH[i] + OM[i]) & 65535;

    if (on) {
      int32_t du = (((oms * OS[i]) >> 8) * g) >> 8;
      polar((5376 * cosA(U[i])) >> 14, (11776 * sinA(U[i])) >> 14);
      du = (du * 8576) / (PO[1] + 1);
      if (n > 1) {
        const int ahead = i + 1 < n ? i + 1 : 0;
        const int32_t gap = (U[ahead] - U[i]) & 65535;
        const int32_t near = (65536 / n) * 9 >> 4;
        if (gap < near) du = (du * gap) / near - 2;
        if (du < -6) du = -6;
      }
      U[i] = (U[i] + du) & 65535;
    }
    const int32_t u = U[i];
    const int32_t sw = 4096 + ((sinA((int32_t)((((uint32_t)now * (uint32_t)(13 + i * 5)) + (uint32_t)(i * 9973)) & 65535u)) * 520) >> 14);
    const int32_t rx = (32 << 8) - ((((5376 * sw) >> 12) * sinA(u)) >> 14);
    const int32_t ry = (68 << 8) - ((((11776 * sw) >> 12) * cosA(u)) >> 14);
    const int32_t lx = n == 1 ? 32 << 8 : (i & 1 ? 44 : 20) << 8;
    const int32_t row = i >> 1;
    const int32_t ly = (16 << 8) + ((row * 2 + 1) * (104 << 8)) / (2 * rows);
    const int32_t tx = (rx * (4096 - bl) + lx * bl) >> 12;
    const int32_t ty = (ry * (4096 - bl) + ly * bl) >> 12;
    OX[i] -= OX[i] >> 5;
    OY[i] -= OY[i] >> 5;
    X[i] += (tx + OX[i] - X[i]) >> 4;
    Y[i] += (ty + OY[i] - Y[i]) >> 4;

    polar(X[i] - (32 << 8), Y[i] - (68 << 8));
    OA[i] = PO[0];
    LN[i] = (((oms * 6 * g) >> 8) * (4096 - bl)) >> 12;
    const int32_t m = 8 + (i & 3);
    WP[i] = (WP[i] - (m * OM[i]) / 3) & 65535;
    HW[i] = ((30 + ((k4 * 120) >> 12)) * g) >> 8;
    const int32_t rt = reach(i, sk);
    const int base = i * NB;
    for (int k = 0; k < NB; k++) {
      const int32_t r = HR[base + k];
      const int32_t rl = HR[base + ((k + NB - 1) & (NB - 1))];
      const int32_t rr = HR[base + ((k + 1) & (NB - 1))];
      int32_t a = (((rt - r) * ks) >> 8) + (((rl + rr - 2 * r) * kt) >> 8) - ((HV[base + k] * kd) >> 8);
      if (na > 0) a += (int32_t)(rnd() % (uint32_t)(2 * na + 1)) - na;
      HA[k] = a;
    }
    for (int k = 0; k < NB; k++) {
      HV[base + k] += HA[k];
      int32_t nr = HR[base + k] + HV[base + k];
      if (nr < 512) {
        nr = 512;
        if (HV[base + k] < 0) HV[base + k] = 0;
      }
      HR[base + k] = nr;
    }
  }
}

static void prefill() {
  for (int i = 0; i < PREFILL; i++) step();
  filled = true;
}

static void advance(float dt) {
  if (!ready()) return;
  const float k1 = whirlK < -1.0f ? -1.0f : whirlK > 1.0f ? 1.0f : whirlK;
  const float k2 = dancersK < 0.0f ? 0.0f : dancersK > 4.0f ? 4.0f : dancersK;
  const float k3 = orbitK < -1.0f ? -1.0f : orbitK > 1.0f ? 1.0f : orbitK;
  const float k4 = hemK < -1.0f ? -1.0f : hemK > 1.0f ? 1.0f : hemK;
  tr += (uint32_t)(dt * 1000000.0f + 0.5f);
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  const int32_t ms = (int32_t)msu;
  const int32_t t1 = PFMath::ifloor(k1 * 4096.0f);
  const int32_t t2 = PFMath::ifloor(k2 * 1024.0f);
  const int32_t t3 = PFMath::ifloor(k3 * 4096.0f);
  const int32_t t4 = PFMath::ifloor(k4 * 4096.0f);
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
    step();
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &whirlK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &dancersK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &orbitK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &hemK, -1.0f, 1.0f, 2.0f / 48.0f);
  advance(dt);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready()) {
    PFCanvas::present();
    return;
  }
  if (!filled) advance(0.0f);
  for (int i = 0; i < W * H; i++) FB[i] = FL[i];
  const int32_t k4 = (k4s + 4096) >> 1;

  // the shadows first, thrown down and to the right by the lamps
  for (int i = 0; i < MAXD; i++) {
    const int32_t al = AL[i];
    if (al == 0) continue;
    int32_t rm = 0;
    for (int k = 0; k < NB; k++) rm += HR[i * NB + k];
    rm = rm >> 5;
    const int32_t cx = X[i] + 384;
    const int32_t cy = Y[i] + 512;
    const int32_t o2 = (rm + 128) * (rm + 128);
    const int32_t i2 = (rm - 128) * (rm - 128);
    const int32_t inv = (1 << 20) / (2 * (rm + 128));
    const int32_t R = (rm >> 8) + 2;
    const int32_t x0 = (cx >> 8) - R;
    const int32_t y0 = (cy >> 8) - R;
    for (int32_t y = y0; y <= y0 + 2 * R; y++) {
      if (y < 0 || y >= H) continue;
      for (int32_t x = x0; x <= x0 + 2 * R; x++) {
        if (x < 0 || x >= W) continue;
        const int32_t dx = (x << 8) + 128 - cx;
        const int32_t dy = (y << 8) + 128 - cy;
        const int32_t d2 = dx * dx + dy * dy;
        if (d2 >= o2) continue;
        int32_t c = 256;
        if (d2 > i2) {
          c = ((o2 - d2) * inv) >> 20;
          if (c > 256) c = 256;
        }
        const int32_t k = 256 - ((c * 120 * al) >> 16);
        const uint32_t p = FB[(y << 6) | x];
        FB[(y << 6) | x] = (((((p >> 16) & 255u) * k) >> 8) << 16) | (((((p >> 8) & 255u) * k) >> 8) << 8) | (((p & 255u) * k) >> 8);
      }
    }
  }

  // then each dervish from above: the skirt's cone, its folds, its hem, the arms, the hat
  for (int i = 0; i < MAXD; i++) {
    const int32_t al = AL[i];
    if (al == 0) continue;
    const int32_t cx = X[i];
    const int32_t cy = Y[i];
    const int32_t ph = PH[i];
    const int32_t om = OM[i];
    const int32_t lg = (LG[i] * (256 + ((k4 * 384) >> 12))) >> 8;
    const int32_t fl = flare(om);
    int32_t blur = (om * 256) / 2600;
    if (blur > 256) blur = 256;
    const int32_t cf = (((100 * (256 - blur)) >> 8) * (300 - ((k4 * 150) >> 12))) >> 8;
    const int32_t arm = 300 + ((AR[i] * 1150) >> 8);
    const int32_t swp = (om * 5) / 3;
    const int32_t tn = TN[i];
    const int32_t sheer = k4 > 1536 ? ((k4 - 1536) * 8) / 5 : 0;
    const int32_t wool = ((4096 - k4) * 20) >> 12;
    int32_t rmax = 0;
    int32_t rm = 0;
    for (int k = 0; k < NB; k++) {
      if (HR[i * NB + k] > rmax) rmax = HR[i * NB + k];
      rm += HR[i * NB + k];
    }
    const int32_t irm = (1 << 24) / ((rm >> 5) + 1);
    const int32_t oa = OA[i];
    const int32_t ln = LN[i];
    const int32_t hw = HW[i];
    const int32_t wp = WP[i];
    const int32_t m = 8 + (i & 3);
    rmax += ln + hw;
    if (arm > rmax) rmax = arm;
    const int32_t o2 = (rmax + 128) * (rmax + 128);
    const int32_t R = (rmax >> 8) + 2;
    const int32_t x0 = (cx >> 8) - R;
    const int32_t y0 = (cy >> 8) - R;
    const int base = i * NB;
    for (int32_t y = y0; y <= y0 + 2 * R; y++) {
      if (y < 0 || y >= H) continue;
      for (int32_t x = x0; x <= x0 + 2 * R; x++) {
        if (x < 0 || x >= W) continue;
        const int32_t dx = (x << 8) + 128 - cx;
        const int32_t dy = (y << 8) + 128 - cy;
        if (dx * dx + dy * dy >= o2) continue;
        polar(dx, dy);
        const int32_t th = PO[0];
        const int32_t r = PO[1];
        const int32_t al2 = (th + ph - ((lg * r) >> 11)) & 65535;
        const int32_t b = al2 >> 11;
        const int32_t fr = (al2 >> 3) & 255;
        const int32_t r0 = HR[base + b];
        const int32_t r1 = HR[base + ((b + 1) & (NB - 1))];
        const int32_t rh = r0 + (((r1 - r0) * fr) >> 8) + ((hw * cosA(m * al2 + wp)) >> 14) + ((ln * cosA(th - oa)) >> 14);
        const int ix = (y << 6) | x;
        const int32_t lp = LP[ix];
        int32_t cov = rh + 128 - r;
        int32_t cr = 0;
        int32_t cg = 0;
        int32_t cb = 0;
        if (cov > 0) {
          if (cov > 256) cov = 256;
          const int32_t lit = cosA(th - 40960);
          int32_t v = 168 + ((fl * 50) >> 8) + ((lit * (14 + (((256 - fl) * 40) >> 8))) >> 14);
          int32_t depth = (r * irm) >> 16;
          if (depth > 256) depth = 256;
          v += (((sinA(m * al2 + wp) * cf) >> 14) * depth) >> 8;
          if (rh - r < 256) v += 18;
          if (v < 40) v = 40;
          v = (v * (170 + ((lp * 86) >> 8))) >> 8;
          cr = (v * (236 + tn)) >> 8;
          cg = (v * (232 - wool)) >> 8;
          cb = (v * (222 - tn - wool * 2)) >> 8;
          if (lit < 0) cb += (-lit * 18) >> 14;
          if (sheer) cov = (cov * (256 - ((sheer * (20 + ((depth * 84) >> 8))) >> 12))) >> 8;
        }
        if (r < arm && r > 200) {
          const int32_t q = (th + ph) & 32767;
          const int32_t d = q < 16384 ? q : q - 32768;
          const int32_t s = sinA(d);
          const int32_t perp = (r * (s < 0 ? -s : s)) >> 14;
          const int32_t as = (r * swp) >> 14;
          if (perp < 150 + (as >> 1)) {
            const int32_t aa = (300 << 8) / (300 + as);
            const int32_t v = (255 * (170 + ((lp * 86) >> 8))) >> 8;
            const int32_t ar = (v * 250) >> 8;
            const int32_t ag = (v * 246) >> 8;
            const int32_t ab = (v * 236) >> 8;
            if (cov > 0) {
              cr += ((ar - cr) * aa) >> 8;
              cg += ((ag - cg) * aa) >> 8;
              cb += ((ab - cb) * aa) >> 8;
              cov += ((256 - cov) * aa) >> 8;
            } else {
              cr = ar;
              cg = ag;
              cb = ab;
              cov = aa;
            }
          }
        }
        if (r < 300) {
          const int32_t lit = cosA(th - 40960);
          const int32_t v = 150 + ((lit * 40) >> 14);
          cr = (v * 178) >> 8;
          cg = (v * 122) >> 8;
          cb = (v * 70) >> 8;
          if (r > 220) {
            cr = (cr * 3) >> 2;
            cg = (cg * 3) >> 2;
            cb = (cb * 3) >> 2;
          }
          cov = 256;
        }
        if (cov <= 0) continue;
        cov = (cov * al) >> 8;
        if (cr > 255) cr = 255;
        if (cg > 255) cg = 255;
        if (cb > 255) cb = 255;
        const uint32_t p = FB[ix];
        const int32_t pr = (int32_t)((p >> 16) & 255u);
        const int32_t pg = (int32_t)((p >> 8) & 255u);
        const int32_t pb = (int32_t)(p & 255u);
        const int32_t nr = pr + (((cr - pr) * cov) >> 8);
        const int32_t ng = pg + (((cg - pg) * cov) >> 8);
        const int32_t nb = pb + (((cb - pb) * cov) >> 8);
        FB[ix] = ((uint32_t)nr << 16) | ((uint32_t)ng << 8) | (uint32_t)nb;
      }
    }
  }

  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const uint32_t p = FB[(y << 6) | x];
      PFCanvas::setPixel(x, y, (uint8_t)((p >> 16) & 255u), (uint8_t)((p >> 8) & 255u), (uint8_t)(p & 255u));
    }
  }
  PFCanvas::present();
}
}  // namespace Sema
