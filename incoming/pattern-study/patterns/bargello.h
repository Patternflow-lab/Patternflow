// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Bargello
// Author:  patternflow-lab
// Lineage: Bargello, or Florentine flame stitch, Italian needlework (seventeenth century, year from memory); the endless scroll, the drifting zigzag and the drawing original, pattern round 333
// Twin:    incoming/pattern-study/patterns/bargello.js (the JavaScript is the source of truth)
//
// The device's copy of Bargello, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. update() works out the zigzag once a frame: 22 column steps from a
// triangle wave, each stored as the 32-bit stitch coordinate its LED columns
// start from. After that a LED is one add to that coordinate, one or two
// compares for the row of the stitch, a read of the repeat's shade (2048
// entries) and a read of the dye table (12 stitch shadings by 128 steps). The
// dye table is rebuilt only when the Dye knob moves, about 5000 integer steps
// and no libm. The only sine is the 1024-step Q14 table setup() builds, read
// six times a frame for the drift. Nothing is allocated and the statics come to
// about 13 KB. The clocks are 32-bit microsecond counters that wrap by
// themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Bargello {
const char* NAME = "Bargello";
const char* const KNOB_LABELS[4] = {"Rise", "Peaks", "Stitch", "Dye"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int NC = 22;   // columns of stitches
constexpr int DS = 13;   // steps along the dye lot a repeat moves
constexpr int LOT_STOPS = 8;

// knobs, opening where the Lab opens them
float rise = 2.0f;
float peaks = 2.0f;
float stitch = 0.0f;   // rows more or less than six
float dye = 0.06f;

int16_t SIN[1024];     // Q14, 1024 steps a turn

// four dye lots of eight stops each, dark to light
static const int16_t LOTS[4 * LOT_STOPS * 3] = {
  14, 26, 96, 8, 52, 128, 4, 80, 144, 8, 130, 156, 34, 178, 160, 100, 218, 170, 184, 242, 200, 232, 255, 228,
  6, 44, 34, 12, 86, 52, 40, 130, 62, 108, 164, 54, 190, 186, 62, 232, 210, 100, 246, 232, 160, 252, 246, 210,
  70, 8, 46, 128, 16, 58, 200, 40, 60, 240, 92, 72, 252, 152, 56, 255, 202, 88, 255, 232, 150, 255, 246, 208,
  26, 10, 78, 78, 28, 150, 150, 40, 164, 224, 76, 150, 252, 126, 132, 255, 176, 140, 255, 214, 170, 255, 238, 214,
};

// The shade of each repeat by its stitch count k modulo 2048: DS steps along the dye lot a repeat,
// bent by three slow waves so the colour sequence does not come round within 2048 repeats.
uint16_t SHADE[2048];

// brightness of a stitch in Q8 by row (gap, top end, core, bottom end) and by LED across the column (left, middle, right)
static const int ROWF[4] = {46, 208, 256, 236};
static const int COLF[3] = {236, 256, 204};
int FAC[12];

uint8_t palf[12 * 128 * 3];   // the dye lot as the panel draws it
int baseLot[128 * 3];
int stopLot[LOT_STOPS * 3];
int dyeQ = -1;

uint32_t c1 = 0x2545f491u, c2 = 0x4f6cdd1du, c3 = 0x1b873593u, c4 = 0x7a3c19e5u, c5 = 0x5851f42du, c6 = 0x3c6ef372u;
uint32_t scroll = 0;
int mq = 16384;
uint32_t base[FRAME_W];
uint8_t xcls[FRAME_W];

void buildLot(int q) {
  const int lo = (q >> 8) < 2 ? (q >> 8) : 2;
  const int f0 = q - lo * 256;
  const int fr = (f0 * f0 * (768 - 2 * f0)) >> 16;   // eased, so each lot holds for a while before it fades
  for (int i = 0; i < LOT_STOPS * 3; i++) {
    const int a = LOTS[lo * 24 + i], b = LOTS[(lo + 1) * 24 + i];
    stopLot[i] = a + (((b - a) * fr) >> 8);
  }
  for (int i = 0; i < 128; i++) {
    const int p = i < 64 ? i : 127 - i;
    const int pos = p * 7;
    int seg = pos / 63;
    seg = seg < 6 ? seg : 6;
    const int f = pos - seg * 63;
    for (int c = 0; c < 3; c++) {
      const int a = stopLot[seg * 3 + c], b = stopLot[seg * 3 + 3 + c];
      baseLot[i * 3 + c] = a + ((b - a) * f) / 63;
    }
  }
  for (int cls = 0; cls < 12; cls++)
    for (int i = 0; i < 128 * 3; i++) palf[cls * 384 + i] = (uint8_t)((baseLot[i] * FAC[cls]) >> 8);
}

void setup() {
  for (int i = 0; i < 1024; i++)
    SIN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 1024.0f)) * 16384.0f + 0.5f);
  for (int r = 0; r < 4; r++)
    for (int c = 0; c < 3; c++) FAC[r * 3 + c] = (ROWF[r] * COLF[c]) >> 8;
  for (int k = 0; k < 2048; k++) {
    const int a = (60 * SIN[((k * 17) & 2047) >> 1]) >> 14;
    const int b = (30 * SIN[((k * 41 + 500) & 2047) >> 1]) >> 14;
    const int c = (14 * SIN[((k * 89 + 1300) & 2047) >> 1]) >> 14;
    SHADE[k] = (uint16_t)(((k * DS + a + b + c) & 127) * 3);
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &rise, 2.0f, 3.8f, 1.8f / 48.0f);
  PFParams::apply(input, 1, &peaks, 1.0f, 6.0f, 5.0f / 48.0f);
  PFParams::apply(input, 2, &stitch, -2.0f, 6.0f, 8.0f / 48.0f);
  PFParams::apply(input, 3, &dye, 0.0f, 3.0f, 3.0f / 48.0f);

  const int q = (int)(dye * 256.0f);
  if (q != dyeQ) {
    buildLot(q);
    dyeQ = q;
  }

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  c1 += us * 52u;
  c2 += us * 37u;
  c3 += us * 71u;
  c4 += us * 43u;
  c5 += us * 33u;
  c6 += us * 23u;

  // this frame's zigzag: steepness (Q8 rows a column for a six-row stitch), peaks (Q8) and sideways position (Q16 of a period)
  int riseQ = (((int)(rise * 256.0f)) * (16384 + ((4000 * SIN[c3 >> 22]) >> 14))) >> 14;
  riseQ = riseQ > 1075 ? 1075 : riseQ;
  int peaksQ = (int)(peaks * 256.0f) + ((90 * SIN[c4 >> 22]) >> 14);
  peaksQ = peaksQ < 205 ? 205 : peaksQ;
  const int ph = ((19600 * SIN[c1 >> 22]) >> 14) + ((7800 * SIN[c2 >> 22]) >> 14);
  const int du = (peaksQ * 65536) / (2 * NC * 256);
  const int K = (riseQ * NC * 256) / (peaksQ * 6);   // stitches a period, Q8
  const int mean = (16384 * K) >> 8;                 // the triangle's mean height, Q16 stitches

  // stitch length (Q8 rows) and the scroll, in stitches (Q16)
  int lenQ = (((int)((6.0f + stitch) * 256.0f)) * (16384 + ((1600 * SIN[c5 >> 22]) >> 14))) >> 14;
  lenQ = lenQ < 768 ? 768 : lenQ;
  mq = (65536 * 256) / lenQ;   // a row in stitches, Q16
  const int rateQ = 768 + ((256 * SIN[c6 >> 22]) >> 14);   // rows a second, Q8
  scroll -= (uint32_t)(((uint64_t)us * (uint32_t)rateQ * (uint32_t)mq) / 256000000ull);

  // each LED column's start on the stitch coordinate: the column's step up the zigzag, in stitches, and the scroll
  for (int x = 0; x < FRAME_W; x++) {
    const int c = (x + 1) / 3;
    const int u = ((2 * c - (NC - 1)) * du + ph) & 0xffff;
    const int t = u < 32768 ? u : 65535 - u;
    base[x] = (uint32_t)(((t * K) >> 8) - mean) + scroll;
    xcls[x] = (uint8_t)((x + 1) % 3);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (dyeQ < 0) {
    PFCanvas::present();
    return;
  }
  const int gapAt = 65536 - mq, botAt = 65536 - 2 * mq;

  for (int y = 0; y < FRAME_H; y++) {
    const uint32_t ym = (uint32_t)(y * mq);
    for (int x = 0; x < FRAME_W; x++) {
      const uint32_t w = base[x] + ym;
      const int f = (int)(w & 0xffffu);
      const int row = f >= gapAt ? 0 : f < mq ? 1 : f >= botAt ? 3 : 2;
      const int k = SHADE[(w >> 16) & 2047u] + (row * 3 + xcls[x]) * 384;
      PFCanvas::setPixel(x, y, palf[k], palf[k + 1], palf[k + 2]);
    }
  }
  PFCanvas::present();
}
}  // namespace Bargello
