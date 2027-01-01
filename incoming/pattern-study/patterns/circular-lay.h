// ===== Patternflow pattern =====
// Title:   Circular Lay
// Family:  circular-lay
// Idea:    A plate of metal, ground round three middles, in black. The
//          scratches lie in rings, and a lamp shines on them only where they
//          lie across the way to it, so each lamp draws a bar of light through
//          every middle and not a spot. The plate is loose. Every ring of it
//          rocks a little, once in three and a half seconds, and a ring
//          farther out does so later, so the bars bend into arms that wind
//          round the three middles. Between the middles the scratches of one
//          turn into those of the next, and there the arms join. One lamp is
//          blue and the other silver, and they stand beside one another, so
//          the arms go in pairs. Twice in half a minute the rings rock flat
//          for a moment and then go round the other way, and the arms unwind
//          and wind up against what they were.
//          (The bow tie of light on the bottom of a pan that was turned on a
//          lathe. Scratches throw light only across themselves. Machinists
//          call the way they run the lay, and this one is circular. From
//          memory)
// Author:  patternflow-lab
// Date:    2027-01-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 824, sheet 826
// Round:   826
// ===============================
// @matrix 64x128
// @knobs Wind=-1..2, Hone=0..4, Open=0..1, Merge=0.06..1
// Buttons: K2 tap turns the winding over. It sets off from the three middles in the frame it is pressed, brighter where it goes by, and the arms behind it wind the other way. It is over the panel in a second and stays so until the next. Tapped again at once it only sends a ripple out
//
// Knob 1: Wind. How much later the rim rocks than the middle. At the bottom the whole plate rocks as one and the light lies in straight wedges through each middle. It opens a third of the way up, with half a turn in each arm. Up here every arm goes round its middle more than once. The ring halfway out stays as it is while the knob is turned, and the rest winds about it
// Knob 2: Hone. How true the scratches lie. Down here they lie a little every way, and the light spreads into a deep haze that fills the plate. It opens halfway up, with arms as broad as a finger. Up here the light is drawn into wires, each as thin as one LED
// Knob 3: Open. Whether the scratches close. Down here they are rings. On the way up they open into long lines that run across the panel and only bend round the middles, so the arms come off them and lie over the panel as bands
// Knob 4: Merge. How far apart the three middles lie. Down here there are three. On the way up they come together, and at the end there is one in the middle of the panel with two arms that fill it
#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace CircularLay {
const char* NAME = "Circular Lay";
const char* const KNOB_LABELS[4] = {"Wind", "Hone", "Open", "Merge"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr float LOW_[4] = {-1.0f, 0.0f, 0.0f, 0.06f}, SPAN[4] = {65536.0f / 3.0f, 16384.0f, 65536.0f, 69719.0f};  // where the four knobs start, and what takes each from there to 65536
constexpr int32_t GLIDE = 136;  // the picture goes from one click of a knob to the next at one speed and gets there in this long, 1024 to a second. It sets off in the frame the knob moves
constexpr uint32_t ROCK = 1233618, SWING = 155345, TURN = 59919, WALK = 73430, CLIMB = 86784;  // what goes by in a 1024th of a second, 2^32 to a round: a ring rocks once in 3.4 seconds, the way it goes round comes back in 27, the lamps go round in 70, and the middles wander in 57 and 48
constexpr int32_t LATE = 169623, LATER = 21360;  // how late the rim is at the end of K1, 65536 to a round of the rocking and of the swing
constexpr int32_t RINGS = 1024;  // the rings of the plate, four to an LED
constexpr int32_t MIDDLE[3][2] = {{9, 22}, {56, 66}, {6, 110}}, ONE[2] = {40, 56};  // where the plate is ground round, and where K4 takes the three
constexpr int32_t ROCKS = 6554, AWAY = 1311, APART = 3277;  // how far a ring rocks, how far off the lamps stand, and how far each is from the line between them, 16384 to one
constexpr int32_t LEAN[2] = {16290, 13721};  // the way the scratches lie when K3 has opened them, 16384 to one. It is 1.3 of them long
constexpr int32_t HITS = 12, HIT = 3940, FRONT = 2913, OVER = 512, GLOW = 1024, CALM = 700;  // a tap: how many at once, how long one lasts, how long it takes from ring to ring, 1024 of them to a tick, how long a ring takes to turn over and how long it glows, 1024 to a second
constexpr int32_t SKY[5][3] = {{0, 0, 0}, {5, 8, 51}, {33, 56, 214}, {26, 115, 255}, {89, 199, 255}}, SILVER[5][3] = {{0, 0, 0}, {5, 8, 23}, {71, 79, 107}, {214, 217, 224}, {255, 255, 247}};  // the light of the two lamps, from none to all of it

float windK = 0.0f, honeK = 2.0f, openK = 0.0f, mergeK = 0.06f;  // where the Lab opens them

static int32_t k_[4], to_[4], left_[4], part_;
static bool on_;
static uint32_t seed_, rock_, swing_, turn_, walk_, climb_;
static int32_t age_[HITS], hard_[HITS], next_, calm_, over_;
static uint16_t far_[768], lean_[768], share_[768];  // the root of a number from a quarter to one, one over it, and how much is heard of a middle that lies farther off, eight to an LED
static uint16_t all_[513], log_[513];
static int32_t pin_[128];
static uint32_t thin_[416];
static uint16_t bright_[416], bell_[512];
static uint8_t sky_[1536], silver_[1536];
static int16_t ring_[RINGS * 4];
static uint16_t wide_[RINGS * 2], glow_[RINGS];
static int32_t mx_[3], my_[3], ox_, oy_, lift_;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clz(int32_t v) { return __builtin_clz((uint32_t)v); }
static inline int32_t soft(int32_t u) { return (((u * u) >> 14) * (49152 - 2 * u)) >> 14; }  // sets off and comes to rest gently, 16384 to one

static int32_t deal(int32_t n) {  // chance, from 0 to n - 1
  uint32_t h = (seed_ ^ 5u) * 2654435761u;
  h ^= h >> 15, h *= 1274126177u, h ^= h >> 13, seed_ = h;
  return (int32_t)((((h >> 8) & 65535u) * (uint32_t)n) >> 16);
}
static uint32_t root(uint32_t v) {  // the whole part of a square root
  uint32_t r = 0;
  for (uint32_t b = 1u << 15; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return r;
}
static inline int32_t sine(int32_t t) {  // 65536 to a turn, 16384 to one
  int32_t x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const int32_t q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
static inline int32_t cosine(int32_t t) { return sine(t + 16384); }

void setup() {
  seed_ = esp_random();
  on_ = false, part_ = next_ = over_ = 0, calm_ = CALM;
  for (int32_t i = 0; i < 4; i++) k_[i] = to_[i] = left_[i] = 0;
  for (int32_t i = 0; i < HITS; i++) age_[i] = HIT, hard_[i] = 0;
  rock_ = (uint32_t)deal(65536) << 16, turn_ = (uint32_t)deal(65536) << 16, walk_ = (uint32_t)deal(65536) << 16, climb_ = (uint32_t)deal(65536) << 16;
  swing_ = (uint32_t)(deal(9000) - 4500) << 16, swing_ += (uint32_t)deal(2) << 31;
  for (int32_t i = 0; i < 768; i++) far_[i] = (uint16_t)root((uint32_t)(513 + 2 * i) * 2097152u), lean_[i] = (uint16_t)(1073741824u / far_[i]);
  uint32_t e = 16777216u;
  for (int32_t i = 0; i < 768; i++) share_[i] = (uint16_t)(e >> 12), e = (uint32_t)(((uint64_t)e * 64857u) >> 16);
  e = 16777216u;
  for (int32_t i = 0; i < 512; i++) bell_[i] = (uint16_t)(e >> 12), e = (uint32_t)(((uint64_t)e * 64520u) >> 16);
  uint32_t sum = 0;
  for (int32_t i = 0; i <= 512; i++) {  // what to divide by the three shares together, and how much lower the level lies for them
    all_[i] = (uint16_t)(134217728 / (4096 + 16 * i)), log_[i] = (uint16_t)(sum >> 16);
    sum += 3221225472u / (uint32_t)(4104 + 16 * i);
  }
  for (int32_t i = 0; i < 128; i++) pin_[i] = least(131072, 2097152 / ((2 * i + 1) * (2 * i + 1)));
  for (int32_t i = 0; i < 416; i++) {  // how far the light is spread, 32 steps to a doubling: what to divide by it, and how bright that leaves it
    const int32_t v = ((65 + 2 * (i & 31)) * (1 << (i >> 5))) / 2;
    thin_[i] = (uint32_t)least(131071, 16777216 / v), bright_[i] = (uint16_t)(1475 + ((2621 * least(4096, 41607168 / (v + 3932))) >> 12));
  }
  for (int32_t i = 0; i < 512; i++) for (int32_t c = 0; c < 3; c++) {
    const int32_t a = i >> 7, f = i & 127;
    sky_[i * 3 + c] = (uint8_t)(SKY[a][c] + (((SKY[a + 1][c] - SKY[a][c]) * f) >> 7)), silver_[i * 3 + c] = (uint8_t)(SILVER[a][c] + (((SILVER[a + 1][c] - SILVER[a][c]) * f) >> 7));
  }
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&windK, &honeK, &openK, &mergeK};
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000) * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second
  part_ -= t * 15625;
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], LOW_[i], LOW_[i] + 65536.0f / SPAN[i], 65536.0f / SPAN[i] / 48.0f);
    const int32_t to = clip(PFMath::ifloor((*knob[i] - LOW_[i]) * SPAN[i] + 0.5f), 0, 65536);
    if (to != to_[i]) to_[i] = to, left_[i] = GLIDE;
    if (to == k_[i]) continue;
    k_[i] += !on_ || t >= left_[i] ? to - k_[i] : (to - k_[i]) * t / left_[i], left_[i] -= t;
  }
  on_ = true;
  rock_ += ROCK * (uint32_t)t, swing_ += SWING * (uint32_t)t, turn_ += TURN * (uint32_t)t, walk_ += WALK * (uint32_t)t, climb_ += CLIMB * (uint32_t)t;
  // K4 brings the three middles together
  const int32_t k4 = k_[3] >> 2, k3 = k_[2] >> 2, k2 = k_[1], k1 = k_[0] >> 2;
  for (int32_t i = 0; i < 3; i++) {
    mx_[i] = MIDDLE[i][0] * 256 + (((ONE[0] - MIDDLE[i][0]) * k4) >> 6) + ((sine((int32_t)(walk_ >> 16) + i * 10430) * 5) >> 6);
    my_[i] = MIDDLE[i][1] * 256 + (((ONE[1] - MIDDLE[i][1]) * k4) >> 6) + ((sine((int32_t)(climb_ >> 16) + i * 20861) * 8) >> 6);
  }
  ox_ = (LEAN[0] * k3) >> 14, oy_ = (LEAN[1] * k3) >> 14, lift_ = ((3379 * k4) >> 14) + ((14643 * k3) >> 14);
  // K2 hones the scratches: how far off a scratch still takes the light, squared, 2^20 to one. It halves more than five times over
  const int32_t h = (k2 * 23183) >> 12, f = (h & 65535) >> 1, blunt = ((13421 * (32768 - ((f * 22007) >> 15) + ((((f * f) >> 15) * 5623) >> 15))) >> 12) >> (h >> 16);
  // a tap. One that comes soon after another does not turn the winding over, it only sends a ripple out, so quick taps do not flicker
  if (input.btnPressed[1]) {
    if (age_[next_] < HIT && hard_[next_] > 16383) over_ ^= 1;
    age_[next_] = 0, hard_[next_] = calm_ < CALM ? calm_ * 12 : 16384, calm_ = 0, next_ = (next_ + 1) % HITS;
  }
  calm_ = least(CALM, calm_ + t);
  int32_t hit[HITS], glows[HITS], n = 0;
  for (int32_t i = 0; i < HITS; i++) {
    if (age_[i] >= HIT) continue;
    age_[i] += t;
    if (age_[i] < HIT) hit[n] = age_[i], glows[n++] = hard_[i];
    else if (hard_[i] > 16383) over_ ^= 1;
  }
  // every ring rocks on its own, the farther out the later. A lamp shines where the scratches lie across the way from the ring to it
  const int32_t late = (k1 * (24576 - (k1 >> 1))) >> 14, lag = ((LATE >> 4) * late) >> 10, lag2 = (LATER * late) >> 14, still = 2048 - ((1229 * k3) >> 14);  // K1 winds the plate about a ring halfway out, which stays as it is
  const int32_t c = cosine((int32_t)(turn_ >> 16)), d = sine((int32_t)(turn_ >> 16));
  uint32_t e = 16777216u;
  for (int32_t i = 0; i < RINGS; i++) {
    const int32_t off = still - (int32_t)(e >> 12), a = (int32_t)(rock_ >> 16) - ((off * lag) >> 12), b = (int32_t)(swing_ >> 16) - ((off * lag2) >> 12);
    e = (uint32_t)(((uint64_t)e * 65302u) >> 16);
    int32_t o = over_ << 15, g = 256;
    for (int32_t j = 0; j < n; j++) {
      const int32_t q = hit[j] - ((i * FRONT) >> 10);
      if (q <= 0) continue;
      if (glows[j] > 16383) o += q < OVER ? soft(q << 5) * 2 : 32768;
      else if (q < OVER) o += (soft(16384 - abs((q << 6) - 16384)) * glows[j]) >> 14;
      if (q >= GLOW) continue;
      const int32_t z = 16384 - ((most(0, q - 102) * 18196) >> 10), zz = (z * z) >> 14;
      g += (((((least(16384, q * 160) * ((zz * zz) >> 14)) >> 14) * glows[j]) >> 14) * 154) >> 14;
    }
    const int32_t w = (clip(cosine(b) * 3, -16384, 16384) * cosine(o)) >> 14;
    const int32_t x = AWAY - ((((ROCKS * w) >> 14) * sine(a)) >> 14), y = (ROCKS * cosine(a)) >> 14;
    glow_[i] = (uint16_t)g;
    for (int32_t l = 0; l < 2; l++) {
      const int32_t u = (l ? -APART : APART) - y, m = (x * x + u * u) | 1, z = clz(m) >> 1, r = lean_[(((uint32_t)m << (2 * z)) >> 22) - 256];
      ring_[i * 4 + l * 2] = (int16_t)((((x * c - u * d) >> 14) * r) >> (16 - z)), ring_[i * 4 + l * 2 + 1] = (int16_t)((((x * d + u * c) >> 14) * r) >> (16 - z));
      wide_[i * 2 + l] = (uint16_t)least(65535, (blunt << 10) / most(1, m >> 14));
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  for (int32_t y = 0; y < FRAME_H; y++) for (int32_t x = 0; x < FRAME_W; x++) {
    // how far it is to every middle, and the way there
    int32_t r[3], vx[3], vy[3], low = 65535;
    for (int32_t i = 0; i < 3; i++) {
      const int32_t X = x * 256 - mx_[i], Y = y * 256 - my_[i], q = (X * X + Y * Y) | 1, z = clz(q) >> 1, j = (int32_t)(((uint32_t)q << (2 * z)) >> 22) - 256, v = lean_[j];
      r[i] = far_[j] >> z, vx[i] = (X * v) >> (16 - z), vy[i] = (Y * v) >> (16 - z);
      if (r[i] < low) low = r[i];
    }
    // the three run into one another, so the scratches turn from the one to the next
    int32_t sum = 0, gx = 0, gy = 0;
    for (int32_t i = 0; i < 3; i++) {
      const int32_t j = (r[i] - low) >> 5;
      if (j > 767) continue;
      const int32_t w = share_[j];
      sum += w, gx += w * vx[i], gy += w * vy[i];
    }
    const int32_t j = (sum - 4096) >> 4, part = all_[j];
    gx = (((gx >> 12) * part) >> 15) + ox_, gy = (((gy >> 12) * part) >> 15) + oy_;
    const int32_t q = (gx * gx + gy * gy) | 1, z = clz(q) >> 1, e = (int32_t)(((uint32_t)q << (2 * z)) >> 22) - 256, len = far_[e] >> z, v1 = lean_[e];
    gx = (gx * v1) >> (16 - z), gy = (gy * v1) >> (16 - z);
    const int32_t n = clip((low - log_[j] + lift_ + ((ox_ * (x - 32) + oy_ * (y - 64)) >> 6)) >> 6, 0, RINGS - 1);
    // where they cross, and hard by a middle, they lie every way and the light spreads over them
    int32_t loose = low < 8192 ? pin_[low >> 6] : 0;
    if (len < 16384) loose += ((((16384 - len) * (16384 - len)) >> 14) * 39322) >> 14;
    int32_t R = 0, G = 0, B = 0;
    for (int32_t l = 0; l < 2; l++) {
      const int32_t a = (gx * ring_[n * 4 + l * 2 + 1] - gy * ring_[n * 4 + l * 2]) >> 14, v = loose + wide_[n * 2 + l] + 32, o = 26 - clz(v), i = (o << 5) + ((v >> o) & 31);
      const uint32_t b = ((uint32_t)((a * a) >> 14) * thin_[i]) >> 16;
      if (b > 511) continue;
      const uint8_t* const ink = (l ? silver_ : sky_) + least(511, (((bell_[b] * bright_[i]) >> 12) * glow_[n]) >> 11) * 3;
      R += ink[0], G += ink[1], B += ink[2];
    }
    PFCanvas::setPixel(x, y, (uint8_t)least(255, R), (uint8_t)least(255, G), (uint8_t)least(255, B));
  }
  PFCanvas::present();
}
}  // namespace CircularLay
