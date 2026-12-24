// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Unknot
// Author:  patternflow-lab
// Lineage: original, pattern round 690; a twisted closed curve swept by a cupped cross-section, its area scattered as points of light into one buffer, so that folds brighten by themselves
// Twin:    incoming/pattern-study/patterns/unknot.js (the JavaScript is the source of truth)
//
// The device's copy of Unknot, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it into
// Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. @COST@

#pragma once
#include <Arduino.h>
#include <string.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Unknot {
const char* NAME = "Unknot";
const char* const KNOB_LABELS[4] = {"Twist", "Curl", "Taper", "Lamp"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;                       // microseconds, 60 ticks a second
constexpr int32_t M = 96, J = 9;                      // places along the band, and across it
// each light from its dimmest to its brightest, and the brightest only comes where the band lies over itself: on the lamp's side, jade and later ice, and on the other, rose and later ember
static const uint32_t NEAR_[2][6] = {{0x000000, 0x04221e, 0x145e50, 0x56ac8c, 0xc4eac4, 0xfffce6}, {0x000000, 0x061c30, 0x1c4e78, 0x6aa4c4, 0xcce4ec, 0xfffcf4}};
static const uint32_t AWAY[2][5] = {{0x000000, 0x2c0c10, 0x84303a, 0xe07c74, 0xffd0b8}, {0x000000, 0x2e1404, 0x8a4412, 0xe8903c, 0xffd490}};
// how far the clocks go in a tick, 2^32 to a turn
constexpr int32_t CLOCKS = 17;
static const int32_t PACE[CLOCKS] = {1935000, 1140000, -1843000, 1290000, -2087000, 1410000, 2281000, 1033000, -1672000, 1571000, 2417000, 903000, 1467000, 480000, 357000, 6100000, -3700000};

float twistK = 0.0f, curlK = 2.0f, taperK = 0.0f, lampK = 0.06f;  // where the Lab opens them

static int16_t SIN[1025];                           // Q14, Bhaskara's rational sine
static uint8_t TONE[2048];                          // how the light at a place shows, in half levels: it never quite fills up, so a fold keeps its shading
static uint32_t RAMP[4][256], INK[256], GLOW[256];  // the two pairs of lights, and what they are now
static uint32_t* S = nullptr;                       // the light at each LED, in 16ths of a level: the lamp's side in the high half, the other in the low
static uint32_t line_[3][W];                        // three rows of it as they show
// nine numbers for each place along the band, 256ths of an LED: its middle, then the way across it, then the way it is cupped
static int32_t P[M][9], G[M];
static int32_t V[M][J], F[M][J];                    // how much light it gives off there, on either side
static int32_t box[4];                              // the LEDs it can reach
static uint32_t ph[CLOCKS];
static int32_t want[4], is_[4];                     // where the knobs are and where the picture has them, Q8
static int32_t acc = 0, hand = 1, wind_ = 4096, spin_ = 0;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
// the sine of an angle in 65536ths of a turn
static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t cos16(int32_t a) { return sin16(a + 16384); }
static int32_t root(uint32_t v) {
  uint32_t r = 0;
  for (uint32_t b = 32768; b; b >>= 1)
    if ((r + b) * (r + b) <= v) r += b;
  return (int32_t)r;
}
// between two colours, 256 to the whole way; red and blue share a word with sixteen bits each
static inline uint32_t blend(uint32_t a, uint32_t b, uint32_t t) {
  return ((((a & 0xff00ff) * (256 - t) + (b & 0xff00ff) * t) >> 8) & 0xff00ff) | ((((a & 0xff00) * (256 - t) + (b & 0xff00) * t) >> 8) & 0xff00);
}
// a colour from a row of them
static uint32_t pot(const uint32_t* P, int32_t n, int32_t v) {
  const int32_t k = imin(n - 1, (v * n) >> 8);
  return blend(P[k], P[k + 1], (uint32_t)clip(v * n - k * 256, 0, 256));
}
static void readKnobs() {
  want[0] = clip(PFMath::ifloor(twistK * 256.0f), -256, 256);
  want[1] = clip(PFMath::ifloor(curlK * 256.0f), 0, 1024);
  want[2] = clip(PFMath::ifloor(taperK * 256.0f), -256, 256);
  want[3] = clip(PFMath::ifloor(lampK * 256.0f), -256, 256);
}
// up to by, either way
static int32_t wander(int32_t i, int32_t by) { return ((sin16((int32_t)(ph[i] >> 16)) * 5 + sin16((int32_t)(ph[i + 1] >> 16)) * 3) * by) >> 17; }
static void follow(int32_t by) {
  for (int32_t i = 0; i < 4; i++) {
    const int32_t r = i == 1 ? 2 * by : by;
    is_[i] += clip(want[i] - is_[i], -r, r);
  }
}
static void step() {
  follow(6);
  for (int32_t k = 0; k < CLOCKS; k++) ph[k] += (uint32_t)PACE[k];
  // the hand it is wound to, 4096 one way and -4096 the other, on a soft spring
  spin_ += ((hand * 4096 - wind_) * 3 - spin_ * 100) >> 10, wind_ += spin_ >> 2;
}
// where the band is
static void shape() {
  const int32_t k1 = is_[0], k2 = is_[1], k3 = is_[2], k4 = is_[3];
  const int32_t spin = ph[0] >> 16, tw = ((22000 + ((k1 * (k1 < 0 ? 19000 : 18000)) >> 8) + wander(1, 8000)) * wind_) >> 12;
  const int32_t wave = 3600 + ((k1 * 1200) >> 8), wp = ph[3] >> 16;
  // an end of it stays a while where it lies open to the eye and is soon past where it would come to a point
  const int32_t top0 = spin + tw, foot0 = spin - tw, top1 = top0 - ((4700 * sin16(2 * top0)) >> 14), foot1 = foot0 - ((4700 * sin16(2 * foot0)) >> 14), mid = (top1 + foot1) >> 1, half = (top1 - foot1) >> 1;
  const int32_t wide = 1330 - (((k1 + 256) * 190) >> 9) + wander(4, 130), high = 3200 + wander(5, 300), far_ = 4000 + wander(2, 460);  // 64ths of an LED; 4096 is as near as it was made
  const int32_t b1 = wander(6, 900), b2 = wander(8, 520), b3 = wander(10, 700);
  const int32_t lean = wander(7, 2600), cr = cos16(lean), sr = sin16(lean), tip = wander(9, 2600), cp = cos16(tip), sp = sin16(tip);
  const int32_t heavy = 90 + ((k3 * (k3 < 0 ? 90 : 34)) >> 8), base = 152 + ((k3 * (k3 < 0 ? 0 : -8)) >> 8), cup = (k2 * 5) >> 4;  // 16ths of an LED, and 256ths
  const int32_t at = ph[11] >> 16, roll = ph[12] >> 16, f1 = ph[15] >> 16, f2 = ph[16] >> 16;
  int32_t mx = 0, my = 0, mz = 0;
  for (int32_t i = 0; i < M; i++) {
    const int32_t a0 = i * 65536 / M, a = a0 + ((1500 * sin16(2 * a0) - 1400 * cos16(a0 + at)) >> 14), u = cos16(a), v = sin16(a), uu = 16384 - ((u * u) >> 14);
    const int32_t th = mid + ((half * u) >> 14) + ((((wave * uu) >> 14) * sin16(((u * 23000) >> 14) + wp)) >> 14), r = ((wide * v) >> 14) + ((130 * sin16(3 * a)) >> 14);
    const int32_t x = ((r * cos16(th)) >> 14) + ((b1 * uu + b2 * u) >> 14), z = ((r * sin16(th)) >> 14) + ((b3 * uu) >> 14), y = (high * u) >> 14;
    const int32_t y1 = (y * cp - z * sp) >> 14, z1 = (y * sp + z * cp) >> 14, x1 = (x * cr - y1 * sr) >> 14, y2 = (x * sr + y1 * cr) >> 14;
    const int32_t near_ = ((34078720 / (8320 - z1)) * far_) >> 12;  // nearer is larger, 4096 to one
    int32_t* const o = P[i];
    mx += o[0] = (x1 * near_) >> 10, my += o[1] = (y2 * near_) >> 10, mz += o[2] = (z1 * near_) >> 10;
    // nearer is brighter, and some of the light runs round the band
    G[i] = clip(238 + ((o[2] * 5) >> 10) + (((sin16(a + f1) + sin16(2 * a + f2)) * 84) >> 15), 80, 340);
  }
  mx /= M, my /= M, mz /= M;
  int32_t left = 1 << 24, right = -left, top = left, foot = -left;
  for (int32_t i = 0; i < M; i++) {
    int32_t* const o = P[i];
    const int32_t *p = P[i ? i - 1 : M - 1], *q = P[i < M - 1 ? i + 1 : 0], a = i * 65536 / M;
    const int32_t dx = (q[0] - p[0]) >> 2, dy = (q[1] - p[1]) >> 2, dz = (q[2] - p[2]) >> 2, l = imax(1, root((uint32_t)(dx * dx + dy * dy + dz * dz)));
    const int32_t tx = dx * 4096 / l, ty = dy * 4096 / l, tz = dz * 4096 / l;  // Q12
    // away from the middle of it, less what of that runs along it; and the third way
    const int32_t ex = (o[0] - mx) >> 3, ey = (o[1] - my) >> 5, ez = (o[2] - mz) >> 3, d = (ex * tx + ey * ty + ez * tz) >> 12;
    const int32_t e0 = ex - ((d * tx) >> 12), e1 = ey - ((d * ty) >> 12), e2 = ez - ((d * tz) >> 12), m = imax(1, root((uint32_t)(e0 * e0 + e1 * e1 + e2 * e2)));
    const int32_t ux = e0 * 4096 / m, uy = e1 * 4096 / m, uz = e2 * 4096 / m, vx = (ty * uz - tz * uy) >> 12, vy = (tz * ux - tx * uz) >> 12, vz = (tx * uy - ty * ux) >> 12;
    // it turns inside out as it goes, like a ring of smoke
    const int32_t phi = roll + ((5200 * sin16(a + at)) >> 14), c = cos16(phi), n = sin16(phi), w = base + ((heavy * sin16(a + at)) >> 14), h = (w * cup) >> 8;
    o[3] = (((c * ux + n * vx) >> 14) * w) >> 8, o[4] = (((c * uy + n * vy) >> 14) * w) >> 8, o[5] = (((c * uz + n * vz) >> 14) * w) >> 8;
    o[6] = (((c * vx - n * ux) >> 14) * h) >> 8, o[7] = (((c * vy - n * uy) >> 14) * h) >> 8, o[8] = (((c * vz - n * uz) >> 14) * h) >> 8;
    // its two edges and its middle, for the room it takes
    const int32_t gx = (o[6] * 154) >> 8, gy = (o[7] * 154) >> 8, bx = iabs(o[3]), by = iabs(o[4]), hx = o[0] - o[6] + gx, hy = o[1] - o[7] + gy;
    left = imin(left, imin(o[0] + gx - bx, hx)), right = imax(right, imax(o[0] + gx + bx, hx)), top = imin(top, imin(o[1] + gy - by, hy)), foot = imax(foot, imax(o[1] + gy + by, hy));
  }
  // it hangs in the middle of the panel and never leaves it
  const int32_t fit = imin(4500, imin(60293120 / (right - left), 124518400 / (foot - top))), ox = 8064 - ((((left + right) >> 1) * fit) >> 12), oy = 16256 - ((((top + foot) >> 1) * fit) >> 12);
  for (int32_t i = 0; i < M; i++) {
    for (int32_t k = 0; k < 9; k++) P[i][k] = (P[i][k] * fit) >> 12;
    P[i][0] += ox, P[i][1] += oy;
  }
  box[0] = imax(1, (((left * fit) >> 12) + ox - 768) >> 8), box[1] = imin(W - 2, (((right * fit) >> 12) + ox + 1024) >> 8);
  box[2] = imax(1, (((top * fit) >> 12) + oy - 768) >> 8), box[3] = imin(H - 2, (((foot * fit) >> 12) + oy + 1024) >> 8);
  // the lamp goes round it in two and a half minutes, and by hand
  const int32_t go = (int32_t)(ph[13] >> 16) + wander(11, 7000) + ((k4 * 32000) >> 8), up = 5200 + wander(9, 2600);
  const int32_t lx = (cos16(go) * cos16(up)) >> 14, ly = (sin16(go) * cos16(up)) >> 14, lz = sin16(up);
  // how much light each place gives off: its area, by how it faces the lamp, on the side the eye sees
  for (int32_t i = 0; i < M; i++) {
    const int32_t *o = P[i], *p = P[i ? i - 1 : M - 1], *q = P[i < M - 1 ? i + 1 : 0];
    int32_t s[9];
    for (int32_t k = 0; k < 9; k++) s[k] = q[k] - p[k];
    for (int32_t j = 0; j < J; j++) {
      const int32_t v = j * 64 - 256, g = ((v * v) >> 8) - 102;
      const int32_t ax = (s[0] + ((s[3] * v + s[6] * g) >> 8)) >> 1, ay = (s[1] + ((s[4] * v + s[7] * g) >> 8)) >> 1, az = (s[2] + ((s[5] * v + s[8] * g) >> 8)) >> 1;
      const int32_t bx = o[3] + ((o[6] * v) >> 7), by = o[4] + ((o[7] * v) >> 7), bz = o[5] + ((o[8] * v) >> 7);
      const int32_t nx = clip((ay * bz - az * by) >> 10, -32767, 32767), ny = clip((az * bx - ax * bz) >> 10, -32767, 32767), nz = clip((ax * by - ay * bx) >> 10, -32767, 32767);
      const int32_t l = root((uint32_t)(nx * nx) + (uint32_t)(ny * ny) + (uint32_t)(nz * nz)), d = (nx * lx + ny * ly + nz * lz) >> 14, e = nz < 0 ? -d : d, k = j % (J - 1) ? G[i] : G[i] >> 2;
      V[i][j] = (((imax(0, e + ((l * 38) >> 8)) * 5) >> 2) * k) >> 4, F[i][j] = (((imax(0, ((l * 90) >> 8) - e) * 5) >> 2) * k) >> 4;
    }
  }
}
// the light of it, scattered: less than an LED from one point to the next, each shared out among the four LEDs it falls between
static void cast() {
  memset(S, 0, N * sizeof(uint32_t));
  for (int32_t i = 0; i < M; i++) {
    const int32_t e = i < M - 1 ? i + 1 : 0, *o = P[i], *q = P[e];
    // how many lines of points to the next place, and how many points between two places across
    int32_t far_ = 0, wide = 0;
    for (int32_t k = 0; k < 2; k++) {
      const int32_t a = q[k] - o[k], b = q[3 + k] - o[3 + k], g = ((q[6 + k] - o[6 + k]) * 154) >> 8;
      far_ = imax(far_, imax(iabs(a + g + b), iabs(a + g - b))), wide = imax(wide, iabs(o[3 + k]) + iabs(o[6 + k]));
    }
    const int32_t n = clip((far_ + 170) >> 8, 1, 10), m = clip((wide + 640) >> 10, 1, 6), rec = 4096 / (m * n), mm = m * m;
    for (int32_t k = 0; k < n; k++) {
      const int32_t t = (2 * k + 1) * 128 / n;
      int32_t LV[J], LF[J], C[9];
      for (int32_t j = 0; j < J; j++) {
        LV[j] = imin(4095, (((V[i][j] * (256 - t) + V[e][j] * t) >> 12) * rec) >> 10);
        LF[j] = imin(4095, (((F[i][j] * (256 - t) + F[e][j] * t) >> 12) * rec) >> 10);
      }
      for (int32_t c = 0; c < 9; c++) C[c] = o[c] + (((q[c] - o[c]) * t) >> 8);
      // across it the place goes by a square, so two sums a point; 65536 to an LED
      const int32_t hx = C[6] * 32 / mm, hy = C[7] * 32 / mm, gx = C[3] - 2 * C[6], gy = C[4] - 2 * C[7];
      int32_t dx = gx * 64 / m + hx, dy = gy * 64 / m + hy;
      int32_t x = (C[0] - C[3]) * 256 + ((C[6] * 614) >> 2) + gx * 32 / m + (hx >> 3), y = (C[1] - C[4]) * 256 + ((C[7] * 614) >> 2) + gy * 32 / m + (hy >> 3);
      for (int32_t j = 0; j < J - 1; j++) {
        // both lights in one word, sixteen bits each
        const int32_t sv = (LV[j + 1] - LV[j]) / m, sf = (LF[j + 1] - LF[j]) / m;
        const uint32_t st = (uint32_t)sv * 65536u + (uint32_t)sf;
        uint32_t p = (uint32_t)(LV[j] + (sv >> 1)) * 65536u + (uint32_t)(LF[j] + (sf >> 1));
        for (int32_t c = 0; c < m; c++) {
          const uint32_t X = (uint32_t)x >> 16, Y = (uint32_t)y >> 16;
          if (X < (uint32_t)(W - 1) && Y < (uint32_t)(H - 1)) {
            uint32_t* const s = S + Y * W + X;
            const uint32_t fx = (x >> 14) & 3, fy = (y >> 14) & 3, b = p * fx, a = p * 4 - b, up = 4 - fy;
            s[0] += ((a * up) >> 4) & 0x0fff0fff, s[1] += ((b * up) >> 4) & 0x0fff0fff, s[W] += ((a * fy) >> 4) & 0x0fff0fff, s[W + 1] += ((b * fy) >> 4) & 0x0fff0fff;
          }
          p += st, x += dx, y += dy, dx += hx, dy += hy;
        }
      }
    }
  }
}
// the two lights go from one pair to the other and back in three minutes and a third
static void dye() {
  const uint32_t t = 128 + (sin16((int32_t)(ph[14] >> 16)) >> 7);
  for (int32_t i = 0; i < 256; i++) INK[i] = blend(RAMP[0][i], RAMP[1][i], t), GLOW[i] = blend(RAMP[2][i], RAMP[3][i], t);
}
// a row of it as it shows, one LED wider at both ends than the band
static void show(int32_t y) {
  const uint32_t* s = S + y * W;
  uint32_t* const t = line_[y % 3];
  for (int32_t x = box[0] - 1; x <= box[1] + 1; x++) {
    const uint32_t p = s[x];
    t[x] = p ? ((uint32_t)TONE[imin(2047, (int32_t)(p >> 19))] << 16) | TONE[imin(2047, (int32_t)((p & 65535) >> 3))] : 0;
  }
}

void setup() {
  if (!S) S = (uint32_t*)PFMem::alloc(N * sizeof(uint32_t));
  if (!S) return;
  memset(S, 0, N * sizeof(uint32_t));
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t v = i * (512 - i), s = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = s;
    SIN[i + 512] = -s;
  }
  for (int32_t i = 0, e = 16711680; i < 2048; i++, e -= e / 300) TONE[i] = (16711680 - e) >> 16;
  for (int32_t i = 0; i < 256; i++)
    for (int32_t k = 0; k < 2; k++) RAMP[k][i] = pot(NEAR_[k], 5, i), RAMP[k + 2][i] = pot(AWAY[k], 4, i);
  acc = spin_ = 0, hand = 1, wind_ = 4096;
  box[0] = box[2] = 1, box[1] = box[3] = 0;
  readKnobs();
  is_[0] = 0, is_[1] = 512, is_[2] = 0, is_[3] = 15;
  for (int32_t k = 0; k < CLOCKS; k++) ph[k] = esp_random();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &twistK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &curlK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &taperK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &lampK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!S) return;
  readKnobs();
  if (input.btnPressed[0]) hand = -hand;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
  shape(), cast(), dye();
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (S && box[2] <= box[3]) {
    show(box[2] - 1), show(box[2]);
    for (int32_t y = box[2]; y <= box[3]; y++) {
      show(y + 1);
      const uint32_t *a0 = line_[(y + 2) % 3], *a1 = line_[y % 3], *a2 = line_[(y + 1) % 3];
      for (int32_t x = box[0]; x <= box[1]; x++) {
        // each LED runs a little into the ones beside it
        const uint32_t p = a1[x] * 6 + a1[x - 1] + a1[x + 1] + a0[x] + a2[x];
        if (!p) continue;
        // a tenth of each; red and blue share a word, and what goes over 255 stays there
        const uint32_t a = INK[((p >> 16) * 6554) >> 16], b = GLOW[((p & 65535) * 6554) >> 16], rb = (a & 0xff00ff) + (b & 0xff00ff), g = (a & 0xff00) + (b & 0xff00);
        const uint32_t c = ((rb | ((rb >> 8) & 0x10001) * 255) & 0xff00ff) | ((g | ((g >> 8) & 0x100) * 255) & 0xff00);
        if (c & 0xf0f0f0) PFCanvas::setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
      }
    }
  }
  PFCanvas::present();
}
}  // namespace Unknot
