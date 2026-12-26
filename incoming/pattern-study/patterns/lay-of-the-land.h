// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Lay of the Land
// Author:  patternflow-lab
// Lineage: original, pattern round 726. Each ridge is a crest line of three sines that moves along at its own speed. The mist on a slope is measured from the crest in front of it and has the colour of its distance, and the glow in the sky is measured from the highest crest and flattens out as it rises
// Twin:    incoming/pattern-study/patterns/lay-of-the-land.js (the JavaScript is the source of truth)
//
// The device's copy of Lay of the Land, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Nothing is kept from one frame to the next but thirty numbers. A frame
// first works out each ridge along its crest, 152 places an LED apart: its
// height from three sines, how steep it is there, how bright the mist on it is
// and one over how far that reaches. All the divides are in this step. Then
// it goes over the panel at every fourth LED, 17 by 33 places, asks the ridges
// from the front how far under each crest the place is, and stops where one
// hides the rest. Only two rows of those are kept. Four by four LEDs at a time,
// most lie on one ridge or in the sky and take two adds, a multiply and two
// look-ups each, one of them for the colour, in a table made again when the last
// knob turns, and the sky the glow does not reach is skipped. Only where a crest
// crosses them is more than one ridge mixed. Nothing is a float but the knobs,
// and nothing is allocated. The tables are 31 KB of statics.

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
const char* const KNOB_LABELS[4] = {"Hills", "Ridges", "Turn", "Hue"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667;  // a tick is in microseconds, 60 a second
constexpr uint32_t QUARTER = 1073741824u;
constexpr int32_t N = 6, NT = 152, MID = 76, NX = 17, NY = 33;  // the land is worked out along the crests, an entry an LED, and then at every fourth LED of the panel
struct Wave { uint32_t q; int32_t v, high; };
constexpr Wave WAVE[3] = {  // the three sines of a crest: length as 2^32 over LEDs, how fast it moves on in a tick, how high in 256ths of an LED
  {28633115u, 1429680, 3328}, {55063684u, 2086560, 1280}, {104755299u, 4540200, 512},
};
struct Ridge { int32_t over[3], near; };
constexpr Ridge RIDGE[N] = {  // front to back: how high it stands in LEDs with the second knob at the left, in the middle and at the right, and how near it is in 256ths
  {{-160, -74, -62}, 435},
  {{-140, -54, -45}, 384},
  {{-110, -33, -27}, 307},
  {{-12, -12, -9}, 256},
  {{-58, 12, 9}, 205},
  {{-110, -44, 26}, 164},
};
constexpr uint32_t HUES[5][13] = {  // five skies, dark to bright, and after each the mist on the land, front to back
  {0x000000, 0x140a1c, 0x40183c, 0x8c3048, 0xe06048, 0xffa878, 0xffe4c8, 0x2c1018, 0x541c30, 0x702c44, 0x944458, 0xb07080, 0xc09ca4},
  {0x000000, 0x120c1c, 0x341c38, 0x7c3c40, 0xe08840, 0xffc478, 0xfff0d0, 0x1c1430, 0x34285c, 0x4c3c7c, 0x685898, 0x9080b0, 0xb0a8c0},
  {0x000000, 0x080f20, 0x1a2a50, 0x64486c, 0xdc7c6c, 0xffbe8c, 0xffeed6, 0x143c46, 0x1c6470, 0x247488, 0x3c7490, 0x6c84a8, 0x90a4b4},
  {0x000000, 0x04141c, 0x0c3444, 0x405c58, 0xd8a050, 0xffd084, 0xfff2d4, 0x0c2c20, 0x185440, 0x247054, 0x408c74, 0x74a898, 0x9cb8ac},
  {0x000000, 0x081024, 0x182c58, 0x3c6098, 0x90b8d8, 0xd0e8f0, 0xf8fcff, 0x10203c, 0x183460, 0x24487c, 0x386498, 0x6088b0, 0x8ca8c0},
};

float hillsK = 0.0f, ridgesK = 2.0f, turnK = 0.0f, hueK = 0.06f;  // where the Lab opens them

static int16_t SIN[1281];
static int32_t NORM[256], FALL[257], MIST[513], RISE[256];
static uint32_t TINT[(N + 1) * 129];
static int32_t CREST[N * NT], LEAN[N * NT], GLOW[(N + 1) * NT], REACH[(N + 1) * NT], TOP[NT];  // how high each crest is in 256ths of an LED, its NORM, how bright the mist in front of it is there, 65536 over how far that reaches, and the highest crest of all. The last of the seven is the sky
static int32_t UNDER[2][N * NX], WAY[2][(N + 1) * NX], LIT[2][(N + 1) * NX];  // two rows of places on the panel: how far each is under each crest in 256ths of an LED, how far it is on the mist's way up from the ridges in front in 4096ths, and how bright that mist is
static uint32_t part_[N * 3], own[N], turn = 0, roam = 0, along = 0;
static int32_t k_[4], want[4], acc = 0, run = 0, rush = 0, hue = -1000;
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

static int32_t cosine(uint32_t a) { return sine(a + QUARTER); }
static inline int32_t of3(const int32_t* a, int32_t k) { return k < 512 ? mix(a[0], a[1], k - 256) : mix(a[1], a[2], k - 512); }

static inline int32_t dusk(int32_t i, int32_t b) {  // the land goes dark faster than its light does, and blue last
  const int32_t d = 208 - b * 9;
  return (i * (d + ((i * (256 - d)) >> 7))) >> 7;
}
static void tint(int32_t k) {  // 129 amounts of light in the colour of each ridge and of the sky at this hour
  const int32_t t = clip(k * 2 + 482, 0, 1023);  // the third sky where the knob opens, at 0.06
  const uint32_t *A = HUES[t >> 8], *B = HUES[(t >> 8) + 1];
  const auto at = [&](int32_t n, int32_t b) { return mix((A[n] >> b) & 255, (B[n] >> b) & 255, t & 255); };
  for (int32_t r = 0; r <= N; r++) for (int32_t i = 0; i <= 128; i++) {
    const int32_t v = i * 12, n = imin(5, v >> 8), f = v - n * 256;
    uint32_t c = 0;
    for (int32_t b = 16; b >= 0; b -= 8) c = (c << 8) | (uint32_t)(r < N ? (at(7 + r, b) * dusk(i, b)) >> 8 : mix(at(n, b), at(n + 1, b), f));
    TINT[r * 129 + i] = c & 0xf0f0f0u ? c : 0;  // under 16 the panel shows nothing
  }
}

static void step() {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 3; k_[i] += e ? e : (d > 0 ? 1 : 0); }
  run -= (run + 63) >> 6, rush += (run - rush) >> 4;  // a tap
  for (int32_t r = 0; r < N; r++) {
    for (int32_t w = 0; w < 3; w++) part_[r * 3 + w] += (uint32_t)(WAVE[w].v + rush * 24000);  // the same crest at every distance, only smaller, so the far ones go by slower
    own[r] += 683567u;
  }
  turn += 569639u, roam += 512675u, along += 4272296u;
}

void setup() {
  for (int32_t i = 0; i <= 512; i++) {  // Q12, Bhaskara's rational sine, a turn and a quarter so that the cosine reads from the same table
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 65536) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q, SIN[i + 512] = (int16_t)-q;
    if (i <= 256) SIN[i + 1024] = (int16_t)q;
  }
  for (int32_t i = 0; i < 256; i++) NORM[i] = 65536 / root(65536 + i * i * 64);  // across a crest instead of straight up from it: 256 over the root of 1 + slope squared, the slope in 32nds
  for (int32_t i = 0; i <= 256; i++) { const int32_t u = 256 - i; FALL[i] = (((((u * u) >> 8) * (179 + ((u * 77) >> 8))) >> 8) * (216 + imin(40, i * 3))) >> 8; }  // how the glow runs out up the sky, a little dimmer right at the crest
  for (int32_t i = 0; i <= 512; i++) MIST[i] = 256 - ((smooth(0, 256, i) * 200 + smooth(256, 512, i) * 56) >> 8);  // and how the mist does up a slope
  for (int32_t i = 0; i < 256; i++) RISE[i] = (smooth(0, 176, i) * 205) >> 8;  // how the glow flattens out with the height over the crest, in quarters of an LED
  first = true, acc = 0, run = 0, rush = 0, hue = -1000;
}

void update(float dt, const InputFrame& input) {
  static float* const knob[4] = {&hillsK, &ridgesK, &turnK, &hueK};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = i == 1 ? 1.0f : -1.0f, hi = i == 1 ? 3.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), i == 1 ? 256 : -256, i == 1 ? 768 : 256);
  }
  if (first) {
    first = false;
    const uint32_t seed = esp_random();
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    turn = hash(seed), roam = hash(seed + 1), along = hash(seed + 2);
    for (uint32_t i = 0; i < (uint32_t)N; i++) own[i] = hash(seed + 3 + i);
    for (uint32_t i = 0; i < (uint32_t)N * 3; i++) part_[i] = hash(seed + 3 + N + i);
  }
  if (input.btnPressed[0]) run = 900;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

static void places(int32_t j, int32_t cx, int32_t cy, int32_t flat, int32_t* P, int32_t* Z, int32_t* L) {  // one row of them
  for (int32_t i = 0; i < NX; i++) {
    const int32_t X = i * 8 - 63, Y = j * 8 - 127, U = (X * cx + Y * cy) >> 7, V = ((Y * cx - X * cy) >> 7) + MID * 256, t = V >> 8, f = V & 255;  // X and Y in half LEDs
    int32_t near = 16384, r = 0;
    for (; r < N && near > -3072; r++) {  // well under a crest, all behind it is hidden
      const int32_t o = r * NT + t, q = r * NX + i, p = ((mix(CREST[o], CREST[o + 1], f) - U) * LEAN[o]) >> 8, g = p + near, e = 2048 - (g < 0 ? -g : g);
      P[q] = p, Z[q] = (near * REACH[o]) >> 12, L[q] = GLOW[o];
      near = imin(-p, near) - (e > 0 ? (e * e) >> 13 : 0);  // softly where two crests meet
    }
    if (r < N || near < -3072) continue;
    const int32_t e = mix(TOP[t], TOP[t + 1], f), h = U - e, o = N * NT + t, q = N * NX + i;
    Z[q] = ((h + (((e - flat) * RISE[clip(h >> 6, 0, 255)]) >> 8)) * REACH[o]) >> 12, L[q] = GLOW[o];
  }
}

static inline uint32_t look(int32_t r, int32_t z, int32_t l) { return TINT[r * 129 + ((l * (r < N ? MIST[clip(z >> 4, 0, 512)] : FALL[clip(z >> 4, 0, 256)])) >> 9)]; }
static void block(int32_t i, int32_t y0, const int32_t* P0, const int32_t* P1, const int32_t* Z0, const int32_t* Z1, const int32_t* L0, const int32_t* L1) {  // four by four LEDs
  int32_t r = 0, last = 0;
  for (; r < N; r++) { const int32_t o = r * NX + i; if (P0[o] > -160 || P0[o + 1] > -160 || P1[o] > -160 || P1[o + 1] > -160) break; }  // the first ridge from the front that is over any of them
  for (last = r; last < N; last++) { const int32_t o = last * NX + i; if (P0[o] >= 160 && P0[o + 1] >= 160 && P1[o] >= 160 && P1[o + 1] >= 160) break; }  // and the first that is over all of them, or the sky
  if (last == r) {
    const int32_t o = r * NX + i;
    if (r == N && Z0[o] > 4095 && Z0[o + 1] > 4095 && Z1[o] > 4095 && Z1[o + 1] > 4095) return;  // the glow does not come this far
    for (int32_t f = 0; f < 4; f++) {
      const int32_t z0 = Z0[o] * (4 - f) + Z1[o] * f, l0 = L0[o] * (4 - f) + L1[o] * f, dz = Z0[o + 1] * (4 - f) + Z1[o + 1] * f - z0, dl = L0[o + 1] * (4 - f) + L1[o + 1] * f - l0;
      for (int32_t m = 0, z = z0 * 4, l = l0 * 4; m < 4; m++, z += dz, l += dl) {
        const uint32_t c = look(r, z >> 4, l >> 4);
        if (c) PFCanvas::setPixel(i * 4 + m, y0 + f, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
      }
    }
    return;
  }
  for (int32_t f = 0; f < 4; f++) for (int32_t m = 0; m < 4; m++) {  // a crest crosses them
    const int32_t a = (4 - f) * (4 - m), b = (4 - f) * m, c = f * (4 - m), d = f * m;
    int32_t left = 256, R = 0, G = 0, B = 0;
    for (int32_t n = r; n <= last && left; n++) {
      const int32_t o = n * NX + i, cover = n == last ? 256 : clip(((P0[o] * a + P0[o + 1] * b + P1[o] * c + P1[o + 1] * d) >> 4) + 128, 0, 256);
      if (!cover) continue;
      const uint32_t v = look(n, (Z0[o] * a + Z0[o + 1] * b + Z1[o] * c + Z1[o + 1] * d) >> 4, (L0[o] * a + L0[o + 1] * b + L1[o] * c + L1[o + 1] * d) >> 4);
      const int32_t t = (left * cover) >> 8;
      R += (int32_t)(v >> 16) * t, G += (int32_t)((v >> 8) & 255) * t, B += (int32_t)(v & 255) * t, left -= t;
    }
    R >>= 8, G >>= 8, B >>= 8;
    if ((R | G | B) > 15) PFCanvas::setPixel(i * 4 + m, y0 + f, (uint8_t)R, (uint8_t)G, (uint8_t)B);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (hue != k_[3]) {
    hue = k_[3];
    tint(hue);
  }
  const uint32_t up = 3292808738u - (uint32_t)(k_[2] * 3728270) - (uint32_t)(sine(turn) * 6554);  // the way that is up
  const int32_t cx = cosine(up), cy = sine(up), side = k_[2] < 0 ? -k_[2] : k_[2];
  const int32_t hill = k_[0] < 0 ? mix(256, 51, -k_[0]) : mix(256, 461, k_[0]), base = (sine(roam) * 1536) >> 14;
  static const int32_t SKY[3] = {62, 46, 42};
  int32_t flat = -65536;  // where the glow is level
  for (int32_t t = 0; t < NT; t++) TOP[t] = -65536;
  for (int32_t r = 0; r <= N; r++) {
    const int32_t o = r * NT;
    if (r < N) {
      const Ridge& R = RIDGE[r];
      const int32_t level = base + of3(R.over, k_[1]) * 256 + ((sine(own[r]) * 1024) >> 14);
      flat = imax(flat, level);
      uint32_t q[3], a[3];
      int32_t h[3];
      for (int32_t w = 0; w < 3; w++) q[w] = (uint32_t)(((uint64_t)WAVE[w].q * 256u) / (uint32_t)R.near), h[w] = (((WAVE[w].high * hill) >> 8) * R.near) >> 8, a[w] = part_[r * 3 + w] - q[w] * (uint32_t)MID;
      for (int32_t t = 0; t < NT; t++) {
        const int32_t c = level + ((sine(a[0]) * h[0] + sine(a[1]) * h[1] + sine(a[2]) * h[2]) >> 14);
        a[0] += q[0], a[1] += q[1], a[2] += q[2];
        CREST[o + t] = c;
        if (c > TOP[t]) TOP[t] = c;
      }
      for (int32_t t = 0; t < NT; t++) {
        const int32_t d = CREST[o + imin(t + 1, NT - 1)] - CREST[o + imax(t - 1, 0)];
        LEAN[o + t] = NORM[imin(255, (d < 0 ? -d : d) >> 4)];
      }
    }
    const int32_t far = (r < N ? 28 : of3(SKY, k_[1])) * (256 - ((side * 90) >> 8)), lo = r < N ? 154 : 192, hi = 282;  // it reaches less far when they stand on their side, with half as much room
    for (int32_t t = 0; t < NT; t++) {
      const int32_t sw = 90 + ((smooth(-16384, 16384, sine(along + (uint32_t)r * 1572000000u + (uint32_t)(t - MID) * 41297763u)) * 166) >> 8);
      GLOW[o + t] = sw, REACH[o + t] = 16777216 / ((far * mix(lo, hi, sw)) >> 8);
    }
  }
  places(0, cx, cy, flat, UNDER[0], WAY[0], LIT[0]);
  for (int32_t j = 0; j < NY - 1; j++) {
    const int32_t a = j & 1, b = a ^ 1;
    places(j + 1, cx, cy, flat, UNDER[b], WAY[b], LIT[b]);
    for (int32_t i = 0; i < NX - 1; i++) block(i, j * 4, UNDER[a], UNDER[b], WAY[a], WAY[b], LIT[a], LIT[b]);
  }
  PFCanvas::present();
}
}  // namespace LayOfTheLand
