// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Corolla
// Author:  patternflow-lab
// Lineage: original, pattern round 688; the caustic of an irregular water-drop lens, by tracing rays: a net of 4,900 thirty times a second through a surface with two, three and four lobes, each a damped oscillator, and with rings that run out across it; what bounces once inside the drop comes down turned half round
// Twin:    incoming/pattern-study/patterns/corolla.js (the JavaScript is the source of truth)
//
// The device's copy of Corolla, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it into
// Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. The light is one 32-bit word an LED, the inner
// light in the low half and the outer in the high. A tick, 30 a second, takes a
// sixty-fourth off every word with a shift, a mask and a subtraction, then sends
// a net of 4,892 rays through the drop, less those the lamp does not reach and
// every other one of the faint. Where a ray lands is a cubic in x, part of it
// worked out once a tick and part once a row, so a ray is some fifteen
// multiplies, four looks into tables and four words added to. The three springs,
// the drop's curve and the framing are a few hundred multiplies a tick between
// them. A frame lays the bounced light over the rest, a word an LED from the
// far end of the same buffer, shares each LED's light with the eight round it by
// shifts, and holds it against those two away with one multiply. An LED that is
// lit is then two multiplies and three looks into tables; dark ones are passed
// over. setup() builds the sine, the tables and the colours and sends 40 ticks of
// rays. PFMem gives 114.5 KB, 33.5 for the light and 81 for the colours. No libm,
// and nothing allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Corolla {
const char* NAME = "Corolla";
const char* const KNOB_LABELS[4] = {"Petals", "Focus", "Veils", "Lamp"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, P = W + 2, N = P * (H + 2);  // the light is kept with a rim of one LED round the panel, so that it runs off the edge as bright as it came
constexpr int32_t TICK = 33333;                      // microseconds, 30 ticks a second
constexpr int32_t GX = 56, GY = 108, BINS = 512;     // rays across the drop and down it, as the panel is taller than it is wide; steps of the squared radius
static const uint32_t HUE[6][3] = {{0x6e160a, 0xff7d2d, 0xffb78b}, {0x8c2c14, 0xffc369, 0xffdeac}, {0x731240, 0xff8ca5, 0xffbfcd}, {0x2c1287, 0xa06eff, 0xcaafff}, {0x06208c, 0x3296ff, 0x8ec5ff}, {0x003260, 0x32d7eb, 0x8ee9f4}};  // from the innermost light to the outermost: low, full, hottest
// how far the clocks go in a tick, 2^32 to a turn
constexpr int32_t CLOCKS = 12;
static const uint32_t PACE[CLOCKS] = {830000, 1640000, 1090000, 1260000, 1860000, 620000, 1460000, 740000, 2040000, 1160000, 2900000, 520000};
// the three ways the drop is out of round: two lobes, three and four. How stiff each is and how it is damped, Q16 a tick
static const int32_t STIFF[3] = {353, 870, 1841};
constexpr int32_t DAMP = 4800;

float petalsK = 0.0f, focusK = 2.0f, veilsK = 0.0f, lampK = 0.06f;  // where the Lab opens them

static int16_t SIN[1025];                 // Q14, Bhaskara's rational sine
static int16_t XS[GX], YS[GY], OX[32], OY[32], RAD[BINS];  // where the rays go through the drop, Q14 from its middle, how the grid is shifted from tick to tick, and the radius of a bin
static uint8_t ROW[GY], FROM[GY];                  // the first ray of a row that can meet the drop
static int32_t X1[GX], X2[GX], XM[GX], XU[GX], XV[GX];  // the grid as it is shifted in this tick, its square, what it does to the colour, and the part of where a ray lands that is the same in every row
static uint8_t SEEN[2048];                // how bright that much light looks
static uint16_t INV[2048];                // to divide by that much light
static int16_t T[BINS], M[BINS];          // the drop's curve, and how much of the light there is the outer kind
static int16_t LIT[64];                   // the lamp, by how far a ray is to its side of the drop
static int16_t E[BINS + 128];              // how much light goes through; past the rim, none
static uint32_t BOTH[3 * P];              // three rows of the light and of what bounces back, together
static uint32_t DOWN[P];                  // a row of light, shared out with the rows above and below
static uint16_t LIGHT[5 * W];             // five rows of how much light there is
static uint16_t OUTER[5 * W];             // and how much of it is the outer kind
static int32_t WIDE[W + 4];               // a row of it with those two away
static uint32_t *F = nullptr, *TINT = nullptr;
static uint32_t ph[CLOCKS];
static int32_t q[6], v[6], L[6], is_[4], sum[5];
static int32_t acc = 0, turn_ = 0, held = 0, round_ = 0, slack = 256, dim = 256, gx = 0, gy = 0, sx = 0, sy = 0, cx = 0, cy = 0, lamp = 0;

static inline int32_t clip(int32_t a, int32_t lo, int32_t hi) { return a < lo ? lo : a > hi ? hi : a; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
// the sine of an angle in 65536ths of a turn
static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t cos16(int32_t a) { return sin16(a + 16384); }
static inline int32_t ease(int32_t a) { return a <= 0 ? 0 : a >= 256 ? 256 : (a * a * (768 - 2 * a)) >> 16; }
static uint32_t root(uint32_t a) {
  uint32_t r = 0;
  for (uint32_t b = 32768; b; b >>= 1)
    if ((r + b) * (r + b) <= a) r += b;
  return r;
}
// a clock's swing, Q14, from two of them
static inline int32_t sway(int32_t k, int32_t j) { return (150 * sin16(ph[k] >> 16) + 106 * sin16(ph[j] >> 16)) >> 8; }
// which side the lamp is on. It lingers at the sides, where the light stands tall, and passes quickly over and under
static void walk() {
  const int32_t a = ph[5] >> 16;
  lamp = a - ((1200 * sin16(a * 2 + 3640)) >> 14);
}
// where the lobes are being drawn to, Q13
static void aim(int32_t i) {
  const int32_t k1 = is_[0];
  int32_t a, r;
  if (i == 0) a = 4600 + ((1600 * sway(1, 4)) >> 14), r = (int32_t)(ph[0] >> 16) * 2 + ((9000 * sway(5, 8)) >> 14);
  else if (i == 1) a = 8200 + ((1500 * sway(3, 6)) >> 14), r = lamp * 3 + 53248 - ((5000 * sin16(lamp * 2)) >> 14) + ((5500 * clip(sway(9, 4) * 4, -16384, 16384)) >> 14);
  else a = 3500 + ((1300 * sway(9, 1)) >> 14), r = (int32_t)(ph[11] >> 16) + ((9000 * sway(6, 3)) >> 14);
  // toward two lobes or toward four
  if (k1 < 0) a += i == 0 ? (-k1 * 5200) >> 8 : i == 1 ? (k1 * 2600) >> 8 : (k1 * 1200) >> 8;
  else a += i == 0 ? -((k1 * 1400) >> 8) : i == 1 ? -((k1 * 6400) >> 8) : (k1 * 6400) >> 8;
  gx = (a * cos16(r)) >> 14, gy = (a * sin16(r)) >> 14;
}
static void sim() {
  for (int32_t k = 0; k < CLOCKS; k++) ph[k] += PACE[k];
  walk();
  for (int32_t i = 0; i < 3; i++) {
    aim(i);
    for (int32_t k = 0; k < 2; k++) {
      int32_t &p = q[2 * i + k], &s = v[2 * i + k];  // Q13 with 8 more bits
      s += (((k ? gy : gx) * 256 - p) >> 8) * STIFF[i] >> 8;
      s -= ((s >> 4) * DAMP) >> 12;
      p += s;
    }
  }
  // a tap draws the drop up round, all but still, and then it slackens again
  if (held) held--, round_ = imin(4096, round_ + 200);
  else round_ = imax(0, round_ - 30);
  slack = 256 - ease(round_ >> 4);
  for (int32_t i = 0; i < 6; i++) L[i] = ((q[i] >> 8) * slack) >> 8;
}
// the drop's own curve by the squared radius: how much a ray is bent toward the middle for each step out, Q13
static void curve() {
  const int32_t k2 = is_[1], k3 = is_[2], k4 = is_[3], lo = ((k4 * (k4 < 0 ? 4 : 50)) >> 8) - 1, hi = 38 + ((k4 * (k4 < 0 ? 2 : 50)) >> 8);
  dim = 256 - ((k4 * (k4 < 0 ? 96 : 216)) >> 8);
  for (int32_t i = 0; i < 64; i++) {
    const int32_t e = ease((i - 32 + lo) * 256 / hi);
    LIT[i] = (((e * e) >> 8) * dim) >> 8;
  }
  const int32_t al = ((-2600 + k2 * 9 + ((2000 * sway(8, 2)) >> 14)) * slack + 2400 * (256 - slack)) >> 8, ep = 1500 + ((900 * sway(4, 9)) >> 14), rip = ((3300 + ((k3 * (k3 < 0 ? 3300 : 500)) >> 8)) * slack) >> 8, wave = 270000 + (k3 > 0 ? k3 * 400 : 0), run = ph[10] >> 16, deep = 96 - ((k3 * (k3 < 0 ? 196 : 60)) >> 8), fine = 80 + (k3 > 0 ? k3 >> 2 : 0);
  for (int32_t i = 0; i < BINS; i++) {
    const int32_t r = RAD[i];
    T[i] = al - ((ep * i) >> 9) + ((((rip * ease((r - 6800) >> 5)) >> 8) * cos16(((r * (wave >> 4)) >> 10) - run)) >> 14);
    // how much light goes through: none at the very rim, and little inside a third of the way out, where it would all come down in a knot; and in pleats toward the rim, so that a sheet has a grain
    const int32_t lit = (ease((15200 - r) >> 5) * ((ease((r - 5500) >> 5) * ease((r - 5500) >> 5)) >> 8) * 2040) >> 16, pleat = deep + (((cos16(r * fine - (int32_t)(ph[8] >> 16)) + 16384) * (256 - deep)) >> 15);
    E[i] = (lit * (256 + (((pleat - 256) * ease((r - 7600) >> 4)) >> 8))) >> 8;
  }
}
// the frame follows the light: where the rays of the last tick came down, and how far from the middle, so that the flower stays whole and in the middle of the panel
static void frame(int32_t by) {
  const int32_t n = sum[0] >> 6;
  if (n < 1) return;
  const int32_t x = sum[1] / n, y = sum[2] / n;  // Q6 LEDs
  if (slack < 240) by = 4;  // the bud is drawn to the middle quicker, and is not made larger
  else {
    const int32_t w = clip(sx * (800 + ((60 * sway(7, 3)) >> 14)) / imax(64, sum[3] / n), 2200, 14000), h = clip(sy * (2300 + ((120 * sway(6, 8)) >> 14)) / imax(128, sum[4] / n), 4800, imin(24000, w * 3));
    sx += (w - sx) >> by, sy += (h - sy) >> by;
  }
  const int32_t reach = slack * 9;
  cx += ((2048 + ((reach * cos16(lamp)) >> 16) - x) * 4) >> by, cy += ((4096 + ((reach * sin16(lamp)) >> 15) - y) * 4) >> by;
}
static void trace() {
  turn_ = (turn_ + 1) & 31;
  const int32_t p = turn_, ox = OX[p], cd = L[0], sd = L[1], cb = L[2], sb = L[3], cg = L[4], sg = L[5], SX = sx, SY = sy, CX = cx + 128, CY = cy + 128;
  const int32_t mx = (28 * cos16(lamp)) >> 14, my = (28 * sin16(lamp)) >> 14;
  for (int32_t i = 0; i < GX; i++) X1[i] = XS[i] + ox, X2[i] = (X1[i] * X1[i]) >> 14, XM[i] = mx * X1[i], XU[i] = ((cg * X1[i]) >> 14) * X2[i], XV[i] = ((sg * X1[i]) >> 14) * X2[i];
  uint32_t* const f = F;
  if (slack < 128) for (int32_t i = 0; i < N; i++) f[i] -= (f[i] >> 3) & 0x1fff1fffu;  // while the drop is pulled round, the light is quick
  else for (int32_t i = 0; i < N; i++) f[i] -= (f[i] >> 6) & 0x03ff03ffu;
  int32_t dark = 0;  // where the lamp begins
  while (dark < 64 && LIT[dark] < 3) dark++;
  dark = (dark - 32) * 16384;
  int32_t n = 0, U = 0, V = 0, du = 0, dv = 0;  // all the light there is, where its middle is and how far it lies from the panel's
  for (int32_t j = 0; j < GY; j++) {
    const int32_t y = YS[j] + OY[(p + ROW[j]) & 31], yy = (y * y) >> 14, y3 = (yy * y) >> 14, tint = my * y;
    int32_t from = FROM[j], end = GX - from;
    while (from < end && XM[from] + tint < dark) from++;
    while (from < end && XM[end - 1] + tint < dark) end--;
    if (from == end) continue;
    const int32_t u2 = cb + ((3 * sg * y) >> 14), u1 = cd + ((2 * sb * y - 3 * cg * yy) >> 14), u0 = (sd * y - cb * yy - sg * y3) >> 14;
    const int32_t v2 = sb - ((3 * cg * y) >> 14), v1 = sd - ((2 * cb * y + 3 * sg * yy) >> 14), v0 = (cg * y3 - cd * y - sb * yy) >> 14;
    const int32_t grain = j * 3 + p * 6;
    for (int32_t i = from; i < end; i++) {
      const int32_t x = X1[i], b = (X2[i] + yy) >> 5;
      const int32_t sl = (XM[i] + tint) >> 14;
      int32_t g = (E[b] * LIT[sl + 32]) >> 8;
      if (g < 30 || b < 190) {  // of the faint ones, and toward the middle, where they fall close together, every other ray and twice as bright
        if (g < 10 || (i + j + p) & 1) continue;
        g *= 2;
      }
      const int32_t t = T[b], xx = X2[i], u = ((XU[i] + u2 * xx + (u1 + t) * x) >> 14) + u0, w = ((XV[i] + v2 * xx + v1 * x + t * y) >> 14) + v0;
      const int32_t px = CX + ((u * SX) >> 13), py = CY + ((w * SY) >> 13), X = px >> 8, Y = py >> 8;
      const int32_t e = g >> 3, ax = X - 32, ay = Y - 64;
      n += e, U += e * X, V += e * Y, du += e * (ax < 0 ? -ax : ax), dv += e * (ay < 0 ? -ay : ay);
      if ((uint32_t)X > W || (uint32_t)Y > H) continue;
      const int32_t m = clip(M[b] + sl * 3, 0, 255), gb = (g * m + (((i * 5 + grain) & 15) << 4) + 8) >> 8, fx = (px & 255) >> 4, fy = (py & 255) >> 4, w3 = (fx * fy) >> 4, w2 = fy - w3, w1 = fx - w3, w0 = 16 - fx - w2;
      const uint32_t c = (uint32_t)(g - gb) | (uint32_t)gb << 16;
      uint32_t* const o = f + Y * P + X;
      if (!((o[0] | o[1] | o[P] | o[P + 1]) & 0x80008000u)) o[0] += c * w0, o[1] += c * w1, o[P] += c * w2, o[P + 1] += c * w3;
    }
  }
  sum[0] = n, sum[1] = U, sum[2] = V, sum[3] = du, sum[4] = dv;
}
static void hand(int32_t by) {
  const float k[4] = {petalsK, focusK, veilsK, lampK};
  for (int32_t i = 0; i < 4; i++) {
    const int32_t want = clip(PFMath::ifloor(k[i] * 256.0f), i == 1 ? 0 : -256, i == 1 ? 1024 : 256), s = i == 1 ? 2 * by : by;
    is_[i] += clip(want - is_[i], -s, s);
  }
}

void setup() {
  if (!F) F = (uint32_t*)PFMem::alloc(N * sizeof(uint32_t));
  if (!TINT) TINT = (uint32_t*)PFMem::alloc(81 * 256 * sizeof(uint32_t));
  if (!F || !TINT) return;
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t a = i * (512 - i), s = (int32_t)(((int64_t)a * 262144) / (1310720 - 4 * a));
    SIN[i] = s;
    SIN[i + 512] = -s;
  }
  for (int32_t i = 0; i < GX; i++) XS[i] = (2 * i - GX) * 15300 / GX - ((2 * i - GX) * 15300 % GX < 0);
  for (int32_t i = 0; i < GY; i++) YS[i] = (2 * i - GY) * 15300 / GY - ((2 * i - GY) * 15300 % GY < 0);
  for (int32_t j = 0; j < GY; j++) {
    const int32_t n = YS[j] < 0 ? YS[j] + YS[1] - YS[0] : YS[j];  // the nearer end of the step
    int32_t i = 0;
    while (i < GX / 2 && ((XS[i + 1] * XS[i + 1]) >> 14) + ((n * n) >> 14) >= 14288) i++;
    FROM[j] = i;
  }
  // one grid, shifted every tick, thirty-two ways in turn and each row in its own order, so that the light falls between where it fell before
  for (int32_t i = 0; i < 32; i++) OX[i] = (((i * 19) & 31) * (XS[1] - XS[0])) >> 5, OY[i] = (((i * 27) & 31) * (YS[1] - YS[0])) >> 5;
  for (int32_t j = 0; j < GY; j++) ROW[j] = ((j * j * 7919 + j * 104729) >> 9) & 31;
  for (int32_t i = 0; i < BINS; i++) RAD[i] = root((i * 2 + 1) * 262144), M[i] = 28 + ((ease((RAD[i] - 8300) >> 5) * 199) >> 8);
  // faint light is lifted a little, so that the thin part of a petal shows
  for (int32_t i = 0; i < 2048; i++) {
    const uint32_t s = root((uint32_t)i * 2097152u), r = (s + i * 224) >> 3, w = r * r / (r + 4000);  // Q16
    const int32_t l = imin(255, w * 256 * 9 / (w * 7 + 65536));
    SEEN[i] = l * (l + 500) / 755;  // and the sheets lie dark, so that the folds are what is seen
    INV[i] = imin(65535, 2097152 / (i + 1));
  }
  for (int32_t f = 0; f <= 80; f++)
    for (int32_t l = 0; l < 256; l++) {
      const int32_t e = imin(4, f >> 4), t = f - 16 * e, w = ease(l * 256 / 150), h = ease((l - 226) * 256 / 29);
      uint32_t c = 0;
      for (int32_t s = 16; s >= 0; s -= 8) {
        int32_t at[3];
        for (int32_t k = 0; k < 3; k++) at[k] = (((HUE[e][k] >> s) & 255) * (16 - t) + ((HUE[e + 1][k] >> s) & 255) * t) >> 4;
        c = c << 8 | (uint32_t)((((((at[0] * (256 - w) + at[1] * w) >> 8) * l) >> 8) * (256 - h) + ((at[2] * l) >> 8) * h) >> 8);
      }
      TINT[f * 256 + l] = c;
    }
  hand(1024);
  for (int32_t k = 0; k < CLOCKS; k++) ph[k] = esp_random();
  walk();
  for (int32_t i = 0; i < 3; i++) aim(i), q[2 * i] = gx * 256, q[2 * i + 1] = gy * 256;
  for (int32_t i = 0; i < 200; i++) sim();
  curve(), sx = 5000, sy = 9000, cx = 8192, cy = 16384;
  for (int32_t i = 0; i < N; i++) F[i] = 0;
  for (int32_t i = 0; i < 16; i++) trace(), frame(1);
  for (int32_t i = 0; i < N; i++) F[i] = 0;
  for (int32_t i = 0; i < 24; i++) sim(), curve(), frame(5), trace();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &petalsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &focusK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &veilsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &lampK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!F || !TINT) return;
  if (input.btnPressed[0]) held = 34;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, hand(16), sim(), curve(), frame(5), trace();
}

// three eighths of the light bounces once inside the drop and comes down again on the far side, turned half round and all of the outer kind
static void both(int32_t y) {
  uint32_t* r = BOTH + (y % 3) * P;
  const uint32_t *f = F + y * P, *m = F + (N - 1 - y * P);
  for (int32_t x = 0; x < P; x++, m--) {
    const uint32_t v = f[x], w = *m, b = (v >> 16) + ((((w & 65535) + (w >> 16)) * 3) >> 3);
    r[x] = (v & 65535) | (b | (0u - (b >> 16))) << 16;  // held at the most a lane can take
  }
}
void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (F && TINT) {
    const int32_t wash = 14 + ((14 * sway(8, 11)) >> 14);
    both(0), both(1);
    for (int32_t y = 0; y < H + 2; y++) {
      if (y < H) {
        both(y + 2);
        // an LED shares its light with the eight round it, down and then across
        const uint32_t *r0 = BOTH + (y % 3) * P, *r1 = BOTH + ((y + 1) % 3) * P, *r2 = BOTH + ((y + 2) % 3) * P;
        uint16_t* light = LIGHT + (y % 5) * W;
        uint16_t* outer = OUTER + (y % 5) * W;
        for (int32_t x = 0; x < P; x++) DOWN[x] = ((r0[x] >> 2) & 0x3fff3fffu) + ((r1[x] >> 1) & 0x7fff7fffu) + ((r2[x] >> 2) & 0x3fff3fffu);
        for (int32_t x = 0; x < W; x++) {
          const uint32_t two = ((DOWN[x] >> 2) & 0x3fff3fffu) + ((DOWN[x + 1] >> 1) & 0x7fff7fffu) + ((DOWN[x + 2] >> 2) & 0x3fff3fffu), b = two >> 16, n = (two & 65535) + b;
          light[x] = n >> 3, outer[x] = b >> 5;
        }
      }
      if (y < 2) continue;
      // the rays are a net, and it must not show: what an LED differs from those two away is held back by three sixteenths of their light, so that a ripple goes and a fold stays
      const int32_t Y = y - 2;
      const uint16_t *up = LIGHT + (imax(0, Y - 2) % 5) * W, *at = LIGHT + (Y % 5) * W, *low = LIGHT + (imin(H - 1, Y + 2) % 5) * W;
      const uint16_t* outer = OUTER + (Y % 5) * W;
      for (int32_t x = 0; x < W; x++) WIDE[x + 2] = up[x] + 2 * at[x] + low[x];
      WIDE[0] = WIDE[1] = WIDE[2], WIDE[W + 2] = WIDE[W + 3] = WIDE[W + 1];
      for (int32_t x = 0; x < W; x++) {
        const int32_t a = (WIDE[x] + 2 * WIDE[x + 2] + WIDE[x + 4]) >> 4;
        if (a < 112 && at[x] < 112) continue;
        const int32_t t = (a * 3) >> 4, e = at[x] - a, n = a + (e > t ? e - t : e < -t ? e + t : 0);
        if (n < 112) continue;
        const uint32_t c = TINT[((((outer[x] * INV[imin(2047, at[x] >> 2)]) >> 11) * 3 >> 6) + wash) * 256 + SEEN[imin(2047, n >> 2)]];
        PFCanvas::setPixel(x, Y, c >> 16, (c >> 8) & 255, c & 255);
      }
    }
  }
  PFCanvas::present();
}
}  // namespace Corolla
