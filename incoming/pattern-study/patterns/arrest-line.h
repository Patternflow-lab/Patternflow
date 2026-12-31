// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Arrest Line
// Author:  patternflow-lab
// Lineage: original, pattern round 807, sheet 809. A wave that is held where a
//          front has passed, as ripples are in a melt that sets. From memory
// Twin:    incoming/pattern-study/patterns/arrest-line.js (the JavaScript is the source of truth)
//
// The device's copy of Arrest Line, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it into
// Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The wave goes on in whole numbers at every LED that is loose, in steps
// of a sixtieth of a second or a little under, two of them to a frame at 30
// frames a second. Where the seams run and how hard the two swells push is
// worked out at 561 places and drawn out between them, and a row that is held
// all the way across is passed over. How high the LEDs stand takes 16 KB, and
// the rest of what is kept, 80 KB, comes from PFMem in setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace ArrestLine {
const char* NAME = "Arrest Line";
const char* const KNOB_LABELS[4] = {"Turn", "Hold", "Reach", "Seams"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H;
constexpr float LOW_[4] = {0.0f, 0.0f, 0.0f, 0.06f}, TOP_[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // where the four knobs end
constexpr int32_t GLIDE = 41;  // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
constexpr int32_t STEP = 132;  // the longest step the wave takes, 7680 to a second. A frame is cut into as few even steps as go into it
constexpr int32_t NX = 17, NY = 33, NN = NX * NY;  // where the seams run is worked out at every fourth LED
constexpr int32_t THICK = 5, OUT = 2, SINK = 13;  // how much of the swing is lost in a sixtieth of a second, 256 to all, and at the rim, 4 to all, and how hard an LED is drawn back to level, 2048 to all
constexpr int32_t LONG[2] = {4681, 3745}, PUSH[2] = {660, 80}, BEAT[2] = {18, 15};  // the two swells that keep it moving: how far round they are from one LED to the next and how hard they push, and how fast they go round, 65536 to a turn
constexpr int32_t ROUND[2] = {3100, -2225}, AWAY[2] = {1360, 1840};  // how fast the places they come from go round and how far off they are, 16 to an LED
constexpr int32_t PACE = 1100, GRIP = 60, EVEN = 19, HOME = 65;  // how far the seams go in a 120th of a second where it is calm, 1048576 from one to the next, how much of that is lost where it is rough, 256 to all, and how they are kept in line
constexpr int32_t COUNT[3] = {1229, 2700, 800}, HOLD[3] = {34078, 15073, 4260};  // how many seams there are in the length of the panel, 1024 to one, how many more with K4 up and, 4096 to as many again, with K1 up, and half of how much of the way between two of them is loose with K2 down, where it opens and up, 65536 to all
constexpr int32_t BEND[2] = {2304, 11264}, NODES = 8, SLIDE = 6;  // how far a seam reaches up and down, 256 to an LED, with K3 down and how much further up there, and how far that carries its folds along it, 4 to one
constexpr int32_t LAST = 896, HARD = 1600, BROAD = 8;  // how long a knock takes, how hard it is and how broad
constexpr int32_t KNOCKS = 4, SPLIT[2] = {2304, 7936}, GAP[2] = {6, 15000}, OVER = 14080;  // how long a split takes to open and to close again, how wide it gets and when it is over right across the panel
constexpr int32_t COLD[4][3] = {{26, 8, 40}, {120, 70, 120}, {235, 175, 180}, {255, 246, 236}}, HOT[4][3] = {{0, 0, 0}, {0, 14, 100}, {24, 60, 255}, {150, 200, 255}};
constexpr int32_t CREST[2] = {240, 220};  // how much light a crest takes from how high it is, and how much of it stays dark
constexpr int32_t LAMP[2] = {845, 1306};  // which way the light falls, 1024 to one

float turnK = 0.0f, holdK = 2.0f, reachK = 0.0f, seamsK = 0.06f;  // where the Lab opens them

struct Split { int32_t t, p, d[NN], w[NN]; };  // how long ago it was knocked open, along which line, how far off every place is and how wide it stands there
struct Kept {  // what is too large to lie in the internal memory
  int16_t v[W * H], m[W * H], age[W * H];
  int32_t d[NN], was[NN], seam[NN], edge[NN], far[2][NN];
  Split split[KNOCKS];
};
static Kept* keep_ = nullptr;
static int16_t u_[W * H], push_[2][256], soft_[1024], lie_[512], bump_[BROAD * BROAD];
static uint8_t some_[H + 1];  // whether anything in a row is loose
static uint32_t seed_, cold_[640], hot_[512];
static int32_t k_[4], on_, part_, left_, clock_, next_, sway_[NODES][4], bend_[NODES], beat_[2], force_[NN], bar_[3][W + 2], from_[2], live_, hit_, hx_, hy_;

static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int16_t trim(int16_t v, int16_t a, int16_t b) {  // the same for a number that fits in 16 bits
  v = v < a ? a : v;
  return v > b ? b : v;
}
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t wide(int64_t a, int64_t b, int32_t k) { return (int32_t)((a * b) >> k); }  // a product too large for 32 bits, and down again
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
static inline int32_t turn(int32_t rate) { return (int32_t)(((uint32_t)clock_ * (uint32_t)rate) >> 16); }  // where something is that goes round so fast, 65536 to a turn
static inline int32_t root(int32_t n, int32_t r) {  // from a guess that is not far off
  for (int32_t i = 0; i < 4; i++) r = (r + n / r) >> 1;
  return r;
}
static uint32_t tone(const int32_t ink[4][3], int32_t i) {
  const int32_t j = least(2, i * 3 / 512), f = i * 3 - j * 512;
  uint32_t all = 0;
  for (int32_t z = 0; z < 3; z++) all |= (uint32_t)(ink[j][z] + (((ink[j + 1][z] - ink[j][z]) * f) >> 9)) << (8 * z);
  return all;
}

static void reach(int32_t* from, int32_t x, int32_t y, bool anew) {  // how far every fourth LED is from there, 16 to an LED
  int32_t r = 0;
  for (int32_t j = 0, q = 0; j < NY; j++) for (int32_t i = 0; i < NX; i++, q++) {
    const int32_t p = i * 64 - x, w = j * 64 - y, n = p * p + w * w + 1;
    if (anew) r = root(n, q ? most(16, i ? r : from[q - NX]) : most(mag(p), mag(w)) + 16);
    else r = from[q], r = (r + n / r) >> 1;  // it was much the same a frame ago
    from[q] = r;
  }
}

static inline void line(const int32_t* z, int32_t y, int32_t* out) {  // one row of LEDs between the places above and below it, four times as large
  const int32_t *const j = z + (y >> 2) * NX, w = y & 3;
  for (int32_t i = 0, a = j[0] * (4 - w) + j[NX] * w; i < 16; i++) {
    const int32_t b = j[i + 1] * (4 - w) + j[NX + i + 1] * w, d = (b - a) >> 2;
    out[i * 4] = a, out[i * 4 + 1] = a + d, out[i * 4 + 2] = a + 2 * d, out[i * 4 + 3] = a + 3 * d;
    a = b;
  }
}

static bool hold(int16_t* __restrict m, int16_t* __restrict age, int16_t* __restrict v, const int16_t* __restrict r, const int16_t* __restrict far, const int32_t* __restrict e, int16_t live, int16_t fade) {
  int16_t any = 0;
  for (int32_t x = 0; x < W; x++) {
    const int16_t f = trim((int16_t)((far[x] * (int16_t)(e[x] >> 2)) >> 9), 0, 256);
    m[x] = f, any |= f;
  }
  for (int32_t x = 0; x < W; x++) {
    const int16_t g = trim((int16_t)(((int16_t)(((uint16_t)r[x] >> 1) - live) * fade) >> 15), 0, 255);
    const int32_t h = g * g;
    age[x] = (int16_t)(166 + ((h + (h >> 3)) >> 8));  // how warm it is, most where it has only just stopped
  }
  for (int32_t x = 0; x < W; x++) v[x] = m[x] ? v[x] : (int16_t)0;
  return any != 0;
}

static void spread(int32_t much) {  // and at every LED between
  Kept& s = *keep_;
  const int16_t fade = (int16_t)(16777216 / most(1024, 65536 - 2 * live_)), live = (int16_t)(live_ >> 2);
  int32_t p[W], e[W], w[W];
  int16_t r[W], far[W], d[W];
  for (int32_t y = 0; y < H; y++) {
    line(s.seam, y, p), line(s.edge, y, e);
    for (int32_t x = 0; x < W; x++) r[x] = (int16_t)(p[x] >> 2);  // how far off the middle of a seam it is
    for (int32_t x = 0; x < W; x++) far[x] = (int16_t)(live - mag((int16_t)(r[x] >> 2)));  // and how far inside it
    for (const Split& g : s.split) if (g.t < OVER) {
      const int32_t* const j = g.w + (y >> 2) * NX;
      int32_t any = 0;
      for (int32_t i = 0; i < 2 * NX; i++) any |= j[i];
      if (!any) continue;  // it does not reach this row
      line(g.w, y, w);
      const int16_t at = (int16_t)g.p;
      for (int32_t x = 0; x < W; x++) d[x] = (int16_t)((w[x] >> 4) - mag((int16_t)((int16_t)(r[x] - at) >> 2)));
      if (g.t < 2 * SPLIT[0]) for (int32_t x = 0, q = y * W; x < W; x++, q++) if (d[x] > 0 && live <= mag(r[x] >> 2)) u_[q] = (int16_t)(u_[q] - ((u_[q] * much) >> 10));  // what stood there goes flat as it comes open
      for (int32_t x = 0; x < W; x++) far[x] = far[x] > d[x] ? far[x] : d[x];
    }
    some_[y] = hold(s.m + y * W, s.age + y * W, s.v + y * W, r, far, e, (int16_t)(live_ >> 1), fade);
  }
}

static void map_(int32_t n) {  // where the seams are now, and what lies between them, at every fourth LED
  Kept& s = *keep_;
  int32_t *const d = s.d, *const was = s.was, *const seam = s.seam;
  const int32_t k1 = k_[0], k2 = k_[1], k3 = k_[2], k4 = k_[3];
  int32_t sum = 0;
  for (int32_t q = 0; q < NN; q++) was[q] = d[q];
  for (int32_t j = 0, q = 0; j < NY; j++) for (int32_t i = 0; i < NX; i++, q++) {  // a seam goes slower where it is rough
    const int16_t* const v = s.v + least(H - 1, j * 4) * W + least(W - 4, i * 4);
    const int32_t rough = least(256, (mag(v[0]) + mag(v[1]) + mag(v[2]) + mag(v[3])) >> 5), c = was[q];
    const int32_t pull = (i ? was[q - 1] : c) + (i < NX - 1 ? was[q + 1] : c) + (j ? was[q - NX] : c) + (j < NY - 1 ? was[q + NX] : c) - 4 * c;
    d[q] = c + ((n * (((PACE * (65536 - rough * GRIP)) >> 16) + ((pull * EVEN) >> 10))) >> 6);
    sum += d[q];
  }
  const int32_t mean = sum / NN, back = mean >= 1048576 ? 1048576 : 0;
  for (int32_t q = 0; q < NN; q++) d[q] -= back + ((((d[q] - mean) >> 6) * n * HOME) >> 16);
  const int32_t co = sine(16384 + (k1 >> 2)), si = sine(k1 >> 2), thick = 4096 + ((COUNT[2] * si) >> 14);  // K1 turns them a quarter round
  const int32_t count = ((COUNT[0] + wide(k4 - 3932, COUNT[1] * 1090, 26)) * thick) >> 12, fold = (int32_t)(((uint32_t)k3 * (uint32_t)(8192 - (k3 >> 4))) >> 16), deep = BEND[0] + ((BEND[1] * fold) >> 12), half = k2 >> 2;
  const bool anew = !live_;
  live_ = half < 32768 ? HOLD[0] - (((HOLD[0] - HOLD[1]) * (half >> 3)) >> 12) : HOLD[1] - (((HOLD[1] - HOLD[2]) * ((half - 32768) >> 3)) >> 12);
  const int32_t own = 3441 + ((6390 * (k3 >> 4)) >> 12), drift = 8847 - ((2949 * (k3 >> 4)) >> 12);
  for (int32_t i = 0; i < NODES; i++) {  // 16384 to one
    const int32_t* const g = sway_[i];
    const int32_t a = sine((g[0] + turn(g[1])) & 65535), b = sine((g[2] + turn(g[3])) & 65535);
    bend_[i] = (i & 1 ? own : -own) + ((a * drift) >> 14) + ((b * 2949) >> 14);
  }
  const int32_t step = 3855 - ((900 * (k3 >> 4)) >> 12), off = (int32_t)(((uint32_t)clock_ * 3u + (uint32_t)(SLIDE * (k3 >> 2))) & 524287u), tilt = 1024 + ((sine(turn(3828) & 65535) * 1229) >> 14);  // how far along it every LED is, 65536 from one bend to the next
  for (int32_t j = 0, q = 0; j < NY; j++) for (int32_t i = 0; i < NX; i++, q++) {
    const int32_t x = i * 4 - 8, y = j * 4 - 64, on = (x * co + y * si) >> 6, over = (y * co - x * si) >> 6;  // along a seam and across it, 256 to an LED
    const int32_t at = (on * 20 + over * 9) * step / 5120 + off + 2097152, e = (at >> 16) & 7, f = (at & 65535) >> 4, g = (((f * f) >> 12) * (12288 - 2 * f)) >> 12;
    const int32_t up = bend_[e] + (((bend_[(e + 1) & 7] - bend_[e]) * g) >> 12);
    seam[q] = ((count * (over + ((deep * up) >> 14) + ((on * tilt) >> 12))) >> 9) - (d[q] >> 4);
  }
  for (int32_t j = 0, q = 0; j < NY; j++) for (int32_t i = 0; i < NX; i++, q++) {  // how steep it is there, and from that how quickly an edge is over: four LEDs
    const int32_t a = mag(seam[i < NX - 1 ? q + 1 : q] - seam[i ? q - 1 : q]), b = mag(seam[j < NY - 1 ? q + NX : q] - seam[j ? q - NX : q]);
    s.edge[q] = 2097152 / most(1600, most(a, b) + ((least(a, b) * 3) >> 3));
  }
  for (int32_t i = 0; i < 2; i++) {  // the two swells come from places that go round outside the panel
    const int32_t w = (from_[i] + turn(ROUND[i])) & 65535;
    reach(s.far[i], 512 + ((sine((w + 16384) & 65535) * AWAY[0]) >> 14), 1024 + ((sine(w) * AWAY[1]) >> 14), anew);
  }
  const int32_t broad = least(GAP[1], count * GAP[0]);
  for (Split& g : s.split) if (g.t < OVER) {  // it opens where it was knocked first and further off a little later
    for (int32_t q = 0; q < NN; q++) {
      const int32_t w = g.t - ((g.d[q] * 13) >> 3);
      g.w[q] = w <= 0 ? 0 : w < SPLIT[0] ? broad * w / SPLIT[0] : most(0, broad * (SPLIT[0] + SPLIT[1] - w) / SPLIT[1]);
    }
    g.t += n;
  }
  spread(least(512, n));
}

static int32_t* lift(int32_t y) {  // how high a row stands, and a little of where it is going
  int32_t* const g = bar_[y % 3];
  const int16_t *const u = u_ + y * W, *const v = keep_->v + y * W;
  for (int32_t x = 0; x < W; x++) g[x + 1] = u[x] * 4 + ((v[x] * 3) >> 3);
  g[0] = g[1], g[W + 1] = g[W];
  return g;
}

static void pull(int16_t* __restrict u, int16_t* __restrict v, const int16_t* __restrict m, const int32_t* __restrict up, const int32_t* __restrict g, const int32_t* __restrict down, const int32_t* __restrict f, int16_t t) {
  for (int32_t x = 0; x < W; x++) {
    const int16_t c = v[x], by = (int16_t)((((g[x] + g[x + 2] + up[x + 1] + down[x + 1] - 4 * g[x + 1]) >> 2) - ((c * THICK) >> 8) - ((u[x] * SINK) >> 11) + (f[x] >> 2) + 8) >> 4);
    const int16_t z = (int16_t)clip(c + ((by * t) >> 3), -32000, 32000);
    const int16_t to = (int16_t)((z * m[x]) >> 8);
    v[x] = to, u[x] = (int16_t)clip(u[x] + ((to * t + 256) >> 9), -30000, 30000);
  }
}

static void move(int32_t n) {  // every LED is pulled along by the four beside it, but for those that are held
  Kept& s = *keep_;
  const auto rim = [&s](int32_t q) { s.v[q] = (int16_t)(s.v[q] - ((s.v[q] * OUT) >> 2)); };  // what runs up to the rim of the panel leaves it
  for (int32_t left = (n + STEP - 1) / STEP; left > 0; left--) {
    const int32_t t = n / left;
    n -= t, clock_ = (int32_t)((uint32_t)clock_ + (uint32_t)t);
    for (int32_t i = 0; i < 2; i++) beat_[i] = (beat_[i] + BEAT[i] * t) & 65535;
    for (int32_t q = 0; q < NN; q++) force_[q] = push_[0][((s.far[0][q] * LONG[0] - beat_[0] * 16) >> 12) & 255] + push_[1][((s.far[1][q] * LONG[1] - beat_[1] * 16) >> 12) & 255];
    if (hit_) {  // a knock comes on and goes off again
      const int32_t now = ((hit_ * (LAST - hit_)) >> 10) * t;
      hit_ = most(0, hit_ - t);
      for (int32_t y = most(0, hy_ - BROAD); y <= least(H - 1, hy_ + BROAD); y++) for (int32_t x = most(0, hx_ - BROAD); x <= least(W - 1, hx_ + BROAD); x++) {
        const int32_t w = (x - hx_) * (x - hx_) + (y - hy_) * (y - hy_), q = y * W + x;
        if (w < BROAD * BROAD && s.m[q]) s.v[q] = (int16_t)clip(s.v[q] + ((bump_[w] * now) >> 13), -32000, 32000);
      }
    }
    const int32_t *up = lift(0), *g = up;
    int32_t f[W];
    for (int32_t y = 0, q = 0; y < H; y++, q += W) {
      const bool idle = !some_[y];
      const int32_t* const down = y == H - 1 ? g : idle && !some_[y + 1] && (y == H - 2 || !some_[y + 2]) ? bar_[(y + 1) % 3] : lift(y + 1);
      if (idle) {
        up = g, g = down;
        continue;
      }
      if (!(y & 1) || !some_[y - 1]) line(force_, y & ~1, f);
      pull(u_ + q, s.v + q, s.m + q, up, g, down, f, (int16_t)t);
      rim(q), rim(q + W - 1);
      if (!y || y == H - 1) for (int32_t x = 1; x < W - 1; x++) rim(q + x);
      up = g, g = down;
    }
  }
}

void setup() {
  if (!keep_) keep_ = (Kept*)PFMem::alloc(sizeof(Kept));
  if (!keep_) return;
  Kept& s = *keep_;
  seed_ = esp_random();
  on_ = part_ = left_ = next_ = live_ = hit_ = hx_ = hy_ = 0;
  k_[0] = k_[2] = beat_[0] = beat_[1] = 0, k_[1] = 131072, k_[3] = 3932;
  for (int32_t q = 0; q < W * H; q++) u_[q] = s.v[q] = 0;
  for (int32_t q = 0; q < NN; q++) s.d[q] = 0;
  for (int32_t i = 0; i < 256; i++) for (int32_t j = 0; j < 2; j++) push_[j][i] = (int16_t)((sine(i * 256) * PUSH[j]) >> 14);
  for (int32_t i = 0; i < 1024; i++) {  // a slope, 1024 to one, and how much light it takes, short of 1024
    const int32_t l = (i - 512) * 16;
    soft_[i] = (int16_t)(l * 1024 / root(1048576 + l * l, 1024 + mag(l)));
  }
  for (int32_t i = 0; i < 512; i++) lie_[i] = (int16_t)((soft_[(i >> 1) + 384] * 164) >> 10);
  for (int32_t i = 0; i < 640; i++) cold_[i] = tone(COLD, clip(i - 64, 0, 512));
  for (int32_t i = 0; i < 512; i++) hot_[i] = tone(HOT, clip(((soft_[i + 256] * CREST[0]) >> 8) - CREST[1], 0, 512));
  for (int32_t i = 0; i < NODES; i++) {
    int32_t* const g = sway_[i];
    g[0] = deal(65536), g[1] = 355 + deal(425), g[2] = deal(65536), g[3] = 155 + deal(140);
  }
  for (Split& g : s.split) g.t = 65536;
  from_[0] = deal(65536), from_[1] = deal(65536), clock_ = deal(65536) * 1024;
  for (int32_t i = 0; i < BROAD * BROAD; i++) bump_[i] = (int16_t)((BROAD * BROAD - i) * (BROAD * BROAD - i) * HARD / (BROAD * BROAD * BROAD * BROAD));
  for (int32_t i = 0; i < 260; i++) map_(256), move(256);
}

void update(float dt, const InputFrame& input) {
  if (!keep_) return;
  Kept& s = *keep_;
  float* const knob[4] = {&turnK, &holdK, &reachK, &seamsK};
  const int32_t us = clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  part_ += us * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second, however long the frames are
  part_ -= t * 15625;
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], LOW_[i], TOP_[i], (TOP_[i] - LOW_[i]) / 48.0f);
    const int32_t to = PFMath::ifloor((*knob[i] < LOW_[i] ? LOW_[i] : *knob[i] > TOP_[i] ? TOP_[i] : *knob[i]) * 65536.0f + 0.5f), d = to - k_[i];
    if (d) k_[i] = !on_ || mag(d) < 128 ? to : k_[i] + d * t / (t + GLIDE);
  }
  on_ = 1;
  if (input.btnPressed[1]) {
    Split& g = s.split[next_];
    int32_t x = 0, y = 0, q = 0;
    for (int32_t i = 0; i < 12; i++) {
      x = 2 + deal(NX - 4), y = 4 + deal(NY - 8), q = y * NX + x;
      if (mag((s.seam[q] & 65535) - 32768) < 9000) break;  // well inside what is held
    }
    next_ = (next_ + 1) % KNOCKS, g.t = 0, g.p = s.seam[q] & 65535, hit_ = s.m[y * 4 * W + x * 4] ? LAST : 0, hx_ = x * 4, hy_ = y * 4;
    reach(g.d, x * 64, y * 64, true);
  }
  left_ += us * 24;
  const int32_t n = left_ / 3125;  // 7680 to a second
  left_ -= n * 3125;
  map_(n), move(n);
}

static inline uint32_t lay(uint32_t c, uint32_t h, uint32_t f) {  // so much of the second in the first, 256 to all
  return ((((c & 0xff00ff) * (256 - f) + (h & 0xff00ff) * f) >> 8) & 0xff00ff) | ((((c & 0xff00) * (256 - f) + (h & 0xff00) * f) >> 8) & 0xff00);
}

static void light(const int16_t* __restrict u, const int16_t* __restrict up, const int16_t* __restrict down, int16_t* __restrict out) {  // how much of the light each LED of a row takes
  int32_t a[W];
  a[0] = u[1] - u[0], a[W - 1] = u[W - 1] - u[W - 2];
  for (int32_t x = 1; x < W - 1; x++) a[x] = u[x + 1] - u[x - 1];
  for (int32_t x = 0; x < W; x++) out[x] = trim((int16_t)((((int16_t)(a[x] >> 1) * (int16_t)LAMP[0] - (int16_t)((down[x] - up[x]) >> 1) * (int16_t)LAMP[1]) >> 14) + 256), 0, 511);
}

void draw() {  // how the light falls on what is held, and the crests of what is not
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (keep_) for (int32_t y = 0; y < H; y++) {
    const int16_t *const u = u_ + y * W, *const m = keep_->m + y * W, *const age = keep_->age + y * W;
    int16_t l[W];
    light(u, y ? u - W : u, y < H - 1 ? u + W : u, l);
    for (int32_t x = 0; x < W; x++) {
      const uint32_t c = lay(cold_[age[x] + lie_[l[x]]], hot_[(u[x] >> 7) + 256], (uint32_t)m[x]);
      PFCanvas::setPixel(x, y, (uint8_t)c, (uint8_t)(c >> 8), (uint8_t)(c >> 16));
    }
  }
  PFCanvas::present();
}
}  // namespace ArrestLine
