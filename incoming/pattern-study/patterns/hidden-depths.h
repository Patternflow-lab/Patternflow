// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Hidden Depths
// Author:  patternflow-lab
// Lineage: original, pattern round 746; two old pieces drawn by lot and put together, a cloud that looks like nothing until it is turned the right way from round 60's RANDU Planes, and the sliced canes with a flower running all through them from round 20's Millefiori
// Twin:    incoming/pattern-study/patterns/hidden-depths.js (the JavaScript is the source of truth)
//
// The device's copy of Hidden Depths, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. About 8.1 ms a frame as it opens and 8.6 with every knob up, by a PC's
// clock beside Origin's. A picture is made over two frames, over three when a lot
// of columns are in it, so a new one comes 20 to 30 times a second. A knob that
// changes the petals has the flower drawn again, and those frames take about 30 ms.
//
// Only the knobs are floats, and libm is never called. setup() takes 264 KB from
// PFMem in twelve pieces, most of it for what each spoke meets and for which column
// every step of it sees. Nothing is allocated after that.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace HiddenDepths {
const char* NAME = "Hidden Depths";
const char* const KNOB_LABELS[4] = {"Petals", "Depth", "Twist", "Paint"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667, MOST = 80;  // a tick is in microseconds, 60 a second; columns at most
constexpr int32_t G_ = 118, GAP = 64 * 64, ROW = 3547, R_ = 25 * 64, EYE = 420;  // from flower to flower and from row to row, how far a petal reaches and how big the middle is, 64ths of an LED
constexpr int32_t DEEP_[5] = {80, 200, 420, 660, 960};  // how much further off the ground is than the flowers, 256ths, at each stop of the second knob
constexpr uint32_t PAINT[56] = {  // four sets: the ground, what the feet stand in, and for three flowers the petals, the middle, and the column in the shade and in the light
  0x140a48, 0x160a4c, 0xff2a84, 0xffd84a, 0x7a18b0, 0xb838e0, 0xffc814, 0xe83a20, 0xa80c5c, 0xf0307c, 0x20d4e4, 0xfff4d0, 0x2040c8, 0x2c84f0,
  0x06363c, 0x06303c, 0xff5438, 0xffe27a, 0x7c1460, 0xc42c6c, 0xfff0d0, 0xff8a20, 0x107880, 0x34b8a8, 0xffa8c4, 0xc02868, 0x64309c, 0xa85cd0,
  0xffe2cc, 0x340e58, 0xe41c3c, 0xffd23a, 0x7c1068, 0xc01c70, 0x1c50e0, 0xffffff, 0x2c1c94, 0x3c58e8, 0x0c9068, 0xffd23a, 0x04485c, 0x0c8c90,
  0x080318, 0x10062c, 0x7438ff, 0x58f8ff, 0x24108c, 0x3c40e8, 0x18c0ff, 0xffffff, 0x103c9c, 0x1484d0, 0xff48b8, 0xfff080, 0x6c1488, 0xb42cc0,
};
constexpr int32_t KX = 40, KY = 72, SPOKES = 4 * KX + 4 * KY, MANY = 12, STEPS = 148, LOW_ = 160;  // the lines of sight run out from the eye like spokes, 80 to the left and to the right, 144 up and down; columns at most on a spoke; LEDs at most along it; how far down anything is seen, 256ths
constexpr int32_t NO_ = 9999, CELLS = 3200, NONE = 255;  // whose side an LED sees is its place in the order
enum { FLAT, OUT_, ROUND_, BACK };
constexpr int32_t TIME[4] = {12, 54, 236, 44};

float petalsK = 0.0f, depthK = 2.0f, twistK = 0.0f, paintK = 0.06f;  // where the Lab opens them

struct Column { int32_t key, x, y, down, spin, lie, at, aa, xt, yt, rt, up, c, e; uint8_t c0, c1; bool shown; int16_t hue; };
struct Meeting { uint16_t meet, top, foot, end; int16_t way, cell; uint8_t who, light; };  // a column on a spoke
struct Wall { int32_t down, up; const uint32_t *old, *fresh; };  // what the side of a column needs, in the order
static Column col_[MOST];
static Wall wall[MOST];
static uint8_t order[MOST], top_[MOST], count_[SPOKES];
static int16_t id_[FRAME_W];
static uint8_t edge_[FRAME_W * 2];
static int16_t ATN[257], SEC[257], CHORD[26], LITE[768], FOG[257], REACH[256], SLOPE[256], FALL[256];  // the angle and the length of a slope of so many 256ths; half the round's width so far from its middle; how much light a side that faces that way gets; how dark it is so far down; and round one petal, how far it reaches, which way its edge faces and how much nearer the edge is than it looks along the ray
static int16_t COS_[SPOKES], SIN_[SPOKES], LONG_[SPOKES], DIR_[SPOKES];  // which way each spoke runs, how much of it is across or down, whichever is more, and its angle
static int32_t AWAY[SPOKES], lo_[SPOKES], hi_[SPOKES], stop_[SPOKES];  // one over how much it leans, 256ths; from where to where something is in the way; and where it is off the panel
static int8_t* EDGE = nullptr;  // one flower, a cell to every half LED: how far it is to its edge in 16ths of an LED, less inside; and how light the petal is
static uint8_t* TONE = nullptr;
static int16_t *FAR_ = nullptr, *TURN = nullptr;  // how far a cell of the drawn flower is from the middle, and at what angle, for a quarter of it
static int16_t *INTO = nullptr, *OUTOF = nullptr, *TURNED = nullptr;  // what a line meets on its way over the flower: where it goes in, where it comes out, and which way the edge faces, 512 for nothing
static Meeting* met = nullptr;
static uint8_t* SEEN = nullptr;  // which of them each LED along a spoke sees, 16 more if it is the flower and not the side
static uint32_t* px_ = nullptr;  // the picture that is being made
static uint32_t* hue = nullptr;  // the shades of each flower, and of the paint that is on its way up it
static uint32_t SIDE_[12 * 64], FACE_[12 * 16], row_[W_], ground = 0;
static int32_t RX[160], RY[160], RF[160], MET[50], *ON = nullptr;  // the edge of the flower, point by point, and what each line has met of it
static int32_t left_[W_], INV[W_], drawn = -1, n_ = 0, shown_ = 0, vx = 0, vy = 0, z_ = 0, wind = 0;
static int32_t stage = 0, cut = 0, work = 0;
static uint32_t seed = 0;
static int32_t k_[4], want[4];
static int32_t acc = 0, t_ = 0, mode = FLAT, at_ = 0, act = 0, tip = 0, from_ = 0, turn_ = 3300, from2 = 0, sweep = 1700, near_ = 256, wait_ = 999, petals_ = 5, shut = 0, ink = 0, rise = 999, how = 1, was_ = 1, mix = 256;
static bool first = true, made = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t most_(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t mag(int32_t a) { return a < 0 ? -a : a; }
static uint32_t hash(int32_t n) {
  uint32_t h = ((uint32_t)n * 374761393u) ^ 0x5bd1e995u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return h ^ (h >> 16);
}
static int32_t root(uint32_t v) {
  uint32_t r = 0;
  for (uint32_t b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return (int32_t)r;
}
static int32_t half(int32_t i) { const int32_t v = i * (2048 - i); return (int32_t)(((int64_t)v * 65536) / (5242880 - v)); }  // Bhaskara's sine, Q14, half a turn in 2048
static int32_t sine(int32_t a) { a &= 4095; return a < 2048 ? half(a) : -half(a - 2048); }
static inline uint32_t blend(uint32_t a, uint32_t b, int32_t f) {
  const uint32_t t = (uint32_t)f, u = 256 - t;
  return ((((a & 0xff00ff) * u + (b & 0xff00ff) * t) >> 8) & 0xff00ff) | ((((a & 0xff00) * u + (b & 0xff00) * t) >> 8) & 0xff00);
}
static inline uint32_t dim(uint32_t b, int32_t f) { const uint32_t t = (uint32_t)f; return ((((b & 0xff00ff) * t) >> 8) & 0xff00ff) | ((((b & 0xff00) * t) >> 8) & 0xff00); }
static inline int32_t ease(int32_t t) { return (((t * t) >> 12) * (12288 - 2 * t)) >> 12; }  // 0 to 4096 and the same back, slow at both ends

static void make() {
  for (int32_t t = 0, a = 0; t <= 256; t++) {
    while (a < 512 && sine(a) * 256 < t * sine(a + 1024)) a++;
    ATN[t] = (int16_t)a, SEC[t] = (int16_t)root((uint32_t)(65536 + t * t) * 256);
  }
  for (int32_t i = 0; i < 26; i++) CHORD[i] = i * 64 < R_ ? (int16_t)root((uint32_t)(R_ * R_ - i * i * 4096)) : 0;
  for (int32_t i = 0; i < 768; i++) LITE[i] = i < 512 ? (int16_t)(128 + ((sine(i * 16 + 1434) * 127) >> 14)) : 24;
  for (int32_t i = 0; i < 257; i++) FOG[i] = (int16_t)least(256, ((i + 768 - (((256 - i) * (256 - i) * 3) >> 8)) >> 2) + most_(0, i - 130) * 2);
  for (int32_t q = 0; q < 12; q++) {
    const int32_t set = q / 3 * 14, c = set + 2 + (q % 3) * 4;
    const uint32_t deep = PAINT[set + 1], dark = PAINT[c + 2], lit = PAINT[c + 3];
    for (int32_t i = 0; i < 64; i++) SIDE_[q * 64 + i] = i < 28 ? blend(deep, dark, i * 256 / 28) : i < 52 ? blend(dark, lit, (i - 28) * 256 / 24) : blend(lit, 0xffffff, (i - 52) * 7);
    for (int32_t i = 0; i < 16; i++) FACE_[q * 16 + i] = blend(lit, PAINT[c], 120 + i * 136 / 15);
  }
  for (int32_t j = 0, o = 0; j < 59; j++) for (int32_t i = 0; i < 59; i++, o++) {
    const int32_t x = i * 32 + 16, y = j * 32 + 16, m = most_(x, y), t = least(x, y) * 256 / m;
    FAR_[o] = (int16_t)((m * SEC[t]) >> 12), TURN[o] = y > x ? (int16_t)(1024 - ATN[t]) : ATN[t];
  }
  for (int32_t i = 0; i < SPOKES; i++) {
    const int32_t side = i < 2 * KX ? 0 : i < 2 * KX + 2 * KY ? 1 : i < 4 * KX + 2 * KY ? 2 : 3, k = side & 1 ? KY : KX, m = i - (side > 2 ? 4 * KX + 2 * KY : side > 1 ? 2 * KX + 2 * KY : side ? 2 * KX : 0) - k, s = (2 * m + 1) * 8192 / k, l = root((uint32_t)(268435456 + s * s)), f = 268435456 / l, g = (s * f) >> 14;
    LONG_[i] = (int16_t)f, AWAY[i] = 4194304 / mag(s), DIR_[i] = (int16_t)((side * 1024 + ATN[mag(s) >> 6] * (s < 0 ? -1 : 1)) & 4095);
    COS_[i] = (int16_t)(side == 0 ? f : side == 1 ? -g : side == 2 ? -f : g), SIN_[i] = (int16_t)(side == 0 ? g : side == 1 ? f : side == 2 ? -g : -f);
  }
}
static int32_t spoke(int32_t x, int32_t y) {  // which spoke a place is on
  return (mag(x) > mag(y) ? (x > 0 ? KX : 3 * KX + 2 * KY) + ((y * 1024 / x * KX) >> 10) : y > 0 ? 2 * KX + KY + ((x * -1024 / y * KY) >> 10) : 4 * KX + 3 * KY + ((x * 1024 / -y * KY) >> 10)) % SPOKES;
}

static inline int32_t count() { return 5 + ((k_[0] * (k_[0] < 0 ? 2 : 4) + 128) >> 8); }
static void begin(int32_t m) { mode = m, at_ = 0, from_ = tip, from2 = turn_; }
static void lean() {  // another way to stand
  const uint32_t r = hash((int32_t)(seed + (uint32_t)(act * 7 + 3)));
  was_ = how, how = (how + 1 + (int32_t)(r & 1)) & 3, mix = 0, act++;
  sweep = ((r >> 4) & 1 ? 1 : -1) * (1500 + (int32_t)((r >> 8) & 1023));
}
static void step() {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 3; k_[i] += e ? e : d > 0 ? 1 : 0; }
  t_++, at_++;
  if (wait_ < 999) wait_++;
  if (mix < 256) mix += 4;
  if (rise < 999) rise++;
  const int32_t n = count();
  if (n != petals_) { shut += 16; if (shut >= 256) petals_ = n; } else if (shut) shut -= 16;
  const int32_t span = TIME[mode] + (mode & 1 ? most_(0, k_[1] - 512) >> 3 : 0), e = ease(least(at_, span) * 4096 / span);  // further to fall, longer to fall
  if (mode == OUT_) tip = from_ + (((4096 - from_) * e) >> 12);
  else if (mode == BACK) tip = (from_ * (4096 - e)) >> 12;
  else if (mode == ROUND_) turn_ = from2 + ((sweep * e) >> 12), near_ = 256 - ((half((e >> 1) & 2047) * 190) >> 14);
  if (at_ < span) return;
  if (mode == FLAT) { if (act) turn_ = (int32_t)(hash((int32_t)(seed + (uint32_t)act)) & 4095); lean(); begin(OUT_); }
  else if (mode == BACK) begin(FLAT);
  else if (mode == ROUND_) begin(BACK);
  else { if (rise > 150) rise = 0, ink = (ink + 1) % 3; begin(ROUND_); }
}

void setup() {
  if (!EDGE) EDGE = (int8_t*)PFMem::alloc(G_ * G_);
  if (!TONE) TONE = (uint8_t*)PFMem::alloc(G_ * G_);
  if (!FAR_) FAR_ = (int16_t*)PFMem::alloc(2 * 59 * 59);
  if (!TURN) TURN = (int16_t*)PFMem::alloc(2 * 59 * 59);
  if (!TURNED) TURNED = (int16_t*)PFMem::alloc(4 * CELLS);
  if (!INTO) INTO = (int16_t*)PFMem::alloc(4 * CELLS);
  if (!OUTOF) OUTOF = (int16_t*)PFMem::alloc(4 * CELLS);
  if (!met) met = (Meeting*)PFMem::alloc(sizeof(Meeting) * SPOKES * MANY);
  if (!SEEN) SEEN = (uint8_t*)PFMem::alloc(SPOKES * STEPS);
  if (!ON) ON = (int32_t*)PFMem::alloc(4 * 50 * 24);
  if (!hue) hue = (uint32_t*)PFMem::alloc(4 * MOST * 34);
  if (!px_) px_ = (uint32_t*)PFMem::alloc(4 * W_ * H_);
  if (!EDGE || !TONE || !FAR_ || !TURN || !TURNED || !INTO || !OUTOF || !met || !SEEN || !px_ || !hue || !ON) return;
  if (!made) make(), made = true;
  first = true, drawn = -1, n_ = 0, shown_ = 0, stage = 0;
  acc = t_ = at_ = act = tip = from_ = from2 = shut = ink = 0;
  mode = FLAT, turn_ = 3300, sweep = 1700, near_ = 256, wait_ = rise = 999, petals_ = 5, how = was_ = 1, mix = 256;
}

void update(float dt, const InputFrame& input) {
  if (!made) return;
  float* const knob[4] = {&petalsK, &depthK, &twistK, &paintK};
  for (int i = 0; i < 4; i++) {
    const float lo = i == 0 || i == 2 ? -1.0f : 0.0f, hi = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), PFMath::ifloor(lo * 256.0f), PFMath::ifloor(hi * 256.0f));
  }
  if (first) {
    first = false, seed = esp_random();
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    petals_ = count(), at_ = 8;
  }
  if (input.btnPressed[0] && wait_ > 50) { wait_ = 0; if (mode == FLAT || mode == BACK) lean(), begin(OUT_); else begin(BACK); }
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

static void bloom() {  // draw the flower they all have, when a knob has changed it
  const int32_t n = petals_, deep = (108 * (256 - shut)) >> 8, twist = k_[2] & ~7, bend = twist * 940, now = n * 1048576 + shut * 1024 + twist;
  if (now == drawn) return;
  drawn = now;
  for (int32_t i = 0; i < 256; i++) { const int32_t c = mag(sine(i * 8 + 1024)), q = root((uint32_t)c << 14); REACH[i] = (int16_t)(256 - ((deep * (16384 - ((c + q) >> 1))) >> 14)); }
  for (int32_t i = 0; i < 256; i++) {
    const int32_t d = (REACH[(i + 2) & 255] - REACH[(i - 2) & 255]) * n * 10, a = mag(d), b = REACH[i], m = most_(a, b), t = least(a, b) * 256 / m, g = a > b ? 1024 - ATN[t] : ATN[t];  // four steps are a 64th of a turn over n
    SLOPE[i] = (int16_t)(d < 0 ? g : -g), FALL[i] = (int16_t)(sine(g + 1024) >> 6);
  }
  int8_t* const edge = EDGE;
  uint8_t* const tone = TONE;
  for (int32_t j = 0, o = 0; j < G_; j++) for (int32_t i = 0; i < G_; i++, o++) {
    const int32_t a = (j < 59 ? 58 - j : j - 59) * 59 + (i < 59 ? 58 - i : i - 59), d = FAR_[a];
    if (d > R_ + 512) { edge[o] = 127, tone[o] = 0; continue; }
    int32_t g = i < 59 ? 2048 - TURN[a] : TURN[a];
    if (j < 59) g = -g;
    const int32_t f = (((g + ((bend * d) >> 18)) * n) >> 4) & 255;
    edge[o] = (int8_t)clip(((d - ((R_ * REACH[f]) >> 8)) * FALL[f]) >> 10, -127, 127), tone[o] = (uint8_t)clip(((d - EYE) >> 5) - ((256 - REACH[f]) >> 5), 0, 15);
  }
  // What a line meets that goes past the middle so far to one side, for 64 ways it can run between a petal and the next: where it goes in and comes out, twice if it can, and which way the edge there faces. Go once round the edge of the flower and note each line it steps over
  const int32_t per = n > 5 ? 16 : 32, all = n * per;
  for (int32_t i = 0; i < all; i++) {
    const int32_t f = (i % per) * (256 / per), d = (R_ * REACH[f]) >> 8, g = i * 4096 / all - ((bend * d) >> 18);
    RX[i] = (d * sine(g + 1024)) >> 14, RY[i] = (d * sine(g)) >> 14, RF[i] = ((g + SLOPE[f]) >> 4) & 255;
  }
  for (int32_t i = 0; i < 64; i++) {
    const int32_t g = (i * 128 + 64) / (2 * n), c = sine(g + 1024), e = sine(g);
    for (int32_t j = 0; j < 50; j++) MET[j] = 0;
    int32_t d = (RX[all - 1] * c + RY[all - 1] * e) >> 14, b = (((RY[all - 1] * c - RX[all - 1] * e) >> 14) + 1568) >> 6;
    for (int32_t o = 0; o < all; o++) {
      const int32_t d1 = (RX[o] * c + RY[o] * e) >> 14, b1 = (((RY[o] * c - RX[o] * e) >> 14) + 1568) >> 6;
      if (b1 != b) {
        const int32_t v = ((d + d1) >> 1) * 256 + RF[o], hi = least(49, most_(b, b1));
        for (int32_t j = most_(0, least(b, b1) + 1); j <= hi; j++) {  // in the order the line meets them
          int32_t* const on = ON + j * 24;
          int32_t q = MET[j]++;
          for (; q && on[q - 1] > v; q--) on[q] = on[q - 1];
          on[q] = v;
        }
        b = b1;
      }
      d = d1;
    }
    for (int32_t j = 0; j < 50; j++) for (int32_t p = 0; p < 2; p++) {
      const int32_t a = p * CELLS + j * 64 + i, v = ON[j * 24 + p * 2];
      if (MET[j] < p * 2 + 2) INTO[a] = NO_, TURNED[a] = 512, OUTOF[a] = 0;
      else INTO[a] = (int16_t)(v >> 8), TURNED[a] = (int16_t)(((v & 255) - (g >> 4)) & 255), OUTOF[a] = (int16_t)(ON[j * 24 + p * 2 + 1] >> 8);
    }
  }
}
static int32_t high(int32_t h, int32_t i, int32_t j, int32_t c, uint32_t id) {  // how far down a flower has gone, 256ths of the way to the ground
  if (h == 0) return 58 + ((sine(t_ * 24 - i * 700 - j * 900) * 80) >> 14);
  if (h == 1) return c == act % 3 ? 0 : 92 + ((sine(t_ * 20 + i * 900 + c * 1500) * 40) >> 14);
  if (h == 2) return 56 + ((sine(j * 1100 + t_ * 18) * 80) >> 14);
  return 58 + ((sine(t_ * 24 + (int32_t)(id & 4095)) * 80) >> 14);
}
static inline int32_t apart(int32_t v, int32_t aa) { return (v * aa) >> 12; }  // how far from the place it all goes down to, 4096ths of what it is up close

static void plan() {  // where everything is in the next picture
  const int32_t kk = k_[1], ki = least(3, kk >> 8), full = DEEP_[ki] + (((DEEP_[ki + 1] - DEEP_[ki]) * (kk - ki * 256)) >> 8);
  bloom();
  const int32_t z = (full * tip) >> 12;  // the ground is this much further off, and the place it goes down towards
  vx = 2048 + ((sine(turn_ + 1024) * 11 * near_) >> 14), vy = 4096 + ((sine(turn_) * 20 * near_) >> 14), z_ = z;
  wind = (k_[2] * least(full, 420) * 4) >> 8;  // how far round a column is wound from top to foot, and no further than this, or the flowers spin as they rise
  const int32_t kp = (most_(0, k_[3] - 16) * 205) >> 6, gs = least(2, kp >> 8), murk = least(256, z);
  ground = blend(blend(PAINT[gs * 14], PAINT[gs * 14 + 14], kp - gs * 256), PAINT[gs * 14 + 1], murk);
  const int32_t reach = 256 + ((z * LOW_) >> 8), ra = 1048576 / reach, wide = R_ + 64;
  const int32_t j0 = most_(-9, (vy - 4096 - ((vy * reach) >> 8) - wide) / ROW), j1 = least(9, (vy - 4096 + (((8192 - vy) * reach) >> 8) + wide) / ROW), i0 = most_(-7, (vx - 2048 - ((vx * reach) >> 8) - wide) / GAP - 1), i1 = least(7, (vx - 2048 + (((4096 - vx) * reach) >> 8) + wide) / GAP);  // the seats there is any of to be seen
  int32_t n = 0;
  for (int32_t j = j0; j <= j1; j++) for (int32_t i = i0; i <= i1; i++) {
    const int32_t x = 2048 + i * GAP + (j & 1 ? GAP >> 1 : 0), y = 4096 + j * ROW, c = (((i - (j >> 1) - j) % 3) + 3) % 3;
    const uint32_t no = hash(i * 73 + j * 1031);
    const int32_t h = high(how, i, j, c, no), h0 = mix < 256 ? high(was_, i, j, c, no) : h, down = clip(h0 + (((h - h0) * mix) >> 8), 0, 156);
    const int32_t at = 256 + ((z * down) >> 8), aa = 1048576 / at, rx = x - vx, ry = y - vy;
    const int32_t xt = vx + apart(rx, aa), yt = vy + apart(ry, aa), rt = apart(R_, aa) + 32, xf = vx + apart(rx, ra), yf = vy + apart(ry, ra), rf = apart(R_, ra) + 32;
    if (most_(xt + rt, xf + rf) < 0 || least(xt - rt, xf - rf) > 4096 || most_(yt + rt, yf + rf) < 0 || least(yt - rt, yf - rf) > 8192 || n >= MOST) continue;
    const int32_t key = (int32_t)((uint32_t)(rx * rx + ry * ry) >> 2), set = ((kp + (int32_t)(no & 255)) >> 8) * 3, spin = (int32_t)((no >> 8) & 4095) + (j & 1 ? t_ : -t_) * 4, lie = spin - ((wind * down) >> 8);
    int32_t q = n;
    for (; q && col_[order[q - 1]].key > key; q--) order[q] = order[q - 1];
    order[q] = (uint8_t)n;
    Column& a = col_[n];
    a.key = key, a.x = x, a.y = y, a.down = down, a.spin = spin, a.lie = lie, a.at = at, a.aa = aa, a.xt = xt, a.yt = yt, a.rt = rt, a.c = sine(lie + 1024), a.e = sine(lie), a.hue = (int16_t)(n * 34), n++;
    a.c0 = (uint8_t)(set + ((c + ink + 2) % 3)), a.c1 = (uint8_t)(set + ((c + ink) % 3)), a.up = rise > 150 ? 999 : most_(0, rise - (int32_t)((no >> 20) & 31)) * 256 / 86;
    a.shown = yt + rt > 0 && yt - rt < 8192 && xt + rt > 0 && xt - rt < 4096;
    if (!a.shown) continue;
    const int32_t k = a.up - 256 + down, fog = (FOG[down] * murk) >> 8, f1 = least(150, fog), f2 = most_(0, fog - 160);  // the flower's paint as the depth leaves it, and the paint that is on its way up
    for (int32_t p = 0; p < 2; p++) {
      if (p ? k <= 0 : k > 103) continue;
      const int32_t o = p ? a.c1 : a.c0, st = o / 3, b = st * 14 + 2 + (o - st * 3) * 4;
      for (int32_t v = 0; v < 17; v++) hue[a.hue + p * 17 + v] = blend(blend(v < 16 ? FACE_[o * 16 + v] : PAINT[b + 1], PAINT[b + 2], f1), PAINT[st * 14 + 1], f2);
    }
  }
  n_ = n, shown_ = 0, work = petals_ * 40 + (wind ? 500 : 0);
  for (int32_t q = 0; q < n; q++) {
    const Column& a = col_[order[q]];
    wall[q] = Wall{a.down, a.up, SIDE_ + a.c0 * 64, SIDE_ + a.c1 * 64};
    if (a.shown) top_[shown_++] = (uint8_t)q;
  }
  if (z < 8) return;
  const int32_t across[4] = {4096 - vx, 8192 - vy, vx, vy};  // how far a spoke runs before it is off the panel
  for (int32_t i = 0; i < SPOKES; i++) {
    const int32_t side = i < 2 * KX ? 0 : i < 2 * KX + 2 * KY ? 1 : i < 4 * KX + 2 * KY ? 2 : 3, on = DIR_[i] > side * 1024 && DIR_[i] < side * 1024 + 512 ? side + 1 : side + 3;
    count_[i] = 0, lo_[i] = hi_[i] = 0, stop_[i] = least(across[side], (across[on & 3] * AWAY[i]) >> 8) + 64;
  }
  for (int32_t q = 0; q < n; q++) {  // the nearest first, set down on each spoke that runs into it where the spoke goes in and comes out
    const Column& a = col_[order[q]];
    const int32_t rx = a.x - vx, ry = a.y - vy, far = root((uint32_t)a.key) * 2;
    int32_t k = 0, many = SPOKES;
    if (far > R_ + 64) {  // between the two lines that touch its round
      const int32_t sn = R_ * 16384 / far, cs = root((uint32_t)(268435456 - sn * sn));
      k = spoke((rx * cs + ry * sn) >> 14, (ry * cs - rx * sn) >> 14), many = spoke((rx * cs - ry * sn) >> 14, (rx * sn + ry * cs) >> 14) - k + 1;
      if (many < 0) many += SPOKES;
    }
    for (; many > 0; many--, k = k + 1 == SPOKES ? 0 : k + 1) {
      const int32_t c = COS_[k], e = SIN_[k], w = (rx * e - ry * c) >> 14;
      if (stop_[k] < 0 || w <= -R_ || w >= R_) continue;
      const int32_t mid = (rx * c + ry * e) >> 14, f = LONG_[k], near = CHORD[mag(w) >> 6], front = apart(most_(0, ((mid - near) * f) >> 14), ra);
      if (front >= stop_[k] || (front >= lo_[k] && apart(((mid + near) * f) >> 14, a.aa) + 64 <= hi_[k])) continue;  // off the panel, or all of it behind something
      const int32_t j = ((w + R_) >> 6) * 64, way = (((DIR_[k] + a.lie) * petals_) >> 6) & 63;
      for (int32_t p = 0; p < 2; p++) {
        const int32_t o = p * CELLS + j + way, d = INTO[o];
        if (d == NO_ && (p || !wind)) break;
        const int32_t at = most_(0, ((mid + (d == NO_ ? 0 : d)) * f) >> 14), meet = wind ? most_(0, ((mid - ((near * 200) >> 8)) * f) >> 14) : at, end = d == NO_ ? 0 : ((mid + OUTOF[o]) * f) >> 14;
        const int32_t foot = wind ? front : apart(at, ra), top = apart(at, a.aa) + 64, last = most_(top, apart(most_(0, end), a.aa) - 72), lo = lo_[k], hi = hi_[k];
        if (foot >= stop_[k] || (foot >= lo && last <= hi) || count_[k] == MANY) continue;
        if (!hi) lo_[k] = foot, hi_[k] = last;
        else if (foot <= hi && last >= lo) lo_[k] = least(lo, foot), hi_[k] = most_(hi, last);
        Meeting& b = met[k * MANY + count_[k]++];
        b.who = (uint8_t)q, b.meet = (uint16_t)meet, b.top = (uint16_t)top, b.foot = (uint16_t)foot, b.end = (uint16_t)last;
        b.light = (uint8_t)LITE[TURNED[o] + (DIR_[k] >> 4)], b.way = (int16_t)(DIR_[k] + (a.spin & 4095)), b.cell = (int16_t)(p * CELLS + j);
      }
    }
  }
  const int32_t part[4] = {(32 - vx) & 63, (32 - vy) & 63, (vx - 32) & 63, (vy - 32) & 63};  // the LEDs are this much off whole steps from the eye
  for (int32_t i = 0; i < SPOKES; i++) {  // from the furthest to the nearest
    if (stop_[i] < 0) continue;
    const int32_t side = i < 2 * KX ? 0 : i < 2 * KX + 2 * KY ? 1 : i < 4 * KX + 2 * KY ? 2 : 3, all = least(STEPS, (stop_[i] >> 6) + 1), f = 63 - part[side];
    work += count_[i];
    uint8_t* const o = SEEN + i * STEPS;
    for (int32_t d = 0; d < all; d++) o[d] = (uint8_t)NONE;
    for (int32_t c = count_[i] - 1; c >= 0; c--) {
      const Meeting& b = met[i * MANY + c];
      const int32_t d0 = (b.foot + f + 1) >> 6, d1 = least(all, (b.top + f) >> 6), d3 = least(all, (b.end + f) >> 6);
      for (int32_t d = d0; d < d1; d++) o[d] = (uint8_t)c;
      for (int32_t d = most_(0, (b.top + f) >> 6); d < d3; d++) o[d] = (uint8_t)(c + 16);
    }
  }
}
static void paint(int32_t y0, int32_t y1) {
  const int32_t zi = z_ > 7 ? 1048576 / z_ : 0, wound = wind, n = petals_, vx_ = vx;
  const int8_t* const edge = EDGE;
  const uint8_t *const tone = TONE, *const seen = SEEN;
  const Meeting* const all = met;
  const int16_t* const turned = TURNED;
  for (int32_t x = 0; x < W_; x++) INV[x] = 4194304 / most_(8, mag(x * 64 + 32 - vx_));
  const auto look = [=](uint32_t* out, int32_t x, int32_t k, int32_t m, int32_t inv) {  // whose side an LED sees, and how light it is
    const int32_t c = seen[k * STEPS + (m >> 6)];
    if (c == NONE) return;
    const Meeting& b = all[k * MANY + (c & 15)];
    const Wall& a = wall[b.who];
    id_[x] = b.who;
    if (c > 15) { out[x] = a.old[24]; return; }
    const int32_t deep = clip(((((b.meet * inv) >> 10) - 4096) * zi) >> 16, a.down, 256);
    int32_t li = b.light;
    if (wound) {  // it has turned by the time the line gets there
      li = LITE[turned[b.cell + ((((b.way - ((wound * deep) >> 8)) * n) >> 6) & 63)] + (DIR_[k] >> 4)];
    }
    out[x] = (a.up > 256 - deep ? a.fresh : a.old)[clip((((256 - FOG[deep]) * (66 + li)) >> 10) - (most_(0, 24 - deep + a.down) >> 1), 0, 63)];
  };
  for (int32_t y = y0; y < y1; y++) {
    const int32_t Y = y * 64 + 32, ey = Y - vy, my = mag(ey), iy = 4194304 / most_(8, my);
    uint32_t* const out = px_ + y * W_;
    int32_t edges = 0;
    for (int32_t x = 0; x < W_; x++) out[x] = ground, left_[x] = 256, id_[x] = NONE;
    if (zi) {  // whose side: the spokes that run more across than down to the left, the ones that run more down, and the ones to the right
      const int32_t xl = clip((vx_ - my + 31) >> 6, 0, W_), xr = clip((vx_ + my + 31) >> 6, xl, W_), dy = (ey > 0 ? -KY : KY) * iy, ky = ey > 0 ? 2 * KX + KY : 4 * KX + 3 * KY;
      for (int32_t x = 0; x < xl; x++) look(out, x, 3 * KX + 2 * KY + ((-ey * KX * INV[x]) >> 22), vx_ - x * 64 - 32, INV[x]);
      for (int32_t x = xl; x < xr; x++) look(out, x, ky + (((x * 64 + 32 - vx_) * dy) >> 22), my, iy);
      for (int32_t x = xr; x < W_; x++) look(out, x, KX + ((ey * KX * INV[x]) >> 22), x * 64 + 32 - vx_, INV[x]);
    }
    for (int32_t i = 0; i < shown_; i++) {  // the flowers
      const int32_t q = top_[i];
      const Column& a = col_[order[q]];
      const int32_t dy = mag(Y - a.yt);
      if (dy >= a.rt) continue;
      const int32_t at = a.at, aa = a.aa, c = a.c, e = a.e, wide = apart(CHORD[least(25, (dy * at) >> 14)], aa) + 40, xs = most_(0, (a.xt - wide + 31) >> 6), xe = least(W_ - 1, (a.xt + wide - 32) >> 6);
      const int32_t lx = (xs * 64 + 32 - a.xt) * at, ly = (Y - a.yt) * at, du = (at * c) >> 8, dv = (at * e) >> 8, far = least(126, (at >> 5) + 6), k = a.up - 256 + a.down, part = k * 256 / 103, old = ((256 - part) >> 2) * ((256 - part) >> 2), young = (part >> 2) * (part >> 2);
      const bool fresh = k > 103, both = k > 0 && !fresh;
      const uint32_t *const paint_ = hue + a.hue, *const now = paint_ + (fresh ? 17 : 0);
      int32_t u = ((lx >> 4) * c - (ly >> 4) * e) >> 10, v = ((lx >> 4) * e + (ly >> 4) * c) >> 10;
      for (int32_t x = xs; x <= xe; x++, u += du, v += dv) {
        if (id_[x] < q) continue;  // something nearer is in the way
        const int32_t o = ((v >> 13) + 59) * G_ + (u >> 13) + 59, g = edge[o];
        if (g > far) continue;
        const int32_t tn = tone[o], rem = left_[x];
        uint32_t col = now[tn];
        if (!tn || both) {  // in the middle of it, or the new paint is opening inside it, a small flower of its own
          const int32_t d2 = (u >> 10) * (u >> 10) + (v >> 10) * (v >> 10), p = fresh || (both && g < 0 && d2 * old < g * g * young) ? 17 : 0;
          col = paint_[p + tn];
          if (d2 < 14000) col = blend(paint_[p + 16], col, clip((((d2 - 11025) * 5 * aa) >> 18) + 128, 0, 256));
        }
        if (g < -far && rem == 256) { out[x] = col, id_[x] = -1; continue; }
        int32_t f = 256;
        if (g >= -far) {  // near enough to the edge to work it out between four cells
          const int32_t u1 = u - 4096, v1 = v - 4096, fu = (u1 >> 5) & 255, fv = (v1 >> 5) & 255;
          const int8_t* const o1 = edge + ((v1 >> 13) + 59) * G_ + (u1 >> 13) + 59;
          const int32_t g0 = o1[0] * 256 + (o1[1] - o1[0]) * fu, g1 = o1[G_] * 256 + (o1[G_ + 1] - o1[G_]) * fu;
          f = clip(128 - (((g0 + (((g1 - g0) * fv) >> 8)) * aa) >> 16), 0, 256);
        }
        const int32_t m = (f * rem) >> 8;
        if (!m) continue;
        if (rem == 256) row_[x] = 0, edge_[edges++] = (uint8_t)x;
        row_[x] += dim(col, m), left_[x] = rem - m;
        if (rem - m < 6) left_[x] = 0, id_[x] = -1;
      }
    }
    for (int32_t i = 0; i < edges; i++) { const int32_t x = edge_[i]; out[x] = row_[x] + dim(out[x], left_[x]); }  // behind the edges of the flowers
  }
}

static void show() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const uint32_t* o = px_;
  for (int32_t y = 0; y < H_; y++) for (int32_t x = 0; x < W_; x++, o++) PFCanvas::setPixel(x, y, (uint8_t)(*o >> 16), (uint8_t)(*o >> 8), (uint8_t)*o);
  PFCanvas::present();
}

void draw() {  // a picture takes two frames, or three when there is a lot in it, and shows when all of it is there
  if (!made) { PFCanvas::setFrame(FRAME_W, FRAME_H); PFCanvas::present(); return; }
  if (!n_) plan(), paint(0, H_), show();
  else if (stage == 2) paint(cut, H_), show(), stage = 0;
  else {
    show();
    if (stage) { paint(0, 64), cut = 64, stage = 2; return; }
    plan();
    if (work > 1450) stage = 1;
    else paint(0, 42), cut = 42, stage = 2;
  }
}
}  // namespace HiddenDepths
