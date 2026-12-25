// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Softly Sown
// Author:  patternflow-lab
// Lineage: original, pattern round 703; seeds on Vogel's spiral (1979), the same turn between every two and a radius that grows as the root of their number, laid flat, in a cup (an exponential map) or on an egg (Lambert's equal-area projection, drawn out)
// Twin:    incoming/pattern-study/patterns/softly-sown.js (the JavaScript is the source of truth)
//
// The device's copy of Softly Sown, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. A tick, 60 a second, moves four knobs, five
// slow angles and sixteen waves of light, an add or two each. A seed takes four
// sines, a dozen table lookups and, for each of the eight or so waves on
// their way, four multiplies and a root from a table. Ninety
// seeds are on the panel at the opening and about a hundred and eighty with
// Seeds at the top. A seed is then drawn as a leaning oval: two 64-bit and
// three 32-bit divisions and a root for the whole of it, two multiplies and a
// lookup for each line, and for each LED under it two multiplies, a lookup and
// a compare. The broad arms at the left end of Turn are the heaviest setting,
// since there the ovals lie over each other eight deep, and more so on the flat
// field near 0.2 of Cup. How bright a seed is from its middle to its rim is a
// table of 257 places, made again for each frame. Where a seed stands on the cup or the egg is a table of 170
// places, worked out again only while Cup turns. Dark LEDs are not drawn. Static
// memory holds it all. No libm, and nothing is allocated.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace SoftlySown {
const char* NAME = "Softly Sown";
const char* const KNOB_LABELS[4] = {"Turn", "Seeds", "Lay", "Cup"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t TICK = 16667;       // microseconds, 60 ticks a second
constexpr int32_t GOLD = 1640531527;  // the golden angle, in 2^32ths of a turn
constexpr int32_t MOST = 1200;        // seeds
constexpr int32_t FLASH = 1376256;    // where the ring of a tap is over
constexpr int32_t FAR_ = 168;         // how far out the map goes, LEDs on the flat field
constexpr int32_t NP = 16;            // waves of light at once
static const uint32_t DYE[6] = {0x03050a, 0x0c1a34, 0x24497e, 0x7d699d, 0xe8ae90, 0xfff0dc};

float turnK = 0.0f, seedsK = 2.0f, layK = 0.0f, cupK = 0.06f;  // where the Lab opens them

// A wave of light: how far it has come, Q12 LED, how strong it is, how soon it fades, and the place it comes from, Q8 LED off the middle of the head.
struct Lit {
  int32_t r, k, w, x, y;
};
static Lit P[NP];
static uint8_t F[FRAME_W * FRAME_H];                                        // how bright each LED is
static int32_t ROOT[MOST + 2];                                              // the root of a seed's number, Q10
static int32_t GROW[178], SPAN[178];                                        // e to the i thirty-seconds, and its mean from 0 to there, Q12
static int32_t R[FAR_ + 2];                                                 // where a seed so far out on the flat field stands, Q8
static int16_t S[FAR_ + 2], Q[FAR_ + 2], D[FAR_ + 2];                       // how large it is there, how much foreshortened, how dark, Q8
static int16_t SIN[1025], FADE[192], RISE[64], BULGE[257], EDGE[257], SWELL[257];
static int16_t NEAR_[1024];  // the root of the top bits of a number, Q8
static uint32_t LUT[256];
static uint32_t ph[5], base;
static int32_t k_[4], want[4], turn, born, next_, at_, flash, acc, cup;
static bool fresh = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
// the sine and cosine of an angle in 65536ths of a turn
static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t cos16(int32_t a) { return sin16(a + 16384); }
// the root of n, bit by bit
static int32_t root(uint32_t n) {
  uint32_t r = 0;
  for (uint32_t b = 32768; b; b >>= 1)
    if ((r + b) * (r + b) <= n) r += b;
  return (int32_t)r;
}

// a root good to a four hundredth, for the ovals
static inline int32_t quick(uint32_t n) {
  const int32_t s = n < 1024 ? 0 : (23 - __builtin_clz(n)) & ~1;
  return ((int32_t)NEAR_[n >> s] << (s >> 1)) >> 8;
}

void setup() {
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int32_t i = 0; i < MOST + 2; i++) ROOT[i] = root((uint32_t)i * 1048576u + 209715u);
  int64_t f = 16777216, g = 4096;
  for (int32_t i = 0; i < 192; i++) FADE[i] = (int16_t)(f >> 16), f = f * 63520 / 65536;
  for (int32_t i = 0; i < 178; i++) GROW[i] = (int32_t)g, SPAN[i] = i ? (int32_t)((g - 4096) * 32 / i) : 4096, g = g * 67616 / 65536;
  for (int32_t i = 0; i < 64; i++) RISE[i] = ((64 - i) * (64 - i) * (64 + 2 * i)) >> 10;
  for (int32_t i = 0; i <= 256; i++) {
    BULGE[i] = root(65536 - i * i);
    SWELL[i] = root(i * 256);
  }
  for (int32_t i = 0; i < 1024; i++) NEAR_[i] = root((uint32_t)i * 65536u);
  for (int32_t v = 0; v < 256; v++) {
    const int32_t n = imin(4, v / 51), t = v - n * 51;
    LUT[v] = 0;
    for (int32_t s = 16; s >= 0; s -= 8) {
      const int32_t a = (DYE[n] >> s) & 255, b = (DYE[n + 1] >> s) & 255;
      LUT[v] |= (uint32_t)(a + (((b - a) * t * 5) >> 8)) << s;
    }
  }
  fresh = true;
}

// One more wave of light sets out. The place it comes from goes round the head once in 70 seconds, never near its middle, stands still at times, and is up to a quarter turn to either side for each wave.
static void lay() {
  const uint32_t m = esp_random();
  Lit& p = P[at_];
  at_ = (at_ + 1) & (NP - 1);
  const int32_t from = ((int32_t)(ph[2] >> 16) + (sin16(ph[4] >> 16) >> 1) + (((int32_t)(m & 65535) - 32768) >> 1)) & 65535, off = 192 + ((m >> 8) & 127);
  p.x = (cos16(from) * 34 * off) >> 14, p.y = (sin16(from) * 50 * off) >> 14;
  p.r = -327680;
  p.k = 214 + ((m >> 24) & 41);
  p.w = 262 + ((m >> 20) & 63);
  next_ = 330 + (m >> 16) / 280;
}
static void step() {
  for (int32_t i = 0; i < 4; i++) k_[i] += (want[i] - k_[i]) >> 2;
  ph[0] += 1253156, ph[1] += 1481003, ph[2] += 1025309, ph[3] += 1009721, ph[4] += 1663823;
  // the turn between two seeds, which wavers a little about the golden angle by itself
  const int32_t k1 = k_[0] >> 8, n = k1 < 0 ? -k1 : k1;
  const int32_t aim = GOLD + (k1 < 0 ? -133647 * ((n * n + n * 256) >> 9) : 38000 * n) + (((sin16(ph[3] >> 16) + sin16(ph[4] >> 16)) * (256 - n)) >> 2);
  turn += (aim - turn) >> 3;
  base += 227847;
  born += 1200;
  if (born >= 65536) born -= 65536, base -= (uint32_t)turn;
  if (--next_ <= 0) lay();
  for (Lit& p : P)
    if (p.k) p.r += 280 + (p.r > 0 ? p.r >> 12 : 0);
  if (flash < FLASH) flash += 2400;
}
// Where a seed so many LEDs out on the flat field stands on the cup or the egg, how large it is there, how much it is foreshortened, how dark.
static void sow(int32_t k4, int32_t row) {
  cup = k4 * 512 + row;
  const int32_t up = imax(0, 51 - k4), deep = (k4 < 15 ? 90 + (((15 - k4) * 623) >> 10) : (up * 640) >> 8) + ((row * imin(36, up)) >> 8), ball = clip(((k4 - 51) * 320) >> 8, 0, 256);
  const int32_t small_ = 65536 / (256 + ((deep * 538) >> 8)), bend = (ball * (512 - ball)) >> 4, flat = imin(256, (ball * 3) >> 1);
  int32_t i = 0;
  for (; i < FAR_ + 2; i++) {
    int32_t r = i * 256, size = 256, squash = 256, lit = 256;
    if (ball) {
      const int32_t z = 4096 - i * i * bend / 1800;
      if (z < 0) break;
      r = (i * root((uint32_t)(4096 + z) * 8192u)) >> 5;
      squash = mix(256, imax(77, z >> 4), flat);
      lit = imin(256, (z * 183) >> 10);
    } else if (deep) {
      const int32_t y = (i * deep * 475) >> 8, j = y >> 8, f = y & 255;
      if (j > 175) break;
      const int32_t g = GROW[j] + (((GROW[j + 1] - GROW[j]) * f) >> 8), m = SPAN[j] + (((SPAN[j + 1] - SPAN[j]) * f) >> 8);
      const int64_t far_ = (int64_t)(i * small_) * m / 4096;
      if (far_ > 25600) break;
      r = (int32_t)far_;
      size = (small_ * root((uint32_t)(g >> 4) * (uint32_t)(m >> 4))) >> 8;
    }
    if (r > 25600) break;
    R[i] = r, S[i] = size, Q[i] = squash, D[i] = lit;
  }
  for (; i < FAR_ + 2; i++) R[i] = 1 << 20, S[i] = S[i - 1], Q[i] = Q[i - 1], D[i] = D[i - 1];
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &turnK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &seedsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &layK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &cupK, -1.0f, 1.0f, 2.0f / 48.0f);
  want[0] = clip(PFMath::ifloor(turnK * 256.0f + 0.5f), -256, 256) * 256;
  want[1] = clip(PFMath::ifloor(seedsK * 256.0f + 0.5f), 0, 1024) * 256;
  want[2] = clip(PFMath::ifloor(layK * 256.0f + 0.5f), -256, 256) * 256;
  want[3] = clip(PFMath::ifloor(cupK * 256.0f + 0.5f), -256, 256) * 256;
  if (fresh) {
    fresh = false;
    memset(P, 0, sizeof(P));
    base = 0, turn = GOLD, born = next_ = at_ = acc = 0, flash = FLASH, cup = -999999;
    for (int32_t i = 0; i < 5; i++) ph[i] = esp_random();
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    for (int32_t i = 0; i < 2400; i++) step();
  }
  if (input.btnPressed[0]) flash = 0;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  for (; acc >= TICK; acc -= TICK) step();
}

// One seed: its middle and its two half widths, out from the middle of the head and round it, Q8, the way out it points, Q14, and its light.
static void seed(int32_t x, int32_t y, int32_t a, int32_t b, int32_t ca, int32_t sa, int32_t lit) {
  const int32_t a2 = a * a, b2 = b * b;
  // as a leaning oval: how tall it is, how far its middle slides aside from one line to the next, and how wide it is at its widest line
  const int32_t c2 = (ca * ca) >> 14, s2 = 16384 - c2, tall2 = (int32_t)(((int64_t)a2 * s2 + (int64_t)b2 * c2) >> 14), tall = quick(tall2) + 1, aside = quick(a2 + b2 - tall2) + 256;
  if (x + aside < 0 || x - aside > FRAME_W * 256) return;
  const int32_t slide = (int32_t)((int64_t)(a2 - b2) * ((ca * sa) >> 14) / (tall2 + 1)), wide = a * b / tall;
  const int32_t per = 65536 / tall, pew = 1048576 / (wide + 1);
  const int32_t y0 = imax(0, (y - tall + 255) >> 8), y1 = imin(FRAME_H - 1, (y + tall) >> 8);
  for (int32_t j = y0; j <= y1; j++) {
    const int32_t dy = j * 256 - y, t = ((dy < 0 ? -dy : dy) * per) >> 8;
    if (t > 255) continue;
    const int32_t mid = x + ((dy * slide) >> 14), half = (wide * BULGE[t]) >> 8, z0 = t * t;
    const int32_t x0 = imax(0, (mid - half + 255) >> 8), x1 = imin(FRAME_W - 1, (mid + half) >> 8);
    uint8_t* p = F + j * FRAME_W + x0;
    int32_t q = (x0 * 256 - mid) * pew;
    for (int32_t i = x0; i <= x1; i++, p++, q += pew * 256) {
      const int32_t u = q >> 12, z = (z0 + u * u) >> 8;
      if (z > 255) continue;
      const int32_t l = (lit * EDGE[z]) >> 8;
      if (l > *p) *p = l;
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  memset(F, 0, sizeof(F));
  const int32_t k1 = (k_[0] + 128) >> 8, k2 = (k_[1] + 128) >> 8, lie = (k_[2] + 128) >> 8, flat = lie < 0 ? ((lie * 156) >> 8) - 100 : ((lie * 356) >> 8) - 100, k3 = k1 > 0 && flat < 0 ? flat - ((flat * ((k1 * k1) >> 8)) >> 8) : flat, k4 = (k_[3] + 128) >> 8;
  const int32_t n = k1 < 0 ? -k1 : k1, row = (n * n) >> 8;
  if (k4 * 512 + (k1 < 0 ? row : 0) != cup) sow(k4, k1 < 0 ? row : 0);
  // how far apart the seeds stand, Q8: 11.5 LEDs, 5.2 at two, 3.8; and which side the egg is lit from
  const int32_t sown = k2 < 512 ? 1340 + (((512 - k2) * (512 - k2) * 1100) >> 18) + (((512 - k2) * 500) >> 9) : 1340 - (((k2 - 512) * 380) >> 9);
  const int32_t ball = clip(((k4 - 51) * 320) >> 8, 0, 256), egg = 256 + ((ball * 140) >> 8);
  const int32_t cx = 8064 + ((sin16(ph[0] >> 16) * (1024 - ball * 3)) >> 14), cy = 16256 + ((sin16(ph[1] >> 16) * 3072) >> 14), side = (int32_t)((ph[2] >> 16) + (sin16(ph[4] >> 16) >> 1)) & 65535;
  const int32_t apart = k1 < 0 ? mix(sown, k2 < 512 ? (sown * 182) >> 8 : 952 - (((k2 - 512) * 60) >> 9), row) : (sown * (256 + ((row * 60) >> 8) - ((ball * 76) >> 8))) >> 8;
  const int32_t long_ = k3 < 0 ? 256 - ((k3 * 420) >> 8) + ((imax(0, -100 - k3) * 340) >> 8) : 256 - ((k3 * 102) >> 8), swell = k4 < 15 ? 25 + (((15 - k4) * 32) >> 8) : (imax(0, 51 - k4) * 178) >> 8;
  // a seed glows from its middle and fades to its rim, but where the petals should close up it is at its full light sooner
  const int32_t full = 278 + ((k1 < 0 ? row * 150 : 0) >> 8) + (k4 < 15 ? ((15 - k4) * 100) >> 8 : 0) + (k3 > 0 ? (k3 * 90) >> 8 : 0);
  for (int32_t i = 0; i <= 256; i++) EDGE[i] = imin(256, ((256 - i) * full) >> 8);
  uint32_t angle = base;
  for (int32_t i = 0; i < MOST; i++, angle += (uint32_t)turn) {
    const int32_t far_ = (apart * (ROOT[i] + (((ROOT[i + 1] - ROOT[i]) * (born >> 8)) >> 8))) >> 10, o = far_ >> 8, f = far_ & 255;
    if (o > FAR_) break;
    const int32_t r = R[o] + (((R[o + 1] - R[o]) * f) >> 8);
    if (r > 23040) break;
    const int32_t a = angle >> 16, ca = cos16(a), sa = sin16(a), x = cx + ((r * ca) >> 14), y = cy + ((((r * egg) >> 8) * sa) >> 14);
    const int32_t size = (apart * (S[o] + (((S[o + 1] - S[o]) * f) >> 8))) >> 8, most = 1024 + 4 * size + (k1 < 0 ? r >> 1 : 0);
    if (x < -most || y < -most || x > FRAME_W * 256 + most || y > FRAME_H * 256 + most) continue;
    // how much of the light it holds
    int32_t w = 9;
    const int32_t mx = x - cx, my = y - cy, bent = (sin16((((mx * 5 + my * 3) >> 4) + (int32_t)(ph[3] >> 16)) & 65535) * 900) >> 14;
    for (const Lit& p : P) {
      if (!p.k || p.r > 1024000) continue;  // long gone past the corner
      const int32_t fx = (mx - p.x) >> 4, fy = (my - p.y) >> 4, ax = fx < 0 ? -fx : fx, ay = fy < 0 ? -fy : fy, r8 = p.r >> 8;
      if (r8 - ax - ay > 1500 || r8 - imax(ax, ay) < -400) continue;  // its light is not here; the root below would say the same
      const int32_t d = (p.r >> 4) - (quick((uint32_t)(fx * fx + fy * fy)) << 4) - bent;
      if (d > -5041 && d < 22880) {
        const int32_t v = d < 0 ? RISE[(-d * 13) >> 10] : FADE[imin(191, (d * p.w) >> 15)];
        w = imax(w, (v * p.k) >> 8);
      }
    }
    if (flash < FLASH) {
      const int32_t d = (flash >> 4) - far_;
      w = imax(w, d < 0 ? (d > -5041 ? RISE[(-d * 13) >> 10] : 0) : FADE[imin(191, (d * 40) >> 15)]);
    }
    const int32_t lean = cos16(a - side);
    w = (w * (220 + ((lean * 36) >> 14))) >> 8;
    const int32_t day = ball ? 256 + (ball >> 2) - ((ball * clip(64 - ((lean * (r >> 5)) >> 14), 0, 140)) >> 8) : 256;
    const int32_t big = (size * (41 + swell + ((SWELL[w] * (118 + swell)) >> 8)) * (256 + (ball >> 2))) >> 16, lit = ((((8 + ((ball * 90) >> 8) + ((w * 247) >> 8)) * day) >> 8) * (D[o] + (((D[o + 1] - D[o]) * f) >> 8))) >> 8;
    const int32_t round = k3 < 0 ? (k3 < -128 ? 199 + (((k3 + 128) * 90) >> 8) : 256 + ((k3 * 115) >> 8)) : 256 + ((((k3 * imin(256, (r * 21) >> 8)) >> 8) * 900) >> 8);
    // near the middle a seed is rounder, or they would run together
    int32_t out = imax(128, (((big * (256 + (((long_ - 256) * imin(256, r >> 4)) >> 8))) >> 8) * (Q[o] + (((Q[o + 1] - Q[o]) * f) >> 8))) >> 8) + 115;
    int32_t over = imax(128, (big * round) >> 8);
    // in an arm the seeds stand closer behind each other the farther out, and need not be so thick
    if (k1 < 0) {
      over = mix(over, imax(over, (((r * 130) >> 8) * (77 + ((w * 115) >> 8))) >> 8), row);
      over = imax(over, (row * 400) >> 8);
      out = mix(out, clip(230 + 8 * apart * size / (r + 256), 500, imax(500, (out * 5) >> 2)), row);
    }
    seed(x, y, imin(out, 10240), imin(over + 115, 10240), ca, sa, imin(255, lit));
  }
  const uint8_t* p = F;
  for (int32_t y = 0; y < FRAME_H; y++)
    for (int32_t x = 0; x < FRAME_W; x++, p++)
      if (*p) {
        const uint32_t c = LUT[*p];
        PFCanvas::setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
      }
  PFCanvas::present();
}
}  // namespace SoftlySown
