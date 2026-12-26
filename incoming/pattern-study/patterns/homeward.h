// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Homeward
// Author:  patternflow-lab
// Lineage: original, pattern round 721; the light trails of a long exposure, with every lamp a head and a fading tail on one strand of a road laid out in perspective, and the light swept off each road to one side
// Twin:    incoming/pattern-study/patterns/homeward.js (the JavaScript is the source of truth)
//
// The device's copy of Homeward, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Each road is cut into 64 pieces, and where they lie and which way is
// across them is worked out once a frame, with two sines, two divides and one
// more for the width of each piece. A strand asks at every cut how long ago a
// lamp went by, three look-ups in one table, and lays its light a piece at a
// time: one divide by table for how far it leans, then a row at a time, two or
// three LEDs across. At the opening that is some 510 pieces and 4200 additions
// a frame, and at the most lanes 1240 and 11200. Two sheets take the light,
// rose and gold apart. The veil goes over each sheet once, a sum carried along
// the row and one carried down from the row above, and an LED with no light
// near it is passed by. The colours are two look-ups for an LED that is lit.
// Nothing here is a float but the knobs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Homeward {
const char* NAME = "Homeward";
const char* const KNOB_LABELS[4] = {"Bends", "Lanes", "Veil", "Hue"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667, EW = W_ + 4, EH = H_ + 4;  // microseconds, 60 ticks a second; the light is gathered with two LEDs to spare on every side
constexpr int32_t NS = 64, NL = 10, NT = NL * 2, CAR = 512, MID = 1800, FULL = 2048;  // the road is cut into 64 pieces; ten strands away and ten home; steps of tail from one lamp to the next; and half the dark between the two roads, 256ths of an LED at your feet
constexpr uint32_t GO[5] = {820000u, 1030555u, 810000u, 1290000u, 1010000u}, FROM[5] = {3014354560u, 1503238553u, 1503238553u, 1900000000u, 2500000000u};  // five slow waves, one for where the bends are, two for how far the second road runs ahead of the first, one for how deep they go and one for the sway: how fast each turns, 4294967296ths of a turn in a tick, and where it starts
constexpr uint32_t AWAY[5][5] = {  // what a level of light looks like going up, for five places of the last knob
  {0x000000, 0x042c3c, 0x10647c, 0x4ca4b4, 0xb8e4e0},
  {0x000000, 0x180c40, 0x402890, 0x8060c8, 0xccbcf0},
  {0x000000, 0x2c081c, 0x701a44, 0xbc507c, 0xf0b4bc},
  {0x000000, 0x340c08, 0x8c2c20, 0xd46c50, 0xf4c0a0},
  {0x000000, 0x341804, 0x945010, 0xdc9840, 0xf8dca0},
};
constexpr uint32_t HOME[5][5] = {  // and coming down
  {0x000000, 0x30101c, 0x883050, 0xd87088, 0xf8c8b8},
  {0x000000, 0x34120c, 0x9c3c28, 0xe88058, 0xf8d4a0},
  {0x000000, 0x341c04, 0xa06418, 0xe8b04c, 0xf8e8b0},
  {0x000000, 0x242804, 0x6c7c14, 0xbccc48, 0xf0f4b0},
  {0x000000, 0x043020, 0x10805c, 0x44c894, 0xc0f4d0},
};

float bendsK = 0.0f, lanesK = 2.0f, veilK = 0.0f, hueK = 0.06f;  // where the Lab opens them

static uint16_t *away = nullptr, *home = nullptr;
static uint32_t *one = nullptr, *two = nullptr;
static int16_t SIN[1025], LEVEL[FULL], TAIL[CAR * 3];
static int32_t OVER[512], PACE[NT], GAP[NT], SET[NT], Y_[NS + 1], SIZE[NS + 1], LONG[NS + 1], GLOW[NS + 1];
static int32_t k_[4], want[4], acc = 0, hue = -1000;
static int32_t row[EW], x_[NS + 1], ax[NS + 1], ay[NS + 1], half_[NS + 1];
static uint32_t ph[5], run_[NT];
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
static inline int32_t sin14(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t far(int32_t a, int32_t b) {  // how long a side is, near enough
  const int32_t p = iabs(a), q = iabs(b);
  return p > q ? p + ((q * 3) >> 3) : q + ((p * 3) >> 3);
}
static uint32_t hash(uint32_t n) {
  uint32_t h = (n * 374761393u) ^ 0x5bd1e995u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return h ^ (h >> 16);
}
static inline int32_t lamp(int32_t r, int32_t car) { return 168 + (int32_t)((hash((uint32_t)(r * 256 + (car & 255))) >> 3) % 89); }  // how bright each lamp is, 256ths

// The colours of 1024 levels of light, t 256ths of the way from A to B.
static void ramp(uint32_t* C, const uint32_t* A, const uint32_t* B, int32_t t) {
  for (int32_t i = 0; i < 1024; i++) {
    const int32_t n = i >> 8, f = i & 255;
    uint32_t c = 0;
    int32_t top = 0;
    for (int32_t b = 16; b >= 0; b -= 8) {
      const int32_t v = mix(mix((A[n] >> b) & 255, (A[n + 1] >> b) & 255, f), mix((B[n] >> b) & 255, (B[n + 1] >> b) & 255, f), t);
      c = (c << 8) | (uint32_t)v, top = imax(top, v);
    }
    C[i] = top > 12 ? c : 0;  // under what the panel shows
  }
}

void setup() {
  if (!away) away = (uint16_t*)PFMem::alloc(EW * EH * sizeof(uint16_t));
  if (away && !home) home = (uint16_t*)PFMem::alloc(EW * EH * sizeof(uint16_t));
  if (home && !one) one = (uint32_t*)PFMem::alloc(1024 * sizeof(uint32_t));
  if (one && !two) two = (uint32_t*)PFMem::alloc(1024 * sizeof(uint32_t));
  if (!two) return;
  for (int32_t i = 0; i <= 512; i++) {  // Bhaskara's rational sine
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q, SIN[i + 512] = (int16_t)-q;
  }
  uint32_t a = 16777216, b = 16777216;
  for (int32_t i = 0; i < FULL; i++) {  // light saturates the way film does, a quick part and a slow one, 1023rds
    LEVEL[i] = (int16_t)((757ull * (16777216u - a) + 266ull * (16777216u - b)) / 16777216u);
    if (i >= 6) a = (uint32_t)(((uint64_t)a * 65026) / 65536), b = (uint32_t)(((uint64_t)b * 65472) / 65536);
  }
  for (int32_t i = 0; i < 512; i++) OVER[i] = 16777216 / (i + 512);  // one over 512 to 1023, 16777216ths
  for (int32_t i = 0; i < NT; i++) {  // of every strand, how fast its lamps go, 65536ths of the way to the next one in a tick, how close they follow, 256ths, and how far it lies off its place, 256ths of an LED
    PACE[i] = 140 + (int32_t)(hash(i + 40) & 47);
    GAP[i] = 206 + (int32_t)(hash(i + 80) & 127);
    SET[i] = (int32_t)(hash(i + 120) & 127) - 64;
  }
  for (int32_t i = 0; i <= NS; i++) {  // from your feet to the far end: how high on the panel, how near, how much road lies before it, 65536ths of the way from lamp to lamp, and how bright a lamp is there
    const int32_t p = (NS - i) * 4, q = (p * p) >> 8, f = clip((i - 40) * 11, 0, 256);
    Y_[i] = 2300 + ((p * 27000 + q * 4900) >> 8), SIZE[i] = 32 + ((p * 90 + q * 134) >> 8);
    LONG[i] = i ? LONG[i - 1] + 400000 / (96 + SIZE[i]) : 0;
    GLOW[i] = ((76 + ((SIZE[i] * 180) >> 8)) * (256 - ((f * f * (704 - 2 * f)) >> 16))) >> 8;
  }
  for (int32_t i = 0, t = 65535; i < CAR * 3; i++) {  // how a lamp fades behind itself, over the next three, 256ths
    const int32_t u = imin(256, i * 2);
    TAIL[i] = (int16_t)(((t >> 8) * ((u * u * (768 - 2 * u)) >> 16)) >> 8), t -= (t * 260) >> 16;
  }
  first = true, acc = 0, hue = -1000;
}

static void step() {
  for (int32_t i = 0; i < 4; i++) {
    const int32_t d = want[i] - k_[i], e = d >> 3;
    k_[i] += e ? e : d > 0 ? 1 : 0;
  }
  for (int32_t i = 0; i < 5; i++) ph[i] += GO[i];
  for (int32_t i = 0; i < NT; i++) run_[i] += (uint32_t)PACE[i];
}

void update(float dt, const InputFrame& input) {
  if (!two) return;
  static float* const knob[4] = {&bendsK, &lanesK, &veilK, &hueK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {1.0f, 4.0f}, {-1.0f, 1.0f}, {-1.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), i == 1 ? 256 : -256, i == 1 ? 1024 : 256);
  }
  if (first) {
    first = false;
    const uint32_t seed = esp_random();
    for (uint32_t i = 0; i < 5; i++) ph[i] = FROM[i] + (hash(seed + i) >> 5);  // near the pose it opens best in, never quite the same
    for (uint32_t i = 0; i < NT; i++) run_[i] = hash(seed + i + 9);
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
  }
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

static inline void add(uint16_t& to, int32_t v) { to = (uint16_t)imin(65535, to + v); }
// One piece of a strand, laid along the way it runs furthest: an LED at a time, and across it as many LEDs as it is wide.
static void thread(uint16_t* to, int32_t along, int32_t over, int32_t most, int32_t wide, int32_t p, int32_t q, int32_t pl, int32_t p1, int32_t q1, int32_t ql, int32_t half) {
  const int32_t run = p1 - p, reach = run >> 5;
  int32_t slope = 0, dw = 0;  // how far it leans, and how the light changes along it
  if (reach > 511) {
    const int32_t e = 22 - __builtin_clz((uint32_t)reach), inv = OVER[(reach >> e) - 512];
    slope = (((q1 - q) >> 8) * inv) >> (5 + e), dw = ((ql - pl) * (inv >> 3)) >> (4 + e);
  }
  int32_t m = (p + 32768) >> 16, end = (p1 + 32768) >> 16;
  const int32_t off = m * 65536 - p;
  int32_t v = q + 32768 + (((slope >> 4) * (off >> 4)) >> 8), w = pl * 64 + (((dw >> 4) * (off >> 8)) >> 4);
  if (m < 0) v -= slope * m, w -= dw * m, m = 0;
  if (end > most) end = most;
  for (uint16_t* o = to + m * along; m <= end; m++, o += along, v += slope, w += dw) {
    const int32_t c = (imin(p1, m * 65536 + 32768) - imax(p, m * 65536 - 32768)) >> 8, lit = (imax(0, w >> 6) * c) >> 8;  // how much of this LED it runs past, 256ths
    int32_t l = v - half, r = v + half, i = l >> 16, n = r >> 16;
    if (i < 0) i = 0, l = 0;
    if (n > wide) n = wide, r = wide * 65536 + 65535;
    if (i > n) continue;
    uint16_t* d = o + i * over;
    if (i == n) {
      add(*d, (lit * ((r - l) >> 8)) >> 8);
      continue;
    }
    add(*d, (lit * (256 - ((l >> 8) & 255))) >> 8);
    for (d += over, i++; i < n; i++, d += over) add(*d, lit);
    add(*d, (lit * ((r >> 8) & 255)) >> 8);
  }
}

// The light that falls off a road to one side: every row is swept outward, and each row leans on the one above so that nothing ends on a line.
static void haze(uint16_t* to, bool side, int32_t rate, int32_t air) {
  memset(row, 0, sizeof(row));
  const int32_t w = side ? 1 : -1;
  for (int32_t v = 0; v < EH; v++) {
    uint16_t* d = to + v * EW + (side ? 0 : EW - 1);
    int32_t* c = row + (side ? 0 : EW - 1);
    for (int32_t n = 0, a = 0; n < EW; n++, d += w, c += w) {
      const int32_t l = *d;
      if (!(l | a | *c)) continue;  // no light here yet
      *c += (a - *c) >> 3;
      *d = (uint16_t)imin(65535, l + ((*c * air) >> 12));
      a += ((l * 16 - a) * rate) >> 8;
    }
  }
}
static inline uint32_t over(uint32_t a, uint32_t b) { return a + b - ((a * b + 128) >> 8); }  // two lights on one LED, which never pass white

void draw() {
  if (!two) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t n = 256 + (k_[1] - 256) * 3, apart = mix(740, 760, ((k_[1] - 256) / 3));  // how many strands each way, 256ths, and how far apart they lie at your feet
  const int32_t turn = k_[0] < 0 ? mix(68000, 21000, -k_[0]) : mix(68000, 128000, k_[0]), deep = (k_[0] < 0 ? mix(5000, 1100, -k_[0]) : mix(5000, 5400, k_[0])) + ((sin14((int32_t)(ph[3] >> 16)) * 850) >> 14);  // how far round the bends go from end to end, and how wide
  const int32_t gain = 58 + ((imax(0, 512 - k_[1]) * 150) >> 8);  // a strand on its own burns brighter
  memset(away, 0, EW * EH * sizeof(uint16_t));
  memset(home, 0, EW * EH * sizeof(uint16_t));
  for (int32_t r = 0; r < NT; r++) {
    const bool back = r >= NL;
    const int32_t lane = back ? r - NL : r, here = clip(n - lane * 256, 0, 256);
    if (!here) continue;
    if (!lane) {  // where this road lies
      const int32_t from = (int32_t)(ph[0] >> 16) + (back ? (sin14((int32_t)(ph[1] >> 16)) * 8500 + sin14((int32_t)(ph[2] >> 16)) * 5500) >> 14 : 0), wind = back ? (turn * 3) >> 2 : turn, sway = (sin14((int32_t)(ph[4] >> 16)) * 900) >> 14;
      for (int32_t i = 0; i <= NS; i++) { const int32_t p = (NS - i) * 4; x_[i] = 8576 + ((sway * p) >> 8) + ((sin14(from + ((i * wind) >> 6)) * ((deep * (18 + ((p * (384 - ((p * 146) >> 8))) >> 8))) >> 8)) >> 14); }
      for (int32_t i = 0; i <= NS; i++) {  // which way is across the road here, as it lies on the ground
        const int32_t a = imax(0, i - 1), b = imin(NS, i + 1), dx = x_[b] - x_[a], dy = ((Y_[a] - Y_[b]) * 27) >> 4, l = imax(1, far(dx, dy));
        ax[i] = ((dy * SIZE[i]) / l), ay[i] = ((((dx * 152) >> 8) * SIZE[i]) / l);
        const int32_t u = iabs(x_[b] - x_[a]), v = iabs(Y_[b] - Y_[a]); half_[i] = (((30000 + SIZE[i] * 186) * far(u, v)) / imax(1, imax(u, v)));  // half as wide as a strand is, measured straight across the panel, 65536ths
      }
    }
    const int32_t off = (MID + lane * apart + SET[r]) * (back ? 1 : -1), power = back ? (gain * 7) >> 3 : gain;
    uint16_t* const to = back ? home : away;  // gold is the brighter colour, so it burns a little lower
    int32_t x0 = 0, y0 = 0, l0 = 0;
    for (int32_t i = 0; i <= NS; i++) {
      const int32_t g = (LONG[i] * GAP[r]) >> 8;
      const uint32_t m = back ? run_[r] + (uint32_t)g : run_[r] - (uint32_t)g;
      const int32_t car = (int32_t)(m >> 16), u = (int32_t)(m >> 7) & 511;  // which lamp went by here last, and how long ago
      const int32_t x1 = (x_[i] + ((off * ax[i]) >> 8)) * 256, y1 = (Y_[i] + ((off * ay[i]) >> 8)) * 256;
      const int32_t l1 = (((TAIL[u] * lamp(r, car) + TAIL[u + CAR] * lamp(r, car - 1) + TAIL[u + CAR * 2] * lamp(r, car - 2)) >> 8) * power * ((GLOW[i] * here) >> 8)) >> 8;  // 0 to 256, and more where tails overlap
      if (i && (l0 | l1) && !(x0 < 0 && x1 < 0) && !(y0 < 0 && y1 < 0) && !(x0 > 4390912 && x1 > 4390912) && !(y0 > 8585216 && y1 > 8585216)) {
        if (iabs(x1 - x0) >= iabs(y1 - y0)) {
          if (x0 <= x1) thread(to, 1, EW, W_ + 3, H_ + 3, x0, y0, l0, x1, y1, l1, half_[i]);
          else thread(to, 1, EW, W_ + 3, H_ + 3, x1, y1, l1, x0, y0, l0, half_[i]);
        } else if (y0 <= y1) thread(to, EW, 1, H_ + 3, W_ + 3, y0, x0, l0, y1, x1, l1, half_[i]);
        else thread(to, EW, 1, H_ + 3, W_ + 3, y1, x1, l1, y0, x0, l0, half_[i]);
      }
      x0 = x1, y0 = y1, l0 = l1;
    }
  }
  const int32_t rate = k_[2] < 0 ? mix(28, 72, -k_[2]) : mix(28, 8, k_[2]), air = k_[2] < 0 ? mix(360, 24, -k_[2]) : mix(360, 1240, k_[2]);  // how quickly it falls away, and how much of it there is, 256ths
  haze(away, false, rate, air), haze(home, true, rate, air);
  if (hue != k_[3]) {
    hue = k_[3];
    const int32_t u = imin(1023, (k_[3] + 256) * 2), c = u >> 8;
    ramp(one, AWAY[c], AWAY[c + 1], u & 255), ramp(two, HOME[c], HOME[c + 1], u & 255);
  }
  for (int32_t v = 0; v < H_; v++) {
    const uint16_t *aw = away + (v + 2) * EW + 2, *ho = home + (v + 2) * EW + 2;
    for (int32_t u = 0; u < W_; u++) {
      if (!(aw[u] | ho[u])) continue;
      const int32_t a = aw[u], b = ho[u], m = imin(a, b);  // where they cross, the road home takes the light of both
      const uint32_t p = one[LEVEL[(a - m) >> 5]], q = two[LEVEL[imin(65535, b + (m >> 1)) >> 5]];
      const uint32_t c = !q ? p : !p ? q : (over(p >> 16, q >> 16) << 16) | (over((p >> 8) & 255, (q >> 8) & 255) << 8) | over(p & 255, q & 255);
      if (c) PFCanvas::setPixel(u, v, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
    }
  }
  PFCanvas::present();
}
}  // namespace Homeward
