// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Mezzotint
// Author:  patternflow-lab
// Lineage: mezzotint (Ludwig von Siegen, 1642, year from memory); the burnisher paths, the ink return and the drawing original, pattern round 351
// Twin:    incoming/pattern-study/patterns/mezzotint.js (the JavaScript is the source of truth)
//
// The device's copy of Mezzotint, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The plate is 40 KB from PFMem, built in setup() with integers only: the
// grain (Mitchell's best candidate, 24 candidates and a 9 by 9 repelling kernel
// for each of 8192 LEDs, about 0.9 million adds), the working threshold table,
// a depth and a time stamp for every LED. Burr blurs the grain with a 9-tap
// Gaussian and levels it again; that is about 0.4 million multiplies and runs
// only on the frame where Burr crosses into another of its twelve steps. A
// frame is then one update and one pass over the plate. The burnishers cost a
// disc of at most about 370 LEDs each (a profile read, an ink-return read and
// two compares per LED, over a box of 530), five at most. The pass over the
// plate reads one byte per LED and stops there for the 50 to 95 percent that
// is black; a burnished LED costs an age, one multiply and a table read for
// the ink, a multiply for the gain, a compare with its threshold and a palette
// read. No libm runs after setup(), nothing is allocated after it, and the
// statics come to 14 KB. The board estimate is 1.4 ms at the opening and 3.5 ms
// with five hands. The clock is a 32-bit count of microseconds that wraps by
// itself, and every burnisher has its own xorshift stream seeded from five
// esp_random() draws. The first update runs 28 s of burnishing at the knobs it
// finds, in 840 steps, so the plate is not empty when it opens; that one frame
// takes a fraction of a second, and so does the frame where Burr crosses a step.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Mezzotint {
const char* NAME = "Mezzotint";
const char* const KNOB_LABELS[4] = {"Burr", "Pressure", "Hands", "Wipe"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int N = W * H;
constexpr int NB = 5;
constexpr int KEEP = 2560;  // ticks of 16.384 ms an LED keeps its stamp, 41.9 s
constexpr int32_t PRE_US = 33333;
constexpr int PRE_STEPS = 840;
constexpr int MARG = 3072;
constexpr int PUSH = 5200;
constexpr int GAIN = 300;
constexpr int SLOPE = 2;

// knobs, opening where the Lab opens them
float burr = 0.0f;
float pressure = 2.0f;
float hands = 1.0f;
float wipe = 0.06f;

int16_t SIN[1024];     // Q14, 1024 steps a turn
uint8_t ENV[256];      // a stroke's pressure along its length
uint8_t PROF[8 * 256]; // burnished depth across a stroke by r squared over R squared, eight edge widths
uint8_t RET[256];      // how much of a burnish is left after k of 256 steps of ink return
int32_t RATEQ[65];     // steps of ink return a tick, 65 Wipe settings
uint8_t PR[256], PG[256], PB[256];
uint8_t LUT[1024];
uint16_t HIST[1024];
int32_t HR[16 * 64];

// nine-tap Gaussian kernels, 256 in all, centre then each step out
static const int KER[12][5] = {
  {256, 0, 0, 0, 0}, {218, 19, 0, 0, 0}, {170, 42, 1, 0, 0}, {136, 56, 4, 0, 0}, {114, 61, 10, 0, 0}, {96, 62, 16, 2, 0},
  {86, 60, 21, 4, 0}, {76, 58, 25, 6, 1}, {68, 55, 28, 9, 2}, {64, 53, 29, 11, 3}, {60, 51, 30, 13, 4}, {58, 49, 31, 14, 5},
};

uint8_t* mem = nullptr;  // GRAIN, TH, PK and ST in one block from PFMem
uint8_t* GRAIN = nullptr;
uint8_t* TH = nullptr;
uint8_t* PK = nullptr;
uint16_t* ST = nullptr;

bool ready = false;
int lvl = -1, edge = 0, wi = 0, pq = 0, nb = 1;
uint32_t clk = 0;

uint32_t rs[NB];
uint8_t mode[NB];
int32_t idle[NB], px[NB], py[NB], vq[NB], ts[NB], tl[NB], om0[NB], a1[NB], f1[NB], a2[NB], f2[NB], kq[NB], wf[NB];
uint32_t hd[NB], ph1[NB], ph2[NB];

// The plate's grain: a threshold 0..255 for every LED, by Mitchell's best candidate.
void buildGrain() {
  static int32_t kw[81];
  for (int dy = -4; dy <= 4; dy++)
    for (int dx = -4; dx <= 4; dx++) {
      const int v = 17 - (dx * dx + dy * dy);
      kw[(dy + 4) * 9 + dx + 4] = v > 0 ? v * v : 0;
    }
  uint16_t* energy = ST;                    // scratch until the plate is built
  uint16_t* freeList = (uint16_t*)TH;       // TH and PK together, 8192 entries
  for (int i = 0; i < N; i++) freeList[i] = (uint16_t)i;
  int nf = N;
  uint32_t s = 0x2545f491u;
  for (int k = 0; k < N; k++) {
    int best = 0, at = 0;
    uint32_t low = 0x7fffffffu;
    const int m = nf < 24 ? nf : 24;
    for (int c = 0; c < m; c++) {
      s ^= s << 13;
      s ^= s >> 17;
      s ^= s << 5;
      const int j = (int)(s % (uint32_t)nf);
      const int cell = freeList[j];
      if ((uint32_t)energy[cell] < low) {
        low = energy[cell];
        best = cell;
        at = j;
      }
    }
    freeList[at] = freeList[nf - 1];
    nf--;
    GRAIN[best] = (uint8_t)(k >> 5);
    const int y = best >> 6;
    const int x = best & 63;
    for (int dy = -4; dy <= 4; dy++) {
      const int row = ((y + dy) & 127) << 6;
      for (int dx = -4; dx <= 4; dx++) energy[row + ((x + dx) & 63)] += (uint16_t)kw[(dy + 4) * 9 + dx + 4];
    }
  }
  memset(TH, 0, (size_t)N * 4);  // TH, PK and ST start empty
}

void hrow(int ry, const int* k) {
  const int base = ry << 6;
  const int o = (ry & 15) << 6;
  for (int x = 0; x < W; x++)
    HR[o + x] = k[0] * GRAIN[base + x] +
                k[1] * (GRAIN[base + ((x - 1) & 63)] + GRAIN[base + ((x + 1) & 63)]) +
                k[2] * (GRAIN[base + ((x - 2) & 63)] + GRAIN[base + ((x + 2) & 63)]) +
                k[3] * (GRAIN[base + ((x - 3) & 63)] + GRAIN[base + ((x + 3) & 63)]) +
                k[4] * (GRAIN[base + ((x - 4) & 63)] + GRAIN[base + ((x + 4) & 63)]);
}

// The grain blurred by a kernel and levelled to uniform again, into TH.
void blurGrain(int level) {
  if (level == 0) {
    memcpy(TH, GRAIN, N);
    return;
  }
  const int* k = KER[level];
  memset(HIST, 0, sizeof(HIST));
  for (int pass = 0; pass < 2; pass++) {
    if (pass == 1) {
      int cum = 0;
      for (int b = 0; b < 1024; b++) {
        LUT[b] = (uint8_t)((cum + (HIST[b] >> 1)) >> 5);
        cum += HIST[b];
      }
    }
    for (int r = -4; r <= 4; r++) hrow(r & 127, k);
    for (int y = 0; y < H; y++) {
      if (y > 0) hrow((y + 4) & 127, k);
      const int o0 = (y & 15) << 6;
      const int o1 = ((y + 1) & 15) << 6, m1 = ((y - 1) & 15) << 6;
      const int o2 = ((y + 2) & 15) << 6, m2 = ((y - 2) & 15) << 6;
      const int o3 = ((y + 3) & 15) << 6, m3 = ((y - 3) & 15) << 6;
      const int o4 = ((y + 4) & 15) << 6, m4 = ((y - 4) & 15) << 6;
      for (int x = 0; x < W; x++) {
        const int b = (k[0] * HR[o0 + x] + k[1] * (HR[o1 + x] + HR[m1 + x]) + k[2] * (HR[o2 + x] + HR[m2 + x]) +
                       k[3] * (HR[o3 + x] + HR[m3 + x]) + k[4] * (HR[o4 + x] + HR[m4 + x])) >> 8;
        if (pass == 0) HIST[b >> 6]++;
        else TH[(y << 6) + x] = LUT[b >> 6];
      }
    }
  }
}

// a burnisher's own xorshift32 stream
inline uint32_t nextB(int b) {
  uint32_t v = rs[b];
  v ^= v << 13;
  v ^= v >> 17;
  v ^= v << 5;
  rs[b] = v;
  return v;
}

// how deep the burnish at LED i stands now
inline int depthAt(int i) {
  if (PK[i] == 0) return 0;
  const int k = ((((int)((clk >> 14) & 0xffffu) - (int)ST[i]) & 0xffff) * RATEQ[wi]) >> 12;
  return k < 256 ? (PK[i] * RET[k]) >> 8 : 0;
}

// the pen comes down on the darkest of six places drawn: a heading, a speed, a length and the clocks of its curve
void begin(int b) {
  int bx = 0, by = 0, low = 1000;
  for (int c = 0; c < 6; c++) {
    const int x = 1024 + (int)(nextB(b) % 14336u);
    const int y = 1024 + (int)(nextB(b) % 30720u);
    const int d = depthAt(((y >> 8) << 6) + (x >> 8));
    if (d < low) {
      low = d;
      bx = x;
      by = y;
    }
  }
  px[b] = bx;
  py[b] = by;
  hd[b] = nextB(b);
  vq[b] = 4608 + (int)(nextB(b) % 4096u);
  tl[b] = 3000000 + (int)(nextB(b) % 5000000u);
  om0[b] = (((int)(nextB(b) % 2001u) - 1000) * 7) / 10;
  a1[b] = 350 + (int)(nextB(b) % 450u);
  f1[b] = 250 + (int)(nextB(b) % 600u);
  a2[b] = 200 + (int)(nextB(b) % 300u);
  f2[b] = 700 + (int)(nextB(b) % 900u);
  ph1[b] = nextB(b);
  ph2[b] = nextB(b);
  kq[b] = ((int)(nextB(b) % 1401u) - 700) * 32;
  wf[b] = 200 + (int)(nextB(b) % 110u);
  ts[b] = 0;
  mode[b] = 1;
}

// the burnisher's disc crushes the burr: every LED it covers takes the deeper of the old and new burnish
void stamp(int cx, int cy, int R, int d0) {
  const int R2 = R * R;
  const int inv = 16777216 / R2;
  const int xa = (cx - R) >> 8, xb = (cx + R) >> 8, ya = (cy - R) >> 8, yb = (cy + R) >> 8;
  const int x0 = xa < 0 ? 0 : xa, x1 = xb > W - 1 ? W - 1 : xb;
  const int y0 = ya < 0 ? 0 : ya, y1 = yb > H - 1 ? H - 1 : yb;
  const int prof = edge << 8;
  const int now = (int)((clk >> 14) & 0xffffu);
  const int rate = RATEQ[wi];
  for (int y = y0; y <= y1; y++) {
    const int dy = (y << 8) - cy;
    const int dy2 = dy * dy;
    for (int x = x0; x <= x1; x++) {
      const int dx = (x << 8) - cx;
      const int r2 = dx * dx + dy2;
      if (r2 >= R2) continue;
      const int dd = (PROF[prof + ((r2 * inv) >> 16)] * d0) >> 8;
      if (dd == 0) continue;
      const int i = (y << 6) + x;
      int cur = 0;
      if (PK[i] != 0) {
        const int age = (now - (int)ST[i]) & 0xffff;
        const int k = (age * rate) >> 12;
        if (k < 256) cur = (PK[i] * RET[k]) >> 8;
      }
      if (dd > cur) {
        PK[i] = (uint8_t)dd;
        ST[i] = (uint16_t)now;
      }
    }
  }
}

void pen(int b, int32_t us) {
  if (mode[b] == 0) {
    idle[b] -= us;
    if (idle[b] <= 0) begin(b);
    return;
  }
  ts[b] += us;
  if (ts[b] >= tl[b]) {
    mode[b] = 0;
    idle[b] = 150000 + (int)(nextB(b) % (uint32_t)(1000000 + 800000 * (nb - 1)));
    return;
  }
  // turn rate: a bias, two sine clocks and a push back from an edge
  ph1[b] += (uint32_t)f1[b] * (uint32_t)us;
  ph2[b] += (uint32_t)f2[b] * (uint32_t)us;
  int om = om0[b] + ((a1[b] * (int)SIN[ph1[b] >> 22]) >> 14) + ((a2[b] * (int)SIN[ph2[b] >> 22]) >> 14);
  int x = px[b], y = py[b];
  const int a = (int)(hd[b] >> 22);
  const int c = SIN[(a + 256) & 1023], sn = SIN[a];
  // within MARG of a wall, turn away from it unless already heading well inward
  const int gl = x < MARG ? (MARG - x < MARG / 2 ? MARG - x : MARG / 2) : 0;
  const int rx = (W << 8) - x;
  const int gr = rx < MARG ? (MARG - rx < MARG / 2 ? MARG - rx : MARG / 2) : 0;
  const int gt = y < MARG ? (MARG - y < MARG / 2 ? MARG - y : MARG / 2) : 0;
  const int ry = (H << 8) - y;
  const int gb = ry < MARG ? (MARG - ry < MARG / 2 ? MARG - ry : MARG / 2) : 0;
  const int ix = gl - gr, iy = gt - gb;
  if (ix != 0 || iy != 0) {
    const int ax = ix < 0 ? -ix : ix, ay = iy < 0 ? -iy : iy;
    const int nd = (ax > ay ? ax : ay) + ((ax > ay ? ay : ax) >> 1);
    const int cs = (c * ix + sn * iy) / nd;  // cosine of the heading to the way in, about Q14
    if (cs < 12288) {
      const int w = cs < 5734 ? 6554 : 12288 - cs;
      const int push = (((nd > MARG / 2 ? MARG / 2 : nd) * PUSH) / (MARG / 2) * w) / 6554;
      om += (c * iy - sn * ix >= 0) ? push : -push;
    }
  }
  hd[b] += (uint32_t)(om * (int32_t)us);
  const int a2h = (int)(hd[b] >> 22);
  const int dist = (int)(((int64_t)vq[b] * us) / 1000000);
  x += (SIN[(a2h + 256) & 1023] * dist) >> 14;
  y += (SIN[a2h] * dist) >> 14;
  x = x < 0 ? 0 : x > (W << 8) - 1 ? (W << 8) - 1 : x;
  y = y < 0 ? 0 : y > (H << 8) - 1 ? (H << 8) - 1 : y;
  px[b] = x;
  py[b] = y;
  // pressure along the stroke
  int p = (int)(((int64_t)ts[b] * 256) / tl[b]);
  p = p > 255 ? 255 : p;
  p += (((p * (256 - p)) >> 8) * kq[b]) >> 15;
  p = p < 0 ? 0 : p > 255 ? 255 : p;
  const int e0 = ENV[p];
  const int e = (e0 * (512 - e0)) >> 8;  // fuller than a sine: thin only near the two ends
  const int rmax = (wf[b] * (512 + ((((pq * (512 - pq)) >> 8) * 1100) >> 8))) >> 8;
  const int R = (((230 + (((rmax - 230) * e) >> 8)) * (200 + edge * 24)) >> 8);
  const int d0 = (((((200 + ((pq * 56) >> 8)) * (100 + ((e * 155) >> 8))) >> 8) * (256 - edge * 8)) >> 8);
  stamp(x, y, R, d0);
}

void advance(int32_t us) {
  clk += (uint32_t)us;
  for (int b = 0; b < nb; b++) pen(b, us);
}

void setup() {
  for (int i = 0; i < 512; i++) {
    const int q = i * (512 - i);
    const int v = (int)(((int64_t)262144 * q) / (1310720 - 4 * q));
    SIN[i] = (int16_t)v;
    SIN[i + 512] = (int16_t)(-v);
  }
  for (int i = 0; i < 256; i++) {
    const int q = i * (256 - i);
    ENV[i] = (uint8_t)((255 * 16 * q) / (327680 - 4 * q));
  }
  for (int e = 0; e < 8; e++) {
    const int ew = 115 + (e * 128) / 7;
    for (int i = 0; i < 256; i++) {
      const int v = i << 8;
      int r = 0;
      while ((r + 1) * (r + 1) <= v) r++;
      int t = r <= 256 - ew ? 0 : ((r - (256 - ew)) * 256) / ew;
      t = t > 256 ? 256 : t;
      const int sm = (t * t * (768 - 2 * t)) >> 16;
      PROF[e * 256 + i] = (uint8_t)(255 - ((sm * 255) >> 8));
    }
  }
  for (int k = 0; k < 256; k++) {
    const int u3 = (k * k * k) >> 16;
    const int v = 256 - u3;
    RET[k] = (uint8_t)((255 * v * v) >> 16);
  }
  {
    int64_t te = (int64_t)1220 * 256;
    for (int i = 0; i < 65; i++) {
      RATEQ[i] = (int32_t)(268435456 / te);
      te = (te * 63000) / 65536;
    }
  }
  {
    static const int at[5] = {0, 36, 96, 170, 255};
    static const int col[5][3] = {{0, 0, 0}, {34, 22, 12}, {96, 68, 42}, {176, 146, 104}, {243, 230, 200}};
    for (int i = 0; i < 256; i++) {
      int j = 0;
      while (j < 3 && i > at[j + 1]) j++;
      const int f = ((i - at[j]) * 256) / (at[j + 1] - at[j]);
      PR[i] = (uint8_t)(col[j][0] + (((col[j + 1][0] - col[j][0]) * f) >> 8));
      PG[i] = (uint8_t)(col[j][1] + (((col[j + 1][1] - col[j][1]) * f) >> 8));
      PB[i] = (uint8_t)(col[j][2] + (((col[j + 1][2] - col[j][2]) * f) >> 8));
    }
  }
  if (!mem) mem = (uint8_t*)PFMem::alloc((size_t)N * 5);
  if (!mem) return;
  GRAIN = mem;
  TH = mem + N;
  PK = mem + 2 * N;
  ST = (uint16_t*)(mem + 3 * N);
  buildGrain();
  ready = false;
  lvl = -1;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &burr, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &pressure, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &hands, 1.0f, 5.0f, 4.0f / 48.0f);
  PFParams::apply(input, 3, &wipe, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!mem) return;
  const float u = (burr + 1.0f) * 0.5f;
  const int level = PFMath::ifloor(u * 11.0f + 0.5f);
  edge = PFMath::ifloor(u * 7.0f + 0.5f);
  pq = PFMath::ifloor(pressure * 64.0f + 0.5f);
  nb = PFMath::ifloor(hands + 0.5f);
  wi = PFMath::ifloor(wipe * 64.0f + 0.5f);
  if (level != lvl) {
    blurGrain(level);
    lvl = level;
  }
  if (!ready) {
    for (int b = 0; b < NB; b++) rs[b] = esp_random() | 1u;
    for (int b = 0; b < NB; b++) idle[b] = (int32_t)(nextB(b) % 1200000u);
    ready = true;
    for (int i = 0; i < PRE_STEPS; i++) advance(PRE_US);
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  advance(us);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!mem || !ready) {
    PFCanvas::present();
    return;
  }
  const int now = (int)((clk >> 14) & 0xffffu);
  const int rate = RATEQ[wi];
  for (int i = 0; i < N; i++) {
    const int p = PK[i];
    if (p == 0) continue;
    const int age = (now - (int)ST[i]) & 0xffff;
    if (age >= KEEP) {
      PK[i] = 0;
      continue;
    }
    const int k = (age * rate) >> 12;
    if (k > 255) continue;
    const int v = ((((p * RET[k]) >> 8) * GAIN) >> 8) - TH[i];
    if (v <= 0) continue;
    const int t = v * SLOPE > 255 ? 255 : v * SLOPE;
    PFCanvas::setPixel(i & 63, i >> 6, PR[t], PG[t], PB[t]);
  }
  PFCanvas::present();
}
}  // namespace Mezzotint
