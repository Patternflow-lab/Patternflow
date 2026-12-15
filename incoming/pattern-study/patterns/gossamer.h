// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Gossamer
// Author:  patternflow-lab
// Lineage: original, pattern round 518; spider ballooning, where a spider on a tip raises its body and lets out threads that the moving air pulls until it lets go, and a thin fibre that shows a highlight only where its axis is square to the bisector of the light and the eye, which near the sun is where it lies square to the line from the sun
// Twin:    incoming/pattern-study/patterns/gossamer.js (the JavaScript is the source of truth)
//
// The device's copy of Gossamer, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste
// it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The meadow, the draped silk and the sky are built once in setup().
// Whenever the sun has moved a quarter LED, relight() gives each LED its
// angle from the sun (one division and a table read), the share of sun
// that silk there scatters forward and the glow (one division each). A
// frame draws each two-LED piece of near silk as two soft dots after one
// angle (one division, a table read) and one glint table read, each far
// strand as one dot an LED after one glint read, adds the draped silk's
// glints under y 77 from two more table reads, and sums sky, glow, grass
// and silk into each LED, clearing the three 16-bit sums as it goes. The
// air and the threads step 20 ms at a time in Q8 integers: three
// travelling eddies read once for every two nodes (three table reads), a
// Verlet step with drag, and one root-outwards pass that keeps each node
// two LEDs from the one before with no square root. Buffers come from
// PFMem, 112 KB; the statics come to about 26 KB. No libm call runs after
// setup(), and setup() itself uses none. The board estimate is 7.6 ms at
// the opening and 9.5 ms with sixteen spiders.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Gossamer {
const char* NAME = "Gossamer";
const char* const KNOB_LABELS[4] = {"Lift", "Spiders", "Dawn", "Veil"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int STEP = 20;
constexpr int MAXS = 16;
constexpr int NT = 3;
constexpr int NN = 16;
constexpr int32_t SEG = 512;
constexpr int NSTEM = 18;
constexpr int PREFILL = 700;
constexpr int NF = 64;

// knobs, opening where the Lab opens them
float liftK = 0.0f;
float spidersK = 2.0f;
float dawnK = 0.0f;
float veilK = 0.06f;

static int32_t SIN[1024];
static int32_t AT[257];
static int16_t GL[256], GR[256], GG[256], GB[256], SQ[256];

static int32_t SX[MAXS], SY[MAXS], VX[MAXS], VY[MAXS], ST[MAXS], LN[MAXS], TE[MAXS], TH[MAXS], SM[MAXS], CL[MAXS];
static int32_t PX[MAXS * NT * NN], PY[MAXS * NT * NN], QX[MAXS * NT * NN], QY[MAXS * NT * NN];
static int32_t BX[NSTEM], TX[NSTEM], TY[NSTEM];
static int32_t SKR[H], SKG[H], SKB[H];

uint8_t* GM = nullptr;  // grass: 1 where a blade or stem stands
uint8_t* VA = nullptr;  // how much draped silk lies here
uint16_t* FA = nullptr; // which way that silk runs, 65536 a turn
uint16_t* RA = nullptr; // the line from the sun, 65536 a turn
uint8_t* FS = nullptr;  // how much sun reaches here through the silk
uint8_t* GW = nullptr;  // the sun's glow here
uint16_t* AR = nullptr; // the silk's light, summed
uint16_t* AG = nullptr;
uint16_t* AB = nullptr;

static uint32_t rs = 1;
static bool built = false, first = true, filled = false, tabled = false;
static uint32_t tr = 0;
static int32_t acc = 0;
static uint32_t now = 0;
static int32_t k1s = 0, k2s = 2048, k3s = 0, k4s = 246;
static int32_t sunX = 38 << 8, sunY = 95 << 8, litX = -9999, litY = -9999;
static int32_t si = 256, hz = 0, hzT = 0, hzN = 3000, th = 0, thN = 1500, thA = 0;
static int32_t ax = 0, ay = 0, u0 = 0, v0 = 0, p1s = 0, p2s = 0, p3s = 0, windA = 0, liftNow = 0;
static int16_t TRt[256], TGt[256], TBt[256];
static int32_t CX[W];
// far strands: middle Q8, lean, sway phase, length in LEDs, how near
static int32_t RX[NF], RY[NF], RO[NF], RW[NF], RL[NF], RP[NF];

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
// a phase from the step count, wrapping as the JavaScript's does
static inline int32_t ph(uint32_t v) { return (int32_t)(v & 65535u); }

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int32_t t = 0; t <= 256; t++) {
    AT[t] = 32 * t + (int32_t)(((int64_t)t * (256 - t) * (2552 * 256 + 692 * t)) / (65536LL * 256));
  }
  for (int32_t i = 0; i < 256; i++) {
    const int32_t d = i - 128;
    const int32_t ad = d < 0 ? -d : d;
    const int32_t w = 22;
    const int32_t g = ad < w ? ((w - ad) * (w - ad) * 256) / (w * w) : 0;
    GL[i] = g;
    const int32_t s = (d * 256) / w;
    const int32_t sr = s < 0 ? (-s > 256 ? 256 : -s) : 0;
    const int32_t sb = s > 0 ? (s > 256 ? 256 : s) : 0;
    GR[i] = 255 - ((sb * 120) >> 8);
    GG[i] = 232 - ((sr * 70) >> 8) - ((sb * 50) >> 8);
    GB[i] = 190 - ((sr * 120) >> 8) + ((sb * 50) >> 8);
  }
  for (int i = 0; i < 256; i++) {
    int32_t r = 0;
    while ((r + 1) * (r + 1) <= i * 255) r++;
    SQ[i] = (int16_t)r;
  }
  tabled = true;
}

static int32_t ang(int32_t dx, int32_t dy) {
  const int32_t ax_ = dx < 0 ? -dx : dx;
  const int32_t ay_ = dy < 0 ? -dy : dy;
  if (ax_ == 0 && ay_ == 0) return 0;
  int32_t a;
  if (ax_ >= ay_) a = AT[(ay_ << 8) / ax_];
  else a = 16384 - AT[(ax_ << 8) / ay_];
  if (dx < 0) a = 32768 - a;
  if (dy < 0) a = 65536 - a;
  return a & 65535;
}

static uint32_t hash(uint32_t n) {
  uint32_t x = n * 2654435761u;
  x ^= x >> 15;
  x *= 2246822519u;
  x ^= x >> 13;
  return x;
}

static int32_t vnoise(int32_t x, int32_t y, int sx, int sy, int32_t seed) {
  const int32_t X = x >> sx;
  const int32_t Y = y >> sy;
  const int32_t fx = ((x & ((1 << sx) - 1)) << 8) >> sx;
  const int32_t fy = ((y & ((1 << sy) - 1)) << 8) >> sy;
  const int32_t a = (int32_t)(hash((uint32_t)(X * 37 + Y * 101 + seed)) & 255u);
  const int32_t b = (int32_t)(hash((uint32_t)((X + 1) * 37 + Y * 101 + seed)) & 255u);
  const int32_t c = (int32_t)(hash((uint32_t)(X * 37 + (Y + 1) * 101 + seed)) & 255u);
  const int32_t d = (int32_t)(hash((uint32_t)((X + 1) * 37 + (Y + 1) * 101 + seed)) & 255u);
  const int32_t top = a + (((b - a) * fx) >> 8);
  const int32_t bot = c + (((d - c) * fx) >> 8);
  return top + (((bot - top) * fy) >> 8);
}

static void buildMeadow() {
  for (int i = 0; i < W * H; i++) GM[i] = 0;
  int32_t top = 114 << 8;
  for (int x = 0; x < W; x++) {
    top += (int32_t)(rnd() % 1280u) - 640;
    if (top < 108 << 8) top = 108 << 8;
    if (top > 118 << 8) top = 118 << 8;
    const int32_t blade = (hash((uint32_t)(x * 7 + 3)) & 7u) == 0 ? 3 : 0;
    const int32_t t = (top >> 8) - blade;
    for (int y = t; y < H; y++) GM[(y << 6) | x] = 1;
  }
  for (int s = 0; s < NSTEM; s++) {
    const int32_t bx = (1 + (s * 62) / NSTEM + (int32_t)(rnd() % 3u)) << 8;
    const int32_t h = 14 + (int32_t)(rnd() % 24u);
    const int32_t lean = (int32_t)(rnd() % 512u) - 256;
    BX[s] = bx;
    TX[s] = bx + lean * 6;
    TY[s] = (H - 6 - h) << 8;
    if (TX[s] < 256) TX[s] = 256;
    if (TX[s] > (W - 2) << 8) TX[s] = (W - 2) << 8;
    for (int k = 0; k <= 64; k++) {
      const int32_t u = k << 2;
      const int32_t x = (bx + (((TX[s] - bx) * ((u * u) >> 8)) >> 8)) >> 8;
      const int32_t y = ((H - 6) * 256 + (((TY[s] - (H - 6) * 256) * u) >> 8)) >> 8;
      if (x >= 0 && x < W && y >= 0 && y < H) GM[(y << 6) | x] = 1;
    }
    const int32_t hx = TX[s] >> 8;
    const int32_t hy = TY[s] >> 8;
    for (int k = 0; k < 4; k++) {
      if (hy + k < H) GM[((hy + k) << 6) | hx] = 1;
      if ((k & 1) == 1 && hx + 1 < W && hy + k < H) GM[((hy + k) << 6) | (hx + 1)] = 1;
    }
  }
  for (int y = 1; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int i = (y << 6) | x;
      if (GM[i] == 1 && (GM[i - 64] == 0 || (x > 0 && GM[i - 1] == 0) || (x < W - 1 && GM[i + 1] == 0))) GM[i] = 2;
    }
  }
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int i = (y << 6) | x;
      int32_t v = 0;
      if (y > 76) {
        const int32_t n1 = vnoise(x, y, 4, 2, 0);
        const int32_t n2 = vnoise(x, y, 3, 1, 7919);
        int32_t d = 0;
        for (int k = 1; k <= 6; k++) {
          if (y + k < H && GM[((y + k) << 6) | x] != 0) {
            d = 7 - k;
            break;
          }
        }
        if (GM[i] != 0) d = 6;
        v = ((n1 + (n2 >> 1)) * d) >> 3;
        if (v > 255) v = 255;
      }
      VA[i] = (uint8_t)v;
      FA[i] = (uint16_t)(hash((uint32_t)(i * 13 + 5)) & 65535u);
    }
  }
  for (int y = 0; y < H; y++) {
    const int32_t u = y << 1;
    SKR[y] = 4 + ((u * u * 40) >> 16);
    SKG[y] = 6 + ((u * 10) >> 8);
    SKB[y] = 18 + ((u * 22) >> 8);
  }
}

static void sunPlace() {
  const int32_t k3 = k3s;
  const uint32_t t = now;
  const int32_t sx = (38 << 8) + ((sinA(ph(t * 9u)) * 320) >> 14) + ((sinA(ph(t * 5u + 21000u)) * 192) >> 14);
  int32_t sy;
  if (k3 < 0) sy = (95 << 8) - ((k3 * 2560) >> 12);
  else sy = (95 << 8) - ((k3 * 10240) >> 12);
  sy += (sinA(ph(t * 7u + 9000u)) * 128) >> 14;
  sunX = sx;
  sunY = sy;
}

static void relight() {
  const int32_t sx = sunX;
  const int32_t sy = sunY;
  litX = sx;
  litY = sy;
  for (int y = 0; y < H; y++) {
    const int32_t dy = (y << 8) + 128 - sy;
    for (int x = 0; x < W; x++) {
      const int i = (y << 6) | x;
      const int32_t dx = (x << 8) + 128 - sx;
      RA[i] = (uint16_t)ang(dx, dy);
      const int32_t ex = dx >> 4;
      const int32_t ey = dy >> 4;
      const int32_t r2 = ex * ex + ey * ey;
      FS[i] = (uint8_t)((100 + (155 * 409600) / (409600 + r2)) & 255);
      const int32_t g = (255 * 25600) / (25600 + r2);
      GW[i] = (uint8_t)(r2 < 2304 ? 255 : g);
    }
  }
}

static void spawn(int s) {
  const int32_t m = (int32_t)(rnd() % (uint32_t)NSTEM);
  SM[s] = m;
  ST[s] = 0;
  CL[s] = 0;
  LN[s] = 0;
  TE[s] = 0;
  TH[s] = 6000 + (int32_t)(rnd() % 24000u);
  SX[s] = BX[m];
  SY[s] = (H - 6) << 8;
  VX[s] = 0;
  VY[s] = 0;
  const int base = s * NT * NN;
  for (int j = 0; j < NT * NN; j++) {
    PX[base + j] = SX[s];
    PY[base + j] = SY[s];
    QX[base + j] = SX[s];
    QY[base + j] = SY[s];
  }
}

static void spawnFar(int f, bool high) {
  RX[f] = (int32_t)(rnd() % (uint32_t)(W << 8));
  RY[f] = high ? (int32_t)(rnd() % (uint32_t)(112 << 8)) : (104 + (int32_t)(rnd() % 12u)) << 8;
  RO[f] = (int32_t)(rnd() % 9001u) - 4500;
  RW[f] = (int32_t)(rnd() & 65535u);
  RL[f] = 4 + (int32_t)(rnd() % 9u);
  RP[f] = 96 + (int32_t)(rnd() % 112u);
}

static void air(int32_t x, int32_t y) {
  int32_t u = u0;
  int32_t v = v0;
  const uint32_t p1 = (uint32_t)(((x * 683) >> 8) + ((y * 394) >> 8)) - (uint32_t)p1s;
  const int32_t c1 = cosA(ph(p1));
  u += (c1 * 4) >> 14;
  v -= (c1 * 7) >> 14;
  const uint32_t p2 = (uint32_t)(((y * 1024) >> 8) - ((x * 410) >> 8)) + (uint32_t)p2s;
  const int32_t c2 = cosA(ph(p2));
  u += (c2 * 7) >> 14;
  v += (c2 * 3) >> 14;
  const uint32_t p3 = (uint32_t)(((x * 2731) >> 8) + ((y * 1092) >> 8)) + (uint32_t)p3s;
  const int32_t c3 = cosA(ph(p3));
  u += (c3 * 2) >> 14;
  v -= (c3 * 4) >> 14;
  ax = u;
  ay = v;
}

static void step() {
  now++;
  const int32_t k1 = k1s;
  const int n = 2 + ((k2s * 14) >> 12);
  if (--hzN <= 0) {
    hzT = hzT > 0 ? 0 : 30 + (int32_t)(rnd() % 40u);
    hzN = hzT > 0 ? 400 + (int32_t)(rnd() % 600u) : 3000 + (int32_t)(rnd() % 4500u);
  }
  hz += ((hzT - hz) * 3) >> 8;
  if (hzT > hz && hz < hzT) hz++;
  si = 256 - hz;
  if (--thN <= 0) {
    thA = 120 + (int32_t)(rnd() % 136u);
    thN = 1500 + (int32_t)(rnd() % 3000u);
  }
  th += ((thA - th) * 6) >> 8;
  if (thA > 0) thA -= 1;
  const int32_t base = 2 + ((k1 + 4096) * 50) / 8192;
  const int32_t lift = (((base * (256 + th)) >> 8) * 3) >> 2;
  sunPlace();
  {
    const uint32_t t = now;
    const int32_t wa = (sinA(ph(t * 13u)) * 5000 + sinA(ph(t * 8u + 30000u)) * 3500) >> 14;
    windA = wa;
    liftNow = lift;
    u0 = (cosA(wa) * 14) >> 14;
    v0 = ((sinA(wa) * 14) >> 14) - lift;
    p1s = ph(t * 173u);
    p2s = ph(t * 241u);
    p3s = ph(t * 389u);
  }
  for (int s = 0; s < n; s++) {
    const int32_t m = SM[s];
    const int bi = s * NT * NN;
    if (ST[s] == 0) {
      CL[s] += 3;
      const int32_t u = CL[s] > 256 ? 256 : CL[s];
      SX[s] = BX[m] + (((TX[m] - BX[m]) * ((u * u) >> 8)) >> 8);
      SY[s] = (H - 6) * 256 + (((TY[m] - (H - 6) * 256) * u) >> 8);
      if (CL[s] >= 256) ST[s] = 1;
      for (int j = 0; j < NT * NN; j++) {
        PX[bi + j] = SX[s];
        PY[bi + j] = SY[s];
        QX[bi + j] = SX[s];
        QY[bi + j] = SY[s];
      }
      continue;
    }
    if (ST[s] == 1) {
      if (LN[s] < (NN - 1) << 8) LN[s] += 18;
      TE[s] += (lift * (LN[s] >> 8)) >> 4;
      if (TE[s] > TH[s] && LN[s] > 6 << 8) {
        ST[s] = 2;
        VX[s] = 0;
        VY[s] = -8;
      }
    } else {
      air(SX[s], SY[s]);
      VX[s] += ((ax - VX[s]) * 20) >> 8;
      VY[s] += ((ay + 8 - VY[s]) * 20) >> 8;
      SX[s] += VX[s];
      SY[s] += VY[s];
      if (SY[s] < -16 * 256 || SX[s] < -24 * 256 || SX[s] > (W + 24) << 8 || SY[s] > (H + 8) << 8) {
        spawn(s);
        continue;
      }
    }
    const int32_t li = LN[s] >> 8;
    for (int k = 0; k < NT; k++) {
      const int b = bi + k * NN;
      PX[b] = SX[s];
      PY[b] = SY[s];
      QX[b] = SX[s];
      QY[b] = SY[s];
      const int32_t ox = (k * 2731 + s * 1499) & 8191;
      const int32_t sp = (k - 1) * 4;
      for (int i = 1; i < NN; i++) {
        const int j = b + i;
        if (i > li) {
          PX[j] = PX[j - 1];
          PY[j] = PY[j - 1];
          QX[j] = PX[j];
          QY[j] = PY[j];
          continue;
        }
        const int32_t x = PX[j];
        const int32_t y = PY[j];
        if (i & 1) air(x + ox, y);
        int32_t vx = x - QX[j];
        int32_t vy = y - QY[j];
        vx += ((ax + sp - vx) * 70) >> 8;
        vy += ((ay - vy) * 70) >> 8;
        QX[j] = x;
        QY[j] = y;
        PX[j] = x + vx;
        PY[j] = y + vy;
      }
      for (int it = 0; it < 1; it++) {
        for (int i = 1; i <= li && i < NN; i++) {
          const int j = b + i;
          int32_t dx = PX[j] - PX[j - 1];
          int32_t dy = PY[j] - PY[j - 1];
          if (dx > 4096) dx = 4096;
          if (dx < -4096) dx = -4096;
          if (dy > 4096) dy = 4096;
          if (dy < -4096) dy = -4096;
          if (dx == 0 && dy == 0) {
            dx = ax * 4 + 1;
            dy = ay * 4;
          }
          const int32_t d2 = dx * dx + dy * dy;
          int32_t f = (d2 - SEG * SEG) >> 11;
          if (f > 128) f = 128;
          if (f < -128) f = -128;
          PX[j] = PX[j - 1] + dx - ((dx * f) >> 8);
          PY[j] = PY[j - 1] + dy - ((dy * f) >> 8);
        }
      }
    }
  }
  const int nf = 2 + ((k2s * 62) >> 12);
  for (int f = 0; f < nf; f++) {
    air(RX[f], RY[f]);
    RX[f] += (ax * RP[f]) >> 8;
    RY[f] += (ay * RP[f]) >> 8;
    if (RY[f] < -8 * 256 || RX[f] < -8 * 256 || RX[f] > (W + 8) << 8 || RY[f] > (H + 4) << 8) spawnFar(f, false);
  }
  for (int s = n; s < MAXS; s++) {
    if (ST[s] != 0 || CL[s] != 0) spawn(s);
  }
}

static bool ready() { return GM && VA && FA && RA && FS && GW && AR && AG && AB && built; }

static void prefill() {
  for (int i = 0; i < PREFILL; i++) step();
  filled = true;
}

void setup() {
  if (!GM) GM = (uint8_t*)PFMem::alloc(W * H);
  if (!VA) VA = (uint8_t*)PFMem::alloc(W * H);
  if (!FA) FA = (uint16_t*)PFMem::alloc(W * H * sizeof(uint16_t));
  if (!RA) RA = (uint16_t*)PFMem::alloc(W * H * sizeof(uint16_t));
  if (!FS) FS = (uint8_t*)PFMem::alloc(W * H);
  if (!GW) GW = (uint8_t*)PFMem::alloc(W * H);
  if (!AR) AR = (uint16_t*)PFMem::alloc(W * H * sizeof(uint16_t));
  if (!AG) AG = (uint16_t*)PFMem::alloc(W * H * sizeof(uint16_t));
  if (!AB) AB = (uint16_t*)PFMem::alloc(W * H * sizeof(uint16_t));
  if (!GM || !VA || !FA || !RA || !FS || !GW || !AR || !AG || !AB) return;
  if (!tabled) tables();
  first = true;
  filled = false;
  tr = 0;
  acc = 0;
  now = 0;
  k1s = 0;
  k2s = 2048;
  k3s = 0;
  k4s = 246;
  sunX = 38 << 8;
  sunY = 95 << 8;
  litX = -9999;
  litY = -9999;
  si = 256;
  hz = 0;
  hzT = 0;
  th = 0;
  thA = 0;
  ax = 0;
  ay = 0;
  for (int s = 0; s < MAXS; s++) SX[s] = SY[s] = VX[s] = VY[s] = ST[s] = LN[s] = TE[s] = TH[s] = SM[s] = CL[s] = 0;
  for (int i = 0; i < W * H; i++) AR[i] = AG[i] = AB[i] = 0;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  buildMeadow();
  for (int s = 0; s < MAXS; s++) {
    spawn(s);
    CL[s] = (int32_t)(rnd() % 256u);
    ST[s] = 0;
  }
  for (int f = 0; f < NF; f++) spawnFar(f, true);
  hzN = 2000 + (int32_t)(rnd() % 3000u);
  thN = 600 + (int32_t)(rnd() % 1500u);
  built = true;
}

static void advance(float dt) {
  if (!ready()) return;
  const float k1 = liftK < -1.0f ? -1.0f : liftK > 1.0f ? 1.0f : liftK;
  const float k2 = spidersK < 0.0f ? 0.0f : spidersK > 4.0f ? 4.0f : spidersK;
  const float k3 = dawnK < -1.0f ? -1.0f : dawnK > 1.0f ? 1.0f : dawnK;
  const float k4 = veilK < -1.0f ? -1.0f : veilK > 1.0f ? 1.0f : veilK;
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
  PFParams::apply(input, 0, &liftK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &spidersK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &dawnK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &veilK, -1.0f, 1.0f, 2.0f / 48.0f);
  advance(dt);
}

static inline void splat(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b) {
  const int32_t ix = x >> 8;
  const int32_t iy = y >> 8;
  if (ix < 0 || iy < 0 || ix >= W - 1 || iy >= H - 1) return;
  const int32_t fx = x & 255;
  const int32_t fy = y & 255;
  const int32_t w00 = ((256 - fx) * (256 - fy)) >> 8;
  const int32_t w10 = (fx * (256 - fy)) >> 8;
  const int32_t w01 = ((256 - fx) * fy) >> 8;
  const int32_t w11 = (fx * fy) >> 8;
  const int i = (iy << 6) | ix;
  AR[i] = (uint16_t)(AR[i] + ((r * w00) >> 8));
  AG[i] = (uint16_t)(AG[i] + ((g * w00) >> 8));
  AB[i] = (uint16_t)(AB[i] + ((b * w00) >> 8));
  AR[i + 1] = (uint16_t)(AR[i + 1] + ((r * w10) >> 8));
  AG[i + 1] = (uint16_t)(AG[i + 1] + ((g * w10) >> 8));
  AB[i + 1] = (uint16_t)(AB[i + 1] + ((b * w10) >> 8));
  AR[i + 64] = (uint16_t)(AR[i + 64] + ((r * w01) >> 8));
  AG[i + 64] = (uint16_t)(AG[i + 64] + ((g * w01) >> 8));
  AB[i + 64] = (uint16_t)(AB[i + 64] + ((b * w01) >> 8));
  AR[i + 65] = (uint16_t)(AR[i + 65] + ((r * w11) >> 8));
  AG[i + 65] = (uint16_t)(AG[i + 65] + ((g * w11) >> 8));
  AB[i + 65] = (uint16_t)(AB[i + 65] + ((b * w11) >> 8));
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready()) {
    PFCanvas::present();
    return;
  }
  if (!filled) advance(0.0f);
  const int32_t dxs = sunX - litX;
  const int32_t dys = sunY - litY;
  if (dxs > 64 || dxs < -64 || dys > 64 || dys < -64) relight();
  const int n = 2 + ((k2s * 14) >> 12);
  for (int s = 0; s < n; s++) {
    if (ST[s] == 0) continue;
    const int32_t li = LN[s] >> 8;
    const int bi = s * NT * NN;
    for (int k = 0; k < NT; k++) {
      const int b = bi + k * NN;
      for (int i = 1; i <= li && i < NN; i++) {
        const int j = b + i;
        const int32_t x0 = PX[j - 1];
        const int32_t y0 = PY[j - 1];
        const int32_t dx = PX[j] - x0;
        const int32_t dy = PY[j] - y0;
        const int32_t mx = (x0 + (dx >> 1)) >> 8;
        const int32_t my = (y0 + (dy >> 1)) >> 8;
        if (mx < 0 || my < 0 || mx >= W || my >= H) continue;
        const int m = (my << 6) | mx;
        const int32_t a = (ang(dx, dy) - (int32_t)RA[m]) & 32767;
        const int32_t gi = a >> 7;
        const int32_t fs = ((int32_t)FS[m] * si) >> 8;
        const int32_t fine = i == li ? 128 : 256;
        const int32_t gl = (GL[gi] * fs * fine) >> 16;
        const int32_t bs = (fs * 112 * fine) >> 16;
        const int32_t r = (bs * 236 + gl * GR[gi]) >> 8;
        const int32_t g = (bs * 214 + gl * GG[gi]) >> 8;
        const int32_t bl = (bs * 200 + gl * GB[gi]) >> 8;
        if (r + g + bl < 12) continue;
        splat(x0 + (dx >> 2), y0 + (dy >> 2), r, g, bl);
        splat(x0 + ((dx * 3) >> 2), y0 + ((dy * 3) >> 2), r, g, bl);
      }
    }
    const int32_t syi = (SY[s] >> 8) < 0 ? 0 : (SY[s] >> 8) > H - 1 ? H - 1 : SY[s] >> 8;
    const int32_t sxi = (SX[s] >> 8) < 0 ? 0 : (SX[s] >> 8) > W - 1 ? W - 1 : SX[s] >> 8;
    const int32_t fs = FS[syi * 64 + sxi];
    const int32_t v = (fs * si) >> 8;
    splat(SX[s], SY[s], (v * 200) >> 8, (v * 120) >> 8, (v * 60) >> 8);
  }
  const int nf = 2 + ((k2s * 62) >> 12);
  const int32_t wth = ang((cosA(windA & 65535) * 14) >> 6, ((sinA(windA & 65535) * 14) >> 6) - (liftNow << 8));
  for (int f = 0; f < nf; f++) {
    const int32_t mx = RX[f] >> 8;
    const int32_t my = RY[f] >> 8;
    if (mx < 0 || my < 0 || mx >= W || my >= H) continue;
    const int32_t th = wth + RO[f] + ((sinA(ph((uint32_t)RW[f] + now * (uint32_t)(90 + ((f * 37) & 127)))) * 8000) >> 14);
    const int m = (my << 6) | mx;
    const int32_t gi = 128 + ((((th - (int32_t)RA[m]) & 32767) - 16384) >> 8);
    const int32_t fs = ((int32_t)FS[m] * si) >> 8;
    const int32_t gl = (GL[gi] * (fs + 160)) >> 9;
    const int32_t bs = (fs * 96) >> 8;
    const int32_t r = (bs * 236 + gl * GR[gi]) >> 8;
    const int32_t g = (bs * 214 + gl * GG[gi]) >> 8;
    const int32_t bl = (bs * 200 + gl * GB[gi]) >> 8;
    if (r + g + bl < 12) continue;
    const int32_t L = RL[f];
    const int32_t dx = cosA(th & 65535) >> 6;
    const int32_t dy = sinA(th & 65535) >> 6;
    const int32_t x0 = RX[f] - ((dx * L) >> 1);
    const int32_t y0 = RY[f] - ((dy * L) >> 1);
    for (int32_t q = 0; q <= L; q++) splat(x0 + dx * q, y0 + dy * q, r, g, bl);
  }
  const int32_t vk = (k4s + 4096) >> 5;
  const int32_t sway = (sinA(ph(now * 211u)) * 1800) >> 14;
  for (int x = 0; x < W; x++) CX[x] = sway + ((sinA(ph((uint32_t)(x << 10) + now * 97u)) * 900) >> 14);
  for (int y = 77; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int i = (y << 6) | x;
      const int32_t va = ((int32_t)VA[i] * vk) >> 8;
      if (va == 0) continue;
      const int32_t a = ((int32_t)FA[i] + CX[x] - (int32_t)RA[i]) & 32767;
      const int32_t gi = a >> 7;
      const int32_t fs = ((int32_t)FS[i] * si) >> 8;
      const int32_t gl = (GL[gi] * fs * va) >> 16;
      const int32_t bs = (fs * va * 110) >> 16;
      AR[i] = (uint16_t)(AR[i] + ((bs * 236 + gl * GR[gi]) >> 7));
      AG[i] = (uint16_t)(AG[i] + ((bs * 214 + gl * GG[gi]) >> 7));
      AB[i] = (uint16_t)(AB[i] + ((bs * 200 + gl * GB[gi]) >> 7));
    }
  }
  const int32_t up = (k3s + 4096) >> 5;
  const int32_t cr = 255;
  const int32_t cg = 120 + ((up * 110) >> 8);
  const int32_t cb = 60 + ((up * 120) >> 8);
  const int32_t sun = (si * 255) >> 8;
  const int32_t mist = (k2s * 24 * si) >> 20;
  for (int k = 0; k < 256; k++) {
    const int32_t gw = (k * sun) >> 8;
    const int32_t sv = (SQ[k] * mist) >> 8;
    TRt[k] = (int16_t)(((gw * cr) >> 8) + ((sv * 200) >> 8));
    TGt[k] = (int16_t)(((gw * cg) >> 8) + ((sv * 205) >> 8));
    TBt[k] = (int16_t)(((gw * cb) >> 8) + ((sv * 225) >> 8));
  }
  for (int y = 0; y < H; y++) {
    const int32_t sr = SKR[y];
    const int32_t sg = SKG[y];
    const int32_t sb = SKB[y];
    for (int x = 0; x < W; x++) {
      const int i = (y << 6) | x;
      const uint8_t kind = GM[i];
      int32_t r, g, b;
      if (kind == 0) {
        const int k = GW[i];
        r = sr + TRt[k];
        g = sg + TGt[k];
        b = sb + TBt[k];
      } else if (kind == 2) {
        const int k = GW[i];
        r = 3 + (TRt[k] >> 1);
        g = 4 + (TGt[k] >> 1);
        b = 3 + (TBt[k] >> 1);
      } else {
        r = 3;
        g = 4;
        b = 3;
      }
      r += AR[i];
      g += AG[i];
      b += AB[i];
      AR[i] = 0;
      AG[i] = 0;
      AB[i] = 0;
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
    }
  }
  PFCanvas::present();
}
}  // namespace Gossamer
