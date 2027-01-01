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
// Buttons: K2 tap sends every arm a quarter of a turn on round its middle, the way it is going. It sets off from the three middles in the frame it is pressed and runs outward, brighter as it goes by, so the arms bend and then catch up. A ring takes eight tenths of a second, the panel a little over one, and the arms go on from where they came to. Tapped again within 1.4 seconds it sends them by as much less, and less again with K2 or K3 up
//
// Knob 1: Wind. How much later the rim rocks than the middle. At the bottom the whole plate rocks as one and the light lies in straight wedges through each middle. It opens a third of the way up, with half a turn in each arm. Up here every arm goes round its middle more than once. The ring halfway out stays as it is while the knob is turned, and the rest winds about it. With K3 up it is how many bands lie over the panel
// Knob 2: Hone. How true the scratches lie. Down here they lie so many ways that every arm is a flat sheet, and blue, silver and the white where the two overlap cover the plate. It opens halfway up, with arms as broad as a finger. Up here the light is drawn into wires, and the blue ones move away from the silver ones until they stand evenly round each middle
// Knob 3: Open. Whether the scratches close. Down here they are rings. On the way up they straighten, and at the end they run slantwise over the whole panel and bend only a little where the middles were. The arms come off the middles and travel over the panel as bands
// Knob 4: Merge. How far apart the three middles lie. Down here there are three. On the way up they come together, and at the end there is one in the middle of the panel with two blue arms and two silver ones that fill it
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
constexpr int32_t KEEP = 8192;  // how much of that stays at the bottom of K1 when K3 has drawn the scratches straight. Without it every LED would light at once
constexpr int32_t RINGS = 1024;  // the rings of the plate, four to an LED
constexpr int32_t ACROSS = 35, DOWN = 67;
constexpr int32_t MIDDLE[3][2] = {{9, 22}, {56, 66}, {6, 110}}, ONE[2] = {40, 56};  // where the plate is ground round, and where K4 takes the three
constexpr int32_t ROCKS = 6554, AWAY = 1311, ASIDE = 1200, APART = 3277;  // how far a ring rocks, how far off the lamps stand, how much farther while it rocks flat, and how far each is from the line between them, 16384 to one
constexpr int32_t LEAN[2] = {10278, 8652};  // the way the scratches lie when K3 has drawn them straight, 16384 to one, and how much of the lay it is by then
constexpr int32_t HITS = 12, HIT = 2560, FRONT = 1600, OVER = 800, GLOW = 900, CALM = 1400, SWEEP = 16384;  // a tap: how many at once, how long one lasts, how long it takes to the last ring, how long a ring takes to come round, how long it glows, how long before the next tap counts in full, 1024 to a second, and how far the arms go round, 65536 to a turn
constexpr int32_t SKY[5][3] = {{0, 0, 0}, {5, 8, 51}, {33, 56, 214}, {26, 115, 255}, {89, 199, 255}}, SILVER[5][3] = {{0, 0, 0}, {5, 8, 23}, {50, 64, 124}, {214, 217, 224}, {255, 255, 247}};  // the light of the two lamps, from none to all of it

float windK = 0.0f, honeK = 2.0f, openK = 0.0f, mergeK = 0.06f;  // where the Lab opens them

static int32_t k_[4], to_[4], left_[4], part_;
static bool on_;
static uint32_t seed_, rock_, swing_, turn_, walk_, climb_;
static int32_t age_[HITS], hard_[HITS], shove_[HITS], next_, calm_, over_;
static uint16_t far_[769], blend_[2304], tan_[257];  // the root of a number from a quarter to one, how much nearer two middles are together, 32 to an LED of how much farther off the one is, and the angle a slope belongs to
static uint16_t loose_[257], side_[512];
static uint32_t thin_[416];
static uint16_t bright_[416], shine_[416], bell_[256], cast_[256];
static uint32_t sky_[448], silver_[448];  // red, green and blue in one number, ten bits each
static uint16_t way_[RINGS * 2], wide_[RINGS * 2], glow_[RINGS];
static int16_t level_[DOWN * ACROSS];  // how far up the plate a place lies, 64 to an LED, at every other LED and one beyond the edges
static bool lit_;  // whether a tap is on the panel
static int32_t mx_[3], my_[3], ox_, oy_, own_, lift_;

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
static inline int32_t angle(int32_t x, int32_t y) {  // the way something points, 65536 to a turn
  const int32_t a = x < 0 ? -x : x, b = y < 0 ? -y : y;
  int32_t t = a > b ? tan_[(b << 8) / a] : b ? 16384 - tan_[(a << 8) / b] : 0;
  if (x < 0) t = 32768 - t;
  return y < 0 ? -t : t;
}

void setup() {
  seed_ = esp_random();
  on_ = false, part_ = next_ = over_ = 0, calm_ = CALM;
  for (int32_t i = 0; i < 4; i++) k_[i] = to_[i] = left_[i] = 0;
  for (int32_t i = 0; i < HITS; i++) age_[i] = HIT, hard_[i] = shove_[i] = 0;
  rock_ = (uint32_t)deal(65536) << 16, turn_ = (uint32_t)deal(65536) << 16, walk_ = (uint32_t)deal(65536) << 16, climb_ = (uint32_t)deal(65536) << 16;
  swing_ = (uint32_t)(deal(9000) - 4500) << 16, swing_ += (uint32_t)deal(2) << 31;
  for (int32_t i = 0; i < 768; i++) far_[i] = (uint16_t)root((uint32_t)(256 + i) * 4194304u);
  far_[768] = 65535;
  uint32_t e = 16777216u;
  for (uint32_t i = 0, v = 139548960u; i < 2304; i++) blend_[i] = (uint16_t)(v >> 16), v -= (uint32_t)(((uint64_t)e << 19) / (16777216u + e)), e = (uint32_t)(((uint64_t)e * 16733582u) >> 24);
  e = 16777216u;
  for (uint32_t i = 0, by = 16775168u; i < 256; i++) bell_[i] = (uint16_t)(e >> 12), e = (uint32_t)(((uint64_t)e * by) >> 24), by = (uint32_t)(((uint64_t)by * 16773121u) >> 24);
  bell_[255] = 0;
  for (int32_t i = 0, a = 0; i <= 256; i++) {
    while (a < 8192 && sine(a) * 256 < i * cosine(a)) a++;
    tan_[i] = (uint16_t)a;
  }
  for (int32_t i = 0; i < 512; i++) side_[i] = (uint16_t)sine(i * 64 + 32);
  for (int32_t i = 0; i <= 256; i++) {  // where the scratches cross they lie every way, and the light spreads over them
    const int32_t n = 16384 - (int32_t)root((uint32_t)i << 20);
    loose_[i] = (uint16_t)((((n * n) >> 14) * 9830) >> 14);
  }
  for (int32_t i = 0; i < 416; i++) {  // how far the light is spread, 32 steps to a doubling: what to multiply by for it, and how bright that leaves it
    const int32_t v = ((65 + 2 * (i & 31)) * (1 << (i >> 5))) / 2;
    thin_[i] = 94896128u / root((uint32_t)v << 14), bright_[i] = (uint16_t)(850 + ((3246 * least(4096, 10401792 / (v + 983))) >> 12));
  }
  for (int32_t i = 0; i < 448; i++) {
    const int32_t h = least(i, 255), a = h >> 6, f = (h & 63) * 2;
    sky_[i] = silver_[i] = 0;
    for (int32_t c = 0; c < 3; c++) sky_[i] = sky_[i] << 10 | (uint32_t)(SKY[a][c] + (((SKY[a + 1][c] - SKY[a][c]) * f) >> 7)), silver_[i] = silver_[i] << 10 | (uint32_t)(SILVER[a][c] + (((SILVER[a + 1][c] - SILVER[a][c]) * f) >> 7));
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
  ox_ = (LEAN[0] * k3) >> 14, oy_ = (LEAN[1] * k3) >> 14, own_ = 16384 - ((13435 * k3) >> 14), lift_ = (3379 * k4) >> 14;
  // K2 draws the light together: from two sheets that cover the plate, over broad arms, to wires that stand evenly round every middle
  const int32_t full = most(0, 16384 - (k2 >> 1)), cut = most(0, (k2 >> 1) - 16384), keep = 16384 - cut, less = (keep * keep) >> 14;
  const int32_t blunt = 1300 + ((13799 * ((less * keep) >> 14)) >> 14) + ((40000 * full) >> 14), flat = (44 * full) >> 14, steep = 256 + ((320 * full) >> 14), part = (-4200 * cut) >> 14;
  for (int32_t i = 0; i < 255; i++) cast_[i] = bell_[least(255, (most(0, i - flat) * steep) >> 8)];
  for (int32_t i = 0; i < 416; i++) shine_[i] = (uint16_t)(bright_[i] + (((3000 - bright_[i]) * full) >> 14));
  // a tap sends the arms on round their middles, the way they are going. One that comes soon after another sends them and glows by as much less, so quick taps do not flicker
  if (input.btnPressed[1]) {
    if (age_[next_] < HIT) over_ += shove_[next_];
    age_[next_] = 80, hard_[next_] = calm_ * 16384 / CALM, shove_[next_] = (hard_[next_] * (((cosine(swing_ >> 16) < 0 ? SWEEP : -SWEEP) * (16384 - ((cut * 12 + k3 * 5) >> 4))) >> 14)) >> 14, calm_ = 0, next_ = (next_ + 1) % HITS;
  }
  calm_ = least(CALM, calm_ + t);
  int32_t hit[HITS], glows[HITS], shoves[HITS], n = 0;
  for (int32_t i = 0; i < HITS; i++) {
    if (age_[i] >= HIT) continue;
    age_[i] += t;
    if (age_[i] < HIT) hit[n] = age_[i], glows[n] = hard_[i], shoves[n++] = shove_[i];
    else over_ = (over_ + shove_[i]) & 65535;
  }
  // every ring rocks on its own, the farther out the later. A lamp shines where the scratches lie across the way from the ring to it
  const int32_t bent = (k1 * (24576 - (k1 >> 1))) >> 14, late = bent + ((((KEEP * (16384 - bent)) >> 14) * ((k3 * (32768 - k3)) >> 14)) >> 14), lag = ((LATE >> 4) * late) >> 10, lag2 = (LATER * late) >> 14, still = 2048 + ((240 * k3) >> 14);  // K1 winds the plate about a ring halfway out, which stays as it is
  const int32_t turn = (int32_t)(turn_ >> 16);
  uint32_t e = 16777216u;
  lit_ = n > 0;
  int32_t way[2] = {0, 0}, wide[2] = {0, 0}, glow = 256;
  for (int32_t i = 0; i <= RINGS; i += 4) {  // one to an LED, and three between it and the last
    const int32_t off = (((4096 - (int32_t)(e >> 12)) * (16384 - k3) + ((i * 8800) >> 10) * k3) >> 14) - still, a = (int32_t)(rock_ >> 16) - ((off * lag) >> 12), b = (int32_t)(swing_ >> 16) - ((off * lag2) >> 12);
    e = (uint32_t)(((uint64_t)e * 64605u) >> 16);
    const int32_t thick = ((260000 >> 4) * (16384 - k3) >> 10) / ((i + 4) * (i + 4));  // close in an arm is thinner than an LED, and its light is spread over one
    int32_t o = over_, g = 256;
    for (int32_t j = 0; j < n; j++) {
      const int32_t q = hit[j] - ((i * FRONT) >> 10);
      if (q <= 0) continue;
      o += q < OVER ? (soft((q * 5242) >> 8) * shoves[j]) >> 14 : shoves[j];
      if (q >= GLOW) continue;
      const int32_t z = 16384 - ((most(0, q - 102) * 21025) >> 10), zz = (z * z) >> 14;
      g += (((((least(16384, q * 160) * ((zz * zz) >> 14)) >> 14) * glows[j]) >> 14) * 90) >> 14;
    }
    const int32_t w = clip(cosine(b) * 3, -16384, 16384);
    const int32_t x = AWAY + ((ASIDE * (16384 - ((w * w) >> 14))) >> 14) - ((((ROCKS * w) >> 14) * sine(a)) >> 14), y = (ROCKS * cosine(a)) >> 14;
    for (int32_t l = 0; l < 2; l++) {
      const int32_t u = (l ? -APART : APART) - y, to = angle(x, u) + turn + o + (l ? -part : part), by = i ? (int16_t)(to - way[l]) : 0;
      const int32_t far = least(65535, (blunt << 8) / most(1, (x * x + u * u) >> 14) + 32 + thick + (((by >> 3) * (by >> 3)) >> 10));  // where the ring next to it leans another way the light spreads as well
      if (i) for (int32_t j = 0; j < 4; j++) way_[(i - 4 + j) * 2 + l] = (uint16_t)(way[l] + ((by * j) >> 2)), wide_[(i - 4 + j) * 2 + l] = (uint16_t)(wide[l] + (((far - wide[l]) * j) >> 2));
      way[l] = to, wide[l] = far;
    }
    if (i) for (int32_t j = 0; j < 4; j++) glow_[i - 4 + j] = (uint16_t)(glow + (((g - glow) * j) >> 2));
    glow = g;
  }
}

static void across(int32_t j, int32_t* at, int32_t* to, int32_t* lost) {  // how far up the plate every other LED of a line lies, the way up from there, and how loose the scratches are
  const int16_t* const r = level_ + (j + 1) * ACROSS + 1;
  for (int32_t i = 0; i < 33; i++) {
    const int32_t gx = r[i + 1] - r[i - 1], gy = r[i + ACROSS] - r[i - ACROSS];
    at[i] = clip(r[i], 0, RINGS * 16 - 1), to[i] = angle(gx, gy), lost[i] = loose_[least(256, (gx * gx + gy * gy) >> 8)];
  }
}

template <bool GLOW_> static inline __attribute__((always_inline)) uint32_t lamp(int32_t l, int32_t n, int32_t t, int32_t loose) {  // what one lamp throws back from a ring, by how far its scratches lie from across
  const int32_t v = loose + wide_[n * 2 + l], h = 26 - clz(v), j = (h << 5) + (v >> h) - 32;
  const uint32_t b = (side_[((way_[n * 2 + l] - t) >> 6) & 511] * thin_[j]) >> 20;
  const uint32_t c = b < 255 ? b : 255;
  return (l ? silver_ : sky_)[GLOW_ ? (((cast_[c] * shine_[j]) >> 12) * glow_[n]) >> 12 : (cast_[c] * shine_[j]) >> 16];
}
template <bool GLOW_> static inline __attribute__((always_inline)) void dot(int32_t x, int32_t y, int32_t n, int32_t t, int32_t loose) {
  uint32_t ink = lamp<GLOW_>(0, n, t, loose) + lamp<GLOW_>(1, n, t, loose);
  const uint32_t over = ink & 0x10040100u;
  ink |= over - (over >> 8);
  PFCanvas::setPixel(x, y, (uint8_t)(ink >> 20), (uint8_t)(ink >> 10), (uint8_t)ink);
}
template <bool GLOW_> static void line(int32_t y, const int32_t* at, const int32_t* to, const int32_t* lost) {
  for (int32_t i = 0; i < 32; i++) {
    const int32_t n = at[i], t = to[i], loose = lost[i];
    dot<GLOW_>(i * 2, y, n >> 4, t, loose);
    dot<GLOW_>(i * 2 + 1, y, (n + at[i + 1]) >> 5, t + ((int16_t)(to[i + 1] - t) >> 1), (loose + lost[i + 1]) >> 1);
  }
}
static inline int32_t away(int32_t x, int32_t yy) {  // how far off a middle is, 256 to an LED
  const int32_t q = x * x + yy, z = clz(q) >> 1;
  const uint32_t m = (uint32_t)q << (2 * z), h = m >> 22, a = far_[h - 256];
  return (int32_t)(a + (((far_[h - 255] - a) * ((m >> 14) & 255)) >> 8)) >> z;
}
static inline int32_t both(int32_t a, int32_t b) {  // the nearer of two, and nearer still where they are as near as one another, so that the one runs into the other
  const int32_t d = a - b;
  return (d < 0 ? a : b) - blend_[least(2303, (d < 0 ? -d : d) >> 3)];
}
static void __attribute__((noinline)) rise() {  // the three middles run into one another, and the level goes up from all of them
  const int32_t xa = -512 - mx_[0], xb = -512 - mx_[1], xc = -512 - mx_[2];
  int16_t* to = level_;
  for (int32_t j = 0; j < DOWN; j++) {
    const int32_t y = j * 2 - 2, a = y * 256 - my_[0], b = y * 256 - my_[1], c = y * 256 - my_[2], ya = a * a | 1, yb = b * b | 1, yc = c * c | 1;
    const int32_t up = (ox_ * 46 + oy_ * (y - 20)) >> 6;
    for (int32_t i = 0; i < ACROSS * 512; i += 512) *to++ = (int16_t)(((((both(both(away(xa + i, ya), away(xb + i, yb)), away(xc + i, yc)) + lift_) * own_) >> 14) + up + ((ox_ * (i >> 9)) >> 5)) >> 2);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  rise();
  int32_t at[2][33], to[2][33], lost[2][33];
  across(0, at[0], to[0], lost[0]);
  for (int32_t y = 0; y < FRAME_H; y++) {
    const int32_t o = (y >> 1) & 1, p = o ^ 1;
    if (!(y & 1)) across((y >> 1) + 1, at[p], to[p], lost[p]);
    else for (int32_t i = 0; i < 33; i++) at[o][i] = (at[o][i] + at[p][i]) >> 1, to[o][i] += (int16_t)(to[p][i] - to[o][i]) >> 1, lost[o][i] = (lost[o][i] + lost[p][i]) >> 1;
    if (lit_) line<true>(y, at[o], to[o], lost[o]);
    else line<false>(y, at[o], to[o], lost[o]);
  }
  PFCanvas::present();
}
}  // namespace CircularLay
