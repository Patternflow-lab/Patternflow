// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Eigentone
// Author:  patternflow-lab
// Lineage: original, pattern round 791, sheet 793. Rayleigh worked out how a
//          box of air sounds in The Theory of Sound (1877-78): a wall can not
//          be moved, so the pressure is greatest there, and the pitches go by
//          one over the length of the sides. Builders of studios call such a
//          pitch an eigentone. From memory
// Twin:    incoming/pattern-study/patterns/eigentone.js (the JavaScript is the source of truth)
//
// The device's copy of Eigentone, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A room asks its six knocks once a frame. Those, its rows and its columns
// are where all the divisions are. An LED then takes one multiplication for the
// pressure, one for how far it is from the silent line, and three tables. No
// picture is kept. The tables come to 10 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Eigentone {
const char* NAME = "Eigentone";
const char* const KNOB_LABELS[4] = {"Fill", "Waves", "Lie", "Walls"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H, HITS = 6, MOST = 40;  // the panel, how many knocks are still heard, and the most rooms
constexpr int32_t FACE = 150;   // light on the loudest part of a face at the opening, 256 to all of it
constexpr int32_t PITCH = 400;  // how fast a room one LED wide would swing, 65536 to a turn and 1024 to a second
constexpr int32_t LOW_[4] = {-256, 0, -256, -256}, HIGH_[4] = {256, 1024, 256, 256};  // the ends of the four knobs, 256 to one
constexpr float FROM_[4] = {-1.0f, 0.0f, -1.0f, -1.0f}, TO_[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // and as the knobs have them
constexpr uint8_t INK[2][5][3] = {{{0, 0, 0}, {120, 30, 0}, {255, 100, 0}, {255, 190, 90}, {255, 248, 225}}, {{0, 0, 0}, {44, 56, 72}, {130, 160, 190}, {214, 236, 250}, {255, 255, 255}}};  // pressing and drawing, from silent to loud

float fillK = 0.0f, wavesK = 2.0f, lieK = 0.0f, wallsK = 0.06f;  // where the Lab opens them

struct Hit { int32_t x, y, age, reach, hard; };
struct Room { int32_t x, y, w, h; };

static int16_t wave_[1025], two_[256], tone_[1025], line_[128], faint_[65];
static uint32_t ink_[2][513];
static int32_t cx_[W], k_[4], rooms_, left_, next_, since_, part_, toned_, area_;
static uint32_t seed_, count_;
static Hit hit_[HITS];
static Room room_[MOST];

static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t size(int32_t v) { return v < 0 ? -v : v; }
static inline uint32_t mix(uint32_t h, uint32_t v) {
  h = (h ^ v) * 2654435761u, h ^= h >> 15, h *= 1274126177u;
  return h ^ (h >> 13);
}
static inline int32_t root(int32_t v) {  // v is never more than 1073741824
  int32_t r = 0;
  for (int32_t b = 32768; b; b >>= 1) if ((uint32_t)(r + b) * (uint32_t)(r + b) <= (uint32_t)v) r += b;
  return r;
}
static inline int32_t power(int32_t v) {  // two to the power of v, which is 256 to one, and what comes out 16384 to one
  const int32_t e = v >> 8;
  return e >= 0 ? (int32_t)two_[v & 255] << e : e > -15 ? two_[v & 255] >> -e : 0;
}
static inline int32_t sine(int32_t a) {
  a &= 65535;
  const int32_t i = a >> 6;
  return wave_[i] + (((wave_[i + 1] - wave_[i]) * (a & 63)) >> 6);
}

static void knock(bool all) {
  for (int32_t i = HITS - 1; i; i--) hit_[i] = hit_[i - 1];
  const uint32_t a = mix(seed_, 1000u + count_), b = mix(a, 7u);
  const int32_t cx = (int32_t)(a & 7u), cy = (int32_t)((a >> 6) & 15u), wait = (int32_t)(b & 2047u);
  Hit& q = hit_[0];
  count_++, q.x = all ? (a & 32u ? cx : -cx) & 63 : (int32_t)(a & 63u), q.y = all ? (a & 64u ? cy : -cy) & 127 : (int32_t)((a >> 6) & 127u);
  q.age = 0, q.reach = all ? 400 : 26 + (int32_t)((a >> 13) & 31u), q.hard = all ? 256 : 200 + (int32_t)((a >> 18) & 63u);
  next_ = 1024 + wait - (wait >> 4);
}
static void move() {  // other walls, and a knock that is heard in every room
  for (Hit& q : hit_) q.hard = 0;
  seed_ = mix(seed_, 77u), left_ = 3 + (int32_t)((seed_ & 255u) % 3u), since_ = 0, count_ = 0;
  knock(true);
}

void setup() {
  k_[0] = 0, k_[1] = 512, k_[2] = 0, k_[3] = 15;
  part_ = 0, toned_ = 999, rooms_ = 0;
  for (Hit& q : hit_) q = {0, 0, 0, 1, 0};
  seed_ = esp_random();
  for (int32_t i = 0; i <= 1024; i++) {
    const int32_t z = 64 * (i & 256 ? 256 - (i & 255) : i & 255), zz = (z * z) >> 14, h = (z * (25736 - ((zz * (10558 - ((zz * 1206) >> 14))) >> 14))) >> 14;
    wave_[i] = (int16_t)(i & 512 ? -h : h);  // a sine, 16384 to one
  }
  for (int32_t i = 0; i < 256; i++) {  // two to the power of i in 256, 16384 to one
    const int32_t x = i << 6;
    two_[i] = (int16_t)(16384 + ((x * (11356 + ((x * (3936 + ((x * (909 + ((x * 183) >> 14))) >> 14))) >> 14))) >> 14));
  }
  for (int32_t side = 0; side < 2; side++) for (int32_t i = 0; i <= 512; i++) {
    const int32_t j = least(3, i >> 7);
    ink_[side][i] = 0;
    for (int32_t z = 0; z < 3; z++) ink_[side][i] |= (uint32_t)(INK[side][j][z] + (((INK[side][j + 1][z] - INK[side][j][z]) * (i - j * 128)) >> 7)) << (8 * z);
  }
  for (int32_t i = 0; i < 128; i++) line_[i] = (int16_t)(i < 13 ? 512 : power(-(((i - 13) * 246) >> 4)) >> 5);  // sixteen to an LED: how bright it is beside a silent line
  for (int32_t i = 0; i <= 64; i++) {  // light for a room that has nearly died away, 16384 to one
    const int32_t a = root(i << 22), b = root(a << 14), c = root(b << 14);
    faint_[i] = (int16_t)(((b * c) >> 14) * least(12, most(0, i - 2)) / 12);
  }
  move();
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&fillK, &wavesK, &lieK, &wallsK};
  for (int i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], FROM_[i], TO_[i], (TO_[i] - FROM_[i]) / 48.0f);
    k_[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
  }
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000) * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second
  part_ -= t * 15625, since_ += t, next_ -= t;
  for (Hit& q : hit_) q.age = least(20000, q.age + t);
  if (input.btnPressed[3] && since_ > 410) move();  // pressed again sooner it does nothing, so it can not be made to flash
  else if (next_ < 0) {
    if (left_ > 0) left_--, knock(false);
    else move();
  }
}

static void wall(int32_t x, int32_t y, int32_t w, int32_t h, uint32_t id) {  // cuts a room in two, and those again, until they are small enough
  const uint32_t q = mix(seed_, id);
  const int32_t a = (int32_t)(q & 255u), b = (int32_t)((q >> 8) & 255u), c = (int32_t)(q >> 24), lie = k_[2];
  const int32_t flat = (520 * lie - (a - 128) * 512) >> 8;
  const bool across = flat <= 256 && (flat < -256 || w << 14 > h * power(flat));  // it is cut across its longer side, unless the knob and its own lot say otherwise
  const int32_t side = across ? w : h;
  if (id >= 128 || side < 20 || w * h * (70 + ((b * b * 460) >> 16)) * 64 < area_) {
    if (rooms_ < MOST) room_[rooms_++] = {x, y, w, h};
    return;
  }
  const int32_t off = 556 + ((655 * c) >> 8);  // how far from the middle, 4096 to a side
  const int32_t cut = clip((side * (2048 + ((q >> 16) & 1u ? off : -off)) + 2048) >> 12, 10, side - 10);
  if (across) wall(x, y, cut, h, id * 2), wall(x + cut, y, w - cut, h, id * 2 + 1);
  else wall(x, y, w, cut, id * 2), wall(x, y + cut, w, h - cut, id * 2 + 1);
}

static inline int32_t rings(int32_t p) { return (sine(16384 + p) * power(-((p * 103) >> 16))) >> 14; }  // how far round it is, and how much has died away

void draw() {
  const int32_t waves = k_[1] < 512 ? k_[1] >> 1 : 256 + (((k_[1] - 512) * 3) >> 2), thread = (least(256, 256 - k_[0]) * least(256, waves * 2)) >> 8;
  if (toned_ != k_[0]) {
    toned_ = k_[0];
    const int32_t deep = (FACE * least(256, 256 + k_[0])) >> 8, full = most(0, k_[0]);
    for (int32_t i = 0; i <= 1024; i++) {  // how much light for how loud, 512 for all of it
      const int32_t l = (i * deep) >> 9;
      tone_[i] = (int16_t)(l + (((((root(i << 8) * 7) >> 3) - l) * full) >> 8));
    }
  }
  const int32_t lean = (k_[2] * 190) >> 8;  // how much more is heard of the pitch across a room than of the one along it
  const int32_t v4 = k_[3], much = v4 < 0 ? 660 + ((v4 * 660) >> 8) : 660 + ((v4 * 340) >> 8);
  rooms_ = 0, area_ = power(3478 - much);
  wall(0, 0, W, H, 1);
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  for (int32_t n = 0; n < rooms_; n++) {
    const int32_t x = room_[n].x, y = room_[n].y, w = room_[n].w, h = room_[n].h;
    const int32_t both = ((w * h) << 8) / root((w * w + h * h) << 8);  // sixteen times the length that goes with the third pitch
    const int32_t mx = least(waves, (w << 8) / 11), my = least(waves, (h << 8) / 11);  // half waves in it one way and the other. No two silent lines are nearer than eleven LEDs
    int32_t A = 0, B = 0, C = 0, alive = 0;
    for (const Hit& q : hit_) {
      const int32_t dx = most(0, size(2 * (q.x - x) - w) - w), dy = most(0, size(2 * (q.y - y) - h) - h), far = (dx * dx + dy * dy) * 92 / (q.reach * q.reach);
      if (!q.hard || far > 1500) continue;
      const int32_t g = (q.hard * power(-far)) >> 8, u = sine(16384 + ((clip(q.x - x, 0, w) * mx) << 7) / w), v = sine(16384 + ((clip(q.y - y, 0, h) * my) << 7) / h), z = (((u * v) >> 14) * 90) >> 8;
      const int32_t m = g * 4506 / most(9830, size(u) + size(v) + size(z));
      A += (((u * m) >> 12) * rings(PITCH * q.age / w)) >> 14, B += (((v * m) >> 12) * rings(PITCH * q.age / h)) >> 14, C += (((z * m) >> 12) * rings(PITCH * 16 * q.age / both)) >> 14;
      alive += (g * power(-((PITCH * q.age / most(w, h) * 103) >> 16))) >> 14;
    }
    A = clip((A * (256 + lean)) >> 8, -24576, 24576), B = clip((B * (256 - lean)) >> 8, -24576, 24576);
    const int32_t loud = most(size(A), size(B));
    C = clip(C, -((loud * 7) >> 3), (loud * 7) >> 3);  // louder than both the others it would lay a cross in the room in place of one line
    int32_t fine = 0;  // pitches that go through nothing at once leave the room dark, but not its silent line. So that one is looked for up to 32 times finer
    while (fine < 5 && loud << fine < 8192) fine++;
    const int32_t ax = ((A * mx) >> 8) * (4 << fine) / w, ay = ((B * my) >> 8) * (4 << fine) / h;
    const int32_t steep = most(1, (root(ax * ax + ay * ay) * 201) >> 6), near = 262144 / steep;  // how fast it gets louder away from the silent line, and so how many LEDs off that is
    const int32_t weak = (faint_[least(64, (2 * loud + alive) >> 10)] * thread) >> 8;
    for (int32_t i = 0; i < w; i++) cx_[i] = sine(16384 + (((2 * i + 1) * mx) << 6) / w);
    for (int32_t j = 0; j < h; j++) {
      const int32_t cy = sine(16384 + (((2 * j + 1) * my) << 6) / h), p = A + ((C * cy) >> 14), o = B * cy;
      for (int32_t i = 0; i < w; i++) {
        const int32_t v = cx_[i] * p + o, a = size(v);
        int32_t l = tone_[least(1024, a >> 18)];
        if (thread) l = most(l, (line_[least(127, (least(1024, a >> (18 - fine)) * near) >> 8)] * weak) >> 14);
        const uint32_t c = ink_[v < 0 ? 1 : 0][l];
        PFCanvas::setPixel(x + i, y + j, (uint8_t)c, (uint8_t)(c >> 8), (uint8_t)(c >> 16));
      }
    }
  }
  PFCanvas::present();
}
}  // namespace Eigentone
