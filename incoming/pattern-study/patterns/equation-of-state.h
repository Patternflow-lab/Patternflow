// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Equation of State
// Author:  patternflow-lab
// Lineage: original, pattern round 754, sheet 756; the ideal gas law for the walls and the barometric formula for the light in a leaning room (both from memory)
// Twin:    incoming/pattern-study/patterns/equation-of-state.js (the JavaScript is the source of truth)
//
// The device's copy of Equation of State, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Every LED goes down the walls from the whole panel to the room it is in,
// one wall in two at each step, so a frame grows with how deep the rooms are
// cut, which is K2. How dense the light is there is a slope across the room and
// two look-ups. An LED a wall runs through is worked out once for each side.
//
// Only the knobs are floats, and libm is never called. The two lights take 8 KB,
// the logarithms, the sines and the other tables 9 KB, the rooms 6 KB, and nothing is allocated.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace EquationOfState {
const char* NAME = "Equation of State";
const char* const KNOB_LABELS[4] = {"Lean", "Rooms", "Push", "Tint"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, CUTS = 32, NODES = 64;
constexpr int32_t STOP[7] = {-20480, -9011, -3686, 0, 3277, 6963, 11878};  // how dense, as a natural log, 4096 to one
constexpr uint8_t LIGHT[5][42] = {  // the heavy light and the cold one, from next to nothing to its hottest
  {0, 0, 0, 0, 0, 0, 7, 3, 0, 30, 13, 2, 156, 82, 16, 255, 178, 72, 255, 248, 222, 0, 0, 0, 0, 4, 3, 0, 18, 13, 0, 50, 36, 0, 102, 70, 20, 176, 118, 150, 240, 190},
  {0, 0, 0, 0, 0, 0, 5, 3, 2, 22, 14, 10, 132, 96, 74, 244, 204, 164, 255, 250, 238, 0, 0, 0, 0, 0, 8, 0, 2, 36, 0, 10, 92, 0, 36, 172, 22, 88, 240, 120, 178, 255},
  {0, 0, 0, 0, 0, 0, 8, 0, 3, 30, 2, 12, 170, 18, 46, 255, 116, 92, 255, 240, 218, 0, 0, 0, 3, 0, 8, 14, 0, 34, 38, 2, 84, 70, 16, 150, 116, 66, 230, 192, 166, 255},
  {0, 0, 0, 0, 0, 0, 5, 4, 2, 22, 16, 9, 128, 98, 66, 244, 208, 156, 255, 250, 236, 0, 0, 0, 5, 0, 2, 24, 0, 8, 64, 0, 22, 132, 2, 44, 214, 24, 80, 255, 120, 150},
  {0, 0, 0, 1, 1, 1, 8, 8, 9, 26, 26, 28, 110, 110, 114, 210, 208, 204, 255, 252, 244, 0, 0, 0, 0, 0, 0, 4, 4, 5, 14, 14, 16, 40, 40, 44, 90, 90, 96, 170, 170, 178},
};
constexpr int32_t LOW_[4] = {-256, 0, -256, 0}, HIGH_[4] = {256, 1024, 256, 256}, MANY[5] = {1, 3, 7, 14, 24};

float leanK = 0.0f, roomsK = 2.0f, pushK = 0.0f, tintK = 0.06f;  // where the Lab opens them

struct Room {  // the panel, its two halves, their halves and so on. A wall and a room share a number until the wall is in
  int32_t x0, x1, y0, y1, vx0, vx1, vy0, vy1, heat, n, push, a, b, gx, gy, tx, ty, mx, my, left, right, over, under;
};
static Room room[NODES];
static uint32_t one_[1024], two_[1024], ms = 0, dice = 0;
static int32_t at[CUTS], go[CUTS], shut[CUTS], join_[CUTS], off[CUTS], off8[CUTS], d0[CUTS], dx[CUTS], way[CUTS], rank_[CUTS], leaf[CUTS];
static uint16_t grip[1025], warm[512], seed[NODES];
static int16_t sin_[1024], ln_[2049];
static int32_t k_[4], acc = 0, lit_ = -1, wait_ = 0, swap_ = 0, gone = 0, rooms = 0, hard = 0, top = 0;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most_(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t mag(int32_t a) { return a < 0 ? -a : a; }
static inline int32_t ease(int32_t v) { return (v * v * (768 - 2 * v)) >> 16; }
static inline int32_t turn(int32_t rate) { return (int32_t)((ms * (uint32_t)rate) >> 8); }  // 65536 is a turn. It comes round without a seam
static inline int32_t sine(int32_t a) { return sin_[(a >> 6) & 1023]; }  // 16384 is one
static inline int32_t draw16() { dice = dice * 1664525u + 1013904223u; return (int32_t)(dice >> 16); }
static inline int32_t deep(int32_t i) { return 31 - __builtin_clz((uint32_t)i); }

static void aim(int32_t i, int32_t w, int32_t h) {  // which way each wall runs, 1 for upright
  if (i >= CUTS) return;
  const int32_t up = w > h ? 1 : h > w ? 0 : (seed[i] >> 9) & 1;
  way[i] = up;
  aim(i * 2, up ? w >> 1 : w, up ? h : h >> 1), aim(i * 2 + 1, up ? w >> 1 : w, up ? h : h >> 1);
}

void setup() {
  for (int32_t i = 0; i <= 256; i++) { const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; sin_[i] = sin_[512 - i] = (int16_t)v, sin_[512 + i] = sin_[(1024 - i) & 1023] = (int16_t)-v; }
  for (int32_t i = 1, v = -2907267; i <= 2048; i++) {  // natural logs, sixteen to an LED, each a little more than the last
    if (i > 1) { const int32_t z = 2 * i - 1, a = 2097152 / z, b = a / z / z, c = b / z / z, e = c / z / z; v += a + b / 3 + c / 5 + e / 7; }
    ln_[i] = (int16_t)((v + 128) >> 8);
  }
  ln_[0] = ln_[1];
  grip[0] = 0;
  for (int32_t i = 1, v = 0, last = 0; i <= 1024; i++) {  // what a lean of i sixty-fourths takes off the middle of a room, so that it still holds the same
    int32_t q = 45056;  // Lambert's fraction for coth u less one over u, from the bottom up
    for (int32_t z = 41; z > 1; z -= 2) q = z * 1024 + i * i * 256 / q;
    const int32_t now = i * 1048576 / q;
    v += (last + now) >> 1, last = now, grip[i] = (uint16_t)((v + 512) >> 10);
  }
  for (int32_t i = 0, v = 65536, u = 65536; i < 256; i++) warm[256 + i] = (uint16_t)(v >> 8), warm[256 - i] = (uint16_t)(u >> 8), v += (v >> 6) + (v >> 13), u += (u >> 13) - (u >> 6);
  warm[0] = warm[1];
  for (int32_t i = 0; i < NODES; i++) seed[i] = (uint16_t)(esp_random() >> 16), room[i] = Room{};
  dice = (uint32_t)seed[0] * 65536u + seed[1];
  for (int32_t i = 0; i < CUTS; i++) go[i] = shut[i] = off[i] = off8[i] = 0;
  for (int32_t i = 1; i < CUTS; i++) {
    const int32_t dp = deep(i), base = 1 << dp;
    int32_t o = 0;
    for (int32_t z = 0; z < dp; z++) if (((i - base) >> z) & 1) o |= 1 << (dp - 1 - z);
    rank_[base + (o ^ (seed[2 + dp] & (base - 1)))] = i;  // which wall comes in when, spread over the panel
    at[i] = 524288, join_[i] = 256;
  }
  aim(1, W_, H_);
  ms = 0, acc = 0, lit_ = -1, wait_ = 1500, swap_ = 5200, gone = 0, first = true;
}

static void weigh() {  // what is behind each wall, from the smallest rooms up
  const int32_t s = least(3, k_[1] >> 8);
  top = MANY[s] * 256 + (MANY[s + 1] - MANY[s]) * (k_[1] - s * 256);
  hard = 190 + ((k_[2] * (k_[2] < 0 ? 150 : 330)) >> 8);
  for (int32_t i = NODES - 1; i > 0; i--) {
    Room& r = room[i];
    const int32_t z = seed[i], idle = ((sine(turn(900 + (z & 1023)) + z) + sine(turn(2100 + (z >> 6)) + z * 3)) * 74) >> 14;
    const int32_t own = warm[clip(256 + ((idle * hard) >> 8) + (r.heat >> 8), 0, 511)];
    r.n = 256, r.push = own;
    if (i < CUTS) {  // how far wall i is in, 256 for all the way
      const Room &p = room[i * 2], &q = room[i * 2 + 1];
      const int32_t f = shut[i] = ease(least(clip(top - (rank_[i] - 1) * 256, 0, 256), join_[i]));
      r.n += ((p.n + q.n - 256) * f) >> 8, r.push += ((p.push + q.push - own) * f) >> 8;
    }
  }
}
static void lay() {  // where the walls are, how fast they go, and the rooms between them
  Room& all = room[1];
  all.x0 = all.y0 = all.vx0 = all.vx1 = all.vy0 = all.vy1 = 0, all.x1 = W_ * 256, all.y1 = H_ * 256;
  rooms = 0;
  for (int32_t i = 1; i < NODES; i++) {
    if (i > 1 && !shut[i >> 1]) { if (i < CUTS) shut[i] = 0; continue; }
    if (i >= CUTS || !shut[i]) { leaf[rooms++] = i; continue; }
    if (i > 1) shut[i] = least(shut[i], shut[i >> 1]);
    const Room& r = room[i];
    Room &p = room[i * 2], &q = room[i * 2 + 1];
    const int32_t f = at[i] >> 8, v = go[i] >> 8;
    p.x0 = q.x0 = r.x0, p.x1 = q.x1 = r.x1, p.y0 = q.y0 = r.y0, p.y1 = q.y1 = r.y1;
    p.vx0 = q.vx0 = r.vx0, p.vx1 = q.vx1 = r.vx1, p.vy0 = q.vy0 = r.vy0, p.vy1 = q.vy1 = r.vy1;
    if (way[i]) {
      p.x1 = q.x0 = r.x0 + (((r.x1 - r.x0) * f) >> 12);
      p.vx1 = q.vx0 = r.vx0 + (((r.vx1 - r.vx0) * f + (r.x1 - r.x0) * v) >> 12);
    } else {
      p.y1 = q.y0 = r.y0 + (((r.y1 - r.y0) * f) >> 12);
      p.vy1 = q.vy0 = r.vy0 + (((r.vy1 - r.vy0) * f + (r.y1 - r.y0) * v) >> 12);
    }
  }
}
static void burst(int32_t much) {  // the room with the least space
  int32_t best = 0, low = 1 << 30;
  for (int32_t j = 0; j < rooms; j++) {
    const Room& r = room[leaf[j]];
    const int32_t v = ((r.x1 - r.x0) >> 4) * ((r.y1 - r.y0) >> 4);
    if (v < low && r.heat < 12000) low = v, best = leaf[j];
  }
  room[best].heat = least(60000, room[best].heat + much);
}
static void turned(int32_t i) {
  int32_t w = W_, h = H_;
  for (int32_t z = deep(i) - 1; z >= 0; z--) if (way[i >> (z + 1)]) w >>= 1; else h >>= 1;
  const int32_t up = 1 - way[i];
  way[i] = up, at[i] = 524288, go[i] = 0;
  aim(i * 2, up ? w >> 1 : w, up ? h : h >> 1), aim(i * 2 + 1, up ? w >> 1 : w, up ? h : h >> 1);
}
static void tip(int32_t d) {  // each room leans the way the whole panel does, a little behind, and its light piles up against a wall that comes in
  const int32_t k = k_[0], steep = 340 + ((k * (k < 0 ? 270 : 560)) >> 8), slant = 100 + ((k * (k < 0 ? 70 : 90)) >> 8);
  for (int32_t i = 1; i < NODES; i++) {
    if (i > 1 && !shut[i >> 1]) continue;
    Room& r = room[i];
    const int32_t w = most_(512, r.x1 - r.x0) >> 4, h = most_(512, r.y1 - r.y0) >> 4, cx = (r.x0 + r.x1) >> 1, cy = (r.y0 + r.y1) >> 1;
    const int32_t to = turn(1180) + ((cx * 300 + cy * 220) >> 8) + (int32_t)seed[60], much = 17000 + ((sine(((cy * 80 + cx * 50) >> 8) - turn(1010)) * 9000) >> 14);
    const int32_t gx = clip(((((sine(to + 16384) * much) >> 14) * steep) >> 13) - clip(r.vx0 + r.vx1, -12000, 12000) * 10 / w, -4000, 4000);  // 4096 is e times as much an LED further on
    const int32_t gy = clip(((((sine(to) * much) >> 14) * steep) >> 13) - clip(r.vy0 + r.vy1, -12000, 12000) * 10 / h, -4000, 4000);
    if (d < 0) r.tx = gx * 16, r.ty = gy * 16;
    else r.tx += (gx * 16 - r.tx) * d / (360 + d), r.ty += (gy * 16 - r.ty) * d / (360 + d);
  }
  for (int32_t i = NODES - 1; i > 0; i--) {  // how much room there is behind each side, so that a wall does not swing through the next one
    Room& r = room[i];
    if (i >= CUTS || !shut[i]) { r.left = r.right = r.x1 - r.x0, r.over = r.under = r.y1 - r.y0; continue; }
    const Room &p = room[i * 2], &q = room[i * 2 + 1];
    if (way[i]) r.left = p.left, r.right = q.right, r.over = least(p.over, q.over), r.under = least(p.under, q.under);
    else r.over = p.over, r.under = q.under, r.left = least(p.left, q.left), r.right = least(p.right, q.right);
  }
  for (int32_t i = 1; i < CUTS; i++) if (shut[i]) {  // the walls lean too, and swing when they are shoved
    const Room &r = room[i], &p = room[i * 2], &q = room[i * 2 + 1];
    const int32_t free_ = way[i] ? least(p.right, q.left) : least(p.under, q.over), len = way[i] ? r.y1 - r.y0 : r.x1 - r.x0;
    const int32_t most = free_ * 420 / most_(512, len), kick = clip(go[i] >> 13, -120, 120), z = seed[i];
    const int32_t to = clip(((sine(turn(1300 + (z >> 7)) + z * 5) + (z & 1 ? kick : -kick) * 64) * slant) >> 14, -most, most) * 256;
    if (d < 0) off8[i] = to; else off8[i] += (to - off8[i]) * d / (420 + d);
    off[i] = off8[i] >> 8;
  }
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&leanK, &roomsK, &pushK, &tintK};
  for (int i = 0; i < 4; i++) {
    const float lo = i == 0 || i == 2 ? -1.0f : 0.0f, hi = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    const int32_t w = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]), d = w - k_[i], s = d / 6;
    k_[i] = first ? w : k_[i] + (s ? s : d > 0 ? 1 : d < 0 ? -1 : 0);
  }
  if (first) { weigh(); for (int32_t i = 1; i < CUTS; i++) at[i] = (room[i * 2].push * 4096 / (room[i * 2].push + room[i * 2 + 1].push)) << 8; lay(), tip(-1); }
  first = false;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  int32_t d = acc / 1000;
  const int32_t whole = d, pull = d * 77 / 256 + 1;
  acc -= d * 1000;
  if (input.btnPressed[0]) burst(42000);
  if ((wait_ -= d) < 0) wait_ += 3400 + (draw16() >> 5), burst(9000 + 88 * hard);
  if ((swap_ -= d) < 0) {  // a wall is drawn out, and goes back in the other way round
    swap_ += 7000 + (draw16() >> 4);
    if (!gone) { const int32_t i = 2 + draw16() % 14; if (shut[i] == 256) gone = i; }
  }
  if (gone > 0) { if ((join_[gone] -= pull) <= 0) join_[gone] = 0, turned(gone), gone = -gone; }
  else if (gone < 0 && (join_[-gone] += pull) >= 256) join_[-gone] = 256, gone = 0;
  weigh();
  const int32_t fast = 460000 - 40 * top;  // a wall in a crowd is slower, so that slits do not run past like a strobe
  const int32_t near = 1240 - 2 * hard;    // how close a wall may come to the side of what it divides, so that no room takes the lot
  while (d > 0) {  // the walls, pushed from both sides
    const int32_t h = least(d, 16);
    d -= h, ms += (uint32_t)h;
    for (int32_t i = 1; i < NODES; i++) room[i].heat -= room[i].heat * h / 2400;
    for (int32_t i = 1; i < CUTS; i++) {
      const int32_t p = room[i * 2].push, to = clip(p * 4096 / (p + room[i * 2 + 1].push), near, 4096 - near) << 8;
      go[i] = clip(go[i] + ((to - at[i]) * 5 - go[i] * 5 / 2) * h / 1000, -fast, fast);
      at[i] = clip(at[i] + go[i] * h / 1000, 30000, 1018576);
    }
  }
  lay(), tip(whole);
}

static void light() {
  const int32_t l = least(3, k_[3] >> 6), f = clip((k_[3] * 4 - l * 256 - 96) * 4, 0, 256);
  int32_t ink[42];
  for (int32_t i = 0; i < 42; i++) ink[i] = (LIGHT[l][i] * (256 - f) + LIGHT[l + 1][i] * f) >> 8;
  for (int32_t i = 0, j = 0; i < 1024; i++) {
    const int32_t v = i * 32 - 20480;
    while (j < 5 && v > STOP[j + 1]) j++;
    const int32_t h = clip((v - STOP[j]) * 1024 / (STOP[j + 1] - STOP[j]), 0, 1024), o = j * 3;
    uint32_t a = 0, b = 0;
    for (int32_t z = 2; z >= 0; z--) a = (a << 10) | (uint32_t)((ink[o + z] * (1024 - h) + ink[o + 3 + z] * h) >> 10), b = (b << 10) | (uint32_t)((ink[21 + o + z] * (1024 - h) + ink[24 + o + z] * h) >> 10);
    one_[i] = a, two_[i] = b;
  }
}
static void fill() {  // how dense the light is in the middle of each room, and how it runs off
  const int32_t fair = 36909 - ln_[least(2048, room[1].n >> 4)];  // ln 8192 less ln of how many share it
  for (int32_t i = 1; i < NODES; i++) {
    if (i > 1 && !shut[i >> 1]) continue;
    Room& r = room[i];
    const int32_t w = most_(64, r.x1 - r.x0) >> 4, h = most_(64, r.y1 - r.y0) >> 4, cx = (r.x0 + r.x1) >> 1, cy = (r.y0 + r.y1) >> 1;
    int32_t gx = r.tx >> 4, gy = r.ty >> 4;
    const int32_t lean = (int32_t)grip[least(1024, (mag(gx) * w) >> 11)] + (int32_t)grip[least(1024, (mag(gy) * h) >> 11)];  // half a room times the slope, in sixty-fourths
    const int32_t size = ln_[least(2048, w)] + ln_[least(2048, h)];
    int32_t a = fair - size - lean + 20480, b = 20480 + (((size - fair) * 7) >> 4) - lean;  // the heavy light crowds the cold one out
    if (i > 1 && shut[i >> 1] < 256) {  // a wall that is still coming in parts nothing yet
      const Room& p = room[i >> 1];
      const int32_t f = shut[i >> 1], g = 256 - f, run = (p.gx * (cx - ((p.x0 + p.x1) >> 1)) + p.gy * (cy - ((p.y0 + p.y1) >> 1))) >> 8;
      a = (a * f + (p.a + run) * g) >> 8, b = (b * f + (p.b - run) * g) >> 8;
      gx = (gx * f + p.gx * g) >> 8, gy = (gy * f + p.gy * g) >> 8;
    }
    r.a = a, r.b = b, r.gx = gx, r.gy = gy, r.mx = cx - 128, r.my = cy - 128;
  }
}
static uint32_t ink(int32_t i, int32_t x, int32_t y) {  // the light at one LED, from the whole panel down to the room it is in
  while (i < CUTS && shut[i]) {
    const int32_t d = d0[i] + dx[i] * x;
    if (d <= -128) i *= 2;
    else if (d >= 128) i = i * 2 + 1;
    else {  // the wall runs through it, so it gets some of both
      const uint32_t a = ink(i * 2, x, y), b = ink(i * 2 + 1, x, y), f = (uint32_t)(d + 128), g = 256 - f;
      return ((((a & 0xff00ffu) * g + (b & 0xff00ffu) * f) >> 8) & 0xff00ffu) | ((((a & 0xff00u) * g + (b & 0xff00u) * f) >> 8) & 0xff00u);
    }
  }
  const Room& r = room[i];
  const int32_t run = ((x * 256 - r.mx) * r.gx + (y * 256 - r.my) * r.gy) >> 8;
  const int32_t p = r.a + run, q = r.b - run - (p > 19000 ? (p - 19000) * 2 : 0);  // where the heavy light lies thick the cold one is not
  const uint32_t c = one_[clip(p >> 5, 0, 1023)] + two_[clip(q >> 5, 0, 1023)], R = c & 1023, G = (c >> 10) & 1023, B = c >> 20;
  return ((R > 255 ? 255 : R) << 16) | ((G > 255 ? 255 : G) << 8) | (B > 255 ? 255 : B);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (k_[3] != lit_) lit_ = k_[3], light();
  fill();
  for (int32_t i = 1; i < CUTS; i++) if (shut[i]) {  // how far LED 0, 0 is past each wall, and what a step across adds
    if (way[i]) d0[i] = 128 - room[i * 2].x1 + ((room[i].my * off[i]) >> 8), dx[i] = 256;
    else d0[i] = 128 - room[i * 2].y1 + ((room[i].mx * off[i]) >> 8), dx[i] = -off[i];
  }
  for (int32_t y = 0; y < H_; y++) {
    for (int32_t x = 0; x < W_; x++) { const uint32_t c = ink(1, x, y); PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c); }
    for (int32_t i = 1; i < CUTS; i++) if (shut[i]) d0[i] += way[i] ? -off[i] : 256;
  }
  PFCanvas::present();
}
}  // namespace EquationOfState
