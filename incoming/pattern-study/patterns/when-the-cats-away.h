// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: When the Cat's Away
// Author:  patternflow-lab
// Lineage: the lump that runs about under the carpet in the old cartoons, and the wave equation of a stretched sheet, pushed up by whatever is beneath it. Pattern round 735
// Twin:    incoming/pattern-study/patterns/when-the-cats-away.js (the JavaScript is the source of truth)
//
// The device's copy of When the Cat's Away, in the form Pattern Lab's C++
// export writes: one namespace with NAME, KNOB_LABELS, setup(), update() and
// draw(). Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Nothing is a float but the knobs, nothing calls libm, and nothing is
// allocated, in setup() or after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace WhenTheCatsAway {
const char* NAME = "When the Cat's Away";
const char* const KNOB_LABELS[4] = {"Spots", "Mice", "Body", "Colour"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 8333, GW = 36, GH = 76, CELLS = GW * GH, MOST = 5, PAST = 64;  // a tick is in microseconds, 120 a second; the cloth is worked out on cells two LEDs wide, two cells more on each side than can be seen; and it goes on below the foot of the panel, because what is there rises into sight
constexpr uint32_t SETS[4][6] = {  // the spots and the cloth, each lit, lying flat and turned away from the lamp. The panel makes every colour stronger than it is written
  {0xffffff, 0xf7efe5, 0x955373, 0xdf9a78, 0x8d1f2b, 0x360a1c},
  {0xffffff, 0xf9ebf5, 0x82559f, 0xe7a7d9, 0x8a2576, 0x2d0a40},
  {0xffffff, 0xebf0f9, 0x5a5ca1, 0x82b8df, 0x22398b, 0x0b042b},
  {0xffffff, 0xf1f6e7, 0x3f7384, 0xb7e995, 0x216542, 0x0b242b},
};
constexpr int32_t SIZE[MOST] = {5120, 4096, 3500, 3000, 2600}, FIT[MOST] = {256, 204, 232, 188, 240};  // how big one is when there are so many, 256ths of an LED, and how big each is of that
constexpr int32_t LONG[MOST] = {19, 19, 17, 14, 12};  // and how many beads long
constexpr int32_t SPOT = 300;  // how big a spot is from the middle, 64ths of an LED. It is 16 LEDs from one to the next beside it and 28 to the next but one below it

float spotsK = 0.0f, miceK = 2.0f, bodyK = 0.0f, colourK = 0.06f;  // where the Lab opens them

static int16_t DOME[257], LEAN[512];
static int32_t row_[GW], top_[GH];
static uint16_t PART[128];
static uint32_t shades[8 * 128];
static uint8_t spots[65 * 65];
static int16_t h_[CELLS], v_[CELLS], b_[CELLS];  // how high the cloth is, 512ths of an LED, how fast it is rising, 4096ths a tick, and what is under it
static int32_t k_[4], want[4];
static int32_t x_[MOST], y_[MOST], vx[MOST], vy[MOST], tx[MOST], ty[MOST], up_[MOST], wait_[MOST], go[MOST], run_[MOST], at_[MOST];
static int16_t px[MOST][PAST], py[MOST][PAST];
static int32_t cols[4][GH];  // two columns of cells side by side, and for each cell its height and its light in one number and how far the cloth is pulled there in another
static int32_t acc = 0, tone = -1, print = 999, rest = 0, duck = 0, hush = 0, left = 0, beat = 0;
static uint32_t seed = 0, count_ = 0;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }
static inline int32_t sq(int32_t a) { return a * a; }
static inline uint32_t blend(uint32_t a, uint32_t b, int32_t t) {
  const uint32_t u = (uint32_t)t, w = 256 - u;  // red and blue at once, then green
  return ((((a & 0xff00ff) * w + (b & 0xff00ff) * u) >> 8) & 0xff00ff) | ((((a & 0xff00) * w + (b & 0xff00) * u) >> 8) & 0xff00);
}
static inline uint32_t roll() {
  uint32_t h = ((seed + count_++) * 374761393u) ^ 0x5bd1e995u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return h ^ (h >> 16);
}
static int32_t root(int32_t v) {
  int32_t r = 0;
  for (int32_t b = 16384; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return r;
}

static void aim(int32_t i, int32_t n) {  // somewhere a good run away, and not where another one is going
  int32_t best = -1000000;
  for (int32_t t = 0; t < 6; t++) {
    const uint32_t h = roll();
    const int32_t x = (13 + (int32_t)(h % 38u)) << 8, y = (24 + (int32_t)((h >> 8) % 98u)) << 8, far = root(sq((x - x_[i]) >> 3) + sq((y - y_[i]) >> 3));
    int32_t c = -iabs(far - 2100);
    for (int32_t j = 0; j < n; j++) if (j != i) c -= imax(0, 1500 - root(sq((x - tx[j]) >> 3) + sq((y - ty[j]) >> 3)));
    if (c > best) best = c, tx[i] = x, ty[i] = y;
  }
  const int32_t dx = (tx[i] - x_[i]) >> 3, dy = (ty[i] - y_[i]) >> 3, d = root(dx * dx + dy * dy) + 1, side = roll() & 1u ? 4600 : -4600;  // it sets off to one side and curves round
  vx[i] += (-dy * side) / d, vy[i] += (dx * side) / d, go[i] = 1, wait_[i] = 110;
}
static void swell(int32_t X, int32_t Y, int32_t r, int32_t high) {  // half a ball standing under the cloth
  const int32_t cx = (X >> 1) + 512, cy = (Y >> 1) + 512, rr = (r * r) >> 8, inv = 4194304 / rr;
  const int32_t x0 = imax(0, (cx - r + 255) >> 8), x1 = imin(GW - 1, (cx + r) >> 8), y1 = imin(GH - 1, (cy + r) >> 8);
  for (int32_t y = imax(0, (cy - r + 255) >> 8); y <= y1; y++) {
    const int32_t dy = y * 256 - cy, e = rr - ((dy * dy) >> 8);
    int16_t* b = b_ + y * GW;
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t dx = x * 256 - cx, g = e - ((dx * dx) >> 8);
      if (g > 0) { const int32_t z = (high * DOME[(g * inv) >> 14]) >> 8; if (z > b[x]) b[x] = (int16_t)z; }
    }
  }
}
static void step() {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 4; k_[i] += e ? e : (d > 0 ? 1 : 0); }
  const int32_t n = clip((k_[1] + 128) >> 8, 1, MOST), big = SIZE[n - 1];
  rest -= rest > 0 ? 1 : 0, duck -= duck > 0 ? 1 : 0, beat++;
  if (--left <= 0) {  // they all stop dead together, and they are all off again together
    hush ^= 1, left = hush ? 96 + (int32_t)(roll() & 63u) : 260 + (int32_t)(roll() & 255u);
    for (int32_t i = 0; i < MOST; i++) go[i] = 0, wait_[i] = 1 + i * 11;
  }
  if (beat & 1) for (int32_t p = 0; p < CELLS; p++) b_[p] = 0;
  const int32_t body = k_[2], gap = ((body + 256) * (body + 256)) >> 8, skip = imin(18, 1024 / (gap + 1) + 1), fast = 4300 - gap, stout = body < 0 ? big + ((big * body) >> 9) : big;  // it is a string of beads, and this is how far one is from the next, 0 to 4 LEDs, how many can be left out, how fast it goes, for a long one has more to carry, and how thick it is
  for (int32_t i = 0; i < MOST; i++) {
    const bool awake = i < n;
    if (awake && !hush && --wait_[i] <= 0) {
      int32_t busy = 0;
      for (int32_t j = 0; j < MOST; j++) busy += go[j];
      if (go[i]) go[i] = 0, wait_[i] = 24 + (int32_t)(roll() & 63u);
      else if (busy < (n > 3 ? 2 : 1)) aim(i, n);
      else wait_[i] = 5;
    }
    if (go[i]) {
      const int32_t dx = (tx[i] - x_[i]) >> 3, dy = (ty[i] - y_[i]) >> 3, d = root(dx * dx + dy * dy) + 1, speed = imin(fast, d * 7 + 400);
      vx[i] += (((dx * speed) / d - vx[i]) * 24) >> 8, vy[i] += (((dy * speed) / d - vy[i]) * 24) >> 8;
      if (d < 160) wait_[i] = imin(wait_[i], 4);
    } else vx[i] -= vx[i] / 7, vy[i] -= vy[i] / 7;
    x_[i] += vx[i] >> 4, y_[i] += vy[i] >> 4;
    run_[i] += root(sq(vx[i] >> 2) + sq(vy[i] >> 2)) >> 2;
    if (run_[i] >= 512) run_[i] -= 512, at_[i] = (at_[i] + 1) & (PAST - 1), px[i][at_[i]] = (int16_t)(x_[i] >> 1), py[i][at_[i]] = (int16_t)(y_[i] >> 1);  // where it has been, every two LEDs
    const int32_t to = !awake || duck ? 0 : hush ? 1500 + ((beat + i * 3) & 8 ? 160 : 0) : go[i] ? 4096 : 3300, e = to - up_[i];  // when they hide they hold their breath, but they shake
    up_[i] += e > 0 ? (e * 20 + 255) >> 8 : (e * (duck ? 40 : 9)) >> 8;
    if (up_[i] < 60 || !(beat & 1)) continue;  // the shape of it is made anew every other tick
    const int32_t r0 = (stout * FIT[i]) >> 8;
    for (int32_t q = 0; q < LONG[n - 1]; q += skip) {
      const int32_t back = q * gap;
      int32_t X = x_[i], Y = y_[i];
      if (back) {
        const int32_t past = back - run_[i], a = past < 0 ? -1 : past >> 9, f = past < 0 ? (back * 256) / run_[i] : (past & 511) >> 1;  // between which two of the places it has been
        const int32_t w = (at_[i] - a) & (PAST - 1), z = (at_[i] - a - 1) & (PAST - 1), ax = a < 0 ? X : px[i][w] * 2, ay = a < 0 ? Y : py[i][w] * 2;
        X = ax + (((px[i][z] * 2 - ax) * f) >> 8), Y = ay + (((py[i][z] * 2 - ay) * f) >> 8);
      }
      const int32_t r = (r0 * (256 - q * 6)) >> 9;
      swell(X, Y, r, ((r * 4) * up_[i]) >> 12);
      if (!gap) break;
    }
  }
  for (int32_t x = 0; x < GW; x++) row_[x] = h_[x];
  for (int32_t y = 1; y < GH - 1; y++) {
    int16_t *h = h_ + y * GW, *v = v_ + y * GW;
    const int16_t* b = b_ + y * GW;
    for (int32_t x = 1, l = h[0], u = h[1]; x < GW - 1; x++) {  // the cloth pulls itself flat, and what is under it holds it up
      const int32_t r = h[x + 1], t = b[x];
      int32_t w = v[x] + (((l + r + row_[x] + h[x + GW]) * 61 - u * 249) >> 5);
      w -= (w * 100) >> 10, l = u + (w >> 3);
      if (l < t) w = imin(4900, imax(w, (t - u) * 4)), l = t;
      v[x] = (int16_t)w, h[x] = (int16_t)l, row_[x] = l = u, u = r;
    }
  }
  for (int32_t p = 0; p < CELLS; p += GW) h_[p] = h_[p + 1], h_[p + GW - 1] = h_[p + GW - 2];
  for (int32_t x = 0; x < GW; x++) h_[x] = h_[GW + x], h_[CELLS - GW + x] = h_[CELLS - 2 * GW + x];
}
static void bang() {
  for (int32_t y = 24; y < 45; y++) for (int32_t x = 7; x < 28; x++) { const int32_t e = 100 - sq(x - 17) - sq(y - 34); if (e > 0) v_[y * GW + x] = (int16_t)(v_[y * GW + x] + ((e * e * 11) >> 2)); }
  hush = 1, left = 70, duck = 60;
  for (int32_t i = 0; i < MOST; i++) go[i] = 0;
}
static void paint() {
  const int32_t t = clip(k_[3] * 3 - 48, 0, 720), f = t & 255;
  const uint32_t *A = SETS[t >> 8], *B = SETS[(t >> 8) + 1];
  uint32_t c[6];
  for (int32_t i = 0; i < 6; i++) c[i] = blend(A[i], B[i], f);
  for (int32_t i = 0; i < 128; i++) {  // every colour there is: how light it is, and how much of it is spot
    const int32_t t2 = i < 70 ? (i * 256) / 70 : ((i - 70) * 256) / 58;
    const uint32_t a = i < 70 ? blend(c[2], c[1], t2) : blend(c[1], c[0], t2), b = i < 70 ? blend(c[5], c[4], t2) : blend(c[4], c[3], t2);
    for (int32_t j = 0; j < 8; j++) shades[j * 128 + i] = blend(b, a, (j * 256) / 7);
  }
}

void setup() {
  for (int32_t i = 0; i <= 256; i++) DOME[i] = (int16_t)root(i * 256);
  for (int32_t i = 0; i < 512; i++) LEAN[i] = (int16_t)(65536 / root((16 + i) * 4096));  // one over the length of a normal, by the square of the slope in 16ths
  for (int32_t i = 0; i < 128; i++) PART[i] = (uint16_t)(8192 / (i + 1));
  for (int32_t p = 0; p < CELLS; p++) h_[p] = v_[p] = b_[p] = 0;
  for (int32_t i = 0; i < MOST; i++) x_[i] = y_[i] = vx[i] = vy[i] = tx[i] = ty[i] = up_[i] = wait_[i] = go[i] = run_[i] = at_[i] = 0;
  first = true, acc = 0, tone = -1, print = 999, rest = 0, duck = 0, hush = 0, left = 0, beat = 0, seed = 0, count_ = 0;
}

void update(float dt, const InputFrame& input) {
  static float* const knob[4] = {&spotsK, &miceK, &bodyK, &colourK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {1.0f, 5.0f}, {-1.0f, 1.0f}, {0.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), PFMath::ifloor(lo * 256.0f), PFMath::ifloor(hi * 256.0f));
  }
  if (first) {  // the first one is already on its way in
    first = false, seed = esp_random(), left = 420;
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    for (int32_t i = 0; i < MOST; i++) {
      x_[i] = (i ? -10 - i * 9 : 2) * 256, y_[i] = (104 - i * 3) * 256, up_[i] = i ? 0 : 3300, wait_[i] = 1 + i * 16, at_[i] = 0;
      for (int32_t q = 0; q < PAST; q++) px[i][(PAST - q) & (PAST - 1)] = (int16_t)((x_[i] - q * 512) >> 1), py[i][(PAST - q) & (PAST - 1)] = (int16_t)(y_[i] >> 1);
    }
  }
  if (input.btnPressed[0] && !rest) rest = 200, bang();
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

static void weave() {  // one quarter of the pattern, an eighth of an LED across and a quarter down at a time: how much of each place is spot, sevenths. The spots stand in two sets, each in the middle of the other
  const int32_t across = imax(0, -k_[0]), upright = imax(0, k_[0]), size = SPOT - ((upright * 165) >> 8) - ((across * 60) >> 8), edge = 65536 / size, full = size * size, wide = 256 - across, tall = 256 - upright;  // a spot drawn out sideways runs into the next one and is a stripe
  for (int32_t c = 0; c <= 64; c++) for (int32_t a = 0; a <= 64; a++) {
    const int32_t ax = (a * wide) >> 5, ay = (c * 7 * tall) >> 7, bx = ((64 - a) * wide) >> 5, by = ((64 - c) * 7 * tall) >> 7;
    spots[c * 65 + a] = (uint8_t)((clip((((full - imin(ax * ax + ay * ay, bx * bx + by * by)) * edge) >> 15) + 128, 0, 256) * 7 + 128) >> 8);
  }
}
static void look(int32_t x, int32_t* P, int32_t* Q) {
  const int32_t pull = 128 + ((imax(0, k_[0]) * 110) >> 8);
  const int16_t* h = h_ + (GH - 2) * GW + x;
  for (int32_t y = GH - 2; y > 0; y--, h -= GW) {
    const int32_t u = h[0], dx = clip(h[1] - h[-1], -8191, 8191), dy = clip(h[GW] - h[-GW], -8191, 8191);
    const int32_t shut = top_[y - 1] - 1058, d = shut - u;  // the lamp is up and to the left, and this is how high its light is shut out by what stands in the way
    int32_t l = ((((dx * 128 + dy * 141 + 352256) >> 11) * LEAN[(dx * dx + dy * dy) >> 18]) >> 8) - 172;
    if (d > 0) l -= imin(77, (d * 7) >> 8), top_[y] = shut;
    else top_[y] = u;
    P[y] = ((((u * 195) >> 10) + 1024) << 16) | (l < 0 ? imax(16, 1120 + l * 5) : imin(2032, 1120 + ((l * 55) >> 2)));
    Q[y] = ((((dx * pull) >> 11) + 2048) << 16) | (((dy * 73) >> 11) + 2048);  // in the second one LED is 64, and 28 LEDs are 1024
  }
  top_[0] = h_[x], P[0] = P[1], Q[0] = Q[1], P[GH - 1] = P[GH - 2], Q[GH - 1] = Q[GH - 2];
}
void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (tone != k_[3]) tone = k_[3], paint();
  if (print != k_[0]) print = k_[0], weave();
  int32_t *P = cols[0], *Q = cols[1], *R = cols[2], *S = cols[3];
  for (int32_t y = 0; y < GH; y++) top_[y] = h_[y * GW];
  look(1, R, S);
  for (int32_t c = 1; c < GW - 2; c++) {
    int32_t* t = P;
    P = R, R = t, t = Q, Q = S, S = t;
    look(c + 1, R, S);
    for (int32_t x = imax(0, c * 2 - 3); x < imin(W_, c * 2 - 1); x++) {  // a column of LEDs stands a quarter of the way from one column of cells to the other
      const int32_t *M = x & 1 ? P : R, *N = x & 1 ? R : P, *O = x & 1 ? Q : S, *T = x & 1 ? S : Q;
      const int32_t K = ((x * 256 + 144) << 16) - 423;
      int32_t y = H_ - 1, Y = y * 256 + 128, i = GH - 1, A = M[i] * 3 + N[i], E = O[i] * 3 + T[i] + ((i * 18725) >> 6) + K;
      int32_t near = Y + 512, nl = A & 65535, ne = E;  // where the place just nearer came out on the panel, 256ths of an LED, its light, and which part of the cloth it is
      for (i--; y >= 0; i--) {  // from the near end of the cloth to the far one, and what is behind something higher is hidden by it
        A = M[i] * 3 + N[i], E = O[i] * 3 + T[i] + ((i * 18725) >> 6) + K;
        const int32_t at = i ? i * 512 + 1280 - (A >> 17) : -1000, l = A & 65535;
        if (Y >= at) {
          const int32_t wide = near - at, part = wide < 1024 ? PART[wide >> 3] : 65536 / wide, f = ((Y - at) * part) >> 8, dl = nl - l, du = (ne >> 16) - (E >> 16), dw = (ne & 65535) - (E & 65535);
          const int32_t down = ((du * part) >> 8) * 65536 + ((dw * part) >> 8), dim = (dl * part) >> 8;
          int32_t e = E + ((du * f) >> 8) * 65536 + ((dw * f) >> 8), light = l + ((dl * f) >> 8);
          do {  // the cloth is stretched over what is under it
            const uint32_t v = shades[spots[iabs(((e >> 5) & 127) - 64) * 65 + iabs(((e >> 21) & 127) - 64)] * 128 + (light >> 6)];
            PFCanvas::setPixel(x, y, (uint8_t)(v >> 16), (uint8_t)(v >> 8), (uint8_t)v);
            e -= down, light -= dim, y--, Y -= 256;
          } while (Y >= at && y >= 0);
        }
        near = at, nl = l, ne = E;
      }
    }
  }
  PFCanvas::present();
}
}  // namespace WhenTheCatsAway
