// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Coincidence
// Author:  patternflow-lab
// Lineage: original, pattern round 437; coincidence counting (Walther Bothe, 1924; Bruno Rossi, 1930) and two-photon excitation (Maria Goeppert-Mayer, 1931), an LED lit by the pairs of beams that reach it, each pair weighed by the square of the sine of the angle between its beams, or above Order 0 by the triples
// Twin:    incoming/pattern-study/patterns/coincidence.js (the JavaScript is the source of truth)
//
// The device's copy of Coincidence, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step works out each beam's direction, offset and doubled angle from
// a 4097-entry sine table, then, row by row, finds the span of LEDs each beam
// reaches with two divisions and walks it adding a step a LED: one table read
// and three multiply-adds where a beam is. The three sums are a word of light,
// green and the count of beams, a word of red and blue, and a word holding the
// two halves of an arrow along twice the beam's angle. Above Order 0 two more
// sums count the plain pairs and triples. Where two beams or more reach an
// LED, its pairs, each weighed by the angle between its beams, are the light
// squared less the summed arrow's length squared: three multiplies. The
// colour is the beams' mean through a reciprocal table. An LED left dark
// shows only its trace, which fades in 16 bits a channel and stops at 24 of
// 255, and where the trace is 0 nothing is written at all. The trace (48 KB)
// and the finished frame (24 KB) are allocated once in setup(); draw() copies
// the frame out. setup() builds the sine, tone, white and reciprocal tables;
// no libm call runs after it, and nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Coincidence {
const char* NAME = "Coincidence";
const char* const KNOB_LABELS[4] = {"Order", "Splay", "Width", "Trace"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int N = W * H;
constexpr int NB = 10;          // beams
constexpr int32_t TICK = 33333;  // microseconds a step
constexpr int WARM = 150;       // steps run before the first frame: 5 s
constexpr int32_t FADE = 6;     // a beam fades in or out by 6/256 a step
constexpr int32_t TK = 192;     // the trace starts at three quarters of the light that made it
constexpr int32_t BEAM = 67108864;  // one beam in the count that sits above the light and green sums
constexpr uint32_t CUT = 6144;  // and ends at 24 of 255: under that the panel hardly shows it, so it stops there

// a beam's light across its width, out of 128: 64 steps to each half-width, four half-widths in all
static const uint8_t PROF[256] = {128, 128, 128, 128, 128, 127, 127, 127, 126, 126, 125, 125, 124, 124, 123, 122, 121, 121, 120, 119, 118, 117, 116, 115, 114, 112, 111, 110, 109, 108, 106, 105, 104, 102, 101, 99, 98, 97, 95, 94, 92, 91, 89, 88, 86, 85, 83, 82, 80, 79, 77, 76, 74, 73, 71, 70, 68, 67, 66, 64, 63, 61, 60, 59, 57, 56, 55, 53, 52, 51, 50, 49, 47, 46, 45, 44, 43, 42, 41, 40, 39, 38, 37, 36, 35, 34, 33, 32, 31, 31, 30, 29, 28, 28, 27, 26, 26, 25, 24, 24, 23, 22, 22, 21, 21, 20, 20, 19, 19, 18, 18, 18, 17, 17, 16, 16, 16, 15, 15, 15, 14, 14, 14, 13, 13, 13, 13, 12, 12, 12, 12, 11, 11, 11, 11, 10, 10, 10, 10, 10, 9, 9, 9, 9, 9, 9, 8, 8, 8, 8, 8, 8, 8, 7, 7, 7, 7, 7, 7, 7, 7, 6, 6, 6, 6, 6, 6, 6, 6, 6, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0};
// beam colours, red, green and blue out of 255: ember, amber, lime, green, cyan, azure, violet, purple, rose, coral, gold, mint, lavender, sky
static const int32_t PAL[42] = {255, 60, 30, 255, 160, 20, 200, 255, 30, 30, 255, 110, 20, 230, 230, 40, 120, 255, 120, 60, 255, 230, 40, 255, 255, 40, 130, 255, 120, 90, 255, 215, 50, 120, 255, 190, 170, 130, 255, 90, 190, 255};
constexpr int NPAL = 14;
static const int32_t SPREAD[9] = {1800, 4000, 7000, 11000, 16000, 20000, 24000, 28000, 32768};
static const int32_t WIDTH[9] = {205, 250, 300, 360, 430, 500, 580, 670, 780};
// what the trace keeps a step, 65536ths, at 33 places on Trace
static const int32_t DEC[33] = {52016, 63011, 65038, 65099, 65153, 65200, 65241, 65278, 65309, 65327, 65343, 65358, 65371, 65384, 65396, 65407, 65417, 65423, 65429, 65435, 65441, 65446, 65451, 65456, 65460, 65465, 65469, 65472, 65476, 65479, 65482, 65485, 65488};

static int16_t SIN[4097];  // Q15, 4096 steps a turn and one more
static uint8_t TONE[1024];
static uint8_t WHITE[1024];
static int32_t RCP[1025];

static uint16_t* TR = nullptr;  // the trace, 256ths
static uint8_t* OUT = nullptr;  // the finished frame
// a row's sums: light, green and the count of beams packed together, pairs, triples, the light
// along twice each beam's angle in two halves of one word, red and blue packed together
static int32_t SG[W], E2[W], E3[W], Q[W];
static uint32_t RB[W];
static int32_t PV[NB * 128];  // each beam's profile at its present strength

static int32_t pa[NB], pb[NB], ps[NB], ra[NB], rb[NB], rs[NB], col[NB], env[NB], life[NB];
static int32_t bc[NB], bs[NB], bp[NB], bq[NB];
static int32_t swapT = 0, pm = 0, pw = 0, pz = 0, pt = 0;
static uint32_t seed = 1;
static int32_t tacc = 0;
static bool inited = false;
static int32_t k1V = 0, k2V = 8192, k3V = 0, k4V = 245;

float orderK = 0.0f, splayK = 2.0f, widthK = 0.0f, traceK = 0.06f;  // where the Lab opens them

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t nextR() {
  uint32_t s = seed;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  seed = s;
  return s;
}
static inline int32_t rndInt(int32_t n) { return (int32_t)(((nextR() >> 16) * (uint32_t)n) >> 16); }

// the sine of a in 65536ths of a turn, Q15, read between table steps
static inline int32_t sinQ(int32_t a) {
  a &= 65535;
  const int32_t i = a >> 4;
  const int32_t f = a & 15;
  return (int32_t)SIN[i] + ((((int32_t)SIN[i + 1] - (int32_t)SIN[i]) * f) >> 4);
}

void setup() {
  {
    // sine in Q15 from a Taylor series in Q24 integers, the same steps as the JavaScript
    const int64_t ONE = 16777216;
    for (int i = 0; i <= 1024; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 1024;
      const int64_t x2 = (x * x) / ONE;
      int64_t t = ONE - x2 / 72;
      t = ONE - ((x2 * t) / ONE) / 42;
      t = ONE - ((x2 * t) / ONE) / 20;
      t = ONE - ((x2 * t) / ONE) / 6;
      const int64_t v = (((x * t) / ONE) + 256) / 512;
      SIN[i] = (int16_t)(v > 32767 ? 32767 : v);
    }
    for (int j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
    for (int j = 1; j < 2048; j++) SIN[2048 + j] = (int16_t)(-SIN[j]);
    SIN[4096] = SIN[0];
  }
  for (int32_t i = 0; i < 1024; i++) TONE[i] = (uint8_t)((255 * i * i) / (i * i + 8100));
  for (int32_t i = 0; i < 1024; i++) {
    int32_t v = i < 180 ? 0 : ((i - 180) * 256) / 600;
    WHITE[i] = (uint8_t)(v > 200 ? 200 : v);
  }
  RCP[0] = 0;
  for (int32_t i = 1; i <= 1024; i++) RCP[i] = 65536 / i;
  if (!TR) {
    TR = (uint16_t*)PFMem::alloc(N * 3 * 2);
    OUT = (uint8_t*)PFMem::alloc(N * 3);
  }
  for (int p = 0; p < N * 3; p++) OUT[p] = 0;
  inited = false;
  tacc = 0;
}

static int32_t freeColour(int j) {
  for (;;) {
    const int32_t c = rndInt(NPAL);
    bool used = false;
    for (int i = 0; i < NB; i++)
      if (i != j && col[i] == c) used = true;
    if (!used) return c;
  }
}

static void aim(int i) {
  pa[i] = rndInt(65536) << 8;
  pb[i] = rndInt(65536) << 8;
  ps[i] = rndInt(65536) << 8;
  ra[i] = 6151 + rndInt(12863);   // 0.011 to 0.034 a second
  rb[i] = 7270 + rndInt(15100);   // 0.013 to 0.040
  rs[i] = 3355 + rndInt(7270);    // 0.006 to 0.019
}

static void initWorld() {
  uint32_t s = rnd32();
  if (s == 0) s = 0x9e3779b9u;
  seed = s;
  for (int i = 0; i < NB; i++) col[i] = -1;
  for (int i = 0; i < NB; i++) {
    col[i] = freeColour(i);
    aim(i);
    env[i] = 256;
    life[i] = 0;
  }
  pm = rndInt(65536) << 8;
  pw = rndInt(65536) << 8;
  pz = rndInt(65536) << 8;
  pt = rndInt(65536) << 8;
  swapT = 300 + rndInt(600);
  for (int p = 0; p < N * 3; p++) TR[p] = 0;
}

// a value at nine places across a knob's range, read between them; t runs 0..4096
static inline int32_t lerp9(const int32_t* tab, int32_t t) {
  const int32_t p = t * 8;
  const int32_t i = p >> 12;
  if (i >= 8) return tab[8];
  return tab[i] + (((tab[i + 1] - tab[i]) * (p & 4095)) >> 12);
}
// the same at 33 places
static inline int32_t lerp33(const int32_t* tab, int32_t t) {
  const int32_t p = t * 32;
  const int32_t i = p >> 12;
  if (i >= 32) return tab[32];
  return tab[i] + (((tab[i + 1] - tab[i]) * (p & 4095)) >> 12);
}

static void step() {
  // the slow life of the beams: now and then one fades out and comes back in a new colour on a new course
  if (--swapT <= 0) {
    swapT = 450 + rndInt(900);
    const int32_t j = rndInt(NB);
    if (life[j] == 0) life[j] = -1;
  }
  for (int i = 0; i < NB; i++) {
    pa[i] = (pa[i] + ra[i]) & 0xffffff;
    pb[i] = (pb[i] + rb[i]) & 0xffffff;
    ps[i] = (ps[i] + rs[i]) & 0xffffff;
    if (life[i] < 0) {
      env[i] -= FADE;
      if (env[i] <= 0) {
        env[i] = 0;
        col[i] = freeColour(i);
        aim(i);
        life[i] = 1;
      }
    } else if (life[i] > 0) {
      env[i] += FADE;
      if (env[i] >= 256) {
        env[i] = 256;
        life[i] = 0;
      }
    }
  }
  pm = (pm + 3290) & 0xffffff;  // a turn in 170 s
  pw = (pw + 7457) & 0xffffff;  // 0.013 a second
  pz = (pz + 8347) & 0xffffff;  // a sweep across the spread and back in 67 s
  pt = (pt + 11912) & 0xffffff;  // the pivots' heights, up and down in 47 s

  const int32_t spread = lerp9(SPREAD, k2V >> 2);
  const int32_t w8 = lerp9(WIDTH, (k3V + 4096) >> 1);
  const int32_t kq = 4194304 / w8;  // 64 table steps to a half-width
  const int32_t r8 = 2 * w8;  // past two half-widths a beam is under 12/128, and a crossing of it lights nothing
  const int32_t mean = (pm >> 8) + ((sinQ(pw >> 8) * 4000) >> 15);
  for (int i = 0; i < NB; i++) {
    // the beam's place in the spread, -2048..2047: the ten sweep it together a tenth of a sweep
    // apart, each wobbling by a fortieth on its own, so they never bunch on one side
    const int32_t sl = sinQ((pz >> 8) + i * 6554 + ((sinQ(ps[i] >> 8) * 1638) >> 15)) >> 4;
    const int32_t rel = (spread * sl) >> 12;
    const int32_t ph = (mean + rel) & 65535;
    // twice the beam's angle, which a pair of beams compares: two beams at right angles count
    // as a whole pair, two lying along each other as none. Under a quarter turn of spread the
    // angles are read as if the spread were a quarter turn, so the most opposed beams still count.
    const int32_t fi = spread <= 16384 ? sl * 8 : rel * 2;
    // as an arrow 50 long, its two parts packed in the two halves of one word
    const int32_t qk = (sinQ((fi + 16384) & 65535) * 50 + 16384) >> 15;
    const int32_t ql = (sinQ(fi & 65535) * 50 + 16384) >> 15;
    bq[i] = qk * 65536 + ql;
    const int32_t c = sinQ(ph + 16384);
    const int32_t s = sinQ(ph);
    // the point the beam turns about wanders over the middle three quarters of the panel, 256ths of an LED from the middle;
    // any wider and the crossings of beams with pivots far apart fall off the panel, down to one or two at a time
    const int32_t px = (sinQ(pa[i] >> 8) * 6144) >> 15;
    // their heights sweep together too, three tenths of a sweep apart
    const int32_t py = (sinQ((pt >> 8) + i * 19661 + ((sinQ(pb[i] >> 8) * 1638) >> 15)) * 12288) >> 15;
    bc[i] = c;
    bs[i] = s;
    bp[i] = (c * px + s * py) >> 15;
  }

  const int32_t dec = lerp33(DEC, k4V);
  const int32_t k1 = k1V;
  for (int i = 0; i < NB; i++) {
    const int32_t en = env[i];
    // 0..64: ten beams at their brightest, times an arrow 50 long, stay inside half a word
    for (int a = 0; a < 128; a++) PV[i * 128 + a] = ((int32_t)PROF[a] * en) >> 9;
  }
  for (int y = 0; y < H; y++) {
    // the sums start each row at 0: the loop below clears every one it reads
    const int32_t y2 = 2 * y - 127;
    for (int i = 0; i < NB; i++) {
      if (env[i] == 0) continue;
      const int32_t c2 = 2 * bc[i];
      const int32_t a0 = -63 * bc[i] + y2 * bs[i];
      const int32_t p8 = bp[i];
      // the LEDs of this row the beam reaches: where the distance across it is under two half-widths
      int32_t x0 = 0;
      int32_t x1 = W - 1;
      if (c2 > 16 || c2 < -16) {
        const int32_t lo = 256 * (p8 - r8) - a0;
        const int32_t hi = 256 * (p8 + r8) + 255 - a0;
        int32_t qa = lo / c2;
        int32_t qb = hi / c2;
        if (qa > qb) {
          const int32_t t = qa;
          qa = qb;
          qb = t;
        }
        x0 = qa - 1 < 0 ? 0 : qa - 1;
        x1 = qb + 1 > W - 1 ? W - 1 : qb + 1;
      } else {
        // a beam lying nearly along the rows: the whole row, or none of it
        const int32_t da = (a0 >> 8) - p8;
        const int32_t db = ((a0 + c2 * (W - 1)) >> 8) - p8;
        if ((da >= r8 && db >= r8) || (da <= -r8 && db <= -r8)) continue;
      }
      if (x0 > x1) continue;
      const int32_t ci = col[i] * 3;
      // the beam's colour in six bits a channel, packed beside a 1 that counts its light; above
      // both, the count of beams that reach the LED, one a beam
      const uint32_t crb = ((uint32_t)(PAL[ci] >> 2) << 16) | (uint32_t)(PAL[ci + 2] >> 2);
      const int32_t cgs = ((PAL[ci + 1] >> 2) << 10) | 1;
      const int32_t* pv = PV + i * 128;
      const int32_t cq = bq[i];
      // the distance across the beam in table steps, 65536ths, one add a LED
      const int32_t dx = (c2 * kq) >> 8;
      int32_t t = ((a0 >> 8) - p8) * kq + dx * x0;
      if (k1 > 0) {
        for (int32_t x = x0; x <= x1; x++, t += dx) {
          const int32_t a = (t < 0 ? -t : t) >> 16;
          if (a < 128) {
            // above 0 on Order, the plain sums of pairs and of triples, each new beam taken against the ones before it
            const int32_t v = pv[a];
            const int32_t sg = SG[x];
            const int32_t e2 = E2[x];
            E3[x] += v * e2;
            E2[x] = e2 + v * (sg & 1023);
            SG[x] = sg + v * cgs + BEAM;
            RB[x] += (uint32_t)v * crb;
            Q[x] += v * cq;
          }
        }
      } else {
        for (int32_t x = x0; x <= x1; x++, t += dx) {
          const int32_t a = (t < 0 ? -t : t) >> 16;
          if (a < 128) {
            const int32_t v = pv[a];
            SG[x] += v * cgs + BEAM;
            RB[x] += (uint32_t)v * crb;
            Q[x] += v * cq;
          }
        }
      }
    }
    const int row = y * W;
    for (int x = 0; x < W; x++) {
      const int32_t sg = SG[x];
      const int p = (row + x) * 3;
      if (sg != 0) {
        const int32_t s = sg & 1023;
        int32_t lv = 0;
        // from Order 0 up, one beam alone lights nothing, and nor does light of 16 or less: no pair
        // of it is bright enough to show
        if (k1 < 0 || (sg >= BEAM * 2 && s > 16)) {
          // the pairs, each weighed by the square of the sine of the angle between its two beams:
          // a quarter of (the light squared less the length of the summed twice-angle arrows, squared)
          const int32_t q = Q[x];
          const int32_t ql = (int32_t)((uint32_t)q << 16) >> 16;
          const int32_t qk = (q - ql) >> 16;
          const int32_t s50 = s * 50;
          int32_t w2 = s50 * s50 - qk * qk - ql * ql;
          if (w2 < 0) w2 = 0;
          const int32_t l2 = ((w2 >> 8) * 157) >> 16;
          if (k1 == 0) {
            lv = l2;
          } else if (k1 < 0) {
            lv = (l2 * (4096 + k1) + ((s * 308) >> 8) * -k1) >> 12;
          } else {
            lv = (l2 * (4096 - k1) + (((E3[x] >> 11) * 384) >> 8) * k1) >> 12;
          }
        }
        if (lv > 1023) lv = 1023;
        const uint32_t rb = RB[x];
        SG[x] = 0;
        if (k1 > 0) {
          E2[x] = 0;
          E3[x] = 0;
        }
        Q[x] = 0;
        RB[x] = 0;
        // under 6 the tone is 0, and the LED shows only its trace, as where no beam is
        if (lv > 5) {
          // the mean colour of the beams here, times four, then the level
          const int32_t tt = TONE[lv];
          const int32_t wh = WHITE[lv];
          const int32_t rc = RCP[s];
          int32_t r = ((((int32_t)(rb >> 16) * rc) >> 14) * tt) >> 8;
          int32_t g = (((((sg >> 10) & 65535) * rc) >> 14) * tt) >> 8;
          int32_t b = ((((int32_t)(rb & 65535) * rc) >> 14) * tt) >> 8;
          r += ((255 - r) * wh) >> 8;
          g += ((255 - g) * wh) >> 8;
          b += ((255 - b) * wh) >> 8;
          uint32_t tr = ((uint32_t)TR[p] * (uint32_t)dec) >> 16;
          if (tr < CUT) tr = 0;
          uint32_t tg = ((uint32_t)TR[p + 1] * (uint32_t)dec) >> 16;
          if (tg < CUT) tg = 0;
          uint32_t tb = ((uint32_t)TR[p + 2] * (uint32_t)dec) >> 16;
          if (tb < CUT) tb = 0;
          if ((uint32_t)(r * TK) > tr) tr = (uint32_t)(r * TK);
          if ((uint32_t)(g * TK) > tg) tg = (uint32_t)(g * TK);
          if ((uint32_t)(b * TK) > tb) tb = (uint32_t)(b * TK);
          TR[p] = (uint16_t)tr;
          TR[p + 1] = (uint16_t)tg;
          TR[p + 2] = (uint16_t)tb;
          OUT[p] = (uint8_t)((uint32_t)r > (tr >> 8) ? (uint32_t)r : (tr >> 8));
          OUT[p + 1] = (uint8_t)((uint32_t)g > (tg >> 8) ? (uint32_t)g : (tg >> 8));
          OUT[p + 2] = (uint8_t)((uint32_t)b > (tb >> 8) ? (uint32_t)b : (tb >> 8));
          continue;
        }
      }
      // only the trace, and most of the panel has none. Where the trace is 0 the frame already is:
      // an LED shows the larger of its light and its trace, and its light goes into its trace
      uint32_t tr = TR[p];
      uint32_t tg = TR[p + 1];
      uint32_t tb = TR[p + 2];
      if ((tr | tg | tb) == 0) continue;
      tr = (tr * (uint32_t)dec) >> 16;
      if (tr < CUT) tr = 0;
      tg = (tg * (uint32_t)dec) >> 16;
      if (tg < CUT) tg = 0;
      tb = (tb * (uint32_t)dec) >> 16;
      if (tb < CUT) tb = 0;
      TR[p] = (uint16_t)tr;
      TR[p + 1] = (uint16_t)tg;
      TR[p + 2] = (uint16_t)tb;
      OUT[p] = (uint8_t)(tr >> 8);
      OUT[p + 1] = (uint8_t)(tg >> 8);
      OUT[p + 2] = (uint8_t)(tb >> 8);
    }
  }
}

static int32_t clampI(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }

static void readKnobs() {
  k1V = clampI(PFMath::ifloor(orderK * 4096.0f), -4096, 4096);
  k2V = clampI(PFMath::ifloor(splayK * 4096.0f), 0, 16384);
  k3V = clampI(PFMath::ifloor(widthK * 4096.0f), -4096, 4096);
  k4V = clampI(PFMath::ifloor(traceK * 4096.0f), 0, 4096);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &orderK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &splayK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &widthK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &traceK, 0.0f, 1.0f, 1.0f / 48.0f);
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    initWorld();
    for (int k = 0; k < WARM; k++) step();
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  for (int y = 0; y < H; y++) {
    const int row = y * W;
    for (int x = 0; x < W; x++) {
      const int p = (row + x) * 3;
      PFCanvas::setPixel(x, y, OUT[p], OUT[p + 1], OUT[p + 2]);
    }
  }
  PFCanvas::present();
}
}  // namespace Coincidence
