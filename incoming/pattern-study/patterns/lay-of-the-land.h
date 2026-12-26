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
// Cost. Nothing is kept from one frame to the next but a few dozen numbers. A
// frame works out how high the land is and which way it slopes at 17 by 33
// places, one every four LEDs, with six sines out of a table each. The height
// says which line is nearest. One over the slope, out of a second table, turns
// the height left over into LEDs, so a line is as wide on steep land as on
// gentle land. What is the same all along a line is worked out once for each of
// the twenty or so on the panel. An LED then takes three adds, a multiply and a
// look at its line, and the third of them that are lit take a dozen multiplies
// more and one look-up for the colour, in a table made again when the last knob
// turns. No divide in the loop, nothing is a float but the knobs, and nothing
// is allocated. The tables are 27 KB of statics.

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
constexpr uint32_t HONEY[5] = {0x000000, 0x40200c, 0x9c5a20, 0xe0a24c, 0xffdf9c};
constexpr uint32_t EMBER[5] = {0x000000, 0x4c1410, 0xbc3c1c, 0xf26c30, 0xffbc70};
constexpr uint32_t ROSE[5] = {0x000000, 0x471637, 0x9f2f61, 0xd16579, 0xe19f8e};
constexpr uint32_t PLUM[5] = {0x000000, 0x361236, 0x7c2f72, 0xb45fa0, 0xdc9ac4};
constexpr uint32_t ORCHID[5] = {0x000000, 0x2c1245, 0x6b3789, 0xa168b2, 0xce9dd1};
constexpr uint32_t VIOLET[5] = {0x000000, 0x2b1350, 0x5c3499, 0x8f62c4, 0xbd98dc};
constexpr uint32_t INDIGO[5] = {0x000000, 0x181556, 0x422f9e, 0x6d55c5, 0xa08ad8};
constexpr uint32_t LAKE[5] = {0x000000, 0x121c51, 0x22509e, 0x3c86d2, 0x90ccec};
constexpr uint32_t AZURE[5] = {0x000000, 0x0c2a60, 0x1862ba, 0x30a0f0, 0xa0e0ff};
constexpr uint32_t TEAL[5] = {0x000000, 0x0a3038, 0x187078, 0x38a8ac, 0x90dcd8};
constexpr const uint32_t* COOL[5][3] = {  // the light's own colours from dark to bright, those it cools through and the last of them, at five places of the last knob
  {HONEY, ROSE, VIOLET}, {EMBER, ROSE, PLUM}, {ORCHID, INDIGO, LAKE}, {LAKE, INDIGO, VIOLET}, {AZURE, LAKE, TEAL},
};

float hillsK = 0.0f, linesK = 2.0f, turnK = 0.0f, hueK = 0.06f;  // where the Lab opens them

static int16_t SIN[1281];
static int32_t INV[768];
static int16_t GLOW[256], LEAN[256], FACE[257], FLAT[256], SWELL[256];
static uint32_t STAGGER[16], TINT[33][65], at_[3], sway[4], along = 0;
constexpr int32_t NX = 17, NY = 33;
static int32_t PLACE[NX * NY];  // the land every four LEDs: where between two lines, how far apart they are, and how level it is and which way it faces in the two halves of one number
static int32_t SPACE[NX * NY], SHADE[NX * NY];
struct Line { int32_t reach, glow, melt, wide, thin; uint32_t stagger; const uint32_t* tint; };
static Line LINE[64];  // what is the same all along a line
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
  const int32_t i = (int32_t)(a >> 22), f = (int32_t)((a >> 14) & 255);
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

// One of 65 amounts of light in the colours of a ramp.
static uint32_t shade(const uint32_t* A, const uint32_t* B, int32_t t, int32_t i) {
  const int32_t n = imin(3, i >> 4), f = (i - n * 16) * 16;
  uint32_t c = 0;
  for (int32_t b = 16; b >= 0; b -= 8) c = (c << 8) | (uint32_t)mix(mix((A[n] >> b) & 255, (A[n + 1] >> b) & 255, f), mix((B[n] >> b) & 255, (B[n + 1] >> b) & 255, f), t);
  return c;
}
static void tint(int32_t k) {  // every colour a line can have, from the last to the light's own, dark to bright
  const int32_t t = imin(1023, k * 4), c = t >> 8;
  for (int32_t i = 0; i <= 64; i++) {
    uint32_t C[3];
    for (int32_t j = 0; j < 3; j++) C[j] = shade(COOL[c][2 - j], COOL[c + 1][2 - j], t & 255, i);
    for (int32_t l = 0; l <= 32; l++) {
      const int32_t n = l > 15 ? 1 : 0, f = (l - n * 16) * 16;
      uint32_t v = 0;
      for (int32_t b = 16; b >= 0; b -= 8) v = (v << 8) | (uint32_t)mix((C[n] >> b) & 255, (C[n + 1] >> b) & 255, f);
      TINT[l][i] = v & 0xf0f0f0u ? v : 0;  // under 16 the panel shows nothing
    }
  }
}

static inline int32_t lines(int32_t k) { return k < 512 ? mix(1300, 2500, k - 256) : mix(2500, 4100, k - 512); }  // in one round of the light, 256ths

static void step() {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 3; k_[i] += e ? e : (d > 0 ? 1 : 0); }
  for (int32_t i = 0; i < 3; i++) at_[i] += (uint32_t)WAVE[i].v, sway[i] += WAVE[i].w;
  sway[3] += 683564u;
  run -= (run + 63) >> 6, rush += (run - rush) >> 4;  // a tap
  const int32_t n = lines(k_[1]), go = 62 - ((SIN[(light >> 6) + 256] * 34) >> 12) + rush;  // it lingers in the middle of the panel
  along += 2505397u;
  light += go, off += ((go * n) >> 8) - 218;  // the lines stay with the land but for a slow climb of their own
  if (light > 65535) light -= 65536, off -= n * 256;
  off &= 4194303;  // 64 lines
}

void setup() {
  for (int32_t i = 0; i <= 512; i++) {  // Q12, Bhaskara's rational sine, a turn and a quarter so that the cosine reads from the same table
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 65536) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q, SIN[i + 512] = (int16_t)-q;
    if (i <= 256) SIN[i + 1024] = (int16_t)q;
  }
  for (int32_t i = 0; i < 768; i++) INV[i] = 268435456 / root((i + 256) * 65536);  // 2^20 over the root of 256 to 1023
  for (int32_t i = 0; i < 256; i++) {  // how bright a line is and which colour it has, by how far it is from the light in 256ths of the light's round; the light is at 160 and what lies ahead of it comes after
    const int32_t u = i - 160, t = clip(256 + (u * 256) / 160, 0, 256);
    GLOW[i] = (int16_t)(u > 0 ? smooth(46, 0, u) : (t * t * t) >> 16);
    LEAN[i] = (int16_t)(u > 0 ? clip(512 - u * 8, 0, 512) : clip(((u + 76) * 512) / 72, 0, 512));  // 512 is the light's own colour, 256 the one it cools through, 0 the last
    FLAT[i] = (int16_t)smooth(156, 58, i);  // lines go out where the land is level
    SWELL[i] = (int16_t)(44 + ((smooth(126, 24, abs(i - 128)) * 212) >> 8));  // how a line swells along its own length, 256ths of the way from one swell to the next
  }
  for (int32_t i = 0; i <= 256; i++) FACE[i] = (int16_t)(120 + ((smooth(51, 256, i) * 136) >> 8));  // how bright a line is by which way the land faces, from straight down the slope to straight up it
  for (int32_t i = 0; i < 16; i++) STAGGER[i] = (uint32_t)(SIN[((i * 5) & 15) << 6] * 125829);  // how far along it each line's swell is from its neighbours'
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
    sway[3] = 0, light = 57000, along = hash(seed + 6);
  }
  if (input.btnPressed[0]) run = 900;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (hue != k_[3]) {
    hue = k_[3];
    tint(hue);
  }
  const uint32_t up = 2927832187u + (uint32_t)(k_[2] * 3000000) + (uint32_t)(sine(sway[3]) * 18000);  // the way that is up
  const int32_t cx = sine(up + QUARTER), cy = sine(up);
  const int32_t tx = (cx * 34316) >> 14, ty = (cy * 34316) >> 14, gx0 = (cx * 2145) >> 14, gy0 = (cy * 2145) >> 14;
  const int32_t hill = k_[0] < 0 ? mix(210, 40, -k_[0]) : mix(210, 430, k_[0]);
  uint32_t dx[3], dy[3], at[3];  // steps of four LEDs
  int32_t A[3], kx[3], ky[3];
  for (int32_t i = 0; i < 3; i++) {
    const Wave& w = WAVE[i];
    const uint32_t a = w.a + (uint32_t)(sine(sway[i]) * 24000);
    const int32_t c = sine(a + QUARTER), d = sine(a), g = (w.steep * hill) >> 8;
    dx[i] = (uint32_t)(((int64_t)w.q * c) >> 12), dy[i] = (uint32_t)(((int64_t)w.q * d) >> 12);
    at[i] = at_[i] - 8u * dx[i] - 16u * dy[i];
    A[i] = (w.high * hill) >> 8;
    kx[i] = (g * c) >> 14, ky[i] = (g * d) >> 14;
  }
  const int32_t n = lines(k_[1]), per = 16777216 / n;  // how high from line to line
  int32_t low = 1 << 30, high = -low;
  for (int32_t j = 0, o = 0; j < NY; j++) for (int32_t i = 0; i < NX; i++, o++) {
    int32_t h = ((j * 4 - 64) * ty + (i * 4 - 32) * tx - light * 64) >> 6, gx = 0, gy = 0, sum = 0;
    for (int32_t w = 0; w < 3; w++) {
      const uint32_t a = at[w] + (uint32_t)i * dx[w] + (uint32_t)j * dy[w];
      const int32_t c = sine(a + QUARTER);
      sum += sine(a) * A[w], gx += c * kx[w], gy += c * ky[w];
    }
    h += sum >> 14, gx = gx0 + (gx >> 14), gy = gy0 + (gy >> 14);  // how high the land is over the light, and which way it goes up
    PLACE[o] = (h * n) >> 8, low = imin(low, PLACE[o]), high = imax(high, PLACE[o]);
    const int32_t g = gx * gx + gy * gy;
    if (g < 65536) { SPACE[o] = 16384, SHADE[o] = 128 << 16; continue; }  // level
    const int32_t e = (23 - __builtin_clz((uint32_t)g)) >> 1, inv = INV[(g >> (e * 2)) - 256] >> e;  // 2^20 over the slope
    SPACE[o] = imin(16384, (inv * per) >> 10);  // from line to line, 256ths of an LED
    SHADE[o] = FLAT[imin(255, inv >> 4)] | (FACE[clip(128 + ((((gx * cx + gy * cy) >> 14) * inv) >> 13), 0, 256)] << 16);
  }
  for (int32_t id = (low + off + 45875) >> 16, z = (high + off + 45875) >> 16; id <= z; id++) {
    const int32_t u = (((((id * 65536 - off) >> 8) * per >> 8) + 40960) & 65535) >> 8, glow = imax(GLOW[u], id & 1 ? 0 : id & 2 ? 84 : 60), wide = 90 + glow * 2 + ((glow * glow * glow) >> 16);  // every other line is there only near the light
    LINE[id & 63] = {((wide * 322) >> 8) + 154, glow, (GLOW[u] * 184) >> 8, wide, id & 1 ? 256 - glow : 0, STAGGER[id & 15], TINT[(LEAN[u] + 8) >> 4]};
  }
  const uint32_t bx = (uint32_t)(-cy * 2000), by = (uint32_t)(cx * 2000), swing = (uint32_t)(sine(along) * 52429);  // along the slope
  int32_t P[NX], S[NX], Q[NX];
  for (int32_t y = 0; y < H_; y++) {
    const int32_t f = y & 3, o = (y >> 2) * NX;
    for (int32_t i = 0; i < NX; i++) {  // the same along one row of LEDs, four times over
      P[i] = PLACE[o + i] * (4 - f) + PLACE[o + NX + i] * f, S[i] = SPACE[o + i] * (4 - f) + SPACE[o + NX + i] * f, Q[i] = SHADE[o + i] * (4 - f) + SHADE[o + NX + i] * f;
    }
    uint32_t b = swing + 2147483648u - 32u * bx + (uint32_t)(y - 64) * by;
    for (int32_t i = 0, x = 0; i < NX - 1; i++) {
      const int32_t dp = P[i + 1] - P[i], ds = S[i + 1] - S[i], dq = Q[i + 1] - Q[i];
      int32_t p = P[i] * 4 + (off + 45875) * 16, s = S[i] * 4, q = Q[i] * 4;
      for (int32_t m = 0; m < 4; m++, x++, p += dp, s += ds, q += dq, b += bx) {
        const int32_t id = p >> 20, part = ((p >> 4) & 65535) - 45875, space = s >> 4, dist = (abs(part) * space) >> 16;
        const Line& L = LINE[id & 63];
        const int32_t melt = part < 0 ? ((256 - ((-part * 1457) >> 18)) * L.melt) >> 8 : 0;  // on the side it has climbed from, a line's light runs out slowly, seven tenths of the way to the next
        if (dist > L.reach && melt < 6) continue;
        const int32_t flat = (q & 65535) >> 4, swell = (SWELL[(b + L.stagger) >> 24] * (q >> 20)) >> 8;
        const int32_t wide = (imin((L.wide * (66 + swell)) >> 8, (space * (part < 0 ? 118 : 72)) >> 8) * flat) >> 8, edge = clip(wide + 154 - dist, 0, 256);
        const int32_t crowd = 256 - (((256 - clip(((space - 870) * 160) >> 8, 0, 256)) * L.thin) >> 8);  // where lines crowd, every other one goes out
        int32_t v = (((L.glow * swell) >> 8) * crowd) >> 8;
        v = (((v * (256 - ((dist * dist) >> 12))) >> 8) * edge) >> 8;
        v = (imax(v, (melt * swell) >> 8) * flat) >> 8;
        const uint32_t c = L.tint[(v * (1792 - 3 * v)) >> 12];
        PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
      }
    }
  }
  PFCanvas::present();
}
}  // namespace LayOfTheLand
