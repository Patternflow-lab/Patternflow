// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Borrowed Light
// Author:  patternflow-lab
// Lineage: original, pattern round 717; two lights as two gases in a closed box: neither is made or lost, one is heavy when the other is buoyant, and a narrow gap lets a little of them from pane to pane
// Twin:    incoming/pattern-study/patterns/borrowed-light.js (the JavaScript is the source of truth)
//
// The device's copy of Borrowed Light, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The light is 22 by 52 cells of two LEDs. A tick, 60 a second, works
// out for each of the two lights how much of it crosses every side of every
// cell, five multiplies a side, and moves it; the sides of one row at a time
// are kept, not the whole grid's. How far a bar shuts a side is worked out
// once a column and once a row. Once a frame a cell gets five sines for its
// grain and a look-up for its colour, and a row of LEDs the place and the
// width of the pane there. An LED inside it is a look-up for the edge
// and one for each upright bar, and two colours mixed. The first frame runs
// 300 ticks. Nothing here is a float but the knobs, and nothing is allocated
// after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace BorrowedLight {
const char* NAME = "Borrowed Light";
const char* const KNOB_LABELS[4] = {"Bars", "Panes", "Part", "Weight"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667;  // microseconds, 60 ticks a second
constexpr int32_t CW = 22, CH = 52, Y0 = 12, ST = CW + 1, CELLS = ST * (CH + 1), ONE = 262144;  // the light in cells of two LEDs, the row it starts at, a row of the grid, how much of each light a cell holds when it is spread evenly
constexpr uint32_t WARM[7] = {0x000000, 0x1c1512, 0x463426, 0x8e6a4c, 0xcc9c76, 0xe4ba98, 0xf2d8be};  // what a level of the one light looks like
constexpr uint32_t COOL[7] = {0x000000, 0x061216, 0x0f2830, 0x1f4651, 0x386874, 0x5c8a96, 0x90b2ba};  // and of the other
constexpr uint32_t BOTH[7] = {0x000000, 0x1c1315, 0x402a2c, 0x825856, 0xbc8c82, 0xdab2a4, 0xecd4c6};  // and where there is as much of the one as of the other
constexpr int32_t SOFT = 32, INV = 131072 / SOFT;  // how wide every edge is, eighths of an LED, and one over it
constexpr int32_t BODY = 5760, CORNER = 32, STRIDE = 11534336 / BODY;  // half the width of a pane, 256ths of an LED; how round its corners are, eighths; cells to the LED
constexpr int32_t VEIL = 17;  // how uneven the light is, 256ths for each of six waves
constexpr uint32_t GO[6] = {2210000, 1370000, 1890000, 1130000, 990000, 830000};  // the slow angles

float barsK = 0.0f, panesK = 2.0f, partK = 0.0f, weightK = 0.06f;  // where the Lab opens them

struct Gas {
  int32_t *h, *fx, *fy;  // the light in each cell, and what is on its way over the cell's left and upper side
};
static Gas warm, cool;
static uint32_t *HOT = nullptr, *COLD = nullptr, *ROSE = nullptr;
static int32_t row_[ST], tint[ST], k_[4], want[4], rows[3], cols[3], rowDim[3], colDim[3], wx, wy, open, ajar, kick, ax, ay, acc;
static int16_t SIN[1025], ROUND[1025], sx[ST], sy[CH + 1], TONE[1024], EDGE[1024], lit[CELLS], hue[CELLS];
static uint16_t PART[1024];
static uint8_t px[ST], py[CH + 1];
static uint32_t ph[6];
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }  // t in 256ths
static inline int32_t sin14(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t near14(int32_t a) { return SIN[(a >> 6) & 1023]; }  // the same to the nearest entry
static inline int32_t turn(int32_t i, int32_t by) { return (int32_t)(ph[i] >> by); }
static uint32_t hash(uint32_t n) {
  uint32_t h = (n * 374761393u) ^ 0x5bd1e995u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return h ^ (h >> 16);
}
static uint32_t* ramp(const uint32_t* S) {
  uint32_t* C = (uint32_t*)PFMem::alloc(1024 * sizeof(uint32_t));
  for (int32_t i = 0; C && i < 1024; i++) {
    const int32_t n = (i * 6) >> 10, f = i * 6 - n * 1024;
    for (int32_t b = 16; b >= 0; b -= 8) {
      const int32_t p = (S[n] >> b) & 255, q = (S[n + 1] >> b) & 255;
      C[i] = (C[i] << 8) | (uint32_t)(p + (((q - p) * f) >> 10));
    }
  }
  return C;
}

void setup() {
  if (!ROSE) {
    int32_t** const grid[6] = {&warm.h, &warm.fx, &warm.fy, &cool.h, &cool.fx, &cool.fy};
    for (int32_t i = 0; i < 6; i++) {
      *grid[i] = (int32_t*)PFMem::alloc(CELLS * sizeof(int32_t));
      if (!*grid[i]) return;
    }
    HOT = ramp(WARM), COLD = ramp(COOL);
    if (HOT && COLD) ROSE = ramp(BOTH);
  }
  for (int32_t i = 0; i <= 512; i++) {  // Bhaskara's rational sine
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q, SIN[i + 512] = (int16_t)-q;
  }
  for (int32_t i = 0; i < 1024; i++) {
    TONE[i] = (int16_t)imin(1023, (i * 1050) / (i + 200));  // how bright a cell with so much light looks: twice the light is less than twice as bright
    PART[i] = (uint16_t)imin(65535, 1048576 / (i * 16 + 8));  // one over a light
    EDGE[i] = (int16_t)((((i * i) >> 10) * (3072 - 2 * i)) >> 10);  // how the light falls off across an edge
  }
  for (int32_t i = 0, r = 0; i <= 1024; i++) {
    while ((r + 1) * (r + 1) <= 1048576 - (1024 - i) * (1024 - i)) r++;
    ROUND[i] = (int16_t)(2048 - 2 * r);  // how much of a row a round corner takes, by how far in the row is
  }
  first = true, open = ajar = kick = ax = ay = acc = 0, wx = 0, wy = 256;
}

static int32_t way(int32_t at, int32_t half, const int32_t* bars, const int32_t* dim) {  // through the side of a cell that many LEDs from the middle
  int32_t w = 256;
  for (int32_t j = 0; j < 3; j++) w = imin(w, 256 - ((clip(320 - (iabs(at * 256 - ((bars[j] * half) >> 2)) >> 2), 0, 256) * dim[j]) >> 8));
  return 16 + ((w * 234) >> 8);
}
static void place() {  // where the bars lie, and how much each lets through
  static const int32_t OWN[4] = {385, 220, 300, 250};
  const int32_t up = imax(0, -k_[0]), shut = 256 - ajar, level = 256 - up, post = imax(0, k_[0]);
  wx = up + ((level * post) >> 9), wy = level;  // the way from pane to pane
  int32_t own[4], sum = 0, at = 0;
  for (int32_t i = 0; i < 4; i++) {
    const int32_t w = (OWN[i] * clip(k_[1] - i * 256, 0, 256)) >> 8;
    own[i] = w + ((w * 3 * sin14(turn(4, 16) + i * 23000)) >> 17), sum += own[i];
  }
  for (int32_t j = 0; j < 3; j++) {
    at += own[j];
    const int32_t g = 2048 * at / sum - 1024, f = g + ((k_[3] * (1024 - ((g * g) >> 10)) * 3) >> 11), d = clip(k_[1] - (j + 1) * 256, 0, 256);  // 1024ths of the way from the middle to the edge
    rows[j] = f, rowDim[j] = (((d * level) >> 8) * shut) >> 8;
    cols[j] = mix(-130, f, up), colDim[j] = ((j ? (d * up) >> 8 : mix(post, d, up)) * shut) >> 8;
  }
  const int32_t q = imax(wx, -k_[2]);  // how much of the way is sideways: light spreads four times as fast across its way as along it, and so the line where the two meet stays a line
  for (int32_t x = 1; x < CW; x++) px[x] = (uint8_t)way(x * 2 - CW, CW, cols, colDim), sx[x] = (int16_t)((px[x] * (1024 - q * 3)) >> 8);
  for (int32_t y = 1; y < CH; y++) py[y] = (uint8_t)way(y * 2 - CH, CH, rows, rowDim), sy[y] = (int16_t)((py[y] * (256 + q * 3)) >> 8);
}

static inline int32_t cross(int32_t a, int32_t b, int32_t pull, int32_t open, int32_t spread, int32_t& f) {  // over one side: what is on its way already, the push of the fuller cell, and the pull, but never more than a cell has to give
  const int32_t d = a - b;
  f = clip(((f + (d >> 3) + ((((a + b) >> 5) * pull) >> 10)) * open) >> 8, (b >> 5) - (b >> 2), (a >> 2) - (a >> 5));
  return f + (((d >> 5) * spread) >> 8);
}
static void flow(const Gas& g, int32_t across, int32_t along, int32_t aside, int32_t way) {  // one light moves a tick
  const int32_t gx = ((across * wx * 2 + along * wy) >> 8) + aside, gy = (across * wy + along * wx) >> 8;
  int32_t side[ST] = {0}, over[ST] = {0};  // what crosses the left and the upper sides of the row above
  for (int32_t y = 0, i = 0; y <= CH; y++, i += ST) {
    int32_t *const h = g.h + i, *const fx = g.fx + i, *const fy = g.fy + i;
    if (y)
      for (int32_t x = 0; x < CW; x++) {
        const int32_t down = y < CH ? cross(h[x - ST], h[x], gy, py[y], sy[y], fy[x]) : 0;
        h[x - ST] += side[x] - side[x + 1] + over[x] - down, over[x] = down;
      }
    if (y < CH)
      for (int32_t x = 1; x < CW; x++) side[x] = cross(h[x - 1], h[x], gx, px[x], sx[x], fx[x]);
  }
  ax = (ax + gx * way) & 65535, ay = (ay + gy * way) & 65535;  // how far they have been carried
}
static int32_t wave(int32_t p, int32_t q) {  // how a light is pulled, Q14
  const int32_t v = ((sin14(p) * 3 + sin14(q) * 2) * 3) >> 9;
  return mix(v, clip(v * 6, -240, 240), 30 + ((imax(0, k_[2]) * 226) >> 8));
}
static void step() {
  for (int32_t i = 0; i < 4; i++) {
    const int32_t d = want[i] - k_[i], e = d >> 3;
    k_[i] += e ? e : d > 0 ? 1 : 0;
  }
  for (int32_t i = 0; i < 6; i++) ph[i] += GO[i];
  open -= (open >> 6) + (open > 0 ? 1 : 0), ajar += (open - ajar) >> 2, kick -= kick >> 5;
  const int32_t p = turn(0, 16), q = turn(1, 16), away = kick >> 4, aside = imax(0, -k_[2]);
  const int32_t u = wave(p, q), v = -wave(p - 6000, q + 5000), a = mix(u, u >> 2, aside), b = mix(v, v >> 2, aside);
  flow(warm, a + away, sin14(turn(2, 16)) >> 8, (u * aside) >> 7, 1);
  flow(cool, b - away, sin14(turn(3, 16)) >> 8, (v * aside) >> 7, -1);
}

void update(float dt, const InputFrame& input) {
  if (!ROSE) return;
  static float* const knob[4] = {&barsK, &panesK, &partK, &weightK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {1.0f, 4.0f}, {-1.0f, 1.0f}, {-1.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), i == 1 ? 256 : -256, i == 1 ? 1024 : 256);
  }
  if (first) {
    first = false;
    const uint32_t seed = esp_random();
    for (uint32_t i = 0; i < 6; i++) ph[i] = hash(seed + i);
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    for (int32_t i = 0; i < CELLS; i++) {
      warm.h[i] = cool.h[i] = i % ST < CW && i < ST * CH ? ONE : 0;
      warm.fx[i] = warm.fy[i] = cool.fx[i] = cool.fy[i] = 0;
    }
    place();
    for (int32_t i = 0; i < 300; i++) step();
  }
  if (input.btnPressed[0]) {  // each to the side that has less of it
    int32_t less = 0;
    for (int32_t y = 0, i = 0; y < CH; y++, i++)
      for (int32_t x = 0; x < CW; x++, i++) less += (x * 2 - 21) * wx + (y * 2 - 51) * wy > 0 ? warm.h[i] >> 10 : -(warm.h[i] >> 10);
    open = 256, kick = less > 0 ? -7000 : 7000;
  }
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  if (acc >= TICK) place();
  while (acc >= TICK) acc -= TICK, step();
}

static inline int32_t edge(int32_t d) { return EDGE[clip(512 + ((d * INV) >> 8), 0, 1023)]; }  // the light so many eighths of an LED inside an edge

void draw() {
  if (!ROSE) return;
  const int32_t wash = 330 + imax(0, k_[2]) * 2, grain = 9 - (imax(wx, -k_[2]) >> 5), more = (k_[3] * 110) >> 8, full = 270;  // how far the colours keep apart, how uneven the line between them is, how much more of it is the sun's, and how much of the light shows
  const int32_t w0 = turn(5, 16), w1 = turn(3, 15), w2 = turn(4, 14), w3 = turn(2, 15);
  for (int32_t y = 0, i = 0; y < CH; y++, i++) {  // the light is a little uneven, as in smoke, and the unevenness goes where the light goes
    const int32_t by = sin14(y * 2300 - ay + w3), cy = y * 5900 - ay * 2, far = full - y;
    for (int32_t x = 0; x < CW; x++, i++) {
      const int32_t p = near14(x * 2100 + y * 2300 - ax - ay + by + w2), q = near14(cy - x * 1700 + near14(x * 1900 + y * 700 - ax + w2) * 2 - w3), r = near14(x * 5100 + y * 7300 - ax * 2 - ay * 2 + by * 2 - w2);
      const int32_t a = imax(0, warm.h[i]) >> 8, b = imax(0, cool.h[i]) >> 8;
      lit[i] = TONE[clip(((((a + b) * (256 + (((p * 2 + q * 3 + r) * VEIL) >> 14))) >> 9) * far) >> 10, 0, 1023)];
      hue[i] = (int16_t)clip(128 + ((((int32_t)((uint32_t)a * PART[imin(1023, (a + b) >> 4)] >> 12) - 128) * wash) >> 8) + (((q * 2 - p * 2 + r) * grain) >> 14) + more, 0, 256);
    }
  }

  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t slide = (sin14(turn(5, 16)) * 3 + sin14(turn(3, 16))) >> 7;  // how far the panes have drifted apart to the sides, 256ths of an LED
  int32_t post[3], much[3], posts = 0;  // the upright bars there are
  for (int32_t j = 0; j < 3; j++)
    if (colDim[j]) post[posts] = (cols[j] * BODY) >> 10, much[posts++] = colDim[j];
  const int32_t thin = 22 - ((imax(0, k_[1] - 512) * 12) >> 9);  // the more bars the thinner
  for (int32_t y = 0; y < H_; y++) {
    const int32_t v = y - Y0;
    int32_t up = v * 8 + 4, down = 828 - v * 8, side = 256, ey = edge(imin(up, down));  // how far it is to the ends of the pane this row is in, and which way that one drifts
    for (int32_t j = 0; j < 3; j++)
      if (rowDim[j]) {
        const int32_t d = (v * 256 - 13184 - rows[j] * 13) >> 5, far = iabs(d) - thin, end = far + 256 - rowDim[j];
        ey = imin(ey, 1024 - (((1024 - edge(far)) * rowDim[j]) >> 8));
        if (d < 0) down = imin(down, end); else up = imin(up, end);
        side = (side * (256 - ((rowDim[j] * clip(16 + (d >> 1), 0, 32)) >> 4))) >> 8;
      }
    if (ey < 60) continue;  // under what the panel shows, however much light there is
    const int32_t cy = clip(v, 0, CH * 2 - 1);  // two rows of cells, three parts to one
    const int32_t r0 = imax((cy - 1) >> 1, 0) * ST, r1 = imin((cy + 1) >> 1, CH - 1) * ST, most = cy & 1 ? r0 : r1, less = cy & 1 ? r1 : r0;
    for (int32_t x = 0; x < CW; x++) row_[x] = ((lit[most + x] * 3 + lit[less + x]) * ey) >> 10, tint[x] = hue[most + x] * 3 + hue[less + x] - 512;
    row_[CW] = row_[CW - 1], tint[CW] = tint[CW - 1];
    const int32_t cut = ROUND[clip(imin(up, down) * (1024 / CORNER), 0, 1024)], half = BODY - cut, mid = 8064 + ((slide * side) >> 8);
    const int32_t wl = (sin14(y * 800 + w1) + sin14(y * 1300 - w0)) >> 13, wr = (sin14(y * 700 - w1) + sin14(y * 1400 + w0)) >> 13;
    const int32_t past = half + (SOFT + 8) * 32, x0 = imax(0, (mid - past) >> 8), x1 = imin(W_, ((mid + past) >> 8) + 2);  // the light ends well inside these
    for (int32_t x = x0, u = x0 * 256 - mid, in = (u + BODY) * STRIDE; x < x1; x++, u += 256, in += 256 * STRIDE) {
      int32_t ex = edge(((half - iabs(u)) >> 5) + (u < 0 ? wl : wr));
      if (ex < 60) continue;
      for (int32_t j = 0; j < posts; j++) ex = imin(ex, 1024 - (((1024 - edge(((iabs(u - post[j]) - cut) >> 5) - thin + 4)) * much[j]) >> 8));
      const int32_t at = clip((in >> 16) - 8, 0, 335), c0 = at >> 4, f = at & 15, l = row_[c0] + (((row_[c0 + 1] - row_[c0]) * f) >> 4);
      const int32_t n = (l * ex) >> 12;
      if (n < 60) continue;
      const int32_t t = tint[c0] + (((tint[c0 + 1] - tint[c0]) * f) >> 4), w = t < 0 ? imin(256, -t) : t >> 1;
      const uint32_t c = (t < 0 ? COLD : HOT)[n], m = ROSE[n], rb = (m & 0xff00ff) * (256 - w) + (c & 0xff00ff) * w, g = ((m >> 8) & 255) * (256 - w) + ((c >> 8) & 255) * w;  // rose where they meet; red and blue in one go
      PFCanvas::setPixel(x, y, (uint8_t)(rb >> 24), (uint8_t)(g >> 8), (uint8_t)(rb >> 8));
    }
  }
  PFCanvas::present();
}
}  // namespace BorrowedLight
