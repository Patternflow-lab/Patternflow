// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Sympathetic Swing
// Author:  patternflow-lab
// Lineage: original, pattern round 822, sheet 824. Two pendulums on one
//          support that hand their swing over to each other, and shadows with
//          a soft edge. From memory
// Twin:    incoming/pattern-study/patterns/sympathetic-swing.js (the JavaScript is the source of truth)
//
// The device's copy of Sympathetic Swing, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it into
// Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Ten walls and two lamps are twenty shadows. A frame first works out the
// lines each of them lies between, in floats. It only goes through the rows
// and the LEDs inside. Where a solid wall takes all of a lamp they are set to
// nothing at once. At the soft edge, and behind bars, an LED looks back at the
// wall, which is a few multiplications and two or three tables and no
// division. The more of the panel lies in soft shadow the longer it takes, so
// it costs the most with K1, K2 and K4 up. What is left of the two lamps is
// kept in two bytes an LED. That is 16 KB of the 32 KB of statics, and nothing
// is asked of PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace SympatheticSwing {
const char* NAME = "Sympathetic Swing";
const char* const KNOB_LABELS[4] = {"Low", "Long", "Rank", "Bars"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H, N = 10;
constexpr float LOW_[4] = {-1.0f, 0.0f, 0.0f, 0.06f}, SPAN[4] = {32768.0f, 16384.0f, 65536.0f, 69719.0f};  // where the four knobs start, and what takes each from there to 65536
constexpr int32_t GLIDE = 136;  // the picture goes from one click of a knob to the next. It sets off in the frame the knob moves and gets there in this long, 1024 to a second, at one speed all the way, so a hand that goes on turning meets no steps
constexpr int32_t SIZE[N] = {256, 140, 384, 102, 230, 486, 128, 282, 90, 358};  // half of how long a wall is, 256 to an LED before K2
constexpr int32_t SWING[3] = {2880, 2100, 350}, REACH[2] = {38, 50};  // how fast the lamps swing, across and then down. The third is how fast the swing goes over from one to the other. 2^24 to a turn, in a 1024th of a second. And how far they swing, in LEDs
constexpr int32_t SPRING = 717;  // how long the beam gives after a tap, 1024 to a second
constexpr int32_t HOME[2][2] = {{17, 36}, {47, 92}};  // where each lamp hangs when it hangs still
constexpr int32_t LAMP = 2176, NEAR = 154;  // how broad a lamp is, and how soft an edge is at the foot of a wall, 256 to an LED
constexpr int32_t FAR_[3] = {737, 3359, 6200}, TALL = 461;  // how far a shadow reaches from the foot of a wall with K1 down, in the middle and up, for as far as the lamp is, 4096 to one, and how tall a wall is, 1024 to one
constexpr int32_t STEP = 256, BACK = 1408;  // the light to an LED behind a wall goes by the wall some way back. That and how broad the lamp looks from there are in a table, by how far behind the wall the LED is for as far as the lamp is before it, STEP to one
constexpr int32_t LEVEL = 33;  // bars are in a table for so many broadnesses of the lamp
constexpr int32_t INK[2][3] = {{150, 240, 200}, {115, 15, 78}};  // the two lights. Together they are white

float lowK = 0.0f, longK = 2.0f, rankK = 0.0f, barsK = 0.06f;  // where the Lab opens them

struct Wall { int32_t x, y, turn, by, size, tall, fx, fy, c, s, l, h; };
static Wall wall_[N];
static uint8_t lit_[2][W * H];  // how much of each lamp an LED of the floor gets, 255 to all of it
struct Back { uint16_t near, broad, over; };
static Back back_[BACK];
static uint32_t ink_[2][256];
static int32_t fall_[194], ga_[W], gb_[W];
static int16_t soft_[257];
static uint8_t comb_[LEVEL][64];  // how much of a wall there is at 64 places from one bar to the next, seen so and so broad, 255 to all of it
static int32_t was_;
static int32_t k_[4], to_[4], left_[4], on_, part_;
static int32_t ph_[4], lamp_[2][2];  // the swing across, the swing down, whose turn it is, and the slow sway of the walls. Where the lamps are
static int32_t even_, give_, from_, hit_, up_;  // what a lamp gives however far off, 4096 to all of it. How far a tap has the beam down, 4096 to all the way. Where it was struck and how long ago. Whether the lamps go up instead
static int32_t z_, bar_, cell_;  // how high the lamps hang, how broad a bar is, 256 to a solid wall, and how far it is from one to the next
static uint32_t seed_;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }

static int32_t deal(int32_t n) {  // chance, from 0 to n - 1
  uint32_t h = (seed_ ^ 5u) * 2654435761u;
  h ^= h >> 15, h *= 1274126177u, h ^= h >> 13, seed_ = h;
  return (int32_t)((((h >> 8) & 65535u) * (uint32_t)n) >> 16);
}
static int32_t sine(int32_t t) {  // 65536 to a turn, 16384 to one
  int32_t x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const int32_t q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}

static int32_t sway(int32_t slow, int32_t i) { return (sine(slow * (((i * 13 + 5) & 7) + 6) + i * 9000) * 5000) >> 14; }  // how far a wall has turned by itself

void setup() {
  seed_ = esp_random();
  on_ = part_ = was_ = 0;
  for (int32_t i = 0; i < 4; i++) k_[i] = to_[i] = left_[i] = 0;
  give_ = from_ = up_ = 0, hit_ = SPRING;
  for (int32_t i = 0, v = 32768; i < 194; i++) fall_[i] = v >> 1, v = (int32_t)(((uint32_t)v * 63570u) >> 16);  // a bell, from the middle out
  for (int32_t i = 0; i <= 256; i++) soft_[i] = (int16_t)((i * i * (768 - 2 * i)) >> 16);  // the soft edge of a shadow
  for (int32_t i = 0; i < BACK; i++) {
    const int32_t u = 4096 * STEP / (STEP + i);
    back_[i].near = (uint16_t)u, back_[i].broad = (uint16_t)((LAMP * (4096 - u) + NEAR * u) >> 12), back_[i].over = (uint16_t)(524288 / back_[i].broad);
  }
  for (int32_t i = 0; i < 256; i++) for (int32_t j = 0; j < 2; j++) ink_[j][i] = (uint32_t)((INK[j][0] * i) >> 8) | (uint32_t)((INK[j][1] * i) >> 8) << 10 | (uint32_t)((INK[j][2] * i) >> 8) << 20;
  const int32_t a = deal(65536), b = deal(65536), c = deal(65536), d = deal(65536), e = deal(N);
  for (int32_t i = 0; i < 4; i++) ph_[i] = deal(65536) * 256;
  const int32_t mid = (((4 * 25034 + c) & 65535) >> 1) + sway(ph_[3] >> 8, 4), lean = (mid & 32767) < 16384 ? -2700 : 2700;  // in one line they all lean the way the wall in the middle does not, so K3 turns that one too
  for (int32_t i = 0; i < N; i++) {
    const int32_t turn = ((i * 25034 + c) & 65535) >> 1, to = turn - lean > 16384 ? 32768 : 0;
    Wall& w = wall_[i];
    w = Wall{};
    w.x = -1024 + ((((i * 49472 + a) & 65535) * 18432) >> 16), w.y = (2 * i + 1) * 16896 / N - 512 + (((((i * 40503 + b) & 65535) - 32768) * 2304) >> 16);
    w.turn = turn, w.by = to + lean - turn, w.size = SIZE[(i + e) % N], w.tall = 720 + ((((i * 47972 + d) & 65535) * 600) >> 16);
  }
}

static void comb() {
  const int32_t gap = (256 - bar_) >> 1;
  for (int32_t n = 0; n < LEVEL; n++) {
    const int32_t b = most(1, n * 4);
    for (int32_t i = 0; i < 64; i++) {
      const int32_t lo = i * 4 + 258 - b, hi = lo + 2 * b;
      comb_[n][i] = (uint8_t)least(255, (((hi >> 8) - (lo >> 8)) * bar_ + clip((hi & 255) - gap, 0, bar_) - clip((lo & 255) - gap, 0, bar_)) * 128 / b);
    }
  }
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&lowK, &longK, &rankK, &barsK};
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000) * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second
  part_ -= t * 15625;
  for (int32_t i = 0; i < 4; i++) {
    const float top = LOW_[i] + 65536.0f / SPAN[i];
    PFParams::apply(input, i, knob[i], LOW_[i], top, 65536.0f / SPAN[i] / 48.0f);
    const int32_t to = clip(PFMath::ifloor((*knob[i] - LOW_[i]) * SPAN[i] + 0.5f), 0, 65536), d = to - k_[i];
    if (to != to_[i]) to_[i] = to, left_[i] = GLIDE;
    if (!d) continue;
    k_[i] += !on_ || t >= left_[i] ? d : d * t / left_[i], left_[i] -= t;
  }
  on_ = 1;
  for (int32_t i = 0; i < 3; i++) ph_[i] = (ph_[i] + SWING[i] * t) & 0xffffff;
  ph_[3] = (ph_[3] + 90 * t) & 0xffffff;  // three minutes
  const int32_t a = ph_[0] >> 8, b = ph_[1] >> 8, e = ph_[2] >> 8, slow = ph_[3] >> 8;
  // the lamp that swings wide hands it over to the other, and they are a quarter of a swing apart, as two that hang from one beam are
  const int32_t ga = sine(e + 16384), gb = sine(e);
  for (int32_t i = 0; i < 2; i++) {
    const int32_t p = i ? b : a, r = REACH[i] * 256;
    lamp_[0][i] = HOME[0][i] * 256 + ((((ga * sine(p)) >> 14) * r) >> 14);
    lamp_[1][i] = HOME[1][i] * 256 + ((((gb * sine(p + 16384)) >> 14) * r) >> 14);
  }
  const int32_t k1 = k_[0] - 32768, k2 = k_[1] >> 4, k3 = k_[2] >> 4, walk = k3 + ((k3 * (4096 - k3) * 3) >> 14), face = 4096 - (((((4096 - k3) * (4096 - k3)) >> 12) * (4096 - k3)) >> 12), k4 = k_[3] >> 4;  // 4096 to all
  int32_t low = FAR_[1] + (((FAR_[k1 < 0 ? 1 : 2] - FAR_[k1 < 0 ? 0 : 1]) * (k1 >> 3)) >> 12);
  if (input.btnPressed[0]) from_ = give_, hit_ = 0, up_ = low > 4800;
  hit_ = least(SPRING, hit_ + t);
  const int32_t x = 4096 - (hit_ - GLIDE) * 4096 / (SPRING - GLIDE);  // down as fast as a knob goes, and softly back. Tapped again before that it stays down, so quick taps do not flicker
  give_ = hit_ < GLIDE ? from_ + (4096 - from_) * hit_ / GLIDE : (((x * x) >> 12) * (12288 - 2 * x)) >> 12;
  low += up_ ? -((((low * 7) >> 4) * give_) >> 12) : ((least(FAR_[2], (low * 27) >> 4) - low) * give_) >> 12;
  even_ = 2200 + (((FAR_[1] - low) * 45) >> 8);  // the lower a lamp the smaller the pool of light under it and the darker the floor further off
  z_ = TALL + TALL * 4096 / low;  // 1024 to one
  bar_ = 256 - least(k4 >> 3, 40) - ((k4 * 158) >> 12), cell_ = 180 + (((4096 - k4) * 306) >> 12);  // every wall is cut in the middle at once, and the cuts come closer and closer together
  cell_ += (cell_ * most(0, k2 - 2048) * 5) >> 14;  // walls that K2 stretches have their bars further apart
  if (bar_ != was_) was_ = bar_, comb();
  const int32_t lengthen = 128 + ((k2 * 3686) >> 12) + ((((k2 * k2) >> 12) * 300) >> 12);  // 256 to one
  for (int32_t i = 0; i < N; i++) {
    Wall& w = wall_[i];
    const int32_t c = 4096 - face;  // a wall turns and sinks first, and walks after
    w.fx = w.x + (((32 * 256 - w.x) * walk) >> 12), w.fy = w.y + (((1900 + i * 3640 - w.y) * face) >> 12);
    const int32_t turn = w.turn + ((w.by * face + sway(slow, i) * c) >> 12);
    w.c = sine(turn + 16384), w.s = sine(turn);
    w.l = clip(((w.size + (((520 - w.size) * k3) >> 12)) * lengthen) >> 8, 24, 6200), w.h = (TALL * (w.tall + (((410 - w.tall) * face) >> 12))) >> 10;
  }
}

static void cast(uint8_t* lit, int32_t lx, int32_t ly) {  // the shadows of one lamp
  const bool solid = bar_ >= 256;
  memset(lit, 255, W * H);
  for (const Wall& w : wall_) {
    int32_t nx = -w.s, ny = w.c, D = ((lx - w.fx) * nx + (ly - w.fy) * ny) >> 14;  // how far the lamp is from the line the wall stands on. The shadow lies on the other side of that
    if (D < 0) D = -D, nx = -nx, ny = -ny;
    if (D < 16) continue;
    const int32_t L = w.l, sl = ((lx - w.fx) * w.c + (ly - w.fy) * w.s) >> 14, Q = least(65535, D * w.h / (z_ - w.h)), wq = 256 + ((Q * 22) >> 6), half = wq >> 1, rq = (1 << 24) / wq;  // how far along the wall the lamp is, how far the shadow reaches, and how soft its end is
    const int32_t M = 1048576 / (((1536 + ((L * 3) >> 3)) * cell_) >> 8), far = (STEP << 16) / D, off = sl * M, dq = -256 * nx, ds = 256 * w.c, dt = (int32_t)(((int64_t)-nx * far) >> 6);  // M is the bars to an LED, and a long wall has broader ones
    // The LEDs a shadow lies on are between four straight lines, and between four more, closer in, no light of the lamp gets past the wall. The lines are taken a little wide, and what an LED gets is worked out in whole numbers below
    const int32_t X0 = 128 - w.fx, Y0 = 128 - w.fy;
    const float ex = nx * (-1.0f / 64.0f), ey = ny * (-1.0f / 64.0f), dx = w.c * (1.0f / 64.0f), dy = w.s * (1.0f / 64.0f), q0 = (X0 * nx + Y0 * ny) * (-1.0f / 16384.0f), s0 = (X0 * w.c + Y0 * w.s) * (1.0f / 16384.0f);
    const float A = (float)(sl - L - LAMP) / D, B = (float)(sl + L + LAMP) / D, wide = L + NEAR, a = (float)(sl - L + LAMP) / D, b = (float)(sl + L - LAMP) / D, tight = L - NEAR;
    const float line[8][3] = {{q0 + 128.0f, ex, ey}, {Q + half - q0, -ex, -ey},
      {wide - s0 - q0 * A + (A < 0.0f ? -128.0f * A : 0.0f), -dx - ex * A, -dy - ey * A}, {wide + s0 + q0 * B + (B > 0.0f ? 128.0f * B : 0.0f), dx + ex * B, dy + ey * B},
      {q0 - 160.0f, ex, ey}, {Q - half - 32.0f - q0, -ex, -ey}, {tight - s0 - q0 * a, -dx - ex * a, -dy - ey * a}, {tight + s0 + q0 * b, dx + ex * b, dy + ey * b}};
    float side[4][4][2];  // the lines on the left and on the right of it, and the same for the inner ones
    int32_t many[4] = {0, 0, 0, 0};
    float top[2] = {0.0f, 0.0f}, low[2] = {H - 1.0f, H - 1.0f};
    const auto keep = [&](int32_t i, float c, float k) {  // only the rows where c + k * y is not below 0
      if (k > 0.001f) top[i] = top[i] > -c / k ? top[i] : -c / k;
      else if (k < -0.001f) low[i] = low[i] < -c / k ? low[i] : -c / k;
      else if (c < 0.0f) low[i] = -9.0f;
    };
    for (int32_t i = 0; i < 8; i++) {
      const float c = line[i][0], x = line[i][1], y = line[i][2];
      const int32_t in = i >> 2, at = in * 2 + (x < 0.0f);
      if (x > 4.0f || x < -4.0f) side[at][many[at]][0] = -c / x, side[at][many[at]++][1] = -y / x;
      else keep(in, in ? c - 256.0f : c + 256.0f, y);  // it lies nearly flat
    }
    for (int32_t i = 0; i < many[0]; i++) {  // and only those where every left line is left of every right one
      keep(0, W + 2.0f - side[0][i][0], -side[0][i][1]);
      for (int32_t j = 0; j < many[1]; j++) keep(0, side[1][j][0] - side[0][i][0] + 2.0f, side[1][j][1] - side[0][i][1]);
    }
    for (int32_t j = 0; j < many[1]; j++) keep(0, side[1][j][0] + 2.0f, side[1][j][1]);
    if (top[0] > low[0]) continue;
    const int32_t beside = mag(sl) - L, thin = beside > 0 ? least(Q, D * 2 * L / beside) : Q;  // how broad it is where the lamp is nearly in line with the wall
    const bool brief = thin < 768;  // less than three LEDs of shadow fade away while the lamp goes over that line
    if (brief) low[1] = -9.0f;
    const int32_t first = (int32_t)top[0], last = least(H - 1, (int32_t)low[0] + 1);
    for (int32_t y = first; y <= last; y++) {
      const auto reach = [&](int32_t i, float v) __attribute__((always_inline)) -> float {  // the innermost of the lines on one side, in this row
        for (int32_t j = 0; j < many[i]; j++) {
          const float u = side[i][j][0] + side[i][j][1] * y;
          if (i & 1 ? u < v : u > v) v = u;
        }
        return v;
      };
      const float f = reach(0, 0.0f), g = reach(1, W);
      const bool all = y >= top[1] && y <= low[1];
      const float fi = all ? reach(2, 0.0f) : W, gi = all ? reach(3, W) : 0.0f;
      if (f > g + 1.0f) continue;
      const int32_t from = most(0, (int32_t)f - 1), to = least(W - 1, PFMath::ifloor(g) + 2), X = from * 256 + X0, Y = y * 256 + Y0;
      int32_t in = to + 1, out = to;  // the LEDs of this row between the inner lines
      if (fi + 2.0f < gi) in = most(from, (int32_t)fi + 2), out = least(to, (int32_t)gi - 1);
      if (in > out) in = to + 1, out = to;
      int32_t q14 = -(X * nx + Y * ny), s14 = X * w.c + Y * w.s;
      uint8_t* o = lit + y * W + from;
      // From an LED back to the wall. near is where along the wall the light to it goes by, broad is how broad the lamp looks from there
      const auto rim = [&](int32_t n) __attribute__((always_inline)) {  // the LEDs that see some of the lamp
        if (n <= 0) return;
        const int32_t qa = q14 >> 14, qb = (q14 + dq * n) >> 14;
        if (!brief && least(qa, qb) >= 128 && Q - most(qa, qb) >= half) {  // none of them is near the foot of the wall or the end of the shadow
          int32_t t = qa * far, s = s14 - sl * 16384;
          q14 += dq * n, s14 += ds * n;
          for (; n > 0; n--, o++, t += dt, s += ds) {
            const Back& k = back_[t >> 16];
            const int32_t at = ((s >> 14) * k.near) >> 12;
            int32_t a = soft_[clip(128 + (((L - mag(sl + at)) * k.over) >> 12), 0, 256)];
            if (!solid) a = (a * comb_[least(LEVEL - 1, (k.broad * M) >> 15)][((at * M + off) >> 14) & 63]) >> 8;
            *o = (uint8_t)((*o * (256 - a)) >> 8);
          }
          return;
        }
        for (; n > 0; n--, o++, q14 += dq, s14 += ds) {
          const int32_t q = q14 >> 14, over = Q - q;  // how far it is behind the wall, and how far inside the end of the shadow
          if (q <= -128 || over <= -half || !*o) continue;
          const Back& k = back_[least(BACK - 1, (most(0, q) * far) >> 16)];
          const int32_t at = (((s14 >> 14) - sl) * k.near) >> 12, m = L - mag(sl + at);
          if (m <= -k.broad) continue;
          int32_t a = soft_[clip(128 + ((m * k.over) >> 12), 0, 256)];
          if (over < half) a = (a * soft_[128 + ((over * rq) >> 17)]) >> 8;
          if (!solid) a = (a * comb_[least(LEVEL - 1, (k.broad * M) >> 15)][((at * M + off) >> 14) & 63]) >> 8;
          if (q < 128) a = (a * (q + 128)) >> 8;
          if (brief) a = a * thin / 768;
          *o = (uint8_t)((*o * (256 - a)) >> 8);
        }
      };
      rim(in - from);
      const int32_t n = out - in + 1;
      if (n > 0 && solid) memset(o, 0, n), o += n;
      else if (n > 0) {
        int32_t t = (q14 >> 14) * far, s = s14 - sl * 16384;
        for (uint8_t* const end = o + n; o < end; o++, t += dt, s += ds) {
          const Back& k = back_[t >> 16];
          *o = (uint8_t)((*o * (256 - comb_[least(LEVEL - 1, (k.broad * M) >> 15)][((((s >> 14) * k.near >> 12) * M + off) >> 14) & 63])) >> 8);
        }
      }
      q14 += dq * n, s14 += ds * n;
      rim(to - out);
    }
  }
}
static void stand() {  // the walls themselves. Their upper edge gets all there is of both lamps, so it is a line of light wherever a shadow lies behind it
  const bool solid = bar_ >= 256;
  for (const Wall& w : wall_) {
    const bool flat = mag(w.c) >= mag(w.s);
    const int32_t M = 1048576 / (((1536 + ((w.l * 3) >> 3)) * cell_) >> 8);
    const int32_t reach = (w.l * (flat ? mag(w.c) : mag(w.s))) >> 14, mid = flat ? w.fx : w.fy, end = flat ? W : H, wide = flat ? H : W;
    const int32_t slope = flat ? w.s * 4096 / w.c : w.c * 4096 / w.s;
    for (int32_t i = most(0, (mid - reach - 128) >> 8), z = least(end - 1, (mid + reach + 128) >> 8); i <= z; i++) {
      const int32_t on = i * 256 + 128 - mid, c = (flat ? w.fy : w.fx) + ((on * slope) >> 12);
      for (int32_t j = (c >> 8) - 1; j <= (c >> 8) + 1; j++) {
        if (j < 0 || j >= wide) continue;
        const int32_t X = flat ? on : j * 256 + 128 - w.fx, Y = flat ? j * 256 + 128 - w.fy : on;
        const int32_t d = mag((Y * w.c - X * w.s) >> 14), at = (X * w.c + Y * w.s) >> 14;
        int32_t a = (clip(290 - d, 0, 256) * clip(w.l - mag(at) + 128, 0, 256)) >> 8;
        if (!solid) a = (a * comb_[M >> 8][((at * M) >> 14) & 63]) >> 8;
        const int32_t o = flat ? j * W + i : i * W + j;
        for (int32_t n = 0; n < 2; n++) lit_[n][o] = (uint8_t)(lit_[n][o] + (((255 - lit_[n][o]) * a) >> 8));
      }
    }
  }
}
static int32_t pool(int32_t v) {  // how bright a lamp is so far off, 16384 right under it
  const int32_t d = v >> 4, q = d * d, i = least(192, q >> 15);
  return fall_[i] + (((fall_[i + 1] - fall_[i]) * ((q >> 7) & 255)) >> 8);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  for (int32_t n = 0; n < 2; n++) cast(lit_[n], lamp_[n][0], lamp_[n][1]);
  stand();
  for (int32_t x = 0; x < W; x++) ga_[x] = pool(x * 256 + 128 - lamp_[0][0]), gb_[x] = pool(x * 256 + 128 - lamp_[1][0]);
  const uint8_t *A = lit_[0], *B = lit_[1];
  const int32_t even = even_, pools = 4096 - even;
  for (int32_t y = 0; y < H; y++) {
    const int32_t ya = (pool(y * 256 + 128 - lamp_[0][1]) * pools) >> 14, yb = (pool(y * 256 + 128 - lamp_[1][1]) * pools) >> 14;
    for (int32_t x = 0; x < W; x++, A++, B++) {
      const uint32_t c = ink_[0][(*A * (even + ((ga_[x] * ya) >> 14))) >> 12] + ink_[1][(*B * (even + ((gb_[x] * yb) >> 14))) >> 12];
      if (c & 0x10040100u) PFCanvas::setPixel(x, y, (uint8_t)least(255, c & 1023), (uint8_t)least(255, (c >> 10) & 1023), (uint8_t)least(255, c >> 20));
      else PFCanvas::setPixel(x, y, (uint8_t)c, (uint8_t)(c >> 10), (uint8_t)(c >> 20));
    }
  }
  PFCanvas::present();
}
}  // namespace SympatheticSwing
