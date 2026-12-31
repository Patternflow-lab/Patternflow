// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Detent
// Author:  patternflow-lab
// Lineage: original, pattern round 806, sheet 808. A transition wave in a
//          lattice of parts that each have several places to rest. From memory
// Twin:    incoming/pattern-study/patterns/detent.js (the JavaScript is the source of truth)
//
// The device's copy of Detent, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it into
// Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. How far round the squares are is 720 numbers, moved on 125 times in a
// second. draw() works out how 120 squares stand, two divisions for each. Then
// it goes down the panel, and in every row of LEDs a square is asked only about
// the stretch it can lie on, so no LED is asked about a square that is nowhere
// near it. The tables take 23 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Detent {
const char* NAME = "Detent";
const char* const KNOB_LABELS[4] = {"Narrow", "Line", "Sink", "Stagger"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H;
constexpr float LOW_[4] = {0.0f, 2.0f, 0.0f, 0.06f}, TOP_[4] = {1.0f, 6.0f, 1.0f, 1.0f};  // where the four knobs end
constexpr int32_t GLIDE = 41;  // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
constexpr int32_t STEP = 8;  // 1024 to a second
constexpr int32_t NX = 20, NY = 36;  // how far round the squares are is worked out at every fourth LED and two places past each edge, 4194304 to a turn
constexpr int32_t TIE = 6, CATCH = 896, LEAN = 330, DRAG = 1800;  // how hard one place pulls the next round, 256 to all, how hard the catches hold, what leans on every square all the time, and how much of the turning is lost in a step, 65536 to all
constexpr int32_t REST = 62946;  // how far the leaning has a square stand off its catch
constexpr int32_t PUSH = 13000, REACH = 48;  // what a push comes to and how far it reaches, in places squared
constexpr int32_t LAST[2] = {48, 40}, HARD[3] = {8000, 10000, 1000};  // how many steps it takes and how hard it is, 16384 to that, one that comes by itself and one from a tap. The third is a tap right after another, which only shakes the squares in their catches
constexpr int32_t WAIT_[2] = {130, 175};  // how many steps from one push to the next, and how many more there may be
constexpr int32_t LAMP[4] = {5200, 8600, 26, 3};  // how much further round the light comes from by half an LED across, by half an LED down and by both, and how quickly that sways, 65536 to there and back
constexpr int32_t AIM = 900000;  // which way a square in the middle of the panel faces when it takes all of the light
constexpr int32_t INK[4][3] = {{40, 6, 16}, {110, 14, 24}, {246, 116, 40}, {255, 240, 208}};
constexpr int32_t AX = 3547, AY = 2048;  // the rows of squares lie aslant, so far down for so far across, 4096 to one
constexpr int32_t COLS = 10, ROWS = 12;  // the squares that reach the panel, 16 LEDs from one to the next
constexpr int32_t MARK = 1180000, SINK = 1460;  // how much further round K2 turns the light on the line, 4194304 to a turn, and how much of a sunk square K3 takes away, 2048 to all
constexpr int32_t FAN = 1099020, PIVOT = 7;  // how much further round K4 stands each row, and the row that stays
constexpr int32_t CRACK[2] = {2048, 180}, THREAD = 1536;  // how far K1 and K3 crack the sheet open in their first three clicks, 16384 and 2048 to a whole square, and how broad K1 leaves it
constexpr int32_t SWING[2] = {3300000, 4194304}, ROLL = 1536;  // how far the light swings on a square as K1 tips it on its edge and as K3 sinks it, 4194304 to a turn, and how far the line of K2 rolls across it, 1024 to a square
constexpr int32_t FIRST = 81920;  // how much K4 does at first, 65536 to its share

float narrowK = 0.0f, lineK = 2.0f, sinkK = 0.0f, staggerK = 0.06f;  // where the Lab opens them

struct Square {
  int32_t x, y, j, m, u, v;         // where it is, from the middle of the panel and 256 to an LED, its row, and the LED above or below the middle of it
  int32_t face, c, b, l, h, da, dw;  // how it stands, how large it is, and how far along it and across it the next LED is
  float ia, iw, ra, rw;             // the same two turned round, and how many LEDs it reaches either way
};
static Square square_[COLS * ROWS];
static uint32_t seed_, tone_[1024], row_[W];
static int32_t k_[4], on_, part_, left_, rest_, clock_, due_, push_[2][4], a_[NX * NY], v_[NX * NY], mark_[512];
static int16_t bump_[REACH], sine_[1024];

static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t wide(int64_t a, int64_t b, int32_t k) { return (int32_t)((a * b) >> k); }  // a product too large for 32 bits, and down again
static inline int32_t add(int32_t a, int32_t b) { return (int32_t)((uint32_t)a + (uint32_t)b); }  // the turning goes round and round, past 32 bits and on
static inline int32_t sub(int32_t a, int32_t b) { return (int32_t)((uint32_t)a - (uint32_t)b); }
static inline uint32_t mix(uint32_t h, uint32_t v) {
  h = (h ^ v) * 2654435761u, h ^= h >> 15, h *= 1274126177u;
  return h ^ (h >> 13);
}
static int32_t deal(int32_t n) {  // chance, from 0 to n - 1
  seed_ = mix(seed_, 5);
  return (int32_t)((((seed_ >> 8) & 65535) * (uint32_t)n) >> 16);
}
static int32_t sine(int32_t t) {  // 65536 to a turn, 16384 to one
  int32_t x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const int32_t q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}

static void shove(int32_t i, int32_t x, int32_t y, int32_t hard) { push_[i][0] = x, push_[i][1] = y, push_[i][2] = LAST[i], push_[i][3] = hard; }

static void step() {  // every place is pulled round by the four beside it, held by its catch and leant on
  if (--due_ <= 0) {  // one at the edge has fewer beside it and goes first
    const int32_t u = deal(2 * (NX + NY));
    if (u < NX) shove(0, u, 0, HARD[0]);
    else if (u < 2 * NX) shove(0, u - NX, NY - 1, HARD[0]);
    else if (u < 2 * NX + NY) shove(0, 0, u - 2 * NX, HARD[0]);
    else shove(0, NX - 1, u - 2 * NX - NY, HARD[0]);
    due_ = WAIT_[0] + deal(WAIT_[1]);
  }
  for (int32_t y = 0, q = 0; y < NY; y++) for (int32_t x = 0; x < NX; x++, q++) {
    const int32_t c = a_[q];
    int32_t pull = 0;
    if (x > 0) pull += sub(a_[q - 1], c);
    if (x < NX - 1) pull += sub(a_[q + 1], c);
    if (y > 0) pull += sub(a_[q - NX], c);
    if (y < NY - 1) pull += sub(a_[q + NX], c);
    v_[q] += ((pull * TIE) >> 8) - ((CATCH * sine_[(c >> 10) & 1023]) >> 14) + LEAN - ((v_[q] * DRAG) >> 16);
  }
  for (int32_t i = 0; i < 2; i++) if (push_[i][2] > 0) {
    int32_t* const p = push_[i];
    const int32_t now = i ? p[3] * p[2] / LAST[1] : wide(sine_[p[2] * 512 / (LAST[i] + 1)], p[3], 14);
    p[2]--;
    for (int32_t y = most(0, p[1] - 6); y <= least(NY - 1, p[1] + 6); y++) for (int32_t x = most(0, p[0] - 6); x <= least(NX - 1, p[0] + 6); x++) {
      const int32_t d = (x - p[0]) * (x - p[0]) + (y - p[1]) * (y - p[1]);
      if (d < REACH) v_[y * NX + x] += (bump_[d] * now) >> 14;
    }
  }
  for (int32_t q = 0; q < NX * NY; q++) a_[q] = add(a_[q], v_[q]);
  clock_ = (clock_ + LAMP[3]) & 65535;
}

void setup() {
  seed_ = esp_random();
  on_ = part_ = left_ = clock_ = 0, rest_ = 9999, due_ = 1;
  for (int32_t i = 0; i < 4; i++) k_[i] = push_[0][i] = push_[1][i] = 0;
  for (int32_t i = 0; i < NX * NY; i++) a_[i] = v_[i] = 0;
  for (int32_t i = 0; i < 1024; i++) sine_[i] = (int16_t)sine(i * 64);
  for (int32_t i = 0; i < REACH; i++) bump_[i] = (int16_t)((REACH - i) * (REACH - i) * PUSH / (REACH * REACH));
  for (int32_t i = 0; i < 1024; i++) {
    const int32_t m = ((16384 + sine((i * 64 + 16384) & 65535)) * 3) >> 5, j = least(2, m >> 10), f = m - j * 1024;
    tone_[i] = 0;
    for (int32_t z = 0; z < 3; z++) tone_[i] |= (uint32_t)(INK[j][z] + (((INK[j + 1][z] - INK[j][z]) * f) >> 10)) << (10 * z);
  }
  for (int32_t j = 0, all = 0; j < ROWS; j++) for (int32_t i = 0; i < COLS; i++, all++) {  // the highest first
    const int32_t p = (2 * i + 1 - COLS) * 2048, q = (2 * j + 1 - ROWS) * 2048, x = (p * AX - q * AY) >> 12, y = (p * AY + q * AX) >> 12, m = (x >> 8) + 32;
    int32_t n = all;
    for (; n > 0 && square_[n - 1].y > y; n--) square_[n] = square_[n - 1];
    square_[n] = {x, y, j, m, (2 * m - 63) * AX - p * 32, (63 - 2 * m) * AY - q * 32, 0, 0, 0, 0, 0, 0, 0, 0.0f, 0.0f, 0.0f, 0.0f};
  }
  for (int32_t i = 1500 + deal(1000); i > 0; i--) step();
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&narrowK, &lineK, &sinkK, &staggerK};
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000) * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second, however long the frames are
  part_ -= t * 15625, rest_ = least(9999, rest_ + t);
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], LOW_[i], TOP_[i], (TOP_[i] - LOW_[i]) / 48.0f);
    const int32_t to = PFMath::ifloor((*knob[i] < LOW_[i] ? LOW_[i] : *knob[i] > TOP_[i] ? TOP_[i] : *knob[i]) * 65536.0f + 0.5f), d = to - k_[i];
    if (d) k_[i] = !on_ || mag(d) < 128 ? to : k_[i] + d * t / (t + GLIDE);
  }
  on_ = 1;
  if (input.btnPressed[2] && !push_[1][2]) {
    const bool full = rest_ > 1200;
    if (full) rest_ = 0;
    const int32_t x = 5 + deal(NX - 10), y = 9 + deal(NY - 18);
    shove(1, x, y, full ? HARD[1] : HARD[2]);
  }
  for (left_ += t; left_ >= STEP; left_ -= STEP) step();
}

static inline int32_t fold(int32_t v, int32_t a, int32_t b) {
  v = v < a ? 2 * a - v : v;
  return v > b ? 2 * b - v : v;
}
static inline int32_t at(int32_t q) { return add(a_[q], (v_[q] * left_) >> 3); }
static int32_t place(int32_t x, int32_t y) {  // how far round it is there, between the four places beside it
  x = clip(fold(x, -512, 16896), -1536, 17664) + 1536, y = clip(fold(y, -512, 33280), -1536, 34048) + 1536;
  const int32_t i = least(NX - 2, x >> 10), j = least(NY - 2, y >> 10), u = least(255, (x - (i << 10)) >> 2), w = least(255, (y - (j << 10)) >> 2), n = j * NX + i;
  const int32_t o = at(n), l = at(n + NX);
  const int32_t over = (sub(at(n + 1), o) * u) >> 8, low = sub(l, o) + ((sub(at(n + NX + 1), l) * u) >> 8);
  return add(o, over + (((low - over) * w) >> 8));
}

void draw() {
  const int32_t slit = (least(4096, k_[0]) * CRACK[0]) >> 12, hair = (least(4096, k_[2]) * CRACK[1]) >> 12, up = (k_[1] - 131072) >> 4, fan = k_[3] - 3932;
  const int32_t thin = 16384 - slit - wide(k_[0], 16384 - CRACK[0] - THREAD, 16), sink = wide(k_[2], SINK, 16), aside = wide(wide(fan, FIRST - wide(FIRST - 65536, fan, 16), 16), FAN, 16);
  const int32_t tip = wide(k_[0], SWING[0], 16), dip = wide(k_[2], SWING[1], 16);
  const int32_t broad = (up * (8192 + (up >> 1))) >> 14, full = 4096 + ((((up * up) >> 14) * 2500) >> 14), deep = wide(least(16384, up * 16), MARK, 14) >> 7;
  for (int32_t i = 0; i < 512; i++) mark_[i] = broad ? (least(4096, (most(0, ((16384 + sine_[(i * 2 + 768 + ((up * ROLL) >> 14)) & 1023]) >> 1) - 16384 + broad) * 4096 / broad * full) >> 12) * deep) >> 5 : 0;  // a line along every square, how broad it is and how far it has rolled in from the edge
  const int32_t lx = (LAMP[0] * sine_[clock_ >> 6]) >> 14, ly = LAMP[1], lm = (LAMP[2] * sine_[((clock_ * 3) >> 7) & 1023]) >> 14;
  for (Square& z : square_) {
    const int32_t x = z.x + 8192, y = z.y + 16384, o = place(x - 1024, y - 1024);  // a square goes by what is under all of it, read at four places
    const int32_t more = (sub(place(x + 1024, y - 1024), o) >> 2) + (sub(place(x - 1024, y + 1024), o) >> 2) + (sub(place(x + 1024, y + 1024), o) >> 2);
    const int32_t turn = add(o, more - REST - aside * (z.j - PIVOT));
    const int32_t c = sine(((turn >> 6) + 16384) & 65535) >> 2, b = sine((turn >> 6) & 65535) >> 2, q = (b * b) >> 12, back = (q * (8192 - q)) >> 12, size = 2048 - hair - ((sink * back) >> 12);
    z.face = add(turn, tip + wide(dip, 2048 + (back >> 1), 12)), z.c = c, z.b = b, z.l = size + 128, z.h = ((size * thin) >> 14) + 128, z.da = 2 * (AX * c - AY * b), z.dw = -2 * (AY * c + AX * b);
    z.ia = 1.0f / (float)(z.da ? z.da : 1), z.iw = 1.0f / (float)(z.dw ? z.dw : 1);
    z.ra = (float)(z.l * 131072) * (z.ia < 0.0f ? -z.ia : z.ia), z.rw = (float)(z.h * 131072) * (z.iw < 0.0f ? -z.iw : z.iw);
  }
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  PFCanvas::clear();
  for (int32_t y = 0, first = 0; y < H; y++) {
    const int32_t dusk = 2 * y - 127, more = 2 * (lx + lm * dusk), left = -AIM - ly * dusk - 63 * (lx + lm * dusk);
    for (int32_t x = 0; x < W; x++) row_[x] = 0;
    while (first < COLS * ROWS && square_[first].y < dusk * 128 - 3104) first++;  // no square reaches further than this
    for (int32_t n = first; n < COLS * ROWS && square_[n].y <= dusk * 128 + 3104; n++) {
      const Square& z = square_[n];
      const int32_t u = z.u + dusk * AY, v = z.v + dusk * AX, a0 = u * z.c + v * z.b, w0 = v * z.c - u * z.b;
      const float pa = (float)z.m - (float)a0 * z.ia, pw = (float)z.m - (float)w0 * z.iw;  // the stretch of the row that it may lie on
      const float from = pa - z.ra > pw - z.rw ? pa - z.ra : pw - z.rw, to = pa + z.ra < pw + z.rw ? pa + z.ra : pw + z.rw;
      if (to < from || to < 0.0f) continue;
      const int32_t x0 = most(0, (int32_t)from), x1 = to < (float)(W - 1) ? (int32_t)to + 1 : W - 1, l = z.l, h = z.h, da = z.da, dw = z.dw;
      int32_t a = a0 + da * (x0 - z.m), w = w0 + dw * (x0 - z.m);
      uint32_t light = (uint32_t)z.face + (uint32_t)(left + more * x0);
      for (int32_t x = x0; x <= x1; x++, a += da, w += dw, light += (uint32_t)more) {
        const int32_t d = l - mag(a >> 17), e = h - mag(w >> 17);
        const uint32_t c = tone_[((light + (uint32_t)mark_[(a >> 20) & 511]) >> 12) & 1023];  // what the light on it is
        if (least(d, e) >= 256) {
          row_[x] += c;
        } else if (least(d, e) > 0) {
          const uint32_t f = (uint32_t)(least(256, d) * least(256, e)) >> 8;  // how much of the LED it covers
          row_[x] += (((c & 1023) * f) >> 8) + ((((c >> 10) & 1023) * f >> 8) << 10) + (((c >> 20) * f >> 8) << 20);
        }
      }
    }
    for (int32_t x = 0; x < W; x++) {
      const uint32_t c = row_[x], r = c & 1023, g = (c >> 10) & 1023, b = c >> 20;
      PFCanvas::setPixel(x, y, (uint8_t)(r < 255 ? r : 255), (uint8_t)(g < 255 ? g : 255), (uint8_t)(b < 255 ? b : 255));
    }
  }
  PFCanvas::present();
}
}  // namespace Detent
