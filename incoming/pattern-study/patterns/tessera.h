// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Tessera
// Author:  patternflow-lab
// Lineage: original, pattern round 693; de Bruijn's multigrid painted by the sum of its floors, its phases moved so that they add up to nothing and the colours keep their shares, and one displacement of the radius added to every family, which bows the lines into petals or carries a shock
// Twin:    incoming/pattern-study/patterns/tessera.js (the JavaScript is the source of truth)
//
// The device's copy of Tessera, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it into
// Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. An LED adds one step to each of three to seven
// sets of lines, and from each takes a floor and the distance to the nearest
// line: about eight operations a set. What bends the lines is one number for
// each of 1136 radii, worked out once a frame and read by all the sets alike, so
// a bow, the wave and three knocks together cost an LED one look into a table.
// Only wound lines need the LED turned about the middle first, four multiplies.
// An LED mixes two colours only where a line crosses it. Nothing is allocated;
// the tables are 20 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Tessera {
const char* NAME = "Tessera";
const char* const KNOB_LABELS[4] = {"Bow", "Folds", "Inlay", "Size"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t SETS = 7, COLOURS = 8, LEVELS = 64, RINGS = 1136;  // sets of lines at most; steps of the radius, 16 to an LED
constexpr int32_t TICK = 16667;                         // microseconds, 60 ticks a second
constexpr int32_t HITS = 3, REACH = 272;                // knocks on their way out at once, and how far to each side of itself one bends the lines
constexpr int32_t CLOCKS = 11;
static const uint32_t PAINT[COLOURS] = {0x0c0e30, 0x182c7c, 0x1f6f9c, 0x6fc4b8, 0xf4e8c4, 0xf2703c, 0xa01c40, 0x3c1048};  // ink, navy, blue, mint, cream, coral, crimson, plum, and ink again
static const uint32_t STONE[COLOURS] = {0x1c2c80, 0x2c48b0, 0x24a0c0, 0x80dcc8, 0xf4e8c4, 0xf4783c, 0xc02850, 0x5c24a0};  // the deeper colours of leaded glass
static const uint32_t DUSK[COLOURS] = {0x05061a, 0x0a1450, 0x0a2c58, 0x0a4a5c, 0x7a2410, 0x66100c, 0x480820, 0x260a48};   // what each sinks to away from the lamp: cream to ember, mint to deep blue
// how fast each clock runs, 2^32 to a turn: the two that swell it, the one that turns it, two that carry it about, two that slide the sets, the wave, and two for the way the colours lean and the lamp goes, and one for the paint
static const uint32_t RATE[CLOCKS] = {15949858, 9797770, 7974929, 1936769, 1287381, 1583593, 6038161, 17089134, 808886, 489889, 737976};

float bowK = 0.0f, foldsK = 2.0f, inlayK = 0.0f, sizeK = 0.06f;  // where the Lab opens them

static int16_t SIN[1025];                          // Q14, Bhaskara's rational sine
static int16_t TWO[257];                           // two to the power of i / 256, Q14, less a half
static uint16_t FAR[32 * 64];                      // how far each LED of a quarter is from the middle, 16ths of an LED
static int16_t BOWED[RINGS];                       // for each of those, how far a bowed line has come, Q8
static uint16_t WOUND[RINGS];                      // and how far a whirl has turned
static int32_t push[RINGS];                        // what the radius adds to every set in this frame, Q16
static int16_t windC[RINGS], windS[RINGS];         // and how it is wound, Q14

static uint32_t ph[CLOCKS], turn_ = 0;
static int32_t k_[4], want[4], hit[HITS];
static int32_t tint = 0, acc = 0, way = 1, spin = 16384, jolt = 0, kick = 0;
static bool fresh = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
// the sine of an angle in 65536ths of a turn
static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t cos16(int32_t a) { return sin16(a + 16384); }
static int32_t swing(int32_t i, int32_t by) { return (sin16((int32_t)(ph[i] >> 16)) * by) >> 14; }
static int32_t root(uint32_t v) {
  uint32_t r = 0;
  for (uint32_t b = 32768; b; b >>= 1)
    if ((r + b) * (r + b) <= v) r += b;
  return (int32_t)r;
}
// two to the power of e, Q12 in and Q14 out
static int32_t two(int32_t e) {
  const int32_t i = (e >> 4) & 255, a = TWO[i] + 16384, b = TWO[i + 1] + 16384, v = a + (((b - a) * (e & 15)) >> 4), n = e >> 12;
  return n < 0 ? v >> -n : v << n;
}
// how much of the lamp is left so many 16ths of an LED to one side of it, Q14
static int32_t glow(int32_t d) { return two(-((((d * d) >> 4) * 747) >> 12)); }
// two colours, w of 256 of the second
static inline uint32_t mix(uint32_t a, uint32_t b, uint32_t w) {
  const uint32_t rb = (((a & 0xff00ff) * (256 - w) + (b & 0xff00ff) * w) >> 8) & 0xff00ff;
  return rb | ((((a & 0x00ff00) * (256 - w) + (b & 0x00ff00) * w) >> 8) & 0x00ff00);
}

void setup() {
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q, SIN[i + 512] = -q;
  }
  for (int32_t i = 0, v = 1 << 24; i <= 256; i++) TWO[i] = (v >> 10) - 16384, v = (int32_t)(((int64_t)v * 1051419) >> 20);
  for (int32_t y = 0; y < 64; y++)
    for (int32_t x = 0; x < 32; x++) FAR[y * 32 + x] = root(64 * ((2 * x + 1) * (2 * x + 1) + (2 * y + 1) * (2 * y + 1)));
  for (int32_t i = 0; i < RINGS; i++) BOWED[i] = root(256 * (i * i + 23040)) - 2428, WOUND[i] = (56743 * i) / (i + 720);
  for (int32_t i = 0; i < CLOCKS; i++) ph[i] = esp_random();
  turn_ = esp_random();
  tint = (int32_t)(esp_random() >> 8) * 8;
  for (int32_t i = 0; i < HITS; i++) hit[i] = -1;
  acc = jolt = kick = 0, way = 1, spin = 16384;
  fresh = true;
}

static void step() {
  for (int32_t i = 0; i < CLOCKS; i++) ph[i] += RATE[i];
  for (int32_t i = 0; i < 4; i++) k_[i] += (want[i] - k_[i]) >> 3;
  spin += (way * 16384 - spin) >> 4;
  // it turns in surges, a little further one way than back
  turn_ += (uint32_t)(((((1139276 >> 7) * 16384 + 30262 * cos16((int32_t)(ph[2] >> 16))) >> 14) * spin) >> 7);
  tint -= 20000000 / (768 + (k_[1] >> 8));  // the lines run outward, and rings of colour with them, one in some four seconds
  if (tint < 0) tint += 134217728;
  for (int32_t i = 0; i < HITS; i++)
    if (hit[i] >= 0 && ++hit[i] > 110) hit[i] = -1;
  kick += (jolt - kick) >> 2, jolt -= jolt >> 4;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &bowK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &foldsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &inlayK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &sizeK, -1.0f, 1.0f, 2.0f / 48.0f);
  want[0] = clip(PFMath::ifloor(bowK * 256.0f), -256, 256) * 256;
  want[1] = clip(PFMath::ifloor(foldsK * 256.0f), 0, 1024) * 256;
  want[2] = clip(PFMath::ifloor(inlayK * 256.0f), -256, 256) * 256;
  want[3] = clip(PFMath::ifloor(sizeK * 256.0f), -256, 256) * 256;
  if (fresh)
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
  fresh = false;
  if (input.btnPressed[0]) {
    hit[2] = hit[1], hit[1] = hit[0], hit[0] = 0;
    way = -way, jolt = 2600;
  }
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

static int32_t X[SETS], Y[SETS], at[SETS];                                       // each set: how much further along it an LED is than its neighbour, and where the middle stands
static int32_t add[FRAME_W], px[FRAME_W], py[FRAME_W], n[FRAME_W], near_[FRAME_W];  // along a row: what the radius adds, where a wound LED comes from, the lines before it, the nearest
// a set seen from an LED: the lines before it are counted, and the nearest is kept, doubled, and odd if it lies ahead. SIDE is only asked for where two colours touch
template <bool SIDE>
static inline void see(int32_t u, int32_t& count, int32_t& least) {
  const int32_t f = (int16_t)u, s = f >> 31, a = (f ^ s) - s;
  count += u >> 16, least = imin(least, SIDE ? (a << 1) - s : a);
}
// N whole sets along the row whose middle is Y2 half LEDs down
template <int32_t N, bool SIDE, bool WOUND>
static void row(int32_t Y2) {
  int32_t u[N];
  for (int32_t i = 0; i < N; i++) u[i] = ((-63 * X[i] + Y2 * Y[i]) >> 1) + at[i];
  for (int32_t x = 0; x < FRAME_W; x++) {
    const int32_t g = add[x];
    int32_t count = 1000, least = 131072;
#pragma GCC unroll 8
    for (int32_t i = 0; i < N; i++) {
      if (WOUND)
        see<SIDE>(((px[x] * X[i] + py[x] * Y[i]) >> 8) + at[i] + g, count, least);
      else
        see<SIDE>(u[i] + g, count, least), u[i] += X[i];
    }
    n[x] = count, near_[x] = least;
  }
}
template <bool SIDE, bool WOUND>
static void rowOf(int32_t sets, int32_t Y2) {
  if (sets == 3) row<3, SIDE, WOUND>(Y2);
  else if (sets == 4) row<4, SIDE, WOUND>(Y2);
  else if (sets == 5) row<5, SIDE, WOUND>(Y2);
  else if (sets == 6) row<6, SIDE, WOUND>(Y2);
  else row<7, SIDE, WOUND>(Y2);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  int32_t k[4];
  for (int32_t i = 0; i < 4; i++) k[i] = (k_[i] + 128) >> 8;
  const int32_t bow = 110 + ((k[0] * (k[0] < 0 ? 366 : 210)) >> 8), folds = 768 + k[1], more = folds - 1280;
  // how far apart the lines of a set are, Q8 of an LED, and how many there are to an LED, Q16
  const int32_t apart = (int32_t)(((int64_t)7000 * two(swing(0, 1200) + swing(1, 700) + kick - k[3] * 12 + ((750 * more) >> 8) - ((((77 * more) >> 8) * more) >> 8))) >> 14), per = 16777216 / apart;
  // each set: which way it looks, how far along it is, and how much of it there is yet
  int32_t sets = 0, own = 256;
  const int32_t slide = swing(5, 3000), tx = swing(3, 3000), ty = swing(4, 6000);
  // one small slope laid under every set alike, so that the rings of colour do not sit dead round the middle
  const int32_t lean = 160 + swing(9, 40), lx = (cos16((int32_t)(ph[8] >> 16)) * lean * 3) >> 15, ly = (sin16((int32_t)(ph[8] >> 16)) * lean) >> 14;
  for (int32_t i = 0; i < SETS && folds > i * 256; i++, sets++) {
    const int32_t w = imin(256, folds - i * 256), u = (w * w * (768 - 2 * w)) >> 16, a = (i * 16777216) / folds + (int32_t)(turn_ >> 16) - 16384, c = cos16(a), n = sin16(a);
    X[i] = ((((c * per) >> 14) + lx) * u) >> 8, Y[i] = ((((n * per) >> 14) + ly) * u) >> 8, own = u;  // only the last can be on its way
    const int32_t p = (tint >> 8) + ((slide * cos16(2 * a + (int32_t)(ph[6] >> 16))) >> 14) + ((tx * c + ty * n) >> 14);
    at[i] = ((p * u) >> 8) + 128 * (256 - u);
  }
  // what the radius adds to every set: the bow, the wave, the knocks; and how far it is wound
  const int32_t bend = bow > 0 ? (bow * per * 5) >> 10 : 0, wave = (int32_t)(ph[7] >> 16);
  const bool wound = bow < 0;
  for (int32_t i = 0; i < RINGS; i++) {
    push[i] = ((bend * BOWED[i]) >> 8) + ((sin16(((i * 855) >> 4) - wave) * per) >> 14);
    if (wound) {
      const int32_t a = ((int32_t)WOUND[i] * -bow) >> 8;
      windC[i] = cos16(a), windS[i] = sin16(a);
    }
  }
  for (int32_t j = 0; j < HITS; j++) {
    if (hit[j] < 0) continue;
    const int32_t mid = (hit[j] * 222) >> 4, end = imin(RINGS, mid + REACH);
    for (int32_t i = imax(0, mid - REACH); i < end; i++) push[i] += ((16384 + cos16((i - mid) * 120)) * 29491) >> 14;
  }
  // the lead between the tiles, thinner where the petals crowd, and the deeper colours the glass has inside it
  const int32_t lead = imin(256, 256 + k[2]), frame = imax(0, k[2]), dark = (lead * 150) >> 8;
  // the paints move up by one in some twelve seconds, each melting into the next, and a lamp wanders behind the glass, which a knock turns up: the colours for each step of its light, and its light along the panel and across
  static uint32_t shades[(LEVELS + 1) * COLOURS];
  const int32_t hue = (int32_t)(ph[10] >> 21);
  for (int32_t i = 0; i < COLOURS; i++) {
    const int32_t a = (i + (hue >> 8)) & 7, b = (a + 1) & 7, w = hue & 255;
    const uint32_t dim = mix(DUSK[a], DUSK[b], w), lit = mix(mix(PAINT[a], PAINT[b], w), mix(STONE[a], STONE[b], w), dark);
    for (int32_t l = 0; l <= LEVELS; l++) shades[l * COLOURS + i] = mix(dim, lit, l * 4);
  }
  const int32_t lampX = 504 + ((sin16((int32_t)((ph[3] + ph[8]) >> 16)) * 200) >> 14), lampY = 1016 + ((sin16((int32_t)((ph[4] + ph[9]) >> 16)) * 560) >> 14), power = 150 + (kick >> 4);
  int32_t along[FRAME_W / 2];  // one for two LEDs
  for (int32_t x = 0; x < FRAME_W / 2; x++) along[x] = glow(32 * x + 8 - lampX);
  const int32_t gap = (((lead * (256 - ((imax(0, k[0]) * 200) >> 8))) >> 8) * apart * 9) >> 16, rim = 1894 - ((900 * root(frame * 256)) >> 8), rims = 1048576 / rim, full = imin(256, frame * 4);
  const int32_t whole = own == 256 ? sets : sets - 1;
  const bool touch = lead < 64;  // so little lead that the colours meet
  for (int32_t y = 0; y < FRAME_H; y++) {
    const uint16_t* far_ = FAR + (y < 64 ? 63 - y : y - 64) * 32;
    const int32_t Y2 = 2 * y - 127, lamp = (glow(16 * y - lampY) * power) >> 8;
    for (int32_t x = 0; x < 32; x++) add[31 - x] = add[32 + x] = push[far_[x]];
    if (wound)
      for (int32_t x = 0; x < FRAME_W; x++) {
        const int32_t r = far_[x < 32 ? 31 - x : x - 32], X2 = 2 * x - 63, c = windC[r], s = windS[r];
        px[x] = (X2 * c - Y2 * s) >> 7, py[x] = (X2 * s + Y2 * c) >> 7;
      }
    if (touch)
      wound ? rowOf<true, true>(whole, Y2) : rowOf<true, false>(whole, Y2);
    else
      wound ? rowOf<false, true>(whole, Y2) : rowOf<false, false>(whole, Y2);
    if (whole < sets) {
      // the set that is on its way in or out
      const int32_t dx = X[whole], dy = Y[whole], on = at[whole];
      for (int32_t x = 0, u = ((-63 * dx + Y2 * dy) >> 1) + on; x < FRAME_W; x++, u += dx) {
        const int32_t v = (wound ? ((px[x] * dx + py[x] * dy) >> 8) + on : u) + ((add[x] * own) >> 8);
        if (touch) see<true>(v, n[x], near_[x]);
        else see<false>(v, n[x], near_[x]);
      }
    }
    if (touch)
      for (int32_t x = 0; x < FRAME_W; x++) {
        const uint32_t* P = shades + imin(LEVELS, (along[x >> 1] * lamp) >> 20) * COLOURS;
        const int32_t d = ((near_[x] >> 1) * apart) >> 16;
        uint32_t c = P[n[x] & 7];
        if (d < 128) c = mix(c, P[(n[x] - 1 + ((near_[x] & 1) << 1)) & 7], 128 - d);
        c = mix(0, c, 256 - (((256 - clip(d - gap + 128, 0, 256)) * lead) >> 6));
        PFCanvas::setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
      }
    else
      for (int32_t x = 0; x < FRAME_W; x++) {
        const uint32_t* P = shades + imin(LEVELS, (along[x >> 1] * lamp) >> 20) * COLOURS;
        const int32_t d = (near_[x] * apart) >> 16;
        uint32_t c = P[n[x] & 7];
        if (frame && d > gap + 200) {
          const int32_t q = (((d - gap - 200) * rims) >> 12) + 128, f = q & 255;
          if (q & 256) c = mix(c, 0, (imin(256, ((imin(f, 256 - f) * rim) >> 8) + 128) * full) >> 8);
        }
        c = mix(0, c, clip(d - gap + 128, 0, 256));  // what the lead leaves of it
        PFCanvas::setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
      }
  }
  PFCanvas::present();
}
}  // namespace Tessera
