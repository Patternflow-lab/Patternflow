// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Beats Me
// Author:  patternflow-lab
// Lineage: original, pattern round 700; three kinds that beat each other in a ring, as in rock, paper, scissors (May and Leonard's equations, spread over a sheet)
// Twin:    incoming/pattern-study/patterns/beats-me.js (the JavaScript is the source of truth)
//
// The device's copy of Beats Me, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. The colours are worked out at 34 by 66 nodes,
// one at every second LED. A tick is a thirtieth of a second and takes half of
// them, the black squares of a chessboard and then the white, in place. A node
// works three numbers on from itself, its four neighbours and the one that
// eats it, and goes a little darker or, if it has changed hands, bright. A turn
// of Reach runs four ticks in one for most of a second. To draw, the four LEDs
// between four nodes share the work: where all four wear one colour they are a
// few additions and one look into a table, and where they do not (one square in
// five) the seam is found for each LED. In mirrors, and in the far half of
// Reach, each LED looks somewhere else. Where is kept, and worked out again
// only while one of the two is turned. The ten seconds the colours have been
// at it before anyone looks are run by the first update(). PFMem gives 28 KB.
// No libm, and nothing allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace BeatsMe {
const char* NAME = "Beats Me";
const char* const KNOB_LABELS[4] = {"Order", "Reach", "Linger", "Mirror"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t NX = 34, NY = 66, N = NX * NY;  // the colours are fought out at every second LED, one node past each edge
constexpr int32_t TICK = 33333;                   // microseconds, 30 ticks a second; in each every other node has its turn, as on the black squares of a chessboard and then the white
constexpr int32_t ONE = 16384;                    // a node that is all one colour
constexpr int32_t PACE = 120;                     // how fast one colour eats the next, Q10 a turn
constexpr int32_t EAT = 13;                        // how hard the one that eats it wears a colour down, in quarters: at 16 the hooks turn for ever as they are, at 12 they fall to pieces
constexpr int32_t WIND = 16;                      // how hard the wind blows, Q10 a turn
constexpr int32_t THIN = 320;                     // a colour thinner than this dies out
constexpr int32_t HOLD = 22;                      // how hard the order holds a node it has reached
constexpr int32_t TOP = 60000;                    // how light a colour arrives, of 65535
// each colour from what is left of it when it is eaten to its own front: night, rose, silver
static const uint32_t ENAMEL[15] = {
  0x02030a, 0x06142c, 0x0c3058, 0x2c80b0, 0xd8fcff,
  0x120610, 0x582040, 0xc85c80, 0xffc0b8, 0xfffcf4,
  0x0a0c1c, 0x303c68, 0x7c94bc, 0xd4e8f8, 0xffffff,
};
static const int32_t COS[4] = {11585, 13255, 14189, 15137}, SINE[4] = {11585, 9630, 8192, 6270};  // the second mirror, an eighth, a tenth, a twelfth and a sixteenth of a turn from the first
static const uint32_t DRIFT[3] = {4560000u, 3660000u, 2960000u};                                  // how fast the pace of the place and the wind wander, 2^32 a turn

float orderK = 0.0f, reachK = 2.0f, lingerK = 0.0f, mirrorK = 0.06f;  // where the Lab opens them

static int16_t SIN[257];   // Q14, Bhaskara's rational sine
static uint32_t LUT[768];  // the three colours, 256 lights of each
static int16_t A[N], B[N], C[N];
static uint16_t L[N], V[N];     // how light each node still is; and its colour, 256 lights to each, with the shadow on it
static int16_t* far_ = nullptr;  // how far each node lies from the middle, 32 to a node
static uint16_t* MI = nullptr;                // where each LED looks: the node above and to the left of it, and how far past that, in 16ths
static uint8_t* MF = nullptr;
static int32_t RX[NX], WY[NX], k[4], share[3];
static uint32_t ph[3];
static int32_t dir_ = 0, turn = 0, rush = 0, acc = 0, run_ = 0, lay = 0, odd = 0, fold = 9999, near_ = 0, next_ = 120, sx = 0, sy = 0, zx = 0, zy = 0, sq = 0, sz = 0, st = 999;
static bool begun = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
// the sine of an angle in 65536ths of a turn
static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 8) & 255;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 255)) >> 8);
}
// the root of n, bit by bit
static int32_t root(int32_t n) {
  int32_t r = 0;
  for (int32_t b = 32768; b; b >>= 1)
    if ((int64_t)(r + b) * (r + b) <= n) r += b;
  return r;
}

void setup() {
  if (!far_) far_ = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
  if (!MI) MI = (uint16_t*)PFMem::alloc(W * H * sizeof(uint16_t));
  if (!MF) MF = (uint8_t*)PFMem::alloc(W * H);
  for (int32_t i = 0; i <= 128; i++) {
    const int32_t v = i * (128 - i), q = v * 65536 / (81920 - 4 * v);
    SIN[i] = q;
    SIN[i + 128] = -q;
  }
  for (int32_t q = 0; q < 3; q++)
    for (int32_t i = 0; i < 256; i++) {
      const int32_t g = least(3, i >> 6), t = i - g * 64;
      const uint32_t a = ENAMEL[q * 5 + g], b = ENAMEL[q * 5 + g + 1];
      uint32_t c = 0;
      for (int32_t s = 0; s < 24; s += 8) c |= (((a >> s) & 255) * (64 - t) + ((b >> s) & 255) * t) >> 6 << s;
      LUT[q * 256 + i] = c;
    }
  for (int32_t i = 0; i < N; i++) A[i] = B[i] = C[i] = 0, L[i] = V[i] = 0;
  begun = false;
}

// a little of colour q seeps in round a node, from the middle outwards, and takes hold by itself
static void seep(int32_t cx, int32_t cy, int32_t q, int32_t wide) {
  for (int32_t y = most(0, cy - 4); y <= least(NY - 1, cy + 4); y++)
    for (int32_t x = most(0, cx - 4); x <= least(NX - 1, cx + 4); x++) {
      const int32_t g = least(8, wide - (x - cx) * (x - cx) - (y - cy) * (y - cy)) * 3, i = y * NX + x;
      if (g <= 0) continue;
      A[i] += (((q == 0 ? ONE : 0) - A[i]) * g) >> 8;
      B[i] += (((q == 1 ? ONE : 0) - B[i]) * g) >> 8;
      C[i] += (((q == 2 ? ONE : 0) - C[i]) * g) >> 8;
    }
}
// Something new, in the darkest of eight places: the colour that eats what lies there seeps in, and two seconds later, inside it but to one side, the one that eats that. Where that breaks out a pair of hooks starts to wind.
static void begin() {
  const uint32_t h = esp_random();
  const int32_t a = h >> 16, e = dir_ ? 2 : 1;
  for (int32_t i = 0, dark = 65536; i < 8; i++) {
    const int32_t x = 5 + ((int32_t)(h & 255) + i * 7) % 24, y = 6 + ((int32_t)((h >> 8) & 255) + i * 23) % 54, light = L[y * NX + x];
    if (light < dark) dark = light, sx = x, sy = y;
  }
  zx = sx + ((sin16(a + 16384) * 3 + 8192) >> 14), zy = sy + ((sin16(a) * 3 + 8192) >> 14);
  int32_t m = V[sy * NX + sx] >> 8;
  if (least(share[0], least(share[1], share[2])) < 80) m = share[0] >= share[1] ? (share[0] >= share[2] ? 0 : 2) : share[1] >= share[2] ? 1 : 2;  // the one that is winning
  sq = (m + e) % 3, sz = (sq + e) % 3, st = 0;
}

// a colour a turn on: it grows into what is free, the one that eats it wears it down, the one it eats hardly does, it seeps to and from its neighbours, and the wind carries it
static inline int32_t on(const int16_t* a, int32_t l, int32_t o, int32_t up, int32_t dn, int32_t eater, int32_t prey, int32_t r, int32_t D, int32_t wx, int32_t wy) {
  const int32_t c = *a, v = c + ((((c * (ONE - c - ((eater * EAT) >> 2) - (prey >> 3))) >> 14) * r + D * (a[-l] + a[o] + a[-up] + a[dn] - 4 * c) + wx * (a[-l] - a[o]) + wy * (a[-up] - a[dn]) + 512) >> 10);
  return clip(v < THIN ? v - 24 : v, 0, ONE);
}
static void step() {
  const int32_t k1 = (k[0] + 128) >> 8, k2 = (k[1] + 128) >> 8, k3 = (k[2] + 128) >> 8, k4 = (k[3] + 128) >> 8;
  const int32_t D = 26 + ((((((k2 * k2) >> 10) * k2) >> 10) * 112 + k2 * 88) >> 10);  // how far a colour seeps in a turn, Q10
  for (int32_t i = 0; i < 3; i++) ph[i] += DRIFT[i];
  for (int32_t x = 0; x < NX; x++) RX[x] = sin16((int32_t)(ph[0] >> 16) + x * 1500) >> 8, WY[x] = (sin16((int32_t)(ph[2] >> 16) + x * 1700) * WIND) >> 14;
  run_ = (run_ + (dir_ ? 48592 : 560)) % 49152;
  lay = (lay + 1) % 36, odd ^= 1;
  const int32_t come = k1 < -8 ? (-8 - k1) * 10 : k1 > 8 ? (k1 - 8) * 3 : 0;  // how far the order has come
  const bool back = dir_ != 0;
  // how fast a colour goes down behind its front, faster in order and in mirrors where the fronts lie closer; what is left of it; and how light it is laid down now
  const int32_t wane = (k3 < 0 ? 52 - ((k3 * 190) >> 8) : 52 - ((k3 * 40) >> 8)) + (((k1 < 0 ? -k1 : k1) + (k4 < 0 ? -k4 : k4)) >> 1), rest = k3 < 0 ? (6000 * (256 + k3)) >> 8 : 6000;
  const int32_t fresh = TOP - (k3 > 12 && lay >= 18 ? (k3 - 12) * 180 : 0);
  int32_t count[3] = {0, 0, 0};
  for (int32_t y = 0; y < NY; y++) {
    const int32_t ry = sin16((int32_t)(ph[1] >> 16) + y * 900), wx = (sin16((int32_t)(ph[1] >> 16) + y * 1100 + 9000) * WIND) >> 14, dn = y < NY - 1 ? NX : 0, up = y ? NX : 0, sway = y * 32 + (sin16((int32_t)(ph[2] >> 16) + y * 700) >> 7), rise = come - 2300 + y * 32;
    for (int32_t x = (y + odd) & 1, i = y * NX + x; x < NX; x += 2, i += 2) {
      const int32_t wy = WY[x], o = x < NX - 1 ? 1 : 0, l = x ? 1 : 0, a = A[i], b = B[i], c = C[i], r = PACE + ((RX[x] * ry) >> 15);
      int32_t u = on(A + i, l, o, up, dn, back ? c : b, back ? b : c, r, D, wx, wy);
      int32_t v = on(B + i, l, o, up, dn, back ? a : c, back ? c : a, r, D, wx, wy);
      int32_t w = on(C + i, l, o, up, dn, back ? b : a, back ? a : b, r, D, wx, wy);
      if (come) {
        const int32_t slope = (x * 2 < 33 ? 33 - x * 2 : x * 2 - 33) * 11, g = least(HOLD, (k1 > 0 ? come - (far_[i] >> 1) : rise + slope) >> 3);
        if (g > 0) {
          const int32_t t = ((((run_ - (k1 > 0 ? far_[i] : sway + slope) * 85) >> 6) % 768 + 768) % 768) >> 8;  // whose turn it is
          u += (((t == 0 ? ONE : 0) - u) * g) >> 7, v += (((t == 1 ? ONE : 0) - v) * g) >> 7, w += (((t == 2 ? ONE : 0) - w) * g) >> 7;
        }
      }
      A[i] = u, B[i] = v, C[i] = w;
      // the colour of the node, how much there is of the one that eats it and of the one it eats
      int32_t m = 0, own = u, f = v, g = w;
      if (v > u && v >= w) m = 1, own = v, f = w, g = u;
      else if (w > u && w > v) m = 2, own = w, f = u, g = v;
      const int32_t was = L[i], light = m == V[i] >> 8 ? was + (((rest - was) * wane) >> 10) : fresh;
      // the one that eats it throws a shadow on it, and where all three are as strong as each other it is dark
      const int32_t over = (f * (16 - turn) + g * turn) >> 10;
      L[i] = light;
      V[i] = m * 256 + (((uint32_t)light * (uint32_t)least(256 - ((over * over) >> 9), most(80, (own - 4600) >> 3))) >> 16);
      count[m]++;
    }
  }
  for (int32_t i = 0; i < 3; i++) share[i] = count[i];
  if (st < 90) {
    if (st < 30) seep(sx, sy, sq, 3 + (st >> 1));
    if (st >= 60) seep(zx, zy, sz, (st - 54) >> 1);
    st++;
  }
  if (--next_ <= 0 || (st >= 90 && least(count[0], least(count[1], count[2])) < 80)) {
    begin();
    next_ = 180 + (int32_t)(esp_random() & 127);
  }
}

static void tick(const int32_t* want, bool first) {
  const int32_t d = want[1] - k[1];
  if ((d < 0 ? -d : d) > 2048) rush = 24;
  for (int32_t i = 0; i < 4; i++) k[i] += (want[i] - k[i]) >> 1;
  if (turn < dir_ * 16) turn += 2;
  if (turn > dir_ * 16) turn -= 2;
  // while Reach is turned, and most of a second after, they fight four times as fast
  for (int32_t i = rush > 0 && !first ? 4 : 1; i > 0; i--) step();
  if (rush > 0) rush--;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &orderK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &reachK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &lingerK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &mirrorK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!far_ || !MI || !MF) return;
  const int32_t want[4] = {
    clip(PFMath::ifloor(orderK * 256.0f + 0.5f), -256, 256) * 256,
    clip(PFMath::ifloor(reachK * 256.0f + 0.5f), 0, 1024) * 256,
    clip(PFMath::ifloor(lingerK * 256.0f + 0.5f), -256, 256) * 256,
    clip(PFMath::ifloor(mirrorK * 256.0f + 0.5f), -256, 256) * 256,
  };
  if (!begun) {
    begun = true;
    for (int32_t i = 0; i < 4; i++) k[i] = want[i];
    for (int32_t i = 0; i < 3; i++) ph[i] = esp_random();
    dir_ = turn = rush = acc = run_ = lay = odd = near_ = 0, fold = 9999, next_ = 120, st = 999;
    for (int32_t y = 0, i = 0; y < NY; y++)
      for (int32_t x = 0; x < NX; x++, i++) far_[i] = root(((2 * x - 33) * (2 * x - 33) + (2 * y - 65) * (2 * y - 65)) * 256);
    // thirty blots to begin with, and ten seconds of it before anyone looks
    for (int32_t n = 0; n < 30; n++) {
      const uint32_t h = esp_random();
      const int32_t cx = (int32_t)(h & 255) % NX, cy = (int32_t)((h >> 8) & 255) % NY, c = n % 3;
      for (int32_t y = most(0, cy - 6); y <= least(NY - 1, cy + 6); y++)
        for (int32_t x = most(0, cx - 6); x <= least(NX - 1, cx + 6); x++) {
          if ((x - cx) * (x - cx) + (y - cy) * (y - cy) > 40) continue;
          const int32_t i = y * NX + x;
          A[i] = c == 0 ? ONE : 0, B[i] = c == 1 ? ONE : 0, C[i] = c == 2 ? ONE : 0;
        }
    }
    for (int32_t i = 0; i < 300; i++) tick(want, true);
  }
  if (input.btnPressed[0]) dir_ ^= 1;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, tick(want, false);
}

// a length folded to and fro between 0 and h
static inline int32_t tri(int32_t a, int32_t h) {
  const int32_t m = (a % (2 * h) + 2 * h) % (2 * h);
  return m > h ? 2 * h - m : m;
}
static void maps(int32_t k4, int32_t near) {
  fold = k4, near_ = near;
  const int32_t deep = k4 < -20 ? -20 - k4 : k4 > 20 ? k4 - 20 : 0;      // to 236
  const int32_t h = 1024 - deep * 832 / 236, zoom = 256 + deep;          // half a tile, in 16ths of an LED
  const int32_t n = least(3, (deep * 4) >> 8), co = COS[n], si = SINE[n];
  for (int32_t y = 0, p = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++, p++) {
      int32_t X = 512 + (((x * 16 - 504) * near) >> 8), Y = 1024 + (((y * 16 - 1016) * near) >> 8);
      if (deep && k4 < 0) {
        int32_t u = tri(X - 512 + (h >> 1), h), v = tri(Y - 1024 + (h >> 1), h);
        const int32_t off = (h - 192) >> 1;  // and each tile is folded once more, across its corner
        if (v - u > off) {
          const int32_t q = v - off;
          v = u + off, u = q;
        }
        X = 512 + (((u - (h >> 1)) * zoom) >> 8), Y = 1024 + (((v - (h >> 1)) * zoom) >> 8);
      } else if (deep) {
        int32_t a = ((x < 32 ? 504 - x * 16 : x * 16 - 504) * near) >> 8, b = Y - 1024;  // across and along the first mirror
        for (int32_t i = 0; i < 5; i++) {
          const int32_t d = (a * co - b * si) >> 13;
          if (d > 0) a -= (d * co) >> 14, b += (d * si) >> 14;
          if (a < 0) a = -a;
        }
        X = 80 + deep * 3 + ((a * 5) >> 2), Y = 324 + deep * 3 + b;
      }
      X = clip((X >> 1) + 8, 0, 527), Y = clip((Y >> 1) + 8, 0, 1039);
      MI[p] = (Y >> 4) * NX + (X >> 4), MF[p] = (Y & 15) * 16 + (X & 15);
    }
}
// q of 32 parts of the colour b in the colour a
static inline uint32_t mixed(uint32_t a, uint32_t b, uint32_t q) {
  const uint32_t rb = ((a & 0xff00ff) * (32 - q) + (b & 0xff00ff) * q) >> 5, g = ((a & 0xff00) * (32 - q) + (b & 0xff00) * q) >> 5;
  return (rb & 0xff00ff) | (g & 0xff00);
}
static inline void put(int32_t x, int32_t y, uint32_t c) { PFCanvas::setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255); }

// The square between four nodes that are not all of one colour. Each colour is as light in it as at the corners that wear it, and the corners that do not are filled in with the mean of those.
struct Seam {
  int32_t kinds, m, n;
  int32_t much[3][4], light[3][4];
};
static void look(int32_t i, Seam& s) {
  const int32_t j[4] = {i, i + 1, i + NX, i + NX + 1};
  const int16_t* const F[3] = {A, B, C};
  int32_t sum[3] = {0, 0, 0}, many[3] = {0, 0, 0};
  for (int32_t c = 0; c < 4; c++) sum[V[j[c]] >> 8] += V[j[c]] & 255, many[V[j[c]] >> 8]++;
  s.kinds = 0, s.m = s.n = -1;
  for (int32_t q = 0; q < 3; q++) {
    if (!many[q]) continue;
    s.kinds++;
    if (s.m < 0) s.m = q;
    else if (s.n < 0) s.n = q;
    const int32_t mean = many[q] < 2 ? sum[q] : many[q] < 3 ? sum[q] >> 1 : (sum[q] * 21846) >> 16;
    for (int32_t c = 0; c < 4; c++) s.much[q][c] = F[q][j[c]], s.light[q][c] = V[j[c]] >> 8 == q ? V[j[c]] & 255 : mean;
  }
}
// The same for all four LEDs of a square with two colours in it, when they stand a quarter of the way in; false if there is a third.
static inline uint32_t two(int32_t much, int32_t la, int32_t lb, int32_t m, int32_t n) {
  const uint32_t a = LUT[m + (la >> 4)], b = LUT[n + (lb >> 4)];
  if (much >= 0) return (much >>= 4) < 1024 ? mixed(b, a, 16 + (much >> 6)) : a;
  return (much = -much >> 4) < 1024 ? mixed(a, b, 16 + (much >> 6)) : b;
}
static bool pair(int32_t i, int32_t X, int32_t Y) {
  const int32_t a = V[i], b = V[i + 1], c = V[i + NX], d = V[i + NX + 1], m = a & 768;
  int32_t in = 1, sum = a & 255, out = 0, away = 0, n = 0;
  const bool B1 = (b & 768) == m, C1 = (c & 768) == m, D1 = (d & 768) == m;
  if (B1) in++, sum += b & 255;
  else n = b & 768, out++, away += b & 255;
  if (C1) in++, sum += c & 255;
  else {
    if (out && (c & 768) != n) return false;
    n = c & 768, out++, away += c & 255;
  }
  if (D1) in++, sum += d & 255;
  else {
    if (out && (d & 768) != n) return false;
    n = d & 768, out++, away += d & 255;
  }
  const int32_t p = in < 2 ? sum : in < 3 ? sum >> 1 : (sum * 21846) >> 16, q = out < 2 ? away : out < 3 ? away >> 1 : (away * 21846) >> 16;
  const int16_t *F = m == 0 ? A : m == 256 ? B : C, *G = n == 0 ? A : n == 256 ? B : C;
  const int32_t a0 = F[i] - G[i], a1 = F[i + 1] - G[i + 1], a2 = F[i + NX] - G[i + NX], a3 = F[i + NX + 1] - G[i + NX + 1];
  const int32_t m1 = B1 ? b & 255 : p, m2 = C1 ? c & 255 : p, m3 = D1 ? d & 255 : p, n1 = B1 ? q : b & 255, n2 = C1 ? q : c & 255, n3 = D1 ? q : d & 255;
  const int32_t al = a0 * 3 + a2, ar = a1 * 3 + a3, bl = a0 + a2 * 3, br = a1 + a3 * 3;
  const int32_t ml = (a & 255) * 3 + m2, mr = m1 * 3 + m3, ol = (a & 255) + m2 * 3, o_r = m1 + m3 * 3;
  const int32_t nl = q * 3 + n2, nr = n1 * 3 + n3, ul = q + n2 * 3, ur = n1 + n3 * 3;
  put(X, Y, two(al * 3 + ar, ml * 3 + mr, nl * 3 + nr, m, n));
  put(X + 1, Y, two(al + ar * 3, ml + mr * 3, nl + nr * 3, m, n));
  put(X, Y + 1, two(bl * 3 + br, ol * 3 + o_r, ul * 3 + ur, m, n));
  put(X + 1, Y + 1, two(bl + br * 3, ol + o_r * 3, ul + ur * 3, m, n));
  return true;
}
static inline int32_t four(const int32_t* v, int32_t w0, int32_t w1, int32_t w2, int32_t w3) { return v[0] * w0 + v[1] * w1 + v[2] * w2 + v[3] * w3; }
// an LED in it, and at the seam itself a mix of the first two colours
static uint32_t seam(const Seam& s, int32_t w0, int32_t w1, int32_t w2, int32_t w3) {
  int32_t m = s.m, n = s.n, own = four(s.much[m], w0, w1, w2, w3), next = four(s.much[n], w0, w1, w2, w3);
  if (next > own) {
    const int32_t t = own;
    own = next, next = t, m = s.n, n = s.m;
  }
  if (s.kinds > 2) {
    const int32_t c = four(s.much[2], w0, w1, w2, w3);
    if (c > own) n = m, next = own, m = 2, own = c;
    else if (c > next) n = 2, next = c;
  }
  const int32_t lead = (own - next) >> 8;
  const uint32_t dye = LUT[m * 256 + (four(s.light[m], w0, w1, w2, w3) >> 8)];
  return lead < 1024 ? mixed(LUT[n * 256 + (four(s.light[n], w0, w1, w2, w3) >> 8)], dye, 16 + (lead >> 6)) : dye;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!begun) {
    PFCanvas::present();
    return;
  }
  const int32_t k4 = (k[3] + 128) >> 8;
  const int32_t near = 256 - ((most(0, ((k[1] + 128) >> 8) - 512) * 64) >> 9);  // past the middle of Reach the eye comes closer too
  Seam s;
  if (k4 >= -20 && k4 <= 20 && near == 256) {
    // nothing folded and nothing closer: four LEDs stand between every four nodes, each a quarter of the way in, and share the work
    for (int32_t y = 0, i = 0; y < NY - 1; y++, i++)
      for (int32_t x = 0; x < NX - 1; x++, i++) {
        const int32_t a = V[i], b = V[i + 1], c = V[i + NX], d = V[i + NX + 1], X = x * 2 - 1, Y = y * 2 - 1;
        if (((a ^ b) | (a ^ c) | (a ^ d)) < 256) {
          const int32_t p = a * 3 + c, q = b * 3 + d, u = a + c * 3, v = b + d * 3;
          put(X, Y, LUT[(p * 3 + q) >> 4]), put(X + 1, Y, LUT[(p + q * 3) >> 4]);
          put(X, Y + 1, LUT[(u * 3 + v) >> 4]), put(X + 1, Y + 1, LUT[(u + v * 3) >> 4]);
        } else if (!pair(i, X, Y)) {
          look(i, s);
          put(X, Y, seam(s, 144, 48, 48, 16)), put(X + 1, Y, seam(s, 48, 144, 16, 48));
          put(X, Y + 1, seam(s, 48, 16, 144, 48)), put(X + 1, Y + 1, seam(s, 16, 48, 48, 144));
        }
      }
    PFCanvas::present();
    return;
  }
  if (k4 != fold || near != near_) maps(k4, near);
  const bool halves = k4 > 20;  // the flower's right half is its left
  for (int32_t p = 0, seen = -1; p < W * H; p++) {
    if (halves && (p & 32)) p += 32;
    if (p >= W * H) break;
    const int32_t i = MI[p], fx = MF[p] & 15, fy = MF[p] >> 4, w3 = fx * fy, w1 = fx * 16 - w3, w2 = fy * 16 - w3, w0 = 256 - w1 - w2 - w3;
    const int32_t a = V[i], b = V[i + 1], c = V[i + NX], d = V[i + NX + 1];
    uint32_t dye;
    if (((a ^ b) | (a ^ c) | (a ^ d)) < 256) dye = LUT[(a * w0 + b * w1 + c * w2 + d * w3) >> 8];
    else {
      if (i != seen) look(i, s), seen = i;
      dye = seam(s, w0, w1, w2, w3);
    }
    put(p & 63, p >> 6, dye);
    if (halves) put(63 - (p & 63), p >> 6, dye);
  }
  PFCanvas::present();
}
}  // namespace BeatsMe
