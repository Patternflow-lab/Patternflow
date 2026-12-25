// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Fluted
// Author:  patternflow-lab
// Lineage: original, pattern round 699; refraction by a sheet of cylinder lenses, the reeded glass of doors and lampshades, each lens sampling a stretch of the picture behind it far wider than itself
// Twin:    incoming/pattern-study/patterns/fluted.js (the JavaScript is the source of truth)
//
// The device's copy of Fluted, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it into
// Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. A tick, 60 a second, moves twelve lamps, a few
// adds and shifts each. draw() lays the light behind the glass on 65 x 81
// nodes, one every second LED: each line of nodes is walked from the middle of a
// lamp outward and left where its glow ends, three multiplies and one table
// lookup a node. Tables of 256 then say what one flute does from side to side,
// how far it throws the eye and how much light gets through, and tables of 288
// how the flutes lie from end to end, three sines a line and five when they
// melt. Which flute lies where takes one multiply at each of 33 x 65 nodes, and
// three LEDs of four lie half way between. An LED has no division: it finds its
// flute, reads the tables, and takes four nodes of the light behind, six
// multiplies, since both lines of lamps are read in one word. Where those four
// are dark it stops, two LEDs in five at the opening. Two more multiplies and
// one lookup give the colour. Rings need a root and two divisions at each node,
// kept until Pane or the turn of the glass moves their middle, so a frame while
// Pane is being turned costs about a quarter more than one after it. The first
// update() draws the seed and runs one second. PFMem gives 57 KB, for the
// light, the flutes and the colour table. No libm, and nothing allocated after
// setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Fluted {
const char* NAME = "Fluted";
const char* const KNOB_LABELS[4] = {"Pane", "Flutes", "Behind", "Melt"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t NX = 65, NY = 81;  // the lamps are worked out at every second LED, from 32 LEDs left of the panel to 32 right of it and from 16 above to 16 below
constexpr int32_t GX = 33, GY = 65;  // and how the glass lies at every second LED of the panel
constexpr int32_t TICK = 16667;      // microseconds, 60 ticks a second
constexpr int32_t MOST = 12;         // lamps
constexpr int32_t STEADY = 44;       // how much of the light gets through a groove, Q8
static const uint32_t TURN[6] = {0u, 2147483648u, 1073741824u, 3221225472u, 536870912u, 2684354560u};  // the places in line of the six that rise and the six that sink
// a lamp's colours from the end of its glow to its middle: one that rises, one that sinks, and where the two cross
static const uint32_t RISE[6] = {0x000000, 0x300c06, 0xa03c08, 0xff7214, 0xffac54, 0xffe4b4}, SINK[6] = {0x000000, 0x100c30, 0x3c309c, 0x7858f8, 0xb098ff, 0xe0d6ff}, BOTH[6] = {0x000000, 0x2c0a14, 0xa82434, 0xf85050, 0xff9088, 0xffccbc};

float paneK = 0.0f, flutesK = 2.0f, behindK = 0.0f, meltK = 0.06f;  // where the Lab opens them

// A lamp: how far along its way it is and how far out of its turn, place Q8, girth Q8, radius Q4, where in its sway and how fast that runs.
struct Lamp {
  uint32_t q;
  int32_t e, x, y, g, r;
  uint32_t w;
  int32_t wr;
};
static Lamp L[MOST];
static uint32_t* F = nullptr;    // the light behind the glass, rising lamps in the low half and sinking ones in the high
static uint32_t* DYE = nullptr;  // the colour by how much of each there is, 64 steps of one by 64 of the other
static int32_t* G = nullptr;     // at every second LED: which flute, 65536ths
static int16_t *U = nullptr, *V = nullptr, *D = nullptr;  // and of rings, the way across them, Q8, and how far their middle is, 16ths of an LED
static int16_t SIN[1025];                                 // Q14, Bhaskara's rational sine
static uint8_t LAMP[257], HEAP[512];                      // how bright a lamp is by the square of the way out, and lamps of one kind over each other
static int16_t OVER[256], BOW[256], TX[256], TY[256];     // one flute from side to side: how far it throws the eye across and along itself, and that on the panel
static int16_t GLASS[256], SEAM[256], LIT[256];           // how light the glass is, how much gets by the groove, and both
static int16_t CX[256], CY[256], CG[256], SEAM2[256];     // and the same of the flutes that cross it
static int32_t RATE[288], RUN[288];                       // all of them from end to end: how close they stand, and how far aside
static int32_t mx = 1 << 30, my = 0;                      // the middle U, V and D were worked out for
static uint32_t ph[9];
static int32_t k_[4], want[4], turn, tv, to, acc;
static bool fresh = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
// the sine and cosine of an angle in 65536ths of a turn
static int32_t sin16(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t cos16(int32_t a) { return sin16(a + 16384); }
static inline int32_t at16(int32_t i) { return (int32_t)(ph[i] >> 16); }
// the root of n, bit by bit
static int32_t root(int32_t n) {
  uint32_t r = 0;
  for (uint32_t b = 32768; b; b >>= 1)
    if ((r + b) * (r + b) <= (uint32_t)n) r += b;
  return (int32_t)r;
}
static int32_t shade(const uint32_t* p, int32_t v, int32_t s) {
  const int32_t g = imin(4, v / 51), a = (p[g] >> s) & 255, b = (p[g + 1] >> s) & 255;
  return a + (((b - a) * (v - g * 51) * 5) >> 8);
}

void setup() {
  if (!F) F = (uint32_t*)PFMem::alloc(NX * NY * sizeof(uint32_t));
  if (!DYE) DYE = (uint32_t*)PFMem::alloc(4096 * sizeof(uint32_t));
  if (!G) G = (int32_t*)PFMem::alloc(GX * GY * sizeof(int32_t));
  if (!U) U = (int16_t*)PFMem::alloc(GX * GY * sizeof(int16_t));
  if (!V) V = (int16_t*)PFMem::alloc(GX * GY * sizeof(int16_t));
  if (!D) D = (int16_t*)PFMem::alloc(GX * GY * sizeof(int16_t));
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int32_t q = 0; q <= 256; q++) {
    const int32_t t = imin(256, 330 - ((root(q * 256) * 307) >> 8));
    LAMP[q] = imin(255, t * t * (t + 77) / 85248);
  }
  for (int32_t v = 0; v < 512; v++) HEAP[v] = v < 176 ? v : 255 - (511 - v) * (511 - v) * 79 / 112225;
  for (int32_t b = 0; DYE && b < 64; b++)
    for (int32_t a = 0; a < 64; a++) {
      const int32_t v = imin(255, imax(a, b) * 4 + imin(a, b)), w = a + b ? b * 512 / (a + b) : 0;
      uint32_t c = 0;
      for (int32_t s = 16; s >= 0; s -= 8) {
        const int32_t m = shade(BOTH, v, s);
        c |= (uint32_t)(w < 256 ? mix(shade(RISE, v, s), m, w) : mix(m, shade(SINK, v, s), w - 256)) << s;
      }
      DYE[b * 64 + a] = c;
    }
  mx = 1 << 30;
  fresh = true;
}

static void born(Lamp& a) {
  const uint32_t m = esp_random(), n = esp_random();
  const int32_t odd = (&a - L) & 1;
  a.x = 1536 + (((int32_t)(m >> 16) * 3328) >> 14);
  a.g = 160 + (((int32_t)(m & 255) * 3) >> 2) + odd * 44;
  a.e = (int32_t)((m >> 8) & 255) * 2097152;
  a.w = n;
  a.wr = (6000000 + (int32_t)((n & 0xffffff) >> 2)) * (n >> 31 ? 1 : -1);
}
// how wide lamp i ought to be: four giants to the left, eight in the middle, a dozen sparks to the right
static inline int32_t girth(int32_t i, int32_t k3) { return k3 > 0 ? (i < 8 ? mix(268, 162, k3) : (162 * imin(256, k3 * 2)) >> 8) : i < 4 ? mix(268, 600, -k3) : i < 8 ? mix(268, 0, imin(256, -k3 * 2)) : 0; }

static void step() {
  for (int32_t i = 0; i < 4; i++) k_[i] += (want[i] - k_[i]) >> 2;
  const int32_t k3 = k_[2] >> 8;
  ph[2] += 2700000, ph[3] += 1900000, ph[4] += 9100000, ph[5] += 6300000, ph[6] += 1300000, ph[7] += 1000000, ph[8] += 1700000;
  // each line keeps its own pace, now quicker and now slower
  const int32_t pace[2] = {7700000 + sin16(ph[2] >> 16) * 420, 6700000 + sin16(ph[3] >> 16) * 380};
  ph[0] += pace[0], ph[1] += pace[1];
  tv += ((to - turn) >> 7) - (tv >> 4) - (tv >> 5);
  turn += tv;
  for (int32_t i = 0; i < MOST; i++) {
    Lamp& a = L[i];
    a.r += (((girth(i, k3) * a.g) >> 8) - a.r) >> 3;
    a.w += (uint32_t)a.wr;
    const uint32_t was = a.q;
    const int32_t late = (int32_t)(ph[i & 1] + TURN[i >> 1] + (uint32_t)a.e - was);
    a.q = was + (uint32_t)pace[i & 1] + (uint32_t)(late >> 9);
    if (a.q < was && was - a.q > 2147483648u) born(a);  // off one end and on again at the other, another lamp
    const int32_t far_ = a.r * 44, way = ((int32_t)(a.q >> 20) * (32768 + far_ * 2)) >> 12;
    a.y = i & 1 ? way - far_ : 32768 + far_ - way;
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &paneK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &flutesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &behindK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &meltK, -1.0f, 1.0f, 2.0f / 48.0f);
  want[0] = clip(PFMath::ifloor(paneK * 256.0f + 0.5f), -256, 256) * 256;
  want[1] = clip(PFMath::ifloor(flutesK * 256.0f + 0.5f), 0, 1024) * 256;
  want[2] = clip(PFMath::ifloor(behindK * 256.0f + 0.5f), -256, 256) * 256;
  want[3] = clip(PFMath::ifloor((meltK - 0.06f) * 256.0f + 0.5f), -256, 256) * 256;
  if (fresh) {
    fresh = false;
    for (int32_t i = 0; i < 9; i++) ph[i] = esp_random();
    for (int32_t i = 0; i < MOST; i++) {
      L[i] = Lamp();
      born(L[i]);
      L[i].q = ph[i & 1] + TURN[i >> 1];
    }
    turn = tv = to = acc = 0;
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    for (int32_t i = 0; i < 60; i++) step();
  }
  if (input.btnPressed[0]) to += 16384;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  for (; acc >= TICK; acc -= TICK) step();
}

// The light behind the glass. Each lamp is an egg that leans one way and the other, and touches only the nodes under it.
static void lamps() {
  memset(F, 0, NX * NY * sizeof(uint32_t));
  for (int32_t i = 0; i < MOST; i++) {
    const Lamp& a = L[i];
    const int32_t R = (a.r * 469) >> 8;  // how far its glow reaches, Q4
    if (R < 40) continue;
    const int32_t cx = (a.x >> 4) + ((sin16(a.w >> 16) * 300) >> 14) + 512, cy = (a.y >> 4) + 256, R2 = R * R, inv = 268435456 / R2;
    const int32_t lean = (sin16((int32_t)(a.w >> 17) + i * 21845) * 300) >> 14, T = (R * 29) >> 4, aim = lean * 1048576 / (131072 + lean * lean);
    const uint32_t one = i & 1 ? 65536 : 1;
    const int32_t i0 = imax(0, (cx - R + 31) >> 5), i1 = imin(NX - 1, (cx + R) >> 5), j0 = imax(0, (cy - T + 31) >> 5), j1 = imin(NY - 1, (cy + T) >> 5);
    if (i0 > i1) continue;
    for (int32_t j = j0; j <= j1; j++) {
      const int32_t dy = j * 32 - cy, from = clip((cx + ((dy * aim) >> 12)) >> 5, i0, i1);  // where this line of nodes comes nearest its middle
      uint32_t* const f = F + j * NX;
      const auto lay = [&](int32_t q) {
        const int32_t dx = q * 32 - cx, e = dy - ((dx * lean) >> 8), d = dx * dx + ((e * e) >> 1);
        if (d >= R2) return false;
        f[q] += LAMP[((d >> 4) * inv) >> 16] * one;
        return true;
      };
      for (int32_t q = from; q >= i0 && lay(q); q--) {}
      for (int32_t q = from + 1; q <= i1 && lay(q); q++) {}
    }
  }
  for (int32_t n = 0; n < NX * NY; n++) {
    const uint32_t f = F[n];
    if ((f + 0x7f507f50u) & 0x80008000u) F[n] = HEAP[imin(f & 65535, 511)] + ((uint32_t)HEAP[imin(f >> 16, 511)] << 16);  // below 176 it is as it was
  }
}

static int32_t hx, hy, crossed;  // the second set, 65536ths of a flute to half an LED, and how far it has come in
// One LED: which flute it lies on, where that sends the eye, and what burns there. X and Y are 16ths of an LED from the first node of the light, h is
// how far the LED is along the flutes, for the second set.
template <bool RING, bool CROSS>
static inline void led(const uint32_t* light, const uint32_t* dye, int32_t x, int32_t y, int32_t g, int32_t h, int32_t u, int32_t v) {
  const int32_t i = (g >> 8) & 255;
  int32_t X = x * 16 + 520, Y = y * 16 + 264, sh = LIT[i];
  if (RING) X -= (OVER[i] * u + BOW[i] * v) >> 8, Y += (BOW[i] * u - OVER[i] * v) >> 8;
  else X -= TX[i], Y += TY[i];
  if (CROSS) {  // a second set of flutes across the first, every other row of them set half a block over
    const int32_t e = ((h + ((g >> 16) & 1) * crossed * 128) >> 8) & 255;
    X += CX[e], Y -= CY[e];
    if ((uint32_t)X > 2047) X = X < 0 ? 0 : 2047;
    sh = (imin(256, GLASS[i] + CG[e]) * imin(SEAM[i], SEAM2[e])) >> 9;
  }
  if ((uint32_t)Y > 2559) Y = Y < 0 ? 0 : 2559;
  light += (Y >> 5) * NX + (X >> 5);
  const uint32_t a = (X & 31) >> 1, b = (Y & 31) >> 1;
  // both lines of lamps at once: neither half of the word ever runs over into the other
  const uint32_t top = (light[0] << 4) + (light[1] - light[0]) * a, low = (light[NX] << 4) + (light[NX + 1] - light[NX]) * a;
  const uint32_t l = ((((top << 4) + (low - top) * b) >> 8) & 0xff00ff) * sh;
  const uint32_t c = dye[((l >> 19) & 0xfc0) + ((l >> 9) & 63)];
  PFCanvas::setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
}
// How the glass lies is worked out at every second LED and read between.
template <bool RING, bool CROSS>
static void show() {
  const uint32_t *const light = F, *const dye = DYE;
  const int32_t* g = G;
  const int32_t sx = hx * 2, sy = hy * 2;
  for (int32_t y = 0, m = 0; y < FRAME_H; y += 2, m++, g++) {
    int32_t h = (y * 2 - 128) * hy + 64 * hx;
    for (int32_t x = 0; x < FRAME_W; x += 2, m++, g++, h -= sx * 2) {
      const int32_t a = g[0], b = g[1], c = g[GX], d = g[GX + 1];
      int32_t u = 0, ub = 0, uc = 0, ud = 0, v = 0, vb = 0, vc = 0, vd = 0;
      if (RING) u = U[m], ub = U[m + 1], uc = U[m + GX], ud = U[m + GX + 1], v = V[m], vb = V[m + 1], vc = V[m + GX], vd = V[m + GX + 1];
      led<RING, CROSS>(light, dye, x, y, a, h, u, v);
      led<RING, CROSS>(light, dye, x + 1, y, (a + b) >> 1, h - sx, (u + ub) >> 1, (v + vb) >> 1);
      led<RING, CROSS>(light, dye, x, y + 1, (a + c) >> 1, h + sy, (u + uc) >> 1, (v + vc) >> 1);
      led<RING, CROSS>(light, dye, x + 1, y + 1, (a + b + c + d) >> 2, h - sx + sy, (u + ub + uc + ud) >> 2, (v + vb + vc + vd) >> 2);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (F && DYE && G && U && V && D) {
    const int32_t k1 = (k_[0] + 128) >> 8, k2 = (k_[1] + 128) >> 8, k4 = (k_[3] + 128) >> 8;
    lamps();
    const int32_t n = k2 < 512 ? 768 + ((k2 * 5) >> 1) : 512 + k2 * 3;  // flutes across the panel, Q8
    const int32_t clear = k4 < 0 ? -k4 : 0, melt = k4 > 0 ? k4 : 0, wide = mix(900, 0, clear);  // how wide a stretch of the dark each flute shows, Q4 LED
    const bool ring = k1 < 0;
    const int32_t ca = cos16(turn), sa = sin16(turn), cu = ca >> 6, cv = sa >> 6;  // the way across the flutes
    crossed = k1 > 0 ? k1 : 0, hx = (sa * n) >> 13, hy = (ca * n) >> 13;
    // One flute from side to side, and the way it throws the eye on the panel.
    const int32_t deep = mix(STEADY, 256, (clear * clear) >> 8), slant = 256 - clear, grip = imin(84, 131072 / n);
    for (int32_t i = 0; i < 256; i++) {
      const int32_t f = i * 256 - 32640, edge = 32768 - iabs(f), over = (wide * f) >> 16, bow = ((i - 128) * (i - 128) * wide) >> 17, w = (over * crossed) >> 8, glass = (f * slant) >> 16;
      OVER[i] = over, BOW[i] = bow, TX[i] = (over * cu + bow * cv) >> 8, TY[i] = (bow * cu - over * cv) >> 8;
      GLASS[i] = 250 + glass, SEAM[i] = imin(256, ((edge * grip) >> 12) + deep), LIT[i] = (imin(256, GLASS[i]) * SEAM[i]) >> 9;
      CX[i] = (w * cv) >> 8, CY[i] = (w * cu) >> 8, CG[i] = (glass * crossed) >> 9;
      SEAM2[i] = imin(256, (((edge + (256 - crossed) * 128) * grip) >> 12) + deep);
    }
    // Along the flutes, half an LED at a time: they gather to a waist and spread again, lean one way and the other, and when they melt they run in waves.
    // A flute stands on the middle of the panel, not a groove; rings begin at their middle.
    const int32_t rest = ring ? 256 + k1 : 256, drawn = (n * rest) >> 8, runs = (n * melt) >> 8;
    for (int32_t i = 0; i < 288; i++) {
      const int32_t a = i - 144;
      RATE[i] = n + ((((sin16(a * 190 + at16(6)) * 102 + sin16(a * 330 - at16(7)) * 22) >> 14) * drawn) >> 8);
      RUN[i] = rest * 128 + (((sin16(a * 150 + at16(8)) >> 6) * drawn) >> 6);
      if (runs) RUN[i] += (((sin16(a * 420 + at16(4)) * 9 + sin16(a * 910 - at16(5)) * 5) >> 7) * runs) >> 5;
    }
    // Rings lie round a middle that comes in from far off the panel.
    const int32_t dist = ring ? imin(24000, 1024 * (256 + k1) / -k1) : 0, cx = 512 - ((ca * dist) >> 14), cy = 1024 - ((sa * dist) >> 14);
    if (ring && (cx != mx || cy != my)) {
      mx = cx, my = cy;
      for (int32_t j = 0, m = 0; j < GY; j++)
        for (int32_t i = 0; i < GX; i++, m++) {
          const int32_t dx = i * 32 - cx, dy = j * 32 - cy, d = root(dx * dx + dy * dy) + 1;
          D[m] = d, U[m] = dx * 256 / d, V[m] = dy * 256 / d;
        }
    }
    for (int32_t j = 0, m = 0; j < GY; j++) {
      const int32_t py = j * 4 - 128;  // half LEDs from the middle
      int32_t along = py * ca + 64 * sa, across = py * sa - 64 * ca;
      for (int32_t i = 0; i < GX; i++, m++, along -= sa * 4, across += ca * 4) {
        const int32_t a = (along >> 14) + 144;
        G[m] = (((ring ? (D[m] - dist) * 128 : across >> 4) * RATE[a]) >> 9) + RUN[a];
      }
    }
    if (ring) show<true, false>();
    else if (crossed) show<false, true>();
    else show<false, false>();
  }
  PFCanvas::present();
}
}  // namespace Fluted
