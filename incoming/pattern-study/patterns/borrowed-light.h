// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Borrowed Light
// Author:  patternflow-lab
// Lineage: original, pattern round 717; two lights as two gases in a closed window: neither is made or lost, one is heavy when the other is buoyant, and a bar across the window lets a little of them through
// Twin:    incoming/pattern-study/patterns/borrowed-light.js (the JavaScript is the source of truth)
//
// The device's copy of Borrowed Light, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The window is 22 by 52 cells of two LEDs. A tick, 60 a second, works
// out for each of the two lights how much of it crosses every side of every
// cell, five multiplies a side, and moves it; the sides of one row at a time
// are kept, not the whole window's. Once a frame each side is measured against
// the bars, up to three, and a cell gets five sines for its grain and a
// look-up for its colour. An LED is three look-ups for its distance to the
// edge of its pane, one for the fall of light there, one for its brightness and
// two colours mixed. The first frame runs 300 ticks. Nothing here is a float
// but the knobs, and nothing is allocated after setup().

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
const char* const KNOB_LABELS[4] = {"Bar", "Panes", "Part", "Glass"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667;  // microseconds, 60 ticks a second
constexpr int32_t CW = 22, CH = 52, X0 = 10, Y0 = 12, ST = CW + 1, CELLS = ST * (CH + 1), ONE = 262144;  // the window in cells of two LEDs, where it hangs, a row of the grid, how much of each light a cell holds when it is spread evenly
constexpr uint32_t WARM[7] = {0x000000, 0x1e1510, 0x4c3322, 0x9c6a42, 0xdc9e68, 0xf0bc8c, 0xf8dab8};  // what a level of the one light looks like
constexpr uint32_t COOL[7] = {0x000000, 0x06181a, 0x123c40, 0x24686a, 0x4c9a94, 0x88c0b8, 0xc0dcd2};  // and of the other
constexpr uint32_t BOTH[7] = {0x000000, 0x1c1024, 0x3e2844, 0x7a506e, 0xb08498, 0xd0aeb6, 0xe8d0d0};  // and where there is as much of the one as of the other
constexpr int32_t VEIL = 17;  // how uneven the light is, 256ths for each of six waves
constexpr uint32_t GO[6] = {2210000, 1370000, 1890000, 1130000, 990000, 830000};  // the slow angles

float barK = 0.0f, panesK = 2.0f, partK = 0.0f, glassK = 0.06f;  // where the Lab opens them

struct Gas {
  int32_t *h, *fx, *fy;  // the light in each cell, and what is on its way over the cell's left and upper side
};
static Gas warm, cool;
static uint32_t *HOT = nullptr, *COLD = nullptr, *ROSE = nullptr;
static int32_t side_, lit[CELLS], row_[ST], tint[ST], k_[4], want[4], bar_[3], dim_[3], nx, ny, reach, ajar, kick, ax, ay, glass_, acc;
static int16_t SIN[1025], TONE[1024], FALL[1024], POW[321], SX[528], SB[1024], DB[1024], hue[CELLS], rough[W_], RIB[W_];
static uint16_t PART[1024];
static uint8_t px[CELLS], py[CELLS], LX[W_], LF[W_];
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
    TONE[i] = (int16_t)imin(1023, (i * 1560) / (i + 410));  // how bright a cell with so much light looks: twice the light is less than twice as bright
    PART[i] = (uint16_t)imin(65535, 1048576 / (i * 16 + 8));  // one over a light
    const int32_t t = clip(PFMath::ifloor((330 - i) * 4.096f), 0, 1024), u = 1024 - i;  // and how the light falls off across an edge, by 256ths of the way out raised to the power of the shape
    FALL[i] = (int16_t)((((((t * t) >> 10) * (3072 - 2 * t)) >> 10) * 7 + ((((u * u) >> 10) * u) >> 10)) >> 3);
  }
  first = true, ajar = kick = ax = ay = acc = 0, glass_ = 9999, nx = 0, ny = 16384;
}

static void place() {  // where the bars lie, and how much each lets through
  static const int32_t OWN[4] = {385, 220, 150, 280};
  const int32_t a = k_[0] < 0 ? (k_[0] * 16384) >> 8 : (k_[0] * 9400) >> 8;  // a full turn is 65536
  nx = -sin14(a), ny = sin14(a + 16384);
  const int32_t wide = iabs(nx) * 22 + iabs(ny) * 52, slant = ((iabs(nx) >> 4) * (iabs(ny) >> 4)) >> 10;  // half the window along the way across the bars, Q14 LEDs
  const int32_t half = ((wide >> 6) * (1024 - ((slant * 3) >> 2))) >> 10;                                 // 256ths of an LED, short of the corners
  reach = wide >> 6;
  int32_t own[4], sum = 0, at = 0, bars = 0;
  for (int32_t i = 0; i < 4; i++) {
    const int32_t w = (OWN[i] * clip(k_[1] - i * 256, 0, 256)) >> 8;
    own[i] = w + ((w * sin14(turn(4, 16) + i * 23000)) >> 17), sum += own[i];
  }
  for (int32_t j = 0; j < 3; j++) {
    at += own[j], bar_[j] = (2 * half * at) / sum - half, dim_[j] = clip(k_[1] - (j + 1) * 256, 0, 256);
    if (dim_[j]) bars = j + 1;
  }
  for (int32_t y = 0, i = 0; y <= CH; y++)
    for (int32_t x = 0; x <= CW; x++, i++) {
      const int32_t s0 = ((x * 2 - 22) * nx + (y * 2 - 52) * ny) >> 6, sx = s0 + (ny >> 6), sy = s0 + (nx >> 6);  // the middle of the side this cell shares with the one before it
      int32_t bx = 256, by = 256;
      for (int32_t j = 0; j < bars; j++) {
        const int32_t ex = iabs(sx - bar_[j]), ey = iabs(sy - bar_[j]);
        if (ex >= 1280 && ey >= 1280) continue;  // five LEDs off a bar the way is clear
        const int32_t w = clip(320 - (ex >> 2), 0, 256), v = clip(320 - (ey >> 2), 0, 256), shut = (dim_[j] * (256 - ajar)) >> 8;
        bx = imin(bx, 256 - ((w * shut) >> 8)), by = imin(by, 256 - ((v * shut) >> 8));
      }
      px[i] = (uint8_t)(x > 0 && x < CW && y < CH ? 40 + ((bx * 210) >> 8) : 0), py[i] = (uint8_t)(y > 0 && y < CH && x < CW ? 40 + ((by * 210) >> 8) : 0);
    }
}

static inline int32_t cross(int32_t a, int32_t b, int32_t pull, int32_t open, int32_t& f) {  // over one side: what is on its way already, the push of the fuller cell, and the pull
  f = ((f + (((a - b) * 122) >> 10) + ((((a + b) >> 5) * pull) >> 10)) * open) >> 8;
  return f + ((((a - b) >> 5) * open) >> 8);
}
static void flow(const Gas& g, int32_t across, int32_t along, int32_t way) {  // one light moves a tick
  const int32_t gx = (across * nx - along * ny) >> 14, gy = (across * ny + along * nx) >> 14;
  int32_t side[ST] = {0}, over[ST] = {0};  // what crosses the left and the upper sides of the row above
  for (int32_t y = 0, i = 0; y <= CH; y++, i += ST) {
    int32_t *const h = g.h + i, *const fx = g.fx + i, *const fy = g.fy + i;
    const uint8_t *const ox = px + i, *const oy = py + i;
    if (y)
      for (int32_t x = 0; x < CW; x++) {
        const int32_t down = y < CH ? cross(h[x - ST], h[x], gy, oy[x], fy[x]) : 0;
        h[x - ST] += side[x] - side[x + 1] + over[x] - down, over[x] = down;
      }
    if (y < CH)
      for (int32_t x = 1; x < CW; x++) side[x] = cross(h[x - 1], h[x], gx, ox[x], fx[x]);
  }
  ax = (ax + gx * way) & 65535, ay = (ay + gy * way) & 65535;  // how far they have been carried
}
static int32_t wave(int32_t p, int32_t q) {  // how a light is pulled, Q14
  const int32_t v = ((sin14(p) * 3 + sin14(q) * 2) * 3) >> 9;
  return mix(v, clip(v * 6, -420, 420), imax(0, k_[2]));
}
static void step() {
  for (int32_t i = 0; i < 4; i++) {
    const int32_t d = want[i] - k_[i], e = d >> 3;
    k_[i] += e ? e : d > 0 ? 1 : 0;
  }
  for (int32_t i = 0; i < 6; i++) ph[i] += GO[i];
  ajar -= (ajar >> 5) + (ajar > 0 ? 1 : 0), kick -= kick >> 5;
  const int32_t p = turn(0, 16), q = turn(1, 16), thick = 3 + (iabs(nx) >> 12), away = kick >> 4, along = imax(0, -k_[2]);
  const int32_t u = wave(p, q), a = mix(u, (u * 5) >> 3, along), b = mix(-wave(p - 6000, q + 5000), a, along);
  flow(warm, a + away, ((sin14(turn(2, 16)) >> 4) * thick) >> 6, 1);
  flow(cool, b - away, ((sin14(turn(3, 16)) >> 4) * thick) >> 6, -1);
}

void update(float dt, const InputFrame& input) {
  if (!ROSE) return;
  static float* const knob[4] = {&barK, &panesK, &partK, &glassK};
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
      for (int32_t x = 0; x < CW; x++, i++) less += (x * 2 - 21) * nx + (y * 2 - 51) * ny > 0 ? warm.h[i] >> 10 : -(warm.h[i] >> 10);
    ajar = 256, kick = less > 0 ? -4000 : 4000;
  }
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  if (acc >= TICK) place();
  while (acc >= TICK) acc -= TICK, step();
}

static void glass() {
  glass_ = k_[3];
  const int32_t clear = imax(0, -glass_), ribs = glass_ > 0 ? (glass_ * glass_) >> 8 : 0;
  for (int32_t i = 0; i <= 320; i++) {  // how far out a spot is, 256ths of the way to the edge raised to a power: the higher, the squarer
    const int32_t r2 = (i * i) >> 6, r4 = imin(4096, (r2 * r2) >> 10), r8 = imin(4096, (r4 * r4) >> 10), r12 = imin(4096, (r8 * r4) >> 10), r24 = imin(4096, (r12 * r12) >> 10);  // Q10
    POW[i] = (int16_t)imin(1023, mix(r12, r24, clear) >> 2);
  }
  for (int32_t x = 0; x < W_; x++) {  // a rib is a lens: it shows what lies either side of it squeezed together, and is darker where it meets the next
    const int32_t e = clip((x - X0) * 8 + 4, 0, 351), l = e - ((e * 4 / 235 * 235) >> 2) - 29, at = clip(e + ((l * ribs * 13) >> 9) - 8, 0, 335);
    LX[x] = (uint8_t)(at >> 4), LF[x] = (uint8_t)((at & 15) << 4), RIB[x] = (int16_t)((l * l * ribs * 84) >> 16);
  }
}
static void panes() {  // how far out a spot is, along the bars and across them, by eighths of an LED from the middle
  const int32_t side = imin(256, iabs(ny) >> 5);  // along a bar the window's own edge counts
  if (glass_ != k_[3] || side_ != side) {
    glass(), side_ = side;
    for (int32_t i = 0; i < 528; i++) SX[i] = (int16_t)((POW[imin(320, iabs(i - 264) * 32 / 22)] * side) >> 8);
  }
  int32_t lo = 0, hi = -32768, mid = 0, half = 1, inv = 0;
  for (int32_t i = 0; i < 1024; i++) {
    const int32_t d = (i - 512) * 32;
    if (d >= hi) {  // into the next pane
      lo = -reach, hi = 32767;
      int32_t to = reach;
      for (int32_t j = 0; j < 3 && dim_[j]; j++) {
        if (bar_[j] <= d) lo = imax(lo, mix(-reach, bar_[j] + 500, dim_[j]));
        else hi = imin(hi, bar_[j]), to = imin(to, mix(reach, bar_[j] - 500, dim_[j]));
      }
      mid = (lo + to) >> 1, half = imax(256, (to - lo) >> 1), inv = 16777216 / half;
    }
    const int32_t off = iabs(d - mid), r = off >= half + (half >> 2) ? 320 : (off * inv) >> 16;
    SB[i] = POW[r], DB[i] = (int16_t)((r * r) >> 8);
  }
}

void draw() {
  if (!ROSE) return;
  panes();
  const int32_t veil = VEIL - ((imax(0, -k_[3]) * VEIL * 5) >> 12), wash = 330 + k_[2] + imax(0, k_[2]), full = 264 + ((imin(0, k_[2]) * 80) >> 8);  // how uneven it is, how far the colours keep apart, and how much of it shows
  const int32_t side = imin(256, iabs(nx) >> 5), w0 = turn(5, 16), w1 = turn(3, 15), w2 = turn(4, 14), w3 = turn(2, 15);
  for (int32_t x = 0; x < W_; x++) rough[x] = (int16_t)((sin14(x * 900 + w0) + sin14(x * 1700 - w1)) >> 13);
  for (int32_t y = 0, i = 0; y < CH; y++, i++) {  // the light is a little uneven, like smoke, and the unevenness goes where the light goes
    const int32_t by = sin14(y * 2300 - ay + w3), cy = y * 5900 - ay * 2;
    int32_t at = 512 * 4096 - 42 * nx + (y * 4 - 102) * ny;
    for (int32_t x = 0; x < CW; x++, i++, at += 4 * nx) {
      const int32_t p = sin14(x * 2100 + y * 2300 - ax - ay + by + w2), q = sin14(cy - x * 1700 + sin14(x * 1900 + y * 700 - ax + w2) * 2 - w3), r = sin14(x * 5100 + y * 7300 - ax * 2 - ay * 2 + by * 2 - w2);
      const int32_t a = imax(0, warm.h[i]) >> 8, b = imax(0, cool.h[i]) >> 8;
      lit[i] = (((a + b) * (256 + (((p * 2 + q * 3 + r) * veil) >> 14))) >> 9) * (full - ((DB[clip(at >> 12, 0, 1023)] * 100) >> 8));
      hue[i] = (int16_t)clip(128 + ((((int32_t)((uint32_t)a * PART[imin(1023, (a + b) >> 4)] >> 12) - 128) * wash) >> 8) + (((q * 2 - p * 2 + r) * 10) >> 14), 0, 256);
    }
  }

  PFCanvas::setFrame(FRAME_W, FRAME_H);
  for (int32_t y = 0; y < H_; y++) {
    const int32_t cy = clip(y - Y0, 0, CH * 2 - 1);  // two rows of cells, three parts to one
    const int32_t r0 = imax((cy - 1) >> 1, 0) * ST, r1 = imin((cy + 1) >> 1, CH - 1) * ST, most = cy & 1 ? r0 : r1, less = cy & 1 ? r1 : r0;
    for (int32_t x = 0; x < CW; x++) row_[x] = (lit[most + x] * 3 + lit[less + x]) >> 2, tint[x] = hue[most + x] * 3 + hue[less + x] - 512;
    row_[CW] = row_[CW - 1], tint[CW] = tint[CW - 1];
    const int16_t* const across = SX + 12 + ((sin14(y * 800 + w1) + sin14(y * 1300 - w0)) >> 13);
    const int32_t sy = (POW[imin(320, iabs(y * 2 - 127) * 128 / 52)] * side) >> 8;
    int32_t at = 512 * 4096 - 63 * nx + (y * 2 - 127) * ny;
    for (int32_t x = 0; x < W_; x++, at += 2 * nx) {
      const int32_t out = imax(RIB[x], across[x * 8] + sy + SB[clip((at >> 12) + rough[x], 0, 1023)]);
      if (out >= 330) continue;  // under what the panel shows, however much light there is
      const int32_t c0 = LX[x], q = row_[c0] + (((row_[c0 + 1] - row_[c0]) * LF[x]) >> 8);
      const int32_t v = (TONE[clip(q >> 10, 0, 1023)] * FALL[out]) >> 10;
      if (v < 60) continue;
      const int32_t t = tint[c0] + (((tint[c0 + 1] - tint[c0]) * LF[x]) >> 8), c = (int32_t)(t < 0 ? COLD : HOT)[v], d = (int32_t)ROSE[v], u = iabs(t) >> 1;  // rose where they meet
      PFCanvas::setPixel(x, y, (uint8_t)mix(d >> 16, c >> 16, u), (uint8_t)mix((d >> 8) & 255, (c >> 8) & 255, u), (uint8_t)mix(d & 255, c & 255, u));
    }
  }
  PFCanvas::present();
}
}  // namespace BorrowedLight
