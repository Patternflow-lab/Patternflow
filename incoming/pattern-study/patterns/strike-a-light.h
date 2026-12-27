// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Strike a Light
// Author:  patternflow-lab
// Lineage: Osher and Sethian's level sets, 1988, the way a computer follows a flame front, with paper that burns faster along its grain. Pattern round 731
// Twin:    incoming/pattern-study/patterns/strike-a-light.js (the JavaScript is the source of truth)
//
// The device's copy of Strike a Light, in the form Pattern Lab's C++
// export writes: one namespace with NAME, KNOB_LABELS, setup(), update() and
// draw(). Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Thirty times a second each sheet that is alight, three at most, goes
// over its 32 by 64 cells once. A cell that has burnt is one add. One that has
// not looks at the four round it and takes seven multiplies at most. A match
// measures every cell from where it is held, one square root bit by bit, and
// no two are struck in one tick. A frame takes the LEDs two at a time, the two
// that lie between the same four cells. Where those four are one flat sheet
// there is nothing to work out. Near an edge it is a few small multiplies and
// one blend for each edge that passes. Nothing is a float but the knobs,
// nothing calls libm, and nothing is allocated after setup(). PFMem gives
// 13 KB for the sheets and 4 KB for the grain of the paper, and the statics
// are under 3 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace StrikeALight {
const char* NAME = "Strike a Light";
const char* const KNOB_LABELS[4] = {"Climb", "Holes", "Ragged", "Colour"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 33333, GW = 34, GH = 66, CELLS = GW * GH;  // a tick is in microseconds, 30 a second; a cell is two LEDs square, with a rim of one cell round the panel
constexpr int32_t DEEP = 3, FAR_ = -30000, DONE = 7168, GONE = 3584, KINDS = 6, MOST = 24;  // sheets alight at once; paper no fire is near; as burnt as is worth counting; far enough past the edge to be clear of it
constexpr int16_t PILE[3][KINDS][6] = {  // three piles of six sheets. The first is lighter at the foot, the next at the top, and so on by turns: hue, 256 to a sixth of the wheel, then how strong and how bright, at the top of the panel and at the bottom
  {{1000, 235, 44, 950, 235, 125}, {900, 200, 240, 1005, 232, 86}, {860, 238, 40, 800, 238, 110}, {1085, 185, 235, 1035, 235, 84}, {1130, 235, 44, 1160, 228, 112}, {805, 212, 220, 905, 236, 84}},
  {{900, 238, 40, 850, 235, 125}, {835, 195, 240, 930, 232, 92}, {830, 240, 38, 775, 238, 108}, {900, 190, 245, 985, 230, 100}, {1000, 235, 42, 960, 228, 130}, {765, 200, 225, 850, 236, 84}},
  {{790, 238, 34, 735, 236, 98}, {655, 190, 225, 745, 234, 80}, {850, 235, 40, 800, 232, 118}, {735, 190, 235, 810, 232, 92}, {700, 238, 30, 650, 235, 88}, {800, 185, 240, 870, 230, 96}},
};
constexpr int32_t SPAN[8] = {300, 256, 210, 182, 163, 149, 138, 128};  // how far the fire goes in a sheet with so many holes, so that every sheet lasts as long
struct Edge { int32_t d; uint32_t c; int32_t creep, run; };
constexpr int32_t EDGES = 13;
constexpr Edge EDGE[EDGES] = {  // the edge of a sheet, from the paper to what lies under it: 256ths of an LED, a colour, and how much of it while the fire creeps and while it runs
  {-2048, 0x801008, 0, 0}, {-1100, 0x801008, 0, 0}, {-430, 0xa01808, 0, 16}, {-290, 0xb81c08, 100, 180}, {-120, 0xd83018, 200, 250}, {60, 0xf86818, 250, 256}, {260, 0xffb850, 230, 256},
  {520, 0xfff0c0, 120, 256}, {800, 0xffa040, 90, 250}, {1080, 0xff9850, 70, 150}, {1320, 0xffc8a0, 40, 80}, {1600, 0xffd8c0, 16, 34}, {1980, 0xffd8c0, 0, 0},
};

float climbK = 0.0f, holesK = 2.0f, raggedK = 0.0f, paperK = 0.06f;  // where the Lab opens them

// One sheet that is alight. b says how far past each cell the edge of the fire is, 256ths of an LED: under 0 it is still paper.
struct Sheet {
  int16_t* b;
  int32_t age, leap, off, n, burnt, low, heat, pace;
  int8_t px[MOST], py[MOST];
};
static Sheet sheets[DEEP];
static Sheet* L_[DEEP];  // from the top of the pile down
static int16_t* cells = nullptr;
static uint8_t* N_ = nullptr;
static uint32_t tint[96];
static int16_t creep[96], run_[96];
static int16_t much[DEEP][96];
static int32_t k_[4], want[4];
static int32_t acc = 0, live = 0, kind = 0, rest = 0;
static uint32_t seed = 0, count_ = 0;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
static inline int32_t ramp(int32_t a, int32_t b, int32_t v, int32_t from, int32_t over) { return mix(a, b, ((v - from) * 256) / over); }
static inline uint32_t blend(uint32_t a, uint32_t b, int32_t t) {  // red and blue in one multiply; it rounds the way mix does
  const uint32_t u = (uint32_t)t, o = 256u - u;
  return ((((a & 0xff00ffu) * o + (b & 0xff00ffu) * u) >> 8) & 0xff00ffu) | ((((a & 0xff00u) * o + (b & 0xff00u) * u) >> 8) & 0xff00u);
}
static uint32_t hash(uint32_t n) {
  uint32_t h = (n * 374761393u) ^ 0x5bd1e995u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return h ^ (h >> 16);
}
static int32_t root(int32_t v) {
  int32_t r = 0;
  for (int32_t b = 1024; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return r;
}
static uint32_t hsv(int32_t h, int32_t s, int32_t v) {
  h = (h + 1536) % 1536;
  const int32_t f = h & 255, lo = v - ((v * s) >> 8), up = lo + (((v - lo) * f) >> 8), dn = v - (((v - lo) * f) >> 8), c = h >> 8;
  const int32_t r = c == 0 || c == 5 ? v : c == 1 ? dn : c == 4 ? up : lo, g = c == 1 || c == 2 ? v : c == 0 ? up : c == 3 ? dn : lo, b = c == 3 || c == 4 ? v : c == 2 ? up : c == 5 ? dn : lo;
  return ((uint32_t)r << 16) | ((uint32_t)g << 8) | (uint32_t)b;
}
// The grain of the paper, how fast each spot burns: a tile 64 by 64 that joins up with itself.
static int32_t knot(int32_t x, int32_t y, int32_t c, int32_t s) { return (int32_t)(hash((uint32_t)(((y / c) & (64 / c - 1)) * 64 + ((x / c) & (64 / c - 1)) + s)) & 255u); }
static int32_t ease(int32_t t, int32_t c) { return (t * t * (3 * c - 2 * t) * 256) / (c * c * c); }
static void grain() {
  static const int32_t much_[3] = {110, 90, 56};
  for (int32_t y = 0; y < 64; y++) for (int32_t x = 0; x < 64; x++) {
    int32_t sum = 0;
    for (int32_t o = 0; o < 3; o++) {
      const int32_t c = 16 >> o, s = 1000 + o * 8000, fx = ease(x % c, c), fy = ease(y % c, c);
      sum += much_[o] * mix(mix(knot(x, y, c, s), knot(x + c, y, c, s), fx), mix(knot(x, y + c, c, s), knot(x + c, y + c, c, s), fx), fy);
    }
    N_[y * 64 + x] = (uint8_t)clip(((((sum >> 8) - 128) * 7) >> 2) + 128, 0, 255);
  }
}

static void edges() {  // the edge of a sheet, a quarter of an LED to a place, from 8 LEDs before it to 16 past
  for (int32_t j = 0, e = 0; j < 96; j++) {
    const int32_t d = j * 64 - 2048;
    while (e < EDGES - 2 && d >= EDGE[e + 1].d) e++;
    const Edge &p = EDGE[e], &q = EDGE[e + 1];
    const int32_t u = imin(256, ((d - p.d) * 256) / (q.d - p.d));
    tint[j] = blend(p.c, q.c, u), creep[j] = (int16_t)mix(p.creep, q.creep, u), run_[j] = (int16_t)mix(p.run, q.run, u);
  }
}
static void lay() {  // the next sheet down
  Sheet& l = *L_[live++];
  for (int32_t c = 0; c < CELLS; c++) l.b[c] = FAR_;
  l.age = 0, l.leap = 0, l.n = 0, l.burnt = 0, l.low = FAR_, l.heat = 0, l.pace = 0, l.off = (int32_t)(hash(seed + count_++) & 4095u);
}
// A match held to sheet i, at the best of 24 places. By itself the fire starts well inside a hole in the sheet above and away from its own other holes. A tap finds the paper that is farthest from any fire.
static void light(int32_t i, bool tap) {
  Sheet& l = *L_[i];
  const int16_t* over = i ? L_[i - 1]->b : nullptr;
  const int32_t climb = k_[0];
  int32_t best = -0x7fffffff, bx = 0, by = 0;
  for (int32_t c = 0; c < 24; c++) {
    const uint32_t h = hash(seed + count_++);
    const int32_t x = 3 + (int32_t)(h % 28u);
    int32_t y = kind || i ? 5 + (int32_t)((h >> 8) % 56u) : 20 + (int32_t)((h >> 8) % 26u), d = over ? imin(1800, over[y * GW + x]) : 0;
    if (tap) d -= l.b[y * GW + x];
    else {
      y = climb > 0 ? mix(y, 64 - (y >> 4), climb) : mix(y, 1 + (y >> 4), -climb);
      int32_t near_ = 4000;
      for (int32_t j = 0; j < l.n; j++) near_ = imin(near_, (x - l.px[j]) * (x - l.px[j]) + (y - l.py[j]) * (y - l.py[j]));
      d = (over ? imin(1800, over[y * GW + x]) : 0) + near_ * 4;
    }
    if (d > best) best = d, bx = x, by = y;
  }
  const int32_t wide = tap ? 256 : 256 - ((abs(climb) * 150) >> 8);  // a match at the edge of the sheet lights a length of it
  if (l.n < MOST) l.px[l.n] = (int8_t)bx, l.py[l.n++] = (int8_t)by;
  int16_t* b = l.b;
  for (int32_t y = 0, c = 0; y < GH; y++) for (int32_t x = 0; x < GW; x++, c++) {  // the paper round a hole falls away like a cone, which is what the edge runs down
    const int32_t dx = ((x - bx) * wide) >> 8, v = 256 - root((dx * dx + (y - by) * (y - by)) * 1024) * 16;
    if (v > b[c]) b[c] = (int16_t)v;
  }
}
static void burn(Sheet& l, int32_t climb, int32_t rag, int32_t holes) {
  static int16_t row[GW];
  int16_t* b = l.b;
  const int32_t w = abs(climb), fast = 270 + ((w * 330) >> 8), slow = 242 - ((w * 212) >> 8), U = climb < 0 ? slow : fast, D = climb < 0 ? fast : slow;
  const int32_t amp = rag < 0 ? mix(92, 0, -rag) : mix(92, 150, rag), a = l.age++;
  int32_t v = a < 10 ? 400 : a < 20 ? ramp(400, 64, a, 10, 10) : a < 40 ? 64 : a < 72 ? ramp(64, 216, a, 40, 32) : 216;  // it punches through, creeps for the rest of a second, then runs, 256ths of an LED a tick
  const bool blow = a < 20 || l.leap;  // both of those go the same way on every side, and a sheet that has been alight for four seconds gives way everywhere at once
  const int32_t old = clip(a - 130, 0, 200);
  if (l.leap) v = imax(v, l.leap * 20), l.leap--;
  else if (a < 10 || a >= 40) v = imin(400, (v * SPAN[holes - 1]) >> 8);
  l.pace = v, l.heat += ((imin(256, 90 + v) - l.heat) * 74) >> 8;
  int32_t burnt = 0, low = 32767;
  for (int32_t x = 0; x < GW; x++) row[x] = b[GW + x];
  for (int32_t y = 1; y < GH - 1; y++) {
    int32_t c = y * GW + 1, left = b[c];
    const uint8_t* ny = N_ + (((y + (l.off >> 6)) & 63) << 6);
    for (int32_t x = 1; x < GW - 1; x++, c++) {
      const int32_t was = b[c], up = row[x];
      int32_t now = was;
      if (was > 0) burnt++, now = imin(DONE, was + v);
      else {
        const int32_t right = x < GW - 2 ? b[c + 1] : was, down = y < GH - 2 ? b[c + GW] : was;  // the four round it as they were before this tick
        const int32_t gx = imax(imax(left, right) - was, 0), gy = imax(imax(((down - was) * U) >> 8, ((up - was) * D) >> 8), 0);
        const int32_t f = imax(28, 128 + ((((int32_t)ny[(x + l.off) & 63] - 128) * amp) >> 7));
        if (blow) now = was + ((v * f) >> 7);
        else if (gx || gy) {  // how steep the way to the fire is
          const int32_t hi = imax(gx, gy), lo = imin(gx, gy), g = imin(4000, imax(hi, (hi * 7 + lo * 4) >> 3));
          now = was + imin(imax(imax(left, right), imax(up, down)) - was, ((g * v * f) >> 16) + 1) + old;
        }
      }
      left = was, row[x] = (int16_t)was, b[c] = (int16_t)now;
      if (now < low) low = now;
    }
  }
  l.burnt = burnt, l.low = low;
  for (int32_t x = 1; x < GW - 1; x++) b[x] = b[GW + x], b[(GH - 1) * GW + x] = b[(GH - 2) * GW + x];  // the rim is as the cell beside it
  for (int32_t c = 0; c < CELLS; c += GW) b[c] = b[c + 1], b[c + GW - 1] = b[c + GW - 2];
}
static void step() {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 2; k_[i] += e ? e : (d > 0 ? 1 : 0); }
  rest -= rest > 0 ? 1 : 0;
  if (!live) lay();
  for (int32_t i = 0; i < live; i++) burn(*L_[i], k_[0], k_[2], (k_[1] + 128) >> 8);
  const Sheet& l = *L_[live - 1];
  if (l.n < (k_[1] + 128) >> 8 && l.age < 50 && (l.age & 1)) light(live - 1, false);  // one match after another, and more of them at once when the knob goes up
  if (live < DEEP && l.burnt > 1400 && l.age > 66) lay();
  if (live > 1 && L_[0]->low > GONE) {
    Sheet* t = L_[0];
    for (int32_t i = 1; i < DEEP; i++) L_[i - 1] = L_[i];
    L_[DEEP - 1] = t, live--, kind = (kind + 1) % KINDS;
  }
}

void setup() {
  if (!cells) cells = (int16_t*)PFMem::alloc(CELLS * DEEP * sizeof(int16_t));
  if (!N_) N_ = (uint8_t*)PFMem::alloc(4096);
  if (!cells || !N_) return;
  grain(), edges();
  for (int32_t i = 0; i < DEEP; i++) sheets[i].b = cells + i * CELLS, L_[i] = &sheets[i];
  first = true, acc = 0, live = 0, kind = 0, rest = 0, count_ = 0;
}

void update(float dt, const InputFrame& input) {
  if (!cells || !N_) return;
  static float* const knob[4] = {&climbK, &holesK, &raggedK, &paperK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {1.0f, 8.0f}, {-1.0f, 1.0f}, {0.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), PFMath::ifloor(lo * 256.0f), PFMath::ifloor(hi * 256.0f));
  }
  if (first) {
    first = false;
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    seed = esp_random();
  }
  if (input.btnPressed[0] && !rest && live) {  // a third of a second goes by before it takes another
    int32_t i = 0;
    while (i < live - 1 && L_[i]->burnt > 1400) i++;
    light(i, true), L_[i]->leap = 20, rest = 10;
  }
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

void draw() {
  if (!cells || !N_) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t t = imin(511, k_[3] * 2), set = t >> 8, f = t & 255, fray = k_[2] < 0 ? mix(3, 0, -k_[2]) : mix(3, 5, k_[2]);
  uint32_t top[DEEP + 1], foot[DEEP + 1], paper[DEEP + 1];
  int32_t lead[DEEP];
  int8_t from[GW];
  for (int32_t i = 0; i <= live; i++) {
    const int16_t *p = PILE[set][(kind + i) % KINDS], *q = PILE[set + 1][(kind + i) % KINDS];
    top[i] = hsv(mix(p[0], q[0], f), mix(p[1], q[1], f), mix(p[2], q[2], f)), foot[i] = hsv(mix(p[3], q[3], f), mix(p[4], q[4], f), mix(p[5], q[5], f));
  }
  for (int32_t i = 0; i < live; i++) {
    lead[i] = (L_[i]->pace * (acc >> 5)) >> 10;  // how far the fire has gone since the last tick
    for (int32_t j = 0; j < 96; j++) much[i][j] = (int16_t)mix(creep[j], run_[j], L_[i]->heat);
  }
  for (int32_t y = 0; y < H_; y++) {
    for (int32_t i = 0; i <= live; i++) paper[i] = blend(top[i], foot[i], y * 2);
    const int32_t cy = ((y + 1) >> 1) * GW, wy = y & 1 ? 3 : 1;  // the row of cells over this row of LEDs, and how much of it, quarters
    if (y & 1 || !y) for (int32_t q = 0; q < GW - 1; q++) {  // between four cells there is often nothing but one flat sheet, and that is all these LEDs need to know
      const auto whole = [&](int32_t j) { const int16_t* p = L_[j]->b + cy + q; const int32_t t = -1100 - lead[j]; return p[0] < t && p[1] < t && p[GW] < t && p[GW + 1] < t; };
      const auto clear = [&](int32_t j) { const int16_t* p = L_[j]->b + cy + q; return p[0] >= 2048 && p[1] >= 2048 && p[GW] >= 2048 && p[GW + 1] >= 2048; };
      int32_t i = 0;
      while (i < live && clear(i)) i++;
      from[q] = (int8_t)(i == live || whole(i) ? -1 - i : i + 1 == live || whole(i + 1) ? i + DEEP : i);  // DEEP more where one edge and no other passes
    }
    const uint8_t* fibre = N_ + ((y * 3) & 63) * 64;
    for (int32_t q = 0; q < GW - 1; q++) {  // the two LEDs between one cell and the next, and only one of them at either side of the panel
      const int32_t begin = from[q], x = q * 2 - 1;
      uint32_t v[2];
      if (begin < 0) v[0] = v[1] = paper[-1 - begin];
      else {
        const int32_t jag[2] = {((int32_t)fibre[(x * 3) & 63] - 128) * fray, ((int32_t)fibre[(x * 3 + 3) & 63] - 128) * fray};  // the fibres
        if (begin >= DEEP) {
          const int32_t i = begin - DEEP;
          const int16_t* b = L_[i]->b + cy + q;
          const int32_t l = b[0] * wy + b[GW] * (4 - wy), r = b[1] * wy + b[GW + 1] * (4 - wy);
          int32_t d[2] = {((l * 3 + r) >> 4) + lead[i], ((l + r * 3) >> 4) + lead[i]};  // how far past the edge
          for (int32_t s = 0; s < 2; s++) {
            if (d[s] > -1100 && d[s] < 1100) d[s] += jag[s];
            const int32_t t = clip((d[s] + 2048) >> 6, 0, 95), u = much[i][t];
            v[s] = d[s] < 0 ? paper[i] : paper[i + 1];
            if (u) v[s] = blend(v[s], tint[t], u);
          }
        } else {
          int32_t d[2][DEEP];
          for (int32_t i = begin; i < live; i++) {
            const int16_t* b = L_[i]->b + cy + q;
            const int32_t l = b[0] * wy + b[GW] * (4 - wy), r = b[1] * wy + b[GW + 1] * (4 - wy);
            d[0][i] = ((l * 3 + r) >> 4) + lead[i], d[1][i] = ((l + r * 3) >> 4) + lead[i];
          }
          for (int32_t s = 0; s < 2; s++) {
            int32_t i = begin;
            for (; i < live; i++) {  // down through the holes to the first sheet that is still there
              if (d[s][i] > -1100 && d[s][i] < 1100) d[s][i] += jag[s];
              if (d[s][i] < 0) break;
            }
            v[s] = paper[i];
            for (int32_t j = i < live ? i : live - 1; j >= begin; j--) {  // and back up, with the edge of every sheet on the way
              const int32_t t = clip((d[s][j] + 2048) >> 6, 0, 95), u = much[j][t];
              if (u) v[s] = blend(v[s], tint[t], u);
            }
          }
        }
      }
      if (q) PFCanvas::setPixel(x, y, (uint8_t)(v[0] >> 16), (uint8_t)(v[0] >> 8), (uint8_t)v[0]);
      if (q < GW - 2) PFCanvas::setPixel(x + 1, y, (uint8_t)(v[1] >> 16), (uint8_t)(v[1] >> 8), (uint8_t)v[1]);
    }
  }
  PFCanvas::present();
}
}  // namespace StrikeALight
