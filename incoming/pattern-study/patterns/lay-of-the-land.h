// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Lay of the Land
// Author:  patternflow-lab
// Lineage: original, pattern round 726. The contour lines of a map, read off a height made of three slow plane waves, each line as wide as it should be because its distance comes from the height's own slope
// Twin:    incoming/pattern-study/patterns/lay-of-the-land.js (the JavaScript is the source of truth)
//
// The device's copy of Lay of the Land, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Nothing is kept from one frame to the next but a few dozen numbers.
// Every LED works out how high the land is under it and which way it slopes,
// with six sines out of a table and nine multiplies. The height says which
// line is nearest and how far the light is from it. One over the slope, out of
// a second table, turns the height left over into LEDs, so a line is as wide on
// steep land as on gentle land. About a third of the LEDs are lit, and those
// take a dozen multiplies more for how the line swells and for the colour
// between two ramps, which are made again when the last knob turns. No divide
// in the loop, nothing is a float but the knobs, and nothing is allocated. The
// tables are 21 KB of statics.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace LayOfTheLand {
const char* NAME = "Lay of the Land";
const char* const KNOB_LABELS[4] = {"Hills", "Lines", "Turn", "Hue"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667;  // a tick is in microseconds, 60 a second
constexpr uint32_t QUARTER = 1073741824u;
struct Wave { uint32_t q, a; int32_t v, high, steep; uint32_t w; };
constexpr Wave WAVE[3] = {  // three swells in the land: length as 2^32 over LEDs, direction, how fast it moves on in a tick, how high, how steep, and how its direction sways
  {28633115u, 205074220u, 2147484, 7824, 1311, 341782u},
  {44739243u, 1162087248u, -3006477, 5007, 1311, 683564u},
  {65075262u, 1845667981u, 3865471, 2591, 987, 1025346u},
};
constexpr uint32_t EMBER[5] = {0x000000, 0x4c1410, 0xb43c20, 0xee7638, 0xffc27c};
constexpr uint32_t GOLD[5] = {0x000000, 0x46130d, 0xa64925, 0xde9f47, 0xefd783};
constexpr uint32_t ROSE[5] = {0x000000, 0x471637, 0x9f2f61, 0xd16579, 0xe19f8e};
constexpr uint32_t ORCHID[5] = {0x000000, 0x2c1245, 0x6b3789, 0xa168b2, 0xce9dd1};
constexpr uint32_t INDIGO[5] = {0x000000, 0x181556, 0x422f9e, 0x6d55c5, 0xa08ad8};
constexpr uint32_t LAKE[5] = {0x000000, 0x121c51, 0x294e96, 0x4888c6, 0x95c8e5};
constexpr uint32_t VIOLET[5] = {0x000000, 0x2b1350, 0x5c3499, 0x8f62c4, 0xbd98dc};
constexpr uint32_t MINT[5] = {0x000000, 0x123c3f, 0x288679, 0x4ac0a5, 0x9ee8cd};
constexpr const uint32_t* COOL[5][3] = {  // the light's own colours from dark to bright, those it cools through and the last of them, at five places of the last knob
  {MINT, LAKE, VIOLET}, {LAKE, INDIGO, ORCHID}, {ORCHID, INDIGO, LAKE}, {ROSE, ORCHID, INDIGO}, {GOLD, EMBER, ROSE},
};

float hillsK = 0.0f, linesK = 2.0f, turnK = 0.0f, hueK = 0.06f;  // where the Lab opens them

static int16_t SIN[5121];
static int32_t INV[1024];
static int16_t GLOW[256], LEAN[256], HALO[256], FACE[257], FLAT[256], SOFT[128], SWELL[256];
static uint32_t STAGGER[16], side[3][257], at_[3], sway[4], along = 0;
static int32_t k_[4], want[4], acc = 0, light = 0, off = 0, run = 0, rush = 0, hue = -1000;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
static int32_t smooth(int32_t a, int32_t b, int32_t v) {  // 0 at a, 256 at b
  const int32_t t = clip(((v - a) * 256) / (b - a), 0, 256);
  return (t * t * (768 - 2 * t)) >> 16;
}
static int32_t sine(uint32_t a) {  // Q14, between the steps too
  const int32_t i = (int32_t)(a >> 20), f = (int32_t)((a >> 12) & 255);
  return SIN[i] * 4 + (((SIN[i + 1] - SIN[i]) * f) >> 6);
}
static uint32_t hash(uint32_t n) {
  uint32_t h = (n * 374761393u) ^ 0x5bd1e995u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return h ^ (h >> 16);
}
static int32_t root(int32_t v) {
  int32_t r = 0;
  for (int32_t b = 65536; b; b >>= 1) if ((int64_t)(r + b) * (r + b) <= v) r += b;
  return r;
}

// The 257 colours of a side, t 256ths of the way from A to B.
static void ramp(uint32_t* C, const uint32_t* A, const uint32_t* B, int32_t t) {
  for (int32_t i = 0; i <= 256; i++) {
    const int32_t n = imin(3, i >> 6), f = (i - n * 64) * 4;
    uint32_t c = 0;
    for (int32_t b = 16; b >= 0; b -= 8) {
      c = (c << 8) | (uint32_t)mix(mix((A[n] >> b) & 255, (A[n + 1] >> b) & 255, f), mix((B[n] >> b) & 255, (B[n + 1] >> b) & 255, f), t);
    }
    C[i] = c;
  }
}

static inline int32_t lines(int32_t k) { return k < 512 ? mix(1540, 2816, k - 256) : mix(2816, 4480, k - 512); }  // in one round of the light, 256ths

static void step() {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 3; k_[i] += e ? e : (d > 0 ? 1 : 0); }
  for (int32_t i = 0; i < 3; i++) at_[i] += (uint32_t)WAVE[i].v, sway[i] += WAVE[i].w;
  sway[3] += 683564u;
  run -= (run + 63) >> 6, rush += (run - rush) >> 4;  // a tap
  const int32_t n = lines(k_[1]), go = 62 - ((SIN[(light >> 4) + 1024] * 34) >> 12) + rush;  // it lingers in the middle of the panel
  along += 2505397u;
  light += go, off = (int32_t)((uint32_t)off + (uint32_t)(((go * n) >> 8) - 218));  // the lines stay with the land but for a slow climb of their own
  if (light > 65535) light -= 65536, off = (int32_t)((uint32_t)off - (uint32_t)(n * 256));
}

void setup() {
  for (int32_t i = 0; i <= 2048; i++) {  // Q12, Bhaskara's rational sine, a turn and a quarter so that the cosine reads from the same table
    const int32_t v = i * (2048 - i), q = (int32_t)(((int64_t)v * 65536) / (20971520 - 4 * v));
    SIN[i] = (int16_t)q, SIN[i + 2048] = (int16_t)-q;
    if (i <= 1024) SIN[i + 4096] = (int16_t)q;
  }
  for (int32_t i = 256; i < 1024; i++) INV[i] = 268435456 / root(i * 65536);  // 2^20 over the root of 256 to 1023
  for (int32_t i = 0; i < 256; i++) {  // how bright a line is, which colour it has and how much it shines around itself, by how far it is from the light in 256ths of the light's round; the light is at 160 and what lies ahead of it comes after
    const int32_t u = i - 160, t = clip(256 + (u * 256) / 180, 0, 256);
    GLOW[i] = (int16_t)imax(u > 0 ? smooth(62, 0, u) : (t * t) >> 8, 64);
    LEAN[i] = (int16_t)(u > 0 ? clip(512 - u * 8, 0, 512) : clip(((u + 76) * 512) / 72, 0, 512));  // 512 is the light's own colour, 256 the one it cools through, 0 the last
    HALO[i] = (int16_t)((GLOW[i] * GLOW[i] * 72) >> 16);
    FLAT[i] = (int16_t)smooth(156, 58, i);  // lines go out where the land is level
    SWELL[i] = (int16_t)(24 + ((smooth(122, 14, abs(i - 128)) * 232) >> 8));  // how a line swells along its own length, 256ths of the way from one swell to the next
  }
  for (int32_t i = 0; i <= 256; i++) FACE[i] = (int16_t)(120 + ((smooth(51, 256, i) * 136) >> 8));  // how bright a line is by which way the land faces, from straight down the slope to straight up it
  for (int32_t i = 0; i < 128; i++) { const int32_t q = 256 - ((i * i) >> 6); SOFT[i] = (int16_t)((q * q) >> 8); }  // the light around the bright line, by distance
  for (int32_t i = 0; i < 16; i++) STAGGER[i] = (uint32_t)(SIN[((i * 5) & 15) << 8] * 125829);  // how far along it each line's swell is from its neighbours'
  first = true, acc = 0, off = 0, run = 0, rush = 0, hue = -1000;
}

void update(float dt, const InputFrame& input) {
  static float* const knob[4] = {&hillsK, &linesK, &turnK, &hueK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {1.0f, 3.0f}, {-1.0f, 1.0f}, {0.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), i == 1 ? 256 : i == 3 ? 0 : -256, i == 1 ? 768 : 256);
  }
  if (first) {
    first = false;
    const uint32_t seed = esp_random();
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    for (uint32_t i = 0; i < 3; i++) at_[i] = hash(seed + i), sway[i] = hash(seed + 3 + i);
    sway[3] = 0, light = 50000, along = hash(seed + 6);
  }
  if (input.btnPressed[0]) run = 900;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (hue != k_[3]) {
    hue = k_[3];
    const int32_t t = imin(1023, k_[3] * 4), c = t >> 8;
    for (int32_t i = 0; i < 3; i++) ramp(side[i], COOL[c][i], COOL[c + 1][i], t & 255);
  }
  const uint32_t up = 2927832187u + (uint32_t)(k_[2] * 3000000) + (uint32_t)(sine(sway[3]) * 18000);  // the way that is up
  const int32_t cx = sine(up + QUARTER), cy = sine(up);
  const int32_t tx = (cx * 34316) >> 14, ty = (cy * 34316) >> 14, gx0 = (cx * 2145) >> 14, gy0 = (cy * 2145) >> 14;
  const int32_t hill = k_[0] < 0 ? mix(226, 60, -k_[0]) : mix(226, 600, k_[0]);
  uint32_t dx[3], dy[3], at[3];
  int32_t A[3], kx[3], ky[3];
  for (int32_t i = 0; i < 3; i++) {
    const Wave& w = WAVE[i];
    const uint32_t a = w.a + (uint32_t)(sine(sway[i]) * 24000);
    const int32_t c = sine(a + QUARTER), d = sine(a), g = (w.steep * hill) >> 8;
    dx[i] = (uint32_t)(((int64_t)w.q * c) >> 14), dy[i] = (uint32_t)(((int64_t)w.q * d) >> 14);
    at[i] = at_[i] - 32u * dx[i] - 64u * dy[i];
    A[i] = (w.high * hill) >> 8;
    kx[i] = (g * c) >> 14, ky[i] = (g * d) >> 14;
  }
  const uint32_t bx = (uint32_t)(-cy * 2000), by = (uint32_t)(cx * 2000), swing = (uint32_t)(sine(along) * 52429);  // along the slope
  const int32_t n = lines(k_[1]), per = 16777216 / n;  // how high from line to line
  const int32_t A0 = A[0], A1 = A[1], A2 = A[2], kx0 = kx[0], kx1 = kx[1], kx2 = kx[2], ky0 = ky[0], ky1 = ky[1], ky2 = ky[2];
  const uint32_t dx0 = dx[0], dx1 = dx[1], dx2 = dx[2];
  const int16_t* const COS = SIN + 1024;
  for (int32_t y = 0; y < H_; y++) {
    uint32_t a0 = at[0] + (uint32_t)y * dy[0], a1 = at[1] + (uint32_t)y * dy[1], a2 = at[2] + (uint32_t)y * dy[2], b = swing + 2147483648u - 32u * bx + (uint32_t)(y - 64) * by;
    int32_t t = (y - 64) * ty - 32 * tx - light * 64;
    for (int32_t x = 0; x < W_; x++, a0 += dx0, a1 += dx1, a2 += dx2, t += tx, b += bx) {
      const uint32_t i0 = a0 >> 20, i1 = a1 >> 20, i2 = a2 >> 20;
      const int32_t h = (t >> 6) + ((SIN[i0] * A0 + SIN[i1] * A1 + SIN[i2] * A2) >> 12);  // how high the land is over the light
      const uint32_t line = (uint32_t)((h * n) >> 8) + (uint32_t)off;
      const int32_t id = (int32_t)(line + 32768u) >> 16, part = (int32_t)(line - ((uint32_t)id << 16)), far = part < 0 ? -part : part;
      const int32_t c0 = COS[i0], c1 = COS[i1], c2 = COS[i2];
      const int32_t gx = gx0 + ((c0 * kx0 + c1 * kx1 + c2 * kx2) >> 12), gy = gy0 + ((c0 * ky0 + c1 * ky1 + c2 * ky2) >> 12);
      const int32_t g = gx * gx + gy * gy;
      if (g < 65536) continue;  // level
      const int32_t e = (23 - __builtin_clz((uint32_t)g)) >> 1, inv = INV[g >> (e * 2)] >> e;  // 2^20 over the slope
      const int32_t flat = FLAT[imin(255, inv >> 4)];
      if (!flat) continue;
      const int32_t space = imin(16384, (inv * per) >> 10), dist = (far * space) >> 16;  // from line to line, and from here to the nearest, 256ths of an LED
      if (dist > 1600) continue;
      const int32_t u = ((h - ((part * per) >> 16) + 40960) & 65535) >> 8, glow = GLOW[u];
      const int32_t face = clip(128 + ((((gx * cx + gy * cy) >> 14) * inv) >> 13), 0, 256);
      const int32_t swell = (SWELL[(b + STAGGER[id & 15]) >> 24] * FACE[face]) >> 8;
      const int32_t wide = (imin(((76 + glow * 2 + ((glow * glow * glow) >> 14)) * (66 + swell)) >> 8, (space * 104) >> 8) * flat) >> 8;
      int32_t v = 0;
      const int32_t edge = wide + 154 - dist;
      if (edge > 0) {
        v = (glow * swell) >> 8;
        if (id & 1) v = (v * mix(clip(((space - 870) * 160) >> 8, 0, 256), 256, glow)) >> 8;  // where lines crowd, every other one goes out
        v = (v * (256 - ((dist * dist) >> 12))) >> 8;
        if (edge < 256) v = (v * edge) >> 8;
      }
      v = (imax(v, (HALO[u] * SOFT[dist >> 4] * swell) >> 16) * flat) >> 8;
      v += (v * (256 - v)) >> 9;
      if (v < 6) continue;
      const int32_t l = LEAN[u], i = l > 255 ? 1 : 0;
      const uint32_t m = (uint32_t)(l - i * 256), p = side[1 - i][v], q = side[2 - i][v];
      const uint32_t rb = ((q & 0xff00ffu) * (256 - m) + (p & 0xff00ffu) * m) >> 8, gr = ((q & 0xff00u) * (256 - m) + (p & 0xff00u) * m) >> 8;
      if ((rb & 0xf000f0u) | (gr & 0xf000u)) PFCanvas::setPixel(x, y, (uint8_t)(rb >> 16), (uint8_t)(gr >> 8), (uint8_t)rb);  // under 16 the panel shows nothing
    }
  }
  PFCanvas::present();
}
}  // namespace LayOfTheLand
